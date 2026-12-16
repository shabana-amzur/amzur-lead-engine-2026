// The company mix-up check (lib/companyMatch.js), on real news of 2026-12.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkCompany, fullerNames, storyPlaces, placeOf } = require('../src/lib/companyMatch');
const { findStory } = require('../src/lib/newsArticle');

const PULSE = 'Pulse Appoints Ms. Elmien Wingert as Chief Financial Officer \n CALGARY, Alberta, Dec. 09, 2026 (GLOBE NEWSWIRE) -- Pulse Seismic Inc. (TSX:PSD) (OTCQX:PLSDF) ("Pulse" or the "Company") is pleased to announce the appointment of Ms. Elmien Wingert as Chief Financial Officer. She held roles at midstream and upstream energy companies.';
const SLICE = "Slice Raises US$100M in First Funding Round Since Becoming a Bank \n Slice has raised US$100 million in a funding round co-led by Goodwater Capital. The Indian small finance bank's first raise since its NESFB merger will fund an AI-native strategy. It is the Indian lender's first capital raise since its merger with North East Small Finance Bank.";
const AMCA = 'Amca Raises $960 Million Series C \n Amca, a manufacturing startup for the military sector, has raised $960 million in series C funding. This is El Segundo-based Amca’s second fundraising round in a year. The company manufactures aerospace parts.';
const amcaBoard = { jobs: [{ title: 'Forward Deployed Engineer', location: 'El Segundo, CA', text: 'Amca is rebuilding the industrial supply chain. Amca manufactures critical components in its own factory for aerospace customers.' }] };

test('Pulse Seismic is not the Ohio learning platform called Pulse', () => {
  const result = checkCompany({ name: 'Pulse', story: PULSE, profile: { description: 'Pulse is an enterprise learning & engagement platform with expertise in sales enablement.', headquarters: 'Chesterland, Ohio, United States', linkedinUrl: 'https://www.linkedin.com/company/pulseltd' } });
  assert.equal(result.status, 'mismatch');
  assert.equal(result.skip, true);
  assert.match(result.reason, /Pulse Seismic/);
});

test('Slice the Indian bank is not the New York pizza platform, nor is its careers board', () => {
  const pizza = { description: 'Slice empowers local pizza shops with technology.', headquarters: 'New York, NY, United States' };
  assert.equal(checkCompany({ name: 'Slice', story: SLICE, profile: pizza }).skip, true);
  const board = { jobs: [{ title: 'Software Developer', location: 'United Kingdom', text: 'Slice helps independent pizzerias and local restaurants win online orders every day.' }] };
  assert.equal(checkCompany({ name: 'Slice', story: SLICE, profile: null, board }).skip, true);
});

test('Amca keeps its own careers board, without the debt collector’s details', () => {
  const profile = { description: 'AMCA LLC provides debt collection and account receivables management services.', headquarters: 'MILWAUKEE, WISCONSIN, United States', linkedinIndustry: 'Financial Services' };
  const result = checkCompany({ name: 'Amca', story: AMCA, profile, board: amcaBoard });
  assert.deepEqual([result.status, result.skip, result.profileWrong], ['match', false, true]);
});

test('the right company is a match', () => {
  const story = 'Acclaro Appoints Darren Taylor as Chief Technology Officer \n BOSTON--(BUSINESS WIRE)--Acclaro, a leading provider of content intelligence solutions for translation and localization, today announced the appointments.';
  assert.equal(checkCompany({ name: 'Acclaro', story, profile: { headquarters: 'Boston, Massachusetts, United States', linkedinIndustry: 'Translation and Localization' } }).status, 'match');
});

test('same line of work but another city: review, not match', () => {
  const story = 'BitGo Appoints Lee Hansen as Chief Financial Officer \n New York, NY - December 1, 2026 - BitGo Holdings, Inc. (NYSE: BTGO) ("BitGo"), the digital asset infrastructure company. BitGo serves banks and crypto firms.';
  const result = checkCompany({ name: 'BitGo', story, profile: { headquarters: 'Sioux Falls, SD, USA', linkedinIndustry: 'Financial Services' } });
  assert.equal(result.status, 'review');
  assert.equal(result.reason, 'The news says BitGo is in New York, NY, but the details found say Sioux Falls, SD, USA.');
});

test('only a headline to go on, or no details: review', () => {
  assert.equal(checkCompany({ name: 'Acme', story: 'Acme raises $20M Series A', profile: { description: 'Acme makes dental imaging devices for hospitals.' } }).status, 'review');
  assert.equal(checkCompany({ name: 'Acme', story: '', profile: null }).status, 'review');
});

test('an unfinished web address proves nothing', () => {
  const story = 'Rogo lands $400M Series E \n Rogo has raised a round. Rogo says Rogo is growing.';
  assert.equal(checkCompany({ name: 'Rogo', story, profile: { website: 'https://www.rogo' } }).status, 'review');
  assert.equal(checkCompany({ name: 'Rogo', story: `${story} See rogo.ai for more.`, profile: { website: 'https://rogo.ai' } }).status, 'match');
});

test('a headline verb or job title after the name is not a longer name', () => {
  assert.deepEqual(fullerNames('Baseten CEO Tuhin Srivastava has said. Ziina Raises $52 Million Series B. Baseten CEO Tuhin is.', 'Baseten'), []);
  assert.equal(fullerNames('Minuteman Security & Life Safety (MSLS) has acquired First Signal, LLC', 'Minuteman')[0].full, 'Minuteman Security & Life Safety');
});

test('places of other companies in the story are not taken', () => {
  assert.deepEqual(storyPlaces('Mee Industries has acquired a majority stake in MicroCool, a California-based manufacturer of fog systems.', 'Mee Industries'), []);
  assert.equal(placeOf('ANDOVER, Mass.').state, 'MA');
  assert.equal(placeOf('CALGARY, Alberta').region, 'Canada');
});

test('findStory returns the article and the excerpts of copies of the same story only', async () => {
  const results = [
    { url: 'https://example-news.com/pulse', title: 'Pulse Appoints Ms. Elmien Wingert as Chief Financial Officer', content: 'Pulse Seismic Inc.' },
    { url: 'https://other.com/x', title: 'Ten CFO moves this week', content: 'Unrelated' },
  ];
  const story = await findStory({ title: 'Pulse Appoints Ms. Elmien Wingert as Chief Financial Officer' }, { search: async () => ({ provider: 'brave', results }), gone: async () => false });
  assert.equal(story.url, 'https://example-news.com/pulse');
  assert.match(story.text, /Pulse Seismic/);
  assert.doesNotMatch(story.text, /Unrelated/);
});
