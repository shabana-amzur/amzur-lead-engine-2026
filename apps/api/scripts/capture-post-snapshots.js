// Screenshots of verified LinkedIn leads' posts that don't have one yet
// (lib/postSnapshot.js): leads verified before screenshots were taken on
// "Verified" (2026-12-07), or whose screenshot failed. Only live posts; a
// few per run (microlink.io free plan, about 50 a day).
const { PrismaClient } = require('@prisma/client');
const { captureLinkedInSnapshot } = require('../src/lib/postSnapshot');
const { isWorkedOn } = require('../src/lib/followUp');
const { isSalesLead } = require('../src/lib/salesLeads');

const prisma = new PrismaClient();
const LIMIT = Number(process.env.LIMIT || 10);

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    return s.leadType === 'linkedin_post' && isWorkedOn(lead) && !(s.postSnapshot && s.postSnapshot.id) && !(s.linkedinPost && s.linkedinPost.removed);
  });
  let taken = 0;
  for (const lead of todo.slice(0, LIMIT)) {
    const shot = await captureLinkedInSnapshot(prisma, lead.id).catch((error) => {
      console.log(`   Post screenshot failed: ${lead.companyName}: ${error.message}`);
      return null;
    });
    if (shot) taken++;
  }
  console.log(`Post screenshots: ${taken} taken of ${Math.min(todo.length, LIMIT)} verified LinkedIn leads without one`);
}

main()
  .catch((error) => {
    console.error('Post screenshots failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
