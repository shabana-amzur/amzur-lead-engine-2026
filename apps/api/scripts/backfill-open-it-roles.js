// Re-count open IT roles on job-posting leads from the company's public
// Greenhouse / Lever / Ashby board, and keep the role titles and the careers
// page link on the lead (signals.openItRoles) so the count can be checked.
// The "· N open IT roles" part of the intent signal is updated to match.
// Only leads without the role list are done, so it runs once per lead; and,
// once, leads whose roles were saved without each posting's link and tech
// stack (added 2026-12-07 for the lead page's "Other IT roles" list), and
// once more to leave out Salesforce roles, judged on the title (2026-12-07:
// Amzur doesn't do Salesforce; counts made since carry salesforceRule 'title'),
// and SAP roles likewise (2026-12-07, sapRule 'title').
// DRY_RUN=1 prints the changes only.
const { PrismaClient } = require('@prisma/client');
const { openItRoles, jobBoardOf } = require('../src/lib/jobBoard');
const { hiringIntent } = require('../src/lib/jobIntent');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';
const ROLES_PART = /\s*·\s*\d+ open IT roles?/i;

async function main() {
  const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, lob: true, intentSignal: true, signals: true } });
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    const roles = s.openItRoles && Array.isArray(s.openItRoles.roles) ? s.openItRoles.roles : null;
    return jobBoardOf(s.tavilyUrl) && (!roles || roles.some((role) => !('url' in role)) || s.openItRoles.salesforceRule !== 'title' || s.openItRoles.sapRule !== 'title');
  });
  let updated = 0;
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (lead) => {
        const s = lead.signals || {};
        const counted = await openItRoles(s.tavilyUrl);
        if (!counted) return; // board gone or unreadable: leave as it was
        // Extended Team job leads: "Hiring 23 IT roles (7 FDE)" (lib/jobIntent.js); others keep the job title.
        const title = s.sourceTitle || (s.requirement && s.requirement.headline);
        const teamIntent = lead.lob === 'Extended' && /^Hiring /.test(lead.intentSignal || '') && title;
        const base = (lead.intentSignal || '').replace(ROLES_PART, '');
        const intentSignal = teamIntent
          ? hiringIntent({ title, company: lead.companyName, lob: 'Extended', itRoles: counted.itRoles, roles: counted.roles })
          : counted.itRoles >= 3 ? `${base} · ${counted.itRoles} open IT roles` : base;
        const before = s.openItRoles ? s.openItRoles.itRoles : '-';
        console.log(`Open IT roles: ${lead.companyName} ${before} -> ${counted.itRoles} of ${counted.totalRoles}, ${counted.salesforceRoles} Salesforce and ${counted.sapRoles} SAP left out (${counted.boardUrl}) | ${intentSignal}${dryRun ? ' (DRY RUN)' : ''}`);
        if (dryRun) return;
        await prisma.lead.update({
          where: { id: lead.id },
          data: { intentSignal, signals: { ...s, openItRoles: { ...counted, checkedAt: new Date().toISOString() } } },
        });
        updated++;
      })
    );
  }
  if (updated) console.log(`Open IT roles: ${updated} leads updated`);
}

main()
  .catch((error) => {
    console.error('Open IT roles backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
