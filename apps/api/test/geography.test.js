// Regions (lib/geography.js).
const test = require('node:test');
const assert = require('node:assert/strict');

test('Canada is a target region for every service, as the USA (2026-12-16)', () => {
  const { classifyGeography, regionAllows, isTargetRegion } = require('../src/lib/geography');
  assert.equal(classifyGeography({ locations: ['Toronto, Ontario, Canada'] }).region, 'Canada');
  assert.equal(classifyGeography({ locations: ['Toronto, ON'] }).region, 'Canada');
  assert.equal(classifyGeography({ locations: ['Vancouver, BC'] }).region, 'Canada');
  assert.equal(classifyGeography({ locations: ['Vancouver, WA'] }).region, 'USA');
  assert.equal(classifyGeography({ locations: ['Ontario, CA'] }).region, 'USA');
  assert.equal(classifyGeography({ locations: ['London, England'] }).region, 'Europe');
  assert.ok(isTargetRegion('Canada'));
  for (const lob of ['Staffing', 'Extended', 'Cloud', 'Application Development', 'ERP', 'AI']) assert.ok(regionAllows('Canada', { lob, text: 'NetSuite' }).ok, lob);
});
