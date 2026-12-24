import * as E from './edit.js';

/* Recording nodes on the canvas (WorkspaceCanvas.jsx, RecNode.jsx): a file
   node (`type: 'asset'`) with `rec`, its place for a recording until one is
   made. Recorded, it's the file node of what was recorded, a video or a sound,
   used wherever a file node goes (video edits, references, downloads, agents),
   and keeps `rec` so it can be recorded again.

   - `rec: { of: 'mic' }`: a voice recording (MicRecorder.jsx); its sound
     is the node's file.
   - `rec: { of: 'camera' }`: you, recorded by this computer's camera
     (Recorder.jsx's camera recorder), with the teleprompter's `script` ({ doc }
     or { text }), `prompter` look and `follow`, read by every window and
     agents' update_node. A look set as it's recorded goes into its video
     (below).
   - `rec: { of: 'screen', edit }`: a screen recording (ScreenRecorder.jsx,
     as the video editor's). Its take (and the camera's, recorded with it)
     goes into the library, and `edit` is a small video edit of it (packed
     as a video edit node's timeline is): the take filling the frame with
     its look (screenFx.js: zooms following the cursor, the cursor's style,
     size and smoothing, background, corners, motion blur) and the camera
     in its corner (recTake.js), changed in ScreenTake.jsx as in the video
     editor's inspector. Make video draws it into an MP4 (render.js), the
     node's file, and `made` names the take it was made from; changed
     again, it's made again. */

/** What can be recorded into a node: its name, icon, colour's kind, and
    what its empty node says. */
export const REC_NODE = {
  screen: {
    name: 'Screen recording',
    icon: 'monitor',
    kind: 'video',
    title: 'Record your screen',
    sub: 'Fil follows your cursor and zooms in where you click.',
    act: 'Record screen',
  },
  mic: {
    name: 'Voice recording',
    icon: 'mic',
    kind: 'audio',
    title: 'Record your voice',
    sub: 'From your microphone, into a sound you can use anywhere.',
    act: 'Record',
  },
  camera: {
    name: 'Camera recording',
    icon: 'webcam',
    kind: 'video',
    title: 'Record yourself',
    sub: 'With this computer’s camera, your script scrolling as you read.',
    act: 'Record here',
  },
};
/** What node content `c` records ('screen', 'mic'), or null. */
export const recOf = (c) =>
  (c?.type === 'asset' || c?.type == null) &&
  Object.hasOwn(REC_NODE, c?.rec?.of || '')
    ? c.rec.of
    : null;

/** A screen recording's frame shapes and sizes to make it at. */
export const TAKE_RATIOS = E.RATIOS.filter(([r]) =>
  ['16:9', '4:3', '1:1', '4:5', '9:16'].includes(r),
);
export const TAKE_RES = [
  [720, '720p'],
  [1080, '1080p'],
  [1440, '1440p'],
  [2160, '4K'],
];
/** The camera's shapes over a screen recording, and none. */
export const TAKE_CAMS = [
  ['circle', 'Circle', 'In a circle in the corner'],
  ['round', 'Rounded', 'In a box with rounded corners, in the corner'],
  ['off', 'Hidden', 'Not in the video'],
];

/** The screen take in edit `e` (recTake.js takeEdit's), or null. */
export const screenOf = (e) => e?.clips.find((c) => c.rec === 'screen') || null;
/** The camera recorded with it, or null. */
export const camOf = (e) =>
  e?.clips.find((c) => c.rec === 'cam' && c.asset) || null;
/** How its camera shows: 'circle', 'round', or 'off' (its lane hidden). */
export const camShape = (e) => {
  const c = camOf(e);
  return !c
    ? null
    : E.trackOf(e, c.track)?.hide
      ? 'off'
      : c.mask === 'circle'
        ? 'circle'
        : 'round';
};

/** A short line for what a screen recording's video is: "42.3 s · 16:9 ·
    with your camera". */
