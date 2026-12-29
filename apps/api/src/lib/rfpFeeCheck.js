// RFP fee check run by Claude (in a chat or a scheduled Claude task), at no API
// cost (user, 2026-12-28: "run the check immediately after scan is done").
// Amzur only applies to RFPs that are free to apply for (team rule, 2026-12-19;
// required bid bonds count as a fee since 2026-12-21). The scan reads only the
// listing page (lib/rfpFee.js); Claude finds and reads the buyer's own RFP
// document and saves one of three results on signals.rfp:
//   freeToApply    - checked, nothing to pay: the "Free to apply" label
//   applicationFee - a fee or required bid bond: the lead leaves the dashboard
//                    (leadVisibility.rfpChargesFee) at the next cleanup
//   feeCheck       - not confirmed (login portal, document not posted), with why
// CommonJS so scripts and tests can use it.
const { shownInMainList } = require('./leadVisibility');
const { checkIcp } = require('./icp');

const RFP_FEE_INSTRUCTIONS = `You are Amzur's RFP fee checker. Amzur only applies to RFPs that are free to apply for (team rule, 2026-12-19 and 2026-12-21).
Find the buyer's own full RFP document (its procurement page, bid portal notice or attached PDF), not just a listing site's summary: search the web for it using the buyer, title and solicitation number below. Read the whole document and any addenda.
Money to apply rules it out: an application / bid / tender / registration fee, RFP documents that must be bought, or a bid bond / bid security / proposal guarantee / bid deposit / earnest money every bidder must give. Not counted: performance or payment bonds the winner gives after the award, insurance the winner needs, fees the system being bought has to handle (permit fees, student fees), and "bond not required / may be requested".
Also note anything else that would stop Amzur bidding: a mandatory pre-bid meeting (and whether it has passed), a set-aside Amzur doesn't hold (8(a), MBE, WOSB, SDVOSB, HUBZone), in-state office or registration requirements, paid vendor registration.
Answer with: a label ("Free to apply", "Fee to apply: <amount>" or "Fee not confirmed"), the reason in one or two sentences with a short quote from the document, the document's link, and any other blockers. If you can't reach the full document, say "Fee not confirmed" and why (login portal, not posted).`;

const RESULTS = new Set(['free', 'fee', 'unconfirmed']);
const MAX_REASON = 600;

const clean = (value, max) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const isUrl = (value) => /^https?:\/\/\S+$/i.test(String(value || ''));

/** The RFP's due date (YYYY-MM-DD), when known. */
function rfpDeadline(lead) {
  const rfp = lead.signals?.rfp || {};
  return rfp.deadline || rfp.detectedDeadline || null;
}

/** Whether the RFP's deadline has passed. */
function closed(lead, now = new Date()) {
  const deadline = rfpDeadline(lead);
  if (!deadline) return false;
  const end = new Date(`${deadline}T23:59:59`).getTime();
  return !Number.isNaN(end) && end < now.getTime();
}

/**
 * Whether an opportunity is an open RFP on the dashboard with no fee result yet.
 * force: check again even if a "not confirmed" result is saved.
 */
function needsFeeCheck(lead, { force = false, now = new Date() } = {}) {
  const s = lead.signals || {};
  if (!s.rfp && !s.tender) return false;
  const rfp = s.rfp || {};
  if (rfp.applicationFee || rfp.freeToApply) return false;
  if (closed(lead, now)) return false;
  if (!shownInMainList(lead, checkIcp(lead))) return false;
  return force || !rfp.feeCheck;
}

/** What Claude needs to find and read the RFP document. */
function feeCheckInput(lead) {
  const s = lead.signals || {};
  const req = s.requirement || {};
  const brief = s.requirementBrief || {};
  return {
    id: lead.id,
    buyer: lead.companyName,
    title: s.sourceTitle || req.headline || '',
    listing: s.tavilyUrl || null,
    deadline: rfpDeadline(lead),
    location: [s.location, lead.hq].filter(Boolean).join(' · ') || null,
    summary: clean(brief.description || req.summary || '', 1200),
  };
}

/**
 * Check one answer: { id, result: "free" | "fee" | "unconfirmed", reason,
 * documentUrl?, fee?, quote? }. Returns the cleaned answer or null.
 */
function cleanFeeAnswer(answer) {
  if (!answer || typeof answer !== 'object') return null;
  const result = String(answer.result || '').toLowerCase();
  if (!RESULTS.has(result)) return null;
  const reason = clean(answer.reason, MAX_REASON);
  if (!reason) return null;
  const documentUrl = isUrl(answer.documentUrl) ? String(answer.documentUrl) : null;
  // "Free" and "fee" need the buyer's document: a listing summary only gives "not confirmed".
  if ((result === 'free' || result === 'fee') && !documentUrl) return null;
  const out = { result, reason, documentUrl };
  if (result === 'fee') {
    out.fee = clean(answer.fee, 120) || null;
    out.quote = clean(answer.quote, 300) || null;
  }
  return out;
}

/** The lead's new signals once a fee result is saved. */
function applyFeeResult(lead, answer, { by = 'Claude (in chat)', now = new Date() } = {}) {
  const s = lead.signals || {};
  const rfp = { ...(s.rfp || {}) };
  const at = now.toISOString();
  const doc = answer.documentUrl ? { documentUrl: answer.documentUrl } : {};
  if (answer.result === 'free') {
    rfp.freeToApply = { from: 'The buyer’s RFP document', reason: answer.reason, ...doc, checkedAt: at, checkedBy: by };
    delete rfp.feeCheck;
  } else if (answer.result === 'fee') {
    rfp.applicationFee = { fee: answer.fee, quote: answer.quote || answer.reason, from: `The buyer’s RFP document (checked by ${by})`, ...doc, checkedAt: at };
    delete rfp.feeCheck;
  } else {
    rfp.feeCheck = { reason: answer.reason, ...doc, checkedAt: at, checkedBy: by };
  }
  const label = answer.result === 'free' ? 'free to apply' : answer.result === 'fee' ? `fee to apply${answer.fee ? ` (${answer.fee})` : ''}` : 'fee not confirmed';
  const entry = { type: 'note', detail: `RFP fee check: ${label}. ${answer.reason}`.slice(0, 700), by, at };
  return { ...s, rfp, activity: [...(Array.isArray(s.activity) ? s.activity : []), entry].slice(-200) };
}

const FEE_ANSWER_FORMAT = `Answer as JSON: [{ "id": "<id>", "result": "free" | "fee" | "unconfirmed", "reason": "<one or two sentences with a short quote>", "documentUrl": "<the buyer's RFP document or notice>", "fee": "<amount, only for fee>", "quote": "<the fee wording, only for fee>" }]. "free" and "fee" need the buyer's own document; if you couldn't read it, answer "unconfirmed" and say why (login portal, not posted, site blocks reading). Put other blockers (mandatory pre-bid meeting, set-aside Amzur doesn't hold, in-state office) at the end of the reason.`;

module.exports = { needsFeeCheck, feeCheckInput, cleanFeeAnswer, applyFeeResult, rfpDeadline, INSTRUCTIONS: `${RFP_FEE_INSTRUCTIONS}\n\n${FEE_ANSWER_FORMAT}` };
