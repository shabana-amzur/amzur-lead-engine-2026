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
    ['GET', '/api/inbound/tracker.js'],
    ['POST', '/api/inbound/event'],
    ['POST', '/api/inbound/form'],
    ['POST', '/api/leads/apollo/phone-webhook'],
    ['OPTIONS', '/api/leads'],
  ]) assert.equal(isOpen(method, path), true, `${method} ${path}`);
});
