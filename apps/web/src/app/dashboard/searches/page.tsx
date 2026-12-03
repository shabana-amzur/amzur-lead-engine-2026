'use client';

// Searches: how every lead search has performed. Runs and results come from
// the scan history; leads are those each search saved, with what the team did
// with them (still on the dashboard, verified, not relevant). Paid searches
// that never produce a lead are the ones to change or pause.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { scanAPI } from '@/lib/api';
import { LOB_OPTIONS, lobLabel } from '@/lib/lobs';
import { useMarketingUser } from '@/lib/marketingUser';
import GoogleSignIn from '@/components/GoogleSignIn';

const RANGES = [7, 30, 90];

const KINDS: { value: string; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'jobs', label: 'Job boards' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'web', label: 'RFP web' },
  { value: 'news', label: 'News' },
  { value: 'events', label: 'Events' },
];
const KIND_LABEL: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.value, k.label]));

type SortKey = 'leads' | 'shown' | 'runs' | 'results' | 'lastLeadAt';

const shortDate = (value: string | null) =>
  value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '–';

const FORM_KINDS = [
  { value: 'jobs', label: 'Job boards (Greenhouse / Lever)', example: 'site:greenhouse.io OR site:lever.co ("contract" OR "contractor") "NetSuite Developer" OR "Java Developer"' },
  { value: 'linkedin', label: 'LinkedIn posts', example: 'site:linkedin.com/posts ("can anyone recommend" OR "looking for") ("NetSuite partner")' },
  { value: 'web', label: 'RFP web search', example: '"request for proposals" ERP OR NetSuite 2026 proposals due -awarded' },
  { value: 'news', label: 'News (free)', example: '(RFP OR "request for proposals") ("software development" OR ERP)' },
];

type FormValues = { kind: string; lob: string; intent: string; query: string };

