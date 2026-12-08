'use client';

// Team notes on a verified lead: what happened with it (call summary, status
// update, next step). Each note is an entry of type 'note' in the lead's
// activity log (PATCH /api/leads/:id/workflow with { note }), saved with the
// signed-in person's name and email and the time.
import { useState } from 'react';
import { leadsAPI } from '@/lib/api';

const MAX = 2000;

// Team notes only: written by a signed-in person (their email). Log entries
// made by scripts ("Marketing team (changed on request in Claude)") are not notes.
export function leadNotes(lead: any): any[] {
  return (lead?.signals?.activity || []).filter((item: any) => item?.type === 'note' && /@/.test(item.by || '')).reverse();
}

const author = (note: any) => note.name || note.by || 'Someone';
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
              <div className="whitespace-pre-wrap break-words text-sm text-gray-800">{item.detail}</div>
              <div className="mt-1 text-[11px] text-gray-500" title={item.by}>
                {author(item)} · {when(item.at)}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-gray-400">No notes yet. Anyone on the team can add one.</p>
      )}
    </div>
  );
}

// Dashboard rows (Verified list): an empty box to write and save a note, with
// the latest note under it. Clicking in it never opens the lead.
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
      <div className="mt-1 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!note.trim() || saving}
          className="rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {notes.length > 1 && <span className="text-[11px] text-gray-400">{notes.length} notes</span>}
      </div>
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
      {latest && (
        <div className="mt-1.5 border-t border-gray-100 pt-1.5 text-[11px] text-gray-700" title={latest.detail}>
          <span className="line-clamp-3 whitespace-pre-wrap break-words">{latest.detail}</span>
          <span className="text-gray-400">
            {author(latest)} · {new Date(latest.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </span>
        </div>
      )}
    </div>
  );
}
