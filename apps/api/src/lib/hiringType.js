// How a company is filling a technical role (user, 2026-12-11, "Refine IT
// Staffing Opportunity Qualification Logic"): a contract job is NOT by itself
// an IT Staffing opportunity. Direct contract hiring (the company employs the
// contractor: benefits, "employee of", W-2 with the company) is not the same as
// looking for an outside staffing vendor (staffing agencies welcome, C2C,
// staff augmentation, through our MSP / vendor partners).
//
//   Direct Permanent   full-time role
//   Direct Contract    contract role the company employs itself
//   External Staffing  the posting asks for / accepts staffing vendors
//   Unclear            contract role, vendor intent unverified
//                      (shown as "Potential IT Staffing – Vendor Intent Unverified")
//
// Rules: contract duration, hourly pay or the word "contract" never decide the
// type; benefits support "direct" but don't decide it alone when a vendor
// signal is there; no benefits doesn't mean vendor. Applying on the company's
// own careers site is noted as supporting evidence only (every job we find is
// on one). Work arrangement (remote / hybrid / on-site) is judged elsewhere.
//
// Reference cases (2026-12-11): Sony Interactive Entertainment's 12-month
// contract "eligible for benefit offerings that include medical, dental, and
// vision" → Direct Contract; ITF Therapeutics' "6-month contract, with the
// possibility of extension", no benefits, no vendor wording → Unclear (its
// "Vendor & Managed Service Provider Management" is a duty of the job, not a
// request for vendors). CommonJS so scripts and tests can use it.

const BENEFITS = [
  ['Medical', /\bmedical(,? (dental|vision))*,? (and |& )?(dental|vision)\b|\bmedical (insurance|benefits?|coverage|plans?)\b|\bhealth (insurance|benefits|coverage|plans?)\b/i],
  ['Dental', /\bdental\b(?! (hygien|assistant|office|practice|clinic))/i],
  ['Vision', /\b(dental|medical),? (and |& )?vision\b|\bvision (insurance|benefits?|coverage|plans?)\b/i],
  ['401(k) / retirement', /\b401\s?\(?k\)?|\b(retirement|pension) (plan|savings|benefits?|contributions?)\b/i],
  ['Paid time off', /\b(paid time off|pto|paid (sick )?leave|paid holidays|vacation (days|time))\b/i],
  ['Life / disability insurance', /\b(life|disability) insurance\b/i],
  ['Parental leave', /\b(parental|maternity|paternity) leave\b/i],
  // Added 2026-12-13 (user's job-posting pointers: "Employee stock options").
  ['Stock options / equity', /\b(stock options?|employee stock (purchase|ownership)( plan)?|espp|rsus?|equity (grants?|packages?|compensation|awards?)|(meaningful|competitive|generous) equity)\b/i],
  ['Benefits eligibility', /\b(eligible|eligibility) for (our |the |company |full |a )?(comprehensive )?(benefits?|benefit offerings|medical)\b|\bbenefit offerings\b|\bbenefits (package|program)\b/i],
];
// "Contractors are not eligible for benefits": no benefits (doesn't mean vendor).
const NO_BENEFITS = /\b(not eligible for (company |our |any |employee )?(benefits|benefit)|no (employee )?benefits|benefits (are )?not (offered|provided|available|included))\b/i;

const DIRECT = [
  ['Employed by the company', /\b(temporary|fixed[- ]term|contract|seasonal) employees? of\b|\b(you will be|will be|are) (employed|hired) (directly )?by (the company|us|our company)\b|\bemployed directly\b|\bhired directly\b/i],
  ['On the company payroll', /\b(on our payroll|our (own )?payroll|company payroll)\b/i],
  ['W-2 with the company', /\bw-?2 (employee|position|basis|only|contract(or)?)\b|\bas a w-?2\b/i],
  // "Direct hire only", "must be a direct employee", "full-time permanent employee" (2026-12-13).
  ['Direct hire only', /\bdirect[- ]hire (only|position|role|opportunity)\b|\bmust be (a )?direct (employee|hire)\b|\b(full[- ]time,? )?permanent employee\b/i],
  ['Fixed-term employment', /\bfixed[- ]term (employment|employee|contract of employment)\b/i],
];

