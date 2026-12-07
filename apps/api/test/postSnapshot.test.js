// Leads the team is working on, and screenshots of verified LinkedIn posts (2026-12-07).
const test = require('node:test');
const assert = require('node:assert/strict');
const { isWorkedOn } = require('../src/lib/followUp');
const { embedUrl, renderPost } = require('../src/lib/postSnapshot');
const { stillOpen } = require('../src/lib/leadVisibility');

test('a lead is worked on once verified, followed up or contacted', () => {
  assert.equal(isWorkedOn({ signals: {} }), false);
  assert.equal(isWorkedOn({ signals: { workflow: { status: 'new' } } }), false);
  assert.equal(isWorkedOn({ signals: { workflow: { verified: true } } }), true);
  assert.equal(isWorkedOn({ signals: { workflow: { callScheduled: true } } }), true);
  assert.equal(isWorkedOn({ signals: { workflow: { status: 'meeting' } } }), true);
});

test('a worked-on lead stays listed after its LinkedIn post is deleted (Phil Vella)', () => {
  const removed = { signals: { leadType: 'linkedin_post', linkedinPost: { removed: true } } };
  assert.equal(stillOpen(removed), false);
  assert.equal(stillOpen({ signals: { ...removed.signals, workflow: { verified: true, callScheduled: true } } }), true);
  // The daily recheck marks a deleted post isRequest: false as well.
  const rechecked = { signals: { leadType: 'linkedin_post', linkedinPost: { removed: true, isRequest: false, notRequestReason: 'post deleted' } } };
  assert.equal(stillOpen(rechecked), false);
  assert.equal(stillOpen({ signals: { ...rechecked.signals, workflow: { verified: true } } }), true);
  // A post that was never a request stays hidden, worked on or not.
  assert.equal(stillOpen({ signals: { leadType: 'linkedin_post', linkedinPost: { isRequest: false }, workflow: { verified: true } } }), false);
});

test('the screenshot is of the post’s public embed, rendered by microlink', async () => {
  const post = 'https://www.linkedin.com/posts/michael-pettit_looking-for-a-payment-application-development-activity-7525657102707539968-sqTb';
  assert.equal(embedUrl(post), 'https://www.linkedin.com/embed/feed/update/urn:li:activity:7525657102707539968');
  assert.equal(embedUrl('https://www.linkedin.com/in/someone'), null);
  const calls = [];
  const http = {
    get: async (url, options) => {
      calls.push({ url, options });
      if (url.startsWith('https://api.microlink.io')) return { data: { status: 'success', data: { screenshot: { url: 'https://cdn.example/shot.jpg', type: 'jpeg' } } } };
      return { data: Buffer.from('jpegbytes'), headers: { 'content-type': 'image/jpeg' } };
    },
  };
  const shot = await renderPost(post, { http });
  assert.equal(shot.contentType, 'image/jpeg');
  assert.equal(shot.sourceUrl, embedUrl(post));
  assert.equal(calls[0].options.params.url, embedUrl(post));
  assert.equal(calls[0].options.params.screenshot, true);
});
