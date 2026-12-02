// Rename stored recommended services after services were renamed (2026-12-01):
//   Cloud Migration Services -> Cloud & Managed Services
//   India Dedicated Teams    -> Offshore Extended Team
//   IT Contract Staffing     -> IT Staffing (contract and long-term roles, 2026-12-02)
// Safe to run on every deploy; does nothing once done. DRY_RUN=1 counts only.
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';
const RENAMES = {
  'Cloud Migration Services': 'Cloud & Managed Services',
  'India Dedicated Teams': 'Offshore Extended Team',
  'IT Contract Staffing': 'IT Staffing',
};

async function main() {
  for (const [from, to] of Object.entries(RENAMES)) {
    if (dryRun) {
      const count = await prisma.lead.count({ where: { recommendedService: from } });
      console.log(`Service names: ${count} leads would move from "${from}" to "${to}" (DRY RUN)`);
      continue;
    }
    const { count } = await prisma.lead.updateMany({ where: { recommendedService: from }, data: { recommendedService: to } });
    if (count) console.log(`Service names: ${count} leads "${from}" -> "${to}"`);
  }
}

main()
  .catch((error) => {
    console.error('Service name backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
