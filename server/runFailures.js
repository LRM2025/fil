/* Why a run failed, in plain words, and the model to try instead, shared by
   the server (jobs.js stores the cause, MCP tells agents) and the studio (a
   failed node's Try with button, src/backend/RunFailure.jsx).

   A cause is one of CAUSES: the provider's safety check blocked it
   ('safety'); your account at the provider is out of balance or quota, or it
   turned down your key or the model ('balance'); the
   request asked for something the model can't do ('input'); the provider
   didn't answer in time or had an error of its own ('outage'); anything else
   ('other'). It's read from the run's status and its error, as written by
   the provider adapters (server/*.js), and stored in
   generation_jobs.failure. */

import {
  MODELS,
  PROVIDER_NAMES,
  brandOf,
  creditsFor,
  settingsFor,
} from './models.js';

export const CAUSES = ['safety', 'balance', 'input', 'outage', 'other'];

// The provider's own filter, in the words each adapter or provider uses:
// Kling's 1300s, BytePlus's SensitiveContentDetected, Gemini's block,
// OpenAI's moderation, Kling's "risk control".
const SAFETY =
  /safety|moderation|content (?:policy|security|filter)|sensitive|\bblocked\b|declined this|prohibited|inappropriate|nsfw|policy violation|violat(?:es|ion)|risk control/i;
// Seedance refusing a real person's face (server/byteplus.js FACE_REFUSED,
// or BytePlus's own "may contain real person").
const FACE = /photo of a real person’s face|may contain (?:a )?real person/i;
// Yours to fix at the provider: an account that's empty or over its quota, a
// key it turned down, a model it hasn't turned on for you.
const BALANCE =
  /balance|insufficient|quota_exceeded|exceeds? your (?:current )?quota|exceeded your current quota|out of credit|credits? (?:are )?exhausted|billing|payment required|arrears|recharge|top.?up|rejected the API key|invalid api key|isn’t activated|not activated|\(40[12]\)|\(1102\)/i;
// …and of those, the key itself.
const BAD_KEY = /rejected the API key|invalid api key/i;
// Waiting on the provider: it didn't answer, timed out or broke.
const OUTAGE =
  /took too long|timed? ?out|timeout|didn’t finish within|didn’t confirm|couldn’t be confirmed|\bbusy\b|try again shortly|try again in a minute|overloaded|unavailable|temporar|didn’t start|expired before|stopped between steps|had a problem|internal (?:server )?error|\(5\d\d\)/i;
