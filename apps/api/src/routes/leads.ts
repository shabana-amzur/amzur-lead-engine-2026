import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { AuthRequest, authenticateToken } from '../middleware/auth';
import { signedInUser } from '../lib/signedInUser';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { isAdmin } = require('../lib/apiAccess');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { LEAD_MAX_AGE_DAYS, LEAD_ARCHIVE_DAYS, HIRING_MAX_AGE_DAYS, HIRING_ARCHIVE_DAYS, maxAgeFor, archiveFor, isHiringLead, isRecent, ageInDays } = require('../config/recency');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { checkIcp } = require('../lib/icp');
const { regionAllows, isOutsideRegion } = require('../lib/geography');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { leadPublicSectorReason } = require('../lib/publicSector');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { isServicesFirm } = require('../lib/staffing');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { jobBoardOf } = require('../lib/jobBoard');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { assessEnquiry } = require('../lib/inbound');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const apollo = require('../lib/apollo');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { checkIndiaPresence } = require('../lib/indiaPresence');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { scoreLead } = require('../lib/leadScore');

// ICP check + explainable score, attached to every lead the API returns.
// leadScore is replaced by the explainable score so the dashboard sorts by it.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { websiteServiceOf, secondaryServicesOf } = require('../lib/websiteServices');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { LOB_SERVICES } = require('../config/lobServices');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { noItTeamReason } = require('../lib/noItTeam');
const HIRING_LOBS = new Set(['Staffing', 'Extended', 'Offshore']);
// Can Amzur apply / reach out: the eligibility agent's verdict (lib/eligibilityAgent.js),
// with a deadline passed since the check applied on every read.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { currentEligibility, checkEligibility, modelUnavailable } = require('../lib/eligibilityAgent');

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { techStack } = require('../lib/jobBoard');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { companyStack } = require('../lib/companyStack');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { netsuiteOpportunity } = require('../lib/netsuiteOpportunity');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { netsuiteRelationship } = require('../lib/netsuiteRelationship');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { EXTENDED_LOBS } = require('../lib/extendedScore');
const { isSalesLead, buildSalesLead, nextStepsStatus, cleanPerson, peopleOf, MAX_PEOPLE } = require('../lib/salesLeads');
const { promptFor, parsePastedAnswer } = require('../lib/nextStepsPrompt');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { allLeads, highestScoreFirst } = require('../lib/allLeads');

// A job posting's tech stack. Leads read before 2026-12-07 have none stored:
// it comes from the stored posting text instead (title, summary, key bullets).
function withJobStack(lead: any) {
  const requirement = lead.signals?.requirement;
  if (!requirement || requirement.kind !== 'job' || Array.isArray(requirement.stack)) return lead;
  const text = [requirement.headline, requirement.summary, ...(requirement.sections || []).flatMap((section: any) => section.bullets || [])].join('\n');
  return { ...lead, signals: { ...lead.signals, requirement: { ...requirement, stack: techStack(text, 8) } } };
}

function withChecks(rawLead: any) {
  const lead = withJobStack(rawLead);
  const icp = checkIcp(lead);
  const score = scoreLead(lead, icp);
  // Website enquiries: internal test, junk, sales pitch or genuine.
  const enquiry = lead.signals?.leadType === 'inbound_form' ? assessEnquiry(lead.signals) : undefined;
  // The amzur.com service the need maps to ("NetSuite Data Migration").
  // A job seeker is not a lead for any service (decided 2026-12-02): no service,
  // shown as "Job seeker" on the dashboard.
  if (enquiry?.status === 'job_seeker') {
    return { ...lead, lob: null, recommendedService: null, icp, leadScore: score.score, scoreBreakdown: score.breakdown, websiteService: null, enquiry };
  }
  const websiteService = websiteServiceOf(lead);
  // The recommended service always follows the LOB (refiled leads kept their old one).
  const recommendedService = (lead.lob && LOB_SERVICES[lead.lob]) || lead.recommendedService;
  // Other services the same need calls for ("also: NetSuite Integration").
  const secondaryServices = secondaryServicesOf(lead);
  // IT Staffing / Extended Team leads at a company with no IT team of its own
  // get those extra services; the reason is shown beside them.
  const noItTeam = HIRING_LOBS.has(lead.lob) ? noItTeamReason(lead) : null;
  const eligibility = lead.signals?.leadType === 'inbound_form' ? null : currentEligibility(lead);
  // NetSuite / ERP leads: opportunity category and project status (2026-12-07).
  const erpOpportunity = netsuiteOpportunity(lead);
  // NetSuite job postings / pages: end user, provider or unverified, with the evidence (2026-12-07).
  const netsuiteRelation = netsuiteRelationship(lead);
  return { ...lead, recommendedService, icp, leadScore: score.score, scoreBreakdown: score.breakdown, ...(score.classification ? { scoreClass: score.classification, scoreNote: score.note, contactScore: score.contactScore } : {}), ...(score.note ? { scoreNote: score.note } : {}), websiteService, secondaryServices, noItTeam, eligibility, erpOpportunity, netsuiteRelation, ...(enquiry ? { enquiry } : {}) };
}

// Apollo credits are spent only when someone clicks Reveal (email / phone)
// or Get full profile and confirms; nothing else on the lead page costs credits.

// Workflow stages a lead moves through.
const STATUSES = ['new', 'contacted', 'replied', 'meeting', 'won', 'lost', 'not_relevant'];

// Append to the lead's activity log (newest last, capped).
function logActivity(signals: any, req: AuthRequest, type: string, detail: string) {
  const activity = Array.isArray(signals.activity) ? signals.activity : [];
  // The person signed in with Google (routes/auth.ts), when there is one.
  const viewer = signedInUser(req);
  const by = req.user?.email || viewer?.email || 'Lead Discovery Engine user';
  const name = viewer?.name || undefined;
  return [...activity, { type, detail, by, ...(name ? { name } : {}), at: new Date().toISOString() }].slice(-200);
}

