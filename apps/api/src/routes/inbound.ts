// Inbound: people who come to amzur.com.
//
//   GET  /api/inbound/tracker.js        The script amzur.com loads (one Google Tag Manager tag)
//   POST /api/inbound/event             A page view, or time spent / scroll depth on it
//   POST /api/inbound/form              A contact-form fill: becomes (or updates) an inbound lead
//   GET  /api/inbound/visitors          Recent visitors for the dashboard's Website visitors view
//   GET  /api/inbound/leads/:id/journey The pages an inbound lead read, in order
//   GET  /api/inbound/visitors/:visitorId/people  People at the visitor's company
//                                       whose role fits the pages they read (free Apollo search)
//   POST /api/inbound/visitors/:visitorId/people/:personId/reveal  Their email and
//                                       LinkedIn profile (1 Apollo credit when found)
//
// Events arrive from visitors' browsers as text/plain JSON (navigator.sendBeacon),
// so no CORS preflight is needed. Only pages on INBOUND_ALLOWED_HOSTS
// (default amzur.com) are accepted. No IP address is stored: the visitor's
// country and city come from the hosting provider's location headers, and the
// company they browse from is looked up from the IP and only the company kept
// (lib/visitorCompany.js).
import express, { Router, Request, Response } from 'express';
import prisma from '../lib/prisma';
import { trackerScript } from '../lib/trackerScript';
import { inferLob, matchLob, classifyIndustry, LOB_SERVICES } from '../services/discoveryEngine.js';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const inbound = require('../lib/inbound');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const visitorCompany = require('../lib/visitorCompany');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { VISIT_DAYS } = require('../lib/visitRetention');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { contactIntent } = require('../lib/askIntent');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const apollo = require('../lib/apollo');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const usageLimit = require('../lib/usageLimit');
import { signedInUser } from '../lib/signedInUser';

const router = Router();
router.use(express.text({ type: 'text/plain', limit: '64kb' }));

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime|monitor|preview|facebookexternalhit|linkedinbot|embedly/i;
const ID = /^[A-Za-z0-9_-]{8,64}$/;

function body(req: Request): any {
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body || {};
}

const header = (req: Request, name: string) => {
  const value = req.headers[name];
  return (Array.isArray(value) ? value[0] : value) || '';
};

// Visitor's location from Vercel's edge headers (nothing locally).
function locationOf(req: Request) {
  const country = header(req, 'x-vercel-ip-country').toUpperCase() || null;
  let city: string | null = header(req, 'x-vercel-ip-city') || null;
  try {
    city = city ? decodeURIComponent(city) : null;
  } catch {
    // keep as is
  }
  return { country, city };
}

const pathOf = (url: string) => {
  try {
    const u = new URL(url);
    return u.pathname || '/';
  } catch {
    return '/';
  }
};

// Small per-instance limit on form posts from one address (spam guard).
const formHits = new Map<string, number[]>();
function tooManyForms(req: Request) {
  const key = header(req, 'x-forwarded-for').split(',')[0].trim() || req.ip || 'unknown';
  const now = Date.now();
  const recent = (formHits.get(key) || []).filter((t) => now - t < 3600000);
  recent.push(now);
  formHits.set(key, recent);
  return recent.length > 10;
}

