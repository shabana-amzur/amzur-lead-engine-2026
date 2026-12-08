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

// F&B Manufacturing merged into a broader, priority Manufacturing (2026-12-02):
// food & beverage and every other kind of plant, with their IT needs.
test('Manufacturing is a priority industry covering food & beverage and other plants', () => {
  assert.equal(industries.industries.find((i) => i.name === 'Manufacturing').priority, true);
  assert.equal(industries.industries.some((i) => i.name === 'Food & Beverage Manufacturing'), false);
  assert.equal(classify('Regional dairy and food processing company seeks ERP for lot traceability'), 'Manufacturing');
  assert.equal(classify('Specialty chemicals manufacturer is hiring an SAP analyst'), 'Manufacturing');
  assert.equal(classify('Packaging plant rolls out MES on the shop floor'), 'Manufacturing');
  assert.equal(classify('Auto parts supplier modernizes its plant floor systems'), 'Manufacturing');
});

// Distribution & Wholesale (2026 MQL sheet: electrical, building-materials,
// medical-supplies and fresh-produce distributors enquired about NetSuite).
test('Distribution & Wholesale is a priority industry for distributors and wholesalers', () => {
  assert.equal(industries.industries.find((i) => i.name === 'Distribution & Wholesale').priority, true);
  assert.equal(classify('Kenyan electrical distributor supplying lighting and cables through a dealer network'), 'Distribution & Wholesale');
  assert.equal(classify('Wholesaler of kitchen and bath products, building materials supplier in Florida'), 'Distribution & Wholesale');
  assert.equal(classify('Fresh produce importer and distributor needs unit conversion and route sales'), 'Distribution & Wholesale');
  // Makers stay Manufacturing.
  assert.equal(classify('Steel roofing manufacturer with a factory and production line'), 'Manufacturing');
});

test('Financial Services is a priority industry (user, 2026-12-08: "Add finance industry as well")', () => {
  assert.equal(industries.industries.find((i) => i.name === 'Financial Services').priority, true);
  assert.equal(classify('Neobank raises Series B to expand payment processing'), 'Financial Services');
  assert.equal(classify('Regional credit unions modernise core banking'), 'Financial Services');
  // Insurers stay Insurance; distributors stay Distribution & Wholesale.
  assert.equal(classify('Life insurance carrier hiring claims and underwriting engineers'), 'Insurance');
  assert.equal(classify('Wholesale distributor of building materials'), 'Distribution & Wholesale');
});

test('a city RFP for an asset management platform is not Financial Services (2026-12-08)', () => {
  const config = require('../src/config/industries.json');
  const finance = config.industries.find((i) => i.name === 'Financial Services');
  const text = ' asset management platform criteria and specification development, request for proposals ';
  assert.equal(finance.keywords.some((k) => new RegExp(`[^a-z0-9]${k}[^a-z0-9]`).test(text)), false);
});
