import { Router } from 'express';
import prisma from '../lib/prisma';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { signedInUser } from '../lib/signedInUser';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { isAdmin } = require('../lib/apiAccess');
import { Response } from 'express';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { isJobSearch, scanTimes } = require('../lib/scanRuns');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { allLeads } = require('../lib/allLeads');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { jobSearchDue } = require('../lib/amzurJobSearch');

const router = Router();

// Lead scans spend paid web-search credits (Tavily / Serper / You.com), so
// per calendar day there are FULL_SCANS_PER_DAY full scans of every source (3
// since 2026-12-17, user: "let full scan runs 3 times in a day": one in each
// 8-hour block, from about 00:00, 08:00 and 16:00), and LinkedIn-only
// refreshes (about 12 Google searches each, lib/linkedinTurns.js) whenever LINKEDIN_REFRESH_HOURS (default
// 2, decided 2026-12-03) have passed since the last scan: at most 12 a day. Scans
// are started by the scheduled job (POST /scheduled, from GitHub Actions) or by a
// dashboard visit, whichever comes first; anything else just reloads the
// saved leads. The day follows SCAN_TIMEZONE (default Asia/Kolkata). Set
// ALLOW_EXTRA_SCANS=true to lift the limit.
const SCAN_TIMEZONE = process.env.SCAN_TIMEZONE || 'Asia/Kolkata';
const ALLOW_EXTRA_SCANS = process.env.ALLOW_EXTRA_SCANS === 'true';
const FULL_SCANS_PER_DAY = Math.min(24, Math.max(1, parseInt(process.env.FULL_SCANS_PER_DAY || '3', 10) || 3));
const LINKEDIN_REFRESH_HOURS = Math.max(1, parseInt(process.env.LINKEDIN_REFRESH_HOURS || '2', 10) || 2);
// GitHub starts scheduled jobs a few minutes late or early: a refresh due within
// this margin runs now instead of waiting for the next slot (a 4-hour gap).
const REFRESH_MARGIN_HOURS = 0.25;
// A scan that started this recently and hasn't completed is assumed to still be running.
const IN_PROGRESS_WINDOW_MINUTES = 5;

// Calendar day (YYYY-MM-DD) of a moment in the scan timezone.
const scanDay = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: SCAN_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
// Which of the day's full-scan blocks (0 to FULL_SCANS_PER_DAY - 1) a moment falls in, in the scan timezone.
const scanBlock = (date: Date) => {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: SCAN_TIMEZONE, hour: '2-digit', hourCycle: 'h23' }).format(date));
  return Math.floor(hour / (24 / FULL_SCANS_PER_DAY));
};

/**
 * Whether a scan may run now, and which: 'full' (the first in this block of the day) or
 * 'linkedin' (the afternoon LinkedIn refresh). Scans count once completed, or
 * while they may still be running; one that crashed part-way doesn't count.
 */
async function dailyScanGate(): Promise<
  { allowed: true; mode: 'full' | 'linkedin' } | { allowed: false; status: string; lastScanAt: Date }
> {
  // The hourly job search is no scan: it doesn't hold one up or stand in for one.
  const scans: any[] = await scanTimes(prisma, new Date(Date.now() - 36 * 3600000));
  const latest = scans.find((scan) => !isJobSearch(scan));
  if (!latest) return { allowed: true, mode: 'full' };
  const minutesSinceStart = (Date.now() - new Date(latest.startedAt).getTime()) / 60000;
  if (!latest.completedAt && minutesSinceStart < IN_PROGRESS_WINDOW_MINUTES) {
    return { allowed: false, status: 'in_progress', lastScanAt: latest.startedAt };
  }
  if (ALLOW_EXTRA_SCANS) return { allowed: true, mode: 'full' };

  const recent = scans.filter((scan) => scan.completedAt);
  const today = scanDay(new Date());
  const todays = recent.filter((scan) => !isJobSearch(scan) && scanDay(scan.startedAt) === today);
  const modeOf = (scan: any) => (scan.sources && scan.sources.__mode === 'linkedin' ? 'linkedin' : 'full');
  // A full scan in each block of the day (a manual "Scan now" counts for its block).
  const block = scanBlock(new Date());
  const fullThisBlock = todays.find((scan) => modeOf(scan) === 'full' && scanBlock(scan.startedAt) === block);
  if (!fullThisBlock) return { allowed: true, mode: 'full' };

  // LinkedIn-only refresh once LINKEDIN_REFRESH_HOURS have passed since the last scan.
  const hoursSinceLast = (Date.now() - new Date(todays[0].startedAt).getTime()) / 3600000;
  if (hoursSinceLast >= LINKEDIN_REFRESH_HOURS - REFRESH_MARGIN_HOURS) return { allowed: true, mode: 'linkedin' };

  return { allowed: false, status: 'skipped', lastScanAt: todays[0].startedAt };
}

