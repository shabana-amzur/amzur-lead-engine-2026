'use client';

// "Not relevant" checkbox: ticking moves the lead to the "Not relevant" group
// (sidebar); unticking moves it back. Like "Verified by marketing", it needs
// Google sign-in so the lead records who marked it (workflow.notRelevantBy /
// notRelevantAt) and the activity log says so. Recoverable, not a delete.
// Clicking it never opens the lead. (On the lead page, the Verified checkbox
// beside it shows the Google sign-in button.)
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';

type Props = {
  lead: any;
  onChange?: (lead: any, notRelevant: boolean) => void;
  showLabel?: boolean;
};

export const DEFAULT_NOT_RELEVANT_REASON = 'Marked not relevant on the dashboard';

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** "Not relevant · by Shabana on 2 Dec 2026", or '' when unknown. */
export function notRelevantByLine(lead: any) {
  const w = lead?.signals?.workflow || {};
  if (w.status !== 'not_relevant') return '';
  return `${w.notRelevantBy ? ` by ${w.notRelevantBy}` : ''}${w.notRelevantAt ? ` on ${formatDate(w.notRelevantAt)}` : ''}`.trim();
}

export default function NotRelevantCheckbox({ lead, onChange, showLabel = false }: Props) {
  const user = useMarketingUser();
  const saved = lead.signals?.workflow?.status === 'not_relevant';
  const [checked, setChecked] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => setChecked(saved), [saved]);

  const byLine = notRelevantByLine(lead);
  const title =
    message ||
    (checked
      ? `Not relevant${byLine ? ` (${byLine})` : ''}.${user ? ' Untick to move it back.' : ''}`
      : user
        ? 'Mark as not relevant (moves it to the Not relevant group)'
        : 'Sign in with Google to mark leads not relevant');

  const toggle = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (saving) return;
    if (!user) {
      setMessage('Sign in with Google to mark leads not relevant');
      return;
    }
    const next = !checked;
    setChecked(next);
    setSaving(true);
    setMessage('');
    try {
      await leadsAPI.updateWorkflow(lead.id, next ? { status: 'not_relevant', notRelevantReason: DEFAULT_NOT_RELEVANT_REASON } : { status: 'new' });
      onChange?.(lead, next);
    } catch (e: any) {
      setChecked(!next);
      // Session expired: sign in again.
      if (/sign in/i.test(e?.message || '')) signOut();
      setMessage(e?.message || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const box = (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
        checked
          ? 'border-red-600 bg-red-600 text-white'
          : message
            ? 'border-red-500 bg-white'
            : user
              ? 'border-gray-300 bg-white hover:border-red-400'
              : 'border-gray-200 bg-gray-50'
      }`}
    >
      {checked && (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      )}
    </span>
  );

  if (!showLabel) {
    return (
      <button type="button" role="checkbox" aria-checked={checked} aria-label={title} title={title} onClick={toggle} disabled={saving} className="inline-flex disabled:cursor-wait">
        {box}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-3" onClick={(event) => event.stopPropagation()}>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        title={title}
        onClick={toggle}
        disabled={saving}
        className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm disabled:cursor-wait ${
          checked ? 'border-red-300 bg-red-50 text-red-800' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
        }`}
      >
        {box}
        <span>{checked ? `Not relevant${byLine ? ` · ${byLine}` : ''}` : 'Not relevant'}</span>
      </button>
      {message && <span className="text-xs text-red-700">{message}</span>}
    </div>
  );
}
