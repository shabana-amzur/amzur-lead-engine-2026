'use client';

// Proof behind "N open IT roles": the role titles counted from the company's
// public careers page (Greenhouse / Lever / Ashby), when they were counted,
// and a link to the careers page to check them.
import { useState } from 'react';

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

export default function OpenItRoles({ counted }: { counted: Counted }) {
  const [showAll, setShowAll] = useState(false);
  const roles = counted.roles || [];
  const visible = showAll ? roles : roles.slice(0, SHOWN);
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
      </p>
      {roles.length > 0 ? (
        <ul className="mt-2 space-y-1 text-sm text-gray-700">
          {visible.map((role, index) => (
            <li key={`${role.title}-${index}`} className="flex gap-2">
              <span className="text-gray-400">•</span>
              <span>
                {role.title}
                {role.location && <span className="text-gray-400"> · {role.location}</span>}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-gray-500">The role titles weren&apos;t saved for this lead; open the careers page to see them.</p>
      )}
      {roles.length > SHOWN && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-1.5 text-xs font-medium text-blue-700 hover:text-blue-900">
          {showAll ? 'Show fewer' : `Show all ${roles.length}${counted.itRoles > roles.length ? ` listed (of ${counted.itRoles})` : ''}`}
        </button>
      )}
    </div>
  );
}
