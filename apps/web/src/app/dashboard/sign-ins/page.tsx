'use client';

// Sign-in log, admin only (user, 2026-12-08: "as admin I want to check who is
// logging and their time of logins. Only I want to access it"). The API
// refuses everyone else (apps/api/src/routes/admin.ts, ADMIN_EMAILS).
// Also (same day): who is online now, sessions from before the log, people
// seen only in the leads' activity logs, and each person's journey (the lists
// and leads they opened, api routes/activity.ts).
import { useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { adminAPI } from '@/lib/api';

const RANGES = [7, 30, 90];

const when = (value: string) =>
  new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const timeOnly = (value: string) => new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const dayOf = (value: string) => new Date(value).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// "5 min ago", "3 h ago", "2 days ago"; under a minute is "just now".
function ago(value: string) {
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

const deviceText = (s: { browser?: string | null; device?: string | null }) =>
  [s.browser, s.device].filter(Boolean).join(' on ') || '–';

const OnlineDot = () => <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-label="Online" />;

function PageLink({ view }: { view: { label?: string | null; path: string } }) {
  const text = view.label || view.path;
  return view.path.startsWith('/dashboard/leads/') ? (
    <Link href={view.path} className="text-blue-700 hover:text-blue-900">
      {text}
    </Link>
  ) : (
    <span>{text}</span>
  );
}

// One person's journey, grouped by day, newest first.
function Journey({ email, name, days, onClose }: { email: string; name?: string | null; days: number; onClose: () => void }) {
  const { data, error } = useSWR(`/api/admin/journey?email=${email}&days=${days}`, () => adminAPI.journey(email, days));
  const views: any[] = data?.views || [];
  const byDay: [string, any[]][] = [];
  for (const view of views) {
    const day = dayOf(view.at);
    const group = byDay.find(([d]) => d === day);
    if (group) group[1].push(view);
    else byDay.push([day, [view]]);
  }
  return (
    <section className="mt-5 bg-white border border-blue-200 rounded-lg overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-gray-100">
        <h2 className="text-sm font-semibold text-gray-700">
          Journey: {name || email} <span className="font-normal text-gray-500">· last {days} days · {data ? views.length : '…'} pages opened</span>
        </h2>
        <button type="button" onClick={onClose} className="text-sm text-gray-500 hover:text-gray-900">
          Close
        </button>
      </div>
      {error ? (
        <p className="px-5 py-4 text-sm text-gray-600">{error.message || 'Could not load the journey.'}</p>
      ) : data && views.length === 0 ? (
        <p className="px-5 py-4 text-sm text-gray-500">Nothing opened yet. Pages are recorded from 8 Dec 2026, when this was added.</p>
      ) : (
        <div className="max-h-[32rem] overflow-y-auto px-5 py-3">
          {byDay.map(([day, items]) => (
            <div key={day} className="mb-3">
              <div className="text-xs font-medium uppercase tracking-wide text-gray-500">{day}</div>
              <ul className="mt-1.5 space-y-1">
                {items.map((view) => (
                  <li key={view.id} className="flex gap-3 text-sm">
                    <span className="w-20 shrink-0 tabular-nums text-gray-500">{timeOnly(view.at)}</span>
                    <PageLink view={view} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function SignInsPage() {
  const [days, setDays] = useState(30);
  const [journeyOf, setJourneyOf] = useState<{ email: string; name?: string | null } | null>(null);
  // Refreshed every 30 s, so "Online now" stays current.
  const { data, error } = useSWR(`/api/admin/sign-ins?days=${days}`, () => adminAPI.signIns(days), { refreshInterval: 30000 });
  const people: any[] = data?.people || [];
  const signIns: any[] = data?.signIns || [];
  const earlierPeople: any[] = data?.earlierPeople || [];
  const online = people.filter((p) => p.online);

  return (
    <main className="max-w-6xl mx-auto px-4 py-4 sm:px-6 sm:py-6">
      <Link href="/dashboard" className="text-sm text-gray-600 hover:text-gray-900">
        ← Back to Dashboard
      </Link>

      <div className="mt-4 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Sign-ins</h1>
          <p className="text-sm text-gray-600 mt-1">
            Who signed in to the dashboard, when, and what they opened. A sign-in lasts 7 days; &ldquo;last active&rdquo; is the last time that
            person used the dashboard. Only you can see this page.
          </p>
        </div>
        <div className="flex gap-1">
          {RANGES.map((range) => (
            <button
              key={range}
              type="button"
              onClick={() => setDays(range)}
              className={`rounded-md border px-3 py-1.5 text-sm ${days === range ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              Last {range} days
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-gray-200 bg-white px-5 py-4 text-sm text-gray-600">{error.message || 'Could not load the sign-in log.'}</p>
      ) : (
        <>
          <section className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50/50 px-5 py-4">
            <h2 className="text-sm font-semibold text-emerald-900 uppercase tracking-wide">
              Online now ({data ? online.length : '…'})
              <span className="ml-2 font-normal normal-case tracking-normal text-emerald-800">used the dashboard in the last {data?.onlineMinutes || 5} minutes</span>
            </h2>
            {data && online.length === 0 ? (
              <p className="mt-2 text-sm text-gray-600">Nobody right now.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {online.map((p) => (
                  <li key={p.email} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                    <OnlineDot />
                    <span className="font-medium text-gray-900">{p.name || p.email}</span>
                    {p.lastView && (
                      <span className="text-gray-600">
                        · on <PageLink view={p.lastView} /> ({ago(p.lastView.at)})
                      </span>
                    )}
                    <button type="button" onClick={() => setJourneyOf({ email: p.email, name: p.name })} className="text-xs font-medium text-blue-700 hover:text-blue-900">
                      Journey
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">People ({data ? people.length : '…'})</h2>
            </div>
            {data && people.length === 0 ? (
              <p className="px-5 py-4 text-sm text-gray-500">Nobody has signed in in the last {days} days.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-5 py-2">Person</th>
                      <th className="px-5 py-2">Last active</th>
                      <th className="px-5 py-2">Last opened</th>
                      <th className="px-5 py-2">Leads opened</th>
                      <th className="px-5 py-2">Sign-ins</th>
                      <th className="px-5 py-2">Last sign-in</th>
                      <th className="px-5 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {people.map((p) => (
                      <tr key={p.email}>
                        <td className="px-5 py-2.5">
                          <div className="flex items-center gap-2 font-medium text-gray-900">
                            {p.online && <OnlineDot />}
                            {p.name || p.email}
                          </div>
                          {p.name && <div className="text-xs text-gray-500">{p.email}</div>}
                        </td>
                        <td className="px-5 py-2.5 text-gray-700" title={when(p.lastActive)}>{p.online ? <span className="text-emerald-700">online</span> : ago(p.lastActive)}</td>
                        <td className="px-5 py-2.5 text-gray-700">{p.lastView ? <PageLink view={p.lastView} /> : <span className="text-gray-400">–</span>}</td>
                        <td className="px-5 py-2.5 font-mono text-gray-700">{p.leadsOpened || 0}</td>
                        <td className="px-5 py-2.5 font-mono text-gray-700">{p.signIns}</td>
                        <td className="px-5 py-2.5 text-gray-500">{p.lastSignIn ? when(p.lastSignIn) : '–'}</td>
                        <td className="px-5 py-2.5 text-right">
                          <button type="button" onClick={() => setJourneyOf({ email: p.email, name: p.name })} className="text-sm font-medium text-blue-700 hover:text-blue-900">
                            Journey
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {journeyOf && <Journey key={journeyOf.email} email={journeyOf.email} name={journeyOf.name} days={days} onClose={() => setJourneyOf(null)} />}

          {earlierPeople.length > 0 && (
            <section className="mt-5 bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100">
                <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Used the dashboard before the sign-in log ({earlierPeople.length})</h2>
                <p className="mt-1 text-xs text-gray-500">
                  Not seen since the log started on 8 Dec 2026; found in the leads&apos; activity (verifying, follow-up, notes, Apollo reveals). They
                  appear under People as soon as they use the dashboard again.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-5 py-2">Person</th>
                      <th className="px-5 py-2">Last action</th>
                      <th className="px-5 py-2">When</th>
                      <th className="px-5 py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {earlierPeople.map((p) => (
                      <tr key={p.email}>
                        <td className="px-5 py-2.5 text-gray-900">{p.email}</td>
                        <td className="px-5 py-2.5 text-gray-700">{p.lastAction}</td>
                        <td className="px-5 py-2.5 text-gray-500" title={when(p.lastActionAt)}>{ago(p.lastActionAt)}</td>
                        <td className="px-5 py-2.5 font-mono text-gray-700">{p.actions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="mt-5 bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Every sign-in ({data ? signIns.length : '…'})</h2>
            </div>
            {data && signIns.length > 0 && (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-5 py-2">Signed in</th>
                      <th className="px-5 py-2">Person</th>
                      <th className="px-5 py-2">Browser</th>
                      <th className="px-5 py-2">Last active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {signIns.map((s) => (
                      <tr key={s.id}>
                        <td className="px-5 py-2.5 text-gray-700">
                          {when(s.signedInAt)}
                          {s.beforeLog && <div className="text-[11px] text-gray-400">signed in before the log started</div>}
                        </td>
                        <td className="px-5 py-2.5">
                          <span className="text-gray-900">{s.name || s.email}</span>
                          {s.name && <span className="text-xs text-gray-500"> · {s.email}</span>}
                        </td>
                        <td className="px-5 py-2.5 text-gray-600">{deviceText(s)}</td>
                        <td className="px-5 py-2.5 text-gray-600" title={when(s.lastSeenAt)}>{ago(s.lastSeenAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
