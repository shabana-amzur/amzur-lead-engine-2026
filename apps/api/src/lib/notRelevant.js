// Leads marked "Not relevant" on the dashboard (workflow status not_relevant,
// with a reason), by the team or by the automatic cleanups. The cleanups keep
// them, so they stay in the "Not relevant" list and its reasons stay in the
// search performance counts (user, 2026-12-05). They are already left out of
// every other list.
//
// The cleanups no longer delete a lead that stops qualifying: they move it here
// with the reason (user, 2026-12-14, after Kinshu Kumar's lead disappeared:
// "instead of removing any lead like that in clean up, you can keep them in not
// relevant list with reason"). Still deleted: extra copies of the same company
// (scripts/dedupe-leads.js) and leads that only got too old
// (scripts/remove-hidden-leads.js).
const CLEANUP_BY = 'Automatic cleanup';

function markedNotRelevant(lead) {
  return lead?.signals?.workflow?.status === 'not_relevant';
}

/** "post deleted on LinkedIn" -> "Post deleted on LinkedIn." */
function asSentence(reason) {
  const text = String(reason || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'No longer fits the dashboard rules.';
  const start = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(start) ? start : `${start}.`;
}

/**
 * The signals of a lead moved to Not relevant by a cleanup: the same workflow
 * fields and activity entry as the dashboard's "Not relevant" button, plus
 * workflow.cleanup, which says a cleanup did it.
 * @param {object} signals
 * @param {string} reason
 * @param {{ expired?: boolean, now?: Date }} [options] expired: only this posting
 *   ended (job closed, post deleted), so scans may find the company again.
 */
function notRelevantSignals(signals, reason, { expired = false, now = new Date() } = {}) {
  const at = now.toISOString();
  const s = signals && typeof signals === 'object' ? signals : {};
  const workflow = { status: 'new', ...(s.workflow || {}) };
  const text = asSentence(reason).slice(0, 2000);
  const entry = { type: 'status', detail: `Status: ${String(workflow.status).replace('_', ' ')} → not relevant (${text}) by ${CLEANUP_BY}`, by: CLEANUP_BY, at };
  return {
    ...s,
    workflow: {
      ...workflow,
      status: 'not_relevant',
      notRelevantReason: text,
      notRelevantReasonBy: null,
      notRelevantReasonByEmail: null,
      notRelevantReasonAt: null,
      notRelevantBy: CLEANUP_BY,
      notRelevantByEmail: null,
      notRelevantAt: at,
      updatedAt: at,
      cleanup: { at, reason: text, expired },
    },
    activity: [...(Array.isArray(s.activity) ? s.activity : []), entry].slice(-200),
  };
}

/** Move a lead to Not relevant with the reason. Returns false if it's gone or already there. */
async function moveToNotRelevant(prisma, lead, reason, options = {}) {
  // Read again: cleanups can take minutes, and the team may have changed the lead meanwhile.
  const current = await prisma.lead.findUnique({ where: { id: lead.id }, select: { signals: true } });
  if (!current || markedNotRelevant(current)) return false;
  await prisma.lead.update({ where: { id: lead.id }, data: { signals: notRelevantSignals(current.signals, reason, options) } });
  return true;
}

/** The team moved it back after a cleanup had marked it: the team's word wins, cleanups leave it alone. */
function restoredByTeam(lead) {
  const w = lead?.signals?.workflow;
  return !!(w && w.cleanup && w.status !== 'not_relevant');
}

/**
 * Marked by a cleanup only because that posting ended, and not judged by the
 * team since: the company itself may come back with a new posting.
 */
function onlyExpired(lead) {
  const w = lead?.signals?.workflow;
  return !!(markedNotRelevant(lead) && w.cleanup && w.cleanup.expired && !w.notRelevantReasonBy);
}

module.exports = { markedNotRelevant, notRelevantSignals, moveToNotRelevant, restoredByTeam, onlyExpired, CLEANUP_BY };
