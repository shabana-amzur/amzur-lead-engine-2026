'use client';

// Team notes on a verified lead: what happened with it (call summary, status
// update, next step). Each note is an entry of type 'note' in the lead's
// activity log (PATCH /api/leads/:id/workflow with { note }), saved with the
// signed-in person's name and email and the time. Its author (or the admin)
// can edit or delete it (PATCH /api/leads/:id/notes, 2026-12-08).
import { useLayoutEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { authAPI, leadsAPI } from '@/lib/api';
import { useMarketingUser } from '@/lib/marketingUser';

const MAX = 2000;

// Team notes only: written by a signed-in person (their email). Log entries
// made by scripts ("Marketing team (changed on request in Claude)") are not notes.
export function leadNotes(lead: any): any[] {
  return (lead?.signals?.activity || []).filter((item: any) => item?.type === 'note' && /@/.test(item.by || '')).reverse();
}

const author = (note: any) => note.name || note.by || 'Someone';

// Can the signed-in person change this note: its author, or the admin.
function useCanChange() {
  const user = useMarketingUser();
  const { data: session } = useSWR(user ? '/api/auth/verify' : null, () => authAPI.verify());
  return (note: any) => !!user && (String(note.by || '').toLowerCase() === String(user.email || '').toLowerCase() || !!session?.admin);
}

// One saved note, with Edit and Delete for its author (or the admin).
// small: the dashboard's Verified list (short text, smaller type).
function NoteItem({ lead, note, onChange, small = false }: { lead: any; note: any; onChange?: () => void; small?: boolean }) {
  const canChange = useCanChange()(note);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.detail || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Dashboard list: long notes are cut to 3 lines, with Show more / Show less.
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = textRef.current;
    if (small && el && !expanded) setClipped(el.scrollHeight > el.clientHeight + 1);
  }, [small, expanded, note.detail, editing]);

  const run = async (action: () => Promise<any>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      setEditing(false);
      onChange?.();
    } catch (err: any) {
      setError(err?.message || 'Could not change the note');
    } finally {
      setBusy(false);
    }
  };
  const saveEdit = () => {
    const value = text.trim();
    if (!value || value === note.detail) return setEditing(false);
    run(() => leadsAPI.editNote(lead.id, note.at, value));
  };
  const remove = () => {
    if (window.confirm('Delete this note?')) run(() => leadsAPI.deleteNote(lead.id, note.at));
  };
  const size = small ? 'text-[11px]' : 'text-sm';

  if (editing) {
    return (
      <div>
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveEdit();
            if (e.key === 'Escape') setEditing(false);
          }}
          rows={small ? 3 : 2}
          className={`w-full rounded-md border border-blue-400 bg-white px-2 py-1 ${small ? 'text-xs' : 'text-sm'} focus:outline-none focus:ring-1 focus:ring-blue-500`}
        />
        <div className="mt-1 flex items-center gap-2">
          <button type="button" onClick={saveEdit} disabled={busy || !text.trim()} className="rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40">
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={() => { setText(note.detail || ''); setEditing(false); }} className="text-xs text-gray-500 hover:text-gray-800">
            Cancel
          </button>
        </div>
        {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div>
      <div ref={textRef} className={`${small && !expanded ? 'line-clamp-3 ' : ''}whitespace-pre-wrap break-words ${size} text-gray-800`}>
        {note.detail}
      </div>
      {small && (clipped || expanded) && (
        <button type="button" onClick={() => setExpanded((v) => !v)} className="text-[11px] font-medium text-blue-700 hover:text-blue-900">
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-gray-500" title={note.by}>
        <span>
          {author(note)} · {small ? new Date(note.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : when(note.at)}
          {note.editedAt ? ' · edited' : ''}
        </span>
        {canChange && (
          <>
            <button type="button" onClick={() => { setText(note.detail || ''); setEditing(true); }} disabled={busy} className="font-medium text-blue-700 hover:text-blue-900">
              Edit
            </button>
            <button type="button" onClick={remove} disabled={busy} className="font-medium text-red-600 hover:text-red-800">
              {busy ? 'Deleting…' : 'Delete'}
            </button>
          </>
        )}
      </div>
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
const when = (at: string) =>
  new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// The lead page: write a note and read the earlier ones, newest first.
export default function LeadNotes({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const notes = leadNotes(lead);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    const text = note.trim();
    if (!text || saving) return;
    setSaving(true);
    setError('');
    try {
      await leadsAPI.updateWorkflow(lead.id, { note: text });
      setNote('');
      onChange?.();
    } catch (err: any) {
      setError(err?.message || 'Could not save the note');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium uppercase text-gray-500">Notes</span>
        {notes.length > 0 && <span className="text-xs text-gray-400">{notes.length}</span>}
      </div>
      <div className="mt-2 flex items-start gap-2">
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, MAX))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
          }}
          rows={2}
          placeholder="What happened? Call summary, status update, next step…"
          className="min-w-0 flex-1 rounded-md border border-gray-300 px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        <button
          type="button"
          onClick={save}
          disabled={!note.trim() || saving}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Add note'}
        </button>
      </div>
      {note.length > MAX - 200 && <p className="mt-1 text-[11px] text-gray-400">{MAX - note.length} characters left</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {notes.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {notes.map((item, i) => (
            <li key={`${item.at}-${i}`} className="rounded-md border border-gray-100 bg-gray-50 px-3 py-2">
              <NoteItem lead={lead} note={item} onChange={onChange} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-gray-400">No notes yet. Anyone on the team can add one.</p>
      )}
    </div>
  );
}

// Dashboard rows (Verified list): the box to write a note shows only while the
// lead has no notes. Once it has one, the latest note shows with Edit and
// Delete, and no box (user, 2026-12-15); more notes can be added on the lead
// page. Clicking in it never opens the lead.
export function QuickNote({ lead, onChange, className = 'w-56' }: { lead: any; onChange?: () => void; className?: string }) {
  const notes = leadNotes(lead);
  const latest = notes[0];
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    const text = note.trim();
    if (!text || saving) return;
    setSaving(true);
    setError('');
    try {
      await leadsAPI.updateWorkflow(lead.id, { note: text });
      setNote('');
      onChange?.();
    } catch (err: any) {
      setError(err?.message || 'Could not save the note');
    } finally {
      setSaving(false);
    }
  };

  if (latest) {
    return (
      <div className={className} onClick={(event) => event.stopPropagation()}>
        <NoteItem key={latest.at} lead={lead} note={latest} onChange={onChange} small />
        {notes.length > 1 && <p className="mt-0.5 text-[11px] text-gray-400">{notes.length} notes · open the lead to see all</p>}
      </div>
    );
  }

  return (
    <div className={className} onClick={(event) => event.stopPropagation()}>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, MAX))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
        }}
        rows={2}
        placeholder="Write the lead's status…"
        className="w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
      />
      <div className="mt-1 flex items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!note.trim() || saving}
          className="rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
