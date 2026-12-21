'use client';

import useSWR from 'swr';
import { activityAPI, authAPI, leadsAPI, scanAPI } from '@/lib/api';
import { LOB_DROPDOWN_OPTIONS, lobLabel, isJobSeeker, serviceBadge, serviceLabel } from '@/lib/lobs';
import { INDUSTRY_OPTIONS, PRIORITY_INDUSTRIES, industryBadge, isPriorityIndustry } from '@/lib/industries';
import { isLinkedInLead, leadSource } from '@/lib/sources';
import { ICP_OPTIONS, REVENUE_BANDS, revenueBand, SIGNAL_TYPES, SOURCE_TYPES, VENDOR_STATUS_OPTIONS, icpStatus, signalType, sourceType, vendorStatus } from '@/lib/signals';
import { REGION_OPTIONS, leadRegion, regionLabel, shortLocation } from '@/lib/regions';
import { useRouter } from 'next/navigation';
import SidebarIcon, { INDUSTRY_ICONS, SERVICE_ICONS } from '@/components/SidebarIcon';
import VerifiedCheckbox from '@/components/VerifiedCheckbox';
import OutsourcingProspects from '@/components/OutsourcingProspects';
import FollowUpControls from '@/components/FollowUpControls';
import { QuickNote } from '@/components/LeadNotes';
import NotRelevantReason from '@/components/NotRelevantReason';
import { ConfirmDelete, DeleteOne, SelectBox, SelectionBar } from '@/components/NotRelevantDelete';
import { NewJobTag } from '@/components/NewJobs';
import { HiringTypeTag, hiringTypeTag } from '@/components/HiringTypePanel';
import RfpFeeTag, { RfpFeeReason, rfpFeeTag } from '@/components/RfpFeeTag';
import GoogleSignIn from '@/components/GoogleSignIn';
import { notRelevantByLine } from '@/components/NotRelevantCheckbox';
import { leadMatchesSearch, searchTerms } from '@/lib/leadSearch';
import { isHighScore, scoreClassLabel, scoreTone } from '@/lib/scoreTone';
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

// The dashboard's view (filters, sidebar view, scroll position) is kept for
// this browser tab, so coming back from a lead returns to the same place.
const VIEW_KEY = 'lead-engine:dashboard-view';
const CAME_FROM_DASHBOARD_KEY = 'lead-engine:came-from-dashboard';
const leadHref = (lead: any) => `/dashboard/leads/${lead.id}`;

type SavedView = { filters: Filters; activeView: string; scrollTop: number; page?: number };
function readSavedView(): SavedView | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(VIEW_KEY) || 'null');
    return saved && saved.filters ? saved : null;
  } catch {
    return null;
  }
}

// dateFrom / dateTo: the date a lead was found ("Discovered"), as YYYY-MM-DD in local time; 'all' = open.
type Filters = { quick: string; icp: string; region: string; score: string; source: string; signal: string; status: string; service: string; industry: string; revenue: string; dateFrom: string; dateTo: string };
const NO_FILTERS: Filters = { quick: 'all', icp: 'all', region: 'all', score: 'all', source: 'all', signal: 'all', status: 'all', service: 'all', industry: 'all', revenue: 'all', dateFrom: 'all', dateTo: 'all' };

// The number cards: which leads each one counts (and lists when clicked).
const DAY_MS = 86400000;
// All leads are loaded at once (counts, filters and the table work on the full
// set); well above current volumes so the totals are never cut off.
const LEADS_LIMIT = 1000;
// Opportunities shown per page of the table, with page navigation below it (user, 2026-12-17).
const PAGE_SIZE = 15;
const startOfDay = (offsetDays = 0) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime() - offsetDays * DAY_MS;
};
const foundToday = (lead: any) => new Date(lead.discoveredAt).getTime() >= startOfDay(0);
const foundYesterday = (lead: any) => {
  const t = new Date(lead.discoveredAt).getTime();
  return t >= startOfDay(1) && t < startOfDay(0);
};
const foundThisWeek = (lead: any) => new Date(lead.discoveredAt).getTime() >= startOfDay(6);
// Score column filter (2026-12-07): 75 and above (high score), 1–74, and 0.
const SCORE_OPTIONS = [
  { value: '75+', label: '75 and above' },
  { value: 'under-75', label: 'Below 75' },
  { value: '0', label: '0' },
];
const scoreBand = (lead: any) => (lead.leadScore >= 75 ? '75+' : lead.leadScore > 0 ? 'under-75' : '0');
// IT Staffing: High Priority (80+) counts as high intent (2026-12-14).
const isHighIntent = (lead: any) => isHighScore(lead) && vendorStatus(lead) !== 'review';
// 'latest-scan': the leads the latest scan that found any added (lead.isNew from the API).
const QUICK_LABELS: Record<string, string> = { 'new-today': 'New today', 'high-intent': 'High intent (75+)', 'latest-scan': 'New from the latest scan' };

// A filter can hold several values ("USA|Europe"); 'all' means none picked.
// A lead matches a filter when it matches any of its values.
const SEP = '|';
const picked = (value: string) => (value === 'all' ? [] : value.split(SEP));
const anyOf = (value: string, leadValue: string) => value === 'all' || picked(value).includes(leadValue);

// A date as YYYY-MM-DD in the viewer's time zone.
const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const inDateRange = (lead: any, from: string, to: string) => {
  if (from === 'all' && to === 'all') return true;
  if (!lead.discoveredAt) return false;
  const day = localDay(new Date(lead.discoveredAt));
  return (from === 'all' || day >= from) && (to === 'all' || day <= to);
};

function matchesFilters(lead: any, filters: Filters) {
  return (
    inDateRange(lead, filters.dateFrom, filters.dateTo) &&
    (filters.quick === 'all' ||
      (filters.quick === 'new-today' && foundToday(lead)) ||
      (filters.quick === 'high-intent' && isHighIntent(lead)) ||
      (filters.quick === 'latest-scan' && lead.isNew)) &&
    anyOf(filters.icp, icpStatus(lead)) &&
    anyOf(filters.region, leadRegion(lead)) &&
    anyOf(filters.score, scoreBand(lead)) &&
    anyOf(filters.source, sourceType(lead)) &&
    anyOf(filters.signal, signalType(lead)) &&
    anyOf(filters.status, vendorStatus(lead)) &&
    anyOf(filters.service, lead.lob) &&
    anyOf(filters.industry, lead.industry || 'Other') &&
    anyOf(filters.revenue, revenueBand(lead).band)
  );
}

// Filter bar buttons: "Label: value ▾", blue when active.
const pillClass = (active: boolean) =>
  `inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors focus:outline-none focus:ring-2 focus:ring-blue-200 ${
    active ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'
  }`;
