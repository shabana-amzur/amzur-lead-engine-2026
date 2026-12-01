// Priority industries (src/config/industries.json). Insurance became its own
// priority industry on 2026-12-01 (ICP sheet: "Healthcare / Insurance" first).
const test = require('node:test');
const assert = require('node:assert/strict');
const industries = require('../src/config/industries.json');
const { scoreLead } = require('../src/lib/leadScore');

// Same rule as classifyIndustry() in src/services/discoveryEngine.js.
function classify(text) {
  const haystack = ` ${text.toLowerCase()} `;
  let best = industries.fallback;
  let bestCount = 0;
  for (const industry of industries.industries) {
    let count = 0;
    for (const keyword of industry.keywords) {
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`[^a-z0-9]${escaped}[^a-z0-9]`).test(haystack)) count++;
    }
    if (count > bestCount) {
      best = industry.name;
      bestCount = count;
    }
  }
  return best;
}

test('Insurance is a priority industry; health insurers stay Healthcare; banks stay Financial Services', () => {
  assert.equal(industries.industries.find((i) => i.name === 'Insurance').priority, true);
  assert.equal(classify('Acme Insurance is hiring a Guidewire developer for claims processing'), 'Insurance');
  assert.equal(classify('Insurtech startup modernizing policy administration'), 'Insurance');
  assert.equal(classify('Regional health insurance payer modernizes claims'), 'Healthcare');
  assert.equal(classify('Community bank selects new core banking platform'), 'Financial Services');
});

test('Insurance leads get the priority-industry points', () => {
  const points = scoreLead({ companyName: 'A', industry: 'Insurance', signals: {} }, { status: 'unverified' }).breakdown.find((b) => /priority industry/.test(b.label)).points;
  assert.equal(points, 5);
});
