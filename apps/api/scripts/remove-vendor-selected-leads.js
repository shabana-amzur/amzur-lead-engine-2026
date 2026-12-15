// Re-read press / news / RFP leads for intent (see src/lib/vendorIntent.js):
// - move to Not relevant those announcing a vendor already selected, a contract awarded, a
//   partnership, a go-live or a case study, or with no technology requirement;
// - flag unclear ones as "Review required" (signals.vendorStatus = 'review');
// - mark genuine open requirements (signals.vendorStatus = 'open').
// Job postings, LinkedIn posts, funded-company leads and trigger-event leads
// (new leader, acquisition: their evidence is the event itself, not
// a request to read for a vendor choice) are left alone; a "Review required"
// flag this script put on trigger leads before 2026-12-02 is removed (it
// deleted BitGo's new-CFO lead as "no technology requirement").
// Discovery applies the same check going forward; this handles leads saved before it existed.
// Safe to run repeatedly (already-checked leads are skipped unless RECHECK=1).
// DRY_RUN=1 lists what would change.
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
// Leads the team is working on (verified, followed up) are never deleted here (2026-12-07).
const { isWorkedOn } = require('../src/lib/followUp');
const { markedNotRelevant, moveToNotRelevant, restoredByTeam } = require('../src/lib/notRelevant');
const { classifyVendorIntent } = require('../src/lib/vendorIntent');
const { isAtsUrl } = require('../src/lib/atsPostings');
const { isSalesLead } = require('../src/lib/salesLeads');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';
const recheck = process.env.RECHECK === '1';

// Any job posting, whichever site it's on (Workday, iCIMS, a company's own careers
// page ...), not only Greenhouse / Lever / "jobs." links: a job ad read as a press
// article is deleted as "no technology requirement" (2026-12-14).
const isJobPosting = (signals) =>
  /greenhouse\.io|lever\.co|\/\/jobs\./i.test(signals.tavilyUrl || '') || isAtsUrl(signals.tavilyUrl || '') || signals.requirement?.kind === 'job' || !!signals.hiringType;

const NOT_READ_FOR_VENDOR = new Set(['linkedin_post', 'funded_hiring', 'trigger_event']);

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, leadScore: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  // Undo vendor flags put on trigger-event leads by earlier runs.
  for (const lead of leads) {
    const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    if (signals.leadType !== 'trigger_event' || (!signals.vendorStatus && !signals.vendorCheck)) continue;
    const { vendorStatus, vendorCheck, ...rest } = signals;
    console.log(`Vendor check: cleared "${vendorStatus || 'checked'}" on trigger lead ${lead.companyName}${dryRun ? ' (DRY RUN)' : ''}`);
    if (!dryRun) await prisma.lead.update({ where: { id: lead.id }, data: { signals: rest } });
  }
  const candidates = leads.filter((lead) => {
    const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    if (NOT_READ_FOR_VENDOR.has(signals.leadType) || isJobPosting(signals) || markedNotRelevant(lead) || isWorkedOn(lead) || restoredByTeam(lead)) return false;
    return recheck || !signals.vendorCheck;
  });

  const toMove = [];
  const updates = [];
  for (const lead of candidates) {
    const signals = lead.signals || {};
    const title = signals.sourceTitle || signals.requirement?.headline || '';
    const text = [signals.searchContext, signals.requirement?.summary].filter(Boolean).join(' ');
    const check = await classifyVendorIntent({ title, text, url: signals.tavilyUrl });
    const label = `${lead.companyName} | ${title.slice(0, 90)} -> ${check.decision} (${check.reason})`;
    if (check.decision === 'exclude') {
      toMove.push({ lead, reason: check.reason });
      console.log(`  not relevant  ${label}`);
      continue;
    }
    const needsReview = check.decision === 'review';
    console.log(`  ${needsReview ? 'review' : 'open  '}  ${label}`);
    updates.push({
      id: lead.id,
      data: {
        // Unclear leads aren't qualified automatically: keep them out of "high intent".
        ...(needsReview && lead.leadScore > 64 ? { leadScore: 64 } : {}),
        signals: {
          ...signals,
          vendorStatus: needsReview ? 'review' : 'open',
          vendorCheck: { status: check.status, reason: check.reason, method: check.method, checkedAt: new Date().toISOString() },
        },
      },
    });
  }

  console.log(
    `${candidates.length} press/news leads checked: ${toMove.length} to Not relevant, ` +
      `${updates.filter((u) => u.data.signals.vendorStatus === 'review').length} review required, ` +
      `${updates.filter((u) => u.data.signals.vendorStatus === 'open').length} open.`
  );
  if (dryRun) {
    console.log('DRY RUN: nothing changed.');
    return;
  }

  for (const { lead, reason } of toMove) await moveToNotRelevant(prisma, lead, `No open requirement in the news story: ${reason}`);
  for (const update of updates) await prisma.lead.update({ where: { id: update.id }, data: update.data });
  console.log(`Moved ${toMove.length} leads to Not relevant; updated ${updates.length}.`);
}

main()
  .catch((error) => {
    console.error('Failed to check vendor-selected leads:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
