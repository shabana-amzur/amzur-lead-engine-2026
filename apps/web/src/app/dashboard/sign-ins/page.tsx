'use client';

// Sign-in log, admin only (user, 2026-12-08: "as admin I want to check who is
// logging and their time of logins. Only I want to access it"). The API
// refuses everyone else (apps/api/src/routes/admin.ts, ADMIN_EMAILS).
import { useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { adminAPI } from '@/lib/api';

const RANGES = [7, 30, 90];

const when = (value: string) =>
  new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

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

export default function SignInsPage() {
  const [days, setDays] = useState(30);
  const { data, error } = useSWR(`/api/admin/sign-ins?days=${days}`, () => adminAPI.signIns(days));
  const people: any[] = data?.people || [];
  const signIns: any[] = data?.signIns || [];

  return (
    <main className="max-w-6xl mx-auto px-4 py-4 sm:px-6 sm:py-6">
      <Link href="/dashboard" className="text-sm text-gray-600 hover:text-gray-900">
        ← Back to Dashboard
      </Link>

      <div className="mt-4 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Sign-ins</h1>
          <p className="text-sm text-gray-600 mt-1">
            Who signed in to the dashboard and when. A sign-in lasts 7 days; &ldquo;last active&rdquo; is the last time that session used the
            dashboard. Only you can see this page.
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
                      <th className="px-5 py-2">Sign-ins</th>
                      <th className="px-5 py-2">Last sign-in</th>
                      <th className="px-5 py-2">Last active</th>
                      <th className="px-5 py-2">First sign-in</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {people.map((p) => (
                      <tr key={p.email}>
                        <td className="px-5 py-2.5">
                          <div className="font-medium text-gray-900">{p.name || p.email}</div>
                          {p.name && <div className="text-xs text-gray-500">{p.email}</div>}
                        </td>
                        <td className="px-5 py-2.5 font-mono text-gray-700">{p.signIns}</td>
                        <td className="px-5 py-2.5 text-gray-700">{when(p.lastSignIn)}</td>
                        <td className="px-5 py-2.5 text-gray-700" title={when(p.lastActive)}>{ago(p.lastActive)}</td>
                        <td className="px-5 py-2.5 text-gray-500">{when(p.firstSignIn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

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
                        <td className="px-5 py-2.5 text-gray-700">{when(s.signedInAt)}</td>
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
