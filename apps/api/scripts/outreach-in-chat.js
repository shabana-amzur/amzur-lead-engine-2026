// Personalised outreach messages written by Claude in a Claude Code chat, at no
// API cost (user, 2026-12-09: "make approach section engagement plan messages
// very personalised"; chose templates for every lead plus messages Claude
// writes in chat for the leads they pick). The lead page's Approach tab shows
// a saved sequence in place of the automatic one.
//
//   node scripts/outreach-in-chat.js prep --env .env.live --id <leadId>
//   node scripts/outreach-in-chat.js prep --env .env.live --company "Tony Grillo"
//     Writes the lead's facts and its source text to tmp/outreach-prep.json.
//   node scripts/outreach-in-chat.js prep --env .env.live --all [--limit 8]
//     Every lead in a dashboard list (not Not relevant) with no saved messages
//     yet, newest first (user, 2026-12-09: "write for everyone").
//   node scripts/outreach-in-chat.js save --env .env.live --answers <file.json>
//     Saves [{ "id": "<leadId>", "sequence": [{ "day": 1, "channel": "LinkedIn",
//     "title": "...", "subject": "..." (optional), "body": "..." }] }].
//   node scripts/outreach-in-chat.js clear --env .env.live --id <leadId>
//     Removes the saved sequence: the page goes back to the automatic one.
//
// --env  env file with the DATABASE_URL (default .env, the local database)
//
// Each lead in the prep file carries `caseStudies`: the closest Amzur case
// studies (web lib/caseStudies.ts, loaded through tsx), with the client's
// problem and result. Cite the first one in the messages when it fits
// (user, 2026-12-16: "put the case study that solved the same problem in the
// outreach").
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const PREP_FILE = path.resolve(__dirname, '..', 'tmp', 'outreach-prep.json');
const CHANNELS = new Set(['Email', 'LinkedIn', 'Call']);
const MAX_STEPS = 10;

// The web app's case studies and matcher, one source for both (TypeScript, so through tsx).
function caseStudiesFor(lead) {
  try {
    const { matchCaseStudies } = require('tsx/cjs/api').require('../../web/src/lib/caseStudies.ts', __filename);
    return matchCaseStudies(lead, []).map(({ study, reasons }) => ({
      title: study.title,
      client: study.client || null,
      place: study.place || null,
      problem: study.problem || null,
      result: study.outcome,
      url: study.url || null,
      why: reasons.join(', '),
    }));
  } catch (error) {
    console.log(`case studies unavailable: ${error.message}`);
    return [];
  }
}

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) {
      out._.push(argv[i]);
      continue;
    }
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else out[key] = argv[++i];
  }
  return out;
}

/** What a writer needs to know about the lead, without internal bookkeeping. */
function factsOf(lead) {
  const s = lead.signals || {};
  const pick = (object, keys) => (object ? Object.fromEntries(keys.filter((k) => object[k] != null).map((k) => [k, object[k]])) : undefined);
  return {
    id: lead.id,
    company: lead.companyName,
    service: lead.recommendedService,
    lob: lead.lob,
    industry: lead.industry,
    employees: lead.employees,
    region: s.geography,
    location: s.location || lead.hq,
    leadType: s.leadType || null,
    postedAt: s.postedAt,
    source: s.tavilyUrl,
    sourceTitle: s.sourceTitle,
    requirement: s.requirement ? pick(s.requirement, ['kind', 'headline', 'summary', 'facts', 'sections']) : undefined,
    linkedinPost: pick(s.linkedinPost, ['author', 'authorUrl', 'comments', 'likes', 'postedAt', 'authorFollowers']),
    trigger: pick(s.trigger, ['type', 'role', 'acquired', 'headline', 'date']),
    funding: pick(s.funding, ['round', 'amount', 'headline', 'publisher', 'date']),
    openItRoles: s.openItRoles ? { itRoles: s.openItRoles.itRoles, roles: (s.openItRoles.roles || []).slice(0, 6) } : undefined,
    companyProfile: pick(s.company, ['description', 'website', 'headquarters', 'linkedinIndustry', 'aiIndustry']),
    apollo: s.apollo?.company ? pick(s.apollo.company, ['industry', 'employees', 'city', 'keywords']) : undefined,
    eligibility: s.eligibility ? pick(s.eligibility, ['verdict', 'summary', 'nextStep']) : undefined,
    // Decision makers found in Apollo: first names are free (last names are masked).
    contacts: (s.apollo?.candidates || []).slice(0, 4).map((c) => ({ firstName: c.firstName, title: c.title, organization: c.organization })),
    rfpDeadline: s.rfp?.deadline || s.rfp?.detectedDeadline || null,
    workflow: pick(s.workflow, ['status', 'owner', 'nextAction']),
    notes: (s.activity || []).filter((a) => a && a.type === 'note').map((a) => a.detail),
  };
}

