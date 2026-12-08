const test = require('node:test');
const assert = require('node:assert/strict');
const { foundRecently, inCurrentWindow, LATE_FIND_DAYS } = require('../src/lib/leadVisibility');

const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

test('a LinkedIn ask found late stays in the current list for a few days (Michael Pettit, 2026-12-08)', () => {
  const ask = { lob: 'Application Development', discoveredAt: daysAgo(1), signals: { leadType: 'linkedin_post', postedAt: daysAgo(28) } };
  assert.equal(foundRecently(ask), true);
  assert.equal(inCurrentWindow(ask), true);
  // After the grace period it is just an old post again.
  const later = { ...ask, discoveredAt: daysAgo(LATE_FIND_DAYS + 1) };
  assert.equal(foundRecently(later), false);
  assert.equal(inCurrentWindow(later), false);
});

test('the grace period is for LinkedIn asks only', () => {
  const news = { lob: 'Application Development', discoveredAt: daysAgo(1), signals: { leadType: 'web', postedAt: daysAgo(28) } };
  assert.equal(foundRecently(news), false);
  assert.equal(inCurrentWindow(news), false);
});
