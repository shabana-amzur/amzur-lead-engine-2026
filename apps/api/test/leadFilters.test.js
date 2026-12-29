// Lead filter tests: real posts the team reviewed, with the verdict each must
// get. Run on every build (npm run build runs these before the deploy cleanup),
// so a rule change that lets a bad lead through, or drops a genuine buyer,
// stops the deploy before it touches the live leads.
//   npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyLinkedInPost, outOfScopeNeed } = require('../src/lib/linkedinFilters');
const { linkedInGeography, classifyGeography, regionOfCountryCode } = require('../src/lib/geography');

const POST_URL = 'https://www.linkedin.com/posts/someone_looking-for-activity-7531254676856553472-AAAA';

// Genuine buyers: must be kept.
const BUYERS = {
  'a buyer who speaks to vendors with "if you" around a real ask (2026-12-14)': 'We are looking for a software development partner to build our customer portal. If you have done this before, please send me a message.',
  'a buyer whose ask follows an "if you" sentence': 'If you are a NetSuite partner, read on. We’re looking for an implementation partner for our manufacturing business.',
  'a buyer with a project in mind who asks to be messaged': 'I have a project in mind, please message me. Looking for a software development company to build a mobile app. Our areas of focus are logistics and warehousing.',
  'software development company (Aziz Kasem Mozumder, UAE)':
    'Looking for a Professional Software Development Company! I am looking to connect with a well-established and experienced software development company capable of developing a high-end, next-generation application with integrated AI-powered features. The project will require strong expertise in: Custom software and application development, AI/ML integration and intelligent automation, Modern UI/UX design. If you represent a software development company or have recommendations for a capable technology partner, please feel free to connect or share your company profile, portfolio, and relevant experience via DM. Serious and experienced companies only.',
  'custom EMR build for a telehealth company (Phil Vella, USA, marked good 2026-12-02)':
    "LinkedIn family - Looking for Recommendations for a custom EMR dev company: National tele-health company in 48 states Full AI lab reviews Full payment processing Automated prescribing, refills and pharmacy routing for all patients via SOAP notes and provider pre-approvals and previous Rxing. Automated message routing Cash pay, no insurance or insurance coding needed. Only a handful of pharmacy integration needed and we have full APIs ready, sub 20. etc etc. I have reviewed 20+ companies in this space and not impressed by most. Who do you have top of mind that you have experience with?",
  'CRM / ERP for real estate (Mehul Patel)':
    'Looking for recommendations for a reliable CRM / ERP solution for a real estate and construction business. We’re exploring software solutions that can streamline our sales, project operations, resource management and day-to-day business activities under one platform.',
  'CRM for a real estate firm (Allwin M.)':
    'Looking for recommendations for the best CRM for a Real Estate firm. We need a CRM that can manage lead distribution, follow-ups, team performance, site visits, Integration and sales tracking. Would love to hear your recommendations based on your experience.',
  'NetSuite partner':
    'Can anyone recommend a NetSuite implementation partner? We are moving off QuickBooks this quarter.',
  'web application with a portal':
    'Looking for a development company to build a web application for our clinic, with a patient portal.',
  'website plus customer portal':
    'Can anyone recommend a web development company to build our website and customer portal?',
  'owner of several businesses asking for a partner':
    'I run three distribution companies and our businesses need a NetSuite partner. Can anyone recommend a NetSuite implementation partner?',
  'only ask is "looking to connect with" a development company (Factor4, 2026-12-08)':
    'Factor4 is looking to connect with a software development company to help build our platform.',
  'only ask is "looking to partner with" (credit union, 2026-12-08)':
    'Our credit union is looking to partner with a software development company to modernize our loan origination system.',
  'buyer looking to connect with a specific kind of partner':
    'We are looking to connect with a NetSuite implementation partner for our distribution business. Can anyone recommend a NetSuite partner?',
  'company that already has a fractional CTO':
    'Our fractional CTO is leading the roadmap and we are looking for a development partner to build our mobile app.',
};