// ---- tracker script ----
router.get('/tracker.js', (req: Request, res: Response) => {
  const proto = header(req, 'x-forwarded-proto') || req.protocol;
  const apiBase = process.env.PUBLIC_API_URL || `${proto}://${req.get('host')}`;
  res.set('Content-Type', 'application/javascript; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  // helmet defaults to same-origin; amzur.com must be able to load this.
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.send(trackerScript(apiBase));
});

/** The Google Ads keyword that brought this visitor, from any of their visits. */
async function adKeywordOf(visitorId: string): Promise<string | null> {
  const visit = await prisma.webVisit.findFirst({ where: { visitorId, term: { not: null } }, orderBy: { createdAt: 'asc' }, select: { term: true } });
  return visit?.term || null;
}

/**
 * The organisation this visitor browses from: reused from their visits in the
 * last week, else looked up from the IP address (which is not stored).
 */
const ORG_REUSE_MS = 7 * 86400000;
async function organisationFor(visitorId: string, req: Request): Promise<{ orgName?: string | null; orgDomain?: string | null; orgType?: string | null }> {
  const known = await prisma.webVisit.findFirst({
    where: { visitorId, orgType: { not: null }, createdAt: { gte: new Date(Date.now() - ORG_REUSE_MS) } },
    orderBy: { createdAt: 'desc' },
    select: { orgName: true, orgDomain: true, orgType: true },
  });
  if (known) return known;
  return (await visitorCompany.lookupOrganisation(visitorCompany.clientIp(req.headers))) || {};
}

// ---- page views ----
router.post('/event', async (req: Request, res: Response) => {
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  try {
    if (BOT.test(header(req, 'user-agent'))) return res.status(204).end();
    const event = body(req);
    if (!ID.test(event.viewId || '') || !ID.test(event.visitorId || '')) return res.status(204).end();

    if (event.type === 'engage') {
      await prisma.webVisit.updateMany({
        where: { id: event.viewId, visitorId: event.visitorId },
        data: {
          engagedSec: Math.max(0, Math.min(Number(event.engagedSec) || 0, 6 * 3600)),
          scrollPct: Math.max(0, Math.min(Number(event.scrollPct) || 0, 100)),
        },
      });
      return res.status(204).end();
    }

    if (event.type !== 'view' || !ID.test(event.sessionId || '') || !inbound.isAllowedPage(event.url)) {
      return res.status(204).end();
    }
    const where = inbound.classifySource({ referrer: event.referrer, utm: event.utm || {}, pageUrl: event.url });
    const { country, city } = locationOf(req);
    const { device, os, browser } = inbound.parseUserAgent(header(req, 'user-agent'));
    // A visitor who already filled in the form stays linked to their lead.
    const known = await prisma.webVisit.findFirst({ where: { visitorId: event.visitorId, leadId: { not: null } }, select: { leadId: true } });
    const org = await organisationFor(event.visitorId, req);
    await prisma.webVisit.create({
      data: {
        id: event.viewId,
        visitorId: event.visitorId,
        sessionId: event.sessionId,
        url: inbound.clip(event.url, 1000),
        path: inbound.clip(pathOf(event.url), 500),
        title: event.title ? inbound.clip(event.title, 300) : null,
        referrer: event.referrer ? inbound.clip(event.referrer, 1000) : null,
        source: where.source,
        medium: where.medium,
        campaign: where.campaign,
        term: where.term,
        orgName: org.orgName || null,
        orgDomain: org.orgDomain || null,
        orgType: org.orgType || null,
        country,
        city,
        device,
        os,
        browser,
        leadId: known?.leadId || null,
      },
    });
    res.status(204).end();
  } catch (error: any) {
    // Duplicate view ids (a resent beacon) are fine.
    if (error?.code !== 'P2002') console.error('Inbound event failed:', error?.message);
    res.status(204).end();
  }
});

// ---- form fills ----
router.post('/form', async (req: Request, res: Response) => {
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  try {
    if (BOT.test(header(req, 'user-agent'))) return res.status(204).end();
    if (tooManyForms(req)) return res.status(429).json({ error: 'Too many submissions' });
    const event = body(req);
    if (!inbound.isAllowedPage(event.pageUrl)) return res.status(400).json({ error: 'Page not allowed' });

    const fields = inbound.readFormFields(Array.isArray(event.fields) ? event.fields.slice(0, 40) : []);
    if (!inbound.EMAIL.test(fields.email)) return res.status(400).json({ error: 'A valid email is required' });

    const visitorId = ID.test(event.visitorId || '') ? event.visitorId : null;
    const { country, city } = locationOf(req);
    const device = inbound.parseUserAgent(header(req, 'user-agent'));
    const now = new Date();
    const submission = {
      at: now.toISOString(),
      message: fields.message || null,
      pageUrl: inbound.clip(event.pageUrl, 1000),
      pageTitle: event.pageTitle ? inbound.clip(event.pageTitle, 300) : null,
      formId: event.formId ? String(event.formId).slice(0, 40) : null,
      device,
    };

    // First touch: the visitor's earliest tracked page view, else what the browser kept.
    const firstVisit = visitorId
      ? await prisma.webVisit.findFirst({ where: { visitorId }, orderBy: { createdAt: 'asc' } })
      : null;
    const ft = event.firstTouch || {};
    const firstTouch = firstVisit
      ? {
          source: firstVisit.source,
          medium: firstVisit.medium,
          campaign: firstVisit.campaign,
          term: await adKeywordOf(visitorId!),
          referrer: firstVisit.referrer,
          landingPage: firstVisit.url,
          firstSeenAt: firstVisit.createdAt.toISOString(),
        }
      : {
          ...inbound.classifySource({ referrer: ft.referrer || event.referrer, utm: ft.utm || event.utm || {}, pageUrl: ft.landing || event.pageUrl }),
          referrer: ft.referrer || event.referrer || null,
          landingPage: ft.landing || event.pageUrl,
          firstSeenAt: ft.at || now.toISOString(),
        };
    const cameFrom = inbound.sourceLabel(firstTouch);

    // One lead per email address: a second enquiry is added to the same lead.
    const existing = await prisma.lead.findFirst({
      where: { signals: { path: ['inbound', 'email'], equals: fields.email } },
    });
    let leadId: string;

    if (existing) {
      const signals: any = existing.signals || {};
      const previous = signals.inbound || {};
      const message = fields.message || previous.message;
      leadId = existing.id;
      await prisma.lead.update({
        where: { id: existing.id },
        data: {
          signals: {
            ...signals,
            postedAt: now.toISOString(),
            inbound: {
              ...previous,
              name: fields.name || previous.name,
              phone: fields.phone || previous.phone,
              company: fields.company || previous.company,
              jobTitle: fields.jobTitle || previous.jobTitle,
              message,
              pageUrl: submission.pageUrl,
              submittedAt: submission.at,
              device,
              country: country || previous.country,
              city: city || previous.city,
              consentMarketing: !!event.consentMarketing || !!previous.consentMarketing,
              submissions: [...(previous.submissions || []), submission].slice(-20),
              visitorIds: [...new Set([...(previous.visitorIds || []), visitorId].filter(Boolean))].slice(-10),
            },
            requirement: {
              ...(signals.requirement || {}),
              headline: inbound.headlineFrom(message, signals.requirement?.headline),
              summary: message,
            },
          },
        },
      });
    } else {
      const domain = inbound.emailDomain(fields.email);
      const businessEmail = inbound.isBusinessEmail(fields.email);
      const company = fields.company || (businessEmail ? inbound.companyFromDomain(domain) : null);
      // The person's own words first: the form page's title ("IT Solutions and Cloud Services") isn't their need.
      // When their message names no service, the page's service is the best guess
      // ("NetSuite ERP Services in Kenya" -> ERP); else the old default.
      const text = `${fields.message} ${fields.company}`;
      // Someone asking Amzur for a job gets no service (decided 2026-12-02).
      const jobSeeker = inbound.assessEnquiry({ inbound: { email: fields.email, message: fields.message, company: fields.company } }).status === 'job_seeker';
      const lob = jobSeeker ? null : matchLob(text) || matchLob(submission.pageTitle || '') || inferLob(text);
      const industry = classifyIndustry(text, company || '');
      const region = inbound.regionOfCountry(country);
      const facts = [
        fields.name && { label: 'Name', value: fields.name },
        { label: 'Email', value: fields.email },
        fields.phone && { label: 'Phone', value: fields.phone },
        fields.jobTitle && { label: 'Title', value: fields.jobTitle },
        company && { label: 'Company', value: fields.company ? company : `${company} (from the email domain)` },
        { label: 'Came from', value: cameFrom },
        { label: 'Form on', value: submission.pageTitle || pathOf(submission.pageUrl) },
      ].filter(Boolean);
      const created = await prisma.lead.create({
        data: {
          companyName: company || fields.name || fields.email,
          industry,
          website: businessEmail ? `https://${domain}` : null,
          employees: null,
          revenue: null,
          hq: [city, country].filter(Boolean).join(', ') || null,
          lob,
          intentSignal: jobSeeker ? 'Job seeker: asked Amzur for a job' : contactIntent({ lob, message: fields.message, pageTitle: submission.pageTitle }),
          recommendedService: lob ? (LOB_SERVICES as Record<string, string>)[lob] : null,
          leadScore: 90,
          source: `amzur.com contact form (${cameFrom})`,
          outreachEmail: fields.email,
          signals: {
            leadType: 'inbound_form',
            dataSource: 'amzur.com',
            postedAt: submission.at,
            postedAtSource: 'Form submitted',
            postedAtChecked: true,
            requirementChecked: true,
            // A personal email gives nothing to look the company up by.
            companyChecked: !businessEmail,
            geography: region,
            location: [city, country].filter(Boolean).join(', ') || null,
            whyThisLead: ['Contacted Amzur through amzur.com', `Came from ${cameFrom}`],
            techStack: [],
            sourceTitle: submission.pageTitle,
            searchContext: inbound.clip(fields.message, 500),
            requirement: {
              kind: 'inbound',
              headline: inbound.headlineFrom(fields.message, 'Website enquiry'),
              summary: fields.message || null,
              facts,
              sections: [],
              from: 'amzur.com contact form',
            },
            ...(businessEmail ? { company: { website: `https://${domain}`, websiteSource: 'Work email domain' } } : {}),
            inbound: {
              name: fields.name || null,
              email: fields.email,
              phone: fields.phone || null,
              company: fields.company || null,
              jobTitle: fields.jobTitle || null,
              businessEmail,
              message: fields.message || null,
              pageUrl: submission.pageUrl,
              pageTitle: submission.pageTitle,
              formId: submission.formId,
              submittedAt: submission.at,
              consentMarketing: !!event.consentMarketing,
              country,
              city,
              device,
              firstTouch,
              submissions: [submission],
              visitorIds: visitorId ? [visitorId] : [],
            },
          },
        },
      });
      leadId = created.id;
      console.log(`📥 Inbound lead: ${created.companyName} (${cameFrom})`);
    }

    // Everything this visitor read before (and after) now shows on the lead.
    if (visitorId) await prisma.webVisit.updateMany({ where: { visitorId }, data: { leadId } });
    res.status(204).end();
  } catch (error: any) {
    console.error('Inbound form failed:', error?.message);
    res.status(500).json({ error: 'Could not record the form' });
  }
});

// ---- dashboard: recent visitors ----
// Channel names for the "Came from" filter (medium from lib/inbound.js classifySource).
const CHANNEL_LABELS: Record<string, string> = {
  paid: 'Paid ads (Google Ads, LinkedIn Ads…)',
  organic: 'Search (organic)',
  ai: 'AI assistants (ChatGPT, Perplexity…)',
  social: 'Social media',
  email: 'Email',
  referral: 'Other websites',
  direct: 'Direct (typed the address or a bookmark)',
};

router.get('/visitors', async (req: Request, res: Response) => {
  try {
    const days = Math.min(Math.max(parseInt(String(req.query.days), 10) || VISIT_DAYS, 1), VISIT_DAYS);
    const since = new Date(Date.now() - days * 86400000);
    const allVisits = await prisma.webVisit.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
      take: 20000,
    });

    // Likely automated visitors (email link scanners opening the privacy
    // policy, etc.) are left out unless includeAutomated=true.
    const perVisitor = new Map<string, typeof allVisits>();
    for (const v of allVisits) perVisitor.set(v.visitorId, [...(perVisitor.get(v.visitorId) || []), v]);
    const automated = new Set([...perVisitor].filter(([, list]) => inbound.looksAutomated(list)).map(([id]) => id));
    const includeAutomated = req.query.includeAutomated === 'true';
    const humanVisits = includeAutomated ? allVisits : allVisits.filter((v) => !automated.has(v.visitorId));

    // Country filter (ISO code, or "unknown"): a visitor's country is the first
    // one recorded for them. Counts for the picker ignore the filter itself.
    const countryOf = new Map<string, string>();
    for (const v of humanVisits) if (v.country && !countryOf.has(v.visitorId)) countryOf.set(v.visitorId, v.country);
    const countryCounts = new Map<string, Set<string>>();
    for (const v of humanVisits) {
      const code = countryOf.get(v.visitorId) || 'unknown';
      if (!countryCounts.has(code)) countryCounts.set(code, new Set());
      countryCounts.get(code)!.add(v.visitorId);
    }
    const country = String(req.query.country || '').trim();
    const countryFilter = country ? (country.toLowerCase() === 'unknown' ? 'unknown' : country.toUpperCase()) : null;
    const countryVisits = countryFilter
      ? humanVisits.filter((v) => (countryOf.get(v.visitorId) || 'unknown') === countryFilter)
      : humanVisits;

    // "Came from" filter: a visitor's source is that of their first visit.
    // from=medium:paid (a whole channel, e.g. every paid ad) or
    // from=label:Google (paid ad) (one source). The channel / source counts
    // (and the "Where visitors came from" chart) ignore this filter itself.
    const firstSource = new Map<string, { medium: string; label: string }>();
    for (const v of countryVisits) {
      if (!firstSource.has(v.visitorId)) {
        const tidy = inbound.normalizeSource({ source: v.source, medium: v.medium });
        firstSource.set(v.visitorId, { medium: tidy.medium || 'direct', label: inbound.sourceLabel({ source: v.source, medium: v.medium }) });
      }
    }
    const channelCounts = new Map<string, number>();
    const sourceCounts = new Map<string, Set<string>>();
    for (const [id, first] of firstSource) {
      channelCounts.set(first.medium, (channelCounts.get(first.medium) || 0) + 1);
      if (!sourceCounts.has(first.label)) sourceCounts.set(first.label, new Set());
      sourceCounts.get(first.label)!.add(id);
    }
    const from = String(req.query.from || '').trim();
    const [fromKind, ...fromRest] = from.split(':');
    const fromValue = fromRest.join(':');
    const fromMatches = (id: string) => {
      const first = firstSource.get(id);
      if (!from || !first) return !from;
      return fromKind === 'medium' ? first.medium === fromValue : fromKind === 'label' ? first.label === fromValue : true;
    };
    const visits = from ? countryVisits.filter((v) => fromMatches(v.visitorId)) : countryVisits;

    const byVisitor = new Map<string, any>();
    const pageCounts = new Map<string, { path: string; title: string | null; views: number; visitors: Set<string> }>();
    for (const v of visits) {
      let visitor = byVisitor.get(v.visitorId);
      if (!visitor) {
        visitor = {
          visitorId: v.visitorId,
          firstSeen: v.createdAt,
          lastSeen: v.createdAt,
          source: v.source,
          medium: v.medium,
          campaign: v.campaign,
          term: v.term,
          orgName: v.orgName,
          orgDomain: v.orgDomain,
          orgType: v.orgType,
          landingPage: v.path,
          country: v.country,
          city: v.city,
          device: v.device,
          os: v.os,
          browser: v.browser,
          sessions: new Set<string>(),
          pages: [] as { path: string; title: string | null; at: Date; engagedSec: number | null }[],
          engagedSec: 0,
          leadId: null as string | null,
        };
        byVisitor.set(v.visitorId, visitor);
      }
      visitor.lastSeen = v.createdAt;
      visitor.sessions.add(v.sessionId);
      visitor.pages.push({ path: v.path, title: v.title, at: v.createdAt, engagedSec: v.engagedSec });
      visitor.engagedSec += v.engagedSec || 0;
      if (v.leadId) visitor.leadId = v.leadId;
      if (!visitor.country && v.country) visitor.country = v.country;
      // The keyword is on the ad's landing page only; keep it for the whole visitor.
      if (!visitor.term && v.term) visitor.term = v.term;
      if (!visitor.orgType && v.orgType) Object.assign(visitor, { orgName: v.orgName, orgDomain: v.orgDomain, orgType: v.orgType });

      const page = pageCounts.get(v.path) || { path: v.path, title: v.title, views: 0, visitors: new Set<string>() };
      page.views++;
      page.visitors.add(v.visitorId);
      if (!page.title && v.title) page.title = v.title;
      pageCounts.set(v.path, page);
    }

    const leadIds = [...new Set([...byVisitor.values()].map((v) => v.leadId).filter(Boolean))] as string[];
    const leads = leadIds.length
      ? await prisma.lead.findMany({ where: { id: { in: leadIds } }, select: { id: true, companyName: true, signals: true } })
      : [];
    const leadName = new Map(
      leads.map((lead) => [
        lead.id,
        inbound.assessEnquiry(lead.signals || {}).status === 'internal' ? `${lead.companyName} (internal test enquiry)` : lead.companyName,
      ])
    );

    const visitors = [...byVisitor.values()]
      .map((v) => ({
        visitorId: v.visitorId,
        firstSeen: v.firstSeen,
        lastSeen: v.lastSeen,
        cameFrom: inbound.sourceLabel({ source: v.source, medium: v.medium }),
        campaign: v.campaign,
        adKeyword: v.term,
        // The company they browse from, when the network belongs to one; else
        // network says what it was (isp, mobile, vpn, hosting, internal).
        company: visitorCompany.isIdentified(v.orgType) ? { name: v.orgName, domain: v.orgDomain, type: v.orgType } : null,
        network: v.orgType || null,
        landingPage: v.landingPage,
        country: v.country,
        region: inbound.regionOfCountry(v.country),
        city: v.city,
        device: v.device,
        os: v.os,
        browser: v.browser,
        sessions: v.sessions.size,
        pageViews: v.pages.length,
        engagedSec: v.engagedSec,
        // Most recent pages first, without repeats.
        pages: v.pages
          .slice()
          .reverse()
          .filter((p: any, i: number, all: any[]) => all.findIndex((q) => q.path === p.path) === i)
          .slice(0, 8)
          .map((p: any) => ({ path: p.path, title: p.title })),
        leadId: v.leadId,
        leadName: v.leadId ? leadName.get(v.leadId) || null : null,
      }))
      .sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime());

    res.json({
      days,
      country: countryFilter,
      countries: [...countryCounts.entries()]
        .map(([code, ids]) => ({ code, visitors: ids.size }))
        .sort((a, b) => b.visitors - a.visitors),
      totals: {
        visitors: visitors.length,
        returning: visitors.filter((v) => v.sessions > 1).length,
        pageViews: visits.length,
        formFills: visitors.filter((v) => v.leadId && !/\(internal test enquiry\)$/.test(v.leadName || '')).length,
      },
      from: from || null,
      // Options for the "Came from" filter (counts ignore that filter).
      channels: [...channelCounts.entries()]
        .map(([medium, visitors]) => ({ value: `medium:${medium}`, medium, label: CHANNEL_LABELS[medium] || medium, visitors }))
        .sort((a, b) => b.visitors - a.visitors),
      sources: [...sourceCounts.entries()]
        .map(([label, ids]) => ({ value: `label:${label}`, label, visitors: ids.size }))
        .sort((a, b) => b.visitors - a.visitors),
      topPages: [...pageCounts.values()]
        .map((p) => ({ path: p.path, title: p.title, views: p.views, visitors: p.visitors.size }))
        .sort((a, b) => b.visitors - a.visitors)
        .slice(0, 10),
      hiddenAutomated: includeAutomated ? 0 : automated.size,
      visitors: visitors.slice(0, 500),
    });
  } catch (error: any) {
    console.error('Visitors summary failed:', error?.message);
    res.status(500).json({ error: 'Could not load website visitors' });
  }
});

