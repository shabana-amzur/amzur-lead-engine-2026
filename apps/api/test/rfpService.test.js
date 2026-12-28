// An RFP's service from its title (src/lib/rfpService.js), from real RFP titles (2026-12-22).
const test = require('node:test');
const assert = require('node:assert/strict');
const { rfpServiceFromTitle, rfpIntentFor } = require('../src/lib/rfpService');

test('An ERP RFP found by the legacy search is ERP (City of De Pere)', () => {
  assert.equal(
    rfpServiceFromTitle('Request for Proposals for Software and Implementation Services for Enterprise Resource Planning (ERP) and Permitting and Licensing Software Systems Environments DE PERE - City of De Pere Bid & RFP - Due Feb 11, 2027 | Starbridge'),
    'ERP',
  );
  assert.equal(rfpServiceFromTitle('Cloud ERP System and Implementation Services in California — County of Mono — RFP'), 'ERP');
  assert.equal(rfpServiceFromTitle('Fund Accounting Financial Management Software RFP'), 'ERP');
});

test('An AI platform RFP is AI Services, not Cloud (Youngstown State, EDC, Ohio Medicaid)', () => {
  assert.equal(rfpServiceFromTitle('RFP #27-121626 – Institutional Intelligence and AI… | OH Bid'), 'AI');
  assert.equal(rfpServiceFromTitle('26-137 - EDC AI Services RFP - Export Development Canada Bid & RFP - Due Jan 22, 2027 | Starbridge'), 'AI');
  assert.equal(rfpServiceFromTitle('ODMR 2627-0017 Advanced Data Analytics Tool (ADAT) (SRC0000043710) RFP'), 'AI');
});

test('Managed IT, hosting and data centre RFPs are Cloud & Managed Services', () => {
  assert.equal(rfpServiceFromTitle('RFP # 26-006 - Managed IT Services Provider (MSP) | Due Jan 22, 2027 - MatchAwards'), 'Cloud');
  assert.equal(rfpServiceFromTitle('Data Center Modernization and Disaster Recovery - Bidscope'), 'Cloud');
  assert.equal(rfpServiceFromTitle('Application, Infrastructure, Hosting, Data Hosting and Cloud Computing Services (Due January 20, 2027)'), 'Cloud');
});

test('Replacements and modernizations are Legacy Modernization', () => {
  assert.equal(rfpServiceFromTitle('Juvenile Information Management System Replacement - Bidscope'), 'Legacy Modernization');
  assert.equal(rfpServiceFromTitle('Registration and Title System Modernization – Texas Department of Motor Vehicles, TX - Award Matcher'), 'Legacy Modernization');
  assert.equal(rfpServiceFromTitle('Electronic Document Management System (EDMS) Replacement | TechBids'), 'Legacy Modernization');
});

test('Software development RFPs are Application Development', () => {
  assert.equal(rfpServiceFromTitle('REQUEST FOR PROPOSALS (RFP) FOR SOFTWARE DEVELOPMENT SERVICES - Clean Power Alliance'), 'Application Development');
});

test('An application RFP is Application Development, not Cloud (Shawnee County EMR, 2026-12-28)', () => {
  assert.equal(rfpServiceFromTitle('Electronic Medical Record Application RFP - Shawnee County Bid & RFP - Due Jan 29, 2027 | Starbridge'), 'Application Development');
  assert.equal(rfpServiceFromTitle('Electronic Health Records System RFP'), 'Application Development');
  assert.equal(rfpServiceFromTitle('Patient Portal RFP - County Health Department'), 'Application Development');
  // Hosting still wins when the title names it; a grant call is no application.
  assert.equal(rfpServiceFromTitle('Application, Infrastructure, Hosting, Data Hosting and Cloud Computing Services (Due January 20, 2027)'), 'Cloud');
  assert.equal(rfpServiceFromTitle('Request for Applications - Community Grants'), null);
});

test('A title that names no service leaves the search’s service in place', () => {
  assert.equal(rfpServiceFromTitle('Recreation Management Software - Bidscope'), null);
  assert.equal(rfpServiceFromTitle('Permitting, Licensing, and Inspections Software - Bidscope'), null);
  assert.equal(rfpServiceFromTitle('Other / General Public Bid - Nez Perce Tribe (SR243786), bids…'), null);
  assert.equal(rfpServiceFromTitle(''), null);
  assert.equal(rfpServiceFromTitle('Water Information Management System… | CA Bid'), null);
});

test('Words inside other words are not services', () => {
  assert.equal(rfpServiceFromTitle('Shanghai Port Authority Bid'), null);
  assert.equal(rfpServiceFromTitle('Hawaii County Bid'), null);
});

test('The intent follows the service, keeping the search’s source', () => {
  assert.equal(rfpIntentFor('Open RFP for legacy modernization (Exa)', 'ERP'), 'Open RFP for ERP (Exa)');
  assert.equal(rfpIntentFor('Open RFP for cloud / managed services (Exa)', 'AI'), 'Open RFP for AI / data / automation (Exa)');
  assert.equal(rfpIntentFor('Open RFP for legacy modernization', 'Cloud'), 'Open RFP for cloud / managed services');
  assert.equal(rfpIntentFor('Open RFP / tender for modernization', 'ERP'), 'Open RFP / tender for ERP');
  assert.equal(rfpIntentFor('Open technology tender / RFP in Europe', 'ERP'), 'Open technology tender / RFP in Europe');
});
