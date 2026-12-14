// Scan records (ScanRun): telling the hourly Amzur-job-search run from the scans.
// CommonJS so routes, scripts and tests can use it.
const RUNNING_MS = 5 * 60000; // a run not finished after this has crashed

/** A record of the hourly job search (lib/amzurJobSearch.js), not of a scan. */
const isJobSearch = (scan) => !!(scan && scan.sources && scan.sources.__mode === 'jobs');

/** Whether an hourly job search is reading the boards right now. */
async function jobSearchRunning(prisma, now = Date.now()) {
  const open = await prisma.scanRun.findMany({ where: { completedAt: null, startedAt: { gte: new Date(now - RUNNING_MS) } } });
  return open.some(isJobSearch);
}

module.exports = { isJobSearch, jobSearchRunning };
