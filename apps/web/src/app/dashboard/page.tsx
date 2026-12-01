'use client';

import useSWR from 'swr';
import { leadsAPI, scanAPI } from '@/lib/api';
import { LOB_OPTIONS, lobBadge, lobLabel } from '@/lib/lobs';
import { INDUSTRY_OPTIONS, PRIORITY_INDUSTRIES, industryBadge, isPriorityIndustry } from '@/lib/industries';
import { isLinkedInLead, leadSource } from '@/lib/sources';
import { ICP_OPTIONS, REVENUE_BANDS, revenueBand, SIGNAL_TYPES, SOURCE_TYPES, VENDOR_STATUS_OPTIONS, icpStatus, signalType, sourceType, vendorStatus, vendorStatusReason } from '@/lib/signals';
import { REGION_OPTIONS, leadRegion, regionLabel } from '@/lib/regions';
import { useRouter } from 'next/navigation';
import SidebarIcon, { INDUSTRY_ICONS, SERVICE_ICONS } from '@/components/SidebarIcon';
import VerifiedCheckbox from '@/components/VerifiedCheckbox';
import GoogleSignIn from '@/components/GoogleSignIn';
import NotRelevantCheckbox, { notRelevantByLine } from '@/components/NotRelevantCheckbox';
import { useCallback, useEffect, useRef, useState } from 'react';

// The dashboard's view (filters, sidebar view, scroll position) is kept for
// this browser tab, so coming back from a lead returns to the same place.
const VIEW_KEY = 'lead-engine:dashboard-view';
const CAME_FROM_DASHBOARD_KEY = 'lead-engine:came-from-dashboard';

type SavedView = { filters: Filters; activeView: string; scrollTop: number };
function readSavedView(): SavedView | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(VIEW_KEY) || 'null');
    return saved && saved.filters ? saved : null;
  } catch {
    return null;
  }
}

// dateFrom / dateTo: the date a lead was found ("Discovered"), as YYYY-MM-DD in local time; 'all' = open.
type Filters = { quick: string; icp: string; region: string; source: string; signal: string; status: string; service: string; industry: string; revenue: string; dateFrom: string; dateTo: string };
const NO_FILTERS: Filters = { quick: 'all', icp: 'all', region: 'all', source: 'all', signal: 'all', status: 'all', service: 'all', industry: 'all', revenue: 'all', dateFrom: 'all', dateTo: 'all' };

// The number cards: which leads each one counts (and lists when clicked).
const DAY_MS = 86400000;
// All leads are loaded at once (counts, filters and the table work on the full
// set); well above current volumes so the totals are never cut off.
const LEADS_LIMIT = 1000;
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
const isHighIntent = (lead: any) => lead.leadScore >= 75 && vendorStatus(lead) !== 'review';
const QUICK_LABELS: Record<string, string> = { 'new-today': 'New today', 'high-intent': 'High intent (75+)' };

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
      (filters.quick === 'high-intent' && isHighIntent(lead))) &&
    anyOf(filters.icp, icpStatus(lead)) &&
    anyOf(filters.region, leadRegion(lead)) &&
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
        <div role="listbox" aria-multiselectable="true" className="absolute left-0 top-full z-30 mt-1 min-w-[14rem] max-h-80 overflow-y-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg">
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
        <div role="dialog" aria-label="Date found" className="absolute left-0 top-full z-30 mt-1 w-64 rounded-md border border-gray-200 bg-white p-3 shadow-lg">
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

