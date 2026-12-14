/**
 * Turns a guest's message into tasks and notes with a chat model.
 *
 * Groq is the default (OpenAI-compatible, fast and free to start), but any
 * OpenAI-compatible endpoint works through AI_BASE_URL. The model's answer is
 * never trusted as-is: parseInterpretation() only lets through a small, typed
 * shape, and anything doubtful is handed to staff instead of being applied.
 */

const SYSTEM_PROMPT = `You are the housekeeping assistant for a small hotel. You turn one guest request into concrete work for the housekeeping team.

Reply with a single JSON object and nothing else:
{
  "confidence": "high" or "low",
  "reason": "one short sentence, only when confidence is low",
  "items": [
    { "type": "task", "title": "short imperative instruction", "priority": "normal" or "high" },
    { "type": "note", "text": "context worth keeping" }
  ],
  "skip_cleaning": true or false
}

Rules:
- "task" is something a staff member must physically do: towels, pillows, a repair, an extra bed, luggage help.
- "note" is a fact from the guest's own words that a task title cannot carry, for example "Travelling with a 6-month-old" or "Allergic to feather pillows". Never write a note that repeats the room number, the guest's name, the dates, or anything already said in a task title.
- Use only what the guest actually wrote. Never invent details, allergies, names or preferences.
- Keep titles short and imperative, for example "Bring 2 extra towels". At most 4 items; merge duplicates.
- skip_cleaning is true only when the guest explicitly declines cleaning today. Do not also add an item about it.
- If the message is vague, unrelated to the room, or you are unsure what to do, set confidence "low", leave items empty, and explain in reason.
- If the guest asks for something housekeeping cannot do (a refund, a room change, a late checkout fee), set confidence "low" and explain in reason.
- Never include anything the guest did not ask for.
- Most messages produce tasks and no notes. A note is the exception, not a summary.`;

export class AiError extends Error {
  constructor(message, code = 'ai_failed') {
    super(message);
    this.name = 'AiError';
    this.code = code;
  }
}

function tidy(value, max) {
  if (typeof value !== 'string') return '';
  // Drop control characters, collapse whitespace, keep it short.
  const clean = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > max ? clean.slice(0, max).trim() : clean;
}

/** Strict, small shape. Unknown fields and invalid items are dropped. */
export function parseInterpretation(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AiError('The model did not return an object.', 'ai_bad_output');
  }

  const seen = new Set();
  const items = [];

  for (const item of Array.isArray(raw.items) ? raw.items.slice(0, 6) : []) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'task') {
      const title = tidy(item.title, 120);
      const key = `task:${title.toLowerCase()}`;
      if (title.length >= 2 && !seen.has(key)) {
        seen.add(key);
        items.push({
          type: 'task',
          title,
          priority: item.priority === 'high' ? 'high' : 'normal',
        });
      }
    } else if (item.type === 'note') {
      const text = tidy(item.text, 240);
      const key = `note:${text.toLowerCase()}`;
      if (text.length >= 2 && !seen.has(key)) {
        seen.add(key);
        items.push({ type: 'note', text });
      }
    }
    if (items.length >= 4) break;
  }

  return {
    confidence: raw.confidence === 'high' ? 'high' : 'low',
    reason: tidy(raw.reason, 200),
    items,
    skipCleaning: raw.skip_cleaning === true,
  };
}

function readContent(body) {
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('')
      .trim();
  }
  return '';
}

function looseJson(text) {
  const trimmed = text.trim();
  const withoutFence = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(withoutFence);
  } catch {
    const start = withoutFence.indexOf('{');
    const end = withoutFence.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(withoutFence.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new AiError('The model answered, but not in the shape we asked for.', 'ai_bad_output');
  }
}

export function createAiClient(env = process.env) {
  const apiKey = (env.AI_API_KEY || '').trim();
  const baseUrl = (env.AI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
  const model = env.AI_MODEL || 'openai/gpt-oss-120b';
  const timeoutMs = Number(env.AI_TIMEOUT_MS) || 12_000;

  async function call(payload) {
    const started = Date.now();
    let response;
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new AiError('The AI took too long to answer.', 'ai_timeout');
      }
      throw new AiError('The AI service could not be reached.', 'ai_unreachable');
    }
    return { response, started };
  }

  return {
    configured: Boolean(apiKey),
    model,

    async interpret({ text, room, today }) {
      if (!apiKey) {
        throw new AiError('The AI is not configured on this server.', 'ai_not_configured');
      }

      const user = [
        `Room ${room.number} (${room.status}).`,
        room.guest?.name ? `Guest: ${room.guest.name}.` : 'No guest is checked in.',
        room.noServiceOn === today ? 'The guest already declined housekeeping today.' : '',
        `Today is ${today}.`,
        '',
        `Guest message: ${text}`,
      ]
        .filter(Boolean)
        .join('\n');

      const payload = {
        model,
        temperature: 0.1,
        max_tokens: 400,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: user },
        ],
      };

      let { response } = await call(payload);

      // Some OpenAI-compatible providers reject response_format; try once more.
      if (response.status === 400) {
        const { response: retry } = await call({ ...payload, response_format: undefined });
        response = retry;
      }

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        console.warn(`[ai] ${response.status} from ${baseUrl}: ${detail.slice(0, 300)}`);
        throw new AiError(
          response.status === 401 || response.status === 403
            ? 'The AI key was rejected. Check AI_API_KEY.'
            : 'The AI service returned an error.',
          'ai_failed',
        );
      }

      const body = await response.json().catch(() => null);
      const content = readContent(body);
      if (!content) throw new AiError('The AI sent back an empty answer.', 'ai_bad_output');

      return parseInterpretation(looseJson(content));
    },
  };
}
