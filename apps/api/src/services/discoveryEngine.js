import axios from 'axios';
import prisma from '../lib/prisma';
import { createHash } from 'crypto';
import nonBuyers from '../config/non-buyers.json';
import industryConfig from '../config/industries.json';
import { findPublishedDate } from '../lib/publishedDate';
import { findCompanyProfile, findLinkedInIndustry } from '../lib/companyProfile';
import { classifyLinkedInPost, outOfScopeNeed, otherErpNeed, otherErpReason, cadCamJob, salesforceRole, sapRole } from '../lib/linkedinFilters';
import { readLinkedInPost, requirementFromPost, postDeletedPerEmbed, structurePost } from '../lib/linkedinPost';
import { findRequirementDetails } from '../lib/requirementDetails';
import { searchWeb } from '../lib/searchProviders';
import { searchNews } from '../lib/freeSources';
import { fetchContractsFinder, fetchTed } from '../lib/tenderFeeds';
import { buyerFromBidPage, isPrimeSubcontract } from '../lib/bidPages';
import { LEAD_MAX_AGE_DAYS, LEAD_ARCHIVE_DAYS, archiveFor, isRecent, isHiringLead } from '../config/recency';
import { classifyGeography, leadGeography, linkedInGeography, regionAllows, isOutsideRegion } from '../lib/geography';
import { findAuthorLocation } from '../lib/linkedinAuthor';
import { classifyHiring } from '../lib/hiringType';
import { staffingSignals } from '../lib/staffingScore';
import { teamQualifies, teamOutsideHelp, indiaHiring, extendedProspect } from '../lib/hiringSignals';
import { hardwareRole, isContractRole, isItRole, isServicesFirm, securityStaffingRole, staffingPosting } from '../lib/staffing';
import { publicSectorReason, isEducationRfp, inUsa, nonProfitReason, isUsPublicBody } from '../lib/publicSector';
import { defenseReason } from '../lib/defense';
import { providerJobReason, employerInTitle } from '../lib/providerHiring';
import { isTexasDirBuyer, isTexasCountyName, publicBodyFromHeadline } from '../lib/texasDir';
import { sendScanAlert } from '../lib/alerts';
import { validatePendingLeads } from '../lib/eligibilityAgent';
import { enrichNewLeads } from '../lib/autoEnrichCompanies';
import { readTechStacks } from '../lib/techStackLookups';
import { resolveNewsLinks, findStory } from '../lib/newsArticle';
import { checkCompany } from '../lib/companyMatch';
import { techCompanyReason, softwareCompanyReason, extendedSoftwareReason, IT_SERVICES_LINKEDIN_INDUSTRY } from '../lib/techCompany';
import { jobAdvertReason } from '../lib/jobAdvert';
import { findRfpDeadline } from '../lib/rfpDeadline';
import { findRfpFee } from '../lib/rfpFee';
import { rfpServiceFromTitle, rfpIntentFor } from '../lib/rfpService';
import { isFederalRfp } from '../lib/federalRfp';
// The services a job posting can be a lead for: IT Staffing / Extended Team (2026-12-03).
import { HIRING_LOBS } from '../lib/searchValidation';
import { noAgencyNotice } from '../lib/agencyNotice';
import { clearanceRequirement } from '../lib/clearance';
import { policyRequestReason } from '../lib/policyRequest';
import { indianNewsReason } from '../lib/indianNews';
import { LOB_SERVICES } from '../config/lobServices';
import { NETSUITE_TITLE, analyseNetSuiteJob, netsuiteIntent } from '../lib/netsuiteHiring';
import { netsuiteRelationship, rememberNetSuiteProvider, netsuiteProviderKeys, removeNetSuiteProviders } from '../lib/netsuiteRelationship';
import { cleanJobTitle, hiringIntent } from '../lib/jobIntent';
import { ATS_HOST, atsPosting, isAtsUrl } from '../lib/atsPostings';
import { dismissedKeys } from '../lib/dismissedLeads';
import { onlyExpired } from '../lib/notRelevant';
import { linkedInIntent } from '../lib/askIntent';
import { fetchApifyLinkedIn } from '../lib/apifyLinkedIn';
import { jobSearchRunning } from '../lib/scanRuns';
import { linkedInTurn } from '../lib/linkedinTurns';
import { deleteOldVisits } from '../lib/visitRetention';
import { allLeads, allLeadKeys, highestScoreFirst } from '../lib/allLeads';
import { fetchAmzurJobSearch, rememberBoards, NAME as AMZUR_JOB_SEARCH, PROVIDER as AMZUR_JOB_SEARCH_PROVIDER } from '../lib/amzurJobSearch';
import { aiCompanyIndustry } from '../lib/companyIndustryAi';
import { openItRoles, findCareersBoard } from '../lib/jobBoard';
import { outsideTeamWording, outsideTeamIntent, itJob, jobAd, sellsItServices, workableIndia } from '../lib/outsideTeam';
import { fundingFromHeadline, itJobs, skillsFromJobs, servicesForRoles, MIN_FUNDED_IT_ROLES } from '../lib/fundedCompanies';
import { matchLob, inferLob } from '../lib/lineOfBusiness';
import { isJobOpen, jobApiUrl } from '../lib/jobStatus';
import { classifyVendorIntent, headlineShowsVendorChosen } from '../lib/vendorIntent';
import { largeEnterpriseReason } from '../lib/largeEnterprise';
import { checkIcp } from '../lib/icp';
// Competitors are never leads (config/competitors.json). The Competitors group
// (switching posts, competitor clients) was removed on 2026-12-03: no leads, paid searches.
import { competitorKeys } from '../lib/competitors';
import { appointmentFromHeadline, acquisitionFromHeadline, INVESTMENT_FIRM, RECHECK_DAYS, stillRemembered, rememberedReason } from '../lib/triggerEvents';

// Healthcare-targeted searches keep results from any of the health industries.
const HEALTH_INDUSTRIES = ['Healthcare', 'Pharma & Life Sciences', 'Medical Devices & Diagnostics'];

// VB6 and Oracle Forms named in a job posting (Amzur modernization landing pages, 2026-12-07).
const LEGACY_TECH = [
  ['Oracle Forms', /\boracle\s+forms\b/i],
  ['VB6', /\b(vb6|vb 6(\.0)?|visual basic 6(\.0)?)\b/i],
];
const legacyTechOf = (text) => LEGACY_TECH.filter(([, pattern]) => pattern.test(text)).map(([name]) => name).join(' and ') || null;

// The open-call phrases every RFP search is combined with.
const OPEN_CALL_TERMS = '(RFP OR RFQ OR RFI OR tender OR "request for proposals" OR "seeks proposals" OR "invites bids")';

// Words that mark a LinkedIn post as not a buying request.
// Kept short: Google ignores words past 32, and the LinkedIn filters already
// drop job ads, adverts and announcements on the full post.
const LINKEDIN_EXCLUDE = ' -hiring -jobs -"open to work" -webinar';