// Actions that spend Apollo credits need a Google sign-in, so every credit
// used is recorded against a person (decided 2026-12-02).
const SIGN_IN_FOR_CREDITS = 'Sign in with Google first: Apollo credits are recorded against the person who uses them.';
function creditUser(req: AuthRequest, res: Response) {
  const user = signedInUser(req);
  if (!user) {
    res.status(401).json({ error: SIGN_IN_FOR_CREDITS, signInRequired: true });
    return null;
  }
  return user;
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { searchNews } = require('../lib/freeSources');
const { filterCompanyNews, newsName, NEWS_VERSION } = require('../lib/companyNews');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { hasFollowUp, applyFollowUp, isWorkedOn, LEAD_STATUSES } = require('../lib/followUp');
const { restoredByTeam } = require('../lib/notRelevant');
const { deleteNotRelevant } = require('../lib/deleteNotRelevant');
// Screenshots of verified leads' LinkedIn posts (2026-12-07).
const { captureLinkedInSnapshot } = require('../lib/postSnapshot');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { findAboutDescription } = require('../lib/companyAbout');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { readLinkedInPost, requirementFromPost } = require('../lib/linkedinPost');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { classifyLinkedInPost } = require('../lib/linkedinFilters');

const router = Router();

// In a target region, and the kind of work wanted there: lib/leadVisibility.js (shared with the alert email).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { inTargetRegion, openDeadline, foundRecently, inOlderWindow, usesOffshoreTeam, inOffshoreList } = require('../lib/leadVisibility');

// Get all leads with pagination and filters (protected route)
router.get('/', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    
    // Parse query parameters
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const lob = req.query.lob as string;
    const minScore = req.query.minScore ? parseInt(req.query.minScore as string) : undefined;
    const maxScore = req.query.maxScore ? parseInt(req.query.maxScore as string) : undefined;
    const source = req.query.source as string;
    const search = req.query.search as string;
    // Only leads posted online within the recency window, unless includeOlder=true.
    const includeOlder = req.query.includeOlder === 'true';
    // A date range picked on the dashboard applies to every lead; otherwise each
    // service has its own window (hiring leads: longer, config/recency.js).
    const pickedDays = parseInt(req.query.recentDays as string) || null;
    const recentDays = pickedDays || LEAD_MAX_AGE_DAYS;
    // view=older: the "Older leads" tab, posted LEAD_MAX_AGE_DAYS-LEAD_ARCHIVE_DAYS days ago.
    const olderView = req.query.view === 'older';
    // inOlderWindow (lib/leadVisibility.js): shared with the deploy cleanup of hidden leads.
    // Only target regions (USA, Canada, UAE, Europe, Africa) or unknown location, unless includeOtherRegions=true.
    // Some regions only want some work (Africa: ERP / NetSuite only).
    const includeOtherRegions = req.query.includeOtherRegions === 'true';
    // Leads clearly outside the ideal customer profile are hidden unless includeOutsideIcp=true.
    const includeOutsideIcp = req.query.includeOutsideIcp === 'true';

    // Build filter conditions
    const where: any = {};
    
    if (lob) {
      where.lob = { contains: lob, mode: 'insensitive' };
    }
    
    if (minScore !== undefined || maxScore !== undefined) {
      where.leadScore = {};
      if (minScore !== undefined) where.leadScore.gte = minScore;
      if (maxScore !== undefined) where.leadScore.lte = maxScore;
    }
    
    if (source) {
      where.source = { contains: source, mode: 'insensitive' };
    }
    
    if (search) {
      where.OR = [
        { companyName: { contains: search, mode: 'insensitive' } },
        { industry: { contains: search, mode: 'insensitive' } },
        { hq: { contains: search, mode: 'insensitive' } },
      ];
    }

    // The posting date lives in the signals JSON, so recency is filtered here
    // and pagination applied afterwards (lead volumes are small).
    const everything = Object.keys(where).length
      ? await prisma.lead.findMany({ where, orderBy: { leadScore: 'desc' } })
      : (await allLeads(prisma)).sort(highestScoreFirst);
    // Leads the sales team added after a conversation (lib/salesLeads.js) have
    // their own page (view=sales) and are never in the found-opportunity lists.
    const salesLeads = everything.filter(isSalesLead);
    const salesCount = salesLeads.length;
    if (req.query.view === 'sales') {
      const lastTouch = (lead: any) =>
        Math.max(new Date(lead.discoveredAt).getTime(), ...((lead.signals?.activity || []) as any[]).map((entry: any) => new Date(entry?.at || 0).getTime()));
      const listed = salesLeads
        .map((lead: any) => ({ ...withChecks(lead), nextStepsStatus: nextStepsStatus(lead) }))
        .sort((a: any, b: any) => lastTouch(b) - lastTouch(a));
      return res.json({
        leads: listed.slice((page - 1) * limit, page * limit),
        view: 'sales',
        salesCount,
        pagination: { total: listed.length, page, limit, totalPages: Math.ceil(listed.length / limit) },
      });
    }
    const matching = everything.filter((lead: any) => !isSalesLead(lead));
    const isNotRelevant = (lead: any) => lead.signals?.workflow?.status === 'not_relevant';
    const notRelevantCount = matching.filter(isNotRelevant).length;
    // "Use offshore teams": companies whose job ad shows they already work with an
    // offshore or outside team, with no current need stated (lib/leadVisibility.js,
    // user 2026-12-15). Their own list, left out of All leads and Older leads.
    const offshoreUsers = matching.filter((lead: any) => inOffshoreList(lead, checkIcp(lead)));
    const offshoreUsersCount = offshoreUsers.length;
    if (req.query.view === 'offshore_users') {
      const listed = offshoreUsers
        .map(withChecks)
        .sort((a: any, b: any) => new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime());
      return res.json({
        leads: listed.slice((page - 1) * limit, page * limit),
        view: 'offshore_users',
        notRelevantCount,
        salesCount,
        offshoreUsersCount,
        olderWindow: { from: LEAD_MAX_AGE_DAYS, to: LEAD_ARCHIVE_DAYS },
        hiringWindow: { current: HIRING_MAX_AGE_DAYS, from: HIRING_MAX_AGE_DAYS, to: HIRING_ARCHIVE_DAYS },
        pagination: { total: listed.length, page, limit, totalPages: Math.ceil(listed.length / limit) },
      });
    }
    // "Verified" group: leads the team ticked as verified by marketing (not also not relevant).
    const isVerified = (lead: any) => lead.signals?.workflow?.verified === true && !isNotRelevant(lead);
    const verifiedCount = matching.filter(isVerified).length;
    if (req.query.view === 'verified') {
      const verified = matching
        .filter(isVerified)
        .map(withChecks)
        .sort(
          (a: any, b: any) =>
            new Date(b.signals?.workflow?.verifiedAt || 0).getTime() - new Date(a.signals?.workflow?.verifiedAt || 0).getTime()
        );
      return res.json({
        leads: verified.slice((page - 1) * limit, page * limit),
        view: 'verified',
        verifiedCount,
        notRelevantCount,
        salesCount,
        offshoreUsersCount,
        olderWindow: { from: LEAD_MAX_AGE_DAYS, to: LEAD_ARCHIVE_DAYS },
      hiringWindow: { current: HIRING_MAX_AGE_DAYS, from: HIRING_MAX_AGE_DAYS, to: HIRING_ARCHIVE_DAYS },
        pagination: { total: verified.length, page, limit, totalPages: Math.ceil(verified.length / limit) },
      });
    }
    // view=not_relevant: the "Not relevant" group, every lead the team marked not
    // relevant (whatever its age or region), most recently marked first.
    if (req.query.view === 'not_relevant') {
      const marked = matching
        .filter(isNotRelevant)
        .map(withChecks)
        .sort(
          (a: any, b: any) =>
            new Date(b.signals?.workflow?.updatedAt || 0).getTime() - new Date(a.signals?.workflow?.updatedAt || 0).getTime()
        );
      return res.json({
        leads: marked.slice((page - 1) * limit, page * limit),
        view: 'not_relevant',
        notRelevantCount,
        salesCount,
        offshoreUsersCount,
        verifiedCount,
        olderWindow: { from: LEAD_MAX_AGE_DAYS, to: LEAD_ARCHIVE_DAYS },
      hiringWindow: { current: HIRING_MAX_AGE_DAYS, from: HIRING_MAX_AGE_DAYS, to: HIRING_ARCHIVE_DAYS },
        olderCount: matching.filter(
          (lead: any) =>
            !isNotRelevant(lead) &&
            !usesOffshoreTeam(lead) &&
            inOlderWindow(lead) &&
            inTargetRegion(lead) &&
            lead.signals?.jobOpen !== false &&
            (checkIcp(lead).status !== 'outside' || lead.signals?.leadType === 'inbound_form')
        ).length,
        pagination: { total: marked.length, page, limit, totalPages: Math.ceil(marked.length / limit) },
      });
    }
    const recent = includeOlder
      ? matching
      : olderView
        ? matching.filter(inOlderWindow)
        : matching.filter(
            (lead: any) =>
              // NetSuite hiring signals (ERP) get the job window too, as in Older leads (2026-12-09).
              isRecent(lead.signals?.postedAt, pickedDays || maxAgeFor(lead.lob, isHiringLead(lead))) ||
              openDeadline(lead) ||
              // Late-found LinkedIn asks, unless a date range was picked (that filters by posting date).
              (!pickedDays && foundRecently(lead))
          );
    const inRegion = includeOtherRegions ? recent : recent.filter(inTargetRegion);
    // Not worth contacting: job postings found to be closed, and LinkedIn posts
    // that were deleted or whose full text shows they aren't a request
    // (awareness posts, adverts, job ads).
    // Forms sent from an Amzur address are internal tests: left out unless
    // includeInternal=true (the dashboard lists them under Enquiries only).
    const includeInternal = req.query.includeInternal === 'true';
    const open = includeOlder
      ? inRegion
      : inRegion.filter(
          (lead: any) =>
            (includeInternal || !(lead.signals?.leadType === 'inbound_form' && assessEnquiry(lead.signals).status === 'internal')) &&
            // Leads the team is working on stay listed when the post or posting is gone (2026-12-07).
            // (A deleted post is also marked isRequest: false by the daily recheck.)
            // Moved back by the team after a cleanup marked it not relevant (2026-12-14).
            (restoredByTeam(lead) || (isWorkedOn(lead)
              ? !!lead.signals?.linkedinPost?.removed || lead.signals?.linkedinPost?.isRequest !== false
              : lead.signals?.jobOpen !== false && !lead.signals?.linkedinPost?.removed && lead.signals?.linkedinPost?.isRequest !== false))
        );
    // Validate every lead against the ICP before it is shown (always current,
    // so older leads are covered without a backfill).
    const checked = open.map(withChecks);
    // Inbound enquiries are shown even outside the ICP: someone asked Amzur directly.
    const inIcp = includeOutsideIcp
      ? checked
      : checked.filter((lead: any) => lead.icp.status !== 'outside' || lead.signals?.leadType === 'inbound_form' || restoredByTeam(lead));
    // Leads the team marked "not relevant" are hidden unless includeNotRelevant=true.
    const includeNotRelevant = req.query.includeNotRelevant === 'true';
    // Most recent first: newest day found first, then the higher score within
    // the same day (decided 2026-12-02; it was score first).
    // Day in the team's timezone (as the scan schedule: SCAN_TIMEZONE, India).
    const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.SCAN_TIMEZONE || 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
    const foundDay = (lead: any) => dayFormat.format(new Date(lead.discoveredAt));
    // Leads from the latest scan that found any stay at the top, marked isNew,
    // until another scan finds leads (2026-12-03): the dashboard's "N new"
    // badge opens exactly these.
    const lastFinding = await prisma.scanRun.findFirst({
      where: { newLeadsFound: { gt: 0 }, completedAt: { not: null } },
      orderBy: { startedAt: 'desc' },
    });
    const newSince = lastFinding ? new Date(lastFinding.startedAt).getTime() : null;
    const isNew = (lead: any) => newSince !== null && new Date(lead.discoveredAt).getTime() >= newSince;
    // NetSuite leads whose company isn't established as a NetSuite user (2026-12-07):
    // not in All leads; the unverified ones are listed under view=netsuite_unverified.
    const netsuiteUnverified = inIcp.filter(
      (lead: any) => lead.signals?.workflow?.status !== 'not_relevant' && lead.netsuiteRelation?.relationship === 'unverified'
    );
    if (req.query.view === 'netsuite_unverified') {
      return res.json({
        leads: netsuiteUnverified.slice((page - 1) * limit, page * limit),
        view: 'netsuite_unverified',
        netsuiteUnverifiedCount: netsuiteUnverified.length,
        notRelevantCount,
        salesCount,
        offshoreUsersCount,
        verifiedCount,
        olderWindow: { from: LEAD_MAX_AGE_DAYS, to: LEAD_ARCHIVE_DAYS },
        hiringWindow: { current: HIRING_MAX_AGE_DAYS, from: HIRING_MAX_AGE_DAYS, to: HIRING_ARCHIVE_DAYS },
        pagination: { total: netsuiteUnverified.length, page, limit, totalPages: Math.ceil(netsuiteUnverified.length / limit) },
      });
    }
    const visible = (includeNotRelevant ? inIcp : inIcp.filter((lead: any) => lead.signals?.workflow?.status !== 'not_relevant'))
      .filter((lead: any) => !lead.netsuiteRelation || lead.netsuiteRelation.relationship === 'end_user')
      .filter((lead: any) => !usesOffshoreTeam(lead))
      .map((lead: any) => ({ ...lead, isNew: isNew(lead) }))
      .sort(
        (a: any, b: any) => Number(b.isNew) - Number(a.isNew) || foundDay(b).localeCompare(foundDay(a)) || b.leadScore - a.leadScore
      );
    const total = visible.length;
    const leads = visible.slice((page - 1) * limit, page * limit);

    res.json({
      leads,
      recentDays: includeOlder ? null : recentDays,
      view: olderView ? 'older' : 'current',
      notRelevantCount,
      salesCount,
      offshoreUsersCount,
      netsuiteUnverifiedCount: netsuiteUnverified.length,
      verifiedCount,
      // The latest scan that found leads, and how many of them are in this list.
      latestFinds: lastFinding
        ? { scanAt: lastFinding.startedAt, found: lastFinding.newLeadsFound, shown: visible.filter((lead: any) => lead.isNew).length }
        : null,
      olderWindow: { from: LEAD_MAX_AGE_DAYS, to: LEAD_ARCHIVE_DAYS },
      hiringWindow: { current: HIRING_MAX_AGE_DAYS, from: HIRING_MAX_AGE_DAYS, to: HIRING_ARCHIVE_DAYS },
      // For the sidebar: leads in the Older tab (same region / closed-job rules).
      olderCount: matching.filter(
        (lead: any) => inOlderWindow(lead) &&
          !usesOffshoreTeam(lead) &&
          inTargetRegion(lead) &&
          lead.signals?.jobOpen !== false &&
          (checkIcp(lead).status !== 'outside' || lead.signals?.leadType === 'inbound_form')
      ).length,
      hiddenOlder: matching.length - recent.length,
      // Public-sector buyers are hidden by the same step as other regions: counted apart.
      hiddenPublicSector: includeOtherRegions ? 0 : recent.filter((lead: any) => lead.signals?.leadType !== 'inbound_form' && !isOutsideRegion(lead.signals?.geography) && leadPublicSectorReason(lead)).length,
      hiddenOtherRegions: includeOtherRegions ? 0 : recent.filter((lead: any) => lead.signals?.leadType !== 'inbound_form' && isOutsideRegion(lead.signals?.geography)).length,
      hiddenClosed: inRegion.length - open.length,
      hiddenOutsideIcp: checked.length - inIcp.length,
      hiddenNotRelevant: inIcp.length - visible.length,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Error fetching leads:', error);
    res.status(500).json({ error: 'Failed to fetch leads', code: (error as any)?.code ?? (error as any)?.errorCode ?? (error as any)?.name });
  }
});

// Get single lead (protected route)
// The saved screenshot of a verified lead's LinkedIn post (lib/postSnapshot.js).
router.get('/:id/post-snapshot', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const shot = await prisma.leadSnapshot.findFirst({ where: { leadId: req.params.id, kind: 'linkedin_post' }, orderBy: { takenAt: 'desc' } });
    if (!shot) return res.status(404).json({ error: 'No screenshot of this post' });
    res.setHeader('Content-Type', shot.contentType);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(Buffer.from(shot.data));
  } catch (error) {
    console.error('Post screenshot read failed:', error);
    res.status(500).json({ error: 'Failed to read the screenshot' });
  }
});

