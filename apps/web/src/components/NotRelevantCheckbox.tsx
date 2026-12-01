'use client';

// "Not relevant" checkbox: ticking moves the lead to the "Not relevant" group
// (sidebar); unticking moves it back. Recoverable (status 'not_relevant', not a
// permanent delete) and recorded in the lead's activity log, with who did it
// when signed in. Clicking it never opens the lead.
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';

type Props = {
  lead: any;
  onChange?: (lead: any, notRelevant: boolean) => void;
  showLabel?: boolean;
};

export const DEFAULT_NOT_RELEVANT_REASON = 'Marked not relevant on the dashboard';

export default function NotRelevantCheckbox({ lead, onChange, showLabel = false }: Props) {
  const saved = lead.signals?.workflow?.status === 'not_relevant';
  const [checked, setChecked] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setChecked(saved), [saved]);

  const reason = lead.signals?.workflow?.notRelevantReason;
  const title = error || (checked ? `Not relevant${reason ? `: ${reason}` : ''}. Untick to move it back.` : 'Mark as not relevant (moves it to the Not relevant group)');

  const toggle = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (saving) return;
    const next = !checked;
    setChecked(next);
    setSaving(true);
    setError('');
    try {
      await leadsAPI.updateWorkflow(lead.id, next ? { status: 'not_relevant', notRelevantReason: DEFAULT_NOT_RELEVANT_REASON } : { status: 'new' });
      onChange?.(lead, next);
    } catch (e: any) {
      setChecked(!next);
      setError(e?.message || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const box = (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
        checked ? 'border-red-600 bg-red-600 text-white' : error ? 'border-red-500 bg-white' : 'border-gray-300 bg-white hover:border-red-400'
      }`}
    >
      {checked && (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      )}
    </span>
  );

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={title}
      title={title}
      onClick={toggle}
      disabled={saving}
      className={`inline-flex items-center gap-2 disabled:cursor-wait ${
        showLabel
          ? `rounded-md border px-3 py-1.5 text-sm ${checked ? 'border-red-300 bg-red-50 text-red-800' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`
          : ''
      }`}
    >
      {box}
      {showLabel && <span>Not relevant</span>}
    </button>
  );
}
