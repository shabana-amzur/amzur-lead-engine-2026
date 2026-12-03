// Which Amzur line of business a need belongs to, from its words (searches
// with lob: 'auto', website enquiries). Order breaks ties (more specific
// services first). CommonJS so scripts and tests can use it.

/** @type {[string, RegExp][]} */
const LOB_KEYWORDS = [
  // Includes buyers' own words (2026 MQL sheet): outgrowing QuickBooks / Tally /
  // Zoho Books, AP automation, 3-way match, WMS, eTIMS, M-Pesa reconciliation.
  ['ERP', /\b(netsuite|erp|sap|oracle financials|dynamics 365|track[- ](and|&)[- ]trace|traceability|seriali[sz]ation|lot tracking|quickbooks|tally( prime)?|zoho books|ap automation|accounts payable automation|(2|3|two|three)[- ]way match(ing)?|wms|warehouse management system|bin locations?|etims|kra integration|m-pesa reconciliation|oneworld|multi[- ]subsidiary|suiteapps?|suitescript|suitecloud|sage (50|100|200|300|intacct|x3|evolution)|month[- ]end close|financial close|procure[- ]to[- ]pay|order[- ]to[- ]cash|oscu|vscu|cpq (for|in|with|on|and) netsuite|netsuite cpq|(coupa|ariba|jaggaer|vroozi) (supplier|invoic\w*)|(supplier|procurement|customer) portal invoic\w*|invoic\w* (to|into|through) (customer |procurement )?portals?)\b/gi],
  // An EHR / EMR is legacy work when it is being replaced or migrated; building
  // a new one ("custom EMR dev company", Phil Vella 2026-12-02) is Application Development.
  ['Legacy Modernization', /\b(mainframe|cobol|legacy|core banking|core system|(ehr|emr) (migration|modernization|modernisation|replacement|upgrade|conversion)|(migrat\w*|moderni[sz]\w*|replac\w*|upgrad\w*|switch\w*) (from |off )?(our |the |an? |existing |current )?(ehr|emr)|meditech|expanse|epic|cerner|oracle health|app modernization|application modernization|as\/?400|iseries|powerbuilder|oracle forms|foxpro|vb6|visual basic 6|classic asp|silverlight|angularjs|\.net framework|java ee|j2ee|client[- ]server|jda|end[- ]of[- ](life|support) (system|software|platform|application|erp))\b/gi],
  // AI Services: AI implementation, integration, automation and support
  // ("Digital India Corporation seeks AI platform for citizen services").
  ['AI', /\b(ai (implementation|integration|automation|support|solutions?|platform|agents?|consult\w*|development|strategy|adoption|use cases?|engineers?|models?)|artificial intelligence|machine learning|ml engineers?|computer vision|deep learning|mlops|generative ai|gen ?ai|llms?|large language models?|agentic|chatbots?|copilot|openai|chatgpt|rag|implement(ing)? ai|integrat(e|ing) ai|ai[- ](powered|based|driven|enabled|native)|(visual|automated) (quality )?inspection|defect detection|fraud detection|anomaly detection|demand forecasting|load forecasting|recommendation (engine|system)s?|document (intelligence|extraction|ai)|intelligent document processing|natural language processing|nlp|content moderation|technician (dispatch|assignment|scheduling)|ai data quality)\b/gi],
  // Process Automation: RPA / workflow automation (AI work is AI Services).
  ['Process Automation', /\b(rpa|uipath|automation anywhere|process automation|workflow automation|power automate|automation engineer|hyper ?automation)\b/gi],
  ['Solution', /\b(devops|sre|site reliability|platform engineer|kubernetes|terraform|ci\/cd)\b/gi],
  // Cloud & Managed Services: cloud plus running it (managed infrastructure,
  // application support, managed testing, service desk).
  ['Cloud', /\b(cloud|cloud[- ]native|serverless|aws|azure|gcp|google cloud|migration|managed (it )?services?|msp|managed service provider|service desk|help ?desk|application support|managed testing|testing services|qa outsourcing|software testing|test automation partner|24 ?x ?7 (support|monitoring)|noc|cloud (cost|costs|spend|bill)|aws (bill|costs?|spend)|finops|rightsiz\w*|disaster recovery|business continuity|well[- ]architected|eks|aks|landing zone|application (maintenance|monitoring)|managed application services?|load testing|performance testing|accessibility (testing|audit)|wcag|mobile (app )?testing|api testing|regression testing)\b/gi],
  // Includes how buyers ask for a builder: "custom EMR dev company", "dev shop", "build our platform".
  ['Application Development', /\b(software engineer|full[- ]stack|mobile app|application development|product engineer|digital transformation|custom (\w+ )?dev(elopment)? (company|team|partner|firm|shop|agency)|dev (company|shop|team|partner|agency|firm)|(software|app|application|platform|product) development (company|partner|firm|team|agency)|custom software|build (a|an|our|the) (new )?(platform|app|application|portal|product|mvp|emr|ehr|marketplace)|telehealth platform|patient portal|vibe[- ]cod\w*|(prototype|poc|proof of concept) (to|into) production|(built|made|prototyped) (it |this |our app )?(with|in|on|using) (lovable|bolt|replit|cursor|v0)|enterprise[- ]ready|enterprise readiness|security questionnaires?|multi[- ]tenant|inherited (a |the )?codebase|take over (our|the|a) codebase|customer portal|member portal|policy administration system|quote[- ]to[- ]bind|claims (platform|portal|management system|processing system)|hl7|fhir|prescription routing|build\w* (an? |our |the )?iot (platform|app|solution)|iot (platform|app|solution) development|manufacturing execution system)\b/gi],
  // IT Staffing: individual IT professionals the client manages (contract,
  // contract-to-hire or long-term), including staff augmentation.
  ['Staffing', /\b(it staffing|contract staffing|staffing (partner|vendor|agency|firm)|staff augmentation|contract[- ]to[- ]hire|c2h|contract (developers?|engineers?|resources|roles?|positions?)|temp[- ]to[- ]perm|temporary[- ]to[- ]permanent|permanent placement)\b/gi],
  // Offshore Extended Team: a dedicated team in another country (Amzur's
  // offshore delivery). Listed before Extended Team so it wins a tie
  // ("offshore dedicated team"). A place name alone ("Digital India
  // Corporation", "New Delhi, India") is not a request for an offshore team.
  ['Offshore', /\b(offshore|nearshore|team in india|india[- ]based (team|developers|engineers)|global capability cent(er|re)|offshore development cent(er|re)|odc|build[- ]operate[- ]transfer)\b/gi],
  // Extended Team: a dedicated team that works as part of the client's
  // (on-site, remote or hybrid). The default for a team need that names no
  // offshore or location preference (decided 2026-12-02).
  ['Extended', /\b(extended team|team augmentation|dedicated (team|developers|engineers|pod)|extension of (our|the|your) (in-house )?team)\b/gi],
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
