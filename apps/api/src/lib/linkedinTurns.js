// Which LinkedIn searches (Serper, 1 credit each) a scan runs. The scan looks at
// LinkedIn every 2 hours, but each search takes its turn: the 2-hourly ones
// about twice a day, the daily ones once (user, 2026-12-14: "Let the Linkedin
// run for every 2 hours ... can we reduce the credits").
// Tested that day on 6 searches: "past month" returned the same old posts every
// time and none of the posts from the last 24 hours; "past 24 hours" returned
// 0 to 6 posts, all new. So a search that ran recently asks for the last day
// only, and nothing is missed by running it twice a day instead of 12 times.
// CommonJS so scripts and tests can use it.

const HOUR = 3600000;
// A little under 12 and 24 hours: scans start a few minutes early or late.
const FREQUENT_HOURS = 11.5;
const DAILY_HOURS = 22.5;
// Last ran longer ago than this: ask for the past week, so a gap isn't missed.
const DAY_WINDOW_HOURS = 20;
// Twice-daily 22 + daily 17 = 61 a day: 5 for each of the 12 checks. With room
// for 8 they ran in bunches and 4 or 5 checks a day had nothing to search
// (user, 2026-12-14: nearly every check should search). Since 2026-12-16 there
// are 23 daily (the case-study needs), and the NetSuite consultant search runs
// 4 times a day: 71 a day asked for, 60 run, so the longest-waiting go first
// and a daily search may wait about 27 hours.
// A search can ask to run more often: timesADay (user, 2026-12-16: the NetSuite
// consultant search 4 times a day). Such a search goes first when it is due, so
// it isn't kept waiting behind the others; it uses the same 5 places a check.
const intervalHours = (search) =>
  search.timesADay ? 24 / search.timesADay - 0.5 : search.dailyOnly ? DAILY_HOURS : FREQUENT_HOURS;
const PER_SCAN = Math.max(1, parseInt(process.env.LINKEDIN_SEARCHES_PER_SCAN || '5', 10) || 5);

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
function linkedInTurn(searches, scanRuns, { now = Date.now(), limit = PER_SCAN } = {}) {
  const last = lastRuns(scanRuns);
  return searches
    .map((search) => ({ search, hours: last.has(search.query) ? (now - last.get(search.query)) / HOUR : Infinity }))
    .map((entry) => ({ ...entry, overdue: entry.hours - intervalHours(entry.search) }))
    .filter((entry) => entry.overdue >= 0)
    .sort((a, b) => (!!b.search.timesADay - !!a.search.timesADay) || (a.overdue === b.overdue ? 0 : b.overdue - a.overdue))
    .slice(0, limit)
    .map(({ search, hours }) => ({ ...search, recentDays: hours <= DAY_WINDOW_HOURS ? 1 : 7 }));
}

module.exports = { linkedInTurn, PER_SCAN };
