const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { databaseUrl, sessionDatabaseUrl } = require('../src/lib/databaseUrl');

if (process.env.VERCEL_ENV !== 'production') {
  process.exit(0);
}

// Everything below runs as a child process and reads this address.
const releaseUrl = sessionDatabaseUrl(databaseUrl());
if (releaseUrl) process.env.DATABASE_URL = releaseUrl;
console.log(`Database: ${releaseUrl ? new URL(releaseUrl).hostname : 'not set'}`);

const repositoryRoot = path.resolve(__dirname, '../../..');
const prismaCli = path.join(repositoryRoot, 'node_modules', '.bin', 'prisma');
const schemaPath = path.join(repositoryRoot, 'packages', 'db', 'prisma', 'schema.prisma');

function runPrisma(args) {
  const result = spawnSync(process.execPath, [prismaCli, ...args, '--schema', schemaPath], {
    cwd: repositoryRoot,
    stdio: 'inherit',
  });

  if (result.error) {
    console.error('Failed to start Prisma command:', result.error);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

runPrisma(['generate']);

if (process.env.VERCEL_ENV === 'production') {
  runPrisma(['migrate', 'deploy']);
  const seed = spawnSync(process.execPath, [path.join(__dirname, 'seed-admin.js')], {
    cwd: path.join(repositoryRoot, 'apps', 'api'),
    stdio: 'inherit',
  });

  if (seed.error) {
    console.error('Failed to start admin seed:', seed.error);
    process.exit(1);
  }

  if (seed.status !== 0) {
    process.exit(seed.status ?? 1);
  }

  // Data cleanups. Non-fatal: a failure here shouldn't block the deploy.
  // dedupe-leads runs after remove-invalid-linkedin-leads, which can rename a
  // LinkedIn lead to its author's real name and so create a duplicate.
  // remove-hidden-leads runs last, once the backfills have refreshed dates,
  // regions and open roles: leads that are in no dashboard list are moved to Not
  // relevant with the reason, or deleted when they only got too old.
  // None of these use paid web search: enrich-companies.js (1 search credit
  // per lead) is run by hand only; scans enrich recent leads themselves.
  // The scripts share the leads they read (src/lib/allLeads.js), or each would download all of them.
  const leadsFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'leads-'));
  const env = { ...process.env, LEADS_CACHE_FILE: path.join(leadsFolder, 'leads') };
  for (const script of ['remove-netsuite-providers.js', 'remove-non-buyer-leads.js', 'remove-invalid-linkedin-leads.js', 'dedupe-leads.js', 'remove-vendor-selected-leads.js', 'remove-large-enterprise-leads.js', 'fix-directory-websites.js', 'backfill-industry.js', 'backfill-posted-date.js', 'backfill-geography.js', 'backfill-service-names.js', 'backfill-linkedin-service.js', 'backfill-extended-team.js', 'backfill-open-it-roles.js', 'backfill-job-stack.js', 'backfill-board-work-location.js', 'refresh-delivery-options.js', 'resolve-news-links.js', 'capture-post-snapshots.js', 'remove-hidden-leads.js']) {
    const cleanup = spawnSync(process.execPath, [path.join(__dirname, script)], {
      cwd: path.join(repositoryRoot, 'apps', 'api'),
      env,
      stdio: 'inherit',
    });

    if (cleanup.error || cleanup.status !== 0) {
      console.warn(`${script} did not complete; continuing deploy.`);
    }
  }

  fs.rmSync(leadsFolder, { recursive: true, force: true });

  process.exit(0);
}