// ---- lead page: what an inbound lead read ----
// ---- who at the company might it be ----
// A visitor is anonymous: only their company is known. These are the people
// there whose role fits what they read (e.g. NetSuite pages -> finance leaders),
// the likeliest readers and the right people to contact, never a claim that
// one of them is the visitor. Apollo people search is free (no credits); the
// list is kept in memory for a day per company and service. Revealing a
// person's email and LinkedIn profile costs 1 Apollo credit when found, runs
// only on a click, at most VISITOR_REVEAL_DAILY_LIMIT a day (default 25), and
// is saved (VisitorContact) so nobody is paid for twice.
const peopleCache = new Map<string, { at: number; result: any }>();
const PEOPLE_CACHE_MS = 24 * 3600000;
const REVEAL_DAILY_LIMIT = Math.max(0, parseInt(process.env.VISITOR_REVEAL_DAILY_LIMIT || '25', 10) || 0);

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** The visitor's company and the people there whose role fits what they read. */
async function likelyPeople(visitorId: string) {
  if (!ID.test(visitorId)) throw new HttpError(400, 'Unknown visitor');
  const visits = await prisma.webVisit.findMany({
    where: { visitorId },
    orderBy: { createdAt: 'asc' },
    take: 200,
    select: { path: true, title: true, term: true, orgName: true, orgDomain: true, orgType: true },
  });
  const org = visits.find((v) => v.orgType);
  if (!org || !visitorCompany.isIdentified(org.orgType) || !(org.orgDomain || org.orgName)) {
    throw new HttpError(404, "This visitor's company isn't known.");
  }
  // The service they were reading about: page titles, addresses and the ad keyword.
  const reading = visits.map((v) => `${v.title || ''} ${v.path.replace(/[\/_-]+/g, ' ')} ${v.term || ''}`).join(' ');
  const lob = matchLob(reading) || null;
  const key = `${org.orgDomain || org.orgName}|${lob || 'any'}`;
  const cached = peopleCache.get(key);
  if (cached && cached.at > Date.now() - PEOPLE_CACHE_MS) return cached.result;

  const found = await apollo.findDecisionMakers({ website: org.orgDomain, companyName: org.orgName || org.orgDomain, lob: lob || undefined });
  const result = {
    company: { name: org.orgName, domain: org.orgDomain },
    service: lob ? (LOB_SERVICES as Record<string, string>)[lob] || lob : null,
    people: found.candidates.map((c: any) => ({ id: c.id, firstName: c.firstName, name: c.name, title: c.title, hasEmail: c.hasEmail, fitsService: c.icpRank > 0 })),
    matchedBy: found.matchedBy,
  };
  if (peopleCache.size > 500) peopleCache.clear();
  peopleCache.set(key, { at: Date.now(), result });
  return result;
}

