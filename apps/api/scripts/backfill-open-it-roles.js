// Re-count open IT roles on job-posting leads from the company's public
// Greenhouse / Lever / Ashby board, and keep the role titles and the careers
// page link on the lead (signals.openItRoles) so the count can be checked.
// The "· N open IT roles" part of the intent signal is updated to match.
// Only leads without the role list are done, so it runs once per lead; and,
// once, leads whose roles were saved without each posting's link and tech
// stack (added 2026-12-07 for the lead page's "Other IT roles" list).
// DRY_RUN=1 prints the changes only.
const { PrismaClient } = require('@prisma/client');
const { openItRoles, jobBoardOf } = require('../src/lib/jobBoard');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';
const ROLES_PART = /\s*·\s*\d+ open IT roles?/i;

async function main() {
  const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, intentSignal: true, signals: true } });
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    const roles = s.openItRoles && Array.isArray(s.openItRoles.roles) ? s.openItRoles.roles : null;
    return jobBoardOf(s.tavilyUrl) && (!roles || roles.some((role) => !('url' in role)));
  });
  let updated = 0;
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (lead) => {
        const s = lead.signals || {};
        const counted = await openItRoles(s.tavilyUrl);
        if (!counted) return; // board gone or unreadable: leave as it was
        const base = (lead.intentSignal || '').replace(ROLES_PART, '');
        const intentSignal = counted.itRoles >= 3 ? `${base} · ${counted.itRoles} open IT roles` : base;
        const before = s.openItRoles ? s.openItRoles.itRoles : '-';
        console.log(`Open IT roles: ${lead.companyName} ${before} -> ${counted.itRoles} of ${counted.totalRoles} (${counted.boardUrl})${dryRun ? ' (DRY RUN)' : ''}`);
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
