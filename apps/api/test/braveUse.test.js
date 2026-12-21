// Brave (user, 2026-12-21): only for the article behind a news lead, and the last
// resort for company look-ups. Lead searches never fall back to it. No network.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const axios = require('axios');

const KEYS = ['TAVILY_API_KEY', 'SERPER_API_KEY', 'YOU_API_KEY', 'EXA_API_KEY', 'BRAVE_API_KEY'];
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
const { get, post } = axios;
const prisma = globalThis.prisma;
let searchWeb;

before(() => {
  for (const key of KEYS) delete process.env[key];
  process.env.SERPER_API_KEY = 'test';
  process.env.BRAVE_API_KEY = 'test';
  // Serper has no credits left; Brave answers.
  axios.post = async () => {
    throw Object.assign(new Error('Not enough credits'), { response: { status: 402, data: {} } });
  };
  axios.get = async () => ({ data: { web: { results: [{ title: 'Acme', url: 'https://acme.com/' }] } } });
  globalThis.prisma = { $queryRaw: async () => [{ count: 1 }] };
  ({ searchWeb } = require('../src/lib/searchProviders'));
});
after(() => {
  Object.assign(axios, { get, post });
  globalThis.prisma = prisma;
  for (const key of KEYS) if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key];
});

test('lead searches never fall back to Brave', async () => {
  assert.equal((await searchWeb('site:linkedin.com/posts NetSuite')).provider, null);
  assert.equal((await searchWeb('NetSuite jobs', { prefer: 'serper' })).provider, null);
});

test('news articles, and company look-ups when the others are used up, use Brave', async () => {
  assert.equal((await searchWeb('"Acme appoints CFO"', { only: 'brave' })).provider, 'brave');
  assert.equal((await searchWeb('"Acme" company', { backup: 'brave' })).provider, 'brave');
});
