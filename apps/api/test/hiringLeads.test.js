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
  // Revenue below $1M: kept for the team to validate (2026-12-16).
  assert.equal(size(ask(500e3)), 'unknown');
  assert.match(checkIcp(ask(500e3)).checks.size.reason, /\$500K is below \$1M: team to validate/);
  assert.equal(size(ask(null, 12)), 'match');
  assert.equal(size(ask(null, 3)), 'outside');
  assert.equal(size(ask(null, null)), 'unknown');
  assert.equal(checkIcp(ask(2e6)).sizeBand, '$1M+ revenue (LinkedIn asks)');
  // Not a LinkedIn ask: the usual band applies.
  const rfp = { companyName: 'Acme Foods', lob: 'Application Development', revenue: 2e6, signals: { sourceTitle: 'RFP for a customer portal' } };
  assert.equal(size(rfp), 'unknown');
  assert.match(checkIcp(rfp).checks.size.reason, /below \$5M.*team to validate/);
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

test('control systems, embedded and hardware Systems Engineers are not IT (energy leads, 2026-12-08)', () => {
  const { hardwareRole } = require('../src/lib/staffing');
  for (const title of ['Control Systems Engineer', 'Control System Architect', 'Plant Control Systems Engineer', 'I&C Engineer', 'SCADA Engineer', 'PLC Programmer', 'Embedded Engineer', 'Senior Embedded Software Engineer', 'Firmware Engineer', 'Embedded SW/Firmware Design Engineer', 'Senior FPGA & Firmware Engineer - SDR']) {
    assert.equal(isItRole(title), false, title);
  }
  // Bare Systems / Test Engineer: hardware when the job text says so (Thea, Xcimer, Kairos).
  assert.equal(hardwareRole('Senior Systems Engineer', 'Own requirements and interfaces for the stellarator plant subsystems.'), true);
  assert.equal(hardwareRole('Systems Engineer', 'MBSE and requirements traceability for the laser driver.'), true);
  assert.equal(hardwareRole('Senior Test Engineer', 'Plan hardware qualification of magnet test articles.'), true);
  assert.equal(hardwareRole('Sr. Systems Engineer II', 'Commissioning of plant electrical systems.'), true);
  assert.equal(hardwareRole('Principal Systems Engineer, Requirements and Verification', 'MBSE for aircraft subsystems.'), true);
  // Cloudflare: "Systems Engineer" is a software title, and one "hardware" in the blurb doesn't change that.
  assert.equal(hardwareRole('Senior Systems Engineer', 'Build distributed systems in Go and Rust on Linux; our own hardware runs in 300 cities.'), false);
  assert.equal(hardwareRole('Systems Engineer, DNS', 'Write Go and Rust for our DNS software on Linux; we run our own hardware.'), false);
  assert.equal(hardwareRole('Lead Systems Engineer, Laser Element', 'Requirements and interfaces for the laser and its electrical and mechanical subsystems.'), true);
  assert.equal(hardwareRole('Data Systems Engineer', 'Plant, reactor, electrical, mechanical.'), false);
  // ...and IT when it doesn't, or when the title says what kind.
  assert.equal(hardwareRole('Systems Engineer', 'Administer Windows servers, Active Directory and Microsoft 365.'), false);
  assert.equal(hardwareRole('Test Engineer', 'Write automated tests for our web and mobile apps.'), false);
  assert.equal(hardwareRole('Software Test Engineer', 'Test the control software on plant hardware.'), false);
  assert.equal(hardwareRole('Cloud Systems Engineer', 'Hardware and cloud infrastructure.'), false);
  for (const title of ['Principal Real-Time Software Engineer', 'Staff Software Engineer, Research Platform', 'IT Systems Engineer', 'Cloud Software Developer (Firmware Update Service)', 'Systems Engineer - Database Platform']) {
    assert.equal(isItRole(title), true, title);
  }
});

