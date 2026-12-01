// Add a LinkedIn post as a lead: opportunities found by hand and shared with
// Claude, added straight to the dashboard. Runs the scan's checks (a real
// request for a provider, the author's profile location and the places in the
// post in the target regions, recent enough) and prints why a post fails;
// --force saves it anyway. Hand-added leads always show on the dashboard and
// are only removed if the post is deleted on LinkedIn.
//
//   npx tsx scripts/add-linkedin-post.ts --url <post link | lnkd.in link | profile link>
//     [--author "Name"] [--text-file post.txt] [--lob "Application Development"]
//     [--posted 2026-12-01] [--force] [--env .env.live]
//
// --env: the env file with the DATABASE_URL to write to (default .env, the
// local database; .env.live for the live dashboard; .env* files are gitignored).
// The post text is needed only when LinkedIn can't be read or the link is a
// profile link.
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

function args(argv: string[]) {
  const out: Record<string, string | boolean> = {};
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
  const host = (() => {
    try {
      return new URL(process.env.DATABASE_URL || '').hostname;
    } catch {
      return 'unknown';
    }
  })();
  console.log(`Database: ${host} (${path.basename(envFile)})`);

  if (!opts.url) throw new Error('--url is required');
  const text = opts['text-file'] ? fs.readFileSync(String(opts['text-file']), 'utf8') : '';

  // Loaded after the env file so Prisma connects to the chosen database.
  const { addLinkedInPostByHand } = await import('../src/services/discoveryEngine.js');
  const { default: prisma } = await import('../src/lib/prisma');
  try {
    const result: any = await addLinkedInPostByHand({
      url: String(opts.url),
      text,
      author: opts.author ? String(opts.author) : '',
      postedAt: opts.posted ? String(opts.posted) : '',
      lob: opts.lob ? String(opts.lob) : '',
      force: opts.force === true,
    });
    if (result.status === 'saved') {
      const s = result.lead.signals;
      console.log(
        JSON.stringify(
          {
            saved: result.lead.id,
            name: result.lead.companyName,
            lob: result.lead.lob,
            industry: result.lead.industry,
            region: s.geography,
            location: s.location,
            postedAt: s.postedAt,
            post: s.tavilyUrl,
            author: s.authorProfileUrl,
            requirement: s.requirement?.from,
            savedDespite: s.savedDespite || null,
          },
          null,
          2
        )
      );
    } else {
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = 2;
    }
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
