// Job postings that need a US security clearance (user, 2026-12-09, after
// P-1 AI's Forward Deployed Engineer: "Hold an active US security clearance or
// be eligible to obtain one"): not leads. Only a security clearance counts, not
// "customs clearance" or "medical clearance". CommonJS so scripts and tests can use it.

const CLEARANCE = new RegExp(
  [
    String.raw`\b(security|government|federal|dod|secret|top[- ]secret|ts|ts\/sci|sci) clearances?\b`,
    String.raw`\bts\s*\/\s*sci\b`,
    String.raw`\btop[- ]secret\s*(\/|clearance|sci|level|eligib)`,
    String.raw`\b(active|current|existing|obtain|maintain|hold|holding|eligib\w+ (for|to obtain)) (an? )?(active |current )?(u\.?s\.? )?(government )?clearance\b`,
    String.raw`\bclearance (is )?(required|eligible|eligibility)\b`,
    String.raw`\b(full[- ]scope |ci |counterintelligence )?polygraph\b`,
  ].join('|'),
  'i'
);

/** The sentence in a job posting that asks for a US security clearance, or null. */
function clearanceRequirement(text) {
  const value = String(text || '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const match = value.match(CLEARANCE);
  if (!match) return null;
  let start = Math.max(value.lastIndexOf('. ', match.index) + 2, match.index - 160, 0);
  // Start at a word, not mid-word.
  if (start > 0 && value[start - 1] !== ' ') start = value.indexOf(' ', start) + 1;
  const endAt = value.indexOf('.', match.index + match[0].length);
  return value.slice(start, endAt === -1 ? match.index + match[0].length + 80 : endAt + 1).trim();
}

module.exports = { clearanceRequirement };
