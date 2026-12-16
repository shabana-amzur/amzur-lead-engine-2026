// The company's technology profile, like builtwith.com (user, 2026-12-16): every
// technology by category with its description, from the company's website, its
// Apollo profile, its own job ads and the post, legacy systems first with the
// Amzur pitch ("by knowing this we can pitch them legacy modernization"). Built
// by the API (apps/api/src/lib/companyStack.js).

// What it is used for: the product or application, in a source's own words (2026-12-16).
export type StackUse = { text: string; url: string | null; from: string };

export type StackTechnology = {
  name: string;
  version: string | null;
  description: string | null;
  tags: string[];
  from: string[];
  includes: string[];
  usedFor?: StackUse[];
};

export type CompanyStack = {
  categories: { name: string; technologies: StackTechnology[] }[];
  legacy: { name: string; pitch: string; from: string[]; where?: string; usedFor?: StackUse[] }[];
  total: number;
  // Technologies with no source saying which product or application uses them (Apollo lists names only).
  usesUnknown?: number;
  sources: string[];
  apollo: 'found' | 'not_found' | 'not_checked';
  website: { url: string | null; found: boolean } | null;
  noWebsite?: boolean;
  board: { url: string; jobs: number | null } | null;
  jobAdsChecked: boolean;
};

const SOURCE_LABEL: Record<string, string> = { website: 'Website', Apollo: 'Apollo', 'job ads': 'Job ads', 'the post': 'The post' };
const SOURCE_TONE: Record<string, string> = {
  website: 'bg-sky-50 text-sky-700',
  Apollo: 'bg-violet-50 text-violet-700',
  'job ads': 'bg-emerald-50 text-emerald-700',
  'the post': 'bg-gray-100 text-gray-700',
};
const sourceText = (from: string[]) => from.map((f) => (f === 'job ads' ? 'their job ads' : f === 'website' ? 'their website' : f)).join(' and ');

