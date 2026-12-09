// Delete leads that appear in no dashboard list (user, 2026-12-09: "Remove
// these hidden leads completely, so that our database will be lighter", then
// "add the automatic cleanup to the deploy"): too old for the Older leads tab,
// outside the target regions or the ICP, closed jobs, IT firms, defence ...
// The rule is listedOnDashboard in src/lib/leadVisibility.js, the same one the
// dashboard's lists use. Never deleted: leads the team is working on (verified,
// followed up, an owner, a next action or a note), leads marked Not relevant,
// website enquiries and leads added by hand.
//
// Trade-off the user accepted: scans skip companies already in the database,
// so a deleted company can be found (and filtered) again by a later scan.
//
// Runs last on each deploy, after the backfills that refresh dates, regions
// and open roles. Safe to run repeatedly. DRY_RUN=1 lists what would go.
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { isWorkedOn } = require('../src/lib/followUp');
const { checkIcp } = require('../src/lib/icp');
const { listedOnDashboard } = require('../src/lib/leadVisibility');

// A broken rule or bad data must not empty the database: above this share of
// all leads, nothing is deleted and the deploy log says why.
const MAX_SHARE = 0.4;

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

/** The team has touched the lead in some way. */
function teamTouched(lead) {
  const s = lead.signals || {};
  const w = s.workflow || {};
  const hasNote = Array.isArray(s.activity) && s.activity.some((entry) => entry && entry.type === 'note');
  return isWorkedOn(lead) || !!(w.owner || w.nextAction) || hasNote;
}

async function main() {
  const leads = await prisma.lead.findMany();
  const hidden = leads.filter((lead) => !teamTouched(lead) && !listedOnDashboard(lead, checkIcp(lead)));

  if (hidden.length === 0) {
    console.log(`No hidden leads (${leads.length} leads checked).`);
    return;
  }
  if (hidden.length > leads.length * MAX_SHARE) {
    console.warn(`remove-hidden-leads: ${hidden.length} of ${leads.length} leads would go (over ${MAX_SHARE * 100}%): nothing deleted. Check the visibility rules.`);
    return;
  }
  for (const lead of hidden) console.log(`Hidden lead${dryRun ? ' (DRY RUN)' : ''}: ${lead.companyName} | ${lead.lob} | posted ${String(lead.signals?.postedAt || '?').slice(0, 10)}`);
  if (dryRun) {
    console.log(`DRY RUN: ${hidden.length} of ${leads.length} leads would be deleted.`);
    return;
  }
  const ids = hidden.map((lead) => lead.id);
  // Their LinkedIn post screenshots go too (LeadSnapshot.leadId has no foreign key).
  const snapshots = await prisma.leadSnapshot.deleteMany({ where: { leadId: { in: ids } } });
  const { count } = await prisma.lead.deleteMany({ where: { id: { in: ids } } });
  console.log(`Deleted ${count} hidden leads and ${snapshots.count} post screenshots; ${leads.length - count} leads left.`);
}

main()
  .catch((error) => {
    console.error('remove-hidden-leads failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
