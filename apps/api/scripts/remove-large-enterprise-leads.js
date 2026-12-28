// Move to Not relevant the leads for very large enterprises Amzur can't realistically reach
// (src/config/large-enterprises.json, or more than MAX_COMPANY_EMPLOYEES
// employees in the company profile; not for US government buyers since 2026-12-28). Discovery skips these going forward;
// this moves ones saved before that filter existed.
// Safe to run repeatedly. DRY_RUN=1 lists what would be moved.
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
// Leads the team is working on (verified, followed up) are never deleted here (2026-12-07).
const { isWorkedOn } = require('../src/lib/followUp');
const { markedNotRelevant, moveToNotRelevant, restoredByTeam } = require('../src/lib/notRelevant');
const { largeEnterpriseReason } = require('../src/lib/largeEnterprise');
const { isSalesLead } = require('../src/lib/salesLeads');
const { isUsPublicBody, leadFields } = require('../src/lib/publicSector');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, employees: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  // Inbound leads (someone contacted Amzur through amzur.com) are never touched here.
  const toMove = leads
    .filter((lead) => lead.signals?.leadType !== 'inbound_form' && !markedNotRelevant(lead) && !isWorkedOn(lead) && !restoredByTeam(lead))
    .map((lead) => ({
      lead,
      // US government buyers are judged on the RFP, not on headcount (user, 2026-12-28).
      reason: largeEnterpriseReason(lead.companyName, isUsPublicBody(leadFields(lead)) ? null : lead.employees ?? lead.signals?.company?.employees ?? null),
    }))
    .filter(({ reason }) => reason);

  if (toMove.length === 0) {
    console.log(`No large-enterprise leads (${leads.length} leads checked).`);
    return;
  }
  for (const { lead, reason } of toMove) console.log(`  ${lead.companyName} (${reason})`);

  if (dryRun) {
    console.log(`DRY RUN: would move ${toMove.length} of ${leads.length} leads to Not relevant.`);
    return;
  }
  for (const { lead, reason } of toMove) await moveToNotRelevant(prisma, lead, `Very large company, beyond our reach: ${reason}`);
  console.log(`Moved ${toMove.length} large-enterprise leads to Not relevant.`);
}

main()
  .catch((error) => {
    console.error('Failed to move large-enterprise leads:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
