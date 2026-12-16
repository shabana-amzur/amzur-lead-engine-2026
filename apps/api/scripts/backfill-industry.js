// Classify the industry of leads saved before industry detection existed
// (they all defaulted to "Technology"). Priority industries (Healthcare,
// Energy) get the same score boost new leads get, so they sort to the top.
// Reclassifies leads whose industry is missing or "Technology"; leads in an
// industry a newer one was split from (SPLIT_FROM) only move to that newer
// industry. Safe to run on every deploy. DRY_RUN=1 lists changes without saving.
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';
const industryConfig = require(path.join(__dirname, '..', 'src', 'config', 'industries.json'));
const { isSalesLead } = require('../src/lib/salesLeads');
const priorityIndustries = new Set(industryConfig.industries.filter((i) => i.priority).map((i) => i.name));

// Must match classifyIndustry() in src/services/discoveryEngine.js.
function classifyIndustry(text, companyName = '') {
  const haystack = ` ${(text || '').toLowerCase()} `;
  const name = ` ${(companyName || '').toLowerCase()} `;
  let best = industryConfig.fallback;
  let bestCount = 0;
  for (const industry of industryConfig.industries) {
    let count = 0;
    for (const keyword of industry.keywords) {
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(`[^a-z0-9]${escaped}[^a-z0-9]`);
      if (pattern.test(haystack)) count++;
      if (pattern.test(name)) count++;
    }
    if (count > bestCount) {
      best = industry.name;
      bestCount = count;
    }
  }
  return best;
}

// Industries split out of an existing one: leads filed under the key may move
// only to one of the listed industries.
const HEALTH_SPLITS = ['Pharma & Life Sciences', 'Medical Devices & Diagnostics'];
const SPLIT_FROM = {
  // F&B Manufacturing merged into a broader, priority Manufacturing (2026-12-02).
  // Distribution & Wholesale added as a priority industry (2026-12-02).
  'Retail & Consumer': ['Manufacturing', 'Distribution & Wholesale'],
  Manufacturing: ['Distribution & Wholesale'],
  // Financial Services became a priority industry (2026-12-08).
  Other: ['Manufacturing', 'Distribution & Wholesale', 'Insurance', 'Financial Services', ...HEALTH_SPLITS],
  Healthcare: HEALTH_SPLITS,
  // Insurance became its own priority industry (2026-12-01).
  'Financial Services': ['Insurance'],
};

// Industries merged into another (2026-12-02: F&B Manufacturing -> Manufacturing).
const MERGED = { 'Food & Beverage Manufacturing': 'Manufacturing' };

async function main() {
  for (const [from, to] of Object.entries(MERGED)) {
    const count = dryRun
      ? await prisma.lead.count({ where: { industry: from } })
      : (await prisma.lead.updateMany({ where: { industry: from }, data: { industry: to } })).count;
    if (count) console.log(`Industry backfill: ${count} leads "${from}" -> "${to}"${dryRun ? ' (DRY RUN)' : ''}`);
  }
  const leads = await prisma.lead.findMany({
    // Also re-check leads filed under industries a newer industry was split from:
    // only a move to that newer industry is applied for those (see SPLIT_FROM).
    where: { OR: [{ industry: null }, ...Object.keys(SPLIT_FROM).map((industry) => ({ industry }))] },
    select: { id: true, companyName: true, industry: true, leadScore: true, signals: true },
  });

  const changes = [];
  for (const lead of leads) {
    if (isSalesLead(lead)) continue; // the sales team's own leads
    // Industries checked company by company (signals.industryChecked, 2026-12-08) stay as set.
    if (lead.signals?.industryChecked) continue;
    const context = lead.signals && typeof lead.signals === 'object' ? lead.signals.searchContext || '' : '';
    const title = lead.signals && typeof lead.signals === 'object' ? lead.signals.sourceTitle || '' : '';
    const industry = classifyIndustry(`${lead.companyName} ${title} ${context}`, lead.companyName);
    if (industry === lead.industry) continue;
    // Only leads with no industry are classified from scratch. "Technology" was the
    // old default once, but it is a real industry now: re-guessing it from the
    // headline on every deploy put G2i, Branch, Stavtar and others back to "Other"
    // (2026-12-16).
    const reclassifyAny = lead.industry == null;
    if (!reclassifyAny && !(SPLIT_FROM[lead.industry] || []).includes(industry)) continue;
    // Leads already in a priority industry (e.g. Healthcare -> Pharma) already got the boost.
    const boost = priorityIndustries.has(industry) && !priorityIndustries.has(lead.industry) ? industryConfig.priorityBoost : 0;
    const leadScore = lead.leadScore == null ? lead.leadScore : Math.min(99, lead.leadScore + boost);
    changes.push({ id: lead.id, companyName: lead.companyName, industry, leadScore });
  }

  if (changes.length === 0) {
    console.log(`Industry backfill: nothing to update (${leads.length} leads checked).`);
    return;
  }

  const byIndustry = {};
  for (const change of changes) byIndustry[change.industry] = (byIndustry[change.industry] || 0) + 1;
  console.log(`Industry backfill: ${changes.length} leads -> ${JSON.stringify(byIndustry)}`);

  if (dryRun) {
    for (const change of changes) console.log(`- ${change.companyName}: ${change.industry} (score ${change.leadScore})`);
    console.log('DRY RUN: nothing saved.');
    return;
  }

  for (const change of changes) {
    await prisma.lead.update({
      where: { id: change.id },
      data: { industry: change.industry, leadScore: change.leadScore },
    });
  }
  console.log(`Industry backfill: updated ${changes.length} leads.`);
}

main()
  .catch((error) => {
    console.error('Industry backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
