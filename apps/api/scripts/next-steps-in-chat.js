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

const INSTRUCTIONS = `You are helping Amzur Technologies' sales team decide what to do next with someone they met and pitched to.
Amzur is a US technology services company (a US small business). It delivers: NetSuite ERP implementation, integration and support (NetSuite is the only ERP it works on); cloud migration and managed cloud (AWS, Azure); AI services (LLM apps, agents, RAG, ML) and data engineering; application development (web and mobile apps, not websites); legacy modernization (VB6, Oracle Forms, old Java / .NET to modern stacks); process automation / RPA; extended and offshore teams; and IT staffing (contract IT people, USA). It does NOT offer cybersecurity, Salesforce, SAP or other ERPs, Shopify, low-code, websites or hardware.

Read the whole conversation (notes are oldest first; the latest note is where things stand now). Base everything on what was actually said. Don't invent facts about the people, their company or Amzur's past projects; where something is unknown, make finding it out a step or a question.

Return JSON:
- summary: one or two sentences on where this conversation stands and what matters most next.
- steps: 2-5 concrete next steps in order, each { "title": short action, "detail": what exactly to do or send and why, "when": e.g. "Today", "Within 2 days", "Before the next call", "In 2 weeks" }.
- message: the follow-up to send now, { "channel": "Email" | "LinkedIn" | "Call" | "WhatsApp", "subject": for email, else null, "body": written as the salesperson to the main person met (or the right one of the people met), warm and short, referring to what was discussed, ending with one clear ask }. For a call, the body is short talking points.
- questions: 3-5 questions to ask in the next conversation to qualify the need (budget, timeline, decision makers, current systems, pain).
- watchOuts: 0-3 risks or things to be careful about (e.g. they asked for a service Amzur doesn't offer, a competitor already engaged, no decision maker yet).`;

(async () => {
  const opts = args(process.argv.slice(2));
  const step = opts._[0];
  if (!['prep', 'save'].includes(step)) throw new Error('Usage: next-steps-in-chat.js prep|save --env <file> ...');
  const envFile = path.resolve(__dirname, '..', String(opts.env || '.env'));
  dotenv.config({ path: envFile, override: true });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).hostname} (${path.basename(envFile)})`);

  const { PrismaClient } = require('@prisma/client');
  const { isSalesLead, conversation, nextStepsStatus, cleanSuggestions, peopleOf } = require(path.join(__dirname, '..', 'src', 'lib', 'salesLeads.js'));
  const { LOB_SERVICES } = require(path.join(__dirname, '..', 'src', 'config', 'lobServices.js'));
  const prisma = new PrismaClient();
  try {
    if (step === 'prep') {
      const leads = (await prisma.lead.findMany({ where: opts.id ? { id: String(opts.id) } : undefined, orderBy: { discoveredAt: 'desc' } })).filter(isSalesLead);
      const due = leads.filter((lead) => opts.id || nextStepsStatus(lead) === 'asked' || (opts.all && nextStepsStatus(lead) === 'outdated'));
      const items = due.map((lead) => {
        const s = lead.signals || {};
        const sales = s.sales || {};
        return {
          id: lead.id,
          company: lead.companyName,
          askedBy: s.nextSteps?.request?.by || null,
          facts: {
            company: lead.companyName,
            website: lead.website,
            location: lead.hq,
            industry: lead.industry,
            servicePitched: (lead.lob && LOB_SERVICES[lead.lob]) || 'Not chosen',
            people: peopleOf(lead),
            met: { how: sales.metAt, where: sales.metWhere, on: sales.metOn, by: sales.addedBy },
            leadStatus: s.workflow?.leadStatus || null,
            previousSuggestions: s.nextSteps?.suggestions ? { at: s.nextSteps.suggestions.at, summary: s.nextSteps.suggestions.summary } : null,
          },
          conversation: conversation(lead).map((note) => ({ at: note.at, by: note.name || note.by, note: note.detail })),
        };
      });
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