const Chevron = () => (
  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-gray-400" aria-hidden>
    <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// A labelled dropdown with checkboxes: pick one or several values.
function FilterSelect({
  label,
  value,
  onChange,
  options,
  hint = 'Pick one or more',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; count: number }[];
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const selected = picked(value);
  const active = selected.length > 0;

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const toggle = (optionValue: string) => {
    const next = selected.includes(optionValue) ? selected.filter((v) => v !== optionValue) : [...selected, optionValue];
    onChange(next.length ? next.join(SEP) : 'all');
  };
  const summary = !active
    ? 'All'
    : selected.length === 1
      ? options.find((option) => option.value === selected[0])?.label || selected[0]
      : `${selected.length} selected`;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={pillClass(active)}
        title={active ? selected.map((v) => options.find((o) => o.value === v)?.label || v).join(', ') : `All ${label.toLowerCase()}`}
      >
        <span className={active ? 'text-blue-600' : 'text-gray-500'}>{label}</span>
        <span className="max-w-[10rem] truncate font-medium">{summary}</span>
        <Chevron />
      </button>
      {open && (
        <div role="listbox" aria-multiselectable="true" className="absolute left-0 top-full z-30 mt-1 min-w-[14rem] max-w-[calc(100vw-2rem)] max-h-80 overflow-y-auto scrollbar-visible rounded-md border border-gray-200 bg-white py-1 shadow-lg">
          <div className="flex items-center justify-between px-3 py-1.5 text-[11px] text-gray-500 border-b border-gray-100">
            <span>{hint}</span>
            {active && (
              <button type="button" onClick={() => onChange('all')} className="text-blue-600 hover:text-blue-800">
                Clear
              </button>
            )}
          </div>
          {options.map((option) => {
            const checked = selected.includes(option.value);
            const disabled = option.count === 0 && !checked;
            return (
              <label
                key={option.value}
                className={`flex items-center gap-2 px-3 py-1.5 text-xs ${disabled ? 'text-gray-300 cursor-default' : 'text-gray-700 hover:bg-gray-50 cursor-pointer'}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(option.value)}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-200"
                />
                <span className="flex-1">{option.label}</span>
                <span className="text-gray-400">{option.count}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

// The date range covers the last 30 days only (today included): leads are
// acted on while fresh, and older ones aren't in the lists.
const DATE_RANGE_DAYS = 30;
function earliestDay() {
  const d = new Date();
  d.setDate(d.getDate() - (DATE_RANGE_DAYS - 1));
  return localDay(d);
}

// Quick picks for the date range, and how a range reads ("Last 7 days", "1 Dec – 7 Dec").
function datePresets(): { label: string; from: string; to: string }[] {
  const daysAgo = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return localDay(d);
  };
  const today = localDay(new Date());
  const now = new Date();
  const monthStart = localDay(new Date(now.getFullYear(), now.getMonth(), 1));
  return [
    { label: 'Today', from: today, to: today },
    { label: 'Yesterday', from: daysAgo(1), to: daysAgo(1) },
    { label: 'Last 7 days', from: daysAgo(6), to: today },
    { label: 'Last 30 days', from: daysAgo(29), to: today },
    { label: 'This month', from: monthStart, to: today },
  ];
}
function dateRangeLabel(from: string, to: string) {
  if (from === 'all' && to === 'all') return 'Any time';
  const preset = datePresets().find((p) => p.from === from && p.to === to);
  if (preset) return preset.label;
  const short = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
  if (from !== 'all' && to !== 'all') return from === to ? short(from) : `${short(from)} – ${short(to)}`;
  return from !== 'all' ? `From ${short(from)}` : `Until ${short(to)}`;
}

// Date range on the date a lead was found ("Discovered"): quick picks or a custom range.
function DateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const active = from !== 'all' || to !== 'all';

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const today = localDay(new Date());
  const minDay = earliestDay();
  // Keep typed dates inside the last 30 days.
  const clamp = (day: string) => (!day ? 'all' : day < minDay ? minDay : day > today ? today : day);
  const presets = datePresets();
  const preset = presets.find((p) => p.from === from && p.to === to);
  const summary = dateRangeLabel(from, to);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={pillClass(active)}
        title="Filter by the date the lead was found (Discovered)"
      >
        <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 ${active ? 'text-blue-600' : 'text-gray-400'}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
        <span className={active ? 'text-blue-600' : 'text-gray-500'}>Found</span>
        <span className="font-medium">{summary}</span>
        <Chevron />
      </button>
      {open && (
        <div role="dialog" aria-label="Date found" className="absolute left-0 top-full z-30 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-md border border-gray-200 bg-white p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between text-[11px] text-gray-500">
            <span>Date the lead was found · last {DATE_RANGE_DAYS} days only</span>
            {active && (
              <button type="button" onClick={() => onChange('all', 'all')} className="text-blue-600 hover:text-blue-800">
                Clear
              </button>
            )}
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  onChange(p.from, p.to);
                  setOpen(false);
                }}
                className={`rounded-md border px-2 py-1 text-xs ${
                  preset?.label === p.label ? 'border-blue-400 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] text-gray-500">
              From
              <input
                type="date"
                value={from === 'all' ? '' : from}
                min={minDay}
                max={to === 'all' ? today : to}
                onChange={(event) => onChange(clamp(event.target.value), to)}
                className="mt-0.5 w-full rounded-md border border-gray-300 px-1.5 py-1 text-xs text-gray-800"
              />
            </label>
            <label className="block text-[11px] text-gray-500">
              To
              <input
                type="date"
                value={to === 'all' ? '' : to}
                min={from === 'all' ? minDay : from}
                max={today}
                onChange={(event) => onChange(from, clamp(event.target.value))}
                className="mt-0.5 w-full rounded-md border border-gray-300 px-1.5 py-1 text-xs text-gray-800"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

// Shorter sidebar names for long service / industry names (full name on hover).
const SIDEBAR_SHORT: Record<string, string> = {
  'Cloud & Managed Services': 'Cloud & Managed',
  'Application Development': 'App Development',
  'Pharma & Life Sciences': 'Pharma & Life Sci.',
  'MedTech & Diagnostics': 'MedTech',
  'Distribution & Wholesale': 'Distribution',
  'Financial Services': 'Finance',
};

// Signal-type colours for the opportunities bar: fixed slot per type, in
// SIGNAL_TYPES order (validated categorical palette, light mode).
const SIGNAL_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];

/** Marks a lead the latest scan that found leads added. */
const NewTag = () => (
  <span className="ml-1.5 rounded bg-[#2f0a4d] px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-white">New</span>
);

/** "just now", "12 min ago", "3 h ago", "2 days ago". */
function timeAgoShort(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export default function DashboardPage() {
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // Phones / tablets: the sidebar is a drawer, and the filters fold away.
  const [navOpen, setNavOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Sidebar sections the user collapsed (Services, Priority industries), remembered in this browser.
  const [closedSections, setClosedSections] = useState<string[]>([]);
  useEffect(() => {
    try {
      setClosedSections(JSON.parse(localStorage.getItem('sidebar-closed') || '[]'));
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem('sidebar-closed', JSON.stringify(closedSections));
    } catch {}
  }, [closedSections]);
  // Free-text search over the table (company, need, service, location, author).
  const [search, setSearch] = useState('');
  // 'dashboard' scrolls to the top; 'all' jumps to the table. Both clear filters.
  const [activeView, setActiveView] = useState('dashboard');
  // Page of the opportunities table (PAGE_SIZE a page).
  const [pageNo, setPageNo] = useState(1);
  const hasFilters = Object.values(filters).some((value) => value !== 'all');

  // Restore the saved view when the dashboard opens (filters now, scroll once
  // the leads are on the page), and keep saving it as it changes.
  const savedView = useRef<SavedView | null>(null);
  const restoredScroll = useRef(false);
  const [viewRestored, setViewRestored] = useState(false);
  useEffect(() => {
    savedView.current = readSavedView();
    if (savedView.current) {
      setFilters({ ...NO_FILTERS, ...savedView.current.filters });
      // Unverified NetSuite has no sidebar item any more (2026-12-15): back to the dashboard.
      setActiveView(savedView.current.activeView === 'netsuite-unverified' ? 'dashboard' : savedView.current.activeView || 'dashboard');
      setPageNo(savedView.current.page || 1);
    }
    setViewRestored(true);
  }, []);
  const saveView = useCallback(
    (scrollTop?: number) => {
      if (!viewRestored) return;
      const main = document.getElementById('dashboard-main');
      try {
        sessionStorage.setItem(
          VIEW_KEY,
          JSON.stringify({ filters, activeView, page: pageNo, scrollTop: scrollTop ?? main?.scrollTop ?? 0 })
        );
      } catch {
        // storage unavailable (private mode): the view just isn't remembered
      }
    },
    [filters, activeView, pageNo, viewRestored]
  );
  // A new filter, search or list starts again at page 1 (not the restore itself).
  const listKey = JSON.stringify([filters, search, activeView]);
  const lastListKey = useRef<string | null>(null);
  useEffect(() => {
    if (!viewRestored) return;
    if (lastListKey.current !== null && lastListKey.current !== listKey) setPageNo(1);
    lastListKey.current = listKey;
  }, [listKey, viewRestored]);
  useEffect(() => {
    saveView();
  }, [saveView]);
  useEffect(() => {
    const main = document.getElementById('dashboard-main');
    if (!main) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => saveView(main.scrollTop), 150);
    };
    main.addEventListener('scroll', onScroll);
    return () => {
      clearTimeout(timer);
      main.removeEventListener('scroll', onScroll);
    };
  }, [saveView]);

  const scrollToTable = () =>
    document.getElementById('opportunities')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const setFilter = (key: keyof Filters, value: string) => setFilters((current) => ({ ...current, [key]: value }));

  // Sidebar shortcuts toggle one filter and jump to the table.
  const toggleFilter = (key: keyof Filters, value: string) => {
    setFilters((current) => {
      const list = picked(current[key]);
      const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
      return { ...current, [key]: next.length ? next.join(SEP) : 'all' };
    });
    scrollToTable();
  };

  const selectView = (view: 'dashboard' | 'all' | 'older' | 'not-relevant' | 'verified' | 'netsuite-unverified' | 'offshore-users') => {
    setActiveView(view);
    // The list opened, for the admin's journey view (the page itself is recorded by AuthGate).
    if (view !== activeView) activityAPI.view('/dashboard', view);
    setFilters(NO_FILTERS);
    if (view === 'dashboard' || view === 'older' || view === 'not-relevant' || view === 'verified' || view === 'netsuite-unverified' || view === 'offshore-users') {
      document.getElementById('dashboard-main')?.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      scrollToTable();
    }
  };


  // Fetch all leads
  const olderView = activeView === 'older';
  // "Not relevant" group: leads the team ticked as not relevant.
  const notRelevantView = activeView === 'not-relevant';
  // "Verified" group: leads the team ticked as verified by marketing.
  const verifiedView = activeView === 'verified';
  // "Unverified NetSuite": NetSuite leads not yet shown to be NetSuite users (2026-12-07).
  const netsuiteUnverifiedView = activeView === 'netsuite-unverified';
  // "Outsourcing prospects" (was "Use offshore teams"): companies whose job ad shows they already work with an
  // offshore or outside team, no current need stated (user, 2026-12-15).
  const offshoreUsersView = activeView === 'offshore-users';
  const listView = olderView ? 'older' : notRelevantView ? 'not_relevant' : verifiedView ? 'verified' : netsuiteUnverifiedView ? 'netsuite_unverified' : offshoreUsersView ? 'offshore_users' : null;
  // With a date range picked, the list covers the whole 30-day window, so leads
  // from the Older group (posted 20-30 days ago) show when they fall in the range.
  const dateRangeActive = filters.dateFrom !== 'all' || filters.dateTo !== 'all';
  const recentDaysParam = !listView && dateRangeActive ? String(DATE_RANGE_DAYS) : null;
  const { data: leadsData, error: leadsError, mutate: refreshLeads } = useSWR(
    listView
      ? `/api/leads?limit=${LEADS_LIMIT}&view=${listView}`
      : `/api/leads?limit=${LEADS_LIMIT}&includeInternal=true${recentDaysParam ? `&recentDays=${recentDaysParam}` : ''}`,
    () =>
      leadsAPI.getAll(
        listView
          ? { page: 1, limit: LEADS_LIMIT, view: listView }
          : { page: 1, limit: LEADS_LIMIT, includeInternal: 'true', ...(recentDaysParam ? { recentDays: recentDaysParam } : {}) }
      ),
    { keepPreviousData: true }
  );
  const notRelevantCount: number = leadsData?.notRelevantCount ?? 0;
  const verifiedCount: number = leadsData?.verifiedCount ?? 0;
  // Kept from the last list that reported it (the Older / Verified lists don't).
  const [netsuiteUnverifiedCount, setNetsuiteUnverifiedCount] = useState(0);
  useEffect(() => {
    if (typeof leadsData?.netsuiteUnverifiedCount === 'number') setNetsuiteUnverifiedCount(leadsData.netsuiteUnverifiedCount);
  }, [leadsData?.netsuiteUnverifiedCount]);
  // Kept from the last list that reported it (the Older list doesn't).
  const [offshoreUsersCount, setOffshoreUsersCount] = useState(0);
  useEffect(() => {
    if (typeof leadsData?.offshoreUsersCount === 'number') setOffshoreUsersCount(leadsData.offshoreUsersCount);
  }, [leadsData?.offshoreUsersCount]);
  // The Older tab's count, from whichever list is loaded (both report it).
  const olderCount: number = leadsData?.olderCount ?? 0;

  useEffect(() => {
    if (!leadsData || restoredScroll.current || !viewRestored) return;
    restoredScroll.current = true;
    const top = savedView.current?.scrollTop || 0;
    if (top > 0) requestAnimationFrame(() => document.getElementById('dashboard-main')?.scrollTo({ top }));
  }, [leadsData, viewRestored]);

  // Fetch latest scan
  const { data: scanData, mutate: refreshLatestScan } = useSWR('/api/scan/latest', () => scanAPI.getLatest());
  // The admin sees the sign-in log link (the API decides who the admin is).
  const { data: session } = useSWR('/api/auth/verify', () => authAPI.verify());

  // Fetch scan history
  const { data: historyData, mutate: refreshHistory } = useSWR('/api/scan/history', () => scanAPI.getHistory({ limit: 5 }));

  // Scans spend paid search credits, so the API runs at most one per day: the
  // first visit of the day scans; later visits and "Refresh Results" reload
  // the saved leads. Existing leads show immediately either way.
  // The lead just moved to / from "Not relevant", for "Undo" (it leaves the list at once).
  const [refreshMessage, setRefreshMessage] = useState('');
  // Not relevant list: the opportunities ticked, and those waiting for "Delete?" to be confirmed.
  const [ticked, setTicked] = useState<string[]>([]);
  const [toDelete, setToDelete] = useState<any[]>([]);
  const [deleteMessage, setDeleteMessage] = useState('');
  useEffect(() => {
    setTicked([]);
    setToDelete([]);
    setDeleteMessage('');
  }, [activeView]);
  const tick = (id: string) => {
    setDeleteMessage('');
    setTicked((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]));
  };
  const checkingRef = useRef(false);

  // What a scan reported, as the line under the "Updated" pill.
  const showScanResult = (result: any) => {
    if (result.status === 'completed') {
      const count = result.newLeadsFound || 0;
      const found = count > 0 ? `${count} new lead${count === 1 ? '' : 's'} found.` : 'No new leads found.';
      // The email alert to the marketing inbox (lib/alerts.js): sent, or why not.
      const alert = result.alert;
      const emailed = alert?.sent
        ? ` Emailed ${alert.count} lead${alert.count === 1 ? '' : 's'} to the marketing team.`
        : alert && (alert.error || (alert.count > 0 && alert.reason))
          ? ` Email alert not sent: ${alert.error || alert.reason}.`
          : '';
      setRefreshMessage(
        result.webSearchUnavailable
          ? `${found}${emailed} Web search is paused (search provider limit reached); free news sources still ran.`
          : `${found}${emailed}`
      );
    } else if (result.status === 'skipped') {
      // The "Updated …" pill already says when.
      setRefreshMessage('');
    } else if (result.status === 'search_unavailable') {
      setRefreshMessage(
        result.error?.status === 432
          ? 'Lead search is paused: the Tavily search account has reached its usage limit. Showing existing leads.'
          : 'Lead search is unavailable right now. Showing existing leads.'
      );
    } else if (result.status === 'in_progress') {
      setRefreshMessage('A scan is already running; results will appear shortly.');
    }
  };

  // Manual full scan, for the admin only (user, 2026-12-09); the API checks who
  // is asking and runs it outside the one-full-scan-a-day limit.
  const [manualScanning, setManualScanning] = useState(false);
  const runManualScan = async () => {
    if (manualScanning) return;
    if (!window.confirm('Run a full scan of every source now? It uses paid search credits and takes a few minutes.')) return;
    setManualScanning(true);
    setRefreshMessage('Scanning every source… this takes a few minutes.');
    try {
      showScanResult(await scanAPI.trigger());
    } catch (error: any) {
      setRefreshMessage(error?.message ? `Manual scan: ${error.message}` : 'The manual scan failed. Try again later.');
    } finally {
      await Promise.all([refreshLeads(), refreshLatestScan(), refreshHistory()]);
      setManualScanning(false);
    }
  };

  // On page load: runs the day's scan if it hasn't run yet, else just loads the
  // leads. Scans run on the schedule only ("Refresh results" removed 2026-12-07).
  const checkForNewLeads = useCallback(async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setRefreshMessage('Loading leads…');

    try {
      const result = await scanAPI.refresh();
      showScanResult(result);
    } catch (error) {
      setRefreshMessage('Could not check for new leads right now. Showing existing leads.');
    } finally {
      await Promise.all([refreshLeads(), refreshLatestScan(), refreshHistory()]);
      checkingRef.current = false;
    }
  }, [refreshLeads, refreshLatestScan, refreshHistory]);

  useEffect(() => {
    checkForNewLeads();
    // Run once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Internal tests (forms sent from an Amzur address) appear only under
  // Website opportunities → Enquiries, never in totals or other lists.
  const isInternalTest = (lead: any) => lead?.enquiry?.status === 'internal';
  const internalTests = (leadsData?.leads || []).filter(isInternalTest);
  const leads = (leadsData?.leads || []).filter((lead: any) => !isInternalTest(lead));
  
  // Calculate metrics
  const totalLeads = leads.length;
  // Review-required leads aren't qualified yet, so they never count as high intent.
  const highIntentLeads = leads.filter(isHighIntent).length;
  const tenderLeads = leads.filter((l: any) => signalType(l) === 'Tender / RFP');
  const tenders = tenderLeads.length;
  const websiteEnquiries = leads.filter((l: any) => signalType(l) === 'Website enquiry').length + internalTests.length;
  const hiringLeads = leads.filter((l: any) => signalType(l) === 'Hiring');
  const hiringCompanies = hiringLeads.length;
  const newToday = leads.filter(foundToday).length;
  const newYesterday = leads.filter(foundYesterday).length;
  const newThisWeek = leads.filter(foundThisWeek).length;
  const highIntentThisWeek = leads.filter((l: any) => isHighIntent(l) && foundThisWeek(l)).length;
  const hiringThisWeek = hiringLeads.filter(foundThisWeek).length;
  // Tenders whose deadline (from the notice or set on the lead) is within 7 days.
  const tendersClosingSoon = tenderLeads.filter((l: any) => {
    const due = l.signals?.rfp?.deadline || l.signals?.rfp?.detectedDeadline;
    const deadline = due ? new Date(`${due}T23:59:59`).getTime() : null;
    return deadline !== null && deadline >= Date.now() && deadline - Date.now() <= 7 * DAY_MS;
  }).length;

  // Clicking a number card shows exactly the leads it counts.
  const showCard = (card: 'total' | 'new-today' | 'high-intent' | 'latest-scan' | 'tenders' | 'hiring') => {
    const next: Filters =
      card === 'new-today' || card === 'high-intent' || card === 'latest-scan'
        ? { ...NO_FILTERS, quick: card }
        : card === 'tenders'
          ? { ...NO_FILTERS, signal: 'Tender / RFP' }
          : card === 'hiring'
            ? { ...NO_FILTERS, signal: 'Hiring' }
            : NO_FILTERS;
    setActiveView('all');
    setFilters(next);
    scrollToTable();
  };
  const cardActive = (card: string) =>
    card === 'total'
      ? !hasFilters
      : card === 'tenders'
        ? filters.signal === 'Tender / RFP'
        : card === 'hiring'
          ? filters.signal === 'Hiring'
          : filters.quick === card;

  // "Not relevant" is marked on the lead page only (dashboard column removed
  // 2026-12-07 to save space).
  const showingEnquiries = picked(filters.signal).includes('Website enquiry');

  // Open a lead's page, remembering the dashboard view to come back to.
  const openLead = (lead: any) => {
    saveView();
    try {
      sessionStorage.setItem(CAME_FROM_DASHBOARD_KEY, '1');
    } catch {
      // storage unavailable: Back still opens the dashboard
    }
    router.push(leadHref(lead));
  };
  // Ctrl / Cmd / Shift-click and middle-click open the lead in a new tab, as on a link.
  const wantsNewTab = (event: ReactMouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1;
  const clickLead = (event: ReactMouseEvent, lead: any) => {
    if (wantsNewTab(event)) window.open(leadHref(lead), '_blank', 'noopener');
    else openLead(lead);
  };
  const middleClickLead = (event: ReactMouseEvent, lead: any) => {
    if (event.button === 1) window.open(leadHref(lead), '_blank', 'noopener');
  };
  // The company name is a real link, so right-click > Open in new tab works too.
  const leadLink = (lead: any) => (
    <a
      href={leadHref(lead)}
      onClick={(event) => {
        event.stopPropagation();
        if (wantsNewTab(event)) return; // the browser opens the new tab
        event.preventDefault();
        openLead(lead);
      }}
      onAuxClick={(event) => event.stopPropagation()}
    >
      {lead.companyName}
    </a>
  );

  // Phrases work too: "hiring for java" finds companies with open Java roles (lib/leadSearch).
  const terms = searchTerms(search);
  const matchesSearch = (lead: any) => leadMatchesSearch(lead, terms);
  const activeFilters: Filters = filters;
  const filteredLeads = [...leads, ...(showingEnquiries ? internalTests : [])].filter(
    (lead: any) => matchesFilters(lead, activeFilters) && matchesSearch(lead)
  );
  // The page of the table shown now; a page past the end (leads removed) shows the last one.
  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const currentPage = Math.min(pageNo, totalPages);
  const pageLeads = filteredLeads.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const goToPage = (page: number) => {
    setPageNo(Math.min(Math.max(1, page), totalPages));
    scrollToTable();
  };
  // Only what the list shows now: a filter or search never hides something about to be deleted.
  const tickedLeads = filteredLeads.filter((lead: any) => ticked.includes(lead.id));
  const industryCount = (industry: string) => leads.filter((l: any) => (l.industry || 'Other') === industry).length;

  // Option counts respect the other active filters, e.g. Industry counts
  // within the selected Source and Service.
  const countWith = (key: keyof Filters, value: string) =>
    leads.filter((lead: any) => matchesFilters(lead, { ...activeFilters, [key]: value })).length;

  // Column-heading filters (Industry, LOB, Source): the same filters as the
  // filter bar above, one value at a time; options show how many leads each has.
  const headerFilter = (key: 'industry' | 'service' | 'source' | 'score', label: string, options: { value: string; label: string }[], width: string) => {
    const chosen = picked(filters[key]);
    const value = chosen.length === 0 ? 'all' : chosen.length === 1 ? chosen[0] : '__several';
    // Industry lists every industry, (0) included (user, 2026-12-16: "let industry
    // drop down have all the industries"); the others list only what has leads.
    const shown = options
      .map((option) => ({ ...option, count: countWith(key, option.value) }))
      .filter((option) => key === 'industry' || option.count > 0 || chosen.includes(option.value));
    return (
      <th className="px-3 py-2 text-left whitespace-nowrap">
        <select
          value={value}
          onChange={(e) => e.target.value !== '__several' && setFilter(key, e.target.value)}
          title={`Show only leads in one ${label.toLowerCase()}`}
          style={{ width, maxWidth: '100%' }}
          className={`-ml-1 cursor-pointer truncate rounded-md border py-0.5 pl-1 pr-6 text-xs font-medium uppercase ${
            value === 'all' ? 'border-transparent bg-transparent text-gray-500 hover:border-gray-200' : 'border-[#2f0a4d] bg-purple-50 text-[#2f0a4d]'
          }`}
        >
          <option value="all">{value === 'all' ? label : `All ${({ LOB: 'LOBs', Industry: 'industries', Score: 'scores' } as Record<string, string>)[label] || 'sources'}`}</option>
          {chosen.length > 1 && <option value="__several">{label}: {chosen.length} picked</option>}
          {shown.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label} ({option.count})
            </option>
          ))}
        </select>
      </th>
    );
  };


  const latestScan = scanData?.scan;
  const scanHistory = historyData?.scans || [];
  // New leads from the latest scan that found any (the API marks them isNew and lists them first).
  const latestFinds: { scanAt: string; found: number; shown: number } | null = leadsData?.latestFinds ?? null;
  const newShown = latestFinds?.shown ?? 0;

  return (
    <div className="flex h-dvh bg-gray-50 lg:min-h-[700px]">
      {/* Phones / tablets: dim the page behind the open sidebar; tap to close. */}
      {navOpen && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setNavOpen(false)} aria-hidden />}
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[248px] min-w-[248px] flex-col border-r border-gray-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          navOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}
      >
        <div className="px-5 pt-5 pb-4" style={{ backgroundColor: '#2f0a4d' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/amzur-logo-white.png" alt="Amzur Technologies" width={140} height={46} className="w-[140px] h-auto" />
          <div className="mt-3 flex items-center gap-2 text-[13px] font-medium text-white/90">
            <span className="h-1.5 w-1.5 rounded-full bg-green-400" />
            Lead Discovery Engine
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Lead groups">
          {(() => {
            const item = ({ id, icon, label, count, active, onClick, title }: { id: string; icon: string; label: string; count?: number | string; active: boolean; onClick: () => void; title?: string }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onClick();
                  setNavOpen(false);
                }}
                title={title || label}
                aria-current={active ? 'page' : undefined}
                className={`group relative mb-0.5 flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[13px] transition-colors ${
                  active ? 'bg-[#2f0a4d]/[0.07] font-medium text-[#2f0a4d]' : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#2f0a4d]" />}
                <SidebarIcon name={icon} className={`h-4 w-4 shrink-0 ${active ? 'text-[#2f0a4d]' : 'text-gray-400 group-hover:text-gray-600'}`} />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {count !== undefined && count !== '' && (
                  <span
                    className={`min-w-[22px] rounded-full px-1.5 py-0.5 text-center text-[11px] tabular-nums ${
                      Number(count) === 0
                        ? 'text-gray-300'
                        : active
                          ? 'bg-white text-[#2f0a4d] shadow-sm'
                          : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
            const section = (id: string, label: string, children: React.ReactNode, collapsible = false) => {
              const closed = collapsible && closedSections.includes(id);
              return (
                <div key={id} className="mt-5 first:mt-0">
                  {collapsible ? (
                    <button
                      type="button"
                      onClick={() => setClosedSections((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))}
                      aria-expanded={!closed}
                      className="mb-1 flex w-full items-center justify-between rounded px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400 hover:text-gray-600"
                    >
                      {label}
                      <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 transition-transform ${closed ? '-rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>
                  ) : (
                    <div className="mb-1 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{label}</div>
                  )}
                  {!closed && children}
                </div>
              );
            };
            return (
              <>
                {section(
                  'discover',
                  'Discover',
                  <>
                    {item({ id: 'dashboard', icon: 'dashboard', label: 'Dashboard', active: activeView === 'dashboard' && !hasFilters, onClick: () => selectView('dashboard') })}
                    {item({ id: 'all', icon: 'list', label: 'All leads', count: olderView ? '' : totalLeads, active: activeView === 'all' && !hasFilters, onClick: () => selectView('all') })}
                    {item({ id: 'verified', icon: 'check', label: 'Verified', count: verifiedCount, active: verifiedView, onClick: () => selectView('verified'), title: 'Leads ticked as verified by marketing' })}
                    {item({
                      id: 'older',
                      icon: 'archive',
                      label: 'Older leads',
                      count: olderCount,
                      active: olderView,
                      onClick: () => selectView('older'),
                      title: `Leads posted ${leadsData?.olderWindow?.from ?? 20}–${leadsData?.olderWindow?.to ?? 30} days ago`,
                    })}
                    {item({ id: 'not-relevant', icon: 'x', label: 'Not relevant', count: notRelevantCount, active: notRelevantView, onClick: () => selectView('not-relevant'), title: 'Leads ticked as not relevant. Untick one to move it back.' })}
                    {/* Unverified NetSuite removed from the sidebar (user, 2026-12-15). */}
                    {item({
                      id: 'offshore-users',
                      icon: 'globe',
                      label: 'Outsourcing prospects',
                      count: offshoreUsersCount,
                      active: offshoreUsersView,
                      onClick: () => selectView('offshore-users'),
                      title: 'Outsourcing prospects: companies whose job ads show they already work with an offshore or outside development team. No current need is stated.',
                    })}
                    {item({ id: 'searches', icon: 'search', label: 'Searches', active: false, onClick: () => router.push('/dashboard/searches'), title: 'How each lead search performs: runs, results and the leads it found' })}
                  </>
                )}
                {section(
                  'sales',
                  'Sales',
                  <>
                    {item({
                      id: 'sales',
                      icon: 'user',
                      label: 'Sales leads',
                      count: leadsData?.salesCount ?? '',
                      active: false,
                      onClick: () => router.push('/dashboard/sales'),
                      title: 'People the sales team met and pitched to: add a lead after a meeting and ask for next steps',
                    })}
                  </>
                )}
                {section(
                  'website',
                  'Website',
                  <>
                    {item({
                      id: 'enquiries',
                      icon: 'mail',
                      label: 'Enquiries',
                      count: websiteEnquiries,
                      active: picked(filters.signal).includes('Website enquiry'),
                      onClick: () => toggleFilter('signal', 'Website enquiry'),
                      title: 'People who contacted Amzur through the website form',
                    })}
                    {item({ id: 'visitors', icon: 'globe', label: 'Visitors', active: false, onClick: () => router.push('/dashboard/visitors'), title: 'Who is browsing amzur.com, where they came from and what they read' })}
                  </>
                )}
                {session?.admin &&
                  section(
                    'admin',
                    'Admin',
                    <>
                      {item({ id: 'sign-ins', icon: 'user', label: 'Sign-ins', active: false, onClick: () => router.push('/dashboard/sign-ins'), title: 'Who signed in to the dashboard and when (only you see this)' })}
                    </>
                  )}
                {section(
                  'services',
                  'Services',
                  <>
                    {/* Offshore Extended Team taken off the sidebar (user, 2026-12-07). */}
                    {LOB_DROPDOWN_OPTIONS.map(({ value: lob, label }) =>
                      item({
                        id: `lob-${lob}`,
                        icon: SERVICE_ICONS[lob] || 'list',
                        label: SIDEBAR_SHORT[label] || label,
                        title: label,
                        count: leads.filter((l: any) => l.lob === lob).length,
                        active: picked(filters.service).includes(lob),
                        onClick: () => toggleFilter('service', lob),
                      })
                    )}
                  </>,
                  true
                )}
                {section(
                  'industries',
                  'Priority industries',
                  <>
                    {PRIORITY_INDUSTRIES.map(({ value, label }) =>
                      item({
                        id: `industry-${value}`,
                        icon: INDUSTRY_ICONS[value] || 'list',
                        label: SIDEBAR_SHORT[label] || label,
                        title: label,
                        count: industryCount(value),
                        active: picked(filters.industry).includes(value),
                        onClick: () => toggleFilter('industry', value),
                      })
                    )}
                  </>,
                  true
                )}
              </>
            );
          })()}
        </nav>

        <div className="border-t border-gray-200 px-5 py-3" title="All sources are searched daily; LinkedIn is checked about every 2 hours, each search about twice a day.">
          <div className="flex items-center gap-2 text-xs font-medium text-gray-700">
            <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
            Auto-discovery on
          </div>
          <div className="mt-0.5 pl-3.5 text-[11px] text-gray-400">Daily · LinkedIn every 2 h</div>
        </div>
      </aside>

      {/* Main Content */}
      <div id="dashboard-main" className="min-w-0 flex-1 overflow-y-auto">
        {/* Phones / tablets: top bar with the menu button. */}
        <div className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 text-white lg:hidden" style={{ backgroundColor: '#2f0a4d' }}>
          <button type="button" onClick={() => setNavOpen(true)} aria-label="Open menu" className="-ml-1 rounded-md p-1.5 hover:bg-white/10">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/amzur-logo-white.png" alt="Amzur Technologies" width={96} height={31} className="h-auto w-[96px]" />
          <span className="truncate text-sm font-medium text-white/90">Lead Discovery</span>
        </div>
        <div className="p-4 sm:p-6">
          {/* Header */}
          <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
            <div>
              <h1 className="text-xl font-semibold text-gray-900">{olderView ? 'Older leads' : notRelevantView ? 'Not relevant leads' : verifiedView ? 'Verified leads' : netsuiteUnverifiedView ? 'Unverified NetSuite leads' : offshoreUsersView ? 'Outsourcing prospects' : 'Lead Discovery Dashboard'}</h1>
              <p className="text-sm text-gray-500 mt-1">
                {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                {olderView
                  ? ` · ${totalLeads} leads posted ${leadsData?.olderWindow?.from ?? 20}–${leadsData?.olderWindow?.to ?? 30} days ago`
                  : notRelevantView
                    ? ` · ${totalLeads} leads marked not relevant`
                    : verifiedView
                      ? ` · ${totalLeads} leads verified by marketing`
                      : ''}
              </p>
            </div>
            <div className="flex w-full flex-col items-start gap-1.5 sm:w-auto sm:items-end">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                {latestScan && (
                  // Clicking shows the leads the latest scan that found any added
                  // (kept at the top of the list until the next scan finds leads).
                  <button
                    type="button"
                    onClick={() => newShown > 0 && showCard('latest-scan')}
                    disabled={newShown === 0}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs text-gray-600 ${
                      filters.quick === 'latest-scan' ? 'border-[#2f0a4d] bg-purple-50' : 'border-gray-200 bg-white'
                    } ${newShown > 0 ? 'cursor-pointer hover:border-[#2f0a4d] hover:bg-purple-50' : 'cursor-default'}`}
                    title={`Last scan ${new Date(latestScan.startedAt).toLocaleString()}. All sources are searched daily; LinkedIn about every 2 hours; watched company job boards about every hour.${
                      latestFinds
                        ? ` ${latestFinds.shown} new ${latestFinds.shown === 1 ? 'lead' : 'leads'} from the scan of ${new Date(latestFinds.scanAt).toLocaleString()}${newShown > 0 ? ': click to see them' : ''}.`
                        : ''
                    }`}
                  >
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-40 animate-ping" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
                    </span>
                    Updated {timeAgoShort(latestScan.startedAt)}
                    <span className="text-gray-300">·</span>
                    <span className={newShown > 0 ? 'font-medium text-[#2f0a4d] underline decoration-dotted underline-offset-2' : 'text-gray-900 font-medium'}>
                      {newShown} new
                    </span>
                  </button>
                )}
                {session?.admin && (
                  <button
                    type="button"
                    onClick={runManualScan}
                    disabled={manualScanning}
                    className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:border-[#2f0a4d] hover:bg-purple-50 disabled:cursor-wait disabled:opacity-60"
                    title="Admin only: run a full scan of every source now, outside the daily schedule (uses paid search credits)"
                  >
                    <SidebarIcon name="search" className="h-3.5 w-3.5" />
                    {manualScanning ? 'Scanning…' : 'Scan now'}
                  </button>
                )}
                <GoogleSignIn />
              </div>
              {refreshMessage && <span className="text-xs text-gray-500">{refreshMessage}</span>}
            </div>
          </div>

          {leadsError && (
            <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Lead data is currently unavailable. The dashboard remains accessible; try refreshing later.
            </p>
          )}

          {olderView && (
            <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              These leads were posted {leadsData?.olderWindow?.from ?? 20}–{leadsData?.olderWindow?.to ?? 30} days ago (hiring leads for Extended Team and IT
              Staffing: {leadsData?.hiringWindow?.from ?? 45}–{leadsData?.hiringWindow?.to ?? 60} days). The need may already be filled or a
              vendor chosen, so confirm it&apos;s still open before outreach. Leads older than {leadsData?.olderWindow?.to ?? 30} days are kept in the
              database but no longer shown.{' '}
              <button type="button" onClick={() => selectView('dashboard')} className="font-medium text-blue-700 hover:text-blue-900">
                ← Back to current leads
              </button>
            </div>
          )}

          {verifiedView && (
            <div className="mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
              Leads the marketing team checked by hand and ticked as <span className="font-medium">Verified by marketing</span>, most
              recently verified first, whatever their age. Untick one to remove it from this group.{' '}
              <button type="button" onClick={() => selectView('dashboard')} className="font-medium text-blue-700 hover:text-blue-900">
                ← Back to current leads
              </button>
            </div>
          )}

          {netsuiteUnverifiedView && (
            <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              NetSuite leads where it isn&apos;t yet clear the company uses NetSuite itself rather than selling NetSuite services. They are kept
              out of All leads. The company check usually settles them within a scan or two; tick <span className="font-medium">Verified</span> on
              one you&apos;ve confirmed to move it into All leads, or <span className="font-medium">Not relevant</span> if it sells NetSuite services.{' '}
              <button type="button" onClick={() => selectView('dashboard')} className="font-medium text-blue-700 hover:text-blue-900">
                ← Back to current leads
              </button>
            </div>
          )}

          {offshoreUsersView && (
            <div className="mb-5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              Companies whose job ads show they <span className="font-medium">already work with an offshore or outside development team</span>.
              No current need is stated, so they are not open requests and are kept out of All leads. They already buy this kind of
              help, so they suit a relationship pitch: introduce Amzur as an additional partner for when they need more capacity. Tick{' '}
              <span className="font-medium">Verified</span> on one you&apos;ve confirmed has a need to move it into All leads.{' '}
              <button type="button" onClick={() => selectView('dashboard')} className="font-medium text-blue-700 hover:text-blue-900">
                ← Back to current leads
              </button>
            </div>
          )}

          {notRelevantView && (
            <div className="mb-5 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
              Leads the team marked not relevant, most recent first. They are left out of every other list and count. Untick
              <span className="font-medium"> Not relevant</span> on a lead to move it back.{' '}
              <button type="button" onClick={() => selectView('dashboard')} className="font-medium text-blue-700 hover:text-blue-900">
                ← Back to current leads
              </button>
            </div>
          )}

          {/* Metrics: each card opens the leads it counts. The total card also
              shows how the total splits by signal type (High Intent is a score,
              so it overlaps all of them). */}
          {!olderView && !notRelevantView && !verifiedView && !netsuiteUnverifiedView && !offshoreUsersView && (() => {
            const composition = SIGNAL_TYPES.map(({ value, label }, index) => ({
              value,
              label,
              // Colour follows the signal type (fixed slot), never its rank.
              color: SIGNAL_COLORS[index % SIGNAL_COLORS.length],
              count: leads.filter((l: any) => signalType(l) === value).length,
            })).filter(({ count }) => count > 0);
            const tiles = [
              { card: 'new-today', label: 'New today', icon: 'pulse', value: newToday, delta: newYesterday, deltaLabel: 'yesterday', signed: false },
              { card: 'high-intent', label: 'High intent (75+)', icon: 'star', value: highIntentLeads, delta: highIntentThisWeek, deltaLabel: 'this week', signed: true },
              { card: 'tenders', label: 'Active RFPs', icon: 'tender', value: tenders, delta: tendersClosingSoon, deltaLabel: 'closing within 7 days', signed: false },
              { card: 'hiring', label: 'Hiring companies', icon: 'briefcase', value: hiringCompanies, delta: hiringThisWeek, deltaLabel: 'this week', signed: true },
            ];
            const tileClass = (card: string) =>
              `group text-left rounded-xl border bg-white p-4 transition-all cursor-pointer ${
                cardActive(card) && !(card === 'total' && activeView === 'dashboard')
                  ? 'border-[#2f0a4d] ring-2 ring-[#2f0a4d]/15'
                  : 'border-gray-200 hover:border-gray-300 hover:shadow-sm'
              }`;
            return (
              <div className="grid grid-cols-2 gap-3 mb-5 lg:grid-cols-4 xl:grid-cols-6">
                <div className={`col-span-2 lg:col-span-4 xl:col-span-2 ${tileClass('total')}`} onClick={() => showCard('total')} role="button" tabIndex={0}
                  onKeyDown={(event) => { if (event.key === 'Enter') showCard('total'); }}
                  title="Show all current opportunities in the table">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm text-gray-500" title={`Extended Team and IT Staffing hiring leads: last ${leadsData?.hiringWindow?.current ?? 45} days, while the job is open`}>Opportunities · last {leadsData?.recentDays || 20} days</div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-3xl font-semibold tabular-nums text-gray-900">{totalLeads}</span>
                        <span className={`text-xs font-medium ${newThisWeek > 0 ? 'text-green-700' : 'text-gray-500'}`}>
                          {newThisWeek > 0 ? `↑ ${newThisWeek}` : '0'} this week
                        </span>
                      </div>
                    </div>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-gray-500 group-hover:bg-gray-200">
                      <SidebarIcon name="list" className="w-4 h-4" />
                    </span>
                  </div>
                  {composition.length > 0 && (
                    <>
                      <div className="mt-3 flex h-2 w-full gap-[2px]" role="img"
                        aria-label={`By signal: ${composition.map((part) => `${part.label} ${part.count}`).join(', ')}`}>
                        {composition.map((part) => (
                          <span key={part.value} className="h-full rounded-full first:rounded-l-full last:rounded-r-full"
                            style={{ width: `${(part.count / totalLeads) * 100}%`, backgroundColor: part.color }}
                            title={`${part.label}: ${part.count} (${Math.round((part.count / totalLeads) * 100)}%)`} />
                        ))}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                        {composition.map((part) => (
                          <button key={part.value} type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setActiveView('all');
                              setFilters({ ...NO_FILTERS, signal: part.value });
                              scrollToTable();
                            }}
                            title={`Show ${part.label.toLowerCase()} leads in the table`}
                            className="inline-flex items-center gap-1.5 rounded text-xs text-gray-600 hover:text-gray-900">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: part.color }} />
                            {part.label} <span className="font-medium text-gray-900 tabular-nums">{part.count}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                {tiles.map(({ card, label, icon, value, delta, deltaLabel, signed }) => (
                  <button key={card} type="button" onClick={() => showCard(card as any)} title={`Show ${label.toLowerCase()} in the table`} className={tileClass(card)}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs text-gray-500 sm:text-sm">{label}</div>
                      <span className="hidden h-8 w-8 shrink-0 sm:flex items-center justify-center rounded-lg bg-gray-100 text-gray-500 group-hover:bg-gray-200">
                        <SidebarIcon name={icon} className="w-4 h-4" />
                      </span>
                    </div>
                    <div className={`mt-1 text-2xl font-semibold tabular-nums sm:text-3xl ${value > 0 ? 'text-gray-900' : 'text-gray-300'}`}>{value}</div>
                    <div className={`mt-1 text-xs ${signed && delta > 0 ? 'font-medium text-green-700' : 'text-gray-500'}`}>
                      {signed && delta > 0 ? `↑ ${delta}` : delta} {deltaLabel}
                    </div>
                  </button>
                ))}
              </div>
            );
          })()}

          {/* Filters */}
          {!offshoreUsersView && (() => {
            const filterDefs: { key: keyof Filters; label: string; hint?: string; options: { value: string; label: string; count: number }[] }[] = [
              { key: 'icp', label: 'ICP', options: ICP_OPTIONS.map(({ value, label }) => ({ value, label, count: countWith('icp', value) })) },
              { key: 'region', label: 'Region', options: REGION_OPTIONS.map(({ value }) => ({ value, label: regionLabel(value), count: countWith('region', value) })) },
              { key: 'source', label: 'Source', options: SOURCE_TYPES.map((type) => ({ value: type, label: type, count: countWith('source', type) })) },
              { key: 'signal', label: 'Signal', options: SIGNAL_TYPES.map(({ value, label }) => ({ value, label, count: countWith('signal', value) })) },
              { key: 'status', label: 'Status', options: VENDOR_STATUS_OPTIONS.map(({ value, label }) => ({ value, label, count: countWith('status', value) })) },
              { key: 'service', label: 'Service', options: LOB_DROPDOWN_OPTIONS.map(({ value, label }) => ({ value, label, count: countWith('service', value) })) },
              {
                key: 'industry',
                label: 'Industry',
                options: INDUSTRY_OPTIONS.map(({ value, label, priority }) => ({ value, label: priority ? `${label} ★` : label, count: countWith('industry', value) })),
              },
              {
                key: 'revenue',
                label: 'Revenue',
                hint: 'Actual revenue, or estimated from headcount',
                options: REVENUE_BANDS.map(({ value, label }) => ({ value, label, count: countWith('revenue', value) })),
              },
            ];
            const chips: { id: string; text: string; remove: () => void }[] = [];
            if (filters.dateFrom !== 'all' || filters.dateTo !== 'all') {
              chips.push({
                id: 'date',
                text: `Found: ${dateRangeLabel(filters.dateFrom, filters.dateTo)}`,
                remove: () => setFilters((current) => ({ ...current, dateFrom: 'all', dateTo: 'all' })),
              });
            }
            if (filters.quick !== 'all') {
              chips.push({ id: 'quick', text: QUICK_LABELS[filters.quick] || filters.quick, remove: () => setFilter('quick', 'all') });
            }
            for (const def of filterDefs) {
              for (const value of picked(filters[def.key])) {
                const label = def.options.find((o) => o.value === value)?.label || value;
                chips.push({
                  id: `${def.key}:${value}`,
                  text: `${def.label}: ${label}`,
                  remove: () =>
                    setFilters((current) => {
                      const rest = picked(current[def.key]).filter((v) => v !== value);
                      return { ...current, [def.key]: rest.length ? rest.join(SEP) : 'all' };
                    }),
                });
              }
            }
            // Breakdown of the leads in the table right now (after every filter):
            // how many per service and per source; each count adds that filter.
            const tally = (key: (lead: any) => string) => {
              const counts = new Map<string, number>();
              for (const lead of filteredLeads) counts.set(key(lead), (counts.get(key(lead)) || 0) + 1);
              return [...counts.entries()].sort((a, b) => b[1] - a[1]);
            };
            // Job seekers are no service's lead: left out of the services summary.
            const byService = tally((lead) => (isJobSeeker(lead) ? '' : lead.lob || 'Other')).filter(([key]) => key);
            const bySource = tally((lead) => sourceType(lead));
            const windowLabel = dateRangeActive
              ? dateRangeLabel(filters.dateFrom, filters.dateTo)
              : notRelevantView
                ? 'Not relevant'
                : netsuiteUnverifiedView
                  ? 'Unverified NetSuite'
                  : offshoreUsersView
                  ? 'Outsourcing prospects'
                  : olderView
                  ? `Posted ${leadsData?.olderWindow?.from ?? 20}–${leadsData?.olderWindow?.to ?? 30} days ago`
                  : `Last ${leadsData?.recentDays ?? 20} days (hiring leads: ${leadsData?.hiringWindow?.current ?? 45})`;
            return (
              <div className="mb-4 rounded-lg border border-gray-200 bg-white">
                <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setFiltersOpen(!filtersOpen)}
                    aria-expanded={filtersOpen}
                    className="mr-1 inline-flex items-center gap-1.5 rounded-md text-xs font-medium uppercase tracking-wide text-gray-500 md:pointer-events-none"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M3 5h18l-7 8v6l-4 2v-8z" />
                    </svg>
                    Filters
                    {chips.length > 0 && <span className="rounded-full bg-blue-100 px-1.5 text-[10px] text-blue-800 md:hidden">{chips.length}</span>}
                    <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 transition-transform md:hidden ${filtersOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  <div className={`${filtersOpen ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 md:contents`}>
                  <DateRangeFilter
                    from={filters.dateFrom}
                    to={filters.dateTo}
                    onChange={(dateFrom, dateTo) => setFilters((current) => ({ ...current, dateFrom, dateTo }))}
                  />
                  {filterDefs.map((def) => (
                    <FilterSelect
                      key={def.key}
                      label={def.label}
                      hint={def.hint}
                      value={filters[def.key]}
                      onChange={(value) => setFilter(def.key, value)}
                      options={def.options}
                    />
                  ))}
                  </div>
                  <div className="ml-auto text-right">
                    <div className="text-sm text-gray-900">
                      <span className="text-lg font-semibold">{filteredLeads.length}</span>{' '}
                      <span className="text-gray-500">{filteredLeads.length === totalLeads ? (filteredLeads.length === 1 ? 'lead' : 'leads') : `of ${totalLeads} leads`}</span>
                    </div>
                  </div>
                </div>
                {chips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-gray-100 px-4 py-2">
                    {chips.map((chip) => (
                      <span key={chip.id} className="inline-flex items-center gap-1 rounded-full bg-blue-50 py-0.5 pl-2.5 pr-1 text-xs text-blue-800">
                        {chip.text}
                        <button
                          type="button"
                          onClick={chip.remove}
                          className="flex h-4 w-4 items-center justify-center rounded-full text-blue-500 hover:bg-blue-100 hover:text-blue-800"
                          aria-label={`Remove ${chip.text}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <button type="button" onClick={() => setFilters(NO_FILTERS)} className="ml-1 text-xs font-medium text-blue-600 hover:text-blue-800">
                      Clear all
                    </button>
                  </div>
                )}
                {/* Only with a date range picked: how that period's leads split by service and source. */}
                {dateRangeActive && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-b-lg border-t border-gray-100 bg-gray-50 px-4 py-2 text-xs text-gray-600">
                    <span className="font-medium text-gray-800">
                      {windowLabel} · {filteredLeads.length} {filteredLeads.length === 1 ? 'lead' : 'leads'}
                    </span>
                    {[
                      { title: 'Services', key: 'service' as const, rows: byService, label: (v: string) => lobLabel(v) },
                      { title: 'Sources', key: 'source' as const, rows: bySource, label: (v: string) => v },
                    ].map((group) => (
                      <span key={group.title} className="inline-flex flex-wrap items-center gap-1.5">
                        <span className="text-gray-300">|</span>
                        <span className="text-gray-500">{group.title}:</span>
                        {group.rows.map(([value, count]) => {
                          const active = picked(filters[group.key]).includes(value);
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => toggleFilter(group.key, value)}
                              title={active ? `Remove the ${group.title.toLowerCase().replace(/s$/, '')} filter` : `Show only ${group.label(value)} leads`}
                              className={`rounded-full border px-2 py-0.5 ${
                                active ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-100'
                              }`}
                            >
                              {group.label(value)} <span className="font-semibold">{count}</span>
                            </button>
                          );
                        })}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}


          {/* Table */}
          <div id="opportunities" className="bg-white border border-gray-200 rounded-lg overflow-hidden scroll-mt-4">
            <div className="flex flex-col gap-2 px-4 py-3 border-b border-gray-200 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium text-gray-900">{offshoreUsersView ? `Prospects (${filteredLeads.length})` : 'Opportunities'}</span>
              <label className="flex items-center gap-2 px-3 py-1.5 border border-gray-300 rounded-md text-sm bg-gray-50 focus-within:bg-white focus-within:border-purple-400 focus-within:ring-1 focus-within:ring-purple-200">
                <SidebarIcon name="search" className="w-4 h-4 text-gray-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search companies, roles, skills..."
                  aria-label="Search companies, roles and skills"
                  title='Every word is matched, e.g. "hiring for java" or "NetSuite developer Texas"'
                  className="w-full min-w-0 bg-transparent text-gray-900 placeholder:text-gray-500 outline-none sm:w-80 [&::-webkit-search-cancel-button]:hidden"
                />
                {search && (
                  <button type="button" onClick={() => setSearch('')} className="text-gray-400 hover:text-gray-600" aria-label="Clear search">
                    ×
                  </button>
                )}
              </label>
            </div>
            
            {!leadsData && !leadsError ? (
              <div className="p-8 text-center text-gray-500">Loading leads...</div>
            ) : leadsError ? (
              <div className="p-8 text-center text-gray-500">Lead data is unavailable.</div>
            ) : filteredLeads.length === 0 ? (
              <div className="p-8 text-center text-gray-500">{search.trim() ? `No leads match "${search.trim()}"` : notRelevantView && deleteMessage ? `${deleteMessage} Nothing left in this list.` : 'No leads found'}</div>
            ) : offshoreUsersView ? (
              <OutsourcingProspects leads={filteredLeads} leadLink={leadLink} onOpen={clickLead} onChange={() => refreshLeads()} />
            ) : (
              <>
              {notRelevantView && (
                <SelectionBar
                  selected={tickedLeads}
                  total={filteredLeads.length}
                  onAll={() => setTicked(filteredLeads.map((lead: any) => lead.id))}
                  onClear={() => setTicked([])}
                  onAsk={setToDelete}
                  message={deleteMessage}
                />
              )}
              {/* Phones and tablets: one card per lead (the table needs a laptop-width screen). */}
              <ul className="divide-y divide-gray-200 xl:hidden">
                {pageLeads.map((lead: any) => {
                  const source = leadSource(lead);
                  return (
                    <li
                      key={lead.id}
                      onClick={(event) => clickLead(event, lead)}
                      onAuxClick={(event) => middleClickLead(event, lead)}
                      className={`cursor-pointer px-4 py-3 ${lead.signals?.workflow?.verified ? 'bg-green-50/60' : 'active:bg-gray-50'}`}
                    >
                      <div className="flex items-start gap-3">
                        {notRelevantView && (
                          <span className="flex items-center gap-1 pt-0.5" onClick={(event) => event.stopPropagation()}>
                            <SelectBox checked={ticked.includes(lead.id)} onChange={() => tick(lead.id)} label={`Select ${lead.companyName}`} />
                            <DeleteOne lead={lead} onAsk={setToDelete} />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-gray-900">
                            {leadLink(lead)}
                            {lead.isNew && <NewTag />}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-gray-400">
                            {leadRegion(lead) !== 'Unknown' ? `${regionLabel(leadRegion(lead))}${shortLocation(lead.signals?.location) ? ` · ${shortLocation(lead.signals?.location)}` : ''}` : 'Location unknown'}
                          </div>
                        </div>
                        <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-xs font-medium ${scoreTone(lead, 'soft')}`} title={scoreClassLabel(lead) || undefined}>
                          {lead.leadScore}
                        </span>
                      </div>
                      {scoreClassLabel(lead) && <div className="mt-1 text-right text-[10px] text-gray-600">{scoreClassLabel(lead)}</div>}
                      <p className="mt-2 text-sm text-gray-700">{lead.intentSignal || 'N/A'}</p>
                      {lead.signals?.netsuiteHiring && (
                        <span className="mt-1 inline-flex text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">NetSuite hiring signal</span>
                      )}
                      <div className="mt-1 empty:hidden"><NewJobTag lead={lead} /></div>
                      <div className="mt-1 empty:hidden"><RfpFeeTag lead={lead} /></div>
                      <RfpFeeReason lead={lead} compact />
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-medium ${serviceBadge(lead)}`}>{serviceLabel(lead)}</span>
                        <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-medium ${industryBadge(lead.industry || 'Other')}`}>
                          {lead.industry || 'Other'}
                          {isPriorityIndustry(lead.industry) && <SidebarIcon name="star" className="ml-1 h-3 w-3 fill-current" />}
                        </span>
                        {lead.websiteService && lead.websiteService.name !== lead.recommendedService && (
                          <span className="text-[11px] text-purple-700">{lead.websiteService.name}</span>
                        )}
                        {(lead.secondaryServices || []).length > 0 && (
                          <span className="text-[11px] text-gray-500">also {(lead.secondaryServices || []).map((x: any) => x.name).join(', ')}</span>
                        )}
                        <HiringTypeTag lead={lead} />
                      </div>
                      {verifiedView && (
                        <div className="mt-2 rounded-md border border-gray-200 bg-white px-2.5 py-2">
                          <FollowUpControls lead={lead} onChange={() => refreshLeads()} />
                          <div className="mt-2">
                            <QuickNote lead={lead} onChange={() => refreshLeads()} />
                          </div>
                        </div>
                      )}
                      {notRelevantView && (
                        <div className="mt-2 rounded-md border border-gray-200 bg-white px-2.5 py-2">
                          <NotRelevantReason lead={lead} onChange={() => refreshLeads()} small />
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-gray-500">
                        <span>
                          {source.type} · {new Date(lead.discoveredAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </span>
                        {/* No Verified box in the Not relevant list (user, 2026-12-11). */}
                        {!notRelevantView && (
                          <span className="flex items-center gap-3" onClick={(event) => event.stopPropagation()}>
                            <span className="flex items-center gap-1">
                              <VerifiedCheckbox lead={lead} onChange={() => refreshLeads()} /> Verified
                            </span>
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="hidden overflow-x-auto xl:block">
                {/* Fixed column widths: Company takes the free width; Intent
                    Signal is kept narrow (2026-12-07). The minimum width keeps
                    Company readable on smaller screens (the table scrolls). */}
                <table className={`w-full table-fixed ${verifiedView ? 'min-w-[1330px]' : notRelevantView ? 'min-w-[1240px]' : 'min-w-[1050px]'}`}>
                  {verifiedView ? (
                    // Verified list: one width per column, in column order (it has Lead status
                    // and Notes; Follow-up stage removed, user 2026-12-15). Company takes the free width.
                    <colgroup>
                      <col style={{ width: '64px' }} />
                      <col />
                      <col style={{ width: '116px' }} />
                      <col style={{ width: '224px' }} />
                      <col style={{ width: '128px' }} />
                      <col style={{ width: '152px' }} />
                      <col style={{ width: '176px' }} />
                      <col style={{ width: '96px' }} />
                      <col style={{ width: '120px' }} />
                      <col style={{ width: '92px' }} />
                    </colgroup>
                  ) : notRelevantView ? (
                    // Not relevant list: no Verified column, and Reason after Company (user, 2026-12-11).
                    <colgroup>
                      <col style={{ width: '76px' }} />
                      <col />
                      <col style={{ width: '224px' }} />
                      <col style={{ width: '136px' }} />
                      <col style={{ width: '136px' }} />
                      <col style={{ width: '200px' }} />
                      <col style={{ width: '116px' }} />
                      <col style={{ width: '120px' }} />
                      <col style={{ width: '92px' }} />
                    </colgroup>
                  ) : (
                  <colgroup>
                    <col style={{ width: '80px' }} />
                    <col />
                    <col style={{ width: '136px' }} />
                    <col style={{ width: '136px' }} />
                    <col style={{ width: '200px' }} />
                    <col style={{ width: '116px' }} />
                    <col style={{ width: '120px' }} />
                    <col style={{ width: '92px' }} />
                  </colgroup>
                  )}
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50">
                      {notRelevantView && (
                        <th className="pl-4 pr-1 py-2.5 text-left align-middle">
                          <SelectBox
                            checked={tickedLeads.length === filteredLeads.length}
                            some={tickedLeads.length > 0}
                            onChange={() => setTicked(tickedLeads.length === filteredLeads.length ? [] : filteredLeads.map((lead: any) => lead.id))}
                            label="Select all"
                          />
                        </th>
                      )}
                      {/* No Verified column in the Not relevant list (user, 2026-12-11). */}
                      {!notRelevantView && (
                        <th className="pl-4 pr-1 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" title="Verified by marketing">
                          Verified
                        </th>
                      )}
                      <th className={`px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap`}>Company</th>
                      {verifiedView && (
                        <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" title="Cold, Negative, Positive or Closure">
                          Lead status
                        </th>
                      )}
                      {verifiedView && (
                        <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" title="Anyone on the team can write what happened with the lead">
                          Notes
                        </th>
                      )}
                      {notRelevantView && (
                        <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" title="Why the lead is not relevant; anyone on the team can write or change it">
                          Reason
                        </th>
                      )}
                      {headerFilter('industry', 'Industry', INDUSTRY_OPTIONS.map((o) => ({ value: o.value, label: o.label })), '112px')}
                      {headerFilter('service', 'LOB', LOB_DROPDOWN_OPTIONS.map((o) => ({ value: o.value, label: o.label })), '112px')}
                      {/* The Delivery column was removed (user, 2026-12-09); the lead page still shows delivery options. */}
                      <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">Intent Signal</th>
                      {headerFilter('score', 'Score', SCORE_OPTIONS, '96px')}
                      {headerFilter('source', 'Source', SOURCE_TYPES.map((type) => ({ value: type, label: type })), '104px')}
                      <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">Discovered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageLeads.map((lead: any) => (
                      <tr
                        key={lead.id}
                        onClick={(event) => clickLead(event, lead)}
                        onAuxClick={(event) => middleClickLead(event, lead)}
                        className={`border-b border-gray-200 cursor-pointer transition-colors ${lead.signals?.workflow?.verified ? 'bg-green-50/60 hover:bg-green-50' : 'hover:bg-gray-50'}`}
                      >
                        {notRelevantView && (
                          <td className="pl-4 pr-1 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                            <span className="flex items-center gap-1.5">
                              <SelectBox checked={ticked.includes(lead.id)} onChange={() => tick(lead.id)} label={`Select ${lead.companyName}`} />
                              <DeleteOne lead={lead} onAsk={setToDelete} />
                            </span>
                          </td>
                        )}
                        {!notRelevantView && (
                          <td className="pl-4 pr-1 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                            <VerifiedCheckbox lead={lead} onChange={() => refreshLeads()} />
                          </td>
                        )}
                        <td className={`px-3 py-3 align-middle text-sm`}>
                          <div className="font-medium text-gray-900">
                            {leadLink(lead)}
                            {lead.isNew && <NewTag />}
                            {isInternalTest(lead) && (
                              <span className="ml-1.5 text-[10px] font-normal px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 align-middle">
                                Internal test enquiry
                              </span>
                            )}
                          </div>
                          {notRelevantView && notRelevantByLine(lead) && (
                            <div className="mt-0.5 text-[11px] text-red-700">Not relevant · {notRelevantByLine(lead)}</div>
                          )}
                          {/* NetSuite exclusion log: why the company was excluded, with the evidence link (2026-12-07). */}
                          {notRelevantView && lead.signals?.netsuiteExclusion && (
                            <div className="mt-0.5 text-[11px] text-gray-600">
                              Not a NetSuite end user: {lead.signals.netsuiteExclusion.reason}
                              {lead.signals.netsuiteExclusion.evidenceUrl && (
                                <>
                                  {' · '}
                                  <a
                                    href={lead.signals.netsuiteExclusion.evidenceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(event) => event.stopPropagation()}
                                    className="text-blue-700 hover:text-blue-900"
                                  >
                                    Evidence ↗
                                  </a>
                                </>
                              )}
                            </div>
                          )}
                          {netsuiteUnverifiedView && lead.netsuiteRelation && (
                            <div className="mt-0.5 text-[11px] text-amber-800">Unverified · {lead.netsuiteRelation.reason}</div>
                          )}
                          {verifiedView && lead.signals?.workflow?.verified && (
                            <div className="mt-0.5 text-[11px] text-green-700">
                              Verified{lead.signals.workflow.verifiedBy ? ` by ${lead.signals.workflow.verifiedBy}` : ''}
                              {lead.signals.workflow.verifiedAt
                                ? ` on ${new Date(lead.signals.workflow.verifiedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
                                : ''}
                            </div>
                          )}
                          {isLinkedInLead(lead) && (
                            <div className="text-[10px] text-blue-700 mt-0.5">in LinkedIn post · company unknown</div>
                          )}
                          <div className="text-[11px] text-gray-400 mt-0.5 line-clamp-2" title={lead.signals?.location || undefined}>
                            {leadRegion(lead) !== 'Unknown'
                              ? `${regionLabel(leadRegion(lead))}${shortLocation(lead.signals?.location) ? ` · ${shortLocation(lead.signals?.location)}` : ''}`
                              : 'Location unknown'}
                          </div>
                        </td>
                        {verifiedView && (
                          <td className="px-3 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                            <FollowUpControls lead={lead} onChange={() => refreshLeads()} compact />
                          </td>
                        )}
                        {verifiedView && (
                          <td className="px-3 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                            <QuickNote lead={lead} onChange={() => refreshLeads()} className="w-full" />
                          </td>
                        )}
                        {notRelevantView && (
                          <td className="px-3 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                            <NotRelevantReason lead={lead} onChange={() => refreshLeads()} small />
                          </td>
                        )}
                        <td className="px-3 py-3 align-middle">
                          <span className={`inline-flex max-w-full items-center px-2 py-0.5 rounded-lg text-xs font-medium ${industryBadge(lead.industry || 'Other')}`} title={lead.industry || 'Other'}>
                            <span className="truncate">{lead.industry || 'Other'}</span>
                            {isPriorityIndustry(lead.industry) && <SidebarIcon name="star" className="w-3 h-3 ml-1 shrink-0 fill-current" />}
                          </span>
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <span className={`inline-flex max-w-full items-center px-2 py-0.5 rounded-lg text-xs font-medium ${serviceBadge(lead)}`} title={serviceLabel(lead)}>
                            <span className="truncate">{serviceLabel(lead)}</span>
                          </span>
                          {/* The specific amzur.com service to pitch, and other services the need calls for. */}
                          {lead.websiteService && lead.websiteService.name !== lead.recommendedService && (
                            <div className="mt-1 truncate text-[11px] text-purple-700" title={`amzur.com service: ${lead.websiteService.group} → ${lead.websiteService.name}`}>
                              {lead.websiteService.name}
                            </div>
                          )}
                          {(lead.secondaryServices || []).length > 0 && (
                            <div className="truncate text-[11px] text-gray-500" title={lead.noItTeam || 'Other Amzur services the same need calls for'}>
                              also {(lead.secondaryServices || []).map((x: any) => x.name).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <span className="inline-flex max-w-full items-start gap-1.5 text-xs text-gray-700 bg-gray-100 px-2.5 py-1.5 rounded-lg border border-gray-200" title={lead.intentSignal || undefined}>
                            <SidebarIcon name="energy" className="w-3.5 h-3.5 mt-px shrink-0 text-amber-500" />
                            <span className="line-clamp-2">{lead.intentSignal || 'N/A'}</span>
                          </span>
                          {(rfpFeeTag(lead) || lead.signals?.netsuiteHiring || hiringTypeTag(lead) || (lead.signals?.newJobs || []).length > 0) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {/* RFPs: free to apply, or not confirmed yet (2026-12-21). */}
                              <RfpFeeTag lead={lead} />
                              {/* IT Staffing: how the company is filling the role (2026-12-11). */}
                              <HiringTypeTag lead={lead} />
                              <NewJobTag lead={lead} />
                              {lead.signals?.netsuiteHiring && (
                                <span
                                  className="inline-flex items-center text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded"
                                  title="A company hiring for a NetSuite job: a potential opportunity, not a confirmed requirement"
                                >
                                  NetSuite hiring signal
                                </span>
                              )}
                            </div>
                          )}
                          <RfpFeeReason lead={lead} compact />
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <span className={`inline-flex items-center justify-center w-9 h-9 rounded-full text-xs font-medium font-mono ${scoreTone(lead, 'soft')}`} title={scoreClassLabel(lead) || undefined}>
                            {lead.leadScore}
                          </span>
                          {/* IT Staffing: High Priority / Qualified / Potential / Low Priority. */}
                          {scoreClassLabel(lead) && <div className="mt-1 text-[10px] leading-tight text-gray-600">{scoreClassLabel(lead)}</div>}
                        </td>
                        <td className="px-3 py-3 align-middle text-xs text-gray-500">
                          {(() => {
                            const source = leadSource(lead);
                            return (
                              <>
                                <div className="truncate text-gray-700">{source.type}</div>
                                <div className="truncate text-[10px] text-gray-400">{source.where}</div>
                              </>
                            );
                          })()}
                        </td>
                        <td className="px-3 py-3 align-middle text-xs text-gray-500 whitespace-nowrap">
                          {new Date(lead.discoveredAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={currentPage} totalPages={totalPages} total={filteredLeads.length} onPage={goToPage} />
              </>
            )}
          </div>
        </div>

        {/* Recent Scans Section (not on the Outsourcing prospects page) */}
        <div className={`px-4 pb-6 sm:px-6 ${offshoreUsersView ? 'hidden' : ''}`}>
          <h3 className="text-sm font-medium text-gray-900 mb-3">Recent Scans</h3>
          <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-200">
            {scanHistory.length === 0 ? (
              <div className="px-4 py-3 text-center text-sm text-gray-500">No scans yet</div>
            ) : (
              scanHistory.map((scan: any) => (
                <div key={scan.id} className="px-4 py-3 flex flex-wrap justify-between items-center gap-x-3 gap-y-1 text-sm">
                  <div>
                    <span className="text-gray-900 font-medium">{scan.newLeadsFound} new leads</span>
                    <span className="text-gray-500 ml-2">• {scan.companiesScanned} companies scanned</span>
                  </div>
                  <span className="text-xs text-gray-500">
                    {new Date(scan.startedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      {toDelete.length > 0 && (
        <ConfirmDelete
          leads={toDelete}
          onClose={() => setToDelete([])}
          onDeleted={(message) => {
            const gone = new Set(toDelete.map((lead) => lead.id));
            setTicked((current) => current.filter((id) => !gone.has(id)));
            setToDelete([]);
            setDeleteMessage(message);
            refreshLeads();
          }}
        />
      )}
    </div>
  );
}

// Page navigation under the opportunities table: "16–30 of 87", Previous / Next
// and page numbers (the first, the last and two either side of this one).
function Pager({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (page: number) => void }) {
  if (total <= PAGE_SIZE) return null;
  const pages: (number | '…')[] = [];
  for (let n = 1; n <= totalPages; n++) {
    if (n === 1 || n === totalPages || Math.abs(n - page) <= 2) pages.push(n);
    else if (pages[pages.length - 1] !== '…') pages.push('…');
  }
  const button = 'min-w-[2rem] rounded-md border px-2.5 py-1 text-sm';
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-3" aria-label="Pages">
      <span className="text-sm text-gray-600">
        {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" onClick={() => onPage(page - 1)} disabled={page === 1}
          className={`${button} border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white`}>
          ‹ Previous
        </button>
        {pages.map((n, i) =>
          n === '…' ? (
            <span key={`gap-${i}`} className="px-1 text-sm text-gray-400">…</span>
          ) : (
            <button key={n} type="button" onClick={() => onPage(n)} aria-current={n === page ? 'page' : undefined}
              className={`${button} ${n === page ? 'border-[#2f0a4d] bg-[#2f0a4d] text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}>
              {n}
            </button>
          )
        )}
        <button type="button" onClick={() => onPage(page + 1)} disabled={page === totalPages}
          className={`${button} border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white`}>
          Next ›
        </button>
      </div>
    </nav>
  );
}
