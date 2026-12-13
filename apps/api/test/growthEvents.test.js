const test = require('node:test');
const assert = require('node:assert/strict');
const { growthFromHeadline, growthFromPost, companyFromPost } = require('../src/lib/growthEvents');
const { fundingFromHeadline } = require('../src/lib/fundedCompanies');
const { scoreLead } = require('../src/lib/leadScore');

const kind = (title) => (growthFromHeadline(title) || {}).kind || null;
const company = (title) => (growthFromHeadline(title) || {}).company || null;

test('growth headlines: the company and the kind of growth', () => {
  assert.equal(kind('Acme expands engineering team in Austin'), 'team_expansion');
  assert.equal(company('CD Projekt RED to Grow Development Team by Over 20 Percent by 2027 End'), 'CD Projekt RED');
  assert.equal(company('Fintech startup Ramp plans to hire 200 engineers'), 'Ramp');
  assert.equal(kind('Fintech startup Ramp plans to hire 200 engineers'), 'hiring_plan');
  assert.equal(kind('Datadog opens new engineering hub in Lisbon'), 'tech_hub');
  assert.equal(company('UK insurtech Zego expands into the US market'), 'Zego');
  assert.equal(kind('UK insurtech Zego expands into the US market'), 'market_expansion');
  assert.equal(kind('Acme Health launches digital transformation program'), 'digital_transformation');
  assert.equal(kind('Healthtech startup Nomi Health launches new AI-powered platform for employers'), 'product_launch');
  assert.equal(kind('Acme Logistics adopts generative AI across its operations'), 'tech_adoption');
});

test('not growth: cuts, closures and articles that name no company', () => {
  assert.equal(growthFromHeadline('Acme lays off 200 engineers'), null);
  assert.equal(growthFromHeadline('Acme closes engineering hub in Berlin'), null);
  assert.equal(growthFromHeadline('Why companies expand engineering teams'), null);
  assert.equal(growthFromHeadline('How to launch a new platform'), null);
});

test('funding headlines still parse after sharing the name reader', () => {
  assert.deepEqual(fundingFromHeadline('Quantum software startup Q-CTRL raises $50M Series B'), { company: 'Q-CTRL', round: 'Series B', amount: '$50M' });
});

test('a growth opportunity scores its news on top of the hiring pattern', () => {
  const lead = (extra) => ({
    lob: 'Extended',
    intentSignal: 'Expanding its engineering / technology team · hiring 5 IT roles',
    signals: { leadType: 'growth_hiring', geography: 'USA', growth: { label: 'Expanding its engineering / technology team' }, openItRoles: { itRoles: 5 }, ...extra },
  });
  const intent = scoreLead(lead()).breakdown[0];
  assert.equal(intent.points, 23); // 5-9 roles 20 + news 3
  assert.match(intent.label, /Expanding its engineering/);
});

test('LinkedIn company updates: first-person growth posts', () => {
  // Real posts found on 2026-12-13.
  assert.equal(growthFromPost("We're growing our Engineering team at Weiler! We're looking for talented individuals to join us in the following roles").kind, 'team_expansion');
  assert.equal(growthFromPost("Build technology that goes to space. We're growing our engineering team and looking for talented engineers").kind, 'team_expansion');
  assert.equal(companyFromPost("We're expanding our engineering team at Lemma. Come build with us!"), 'Lemma');
  assert.equal(growthFromPost("We're hiring 4 backend engineers to build our payments platform").kind, 'hiring_plan');
  assert.equal(growthFromPost('Happy holidays from all of us!'), null);
  assert.equal(growthFromPost('Today we are announcing layoffs across our engineering team.'), null);
});

const { softwareCompanyReason } = require('../src/lib/techCompany');
const co = (company, extra = {}) => ({ signals: { company, ...extra } });

test('software / SaaS companies are recognised for the Extended Team rule', () => {
  assert.ok(softwareCompanyReason(co({ description: 'Benchling is the AI platform for biotech R&D.' })));
  assert.ok(softwareCompanyReason(co({ linkedinIndustry: 'Software Development' })));
  assert.ok(softwareCompanyReason(co({ aiIndustry: 'Software / internet product company: Digital identity verification' })));
  assert.ok(softwareCompanyReason(co({}, { eligibility: { buyerKind: 'software_company' } })));
  assert.ok(softwareCompanyReason(co({ linkedinIndustry: 'Insurance' }, { apollo: { company: { industry: 'computer software' } } })));
  // Not software: an insurer, a manufacturer, an energy company.
  assert.equal(softwareCompanyReason(co({ linkedinIndustry: 'Insurance', aiIndustry: 'Other industry: Insurance' })), null);
  assert.equal(softwareCompanyReason(co({ linkedinIndustry: 'Machinery Manufacturing', description: 'A leading supplier of power and energy technology solutions.' })), null);
  assert.equal(softwareCompanyReason(co({ linkedinIndustry: 'utilities', aiIndustry: 'Other industry: clean energy technology' })), null);
});
