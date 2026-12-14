// Opportunities the team marked Not relevant and later deleted (user,
// 2026-12-11: "delete all the not relevant leads till dec 10", then "yes" to a
// skip list). Scans skip companies and posting links already in the database,
// so without this list a deleted company could come back as new. Stored in
// SignalCheck under prefixed keys ("dismissed:<company key>", "dismissed-url:<link>"),
// so the trigger checks, which key rows by company, can't overwrite them.
// CommonJS so scripts and tests can use it.
const SOURCE = 'dismissed_not_relevant';
const COMPANY = 'dismissed:';
const URL_KEY = 'dismissed-url:';

// The scan's companyKey (services/discoveryEngine.js): "CaseGuard, Inc." -> "caseguard".
const companyKey = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');

/** The SignalCheck rows that remember a deleted lead: one for the company, one for its link. */
function dismissedRows(lead, deletedAt = new Date(), by = '') {
  const w = (lead.signals && lead.signals.workflow) || {};
  const outcome = `Marked Not relevant${w.notRelevantReason ? `: ${w.notRelevantReason}` : ''}; deleted ${deletedAt.toISOString().slice(0, 10)}${by ? ` by ${by}` : ''}`.slice(0, 300);
  const rows = [];
  const key = companyKey(lead.companyName);
  if (key) rows.push({ key: COMPANY + key, source: SOURCE, outcome });
  const url = lead.signals && lead.signals.tavilyUrl;
  if (url) rows.push({ key: URL_KEY + url, source: SOURCE, outcome });
  return rows;
}

/** Remember deleted leads so later scans skip them. Returns the number of new rows stored. */
async function rememberDismissed(prisma, leads, deletedAt = new Date(), by = '') {
  // One write for all of them (one upsert each hung on the live database, 2026-12-11).
  const rows = [...new Map(leads.flatMap((lead) => dismissedRows(lead, deletedAt, by)).map((row) => [row.key, row])).values()];
  if (!rows.length) return 0;
  const { count } = await prisma.signalCheck.createMany({ data: rows, skipDuplicates: true });
  return count;
}

/** The deleted companies (company keys) and posting links that scans skip. */
async function dismissedKeys(prisma) {
  const rows = await prisma.signalCheck.findMany({ where: { source: SOURCE }, select: { key: true } }).catch((error) => {
    // The scan goes on, but a deleted company could come back: say so in its log.
    console.error('Deleted Not relevant companies could not be read, so this scan does not skip them:', error.message);
    return [];
  });
  const companies = new Set();
  const urls = new Set();
  for (const { key } of rows) {
    if (key.startsWith(URL_KEY)) urls.add(key.slice(URL_KEY.length));
    else if (key.startsWith(COMPANY)) companies.add(key.slice(COMPANY.length));
  }
  return { companies, urls };
}

module.exports = { DISMISSED_SOURCE: SOURCE, companyKey, dismissedRows, rememberDismissed, dismissedKeys };
