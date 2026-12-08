// Who is signed in (Google sign-in, see routes/auth.ts POST /google), from the
// request's "Authorization: Bearer <token>" header. Returns null when nobody is
// signed in or the token is invalid / expired.
// Vercel settings (API project): GOOGLE_CLIENT_ID and JWT_SECRET. Vercel only
// applies changed settings on a new deploy, and skips projects whose folder
// didn't change, so an empty commit does not redeploy (use Redeploy in Vercel).
import jwt from 'jsonwebtoken';
import { Request } from 'express';

// sid: the sign-in this session came from (SignIn table; sessions since 2026-12-08).
// iat: when the token was issued (seconds), used for sessions from before the sign-in log.
export type SignedInUser = { userId: string; email: string; name?: string; picture?: string; sid?: string; iat?: number };

// In production a real secret is required: the fallback is public (it is in
// this repository), so tokens signed with it could be forged.
export function jwtSecret(): string | null {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  return process.env.VERCEL ? null : 'your-secret-key-change-in-production';
}

export function signedInUser(req: Request): SignedInUser | null {
  const header = req.headers['authorization'];
  const token = header && header.split(' ')[1];
  const secret = jwtSecret();
  if (!token || !secret) return null;
  try {
    const decoded = jwt.verify(token, secret) as any;
    return decoded && decoded.email ? { userId: decoded.userId, email: decoded.email, name: decoded.name, picture: decoded.picture, sid: decoded.sid, iat: decoded.iat } : null;
  } catch {
    return null;
  }
}
