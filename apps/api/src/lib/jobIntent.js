// The intent line of a job-posting lead (decided 2026-12-03, "intent should be
// clear"): the full job title as the posting gives it, without the company or
// location, and what makes it a lead for its service:
//   IT Staffing      "Hiring QA Automation Engineer" (+ "(contract)")
//   Extended Team    "Hiring 9 IT roles" ("Hiring 23 IT roles (7 FDE)"); the job
//                    title only when the open roles weren't counted
//   NetSuite ERP     lib/netsuiteHiring.js netsuiteIntent()
// Never the wording of the search that found it ("Hiring for process
// automation"), which says nothing about the job and is wrong once a lead is
// refiled. CommonJS so scripts and tests can use it.

/**
 * "Job Application for NetSuite Administrator at Acme", "Acme - NetSuite Developer",
 * "Netsuite Systems Manager | EST United States | Remote" -> the job title.
 */
function cleanJobTitle(title, company = '') {
  let value = String(title || '')
    .replace(/^job application for /i, '')
    .replace(/\s*\|.*$/, '')
    .replace(/\s*(\.{3}|…)\s*$/, '');
  if (company) {
    const name = company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    value = value
      .replace(new RegExp(`^${name}\\s*[-–:]\\s*`, 'i'), '')
      .replace(new RegExp(`\\s+(at|@)\\s+${name}[\\w\\s.,-]*$`, 'i'), '')
      .replace(new RegExp(`\\s*[-–|]\\s*${name}\\s*$`, 'i'), '');
  }
  const cleaned = value
    .replace(/\s+at\s+\w[\w&.,' -]*$/, '')
    // Requisition codes and work-pattern notes: "[AS314]", "(R-00250)", "(Remote, Full-Time)", "Developer 809".
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*\((r-?\d+|req[^)]*|[a-z]{0,3}-?\d{4,}|(remote|hybrid|on-?site|full[- ]time|part[- ]time)[^)]*)\)/gi, '')
    .replace(/\s+\d{3,}\s*$/, '')
    .replace(/\s*[-–,]\s*(remote|hybrid|on-?site)\b.*$/i, '')
    .replace(/,\s*\(/g, ' (')
    .replace(/[\s,;:–-]+$/, '')
    .trim()
    .slice(0, 120);
  // A title cut short in the source ("Senior Software Engineer (Python ...") keeps its bracket closed.
  const open = (cleaned.match(/\(/g) || []).length - (cleaned.match(/\)/g) || []).length;
  return open > 0 ? `${cleaned}${')'.repeat(open)}` : cleaned;
}

// Forward Deployed Engineer titles among a team lead's open roles (user,
// 2026-12-07, Aircall: "we are saying it's an Extended Team lead ... they are
// searching for more FDE roles"): the intent says how many.
const FDE = /\bforward[- ]deployed\b|\bFDE\b/i;

/** How many of the open roles (titles or { title }) are Forward Deployed Engineer roles. */
function fdeRoleCount(roles) {
  return (Array.isArray(roles) ? roles : []).filter((role) => FDE.test(typeof role === 'string' ? role : (role && role.title) || '')).length;
}

const CONTRACT = /\b(contract(-to-hire)?|contractor|c2h|fixed[- ]term|temporary|freelance)\b/i;

/**
 * @param {{ title: string, company?: string, lob: string, itRoles?: number | null, roles?: Array<string | { title: string }>, sameRole?: { title: string, positions: number } | null }} job
 * @returns {string}
 */
function hiringIntent({ title, company = '', lob, itRoles = null, roles = [], sameRole = null }) {
  const job = cleanJobTitle(title, company) || 'IT roles';
  const contract = lob === 'Staffing' && CONTRACT.test(job) ? '' : lob === 'Staffing' && CONTRACT.test(String(title || '')) ? ' (contract)' : '';
  // Extended Team leads are about the team, not one job (user, 2026-12-07:
  // "instead of talking about one role specifically, mention the number of IT
  // roles they are looking for ... only for extended team leads").
  // One role for several people (lib/hiringSignals.js, 2026-12-13): "Hiring 3 × Python Developer".
  if (lob === 'Extended' && sameRole && sameRole.positions >= 3 && !(typeof itRoles === 'number' && itRoles >= 3)) {
    return `Hiring ${sameRole.positions} × ${cleanJobTitle(sameRole.title, company) || sameRole.title}`;
  }
  if (lob === 'Extended' && typeof itRoles === 'number' && itRoles >= 2) {
    const fde = fdeRoleCount(roles);
    return `Hiring ${itRoles} IT roles${fde >= 2 ? ` (${fde} FDE)` : ''}`;
  }
  const open = typeof itRoles === 'number' && itRoles >= (lob === 'Offshore' ? 2 : 3) ? ` · ${itRoles} open IT roles` : '';
  return `Hiring ${job}${contract}${open}`;
}

module.exports = { cleanJobTitle, hiringIntent, fdeRoleCount };
