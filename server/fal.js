/* fal.ai's queue (fal.ai/docs/model-endpoints/queue), for the models Fil
   generates with there (server/providers.js).
   POST queue.fal.run/<endpoint id> starts a request and answers with its
   ID and two links on
   queue.fal.run: status_url, and response_url, which a run stores and
   polls (<it>/status: IN_QUEUE, IN_PROGRESS, then COMPLETED, with `error`
   set when it failed). A completed request's result is read at the link
   itself: the model's JSON, its clip at `video.url` on fal's CDN
   (fal.media). The key, FAL_KEY, goes only to queue.fal.run; the clip's
   link gets none. */

import { keyFor } from './keys.js';

const QUEUE = 'https://queue.fal.run/';

/** `value` as a link the key may go to: https on queue.fal.run, without
    credentials or a port. Null otherwise. */
export function falUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.hostname !== 'queue.fal.run'
  )
    return null;
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** What a fal error body says: its detail, or its validation errors. */
function detailOf(data = {}) {
  const d = data.detail ?? data.error?.message ?? data.error ?? data.message;
  if (typeof d === 'string') return d.slice(0, 160);
  if (Array.isArray(d))
    return d
      .map((x) =>
        typeof x?.msg === 'string'
          ? (Array.isArray(x.loc) ? x.loc.slice(1).join('.') + ': ' : '') +
            x.msg
          : '',
      )
      .filter(Boolean)
      .join('; ')
      .slice(0, 160);
  return '';
}

/** A failed fal response as an error that names what to fix. A model
    fal won't run for this key (it isn't activated there, or its name
    changed) is the only one held back (server/runFailures.js outageScope). */
function falError(status, data) {
  const detail = detailOf(data);
  const e = new Error(
    status === 401
      ? 'fal rejected the API key. Check your key in Settings › API keys.'
      : status === 402
        ? 'Your fal account is out of credit. Top it up there, or try another model.'
        : status === 403 || status === 404
          ? `This model isn’t activated for your fal key, or its name changed (${status}).`
          : status === 429
            ? 'fal is running as many requests as it allows. Try again in a minute.'
            : `fal rejected the request (${status})` +
              (detail ? `: ${detail}` : '.'),
  );
  e.status = status;
  return e;
}

async function call(url, method, body, timeout) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Key ${keyFor('fal')}`,
      accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw falError(response.status, data);
  return data;
}

/** Starts a request on fal's endpoint `path` (its endpoint id) and returns
    the link to poll it at, or null when fal gave none. */
export async function falSubmit(path, input) {
  const data = await call(QUEUE + path, 'POST', input, 25000);
  // Without a response link, a request is read under its app: the
  // endpoint id's owner and name.
  const app = path.split('/').slice(0, 2).join('/');
  return (
    falUrl(data.response_url) ||
    (typeof data.request_id === 'string' &&
    /^[\w-]{6,100}$/.test(data.request_id)
      ? `${QUEUE}${app}/requests/${data.request_id}`
      : null)
  );
}

/** A request's status, read from the link the run stored, with its result
    once it's done. A result fal won't give (the model failed on it) is the
    request's error. */
export async function falPoll(stored) {
  const url = falUrl(stored);
  if (!url) throw new Error('This run’s fal link isn’t valid.');
  const status = await call(`${url}/status`, 'GET', undefined, 10000);
  if (status.status !== 'COMPLETED' || status.error) return status;
  try {
    return { ...status, result: await call(url, 'GET', undefined, 10000) };
  } catch (e) {
    if (!(e.status >= 400 && e.status < 500)) throw e;
    // A request fal says is done but has no result for was
    // dropped by fal, not refused: the model was taken (falSubmit), so it's
    // fal's problem (an outage), never "isn't activated", which would stop
    // the model being offered at all.
    if (e.status === 404)
      return {
        ...status,
        error: 'fal had a problem and lost this request (404). Try again.',
      };
    return { ...status, error: e.message };
  }
}

/** A fal request in the studio's job vocabulary. `medium` names what it
    made. */
export function falState(request = {}, medium = 'video') {
  const noun = medium === 'video' ? 'video' : 'image';
  switch (request.status) {
    case 'IN_QUEUE':
      return { status: 'queued' };
    case 'IN_PROGRESS':
      return { status: 'in_progress' };
    case 'COMPLETED': {
      if (request.error) {
        const said = String(request.error).slice(0, 160);
        return {
          status: 'failed',
          error:
            said.startsWith('fal ') || said.startsWith('This model')
              ? said
              : `fal couldn’t make this ${noun}: ${said}`,
        };
      }
      const r = request.result || {};
      const list =
        medium === 'video' ? r.videos || [r.video] : r.images || [r.image];
      return {
        status: 'completed',
        files: list
          .map((x) => (typeof x === 'string' ? { url: x } : x))
          .filter((x) => typeof x?.url === 'string' && x.url)
          .map((x) => ({ url: x.url })),
      };
    }
  }
  return { status: null };
}