const revealedView = (c: any) => ({ name: c.name, title: c.title, email: c.email, emailStatus: c.emailStatus, linkedinUrl: c.linkedinUrl, revealedBy: c.revealedBy || null, revealedAt: c.revealedAt });

const peopleFailure = (res: Response, error: any) => {
  const status = error?.status && error.status >= 400 && error.status < 600 ? error.status : 500;
  if (status >= 500) console.error('Visitor people lookup failed:', error?.message);
  res.status(status).json({ error: error?.message || 'Could not look up people at this company' });
};

router.get('/visitors/:visitorId/people', async (req: Request, res: Response) => {
  try {
    const result = await likelyPeople(req.params.visitorId);
    // People already revealed (from any visitor's list) show their full details.
    const ids = result.people.map((p: any) => p.id).filter(Boolean);
    const revealed = ids.length ? await prisma.visitorContact.findMany({ where: { personId: { in: ids } } }) : [];
    const byId = new Map(revealed.map((c) => [c.personId, c]));
    res.json({
      ...result,
      people: result.people.map((p: any) => (byId.has(p.id) ? { ...p, revealed: revealedView(byId.get(p.id)) } : p)),
      revealsLeftToday: await revealsLeftToday(),
    });
  } catch (error: any) {
    peopleFailure(res, error);
  }
});