test('manufacturing review: controls software, robotics, security leadership and CRM marketing are not IT (2026-12-08)', () => {
  const { salesforceRole } = require('../src/lib/linkedinFilters');
  for (const title of ['Sr Controls Software Engineer', 'Staff Software Engineer, Robotics - Smart Robotics', 'Staff Robotics Software Engineer', 'Deputy CISO', 'Field CISO', 'Head of Information Security', 'Director, Application Security', 'Staff Cloud Detection & Response Engineer', 'Field CTO, AI Factory', 'Manager, CRM Category Expansion', 'Senior CRM Lifecycle + Journeys Manager', 'CRM & Lifecycle Specialist', 'NeurIPS 2026 - Job Application', 'Workers Comp, Lost Time Claims Subject Matter Expert (User Research) - AI SaaS']) {
    assert.equal(isItRole(title), false, title);
  }
  for (const title of ['Senior Software Engineer – Python Backend & Manufacturing Systems', 'Robotics Process Automation Developer', 'RPA Developer', 'Senior Robot Perception Engineer - Visual Inspection/MLOps', 'CRM Support Applications Manager', 'Senior CRM Solutions Architect', 'Staff Engineer - CRM & Automation', 'CX Systems Administrator', 'Backend Developer', 'Manufacturing Software Engineer', 'Manufacturing Execution Systems Analyst']) {
    assert.equal(isItRole(title), true, title);
  }
  for (const title of ['Manufacturing Engineer', 'Senior Manufacturing Engineer, Assembly']) {
    assert.equal(isItRole(title), false, title);
  }
  assert.equal(salesforceRole('Manager, Service Cloud'), true);
  assert.equal(salesforceRole('Team Lead, Service Cloud'), true);
  assert.equal(salesforceRole('Senior Data Scientist — Data Cloud Acceleration'), false);
});

test('healthcare review: a generic title needs real IT work in the text, not office tools (2026-12-08)', () => {
  const legend = 'Lead project management for early development pipeline products (pre-IND, IND, Phase 1 and 2). Proficiency in MS Excel, Onepager Pro (or equivalent Gantt chart software), OneNote, and Smartsheet.';
  const bioagilytix = 'Study administration and sample reconciliation in a GxP environment. Familiarity with NetSuite preferred. Proficient in project management software (smartsheet preferred).';
  assert.equal(isItRole('Project Manager Contractor', legend), false);
  assert.equal(isItRole('Project Manager I (Contract 6-12 months)', bioagilytix), false);
  assert.equal(isItRole('Project Manager', 'Lead the cloud migration of our SaaS application to AWS, running agile sprints in Jira.'), true);
  assert.equal(isItRole('Project Manager', 'Own the ERP implementation and data warehouse rollout.'), true);
  assert.equal(isItRole('GovRAMP Project Manager (Contractor)', ''), true);
  assert.equal(isItRole('Senior Firmware QA Engineer', ''), false);
});

test('finance review: product specialists, success managers and e-learning are not IT (2026-12-08)', () => {
  for (const title of [
    'Capital Markets Product Specialist – East (Vice President)',
    'Partner Success Manager (CPM/EPM Software)',
    'Senior Manager - Enterprise Customer Success (SaaS Customer Success)',
    'AI eLearning Developer',
    'Product Lead, Internal Tools',
  ]) assert.equal(isItRole(title), false, title);
  for (const title of ['AI Engineer, Customer Success', 'Product Engineer — Marketplace', 'Applied AI Engineer', 'Senior Product Analyst']) assert.equal(isItRole(title), true, title);
});

test('funded review: developer relations, security leads, chip validation and auditors are not IT (2026-12-08)', () => {
  for (const title of ['AI Developer Experience & Media Lead', 'Developer Advocate, Payload', 'Director, Developer Relations', 'Security Lead', 'CPU Software Validation Engineering Lead', 'Forward Deployed Auditor']) {
    assert.equal(isItRole(title), false, title);
  }
  for (const title of ['Forward Deployed Engineer', 'Forward Deployed Engineering Lead', 'Frontier Agents Engineer (Forward Deployed Engineering)', 'Senior IT Infrastructure Engineer', 'Software Engineer, Cloud Infrastructure']) {
    assert.equal(isItRole(title), true, title);
  }
});

