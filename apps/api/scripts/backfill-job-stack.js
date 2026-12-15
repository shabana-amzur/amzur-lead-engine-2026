// Add the tech stack the job posting names (signals.requirement.stack, shown
// under "What they need" on the lead page; added 2026-12-07) to job leads read
// before then. Read from the full posting on the public Greenhouse / Lever /
// Ashby API; a posting that is gone gets the stack from the text already
// stored on the lead, so it isn't fetched again. Only the stack is changed.
// DRY_RUN=1 prints the changes only.
const { PrismaClient } = require('@prisma/client');
const { findRequirementDetails } = require('../src/lib/requirementDetails');
const { jobBoardOf, techStack } = require('../src/lib/jobBoard');
const { isSalesLead } = require('../src/lib/salesLeads');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

const storedStack = (requirement) =>
  techStack([requirement.headline, requirement.summary, ...(requirement.sections || []).flatMap((section) => section.bullets || [])].join('\n'), 8);

async function stackOf(lead) {
  const s = lead.signals;
  try {
    const details = await findRequirementDetails(s.tavilyUrl, { companyName: lead.companyName });
    if (details && details.kind === 'job' && Array.isArray(details.stack)) return { stack: details.stack, from: 'posting' };
    return { stack: storedStack(s.requirement), from: 'stored text' };
  } catch (error) {
    const status = error.response && error.response.status;
    if (status === 404 || status === 410) return { stack: storedStack(s.requirement), from: 'stored text (posting gone)' };
    return null; // network trouble: try again next time
  }
}

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    return s.requirement && s.requirement.kind === 'job' && !Array.isArray(s.requirement.stack) && jobBoardOf(s.tavilyUrl);
  });
  let updated = 0;
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (lead) => {
        const found = await stackOf(lead);
        if (!found) return;
        console.log(`Tech stack: ${lead.companyName}: ${found.stack.join(', ') || '(none named)'} [${found.from}]${dryRun ? ' (DRY RUN)' : ''}`);
        if (dryRun) return;
        // Re-read so a change made meanwhile (e.g. an eligibility check) isn't overwritten.
        const fresh = await prisma.lead.findUnique({ where: { id: lead.id }, select: { signals: true } });
        const s = fresh.signals || {};
        if (!s.requirement) return;
        await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...s, requirement: { ...s.requirement, stack: found.stack } } } });
        updated++;
      })
    );
  }
  console.log(`Job tech stacks: ${dryRun ? `${todo.length} to do` : `${updated} of ${todo.length} updated`}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
