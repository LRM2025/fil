/* HeyGen's API (developers.heygen.com, v3) for the avatar videos Fil makes
   there: a photo of a person saying the prompt, word for word, in a HeyGen
   voice, lip-synced on Avatar IV (POST /v3/videos, type "image": no avatar
   to set up first), or saying a sound wired into it (audio_url). The photo
   and the sound go as the signed links Fil gives every provider. A
   submission answers with its video_id, which a run stores and polls at
   GET /v3/videos/{id}: pending, processing, then completed with a
   presigned video_url and the clip's duration, or failed with a
   failure_message. Every answer is { data } or { error: { code, message } }.
   The key, HEYGEN_API_KEY, goes only to api.heygen.com as x-api-key; the
   video's link gets none.

   Avatar V and Avatar 6 (heygen-avatar-6, heygen-avatar-6-turbo) render
   only HeyGen's own avatars, so such a run makes the photo a
   photo avatar first (POST /v3/avatars, which fetches the photo then) and
   stores that avatar's look, marked look:<id>. Each poll checks the look
   (GET /v3/avatars/looks/{id}) until HeyGen has made it, then asks for the
   video (POST /v3/videos, type "avatar" on the model's engine) and
   returns that video's state. The request it asks with is the one the run
   kept as it started, and its Idempotency-Key is the run's id, so asking
   on every poll makes one video: HeyGen answers a key it has seen in the
   last 24 hours with its first answer. */

import { keyFor } from './keys.js';
import { HEYGEN_SETUP_USD, heygenSecondUsd, SOUND_PROMPT } from './models.js';

const API = 'https://api.heygen.com/';
// A video's or a look's id, and an Idempotency-Key HeyGen takes.
const ID = /^[\w-]{6,100}$/;
const KEY = /^[A-Za-z0-9_:.-]{1,255}$/;
// What an Avatar V or Avatar 6 run stores before its video starts: its
// look's id.
const LOOK = 'look:';
// HeyGen's engines that render only its own avatars, by the name a run's
// failure calls them.
const ENGINES = {
  avatar_v: 'Avatar V',
  'heygen-avatar-6': 'Avatar 6',
  'heygen-avatar-6-turbo': 'Avatar 6 Turbo',
};
// A poll's calls share the 10 seconds a run's poll has (studio.js).
const POLL_MS = 10000;

/** What a HeyGen error body says. */
function detailOf(data = {}) {
  const e = data.error;
  const said =
    typeof e === 'string' ? e : (e?.message ?? data.message ?? data.detail);
  return typeof said === 'string' ? said.slice(0, 160) : '';
}

/** A failed HeyGen response as an error that names what to fix. */
export function heygenError(status, data) {
  const detail = detailOf(data);
  const code = data?.error?.code;
  const e = new Error(
    status === 401
      ? 'HeyGen rejected the API key. Check your key in Settings › API keys.'
      : status === 402 ||
          code === 'insufficient_credit' ||
          code === 'insufficient_balance'
        ? 'Your HeyGen account is out of credit. Top it up there, or try another model.'
        : status === 429
          ? 'HeyGen is making as many videos as it allows. Try again in a minute.'
          : `HeyGen rejected the request (${status})` +
            (detail ? `: ${detail}` : '.'),
  );
  e.status = status;
  return e;
}

