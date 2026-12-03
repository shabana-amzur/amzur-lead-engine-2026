// Find the submission deadline of saved RFP / tender leads that have none
// (lib/rfpDeadline.js: the RFP page, else the headline / snippet; Google News
// links are not fetched). Stores signals.rfp.detectedDeadline; a deadline set
// by hand is never touched.
//
//   node scripts/backfill-rfp-deadlines.js          (dry run: prints what it finds)
//   node scripts/backfill-rfp-deadlines.js --save   (stores it)
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { findRfpDeadline } = require('../src/lib/rfpDeadline');

const SAVE = process.argv.includes('--save');
const RFP = /\b(rfps?|rfqs?|rfis?|tenders?|request for (proposals?|quotations?|information|qualifications)|solicitations?|bids?)\b/i;

(async () => {
  const prisma = new PrismaClient();
  const leads = await prisma.lead.findMany({ where: { discoveredAt: { gte: new Date(Date.now() - 90 * 86400000) } } });
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    if (['linkedin_post', 'inbound_form'].includes(s.leadType)) return false;
    if (s.rfp && (s.rfp.deadline || s.rfp.detectedDeadline)) return false;
    return s.vendorStatus === 'open' || RFP.test(`${s.sourceTitle || ''} ${lead.intentSignal || ''}`);
  });
  console.log(`${todo.length} RFP / tender leads without a deadline${SAVE ? '' : ' (dry run)'}`);
  let found = 0;
  for (const lead of todo) {
    const s = lead.signals || {};
    const result = await findRfpDeadline({ url: s.tavilyUrl, title: s.sourceTitle || '', text: s.searchContext || '', postedAt: s.postedAt });
    if (result) found++;
    console.log(`${result ? result.detectedDeadline : 'none      '}  ${lead.companyName}${result ? ` (${result.deadlineFrom}: "${result.deadlineQuote}")` : ''}`);
    if (SAVE && result) {
      await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...s, rfp: { ...(s.rfp || {}), ...result, deadlineCheckedAt: new Date().toISOString() } } } });
    }
  }
  console.log(`${found} deadlines found${SAVE ? ' (saved)' : ''}.`);
  await prisma.$disconnect();
})();
