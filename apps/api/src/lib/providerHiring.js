// Job postings from companies that sell IT work instead of buying it, read on
// the full job page (the search snippet rarely says). Flagged 2026-12-05 on
// four leads the dashboard showed:
// - Myers-Holum (a competitor) filling a NetSuite role "with one of our Talent
//   Solutions client", saved as "Myers" because the name was cut at the hyphen;
// - Netlight, "an international digital consulting firm ... 2000 consultants";
// - RIVA Solutions, maintaining a system "for NIST MEP at the U.S. Department
//   of Commerce" (a government contractor: public-sector work);
// (the fourth, CHAOS Industries, is defence: lib/defense.js reads the job text).
// Competitors and IT services firms are never leads; nor is public-sector work.
// CommonJS so scripts and tests can use it.
const { competitorByName } = require('./competitors');
const { jobBoardOf } = require('./jobBoard');

// The employer named in a job title: "MHI Talent Solutions - NetSuite Lead at
// Myers-Holum" -> "Myers-Holum", "Software Engineer (Scheduler), London at
// Isomorphic Labs" -> "Isomorphic Labs". Hyphenated names stay whole.
function employerInTitle(title) {
  const match = String(title || '').match(/\bat\s+([A-Z][\w&.'’-]*(?:\s+[A-Z&][\w&.'’-]*){0,4})\s*(?:$|[|–(,]|\s-\s)/);
  return match ? match[1].replace(/[.,]+$/, '').trim() : null;
}

// A firm placing people with its clients: the role is at the firm's client.
const HIRING_FOR_CLIENT =
  /\b(on behalf of (a partner|our client|one of our clients|a client)|listed on behalf of|(position|role|opportunity|engagement) (resides|sits|is based|will be) with (one of )?our [\w\s]{0,30}clients?|(one of )?our clients?,? (a|an) (leading|growing|global|large|fast)|our client (is|are) (seeking|looking|hiring)|(placed|deployed|assigned) (at|with|to) (one of )?our clients?)\b/i;
// A consultancy counting its consultants: "more than 2000 consultants".
const CONSULTANT_COUNT = /\b(more than |over |\d+\+ )?\d[\d,]*\+? (consultants|technology consultants|engineers and consultants)\b/i;
// IT-seller words after "<Company> is a ...". Stricter than discovery's
// snippet check: "a leading provider of healthcare" is not a seller of IT.
const SELLER_KIND =
  '(consult(ing|ancy|ants?)|it services|technology services|it solutions|systems integrator|staffing|outsourcing|talent solutions|digital (agency|accelerator|transformation (partner|company|firm)))';

// The work is for a government agency: a government contractor, so the buyer
// is public sector (not a lead since 2026-12-01). Read on the job's own
// summary only: job pages quote the U.S. Department of Labor in EEO notices.
const GOVERNMENT_WORK =
  /\b((for|supporting|in support of|serving) (the )?([\w&-]+ ){0,5}(at |within |of )?(the )?(u\.\s?s\.|us|united states|federal) (department|agency|agencies|government)|(federal|government) (clients?|customers?|agency|agencies|contracts?)|public trust (clearance|position|background)|(active |secret |top secret |ts\/sci )?security clearance (is )?required|must (be able to )?(obtain|hold|have) (an? )?(active )?(secret |top secret |ts\/sci |security |public trust )?clearance)\b/i;

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Why a job posting comes from a competitor, an IT services / consulting /
 * staffing firm or a government contractor, or null.
 * @param {{ companyName?: string, title?: string, summary?: string, text?: string }} job
 *   summary: the job's own description of the company and role; text: more of the page.
 */
function providerJobReason({ companyName = '', title = '', summary = '', text = '' } = {}) {
  const employer = employerInTitle(title);
  for (const name of [employer, companyName]) {
    const competitor = name && competitorByName(name);
    if (competitor) return `competitor (${competitor.name})`;
  }
  const pageText = `${summary} ${text}`;
  if (HIRING_FOR_CLIENT.test(pageText)) return 'staffing / consulting firm hiring for its client (a competitor)';
  for (const name of [companyName, employer].filter(Boolean)) {
    const selfDescription = new RegExp(`${escape(name)}[^.]{0,60}?(\\bis\\b|,)\\s+(a|an|the|one of the)\\b[^.]{0,80}?\\b${SELLER_KIND}`, 'i');
    const found = pageText.match(selfDescription);
    if (found) return `IT services / consulting firm ("${found[0].slice(-60)}"): a competitor`;
  }
  if (CONSULTANT_COUNT.test(pageText)) return `consulting firm ("${pageText.match(CONSULTANT_COUNT)[0]}"): a competitor`;
  const government = String(summary).match(GOVERNMENT_WORK);
  if (government) return `government contractor ("${government[0]}"): public-sector work`;
  return null;
}

/** The same check for a saved lead; only job postings are checked. */
function leadProviderJobReason(lead) {
  const s = (lead && lead.signals) || {};
  if (s.leadType === 'inbound_form' || s.leadType === 'linkedin_post' || s.addedManually) return null;
  const req = s.requirement || {};
  if (!jobBoardOf(s.tavilyUrl) && req.kind !== 'job') return null;
  return providerJobReason({
    companyName: lead.companyName || '',
    title: s.sourceTitle || '',
    summary: [req.headline, req.summary].filter(Boolean).join('. '),
    text: s.searchContext || '',
  });
}

module.exports = { providerJobReason, leadProviderJobReason, employerInTitle };
