// NetSuite leads are for companies that use NetSuite themselves (user,
// 2026-12-07). Moves saved NetSuite leads from companies that sell NetSuite /
// IT services to Not relevant and remembers those companies so scans don't fetch them again
// (lib/netsuiteRelationship.js). Runs on each deploy. DRY_RUN=1 prints the changes only.
const { PrismaClient } = require('@prisma/client');
const { removeNetSuiteProviders } = require('../src/lib/netsuiteRelationship');

const prisma = new PrismaClient();

removeNetSuiteProviders(prisma, { dryRun: process.env.DRY_RUN === '1', log: console.log })
  .then(({ removed, kept }) => console.log(`NetSuite providers: ${removed.length} moved to Not relevant, ${kept.length} kept (worked on)`))
  .catch((error) => {
    console.error('NetSuite provider removal failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
