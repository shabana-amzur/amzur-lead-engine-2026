// Which LinkedIn searches (Serper, 1 credit each) a scan runs. The scan looks at
// LinkedIn every 2 hours, but each search takes its turn: the 2-hourly ones
// about twice a day, the daily ones once (user, 2026-12-14: "Let the Linkedin
// run for every 2 hours ... can we reduce the credits").
// Tested that day on 6 searches: "past month" returned the same old posts every
// time and none of the posts from the last 24 hours; "past 24 hours" returned
// 0 to 6 posts, all new. So a search that ran recently asks for the last day
// only, and nothing is missed by running it twice a day instead of 12 times.
// Scans stop at night (lib/scanHours.js), which leaves about 7 checks, 10 am to
// about 9 pm: a 2-hourly search runs once in the first half of the day and once
// in the second, and the first checks of the morning catch up on the night.
// CommonJS so scripts and tests can use it.

const HOUR = 3600000;
// Half the scanning day, and a little under 24 hours.
const FREQUENT_HOURS = 5.5;
const DAILY_HOURS = 22.5;
// Last ran within 20 hours: ask for the past day. Within 44: the past 2 days
// (tested 2026-12-14: it returned posts 25 and 48 hours old that the past day
// left out). Longer ago: the past week, so a gap isn't missed.
const DAY_WINDOW_HOURS = 20;
const TWO_DAY_WINDOW_HOURS = 44;
// Twice-daily 22 + daily 17 = 61 a day: 9 for each of the 7 checks, so every
// check has some (user, 2026-12-14: nearly every check should search).
const PER_SCAN = Math.max(1, parseInt(process.env.LINKEDIN_SEARCHES_PER_SCAN || '9', 10) || 9);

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
    .map((entry) => ({ ...entry, overdue: entry.hours - (entry.search.dailyOnly ? DAILY_HOURS : FREQUENT_HOURS) }))
    .filter((entry) => entry.overdue >= 0)
    .sort((a, b) => (a.overdue === b.overdue ? 0 : b.overdue - a.overdue))
    .slice(0, limit)
    .map(({ search, hours }) => ({ ...search, recentDays: hours <= DAY_WINDOW_HOURS ? 1 : hours <= TWO_DAY_WINDOW_HOURS ? 2 : 7 }));
}

module.exports = { linkedInTurn, PER_SCAN };
