// Screenshots of verified leads' LinkedIn posts (user, 2026-12-07: "Even if
// the linkedin post deleted, take screenshot of the post and show it, only if
// we consider it as verified lead"). Taken once, when a LinkedIn lead is ticked
// "Verified" (routes/leads.ts) or by scripts/capture-post-snapshots.js for
// leads verified before this existed, while the post is still live. The image
// is LinkedIn's public embed of the post, rendered by microlink.io (free plan,
// about 50 a day; only the public post address is sent), and kept in the
// LeadSnapshot table; signals.postSnapshot points to it.
const axios = require('axios');
const { postUrn, postDeletedPerEmbed } = require('./linkedinPost');
const { isWorkedOn } = require('./followUp');

const MICROLINK = 'https://api.microlink.io/';

/** LinkedIn's public embed address of a post, or null. */
function embedUrl(postUrl) {
  const urn = postUrn(postUrl);
  return urn ? `https://www.linkedin.com/embed/feed/update/${urn}` : null;
}

/** The post rendered as an image: { contentType, data, sourceUrl }. Throws when it can't. */
async function renderPost(postUrl, { http = axios } = {}) {
  const url = embedUrl(postUrl);
  if (!url) throw new Error('not a LinkedIn post link');
  const { data } = await http.get(MICROLINK, {
    params: { url, screenshot: true, meta: false, 'viewport.width': 560, 'viewport.height': 1000, 'screenshot.type': 'jpeg' },
    timeout: 45000,
  });
  const shot = data && data.data && data.data.screenshot;
  if (!shot || !shot.url) throw new Error(`no screenshot (${(data && data.message) || 'unknown'})`);
  const image = await http.get(shot.url, { responseType: 'arraybuffer', timeout: 30000 });
  const contentType = String(image.headers['content-type'] || `image/${shot.type || 'png'}`);
  if (!contentType.startsWith('image/')) throw new Error(`not an image (${contentType})`);
  return { contentType, data: Buffer.from(image.data), sourceUrl: url };
}

/**
 * Take and keep the post's screenshot for a verified LinkedIn lead. Only when
 * the post is live (a deleted post's embed is an error page). Returns the
 * updated signals.postSnapshot, or null when nothing was taken.
 */
async function captureLinkedInSnapshot(prisma, leadId, { http, deleted = postDeletedPerEmbed, log = console.log } = {}) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  const s = (lead && lead.signals) || {};
  if (!lead || s.leadType !== 'linkedin_post' || !isWorkedOn(lead) || (s.postSnapshot && s.postSnapshot.id)) return null;
  if ((await deleted(s.tavilyUrl)) !== false) return null; // deleted, or LinkedIn couldn't tell
  const shot = await renderPost(s.tavilyUrl, { http });
  const saved = await prisma.leadSnapshot.create({ data: { leadId, kind: 'linkedin_post', contentType: shot.contentType, data: shot.data, sourceUrl: shot.sourceUrl } });
  const postSnapshot = { id: saved.id, takenAt: saved.takenAt.toISOString(), sourceUrl: shot.sourceUrl };
  const fresh = await prisma.lead.findUnique({ where: { id: leadId }, select: { signals: true } });
  await prisma.lead.update({ where: { id: leadId }, data: { signals: { ...(fresh.signals || {}), postSnapshot } } });
  log(`   Post screenshot: ${lead.companyName} (${Math.round(shot.data.length / 1024)} kB)`);
  return postSnapshot;
}

module.exports = { captureLinkedInSnapshot, renderPost, embedUrl };
