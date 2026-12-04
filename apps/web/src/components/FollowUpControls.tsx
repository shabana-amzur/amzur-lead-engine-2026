'use client';

// Follow-up on a verified lead: "Email sent" and "Call scheduled" checkboxes,
// who the call is with, and the lead status (Cold / Negative / Positive /
// Closure). Shown only once a lead is ticked "Verified"; the API refuses these
// on other leads. Needs Google sign-in, like Verified, so the activity log
// records who changed what. Saved on signals.workflow (api lib/followUp.js).
// Clicking any control never opens the lead.
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';

export const CALL_PEOPLE = ['Waqas Shabir', 'Bala Nemani', 'Sunil Kodi', 'Shankar Rao Piriya'];
export const LEAD_STATUSES = [
  { value: 'cold', label: 'Cold', className: 'border-sky-300 bg-sky-50 text-sky-800' },
  { value: 'negative', label: 'Negative', className: 'border-red-300 bg-red-50 text-red-800' },
  { value: 'positive', label: 'Positive', className: 'border-green-300 bg-green-50 text-green-800' },
  { value: 'closure', label: 'Closure', className: 'border-violet-300 bg-violet-50 text-violet-800' },
];
const OTHER = '__other__';

type FollowUp = { emailSent: boolean; callScheduled: boolean; callWith: string | null; leadStatus: string | null };
type Props = { lead: any; onChange?: () => void; compact?: boolean };

const fromLead = (lead: any): FollowUp => {
  const w = lead.signals?.workflow || {};
  return { emailSent: !!w.emailSent, callScheduled: !!w.callScheduled, callWith: w.callWith || null, leadStatus: w.leadStatus || null };
};

function Box({ checked, label, disabled, title, onClick }: { checked: boolean; label: string; disabled: boolean; title: string; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} title={title} onClick={onClick} disabled={disabled} className="inline-flex items-center gap-1.5 text-xs text-gray-700 disabled:cursor-not-allowed disabled:opacity-60">
      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border-2 ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white'}`}>
        {checked && (
          <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M20 6 9 17l-5-5" />
          </svg>
        )}
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

export default function FollowUpControls({ lead, onChange, compact = false }: Props) {
  const user = useMarketingUser();
  const saved = fromLead(lead);
  const savedKey = JSON.stringify(saved);
  const [state, setState] = useState<FollowUp>(saved);
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherName, setOtherName] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setState(saved), [savedKey]);

  if (!lead.signals?.workflow?.verified) return null;

  const disabled = saving || !user;
  const hint = user ? '' : 'Sign in with Google to update follow-up';

  const save = async (changes: Partial<FollowUp>, next: FollowUp) => {
    const before = state;
    setState(next); // shows at once; undone if saving fails
    setSaving(true);
    setMessage('');
    try {
      await leadsAPI.updateWorkflow(lead.id, changes);
      onChange?.();
    } catch (error: any) {
      setState(before);
      if (/sign in/i.test(error?.message || '')) signOut();
      setMessage(error?.message || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const toggleEmail = () => save({ emailSent: !state.emailSent }, { ...state, emailSent: !state.emailSent });
  const toggleCall = () =>
    state.callScheduled
      ? save({ callScheduled: false }, { ...state, callScheduled: false, callWith: null })
      : save({ callScheduled: true }, { ...state, callScheduled: true });
  const setCallWith = (name: string) => save({ callWith: name }, { ...state, callWith: name || null, callScheduled: name ? true : state.callScheduled });
  const saveOther = () => {
    const name = otherName.trim();
    setOtherOpen(false);
    if (name && name !== state.callWith) setCallWith(name);
  };

  const isOtherName = !!state.callWith && !CALL_PEOPLE.includes(state.callWith);
  const selectValue = otherOpen ? OTHER : isOtherName ? OTHER : state.callWith || '';
  const status = LEAD_STATUSES.find((s) => s.value === state.leadStatus);
  const selectClass = 'rounded border border-gray-300 bg-white px-1.5 py-0.5 text-xs text-gray-700 disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <div className={`flex ${compact ? 'flex-col gap-1.5' : 'flex-wrap items-center gap-x-4 gap-y-2'}`} onClick={(event) => event.stopPropagation()}>
      <Box checked={state.emailSent} label="Email sent" disabled={disabled} title={hint || (state.emailSent ? 'Untick if no email was sent' : 'Tick once an email is sent')} onClick={toggleEmail} />

      <div className="flex flex-wrap items-center gap-1.5">
        <Box checked={state.callScheduled} label="Call scheduled" disabled={disabled} title={hint || (state.callScheduled ? 'Untick to clear the call' : 'Tick once a call is scheduled')} onClick={toggleCall} />
        <select
          aria-label="Call with"
          title={hint || 'Who the call is with'}
          value={selectValue}
          disabled={disabled}
          onChange={(event) => {
            const value = event.target.value;
            if (value === OTHER) {
              setOtherName(isOtherName ? state.callWith || '' : '');
              setOtherOpen(true);
            } else {
              setOtherOpen(false);
              setCallWith(value);
            }
          }}
          className={selectClass}
        >
          <option value="">Select person</option>
          {CALL_PEOPLE.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={OTHER}>{isOtherName && !otherOpen ? `Other: ${state.callWith}` : 'Other'}</option>
        </select>
        {otherOpen && (
          <input
            autoFocus
            value={otherName}
            placeholder="Name"
            onChange={(event) => setOtherName(event.target.value)}
            onBlur={saveOther}
            onKeyDown={(event) => {
              if (event.key === 'Enter') saveOther();
              if (event.key === 'Escape') setOtherOpen(false);
            }}
            className="w-28 rounded border border-gray-300 px-1.5 py-0.5 text-xs"
          />
        )}
      </div>

      <label className="flex items-center gap-1.5 text-xs text-gray-700">
        {!compact && <span>Lead status</span>}
        <select
          aria-label="Lead status"
          title={hint || 'Lead status'}
          value={state.leadStatus || ''}
          disabled={disabled}
          onChange={(event) => save({ leadStatus: event.target.value || null }, { ...state, leadStatus: event.target.value || null })}
          className={`${selectClass} ${status ? `font-medium ${status.className}` : ''}`}
        >
          <option value="">{compact ? 'Lead status' : 'Not set'}</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>

      {message && <span className="text-xs text-red-700">{message}</span>}
    </div>
  );
}
