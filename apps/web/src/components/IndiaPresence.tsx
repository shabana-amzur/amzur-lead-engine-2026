'use client';

// India presence of the lead's company, checked on request (2026-12-08):
// whether it has its own engineers in India, which decides whether an
// offshore / extended team pitch fits. Free: Apollo people search (no
// credits) and the company's job board. The result is saved on the lead.
import { useState } from 'react';
import { apolloAPI } from '@/lib/api';

type Evidence = { text: string; examples?: string[]; source: string; url?: string | null };
type Presence = {
  category: string;
  label: string;
  reason: string;
  meaning: string;
  evidence: Evidence[];
  note?: string;
  checkedAt: string;
};

// Engineering presence in India is amber (weaker offshore pitch); none is green.
const TONE: Record<string, string> = {
  A: 'bg-amber-50 text-amber-800 border-amber-200',
  B: 'bg-amber-50 text-amber-800 border-amber-200',
  C: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  D: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  E: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  F: 'bg-gray-50 text-gray-700 border-gray-200',
};

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export default function IndiaPresence({ lead, onChange }: { lead: any; onChange: () => void }) {
  const presence: Presence | null = lead.signals?.indiaPresence || null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const check = async () => {
    setBusy(true);
    setError('');
    try {
      await apolloAPI.checkIndiaPresence(lead.id);
      onChange();
    } catch (err: any) {
      setError(err?.message || 'The check failed. Try again in a minute.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white border border-gray-200 rounded-lg p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">India presence</h2>
        <button
          type="button"
          onClick={check}
          disabled={busy}
          className="text-xs px-2.5 py-1.5 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          {busy ? 'Checking…' : presence ? 'Check again · free' : 'Check India presence · free'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

      {!presence ? (
        <p className="text-sm text-gray-500">
          Not checked yet. The check counts the company&apos;s staff in India from Apollo (no credits) and looks for open roles in India on its job
          board, to show whether it has its own engineers there.
        </p>
      ) : (
        <div className="space-y-3">
          <div>
            <span className={`inline-block text-sm font-medium px-2 py-0.5 rounded border ${TONE[presence.category] || TONE.F}`}>{presence.label}</span>
            <p className="text-sm text-gray-800 mt-2">{presence.reason}</p>
            <p className="text-sm text-gray-600 mt-1">{presence.meaning}</p>
          </div>
          {presence.evidence?.length > 0 && (
            <ul className="space-y-2">
              {presence.evidence.map((item, i) => (
                <li key={i} className="text-sm">
                  <span className="text-gray-800">{item.text}</span>
                  {item.examples && item.examples.length > 0 && (
                    <span className="block text-xs text-gray-500 mt-0.5">e.g. {item.examples.join(' · ')}</span>
                  )}
                  <span className="block text-xs text-gray-400 mt-0.5">
                    Source:{' '}
                    {item.url ? (
                      <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:text-blue-700">
                        {item.source} ↗
                      </a>
                    ) : (
                      item.source
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-gray-400">
            Checked {formatDate(presence.checkedAt)}. {presence.note}
          </p>
        </div>
      )}
    </section>
  );
}
