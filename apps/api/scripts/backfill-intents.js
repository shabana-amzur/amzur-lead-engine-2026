// Clear intent lines for saved leads (decided 2026-12-03, "intent should be
// clear"), as new scans write them:
//   job posts        the full job title, the open IT roles for a team
//                    (lib/jobIntent.js); NetSuite jobs as lib/netsuiteHiring.js
//   LinkedIn asks    the service asked for, when the intent is only a line of
//                    business ("Asked on LinkedIn for Application Development")
//   website enquiries the service asked about, instead of "Contacted Amzur
//                    through the website"
// Funding and new-leader / acquisition leads already say what happened.
// Lists the changes; --save stores them.
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const lib = (name) => require(path.join(__dirname, '..', 'src', 'lib', name));
const { jobBoardOf } = lib('jobBoard.js');
const { hiringIntent } = lib('jobIntent.js');
const { netsuiteIntent } = lib('netsuiteHiring.js');
const { linkedInIntent, contactIntent } = lib('askIntent.js');
const { LOB_SERVICES } = require(path.join(__dirname, '..', 'src', 'config', 'lobServices.js'));

const save = process.argv.includes('--save');
const prisma = new PrismaClient();

function intentFor(lead) {
  const s = lead.signals || {};
  const req = s.requirement || {};
  if (s.outsideTeam) return null; // says it already (lib/outsideTeam.js)
  if (s.netsuiteHiring) return netsuiteIntent(s.netsuiteHiring.jobTitle, lead.companyName, s.netsuiteHiring.netsuiteRoles);
  if (jobBoardOf(s.tavilyUrl) || req.kind === 'job') {
    const title = s.sourceTitle || req.headline;
    if (!title) return null;
    return hiringIntent({ title, company: lead.companyName, lob: lead.lob, itRoles: s.openItRoles ? s.openItRoles.itRoles : null, roles: s.openItRoles ? s.openItRoles.roles : [] });
  }
  if (s.leadType === 'linkedin_post') {
    // Only a bare line of business is replaced (an intent written by hand stays).
    if (lead.intentSignal !== `Asked on LinkedIn for ${LOB_SERVICES[lead.lob]}`) return null;
    const text = [s.linkedinPost && s.linkedinPost.text, s.sourceTitle, req.headline, req.summary].filter(Boolean).join(' ');
    return linkedInIntent({ lob: lead.lob, text });
  }
  if (s.leadType === 'inbound_form') {
    if (lead.intentSignal !== 'Contacted Amzur through the website') return null;
    const inbound = s.inbound || {};
    return contactIntent({ lob: lead.lob, message: inbound.message || req.summary || '', pageTitle: inbound.pageTitle || s.sourceTitle || '' });
  }
  return null;
}

async function main() {
  const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, lob: true, intentSignal: true, signals: true } });
  let changed = 0;
  for (const lead of leads) {
    const next = intentFor(lead);
    if (!next || next === lead.intentSignal) continue;
    changed++;
    console.log(`${String(lead.lob).padEnd(12).slice(0, 12)} | ${lead.companyName.slice(0, 24).padEnd(24)} | ${lead.intentSignal}  ->  ${next}`);
    if (save) await prisma.lead.update({ where: { id: lead.id }, data: { intentSignal: next } });
  }
  console.log(`\n${changed} intents ${save ? 'updated' : 'would change (run with --save to store)'}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
