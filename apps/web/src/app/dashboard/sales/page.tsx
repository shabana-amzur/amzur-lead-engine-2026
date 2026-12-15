'use client';

// Sales leads: people the sales team met and pitched Amzur's services to
// (user, 2026-12-15). "Add lead" saves the meeting and the conversation; each
// lead's page has "Ask for next steps" (components/SalesLeads.tsx).
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import useSWR from 'swr';
import { authAPI, leadsAPI } from '@/lib/api';
import { serviceBadge, serviceLabel } from '@/lib/lobs';
import { useMarketingUser } from '@/lib/marketingUser';
import GoogleSignIn from '@/components/GoogleSignIn';
import { LEAD_STATUSES } from '@/components/FollowUpControls';
import { AddSalesLeadForm, NEXT_STEPS_LABEL, peopleOf } from '@/components/SalesLeads';
import { leadNotes } from '@/components/LeadNotes';

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export default function SalesLeadsPage() {
  const router = useRouter();
  const user = useMarketingUser();
  const { data, error, mutate } = useSWR('/api/leads?view=sales', () => leadsAPI.getSales());
  const [adding, setAdding] = useState(false);
  // Delete: only the person who added a lead, or the admin (the API checks too).
  const { data: session } = useSWR(user ? '/api/auth/verify' : null, () => authAPI.verify());
  const [deleting, setDeleting] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const canDelete = (lead: any) =>
    !!user && (String(lead.signals?.sales?.addedByEmail || '').toLowerCase() === String(user.email || '').toLowerCase() || !!session?.admin);
  const remove = async (lead: any) => {
    if (deleting || !window.confirm(`Delete the lead ${lead.companyName}? Its people, notes and suggestions are deleted too.`)) return;
    setDeleting(lead.id);
    setDeleteError('');
    try {
      await leadsAPI.deleteSalesLead(lead.id);
      await mutate();
    } catch (e: any) {
      setDeleteError(e?.message || 'Could not delete the lead');
    } finally {
      setDeleting('');
    }
  };
  const leads: any[] = data?.leads || [];
  const waiting = leads.filter((lead) => lead.nextStepsStatus === 'asked').length;

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6">
        <Link href="/dashboard" className="text-sm text-gray-600 hover:text-gray-900">
          ← Back to Dashboard
        </Link>

        <div className="mt-4 mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Sales leads</h1>
            <p className="mt-1 text-sm text-gray-600">
              People the sales team met and pitched to. Add the conversation, then ask for next steps on the lead&rsquo;s page.
            </p>
          </div>
          {user ? (
            !adding && (
              <button type="button" onClick={() => setAdding(true)} className="rounded-md bg-[#2f0a4d] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#45136e]">
                + Add lead
              </button>
            )
          ) : (
            <div className="flex items-center gap-2 text-xs text-gray-500">
              Sign in to add leads <GoogleSignIn size="small" />
            </div>
          )}
        </div>

        {adding && (
          <div className="mb-5">
            <AddSalesLeadForm
              onCancel={() => setAdding(false)}
              onSaved={(lead) => {
                setAdding(false);
                mutate();
                router.push(`/dashboard/leads/${lead.id}`);
              }}
            />
          </div>
        )}

        {deleteError && <p className="mb-3 text-xs text-red-600">{deleteError}</p>}
        {waiting > 0 && (
          <p className="mb-3 text-xs text-amber-800">
            {waiting} lead{waiting === 1 ? ' is' : 's are'} waiting for next-step suggestions from Claude.
          </p>
        )}

        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-medium uppercase text-gray-500">
              <tr>
                <th className="px-4 py-2.5">Company</th>
                <th className="px-4 py-2.5">Person</th>
                <th className="px-4 py-2.5">Met</th>
                <th className="px-4 py-2.5">Service</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Latest note</th>
                <th className="px-4 py-2.5">Next steps</th>
                <th className="px-4 py-2.5">Added by</th>
                <th className="px-4 py-2.5">
                  <span className="sr-only">Delete</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {error && (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-red-600">
                    Sales leads are unavailable right now.
                  </td>
                </tr>
              )}
              {!error && !data && (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-gray-500">
                    Loading…
                  </td>
                </tr>
              )}
              {data && leads.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-gray-500">
                    No sales leads yet. Use &ldquo;Add lead&rdquo; after a meeting.
                  </td>
                </tr>
              )}
              {leads.map((lead) => {
                const sales = lead.signals?.sales || {};
                const people = peopleOf(lead);
                const person = people[0] || {};
                const status = LEAD_STATUSES.find((s) => s.value === lead.signals?.workflow?.leadStatus);
                const latest = leadNotes(lead)[0];
                const next = NEXT_STEPS_LABEL[lead.nextStepsStatus || 'none'];
                return (
                  <tr key={lead.id} onClick={() => router.push(`/dashboard/leads/${lead.id}`)} className="cursor-pointer align-top hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <span className="font-medium text-gray-900">{lead.companyName}</span>
                      {lead.hq && <span className="block text-xs text-gray-500">{lead.hq}</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {person.name || person.email || '—'}
                      {person.title && <span className="block text-xs text-gray-500">{person.title}</span>}
                      {people.length > 1 && <span className="block text-xs text-gray-500">+{people.length - 1} more</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {formatDate(sales.metOn)}
                      <span className="block text-xs text-gray-500">
                        {sales.metWhere || sales.metAt}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${serviceBadge(lead)}`}>{lead.lob ? serviceLabel(lead) : 'Not chosen'}</span>
                    </td>
                    <td className="px-4 py-3">
                      {status ? <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${status.className}`}>{status.label}</span> : <span className="text-xs text-gray-400">—</span>}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-gray-600">
                      <span className="line-clamp-2">{latest?.detail || '—'}</span>
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium ${next.className}`}>{next.label}</td>
                    {/* The signed-in person who added the lead (user, 2026-12-15). */}
                    <td className="px-4 py-3 text-gray-700">
                      {sales.addedBy || '—'}
                      {sales.addedAt && <span className="block text-xs text-gray-500">{formatDate(sales.addedAt)}</span>}
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(event) => event.stopPropagation()}>
                      {canDelete(lead) && (
                        <button
                          type="button"
                          onClick={() => remove(lead)}
                          disabled={!!deleting}
                          title="Delete this lead"
                          className="rounded-md border border-gray-200 bg-white px-2 py-1 text-xs text-gray-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                        >
                          {deleting === lead.id ? 'Deleting…' : 'Delete'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
