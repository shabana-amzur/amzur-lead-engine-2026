// Every lead, as it is in the database now, without downloading all of them
// each time (user, 2026-12-29: 21.64 GB left the database in December, nearly
// all of it the whole leads list read again by each step of a scan, each deploy
// clean-up script and each dashboard load).
//
// Postgres stamps every row with the transaction that last wrote it (xmin). Each
// call asks for the stamps (a few KB) and downloads only the leads whose stamp
// changed since this process last read them. A stamp is read before its lead, so
// a lead changed in between is downloaded again next time: never out of date.
// If the stamps can't be read, all leads are read as before.
//
// Callers get their own copy and may change it.
// CommonJS so scripts and tests can use it.
const fs = require('node:fs');
const v8 = require('node:v8');

// Leads kept by this process, per database client: id -> { version, lead }.
const kept = { full: new WeakMap(), keys: new WeakMap() };

// The deploy's clean-up scripts are separate processes: they share what was read
// through this file, set and removed by scripts/deploy-migrations.js.
const sharedFile = () => process.env.LEADS_CACHE_FILE || null;

function fromFile() {
  try {
    return v8.deserialize(fs.readFileSync(sharedFile()));
  } catch {
    return new Map(); // not written yet
  }
}

function toFile(store) {
  try {
    fs.writeFileSync(sharedFile(), v8.serialize(store), { mode: 0o600 });
  } catch (error) {
    console.warn('Leads read by this step could not be shared with the next:', error.message);
  }
}

function storeOf(kind, prisma) {
  if (!kept[kind].has(prisma)) kept[kind].set(prisma, kind === 'full' && sharedFile() ? fromFile() : new Map());
  return kept[kind].get(prisma);
}

const readFull = (prisma, ids) => prisma.lead.findMany(ids ? { where: { id: { in: ids } } } : undefined);

// Only what the hourly job search and a scan's duplicate check look at.
const KEYS = ['tavilyUrl', 'sourceTitle', 'openItRoles', 'newJobs', 'workflow'];
const KEYS_SQL = `select id, "companyName", jsonb_build_object(${KEYS.map((key) => `'${key}', signals->'${key}'`).join(', ')},
  'requirement', jsonb_build_object('headline', signals->'requirement'->'headline')) as signals from "Lead"`;
const readKeys = (prisma, ids) => (ids ? prisma.$queryRawUnsafe(`${KEYS_SQL} where id = any($1::text[])`, ids) : prisma.$queryRawUnsafe(KEYS_SQL));

async function current(kind, prisma, read) {
  const versions = await prisma.$queryRawUnsafe('select id, xmin::text as version from "Lead"');
  const store = storeOf(kind, prisma);
  // This call's own list: another call may be updating the store meanwhile.
  const now = new Map();
  const changed = [];
  for (const { id, version } of versions) {
    const entry = store.get(id);
    if (entry && entry.version === version) now.set(id, entry);
    else changed.push(id);
  }
  if (changed.length) {
    const rows = await read(prisma, changed.length > versions.length / 2 ? null : changed);
    const leads = new Map(rows.map((lead) => [lead.id, lead]));
    for (const { id, version } of versions) if (leads.has(id)) now.set(id, { version, lead: leads.get(id) });
  }
  for (const id of [...store.keys()]) if (!now.has(id)) store.delete(id);
  for (const [id, entry] of now) store.set(id, entry);
  if (changed.length && kind === 'full' && sharedFile()) toFile(store);
  // In the database's order. A lead deleted between the two reads is left out.
  return versions.filter(({ id }) => now.has(id)).map(({ id }) => structuredClone(now.get(id).lead));
}

async function readLeads(kind, prisma, read) {
  if (typeof prisma.$queryRawUnsafe !== 'function') return prisma.lead.findMany(); // a stand-in, in tests
  try {
    return await current(kind, prisma, read);
  } catch (error) {
    console.warn('Reading only the changed leads failed, reading them all:', error.message);
    return prisma.lead.findMany();
  }
}

/** Every lead with all its fields. */
const allLeads = (prisma) => readLeads('full', prisma, readFull);

/**
 * Every lead with only { id, companyName, signals: KEYS + requirement.headline }.
 * To look at, never to write back: the other signals are missing.
 */
const allLeadKeys = (prisma) => readLeads('keys', prisma, readKeys);

const newestFirst = (a, b) => new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime();
/** As the database orders "leadScore desc": leads without a score come first. */
const highestScoreFirst = (a, b) => (b.leadScore ?? Infinity) - (a.leadScore ?? Infinity) || 0;

module.exports = { allLeads, allLeadKeys, newestFirst, highestScoreFirst };
