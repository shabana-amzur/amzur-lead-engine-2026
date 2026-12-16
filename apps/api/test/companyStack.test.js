// The lead page's Tech stack box (user, 2026-12-16): the company's stack from
// Apollo, its job ads and the post, with legacy systems and the pitch for each.
const test = require('node:test');
const assert = require('node:assert/strict');
const { companyStack, legacyIn } = require('../src/lib/companyStack');
const { boardStack } = require('../src/lib/jobBoard');
const { leadsToRead, stackRecord } = require('../src/lib/techStackLookups');

test('legacy systems are named, with the pitch: modernization, or a move to NetSuite', () => {
  assert.deepEqual(legacyIn('We run JD Edwards on an AS/400 with some VB6 tools and Excel macros'), ['AS/400 (IBM i)', 'Visual Basic 6', 'Excel VBA / macros', 'JD Edwards']);
  assert.deepEqual(legacyIn('Delphi Technologies is hiring; access to our Python codebase'), []);
  assert.deepEqual(legacyIn('Modern stack: React, Node.js, AWS'), []);
});

test('every posting on the board counts, IT or not', () => {
  const stack = boardStack([
    { title: 'Staff Accountant', text: 'Month-end close in QuickBooks and Excel macros.' },
    { title: 'Backend Engineer', text: 'Python and AWS; you will help move off our AS/400.' },
  ]);
  assert.deepEqual(stack.companyStack, ['Python', 'AWS']);
  assert.deepEqual(stack.legacy.map((l) => [l.name, l.title]), [
    ['Excel VBA / macros', 'Staff Accountant'],
    ['QuickBooks', 'Staff Accountant'],
    ['AS/400 (IBM i)', 'Backend Engineer'],
  ]);
});

test('website, Apollo, job ads and the post make one profile by category, with descriptions', () => {
  const lead = {
    signals: {
      leadType: 'linkedin_post',
      requirement: { kind: 'linkedin', headline: 'Looking for a partner to move our Dynamics GP and Oracle Forms apps', summary: 'We use Azure today.' },
      websiteTech: {
        found: true,
        url: 'https://acme.com/',
        technologies: [
          { name: 'Microsoft ASP.NET', version: '4.0.30319', categories: ['Web frameworks'], description: 'ASP.NET is a web framework.' },
          { name: 'IIS', version: '7.5', categories: ['Web servers'], description: 'IIS is a web server.' },
          { name: 'Google Analytics', version: null, categories: ['Analytics'], description: 'Web analytics.' },
        ],
      },
      apollo: {
        company: {
          techStack: [
            { name: 'Microsoft Azure', category: 'Cloud Services' },
            { name: 'Azure Active Directory', category: 'Security' },
            { name: 'NetSuite', category: 'ERP' },
            { name: 'Viewport Meta', category: 'Other' },
          ],
        },
      },
      boardStack: { found: true, url: 'https://jobs.lever.co/acme', jobs: 12, companyStack: ['Python'], legacy: [{ name: 'COBOL', title: 'Mainframe Developer' }] },
    },
  };
  const stack = companyStack(lead);
  const byName = Object.fromEntries(stack.categories.flatMap((c) => c.technologies.map((t) => [t.name, { ...t, category: c.name }])));
  assert.equal(byName['NetSuite'].category, 'Business systems');
  assert.ok(byName['NetSuite'].description, 'described from the fingerprints');
  assert.equal(byName['Google Analytics'].category, 'Analytics & marketing');
  assert.equal(byName['Python'].category, 'Programming languages & frameworks');
  assert.deepEqual(byName['Microsoft Azure'].includes, ['Azure Active Directory']);
  assert.ok(!byName['Viewport Meta']);
  assert.deepEqual(stack.legacy.map((l) => [l.name, l.pitch]), [
    ['.NET Framework', 'Legacy Modernization'],
    ['Old Windows / SQL Server', 'Legacy Modernization'],
    ['COBOL', 'Legacy Modernization'],
    ['Oracle Forms', 'Legacy Modernization'],
    ['Dynamics GP', 'Move to NetSuite'],
  ]);
  assert.equal(stack.legacy[2].where, 'their "Mainframe Developer" job ad');
  assert.deepEqual(stack.sources, ['their website', 'Apollo company profile', 'their job ads', 'the post']);
  assert.deepEqual(stack.board, { url: 'https://jobs.lever.co/acme', jobs: 12 });
});

