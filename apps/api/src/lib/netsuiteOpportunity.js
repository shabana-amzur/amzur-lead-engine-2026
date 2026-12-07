// NetSuite / ERP opportunity category and project status (user, 2026-12-07,
// from the "NetSuite ERP Opportunity Detection" spec, items 1 and 2). Worked
// out when a lead is read, from what the lead already holds, so every ERP lead
// has it without a backfill and nothing here costs a search or AI call.
//
// Category: Implementation, Migration, Customisation, Integration, Support or
// Team expansion. Project status: Announced (news of a project), Active (an
// open request: LinkedIn ask, RFP, enquiry, or a job posting that shows the
// company is implementing / moving to NetSuite), Hiring (NetSuite jobs with no
// project stated) or Unconfirmed (no stated need, e.g. a new CFO).
//
// A NetSuite hire is never called a confirmed implementation: only a posting
// whose text shows the company's own project (netsuiteHiring.status
// 'adopting') is Active. NetSuite hires stay NetSuite ERP leads; they are not
// refiled as IT Staffing / Extended Team (decided 2026-12-03).
// CommonJS so scripts and tests can use it.

const { netsuiteRole, NETSUITE_TITLE, FROM_SYSTEMS } = require('./netsuiteHiring');

const FROM_TO_NETSUITE = new RegExp(`\\b${FROM_SYSTEMS}\\s+(to|into|→|->)\\s+(oracle )?net ?suite\\b`, 'i');
const FROM_THEN_NETSUITE = new RegExp(`\\b(migrat\\w*|mov\\w*|transition\\w*|switch\\w*|convert\\w*)\\s+(\\w+\\s+){0,2}?from\\s+(our |their |the |an? )?(legacy |old |current |existing )?${FROM_SYSTEMS}\\b`, 'i');

const MIGRATION =
  /\b((migrat\w*|mov\w*|transition\w*|switch\w*|convert\w*) (\w+ ){0,3}?(from|off|to net ?suite)\b|outgr[eo]w\w*|replac\w* (our |their |the )?(legacy |old |current |existing )?(quickbooks|sage|xero|tally|zoho|sap|oracle|dynamics|erp|accounting (system|software)|spreadsheets?)|data migration|re-?implementation)/i;
const IMPLEMENTATION =
  /\b(implement\w*|roll ?out|roll-out|go[- ]live|new (erp|net ?suite)|(selecting|evaluating|choosing|select|evaluate|choose) (an? |the |our )?(new )?(erp|net ?suite)|erp (system|software|solution|platform|partner|vendor)|(looking for|need|seeking) (an? )?(new )?(erp|net ?suite) (implementation )?(partner|consultant|solution|system|software)|request for proposals?|rfp|rfq|tender)\b/i;
const INTEGRATION = /\b(integrat\w*|connectors?|celigo|boomi|mulesoft|suitetalk|restlets?|apis?)\b/i;
const CUSTOMISATION =
  /\b(customi[sz]\w*|suitescript|suitecloud|suiteapps?|suiteflow|suitebuilder|sdf|custom (records?|workflows?|reports?|scripts?|fields?|forms?|dashboards?)|workflows?|development|developers?)\b/i;
const SUPPORT =
  /\b(support|administrat\w*|admins?|managed services|optimi[sz]\w*|health ?check|rescue|troubleshoot\w*|maintenance|clean ?up|fix\w*)\b/i;

// Role type (lib/netsuiteHiring.js netsuiteRole) → category, for a single NetSuite hire.
const ROLE_CATEGORY = {
  'Data migration': 'Migration',
  Integration: 'Integration',
  Implementation: 'Implementation',
  Development: 'Customisation',
  'ERP architecture': 'Customisation',
  'Administration / support': 'Support',
  'ERP management': 'Support',
};

/** "SAP" from "moving from SAP to NetSuite", or null. */
function migratingFrom(text) {
  const value = String(text || '');
  const match = value.match(FROM_TO_NETSUITE) || value.match(FROM_THEN_NETSUITE);
  if (!match) return null;
  const words = match[0].match(new RegExp(FROM_SYSTEMS, 'i'));
  return words ? tidySystem(words[0]) : null;
}

function tidySystem(name) {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b(quickbooks|xero|tally|odoo|epicor|infor|acumatica|intacct|peachtree|navision|spreadsheets|excel)\b/gi, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .replace(/\bsage\b/i, 'Sage')
    .replace(/\bsap\b/i, 'SAP')
    .replace(/\boracle\b/i, 'Oracle')
    .replace(/\bjd edwards\b/i, 'JD Edwards')
    .replace(/\bzoho books\b/i, 'Zoho Books')
    .replace(/\bmicrosoft\b/i, 'Microsoft')
    .replace(/\bdynamics\b/i, 'Dynamics')
    .replace(/\bbusiness central\b/i, 'Business Central')
    .replace(/\bgreat plains\b/i, 'Great Plains')
    .replace(/\b(ebs|ecc|nav|gp|ax|b1|x3)\b/gi, (word) => word.toUpperCase());
}

