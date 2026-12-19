// Federal RFPs are not pursued (user, 2026-12-19: "Dont scan for federal RFPs
// from now"). The SAM.gov search is paused on the Searches page; this keeps out
// those the other searches find (bid sites, news). State, county, city, school
// and transit RFPs stay. CommonJS so scripts and tests can use it.
const { US_STATES } = require('./geography');

const SAM_GOV = /^(https?:\/\/)?([\w-]+\.)*sam\.gov(\/|$)/i;
const STATE = new RegExp(`\\b(${US_STATES.join('|')}|state of|commonwealth of|county|city of|town of)\\b`, 'i');
// Agencies that are federal whatever else the name says.
const FEDERAL_AGENCY =
  /\b(veterans affairs|indian health service|internal revenue service|comptroller of the currency|social security administration|general services administration|small business administration|federal (highway|aviation|transit|railroad|emergency management|trade|communications|energy regulatory|bureau|reserve|deposit|election|housing finance|motor carrier|student aid|acquisition)\b[\w ]*|bureau of (land management|reclamation|prisons|indian affairs|labor statistics|engraving and printing)|national (institutes? of health|park service|science foundation|archives and records administration|aeronautics and space administration|oceanic and atmospheric administration|weather service)|centers? for (disease control|medicare)[\w &]*|food and drug administration|environmental protection agency|(customs and border|consumer financial) protection( bureau)?|immigration and customs enforcement|transportation security administration|court services and offender supervision agency|fish and wildlife service|forest service|geological survey|census bureau|patent and trademark office|library of congress|smithsonian institution|nuclear regulatory commission|securities and exchange commission|office of personnel management)\b/i;
// "U.S. Department of Labor", "United States Courts", "US Army Corps of Engineers".
const US_PREFIX = /^(the )?(u\.\s?s\.?|US|united states)\s+(of america\b|department|dept|agency|bureau|office|courts?|army|navy|air force|coast guard|marshals?|senate|house|congress|postal|government|customs|citizenship|geological|forest|fish|census|patent|small business|international|agency for)/i;
// Cabinet departments: a state can have one of the same name ("Colorado Department
// of Labor"), so only when no state, county or city is named.
const CABINET =
  /\bdepartment of (the )?(interior|treasury|state|homeland security|housing and urban development|health and human services|defense|energy|commerce|agriculture|labor|justice|education|transportation)\s*$/i;
const ACRONYM = /^(the )?(VA|DHS|HHS|GSA|IRS|NASA|NIH|CDC|FDA|EPA|FEMA|TSA|FBI|USDA|USPS|USAID|FAA|FHWA|NOAA|NSF|SSA|OPM|CMS)\b(?! (Inc|LLC|Group|Solutions))/;

/**
 * A US federal agency, by its name.
 * @param {string} name
 */
function isFederalAgency(name) {
  const value = String(name || '').trim();
  if (/\bcredit union\b/i.test(value)) return false;
  if (US_PREFIX.test(value) || ACRONYM.test(value)) return true;
  if (STATE.test(value)) return false;
  return FEDERAL_AGENCY.test(value) || CABINET.test(value);
}

/** An RFP from a federal agency: a SAM.gov notice, or a federal buyer. */
function isFederalRfp({ name = '', url = '' } = {}) {
  return SAM_GOV.test(String(url || '')) || isFederalAgency(name);
}

/** The same for a saved lead (RFPs and tenders only). */
function leadIsFederalRfp(lead) {
  const s = (lead && lead.signals) || {};
  if (['linkedin_post', 'inbound_form', 'sales_meeting'].includes(s.leadType)) return false;
  if (s.tender?.feed === 'sam-gov') return true;
  const rfp = s.rfp || s.tender || /\b(rfps?|rfqs?|tenders?|solicitations?)\b/i.test(lead.intentSignal || '');
  return !!rfp && isFederalRfp({ name: lead.companyName, url: s.tavilyUrl });
}

module.exports = { isFederalAgency, isFederalRfp, leadIsFederalRfp };
