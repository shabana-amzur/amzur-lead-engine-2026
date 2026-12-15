// Undo websites taken from a data vendor's page about the company (cience.com,
// visualvisitor.com, konaequity.com ...; DATA_VENDOR_SITE in
// src/lib/companyProfile.js), found on 32 live leads on 2026-12-05. For each:
// - the website becomes the one the company's own LinkedIn "About" states
//   ("Website: http://www.example.com"), else none;
// - the guessed general inbox (contact@<vendor>) follows it;
// - Apollo contacts searched on the vendor's domain (people at the vendor) are
//   cleared, so the next contact search runs on the company's name;
// - a description that is the vendor's own blurb ("About CIENCE ...") is cleared.
// Free (no searches). Safe to run repeatedly. DRY_RUN=1 lists the changes.
const { PrismaClient } = require('@prisma/client');
const { notOfficial, DATA_VENDOR_SITE, siteResemblesName } = require('../src/lib/companyProfile');
const { companyKey } = require('./dedupe-leads');
const { isSalesLead } = require('../src/lib/salesLeads');

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

const hostOf = (url) => {
  try {
    return new URL(String(url).startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
const isVendor = (url) => !!url && DATA_VENDOR_SITE.test(hostOf(url));

// The website the company's own text states ("Website: http://www.example.com",
// or a link whose domain resembles the company's name), if complete and real.
function statedWebsite(company, companyName) {
  const text = [company.linkedinDescription, company.description].filter(Boolean).join(' ');
  for (const match of text.matchAll(/\bwebsite\s*[:\-]?\s*((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})(?![a-z0-9-]|\.[a-z0-9])/gi)) {
    if (hostOf(match[1]).includes('.') && !notOfficial(match[1])) return `https://${hostOf(match[1])}`;
  }
  for (const match of text.matchAll(/https?:\/\/(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?![a-z0-9-]|\.[a-z0-9])/gi)) {
    if (hostOf(match[0]).includes('.') && !notOfficial(match[0]) && siteResemblesName(match[0], [companyKey(companyName)])) return `https://${hostOf(match[0])}`;
  }
  return null;
}

async function main() {
  // Sales leads (src/lib/salesLeads.js) are the team's own: never changed here.
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, website: true, outreachEmail: true, signals: true } })).filter((lead) => !isSalesLead(lead));
  let changed = 0;
  for (const lead of leads) {
    const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
    const company = signals.company || {};
    const apolloDomain = (String(signals.apollo?.matchedBy || '').match(/^domain (\S+)/) || [])[1];
    const vendorSite = isVendor(company.website) ? company.website : isVendor(lead.website) ? lead.website : null;
    if (!vendorSite && !isVendor(apolloDomain)) continue;

    const vendor = hostOf(vendorSite || apolloDomain);
    const website = statedWebsite(company, lead.companyName);
    const nextCompany = { ...company };
    if (isVendor(company.website)) {
      nextCompany.website = website;
      delete nextCompany.websiteSource;
      // The vendor's own blurb ("About CIENCE ..."), not the company's.
      const brand = vendor.split('.')[0];
      if (nextCompany.description && new RegExp(`\\b${brand}\\b`, 'i').test(nextCompany.description)) nextCompany.description = null;
    }
    const nextSignals = { ...signals, company: nextCompany };
    if (isVendor(apolloDomain)) delete nextSignals.apollo;
    const data = { signals: nextSignals };
    if (isVendor(lead.website)) data.website = website;
    if (lead.outreachEmail && isVendor(lead.outreachEmail.split('@')[1])) data.outreachEmail = website ? `contact@${hostOf(website)}` : null;

    changed += 1;
    console.log(
      `  ${lead.companyName}: ${vendor} -> ${website || 'no website'}` +
        `${data.outreachEmail !== undefined ? `, email ${data.outreachEmail || 'cleared'}` : ''}` +
        `${isVendor(apolloDomain) ? `, Apollo contacts at ${apolloDomain} cleared` : ''}` +
        `${company.description && !nextCompany.description ? ', vendor description cleared' : ''}`
    );
    if (!dryRun) await prisma.lead.update({ where: { id: lead.id }, data });
  }
  console.log(
    changed
      ? `${dryRun ? 'DRY RUN: would fix' : 'Fixed'} ${changed} leads with a data vendor's site as their website.`
      : `No leads with a data vendor's site as their website (${leads.length} checked).`
  );
}

main()
  .catch((error) => {
    console.error('Failed to fix directory websites:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
