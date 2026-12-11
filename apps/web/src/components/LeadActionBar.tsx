'use client';

// The strip at the top of a lead: the explainable lead score and its
// breakdown, Verified / Not relevant, and (verified leads only) follow-up:
// email sent, call scheduled with whom, lead status. (Owner and next action
// are hidden for now; the API still supports them via PATCH /api/leads/:id/workflow.)
import { useState } from 'react';
import VerifiedCheckbox from '@/components/VerifiedCheckbox';
import NotRelevantCheckbox from '@/components/NotRelevantCheckbox';
import FollowUpControls from '@/components/FollowUpControls';
import LeadNotes from '@/components/LeadNotes';
import NotRelevantReason from '@/components/NotRelevantReason';
import GoogleSignIn from '@/components/GoogleSignIn';
import { useMarketingUser } from '@/lib/marketingUser';

export const scoreClass = (score: number) =>
  score >= 75 ? 'bg-emerald-600 text-white' : score >= 55 ? 'bg-amber-500 text-white' : 'bg-gray-400 text-white';

// embedded: inside the lead page's header card (a row under a divider, no card of its own).
export default function LeadActionBar({ lead, onChange, embedded = false }: { lead: any; onChange?: () => void; embedded?: boolean }) {
  const [showScore, setShowScore] = useState(false);
  const user = useMarketingUser();
  const top = (lead.scoreBreakdown || []).filter((item: any) => item.points > 0).slice(0, 3);

  return (
    <section className={embedded ? 'border-t border-gray-100 px-4 py-3 sm:px-6' : 'bg-white border border-gray-200 rounded-lg p-4 mb-4'}>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => setShowScore((v) => !v)} className="flex items-center gap-3 text-left" title="Show how the score is calculated">
          <span className={`inline-flex items-center justify-center w-12 h-12 rounded-full text-lg font-semibold ${scoreClass(lead.leadScore)}`}>
            {lead.leadScore}
          </span>
          <span className="text-sm text-gray-700 leading-tight">
            Lead score <span className="text-gray-400">/ 100</span>
            <br />
            <span className="text-xs text-blue-600">{showScore ? 'Hide breakdown' : 'Why this score?'}</span>
          </span>
        </button>
        {/* In the lead page's header the reasons stay behind "Why this score?" (they repeat the fit). */}
        {!embedded && !showScore && top.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {top.map((item: any) => (
              <span key={item.label} className="text-xs px-2 py-1 rounded-md bg-gray-100 text-gray-700">
                +{item.points} {item.label}
              </span>
            ))}
          </div>
        )}
        {/* Verified and Not relevant side by side; Google sign-in (needed for both) under them. */}
        <div className="ml-auto flex flex-col items-end gap-2">
          <div className="flex flex-nowrap items-start justify-end gap-2">
            <VerifiedCheckbox lead={lead} onChange={onChange} showLabel hideSignIn />
            <NotRelevantCheckbox lead={lead} onChange={() => onChange?.()} showLabel />
          </div>
          {!user && <GoogleSignIn size="small" />}
        </div>
      </div>

      {/* Follow-up: only once the lead is verified. */}
      {lead.signals?.workflow?.verified && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-gray-100 pt-3">
          <span className="text-xs font-medium uppercase text-gray-500">Follow-up stage</span>
          <FollowUpControls lead={lead} onChange={onChange} />
        </div>
      )}
      {lead.signals?.workflow?.verified && (
        <div className="mt-3 border-t border-gray-100 pt-3">
          <LeadNotes lead={lead} onChange={onChange} />
        </div>
      )}
      {/* Not relevant: why, in a box like Notes (user, 2026-12-11). */}
      {lead.signals?.workflow?.status === 'not_relevant' && (
        <div className="mt-3 border-t border-gray-100 pt-3">
          <NotRelevantReason lead={lead} onChange={onChange} />
        </div>
      )}

      {showScore && lead.scoreBreakdown && (
        <div className="mt-3 border-t border-gray-100 pt-3">
          <table className="w-full text-sm">
            <tbody>
              {lead.scoreBreakdown.map((item: any) => (
                <tr key={item.label} className="border-b border-gray-50 last:border-0">
                  <td className="py-1 text-gray-700">{item.label}</td>
                  <td className={`py-1 text-right font-mono ${item.points ? 'text-gray-900' : 'text-gray-400'}`}>
                    +{item.points} <span className="text-gray-400">/ {item.max}</span>
                  </td>
                </tr>
              ))}
              <tr>
                <td className="pt-2 font-medium text-gray-900">Total</td>
                <td className="pt-2 text-right font-mono font-semibold">{lead.leadScore} / 100</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