router.get('/:id', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    
    const lead = await prisma.lead.findUnique({ 
      where: { id } 
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    // The company's tech stack and legacy systems (lib/companyStack.js, lead page
    // only). None for LinkedIn posts (user, 2026-12-16: skipped from the profile).
    const signals: any = lead.signals || {};
    const shown = { ...withChecks(lead), companyStack: signals.leadType === 'linkedin_post' ? null : companyStack(lead) };
    res.json({ lead: isSalesLead(lead) ? { ...shown, nextStepsStatus: nextStepsStatus(lead) } : shown });
  } catch (error) {
    console.error('Error fetching lead:', error);
    res.status(500).json({ error: 'Failed to fetch lead', code: (error as any)?.code ?? (error as any)?.errorCode ?? (error as any)?.name });
  }
});

// Create lead (protected route)
router.post('/', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { companyName, industry, website, employees, revenue, hq, lob, outreachEmail } = req.body;

    if (!companyName) {
      return res.status(400).json({ error: 'Company name is required' });
    }

    const newLead = await prisma.lead.create({
      data: {
        companyName,
        industry,
        website,
        employees,
        revenue,
        hq,
        lob,
        outreachEmail,
        source: 'MANUAL',
        leadScore: 50,
      },
    });

    res.status(201).json({ lead: newLead });
  } catch (error) {
    console.error('Error creating lead:', error);
    res.status(500).json({ error: 'Failed to create lead' });
  }
});

// The sales team adds a lead after meeting someone and pitching Amzur's
// services (user, 2026-12-15). Needs a Google sign-in: the lead records who
// added it. The conversation becomes the lead's first team note.
router.post('/sales', async (req: AuthRequest, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google to add a lead.' });
    const built = buildSalesLead(req.body || {}, user, { lobs: Object.keys(LOB_SERVICES), statuses: LEAD_STATUSES });
    if (built.error) return res.status(400).json({ error: built.error });
    const data = { ...built.data, recommendedService: (built.data.lob && LOB_SERVICES[built.data.lob]) || null };
    const lead = await prisma.lead.create({ data });
    res.status(201).json({ lead: withChecks(lead) });
  } catch (error) {
    console.error('Adding a sales lead failed:', error);
    res.status(500).json({ error: 'Could not add the lead' });
  }
});

// Delete a sales lead added by mistake: only the person who added it, or the admin.
router.delete('/sales/:id', async (req: AuthRequest, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google to delete a lead.' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead || !isSalesLead(lead)) return res.status(404).json({ error: 'Sales lead not found' });
    const addedBy = String((lead.signals as any)?.sales?.addedByEmail || '').toLowerCase();
    if (addedBy !== user.email.toLowerCase() && !isAdmin(user.email)) {
      return res.status(403).json({ error: 'Only the person who added this lead can delete it.' });
    }
    await prisma.lead.delete({ where: { id: lead.id } });
    res.json({ deleted: true });
  } catch (error) {
    console.error('Deleting a sales lead failed:', error);
    res.status(500).json({ error: 'Could not delete the lead' });
  }
});

