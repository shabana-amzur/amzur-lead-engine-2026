// A regulator asking the public or an industry for comment or policy input is
// not a purchase (user, 2026-12-09, after "New York Department of Financial
// Services Issues Request for Information on Consumer-Facing Agentic AI",
// reported by a law-firm privacy blog). A regulator's procurement RFI names
// vendors, contractors, proposals or capabilities, so it is kept.
// CommonJS so scripts and tests can use it.

const COMMENT_REQUEST =
  /\b(requests? for (public )?comments?|requests? (public )?comments?|seeks? (public )?comments?|comment period|public consultation|consultation paper|call for (evidence|input|comments?)|(advance )?notices? of proposed rulemaking|proposed rules?|rulemaking|anprm|nprm)\b/i;
const RFI = /\b(requests? for information|RFI)\b/i;
// Financial and federal regulators (acronyms in capitals only).
const ACRONYM_REGULATOR = /\b(NYDFS|DFS|SEC|CFPB|FTC|FCC|FDA|OCC|FDIC|FINRA|NAIC|FinCEN|FCA|ESMA|EBA|EIOPA|PRA)\b/;
const NAMED_REGULATOR =
  /\b(department of financial services|securities and exchange commission|consumer financial protection bureau|federal trade commission|federal communications commission|food and drug administration|office of the comptroller|federal reserve|financial conduct authority|prudential regulation authority|information commissioner|financial regulators?|banking regulators?|insurance regulators?)\b/i;
// Law-firm blogs and legal news cover policy, not procurements.
const LEGAL_PUBLISHER = /\b(inside privacy|insideprivacy|jd ?supra|lexology|national law review|law360|mondaq|law\.com|bloomberg law|consumer finance monitor|inside global tech|covington|wiley rein)\b/i;
// Words of a purchase.
const PROCUREMENT =
  /\b(vendors?|suppliers?|contractors?|offerors?|respondents?|proposals?|bids?|bidders?|sources sought|capabilit(y|ies) statements?|solicitations?|procurement|rfps?|rfqs?|tenders?|statement of work|scope of work)\b/i;

/**
 * Why a result is a regulator's request for comment / policy input, or null.
 * @param {{ title?: string, text?: string, publisher?: string|null }} item
 */
function policyRequestReason({ title = '', text = '', publisher = null } = {}) {
  const value = `${title} ${text}`;
  if (PROCUREMENT.test(value)) return null;
  if (COMMENT_REQUEST.test(value)) return 'a request for public comment, not a purchase';
  const byRegulator = NAMED_REGULATOR.test(title) || ACRONYM_REGULATOR.test(title);
  if (RFI.test(title) && (byRegulator || LEGAL_PUBLISHER.test(String(publisher || '')))) {
    return "a regulator's request for information on policy, not a purchase";
  }
  return null;
}

module.exports = { policyRequestReason };
