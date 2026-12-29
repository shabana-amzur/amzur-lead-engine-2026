// Website visits are kept for 30 days (user, 2026-12-29: "lets keep only 30
// days data"). Older ones are deleted by each full scan. An enquiry keeps its
// own details on the lead (signals.inbound); only its older page views go.
// CommonJS so tests can use it.
const VISIT_DAYS = 30;

/** Delete website visits older than VISIT_DAYS. Returns how many. */
async function deleteOldVisits(prisma, now = Date.now()) {
  const { count } = await prisma.webVisit.deleteMany({ where: { createdAt: { lt: new Date(now - VISIT_DAYS * 86400000) } } });
  return count;
}

module.exports = { VISIT_DAYS, deleteOldVisits };