/**
 * The hourly Amzur-job-search run (user, 2026-12-14: "every one hour, only
 * because it is free"): reads the watched job boards, no paid search. Not while
 * any scan is running. On its own timer, so the paid LinkedIn searches don't run
 * more often because of it. Returns null when it isn't due.
 */
async function runJobSearchIfDue() {
  if (!(await jobSearchDue(prisma))) return null;
  const running = await prisma.scanRun.findFirst({
    where: { completedAt: null, startedAt: { gte: new Date(Date.now() - IN_PROGRESS_WINDOW_MINUTES * 60000) } },
  });
  if (running) return null;
  console.log('🧭 Hourly Amzur-job-search run');
  const { discoverLeads } = await import('../services/discoveryEngine.js');
  return discoverLeads({ mode: 'jobs' });
}

const skippedResponse = (gate: any) => ({
  status: gate.status,
  newLeadsFound: 0,
  lastScanAt: gate.lastScanAt,
  dailyLimit: true,
  timezone: SCAN_TIMEZONE,
});

// Manual full scan, for the admin only (user, 2026-12-09: "Add manual scan for
// only admin shabana.sheik@amzur.com"; ADMIN_EMAILS in lib/apiAccess.js). It
// runs now, outside the one-full-scan-a-day limit, but never while another
// scan is still running. Everyone else gets 403.
router.post('/run', async (req, res: Response) => {
  const user = signedInUser(req);
  if (!user || !isAdmin(user.email)) return res.status(403).json({ error: 'Only the admin can run a manual scan.' });
  try {
    const latest = await prisma.scanRun.findFirst({ orderBy: { startedAt: 'desc' } });
    const minutesSinceStart = latest ? (Date.now() - new Date(latest.startedAt).getTime()) / 60000 : Infinity;
    if (latest && !isJobSearch(latest) && !latest.completedAt && minutesSinceStart < IN_PROGRESS_WINDOW_MINUTES) {
      return res.json({ status: 'in_progress', newLeadsFound: 0, lastScanAt: latest.startedAt });
    }
    console.log('🚀 Manual lead discovery by the admin:', user.email);
    const { discoverLeads } = await import('../services/discoveryEngine.js');
    // Run to completion before responding: on Vercel, work left running
    // after the response is sent gets frozen and never finishes.
    const summary = await discoverLeads({ mode: 'full', startedBy: user.email });
    if (summary.searchUnavailable) {
      return res.json({ status: 'search_unavailable', newLeadsFound: 0, error: summary.searchUnavailable, summary });
    }
    res.json({
      status: 'completed',
      mode: 'full',
      newLeadsFound: summary.newLeadsFound,
      webSearchUnavailable: summary.webSearchUnavailable || null,
      alert: summary.alert || null,
      summary,
    });
  } catch (error) {
    console.error('Manual discovery failed:', error);
    res.status(500).json({ error: 'The manual scan failed' });
  }
});

// Dashboard refresh, on page load: the first visit of the day scans and later
// visits only report the last scan (daily limit above). The "Refresh results"
// button (a manual full scan for anyone signed in with Google) was removed on
// 2026-12-07 to save search credits: scans run only on the schedule.
router.post('/refresh', async (_req, res: Response) => {
  try {
    const gate = await dailyScanGate();
    if (!gate.allowed) {
      const jobs: any = gate.status === 'skipped' ? await runJobSearchIfDue() : null;
      if (jobs?.newLeadsFound) return res.json({ status: 'completed', mode: 'jobs', newLeadsFound: jobs.newLeadsFound, alert: jobs.alert || null });
      return res.json(skippedResponse(gate));
    }
    const mode: 'full' | 'linkedin' = gate.mode;

    console.log(`🔄 Lead discovery (${mode === 'linkedin' ? 'LinkedIn refresh' : 'daily scan'})`);
    const { discoverLeads } = await import('../services/discoveryEngine.js');
    const summary = await discoverLeads({ mode });
    if (summary.searchUnavailable) {
      return res.json({ status: 'search_unavailable', newLeadsFound: 0, error: summary.searchUnavailable, summary });
    }
    res.json({
      status: 'completed',
      mode,
      newLeadsFound: summary.newLeadsFound,
      webSearchUnavailable: summary.webSearchUnavailable || null,
      alert: summary.alert || null,
      summary,
    });
  } catch (error) {
    console.error('Refresh discovery failed:', error);
    res.status(500).json({
      error: 'Failed to check for new leads',
      code: (error as any)?.code ?? (error as any)?.errorCode ?? (error as any)?.name,
    });
  }
});

