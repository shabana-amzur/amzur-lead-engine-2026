// A job posting is a hiring signal, not a requirement (decided 2026-12-03):
// it is only an IT Staffing or Extended Team lead. Job-posting leads saved
// under ERP, Cloud, AI, Process Automation or another service are refiled:
// an IT role moves to Extended Team (3+ open IT roles on the company's job
// board) or IT Staffing; a non-IT role (Production Planner, Procurement
// Manager) is moved to Not relevant. Leads added by hand are left alone.
// Lists the changes; --save applies them.
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
// Leads the team is working on (verified, followed up) are never deleted here (2026-12-07).
const { isWorkedOn } = require('../src/lib/followUp');
const { markedNotRelevant, moveToNotRelevant, restoredByTeam } = require('../src/lib/notRelevant');
const { jobBoardOf } = require(path.join(__dirname, '..', 'src', 'lib', 'jobBoard.js'));
const { isItRole } = require(path.join(__dirname, '..', 'src', 'lib', 'staffing.js'));
const { HIRING_LOBS } = require(path.join(__dirname, '..', 'src', 'lib', 'searchValidation.js'));
// NetSuite jobs are NetSuite ERP leads (scripts/backfill-netsuite-hiring.js).
const { NETSUITE_TITLE } = require(path.join(__dirname, '..', 'src', 'lib', 'netsuiteHiring.js'));

const save = process.argv.includes('--save');
const prisma = new PrismaClient();

// "Job Application for Cloud Engineer at CI Azumano" -> "Cloud Engineer"
// (older leads have no sourceTitle: the job page heading, else "Hiring X · 3 open IT roles").
const jobTitle = (lead) =>
  String(lead.signals?.sourceTitle || lead.signals?.requirement?.headline || String(lead.intentSignal || '').replace(/^hiring (for )?/i, '').split(' · ')[0])
    .replace(/^job application for /i, '')
    .replace(/ at [^|]+$/i, '')
    .replace(/\s*\|.*$/, '')
    .replace(new RegExp(`^${(lead.companyName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*-\\s*`, 'i'), '')
    .trim();

async function main() {
  const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, lob: true, intentSignal: true, signals: true } });
  const refile = [];
  const remove = [];
  for (const lead of leads) {
    const s = lead.signals || {};
    if (!jobBoardOf(s.tavilyUrl) || s.addedManually || isWorkedOn(lead) || markedNotRelevant(lead) || restoredByTeam(lead) || s.leadType === 'inbound_form' || HIRING_LOBS.has(lead.lob)) continue;
    const title = jobTitle(lead);
    if (NETSUITE_TITLE.test(title)) continue;
    // Judged on the job title alone: an ERP-heavy job text doesn't make a planner an IT role.
    if (isItRole(title)) refile.push({ lead, title, lob: (s.openItRoles?.itRoles || 0) >= 3 ? 'Extended' : 'Staffing' });
    else remove.push({ lead, title });
  }
  console.log(`Refile (${refile.length}):`);
  for (const r of refile) console.log(`  ${r.lead.lob} -> ${r.lob} | ${r.lead.companyName} | ${r.title}`);
  console.log(`To Not relevant, not an IT role (${remove.length}):`);
  for (const r of remove) console.log(`  ${r.lead.lob} | ${r.lead.companyName} | ${r.title}`);
  if (!save) return console.log('\nNothing changed (run with --save to apply).');
  for (const r of refile) await prisma.lead.update({ where: { id: r.lead.id }, data: { lob: r.lob } });
  for (const r of remove) await moveToNotRelevant(prisma, r.lead, `The job is not an IT role (${r.title})`);
  console.log(`\nRefiled ${refile.length}, moved ${remove.length} to Not relevant.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
