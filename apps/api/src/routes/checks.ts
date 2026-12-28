// The scheduled Claude task's way in (lib/scheduledChecks.js): it can't reach
// the database, so it asks here what the requirement agent, the RFP fee check
// and the eligibility check still have to do, and sends its answers back.
// No sign-in: needs the CHECKS_SECRET (Vercel setting, API project) as
// "Authorization: Bearer <secret>". The secret only opens these two routes.
import { Router, Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'node:crypto';
import prisma from '../lib/prisma';

const { CHECKS, DEFAULT_BY, dueItems, saveAnswers } = require('../lib/scheduledChecks');

const router = Router();

function sameSecret(given: string, secret: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

function checksSecret(req: Request, res: Response, next: NextFunction) {
  const secret = process.env.CHECKS_SECRET;
  if (!secret) return res.status(503).json({ error: 'Scheduled checks are not set up (CHECKS_SECRET missing).' });
  if (!sameSecret(String(req.headers['authorization'] || ''), `Bearer ${secret}`)) return res.status(401).json({ error: 'Not authorised' });
  if (!CHECKS.includes(req.params.check)) return res.status(404).json({ error: `Unknown check. Use one of: ${CHECKS.join(', ')}` });
  next();
}

// What is due: { check, today, instructions, items }.
router.get('/:check/due', checksSecret, async (req: Request, res: Response) => {
  try {
    const result = await dueItems(prisma, req.params.check, {
      limit: req.query.limit,
      force: req.query.force === 'true',
      id: typeof req.query.id === 'string' ? req.query.id : null,
    });
    res.json(result);
  } catch (error) {
    console.error(`Scheduled check (${req.params.check}) listing failed:`, error);
    res.status(500).json({ error: 'Could not list what is due' });
  }
});

// Saves { answers: [...], by? }: one result line per answer.
router.post('/:check/save', checksSecret, async (req: Request, res: Response) => {
  try {
    const answers = req.body?.answers;
    if (!Array.isArray(answers) || answers.length === 0) return res.status(400).json({ error: 'Send { "answers": [ ... ] }' });
    if (answers.length > 20) return res.status(400).json({ error: 'At most 20 answers at a time' });
    const by = typeof req.body?.by === 'string' && req.body.by.trim() ? req.body.by.trim().slice(0, 80) : DEFAULT_BY;
    res.json({ check: req.params.check, results: await saveAnswers(prisma, req.params.check, answers, { by }) });
  } catch (error) {
    console.error(`Scheduled check (${req.params.check}) save failed:`, error);
    res.status(500).json({ error: 'Could not save the answers' });
  }
});

export default router;
