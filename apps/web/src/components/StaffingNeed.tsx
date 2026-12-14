// IT Staffing job leads: what to offer and what to check, once each
// (user, 2026-12-14: the separate "Why this is an opportunity" and "Hiring type"
// boxes repeated each other and were confusing). How the company fills the role
// is read by the API (lib/hiringType.js); its evidence is one click away.
import type { ReactNode } from 'react';
import VendorConfirmed from '@/components/VendorConfirmed';
import { lobLabel } from '@/lib/lobs';

const listed = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] || '');
// Quotes are cut from the posting's text: no "**" marks, and "…" where one starts mid-sentence.
const tidy = (line: string) => line.replace(/\*\*/g, '').replace(/\s+/g, ' ').replace(/: "(?=[a-z])/, ': "…').trim();

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="sm:flex sm:gap-3">
      <dt className="font-medium text-gray-900 sm:w-32 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-gray-800">{children}</dd>
    </div>
  );
}

export default function StaffingNeed({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const s = lead.signals || {};
  const h = s.hiringType || {};
  const stack: string[] = (s.requirement?.stack || []).slice(0, 4);
  const confirmed = !!s.workflow?.vendorConfirmed;
  const benefits: string[] = h.benefits || [];
  const wording: string[] = h.vendorSignals || [];

  let vendors: ReactNode = null;
  if (confirmed) {
    vendors = h.type === 'direct_contract' ? 'Yes, they use them. This role looks like a direct contract, so ask which roles go through vendors.' : 'Yes, they use them. Offer candidates for this role.';
  } else if (h.type === 'external_staffing') {
    vendors = `Yes, the job post says so${wording.length ? ` (${listed(wording)})` : ''}. Offer candidates for this role.`;
  } else if (h.type === 'direct_contract') {
    vendors = `Unlikely: they hire this contractor themselves${benefits.length ? ` (the post offers ${listed(benefits).toLowerCase()})` : ''}. Pitch only if they say they also use vendors.`;
  } else if (h.type === 'direct_permanent') {
    vendors = 'Unlikely: this is a permanent job. Pitch only if they also hire contractors.';
  } else if (!h.type) {
    vendors = 'Not checked for this job. Ask them before you pitch.';
  } else {
    vendors = 'The job post doesn’t say. Ask them before you pitch.';
  }
  // The tick adds nothing when the posting already says they use vendors.
  const tick = confirmed || h.type !== 'external_staffing';
  const evidence: string[] = (h.evidence || []).map(tidy);

  return (
    <div className="mt-4 rounded-md border border-blue-100 bg-blue-50/60 px-4 py-3 text-sm leading-relaxed">
      <dl className="space-y-2.5">
        <Row label="What to offer">
          {lobLabel(lead.lob)}: a contractor for this role{stack.length ? ` who knows ${listed(stack)}` : ''}.
          {s.extendedProspect?.reason && (
            <span className="block">An Extended Team may fit too: they have {s.extendedProspect.itRoles || s.openItRoles?.itRoles || 'several'} IT roles open.</span>
          )}
        </Row>
        <Row label="Staffing vendors?">
          {vendors}
          {tick && <VendorConfirmed lead={lead} onChange={onChange} />}
        </Row>
      </dl>
      {evidence.length > 0 && (
        <details className="mt-2.5 text-xs">
          <summary className="cursor-pointer text-blue-700 hover:text-blue-900">What the job post says about this</summary>
          <p className="mt-1.5 text-gray-700">{h.reason}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-700">
            {evidence.map((line) => (
              <li key={line} className="break-words">{line}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
