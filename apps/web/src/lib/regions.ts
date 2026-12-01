// Target regions for leads (lead.signals.geography from the API).
export const REGION_OPTIONS = [
  { value: 'USA', label: 'USA', flag: '🇺🇸' },
  { value: 'UAE', label: 'UAE', flag: '🇦🇪' },
  { value: 'Europe', label: 'Europe', flag: '🇪🇺' },
  { value: 'Africa', label: 'Africa (ERP / NetSuite)', flag: '🌍' },
  { value: 'Unknown', label: 'Location unknown', flag: '' },
];

// Leads saved before Africa replaced Kenya (2026-12-01) count as Africa.
export const leadRegion = (lead: any): string => {
  const region = lead?.signals?.geography || 'Unknown';
  return region === 'Kenya' ? 'Africa' : region;
};

export const regionLabel = (region: string) => {
  const option = REGION_OPTIONS.find((o) => o.value === region);
  return option ? `${option.flag ? `${option.flag} ` : ''}${option.label}` : region;
};
