// The "Extended Team – Final ICP Scoring Model" (user, 2026-12-15), for Extended
// Team and Offshore Extended Team leads; IT Staffing has lib/staffingScore.js and
// every other service keeps lib/leadScore.js.
//
//   Engineering capacity / team expansion   25  expansion / scale-up 10, more capacity 5, several or ongoing projects 5, long-term need 5
//   Outsourcing / external team intent      25  outsourcing or external partner 10, dedicated team 5, offshore / nearshore / remote team 5, existing vendor 5
//   Technical capability & project match    20  Amzur technologies 10, app development / modernisation / platform build 5, multi-skill 5
//   Company profile & geography             15  USA 5, company size 5, own technology / product development 5
//   Project / opportunity recency           15  0-7 days 15 (user, 2026-12-15: the image said 10), 8-14 days 7, 15-30 days 3
//
// 80-100 High Priority, 60-79 Qualified, 40-59 Potential, 0-39 Low Priority (lib/staffingScore.js classify).
// Exclusions from the model: no sign of outsourcing interest, only a one-off small
// or short task, no technical work, or a permanent direct hire hold the lead at 39
// (Low Priority); "no agencies" scores 0.
// Agreed with the user (2026-12-15): size is our Extended Team band (50-1,000
// employees); software / SaaS companies stay excluded, so "own technology / product
// development" means a non-software company with its own engineering or product
// team; Europe stays, only the USA earns the location points; marketing can tick
// "Outsourcing confirmed", which earns the 10 points for outsourcing intent.
// Evidence only: anything unverified scores 0. CommonJS so scripts and tests can use it.
const { leadPosting, isItRole } = require('./staffing');
const { classify } = require('./staffingScore');
const { teamOutsideHelp } = require('./hiringSignals');
const { normalizeRegion } = require('./geography');

const LOW_CAP = 39;

const EXPANSION =
  /\b((scale|scaling|expand|expanding|grow|growing|build|building) (out )?(our |the |its |their )?([\w-]+ ){0,2}(engineering|development|dev|tech|technology|software|product|data) (team|teams|organi[sz]ation|capacity|function)|engineering (scale[- ]?up|growth|expansion)|scale[- ]?up (of )?(our |the )?(engineering|development|dev) (team|capacity)|team expansion)\b/i;
const CAPACITY =
  /\b((additional|extra|more) (development|engineering|dev|technical|tech) (capacity|resources|support|bandwidth|help)|(additional|extra|more) (developers|engineers|programmers|hands)|(development|engineering|dev) (capacity|bandwidth)|augment (our|the) (team|engineering|development))\b/i;
const PROJECTS =
  /\b((multiple|several|many|various|concurrent|parallel) (\w+ ){0,2}(projects|initiatives|products|applications|workstreams)|ongoing (projects|initiatives|programs?)|(project|product) (pipeline|portfolio|roadmap)|roadmap of)\b/i;
const LONG_TERM =
  /\b(long[- ]term|ongoing (development|support|maintenance|engagement|work)|multi[- ]year|12[- ]months?\b|(\d{2}|twelve|eighteen|twenty[- ]four)[- ]month|continuous (development|delivery|support)|retainer|sustained|maintenance and support|support and maintenance)\b/i;
const OUTSOURCING =
  /\b(outsourc\w+|external (development |engineering |software )?(partners?|teams?|vendors?|firms?|agenc(y|ies)|support)|(development|technology|engineering|implementation|software) (partner|vendor|firm|agency)s?|third[- ]party (development|engineering|software) (vendors?|partners?|teams?)|(dev|development|software) (shop|agency))\b/i;
const DEDICATED =
  /\b(dedicated (development|engineering|dev|software|remote|offshore|nearshore|product|technical) (team|squad|pod|resources)|(dedicated|extended|augmented) team|remote engineering team|build (us )?a (dedicated|remote) team|team augmentation|staff augmentation)\b/i;
const OFFSHORE = /\b(offshore|nearshore|off-shore|near-shore|remote (development|engineering|dev|software) (team|teams|resources|partner))\b/i;
const EXISTING_VENDOR =
  /\b((our|current|existing|incumbent) (\w+ ){0,2}(vendors?|outsourcing partners?|development partners?|technology partners?|offshore team|agency)|(manage|managing|oversee|overseeing|coordinate|coordinating|coordination with) (\w+ ){0,3}(vendors?|partners?|contractors?|offshore teams?|outsourced teams?))\b/i;