// Not buyers or not Amzur work: must be skipped, for this reason.
const NOT_LEADS = {
  'networking, not asking for a provider (2026-12-08)':
    ['We are looking to connect with CFOs and finance leaders in the distribution space.', /not asking for a provider/],
  // Amzur doesn't do SAP (user, 2026-12-07); was a kept buyer before then.
  'SAP implementation partner (Namrata Kumari, Kenya)': [
    'Looking for an SAP Implementation Partner in Kenya! We are actively seeking a reliable and experienced SAP Implementation Partner based in Kenya for an upcoming SAP S/4HANA Public Cloud Implementation Project.',
    /SAP work/,
  ],
  'fractional CTO/CIO role (Democracy Fund)': [
    'Democracy Fund is looking for a technology partner. We are seeking a fractional CTO/CIO, firm, or combination of the two to serve as our interim technology lead through 2027. The work starts with an assessment of our financial systems.',
    /fractional \/ interim executive/,
  ],
  'reseller who brings the clients (Muhammad Awais)': [
    "Looking for a Development Partner. I'm looking to connect with a reliable web and software development team for a long-term partnership. I bring the clients and projects, and you handle the design, development and delivery.",
    /reseller/,
  ],
  'white-label agency': ['Looking for a white-label development agency to build mobile apps for my clients.', /reseller/],
  '5 informative websites in WordPress (Ankit Rathi)': [
    'Looking for recommendations for a reliable website development agency or freelancer to build 5 informative websites for our businesses. Someone with strong web development fundamentals and experience in PHP or WordPress.',
    /website development/,
  ],
  'WordPress website redesign': ['Can anyone recommend a WordPress developer for our company website redesign?', /website development/],
  'landing pages': ['Looking for a web design agency to build landing pages for our campaign.', /website development/],
  '"best companies" list (AI Model Rankings)': [
    'Looking for the best AI application modernization companies in the USA in 2026? Modernizing legacy applications is about more than converting code. But choosing the right partner still requires care.',
    /content marketing/,
  ],
  'guide to 7 companies (Kevin Greene)': [
    'Looking for the right mobile app development company? Choosing a development partner is about more than cost. Our latest guide covers 7 mobile app development companies to consider, including what each one specializes in.',
    /content marketing/,
  ],
  'managed IT provider marketing post opening with a statistic (DutchE LLC, flagged 2026-12-02)': [
    "Three in five companies looking for a managed IT provider are worried about the same two things: AI-generated phishing, and employees using AI tools nobody approved. That second one is the quiet one. No attacker needed. An employee pastes a customer list into a tool that was never vetted, and sensitive data leaves your controlled environment without a single alert. Security teams have a name for the unapproved software that creeps in like this: shadow IT. Shadow AI is the same problem, moving much faster. The answer isn't banning AI. It's making sure identity, device, and access controls cover what your people actually use, not just what was on the official list. When every login runs through one managed identity layer, an unvetted tool can't quietly become an open door. If you're not sure which AI tools your team is using right now, that uncertainty is the finding. DutchE LLC dutchellc.com",
    /other companies look for/,
  ],
  'analyst announcing a Gartner Magic Quadrant (James McCormick, flagged 2026-12-02)': [
    "The Digital Experience Platform (DXP) landscape is shifting fast. Organizations are no longer just looking for a tech partner to help them deliver experiences with managed content and customer data. They are under pressure to deliver compelling experiences to both humans and machines, maximize existing martech ROI, adopt flexible architectures, integrate AI meaningfully, and unify customer and employee experiences across rapidly evolving channels. To help leaders navigate these decisions, I’m thrilled to announce the publication of the latest Gartner Magic Quadrant for Digital Experience Platforms, which I had the privilege of co-authoring alongside Chad Storlie, Mike Lowndes, Varsha Mehta, and Brad Jashinsky. Also, a huge thank you to all the evaluated vendors for the time, candor, and perspectives you contributed throughout the research process. If your organization is currently evaluating the DXP market, I hope this research serves to align your priorities with the right DXP partner. Gartner clients can access the full report here: https://lnkd.in/dtcYF8np Even if you don't have access to the research, I’d love to hear your perspective: How are you seeing organizations approach DXP selection right now, and who is driving those decisions at the table? #DigitalExperience #DXP #CustomerExperience #MarTech #Gartner",
    /(content marketing|other companies look for)/,
  ],
  'finding AI agencies for her students, not for herself (Ariel Renous, marked not relevant 2026-12-01)': [
    "Ariel Renous' Post LinkedIn friends, any recommendations for exceptional AI implementation agencies or consultants? A little-known fact about Augment is that 45% of our students are business owners. They come to us because they want to learn how to implement AI in their businesses, but many also ask us to find someone to implement it for them. Which brings me to my question: If you know someone great (or you are one), I'd love to connect!",
    /reseller/,
  ],
  'MSP introducing itself and listing its services (Technology Unlimited of Malvern, flagged 2026-12-05)': [
    "Nearly Three Decades of Experience. A Renewed Vision for Technology. We are excited to officially introduce Technology Unlimited of Malvern to the LinkedIn business community! Established in 1997, Technology Unlimited of Malvern was founded on the principles of reliability, innovation, integrity, and professional excellence. With over 29 years of information technology experience and 21 years of military service, our leadership brings a diverse background spanning military, government, municipal, healthcare, and Fortune 40+ corporate environments. As technology continues to evolve, so do the challenges organizations face. From increasingly sophisticated cybersecurity threats to complex infrastructure requirements, businesses need more than traditional IT support—they need a trusted strategic technology partner. Our core services include: 🔷 Managed IT & Co-Managed IT Services 🔷 Cybersecurity & Vulnerability Management 🔷 Enterprise Network & Systems Administration 🔷 Cloud & Hybrid Infrastructure Solutions 🔷 Virtual CIO & CISO Advisory Services 🔷 Business Continuity & Disaster Recovery 🔷 IT Governance, Risk & Compliance Readiness 🔷 Government & Municipal Technology Solutions 🔷 Strategic Technology Consulting Our mission is to make enterprise-level technology expertise accessible to organizations of all sizes while strengthening security, improving operational efficiency, and maximizing technology investments. Follow our page for cybersecurity insights, technology best practices, industry developments, and business technology solutions.",
    /self-promotion/,
  ],
  'general claim that "businesses need a technology partner" (same post, without the services list)': [
    'As technology continues to evolve, so do the challenges organizations face. Businesses need more than traditional IT support—they need a trusted strategic technology partner.',
    /other companies look for/,
  ],
  'IT firm looking for clients and partners abroad (VSpireInnovations, flagged 2026-12-06)': [
    '🌍 Taking VSpireInnovations Beyond Borders – Building Global Partnerships! After exploring and strengthening our presence in the Indian market, VSpireInnovations is now expanding its reach into international markets. We are looking to connect with businesses, technology partners, consultants, and organizations across the UAE,USA, UK, Europe, Middle East, and other global markets to explore mutually beneficial business opportunities. We are open to collaborations across both B2B engagements, including: 🔹 Strategic Business Partnerships 🔹 IT Services & Technology Collaborations 🔹 Software Development & Project Delivery 🔹 Cloud, DevOps, AI/ML & Data Engineering Solutions 🔹 IT Resource Partnerships & Staff Augmentation 🔹 Joint Business Development Opportunities Our goal is to build long-term partnerships, complement each other\'s strengths, and create opportunities for shared business growth. Are you looking for a reliable technology partner or interested in exploring international business collaboration? Let\'s connect and explore what we can build together! 📩 sales@vspireinnovations.com 📞 +91 9272102406 🌐 https://lnkd.in/gCNaEBT8',
    /self-promotion/,
  ],
  'search snippet of the same post: "Are you looking for a reliable technology partner?"': [
    "VSpireInnovations' Post ... Are you looking for a reliable technology partner or interested in exploring international business collaboration?",
    /self-promotion/,
  ],
  'new IT firm introducing itself and inviting projects (NexNode Services, flagged 2026-12-14)': [
    "We’re excited to introduce NEXNODE SERVICES! We are starting our journey with a focus on helping businesses with practical technology solutions. Our key areas of work include: • Salesforce Development & Administration • Apex & Lightning Web Components (LWC) • CRM Customization & Automation • AI & Machine Learning Solutions • API Integration & Cloud Solutions. We believe in understanding business requirements first and then building solutions that actually make a difference. We’re looking forward to connecting with businesses, startups, IT companies and technology professionals. If you’re looking for a technology partner or have a project to discuss, feel free to connect with us. Let’s build something meaningful together.",
    /self-promotion/,
  ],
  'search snippet of the same post: "If you’re looking for a technology partner"': [
    'If you’re looking for a technology partner or want to talk through an idea, feel free to connect with us.',
    /self-promotion/,
  ],
  'the same invitation in other words': [
    'Whether you are currently looking for a software development partner or just exploring, our inbox is open.',
    /self-promotion/,
  ],
  'invitation to anyone with a project': [
    'If you have a project in mind, reach out to us. Looking for a technology partner has never been easier.',
    /self-promotion/,
  ],
  'invitation addressed to the reader’s company': [
    'If your business is looking for a NetSuite implementation partner, send a message.',
    /self-promotion/,
  ],
  'IT firm’s advert with a long question to the reader (MeeTri Infotech, flagged 2026-12-19)': [
    "In regulated industries like fintech, healthcare, and supply chain, knowing the current database value isn't enough, auditors demand to see every state change that ever happened. ⏳🔍\n\nStandard CRUD databases overwrite historical records on every update, forcing engineering teams to bolt on fragile logging tables that break during compliance audits or dispute investigations.\n\nHow Meetri Infotech builds Event-Sourced Enterprise Software Systems:\n\n📜 Immutable Event Logs: Recording every state transition as an append-only cryptographic event—enabling instant point-in-time state replay\n\n🔄 CQRS Read/Write Separation: Decoupling high-throughput command writes from ultra-fast, customized reporting read models\n\n🛡️ Zero-Friction Regulatory Audits: Generating complete, tamper-evident compliance histories in seconds without manual SQL forensics\n\nLooking for a custom software development company to engineer audit-ready, mission-\ncritical enterprise platforms?\n\n📩 DM us or comment below to discuss your core system architecture!\n\n#CustomSoftwareDevelopment #EnterpriseSoftware #SystemArchitecture #FintechDevelopment #BackendEngineering #MeetriInfotech #SoftwareEngineering #DataIntegrity",
    /self-promotion/,
  ],
  'network vendor on what customers need (Bigleaf Networks, flagged 2026-12-19)': [
    "Sometimes, the biggest challenge isn't finding the right network solution. It's getting it in place before a problem becomes a bigger one.\n\nFor channel partners, those moments matter. \n\nWhen a customer needs help urgently, they need a technology partner who understands the situation, responds quickly, and helps them move forward.\n\nThat's exactly the experience Kyle J. described in his G2 review:\n\"I like Bigleaf because they helped my customer in a time of need. We needed to scramble to get a solution in place and they saved the day!\"\n\nWe're proud to earn G2's Fall 2026 Best Meets Requirements recognition in the SD-WAN Mid-Market category.\n\nEvery business has different network challenges. Whether it's an urgent deployment, unpredictable connectivity, or applications that aren't performing as expected, our goal is to help partners find practical solutions that meet their customers' needs.\n\nBecause the right solution isn't just about what the technology can do. It's about whether it solves the problem when it matters.\n\nExplore more customer stories: https://lnkd.in/gDPMccqQ\n\n#BigleafNetworks #G2Reviews #ChannelPartners #NetworkPerformance",
    /other companies look for/,
  ],
  '"10 leading companies" list opening with a question (CrinPro, 2026-12-19)': [
    "🚀 **10 Leading API Development Companies in the USA**\n\nLooking for a reliable API development partner to streamline business operations and enhance digital connectivity?\n\nDiscover 10 leading API development companies in the USA offering scalable, secure, and high-performance API solutions. From custom API development and third-party integrations to RESTful APIs and enterprise connectivity, these companies help businesses build seamless digital ecosystems.\n\nExplore the list and find the right technology partner for your business requirements.\n\n#APIDevelopment #APIDevelopmentCompany #APIIntegration #CustomAPI #RESTAPI #SoftwareDevelopment #WebDevelopment #DigitalTransformation #CloudComputing #EnterpriseSolutions #Technology #USA #BusinessGrowth #SoftwareEngineering",
    /content marketing/,
  ],
  'describing other people’s requests to promote a consulting studio (Apeksha Asthana, flagged 2026-12-19)': [
    "Every other day, I come across a post on LinkedIn looking for recommendations for a creative agency, a performance marketing partner, an AI agency or a digital transformation consultancy. \n\nI have found myself wondering about a brief I rarely come across.\n\n“We are looking for a partner to help us understand why people aren't behaving the way our business strategy expects them to.”\n\nOver the past 14 years, I have worked across agencies, navigating briefs spanning marketing, data, technology, customer experience and business strategy. Each brief has given me a different lens through which to understand businesses, their ambitions and their challenges. Over time, however, I found myself increasingly drawn to something that rarely made it into the brief itself - the assumptions about human behaviour that underpin some of our biggest business decisions.\n\nWe build loyalty programmes assuming people will become more loyal. We invest in personalisation assuming people will engage more. We simplify experiences assuming people will convert. We introduce automation assuming people will appreciate the convenience. And now, we are investing heavily in AI, assuming people will adopt and trust it.\n\nBut how often do we examine these assumptions with the same rigour with which we evaluate the investments themselves? This is one of the fundamental questions that led me to build the practice at  Eleven01. \nA specialised consulting studio bringing together behavioural science, neuroscience, customer experience, data and business strategy to understand how human behaviour translates into business performance.\n\nAs we head into 2027, with the world accelerating towards artificial intelligence, automation and increasingly sophisticated technologies, I believe there is an equally important capability that businesses need to invest in developing.\n\nA deeper, more scientific understanding of human behaviour- of their consumers!\n\nBecause underneath every growth projection, technology investment, marketing brief and business strategy lies an assumption about what a human being will do next.\nAnd what if that assumption is wrong?\n\nStarting January 2027, through Eleven01, I will be exploring this question across industries, uncovering some of the overlooked behavioural dimensions of business challenges and why I believe a specialised offering like ours deserves a seat at the strategy table.\n\nSome of these conversations might just change the way we write our next brief.\n\nUntil then, if you are building, growing or reimagining your business for 2027, let's connect. I would love to explore what this could mean for your organisation.\n\nEleven01 LLC\n\n#Eleven01 #BehaviouralScience #BusinessStrategy #CustomerExperience #ArtificialIntelligence",
    /rhetorical or second-hand/,
  ],
  'vendor article (BrightLink Technologies)': [
    'Custom Software Development in Kigali: Costs, Services, and What Businesses Should Know. Looking for custom software development in Kigali? Discover what influences software development costs in Rwanda. Read the full article: https://lnkd.in/dPYB3QuG',
    /content marketing/,
  ],
};

