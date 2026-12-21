import { signalType } from '@/lib/signals';

// Active RFPs list: is the RFP free to apply for? (user, 2026-12-21)
// "Free to apply" only when the buyer's RFP document was read and asks for no
// money (signals.rfp.freeToApply); scans don't read the full document, so new
// RFPs show "Fee not confirmed" until someone checks.
export function rfpFeeTag(lead: any): { label: string; title: string; tone: string } | null {
  if (signalType(lead) !== 'Tender / RFP') return null;
  const rfp = lead?.signals?.rfp;
  if (rfp?.applicationFee) {
    return {
      label: `Fee to apply${rfp.applicationFee.fee ? `: ${rfp.applicationFee.fee}` : ''}`,
      title: rfp.applicationFee.quote ? `From the RFP: “${rfp.applicationFee.quote}”` : 'The RFP asks for a fee to apply',
      tone: 'text-red-700 bg-red-50 border-red-200',
    };
  }
  if (rfp?.freeToApply) {
    const checked = rfp.freeToApply.checkedAt
      ? ` (checked ${new Date(rfp.freeToApply.checkedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`
      : '';
    return {
      label: 'Free to apply',
      title: `No fee, deposit or bond to apply found in the buyer’s RFP document${checked}`,
      tone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    };
  }
  return {
    label: 'Fee not confirmed',
    title: 'The full RFP document hasn’t been checked for a fee yet: it may or may not be free to apply',
    tone: 'text-gray-600 bg-gray-50 border-gray-300',
  };
}

export default function RfpFeeTag({ lead }: { lead: any }) {
  const tag = rfpFeeTag(lead);
  if (!tag) return null;
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${tag.tone}`} title={tag.title}>
      {tag.label}
    </span>
  );
}
