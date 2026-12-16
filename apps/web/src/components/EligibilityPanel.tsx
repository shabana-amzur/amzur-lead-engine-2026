'use client';

// Fit note: the eligibility agent's one-line read of the lead (API
// lib/eligibilityAgent.js), shown on the Overview. The "Can Amzur apply?" tab and
// its Eligible / Needs review / Not eligible badges were removed (user,
// 2026-12-16): RFPs stopped on 2026-12-11, and news or funding leads have
// nothing to apply to, so the verdict was nearly always "Needs review". Kept:
// the summary, the next step, and where the work happens with, on
// dedicated-team leads, the delivery options (onshore / nearshore / offshore,
// 2026-12-07). "Check again" re-runs it (Google sign-in).
import { useState } from 'react';
import { DELIVERY_LOBS, DELIVERY_STYLES, WORDING_LABELS, workLocationLabel } from '@/lib/workLocation';
import { leadsAPI } from '@/lib/api';
import { useMarketingUser } from '@/lib/marketingUser';

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export default function FitNote({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const user = useMarketingUser();
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  // The AI model is switched off (no AI budget): explain, don't show an error.
  const [paused, setPaused] = useState(false);
  const eligibility = lead.eligibility;
  // Nothing to show until the check has run (it runs from Claude chat).
  if (!eligibility || (!eligibility.summary && !eligibility.workLocation)) return null;

  const recheck = async () => {
    if (running) return;
    if (!user) {
      setMessage('Sign in with Google to run the check.');
      return;
    }
    setRunning(true);
    setMessage('');
    try {
      await leadsAPI.checkEligibility(lead.id);
      onChange?.();
    } catch (error: any) {
      if (/switched off|AI checks are paused/i.test(error?.message || '')) setPaused(true);
      else setMessage(error?.message || 'The check failed. Try again.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Fit note</h2>
        <button
          onClick={recheck}
          disabled={running}
          className="text-xs font-medium text-gray-500 hover:text-gray-900 disabled:opacity-50"
          title={user ? 'Read the source again and re-check (uses the AI model)' : 'Sign in with Google to run the check'}
        >
          {running ? 'Checking…' : 'Check again'}
        </button>
      </div>
      {eligibility.summary && <p className="text-sm leading-relaxed text-gray-800">{eligibility.summary}</p>}
      {eligibility.nextStep && (
        <p className="mt-2 text-sm text-gray-700">
          <span className="font-medium">Next step:</span> {eligibility.nextStep}
        </p>
      )}
      {eligibility.workLocation && <WorkLocation workLocation={eligibility.workLocation} dedicatedTeam={DELIVERY_LOBS.has(lead.lob)} />}
      <p className="mt-3 text-[11px] text-gray-400">
        Checked {formatDate(eligibility.checkedAt)} · {eligibility.sourceRead ? `read the ${eligibility.sourceRead.toLowerCase()}` : 'judged from the saved details'} · AI note, confirm before
        reaching out
      </p>
      {paused && (
        <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
          <span className="font-medium">The automatic check is switched off</span>: there is no AI budget at the moment. Ask Claude in
          chat to check this lead (it costs nothing).
        </p>
      )}
      {message && <p className="mt-2 text-xs text-red-600">{message}</p>}
    </section>
  );
}

/** Where the work happens, the source's own delivery words, and (dedicated teams) the delivery options. */
function WorkLocation({ workLocation, dedicatedTeam }: { workLocation: any; dedicatedTeam: boolean }) {
  const stated = workLocation.mode && workLocation.mode !== 'not_stated';
  const wording: string[] = workLocation.wording || [];
  const options: string[] = workLocation.delivery?.options || [];
  return (
    <div className="mt-3 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
      <p>
        <span className="font-medium text-gray-900">Where the work happens</span>
        <span className="text-gray-600">
          {' '}
          · {stated ? `${workLocationLabel(workLocation.mode)}${workLocation.place ? ` (${workLocation.place})` : ''}` : 'Not stated in the source'}
        </span>
        {wording.length > 0 && <span className="text-gray-600"> · the source says: {wording.map((word) => WORDING_LABELS[word] || word).join(', ')}</span>}
      </p>
      {workLocation.quote && <blockquote className="mt-0.5 text-xs text-gray-500 italic break-words">“{workLocation.quote}”</blockquote>}
      {/* Read by rule from the job board's own fields (no AI), e.g. "Ashby posting". */}
      {workLocation.by && <p className="mt-0.5 text-[11px] text-gray-400">From the {workLocation.by}</p>}
      {dedicatedTeam && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-gray-700">Delivery:</span>
          {options.length > 0 ? (
            options.map((option) => (
              <span key={option} className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${DELIVERY_STYLES[option] || DELIVERY_STYLES.Undetermined}`}>
                {option}
              </span>
            ))
          ) : (
            <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${DELIVERY_STYLES.Undetermined}`}>Undetermined – Further Qualification Required</span>
          )}
          {options.length > 0 && workLocation.delivery?.basis && <span className="text-xs text-gray-500">{workLocation.delivery.basis}</span>}
        </div>
      )}
    </div>
  );
}