// The request itself: a parameter, a reference, a length the model refused.
const INPUT =
  /\((?:400|404|409|413|415|422)\)|invalid|unsupported|not supported|must be|too long|too many|too large|exceeds|at most|at least|reference image|takes PNG|aspect ratio|resolution|duration|parameter|content\[|smaller page/i;

/** The cause of a run that ended as `status` with `error`, or null for a
    run that didn't fail. */
export function failureCause({ status, error } = {}) {
  if (!['failed', 'nsfw', 'unknown'].includes(status)) return null;
  if (status === 'nsfw') return 'safety';
  const e = String(error || '');
  if (FACE.test(e)) return 'safety';
  if (status === 'unknown') return 'outage';
  if (SAFETY.test(e)) return 'safety';
  if (BALANCE.test(e)) return 'balance';
  // A file the model made but Fil couldn't keep isn't the request's fault.
  if (/couldn’t be saved|too large to save|waiting to be saved/i.test(e))
    return 'other';
  if (OUTAGE.test(e)) return 'outage';
  if (INPUT.test(e)) return 'input';
  return 'other';
}

/** A run's cause: the one stored with it, or read from its error. */
export const causeOf = (job) =>
  (CAUSES.includes(job?.failure) && job.failure) || failureCause(job || {});

/** The catalogue model a run's stored endpoint names (a variant such as
    …/image-to-video names its model), or null. */
export function modelOfEndpoint(endpoint = '') {
  const VARIANT = /\/(?:(?:text|image|reference)-to-video|text-to-image|edit)$/;
  const family = (e) => e.replace(VARIANT, '');
  for (const [medium, list] of Object.entries(MODELS))
    for (const m of list)
      if (
        m.endpoint === endpoint ||
        (VARIANT.test(m.endpoint) && family(m.endpoint) === family(endpoint))
      )
        return { ...m, medium };
  return null;
}

// The provider of an endpoint the catalogue no longer lists.
const providerFromEndpoint = (endpoint = '') => {
  const p = String(endpoint).split('/')[0];
  return p === 'grok'
    ? 'xai'
    : p === 'hailuo'
      ? 'minimax'
      : p === 'microsoft'
        ? 'openrouter'
        : PROVIDER_NAMES[p]
          ? p
          : 'higgsfield';
};

const NOUN = {
  image: 'picture',
  video: 'clip',
  audio: 'sound',
  '3d': 'model',
  code: 'page',
};

/** What to change after a run the model turned down for its request, from
    the provider's words. */
export function inputAdvice(error = '', medium = 'image') {
  const e = String(error);
  if (
    /content\[|image_url|reference|takes PNG|read the image|download|image (?:size|format|dimension)/i.test(
      e,
    )
  )
    return 'One of its references couldn’t be used. Try a smaller JPEG or PNG, or take that reference out.';
  if (/too long to finish|smaller page|max_output/i.test(e))
    return 'Ask for a smaller page, or make it in parts.';
  if (/prompt|too long|characters|tokens/i.test(e))
    return 'The prompt is too long for this model. Shorten it, then generate again.';
  if (/aspect|ratio/i.test(e))
    return 'Pick another shape, then generate again.';
  if (/duration|seconds|length/i.test(e))
    return 'Pick another length, then generate again.';
  if (/resolution|size|pixels/i.test(e))
    return 'Pick a lower resolution, then generate again.';
  return medium === 'code'
    ? 'Check the prompt and what’s wired in, then generate again.'
    : 'Check the prompt and references, then generate again.';
}

/** A failed run in plain words: { cause, title, detail, said }. `title`
    says what happened ("Google’s safety check blocked this picture"),
    `detail` what to do, `said` the provider's own words where they add
    something, and `key` is true when it's the key to replace. */
export function failureWords(job) {
  const cause = causeOf(job);
  if (!cause) return null;
  const m = modelOfEndpoint(job.model);
  const medium = job.medium || m?.medium || 'image';
  const noun = NOUN[medium] || 'file';
  const name = m?.name || 'This model';
  const provider =
    PROVIDER_NAMES[m?.provider || providerFromEndpoint(job.model)] ||
    'The provider';
  const error = String(job.error || '').trim();
  if (cause === 'safety' && FACE.test(error))
    return {
      cause,
      title: `${name} doesn’t take pictures of a real person’s face`,
      detail: 'Another model may allow it.',
      said: '',
    };
  if (cause === 'safety')
    return {
      cause,
      title: `${provider}’s safety check blocked this ${noun}`,
      detail: 'Another model may allow it.',
      said: '',
    };
  if (cause === 'balance' && BAD_KEY.test(error))
    return {
      cause,
      title: `${provider} didn’t accept your key`,
      detail: 'Replace it in Settings › API keys, then generate again.',
      said: '',
      key: true,
    };
  if (cause === 'balance')
    return {
      cause,
      title: `${provider} turned this run down`,
      detail:
        'Check your balance there, and that your account may use this model.',
      said: error,
    };
  if (cause === 'outage')
    return {
      cause,
      title: /took too long|time|within|expired/i.test(error)
        ? `${name} took too long`
        : `${name} isn’t answering right now`,
      detail: '',
      said: '',
    };
  if (cause === 'input')
    return {
      cause,
      title: `${name} couldn’t use this request`,
      detail: inputAdvice(error, medium),
      said: error,
    };
  return {
    cause,
    title: `${name} couldn’t make this ${noun}`,
    detail: '',
    said: error,
  };
}

/** Causes another model can get past; a request to change gets advice. */
export const OFFERS_ANOTHER = ['safety', 'balance', 'outage', 'other'];

// What a model does, so a stand-in does the same: makes from a prompt, or
// a tool (upscale, cutout, layers), a 3D post step, an audio kind. The two
// upscales don't stand in for each other: one redraws, the other keeps faces.
const roleOf = (m) =>
  m.upscale
    ? m.faithful
      ? 'faithful upscale'
      : 'upscale'
    : m.cutout
      ? 'cutout'
      : m.layers
        ? 'layers'
        : m.post || m.audio || (m.avatar ? 'avatar' : 'make');
// Whether a video model makes its own sound.
const sounds = (m) => !!m.sound || /audio|sound/i.test(m.by || '');

/** The closest model to `failed` (a catalogue model) for a run that failed
    with `cause`: the same medium and role, taking what the run used
    (`refs`: { images, videos, models, codes } counts; `settings`, its shape,
    length, format, an edit's marked area), at a similar price and so
    similar quality, from another provider where the cause was the
    provider's (another maker for a safety check). `usable(m)` says whether
    `m` can run now (its key is here). Returns { model, settings, credits }
    or null when nothing fits. */
export function closestModel(
  failed,
  { cause = 'other', settings = {}, refs = {}, usable = () => true } = {},
) {
  if (!failed) return null;
  const medium =
    failed.medium ||
    Object.keys(MODELS).find((k) => MODELS[k].some((m) => m.id === failed.id));
  if (!medium) return null;
  const base = Math.max(1, creditsFor(failed, settingsFor(failed, settings)));
  const provider = failed.provider || 'higgsfield';
  const brand = brandOf(failed.endpoint);
  const role = roleOf(failed);
  const marked = !!(settings.mask || settings.pad);
  let best = null;
  for (const m of MODELS[medium] || []) {
    if (m.id === failed.id || m.retired || roleOf(m) !== role) continue;
    const p = m.provider || 'higgsfield';
    // The provider's own trouble: another provider; its filter: another
    // maker too, whose model it isn't.
    if (['safety', 'balance', 'outage'].includes(cause) && p === provider)
      continue;
    if (cause === 'safety' && brand && brandOf(m.endpoint) === brand) continue;
    if (refs.images > 0 && !(m.images > 0)) continue;
    if (refs.videos > 0 && !(m.videos > 0)) continue;
    if (refs.models > 0 && !(m.models > 0)) continue;
    if (refs.codes > 0 && m.codes === 0) continue;
    if (
      medium === 'code' &&
      settings.format &&
      m.format &&
      !m.format.includes(settings.format)
    )
      continue;
    if (marked && !m.masks) continue;
    // HeyGen's engines that make a photo avatar first (Avatar V, Avatar 6)
    // don't stand in for each other: what stops one's photo avatar stops
    // the other's, and each run pays for one. Avatar IV takes the bare
    // photo.
    if (failed.avatar && failed.engine && m.engine) continue;
    if (!usable(m)) continue;
    const set = settingsFor(m, settings);
    const credits = creditsFor(m, set);
    let score = Math.abs(Math.log(Math.max(1, credits) / base));
    // The same model through another provider (Kling 3.0 through
    // Higgsfield): nearest of all.
    if (
      p !== provider &&
      brand &&
      brandOf(m.endpoint) === brand &&
      m.name.split(' ')[0] === failed.name.split(' ')[0]
    )
      score -= 0.5;
    if (cause === 'other' && p === provider) score += 0.3;
    // What the run asked for that this one can't do.
    if (settings.ar && m.ar && !m.ar.includes(settings.ar)) score += 0.4;
    if (settings.res && m.res && !m.res.includes(settings.res)) score += 0.2;
    if (settings.dur && m.dur && !m.dur.includes(settings.dur)) score += 0.2;
    if (refs.images > (m.images || 0)) score += 0.3;
    if (
      medium === 'video' &&
      settings.sound !== 'off' &&
      sounds(failed) &&
      !sounds(m)
    )
      score += 0.3;
    if (settings.n > 1 && !m.n) score += 0.2;
    if (!best || score < best.score)
      best = { model: m, settings: set, credits, score };
  }
  return (
    best && {
      model: best.model,
      settings: best.settings,
      credits: best.credits,
    }
  );
}
