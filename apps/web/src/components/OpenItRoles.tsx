'use client';

// Proof behind "N open IT roles": the role titles counted from the company's
// public careers page (Greenhouse / Lever / Ashby), when they were counted,
// and a link to the careers page to check them. On hiring leads, the Amzur
// service to pitch for each role (lib/rolePitch.ts).
import { useState } from 'react';
import { rolePitch, PITCHES_FOR_LOBS } from '@/lib/rolePitch';
import { lobLabel } from '@/lib/lobs';

type Counted = {
  itRoles: number;
  totalRoles?: number;
  roles?: { title: string; location?: string | null }[];
  boardUrl?: string;
  board?: string;
  checkedAt?: string;
};

const BOARD_NAMES: Record<string, string> = { greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby' };
const SHOWN = 8;

const sameTitle = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');

export default function OpenItRoles({
  counted,
  lob,
  leadRole,
  region = 'USA',
}: {
  counted: Counted;
  lob?: string;
  leadRole?: string | null;
  region?: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const roles = counted.roles || [];
  const visible = showAll ? roles : roles.slice(0, SHOWN);
  const pitching = PITCHES_FOR_LOBS.has(lob || '');
  // The role this lead is about (the posting that found it), marked in the list.
  const leadIndex = pitching && leadRole ? roles.findIndex((role) => sameTitle(role.title, leadRole)) : -1;
  // Other engineering roles a team could cover together.
  const staffable = pitching ? roles.filter((role, index) => index !== leadIndex && rolePitch(role.title, region).service === 'IT Staffing').length : 0;
  const checked = counted.checkedAt
    ? new Date(counted.checkedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  return (
    <div className="mt-4 rounded-md border border-gray-200 bg-gray-50 px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium text-gray-900">
          {counted.itRoles} open IT role{counted.itRoles === 1 ? '' : 's'}
          {typeof counted.totalRoles === 'number' && <span className="font-normal text-gray-500"> of {counted.totalRoles} jobs on their careers page</span>}
        </h4>
        {counted.boardUrl && (
          <a href={counted.boardUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-blue-700 hover:text-blue-900">
            Check on {BOARD_NAMES[counted.board || ''] || 'their careers page'} ↗
          </a>
        )}
      </div>
      <p className="mt-0.5 text-xs text-gray-500">
        Counted from the company&apos;s public job board{checked ? ` on ${checked}` : ''}. Sales, marketing, product-manager, HR, finance and
        hardware roles, and internships, are not counted.
        {pitching && ' Next to each role: the Amzur service to pitch for it.'}
      </p>
      {roles.length > 0 ? (
        <ul className="mt-2 space-y-1 text-sm text-gray-700">
          {visible.map((role, index) => {
            // The lead's own role: the service it is filed under.
            const pitch = !pitching ? null : index === leadIndex ? { service: lobLabel(lob || ''), note: undefined } : rolePitch(role.title, region);
            return (
              <li key={`${role.title}-${index}`} className="flex gap-2">
                <span className="text-gray-400">•</span>
                <span>
                  {role.title}
                  {role.location && <span className="text-gray-400"> · {role.location}</span>}
                  {index === leadIndex && <span className="text-gray-500"> (this lead)</span>}
                  {pitch?.service && <span className="text-xs font-medium text-blue-700"> → {pitch.service}</span>}
                  {pitch?.note && <span className="text-xs text-gray-400"> → {pitch.note}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-gray-500">The role titles weren&apos;t saved for this lead; open the careers page to see them.</p>
      )}
      {staffable >= 3 && (
        <p className="mt-1.5 text-xs text-gray-600">
          {staffable} of these engineering roles could also be offered together as an Extended Team.
        </p>
      )}
      {roles.length > SHOWN && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-1.5 text-xs font-medium text-blue-700 hover:text-blue-900">
          {showAll ? 'Show fewer' : `Show all ${roles.length}${counted.itRoles > roles.length ? ` listed (of ${counted.itRoles})` : ''}`}
        </button>
      )}
    </div>
  );
}
