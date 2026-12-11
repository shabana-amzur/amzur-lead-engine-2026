// Lines of business. `value` is what the API stores on each lead (lead.lob);
// keep in sync with SEARCHES in apps/api/src/services/discoveryEngine.js.
export const LOB_OPTIONS = [
  // Cloud & Managed Services (ICP "Managed Services" tab): stored value stays 'Cloud'.
  { value: 'Cloud', label: 'Cloud & Managed Services', icon: '☁️', badge: 'bg-blue-100 text-blue-800' },
  { value: 'ERP', label: 'ERP', icon: '📊', badge: 'bg-purple-100 text-purple-800' },
  { value: 'Solution', label: 'Solution Engineering', icon: '💡', badge: 'bg-orange-100 text-orange-800' },
  { value: 'Application Development', label: 'Application Development', icon: '🧩', badge: 'bg-teal-100 text-teal-800' },
  { value: 'Legacy Modernization', label: 'Legacy Modernization', icon: '🏛️', badge: 'bg-amber-100 text-amber-800' },
  { value: 'Process Automation', label: 'Process Automation', icon: '⚙️', badge: 'bg-indigo-100 text-indigo-800' },
  // AI implementation, integration, automation and support.
  { value: 'AI', label: 'AI Services', icon: '✨', badge: 'bg-violet-100 text-violet-800' },
  // Extended Team: a dedicated team working as part of the client's (on-site,
  // remote or hybrid); Offshore Extended Team: the same, from another country.
  { value: 'Extended', label: 'Extended Team', icon: '🤝', badge: 'bg-rose-100 text-rose-800' },
  { value: 'Offshore', label: 'Offshore Extended Team', icon: '🌍', badge: 'bg-pink-100 text-pink-800' },
  { value: 'Staffing', label: 'IT Staffing', icon: '👥', badge: 'bg-green-100 text-green-800' },
];

export const LOBS = LOB_OPTIONS.map((option) => option.value);

// The services offered in dropdowns (dashboard filters, Searches page). Offshore
// Extended Team is left out (user, 2026-12-11: "remove offshore extended team
// service category from drop down"; off the sidebar since 2026-12-07); it stays
// in LOB_OPTIONS so any lead filed under it still shows its label and badge.
export const LOB_DROPDOWN_OPTIONS = LOB_OPTIONS.filter((option) => option.value !== 'Offshore');

export const lobLabel = (lob: string) => LOB_OPTIONS.find((option) => option.value === lob)?.label ?? lob;

export const lobBadge = (lob: string) =>
  LOB_OPTIONS.find((option) => option.value === lob)?.badge ?? 'bg-gray-100 text-gray-800';

// A website enquiry from someone asking Amzur for a job: not a lead for any
// service, so it is tagged "Job seeker" instead (the API sends enquiry.status).
export const isJobSeeker = (lead: any) => lead?.enquiry?.status === 'job_seeker';
export const serviceLabel = (lead: any) => (isJobSeeker(lead) ? 'Job seeker' : lead?.lob ? lobLabel(lead.lob) : 'Service to be confirmed');
export const serviceBadge = (lead: any) => (isJobSeeker(lead) ? 'bg-gray-100 text-gray-600' : lobBadge(lead?.lob));