export default function DashboardPage() {
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // 'dashboard' scrolls to the top; 'all' jumps to the table. Both clear filters.
  const [activeView, setActiveView] = useState('dashboard');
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
      setActiveView(savedView.current.activeView || 'dashboard');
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
          JSON.stringify({ filters, activeView, scrollTop: scrollTop ?? main?.scrollTop ?? 0 })
        );
      } catch {
        // storage unavailable (private mode): the view just isn't remembered
      }
    },
    [filters, activeView, viewRestored]
  );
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

  const selectView = (view: 'dashboard' | 'all' | 'older' | 'not-relevant' | 'verified') => {
    setActiveView(view);
    setFilters(NO_FILTERS);
    if (view === 'dashboard' || view === 'older' || view === 'not-relevant' || view === 'verified') {
      document.getElementById('dashboard-main')?.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      scrollToTable();
    }
  };

  const navItemClass = (active: boolean) =>
    `w-full mb-1 px-2 py-2 rounded-md text-sm text-left cursor-pointer flex items-center gap-2 justify-between ${
      active ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'
    }`;

  // Fetch all leads
  const olderView = activeView === 'older';
  // "Not relevant" group: leads the team ticked as not relevant.
  const notRelevantView = activeView === 'not-relevant';
  // "Verified" group: leads the team ticked as verified by marketing.
  const verifiedView = activeView === 'verified';
  const listView = olderView ? 'older' : notRelevantView ? 'not_relevant' : verifiedView ? 'verified' : null;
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

  // Fetch scan history
  const { data: historyData, mutate: refreshHistory } = useSWR('/api/scan/history', () => scanAPI.getHistory({ limit: 5 }));

  // Scans spend paid search credits, so the API runs at most one per day: the
  // first visit of the day scans; later visits and "Refresh Results" reload
  // the saved leads. Existing leads show immediately either way.
  const [checking, setChecking] = useState(false);
  // The lead just moved to / from "Not relevant", for "Undo" (it leaves the list at once).
  const [lastMoved, setLastMoved] = useState<{ id: string; name: string; toNotRelevant: boolean } | null>(null);
  const [undoError, setUndoError] = useState('');
  const [refreshMessage, setRefreshMessage] = useState('');
  const checkingRef = useRef(false);

  const checkForNewLeads = useCallback(async (force = false) => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    setRefreshMessage(force ? 'Checking for new leads…' : 'Loading leads…');

    try {
      const result = await scanAPI.refresh({ force });

      if (result.status === 'completed') {
        const count = result.newLeadsFound || 0;
        const found = count > 0 ? `${count} new lead${count === 1 ? '' : 's'} found.` : 'No new leads found.';
        setRefreshMessage(
          result.webSearchUnavailable
            ? `${found} Web search is paused (search provider limit reached); news and tender sources still ran.`
            : found
        );
      } else if (result.status === 'skipped') {
        const last = new Date(result.lastScanAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setRefreshMessage(
          `Leads were last refreshed at ${last}. All sources are searched once a day; LinkedIn is re-checked every 3 hours.`
        );
      } else if (result.status === 'search_unavailable') {
        setRefreshMessage(
          result.error?.status === 432
            ? 'Lead search is paused: the Tavily search account has reached its usage limit. Showing existing leads.'
            : 'Lead search is unavailable right now. Showing existing leads.'
        );
      } else if (result.status === 'in_progress') {
        setRefreshMessage('A scan is already running; results will appear shortly.');
      }
    } catch (error) {
      setRefreshMessage('Could not check for new leads right now. Showing existing leads.');
    } finally {
      await Promise.all([refreshLeads(), refreshLatestScan(), refreshHistory()]);
      checkingRef.current = false;
      setChecking(false);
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
    const deadline = l.signals?.rfp?.deadline ? new Date(`${l.signals.rfp.deadline}T23:59:59`).getTime() : null;
    return deadline !== null && deadline >= Date.now() && deadline - Date.now() <= 7 * DAY_MS;
  }).length;

  // Clicking a number card shows exactly the leads it counts.
  const showCard = (card: 'total' | 'new-today' | 'high-intent' | 'tenders' | 'hiring') => {
    const next: Filters =
      card === 'new-today' || card === 'high-intent'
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

  // Any lead can be marked "not relevant" (with a reason): it leaves every list
  // but is recoverable ("Undo"), and needs no login.
  const showingEnquiries = picked(filters.signal).includes('Website enquiry');
  const undoMove = async () => {
    if (!lastMoved) return;
    setUndoError('');
    try {
      await leadsAPI.updateWorkflow(
        lastMoved.id,
        lastMoved.toNotRelevant ? { status: 'new' } : { status: 'not_relevant', notRelevantReason: 'Marked not relevant on the dashboard' }
      );
      setLastMoved(null);
      await refreshLeads();
    } catch (error: any) {
      setUndoError(`Couldn't undo${error?.message ? ` (${error.message})` : ''}. Please try again.`);
    }
  };

  const filteredLeads = (showingEnquiries ? [...leads, ...internalTests] : leads).filter((lead: any) =>
    matchesFilters(lead, filters)
  );
  const industryCount = (industry: string) => leads.filter((l: any) => (l.industry || 'Other') === industry).length;

  // Option counts respect the other active filters, e.g. Industry counts
  // within the selected Source and Service.
  const countWith = (key: keyof Filters, value: string) =>
    leads.filter((lead: any) => matchesFilters(lead, { ...filters, [key]: value })).length;

  const getScoreClass = (score: number) => {
    if (score >= 75) return 'bg-emerald-100 text-emerald-800';
    if (score >= 55) return 'bg-amber-100 text-amber-800';
    return 'bg-red-100 text-red-800';
  };

  const getLobBadge = lobBadge;

  const latestScan = scanData?.scan;
  const scanHistory = historyData?.scans || [];

  return (
    <div className="flex h-screen min-h-[700px] bg-gray-50">
      {/* Sidebar */}
      <div className="w-[200px] min-w-[200px] bg-white border-r border-gray-200 flex flex-col">
        <div className="px-4 pt-4 pb-3" style={{ backgroundColor: '#2f0a4d' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/amzur-logo-white.png" alt="Amzur Technologies" width={150} height={49} className="w-[150px] h-auto" />
          <div className="mt-3 text-sm font-medium text-white flex items-center">
            <span className="inline-block w-2 h-2 rounded-full bg-green-400 mr-2 animate-pulse"></span>
            Lead Discovery Engine
          </div>
        </div>
        
        <div className="p-3 flex-1 overflow-y-auto">
          <div className="text-[10px] text-gray-500 uppercase tracking-wider px-2 py-2">Discover</div>
          <button
            type="button"
            onClick={() => selectView('dashboard')}
            className={navItemClass(activeView === 'dashboard' && !hasFilters)}
          >
            <span className="flex items-center gap-2"><SidebarIcon name="dashboard" /> Dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => selectView('all')}
            className={navItemClass(activeView === 'all' && !hasFilters)}
          >
            <span className="flex items-center gap-2"><SidebarIcon name="list" /> All Leads</span>
            <span className="text-[10px] bg-red-100 text-red-700 px-2 py-0.5 rounded-full">{olderView ? '' : totalLeads}</span>
          </button>
          <button
            type="button"
            onClick={() => selectView('older')}
            className={navItemClass(olderView)}
            title={`Leads posted ${leadsData?.olderWindow?.from ?? 20}-${leadsData?.olderWindow?.to ?? 30} days ago`}
          >
            <span className="flex items-center gap-2"><SidebarIcon name="archive" /> Older leads <span className="text-[10px] text-gray-400">20–30 days</span></span>
            <span className="text-[10px] bg-gray-200 text-gray-700 px-2 py-0.5 rounded-full">{olderCount}</span>
          </button>
          <button
            type="button"
            onClick={() => selectView('verified')}
            className={navItemClass(verifiedView)}
            title="Leads ticked as verified by marketing"
          >
            <span className="flex items-center gap-2"><SidebarIcon name="check" className="w-4 h-4 text-green-600" /> Verified</span>
            <span className="text-[10px] bg-green-100 text-green-800 px-2 py-0.5 rounded-full">{verifiedCount}</span>
          </button>
          <button
            type="button"
            onClick={() => selectView('not-relevant')}
            className={navItemClass(notRelevantView)}
            title="Leads ticked as not relevant. Untick one to move it back."
          >
            <span className="flex items-center gap-2"><SidebarIcon name="x" /> Not relevant</span>
            <span className="text-[10px] bg-gray-200 text-gray-700 px-2 py-0.5 rounded-full">{notRelevantCount}</span>
          </button>
          <button
            type="button"
            onClick={() => toggleFilter('signal', 'Tender / RFP')}
            className={navItemClass(picked(filters.signal).includes('Tender / RFP'))}
          >
            <span className="flex items-center gap-2"><SidebarIcon name="tender" /> Tenders</span>
            <span className="text-[10px] bg-red-100 text-red-700 px-2 py-0.5 rounded-full">{tenders}</span>
          </button>

          <div className="text-[10px] text-gray-500 uppercase tracking-wider px-2 py-2 mt-4">Website opportunities</div>
          <button
            type="button"
            onClick={() => toggleFilter('signal', 'Website enquiry')}
            className={navItemClass(picked(filters.signal).includes('Website enquiry'))}
            title="People who contacted Amzur through the website form"
          >
            <span className="flex items-center gap-2"><SidebarIcon name="mail" /> Enquiries</span>
            <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">{websiteEnquiries}</span>
          </button>
          <button
            type="button"
            onClick={() => router.push('/dashboard/visitors')}
            className={navItemClass(false)}
            title="Who is browsing amzur.com, where they came from and what they read"
          >
            <span className="flex items-center gap-2"><SidebarIcon name="globe" /> Visitors</span>
          </button>

          <div className="text-[10px] text-gray-500 uppercase tracking-wider px-2 py-2 mt-4">Services</div>
          {LOB_OPTIONS.map(({ value: lob, label }) => (
            <button
              type="button"
              key={lob}
              onClick={() => toggleFilter('service', lob)}
              className={navItemClass(picked(filters.service).includes(lob))}
            >
              <span className="flex items-center gap-2"><SidebarIcon name={SERVICE_ICONS[lob] || 'list'} /> {label}</span>
              <span className="text-[10px] text-gray-400">
                {leads.filter((l: any) => l.lob === lob).length}
              </span>
            </button>
          ))}

          <div className="text-[10px] text-gray-500 uppercase tracking-wider px-2 py-2 mt-4">Priority Industries</div>
          {PRIORITY_INDUSTRIES.map(({ value, label }) => (
            <button
              type="button"
              key={value}
              onClick={() => toggleFilter('industry', value)}
              className={navItemClass(picked(filters.industry).includes(value))}
            >
              <span className="flex items-center gap-2"><SidebarIcon name={INDUSTRY_ICONS[value] || 'list'} /> {label}</span>
              <span className="text-[10px] text-gray-400">{industryCount(value)}</span>
            </button>
          ))}

          <div className="text-[10px] text-gray-500 uppercase tracking-wider px-2 py-2 mt-4">Settings</div>
          <div
            title="Configuration is not available yet"
            className="mb-1 px-2 py-2 rounded-md text-sm text-gray-400 cursor-not-allowed flex items-center gap-2 justify-between"
          >
            <span className="flex items-center gap-2"><SidebarIcon name="settings" /> Configuration</span>
            <span className="text-[10px] bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">Soon</span>
          </div>
        </div>
        
        <div className="p-3 border-t border-gray-200 text-xs text-gray-500">
          <div className="flex items-center gap-2 mb-1">
            <SidebarIcon name="pulse" className="w-3.5 h-3.5 text-green-600" />
            <span>Auto-Discovery Engine</span>
          </div>
          {latestScan && (
            <div className="text-[10px] text-gray-400 ml-5">
              Last: {new Date(latestScan.startedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
            </div>
          )}
          <div className="text-[10px] text-gray-400 ml-5">
            Daily search · LinkedIn every 3 hours
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div id="dashboard-main" className="flex-1 overflow-y-auto">
        <div className="p-6">
          {/* Header */}
          <div className="flex justify-between items-start mb-5">
            <div>
              <h1 className="text-lg font-medium text-gray-900">{olderView ? 'Older leads' : notRelevantView ? 'Not relevant leads' : verifiedView ? 'Verified leads' : 'Lead Discovery Dashboard'}</h1>
              <p className="text-sm text-gray-600 mt-0.5">
                {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} ·{' '}
                {olderView
                  ? `${totalLeads} leads posted ${leadsData?.olderWindow?.from ?? 20}–${leadsData?.olderWindow?.to ?? 30} days ago`
                  : notRelevantView
                    ? `${totalLeads} leads marked not relevant`
                    : verifiedView
                      ? `${totalLeads} leads verified by marketing`
                      : `${totalLeads} opportunities tracked`}
              </p>
              {latestScan && (
                <p className="text-xs text-gray-500 mt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <SidebarIcon name="pulse" className="w-3.5 h-3.5 text-green-600" />
                    Last scan: {new Date(latestScan.startedAt).toLocaleString()} · {latestScan.newLeadsFound} new leads found
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-3">
                <GoogleSignIn />
                <button
                  onClick={() => checkForNewLeads(true)}
                  disabled={checking}
                  className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md bg-white hover:bg-gray-50 disabled:opacity-60 disabled:cursor-wait flex items-center gap-2"
                >
                  <SidebarIcon name="refresh" className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                  {checking ? 'Checking…' : 'Refresh Results'}
                </button>
              </div>
              {refreshMessage && (
                <span className="text-xs text-gray-500">{refreshMessage}</span>
              )}
            </div>
          </div>

          {leadsError && (
            <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Lead data is currently unavailable. The dashboard remains accessible; try refreshing later.
            </p>
          )}

          {olderView && (
            <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              These leads were posted {leadsData?.olderWindow?.from ?? 20}–{leadsData?.olderWindow?.to ?? 30} days ago. The need may already be filled or a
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

          {notRelevantView && (
            <div className="mb-5 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
              Leads the team marked not relevant, most recent first. They are left out of every other list and count. Untick
              <span className="font-medium"> Not relevant</span> on a lead to move it back.{' '}
              <button type="button" onClick={() => selectView('dashboard')} className="font-medium text-blue-700 hover:text-blue-900">
                ← Back to current leads
              </button>
            </div>
          )}

          {/* Metrics: each number opens the leads it counts */}
          <div className={`grid grid-cols-5 gap-3 mb-5 ${olderView || notRelevantView || verifiedView ? 'hidden' : ''}`}>
            {[
              {
                card: 'total',
                label: `Total Opportunities (last ${leadsData?.recentDays || 20} days)`,
                value: totalLeads,
                note: `+${newThisWeek} found this week`,
                good: newThisWeek > 0,
              },
              { card: 'new-today', label: 'New Today', value: newToday, note: `${newYesterday} found yesterday`, good: newToday > 0 },
              { card: 'high-intent', label: 'High Intent (75+)', value: highIntentLeads, note: `+${highIntentThisWeek} this week`, good: highIntentThisWeek > 0 },
              {
                card: 'tenders',
                label: 'Active Tenders',
                value: tenders,
                note: `${tendersClosingSoon} closing within 7 days`,
                good: false,
              },
              { card: 'hiring', label: 'Hiring Companies', value: hiringCompanies, note: `+${hiringThisWeek} this week`, good: hiringThisWeek > 0 },
            ].map(({ card, label, value, note, good }) => (
              <button
                key={card}
                type="button"
                onClick={() => showCard(card as any)}
                title={`Show ${label.toLowerCase()} in the table`}
                className={`text-left rounded-lg p-4 transition-colors cursor-pointer border ${
                  cardActive(card) && !(card === 'total' && activeView === 'dashboard')
                    ? 'bg-blue-50 border-blue-300'
                    : 'bg-gray-100 border-transparent hover:bg-gray-200'
                }`}
              >
                <div className="text-xs text-gray-600 mb-2">{label}</div>
                <div className="text-2xl font-medium text-blue-700 font-mono underline decoration-dotted underline-offset-4">{value}</div>
                <div className={`text-xs mt-1 ${good ? 'text-green-600' : 'text-gray-500'}`}>{note}</div>
              </button>
            ))}
          </div>

          {/* How the total splits by signal type (the cards above show only two of
              the types; High Intent is a score, so it overlaps all of them). */}
          {!olderView && !notRelevantView && !verifiedView && totalLeads > 0 && (
            <div className="-mt-3 mb-5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gray-600">
              <span className="font-medium text-gray-700">{totalLeads} opportunities =</span>
              {SIGNAL_TYPES.map(({ value, label }) => ({ value, label, count: leads.filter((l: any) => signalType(l) === value).length }))
                .filter(({ count }) => count > 0)
                .map(({ value, label, count }, index) => (
                  <span key={value} className="flex items-center gap-1.5">
                    {index > 0 && <span className="text-gray-400">+</span>}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView('all');
                        setFilters({ ...NO_FILTERS, signal: value });
                        scrollToTable();
                      }}
                      title={`Show ${label.toLowerCase()} leads in the table`}
                      className="rounded px-1.5 py-0.5 bg-gray-100 hover:bg-gray-200 text-gray-800"
                    >
                      {count} {label.toLowerCase()}
                    </button>
                  </span>
                ))}
              <span className="text-gray-500 ml-1">· High Intent counts leads scoring 75+ across all of these types.</span>
            </div>
          )}

          {/* Filters */}
          {(() => {
            const filterDefs: { key: keyof Filters; label: string; hint?: string; options: { value: string; label: string; count: number }[] }[] = [
              { key: 'icp', label: 'ICP', options: ICP_OPTIONS.map(({ value, label }) => ({ value, label, count: countWith('icp', value) })) },
              { key: 'region', label: 'Region', options: REGION_OPTIONS.map(({ value }) => ({ value, label: regionLabel(value), count: countWith('region', value) })) },
              { key: 'source', label: 'Source', options: SOURCE_TYPES.map((type) => ({ value: type, label: type, count: countWith('source', type) })) },
              { key: 'signal', label: 'Signal', options: SIGNAL_TYPES.map(({ value, label }) => ({ value, label, count: countWith('signal', value) })) },
              { key: 'status', label: 'Status', options: VENDOR_STATUS_OPTIONS.map(({ value, label }) => ({ value, label, count: countWith('status', value) })) },
              { key: 'service', label: 'Service', options: LOB_OPTIONS.map(({ value, label }) => ({ value, label, count: countWith('service', value) })) },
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
            const byService = tally((lead) => lead.lob || 'Other');
            const bySource = tally((lead) => sourceType(lead));
            const windowLabel = dateRangeActive
              ? dateRangeLabel(filters.dateFrom, filters.dateTo)
              : notRelevantView
                ? 'Not relevant'
                : olderView
                  ? `Posted ${leadsData?.olderWindow?.from ?? 20}–${leadsData?.olderWindow?.to ?? 30} days ago`
                  : `Last ${leadsData?.recentDays ?? 20} days`;
            return (
              <div className="mb-4 rounded-lg border border-gray-200 bg-white">
                <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                  <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M3 5h18l-7 8v6l-4 2v-8z" />
                    </svg>
                    Filters
                  </span>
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

          {lastMoved && (
            <div className="mb-3 flex items-center gap-3 rounded-md border border-gray-200 bg-gray-50 px-4 py-2 text-sm text-gray-700">
              <span>
                {lastMoved.toNotRelevant ? (
                  <>Moved <strong>{lastMoved.name}</strong> to Not relevant.</>
                ) : (
                  <>Moved <strong>{lastMoved.name}</strong> back to the leads.</>
                )}
              </span>
              <button type="button" onClick={undoMove} className="font-medium text-blue-700 hover:text-blue-900">
                Undo
              </button>
              <button type="button" onClick={() => setLastMoved(null)} className="ml-auto text-gray-400 hover:text-gray-600" aria-label="Dismiss">
                ×
              </button>
            </div>
          )}
          {undoError && (
            <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{undoError}</div>
          )}

          {/* Table */}
          <div id="opportunities" className="bg-white border border-gray-200 rounded-lg overflow-hidden scroll-mt-4">
            <div className="flex justify-between items-center px-4 py-3 border-b border-gray-200">
              <span className="text-sm font-medium text-gray-900">Opportunities</span>
              <div className="flex items-center gap-2 px-3 py-1.5 border border-gray-300 rounded-md text-sm text-gray-500 bg-gray-50">
                <SidebarIcon name="search" className="w-4 h-4 text-gray-400" />
                <span>Search companies...</span>
              </div>
            </div>
            
            {!leadsData && !leadsError ? (
              <div className="p-8 text-center text-gray-500">Loading leads...</div>
            ) : leadsError ? (
              <div className="p-8 text-center text-gray-500">Lead data is unavailable.</div>
            ) : filteredLeads.length === 0 ? (
              <div className="p-8 text-center text-gray-500">No leads found</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50">
                      <th className="pl-4 pr-1 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '44px'}} title="Verified by marketing">
                        Verified
                      </th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '160px'}}>Company</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '90px'}}>Industry</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '70px'}}>LOB</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '110px'}}>Intent Signal</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '120px'}}>Recommended Service</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '46px'}}>Score</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '70px'}}>Source</th>
                      <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{width: '70px'}}>Discovered</th>
                      <th className="px-2 py-2.5 text-center text-xs font-medium text-gray-500 uppercase whitespace-nowrap" style={{ width: '56px' }} title="Not relevant: moves the lead to the Not relevant group">
                        Not relevant
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLeads.map((lead: any) => (
                      <tr 
                        key={lead.id}
                        onClick={() => {
                          saveView();
                          try {
                            sessionStorage.setItem(CAME_FROM_DASHBOARD_KEY, '1');
                          } catch {
                            // storage unavailable: Back still opens the dashboard
                          }
                          router.push(`/dashboard/leads/${lead.id}`);
                        }}
                        className={`border-b border-gray-200 cursor-pointer transition-colors ${lead.signals?.workflow?.verified ? 'bg-green-50/60 hover:bg-green-50' : 'hover:bg-gray-50'}`}
                      >
                        <td className="pl-4 pr-1 py-3 align-top">
                          <VerifiedCheckbox lead={lead} onChange={() => refreshLeads()} />
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <div className="font-medium text-gray-900">
                            {lead.companyName}
                            {isInternalTest(lead) && (
                              <span className="ml-1.5 text-[10px] font-normal px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 align-middle">
                                Internal test enquiry
                              </span>
                            )}
                          </div>
                          {notRelevantView && notRelevantByLine(lead) && (
                            <div className="mt-0.5 text-[11px] text-red-700">Not relevant · {notRelevantByLine(lead)}</div>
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
                          <div className="text-[10px] text-gray-400 mt-0.5">
                            {leadRegion(lead) !== 'Unknown'
                              ? `${regionLabel(leadRegion(lead))}${lead.signals?.location ? ` · ${lead.signals.location}` : ''}`
                              : 'Location unknown'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-medium ${industryBadge(lead.industry || 'Other')}`}>
                            {lead.industry || 'Other'}
                            {isPriorityIndustry(lead.industry) && <SidebarIcon name="star" className="w-3 h-3 ml-1 fill-current" />}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-medium ${getLobBadge(lead.lob)}`}>
                            {lobLabel(lead.lob)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 text-xs text-gray-600 bg-gray-100 px-2 py-1 rounded-lg border border-gray-200">
                            <SidebarIcon name="energy" className="w-3 h-3 text-amber-500" /> {lead.intentSignal || 'N/A'}
                          </span>
                          {vendorStatus(lead) === 'review' && (
                            <div
                              className="mt-1 inline-flex items-center text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded"
                              title={vendorStatusReason(lead) || 'Vendor selection status unclear'}
                            >
                              <SidebarIcon name="warning" className="w-3 h-3 mr-1" /> Review required
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-600">{lead.recommendedService || '-'}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center justify-center w-9 h-9 rounded-full text-xs font-medium font-mono ${getScoreClass(lead.leadScore)}`}>
                            {lead.leadScore}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500">
                          {(() => {
                            const source = leadSource(lead);
                            return (
                              <>
                                <div className="text-gray-700">
                                  {source.type}
                                </div>
                                <div className="text-[10px] text-gray-400">{source.where}</div>
                              </>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500">
                          {new Date(lead.discoveredAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </td>
                        <td className="px-2 py-3 text-center align-top" onClick={(e) => e.stopPropagation()}>
                          <NotRelevantCheckbox
                            lead={lead}
                            onChange={async (moved, toNotRelevant) => {
                              setLastMoved({ id: moved.id, name: moved.companyName, toNotRelevant });
                              await refreshLeads();
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Recent Scans Section */}
        <div className="px-6 pb-6">
          <h3 className="text-sm font-medium text-gray-900 mb-3">Recent Scans</h3>
          <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-200">
            {scanHistory.length === 0 ? (
              <div className="px-4 py-3 text-center text-sm text-gray-500">No scans yet</div>
            ) : (
              scanHistory.map((scan: any) => (
                <div key={scan.id} className="px-4 py-3 flex justify-between items-center text-sm">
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
    </div>
  );
}
