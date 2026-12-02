// Which company a website visitor browses from, by the network their IP address
// belongs to (ipapi.is). Office networks are often registered to the company;
// home broadband, mobile data, VPNs and cloud hosts are not, and are kept only
// as a network type so the dashboard can say "not identified".
//
// Privacy: the IP address is used for the lookup and never stored or logged;
// only the organisation (name, website, type) is saved with the visit.
//
// Needs IPAPI_KEY (free account: 1,000 lookups a day, no card). Without it no
// lookups are made. Lookups are capped at IPAPI_DAILY_LIMIT a day (default
// 1,000), and each visitor is looked up at most once a week (see routes/inbound.ts).
// CommonJS so scripts and tests can require it.
const axios = require('axios');
const { reserveUsage } = require('./usageLimit');

const TIMEOUT_MS = 2500;
const DAILY_LIMIT = () => Math.max(0, parseInt(process.env.IPAPI_DAILY_LIMIT || '1000', 10) || 0);

// Network types that name an organisation a person works or studies at.
const IDENTIFIED_TYPES = new Set(['business', 'education', 'government', 'banking']);
// Amzur's own staff browsing the site.
const OWN_DOMAINS = /(^|\.)amzur\.com$/i;

/** The visitor's IP address from the hosting provider's headers (never stored). */
function clientIp(headers) {
  const first = (name) => {
    const value = headers[name];
    return String((Array.isArray(value) ? value[0] : value) || '').split(',')[0].trim();
  };
  return first('x-real-ip') || first('x-forwarded-for') || null;
}

// Private, loopback and link-local addresses belong to nobody.
const isPrivateIp = (ip) =>
  !ip || /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fc|fd|fe80:|::ffff:(10|127|192\.168)\.)/i.test(ip);

const tidyDomain = (domain) =>
  String(domain || '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')
    .trim() || null;

/**
 * The organisation behind an ipapi.is response.
 * @returns {{ orgName: string|null, orgDomain: string|null, orgType: string }}
 *   orgType: business | education | government | banking (identified), or
 *   isp | mobile | hosting | vpn | internal | unknown (not a company to show)
 */
function organisationOf(data) {
  const company = data && typeof data.company === 'object' && data.company ? data.company : {};
  const asn = data && typeof data.asn === 'object' && data.asn ? data.asn : {};
  const orgName = String(company.name || asn.org || '').trim() || null;
  const orgDomain = tidyDomain(company.domain || asn.domain);
  let orgType = String(company.type || asn.type || 'unknown').toLowerCase();
  if (data && (data.is_vpn || data.is_proxy || data.is_tor)) orgType = 'vpn';
  else if (data && data.is_datacenter) orgType = 'hosting';
  else if (data && data.is_mobile) orgType = 'mobile';
  if (orgDomain && OWN_DOMAINS.test(orgDomain)) orgType = 'internal';
  return { orgName, orgDomain, orgType };
}

const isIdentified = (orgType) => IDENTIFIED_TYPES.has(orgType);

// Recent answers per IP, in memory only (so a burst of page views costs one
// lookup); cleared after an hour, never written anywhere.
const recent = new Map();
const RECENT_MS = 60 * 60 * 1000;

/**
 * Look up the organisation an IP address belongs to.
 * @returns {Promise<{ orgName, orgDomain, orgType } | null>} null when no lookup could be made.
 */
async function lookupOrganisation(ip) {
  const key = process.env.IPAPI_KEY;
  if (!key || isPrivateIp(ip)) return null;
  const cached = recent.get(ip);
  if (cached && cached.at > Date.now() - RECENT_MS) return cached.org;
  try {
    if (!(await reserveUsage('ipapi', DAILY_LIMIT(), 'day'))) return null;
    const { data } = await axios.get('https://api.ipapi.is/', { params: { q: ip, key }, timeout: TIMEOUT_MS });
    const org = organisationOf(data);
    if (recent.size > 5000) recent.clear();
    recent.set(ip, { at: Date.now(), org });
    return org;
  } catch (error) {
    console.warn(`Visitor company lookup failed (${error.response?.status || error.message})`);
    return null;
  }
}

module.exports = { clientIp, isPrivateIp, organisationOf, isIdentified, lookupOrganisation };
