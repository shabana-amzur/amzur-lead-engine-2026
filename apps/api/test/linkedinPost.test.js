// A LinkedIn lead's title is the request, not the post's greeting (2026-12-14).
const test = require('node:test');
const assert = require('node:assert/strict');
const { structurePost, requirementFromPost } = require('../src/lib/linkedinPost');

const Z = '​';
const MAHMOUD = `${Z}Dear Colleagues,
# B${Z}ased in Egypt only.
Any recommendations for a trusted ERP providers or implementation partners with real experience in construction (especially project costing, BOQs, subcontractors, and IPC/billing)?
${Z}We are looking to implement a strong ERP system for a Construction & Contracting company.
${Z}Also, if you have worked with systems like SAP, Oracle, Dynamics, or Odoo in construction, what are the main practical differences?
${Z}Thanks in advance for your recommendations!
#ERP #Egypt`;

test('a greeting line is never the title; the request is (Mahmoud Reda)', () => {
  const post = structurePost(MAHMOUD);
  assert.match(post.ask, /^Any recommendations for a trusted ERP providers/);
  assert.equal(post.firstLine, 'Dear Colleagues,');
  const shown = JSON.stringify(requirementFromPost(post));
  assert.doesNotMatch(shown, /Dear Colleagues|​|# B/);
  assert.match(shown, /Based in Egypt only/);
  assert.match(shown, /looking to implement a strong ERP system/);
  assert.deepEqual(post.hashtags, ['ERP', 'Egypt']);
});

test('greetings before the request on the same line are dropped', () => {
  for (const [body, ask] of [
    ['Hi everyone, we are looking for a NetSuite partner.', 'We are looking for a NetSuite partner.'],
    ['Hello LinkedIn community!\nCan anyone recommend an AI agency?', 'Can anyone recommend an AI agency?'],
    ['Dear all\nWe need a software development partner.', 'We need a software development partner.'],
    ['LinkedIn family - Looking for Recommendations for a custom EMR dev company:', 'Looking for Recommendations for a custom EMR dev company:'],
  ]) assert.equal(structurePost(body).ask, ask);
});

test('titles that were right stay as they were', () => {
  for (const line of ['Looking for an ERP Solution Provider!', 'Team augmentation partner needed for a 6 month project', 'Which CRM works best for a small clinic?', 'Network engineers: we need a partner', 'Highly recommend reading this before choosing an ERP']) {
    assert.equal(structurePost(`${line}\nMore detail about the project here.`).ask, line);
  }
  assert.equal(structurePost('Hello everyone!').ask, 'Hello everyone!');
  assert.equal(structurePost('').ask, '');
});
