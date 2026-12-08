import { Router, Request, Response } from 'express';
import prisma from '../lib/prisma';
import { signedInUser } from '../lib/signedInUser';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { sessionKey } = require('../lib/signIns');

// What each signed-in person opens (admin journey, user 2026-12-08: "I want to
// know everyone's journey, which leads they are checking"). The dashboard
// sends one view per page or list opened; only the admin can read them
// (routes/admin.ts). Behind the /api sign-in gate (index.ts).
const router = Router();

// The dashboard's lists (activeView in app/dashboard/page.tsx).
const VIEW_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  all: 'All leads',
  older: 'Older leads',
  'not-relevant': 'Not relevant',
  verified: 'Verified',
  'netsuite-unverified': 'Unverified NetSuite',
};

const PAGE_LABELS: Record<string, string> = {
  '/': 'Home',
  '/dashboard': 'Dashboard',
  '/dashboard/sign-ins': 'Sign-ins',
  '/dashboard/searches': 'Searches',
  '/dashboard/visitors': 'Visitors',
};

// The same view again within this time is the same visit (re-renders, refreshes).
const SAME_VISIT_MS = 30 * 1000;

router.post('/view', async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Not signed in' });
    const path = String(req.body?.path || '').slice(0, 300);
    if (!path.startsWith('/')) return res.status(400).json({ error: 'path is required' });
    const view = String(req.body?.view || '');

    let label: string | null = null;
    let leadId: string | null = null;
    const leadMatch = path.match(/^\/dashboard\/leads\/([A-Za-z0-9_-]+)/);
    if (leadMatch) {
      leadId = leadMatch[1];
      const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { companyName: true } });
      label = lead ? `Lead: ${lead.companyName}` : 'Lead (removed)';
    } else if (path === '/dashboard' && VIEW_LABELS[view]) {
      label = VIEW_LABELS[view];
    } else {
      label = PAGE_LABELS[path] || path;
    }

    const recent = await prisma.pageView.findFirst({
      where: { email: user.email, path, label, at: { gte: new Date(Date.now() - SAME_VISIT_MS) } },
      select: { id: true },
    });
    if (!recent) {
      await prisma.pageView.create({ data: { email: user.email, name: user.name || null, sessionId: sessionKey(user), path, label, leadId } });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Page view failed:', (error as any)?.message);
    res.status(500).json({ error: 'Could not record the view' });
  }
});

export default router;
