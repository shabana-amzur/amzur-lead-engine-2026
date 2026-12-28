// "Ask an agent" prompts for the dashboard chat (src/lib/agentPrompts.js, 2026-12-28).
const test = require('node:test');
const assert = require('node:assert/strict');
const { AGENTS, buildPrompt, opportunityLine } = require('../src/lib/agentPrompts');

const rfp = {
  id: 'a', companyName: 'Shawnee County', lob: 'Application Development', leadScore: 79,
  signals: { sourceTitle: 'Electronic Medical Record Application RFP', tavilyUrl: 'https://starbridge.ai/rfp/x', geography: 'USA', location: 'Topeka, Kansas', rfp: { detectedDeadline: '2027-01-29' } },
};
const news = { id: 'b', companyName: 'Acme Corp', lob: 'Cloud', signals: { leadType: 'trigger_event', sourceTitle: 'Acme names new CIO' } };
const source = { text: 'Description: Electronic medical record application.', from: 'Source page' };

test('every agent in the dropdown has a key, name and description', () => {
  for (const agent of AGENTS) assert.ok(agent.key && agent.name && agent.description);
  assert.deepEqual(AGENTS.map((a) => a.key), ['ask', 'requirement', 'eligibility', 'rfpFee', 'outreach', 'nextSteps']);
});

test('agents that work on one opportunity ask for one', () => {
  assert.match(buildPrompt({ key: 'requirement' }).error, /Pick an opportunity/);
  assert.match(buildPrompt({ key: 'rfpFee', lead: news }).error, /isn’t an RFP/);
  assert.match(buildPrompt({ key: 'nextSteps', lead: rfp }).error, /isn’t a sales lead/);
  assert.match(buildPrompt({ key: 'nope' }).error, /Unknown agent/);
});

test('the requirement prompt carries the instructions, the source and the question', () => {
  const { prompt } = buildPrompt({ key: 'requirement', lead: rfp, source, question: 'Is this a product purchase?' });
  assert.match(prompt, /You are Amzur's requirement agent/);
  assert.match(prompt, /Electronic medical record application\./);
  assert.match(prompt, /THE TEAM'S QUESTION:\nIs this a product purchase\?/);
});

test('the RFP fee check names the buyer, deadline and the no-fee rules', () => {
  const { prompt } = buildPrompt({ key: 'rfpFee', lead: rfp, source });
  assert.match(prompt, /bid bond/);
  assert.match(prompt, /Deadline: 2027-01-29/);
});

test('the general agent lists the dashboard and works without an opportunity', () => {
  const { prompt } = buildPrompt({ key: 'ask', leads: [rfp, news], question: 'Which RFPs close in January?', today: '2026-12-28' });
  assert.match(prompt, /OPPORTUNITIES ON THE DASHBOARD \(2\)/);
  assert.match(prompt, /1\. Shawnee County \| Application Development \| rfp \| Electronic Medical Record Application RFP \| due 2027-01-29 \| fee not confirmed/);
  assert.match(prompt, /Which RFPs close in January\?/);
  assert.match(opportunityLine(news), /^Acme Corp \| Cloud & Managed Services \| trigger_event/);
});
