// VB6 and Oracle Forms modernization leads (amzur.com landing pages, 2026-12-07).
const test = require('node:test');
const assert = require('node:assert/strict');
const { websiteServiceOf } = require('../src/lib/websiteServices');

const jobLead = (intentSignal) => ({ lob: 'Legacy Modernization', intentSignal, signals: { requirement: { kind: 'job' }, tavilyUrl: 'https://job-boards.greenhouse.io/acme/jobs/1' } });

test('a VB6 or Oracle Forms lead pitches the matching amzur.com service', () => {
  assert.equal(websiteServiceOf(jobLead('Hiring Oracle Forms Developer · runs Oracle Forms')).name, 'Oracle Forms Modernization');
  assert.equal(websiteServiceOf(jobLead('Hiring Software Engineer · runs VB6')).name, 'VB6 Application Modernization');
  assert.equal(websiteServiceOf(jobLead('Hiring Developer · runs Visual Basic 6.0')).name, 'VB6 Application Modernization');
  // Other legacy needs keep the general service; VB.NET is not VB6.
  assert.equal(websiteServiceOf(jobLead('Open RFP for legacy modernization')).name, 'Legacy Application Modernization');
  assert.notEqual(websiteServiceOf(jobLead('Hiring VB.NET Developer · legacy app'))?.name, 'VB6 Application Modernization');
});
