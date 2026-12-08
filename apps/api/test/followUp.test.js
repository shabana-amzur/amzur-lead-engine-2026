const test = require('node:test');
const assert = require('node:assert');
const { hasFollowUp, applyFollowUp } = require('../src/lib/followUp');

test('follow-up is refused on a lead that is not verified', () => {
  const workflow = { status: 'new' };
  assert.ok(applyFollowUp(workflow, { emailSent: true }, 'Shabana').error);
  assert.strictEqual(workflow.emailSent, undefined);
});

test('hasFollowUp spots only follow-up fields', () => {
  assert.ok(hasFollowUp({ leadStatus: 'cold' }));
  assert.ok(hasFollowUp({ callScheduled: false }));
  assert.ok(!hasFollowUp({ verified: true }));
});

test('email sent records who and when, and is logged', () => {
  const workflow = { verified: true };
  const { entries } = applyFollowUp(workflow, { emailSent: true }, 'Shabana');
  assert.strictEqual(workflow.emailSent, true);
  assert.strictEqual(workflow.emailSentBy, 'Shabana');
  assert.ok(workflow.emailSentAt);
  assert.deepStrictEqual(entries, [['email_sent', 'Primary email sent (Shabana)']]);
  applyFollowUp(workflow, { emailSent: false }, 'Shabana');
  assert.strictEqual(workflow.emailSent, false);
  assert.strictEqual(workflow.emailSentBy, null);
});

test('picking a person ticks call scheduled; unticking clears the person', () => {
  const workflow = { verified: true };
  const first = applyFollowUp(workflow, { callWith: 'Bala Nemani' }, 'Shabana');
  assert.strictEqual(workflow.callScheduled, true);
  assert.strictEqual(workflow.callWith, 'Bala Nemani');
  assert.deepStrictEqual(first.entries, [['call_scheduled', 'Call scheduled with Bala Nemani (Shabana)']]);
  applyFollowUp(workflow, { callScheduled: false }, 'Shabana');
  assert.strictEqual(workflow.callScheduled, false);
  assert.strictEqual(workflow.callWith, null);
});

test('"Other" takes any typed name', () => {
  const workflow = { verified: true };
  applyFollowUp(workflow, { callScheduled: true, callWith: '  Priya M  ' }, 'Shabana');
  assert.strictEqual(workflow.callWith, 'Priya M');
});

test('lead status accepts cold, negative, positive, closure only', () => {
  const workflow = { verified: true };
  assert.deepStrictEqual(applyFollowUp(workflow, { leadStatus: 'Positive' }, 'Shabana').entries, [['lead_status', 'Lead status: Positive (Shabana)']]);
  assert.strictEqual(workflow.leadStatus, 'positive');
  assert.ok(applyFollowUp(workflow, { leadStatus: 'warm' }, 'Shabana').error);
  assert.strictEqual(workflow.leadStatus, 'positive');
  applyFollowUp(workflow, { leadStatus: '' }, 'Shabana');
  assert.strictEqual(workflow.leadStatus, null);
});

test('no change, no log entry', () => {
  const workflow = { verified: true, leadStatus: 'cold', emailSent: true };
  assert.deepStrictEqual(applyFollowUp(workflow, { leadStatus: 'cold', emailSent: true }, 'Shabana').entries, []);
});
