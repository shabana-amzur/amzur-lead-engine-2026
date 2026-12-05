// Defence and military buyers are not Amzur leads (decided 2026-12-03, after
// "Space Systems Command eyes mid-2028 for GPS sustainment upgrade contract"):
// armed forces and their commands and agencies, defence contractors, and
// defence news. Checked on the company's name, website (.mil), LinkedIn and AI
// industry, its own description, the headline and the news publisher.
// Website enquiries (someone contacted Amzur) and leads added by hand are not
// checked. CommonJS so scripts and tests can use it.

// Military commands, forces and defence agencies by name.
const DEFENSE_NAME =
  /\b((systems|materiel|contracting|cyber|space|sea systems|air systems|information warfare systems|special operations|transportation|logistics|life cycle management|warfare|combatant|test (and|&) evaluation|training (and|&) doctrine|futures) command|army|(?<!old )navy(?! federal)|naval|air force|space force|marine corps|national guard|coast guard|pentagon|dod|darpa|disa|military|defen[cs]e)\b/i;
// LinkedIn and AI industries.
const DEFENSE_INDUSTRY = /\b(defen[cs]e|armed forces|military)\b/i;
// The company's own description: defence as its business, not one market among many.
const DEFENSE_DESCRIPTION =
  /\b(defen[cs]e (contractor|company|firm|prime|agency|industry)|warfighters?|armed forces|department of (defen[cs]e|the (army|navy|air force))|(u\.?s\.?|united states|royal|british) (army|navy|air force|space force|marine corps|military)|military (branch|command|unit|service|organi[sz]ation)|space force|missile defen[cs]e|ministry of defen[cs]e)\b/i;
// A job ad's own introduction of the company (CHAOS Industries, flagged
// 2026-12-05: "redefining modern defense ... empowering warfighters", with no
// company profile found). Strong wording only: a job ad may name defence as one market.
const DEFENSE_JOB_TEXT =
  /\b(warfighters?|(redefining|reimagining|transforming) (modern |national )?defen[cs]e|modern defen[cs]e|defen[cs]e (contractor|company|tech(nology)? company|prime)|armed forces|missile defen[cs]e)\b/i;
// Headlines about defence buying ("Pentagon awards ...", "Army seeks ...").
const DEFENSE_HEADLINE =
  /\b(defen[cs]e (department|contracts?|contractors?|industry|industrial|programs?|acquisition|procurement|agency|logistics|sector|budget|primes?)|department of (defen[cs]e|the (army|navy|air force))|ministry of defen[cs]e|military|warfighters?|missiles?|munitions|weapons? systems?)\b/i;
// Capitalised only: "an army of agents" is not the Army.
const DEFENSE_HEADLINE_NAMES = /\b(Army|ARMY|(?<!Old )Navy(?! Federal)|NAVY|Naval|Air Force|Space Force|Marine Corps|Pentagon|DoD|DOD|DARPA|DISA|NATO)\b/;
// News sites that cover defence and the military.
const DEFENSE_PUBLISHER =
  /\b(defensescoop|defense (news|one|daily|post)|breaking defense|inside defense|c4isrnet|military\.com|military times|(army|navy|air force|marine corps) times|air & space forces|national defense|janes|army technology|naval technology|airforce technology|defen[cs]e (connect|iq|procurement))\b/i;

/**
 * Why the company or story is defence / military, or null.
 * @param {{ name?: string, website?: string|null, linkedinIndustry?: string|null, aiIndustry?: string|null, description?: string|null, title?: string, publisher?: string|null, jobText?: string|null, leadType?: string, addedManually?: boolean }} item
 */
function defenseReason({ name = '', website = null, linkedinIndustry = null, aiIndustry = null, description = null, title = '', publisher = null, jobText = null, leadType, addedManually } = {}) {
  if (leadType === 'inbound_form' || addedManually) return null;
  if (DEFENSE_NAME.test(name)) return `defence / military (${name})`;
  if (website && /\.mil(\/|:|$)/i.test(String(website).replace(/^https?:\/\//i, '').split(/[/?#]/)[0] + '/')) return `defence / military (${website})`;
  if (DEFENSE_INDUSTRY.test(String(linkedinIndustry || ''))) return `defence industry (LinkedIn: ${linkedinIndustry})`;
  if (DEFENSE_INDUSTRY.test(String(aiIndustry || '').replace(/^[^:]*:/, ''))) return `defence industry (${aiIndustry})`;
  const described = String(description || '').match(DEFENSE_DESCRIPTION);
  if (described) return `defence industry ("${described[0]}")`;
  const jobDescribed = String(jobText || '').match(DEFENSE_JOB_TEXT);
  if (jobDescribed) return `defence industry (job ad: "${jobDescribed[0]}")`;
  const headline = String(title || '').match(DEFENSE_HEADLINE) || String(title || '').match(DEFENSE_HEADLINE_NAMES);
  if (headline) return `defence / military story ("${headline[0]}")`;
  if (publisher && DEFENSE_PUBLISHER.test(publisher)) return `defence news (${publisher})`;
  return null;
}

/** The same check for a saved lead row. */
function leadDefenseReason(lead) {
  const s = (lead && lead.signals) || {};
  const company = s.company || {};
  const req = s.requirement || {};
  const publisher = (req.facts || []).find((fact) => fact && fact.label === 'Published by')?.value || s.funding?.publisher || null;
  return defenseReason({
    name: lead.companyName || '',
    website: company.website || lead.website || null,
    linkedinIndustry: company.linkedinIndustry,
    aiIndustry: company.aiIndustry,
    description: [company.description, company.linkedinDescription].filter(Boolean).join(' '),
    // LinkedIn posts: the asker's words, not a headline about a buyer.
    title: s.leadType === 'linkedin_post' ? '' : [s.sourceTitle, req.headline].filter(Boolean).join(' '),
    publisher,
    // The job ad's own introduction of the company (job postings only).
    jobText: req.kind === 'job' || /greenhouse\.io|lever\.co|ashbyhq\.com/i.test(s.tavilyUrl || '') ? [req.headline, req.summary].filter(Boolean).join('. ') : null,
    leadType: s.leadType,
    addedManually: s.addedManually,
  });
}

module.exports = { defenseReason, leadDefenseReason };
