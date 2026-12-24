import Anthropic from '@anthropic-ai/sdk';
import { helperCost } from './helperRuns.js';
import { keyFor, keyMark } from './keys.js';

/* The one place a Claude client is made: with the key in Settings › API
   keys, and always for Anthropic's own address. */
const kept = new Map();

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
  const create = messages.create.bind(messages);
  messages.create = (body, more) => {
    const asked = create(body, more);
    asked.then(
      (m) =>
        task &&
        helperCost(task, { model: m.model || body.model, usage: m.usage }),
      // Said plainly to whoever asked, rather than as the API's own JSON.
      (e) => {
        const says = claudeSays(e);
        if (says) e.message = says;
      },
    );
    return asked;
  };
  kept.set(at, { mark, client });
  return client;
}
