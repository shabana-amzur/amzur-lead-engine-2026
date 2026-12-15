'use client';

// Sales leads: people the sales team met and pitched Amzur's services to
// (user, 2026-12-15). "Add lead" saves who they met, where, what was pitched
// and the conversation (api lib/salesLeads.js); the lead page keeps the
// conversation as team notes. "Ask for next steps" records a request that
// Claude answers in chat (api scripts/next-steps-in-chat.js), as for
// "Can Amzur apply?": there is no AI API budget.
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import useSWR from 'swr';
import { authAPI, leadsAPI } from '@/lib/api';
import { LOB_DROPDOWN_OPTIONS, serviceBadge, serviceLabel } from '@/lib/lobs';
import { useMarketingUser } from '@/lib/marketingUser';
import GoogleSignIn from '@/components/GoogleSignIn';
import LeadNotes from '@/components/LeadNotes';
import FollowUpControls, { LEAD_STATUSES } from '@/components/FollowUpControls';

export const MET_AT = ['Meeting', 'Event / conference', 'Phone or video call', 'Referral', 'Other'];

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const formatTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';

const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = {
  company: '',
  website: '',
  location: '',
  personName: '',
  personTitle: '',
  email: '',
  phone: '',
  linkedinUrl: '',
  metAt: 'Meeting',
  metWhere: '',
  metOn: '',
  lob: '',
  leadStatus: '',
  notes: '',
};

const input = 'mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';