// How the role is filled, not what the job manages ("track vendor performance").
const VENDOR = [
  ['Staffing agencies welcome', /\b(staffing|recruiting|recruitment) (agenc(y|ies)|firms?|vendors?|partners?) (are |is )?(welcome|encouraged|invited|may (apply|submit)|can submit|accepted)\b/i],
  ['C2C accepted', /\b(c2c|corp[- ]to[- ]corp)\b,? (is |are )?(accepted|ok|okay|welcome|available|considered|allowed)\b|\b(w-?2|1099),? (or|and|\/) (c2c|corp[- ]to[- ]corp)\b|\b(c2c|corp[- ]to[- ]corp) (or|and|\/) (w-?2|1099)\b/i],
  ['Staff / resource augmentation', /\b(staff|resource|team|talent|workforce) augmentation\b/i],
  ['Through a staffing / vendor partner', /\b(through|via|by) (one of )?(our|a|an) (staffing|vendor|msp|recruiting|preferred|third[- ]party|workforce|contingent) (partners?|vendors?|agenc(y|ies)|suppliers?|providers?|firms?)\b/i],
  ['MSP / VMS / contingent workforce program', /\b(through|via|by|in) (our|an|the) (msp|vms)\b|\bmsp (program|partner)\b|\bcontingent (workforce|labor|labour) (program|partner|provider|supplier)s?\b|\bvendor management system\b/i],
  ['Vendor submittals', /\b(vendor|supplier|agency)[- ](submitted|submittals?|candidates?)\b|\bvendors? (may|can|should) submit\b|\bsubmit (your )?candidates\b/i],
  ['Third-party contractors accepted', /\bthird[- ]party (contractors?|resources?|vendors?|candidates?) (are |is )?(welcome|accepted|considered|encouraged)\b/i],
  ['Employed through a staffing partner', /\b(employed|engaged|paid|hired) (through|by|via) (a|an|our) (staffing|third[- ]party|vendor|agency|employer of record|eor)\b/i],
];

// The job itself manages vendors / MSPs ("primary point of contact for vendors"):
// a duty of the role, not a sign the role is filled through a vendor.
const VENDOR_DUTY = /\b(vendor|supplier|msp|managed service provider)s?( (and|&) (managed service providers?|msps?|vendors?))? (management|performance|relationships?|governance|oversight)\b|\b(manag(e|ing)|oversee(ing)?|coordinat(e|ing)|partner with|point of contact for|support) (\w+ ){0,2}(vendors?|msps?|managed service providers?|suppliers?)\b/i;

const CONTRACT_TERMS = /\b(\d+\s*(-|to)?\s*(\d+\s*)?[- ]?months?( contract| assignment| engagement)?|contract[- ]to[- ]hire|possib(le|ility of) (extension|conversion)|hourly (rate|pay)|\$\s?\d+(\.\d+)?\s*(-|to)\s*\$?\d+(\.\d+)?\s*\/\s*(hr|hour)|per hour)\b/i;

const LABELS = {
  direct_permanent: 'Direct Permanent',
  direct_contract: 'Direct Contract',
  external_staffing: 'External Staffing',
  unclear: 'Potential IT Staffing – Vendor Intent Unverified',
};

// The sentence a match sits in, trimmed to about 220 characters.
function sentence(text, index, length) {
  const start = Math.max(text.lastIndexOf('. ', index) + 2, index - 140, 0);
  const endAt = text.indexOf('.', index + length);
  const end = Math.min(endAt === -1 ? text.length : endAt + 1, index + length + 140);
  return text.slice(start, end).trim();
}

