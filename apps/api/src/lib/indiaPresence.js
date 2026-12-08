// India presence of a lead's company (user, 2026-12-08: "India presence on
// request only, this we have to do. add a button to check"). Run from the lead
// page, never during scans. Free sources only:
//   - Apollo People Search (no credits): people at the company's confirmed
//     domain whose location is India, in all, with engineering titles,
//     engineering leaders, and sales / support titles;
//   - the company's own job board, when the lead came from one: open roles
//     located in India.
// The category is a reading of that evidence, not a fact: Apollo lists people
// who have profiles, not the real headcount.
// Main use: whether an offshore / extended team pitch fits. A company with its
// own engineers in India can still need project work (AI, cloud, NetSuite).
const { isItRole } = require('./staffing');
const { jobBoardOf, boardJobs } = require('./jobBoard');

const CATEGORIES = {
  A: 'Own India engineering centre',
  B: 'India IT delivery centre',
  C: 'India sales & support office',
  D: 'India business operations office',
  E: 'No confirmed India presence',
  F: 'India presence unverified',
};

const MEANING = {
  A: 'Has its own engineers and engineering leaders in India: an offshore or extended team pitch is weak. Project work (AI, cloud, NetSuite, modernization) can still fit.',
  B: 'Has a technology team in India: an offshore team pitch is weaker. Specialist or project work can still fit.',
  C: 'India staff are mainly sales and support, not engineers: an offshore or extended team pitch can fit.',
  D: 'India staff work in business operations, not engineering: an offshore or extended team pitch can fit.',
  E: 'No sign of staff in India: an offshore or extended team pitch can fit.',
  F: 'Not enough evidence either way: check before pitching an offshore team.',
};

// Indian cities and states job boards use as locations.
const INDIA_PLACE =
  /\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|gurgaon|gurugram|noida|new delhi|delhi|kolkata|ahmedabad|kochi|cochin|trivandrum|thiruvananthapuram|coimbatore|jaipur|chandigarh|mohali|indore|vadodara|nagpur|visakhapatnam|bhubaneswar|mysore|mysuru|karnataka|telangana|maharashtra|tamil nadu|kerala|haryana)\b/i;

const works = (n) => (n === 1 ? 'works' : 'work');

// Thresholds (people Apollo lists in India).
const CENTRE_TECH = 10; // engineers for an engineering centre / delivery centre
const DELIVERY_TECH = 5;
const MIN_PEOPLE = 3; // fewer may be individuals working remotely

/**
 * The category from the counts. Pure, so tests can cover it.
 * @param {{ domain: string|null, people: { total: number, tech: number, leaders: number, sales: number }|null, jobs: { india: number, indiaIt: number }|null }} evidence
 * @returns {{ category: string, reason: string }}
 */
function classify({ domain, people, jobs }) {
  if (!domain) return { category: 'F', reason: 'The company’s website isn’t confirmed, so its staff can’t be looked up.' };
  if (!people) return { category: 'F', reason: 'Apollo couldn’t be searched.' };
  const indiaIt = jobs?.indiaIt || 0;
  if (people.total === 0 && !jobs?.india) return { category: 'E', reason: 'Apollo lists nobody at this company in India, and no open roles there were found.' };
  if (people.total < MIN_PEOPLE && !indiaIt) {
    return { category: 'F', reason: `Apollo lists only ${people.total} ${people.total === 1 ? 'person' : 'people'} in India: they may be individuals working remotely, not an office.` };
  }
  if (people.tech >= CENTRE_TECH && (people.leaders > 0 || indiaIt > 0)) {
    return { category: 'A', reason: `${people.tech} people with engineering titles in India, with ${people.leaders > 0 ? 'engineering leaders there' : 'open IT roles there'}.` };
  }
  if (people.tech >= DELIVERY_TECH || (people.tech > 0 && indiaIt > 0)) {
    return { category: 'B', reason: `${people.tech} people with engineering titles in India${indiaIt ? ` and ${indiaIt} open IT ${indiaIt === 1 ? 'role' : 'roles'} there` : ''}.` };
  }
  const others = Math.max(0, people.total - people.tech);
  if (people.sales > 0 && people.sales >= others * 0.4) {
    return { category: 'C', reason: `Of ${people.total} people in India, ${people.sales} ${works(people.sales)} in sales or support and ${people.tech} in engineering.` };
  }
  return { category: 'D', reason: `Of ${people.total} people in India, ${people.tech} ${works(people.tech)} in engineering; the rest are in other business roles.` };
}

/** Open roles in India on the company's job board, when the lead came from one. */
async function indiaJobs(url) {
  const board = jobBoardOf(url || '');
  if (!board) return null;
  const jobs = await boardJobs(board.kind, board.slug).catch(() => null);
  if (!jobs) return null;
  const india = jobs.filter((job) => INDIA_PLACE.test(job.location || ''));
  const it = india.filter((job) => isItRole(job.title || ''));
  return { india: india.length, indiaIt: it.length, total: jobs.length, titles: it.slice(0, 5).map((job) => `${job.title.trim()} (${job.location})`), board: board.kind };
}

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/**
 * Check one lead.
 * @param {{ domain: string|null, sourceUrl?: string|null }} input
 * @param {{ indiaPeople: (domain: string) => Promise<object> }} deps Apollo's indiaPeople
 */
async function checkIndiaPresence({ domain, sourceUrl }, { indiaPeople }) {
  const [people, jobs] = await Promise.all([domain ? indiaPeople(domain) : null, indiaJobs(sourceUrl)]);
  const { category, reason } = classify({ domain, people, jobs });
  const checkedAt = new Date().toISOString();
  const evidence = [];
  if (people) {
    evidence.push({
      text:
        `${plural(people.total, 'person', 'people')} at ${domain} list India as their location` +
        (people.total ? `: ${people.tech.toLocaleString()} with engineering titles, ${people.leaders.toLocaleString()} engineering leaders, ${people.sales.toLocaleString()} in sales or support.` : '.'),
      examples: [...new Set([...(people.leaderTitles || []), ...(people.techTitles || []), ...(people.exampleTitles || [])])].slice(0, 6),
      source: 'Apollo people search',
    });
  }
  if (jobs) {
    evidence.push({
      text: `${plural(jobs.india, 'open role')} in India on the company's ${jobs.board} job board (${jobs.indiaIt.toLocaleString()} in IT), out of ${jobs.total.toLocaleString()} in all.`,
      examples: jobs.titles,
      source: `${jobs.board} job board`,
      url: sourceUrl,
    });
  }
  return {
    category,
    label: CATEGORIES[category],
    reason,
    meaning: MEANING[category],
    evidence,
    domain: domain || null,
    counts: people ? { total: people.total, tech: people.tech, leaders: people.leaders, sales: people.sales } : null,
    note: 'Apollo lists people who have profiles, not the full headcount: treat the counts as a sign, not an exact number.',
    checkedAt,
  };
}

module.exports = { checkIndiaPresence, classify, CATEGORIES, INDIA_PLACE };