test('IT Staffing is contract roles only (head of IT staffing, 2026-12-09)', () => {
  const { contractPosting } = require('../src/lib/staffing');
  // Contract: the title, the job-board type, or a contract term in the text.
  assert.equal(contractPosting({ title: 'Project Manager, Transformation & Operations - Contract (12 months)' }), true);
  assert.equal(contractPosting({ title: 'GovRAMP Project Manager (Contractor)' }), true);
  assert.equal(contractPosting({ title: 'Data Engineer', facts: [{ label: 'Type', value: 'Contractor' }] }), true);
  assert.equal(contractPosting({ title: 'QA Engineer', facts: [{ label: 'Type', value: 'Temporary' }] }), true);
  assert.equal(contractPosting({ title: 'Java Developer', text: 'This is a 6-month contract with a possible extension.' }), true);
  assert.equal(contractPosting({ title: 'Java Developer', text: 'Contract-to-hire, hybrid in Austin.' }), true);
  assert.equal(contractPosting({ title: '.NET Developer', text: 'W2 contract, 40 hours a week.' }), true);
  // Full-time: no contract term, or a type that says full-time.
  assert.equal(contractPosting({ title: 'Senior DevOps Engineer', facts: [{ label: 'Type', value: 'Full-time' }] }), false);
  assert.equal(contractPosting({ title: 'Forward Deployed Engineer', text: 'Competitive salary, equity and benefits.' }), false);
  assert.equal(contractPosting({ title: 'Senior Software Engineer', text: 'This is a full-time role, not a contract role.' }), false);
  assert.equal(contractPosting({ title: 'Contract Manager' }), false);
});

test('IT Staffing: Salesforce or ServiceNow people on contract (user, 2026-12-09; contract only 2026-12-10)', () => {
  const { staffingPosting } = require('../src/lib/staffing');
  assert.equal(staffingPosting({ title: 'Salesforce Developer (Contract)' }), true);
  assert.equal(staffingPosting({ title: 'ServiceNow Administrator - Contract-to-Hire' }), true);
  assert.equal(staffingPosting({ title: 'Business Analyst', facts: [{ label: 'Type', value: 'Contract' }], text: 'Join our Salesforce team. Salesforce Admin certification a plus.' }), true);
  // No more full-time roles (user, 2026-12-10), Salesforce / ServiceNow or not.
  assert.equal(staffingPosting({ title: 'Senior ServiceNow Developer', facts: [{ label: 'Type', value: 'Full-time' }] }), false);
  assert.equal(staffingPosting({ title: 'Salesforce Administrator' }), false);
  // A project manager with nothing saying IT isn't an IT role, contract or not.
  assert.equal(staffingPosting({ title: 'Project Manager Contractor' }), false);
  assert.equal(staffingPosting({ title: 'Director, GTM Automation & AI Effectiveness (Contract)', text: 'Own our Salesforce stack. Salesforce automation.' }), false);
  // The IT-role check reads the job title without the company (BHG Financial, Dataiku).
  const { isItRole } = require('../src/lib/staffing');
  const { cleanJobTitle } = require('../src/lib/jobIntent');
  assert.equal(isItRole(cleanJobTitle('Salesforce Developer - BHG Financial', 'BHG Financial')), true);
  assert.equal(isItRole(cleanJobTitle('Job Application for Salesforce Administrator at Dataiku', 'Dataiku')), true);
});

