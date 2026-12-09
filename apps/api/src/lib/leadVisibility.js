// Which saved leads the dashboard's main list shows, shared by the leads route
// (routes/leads.ts) and the scan alert email (lib/alerts.js) so the email
// never lists a lead the dashboard hides. CommonJS so scripts and tests can use it.
const { maxAgeFor, archiveFor, isRecent, isHiringLead, ageInDays } = require('../config/recency');
const { regionAllows, isOutsideRegion } = require('./geography');
const { leadPublicSectorReason } = require('./publicSector');
const { isWorkedOn } = require('./followUp');
const { isServicesFirm } = require('./staffing');
const { jobBoardOf } = require('./jobBoard');
const { assessEnquiry } = require('./inbound');
const { techCompanyReason, isSaasProduct } = require('./techCompany');
const { leadDefenseReason } = require('./defense');
const { leadProviderJobReason } = require('./providerHiring');
const { HIRING_LOBS } = require('./searchValidation');
const { isNetSuiteHiringLead } = require('./netsuiteHiring');
const { netsuiteRelationship } = require('./netsuiteRelationship');

// In a target region (or location unknown), and the kind of work wanted there
// (Africa: ERP / NetSuite only).
function inTargetRegion(lead) {
  const s = lead.signals || {};
  // Someone who contacted Amzur is always shown, wherever they are.
  if (s.leadType === 'inbound_form') return true;
  // Posts someone added by hand (and confirmed with "Save anyway" if a check failed).
  if (s.addedManually) return true;
  // Outside the target regions (USA, UAE, Europe, Africa), e.g. India since 2026-12-01.
  if (isOutsideRegion(s.geography)) return false;
  // Public bodies outside the USA are not Amzur leads (since 2026-12-01; US ones are since 2026-12-08).
  if (leadPublicSectorReason(lead)) return false;
  // A job posting from an IT services / consulting / staffing firm is a competitor hiring,
  // unless the team decided otherwise: verified it, or moved it back after the
  // automatic NetSuite exclusion (Cologix, a data-centre company LinkedIn lists as
  // "IT Services and IT Consulting", 2026-12-07).
  const teamKept = !!s.workflow?.verified || (!!s.netsuiteExclusion && s.workflow?.status !== 'not_relevant');
  // A SaaS product company LinkedIn labels "IT services" is kept (lib/techCompany.js, 2026-12-08).
  if (jobBoardOf(s.tavilyUrl) && isServicesFirm(s.company?.linkedinIndustry) && !teamKept && !isSaasProduct(lead)) return false;
  // Read on the job page itself: a competitor named in the title, a firm hiring
  // for its client or calling itself a consultancy, or government-contract work (2026-12-05).
  if (leadProviderJobReason(lead)) return false;
  // The job posting refuses outside staffing / recruiting firms (LeoLabs, 2026-12-08),
  // read on the board by the role recount; same team override.
  if (HIRING_LOBS.has(lead.lob) && s.openItRoles?.agencyNotice && !teamKept) return false;
  // The posting needs a US security clearance (P-1 AI, 2026-12-09), same team override.
  if (s.openItRoles?.clearance && !teamKept) return false;
  // IT and software companies are not leads (2026-12-03), with the same team override.
  if (techCompanyReason(lead) && !teamKept) return false;
  // A job posting is only an IT Staffing / Extended Team lead, not a requirement
  // for ERP, Cloud, AI or another service (2026-12-03), except a NetSuite
  // hiring signal (a job whose title names NetSuite, under NetSuite ERP).
  if (jobBoardOf(s.tavilyUrl) && !s.addedManually && !HIRING_LOBS.has(lead.lob) && !isNetSuiteHiringLead(lead)) return false;
  // Defence and military buyers are not leads (2026-12-03).
  if (leadDefenseReason(lead)) return false;
  const text = [lead.intentSignal, s.sourceTitle, s.searchContext, s.requirement?.headline, s.requirement?.summary]
    .filter(Boolean)
    .join(' ');
  return regionAllows(s.geography, { lob: lead.lob, text }).ok;
}

// An RFP whose deadline hasn't passed stays in the current view however old
// the post (e.g. posted 26 days ago, proposals due tomorrow).
function openDeadline(lead) {
  // Set by hand, else read from the RFP page (lib/rfpDeadline.js).
  const deadline = lead.signals?.rfp?.deadline || lead.signals?.rfp?.detectedDeadline;
  if (!deadline) return false;
  const end = new Date(`${deadline}T23:59:59`).getTime();
  return !Number.isNaN(end) && end >= Date.now();
}

