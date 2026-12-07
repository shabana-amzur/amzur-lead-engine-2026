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
  return { mode, place, wording, quote: evidence, delivery: deliveryOptions({ mode, place, wording, region }) };
}

/**
 * Delivery models a dedicated team could use (amzur.com/engagement-models),
 * with the reason. No options: not stated, confirm on the first call.
 * @returns {{ options: ('Onshore' | 'Nearshore' | 'Offshore')[], basis: string }}
 */
function deliveryOptions({ mode, place = null, wording = [], region = null }) {
  const explicit = ['onshore', 'nearshore', 'offshore'].filter((word) => wording.includes(word));
  if (explicit.length) {
    return {
      options: explicit.map((word) => word.charAt(0).toUpperCase() + word.slice(1)),
      basis: `The source asks for ${explicit.join(' / ')} delivery.`,
    };
  }
  const at = place ? ` in ${place}` : '';
  if (mode === 'on_site' || mode === 'hybrid') {
    // IT Staffing is USA only.
    const staffing = region === 'USA' ? ', or IT Staffing' : '';
    return { options: ['Onshore'], basis: `They want people ${mode === 'hybrid' ? 'in the office part of the week' : 'on site'}${at}: an onshore team${staffing}.` };
  }
  if (mode === 'remote_in_country') return { options: ['Onshore'], basis: `Remote, but only from ${place || 'their own country'}: onshore.` };
  if (mode === 'remote_anywhere') {
    return wording.includes('time_zone_overlap')
      ? { options: ['Nearshore', 'Offshore'], basis: 'Remote from anywhere, with working hours that overlap theirs: nearshore fits best; offshore with shifted hours.' }
      : { options: ['Onshore', 'Nearshore', 'Offshore'], basis: 'Remote from anywhere: offshore is possible.' };
  }
  return { options: [], basis: 'Undetermined – further qualification required: the source doesn’t say where the work happens.' };
}

module.exports = { cleanWorkLocation, deliveryOptions, MODES, MODE_LABELS, WORDING, ANYWHERE, ANYWHERE_SENTENCE };