for (const [name, text] of Object.entries(BUYERS)) {
  test(`LinkedIn: keeps ${name}`, () => {
    const verdict = classifyLinkedInPost(POST_URL, text);
    assert.equal(verdict.ok, true, `skipped as "${verdict.reason}"`);
  });
}

for (const [name, [text, reason]] of Object.entries(NOT_LEADS)) {
  test(`LinkedIn: skips ${name}`, () => {
    const verdict = classifyLinkedInPost(POST_URL, text);
    assert.equal(verdict.ok, false, 'was kept as a lead');
    assert.match(verdict.reason, reason);
  });
}

test('All leads: website-only work and fractional executives are out of scope', () => {
  assert.match(outOfScopeNeed('Website Redesign Services RFP for the City of Springfield'), /website development/);
  assert.match(outOfScopeNeed('WordPress Developer at Acme'), /website development/);
  assert.match(outOfScopeNeed('Request for Proposals: Interim CIO Services'), /fractional \/ interim executive/);
  assert.equal(outOfScopeNeed('RFP: Website and online permitting portal'), null);
  assert.equal(outOfScopeNeed('Senior Software Engineer, Fullstack (App Experience)'), null);
  assert.equal(outOfScopeNeed('NetSuite implementation partner RFP'), null);
});

test('All leads: CAD / CAM software is out of scope (2026-12-07)', () => {
  for (const title of [
    'RFP: CAD/CAM Software Licenses and Implementation',
    'Request for Proposals - Computer-Aided Design (CAD) Software Upgrade',
    'Manufacturer seeks SolidWorks reseller and training partner',
    'RFQ for CNC programming software and post-processors',
    'Mastercam licences renewal',
  ]) {
    assert.match(outOfScopeNeed(title), /CAD \/ CAM/, title);
  }
  // ERP / MES work that mentions CAD stays in scope.
  assert.equal(outOfScopeNeed('RFP: ERP implementation with SolidWorks PDM integration'), null);
  assert.equal(outOfScopeNeed('Manufacturing execution system (MES) and CAD integration'), null);
  assert.equal(outOfScopeNeed('Forward Deployed Engineer at Acme'), null);
  // Company names and plain words that only look like CAD / CAM.
  assert.equal(outOfScopeNeed('Cadence Health seeks EHR integration partner'), null);
  assert.equal(outOfScopeNeed('Camden Property Trust: Data platform RFP'), null);
  const ask = classifyLinkedInPost(POST_URL, 'Can anyone recommend a CAD/CAM software partner for our machine shop? Need help with Mastercam set-up.');
  assert.equal(ask.ok, false);
  assert.match(ask.reason, /CAD \/ CAM/);
});

