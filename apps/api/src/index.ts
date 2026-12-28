import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import authRoutes from './routes/auth';
import leadsRoutes from './routes/leads';
import discoveryRoutes from './routes/discovery';
import inboundRoutes from './routes/inbound';
import adminRoutes from './routes/admin';
import activityRoutes from './routes/activity';
import jobSearchRoutes from './routes/jobSearch';
import agentsRoutes from './routes/agents';
import checksRoutes from './routes/checks';
import prisma from './lib/prisma';
import { signedInUser } from './lib/signedInUser';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { isOpen, emailAllowed, allowedDomains } = require('./lib/apiAccess');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { shouldTouch, sessionKey, describeDevice } = require('./lib/signIns');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.get('/', (req, res) => {
  res.json({ service: 'Amzur Lead Engine API', status: 'ok', health: '/health' });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Only people signed in with an Amzur Google account can use the API, reads
// included; machine endpoints (scheduled scan, website form, webhooks) check
// their own secrets (lib/apiAccess.js, 2026-12-08).
app.use('/api', async (req, res, next) => {
  if (isOpen(req.method, req.originalUrl.split('?')[0])) return next();
  const user = signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in with your Amzur Google account.', signIn: true });
  if (!emailAllowed(user.email)) {
    return res.status(403).json({ error: `Only ${allowedDomains().map((d: string) => `@${d}`).join(', ')} accounts can use the dashboard.`, signIn: true });
  }
  // The sign-in log's "last active" (lib/signIns.js).
  const key = sessionKey(user);
  if (shouldTouch(key)) {
    const now = new Date();
    if (user.sid) {
      await prisma.signIn.update({ where: { id: user.sid }, data: { lastSeenAt: now } }).catch(() => null);
    } else {
      // Signed in before the log started: record the session when first seen.
      const { browser, device } = describeDevice(req.headers['user-agent']);
      await prisma.signIn
        .upsert({
          where: { id: key },
          create: { id: key, email: user.email, name: user.name || null, signedInAt: user.iat ? new Date(user.iat * 1000) : now, lastSeenAt: now, browser, device, beforeLog: true },
          update: { lastSeenAt: now },
        })
        .catch(() => null);
    }
  }
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/scan', discoveryRoutes);
app.use('/api/inbound', inboundRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/activity', activityRoutes);
app.use('/api/amzur-job-search', jobSearchRoutes);
app.use('/api/agents', agentsRoutes);
app.use('/api/checks', checksRoutes);

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`API Server running on http://localhost:${PORT}`);
  });
}

export default app;
