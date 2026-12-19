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
const { restoredByTeam } = require('./notRelevant');
const { leadIsFederalRfp } = require('./federalRfp');

// Why a lead is outside what the dashboard shows (region, buyer, kind of work),
// or null when it's fine: in a target region (or location unknown), and the kind
// of work wanted there (Africa: ERP / NetSuite only). The text is the reason
// shown when a cleanup moves the lead to Not relevant.
function offTargetReason(lead) {
  const s = lead.signals || {};
  // Someone who contacted Amzur is always shown, wherever they are.
  if (s.leadType === 'inbound_form') return null;
  // Posts someone added by hand (and confirmed with "Save anyway" if a check failed).
  if (s.addedManually) return null;
  // Moved back by the team after a cleanup marked it not relevant.
  if (restoredByTeam(lead)) return null;
  // Outside the target regions (USA, Canada, UAE, Europe, Africa), e.g. India since 2026-12-01.
  if (isOutsideRegion(s.geography)) return `Outside the target regions (${s.geography})`;
  // Public bodies outside the USA are not Amzur leads (since 2026-12-01; US ones are since 2026-12-08).
  const publicBody = leadPublicSectorReason(lead);
  if (publicBody) return `Public body or non-profit we don't sell to (${publicBody})`;
  // A job posting from an IT services / consulting / staffing firm is a competitor hiring,
  // unless the team decided otherwise: verified it, or moved it back after the
  // automatic NetSuite exclusion (Cologix, a data-centre company LinkedIn lists as
  // "IT Services and IT Consulting", 2026-12-07).
  const teamKept = !!s.workflow?.verified || (!!s.netsuiteExclusion && s.workflow?.status !== 'not_relevant');
  // A SaaS product company LinkedIn labels "IT services" is kept (lib/techCompany.js, 2026-12-08).
  if (jobBoardOf(s.tavilyUrl) && isServicesFirm(s.company?.linkedinIndustry) && !teamKept && !isSaasProduct(lead)) return `IT services firm hiring, a competitor (LinkedIn: ${s.company.linkedinIndustry})`;
  // Read on the job page itself: a competitor named in the title, a firm hiring
  // for its client or calling itself a consultancy, or government-contract work (2026-12-05).
  const providerJob = leadProviderJobReason(lead);
  if (providerJob) return `The job is from a firm that sells IT work: ${providerJob}`;
  // The job posting refuses outside staffing / recruiting firms (LeoLabs, 2026-12-08),
  // read on the board by the role recount; same team override.
  if (HIRING_LOBS.has(lead.lob) && s.openItRoles?.agencyNotice && !teamKept) return 'The job posting says it does not accept outside staffing firms';
  // The posting needs a US security clearance (P-1 AI, 2026-12-09), same team override.
  if (s.openItRoles?.clearance && !teamKept) return 'The job needs a US security clearance';
  // IT and software companies are not leads (2026-12-03), with the same team override.
  const tech = teamKept ? null : techCompanyReason(lead);
  if (tech) return tech;
  // A job posting is only an IT Staffing / Extended Team lead, not a requirement
  // for ERP, Cloud, AI or another service (2026-12-03), except a NetSuite
  // hiring signal (a job whose title names NetSuite, under NetSuite ERP).
  if (jobBoardOf(s.tavilyUrl) && !s.addedManually && !HIRING_LOBS.has(lead.lob) && !isNetSuiteHiringLead(lead)) return 'A job posting, not a request for this service';
  // Defence and military buyers are not leads (2026-12-03).
  const defense = leadDefenseReason(lead);
  if (defense) return defense;
  const text = [lead.intentSignal, s.sourceTitle, s.searchContext, s.requirement?.headline, s.requirement?.summary]
    .filter(Boolean)
    .join(' ');
  const allowed = regionAllows(s.geography, { lob: lead.lob, text });
  return allowed.ok ? null : `Not a service we offer in that region (${allowed.reason})`;
}

