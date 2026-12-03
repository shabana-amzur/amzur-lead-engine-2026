// Defence and military buyers are not leads (lib/defense.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { defenseReason, leadDefenseReason } = require('../src/lib/defense');

test('Space Systems Command, as saved, is defence', () => {
  const lead = {
    companyName: 'Space Systems Command',
    signals: {
      sourceTitle: 'Space Systems Command eyes mid-2028 for GPS sustainment upgrade contract',
      company: { website: 'https://www.ssc.spaceforce.mil', linkedinIndustry: 'Defense and Space Manufacturing' },
      requirement: { facts: [{ label: 'Published by', value: 'DefenseScoop' }] },
    },
  };
  assert.ok(leadDefenseReason(lead));
});

test('each signal on its own', () => {
  assert.ok(defenseReason({ name: 'Army Contracting Command' }));
  assert.ok(defenseReason({ name: 'Naval Sea Systems Command' }));
  assert.ok(defenseReason({ name: 'Acme', website: 'https://www.af.mil/about' }));
  assert.ok(defenseReason({ name: 'Acme', linkedinIndustry: 'Defense and Space Manufacturing' }));
  assert.ok(defenseReason({ name: 'Acme', linkedinIndustry: 'Armed Forces' }));
  assert.ok(defenseReason({ name: 'Acme', aiIndustry: 'Other industry: Defense contractor' }));
  assert.ok(defenseReason({ name: 'Acme', description: 'We deliver mission systems to warfighters.' }));
  assert.ok(defenseReason({ name: 'Acme', title: 'Pentagon seeks proposals for logistics software' }));
  assert.ok(defenseReason({ name: 'Acme', title: 'Army awards cloud migration contract' }));
  assert.ok(defenseReason({ name: 'Acme', title: 'New missile tracking system planned' }));
  assert.ok(defenseReason({ name: 'Acme', title: 'Acme plans ERP upgrade', publisher: 'Breaking Defense' }));
});

test('not defence', () => {
  assert.equal(defenseReason({ name: 'Old Navy', title: 'Old Navy expands stores' }), null);
  assert.equal(defenseReason({ name: 'Navy Federal Credit Union' }), null);
  assert.equal(defenseReason({ name: 'Acme Foods', title: 'Acme deploys an army of AI agents' }), null);
  assert.equal(defenseReason({ name: 'Acme', title: 'Acme strengthens its cyber defense' }), null);
  assert.equal(defenseReason({ name: 'Acme', description: 'Precision parts for medical, aerospace and industrial markets.' }), null);
  assert.equal(defenseReason({ name: 'Acme', aiIndustry: 'Other industry: Food manufacturing' }), null);
  assert.equal(defenseReason({ name: 'Acme', website: 'https://www.military-surplus-shop.com' }), null);
});

test('website enquiries and hand-added posts are kept', () => {
  assert.equal(defenseReason({ name: 'Army Contracting Command', leadType: 'inbound_form' }), null);
  assert.equal(defenseReason({ name: 'Army Contracting Command', addedManually: true }), null);
});
