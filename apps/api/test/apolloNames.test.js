// Apollo contacts found by company name (lib/apollo.js nameMatches): only
// people at that company, not at another one sharing a word of its name.
const test = require('node:test');
const assert = require('node:assert/strict');
const { nameMatches } = require('../src/lib/apollo');

test('organisation names that are the company', () => {
  assert.equal(nameMatches('Karat', 'Karat'), true);
  assert.equal(nameMatches('Karat Inc.', 'Karat'), true);
  assert.equal(nameMatches('Acme Technologies', 'Acme'), true);
  assert.equal(nameMatches('Acme Software Labs', 'Acme'), true);
  assert.equal(nameMatches('Dun & Bradstreet', 'Dun & Bradstreet Holdings, Inc.'), true);
  assert.equal(nameMatches('Google', 'Google Cloud'), true);
});

test('another company sharing a word is not a match (24 Karat Health Solutions for Karat, 2026-12-06)', () => {
  assert.equal(nameMatches('24 Karat Health Solutions', 'Karat'), false);
  assert.equal(nameMatches('Bristol Myers Squibb', 'Myers'), false);
  assert.equal(nameMatches('Capcom', 'Capco'), false);
  assert.equal(nameMatches('HP', 'HP Inc'), true);
  assert.equal(nameMatches('AB', 'ABC Corp'), false);
});

test('the company name plus other words is another company (Outset, Quince, Tapestry, 2026-12-06)', () => {
  assert.equal(nameMatches('Outset Studio', 'Outset'), false);
  assert.equal(nameMatches('Quince Therapeutics', 'Quince'), false);
  assert.equal(nameMatches('Tapestry Talent Solutions', 'Tapestry'), false);
  assert.equal(nameMatches('The Tapestry', 'Tapestry'), false);
  assert.equal(nameMatches('Dev Technology Group, Inc.', 'Dev Technology'), true);
  assert.equal(nameMatches('Machinify Kft.', 'Machinify'), true);
  assert.equal(nameMatches('Acme Pte. Ltd.', 'Acme'), true);
});
