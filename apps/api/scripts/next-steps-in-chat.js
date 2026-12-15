// "Ask for next steps" on a sales lead, answered by Claude in a Claude Code
// chat at no API cost (user, 2026-12-15; no AI API budget, as for
// scripts/eligibility-in-chat.js). Two steps:
//
//   node scripts/next-steps-in-chat.js prep --env .env.live [--id <leadId>] [--all]
//     Writes the sales leads waiting for suggestions (asked, or with notes
//     added since the last suggestions when --all), with who was met, what was
//     pitched and every conversation note, to tmp/next-steps-prep.json.
//   node scripts/next-steps-in-chat.js save --env .env.live --answers <file.json>
//     Reads Claude's answers ([{ "id": "<leadId>", "answer": { summary, steps,
//     message, questions, watchOuts } }]) and saves them on the lead page.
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

const PREP_FILE = path.resolve(__dirname, '..', 'tmp', 'next-steps-prep.json');

const { INSTRUCTIONS, factsFor } = require(path.join(__dirname, '..', 'src', 'lib', 'nextStepsPrompt.js'));

(async () => {
  const opts = args(process.argv.slice(2));
  const step = opts._[0];
  if (!['prep', 'save'].includes(step)) throw new Error('Usage: next-steps-in-chat.js prep|save --env <file> ...');
  const envFile = path.resolve(__dirname, '..', String(opts.env || '.env'));
  dotenv.config({ path: envFile, override: true });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).hostname} (${path.basename(envFile)})`);

  const { PrismaClient } = require('@prisma/client');
  const { isSalesLead, nextStepsStatus, cleanSuggestions } = require(path.join(__dirname, '..', 'src', 'lib', 'salesLeads.js'));
  const prisma = new PrismaClient();
  try {
    if (step === 'prep') {
      const leads = (await prisma.lead.findMany({ where: opts.id ? { id: String(opts.id) } : undefined, orderBy: { discoveredAt: 'desc' } })).filter(isSalesLead);
      const due = leads.filter((lead) => opts.id || nextStepsStatus(lead) === 'asked' || (opts.all && nextStepsStatus(lead) === 'outdated'));
      const items = due.map((lead) => ({ id: lead.id, company: lead.companyName, askedBy: lead.signals?.nextSteps?.request?.by || null, ...factsFor(lead) }));
      fs.mkdirSync(path.dirname(PREP_FILE), { recursive: true });
      fs.writeFileSync(PREP_FILE, JSON.stringify({ instructions: INSTRUCTIONS, items }, null, 2));
      for (const item of items) console.log(`due  ${item.company}${item.askedBy ? ` (asked by ${item.askedBy})` : ''}: ${item.conversation.length} note(s)`);
      console.log(`${items.length} sales lead(s) written to ${PREP_FILE}`);
      return;
    }

    const answers = JSON.parse(fs.readFileSync(path.resolve(String(opts.answers)), 'utf8'));
    for (const { id, answer } of answers) {
      const lead = await prisma.lead.findUnique({ where: { id } });
      if (!lead || !isSalesLead(lead)) {
        console.log(`not a sales lead: ${id}`);
        continue;
      }
      const cleaned = cleanSuggestions(answer);
      if (cleaned.error) {
        console.log(`not saved: ${lead.companyName}: ${cleaned.error}`);
        continue;
      }
      // Re-read so a note added meanwhile isn't lost.
      const fresh = await prisma.lead.findUnique({ where: { id }, select: { signals: true } });
      const signals = (fresh && fresh.signals) || lead.signals || {};
      const activity = [...(Array.isArray(signals.activity) ? signals.activity : []), { type: 'next_steps', detail: 'Next steps suggested by Claude', by: 'Claude (in chat)', at: cleaned.suggestions.at }].slice(-200);
      await prisma.lead.update({ where: { id }, data: { signals: { ...signals, nextSteps: { ...(signals.nextSteps || {}), suggestions: cleaned.suggestions }, activity } } });
      console.log(`saved ${lead.companyName}: ${cleaned.suggestions.steps.length} steps${cleaned.suggestions.message ? ', a message' : ''}`);
    }
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
