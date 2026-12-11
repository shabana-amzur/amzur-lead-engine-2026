'use client';

// Why a lead is not relevant (user, 2026-12-11: "add reason block for not
// relevant companies, reason box is same as notes box in verified leads").
// One reason per lead (workflow.notRelevantReason, which the Searches page
// counts): writing a new one replaces it, and each change is kept in the
// lead's activity log (PATCH /api/leads/:id/workflow with { notRelevantReason }).
// Needs Google sign-in, like marking the lead not relevant.
import { useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';
import { DEFAULT_NOT_RELEVANT_REASON } from '@/components/NotRelevantCheckbox';

const MAX = 2000;

const when = (at: string, small: boolean) =>
  small
    ? new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** The saved reason, or null when none was given (the checkbox's default text). */
export function notRelevantReason(lead: any): { text: string; by: string | null; at: string | null } | null {
  const w = lead?.signals?.workflow || {};
  const text = String(w.notRelevantReason || '').trim();
  if (w.status !== 'not_relevant' || !text || text === DEFAULT_NOT_RELEVANT_REASON) return null;
  return { text, by: w.notRelevantReasonBy || w.notRelevantBy || null, at: w.notRelevantReasonAt || w.notRelevantAt || null };
}

/**
 * The Reason box. Lead page: a full-width box like Notes. small: the dashboard's
 * Not relevant list (like the Notes column of the Verified list). Clicking in
 * it never opens the lead.
 */
export default function NotRelevantReason({ lead, onChange, small = false, className = '' }: { lead: any; onChange?: () => void; small?: boolean; className?: string }) {
  const user = useMarketingUser();
  const saved = notRelevantReason(lead);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    const value = text.trim();
    if (!value || saving) return;
    if (!user) return setError('Sign in with Google to write the reason');
    setSaving(true);
    setError('');
    try {
      await leadsAPI.updateWorkflow(lead.id, { notRelevantReason: value });
      setText('');
      onChange?.();
    } catch (err: any) {
      if (/sign in/i.test(err?.message || '')) signOut();
      setError(err?.message || 'Could not save the reason');
    } finally {
      setSaving(false);
    }
  };

  const box = (
    <textarea
      value={text}
      onChange={(e) => setText(e.target.value.slice(0, MAX))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
      }}
      rows={2}
      placeholder={saved ? 'Change the reason…' : small ? 'Why is it not relevant?' : 'Why is it not relevant? Competitor, full-time role, too large, not our service…'}
      className={`${small ? 'w-full px-2 py-1 text-xs' : 'min-w-0 flex-1 px-2.5 py-1.5 text-sm'} rounded-md border border-gray-300 bg-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500`}
    />
  );
  const button = (
    <button
      type="button"
      onClick={save}
      disabled={!text.trim() || saving}
      className={`${small ? 'rounded px-2 py-0.5 text-xs' : 'rounded-md px-3 py-1.5 text-sm'} bg-blue-600 font-medium text-white hover:bg-blue-700 disabled:opacity-40`}
    >
      {saving ? 'Saving…' : small ? 'Save' : saved ? 'Update reason' : 'Save reason'}
    </button>
  );
  const current = saved ? (
    <div>
      <div className={`${small ? 'line-clamp-3 text-[11px]' : 'text-sm'} whitespace-pre-wrap break-words text-gray-800`} title={small ? saved.text : undefined}>
        {saved.text}
      </div>
      {(saved.by || saved.at) && (
        <div className="mt-0.5 text-[11px] text-gray-500">
          {[saved.by, saved.at ? when(saved.at, small) : null].filter(Boolean).join(' · ')}
        </div>
      )}
    </div>
  ) : null;

  if (small) {
    return (
      <div className={className || 'w-full'} onClick={(event) => event.stopPropagation()}>
        {box}
        <div className="mt-1">{button}</div>
        {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
        {current && <div className="mt-1.5 border-t border-gray-100 pt-1.5">{current}</div>}
      </div>
    );
  }

  return (
    <div className={className} onClick={(event) => event.stopPropagation()}>
      <span className="text-xs font-medium uppercase text-gray-500">Reason not relevant</span>
      <div className="mt-2 flex items-start gap-2">
        {box}
        {button}
      </div>
      {text.length > MAX - 200 && <p className="mt-1 text-[11px] text-gray-400">{MAX - text.length} characters left</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {current ? (
        <div className="mt-3 rounded-md border border-gray-100 bg-gray-50 px-3 py-2">{current}</div>
      ) : (
        <p className="mt-2 text-xs text-gray-400">No reason yet. Anyone on the team can add one.</p>
      )}
    </div>
  );
}
