// The scheduled Claude task's client for the checks after each scan
// (routes/checks.ts; user, 2026-12-28). Talks to the live API over HTTPS, so it
// needs no database access. Two steps per check, like the chat scripts:
//
//   node scripts/checks-via-api.js prep <check> [--limit 10] [--force] [--id <leadId>]
//     Writes what is due to tmp/<check>-api-prep.json: { instructions, items }.
//   node scripts/checks-via-api.js save <check> --answers <file.json> [--by "Claude (scheduled check)"]
//     Sends the answers. requirement / eligibility: [{ "id", "answer": {...} }]
//     (the source each item was read from is added from the prep file);
//     rfp-fee: [{ "id", "result", "reason", "documentUrl", "fee", "quote" }].
//
// <check>: requirement | rfp-fee | eligibility
// Environment: CHECKS_SECRET (required), CHECKS_API_URL (default the live API).
const fs = require('node:fs');
const path = require('node:path');

const CHECKS = ['requirement', 'rfp-fee', 'eligibility'];
const API = (process.env.CHECKS_API_URL || 'https://amzur-lead-engine-api.vercel.app').replace(/\/+$/, '');

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) {
      out._.push(argv[i]);
      continue;
    }
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else out[key] = argv[++i];
  }
  return out;
}

const prepFile = (check) => path.resolve(__dirname, '..', 'tmp', `${check}-api-prep.json`);

async function call(method, url, body) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${process.env.CHECKS_SECRET}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { error: text.slice(0, 300) };
  }
  if (!response.ok) throw new Error(`${method} ${new URL(url).pathname} failed (${response.status}): ${data.error || 'no details'}`);
  return data;
}

function printResult(r) {
  const what = r.result || r.verdict || (r.service !== undefined ? `${r.service || 'no Amzur service'}${r.refiled ? ` (refiled ${r.refiled})` : ''}` : '');
  console.log(`${String(r.status).padEnd(10)} ${r.company || r.id}${what ? `: ${what}` : ''}${r.note ? ` (${r.note})` : ''}`);
}

(async () => {
  const opts = args(process.argv.slice(2));
  const [step, check] = opts._;
  if (!['prep', 'save'].includes(step) || !CHECKS.includes(check)) throw new Error(`Usage: checks-via-api.js prep|save ${CHECKS.join('|')} ...`);
  if (!process.env.CHECKS_SECRET) throw new Error('CHECKS_SECRET is not set.');
  console.log(`API: ${new URL(API).hostname}`);

  if (step === 'prep') {
    const query = new URLSearchParams();
    if (opts.limit) query.set('limit', String(opts.limit));
    if (opts.force === true) query.set('force', 'true');
    if (typeof opts.id === 'string') query.set('id', opts.id);
    const data = await call('GET', `${API}/api/checks/${check}/due?${query}`);
    for (const item of data.items) console.log(`${check === 'rfp-fee' ? `due ${item.deadline || 'no date  '}` : item.source ? 'read  ' : 'no src'} ${item.company || item.buyer}`);
    fs.mkdirSync(path.dirname(prepFile(check)), { recursive: true });
    fs.writeFileSync(prepFile(check), JSON.stringify(data, null, 2));
    console.log(`${data.items.length} due, written to ${prepFile(check)}`);
    return;
  }

  if (typeof opts.answers !== 'string') throw new Error('Give --answers <file.json>');
  const answers = JSON.parse(fs.readFileSync(path.resolve(opts.answers), 'utf8'));
  if (!Array.isArray(answers)) throw new Error('The answers file must hold a list');
  const prep = fs.existsSync(prepFile(check)) ? JSON.parse(fs.readFileSync(prepFile(check), 'utf8')) : { items: [] };
  const by = typeof opts.by === 'string' ? opts.by : undefined;
  // One request per answer for checks that carry the source text (keeps each
  // request small); the fee answers go 20 at a time.
  const batches = [];
  const size = check === 'rfp-fee' ? 20 : 1;
  for (let i = 0; i < answers.length; i += size) batches.push(answers.slice(i, i + size));
  let saved = 0;
  for (const batch of batches) {
    const body = batch.map((a) => (check === 'rfp-fee' ? a : { ...a, source: prep.items.find((item) => item.id === a?.id)?.source ?? null }));
    const data = await call('POST', `${API}/api/checks/${check}/save`, { answers: body, by });
    for (const r of data.results) {
      printResult(r);
      if (r.status === 'saved') saved++;
    }
  }
  console.log(`${saved} of ${answers.length} saved`);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
