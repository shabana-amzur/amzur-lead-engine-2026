// Why news companies were wrongly skipped (2026-12-14): names misread from
// headlines, profiles not recognised, and month-long memory of failed searches.
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/lib/triggerEvents');
const P = require('../src/lib/companyProfile');
const { largeEnterpriseReason } = require('../src/lib/largeEnterprise');

test('the company is read from headlines that tell two things or describe it first', () => {
  const who = (title) => T.appointmentFromHeadline(title)?.company ?? null;
  assert.equal(who('MultiDyne Completes SlideKamera Acquisition, Names Robert Szabo-Rowe CTO'), 'MultiDyne');
  assert.equal(who('MultiDyne Acquires SlideKamera and Names New CTO'), 'MultiDyne');
  assert.equal(who('Aptos Puts Post-Quantum Signatures on Testnet, Names New CTO'), 'Aptos');
  assert.equal(who("Vonovia's Supervisory Board Appoints Dr. Christian Leifeld as Chief Financial Officer"), 'Vonovia');
  assert.equal(who('Intellistake Technologies Corp. (CN:ISTK) Subsidiary NanoAi Appoints JD Marymee as Chief Technology Officer'), 'NanoAi');
  assert.equal(who('Dave & Buster’s Appoints Reid Grandle as Chief Financial Officer'), 'Dave & Buster’s');
});

test('the company is read from acquisition headlines', () => {
  const who = (title) => T.acquisitionFromHeadline(title)?.company ?? null;
  assert.equal(who('Insurtech Martin acquires Adaptify to expand AI-powered insurance technology'), 'Martin');
  assert.equal(who('PE-backed RE3DTECH + GoProto acquires manufacturer Phoenix Proto'), 'RE3DTECH');
  assert.equal(who('Lee Equity-backed Axis Insurance acquires Treasures Insurance Edmonton'), 'Axis Insurance');
  assert.equal(who('PEF Advisors Completes Acquisition of Harmony Park Affordable Senior Housing Apartment Community in Ohio'), null);
  assert.equal(T.cleanName('Fintech Group'), 'Fintech Group');
});

const tavily = (content) => P.parseTavilyProfile({ content });

test("Tavily's profile heading: the website after the name is not part of it", () => {
  const inszone = tavily('# Inszone Insurance Services www.inszoneinsurance.com Industry: Insurance Headquarters: Rancho Cordova, California, United States LinkedIn: www.linkedin.com/company/inszone');
  assert.equal(inszone.name, 'Inszone Insurance Services');
  assert.equal(inszone.website, 'https://www.inszoneinsurance.com');
  const aka = tavily("# Dave & Buster's Inc. www.daveandbusters.com Also known as: dave & buster's entertainment, dave & buster Industry: Entertainment Providers Headquarters: Dallas");
  assert.equal(aka.name, "Dave & Buster's Inc.");
  assert.deepEqual(aka.alsoKnownAs, ["dave & buster's entertainment", 'dave & buster']);
  const old = tavily('# Eko ID: 12 Website: ekohealth.com Headquarters: Emeryville');
  assert.equal(old.name, 'Eko');
  assert.equal(old.website, 'https://ekohealth.com');
});

test('a profile matches by its other names and with special characters', () => {
  assert.ok(P.matchScore({ name: 'Commonwealth Bank', alsoKnownAs: ['commonwealth bank of australia'] }, 'commonwealthbankofaustralia', {}) >= 3);
  assert.ok(P.matchScore({ name: 'Cubic³' }, 'cubic3', {}) >= 3);
  assert.ok(P.matchScore({ name: 'Energias Renováveis do Brasil', alsoKnownAs: ['erb'] }, 'erb', {}) < 3);
});

test('a fuller name is taken only when it can be one company', () => {
  const names = (list, short) => P.fullerNameProfiles(list.map((name) => ({ name })), short).map((p) => p.name);
  assert.deepEqual(names(['Inszone Insurance Services', 'Inszone Insurance, Inc.', 'InZone Logistics'], 'Inszone'), ['Inszone Insurance Services', 'Inszone Insurance, Inc.']);
  assert.deepEqual(names(['Ionic Rare Earths', 'Ionic Real Estate'], 'Ionic'), []);
  assert.deepEqual(names(['Martinez Foods'], 'Martin'), []);
});

test('failed and incomplete lookups are tried again after a few days', () => {
  const day = 86400000;
  const now = Date.parse('2026-12-14T00:00:00Z');
  const kept = (outcome, days) => T.stillRemembered({ outcome, checkedAt: new Date(now - days * day) }, now);
  assert.equal(kept('location unknown', 3), true);
  assert.equal(kept('location unknown', 5), false);
  assert.equal(kept('company profile not found', 5), false);
  assert.equal(kept('outside target regions: India', 5), true);
  assert.equal(kept('outside target regions: India', 31), false);
  const size = 'size not confirmed inside the ICP (no revenue or headcount)';
  assert.equal(T.recheckAfterDays(T.rememberedReason(size, { source: 'Public company profile / LinkedIn (via serper)' })), 4);
  assert.equal(T.recheckAfterDays(T.rememberedReason(size, { source: 'Public company profile / LinkedIn (via tavily)' })), 30);
});

test('Medtronic is too large', () => {
  assert.equal(largeEnterpriseReason('Medtronic', 137), 'large enterprise');
  assert.equal(largeEnterpriseReason('Medtronic Ltd'), 'large enterprise');
});
