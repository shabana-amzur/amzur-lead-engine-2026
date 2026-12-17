// Checks for searches added or edited on the Searches page (lib/searchValidation.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSearch } = require('../src/lib/searchValidation');

test('Valid searches pass, with their monthly cost', () => {
  const linkedIn = validateSearch({ kind: 'linkedin', lob: 'ERP', intent: 'NetSuite partner asks', query: 'site:linkedin.com/posts ("can anyone recommend") ("NetSuite partner")' });
  assert.deepEqual(linkedIn.errors, []);
  assert.equal(linkedIn.paidRunsPerMonth, 120);
  assert.equal(validateSearch({ kind: 'news', lob: 'auto', intent: 'ERP RFPs', query: '(RFP OR "request for proposals") ERP' }).paidRunsPerMonth, 0);
});

test('Broken or misplaced queries are refused with a reason', () => {
  assert.ok(validateSearch({ kind: 'linkedin', lob: 'ERP', intent: 'Asks', query: '"looking for NetSuite' }).errors.length >= 2);
  assert.ok(validateSearch({ kind: 'jobs', lob: 'Staffing', intent: 'Java contractors', query: '"Java Developer" contract' }).errors.some((e) => /greenhouse/.test(e)));
  assert.ok(validateSearch({ kind: 'web', lob: 'ERP', intent: 'RFPs', query: '(ERP OR NetSuite' }).errors.some((e) => /Brackets/.test(e)));
  assert.ok(validateSearch({ kind: 'web', lob: 'Nope', intent: 'x', query: 'ERP' }).errors.length >= 2);
});

test('Warnings: lower-case or, too many terms for Google', () => {
  assert.ok(validateSearch({ kind: 'news', lob: 'ERP', intent: 'ERP news', query: 'ERP or NetSuite RFP' }).warnings.some((w) => /capitals/.test(w)));
  const long = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ');
  assert.ok(validateSearch({ kind: 'news', lob: 'ERP', intent: 'Long', query: long }).warnings.some((w) => /32/.test(w)));
});
