// Classify how each IT Staffing lead's company is filling the role (lib/hiringType.js,
// user, 2026-12-11): Direct Contract / External Staffing / Unclear. Reads the full
// posting again (benefits and vendor wording aren't in the saved summary) and saves
// signals.hiringType. Leads already marked Not relevant are left alone; a posting
// that can't be read is skipped (the next run tries again).
//
//   node scripts/classify-hiring-type.js --env .env.live            (dry run)
//   node scripts/classify-hiring-type.js --env .env.live --apply [--force]
const path = require('node:path');
const dotenv = require('dotenv');

async function main() {
  const args = process.argv.slice(2);
  const envAt = args.indexOf('--env');
  const envFile = path.resolve(__dirname, '..', envAt >= 0 ? args[envAt + 1] : '.env');
  const apply = args.includes('--apply');
  const force = args.includes('--force');
  dotenv.config({ path: envFile, override: true });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).hostname} (${path.basename(envFile)})${apply ? '' : ' — dry run'}`);

  const { PrismaClient } = require('@prisma/client');
  const { findRequirementDetails } = require('../src/lib/requirementDetails');
  const { classifyHiring } = require('../src/lib/hiringType');
  const { contractPosting } = require('../src/lib/staffing');
  const prisma = new PrismaClient();
  try {
    const leads = await prisma.lead.findMany({ where: { lob: 'Staffing' }, select: { id: true, companyName: true, signals: true } });
    for (const lead of leads) {
      const s = lead.signals || {};
      if (s.workflow?.status === 'not_relevant') continue;
      if (s.hiringType && !force) continue;
      const url = s.tavilyUrl;
      let details = null;
      try {
        details = url ? await findRequirementDetails(url, { companyName: lead.companyName }) : null;
      } catch (error) {
        console.log(` ! ${lead.companyName}: posting not readable (${error.message})`);
        continue;
      }
      const r = s.requirement || {};
      const title = details?.headline || r.headline || s.sourceTitle || '';
      const text = [s.searchContext, r.summary, ...((r.sections || []).flatMap((x) => [x.title, ...(x.bullets || [])])), details?.fullText].filter(Boolean).join('\n');
      const contract = contractPosting({ title, facts: details?.facts || r.facts, text });
      const hiringType = { ...classifyHiring({ title, text, contract, source: details?.from || r.from || '' }), checkedAt: new Date().toISOString() };
      console.log(` - ${lead.companyName} | ${title.slice(0, 60)} | ${hiringType.label} (${hiringType.confidence}) | benefits: ${hiringType.benefits.join(', ') || '-'} | vendor: ${hiringType.vendorSignals.join(', ') || '-'}${details?.fullText ? '' : ' | (full posting not read)'}`);
      if (apply) await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...s, hiringType } } });
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
