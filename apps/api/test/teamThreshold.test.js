// Extended Team job leads in the USA with fewer than 3 distinct IT roles become
// IT Staffing leads (user, 2026-12-08: Sureify, Halcyon, CAIS).
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffingInstead } = require('../src/lib/teamThreshold');

const lead = (lob, signals) => ({ lob, companyName: 'Halcyon', intentSignal: 'Hiring 2 IT roles', signals: { geography: 'USA', ...signals } });
const roles = [{ title: 'Senior Backend Cloud Engineer', location: 'Austin, TX' }, { title: 'Senior Agent Test Automation Engineer', location: 'Remote, US' }];
const own = (l, title = 'Senior Backend Cloud Engineer') => ({ ...l, signals: { ...l.signals, sourceTitle: `Job Application for ${title} at Halcyon` } });

// IT Staffing is contract roles only (2026-12-09): only a contract posting switches.
// Since the same day only contract Salesforce / ServiceNow roles are IT Staffing.
const contract = (l) => ({ ...l, signals: { ...l.signals, requirement: { facts: [{ label: 'Type', value: 'Contract' }], summary: 'Salesforce Service Cloud team; Salesforce certification preferred.' } } });

test('a US Extended Team job lead with 2 IT roles becomes IT Staffing when the role is on contract', () => {
  assert.equal(staffingInstead(contract(own(lead('Extended'))), 2, roles), true);
  assert.equal(staffingInstead(contract(own(lead('Extended'), 'Senior Agent Test Automation Engineer')), 2, roles), true);
  // A full-time role stays Extended Team, and so does a contract role on another platform.
  assert.equal(staffingInstead(own(lead('Extended')), 2, roles), false);
  const javaContract = own(lead('Extended'));
  javaContract.signals.requirement = { facts: [{ label: 'Type', value: 'Contract' }], summary: 'Java and AWS.' };
  assert.equal(staffingInstead(javaContract, 2, roles), false);
  // No posting title saved: nothing to staff.
  assert.equal(staffingInstead(lead('Extended'), 2, roles), false);
});

test('3 or more roles, other regions, other services, funded and hand-added leads stay as they are', () => {
  assert.equal(staffingInstead(contract(own(lead('Extended'))), 3, roles), false);
  // Proconex: its own job, a hardware Systems Engineer, isn't a counted IT role.
  assert.equal(staffingInstead(own(lead('Extended'), 'Sr. Systems Engineer II'), 1, [{ title: 'Software Engineer' }]), false);
  assert.equal(staffingInstead(lead('Extended', { geography: 'Europe' }), 2), false);
  assert.equal(staffingInstead(lead('Extended', { geography: 'Unknown' }), 2), false);
  assert.equal(staffingInstead(lead('Staffing'), 1), false);
  assert.equal(staffingInstead(lead('Offshore'), 2), false);
  assert.equal(staffingInstead(lead('Extended', { leadType: 'funded_hiring' }), 2), false);
  assert.equal(staffingInstead(lead('Extended', { addedManually: true }), 2), false);
  assert.equal(staffingInstead(lead('Extended'), undefined), false);
});
