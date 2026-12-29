import { Router, Request, Response } from 'express';
import prisma from '../lib/prisma';
import { signedInUser } from '../lib/signedInUser';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { isAdmin } = require('../lib/apiAccess');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ONLINE_MS } = require('../lib/signIns');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { allLeads } = require('../lib/allLeads');

// Admin only (user, 2026-12-08: "as admin I want to check who is logging and
// their time of logins. Only I want to access it"): ADMIN_EMAILS in
// lib/apiAccess.js. Everyone else gets 403, even when signed in.
const router = Router();

router.use((req: Request, res: Response, next) => {
  const user = signedInUser(req);
  if (!user || !isAdmin(user.email)) return res.status(403).json({ error: 'Only the admin can see the sign-in log.' });
  next();
});

// Sign-ins in the last `days` days (default 30, at most 365): each sign-in and
// one line per person (sign-ins, first and last sign-in, last active).
router.get('/sign-ins', async (req: Request, res: Response) => {
  try {
    const days = Math.min(365, Math.max(1, parseInt(String(req.query.days || '30'), 10) || 30));
    const since = new Date(Date.now() - days * 86400000);
    const signIns = await prisma.signIn.findMany({ where: { signedInAt: { gte: since } }, orderBy: { signedInAt: 'desc' }, take: 2000 });
    const byPerson = new Map<string, any>();
    for (const s of signIns) {
      const person = byPerson.get(s.email) || { email: s.email, name: s.name, signIns: 0, firstSignIn: s.signedInAt, lastSignIn: s.signedInAt, lastActive: s.lastSeenAt };
      person.signIns++;
      if (s.signedInAt < person.firstSignIn) person.firstSignIn = s.signedInAt;
      if (s.signedInAt > person.lastSignIn) person.lastSignIn = s.signedInAt;
      if (s.lastSeenAt > person.lastActive) person.lastActive = s.lastSeenAt;
      if (!person.name && s.name) person.name = s.name;
      byPerson.set(s.email, person);
    }
    // What each person opened (routes/activity.ts): last page, pages and leads opened.
    const views = await prisma.pageView.findMany({ where: { at: { gte: since } }, orderBy: { at: 'desc' }, take: 10000 });
    for (const v of views) {
      const person = byPerson.get(v.email) || { email: v.email, name: v.name, signIns: 0, firstSignIn: null, lastSignIn: null, lastActive: v.at };
      if (!person.lastView) person.lastView = { label: v.label || v.path, path: v.path, at: v.at };
      person.views = (person.views || 0) + 1;
      if (v.leadId) (person.leadIds = person.leadIds || new Set()).add(v.leadId);
      if (v.at > person.lastActive) person.lastActive = v.at;
      byPerson.set(v.email, person);
    }
    const people = [...byPerson.values()]
      .map(({ leadIds, ...person }) => ({ ...person, leadsOpened: leadIds ? leadIds.size : 0, online: Date.now() - new Date(person.lastActive).getTime() < ONLINE_MS }))
      .sort((a, b) => new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime());

    // People who used the dashboard before the sign-in log (2026-12-08) and
    // haven't been seen since: found in the leads' activity logs (verified,
    // follow-up, notes, Apollo reveals ...), with their last action.
    const known = new Set(people.map((p) => p.email.toLowerCase()));
    const earlier = new Map<string, { email: string; lastAction: string; lastActionAt: string; actions: number }>();
    const leads = await allLeads(prisma);
    for (const lead of leads) {
      for (const entry of ((lead.signals as any)?.activity || []) as any[]) {
        const email = String(entry?.by || '').toLowerCase();
        if (!/@/.test(email) || known.has(email) || !entry.at) continue;
        const seen = earlier.get(email) || { email, lastAction: '', lastActionAt: '', actions: 0 };
        seen.actions++;
        if (!seen.lastActionAt || entry.at > seen.lastActionAt) {
          seen.lastActionAt = entry.at;
          seen.lastAction = `${String(entry.detail || entry.type).slice(0, 90)} (${lead.companyName})`;
        }
        earlier.set(email, seen);
      }
    }
    const earlierPeople = [...earlier.values()].sort((a, b) => b.lastActionAt.localeCompare(a.lastActionAt));
    res.json({ days, people, signIns, earlierPeople, onlineMinutes: ONLINE_MS / 60000 });
  } catch (error) {
    console.error('Sign-in log failed:', error);
    res.status(500).json({ error: 'Could not load the sign-in log' });
  }
});

// One person's journey: every page and lead they opened in the last `days` days, newest first.
router.get('/journey', async (req: Request, res: Response) => {
  try {
    const email = String(req.query.email || '').trim();
    if (!email) return res.status(400).json({ error: 'email is required' });
    const days = Math.min(365, Math.max(1, parseInt(String(req.query.days || '30'), 10) || 30));
    const since = new Date(Date.now() - days * 86400000);
    const views = await prisma.pageView.findMany({
      where: { email, at: { gte: since } },
      orderBy: { at: 'desc' },
      take: 1000,
      select: { id: true, path: true, label: true, leadId: true, at: true },
    });
    res.json({ email, days, views });
  } catch (error) {
    console.error('Journey failed:', error);
    res.status(500).json({ error: 'Could not load the journey' });
  }
});

export default router;
