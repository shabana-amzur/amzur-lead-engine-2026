// The sign-in log (user, 2026-12-08): each Google sign-in is saved with the
// browser and device it came from, and its last activity is moved on while the
// session is used, at most once a minute per session (a serverless instance
// remembers only its own touches, so a few extra writes can happen).
// Sessions from before the log (no sid in the token) get a row of their own,
// with a stable id from the email and the token's issue time, when first seen.
const crypto = require('node:crypto');

const TOUCH_EVERY_MS = 60 * 1000;
// "Online now": used the dashboard in the last 5 minutes.
const ONLINE_MS = 5 * 60 * 1000;

/** The SignIn row id for this session: its sid, or a stable id for a session from before the log. */
function sessionKey(user) {
  if (!user || !user.email) return null;
  if (user.sid) return user.sid;
  return `pre_${crypto.createHash('sha1').update(`${user.email}|${user.iat || ''}`).digest('hex').slice(0, 24)}`;
}
const touched = new Map();

/** True when this session's last activity should be saved now. */
function shouldTouch(sid, now = Date.now()) {
  if (!sid) return false;
  const last = touched.get(sid);
  if (last && now - last < TOUCH_EVERY_MS) return false;
  touched.set(sid, now);
  if (touched.size > 5000) touched.clear();
  return true;
}

/** "Chrome" and "Windows" from a browser's User-Agent header. */
function describeDevice(userAgent) {
  const ua = String(userAgent || '');
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\/|CriOS\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : null;
  const device = /iPhone/.test(ua) ? 'iPhone'
    : /iPad/.test(ua) ? 'iPad'
    : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac'
    : /Linux/.test(ua) ? 'Linux'
    : null;
  return { browser, device };
}

module.exports = { shouldTouch, describeDevice, sessionKey, TOUCH_EVERY_MS, ONLINE_MS };
