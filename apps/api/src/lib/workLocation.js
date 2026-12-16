// Where the work happens, and which delivery models that leaves open (user,
// 2026-12-07, after comparing a ChatGPT "Onshore / Offshore / Nearshore
// classification" spec with amzur.com/engagement-models: Amzur's dedicated
// teams are offered onshore, nearshore and offshore).
//
// The eligibility agent (lib/eligibilityAgent.js), which already reads every
// source, reports the source's work-location requirement with a verbatim
// quote. This module checks that answer against the source text and works out
// the delivery options by rule:
//
//   mode     on_site | hybrid | remote_in_country | remote_anywhere | not_stated
//   place    where the person must be (city / state / country), when stated
//   wording  explicit onshore / nearshore / offshore / outsourcing / staff
//            augmentation / dedicated team / time-zone overlap wording
//
// Nothing is guessed: a mode or wording without a quote found in the source is
// "not stated". A company's headquarters alone says nothing about where the
// work happens, and "remote" alone doesn't mean offshore.
// CommonJS so scripts and tests can use it.

const MODES = ['on_site', 'hybrid', 'remote_in_country', 'remote_anywhere', 'not_stated'];
const MODE_LABELS = {
  on_site: 'On-site',
  hybrid: 'Hybrid',
  remote_in_country: 'Remote, in one country',
  remote_anywhere: 'Remote from anywhere',
  not_stated: 'Not stated',
};
const WORDING = ['onshore', 'nearshore', 'offshore', 'outsourcing', 'staff_augmentation', 'dedicated_team', 'time_zone_overlap'];

// "Remote from anywhere" needs the source to say so: "Location: Remote" alone
// is not stated (Camunda, 2026-12-07, which the model read as anywhere).
const ANYWHERE = /\b(anywhere|worldwide|world-wide|global(ly)?|any (country|location|time ?zone)|international(ly)?|fully distributed|all locations|location[- ]independent)\b/i;

// A sentence saying the work can be done from anywhere: "Work from anywhere",
// "Fully remote and global", "remote, worldwide".
const ANYWHERE_SENTENCE = /[^.\n]{0,120}\b(work(ing)? from anywhere|remote\b[^.\n]{0,40}\b(worldwide|global(ly)?|anywhere)|(anywhere|worldwide|global(ly)?)\b[^.\n]{0,40}\bremote)\b[^.\n]{0,120}/i;

// The posting asks for travel: "Occasional travel may be required", "up to
// 25% travel", "willing to travel", "on-site at customer locations". Benefits
// ("travel stipend") and the travel industry don't count.
const TRAVEL = /[^.\n]{0,100}\b(travel(l?ing)?\b[^.\n]{0,40}\b(required|requirement|expected|needed|may be|will be|up to|\d+ ?%)|(up to|approximately|about|around|~)\s*\d+\s*%\s*(of (the|your) time\s*)?travel|willing(ness)? to travel|ability to travel|travel(l?ing)? to (customer|client|partner)s?|on[- ]?site (at|with) (customer|client)s?)\b[^.\n]{0,100}/i;

/** The posting's own words about travel, or null. */
function travelQuote(text) {
  const match = String(text || '').match(TRAVEL);
  return match ? match[0].trim().replace(/\s+/g, ' ').slice(0, 200) : null;
}

// For comparing a quote with the source: case, punctuation and spacing ignored.
const normalize = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The agent's answer, kept only where the source backs it.
 * @param {object} raw the model's "workLocation" object
 * @param {string} sourceText everything the model was given to read
 * @param {{ region?: string }} [lead] the lead's region, for the delivery reason
 */
function cleanWorkLocation(raw, sourceText, { region } = {}) {
  let quote = typeof raw?.quote === 'string' && raw.quote.trim() ? raw.quote.trim().slice(0, 300) : null;
  // The quote must be in the source (its first 120 characters, normalized).
  const quoted = quote && normalize(sourceText).includes(normalize(quote).slice(0, 120));
  let mode = MODES.includes(raw?.mode) ? raw.mode : 'not_stated';
  let wording = Array.isArray(raw?.wording) ? [...new Set(raw.wording.filter((word) => WORDING.includes(word)))] : [];
  if (!quoted) {
    mode = 'not_stated';
    wording = [];
  }
  // The model often quotes the "Location: Remote" header for remote from
  // anywhere (Camunda, 2026-12-07): the source's own anywhere sentence is used
  // instead, when there is one.
  if (mode === 'remote_anywhere' && !ANYWHERE.test(quote)) {
    const sentence = String(sourceText || '').match(ANYWHERE_SENTENCE);
    if (sentence) quote = sentence[0].trim().slice(0, 300);
    else mode = 'not_stated';
  }
  const place = mode === 'not_stated' || mode === 'remote_anywhere' ? null : typeof raw?.place === 'string' && raw.place.trim() ? raw.place.trim().slice(0, 80) : null;
  const evidence = quoted && (mode !== 'not_stated' || wording.length) ? quote : null;
  const travel = travelQuote(sourceText);
  return { mode, place, wording, quote: evidence, travel, delivery: deliveryOptions({ mode, place, wording, region, travel }) };
}

/**
 * Delivery models a dedicated team could use (amzur.com/engagement-models),
 * with the reason. No options: not stated, confirm on the first call.
 * When an offshore / nearshore team is suggested and the posting asks for
 * travel, the reason says so, with the posting's words (user, 2026-12-07).
 * @param {{ mode: string, place?: string | null, wording?: string[], region?: string | null, travel?: string | null }} lead
 * @returns {{ options: ('Onshore' | 'Nearshore' | 'Offshore')[], basis: string }}
 */
function deliveryOptions({ travel = null, ...rest }) {
  const delivery = baseDelivery(rest);
  if (!travel || !delivery.options.some((option) => option !== 'Onshore')) return delivery;
  return { ...delivery, basis: `${delivery.basis} The posting mentions travel (“${travel}”): check the ${delivery.options.includes('Offshore') ? 'offshore' : 'nearshore'} engineer can travel to them or their customers.` };
}

function baseDelivery({ mode, place = null, wording = [], region = null }) {
  const explicit = ['onshore', 'nearshore', 'offshore'].filter((word) => wording.includes(word));
  if (explicit.length) {
    return {
      options: explicit.map((word) => word.charAt(0).toUpperCase() + word.slice(1)),
      basis: `The source asks for ${explicit.join(' / ')} delivery.`,
    };
  }
  const at = place ? ` in ${place}` : '';
  if (mode === 'on_site' || mode === 'hybrid') {
    // IT Staffing is USA and Canada only.
    const staffing = region === 'USA' || region === 'Canada' ? ', or IT Staffing' : '';
    return { options: ['Onshore'], basis: `They want people ${mode === 'hybrid' ? 'in the office part of the week' : 'on site'}${at}: an onshore team${staffing}.` };
  }
  if (mode === 'remote_in_country') return { options: ['Onshore'], basis: `Remote, but only from ${place || 'their own country'}: onshore.` };
  if (mode === 'remote_anywhere') {
    // Remote global is offshore (user, 2026-12-07).
    return wording.includes('time_zone_overlap')
      ? { options: ['Offshore'], basis: 'Remote from anywhere: offshore, with working hours shifted to overlap theirs.' }
      : { options: ['Offshore'], basis: 'Remote from anywhere: an offshore team can do it.' };
  }
  return { options: [], basis: 'Undetermined – further qualification required: the source doesn’t say where the work happens.' };
}

module.exports = { cleanWorkLocation, deliveryOptions, travelQuote, MODES, MODE_LABELS, WORDING, ANYWHERE, ANYWHERE_SENTENCE };
