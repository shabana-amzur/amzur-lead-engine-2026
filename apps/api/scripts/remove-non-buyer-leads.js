// Move to Not relevant the leads for companies that sell rather than buy (IT services firms,
// vendors, job aggregators, career sites), as listed in
// src/config/non-buyers.json. Discovery skips these companies going forward;
// this moves ones saved before that filter existed.
// Safe to run repeatedly. DRY_RUN=1 lists what would be moved.
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
// Leads the team is working on (verified, followed up) are never deleted here (2026-12-07).
const { isWorkedOn } = require('../src/lib/followUp');
const { markedNotRelevant, moveToNotRelevant, restoredByTeam } = require(path.join(__dirname, '..', 'src', 'lib', 'notRelevant.js'));

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';
const { competitorKeys } = require(path.join(__dirname, '..', 'src', 'lib', 'competitors.js'));
// Non-buyers, and Amzur's competitors (config/competitors.json, 2026-12-02).
const nonBuyers = new Set([...require(path.join(__dirname, '..', 'src', 'config', 'non-buyers.json')).companies, ...competitorKeys()]);
const { isSalesLead } = require('../src/lib/salesLeads');

// Must match companyKey() in src/services/discoveryEngine.js.
function companyKey(name) {
  return (name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  // Inbound leads (someone contacted Amzur through amzur.com) are never touched here.
  const toMove = leads.filter((lead) => lead.signals?.leadType !== 'inbound_form' && !markedNotRelevant(lead) && !isWorkedOn(lead) && !restoredByTeam(lead) && nonBuyers.has(companyKey(lead.companyName)));

  if (toMove.length === 0) {
    console.log(`No non-buyer leads (${leads.length} leads checked).`);
    return;
  }

  console.log(`Non-buyer leads: ${toMove.map((lead) => lead.companyName).join(', ')}`);

  if (dryRun) {
    console.log(`DRY RUN: would move ${toMove.length} of ${leads.length} leads to Not relevant.`);
    return;
  }

  for (const lead of toMove) await moveToNotRelevant(prisma, lead, 'On the list of companies that sell IT services or only list jobs (a competitor, vendor or job site), not a buyer');
  console.log(`Moved ${toMove.length} non-buyer leads to Not relevant.`);
}

main()
  .catch((error) => {
    console.error('Failed to move non-buyer leads:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
