// "Why this is an opportunity" (user, 2026-12-08: a "lead" is only after meetings) and "What to offer", in plain words, for every kind of
// lead (user, 2026-12-08, after the funded-company box: "I like this way. Can
// we add similarly for other signals"). Built from what the lead already
// carries: the kind of signal, the company, the role or ask, the open IT roles
// and the service line. Funded companies use the same box (FundedNeed.tsx).
import type { ReactNode } from 'react';
import { lobLabel } from '@/lib/lobs';

// What Amzur offers when the company is hiring, by service line.
export const HIRING_OFFER: Record<string, string> = {
  Extended: 'a dedicated Amzur team working alongside theirs, to fill several of these roles at once instead of hiring one by one.',
  Offshore: 'a dedicated Amzur team working from another country alongside theirs, to fill several of these roles at once.',
  Staffing: 'contractors placed in their open contract roles (Salesforce, ServiceNow, Microsoft Fabric, Java, .NET, Python, React, Node.js, mobile, AI / LLM, QA, data, DevOps, AWS / Azure, BA / PM), so the work starts now.',
  'Application Development': 'Amzur builds the product work these engineers are being hired for, as a project.',
  Solution: 'Amzur designs and builds the platform work these roles are for, as a project.',
  AI: 'Amzur delivers the AI work these roles are for, as a project.',
  ERP: 'Amzur runs their NetSuite / ERP work while they hire.',
  Cloud: 'Amzur takes on the cloud and infrastructure work these roles are for.',
  'Legacy Modernization': 'Amzur modernizes the systems these roles are for, as a project.',
  'Process Automation': 'Amzur automates the work these roles are for, as a project.',
};

// What Amzur offers for a project need (an RFP, a request, an announcement), by service line.
const PROJECT_OFFER: Record<string, string> = {
  'Application Development': 'Amzur designs and builds the application as a project, from first release to ongoing support.',
  Solution: 'Amzur designs and builds the platform or integration work as a project.',
  AI: 'Amzur builds and deploys the AI solution, from a first proof of concept to production.',
  ERP: 'Amzur implements, integrates or supports their NetSuite / ERP.',
  Cloud: 'Amzur moves, runs and supports their cloud and IT infrastructure as a managed service.',
  'Legacy Modernization': 'Amzur modernizes the old systems in phases, without stopping the business.',
  'Process Automation': 'Amzur automates the manual processes behind it.',
  Extended: 'a dedicated Amzur team working alongside theirs.',
  Offshore: 'a dedicated Amzur team working from another country alongside theirs.',
  Staffing: 'vetted technical professionals (Salesforce, ServiceNow, Microsoft Fabric, Java, .NET, Python, React, Node.js, mobile, AI / LLM, QA, data, DevOps, AWS / Azure, BA / PM) placed in the roles they need, on contract or contract-to-hire.',
};

const B = ({ children }: { children: ReactNode }) => <span className="font-medium">{children}</span>;

