// A job posting is only an IT Staffing / Extended Team lead (2026-12-03).
const test = require('node:test');
const assert = require('node:assert/strict');
const { isItRole } = require('../src/lib/staffing');
const { validateSearch } = require('../src/lib/searchValidation');
const { inTargetRegion } = require('../src/lib/leadVisibility');

test('IT job titles', () => {
  for (const title of ['Senior Site Reliability Engineer', 'QA Automation Engineer', 'Senior MLOps Engineer', 'Analytics Engineer', 'Director, SAP SCM', 'NetSuite Administrator']) {
    assert.equal(isItRole(title), true, title);
  }
  for (const title of ['Production Planner', 'Manager, Procurement Operations', 'Revenue Cycle Management (RCM) Analyst', 'Controls and Automation Engineer', 'Senior Accounts Payable Analyst', 'Supply Chain Analyst']) {
    assert.equal(isItRole(title), false, title);
  }
});

test('Forward Deployed Engineers are IT roles (2026-12-07)', () => {
  for (const title of ['Forward Deployed Engineer', 'Forward Deployed Software Engineer', 'Member of Technical Staff, Forward Deployed AI Engineer', 'Senior Forward-Deployed Engineer']) {
    assert.equal(isItRole(title), true, title);
  }
  // Hardware FDEs aren't.
  assert.equal(isItRole('Forward Deployed Engineer - Hardware'), false);
});

test('CAD / CAM / CNC roles are not IT roles (2026-12-07)', () => {
  // RE:BUILD, General Matter and Pacific Fusion: these were counted as open IT roles.
  for (const title of ['CNC Programmer', 'CNC Programmer (Mill, Lathe & Swiss)', 'Systems Engineer - CAD', 'Principal CAD Systems Engineer - Creo', 'CAD Designer', 'SolidWorks Developer', 'CAM Programmer', 'AutoCAD Drafter']) {
    assert.equal(isItRole(title), false, title);
  }
  assert.equal(isItRole('Camera Software Engineer'), true);
});

test('tech stack of each open role, from its description (2026-12-07)', () => {
  const { techStack } = require('../src/lib/jobBoard');
  assert.deepEqual(
    techStack('We build with Python, Go, and TypeScript on AWS (Kubernetes, Terraform), with React and Postgres. Python everywhere.'),
    ['Python', 'TypeScript', 'Go', 'React', 'AWS', 'Kubernetes']
  );
  // Ordinary words aren't technologies.
  assert.deepEqual(techStack('React to customer feedback, go beyond the brief, give a swift reply and spring into action. Join our go-to-market team.'), []);
  assert.deepEqual(techStack('JavaScript only'), ['JavaScript']);
});

test('job board searches are IT Staffing / Extended Team only', () => {
  const search = { kind: 'jobs', intent: 'Hiring ERP people', query: 'site:greenhouse.io "ERP Analyst" OR "Java Developer"' };
  assert.ok(validateSearch({ ...search, lob: 'ERP' }).errors.some((e) => /hiring signal/.test(e)));
  assert.deepEqual(validateSearch({ ...search, lob: 'Staffing' }).errors, []);
  assert.deepEqual(validateSearch({ ...search, lob: 'Extended' }).errors, []);
});

test('a job posting filed under a service is hidden', () => {
  const lead = (lob) => ({ companyName: 'Acme Foods', lob, industry: 'Manufacturing', signals: { tavilyUrl: 'https://job-boards.greenhouse.io/acme/jobs/1', geography: 'USA' } });
  assert.equal(inTargetRegion(lead('ERP')), false);
  assert.equal(inTargetRegion(lead('Staffing')), true);
});

test('a software company is a lead whatever it asks for (SaaS allowed again 2026-12-06; the ICP size check applies separately)', () => {
  const { techCompanyReason } = require('../src/lib/techCompany');
  const lead = (revenue, extra = {}) => ({
    companyName: 'Acme SaaS',
    industry: 'Technology',
    revenue,
    signals: { sourceTitle: 'Acme SaaS seeks a development partner to build its MVP for enterprise customers', company: { linkedinIndustry: 'Software Development' }, ...extra },
  });
  assert.equal(techCompanyReason(lead(25e6)), null);
  assert.equal(techCompanyReason(lead(5e6)), null);
  assert.equal(techCompanyReason(lead(25e6, { tavilyUrl: 'https://job-boards.greenhouse.io/acme/jobs/1' })), null);
});

test('LinkedIn asks: from $1M revenue, no upper limit; other leads keep their band', () => {
  const { checkIcp } = require('../src/lib/icp');
  const size = (lead) => checkIcp(lead).checks.size.status;
  const ask = (revenue, employees = null) => ({ companyName: 'Acme Foods', lob: 'Application Development', revenue, employees, signals: { leadType: 'linkedin_post' } });
  assert.equal(size(ask(2e6)), 'match');
  assert.equal(size(ask(800e6)), 'match');
  assert.equal(size(ask(500e3)), 'outside');
  assert.match(checkIcp(ask(500e3)).checks.size.reason, /\$500K is below \$1M/);
  assert.equal(size(ask(null, 12)), 'match');
  assert.equal(size(ask(null, 3)), 'outside');
  assert.equal(size(ask(null, null)), 'unknown');
  assert.equal(checkIcp(ask(2e6)).sizeBand, '$1M+ revenue (LinkedIn asks)');
  // Not a LinkedIn ask: the usual band applies.
  const rfp = { companyName: 'Acme Foods', lob: 'Application Development', revenue: 2e6, signals: { sourceTitle: 'RFP for a customer portal' } };
  assert.equal(size(rfp), 'outside');
  assert.match(checkIcp(rfp).sizeBand, /\$5M/);
});

test('engineering roles that are not IT work Amzur supplies (Panthalassa, 2026-12-08)', () => {
  for (const title of ['Corporate Network Engineer', 'Integrated Test Engineer', 'Senior Integrated Test Engineer', 'Lead Application Security Engineer', 'Lead Infrastructure Security Engineer', 'Senior Power Infrastructure Engineer', 'High Voltage Test Engineer', 'Senior Cybersecurity Engineer', 'General Application', 'General Application - Register Your Interest']) {
    assert.equal(isItRole(title), false, title);
  }
  for (const title of ['IT Business Systems Engineer', 'Senior HPC Platform Engineer', 'Cloud Network Engineer - AWS', 'QA Engineer', 'Test Automation Engineer', 'Power BI Developer', 'Platform Engineer']) {
    assert.equal(isItRole(title), true, title);
  }
});

test('"Node" alone is not Node.js (Panthalassa\'s ocean Node, 2026-12-08)', () => {
  const { skillsFromJobs } = require('../src/lib/fundedCompanies');
  const { techStack } = require('../src/lib/jobBoard');
  assert.deepEqual(skillsFromJobs([{ title: 'Integrated Test Engineer', text: 'Hardware-in-the-loop testing on the Node before deployment.' }]), []);
  assert.ok(skillsFromJobs([{ title: 'Backend Engineer', text: 'Build services in Node.js and TypeScript.' }]).some((s) => s.name === 'Node.js'));
  assert.ok(!techStack('Integrated testing on the Node', Infinity).includes('Node.js'));
  assert.ok(techStack('We use NodeJS and React', Infinity).includes('Node.js'));
});
