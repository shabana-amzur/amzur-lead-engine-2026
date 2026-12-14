// Dashboard sign-in (user, 2026-12-08): only @amzur.com Google accounts use the API.
const test = require('node:test');
const assert = require('node:assert/strict');
const { isOpen, emailAllowed } = require('../src/lib/apiAccess');

test('only Amzur email addresses are allowed', () => {
  assert.equal(emailAllowed('someone@amzur.com'), true);
  assert.equal(emailAllowed('Someone@AMZUR.com'), true);
  for (const email of ['someone@gmail.com', 'someone@amzur.com.evil.io', 'someone@notamzur.com', 'someone@mail.amzur.com', 'amzur.com', '', null]) {
    assert.equal(emailAllowed(email), false, String(email));
  }
});

test('lead data needs a sign-in, reads included', () => {
  for (const [method, path] of [
    ['GET', '/api/leads'],
    ['GET', '/api/leads/abc'],
    ['PATCH', '/api/leads/abc/workflow'],
    ['GET', '/api/scan/latest'],
    ['POST', '/api/scan/refresh'],
    ['GET', '/api/scan/searches'],
    ['GET', '/api/inbound/visitors'],
    ['GET', '/api/inbound/leads/abc/journey'],
    ['GET', '/api/scan/scheduled'],
  ]) assert.equal(isOpen(method, path), false, `${method} ${path}`);
});

test('sign-in, the scheduled scan, the website form and webhooks stay open', () => {
  for (const [method, path] of [
    ['POST', '/api/auth/google'],
    ['GET', '/api/auth/verify'],
    ['POST', '/api/scan/scheduled'],
    ['POST', '/api/scan/scheduled-jobs'],
    ['GET', '/api/inbound/tracker.js'],
    ['POST', '/api/inbound/event'],
    ['POST', '/api/inbound/form'],
    ['POST', '/api/leads/apollo/phone-webhook'],
    ['OPTIONS', '/api/leads'],
  ]) assert.equal(isOpen(method, path), true, `${method} ${path}`);
});

test('only the admin sees the sign-in log (2026-12-08)', () => {
  const { isAdmin } = require('../src/lib/apiAccess');
  assert.equal(isAdmin('shabana.sheik@amzur.com'), true);
  assert.equal(isAdmin('Shabana.Sheik@amzur.com'), true);
  for (const email of ['someone@amzur.com', 'shabana.sheik@gmail.com', 'shabana.sheik@amzur.com.evil.io', '', null]) {
    assert.equal(isAdmin(email), false, String(email));
  }
});

test('the sign-in log names the browser and device, and saves activity at most once a minute', () => {
  const { describeDevice, shouldTouch, TOUCH_EVERY_MS } = require('../src/lib/signIns');
  assert.deepEqual(
    describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'),
    { browser: 'Chrome', device: 'Windows' }
  );
  assert.deepEqual(
    describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'),
    { browser: 'Safari', device: 'Mac' }
  );
  assert.deepEqual(
    describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'),
    { browser: 'Edge', device: 'Windows' }
  );
  const now = 1_000_000_000;
  assert.equal(shouldTouch('session-a', now), true);
  assert.equal(shouldTouch('session-a', now + 30_000), false);
  assert.equal(shouldTouch('session-a', now + TOUCH_EVERY_MS), true);
  assert.equal(shouldTouch(undefined, now), false);
});

test('a SaaS product company is kept whatever LinkedIn calls it; other "IT services" companies are not', () => {
  const { techCompanyReason } = require('../src/lib/techCompany');
  const company = { linkedinIndustry: 'Information Technology & Services' };
  // Dropbox: the eligibility check read the source and found a software product company.
  assert.equal(techCompanyReason({ signals: { company, eligibility: { buyerKind: 'software_company' } } }), null);
  // Cologix: a data-centre company LinkedIn lists as IT services stays hidden.
  assert.match(techCompanyReason({ signals: { company: { linkedinIndustry: 'IT Services and IT Consulting' }, eligibility: { buyerKind: 'other_business' } } }), /LinkedIn/);
  // Not checked yet: the label still decides.
  assert.match(techCompanyReason({ signals: { company } }), /LinkedIn/);
  // The check found an IT services firm: hidden.
  assert.match(techCompanyReason({ signals: { company, eligibility: { buyerKind: 'it_services' } } }), /competitor/);
});
