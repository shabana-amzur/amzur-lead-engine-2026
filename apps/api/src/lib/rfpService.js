// Which Amzur service an RFP is for, read from its title (user, 2026-12-22).
// RFP searches each look for one service ("modernizing or replacing a legacy
// system"), but a search finds RFPs for other services too: De Pere's ERP RFP
// and Nez Perce's fund-accounting software RFP came from the legacy search and
// were filed as Legacy Modernization; Youngstown State's AI platform RFP was
// filed as Cloud. So an RFP's title decides its service when it names one; when
// it names none ("Recreation Management Software"), the search's service stays.
// Title only: listing pages also list other buyers' RFPs ("Similar active
// RFPs"), so their text can't be trusted for this. CommonJS for scripts and tests.

/** First match wins: the more specific services come first. */
const RFP_TITLE_SERVICES = [
  ['ERP', /\b(erp|enterprise resource planning|netsuite|fund accounting|financial management (software|system|solution)s?|accounting (software|system|solution)s?|financial (software|system)s?|general ledger)\b/i],
  ['AI', /\b(ai|a\.i\.|artificial intelligence|machine learning|generative|llms?|chatbots?|data analytics|advanced analytics|analytics platform|data engineering|data science)\b/i],
  ['Process Automation', /\b(rpa|robotic process automation|process automation|workflow automation)\b/i],
  ['Cloud', /\b(cloud|managed (it )?services?|msp|it services provider|hosting|data cent(er|re)|disaster recovery|help ?desk|service desk)\b/i],
  ['Legacy Modernization', /\b(legacy|moderni[sz]ation|moderni[sz]e|system replacement|replacement|mainframe)\b/i],
  // "Electronic Medical Record Application RFP" (Shawnee County, 2026-12-28) is
  // an application, not cloud work. "Request for Applications" is a grant call.
  ['Application Development', /\b(software development|application development|app development|custom software|mobile app(lication)?s?|(?<!request for )applications?|electronic (medical|health) records?|emr|ehr|web portal|patient portal)\b/i],
];

/** Wording each service gets in an RFP's intent signal, as the RFP searches word it. */
const RFP_LABELS = {
  ERP: 'ERP',
  AI: 'AI / data / automation',
  'Process Automation': 'process automation',
  Cloud: 'cloud / managed services',
  'Legacy Modernization': 'legacy modernization',
  'Application Development': 'software development',
};

/**
 * The service an RFP's title names, or null when it names none.
 * @param {string} title
 * @returns {string | null}
 */
function rfpServiceFromTitle(title) {
  const text = String(title || '');
  const found = RFP_TITLE_SERVICES.find(([, pattern]) => pattern.test(text));
  return found ? found[0] : null;
}

/**
 * The search's intent reworded for another service:
 * "Open RFP for legacy modernization (Exa)" -> "Open RFP for ERP (Exa)".
 * Intents worded any other way are kept as they are.
 * @param {string} intent
 * @param {string} lob
 * @returns {string}
 */
function rfpIntentFor(intent, lob) {
  const label = RFP_LABELS[lob];
  const match = /^(Open RFP(?: \/ tender)? for )(.+?)((?: \([^)]*\))?)$/.exec(String(intent || ''));
  return label && match ? `${match[1]}${label}${match[3]}` : intent;
}

module.exports = { RFP_TITLE_SERVICES, rfpServiceFromTitle, rfpIntentFor };
