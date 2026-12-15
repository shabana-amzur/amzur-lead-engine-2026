// "Get next steps with Claude": the prompt to copy and the pasted answer.
const test = require('node:test');
const assert = require('node:assert');
const { promptFor, parsePastedAnswer } = require('../src/lib/nextStepsPrompt');

const lead = {
  id: 'x',
  companyName: 'Acme Foods',
  website: 'acme.com',
  hq: 'Dallas, TX',
  lob: 'NetSuite',
  signals: {
    sales: { metAt: 'Meeting', metOn: '2026-12-10', addedBy: 'Ravi', people: [{ name: 'Jane Doe', title: 'CFO', email: 'jane@acme.com', phone: '555-0100' }] },
    activity: [{ type: 'note', detail: 'They run QuickBooks and want NetSuite by Q2.', by: 'ravi@x.com', name: 'Ravi', at: '2026-12-10T10:00:00Z' }],
  },
};

const good = { summary: 'Warm NetSuite lead.', steps: [{ title: 'Send case study', detail: 'Food company case study', when: 'Today' }], message: { channel: 'Email', subject: 'Hi', body: 'Hello Jane' }, questions: ['Budget?'], watchOuts: [] };

test('the prompt holds the facts, the notes and the answer format', () => {
  const prompt = promptFor(lead, new Date('2026-12-15T00:00:00Z'));
  assert.match(prompt, /Acme Foods/);
  assert.match(prompt, /Jane Doe/);
  assert.match(prompt, /QuickBooks/);
  assert.match(prompt, /Today is 2026-12-15/);
  assert.match(prompt, /Answer with ONLY the JSON object/);
  assert.doesNotMatch(prompt, /jane@acme\.com|555-0100/);
});

test('a pasted answer is read with or without fences and text around it', () => {
  for (const text of [JSON.stringify(good), '```json\n' + JSON.stringify(good, null, 2) + '\n```', 'Here it is:\n' + JSON.stringify(good) + '\nGood luck!']) {
    const out = parsePastedAnswer(text);
    assert.ok(out.suggestions, text);
    assert.equal(out.suggestions.steps.length, 1);
    assert.equal(out.suggestions.message.body, 'Hello Jane');
  }
});

test('empty, cut-off or incomplete answers give a clear error', () => {
  assert.match(parsePastedAnswer('').error, /Paste/);
  assert.match(parsePastedAnswer('no json here').error, /no \{/);
  assert.match(parsePastedAnswer('{"summary": "x", "steps": [').error, /cut off/);
  assert.match(parsePastedAnswer('{"summary": "x", "steps": []}').error, /missing parts/);
});
