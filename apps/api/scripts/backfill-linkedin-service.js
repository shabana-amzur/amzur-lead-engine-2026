// LinkedIn leads: set the service (lob) from what the post itself asks for
// (2026-12-02). Until then a post took the label of the search that found it,
// so a CRM search's "ERP" was put on an ask for a custom EMR build (Phil
// Vella). Uses the same rule as new scans (lib/lineOfBusiness.js matchLob on
// the post's text), but only where the post never mentions its current service
// (a clear mislabel). Posts that name no service keep their label, and leads
// added by hand (their service was chosen) are left alone.
// Safe to run on every deploy; does nothing once done. DRY_RUN=1 lists only.
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { matchLob, LOB_KEYWORDS } = require(path.join(__dirname, '..', 'src', 'lib', 'lineOfBusiness.js'));

// How many words of a service the text uses (0 = the post never mentions it).
const mentions = (lob, text) => {
  const entry = LOB_KEYWORDS.find(([name]) => name === lob);
  return entry ? (text.match(new RegExp(entry[1].source, 'gi')) || []).length : 0;
};

const SERVICES = {
  Cloud: 'Cloud & Managed Services',
  ERP: 'NetSuite & ERP Services',
  Solution: 'Solution Engineering',
  'Application Development': 'Application Development',
  'Legacy Modernization': 'Legacy Modernization',
  'Process Automation': 'Process Automation',
  Offshore: 'Offshore Extended Team',
  Extended: 'Extended Team',
  Staffing: 'IT Staffing',
  AI: 'AI Services',
};

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

/** The post's own words as saved: title, structured post and search snippet. */
function postText(signals) {
  const req = signals.requirement || {};
  return [
    signals.sourceTitle,
    req.headline,
    req.summary,
    ...(req.sections || []).flatMap((section) => [section.title, ...(section.bullets || [])]),
    ...(req.facts || []).map((fact) => fact.value),
    signals.linkedinPost && signals.linkedinPost.text,
    signals.searchContext,
  ]
    .filter((part) => typeof part === 'string' && part.trim())
    .join(' ');
}

async function main() {
  const leads = await prisma.lead.findMany({
    where: { signals: { path: ['leadType'], equals: 'linkedin_post' } },
    select: { id: true, companyName: true, lob: true, signals: true },
  });
  let changed = 0;
  for (const lead of leads) {
    const signals = lead.signals || {};
    if (signals.addedManually) continue;
    const text = postText(signals);
    const lob = matchLob(text);
    if (!lob || lob === lead.lob || !SERVICES[lob]) continue;
    if (lead.lob && mentions(lead.lob, text) > 0) continue; // current label is supported by the post
    changed++;
    console.log(`LinkedIn service: ${lead.companyName}: ${lead.lob} -> ${lob}${dryRun ? ' (DRY RUN)' : ''}`);
    if (!dryRun) await prisma.lead.update({ where: { id: lead.id }, data: { lob, recommendedService: SERVICES[lob] } });
  }
  console.log(`LinkedIn service: ${changed} of ${leads.length} LinkedIn leads ${dryRun ? 'would change' : 'updated'}`);
}

main()
  .catch((error) => {
    console.error('LinkedIn service backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