// LinkedIn asks that Google lists late (user, 2026-12-08: Michael Pettit's
// Nov 10 ask was found on Dec 7, already in Older leads) stay in the current
// list for LATE_FIND_DAYS after they're found, whatever the post's age.
const LATE_FIND_DAYS = 5;

/** A LinkedIn post found in the last LATE_FIND_DAYS days. */
function foundRecently(lead) {
  return lead.signals?.leadType === 'linkedin_post' && isRecent(lead.discoveredAt, LATE_FIND_DAYS);
}

/** Posted within the service's recency window (or an RFP still open, or a LinkedIn ask just found). */
function inCurrentWindow(lead) {
  return isRecent(lead.signals?.postedAt, maxAgeFor(lead.lob, isHiringLead(lead))) || openDeadline(lead) || foundRecently(lead);
}

/**
 * In the "Older leads" tab: past the service's current window, within its
 * archive window (hiring leads: 45-60 days, others 20-30). An open RFP or a
 * LinkedIn ask found in the last few days is in the current list instead.
 */
function inOlderWindow(lead) {
  if (openDeadline(lead) || foundRecently(lead)) return false;
  const age = ageInDays(lead.signals?.postedAt);
  return age !== null && age > maxAgeFor(lead.lob, isHiringLead(lead)) && age <= archiveFor(lead.lob, isHiringLead(lead));
}

/** Still worth contacting: not a closed job, deleted post or non-request, nor an internal test enquiry. */
function stillOpen(lead) {
  const s = lead.signals || {};
  if (s.leadType === 'inbound_form' && assessEnquiry(s).status === 'internal') return false;
  // Leads the team is working on stay when the post or posting is gone (2026-12-07).
  // (The daily recheck also marks a deleted post isRequest: false; that alone doesn't hide it.)
  if (isWorkedOn(lead)) return !!s.linkedinPost?.removed || s.linkedinPost?.isRequest !== false;
  return s.jobOpen !== false && !s.linkedinPost?.removed && s.linkedinPost?.isRequest !== false;
}

/**
 * Whether the dashboard's main list shows the lead.
 * @param {object} lead
 * @param {{ status: string }} icp from checkIcp(lead)
 * @param {{ allowUnverifiedNetSuite?: boolean }} [options] also pass NetSuite leads
 *   still being verified (the company lookups that can verify them).
 */
function shownInMainList(lead, icp, { allowUnverifiedNetSuite = false } = {}) {
  const s = lead.signals || {};
  if (s.workflow?.status === 'not_relevant') return false;
  // NetSuite leads: only companies that use NetSuite themselves (2026-12-07).
  const netsuite = netsuiteRelationship(lead);
  if (netsuite && netsuite.relationship !== 'end_user' && !(allowUnverifiedNetSuite && netsuite.relationship === 'unverified')) return false;
  if (!inCurrentWindow(lead) || !inTargetRegion(lead) || !stillOpen(lead)) return false;
  return icp.status !== 'outside' || s.leadType === 'inbound_form';
}

/**
 * Whether the lead appears in any dashboard list: the main list, Older leads,
 * Not relevant, Verified, Enquiries or NetSuite unverified. Leads in none of
 * them are deleted on deploy (scripts/remove-hidden-leads.js, user 2026-12-09:
 * "Remove these hidden leads completely, so that our database will be lighter").
 * Errs on the side of keeping: a lead being NetSuite-verified, or whose dates
 * put it in either window, counts as listed.
 * @param {object} lead
 * @param {{ status: string }} icp from checkIcp(lead)
 */
function listedOnDashboard(lead, icp) {
  const s = lead.signals || {};
  if (s.leadType === 'inbound_form' || s.addedManually) return true;
  if (s.workflow?.status === 'not_relevant' || s.workflow?.verified) return true;
  const netsuite = netsuiteRelationship(lead);
  if (netsuite && netsuite.relationship === 'unverified') return true;
  if (netsuite && netsuite.relationship !== 'end_user') return false;
  if (!inTargetRegion(lead) || !stillOpen(lead)) return false;
  if (icp.status === 'outside') return false;
  return inCurrentWindow(lead) || inOlderWindow(lead);
}

module.exports = { inTargetRegion, openDeadline, foundRecently, LATE_FIND_DAYS, inCurrentWindow, inOlderWindow, stillOpen, shownInMainList, listedOnDashboard };
