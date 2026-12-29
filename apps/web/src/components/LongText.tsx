'use client';

// Long requirement text (a whole LinkedIn post, say): six lines, "Read more" for the
// rest, and a link to the source (user, 2026-12-30). Short text shows in full.
import { useId, useState } from 'react';

const LONG_TEXT = 450; // about six lines on the lead page

export const isLongText = (text: string | null | undefined) => (text || '').length > LONG_TEXT;

export default function LongText({ text, url, urlLabel, className = '' }: { text: string; url?: string | null; urlLabel?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const long = isLongText(text);

  return (
    <div className={className}>
      <p id={id} className={`text-gray-800 leading-relaxed ${long && !open ? 'line-clamp-6' : ''}`}>{text}</p>
      {long && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium">
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} className="text-blue-700 hover:text-blue-900">
            {open ? 'Show less' : 'Read more'}
          </button>
          {url && (
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:text-blue-900">
              {urlLabel || 'View the source'} ↗
            </a>
          )}
        </div>
      )}
    </div>
  );
}
