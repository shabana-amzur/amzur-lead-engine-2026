// Trigger events: new leaders and acquisitions in headlines, and SEC filings.
// Headlines are real ones from Google News (2026-12-02).
const test = require('node:test');
const assert = require('node:assert/strict');
const { appointmentFromHeadline: appointment, acquisitionFromHeadline: acquisition, filingStage } = require('../src/lib/triggerEvents');
const { tidyCompanyName, filerName, isCurrentProject, isItServicesSic } = require('../src/lib/secFilings');
const { scoreLead } = require('../src/lib/leadScore');

test('new technology and finance leaders are read from headlines', () => {
  assert.deepEqual(appointment('Intellicheck Appoints Jim Ducharme Chief Technology Officer'), { company: 'Intellicheck', role: 'CTO', lob: 'Application Development', ambiguous: false });
  assert.equal(appointment('Publift Appoints Ad Tech Engineering Veteran Martin Hill as Chief Technology Officer').company, 'Publift');
  assert.equal(appointment('PGA Tour appoints Alex Berkett as Chief Financial Officer').lob, 'ERP');
  assert.equal(appointment('Versiti appoints new chief financial officer').role, 'CFO');
  assert.equal(appointment('Business People: HomeServices of America appoints seasoned CTO').company, 'HomeServices of America');
  assert.equal(appointment('Jane Doe Joins Acme Logistics as Chief Information Officer').company, 'Acme Logistics');
  assert.equal(appointment('Johnson Controls International (JCI) Names New Chief Legal Officer And CIO').company, 'Johnson Controls International');
});

test('board seats, interim cover, investment CIOs and round-ups are not new leaders', () => {
  assert.equal(appointment('Z Squared Inc. Appoints Chief Technology Officer Jeffery Harris to Board of Directors'), null);
  assert.equal(appointment('TransUnion Appoints David Gilbert as Interim Chief Financial Officer'), null);
  assert.equal(appointment('Australia’s Future Fund Names CIO as New CEO'), null);
  assert.equal(appointment('Korea Investment Corp. names new CIO, COO'), null);
  assert.equal(appointment('People moves: McKnight Foundation names first CIO, CVC appoints CTO'), null);
  assert.equal(appointment('New US CIO appointments, November 2026'), null);
  assert.equal(appointment('Charleston, S.C., Names a New Chief Information Officer'), null);
  // A bare "CIO" is flagged so the scan can drop it at investment firms.
  assert.equal(appointment('Superior Grocers names new CIO').ambiguous, true);
});

test('completed acquisitions: the buyer, or the bought company when an investor buys', () => {
  assert.deepEqual(acquisition('Martignetti Companies Completes Acquisition of Girardi Distributors'), {
    company: 'Martignetti Companies',
    acquirer: 'Martignetti Companies',
    acquired: 'Girardi Distributors',
    role: 'acquirer',
  });
  assert.equal(acquisition('Saab completes acquisition of maritime autonomy developer Mythos AI').acquired, 'Mythos AI');
  assert.equal(acquisition('Saab completes acquisition of Mythos AI in the U.S.').acquired, 'Mythos AI');
  const carveOut = acquisition('Platinum Equity Completes Acquisition of EDP');
  assert.equal(carveOut.company, 'EDP');
  assert.equal(carveOut.role, 'carve-out');
  assert.equal(acquisition('Acme to acquire Beta for $2bn'), null);
  assert.equal(acquisition('Acme agrees to buy Beta'), null);
});

test('SEC filers: names, current projects, IT services firms', () => {
  assert.equal(filerName('ORION ENERGY SYSTEMS, INC.  (OESX)  (CIK 0001409375)'), 'ORION ENERGY SYSTEMS, INC.');
  assert.equal(tidyCompanyName('ORION ENERGY SYSTEMS, INC.'), 'Orion Energy Systems');
  assert.equal(tidyCompanyName('LeMaitre Vascular, Inc.'), 'LeMaitre Vascular');
  assert.equal(isCurrentProject('We are currently implementing a new ERP system, which will involve substantial cost and potential disruption to our normal operations.'), true);
  assert.equal(isCurrentProject('In fiscal 2025 we completed the implementation of a new ERP system.'), false);
  assert.equal(isCurrentProject('We completed the first phase and continue implementing a new ERP system across our remaining sites.'), true);
  assert.equal(isCurrentProject(null), false);
  assert.equal(isItServicesSic('7372'), true);
  assert.equal(isItServicesSic('3640'), false);
});

