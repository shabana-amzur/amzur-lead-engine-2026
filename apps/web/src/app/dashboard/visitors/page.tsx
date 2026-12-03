'use client';

// Website visitors: who is browsing amzur.com, where they came from and what
// they read. Visitors who filled in the form link to their inbound lead.
import { Fragment, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { inboundAPI } from '@/lib/api';
import CreditSignIn from '@/components/CreditSignIn';
import { SIGN_IN_FOR_CREDITS, signedInForCredits } from '@/lib/marketingUser';
import { regionLabel } from '@/lib/regions';

const RANGES = [7, 30, 90];
const PAGE_SIZE = 10;

// Page numbers to show: first, last, and the current page with its neighbours.
function pageNumbers(current: number, total: number): (number | '…')[] {
  const wanted = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
}

const when = (value: string) =>
  new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const duration = (seconds: number) => {
  if (!seconds) return '–';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

// "US" -> "United States"; "unknown" -> "Location unknown".
const regionNames = typeof Intl !== 'undefined' && (Intl as any).DisplayNames ? new (Intl as any).DisplayNames(['en'], { type: 'region' }) : null;
const countryName = (code: string) => {
  if (code === 'unknown') return 'Location unknown';
  try {
    return regionNames?.of(code) || code;
  } catch {
    return code;
  }
};

// Why a visitor's company isn't shown: what their network belongs to.
const NETWORK_LABELS: Record<string, string> = {
  isp: 'Home / office broadband',
  mobile: 'Mobile network',
  vpn: 'VPN',
  hosting: 'Cloud / hosting',
  internal: 'Amzur (internal)',
};

const pageName = (title: string | null, path: string) => (title ? title.replace(/\s*[|–-]\s*Amzur.*$/i, '') : path) || path;
// The tracker runs on amzur.com only: a visit's path is a page there.
const pageUrl = (path: string) => `https://amzur.com${path && path.startsWith('/') ? path : `/${path || ''}`}`;

// A page name linking to the page on amzur.com (new tab; doesn't select the row).
function PageLink({ title, path, className = '' }: { title: string | null; path: string; className?: string }) {
  return (
    <a href={pageUrl(path)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className={`hover:text-blue-700 hover:underline ${className}`} title={pageUrl(path)}>
      {pageName(title, path)}
    </a>
  );
}

// A ranked list with one thin bar per row (single series: one hue, value labelled).
const TOP_ROWS = 5;

function BarList({
  rows,
  unit,
  onSelect,
  selected,
}: {
  rows: { key: string; label: string; value: number; hint?: string; href?: string }[];
  unit: string;
  onSelect?: (key: string) => void;
  selected?: string;
}) {
  // Top rows only until asked, so the summaries stay short.
  const [showAll, setShowAll] = useState(false);
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-gray-500">No visits in this period yet.</p>;
  const shownRows = showAll ? rows : rows.slice(0, TOP_ROWS);
  return (
    <>
    <ul className="space-y-2.5">
      {shownRows.map((row) => (
        <li
          key={row.key}
          title={`${row.label}: ${row.value.toLocaleString('en-US')} ${unit}${row.hint ? ` (${row.hint})` : ''}${onSelect ? ' · click to show only these visitors' : ''}`}
          onClick={onSelect ? () => onSelect(row.key) : undefined}
          className={`${onSelect ? 'cursor-pointer rounded -mx-1.5 px-1.5 py-0.5 hover:bg-gray-50' : ''} ${selected === row.key ? 'bg-blue-50' : ''}`}
        >
          <div className="flex items-baseline justify-between gap-3 text-sm">
            {row.href ? (
              <a href={row.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-gray-800 truncate hover:text-blue-700 hover:underline">
                {row.label}
              </a>
            ) : (
              <span className="text-gray-800 truncate">{row.label}</span>
            )}
            <span className="text-gray-600 font-mono text-xs shrink-0">{row.value.toLocaleString('en-US')}</span>
          </div>
          <div className="mt-1 h-1.5 bg-gray-100 rounded-full">
            <div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
    {rows.length > TOP_ROWS && (
      <button type="button" onClick={() => setShowAll(!showAll)} className="mt-3 text-sm font-medium text-blue-600 hover:text-blue-800">
        {showAll ? 'Show top 5' : `Show all ${rows.length}`}
      </button>
    )}
    </>
  );
}

// People at a visitor's company whose role fits what they read: the likeliest
// readers and the right people to contact. A visitor is anonymous, so this is
// never "who it was". The list is a free Apollo search; revealing a person's
// email and LinkedIn profile costs 1 Apollo credit and is saved for next time.
type LikelyPerson = {
  id: string;
  firstName: string | null;
  name: string;
  title: string | null;
  hasEmail: boolean;
  fitsService: boolean;
  revealed?: { name: string; title: string | null; email: string | null; emailStatus: string | null; linkedinUrl: string | null; revealedBy?: string | null };
};

// Free: LinkedIn's people search for them (the exact profile comes with a reveal).
const linkedInSearch = (person: LikelyPerson, company: string) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([person.firstName || person.name.split(' ')[0], company].filter(Boolean).join(' '))}`;

function LikelyPeople({ visitorId }: { visitorId: string }) {
  const { data, error, isLoading, mutate } = useSWR(`/api/inbound/visitors/${visitorId}/people`, () => inboundAPI.people(visitorId));
  const [revealing, setRevealing] = useState('');
  const [revealError, setRevealError] = useState('');
  if (isLoading) return <p className="text-sm text-gray-500">Looking up people at this company…</p>;
  if (error) return <p className="text-sm text-red-600">{error.message || 'Could not look up people at this company.'}</p>;
  const people: LikelyPerson[] = data?.people || [];
  const company = data?.company?.name || data?.company?.domain || 'this company';
  const left: number | undefined = data?.revealsLeftToday;

  const reveal = async (person: LikelyPerson) => {
    if (!signedInForCredits()) return setRevealError(SIGN_IN_FOR_CREDITS);
    setRevealing(person.id);
    setRevealError('');
    try {
      const result = await inboundAPI.revealPerson(visitorId, person.id);
      await mutate(
        {
          ...data,
          revealsLeftToday: result.revealsLeftToday,
          people: people.map((p) => (p.id === person.id ? { ...p, revealed: result.revealed } : p)),
        },
        { revalidate: false }
      );
    } catch (e: any) {
      setRevealError(e?.message || 'Could not reveal this person.');
    } finally {
      setRevealing('');
    }
  };

  return (
    <div className="text-sm">
      <p className="text-gray-700">
        {data?.service ? (
          <>
            They read about <span className="font-medium">{data.service}</span>. People at {company} in roles that look after it:
          </>
        ) : (
          <>Senior technology and operations people at {company}:</>
        )}
      </p>
      <p className="text-xs text-gray-500 mt-0.5">
        Best guesses from their role, not who visited: the visitor stays anonymous until they fill in the contact form. Revealing an email and
        LinkedIn profile uses 1 Apollo credit{typeof left === 'number' ? ` (${left} left today)` : ''}.
      </p>
      <div className="mt-2"><CreditSignIn /></div>
      {revealError && <p className="mt-1 text-xs text-red-600">{revealError}</p>}
      {people.length === 0 ? (
        <p className="mt-2 text-gray-500">Apollo has no senior people listed at {company}.</p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-200 rounded-md border border-gray-200 bg-white">
          {people.map((p) => {
            const r = p.revealed;
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
                <div className="min-w-0">
                  <span className="font-medium text-gray-900">{r?.name || p.name}</span>
                  <span className="ml-2 text-gray-600">{r?.title || p.title || 'Title unknown'}</span>
                  {r && (
                    <div className="text-xs mt-0.5 flex flex-wrap gap-x-3">
                      {r.email ? (
                        <a href={`mailto:${r.email}`} className="text-blue-600 hover:text-blue-800">
                          {r.email}
                        </a>
                      ) : (
                        <span className="text-gray-500">No email found</span>
                      )}
                      {r.email && r.emailStatus && r.emailStatus !== 'verified' && <span className="text-amber-700">{r.emailStatus.replace(/_/g, ' ')}</span>}
                      {r.revealedBy && <span className="text-gray-400">revealed by {r.revealedBy}</span>}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs">
                  {r?.linkedinUrl ? (
                    <a href={r.linkedinUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-600 hover:text-blue-800">
                      LinkedIn profile
                    </a>
                  ) : (
                    <a href={linkedInSearch(p, company)} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800" title="Free: searches LinkedIn by first name and company">
                      Find on LinkedIn
                    </a>
                  )}
                  {!r && (
                    <button
                      type="button"
                      onClick={() => reveal(p)}
                      disabled={!!revealing || left === 0}
                      className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                    >
                      {revealing === p.id ? 'Revealing…' : p.hasEmail ? 'Reveal email & LinkedIn (1 credit)' : 'Reveal LinkedIn (1 credit)'}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function VisitorsPage() {
  const [days, setDays] = useState(30);
  const [includeAutomated, setIncludeAutomated] = useState(false);
  const [country, setCountry] = useState('');
  // "Came from": a channel ("medium:paid") or one source ("label:Google (paid ad)").
  const [from, setFrom] = useState('');
  const [page, setPage] = useState(1);
  // Only visitors whose network belongs to a company (lib/visitorCompany.js on the API).
  const [companiesOnly, setCompaniesOnly] = useState(false);
  // A stat tile picked: only returning visitors, or only those who contacted Amzur.
  const [show, setShow] = useState<'' | 'returning' | 'contacted'>('');
  // Visitor whose "Who might this be?" list is open.
  const [peopleFor, setPeopleFor] = useState('');
  // The visitor whose full list of pages is open ("+N more").
  const [pagesFor, setPagesFor] = useState<string | null>(null);
  const { data, error } = useSWR(`/api/inbound/visitors?days=${days}&automated=${includeAutomated}&country=${country}&from=${from}`, () =>
    inboundAPI.visitors(days, { includeAutomated, country, from })
  );
  const channels: { value: string; label: string; visitors: number }[] = data?.channels || [];
  const sources: { value: string; label: string; visitors: number }[] = data?.sources || [];
  const fromLabel = from ? [...channels, ...sources].find((o) => o.value === from)?.label || from.replace(/^(medium|label):/, '') : '';
  const pickFrom = (value: string) => {
    setFrom(value);
    setPage(1);
  };
  const countries: { code: string; visitors: number }[] = data?.countries || [];
  const totals = data?.totals;
  const allVisitors: any[] = data?.visitors || [];
  const identifiedCount = allVisitors.filter((v) => v.company).length;
  // Same rules as the tiles' counts (API totals): returning = more than one visit;
  // contacted = filled in the form, internal test enquiries left out.
  const contacted = (v: any) => !!v.leadId && !/\(internal test enquiry\)$/.test(v.leadName || '');
  const visitors = allVisitors.filter(
    (v) => (!companiesOnly || v.company) && (show !== 'returning' || v.sessions > 1) && (show !== 'contacted' || contacted(v))
  );
  const pickTile = (tile: '' | 'returning' | 'contacted' | 'pages') => {
    if (tile !== 'pages') {
      setShow(tile);
      setPage(1);
    }
    document.getElementById(tile === 'pages' ? 'most-read-pages' : 'recent-visitors')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const pageCount = Math.max(1, Math.ceil(visitors.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const shown = visitors.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const hiddenAutomated: number = data?.hiddenAutomated || 0;

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="max-w-6xl mx-auto px-4 py-4 sm:px-6 sm:py-6">
        <Link href="/dashboard" className="text-sm text-gray-600 hover:text-gray-900">
          ← Back to Dashboard
        </Link>

        <div className="mt-4 mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Website visitors</h1>
            <p className="text-sm text-gray-600 mt-1">
              People browsing amzur.com: where they came from, what they read and who went on to contact Amzur.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm">
              <span className="sr-only">Came from</span>
              <select
                value={from}
                onChange={(e) => pickFrom(e.target.value)}
                className={`max-w-[16rem] rounded-md border px-3 py-1.5 text-sm ${from ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-gray-300 bg-white text-gray-700'}`}
              >
                <option value="">Came from: anywhere</option>
                {/* Keep the chosen option listed even if a new date range has none. */}
                {from && ![...channels, ...sources].some((o) => o.value === from) && <option value={from}>{fromLabel} (0)</option>}
                {channels.length > 0 && (
                  <optgroup label="Channel">
                    {channels.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label} ({c.visitors.toLocaleString('en-US')})
                      </option>
                    ))}
                  </optgroup>
                )}
                {sources.length > 0 && (
                  <optgroup label="Source">
                    {sources.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label} ({c.visitors.toLocaleString('en-US')})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label className="text-sm">
              <span className="sr-only">Country</span>
              <select
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700"
              >
                <option value="">All countries</option>
                {/* Keep the chosen country listed even if it has no visitors in a new date range. */}
                {country && !countries.some((c) => c.code === country) && <option value={country}>{countryName(country)} (0)</option>}
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {countryName(c.code)} ({c.visitors.toLocaleString('en-US')})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                setCompaniesOnly(!companiesOnly);
                setPage(1);
              }}
              aria-pressed={companiesOnly}
              className={`rounded-md border px-3 py-1.5 text-sm ${companiesOnly ? 'border-blue-300 bg-blue-50 text-blue-800 font-medium' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              Identified companies ({identifiedCount.toLocaleString('en-US')})
            </button>
            <div className="flex rounded-md border border-gray-300 bg-white overflow-hidden text-sm">
              {RANGES.map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => {
                    setDays(range);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 ${days === range ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 hover:bg-gray-50'}`}
                >
                  {range} days
                </button>
              ))}
            </div>
          </div>
        </div>

        {from && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-gray-600">
            Showing visitors who came from
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 py-0.5 pl-2.5 pr-1 text-xs font-medium text-blue-800">
              {fromLabel}
              <button type="button" onClick={() => pickFrom('')} aria-label="Show visitors from anywhere" className="flex h-4 w-4 items-center justify-center rounded-full text-blue-500 hover:bg-blue-100">
                ×
              </button>
            </span>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            Website visitors couldn’t be loaded right now.
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          {(
            [
              { tile: '', label: 'Visitors', value: totals?.visitors, note: `in the last ${days} days${country ? ` · ${countryName(country)}` : ''}${from ? ` · ${fromLabel}` : ''}`, action: 'Show all visitors' },
              { tile: 'returning', label: 'Returning visitors', value: totals?.returning, note: 'came back more than once', action: 'Show returning visitors' },
              { tile: 'pages', label: 'Pages read', value: totals?.pageViews, note: 'page views', action: 'Show the most-read pages' },
              { tile: 'contacted', label: 'Contacted Amzur', value: totals?.formFills, note: 'filled in the form', action: 'Show visitors who contacted Amzur' },
            ] as const
          ).map(({ tile, label, value, note, action }) => {
            const selected = tile !== 'pages' && tile !== '' && show === tile;
            return (
              <button
                key={label}
                type="button"
                onClick={() => pickTile(selected ? '' : tile)}
                aria-pressed={tile === 'pages' || tile === '' ? undefined : selected}
                title={action}
                className={`text-left rounded-lg p-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  selected ? 'bg-blue-50 ring-1 ring-blue-300' : 'bg-gray-100 hover:bg-gray-200'
                }`}
              >
                <div className="text-xs text-gray-600 mb-2">{label}</div>
                <div className="text-2xl font-medium text-blue-700 font-mono">{data ? (value ?? 0).toLocaleString('en-US') : '…'}</div>
                <div className="text-xs mt-1 text-gray-500">{note}</div>
              </button>
            );
          })}
        </div>

        <section id="recent-visitors" className="scroll-mt-4 bg-white border border-gray-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Recent visitors</h2>
              {show && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 py-0.5 pl-2.5 pr-1 text-xs font-medium text-blue-800">
                  {show === 'returning' ? 'Returning visitors' : 'Contacted Amzur'}
                  <button type="button" onClick={() => pickTile('')} aria-label="Show all visitors" className="flex h-4 w-4 items-center justify-center rounded-full text-blue-500 hover:bg-blue-100">
                    ×
                  </button>
                </span>
              )}
            </div>
            {(hiddenAutomated > 0 || includeAutomated) && (
              <p className="text-xs text-gray-500 mt-1">
                {includeAutomated ? 'Including likely automated visits (email link scanners). ' : `${hiddenAutomated.toLocaleString('en-US')} automated visits hidden. `}
                <button
                  type="button"
                  onClick={() => {
                    setIncludeAutomated((value) => !value);
                    setPage(1);
                  }}
                  className="text-blue-600 hover:text-blue-800"
                >
                  {includeAutomated ? 'Hide them' : 'Show'}
                </button>
              </p>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 text-left">
                <tr>
                  <th className="px-5 py-2 font-medium whitespace-nowrap">Visitor</th>
                  <th className="px-5 py-2 font-medium whitespace-nowrap">Came from</th>
                  <th className="px-5 py-2 font-medium whitespace-nowrap">What they read</th>
                  <th className="px-5 py-2 font-medium text-right whitespace-nowrap">Last seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data && visitors.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-gray-500">
                      {show === 'returning'
                        ? 'No returning visitors in this period.'
                        : show === 'contacted'
                        ? 'Nobody filled in the contact form in this period.'
                        : companiesOnly
                        ? 'No visitors from an identified company in this period. Visitors on home broadband, mobile data or a VPN can\'t be matched to a company.'
                        : country
                        ? `No visitors from ${countryName(country)} in this period.`
                        : 'No visits recorded in this period. Once the tracker is added to amzur.com, visits appear here.'}
                    </td>
                  </tr>
                )}
                {shown.map((v) => (
                  <Fragment key={v.visitorId}>
                  <tr className="align-top hover:bg-gray-50/60">
                    {/* Visitor: who (company or network), where, and what to do next. */}
                    <td className="px-5 py-3.5">
                      {v.company ? (
                        <div className="font-medium text-gray-900">
                          {v.company.domain ? (
                            <a href={`https://${v.company.domain}`} target="_blank" rel="noopener noreferrer" className="hover:text-blue-700" title={v.company.domain}>
                              {v.company.name || v.company.domain}
                            </a>
                          ) : (
                            v.company.name
                          )}
                        </div>
                      ) : (
                        <div
                          className="text-gray-500"
                          title={
                            v.network
                              ? 'Their network belongs to an internet provider, mobile carrier, VPN or cloud host, not a company'
                              : 'No company lookup was made: the visit was before lookups were switched on, or the lookup could not run'
                          }
                        >
                          {v.network ? NETWORK_LABELS[v.network] || 'Not identified' : 'Not checked'}
                        </div>
                      )}
                      <div
                        className="text-xs text-gray-500 mt-0.5"
                        title={[v.device, [v.browser, v.os].filter(Boolean).join(' on ')].filter(Boolean).join(' · ') || undefined}
                      >
                        {v.country ? [regionLabel(v.region), v.city].filter(Boolean).join(' · ') : 'Location unknown'}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {v.leadId && (
                          <Link href={`/dashboard/leads/${v.leadId}`} className="font-medium text-green-700 hover:text-green-900">
                            Contacted Amzur: {v.leadName || 'open lead'} →
                          </Link>
                        )}
                        {v.company && (
                          <button
                            type="button"
                            onClick={() => setPeopleFor(peopleFor === v.visitorId ? '' : v.visitorId)}
                            aria-expanded={peopleFor === v.visitorId}
                            className="font-medium text-blue-600 hover:text-blue-800"
                          >
                            {peopleFor === v.visitorId ? 'Hide people' : 'Who might this be?'}
                          </button>
                        )}
                      </div>
                    </td>
                    {/* Came from: the source, and the ad keyword when they clicked an ad. */}
                    <td className="px-5 py-3.5 text-gray-800">
                      {v.cameFrom}
                      {v.adKeyword && (
                        <div className="mt-1">
                          <span className="inline-block rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-800" title={v.campaign ? `Campaign: ${v.campaign}` : undefined}>
                            “{v.adKeyword}”
                          </span>
                        </div>
                      )}
                      {!v.adKeyword && v.campaign && <div className="text-xs text-gray-500 mt-0.5">{v.campaign}</div>}
                    </td>
                    {/* What they read: the latest page, how much more, and how engaged. */}
                    <td className="px-5 py-3.5 text-gray-800">
                      {v.pages[0] ? (
                        <div className="max-w-[360px]">
                          <div className="truncate">
                            <PageLink title={v.pages[0].title} path={v.pages[0].path} />
                            {v.pages.length > 1 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPagesFor(pagesFor === v.visitorId ? null : v.visitorId);
                                }}
                                className="ml-1.5 text-gray-500 hover:text-blue-700"
                              >
                                {pagesFor === v.visitorId ? 'hide' : `+${v.pages.length - 1} more`}
                              </button>
                            )}
                          </div>
                          {pagesFor === v.visitorId && (
                            <ul className="mt-1 space-y-0.5 text-xs">
                              {v.pages.slice(1).map((p: any, i: number) => (
                                <li key={`${p.path}-${i}`} className="truncate">
                                  <PageLink title={p.title} path={p.path} className="text-gray-700" />
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : (
                        <span className="text-gray-400">–</span>
                      )}
                      <div className="text-xs text-gray-500 mt-0.5">
                        {[
                          `${v.sessions} visit${v.sessions === 1 ? '' : 's'}`,
                          `${v.pageViews} page${v.pageViews === 1 ? '' : 's'}`,
                          v.engagedSec ? `${duration(v.engagedSec)} reading` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap text-gray-600">{when(v.lastSeen)}</td>
                  </tr>
                  {peopleFor === v.visitorId && (
                    <tr>
                      <td colSpan={4} className="bg-gray-50 px-4 py-3">
                        <LikelyPeople visitorId={v.visitorId} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {visitors.length > PAGE_SIZE && (
            <nav className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-gray-100 text-sm" aria-label="Visitor pages">
              <span className="text-xs text-gray-500">
                Showing {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, visitors.length)} of {visitors.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPage(current - 1)}
                  disabled={current === 1}
                  className="px-2.5 py-1 rounded-md text-gray-700 hover:bg-gray-100 disabled:text-gray-300 disabled:hover:bg-transparent"
                >
                  ← Prev
                </button>
                {pageNumbers(current, pageCount).map((n, i) =>
                  n === '…' ? (
                    <span key={`gap-${i}`} className="px-1.5 text-gray-400">
                      …
                    </span>
                  ) : (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPage(n)}
                      aria-current={n === current ? 'page' : undefined}
                      className={`min-w-[2rem] px-2 py-1 rounded-md ${
                        n === current ? 'bg-blue-600 text-white font-medium' : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {n}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => setPage(current + 1)}
                  disabled={current === pageCount}
                  className="px-2.5 py-1 rounded-md text-gray-700 hover:bg-gray-100 disabled:text-gray-300 disabled:hover:bg-transparent"
                >
                  Next →
                </button>
              </div>
            </nav>
          )}
        </section>

        {/* Summaries below the list: the list is what the team works from. */}
        <div className="grid md:grid-cols-2 gap-4 mt-5">
          <section className="bg-white border border-gray-200 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Where visitors came from</h2>
            {data ? (
              <BarList
                unit="visitors"
                rows={sources.slice(0, 10).map((s) => ({ key: s.value, label: s.label, value: s.visitors }))}
                onSelect={(key) => {
                  pickFrom(from === key ? '' : key);
                  document.getElementById('recent-visitors')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                selected={from}
              />
            ) : (
              <p className="text-sm text-gray-500">Loading…</p>
            )}
          </section>
          <section id="most-read-pages" className="scroll-mt-4 bg-white border border-gray-200 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Most-read pages</h2>
            {data ? (
              <BarList
                unit="visitors"
                rows={(data.topPages || []).map((p: any) => ({
                  key: p.path,
                  label: pageName(p.title, p.path),
                  value: p.visitors,
                  hint: `${p.views} views`,
                  href: pageUrl(p.path),
                }))}
              />
            ) : (
              <p className="text-sm text-gray-500">Loading…</p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
