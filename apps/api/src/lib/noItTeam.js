// Does the lead's company have no IT team of its own? (decided 2026-12-04)
// IT Staffing / Extended Team leads at such a company get more than one Amzur
// service (lib/websiteServices.js secondaryServicesOf): with no one in-house to
// run IT or manage contractors, managed services and a managed team fit too.
// Read from what the source says ("our first IT hire", "no in-house IT team",
// "we outsource our IT") or, failing that, a small company: IT and software
// companies are already filtered out (lib/techCompany.js), so a company of 50
// or fewer people rarely has an IT team. CommonJS so scripts and tests can use it.

const SMALL_COMPANY = 50;

const IT = '(it|tech(nical|nology)?|software|engineering|development|dev|devops|systems?)';
// A role or team after the IT word, so "our first software product" doesn't count.
const ROLE = '(hire|person|employee|role|position|team member|resource|admin\\w*|manager|lead|engineers?|developers?|programmers?|specialists?|technicians?|staff|professional|team|department|function)';
const IN_HOUSE = '(in-house |internal |full[- ]time |dedicated )?';
const NO_IT_TEAM = [
  // "our first IT hire", "the first software engineer", "our sole IT administrator"
  new RegExp(`\\bfirst(-ever| ever)? ${IN_HOUSE}${IT} ${ROLE}\\b`, 'i'),
  new RegExp(`\\b(our|their|the|its|your) (only|sole) ${IN_HOUSE}${IT} ${ROLE}\\b`, 'i'),
  new RegExp(`\\b(our|their|its|your) (first|only|sole) ${IN_HOUSE}(developer|engineer|programmer|cto)\\b`, 'i'),
  /\b(founding (engineer|developer|cto)|(it|tech) department of one|one[- ](person|man|woman) (it|tech) (team|department|shop))\b/i,
  // "no in-house IT team", "no internal tech department", "no dedicated IT staff"
  new RegExp(`\\bno (existing |current |in-house |internal |dedicated |full[- ]time )*${IT} (team|department|staff|function|resources?|person|people)\\b`, 'i'),
  new RegExp(`\\b(we|they|company) (don'?t|do not|does not|doesn'?t) (currently )?have (an? |any )?(existing |in-house |internal |dedicated )*${IT} (team|department|staff|function|person|people)\\b`, 'i'),
  // "build our IT team from scratch", "set up our first tech team"
  new RegExp(`\\b(build|set up|establish|create|stand up|start)\\w* (out )?(our|an?|the|their) (first |own )?(in-house |internal )?${IT} (team|department|function) from (scratch|the ground up)\\b`, 'i'),
  new RegExp(`\\b(build|set up|establish|create|stand up|start)\\w* (out )?(our|their) first (in-house |internal )?${IT} (team|department|function)\\b`, 'i'),
  // "we outsource all of our IT", "IT is currently outsourced"
  /\b(outsourc\w+ (all )?(of )?(our|their) (it|tech(nology)?)|(our|their) (it|tech(nology)?) is (currently |fully )?outsourced)\b/i,
  /\bnon[- ]technical (founders?|team|company|business|organi[sz]ation)\b/i,
];

/** Everything the lead says about the company and the need, job description included. */
function fullText(lead) {
  const s = (lead && lead.signals) || {};
  const req = s.requirement || {};
  const company = s.company || {};
  return [
    lead && lead.intentSignal,
    s.sourceTitle,
    req.headline,
    req.summary,
    ...(req.sections || []).flatMap((section) => section.bullets || []),
    s.inbound && s.inbound.message,
    s.linkedinPost && s.linkedinPost.text,
    s.searchContext,
    company.description,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Why the lead's company has no IT team of its own, or null.
 * @param {{ employees?: number|null, signals?: any }} lead
 * @returns {string|null}
 */
function noItTeamReason(lead) {
  if (!lead) return null;
  const text = fullText(lead);
  for (const pattern of NO_IT_TEAM) {
    const match = text.match(pattern);
    if (match) return `No in-house IT team ("${match[0].trim()}")`;
  }
  const s = lead.signals || {};
  const employees = Number(lead.employees ?? (s.company && s.company.employees)) || 0;
  if (employees > 0 && employees <= SMALL_COMPANY) return `Likely no in-house IT team (${employees} employees)`;
  return null;
}

module.exports = { noItTeamReason, SMALL_COMPANY };
