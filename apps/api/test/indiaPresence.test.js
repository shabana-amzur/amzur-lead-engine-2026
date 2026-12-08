// India presence on request (lib/indiaPresence.js, 2026-12-08): the category
// read from Apollo's people counts and the company's job board.
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, checkIndiaPresence, INDIA_PLACE } = require('../src/lib/indiaPresence');

const people = (total, tech, leaders = 0, sales = 0) => ({ total, tech, leaders, sales });

test('an engineering centre needs engineers and leaders (or open IT roles) in India (Zscaler, 2026-12-08)', () => {
  assert.equal(classify({ domain: 'zscaler.com', people: people(2817, 919, 40, 150), jobs: null }).category, 'A');
  assert.equal(classify({ domain: 'acme.com', people: people(30, 12, 0, 2), jobs: { india: 3, indiaIt: 2 } }).category, 'A');
  // Engineers but no leaders or India openings: a delivery team.
  assert.equal(classify({ domain: 'acme.com', people: people(30, 12, 0, 2), jobs: null }).category, 'B');
  assert.equal(classify({ domain: 'acme.com', people: people(9, 6), jobs: null }).category, 'B');
});

test('offices without engineers are sales / support or business operations (Alteva RCM, Carta)', () => {
  // Alteva RCM: 16 in India, all billing and accounts receivable.
  assert.equal(classify({ domain: 'altevarcm.com', people: people(16, 0, 0, 0), jobs: null }).category, 'D');
  assert.equal(classify({ domain: 'acme.com', people: people(10, 1, 0, 6), jobs: null }).category, 'C');
  // Carta: 5 people, 1 engineer, the rest finance / project / customer care.
  assert.equal(classify({ domain: 'carta.com', people: people(5, 1, 0, 1), jobs: null }).category, 'D');
});

test('no one, too few people, or no confirmed website is not evidence of an office', () => {
  assert.equal(classify({ domain: 'acme.com', people: people(0, 0), jobs: null }).category, 'E');
  assert.equal(classify({ domain: 'acme.com', people: people(0, 0), jobs: { india: 0, indiaIt: 0 } }).category, 'E');
  assert.equal(classify({ domain: 'acme.com', people: people(2, 1), jobs: null }).category, 'F');
  assert.equal(classify({ domain: null, people: null, jobs: null }).category, 'F');
  // Open IT roles in India outweigh a thin Apollo record.
  assert.equal(classify({ domain: 'acme.com', people: people(2, 1), jobs: { india: 2, indiaIt: 2 } }).category, 'B');
});

test('India locations on job boards', () => {
  for (const place of ['Bengaluru, Karnataka', 'Hyderabad', 'Remote - India', 'Gurugram, Haryana', 'Pune']) assert.ok(INDIA_PLACE.test(place), place);
  for (const place of ['Indianapolis, IN', 'Indiana', 'London', 'Remote - US']) assert.equal(INDIA_PLACE.test(place), false, place);
});

test('the saved result names its evidence and what it means for the pitch', async () => {
  const result = await checkIndiaPresence(
    { domain: 'altevarcm.com', sourceUrl: null },
    { indiaPeople: async () => ({ total: 16, tech: 0, leaders: 0, sales: 0, exampleTitles: ['Senior AR Analyst'], techTitles: [], leaderTitles: [] }) }
  );
  assert.equal(result.category, 'D');
  assert.equal(result.label, 'India business operations office');
  assert.match(result.evidence[0].text, /16 people at altevarcm.com list India/);
  assert.deepEqual(result.evidence[0].examples, ['Senior AR Analyst']);
  assert.match(result.meaning, /offshore or extended team pitch can fit/);
});