// People met at a sales lead's company: add one more (after a later meeting)
// or remove one (index in the list). Any signed-in team member; logged.
router.patch('/sales/:id/people', async (req: AuthRequest, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google to change the people met.' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead || !isSalesLead(lead)) return res.status(404).json({ error: 'Sales lead not found' });
    const signals: any = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    const people: any[] = [...peopleOf(lead)];
    const body = req.body || {};
    let detail: string;
    if (body.add) {
      const cleaned = cleanPerson(body.add);
      if (cleaned.error) return res.status(400).json({ error: cleaned.error });
      if (!cleaned.person) return res.status(400).json({ error: 'Enter at least a name, email or phone.' });
      if (people.length >= MAX_PEOPLE) return res.status(400).json({ error: `At most ${MAX_PEOPLE} people per lead.` });
      people.push(cleaned.person);
      detail = `Added ${cleaned.person.name || cleaned.person.email || 'a person'} to the people met`;
    } else if (Number.isInteger(body.remove) && body.remove >= 0 && body.remove < people.length) {
      const [gone] = people.splice(body.remove, 1);
      detail = `Removed ${gone?.name || gone?.email || 'a person'} from the people met`;
    } else {
      return res.status(400).json({ error: 'Nothing to change.' });
    }
    req.user = { userId: user.userId, email: user.email };
    const sales = { ...(signals.sales || {}), people };
    delete sales.person;
    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: { signals: { ...signals, sales, activity: logActivity(signals, req, 'people', detail) } },
    });
    res.json({ lead: { ...withChecks(updated), nextStepsStatus: nextStepsStatus(updated) } });
  } catch (error) {
    console.error('Changing the people met failed:', error);
    res.status(500).json({ error: 'Could not save the change' });
  }
});

// "Get next steps with Claude" on a sales lead (user, 2026-12-15): the page
// shows this prompt to copy into the person's own Claude chat and saves the
// answer they paste back, so no AI API is called (as the SEO tool's "Check
// with Claude").
router.get('/:id/next-steps/prompt', async (req: AuthRequest, res: Response) => {
  try {
    if (!signedInUser(req)) return res.status(401).json({ error: 'Sign in with Google to get next steps.' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead || !isSalesLead(lead)) return res.status(404).json({ error: 'Sales lead not found' });
    res.json({ prompt: promptFor(lead) });
  } catch (error) {
    console.error('Next-steps prompt failed:', error);
    res.status(500).json({ error: 'Could not build the prompt' });
  }
});

router.post('/:id/next-steps/answer', async (req: AuthRequest, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google to save next steps.' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead || !isSalesLead(lead)) return res.status(404).json({ error: 'Sales lead not found' });
    const parsed = parsePastedAnswer(String(req.body?.answer || '').slice(0, 60000));
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const suggestions = { ...parsed.suggestions, by: `${user.name || user.email} (via Claude chat)` };
    // Re-read so a note added meanwhile isn't lost.
    const fresh = await prisma.lead.findUnique({ where: { id: lead.id }, select: { signals: true } });
    const signals: any = fresh?.signals && typeof fresh.signals === 'object' ? fresh.signals : {};
    req.user = { userId: user.userId, email: user.email };
    const nextSteps = { ...(signals.nextSteps || {}), suggestions };
    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: { signals: { ...signals, nextSteps, activity: logActivity(signals, req, 'next_steps', 'Next steps added from Claude chat') } },
    });
    res.json({ lead: { ...withChecks(updated), nextStepsStatus: nextStepsStatus(updated) } });
  } catch (error) {
    console.error('Saving next steps failed:', error);
    res.status(500).json({ error: 'Could not save the next steps' });
  }
});

// "Ask for next steps" on a sales lead: records the request. Claude answers it
// in chat (scripts/next-steps-in-chat.js), as for "Can Amzur apply?": there is
// no AI API budget (2026-12-08).
router.post('/:id/next-steps', async (req: AuthRequest, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google to ask for next steps.' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead || !isSalesLead(lead)) return res.status(404).json({ error: 'Sales lead not found' });
    const signals: any = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    req.user = { userId: user.userId, email: user.email };
    const request = { at: new Date().toISOString(), by: user.name || user.email, byEmail: user.email };
    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: { signals: { ...signals, nextSteps: { ...(signals.nextSteps || {}), request }, activity: logActivity(signals, req, 'next_steps_asked', 'Asked for next steps') } },
    });
    res.json({ lead: { ...withChecks(updated), nextStepsStatus: nextStepsStatus(updated) } });
  } catch (error) {
    console.error('Next-steps request failed:', error);
    res.status(500).json({ error: 'Could not send the request' });
  }
});

// Update lead (protected route)
router.put('/:id', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const updatedLead = await prisma.lead.update({ 
      where: { id }, 
      data: updateData 
    });

    res.json({ lead: updatedLead });
  } catch (error) {
    console.error('Error updating lead:', error);
    res.status(500).json({ error: 'Failed to update lead' });
  }
});

// Delete selected leads from the Not relevant list (user, 2026-12-14). Needs
// Google sign-in; leads not marked Not relevant are never deleted here.
router.post('/not-relevant/delete', async (req: AuthRequest, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google to delete opportunities.' });
    const result = await deleteNotRelevant(prisma, req.body?.ids, user.name || user.email);
    if (result.error) return res.status(400).json({ error: result.error });
    console.log(`Not relevant: ${result.deleted} deleted by ${user.email}: ${result.names.join(', ')}`);
    res.json({ deleted: result.deleted, skipped: result.skipped });
  } catch (error) {
    console.error('Deleting Not relevant leads failed:', error);
    res.status(500).json({ error: 'Could not delete. Nothing was removed; try again.' });
  }
});

// Delete lead (protected route)
router.delete('/:id', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    await prisma.lead.delete({ where: { id } });
    // Website visits keep a plain leadId (no foreign key): unlink them so the
    // Website visitors page doesn't point at a lead that no longer exists.
    await prisma.webVisit.updateMany({ where: { leadId: id }, data: { leadId: null } });

    res.json({ message: 'Lead deleted successfully', id });
  } catch (error) {
    console.error('Error deleting lead:', error);
    res.status(500).json({ error: 'Failed to delete lead' });
  }
});

// ---- Apollo contacts (only when a user asks; reveals cost Apollo credits) ----

const apolloSignals = (lead: any) => {
  const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
  return { signals, saved: signals.apollo || {} };
};

// The company's website only when it was actually found (profile lookup,
// Apollo, or a free check), never lead.website, which is often a guess built
// from the company name.
const verifiedWebsite = (signals: any): string | null => signals.company?.website || signals.apollo?.company?.website || null;

// Save a newly confirmed domain as the company's website (and fix the guessed
// general inbox to match).
function withVerifiedDomain(lead: any, signals: any, domain: string | null | undefined, source: string) {
  if (!domain || verifiedWebsite(signals)) return { signals, data: {} as any };
  const website = `https://${domain}`;
  const nextSignals = { ...signals, company: { ...(signals.company || {}), website, websiteSource: source } };
  const data: any = { website };
  if (!lead.outreachEmail || /^contact@/i.test(lead.outreachEmail)) data.outreachEmail = `contact@${domain}`;
  return { signals: nextSignals, data };
}

// Bumped when the contact search changes, so leads searched the old way
// (e.g. on a guessed domain that found nobody) search again.
// 3: also reads a website the lead's own text states and re-checks leads
// that still have no confirmed website.
const CONTACT_SEARCH_VERSION = 3;

const apolloFailure = (res: Response, error: any) => {
  const status = error?.status && error.status >= 400 && error.status < 600 ? error.status : 500;
  console.error('Apollo error:', error?.message);
  res.status(status).json({ error: error?.message || 'Apollo request failed' });
};

// Whether Apollo is set up on this API.
router.get('/apollo/status', authenticateToken, (_req: AuthRequest, res: Response) => {
  res.json({ configured: apollo.isConfigured(), contactSearchVersion: CONTACT_SEARCH_VERSION });
});

