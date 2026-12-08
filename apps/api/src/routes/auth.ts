import { Router, Request, Response } from 'express';
import prisma from '../lib/prisma';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { jwtSecret } from '../lib/signedInUser';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

// Google sign-in: needed to use the dashboard at all (2026-12-08), and records
// who verifies leads and spends Apollo credits. The browser's "Sign in
// with Google" button returns an ID token; Google's signature, this app's
// client id and the account's domain are checked, then a session token is
// issued. Only verified accounts on ALLOWED_EMAIL_DOMAINS (default amzur.com).
const googleClient = new OAuth2Client();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { allowedDomains, emailAllowed, isAdmin } = require('../lib/apiAccess');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { describeDevice } = require('../lib/signIns');

router.post('/google', async (req: Request, res: Response) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const secret = jwtSecret();
    if (!clientId || !secret) return res.status(503).json({ error: 'Google sign-in is not set up on the server yet.' });
    const credential = req.body && req.body.credential;
    if (!credential) return res.status(400).json({ error: 'Missing Google credential' });

    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: clientId });
    const payload = ticket.getPayload();
    const email = (payload?.email || '').toLowerCase();
    if (!payload || !email || !payload.email_verified) return res.status(401).json({ error: 'Google account email is not verified' });
    if (!emailAllowed(email)) {
      return res.status(403).json({ error: `Only ${allowedDomains().map((d: string) => `@${d}`).join(', ')} Google accounts can sign in.` });
    }

    // Saved for the admin's sign-in log; a failure here doesn't stop the sign-in.
    const { browser, device } = describeDevice(req.headers['user-agent']);
    const signIn = await prisma.signIn
      .create({ data: { email, name: payload.name || null, browser, device } })
      .catch((error: any) => {
        console.error('Sign-in log failed:', error?.message || error);
        return null;
      });
    const user = { userId: `google:${payload.sub}`, email, name: payload.name || email, picture: payload.picture || null, ...(signIn ? { sid: signIn.id } : {}) };
    const token = jwt.sign(user, secret, { expiresIn: '7d' });
    console.log(`🔑 Sign-in: ${email}${browser ? ` (${browser}${device ? ` on ${device}` : ''})` : ''}`);
    res.json({ token, user: { email: user.email, name: user.name, picture: user.picture } });
  } catch (error: any) {
    console.error('Google sign-in error:', error?.message || error);
    res.status(401).json({ error: 'Google sign-in failed' });
  }
});

// Login endpoint
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    // Query user from database
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Generate JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Verify token endpoint
router.get('/verify', (req: Request, res: Response) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const decoded = jwt.verify(token, JWT_SECRET) as any;
    // admin: sees the sign-in log (lib/apiAccess.js ADMIN_EMAILS).
    res.json({ valid: true, user: decoded, admin: isAdmin(decoded && decoded.email) });
  } catch (error) {
    res.status(403).json({ error: 'Invalid token', valid: false });
  }
});

export default router;
