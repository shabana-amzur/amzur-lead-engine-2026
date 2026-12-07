'use client';

// The company's other open IT roles, shown after the job's own description:
// the role titles counted from its public careers page (Greenhouse / Lever /
// Ashby), when they were counted, and a link to check them. On hiring leads,
// the Amzur service to pitch for each role (lib/rolePitch.ts).
import { useState } from 'react';
import { rolePitch, isFdeRole, PITCHES_FOR_LOBS } from '@/lib/rolePitch';

type Counted = {
  itRoles: number;
  totalRoles?: number;
  // Roles asking for Salesforce, left out of the count (since 2026-12-07).
  salesforceRoles?: number;
  // SAP roles, left out of the count (since 2026-12-07).
  sapRoles?: number;
  // url and stack: each posting's link and the technologies it asks for (saved since 2026-12-07).
  roles?: { title: string; location?: string | null; url?: string | null; stack?: string[] }[];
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
  team = false,
  leadStack,
}: {
  counted: Counted;
  lob?: string;
  leadRole?: string | null;
  region?: string;
  // Extended Team leads: every open IT role is the need, the lead's own job
  // included (user, 2026-12-07), not "other" roles after one job.
  team?: boolean;
  leadStack?: string[];
}) {
  const [showAll, setShowAll] = useState(false);
  const all = counted.roles || [];
  // Shown after the job's own description: the company's OTHER open IT roles,
  // so the role this lead is about is left out of the list.
  const leadIndex = leadRole ? all.findIndex((role) => sameTitle(role.title, leadRole)) : -1;
  // Forward Deployed Engineer roles first: several of them are the reason a
  // team lead is worth a call (user, 2026-12-07, Aircall).
  const listed = (team ? all : all.filter((_, index) => index !== leadIndex)).map((role, index) =>
    // The lead's own job: its stack from the posting itself when the count didn't save one.
    team && index === leadIndex && !role.stack && leadStack ? { ...role, stack: leadStack } : role,
  );
  const roles = [...listed.filter((role) => isFdeRole(role.title)), ...listed.filter((role) => !isFdeRole(role.title))];
  const fde = roles.filter((role) => isFdeRole(role.title));
  const fdePlaces = Array.from(new Set(fde.flatMap((role) => String(role.location || '').split(/;\s*/)).map((place) => place.replace(/\s+Office$/i, '').trim()).filter(Boolean)));
  const others = team ? counted.itRoles : Math.max(0, counted.itRoles - (leadIndex >= 0 ? 1 : 0));
  const isLeadJob = (title: string) => team && !!leadRole && sameTitle(title, leadRole);
  const visible = showAll ? roles : roles.slice(0, SHOWN);
  const pitching = PITCHES_FOR_LOBS.has(lob || '');
  // Other engineering roles a team could cover together.
  const staffable = pitching ? roles.filter((role) => rolePitch(role.title, region).service === 'IT Staffing').length : 0;
  const checked = counted.checkedAt
    ? new Date(counted.checkedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : null;
  if (others === 0) return null;

  return (
    <div className="mt-4 rounded-md border border-gray-200 bg-gray-50 px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium text-gray-900">
          {team ? 'IT roles they’re hiring for' : <>Other IT roles they&apos;re hiring for</>}
          <span className="font-normal text-gray-500"> ({others})</span>
        </h4>
        {counted.boardUrl && (
          <a href={counted.boardUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-blue-700 hover:text-blue-900">
            Check on {BOARD_NAMES[counted.board || ''] || 'their careers page'} ↗
          </a>
        )}
      </div>
      <p className="mt-0.5 text-xs text-gray-500">
        {counted.itRoles} open IT role{counted.itRoles === 1 ? '' : 's'}
        {typeof counted.totalRoles === 'number' && ` of ${counted.totalRoles} jobs`} on their public job board{checked ? `, counted on ${checked}` : ''}. Sales,
        marketing, product-manager, HR, finance and hardware roles, internships, Salesforce roles{counted.salesforceRoles ? ` (${counted.salesforceRoles})` : ''} and SAP roles{counted.sapRoles ? ` (${counted.sapRoles})` : ''} are not counted: Salesforce and SAP aren't Amzur services.
        {pitching && ' Next to each role: the Amzur service to pitch for it.'} Under each role: the tech stack its posting asks for.
      </p>
      {fde.length >= 2 && (
        <p className="mt-1.5 text-xs font-medium text-gray-800">
          {fde.length} of them are Forward Deployed Engineer roles{fdePlaces.length > 0 ? ` (${fdePlaces.join(', ')})` : ''}, listed first.
        </p>
      )}
      {roles.length > 0 ? (
        <ul className="mt-2 space-y-1 text-sm text-gray-700">
          {visible.map((role, index) => {
            const pitch = pitching ? rolePitch(role.title, region) : null;
            return (
              <li key={`${role.title}-${index}`} className="flex gap-2">
                <span className="text-gray-400">•</span>
                <span>
                  {role.url ? (
                    <a href={role.url} target="_blank" rel="noopener noreferrer" className="text-gray-900 hover:text-blue-700 hover:underline">
                      {role.title} ↗
                    </a>
                  ) : (
                    role.title
                  )}
                  {role.location && <span className="text-gray-400"> · {role.location}</span>}
                  {isLeadJob(role.title) && <span className="text-xs text-gray-400"> · the posting this lead was found through</span>}
                  {pitch?.service && <span className="text-xs font-medium text-blue-700"> → {pitch.service}</span>}
                  {pitch?.note && <span className="text-xs text-gray-400"> → {pitch.note}</span>}
                  {role.stack && role.stack.length > 0 ? (
                    <span className="block text-xs text-gray-500">Tech stack: {role.stack.join(', ')}</span>
                  ) : (
                    // Read from the posting (saved since 2026-12-07) but it names no technologies.
                    Array.isArray(role.stack) && <span className="block text-xs text-gray-400">Tech stack: not named in the posting</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-gray-500">The role titles weren&apos;t saved for this lead; open the careers page to see them.</p>
      )}
      {!team && staffable >= 3 && (
        <p className="mt-1.5 text-xs text-gray-600">
          {staffable} of these engineering roles could also be offered together as an Extended Team.
        </p>
      )}
      {roles.length > SHOWN && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-1.5 text-xs font-medium text-blue-700 hover:text-blue-900">
          {showAll ? 'Show fewer' : `Show all ${roles.length}${others > roles.length ? ` listed (of ${others})` : ''}`}
        </button>
      )}
    </div>
  );
}