// A test of the lead alert email, marked [TEST], to the alert recipients now
// (lib/alerts.js). Needs a Google sign-in. The dashboard button was removed
// after the test on 2026-12-07; the endpoint stays for the next check.
router.post('/test-alert', async (req, res: Response) => {
  const user = signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in with Google to send a test alert.' });
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { sendTestAlert } = require('../lib/alerts');
    const result = await sendTestAlert({ prisma });
    console.log(`📧 Test alert by ${user.email}: ${result.sent ? `sent to ${result.to.join(', ')}` : result.reason}`);
    res.json(result);
  } catch (error: any) {
    console.error('Test alert failed:', error);
    res.status(502).json({ error: `The email could not be sent: ${error?.message || 'unknown error'}` });
  }
});

// Scheduled scans (GitHub Actions, every 10 minutes): runs whatever is due, the
// day's full scan or a LinkedIn refresh, else does nothing. Needs the
// CRON_SECRET as "Authorization: Bearer <secret>".
router.post('/scheduled', async (req, res: Response) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(503).json({ error: 'Scheduled scans are not set up (CRON_SECRET missing).' });
  if (req.headers['authorization'] !== `Bearer ${secret}`) return res.status(401).json({ error: 'Not authorised' });
  try {
    const gate = await dailyScanGate();
    if (!gate.allowed) return res.json(skippedResponse(gate));
    console.log(`⏰ Scheduled lead discovery (${gate.mode === 'linkedin' ? 'LinkedIn refresh' : 'full scan'})`);
    const { discoverLeads } = await import('../services/discoveryEngine.js');
    const summary = await discoverLeads({ mode: gate.mode });
    res.json({
      status: summary.searchUnavailable ? 'search_unavailable' : 'completed',
      mode: gate.mode,
      newLeadsFound: summary.newLeadsFound,
      webSearchUnavailable: summary.webSearchUnavailable || null,
    });
  } catch (error) {
    console.error('Scheduled discovery failed:', error);
    res.status(500).json({ error: 'Scheduled scan failed' });
  }
});

// The hourly job search (GitHub Actions, job-search.yml). Called every few
// minutes, because GitHub skips most scheduled runs; does nothing until an hour
// has passed. Needs the CRON_SECRET, as above.
router.post('/scheduled-jobs', async (req, res: Response) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(503).json({ error: 'Scheduled scans are not set up (CRON_SECRET missing).' });
  if (req.headers['authorization'] !== `Bearer ${secret}`) return res.status(401).json({ error: 'Not authorised' });
  try {
    const summary: any = await runJobSearchIfDue();
    res.json(summary ? { status: 'completed', mode: 'jobs', newLeadsFound: summary.newLeadsFound } : { status: 'skipped', newLeadsFound: 0 });
  } catch (error) {
    console.error('Hourly job search failed:', error);
    res.status(500).json({ error: 'The hourly job search failed' });
  }
});

// Get discovery scan history (protected route)
router.get('/history', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;

    const total = await prisma.scanRun.count();
    
    const scans = await prisma.scanRun.findMany({
      orderBy: { startedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });

    res.json({ 
      scans,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      }
    });
  } catch (error) {
    console.error('Error fetching scans:', error);
    res.status(500).json({ error: 'Failed to fetch scan history', code: (error as any)?.code ?? (error as any)?.errorCode ?? (error as any)?.name });
  }
});

// Get latest scan details
router.get('/latest', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    
    // Not an hourly job search still running: most find nothing and leave no record.
    const recentScans = await prisma.scanRun.findMany({ orderBy: { startedAt: 'desc' }, take: 10 });
    const latestScan = recentScans.find((scan) => scan.completedAt || !isJobSearch(scan));

    if (!latestScan) {
      return res.status(404).json({ error: 'No scans found' });
    }

    res.json({ scan: latestScan });
  } catch (error) {
    console.error('Error fetching latest scan:', error);
    res.status(500).json({ error: 'Failed to fetch latest scan', code: (error as any)?.code ?? (error as any)?.errorCode ?? (error as any)?.name });
  }
});

// Searches page: how every search has performed over the last N days (7-90).
router.get('/searches/performance', async (req, res: Response) => {
  try {
    const days = Math.min(90, Math.max(1, parseInt(String(req.query.days || '30'), 10) || 30));
    const since = new Date(Date.now() - days * 86400000);
    const { searchCatalog } = await import('../services/discoveryEngine.js');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { searchPerformance } = require('../lib/searchPerformance');
    const [scanRuns, leads] = await Promise.all([
      prisma.scanRun.findMany({ where: { startedAt: { gte: since }, completedAt: { not: null } }, select: { startedAt: true, sources: true } }),
      allLeads(prisma).then((all: any[]) => all.filter((lead) => new Date(lead.discoveredAt) >= since)),
    ]);
    const searches = searchPerformance({ catalog: await searchCatalog(), scanRuns, leads });
    res.json({ days, since, scans: scanRuns.length, searches });
  } catch (error) {
    console.error('Error building search performance:', error);
    res.status(500).json({ error: 'Failed to build search performance' });
  }
});

