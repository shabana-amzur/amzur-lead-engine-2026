// Work out the delivery options (Onshore / Nearshore / Offshore) again for
// every stored work location, so a change to the rule in lib/workLocation.js
// reaches leads already checked (2026-12-07: remote global became Offshore
// only). No model calls; a job posting is read only for an offshore /
// nearshore lead saved before travel was noted. Only changed leads are saved.
// DRY_RUN=1 prints the changes only.
const { PrismaClient } = require('@prisma/client');
const { deliveryOptions, travelQuote } = require('../src/lib/workLocation');
const { postingFields } = require('../src/lib/boardWorkLocation');
const { isSalesLead } = require('../src/lib/salesLeads');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  let updated = 0;
  for (const lead of leads) {
    const s = lead.signals || {};
    const workLocation = s.eligibility?.workLocation;
    if (!workLocation) continue;
    const base = { mode: workLocation.mode, place: workLocation.place, wording: workLocation.wording || [], region: s.geography };
    let travel = workLocation.travel;
    // Saved before travel was noted (2026-12-07): read it from the job posting.
    if (travel === undefined && deliveryOptions(base).options.some((option) => option !== 'Onshore')) {
      const fields = await postingFields(s.tavilyUrl).catch(() => null);
      travel = fields ? travelQuote(fields.text) : undefined;
    }
    const delivery = deliveryOptions({ ...base, travel });
    const stored = workLocation.delivery || {};
    if (delivery.basis === stored.basis && delivery.options.join('|') === (stored.options || []).join('|')) continue;
    console.log(`Delivery: ${lead.companyName}: ${(workLocation.delivery?.options || []).join(' / ') || 'Undetermined'} -> ${delivery.options.join(' / ') || 'Undetermined'}${dryRun ? ' (DRY RUN)' : ''}`);
    if (dryRun) continue;
    await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...s, eligibility: { ...s.eligibility, workLocation: { ...workLocation, ...(travel !== undefined ? { travel } : {}), delivery } } } } });
    updated++;
  }
  console.log(`Delivery options: ${updated} updated.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
