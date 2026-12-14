import { Router, Request, Response } from 'express';
import prisma from '../lib/prisma';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { searchJobs, watchListStats } = require('../lib/amzurJobSearch');

// Amzur-job-search API (user, 2026-12-13): new contract IT, NetSuite and VB6 /
// Oracle Forms postings found on the watched company job boards
// (lib/amzurJobSearch.js). Signed-in Amzur accounts only, like the rest of /api.
//
//   GET /api/amzur-job-search?q=data engineer&lob=Staffing&days=14&limit=100
//     q      words that must all appear in the title, company or location
//     lob    Staffing | ERP | Legacy Modernization
//     days   posted in the last N days (default 14)
//     limit  at most N postings (default 100, max 500)
const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const days = parseInt(String(req.query.days || '14'), 10) || 14;
    const limit = parseInt(String(req.query.limit || '100'), 10) || 100;
    const [stats, jobs] = await Promise.all([
      watchListStats(prisma),
      searchJobs(prisma, { q: String(req.query.q || ''), lob: String(req.query.lob || ''), days, limit }),
    ]);
    res.json({ ...stats, count: jobs.length, jobs });
  } catch (error: any) {
    console.error('Amzur-job-search API failed:', error.message);
    res.status(500).json({ error: 'Job search failed' });
  }
});

export default router;
