// Remove duplicate leads: older scans re-added the same company on every run.
// Keeps the highest-scoring copy of each company (earliest discovered on a tie)
// and deletes the rest. A copy the team marked "Not relevant" is always the one
// kept, so the company stays in that list instead of coming back unmarked. Safe to run repeatedly; does nothing once clean.
// DRY_RUN=1 lists what would be deleted without deleting.
const { PrismaClient } = require('@prisma/client');
// Leads the team is working on (verified, followed up) are never deleted here (2026-12-07).
const { isWorkedOn } = require('../src/lib/followUp');
const { markedNotRelevant, restoredByTeam, onlyExpired } = require('../src/lib/notRelevant');
const { isSalesLead } = require('../src/lib/salesLeads');

const dryRun = process.env.DRY_RUN === '1';

// Must match companyKey() in src/services/discoveryEngine.js.
function companyKey(name) {
  return (name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

// Order a company's copies: the one to keep first.
function keepOrder(a, b) {
  return (
    Number(isWorkedOn(b)) - Number(isWorkedOn(a)) ||
    Number(restoredByTeam(b)) - Number(restoredByTeam(a)) ||
    // A copy kept only because its posting ended gives way to the company's new posting.
    Number(onlyExpired(a)) - Number(onlyExpired(b)) ||
    Number(markedNotRelevant(b)) - Number(markedNotRelevant(a)) ||
    (b.leadScore ?? 0) - (a.leadScore ?? 0) ||
    new Date(a.discoveredAt).getTime() - new Date(b.discoveredAt).getTime()
  );
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await dedupe(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

async function dedupe(prisma) {
  const leads = await prisma.lead.findMany({
    select: { id: true, companyName: true, leadScore: true, discoveredAt: true, signals: true },
  });

  const groups = new Map();
  for (const lead of leads) {
    // Inbound leads (someone contacted Amzur through amzur.com) are never removed here.
    if (lead.signals?.leadType === 'inbound_form') continue;
    // Sales leads (src/lib/salesLeads.js) are kept even when the scan found the same company.
    if (isSalesLead(lead)) continue;
    const key = companyKey(lead.companyName);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(lead);
  }

  const toDelete = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort(keepOrder);
    const [keep, ...duplicates] = group;
    console.log(`${keep.companyName}: keeping 1 (score ${keep.leadScore}${markedNotRelevant(keep) ? ', not relevant' : ''}), removing ${duplicates.length}`);
    toDelete.push(...duplicates.map((lead) => lead.id));
  }

  if (toDelete.length === 0) {
    console.log(`No duplicate leads (${leads.length} leads checked).`);
    return;
  }

  if (dryRun) {
    console.log(`DRY RUN: would remove ${toDelete.length} duplicate leads of ${leads.length}.`);
    return;
  }

  const { count } = await prisma.lead.deleteMany({ where: { id: { in: toDelete } } });
  console.log(`Removed ${count} duplicate leads; ${leads.length - count} remain.`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Failed to remove duplicate leads:', error);
    process.exitCode = 1;
  });
}

module.exports = { keepOrder, companyKey };
