// Where a LinkedIn post's author is based, from their public profile. Tried in
// order, stopping at the first answer:
//   1. The country in their profile link (in.linkedin.com/in/... = India). Free.
//   2. Their public profile page, which lists city and country. Free, but
//      LinkedIn sometimes refuses automated visitors (status 999).
//   3. Google (Serper) for the profile: its link carries the country and its
//      snippet sometimes the location. One search credit; only when 1-2 fail.
// A plain www.linkedin.com link says nothing about the country.
// CommonJS so scripts can use it.
const axios = require('axios');
const { searchWeb } = require('./searchProviders');

const TIMEOUT_MS = 12000;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml',
  'Accept-Language': 'en-US,en;q=0.9',
};

/** Profile id from a profile link, e.g. https://in.linkedin.com/in/jane-doe-123/ -> jane-doe-123. */
function profileSlug(url) {
  const slug = (String(url || '').match(/linkedin\.com\/in\/([^/?#]+)/i) || [])[1];
  if (!slug) return null;
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

/** Country code from a country profile link (in.linkedin.com -> IN; uk -> UK), else null. */
function countryFromProfileUrl(url) {
  const match = String(url || '').match(/^https?:\/\/([a-z]{2})\.linkedin\.com\/in\//i);
  return match ? match[1].toUpperCase() : null;
}

// The person's address in the page's schema.org data.
function addressFromPage(html) {
  for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(match[1]);
      const nodes = Array.isArray(data) ? data : data['@graph'] || [data];
      const person = nodes.find((node) => node && node['@type'] === 'Person' && node.address);
      if (person) {
        const { addressCountry, addressLocality } = person.address;
        if (addressCountry || addressLocality) return { country: addressCountry || null, locality: addressLocality || null };
      }
    } catch {
      // not JSON we can read
    }
  }
  return null;
}

// The public profile page. Redirects to a country link (www -> uk.linkedin.com)
// also tell the country, even when that page then refuses us.
async function locationFromProfilePage(slug) {
  let url = `https://www.linkedin.com/in/${encodeURIComponent(slug)}`;
  for (let hop = 0; hop < 4; hop++) {
    const country = countryFromProfileUrl(url);
    if (country) return { country, locality: null, source: 'LinkedIn profile link' };
    let response;
    try {
      response = await axios.get(url, {
        timeout: TIMEOUT_MS,
        headers: HEADERS,
        responseType: 'text',
        maxRedirects: 0,
        validateStatus: () => true,
      });
    } catch {
      return null;
    }
    if (response.status >= 300 && response.status < 400 && response.headers.location) {
      url = new URL(response.headers.location, url).toString();
      continue;
    }
    if (response.status !== 200 || typeof response.data !== 'string') return null;
    const address = addressFromPage(response.data);
    return address ? { ...address, source: 'LinkedIn profile' } : null;
  }
  return null;
}

// Google's listing of the profile. Returns null when no search could be made.
async function locationFromSearch(slug) {
  const { results, provider } = await searchWeb(`site:linkedin.com/in/${slug}`, { maxResults: 5, prefer: 'serper' });
  if (!provider) return null;
  const wanted = slug.toLowerCase();
  const match = results.find((result) => (profileSlug(result.url) || '').toLowerCase() === wanted);
  const country = match ? countryFromProfileUrl(match.url) : null;
  const locality = match ? ((match.content || '').match(/\bLocation:\s*([^·|\n]{2,80}?)\s*(?:·|\||\n|$)/i) || [])[1] || null : null;
  if (country || locality) return { country, locality, source: 'Google listing of the profile' };
  return { country: null, locality: null, source: 'not found' };
}

/**
 * @param {string|null} authorUrl The author's profile link (from the post).
 * @param {{ search?: boolean }} [options] search: false skips the paid Google lookup.
 * @returns {Promise<{ country: string|null, locality: string|null, source: string }|null>}
 *   null when it couldn't be checked right now (try again later);
 *   source 'not found' when it was checked and the profile shows no location.
 */
async function findAuthorLocation(authorUrl, { search = true } = {}) {
  const country = countryFromProfileUrl(authorUrl);
  if (country) return { country, locality: null, source: 'LinkedIn profile link' };
  const slug = profileSlug(authorUrl);
  if (!slug) return null;
  const fromPage = await locationFromProfilePage(slug);
  if (fromPage || !search) return fromPage;
  try {
    return await locationFromSearch(slug);
  } catch {
    return null;
  }
}

module.exports = { findAuthorLocation, countryFromProfileUrl, profileSlug };
