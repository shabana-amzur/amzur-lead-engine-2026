// The dashboard box for how a company fills an IT Staffing role (API
// lib/hiringType.js, user, 2026-12-11). The lead page: StaffingNeed.tsx.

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
