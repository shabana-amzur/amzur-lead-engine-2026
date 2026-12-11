// RFPs, RFQs, RFIs and tenders are not collected any more (user, 2026-12-11:
// "we have to stop RFPs completely"). The RFP searches and the SAM.gov feed
// were removed from the scan; this catches an RFP that still turns up in
// another search (news, LinkedIn). CommonJS so scripts and tests can use it.

const RFP_WORDS = new RegExp(
  [
    '\\b(rfps?|rfqs?|rfis?|rfx|itbs?)\\b',
    '\\brequests? for (proposals?|quotes?|quotations?|qualifications|information)\\b',
    '\\binvitations? (to|for) (tender|bid)s?\\b',
    '\\b(tenders?|tendering)\\b(?!\\s+offers?)', // not "tender offer" (acquisitions)
    '\\bsolicitations?\\b',
    '\\bsealed bids?\\b',
    '\\b(seeks|seeking|invites|inviting) (proposals|bids)\\b',
    '\\bproposals (are )?due\\b',
    '\\bbid (notice|opportunity|opportunities)\\b',
  ].join('|'),
  'i'
);

/** Why this text reads as an RFP / tender, or null. */
function rfpReason(text) {
  const match = String(text || '').match(RFP_WORDS);
  return match ? `RFP / tender ("${match[0]}"): RFPs are no longer collected` : null;
}

module.exports = { rfpReason };
