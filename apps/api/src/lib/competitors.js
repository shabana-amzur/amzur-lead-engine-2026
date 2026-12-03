// Amzur's competitors (config/competitors.json, from the "Competitors Digital
// Landscape" sheet, 2026-12-02). Used to never save a competitor as a lead
// (with config/non-buyers.json). The dashboard's Competitors group (switching
// posts, competitor clients) was removed on 2026-12-03: it found no leads and
// its LinkedIn searches cost credits.
// CommonJS so scripts and tests can require it.
const data = require('../config/competitors.json');

// Must match companyKey() in services/discoveryEngine.js.
const companyKey = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');

// The competitor's service in Amzur's terms (its column on the sheet).
const SERVICE_LOB = {
  'App Mod': 'Application Development',
  'Artificial Intelligence': 'AI',
  Cloud: 'Cloud',
  'Dedicated Teams': 'Extended',
  'IT Staffing': 'Staffing',
  NetSuite: 'ERP',
  'Quality Engineering': 'Cloud',
  AES: 'Solution',
};

const AMBIGUOUS = new Set((data.ambiguous || []).map(companyKey));
const LARGE_FIRMS = new Set((data.largeFirms || []).map(companyKey));
// "Svitla Systems" is also written "Svitla": the name without its last generic word.
const GENERIC_TAIL = /\s+(systems|solutions|software|consulting|consultants|group|partners|labs|infotech|infosolutions|global|services|agency|corporation)$/i;

/** key -> { name, services: string[], lobs: string[] } */
const BY_KEY = new Map();
for (const [service, names] of Object.entries(data.services || {})) {
  for (const raw of names) {
    const name = raw.replace(/\s*\(.*\)\s*$/, '').trim(); // "DMI (Digital Management, Inc.)" -> "DMI"
    const keys = new Set([companyKey(raw), companyKey(name)]);
    const short = name.replace(GENERIC_TAIL, '');
    if (short !== name && companyKey(short).length >= 5) keys.add(companyKey(short));
    for (const key of keys) {
      if (!key) continue;
      const entry = BY_KEY.get(key) || { name, services: [], lobs: [] };
      if (!entry.services.includes(service)) entry.services.push(service);
      const lob = SERVICE_LOB[service];
      if (lob && !entry.lobs.includes(lob)) entry.lobs.push(lob);
      BY_KEY.set(key, entry);
    }
  }
}

/** The competitor a company name is, or null. */
const competitorByName = (name) => BY_KEY.get(companyKey(name)) || null;

/** Every competitor name key (for the never-a-lead list). */
const competitorKeys = () => [...BY_KEY.keys()];

module.exports = { competitorByName, competitorKeys, SERVICE_LOB };