// Searches for genuine buying intent, tagged with the line of business (LOB)
// and Amzur service each one feeds. Every LOB on the dashboard needs at least
// one search here, or it can never receive leads. Press, news and RFP results
// only count when the buyer is still looking for a provider (open RFP / RFQ /
// RFI / tender, seeking a partner): announcements of a vendor already selected,
// contracts awarded, partnerships and go-lives are dropped by lib/vendorIntent.js.
//
// "looking to connect with" / "looking to partner with" are in the LinkedIn asks
// for every service (user, 2026-12-08, after "Factor4 is looking to connect with a
// software development company" was found four weeks late).
const SEARCHES = [
  // ---- Job postings (paid web search) ----
  // A job posting is a hiring signal, not a requirement for a service
  // (decided 2026-12-03): it is only an IT Staffing or Extended Team lead.
  // ERP, Cloud, AI, Process Automation and the other services come from real
  // requirements (RFPs, LinkedIn asks, website enquiries, trigger events).
  // One exception: NetSuite hiring signals (lib/netsuiteHiring.js), jobs whose
  // title names NetSuite / SuiteScript / SuiteCloud, filed under NetSuite ERP
  // and labelled as a hiring signal, not a confirmed requirement.
  {
    // Brackets keep the site: filter: without them Google reads one long OR
    // and returns Oracle's SuiteScript docs (test scan, 2026-12-03).
    // More job sites and consultant titles (user, 2026-12-16, "consultant ... job
    // ads"): Google returned about 6 results a run here, so the extra sites fill
    // the empty places without pushing out Greenhouse / Lever. Same credit count.
    query: '(site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com OR site:apply.workable.com OR site:myworkdayjobs.com) ("NetSuite Consultant" OR "NetSuite Functional Consultant" OR "NetSuite Technical Consultant" OR "NetSuite Administrator" OR "NetSuite Developer" OR "NetSuite Analyst" OR "NetSuite Architect" OR "NetSuite Manager")',
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'NetSuite hiring signal',
    prefer: 'serper', // Exa found nothing here; back on Serper (Google) 2026-12-15
  },
  {
    query: '(site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com OR site:apply.workable.com OR site:myworkdayjobs.com) ("SuiteScript Developer" OR "SuiteCloud Developer" OR "NetSuite Implementation" OR "NetSuite Integration" OR "NetSuite Project Manager" OR "NetSuite Data Migration" OR "NetSuite Specialist")',
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'NetSuite hiring signal (implementation, integration, development)',
    prefer: 'serper', // Exa found nothing here; back on Serper (Google) 2026-12-15
  },
  // Extended Team job-board searches removed (user, 2026-12-13: "what is the
  // point of fetching them if those are direct hires"): companies hiring 3+ IT
  // people as their own employees were a cold prospect list, not demand (of 25
  // live, 1 showed any outside help, and it was an agency). Extended Team
  // opportunities now come from LinkedIn asks, and from job boards only when the
  // postings show outside help (contract roles, staffing-vendor wording):
  // teamOutsideHelp in lib/hiringSignals.js.
  //
  // Extended Team from job ads that name outside developers (user, 2026-12-14:
  // "other industries like manufacturing, healthcare and other non IT industries
  // which need help from companies like amzur for dedicated team"). The ad itself
  // is the sign of outside help: "manage relationships with vendors and outsourced
  // development partners" (Advanced Health Services). lib/outsideTeam.js reads the
  // whole ad and keeps the quote; software and IT firms are skipped as for every
  // Extended Team lead. No industry words: they add nothing (the tests of
  // 2026-12-14 gave hardware and pharma jobs) and the rules already say any
  // industry but software. Serper only (exact phrases), the past month, because a
  // month holds fewer than 10 such ads: 2 credits a day. Not "external developers":
  // those were the users of a developer platform (Perplexity, Gusto, OpenMined).
  {
    query: '(site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com OR site:apply.workable.com OR site:jobs.workable.com) ("offshore team" OR "offshore developers" OR "offshore development" OR "outsourced development" OR "external development" OR "development vendors") (intitle:software OR intitle:technology OR intitle:engineering OR intitle:applications OR intitle:IT)',
    lob: 'Extended',
    service: 'Extended Team',
    requireOutsideTeam: true,
    intent: 'Job ad names outside developers (Greenhouse, Lever, Ashby, Workable)',
    prefer: 'serper',
    recentDays: 30,
  },
  {
    query: '(site:myworkdayjobs.com OR site:jobs.smartrecruiters.com OR site:icims.com OR site:jobs.jobvite.com OR site:ats.rippling.com) ("offshore team" OR "offshore developers" OR "offshore development" OR "outsourced development" OR "external development" OR "development vendors") (intitle:software OR intitle:technology OR intitle:applications OR intitle:IT OR intitle:data)',
    lob: 'Extended',
    service: 'Extended Team',
    requireOutsideTeam: true,
    intent: 'Job ad names outside developers (Workday, SmartRecruiters, iCIMS and other job sites)',
    prefer: 'serper',
    recentDays: 30,
  },
  // The VB6 / Oracle Forms job-ad search was removed (user, 2026-12-16): job ads
  // only count for IT Staffing, Extended Team and NetSuite titles, so nothing it
  // found could reach the dashboard. Legacy needs come from LinkedIn asks.
  // IT Staffing: companies hiring IT people on contract need contractors.
  // Only contract job titles are kept (requireContractRole), so "government
  // contractor" or "permanent contract" elsewhere in the ad doesn't count.
  // IT Staffing is contract technical roles only (2026-12-10, below).
  // Forward Deployed Engineers (user, 2026-12-07: "fetch the opportunities
  // where people are hiring Forward Deployed Engineers in software"): software /
  // AI companies hiring engineers to build and deploy their product at
  // customers. Many are on Ashby boards. In the USA filed as IT Staffing (a
  // single FDE opening is one person, user, 2026-12-07), which since
  // 2026-12-10 keeps only contract roles, so full-time US FDEs are skipped. In Europe, where Amzur doesn't do IT Staffing, an
  // Extended Team (user, 2026-12-07: "allow FDE roles in Europe as Extended
  // Team"). The lead page suggests a service for each of the company's other
  // open IT roles (web lib/rolePitch.ts). Only FDE job titles are kept;
  // hardware / defence FDEs are dropped by the usual IT-role and defence checks.
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com ("Forward Deployed Engineer" OR "Forward Deployed Software Engineer" OR "Forward Deployed AI Engineer")',
    lob: 'Staffing',
    service: 'IT Staffing',
    requireJobTitle: 'forward deployed',
    intent: 'Hiring a Forward Deployed Engineer',
    // The first region is assumed when the location is unknown.
    requireRegion: ['USA', 'Europe', 'Canada'],
    regionLobs: { USA: 'Staffing', Canada: 'Staffing', Europe: 'Extended' },
    allowUnknownRegion: true,
    prefer: 'exa', // Exa first, Serper the fallback (2026-12-13)
    recentDays: 7,
  },
  // IT Staffing is contract roles only (user, 2026-12-10: "no more full time
  // jobs"): US end clients hiring technical people on contract or
  // contract-to-hire. staffingPosting keeps a posting only when its title, job
  // type or text says contract ("Government contractor" boilerplate doesn't
  // count); consultancies and staffing firms are skipped as usual.
  // Salesforce / ServiceNow / Microsoft Fabric people (user, 2026-12-09) were
  // searched for contract or full-time in nine searches a day (Greenhouse,
  // Lever, Ashby, Workday, SmartRecruiters, Workable, Breezy, JazzHR, Jobvite,
  // iCIMS); now that full-time roles are out, two contract searches cover
  // them. Contract platform roles are mostly posted by agencies: a month of
  // results on 2026-12-10 had one end client (Lean Layer). Each posting's
  // employer, date, location and description come from the site's public API
  // or page data (lib/atsPostings.js). Brave returns nothing for site:
  // searches (2026-12-09), so these stay on Google. Two searches a day for
  // the platforms (the stack searches are below).
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire" OR "contract to hire") (Salesforce OR ServiceNow OR "Microsoft Fabric" OR Databricks)',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring Salesforce / ServiceNow / Fabric / Databricks contractors (Greenhouse, Lever, Ashby)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  // Rippling and Oracle Recruiting Cloud joined this search (user, 2026-12-11,
  // approved adding them): on their own, a month of Google results held 0
  // Rippling and 1 Oracle contract posting (non-IT, Kenya), not worth a paid
  // search, so they share this one at no extra cost. BambooHR: Google lists
  // almost no company BambooHR job pages, so it isn't searched.
  {
    query: 'site:myworkdayjobs.com OR site:jobs.smartrecruiters.com OR site:apply.workable.com OR site:icims.com OR site:jobs.jobvite.com OR site:breezy.hr OR site:applytojob.com OR site:ats.rippling.com OR site:oraclecloud.com (intitle:contract OR intitle:contractor OR "contract-to-hire") ("Salesforce Developer" OR "Salesforce Administrator" OR "Salesforce Engineer" OR "Salesforce Architect" OR "ServiceNow Developer" OR "ServiceNow Administrator" OR "ServiceNow Engineer" OR "Microsoft Fabric" OR Databricks)',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring Salesforce / ServiceNow / Fabric / Databricks contractors (Workday, Rippling, Oracle and other job sites)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  // Other technical roles on contract (user, 2026-12-10: "we can fetch all
  // the technical roles which we fetched before for fulltime now we can fetch
  // for contract roles", IT Staffing only), and the rest of Amzur's product
  // engineering stack (user, 2026-12-10: "we can add other tech stack roles as
  // well, which are present on digital engineering amzur web page": React,
  // Next.js, Node.js, Python, AWS, Azure, Kubernetes, PostgreSQL / MongoDB,
  // OpenAI / Gemini / Claude / RAG, Playwright; see STACK_WORD in
  // lib/staffing.js). Four searches grouped by stack, about 120 Serper credits
  // a month. Contract roles posted by end clients are rare: a month of results
  // on 2026-12-10 gave a handful, most outside the USA. Greenhouse, Lever and
  // Ashby only: on Workday and the other sites the same search returned
  // finance and aerospace jobs.
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire" OR "contract to hire") ("Software Engineer" OR "Java Developer" OR ".NET Developer" OR "Python Developer" OR "Full Stack Engineer" OR "Full Stack Developer")',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring technical contractors (software, Java, .NET, Python, full stack)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire" OR "contract to hire") ("React Developer" OR "Frontend Engineer" OR "Node.js Developer" OR "Next.js" OR "Mobile Developer" OR "iOS Developer" OR "Android Developer")',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring technical contractors (React, Next.js, Node.js, mobile)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire" OR "contract to hire") ("Data Engineer" OR "AI Engineer" OR "LLM Engineer" OR "Machine Learning Engineer" OR "QA Engineer" OR "Test Automation Engineer" OR SDET)',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring technical contractors (data, AI / LLM, QA / test automation)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire" OR "contract to hire") ("DevOps Engineer" OR "Cloud Engineer" OR "AWS Engineer" OR "Azure Engineer" OR "Kubernetes Engineer" OR "Database Engineer" OR "Business Analyst" OR "IT Project Manager")',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring technical contractors (DevOps, AWS / Azure, Kubernetes, databases, BA / PM)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  // The rest of the IT Staffing slide's skill families (user, 2026-12-11, "we
  // can add all the tech roles which are hiring for contract and contract to
  // hire staffing", with the slide "Focused expertise, not a claim to cover
  // everything"): data platforms, integration, and enterprise application
  // specialists (Dynamics 365, Workday, Oracle; not SAP). Databricks joined the
  // Fabric searches above. Two searches a day, about 60 Serper credits a month.
  // Tested 2026-12-11: contract integration / enterprise-app roles from end
  // clients are rare (the longer query returned 0; on Workday / SmartRecruiters
  // the hits were Lifted, an Upwork company, and staffing firms), so prune the
  // second search if it still finds nothing.
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire" OR "contract to hire") (Snowflake OR "ETL Developer" OR "BI Developer" OR "Power BI" OR Tableau OR "Data Architect" OR "Analytics Engineer" OR dbt)',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring technical contractors (data platforms: Snowflake, ETL, BI / Power BI, data architects)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire") ("Integration Engineer" OR "Integration Developer" OR MuleSoft OR Boomi OR "Dynamics 365" OR Workday OR "Oracle Fusion")',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring technical contractors (integration, Dynamics 365, Workday, Oracle)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  // The rest of Amzur's IT job ad (user, 2026-12-11: ".Net & JAVA, ETL,
  // SharePoint, Ruby on Rails, Python, ServiceNow, DevOps, Cybersecurity
  // Analysis, ERP business system analysis, Identity and Access Management,
  // Enterprise Data architecture"; the others were already searched).
  // Cybersecurity analysts and IAM are IT Staffing only (user chose "staffing
  // only"; securityStaffingRole in lib/staffing.js). One search a day, about 30
  // Serper credits a month.
  {
    query: 'site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire") (SharePoint OR "Ruby on Rails" OR "Business Systems Analyst" OR "Identity and Access" OR IAM OR Okta OR SailPoint OR CyberArk OR "Security Analyst")',
    lob: 'Staffing',
    service: 'IT Staffing',
    intent: 'Hiring technical contractors (SharePoint, Ruby on Rails, ERP business systems analysts, cybersecurity analysts, IAM)',
    requireRegion: ['USA', 'Canada'], // IT Staffing is USA and Canada only (Canada since 2026-12-16)
    allowUnknownRegion: true,
    prefer: 'serper', // Google: Exa ignores intitle:contract and returned full-time jobs (back on Serper 2026-12-15)
    recentDays: 7,
  },
  // ---- Open RFPs / RFQs / RFIs on the web (paid web search) ----
  // Stopped on 2026-12-11 and brought back on 2026-12-17 (user: "add the RFPs
  // back"), with the Exa, Starbridge, Google News and Texas searches below.
  {
    query: '"request for proposals" OR RFP OR RFQ ERP OR NetSuite implementation (2026 OR 2027) proposals due -awarded',
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'Open RFP for ERP / NetSuite',
  },
  {
    query: '"request for proposals" OR RFP OR RFQ "cloud migration" OR "cloud services" OR "managed services" OR AWS OR Azure (2026 OR 2027) proposals due -awarded',
    lob: 'Cloud',
    service: 'Cloud & Managed Services',
    intent: 'Open RFP for cloud services',
  },
  {
    query: '"request for proposals" OR RFP OR RFQ "software development" OR "application development" OR "mobile app" OR "web portal" (2026 OR 2027) proposals due -awarded',
    lob: 'Application Development',
    service: 'Application Development',
    intent: 'Open RFP for software development',
  },
  {
    query: '"request for proposals" OR RFP OR RFI "legacy system" OR modernization OR "system replacement" OR mainframe OR "Oracle Forms" OR VB6 (2026 OR 2027) proposals due -awarded',
    lob: 'Legacy Modernization',
    service: 'Legacy Modernization',
    intent: 'Open RFP for legacy modernization',
  },
  {
    query: '"request for proposals" OR RFP OR RFI "process automation" OR RPA OR "AI solution" OR "machine learning" OR "data analytics" (2026 OR 2027) proposals due -awarded',
    lob: 'auto',
    intent: 'Open RFP for automation / AI / data',
  },
  // The same RFPs on Exa (user, 2026-12-10), in plain English, which Exa reads
  // by meaning: it finds current RFPs on bid sites (BidNet, TechBids, Bidscope,
  // LightRFP, Starbridge) and in newspaper public notices that the Google /
  // Tavily searches miss (Durham County's ERP implementation partner RFP,
  // Rhode Island DPUC's custom software system). Five searches a day, about
  // $1 of Exa's free $10 monthly credit; capped in lib/searchProviders.js.
  ...[
    ['an ERP or NetSuite system implementation partner', 'ERP', 'ERP'],
    ['custom software or web / mobile application development', 'Application Development', 'software development'],
    ['cloud migration, cloud hosting or managed IT services', 'Cloud', 'cloud / managed services'],
    ['data analytics, AI or business process automation', 'auto', 'AI / data / automation'],
    ['modernizing or replacing a legacy system', 'Legacy Modernization', 'legacy modernization'],
  ].map(([need, lob, label]) => ({
    query: `Request for proposals (RFP) seeking a vendor for ${need}, proposals due soon`,
    lob,
    ...(lob === 'auto' ? {} : { service: lob }),
    intent: `Open RFP for ${label} (Exa)`,
    only: 'exa',
    recentDays: 14,
  })),
  // Public healthcare RFPs (user, 2026-12-08): public hospitals, health
  // departments and health districts publish RFPs on listing sites such as
  // Starbridge, not in the news, so the Google News hospital search found none.
  // Software, integration, data, cloud and ERP work; buying an EHR / EMR product
  // is left out (Amzur doesn't sell one). Once a day on Google (Serper), about
  // 30 searches a month. Private hospitals and manufacturers rarely publish RFPs:
  // their needs come through the LinkedIn and news searches.
  {
    // Starbridge only: HigherGov results were mostly contract records and company
    // profiles (tested 2026-12-08). "2027" keeps to current solicitations.
    query: 'site:starbridge.ai/rfp (hospital OR "hospital district" OR "health district" OR "public health" OR "health department") (integration OR "patient portal" OR "data warehouse" OR "software development" OR software OR ERP OR cloud) -"EHR system" -"EMR solution" 2027',
    lob: 'auto',
    intent: 'Open public healthcare RFP (software, integration, data, cloud, ERP)',
    prefer: 'serper',
    anyDate: true,
  },
  // LinkedIn posts where someone has a requirement and asks for a provider:
  // buying language ("can anyone recommend", "looking for a vendor", "looking
  // for a team to build", "seeking proposals") together with an Amzur service,
  // excluding job ads, events, announcements and vendors talking about
  // themselves. Only public, search-indexed posts are found (no LinkedIn login).
  // Run on Google (Serper) first, which honours the quotes, ORs and exclusions;
  // every post is still checked on its full text before it becomes a lead.
  {
    kind: 'linkedin',
    depth: 'basic',
    // NetSuite / ERP recommendations
    query: 'site:linkedin.com/posts ("looking to connect with" OR "looking to partner with" OR "can anyone recommend" OR "looking for recommendations" OR "seeking recommendations" OR "any recommendations for") (NetSuite OR ERP)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Asked on LinkedIn for a NetSuite / ERP partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // ERP selection
    query: 'site:linkedin.com/posts ("looking for an ERP" OR "evaluating ERP" OR "selecting an ERP" OR "choosing an ERP" OR "ERP implementation partner" OR "NetSuite implementation partner")' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Choosing an ERP and asking on LinkedIn',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // How buyers actually ask for a builder: "Looking for recommendations for a
    // custom EMR dev company ... Who do you have top of mind?" (Phil Vella,
    // telehealth, 2026-12-02: marked a good lead).
    query: 'site:linkedin.com/posts ("looking for recommendations" OR "can anyone recommend" OR "any recommendations for" OR "who do you recommend" OR "who would you recommend" OR "top of mind") ("dev company" OR "dev team" OR "dev partner" OR "dev agency" OR "development firm" OR "development team" OR "custom software")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for a development company',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    twiceADay: true,
    // Custom builds in Amzur's priority industries (healthcare, insurance, logistics, fintech).
    query: 'site:linkedin.com/posts ("looking for recommendations" OR "can anyone recommend" OR "any recommendations for" OR "looking for a" OR "who do you recommend") (EMR OR EHR OR telehealth OR "patient portal" OR HIPAA OR insurtech OR "claims system" OR "logistics platform" OR "fintech app") ("dev company" OR "development company" OR developer OR "development partner" OR "build")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for a custom build in a priority industry',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    twiceADay: true,
    // Outgrown or end-of-support ERP: QuickBooks, Dynamics GP (SAP searches dropped 2026-12-07: not an Amzur service).
    query: 'site:linkedin.com/posts ("outgrown QuickBooks" OR "outgrowing QuickBooks" OR "moving off QuickBooks" OR "replace QuickBooks" OR "Dynamics GP") ("looking for" OR recommend OR partner OR consultant)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Asked on LinkedIn for help moving off an old or outgrown ERP',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    twiceADay: true,
    // E-invoicing rules (UAE and several EU countries, 2026-2028) force ERP changes.
    query: 'site:linkedin.com/posts ("e-invoicing" OR "e-invoice" OR "electronic invoicing") (ERP OR NetSuite) ("looking for" OR recommend OR partner OR consultant) (UAE OR Dubai OR "Abu Dhabi" OR Germany OR Belgium OR France OR Poland OR Netherlands)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Asked on LinkedIn for ERP help with e-invoicing rules (UAE / Europe)',
  },
  // amzur.com services without their own search yet (2026-12-02): MVP /
  // product engineering, cloud-native / AWS / cloud migration, computer vision
  // and ML, managed infrastructure (MSP), managed testing (QA), and NetSuite
  // integration / data migration / customization / support / SuiteApps.
  // Once a day: niche asks are rarely posted.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "any recommendations") ("build our MVP" OR "MVP development" OR "build an MVP" OR "product engineering partner" OR "development partner for our SaaS")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for MVP / product engineering',
    twiceADay: true,
  },
  // Software Solutions phrases from amzur.com/software-solutions/ not covered
  // above (added 2026-12-03): software product development, MVP, custom
  // business applications and application modernization. Once a day.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "seeking" OR "need" OR "can anyone recommend") ("software product development" OR "product development company" OR "product development outsourcing" OR "SaaS product development" OR "managed product team" OR "product engineering services")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for software product development',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "need" OR "seeking" OR "can anyone recommend") ("SaaS MVP" OR "build the first version" OR "prototype to production" OR "proof of concept to production" OR "production-ready MVP" OR "MVP development company")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for MVP development',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "need" OR "seeking" OR "can anyone recommend") ("customer portal development" OR "partner portal development" OR "custom business application" OR "internal business application" OR "custom workflow application" OR "API development company")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for a custom business application',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "planning" OR "seeking" OR "need help" OR "can anyone recommend") ("monolith to microservices" OR "legacy code refactoring" OR "application reengineering" OR "re-architect our" OR "rewrite our legacy" OR "legacy application modernization")' + LINKEDIN_EXCLUDE,
    lob: 'Legacy Modernization',
    intent: 'Asked on LinkedIn for application modernization',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "any recommendations") ("AWS partner" OR "AWS consultant" OR "cloud migration partner" OR "migrate to AWS" OR "migrate to Azure" OR "cloud-native" OR serverless)' + LINKEDIN_EXCLUDE,
    lob: 'Cloud',
    intent: 'Asked on LinkedIn for AWS / cloud migration / cloud-native help',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "looking to connect with" OR "looking to partner with" OR "can anyone recommend" OR "any recommendations") ("managed service provider" OR "managed IT" OR "IT support partner" OR "QA partner" OR "testing partner" OR "QA outsourcing" OR "test automation partner")' + LINKEDIN_EXCLUDE,
    lob: 'Cloud',
    intent: 'Asked on LinkedIn for managed IT / QA testing services',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "any recommendations") ("computer vision" OR "machine learning" OR "deep learning" OR "AI consultant" OR "AI strategy") (partner OR company OR consultant OR team)' + LINKEDIN_EXCLUDE,
    lob: 'AI',
    intent: 'Asked on LinkedIn for computer vision / ML / AI strategy help',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations") ("NetSuite integration" OR "NetSuite data migration" OR "NetSuite developer" OR SuiteScript OR SuiteApp OR "NetSuite support partner")' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'Asked on LinkedIn for NetSuite integration / migration / development',
    twiceADay: true,
  },
  // In ERP buyers' own words (2026 MQL sheet): companies outgrowing
  // QuickBooks / Tally / Zoho / spreadsheets, and NetSuite users who need
  // help (WMS, AP automation, OneWorld, approvals, reports).
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("outgrown QuickBooks" OR "outgrowing QuickBooks" OR "moving off QuickBooks" OR "replace QuickBooks" OR "migrating from QuickBooks" OR "moving from Tally" OR "replace Zoho Books" OR "outgrown spreadsheets") (ERP OR NetSuite)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Outgrowing QuickBooks / Tally / spreadsheets and looking at ERP',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations") NetSuite (WMS OR warehouse OR "AP automation" OR "3-way match" OR OneWorld OR "approval workflow" OR "custom report" OR consultant OR customization)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'NetSuite user asking on LinkedIn for NetSuite help',
  },
  // Anyone asking for a NetSuite consultant, or hiring one (user, 2026-12-16:
  // "whoever is asking for NetSuite consulting and a consultant, as well as job
  // ads"). No -hiring / -jobs here: a company's own "we're hiring a NetSuite
  // consultant" post is wanted; recruiters', staffing firms' and NetSuite firms'
  // posts are dropped by RECRUITER_POST in lib/linkedinFilters.js. Runs 4 times
  // a day (lib/linkedinTurns.js).
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("NetSuite consultant" OR "NetSuite consulting" OR "NetSuite functional consultant" OR "NetSuite technical consultant" OR "NetSuite freelancer" OR "NetSuite contractor" OR "NetSuite expert") ("looking for" OR "need" OR "seeking" OR "hiring" OR "recommend") -"open to work" -webinar',
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'Asked on LinkedIn for a NetSuite consultant',
  },
  // Stated needs matching the problems Amzur's case studies solved (user,
  // 2026-12-16: "we should not add any job ads, we should search for solution
  // requirement"). Twice a day each (lib/linkedinTurns.js).
  // Ashley Stewart: a JDA ERP on AS/400 with no vendor support path.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations" OR "looking to partner with") ("AS/400" OR AS400 OR iSeries OR "JDA") (ERP OR NetSuite OR replace OR migrate OR modernize)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'Asked on LinkedIn for help moving off an AS/400 / JDA system',
    twiceADay: true,
  },
  // CRA (Kronos, RF Smart) and Kahwa Coffee (FOCUS POS): systems re-keyed by hand into NetSuite.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations") NetSuite ("POS integration" OR "point of sale" OR Kronos OR UKG OR "RF Smart" OR "integrate with")' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'Asked on LinkedIn for a NetSuite integration (POS, time clock, warehouse)',
    twiceADay: true,
  },
  // The storm-shutter manufacturer: quotes priced in Excel across 250K variants.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations") (CPQ OR "configure price quote" OR "quoting tool" OR "quoting software" OR "quotes in Excel") (manufacturer OR manufacturing OR NetSuite OR ERP)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'Asked on LinkedIn for quoting / CPQ help',
    twiceADay: true,
  },
  // The P&C insurer's failed vendor implementation; AMT's NetSuite used far below its potential.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations") ("NetSuite rescue" OR "failed implementation" OR "implementation went wrong" OR "re-implementation" OR "NetSuite optimization" OR "NetSuite health check" OR "NetSuite support")' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    service: 'NetSuite & ERP Services',
    intent: 'Asked on LinkedIn to fix a struggling ERP / NetSuite',
    twiceADay: true,
  },
  // The inventory-software and investment-platform clients: off Elastic Beanstalk, slow manual releases.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations") ("Elastic Beanstalk" OR "off Heroku" OR "from Heroku" OR containerize OR "CI/CD pipeline" OR "DevOps partner" OR "DevOps consultant")' + LINKEDIN_EXCLUDE,
    lob: 'Cloud',
    intent: 'Asked on LinkedIn for cloud / DevOps help (Beanstalk, Heroku, CI/CD)',
    twiceADay: true,
  },
  // The HVAC dispatcher, the produce inspection and the content moderation AI case studies.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations") ("technician dispatch" OR "dispatch optimization" OR "field service scheduling" OR "visual inspection" OR "quality inspection" OR "content moderation") (AI OR "machine learning" OR automate)' + LINKEDIN_EXCLUDE,
    lob: 'AI',
    intent: 'Asked on LinkedIn for AI dispatch / inspection / moderation',
    twiceADay: true,
  },
  // Priority industries without LinkedIn asks of their own (user, 2026-12-08:
  // "Do Linkedin search also for these industries as well"): distributors and
  // wholesalers (ERP / warehouse / inventory), and banks, credit unions, lenders
  // and fintechs (core systems, software, data, automation). Once a day.
  {
    kind: 'linkedin',
    depth: 'basic',
    twiceADay: true,
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "any recommendations" OR "looking to connect with" OR "looking to partner with") (distributor OR wholesaler OR "wholesale distribution" OR "distribution business") (ERP OR NetSuite OR WMS OR "warehouse management" OR "inventory management" OR EDI OR "order management")' + LINKEDIN_EXCLUDE,
    lob: 'auto',
    intent: 'Distributor / wholesaler asked on LinkedIn for ERP, warehouse or inventory help',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    twiceADay: true,
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "looking to connect with" OR "looking to partner with") (bank OR "credit union" OR fintech OR lender OR "wealth management") ("core banking" OR "loan origination" OR "digital banking" OR "software development" OR "development partner" OR automation OR "data platform" OR "legacy modernization")' + LINKEDIN_EXCLUDE,
    lob: 'auto',
    intent: 'Bank / credit union / fintech asked on LinkedIn for software, data or automation help',
  },
  // Africa (NetSuite ERP only; tier 1 countries). Few such posts are indexed,
  // so these run twice a day, not 4 times (twiceADay).
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("South Africa" OR Johannesburg OR Nigeria OR Lagos) ("looking for" OR "can anyone recommend" OR recommendations) (NetSuite OR ERP)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Asked on LinkedIn for an ERP / NetSuite partner in South Africa / Nigeria',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts (Kenya OR Nairobi OR Egypt OR Cairo) ("looking for" OR "can anyone recommend" OR recommendations) (NetSuite OR ERP)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Asked on LinkedIn for an ERP / NetSuite partner in Kenya / Egypt',
    twiceADay: true,
  },
  {
    // East Africa's own ERP needs (2026 MQL sheet): eTIMS / KRA e-invoicing,
    // M-Pesa reconciliation, multi-country (Kenya, Uganda, Tanzania).
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts (Kenya OR Nairobi OR Uganda OR Tanzania) (eTIMS OR "KRA integration" OR "M-Pesa reconciliation" OR "outgrown QuickBooks" OR "replace Tally") (ERP OR NetSuite OR system OR software)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'East African company with eTIMS / M-Pesa / ERP needs',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // CRM implementation
    query: 'site:linkedin.com/posts ("can anyone recommend" OR "looking for recommendations" OR "any recommendations for") (CRM OR HubSpot) (implementation OR integration OR partner OR consultant)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Asked on LinkedIn for a CRM implementation partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Cloud migration
    query: 'site:linkedin.com/posts ("looking to connect with" OR "looking to partner with" OR "can anyone recommend" OR "looking for recommendations" OR "seeking recommendations" OR "looking for a partner" OR "need help") ("cloud migration" OR "migrate to AWS" OR "migrate to Azure" OR "AWS partner" OR "Azure partner")' + LINKEDIN_EXCLUDE,
    lob: 'Cloud',
    intent: 'Asked on LinkedIn for a cloud partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Development firm
    query: 'site:linkedin.com/posts ("can anyone recommend" OR "looking for recommendations" OR "seeking recommendations" OR "any recommendations for") ("software development company" OR "app development company" OR "development agency" OR "development partner" OR "dev shop")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for a development partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Mobile / app development (Android, Flutter, app agencies)
    query: 'site:linkedin.com/posts ("looking for" OR "looking to connect with" OR "looking to partner with" OR "can anyone recommend" OR "any recommendations for" OR "looking for recommendations") ("mobile app development" OR "mobile application development" OR "android app development" OR "Flutter app development" OR "app development agency" OR "app development company")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for a mobile / app development partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Custom software / web application development
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "any recommendations for" OR "looking for recommendations") ("custom software development" OR "software development partner" OR "web application development" OR "application development partner" OR "software development company")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for custom software development',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // NetSuite nearshore / offshore support
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "any recommendations") NetSuite (nearshore OR offshore)' + LINKEDIN_EXCLUDE,
    lob: 'ERP',
    intent: 'Asked on LinkedIn for nearshore / offshore NetSuite support',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // App modernization / hyperautomation (service line from the post)
    query: 'site:linkedin.com/posts ("looking for" OR "can anyone recommend" OR "need help" OR "any recommendations") ("app modernization" OR "application modernization" OR hyperautomation OR "hyper automation")' + LINKEDIN_EXCLUDE,
    lob: 'auto',
    intent: 'Asked on LinkedIn for app modernization / hyperautomation',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Build a product
    query: 'site:linkedin.com/posts ("looking for a team to build" OR "looking for an agency to build" OR "looking for a developer to build" OR "need someone to build" OR "looking for a tech partner to")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Looking on LinkedIn for a team to build a product',
  },
  // The general search above fills its 10 results with older posts, so new
  // ones (e.g. "Looking for a Professional Software Development Company!")
  // need narrower searches of their own.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for a software development company" OR "looking for a professional software" OR "looking for a development company" OR "looking for a software company" OR "need a software development company" OR "seeking a software development company")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Asked on LinkedIn for a software development company',
  },
  // "Looking for Recommendations (AI & Software Development Companies)" (user's
  // example, 2026-12-03): plural "companies" and AI development partners.
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking for recommendations" OR "can anyone recommend" OR "any recommendations" OR "please recommend") ("AI development company" OR "AI development companies" OR "software development companies" OR "AI development partner" OR "AI agency" OR "AI solutions company" OR "AI and software development")' + LINKEDIN_EXCLUDE,
    lob: 'AI',
    intent: 'Asked on LinkedIn for AI / software development companies',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("looking to connect with" OR "looking to partner with" OR "looking for a reliable" OR "looking for an experienced" OR "looking for a professional") ("software development company" OR "development company" OR "technology partner" OR "development partner")' + LINKEDIN_EXCLUDE,
    lob: 'Application Development',
    intent: 'Looking on LinkedIn to connect with a development company',
    // Google's past-week window surfaces new posts this search misses over a month.
    recentDays: 7,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // The plural phrases are other IT firms asking for delivery partners (user, 2026-12-14, Zenesys).
    query: 'site:linkedin.com/posts ("looking for a technology partner" OR "looking for a tech partner" OR "seeking a technology partner" OR "need a technology partner" OR "looking for a software partner" OR "looking for technology partners" OR "looking for delivery partners" OR "looking for development partners" OR "AI engineering partners")' + LINKEDIN_EXCLUDE,
    lob: 'auto',
    intent: 'Asked on LinkedIn for a technology partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Process automation (AI asks have their own search below)
    query: 'site:linkedin.com/posts ("looking to connect with" OR "looking to partner with" OR "can anyone recommend" OR "looking for recommendations" OR "looking for a partner to" OR "need help") ("automate our" OR "process automation" OR RPA OR "workflow automation" OR UiPath OR "Power Automate")' + LINKEDIN_EXCLUDE,
    lob: 'Process Automation',
    intent: 'Asked on LinkedIn for a process automation partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // AI implementation / integration / automation / support
    query: 'site:linkedin.com/posts ("looking for" OR "looking to connect with" OR "looking to partner with" OR "can anyone recommend" OR "any recommendations" OR "need help") ("AI implementation" OR "AI integration" OR "AI automation" OR "AI consultant" OR "AI agency" OR "AI development partner" OR "implement AI")' + LINKEDIN_EXCLUDE,
    lob: 'AI',
    intent: 'Asked on LinkedIn for AI implementation / integration',
  },
  {
    // Moving a current system or process to AI automation (user, 2026-12-17). In a
    // month-long preview the broad wording ("AI into our", "looking for someone")
    // returned only thought-leadership posts; this one returned a real ask ("Can
    // anyone recommend a Claude consultant?"). Narrow, so twice a day.
    kind: 'linkedin',
    depth: 'basic',
    query: 'site:linkedin.com/posts ("can anyone recommend" OR "looking for recommendations" OR "any recommendations for") ("Claude consultant" OR "ChatGPT consultant" OR "Copilot consultant" OR "implement AI in our" OR "automate our processes" OR "modernize our processes")' + LINKEDIN_EXCLUDE,
    lob: 'AI',
    intent: 'Asked on LinkedIn for help moving current systems / processes to AI automation',
    twiceADay: true,
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Data / analytics
    query: 'site:linkedin.com/posts ("looking to connect with" OR "looking to partner with" OR "can anyone recommend" OR "looking for recommendations" OR "looking for a consultant") ("Power BI" OR "data warehouse" OR "data analytics" OR "data engineering")' + LINKEDIN_EXCLUDE,
    lob: 'Solution',
    intent: 'Asked on LinkedIn for a data / analytics partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Legacy modernization
    query: 'site:linkedin.com/posts ("looking to connect with" OR "looking to partner with" OR "can anyone recommend" OR "looking for a partner" OR "looking for recommendations" OR "need help") ("legacy system" OR "modernize our" OR mainframe OR "replace our system" OR "outdated system" OR "Oracle Forms" OR VB6)' + LINKEDIN_EXCLUDE,
    lob: 'Legacy Modernization',
    intent: 'Asked on LinkedIn for a modernization partner',
  },
  {
    kind: 'linkedin',
    depth: 'basic',
    // Vendors / RFP / offshore
    query: 'site:linkedin.com/posts ("looking to connect with an offshore" OR "looking to partner with an offshore" OR "looking for a vendor" OR "seeking proposals" OR "request for proposal" OR "outsource our development" OR "looking for an offshore" OR "dedicated development team" OR "offshore development partner")' + LINKEDIN_EXCLUDE,
    lob: 'Extended', // the post's own words decide; Offshore when it asks for offshore
    intent: 'Looking on LinkedIn for a vendor or offshore team',
  },
  // LinkedIn asks on Exa, once a day (user, 2026-12-13, "keep all 3": job boards
  // on Exa, these, and the 2-hourly Serper refresh above). Exa returns real post
  // links (about 70% of Serper's LinkedIn results are google.com/goto links that
  // can't be read) but mostly profile pages, which lib/exaQuery.js drops. Written
  // as the ask itself: Exa matches by meaning, not by quoted phrases. 10 searches
  // a day, inside Exa's free monthly credit with the job-board searches.
  ...[
    ['Can anyone recommend a NetSuite implementation partner or ERP consultant for our company?', 'ERP', 'NetSuite / ERP partner'],
    ['We have outgrown QuickBooks and are looking for recommendations for an ERP system and an implementation partner', 'ERP', 'ERP to replace QuickBooks'],
    ['Can anyone recommend a HubSpot or CRM implementation consultant?', 'ERP', 'CRM implementation partner'],
    ['Looking for recommendations for a software development company to build our custom platform', 'Application Development', 'development company'],
    ['I need a recommendation for a good mobile app development company to build our app', 'Application Development', 'mobile app developer'],
    ['Can anyone recommend an AI development company to help us build an AI solution?', 'AI', 'AI development company'],
    ['Looking for recommendations for an AWS or Azure partner to help with our cloud migration', 'Cloud', 'cloud migration partner'],
    ['Any recommendations for a data engineering or Power BI consultant for our company?', 'auto', 'data / BI consultant'],
    ['Looking for a partner to modernize our legacy system, any recommendations?', 'Legacy Modernization', 'modernization partner'],
    ['We are looking for an offshore development team or dedicated developers, any recommendations?', 'Extended', 'offshore or dedicated team'],
  ].map(([ask, lob, what]) => ({
    kind: 'linkedin',
    depth: 'basic',
    query: `site:linkedin.com/posts ${ask}`,
    lob,
    intent: `Asked on LinkedIn for a ${what}`,
    only: 'exa',
    twiceADay: true,
    recentDays: 14,
  })),
  // ---- Free sources (no search credits) ----
  // Google News: open RFPs, RFIs and tenders where the organization is still
  // choosing a provider.
  {
    kind: 'news',
    query: `${OPEN_CALL_TERMS} (ERP OR NetSuite OR "ERP system" OR "financial system")`,
    lob: 'ERP',
    intent: 'Open RFP / tender for ERP',
  },
  {
    kind: 'news',
    query: `${OPEN_CALL_TERMS} ("cloud migration" OR "cloud services" OR AWS OR Azure OR "managed services" OR "data center")`,
    lob: 'Cloud',
    intent: 'Open RFP / tender for cloud services',
  },
  {
    kind: 'news',
    query: `${OPEN_CALL_TERMS} ("software development" OR "application development" OR "mobile app" OR "web portal" OR software)`,
    lob: 'Application Development',
    intent: 'Open RFP / tender for software development',
  },
  {
    kind: 'news',
    query: `${OPEN_CALL_TERMS} (modernization OR "legacy system" OR mainframe OR "core banking" OR "system replacement" OR "Oracle Forms" OR VB6)`,
    lob: 'Legacy Modernization',
    intent: 'Open RFP / tender for modernization',
  },
  {
    kind: 'news',
    query: `${OPEN_CALL_TERMS} (automation OR RPA OR "artificial intelligence" OR "AI platform" OR "AI solution")`,
    lob: 'auto',
    intent: 'Open RFP / tender for automation / AI',
  },
  {
    kind: 'news',
    query: `${OPEN_CALL_TERMS} ("data analytics" OR "data platform" OR "IT services" OR "systems integrator" OR DevOps)`,
    lob: 'auto',
    intent: 'Open RFP / tender for IT services',
  },
  // Texas public bodies (amzur.com/dir-dbits-texas/, /dir-it-staffing-texas/):
  // they can buy from Amzur through its Texas DIR contracts (DBITS DIR-CPO-6247,
  // ITSAC DIR-CPO-5449), so they are leads though other public bodies are not
  // (lib/texasDir.js, 2026-12-03). Free (Google News).
  {
    kind: 'news',
    // Tested 2026-12-03: Google News reads OR-lists loosely, so open-call words
    // ("tender", "solicitation") and "IT" / "cloud" pulled in food, sports and
    // crime stories. Naming the system ("software system", ERP) keeps it on
    // Texas counties, cities and ISDs changing or struggling with software.
    query: '"Texas" (county OR city OR ISD OR "school district") (ERP OR "software system" OR "new software" OR "IT system" OR "technology system") (RFP OR "request for proposals" OR vendor OR replacement)',
    lob: 'auto',
    requireRegion: 'USA',
    allowUnknownRegion: true,
    // Headlines name the county / city without a buying verb ("Hays County
    // faces ..."), and without "Texas": read the body's name and place it in Texas.
    texasPublicBodies: true,
    intent: 'Texas public body: software / ERP project (can buy through Amzur\'s Texas DIR contracts)',
  },
  {
    kind: 'news',
    query: '"seeking a technology partner" OR "seeking an implementation partner" OR "looking for a technology partner" OR "expressions of interest" software OR IT OR digital',
    lob: 'auto',
    intent: 'Seeking a technology partner',
  },
  {
    kind: 'news',
    query: `(hospital OR "health system" OR "health department" OR "medical center") ${OPEN_CALL_TERMS} (software OR EHR OR IT OR cloud OR ERP OR digital)`,
    lob: 'auto',
    requireIndustry: HEALTH_INDUSTRIES,
    intent: 'Healthcare open RFP / tender for technology',
  },
  {
    kind: 'news',
    query: `(utility OR "electric cooperative" OR "energy company" OR "oil and gas") ${OPEN_CALL_TERMS} (software OR IT OR ERP OR "customer information system" OR digital)`,
    lob: 'auto',
    requireIndustry: 'Energy',
    intent: 'Energy open RFP / tender for technology',
  },
  {
    kind: 'news',
    query: `(retailer OR "retail chain" OR grocery OR "e-commerce") ${OPEN_CALL_TERMS} (ERP OR "point of sale" OR POS OR software OR omnichannel OR digital)`,
    lob: 'auto',
    requireIndustry: 'Retail & Consumer',
    intent: 'Retail open RFP / tender for technology',
  },
  {
    kind: 'news',
    query: `(manufacturer OR "manufacturing company" OR "food processing" OR "beverage company" OR chemicals OR packaging OR plant) ${OPEN_CALL_TERMS} (ERP OR MES OR software OR automation OR traceability OR digital)`,
    lob: 'auto',
    requireIndustry: 'Manufacturing',
    intent: 'Manufacturer open RFP / tender for technology',
  },
  // Official public-tender feeds (UK Contracts Finder, EU TED) were removed on
  // 2026-12-01: public-sector buyers are not Amzur leads (lib/publicSector.js).
  // The SAM.gov feed (US federal RFPs, 2026-12-10) was removed on 2026-12-21:
  // federal RFPs aren't pursued (user, 2026-12-19; lib/federalRfp.js skips them
  // in every other search).
  // Regional tender news searches (UAE, UK / Ireland, Kenya) were removed on
  // 2026-12-01: they mostly found government tenders, and public-sector buyers
  // are not Amzur leads.
];

