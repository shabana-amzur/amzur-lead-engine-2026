// Requirement agent run by Claude in a Claude Code chat, at no API cost
// (lib/requirementAgent.js; user, 2026-12-28). Two steps:
//
//   node scripts/requirement-in-chat.js prep --env .env.live [--limit 20] [--id <leadId>] [--force]
//     Reads the source of each opportunity due a brief and writes what the agent
//     needs (instructions, lead details, source text) to tmp/requirement-prep.json.
//   node scripts/requirement-in-chat.js save --env .env.live --answers <file.json> [--by "Claude (scheduled check)"]
//     Reads Claude's answers ([{ "id": "<leadId>", "answer": { ...agent JSON... } }]),
//     checks them (lib/requirementAgent.js cleanBrief) and saves each brief under
//     "What they need", refiling the opportunity when the service differs.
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

const PREP_FILE = path.resolve(__dirname, '..', 'tmp', 'requirement-prep.json');

(async () => {
  const opts = args(process.argv.slice(2));
  const step = opts._[0];
  if (!['prep', 'save'].includes(step)) throw new Error('Usage: requirement-in-chat.js prep|save --env <file> ...');
  const envFile = path.resolve(__dirname, '..', String(opts.env || '.env'));
  // A missing env file (a scheduled cloud task) means DATABASE_URL comes from the environment.
  if (fs.existsSync(envFile)) dotenv.config({ path: envFile, override: true });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).hostname} (${fs.existsSync(envFile) ? path.basename(envFile) : 'environment'})`);

  const { PrismaClient } = require('@prisma/client');
  const agent = require(path.join(__dirname, '..', 'src', 'lib', 'requirementAgent.js'));
  const { LOB_SERVICES } = require(path.join(__dirname, '..', 'src', 'config', 'lobServices.js'));
  const prisma = new PrismaClient();
  try {
    if (step === 'prep') {
      const leads = await prisma.lead.findMany({
        where: opts.id ? { id: String(opts.id) } : undefined,
        orderBy: { discoveredAt: 'desc' },
      });
      const due = leads.filter((lead) => (opts.id ? true : agent.needsBrief(lead, { force: opts.force === true }))).slice(0, Number(opts.limit) || 20);
      const items = [];
      for (const lead of due) {
        const source = await agent.readSource(lead.signals?.tavilyUrl);
        items.push({ id: lead.id, company: lead.companyName, lob: lead.lob, source, input: agent.modelInput({ lead, source }) });
        console.log(`${source ? 'read  ' : 'no src'} ${lead.companyName}`);
      }
      fs.mkdirSync(path.dirname(PREP_FILE), { recursive: true });
      fs.writeFileSync(PREP_FILE, JSON.stringify({ instructions: agent.PROMPT, items }, null, 2));
      console.log(`${items.length} opportunities written to ${PREP_FILE}`);
      return;
    }

    const answers = JSON.parse(fs.readFileSync(path.resolve(String(opts.answers)), 'utf8'));
    const prep = fs.existsSync(PREP_FILE) ? JSON.parse(fs.readFileSync(PREP_FILE, 'utf8')) : { items: [] };
    for (const { id, answer } of answers) {
      const item = prep.items.find((entry) => entry.id === id);
      // Re-read so a change made meanwhile (e.g. marked not relevant) isn't overwritten.
      const lead = await prisma.lead.findUnique({ where: { id } });
      if (!lead) {
        console.log(`not found: ${id}`);
        continue;
      }
      const sourceText = item?.source?.text || item?.input || '';
      const brief = agent.cleanBrief(answer, { sourceText });
      if (!brief) {
        console.log(`unusable answer: ${lead.companyName}`);
        continue;
      }
      const data = agent.applyBrief(lead, brief, typeof opts.by === 'string' ? { by: opts.by } : {});
      await prisma.lead.update({ where: { id }, data });
      const service = brief.service ? LOB_SERVICES[brief.service] : 'no Amzur service';
      console.log(`${data.lob ? `refiled ${lead.lob} -> ${data.lob}` : `kept ${lead.lob}`.padEnd(14)}  ${lead.companyName}: ${service}`);
    }
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