test('a lead with nothing known yet says what has been checked', () => {
  const stack = companyStack({ signals: { requirement: { kind: 'press', headline: 'Acme names a new CFO' } } });
  assert.deepEqual(stack.categories, []);
  assert.deepEqual(stack.legacy, []);
  assert.equal(stack.apollo, 'not_checked');
  assert.equal(stack.jobAdsChecked, false);
  assert.deepEqual(stackRecord(null, 'x'), { found: false, checkedAt: 'x' });
});

test('job ads are read once per lead', () => {
  const now = new Date().toISOString();
  const lead = (id, signals) => ({ id, companyName: id, lob: 'Cloud', discoveredAt: now, signals: { geography: 'USA', postedAt: now, ...signals } });
  const looked = { websiteLookup: { at: now, found: false } };
  const ids = leadsToRead([
    lead('new', {}),
    lead('done', { boardStack: { found: false }, ...looked }),
    lead('scanned', { openItRoles: { stackRule: 'board-v2' }, ...looked }),
    // Read before technologies kept what they're used for: read again (2026-12-16).
    lead('old', { boardStack: { found: true, stackRule: 'board-v1' }, ...looked }),
    lead('post', { leadType: 'linkedin_post' }),
  ]).map((l) => l.id);
  assert.ok(ids.includes('new') && ids.includes('old'));
  assert.ok(!ids.includes('done') && !ids.includes('scanned'));
  // LinkedIn posts get no technology profile (user, 2026-12-16).
  assert.ok(!ids.includes('post'));
});

test('a company whose website could not be found says so', () => {
  const stack = companyStack({ signals: { websiteLookup: { at: 'x', found: false }, boardStack: { found: false } } });
  assert.equal(stack.noWebsite, true);
  assert.equal(companyStack({ signals: { company: { website: 'https://acme.com' }, websiteLookup: { found: false } } }).noWebsite, false);
});

test('each technology says what it is used for, from the source that names it (2026-12-16)', () => {
  const { quoteFor } = require('../src/lib/jobBoard');
  assert.equal(quoteFor('About us.\nYou will build our payments platform in React.\nPerks.', 'React'), 'You will build our payments platform in React.');
  assert.equal(quoteFor('Nothing here.', 'React'), null);
  const stack = companyStack({
    signals: {
      websiteTech: { found: true, url: 'https://acme.com/', technologies: [
        { name: 'WordPress', categories: ['CMS'], usedOn: [{ page: 'website', url: 'https://acme.com/' }] },
        { name: 'Angular', categories: ['JavaScript frameworks'], usedOn: [{ page: 'app', url: 'https://portal.acme.com/', label: 'Client Login' }] },
      ] },
      apollo: { company: { techStack: [{ name: 'Microsoft Excel', category: 'Business Intelligence' }] } },
      boardStack: { found: true, url: 'https://b', jobs: 1, companyStack: ['React'], usedIn: { React: { title: 'Senior Engineer', url: 'https://j/1', quote: 'You will build our payments platform in React.' } }, legacy: [], stackRule: 'board-v2' },
    },
  });
  const uses = Object.fromEntries(stack.categories.flatMap((c) => c.technologies).map((t) => [t.name, t.usedFor.map((u) => u.text)]));
  assert.deepEqual(uses.WordPress, ['Their public website, acme.com']);
  assert.deepEqual(uses.Angular, ['Their application at portal.acme.com (“Client Login” on their homepage)']);
  assert.deepEqual(uses.React, ['Their “Senior Engineer” job ad: “You will build our payments platform in React.”']);
  // Apollo gives names only: no line made up, counted for one note on the page.
  assert.deepEqual(uses['Microsoft Excel'], []);
  assert.equal(stack.usesUnknown, 1);
});

test('the homepage links to the company’s own applications, not its blog or a vendor login', () => {
  const { appLinks } = require('../src/lib/websiteTech');
  const html = '<a href="https://portal.acme.com/login">Client Login</a><a href="https://blog.acme.com">Blog</a><a href="https://login.microsoftonline.com">Sign in</a><a href="https://app.acme.com/">Open the app</a><a href="/about">About</a>';
  assert.deepEqual(appLinks(html, 'https://www.acme.com/').map((l) => l.url), ['https://portal.acme.com/login', 'https://app.acme.com/']);
});
