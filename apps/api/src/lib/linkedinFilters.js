// Decide whether a LinkedIn post is someone asking to BUY a service Amzur
// provides, as opposed to hiring a person, recruiting, self-promotion,
// rhetorical posts, or asking for things Amzur doesn't sell.
// Shared by discovery, lead details and scripts/remove-invalid-linkedin-leads.js.

// The ask itself: recommendation requests or looking for a firm/partner.
// "Consultant" alone is excluded: "looking for an experienced FinOps
// Consultant" is a job ad for a person, not a request for a firm.
// "looking to connect / partner with <a provider>" counts too (user, 2026-12-08:
// Factor4's "looking to connect with a software development company" was
// searched for but rejected). IT firms' own pitches ("looking to connect with
// businesses") are caught first by PARTNERSHIP_PITCH and RESELLER.
const ASK =
  /\b(seeking recommendations?|looking for (some )?recommendations?|any recommendations|does anyone have (any )?recommendations?|can anyone recommend|could anyone recommend|can you recommend|who (would|do) you recommend|recommend (a|an) (good|reliable|trusted|solid)?\s*[^.?!]{0,40}(partner|vendor|agency|firm|company|provider|consultancy)|looking for (a |an )?(good|reliable|trusted|solid|experienced)?\s*[^.?!]{0,40}(implementation partner|consulting (firm|partner|company)|consultancy|partner|vendor|agency|firm|provider|development (company|shop|team))|need (a|an) [^.?!]{0,40}(partner|vendor|agency|firm|consultancy)|looking for (some )?(help|support|assistance) (with|for|on)|looking for (an? )?([\w/.+-]+ ){0,3}(app|application|software|web|website|mobile|android|ios|flutter|react native) (development|modernization|modernisation)|looking for (an? )?([\w-]+ ){0,2}(nearshore|offshore) (partner|team|support|resources?|help|vendor|company)|looking for (an? )?(hyper ?automation|automation) (partner|vendor|company|expert|experts|solution|help)|looking to (connect|partner) with (an? )?(good|reliable|trusted|solid|experienced|established)?\s*[^.?!]{0,40}(development (company|team|partner|firm|agency|shop)|implementation partner|consulting (firm|partner|company)|consultancy|partner|vendor|agency|firm|provider))\b/i;

// NetSuite consultants (user, 2026-12-16: "whoever is asking for NetSuite
// consulting and a consultant"). Amzur supplies NetSuite consultants, so asking for
// one is a lead, unlike "consultant" for other skills (a person's job, above). Job
// adverts for one no longer count (user, 2026-12-30: "we should avoid job advert
// posts from linkedin"): JOB_ADVERT below. Nor do recruiters' posts (RECRUITER_POST).
const NETSUITE_CONSULTANT_ASK =
  /\b((looking for|in search of|searching for|seeking|need|needs|needed|require|requires|recommend|hire|hiring|engage|bring on)\s+(an?\s+|some\s+|one\s+|two\s+|\d+\s+)?((good|reliable|trusted|solid|experienced|strong|senior|certified|skilled|freelance|contract|part[- ]time|independent|functional|technical)\s+)*(oracle\s+)?net ?suite\s+((functional|technical|implementation|integration|erp)\s+)?(consultants?|consulting|consultancy|experts?|specialists?|freelancers?|contractors?|developers?|administrators?|admins?|help|support|resources?)|net ?suite (consultants?|experts?|developers?|help|support) (needed|wanted|required))\b/i;
// Hiring posts written for someone else's company, or by a NetSuite firm.
const RECRUITER_POST =
  /\b((my|our|a) clients?\b|on behalf of|client of ours|staffing|recruit(er|ing|ment) (agency|firm|partner)|talent (solutions|partners?)|c2c|corp[- ]to[- ]corp|join our (net ?suite|consulting|erp) (practice|team)|our net ?suite (practice|consulting))/i;
