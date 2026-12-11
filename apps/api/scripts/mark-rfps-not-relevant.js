// Mark every RFP / tender lead "Not relevant" (user, 2026-12-11: RFPs stopped
// completely; chose to keep the existing RFP leads in the "Not relevant" list
// rather than delete them). A lead counts as an RFP exactly as the dashboard's
// "Tender / RFP" signal does (web lib/signals.ts): not a LinkedIn post or a
// website enquiry, not a leadership / acquisition trigger, and an intent that
// mentions a tender, RFP or (SAM.gov) solicitation. Writes the same workflow fields and activity entry
// as the lead page's "Not relevant" button.
//
//   node scripts/mark-rfps-not-relevant.js --env .env.live            (dry run: lists them)
//   node scripts/mark-rfps-not-relevant.js --env .env.live --apply
const path = require('node:path');
const dotenv = require('dotenv');

const REASON = 'RFPs are no longer pursued (RFPs stopped on 2026-12-11)';

function isRfpLead(lead) {
  const signals = lead.signals || {};
  if (signals.leadType === 'linkedin_post' || signals.leadType === 'inbound_form') return false;
  if (['leadership', 'acquisition'].includes(signals.trigger?.type)) return false;
  const intent = String(lead.intentSignal || '').toLowerCase();
  return intent.includes('tender') || intent.includes('rfp') || intent.includes('solicitation');
}

async function main() {
  const args = process.argv.slice(2);
  const envAt = args.indexOf('--env');
  const envFile = path.resolve(__dirname, '..', envAt >= 0 ? args[envAt + 1] : '.env');
  const apply = args.includes('--apply');
  dotenv.config({ path: envFile, override: true });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).hostname} (${path.basename(envFile)})${apply ? '' : ' — dry run'}`);

  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, intentSignal: true, signals: true } });
    const rfps = leads.filter(isRfpLead);
    const already = rfps.filter((lead) => lead.signals?.workflow?.status === 'not_relevant');
    const toMark = rfps.filter((lead) => lead.signals?.workflow?.status !== 'not_relevant');
    console.log(`${rfps.length} RFP leads: ${already.length} already not relevant, ${toMark.length} to mark.`);
    for (const lead of toMark) {
      const workflow = lead.signals?.workflow || {};
      const stage = [workflow.verified ? 'verified' : '', workflow.status && workflow.status !== 'new' ? workflow.status : ''].filter(Boolean).join(', ');
      console.log(` - ${lead.companyName} | ${lead.intentSignal}${stage ? ` | ${stage}` : ''}`);
    }
    if (!apply) return;

    const now = new Date().toISOString();
    for (const lead of toMark) {
      const signals = lead.signals || {};
      const workflow = { status: 'new', ...(signals.workflow || {}) };
      const activity = Array.isArray(signals.activity) ? signals.activity : [];
      const entry = { type: 'status', detail: `Status: ${workflow.status.replace('_', ' ')} → not relevant (${REASON})`, by: 'Lead Discovery Engine', at: now };
      workflow.status = 'not_relevant';
      workflow.notRelevantReason = REASON;
      workflow.notRelevantBy = 'Lead Discovery Engine';
      workflow.notRelevantByEmail = null;
      workflow.notRelevantAt = now;
      workflow.updatedAt = now;
      await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, workflow, activity: [...activity, entry].slice(-200) } } });
    }
    console.log(`Marked ${toMark.length} leads not relevant.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
