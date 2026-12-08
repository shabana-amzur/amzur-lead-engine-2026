import { Router, Request, Response } from 'express';
import prisma from '../lib/prisma';
import { signedInUser } from '../lib/signedInUser';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { isAdmin } = require('../lib/apiAccess');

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
    const people = [...byPerson.values()].sort((a, b) => b.lastActive.getTime() - a.lastActive.getTime());
    res.json({ days, people, signIns });
  } catch (error) {
    console.error('Sign-in log failed:', error);
    res.status(500).json({ error: 'Could not load the sign-in log' });
  }
});

export default router;