/** A sequence step as saved, or the reason it can't be. */
function cleanStep(step, index) {
  if (!step || typeof step !== 'object') return { error: `step ${index + 1}: not an object` };
  const day = Number(step.day);
  if (!Number.isInteger(day) || day < 1 || day > 60) return { error: `step ${index + 1}: day must be 1-60` };
  if (!CHANNELS.has(step.channel)) return { error: `step ${index + 1}: channel must be Email, LinkedIn or Call` };
  const title = String(step.title || '').trim();
  const body = String(step.body || '').trim();
  if (!title || !body) return { error: `step ${index + 1}: title and body are required` };
  const subject = step.subject ? String(step.subject).trim().slice(0, 200) : undefined;
  return { step: { day, channel: step.channel, title: title.slice(0, 120), ...(subject ? { subject } : {}), body: body.slice(0, 4000) } };
}

(async () => {
  const opts = args(process.argv.slice(2));
  const command = opts._[0];
  if (!['prep', 'save', 'clear'].includes(command)) throw new Error('Usage: outreach-in-chat.js prep|save|clear --env <file> ...');
  const envFile = path.resolve(__dirname, '..', String(opts.env || '.env'));
  dotenv.config({ path: envFile, override: true });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).hostname} (${path.basename(envFile)})`);

  const { PrismaClient } = require('@prisma/client');
  const { readSource } = require(path.join(__dirname, '..', 'src', 'lib', 'eligibilityAgent.js'));
  const prisma = new PrismaClient();
  try {
    if (command === 'prep') {
      let leads;
      if (opts.all) {
        const { listedOnDashboard } = require(path.join(__dirname, '..', 'src', 'lib', 'leadVisibility.js'));
        const { checkIcp } = require(path.join(__dirname, '..', 'src', 'lib', 'icp.js'));
        const all = await prisma.lead.findMany({ orderBy: { discoveredAt: 'desc' } });
        const due = all.filter((lead) => lead.signals?.workflow?.status !== 'not_relevant' && !lead.signals?.outreachDraft && listedOnDashboard(lead, checkIcp(lead)));
        console.log(`${due.length} listed leads have no written messages yet`);
        leads = due.slice(0, Number(opts.limit) || 8);
      } else {
        const where = opts.id
          ? { id: String(opts.id) }
          : opts.company
            ? { companyName: { equals: String(opts.company), mode: 'insensitive' } }
            : null;
        if (!where) throw new Error('prep needs --id, --company or --all');
        leads = await prisma.lead.findMany({ where });
      }
      if (!leads.length) throw new Error('No lead found');
      const items = [];
      for (const lead of leads) {
        // { text, from } (the page, post or posting as read), or null.
        const source = await readSource(lead.signals?.tavilyUrl).catch(() => null);
        items.push({ ...factsOf(lead), caseStudies: caseStudiesFor(lead), sourceText: source?.text || null, sourceFrom: source?.from || null, current: lead.signals?.outreachDraft || null });
        console.log(`${source?.text ? 'read  ' : 'no src'} ${lead.companyName} (${lead.id})`);
      }
      fs.mkdirSync(path.dirname(PREP_FILE), { recursive: true });
      fs.writeFileSync(PREP_FILE, JSON.stringify({ today: new Date().toISOString().slice(0, 10), items }, null, 2));
      console.log(`${items.length} lead(s) written to ${PREP_FILE}`);
      return;
    }

    if (command === 'clear') {
      if (!opts.id) throw new Error('clear needs --id');
      const lead = await prisma.lead.findUnique({ where: { id: String(opts.id) } });
      if (!lead) throw new Error('No lead found');
      const { outreachDraft, ...rest } = lead.signals || {};
      if (!outreachDraft) return console.log(`${lead.companyName}: no saved messages`);
      await prisma.lead.update({ where: { id: lead.id }, data: { signals: rest } });
      console.log(`${lead.companyName}: saved messages removed; the automatic sequence shows again`);
      return;
    }

    const answers = JSON.parse(fs.readFileSync(path.resolve(String(opts.answers)), 'utf8'));
    for (const { id, sequence } of answers) {
      const lead = await prisma.lead.findUnique({ where: { id } });
      if (!lead) {
        console.log(`not found: ${id}`);
        continue;
      }
      const cleaned = (Array.isArray(sequence) ? sequence : []).slice(0, MAX_STEPS).map(cleanStep);
      const problem = cleaned.find((c) => c.error);
      if (!cleaned.length || problem) {
        console.log(`not saved: ${lead.companyName} (${problem ? problem.error : 'no steps'})`);
        continue;
      }
      const at = new Date().toISOString();
      const by = 'Claude (in chat)';
      const s = lead.signals || {};
      const outreachDraft = { by, at, sequence: cleaned.map((c) => c.step) };
      const activity = [...(Array.isArray(s.activity) ? s.activity : []), { type: 'sequence', detail: `Personalised outreach messages written (${cleaned.length} steps)`, by, at }].slice(-200);
      await prisma.lead.update({ where: { id }, data: { signals: { ...s, outreachDraft, activity } } });
      console.log(`saved: ${lead.companyName} (${cleaned.length} steps)`);
    }
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
