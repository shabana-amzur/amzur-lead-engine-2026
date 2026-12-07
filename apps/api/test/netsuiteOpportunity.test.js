const test = require('node:test');
const assert = require('node:assert/strict');
const { netsuiteOpportunity, migratingFrom, categoryOfText } = require('../src/lib/netsuiteOpportunity');
const { statusByRules, netsuiteSkills, mergeSkills } = require('../src/lib/netsuiteHiring');

// NetSuite opportunity spec (user, 2026-12-07), items 1-4.
const hire = (netsuiteHiring, extra = {}) => ({ lob: 'ERP', intentSignal: 'Hiring NetSuite Developer', signals: { sourceTitle: 'NetSuite Developer', netsuiteHiring, ...extra } });

test('a single NetSuite hire is Hiring, never a confirmed implementation', () => {
  const dev = netsuiteOpportunity(hire({ status: 'existing', roleType: 'Development', netsuiteRoles: 1 }));
  assert.deepEqual([dev.category, dev.status], ['Customisation', 'Hiring']);
  const lead = netsuiteOpportunity(hire({ status: 'existing', roleType: 'Implementation', netsuiteRoles: 1 }));
  assert.deepEqual([lead.category, lead.status], ['Implementation', 'Hiring']);
  assert.match(lead.reason, /no project is stated/);
  assert.equal(netsuiteOpportunity(hire({ status: 'existing', roleType: 'Administration / support', netsuiteRoles: 1 })).category, 'Support');
  assert.equal(netsuiteOpportunity(hire({ status: 'unclear', roleType: 'Integration', netsuiteRoles: 1 })).category, 'Integration');
});

test('several NetSuite roles are team expansion; a stated project is Active', () => {
  assert.deepEqual(Object.values(netsuiteOpportunity(hire({ status: 'existing', roleType: 'Development', netsuiteRoles: 13 }))).slice(0, 2), ['Team expansion', 'Hiring']);
  const adopting = netsuiteOpportunity(hire({ status: 'adopting', roleType: 'Implementation', netsuiteRoles: 1, evidence: 'The client is implementing NetSuite ERP (Phase 1).' }));
  assert.deepEqual([adopting.category, adopting.status], ['Implementation', 'Active']);
  const moving = netsuiteOpportunity(hire({ status: 'adopting', roleType: 'ERP management', netsuiteRoles: 1, evidence: 'We are migrating from SAP ECC to NetSuite next year.' }));
  assert.deepEqual([moving.category, moving.status], ['Migration', 'Active']);
});

test('requests: LinkedIn asks, enquiries and RFPs are Active; new CFOs are Unconfirmed', () => {
  const post = netsuiteOpportunity({ lob: 'ERP', signals: { leadType: 'linkedin_post', searchContext: 'We have outgrown QuickBooks. Can anyone recommend a NetSuite implementation partner?' } });
  assert.deepEqual([post.category, post.status], ['Migration', 'Active']);
  const rfp = netsuiteOpportunity({ lob: 'ERP', intentSignal: 'Open RFP for ERP / NetSuite', signals: { rfp: {}, sourceTitle: 'ERP Software & Implementation - Request for Proposals' } });
  assert.deepEqual([rfp.category, rfp.status], ['Implementation', 'Active']);
  const cfo = netsuiteOpportunity({ lob: 'ERP', signals: { leadType: 'trigger_event', sourceTitle: 'BitGo Appoints Lee Hansen as Chief Financial Officer' } });
  assert.deepEqual([cfo.category, cfo.status], [null, 'Unconfirmed']);
  const news = netsuiteOpportunity({ lob: 'ERP', signals: { dataSource: 'Google News', sourceTitle: 'Acme to move from Microsoft Dynamics NAV to NetSuite' } });
  assert.deepEqual([news.category, news.status], ['Migration', 'Announced']);
  assert.match(news.reason, /Dynamics NAV to NetSuite/);
  assert.equal(netsuiteOpportunity({ lob: 'Cloud', signals: {} }), null);
});

test('categories from the need as written', () => {
  assert.equal(categoryOfText('Need a Celigo integration between NetSuite and Shopify'), 'Integration');
  assert.equal(categoryOfText('Looking for a SuiteScript developer to customize our approval workflow'), 'Customisation');
  assert.equal(categoryOfText('Looking for a NetSuite support partner'), 'Support');
  assert.equal(categoryOfText('Something about NetSuite'), null);
});

test('migrations to NetSuite from SAP, Oracle and Dynamics are recognised (item 3)', () => {
  assert.equal(migratingFrom('moving from SAP to NetSuite'), 'SAP');
  assert.equal(migratingFrom('our Oracle EBS to NetSuite migration'), 'Oracle EBS');
  assert.equal(migratingFrom('Dynamics 365 Business Central to NetSuite'), 'Dynamics 365 Business Central');
  assert.equal(migratingFrom('migrating from JD Edwards next year, onto NetSuite'), 'JD Edwards');
  assert.equal(statusByRules('Lead our Microsoft Dynamics NAV to NetSuite migration.').status, 'adopting');
  assert.equal(statusByRules('Help us move from Oracle EBS to NetSuite.').status, 'adopting');
  // The quote starts at the start of the text when there's no earlier sentence.
  assert.equal(statusByRules('We are migrating from SAP ECC to NetSuite next year.').evidence, 'We are migrating from SAP ECC to NetSuite next year.');
});

test('NetSuite and integration skills are read from the posting (item 4)', () => {
  assert.deepEqual(netsuiteSkills('SuiteScript 2.1, SuiteTalk REST and SOAP web services, Celigo, Boomi and MuleSoft, SuiteFlow, SuiteBuilder'), [
    'SuiteScript 2.x', 'SuiteTalk', 'SuiteFlow', 'SuiteBuilder', 'NetSuite REST / SOAP APIs', 'Celigo', 'Boomi', 'MuleSoft',
  ]);
  assert.deepEqual(netsuiteSkills('Python and Kubernetes'), []);
  // The AI's list first; rule-found skills it didn't name are added.
  assert.deepEqual(mergeSkills(['SuiteScript 2.0/2.1', 'SuiteFlow'], ['SuiteScript 2.x', 'SuiteFlow', 'Celigo']), ['SuiteScript 2.0/2.1', 'SuiteFlow', 'Celigo']);
  assert.deepEqual(mergeSkills(['SuiteScript', 'SDF'], ['SuiteCloud / SDF', 'Boomi']), ['SuiteScript', 'SDF', 'Boomi']);
});