test('trigger leads are scored on their event', () => {
  const base = { industry: 'Manufacturing', lob: 'ERP', intentSignal: '' };
  const intentOf = (trigger) => scoreLead({ ...base, signals: { leadType: 'trigger_event', trigger } }, { status: 'match' }).breakdown[0];
  // SEC filings: by stage (a filing proves the project, not that a vendor is still needed).
  assert.equal(intentOf({ type: 'sec_filing', form: '10-Q', sentence: 'the Company is in the process of formalizing a remediation plan that also includes implementing a new ERP system' }).points, 20);
  assert.equal(intentOf({ type: 'sec_filing', form: '8-K', sentence: 'we are currently implementing a new ERP system' }).points, 10);
  assert.equal(intentOf({ type: 'sec_filing', form: '8-K' }).points, 10); // stage unknown: cautious
  assert.equal(intentOf({ type: 'leadership', role: 'CFO' }).points, 15);
  assert.equal(intentOf({ type: 'acquisition', role: 'acquirer' }).points, 15);
});

test('trigger leads keep their intent score even if an old vendor flag is on them', () => {
  const lead = { industry: 'Energy', lob: 'ERP', intentSignal: 'SEC 10-Q filing', signals: { leadType: 'trigger_event', vendorStatus: 'review', trigger: { type: 'sec_filing', form: '10-Q', stage: 'planning' } } };
  assert.equal(scoreLead(lead, { status: 'match' }).breakdown[0].points, 20);
});

test('a company filing with the SEC counts as established (ICP maturity)', () => {
  const { checkIcp } = require('../src/lib/icp');
  // SUNation Energy (live, 2026-12-02): exact revenue from its filings, no founding year.
  const icp = checkIcp({
    companyName: 'SUNation Energy',
    industry: 'Energy',
    lob: 'ERP',
    revenue: 72e6,
    signals: { leadType: 'trigger_event', trigger: { type: 'sec_filing' }, company: { revenue: 72e6 }, geography: 'USA', sourceTitle: 'implementing a new ERP system' },
  });
  assert.equal(icp.checks.maturity.status, 'match');
  assert.equal(icp.status, 'match');
});

test('SEC filing stage: planning vs underway (real sentences, 2026-12-02)', () => {
  // SUNation Energy: still forming the plan.
  assert.equal(filingStage('Remediation Plan To address the material weaknesses in our internal control over financial reporting, the Company is in the process of formalizing a remediation plan that will address our limited resources and also includes implementing a new Enterprise Resource Planning (ERP) system'), 'planning');
  // Pioneer Power: being carried out (as saved on live, with its section heading first).
  assert.equal(filingStage('Management’s Plan to Remediate the Material Weaknesses The Company is executing a comprehensive remediation plan centered on implementing a new enterprise resource planning ( ERP ) system designed to enhance automation, improve process consistency and strengthen the reliability of financial reporting.'), 'underway');
  assert.equal(filingStage('The Company is executing a comprehensive remediation plan centered on implementing a new enterprise resource planning (ERP) system designed to enhance automation'), 'underway');
  // Orion Energy: being carried out.
  assert.equal(filingStage('We are currently implementing a new ERP system, which will involve substantial cost and potential disruption to our normal operations.'), 'underway');
  assert.equal(filingStage('We plan to implement a new ERP system in fiscal 2027.'), 'planning');
  assert.equal(filingStage('We are evaluating the replacement of our legacy systems.'), 'planning');
  assert.equal(filingStage(''), 'underway');
});
