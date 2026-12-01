'use client';

// "Add LinkedIn post": save a post someone found themselves as a lead. The API
// runs the scanner's checks (a real request for a provider, the author's
// profile location and the places in the post in the target regions, recent
// enough). A refused post shows why and can be saved anyway.
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { LOB_OPTIONS } from '@/lib/lobs';

type Props = { onClose: () => void; onSaved: (leadId: string) => void };

const inputClass = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';

export default function AddLinkedInPost({ onClose, onSaved }: Props) {
  const [url, setUrl] = useState('');
  const [author, setAuthor] = useState('');
  const [text, setText] = useState('');
  const [postedAt, setPostedAt] = useState('');
  const [lob, setLob] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [refusal, setRefusal] = useState(''); // a failed check, can be overridden
  const [existingId, setExistingId] = useState('');

  const isProfileLink = /linkedin\.com\/in\//i.test(url);
  // "Save anyway" applies to what was checked: any edit means checking again.
  useEffect(() => setRefusal(''), [url, text, author, postedAt, lob]);

  const submit = async (force = false) => {
    setSaving(true);
    setError('');
    setRefusal('');
    setExistingId('');
    try {
      const result = await leadsAPI.addLinkedInPost({ url, text, author, postedAt: postedAt || undefined, lob: lob || undefined, force });
      if (result.ok && result.lead) return onSaved(result.lead.id);
      if (result.status === 422 && result.canForce) setRefusal(result.error);
      else {
        setError(result.error || 'Could not add the post.');
        if (result.leadId) setExistingId(result.leadId);
      }
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-linkedin-title"
        className="w-full max-w-xl rounded-lg bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit(false);
          }}
        >
          <div className="border-b border-gray-200 px-5 py-4">
            <h2 id="add-linkedin-title" className="text-base font-medium text-gray-900">Add LinkedIn post</h2>
            <p className="mt-0.5 text-xs text-gray-500">
              Saves a post you found as a lead, with the same checks as the daily scan.
            </p>
          </div>

          <div className="space-y-4 px-5 py-4">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">LinkedIn link</span>
              <input
                className={inputClass}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://www.linkedin.com/posts/…"
                required
                autoFocus
              />
              <span className="mt-1 block text-xs text-gray-500">
                On the post: ⋯ → Copy link to post. If you only have the author&apos;s profile link, use that and paste the text below.
              </span>
            </label>

            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">
                Post text <span className="font-normal text-gray-400">{isProfileLink ? '(required)' : '(if LinkedIn can’t be read)'}</span>
              </span>
              <textarea
                className={`${inputClass} h-36 resize-y`}
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Looking for a software development company…"
                required={isProfileLink}
              />
            </label>

            <div className="grid grid-cols-3 gap-3">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Author</span>
                <input className={inputClass} value={author} onChange={(event) => setAuthor(event.target.value)} placeholder="Name" required={isProfileLink} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Posted on</span>
                <input type="date" className={inputClass} value={postedAt} onChange={(event) => setPostedAt(event.target.value)} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Line of business</span>
                <select className={inputClass} value={lob} onChange={(event) => setLob(event.target.value)}>
                  <option value="">Detect</option>
                  {LOB_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-xs text-gray-500">
              Author and date are read from LinkedIn when the post link works; otherwise the date defaults to today.
            </p>

            {refusal && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                This post doesn&apos;t pass the scan&apos;s checks: <strong>{refusal}</strong>. Save it anyway?
              </div>
            )}
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}{' '}
                {existingId && (
                  <a href={`/dashboard/leads/${existingId}`} className="font-medium text-blue-700 hover:text-blue-900">
                    Open the lead →
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-3">
            <button type="button" onClick={onClose} className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
              Cancel
            </button>
            {refusal ? (
              <button
                type="button"
                onClick={() => submit(true)}
                disabled={saving}
                className="rounded-md bg-amber-600 px-4 py-2 text-sm text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save anyway'}
              </button>
            ) : (
              <button type="submit" disabled={saving} className="rounded-md bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-60">
                {saving ? 'Checking…' : 'Add lead'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
