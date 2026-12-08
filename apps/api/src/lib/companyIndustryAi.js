// What kind of company a lead is, from the AI (OpenAI), when its LinkedIn
// industry isn't known: lib/techCompany.js removes IT services firms (decided
// 2026-12-03); software / internet product companies are leads again (2026-12-06). The model knows most
// companies by name (Airbnb, Twilio, Quisitive). The answer is stored on the
// lead (signals.company.aiIndustry), so each company is asked about once.
// Without OPENAI_API_KEY, or with no credits, it returns null and only the
// rules in techCompany.js apply. CommonJS so scripts and tests can use it.

// A larger model than the intent check: few companies, and small models mistake
// consulting firms for IT firms (Sodali & Co., 2026-12-03).
const MODEL = process.env.OPENAI_INDUSTRY_MODEL || 'gpt-4o';
let openai = null;
let disabled = !process.env.OPENAI_API_KEY;
const cache = new Map();

const PROMPT = `Classify a company for a B2B IT services firm's lead list.
Answer with exactly one category:
- "Software / internet product company": its main business is its own software, SaaS, app, online platform or marketplace, or internet service (e.g. Airbnb, Twilio, Dropbox, Robinhood, a fintech or insurtech app). A company selling its own technology platform counts here even when experts deliver part of it (e.g. Karat's interviewing platform).
- "IT services / consulting firm": what it sells is IT work for clients: software development, IT consulting, IT staffing or managed IT. Management, financial, legal, translation, engineering, energy or other non-IT consulting is NOT this category.
- "Other industry": any other business (manufacturer, energy or utility company, retailer, airline, hospital, insurer, bank, distributor, advisory firm, research institute, non-profit...), even if it uses or builds software internally.
- "Unknown": you don't recognise the company and the details given don't say what it does.
Use what you know about the company (most are real, named companies such as Zeta Global or Karat), together with the details given.
Use the LinkedIn industry, website and description when given; they describe the company itself. If the website seems to belong to a different company than the name and description, trust the description. The context only says why it is a lead: a company hiring developers or IT staff tells you nothing about what it sells.
Return only JSON: {"category": "...", "industry": "<the company's industry in a few words>", "confidence": "high" | "medium" | "low"}.`;

/**
 * @param {{ name: string, website?: string|null, description?: string|null, context?: string }} company
 * @returns {Promise<string|null>} e.g. "Software / internet product company", or null when unknown
 */
async function aiCompanyIndustry({ name, website = null, description = null, context = '', linkedinIndustry = null }) {
  if (disabled || !name) return null;
  const key = `${name}|${website || ''}`.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  if (!openai) {
    const OpenAI = require('openai');
    openai = new (OpenAI.default || OpenAI)({ apiKey: process.env.OPENAI_API_KEY });
  }
  try {
    const completion = await openai.chat.completions.create({
      model: MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PROMPT },
        {
          role: 'user',
          content: `Company: ${name}\nWebsite: ${website || 'unknown'}\nLinkedIn industry: ${linkedinIndustry || 'unknown'}\nDescription: ${(description || '').slice(0, 600) || 'unknown'}\nContext (why it is a lead): ${(context || '').slice(0, 400) || 'none'}`,
        },
      ],
    });
    const parsed = JSON.parse(completion.choices[0].message.content || '{}');
    const category = ['Software / internet product company', 'IT services / consulting firm', 'Other industry', 'Unknown'].find(
      (c) => c.toLowerCase() === String(parsed.category || '').toLowerCase()
    );
    // Only a confident IT services answer counts (it removes the lead);
    // anything less is stored as "Unsure" so the lead stays.
    const removing = category && /^it services/i.test(category);
    const label = removing && parsed.confidence !== 'high' ? `Unsure (${category}, ${parsed.confidence || 'no'} confidence)` : category;
    const answer = label ? `${label}${parsed.industry ? `: ${String(parsed.industry).slice(0, 60)}` : ''}` : null;
    cache.set(key, answer);
    return answer;
  } catch (error) {
    // Bad key, no access or no credits: stop asking for this run.
    if ([401, 403, 404].includes(error?.status) || ['insufficient_quota', 'billing_not_active'].includes(error?.code)) {
      disabled = true;
      console.warn(`Company-industry AI check unavailable (${error.status || error.code}); rules only.`);
    }
    return null;
  }
}

module.exports = { aiCompanyIndustry };
