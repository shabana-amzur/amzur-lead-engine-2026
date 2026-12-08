const test = require('node:test');
const assert = require('node:assert');
const { sessionKey, shouldTouch } = require('../src/lib/signIns');

test('sessionKey: the sid when the token has one', () => {
  assert.strictEqual(sessionKey({ email: 'a@amzur.com', sid: 'abc' }), 'abc');
});

test('sessionKey: a stable id for sessions from before the sign-in log', () => {
  const one = sessionKey({ email: 'a@amzur.com', iat: 1765000000 });
  assert.match(one, /^pre_[0-9a-f]{24}$/);
  assert.strictEqual(sessionKey({ email: 'a@amzur.com', iat: 1765000000 }), one);
  assert.notStrictEqual(sessionKey({ email: 'a@amzur.com', iat: 1765000001 }), one);
  assert.notStrictEqual(sessionKey({ email: 'b@amzur.com', iat: 1765000000 }), one);
  assert.strictEqual(sessionKey(null), null);
});

test('shouldTouch: at most once a minute per session', () => {
  assert.strictEqual(shouldTouch('s1', 1000), true);
  assert.strictEqual(shouldTouch('s1', 30000), false);
  assert.strictEqual(shouldTouch('s1', 62000), true);
  assert.strictEqual(shouldTouch(null, 1000), false);
});
