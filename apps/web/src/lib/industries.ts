// Industries detected by the API (lead.industry). Keep names in sync with
// apps/api/src/config/industries.json. Priority industries are listed first.
export const INDUSTRY_OPTIONS = [
  { value: 'Healthcare', label: 'Healthcare', icon: '🏥', priority: true, badge: 'bg-rose-100 text-rose-800' },
  { value: 'Pharma & Life Sciences', label: 'Pharma & Life Sciences', icon: '💊', priority: true, badge: 'bg-fuchsia-100 text-fuchsia-800' },
  { value: 'Medical Devices & Diagnostics', label: 'MedTech & Diagnostics', icon: '🩺', priority: true, badge: 'bg-pink-100 text-pink-800' },
  { value: 'Insurance', label: 'Insurance', icon: '🛡️', priority: true, badge: 'bg-indigo-100 text-indigo-800' },
  { value: 'Energy', label: 'Energy', icon: '⚡', priority: true, badge: 'bg-yellow-100 text-yellow-800' },
  { value: 'Retail & Consumer', label: 'Retail', icon: '🛍️', priority: true, badge: 'bg-sky-100 text-sky-800' },
  { value: 'Manufacturing', label: 'Manufacturing', icon: '🏭', priority: true, badge: 'bg-lime-100 text-lime-800' },
  { value: 'Distribution & Wholesale', label: 'Distribution & Wholesale', icon: '🚚', priority: true, badge: 'bg-orange-100 text-orange-800' },
  // Priority since 2026-12-08 (user: "Add finance industry as well").
  { value: 'Financial Services', label: 'Financial Services', icon: '🏦', priority: true, badge: 'bg-emerald-100 text-emerald-800' },
  { value: 'Technology', label: 'Technology', icon: '💻', priority: false, badge: 'bg-gray-100 text-gray-700' },
  // Set from the buyer, not keywords: education RFPs (schools, districts, colleges, universities), since 2026-12-07.
  { value: 'Education', label: 'Education', icon: '🎓', priority: false, badge: 'bg-gray-100 text-gray-700' },
  // The other industries Amzur's opportunities come from (user, 2026-12-16: "Add all
  // those industries which required amzur services"), instead of "Other".
  { value: 'Professional Services', label: 'Professional Services', icon: '💼', priority: false, badge: 'bg-gray-100 text-gray-700' },
  { value: 'Media & Marketing', label: 'Media & Marketing', icon: '📣', priority: false, badge: 'bg-gray-100 text-gray-700' },
  { value: 'Transportation & Logistics', label: 'Transportation & Logistics', icon: '🚢', priority: false, badge: 'bg-gray-100 text-gray-700' },
  { value: 'Real Estate & Construction', label: 'Real Estate & Construction', icon: '🏗️', priority: false, badge: 'bg-gray-100 text-gray-700' },
  { value: 'Hospitality & Travel', label: 'Hospitality & Travel', icon: '🏨', priority: false, badge: 'bg-gray-100 text-gray-700' },
  { value: 'Government & Public Sector', label: 'Government & Public Sector', icon: '🏛️', priority: false, badge: 'bg-gray-100 text-gray-700' },
  { value: 'Environmental Services', label: 'Environmental Services', icon: '♻️', priority: false, badge: 'bg-gray-100 text-gray-700' },
  { value: 'Non-profit', label: 'Non-profit', icon: '🤝', priority: false, badge: 'bg-gray-100 text-gray-700' },
  { value: 'Other', label: 'Other', icon: '•', priority: false, badge: 'bg-gray-50 text-gray-500' },
];

export const PRIORITY_INDUSTRIES = INDUSTRY_OPTIONS.filter((option) => option.priority);

export const industryBadge = (industry: string) =>
  INDUSTRY_OPTIONS.find((option) => option.value === industry)?.badge ?? 'bg-gray-50 text-gray-500';

export const isPriorityIndustry = (industry: string) =>
  INDUSTRY_OPTIONS.some((option) => option.value === industry && option.priority);
