// RFPs that ask for money to apply are not opportunities (user, 2026-12-19: "We
// have to consider only those RFPs who are not asking money to apply"): an
// application / bid / tender fee, paid-for RFP documents, or a registration fee
// for bidders. Since 2026-12-21 also a bid bond / bid security every bidder must
// give. Read from the headline, the snippet and the RFP page. Not counted:
// - a performance / payment bond (only the winner gives it, after the award);
// - bid bonds the system being bought has to track ("module to manage bid bonds");
// - the vendor's own price ("proposal fees shall include travel");
// - fees the system being bought has to handle ("collect permit application fees").
// No fee found doesn't prove there is none: it may be stated only in the RFP
// document. Stored as signals.rfp.applicationFee. CommonJS so tests can use it.
const { pageText } = require('./rfpDeadline');

const CURRENCY = '(?:US\\$|CA?\\$|A\\$|\\$|£|€|₦|₹|\\b(?:USD|CAD|AED|EUR|GBP|ZAR|KES|KSh|Kshs?\\.?|NGN|GHS|UGX|TZS|RWF|INR|Rs\\.?))';
const MONEY = new RegExp(`${CURRENCY}\\s?(?!0+(?:\\.0+)?(?![\\d.,]))\\d[\\d,.]*|\\b[1-9][\\d,.]*\\s?(?:US |Canadian )?(?:dollars|euros|pounds|dirhams|shillings|naira|rand|USD|CAD|AED|EUR|GBP|ZAR|KES|NGN)\\b`, 'i');
const NON_REFUNDABLE = /\bnon[- ]?refundable\b/i;

// A fee named after applying.
const NAMED_FEE =
  /\b(application|bid(der)?s?|bidding|tender(ing)?|submission|submittal|participation|entry|(bid|tender|rfp|rfq|proposal|solicitation|bidding|bidder|vendor|supplier) (documents?|package|processing|application|registration|participation|submission)|documents?|rfp|rfq) (fees?|charges?)\b/gi;
// "a non-refundable fee of $100".
const NON_REFUNDABLE_FEE = /\bnon[- ]?refundable\s+([\w-]+ ){0,4}?(fees?|charges?|payment|sum|amount|cheque|check)\b/gi;
// "documents may be purchased for $50", "obtained upon payment of AED 500".
const PAID_DOCUMENTS =
  /\b(bid|tender|rfp|rfq|proposal|solicitation|bidding|contract)?\s*(documents?|packages?|packets?|specifications)\b[^.;]{0,80}?\b(purchased?|obtained|available|collected|issued|bought|acquired|downloaded)\b[^.;]{0,80}?\b(for (a )?(fee|cost|price|payment|charge)? ?(of )?|(up)?on (the )?payment of|at (a|the) (cost|price|charge) of|after (the )?payment of|cost(s|ing)?)/gi;

// Someone applying for the contract is being talked about.
const BIDDING = /\b(bidders?|proposers?|respondents?|offerors?|tenderers?|vendors?|suppliers?|applicants?|bids?|proposals?|tenders?|rfps?|rfqs?|solicitation)\b/i;
const MUST_PAY = /\b((must|shall|required to|will|should) (be )?(pay|paid|accompan\w+|submit\w*|includ\w+|remit\w*)|payable|payment of)\b/i;
// Fees the buyer's own customers pay, handled by the system being bought.
const SYSTEM_FEES = /\b(permits?|permitting|licen[cs](e|es|ing)|inspections?|students?|admissions?|citizens?|residents?|patrons?|constituents?|customers?|court|filing|calculat\w+|collect(s|ing|ion)? (of )?(fees|payments)|online payments?|payment (processing|gateway|portal)|fee schedules?)\b/i;
const GUARANTEE = /\b(bid|proposal|tender|performance|payment) (bond|security|guarantee|guaranty|deposit)s?\b|\bearnest money\b/i;
// A bid bond / bid security asked of every bidder is money to apply too (user,
// 2026-12-21: "skip RFPs with bid bonds too"). Performance and payment bonds
// are not: only the winner gives those, after the award.
const BID_BOND =
  /\b(bid|bidder['’]?s|proposal|proposer['’]?s|tender|tenderer['’]?s|offer|offeror['’]?s|final[- ]offer) (bonds?|security|securities|guarantee|guaranty|deposits?)\b|\bearnest money\b/gi;
const BOND_REQUIRED = /\b(required|requires?|must|shall|accompan\w+|submit\w*|includ\w+|furnish\w*|enclos\w+|provid\w+|payable|in the (amount|sum) of|equal to)\b|\d\s?%|\bpercent\b/i;
const BOND_MAYBE = /\b(may|might) (be )?(required|request\w*)|\bif (requested|required|applicable)\b|\bupon request\b/i;
const BOND_NOT_NEEDED = /^[^.;]{0,40}\b((is|are|will|shall)( be)? not|not|no longer)( be)? (required|necessary|needed|requested)\b|^[^.;]{0,20}\bwaived\b/i;
// Bonds the system being bought handles ("track contractor bid bonds").
const BOND_SYSTEM = /\b(track\w*|manag\w+|module|software|functionality|workflow|records?)\b/i;
const PERCENT = /\b\d+(\.\d+)?\s?(%|percent\b)/i;

