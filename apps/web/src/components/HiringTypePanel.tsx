// How the company is filling an IT Staffing role (API lib/hiringType.js, user,
// 2026-12-11): a contract job isn't by itself a staffing opportunity. Shows the
// hiring type, the evidence, benefits found, vendor signals found, the
// confidence and the reason.

const TONE: Record<string, string> = {
  external_staffing: 'bg-green-50 text-green-800 border-green-200',
  unclear: 'bg-amber-50 text-amber-800 border-amber-200',
  direct_contract: 'bg-gray-100 text-gray-700 border-gray-300',
  direct_permanent: 'bg-gray-100 text-gray-700 border-gray-300',
};

// Short label for the dashboard ("Potential IT Staffing – Vendor Intent Unverified" is long).
export const HIRING_TYPE_SHORT: Record<string, string> = {
  external_staffing: 'External staffing',
  unclear: 'Vendor intent unverified',
  direct_contract: 'Direct contract',
  direct_permanent: 'Direct permanent',
};

export function hiringTypeTone(type: string) {
  return TONE[type] || TONE.unclear;
}

/** Small label for a lead row (IT Staffing leads with a hiring type only). */
export function HiringTypeTag({ lead }: { lead: any }) {
  const h = lead?.signals?.hiringType;
  if (lead?.lob !== 'Staffing' || !h?.type) return null;
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${hiringTypeTone(h.type)}`} title={`${h.label}: ${h.reason}`}>
      {HIRING_TYPE_SHORT[h.type] || h.label}
    </span>
  );
}

export default function HiringTypePanel({ lead }: { lead: any }) {
  const h = lead?.signals?.hiringType;
  if (lead?.lob !== 'Staffing' || !h?.type) return null;
  const list = (items: string[] | undefined) => (items && items.length ? items.join(', ') : 'None found');
  return (
    <div className="mt-4 rounded-md border border-gray-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase text-gray-500">Hiring type</span>
        <span className={`rounded border px-2 py-0.5 text-xs font-medium ${hiringTypeTone(h.type)}`}>{h.label}</span>
        <span className="text-xs text-gray-500">Confidence: {h.confidence}</span>
      </div>
      <p className="mt-2 text-sm text-gray-800">{h.reason}</p>
      <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-gray-500">Employee benefits: </dt>
          <dd className="inline text-gray-800">{list(h.benefits)}</dd>
        </div>
        <div>
          <dt className="inline text-gray-500">Vendor engagement signals: </dt>
          <dd className="inline text-gray-800">{list(h.vendorSignals)}</dd>
        </div>
      </dl>
      {(h.evidence || []).length > 0 && (
        <div className="mt-2">
          <div className="text-xs font-medium text-gray-500">Evidence</div>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-gray-700">
            {h.evidence.map((line: string, i: number) => (
              <li key={i} className="break-words">{line}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-2 text-[11px] text-gray-400">
        A contract job alone isn&apos;t a staffing opportunity: confirm the company works with staffing vendors before pitching.
      </p>
    </div>
  );
}
