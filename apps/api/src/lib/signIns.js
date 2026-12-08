// The sign-in log (user, 2026-12-08): each Google sign-in is saved with the
// browser and device it came from, and its last activity is moved on while the
// session is used, at most every 5 minutes per session (a serverless instance
// remembers only its own touches, so a few extra writes can happen).

const TOUCH_EVERY_MS = 5 * 60 * 1000;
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

module.exports = { shouldTouch, describeDevice, TOUCH_EVERY_MS };
