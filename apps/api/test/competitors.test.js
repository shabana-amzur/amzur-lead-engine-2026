// Competitors (config/competitors.json, from the "Competitors Digital Landscape"
// sheet, 2026-12-02): never saved as leads.
const test = require('node:test');
const assert = require('node:assert/strict');
const { competitorByName, competitorKeys } = require('../src/lib/competitors');

test('competitors are recognised by name, short name or legal form', () => {
  assert.equal(competitorByName('Chetu, Inc.').name, 'Chetu');
  assert.equal(competitorByName('Svitla').name, 'Svitla Systems');
  assert.equal(competitorByName('Myers Holum').services[0], 'NetSuite');
  assert.equal(competitorByName('Acme Logistics'), null);
});

test('every competitor is on the never-a-lead list', () => {
  const keys = new Set(competitorKeys());
  assert.ok(keys.has('chetu'));
  assert.ok(keys.size > 200);
});
