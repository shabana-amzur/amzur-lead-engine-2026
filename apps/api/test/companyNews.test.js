// Company news (lib/companyNews.js): only headlines about the lead's own
// company, not another one with the same name (Karat, Gyde, 2026-12-06).
const test = require('node:test');
const assert = require('node:assert/strict');
const { filterCompanyNews, namesCompany, newsName } = require('../src/lib/companyNews');

const karat = {
  companyName: 'Karat',
  industry: 'Other',
  signals: {
    company: {
      website: 'https://karat.com',
      linkedinDescription: 'Karat is the talent elevation partner that helps technical leaders evaluate and benchmark engineering talent.',
    },
  },
};

// As fetched for Karat on 2026-12-06.
const headlines = [
  'Karat Packaging CEO Alan Yu buys $1.14M in company stock',
  'Rare 14-Karat Gold LEGO Brick from 1980 Sells for Over $20,000 at Auction',
  'Indian Put 24-Karat Gold On A Tourer And Limited It To 200 Bikes',
  'Karat launches AI-native interviews for engineering teams',
  'Karatbars founder charged',
].map((title) => ({ title }));

test('rules: the name as a word, not a gold measure or part of a longer word', () => {
  assert.equal(namesCompany('Karat launches AI-native interviews', 'Karat'), true);
  assert.equal(namesCompany('Rare 14-Karat Gold LEGO Brick', 'Karat'), false);
  assert.equal(namesCompany('A 24 Karat necklace', 'Karat'), false);
  assert.equal(namesCompany('Karatbars founder charged', 'Karat'), false);
  assert.equal(namesCompany("Doximity's new AI scribe", 'Doximity'), true);
  assert.equal(newsName('Acme, Inc.'), 'Acme');
});

test('the AI keeps only headlines about the company; numbering follows the rule-checked list', async () => {
  let asked = '';
  const ask = async (user) => ((asked = user), { about: [2] });
  const { items, checkedBy } = await filterCompanyNews(karat, headlines, { ask });
  assert.equal(checkedBy, 'ai');
  assert.deepEqual(items.map((i) => i.title), ['Karat launches AI-native interviews for engineering teams']);
  assert.match(asked, /benchmark engineering talent/);
  assert.match(asked, /1\. Karat Packaging/);
  assert.doesNotMatch(asked, /LEGO|Karatbars/);
});

test('no model answer or no description: the rule-checked headlines stay', async () => {
  const none = await filterCompanyNews(karat, headlines, { ask: async () => null });
  assert.equal(none.checkedBy, 'rules');
  assert.equal(none.items.length, 2);
  const failing = await filterCompanyNews(karat, headlines, { ask: async () => { throw new Error('timeout'); } });
  assert.equal(failing.items.length, 2);
  let called = false;
  const bare = await filterCompanyNews({ companyName: 'Karat', signals: {} }, headlines, { ask: async () => ((called = true), { about: [] }) });
  assert.equal(called, false);
  assert.equal(bare.items.length, 2);
});
