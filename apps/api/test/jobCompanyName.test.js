// Job ads Google lists without a usable link or company name (2026-12-15).
const test = require('node:test');
const assert = require('node:assert/strict');
const { boardGuesses } = require('../src/lib/searchProviders');

test('a cut-short board address is guessed from the company in the title', () => {
  assert.deepEqual(boardGuesses('Senior FullStack Engineer @ G2i Inc.'), ['g2i', 'g2iinc', 'g2i-inc']);
  assert.deepEqual(boardGuesses('Contractor at CareDx, Inc. - Medical Records Specialist').slice(0, 1), ['caredx']);
  assert.deepEqual(boardGuesses('Data Analyst (Contract)'), []);
});
