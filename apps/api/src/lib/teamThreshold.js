// Extended Team job leads need 3 or more distinct open IT roles. One that drops
// below (recounted by distinct title, or roles closed) becomes an IT Staffing
// lead when it is in the USA, where Amzur offers IT Staffing: one engineer per
// open role, rather than hiding a company with real IT hiring (user,
// 2026-12-08: Sureify, Halcyon and CAIS had 2 roles each). Outside the USA it
// stays Extended Team, flagged below the threshold on the lead page.
// Only a contract posting becomes IT Staffing, which is contract roles only
// (2026-12-10); a full-time one stays Extended Team, flagged below the threshold.
// Leads found by their ad's mention of outside developers (signals.outsideTeam,
// 2026-12-14) stay Extended Team whatever the count.
// Leads added by hand keep the service they were given, and so do leads whose
// own posting isn't one of the counted IT roles (Proconex's hardware "Sr.
// Systems Engineer II"): there is no IT role to staff.
const { roleKey } = require('./distinctRoles');
const { hiringIntent } = require('./jobIntent');
const { staffingPosting, leadPosting } = require('./staffing');

const MIN_TEAM_ROLES = 3;

/** True when the lead's own job (its posting title, cleaned as for the intent) is among the counted IT roles. */
function ownRoleCounted(lead, roles) {
  const s = (lead && lead.signals) || {};
  const title = s.sourceTitle || (s.requirement && s.requirement.headline);
  if (!title) return false;
  const own = hiringIntent({ title, company: lead.companyName || '', lob: 'Staffing' }).match(/^Hiring (.+?)(?:\s*·|$)/);
  if (!own || !Array.isArray(roles)) return false;
  const key = roleKey(own[1]);
  return roles.some((role) => role && roleKey(role.title, role.location) === key);
}

/**
 * True when this Extended Team job lead should become an IT Staffing lead.
 * @param {object} lead the lead (lob, intentSignal, signals)
 * @param {number} itRoles distinct open IT roles
 * @param {{ title: string, location?: string }[]} roles the counted roles
 * @param {{ positions: number } | null} [sameRole] one role for several people: 3+ is a team too (2026-12-13)
 */
function staffingInstead(lead, itRoles, roles, sameRole = null) {
  const s = (lead && lead.signals) || {};
  return (
    lead.lob === 'Extended' &&
    s.leadType !== 'funded_hiring' &&
    !s.addedManually &&
    !s.outsideTeam &&
    s.geography === 'USA' &&
    typeof itRoles === 'number' &&
    itRoles < MIN_TEAM_ROLES &&
    !(sameRole && sameRole.positions >= MIN_TEAM_ROLES) &&
    ownRoleCounted(lead, roles) &&
    staffingPosting(leadPosting(lead))
  );
}

module.exports = { MIN_TEAM_ROLES, staffingInstead };
