// Re-check saved LinkedIn-post leads with the current rules
// (src/lib/linkedinFilters.js) and move to Not relevant, with the reason (user,
// 2026-12-14; they were deleted before), those that are job ads, recruiting
// or self-promotion (e.g. a freelancer or agency advertising) rather than
// someone asking to buy a service, whose post has since been deleted, or whose
// author is based (LinkedIn profile location) or needs the work outside the
// target regions. Each post is judged on its full public text when it can be
// read (free), else on the search snippet. The author's location is looked up
// once and stored (see src/lib/linkedinAuthor.js; at most one search credit).
// Safe to run repeatedly. DRY_RUN=1 lists what would be moved.
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { markedNotRelevant, moveToNotRelevant, restoredByTeam } = require(path.join(__dirname, '..', 'src', 'lib', 'notRelevant.js'));
const { classifyLinkedInPost } = require(path.join(__dirname, '..', 'src', 'lib', 'linkedinFilters.js'));
// Leads the team is working on (verified, followed up) are never deleted here (2026-12-07).
const { isWorkedOn } = require('../src/lib/followUp');
const { findRequirementDetails } = require(path.join(__dirname, '..', 'src', 'lib', 'requirementDetails.js'));
const { readLinkedInPost, requirementFromPost } = require(path.join(__dirname, '..', 'src', 'lib', 'linkedinPost.js'));
const { findAuthorLocation } = require(path.join(__dirname, '..', 'src', 'lib', 'linkedinAuthor.js'));
const { notARequest } = require(path.join(__dirname, '..', 'src', 'lib', 'leadVisibility.js'));
const { linkedInGeography } = require(path.join(__dirname, '..', 'src', 'lib', 'geography.js'));

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Author name from the post text, e.g. "Mehul Patel | 37 comments ..." or "Mehul Patel's Post ...".
function authorFromText(text) {
  const match = (text || '').match(/^([^|]{2,60}?)\s*\|\s*\d+ comments/i) || (text || '').match(/^([^|]{2,60}?)['’]s Post/i);
  return match ? match[1].replace(/,.*$/, '').trim() : null;
}

const prisma = new PrismaClient();
const dryRun = process.env.DRY_RUN === '1';

async function main() {
  const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, lob: true, signals: true } });
  // Leads the team marked not relevant stay in that list (not re-checked).
  const linkedInLeads = leads.filter((lead) => lead.signals && lead.signals.leadType === 'linkedin_post' && !markedNotRelevant(lead) && !isWorkedOn(lead) && !restoredByTeam(lead));

  const invalid = [];
  const valid = [];
  for (const lead of linkedInLeads) {
    // The full public post when it can be read: snippets hide job ads and adverts.
    const { post, removed } = await readLinkedInPost(lead.signals.tavilyUrl);
    await pause(400);
    // Deleted on LinkedIn: search engines still list it, but there is no one to reply to.
    if (removed) {
      invalid.push({ ...lead, reason: 'The post was deleted on LinkedIn', expired: true });
      continue;
    }
    // Added by hand on the dashboard: someone chose it (possibly with "Save
    // anyway"), so only a deleted post moves it.
    if (lead.signals.addedManually) continue;
    const verdict = classifyLinkedInPost(lead.signals.tavilyUrl, post ? post.body : lead.signals.searchContext || '');
    if (!verdict.ok) {
      invalid.push({ ...lead, reason: `${notARequest(verdict.reason)}${post ? ' (the post as it reads now)' : ' (from the search result text)'}` });
      continue;
    }
    // Where the author is based and where the work is needed.
    const authorUrl = (post && post.authorUrl) || lead.signals.authorProfileUrl;
    const authorLocation = lead.signals.authorLocation || (await findAuthorLocation(authorUrl));
    const text = `${lead.signals.sourceTitle || ''} ${post ? post.body : lead.signals.searchContext || ''}`;
    const geo = linkedInGeography({ author: authorLocation, text, lob: lead.lob });
    if (!geo.ok) invalid.push({ ...lead, reason: geo.reason });
    else valid.push({ ...lead, post, authorLocation, geo });
  }

  // Refresh the requirement (the actual request, in full where readable) and
  // author name of the ones we keep.
  if (!dryRun) {
    for (const lead of valid) {
      const { post, authorLocation, geo } = lead;
      // Post unreadable right now (or a lead added by hand without a post link):
      // keep the requirement already saved rather than rebuilding it from a snippet.
      // A requirement already read from the full post keeps its title and text
      // (user, 2026-12-14: don't correct saved titles); only the likes and
      // comments are refreshed.
      const saved = lead.signals.requirement;
      const requirement = post
        ? saved && saved.headline && saved.from === 'LinkedIn post (full text)'
          ? { ...saved, facts: requirementFromPost(post).facts }
          : requirementFromPost(post)
        : lead.signals.requirement || (await findRequirementDetails(lead.signals.tavilyUrl, { text: lead.signals.searchContext }));
      const author = (post && post.author) || authorFromText(lead.signals.searchContext);
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          ...(author && author.includes(' ') ? { companyName: author } : {}),
          signals: {
            ...lead.signals,
            requirement,
            requirementChecked: true,
            ...(author ? { author } : {}),
            ...(authorLocation ? { authorLocation } : {}),
            geography: geo.region,
            location: geo.location,
            requirementRegion: geo.needRegion,
            ...(post
              ? {
                  linkedinPost: {
                    author: post.author,
                    authorUrl: post.authorUrl,
                    authorFollowers: post.authorFollowers,
                    likes: post.likes,
                    comments: post.comments,
                    postedAt: post.postedAt,
                    hashtags: post.hashtags,
                    isRequest: true,
                    notRequestReason: null,
                    fetchedAt: post.fetchedAt,
                  },
                }
              : {}),
          },
        },
      });
    }
  }

  if (invalid.length === 0) {
    console.log(`LinkedIn lead check: all ${linkedInLeads.length} LinkedIn leads are valid requests.`);
    return;
  }

  for (const lead of invalid) console.log(`- ${lead.companyName}: ${lead.reason}`);

  if (dryRun) {
    console.log(`DRY RUN: would move ${invalid.length} of ${linkedInLeads.length} LinkedIn leads to Not relevant.`);
    return;
  }

  for (const lead of invalid) await moveToNotRelevant(prisma, lead, lead.reason, { expired: !!lead.expired });
  console.log(`LinkedIn lead check: moved ${invalid.length} leads to Not relevant (not requests to buy, deleted, or outside target regions).`);
}

main()
  .catch((error) => {
    console.error('LinkedIn lead check failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
