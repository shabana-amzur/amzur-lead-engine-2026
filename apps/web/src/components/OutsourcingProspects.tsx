'use client';

// "Outsourcing prospects" (dashboard view offshore-users): companies whose job
// ads show they already use offshore or outside developers. No current need is
// stated, so they are shown as prospect cards led by the job-ad quote, not as
// rows of the opportunities table (user, 2026-12-16: "it should not look the
// same as the live dashboard").
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import VerifiedCheckbox from '@/components/VerifiedCheckbox';
import NotRelevantCheckbox from '@/components/NotRelevantCheckbox';
import { leadRegion, regionLabel, shortLocation } from '@/lib/regions';

type Props = {
  leads: any[];
  leadLink: (lead: any) => ReactNode;
  onOpen: (event: ReactMouseEvent, lead: any) => void;
  onChange: () => void;
};

const KIND = {
  vendor: {
    label: 'Uses outside developers',
    badge: 'bg-violet-50 text-violet-800 border-violet-200',
    bar: 'border-l-violet-400',
    pitch: 'They already pay outside developers. Introduce Amzur as an additional partner for when they need more capacity.',
  },
  offshore: {
    label: 'Has an offshore team',
    badge: 'bg-teal-50 text-teal-800 border-teal-200',
    bar: 'border-l-teal-400',
    pitch: 'They already run an offshore team (it may be their own staff). Offer Amzur as extra capacity alongside it.',
  },
} as const;

function place(lead: any) {
  const region = leadRegion(lead);
  if (region === 'Unknown') return 'Location unknown';
  const location = shortLocation(lead.signals?.location);
  return `${regionLabel(region)}${location ? ` · ${location}` : ''}`;
}

export default function OutsourcingProspects({ leads, leadLink, onOpen, onChange }: Props) {
  return (
    <div className="grid grid-cols-1 gap-4 bg-gray-50 p-4 lg:grid-cols-2">
      {leads.map((lead) => {
        const outside = lead.signals?.outsideTeam || {};
        const kind = KIND[outside.kind as keyof typeof KIND] || KIND.vendor;
        const jobUrl = lead.signals?.tavilyUrl;
        const found = new Date(lead.discoveredAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return (
          <article
            key={lead.id}
            onClick={(event) => onOpen(event, lead)}
            className="flex cursor-pointer flex-col rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
          >
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-gray-900">{leadLink(lead)}</h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  {place(lead)}
                  {lead.employees ? ` · ${Number(lead.employees).toLocaleString('en-US')} employees` : ''}
                  {lead.industry && lead.industry !== 'Other' ? ` · ${lead.industry}` : ''}
                </p>
              </div>
              <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${kind.badge}`}>{kind.label}</span>
            </header>

            {outside.quote && (
              <figure className={`mt-4 border-l-4 ${kind.bar} pl-3`}>
                <blockquote className="text-sm italic leading-relaxed text-gray-800">“{outside.quote}”</blockquote>
                <figcaption className="mt-1.5 text-xs text-gray-500">
                  From their {outside.jobTitle || 'IT'} job ad
                  {jobUrl && (
                    <>
                      {' · '}
                      <a
                        href={jobUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(event) => event.stopPropagation()}
                        className="text-blue-700 hover:text-blue-900"
                      >
                        View job ad ↗
                      </a>
                    </>
                  )}
                </figcaption>
              </figure>
            )}

            <p className="mt-4 text-sm text-gray-700">
              <span className="font-medium text-gray-900">Pitch: </span>
              {kind.pitch}
            </p>
            {outside.alsoInIndia && (
              <p className="mt-1.5 text-xs text-amber-800">The same job is also listed in India ({outside.alsoInIndia}): ask if they plan their own team there.</p>
            )}

            <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3" onClick={(event) => event.stopPropagation()}>
              <span className="text-xs text-gray-500">Found {found}</span>
              <div className="flex flex-wrap items-center gap-2">
                <span title="Tick once you've confirmed a current need: the company moves into All leads">
                  <VerifiedCheckbox lead={lead} onChange={onChange} showLabel hideSignIn />
                </span>
                <NotRelevantCheckbox lead={lead} onChange={onChange} showLabel />
              </div>
            </footer>
          </article>
        );
      })}
    </div>
  );
}
