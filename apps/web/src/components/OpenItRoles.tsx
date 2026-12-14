'use client';

// The company's other open IT roles, shown after the job's own description:
// the role titles counted from its public careers page (Greenhouse / Lever /
// Ashby), when they were counted, and a link to check them. On hiring leads,
// the Amzur service to pitch for each role (lib/rolePitch.ts).
import { useState } from 'react';
import { rolePitch, isFdeRole, PITCHES_FOR_LOBS } from '@/lib/rolePitch';

type Counted = {
  // Distinct IT job titles: the same role posted in several cities counts once
  // (countRule 'distinct-title', since 2026-12-08); before that, postings.
  itRoles: number;
  itPostings?: number;
  itLocations?: number;
  countRule?: string;
  totalRoles?: number;
  // Roles asking for Salesforce, left out of the count (since 2026-12-07).
  salesforceRoles?: number;
  // SAP roles, left out of the count (since 2026-12-07).
  sapRoles?: number;
  // url and stack: each posting's link and the technologies it asks for (saved since 2026-12-07).
  // location: every place the role is posted in, joined with '; '; postings: how many postings it has.
  // positions: estimated people the role is for; daysOpen: since the oldest posting; urgent: the wording found (2026-12-13).
  roles?: { title: string; location?: string | null; postings?: number; url?: string | null; stack?: string[]; positions?: number; daysOpen?: number | null; urgent?: string }[];
  // Distinct titles and estimated positions, counted separately (2026-12-13).
  estimatedPositions?: number;
  sameRole?: { title: string; positions: number } | null;
  urgentRoles?: number;
  urgentWording?: string | null;
  longOpenRoles?: number;
  longOpenDays?: number;
  boardUrl?: string;
  board?: string;
  checkedAt?: string;
};

const BOARD_NAMES: Record<string, string> = { greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby' };
const SHOWN = 8;

const MAX_PLACES = 3;

// "Austin; Denver; NYC; Remote; Toronto" -> "Austin, Denver, NYC +2 more".
function places(location?: string | null) {
  const list = String(location || '').split(/;\s*/).filter(Boolean);
  return list.length > MAX_PLACES ? `${list.slice(0, MAX_PLACES).join(', ')} +${list.length - MAX_PLACES} more` : list.join(', ');
}

const sameTitle = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');

export default function OpenItRoles({
  counted,
  lob,
  leadRole,
  region = 'USA',
  team = false,
  leadStack,
  threshold,
  brief = false,
}: {
  counted: Counted;
  lob?: string;
  leadRole?: string | null;
  region?: string;
  // Extended Team leads: every open IT role is the need, the lead's own job
  // included (user, 2026-12-07), not "other" roles after one job.
  team?: boolean;
  leadStack?: string[];
  // The distinct IT roles this kind of lead needs (3 for Extended Team / Offshore
  // job leads, 2 for funded companies); none for single-role leads.
  threshold?: number | null;
  // IT Staffing leads: how the roles were counted goes behind a click (2026-12-14).
  brief?: boolean;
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
  const staffable = pitching ? roles.filter((role) => rolePitch(role.title, region).service === 'Extended Team').length : 0;
  const checked = counted.checkedAt
    ? new Date(counted.checkedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : null;
  // Same role for 3+ people qualifies a team as well (2026-12-13).
  const sameRole = counted.sameRole && counted.sameRole.positions >= 3 ? counted.sameRole : null;
  const qualifies = typeof threshold === 'number' && (counted.itRoles >= threshold || (!!sameRole && sameRole.positions >= threshold));
  const hiringNotes = [
    counted.sameRole && counted.sameRole.positions >= 2 ? `Same role, several hires: ${counted.sameRole.positions} × ${counted.sameRole.title}.` : '',
    counted.urgentRoles ? `Urgent hiring: “${counted.urgentWording}”${counted.urgentRoles > 1 ? ` (${counted.urgentRoles} roles)` : ''}.` : '',
    counted.longOpenRoles
      ? `Hard to fill: ${counted.longOpenRoles} role${counted.longOpenRoles === 1 ? '' : 's'} open ${counted.longOpenDays || 90}+ days.`
      : '',
  ].filter(Boolean);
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
      {brief && pitching && <p className="mt-0.5 text-xs text-gray-500">In blue: the Amzur service to pitch for each role.</p>}
      {!brief && <div className="mt-0.5 text-xs text-gray-500">
        {counted.itRoles} {counted.countRule === 'distinct-title' ? 'distinct ' : 'open '}IT role{counted.itRoles === 1 ? '' : 's'}
        {counted.countRule === 'distinct-title' && typeof counted.itPostings === 'number' &&
          ` (${counted.itPostings} posting${counted.itPostings === 1 ? '' : 's'}${counted.itLocations ? ` in ${counted.itLocations} location${counted.itLocations === 1 ? '' : 's'}` : ''})`}
        {typeof counted.totalRoles === 'number' && ` of ${counted.totalRoles} jobs`} on their public job board{checked ? `, counted on ${checked}` : ''}.
        {typeof counted.estimatedPositions === 'number' && counted.estimatedPositions > counted.itRoles && (
          <> About {counted.estimatedPositions} positions in all.</>
        )}
        {pitching && ' Next to each role: the Amzur service to pitch for it.'}{' '}
        <details className="inline">
          <summary className="inline cursor-pointer text-blue-700 hover:text-blue-900">What counts as an IT role?</summary>
          <span className="mt-1 block text-gray-500">
            {counted.countRule === 'distinct-title' && 'The same job posted in several cities counts as one role. '}
            {typeof counted.estimatedPositions === 'number' &&
              'Positions: the vacancies a posting states (“hiring 3 developers”), or the same role posted more than once in one place; otherwise 1. '}
            Sales, marketing,
            product-manager, HR, finance and hardware roles, internships, Salesforce roles{counted.salesforceRoles ? ` (${counted.salesforceRoles})` : ''} and SAP
            roles{counted.sapRoles ? ` (${counted.sapRoles})` : ''} are not counted: Salesforce and SAP aren&apos;t Amzur services. Under each role: the tech
            stack its posting asks for.
          </span>
        </details>
      </div>}
      {typeof threshold === 'number' && counted.countRule === 'distinct-title' && (
        <p className={`mt-1.5 text-xs font-medium ${qualifies ? 'text-green-700' : 'text-amber-700'}`}>
          {counted.itRoles >= threshold
            ? `Qualifies: ${counted.itRoles} distinct IT roles (needs ${threshold}+).`
            : sameRole
              ? `Qualifies: one role for ${sameRole.positions} people (${sameRole.title}).`
              : `Below the ${threshold}+ distinct IT roles this lead needs: ${counted.itRoles}${
                typeof counted.itPostings === 'number' && counted.itPostings > counted.itRoles ? ` (${counted.itPostings} postings, some the same role in different places)` : ''
              }. Kept for review.`}
        </p>
      )}
      {hiringNotes.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-xs font-medium text-gray-800">
          {hiringNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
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
                  {role.location && <span className="text-gray-400"> · {places(role.location)}</span>}
                  {(role.positions || 1) > 1 ? (
                    <span className="text-xs text-gray-500"> ({role.positions} positions)</span>
                  ) : (
                    (role.postings || 1) > 1 && <span className="text-xs text-gray-400"> ({role.postings} postings)</span>
                  )}
                  {typeof role.daysOpen === 'number' && role.daysOpen >= (counted.longOpenDays || 90) && (
                    <span className="text-xs text-amber-700"> · open {role.daysOpen} days</span>
                  )}
                  {role.urgent && <span className="text-xs text-amber-700"> · urgent</span>}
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
