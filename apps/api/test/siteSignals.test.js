// Signals taken from amzur.com's service pages (sitemap, 2026-12-03): Texas
// public bodies (Amzur's Texas DIR contracts) and the keywords each page adds.
const test = require('node:test');
const assert = require('node:assert/strict');
const { publicSectorReason, leadPublicSectorReason } = require('../src/lib/publicSector');
const { checkIcp } = require('../src/lib/icp');
const { isTexasDirBuyer } = require('../src/lib/texasDir');
const { websiteServiceOf } = require('../src/lib/websiteServices');
const { matchLob } = require('../src/lib/lineOfBusiness');
const { scoreLead, jobOutsideHelp } = require('../src/lib/leadScore');

const service = (lob, headline) => (websiteServiceOf({ lob, signals: { requirement: { headline } } }) || {}).name || null;

test('Texas public bodies are kept: they buy through the DIR contracts', () => {
  for (const name of ['Texas Department of Transportation', 'City of Austin', 'Harris County', 'Dallas ISD', 'University of Texas at Dallas', 'City of Round Rock']) {
    assert.equal(publicSectorReason({ name }), null, name);
  }
  // Located in Texas by the lead's location.
  assert.equal(publicSectorReason({ name: 'Metro Transit Authority', location: 'Houston, TX' }), null);
  assert.equal(leadPublicSectorReason({ companyName: 'Metro Transit Authority', signals: { location: 'Houston, TX' } }), null);
});

test('Other public bodies, federal bodies in Texas and Texas churches stay out', () => {
  assert.ok(publicSectorReason({ name: 'City of Springfield' }));
  assert.ok(publicSectorReason({ name: 'Ohio Department of Health' }));
  assert.ok(publicSectorReason({ name: 'US Army Corps of Engineers Fort Worth District' }));
  assert.ok(publicSectorReason({ name: 'Veterans Affairs North Texas' }));
  assert.ok(publicSectorReason({ name: 'Austin Peay State University' }));
  assert.ok(publicSectorReason({ name: 'First Baptist Church Houston' }));
  // Lower-case "tx" is not the state code.
  assert.equal(isTexasDirBuyer({ name: 'Ministry of Finance', title: 'tx reform' }), false);
});

test('A Texas state agency is not a federal body: it matches the ICP size as a DIR buyer', () => {
  const icp = checkIcp({ companyName: 'Texas Department of Transportation', industry: 'Public Sector', lob: 'Application Development', signals: {} });
  assert.equal(icp.checks.size.status, 'match');
  assert.match(icp.checks.size.reason, /DIR-CPO-6247/);
  assert.equal(icp.status, 'match');
  const score = scoreLead({ companyName: 'Texas Department of Transportation', lob: 'Application Development', signals: {} }, icp);
  assert.ok(score.breakdown.some((b) => b.label === 'Matches the ICP' && b.points === 25));
});

test('NetSuite / ERP page signals', () => {
  assert.equal(service('ERP', 'Our AR team uploads every invoice to the Coupa supplier portal by hand'), 'InvoiceSyncPortal');
  assert.equal(service('ERP', 'Moving off Sage 100 to NetSuite next year'), 'NetSuite Data Migration');
  assert.equal(service('ERP', 'NetSuite is live but month-end close still takes 12 days'), 'F&A Process Optimization');
  assert.equal(service('ERP', 'Need a partner to take over our NetSuite support, our admin left'), 'NetSuite Support Services');
  assert.equal(service('ERP', 'Looking for an ERP health check of our current setup'), 'ERP Advisory & Consulting');
  // A customer portal alone is not invoice routing.
  assert.equal(service('ERP', 'Need a NetSuite partner to build a customer portal'), 'NetSuite Consulting');
  assert.equal(matchLob('We are on Sage 300 and our month-end close is painful'), 'ERP');
});

test('Software, cloud, testing and AI page signals', () => {
  assert.equal(matchLob('Our PowerBuilder app is end-of-life'), 'Legacy Modernization');
  assert.equal(service('Legacy Modernization', 'Migrating a .NET Framework client-server system'), 'Legacy Application Modernization');
  assert.equal(service('Application Development', 'I built our app with Lovable, need devs to take this prototype to production'), 'MVP Development');
  assert.equal(service('Application Development', 'Enterprise buyers send us security questionnaires; our SaaS must be enterprise-ready'), 'Digital Product Engineering');
  assert.equal(service('Cloud', 'Our AWS bill doubled, need FinOps help and rightsizing'), 'AWS Services');
  assert.equal(service('Cloud', 'Need load testing before peak season and a WCAG accessibility audit'), 'Managed Testing Services');
  assert.equal(service('Cloud', 'Looking for an application maintenance and support partner'), 'Managed Application Services');
  assert.equal(service('Cloud', 'Need a disaster recovery plan'), 'Managed Infrastructure Services');
  assert.equal(service('AI', 'Defect detection on our production line with cameras'), 'Computer Vision');
  assert.equal(service('AI', 'Need fraud detection models for claims'), 'Machine Learning & Deep Learning');
  assert.equal(matchLob('Looking for help with technician dispatch scheduling using AI'), 'AI');
});

test('Job posts: legacy rewrites and vendor management are signs of outside help', () => {
  const job = (headline) => jobOutsideHelp({}, { requirement: { headline } });
  assert.equal(job('Senior Developer: AS/400 migration'), 'modernization or migration project');
  assert.equal(job('IT Manager: manage offshore vendors and delivery'), 'works with outside partners');
  assert.equal(job('Controller: Sage to NetSuite'), 'system rollout or migration');
});

test('Texas search: public bodies named in headlines, placed in Texas by county', () => {
  const { publicBodyFromHeadline, isTexasCountyName } = require('../src/lib/texasDir');
  assert.equal(publicBodyFromHeadline('Hays County faces property tax statement delays following new software implementation'), 'Hays County');
  assert.equal(publicBodyFromHeadline('Bexar County’s voter registration software switch hits another snag'), 'Bexar County');
  assert.equal(publicBodyFromHeadline('City of Round Rock seeks ERP vendor'), 'City of Round Rock');
  assert.equal(publicBodyFromHeadline('Texas County Works to Secure Software Ahead of May Election'), null);
  assert.ok(isTexasCountyName('Tom Green County'));
  assert.equal(isTexasCountyName('Cumberland County'), false);
  // Placed in Texas, a county is kept as a DIR buyer.
  assert.equal(publicSectorReason({ name: 'Hays County', location: 'Texas' }), null);
  assert.ok(publicSectorReason({ name: 'Hays County' }));
});

test('News about a system already in place is not a buying signal, unless it asks for help', () => {
  const { ruleVendorIntent } = require('../src/lib/vendorIntent');
  const decide = (title) => ruleVendorIntent({ title }).decision;
  assert.equal(decide('Hays County faces property tax statement delays following new software implementation'), 'exclude');
  assert.equal(decide('Bexar County’s voter registration software switch hits another snag'), 'exclude');
  assert.equal(decide('Tom Green County Commissioners approve new software for peace justices'), 'exclude');
  // Still buying signals.
  assert.notEqual(decide('Hays County seeks consultant to fix property tax software after rollout'), 'exclude');
  assert.notEqual(decide('After failed software rollout, Dallas County plans to replace its jail system'), 'exclude');
  assert.equal(decide('City of Round Rock issues RFP for ERP replacement'), 'include');
});