// Free: find ICP decision makers at the lead's company.
router.post('/:id/contacts/search', async (req: AuthRequest, res: Response) => {
  try {
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const { signals, saved } = apolloSignals(lead);
    // Text that may state the company's website (LinkedIn "About us", the source).
    const statedText = [signals.company?.description, signals.requirement?.summary, signals.searchContext].filter(Boolean).join(' ');
    const result = await apollo.findDecisionMakers({ website: verifiedWebsite(signals), companyName: lead.companyName, lob: lead.lob, statedText });
    const nextApollo = {
      ...saved,
      candidates: result.candidates,
      matchedBy: result.matchedBy,
      searchedAt: new Date().toISOString(),
      searchVersion: CONTACT_SEARCH_VERSION,
    };
    const verified = withVerifiedDomain(lead, { ...signals, apollo: nextApollo }, result.domain, 'Confirmed through Apollo');
    const updated = await prisma.lead.update({ where: { id: lead.id }, data: { ...verified.data, signals: verified.signals } });
    res.json({ apollo: (updated.signals as any).apollo });
  } catch (error) {
    apolloFailure(res, error);
  }
});

// Signed token for Apollo's phone webhook, so only Apollo calls for our own
// leads can write phone numbers.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const crypto = require('crypto');
const webhookToken = (leadId: string, personId: string) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET || 'lead-engine').update(`${leadId}:${personId}`).digest('hex').slice(0, 32);

// Public address of this API, for Apollo to send phone numbers back to.
function publicApiUrl(req: AuthRequest): string | null {
  if (process.env.APOLLO_WEBHOOK_BASE_URL) return process.env.APOLLO_WEBHOOK_BASE_URL.replace(/\/$/, '');
  const host = req.get('x-forwarded-host') || req.get('host') || '';
  if (!host || /localhost|127\.0\.0\.1/.test(host)) return null;
  return `https://${host}`;
}

// Reveal one person. type 'email': 1 credit when found. type 'phone': the
// email reveal plus phone numbers (extra credits when found), which Apollo
// delivers to /api/leads/apollo/phone-webhook a few seconds later.
router.post('/:id/contacts/reveal', async (req: AuthRequest, res: Response) => {
  try {
    const user = creditUser(req, res);
    if (!user) return;
    const { personId, type = 'email' } = req.body || {};
    if (!/^[a-f0-9]{24}$/.test(personId || '')) return res.status(400).json({ error: 'personId is required' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const { signals, saved } = apolloSignals(lead);
    const contacts: any[] = saved.contacts || [];
    const existing = contacts.find((c) => c.id === personId);
    if (existing && (type === 'email' || existing.phoneStatus === 'found' || existing.phoneStatus === 'pending')) {
      return res.json({ apollo: saved, alreadyRevealed: true });
    }

    let webhookUrl: string | undefined;
    if (type === 'phone') {
      const base = publicApiUrl(req);
      if (!base) {
        return res.status(400).json({ error: 'Phone numbers can only be revealed on the deployed app: Apollo sends them to a public web address.' });
      }
      webhookUrl = `${base}/api/leads/apollo/phone-webhook?lead=${lead.id}&person=${personId}&token=${webhookToken(lead.id, personId)}`;
    }
    const contact = await apollo.revealContact(personId, { webhookUrl });
    if (!contact) return res.status(404).json({ error: 'Apollo could not find this person (no credit used).' });
    const merged = { ...(existing || {}), ...contact, email: contact.email || existing?.email || null, revealedBy: user.email };
    const nextApollo = { ...saved, contacts: existing ? contacts.map((c) => (c.id === personId ? merged : c)) : [...contacts, merged] };
    // A revealed person's employer domain confirms the company's website.
    const verified = withVerifiedDomain(lead, { ...signals, apollo: nextApollo }, contact.organizationDomain, 'From an Apollo contact');
    verified.signals.activity = logActivity(signals, req, 'reveal', `Revealed ${contact.name}'s ${type === 'phone' ? 'email and phone' : 'email'} in Apollo`);
    const data: any = { ...verified.data, signals: verified.signals };
    // The best revealed ICP contact becomes the lead's outreach email.
    const best = [...nextApollo.contacts].filter((c) => c.email).sort((a, b) => b.icpRank - a.icpRank)[0];
    if (best) data.outreachEmail = best.email;
    const updated = await prisma.lead.update({ where: { id: lead.id }, data });
    res.json({ apollo: (updated.signals as any).apollo });
  } catch (error) {
    apolloFailure(res, error);
  }
});

// LinkedIn leads: reveal the post's author by their LinkedIn profile (1 credit
// when found; 'phone' adds phone numbers, delivered later to the webhook).
// Apollo also returns their title and employer, which identifies the company.
router.post('/:id/linkedin/reveal-author', async (req: AuthRequest, res: Response) => {
  try {
    const user = creditUser(req, res);
    if (!user) return;
    const { type = 'email' } = req.body || {};
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const { signals, saved } = apolloSignals(lead);
    if (signals.leadType !== 'linkedin_post') return res.status(400).json({ error: 'Not a LinkedIn lead' });
    const profileUrl = signals.linkedinPost?.authorUrl || signals.authorProfileUrl;
    if (!profileUrl) return res.status(400).json({ error: 'The author’s LinkedIn profile isn’t known.' });
    const existing = saved.author;
    if (existing && (type === 'email' || ['found', 'pending'].includes(existing.phoneStatus))) {
      return res.json({ author: existing, alreadyRevealed: true });
    }

    let webhookUrl: string | undefined;
    if (type === 'phone') {
      const base = publicApiUrl(req);
      if (!base) {
        return res.status(400).json({ error: 'Phone numbers can only be revealed on the deployed app: Apollo sends them to a public web address.' });
      }
      webhookUrl = `${base}/api/leads/apollo/phone-webhook?lead=${lead.id}&person=author&token=${webhookToken(lead.id, 'author')}`;
    }
    const contact = await apollo.revealByLinkedIn(profileUrl, { webhookUrl });
    if (!contact) return res.status(404).json({ error: 'Apollo has no record of this person (no credit used).' });
    const author = { ...(existing || {}), ...contact, email: contact.email || existing?.email || null, isAuthor: true };
    const nextSignals = {
      ...signals,
      apollo: { ...saved, author },
      activity: logActivity(signals, req, 'reveal', `Revealed the post author's ${type === 'phone' ? 'email and phone' : 'email'} in Apollo`),
    };
    const data: any = { signals: nextSignals };
    if (author.email) data.outreachEmail = author.email;
    await prisma.lead.update({ where: { id: lead.id }, data });
    res.json({ author });
  } catch (error) {
    apolloFailure(res, error);
  }
});

// Website enquiries: look up the person who wrote in, by their email (1 credit
// when found): title, seniority, LinkedIn profile, location and employer. The
// employer's domain also confirms the company's website.
router.post('/:id/inbound/lookup-person', async (req: AuthRequest, res: Response) => {
  try {
    const user = creditUser(req, res);
    if (!user) return;
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const { signals, saved } = apolloSignals(lead);
    if (signals.leadType !== 'inbound_form' || !signals.inbound?.email) return res.status(400).json({ error: 'Not a website enquiry' });
    if (saved.enquirer) return res.json({ enquirer: saved.enquirer, alreadyRevealed: true });
    const person = await apollo.revealByEmail(signals.inbound.email);
    if (!person) {
      // Remember the miss so nobody pays to ask again.
      const enquirer = { notFound: true, checkedAt: new Date().toISOString() };
      await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, apollo: { ...saved, enquirer } } } });
      return res.json({ enquirer });
    }
    const enquirer = { ...person, isEnquirer: true };
    // A personal email hid the company; Apollo's record names their employer.
    const employer = !signals.inbound.company && person.organization ? person.organization : null;
    const nextSignals = {
      ...signals,
      ...(employer ? { inbound: { ...signals.inbound, company: employer }, companyChecked: false } : {}),
      apollo: { ...saved, enquirer },
      activity: logActivity(signals, req, 'reveal', `Looked up ${person.name || 'the enquirer'} in Apollo`),
    };
    const verified = withVerifiedDomain(lead, nextSignals, person.organizationDomain, 'From the enquirer’s Apollo record');
    await prisma.lead.update({
      where: { id: lead.id },
      data: {
        ...verified.data,
        ...(employer && !signals.inbound.businessEmail ? { companyName: employer } : {}),
        signals: verified.signals,
      },
    });
    res.json({ enquirer });
  } catch (error) {
    apolloFailure(res, error);
  }
});

