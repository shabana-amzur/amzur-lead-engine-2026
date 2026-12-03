// A job advert on a careers page or job site, found by an RFP / news / web
// search: someone hiring a person, not a buyer inviting vendors (Gamjobs,
// "Head of Department - Fine Art", read as an open RFP on 2026-12-03). Only
// used for RFP, news and announcement results: the job-board searches look
// for job ads on purpose (Greenhouse / Lever links contain /jobs/ too).
// CommonJS so scripts and tests can use it.

// Job sites and aggregators.
const JOB_SITES =
  /(^|\.)(indeed|glassdoor|ziprecruiter|monster|careerbuilder|simplyhired|dice|jooble|naukri|gamjobs|brightermonday|myjobmag|jobberman|bayt|reed|totaljobs|seek|workable|smartrecruiters|workday|myworkdayjobs|icims|jobvite|bamboohr|recruitee|breezy|ashbyhq|wellfound|linkedin\.com\/jobs)\./i;
// Careers / job pages on any site.
const JOB_PATH = /\/(jobs?|careers?|vacanc(y|ies)|job-?openings?|job-?postings?|opportunities\/jobs)(\/|$|\?|-)/i;

/** Why a search result is a job advert, or null. */
function jobAdvertReason(url) {
  let parsed;
  try {
    parsed = new URL(String(url || ''));
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./, '');
  if (JOB_SITES.test(`.${host}.`) || /linkedin\.com$/.test(host) && /^\/jobs\//.test(parsed.pathname)) return `job site (${host})`;
  if (JOB_PATH.test(parsed.pathname)) return 'job advert page';
  return null;
}

module.exports = { jobAdvertReason };
