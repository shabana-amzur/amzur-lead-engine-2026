'use client';

// Sales leads: people the sales team met and pitched Amzur's services to
// (user, 2026-12-15). "Add lead" saves who they met, where, what was pitched
// and the conversation (api lib/salesLeads.js); the lead page keeps the
// conversation as team notes. "Get next steps with Claude" shows a prompt to
// paste into your own Claude chat and saves the answer pasted back; "ask the
// marketing team" records a request answered in chat (api
// scripts/next-steps-in-chat.js). There is no AI API budget.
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
type Person = { name: string; title: string; email: string; phone: string; linkedinUrl: string };
const NO_PERSON: Person = { name: '', title: '', email: '', phone: '', linkedinUrl: '' };
const EMPTY = {
  company: '',
  website: '',
  location: '',
  metAt: 'Meeting',
  metWhere: '',
  metOn: '',
  lob: '',
  leadStatus: '',
  notes: '',
};

const input = 'mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';

/** One person's fields: name, title, email, phone, LinkedIn. onRemove shows a Remove link. */
function PersonFields({ person, onChange, onRemove, label }: { person: Person; onChange: (person: Person) => void; onRemove?: () => void; label: string }) {
  const set = (key: keyof Person, value: string) => onChange({ ...person, [key]: value });
  return (
    <div className="rounded-md border border-gray-200 bg-white p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-700">{label}</span>
        {onRemove && (
          <button type="button" onClick={onRemove} className="text-xs text-gray-500 hover:text-red-600">
            Remove
          </button>
        )}
      </div>
      <div className="mt-1 grid gap-3 md:grid-cols-5">
        <label className="text-xs text-gray-600">
          Name
          <input value={person.name} onChange={(e) => set('name', e.target.value)} className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Title
          <input value={person.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. CFO" className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Email
          <input type="email" value={person.email} onChange={(e) => set('email', e.target.value)} className={input} />
        </label>
        <label className="text-xs text-gray-600">
          Phone
          <input value={person.phone} onChange={(e) => set('phone', e.target.value)} className={input} />
        </label>
        <label className="text-xs text-gray-600">
          LinkedIn profile
          <input value={person.linkedinUrl} onChange={(e) => set('linkedinUrl', e.target.value)} placeholder="linkedin.com/in/…" className={input} />
        </label>
      </div>
    </div>
  );
}

/** The "Add lead" form. onSaved gets the new lead. */
export function AddSalesLeadForm({ onSaved, onCancel }: { onSaved: (lead: any) => void; onCancel: () => void }) {
  const [values, setValues] = useState({ ...EMPTY, metOn: today() });
  // Everyone they met at the company: no limit (user, 2026-12-15).
  const [people, setPeople] = useState<Person[]>([{ ...NO_PERSON }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof typeof EMPTY, value: string) => setValues((current) => ({ ...current, [key]: value }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { lead } = await leadsAPI.addSalesLead({ ...values, people });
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
      <div className="mt-4">
        <p className="text-xs font-medium text-gray-700">People met</p>
        <div className="mt-1 space-y-2">
          {people.map((person, i) => (
            <PersonFields
              key={i}
              label={`Person ${i + 1}`}
              person={person}
              onChange={(next) => setPeople((current) => current.map((p, j) => (j === i ? next : p)))}
              onRemove={people.length > 1 ? () => setPeople((current) => current.filter((_, j) => j !== i)) : undefined}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPeople((current) => [...current, { ...NO_PERSON }])}
          className="mt-2 rounded-md border border-dashed border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:border-gray-400 hover:bg-gray-50"
        >
          + Add another person
        </button>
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

/**
 * "Get next steps with Claude": copy the prompt into your own Claude chat,
 * then paste Claude's answer back here (no AI API cost; user, 2026-12-15).
 */
function ClaudeNextSteps({ lead, onClose, onSaved }: { lead: any; onClose: () => void; onSaved?: () => void }) {
  const { data, error: loadError } = useSWR(`next-steps-prompt-${lead.id}`, () => leadsAPI.getNextStepsPrompt(lead.id), { revalidateOnFocus: false });
  const prompt: string = data?.prompt || '';
  const [copied, setCopied] = useState(false);
  const [answer, setAnswer] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const copy = () =>
    navigator.clipboard?.writeText(prompt).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await leadsAPI.saveNextStepsAnswer(lead.id, answer);
      onSaved?.();
      onClose();
    } catch (e: any) {
      setError(e?.message || 'Could not save the answer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onClose}>
      <div className="mt-10 w-full max-w-2xl rounded-lg bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-gray-900">Get next steps with Claude</h3>
            <p className="mt-0.5 text-xs text-gray-500">Uses your own Claude chat, so there is no API cost.</p>
          </div>
          <button type="button" onClick={onClose} className="text-xl leading-none text-gray-400 hover:text-gray-600" aria-label="Close">
            ×
          </button>
        </div>

        <ol className="mt-4 space-y-4 text-sm">
          <li>
            <p className="font-medium text-gray-900">1. Copy the prompt</p>
            <p className="text-xs text-gray-500">It holds the company, the people met and every conversation note.</p>
            {loadError ? (
              <p className="mt-1 text-xs text-red-600">{loadError.message || 'Could not load the prompt'}</p>
            ) : (
              <>
                <textarea readOnly value={prompt || 'Loading…'} className="mt-2 h-28 w-full rounded-md border border-gray-200 bg-gray-50 p-2 font-mono text-[11px] text-gray-600" />
                <button
                  type="button"
                  onClick={copy}
                  disabled={!prompt}
                  className="mt-1 rounded-md bg-[#2f0a4d] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#45136e] disabled:opacity-50"
                >
                  {copied ? '✓ Copied' : 'Copy prompt'}
                </button>
              </>
            )}
          </li>
          <li>
            <p className="font-medium text-gray-900">2. Paste it into Claude</p>
            <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" className="mt-1 inline-block rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">
              Open Claude ↗
            </a>
          </li>
          <li>
            <p className="font-medium text-gray-900">3. Paste Claude&rsquo;s whole answer here</p>
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder='{ "summary": "...", "steps": [...], ... }'
              className="mt-2 h-36 w-full rounded-md border border-gray-300 p-2 font-mono text-xs focus:border-[#2f0a4d] focus:outline-none"
            />
            {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-md border border-gray-300 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50">
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving || !answer.trim()}
                className="rounded-md bg-[#2f0a4d] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#45136e] disabled:opacity-50"
              >
                {saving ? 'Checking…' : 'Check and save'}
              </button>
            </div>
          </li>
        </ol>
      </div>
    </div>
  );
}

/** Next steps: the "Ask for next steps" button, where the request stands, and Claude's suggestions. */
export function NextStepsPanel({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const user = useMarketingUser();
  const [asking, setAsking] = useState(false);
  const [withClaude, setWithClaude] = useState(false);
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
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={ask}
              disabled={asking || status === 'asked'}
              className="text-xs text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline disabled:no-underline disabled:opacity-60"
              title="The marketing team runs it in their Claude chat later"
            >
              {asking ? 'Sending…' : status === 'asked' ? 'Asked the marketing team' : 'or ask the marketing team'}
            </button>
            <button
              type="button"
              onClick={() => setWithClaude(true)}
              className="rounded-md bg-[#2f0a4d] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#45136e]"
            >
              {s ? 'Update with Claude' : 'Get next steps with Claude'}
            </button>
          </div>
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
        <p className="mt-2 text-xs text-blue-700">Notes were added after these suggestions. Use &ldquo;Update with Claude&rdquo; to have them updated.</p>
      )}

      {!s ? (
        status !== 'asked' && (
          <p className="mt-2 text-sm text-gray-500">
            No suggestions yet. Write the conversation in the notes below, then click &ldquo;Get next steps with Claude&rdquo;: Claude
            suggests what to do next, a follow-up message and questions for the next conversation.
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
          <p className="text-[11px] text-gray-400">Suggested {formatTime(s.at)} by Claude from the conversation notes{s.by && s.by.includes('via Claude chat') ? ` (added by ${s.by.replace(' (via Claude chat)', '')})` : ''} · check before sending</p>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {withClaude && <ClaudeNextSteps lead={lead} onClose={() => setWithClaude(false)} onSaved={onChange} />}
    </section>
  );
}

/** The people met at a sales lead's company, from leads saved with one person or many. */
export function peopleOf(lead: any): any[] {
  const sales = lead?.signals?.sales || {};
  if (Array.isArray(sales.people)) return sales.people;
  return sales.person && Object.values(sales.person).some(Boolean) ? [sales.person] : [];
}

/** Everyone met, with their contact details; "+ Add person" after a later meeting. */
function PeopleMet({ lead, people, onChange }: { lead: any; people: any[]; onChange?: () => void }) {
  const user = useMarketingUser();
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState<Person>({ ...NO_PERSON });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const change = async (body: any) => {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      await leadsAPI.changeSalesPeople(lead.id, body);
      onChange?.();
      return true;
    } catch (e: any) {
      setError(e?.message || 'Could not save the change');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 border-t border-gray-100 pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase text-gray-500">
          People met{people.length ? <span className="ml-1.5 font-normal text-gray-400">{people.length}</span> : null}
        </span>
        {user && !adding && (
          <button type="button" onClick={() => setAdding(true)} className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
            + Add person
          </button>
        )}
      </div>
      {people.length === 0 && !adding && <p className="mt-1 text-sm text-gray-500">No one named yet.</p>}
      {people.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-100 rounded-md border border-gray-100">
          {people.map((p, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-3 py-2 text-sm">
              <div className="min-w-0">
                <span className="font-medium text-gray-900">{p.name || 'Name not given'}</span>
                {p.title && <span className="text-gray-600">, {p.title}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {p.email && (
                  <a href={`mailto:${p.email}`} className="text-blue-600 hover:underline">
                    {p.email}
                  </a>
                )}
                {p.phone && (
                  <a href={`tel:${p.phone}`} className="text-blue-600 hover:underline">
                    {p.phone}
                  </a>
                )}
                {p.linkedinUrl && (
                  <a href={p.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                    LinkedIn
                  </a>
                )}
                {user && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => window.confirm(`Remove ${p.name || 'this person'} from the people met?`) && change({ remove: i })}
                    className="text-xs text-gray-400 hover:text-red-600 disabled:opacity-50"
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <div className="mt-2">
          <PersonFields label="New person" person={person} onChange={setPerson} />
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (await change({ add: person })) {
                  setPerson({ ...NO_PERSON });
                  setAdding(false);
                }
              }}
              className="rounded-md bg-[#2f0a4d] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#45136e] disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save person'}
            </button>
            <button type="button" onClick={() => setAdding(false)} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50">
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** The lead page for a sales lead: who was met, next steps, and the conversation. */
export function SalesLeadView({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const router = useRouter();
  const user = useMarketingUser();
  const { data: session } = useSWR(user ? '/api/auth/verify' : null, () => authAPI.verify());
  const sales = lead.signals?.sales || {};
  const people: any[] = peopleOf(lead);
  const first = people[0] || {};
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
                {first.name || (people.length ? first.email || 'Person not named' : 'No one named yet')}
                {first.title ? `, ${first.title}` : ''}
                {people.length > 1 ? ` and ${people.length - 1} more` : ''}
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
          <PeopleMet lead={lead} people={people} onChange={onChange} />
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
