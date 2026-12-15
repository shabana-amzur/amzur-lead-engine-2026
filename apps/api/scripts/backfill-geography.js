// Tag every lead with its region (USA, UAE, Europe, India, Other, Unknown)
// using the rules in src/lib/geography.js. Uses only stored data (no network),
// so it re-runs on every deploy and picks up rule changes. DRY_RUN=1 prints counts.
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { leadGeography, linkedInGeography } = require(path.join(__dirname, '..', 'src', 'lib', 'geography.js'));
const { isSalesLead } = require('../src/lib/salesLeads');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, hq: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  const counts = {};
  let changed = 0;
  for (const lead of leads) {
    const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    // Inbound leads keep the visitor's own country (Kenya became Africa on 2026-12-01).
    if (signals.leadType === 'inbound_form' && signals.geography && signals.geography !== 'Unknown') {
      if (signals.geography === 'Kenya') {
        counts.Africa = (counts.Africa || 0) + 1;
        changed++;
        if (!dryRun) await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, geography: 'Africa' } } });
      }
      continue;
    }
    // LinkedIn posts: the author's profile location when known, else the post.
    const geo = signals.leadType === 'linkedin_post' && signals.authorLocation
      ? linkedInGeography({ author: signals.authorLocation, text: `${signals.sourceTitle || ''} ${signals.searchContext || ''}` })
      : leadGeography({
          requirement: signals.requirement,
          profile: signals.company,
          hq: lead.hq,
          text: `${lead.companyName} ${signals.sourceTitle || ''} ${signals.searchContext || ''}`,
        });
    counts[geo.region] = (counts[geo.region] || 0) + 1;
    if (signals.geography === geo.region && signals.location === geo.location) continue;
    changed++;
    if (!dryRun) {
      await prisma.lead.update({
        where: { id: lead.id },
        data: { signals: { ...signals, geography: geo.region, location: geo.location } },
      });
    }
  }
  console.log(`Geography backfill: ${JSON.stringify(counts)}; ${changed} updated${dryRun ? ' (DRY RUN)' : ''}.`);
}

main()
  .catch((error) => {
    console.error('Geography backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
