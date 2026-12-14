// Cleanups keep leads that stop qualifying in "Not relevant", with the reason,
// instead of deleting them (user, 2026-12-14, after Kinshu Kumar's lead disappeared).
const test = require('node:test');
const assert = require('node:assert/strict');
const { notRelevantSignals, moveToNotRelevant, restoredByTeam, onlyExpired, markedNotRelevant } = require('../src/lib/notRelevant');
const { hiddenReason, listedOnDashboard, shownInMainList } = require('../src/lib/leadVisibility');
const { keepOrder } = require('../scripts/dedupe-leads');

const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
const inside = { status: 'match', checks: {} };
const post = (signals = {}, lead = {}) => ({
  id: 'x', companyName: 'Kinshu Kumar', lob: 'Cloud', leadScore: 80, discoveredAt: daysAgo(1),
  signals: { leadType: 'linkedin_post', postedAt: daysAgo(2), geography: 'UAE', tavilyUrl: 'https://www.linkedin.com/posts/x-activity-1', ...signals }, ...lead,
});

test('A cleaned-up lead carries the reason, who did it and an activity entry', () => {
  const s = notRelevantSignals({ author: 'A', workflow: { owner: 'B' }, activity: [{ type: 'note' }] }, 'the post  was deleted on LinkedIn', { expired: true });
  assert.equal(s.author, 'A');
  assert.equal(s.workflow.owner, 'B');
  assert.equal(s.workflow.status, 'not_relevant');
  assert.equal(s.workflow.notRelevantReason, 'The post was deleted on LinkedIn.');
  assert.equal(s.workflow.notRelevantBy, 'Automatic cleanup');
  assert.equal(s.activity.length, 2);
  assert.ok(markedNotRelevant({ signals: s }));
});

test('A lead the team already marked, or that is gone, is not overwritten', async () => {
  const updates = [];
  const db = (signals) => ({ lead: { findUnique: async () => signals && { signals }, update: async (u) => updates.push(u) } });
  assert.equal(await moveToNotRelevant(db({ workflow: { status: 'not_relevant', notRelevantReason: 'Team' } }), { id: '1' }, 'x'), false);
  assert.equal(await moveToNotRelevant(db(null), { id: '1' }, 'x'), false);
  assert.equal(updates.length, 0);
  // Saved from the lead as it is now, not as the cleanup first read it.
  assert.equal(await moveToNotRelevant(db({ note: 'new' }), { id: '1', signals: { note: 'old' } }, 'x'), true);
  assert.equal(updates[0].data.signals.note, 'new');
});

test('Hidden leads get a reason in plain words; only too-old ones have none', () => {
  const why = (signals, icp = inside) => hiddenReason(post(signals), icp);
  assert.match(why({ linkedinPost: { isRequest: false, notRequestReason: 'self-promotion' } }).reason, /not a request for a provider: self-promotion/);
  assert.deepEqual(why({ linkedinPost: { removed: true } }), { reason: 'The post was deleted on LinkedIn', expired: true });
  assert.equal(why({ jobOpen: false }).expired, true);
  assert.match(why({ geography: 'India' }).reason, /Outside the target regions \(India\)/);
  assert.match(why({}, { status: 'outside', checks: { size: { status: 'outside', reason: '3 employees: too small' }, role: { status: 'unknown', reason: 'no' } } }).reason, /profile: 3 employees: too small$/);
  assert.equal(hiddenReason(post({ postedAt: daysAgo(400) }, { discoveredAt: daysAgo(300) }), inside), null);
});

test('A lead the team moves back stays on the dashboard', () => {
  const lead = post({ geography: 'India', linkedinPost: { isRequest: false } });
  lead.signals = notRelevantSignals(lead.signals, 'x');
  assert.equal(restoredByTeam(lead), false);
  assert.equal(shownInMainList(lead, inside), false);
  lead.signals.workflow.status = 'new';
  assert.equal(restoredByTeam(lead), true);
  assert.equal(shownInMainList(lead, { status: 'outside', checks: {} }), true);
  assert.equal(listedOnDashboard(lead, { status: 'outside', checks: {} }), true);
});

test('A company kept only because its posting ended can come back with a new one', () => {
  const copy = (id, options, leadScore = 50) => ({ id, leadScore, discoveredAt: daysAgo(3), signals: options ? notRelevantSignals({}, 'x', options) : {} });
  const closed = copy('closed', { expired: true }, 90);
  assert.equal(onlyExpired(closed), true);
  assert.equal([closed, copy('fresh')].sort(keepOrder)[0].id, 'fresh');
  // Any other reason keeps the company out.
  const advert = copy('advert', { expired: false });
  assert.equal(onlyExpired(advert), false);
  assert.equal([copy('fresh', null, 90), advert].sort(keepOrder)[0].id, 'advert');
  // So does a reason the team wrote itself.
  closed.signals.workflow.notRelevantReasonBy = 'Team';
  assert.equal(onlyExpired(closed), false);
});