// Apollo calls this (no login) with a revealed person's phone numbers.
router.post('/apollo/phone-webhook', async (req: any, res: Response) => {
  try {
    const { lead: leadId, person: personId, token } = req.query || {};
    if (!leadId || !personId || token !== webhookToken(String(leadId), String(personId))) {
      return res.status(403).json({ error: 'Invalid webhook token' });
    }
    // Apollo's payload lists people with phone_numbers; find this person's.
    const people: any[] = [];
    const collect = (value: any) => {
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) return value.forEach(collect);
      if (Array.isArray(value.phone_numbers)) people.push(value);
      Object.values(value).forEach((child) => typeof child === 'object' && collect(child));
    };
    collect(req.body);
    const person = people.find((p) => p.id === personId) || people[0];
    const phones = apollo.phonesFrom(person);
    if (personId === 'author') {
      const authorLead = await prisma.lead.findUnique({ where: { id: String(leadId) } });
      if (!authorLead) return res.json({ ok: true });
      const { signals: authorSignals, saved: authorSaved } = apolloSignals(authorLead);
      const author = authorSaved.author
        ? { ...authorSaved.author, phones, phone: phones[0]?.number || authorSaved.author.phone, phoneIsCompany: phones.length ? false : authorSaved.author.phoneIsCompany, phoneStatus: phones.length ? 'found' : 'none' }
        : null;
      if (author) await prisma.lead.update({ where: { id: authorLead.id }, data: { signals: { ...authorSignals, apollo: { ...authorSaved, author } } } });
      return res.json({ ok: true });
    }

    const lead = await prisma.lead.findUnique({ where: { id: String(leadId) } });
    if (!lead) return res.json({ ok: true });
    const { signals, saved } = apolloSignals(lead);
    const contacts = (saved.contacts || []).map((c: any) =>
      c.id === personId
        ? { ...c, phones, phone: phones[0]?.number || c.phone, phoneIsCompany: phones.length ? false : c.phoneIsCompany, phoneStatus: phones.length ? 'found' : 'none' }
        : c
    );
    await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, apollo: { ...saved, contacts } } } });
    res.json({ ok: true });
  } catch (error) {
    console.error('Apollo phone webhook error:', (error as any)?.message);
    res.status(500).json({ error: 'Webhook failed' });
  }
});

// 1 credit: company revenue, headcount and founding year for the ICP check.
router.post('/:id/company/enrich', async (req: AuthRequest, res: Response) => {
  try {
    const user = creditUser(req, res);
    if (!user) return;
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const { signals, saved } = apolloSignals(lead);
    const website = verifiedWebsite(signals);
    if (!website) {
      return res.status(400).json({ error: 'The company’s website isn’t confirmed yet, so Apollo can’t look it up (no credit used).' });
    }
    const company = await apollo.enrichCompany(website);
    if (!company) return res.status(404).json({ error: 'Apollo has no record of this company (no credit used).' });
    const data: any = {
      signals: {
        ...signals,
        activity: logActivity(signals, req, 'enrich', 'Got the company profile from Apollo'),
        apollo: { ...saved, company },
        company: {
          ...(signals.company || {}),
          ...(company.founded ? { founded: company.founded } : {}),
          ...(company.linkedinUrl && !signals.company?.linkedinUrl ? { linkedinUrl: company.linkedinUrl } : {}),
        },
      },
    };
    if (company.revenue) data.revenue = company.revenue;
    if (company.employees) data.employees = company.employees;
    const updated = await prisma.lead.update({ where: { id: lead.id }, data });
    res.json({ lead: withChecks(updated) });
  } catch (error) {
    apolloFailure(res, error);
  }
});

// Free, on request ("Check India presence" on the lead page, 2026-12-08):
// whether the company has its own engineers in India, from Apollo People Search
// (no credits) and its job board. Confirms the website first when it can (free).
router.post('/:id/india-presence', async (req: AuthRequest, res: Response) => {
  try {
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    let { signals } = apolloSignals(lead);
    if (signals.leadType === 'linkedin_post' || signals.leadType === 'inbound_form') {
      return res.status(400).json({ error: 'India presence is checked for company leads, not LinkedIn posts or website enquiries.' });
    }
    if (!apollo.isConfigured()) return res.status(503).json({ error: 'Apollo is not configured on the API.' });
    let data: any = {};
    let website = verifiedWebsite(signals);
    if (!website) {
      const statedText = [signals.company?.description, signals.requirement?.summary, signals.searchContext].filter(Boolean).join(' ');
      const domain = await apollo.resolveDomain(lead.companyName, apollo.domainsStatedIn(statedText)).catch(() => null);
      if (domain) {
        const verified = withVerifiedDomain(lead, signals, domain, 'Confirmed through Apollo');
        signals = verified.signals;
        data = verified.data;
        website = verifiedWebsite(signals);
      }
    }
    const domain = website ? String(website).replace(/^https?:\/\/(www\.)?/, '').replace(/[/?#].*$/, '').toLowerCase() : null;
    const indiaPresence = await checkIndiaPresence({ domain, sourceUrl: signals.tavilyUrl || null }, { indiaPeople: apollo.indiaPeople });
    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: {
        ...data,
        signals: { ...signals, indiaPresence, activity: logActivity(signals, req, 'india_presence', `India presence checked: ${indiaPresence.label}`) },
      },
    });
    res.json({ lead: withChecks(updated) });
  } catch (error) {
    apolloFailure(res, error);
  }
});

// Run the eligibility agent again on one lead ("Check again" on the lead page).
// Uses the OpenAI model (a few cents), so it needs a Google sign-in and is
// recorded in the lead's activity.
router.post('/:id/eligibility', async (req: AuthRequest, res: Response) => {
  try {
    const viewer = signedInUser(req);
    if (!viewer) return res.status(401).json({ error: 'Sign in with Google to run the eligibility check.' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const signals: any = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    if (signals.leadType === 'inbound_form') return res.status(400).json({ error: 'Website enquiries are not checked: they contacted Amzur directly.' });
    const eligibility = await checkEligibility(lead);
    if (!eligibility) {
      const problem = modelUnavailable();
      // No AI budget (2026-12-08): the check is run by Claude in chat on request instead (scripts/eligibility-in-chat.js).
      if (problem) return res.status(503).json({ error: 'The automatic check is switched off: there is no AI budget at the moment.', aiPaused: true });
      return res.status(502).json({ error: 'The eligibility check could not run right now. Try again in a minute.' });
    }
    req.user = { userId: viewer.userId, email: viewer.email };
    const label = { eligible: 'Eligible', needs_review: 'Needs review', not_eligible: 'Not eligible' }[eligibility.verdict as string];
    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: { signals: { ...signals, eligibility, activity: logActivity(signals, req, 'eligibility', `Eligibility checked again: ${label}`) } },
    });
    res.json({ lead: withChecks(updated) });
  } catch (error) {
    console.error('Eligibility check failed:', (error as any)?.message);
    res.status(500).json({ error: 'The eligibility check failed' });
  }
});

// Free: the full public LinkedIn post behind a LinkedIn lead, structured
// into the ask, context, requirement areas, priorities and question, with
// author and engagement. Read once; also re-checks that the post really asks
// for a provider (older leads were saved from search snippets only).
router.post('/:id/linkedin/refresh', async (req: AuthRequest, res: Response) => {
  try {
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const signals: any = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    if (signals.leadType !== 'linkedin_post') return res.status(400).json({ error: 'Not a LinkedIn lead' });
    // Read once; a post that couldn't be read is retried after an hour.
    const cached = signals.linkedinPost;
    const retryUnreadable = cached?.unreadable && Date.now() - new Date(cached.fetchedAt).getTime() > 3600000;
    if (cached?.fetchedAt && !retryUnreadable) return res.json({ linkedinPost: cached });

    const { post, removed } = await readLinkedInPost(signals.tavilyUrl);
    if (removed) {
      // LinkedIn says the post no longer exists: the lead came from a search
      // engine's stale copy. scripts/remove-invalid-linkedin-leads.js moves these to Not relevant.
      const linkedinPost = {
        fetchedAt: new Date().toISOString(),
        removed: true,
        isRequest: false,
        notRequestReason: 'post deleted',
      };
      await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, linkedinPost } } });
      return res.json({ linkedinPost });
    }
    if (!post) {
      // Still judge it on the search snippet with the current rules.
      const check = classifyLinkedInPost(signals.tavilyUrl, signals.searchContext || '');
      const linkedinPost = {
        fetchedAt: new Date().toISOString(),
        unreadable: true,
        isRequest: !!check.ok,
        notRequestReason: check.ok ? null : check.reason,
      };
      await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, linkedinPost } } });
      return res.json({ linkedinPost });
    }
    const check = classifyLinkedInPost(signals.tavilyUrl, post.body);
    const linkedinPost = {
      author: post.author,
      authorUrl: post.authorUrl,
      authorFollowers: post.authorFollowers,
      likes: post.likes,
      comments: post.comments,
      postedAt: post.postedAt,
      hashtags: post.hashtags,
      isRequest: !!check.ok,
      notRequestReason: check.ok ? null : check.reason,
      fetchedAt: post.fetchedAt,
    };
    await prisma.lead.update({
      where: { id: lead.id },
      data: {
        signals: {
          ...signals,
          linkedinPost,
          requirement: check.ok
            ? requirementFromPost(post)
            : {
                ...requirementFromPost(post),
                summary: post.body.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').replace(/\s+/g, ' ').trim().slice(0, 900),
                sections: [],
                from: 'LinkedIn post (not a request)',
              },
          requirementChecked: true,
          ...(post.authorUrl && !signals.authorProfileUrl ? { authorProfileUrl: post.authorUrl } : {}),
        },
      },
    });
    res.json({ linkedinPost });
  } catch (error) {
    console.error('LinkedIn post read failed:', (error as any)?.message);
    res.status(502).json({ error: 'Could not read the LinkedIn post right now' });
  }
});