async function heygen(path, method, body, { timeout = 25000, key } = {}) {
  const response = await fetch(API + path, {
    method,
    headers: {
      'x-api-key': keyFor('heygen'),
      accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      // A retried submission of the same run makes one video, not two.
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw heygenError(response.status, data);
  return data.data ?? data;
}

/** `key` when HeyGen takes it as an Idempotency-Key. */
const keyed = (key) =>
  typeof key === 'string' && KEY.test(key) ? key : undefined;

/** Starts a video and returns its video_id. */
async function startVideo(input, key, timeout) {
  const data = await heygen('v3/videos', 'POST', input, { key, timeout });
  const id = data?.video_id;
  if (typeof id !== 'string' || !ID.test(id))
    throw new Error('HeyGen didn’t start the video.');
  return id;
}

/** Starts a run, `key` (the run's id) keeping a retry from making it
    twice: a video, returning its video_id, or for Avatar V the photo
    avatar its video is made from, returning its look's id as look:<id>. */
export async function heygenSubmit(input, key) {
  if (input.look) {
    const data = await heygen('v3/avatars', 'POST', input.look, {
      key: keyed(key && `${key}:look`),
    });
    const look = data?.avatar_item?.id;
    if (typeof look !== 'string' || !ID.test(look))
      throw new Error('HeyGen didn’t make the photo avatar.');
    return LOOK + look;
  }
  return startVideo(input, keyed(key));
}

/** A video's state, from the id its run stored. For an Avatar V run's look
    (look:<id>), the video it's waiting on: `video` is the request the run
    kept and `key` its id. */
export async function heygenPoll(id, { video, key } = {}) {
  if (id?.startsWith(LOOK)) return lookPoll(id.slice(LOOK.length), video, key);
  if (!ID.test(id || ''))
    throw new Error('This run’s HeyGen video id isn’t valid.');
  return heygen(`v3/videos/${encodeURIComponent(id)}`, 'GET', undefined, {
    timeout: POLL_MS,
  });
}

/** An Avatar V run's video, as a video HeyGen answers with: in progress
    while HeyGen makes its photo avatar's `look`, failed when it can't, and
    once it's made, the video asked for with the kept request `video`,
    keyed by the run's id `key`. */
async function lookPoll(look, video, key) {
  if (!ID.test(look))
    throw new Error('This run’s HeyGen photo avatar id isn’t valid.');
  const until = Date.now() + POLL_MS;
  const left = () => Math.max(1000, until - Date.now());
  const item = await heygen(
    `v3/avatars/looks/${encodeURIComponent(look)}`,
    'GET',
    undefined,
    { timeout: left() },
  );
  if (item?.status === 'failed')
    return {
      status: 'failed',
      failure_message: item.error?.message || item.error?.code,
    };
  const engine = video?.engine?.type;
  const named = ENGINES[engine] || 'this model';
  // A photo avatar has no consent to give, so one waiting on it never
  // goes on.
  if (item?.status === 'pending_consent')
    return {
      status: 'failed',
      reason: `HeyGen wants the person’s consent before this photo can talk on ${named}. Try HeyGen Avatar IV.`,
    };
  if (item?.status !== 'completed') return { status: 'processing' };
  // HeyGen refuses an engine a look doesn't list.
  const engines = item.supported_api_engines;
  if (engine && Array.isArray(engines) && !engines.includes(engine))
    return {
      status: 'failed',
      reason: `HeyGen can’t use this photo on ${named}. Try HeyGen Avatar IV.`,
    };
  // Never asked for without the run's id to key it: asked again on the
  // next poll, it would be a second video.
  const videoKey = keyed(key && `${key}:video`);
  if (!video?.type || !videoKey)
    return {
      status: 'failed',
      reason: 'This run lost what its video was to say. Try again.',
    };
  let id;
  try {
    id = await startVideo({ ...video, avatar_id: look }, videoKey, left());
  } catch (e) {
    // A refusal ends the run: asked again, the same key gives the same
    // answer. One still being answered (409), too many at once (429) or
    // HeyGen not answering is asked again by the next poll.
    if (e.status >= 400 && e.status < 500 && ![409, 429].includes(e.status))
      return { status: 'failed', reason: e.message };
    throw e;
  }
  const made = await heygen(
    `v3/videos/${encodeURIComponent(id)}`,
    'GET',
    undefined,
    {
      timeout: left(),
    },
  );
  // The run has been under way since its photo avatar began: a video
  // waiting its turn doesn't send it back to the queue.
  return ['pending', 'waiting'].includes(made?.status)
    ? { ...made, status: 'processing' }
    : made;
}

/** The request for an avatar video: the photo (`images[0]`), the prompt
    as its script, read in `voice`, at the node's shape and resolution. With
    a sound (`audios[0]`, its signed link), the person says that instead,
    as long as it runs: HeyGen takes audio_url in place of a script and
    voice, never both. On a model
    with an `engine` (Avatar V), two: the photo avatar the photo is made
    into (`look`), and the `video` asked for once that's ready, which names
    the look then. */
export function heygenVideoRequest(
  model,
  { prompt, images, audios = [], ar, res, voice },
) {
  const sound = audios[0];
  // A sound with no words written runs with SOUND_PROMPT, which names
  // nothing it says.
  const words =
    sound && prompt === SOUND_PROMPT ? '' : prompt.replace(/\s+/g, ' ');
  // Named in HeyGen's dashboard by what it says.
  const title = `Fil · ${words.slice(0, 60) || 'your voice'}`;
  const said = sound
    ? { audio_url: sound }
    : { script: prompt, voice_id: voice };
  if (model.engine)
    return {
      look: {
        type: 'photo',
        name: title,
        file: { type: 'url', url: images[0] },
      },
      video: {
        type: 'avatar',
        engine: { type: model.engine },
        ...said,
        resolution: res,
        aspect_ratio: ar,
        title,
      },
    };
  return {
    type: 'image',
    image: { type: 'url', url: images[0] },
    ...said,
    resolution: res,
    aspect_ratio: ar,
    title,
  };
}

/** A HeyGen video in the studio's job vocabulary. A finished one settles
    on its real length (HeyGen bills by the second) at the rate of the model
    at `endpoint`, the one its run stored, for the size `res` it asked for
    (Avatar 6 costs more a second at 2K). */
export function heygenState(video = {}, endpoint = 'heygen/avatar-iv', res) {
  switch (video.status) {
    case 'pending':
    case 'waiting':
      return { status: 'queued' };
    case 'processing':
      return { status: 'in_progress' };
    case 'failed': {
      // An Avatar V run that couldn't ask for its video says why whole:
      // HeyGen's refusal, as a refused submission does, or Fil's own words.
      if (video.reason) return { status: 'failed', error: video.reason };
      const said = String(
        video.failure_message || video.failure_code || '',
      ).slice(0, 160);
      return {
        status: 'failed',
        error: said
          ? `HeyGen couldn’t make this video: ${said}`
          : 'HeyGen couldn’t make this video.',
      };
    }
    case 'completed': {
      const seconds = Number(video.duration);
      return {
        status: 'completed',
        files:
          typeof video.video_url === 'string' && video.video_url
            ? [{ url: video.video_url }]
            : [],
        ...(Number.isFinite(seconds) && seconds > 0
          ? {
              usage: {
                usd:
                  seconds * heygenSecondUsd(endpoint, res) +
                  (HEYGEN_SETUP_USD[endpoint] || 0),
                seconds,
              },
            }
          : {}),
      };
    }
  }
  return { status: null };
}
