'use client';

// "Verified by marketing": the team ticks a lead once they have checked it by
// hand; it turns green. Needs Google sign-in (Amzur accounts) so the lead
// records who verified it; saved on the lead (workflow.verified / verifiedBy)
// and in its activity log. Clicking it never opens the lead.
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';
import GoogleSignIn from '@/components/GoogleSignIn';

// hideSignIn: the page shows the Google sign-in button elsewhere (lead page action bar).
type Props = { lead: any; onChange?: () => void; showLabel?: boolean; hideSignIn?: boolean };

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export default function VerifiedCheckbox({ lead, onChange, showLabel = false, hideSignIn = false }: Props) {
  const user = useMarketingUser();
  const workflow = lead.signals?.workflow || {};
  const saved = !!workflow.verified;
  const [verified, setVerified] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => setVerified(saved), [saved]);

  const byLine = verified && workflow.verifiedBy ? `Verified by ${workflow.verifiedBy}${workflow.verifiedAt ? ` on ${formatDate(workflow.verifiedAt)}` : ''}` : verified ? 'Verified by marketing' : '';
  const title = message || (verified ? `${byLine}.${user ? ' Click to undo.' : ''}` : user ? 'Mark as verified by marketing' : 'Sign in with Google to verify leads');

  const toggle = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (saving) return;
    if (!user) {
      setMessage('Sign in with Google to verify leads');
      return;
    }
    const next = !verified;
    setVerified(next); // shows at once; undone if saving fails
    setSaving(true);
    setMessage('');
    try {
      await leadsAPI.updateWorkflow(lead.id, { verified: next });
      onChange?.();
    } catch (error: any) {
      setVerified(!next);
      // Session expired or invalid: sign in again.
      if (/sign in/i.test(error?.message || '')) signOut();
      setMessage(error?.message || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const box = (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
        verified
          ? 'border-green-600 bg-green-600 text-white'
          : message
            ? 'border-red-500 bg-white'
            : user
              ? 'border-gray-300 bg-white hover:border-green-500'
              : 'border-gray-200 bg-gray-50'
      }`}
    >
      {verified && (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
    </span>
  );

  if (!showLabel) {
    return (
      <button type="button" role="checkbox" aria-checked={verified} aria-label={title} title={title} onClick={toggle} disabled={saving} className="inline-flex disabled:cursor-wait">
        {box}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-3" onClick={(event) => event.stopPropagation()}>
      <button
        type="button"
        role="checkbox"
        aria-checked={verified}
        title={title}
        onClick={toggle}
        disabled={saving}
        className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm disabled:cursor-wait ${
          verified ? 'border-green-600 bg-green-50 text-green-800' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
        }`}
      >
        {box}
        {verified ? (
          <span className="max-w-[14rem] truncate">{byLine}</span>
        ) : (
          <span>
            Verified<span className="hidden sm:inline"> by marketing</span>
          </span>
        )}
      </button>
      {!user && !hideSignIn && <GoogleSignIn size="small" />}
      {message && <span className="text-xs text-red-700">{message}</span>}
    </div>
  );
}
