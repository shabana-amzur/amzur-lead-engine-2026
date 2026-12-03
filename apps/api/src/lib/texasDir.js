// Texas public bodies can buy from Amzur directly, without a full RFP, through
// Amzur's two Texas DIR cooperative contracts (amzur.com/dir-dbits-texas/ and
// amzur.com/dir-it-staffing-texas/):
//   DBITS  DIR-CPO-6247  deliverables-based IT services: application development
//                        and support, upgrades / migration / transformation,
//                        BI, data, automation, IT assessments and IV&V, project
//                        and programme management (priced per statement of work)
//   ITSAC  DIR-CPO-5449  IT staff augmentation
// Eligible buyers: Texas state agencies, cities, counties, school districts,
// universities and other DIR co-op members. So a Texas public body is a lead
// even though other public-sector buyers are not (decided 2026-12-03).
// Federal bodies in Texas (a VA hospital, an Army base) can't buy through DIR.
// CommonJS so scripts and tests can use it.

const DIR_CONTRACTS = 'DBITS DIR-CPO-6247 / ITSAC DIR-CPO-5449';
const { counties: TEXAS_COUNTIES } = require('../config/texas-counties.json');

// Any of Texas's 254 counties ("Hays County"). Only for results of the Texas
// public-body search (its query requires "Texas"): many county names also
// exist in other states, so elsewhere isTexasDirBuyer's shorter list is used.
const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TEXAS_COUNTY = new RegExp(`\\b(${TEXAS_COUNTIES.map(escape).join('|')}) county\\b`, 'i');
const isTexasCountyName = (name) => TEXAS_COUNTY.test(String(name || ''));

// A public body named at the start of a news headline: "Hays County faces ...",
// "Bexar County's voter registration software ...", "City of Round Rock seeks ...",
// "Alamo Heights ISD approves ...". Headlines that don't use a buying verb
// ("issues", "seeks") are missed by the usual headline reader.
const HEADLINE_PUBLIC_BODY =
  /^((?:City|Town|County) of [A-Z][\w.'-]*(?: [A-Z][\w.'-]*){0,2}|[A-Z][\w.'-]*(?: [A-Z][\w.'-]*){0,2} (?:County|ISD|Independent School District))(?=['’]s\b|\b)/;
function publicBodyFromHeadline(title) {
  const match = String(title || '').match(HEADLINE_PUBLIC_BODY);
  if (!match) return null;
  const name = match[1].trim();
  // "Texas County works to ..." means a Texas county, not one named Texas.
  return /^(texas|a|the|one|another|every|each|this) county$/i.test(name) ? null : name;
}

// Texas, its larger cities and counties, and independent school districts
// (ISDs are a Texas form). "Austin" only in public-body names: Austin Peay
// State University is in Tennessee.
const TEXAS =
  /\b(texas|houston|dallas|san antonio|fort worth|el paso|corpus christi|lubbock|laredo|amarillo|brownsville|mcallen|waco|killeen|beaumont|midland|odessa|round rock|college station|denton|frisco|mckinney|plano|sugar land|harris county|bexar county|tarrant county|travis county|collin county|fort bend county|williamson county|hidalgo county|el paso county|(city|county) of austin|austin (isd|energy|community college|independent school district)|independent school district|isd)\b/i;
// The state code, in capitals only ("Houston, TX").
const TX = /\bTX\b/;

const FEDERAL =
  /\b(federal|u\.s\.|united states|us (army|navy|air force|department|government|attorney)|army|navy|air force|marine corps|space force|national guard|pentagon|dod|dhs|nasa|va|veterans affairs|fbi|irs|usda|nih|cdc|fema)\b/i;

/**
 * Whether a public body is in Texas (and not federal), so it can buy through DIR.
 * @param {{ name?: string, title?: string, location?: string }} body
 */
function isTexasDirBuyer({ name = '', title = '', location = '' } = {}) {
  if (FEDERAL.test(name)) return false;
  const text = `${name} ${title} ${location}`;
  return TEXAS.test(text) || TX.test(text);
}

module.exports = { isTexasDirBuyer, isTexasCountyName, publicBodyFromHeadline, DIR_CONTRACTS };
