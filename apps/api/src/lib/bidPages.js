// Bid-listing pages (Starbridge, BidNet mirrors, Bidscope, LightRFP,
// TenderPipe, NoticeRegistry, Craxy, Cleat, GovBidAlerts...) found by the Exa
// RFP searches (user, 2026-12-10). Their titles rarely name the buyer
// ("Enterprise Resource Planning… – North Carolina RFP, Due Jan 21"), and the
// AI check that would name it has no budget, so the buyer is read from the
// page text: a labelled field ("Buyer", "Issuing organization", "Agency") or
// the notice's own sentence ("Mono County (the County) invites proposals").
// Pages that offer a prime contractor's subcontract (Cleat's "This subcontract
// ... for prime contractors") are not the public body buying, so they are
// skipped. CommonJS so tests can use it.

const NAME = "[A-Z][A-Za-z0-9.&'’,-]*(?:\\s+(?:of|the|and|for|de|du|&|[A-Z0-9][A-Za-z0-9.&'’-]*)){0,9}";

// Labelled fields, most specific first.
const FIELDS = [
  // Starbridge / Craxy: "Buyer Springwater City · ON, CA", "Buyer Pierce County Board of Education Place of performance"
  new RegExp(`\\bBuyer\\s+(${NAME}?)\\s*(?:·|\\||Place of performance|Released|Posted|Location|$)`),
  // TenderPipe: "Issuing organization : Township of King Reference"
  new RegExp(`\\bIssuing (?:organi[sz]ation|agency|entity)\\s*:\\s*(${NAME}?)\\s+(?:Reference|Tender|Location|Posted|Published|Type)\\b`),
  // NoticeRegistry: "Agency Southeast Delco School District How to bid"
  new RegExp(`\\bAgency\\s+(?:[A-Z][a-z]+\\s+→\\s+)?(${NAME}?)\\s+(?:How to bid|NAICS|Place of Performance|Agency contact|Location)\\b`),
  // Bidscope: "## Mono County General Status: Open"
  // ("## Tarrant County > Human Resources General Status": the first part is the buyer)
  new RegExp(`##\\s+(${NAME}?)\\s+(?:>[^#]{0,80}?)?General Status:`),
];
// "Mono County (the County) invites proposals", "The City of Reno is seeking",
// "Southeast Delco School District is requesting proposals".
const SENTENCE = new RegExp(
  `(?:^|[.!?#\\-]\\s+|\\s)((?:The\\s+)?${NAME}?)\\s*(?:\\([^)]{1,40}\\)\\s*)?(?:is seeking|seeks|invites|is inviting|is requesting|requests|is soliciting|solicits|is accepting|is tendering)\\b`
);
// A name has to look like an organisation, not a phrase from the page.
const ORGANISATION =
  /\b(city|county|town|township|village|borough|state|commonwealth|department|board|district|schools?|university|college|authority|commission|agency|corporation|office|council|bureau|administration|institute|hospital|health|library|port|transit|utilit(y|ies)|water|housing|services?|government|parish|tribe|nation|alliance)\b/i;
const NOT_A_NAME = /^(the )?(county|city|town|state|agency|department|district|buyer|vendor|contractor|proposer|offeror|owner)$/i;
// Cleat also words them "This scope was carved out of <the prime solicitation>".
const PRIME_SUBCONTRACT = /\bsubcontract\b.{0,400}?\bprime contractors?\b|\bscope was carved out of\b/i;

/** Tidy a captured name: "Purchasing & Contracting Department of City of San Diego" -> "City of San Diego". */
function tidy(name) {
  let value = String(name || '').replace(/\s+/g, ' ').replace(/[,·|]+$/, '').trim();
  // Page headings run into the name ("Summary Mono County", "What The Town of
  // Gibbons"), and so do the words before a sentence's subject ("... Support
  // Services The U.S. Department of the Navy"): keep from the last "The".
  value = value.replace(/^(Summary|Description|Overview|Details|What|Who|At a glance)\s+/i, '');
  value = value.replace(/^.*\s(?=The\s)/, '');
  value = value.replace(/^The\s+/i, '');
  value = value.replace(/^(Purchasing|Procurement|Contracting)(\s*(&|and)\s*\w+)?\s+(Department|Division|Office)\s+of\s+(the\s+)?/i, '');
  return value;
}

/**
 * The public body or company that issued a bid-listing page's RFP, or null.
 * @param {string} text the page text
 * @returns {string|null}
 */
function buyerFromBidPage(text) {
  const value = String(text || '').replace(/\s+/g, ' ');
  if (!value || PRIME_SUBCONTRACT.test(value)) return null;
  for (const pattern of [...FIELDS, SENTENCE]) {
    const match = value.match(pattern);
    const name = match && tidy(match[1]);
    if (name && name.length >= 4 && name.length <= 90 && ORGANISATION.test(name) && !NOT_A_NAME.test(name)) return name;
  }
  return null;
}

/** True for a page offering a prime contractor's subcontract rather than the buyer's own RFP. */
const isPrimeSubcontract = (text) => PRIME_SUBCONTRACT.test(String(text || '').replace(/\s+/g, ' '));

module.exports = { buyerFromBidPage, isPrimeSubcontract };
