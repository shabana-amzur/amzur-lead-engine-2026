// Who may call the API (user, 2026-12-08: "only logged in people can access
// the dashboard, only amzur.com email ids"). Every /api request needs a Google
// sign-in token (routes/auth.ts POST /google) for an allowed email domain,
// reads included. Open without a sign-in: the sign-in itself, and the
// endpoints machines call, each with its own check:
//   - the scheduled scan and the hourly job search (GitHub Actions, CRON_SECRET)
//   - the amzur.com website's visitor tracker and contact form
//   - Apollo's phone-number webhook (a per-request token)
//   - the scheduled Claude checks after each scan (routes/checks.ts, CHECKS_SECRET)
// Vercel settings (API project): ALLOWED_EMAIL_DOMAINS, default amzur.com;
// ADMIN_EMAILS, who sees the sign-in log (default shabana.sheik@amzur.com,
// user 2026-12-08: "Only I want to access it").

const OPEN = [
  ['*', /^\/api\/auth\//],
  ['POST', /^\/api\/scan\/scheduled(-jobs)?\/?$/],
  ['GET', /^\/api\/inbound\/tracker\.js$/],
  ['POST', /^\/api\/inbound\/(event|form)\/?$/],
  ['POST', /^\/api\/leads\/apollo\/phone-webhook\/?$/],
  ['GET', /^\/api\/checks\/[a-z-]+\/due\/?$/],
  ['POST', /^\/api\/checks\/[a-z-]+\/save\/?$/],
];

/** True when this request needs no sign-in. */
function isOpen(method, path) {
  const upper = String(method || '').toUpperCase();
  if (upper === 'OPTIONS') return true; // CORS preflight carries no token
  return OPEN.some(([m, pattern]) => (m === '*' || m === upper) && pattern.test(String(path || '')));
}

function allowedDomains() {
  return (process.env.ALLOWED_EMAIL_DOMAINS || 'amzur.com')
    .split(',')
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
}

/** True for an email on an allowed domain (amzur.com): subdomains and look-alikes don't count. */
function emailAllowed(email) {
  const match = String(email || '').trim().toLowerCase().match(/^[^@\s]+@([^@\s]+)$/);
  return !!match && allowedDomains().includes(match[1]);
}

function adminEmails() {
  return (process.env.ADMIN_EMAILS || 'shabana.sheik@amzur.com')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/** True for the admin: the only person who sees who signs in. */
function isAdmin(email) {
  return emailAllowed(email) && adminEmails().includes(String(email).trim().toLowerCase());
}

module.exports = { isOpen, emailAllowed, allowedDomains, isAdmin };
