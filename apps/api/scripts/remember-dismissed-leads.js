// Store the companies and posting links of deleted Not relevant leads, from a
// backup file, so scans don't fetch them again (lib/dismissedLeads.js).
//   node scripts/remember-dismissed-leads.js <backup.json> [--env .env.live] [--apply]
// The backup is the JSON written when the leads were deleted: { deletedAt, leads: [...] }.
const fs = require('fs');
const args = process.argv.slice(2);
const envAt = args.indexOf('--env');
require('dotenv').config(envAt >= 0 ? { path: args[envAt + 1] } : {});
const { PrismaClient } = require('@prisma/client');
const { dismissedRows, rememberDismissed, dismissedKeys } = require('../src/lib/dismissedLeads');

(async () => {
  const file = args.find((arg, i) => arg.endsWith('.json') && args[i - 1] !== '--env');
  if (!file) throw new Error('Give the backup file: node scripts/remember-dismissed-leads.js <backup.json>');
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  const leads = backup.leads || [];
  const deletedAt = backup.deletedAt ? new Date(backup.deletedAt) : new Date();
  const rows = leads.flatMap((lead) => dismissedRows(lead, deletedAt));
  const host = (process.env.DATABASE_URL || '').replace(/^.*@([^/:]+).*$/, '$1');
  console.log(`Database: ${host}${args.includes('--apply') ? '' : ' (dry run)'} | ${leads.length} leads -> ${rows.length} rows`);
  if (!args.includes('--apply')) return;
  const prisma = new PrismaClient();
  const stored = await rememberDismissed(prisma, leads, deletedAt);
  const { companies, urls } = await dismissedKeys(prisma);
  console.log(`Stored ${stored} rows; scans now skip ${companies.size} deleted companies and ${urls.size} posting links.`);
  await prisma.$disconnect();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
