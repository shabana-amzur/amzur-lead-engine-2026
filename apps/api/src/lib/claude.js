// Claude (Anthropic API) for the lead engine's AI checks: eligibility
// ("Can Amzur apply?"), RFP deadlines, vendor intent, company industry,
// NetSuite hiring and company news. Replaced OpenAI on 2026-12-08 (the OpenAI
// account's billing went inactive on 7 Dec; the user chose Claude Sonnet 5.5
// for all six checks). CommonJS so scripts and tests can use it.
//
// askJson() returns the model's JSON answer as an object, or null when the
// model can't answer (no key, no credit, refusal, unreadable reply). Callers
// then fall back to their rules, as they did with OpenAI. A bad key, no
// credit or a spend limit stops every later call in this process, and
// aiUnavailable() says why (shown by "Run check" on the lead page).

const Anthropic = require('@anthropic-ai/sdk');

const Client = Anthropic.default || Anthropic;
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

let client = null;
let stopped = null;

/** Why the AI checks are off, or null when they can run. */
function aiUnavailable() {
  if (stopped) return stopped;
  return process.env.ANTHROPIC_API_KEY ? null : 'ANTHROPIC_API_KEY is not set';
}

function stopReason(error) {
  if (error instanceof Client.AuthenticationError) return 'the Anthropic API key was refused';
  if (error instanceof Client.PermissionDeniedError) return `the Anthropic API key has no access to ${MODEL}`;
  if (error instanceof Client.NotFoundError) return `the model ${MODEL} was not found`;
  if (error instanceof Client.PaymentRequiredError) return "the Anthropic account's billing needs attention (no credit)";
  if (Client.EnforcedSpendLimitReachedError && error instanceof Client.EnforcedSpendLimitReachedError) return "the Anthropic account's spend limit has been reached";
  return null;
}

/** The JSON object in a reply, also when it is wrapped in a code fence or a sentence. */
function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * Ask Claude for a JSON object.
 * @param {{ system: string, user: string, label: string, effort?: 'low'|'medium'|'high', maxTokens?: number, timeout?: number, maxRetries?: number }} request
 * @returns {Promise<object|null>}
 */
async function askJson({ system, user, label, effort = 'low', maxTokens = 2000, timeout = 45000, maxRetries = 1 }) {
  if (aiUnavailable()) return null;
  if (!client) client = new Client({ apiKey: process.env.ANTHROPIC_API_KEY });
  try {
    const response = await client.beta.messages.create(
      {
        model: MODEL,
        max_tokens: maxTokens,
        // Thinking on Sonnet 5.5 is adaptive by default; effort sets how much (and the cost).
        output_config: { effort },
        // A policy decline is retried on Claude Sonnet 5 inside the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system,
        messages: [{ role: 'user', content: `${user}\n\nReply with the JSON object only.` }],
      },
      { timeout, maxRetries }
    );
    if (response.stop_reason === 'refusal') {
      console.warn(`${label}: Claude declined (${response.stop_details?.category || 'no category'}).`);
      return null;
    }
    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
    const parsed = parseJson(text);
    if (!parsed) console.warn(`${label}: Claude's reply was not JSON (stop: ${response.stop_reason}).`);
    return parsed;
  } catch (error) {
    const reason = stopReason(error);
    if (reason) {
      stopped = reason;
      console.warn(`${label}: AI checks paused, ${reason}.`);
    } else {
      console.warn(`${label} failed:`, error?.message);
    }
    return null;
  }
}

module.exports = { askJson, aiUnavailable, parseJson, CLAUDE_MODEL: MODEL };