// Amzur service recommended for each line of business.
// (src/config/lobServices.js; the API derives it from the LOB on every read.)

// Line of business from a need's words: src/lib/lineOfBusiness.js (shared with tests).

// Industry with the most keyword hits; hits in the company name count double.
// Ties go to the earlier (priority) industry.
// Must match classifyIndustry() in scripts/backfill-industry.js.
function classifyIndustry(text, companyName = '') {
  const haystack = ` ${(text || '').toLowerCase()} `;
  const name = ` ${(companyName || '').toLowerCase()} `;
  let best = industryConfig.fallback;
  let bestCount = 0;
  for (const industry of industryConfig.industries) {
    let count = 0;
    for (const keyword of industry.keywords) {
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(`[^a-z0-9]${escaped}[^a-z0-9]`);
      if (pattern.test(haystack)) count++;
      if (pattern.test(name)) count++;
    }
    if (count > bestCount) {
      best = industry.name;
      bestCount = count;
    }
  }
  return best;
}

const PRIORITY_INDUSTRIES = new Set(industryConfig.industries.filter((i) => i.priority).map((i) => i.name));

// Random placeholder score (until OpenAI scoring is enabled), boosted for
// priority industries so they sort to the top.
function scoreLead(industry, min, max) {
  const base = Math.floor(Math.random() * (max - min + 1)) + min;
  return Math.min(99, base + (PRIORITY_INDUSTRIES.has(industry) ? industryConfig.priorityBoost : 0));
}

// ---- LinkedIn posts ----

// LinkedIn posts up to the archive age are kept (20-30 days: the Older leads tab).
const LINKEDIN_MAX_AGE_DAYS = LEAD_ARCHIVE_DAYS;

