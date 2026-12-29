import Anthropic from '@anthropic-ai/sdk';
import { helperCost } from './helperRuns.js';
import { keyFor, keyMark } from './keys.js';

/* The one place a Claude client is made: with the key in Settings › API
   keys, and always for Anthropic's own address. */
const kept = new Map();

/* From the 5.6 models on, a reply that didn't come out in the shape it was
   asked for (a JSON schema, a strict tool) stops with this, as a finished
   reply whose content can't be used. Asking the same thing again can work, so
   `create` asks once more, and the reply's usage counts both, since both are
   billed. Still wrong the second time, it's an error people can read. A
   streamed reply is the caller's to ask again: some of its words may be on
   screen already. */
export const UNSHAPED = 'schema_enforcement_failed';
const COUNTS = [
  'input_tokens',
  'output_tokens',
  'cache_read_input_tokens',
  'cache_creation_input_tokens',
];

/** Two replies' usage as one: their tokens added up. */
export function usageOf(a = {}, b = {}) {
  const out = { ...a, ...b };
  for (const k of COUNTS)
    if (a?.[k] != null || b?.[k] != null)
      out[k] = (a?.[k] || 0) + (b?.[k] || 0);
  if (a?.cache_creation || b?.cache_creation)
    out.cache_creation = Object.fromEntries(
      ['ephemeral_5m_input_tokens', 'ephemeral_1h_input_tokens'].map((k) => [
        k,
        (a?.cache_creation?.[k] || 0) + (b?.cache_creation?.[k] || 0),
      ]),
    );
  return out;
}

/** The error a reply still out of shape ends with. */
export const unshaped = (usage) =>
  Object.assign(
    new Error('Claude’s answer came back in the wrong shape. Try again.'),
    { safe: true, usage },
  );

/** `create`, asked once more when the reply is out of shape. */
export const shaped = (create) => (body, more) =>
  body?.stream ? create(body, more) : askedAgain(create, body, more);
async function askedAgain(create, body, more) {
  const first = await create(body, more);
  if (first?.stop_reason !== UNSHAPED) return first;
  const again = await create(body, more);
  const usage = usageOf(first.usage, again?.usage);
  if (again?.stop_reason === UNSHAPED) throw unshaped(usage);
  return { ...again, usage };
}

/** What Claude's API error `e` means for the person, in a sentence; '' for
    an error that isn't the API's. */
export function claudeSays(e) {
  if (e instanceof Anthropic.APIUserAbortError) return '';
  if (e instanceof Anthropic.AuthenticationError)
    return 'Claude rejected the API key. Check your key in Settings › API keys.';
  if (e instanceof Anthropic.RateLimitError || e?.status === 529)
    return 'Claude is busy right now. Try again in a minute.';
  if (e instanceof Anthropic.APIConnectionTimeoutError)
    return 'Claude took too long to answer. Try again.';
  if (e instanceof Anthropic.APIConnectionError)
    return 'Claude couldn’t be reached. Check your connection and try again.';
  if (!(e instanceof Anthropic.APIError)) return '';
  // Its own reason (an image too large, a request too long, no credit left),
  // so the person sees what to change; any link in it left out.
  const why = String(e.error?.error?.message || '')
    .replace(/https?:\/\/\S+?(?=[.,;:!?)]*(?:\s|$))/g, 'a link')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
    .replace(/\.$/, '');
  return `Claude rejected the request (${e.status ?? 'unknown'})${why ? `: ${why}` : ''}.`;
}

/** A client with these `options` (timeout, maxRetries), kept until the key
    changes. `task` names a helper call, whose cost is counted for Usage
    (helperRuns.js); a run that settles its own cost has none. */
export function claude(options = {}, task = '') {
  const at = JSON.stringify([options, task]);
  const mark = keyMark('anthropic');
  const had = kept.get(at);
  if (had?.mark === mark) return had.client;
  const client = new Anthropic({
    ...options,
    apiKey: keyFor('anthropic'),
    authToken: null,
    baseURL: 'https://api.anthropic.com',
  });
  const { messages } = client.beta;
  const create = shaped(messages.create.bind(messages));
  messages.create = (body, more) => {
    const asked = create(body, more);
    asked.then(
      (m) =>
        task &&
        helperCost(task, { model: m.model || body.model, usage: m.usage }),
      // Said plainly to whoever asked, rather than as the API's own JSON.
      // One that came back out of shape twice still cost what it cost.
      (e) => {
        if (task && e?.usage)
          helperCost(task, { model: body.model, usage: e.usage });
        const says = claudeSays(e);
        if (says) e.message = says;
      },
    );
    return asked;
  };
  kept.set(at, { mark, client });
  return client;
}
