// The intent line of a LinkedIn ask or a website enquiry (decided 2026-12-03,
// "intent should be clear"): the Amzur service the request is for, read from
// what the person wrote (lib/websiteServices.js), e.g. "Asked on LinkedIn for
// Custom Software Development", "Contacted Amzur about NetSuite Integration".
// Not the wording of the search that found it, nor a bare line of business.
// CommonJS so scripts and tests can use it.
const { websiteServiceOf } = require('./websiteServices');
const { LOB_SERVICES } = require('../config/lobServices');

/** The specific service a request is for, else its line of business. */
function serviceAskedFor(lob, text) {
  const found = websiteServiceOf({ lob, signals: { linkedinPost: { text: String(text || '') } } });
  return (found && found.name) || LOB_SERVICES[lob] || null;
}

/** "Asked on LinkedIn for Custom Software Development". */
function linkedInIntent({ lob, text = '', fallback = null }) {
  const found = websiteServiceOf({ lob, signals: { linkedinPost: { text: String(text || '') } } });
  if (found) return `Asked on LinkedIn for ${found.name}`;
  return fallback || `Asked on LinkedIn for ${LOB_SERVICES[lob] || 'a technology provider'}`;
}

/** "Contacted Amzur about Oracle NetSuite Implementation". */
function contactIntent({ lob, message = '', pageTitle = '' }) {
  const service = lob ? serviceAskedFor(lob, `${message} ${pageTitle}`) : null;
  return service ? `Contacted Amzur about ${service}` : 'Contacted Amzur through the website';
}

module.exports = { linkedInIntent, contactIntent, serviceAskedFor };
