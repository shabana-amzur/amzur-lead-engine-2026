// Email alert after a scan that found leads (decided 2026-12-03): one email to
// the marketing inbox listing the new leads the dashboard shows, hot leads
// (score 75+) first. Nothing is sent when a scan finds nothing new.
//
// Sent through SMTP (amzur.com is on Google Workspace: smtp.gmail.com with an
// app password for the sending account). Settings (API environment):
//   SMTP_USER, SMTP_PASS   the sending account and its app password (required;
//                          without them alerts are off and scans just log it)
//   SMTP_HOST, SMTP_PORT   default smtp.gmail.com, 465
//   ALERT_EMAIL_TO         default social@amzur.com, marketing@amzur.com, shabana.sheik@amzur.com (comma-separated)
//   ALERT_EMAIL_FROM       default SMTP_USER
//   DASHBOARD_URL          default https://amzur-lead-engine-2026.vercel.app
// Each emailed lead is marked signals.alertedAt so it is never emailed twice.
// CommonJS so scripts and tests can use it.
const nodemailer = require('nodemailer');
const { checkIcp } = require('./icp');
const { scoreLead } = require('./leadScore');
const { shownInMainList } = require('./leadVisibility');
const { isSalesLead } = require('./salesLeads');

const HOT_SCORE = 75;
// IT Staffing's and Extended Team's own models: High Priority starts at 80
// (lib/staffingScore.js 2026-12-14, lib/extendedScore.js 2026-12-15).
const isHot = ({ score, classification }) => (classification ? classification.key === 'high' : score >= HOT_SCORE);
// Both marketing inboxes (marketing@ added 2026-12-03) and Shabana (2026-12-07).
const DEFAULT_TO = 'social@amzur.com, marketing@amzur.com, shabana.sheik@amzur.com';
const DEFAULT_DASHBOARD = 'https://amzur-lead-engine-2026.vercel.app';

const LOB_LABELS = {
  Cloud: 'Cloud & Managed Services',
  ERP: 'ERP',
  Solution: 'Solution Engineering',
  'Application Development': 'Application Development',
  'Legacy Modernization': 'Legacy Modernization',
  'Process Automation': 'Process Automation',
  AI: 'AI Services',
  Extended: 'Extended Team',
  Offshore: 'Offshore Extended Team',
  Staffing: 'IT Staffing',
};

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The new leads worth emailing, hot first, each with its score. */
function alertLeads(leads, { includeAlerted = false } = {}) {
  return leads
    // Sales leads (salesLeads.js) were added by the team itself: no alert.
    .filter((lead) => !isSalesLead(lead))
    .filter((lead) => includeAlerted || !(lead.signals && lead.signals.alertedAt))
    .map((lead) => {
      const icp = checkIcp(lead);
      const scored = scoreLead(lead, icp);
      return { lead, icp, score: scored.score, classification: scored.classification || null };
    })
    .filter(({ lead, icp }) => shownInMainList(lead, icp))
    .sort((a, b) => b.score - a.score);
}

function leadLines(item, dashboard) {
  const { lead, score } = item;
  const s = lead.signals || {};
  return {
    name: lead.companyName,
    score,
    hot: isHot(item),
    service: LOB_LABELS[lead.lob] || lead.lob || 'Service to be confirmed',
    signal: lead.intentSignal || s.sourceTitle || '',
    where: [s.location, s.geography && s.geography !== 'Unknown' ? s.geography : null].filter(Boolean).join(' · '),
    review: s.vendorStatus === 'review' || s.companyMatch?.status === 'review',
    link: `${dashboard}/dashboard/leads/${lead.id}`,
    source: s.tavilyUrl || null,
  };
}