// ---- Searches page: manage the searches (pause, edit, add, delete) ----
// Reading needs no sign-in; changing a search needs Google sign-in, and the
// change records who made it. Built-in searches are code defaults: pausing or
// editing one stores a SearchSetting row keyed by its id; "reset" deletes it.
const searchEditor = (req: any, res: Response) => {
  const viewer = signedInUser(req);
  if (!viewer) {
    res.status(401).json({ error: 'Sign in with Google to change searches.', signInRequired: true });
    return null;
  }
  return viewer.name ? `${viewer.name} (${viewer.email})` : viewer.email;
};

router.get('/searches', async (_req, res: Response) => {
  try {
    const { searchCatalog } = await import('../services/discoveryEngine.js');
    res.json({ searches: await searchCatalog() });
  } catch (error) {
    console.error('Error listing searches:', error);
    res.status(500).json({ error: 'Failed to list searches' });
  }
});

// Check a search without saving it (the form's live checks).
router.post('/searches/validate', (req, res: Response) => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { validateSearch } = require('../lib/searchValidation');
  res.json(validateSearch(req.body || {}));
});

router.post('/searches', async (req, res: Response) => {
  const who = searchEditor(req, res);
  if (!who) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { validateSearch } = require('../lib/searchValidation');
    const { kind, lob, intent, query } = req.body || {};
    const check = validateSearch({ kind, lob, intent, query });
    if (check.errors.length) return res.status(400).json({ error: check.errors.join(' '), ...check });
    const id = `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const search = await prisma.searchSetting.create({
      data: { id, builtin: false, kind, lob, intent: String(intent).trim(), query: String(query).trim(), updatedBy: who },
    });
    res.json({ search, warnings: check.warnings });
  } catch (error) {
    console.error('Error adding search:', error);
    res.status(500).json({ error: 'Failed to add the search' });
  }
});

router.patch('/searches/:id', async (req, res: Response) => {
  const who = searchEditor(req, res);
  if (!who) return;
  try {
    const { searchCatalog } = await import('../services/discoveryEngine.js');
    const current = (await searchCatalog()).find((search: any) => search.id === req.params.id);
    if (!current) return res.status(404).json({ error: 'Search not found' });
    const body = req.body || {};
    const next = {
      kind: current.kind,
      lob: body.lob ?? current.lob,
      intent: body.intent ?? current.intent,
      query: body.query ?? current.query,
    };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { validateSearch } = require('../lib/searchValidation');
    const check = validateSearch(next);
    if ((body.query !== undefined || body.intent !== undefined || body.lob !== undefined) && check.errors.length) {
      return res.status(400).json({ error: check.errors.join(' '), ...check });
    }
    // Built-in: store only what differs from the default.
    const data: any = { updatedBy: who };
    if (body.paused !== undefined) data.paused = !!body.paused;
    if (body.query !== undefined) data.query = current.builtin && String(body.query).trim() === current.defaultQuery ? null : String(body.query).trim();
    if (body.intent !== undefined) data.intent = String(body.intent).trim();
    if (body.lob !== undefined) data.lob = body.lob;
    const search = await prisma.searchSetting.upsert({
      where: { id: current.id },
      update: data,
      create: { id: current.id, builtin: current.builtin, kind: current.builtin ? null : current.kind, ...data },
    });
    res.json({ search, warnings: check.warnings });
  } catch (error) {
    console.error('Error changing search:', error);
    res.status(500).json({ error: 'Failed to change the search' });
  }
});

// Added search: deleted. Built-in search: back to its default (not paused, default query).
router.delete('/searches/:id', async (req, res: Response) => {
  const who = searchEditor(req, res);
  if (!who) return;
  try {
    await prisma.searchSetting.deleteMany({ where: { id: req.params.id } });
    console.log(`Search ${req.params.id} reset / deleted by ${who}`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Error deleting search:', error);
    res.status(500).json({ error: 'Failed to delete the search' });
  }
});

// Get scan by ID
router.get('/:id', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    
    const scan = await prisma.scanRun.findUnique({
      where: { id },
    });

    if (!scan) {
      return res.status(404).json({ error: 'Scan not found' });
    }

    res.json({ scan });
  } catch (error) {
    console.error('Error fetching scan:', error);
    res.status(500).json({ error: 'Failed to fetch scan', code: (error as any)?.code ?? (error as any)?.errorCode ?? (error as any)?.name });
  }
});

export default router;
