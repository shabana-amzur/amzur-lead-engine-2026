// Competitors (config/competitors.json, from the "Competitors Digital Landscape"
// sheet, 2026-12-02): never leads, plus the dashboard's Competitors group.
const test = require('node:test');
const assert = require('node:assert/strict');
const { competitorByName, competitorIn, competitorBatches, batchesForToday, isSwitching, competitorClientFromHeadline } = require('../src/lib/competitors');
const { scoreLead } = require('../src/lib/leadScore');

test('competitors are recognised by name, short name or legal form', () => {
  assert.equal(competitorByName('Chetu, Inc.').name, 'Chetu');
  assert.equal(competitorByName('Svitla').name, 'Svitla Systems');
  assert.equal(competitorByName('Myers Holum').services[0], 'NetSuite');
  assert.equal(competitorByName('Acme Logistics'), null);
  // Ordinary words on the list are never matched inside text.
  assert.equal(competitorIn('This tonic water is great, a deft move'), null);
});

test('every name is searched once a week, a few batches a day', () => {
  const batches = competitorBatches(8);
  assert.ok(batches.length >= 30);
  assert.ok(batches.every((batch) => batch.length <= 8));
  const covered = new Set();
  for (let day = 0; day < 7; day++) for (const batch of batchesForToday(batches, 7, new Date(Date.UTC(2026, 11, 1 + day)))) covered.add(batch.join('|'));
  assert.equal(covered.size, batches.length);
});

test('switching-provider posts', () => {
  assert.equal(isSwitching('We are looking for a new NetSuite partner after our implementation went wrong'), true);
  assert.equal(isSwitching('Moving away from our current development agency, need a team to take over our app'), true);
  assert.equal(isSwitching('Any alternative to Chetu for a long-term dev team?'), true);
  assert.equal(isSwitching('Looking for recommendations for a NetSuite partner'), false);
});

test("competitors' clients from news headlines (real headline 2026-11-12 first)", () => {
  assert.deepEqual(
    (({ company, competitor }) => ({ company, competitor }))(competitorClientFromHeadline('Echo Harbor Tech Launches Three Unbiased News Products Built with BairesDev and Anthropic’s Claude')),
    { company: 'Echo Harbor Tech', competitor: 'BairesDev' }
  );
  assert.equal(competitorClientFromHeadline('Acme Logistics selects Myers Holum for NetSuite implementation').company, 'Acme Logistics');
  assert.equal(competitorClientFromHeadline('Orbit Health partners with Svitla Systems to modernize its patient platform').company, 'Orbit Health');
  assert.equal(competitorClientFromHeadline('Svitla Systems helps Orbit Health modernize its patient platform').company, 'Orbit Health');
  // A competitor partnering with a technology vendor is an alliance, not a client (real headlines).
  assert.equal(competitorClientFromHeadline('Ciklum partners with ClickHouse to speed enterprise migrations to real-time analytics'), null);
  // "DMI" is an ordinary name elsewhere (DMI Finance, DMI-KLANG): not matched.
  assert.equal(competitorClientFromHeadline('Stashfin partners with DMI Finance to raise Rs 30 crore for onward lending'), null);
  // News about the competitor itself names no client.
  assert.equal(competitorClientFromHeadline('Chetu successfully completes 16th consecutive SOC 1 Type 2 independent audit'), null);
  assert.equal(competitorClientFromHeadline('Exadel Is Now a Preferred Partner in the Claude Partner Network'), null);
});

test("a competitor's client scores low intent: the vendor is chosen for that project", () => {
  const lead = { lob: 'Application Development', signals: { leadType: 'trigger_event', trigger: { type: 'competitor_client', competitor: 'BairesDev' } } };
  assert.equal(scoreLead(lead, { status: 'match' }).breakdown[0].points, 10);
});