// Free: the company's own description from its website (About page, then
// homepage), for leads with a confirmed website but no real description.
// Checked once per lead; the result and the page it came from are saved.
router.post('/:id/company/about', async (req: AuthRequest, res: Response) => {
  try {
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const signals: any = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    const company = signals.company || {};
    const website = verifiedWebsite(signals);
    if (!website) return res.status(400).json({ error: 'The company’s website isn’t confirmed yet.' });
    if (company.aboutCheckedAt) return res.json({ company });

    const about = await findAboutDescription(website, lead.companyName).catch(() => null);
    const nextCompany = {
      ...company,
      aboutCheckedAt: new Date().toISOString(),
      ...(about ? { description: about.description, descriptionSource: about.source } : {}),
    };
    await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, company: nextCompany } } });
    res.json({ company: nextCompany });
  } catch (error) {
    console.error('Company about failed:', (error as any)?.message);
    res.status(502).json({ error: 'Could not read the company website right now' });
  }
});

// Free: the company's recent news from Google News (last 90 days), cached on
// the lead for a day so opening the page repeatedly costs nothing extra.
const NEWS_CACHE_HOURS = 24;
router.get('/:id/company/news', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const signals: any = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    if (signals.leadType === 'linkedin_post') return res.json({ items: [], skipped: 'Company not identified' });
    const cached = signals.companyNews;
    if (cached?.fetchedAt && cached.version === NEWS_VERSION && Date.now() - new Date(cached.fetchedAt).getTime() < NEWS_CACHE_HOURS * 3600000) {
      return res.json(cached);
    }
    const name = newsName(lead.companyName);
    const results = await searchNews(`"${name}"`, { days: 90, max: 20 });
    // Newest first, no duplicates; then only headlines about this company, not
    // another one with the same name (lib/companyNews.js, 2026-12-06).
    const seen = new Set<string>();
    const recent = results
      .filter((item: any) => item.title && !seen.has(item.title) && seen.add(item.title))
      .sort((a: any, b: any) => new Date(b.published_date || 0).getTime() - new Date(a.published_date || 0).getTime())
      .slice(0, 12)
      .map((item: any) => ({ title: item.title, url: item.url, publisher: item.publisher, date: item.published_date }));
    const { items: about, checkedBy } = await filterCompanyNews(lead, recent);
    const companyNews = { items: about.slice(0, 6), fetchedAt: new Date().toISOString(), version: NEWS_VERSION, checkedBy };
    await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, companyNews } } });
    res.json(companyNews);
  } catch (error) {
    console.error('Company news failed:', (error as any)?.message);
    res.status(502).json({ error: 'Could not load company news right now' });
  }
});

// ---- workflow: status, owner, next action, notes, activity ----

// Update the lead's workflow. Every change is written to the activity log.
router.patch('/:id/workflow', async (req: AuthRequest, res: Response) => {
  try {
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const signals: any = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    const workflow = { status: 'new', ...(signals.workflow || {}) };
    const body = req.body || {};
    // Signed in with Google: the activity log records who made the change.
    const viewer = signedInUser(req);
    if (viewer) req.user = { userId: viewer.userId, email: viewer.email };
    const entries: [string, string][] = [];

    if (body.status !== undefined) {
      if (!STATUSES.includes(body.status)) return res.status(400).json({ error: `status must be one of ${STATUSES.join(', ')}` });
      if (body.status === 'not_relevant' && !String(body.notRelevantReason || '').trim()) {
        return res.status(400).json({ error: 'Say why the lead is not relevant' });
      }
      // Marking a lead not relevant (or moving it back) needs Google sign-in,
      // so the lead records who did it.
      const notRelevantChange = body.status !== workflow.status && (body.status === 'not_relevant' || workflow.status === 'not_relevant');
      if (notRelevantChange && !viewer) return res.status(401).json({ error: 'Sign in with Google to mark leads not relevant.' });
      const who = viewer ? viewer.name || viewer.email : null;
      if (body.status !== workflow.status) {
        entries.push(['status', `Status: ${workflow.status.replace('_', ' ')} → ${body.status.replace('_', ' ')}${body.status === 'not_relevant' ? ` (${String(body.notRelevantReason).trim()})` : ''}${who ? ` by ${who}` : ''}`]);
      }
      workflow.status = body.status;
      workflow.notRelevantReason = body.status === 'not_relevant' ? String(body.notRelevantReason).trim() : null;
      if (notRelevantChange) {
        workflow.notRelevantReasonBy = null;
        workflow.notRelevantReasonByEmail = null;
        workflow.notRelevantReasonAt = null;
        workflow.notRelevantBy = body.status === 'not_relevant' ? who : null;
        workflow.notRelevantByEmail = body.status === 'not_relevant' ? viewer?.email || null : null;
        workflow.notRelevantAt = body.status === 'not_relevant' ? new Date().toISOString() : null;
      }
    }
    // The reason a not-relevant lead isn't relevant, written or changed later
    // in its Reason box (user, 2026-12-11: "add reason block for not relevant
    // companies, same as notes box in verified leads"). One reason per lead
    // (the Searches page counts them); each change is in the activity log.
    if (body.status === undefined && body.notRelevantReason !== undefined) {
      if (workflow.status !== 'not_relevant') return res.status(400).json({ error: 'Only a lead marked not relevant has a reason' });
      if (!viewer) return res.status(401).json({ error: 'Sign in with Google to write the reason.' });
      const reason = String(body.notRelevantReason || '').trim().slice(0, 2000);
      if (!reason) return res.status(400).json({ error: 'Say why the lead is not relevant' });
      if (reason !== workflow.notRelevantReason) {
        const who = viewer.name || viewer.email;
        entries.push(['not_relevant_reason', `Not relevant because: ${reason} (${who})`]);
        workflow.notRelevantReason = reason;
        workflow.notRelevantReasonBy = who;
        workflow.notRelevantReasonByEmail = viewer.email || null;
        workflow.notRelevantReasonAt = new Date().toISOString();
      }
    }
    // "Verified by marketing": the team checked the lead by hand (dashboard
    // checkbox). Needs Google sign-in, so it records who verified it.
    let justVerified = false;
    if (body.verified !== undefined) {
      const user = signedInUser(req);
      if (!user) return res.status(401).json({ error: 'Sign in with Google to verify leads.' });
      req.user = { userId: user.userId, email: user.email };
      const verified = body.verified === true;
      const who = user.name || user.email;
      if (verified && !workflow.verified) justVerified = true;
      if (verified !== !!workflow.verified) entries.push(['verified', verified ? `Verified by marketing (${who})` : `Marketing verification removed (${who})`]);
      workflow.verified = verified;
      workflow.verifiedAt = verified ? new Date().toISOString() : null;
      workflow.verifiedBy = verified ? who : null;
      workflow.verifiedByEmail = verified ? user.email : null;
    }
    // IT Staffing: someone confirmed the company uses staffing vendors, which job
    // posts rarely say (user, 2026-12-14). Counts in the score (lib/staffingScore.js).
    if (body.vendorConfirmed !== undefined) {
      if (lead.lob !== 'Staffing') return res.status(400).json({ error: 'Only IT Staffing leads have a vendor check' });
      const user = signedInUser(req);
      if (!user) return res.status(401).json({ error: 'Sign in with Google to confirm vendor use.' });
      req.user = { userId: user.userId, email: user.email };
      const confirmed = body.vendorConfirmed === true;
      const who = user.name || user.email;
      if (confirmed !== !!workflow.vendorConfirmed) entries.push(['vendor_confirmed', confirmed ? `Confirmed they use staffing vendors (${who})` : `Vendor confirmation removed (${who})`]);
      workflow.vendorConfirmed = confirmed;
      workflow.vendorConfirmedAt = confirmed ? new Date().toISOString() : null;
      workflow.vendorConfirmedBy = confirmed ? who : null;
      workflow.vendorConfirmedByEmail = confirmed ? user.email : null;
    }
    // Extended Team: someone confirmed the company outsources development or works
    // with an external partner (user, 2026-12-15). Counts in the score (lib/extendedScore.js).
    if (body.outsourcingConfirmed !== undefined) {
      if (!EXTENDED_LOBS.has(lead.lob)) return res.status(400).json({ error: 'Only Extended Team leads have an outsourcing check' });
      const user = signedInUser(req);
      if (!user) return res.status(401).json({ error: 'Sign in with Google to confirm outsourcing.' });
      req.user = { userId: user.userId, email: user.email };
      const confirmed = body.outsourcingConfirmed === true;
      const who = user.name || user.email;
      if (confirmed !== !!workflow.outsourcingConfirmed) entries.push(['outsourcing_confirmed', confirmed ? `Confirmed they outsource development (${who})` : `Outsourcing confirmation removed (${who})`]);
      workflow.outsourcingConfirmed = confirmed;
      workflow.outsourcingConfirmedAt = confirmed ? new Date().toISOString() : null;
      workflow.outsourcingConfirmedBy = confirmed ? who : null;
      workflow.outsourcingConfirmedByEmail = confirmed ? user.email : null;
    }
    // Follow-up on a verified lead: email sent, call scheduled (with whom) and
    // lead status. Needs Google sign-in and a verified lead (lib/followUp.js).
    if (hasFollowUp(body)) {
      const user = signedInUser(req);
      if (!user) return res.status(401).json({ error: 'Sign in with Google to update follow-up.' });
      req.user = { userId: user.userId, email: user.email };
      const result = applyFollowUp(workflow, body, user.name || user.email);
      if (result.error) return res.status(400).json({ error: result.error });
      entries.push(...result.entries);
    }
    if (body.owner !== undefined) {
      const owner = String(body.owner || '').trim() || null;
      if (owner !== (workflow.owner || null)) entries.push(['owner', owner ? `Assigned to ${owner}` : 'Unassigned']);
      workflow.owner = owner;
    }
    if (body.nextAction !== undefined || body.nextActionDue !== undefined) {
      const nextAction = body.nextAction !== undefined ? String(body.nextAction || '').trim() || null : workflow.nextAction || null;
      const nextActionDue = body.nextActionDue !== undefined ? body.nextActionDue || null : workflow.nextActionDue || null;
      if (nextAction !== (workflow.nextAction || null) || nextActionDue !== (workflow.nextActionDue || null)) {
        entries.push(['next_action', nextAction ? `Next action: ${nextAction}${nextActionDue ? ` (due ${nextActionDue})` : ''}` : 'Next action cleared']);
      }
      workflow.nextAction = nextAction;
      workflow.nextActionDue = nextActionDue;
    }
    if (body.rfp !== undefined && typeof body.rfp === 'object') {
      signals.rfp = { ...(signals.rfp || {}), ...body.rfp };
      entries.push(['rfp', 'Updated the RFP checklist']);
    }
    if (body.note !== undefined && String(body.note).trim()) entries.push(['note', String(body.note).trim().slice(0, 2000)]);
    if (!entries.length) return res.json({ lead: withChecks(lead) });

    let activity = signals.activity;
    for (const [type, detail] of entries) activity = logActivity({ activity }, req, type, detail);
    workflow.updatedAt = new Date().toISOString();
    let updated = await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, workflow, activity } } });
    // A LinkedIn lead just verified: keep a screenshot of its post, so it can
    // still be shown if the post is deleted later. A failure doesn't fail the update.
    if (justVerified && (updated.signals as any)?.leadType === 'linkedin_post') {
      const shot = await captureLinkedInSnapshot(prisma, lead.id).catch((error: any) => {
        console.error('Post screenshot failed:', error.message);
        return null;
      });
      if (shot) updated = (await prisma.lead.findUnique({ where: { id: lead.id } })) || updated;
    }
    res.json({ lead: withChecks(updated) });
  } catch (error) {
    console.error('Workflow update failed:', error);
    res.status(500).json({ error: 'Failed to update the lead' });
  }
});

