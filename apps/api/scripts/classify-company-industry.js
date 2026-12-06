// Find what kind of company each recent lead is, when its LinkedIn industry
// isn't known: first its LinkedIn company page as search results show it
// (1 Tavily search each; LinkedIn itself is never fetched), then the AI
// (needs OpenAI credits). Stores linkedinIndustry / linkedinDescription /
// aiIndustry on signals.company; the dashboard then hides IT services firms
// (lib/techCompany.js; software product companies are leads since 2026-12-06).
//
//   node scripts/classify-company-industry.js [--limit N]          (dry run)
//   node scripts/classify-company-industry.js [--limit N] --save   (stores them)
//   --ai-all: ask the AI about every company lead shown (also those with a
//   LinkedIn industry, which can name the industry a software company serves,
//   e.g. Adyen "Financial Services"), without the LinkedIn lookup.
//   --recheck: companies the AI marked Unknown / Unsure get a fresh LinkedIn
//   lookup (its industry, or its About text as the description), then the AI again.
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { aiCompanyIndustry } = require('../src/lib/companyIndustryAi');
const { findLinkedInIndustry } = require('../src/lib/companyProfile');
const { techCompanyReason } = require('../src/lib/techCompany');
const { shownInMainList } = require('../src/lib/leadVisibility');
const { checkIcp } = require('../src/lib/icp');

const SAVE = process.argv.includes('--save');
const AI_ALL = process.argv.includes('--ai-all');
const RECHECK = process.argv.includes('--recheck');
// --only "Name A,Name B": recheck just these companies, whatever they were marked.
const onlyArg = process.argv.indexOf('--only');
const ONLY = onlyArg > -1 ? new Set(String(process.argv[onlyArg + 1] || '').split(',').map((n) => n.trim().toLowerCase()).filter(Boolean)) : null;
const { IT_SERVICES_LINKEDIN_INDUSTRY } = require('../src/lib/techCompany');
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
    if (['inbound_form', 'linkedin_post'].includes(s.leadType) || s.addedManually || !shownInMainList(lead, checkIcp(lead))) return false;
    if (ONLY) return ONLY.has(lead.companyName.toLowerCase());
    if (RECHECK) return /^(unknown|unsure)/i.test(company.aiIndustry || '') && !IT_SERVICES_LINKEDIN_INDUSTRY.test(company.linkedinIndustry || '');
    return (AI_ALL || !company.linkedinIndustry) && !company.aiIndustry;
  });
  console.log(`${todo.length} of ${leads.length} recent leads shown on the dashboard have no industry${SAVE ? '' : ' (dry run)'}; checking ${Math.min(LIMIT, todo.length)}`);
  let removed = 0;
  let aiAvailable = true;
  for (const lead of todo.slice(0, LIMIT)) {
    const s = lead.signals || {};
    const found = { ...(s.company || {}) };
    if (RECHECK || ONLY) delete found.aiIndustry;
    const linkedIn = AI_ALL && !RECHECK && !ONLY ? null : await findLinkedInIndustry(lead.companyName).catch(() => null);
    if (linkedIn) {
      Object.assign(found, {
        linkedinIndustry: linkedIn.linkedinIndustry || (RECHECK || ONLY ? found.linkedinIndustry : null) || null,
        linkedinDescription: linkedIn.linkedinDescription || found.linkedinDescription || null,
        linkedinUrl: linkedIn.linkedinUrl || found.linkedinUrl,
      });
    }
    const decidedByLinkedIn = IT_SERVICES_LINKEDIN_INDUSTRY.test(found.linkedinIndustry || '');
    if ((AI_ALL || RECHECK || ONLY || !found.linkedinIndustry) && !decidedByLinkedIn && aiAvailable) {
      const aiIndustry = await aiCompanyIndustry({ name: lead.companyName, website: found.website || lead.website, description: found.linkedinDescription || found.description, linkedinIndustry: found.linkedinIndustry, context: lead.intentSignal || s.sourceTitle || '' });
      if (aiIndustry) found.aiIndustry = aiIndustry;
      else aiAvailable = false; // no key / credits: LinkedIn only from here
    }
    const tech = techCompanyReason({ ...lead, signals: { ...s, company: found } });
    if (tech) removed++;
    const what = found.aiIndustry ? `AI: ${found.aiIndustry}${found.linkedinIndustry ? ` (LinkedIn: ${found.linkedinIndustry})` : ''}` : found.linkedinIndustry ? `LinkedIn: ${found.linkedinIndustry}` : found.linkedinDescription ? `LinkedIn description: ${found.linkedinDescription.slice(0, 70)}` : 'not found';
    console.log(`${tech ? 'REMOVE' : 'keep  '}  ${lead.companyName}: ${what}`);
    if (SAVE && (linkedIn || found.aiIndustry || RECHECK || ONLY)) await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...s, company: found } } });
  }
  console.log(`${removed} would be hidden as IT / software companies${SAVE ? ' (saved)' : ''}.`);
  await prisma.$disconnect();
})();
