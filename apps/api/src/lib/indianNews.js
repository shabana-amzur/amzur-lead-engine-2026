// Funding and trigger news from Indian publishers is about Indian companies,
// which are outside Amzur's regions (since 2026-12-01). Navi (Sachin Bansal's
// fintech, Deccan Herald, flagged 2026-12-09) came in because its headline
// names no place and the location was taken from a careers board in San
// Francisco. Checked per headline: a company covered elsewhere still comes in
// through that story. CommonJS so scripts and tests can use it.

const INDIAN_PUBLISHER =
  /^(deccan herald|the economic times|economic times|et (now|tech|cio|bfsi|healthworld|retail)|moneycontrol|inc42|yourstory|entrackr|livemint|mint|business standard|hindustan times|the times of india|times of india|the hindu|the hindu businessline|businessline|vccircle|ndtv( profit)?|financial express|the financial express|business today|the indian express|indian express|news18|firstpost|theprint|the print|medianama|techcircle|outlook( business| india)?|india today|bw businessworld|businessworld|dna india|zee business|cnbc ?tv18|the morning context|the ken|startupstorymedia|indian startup news|trak\.in|the hans india|telangana today|the new indian express|free press journal|the tribune|the statesman|millennium post|the week)$/i;

/** Why a news item is an Indian story, from its publisher, or null. */
function indianNewsReason({ publisher = null } = {}) {
  const name = String(publisher || '').trim();
  return name && INDIAN_PUBLISHER.test(name) ? `Indian news (${name}): company outside Amzur's regions` : null;
}

module.exports = { indianNewsReason };