// Add a search, or edit one (where it searches can't change once added).
function SearchForm({ initial, editing, onSave, onCancel }: { initial: FormValues; editing: boolean; onSave: (values: FormValues) => Promise<void>; onCancel: () => void }) {
  const [values, setValues] = useState<FormValues>(initial);
  const [check, setCheck] = useState<{ errors: string[]; warnings: string[]; paidRunsPerMonth: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof FormValues, value: string) => setValues((current) => ({ ...current, [key]: value }));

  // Live checks as the query is typed.
  useEffect(() => {
    const timer = setTimeout(() => {
      scanAPI.validateSearch(values).then(setCheck).catch(() => setCheck(null));
    }, 400);
    return () => clearTimeout(timer);
  }, [values]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave({ ...values, intent: values.intent.trim(), query: values.query.trim() });
    } catch (e: any) {
      setError(e.message || 'Could not save the search');
    } finally {
      setSaving(false);
    }
  };
  const example = FORM_KINDS.find((k) => k.value === values.kind)?.example;

  return (
    <div className="rounded-lg border border-purple-200 bg-purple-50/40 p-4">
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-xs text-gray-600">
          Where it searches
          <select value={values.kind} disabled={editing} onChange={(e) => set('kind', e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm disabled:bg-gray-100">
            {FORM_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-600">
          Service
          <select value={values.lob} onChange={(e) => set('lob', e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm">
            <option value="auto">Service from the text</option>
            {LOB_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-600">
          What it looks for (shown on each lead)
          <input value={values.intent} onChange={(e) => set('intent', e.target.value)} placeholder="e.g. Hiring IT contractors in Texas" className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm" />
        </label>
      </div>
      <label className="mt-3 block text-xs text-gray-600">
        Query
        <textarea value={values.query} onChange={(e) => set('query', e.target.value)} rows={3} placeholder={example} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 font-mono text-xs" />
      </label>
      {example && !values.query && <div className="mt-1 text-[11px] text-gray-500">Example: {example}</div>}
      {check && (
        <div className="mt-2 space-y-1 text-xs">
          {check.errors.map((message) => (
            <div key={message} className="text-red-700">✕ {message}</div>
          ))}
          {check.warnings.map((message) => (
            <div key={message} className="text-amber-700">! {message}</div>
          ))}
          <div className="text-gray-600">
            {check.paidRunsPerMonth ? `About ${check.paidRunsPerMonth} paid search requests a month (runs once a day).` : 'Free: Google News, runs once a day.'}
          </div>
        </div>
      )}
      {error && <div className="mt-2 text-xs text-red-700">{error}</div>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={save} disabled={saving || !!check?.errors.length} className="rounded-md bg-[#2f0a4d] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#45136e] disabled:opacity-50">
          {saving ? 'Saving…' : editing ? 'Save changes' : 'Add search'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
          Cancel
        </button>
      </div>
    </div>
  );
}

function Tile({ label, value, note, tone = 'default' }: { label: string; value: number | string; note?: string; tone?: 'default' | 'warn' }) {
  return (
    <div className={`rounded-lg border bg-white px-4 py-3 ${tone === 'warn' ? 'border-amber-200' : 'border-gray-200'}`}>
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${tone === 'warn' ? 'text-amber-700' : 'text-gray-900'}`}>{value}</div>
      {note && <div className="mt-0.5 text-[11px] text-gray-500">{note}</div>}
    </div>
  );
}

export default function SearchesPage() {
  const [days, setDays] = useState(30);
  const [kind, setKind] = useState('all');
  const [noLeadsOnly, setNoLeadsOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>('leads');
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, isLoading, mutate } = useSWR(`/api/scan/searches/performance?days=${days}`, () => scanAPI.searchPerformance(days), {
    keepPreviousData: true,
  });
  const user = useMarketingUser();
  // The form: adding a search ('new') or editing one (its id).
  const [formFor, setFormFor] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const act = async (task: () => Promise<any>) => {
    setActionError('');
    try {
      await task();
      await mutate();
    } catch (e: any) {
      setActionError(e.message || 'That change could not be saved');
    }
  };

  const all: any[] = data?.searches || [];
  const rows = useMemo(() => {
    const filtered = all.filter((s) => (kind === 'all' || s.kind === kind) && (!noLeadsOnly || s.leads === 0));
    const value = (s: any) => (sort === 'lastLeadAt' ? (s.lastLeadAt ? new Date(s.lastLeadAt).getTime() : 0) : s[sort] || 0);
    return [...filtered].sort((a, b) => value(b) - value(a) || b.runs - a.runs);
  }, [all, kind, noLeadsOnly, sort]);

  const sum = (key: string, list = all) => list.reduce((total, s) => total + (s[key] || 0), 0);
  const paidRuns = sum('runs', all.filter((s) => s.paid));
  const deadPaid = all.filter((s) => s.paid && s.leads === 0);

  const header = (key: SortKey, label: string, title?: string) => (
    <th className="px-3 py-2 text-right text-xs font-medium uppercase text-gray-500 whitespace-nowrap" title={title}>
      <button type="button" onClick={() => setSort(key)} className={sort === key ? 'text-gray-900' : 'hover:text-gray-700'}>
        {label}
        {sort === key ? ' ↓' : ''}
      </button>
    </th>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="max-w-7xl mx-auto px-4 py-4 sm:px-6 sm:py-6">
        <Link href="/dashboard" className="text-sm text-gray-600 hover:text-gray-900">
          ← Back to Dashboard
        </Link>

        <div className="mt-4 mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Searches</h1>
            <p className="mt-1 text-sm text-gray-600">
              How each lead search performed: how often it ran, what it found, and what became of its leads. Pause, edit or add searches here;
              scans use the changes from their next run.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {user ? (
              <button type="button" onClick={() => setFormFor('new')} className="rounded-md bg-[#2f0a4d] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#45136e]">
                + Add search
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs text-gray-500">
                Sign in to change searches <GoogleSignIn size="small" />
              </div>
            )}
          </div>
          <div className="inline-flex overflow-hidden rounded-md border border-gray-300 bg-white text-sm">
            {RANGES.map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => setDays(range)}
                className={`px-3 py-1.5 ${days === range ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 hover:bg-gray-50'}`}
              >
                {range} days
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-gray-500">Search performance is unavailable right now.</div>
        ) : !data && isLoading ? (
          <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-gray-500">Loading search performance…</div>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
              <Tile label="Searches" value={all.length} note={`${data?.scans || 0} scans in ${days} days`} />
              <Tile label="Paid searches run" value={paidRuns.toLocaleString('en-US')} note="Each run is one paid search request" />
              <Tile label="Leads saved" value={sum('leads')} note={`${sum('verified')} verified · ${sum('notRelevant')} not relevant`} />
              <Tile label="On the dashboard now" value={sum('shown')} note="Still current and passing every check" />
              <Tile
                label="Paid searches with no leads"
                value={deadPaid.length}
                note={`${sum('runs', deadPaid).toLocaleString('en-US')} paid runs with nothing to show`}
                tone={deadPaid.length ? 'warn' : 'default'}
              />
            </div>

            {formFor === 'new' && (
              <div className="mb-4">
                <SearchForm
                  initial={{ kind: 'linkedin', lob: 'auto', intent: '', query: '' }}
                  editing={false}
                  onCancel={() => setFormFor(null)}
                  onSave={async (values) => {
                    await scanAPI.addSearch(values);
                    setFormFor(null);
                    await mutate();
                  }}
                />
              </div>
            )}
            {actionError && <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>}

            <div className="rounded-lg border border-gray-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
                <div className="flex flex-wrap gap-1.5">
                  {KINDS.map((k) => {
                    const count = k.value === 'all' ? all.length : all.filter((s) => s.kind === k.value).length;
                    return (
                      <button
                        key={k.value}
                        type="button"
                        onClick={() => setKind(k.value)}
                        className={`rounded-full border px-3 py-1 text-xs ${kind === k.value ? 'border-[#2f0a4d] bg-purple-50 text-[#2f0a4d] font-medium' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                      >
                        {k.label} <span className="text-gray-400">{count}</span>
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={noLeadsOnly} onChange={(e) => setNoLeadsOnly(e.target.checked)} />
                  Only searches with no leads
                </label>
              </div>

              {rows.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-500">No searches match.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-medium uppercase text-gray-500">Search</th>
                        {header('runs', 'Runs', 'Times the search ran in this period')}
                        {header('results', 'Results', 'Results returned, all runs together')}
                        {header('leads', 'Leads', 'Leads this search saved')}
                        {header('shown', 'On dashboard', 'Of those, still on the dashboard (current, passing every check)')}
                        <th className="px-3 py-2 text-right text-xs font-medium uppercase text-gray-500 whitespace-nowrap" title="Ticked verified by marketing / marked not relevant">
                          Verified / Not rel.
                        </th>
                        {header('lastLeadAt', 'Last lead')}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((s) => {
                        const reasons = Object.entries(s.notRelevantReasons || {}) as [string, number][];
                        const wasted = s.paid && s.runs > 0 && s.leads === 0;
                        return (
                          <tr key={s.id} className={`border-t border-gray-100 align-top ${wasted ? 'bg-amber-50/40' : ''}`}>
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-gray-900">
                                {s.intent}
                                {s.paused && <span className="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium uppercase text-gray-700">Paused</span>}
                                {s.edited && <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-blue-800">Edited</span>}
                                {s.builtin === false && <span className="ml-2 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-purple-800">Added</span>}
                              </div>
                              <div className="mt-0.5 text-[11px] text-gray-500">
                                {KIND_LABEL[s.kind] || s.kind} · {s.lob === 'auto' ? 'Service from the text' : lobLabel(s.lob)} · {s.schedule} · {s.provider}
                                {s.kind === 'news' ? ' · free' : ''}
                              </div>
                              {(s.query || s.filters?.length > 0) && (
                                <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className="mt-1 text-[11px] text-blue-700 hover:underline">
                                  {open === s.id ? 'Hide query' : 'Show query'}
                                </button>
                              )}
                              {open === s.id && (
                                <div className="mt-1 max-w-2xl rounded bg-gray-50 p-2 font-mono text-[11px] text-gray-700 break-words">
                                  {s.query}
                                  {s.filters?.length > 0 && <div className="mt-1 font-sans text-gray-500">Also: {s.filters.join(' · ')}</div>}
                                </div>
                              )}
                              {user && s.builtin !== undefined && (
                                <div className="mt-1.5 flex flex-wrap gap-3 text-[11px]">
                                  <button type="button" onClick={() => act(() => scanAPI.updateSearch(s.id, { paused: !s.paused }))} className="text-gray-700 hover:underline">
                                    {s.paused ? 'Resume' : 'Pause'}
                                  </button>
                                  <button type="button" onClick={() => setFormFor(formFor === s.id ? null : s.id)} className="text-gray-700 hover:underline">
                                    Edit
                                  </button>
                                  {s.builtin && (s.edited || s.paused) && (
                                    <button type="button" onClick={() => act(() => scanAPI.deleteSearch(s.id))} className="text-gray-700 hover:underline">
                                      Reset to default
                                    </button>
                                  )}
                                  {s.builtin === false && (
                                    <button
                                      type="button"
                                      onClick={() => window.confirm(`Delete the search "${s.intent}"? Leads it already found stay.`) && act(() => scanAPI.deleteSearch(s.id))}
                                      className="text-red-700 hover:underline"
                                    >
                                      Delete
                                    </button>
                                  )}
                                  {s.updatedBy && <span className="text-gray-400">Changed by {s.updatedBy}</span>}
                                </div>
                              )}
                              {formFor === s.id && (
                                <div className="mt-2">
                                  <SearchForm
                                    initial={{ kind: s.kind, lob: s.lob, intent: s.intent, query: s.query }}
                                    editing
                                    onCancel={() => setFormFor(null)}
                                    onSave={async (values) => {
                                      await scanAPI.updateSearch(s.id, { lob: values.lob, intent: values.intent, query: values.query });
                                      setFormFor(null);
                                      await mutate();
                                    }}
                                  />
                                </div>
                              )}
                              {reasons.length > 0 && (
                                <div className="mt-1 text-[11px] text-gray-500">
                                  Not relevant because: {reasons.map(([reason, n]) => `${reason}${n > 1 ? ` (${n})` : ''}`).join('; ')}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{s.runs || (s.kind === 'events' ? '–' : 0)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">
                              {s.kind === 'events' ? '–' : s.results}
                              {s.emptyRuns > 0 && <div className="text-[11px] text-gray-400">{s.emptyRuns} empty</div>}
                            </td>
                            <td className={`px-3 py-2.5 text-right tabular-nums font-medium ${s.leads ? 'text-gray-900' : wasted ? 'text-amber-700' : 'text-gray-400'}`}>{s.leads}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{s.shown}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">
                              {s.verified} / {s.notRelevant}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap text-gray-700">{shortDate(s.lastLeadAt)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <p className="mt-3 text-xs text-gray-500">
              Event searches (funding, new leaders, acquisitions, SEC filings, competitor news) read free news and filings, then use paid company
              lookups for the companies they find; their runs aren't counted per search. Highlighted rows: paid searches that found no lead in this period.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
