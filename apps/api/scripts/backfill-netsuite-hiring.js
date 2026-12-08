// NetSuite hiring signals (lib/netsuiteHiring.js, decided 2026-12-03) for job
// leads saved before them: a job whose title names NetSuite / SuiteScript /
// SuiteCloud moves to NetSuite ERP with its NetSuite profile (role, service,
// existing user or adopting, skills, NetSuite roles open), contract roles
// too: NetSuite roles are only ever NetSuite ERP leads (2026-12-03). Reads the careers page (free) and asks the AI (Claude Sonnet 5.5, lib/claude.js).
// Lists the changes; --save stores them.
require('dotenv').config();
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const lib = (name) => require(path.join(__dirname, '..', 'src', 'lib', name));
const { jobBoardOf, openItRoles } = lib('jobBoard.js');
const { NETSUITE_TITLE, analyseNetSuiteJob, netsuiteIntent } = lib('netsuiteHiring.js');

const save = process.argv.includes('--save');
const prisma = new PrismaClient();

const jobTitle = (lead) => {
  const s = lead.signals || {};
  return String(s.sourceTitle || (s.requirement && s.requirement.headline) || String(lead.intentSignal || '').replace(/^hiring (for )?/i, '').split(' · ')[0]);
};

async function main() {
  const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, lob: true, intentSignal: true, signals: true } });
  const found = leads.filter((lead) => {
    const s = lead.signals || {};
    return jobBoardOf(s.tavilyUrl) && !s.addedManually && !s.netsuiteHiring && NETSUITE_TITLE.test(jobTitle(lead));
  });
  console.log(`${found.length} NetSuite job leads without a NetSuite profile`);
  for (const lead of found) {
    const s = lead.signals || {};
    const req = s.requirement || {};
    const openRoles = await openItRoles(s.tavilyUrl).catch(() => null);
    const hiring = await analyseNetSuiteJob({
      company: lead.companyName,
      title: jobTitle(lead),
      text: [req.headline, req.summary, ...(req.sections || []).flatMap((x) => [x.title, ...(x.bullets || [])]), s.searchContext].filter(Boolean).join('\n'),
      openRoles: openRoles || s.openItRoles,
    });
    console.log(`${lead.lob} -> ERP | ${lead.companyName} | ${hiring.jobTitle} | ${hiring.service} | ${hiring.status}${hiring.evidence ? ` ("${hiring.evidence.slice(0, 80)}")` : ''} | ${hiring.netsuiteRoles} NetSuite role(s) | ${hiring.method}`);
    if (save) {
      await prisma.lead.update({
        where: { id: lead.id },
        data: { lob: 'ERP', intentSignal: netsuiteIntent(hiring.jobTitle, lead.companyName, hiring.netsuiteRoles), signals: { ...s, netsuiteHiring: hiring, ...(openRoles ? { openItRoles: { ...openRoles, checkedAt: new Date().toISOString() } } : {}) } },
      });
    }
  }
  if (!save) console.log('\nNothing changed (run with --save to store).');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
