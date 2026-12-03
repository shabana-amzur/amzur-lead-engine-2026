// Only leads whose source was posted within this many days are kept and shown.
// Set LEAD_MAX_AGE_DAYS on the API to change it (default 20). Job postings are
// also re-checked and hidden once closed (see lib/jobStatus.js).
const LEAD_MAX_AGE_DAYS = Math.max(1, parseInt(process.env.LEAD_MAX_AGE_DAYS || '20', 10) || 20);
// Leads posted LEAD_MAX_AGE_DAYS to LEAD_ARCHIVE_DAYS (default 30) days ago are
// kept and shown in the dashboard's "Older leads" tab instead of disappearing.
// Scans save finds up to this age. Nothing is deleted for being old.
const LEAD_ARCHIVE_DAYS = Math.max(LEAD_MAX_AGE_DAYS, parseInt(process.env.LEAD_ARCHIVE_DAYS || '30', 10) || 30);

// Hiring needs stay open for weeks (decided 2026-12-02): Extended Team,
// Offshore Extended Team and IT Staffing leads stay in the current list for
// HIRING_MAX_AGE_DAYS (default 45) and in Older leads up to HIRING_ARCHIVE_DAYS
// (default 60). Closed job postings are still hidden (lib/jobStatus.js).
const HIRING_LOBS = new Set(['Extended', 'Offshore', 'Staffing']);
const HIRING_MAX_AGE_DAYS = Math.max(LEAD_MAX_AGE_DAYS, parseInt(process.env.HIRING_MAX_AGE_DAYS || '45', 10) || 45);
const HIRING_ARCHIVE_DAYS = Math.max(HIRING_MAX_AGE_DAYS, parseInt(process.env.HIRING_ARCHIVE_DAYS || '60', 10) || 60);
// NetSuite hiring signals (lib/netsuiteHiring.js) are job postings filed under
// ERP: they get the hiring windows too.
/** Whether a saved lead is a hiring lead (hiring windows apply). */
const isHiringLead = (lead) => HIRING_LOBS.has(lead && lead.lob) || !!(lead && lead.signals && lead.signals.netsuiteHiring);
/** Days a lead of this service stays in the current list. */
const maxAgeFor = (lob, hiring = HIRING_LOBS.has(lob)) => (hiring ? HIRING_MAX_AGE_DAYS : LEAD_MAX_AGE_DAYS);
/** Days a lead of this service is kept and shown at all (current + Older leads). */
const archiveFor = (lob, hiring = HIRING_LOBS.has(lob)) => (hiring ? HIRING_ARCHIVE_DAYS : LEAD_ARCHIVE_DAYS);

const isRecent = (isoDate, days = LEAD_MAX_AGE_DAYS) => {
  if (!isoDate) return false;
  const time = new Date(isoDate).getTime();
  return !Number.isNaN(time) && Date.now() - time <= days * 86400000;
};

// Days since posting (null when unknown).
const ageInDays = (isoDate) => {
  if (!isoDate) return null;
  const time = new Date(isoDate).getTime();
  return Number.isNaN(time) ? null : (Date.now() - time) / 86400000;
};

module.exports = { LEAD_MAX_AGE_DAYS, LEAD_ARCHIVE_DAYS, HIRING_MAX_AGE_DAYS, HIRING_ARCHIVE_DAYS, HIRING_LOBS, isHiringLead, maxAgeFor, archiveFor, isRecent, ageInDays };
