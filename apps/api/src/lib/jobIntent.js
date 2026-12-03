// The intent line of a job-posting lead (decided 2026-12-03, "intent should be
// clear"): the full job title as the posting gives it, without the company or
// location, and what makes it a lead for its service:
//   IT Staffing      "Hiring QA Automation Engineer" (+ "(contract)")
//   Extended Team    "Hiring Senior Software Engineer (Python) · 9 open IT roles"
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

const CONTRACT = /\b(contract(-to-hire)?|contractor|c2h|fixed[- ]term|temporary|freelance)\b/i;

/**
 * @param {{ title: string, company?: string, lob: string, itRoles?: number | null }} job
 * @returns {string}
 */
function hiringIntent({ title, company = '', lob, itRoles = null }) {
  const job = cleanJobTitle(title, company) || 'IT roles';
  const contract = lob === 'Staffing' && CONTRACT.test(job) ? '' : lob === 'Staffing' && CONTRACT.test(String(title || '')) ? ' (contract)' : '';
  const roles = typeof itRoles === 'number' && itRoles >= (lob === 'Extended' || lob === 'Offshore' ? 2 : 3) ? ` · ${itRoles} open IT roles` : '';
  return `Hiring ${job}${contract}${roles}`;
}

module.exports = { cleanJobTitle, hiringIntent };