test('Job postings: a role asking for CAD / CAM experience is skipped (RE:BUILD, 2026-12-07)', () => {
  const { cadCamJob } = require('../src/lib/linkedinFilters');
  assert.equal(
    cadCamJob('Forward Deployed Software Engineer - Manufacturing Systems. Relevant experience in at least one of manufacturing software, CAD/CAM software, robotics, industrial automation, or manufacturing execution systems (MES).'),
    true
  );
  assert.equal(cadCamJob('Forward Deployed Engineer. Build full-stack applications with React, Python and AWS; integrate with MES and ERP systems.'), false);
});

test('Regions: author profile and places in the post must be in a target region', () => {
  assert.equal(linkedInGeography({ author: { country: 'US', locality: 'Greater Phoenix Area' }, text: 'Looking for a CRM' }).ok, true);
  assert.equal(linkedInGeography({ author: { country: 'AE' }, text: 'Looking for a software company' }).region, 'UAE');
  assert.equal(linkedInGeography({ author: { country: 'KH', locality: 'Phnom Penh, Cambodia' }, text: 'Looking for a vendor' }).ok, false);
  assert.equal(linkedInGeography({ author: { country: 'IL' }, text: 'Looking for a platform' }).ok, false);
  assert.equal(linkedInGeography({ author: { country: 'UK' }, text: 'Need a dev agency for our Singapore team' }).ok, false);
  // Kenya: ERP / NetSuite only.
  assert.equal(linkedInGeography({ author: { country: 'IN' }, text: 'Looking for a mobile app developer in Nairobi', lob: 'Application Development' }).ok, false);
  assert.equal(classifyGeography({ text: 'Custom software development in Kigali, Rwanda' }).region, 'Other');
  assert.equal(regionOfCountryCode('uk'), 'Europe');
  assert.equal(regionOfCountryCode('www'), null);
});

test('IT Staffing: only contract IT job titles count', () => {
  const { isContractRole } = require('../src/lib/staffing');
  for (const title of ['Lead Software Engineer – Java (Contract)', 'General QA Engineer (Remote, Contract)', 'Contract Senior Software Engineer, Firefox', 'Data Engineer - Contract to Hire', 'NetSuite Developer (Contractor)']) {
    assert.equal(isContractRole(title), true, title);
  }
  for (const title of ['Senior Salesforce Developer', 'Staff Data Engineer', 'Contract Student Worker - Software Engineer', 'Contract Manager', 'Senior Associate, Government Contractor Programs']) {
    assert.equal(isContractRole(title), false, title);
  }
});

test('IT Staffing: the role must be IT work, and the company not an IT services / staffing firm', () => {
  const { isItRole, isServicesFirm } = require('../src/lib/staffing');
  // Radicle Health: contract PM for a security-compliance programme, reporting to the CISO.
  assert.equal(isItRole('GovRAMP Project Manager (Contractor)', 'Coordinate the GovRAMP compliance initiative, reporting to the Chief Information Security Officer.'), true);
  assert.equal(isItRole('General QA Engineer (Remote, Contract)', ''), true);
  assert.equal(isItRole('Senior Cloud Engineer - Contract', ''), true);
  // DISHER: a factory-floor project manager.
  assert.equal(isItRole('Project Manager - Contract', 'Support the Program Manager with day-to-day execution. Support floor-level coordination of concurrent line. Execute equipment installs.'), false);
  // CreateFuture: an IT consultancy hiring contractors for its clients.
  assert.equal(isServicesFirm('IT Services and IT Consulting'), true);
  assert.equal(isServicesFirm('Staffing and Recruiting'), true);
  assert.equal(isServicesFirm('Software Development'), false);
  assert.equal(isServicesFirm('Hospitals and Health Care'), false);
});

test('India is no longer a target region (removed 2026-12-01)', () => {
  const { isTargetRegion, isOutsideRegion } = require('../src/lib/geography');
  assert.equal(isTargetRegion('India'), false);
  assert.equal(isOutsideRegion('India'), true);
  assert.equal(isOutsideRegion('Unknown'), false);
  // An author based in India is ruled out.
  assert.equal(linkedInGeography({ author: { country: 'IN' }, text: 'Looking for a CRM partner' }).ok, false);
  // A US buyer asking for a team in India is still a lead (Amzur delivers from India).
  const usBuyer = linkedInGeography({ author: { country: 'US' }, text: 'Looking for a dedicated development team in India', lob: 'Offshore' });
  assert.equal(usBuyer.ok, true);
  assert.equal(usBuyer.region, 'USA');
});

test('Public sector buyers are not leads (since 2026-12-01); enquiries are kept', () => {
  const { publicSectorReason } = require('../src/lib/publicSector');
  for (const name of ['City of San Carlos', 'Health and Social Care Professionals Council (CORU)', 'Manchester University NHS Foundation Trust', 'Department of Veterans Affairs']) {
    assert.ok(publicSectorReason({ name }), name);
  }
  assert.ok(publicSectorReason({ name: 'Electricity Supply Board', tender: true }));
  assert.ok(publicSectorReason({ name: 'Somewhere', linkedinIndustry: 'Government Administration' }));
  for (const name of ['Radicle Health', 'Peregrine', 'Acme Creative Agency', 'Democracy Fund']) {
    assert.equal(publicSectorReason({ name }), null, name);
  }
  assert.equal(publicSectorReason({ name: 'City of Springfield', leadType: 'inbound_form' }), null);
});

test('Public sector: government tender headlines are caught even when the name is a fragment', () => {
  const { publicSectorReason } = require('../src/lib/publicSector');
  assert.ok(publicSectorReason({ name: 'UP AI Stack', title: 'UP AI Stack Tender Plans One AI Platform for All Departments' }));
  assert.ok(publicSectorReason({ name: 'Call', title: 'Call tenders for AI-powered digital market yards, Tummala tells officials' }));
  // A company RFP is kept.
  assert.equal(publicSectorReason({ name: 'Acme Foods', title: 'Acme Foods issues RFP for ERP implementation' }), null);
});