const BUILD =
  /\b(application development|app development|software development|develop(ing|ment)? (a |an |the |our |new )?([\w-]+ ){0,2}(app|application|platform|product|portal|system|software)|build(ing)? (a |an |the |our |new )?([\w-]+ ){0,2}(app|application|platform|product|portal|system|software|mvp)|moderni[sz]\w+|re-?platform\w*|migrat(e|ion|ing) (\w+ ){0,3}(to|from)|platform build|legacy (system|application|code)|product engineering|full[- ]?stack)\b/i;
// Technologies Amzur works in (amzur.com, the IT Staffing slide): web, mobile, cloud, data, AI, .NET / Java / Python.
const AMZUR_TECH =
  /\b(\.net|c#|asp\.net|java|spring|python|django|node(\.js)?|react|angular|vue|typescript|javascript|php|laravel|ruby|rails|ios|android|flutter|react native|swift|kotlin|aws|azure|gcp|google cloud|kubernetes|docker|devops|sql|postgres\w*|mysql|mongodb|snowflake|databricks|fabric|power bi|tableau|etl|data engineering|ai|ml|machine learning|llm|genai|generative ai|netsuite|salesforce|servicenow|qa|test automation|selenium)\b/gi;
const ONE_OFF =
  /\b(one[- ]off|small (project|task|fix|job|website)|quick (fix|task|job)|short[- ]term (project|task|gig|contract)|(a )?few (hours|days) of work|single (page|landing page|bug)|bug fix(es)?\b|landing page|wordpress (site|website)|simple website|freelancer for a (small|quick))\b/i;
const OWN_TECH_TEAM = /\bour (\w+ ){0,2}(engineering|product|platform|development|software|data|technology) (team|organi[sz]ation|group|department|function)\b/i;

const item = (label, max, earned, evidence) => ({ label, max, points: earned ? max : 0, evidence: earned ? evidence || null : null });
const category = (label, max, signals) => ({ label, max, points: Math.min(max, signals.reduce((sum, s) => sum + s.points, 0)), signals });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const quote = (match) => (match ? `"${match[0]}"` : null);

/** Everything the lead says about the need: the job ad or post, the requirement and the intent line. */
function needText(lead) {
  const s = lead.signals || {};
  const posting = leadPosting(lead);
  const post = s.linkedinPost || {};
  return [posting.title, posting.text, post.text, s.outsideTeam && s.outsideTeam.quote, lead.intentSignal].filter(Boolean).join('\n');
}

/** The technologies the lead names that Amzur works in, de-duplicated. */
const AMZUR_TECH_ONE = new RegExp(AMZUR_TECH.source, 'i');
function amzurTechnologies(lead, text) {
  const s = lead.signals || {};
  const stack = [...((s.requirement && s.requirement.stack) || []), ...((s.openItRoles && s.openItRoles.roles) || []).flatMap((role) => role.stack || [])];
  const named = [...stack.filter((tech) => AMZUR_TECH_ONE.test(String(tech))), ...(String(text).match(AMZUR_TECH) || [])];
  const seen = new Map();
  for (const tech of named) {
    const key = String(tech).toLowerCase().replace(/\s+/g, ' ').trim();
    if (key && !seen.has(key)) seen.set(key, String(tech).trim());
  }
  return [...seen.values()];
}

function recency(signals, now) {
  const at = signals.postedAt ? new Date(signals.postedAt).getTime() : NaN;
  if (!Number.isFinite(at)) return { label: 'Date unknown', max: 15, points: 0, evidence: null };
  const days = Math.max(0, Math.floor((now - at) / 86400000));
  const points = days <= 7 ? 15 : days <= 14 ? 7 : days <= 30 ? 3 : 0;
  return { label: `Posted ${plural(days, 'day')} ago`, max: 15, points, evidence: null };
}

/**
 * @param {object} lead an Extended Team or Offshore Extended Team lead
 * @param {object} icp checkIcp(lead)
 * @returns {{ score: number, breakdown: object[], classification: { key: string, label: string, action: string }, note: string | null }}
 */
function scoreExtended(lead, icp, now = Date.now()) {
  const s = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
  const text = needText(lead);
  const board = s.openItRoles || {};
  const workflow = s.workflow || {};
  const outside = s.outsideTeam || null;
  const asked = s.leadType === 'linkedin_post';
  const itRoles = board.itRoles || 0;

  // 1. Engineering capacity / team expansion need
  const expansion = EXPANSION.exec(text);
  const capacity = CAPACITY.exec(text);
  const projects = PROJECTS.exec(text);
  const longTerm = LONG_TERM.exec(text);
  const need = category('Engineering capacity / team expansion', 25, [
    item('Team expansion or engineering scale-up', 10, !!expansion || itRoles >= 5, expansion ? quote(expansion) : `${itRoles} IT roles open at once`),
    item('Needs additional development capacity', 5, !!capacity || (asked && DEDICATED.test(text)) || itRoles >= 3, capacity ? quote(capacity) : asked ? 'Asked publicly for a development team' : `${itRoles} IT roles open`),
    item('Several or ongoing projects', 5, !!projects, quote(projects)),
    item('Long-term development or support need', 5, !!longTerm, quote(longTerm)),
  ]);

  // 2. Outsourcing / external team intent
  const outsourcing = OUTSOURCING.exec(text);
  const confirmed = !!workflow.outsourcingConfirmed;
  const dedicated = DEDICATED.exec(text);
  const offshore = OFFSHORE.exec(text);
  const existing = EXISTING_VENDOR.exec(text);
  const boardHelp = teamOutsideHelp(board);
  const intent = category('Outsourcing / external team intent', 25, [
    item(
      'Mentions outsourcing or an external partner',
      10,
      confirmed || asked || (outside && outside.kind === 'vendor') || !!outsourcing,
      confirmed ? `Confirmed by ${workflow.outsourcingConfirmedBy || 'marketing'}` : asked ? 'Asked publicly on LinkedIn for a provider' : outsourcing ? quote(outsourcing) : outside && `"${outside.quote}"`
    ),
    item('Needs a dedicated development team', 5, !!dedicated, quote(dedicated)),
    item('Mentions an offshore / nearshore / remote team', 5, !!offshore || (outside && outside.kind === 'offshore'), offshore ? quote(offshore) : outside && `"${outside.quote}"`),
    item(
      'Already works with a vendor or outsourcing partner',
      5,
      (outside && outside.kind === 'vendor') || !!existing || !!boardHelp,
      outside && outside.kind === 'vendor' ? `"${outside.quote}"` : existing ? quote(existing) : `On their job board: ${boardHelp}`
    ),
  ]);

  // 3. Technical capability & project match
  const techs = amzurTechnologies(lead, text);
  const build = BUILD.exec(text);
  const multiSkill = techs.length >= 3;
  const tech = category('Technical capability & project match', 20, [
    item('Technologies match Amzur’s expertise', 10, techs.length > 0, techs.slice(0, 5).join(', ')),
    item('Application development, modernisation or platform build', 5, !!build, quote(build)),
    item('Complex or multi-skill work', 5, multiSkill, `${techs.length} technologies`),
  ]);

  // 4. Company profile & geography. Software / SaaS companies are already left out of
  // Extended Team (2026-12-13), so this is a non-software company's own tech team.
  const size = icp && icp.checks && icp.checks.size;
  const ownTeam = OWN_TECH_TEAM.exec(text);
  const hiringIt = itRoles > 0 || (outside && outside.jobTitle) || (s.leadType !== 'linkedin_post' && isItRole(leadPosting(lead).title || '', leadPosting(lead).text || ''));
  const company = category('Company profile & geography', 15, [
    item('Located in the USA', 5, normalizeRegion(s.geography) === 'USA', s.location || 'USA'),
    item('Suitable company size (50–1,000 employees)', 5, !!size && size.status === 'match', size && size.reason),
    item(
      'Own technology / product development team',
      5,
      !!ownTeam || !!hiringIt,
      ownTeam ? quote(ownTeam) : itRoles > 0 ? `Hiring ${plural(itRoles, 'IT role')}` : `Hiring ${(outside && outside.jobTitle) || 'an IT role'}`
    ),
  ]);

  // 5. Recency
  const recent = category('Project / opportunity recency', 15, [recency(s, now)]);

  const breakdown = [need, intent, tech, company, recent];
  let score = breakdown.reduce((sum, c) => sum + c.points, 0);
  let note = null;
  const hiring = s.hiringType || {};
  const oneOff = ONE_OFF.exec(text);
  const hold = (why) => {
    if (score > LOW_CAP) {
      score = LOW_CAP;
      note = `Held at ${LOW_CAP}: ${why}`;
    }
  };
  if (board.agencyNotice && !confirmed) {
    score = 0;
    note = `Disqualified: the posting refuses agencies ("${String(board.agencyNotice).slice(0, 120)}")`;
  } else if (intent.points === 0) {
    hold('no sign they want outside or outsourced help');
  } else if (oneOff) {
    hold(`only a one-off or small task (${quote(oneOff)})`);
  } else if (tech.points === 0) {
    hold('no technical or development work named');
  } else if (hiring.type === 'direct_permanent' && !confirmed && !(outside && outside.kind === 'vendor')) {
    hold('the role is a permanent direct hire');
  }
  return { score, breakdown, classification: classify(score), note };
}

const EXTENDED_LOBS = new Set(['Extended', 'Offshore']);

module.exports = { scoreExtended, EXTENDED_LOBS };
