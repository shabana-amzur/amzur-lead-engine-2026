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