test('Public sector: state airports are public bodies; IT services firms hiring are competitors', () => {
  const { publicSectorReason } = require('../src/lib/publicSector');
  assert.ok(publicSectorReason({ name: 'Henri Coandă Airport', title: 'Henri Coandă Airport Launches Tender for Baggage Handling System Modernization' }));
  const { isServicesFirm } = require('../src/lib/staffing');
  assert.equal(isServicesFirm('Information Technology & Services'), true);
  assert.equal(isServicesFirm('IT Services and IT Consulting'), true);
  assert.equal(isServicesFirm('Software Development'), false);
});

test('Freelancer / firm pitches are self-promotion (Apify test posts, 2026-12-03)', () => {
  const POST = 'https://www.linkedin.com/posts/someone_activity-7534283667452350466-jyNT';
  assert.equal(
    classifyLinkedInPost(POST, "Open to Business & Technology Collaborations I'm inviting business owners, agencies, freelancers, startups, and founders across India, the USA, UK, UAE, Canada, Australia, and Singapore to collaborate on software projects. Have a business idea, a process to automate, or a software solution to build? Let's connect! My experience includes: • HVAC Operations Software").reason,
    'self-promotion'
  );
  assert.equal(
    classifyLinkedInPost(POST, 'SCALING PHYSICAL AI REQUIRES THE RIGHT ENGINEERING PARTNER. For robotics startups, scaling product development isn’t only about finding more engineers. For Avea Robotics, that meant working with a partner who could move fast.').reason,
    'self-promotion'
  );
  // A genuine ask still passes.
  assert.equal(classifyLinkedInPost(POST, 'Can anyone recommend a software development company to build our customer portal? We are a 200-person distributor in Texas.').ok, true);
});

test('Adverts quoting asks or asking the reader are not asks (Apify test posts, 2026-12-03)', () => {
  const POST = 'https://www.linkedin.com/posts/someone_activity-7531930001647173632-5ASD';
  assert.equal(
    classifyLinkedInPost(POST, 'Web agencies & freelancers 💻 Real lines from LinkedIn this month: "Need a Shopify developer to rebuild our store." "Looking for an agency to build our website — please tag." "Can anyone recommend a good app development team?" These are clients with a project and a budget.').ok,
    false
  );
  assert.equal(
    classifyLinkedInPost(POST, 'Looking for the right NetSuite partner for your energy company? 👀 We asked ChatGPT, and it pointed us to Appficiency. From complex financial operations to multi-site energy projects, our team helps energy companies make the most of their technology.').ok,
    false
  );
  // Nesrin Abd Elhakim's real ask still passes.
  assert.equal(
    classifyLinkedInPost(POST, 'Looking for Recommendations (AI & Software Development Companies) I am looking for companies customized enterprise AI-powered platform with the following capabilities: Full-stack web application and document management. I would appreciate recommendations.').ok,
    true
  );
});

// User, 2026-12-14: "we can add opportunities like this to the dashboard".
test('An IT firm asking for delivery partners for its own projects is an opportunity (Zenesys, 2026-12-14)', () => {
  const POST = 'https://www.linkedin.com/posts/someone_activity-7534283667452350466-jyNT';
  const ZENESYS =
    "Looking for Strategic AI Engineering Partners | US • UK • Europe With a growing pipeline of AI projects at Zenesys, we are looking to expand our ecosystem of technology partners to support upcoming engagements. We are particularly interested in connecting with AI consulting and engineering firms with hands-on expertise in: → Agentic AI and multi-agent systems → Enterprise AI and workflow automation → LLM integration, RAG and knowledge graphs → Custom AI application development → AI solution architecture → Industry-specific AI solutions While we have an established in-house engineering team, we recognise the value of bringing in specialised expertise and complementary capabilities as we scale. We are open to exploring project-based collaborations, joint delivery and long-term strategic partnerships. If you run an AI consulting firm, a boutique AI engineering company or an independent AI practice, I'd be interested in learning about your capabilities and exploring where we could work together. Please DM me or write to us with a brief introduction to your company and areas of expertise. US | UK | Europe #AIEngineering #AIConsulting #AgenticAI #StrategicPartnerships";
  // Zenesys itself is ignored (user, 2026-12-14); the same ask from another firm counts.
  assert.match(classifyLinkedInPost(POST, ZENESYS).reason, /chose to ignore/);
  const OTHER = ZENESYS.replace(/Zenesys/g, 'Northwind Labs');
  const kept = classifyLinkedInPost(POST, OTHER);
  assert.equal(kept.ok, true, kept.reason);
  assert.match(kept.ask, /^Looking for Strategic AI Engineering Partners/);
  // The start of the post, as a search result shows it.
  assert.equal(classifyLinkedInPost(POST, OTHER.slice(0, 200)).ok, true);
  assert.equal(classifyLinkedInPost(POST, 'We are looking for software development partners for overflow work. Our team is at capacity until March.').ok, true);

  const wrong = [];
  for (const [why, text] of Object.entries({
    'no work to share': 'Looking for strategic AI partners to grow together across the US and Europe. Message me.',
    'a firm offering itself': 'We are a software company. Our team has delivered 200+ projects. Looking for agencies and companies who need joint delivery of software projects.',
    'a question to the reader': 'Are you looking for AI engineering partners? We support upcoming projects with senior engineers.',
    'other companies': 'Most companies looking for AI partners struggle with joint delivery.',
    'brings the clients': 'Looking for software development partners. We bring the clients and you handle the development on upcoming projects.',
    'white-label': 'Looking for white-label development partners for upcoming client projects.',
    'sales partners': 'Looking for referral partners and channel partners for upcoming projects in AI.',
    'out-of-scope service': 'Looking for Salesforce partners to support upcoming client projects.',
    'not IT': 'Looking for construction firms to support upcoming projects in Ohio.',
    'investors': 'Seeking venture firms. We have a strong pipeline of AI projects.',
    'job ad': 'We are hiring! Looking for AI companies alumni to join our team on upcoming projects.',
    'a firm seeking clients': 'We provide AI development. Looking to partner with companies on upcoming projects.',
    'looking for clients': 'Looking to connect with companies that need AI automation. Project-based work, fast delivery.',
  })) {
    const verdict = classifyLinkedInPost(POST, text);
    if (verdict.ok) wrong.push(why);
  }
  assert.deepEqual(wrong, []);
});

test('Dedupe keeps the copy marked not relevant, so the company stays in that list (2026-12-05)', () => {
  const { keepOrder } = require('../scripts/dedupe-leads');
  const marked = { id: 'marked', leadScore: 40, discoveredAt: '2026-12-05', signals: { workflow: { status: 'not_relevant' } } };
  const unmarked = { id: 'unmarked', leadScore: 90, discoveredAt: '2026-12-01', signals: {} };
  assert.equal([unmarked, marked].sort(keepOrder)[0].id, 'marked');
  // Otherwise the highest score, then the earliest found.
  const older = { id: 'older', leadScore: 70, discoveredAt: '2026-12-01', signals: {} };
  const newer = { id: 'newer', leadScore: 70, discoveredAt: '2026-12-04', signals: {} };
  assert.equal([newer, unmarked, older].sort(keepOrder)[0].id, 'unmarked');
  assert.equal([newer, older].sort(keepOrder)[0].id, 'older');
});

