// The hours automatic scans may run in (user, 2026-12-14: "I dont want any scan
// to be done in the midnight ... if I get any opportunities before 10.30pm I can
// reach out to them"). Outside them the timers and dashboard visits start
// nothing; the admin's "Scan now" button works at any time. The first scan of
// the morning is the day's full scan, so it also finds what appeared overnight.
// The last one starts by 10:15 pm, to be finished before 10:30.
// SCAN_HOURS ("10:00-22:15") is in SCAN_TIMEZONE. CommonJS so tests can use it.

const DEFAULT_HOURS = '10:00-22:15';

/** "10:00-22:15" as minutes after midnight; anything unreadable gives the default. */
function parseHours(text) {
  const match = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$/.exec(text || '');
  if (match) {
    const [h1, m1, h2, m2] = match.slice(1).map(Number);
    const from = h1 * 60 + m1;
    const to = h2 * 60 + m2;
    if (m1 < 60 && m2 < 60 && from < to && to <= 24 * 60) return { from, to };
  }
  return parseHours(DEFAULT_HOURS);
}

/** Whether an automatic scan may start at this moment. */
function withinScanHours(
  date = new Date(),
  { hours = process.env.SCAN_HOURS, timeZone = process.env.SCAN_TIMEZONE || 'Asia/Kolkata' } = {}
) {
  const { from, to } = parseHours(hours);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const value = (type) => Number(parts.find((part) => part.type === type).value);
  const minutes = value('hour') * 60 + value('minute');
  return minutes >= from && minutes <= to;
}

module.exports = { withinScanHours, parseHours };