function found(list, text) {
  const hits = [];
  for (const [label, pattern] of list) {
    const match = pattern.exec(text);
    if (match) hits.push({ label, quote: sentence(text, match.index, match[0].length) });
  }
  return hits;
}

/**
 * @param {{ title?: string, text?: string, contract: boolean, fullTime?: boolean, source?: string }} posting
 *   text: the whole posting; contract: contractPosting() from lib/staffing.js;
 *   source: where it was posted ("Greenhouse job posting").
 * @returns {{ type: string, label: string, confidence: 'high'|'medium'|'low', reason: string,
 *   evidence: string[], benefits: string[], vendorSignals: string[], directSignals: string[] }}
 */
function classifyHiring({ title = '', text = '', contract, source = '' } = {}) {
  const value = `${title}. ${String(text || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')}`;
  // "Not eligible for benefits" isn't a benefit: read benefits without it.
  const benefits = found(BENEFITS, value.replace(new RegExp(NO_BENEFITS.source, 'gi'), ' '));
  const direct = found(DIRECT, value);
  const vendor = found(VENDOR, value);
  const noBenefits = NO_BENEFITS.exec(value);
  const terms = CONTRACT_TERMS.exec(value);
  const vendorDuty = VENDOR_DUTY.exec(value);

  const evidence = [];
  for (const hit of vendor) evidence.push(`Staffing vendor wording (${hit.label}): "${hit.quote}"`);
  for (const hit of direct) evidence.push(`Direct hiring wording (${hit.label}): "${hit.quote}"`);
  if (benefits.length) evidence.push(`Employee benefits (${benefits.map((b) => b.label).join(', ')}): "${benefits[0].quote}"`);
  if (noBenefits) evidence.push(`No employee benefits (not proof they use vendors): "${sentence(value, noBenefits.index, noBenefits[0].length)}"`);
  if (vendorDuty && !vendor.length) evidence.push(`Job duty, not a hiring signal (the person hired manages vendors): "${sentence(value, vendorDuty.index, vendorDuty[0].length)}"`);
  if (terms) evidence.push(`Contract terms: "${sentence(value, terms.index, terms[0].length)}"`);
  if (source) evidence.push(`Posted on their own careers site (${source.replace(/ job posting$/i, '')}), so applications go to the company`);

  let type;
  let confidence;
  let reason;
  if (!contract) {
    type = 'direct_permanent';
    confidence = 'high';
    reason = "A full-time job: they're hiring an employee, not a contractor.";
  } else if (vendor.length) {
    type = 'external_staffing';
    confidence = benefits.length || direct.length ? 'medium' : 'high';
    reason = `They fill this role through staffing vendors (${vendor.map((v) => v.label.toLowerCase()).join(', ')}).${
      benefits.length || direct.length ? ' The posting also mentions employee benefits or direct employment, so check with them.' : ''
    }`;
  } else if (benefits.length || direct.length) {
    type = 'direct_contract';
    confidence = benefits.length && direct.length ? 'high' : 'medium';
    const what = [direct.length ? direct.map((d) => d.label.toLowerCase()).join(', ') : '', benefits.length ? `benefits (${benefits.map((b) => b.label).join(', ')})` : '']
      .filter(Boolean)
      .join('; ');
    reason = `They hire this contractor themselves (${what}). No sign they use staffing vendors, so this isn't a confirmed staffing opportunity.`;
  } else {
    type = 'unclear';
    confidence = 'low';
    reason = "A contract role, but the posting doesn't say whether they hire contractors themselves or through staffing vendors.";
    if (vendorDuty) reason += " Its vendor mentions are about the job itself: the person hired will manage the company's vendors.";
  }

  return {
    type,
    label: LABELS[type],
    confidence,
    reason,
    evidence,
    benefits: benefits.map((b) => b.label),
    vendorSignals: vendor.map((v) => v.label),
    directSignals: direct.map((d) => d.label),
  };
}

module.exports = { classifyHiring, HIRING_TYPE_LABELS: LABELS };
