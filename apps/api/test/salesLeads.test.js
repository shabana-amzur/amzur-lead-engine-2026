const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSalesLead, nextStepsStatus, cleanSuggestions, isSalesLead, conversation, peopleOf, cleanPerson } = require('../src/lib/salesLeads');
const { needsCheck } = require('../src/lib/eligibilityAgent');
const { alertLeads } = require('../src/lib/alerts');

const USER = { email: 'seller@amzur.com', name: 'Sam Seller' };
const OPTS = { lobs: ['ERP', 'AI', 'Extended'], statuses: ['cold', 'positive'], now: new Date('2026-12-15T10:00:00Z') };
const FORM = {
  company: 'Acme Foods',
  website: 'acmefoods.com',
  personName: 'Jane Doe',
  personTitle: 'CFO',
  email: 'jane@acmefoods.com',
  metAt: 'Event / conference',
  metWhere: 'SuiteWorld',
  metOn: '2026-12-12',
  lob: 'ERP',
  leadStatus: 'positive',
  notes: 'They run QuickBooks and are outgrowing it; interested in NetSuite next year. Wants pricing.',
};

test('sales lead: built from the form', () => {
  const { data, error } = buildSalesLead(FORM, USER, OPTS);
  assert.equal(error, undefined);
  assert.equal(data.companyName, 'Acme Foods');
  assert.equal(data.website, 'https://acmefoods.com/');
  assert.equal(data.lob, 'ERP');
  assert.equal(data.signals.leadType, 'sales_meeting');
  assert.equal(data.signals.addedManually, true);
  assert.equal(peopleOf(data).length, 1);
  assert.equal(peopleOf(data)[0].name, 'Jane Doe');
  assert.equal(peopleOf(data)[0].title, 'CFO');
  assert.equal(data.signals.sales.metOn, '2026-12-12');
  assert.equal(data.signals.workflow.verified, true);
  assert.equal(data.signals.workflow.leadStatus, 'positive');
  assert.equal(isSalesLead(data), true);
  // The conversation is the first team note.
  assert.equal(conversation(data).length, 1);
  assert.match(conversation(data)[0].detail, /QuickBooks/);
});

test('sales lead: company and notes are required, bad email refused', () => {
  assert.match(buildSalesLead({ ...FORM, company: ' ' }, USER, OPTS).error, /company/);
  assert.match(buildSalesLead({ ...FORM, notes: 'hi' }, USER, OPTS).error, /conversation/);
  assert.match(buildSalesLead({ ...FORM, email: 'jane at acme' }, USER, OPTS).error, /email/);
});

test('sales lead: unknown service, status and future date are not saved', () => {
  const { data } = buildSalesLead({ ...FORM, lob: 'Shopify', leadStatus: 'hot', metOn: '2027-03-01', metAt: 'Party' }, USER, OPTS);
  assert.equal(data.lob, null);
  assert.equal(data.signals.workflow.leadStatus, undefined);
  assert.equal(data.signals.sales.metOn, '2026-12-15');
  assert.equal(data.signals.sales.metAt, 'Other');
});

test('next steps: none, asked, ready, outdated', () => {
  const { data } = buildSalesLead(FORM, USER, OPTS);
  const lead = { ...data };
  assert.equal(nextStepsStatus(lead), 'none');
  lead.signals = { ...lead.signals, nextSteps: { request: { at: '2026-12-15T11:00:00Z' } } };
  assert.equal(nextStepsStatus(lead), 'asked');
  lead.signals.nextSteps.suggestions = { at: '2026-12-15T12:00:00Z' };
  assert.equal(nextStepsStatus(lead), 'ready');
  lead.signals.activity = [...lead.signals.activity, { type: 'note', detail: 'Call went well', by: 'seller@amzur.com', at: '2026-12-16T09:00:00Z' }];
  assert.equal(nextStepsStatus(lead), 'outdated');
});

test('next steps: suggestions are checked before saving', () => {
  assert.match(cleanSuggestions({ summary: 'x', steps: [] }).error, /step/);
  const { suggestions } = cleanSuggestions({
    summary: 'Warm: wants pricing.',
    steps: [{ title: 'Send pricing', detail: 'A one-page NetSuite estimate', when: 'Today' }, { title: '' }],
    message: { channel: 'Fax', subject: 'Pricing', body: 'Hi Jane, ...' },
    questions: ['Who signs off?', ''],
    watchOuts: ['No timeline yet'],
  });
  assert.equal(suggestions.steps.length, 1);
  assert.equal(suggestions.message.channel, 'Email');
  assert.deepEqual(suggestions.questions, ['Who signs off?']);
  assert.equal(suggestions.by, 'Claude (in chat)');
});

test('sales leads: no eligibility check and no alert email', () => {
  const { data } = buildSalesLead(FORM, USER, OPTS);
  const lead = { id: 'x', discoveredAt: new Date(), leadScore: null, ...data };
  assert.equal(needsCheck(lead, { force: true }), false);
  assert.equal(alertLeads([lead]).length, 0);
});

test('sales lead: any number of people met, empty rows dropped', () => {
  const people = [
    { name: 'Jane Doe', title: 'CFO', email: 'jane@acme.com' },
    { name: '', title: '', email: '' },
    { name: 'Raj Patel', title: 'Controller', phone: '+1 512 555 0100', linkedinUrl: 'linkedin.com/in/rajp' },
    { name: 'Ana Ruiz', title: 'IT Manager' },
  ];
  const { data } = buildSalesLead({ ...FORM, people }, USER, OPTS);
  const met = peopleOf(data);
  assert.equal(met.length, 3);
  assert.equal(met[1].linkedinUrl, 'https://linkedin.com/in/rajp');
  assert.match(buildSalesLead({ ...FORM, people: [{ name: 'X', email: 'bad' }] }, USER, OPTS).error, /bad/);
  // Nobody named is fine: the company and conversation are what count.
  assert.equal(peopleOf(buildSalesLead({ ...FORM, people: [] }, USER, OPTS).data).length, 0);
});

test('sales lead: a person added later must have something filled in', () => {
  assert.equal(cleanPerson({ name: ' ' }).person, null);
  assert.equal(cleanPerson({ phone: '123' }).person.phone, '123');
  // Leads saved before the change kept one person.
  assert.equal(peopleOf({ signals: { sales: { person: { name: 'Old One' } } } })[0].name, 'Old One');
});
