// Which LinkedIn searches (Serper, 1 credit each) a scan runs. The scan looks at
// LinkedIn every 2 hours (12 checks a day). The main searches run 4 times a day,
// about every 6 hours; the narrower ones (twiceADay: case-study needs, Africa,
// e-invoicing, distributors ...) twice (user, 2026-12-16: "Linkedin search should
// run ... 4 times a day", then "go with 130 credits" rather than all 46 four
// times, about 184). 22 x 4 + 24 x 2 = 136 credits a day, about 12 a check.
// Until then: twice a day and once a day, about 60 credits.
// Tested 2026-12-14 on 6 searches: "past month" returned the same old posts every
// time and none of the posts from the last 24 hours; "past 24 hours" returned
// 0 to 6 posts, all new. So a search that ran recently asks for the last day only.
// CommonJS so scripts and tests can use it.

const HOUR = 3600000;
const CHECKS_A_DAY = 12;
const timesADay = (search) => (search.twiceADay ? 2 : 4);
// A little under 6 / 12 hours: scans start a few minutes early or late.
const intervalHours = (search) => 24 / timesADay(search) - 0.5;
// Last ran longer ago than this: ask for the past week, so a gap isn't missed.
const DAY_WINDOW_HOURS = 20;
// Searches a check may run: enough for every search's turns, plus one spare so
// a late check catches up. LINKEDIN_SEARCHES_PER_SCAN overrides it.
const perScan = (searches) =>
  Math.max(1, parseInt(process.env.LINKEDIN_SEARCHES_PER_SCAN || '', 10) || Math.ceil(searches.reduce((sum, s) => sum + timesADay(s), 0) / CHECKS_A_DAY) + 1);

/** When each search last ran, from the scan records' result counts. */
function lastRuns(scanRuns) {
  const last = new Map();
  for (const run of scanRuns) {
    const at = new Date(run.startedAt).getTime();
    for (const query of Object.keys(run.sources || {})) if (!(last.get(query) >= at)) last.set(query, at);
  }
  return last;
}

/**
 * The searches whose turn it is, longest waiting first, each with the window to ask for.
 * @param {object[]} searches LinkedIn searches that run on Serper
 * @param {{ startedAt: Date, sources: object }[]} scanRuns recent completed scans
 */
function linkedInTurn(searches, scanRuns, { now = Date.now(), limit = perScan(searches) } = {}) {
  const last = lastRuns(scanRuns);
  return searches
    .map((search) => ({ search, hours: last.has(search.query) ? (now - last.get(search.query)) / HOUR : Infinity }))
    .map((entry) => ({ ...entry, overdue: entry.hours - intervalHours(entry.search) }))
    .filter((entry) => entry.overdue >= 0)
    .sort((a, b) => (a.overdue === b.overdue ? 0 : b.overdue - a.overdue))
    .slice(0, limit)
    .map(({ search, hours }) => ({ ...search, recentDays: hours <= DAY_WINDOW_HOURS ? 1 : 7 }));
}

module.exports = { linkedInTurn, perScan, timesADay };