export function takeFacts(e) {
  const s = screenOf(e);
  if (!s) return '';
  const cam = camOf(e);
  return [
    E.lengthLabel(Math.round(E.lengthOf(e) * 10) / 10),
    e.ratio,
    cam && camShape(e) !== 'off' ? 'with your camera' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The edit node content `c` (a screen recording) keeps, or null. */
export const takeOf = (c) =>
  recOf(c) === 'screen' ? E.unpackEdit(c.rec.edit) : null;
/** Whether screen recording `c`'s video is older than its take (recorded
    again since, or not made yet), or than its clean voice (`heard`: what
    it was made with). */
export const takeWaits = (c) => {
  const s = screenOf(takeOf(c));
  return !!s?.asset && (!c.assetId || c.rec.made !== s.asset || soundWaits(c));
};
/** Whether screen recording `c`'s video was made with other sound than
    its take's now (its clean voice landed since, or was turned off). */
export const soundWaits = (c) => {
  const s = screenOf(takeOf(c));
  return (
    !!c.assetId &&
    !!s &&
    (s.clean?.id
      ? (c.rec.heard ?? s.asset) !== takeSound(s)
      : !!c.rec.heard && c.rec.heard !== s.asset)
  );
};

/* Voice recordings (MicRecorder.jsx). */

// What MediaRecorder makes of a microphone: an M4A (AAC) where the browser
// can, else a WebM (Opus), both kept as they are.
const SOUND_TYPES = [
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
];
/** The type to record sound as here, or ''. */
export const soundType = (
  can = (t) => !!globalThis.MediaRecorder?.isTypeSupported?.(t),
) => SOUND_TYPES.find(can) || '';
/** A recorded sound's file name and type for blob type `type`: M4A, WebM
    or OGG. */
export function soundFile(type, name = 'Voice recording') {
  const t = String(type || '').split(';')[0];
  const [ext, mime] = /mp4|aac|m4a/.test(t)
    ? ['m4a', 'audio/mp4']
    : /ogg/.test(t)
      ? ['ogg', 'audio/ogg']
      : ['webm', 'audio/webm'];
  return {
    name: `${
      String(name)
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .trim() || 'Voice recording'
    }.${ext}`,
    type: mime,
  };
}

/* Cleaning a voice recording up (server/cleanVoice.js, Cleanvoice): its
   noise taken out, its sound made fuller and evened out, and, if asked,
   ums, stutters, long pauses and mouth sounds cut. The node's sound becomes
   the clean one; the recording as it was stays in the library (`rec.raw`)
   to go back to. Priced by the length of the sound. */

/** What can be cleaned: [key, label, tip, on to start with]. */
export const CLEAN_OPTIONS = [
  ['noise', 'Background noise', 'Takes out hum, hiss, fans and the room', true],
  ['studio', 'Studio sound', 'Makes the voice fuller, as if in a studio', true],
  ['volume', 'Even volume', 'Evens the level out, at -16 LUFS', true],
  ['fillers', 'Ums and uhs', 'Cuts filler sounds', false],
  ['stutters', 'Stutters', 'Cuts repeated word starts', false],
  ['pauses', 'Long pauses', 'Shortens long silences', false],
  ['mouth', 'Mouth sounds', 'Cuts clicks, lip smacks and breaths', false],
];
const CLEAN_KEYS = CLEAN_OPTIONS.map(([k]) => k);
/** What Studio Sound cleans of a clip in a video edit (video/ClipClean.jsx):
    only what keeps its timing, so a video's picture stays in step with its
    sound (Tighten cuts pauses and fillers across every lane instead). */
export const CLIP_CLEAN = ['noise', 'studio', 'volume'];
export const CLIP_OPTIONS = CLEAN_OPTIONS.filter(([k]) =>
  CLIP_CLEAN.includes(k),
);
/** Options `o` for a clip: CLIP_CLEAN's that are on (all of them to start
    with, when there's no list). */
export const clipOpts = (o) =>
  Array.isArray(o) ? CLIP_CLEAN.filter((k) => o.includes(k)) : [...CLIP_CLEAN];
/** Cleanvoice's price an hour of sound (USD), and its model on runs. It
    counts each minute begun (an 8 s recording is a minute). */
export const CLEAN_USD_HOUR = 1.1;
export const CLEAN_MODEL = 'cleanvoice/clean';
/** The longest sound cleaned (seconds): a background run's time. */
export const CLEAN_MAX_S = 60 * 60;
/** Options `o` as kept: the keys on, in CLEAN_OPTIONS' order (the ones on
    to start with when there are none). */
export const cleanOpts = (o) => {
  const on = Array.isArray(o)
    ? CLEAN_KEYS.filter((k) => o.includes(k))
    : CLEAN_OPTIONS.filter((x) => x[3]).map(([k]) => k);
  return on;
};
/** Cleanvoice's settings for options `o` (cleanOpts'). */
export function cleanConfig(o) {
  const on = new Set(cleanOpts(o));
  return {
    remove_noise: on.has('noise'),
    studio_sound: on.has('studio'),
    normalize: on.has('volume'),
    ...(on.has('volume') ? { target_lufs: -16 } : {}),
    fillers: on.has('fillers'),
    hesitations: on.has('fillers'),
    stutters: on.has('stutters'),
    long_silences: on.has('pauses'),
    mouth_sounds: on.has('mouth'),
    breath: on.has('mouth'),
    export_format: 'm4a',
  };
}
/** What a stretch Studio Sound lost (`b`: [from, to, words], lostWords.js) is
    called: its words, or how long it is when it was found by its sound (a
    take with no captions). */
export const lostSaid = (b) =>
  b?.[2]
    ? `“${b[2]}”`
    : `${Math.max(0.1, Math.round(((b?.[1] || 0) - (b?.[0] || 0)) * 10) / 10)} s of your voice`;
/** What Cleanvoice charges to clean `seconds` of sound (USD), a minute
    begun counting whole. */
export const cleanUsd = (seconds) =>
  (Math.max(1, Math.ceil(Math.max(0, seconds) / 60 - 1e-9)) * CLEAN_USD_HOUR) /
  60;
/** Cents to clean `seconds` of sound. */
export const cleanCredits = (seconds) =>
  Math.max(1, Math.ceil(cleanUsd(seconds) * 100 - 1e-6));
/** What a cleaning did, in words: "noise, studio sound, even volume". */
export const cleanWords = (o) => {
  const on = new Set(cleanOpts(o));
  return CLEAN_OPTIONS.filter(([k]) => on.has(k))
    .map(([, label]) => label.toLowerCase())
    .join(', ');
};

/* Clean voice, on to start with: every recording with a voice in it (a
   voice recording, a camera's take, this computer's or a phone's, and a
   screen recording with the microphone) is cleaned once it's in, its
   background noise taken out, its voice made fuller (studio sound) and
   its loudness normalised to VOICE_LUFS, the voice and podcast target
   (Cleanvoice's normalise; its true peak is Cleanvoice's own). Whether is
   the recording's (`rec.auto`, kept on the node so every window and agents see
   the same): false, off; a list, what's cleaned (a voice recording's may cut
   ums and pauses too); none, on. A camera's or a screen's take is cleaned only
   in ways that keep its picture in step (CLIP_CLEAN). The take as it was stays
   in the library: a voice's or a camera's node shows the clean one in its place
   (`rec.raw` the take, `rec.clean` { id, opts, at } the clean one, a camera's a
   video with the clean sound in it); a screen recording's clean sound is its
   take's (the clip's `clean`, mix.js soundOf), heard in the video it's made
   into. */
export const VOICE_LUFS = -16;
/** Cents for a minute of cleaning (each minute begun counts). */
export const CLEAN_MINUTE = cleanCredits(60);
/** What recording content `c` cleans once a take is in (cleanOpts'), or
    null when it's off (or `c` isn't a recording). */
export function autoOpts(c) {
  const of = recOf(c);
  const a = c?.rec?.auto;
  if (!of || a === false) return null;
  const opts =
    of === 'mic'
      ? cleanOpts(Array.isArray(a) ? a : undefined)
      : clipOpts(Array.isArray(a) ? a : undefined);
  return opts.length ? opts : null;
}
/** Recording `rec` with clean voice `v`: false off, a list what's
    cleaned, anything else on as it starts. */
export function withAuto(rec, v) {
  const { auto: _a, ...rest } = rec || {};
  return v === false
    ? { ...rest, auto: false }
    : Array.isArray(v)
      ? { ...rest, auto: v }
      : rest;
}
/** Content `c`'s `rec` for a new take: what the last one was cleaned to
    forgotten, what to clean kept. */
export function freshRec(rec) {
  const {
    raw: _r,
    clean: _c,
    err: _e,
    shot: _s,
    looked: _l,
    bake: _b,
    lookBy: _y,
    ...rest
  } = rec || {};
  return rest;
}
/** The file recording content `c` is cleaned from: its take as it was (a
    voice's or a camera's cleaned before is cleaned again from it; a
    screen recording's is its screen take), or null. */
export function cleanFileOf(c) {
  const of = recOf(c);
  if (of === 'screen') return screenOf(E.unpackEdit(c.rec.edit))?.asset || null;
  return of ? c.rec.raw || c.assetId || null : null;
}
/** What content `c` is cleaned to, in words, for its tile and agents:
    "background noise, studio sound, even volume at -16 LUFS". */
export const cleanedWords = (opts) => {
  const w = cleanWords(opts);
  return cleanOpts(opts).includes('volume') ? `${w} at ${VOICE_LUFS} LUFS` : w;
};
/** Content `c` with clean file `id` (made of take `file` with `opts` by
    run `job`) on it: a voice's or a camera's file in place of its take,
    the take kept (`rec.raw`); a screen recording's on its screen take, for
    its video made from it. Null when it's been recorded again since. */
export function landClean(
  c,
  { file, id, opts, job, at = new Date().toISOString() },
) {
  if (!id || cleanFileOf(c) !== file) return null;
  // (Cleaned from the take as shot: its look is set aside for good, unless
  // it's a phone's, cleaned before its look went in and showing with it: then
  // it goes in again, from the new clean video.)
  const { shot: _s, looked: _l, ...noLook } = c.rec;
  const again =
    c.rec.shot === file && c.rec.lookBy && lookUsing(c) === 'look'
      ? { bake: { by: c.rec.lookBy } }
      : {};
  const rec = {
    ...(c.rec.shot === file ? noLook : c.rec),
    ...again,
    job: c.rec.job === job ? undefined : c.rec.job,
    err: undefined,
    clean: { id, opts, at },
  };
  if (recOf(c) === 'screen') {
    const e = E.unpackEdit(c.rec.edit);
    const s = screenOf(e);
    return {
      ...c,
      rec: {
        ...rec,
        edit: E.packEdit(E.patchClip(e, s.id, { clean: { id, opts } })),
      },
    };
  }
  return { ...c, assetId: id, rec: { ...rec, raw: file } };
}
/** Screen take edit `e` with clean sound `clean` ({ id, opts, off? }, a
    clip's `clean`) on its screen take, as the node has it now. */
export function withClean(e, clean) {
  const s = screenOf(e);
  if (
    !s ||
    ((s.clean?.id || null) === (clean?.id || null) &&
      !!s.clean?.off === !!clean?.off)
  )
    return e;
  return E.patchClip(e, s.id, { clean: clean?.id ? clean : undefined });
}
/** The file a screen take's sound is heard from: its clean sound, unless
    it's off, else the take's own (as mix.js soundOf). */
export const takeSound = (s) =>
  s?.clean?.id && !s.clean.off ? s.clean.id : s?.asset || null;

/** Which of content `c`'s files it shows: 'clean' (its clean one), 'raw'
    (its take as it was), or null (never cleaned). */
export function cleanUsing(c) {
  const k = c?.rec?.clean;
  if (!k?.id) return null;
  if (recOf(c) === 'screen')
    return screenOf(E.unpackEdit(c.rec.edit))?.clean?.off ? 'raw' : 'clean';
  return c.assetId === k.id ? 'clean' : 'raw';
}
/** Content `c` showing its clean file (`which` 'clean') or its take as it
    was ('raw'), or null when it can't. */
export function showClean(c, which) {
  const k = c?.rec?.clean;
  if (!k?.id || cleanUsing(c) === which) return null;
  if (recOf(c) === 'screen') {
    const e = E.unpackEdit(c.rec.edit);
    const s = screenOf(e);
    if (!s) return null;
    return {
      ...c,
      rec: {
        ...c.rec,
        edit: E.packEdit(
          E.patchClip(e, s.id, {
            clean: {
              id: k.id,
              opts: k.opts,
              ...(which === 'raw' ? { off: true } : {}),
            },
          }),
        ),
      },
    };
  }
  const to = which === 'raw' ? c.rec.raw : k.id;
  return to ? { ...c, assetId: to } : null;
}

/* Words Studio Sound lost of a recording's take (lostWords.js), found as a
   clip's are, by words read from the recording, and kept on `rec.clean` as a
   clip keeps them (`back`, `gain`, `noBack`). A camera's clean file is a video
   with the clean sound baked in, used as it is everywhere, so nothing's
   written into it: where the node is heard (BackOver.js) what's lost plays
   from the recording over it, and a clip of the node (takeAsClip) plays the
   recording's picture with the clean sound on it as Studio Sound, so its
   captions read the recording, and what's lost plays as any clip's does
   (earsOf). Either way each is heard once. */

/** Whether a sound cleaned with `opts` keeps its recording's timing (cutting
    ums or pauses doesn't: nothing's where it was). */
export const inStep = (opts) =>
  Array.isArray(opts) && opts.every((k) => CLIP_CLEAN.includes(k));
/** The recording and clean sound of content `c` to compare, { raw, clean }:
    a voice's or a camera's, cleaned in step. Else null (a screen's clean sound
    goes into the video made of it, which has no words to go by). */
export function cleanPair(c) {
  const of = recOf(c);
  const k = c?.rec?.clean;
  if (
    (of !== 'camera' && of !== 'mic') ||
    !k?.id ||
    !c.rec.raw ||
    k.id === c.rec.raw ||
    !inStep(k.opts)
  )
    return null;
  return { raw: c.rec.raw, clean: k.id };
}
/** Content `c` with what clean sound `clean` lost (`got`: { back, gain }), or
    null when that's not what it has, or it's been checked. */
export function withNodeLost(c, clean, got) {
  const k = c?.rec?.clean;
  if (!cleanPair(c) || k.id !== clean || k.back) return null;
  return { ...c, rec: { ...c.rec, clean: { ...k, ...got } } };
}
/** What's put back when content `c` is heard: { raw, clean, back, gain }, or
    null when it isn't showing its clean file or nothing's to be put back. */
export function backOfNode(c) {
  const pair = cleanPair(c);
  const k = c?.rec?.clean;
  if (!pair || c.assetId !== k.id || !k.back?.length || k.noBack) return null;
  return { ...pair, back: k.back, gain: k.gain };
}
/** What a clip of content `c`, showing file `id`, plays: its recording, with
    its clean sound on it as a clip's Studio Sound and what's known of what that
    lost, { asset, clean }. Null when it's to play `id` itself: it isn't the
    clean file, or the recording's left the library (`raw`: its row). */
export function takeAsClip(c, id, raw) {
  const pair = cleanPair(c);
  if (!pair || id !== pair.clean || !raw || raw.archived || raw.id !== pair.raw)
    return null;
  const { at: _at, ...k } = c.rec.clean;
  return { asset: pair.raw, clean: k };
}

/* A camera's look on a recording node (camLook.js, RecDialogs.jsx). A node's
   file is what everything uses it for (video edits, references, downloads,
   agents) and there's no clip to keep settings on, so a look set as it's
   recorded goes into a video of the take (lookRender.js lookVideo), made in
   this browser, free. `rec.look`: what it was, what the next take starts from;
   `rec.shot`: the take as shot, in the library; `rec.looked`: the video with
   the look. Its voice is cleaned from that video, so either way it keeps
   both.
 */

/** Content `c` with video `id`, of take `shot` with look `look`, as its file. */
export const withLooked = (c, id, shot, look) => ({
  ...c,
  assetId: id,
  rec: { ...c.rec, look, shot, looked: id },
});
/** Which content `c` shows: 'look' (its video with the look, cleaned or not),
    'shot' (the take as shot), or null (no look went into this take's file). */
export function lookUsing(c) {
  const { shot, looked, clean } = c?.rec || {};
  if (recOf(c) !== 'camera' || !shot || !looked) return null;
  if (c.assetId === shot) return 'shot';
  return c.assetId === looked || c.assetId === clean?.id ? 'look' : null;
}
/** Content `c` showing its video with the look (`which` 'look') or its take as
    shot ('shot'), or null when it can't. */
export function showLook(c, which) {
  const now = lookUsing(c);
  if (!now || now === which) return null;
  return {
    ...c,
    assetId: which === 'shot' ? c.rec.shot : c.rec.clean?.id || c.rec.looked,
  };
}
