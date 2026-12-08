'use client';

// Can Amzur apply / reach out? The eligibility agent's verdict on the lead
// (API lib/eligibilityAgent.js): one finding per check, with a quote from the
// source. Badge only: the agent never moves a lead to Not relevant; the team
// decides (2026-12-06). "Check again" re-runs it (Google sign-in).
// Also where the work happens and, on dedicated-team leads, the delivery
// options (onshore / nearshore / offshore), with the source's words (2026-12-07).
import { useState } from 'react';
import { DELIVERY_LOBS, DELIVERY_STYLES, WORDING_LABELS, workLocationLabel } from '@/lib/workLocation';
import { leadsAPI } from '@/lib/api';
import { useMarketingUser } from '@/lib/marketingUser';
import Icon from '@/components/SidebarIcon';

export const ELIGIBILITY = {
  eligible: { label: 'Eligible', badge: 'bg-emerald-50 text-emerald-700 border border-emerald-200', box: 'border-gray-200 border-l-4 border-l-emerald-500 bg-white' },
  needs_review: { label: 'Needs review', badge: 'bg-amber-50 text-amber-800 border border-amber-200', box: 'border-gray-200 border-l-4 border-l-amber-500 bg-white' },
  not_eligible: { label: 'Not eligible', badge: 'bg-red-50 text-red-700 border border-red-200', box: 'border-gray-200 border-l-4 border-l-red-500 bg-white' },
} as const;

const CHECK_LABELS: Record<string, string> = {
  opportunity: 'Real opportunity',
  timing: 'Still open',
  buyer: 'Buyer Amzur sells to',
  service: 'Amzur service and region',
  requirements: 'Vendor requirements',
  contact: 'Way to respond',
};

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** Small badge for lists. subtle: "Eligible" as a quiet tick, so Needs review / Not eligible stand out. */
export function EligibilityBadge({ eligibility, subtle = false }: { eligibility: any; subtle?: boolean }) {
  const style = eligibility && ELIGIBILITY[eligibility.verdict as keyof typeof ELIGIBILITY];
  if (!style) return null;
  if (subtle && eligibility.verdict === 'eligible') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700" title={eligibility.summary || style.label}>
        <Icon name="check" className="h-3 w-3" />
        {style.label}
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded ${style.badge}`} title={eligibility.summary || style.label}>
      {style.label}
    </span>
  );
}

export default function EligibilityPanel({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const user = useMarketingUser();
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  // The AI model is switched off (no AI budget): explain, don't show an error.
  const [paused, setPaused] = useState(false);
  // Passed checks fold into one line; failed and unclear ones are always shown.
  const [showPassed, setShowPassed] = useState(false);
  const eligibility = lead.eligibility;
  const style = eligibility && ELIGIBILITY[eligibility.verdict as keyof typeof ELIGIBILITY];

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
    <section className={`rounded-lg border p-5 ${style ? style.box : 'border-gray-200 bg-white'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Can Amzur apply?</h2>
          {style && <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${style.badge}`}>{style.label}</span>}
        </div>
        <button
          onClick={recheck}
          disabled={running}
          className="text-xs font-medium text-gray-600 hover:text-gray-900 border border-gray-200 bg-white rounded-md px-2.5 py-1 disabled:opacity-50"
          title={user ? 'Read the source again and re-check (uses the AI model)' : 'Sign in with Google to run the check'}
        >
          {running ? 'Checking…' : eligibility ? 'Check again' : 'Run check'}
        </button>
      </div>

      {!eligibility ? (
        <p className="text-sm text-gray-500">Not checked yet.</p>
      ) : (
        <>
          {eligibility.summary && <p className="text-[15px] leading-relaxed text-gray-900">{eligibility.summary}</p>}
          {eligibility.nextStep && (
            <p className="mt-2 text-sm text-gray-700">
              <span className="font-medium">Next step:</span> {eligibility.nextStep}
            </p>
          )}
          {eligibility.workLocation && <WorkLocation workLocation={eligibility.workLocation} dedicatedTeam={DELIVERY_LOBS.has(lead.lob)} />}
          {(() => {
            const keys = Object.keys(CHECK_LABELS).filter((key) => eligibility.checks?.[key]);
            const passed = keys.filter((key) => eligibility.checks[key].status === 'pass');
            const shown = showPassed ? keys : keys.filter((key) => eligibility.checks[key].status !== 'pass');
            return (
              <>
                {shown.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {shown.map((key) => {
                      const check = eligibility.checks[key];
                      return (
                        <li key={key} className="flex gap-2 text-sm">
                          <span
                            className={`mt-0.5 shrink-0 w-4 text-center ${
                              check.status === 'pass' ? 'text-emerald-600' : check.status === 'fail' ? 'text-red-600' : 'text-amber-600'
                            }`}
                          >
                            {check.status === 'pass' ? <Icon name="check" className="w-4 h-4" /> : check.status === 'fail' ? <Icon name="x" className="w-4 h-4" /> : '?'}
                          </span>
                          <div className="min-w-0">
                            <span className="font-medium text-gray-900">{CHECK_LABELS[key]}</span>
                            <span className="text-gray-600"> · {check.finding}</span>
                            {check.quote && <blockquote className="mt-0.5 text-xs text-gray-500 italic break-words">“{check.quote}”</blockquote>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {passed.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPassed((v) => !v)}
                    className="mt-3 inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-left text-xs text-gray-600 hover:text-gray-900"
                  >
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <Icon name="check" className="w-3.5 h-3.5" />
                      {passed.length === keys.length ? `All ${passed.length} checks passed` : `${passed.length} more passed`}
                    </span>
                    {!showPassed && <span className="text-gray-400">{passed.map((key) => CHECK_LABELS[key]).join(' · ')}</span>}
                    <span className="text-blue-600">{showPassed ? 'Hide passed' : 'Show details'}</span>
                  </button>
                )}
              </>
            );
          })()}
          <p className="mt-3 text-[11px] text-gray-400">
            Checked {formatDate(eligibility.checkedAt)} · {eligibility.sourceRead ? `read the ${eligibility.sourceRead.toLowerCase()}` : 'source page unreadable: judged from the saved details'} · AI
            check, confirm before applying
          </p>
        </>
      )}
      {paused && (
        <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
          <span className="font-medium">The automatic check is switched off</span>: there is no AI budget at the moment. Ask Claude in
          chat to check this lead (it costs nothing), or judge it from the source and the &ldquo;Why this is an opportunity&rdquo; box.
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
