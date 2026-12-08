// Job postings that say the company won't work with outside staffing or
// recruiting firms (user, 2026-12-08: "If LeoLabs is not eligible dont fetch
// this kind of leads"). Amzur's IT Staffing / Extended Team offer is exactly
// that, so these postings aren't leads. Only explicit refusals count:
//   LeoLabs   "does not engage external staffing agencies or third-party recruiting firms"
//   Yes Energy "we are not open to external recruiting partnerships"
//   Proconex  "we are not interested in working on a corp-to-corp basis with other companies"
// The common footer "we don't accept / won't pay fees for unsolicited resumes"
// (EnergyHub, Camunda, Armada) still leaves room for an agreed partner, so it
// doesn't count. CommonJS so scripts and tests can use it.

const NO_AGENCIES = new RegExp(
  [
    // "does not engage / work with / use external staffing agencies"
    String.raw`\b(does not|do not|doesn['’]t|don['’]t|will not|won['’]t|never) (engage|work with|use|partner with|utili[sz]e) (any )?(external |outside |third[- ]party )?(staffing|recruiting|recruitment|search|placement) (agenc(y|ies)|firms?|vendors?|partners?|companies)\b`,
    // "not open to external recruiting partnerships", "not accepting agencies"
    String.raw`\bnot (open to|accepting|working with|interested in working with) (external |outside |third[- ]party )?(recruiting|recruitment|staffing|agency) (partnerships?|partners|agenc(y|ies)|firms)\b`,
    String.raw`\bnot (open to|accepting|working with) (third[- ]party |staffing |recruitment |recruiting )?agenc(y|ies)\b`,
    String.raw`\bno (third[- ]party |staffing |recruitment |recruiting )?agencies( please)?\b`,
    // "not interested in working on a corp-to-corp basis"; "no C2C"
    String.raw`\bnot (interested in|open to|accepting|considering) (working (on|in) an? )?(corp[- ]to[- ]corp|c2c)\b`,
    String.raw`\bno (corp[- ]to[- ]corp|c2c)\b`,
    String.raw`\b(corp[- ]to[- ]corp|c2c) (candidates |arrangements )?(is |are |will )?not (be )?(accepted|considered|allowed|available)\b`,
    String.raw`\bprincipals only\b`,
  ].join('|'),
  'i'
);

/** The posting's own words refusing outside staffing / recruiting firms, or null. */
function noAgencyNotice(text) {
  const value = String(text || '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const match = value.match(NO_AGENCIES);
  if (!match) return null;
  // The sentence it's in.
  const start = Math.max(value.lastIndexOf('. ', match.index) + 2, match.index - 160, 0);
  const endAt = value.indexOf('.', match.index + match[0].length);
  return value.slice(start, endAt === -1 ? match.index + match[0].length + 80 : endAt + 1).trim();
}

module.exports = { noAgencyNotice };
