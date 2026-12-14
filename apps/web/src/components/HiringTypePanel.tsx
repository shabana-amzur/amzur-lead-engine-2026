// How the company is filling an IT Staffing role (API lib/hiringType.js, user,
// 2026-12-11): a contract job isn't by itself a staffing opportunity. Shows the
// hiring type, the evidence, benefits found, vendor signals found, the
// confidence and the reason.

import VendorConfirmed from '@/components/VendorConfirmed';

const TONE: Record<string, string> = {
  external_staffing: 'bg-green-50 text-green-800 border-green-200',
  unclear: 'bg-amber-50 text-amber-800 border-amber-200',
  direct_contract: 'bg-gray-100 text-gray-700 border-gray-300',
  direct_permanent: 'bg-gray-100 text-gray-700 border-gray-300',
};

// Short labels for the dashboard. "Unclear" has none: nearly every IT Staffing
// lead is unclear, so the box said nothing (user, 2026-12-14).
const HIRING_TYPE_SHORT: Record<string, string> = {
  external_staffing: 'Uses staffing vendors',
  direct_contract: 'Direct contract',
  direct_permanent: 'Direct permanent',
};

// What the team should do next, per hiring type.
const NEXT_STEP: Record<string, string> = {
  external_staffing: 'Offer to supply candidates for this role.',
  unclear: 'Ask whether they use staffing vendors for contract roles before pitching.',
  direct_contract: 'Low priority: they hire contractors themselves. Pitch only if they say they also use vendors.',
  direct_permanent: 'Not a staffing opportunity unless they also hire contractors.',
};

// Once the team has confirmed vendor use, that replaces "ask whether they use vendors".
const CONFIRMED_NEXT_STEP: Record<string, string> = {
  direct_contract: 'Offer contract staff, and ask which roles they fill through vendors: the posting shows they hire this contractor themselves.',
  direct_permanent: 'Offer contract staff, and ask which roles they fill through vendors: this posting is for a permanent employee.',
};

export function hiringTypeTone(type: string) {
  return TONE[type] || TONE.unclear;
}

/** The dashboard box for an IT Staffing lead; null when there is nothing useful to say. */
export function hiringTypeTag(lead: any): { label: string; tone: string; title: string } | null {
  const h = lead?.signals?.hiringType;
  if (lead?.lob !== 'Staffing') return null;
  const workflow = lead.signals?.workflow || {};
  // The team's "Vendor use confirmed" tick outranks what the posting says.
  if (workflow.vendorConfirmed) {
    return { label: HIRING_TYPE_SHORT.external_staffing, tone: TONE.external_staffing, title: `Vendor use confirmed by ${workflow.vendorConfirmedBy || 'marketing'}` };
  }
  const label = HIRING_TYPE_SHORT[h?.type];
  return label ? { label, tone: hiringTypeTone(h.type), title: `${h.label}: ${h.reason}` } : null;
}

/** Small label for a lead row (IT Staffing leads only). */
export function HiringTypeTag({ lead }: { lead: any }) {
  const tag = hiringTypeTag(lead);
  if (!tag) return null;
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${tag.tone}`} title={tag.title}>
      {tag.label}
    </span>
  );
}

export default function HiringTypePanel({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const h = lead?.signals?.hiringType;
  if (lead?.lob !== 'Staffing' || !h?.type) return null;
  // The team's "Vendor use confirmed" tick outranks what the posting says.
  const confirmed = !!lead.signals?.workflow?.vendorConfirmed;
  const nextStep = (confirmed && (CONFIRMED_NEXT_STEP[h.type] || NEXT_STEP.external_staffing)) || NEXT_STEP[h.type];
  const list = (items: string[] | undefined) => (items && items.length ? items.join(', ') : 'None found');
  return (
    <div className="mt-4 rounded-md border border-gray-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase text-gray-500">Hiring type</span>
        <span className={`rounded border px-2 py-0.5 text-xs font-medium ${confirmed ? TONE.external_staffing : hiringTypeTone(h.type)}`}>
          {confirmed ? HIRING_TYPE_SHORT.external_staffing : h.label}
        </span>
        <span className="text-xs text-gray-500">{confirmed ? 'Confirmed by your team' : `Confidence: ${h.confidence}`}</span>
      </div>
      <p className="mt-2 text-sm text-gray-800">
        {confirmed && <span className="font-medium">From the job post alone: </span>}
        {h.reason}
      </p>
      <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-gray-500">Employee benefits: </dt>
          <dd className="inline text-gray-800">{list(h.benefits)}</dd>
        </div>
        <div>
          <dt className="inline text-gray-500">Staffing vendor wording: </dt>
          <dd className="inline text-gray-800">{list(h.vendorSignals)}</dd>
        </div>
      </dl>
      {(h.evidence || []).length > 0 && (
        <div className="mt-2">
          <div className="text-xs font-medium text-gray-500">From the posting</div>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-gray-700">
            {h.evidence.map((line: string, i: number) => (
              <li key={i} className="break-words">{line}</li>
            ))}
          </ul>
        </div>
      )}
      {nextStep && (
        <p className="mt-2 text-sm text-gray-800">
          <span className="font-medium">Next step: </span>
          {nextStep}
        </p>
      )}
      <VendorConfirmed lead={lead} onChange={onChange} />
    </div>
  );
}
