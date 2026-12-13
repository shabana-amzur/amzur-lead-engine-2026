// Exa reads plain English and takes the sites to search as a domain list; it
// ignores Google's site: / intitle: / OR / -word syntax (user, 2026-12-13: move
// the job-board searches to Exa, Serper as fallback, so their Google wording
// stays the one shown and edited on the Searches page). This turns a Google
// query into an Exa one:
//   site:greenhouse.io OR site:lever.co (intitle:contract OR "contract-to-hire") ("Data Engineer" OR dbt)
//   -> "Contract job posting for a Data Engineer or dbt", on job-boards.greenhouse.io,
//      boards.greenhouse.io, jobs.lever.co
// A LinkedIn search (site:linkedin.com/posts ...) keeps only post links: Exa
// otherwise returns mostly profile pages. CommonJS so scripts and tests can use it.

// Exa matches hosts, not paths: the job-posting hosts of each job-board site.
const HOSTS = {
  'greenhouse.io': ['job-boards.greenhouse.io', 'boards.greenhouse.io'],
  'lever.co': ['jobs.lever.co'],
};

/**
 * @param {string} query a Google-style query, or plain English
 * @returns {{ query: string, includeDomains: string[] | null, postsOnly: boolean }}
 */
function exaSearch(query) {
  const text = String(query || '');
  const sites = [...text.matchAll(/\bsite:([^\s()]+)/gi)].map((m) => m[1].toLowerCase());
  if (!sites.length) return { query: text.trim(), includeDomains: null, postsOnly: false };
  const includeDomains = [...new Set(sites.flatMap((site) => HOSTS[site] || [site.replace(/\/.*$/, '')]))];
  const postsOnly = sites.some((site) => /^(www\.)?linkedin\.com\/posts/.test(site));
  const contract = /\bintitle:contract/i.test(text);
  const rest = text
    .replace(/\bsite:[^\s()]+(\s+OR\b)?/gi, ' ')
    // The contract group (intitle:contract OR "contract-to-hire" ...) becomes the word "Contract".
    .replace(/\([^()]*\bintitle:[^()]*\)/gi, ' ')
    // Exclusions: -"open to work", -hiring
    .replace(/(^|\s)-("[^"]*"|\S+)/g, ' ');
  const terms = [...rest.matchAll(/"([^"]+)"|([^\s()"]+)/g)].map((m) => m[1] || m[2]).filter((term) => !/^(OR|AND)$/.test(term));
  if (postsOnly || includeDomains.every((domain) => /linkedin\.com$/.test(domain))) {
    return { query: terms.join(' '), includeDomains, postsOnly };
  }
  return { query: `${contract ? 'Contract' : 'Open'} job posting for a ${terms.join(' or ')}`, includeDomains, postsOnly };
}

module.exports = { exaSearch };
