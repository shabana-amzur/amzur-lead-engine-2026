// NetSuite hiring signal (apps/api/src/lib/netsuiteHiring.js): a company
// hiring for a NetSuite job. A potential opportunity, not a confirmed
// requirement: whether they run NetSuite or are adopting it, the role, the
// Amzur service it maps to, skills, likely challenges and the next step.

type NetSuiteHiring = {
  jobTitle?: string;
  roleType?: string;
  service?: string;
  status?: 'adopting' | 'existing' | 'unclear';
  evidence?: string | null;
  skills?: string[];
  challenges?: string[];
  summary?: string | null;
  netsuiteRoles?: number;
  netsuiteRoleTitles?: string[];
  nextAction?: string;
  method?: 'ai' | 'rules';
};

const STATUS: Record<string, { label: string; className: string }> = {
  adopting: { label: 'Adopting NetSuite', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  existing: { label: 'Existing NetSuite user', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  unclear: { label: 'NetSuite use not stated', className: 'bg-gray-50 text-gray-600 border-gray-200' },
};

export default function NetSuiteHiringPanel({ hiring }: { hiring: NetSuiteHiring }) {
  const status = STATUS[hiring.status || 'unclear'] || STATUS.unclear;
  const roles = hiring.netsuiteRoles || 1;
  return (
    <section className="bg-white border border-gray-200 rounded-lg p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">NetSuite hiring signal</h2>
        <span className="text-xs px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium">
          Potential opportunity, not a confirmed requirement
        </span>
      </div>

      {hiring.summary && <p className="text-sm text-gray-800 mb-3">{hiring.summary}</p>}

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
        <div>
          <dt className="text-xs text-gray-500">NetSuite status</dt>
          <dd className="mt-0.5">
            <span className={`text-xs px-2 py-0.5 rounded-md border font-medium ${status.className}`}>{status.label}</span>
          </dd>
          {hiring.evidence && <dd className="mt-1 text-xs italic text-gray-600">&ldquo;{hiring.evidence}&rdquo;</dd>}
        </div>
        <div>
          <dt className="text-xs text-gray-500">Role</dt>
          <dd className="mt-0.5 text-gray-900">
            {hiring.jobTitle || 'NetSuite role'}
            {hiring.roleType && <span className="text-gray-500"> · {hiring.roleType}</span>}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Amzur service</dt>
          <dd className="mt-0.5 text-purple-700 font-medium">{hiring.service || 'NetSuite Consulting'}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">NetSuite roles open</dt>
          <dd className="mt-0.5 text-gray-900">
            {roles} {roles >= 2 ? '(team growing)' : '(a single hire)'}
          </dd>
          {(hiring.netsuiteRoleTitles || []).length > 1 && (
            <dd className="mt-1 text-xs text-gray-600">{(hiring.netsuiteRoleTitles || []).join(' · ')}</dd>
          )}
        </div>
        {(hiring.skills || []).length > 0 && (
          <div>
            <dt className="text-xs text-gray-500">Skills asked for</dt>
            <dd className="mt-1 flex flex-wrap gap-1">
              {(hiring.skills || []).map((skill) => (
                <span key={skill} className="text-xs px-2 py-0.5 rounded-md border border-gray-200 text-gray-700">{skill}</span>
              ))}
            </dd>
          </div>
        )}
        {(hiring.challenges || []).length > 0 && (
          <div>
            <dt className="text-xs text-gray-500">Likely challenges</dt>
            <dd className="mt-0.5 text-gray-800">
              <ul className="list-disc pl-4 space-y-0.5">
                {(hiring.challenges || []).map((challenge) => (
                  <li key={challenge}>{challenge}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>

      {hiring.nextAction && (
        <p className="mt-4 text-sm text-gray-800 bg-blue-50 border border-blue-100 rounded-md px-3 py-2">
          <span className="font-medium">Next step:</span> {hiring.nextAction}
        </p>
      )}
      <p className="mt-2 text-[11px] text-gray-400">
        {hiring.method === 'ai' ? 'Read from the job posting by AI.' : 'Read from the job posting by rules.'} Verify on the posting before outreach.
      </p>
    </section>
  );
}
