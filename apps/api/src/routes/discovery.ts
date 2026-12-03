import { Router } from 'express';
import prisma from '../lib/prisma';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { signedInUser } from '../lib/signedInUser';
import { Response } from 'express';

const router = Router();

// Lead scans spend paid web-search credits (Tavily / Serper / You.com), so
// per calendar day there is ONE full scan of every source, and LinkedIn-only
// refreshes (19 Google searches each) whenever LINKEDIN_REFRESH_HOURS (default
// 3) have passed since the last scan: at most 8 a day. Scans are started by the
// scheduled job (POST /scheduled, every 3 hours from GitHub Actions) or by a
// dashboard visit, whichever comes first; anything else just reloads the
// saved leads. The day follows SCAN_TIMEZONE (default Asia/Kolkata). Set
// ALLOW_EXTRA_SCANS=true to lift the limit.
const SCAN_TIMEZONE = process.env.SCAN_TIMEZONE || 'Asia/Kolkata';
const ALLOW_EXTRA_SCANS = process.env.ALLOW_EXTRA_SCANS === 'true';
const LINKEDIN_REFRESH_HOURS = Math.max(1, parseInt(process.env.LINKEDIN_REFRESH_HOURS || '3', 10) || 3);
// A scan that started this recently and hasn't completed is assumed to still be running.
const IN_PROGRESS_WINDOW_MINUTES = 5;
// "Refresh results" (a manual scan) always runs a full scan, outside the daily
// limit, for anyone signed in with Google; a short gap between manual scans
// stops double clicks from spending search credits twice.
const MANUAL_SCAN_GAP_MINUTES = Math.max(0, parseInt(process.env.MANUAL_SCAN_GAP_MINUTES || '10', 10) || 0);

// Calendar day (YYYY-MM-DD) of a moment in the scan timezone.
const scanDay = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: SCAN_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

/**
 * Whether a scan may run now, and which: 'full' (first of the day) or
 * 'linkedin' (the afternoon LinkedIn refresh). Scans count once completed, or
 * while they may still be running; one that crashed part-way doesn't count.
 */
async function dailyScanGate(): Promise<
  { allowed: true; mode: 'full' | 'linkedin' } | { allowed: false; status: string; lastScanAt: Date }
> {
  const latest = await prisma.scanRun.findFirst({ orderBy: { startedAt: 'desc' } });
  if (!latest) return { allowed: true, mode: 'full' };
  const minutesSinceStart = (Date.now() - new Date(latest.startedAt).getTime()) / 60000;
  if (!latest.completedAt && minutesSinceStart < IN_PROGRESS_WINDOW_MINUTES) {
    return { allowed: false, status: 'in_progress', lastScanAt: latest.startedAt };
  }
  if (ALLOW_EXTRA_SCANS) return { allowed: true, mode: 'full' };

  const recent = await prisma.scanRun.findMany({
    where: { completedAt: { not: null }, startedAt: { gte: new Date(Date.now() - 36 * 3600000) } },
    orderBy: { startedAt: 'desc' },
  });
  const today = scanDay(new Date());
  const todays = recent.filter((scan) => scanDay(scan.startedAt) === today);
  const modeOf = (scan: any) => (scan.sources && scan.sources.__mode === 'linkedin' ? 'linkedin' : 'full');
  const fullToday = todays.find((scan) => modeOf(scan) === 'full');
  if (!fullToday) return { allowed: true, mode: 'full' };

  // LinkedIn-only refresh once LINKEDIN_REFRESH_HOURS have passed since the last scan.
  const hoursSinceLast = (Date.now() - new Date(todays[0].startedAt).getTime()) / 3600000;
  if (hoursSinceLast >= LINKEDIN_REFRESH_HOURS) return { allowed: true, mode: 'linkedin' };

  return { allowed: false, status: 'skipped', lastScanAt: todays[0].startedAt };
}

const skippedResponse = (gate: any) => ({
  status: gate.status,
  newLeadsFound: 0,
  lastScanAt: gate.lastScanAt,
  dailyLimit: true,
  timezone: SCAN_TIMEZONE,
});

