// Dry run (2026-12-08): what counting distinct job titles instead of postings
// would change. Read-only: no lead is changed. For every saved lead with a
// careers board (job postings and funded companies), counts the IT roles on
// the board today the current way (postings) and the proposed way (distinct
// titles, lib/jobBoard.js distinctRoles), and whether the lead still meets
// its threshold: 3+ IT roles for Extended Team job leads, MIN_FUNDED_IT_ROLES
// for funded companies. Single-role leads (IT Staffing, NetSuite hiring) have
// no threshold; their NetSuite role count is compared too.
//   node scripts/dry-run-distinct-roles.js --env .env.live --out report.csv
const path = require('node:path');
const fs = require('node:fs');
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
require('dotenv').config({ path: opt('--env') || '.env' });
const { PrismaClient } = require('@prisma/client');
const { jobBoardOf, boardJobs, itBoardJobs, distinctRoles } = require('../src/lib/jobBoard');
const { MIN_FUNDED_IT_ROLES } = require('../src/lib/fundedCompanies');
const { NETSUITE_TITLE } = require('../src/lib/netsuiteHiring');
const { shownInMainList } = require('../src/lib/leadVisibility');
const { checkIcp } = require('../src/lib/icp');

const prisma = new PrismaClient();
const boardLink = (s) =>
  jobBoardOf(s.tavilyUrl) ? s.tavilyUrl : s.leadType === 'funded_hiring' && s.openItRoles && jobBoardOf(s.openItRoles.boardUrl) ? s.openItRoles.boardUrl : null;

function thresholdOf(lead) {
  const s = lead.signals || {};
  if (s.leadType === 'funded_hiring') return MIN_FUNDED_IT_ROLES;
  if (lead.lob === 'Extended' || lead.lob === 'Offshore') return 3;
  return null;
}

(async () => {
  const leads = await prisma.lead.findMany();
  const rows = [];
  for (const lead of leads) {
    const s = lead.signals || {};
    const link = boardLink(s);
    if (!link) continue;
    const board = jobBoardOf(link);
    const jobs = await boardJobs(board.kind, board.slug, { withText: true });
    if (!jobs) continue;
    const it = itBoardJobs(jobs);
    const roles = distinctRoles(it);
    const netsuite = jobs.filter((job) => NETSUITE_TITLE.test(job.title || ''));
    const threshold = thresholdOf(lead);
    const shown = shownInMainList(lead, checkIcp(lead));
    rows.push({
      company: lead.companyName,
      lob: lead.lob,
      type: s.leadType || 'job',
      shown,
      saved: s.openItRoles ? s.openItRoles.itRoles : null,
      postings: it.length,
      distinct: roles.length,
      duplicates: it.length - roles.length,
      locations: new Set(it.map((job) => job.location).filter(Boolean)).size,
      netsuitePostings: netsuite.length,
      netsuiteDistinct: distinctRoles(netsuite).length,
      threshold,
      before: threshold == null ? 'n/a' : it.length >= threshold ? 'meets' : 'below',
      after: threshold == null ? 'n/a' : roles.length >= threshold ? 'meets' : 'below',
      repeated: roles.filter((role) => role.postings > 1).map((role) => `${role.title} x${role.postings}`).join('; '),
    });
  }
  rows.sort((a, b) => b.duplicates - a.duplicates || a.company.localeCompare(b.company));
  const columns = ['company', 'lob', 'type', 'shown', 'saved', 'postings', 'distinct', 'duplicates', 'locations', 'netsuitePostings', 'netsuiteDistinct', 'threshold', 'before', 'after', 'repeated'];
  const csv = [columns.join(','), ...rows.map((row) => columns.map((c) => `"${String(row[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const out = opt('--out');
  if (out) fs.writeFileSync(path.resolve(out), csv);
  console.log(JSON.stringify(rows));
  await prisma.$disconnect();
})().catch((error) => { console.error(error); process.exit(1); });