/** The "Add lead" form. onSaved gets the new lead. */
export function AddSalesLeadForm({ onSaved, onCancel }: { onSaved: (lead: any) => void; onCancel: () => void }) {
  const [values, setValues] = useState({ ...EMPTY, metOn: today() });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof typeof EMPTY, value: string) => setValues((current) => ({ ...current, [key]: value }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { lead } = await leadsAPI.addSalesLead(values);
      onSaved(lead);
    } catch (e: any) {
      setError(e?.message || 'Could not add the lead');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="rounded-lg border border-purple-200 bg-purple-50/40 p-4">
      <p className="text-sm font-semibold text-gray-900">Add a lead you met</p>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <label className="text-xs text-gray-600">
          Company *
          <input required value={values.company} onChange={(e) => set('company', e.target.value)} className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Website
          <input value={values.website} onChange={(e) => set('website', e.target.value)} placeholder="acme.com" className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Location
          <input value={values.location} onChange={(e) => set('location', e.target.value)} placeholder="City, country" className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Person met
          <input value={values.personName} onChange={(e) => set('personName', e.target.value)} placeholder="Name" className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Their title
          <input value={values.personTitle} onChange={(e) => set('personTitle', e.target.value)} placeholder="e.g. CFO" className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Email
          <input type="email" value={values.email} onChange={(e) => set('email', e.target.value)} className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Phone
          <input value={values.phone} onChange={(e) => set('phone', e.target.value)} className={input} />
        </label>
        <label className="text-xs text-gray-600">
          LinkedIn profile
          <input value={values.linkedinUrl} onChange={(e) => set('linkedinUrl', e.target.value)} placeholder="linkedin.com/in/…" className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Service pitched
          <select value={values.lob} onChange={(e) => set('lob', e.target.value)} className={input}>
            <option value="">Not sure yet</option>
            {LOB_DROPDOWN_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-600">
          How you met
          <select value={values.metAt} onChange={(e) => set('metAt', e.target.value)} className={input}>
            {MET_AT.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-600">
          Where
          <input value={values.metWhere} onChange={(e) => set('metWhere', e.target.value)} placeholder="e.g. SuiteWorld, their office" className={input} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-gray-600">
            When
            <input type="date" value={values.metOn} max={today()} onChange={(e) => set('metOn', e.target.value)} className={input} />
          </label>
          <label className="text-xs text-gray-600">
            How it went
            <select value={values.leadStatus} onChange={(e) => set('leadStatus', e.target.value)} className={input}>
              <option value="">Not sure</option>
              {LEAD_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <label className="mt-3 block text-xs text-gray-600">
        The conversation *
        <textarea
          required
          rows={5}
          value={values.notes}
          onChange={(e) => set('notes', e.target.value.slice(0, 4000))}
          placeholder="What they do, what they need, their current systems, what you pitched, how they reacted, budget or timing, what you agreed to do next…"
          className={input}
        />
      </label>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      <div className="mt-3 flex items-center gap-2">
        <button type="submit" disabled={saving} className="rounded-md bg-[#2f0a4d] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#45136e] disabled:opacity-50">
          {saving ? 'Saving…' : 'Save lead'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
          Cancel
        </button>
      </div>
    </form>
  );
}

export const NEXT_STEPS_LABEL: Record<string, { label: string; className: string }> = {
  none: { label: 'Not asked', className: 'text-gray-400' },
  asked: { label: 'Waiting for Claude', className: 'text-amber-700' },
  ready: { label: 'Suggested', className: 'text-emerald-700' },
  outdated: { label: 'New notes since', className: 'text-blue-700' },
};

function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
      className="rounded-md border border-gray-300 bg-white px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-50"
    >
      {copied ? '✓ Copied' : 'Copy'}
    </button>
  );
}

/** Next steps: the "Ask for next steps" button, where the request stands, and Claude's suggestions. */
export function NextStepsPanel({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const user = useMarketingUser();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const status: string = lead.nextStepsStatus || 'none';
  const request = lead.signals?.nextSteps?.request;
  const s = lead.signals?.nextSteps?.suggestions;

  const ask = async () => {
    if (asking) return;
    setAsking(true);
    setError('');
    try {
      await leadsAPI.askNextSteps(lead.id);
      onChange?.();
    } catch (e: any) {
      setError(e?.message || 'Could not send the request');
    } finally {
      setAsking(false);
    }
  };

  return (
    <section className={`rounded-lg border bg-white p-5 ${s ? 'border-gray-200 border-l-4 border-l-emerald-500' : 'border-gray-200'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Next steps</h2>
        {user ? (
          <button
            type="button"
            onClick={ask}
            disabled={asking || status === 'asked'}
            className="rounded-md bg-[#2f0a4d] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#45136e] disabled:opacity-50"
          >
            {asking ? 'Sending…' : status === 'asked' ? 'Asked' : s ? 'Ask again' : 'Ask for next steps'}
          </button>
        ) : (
          <span className="flex items-center gap-2 text-xs text-gray-500">
            Sign in to ask <GoogleSignIn size="small" />
          </span>
        )}
      </div>

      {status === 'asked' && (
        <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
          Asked by {request?.by} on {formatTime(request?.at)}. Claude reads the conversation and adds the suggestions here when the
          marketing team runs it in chat (there is no automatic AI budget), so they won&rsquo;t appear straight away.
        </p>
      )}
      {status === 'outdated' && (
        <p className="mt-2 text-xs text-blue-700">Notes were added after these suggestions. Ask again to have them updated.</p>
      )}

      {!s ? (
        status !== 'asked' && (
          <p className="mt-2 text-sm text-gray-500">
            No suggestions yet. Write the conversation in the notes below, then ask: Claude suggests what to do next, a follow-up message
            and questions for the next conversation.
          </p>
        )
      ) : (
        <div className="mt-3 space-y-4">
          <p className="text-[15px] leading-relaxed text-gray-900">{s.summary}</p>
          <ol className="space-y-2">
            {s.steps.map((step: any, i: number) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2f0a4d]/10 text-[11px] font-semibold text-[#2f0a4d]">{i + 1}</span>
                <div className="min-w-0">
                  <span className="font-medium text-gray-900">{step.title}</span>
                  {step.when && <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600">{step.when}</span>}
                  {step.detail && <p className="mt-0.5 text-gray-600">{step.detail}</p>}
                </div>
              </li>
            ))}
          </ol>
          {s.message && (
            <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase text-gray-500">Follow-up {s.message.channel === 'Call' ? 'talking points' : `message · ${s.message.channel}`}</span>
                <CopyText text={`${s.message.subject ? `Subject: ${s.message.subject}\n\n` : ''}${s.message.body}`} />
              </div>
              {s.message.subject && <p className="mt-1 text-sm font-medium text-gray-900">Subject: {s.message.subject}</p>}
              <p className="mt-1 whitespace-pre-line text-sm text-gray-800">{s.message.body}</p>
            </div>
          )}
          {s.questions?.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">Ask in the next conversation</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-gray-700">
                {s.questions.map((question: string, i: number) => (
                  <li key={i}>{question}</li>
                ))}
              </ul>
            </div>
          )}
          {s.watchOuts?.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">Watch out for</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-amber-800">
                {s.watchOuts.map((item: string, i: number) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[11px] text-gray-400">Suggested {formatTime(s.at)} by Claude from the conversation notes · check before sending</p>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </section>
  );
}

/** The lead page for a sales lead: who was met, next steps, and the conversation. */
export function SalesLeadView({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const router = useRouter();
  const user = useMarketingUser();
  const { data: session } = useSWR(user ? '/api/auth/verify' : null, () => authAPI.verify());
  const sales = lead.signals?.sales || {};
  const person = sales.person || {};
  const canDelete = !!user && (String(sales.addedByEmail || '').toLowerCase() === String(user.email || '').toLowerCase() || !!session?.admin);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const remove = async () => {
    if (deleting || !window.confirm(`Delete the lead ${lead.companyName}? Its notes and suggestions are deleted too.`)) return;
    setDeleting(true);
    setError('');
    try {
      await leadsAPI.deleteSalesLead(lead.id);
      router.push('/dashboard/sales');
    } catch (e: any) {
      setError(e?.message || 'Could not delete the lead');
      setDeleting(false);
    }
  };

  const contact: [string, React.ReactNode][] = [
    ...(person.email ? ([['Email', <a key="e" href={`mailto:${person.email}`} className="text-blue-600 hover:underline">{person.email}</a>]] as [string, React.ReactNode][]) : []),
    ...(person.phone ? ([['Phone', <a key="p" href={`tel:${person.phone}`} className="text-blue-600 hover:underline">{person.phone}</a>]] as [string, React.ReactNode][]) : []),
    ...(person.linkedinUrl ? ([['LinkedIn', <a key="l" href={person.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Profile</a>]] as [string, React.ReactNode][]) : []),
    ...(lead.website ? ([['Website', <a key="w" href={lead.website} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{lead.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>]] as [string, React.ReactNode][]) : []),
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-6">
        <Link href="/dashboard/sales" className="text-sm font-medium text-gray-600 hover:text-gray-900">
          ← Back to Sales leads
        </Link>

        <section className="mt-4 rounded-lg border border-gray-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold text-gray-900">{lead.companyName}</h1>
                <span className="rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 text-[11px] font-medium text-purple-800">Sales team</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${serviceBadge(lead)}`}>{lead.lob ? serviceLabel(lead) : 'Service not chosen'}</span>
              </div>
              <p className="mt-1 text-sm text-gray-700">
                {person.name || 'Person not named'}
                {person.title ? `, ${person.title}` : ''}
                {lead.hq ? ` · ${lead.hq}` : ''}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {sales.metAt && sales.metAt !== 'Other' ? sales.metAt : 'Met'}
                {sales.metWhere ? ` at ${sales.metWhere}` : ''} on {formatDate(sales.metOn)} by {sales.addedBy}
              </p>
            </div>
            {canDelete && (
              <button type="button" onClick={remove} disabled={deleting} className="text-xs text-gray-500 hover:text-red-600 disabled:opacity-50">
                {deleting ? 'Deleting…' : 'Delete lead'}
              </button>
            )}
          </div>
          {contact.length > 0 && (
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {contact.map(([label, value]) => (
                <div key={label} className="flex gap-1.5">
                  <dt className="text-gray-500">{label}:</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="mt-3 border-t border-gray-100 pt-3">
            <FollowUpControls lead={lead} onChange={onChange} />
          </div>
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        </section>

        <div className="mt-4">
          <NextStepsPanel lead={lead} onChange={onChange} />
        </div>

        <section className="mt-4 rounded-lg border border-gray-200 bg-white p-5">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">The conversation</h2>
          <p className="mb-3 text-xs text-gray-500">Add a note after each call or meeting; next steps are suggested from these notes.</p>
          <LeadNotes lead={lead} onChange={onChange} />
        </section>
      </main>
    </div>
  );
}
