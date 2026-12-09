// Dashboard search: a phrase such as "hiring for java" or "NetSuite developer
// in Texas" finds the leads that have every meaningful word somewhere in what
// the dashboard knows about them, including the open roles and the skills they
// ask for (user, 2026-12-09: "hiring for java" found nothing because Java was
// only in the role stacks, and "for" had to appear word for word).

// Words that join a phrase but say nothing about the lead.
const FILLER = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'of', 'in', 'on', 'at', 'to', 'with', 'by', 'from', 'as',
  'who', 'that', 'which', 'is', 'are', 'any', 'all', 'some', 'me', 'show', 'find', 'list',
  'looking', 'need', 'needs', 'needing', 'want', 'wants', 'leads', 'lead', 'opportunities', 'opportunity',
]);

// "hiring", "jobs", "roles", "openings" all mean the company has open roles.
const HIRING_WORDS = new Set([
  'hiring', 'hire', 'hires', 'hired', 'recruiting', 'recruit', 'job', 'jobs', 'role', 'roles',
  'opening', 'openings', 'vacancy', 'vacancies', 'position', 'positions',
]);
const HIRING = '#hiring';

// A word that starts with the term but is something else ("java" is not JavaScript).
const NOT_THE_SAME: Record<string, RegExp> = { java: /^javascript/ };

const WORD = /[a-z0-9.+#][a-z0-9+#.\-/]*/g;
const words = (text: string) =>
  (text.toLowerCase().match(WORD) || []).flatMap((word) => {
    const clean = word.replace(/[.\-/]+$/, '');
    // "node.js" and "ci/cd" are found as typed and as their parts.
    const parts = clean.split(/[.\-/]+/).filter((part) => part && part !== clean);
    return [clean, ...parts];
  });

/** The meaningful words of a search; empty when there is nothing to filter by. */
export function searchTerms(query: string): string[] {
  const terms = words(query)
    .map((term) => (HIRING_WORDS.has(term) ? HIRING : term))
    .filter((term) => term && !FILLER.has(term));
  return Array.from(new Set(terms));
}

const text = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(text);
  if (value && typeof value === 'object') {
    const named = value as { name?: unknown; title?: unknown };
    return text(named.name ?? named.title);
  }
  return [];
};

function searchableText(lead: any): string {
  const s = lead.signals || {};
  const roles: any[] = Array.isArray(s.openItRoles?.roles) ? s.openItRoles.roles : [];
  return [
    lead.companyName,
    lead.intentSignal,
    lead.recommendedService,
    lead.websiteService?.name,
    lead.industry,
    lead.lob,
    lead.hq,
    s.location,
    s.post?.author,
    s.author,
    s.linkedinPost?.author,
    s.requirement?.headline,
    s.requirement?.summary,
    s.requirement?.stack,
    s.requirement?.hashtags,
    s.sourceTitle,
    s.whyThisLead,
    roles.map((role) => [role?.title, role?.stack]),
    s.careers?.skills,
    s.netsuiteHiring?.jobTitle,
    s.netsuiteHiring?.skills,
    s.trigger?.role,
    s.funding?.round,
    s.inbound?.company,
    s.inbound?.message,
  ]
    .flatMap(text)
    .join(' ');
}

const cache = new WeakMap<object, { words: string[]; hiring: boolean }>();
function indexOf(lead: any) {
  let entry = cache.get(lead);
  if (!entry) {
    const all = searchableText(lead);
    const roles = lead.signals?.openItRoles?.roles;
    entry = {
      words: Array.from(new Set(words(all))),
      hiring: (Array.isArray(roles) && roles.length > 0) || /\bhir(e|es|ed|ing)\b/i.test(all),
    };
    cache.set(lead, entry);
  }
  return entry;
}

// A term matches a word that starts with it ("develop" finds developers), or
// with its singular ("developers" finds "developer"). One- and two-letter
// terms ("ai", "go", "c#") match whole words only.
function termMatches(term: string, leadWords: string[]): boolean {
  const singular = term.length > 3 && term.endsWith('s') && !term.endsWith('ss') ? term.slice(0, -1) : term;
  const exclude = NOT_THE_SAME[singular];
  return leadWords.some((word) => {
    if (exclude && exclude.test(word)) return false;
    if (term.length <= 2) return word === term;
    return word.startsWith(term) || word.startsWith(singular);
  });
}

/** True when the lead has every search term. */
export function leadMatchesSearch(lead: any, terms: string[]): boolean {
  if (!terms.length) return true;
  const index = indexOf(lead);
  return terms.every((term) => (term === HIRING ? index.hiring : termMatches(term, index.words)));
}