test('Other technical roles are IT Staffing on contract only (user, 2026-12-10)', () => {
  const { staffingPosting } = require('../src/lib/staffing');
  assert.equal(staffingPosting({ title: 'Java Developer (Contract)' }), true);
  assert.equal(staffingPosting({ title: 'Sr. Software Engineer, Platform (Contract)' }), true);
  assert.equal(staffingPosting({ title: 'General QA Engineer (Remote, Contract)' }), true);
  assert.equal(staffingPosting({ title: 'Data Engineer', facts: [{ label: 'Type', value: 'Contractor' }] }), true);
  assert.equal(staffingPosting({ title: 'DevOps Engineer', text: 'This is a 6-month contract with a possible extension.' }), true);
  assert.equal(staffingPosting({ title: '.NET Developer', text: 'Contract-to-hire, hybrid in Austin.' }), true);
  assert.equal(staffingPosting({ title: 'Senior Project Manager (Contract, Remote)', text: 'Run our SaaS platform releases in Jira with the cloud engineering team.' }), true);
  // Full-time technical roles are not.
  assert.equal(staffingPosting({ title: 'Senior Software Engineer', facts: [{ label: 'Type', value: 'Full-time' }] }), false);
  assert.equal(staffingPosting({ title: 'Data Engineer', text: 'As a government contractor, we require U.S. citizenship.' }), false);
  assert.equal(staffingPosting({ title: 'Forward Deployed Engineer', text: 'Competitive salary, equity and benefits.' }), false);
  // Nor are contract roles that aren't IT, or leadership.
  assert.equal(staffingPosting({ title: 'Accounts Receivable - Contract Analyst' }), false);
  // Contract security roles are IT Staffing since 2026-12-11 (see the cyber / IAM test below).
  assert.equal(staffingPosting({ title: 'Head of Engineering (Contract)' }), false);
});

test('Amzur stack roles are IT roles (digital product engineering page, 2026-12-10)', () => {
  const { isItRole, staffingPosting } = require('../src/lib/staffing');
  for (const title of ['Node.js Engineer', 'Next.js Engineer', '.NET Engineer', 'Senior ASP.NET Developer', 'LLM Engineer', 'GenAI Engineer', 'Kubernetes Engineer', 'MongoDB Engineer', 'Playwright Automation Engineer', 'React Native Developer']) {
    assert.equal(isItRole(title), true, title);
  }
  for (const title of ['Java Sales Lead', 'Python Instructor', 'Azure Security Engineer', 'Account Executive, AWS', 'Node Operator']) {
    assert.equal(isItRole(title), false, title);
  }
  assert.equal(staffingPosting({ title: 'Senior Frontend Engineer (React) | Contract' }), true);
  assert.equal(staffingPosting({ title: 'LLM Engineer', facts: [{ label: 'Type', value: 'Contractor' }] }), true);
  assert.equal(staffingPosting({ title: 'Node.js Engineer', facts: [{ label: 'Type', value: 'Full-time' }] }), false);
});

test('Microsoft Fabric roles on contract are IT Staffing (2026-12-09; contract only 2026-12-10), not textile fabric jobs', () => {
  const { staffingPosting } = require('../src/lib/staffing');
  const contract = [{ label: 'Type', value: 'Contract' }];
  assert.equal(staffingPosting({ title: 'Fabric Data Engineer - Contract' }), true);
  assert.equal(staffingPosting({ title: 'Senior Fabric Developer', facts: contract }), true);
  assert.equal(staffingPosting({ title: 'Data Engineer (Microsoft Fabric)', text: '6-month contract, remote.' }), true);
  // Full-time Fabric roles are out (user, 2026-12-10).
  assert.equal(staffingPosting({ title: 'Data Engineer (Microsoft Fabric)' }), false);
  assert.equal(staffingPosting({ title: 'Senior Fabric Developer', facts: [{ label: 'Type', value: 'Full-time' }] }), false);
  assert.equal(staffingPosting({ title: 'Fabric Technologist', facts: contract }), false);
  assert.equal(staffingPosting({ title: 'Director, Data Platform (Microsoft Fabric)', facts: contract }), false);
});