const shortDate = (iso?: string | null) => {
  if (!iso) return null;
  const date = new Date(iso);
  return isNaN(date.getTime()) ? null : date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
};
const clip = (text: string, max = 140) => (text.length > max ? `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : text);
const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
const firstPlace = (location?: string | null) => (location ? String(location).split(/;\s*/)[0].trim() : '');

/** The box itself: shared with FundedNeed. */
export function WhyLeadBox({ why, service, offer, title = 'Why this is an opportunity' }: { why: ReactNode; service?: string | null; offer?: string | null; title?: string }) {
  return (
    <div className="mt-4 rounded-md border border-blue-100 bg-blue-50/60 px-4 py-3 text-sm leading-relaxed text-gray-800">
      <p className="font-medium text-gray-900">{title}</p>
      <p className="mt-1">{why}</p>
      {service && (
        <p className="mt-2">
          <span className="font-medium text-gray-900">What to offer: {service}</span>
          {offer ? `, ${offer}` : '.'}
        </p>
      )}
    </div>
  );
}

export type LeadKind = 'inbound' | 'rfp' | 'job' | 'linkedin' | 'announcement';

/** Why this lead, for every kind but funded companies. Null when there is nothing honest to say. */
export default function WhyLead({ lead, kind, teamView = false }: { lead: any; kind: LeadKind; teamView?: boolean }) {
  const s = lead.signals || {};
  const company: string = lead.companyName || 'The company';
  const lob: string = lead.lob || '';
  const service = lob ? lobLabel(lob) : null;
  const roles: number | null = typeof s.openItRoles?.itRoles === 'number' ? s.openItRoles.itRoles : null;
  const headline: string = String(s.requirement?.headline || s.sourceTitle || lead.intentSignal || '').trim();
  const place = firstPlace(s.location);
  let why: ReactNode = null;
  let offer: string | null = (lob && PROJECT_OFFER[lob]) || null;
  let title: string | undefined;

  if (kind === 'inbound') {
    if (lead.enquiry && lead.enquiry.status && lead.enquiry.status !== 'genuine') return null;
    const name = String(s.inbound?.name || '').trim();
    const cameFrom = (s.requirement?.facts || []).find((f: any) => f.label === 'Came from')?.value;
    why = (
      <>
        {name ? `${name} from ${company}` : company} <B>contacted Amzur through the website</B>
        {cameFrom ? ` (came from ${cameFrom})` : ''}. They came to Amzur first, so a fast reply matters: answer within a few hours,
        before they contact other providers.
      </>
    );
  } else if (kind === 'rfp') {
    const due = shortDate(s.rfp?.deadline || s.rfp?.detectedDeadline);
    why = (
      <>
        {company} has <B>an open call for vendors</B>
        {headline ? <>: &ldquo;{clip(headline)}&rdquo;</> : ''}
        {due ? (
          <>
            , with responses due <B>{due}</B>
          </>
        ) : null}
        .{' '}
        {s.vendorStatus === 'open'
          ? 'No provider has been chosen yet, so Amzur can still respond.'
          : s.vendorStatus === 'review'
            ? 'It isn’t clear yet whether a provider has already been chosen: check the source before preparing a response.'
            : 'Check the source for how to respond and that Amzur qualifies before preparing a response.'}
      </>
    );
  } else if (kind === 'linkedin') {
    const post = s.linkedinPost || {};
    if (post.isRequest === false || post.removed) return null;
    const author = String((typeof s.author === 'string' ? s.author : s.author?.name) || post.author || '').trim() || company;
    why = (
      <>
        {author} <B>asked publicly on LinkedIn for a provider</B>
        {lead.intentSignal ? ` (${String(lead.intentSignal).replace(/^Asked on LinkedIn for\s*/i, '').trim()})` : ''}
        {shortDate(s.postedAt) ? ` on ${shortDate(s.postedAt)}` : ''}. They are still choosing, so a useful reply now puts Amzur among
        the first options they consider.
      </>
    );
  } else if (kind === 'job') {
    const role = headline.replace(/^Hiring\s+/i, '').replace(/\s*[-–|(].*$/, '').trim();
    const others = roles !== null && roles >= 2 ? `, one of ${roles} open IT roles` : '';
    offer = (lob && HIRING_OFFER[lob]) || offer;
    if (s.netsuiteHiring) {
      why = (
        <>
          {company} is <B>hiring {role ? `${article(role)} ${role}` : 'for NetSuite'}</B>
          {place ? ` in ${place}` : ''}. A NetSuite hire means NetSuite work is planned or under way. It is a possible need, not a
          confirmed buyer, so start by asking what the role will work on.
        </>
      );
      offer = 'Amzur covers the NetSuite work while they recruit, or takes it on as a managed service.';
    } else if (s.outsideTeam?.quote) {
      // Their own job ad names outside developers (api lib/outsideTeam.js, 2026-12-14).
      // Listed under "Use offshore teams", not as an open need (user, 2026-12-15).
      const ownStaffPossible = s.outsideTeam.kind !== 'vendor';
      title = 'Why this company is listed';
      why = (
        <>
          {company} <B>{ownStaffPossible ? 'works with an offshore team' : 'already uses outside developers'}</B>. The job ad for its{' '}
          {s.outsideTeam.jobTitle || role || 'IT role'} says: &ldquo;{String(s.outsideTeam.quote).replace(/[.;,]+$/, '')}&rdquo;.{' '}
          <B>No current need is stated</B>: the ad is for one role, not a request for a team. {' '}
          {ownStaffPossible
            ? 'It doesn’t say whether that team is a supplier or their own staff abroad, so ask that first.'
            : 'They probably have a supplier today, so ask what is working and where they would want more capacity.'}
          {s.outsideTeam.alsoInIndia ? ` The same job is also listed in India (${s.outsideTeam.alsoInIndia}), so ask if they plan their own team there.` : ''}
        </>
      );
      offer = 'introduce Amzur as an additional development partner for when they need more capacity (a relationship pitch, not a response to a request).';
    } else if (teamView && roles !== null) {
      // openItRoles.itLocations is a count; the places come from the roles themselves.
      const roleList: any[] = Array.isArray(s.openItRoles?.roles) ? s.openItRoles.roles : [];
      const hiringIn = [...new Set(roleList.map((r) => String(r?.location || '').trim()).filter(Boolean))].slice(0, 3);
      why = (
        <>
          {company} is <B>hiring {roles} IT roles</B>
          {hiringIn.length ? ` (hiring in ${hiringIn.join(', ')})` : ''}. Hiring that many people one by one takes months, and the
          work waits until each seat is filled.
        </>
      );
    } else {
      why = (
        <>
          {company} is <B>hiring {role ? `${article(role)} ${role}` : 'technical staff'}</B>
          {place ? ` in ${place}` : ''}
          {others}. A hire means work they don’t have the people for yet, and Amzur can take that work on sooner than recruiting.
        </>
      );
    }
  } else {
    if (!headline) return null;
    const publisher = (s.requirement?.facts || []).find((f: any) => f.label === 'Published by')?.value;
    const when = shortDate(s.postedAt);
    why = (
      <>
        {company} <B>announced</B>: &ldquo;{clip(headline)}&rdquo;
        {[publisher, when].filter(Boolean).length ? ` (${[publisher, when].filter(Boolean).join(', ')})` : ''}. Plans like this
        usually turn into technology work. It is a signal, not a request, so first confirm the scope and whether a provider is
        already involved.
      </>
    );
  }

  return <WhyLeadBox why={why} service={service} offer={offer} title={title} />;
}
