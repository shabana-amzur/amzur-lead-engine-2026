// Where the work happens and the delivery options for a dedicated team, as the
// eligibility agent found them (API lib/workLocation.js, 2026-12-07; Amzur's
// dedicated teams are onshore, nearshore or offshore: amzur.com/engagement-models).

export const WORK_LOCATION_OPTIONS = [
  { value: 'on_site', label: 'On-site' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'remote_in_country', label: 'Remote, one country' },
  { value: 'remote_anywhere', label: 'Remote, anywhere' },
  { value: 'not_stated', label: 'Not stated' },
  { value: 'unchecked', label: 'Not checked yet' },
];

export const workLocationLabel = (value: string) => WORK_LOCATION_OPTIONS.find((option) => option.value === value)?.label || value;

/** The lead's work-location requirement; "unchecked" until the agent has read it for this. */
export const leadWorkLocation = (lead: any): string => lead?.eligibility?.workLocation?.mode || 'unchecked';

export const WORDING_LABELS: Record<string, string> = {
  onshore: 'onshore',
  nearshore: 'nearshore',
  offshore: 'offshore',
  outsourcing: 'outsourcing',
  staff_augmentation: 'staff augmentation',
  dedicated_team: 'dedicated team',
  time_zone_overlap: 'overlapping working hours',
};

export const DELIVERY_STYLES: Record<string, string> = {
  Onshore: 'bg-sky-50 text-sky-800 border border-sky-200',
  Nearshore: 'bg-teal-50 text-teal-800 border border-teal-200',
  Offshore: 'bg-violet-50 text-violet-800 border border-violet-200',
  Undetermined: 'bg-gray-50 text-gray-600 border border-gray-200',
};

/** Leads that get delivery options: IT Staffing and the dedicated teams (dashboard column, 2026-12-07). */
export const DELIVERY_LOBS = new Set(['Staffing', 'Extended', 'Offshore']);

export const DELIVERY_OPTIONS = [
  { value: 'Onshore', label: 'Onshore' },
  { value: 'Nearshore', label: 'Nearshore' },
  { value: 'Offshore', label: 'Offshore' },
  { value: 'Undetermined', label: 'Undetermined' },
  { value: 'unchecked', label: 'Not checked yet' },
];

/**
 * The lead's delivery options for the dashboard: [] for other LOBs,
 * ['unchecked'] before the agent has read it, ['Undetermined'] when the
 * source doesn't say where the work happens.
 */
export function leadDelivery(lead: any): string[] {
  if (!DELIVERY_LOBS.has(lead?.lob)) return [];
  const workLocation = lead?.eligibility?.workLocation;
  if (!workLocation) return ['unchecked'];
  const options: string[] = workLocation.delivery?.options || [];
  return options.length ? options : ['Undetermined'];
}

/** Why those options (tooltip). */
export const leadDeliveryBasis = (lead: any): string | undefined => lead?.eligibility?.workLocation?.delivery?.basis || undefined;
