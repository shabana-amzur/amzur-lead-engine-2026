'use client';

import { use } from 'react';
import useSWR from 'swr';
import { apolloAPI, leadsAPI } from '@/lib/api';
import { lobLabel, serviceBadge, serviceLabel } from '@/lib/lobs';
import { industryBadge, isPriorityIndustry } from '@/lib/industries';
import { isInboundLead, isLinkedInLead, leadSource } from '@/lib/sources';
import { regionLabel } from '@/lib/regions';
import { addProofPoint, buildBrief, buildTimeline } from '@/lib/leadBrief';
import { matchCaseStudies } from '@/lib/caseStudies';
import LeadActionBar from '@/components/LeadActionBar';
import { scoreTone } from '@/lib/scoreTone';
import VerifiedCheckbox from '@/components/VerifiedCheckbox';
import NotRelevantCheckbox from '@/components/NotRelevantCheckbox';
import RfpFeeTag, { RfpFeeReason } from '@/components/RfpFeeTag';
import RfpPanel from '@/components/RfpPanel';
import OpenItRoles from '@/components/OpenItRoles';
import FundedNeed from '@/components/FundedNeed';
import WhyLead from '@/components/WhyLead';
import LongText, { isLongText } from '@/components/LongText';
import NewJobs from '@/components/NewJobs';
import StaffingNeed from '@/components/StaffingNeed';
import { theirHeading, theirVoice } from '@/lib/theirVoice';
import { isFdeRole } from '@/lib/rolePitch';
import NetSuiteHiringPanel from '@/components/NetSuiteHiringPanel';
import { CaseStudyMatch, OutreachSequence, WhyNowTimeline } from '@/components/LeadPanels';
import ApolloContacts, { ApolloCompanyButton } from '@/components/ApolloContacts';
import CompanyIntelligence from '@/components/CompanyIntelligence';
import TechStackProfile, { TechStackSummary } from '@/components/TechStack';
import IndiaPresence from '@/components/IndiaPresence';
import LinkedInAuthor from '@/components/LinkedInAuthor';
import PostSnapshot from '@/components/PostSnapshot';
import { InboundContact, InboundJourney, InboundSummary, cameFromLabel, deviceLabel } from '@/components/InboundPanels';
import Icon from '@/components/SidebarIcon';
import FitNote from '@/components/EligibilityPanel';
import { SalesLeadView } from '@/components/SalesLeads';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

// The lead page's tabs (2026-12-06): a short Overview, the rest one click away.
// NetSuite / ERP project status colours: a confirmed or open need stands out; a hire or a hunch doesn't.
const ERP_STATUS_TONE: Record<string, string> = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Announced: 'bg-blue-50 text-blue-700 border-blue-200',
  Hiring: 'bg-amber-50 text-amber-800 border-amber-200',
  Unconfirmed: 'bg-gray-50 text-gray-600 border-gray-200',
};

// Tab order (user, 2026-12-08): what they need (with the ICP check and who to
// contact beside it), can Amzur apply, company intelligence, India presence,
// approach, source.
const TABS = [
  { id: 'overview', label: 'What they need' },
  { id: 'company', label: 'Company intelligence' },
  { id: 'tech', label: 'Technology profile' },
  { id: 'india', label: 'India presence' },
  { id: 'approach', label: 'Approach' },
  { id: 'source', label: 'Source' },
] as const;
type TabId = (typeof TABS)[number]['id'];

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="text-xs px-2 py-1 rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
    >
      {copied ? '✓ Copied' : label}
    </button>
  );
}

// Technologies worth surfacing when they appear in the source text.
const TECH_KEYWORDS = [
  'AWS', 'Azure', 'GCP', 'Google Cloud', 'Kubernetes', 'Docker', 'Terraform', 'Ansible', 'CI/CD', 'GitHub Actions',
  'Jenkins', 'Datadog', 'Prometheus', 'NetSuite', 'SuiteScript', 'Oracle', 'SAP', 'Salesforce', 'UiPath',
  'Automation Anywhere', 'RPA', 'COBOL', 'Mainframe', '.NET', 'C#', 'Java', 'Python', 'Go', 'Node.js', 'TypeScript',
  'React', 'PostgreSQL', 'Snowflake', 'AI agents', 'LLM',
];

// Phrases typical of companies selling services or products rather than buying.
const NON_PROSPECT_EMAIL_DOMAINS = /(greenhouse\.io|lever\.co|businesswire\.com|prnewswire\.com|techcrunch\.com|sam\.gov|^jobs\.|^careers\.)/i;

const linkedInPeople = (role: string, company: string) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${role} ${company}`)}`;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

// The text under the headline without the headline itself: news and tender
// leads often have only the headline as their "summary", and a LinkedIn
// post's text starts with the question used as the headline. Returns null
// when nothing meaningful is left.
// Job posts name the role inside a sentence ("looking for a Senior QA Engineer to
// join"): inSentence keeps it there (2026-12-14).
function withoutHeadline(text: string | null | undefined, headline: string | null | undefined, inSentence = false): string | null {
  // LinkedIn page chrome such as "Mehul Patel | 37 comments".
  let body = (text || '').replace(/^[^|]{0,60}\|\s*\d+\s+comments?\s*/i, '').trim();
  if (!body) return null;
  const head = (headline || '').trim();
  const clipped = /(…|\.\.\.)$/.test(head);
  const words = head.replace(/(…|\.\.\.)$/, '').match(/[a-z0-9]+/gi) || [];
  if (clipped) words.pop(); // the last word of a clipped headline may be cut
  if (words.length >= 3) {
    // The headline wherever it appears, whatever punctuation or spacing sits between its words.
    const pattern = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^a-z0-9]+'), 'i');
    const match = body.match(pattern);
    const partOfSentence =
      !!match && inSentence && (/(^|\s)[a-z][\w-]*\s*$/.test(body.slice(0, match.index)) || /^\s*[a-z]/.test(body.slice((match.index || 0) + match[0].length)));
    if (match && match.index !== undefined && !partOfSentence) {
      body = `${body.slice(0, match.index)} ${body.slice(match.index + match[0].length)}`;
    }
  }
  body = body
    .replace(/\s+/g, ' ')
    .replace(/^[^a-z0-9“"(]+/i, '')
    .trim();
  return body.length >= 25 ? body : null;
}

// "3 days ago", "5 months ago", "2 years ago".
function timeAgo(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30.4);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}

