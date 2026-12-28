// The three chat-run checks, served over HTTPS for the scheduled Claude task
// that runs after each scan (user, 2026-12-28: "We have to run the check
// immediately after scan is done"). The cloud task can't reach the database
// (its network allows web traffic only), so it asks our API what is due and
// sends its answers back (routes/checks.ts). Same logic as the chat scripts:
// scripts/requirement-in-chat.js, rfp-fee-in-chat.js, eligibility-in-chat.js.
//
// Checks: requirement ("What they need" + the service), rfp-fee (free to apply
// or fee charged), eligibility (the Fit note).
const requirementAgent = require('./requirementAgent');
const eligibilityAgent = require('./eligibilityAgent');
const feeCheck = require('./rfpFeeCheck');

const CHECKS = ['requirement', 'rfp-fee', 'eligibility'];
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
// Source pages are read a few at a time, to stay inside the API's time limit.
const READ_AT_ONCE = 5;
const DEFAULT_BY = 'Claude (scheduled check)';

function clampLimit(limit) {
  const n = Number(limit);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(Math.floor(n), MAX_LIMIT);
}

async function inBatches(list, size, fn) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(...(await Promise.all(list.slice(i, i + size).map(fn))));
  return out;
}

function isDue(check, lead, { force }) {
  if (check === 'requirement') return requirementAgent.needsBrief(lead, { force });
  if (check === 'rfp-fee') return feeCheck.needsFeeCheck(lead, { force });
  return eligibilityAgent.needsCheck(lead, { force });
}

/**
 * What a check still has to do: the instructions and up to `limit` items, newest
 * opportunities first. Each requirement / eligibility item carries the source
 * text read now; the save step needs it back, so the quotes are checked against
 * the same text.
 */
async function dueItems(prisma, check, { limit, force = false, id = null, now = Date.now(), readSource = eligibilityAgent.readSource } = {}) {
  if (!CHECKS.includes(check)) throw new Error(`Unknown check: ${check}`);
  const leads = await prisma.lead.findMany({ where: id ? { id: String(id) } : undefined, orderBy: { discoveredAt: 'desc' } });
  const due = leads.filter((lead) => (id ? true : isDue(check, lead, { force }))).slice(0, clampLimit(limit));
  const today = new Date(now).toISOString().slice(0, 10);

  if (check === 'rfp-fee') return { check, today, instructions: feeCheck.INSTRUCTIONS, items: due.map(feeCheck.feeCheckInput) };

  const items = await inBatches(due, READ_AT_ONCE, async (lead) => {
    const source = await readSource(lead.signals?.tavilyUrl);
    if (check === 'requirement') {
      return { id: lead.id, company: lead.companyName, lob: lead.lob, source, input: requirementAgent.modelInput({ lead, source }) };
    }
    const rules = eligibilityAgent.ruleFindings(lead, now);
    return { id: lead.id, company: lead.companyName, source, input: eligibilityAgent.modelInput({ lead, source, rules, today }) };
  });
  return { check, today, instructions: check === 'requirement' ? requirementAgent.PROMPT : eligibilityAgent.PROMPT, items };
}

function sourceOf(entry) {
  const source = entry?.source;
  return source && typeof source.text === 'string' ? { text: source.text, from: typeof source.from === 'string' ? source.from : 'Source page' } : null;
}

/**
 * Saves the answers. Requirement / eligibility entries are
 * { id, answer, source }, with the source from dueItems; rfp-fee entries are
 * { id, result, reason, documentUrl, fee, quote }. Each lead is re-read first,
 * so a change made meanwhile (e.g. marked not relevant) isn't overwritten.
 * Returns one line per entry.
 */
async function saveAnswers(prisma, check, answers, { by = DEFAULT_BY, now = Date.now() } = {}) {
  if (!CHECKS.includes(check)) throw new Error(`Unknown check: ${check}`);
  if (!Array.isArray(answers)) throw new Error('answers must be a list');
  const results = [];
  for (const entry of answers) {
    const id = String(entry?.id || '');
    const lead = id ? await prisma.lead.findUnique({ where: { id } }) : null;
    if (!lead) {
      results.push({ id, status: 'not_found' });
      continue;
    }
    const company = lead.companyName;

    if (check === 'rfp-fee') {
      const answer = feeCheck.cleanFeeAnswer(entry);
      if (!answer) {
        results.push({ id, company, status: 'unusable', note: 'free / fee need the buyer’s document link and a reason' });
        continue;
      }
      await prisma.lead.update({ where: { id }, data: { signals: feeCheck.applyFeeResult(lead, answer, { by, now: new Date(now) }) } });
      results.push({ id, company, status: 'saved', result: answer.result });
      continue;
    }

    const source = sourceOf(entry);
    if (check === 'requirement') {
      const brief = requirementAgent.cleanBrief(entry?.answer, { sourceText: source?.text || requirementAgent.modelInput({ lead, source: null }) });
      if (!brief) {
        results.push({ id, company, status: 'unusable' });
        continue;
      }
      const data = requirementAgent.applyBrief(lead, brief, { by, now: new Date(now) });
      await prisma.lead.update({ where: { id }, data });
      results.push({ id, company, status: 'saved', service: brief.service || null, refiled: data.lob ? `${lead.lob} -> ${data.lob}` : null });
      continue;
    }

    const eligibility = await eligibilityAgent.checkEligibility(lead, { now, readPage: async () => source, ask: async () => entry?.answer });
    if (!eligibility) {
      results.push({ id, company, status: 'unusable' });
      continue;
    }
    eligibility.model = by;
    const fresh = await prisma.lead.findUnique({ where: { id }, select: { signals: true } });
    await prisma.lead.update({ where: { id }, data: { signals: { ...(fresh?.signals || lead.signals), eligibility } } });
    results.push({ id, company, status: 'saved', verdict: eligibility.verdict });
  }
  return results;
}

module.exports = { CHECKS, DEFAULT_LIMIT, MAX_LIMIT, DEFAULT_BY, clampLimit, dueItems, saveAnswers };
