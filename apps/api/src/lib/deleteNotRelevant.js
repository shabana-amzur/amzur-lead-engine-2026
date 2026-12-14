// Delete leads from the Not relevant list, one or many (user, 2026-12-14:
// "add a select and delete option in not relevant, so that signed in user can
// select the leads and delete in bulk or one at a time"). Only leads still
// marked Not relevant are ever deleted, whatever ids are sent. They go on the
// skip list first (lib/dismissedLeads.js), so scans don't bring them back.
// CommonJS so tests can use it.
const { rememberDismissed } = require('./dismissedLeads');

const MAX_AT_ONCE = 1000;
const NOT_RELEVANT = { signals: { path: ['workflow', 'status'], equals: 'not_relevant' } };

/**
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {unknown} ids
 * @param {string} who the signed-in person
 * @returns {Promise<{ error?: string, deleted?: number, skipped?: number, names?: string[] }>}
 */
async function deleteNotRelevant(prisma, ids, who) {
  const wanted = Array.isArray(ids) ? [...new Set(ids.filter((id) => typeof id === 'string' && id))] : [];
  if (!wanted.length) return { error: 'Select at least one opportunity to delete.' };
  if (wanted.length > MAX_AT_ONCE) return { error: `Delete up to ${MAX_AT_ONCE} at a time.` };
  const leads = await prisma.lead.findMany({ where: { id: { in: wanted }, ...NOT_RELEVANT } });
  if (!leads.length) return { deleted: 0, skipped: wanted.length, names: [] };
  // First, so a failure here deletes nothing.
  await rememberDismissed(prisma, leads, new Date(), who);
  const found = leads.map((lead) => lead.id);
  // One moved back to the dashboard a moment ago stays: the status is checked again.
  const [, , { count }] = await prisma.$transaction([
    prisma.leadSnapshot.deleteMany({ where: { leadId: { in: found } } }),
    // Website visits keep a plain leadId (no foreign key).
    prisma.webVisit.updateMany({ where: { leadId: { in: found } }, data: { leadId: null } }),
    prisma.lead.deleteMany({ where: { id: { in: found }, ...NOT_RELEVANT } }),
  ]);
  return { deleted: count, skipped: wanted.length - count, names: leads.map((lead) => lead.companyName) };
}

module.exports = { deleteNotRelevant, MAX_AT_ONCE };
