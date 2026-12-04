// Sales follow-up on a verified lead: email sent, call scheduled (with whom)
// and the lead's status after contact. Only verified leads carry these; the
// dashboard shows the controls only once a lead is ticked "Verified".
// Stored on signals.workflow next to verified / verifiedBy.

const CALL_PEOPLE = ['Waqas Shabir', 'Bala Nemani', 'Sunil Kodi', 'Shankar Rao Piriya'];
const LEAD_STATUSES = ['cold', 'negative', 'positive', 'closure'];
const FIELDS = ['emailSent', 'callScheduled', 'callWith', 'leadStatus'];

const capitalise = (value) => value.charAt(0).toUpperCase() + value.slice(1);

/** True when the request body changes any follow-up field. */
function hasFollowUp(body) {
  return FIELDS.some((field) => body && body[field] !== undefined);
}

/**
 * Apply follow-up changes from `body` to `workflow` (mutated).
 * Returns { error } or { entries: [type, detail][] } for the activity log.
 * `who` is the signed-in person's name or email.
 */
function applyFollowUp(workflow, body, who) {
  if (!workflow.verified) return { error: 'Verify the lead first: follow-up is only for verified leads.' };
  const now = new Date().toISOString();
  const entries = [];

  if (body.emailSent !== undefined) {
    const sent = body.emailSent === true;
    if (sent !== !!workflow.emailSent) entries.push(['email_sent', sent ? `Email sent (${who})` : `Email sent unticked (${who})`]);
    workflow.emailSent = sent;
    workflow.emailSentAt = sent ? workflow.emailSentAt || now : null;
    workflow.emailSentBy = sent ? workflow.emailSentBy || who : null;
  }

  if (body.callScheduled !== undefined || body.callWith !== undefined) {
    let callWith = body.callWith !== undefined ? String(body.callWith || '').trim().slice(0, 80) || null : workflow.callWith || null;
    // Picking a person ticks "Call scheduled"; unticking clears the person.
    const scheduled = body.callScheduled !== undefined ? body.callScheduled === true : !!workflow.callScheduled || !!callWith;
    if (!scheduled) callWith = null;
    if (scheduled !== !!workflow.callScheduled || callWith !== (workflow.callWith || null)) {
      entries.push(['call_scheduled', scheduled ? `Call scheduled${callWith ? ` with ${callWith}` : ''} (${who})` : `Call scheduled unticked (${who})`]);
    }
    workflow.callScheduled = scheduled;
    workflow.callWith = callWith;
    workflow.callScheduledAt = scheduled ? workflow.callScheduledAt || now : null;
    workflow.callScheduledBy = scheduled ? workflow.callScheduledBy || who : null;
  }

  if (body.leadStatus !== undefined) {
    const status = body.leadStatus ? String(body.leadStatus).toLowerCase() : null;
    if (status && !LEAD_STATUSES.includes(status)) return { error: `leadStatus must be one of ${LEAD_STATUSES.join(', ')}` };
    if (status !== (workflow.leadStatus || null)) {
      entries.push(['lead_status', status ? `Lead status: ${capitalise(status)} (${who})` : `Lead status cleared (${who})`]);
      workflow.leadStatusAt = status ? now : null;
      workflow.leadStatusBy = status ? who : null;
    }
    workflow.leadStatus = status;
  }

  return { entries };
}

module.exports = { CALL_PEOPLE, LEAD_STATUSES, hasFollowUp, applyFollowUp };
