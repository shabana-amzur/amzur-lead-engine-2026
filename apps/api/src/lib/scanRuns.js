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

/**
 * When the scans since `since` ran, newest first, and their mode: all that
 * deciding the next scan needs. Asked every 10 minutes, so without each scan's
 * full search counts (about 7 KB each).
 */
async function scanTimes(prisma, since) {
  try {
    return await prisma.$queryRaw`select id, "startedAt", "completedAt", jsonb_build_object('__mode', sources->'__mode') as sources
      from "ScanRun" where "startedAt" >= ${since.toISOString().slice(0, 23)}::timestamp order by "startedAt" desc`;
  } catch (error) {
    console.warn('Reading the scan times failed, reading the full records:', error.message);
    return prisma.scanRun.findMany({ where: { startedAt: { gte: since } }, orderBy: { startedAt: 'desc' } });
  }
}

module.exports = { isJobSearch, jobSearchRunning, scanTimes };