test('IT Staffing slide skill families on contract: Databricks, data platforms, integration, enterprise apps; not SAP (user, 2026-12-11)', () => {
  const { staffingPosting, isItRole } = require('../src/lib/staffing');
  for (const title of [
    'Databricks Engineer (Contract)',
    'Snowflake Developer - Contract',
    'ETL Developer (Contract-to-Hire)',
    'Power BI Developer (Contract)',
    'Data Architect (Contract)',
    'MuleSoft Developer (Contract)',
    'Boomi Integration Engineer (Contract)',
    'Dynamics 365 Developer (Contract)',
    'D365 Finance Consultant (Contract)',
    'Workday Integration Specialist (Contract)',
    'Oracle Fusion Developer (Contract)',
    'Oracle EBS Technical Consultant (Contract)',
  ]) {
    assert.equal(staffingPosting({ title }), true, title);
  }
  // Contract-to-hire said only in the text.
  assert.equal(staffingPosting({ title: 'Senior Tableau Developer', text: 'This is a 6 month contract-to-hire role.' }), true);
  // Not SAP, not full-time, not non-IT roles.
  assert.equal(staffingPosting({ title: 'SAP ABAP Developer (Contract)' }), false);
  assert.equal(staffingPosting({ title: 'Databricks Engineer', facts: [{ label: 'Type', value: 'Full-time' }] }), false);
  for (const title of ['Finance Manager', 'Financial Analyst', 'Workday Recruiter', 'Marketing Analyst', 'Oracle Sales Account Executive']) {
    assert.equal(isItRole(title), false, title);
  }
});

test('FP&A analysts are finance, not IT, whatever tools the posting names (WalkMe, 2026-12-11)', () => {
  const { isItRole } = require('../src/lib/staffing');
  assert.equal(isItRole('FP&A Analyst - Contract', 'Work with our SaaS platform, ERP and CRM systems and cloud tools.'), false);
  assert.equal(isItRole('Financial Planning Analyst (Contract)', 'SaaS platform, ERP, CRM, cloud'), false);
});

test('Amzur IT job ad roles on contract: SharePoint, Ruby on Rails, ERP BSA, cybersecurity analysts and IAM, staffing only (user, 2026-12-11)', () => {
  const { staffingPosting, isItRole } = require('../src/lib/staffing');
  for (const title of [
    'SharePoint Developer (Contract)',
    'Ruby on Rails Developer (Contract)',
    'Rails Engineer (Contract-to-Hire)',
    'ERP Business Systems Analyst (Contract)',
    'Cybersecurity Analyst (Contract)',
    'Information Security Analyst (Contract)',
    'Security Engineer (Contract)',
    'SOC Analyst (Contract)',
    'IAM Engineer (Contract)',
    'Identity and Access Management Developer (Contract)',
    'Okta Engineer (Contract)',
    'SailPoint Developer (Contract)',
    'CyberArk Administrator (Contract)',
  ]) {
    assert.equal(staffingPosting({ title }), true, title);
  }
  // Full-time, leadership and non-IT "security" titles are not.
  assert.equal(staffingPosting({ title: 'Cybersecurity Analyst', facts: [{ label: 'Type', value: 'Full-time' }] }), false);
  for (const title of ['CISO (Contract)', 'Security Manager (Contract)', 'Director of Information Security (Contract)', 'Security Guard (Contract)', 'Social Security Specialist (Contract)', 'Food Safety and Security Specialist (Contract)', 'Cybersecurity Intern (Contract)']) {
    assert.equal(staffingPosting({ title }), false, title);
  }
  // Cybersecurity stays out everywhere else: security roles don't count as open IT roles (Extended Team).
  for (const title of ['Cybersecurity Analyst', 'Security Engineer', 'IAM Engineer', 'Okta Engineer', 'Security Specialist']) {
    assert.equal(isItRole(title), false, title);
  }
});
