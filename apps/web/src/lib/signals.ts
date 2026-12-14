import { isInboundLead, isLinkedInLead, leadSource } from '@/lib/sources';

// What kind of buying signal a lead is, for the "Signal type" filter.
export const SIGNAL_TYPES = [
  { value: 'Website enquiry', label: 'Website enquiry' },
  { value: 'Asked for a provider', label: 'Asked for a provider' },
  { value: 'Hiring', label: 'Hiring' },
  { value: 'Funding', label: 'Funding' },
  { value: 'New leader', label: 'New CIO / CTO / CFO' },
  { value: 'Acquisition', label: 'Acquisition' },
  { value: 'Tender / RFP', label: 'Tender / RFP' },
  { value: 'Project / initiative', label: 'Project / initiative' },
];

export function signalType(lead: any): string {
  const intent = (lead?.intentSignal || '').toLowerCase();
  // Job seekers stay among website enquiries, marked "Job seeker" (decided 2026-12-02).
  if (isInboundLead(lead)) return 'Website enquiry';
  if (isLinkedInLead(lead)) return 'Asked for a provider';
  const trigger = lead?.signals?.trigger?.type;
  if (trigger === 'leadership') return 'New leader';
  if (trigger === 'acquisition') return 'Acquisition';
  if (intent.includes('tender') || intent.includes('rfp') || intent.includes('solicitation')) return 'Tender / RFP';
  if (intent.includes('funding')) return 'Funding';
  if (intent.includes('hiring') || intent.includes('roles')) return 'Hiring';
  if (leadSource(lead).type === 'Job posting') return 'Hiring';
  return 'Project / initiative';
}

// Where a lead was found, for the "Source" filter.
// (SEC filings were removed as a source on 2026-12-03.)
export const SOURCE_TYPES = ['Website form', 'LinkedIn post', 'Job posting', 'Press release', 'Government RFP', 'Web page'];

export const sourceType = (lead: any): string => leadSource(lead).type;

// Whether the buyer is still choosing a provider (signals.vendorStatus from the
// API, set for press / news / RFP leads). Leads whose vendor status is unclear
// are flagged "Review required" rather than treated as qualified.
export const VENDOR_STATUS_OPTIONS = [
  { value: 'open', label: 'Open requirement' },
  { value: 'review', label: 'Review required' },
  { value: 'other', label: 'Hiring / asked on LinkedIn' },
];

// News leads are looked up by name, so the details can be a namesake's: the API
// compares them with the article (signals.companyMatch, lib/companyMatch.js).
export const companyUnconfirmed = (lead: any): boolean => lead?.signals?.companyMatch?.status === 'review';

export function vendorStatus(lead: any): 'open' | 'review' | 'other' {
  if (companyUnconfirmed(lead)) return 'review';
  const status = lead?.signals?.vendorStatus;
  return status === 'open' || status === 'review' ? status : 'other';
}

export const needsReview = (lead: any) => vendorStatus(lead) === 'review';

export const vendorStatusReason = (lead: any): string | null =>
  (companyUnconfirmed(lead) ? `This may be a different company with the same name. ${lead.signals.companyMatch.reason || ''}`.trim() : null) || lead?.signals?.vendorCheck?.reason || null;

// Ideal customer profile check from the API (lead.icp): $5M–$200M revenue (floor $5M since 2026-12-08),
// established business, CTO / COO / CIO-level contact. Leads clearly outside
// it are hidden by the API; the rest are 'match' or 'unverified'.
export const ICP_OPTIONS = [
  { value: 'match', label: 'Matches ICP' },
  { value: 'unverified', label: 'ICP unverified' },
];

export const icpStatus = (lead: any): string => lead?.icp?.status || 'unverified';

// Revenue bands for the Revenue filter: actual revenue when known, else an
// estimate from headcount (about $200k revenue per employee, the same proxy the
// ICP check uses: 50-1,000 employees ~ $10M-$200M). The ICP floor is $5M (2026-12-08).
export const REVENUE_BANDS = [
  { value: '5-50', label: '$5M–50M' },
  { value: '50-100', label: '$50M–100M' },
  { value: '100-200', label: '$100M–200M' },
  { value: 'unknown', label: 'Not known' },
];

export function revenueBand(lead: any): { band: string; estimated: boolean } {
  const s = lead?.signals || {};
  const revenue = lead?.revenue ?? s.company?.revenue ?? null;
  const employees = lead?.employees ?? s.company?.employees ?? null;
  const fromRevenue = typeof revenue === 'number' && revenue > 0;
  const value = fromRevenue ? revenue : typeof employees === 'number' && employees > 0 ? employees * 200000 : null;
  if (value === null) return { band: 'unknown', estimated: false };
  const band = value < 5e6 ? 'under-5' : value <= 50e6 ? '5-50' : value <= 100e6 ? '50-100' : value <= 200e6 ? '100-200' : 'over-200';
  return { band, estimated: !fromRevenue };
}