// Trigger a lead discovery scan (protected route). Subject to the daily limit.
router.post('/run', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const gate = await dailyScanGate();
    if (!gate.allowed) return res.json({ message: 'Leads were already refreshed today', ...skippedResponse(gate) });
    console.log('🚀 Manual lead discovery triggered by:', req.user?.email);

    const { discoverLeads } = await import('../services/discoveryEngine.js');
    // Run to completion before responding: on Vercel, work left running
    // after the response is sent gets frozen and never finishes.
    const summary = await discoverLeads({ mode: gate.mode });
    console.log('Discovery completed:', summary);

    res.json({
      message: 'Lead discovery scan completed',
      status: 'completed',
      summary,
    });
  } catch (error) {
    console.error('Error starting discovery:', error);
    res.status(500).json({ error: 'Failed to start lead discovery' });
  }
});

// Dashboard refresh. On page load (no `force`) the first visit of the day
// scans and later visits only report the last scan (daily limit above). The
// "Refresh results" button sends `force: true`: a full scan of every source
// runs now, whatever the daily limit, when the person is signed in with
// Google (scans spend paid search credits, and the dashboard is public).
router.post('/refresh', async (req, res: Response) => {
  try {
    const manual = req.body && req.body.force === true;
    let mode: 'full' | 'linkedin';
    let startedBy: string | null = null;
    if (manual) {
      const user = signedInUser(req);
      if (!user) return res.json({ status: 'sign_in_required', newLeadsFound: 0 });
      const latest = await prisma.scanRun.findFirst({ orderBy: { startedAt: 'desc' } });
      const minutesSince = latest ? (Date.now() - new Date(latest.startedAt).getTime()) / 60000 : Infinity;
      if (latest && !latest.completedAt && minutesSince < IN_PROGRESS_WINDOW_MINUTES) {
        return res.json({ status: 'in_progress', newLeadsFound: 0, lastScanAt: latest.startedAt });
      }
      if (latest && minutesSince < MANUAL_SCAN_GAP_MINUTES) {
        return res.json({
          status: 'too_soon',
          newLeadsFound: 0,
          lastScanAt: latest.startedAt,
          retryInMinutes: Math.max(1, Math.ceil(MANUAL_SCAN_GAP_MINUTES - minutesSince)),
        });
      }
      mode = 'full';
      startedBy = user.name || user.email;
    } else {
      const gate = await dailyScanGate();
      if (!gate.allowed) return res.json(skippedResponse(gate));
      mode = gate.mode;
    }

    console.log(`🔄 Lead discovery (${manual ? `manual full scan by ${startedBy}` : mode === 'linkedin' ? 'LinkedIn refresh' : 'daily scan'})`);
    const { discoverLeads } = await import('../services/discoveryEngine.js');
    const summary = await discoverLeads({ mode, startedBy });
    if (summary.searchUnavailable) {
      return res.json({ status: 'search_unavailable', newLeadsFound: 0, error: summary.searchUnavailable, summary });
    }
    res.json({
      status: 'completed',
      mode,
      manual,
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

// Scheduled scans (GitHub Actions, every 3 hours): runs whatever is due, the
// day's full scan or a LinkedIn refresh, else does nothing. Needs the
// CRON_SECRET as "Authorization: Bearer <secret>".
router.post('/scheduled', async (req, res: Response) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(503).json({ error: 'Scheduled scans are not set up (CRON_SECRET missing).' });
  if (req.headers['authorization'] !== `Bearer ${secret}`) return res.status(401).json({ error: 'Not authorised' });
  try {
    const gate = await dailyScanGate();
    if (!gate.allowed) return res.json(skippedResponse(gate));
    console.log(`⏰ Scheduled lead discovery (${gate.mode === 'linkedin' ? 'LinkedIn refresh' : 'daily full scan'})`);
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
    
    const latestScan = await prisma.scanRun.findFirst({
      orderBy: { startedAt: 'desc' },
    });

    if (!latestScan) {
      return res.status(404).json({ error: 'No scans found' });
    }

    res.json({ scan: latestScan });
  } catch (error) {
    console.error('Error fetching latest scan:', error);
    res.status(500).json({ error: 'Failed to fetch latest scan', code: (error as any)?.code ?? (error as any)?.errorCode ?? (error as any)?.name });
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