// LinkedIn activity IDs embed the post time: the top bits are a millisecond timestamp.
function linkedInPostDate(url) {
  const match = url.match(/activity-(\d{19})/);
  if (!match) return null;
  try {
    const ms = Number(BigInt(match[1]) >> 22n);
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

function linkedInSlug(url) {
  const match = url.match(/linkedin\.com\/posts\/([^_/?]+)_/);
  return match ? match[1] : null;
}

function linkedInAuthor(result) {
  const title = result.title || '';
  const patterns = [
    /^([^|]{2,60}?)\s*\|\s*\d+ comments/i, // "Mehul Patel | 37 comments"
    /\|\s*([^|]{2,60}?)\s+posted on the topic/i,
    /^([^:|]{2,60}?)\s+on LinkedIn:/i,
    /^([^|]{2,60}?)['’]s Post/i,
  ];
  for (const pattern of patterns) {
    const match = title.match(pattern);
    if (match) return match[1].replace(/,.*$/, '').trim();
  }
  const content = result.content || '';
  const fromText = content.match(/^([^|]{2,60}?)\s*\|\s*\d+ comments/i) || content.match(/^([^|]{2,60}?)['’]s Post/i);
  if (fromText) return fromText[1].replace(/,.*$/, '').trim();
  const slug = linkedInSlug(result.url || '');
  if (!slug) return null;
  return slug
    .replace(/-?[0-9a-f]{6,}$/i, '')
    .replace(/\d+$/, '')
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// Job titles worth turning into a "Hiring <role>" signal.
const ROLE_PATTERN =
  /(Senior |Junior |Lead |Staff |Principal )?(DevOps|Cloud|AWS|Azure|GCP|Backend|Infrastructure|SRE|Platform|Site Reliability|Software|Full[- ]?Stack|Mobile|Data|NetSuite|ERP|Salesforce|RPA|UiPath|Automation|Mainframe|COBOL)\s+(Engineer|Architect|Developer|Administrator|Analyst|Consultant)/i;

// Key used to recognise the same company across scans, e.g. "CaseGuard, Inc." -> "caseguard".
function companyKey(name) {
  return (name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

// Names that are really the job board or news site, not a prospect.
const NOT_COMPANIES = new Set([
  'lever', 'greenhouse', 'jobs', 'careers', 'techcrunch', 'businesswire', 'prnewswire', 'samgov', 'sam',
  // Job aggregators / recruiters that post other companies' roles.
  'jobgether', 'recruitis',
  // Fragments of job-board titles picked up as names.
  'full', 'alljobs', 'jobs', 'careers', 'remote', 'hybrid', 'onsite',
]);

// Companies that sell rather than buy (IT services firms, vendors, job sites).
// Competitors (config/competitors.json) are never leads either.
const NON_BUYERS = new Set([...nonBuyers.companies, ...competitorKeys()]);

// The source text describes the company itself as a seller, e.g.
// "NEORIS ... is a Digital Accelerator that helps companies" or
// "Alliance, a national consulting firm". Also catches recruiter posts.
function describesItselfAsSeller(companyName, text) {
  // Consultancies by name, e.g. "CSCI Consulting", "Greenlight Consultants".
  if (/\b(consulting|consultants|consultancy)\b/i.test(companyName)) return true;
  if (!text) return false;
  if (/\b(on behalf of a partner|on behalf of our client|listed on behalf of)\b/i.test(text)) return true;
  const name = companyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const selfDescription = new RegExp(
    `${name}[^.]{0,60}?(\\bis\\b|,)\\s+(a|an|the|one of the)\\b[^.]{0,80}?(consult|IT services|technology services|services company|services firm|services provider|systems integrator|digital accelerator|solutions provider|provider of|automation platform|modernization platform|software development platform|staffing|outsourcing|design and technology services)`,
    'i'
  );
  return selfDescription.test(text);
}

// A job title or page label picked up instead of a company name,
// e.g. "Senior Software Engineer" or "Job Application for UiPath".
function looksLikeJobTitle(name) {
  return (
    /^job application\b/i.test(name) ||
    /\b(jobs|careers|job board|openings)\b/i.test(name) ||
    /\b(engineer|developer|architect|administrator|analyst|consultant|manager|specialist|scientist)s?(\s+(i{1,3}|iv|v|\d|senior|junior|lead|staff|principal))?$/i.test(name.trim())
  );
}

function isJobBoard(domain) {
  // Plus Workday, SmartRecruiters, Workable, Breezy, JazzHR, Jobvite, iCIMS (lib/atsPostings.js, 2026-12-09).
  return !!domain && (domain.includes('greenhouse.io') || domain.includes('lever.co') || domain.startsWith('jobs.') || ATS_HOST.test(domain));
}


/**
 * Search for companies using Tavily API
 */
// Last search error from Tavily in this process (e.g. usage limit reached),
// reported in the scan summary so the dashboard can explain an empty scan.
let lastSearchError = null;

// 'basic' depth costs 1 credit per search vs 2 for 'advanced'; snippets are
// shorter but enough to identify the company and signal.
async function searchWithTavily(query, depth = 'basic', { maxResults = 10, recentDays = LEAD_MAX_AGE_DAYS, prefer, only } = {}) {
  // Tries Tavily, then Serper, then You.com (whichever have API keys set);
  // `prefer` moves one provider to the front.
  const { results, provider, errors } = await searchWeb(query, { depth, maxResults, recentDays, prefer, only });
  if (!provider && errors.length) {
    const last = errors[errors.length - 1];
    lastSearchError = { status: last.status, message: last.message, provider: last.provider };
  }
  return results;
}

/**
 * Extract company domain from URL
 */
function extractDomain(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname.replace('www.', '');
  } catch {
    return null;
  }
}

// Company name from a Greenhouse / Lever job link when the job title doesn't
// name it ("Contract Senior Software Engineer, Firefox"): Greenhouse's public
// board API has the company's name ("pindropsecurity" -> "Pindrop"); a Lever
// job page's title starts with it ("Zoox - Contract ..."). Free, cached.
const boardNameCache = new Map();
// The board's address as a name when its page can't be read ("eqbank" -> "Eqbank",
// as scans already name some boards): a job ad isn't skipped for "no company
// name" because one page didn't load (EQ Bank, 2026-12-15).
function boardSlugName(slug) {
  const name = decodeURIComponent(String(slug || '')).replace(/[-_]+/g, ' ').trim();
  return name.length >= 2 && name.length <= 60 ? name.replace(/\b\w/g, (c) => c.toUpperCase()) : null;
}

async function companyFromJobBoardLink(url) {
  const link = String(url || '');
  // Workday, SmartRecruiters, Workable, Breezy, JazzHR, Jobvite, iCIMS: the posting names its employer.
  if (isAtsUrl(link)) return (await atsPosting(link))?.company || null;
  const greenhouse = link.match(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/([^/?#]+)/i);
  const lever = link.match(/jobs\.(?:eu\.)?lever\.co\/([^/?#]+)\/[^/?#]+/i);
  const ashby = link.match(/jobs\.ashbyhq\.com\/([^/?#]+)/i);
  const key = greenhouse ? `greenhouse:${greenhouse[1]}` : lever ? `lever:${lever[1]}` : ashby ? `ashby:${ashby[1]}` : null;
  if (!key) return null;
  if (!boardNameCache.has(key)) {
    boardNameCache.set(
      key,
      (async () => {
        try {
          if (greenhouse) {
            const { data } = await axios.get(`https://boards-api.greenhouse.io/v1/boards/${greenhouse[1]}`, { timeout: 8000 });
            return (data && data.name && String(data.name).trim()) || null;
          }
          if (ashby) {
            // The board page's title is "<Company> Jobs".
            const { data } = await axios.get(`https://jobs.ashbyhq.com/${ashby[1]}`, { timeout: 8000, responseType: 'text', headers: { 'User-Agent': 'Mozilla/5.0' } });
            const title = ((String(data).match(/<title>([^<]+)/) || [])[1] || '').trim();
            const name = title.replace(/\s+(jobs|careers)$/i, '').trim();
            return name && name !== title && name.length <= 60 ? name : null;
          }
          const { data } = await axios.get(link, { timeout: 8000, responseType: 'text', headers: { 'User-Agent': 'Mozilla/5.0' } });
          const title = (String(data).match(/<title>([^<]+)/) || [])[1] || '';
          const name = title.split(/\s+[-–|]\s+/)[0].trim();
          return name && name.length <= 60 && name !== title.trim() ? name : null;
        } catch {
          return null;
        }
      })().then((name) => name || boardSlugName((greenhouse || lever || ashby)[1]))
    );
  }
  return boardNameCache.get(key);
}

/**
 * Extract company name from Tavily result
 */
function extractCompanyName(result) {
  const domain = extractDomain(result.url);
  // RFP listing sites (Starbridge): "<RFP title> - Request for Proposals -
  // <Agency> Bid & RFP - Due Jan 15, 2027 | Starbridge". The buyer is the
  // agency, not the start of the title (Harlem Unit School District 122 was
  // saved as "ERP Software & Implementation -", 2026-12-07).
  const listed = String(result.title || '').match(/(?:^|[-–|]\s*)([^-–|]+?)\s+Bid\s*(?:&|and)\s*RFP\b/i);
  if (listed) return listed[1].trim();
  
  // Workday, SmartRecruiters, Workable ... (lib/atsPostings.js): the posting's own
  // employer field, read by companyFromJobBoardLink(); their titles put the role
  // first ("Senior Salesforce Developer - Shepard Exposition Services").
  if (domain && ATS_HOST.test(domain)) return null;

  // For job boards, extract company name from title
  if (domain?.includes('greenhouse.io') || domain?.includes('lever.co') || domain?.includes('jobs.')) {
    // Title format: "DevOps Engineer at Stripe" or "Stripe - DevOps Engineer".
    // A hyphenated name stays whole ("NetSuite Lead at Myers-Holum" was saved as "Myers").
    const atName = employerInTitle(result.title);
    if (atName) return atName;
    // Ashby: "Forward Deployed Engineer @ CodeRabbit".
    const ashbyName = String(result.title || '').match(/\s@\s+([^|–]+?)\s*$/);
    if (ashbyName) return ashbyName[1].trim();
    
    const dashMatch = result.title.match(/^([A-Z][a-zA-Z0-9\s&]+?)\s+[-–|]\s+/);
    if (dashMatch) return dashMatch[1].trim();
    // Greenhouse / Lever: the company is in the link, not the domain (which is
    // the job board): companyFromJobBoardLink() looks it up.
    if (domain.includes('greenhouse.io') || domain.includes('lever.co') || domain.includes('ashbyhq.com')) return null;
  }
  
  // For press releases, extract from title
  if (domain?.includes('techcrunch') || domain?.includes('businesswire') || domain?.includes('prnewswire')) {
    // Title format: "Stripe raises $600M Series H" or "Acme Corp announces..."
    const companyMatch = result.title.match(/^([A-Z][a-zA-Z0-9\s&.]+?)(?:\s+(?:raises|announces|secures|closes|launches|unveils|selects|chooses|implements|completes|migrates|moves|opens|expands|establishes|partners|deploys|goes live))/i);
    if (companyMatch) return companyMatch[1].replace(/^[A-Z][A-Za-z.\s-]{1,30}?[- ]based\s+/i, '').trim();
  }
  
  // For career pages
  if (domain?.includes('careers') || domain?.includes('jobs')) {
    // Extract from domain: careers.stripe.com -> Stripe
    const careerDomain = domain.replace(/^(careers|jobs)\./, '');
    let name = careerDomain.replace(/\.(com|io|ai|co|net|org)$/, '');
    name = name.split(/[-._]/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
    return name;
  }
  
  // For RFP sites (sam.gov), extract from content/title
  if (domain?.includes('sam.gov')) {
    const orgMatch = result.title.match(/(?:for|by)\s+([A-Z][a-zA-Z0-9\s&]+?)(?:\s*[-|]|$)/);
    if (orgMatch) return orgMatch[1].trim();
  }
  
  return null;
}

// Organization that is asking for a provider in a headline, e.g.
// "VA Issues RFI for Enterprise IT Systems Integrator" -> "VA" or
// "National Park Service Request for Proposals for ..." -> "National Park Service".
// Verbs where the headline organization is the one buying. Vendor-selection
// verbs ("selects", "goes live") are not here: those leads are excluded.
const REQUIREMENT_VERBS =
  'issues|issued|releases|released|publishes|published|floats|floated|launches|launched|opens|opened|invites|invited|seeks|is seeking|seeking|requests|calls for|wants|eyes|plans|tenders|puts out|announces|is looking for|looking for|kicks off|starts|begins';

const HEADLINE_NAME_CONNECTORS = new Set(['of', 'for', 'and', 'the', 'de', 'du', 'la', 'le', 'van', 'von', 'at', 'in', 'on', '&']);
const GENERIC_NAMES = new Set(['government', 'govt', 'state', 'city', 'county', 'council', 'ministry', 'department', 'authority', 'no', 'the', 'it', 'this', 'exclusive', 'icymi', 'report', 'breaking']);

// What kind of company it is, when the profile has no industry: its LinkedIn
// company page as search results show it (1 Tavily search), else the AI
// (lib/companyIndustryAi.js). Stored on the profile, so it is saved with the
// lead. Called only for companies that passed every other check.
// Defence and military buyers are not leads (lib/defense.js, 2026-12-03).
function companyDefenseReason(name, company, title = '', publisher = null, jobText = null) {
  return defenseReason({
    name,
    website: company?.website,
    linkedinIndustry: company?.linkedinIndustry,
    aiIndustry: company?.aiIndustry,
    description: [company?.description, company?.linkedinDescription].filter(Boolean).join(' '),
    title,
    publisher,
    jobText,
  });
}

// A job posting as lib/staffing.js and lib/hiringType.js read it: title, facts
// and the whole text (search snippet, summary, sections, full page).
function staffingJobPosting(result, requirement) {
  return {
    title: requirement?.headline || result.title || '',
    facts: requirement?.facts,
    text: [result.content, requirement?.summary, ...((requirement?.sections || []).flatMap((s) => [s.title, ...(s.bullets || [])])), requirement?.fullText].filter(Boolean).join('\n'),
  };
}

async function withAiIndustry(name, profile, context = '') {
  if (profile?.aiIndustry) return profile;
  // An IT services LinkedIn industry already decides it (lib/techCompany.js).
  if (profile?.linkedinIndustry && IT_SERVICES_LINKEDIN_INDUSTRY.test(profile.linkedinIndustry)) return profile;
  const found = { ...(profile || {}) };
  if (!found.linkedinIndustry) {
    const linkedIn = await findLinkedInIndustry(name).catch(() => null);
    if (linkedIn) {
      found.linkedinIndustry = linkedIn.linkedinIndustry || null;
      found.linkedinDescription = linkedIn.linkedinDescription || null;
      found.linkedinUrl = found.linkedinUrl || linkedIn.linkedinUrl;
    }
  }
  // The AI checks every company (LinkedIn can name the industry a software
  // company serves, e.g. Adyen "Financial Services"), unless LinkedIn says IT services.
  if (!(found.linkedinIndustry && IT_SERVICES_LINKEDIN_INDUSTRY.test(found.linkedinIndustry))) {
    const aiIndustry = await aiCompanyIndustry({ name, website: found.website, description: found.linkedinDescription || found.description, linkedinIndustry: found.linkedinIndustry, context });
    if (aiIndustry) found.aiIndustry = aiIndustry;
  }
  if (profile) Object.assign(profile, found);
  return profile || (Object.keys(found).length ? found : null);
}

// The buyer the AI intent check named, when it reads as an organization name.
function buyerName(buyer) {
  const name = String(buyer || '').replace(/\s+/g, ' ').trim().replace(/^the\s+/i, '');
  if (name.length < 2 || name.length > 80 || name.split(' ').length > 8) return null;
  if (/^(null|none|unknown|n\/a|not (stated|specified|mentioned)|unclear)$/i.test(name)) return null;
  if (GENERIC_NAMES.has(name.toLowerCase())) return null;
  return name;
}

function companyFromHeadline(title, extraVerbs) {
  const verbs = extraVerbs ? `${REQUIREMENT_VERBS}|${extraVerbs}` : REQUIREMENT_VERBS;
  const match =
    (title || '').match(new RegExp(`^(.{2,90}?)\\s+(${verbs})\\b`, 'i')) ||
    (title || '').match(/^(.{2,90}?)\s+(request for (proposals?|quotations?|information|qualifications)|invitation to (tender|bid))\b/i);
  if (!match) return null;
  let name = match[1]
    .replace(/^.*?:\s+/, '') // "Deadline Intel: Pasadena" -> "Pasadena"
    .replace(/^(UK|US|U\.S\.|UAE|India|Indian|Dutch|German|French|Irish|British|European)['’]s\s+/i, '') // "UK's AlRayan Bank" -> "AlRayan Bank"
    .replace(/^[A-Z][A-Za-z.\s-]{1,30}-based\s+/, '') // "New Jersey-based X" -> "X"
    .replace(/^.*\bparent company\s+/i, '') // "Royal Canin Parent Company Mars" -> "Mars"
    .replace(/\s+and\s+.*$/i, '') // "X and Y issue" -> "X"
    .replace(/['’]s$/, '')
    .replace(/(\s+(rfp|rfq|rfi|rfx|eoi|tender|bid|bids|procurement))+$/i, '') // "VA RFI" -> "VA"
    .trim();
  // Fragments, sentences and vendor self-descriptions are not company names:
  // names start with a capital and are mostly capitalised words
  // ("Central Bank of Azerbaijan", not "Zelmier bets on AI to simplify government").
  if (!name || name.includes(',') || name.split(/\s+/).length > 7) return null;
  if (!/^[A-Z0-9]/.test(name)) return null;
  const lowercaseWords = name.split(/\s+/).filter((word) => /^[a-z]/.test(word) && !HEADLINE_NAME_CONNECTORS.has(word));
  if (lowercaseWords.length >= 2) return null;
  if (GENERIC_NAMES.has(name.toLowerCase())) return null;
  // Headline fragments and people, not companies: "1 in 54 British Jews have", "Governor Shapiro", "ICYMI".
  if (/^\d/.test(name) || /\b(have|has|had|are|is|was|were|says|said)$/i.test(name)) return null;
  if (/^(governor|mayor|senator|minister|secretary|president|prime minister|icymi|breaking|watch|exclusive)\b/i.test(name)) return null;
  if (/\b(provider|vendor|startup|firm|agency|report|study|survey|cancels|announces|public notice|notice|deadline|how|why|what)\b/i.test(name)) return null;
  return name;
}

// Requirement details straight from a news item (no page fetch).
function feedRequirement(result) {
  return {
    kind: 'press',
    headline: result.title,
    facts: result.publisher ? [{ label: 'Published by', value: result.publisher }] : [],
    summary: null,
    sections: [],
    from: 'News',
  };
}

// LinkedIn: more results per search over the recency window (posts older than
// LEAD_MAX_AGE_DAYS are dropped anyway), on Google (Serper) first.
const LINKEDIN_RESULTS = 20;
const LINKEDIN_RECENT_DAYS = LEAD_ARCHIVE_DAYS;

async function fetchForSearch(search) {
  try {
    if (search.kind === 'news') return await searchNews(search.query, { days: LEAD_ARCHIVE_DAYS, edition: search.edition });
    if (search.kind === 'tender') return search.feed === 'ted' ? await fetchTed() : await fetchContractsFinder();
  } catch (error) {
    console.error(`Free source error for "${search.query}":`, error.message);
    return [];
  }
  // LinkedIn on Serper (Google), Tavily the fallback. Serper returns many LinkedIn
  // posts as google.com/goto links that can't be read (logged in saveLinkedInLead);
  // Tavily gives real post links, but on Tavily's free plan (1,000 searches a
  // month) its searches are kept for job, RFP and company lookups (decided
  // 2026-12-03). With a paid Tavily plan, prefer: 'tavily' here.
  return search.kind === 'linkedin'
    ? // `only: 'exa'`: the daily Exa LinkedIn asks (2026-12-13), no fallback.
      searchWithTavily(search.query, search.depth, { maxResults: LINKEDIN_RESULTS, recentDays: search.recentDays || LINKEDIN_RECENT_DAYS, ...(search.only ? { only: search.only } : { prefer: 'serper' }) })
    : // `prefer`: e.g. 'serper' (Google) for searches that rely on exact quotes and ORs.
      // anyDate: no "past month" filter (RFP listing pages carry old index dates); the
      // scan still checks each page's posting date and deadline.
      // `only`: that provider and no fallback (Exa searches are written for Exa).
      searchWithTavily(search.query, search.depth, { prefer: search.prefer, only: search.only, ...(search.recentDays ? { recentDays: search.recentDays } : {}), ...(search.anyDate ? { recentDays: null } : {}) });
}

/**
 * Save a LinkedIn post as a lead when someone is asking for a provider.
 * The lead is the post's author: LinkedIn posts rarely name the employer.
 * Returns true when a lead was saved.
 */
async function saveLinkedInLead(search, result, seenCompanies) {
  const url = result.url || '';
  const text = `${result.title || ''} ${result.content || ''}`;

  if (!url.includes('linkedin.com/posts/')) {
    // Serper returns many LinkedIn posts as google.com/goto links: no post address, so the post can't be read.
    if (/google\.[a-z.]+\/goto\?/i.test(url)) console.log(`   ⏭️  Skipped LinkedIn result (Google redirect link, no post address): ${(result.title || '').slice(0, 80)}`);
    return false;
  }
  const verdict = classifyLinkedInPost(url, text);
  if (!verdict.ok) {
    console.log(`   ⏭️  Skipped LinkedIn post (${verdict.reason}): ${url}`);
    return false;
  }

  // The search snippet passed: now confirm the post on LinkedIn itself (its
  // public page, free, no login). Search engines keep listing deleted posts for
  // weeks and their snippets can mix in replies from vendors, so a lead is only
  // saved from the full post as LinkedIn shows it. A post that can't be read
  // right now (rate limit, block) is skipped; the next scan finds it again.
  const { post, removed } = await readLinkedInPost(url);
  if (removed) {
    console.log(`   ⏭️  Skipped LinkedIn post (deleted on LinkedIn): ${url}`);
    return false;
  }
  if (!post) {
    console.log(`   ⏭️  Skipped LinkedIn post (not confirmed on LinkedIn yet, retried next scan): ${url}`);
    return false;
  }
  const full = classifyLinkedInPost(url, post.body);
  if (!full.ok) {
    console.log(`   ⏭️  Skipped LinkedIn post (${full.reason}, full post): ${url}`);
    return false;
  }
  // A company page asking the reader a question ("Looking for the right app
  // partner in Chennai?") is an advert; buyers post from personal profiles.
  if (/linkedin\.com\/company\//i.test(post.authorUrl || '') && /\?\s*$/.test((post.firstLine || post.ask || '').trim())) {
    console.log(`   ⏭️  Skipped LinkedIn post (company page advert): ${url}`);
    return false;
  }

  const postedAt = linkedInPostDate(url);
  if (!postedAt || Date.now() - postedAt.getTime() > LINKEDIN_MAX_AGE_DAYS * 86400000) {
    console.log(`   ⏭️  Skipped LinkedIn post (older than ${LINKEDIN_MAX_AGE_DAYS} days): ${url}`);
    return false;
  }

  // Name as LinkedIn shows it (credentials like ", MBA" dropped), else from the search result.
  const author = (post.author && post.author.replace(/,.*$/, '').trim()) || linkedInAuthor(result);
  const key = companyKey(author);
  if (!author || !key || NON_BUYERS.has(key) || seenCompanies.has(key)) return false;
  seenCompanies.add(key);

  // Classify on the post as written, not on the search snippet.
  const postText = `${result.title || ''} ${post.body}`;
  // The service the post itself asks for; the search's own label only when the
  // post doesn't say (a CRM search can find a custom-software ask).
  const lob = matchLob(postText) || (search.lob === 'auto' ? inferLob(postText) : search.lob);
  const industry = classifyIndustry(postText);
  const slug = linkedInSlug(url);
  // Region: where the work is needed (places named in the post, free) and where
  // the author is based (their LinkedIn profile). Either one outside the target
  // regions rules the post out. The post is checked first so a post that fails
  // on its own text costs no profile lookup.
  const fromPost = linkedInGeography({ text: postText, lob });
  if (!fromPost.ok) {
    console.log(`   ⏭️  Skipped LinkedIn post (${fromPost.reason}): ${url}`);
    return false;
  }
  const authorUrl = post.authorUrl || (slug ? `https://www.linkedin.com/in/${slug}/` : null);
  const authorLocation = await findAuthorLocation(authorUrl);
  const geo = linkedInGeography({ author: authorLocation, text: postText, lob });
  if (!geo.ok) {
    console.log(`   ⏭️  Skipped LinkedIn post (${geo.reason}): ${url}`);
    return false;
  }
  // An explicit request for a provider is a strong signal: score higher.
  const score = scoreLead(industry, 80, 90);

  try {
    await prisma.lead.create({
      data: linkedInLeadData({
        author,
        authorUrl,
        authorLocation,
        url,
        post,
        requirement: requirementFromPost(post),
        lob,
        industry,
        // What the post asks for (lib/askIntent.js); the search's wording only as a
        // fallback, and only when the post stayed in the search's line.
        intent: linkedInIntent({ lob, text: postText, fallback: lob === search.lob ? search.intent : null }),
        score,
        source: `${search.query} (${result.provider || 'web search'} · LinkedIn)`,
        postedAt,
        postedAtSource: 'LinkedIn post ID',
        searchContext: text.substring(0, 500),
        title: result.title || null,
        geo,
      }),
    });
    console.log(`   ✅ LinkedIn lead: ${author} (${lob}, ${industry}, ${geo.region}${geo.location ? `: ${geo.location}` : ''})`);
    return true;
  } catch (error) {
    console.error(`   ❌ Error saving LinkedIn lead:`, error.message);
    return false;
  }
}

// The lead record for a LinkedIn post (found by a scan or added by hand).
function linkedInLeadData({ author, authorUrl, authorLocation, url, post, requirement, lob, industry, intent, score, source, postedAt, postedAtSource, searchContext, title, geo, extra = {} }) {
  return {
    companyName: author,
    industry,
    website: null,
    employees: null,
    revenue: null,
    hq: null,
    lob,
    intentSignal: intent,
    recommendedService: LOB_SERVICES[lob],
    leadScore: score,
    source,
    outreachEmail: null,
    signals: {
      leadType: 'linkedin_post',
      dataSource: 'LinkedIn',
      author,
      authorProfileUrl: authorUrl,
      authorLocation,
      postedAt: postedAt ? postedAt.toISOString() : null,
      postedAtSource: postedAt ? postedAtSource : null,
      postedAtChecked: true,
      whyThisLead: [intent, 'Publicly asked for a provider on LinkedIn', 'Company not yet identified'],
      searchContext,
      tavilyUrl: url,
      techStack: [],
      sourceTitle: title,
      requirement,
      linkedinPost: {
        author: post.author,
        authorUrl: post.authorUrl,
        authorFollowers: post.authorFollowers,
        likes: post.likes,
        comments: post.comments,
        postedAt: post.postedAt,
        hashtags: post.hashtags,
        isRequest: true,
        notRequestReason: null,
        fetchedAt: post.fetchedAt,
        ...(post.removed ? { removed: true } : {}),
      },
      requirementChecked: true,
      geography: geo.region,
      location: geo.location,
      requirementRegion: geo.needRegion,
      ...extra,
    },
  };
}

// Posted date from a post link's id (…-activity-123…, …-share-123…, …ugcPost:123…).
function postDateFromLink(url) {
  const match = String(url || '').match(/(?:activity|share|ugcPost)[-:](\d{19})/);
  return match ? linkedInPostDate(`activity-${match[1]}`) : null;
}

/**
 * Add a LinkedIn post someone found themselves (the dashboard's "Add LinkedIn
 * post"). Runs the same checks as a scan: a real request for a provider, the
 * author's profile location and the places named in the post in the target
 * regions, and posted within LINKEDIN_MAX_AGE_DAYS days. A failed check is
 * returned for the person to confirm; force saves anyway.
 * @param {{ url: string, text?: string, author?: string, postedAt?: string, lob?: string, force?: boolean }} input
 *   url: the post link, or the author's profile link when the post link isn't
 *   at hand. text: the post as pasted, needed when LinkedIn can't be read.
 * @returns {Promise<{ status: 'saved', lead: object } | { status: 'rejected', reason: string }
 *   | { status: 'duplicate', leadId: string, name: string } | { status: 'invalid', error: string }>}
 */
// lnkd.in short links (LinkedIn's share links) -> the linkedin.com address they point to.
async function expandShortLink(url) {
  if (!/^https?:\/\/lnkd\.in\//i.test(url)) return url;
  try {
    const response = await axios.get(url, { maxRedirects: 0, timeout: 10000, validateStatus: () => true, headers: { 'User-Agent': 'Mozilla/5.0' } });
    return response.headers.location || url;
  } catch {
    return url;
  }
}

export async function addLinkedInPostByHand({ url = '', text = '', author: authorName = '', postedAt: postedAtInput = '', lob: lobInput = '', force = false } = {}) {
  const link = (await expandShortLink(String(url).trim())).replace(/[?#].*$/, '');
  const pasted = String(text).trim();
  const isPost = /linkedin\.com\/(posts|feed\/update)\//i.test(link);
  const isProfile = /linkedin\.com\/in\//i.test(link);
  if (!isPost && !isProfile) return { status: 'invalid', error: "Paste the post's LinkedIn link (⋯ → Copy link to post), or the author's profile link." };

  // The post as LinkedIn shows it, when it can be read (free).
  let read = null;
  let removed = false;
  if (/\/posts\//i.test(link)) {
    const result = await readLinkedInPost(link);
    removed = result.removed;
    // A deleted post is added back only on purpose (force) from its pasted text,
    // e.g. a lead the team is already following up.
    if (removed && !(force && pasted)) return { status: 'invalid', error: 'LinkedIn says this post has been deleted.' };
    read = result.post;
  }
  const body = read ? read.body : pasted;
  if (!body) {
    return {
      status: 'invalid',
      error: isProfile ? "A profile link doesn't include the post: paste the post's text as well." : "LinkedIn didn't show this post right now: paste the post's text as well.",
    };
  }
  const author = (read?.author && read.author.replace(/,.*$/, '').trim()) || String(authorName).trim();
  if (!author) return { status: 'invalid', error: "Enter the author's name." };

  const key = companyKey(author);
  const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, signals: true } });
  const duplicate = leads.find((lead) => (lead.signals && lead.signals.tavilyUrl === link) || companyKey(lead.companyName) === key);
  if (duplicate) return { status: 'duplicate', leadId: duplicate.id, name: duplicate.companyName };

  const lob = LOB_SERVICES[lobInput] ? lobInput : inferLob(body);
  const industry = classifyIndustry(body);
  const slug = linkedInSlug(link);
  const authorUrl = read?.authorUrl || (isProfile ? link : slug ? `https://www.linkedin.com/in/${slug}/` : null);
  const authorLocation = authorUrl ? await findAuthorLocation(authorUrl) : null;
  const geo = linkedInGeography({ author: authorLocation, text: body, lob });
  const fromLink = postDateFromLink(link);
  const typed = postedAtInput ? new Date(postedAtInput) : null;
  const postedAt = fromLink || (typed && !Number.isNaN(typed.getTime()) ? typed : new Date());

  const problems = [];
  const verdict = classifyLinkedInPost(isPost ? link : '', body);
  if (!verdict.ok) problems.push(verdict.reason);
  if (!geo.ok) problems.push(geo.reason);
  if (Date.now() - postedAt.getTime() > LINKEDIN_MAX_AGE_DAYS * 86400000) problems.push(`posted more than ${LINKEDIN_MAX_AGE_DAYS} days ago`);
  if (problems.length && !force) return { status: 'rejected', reason: problems.join('; ') };

  const structured = read || { ...structurePost(body), body, author, authorUrl, authorFollowers: null, likes: null, comments: null, postedAt: null };
  const requirement = requirementFromPost({ ...structured, author });
  if (!read) requirement.from = 'LinkedIn post (text pasted by hand)';
  const intent = linkedInIntent({ lob, text: body });
  const lead = await prisma.lead.create({
    data: linkedInLeadData({
      author,
      authorUrl,
      authorLocation,
      url: link,
      post: { ...structured, author: structured.author || author, fetchedAt: structured.fetchedAt || new Date().toISOString(), removed },
      requirement,
      lob,
      industry,
      intent,
      score: scoreLead(industry, 80, 90),
      source: `Added by hand on the dashboard (${isPost ? 'post link' : 'profile link; post link not given'})`,
      postedAt,
      postedAtSource: fromLink ? 'LinkedIn post ID' : typed ? 'Entered by hand' : 'Date added',
      // Kept in full: the post can only be re-checked from this text when LinkedIn can't be read.
      searchContext: body.substring(0, 3000),
      title: structured.ask || null,
      geo,
      extra: { addedManually: true, ...(problems.length ? { savedDespite: problems } : {}) },
    }),
  });
  console.log(`   ✅ LinkedIn lead added by hand: ${author} (${lob}, ${industry}, ${geo.region})${problems.length ? ` despite: ${problems.join('; ')}` : ''}`);
  return { status: 'saved', lead };
}

/**
 * Fill in the company profile and posted date for up to `limit` existing
 * leads that don't have them yet (saved before these lookups existed, or when
 * a lookup failed). Runs at the end of every scan so older leads catch up a
 * few at a time without depending on the deploy build. ~1 Tavily credit each.
 */
export async function enrichExistingLeads(limit = 15) {
  const leads = (await allLeads(prisma)).sort(highestScoreFirst);
  const needs = (lead) => {
    const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    return {
      date: !signals.postedAtChecked,
      requirement: !signals.requirementChecked,
      // Profiles cost a search credit: only for leads recent enough to be shown.
      profile: signals.leadType !== 'linkedin_post' && !signals.companyChecked && isRecent(signals.postedAt),
      geography: !signals.geography,
    };
  };
  // Sales leads (lib/salesLeads.js) have nothing to look up.
  const pending = leads.filter((lead) => lead.signals?.leadType !== 'sales_meeting' && Object.values(needs(lead)).some(Boolean)).slice(0, limit);

  let updated = 0;
  await Promise.all(
    pending.map(async (lead) => {
      const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
      const todo = needs(lead);
      const url = signals.tavilyUrl;
      // Each lookup is independent: a failure (e.g. search provider down)
      // leaves only that part unchecked so a later scan retries it.
      const attempt = (run) => run().then((value) => ({ ok: true, value }), () => ({ ok: false }));
      const [date, requirement, profile] = await Promise.all([
        todo.date ? attempt(() => findPublishedDate(url)) : null,
        todo.requirement
          ? attempt(() => findRequirementDetails(url, { companyName: lead.companyName, title: signals.sourceTitle, text: signals.searchContext }))
          : null,
        todo.profile
          ? attempt(() => findCompanyProfile(lead.companyName, { industry: lead.industry, sourceUrl: url, text: `${signals.sourceTitle || ''} ${signals.searchContext || ''}` }))
          : null,
      ]);

      const nextSignals = { ...signals };
      const data = {};
      if (date?.ok) {
        nextSignals.postedAt = date.value ? date.value.date : null;
        nextSignals.postedAtSource = date.value ? date.value.method : null;
        nextSignals.postedAtChecked = true;
      }
      if (requirement?.ok) {
        nextSignals.requirement = requirement.value || null;
        nextSignals.requirementChecked = true;
      }
      if (profile?.ok) {
        const found = profile.value;
        nextSignals.company = found;
        nextSignals.companyChecked = true;
        if (found?.website) {
          data.website = found.website;
          // Inbound leads keep the address the person gave us.
          if (signals.leadType !== 'inbound_form') {
            data.outreachEmail = `contact@${found.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')}`;
          }
        }
        if (found?.headquarters) data.hq = found.headquarters;
        else if (lead.hq === 'USA') data.hq = null; // old placeholder, not real data
        if (found?.employees) data.employees = found.employees;
        if (found?.revenue) data.revenue = found.revenue;
      }
      if (!date?.ok && !requirement?.ok && !profile?.ok && !todo.geography) return;

      // Inbound leads keep the visitor's own country (from their browser's request).
      if (signals.leadType !== 'inbound_form' || !signals.geography || signals.geography === 'Unknown') {
        const geo = leadGeography({
          requirement: nextSignals.requirement,
          profile: nextSignals.company,
          hq: data.hq ?? lead.hq,
          text: `${lead.companyName} ${nextSignals.sourceTitle || ''} ${nextSignals.searchContext || ''}`,
        });
        nextSignals.geography = geo.region;
        nextSignals.location = geo.location;
      }

      try {
        await prisma.lead.update({ where: { id: lead.id }, data: { ...data, signals: nextSignals } });
        updated++;
      } catch (error) {
        console.error(`   ⚠️  Could not update ${lead.companyName}:`, error.message);
      }
    })
  );
  if (pending.length) console.log(`🧩 Enriched ${updated} of ${pending.length} older leads`);
  return updated;
}

/**
 * Re-check whether job-posting leads are still open (Greenhouse/Lever return
 * 404 once closed). Checks leads inside the recency window that weren't
 * checked in the last 12 hours, up to `limit` per scan. Free.
 */
export async function recheckJobPostings(limit = 25) {
  const leads = await allLeads(prisma);
  const due = leads
    .filter((lead) => {
      const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
      if (!jobApiUrl(signals.tavilyUrl) || signals.jobOpen === false) return false;
      if (!isRecent(signals.postedAt, archiveFor(lead.lob, isHiringLead(lead)))) return false;
      const last = signals.jobCheckedAt ? new Date(signals.jobCheckedAt).getTime() : 0;
      return Date.now() - last > 12 * 3600000;
    })
    .slice(0, limit);

  let closed = 0;
  await Promise.all(
    due.map(async (lead) => {
      const open = await isJobOpen(lead.signals.tavilyUrl);
      if (open === null) return; // couldn't tell: try again next scan
      if (!open) closed++;
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          signals: {
            ...lead.signals,
            jobOpen: open,
            jobCheckedAt: new Date().toISOString(),
            ...(open ? {} : { jobClosedAt: new Date().toISOString() }),
          },
        },
      });
    })
  );
  if (due.length) console.log(`📋 Re-checked ${due.length} job postings: ${closed} closed`);
  return { checked: due.length, closed };
}

/**
 * LinkedIn posts can be deleted after they were saved: check saved LinkedIn
 * leads once a day through LinkedIn's public embed address (free) and mark
 * deleted ones, which the dashboard then hides. Undecided answers are retried
 * on the next scan.
 */
export async function recheckLinkedInPosts(limit = 40) {
  const leads = await allLeads(prisma);
  const due = leads
    .filter((lead) => {
      const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
      if (signals.leadType !== 'linkedin_post' || signals.linkedinPost?.removed) return false;
      if (!isRecent(signals.postedAt, LEAD_ARCHIVE_DAYS)) return false;
      const last = new Date(signals.linkedinPost?.checkedAt || signals.linkedinPost?.fetchedAt || 0).getTime();
      return Date.now() - last > 24 * 3600000;
    })
    .slice(0, limit);

  let deleted = 0;
  await Promise.all(
    due.map(async (lead) => {
      const gone = await postDeletedPerEmbed(lead.signals.tavilyUrl);
      if (gone === null) return; // couldn't tell: try again next scan
      if (gone) deleted++;
      const now = new Date().toISOString();
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          signals: {
            ...lead.signals,
            linkedinPost: {
              ...(lead.signals.linkedinPost || {}),
              checkedAt: now,
              ...(gone ? { removed: true, removedAt: now, isRequest: false, notRequestReason: 'post deleted' } : {}),
            },
          },
        },
      });
    })
  );
  if (due.length) console.log(`🔗 Re-checked ${due.length} LinkedIn posts: ${deleted} deleted`);
  return { checked: due.length, deleted };
}

/**
 * Main lead discovery engine
 */
/**
 * @param {{ mode?: 'full' | 'linkedin', only?: string[] | null }} [options] 'linkedin'
 * runs only the LinkedIn searches (the afternoon refresh) and skips the paid
 * follow-ups; `only` runs just the given search kinds or search intents
 * (manual runs and tests, e.g. ['tender'] or one search's intent).
 */
// ---- Funded companies hiring IT roles (daily, free until a company qualifies) ----
// Recently funded companies (Google News) whose careers board (Greenhouse /
// Lever / Ashby) has MIN_FUNDED_IT_ROLES+ open IT roles. Only those get the
// company-profile lookup (about 1 search credit) for size and location.
// Tech stack: Apollo, on demand from the lead page.
const FUNDING_NEWS = [
  { query: 'raises "Series A" software OR SaaS OR platform', edition: 'US' },
  { query: 'raises "Series B" OR "Series C" software OR SaaS OR platform', edition: 'US' },
  { query: 'raises funding (healthtech OR "health tech" OR "digital health" OR pharma OR medtech)', edition: 'US' },
  { query: 'raises funding (insurtech OR insurance OR fintech)', edition: 'US' },
  { query: 'raises funding (energy OR cleantech OR climate OR manufacturing OR logistics OR retail) startup', edition: 'US' },
  { query: 'raises "Series A" OR "Series B" AI startup', edition: 'US' },
  { query: 'raises "Series A" OR "Series B" startup', edition: 'GB' },
  { query: 'raises funding startup (UAE OR Dubai OR "Abu Dhabi")', edition: 'AE' },
];
const FUNDING_NEWS_DAYS = 14;
const MAX_FUNDED_COMPANIES = 60;

async function inBatches(items, size, task) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(task))));
  return out;
}

/**
 * Is the company found by name the one in the news? (lib/companyMatch.js, user
 * 2026-12-14.) Run only for a company about to be saved: one free Brave search,
 * the same one that finds the article link, so that isn't looked up again.
 * When the search fails the headline alone is compared: usually "review".
 * @returns {Promise<{ match: object, article: object }>} `article`: signals to save with the lead
 */
async function checkNewsCompany({ name, item, profile, board = null }) {
  const at = new Date().toISOString();
  const found = await findStory({ title: item.title, publisher: item.publisher }).catch((error) => {
    console.error(`   Article lookup for ${name} failed: ${error.message}`);
    return null;
  });
  const match = checkCompany({ name, story: found?.text || item.title || '', profile, board });
  return { match: { ...match, checkedAt: at }, article: found ? { articleUrl: found.url, articleChecked: at } : {} };
}

/** What the lead keeps of the check. */
const companyMatchSignal = ({ status, reason, profileWrong, checkedAt }) => ({ status, reason, ...(profileWrong ? { detailsRemoved: true } : {}), checkedAt });

export async function discoverFundedLeads(seenCompanies) {
  const stats = { headlines: 0, companies: 0, boards: 0, qualified: 0, remembered: 0, saved: 0 };
  const FUNDED = 'funded:';
  const lookedUp = new Set(
    (await prisma.signalCheck.findMany({ where: { key: { startsWith: FUNDED }, checkedAt: { gte: new Date(Date.now() - RECHECK_DAYS * 86400000) } }, select: { key: true, outcome: true, checkedAt: true } }).catch(() => []))
      .filter((row) => stillRemembered(row))
      .map((row) => row.key)
  );
  const news = (
    await Promise.all(
      FUNDING_NEWS.map((search) =>
        searchNews(search.query, { days: FUNDING_NEWS_DAYS, edition: search.edition, max: 40 })
          .then((items) => items.map((item) => ({ ...item, search })))
          .catch((error) => {
            console.error(`Funding news error for "${search.query}":`, error.message);
            return [];
          })
      )
    )
  ).flat();
  stats.headlines = news.length;

  // One headline per company, newest first.
  const byCompany = new Map();
  for (const item of news.sort((a, b) => String(b.published_date).localeCompare(String(a.published_date)))) {
    if (headlineShowsVendorChosen(item.title)) continue;
    const funding = fundingFromHeadline(item.title);
    if (!funding) continue;
    const key = companyKey(funding.company);
    if (!key || byCompany.has(key) || seenCompanies.has(key) || NOT_COMPANIES.has(key) || NON_BUYERS.has(key)) continue;
    if (largeEnterpriseReason(funding.company) || publicSectorReason({ name: funding.company, title: item.title, publisher: item.publisher }) || defenseReason({ name: funding.company, title: item.title, publisher: item.publisher })) continue;
    // An Indian paper's story is about an Indian company (Navi, 2026-12-09).
    if (indianNewsReason({ publisher: item.publisher })) continue;
    if (!item.published_date || !isRecent(item.published_date, LEAD_MAX_AGE_DAYS)) continue;
    byCompany.set(key, { key, item, funding });
  }
  const candidates = [...byCompany.values()].slice(0, MAX_FUNDED_COMPANIES);
  stats.companies = candidates.length;
  console.log(`\n💰 Funded companies: ${news.length} headlines, ${candidates.length} companies to check`);

  // Careers boards (free), a few at a time.
  const checked = await inBatches(candidates, 6, async (candidate) => {
    const board = await findCareersBoard(candidate.funding.company);
    if (!board) return null;
    const it = itJobs(board.jobs);
    return { ...candidate, board, it };
  });

  for (const found of checked) {
    if (!found) continue;
    stats.boards++;
    const { key, item, funding, board, it } = found;
    const name = funding.company;
    if (it.length < MIN_FUNDED_IT_ROLES) {
      console.log(`   ⏭️  Skipped: ${name} (${it.length} open IT role${it.length === 1 ? '' : 's'} on ${board.kind}, need ${MIN_FUNDED_IT_ROLES}+)`);
      continue;
    }
    stats.qualified++;
    seenCompanies.add(key);
    try {
      const skills = skillsFromJobs(it);
      const { lob, services } = servicesForRoles(it);
      if (!lob) {
        console.log(`   ⏭️  Skipped: ${name} (its IT roles are all on ERP systems Amzur doesn't do: NetSuite only)`);
        continue;
      }
      // Free checks on the careers board come before the paid company lookup.
      // Extended Team needs a sign of outside help, not just direct hires (2026-12-13).
      const fundedBoard = lob === 'Extended' ? await openItRoles(board.url).catch(() => null) : null;
      const boardReason = lob !== 'Extended' ? null : indiaHiring(fundedBoard) || (teamOutsideHelp(fundedBoard) ? null : 'direct hires only: no contract roles or staffing-vendor wording on its board');
      if (boardReason) {
        console.log(`   ⏭️  Skipped: ${name} (${boardReason})`);
        continue;
      }
      // Looked up in an earlier scan and not a lead: its news stays in the feed
      // for two weeks, and each lookup costs a search credit.
      if (lookedUp.has(FUNDED + key)) {
        stats.remembered++;
        continue;
      }
      const raised = [funding.round, funding.amount].filter(Boolean).join(', ');
      const intentSignal = `Raised funding${raised ? ` (${raised})` : ''} · hiring ${it.length} IT roles`;
      const hiringIn = [...new Set(it.flatMap((job) => job.locations || [job.location]).filter(Boolean))].slice(0, 6);
      const itPostings = it.reduce((sum, job) => sum + (job.postings || 1), 0);

      const skipFunded = async (reason, profile) => {
        console.log(`   ⏭️  Skipped: ${name} (${reason})`);
        const outcome = String(profile ? rememberedReason(reason, profile) : `company profile not found; ${reason}`).slice(0, 300);
        if (searchFailed) return;
        await prisma.signalCheck
          .upsert({ where: { key: FUNDED + key }, create: { key: FUNDED + key, source: 'funding', outcome }, update: { source: 'funding', outcome, checkedAt: new Date() } })
          .catch(() => null);
      };
      let searchFailed = false;
      // `known`: the mix-up check's result, when the details were left out.
      const consider = async (profile, known = null) => {
        const skip = (reason) => skipFunded(reason, profile);
        const industry = classifyIndustry(`${name} ${item.title} ${profile?.linkedinIndustry || ''} ${profile?.description || ''}`, name);
        const tooLarge = largeEnterpriseReason(name, profile?.employees);
        if (tooLarge) {
          return skip(`${tooLarge}`);
        }
        const publicBody = publicSectorReason({ name, industry, linkedinIndustry: profile?.linkedinIndustry, website: profile?.website });
        if (publicBody) {
          return skip(`${publicBody}: public sector`);
        }
        if (isServicesFirm(profile?.linkedinIndustry)) {
          return skip(`IT services / staffing firm: a competitor, not a buyer`);
        }
        // IT and software companies are not leads (2026-12-03).
        const fundedCompany = await withAiIndustry(name, profile, item.title);
        const defenseFunded = companyDefenseReason(name, fundedCompany, item.title, item.publisher);
        if (defenseFunded) {
          return skip(`${defenseFunded}`);
        }
        const techFunded = techCompanyReason({ industry, signals: { company: fundedCompany, searchContext: item.title } });
        if (techFunded) {
          return skip(`${techFunded}`);
        }
        // Large software / SaaS companies are no Extended Team opportunity (2026-12-13;
        // under 1,000 employees they count again, 2026-12-16); for other services
        // (AI, Application Development ...) they all count.
        const softwareFunded = lob === 'Extended' ? extendedSoftwareReason({ signals: { company: fundedCompany } }) : null;
        if (softwareFunded) {
          return skip(`${softwareFunded}: not an Extended Team opportunity`);
        }
        // Location: the company's HQ, else the headline, else where it's hiring.
        let geo = classifyGeography({ locations: [profile?.headquarters], text: item.title });
        if (geo.region === 'Unknown') geo = classifyGeography({ locations: hiringIn, text: '' });
        if (geo.region === 'Unknown' || isOutsideRegion(geo.region)) {
          return skip(`${geo.region === 'Unknown' ? 'location unknown' : `outside target regions: ${geo.location || geo.region}`}`);
        }
        const roleText = it.map((job) => job.title).join('; ');
        const allowed = regionAllows(geo.region, { lob, text: `${item.title} ${roleText}` });
        if (!allowed.ok) {
          return skip(`${allowed.reason}`);
        }
        const icp = checkIcp({
          companyName: name,
          industry,
          lob,
          revenue: profile?.revenue ?? null,
          employees: profile?.employees ?? null,
          signals: { company: profile, sourceTitle: item.title, searchContext: item.title, geography: geo.region },
        });
        if (icp.status === 'outside') {
          return skip(`outside ICP: ${icp.summary}`);
        }

        const checked = known || (await checkNewsCompany({ name, item, profile, board }));
        if (checked.match.skip) {
          return skipFunded(`another company with the same name: ${checked.match.reason}`, profile);
        }
        if (checked.match.profileWrong && !known) {
          console.log(`   🔀 ${name}: company details left out (another company with the same name)`);
          // Judged again without them: size, industry and location came from the wrong company.
          await consider(null, checked);
          return;
        }

        const serviceNames = services.map((s) => `${LOB_SERVICES[s.lob] || s.lob} (${s.roles} role${s.roles === 1 ? '' : 's'})`);
        const website = profile?.website || null;
        const requirement = {
          kind: 'funded',
          headline: item.title,
          summary: `${name} ${raised ? `raised ${raised}` : 'raised funding'} and has ${it.length} open IT role${it.length === 1 ? '' : 's'} (of ${board.jobs.length} jobs) on its careers page.`,
          facts: [
            ...(funding.round ? [{ label: 'Round', value: funding.round }] : []),
            ...(funding.amount ? [{ label: 'Amount', value: funding.amount }] : []),
            { label: 'Open IT roles', value: `${it.length} of ${board.jobs.length} jobs` },
            { label: 'Careers page', value: board.url },
            ...(hiringIn.length ? [{ label: 'Hiring in', value: hiringIn.join('; ') }] : []),
            ...(item.publisher ? [{ label: 'Published by', value: item.publisher }] : []),
          ],
          sections: [
            ...(skills.length ? [{ title: 'Skills and platforms they hire for', bullets: skills.slice(0, 10).map((s) => `${s.name}: ${s.roles} role${s.roles === 1 ? '' : 's'}`) }] : []),
            { title: 'Maps to Amzur services', bullets: serviceNames },
          ],
          from: 'Funding news + careers page',
        };
        await prisma.lead.create({
          data: {
            companyName: name,
            industry,
            website,
            employees: profile?.employees ?? null,
            revenue: profile?.revenue ?? null,
            hq: profile?.headquarters || geo.location || null,
            lob,
            intentSignal,
            recommendedService: LOB_SERVICES[lob],
            leadScore: scoreLead(industry, 72, 88),
            source: `Funding news + careers page (${item.publisher || 'Google News'})`,
            outreachEmail: website ? `contact@${website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')}` : null,
            signals: {
              leadType: 'funded_hiring',
              techStack: [],
              whyThisLead: [
                `Raised funding${raised ? `: ${raised}` : ''} (${item.published_date.slice(0, 10)})`,
                `${it.length} open IT roles on its ${board.kind} careers page`,
                ...(skills.length ? [`Hiring for: ${skills.slice(0, 6).map((s) => s.name).join(', ')}`] : []),
                `Maps to: ${serviceNames.join(', ')}`,
              ],
              funding: { ...funding, headline: item.title, url: item.url, publisher: item.publisher || null, date: item.published_date },
              careers: {
                board: board.kind,
                url: board.url,
                totalRoles: board.jobs.length,
                itRoles: it.map((job) => ({ title: job.title, location: (job.locations || []).join('; ') || job.location || null })),
                skills: skills.map(({ name: skill, roles }) => ({ name: skill, roles })),
                services,
                checkedAt: new Date().toISOString(),
              },
              openItRoles: {
                itRoles: it.length,
                itPostings,
                itLocations: new Set(it.flatMap((job) => job.locations || []).map((place) => place.trim().toLowerCase())).size,
                countRule: 'distinct-title',
                totalRoles: board.jobs.length,
                roles: it.slice(0, 40).map((job) => ({ title: job.title.trim(), location: (job.locations || []).join('; ') || job.location || null, postings: job.postings || 1 })),
                boardUrl: board.url,
                board: board.kind,
                checkedAt: new Date().toISOString(),
              },
              searchContext: item.title,
              dataSource: 'Google News + careers page',
              tavilyUrl: item.url,
              postedAt: item.published_date,
              postedAtSource: `News feed (${item.publisher || 'Google News'})`,
              postedAtChecked: true,
              company: profile,
              companyMatch: companyMatchSignal(checked.match),
              ...checked.article,
              companyChecked: true,
              sourceTitle: item.title,
              requirement,
              requirementChecked: true,
              geography: geo.region,
              location: geo.location,
            },
          },
        });
        stats.saved++;
        console.log(`      ✅ Saved ${name} (${LOB_SERVICES[lob]}): ${intentSignal}`);
      };
      await consider(await findCompanyProfile(name, { sourceUrl: item.url, text: `${item.title || ''} ${item.content || ''}` }).catch(() => {
        searchFailed = true; // says nothing about the company: not remembered
        return null;
      }));
    } catch (error) {
      console.error(`      ❌ Error saving funded lead ${name}:`, error.message);
    }
  }
  console.log(`💰 Funded: ${stats.boards} careers boards found, ${stats.qualified} with ${MIN_FUNDED_IT_ROLES}+ IT roles, ${stats.remembered} looked up before, ${stats.saved} saved`);
  return stats;
}

// Company growth news and LinkedIn company updates (built 2026-12-13) were
// removed the same day with the Extended Team job-board searches: they saved
// companies hiring their own employees (user: "what is the point of fetching
// them if those are direct hires").

// ---- Trigger events (daily): new tech / finance leaders, acquisitions ----
// (SEC filings, as a lead source and a revenue lookup, were removed on 2026-12-03.)
// Events that usually start an IT project. Quality first: a company becomes a
// lead only when its size is CONFIRMED inside the ICP (revenue or headcount;
// "unverified" is not enough), it is in a target region, private-sector, not a
// large enterprise and not an IT services firm. News is free (Google News);
// each news candidate costs one company-profile lookup (about 1 search credit),
// at most MAX_TRIGGER_PROFILES a scan, and companies that didn't qualify are
// remembered (SignalCheck) so they aren't paid for daily: for 30 days, or 4 when
// the search found no company or no location (lib/triggerEvents.js).
const LEADERSHIP_NEWS = [
  { query: 'appoints "Chief Information Officer" OR "Chief Technology Officer" OR "Chief Digital Officer"', edition: 'US' },
  { query: 'names new CIO OR CTO', edition: 'US' },
  { query: 'appoints "Chief Financial Officer"', edition: 'US' },
  { query: 'appoints "Chief Information Officer" OR "Chief Technology Officer" OR "Chief Financial Officer"', edition: 'GB' },
  { query: 'appoints CIO OR CTO OR CFO (UAE OR Dubai OR "Abu Dhabi")', edition: 'AE' },
];
const ACQUISITION_NEWS = [
  { query: '"completes acquisition of" OR "completed the acquisition of"', edition: 'US' },
  { query: 'acquires (manufacturer OR distributor OR logistics OR healthcare OR insurance OR retailer)', edition: 'US' },
  { query: '"completes acquisition of"', edition: 'GB' },
];
const MAX_TRIGGER_PROFILES = 35;

const TRIGGER_WHY = {
  leadership: (role) => `New ${role}: new technology and finance leaders usually review vendors and start projects in their first months`,
  acquirer: (acquired) => `Completed the acquisition of ${acquired}: systems (ERP, data, cloud) to combine`,
  'carve-out': (acquirer) => `Bought by ${acquirer}: new owners usually fund system upgrades (ERP, reporting, cloud) after buying`,
};

/** Checks every trigger lead must pass; returns the reason it doesn't qualify, or the qualified details. */
async function triggerQualifies({ name, title, lob, profile, industry, geo, ambiguousCio = false, role = null }) {
  const tooLarge = largeEnterpriseReason(name, profile?.employees);
  if (tooLarge) return { skip: tooLarge };
  // Public bodies are buyers only in the USA (2026-12-08).
  const publicBody = publicSectorReason({ name, industry, linkedinIndustry: profile?.linkedinIndustry, website: profile?.website, title, region: geo?.region || null, location: geo?.location || '' });
  if (publicBody) return { skip: `${publicBody}: public sector outside the USA` };
  if (isServicesFirm(profile?.linkedinIndustry)) return { skip: 'IT services / staffing firm: a competitor' };
  // IT and software companies are not leads (2026-12-03).
  const triggerCompany = await withAiIndustry(name, profile, title);
  const defenseTrigger = companyDefenseReason(name, triggerCompany, title);
  if (defenseTrigger) return { skip: defenseTrigger };
  const techTrigger = techCompanyReason({ industry, signals: { company: triggerCompany } });
  if (techTrigger) return { skip: techTrigger };
  // Acquisition news counts only for companies outside IT: a software company
  // combines the systems with its own engineers (user, 2026-12-15, Medallion).
  if (role === 'acquirer' || role === 'carve-out') {
    const software = softwareCompanyReason({ signals: { company: triggerCompany } });
    if (software) return { skip: `${software}: has its own software team, so acquisition news isn't a need` };
  }
  if (ambiguousCio && INVESTMENT_FIRM.test(`${profile?.linkedinIndustry || ''} ${profile?.description || ''} ${industry}`)) {
    return { skip: '"CIO" at an investment / real-estate firm means Chief Investment Officer' };
  }
  if (!geo || geo.region === 'Unknown') return { skip: 'location unknown' };
  if (isOutsideRegion(geo.region)) return { skip: `outside target regions: ${geo.location || geo.region}` };
  const allowed = regionAllows(geo.region, { lob, text: title });
  if (!allowed.ok) return { skip: allowed.reason };
  const icp = checkIcp({
    companyName: name,
    industry,
    lob,
    revenue: profile?.revenue ?? null,
    employees: profile?.employees ?? null,
    signals: { company: profile, sourceTitle: title, searchContext: title, geography: geo.region },
  });
  if (icp.status === 'outside') return { skip: `outside ICP: ${icp.summary}` };
  if (icp.checks.size.status !== 'match') return { skip: `size not confirmed inside the ICP (${icp.checks.size.reason})` };
  return { icp };
}

export async function discoverTriggerLeads(seenCompanies) {
  const stats = { headlines: 0, candidates: 0, checked: 0, saved: 0, skips: {}, errors: [] };
  // Why companies weren't saved (numbers dropped so reasons group), for the scan report.
  const countSkip = (reason) => {
    const group = String(reason).replace(/\$?\d[\d,.]*\d?[MBK]?\b/g, 'N').slice(0, 100);
    stats.skips[group] = (stats.skips[group] || 0) + 1;
  };
  // A failed request is not a "no": it is reported and retried next scan, never remembered.
  const noteError = (what, error) => {
    const status = error?.response?.status;
    if (stats.errors.length < 8) stats.errors.push(`${what}: ${status ? `HTTP ${status}` : error?.message || error}`.slice(0, 160));
    console.error(`   ⚠️  ${what} failed (${status || error?.message}); not remembered, retried next scan`);
  };
  const recent = await prisma.signalCheck
    .findMany({ where: { checkedAt: { gte: new Date(Date.now() - RECHECK_DAYS * 86400000) } }, select: { key: true, outcome: true, checkedAt: true } })
    .catch(() => []);
  const checkedBefore = new Set(recent.filter((row) => stillRemembered(row)).map((row) => row.key));
  const remember = (key, source, outcome) => {
    countSkip(outcome);
    return rememberCheck(key, source, outcome);
  };
  const rememberCheck = (key, source, outcome) =>
    prisma.signalCheck
      .upsert({ where: { key }, create: { key, source, outcome: outcome.slice(0, 300) }, update: { source, outcome: outcome.slice(0, 300), checkedAt: new Date() } })
      .catch(() => null);

  const save = async ({ key, name, lob, industry, profile, geo, icp, website, hq, revenue, employees, intentSignal, why, trigger, requirement, url, postedAt, postedAtSource, source, title, score, checked }) => {
    seenCompanies.add(key);
    await prisma.lead.create({
      data: {
        companyName: name,
        industry,
        website: website || null, // never guessed: Apollo confirms it from the lead page
        employees: employees ?? null,
        revenue: revenue ?? null,
        hq: hq || null,
        lob,
        intentSignal,
        recommendedService: LOB_SERVICES[lob],
        leadScore: scoreLead(industry, score[0], score[1]),
        source,
        outreachEmail: null,
        signals: {
          leadType: 'trigger_event',
          trigger,
          techStack: [],
          whyThisLead: [...why, `Size: ${icp.checks.size.reason}`, `Maps to: ${LOB_SERVICES[lob]}`],
          searchContext: title,
          dataSource: source,
          tavilyUrl: url,
          postedAt,
          postedAtSource,
          postedAtChecked: true,
          company: profile,
          companyMatch: companyMatchSignal(checked.match),
          ...checked.article,
          companyChecked: true,
          sourceTitle: title,
          requirement,
          requirementChecked: true,
          geography: geo.region,
          location: geo.location,
        },
      },
    });
    stats.saved++;
    console.log(`      ✅ Saved ${name} (${LOB_SERVICES[lob]}): ${intentSignal}`);
  };

  // ---- news: new leaders and acquisitions ----
  const fetchNews = (list, type) =>
    Promise.all(
      list.map((search) =>
        searchNews(search.query, { days: LEAD_MAX_AGE_DAYS, edition: search.edition, max: 40 })
          .then((items) => items.map((item) => ({ ...item, type, edition: search.edition })))
          .catch((error) => {
            console.error(`Trigger news error for "${search.query}":`, error.message);
            return [];
          })
      )
    ).then((lists) => lists.flat());
  const news = [
    ...(await fetchNews(LEADERSHIP_NEWS, 'leadership')),
    ...(await fetchNews(ACQUISITION_NEWS, 'acquisition')),
  ];
  stats.headlines = news.length;

  const byCompany = new Map();
  for (const item of news.sort((a, b) => String(b.published_date).localeCompare(String(a.published_date)))) {
    if (!item.published_date || !isRecent(item.published_date, LEAD_MAX_AGE_DAYS)) continue;
    const event =
      item.type === 'leadership' ? appointmentFromHeadline(item.title) : acquisitionFromHeadline(item.title);
    if (!event) continue;
    const key = companyKey(event.company);
    if (!key || byCompany.has(key) || seenCompanies.has(key) || checkedBefore.has(key) || NOT_COMPANIES.has(key) || NON_BUYERS.has(key)) continue;
    if (largeEnterpriseReason(event.company) || publicSectorReason({ name: event.company, title: item.title, publisher: item.publisher }) || defenseReason({ name: event.company, title: item.title, publisher: item.publisher })) continue;
    if (indianNewsReason({ publisher: item.publisher })) continue;
    byCompany.set(key, { key, item, event });
  }
  // USA first (first-priority region), newest first within each edition.
  const candidates = [...byCompany.values()].sort((a, b) => (a.item.edition === 'US' ? 0 : 1) - (b.item.edition === 'US' ? 0 : 1)).slice(0, MAX_TRIGGER_PROFILES);
  stats.candidates = candidates.length;
  console.log(`\n📣 Trigger events: ${news.length} headlines, ${candidates.length} companies to check`);

  await inBatches(candidates, 5, async ({ key, item, event }) => {
    const name = event.company;
    const lob = event.lob || 'ERP';
    try {
      let searchFailed = false;
      const profile = await findCompanyProfile(name, { sourceUrl: item.url, text: `${item.title || ''} ${item.content || ''}`, allowFullerName: true }).catch((error) => {
        noteError(`Company profile for ${name}`, error);
        searchFailed = true;
        return null;
      });
      stats.checked++;
      if (!profile) {
        // A search that failed says nothing about the company: not remembered.
        if (searchFailed) countSkip('company profile not found');
        else await remember(key, item.type, 'company profile not found');
        console.log(`   ⏭️  Skipped: ${name} (company profile not found)`);
        return;
      }
      const industry = classifyIndustry(`${name} ${item.title} ${profile.linkedinIndustry || ''} ${profile.description || ''}`, name);
      const geo = classifyGeography({ locations: [profile.headquarters], text: item.title });
      const result = await triggerQualifies({ name, title: item.title, lob, profile, industry, geo, ambiguousCio: !!event.ambiguous, role: event.role });
      if (result.skip) {
        await remember(key, item.type, rememberedReason(result.skip, profile));
        console.log(`   ⏭️  Skipped: ${name} (${result.skip})`);
        return;
      }
      // Its size and location were read from the profile: if that is another
      // company's, nothing about this one is confirmed.
      const checked = await checkNewsCompany({ name, item, profile });
      if (checked.match.skip) {
        await remember(key, item.type, `another company with the same name: ${checked.match.reason}`);
        console.log(`   ⏭️  Skipped: ${name} (another company with the same name: ${checked.match.reason})`);
        return;
      }
      // A company found under a longer name is a guess until the article agrees.
      if (profile.fullerName && checked.match.status !== 'match') {
        const reason = `not confirmed that it is ${profile.fullerName}`;
        await remember(key, item.type, reason);
        console.log(`   ⏭️  Skipped: ${name} (${reason})`);
        return;
      }
      const date = item.published_date.slice(0, 10);
      const leadership = item.type === 'leadership';
      const whyLine = leadership ? TRIGGER_WHY.leadership(event.role) : TRIGGER_WHY[event.role](event.role === 'acquirer' ? event.acquired : event.acquirer);
      const intentSignal = leadership
        ? `New ${event.role} appointed (${date})`
        : event.role === 'acquirer'
          ? `Completed acquisition of ${event.acquired} (${date})`
          : `Acquired by ${event.acquirer} (${date})`;
      await save({
        key,
        name,
        lob,
        industry,
        profile,
        geo,
        icp: result.icp,
        website: profile.website,
        hq: profile.headquarters || geo.location,
        revenue: profile.revenue,
        employees: profile.employees,
        intentSignal,
        why: [`${whyLine} (${date})`],
        trigger: leadership
          ? { type: 'leadership', role: event.role, headline: item.title, url: item.url, date: item.published_date }
          : { type: 'acquisition', role: event.role, acquirer: event.acquirer, acquired: event.acquired, headline: item.title, url: item.url, date: item.published_date },
        requirement: {
          kind: 'press',
          headline: item.title,
          summary: whyLine,
          facts: [
            { label: 'Event', value: leadership ? `New ${event.role}` : event.role === 'acquirer' ? `Acquired ${event.acquired}` : `Acquired by ${event.acquirer}` },
            ...(item.publisher ? [{ label: 'Published by', value: item.publisher }] : []),
          ],
          sections: [],
          from: 'News',
        },
        url: item.url,
        postedAt: item.published_date,
        postedAtSource: `News feed (${item.publisher || 'Google News'})`,
        source: `${leadership ? 'New leader' : 'Acquisition'} news (${item.publisher || 'Google News'})`,
        title: item.title,
        score: leadership ? [60, 78] : [58, 75],
        checked,
      });
    } catch (error) {
      console.error(`      ❌ Error checking trigger lead ${name}:`, error.message);
    }
  });

  console.log(`📣 Trigger events: ${stats.checked} news companies checked, ${stats.saved} saved`);
  return stats;
}

/**
 * @param {{ mode?: string, only?: string[] | null, startedBy?: string | null }} [options]
 *   startedBy: who started a manual scan ("Refresh results"), kept on the scan run.
 */
export async function discoverLeads({ mode = 'full', only = null, startedBy = null } = {}) {
  // The searches as set on the Searches page (paused ones left out).
  const searches = (await effectiveSearches()).filter((s) => !s.paused);
  // LinkedIn on Serper: only the searches whose turn it is (lib/linkedinTurns.js).
  const onSerper = (s) => s.kind === 'linkedin' && !s.only;
  const turn =
    only || mode === 'jobs'
      ? []
      : linkedInTurn(
          searches.filter(onSerper),
          await prisma.scanRun.findMany({ where: { completedAt: { not: null }, startedAt: { gte: new Date(Date.now() - 2 * 86400000) } }, select: { startedAt: true, sources: true } })
        );
  // `only`: a list of search kinds to run (manual runs and tests, e.g. ['tender']).
  const baseSearches = only
    ? searches.filter((s) => only.includes(s.kind || 'web') || only.includes(s.intent))
    : mode === 'linkedin'
      ? turn
      : mode === 'jobs'
        ? // The hourly Amzur-job-search run: the watched job boards only, no search.
          []
        : [...searches.filter((s) => !onSerper(s)), ...turn];
  const activeSearches = baseSearches;
  console.log(`🔍 Starting lead discovery (${mode === 'linkedin' ? 'LinkedIn only' : mode === 'jobs' ? 'watched job boards only' : 'full scan'})...`);

  const scanRun = await prisma.scanRun.create({
    data: {
      startedAt: new Date(),
      companiesScanned: 0,
      newLeadsFound: 0,
      // Known while it runs too: an hourly job search never holds up a scan.
      sources: mode === 'jobs' ? { __mode: mode } : {},
    },
  });

  let totalCompaniesScanned = 0;
  let newLeadsFound = 0;
  const sourcesBreakdown = {};

  // Skip companies we already have. Compare by company name: job-board results
  // all share a domain (jobs.lever.co), so domains can't identify a company.
  const existingLeads = await allLeadKeys(prisma);
  // Except one kept in Not relevant only because its posting ended: a new posting
  // from that company is new (2026-12-14). The old link stays skipped below.
  const seenCompanies = new Set(existingLeads.filter((lead) => !onlyExpired(lead)).map((lead) => companyKey(lead.companyName)));
  // Companies that sell NetSuite / IT services, found earlier: never fetched again (2026-12-07).
  for (const key of await netsuiteProviderKeys(prisma)) seenCompanies.add(key);
  // And by source link: a lead renamed by hand (LSP44 -> project44, 2026-12-07)
  // would otherwise come back under the job board's name.
  const seenSourceUrls = new Set(existingLeads.map((lead) => lead.signals?.tavilyUrl).filter(Boolean));
  // Opportunities marked Not relevant and then deleted (lib/dismissedLeads.js): never fetched again.
  const dismissed = await dismissedKeys(prisma);
  for (const key of dismissed.companies) seenCompanies.add(key);
  for (const url of dismissed.urls) seenSourceUrls.add(url);

  console.log(`📊 ${existingLeads.length} existing leads in database; ${dismissed.companies.size} deleted Not relevant companies also skipped`);

  const pendingSaves = [];
  lastSearchError = null;

  // Amzur-job-search API (lib/amzurJobSearch.js, user, 2026-12-13): new postings
  // on the watched job boards, read while the searches run. Free; full scans and
  // the hourly run, not the LinkedIn refresh. Left out of a full scan that starts
  // during an hourly run: both would save the same new posting.
  const boardsBeingRead = mode === 'full' && (await jobSearchRunning(prisma));
  const watchedBoards =
    (!only && mode !== 'linkedin' && !boardsBeingRead) || (only && only.includes('amzur-jobs'))
      ? fetchAmzurJobSearch(prisma).catch((error) => {
          console.error(`${AMZUR_JOB_SEARCH} failed:`, error.message);
          return [];
        })
      : Promise.resolve([]);

  // Run all searches in parallel; Tavily latency dominates scan time.
  const searchResults = await Promise.all(
    activeSearches.map(async (search) => ({ search, results: await fetchForSearch(search) }))
  );
  // LinkedIn asks from the last 24 hours (lib/apifyLinkedIn.js): at most once per
  // 6-hour block and within its monthly budget; nothing without APIFY_TOKEN.
  if (only ? only.includes('apify') : mode !== 'jobs') {
    const apify = await fetchApifyLinkedIn({ force: !!(only && only.includes('apify')) }).catch((error) => {
      console.error('Apify LinkedIn search failed:', error.response?.data?.error?.message || error.message);
      return [];
    });
    searchResults.push(...apify);
  }
  // Every job board in this scan's results joins the watch list, for the next full scan.
  const boardLinks = searchResults.flatMap(({ results }) => (results || []).map((result) => ({ url: result.url })));
  await rememberBoards(prisma, boardLinks, 'search').catch((error) => console.error(`${AMZUR_JOB_SEARCH}: watch list not updated:`, error.message));
  // A posting a search already returned this scan is read once, there.
  const inThisScan = new Set(boardLinks.map((link) => link.url));
  searchResults.push(...(await watchedBoards).map((group) => ({ ...group, results: group.results.filter((result) => !inThisScan.has(result.url)) })));

  // Companies looked up for an earlier job ad that names outside developers.
  const OUTSIDE_TEAM = 'outside-team:';
  const outsideTeamSeen = new Map(
    (await prisma.signalCheck.findMany({ where: { key: { startsWith: OUTSIDE_TEAM } }, select: { key: true, outcome: true, checkedAt: true } }).catch(() => []))
      .filter((row) => stillRemembered(row))
      .map((row) => [row.key, row.outcome])
  );

  for (const { search, results: fetched } of searchResults) {
    const { query } = search;
    const results = fetched || [];
    sourcesBreakdown[query] = results.length;
    console.log(`\n🔎 [${search.kind || search.lob}] "${query}": ${results.length} results`);

    for (const result of results) {
      totalCompaniesScanned++;

      const domain = extractDomain(result.url);
      if (!domain) continue;
      if (search.kind !== 'linkedin' && seenSourceUrls.has(result.url)) continue;

      if (search.kind === 'linkedin') {
        if (await saveLinkedInLead(search, result, seenCompanies)) newLeadsFound++;
        continue;
      }

      // Press, news and RFP pages are read for intent; job postings aren't.
      const isRequirementItem = !isJobBoard(domain);
      // RFP / news / web searches: a job advert is someone hiring, not an RFP (lib/jobAdvert.js).
      const jobAdvert = isRequirementItem ? jobAdvertReason(result.url) : null;
      if (jobAdvert) {
        console.log(`   ⏭️  Skipped: ${result.title} (${jobAdvert}: a job advert, not an RFP)`);
        continue;
      }
      // A headline announcing a vendor already chosen, a contract awarded, a
      // partnership or a go-live is not a lead, whoever the company is.
      const chosen = isRequirementItem ? headlineShowsVendorChosen(result.title) : null;
      if (chosen) {
        console.log(`   ⏭️  Skipped: ${result.title} (${chosen})`);
        continue;
      }

      const fromTender = search.kind === 'tender';
      let companyName = fromTender
        ? result.buyer
        : result.provider === AMZUR_JOB_SEARCH_PROVIDER
          ? result.company || (await companyFromJobBoardLink(result.url)) || result.companyGuess
        : search.kind === 'news'
          ? companyFromHeadline(result.title) || (search.texasPublicBodies ? publicBodyFromHeadline(result.title) : null)
          : extractCompanyName(result) || (isRequirementItem ? companyFromHeadline(result.title) : null) || (await companyFromJobBoardLink(result.url));
      // No organization in the headline (news, press, RFP items): the AI intent
      // check names the buyer, and drops items it reads as no buying signal
      // before any paid lookup. The verdict is cached for the check below.
      // Bid-listing pages (Exa RFP searches): a prime contractor's subcontract is
      // not the buyer's own RFP, and the buyer is named in the page text, not the title.
      if (isRequirementItem && !fromTender && isPrimeSubcontract(result.content)) {
        console.log(`   ⏭️  Skipped: ${result.title} (a prime contractor's subcontract, not the buyer's own RFP)`);
        continue;
      }
      if (!companyName && !fromTender && isRequirementItem) companyName = buyerFromBidPage(result.content);
      if (!companyName && !fromTender && isRequirementItem) {
        const early = await classifyVendorIntent({ title: result.title, text: result.content, url: result.url });
        if (early.method === 'model' && early.decision === 'exclude') {
          console.log(`   ⏭️  Skipped: ${result.title} (${early.reason})`);
          continue;
        }
        companyName = buyerName(early.buyer);
        if (companyName) console.log(`   🤖 Buyer named by the AI check: ${companyName} (${result.title})`);
      }
      if (!companyName) {
        console.log(`   ⏭️  Skipped: ${result.title} (no company name)`);
        continue;
      }

      const key = companyKey(companyName);
      if (!key || NOT_COMPANIES.has(key) || looksLikeJobTitle(companyName) || seenCompanies.has(key)) {
        continue;
      }

      if (NON_BUYERS.has(key) || describesItselfAsSeller(companyName, `${result.title} ${result.content || ''}`)) {
        console.log(`   ⏭️  Skipped: ${companyName} (sells services/products, not a buyer)`);
        seenCompanies.add(key);
        continue;
      }

      // Very large enterprises (Google, Microsoft, global banks...) aren't reachable prospects.
      const tooLarge = largeEnterpriseReason(companyName);
      if (tooLarge) {
        console.log(`   ⏭️  Skipped: ${companyName} (${tooLarge})`);
        seenCompanies.add(key);
        continue;
      }

      // Regional job searches: only technical roles (not sales, finance, admin).
      if (search.requireTechRole && !ROLE_PATTERN.test(result.title || '')) {
        console.log(`   ⏭️  Skipped: ${result.title} (not a technical role)`);
        continue;
      }

      // Job ads that name outside developers: the whole ad must say so, and the
      // job must be an IT one. Free, before any paid lookup (lib/outsideTeam.js).
      let outsideTeam = null;
      if (search.requireOutsideTeam) {
        const memory = outsideTeamSeen.get(OUTSIDE_TEAM + key);
        if (memory) {
          console.log(`   ⏭️  Skipped: ${companyName} (looked up before: ${memory})`);
          continue;
        }
        const ad = await jobAd(result.url);
        const jobTitle = cleanJobTitle(ad?.title || result.title || '', companyName);
        const found = ad && itJob(jobTitle) ? outsideTeamWording(ad.text) : null;
        const seller = found ? sellsItServices(ad.text) : null;
        const india = found && !seller ? await workableIndia(result.url, companyName, jobTitle) : null;
        const no = !ad
          ? 'the job ad can’t be read'
          : !itJob(jobTitle)
            ? 'not an IT job'
            : !found
              ? 'the ad doesn’t say they use outside developers'
              : seller
                ? `sells IT services itself: "${seller}"`
                : india?.team
                  ? `hiring its own IT team in India, e.g. ${india.team}`
                  : null;
        if (no) {
          console.log(`   ⏭️  Skipped: ${companyName}, ${jobTitle} (${no})`);
          continue;
        }
        outsideTeam = { ...found, jobTitle, ...(india?.sameJob ? { alsoInIndia: india.sameJob } : {}) };
      }

      // Job posts get their own intent once the LOB is known (lib/jobIntent.js).
      let intentSignal = search.intent;
      // How many IT roles the company has open on its job board (free). 3+ is
      // the main Extended Teams trigger; searches can require a minimum.
      const itOpen = isJobBoard(domain) ? await openItRoles(result.url) : null;
      // 3+ distinct IT roles, or one role for 3+ people ("3 Python developers,
      // same role": strong, user's Extended Team pointers, 2026-12-13).
      if (search.requireOpenItRoles && !teamQualifies(itOpen, search.requireOpenItRoles)) {
        console.log(`   ⏭️  Skipped: ${companyName} (${itOpen ? itOpen.itRoles : 'unknown'} open IT roles, need ${search.requireOpenItRoles}+)`);
        continue;
      }

      const sourceText = `${companyName} ${result.title || ''} ${result.content || ''}`;
      const classified = classifyIndustry(sourceText, companyName);
      // Education RFPs (schools, districts, colleges, universities) are Education
      // (2026-12-07); other tender buyers are public bodies unless the text says otherwise.
      const industry = isEducationRfp({ name: companyName, title: result.title || '', tender: fromTender })
        ? 'Education'
        : fromTender && classified === 'Other' ? 'Public Sector' : classified;
      // Industry-targeted searches match loosely; keep only results really in that industry.
      // IT Staffing searches: the job title must be a contract IT role.
      if (search.requireContractRole && !isContractRole(result.title)) {
        console.log(`   ⏭️  Skipped: ${result.title} (not a contract role)`);
        continue;
      }
      // Role searches (Forward Deployed Engineer): Google matches the phrase
      // anywhere on the page; the job title itself must name the role.
      if (search.requireJobTitle && !new RegExp(`\\b${search.requireJobTitle.replace(/[\s-]+/g, '[\\s-]+')}\\b`, 'i').test(result.title || '')) {
        console.log(`   ⏭️  Skipped: ${result.title} (job title doesn't name ${search.requireJobTitle})`);
        continue;
      }
      // The Texas public-body search: a Texas county, city or ISD buys through Amzur's DIR contracts.
      const texasLocation =
        search.texasPublicBodies && (isTexasCountyName(companyName) || isTexasDirBuyer({ name: companyName, title: result.title || '' })) ? 'Texas' : '';
      // Public bodies are buyers only in the USA (user, 2026-12-08; only Texas before),
      // non-profits nowhere (checked again with the company profile). One the text
      // places outside the USA is skipped now; where the region isn't clear yet, it
      // is decided once the lead's region is known (publicBody, below).
      const nameRegion = fromTender ? result.region || 'Europe' : classifyGeography({ text: `${result.title || ''} ${result.content || ''}` }).region;
      const publicByName = publicSectorReason({ name: companyName, tender: fromTender, title: result.title || '', publisher: result.publisher || null, location: texasLocation, region: nameRegion, url: result.url });
      if (publicByName && (nameRegion !== 'Unknown' || nonProfitReason(publicByName))) {
        console.log(`   ⏭️  Skipped: ${companyName} (${publicByName}: public sector outside the USA)`);
        continue;
      }
      let publicBody = publicByName;
      // Defence and military buyers and stories are not leads (checked again with the company profile).
      const defenseByName = defenseReason({ name: companyName, title: result.title || '', publisher: result.publisher || null });
      if (defenseByName) {
        console.log(`   ⏭️  Skipped: ${companyName} (${defenseByName})`);
        continue;
      }
      // A regulator asking for comment or policy input is not a purchase (NY DFS, 2026-12-09).
      const policyRequest = policyRequestReason({ title: result.title || '', text: result.content || '', publisher: result.publisher || null });
      if (policyRequest) {
        console.log(`   ⏭️  Skipped: ${companyName} (${policyRequest})`);
        continue;
      }
      const required = search.requireIndustry ? [].concat(search.requireIndustry) : null;
      if (required && !required.includes(industry)) {
        console.log(`   ⏭️  Skipped: ${companyName} (${industry}, not ${required.join(' / ')})`);
        continue;
      }
      seenCompanies.add(key);
      // A job whose title names NetSuite is a NetSuite hiring signal under
      // NetSuite ERP, whichever search found it (contract roles too); no other
      // job is ever an ERP lead (decided 2026-12-03).
      const netsuiteHire = isJobBoard(domain) && NETSUITE_TITLE.test(result.title || '');
      let lob = netsuiteHire
        ? 'ERP'
        : search.teamFromOpenItRoles && teamQualifies(itOpen, search.teamFromOpenItRoles)
          ? 'Extended'
          : search.lob === 'auto'
            ? result.lob || inferLob(sourceText)
            : search.lob;
      // An RFP is filed under the service its title names, not the one its search
      // looked for (De Pere's ERP RFP came from the legacy search, 2026-12-22).
      const rfpSearch = fromTender || /\b(rfps?|tenders?)\b/i.test(search.intent || '');
      const titledService = rfpSearch && !isJobBoard(domain) && !netsuiteHire ? rfpServiceFromTitle(result.title) : null;
      if (titledService && titledService !== lob) {
        console.log(`   🏷️  ${companyName}: filed as ${titledService} from the RFP title, not ${lob}`);
        lob = titledService;
        intentSignal = rfpIntentFor(intentSignal, lob);
      }
      // NetSuite hiring signal: the full NetSuite job title and the NetSuite
      // roles open, not the company's IT roles.
      // Job posts: the full job title and, for a team, the open IT roles
      // ("Hiring QA Automation Engineer · 9 open IT roles"), never the search's wording.
      if (netsuiteHire) intentSignal = netsuiteIntent(result.title || '', companyName, itOpen?.netsuiteRoles || 1);
      else if (isJobBoard(domain)) intentSignal = hiringIntent({ title: result.title || '', company: companyName, lob, itRoles: itOpen?.itRoles ?? null, roles: itOpen?.roles || [], sameRole: itOpen?.sameRole || null });
      if (outsideTeam && !netsuiteHire) intentSignal = outsideTeamIntent(outsideTeam, outsideTeam.jobTitle);
      // Every other job posting is only an IT Staffing / Extended Team lead (2026-12-03).
      if (isJobBoard(domain) && !HIRING_LOBS.has(lob) && !netsuiteHire) {
        console.log(`   ⏭️  Skipped: ${companyName} (job posting filed as ${lob}: hiring, not a requirement)`);
        continue;
      }
      // A posting that refuses outside staffing / recruiting firms (LeoLabs,
      // 2026-12-08) is no IT Staffing / Extended Team lead.
      if (HIRING_LOBS.has(lob) && !netsuiteHire) {
        const refusal = itOpen?.agencyNotice || noAgencyNotice(result.content || '');
        if (refusal) {
          console.log(`   ⏭️  Skipped: ${companyName} (won't work with outside staffing firms: "${refusal.slice(0, 120)}")`);
          continue;
        }
      }
      // A company hiring its own IT team in India already has the offshore team
      // Amzur would offer (Allwyn, user, 2026-12-14). Read from the job board, free.
      const indiaTeam = HIRING_LOBS.has(lob) && !netsuiteHire ? indiaHiring(itOpen) : null;
      if (indiaTeam) {
        console.log(`   ⏭️  Skipped: ${companyName} (${indiaTeam})`);
        continue;
      }
      // A job that needs a US security clearance is not a lead (P-1 AI, 2026-12-09).
      if (isJobBoard(domain)) {
        const clearance = itOpen?.clearance || clearanceRequirement(result.content || '');
        if (clearance) {
          console.log(`   ⏭️  Skipped: ${companyName} (needs a security clearance: "${clearance.slice(0, 120)}")`);
          continue;
        }
      }
      console.log(`   ➡️  ${companyName} (${lob}, ${industry}): ${intentSignal}`);

      // The company's own careers site ("careers.acme.com" -> acme.com) is evidence
      // of its website; the company name is not: "Clean Power Alliance of Southern
      // Califor" -> cleanpowerallianceofsoutherncalifor.com (2026-12-08), so no
      // website is saved until a profile lookup or Apollo confirms one.
      const careerDomain =
        domain.startsWith('careers.') || domain.startsWith('jobs.') ? domain.replace(/^(careers|jobs)\./, '') : null;
      const companyWebsite = careerDomain && !isJobBoard(domain) ? `https://${careerDomain}` : null;

      // Look up when the source was published and save the lead. Runs in
      // parallel with the rest of the scan; awaited after the loop.
      // Region-targeted searches: one region, or several (Forward Deployed Engineers: USA, Europe).
      const requiredRegions = search.requireRegion ? [].concat(search.requireRegion) : null;
      pendingSaves.push((async () => {
      try {
        const fromFeed = search.kind === 'news';
        const published = fromTender
          ? result.published_date
            ? { date: result.published_date, method: { ted: 'EU TED notice' }[result.provider] || 'UK Contracts Finder notice' }
            : null
          : fromFeed
            ? result.published_date
              ? { date: result.published_date, method: `News feed (${result.publisher || 'Google News'})` }
              : null
            : await findPublishedDate(result.url, result.published_date);
        // Region-targeted searches: must be in that region (or, for regional news
        // editions, at least not clearly somewhere else).
        if (requiredRegions) {
          const textRegion = classifyGeography({ text: `${result.title || ''} ${result.content || ''}` }).region;
          const okRegion = requiredRegions.includes(textRegion) || (search.allowUnknownRegion && textRegion === 'Unknown');
          if (!okRegion) {
            console.log(`   ⏭️  Skipped: ${companyName} (${textRegion}, not ${requiredRegions.join(' / ')})`);
            return;
          }
        }
        // Only recent needs: skip sources older than the window or without a date,
        // before spending a search credit on the company profile.
        // Up to the service's archive window: 20-30 day old finds go to the Older
        // leads tab; hiring leads (Extended Team, IT Staffing) stay longer.
        if (!published || !isRecent(published.date, archiveFor(lob, HIRING_LOBS.has(lob) || netsuiteHire))) {
          console.log(`   ⏭️  Skipped: ${companyName} (${published ? `posted ${published.date.slice(0, 10)}` : 'no posting date'}, older than ${archiveFor(lob, HIRING_LOBS.has(lob) || netsuiteHire)} days or unknown)`);
          return;
        }
        // Only genuine open requirements: vendor not yet chosen. Unclear ones
        // are kept but flagged for review instead of being qualified.
        // Official open calls for tender need no reading for intent.
        const vendorCheck = fromTender
          ? { decision: 'include', status: 'open', reason: 'Official open call for tender', method: 'tender feed' }
          : isRequirementItem
            ? await classifyVendorIntent({ title: result.title, text: result.content, url: result.url })
            : null;
        if (vendorCheck?.decision === 'exclude') {
          console.log(`   ⏭️  Skipped: ${companyName} (${vendorCheck.reason})`);
          return;
        }
        const needsReview = vendorCheck?.decision === 'review';
        // RFPs and tenders: the submission deadline, read from the RFP page (lib/rfpDeadline.js).
        const isRfp =
          !fromTender &&
          isRequirementItem &&
          (vendorCheck?.status === 'open' || /\b(rfps?|rfqs?|rfis?|tenders?|request for (proposals?|quotations?|information|qualifications)|solicitations?|bids?)\b/i.test(`${result.title || ''} ${search.intent || ''}`));
        // Federal RFPs are not pursued (user, 2026-12-19), whichever search finds them.
        if ((isRfp || fromTender) && isFederalRfp({ name: companyName, url: result.url })) {
          console.log(`   ⏭️  Skipped: ${companyName} (federal RFP)`);
          return;
        }
        const rfpDeadline = isRfp
          ? await findRfpDeadline({ url: result.url, title: result.title, text: result.content, postedAt: published ? published.date : null }).catch(() => null)
          : null;
        // A closed RFP isn't an opportunity (user, 2026-12-17): skip it when its deadline has passed.
        const due = rfpDeadline?.deadline || rfpDeadline?.detectedDeadline;
        if (due && new Date(`${due}T23:59:59`).getTime() < Date.now()) {
          console.log(`   ⏭️  Skipped: ${companyName} (RFP deadline passed: ${due})`);
          return;
        }
        // Only RFPs that are free to apply for (user, 2026-12-19).
        const rfpFee =
          isRfp || fromTender
            ? await findRfpFee({ url: result.url, title: result.title, text: `${result.content || ''} ${result.requirement?.summary || ''}` }).catch(() => null)
            : null;
        if (rfpFee) {
          console.log(`   ⏭️  Skipped: ${companyName} (the RFP asks for a fee to apply${rfpFee.fee ? `: ${rfpFee.fee}` : ''}: "${rfpFee.quote}")`);
          return;
        }
        const score = needsReview
          ? scoreLead(industry, 50, 64)
          : vendorCheck?.status === 'open'
            ? scoreLead(industry, 80, 92)
            : scoreLead(industry, 60, 85);
        // Tender buyers are public bodies: no paid company-profile lookup.
        const [profile, requirement] = fromTender
          ? [null, result.requirement]
          : await Promise.all([
              findCompanyProfile(companyName, { industry, sourceUrl: result.url, text: `${result.title || ''} ${result.content || ''}` }).catch(() => null),
              fromFeed ? feedRequirement(result) : findRequirementDetails(result.url, { companyName, title: result.title, text: result.content }).catch(() => undefined),
            ]);
        // Remembered once looked up: the same ads come back for a month, and each
        // look-up costs a search credit. A saved lead is known by its company name.
        if (outsideTeam) {
          const outcome = profile ? 'company looked up' : 'company profile not found';
          await prisma.signalCheck
            .upsert({ where: { key: OUTSIDE_TEAM + key }, create: { key: OUTSIDE_TEAM + key, source: 'outside-team', outcome }, update: { source: 'outside-team', outcome, checkedAt: new Date() } })
            .catch(() => null);
        }
        // A US government buyer is judged on its RFP, not its headcount (user, 2026-12-28:
        // state agencies such as the Ohio Department of Health were skipped for 52,000 employees).
        const usPublicBuyer = isUsPublicBody({ name: companyName, tender: fromTender, title: result.title || '', publisher: result.publisher || null, location: texasLocation, region: nameRegion, url: result.url, linkedinIndustry: profile?.linkedinIndustry, website: profile?.website });
        const tooLargeByProfile = largeEnterpriseReason(companyName, usPublicBuyer ? null : profile?.employees);
        if (tooLargeByProfile) {
          console.log(`   ⏭️  Skipped: ${companyName} (${tooLargeByProfile})`);
          return;
        }
        // A direct contract hire is no IT Staffing opportunity (below): skipped as
        // soon as the job page is read, before the industry lookup and AI checks.
        if (lob === 'Staffing' && (isJobBoard(domain) || requirement?.kind === 'job') && !netsuiteHire) {
          const posting = staffingJobPosting(result, requirement);
          if (classifyHiring({ title: posting.title, text: posting.text, contract: true }).type === 'direct_contract') {
            console.log(`   ⏭️  Skipped: ${companyName} (direct contract hire: they employ the contractor themselves, no staffing vendor)`);
            return;
          }
        }
        const bodyRegion = fromTender ? result.region || 'Europe' : leadGeography({ requirement, profile, text: `${result.title || ''} ${result.content || ''}` }).region;
        const publicByProfile = publicSectorReason({ name: companyName, industry, linkedinIndustry: profile?.linkedinIndustry, website: profile?.website, location: texasLocation, title: result.title || '', tender: fromTender, lob, region: bodyRegion, url: result.url });
        publicBody = publicBody || publicByProfile;
        if (publicByProfile && (bodyRegion !== 'Unknown' || nonProfitReason(publicByProfile))) {
          console.log(`   ⏭️  Skipped: ${companyName} (${publicByProfile}: public sector outside the USA)`);
          return;
        }
        // An IT services / consulting / staffing firm hiring is staffing its own
        // client work: a competitor, not a buyer (Trace3, Ensono, CreateFuture).
        if ((search.lob === 'Staffing' || isJobBoard(domain)) && isServicesFirm(profile?.linkedinIndustry)) {
          console.log(`   ⏭️  Skipped: ${companyName} (IT services / staffing firm: a competitor, not a buyer)`);
          // A NetSuite job: kept in the NetSuite exclusion log (2026-12-07).
          // NetSuite jobs: remembered, so later scans skip the company without looking it up (2026-12-07).
          if (netsuiteHire) await rememberNetSuiteProvider(prisma, companyName, `LinkedIn lists it as "${profile.linkedinIndustry}"`);
          return;
        }
        // The same, read on the job page itself, plus government-contract work
        // (Myers-Holum, Netlight, RIVA Solutions, 2026-12-05).
        const providerJob = isJobBoard(domain)
          ? providerJobReason({ companyName, title: result.title || '', summary: [requirement?.headline, requirement?.summary].filter(Boolean).join('. '), text: result.content || '' })
          : null;
        if (providerJob) {
          console.log(`   ⏭️  Skipped: ${companyName} (${providerJob})`);
          if (netsuiteHire) await rememberNetSuiteProvider(prisma, companyName, `the job posting: ${providerJob}`);
          return;
        }
        // IT and software companies are not leads (2026-12-03).
        const companyInfo = await withAiIndustry(companyName, profile, result.title || '');
        // The AI's answer can name a public body ("Other industry: government").
        const publicByAi = publicSectorReason({ name: companyName, aiIndustry: companyInfo?.aiIndustry, location: texasLocation, title: result.title || '', tender: fromTender, lob, region: bodyRegion, url: result.url });
        publicBody = publicBody || publicByAi;
        if (publicByAi && (bodyRegion !== 'Unknown' || nonProfitReason(publicByAi))) {
          console.log(`   ⏭️  Skipped: ${companyName} (${publicByAi}: public sector outside the USA)`);
          return;
        }
        // A job ad's own introduction of the company counts (CHAOS Industries: "empowering warfighters").
        const defenseCompany = companyDefenseReason(companyName, companyInfo, result.title || '', result.publisher || null, isJobBoard(domain) ? [requirement?.headline, requirement?.summary].filter(Boolean).join('. ') : null);
        if (defenseCompany) {
          console.log(`   ⏭️  Skipped: ${companyName} (${defenseCompany})`);
          return;
        }
        const techCompany = techCompanyReason({
          industry,
          signals: { company: companyInfo, requirement, sourceTitle: result.title || '', tavilyUrl: result.url, searchContext: `${result.title || ''} ${result.content || ''}` },
        });
        if (techCompany) {
          console.log(`   ⏭️  Skipped: ${companyName} (${techCompany})`);
          return;
        }
        // IT Staffing / Extended Team: the job must be an IT role (a NetSuite
        // hiring signal is any NetSuite job, e.g. a NetSuite Financial Analyst).
        if ((search.lob === 'Staffing' || isJobBoard(domain)) && !netsuiteHire) {
          const jobText = [requirement?.summary, ...((requirement?.sections || []).flatMap((s) => s.bullets || [])), result.content].filter(Boolean).join(' ');
          // Judged on the job title alone: "Salesforce Developer - BHG Financial" isn't a
          // finance job, nor "Job Application for ... at Dataiku" a talent-pool posting (2026-12-09).
          const jobTitle = cleanJobTitle(result.title || '', companyName);
          // Cybersecurity analysts and IAM people are IT Staffing roles only (user, 2026-12-11).
          const securityStaffing = lob === 'Staffing' && securityStaffingRole(jobTitle);
          if (!securityStaffing && !outsideTeam && (!isItRole(jobTitle, jobText) || hardwareRole(jobTitle, jobText))) {
            console.log(`   ⏭️  Skipped: ${companyName} (not an IT role)`);
            return;
          }
          const clearance = clearanceRequirement(`${result.title || ''} ${jobText}`);
          if (clearance) {
            console.log(`   ⏭️  Skipped: ${companyName} (needs a security clearance: "${clearance.slice(0, 120)}")`);
            return;
          }
          // A role asking for CAD / CAM experience is one Amzur can't staff (2026-12-07).
          if (cadCamJob(`${result.title || ''} ${jobText}`)) {
            console.log(`   ⏭️  Skipped: ${companyName} (role asks for CAD / CAM experience: not an Amzur skill)`);
            return;
          }
          // A Salesforce role (Salesforce Developer / Admin ...): Amzur doesn't
          // do Salesforce. Other IT roles that integrate with it are kept (user, 2026-12-07).
          // Salesforce roles are IT Staffing leads, though (user, 2026-12-09:
          // companies hiring Salesforce / ServiceNow developers).
          if (salesforceRole(result.title || '') && lob !== 'Staffing') {
            console.log(`   ⏭️  Skipped: ${companyName} (Salesforce role: not an Amzur service)`);
            return;
          }
          // An SAP role (SAP Basis, ABAP, S/4HANA ...): Amzur doesn't do SAP (user, 2026-12-07).
          if (sapRole(result.title || '')) {
            console.log(`   ⏭️  Skipped: ${companyName} (SAP role: not an Amzur service)`);
            return;
          }
          // VB6 / Oracle Forms search: the posting itself must name the technology;
          // the intent says which, so the lead page pitches the matching service.
          if (search.requireLegacyTech) {
            const tech = legacyTechOf(`${result.title || ''} ${jobText}`);
            if (!tech) {
              console.log(`   ⏭️  Skipped: ${companyName} (the posting doesn't name VB6 or Oracle Forms)`);
              return;
            }
            intentSignal = `${intentSignal} · runs ${tech}`;
          }
        }
        // NetSuite hiring signal: role, service, existing user or adopting, skills,
        // NetSuite roles open. After the job page is read and every check passed
        // (the AI is only asked about jobs that will be saved).
        const netsuiteHiring = netsuiteHire
          ? await analyseNetSuiteJob({
              company: companyName,
              title: result.title || '',
              text: [requirement?.headline, requirement?.summary, ...((requirement?.sections || []).flatMap((s) => [s.title, ...(s.bullets || [])])), result.content].filter(Boolean).join('\n'),
              openRoles: itOpen,
            }).catch(() => null)
          : null;
        // Searches whose service depends on the region (Forward Deployed
        // Engineers: IT Staffing in the USA, Extended Team in Europe), decided
        // before the ICP check, which differs by service.
        if (search.regionLobs && !netsuiteHire) {
          const region = leadGeography({ requirement, profile, text: `${result.title || ''} ${result.content || ''}` }).region;
          const regional = search.regionLobs[region];
          if (regional && regional !== lob) {
            lob = regional;
            if (isJobBoard(domain)) intentSignal = hiringIntent({ title: result.title || '', company: companyName, lob, itRoles: itOpen?.itRoles ?? null, roles: itOpen?.roles || [], sameRole: itOpen?.sameRole || null });
            console.log(`   ↪️  ${companyName}: ${region}, filed as ${lob}`);
          }
        }
        // Large software / SaaS companies are no Extended Team opportunity (user,
        // 2026-12-13): they have large in-house engineering teams. Under 1,000
        // employees they count again (2026-12-16, lib/techCompany.js).
        const softwareTeam = (lob === 'Extended' || lob === 'Offshore') && !netsuiteHire ? extendedSoftwareReason({ signals: { company: companyInfo } }) : null;
        if (softwareTeam) {
          console.log(`   ⏭️  Skipped: ${companyName} (${softwareTeam}: not an Extended Team opportunity)`);
          return;
        }
        // Extended Team from a job board needs a sign the company uses outside
        // help, not just direct hires (user, 2026-12-13).
        if ((lob === 'Extended' || lob === 'Offshore') && !netsuiteHire && isJobBoard(domain) && !outsideTeam && !teamOutsideHelp(itOpen)) {
          console.log(`   ⏭️  Skipped: ${companyName} (direct hires only: no contract roles or staffing-vendor wording on its board)`);
          return;
        }
        // IT Staffing is technical roles on contract only (2026-12-10: "no more
        // full time jobs"): any other posting is no IT Staffing lead, however
        // it was filed (US Forward Deployed Engineers are filed as IT Staffing).
        // How the company is filling the role (lib/hiringType.js, user, 2026-12-11):
        // a contract job isn't by itself an IT Staffing opportunity. Direct
        // contract hires (the company employs the contractor itself) are skipped
        // before they're saved, so they cost no Apollo lookup or AI check (user,
        // 2026-12-13: "Why we are fetching direct contracts. its waste of
        // credits"; until then they were kept, labelled, with a low score).
        let hiringType = null;
        if (lob === 'Staffing' && (isJobBoard(domain) || requirement?.kind === 'job') && !netsuiteHire) {
          const posting = staffingJobPosting(result, requirement);
          if (!staffingPosting(posting)) {
            console.log(`   ⏭️  Skipped: ${companyName} (not a contract IT role: IT Staffing is contract roles only)`);
            return;
          }
          hiringType = { ...classifyHiring({ title: posting.title, text: posting.text, contract: true, source: requirement?.from || '' }), staffingSignals: staffingSignals(posting.text), checkedAt: new Date().toISOString() };
          console.log(`   🏷️  Hiring type: ${hiringType.label} (${hiringType.confidence})`);
          if (hiringType.type === 'direct_contract') {
            console.log(`   ⏭️  Skipped: ${companyName} (direct contract hire: they employ the contractor themselves, no staffing vendor)`);
            return;
          }
        }
        // An IT Staffing company with a team's worth of IT roles and outside help is
        // also an Extended Team prospect (user, 2026-12-13): flagged, still IT Staffing.
        const extendedTeam = lob === 'Staffing' && hiringType && itOpen ? extendedProspect(itOpen, extendedSoftwareReason({ signals: { company: companyInfo } })) : null;
        if (extendedTeam) console.log(`   ➕ Also an Extended Team prospect: ${extendedTeam.reason}`);
        // Ideal customer profile for the lead's service (lib/icp.js), established business.
        const icp = checkIcp({
          companyName,
          industry,
          lob,
          revenue: profile?.revenue ?? null,
          employees: profile?.employees ?? null,
          signals: {
            company: profile,
            sourceTitle: result.title,
            searchContext: result.content,
            geography: leadGeography({ requirement, profile, text: `${result.title || ''} ${result.content || ''}` }).region,
          },
        });
        if (icp.status === 'outside') {
          console.log(`   ⏭️  Skipped: ${companyName} (outside ICP: ${icp.summary})`);
          return;
        }
        const website = fromTender ? null : profile?.website || companyWebsite;
        const geo = fromTender
          ? { region: result.region || 'Europe', location: result.location || result.country }
          : leadGeography({ requirement, profile, text: `${result.title || ''} ${result.content || ''}` });
        if (requiredRegions && geo.region === 'Unknown') geo.region = requiredRegions[0];
        // Saved with its state, so the dashboard's public-sector check sees a Texas body.
        if (texasLocation && !geo.location) geo.location = 'Texas';
        // A public body is a buyer only in the USA (decided here once the region is known).
        if (publicBody) {
          if (!inUsa({ region: geo.region, location: geo.location || '', name: companyName, title: result.title || '', website, url: result.url })) {
            console.log(`   ⏭️  Skipped: ${companyName} (${publicBody}: public sector, not placed in the USA)`);
            return;
          }
          if (geo.region === 'Unknown') geo.region = 'USA';
        }
        // Regional searches: the job location / HQ must confirm the region.
        if (requiredRegions && !requiredRegions.includes(geo.region)) {
          console.log(`   ⏭️  Skipped: ${companyName} (${geo.location || geo.region}, not ${requiredRegions.join(' / ')})`);
          return;
        }
        // News items: only when the location is known and in a target region (an
        // unknown location was mostly a foreign government tender).
        if (search.kind === 'news' && geo.region === 'Unknown') {
          console.log(`   ⏭️  Skipped: ${companyName} (news item with no location in a target region)`);
          return;
        }
        // Only target regions (USA, UAE, Europe, Africa); unknown locations are kept.
        if (isOutsideRegion(geo.region)) {
          console.log(`   ⏭️  Skipped: ${companyName} (outside target regions: ${geo.location || 'location in text'})`);
          return;
        }
        // Some regions only want some work (Africa: ERP / NetSuite only).
        const allowed = regionAllows(geo.region, { lob, text: `${sourceText} ${requirement?.headline || ''} ${requirement?.summary || ''}` });
        if (!allowed.ok) {
          console.log(`   ⏭️  Skipped: ${companyName} (${allowed.reason})`);
          return;
        }
        // Work Amzur doesn't take on (website-only builds, fractional / interim executives).
        // A Salesforce job filed as IT Staffing is wanted (2026-12-09), not Salesforce project work.
        const staffingSalesforceJob = lob === 'Staffing' && (isJobBoard(domain) || requirement?.kind === 'job');
        const outOfScopeFound = outOfScopeNeed(`${result.title || ''}. ${requirement?.headline || ''}`);
        // So is a cybersecurity analyst / IAM job filed as IT Staffing (user, 2026-12-11); cybersecurity projects stay out.
        const staffingAllowed =
          staffingSalesforceJob && (/^Salesforce/.test(outOfScopeFound || '') || (/^cybersecurity/.test(outOfScopeFound || '') && securityStaffingRole(requirement?.headline || result.title || '')));
        // ERP systems other than NetSuite (user, 2026-12-14). Not for job postings:
        // contract Dynamics / Workday / Oracle people are IT Staffing leads.
        const otherErp = isJobBoard(domain) || requirement?.kind === 'job' ? null : otherErpNeed(`${result.title || ''}. ${requirement?.headline || ''}`);
        const outOfScope = staffingAllowed ? null : outOfScopeFound || (otherErp && otherErpReason(otherErp));
        if (outOfScope) {
          console.log(`   ⏭️  Skipped: ${companyName} (${outOfScope})`);
          return;
        }
        // NetSuite leads: companies that sell NetSuite / IT services are not saved
        // (services page, company description, job written for a client), and are
        // remembered so later scans skip them (2026-12-07).
        if (lob === 'ERP') {
          const provider = netsuiteRelationship({
            companyName,
            lob,
            intentSignal,
            signals: { tavilyUrl: result.url, sourceTitle: result.title || null, searchContext: result.content?.substring(0, 500), company: profile, requirement: requirement || null, ...(netsuiteHiring ? { netsuiteHiring } : {}), ...(fromTender ? { tender: {} } : {}), ...(rfpDeadline ? { rfp: {} } : {}) },
          });
          if (provider && provider.relationship === 'provider') {
            console.log(`   ⏭️  Skipped: ${companyName} (sells NetSuite / IT services: ${provider.reason})`);
            await rememberNetSuiteProvider(prisma, companyName, provider.reason);
            return;
          }
        }
        await prisma.lead.create({
          data: {
            companyName,
            industry,
            website,
            employees: profile?.employees ?? null,
            revenue: profile?.revenue ?? null,
            hq: profile?.headquarters || geo.location || null,
            lob,
            intentSignal,
            recommendedService: LOB_SERVICES[lob] || search.service,
            leadScore: score,
            source: `${query} (${{ news: 'Google News', 'contracts-finder': 'Contracts Finder', ted: 'TED' }[result.provider] || result.provider || 'web search'})`,
            outreachEmail: website ? `contact@${website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')}` : null,
            signals: {
              techStack: [],
              whyThisLead: [
                intentSignal,
                ...(vendorCheck ? [needsReview ? `Review required: ${vendorCheck.reason}` : vendorCheck.reason] : []),
                ...(extendedTeam ? [`Also an Extended Team prospect: ${extendedTeam.reason}`] : []),
                ...(outsideTeam ? [`Their job ad says: “${outsideTeam.quote}”`] : []),
                `Found via ${lob} search`,
                `Source: ${domain}`,
              ],
              // 'open': inviting vendors / no vendor chosen. 'review': unclear.
              vendorStatus: vendorCheck ? (needsReview ? 'review' : 'open') : null,
              vendorCheck: vendorCheck
                ? { status: vendorCheck.status, reason: vendorCheck.reason, method: vendorCheck.method, checkedAt: new Date().toISOString() }
                : null,
              searchContext: result.content?.substring(0, 500),
              dataSource:
                { news: 'Google News', tavily: 'Tavily', serper: 'Serper (Google)', exa: 'Exa', 'amzur-job-search': 'Amzur-job-search API', you: 'You.com', 'contracts-finder': 'UK Contracts Finder', ted: 'EU TED' }[
                  result.provider
                ] || 'Web search',
              // Official tenders: the deadline feeds the lead page's RFP panel.
              ...(fromTender ? { rfp: { deadline: result.deadline ? String(result.deadline).slice(0, 10) : null }, tender: { feed: result.provider, value: result.value, country: result.country } } : {}),
              ...(rfpDeadline ? { rfp: { ...rfpDeadline, deadlineCheckedAt: new Date().toISOString() } } : {}),
              tavilyUrl: result.url,
              ...(itOpen ? { openItRoles: { ...itOpen, checkedAt: new Date().toISOString() } } : {}),
              ...(netsuiteHiring ? { netsuiteHiring } : {}),
              ...(hiringType ? { hiringType } : {}),
              ...(outsideTeam ? { outsideTeam: { ...outsideTeam, checkedAt: new Date().toISOString() } } : {}),
              ...(extendedTeam ? { extendedProspect: { ...extendedTeam, checkedAt: new Date().toISOString() } } : {}),
              postedAt: published ? published.date : null,
              postedAtSource: published ? published.method : null,
              postedAtChecked: true,
              company: profile,
              companyChecked: true,
              sourceTitle: result.title || null,
              requirement: requirement || null,
              requirementChecked: requirement !== undefined,
              geography: geo.region,
              location: geo.location,
              // Just found on the job board, so the posting is open now.
              ...(jobApiUrl(result.url) ? { jobOpen: true, jobCheckedAt: new Date().toISOString() } : {}),
            },
          },
        });

        newLeadsFound++;
        console.log(`      ✅ Saved ${companyName}${needsReview ? ' [review required]' : ''} (Score: ${score}, posted ${published ? published.date.slice(0, 10) : 'unknown'})`);
      } catch (error) {
        console.error(`      ❌ Error saving lead:`, error.message);
      }
      })());
    }
  }

  await Promise.all(pendingSaves);

  // Funded companies hiring IT roles: full (daily) scans, or when asked for.
  const runFunded = only ? only.includes('funded') : mode === 'full';
  if (runFunded) {
    const funded = await discoverFundedLeads(seenCompanies).catch((error) => {
      console.error('Funded-company search failed:', error.message);
      return null;
    });
    if (funded) {
      newLeadsFound += funded.saved;
      totalCompaniesScanned += funded.companies;
      sourcesBreakdown['Funding news + careers pages'] = funded.companies;
    }
  }

  // Trigger events (new leaders, acquisitions): full (daily) scans, or when asked for.
  const runTriggers = only ? only.includes('triggers') : mode === 'full';
  if (runTriggers) {
    const triggers = await discoverTriggerLeads(seenCompanies).catch((error) => {
      console.error('Trigger-event search failed:', error.message);
      return null;
    });
    if (triggers) {
      newLeadsFound += triggers.saved;
      totalCompaniesScanned += triggers.candidates;
      sourcesBreakdown['Trigger events (new leaders, acquisitions)'] = triggers.candidates;
      // What happened to them, readable in the scan history (/api/scan/history).
      sourcesBreakdown.__triggers = {
        newsCompanies: triggers.candidates,
        saved: triggers.saved,
        skipped: Object.entries(triggers.skips)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 12)
          .map(([reason, count]) => `${count}× ${reason}`),
        errors: triggers.errors,
      };
    }
  }

  // The hourly job search ends here when it saved nothing, which is nearly always:
  // it leaves no scan record, so the scan history and "Updated" stay about the
  // scans. When it did save something, the new leads get the same checks and alert.
  if (mode === 'jobs' && !newLeadsFound) {
    await prisma.scanRun.delete({ where: { id: scanRun.id } });
    console.log(`🧭 Hourly job search: ${totalCompaniesScanned} new matching postings, nothing to save`);
    return { mode, newLeadsFound: 0, companiesScanned: totalCompaniesScanned, alert: null, searchUnavailable: null, webSearchUnavailable: null };
  }

  const jobStatus =
    mode !== 'full'
      ? { checked: 0, closed: 0 }
      : await recheckJobPostings(25).catch((error) => {
          console.error('Re-checking job postings failed:', error.message);
          return { checked: 0, closed: 0 };
        });

  // Deleted LinkedIn posts (free; every scan, including the LinkedIn refresh).
  const linkedInStatus = await recheckLinkedInPosts(40).catch((error) => {
    console.error('Re-checking LinkedIn posts failed:', error.message);
    return { checked: 0, deleted: 0 };
  });

  // Let older leads catch up on company profiles and posted dates (paid; full scans only).
  const enrichedExisting =
    mode !== 'full'
      ? 0
      : await enrichExistingLeads(15).catch((error) => {
          console.error('Enriching older leads failed:', error.message);
          return 0;
        });

  // Apollo company lookups (lib/autoEnrichCompanies.js): size, revenue,
  // industry and team sizes for leads the dashboard shows, up to 100 credits a
  // week (user, 2026-12-07). Before the eligibility check and the alert, so both
  // see the company's size. A failure never fails the scan.
  const enriched = await enrichNewLeads(prisma, { until: scanRun.startedAt.getTime() + 200000, log: () => {} }).catch((error) => {
    console.error('Apollo company lookups failed:', error.message);
    return { looked: 0, found: 0, creditsLeft: 0 };
  });
  console.log(`🏢 Apollo: ${enriched.found} companies found of ${enriched.looked} looked up, ${enriched.creditsLeft} credits left this week${enriched.skipped ? ` (${enriched.skipped})` : ''}`);

  // Tech stack from each company's website and own job ads, for the lead page's
  // Tech stack (lib/techStackLookups.js, free, 2026-12-16). A failure never fails the scan.
  const stacks = await readTechStacks(prisma, { limit: 10, until: scanRun.startedAt.getTime() + 210000, log: () => {} }).catch((error) => {
    console.error('Tech stack lookups failed:', error.message);
    return { looked: 0, boards: 0, websites: 0, legacy: 0 };
  });
  console.log(`🧰 Tech stacks: ${stacks.looked} companies, ${stacks.websites} websites read, ${stacks.boards} job boards found, ${stacks.legacy} with legacy systems`);

  // Google News leads: the publisher's own article for "View original" (lib/newsArticle.js),
  // one free Brave search per lead, once. A failure never fails the scan.
  const articles = await resolveNewsLinks(prisma, { limit: 10, until: scanRun.startedAt.getTime() + 215000, log: () => {} }).catch((error) => {
    console.error('Article lookups failed:', error.message);
    return { checked: 0, found: 0 };
  });
  if (articles.checked) console.log(`📰 Articles: ${articles.found} found of ${articles.checked} Google News leads`);

  // Eligibility agent (lib/eligibilityAgent.js): reads each lead the team can
  // see that has no verdict yet and decides whether Amzur can apply / reach out.
  // Only in the time left (the scheduled call gives up at 330 s; full scans take
  // 200-290 s): leads left over are checked by the next scan.
  const eligibility = await validatePendingLeads(prisma, { limit: 20, until: scanRun.startedAt.getTime() + 260000, log: () => {} }).catch((error) => {
    console.error('Eligibility checks failed:', error.message);
    return { checked: 0, failed: 0, due: 0 };
  });
  console.log(`🧭 Eligibility: ${eligibility.checked} checked, ${eligibility.due - eligibility.checked} left for the next scan`);

  // NetSuite leads are for companies that use NetSuite themselves (2026-12-07):
  // a provider only recognised after saving (e.g. by the eligibility check
  // above) is moved to Not relevant and remembered, so it isn't fetched again. Free.
  const netsuiteProviders = await removeNetSuiteProviders(prisma).catch((error) => {
    console.error('NetSuite provider check failed:', error.message);
    return { removed: [] };
  });
  if (netsuiteProviders.removed.length) console.log(`🚫 NetSuite providers moved to Not relevant: ${netsuiteProviders.removed.map((p) => p.name).join(', ')}`);

  // Website visits older than 30 days (lib/visitRetention.js). A failure never fails the scan.
  if (mode === 'full' && !only) {
    const oldVisits = await deleteOldVisits(prisma).catch((error) => {
      console.error('Deleting old website visits failed:', error.message);
      return 0;
    });
    if (oldVisits) console.log(`🧹 ${oldVisits} website visits older than 30 days deleted`);
  }

  // Email this scan's new leads to the marketing inboxes (lib/alerts.js): only
  // leads found by this scan, never earlier ones (decided 2026-12-03). A failed
  // email never fails the scan; the result is kept with the scan run.
  const alert = await sendScanAlert({ prisma, since: scanRun.startedAt, scanAt: scanRun.startedAt }).catch((error) => {
    console.error('Lead alert email failed:', error.message);
    return { sent: false, error: error.message };
  });
  console.log(`📧 Lead alert: ${alert.sent ? `sent (${alert.count} leads, ${alert.hot} hot)` : alert.reason || alert.error}`);

  await prisma.scanRun.update({
    where: { id: scanRun.id },
    data: {
      completedAt: new Date(),
      companiesScanned: totalCompaniesScanned,
      newLeadsFound,
      // The scan's mode is recorded so the daily limits can tell scans apart.
      sources: { ...sourcesBreakdown, __mode: mode, ...(startedBy ? { __startedBy: startedBy } : {}), __alert: alert },
    },
  });

  const summary = {
    scanRunId: scanRun.id,
    alert,
    companiesScanned: totalCompaniesScanned,
    newLeadsFound,
    enrichedExisting,
    eligibilityChecked: eligibility.checked,
    jobsRechecked: jobStatus.checked,
    jobsClosed: jobStatus.closed,
    linkedInRechecked: linkedInStatus.checked,
    linkedInDeleted: linkedInStatus.deleted,
    // Every search failed: the search provider is unavailable (e.g. usage limit).
    searchUnavailable: Object.values(sourcesBreakdown).every((count) => count === 0) && lastSearchError ? lastSearchError : null,
    // Paid web search failed but free sources still ran: report it without
    // treating the whole scan as failed.
    webSearchUnavailable:
      lastSearchError &&
      activeSearches.filter((s) => s.kind !== 'news' && s.kind !== 'tender').every((s) => !sourcesBreakdown[s.query])
        ? lastSearchError
        : null,
    sources: sourcesBreakdown,
    mode,
    duration: new Date() - scanRun.startedAt,
  };

  console.log('\n✅ Lead discovery completed!');
  console.log(`📊 Summary: ${newLeadsFound} new leads from ${totalCompaniesScanned} results scanned`);

  return summary;
}

// ---- search catalogue (Searches page: performance report and manager) ----
// A search's id is a hash of its query text, so it stays the same across
// deploys while the query is unchanged (an edited query is a new search).
export const searchId = (query) => createHash('sha1').update(String(query)).digest('hex').slice(0, 10);

const kindOf = (search) => search.kind || (/greenhouse\.io|lever\.co/.test(search.query) ? 'jobs' : 'web');

/**
 * The searches as set on the Searches page: the defaults (SEARCHES) with any
 * paused or edited ones changed, plus the searches added there. Each carries
 * its id, `paused`, and (built-in) its default query. If the settings can't be
 * read, the defaults run unchanged.
 */
export async function effectiveSearches() {
  let settings = [];
  try {
    settings = await prisma.searchSetting.findMany();
  } catch (error) {
    console.error('Search settings unavailable; running the default searches:', error.message);
  }
  const byId = new Map(settings.map((setting) => [setting.id, setting]));
  const builtIn = SEARCHES.map((search) => {
    const id = searchId(search.query);
    const setting = byId.get(id);
    return {
      ...search,
      id,
      builtin: true,
      defaultQuery: search.query,
      query: setting?.query || search.query,
      intent: setting?.intent || search.intent,
      lob: setting?.lob || search.lob,
      paused: !!setting?.paused,
      edited: !!(setting?.query || setting?.intent || setting?.lob),
      updatedBy: setting?.updatedBy || null,
      updatedAt: setting?.updatedAt || null,
    };
  });
  const added = settings
    .filter((setting) => !setting.builtin && setting.query)
    .map((setting) => ({
      id: setting.id,
      builtin: false,
      // Job board and RFP web searches have no kind (web search); added LinkedIn searches run twice a day.
      ...(setting.kind === 'linkedin' || setting.kind === 'news' ? { kind: setting.kind } : {}),
      ...(setting.kind === 'linkedin' ? { depth: 'basic', twiceADay: true } : {}),
      query: setting.query,
      lob: setting.lob || 'auto',
      intent: setting.intent || 'Added search',
      paused: setting.paused,
      edited: false,
      updatedBy: setting.updatedBy,
      updatedAt: setting.updatedAt,
    }));
  return [...builtIn, ...added];
}

/** Every search (paused ones too) with what it costs and when it runs. */
export async function searchCatalog() {
  return (await effectiveSearches()).map((search) => {
    const kind = kindOf(search);
    return {
      id: search.id,
      query: search.query,
      defaultQuery: search.defaultQuery || null,
      kind,
      lob: search.lob,
      intent: search.intent,
      builtin: search.builtin,
      paused: search.paused,
      edited: search.edited,
      updatedBy: search.updatedBy,
      updatedAt: search.updatedAt,
      schedule: kind === 'linkedin' ? (search.twiceADay ? 'Twice a day' : '4 times a day') : 'Daily',
      provider: kind === 'news' ? 'Google News' : search.only === 'exa' ? 'Exa' : search.prefer === 'exa' ? 'Exa, Serper as fallback' : kind === 'linkedin' ? 'Serper (Google)' : 'Tavily, Serper as fallback',
      paid: kind !== 'news',
      filters: ['requireRegion', 'requireIndustry', 'requireContractRole', 'requireJobTitle', 'requireLegacyTech', 'requireOutsideTeam', 'requireOpenItRoles', 'texasPublicBodies'].filter((key) => search[key] !== undefined).map((key) => `${key}: ${JSON.stringify(search[key])}`),
    };
  });
}

export { inferLob, matchLob, classifyIndustry, LOB_SERVICES };

export default { discoverLeads };
