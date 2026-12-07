// The publisher's article for Google News leads (lib/newsArticle.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { pickArticle, publisherOf, findArticle } = require('../src/lib/newsArticle');

const title = 'Panthalassa Raises $250M Series B Plus to Speed Ocean Node Deployment';

test('the article is the result whose title matches the headline, the publisher first', () => {
  const results = [
    { url: 'https://www.google.com/search?q=x', title },
    { url: 'https://www.linkedin.com/posts/aabid', title: `Unite.AI - ${title}` },
    { url: 'https://www.unite.ai/panthalassa-raises-250m/', title: `${title} - Unite.AI` },
    { url: 'https://example.com/other', title: 'Panthalassa hires a new CFO' },
  ];
  assert.equal(pickArticle(results, title, 'Unite.AI'), 'https://www.unite.ai/panthalassa-raises-250m/');
  assert.equal(pickArticle(results.slice(3), title, 'Unite.AI'), null);
});

test('the publisher comes from "Published by" or the source name', () => {
  assert.equal(publisherOf({ source: 'Funding news + careers page (Unite.AI)', signals: {} }), 'Unite.AI');
  assert.equal(publisherOf({ source: 'x', signals: { requirement: { facts: [{ label: 'Published by', value: 'Investing.com' }] } } }), 'Investing.com');
  assert.equal(publisherOf({ source: 'tender software (Google News)', signals: {} }), null);
});

test('only Brave is searched, and an unavailable Brave is not "no article"', async () => {
  let options;
  const search = async (q, o) => {
    options = o;
    return { provider: 'brave', results: [{ url: 'https://www.unite.ai/a', title }] };
  };
  assert.equal(await findArticle({ title, publisher: 'Unite.AI' }, { search, gone: async () => false }), 'https://www.unite.ai/a');
  // A page that is gone (404) is not the article.
  assert.equal(await findArticle({ title, publisher: 'Unite.AI' }, { search, gone: async () => true }), null);
  assert.equal(options.only, 'brave');
  await assert.rejects(findArticle({ title }, { search: async () => ({ provider: null, results: [], errors: [{ message: 'limit' }] }) }));
});