/** The category a need's text points to, most specific first; null when it names none. */
function categoryOfText(text) {
  const value = String(text || '');
  if (migratingFrom(value) || MIGRATION.test(value)) return 'Migration';
  if (IMPLEMENTATION.test(value)) return 'Implementation';
  if (INTEGRATION.test(value)) return 'Integration';
  if (CUSTOMISATION.test(value)) return 'Customisation';
  if (SUPPORT.test(value)) return 'Support';
  return null;
}

function migrationReason(text, fallback) {
  const from = migratingFrom(text);
  return from ? `Moving from ${from} to NetSuite` : fallback;
}

/**
 * The opportunity category and project status for an ERP lead.
 * @param {{ lob?: string, intentSignal?: string, signals?: object }} lead
 * @returns {{ category: string|null, status: 'Announced'|'Active'|'Hiring'|'Unconfirmed', reason: string } | null}
 *   null for leads outside NetSuite ERP.
 */
function netsuiteOpportunity(lead) {
  if (!lead || lead.lob !== 'ERP') return null;
  const s = lead.signals || {};
  const title = [s.sourceTitle, s.requirement && s.requirement.headline].filter(Boolean).join(' ');
  const hiring = s.netsuiteHiring || null;

  // NetSuite job postings.
  if (hiring || (s.leadType !== 'linkedin_post' && s.leadType !== 'inbound_form' && /\b(hiring|job)\b/i.test(lead.intentSignal || '') && NETSUITE_TITLE.test(title))) {
    const roles = (hiring && hiring.netsuiteRoles) || 1;
    const roleType = (hiring && hiring.roleType) || netsuiteRole(title).roleType;
    const postingText = [hiring && hiring.evidence, hiring && hiring.summary, ...((hiring && hiring.challenges) || [])].filter(Boolean).join(' ');
    if (hiring && hiring.status === 'adopting') {
      const migration = migratingFrom(postingText) || MIGRATION.test(postingText);
      return {
        category: migration ? 'Migration' : 'Implementation',
        status: 'Active',
        reason: hiring.evidence
          ? `The posting shows their own NetSuite project: “${hiring.evidence}”`
          : migrationReason(postingText, 'The posting shows they are implementing or moving to NetSuite'),
      };
    }
    if (roles >= 2) {
      return { category: 'Team expansion', status: 'Hiring', reason: `${roles} NetSuite roles open: the NetSuite team is growing. No project is stated in the posting.` };
    }
    const category = ROLE_CATEGORY[roleType] || 'Support';
    const user = hiring && hiring.status === 'existing' ? 'They already run NetSuite' : 'NetSuite use not stated';
    return { category, status: 'Hiring', reason: `A single NetSuite hire (${roleType || 'NetSuite role'}). ${user}; no project is stated in the posting.` };
  }

  // New CFO, acquisition: a reason to call, not a stated need.
  if (s.leadType === 'trigger_event') {
    return { category: null, status: 'Unconfirmed', reason: 'No ERP need stated: a new finance leader or an acquisition often starts an ERP review.' };
  }

  // Requests and news: the need as written.
  const needText = [
    title,
    s.requirement && s.requirement.summary,
    ...(((s.requirement && s.requirement.sections) || []).flatMap((section) => section.bullets || [])),
    // The post or enquiry itself; other leads' saved page text is mostly page furniture.
    s.leadType === 'linkedin_post' || s.leadType === 'inbound_form' ? s.searchContext : null,
  ]
    .filter(Boolean)
    .join(' ');
  const category = categoryOfText(needText);
  const what = workPhrase(category, needText);

  if (s.leadType === 'linkedin_post') return { category, status: 'Active', reason: `Asked publicly on LinkedIn for ${what}.` };
  if (s.leadType === 'inbound_form') return { category, status: 'Active', reason: `Contacted Amzur directly about ${what}.` };
  if (s.rfp || /\b(rfp|rfq|tender|request for proposals?)\b/i.test(`${lead.intentSignal || ''} ${title}`)) {
    const rfpCategory = category || 'Implementation';
    return { category: rfpCategory, status: 'Active', reason: `An open request for proposals for ${workPhrase(rfpCategory, needText)}.` };
  }
  if (/news|press/i.test(s.dataSource || '') && category) return { category, status: 'Announced', reason: `Reported in the news: ${what}.` };
  return { category, status: 'Unconfirmed', reason: `Found in search results, with no confirmed project${category ? `; the text points to ${what}` : ''}.` };
}

/** "a move from SAP to NetSuite", "an ERP implementation" ... for the reason line. */
function workPhrase(category, text) {
  if (category === 'Migration') {
    const from = migratingFrom(text);
    return from ? `a move from ${from} to NetSuite` : 'an ERP migration';
  }
  return (
    {
      Implementation: 'an ERP implementation',
      Integration: 'ERP integration work',
      Customisation: 'ERP customisation',
      Support: 'ERP support',
    }[category] || 'ERP help (no specific kind of work named)'
  );
}

module.exports = { netsuiteOpportunity, categoryOfText, migratingFrom };
