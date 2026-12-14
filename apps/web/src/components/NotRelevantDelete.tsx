'use client';

// Select and delete in the Not relevant list (user, 2026-12-14: "so that signed
// in user can select the leads and delete in bulk or one at a time"). Tick
// opportunities, or use the bin on a row; either way the person confirms first.
// Deleting is final, and scans then skip those companies (the API's skip list).
import { useEffect, useRef, useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';

const count = (n: number) => `${n} ${n === 1 ? 'opportunity' : 'opportunities'}`;

/** A tick box for one row, or for all of them. */
export function SelectBox({ checked, some = false, onChange, label }: { checked: boolean; some?: boolean; onChange: () => void; label: string }) {
  const user = useMarketingUser();
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = some && !checked;
  }, [some, checked]);
  return (
    <input
      ref={box}
      type="checkbox"
      checked={checked}
      disabled={!user}
      onChange={onChange}
      onClick={(event) => event.stopPropagation()}
      aria-label={label}
      title={user ? label : 'Sign in with Google to select and delete'}
      className="h-4 w-4 cursor-pointer rounded border-gray-300 accent-purple-800 disabled:cursor-not-allowed disabled:opacity-40"
    />
  );
}

/** The bin on one row. */
export function DeleteOne({ lead, onAsk }: { lead: any; onAsk: (leads: any[]) => void }) {
  const user = useMarketingUser();
  const label = user ? `Delete ${lead.companyName}` : 'Sign in with Google to delete';
  return (
    <button
      type="button"
      disabled={!user}
      onClick={(event) => {
        event.stopPropagation();
        onAsk([lead]);
      }}
      aria-label={label}
      title={label}
      className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
      </svg>
    </button>
  );
}

/** Above the list: how many are ticked, and Delete. */
export function SelectionBar({ selected, total, onAll, onClear, onAsk, message }: { selected: any[]; total: number; onAll: () => void; onClear: () => void; onAsk: (leads: any[]) => void; message: string }) {
  const user = useMarketingUser();
  return (
    <div className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 bg-gray-50 px-4 py-2 text-sm" aria-live="polite">
      {selected.length > 0 ? (
        <>
          <span className="font-medium text-gray-900">{selected.length} selected</span>
          <button type="button" onClick={() => onAsk(selected)} className="rounded-md bg-red-700 px-3 py-1 text-sm font-medium text-white hover:bg-red-800">
            Delete {selected.length === 1 ? '' : `all ${selected.length}`}
          </button>
          {selected.length < total && (
            <button type="button" onClick={onAll} className="font-medium text-blue-700 hover:text-blue-900">
              Select all {total}
            </button>
          )}
          <button type="button" onClick={onClear} className="font-medium text-gray-600 hover:text-gray-900">
            Clear
          </button>
        </>
      ) : message ? (
        <span className="text-gray-800">{message}</span>
      ) : user ? (
        <>
          <span className="text-gray-600">Tick opportunities to delete them together, or use the bin on one.</span>
          <button type="button" onClick={onAll} className="font-medium text-blue-700 hover:text-blue-900">
            Select all {total}
          </button>
        </>
      ) : (
        <span className="text-gray-600">Sign in with Google to select and delete.</span>
      )}
    </div>
  );
}

/** "Delete 3 opportunities?" Nothing is deleted until this is confirmed. */
export function ConfirmDelete({ leads, onClose, onDeleted }: { leads: any[]; onClose: () => void; onDeleted: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => before?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const names = leads.slice(0, 5).map((lead) => lead.companyName);
  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      const { deleted, skipped } = await leadsAPI.deleteNotRelevant(leads.map((lead) => lead.id));
      onDeleted(`Deleted ${count(deleted)}.${skipped ? ` ${count(skipped)} skipped: no longer in Not relevant.` : ''}`);
    } catch (e: any) {
      // Session expired: sign in again.
      if (/sign in/i.test(e?.message || '')) signOut();
      setError(e?.message || 'Could not delete. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4" onClick={() => !busy && onClose()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-text" onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <h2 id="delete-title" className="text-base font-semibold text-gray-900">
          {leads.length === 1 ? `Delete ${names[0]}?` : `Delete ${count(leads.length)}?`}
        </h2>
        <div id="delete-text" className="mt-2 space-y-2 text-sm text-gray-700">
          {leads.length > 1 && (
            <p>
              {names.join(', ')}
              {leads.length > names.length ? ` and ${leads.length - names.length} more` : ''}
            </p>
          )}
          <p>This can’t be undone. Notes and contacts are deleted too, and future scans will skip {leads.length === 1 ? 'this company' : 'these companies'}.</p>
        </div>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancel} type="button" onClick={onClose} disabled={busy} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50">
            Cancel
          </button>
          <button type="button" onClick={remove} disabled={busy} className="rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60">
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}
