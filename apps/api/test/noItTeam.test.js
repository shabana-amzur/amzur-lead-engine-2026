const test = require('node:test');
const assert = require('node:assert');
const { noItTeamReason } = require('../src/lib/noItTeam');
const { secondaryServicesOf } = require('../src/lib/websiteServices');

const names = (lead) => secondaryServicesOf(lead).map((s) => s.name);
const withText = (text, extra = {}) => ({ signals: { requirement: { summary: text } }, ...extra });

test('no IT team: read from what the source says', () => {
  for (const text of [
    'You will be our first IT hire and own all systems.',
    'This is the first software engineer role at the company.',
    'We have no in-house IT team today.',
    'The company does not have an internal IT department.',
    'Help us build our IT team from scratch.',
    'We currently outsource all of our IT.',
    'Join as our sole IT administrator.',
    'Founding engineer wanted',
    'Our non-technical founders need a partner.',
  ]) {
    assert.ok(noItTeamReason(withText(text)), text);
  }
});

test('no IT team: not from passing wording', () => {
  for (const text of [
    'Launching our first software product next quarter.',
    'No IT support experience needed, we will train you.',
    'Join our 40-strong IT team supporting 3,000 users.',
    'Our engineering team is growing.',
  ]) {
    assert.strictEqual(noItTeamReason(withText(text)), null, text);
  }
});

test('no IT team: a small company counts, a larger one needs the text', () => {
  assert.match(noItTeamReason({ employees: 35, signals: {} }), /35 employees/);
  assert.strictEqual(noItTeamReason({ employees: 400, signals: {} }), null);
  assert.match(noItTeamReason({ signals: { company: { employees: 20 } } }), /20 employees/);
});

test('IT Staffing with no IT team: the role-based service and Extended Team', () => {
  const lead = { lob: 'Staffing', intentSignal: 'Hiring a contract Full Stack Developer', employees: 30, signals: {} };
  assert.deepStrictEqual(names(lead), ['Custom Software Development', 'Extended Team']);
  assert.deepStrictEqual(names({ ...lead, intentSignal: 'Hiring an IT Support Technician (contract)' }), ['Managed Infrastructure Services', 'Extended Team']);
  assert.deepStrictEqual(names({ ...lead, intentSignal: 'Contract NetSuite Administrator' }), ['NetSuite Support Services', 'Extended Team']);
  // Nothing role-specific: managed IT.
  assert.deepStrictEqual(names({ ...lead, intentSignal: 'Staff augmentation partner wanted' }), ['Managed Infrastructure Services', 'Extended Team']);
});

test('Extended Team with no IT team: the role-based service only', () => {
  const lead = withText('We have no in-house tech team and need a dedicated team of developers.', { lob: 'Extended', intentSignal: 'Dedicated developers for our product' });
  assert.deepStrictEqual(names(lead), ['Custom Software Development']);
});

test('hiring leads at a company with an IT team stay one service', () => {
  assert.deepStrictEqual(names({ lob: 'Staffing', intentSignal: 'Contract Java developers', employees: 800, signals: {} }), []);
  assert.deepStrictEqual(names({ lob: 'Extended', signals: { sourceTitle: 'Building our MVP on AWS' } }), []);
});
