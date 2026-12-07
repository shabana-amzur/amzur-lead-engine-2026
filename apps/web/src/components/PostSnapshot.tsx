'use client';

// The screenshot of a verified lead's LinkedIn post, saved when the lead was
// ticked "Verified" (api lib/postSnapshot.js), so the post can still be seen
// after it is deleted on LinkedIn (user, 2026-12-07).
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';

export default function PostSnapshot({ leadId, takenAt }: { leadId: string; takenAt?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    leadsAPI
      .postSnapshotUrl(leadId)
      .then((value: string | null) => {
        objectUrl = value;
        if (value) setUrl(value);
        else setFailed(true);
      })
      .catch(() => setFailed(true));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [leadId]);

  if (failed) return null;
  const saved = takenAt ? new Date(takenAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  return (
    <div className="mt-4">
      <p className="text-xs text-gray-500 mb-1.5">Screenshot of the LinkedIn post{saved ? `, saved on ${saved}` : ''} when the lead was verified</p>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Screenshot of the LinkedIn post" className="max-w-md w-full rounded-md border border-gray-200" />
        </a>
      ) : (
        <p className="text-xs text-gray-400">Loading the screenshot…</p>
      )}
    </div>
  );
}
