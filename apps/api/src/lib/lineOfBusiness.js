// Which Amzur line of business a need belongs to, from its words (searches
// with lob: 'auto', website enquiries). Order breaks ties (more specific
// services first). CommonJS so scripts and tests can use it.

/** @type {[string, RegExp][]} */
const LOB_KEYWORDS = [
  ['ERP', /\b(netsuite|erp|sap|oracle financials|dynamics 365|track[- ](and|&)[- ]trace|traceability|seriali[sz]ation|lot tracking)\b/gi],
  ['Legacy Modernization', /\b(mainframe|cobol|legacy|core banking|core system|ehr|emr|meditech|expanse|epic|cerner|oracle health|app modernization|application modernization)\b/gi],
  // Process Automation covers AI work too (the lead brief's "AI/ML" capability):
  // "Digital India Corporation seeks AI platform for citizen services".
  ['Process Automation', /\b(rpa|uipath|automation anywhere|process automation|workflow automation|power automate|automation engineer|hyper ?automation|ai platform|artificial intelligence|machine learning|generative ai|gen ?ai|llms?|large language models?|ai agents?|agentic|chatbots?|ai[- ](powered|based|driven|enabled))\b/gi],
  ['Solution', /\b(devops|sre|site reliability|platform engineer|kubernetes|terraform|ci\/cd)\b/gi],
  ['Cloud', /\b(cloud|aws|azure|gcp|google cloud|migration)\b/gi],
  ['Application Development', /\b(software engineer|full[- ]stack|mobile app|application development|product engineer|digital transformation)\b/gi],
  // IT Staffing: contract / contract-to-hire IT people.
  ['Staffing', /\b(it staffing|contract staffing|staffing (partner|vendor|agency|firm)|contract[- ]to[- ]hire|c2h|contract (developers?|engineers?|resources|roles?|positions?))\b/gi],
  // Extended Team (Offshore): a team that works as part of the client's. A
  // place name alone ("Digital India Corporation", "New Delhi, India") is not
  // a request for an offshore team.
  ['Offshore', /\b(offshore|nearshore|team in india|india[- ]based (team|developers|engineers)|global capability cent(er|re)|extended team|team augmentation|staff augmentation|dedicated (team|developers)|extension of (our|the|your) (in-house )?team)\b/gi],
];

/**
 * The line of business the text names most, or null when it names none.
 * @param {string} text
 * @returns {string | null}
 */
function matchLob(text) {
  /** @type {string | null} */
  let best = null;
  let bestCount = 0;
  for (const [lob, pattern] of LOB_KEYWORDS) {
    const count = (String(text || '').match(pattern) || []).length;
    if (count > bestCount) {
      best = lob;
      bestCount = count;
    }
  }
  return best;
}

/**
 * As matchLob, defaulting to Cloud when the text names no service.
 * @param {string} text
 * @returns {string}
 */
function inferLob(text) {
  return matchLob(text) || 'Cloud';
}

module.exports = { LOB_KEYWORDS, matchLob, inferLob };
