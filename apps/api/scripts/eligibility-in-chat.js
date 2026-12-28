// "Can Amzur apply?" checked by Claude in a Claude Code chat, at no API cost
// (user, 2026-12-08: no AI API budget). Two steps:
//
//   node scripts/eligibility-in-chat.js prep --env .env.live [--limit 20] [--id <leadId>] [--force]
//     Writes, for each lead due a check, what the eligibility agent would give
//     the model (instructions, lead details, source text) to tmp/eligibility-prep.json.
//   node scripts/eligibility-in-chat.js save --env .env.live --answers <file.json> [--by "Claude (scheduled check)"]
//     Reads Claude's answers ([{ "id": "<leadId>", "answer": { ...agent JSON... } }])
//     and saves them through checkEligibility, so every rule the automatic check
//     applies (deadlines, buyer rules, work location) still applies.
//
// --env  env file with the DATABASE_URL (default .env, the local database)
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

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

const PREP_FILE = path.resolve(__dirname, '..', 'tmp', 'eligibility-prep.json');

(async () => {
  const opts = args(process.argv.slice(2));
  const step = opts._[0];
  if (!['prep', 'save'].includes(step)) throw new Error('Usage: eligibility-in-chat.js prep|save --env <file> ...');
  const envFile = path.resolve(__dirname, '..', String(opts.env || '.env'));
  // A missing env file (a scheduled cloud task) means DATABASE_URL comes from the environment.
  if (fs.existsSync(envFile)) dotenv.config({ path: envFile, override: true });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).hostname} (${fs.existsSync(envFile) ? path.basename(envFile) : 'environment'})`);

  const { PrismaClient } = require('@prisma/client');
  const agent = require(path.join(__dirname, '..', 'src', 'lib', 'eligibilityAgent.js'));
  const prisma = new PrismaClient();
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  try {
    if (step === 'prep') {
      const leads = await prisma.lead.findMany({
        where: opts.id ? { id: String(opts.id) } : undefined,
        orderBy: { discoveredAt: 'desc' },
      });
      const due = leads.filter((lead) => (opts.id ? true : agent.needsCheck(lead, { force: opts.force === true }))).slice(0, Number(opts.limit) || 20);
      const items = [];
      for (const lead of due) {
        const source = await agent.readSource(lead.signals?.tavilyUrl);
        const rules = agent.ruleFindings(lead, now);
        items.push({ id: lead.id, company: lead.companyName, source, input: agent.modelInput({ lead, source, rules, today }) });
        console.log(`${source ? 'read  ' : 'no src'} ${lead.companyName}`);
      }
      fs.mkdirSync(path.dirname(PREP_FILE), { recursive: true });
      fs.writeFileSync(PREP_FILE, JSON.stringify({ today, instructions: agent.PROMPT, items }, null, 2));
      console.log(`${items.length} leads written to ${PREP_FILE}`);
      return;
    }

    const answers = JSON.parse(fs.readFileSync(path.resolve(String(opts.answers)), 'utf8'));
    const prep = fs.existsSync(PREP_FILE) ? JSON.parse(fs.readFileSync(PREP_FILE, 'utf8')) : { items: [] };
    for (const { id, answer } of answers) {
      const lead = await prisma.lead.findUnique({ where: { id } });
      if (!lead) {
        console.log(`not found: ${id}`);
        continue;
      }
      // The source Claude read in the prep step, so the quotes are checked against the same text.
      const source = prep.items.find((item) => item.id === id)?.source ?? null;
      const eligibility = await agent.checkEligibility(lead, { now, readPage: async () => source, ask: async () => answer });
      if (!eligibility) {
        console.log(`no verdict: ${lead.companyName}`);
        continue;
      }
      eligibility.model = typeof opts.by === 'string' ? opts.by : 'Claude (in chat)';
      // Re-read so a change made meanwhile (e.g. marked not relevant) isn't overwritten.
      const fresh = await prisma.lead.findUnique({ where: { id }, select: { signals: true } });
      await prisma.lead.update({ where: { id }, data: { signals: { ...(fresh?.signals || lead.signals), eligibility } } });
      console.log(`${eligibility.verdict.padEnd(12)} ${lead.companyName}: ${eligibility.summary}`);
    }
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
