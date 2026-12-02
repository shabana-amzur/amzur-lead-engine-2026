// Line-of-business tests (src/lib/lineOfBusiness.js), from leads the team questioned.
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchLob, inferLob } = require('../src/lib/lineOfBusiness');

test('An AI platform is AI Services, not Extended Team because the buyer is in India', () => {
  assert.equal(matchLob('Digital India Corporation seeks AI platform for citizen services. New Delhi, India'), 'AI');
});

test('A place name alone is not an offshore / extended team need', () => {
  assert.notEqual(inferLob('Open technology tender in New Delhi, India for an ERP rollout'), 'Offshore');
  assert.equal(inferLob('Open technology tender in New Delhi, India for an ERP rollout'), 'ERP');
});

test('Extended Team vs Offshore Extended Team vs IT Staffing (definitions 2026-12-02)', () => {
  // A team that works as part of theirs, no offshore or location preference: Extended Team.
  assert.equal(matchLob('We are looking for a dedicated team of developers to work as an extension of our team'), 'Extended');
  assert.equal(matchLob('We need team augmentation for our product roadmap'), 'Extended');
  // Offshore / nearshore / a team abroad: Offshore Extended Team, even with "dedicated team".
  assert.equal(matchLob('Looking for an offshore development partner with a team in India'), 'Offshore');
  assert.equal(matchLob('Looking for an offshore dedicated team'), 'Offshore');
  // Individual professionals the client manages: IT Staffing.
  assert.equal(matchLob('We need staff augmentation: two Java developers on contract'), 'Staffing');
});

test('Other services', () => {
  assert.equal(matchLob('Looking for a NetSuite implementation partner'), 'ERP');
  assert.equal(matchLob('Senior Java Developer, contract-to-hire'), 'Staffing');
  assert.equal(matchLob('Pharma track and trace system for the regulator'), 'ERP');
  assert.equal(matchLob('hello there'), null);
  assert.equal(inferLob('hello there'), 'Cloud');
});

test('AI Services: AI implementation, integration, automation and support', () => {
  assert.equal(matchLob('Looking for an AI implementation partner to integrate AI into our support desk'), 'AI');
  assert.equal(matchLob('Hiring a Machine Learning Engineer and an LLM Engineer'), 'AI');
  assert.equal(matchLob('We want to build AI agents for customer support'), 'AI');
  // RPA stays Process Automation.
  assert.equal(matchLob('Looking for a UiPath RPA partner for process automation'), 'Process Automation');
});

test('building a new EMR is application development; replacing one is modernization', () => {
  const { matchLob } = require('../src/lib/lineOfBusiness');
  assert.equal(matchLob('Looking for Recommendations for a custom EMR dev company: National tele-health company in 48 states'), 'Application Development');
  assert.equal(matchLob('We need a partner for our EMR migration from a legacy system'), 'Legacy Modernization');
  assert.equal(matchLob('Planning to replace our EHR next year'), 'Legacy Modernization');
  assert.equal(matchLob('Can anyone recommend a dev shop to build our platform?'), 'Application Development');
});
