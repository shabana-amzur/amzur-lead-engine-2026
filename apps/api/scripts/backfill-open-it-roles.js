// Re-count open IT roles on job-posting leads from the company's public
// Greenhouse / Lever / Ashby board, and keep the role titles and the careers
// page link on the lead (signals.openItRoles) so the count can be checked.
// The "· N open IT roles" part of the intent signal is updated to match.
// Only leads without the role list are done, so it runs once per lead; and,
// once, leads whose roles were saved without each posting's link and tech
// stack (added 2026-12-07 for the lead page's "Other IT roles" list), and
// once more to leave out Salesforce roles, judged on the title (2026-12-07:
// Amzur doesn't do Salesforce; counts made since carry salesforceRule 'title'),
// and SAP roles likewise (2026-12-07, sapRule 'title'), and once more to leave
// out security, office network, hardware test and power engineering roles
// (2026-12-08, engineeringRule 'title': Panthalassa's 9 "IT roles" were 2;
// 'jobtext': controls, embedded and hardware Systems Engineers at Thea, Xcimer, Kairos;
// 'manufacturing': controls software, robotics, security leadership, CRM marketing;
// 'healthcare': firmware QA (Eko's medical-device testing);
// 'agency': also reads the posting's refusal of outside staffing firms (agencyNotice).
// signalsRule 'positions-v1' (2026-12-13): estimated positions per role, the same
// role for several people, urgent wording and roles open 90+ days (lib/hiringSignals.js);
// 'positions-v2' adds contract and staffing-vendor role counts (outside help, 2026-12-13); 'positions-v3' leaves out Direct Contract roles
// and flags IT Staffing leads that are also Extended Team prospects (signals.extendedProspect).
// Extended Team job leads in the USA with fewer than 3 distinct IT roles become
// IT Staffing leads (lib/teamThreshold.js, 2026-12-08); they are recounted on
// every run until they do.
// Funded-company leads (signals.leadType 'funded_hiring') are recounted from
// their careers board too, with their skills, services and summary.
// DRY_RUN=1 prints the changes only.
const { PrismaClient } = require('@prisma/client');
const { openItRoles, jobBoardOf, boardJobs } = require('../src/lib/jobBoard');
const { itJobs, skillsFromJobs, servicesForRoles, MIN_FUNDED_IT_ROLES } = require('../src/lib/fundedCompanies');
const { LOB_SERVICES } = require('../src/config/lobServices');
const { hiringIntent } = require('../src/lib/jobIntent');
const { staffingInstead } = require('../src/lib/teamThreshold');
const { extendedProspect } = require('../src/lib/hiringSignals');
const { extendedSoftwareReason } = require('../src/lib/techCompany');
const { isSalesLead } = require('../src/lib/salesLeads');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';
const ROLES_PART = /\s*·\s*\d+ open IT roles?/i;

// The careers board to count: the job posting itself, or a funded company's board.
const boardLink = (s) =>
  jobBoardOf(s.tavilyUrl) ? s.tavilyUrl : s.leadType === 'funded_hiring' && s.openItRoles && jobBoardOf(s.openItRoles.boardUrl) ? s.openItRoles.boardUrl : null;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A funded-company lead's role-based fields, recounted from its careers board. */
