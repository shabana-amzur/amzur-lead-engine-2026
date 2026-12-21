import { signalType } from '@/lib/signals';

// RFPs: is it free to apply, and how was that decided? (user, 2026-12-21)
// - "Free to apply" only when the buyer's RFP document was checked and asks for
//   no money (signals.rfp.freeToApply: { reason, documentUrl, checkedAt }).
// - "Fee to apply" when the scan found a fee (signals.rfp.applicationFee).
// - Otherwise "Fee not confirmed": scans don't read the full document, so new
//   RFPs start here; signals.rfp.feeCheck says why a check couldn't settle it.
type FeeTag = { label: string; tone: string; reason: string; documentUrl?: string; checked?: string };

const day = (value?: string) =>
  value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : undefined;

export function rfpFeeTag(lead: any): FeeTag | null {
  if (signalType(lead) !== 'Tender / RFP') return null;
  const rfp = lead?.signals?.rfp;
  if (rfp?.applicationFee) {
    const { fee, quote, from } = rfp.applicationFee;
    return {
      label: `Fee to apply${fee ? `: ${fee}` : ''}`,
      tone: 'text-red-700 bg-red-50 border-red-200',
      reason: quote ? `${from || 'The RFP'} says: “${quote}”` : 'The RFP asks for a fee to apply.',
    };
  }
  if (rfp?.freeToApply) {
    return {
      label: 'Free to apply',
      tone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
      reason: rfp.freeToApply.reason || 'The buyer’s RFP document asks for no fee, deposit or bond to apply.',
      documentUrl: rfp.freeToApply.documentUrl,
      checked: day(rfp.freeToApply.checkedAt),
    };
  }
  return {
    label: 'Fee not confirmed',
    tone: 'text-gray-600 bg-gray-50 border-gray-300',
    reason: rfp?.feeCheck?.reason || 'The full RFP document hasn’t been checked for a fee yet.',
    documentUrl: rfp?.feeCheck?.documentUrl,
    checked: day(rfp?.feeCheck?.checkedAt),
  };
}

const withDate = (tag: FeeTag) => `${tag.reason}${tag.checked ? ` (checked ${tag.checked})` : ''}`;

export default function RfpFeeTag({ lead }: { lead: any }) {
  const tag = rfpFeeTag(lead);
  if (!tag) return null;
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${tag.tone}`} title={withDate(tag)}>
      {tag.label}
    </span>
  );
}

/** Why the label says so. compact: two lines in the dashboard list, the rest on hover. */
export function RfpFeeReason({ lead, compact = false }: { lead: any; compact?: boolean }) {
  const tag = rfpFeeTag(lead);
  if (!tag) return null;
  if (compact) {
    return (
      <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-gray-500" title={withDate(tag)}>
        {tag.reason}
      </div>
    );
  }
  return (
    <p className="mt-1.5 text-xs text-gray-600">
      <span className="font-medium">{tag.label}:</span> {withDate(tag)}
      {tag.documentUrl && (
        <>
          {' · '}
          <a href={tag.documentUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:text-blue-900">
            Open the source ↗
          </a>
        </>
      )}
    </p>
  );
}
