// Requirement agent answers checked before saving (src/lib/requirementAgent.js, 2026-12-28).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanBrief, applyBrief, PROMPT, PROJECT_LOBS } = require('../src/lib/requirementAgent');

const SOURCE = 'Electronic Medical Record Application RFP. Description: Electronic medical record application. Buyer Shawnee County County · KS, US';
const ANSWER = {
  service: 'Application Development',
  alsoServices: ['Cloud', 'Cloud', 'Staffing', 'Application Development'],
  serviceReason: 'A new clinical application for the health department.',
  headline: 'New electronic medical record system for the county health department',
  description: 'Shawnee County, Kansas, wants proposals for an electronic medical record application. The listing gives no more detail; the full RFP document holds the scope. Proposals are due 29 Jan 2027.',
  scope: ['Electronic medical record application', '', 42],
  detail: 'thin',
  quote: 'Electronic medical record application.',
};

test('a good answer is kept, tidied', () => {
  const brief = cleanBrief(ANSWER, { sourceText: SOURCE });
  assert.equal(brief.service, 'Application Development');
  assert.deepEqual(brief.alsoServices, ['Cloud']);
  assert.deepEqual(brief.scope, ['Electronic medical record application']);
  assert.equal(brief.quote, 'Electronic medical record application.');
  assert.equal(brief.detail, 'thin');
});

test('a quote not in the source is dropped; an unknown service or no description is refused', () => {
  assert.equal(cleanBrief({ ...ANSWER, quote: 'Cloud hosting for 500 users' }, { sourceText: SOURCE }).quote, null);
  assert.equal(cleanBrief({ ...ANSWER, service: 'Cybersecurity' }, { sourceText: SOURCE }), null);
  assert.equal(cleanBrief({ ...ANSWER, service: 'Staffing' }, { sourceText: SOURCE }), null);
  assert.equal(cleanBrief({ ...ANSWER, description: '  ' }, { sourceText: SOURCE }), null);
  assert.equal(cleanBrief({ ...ANSWER, service: null }, { sourceText: SOURCE }).service, null);
});

test('a different service refiles the opportunity and keeps the scan’s choice', () => {
  const lead = { lob: 'Cloud', signals: { sourceTitle: 'x' } };
  const data = applyBrief(lead, cleanBrief(ANSWER, { sourceText: SOURCE }), { now: new Date('2026-12-28T10:00:00Z') });
  assert.equal(data.lob, 'Application Development');
  assert.equal(data.recommendedService, 'Application Development');
  assert.equal(data.signals.requirementBrief.previousLob, 'Cloud');
  assert.equal(data.signals.sourceTitle, 'x');
});

test('hiring leads, matching services and "no Amzur service" keep their service', () => {
  const brief = cleanBrief(ANSWER, { sourceText: SOURCE });
  assert.equal(applyBrief({ lob: 'Staffing', signals: {} }, brief).lob, undefined);
  assert.equal(applyBrief({ lob: 'Application Development', signals: {} }, brief).lob, undefined);
  assert.equal(applyBrief({ lob: 'Cloud', signals: {} }, { ...brief, service: null }).lob, undefined);
});

test('the instructions offer project services only', () => {
  assert.ok(!PROJECT_LOBS.includes('Staffing') && PROJECT_LOBS.includes('ERP'));
  assert.match(PROMPT, /"Application Development" = Application Development/);
});