/** Subject, text and HTML for the email. */
function composeAlert(items, { dashboard = DEFAULT_DASHBOARD, scanAt = new Date() } = {}) {
  const hot = items.filter(isHot);
  const rest = items.filter((item) => !isHot(item));
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const subject = hot.length
    ? `${plural(hot.length, 'hot lead')} (75+) · ${plural(items.length, 'new lead')} found · Amzur Lead Engine`
    : `${plural(items.length, 'new lead')} found · Amzur Lead Engine`;

  const section = (title, list) => {
    if (!list.length) return { text: '', html: '' };
    const rows = list.map((item) => leadLines(item, dashboard));
    const text = [
      `${title}`,
      ...rows.map(
        (r) =>
          `- ${r.name} (score ${r.score}) · ${r.service}${r.review ? ' · review required' : ''}\n  ${r.signal}${r.where ? `\n  ${r.where}` : ''}\n  ${r.link}`
      ),
    ].join('\n');
    const html = `
      <h3 style="margin:20px 0 8px;font-size:15px;color:#2f0a4d">${escapeHtml(title)}</h3>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">
        ${rows
          .map(
            (r) => `
        <tr><td style="padding:10px 0;border-bottom:1px solid #eee;vertical-align:top">
          <div style="font-size:14px;font-weight:600;color:#111">
            <a href="${escapeHtml(r.link)}" style="color:#111;text-decoration:none">${escapeHtml(r.name)}</a>
            <span style="display:inline-block;margin-left:6px;padding:1px 7px;border-radius:10px;font-size:12px;background:${r.hot ? '#d1fae5;color:#065f46' : '#fef3c7;color:#92400e'}">${r.score}</span>
            ${r.review ? '<span style="margin-left:6px;font-size:11px;color:#b45309">Review required</span>' : ''}
          </div>
          <div style="font-size:13px;color:#444;margin-top:3px">${escapeHtml(r.signal)}</div>
          <div style="font-size:12px;color:#777;margin-top:3px">${escapeHtml(r.service)}${r.where ? ` · ${escapeHtml(r.where)}` : ''}</div>
          <div style="font-size:12px;margin-top:4px">
            <a href="${escapeHtml(r.link)}" style="color:#6d28d9">Open lead</a>${r.source ? ` · <a href="${escapeHtml(r.source)}" style="color:#6d28d9">Source</a>` : ''}
          </div>
        </td></tr>`
          )
          .join('')}
      </table>`;
    return { text, html };
  };

  const hotPart = section(`Hot leads (score ${HOT_SCORE}+)`, hot);
  const restPart = section(hot.length ? 'Other new leads' : 'New leads', rest);
  const when = new Date(scanAt).toLocaleString('en-US', { timeZone: process.env.SCAN_TIMEZONE || 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const text = [
    `The lead scan of ${when} found ${plural(items.length, 'new lead')}${hot.length ? `, ${hot.length} of them hot` : ''}.`,
    hotPart.text,
    restPart.text,
    `Dashboard: ${dashboard}/dashboard`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f9fafb;font-family:Arial,Helvetica,sans-serif">
    <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:20px 24px">
      <div style="font-size:13px;color:#6b7280">Amzur Lead Engine</div>
      <h2 style="margin:4px 0 0;font-size:18px;color:#111">${escapeHtml(plural(items.length, 'new lead'))} found${hot.length ? `, ${hot.length} hot` : ''}</h2>
      <div style="font-size:12px;color:#6b7280;margin-top:2px">Scan of ${escapeHtml(when)}</div>
      ${hotPart.html}${restPart.html}
      <p style="margin:20px 0 0;font-size:13px"><a href="${escapeHtml(`${dashboard}/dashboard`)}" style="color:#6d28d9">Open the dashboard</a></p>
    </div></body></html>`;
  return { subject, text, html };
}

function transport() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return null;
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

/**
 * Email the leads found since `since` (the scan's start). Returns what happened.
 * @param {{ prisma: any, since: Date, scanAt?: Date }} options
 * @returns {Promise<{ sent: boolean, count: number, hot: number, reason?: string }>}
 */
async function sendScanAlert({ prisma, since, scanAt = new Date() }) {
  const found = await prisma.lead.findMany({ where: { discoveredAt: { gte: since } } });
  const items = alertLeads(found);
  const hot = items.filter(isHot).length;
  if (!items.length) return { sent: false, count: 0, hot: 0, reason: 'no new leads to show' };
  const mailer = transport();
  if (!mailer) return { sent: false, count: items.length, hot, reason: 'alerts off (SMTP_USER / SMTP_PASS not set)' };

  const dashboard = (process.env.DASHBOARD_URL || DEFAULT_DASHBOARD).replace(/\/$/, '');
  const { subject, text, html } = composeAlert(items, { dashboard, scanAt });
  await mailer.sendMail({
    from: process.env.ALERT_EMAIL_FROM || `Amzur Lead Engine <${process.env.SMTP_USER}>`,
    to: process.env.ALERT_EMAIL_TO || DEFAULT_TO,
    subject,
    text,
    html,
  });
  // Never email the same lead twice (re-runs, overlapping scans).
  const alertedAt = new Date().toISOString();
  for (const { lead } of items) {
    await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...(lead.signals || {}), alertedAt } } });
  }
  return { sent: true, count: items.length, hot };
}

/**
 * A test email ("Send test alert" on the dashboard, 2026-12-07): the same
 * email as a scan alert, built from the latest leads the dashboard shows,
 * "[TEST]" in the subject, to the same recipients. No lead is marked as
 * emailed, so the next real alert still includes them.
 * @returns {Promise<{ sent: boolean, count: number, to: string[], reason?: string }>}
 */
async function sendTestAlert({ prisma, max = 10, scanAt = new Date() }) {
  const to = String(process.env.ALERT_EMAIL_TO || DEFAULT_TO).split(',').map((address) => address.trim()).filter(Boolean);
  const mailer = transport();
  if (!mailer) return { sent: false, count: 0, to, reason: 'alerts off (SMTP_USER / SMTP_PASS not set)' };
  const recent = await prisma.lead.findMany({ orderBy: { discoveredAt: 'desc' }, take: 200 });
  const items = alertLeads(recent, { includeAlerted: true }).slice(0, max);
  if (!items.length) return { sent: false, count: 0, to, reason: 'no leads to show' };
  const dashboard = (process.env.DASHBOARD_URL || DEFAULT_DASHBOARD).replace(/\/$/, '');
  const { subject, text, html } = composeAlert(items, { dashboard, scanAt });
  const note = 'This is a test of the lead alert email: the latest leads, not new ones.';
  await mailer.sendMail({
    from: process.env.ALERT_EMAIL_FROM || `Amzur Lead Engine <${process.env.SMTP_USER}>`,
    to: to.join(', '),
    subject: `[TEST] ${subject}`,
    text: `${note}\n\n${text}`,
    html: `<p style="color:#92400e;background:#fffbeb;border:1px solid #fde68a;padding:8px 12px;border-radius:6px">${escapeHtml(note)}</p>${html}`,
  });
  return { sent: true, count: items.length, to };
}

module.exports = { sendScanAlert, sendTestAlert, composeAlert, alertLeads, HOT_SCORE };
