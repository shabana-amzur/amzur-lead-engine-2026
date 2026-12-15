// Fill in the work location from the job board's own posting fields
// (lib/boardWorkLocation.js, 2026-12-07) where the eligibility agent found
// none: leads checked before work locations were read, or where the model
// said "not stated" (Camunda: "Work from anywhere"). No model calls.
// Each lead is tried once (signals.boardWorkLocationChecked).
// DRY_RUN=1 prints the changes only.
const { PrismaClient } = require('@prisma/client');
const { boardWorkLocation } = require('../src/lib/boardWorkLocation');
const { jobBoardOf } = require('../src/lib/jobBoard');
const { isSalesLead } = require('../src/lib/salesLeads');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    const mode = s.eligibility?.workLocation?.mode;
    return s.eligibility && !s.boardWorkLocationChecked && jobBoardOf(s.tavilyUrl) && (!mode || mode === 'not_stated');
  });
  let updated = 0;
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (lead) => {
        const s = lead.signals;
        const found = await boardWorkLocation(s.tavilyUrl, { region: s.geography });
        console.log(`Work location: ${lead.companyName}: ${found ? `${found.mode}${found.place ? ` (${found.place})` : ''} → ${found.delivery.options.join(' / ') || 'Undetermined'}` : 'not settled by the posting'}${dryRun ? ' (DRY RUN)' : ''}`);
        if (dryRun) return;
        // Re-read so a change made meanwhile (e.g. an eligibility check) isn't overwritten.
        const fresh = (await prisma.lead.findUnique({ where: { id: lead.id }, select: { signals: true } })).signals || {};
        const stillMissing = fresh.eligibility && (!fresh.eligibility.workLocation || fresh.eligibility.workLocation.mode === 'not_stated');
        const eligibility = found && stillMissing ? { ...fresh.eligibility, workLocation: found } : fresh.eligibility;
        await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...fresh, eligibility, boardWorkLocationChecked: new Date().toISOString() } } });
        if (found && stillMissing) updated++;
      })
    );
  }
  console.log(`Work locations from job boards: ${dryRun ? `${todo.length} to check` : `${updated} of ${todo.length} filled in`}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
