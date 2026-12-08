// Run the eligibility agent (src/lib/eligibilityAgent.js) over saved leads:
// can Amzur apply for / reach out about each one. Scans check up to 20 leads
// each in the time they have left; this catches up on the rest, e.g. the leads
// saved before the agent existed. Uses Claude Sonnet 5.5 (lib/claude.js, a few cents a
// lead), so it is run by hand, not on deploy.
//
//   node scripts/validate-leads.js [--env .env.live] [--limit 100] [--force] [--id <leadId>]
//
// --env    env file with the DATABASE_URL (default .env, the local database)
// --limit  most leads to check (default 100)
// --force  check again leads that already have a verdict
// --id     one lead only (any lead type except website enquiries)
// DRY_RUN=1 lists the leads that would be checked.
// ANTHROPIC_API_KEY comes from the env file, else from .env.
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else out[key] = argv[++i];
  }
  return out;
}

(async () => {
  const opts = args(process.argv.slice(2));
  const envFile = path.resolve(__dirname, '..', String(opts.env || '.env'));
  if (!fs.existsSync(envFile)) throw new Error(`No env file at ${envFile}`);
  dotenv.config({ path: envFile, override: true });
  if (!process.env.ANTHROPIC_API_KEY) {
    const local = path.resolve(__dirname, '..', '.env');
    if (fs.existsSync(local)) process.env.ANTHROPIC_API_KEY = dotenv.parse(fs.readFileSync(local)).ANTHROPIC_API_KEY || '';
  }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  let host = 'unknown';
  try {
    host = new URL(process.env.DATABASE_URL || '').hostname;
  } catch {
    // leave unknown
  }
  console.log(`Database: ${host} (${path.basename(envFile)})`);

  // Loaded after the env file so Prisma connects to the chosen database.
  const { PrismaClient } = require('@prisma/client');
  const { validatePendingLeads } = require(path.join(__dirname, '..', 'src', 'lib', 'eligibilityAgent.js'));
  const prisma = new PrismaClient();
  try {
    const result = await validatePendingLeads(prisma, {
      limit: Number(opts.limit) || 100,
      force: opts.force === true,
      ids: opts.id ? [String(opts.id)] : null,
      dryRun: process.env.DRY_RUN === '1',
    });
    console.log(
      `\n${result.due} due, ${result.checked} checked (${result.verdicts.eligible} eligible, ${result.verdicts.needs_review} needs review, ${result.verdicts.not_eligible} not eligible), ${result.failed} failed`
    );
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