// Edit or delete a team note (user, 2026-12-08). A note is found by its time
// (signals.activity entry of type 'note'); only its author, or the admin, may
// change it. An edit keeps the note's place and marks it edited; a delete
// removes it and logs that a note was deleted.
router.patch('/:id/notes', async (req: AuthRequest, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google to change notes.' });
    const { at, text, remove } = req.body || {};
    if (!at) return res.status(400).json({ error: 'Which note? (at is required)' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const signals: any = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    const activity: any[] = Array.isArray(signals.activity) ? signals.activity : [];
    const index = activity.findIndex((entry) => entry?.type === 'note' && entry.at === at);
    if (index < 0) return res.status(404).json({ error: 'That note no longer exists.' });
    const note = activity[index];
    if (String(note.by || '').toLowerCase() !== user.email.toLowerCase() && !isAdmin(user.email)) {
      return res.status(403).json({ error: 'Only the person who wrote a note can change it.' });
    }
    let next: any[];
    if (remove === true) {
      next = activity.filter((_, i) => i !== index);
      req.user = { userId: user.userId, email: user.email };
      next = logActivity({ activity: next }, req, 'note_deleted', `Deleted a note by ${note.name || note.by}`);
    } else {
      const detail = String(text || '').trim().slice(0, 2000);
      if (!detail) return res.status(400).json({ error: 'The note is empty: delete it instead.' });
      next = activity.map((entry, i) => (i === index ? { ...entry, detail, editedAt: new Date().toISOString(), editedBy: user.name || user.email } : entry));
    }
    const updated = await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...signals, activity: next } } });
    res.json({ lead: withChecks(updated) });
  } catch (error) {
    console.error('Note change failed:', error);
    res.status(500).json({ error: 'Could not change the note' });
  }
});

// Team members, to assign leads to.
router.get('/team/members', authenticateToken, async (_req: AuthRequest, res: Response) => {
  const users = await prisma.user.findMany({ select: { email: true }, orderBy: { email: 'asc' } });
  res.json({ members: users.map((u) => u.email) });
});

// ---- Apollo sequences ----

// The team's sequences and sending mailboxes. Free.
router.get('/apollo/sequences', authenticateToken, async (_req: AuthRequest, res: Response) => {
  try {
    res.json(await apollo.listSequencesAndMailboxes());
  } catch (error) {
    apolloFailure(res, error);
  }
});

// Add a revealed contact to an Apollo sequence. Apollo then sends that
// sequence's emails from the chosen mailbox, so the page confirms first.
router.post('/:id/contacts/sequence', async (req: AuthRequest, res: Response) => {
  try {
    const { personId, sequenceId, sequenceName, mailboxId } = req.body || {};
    if (!personId || !sequenceId || !mailboxId) return res.status(400).json({ error: 'personId, sequenceId and mailboxId are required' });
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id } });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const { signals, saved } = apolloSignals(lead);
    const contact = (saved.contacts || []).find((c: any) => c.id === personId);
    if (!contact?.email) return res.status(400).json({ error: 'Reveal this person’s email first.' });
    if (contact.sequence?.id === sequenceId) return res.json({ lead: withChecks(lead), alreadyAdded: true });

    const apolloContactId = await apollo.addContactToSequence({ contact, companyName: lead.companyName, sequenceId, mailboxId });
    const contacts = saved.contacts.map((c: any) =>
      c.id === personId ? { ...c, apolloContactId, sequence: { id: sequenceId, name: sequenceName || null, addedAt: new Date().toISOString() } } : c
    );
    const workflow = { status: 'new', ...(signals.workflow || {}) };
    if (workflow.status === 'new') workflow.status = 'contacted';
    const activity = logActivity(signals, req, 'sequence', `Added ${contact.name} to the Apollo sequence "${sequenceName || sequenceId}"`);
    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: { signals: { ...signals, workflow, activity, apollo: { ...saved, contacts } } },
    });
    res.json({ lead: withChecks(updated) });
  } catch (error) {
    apolloFailure(res, error);
  }
});

export default router;