export default function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);

  const { data, error, mutate } = useSWR(`/api/leads/${id}`, () => leadsAPI.getById(id));
  // Website enquiries open in a short view; the full analysis is one click away.
  const [showFullInbound, setShowFullInbound] = useState(false);
  // ?view=full (set by "Show full analysis") keeps the full view on refresh or in a shared link.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'full') setShowFullInbound(true);
  }, []);
  // The open tab is kept in the address (#approach), so a refresh or a shared link opens it.
  const [tab, setTab] = useState<TabId>('overview');
  useEffect(() => {
    const fromHash = window.location.hash.slice(1);
    if (TABS.some((t) => t.id === fromHash)) setTab(fromHash as TabId);
  }, []);
  // The full header card scrolls away; once it is out of view a one-row summary pins above the tabs
  // (user, 2026-12-11: the pinned full card took ~70% of the screen), and only after 2-3 more scrolls
  // (user: "sticky only after 2-3 scrolls"): about 300px past the card's bottom edge, a mouse wheel notch being ~100px.
  const [headerCard, setHeaderCard] = useState<HTMLDivElement | null>(null);
  const [headerGone, setHeaderGone] = useState(false);
  useEffect(() => {
    if (!headerCard) return;
    const observer = new IntersectionObserver(([entry]) => {
      setHeaderGone(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    }, { rootMargin: '300px 0px 0px 0px' });
    observer.observe(headerCard);
    return () => observer.disconnect();
  }, [headerCard]);
  const selectTab = (id: TabId) => {
    setTab(id);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${id === 'overview' ? '' : `#${id}`}`);
  };
  const openFullInbound = () => {
    setShowFullInbound(true);
    window.history.replaceState(null, '', `${window.location.pathname}?view=full`);
    window.scrollTo(0, 0);
  };

  // LinkedIn leads: read the full public post once (free) for a detailed
  // "What they need"; older leads only have the search snippet.
  const linkedinTried = useRef(false);
  useEffect(() => {
    const lead = data?.lead;
    // Not read yet, or unreadable last time (the API retries after an hour).
    const post = lead?.signals?.linkedinPost;
    if (!lead || lead.signals?.leadType !== 'linkedin_post' || (post && !post.unreadable) || linkedinTried.current) return;
    linkedinTried.current = true;
    apolloAPI
      .linkedinRefresh(lead.id)
      .then(() => mutate())
      .catch(() => {});
  }, [data, mutate]);

  const backButton = (
    <button
      onClick={() => {
        // Came from the dashboard in this tab: go back to that exact view
        // (filters and scroll are restored). Opened directly: open the dashboard.
        let cameFromDashboard = false;
        try {
          cameFromDashboard = sessionStorage.getItem('lead-engine:came-from-dashboard') === '1';
        } catch {
          // storage unavailable
        }
        if (cameFromDashboard && window.history.length > 1) router.back();
        else router.push('/dashboard');
      }}
      className="text-sm text-gray-600 hover:text-gray-900 font-medium"
    >
      ← Back to Dashboard
    </button>
  );

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-4">
        <p className="text-red-600">Lead details are currently unavailable.</p>
        {backButton}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-500">Loading lead details…</div>
      </div>
    );
  }

  const lead = data.lead;
  // Leads the sales team added after a meeting have their own, simpler page (2026-12-15).
  if (lead.signals?.leadType === 'sales_meeting') return <SalesLeadView lead={lead} onChange={() => mutate()} />;
  const signals = lead.signals || {};
  const context: string = signals.searchContext || '';
  // Google News links (news.google.com/rss/articles/...) are redirects that
  // often end in a 404 in the browser (Montauk Renewables, 2026-12-07): open
  // the publisher's own article, looked up after the scan (signals.articleUrl,
  // api lib/newsArticle.js); until then, or when none was found, a search for
  // the exact headline and publisher.
  const googleNewsLink = /^https?:\/\/news\.google\.com\//i.test(signals.tavilyUrl || '') && !signals.articleUrl;
  const newsPublisher = (String(lead.source || '').match(/\(([^()]+)\)\s*$/) || [])[1];
  const sourceUrl: string | undefined = signals.articleUrl
    ? signals.articleUrl
    : googleNewsLink && signals.sourceTitle
      ? `https://www.google.com/search?q=${encodeURIComponent(`"${signals.sourceTitle}"${newsPublisher && newsPublisher !== 'Google News' ? ` ${newsPublisher}` : ''}`)}`
      : signals.tavilyUrl;
  const source = leadSource(lead);
  const company: string = lead.companyName;
  const fromLinkedIn = isLinkedInLead(lead);
  const fromWebsite = isInboundLead(lead);
  // The company is known (not a LinkedIn author, nor a website enquiry from a personal email address).
  const companyKnown = !fromLinkedIn && !(fromWebsite && !signals.inbound?.businessEmail && !signals.inbound?.company);
  // India presence is checked for companies found by the scan, not LinkedIn authors or website enquiries.
  const showIndia = companyKnown && !fromLinkedIn && !fromWebsite;
  // Company profile looked up by the API (description, official website, LinkedIn page).
  const profile: {
    description?: string | null;
    website?: string | null;
    linkedinUrl?: string | null;
    headquarters?: string | null;
    linkedinIndustry?: string | null;
    employees?: number | null;
    founded?: string | null;
  } | null = signals.company || null;
  const companyLinkedIn = profile?.linkedinUrl || null;
  const officialWebsite = profile?.website || null;
  const authorProfileUrl: string | undefined = signals.authorProfileUrl || undefined;
  const postedAt: string | undefined = signals.postedAt || undefined;
  const postedAtSource: string | undefined = signals.postedAtSource || undefined;
  const postedDaysAgo = postedAt ? (Date.now() - new Date(postedAt).getTime()) / 86400000 : null;

  // The requirement as read from the source itself (job posting, press release, post).
  const requirement: {
    kind?: string;
    headline?: string | null;
    facts?: { label: string; value: string }[];
    summary?: string | null;
    sections?: { title: string; bullets: string[] }[];
    stack?: string[];
  } | null = signals.requirement || null;
  const requirementText = requirement
    ? [requirement.headline, requirement.summary, ...(requirement.sections || []).flatMap((section) => section.bullets)].join(' ')
    : '';

  // What they need: the text under the headline, without repeating it.
  const needHeadline = requirement?.headline || lead.intentSignal || '';
  // The team is working on the lead (api lib/followUp.js isWorkedOn): it stays when its post is deleted.
  const flow = signals.workflow || {};
  const workedOn = !!(flow.verified || flow.emailSent || flow.callScheduled || flow.leadStatus || ['contacted', 'replied', 'meeting', 'won'].includes(flow.status));
  const teamFdeRoles = (signals.openItRoles?.roles || []).filter((role: { title?: string }) => isFdeRole(role?.title || '')).length;
  // Extended Team job leads: the need is the company's open IT roles, each with
  // its tech stack, not the one job the lead was found through (user, 2026-12-07).
  const teamView =
    lead.lob === 'Extended' &&
    (!requirement?.kind || requirement.kind === 'job') &&
    typeof signals.openItRoles?.itRoles === 'number' &&
    signals.openItRoles.itRoles >= 2 &&
    (signals.openItRoles.roles || []).length > 0;
  // Funded companies: their own plain-language view (components/FundedNeed.tsx, 2026-12-08).
  const fundedView = requirement?.kind === 'funded';
  // Told from the outside: "our team" -> "their team" (lib/theirVoice.ts, 2026-12-14).
  const voice = { job: requirement?.kind === 'job' || (!requirement?.kind && signals.leadType !== 'linkedin_post') };
  // Written by the requirement agent from the source (api lib/requirementAgent.js,
  // run in chat): replaces the paragraph copied from the page.
  const writtenNeed: {
    service?: string | null;
    serviceReason?: string | null;
    description?: string;
    scope?: string[];
    detail?: string;
    previousLob?: string;
    by?: string;
  } | null = signals.requirementBrief?.description ? signals.requirementBrief : null;
  // A whole post saved as the headline: shortened, in normal text (components/LongText.tsx).
  const longHeadline = !teamView && !fundedView && isLongText(needHeadline);
  const needSummary = theirVoice(withoutHeadline(requirement?.summary, needHeadline, requirement?.kind === 'job'), voice);
  // IT Staffing job leads: the offer and the vendor check in one box (components/StaffingNeed.tsx, 2026-12-14).
  const staffingView = lead.lob === 'Staffing' && requirement?.kind === 'job';
  // What they ask for comes first; the day-to-day duties open on a click.
  const needSections = (requirement?.sections || []).map((section) => ({
    ...section,
    title: staffingView && /^what they need$/i.test(section.title) ? 'Skills and experience they ask for' : theirHeading(section.title, voice),
    bullets: section.bullets.map((bullet) => theirVoice(bullet, voice) || bullet),
    collapsed: staffingView && /^what the role involves$/i.test(section.title),
  }));
  if (staffingView) needSections.sort((a, b) => Number(a.collapsed) - Number(b.collapsed));
  const needContext = needSummary ? null : theirVoice(withoutHeadline(context, needHeadline), voice);

  const techMentioned = TECH_KEYWORDS.filter((tech) => {
    const escaped = tech.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^A-Za-z])${escaped}([^A-Za-z]|$)`, 'i').test(`${requirementText} ${context}`);
  });

  const requirementLabel =
    {
      job: 'Job opening',
      press: 'Announcement',
      funded: 'Funded & hiring',
      linkedin: 'Asked on LinkedIn',
      inbound: 'Website enquiry',
      web: source.type,
    }[requirement?.kind || ''] || source.type;

  // Lead-specific fit analysis and approach, built from the source itself.
  const brief = buildBrief(lead);
  const timeline = buildTimeline(lead);
  const caseStudies = matchCaseStudies(lead, brief.context.themes);
  // The closest case study goes into the automatic follow-up email (2026-12-16).
  brief.sequence = addProofPoint(brief.sequence, caseStudies[0]?.study);
  const isRfp = brief.context.kind === 'rfp';
  const sourceLinkLabel = isRfp ? 'Read the full RFP' : `View the full ${source.type.toLowerCase().replace('linkedin', 'LinkedIn')}`;

  const emailDomain = (lead.outreachEmail || '').split('@')[1] || '';
  const reliableEmail = lead.outreachEmail && !NON_PROSPECT_EMAIL_DOMAINS.test(emailDomain);

  const actionLink = 'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50';


  if (fromWebsite && !showFullInbound) {
    return (
      <div className="min-h-screen bg-gray-50">
        <main className="max-w-6xl mx-auto px-4 py-4 sm:px-6 sm:py-6">
          <div className="mb-4">{backButton}</div>
          <InboundSummary lead={lead} reply={brief.message} onShowFull={openFullInbound} onChange={() => mutate()} />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="max-w-6xl mx-auto px-4 py-4 sm:px-6 sm:py-6">
        <div className="mb-3">{backButton}</div>
        {/* Header: who, what, where, and the team's actions (score, Verified, Not relevant) in one card. */}
        <div ref={setHeaderCard} className="bg-white border border-gray-200 rounded-lg mb-3">
          <div className="p-4 sm:p-6 pb-4 sm:pb-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold text-gray-900 break-words sm:text-2xl">{company}</h1>
              </div>
              {fromWebsite && (
                <p className="text-sm text-gray-600 mt-1">
                  Contacted Amzur through amzur.com{postedAt ? ` on ${formatDate(postedAt)}` : ''}, after arriving from{' '}
                  {cameFromLabel(signals.inbound?.firstTouch)}
                  {deviceLabel(signals.inbound?.device) ? `, on ${deviceLabel(signals.inbound?.device)}` : ''}. Reply within a few hours.
                </p>
              )}
              {fromLinkedIn && (
                <p className="text-sm text-gray-600 mt-1">
                  Asked on LinkedIn{postedAt ? ` on ${formatDate(postedAt)}` : ''}.
                  Their company isn&apos;t identified yet: check their profile.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 mt-2 text-sm">
                {/* The service, the specific amzur.com service and other services the need
                    calls for, visible on every tab (user, 2026-12-06). */}
                <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className={`px-2 py-0.5 rounded-md text-xs font-medium ${serviceBadge(lead)}`}>
                    {serviceLabel(lead)}
                  </span>
                  {lead.websiteService && lead.websiteService.name !== lead.recommendedService && (
                    <span className="text-xs font-medium text-purple-700" title={`amzur.com service: ${lead.websiteService.group} → ${lead.websiteService.name}`}>
                      {lead.websiteService.name}
                    </span>
                  )}
                  {(lead.secondaryServices || []).length > 0 && (
                    <span className="text-xs text-gray-600" title={lead.noItTeam || 'Other Amzur services the same need calls for'}>
                      also {(lead.secondaryServices || []).map((x: any) => x.name).join(', ')}
                    </span>
                  )}
                </span>
                {/* NetSuite / ERP leads: opportunity category and project status (api lib/netsuiteOpportunity.js, 2026-12-07). */}
                {lead.erpOpportunity && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-medium border ${ERP_STATUS_TONE[lead.erpOpportunity.status] || ERP_STATUS_TONE.Unconfirmed}`}
                    title={lead.erpOpportunity.reason}
                  >
                    {lead.erpOpportunity.category ? `${lead.erpOpportunity.category} · ` : ''}
                    {lead.erpOpportunity.status}
                  </span>
                )}
                <span className={`px-2 py-0.5 rounded-md text-xs font-medium ${industryBadge(lead.industry || 'Other')}`}>
                  {lead.industry || 'Other'}{isPriorityIndustry(lead.industry) && (
                    <span className="inline-flex items-center gap-0.5 ml-1">
                      <Icon name="star" className="w-3 h-3 fill-current" /> Priority
                    </span>
                  )}
                </span>
                <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-gray-100 text-gray-700">
                  {regionLabel(signals.geography || 'Unknown')}
                  {signals.location ? ` · ${signals.location}` : ''}
                </span>
                <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-gray-100 text-gray-700">
                  {source.type} · {source.where}
                </span>
                <span className="text-gray-500">
                  {postedAt ? `Posted ${formatDate(postedAt)} (${timeAgo(postedAt)})` : `Discovered ${formatDate(lead.discoveredAt)}`}
                </span>
                {/* RFPs / tenders: the submission deadline (set by hand, else read from the RFP page). */}
                {(() => {
                  const due = signals.rfp?.deadline || signals.rfp?.detectedDeadline;
                  if (!isRfp || !due) return null;
                  const days = Math.ceil((new Date(`${due}T23:59:59`).getTime() - Date.now()) / 86400000);
                  const tone = days < 0 ? 'bg-gray-100 text-gray-500 line-through' : days <= 7 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800';
                  return (
                    <span className={`px-2 py-0.5 rounded-md text-xs font-medium ${tone}`} title={signals.rfp?.deadline ? 'Deadline set by hand' : `Read from ${signals.rfp?.deadlineFrom || 'the source'}: please confirm`}>
                      Proposals due {formatDate(due)} · {days < 0 ? 'deadline passed' : days === 0 ? 'due today' : `${days} day${days === 1 ? '' : 's'} left`}
                    </span>
                  );
                })()}
                {/* RFPs: free to apply, a fee, or not confirmed; the reason is below (user, 2026-12-21). */}
                <RfpFeeTag lead={lead} />
              </div>
              <RfpFeeReason lead={lead} />
              {lead.erpOpportunity && <p className="text-xs text-gray-600 mt-1.5">{lead.erpOpportunity.reason}</p>}
              {/* NetSuite jobs / pages: does the company use NetSuite itself or sell NetSuite services? (api lib/netsuiteRelationship.js, 2026-12-07) */}
              {lead.netsuiteRelation && (
                <p className={`text-xs mt-1 ${lead.netsuiteRelation.relationship === 'end_user' ? 'text-gray-600' : 'text-amber-800'}`}>
                  <span className="font-medium">
                    {{ end_user: 'NetSuite end user', provider: 'Sells NetSuite / IT services', unverified: 'NetSuite use unverified' }[lead.netsuiteRelation.relationship as string]}
                  </span>{' '}
                  ({lead.netsuiteRelation.confidence} confidence): {lead.netsuiteRelation.reason}
                  {lead.netsuiteRelation.evidence && <span className="italic"> &ldquo;{lead.netsuiteRelation.evidence}&rdquo;</span>}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mt-4">
            {sourceUrl && (
              <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className={actionLink}>
                <Icon name="tender" className="w-3.5 h-3.5" /> {googleNewsLink && signals.sourceTitle ? 'Find' : 'View'} original {source.type.toLowerCase()}
              </a>
            )}
            {fromLinkedIn ? (
              <a
                href={authorProfileUrl || `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(company)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={actionLink}
              >
                <Icon name="user" className="w-3.5 h-3.5" /> Author&apos;s LinkedIn profile
              </a>
            ) : (
              <a
                href={companyLinkedIn || `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(company)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={actionLink}
              >
                <Icon name="briefcase" className="w-3.5 h-3.5" /> {companyLinkedIn ? 'LinkedIn page' : 'Find on LinkedIn'}
              </a>
            )}
            {!fromLinkedIn && officialWebsite && (
              <a href={officialWebsite} target="_blank" rel="noopener noreferrer" className={actionLink}>
                <Icon name="globe" className="w-3.5 h-3.5" /> Website
              </a>
            )}
            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(`"${company}"`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={actionLink}
            >
              <Icon name="search" className="w-3.5 h-3.5" /> Search the web
            </a>
            {!fromWebsite && (
            <a
              href={`https://news.google.com/search?q=${encodeURIComponent(`"${company}"`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={actionLink}
            >
              <Icon name="news" className="w-3.5 h-3.5" /> Recent news
            </a>
            )}
          </div>
          </div>
          <LeadActionBar lead={lead} onChange={() => mutate()} embedded />
        </div>

        {/* Tab bar: pinned while scrolling. Once the header card has scrolled away, a one-row summary of it
            (name, service, location, score, Verified / Not relevant) pins above the tabs on wider screens. */}
        <div className="sticky top-0 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 mb-4 bg-gray-50/95 backdrop-blur border-b border-gray-200">
          {headerGone && (
            <div className="hidden md:flex items-center gap-3 bg-white border border-gray-200 rounded-lg mt-2 px-3 py-2">
              <span className={`inline-flex shrink-0 items-center justify-center w-9 h-9 rounded-full text-sm font-semibold ${scoreTone(lead, 'solid')}`} title="Lead score / 100">
                {lead.leadScore}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate text-base font-semibold text-gray-900">{company}</span>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 min-w-0 overflow-hidden whitespace-nowrap text-xs">
                  <span className={`px-2 py-0.5 rounded-md font-medium ${serviceBadge(lead)}`}>{serviceLabel(lead)}</span>
                  {lead.erpOpportunity && (
                    <span className={`px-2 py-0.5 rounded-md font-medium border ${ERP_STATUS_TONE[lead.erpOpportunity.status] || ERP_STATUS_TONE.Unconfirmed}`}>
                      {lead.erpOpportunity.category ? `${lead.erpOpportunity.category} · ` : ''}{lead.erpOpportunity.status}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-md font-medium bg-gray-100 text-gray-700 truncate">
                    {regionLabel(signals.geography || 'Unknown')}{signals.location ? ` · ${signals.location}` : ''}
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 items-start gap-2">
                <VerifiedCheckbox lead={lead} onChange={() => mutate()} showLabel hideSignIn />
                <NotRelevantCheckbox lead={lead} onChange={() => mutate()} showLabel />
              </div>
            </div>
          )}
          <div className="flex items-center gap-3 overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
            <nav className="flex gap-1" aria-label="Lead sections">
              {TABS.filter((t) => (t.id !== 'company' || companyKnown || fromLinkedIn) && (t.id !== 'india' || showIndia) && (t.id !== 'tech' || !!(lead as any).companyStack)).map((t) => (
                <button
                  key={t.id}
                  onClick={() => selectTab(t.id)}
                  className={`whitespace-nowrap px-3 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                    tab === t.id ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                  aria-current={tab === t.id ? 'page' : undefined}
                >
                  {t.label}
                  {t.id === 'approach' && brief.risks.length > 0 && (
                    <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800" title="Watch-outs">{brief.risks.length}</span>
                  )}
                </button>
              ))}
            </nav>
          </div>
        </div>

        {/* What they need, with the ICP check and who to contact beside it. */}
        {tab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-4">
              {/* The "Review required: is this the right company?" box was removed (user, 2026-12-16). */}
              {signals.companyMatch?.detailsRemoved && (
                <div className="rounded-md border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
                  Company details are left out: the ones found were for a different company with the same name.
                </div>
              )}
              <NewJobs lead={lead} />
              <section className="bg-white border border-gray-200 rounded-lg p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">What they need</h2>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 font-medium">{teamView ? 'Open IT roles' : requirementLabel}</span>
                    {signals.netsuiteHiring && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-medium border border-amber-200">Hiring signal, not a confirmed requirement</span>
                    )}
                    {signals.vendorStatus === 'review' && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-medium border border-amber-200">
                        <span className="inline-flex items-center gap-1"><Icon name="warning" className="w-3 h-3" /> Review required</span>
                      </span>
                    )}
                    {signals.vendorStatus === 'open' && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium"><span className="inline-flex items-center gap-1"><Icon name="check" className="w-3 h-3" /> Open requirement</span></span>
                    )}
                    {signals.jobOpen === false && (
                      <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700 font-medium">
                        Posting closed{signals.jobClosedAt ? ` (${formatDate(signals.jobClosedAt)})` : ''}
                      </span>
                    )}
                  </div>
                </div>

                {fundedView ? (
                  <FundedNeed
                    company={lead.companyName}
                    lob={lead.lob}
                    funding={signals.funding}
                    facts={requirement?.facts}
                    sections={requirement?.sections}
                    itRoles={signals.openItRoles?.itRoles}
                    newsUrl={sourceUrl || signals.funding?.url}
                  />
                ) : longHeadline ? (
                  <LongText text={needHeadline} url={sourceUrl} urlLabel={sourceLinkLabel} />
                ) : (
                <h3 className="text-xl font-semibold text-gray-900">
                  {teamView
                    ? `Hiring ${signals.openItRoles.itRoles} IT roles${teamFdeRoles >= 2 ? `, ${teamFdeRoles} of them Forward Deployed Engineers` : ''}`
                    : requirement?.headline || lead.intentSignal || 'Requirement not recorded'}
                </h3>
                )}

                {fromLinkedIn && signals.linkedinPost?.removed && (workedOn ? (
                  <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span className="font-medium">This post has since been deleted on LinkedIn.</span> The team is following
                    up on this lead, so it stays.{' '}
                    {signals.postSnapshot?.id
                      ? 'The screenshot below was saved when the lead was verified.'
                      : 'No screenshot was saved before it was deleted: the text below is the copy saved when the lead was found.'}
                  </div>
                ) : (
                  <div className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
                    <span className="font-medium">This post has been deleted on LinkedIn.</span> It was found through a
                    search engine that still lists it, so the text below is from that cached copy. There is no post to
                    reply to: skip this lead. It will be removed in the next cleanup.
                  </div>
                ))}
                {fromLinkedIn && signals.postSnapshot?.id && <PostSnapshot leadId={lead.id} takenAt={signals.postSnapshot.takenAt} />}

                {fromLinkedIn && signals.linkedinPost?.isRequest === false && !signals.linkedinPost?.removed && (
                  <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span className="font-medium">Not a request for a provider.</span>{' '}
                    {{
                      'self-promotion': 'The author is advertising their own services.',
                      'rhetorical or second-hand': 'The author is commenting on requests (or quoting them), not making one.',
                      'job ad / recruiting': 'This is a job ad or recruiting post.',
                      'job ad (hiring in post URL)': 'This is a job ad or recruiting post.',
                      'not asking for a provider': 'The post doesn’t ask for a provider.',
                      'not asking for an Amzur service': 'The post asks for something Amzur doesn’t provide.',
                    }[String(signals.linkedinPost.notRequestReason)] || 'The full post doesn’t read like someone asking for a provider.'}{' '}
                    The post is shown below as written. Skip outreach unless you know otherwise.
                  </div>
                )}

                {signals.vendorStatus === 'review' && (
                  <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span className="font-medium">Review required:</span>{' '}
                    {signals.vendorCheck?.reason || 'Vendor selection status unclear'}. Check the source to confirm the company
                    hasn&apos;t already chosen a provider before reaching out.
                  </div>
                )}

                {!teamView && !fundedView && requirement?.facts && requirement.facts.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {requirement.facts.map((fact) => (
                      <span key={fact.label} className="text-xs px-2 py-1 rounded-md border border-gray-200 text-gray-700">
                        <span className="text-gray-400">{fact.label}:</span> {fact.value}
                      </span>
                    ))}
                  </div>
                )}

                {/* Technologies the job posting names; nothing when it names none. */}
                {!teamView && requirement?.kind === 'job' && (requirement.stack || []).length > 0 && (
                  <p className="mt-2 text-sm text-gray-700">
                    <span className="text-gray-400">Tech stack:</span> {(requirement.stack || []).join(', ')}
                  </p>
                )}

                {postedDaysAgo !== null && postedDaysAgo > 365 && (
                  <p className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 inline-block">
                    This was posted over a year ago: the need may already be met. Confirm it&apos;s still current.
                  </p>
                )}

                {/* Why this is an opportunity and what to offer, in plain words (components/WhyLead.tsx). */}
                {staffingView && <StaffingNeed lead={lead} onChange={() => mutate()} />}
                {!fundedView && !staffingView && <WhyLead lead={lead} kind={brief.context.kind} teamView={teamView} />}

                {teamView || fundedView ? null : writtenNeed ? (
                  <div className="mt-4">
                    <p className="text-gray-800 leading-relaxed">{writtenNeed.description}</p>
                    {(writtenNeed.scope || []).length > 0 && (
                      <ul className="mt-3 space-y-1.5 text-sm text-gray-700">
                        {(writtenNeed.scope || []).map((item) => (
                          <li key={item} className="flex gap-2">
                            <span className="text-gray-400 mt-0.5">•</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {writtenNeed.serviceReason && (
                      <p className="mt-3 text-sm text-gray-700">
                        <span className="font-medium">Service: {writtenNeed.service ? lobLabel(writtenNeed.service) : 'none Amzur offers'}.</span> {writtenNeed.serviceReason}
                        {writtenNeed.previousLob && writtenNeed.previousLob !== writtenNeed.service ? ` (The scan had filed it under ${lobLabel(writtenNeed.previousLob)}.)` : ''}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-gray-400">
                      Written by Claude from the source{writtenNeed.detail === 'thin' ? ' · the source gives little detail: read the full document' : ''}
                    </p>
                  </div>
                ) : needSummary ? (
                  <LongText text={needSummary} className="mt-4" />
                ) : needContext ? (
                  <div className="mt-4">
                    <p className="text-xs text-gray-400 mb-1">From the search result (may be partial):</p>
                    <p className="text-sm text-gray-700 leading-relaxed">{needContext}{context.length >= 500 ? '…' : ''}</p>
                  </div>
                ) : null}

                {(teamView || fundedView ? [] : needSections).map((section) => {
                  const list = (
                    <ul className="space-y-1.5 text-sm text-gray-700">
                      {section.bullets.map((bullet) => {
                        // "Lead & Sales Management: lead distribution, ..." -> bold label
                        const labelled = bullet.match(/^([A-Z][^:]{2,60}):\s+(.+)$/);
                        return (
                          <li key={bullet} className="flex gap-2">
                            <span className="text-gray-400 mt-0.5">•</span>
                            {labelled ? (
                              <span>
                                <span className="font-medium text-gray-900">{labelled[1]}:</span> {labelled[2]}
                              </span>
                            ) : (
                              <span>{bullet}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  );
                  return section.collapsed ? (
                    <details key={section.title} className="mt-4">
                      <summary className="cursor-pointer text-sm font-medium text-blue-700 hover:text-blue-900">{section.title}</summary>
                      <div className="mt-1.5">{list}</div>
                    </details>
                  ) : (
                    <div key={section.title} className="mt-4">
                      <h4 className="text-sm font-medium text-gray-700 mb-1.5">{section.title}</h4>
                      {list}
                    </div>
                  );
                })}

                {/* The source itself, right under what it asks for: the summary is
                    only an extract, so the full text is always one click away. */}
                {!teamView && !fundedView && !longHeadline && sourceUrl && ((requirement?.sections || []).length > 0 || writtenNeed || needSummary || needContext) && (
                  <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-medium text-blue-700 hover:text-blue-900">
                    {sourceLinkLabel} ↗
                  </a>
                )}

                {/* After the job's own description: the company's other open IT roles. */}
                {signals.openItRoles && typeof signals.openItRoles.itRoles === 'number' && <OpenItRoles counted={signals.openItRoles} lob={lead.lob} leadRole={requirement?.headline} region={signals.geography || 'Unknown'} team={teamView || fundedView} leadStack={requirement?.stack} brief={staffingView} threshold={signals.leadType === 'funded_hiring' ? 2 : ['Extended', 'Offshore'].includes(lead.lob || '') ? 3 : null} />}

                {fromLinkedIn && (requirement as any)?.hashtags?.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    {(requirement as any).hashtags.slice(0, 12).map((tag: string) => (
                      <span key={tag} className="text-xs px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                {!teamView && !(staffingView && (requirement?.stack || []).length > 0) && techMentioned.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-gray-500">Technologies:</span>
                    {techMentioned.map((tech) => (
                      <span key={tech} className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md text-xs font-medium">
                        {tech}
                      </span>
                    ))}
                  </div>
                )}

              </section>
              {/* The AI's one-line read and where the work happens (was the "Can Amzur apply?" tab, 2026-12-16). */}
              {!fromWebsite && <FitNote lead={lead} onChange={() => mutate()} />}
              {signals.netsuiteHiring && <NetSuiteHiringPanel hiring={signals.netsuiteHiring} />}

              {isRfp && <RfpPanel lead={lead} onChange={() => mutate()} />}

              {fromWebsite && <InboundJourney lead={lead} />}
            </div>
            <div className="space-y-4">
              {lead.icp && (
                <section className="bg-white border border-gray-200 rounded-lg p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">ICP check</h2>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                        lead.icp.status === 'match'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : lead.icp.status === 'outside'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-gray-50 text-gray-600 border border-gray-200'
                      }`}
                    >
                      {lead.icp.status === 'match' ? 'Matches ICP' : lead.icp.status === 'outside' ? 'Outside ICP' : 'Unverified'}
                    </span>
                  </div>
                  <dl className="space-y-3 text-sm">
                    {[
                      ['Size', lead.icp.sizeBand || '$5M–$200M revenue', lead.icp.checks?.size],
                      ['Maturity', 'Established, existing systems', lead.icp.checks?.maturity],
                      ['Role', lead.icp.roleBand || 'CTO / COO / CIO / VP Tech / Head of DT', lead.icp.checks?.role],
                    ].map(([label, target, check]: any) => (
                      <div key={label} className="flex gap-2">
                        <span
                          className={`mt-0.5 shrink-0 w-4 text-center ${
                            check?.status === 'match' ? 'text-emerald-600' : check?.status === 'outside' ? 'text-red-600' : 'text-gray-400'
                          }`}
                        >
                          {check?.status === 'match' ? <Icon name="check" className="w-4 h-4" /> : check?.status === 'outside' ? <Icon name="x" className="w-4 h-4" /> : '?'}
                        </span>
                        <div>
                          <dt className="text-gray-900 font-medium">
                            {label} <span className="text-gray-400 font-normal text-xs">· {target}</span>
                          </dt>
                          <dd className="text-gray-600 text-xs mt-0.5">{check?.reason}</dd>
                        </div>
                      </div>
                    ))}
                  </dl>
                  {companyKnown && <ApolloCompanyButton lead={lead} onChange={() => mutate()} />}
                </section>
              )}
              {/* What the company runs, and the legacy systems to pitch (2026-12-16). */}
              <TechStackSummary stack={(lead as any).companyStack} onOpen={() => selectTab('tech')} />
                <section className="bg-white border border-gray-200 rounded-lg p-5">
                  <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Who to contact</h2>
                  {fromWebsite && <InboundContact lead={lead} />}
                  {fromWebsite && (lead.signals?.apollo?.candidates || []).length > 0 && (
                    <div className="text-xs text-gray-400 mb-2">Others at {company}:</div>
                  )}
                  {companyKnown && (
                    <div className="mb-4 pb-4 border-b border-gray-100">
                      <ApolloContacts lead={lead} brief={brief} onChange={() => mutate()} />
                    </div>
                  )}
                  {fromLinkedIn && <LinkedInAuthor lead={lead} brief={brief} onChange={() => mutate()} />}
                  {companyKnown && <div className="text-xs text-gray-400 mb-2">Roles to target{(lead.signals?.apollo?.candidates || []).length ? ' if you need others' : ''}:</div>}
                  {companyKnown && (
                  <ul className="space-y-3">
                    {brief.contacts.map(({ role, why }) => (
                      <li key={role} className="text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-gray-900 font-medium">{role}</span>
                          {!fromLinkedIn && (
                            <a
                              href={linkedInPeople(role.replace(/ for .*$| of the .*$|\s*\/.*$/, ''), company)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:text-blue-800 shrink-0 text-xs mt-0.5"
                            >
                              Find →
                            </a>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5">{why}</div>
                      </li>
                    ))}
                  </ul>
                  )}
                  {!fromLinkedIn && !fromWebsite && (
                  <div className="mt-4 pt-3 border-t border-gray-100 text-sm">
                    <div className="text-gray-500 mb-1">Email</div>
                    {reliableEmail ? (
                      <>
                        <a href={`mailto:${lead.outreachEmail}`} className="text-blue-600 hover:text-blue-800 break-all">
                          {lead.outreachEmail}
                        </a>
                        <div className="text-xs text-gray-400 mt-0.5">Guessed general inbox, not verified</div>
                      </>
                    ) : (
                      <div className="text-gray-600">No reliable email yet. Use the LinkedIn links above.</div>
                    )}
                  </div>
                  )}
                </section>
            </div>
          </div>
        )}


        {/* Approach: how Amzur fits, the plan and the messages. */}
        {tab === 'approach' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-4">
              <section className="bg-white border border-gray-200 rounded-lg p-6">
                <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-1">How Amzur fits</h2>
                {/* The one place on the page for Amzur's fit (the separate fit box and
                    "Amzur fit:" line were removed 2026-12-06; the AI's read is the Overview's Fit note since 2026-12-16). */}
                <p className="text-sm text-gray-600 mb-1">
                  <span className="font-medium text-gray-900">{lead.recommendedService || serviceLabel(lead)}</span>
                  {lead.websiteService && lead.websiteService.name !== lead.recommendedService && (
                    <span className="text-purple-700" title={`amzur.com service: ${lead.websiteService.group}`}> · {lead.websiteService.name}</span>
                  )}
                  {(lead.secondaryServices || []).length > 0 && (
                    <span className="text-gray-500" title={lead.noItTeam || 'Other Amzur services the same need calls for'}>
                      {' '}· also {(lead.secondaryServices || []).map((x: any) => x.name).join(', ')}
                    </span>
                  )}
                </p>
                {lead.noItTeam && (lead.secondaryServices || []).length > 0 && <p className="text-xs text-gray-500 mb-1">{lead.noItTeam}</p>}
                <p className="text-xs text-gray-400 mb-4">Each need below is taken from the source and mapped to what Amzur delivers.</p>
                <div className="divide-y divide-gray-100 border border-gray-100 rounded-md">
                  {brief.rows.map((row) => (
                    <div key={row.need} className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4">
                      <div>
                        <div className="text-xs text-gray-400 uppercase tracking-wide mb-1">Their need</div>
                        <div className="font-medium text-gray-900">{row.need}</div>
                        {row.evidence && (
                          <blockquote className="mt-1.5 text-sm text-gray-600 border-l-2 border-gray-200 pl-2 italic">
                            “{row.evidence}”
                          </blockquote>
                        )}
                      </div>
                      <div>
                        <div className="text-xs text-gray-400 uppercase tracking-wide mb-1">Amzur delivers</div>
                        <div className="text-sm text-gray-800">{row.amzur}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {brief.angles.length > 0 && (
                  <div className="mt-5">
                    <h3 className="text-sm font-medium text-gray-700 mb-2">How to position Amzur</h3>
                    <ul className="space-y-2 text-sm text-gray-700">
                      {brief.angles.map((angle) => (
                        <li key={angle} className="flex gap-2">
                          <span className="text-emerald-600 mt-0.5"><Icon name="check" className="w-4 h-4" /></span>
                          <span>{angle}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {brief.incumbent && (
                  <div className="mt-5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span className="font-medium">Current vendor signal:</span> {brief.incumbent}
                  </div>
                )}

                <CaseStudyMatch matches={caseStudies} />
              </section>
              <section className="bg-white border border-gray-200 rounded-lg p-6">
                <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">Engagement plan</h2>
                <ol className="relative border-l border-gray-200 ml-3 space-y-5">
                  {brief.steps.map((step, index) => (
                    <li key={step.title} className="ml-6">
                      <span className="absolute -left-3 flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-semibold">
                        {index + 1}
                      </span>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-medium text-gray-900">{step.title}</h3>
                        <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">{step.when}</span>
                      </div>
                      <p className="text-sm text-gray-700 mt-1">{step.detail}</p>
                    </li>
                  ))}
                </ol>
              </section>
              <OutreachSequence brief={brief} draft={lead.signals?.outreachDraft} />
            </div>
            <div className="space-y-4">
              {brief.risks.length > 0 && (
                <section className="bg-white border border-gray-200 rounded-lg p-5">
                  <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Watch-outs</h2>
                  <ul className="space-y-2 text-sm text-gray-700">
                    {brief.risks.map((risk) => (
                      <li key={risk} className="flex gap-2">
                        <span className="text-amber-500">!</span>
                        <span>{risk}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section className="bg-white border border-gray-200 rounded-lg p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Questions to ask</h2>
                  <CopyButton text={brief.questions.map((q) => `- ${q}`).join('\n')} />
                </div>
                <ol className="space-y-2 text-sm text-gray-700 list-decimal list-inside">
                  {brief.questions.map((question) => (
                    <li key={question}>{question}</li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        )}

        {/* India presence: its own tab beside Approach (user, 2026-12-08), checked on request. */}
        {tab === 'india' && showIndia && <IndiaPresence lead={lead} onChange={() => mutate()} />}

        {/* Company: what we know about the organisation. */}
        {tab === 'company' && (
          <div className="space-y-4">
            {companyKnown && <CompanyIntelligence lead={lead} onChange={() => mutate()} showNews={!fromWebsite} />}
            {fromLinkedIn && (
              <section className="bg-white border border-gray-200 rounded-lg p-5">
                <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Company</h2>
                {signals.apollo?.author?.organization ? (
                  <p className="text-sm text-gray-800">
                    {signals.apollo.author.name || company} works at{' '}
                    <span className="font-medium">{signals.apollo.author.organization}</span>
                    {signals.apollo.author.title ? ` as ${signals.apollo.author.title}` : ''}.
                    <span className="block text-xs text-gray-400 mt-1">From Apollo, matched by their LinkedIn profile.</span>
                  </p>
                ) : (
                  <p className="text-sm text-gray-600">
                    Not identified yet. Reveal the author&apos;s email above to see their title and employer, or open their LinkedIn profile.
                  </p>
                )}
              </section>
            )}
          </div>
        )}

        {/* Source: where and when it was found, and the timeline. */}
        {tab === 'tech' && <TechStackProfile stack={(lead as any).companyStack} company={company} />}

        {tab === 'source' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-4">
              <section className="bg-white border border-gray-200 rounded-lg p-6">
                <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Where we found this</h2>
                <dl className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-x-4 gap-y-3 text-sm">
                  <dt className="text-gray-500">Discovery link</dt>
                  <dd>
                    {sourceUrl ? (
                      <a
                        href={sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:text-blue-800 break-all"
                      >
                        {sourceUrl} ↗
                      </a>
                    ) : (
                      <span className="text-gray-500">Not recorded</span>
                    )}
                  </dd>

                  <dt className="text-gray-500">Source</dt>
                  <dd className="text-gray-900">{source.type} on {source.where}</dd>

                  <dt className="text-gray-500">Posted online</dt>
                  <dd>
                    {postedAt ? (
                      <>
                        <span className="text-gray-900 font-medium">{formatDate(postedAt)}</span>
                        <span className="text-gray-500"> · {timeAgo(postedAt)}</span>
                        {postedAtSource && <div className="text-xs text-gray-400 mt-0.5">Date from {postedAtSource}</div>}
                        {postedDaysAgo !== null && postedDaysAgo > 365 && (
                          <div className="mt-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 inline-block">
                            Over a year old: the need may already be met. Confirm it&apos;s still current.
                          </div>
                        )}
                        {postedDaysAgo !== null && postedDaysAgo > 90 && postedDaysAgo <= 365 && source.type === 'Job posting' && (
                          <div className="mt-1 text-xs text-gray-500">
                            Posted over 3 months ago: the role may be filled. Check the link is still live.
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="text-gray-500">
                        {signals.postedAtChecked ? 'The source doesn’t publish a date' : 'Not looked up yet'}
                      </span>
                    )}
                  </dd>

                  <dt className="text-gray-500">Found by Lead Discovery Engine</dt>
                  <dd className="text-gray-900">{new Date(lead.discoveredAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</dd>

                  <dt className="text-gray-500">Found by search</dt>
                  <dd className="text-gray-700 font-mono text-xs break-words">{(lead.source || '').replace(/ \(Tavily\)$/, '') || 'Unknown'}</dd>

                  <dt className="text-gray-500">Data source</dt>
                  <dd className="text-gray-900">{signals.dataSource || 'Unknown'}</dd>
                </dl>
              </section>
            </div>
            <div className="space-y-4">
              <WhyNowTimeline events={timeline} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
