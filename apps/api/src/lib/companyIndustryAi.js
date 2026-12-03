// What kind of company a lead is, from the AI (OpenAI), when its LinkedIn
// industry isn't known: lib/techCompany.js removes software / internet product
// companies and IT services firms (decided 2026-12-03). The model knows most
// companies by name (Airbnb, Twilio, Quisitive). The answer is stored on the
// lead (signals.company.aiIndustry), so each company is asked about once.
// Without OPENAI_API_KEY, or with no credits, it returns null and only the
// rules in techCompany.js apply. CommonJS so scripts and tests can use it.

const MODEL = process.env.OPENAI_INTENT_MODEL || 'gpt-4o-mini';
let openai = null;
let disabled = !process.env.OPENAI_API_KEY;
const cache = new Map();

const PROMPT = `Classify a company for a B2B IT services firm's lead list.
Answer with exactly one category:
- "Software / internet product company": its main business is software, SaaS, apps, an online platform or marketplace, or internet services (e.g. Airbnb, Twilio, Dropbox, a fintech app).
- "IT services / consulting firm": it sells IT services, software development, consulting, staffing or managed IT to other companies.
- "Other industry": any other business (manufacturer, retailer, hospital, insurer, utility, bank, distributor...), even if it uses or builds software internally.
Return only JSON: {"category": "...", "industry": "<the company's industry in a few words>"}.`;

/**
 * @param {{ name: string, website?: string|null, description?: string|null, context?: string }} company
 * @returns {Promise<string|null>} e.g. "Software / internet product company", or null when unknown
 */
async function aiCompanyIndustry({ name, website = null, description = null, context = '' }) {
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
          content: `Company: ${name}\nWebsite: ${website || 'unknown'}\nDescription: ${(description || '').slice(0, 600) || 'unknown'}\nContext: ${(context || '').slice(0, 400) || 'none'}`,
        },
      ],
    });
    const parsed = JSON.parse(completion.choices[0].message.content || '{}');
    const category = ['Software / internet product company', 'IT services / consulting firm', 'Other industry'].find(
      (c) => c.toLowerCase() === String(parsed.category || '').toLowerCase()
    );
    const answer = category ? `${category}${parsed.industry ? `: ${String(parsed.industry).slice(0, 60)}` : ''}` : null;
    cache.set(key, answer);
    return answer;
  } catch (error) {
    // Bad key, no access or no credits: stop asking for this run.
    if ([401, 403, 404].includes(error?.status) || error?.code === 'insufficient_quota') {
      disabled = true;
      console.warn(`Company-industry AI check unavailable (${error.status || error.code}); rules only.`);
    }
    return null;
  }
}

module.exports = { aiCompanyIndustry };
