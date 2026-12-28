// The summary under "What they need" for articles and RFP listing pages
// (lib/requirementDetails.js articleSummary, 2026-12-23: Starbridge pages showed
// their own sign-up blurb, "See your top accounts Scan your site in seconds ...").
const test = require('node:test');
const assert = require('node:assert/strict');
const { articleSummary } = require('../src/lib/requirementDetails');

const page = ({ description = '', paragraphs = [], title = '' }) =>
  `<html><head><title>${title}</title>${description ? `<meta name="description" content="${description}"/>` : ''}</head><body>${paragraphs.map((p) => `<p>${p}</p>`).join('')}</body></html>`;

const BLURB = 'See your top accounts Scan your site in seconds and identify emerging pre-RFP opportunities. Pre-RFP Signals Find emerging opportunities by industry before the RFP.';
const OTHER_BUYER = 'The Delaware River Port Authority is seeking firms to provide professional consulting services for a parking revenue system replacement and modernization study.';

test('an RFP listing page uses its own description, not the site blurb or other buyers', () => {
  const html = page({
    title: 'CITY OF EDMONDS REQUEST FOR PROPOSALS SCADA | Starbridge',
    description: 'The City of Edmonds is soliciting a qualified SCADA system integrator to evaluate and modernize the SCADA system. | City of Edmonds | Due: Jan 8, 2027',
    paragraphs: [BLURB, OTHER_BUYER],
  });
  const { summary } = articleSummary(html, { url: 'https://starbridge.ai/rfp/city-of-edmonds-request-for-proposals', companyName: 'City of Edmonds' });
  assert.equal(summary, 'The City of Edmonds is soliciting a qualified SCADA system integrator to evaluate and modernize the SCADA system.');
});

test('a listing description that does not repeat the buyer name still beats contact cards', () => {
  const html = page({
    title: 'ERP Software RFP | Starbridge',
    description: 'Provide enterprise resource planning (ERP) software and implementation services.',
    paragraphs: ['*******@************ Reveal +1 (***) ***-**** Reveal NN Na Shayla Nelson Assistant Chief of the Harlem Unit School District technology department and procurement office'],
  });
  assert.equal(articleSummary(html, { url: 'https://starbridge.ai/rfp/x', companyName: 'Harlem Unit School District 122' }).summary, 'Provide enterprise resource planning (ERP) software and implementation services.');
});

test("an apostrophe inside the description doesn't cut it short (Shaavir: \"Mayor's Office\")", () => {
  const html = page({ title: 'AI-Enabled Software RFP | Shaavir', description: "RFP from City of Philadelphia, Mayor's Office, due Jan 19, 2027. Philadelphia's BIEA needs a modern platform." });
  assert.match(articleSummary(html, { url: 'https://www.shaavir.com/rfp/x', companyName: "Philadelphia, Mayor's Office" }).summary, /Philadelphia's BIEA needs a modern platform/);
});

test('the buyer is found by the distinctive part of its name, and site text is skipped', () => {
  const html = page({ paragraphs: [BLURB, 'Toggle menu Home Pricing Product Contact Sign In Start Free Browse All Bids Enterprise Systems Colorado Reviewed Financial Management', 'Edmonds residents gathered at the waterfront on Saturday for the annual festival, which drew visitors from across the region and beyond.'] });
  assert.match(articleSummary(html, { url: 'https://news.example.com/story', companyName: 'City of Edmonds' }).summary, /^Edmonds residents/);
});

test('press releases keep the opening paragraph that names the company, without the dateline', () => {
  const html = page({
    title: 'Acme picks a new ERP - PR Newswire',
    description: 'Acme announces something.',
    paragraphs: ['DALLAS, Dec 1, 2026 /PRNewswire/ -- Acme Corp today announced it will replace its legacy ERP with a cloud system across its 40 plants, starting in the first quarter.'],
  });
  const { headline, summary } = articleSummary(html, { url: 'https://www.prnewswire.com/news-releases/acme-erp.html', companyName: 'Acme Corp' });
  assert.equal(headline, 'Acme picks a new ERP');
  assert.match(summary, /^Acme Corp today announced/);
});

test('a short listing description beats a meeting transcript naming the buyer (Shawnee County, 2026-12-28)', () => {
  const html = page({
    title: 'Electronic Medical Record Application RFP - Shawnee County Bid &amp; RFP - Due Jan 29, 2027 | Starbridge',
    description: 'Electronic medical record application. | Shawnee County | Due: Jan 29, 2027',
    paragraphs: ['thank you Comm our next item item K Health Department number one approval to transfer unexpended fiscal year 2024 funds from the health department budget to a special technology project… Show more Shawnee Coun…'],
  });
  assert.equal(articleSummary(html, { url: 'https://starbridge.ai/rfp/electronic-medical-record-application-rfp', companyName: 'Shawnee County' }).summary, 'Electronic medical record application.');
});