async function fundedFields(lead, s, counted) {
  const board = jobBoardOf(boardLink(s));
  const jobs = (await boardJobs(board.kind, board.slug, { withText: true })) || [];
  const it = itJobs(jobs);
  const skills = skillsFromJobs(it);
  const mapped = servicesForRoles(it);
  const { services } = mapped;
  const lob = mapped.lob || lead.lob;
  const serviceNames = services.map((x) => `${LOB_SERVICES[x.lob] || x.lob} (${plural(x.roles, 'role')})`);
  const requirement = s.requirement || {};
  const sections = (requirement.sections || []).filter((x) => !/^(Skills and platforms|Maps to Amzur)/.test(x.title));
  return {
    below: it.length < MIN_FUNDED_IT_ROLES,
    lob,
    intentSignal: (lead.intentSignal || '').replace(/hiring \d+ IT roles?/i, `hiring ${plural(it.length, 'IT role')}`),
    signals: {
      requirement: {
        ...requirement,
        summary: (requirement.summary || '').replace(/has \d+ open IT roles? \(of \d+ jobs\)/, `has ${plural(it.length, 'open IT role')} (of ${jobs.length} jobs)`),
        facts: (requirement.facts || []).map((f) => (f.label === 'Open IT roles' ? { ...f, value: `${it.length} of ${jobs.length} jobs` } : f)),
        sections: [
          ...(skills.length ? [{ title: 'Skills and platforms they hire for', bullets: skills.slice(0, 10).map((x) => `${x.name}: ${plural(x.roles, 'role')}`) }] : []),
          { title: 'Maps to Amzur services', bullets: serviceNames },
          ...sections,
        ],
      },
      whyThisLead: (s.whyThisLead || [])
        .map((line) =>
          /open IT roles? on its/.test(line) ? line.replace(/^\d+ open IT roles?/, plural(it.length, 'open IT role'))
          : /^Hiring for: /.test(line) ? (skills.length ? `Hiring for: ${skills.slice(0, 6).map((x) => x.name).join(', ')}` : null)
          : /^Maps to: /.test(line) ? `Maps to: ${serviceNames.join(', ')}`
          : line
        )
        .filter(Boolean),
    },
  };
}

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, lob: true, intentSignal: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    const roles = s.openItRoles && Array.isArray(s.openItRoles.roles) ? s.openItRoles.roles : null;
    if (!boardLink(s)) return false;
    if (s.openItRoles && staffingInstead(lead, s.openItRoles.itRoles, s.openItRoles.roles, s.openItRoles.sameRole)) return true;
    return !roles || roles.some((role) => !('url' in role)) || s.openItRoles.salesforceRule !== 'title' || s.openItRoles.sapRule !== 'title' || s.openItRoles.engineeringRule !== 'funded-review' || s.openItRoles.countRule !== 'distinct-title' || s.openItRoles.signalsRule !== 'positions-v3';
  });
  let updated = 0;
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (lead) => {
        const s = lead.signals || {};
        const counted = await openItRoles(boardLink(s));
        if (!counted) return; // board gone or unreadable: leave as it was
        if (s.leadType === 'funded_hiring') {
          const funded = await fundedFields(lead, s, counted);
          const before = s.openItRoles ? s.openItRoles.itRoles : '-';
          console.log(`Open IT roles (funded): ${lead.companyName} ${before} -> ${counted.itRoles} of ${counted.totalRoles} | ${funded.intentSignal} | ${funded.lob}${funded.below ? ` | below the ${MIN_FUNDED_IT_ROLES}-role minimum: review` : ''}${dryRun ? ' (DRY RUN)' : ''}`);
          if (dryRun) return;
          await prisma.lead.update({
            where: { id: lead.id },
            data: {
              intentSignal: funded.intentSignal,
              lob: funded.lob,
              recommendedService: LOB_SERVICES[funded.lob] || null,
              signals: { ...s, ...funded.signals, openItRoles: { ...counted, checkedAt: new Date().toISOString() } },
            },
          });
          updated++;
          return;
        }
        // Extended Team job leads: "Hiring 23 IT roles (7 FDE)" (lib/jobIntent.js); others keep the job title.
        const title = s.sourceTitle || (s.requirement && s.requirement.headline);
        // Too few roles for a team: an IT Staffing lead for the posting's own role.
        const toStaffing = !!title && staffingInstead(lead, counted.itRoles, counted.roles, counted.sameRole);
        const teamIntent = lead.lob === 'Extended' && /^Hiring /.test(lead.intentSignal || '') && title;
        const base = (lead.intentSignal || '').replace(ROLES_PART, '');
        const intentSignal = toStaffing
          ? hiringIntent({ title, company: lead.companyName, lob: 'Staffing', itRoles: counted.itRoles, roles: counted.roles })
          : teamIntent
            ? hiringIntent({ title, company: lead.companyName, lob: 'Extended', itRoles: counted.itRoles, roles: counted.roles, sameRole: counted.sameRole })
            : counted.itRoles >= 3 ? `${base} · ${counted.itRoles} open IT roles` : base;
        // IT Staffing companies with a team of IT roles and outside help are also
        // Extended Team prospects (2026-12-13); recomputed on every recount.
        const prospect = lead.lob === 'Staffing' || toStaffing ? extendedProspect(counted, extendedSoftwareReason(lead)) : null;
        const { extendedProspect: _oldProspect, ...rest } = s;
        const before = s.openItRoles ? s.openItRoles.itRoles : '-';
        console.log(`Open IT roles: ${lead.companyName} ${before} -> ${counted.itRoles} of ${counted.totalRoles}, ${counted.salesforceRoles} Salesforce and ${counted.sapRoles} SAP left out (${counted.boardUrl}) | ${intentSignal}${toStaffing ? ' | Extended Team -> IT Staffing (fewer than 3 IT roles)' : ''}${prospect ? ` | also an Extended Team prospect: ${prospect.reason}` : ''}${dryRun ? ' (DRY RUN)' : ''}`);
        if (dryRun) return;
        await prisma.lead.update({
          where: { id: lead.id },
          data: {
            intentSignal,
            ...(toStaffing ? { lob: 'Staffing', recommendedService: LOB_SERVICES.Staffing } : {}),
            signals: {
              ...rest,
              openItRoles: { ...counted, checkedAt: new Date().toISOString() },
              ...(prospect ? { extendedProspect: { ...prospect, checkedAt: new Date().toISOString() } } : {}),
            },
          },
        });
        updated++;
      })
    );
  }
  if (updated) console.log(`Open IT roles: ${updated} leads updated`);
}

main()
  .catch((error) => {
    console.error('Open IT roles backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