// What makes a NetSuite post an advert for a job and not someone asking for help.
// Narrower than HIRING: a buyer may well write "we're looking for an experienced
// NetSuite consultant" or "with experience in manufacturing".
const JOB_ADVERT =
  /(#(now)?hiring\b|#(jobs?|recruiting|recruitment|careers?)\b|\b(is|are|we['’]?re|now|actively|urgently) hiring\b|\bhiring (for|an?|now)\b|\bhiring:|\bapply (now|here|today|via|at|online|below|through)\b|\b(click|link|how) to apply\b|\b(resumes?|cvs?)\b|\bcandidates?\b|\bjob (type|opening|description|title|summary|opportunity|alert)s?\b|\bopen (role|position)s?\b|\bposition:|\b(contract(or)?|full[- ]time|part[- ]time|permanent|w2|c2c|on-?site|hybrid|remote) (role|position|opportunity|job)\b|\bwhy work (here|with us|for us)\b|\b(key |main )?responsibilities( include|:| of the)|\b(required |preferred )?qualifications:|\bjoin (our|the) [\w ]{0,30}team\b|\byears of experience\b|\brecruit(er|ers|ing|ment)\b|\btalent acquisition\b|\bsalary\b)/i;
/** Someone asking for a NetSuite consultant or help, not advertising a job. */
function netsuiteConsultantAsk(text) {
  const clean = cleanPostText(text);
  return NETSUITE_CONSULTANT_ASK.test(clean) && !RECRUITER_POST.test(clean) && !JOB_ADVERT.test(clean);
}

// The ask must be about something Amzur sells (checked in the text right after the ask).
// AI tools (Claude, ChatGPT, Copilot ...) and "automate" count since 2026-12-17: asks
// to move current systems / processes to AI automation ("Can anyone recommend a
// Claude consultant?").
const AMZUR_SERVICE =
  /\b(netsuite|erp|sap|s\/?4 ?hana|oracle|dynamics|crm|salesforce|cloud|aws|azure|gcp|google cloud|devops|kubernetes|software|app developers?|app development|mobile app|web app|web development|android|ios app|flutter|react native|application|development (partner|company|team|agency|firm)|developers?|\.net|full[- ]stack|automation|automat(e|ing)|hyper ?automation|rpa|uipath|modernization|modernisation|legacy|mainframe|migration|data (platform|engineering|warehouse|analytics)|ai|claude|chatgpt|openai|copilot|gpt|llms?|genai|agentic|machine learning|offshore|nearshore|dedicated (team|developers)|staff augmentation|team augmentation|extended team|it staffing|staffing (partner|vendor)|contract developers|implementation|integration|it (partner|services|consultant|support|provider)|technology (partner|consultant|provider)|tech partner|iot)\b/i;

// Websites are not an Amzur service (application development is): an ask for
// a website, WordPress / Wix / Webflow site, landing pages or web design is
// skipped unless it also asks for application work (a web app, portal,
// platform, software, ERP, integration ...).
const WEBSITE_WORK =
  /\b(websites?|web ?sites?|wordpress|wix|squarespace|webflow|landing pages?|web design(er|ers|ing)?|web development|web developers?|shopify (store|site|website))\b/i;
const APPLICATION_WORK =
  /\b(web app(lication)?s?|mobile apps?|app development|applications?|software|saas|platform|portal|erp|netsuite|crm|system|api|integration|automation|ai)\b/i;

// A fractional / interim executive is a role filled by a person (even when the
// headline says "technology partner"), not a delivery partner:
// "We are seeking a fractional CTO/CIO ... to serve as our interim technology lead".
const EXECUTIVE_ROLE =
  /\b(seeking|looking for|need|hire|hiring|engage|recruit)\s+(a|an)\s+(fractional|interim|part[- ]time|outsourced|virtual)\s+(cto|cio|cfo|coo|cmo|ciso|cpo|cdo|chief [a-z]+ officer|head of [a-z]+|vp (of )?[a-z]+|technology lead|tech lead|it director)\b/i;
// In a title or headline: "Interim CIO services", "Fractional CTO needed".
const EXECUTIVE_TITLE = /\b(fractional|interim|virtual)\s+(cto|cio|cfo|coo|ciso|cdo|chief [a-z]+ officer)\b/i;

// Resellers / middlemen: they bring the clients and want an agency to deliver
// ("I bring the clients and projects, and you handle the development").
// Also people finding providers FOR others: their students, clients or members
// ("many also ask us to find someone to implement it for them", Ariel Renous,
// marked not relevant 2026-12-01 and confirmed 2026-12-02).
const RESELLER =
  /\b((i|we)( will)? bring (in )?(the )?(clients|projects|leads|deals|customers|business)|(our|my) (students|clients|customers|members|community|portfolio companies|network) (often |also |keep |regularly )?(ask|asks|need|needs|want|wants) (us |me )?(to find|for (a )?(recommendations?|referrals?))|(ask|asks|asking) (us|me) to find (someone|a partner|an agency|a provider)|(find|recommend|refer) (someone|a partner|an agency|a provider) (to [a-z]+ (it|this) )?for (them|our (students|clients|members|customers))|to refer (my|our) (students|clients|members|customers)|you (handle|do|take care of|manage) (the )?(design|development|delivery|execution|technical)|white[- ]label (partner|development|agency|services)|revenue[- ]shar(e|ing)|referral partner(ship)?|on (a )?commission basis)\b/i;

// Articles, guides and "best companies" lists that open with a question to the
// reader ("Looking for the right mobile app development company? Our latest
// guide covers 7 ...") are content marketing, not requests.
const CONTENT_MARKETING =
  // Research / report announcements (Gartner Magic Quadrant, James McCormick 2026-12-02).
  /\b(announce (the )?publication|magic quadrant|forrester wave|idc marketscape|(co-?author(ed|ing)?|published) (the |our |a )?(latest |new )?(report|research|study|magic quadrant|wave|guide)|(access|download|read) the (full )?(report|research|study)|our (latest |new )?(guide|article|blog|list|report|research)|read the full (article|guide|post|blog|story)|here['’]?s what you['’]?ll learn|discover (what|how|the|why)|companies to consider|\d+ leading [\w\s/-]{0,50}compan(y|ies)|(top|best) [\w\s/-]{0,50}compan(y|ies) (in|for) \w+|in this (guide|article|post|blog)|check out (our|the) (guide|article|list|blog))\b/i;

// Rhetorical or second-hand phrasing around the ask.
const NOT_A_REAL_ASK =
  /\b(how (can|could|do|would) (anyone|you|i) recommend|why (would|do) (anyone|you) recommend|better off looking for recommendations|instead of looking for recommendations|recommendations from [^.?!]{0,40}(customers|users|peers)|posts like|(noticed|seeing|seen) a (growing |new )?trend|i('ve| have) (noticed|seen) (a lot of|many|more)|a lot of (companies|founders|people) (are|keep)|here'?s (why|how|what)|lessons? (learned|from))\b/i;

// Statistics or general statements about what OTHER companies look for, used
// to open a provider's own marketing post ("Three in five companies looking for
// a managed IT provider are worried about...", DutchE LLC; "Organizations are
// no longer just looking for a tech partner...", James McCormick; both flagged 2026-12-02).
const THIRD_PARTY_ASK =
  /\b((\d+|one|two|three|four|five|six|seven|eight|nine|ten|half|most|many|some) (in|of|out of) (\d+|two|three|four|five|ten|every|all) (companies|businesses|organi[sz]ations|firms|leaders|smbs|teams|buyers|ctos|cios|cfos|executives)|(most|many) (companies|businesses|organi[sz]ations|firms|smbs|teams|buyers|leaders)|(companies|businesses|organi[sz]ations|firms|smbs|teams|buyers|leaders|enterprises) (that are |who are |that |who |are |were )?(no longer |now |still |increasingly |often |always |typically |usually )?(just |only |simply )?(looking for|searching for|shopping for|evaluating|choosing) (a|an|their|the right)|(?<!\bour )(companies|businesses|organi[sz]ations|firms|smbs|teams|leaders|enterprises) (now |still |increasingly |today )?need (more than|a|an)\b|when (companies|businesses|organi[sz]ations|teams|leaders|you) (look|are looking|start looking|go looking) for)\b/i;

// What the author's customers need, said in general ("When a customer needs help
// urgently, they need a technology partner who ...", Bigleaf Networks, flagged
// 2026-12-19). The text up to and including the ask is checked.
const CUSTOMERS_NEED =
  /\b(when|whenever|if|once) (a|an|your|our|their|the)?\s*(customers?|clients?|compan(y|ies)|business(es)?|organi[sz]ations?|teams?)\b[^.?!]{0,100}\b(they|it) (also |often |always |really )?need (a|an) [^.?!]{0,60}$/i;

// Other people's posts described, not an ask ("Every other day, I come across a
// post on LinkedIn looking for recommendations for ... an AI agency", Apeksha
// Asthana, flagged 2026-12-19). The text just before the ask is checked, within
// its sentence: "I saw a post about this. Looking for ..." is still an ask.
const OTHERS_POSTS =
  /\b(come|came|coming|stumbled?|see|saw|seen|seeing|read|reading|notic(e|ed|ing)|scroll(ed|ing)?)\b[^.?!,;:]{0,40}\b(posts?|messages?|requests?|briefs?|threads?)\b[^.?!,;:]{0,60}$/i;

// Awareness / thought-leadership posts that quote a request as an example
// ("Posts like: 'We're looking for a software development partner'") and then
// give advice. Checked over the whole post: the giveaway is often far below
// the quoted ask.
const AWARENESS =
  /\b(posts like|(noticed|seeing|seen|spotted) (a|this) (growing |new |recent )?(trend|pattern)|at first glance|here are (some |a few |\d+ )?(signals|signs|tips|ways|reasons|red flags|lessons)|don'?t confuse|not every (engagement|post|lead|inquiry|enquiry)|as someone (involved|working|who works) in (outbound |b2b )?(sales|prospecting|business development|marketing)|engagement bait)\b/i;

// Hiring / recruiting language anywhere in the post text.
const HIRING =
  /(#hiring|#nowhiring|#jobs?\b|\bwe('| a)re hiring\b|\bnow hiring\b|\bhiring (for|a|an)\b|\bjob (type|opening|description|title)\b|\bopen (role|position)\b|\bposition:|\blocation:|\bjob type:|\bstart date\b|\b(contract|full[- ]time|part[- ]time|permanent|w2|c2c|onsite|on-site|hybrid|remote) (role|position|opportunity|job)\b|\b(share|send) (your )?(updated )?(resume|cv)\b|\bresumes?\b|\bcandidates?\b|\bapply (now|here|today)\b|\bjoin our team\b|\byears of experience\b|\b(we are|we're|i am|i'm) looking for (an? )?(experienced|skilled|talented|senior|junior|strong|passionate|seasoned)\b|\bwith (strong |deep )?(expertise|experience) in\b|\btalent acquisition\b|\brecruit(er|ers|ing|ment)\b|\bscrum master\b|\bcontract(or)? (role|position)\b)/i;

// Job seekers: "looking for a Flutter developer role", "#opentowork".
const JOB_SEEKER =
  /(#opentowork|#open_to_work|\bopen to work\b|\bopen to (new )?(roles|opportunities|positions)\b|\blooking for (a |an )?(new )?([\w/.+-]+ ){0,4}(job|jobs|role|roles|position|positions|opportunity|opportunities|internship|employment)\b|\bseeking (a |an )?(new )?([\w/.+-]+ ){0,3}(job|role|position|employment)\b)/i;

// Selling / self-promotion.
const SELF_PROMOTION =
  /(\b(we help|our (team|clients|services|consultants|experts|ai|platform|solution|solutions|product|products|app|tool)|contact us|dm me|book a (call|demo)|reach out to us|we offer|we (build|provide|deliver)|we have a|as a (leading|certified)|partner of the year|introducing|\d+\+ (products|projects|clients|apps) (shipped|delivered|built)|top \d+\+? [^.]{0,40}(companies|firms|partners|providers|agencies))\b|looking for recommendations\?)/i;

// Freelancers and firms pitching for work, and thought-leadership about
// partners (Apify test, 2026-12-03): "Open to Business & Technology
// Collaborations… Have a business idea…? Let's connect!", "Scaling physical AI
// requires the right engineering partner".
const SELLER_PITCH =
  /\b(open to (business|technology|tech|new|software|project) (and technology )?(collaborations?|projects|opportunities|clients)|(i'?m|i am|we'?re|we are) (inviting|looking to (work|partner) with|open to working with) (business owners|founders|startups|agencies|companies|clients)|have a (business|startup|product|app) idea|my (experience|expertise|portfolio) includes|(requires|needs|takes) the right (engineering|technology|tech|development|software|ai) partner)\b/i;

// A provider introducing itself and listing what it sells (Technology Unlimited
// of Malvern, flagged 2026-12-05: "We are excited to officially introduce ...
// Established in 1997 ... Our core services include: Managed IT ..."). Checked
// over the whole post: a buyer doesn't list "our core services". A new firm's
// launch post too ("We're excited to introduce NEXNODE SERVICES! ... Our key
// areas of work include ...", flagged 2026-12-14).
const PROVIDER_ANNOUNCEMENT =
  /\b(our ((core |key |main |primary )areas of work|areas of (expertise|speciali[sz]ation)) (are|include|includes|cover|span)|you(['’]ve| have) (got )?(a|an|any) (new |upcoming |exciting )?(project|idea|requirement) (to discuss|in mind)[^.?!]{0,40}(connect with|reach out to|contact|message|dm|talk to|get in touch with) (us|me)\b|introduce [^.!?]{0,80}\bto the (linkedin|business) (business )?community|introduce (ourselves|our (company|firm|business|agency))|our (core |key |main |full |range of |suite of )?(services|offerings|capabilities|specialties) (include|includes|cover|span)|follow our page for)\b/i;

// A firm looking for clients and partners, not for help (VSpireInnovations,
// flagged 2026-12-06: "now expanding its reach into international markets. We
// are looking to connect with businesses, technology partners ... to explore
// mutually beneficial business opportunities. We are open to collaborations
// ..."). Checked over the whole post. "Looking to connect with" counts only
// when it is aimed at businesses in general, not at "a NetSuite partner".
const PARTNERSHIP_PITCH =
  /\b((looking|eager|keen|excited) to connect with (businesses|companies|organi[sz]ations|enterprises|clients|founders|startups|business owners|brands)|explore (mutually beneficial|potential|new) (business )?(opportunities|partnerships|collaborations?)|mutually beneficial (business )?(opportunities|partnerships|collaborations?)|open to (b2b )?collaborations?|expanding (its|our) (reach|presence|footprint|operations|services|business) (into|to|in|across)|(build|building) (long-term|strategic|global) partnerships)\b/i;

// The ask is put to the reader: "Are you looking for a reliable technology
// partner ...?" (VSpireInnovations, same post), or "If you're looking for a
// technology partner or have a project to discuss, feel free to connect with
// us" (NexNode Services, flagged 2026-12-14). The text just before the ask is
// checked, so it works on search snippets too.
const ASKS_THE_READER =
  /\b((are|if|whether|when|while|or|and) you|(if|whether|when|while) you['’]re|((is|if|whether|when) )?your (company|business|team|organi[sz]ation|startup|firm)( is)?|do you|(if|whether|when) (you|your (company|business|team|organi[sz]ation|startup|firm)) (are|is)|(for )?(anyone|those|businesses|companies|startups|founders) (who (are|is)|that are)|if (anyone|someone)( is)?)( (currently|also|still|actively|now|just|ever|simply))?\s*$/i;

// A question aimed at the reader ("Need an elite development partner?",
// "Looking for a reliable app developer?") is how agencies advertise, unlike a
// genuine "Can anyone recommend ...?".
// Up to 200 characters: MeeTri Infotech's and CrinPro's questions ran past 90 and
// were taken for asks (flagged 2026-12-19).
const READER_QUESTION = /^(need|looking for|searching for|want|struggling (with|to find))\b[^.?!]{0,200}\?/i;
// Sales copy anywhere in the post.
const SALES_COPY =
  /\b(\d+\+?\s*(years|clients|customers|projects|products|apps|engineers|developers)\b|years of (engineering |industry )?(experience|excellence)|track record|our (portfolio|clients|team of|services|expertise)|we (build|provide|deliver|offer|specialize|help)|book a (call|demo|consultation)|dm (me|us)|get in touch|contact us|visit (our|us)|free consultation|let'?s (talk|connect|build)|our team (helps|can|will|works)|explore our|we asked chatgpt|(top|best) \d+\+?\s|\d+\+? (companies|firms|agencies|partners|vendors) (worth|to consider|you should|in [A-Z])|worth considering|put together a list|list of (the )?(top|best)|compare their)\b/i;

// Words in the post URL slug that mark a job ad, e.g. /posts/name_hiring-nowhiring-finops-...
const HIRING_URL = /linkedin\.com\/posts\/[^/]*?[_-](hiring|nowhiring|wearehiring|jobs?|jobopening|vacancy|vacancies|recruiting|recruitment|careers?|opening|openings)[-_]/i;

// Another IT firm openly asking for engineering / delivery partners for its own
// projects counts as an opportunity (user, 2026-12-14, on Manish Kumar of
// Zenesys, "Looking for Strategic AI Engineering Partners": "we can add
// opportunities like this to the dashboard"). Two things are needed: the ask
// names partners / firms in the plural, and the post says there is work to
// share. Pitches, white-label and "I bring the clients" posts are ruled out
// before this is read.
const PARTNER_ASK =
  /\b(looking for|seeking|searching for|in search of|looking to (partner|connect|collaborate|work|team up) with|looking to (expand|grow|extend|build) our (ecosystem|network|pool|bench|panel) of|looking to (onboard|engage|add))\s[^.?!|]{0,70}\b(partners|firms|companies|agencies|consultancies|vendors)\b/i;
// Not delivery partners: people who sell for the firm, fund it, or buy from it.
const NOT_DELIVERY_PARTNERS =
  /\b((referral|channel|sales|selling|resale|reseller|marketing|media|investment|funding|equity|venture|distribution|go-to-market|gtm|lead[- ]gen(eration)?)( and [a-z]+)? (partners|firms|companies|agencies)|(partners|firms|companies|agencies|businesses) (that |who |which )?(are )?(need|needs|needing|want|wants|wanting|require|requiring|struggling|looking|seeking|searching|interested in our))\b/i;
const WORK_TO_SHARE =
  /\b((growing |strong |healthy |active )?pipeline of [^.?!]{0,40}(projects|engagements|work)|(support|deliver|staff|help with|work on) (our |on |the |these |some )?(upcoming|current|ongoing|active|new|client) (client |customer |ai |software )?(engagements|projects|work)|(upcoming|ongoing|active) (client |customer )?(engagements|projects)|joint(ly)? deliver(y)?|co-?deliver(y)?|subcontract(ing|ors?)?|sub-contract(ing|ors?)?|overflow (work|projects)|project[- ]based (collaborations?|partnerships?|work|engagements?)|(extra|additional) (delivery|engineering|development) capacity)\b/i;

// Page chrome from LinkedIn pages and search snippets.
function cleanPostText(text) {
  return (text || '')
    .replace(/^[^|]{0,80}?['’]s Post\s*-?\s*(LinkedIn)?\s*\/?\s*/i, '')
    .replace(/^[^|]{2,60}\|\s*\d+ comments\s*/i, '') // "Mehul Patel | 37 comments ..."
    .replace(/^[^.|]{0,80}? posted (this|on the)[^.]*?(\.\.\.|\.|…)\s*/i, '')
    .replace(/^[^|]{0,120}\|\s*[^|]{0,60} posted on the( topic)?\s*(\.\.\.|…)?\s*/i, '')
    .replace(/\b(Close menu|Report this (post|comment);?|Like Comment|\d+mo\.?)\b\.?/gi, ' ')
    .replace(/^[A-Z][a-z]+ \d{1,2}, \d{4}\.\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Firms whose ask the team chose to ignore, though others like it count:
// Zenesys (user, 2026-12-14: "ignore this lead").
const IGNORED_FIRMS = /\bzenesys\b/i;

/** An IT firm's ask for delivery partners (PARTNER_ASK above), or null. */
function partnerAsk(clean) {
  const match = WORK_TO_SHARE.test(clean) ? PARTNER_ASK.exec(clean) : null;
  if (!match) return null;
  return NOT_DELIVERY_PARTNERS.test(clean.slice(match.index, match.index + match[0].length + 40)) ? null : match;
}

/**
 * Find the ask in the post: the request phrase plus what follows it.
 * Returns { text, index } or null.
 */
function findAsk(text) {
  const clean = cleanPostText(text);
  // A NetSuite consultant ask first: "We need a NetSuite consultant ... Any
  // recommendations?" would otherwise be read from the bare "Any recommendations".
  const direct = NETSUITE_CONSULTANT_ASK.exec(clean) || ASK.exec(clean);
  const match = direct || partnerAsk(clean);
  if (!match) return null;
  // Include a leading "I'm"/"We're"/"Hi network" and up to ~160 chars after the phrase.
  const start = Math.max(0, clean.lastIndexOf(' ', Math.max(0, match.index - 25)));
  const lead = clean.slice(start, match.index);
  const prefix = /\b(i'?m|i am|we'?re|we are|hi|hello|network|friends|everyone)\b/i.test(lead) ? lead.trim() + ' ' : '';
  const after = clean.slice(match.index, match.index + match[0].length + 160);
  const end = after.search(/[.?!](\s|$)/);
  const ask = (prefix + (end > match[0].length ? after.slice(0, end + 1) : after)).trim();
  // The ask up to where the snippet is cut ("..." / "…") or the sentence ends.
  const cut = clean.slice(match.index).search(/(\.\.\.|…|[.?!](\s|$))/);
  const askOnly = cut > 0 ? clean.slice(match.index, match.index + cut) : after;
  return {
    text: ask,
    askOnly,
    before: clean.slice(0, match.index + match[0].length),
    // The few words just before the request phrase ("Are you ").
    preceding: clean.slice(Math.max(0, match.index - 40), match.index),
    leadIn: clean.slice(Math.max(0, match.index - 160), match.index),
    fromAsk: clean.slice(match.index),
    around: clean.slice(Math.max(0, match.index - 60), match.index + match[0].length + 200),
    // The ask is inside quotation marks: someone quoting others' asks (an advert).
    quoted: /["“‘]\s*$/.test(clean.slice(Math.max(0, match.index - 3), match.index)),
  };
}

/**
 * @returns {{ ok: boolean, reason?: string, ask?: string }}
 */
function classifyLinkedInPost(url, text) {
  if (IGNORED_FIRMS.test(text || '')) return { ok: false, reason: 'the team chose to ignore this firm' };
  // Asking for a NetSuite consultant can sound like hiring; a job advert is still out.
  const netsuiteHire = netsuiteConsultantAsk(text);
  if (HIRING_URL.test(url || '')) return { ok: false, reason: 'job ad (hiring in post URL)' };
  if ((HIRING.test(text || '') || (NETSUITE_CONSULTANT_ASK.test(text || '') && JOB_ADVERT.test(text || ''))) && !netsuiteHire) return { ok: false, reason: 'job ad / recruiting' };
  if (JOB_SEEKER.test(cleanPostText(text))) return { ok: false, reason: 'job seeker' };
  if (EXECUTIVE_ROLE.test(cleanPostText(text))) return { ok: false, reason: 'looking for a fractional / interim executive (a role, not a delivery partner)' };
  if (RESELLER.test(cleanPostText(text))) return { ok: false, reason: 'reseller looking for a delivery partner (not a buyer)' };
  if (CONTENT_MARKETING.test(cleanPostText(text))) return { ok: false, reason: 'article / list of companies (content marketing)' };
  if (SELLER_PITCH.test(cleanPostText(text))) return { ok: false, reason: 'self-promotion' };
  if (PROVIDER_ANNOUNCEMENT.test(cleanPostText(text))) return { ok: false, reason: 'self-promotion (a provider introducing its services)' };
  if (PARTNERSHIP_PITCH.test(cleanPostText(text))) return { ok: false, reason: 'self-promotion (a firm looking for clients and partners)' };
  const ask = findAsk(text);
  if (!ask) return { ok: false, reason: SELF_PROMOTION.test(text || '') ? 'self-promotion' : 'not asking for a provider' };
  if (ask.quoted) return { ok: false, reason: 'quoting other people’s asks (marketing)' };
  // "Are you looking for a reliable technology partner?": asking the reader is an advert.
  if (ASKS_THE_READER.test(ask.preceding)) {
    return { ok: false, reason: 'self-promotion (asks the reader if they need a provider)' };
  }
  // "Looking for the right NetSuite partner for your energy company?": a question to the reader is an advert.
  if (READER_QUESTION.test(ask.fromAsk) && /^[^?]{0,120}\bfor (your|you)\b[^?]*\?/i.test(ask.fromAsk)) return { ok: false, reason: 'self-promotion' };
  // Only the author's own text up to the ask: replies from vendors come after it.
  if (SELF_PROMOTION.test(ask.before)) return { ok: false, reason: 'self-promotion' };
  if (THIRD_PARTY_ASK.test(`${ask.before.slice(-120)} ${ask.around}`) || CUSTOMERS_NEED.test(ask.before)) {
    return { ok: false, reason: 'statement about what other companies look for (a provider’s marketing post)' };
  }
  if (NOT_A_REAL_ASK.test(ask.around) || OTHERS_POSTS.test(ask.leadIn) || AWARENESS.test(cleanPostText(text))) {
    return { ok: false, reason: 'rhetorical or second-hand' };
  }
  // A question to the reader followed by a sales pitch is an advert.
  if (READER_QUESTION.test(ask.fromAsk) && SALES_COPY.test(cleanPostText(text))) return { ok: false, reason: 'self-promotion' };
  // The service being asked for must be in the ask itself, not elsewhere on the page.
  if (WEBSITE_WORK.test(ask.askOnly) && !APPLICATION_WORK.test(ask.askOnly)) {
    return { ok: false, reason: 'website development (not an Amzur service)' };
  }
  if (cadCamNeed(ask.askOnly)) return { ok: false, reason: 'CAD / CAM software (not an Amzur service)' };
  if (salesforceNeed(ask.askOnly)) return { ok: false, reason: 'Salesforce work (not an Amzur service)' };
  if (sapNeed(ask.askOnly)) return { ok: false, reason: 'SAP work (not an Amzur service)' };
  const otherErp = otherErpNeed(ask.askOnly, { before: ask.before });
  if (otherErp) return { ok: false, reason: otherErpReason(otherErp) };
  if (cybersecurityNeed(ask.askOnly)) return { ok: false, reason: 'cybersecurity (not an Amzur service)' };
  if (!AMZUR_SERVICE.test(ask.askOnly)) return { ok: false, reason: 'not asking for an Amzur service' };
  return { ok: true, ask: ask.text };
}

/**
 * Needs Amzur doesn't take on, for any kind of lead (job post, RFP, tender,
 * news), judged on its title / headline: website-only work, fractional /
 * interim executive roles, Shopify store work, CAD / CAM software, Salesforce,
 * SAP, telecoms and cybersecurity.
 * LinkedIn posts get these and more checks in classifyLinkedInPost.
 * @returns {string|null} the reason, or null when the need is in scope
 */
// Shopify store work (set-up, migration, themes, store upkeep): Amzur no
// longer offers it (2026 MQL sheet). Enterprise integrations that happen to
// involve Shopify (e.g. a card-programme integration) are not caught.
const SHOPIFY_STORE_WORK =
  /\b(shopify (store|site|website|theme|migration|setup|set-up|plus store)|(store|site) (setup|set-up|migration)\b.{0,60}\bshopify|(migrat\w*|mov(e|ing)|switch(ing)?) (it |our store |the store )?(to|from|onto) shopify|shopify (app integration & setup|ongoing support))\b/i;

// CAD / CAM software and CNC work (design, drafting, machining software and
// its licences, set-up, programming): Amzur doesn't do it and has no
// experience in it (user, 2026-12-07, for manufacturing). Not in Amzur's
// product engineering stack (amzur.com/software-solutions/digital-product-engineering:
// React, Next.js, Node.js, Python, Java, .NET, AWS, Azure, Kubernetes, Docker,
// PostgreSQL, MongoDB, OpenAI / Gemini / Claude, RAG). A need that is mainly
// ERP / MES / CRM work and also mentions CAD (an ERP-to-CAD integration) stays.
const CAD_CAM_WORK =
  /\b(cad\/cam|cad-cam|cad\/cae|computer[- ]aided (design|manufacturing|drafting)|(cad|cam|cae) (software|system|systems|tools?|licen[cs]es?|services|design|drafting|modell?ing|programming|seats?|upgrade|implementation|platform|solution|solutions)|cnc (programming|programmer|software|machining)|solidworks|autocad|mastercam|catia|creo parametric|siemens nx|fusion 360|g-code|toolpaths?)\b/i;
const MAIN_NEED_NOT_CAD = /\b(erp|netsuite|sap|dynamics 365|business central|mes|manufacturing execution|crm|salesforce)\b/i;

function cadCamNeed(text) {
  const value = String(text || '');
  return CAD_CAM_WORK.test(value) && !MAIN_NEED_NOT_CAD.test(value);
}

// Job postings: the whole posting counts. A role that asks for CAD / CAM
// experience, even as one option among others, is one Amzur can't staff
// (RE:BUILD, flagged 2026-12-07: "Forward Deployed Software Engineer -
// Manufacturing Systems" wanting "experience in at least one of manufacturing
// software, CAD/CAM software, robotics ... or MES").
function cadCamJob(jobText) {
  return CAD_CAM_WORK.test(String(jobText || ''));
}

// Salesforce: Amzur doesn't do Salesforce work (user, 2026-12-07: "amzur
// don't do salesforce, so we can ignore any role who are asking for it").
// "Salesforce Ventures" (an investor) and "Salesforce Tower" aren't the
// platform. Salesforce named in NetSuite / ERP work (a NetSuite-Salesforce
// integration) is NetSuite work, which Amzur does.
const SALESFORCE = /\bsalesforce\b(?!\s+(ventures|tower|park|arena|foundation)\b)/i;
const NETSUITE_WORK = /\b(netsuite|erp)\b/i;

// A Salesforce role is one whose title names it (Salesforce Developer /
// Admin / Consultant, SFDC Engineer). Other IT roles that integrate with
// Salesforce among other systems are kept (user, 2026-12-07: "we can take
// other IT roles, ignoring salesforce roles"). Salesforce's own product names
// count too (Adyen's "Manager, Service Cloud", 2026-12-08).
const SALESFORCE_TITLE = /\b(salesforce|sfdc|(service|sales|marketing|commerce|experience) cloud|pardot)\b(?!\s+(ventures|tower|park|arena|foundation)\b)/i;

/** A job title that is a Salesforce role. */
function salesforceRole(title) {
  return SALESFORCE_TITLE.test(String(title || ''));
}

// Contract Salesforce people are wanted, though (user, 2026-12-09: "In
// Contract we want ServiceNow, Salesforce roles"): IT Staffing supplies them.
const CONTRACT_STAFFING =
  /\b(contract[- ]to[- ]hire|c2h|contractors?|contract ([\w.-]+ ){0,2}?(roles?|positions?|developers?|admins?|administrators?|consultants?|engineers?|resources?|staff(ing)?)|staff augmentation)\b|\(contract\)|[-–,]\s*contract(or)?\b/i;

/** A need (LinkedIn ask, enquiry, RFP) for Salesforce work that isn't NetSuite work or contract staffing. */
function salesforceNeed(text) {
  const value = String(text || '');
  return SALESFORCE.test(value) && !NETSUITE_WORK.test(value) && !CONTRACT_STAFFING.test(value.replace(/\bgovernment contractors?\b/gi, ''));
}

// SAP: Amzur doesn't offer SAP work (user, 2026-12-07: "we dont do SAP related
// offerings, ignore leads related to this"). Bare "SAP" is matched in capitals
// only (not "sap" the word); "SAP Center" is an arena. Moving off SAP (to
// NetSuite or another ERP) is ERP work Amzur can pitch, so it stays.
const SAP_WORDS = /(\bSAP\b(?!\s+([Cc]ent(er|re)|[Aa]rena|[Gg]arden)\b)|\bS\/?4 ?HANA\b|\bSAP ECC\b)/;
const SAP_PRODUCTS = /\b(s\/?4 ?hana|successfactors|sap ariba|sap business one|sap b1|sap concur|abap)\b/i;
const OFF_SAP = /\b((mov\w*|migrat\w*|transition\w*|switch\w*|get\w*)( away)? (from|off)|replac\w*|sunset\w*|outgr[eo]w\w*|leav\w*|exit\w*)(\s+[\w/-]+){0,2}?\s+(SAP|s\/?4 ?hana)\b|\bnetsuite\b/i;

/** Text that names SAP (or one of its products). */
function mentionsSap(text) {
  const value = String(text || '');
  return SAP_WORDS.test(value) || SAP_PRODUCTS.test(value);
}

/** A need (LinkedIn ask, enquiry, RFP, tender) for SAP work: SAP named, and not a move off SAP or NetSuite work. */
function sapNeed(text) {
  const value = String(text || '');
  return mentionsSap(value) && !OFF_SAP.test(value);
}

// An SAP role is one whose title names SAP or its products (SAP Basis
// Consultant, ABAP Developer, S/4HANA Architect, SuccessFactors Analyst).
const SAP_TITLE = /(\bSAP\b|\b(sap|s\/?4 ?hana|abap|successfactors|ariba|sap bw|bw\/4hana|fiori)\b)/i;

/** A job title that is an SAP role. */
function sapRole(title) {
  return SAP_TITLE.test(String(title || '').replace(/\bsap center\b/i, ''));
}

// ERP systems other than NetSuite: Amzur's ERP work is NetSuite only (user,
// 2026-12-14: "We only do NetSuite ERPs", after Conduct, hiring for SAP, was
// filed under ERP). "Sage", "Infor" and "Workday" are matched in capitals, and
// "Dynamics" only as Microsoft's product; Dynamics CRM is not an ERP.
const ERP_HELP = '(?= (erp|partners?|consult\\w*|implement\\w*|support|develop\\w*|experts?|specialists?|integrat\\w*|upgrade|migration|customi[sz]ation|rollout)\\b)';
const OTHER_ERPS = [
  ['Dynamics', new RegExp(`(\\b([Mm]icrosoft|MS) [Dd]ynamics\\b|\\b[Dd]ynamics (365|GP|NAV|AX|SL|gp|nav|ax|sl)\\b|\\b[Dd]365\\b|\\b[Bb]usiness [Cc]entral\\b|\\b[Nn]avision\\b|\\bDynamics\\b${ERP_HELP})(?! (365 )?(for )?(CRM|crm|[Ss]ales|[Cc]ustomer|[Mm]arketing|[Ff]ield)\\b)`)],
  ['Odoo', /\bodoo\b/i],
  ['ERPNext', /\berpnext\b/i],
  ['Sage', new RegExp(`(\\b[Ss]age (50|100|200|300|500|1000|[Ii]ntacct|[Xx]3|[Ee]volution|ERP|erp)\\b|\\b[Ii]ntacct\\b|\\bSage\\b${ERP_HELP})`)],
  ['Workday', /\bWorkday\b/],
  ['Epicor', /\bepicor\b/i],
  ['Acumatica', /\bacumatica\b/i],
  ['Infor', /\bInfor\b/],
  ['Syspro', /\bsyspro\b/i],
  ['IFS', /\bIFS (cloud|erp|applications)\b/i],
  ['Oracle', /\b(oracle (fusion|cloud erp|erp|ebs|e-?business suite|financials)|jd edwards|peoplesoft)\b/i],
];
const NETSUITE = /\bnet ?suite\b/i;
// The system they are leaving: "moving off Sage 100", "replace our old Dynamics GP".
const LEAVING = /\b((mov|migrat|transition|switch|convert|com|get)\w*( \w+){0,3}? (from|off)|replac\w*|sunset\w*|outgr[eo]w\w*|leav\w*|exit\w*|retir\w*)( (our|its|their|your|this|the|a|an|old|legacy|current|existing|microsoft|ms|of)){0,4} $/i;
// They want an ERP and haven't chosen one: "looking for a new ERP", "ERP options".
const NO_SYSTEM_CHOSEN =
  /\b((an?|new|right|best|which|what|better|different|modern|another|other|various|several|replacement) ([\w-]+ ){0,2}?erps?\b(?! ([\w-]+ ){0,2}?(partners?|consult\w*|experts?|specialists?|implementers?|developers?|support|firm|company|agency))|erp (options|systems|platforms|alternatives)|alternatives? to)\b/i;
const CHOSEN = /\b(chosen|chose|selected|decided (on|to)|going with|gone with|went with|picked|settled on|signed (up )?(for|with))\b/i;
const COMPARING = /\b(or|vs\.?|versus|compar\w*|evaluat\w*|between|consider\w*|shortlist\w*|explor\w*|weigh\w*)\b/i;
const ROLLING_OUT = /\b(implement\w*|roll(ing|ed)?[- ]?out|deploy\w*|go(ing)?[- ]live|chosen|chose|selected|upgrad\w*|customi[sz]\w*)\b[^.?!]{0,40}$/i;
// The need is a software build that happens to connect to their ERP.
const SOFTWARE_BUILD = /\b(custom (software|application|app|portal)|software development|(mobile|web) app(lication)?s?|app(lication)? development|(customer|supplier|patient|vendor) portal|machine learning|ai (solution|agent|assistant|development)|data (warehouse|platform|engineering))\b/i;

/** The ERP systems other than NetSuite (and SAP, see mentionsSap) the text names. */
function otherErpsNamed(text) {
  const value = String(text || '');
  return OTHER_ERPS.filter(([, pattern]) => pattern.test(value)).map(([name]) => name);
}

/** The ERP systems named, leaving out the ones they are moving away from. */
function erpsWanted(text) {
  const value = String(text || '');
  return OTHER_ERPS.filter(([, pattern]) =>
    [...value.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))].some((match) => !LEAVING.test(value.slice(0, match.index)))
  ).map(([name, pattern]) => ({ name, pattern }));
}

/**
 * A need for an ERP system other than NetSuite: Dynamics, Odoo, Sage, Workday ...
 * Kept: NetSuite named too, moving off that system, no system chosen yet or
 * comparing several, contract people (IT Staffing), and software builds.
 * @param {string} ask What is asked for (the ask itself, or a headline).
 * @param {{ before?: string }} [options] The post's text before the ask.
 * @returns {string|null} the system's name
 */
function otherErpNeed(ask, { before = '' } = {}) {
  const value = String(ask || '');
  const all = `${before} ${value}`;
  if (NETSUITE.test(all) || CONTRACT_STAFFING.test(value) || SOFTWARE_BUILD.test(value)) return null;
  if (NO_SYSTEM_CHOSEN.test(all) && !CHOSEN.test(all)) return null;
  const wanted = erpsWanted(value);
  if (wanted.length) return wanted.length > 1 && COMPARING.test(value) ? null : wanted[0].name;
  // "We are rolling out Odoo. Can anyone recommend an implementation partner?"
  const earlier = erpsWanted(before);
  if (earlier.length !== 1) return null;
  const at = [...before.matchAll(new RegExp(earlier[0].pattern.source, `${earlier[0].pattern.flags}g`))];
  return at.some((match) => ROLLING_OUT.test(before.slice(0, match.index))) ? earlier[0].name : null;
}

const otherErpReason = (name) => `${name === 'Oracle' ? 'Oracle ERP' : name} work (Amzur only does NetSuite ERP)`;

// Telecoms infrastructure: phone systems, unified communications, VoIP, PBX,
// handsets, cabling, radio and broadband networks. Amzur doesn't do it (user,
// 2026-12-09, after the City of Durham's "RFP for Phone System Modernization",
// filed under Legacy Modernization for its "Modernization"). A software need
// that integrates telephony (a CRM with click-to-call) stays.
const TELECOMS_WORK =
  /\b((tele)?phone systems?|telephone (equipment|services|lines)|telephony|unified communications?|ucaas|voip|voice over ip|pbx|ip phones?|handsets?|desk phones?|structured cabling|(network|data|voice) cabling|fib(er|re)[- ]optic|fib(er|re) (network|installation|build|expansion)|two[- ]way radios?|land mobile radio|radio (system|network|communications?) (upgrade|replacement|system)?|p25 radio|cell(ular)? towers?|distributed antenna|broadband (expansion|deployment|infrastructure|network)|telecom(munication)?s? (infrastructure|services|equipment|system|systems|network))\b/i;
const MAIN_NEED_SOFTWARE = /\b(erp|netsuite|crm|software development|application development|custom software|web application|mobile app)\b/i;

/** A need for telecoms infrastructure that isn't a software need. */
function telecomsNeed(text) {
  const value = String(text || '');
  return TELECOMS_WORK.test(value) && !MAIN_NEED_SOFTWARE.test(value);
}

// Cybersecurity: Amzur doesn't offer it (user, 2026-12-03, and 2026-12-09:
// "remove cybersecurity from completely everywhere, we dont offer it"), e.g.
// Pension Fund CMR's "Tender for Cybersecurity Platform". SOC 2 / HIPAA
// compliance named in a software need isn't security work, and a need that is
// mainly software or ERP work that also mentions security stays.
const CYBERSECURITY_WORK =
  /\b(cyber ?security|cyber (defen[cs]e|resilience|risk|threats?|attacks?|insurance|operations)|information security|infosec|penetration test\w*|pen ?test\w*|vulnerability (assessments?|scan\w*|management)|security operations cent(er|re)|soc (services|analysts?|monitoring|as a service)|siem|managed (detection|security)|endpoint (protection|security|detection)|firewalls?|zero trust|ransomware|security (audits?|assessments?|awareness training))\b/i;

/** A need for cybersecurity work that isn't a software need. */
function cybersecurityNeed(text) {
  const value = String(text || '');
  return CYBERSECURITY_WORK.test(value) && !MAIN_NEED_SOFTWARE.test(value);
}

function outOfScopeNeed(text) {
  const value = String(text || '');
  if (salesforceNeed(value)) return 'Salesforce work (not an Amzur service)';
  if (sapNeed(value)) return 'SAP work (not an Amzur service)';
  if (SHOPIFY_STORE_WORK.test(value)) return 'Shopify store work (Amzur no longer offers Shopify)';
  if (cadCamNeed(value)) return 'CAD / CAM software (not an Amzur service)';
  if (telecomsNeed(value)) return 'telecoms / phone system work (not an Amzur service)';
  if (cybersecurityNeed(value)) return 'cybersecurity (not an Amzur service)';
  if (WEBSITE_WORK.test(value) && !APPLICATION_WORK.test(value)) return 'website development (not an Amzur service)';
  if (EXECUTIVE_TITLE.test(value) || EXECUTIVE_ROLE.test(value)) return 'a fractional / interim executive role, not a delivery partner';
  return null;
}

module.exports = { classifyLinkedInPost, netsuiteConsultantAsk, outOfScopeNeed, telecomsNeed, cybersecurityNeed, findAsk, cleanPostText, SHOPIFY_STORE_WORK, cadCamNeed, cadCamJob, salesforceRole, salesforceNeed, sapRole, sapNeed, mentionsSap, otherErpNeed, otherErpsNamed, otherErpReason };
