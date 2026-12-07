// Email alert after a scan that found leads (lib/alerts.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { composeAlert, alertLeads, sendScanAlert } = require('../src/lib/alerts');

const lead = (id, name, extra = {}) => ({
  id,
  companyName: name,
  lob: 'ERP',
  intentSignal: 'Asked on LinkedIn for a NetSuite partner',
  employees: 300,
  signals: { leadType: 'linkedin_post', geography: 'USA', location: 'Austin, Texas', postedAt: new Date().toISOString(), authorTitle: 'CFO', ...extra },
});

test('Leads the dashboard hides are not emailed; emailed leads are not emailed again', () => {
  const items = alertLeads([
    lead('a', 'Acme Foods'),
    lead('b', 'Indian Co', { geography: 'India' }),
    lead('c', 'Done Co', { alertedAt: '2026-12-03T00:00:00Z' }),
    lead('d', 'Skipped Co', { workflow: { status: 'not_relevant' } }),
  ]);
  assert.deepEqual(items.map((i) => i.lead.companyName), ['Acme Foods']);
});

test('The email puts hot leads first and links to each lead', () => {
  const { subject, text, html } = composeAlert(
    [
      { lead: lead('a', 'Acme Foods'), score: 82 },
      { lead: lead('b', 'Beta <Labs>'), score: 50 },
    ],
    { dashboard: 'https://example.test' }
  );
  assert.match(subject, /^1 hot lead \(75\+\) · 2 new leads found/);
  assert.ok(text.indexOf('Acme Foods') < text.indexOf('Beta'));
  assert.match(text, /https:\/\/example\.test\/dashboard\/leads\/a/);
  assert.match(html, /Beta &lt;Labs&gt;/);
});

test('Without SMTP settings nothing is sent and the scan is told why', async () => {
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  const prisma = { lead: { findMany: async () => [lead('a', 'Acme Foods')], update: async () => assert.fail('must not mark') } };
  const result = await sendScanAlert({ prisma, since: new Date(0) });
  assert.equal(result.sent, false);
  assert.match(result.reason, /SMTP_USER/);
});

test('a test alert needs the email login and never marks leads as emailed (2026-12-07)', async () => {
  const { sendTestAlert, alertLeads } = require('../src/lib/alerts');
  const saved = { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS };
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  let updates = 0;
  const prisma = { lead: { findMany: async () => [], update: async () => updates++ } };
  const result = await sendTestAlert({ prisma });
  assert.equal(result.sent, false);
  assert.match(result.reason, /SMTP_USER/);
  assert.ok(result.to.includes('shabana.sheik@amzur.com'));
  assert.equal(updates, 0);
  // Already-emailed leads are included in a test.
  assert.equal(alertLeads([{ companyName: 'X', signals: { alertedAt: '2026-12-01' } }]).length, 0);
  if (saved.user) process.env.SMTP_USER = saved.user;
  if (saved.pass) process.env.SMTP_PASS = saved.pass;
});