/** In a target region (or location unknown), and the kind of work wanted there. */
function inTargetRegion(lead) {
  return offTargetReason(lead) === null;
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

// An RFP whose deadline has passed is closed (user, 2026-12-17, after
// Southeast Delco's RFP, due Dec 16, was still listed): it leaves the lists
// unless the team is working on it.
function rfpClosed(lead) {
  const deadline = lead.signals?.rfp?.deadline || lead.signals?.rfp?.detectedDeadline;
  if (!deadline) return false;
  const end = new Date(`${deadline}T23:59:59`).getTime();
  return !Number.isNaN(end) && end < Date.now();
}

// An RFP that asks for money to apply is not an opportunity (user, 2026-12-19):
// read by the scan (lib/rfpFee.js). Like a closed RFP, it stays only when the
// team is working on it.
function rfpChargesFee(lead) {
  return !!lead.signals?.rfp?.applicationFee;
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

/** Still worth contacting: not a closed job or RFP, deleted post or non-request, nor an internal test enquiry. */
function stillOpen(lead) {
  const s = lead.signals || {};
  if (s.leadType === 'inbound_form' && assessEnquiry(s).status === 'internal') return false;
  if (restoredByTeam(lead)) return true;
  // Leads the team is working on stay when the post or posting is gone (2026-12-07).
  // (The daily recheck also marks a deleted post isRequest: false; that alone doesn't hide it.)
  if (isWorkedOn(lead)) return !!s.linkedinPost?.removed || s.linkedinPost?.isRequest !== false;
  return s.jobOpen !== false && !s.linkedinPost?.removed && s.linkedinPost?.isRequest !== false && !rfpClosed(lead) && !rfpChargesFee(lead) && !leadIsFederalRfp(lead);
}

/**
 * Companies whose IT job ad shows they already work with an offshore or outside
 * development team (signals.outsideTeam, lib/outsideTeam.js). No current need is
 * stated, so they have their own list, "Use offshore teams", and are left out of
 * All leads, Older leads, alerts and automatic company lookups (user,
 * 2026-12-15: "we have to show them in tool in different way stating that these
 * companies used to hire offshore team"). Ticking Verified moves one back into
 * the usual lists.
 */
function usesOffshoreTeam(lead) {
  const s = lead.signals || {};
  return !!(s.outsideTeam && s.outsideTeam.quote) && s.workflow?.verified !== true;
}

/** Whether the "Use offshore teams" list shows the lead: whatever its age or job status (the fact stays true). */
function inOffshoreList(lead, icp) {
  const s = lead.signals || {};
  if (!usesOffshoreTeam(lead) || s.workflow?.status === 'not_relevant' || s.leadType === 'sales_meeting') return false;
  return inTargetRegion(lead) && (icp.status !== 'outside' || restoredByTeam(lead));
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
  if (usesOffshoreTeam(lead)) return false;
  // NetSuite leads: only companies that use NetSuite themselves (2026-12-07).
  const netsuite = netsuiteRelationship(lead);
  if (netsuite && netsuite.relationship !== 'end_user' && !(allowUnverifiedNetSuite && netsuite.relationship === 'unverified')) return false;
  if (!inCurrentWindow(lead) || !inTargetRegion(lead) || !stillOpen(lead)) return false;
  return icp.status !== 'outside' || s.leadType === 'inbound_form' || restoredByTeam(lead);
}

/**
 * Whether the lead appears in any dashboard list: the main list, Older leads,
 * Not relevant, Verified, Enquiries, NetSuite unverified or Use offshore teams. Leads in none of
 * them are cleaned up on deploy: moved to Not relevant with hiddenReason, or
 * deleted when they only got too old (scripts/remove-hidden-leads.js, user 2026-12-09:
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
  if (inOffshoreList(lead, icp)) return true;
  const netsuite = netsuiteRelationship(lead);
  if (netsuite && netsuite.relationship === 'unverified') return true;
  if (netsuite && netsuite.relationship !== 'end_user') return false;
  if (!inTargetRegion(lead) || !stillOpen(lead)) return false;
  if (icp.status === 'outside' && !restoredByTeam(lead)) return false;
  return inCurrentWindow(lead) || inOlderWindow(lead);
}

/**
 * Why a lead that is in no dashboard list (listedOnDashboard) is hidden.
 * null: it only got too old for the Older leads tab.
 * @returns {{ reason: string, expired?: boolean }|null} expired: that posting
 *   ended, but the company may come back with a new one.
 */
function hiddenReason(lead, icp) {
  const s = lead.signals || {};
  if (!inCurrentWindow(lead) && !inOlderWindow(lead)) return null;
  const netsuite = netsuiteRelationship(lead);
  if (netsuite && netsuite.relationship === 'provider') return { reason: `Sells NetSuite / IT services, not a buyer: ${netsuite.reason}` };
  const offTarget = offTargetReason(lead);
  if (offTarget) return { reason: offTarget };
  if (s.jobOpen === false) return { reason: 'The job posting has closed', expired: true };
  if (rfpClosed(lead)) return { reason: `The RFP deadline has passed (${s.rfp.deadline || s.rfp.detectedDeadline})`, expired: true };
  if (leadIsFederalRfp(lead)) return { reason: 'Federal RFP: the team no longer pursues federal RFPs' };
  if (rfpChargesFee(lead)) return { reason: `The RFP asks for a fee to apply${s.rfp.applicationFee.fee ? ` (${s.rfp.applicationFee.fee})` : ''}` };
  if (s.linkedinPost?.removed) return { reason: 'The post was deleted on LinkedIn', expired: true };
  if (s.linkedinPost?.isRequest === false) return { reason: notARequest(s.linkedinPost.notRequestReason) };
  const outside = Object.values((icp && icp.checks) || {}).filter((check) => check.status === 'outside').map((check) => check.reason);
  if (icp && icp.status === 'outside') return { reason: `Outside the target company profile${outside.length ? `: ${outside.join('; ')}` : ''}` };
  return { reason: 'No longer fits the dashboard rules' };
}

/** The reason for a LinkedIn post that isn't someone asking for a provider. */
function notARequest(why) {
  return `The LinkedIn post is not a request for a provider${why ? `: ${why}` : ''}`;
}

module.exports = { usesOffshoreTeam, inOffshoreList, inTargetRegion, openDeadline, rfpClosed, rfpChargesFee, foundRecently, LATE_FIND_DAYS, inCurrentWindow, inOlderWindow, stillOpen, shownInMainList, listedOnDashboard, offTargetReason, hiddenReason, notARequest };