/**
 * A bid bond / bid security every bidder must give, as stated in a text.
 * @param {string} clean text with spaces collapsed
 * @returns {{ fee: string, quote: string } | null}
 */
function bidBondInText(clean) {
  for (const match of clean.matchAll(BID_BOND)) {
    const end = match.index + match[0].length;
    const before = clean.slice(Math.max(0, match.index - 160), match.index).split(/[.;!?]\s+(?=[A-Z])/).pop();
    const after = clean.slice(end, end + 160).split(/[.;!?](?:\s|$)/)[0];
    const sentence = `${before}${match[0]}${after}`;
    if (NO_FEE_BEFORE.test(before) || NO_FEE_AFTER.test(after) || BOND_NOT_NEEDED.test(after) || BOND_MAYBE.test(sentence) || BOND_SYSTEM.test(sentence)) continue;
    if (!BOND_REQUIRED.test(sentence) && !MONEY.test(sentence)) continue;
    const near = `${before.slice(-60)}${match[0]}${after.slice(0, 90)}`;
    const amount = near.match(PERCENT) || near.match(MONEY);
    const name = /earnest/i.test(match[0]) ? 'earnest money' : /secur/i.test(match[0]) ? 'bid security' : /guarant/i.test(match[0]) ? 'bid guarantee' : /deposit/i.test(match[0]) ? 'bid deposit' : 'bid bond';
    return { fee: amount ? `${amount[0].replace(/[.,]+$/, '').trim()} ${name}` : name.replace(/^./, (c) => c.toUpperCase()), quote: sentence.trim().slice(0, 240) };
  }
  return null;
}

const NO_FEE_BEFORE = /\b(no|not|without|free of|waiv\w+|never|nor|zero|isn['’]t|aren['’]t)\b[^.;]{0,30}$/i;
const NO_FEE_AFTER = /^\s*(:|is|are|-|–|=|\(s\):?)?\s*(none|n\/?a\b|no\b|not (required|applicable|charged)|nil|free\b|waived|\$?0(\.0+)?(?![\d.,]))/i;

/**
 * A fee bidders have to pay to apply, as stated in a text.
 * @param {string} text
 * @returns {{ fee: string|null, quote: string } | null} fee: the amount, when stated
 */
function feeInText(text) {
  const clean = String(text || '').replace(/\s+/g, ' ');
  for (const pattern of [NAMED_FEE, NON_REFUNDABLE_FEE, PAID_DOCUMENTS]) {
    for (const match of clean.matchAll(pattern)) {
      const end = match.index + match[0].length;
      // The sentence the words are in ("$1.50" and "No. 5" don't end one).
      const before = clean.slice(Math.max(0, match.index - 160), match.index).split(/[.;!?]\s+(?=[A-Z])/).pop();
      const after = clean.slice(end, end + 160).split(/[.;!?](?:\s|$)/)[0];
      const sentence = `${before}${match[0]}${after}`;
      if (NO_FEE_BEFORE.test(before) || NO_FEE_AFTER.test(after) || SYSTEM_FEES.test(sentence) || GUARANTEE.test(sentence)) continue;
      const near = `${before.slice(-60)}${match[0]}${after.slice(0, 90)}`;
      const money = near.match(MONEY);
      if (pattern === PAID_DOCUMENTS) {
        if (!after.slice(0, 40).match(MONEY)) continue;
      } else if (!BIDDING.test(sentence) || !(money || NON_REFUNDABLE.test(near) || MUST_PAY.test(near))) continue;
      return { fee: money ? money[0].replace(/[.,]+$/, '').trim() : null, quote: sentence.trim().slice(0, 240) };
    }
  }
  return bidBondInText(clean);
}

/**
 * The fee an RFP asks for to apply, read from its headline and snippet, else its page.
 * @param {{ url?: string, title?: string, text?: string }} item
 * @returns {Promise<{ fee: string|null, quote: string, from: string } | null>}
 */
async function findRfpFee({ url, title = '', text = '' }) {
  const fromSnippet = feeInText(`${title}. ${text}`);
  if (fromSnippet) return { ...fromSnippet, from: 'Headline / search snippet' };
  // SAM.gov pages are empty without a browser, and federal agencies charge nothing to bid.
  if (/(^|\.)sam\.gov\//i.test(String(url || '').replace(/^https?:\/\//, ''))) return null;
  const fromPage = feeInText(await pageText(url));
  return fromPage ? { ...fromPage, from: 'The RFP page' } : null;
}

module.exports = { feeInText, findRfpFee };