test('Job postings from competitors, consultancies and government contractors are not leads (flagged 2026-12-05)', () => {
  const { providerJobReason, employerInTitle } = require('../src/lib/providerHiring');
  const { defenseReason } = require('../src/lib/defense');
  // Myers-Holum: a competitor, saved as "Myers" when the name was cut at the hyphen.
  assert.equal(employerInTitle('MHI Talent Solutions - NetSuite Lead at Myers-Holum'), 'Myers-Holum');
  assert.equal(employerInTitle('Job Application for Software Engineer (Scheduler), London at Isomorphic Labs'), 'Isomorphic Labs');
  assert.match(providerJobReason({ companyName: 'Myers', title: 'MHI Talent Solutions - NetSuite Lead at Myers-Holum' }), /competitor \(Myers Holum\)/);
  assert.match(
    providerJobReason({ companyName: 'MHI', summary: 'This pivotal position resides with one of our Talent Solutions client where we have established a strong partnership. The client is implementing NetSuite ERP (Phase 1).' }),
    /hiring for its client/
  );
  // Netlight: a consultancy, with no LinkedIn industry found.
  assert.match(
    providerJobReason({ companyName: 'Netlight', title: 'Netlight - Backend & Cloud Engineer', summary: 'Netlight is an international digital consulting firm, helping leading companies to succeed in the digital landscape, from advice to implementation. Our service contains the collective intelligence of more than 2000 consultants.' }),
    /consulting firm/
  );
  // RIVA Solutions: government-contract work.
  assert.match(
    providerJobReason({ companyName: 'RIVA Solutions, Inc.', title: 'Job Application for Application Developer at RIVA Solutions, Inc.', summary: 'RIVA Solutions is hiring an Application Developer to maintain and extend the Manufacturing Extension Partnership Enterprise Information System (MEIS) for NIST MEP at the U.S. Department of Commerce.' }),
    /government contractor/
  );
  // CHAOS Industries: defence, said only in the job ad.
  assert.match(
    defenseReason({ name: 'CHAOS Industries', jobText: "CHAOS Industries is redefining modern defense with a multi-product portfolio. The company's products are powered by Coherent Distributed Networks, empowering warfighters, commercial air operators, and border protection teams." }),
    /defence industry \(job ad/
  );
  // Genuine buyers hiring stay leads.
  for (const job of [
    { companyName: 'CI Azumano', title: 'Job Application for Senior Cloud Engineer at CI Azumano', summary: "CI Azumano is Seneca Holdings' full-service travel management company for businesses, governments, and personal travelers." },
    { companyName: 'Bluesight', title: 'Bluesight - Senior Software Engineer - 340B', summary: "Bluesight is looking for a Senior Full-Stack Software Engineer to help us grow our suite of healthcare data products. Our hospital and pharmacy customers rely on us." },
    { companyName: 'Acme Health', title: 'Data Engineer at Acme Health', summary: 'Acme Health is a leading provider of home healthcare services.', text: 'Know your rights: workplace discrimination is illegal. Poster from the U.S. Department of Labor.' },
  ]) {
    assert.equal(providerJobReason(job), null, job.companyName);
  }
  assert.equal(defenseReason({ name: 'Bluesight', jobText: 'Bluesight powers hospital and pharmacy operations.' }), null);
});

test("Company websites: a data vendor's page about the company is not its website (flagged 2026-12-05)", () => {
  const { siteResemblesName, notOfficial } = require('../src/lib/companyProfile');
  // RIVA Solutions got cience.com (with CIENCE's blurb, contact@cience.com and CIENCE staff as contacts).
  assert.equal(siteResemblesName('https://www.cience.com/company/riva-solutions', ['rivasolutions']), false);
  assert.equal(siteResemblesName('https://myersbriggs.org', ['myersholum']), false);
  for (const [url, key] of [['https://rivasolutionsinc.com', 'rivasolutions'], ['https://octopus.energy/careers', 'octopusenergygroup'], ['https://www.myersholum.com', 'myersholum'], ['https://www.acme.co.uk/about', 'acme'], ['https://ciazumano.com', 'ciazumano']]) {
    assert.equal(siteResemblesName(url, [key]), true, url);
  }
  for (const url of ['https://www.cience.com', 'https://www.visualvisitor.com', 'https://www.konaequity.com', 'https://crustdata.com', 'https://ads.tiktok.com', 'https://www.zoominfo.com/c/acme']) {
    assert.equal(notOfficial(url), true, url);
  }
  assert.equal(notOfficial('https://www.elementbiosciences.com'), false);
  assert.equal(notOfficial('https://www.ui.com'), false);
});

test('Company profiles: a longer name that only starts with the lead\'s is another company unless something confirms it (flagged 2026-12-09)', () => {
  const { matchScore, companyKey } = require('../src/lib/companyProfile');
  const fits = (lead, profile, hints = {}) => matchScore(profile, companyKey(lead), { ...hints, sourceKey: companyKey(hints.text) }) >= 3;
  const li = (slug) => `https://www.linkedin.com/company/${slug}`;
  // Minuteman (security integrator buying First Signal) got Minuteman International, a floor-cleaner maker.
  const minuteman = { name: 'Minuteman International', linkedinUrl: li('minutemaninternational'), description: 'Minuteman International is a manufacturer of maintenance products for commercial and industrial use.' };
  assert.equal(fits('Minuteman', minuteman, { text: 'Minuteman acquires First Signal to expand healthcare technology expertise' }), false);
  // Ethos (insurance tech) got a 4-person "Ethos Life Agency".
  assert.equal(fits('Ethos Life', { name: 'Ethos Life Agency', linkedinUrl: li('ethos-life-agency') }, { text: 'Job Application for Staff Site Reliability Engineer at Ethos Life' }), false);
  // The source uses the full name: still a match.
  assert.equal(fits('Minuteman', minuteman, { text: 'Minuteman International names new CFO' }), true);
  // Real matches keep working: neutral extra words, own website, industry, exact name.
  assert.equal(fits('Stavtar', { name: 'Stavtar Solutions', linkedinUrl: li('stavtar-solutions') }), true);
  assert.equal(fits('OneStream', { name: 'OneStream Software', linkedinUrl: li('onestream-software') }), true);
  assert.equal(fits('Caseware', { name: 'Caseware International Inc', linkedinUrl: li('caseware-international-inc'), website: 'https://www.caseware.com' }), true);
  assert.equal(fits('Axle', { name: 'Axle Health', linkedinUrl: li('axle-health'), description: 'Scheduling software for home healthcare' }, { industry: 'Healthcare' }), true);
  assert.equal(fits('Neo4j', { name: 'Neo4j', linkedinUrl: li('neo4j') }), true);
});

test('Not fetched again (user, 2026-12-09): telecoms RFPs, regulators asking for comment, clearance jobs, Indian funding news', () => {
  const { outOfScopeNeed } = require('../src/lib/linkedinFilters');
  const { clearanceRequirement } = require('../src/lib/clearance');
  const { policyRequestReason } = require('../src/lib/policyRequest');
  const { indianNewsReason } = require('../src/lib/indianNews');

  // City of Durham: a phone system, filed under Legacy Modernization.
  assert.match(outOfScopeNeed('Request for Proposal (RFP) for Phone System Modernization - City of Durham'), /telecoms/);
  for (const need of ['VoIP Phone System (Request For Proposals)', 'Unified Communications as a Service RFP', 'Structured cabling and fiber optic installation', 'P25 radio system upgrade']) {
    assert.match(String(outOfScopeNeed(need)), /telecoms/, need);
  }
  for (const need of ['Legacy application modernization RFP', 'ERP replacement RFP', 'CRM implementation with telephony integration', 'Oracle Forms modernization']) {
    assert.equal(outOfScopeNeed(need), null, need);
  }

  // NY DFS: a regulator's policy RFI, reported by a law-firm blog.
  assert.ok(policyRequestReason({ title: 'New York Department of Financial Services Issues Request for Information on Consumer-Facing Agentic AI', publisher: 'Inside Privacy' }));
  assert.ok(policyRequestReason({ title: 'CFPB issues request for comment on open banking rule' }));
  assert.ok(policyRequestReason({ title: 'Request for Information on AI in underwriting', publisher: 'JD Supra' }));
  for (const item of [
    { title: 'SEC RFI: cloud hosting services', text: 'The SEC seeks capability statements from vendors.' },
    { title: 'Request for Information (RFI) - Case Management System', text: 'Harris County seeks information on case management software.' },
    { title: 'RFP for ERP software implementation', text: 'Proposals are due January 15.' },
  ]) {
    assert.equal(policyRequestReason(item), null, item.title);
  }

  // P-1 AI: "Hold an active US security clearance or be eligible to obtain one."
  assert.match(clearanceRequirement('About you: Hold an active US security clearance or be eligible to obtain one. Benefits: ...'), /security clearance/);
  for (const text of ['TS/SCI with Full Scope Polygraph required', 'Must have an active Secret clearance', 'Top Secret/SCI eligibility', 'Ability to obtain a clearance']) {
    assert.ok(clearanceRequirement(text), text);
  }
  for (const text of ['Build our customs clearance platform in Python', 'Medical clearance tooling for clinics', 'Our top-secret recipe for great teams', 'Background check required']) {
    assert.equal(clearanceRequirement(text), null, text);
  }
  // The quoted sentence starts at a word.
  assert.match(clearanceRequirement(`${'x'.repeat(170)} production; hold an active US security clearance.`), /^production;/);

  // Navi: Sachin Bansal's fintech, in the Deccan Herald.
  for (const publisher of ['Deccan Herald', 'The Economic Times', 'Mint', 'Inc42', 'Moneycontrol']) {
    assert.ok(indianNewsReason({ publisher }), publisher);
  }
  for (const publisher of ['TechCrunch', 'Unite.AI', 'Business Insider', 'Mint Magazine', null]) {
    assert.equal(indianNewsReason({ publisher }), null, String(publisher));
  }
});

test('Deploy cleanup deletes only leads in no dashboard list (2026-12-09)', () => {
  const { listedOnDashboard } = require('../src/lib/leadVisibility');
  const daysAgo = (days) => new Date(Date.now() - days * 864e5).toISOString();
  const lead = (lob, days, extra = {}) => ({
    companyName: 'Acme Logistics',
    lob,
    intentSignal: 'Hiring',
    signals: { geography: 'USA', postedAt: daysAgo(days), tavilyUrl: 'https://www.example.com/news', ...extra },
  });
  const inside = { status: 'inside' };
  // Job leads stay current for 45 days and in Older leads until 60 (Pathstone, 55 days: wrongly deleted once).
  assert.equal(listedOnDashboard(lead('Staffing', 55), inside), true);
  assert.equal(listedOnDashboard(lead('Extended', 30), inside), true);
  assert.equal(listedOnDashboard(lead('Extended', 70), inside), false);
  // Other leads: 20 days current, Older leads until 30.
  assert.equal(listedOnDashboard(lead('Cloud', 25), inside), true);
  assert.equal(listedOnDashboard(lead('Cloud', 35), inside), false);
  // Hidden for other reasons.
  assert.equal(listedOnDashboard(lead('Cloud', 5, { geography: 'India' }), inside), false);
  assert.equal(listedOnDashboard(lead('Cloud', 5), { status: 'outside' }), false);
  // Kept whatever their age: Not relevant, verified, website enquiries, added by hand.
  assert.equal(listedOnDashboard(lead('Cloud', 200, { workflow: { status: 'not_relevant', notRelevantReason: 'x' } }), inside), true);
  assert.equal(listedOnDashboard(lead('Cloud', 200, { workflow: { verified: true } }), inside), true);
  assert.equal(listedOnDashboard(lead('Cloud', 200, { leadType: 'inbound_form' }), { status: 'outside' }), true);
  assert.equal(listedOnDashboard(lead('Cloud', 200, { addedManually: true }), inside), true);
});

test('All leads: cybersecurity is out of scope (user, 2026-12-09: "we dont offer it")', () => {
  for (const title of [
    'Pension Fund CMR Launches MAD 2 Million Tender for Cybersecurity Platform',
    'RFP: Penetration Testing and Vulnerability Assessment Services',
    'County seeks Managed Security / Security Operations Center (SOC) services',
    'Request for Proposals: Next-generation firewalls and endpoint protection',
  ]) {
    assert.match(outOfScopeNeed(title), /cybersecurity/, title);
  }
  // Software work that names security or compliance stays.
  assert.equal(outOfScopeNeed('RFP: Custom software development including information security requirements'), null);
  assert.equal(outOfScopeNeed('Senior Software Engineer (SOC 2, HIPAA)'), null);
  assert.equal(outOfScopeNeed('Security Bank: NetSuite implementation partner'), null);
  const ask = classifyLinkedInPost(POST_URL, 'Looking for a cybersecurity partner to run penetration testing for our company. Any recommendations?');
  assert.equal(ask.ok, false);
});

test('Enquiries: cybersecurity requests are out of scope', () => {
  const { assessEnquiry } = require('../src/lib/inbound');
  const verdict = assessEnquiry({ inbound: { name: 'Jane Doe', email: 'jane@acme-corp.com', company: 'Acme', message: 'We need a vendor to run a penetration test and vulnerability assessment of our network this quarter.' } });
  assert.equal(verdict.status, 'out_of_scope');
});

test('Contract Salesforce and ServiceNow roles are wanted (user, 2026-12-09: "In Contract we want ServiceNow, Salesforce roles")', () => {
  const { salesforceNeed } = require('../src/lib/linkedinFilters');
  for (const title of ['Salesforce Developer (Contract)', 'Salesforce Administrator - Contract', 'Salesforce Developer - Contract-to-Hire', 'Salesforce Consultant (Contractor)', 'Need 2 contract Salesforce developers for 6 months']) {
    assert.equal(salesforceNeed(title), false, title);
    assert.equal(outOfScopeNeed(title), null, title);
  }
  // Salesforce projects and full-time Salesforce roles are still out.
  assert.match(outOfScopeNeed('RFP: Salesforce implementation partner'), /Salesforce/);
  assert.match(outOfScopeNeed('Senior Salesforce Developer'), /Salesforce/);
  assert.match(outOfScopeNeed('Salesforce Developer, Government Contractor Programs'), /Salesforce/);
  assert.equal(outOfScopeNeed('ServiceNow Developer (Contract)'), null);
});

// NetSuite consultants (user, 2026-12-16: "whoever is asking for NetSuite
// consulting and a consultant"): asks count. Job adverts don't (user, 2026-12-30:
// "we should avoid job advert posts from linkedin"), nor do recruiters, NetSuite
// firms, sellers and job seekers.
test('LinkedIn: NetSuite consultant asks are kept', () => {
  for (const [url, text] of [
    [POST_URL, 'We are looking for a NetSuite consultant to help with our month-end close and custom reports. Any recommendations?'],
    [POST_URL, 'Can anyone recommend a NetSuite consultant? We run a 60-person distribution business.'],
    [POST_URL, 'Need NetSuite help: our saved searches and approval workflows are a mess after our partner left.'],
    [POST_URL, "We're looking for an experienced NetSuite consultant to fix our inventory setup before year end. Who have you worked with?"],
    [POST_URL, 'Seeking a NetSuite developer with experience in manufacturing to help our team with work orders. Recommendations welcome.'],
  ]) {
    const verdict = classifyLinkedInPost(url, text);
    assert.equal(verdict.ok, true, `${text.slice(0, 50)}: skipped as "${verdict.reason}"`);
  }
});

test('LinkedIn: NetSuite consultant posts from recruiters, NetSuite firms and sellers are skipped', () => {
  for (const [text, reason] of [
    ['My client is looking for a NetSuite Consultant, contract role, C2C. Send your resume.', /job ad/],
    ['Join our NetSuite practice! We are hiring a NetSuite Technical Consultant. Apply now.', /job ad/],
    ['Do you need NetSuite help? Our certified consultants can fix it. DM me.', /self-promotion/],
    ['NetSuite consultant looking for new opportunities. Open to work.', /job seeker/],
    ['We are looking for an experienced FinOps Consultant for a 6-month contract role.', /job ad/],
  ]) {
    const verdict = classifyLinkedInPost(POST_URL, text);
    assert.equal(verdict.ok, false, `${text.slice(0, 50)}: was kept`);
    assert.match(verdict.reason, reason);
  }
});

test('LinkedIn: job adverts are skipped, NetSuite ones too (2026-12-30)', () => {
  const FORT_WORTH = `#hiring NetSuite Implementation Specialist Apply here: https://lnkd.in/x NetSuite Implementation Specialist A growing global organization is seeking an experienced NetSuite Implementation Specialist to support a high-priority ERP rollout. The ideal candidate will be proactive. Why Work Here? Fully remote opportunity.`;
  for (const [url, text] of [
    ['https://www.linkedin.com/posts/fort-worth-jobs-tx_httpsjobsrminecomjobusnetsuite-implementation-specialist-activity-7543446357714354176-OXUd', FORT_WORTH],
    [POST_URL, FORT_WORTH],
    [POST_URL, 'A growing company is seeking an experienced NetSuite Implementation Specialist. The ideal candidate enjoys complex rollouts.'],
    [POST_URL, 'We are hiring a NetSuite Administrator (contract, remote). 5+ years of experience with SuiteScript. Apply here.'],
    [POST_URL, 'We are hiring a NetSuite Functional Consultant to join our finance systems team. Hybrid in Dallas.'],
    ['https://www.linkedin.com/posts/someone_hiring-netsuite-activity-7531254676856553472-AAAA', 'We are looking for a NetSuite Administrator in Dallas.'],
    [POST_URL, 'Seeking a NetSuite Administrator in Austin. Base salary $110k. #careers'],
    [POST_URL, 'Looking for a NetSuite Developer. Full-time position, salary up to $120k.'],
  ]) {
    const verdict = classifyLinkedInPost(url, text);
    assert.equal(verdict.ok, false, `${text.slice(0, 50)}: was kept`);
    assert.match(verdict.reason, /job ad/, text.slice(0, 50));
  }
});

test('LinkedIn: the 2026-12-19 advert rules keep real asks with similar wording', () => {
  for (const text of [
    'Looking for a custom software development company to rebuild our claims intake system, connect it to our policy database and support it after launch, ideally with insurance experience? Any names welcome.',
    'I saw a post here last week about AI agents. Looking for recommendations for an AI development partner to automate our claims intake.',
    'I have read all the posts here, but still looking for recommendations for a NetSuite partner for our warehouse business.',
    'A friend runs a distribution business and they need a NetSuite partner. Can anyone recommend one?',
    'We lose orders when a customer calls after hours. We need a software development partner to automate order entry.',
  ]) {
    const verdict = classifyLinkedInPost(POST_URL, text);
    assert.equal(verdict.ok, true, `${text.slice(0, 50)}: skipped as "${verdict.reason}"`);
  }
});

test('asks to move current systems / processes to AI automation are Amzur work (2026-12-17)', () => {
  const url = 'https://www.linkedin.com/posts/someone_activity-1';
  for (const post of [
    'Can anyone recommend a Claude consultant? I would like someone to help us work through some early setup/decisions for Claude Enterprise, setting up connectors and our workflows.',
    'Can anyone recommend someone to help us automate our processes? We still run order entry in spreadsheets.',
    'Any recommendations for a Copilot consultant to roll it out across our finance team?',
  ]) assert.equal(classifyLinkedInPost(url, post).ok, true, post);
  assert.equal(classifyLinkedInPost(url, 'Any recommendations for a good accountant in Austin?').ok, false);
});

test('an RFP whose deadline has passed is closed, unless the team is working on it (2026-12-17)', () => {
  const { rfpClosed, stillOpen, hiddenReason } = require('../src/lib/leadVisibility');
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const rfp = (deadline, extra = {}) => ({ lob: 'ERP', intentSignal: 'Open RFP for ERP / NetSuite', signals: { postedAt: new Date().toISOString(), rfp: { detectedDeadline: deadline }, ...extra } });
  assert.equal(rfpClosed(rfp(day(-1))), true);
  assert.equal(rfpClosed(rfp(day(0))), false); // due today: still open until the end of the day
  assert.equal(rfpClosed(rfp(day(5))), false);
  assert.equal(rfpClosed({ signals: {} }), false); // no deadline known
  assert.equal(stillOpen(rfp(day(-1))), false);
  assert.equal(stillOpen(rfp(day(3))), true);
  // A deadline set by hand wins over the one read from the page.
  assert.equal(rfpClosed({ signals: { rfp: { deadline: day(10), detectedDeadline: day(-3) } } }), false);
  assert.match(hiddenReason(rfp(day(-1)), { status: 'inside' }).reason, /RFP deadline has passed/);
});