/** "Used for" lines: which product or application, with a link to the source. */
function UsedFor({ uses }: { uses?: StackUse[] }) {
  if (!uses || uses.length === 0) return null;
  return (
    <ul className="mt-1.5 space-y-0.5">
      {uses.map((use) => (
        <li key={use.text} className={`text-xs ${use.from === 'Apollo' ? 'text-gray-400' : 'text-gray-700'}`}>
          <span className="font-medium text-gray-500">Used for: </span>
          {use.text}
          {use.url && (
            <a href={use.url} target="_blank" rel="noopener noreferrer" className="ml-1 text-blue-600 hover:underline">
              {use.from === 'website' ? 'Open' : 'View'} ↗
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function LegacyList({ legacy }: { legacy: CompanyStack['legacy'] }) {
  return (
    <ul className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3">
      {legacy.map((item) => (
        <li key={item.name} className="text-sm">
          <span className="font-medium text-gray-900">{item.name}</span>
          <span className="text-xs text-gray-500"> · in {item.where || sourceText(item.from)}</span>
          <UsedFor uses={item.usedFor} />
          <span className="block text-xs text-amber-800">Pitch: {item.pitch}</span>
        </li>
      ))}
    </ul>
  );
}

const nothingYet = (stack: CompanyStack) =>
  stack.jobAdsChecked && stack.noWebsite
    ? 'No website could be confirmed for this company, and no technologies were found in job ads.'
    : stack.jobAdsChecked && stack.apollo !== 'not_checked' && !!stack.website
    ? 'No technologies found on their website, company profile or job ads.'
    : 'Not known yet. Their website, company profile (Apollo) and job ads are checked automatically after each scan.';

/** The Overview's box: legacy systems and a count, with a link to the full profile. */
export function TechStackSummary({ stack, onOpen }: { stack?: CompanyStack | null; onOpen: () => void }) {
  if (!stack) return null;
  const top = stack.categories.find((c) => c.name === 'Business systems')?.technologies.slice(0, 6) || [];
  return (
    <section className="bg-white border border-gray-200 rounded-lg p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Technology profile</h2>
        {stack.legacy.length > 0 && (
          <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
            {stack.legacy.length} legacy {stack.legacy.length === 1 ? 'system' : 'systems'}
          </span>
        )}
      </div>
      {stack.legacy.length > 0 && <LegacyList legacy={stack.legacy} />}
      {top.length > 0 && (
        <p className={`text-xs text-gray-600 ${stack.legacy.length ? 'mt-3' : ''}`}>
          <span className="text-gray-500">Business systems: </span>
          {top.map((t) => t.name).join(', ')}
        </p>
      )}
      {stack.total + stack.legacy.length === 0 ? (
        <p className="text-sm text-gray-500">{nothingYet(stack)}</p>
      ) : (
        <button type="button" onClick={onOpen} className="mt-3 text-sm font-medium text-blue-600 hover:underline">
          See all {stack.total} technologies →
        </button>
      )}
    </section>
  );
}

/** The Technology profile tab: every technology by category, like BuiltWith. */
export default function TechStackProfile({ stack, company }: { stack?: CompanyStack | null; company: string }) {
  if (!stack) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        {stack.legacy.length > 0 && (
          <section className="bg-white border border-gray-200 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Legacy systems to modernize</h2>
            <LegacyList legacy={stack.legacy} />
          </section>
        )}
        {!!stack.usesUnknown && stack.usesUnknown < stack.total && (
          <p className="text-xs text-gray-500">
            “Used for” shows the product or application where a source says it: their website, an app it links to, or a job ad. Apollo lists{' '}
            {stack.usesUnknown} of these {stack.total} by name only, so those have no “Used for” line.
          </p>
        )}
        {!!stack.usesUnknown && stack.usesUnknown === stack.total && (
          <p className="text-xs text-gray-500">These come from Apollo, which lists technologies by name only, so which product or application uses each isn’t known.</p>
        )}
        {stack.categories.length === 0 && (
          <section className="bg-white border border-gray-200 rounded-lg p-5 text-sm text-gray-500">{nothingYet(stack)}</section>
        )}
        {stack.categories.map((category) => (
          <section key={category.name} className="bg-white border border-gray-200 rounded-lg">
            <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-5 py-3 rounded-t-lg">
              <h2 className="text-sm font-semibold text-gray-700">{category.name}</h2>
              <span className="text-xs text-gray-500">{category.technologies.length}</span>
            </div>
            <ul className="divide-y divide-gray-100">
              {category.technologies.map((tech) => (
                <li key={tech.name} className="px-5 py-3">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium text-gray-900">{tech.name}</span>
                    {tech.version && <span className="text-xs text-gray-500">{tech.version}</span>}
                    <span className="flex gap-1">
                      {tech.from.map((f) => (
                        <span key={f} className={`rounded px-1.5 py-0.5 text-[11px] ${SOURCE_TONE[f] || 'bg-gray-100 text-gray-700'}`}>
                          {SOURCE_LABEL[f] || f}
                        </span>
                      ))}
                    </span>
                  </div>
                  {tech.description && <p className="mt-1 text-sm text-gray-600">{tech.description}</p>}
                  <UsedFor uses={tech.usedFor} />
                  {tech.includes.length > 0 && <p className="mt-1 text-xs text-gray-500">Includes {tech.includes.join(', ')}</p>}
                  {tech.tags.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {tech.tags.map((tag) => (
                        <span key={tag} className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="space-y-4">
        <section className="bg-white border border-gray-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Profile details</h2>
          <p className="text-sm text-gray-700">
            {stack.total} {stack.total === 1 ? 'technology' : 'technologies'}
            {stack.legacy.length > 0 && ` and ${stack.legacy.length} legacy ${stack.legacy.length === 1 ? 'system' : 'systems'}`} known for {company}.
          </p>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-gray-500">Website</dt>
              <dd className="text-gray-700">
                {stack.website?.found && stack.website.url ? (
                  <a href={stack.website.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                    {stack.website.url.replace(/^https?:\/\//, '').replace(/\/$/, '')} ↗
                  </a>
                ) : stack.website ? (
                  'Could not be read'
                ) : stack.noWebsite ? (
                  'No website found'
                ) : (
                  'Not read yet'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Job ads</dt>
              <dd className="text-gray-700">
                {stack.board ? (
                  <a href={stack.board.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                    Careers page{stack.board.jobs ? ` (${stack.board.jobs} jobs)` : ''} ↗
                  </a>
                ) : stack.jobAdsChecked ? (
                  'No public job board found'
                ) : (
                  'Not read yet'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Apollo company profile</dt>
              <dd className="text-gray-700">{stack.apollo === 'found' ? 'Found' : stack.apollo === 'not_found' ? 'Not in Apollo' : 'Not looked up yet'}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-gray-400">
            The website scan reads the homepage only, so it finds fewer technologies than builtwith.com, which crawls many pages.
          </p>
        </section>
      </div>
    </div>
  );
}
