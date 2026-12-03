// Find what kind of company each recent lead is, when its LinkedIn industry
// isn't known: first its LinkedIn company page as search results show it
// (1 Tavily search each; LinkedIn itself is never fetched), then the AI
// (needs OpenAI credits). Stores linkedinIndustry / linkedinDescription /
// aiIndustry on signals.company; the dashboard then hides software / internet
// product companies and IT services firms (lib/techCompany.js).
//
//   node scripts/classify-company-industry.js [--limit N]          (dry run)
//   node scripts/classify-company-industry.js [--limit N] --save   (stores them)
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { aiCompanyIndustry } = require('../src/lib/companyIndustryAi');
const { findLinkedInIndustry } = require('../src/lib/companyProfile');
const { techCompanyReason } = require('../src/lib/techCompany');
const { shownInMainList } = require('../src/lib/leadVisibility');
const { checkIcp } = require('../src/lib/icp');

const SAVE = process.argv.includes('--save');
const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg > -1 && /^\d+$/.test(process.argv[limitArg + 1] || '') ? parseInt(process.argv[limitArg + 1], 10) : Infinity;
const DAYS = 60;

(async () => {
  const prisma = new PrismaClient();
  const leads = await prisma.lead.findMany({ where: { discoveredAt: { gte: new Date(Date.now() - DAYS * 86400000) } } });
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    const company = s.company || {};
    // Only leads the dashboard shows (no searches spent on hidden ones).
    return !['inbound_form', 'linkedin_post'].includes(s.leadType) && !s.addedManually && !company.linkedinIndustry && !company.aiIndustry && shownInMainList(lead, checkIcp(lead));
  });
  console.log(`${todo.length} of ${leads.length} recent leads shown on the dashboard have no industry${SAVE ? '' : ' (dry run)'}; checking ${Math.min(LIMIT, todo.length)}`);
  let removed = 0;
  let aiAvailable = true;
  for (const lead of todo.slice(0, LIMIT)) {
    const s = lead.signals || {};
    const found = { ...(s.company || {}) };
    const linkedIn = await findLinkedInIndustry(lead.companyName).catch(() => null);
    if (linkedIn) Object.assign(found, { linkedinIndustry: linkedIn.linkedinIndustry || null, linkedinDescription: linkedIn.linkedinDescription || null, linkedinUrl: found.linkedinUrl || linkedIn.linkedinUrl });
    if (!found.linkedinIndustry && aiAvailable) {
      const aiIndustry = await aiCompanyIndustry({ name: lead.companyName, website: found.website || lead.website, description: found.linkedinDescription || found.description, context: lead.intentSignal || s.sourceTitle || '' });
      if (aiIndustry) found.aiIndustry = aiIndustry;
      else aiAvailable = false; // no key / credits: LinkedIn only from here
    }
    const tech = techCompanyReason({ ...lead, signals: { ...s, company: found } });
    if (tech) removed++;
    const what = found.linkedinIndustry ? `LinkedIn: ${found.linkedinIndustry}` : found.aiIndustry ? `AI: ${found.aiIndustry}` : found.linkedinDescription ? `LinkedIn description: ${found.linkedinDescription.slice(0, 70)}` : 'not found';
    console.log(`${tech ? 'REMOVE' : 'keep  '}  ${lead.companyName}: ${what}`);
    if (SAVE && (linkedIn || found.aiIndustry)) await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...s, company: found } } });
  }
  console.log(`${removed} would be hidden as IT / software companies${SAVE ? ' (saved)' : ''}.`);
  await prisma.$disconnect();
})();
