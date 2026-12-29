// Extended Team split (decided 2026-12-02): "Extended Team" (a dedicated team
// working as part of the client's, on-site, remote or hybrid) and "Offshore
// Extended Team" (the same from another country) are separate services. Until
// now both were stored as lob 'Offshore'. A lead stays Offshore only when its
// text asks for offshore / nearshore / a team abroad; otherwise it becomes
// Extended Team (no offshore or location preference stated). Leads added by
// hand keep their service. The old label "Extended Team (Offshore)" saved in
// lead summaries ("Maps to: ... Extended Team (Offshore) (6 roles)", written
// for companies hiring several IT roles) becomes "Extended Team"; it is not an
// offshore request. Safe to run on every deploy. DRY_RUN=1 lists only.
const { PrismaClient } = require('@prisma/client');
const { allLeads } = require('../src/lib/allLeads');
const { isSalesLead } = require('../src/lib/salesLeads');

const OFFSHORE = /\b(offshore|nearshore|team in india|india[- ]based (team|developers|engineers)|global capability cent(er|re)|offshore development cent(er|re)|odc|outsourc\w+ (to|in) (india|another country|abroad))\b/i;

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

function leadText(lead) {
  const signals = lead.signals || {};
  const req = signals.requirement || {};
  return [
    lead.intentSignal,
    signals.sourceTitle,
    signals.searchContext,
    req.headline,
    req.summary,
    ...(req.sections || []).flatMap((section) => [section.title, ...(section.bullets || [])]),
    signals.linkedinPost && signals.linkedinPost.text,
    signals.inbound && signals.inbound.message,
  ]
    .filter((part) => typeof part === 'string')
    .join(' ');
}

const OLD_LABEL = 'Extended Team (Offshore)';
const withoutOldLabel = (text) => text.split(OLD_LABEL).join(' ');

/** The lead's saved details with the old label replaced (null when it isn't there). */
function relabelled(signals) {
  const json = JSON.stringify(signals || {});
  return json.includes(OLD_LABEL) ? JSON.parse(json.split(OLD_LABEL).join('Extended Team')) : null;
}

async function main() {
  // Old label inside saved summaries, on any lead (funded leads keep it in
  // "Maps to Amzur services" even when their main service is another one).
  const labelled = (await allLeads(prisma)).filter((lead) => !isSalesLead(lead));
  let summaries = 0;
  for (const lead of labelled) {
    const signals = relabelled(lead.signals);
    if (!signals) continue;
    summaries++;
    if (!dryRun) await prisma.lead.update({ where: { id: lead.id }, data: { signals } });
  }
  if (summaries) console.log(`Extended Team split: old label replaced in ${summaries} lead summaries${dryRun ? ' (DRY RUN)' : ''}`);

  const leads = (await prisma.lead.findMany({ where: { lob: 'Offshore' }, select: { id: true, companyName: true, intentSignal: true, recommendedService: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  let extended = 0;
  let offshore = 0;
  for (const lead of leads) {
    const keepOffshore = (lead.signals && lead.signals.addedManually) || OFFSHORE.test(withoutOldLabel(leadText(lead)));
    const data = keepOffshore ? { recommendedService: 'Offshore Extended Team' } : { lob: 'Extended', recommendedService: 'Extended Team' };
    if (keepOffshore) offshore++;
    else extended++;
    if (!keepOffshore) console.log(`Extended Team split: ${lead.companyName} -> Extended Team${dryRun ? ' (DRY RUN)' : ''}`);
    if (!dryRun && (data.lob || lead.recommendedService !== data.recommendedService)) await prisma.lead.update({ where: { id: lead.id }, data });
  }
  console.log(`Extended Team split: ${extended} -> Extended Team, ${offshore} stay Offshore Extended Team${dryRun ? ' (DRY RUN)' : ''}`);
}

main()
  .catch((error) => {
    console.error('Extended Team split failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
