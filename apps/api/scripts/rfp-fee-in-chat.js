// RFP fee check run by Claude in a chat or a scheduled Claude task, at no API
// cost (lib/rfpFeeCheck.js; user, 2026-12-28). Two steps:
//
//   node scripts/rfp-fee-in-chat.js prep --env .env.live [--limit 20] [--id <leadId>] [--force]
//     Lists the open RFPs on the dashboard with no fee result yet, with what's
//     needed to find the buyer's own RFP document, in tmp/rfp-fee-prep.json.
//   node scripts/rfp-fee-in-chat.js save --env .env.live --answers <file.json> [--by "Claude (scheduled check)"]
//     Saves Claude's answers ([{ "id", "result": "free" | "fee" | "unconfirmed",
//     "reason", "documentUrl", "fee", "quote" }]) on each RFP. A fee takes the RFP
//     off the dashboard at the next cleanup.
//
// --env  env file with the DATABASE_URL (default .env, the local database; if the
//        file is missing, DATABASE_URL from the environment is used)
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

const PREP_FILE = path.resolve(__dirname, '..', 'tmp', 'rfp-fee-prep.json');

(async () => {
  const opts = args(process.argv.slice(2));
  const step = opts._[0];
  if (!['prep', 'save'].includes(step)) throw new Error('Usage: rfp-fee-in-chat.js prep|save --env <file> ...');
  const envFile = path.resolve(__dirname, '..', String(opts.env || '.env'));
  if (fs.existsSync(envFile)) dotenv.config({ path: envFile, override: true });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).hostname} (${fs.existsSync(envFile) ? path.basename(envFile) : 'environment'})`);

  const { PrismaClient } = require('@prisma/client');
  const check = require(path.join(__dirname, '..', 'src', 'lib', 'rfpFeeCheck.js'));
  const prisma = new PrismaClient();
  try {
    if (step === 'prep') {
      const leads = await prisma.lead.findMany({ where: opts.id ? { id: String(opts.id) } : undefined, orderBy: { discoveredAt: 'desc' } });
      const due = leads.filter((lead) => (opts.id ? true : check.needsFeeCheck(lead, { force: opts.force === true }))).slice(0, Number(opts.limit) || 20);
      const items = due.map(check.feeCheckInput);
      for (const item of items) console.log(`due ${item.deadline || 'no date  '} ${item.buyer}`);
      fs.mkdirSync(path.dirname(PREP_FILE), { recursive: true });
      fs.writeFileSync(PREP_FILE, JSON.stringify({ instructions: check.INSTRUCTIONS, items }, null, 2));
      console.log(`${items.length} RFPs written to ${PREP_FILE}`);
      return;
    }

    const by = typeof opts.by === 'string' ? opts.by : 'Claude (in chat)';
    const answers = JSON.parse(fs.readFileSync(path.resolve(String(opts.answers)), 'utf8'));
    for (const raw of answers) {
      // Re-read so a change made meanwhile (e.g. marked not relevant) isn't overwritten.
      const lead = await prisma.lead.findUnique({ where: { id: String(raw?.id) } });
      if (!lead) {
        console.log(`not found: ${raw?.id}`);
        continue;
      }
      const answer = check.cleanFeeAnswer(raw);
      if (!answer) {
        console.log(`unusable answer: ${lead.companyName} (free / fee need the buyer's document link and a reason)`);
        continue;
      }
      await prisma.lead.update({ where: { id: lead.id }, data: { signals: check.applyFeeResult(lead, answer, { by }) } });
      console.log(`${answer.result.padEnd(11)} ${lead.companyName}`);
    }
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
