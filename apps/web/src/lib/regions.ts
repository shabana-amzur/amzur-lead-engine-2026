// Target regions for leads (lead.signals.geography from the API).
export const REGION_OPTIONS = [
  { value: 'USA', label: 'USA', flag: '🇺🇸' },
  { value: 'Canada', label: 'Canada', flag: '🇨🇦' },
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

/**
 * A location for the lists, without the country the region already shows:
 * "Austin, Texas, United States, New York, New York, United States" →
 * "Austin, Texas · New York, New York".
 */
export const shortLocation = (location?: string | null) => {
  const COUNTRY = '(United States( of America)?|USA|US|U\\.S\\.?)';
  const parts = String(location || '')
    .trim()
    .replace(new RegExp(`^${COUNTRY}\\s*[-–]\\s*`, 'i'), '')
    .replace(new RegExp(`,\\s*${COUNTRY}\\s*([,;]\\s*|$)`, 'gi'), (...m) => (m[3] ? '; ' : ''))
    .split(/\s*;\s*/)
    .map((part) => part.replace(new RegExp(`\\s*[-–]\\s*${COUNTRY}$`, 'i'), '').trim())
    .filter((part) => part && !new RegExp(`^${COUNTRY}$`, 'i').test(part));
  return [...new Set(parts)].join(' · ');
};