async function revealsLeftToday(): Promise<number> {
  const { used } = await usageLimit.usageCount('apollo-visitor-reveal', 'day');
  return Math.max(0, REVEAL_DAILY_LIMIT - used);
}

// Reveal one of those people: email and LinkedIn profile (1 Apollo credit when found).
router.post('/visitors/:visitorId/people/:personId/reveal', async (req: Request, res: Response) => {
  try {
    // Credits are recorded against the person signed in with Google (2026-12-02).
    const user = signedInUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in with Google first: Apollo credits are recorded against the person who uses them.', signInRequired: true });
    const personId = String(req.params.personId || '');
    const saved = await prisma.visitorContact.findUnique({ where: { personId } });
    if (saved) return res.json({ revealed: revealedView(saved), revealsLeftToday: await revealsLeftToday() });

    // Only someone on this visitor's own list, so credits go only where the page offers it.
    const result = await likelyPeople(req.params.visitorId);
    if (!result.people.some((p: any) => p.id === personId)) throw new HttpError(404, 'This person is not on the list for this visitor.');
    if (!(await usageLimit.reserveUsage('apollo-visitor-reveal', REVEAL_DAILY_LIMIT, 'day'))) {
      throw new HttpError(429, `Today's limit of ${REVEAL_DAILY_LIMIT} reveals from the visitors page is used up. It resets at midnight UTC.`);
    }
    const contact = await apollo.revealContact(personId);
    if (!contact) throw new HttpError(404, 'Apollo could not find this person (no credit used).');
    const row = await prisma.visitorContact.upsert({
      where: { personId },
      create: {
        personId,
        companyDomain: result.company.domain || contact.organizationDomain || null,
        companyName: result.company.name || contact.organization || null,
        name: contact.name,
        title: contact.title,
        email: contact.email,
        emailStatus: contact.emailStatus,
        linkedinUrl: contact.linkedinUrl,
        revealedBy: user.email,
      },
      update: {},
    });
    res.json({ revealed: revealedView(row), revealsLeftToday: await revealsLeftToday() });
  } catch (error: any) {
    peopleFailure(res, error);
  }
});

router.get('/leads/:id/journey', async (req: Request, res: Response) => {
  try {
    const visits = await prisma.webVisit.findMany({
      where: { leadId: req.params.id },
      orderBy: { createdAt: 'asc' },
      take: 300,
    });
    res.json({
      visits: visits.map((v) => ({
        at: v.createdAt,
        path: v.path,
        url: v.url,
        title: v.title,
        cameFrom: inbound.sourceLabel({ source: v.source, medium: v.medium }),
        sessionId: v.sessionId,
        engagedSec: v.engagedSec,
        scrollPct: v.scrollPct,
        device: v.device,
        os: v.os,
        browser: v.browser,
        country: v.country,
        city: v.city,
      })),
    });
  } catch (error: any) {
    console.error('Journey failed:', error?.message);
    res.status(500).json({ error: 'Could not load the visitor journey' });
  }
});

export default router;
