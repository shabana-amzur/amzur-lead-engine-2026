'use client';

// Lead status on a verified lead (Cold / Negative / Positive / Closure).
// The "Follow-up stage" controls (Primary email sent, Call scheduled with) were
// removed (user, 2026-12-15); values saved earlier stay on the lead untouched.
// Shown only once a lead is ticked "Verified"; the API refuses it on other
// leads. Needs Google sign-in, like Verified, so the activity log records who
// changed it. Saved on signals.workflow (api lib/followUp.js).
// Clicking the control never opens the lead.
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';

export const LEAD_STATUSES = [
  { value: 'cold', label: 'Cold', className: 'border-sky-300 bg-sky-50 text-sky-800' },
  { value: 'negative', label: 'Negative', className: 'border-red-300 bg-red-50 text-red-800' },
  { value: 'positive', label: 'Positive', className: 'border-green-300 bg-green-50 text-green-800' },
  { value: 'closure', label: 'Closure', className: 'border-violet-300 bg-violet-50 text-violet-800' },
];

type FollowUp = { leadStatus: string | null };
type Props = { lead: any; onChange?: () => void; compact?: boolean };

const fromLead = (lead: any): FollowUp => {
  const w = lead.signals?.workflow || {};
  return { leadStatus: w.leadStatus || null };
};

export default function FollowUpControls({ lead, onChange, compact = false }: Props) {
  const user = useMarketingUser();
  const saved = fromLead(lead);
  const savedKey = JSON.stringify(saved);
  const [state, setState] = useState<FollowUp>(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setState(saved), [savedKey]);

  if (!lead.signals?.workflow?.verified) return null;

  const disabled = saving || !user;
  const hint = user ? '' : 'Sign in with Google to change the lead status';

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

  const status = LEAD_STATUSES.find((s) => s.value === state.leadStatus);
  const selectClass = 'rounded border border-gray-300 bg-white px-1.5 py-0.5 text-xs text-gray-700 disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <div className={`flex ${compact ? 'flex-col gap-1.5' : 'flex-wrap items-center gap-x-4 gap-y-2'}`} onClick={(event) => event.stopPropagation()}>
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
          <option value="">Not set</option>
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
