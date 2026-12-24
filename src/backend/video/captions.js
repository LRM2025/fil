/* Captions: the words said in a video edit's sounds and videos, timed to
   the word (made by the server, server/captions.js: a Fil voiceover's own
   script aligned to it, else the speech transcribed), shown over the
   frame by drawFrame (frame.js) as they're said, in the preview and the
   export alike, and kept as SRT or WebVTT.

   The words are kept by file, at their times in it (`track`), not on the
   timeline: a sound's captions follow it wherever it's moved, trimmed,
   split or sped up, and show only while it's heard. They're split into
   captions here, by the look's rules (so many characters a line, so many
   lines), at pauses and the ends of sentences, and where a person split
   or merged them. A track is too big for the edit's node (a half hour
   is thousands of words), so it's its own file, named by what's in it
   (trackId): the edit keeps that name (`edit.cap.file`), its look and
   whether captions show (`edit.cap`), and undo puts the old name back. */

import {
  endOf,
  isFreeze,
  speedOf,
  trackOf,
  FONTS,
  normPlaces,
} from './edit.js';
import {
  fileAt,
  fileEnd,
  rampKey,
  ramped,
  speedAt,
  timeAt,
} from './speedMap.js';
import { whereNow } from './chapterMarks.js';
import { soundEdit } from './splits.js';

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;
const EPS = 1e-3;

/* The look. */
// What every look starts from: sizes in frame pixels (the frame is 1080 on
// its short side), `hi` the colour of the word being said (null: none;
// `hiBox`: a box of it behind the word instead),
// `box` behind each line, the whole caption, a band across the frame (to
// its edge, low or high in it, as a film's letterbox) or none (then an
// outline or a soft shadow, or a `glow` of a colour), `pos` the bottom,
// middle or top with `y` down from there, `track` the space between
// letters (a share of the size), and how many characters, lines and words
// a caption holds (`words` 0: as many as fit).
export const CAP_BASE = {
  font: 'Inter',
  weight: 600,
  size: 50,
  color: '#ffffff',
  hi: null,
  hiBox: false,
  box: 'line',
  bg: '#000000',
  bgOp: 0.6,
  outline: 0,
  outColor: '#000000',
  glow: null,
  track: 0,
  pos: 'b',
  y: 0,
  upper: false,
  anim: 'fade',
  chars: 42,
  lines: 2,
  words: 0,
};
export const CAP_PRESETS = {
  clean: { label: 'Clean', about: 'White on a soft box, two lines', set: {} },
  bold: {
    label: 'Bold social',
    about: 'Big capitals, the word said in yellow',
    set: {
      font: 'Inter Tight',
      weight: 800,
      size: 92,
      hi: '#ffd60a',
      box: 'none',
      outline: 7,
      pos: 'c',
      y: 250,
      upper: true,
      anim: 'pop',
      chars: 18,
      lines: 1,
      words: 3,
    },
  },
  lower: {
    label: 'Lower subtitle',
    about: 'Film subtitles, no box',
    set: {
      font: 'Instrument Sans',
      weight: 500,
      size: 44,
      box: 'none',
      pos: 'b',
      y: 0,
      anim: 'fade',
      chars: 46,
      lines: 2,
    },
  },
  karaoke: {
    label: 'Highlight',
    about: 'A dark card, the word said in blue',
    set: {
      font: 'Bricolage Grotesque',
      weight: 700,
      size: 62,
      hi: '#7ce0ff',
      box: 'block',
      bgOp: 0.72,
      chars: 30,
      lines: 2,
      anim: 'rise',
    },
  },
  pop: {
    label: 'Pop',
    about: 'Yellow capitals, a thick outline',
    set: {
      font: 'Bricolage Grotesque',
      weight: 800,
      size: 86,
      color: '#ffe14a',
      hi: '#ffffff',
      box: 'none',
      outline: 9,
      pos: 'c',
      y: 250,
      upper: true,
      anim: 'pop',
      chars: 16,
      lines: 2,
      words: 3,
    },
  },
  editorial: {
    label: 'Editorial',
    about: 'A quiet serif, as a film would',
    set: {
      font: 'Instrument Serif',
      weight: 400,
      size: 66,
      box: 'none',
      anim: 'fade',
      chars: 38,
      lines: 2,
    },
  },
  letterbox: {
    label: 'Letterbox',
    about: 'A film’s serif on a black band along the bottom',
    set: {
      font: 'Instrument Serif',
      weight: 400,
      size: 58,
      color: '#f3ead8',
      box: 'bar',
      bg: '#000000',
      bgOp: 1,
      anim: 'fade',
      chars: 40,
      lines: 2,
    },
  },
  trailer: {
    label: 'Trailer',
    about: 'Wide-spaced capitals, as a trailer’s titles',
    set: {
      font: 'Inter',
      weight: 600,
      size: 54,
      box: 'none',
      track: 0.28,
      pos: 'c',
      y: 300,
      upper: true,
      anim: 'fade',
      chars: 24,
      lines: 1,
      words: 4,
    },
  },
  glow: {
    label: 'Glow',
    about: 'Bold words in a warm glow, the word said in gold',
    set: {
      font: 'Funnel Display',
      weight: 800,
      size: 82,
      hi: '#ffd27a',
      box: 'none',
      outline: 4,
      outColor: '#3d1300',
      glow: '#ff6a2b',
      pos: 'c',
      y: 250,
      anim: 'rise',
      chars: 18,
      lines: 2,
      words: 3,
    },
  },
  noir: {
    label: 'Noir',
    about: 'Spaced serif capitals, as a film’s credits',
    set: {
      font: 'Instrument Serif',
      weight: 400,
      size: 50,
      box: 'none',
      track: 0.14,
      upper: true,
      anim: 'fade',
      chars: 30,
      lines: 2,
    },
  },
  words: {
    label: 'Word by word',
    about: 'Each word appears as it’s said',
    set: {
      font: 'Inter Tight',
      weight: 700,
      size: 76,
      box: 'none',
      outline: 5,
      pos: 'c',
      y: 240,
      anim: 'words',
      chars: 22,
      lines: 2,
    },
  },
  mono: {
    label: 'Terminal',
    about: 'Monospace on black, the word said in green',
    set: {
      font: 'JetBrains Mono',
      weight: 500,
      size: 44,
      hi: '#8cff9e',
      box: 'block',
      bgOp: 0.88,
      anim: 'fade',
      chars: 36,
      lines: 2,
    },
  },
  boxed: {
    label: 'Boxed word',
    about: 'A coloured box behind the word said',
    set: {
      font: 'Inter Tight',
      weight: 800,
      size: 78,
      hi: '#7c5cff',
      hiBox: true,
      box: 'none',
      outline: 0,
      pos: 'c',
      y: 250,
      upper: true,
      anim: 'pop',
      chars: 20,
      lines: 2,
      words: 3,
    },
  },
  minimal: {
    label: 'Minimal',
    about: 'Small, one line, no box',
    set: {
      font: 'Geist',
      weight: 500,
      size: 40,
      box: 'none',
      anim: 'fade',
      chars: 52,
      lines: 1,
    },
  },
  punchy: {
    label: 'Punchy',
    about: 'Two words at a time, the word said in green',
    set: {
      font: 'Funnel Display',
      weight: 800,
      size: 96,
      hi: '#3dff8a',
      box: 'none',
      outline: 6,
      pos: 'c',
      y: 230,
      upper: true,
      anim: 'pop',
      chars: 14,
      lines: 1,
      words: 2,
    },
  },
  soft: {
    label: 'Soft',
    about: 'Dark words on a white card',
    set: {
      font: 'DM Sans',
      weight: 600,
      size: 50,
      color: '#111111',
      box: 'block',
      bg: '#ffffff',
      bgOp: 0.94,
      anim: 'rise',
      chars: 34,
      lines: 2,
    },
  },
};
export const CAP_BOXES = [
  ['none', 'None'],
  ['line', 'Each line'],
  ['block', 'Whole caption'],
  ['bar', 'Band'],
];
export const CAP_SPOTS = [
  ['t', 'Top'],
  ['c', 'Middle'],
  ['b', 'Bottom'],
];
export const CAP_ANIMS = [
  ['none', 'None'],
  ['fade', 'Fade'],
  ['pop', 'Pop'],
  ['rise', 'Rise'],
  ['words', 'Word by word'],
];

/** Edit `edit`'s captions as kept (`edit.cap`), or null for none. */
export const capOf = (edit) =>
  edit?.cap && typeof edit.cap === 'object' ? edit.cap : null;
/** The look captions `cap` have: its preset's, then its own changes. */
export function styleOf(cap) {
  return {
    ...CAP_BASE,
    ...(CAP_PRESETS[cap?.preset]?.set || {}),
    ...(cap?.style || {}),
  };
}
/** Caption settings `cap` with `patch` applied to their look: a value that's
    the preset's own is dropped, so a look stays just its changes. */
export function withStyle(cap, patch) {
  const base = { ...CAP_BASE, ...(CAP_PRESETS[cap?.preset]?.set || {}) };
  const style = { ...(cap?.style || {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in CAP_BASE)) continue;
    if (v === undefined || v === base[k]) delete style[k];
    else style[k] = v;
  }
  const out = { ...cap };
  if (Object.keys(style).length) out.style = style;
  else delete out.style;
  return out;
}
/** Captions `cap` in preset `key`, its own changes let go. */
export const withPreset = (cap, key) => {
  const out = { ...cap, preset: CAP_PRESETS[key] ? key : 'clean' };
  delete out.style;
  return out;
};

/* Places: where captions sit for a stretch of time instead of where their
   look puts them (under the chin while a face fills the frame, on the
   seam while it's split in two), kept as `cap.places` ([{ at, end, pos,
   y }] on the timeline, by start, none overlapping: edit.js normPlaces).
   A caption is drawn at the place of the moment it's drawn at, so it
   moves on the cut its stretch starts on; the places follow their scenes
   as the edit changes (followPlaces). A preset or a look leaves them. */
/** The place captions `cap` have at `t` ({ at, end, pos, y }), or null
    for their look's own. */
export function placeAt(cap, t) {
  for (const p of cap?.places || []) {
    if (p.at > t + 1e-6) break;
    if (t < p.end - 1e-6) return p;
  }
  return null;
}
/** The look captions `cap` have at `t`: styleOf, at its place then. */
export function styleAt(cap, t) {
  const S = styleOf(cap);
  const p = placeAt(cap, t);
  return p ? { ...S, pos: p.pos, y: p.y } : S;
}
/** Captions `cap` with places `list` instead of theirs. */
export function withPlaces(cap, list) {
  const places = normPlaces(list);
  const out = { ...cap };
  if (places.length) out.places = places;
  else delete out.places;
  return out;
}
/** Captions `cap` at `place` ({ pos, y }) from `at` to `end`, over what
    was there (the places there cut round it); null puts them back where
    their look has them then. */
export function withPlace(cap, at, end, place) {
  const a = r3(Math.max(0, at)),
    b = r3(end);
  const out = [];
  for (const p of cap?.places || []) {
    if (p.end <= a + EPS || p.at >= b - EPS) out.push(p);
    else {
      if (p.at < a - EPS) out.push({ ...p, end: a });
      if (p.end > b + EPS) out.push({ ...p, at: b });
    }
  }
  if (place && b - a >= 0.05 - EPS)
    out.push({ at: a, end: b, pos: place.pos, y: Math.round(place.y || 0) });
  return withPlaces(cap, out);
}
/** Captions `cap` with place `i` changed by `patch` ({ at?, end?, pos?,
    y? }): moved or stretched over the ones beside it. */
export function setPlace(cap, i, patch) {
  const p = cap?.places?.[i];
  if (!p) return cap;
  const q = { ...p, ...patch };
  const rest = withPlaces(
    cap,
    cap.places.filter((_, k) => k !== i),
  );
  return withPlace(rest, q.at, Math.max(q.end, q.at + 0.05), q);
}
/** Edit `next`, made from `prev`, with its captions' places on their
    scenes still (chapterMarks.js whereNow): moved by a trim or a cut
    before them, a scene moved, shorter for a cut inside them. One whose
    time was all cut out goes. Places the change itself set stay put. */
export function followPlaces(prev, next) {
  const list = capOf(next)?.places;
  if (!list?.length || !prev || prev === next || prev.clips === next.clips)
    return next;
  const was = capOf(prev)?.places;
  if (was !== list && JSON.stringify(was) !== JSON.stringify(list)) return next;
  let moved = false;
  const out = list.map((p) => {
    const a = whereNow(prev, next, p.at),
      b = whereNow(prev, next, p.end);
    const at = a ? a.at : p.at;
    const end = b ? b.at : p.end + (at - p.at);
    if (Math.abs(at - p.at) > EPS || Math.abs(end - p.end) > EPS) moved = true;
    return { ...p, at, end };
  });
  return moved ? { ...next, cap: withPlaces(next.cap, out) } : next;
}

/* The words. */
/** A track as it's kept (or null): `{ v: 1, words: { [asset]: [[text,
    start, end, mark?, hold?, lead?], …] }, src: { [asset]: 'align' |
    'stt' } }`, times in seconds in the file (a file read with nothing
    said, music say, keeps an empty list: it isn't new). `mark` 1: a
    caption starts at this word; 2: it never does (0: either). `hold`: how
    long a caption ending on this word shows past it, `lead` how long one
    starting on it shows before it (seconds as it plays; set by its Start
    and End, so when a caption shows is kept apart from when its words are
    said). */
export const MAX_WORDS = 80000;
/** A word as a track keeps it (normTrack), what it leaves out at the end. */
function wordOf(text, s, e, mark = 0, hold = null, lead = null) {
  if (lead != null) return [text, s, e, mark, hold, lead];
  if (hold != null) return [text, s, e, mark, hold];
  return mark ? [text, s, e, mark] : [text, s, e];
}
// Word `w` at `s`–`e`, the rest of it as it was.
const retimed = (w, s, e) =>
  wordOf(w[0], s, e, w[3] || 0, w[4] ?? null, w[5] ?? null);
const ASSET = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function normTrack(raw) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !raw.words ||
    typeof raw.words !== 'object'
  )
    return null;
  const words = {};
  const src = {};
  let n = 0;
  for (const [asset, list] of Object.entries(raw.words)) {
    if (!ASSET.test(asset) || !Array.isArray(list)) continue;
    const out = [];
    for (const w of list) {
      if (!Array.isArray(w)) continue;
      const text = String(w[0] ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
      const s = Number(w[1]),
        e = Number(w[2]);
      if (!text || !Number.isFinite(s) || !Number.isFinite(e) || s < 0)
        continue;
      const show = (v) => (Number.isFinite(v) ? r2(clamp(v, -30, 30)) : null);
      out.push(
        wordOf(
          text,
          r2(s),
          r2(Math.max(s, e)),
          w[3] === 1 || w[3] === 2 ? w[3] : 0,
          show(w[4]),
          show(w[5]),
        ),
      );
    }
    out.sort((a, b) => a[1] - b[1]);
    n += out.length;
    if (n > MAX_WORDS) break;
    words[asset] = out;
    // How its words came: aligned to a script, or read by Scribe ('stt'), Grok or Gemini.
    if (['align', 'stt', 'grok', 'gemini'].includes(raw.src?.[asset]))
      src[asset] = raw.src[asset];
  }
  if (Object.keys(words).length > 400) return null;
  return { v: 1, words, src };
}
/** How many words track `track` holds. */
export const wordCount = (track) =>
  Object.values(track?.words || {}).reduce((n, l) => n + l.length, 0);
/** A track's name, from what's in it (the same here and on the server). */
export function trackId(track) {
  const s = JSON.stringify(track);
  // cyrb53, two halves.
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    't' +
    (h2 >>> 0).toString(36).padStart(7, '0') +
    (h1 >>> 0).toString(36).padStart(7, '0')
  );
}
export const TRACK_ID = /^t[a-z0-9]{8,16}$/;

// Tracks this tab has, by name: the stage, the export and the export queue
// read them here.
const tracks = new Map();
export const putTrack = (id, track) => (tracks.set(id, track), id);
export const getTrack = (id) => (id ? tracks.get(id) || null : null);
/** Track `track` kept under its name; the name. */
export const keepTrack = (track) => putTrack(trackId(track), track);
/** The words edit `edit` shows, when its track is here. */
export const trackFor = (edit) => getTrack(capOf(edit)?.file);

/** A voiceover's script as it's said: an expressive model's [tags] and
    any markup left out. */
export function spokenText(text) {
  return String(text || '')
    .replace(/\[[^\]\n]{0,60}\]/g, ' ')
    .replace(/<[^>\n]{0,200}>/g, ' ')
    .replace(/[*_#`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* What's heard. */
/** Whether clip `c` is heard in edit `edit` (player.js heard). */
export function heardClip(edit, c) {
  // (A freeze frame is silent, and no words run under it: freeze.js.)
  if (
    !(c.kind === 'video' || c.kind === 'audio') ||
    c.mute ||
    !c.asset ||
    c.html ||
    isFreeze(c)
  )
    return false;
  const lane = trackOf(edit, c.track);
  // (Silent at its volume, unless its volume keyframes make it heard.)
  return (
    !!lane &&
    !lane.mute &&
    (c.keys?.vol?.length ? c.keys.vol.some(([, v]) => v > 0) : (c.vol ?? 1) > 0)
  );
}
/** The files heard in edit `edit`, each once, the first heard first:
    `{ asset, kind, len, name, node }`. */
export function soundsOf(edit) {
  const seen = new Map();
  for (const c of edit.clips
    .filter((x) => heardClip(edit, x))
    .sort((a, b) => a.at - b.at))
    if (!seen.has(c.asset))
      seen.set(c.asset, {
        asset: c.asset,
        kind: c.kind,
        len: c.len || 0,
        name: c.name,
        node: c.node,
      });
  return [...seen.values()];
}
// ElevenLabs Forced Alignment (and Scribe), USD an hour of sound.
export const CAPTION_USD_HOUR = 0.22;
/** Cents to caption `seconds` of sound at `usdHour`. */
export const captionCredits = (seconds, usdHour = CAPTION_USD_HOUR) =>
  Math.max(1, Math.ceil((Math.max(0, seconds) / 3600) * usdHour * 100 - 1e-6));

/* Who transcribes what's said. A voiceover made in Fil is matched to its
   own script (ElevenLabs Forced Alignment) whichever is picked; any other
   sound or video goes to the service picked. Each one's model (its runs),
   price (USD an hour of sound), word error rate on Artificial Analysis's
   public benchmark (%, lower is better), word timing where FA-Bench
   measured it (ms from the real boundaries; Grok's against Scribe's, on
   ten Fil voiceovers), the longest sound it reads
   with word times (seconds) and whether it reads sound files alone (a
   video's sound isn't read); what it doesn't read goes to Scribe. */
export const CAPTION_SERVICES = {
  scribe: {
    label: 'Scribe v2',
    by: 'ElevenLabs',
    model: 'elevenlabs/captions',
    usd: 0.22,
    wer: 2.2,
    ms: 32,
    timing: '±32 ms timing',
    about:
      'The most exact word times measured, and it keeps every um, so cuts land clean.',
  },
  grok: {
    label: 'Grok',
    by: 'xAI · Voice Transcribe 2.0',
    model: 'xai/captions',
    usd: 0.1,
    wer: 2.3,
    ms: null,
    timing: '±17 ms of Scribe',
    about:
      'Under half the price and nearly as accurate. On ten Fil voiceovers its word times landed about 17 ms from Scribe’s.',
  },
  gemini: {
    label: 'Gemini',
    by: 'Google · 3.5 Transcribe',
    model: 'google/captions',
    usd: 0.3,
    wer: 2.6,
    ms: null,
    max: 1800,
    sounds: true,
    timing: 'rough timing',
    about:
      'Its word times are experimental, to a tenth of a second. Videos, and sounds over 30 minutes, go to Scribe.',
  },
};
export const CAPTION_SERVICE = 'scribe';
/** Service `s` when it's one, else Scribe. */
export const serviceOr = (s) => (CAPTION_SERVICES[s] ? s : CAPTION_SERVICE);
/** How soon (ms) to fetch captions' price `q` again, before it runs out:
    a price lasts 5 minutes, `expires` and `now` on the server's clock, so this
    one's is never in it. */
export const quoteRefresh = (q) => {
  const life =
    q?.expires > 0 && q?.now > 0 && q.expires > q.now
      ? q.expires - q.now
      : 5 * 60e3;
  return Math.max(life / 2, life - 30e3);
};
/** Whether error `e` from pricing captions says the service picked isn't
    set up (server/captions.js). */
export const notSetUp = (e) => /isn’t set up yet/.test(e?.message || '');
/** What pricing the new sounds answers when there's nothing new to read. */
export const NOTHING_NEW = 'Every sound in this video has captions already.';
/** Which reads file `f` ({ seconds, script, kind }) for service `svc`:
    'align' (its script), or the service, Scribe for what it doesn't read. */
export const readerOf = (f, svc) => {
  if (f.script) return 'align';
  const s = serviceOr(svc),
    S = CAPTION_SERVICES[s];
  return (S.max && f.seconds > S.max) || (S.sounds && f.kind === 'video')
    ? 'scribe'
    : s;
};
/** USD to caption files `files` ({ seconds, script, kind }) with service
    `svc`. */
export const captionUsd = (files, svc) =>
  files.reduce((n, f) => {
    const r = readerOf(f, svc);
    return (
      n +
      (Math.max(1, f.seconds) / 3600) *
        (r === 'align' ? CAPTION_USD_HOUR : CAPTION_SERVICES[r].usd)
    );
  }, 0);

/* Captions on the timeline. */
const len = (ws) =>
  ws.reduce((n, w) => n + w.text.length, 0) + Math.max(0, ws.length - 1);
// Words `ws` in lines of at most `chars` characters and `most` words, two
// lines balanced; a word longer than a line has one to itself.
function wrap(ws, chars, most) {
  const lines = [];
  let cur = [];
  for (const w of ws) {
    if (cur.length && (len([...cur, w]) > chars || cur.length >= most)) {
      lines.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) lines.push(cur);
  if (lines.length === 2) {
    // The split that evens the two lines, the top one no longer, and that
    // falls after a comma or a full stop when one is near.
    const all = [...lines[0], ...lines[1]];
    let best = null;
    for (let k = 1; k < all.length; k++) {
      const a = all.slice(0, k),
        b = all.slice(k);
      if (
        len(a) > chars ||
        len(b) > chars ||
        a.length > most ||
        b.length > most
      )
        continue;
      const end = a.at(-1).text;
      const score =
        Math.abs(len(a) - len(b)) +
        (len(a) > len(b) ? 2 : 0) -
        (ENDS.test(end) ? 16 : PAUSES.test(end) ? 10 : 0);
      if (!best || score < best.score) best = { score, a, b };
    }
    if (best) return [best.a, best.b];
  }
  return lines;
}
const ENDS = /[.!?…]["”’)\]]*$/;
const PAUSES = /[,;:—–]["”’)\]]*$/;
// Words `list` (one clip's, in order) as captions' words: a new one at a
// marked word, a pause, the end of a sentence, or when the next word
// wouldn't fit; never at a word marked to join.
function segment(list, S) {
  const most = S.words > 0 ? S.words : Infinity;
  // How many lines words `ws` take, filled greedily (as wrap does before
  // it evens two lines, which never adds one).
  const count = (ws) => {
    let lines = 1,
      chars = -1,
      n = 0;
    for (const w of ws) {
      if (n && (chars + 1 + w.text.length > S.chars || n >= most)) {
        lines++;
        chars = -1;
        n = 0;
      }
      chars += 1 + w.text.length;
      n++;
    }
    return lines;
  };
  const fits = (ws) => count(ws) <= S.lines;
  const groups = [];
  let cur = [];
  for (let p = 0; p < list.length; p++) {
    const w = list[p];
    if (cur.length && w.f !== 2) {
      const last = cur.at(-1);
      let brk = w.f === 1 || w.t0 - last.t1 > 0.75 || w.t1 - cur[0].t0 > 7;
      if (!brk && ENDS.test(last.text) && len(cur) >= Math.min(8, S.chars / 2))
        brk = true;
      // A clause's end with a breath after it, once a line is mostly full,
      // unless the rest of the sentence fits too.
      if (
        !brk &&
        PAUSES.test(last.text) &&
        w.t0 - last.t1 >= 0.15 &&
        len(cur) >= S.chars * 0.6
      ) {
        const rest = [];
        for (let q = p; q < list.length && rest.length < 30; q++) {
          rest.push(list[q]);
          if (ENDS.test(list[q].text)) break;
        }
        // On its own line, so the line breaks where the clause does.
        const keep =
          S.lines === 1
            ? fits([...cur, ...rest])
            : count(cur) === 1 && count(rest) <= S.lines - 1;
        brk = !(ENDS.test(rest.at(-1).text) && keep);
      }
      if (!brk && !fits([...cur, w])) {
        // Over: at a comma in its second half when there's one.
        let k = -1;
        for (let i = cur.length - 2; i >= Math.floor(cur.length / 2); i--)
          if (
            PAUSES.test(cur[i].text) &&
            !cur.slice(i + 1).some((x) => x.f === 2)
          ) {
            k = i;
            break;
          }
        if (k >= 0) {
          groups.push(cur.slice(0, k + 1));
          cur = cur.slice(k + 1);
          if (fits([...cur, w])) {
            cur.push(w);
            continue;
          }
        } else {
          // What's left of the sentence is short: shared out with this
          // caption, so neither is a word or two on its own.
          const rest = [];
          for (let q = p; q < list.length; q++) {
            if (q > p && (list[q].f === 1 || list[q].t0 - list[q - 1].t1 > 0.3))
              break;
            rest.push(list[q]);
            if (ENDS.test(list[q].text) || PAUSES.test(list[q].text)) break;
          }
          if (
            len(rest) < (S.chars * S.lines) / 3 &&
            rest.every((x) => x.f !== 1)
          ) {
            const all = [...cur, ...rest];
            let best = -1;
            for (let i = 1; i < cur.length; i++) {
              const a = all.slice(0, i),
                b = all.slice(i);
              if (all[i].f === 2 || !fits(a) || !fits(b)) continue;
              if (
                best < 0 ||
                Math.abs(len(a) - len(b)) <
                  Math.abs(len(all.slice(0, best)) - len(all.slice(best)))
              )
                best = i;
            }
            if (best > 0) {
              groups.push(cur.slice(0, best));
              cur = [...cur.slice(best), w];
              continue;
            }
          }
        }
        brk = true;
      }
      if (brk) {
        groups.push(cur);
        cur = [];
      }
    }
    cur.push(w);
  }
  if (cur.length) groups.push(cur);
  return groups;
}

// The words of file `asset` said in each part `spans` plays ([from, to]
// in the file, by clip `c` at its speed as it goes, speedMap.js, `at`
// seconds into the run on the timeline), in
// captions by the look's rules: worked out once for a track, so moving a
// clip only moves its captions. A run is a clip and those that carry on
// from it (a word cut out of what's said leaves it in two): one caption
// carries on across the cut, as the sentence does.
const splitCache = new WeakMap();
function splitOf(track, asset, spans, S) {
  let byKey = splitCache.get(track);
  if (!byKey) splitCache.set(track, (byKey = new Map()));
  const key = [
    asset,
    spans
      .map((p) => [p.at, p.from, p.to, speedOf(p.c), rampKey(p.c)].join(','))
      .join(';'),
    S.chars,
    S.lines,
    S.words,
    S.upper ? 1 : 0,
  ].join('|');
  let groups = byKey.get(key);
  if (groups) return groups;
  const words = track.words[asset];
  const list = [];
  spans.forEach(({ at, from, to, c }, part) => {
    for (let i = 0; i < words.length; i++) {
      const [text, s, e, f, hold, lead] = words[i];
      const mid = (s + e) / 2;
      if (mid < from - EPS || mid >= to - EPS) continue;
      list.push({
        i,
        part,
        text: S.upper ? text.toUpperCase() : text,
        f,
        t0: at + timeAt(c, Math.max(s, from)),
        t1: at + timeAt(c, Math.min(e, to)),
        hold: hold ?? null,
        lead: lead ?? null,
      });
    }
  });
  const most = S.words > 0 ? S.words : Infinity;
  groups = segment(list, S).map((ws) => ({
    ws,
    lines: wrap(ws, S.chars, most).map((l) => l.length),
  }));
  byKey.set(key, groups);
  return groups;
}
// Whether clip `b` carries on from clip `a` in its file: the same file,
// on the same lane at the same speed (where one ends and the other
// starts, when either ramps), straight after it on the timeline and later
// in the file (what was between them cut out).
const sameSpeed = (a, b) =>
  ramped(a) || ramped(b)
    ? Math.abs(speedAt(a, a.dur) - speedAt(b, 0)) < 0.01
    : speedOf(a) === speedOf(b);
const carriesOn = (a, b) =>
  a.asset === b.asset &&
  a.track === b.track &&
  sameSpeed(a, b) &&
  Math.abs(b.at - endOf(a)) < 0.002 &&
  (b.in || 0) >= fileEnd(a) - 0.002;
/** Edit `edit`'s captions with words `track` and look `S`, in order:
    `{ id, clip, asset, i, j, at, end, words, lines }`, `words` each `{ i,
    text, t0, t1 }` (times on the timeline), `lines` the words in lines,
    `i`–`j` the words' place in their file's list (`hid`: those of them
    cut out of the video), `from`–`to` the part of the file its clips play,
    `after` the next caption's first word in the same file. A caption
    shows from its first word to a moment after its last, never over the
    next. */
export function cuesOf(edit, track, S = styleOf(capOf(edit))) {
  const out = [];
  if (!track?.words) return out;
  // Shown while they're heard: a J or L cut's words before or after their
  // picture (splits.js).
  edit = soundEdit(edit);
  const heard = edit.clips
    .filter((c) => heardClip(edit, c) && track.words[c.asset]?.length)
    .sort((a, b) => a.at - b.at);
  const runs = [];
  for (const c of heard) {
    const run = runs.find((r) => carriesOn(r.at(-1), c));
    if (run) run.push(c);
    else runs.push([c]);
  }
  for (const run of runs) {
    const c0 = run[0];
    const spans = run.map((c) => ({
      at: r3(c.at - c0.at),
      from: c.in || 0,
      to: fileEnd(c),
      c,
    }));
    for (const g of splitOf(track, c0.asset, spans, S)) {
      const ws = g.ws.map(({ part, ...w }) => ({
        ...w,
        t0: c0.at + w.t0,
        t1: c0.at + w.t1,
      }));
      const first = run[g.ws[0].part],
        last = run[g.ws.at(-1).part];
      let k = 0;
      const lines = g.lines.map((n) => ws.slice(k, (k += n)));
      // From its first word, or as long before it as its Start says (not
      // after its last word).
      const lead = Math.max(ws[0].lead ?? 0, ws[0].t0 - ws.at(-1).t1 + 0.1);
      const i = ws[0].i,
        j = ws.at(-1).i + 1;
      // Words between its first and last cut out of the video (a filler
      // word): kept in the words, not shown.
      const seen = new Set(ws.map((w) => w.i));
      const hid = [];
      for (let x = i; x < j; x++) if (!seen.has(x)) hid.push(x);
      out.push({
        id: `${first.id}.${i}`,
        clip: first.id,
        asset: c0.asset,
        i,
        j,
        ...(hid.length ? { hid } : {}),
        at: Math.max(first.at, ws[0].t0 - lead),
        end: ws.at(-1).t1,
        hold: ws.at(-1).hold,
        words: ws,
        lines,
        stop: endOf(last),
        // The part of the file its clips play: its words stay in it.
        from: first.in || 0,
        to: fileEnd(last),
      });
    }
  }
  out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  // Held a moment past the last word, and long enough to read; or as long
  // as its End says. Never over the next.
  for (let k = 0; k < out.length; k++) {
    const next = out[k + 1]?.at ?? Infinity;
    const cue = out[k];
    if (cue.hold != null)
      cue.end = r3(Math.max(cue.at + 0.1, Math.min(cue.end + cue.hold, next)));
    else {
      const want = Math.max(cue.end + 0.4, cue.at + 0.8);
      cue.end = r3(Math.max(cue.end, Math.min(want, next, cue.stop + 0.4)));
    }
    cue.at = r3(cue.at);
    // The next one's first word, when it's of the same file (Merge).
    if (out[k + 1]?.asset === cue.asset) cue.after = out[k + 1].i;
    delete cue.hold;
  }
  return out;
}
// Each edit's captions, worked out once for its words.
const cueCache = new WeakMap();
/** Edit `edit`'s captions with the words this tab has (cuesOf), or []. */
export function cuesNow(edit) {
  const track = trackFor(edit);
  if (!track) return [];
  const hit = cueCache.get(edit);
  if (hit?.track === track) return hit.cues;
  const cues = cuesOf(edit, track);
  cueCache.set(edit, { track, cues });
  return cues;
}
/** The caption showing at `t` among `cues` (the latest to start), or null. */
export function cueAt(cues, t) {
  let lo = 0,
    hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].at <= t + 1e-6) lo = mid + 1;
    else hi = mid;
  }
  for (let k = lo - 1; k >= 0 && k >= lo - 4; k--)
    if (t < cues[k].end - 1e-6) return cues[k];
  return null;
}
/** A caption's words as one line of text. */
export const cueText = (cue) =>
  cue.lines.map((l) => l.map((w) => w.text).join(' ')).join(' ');

/* Changing captions: each makes a new track (the old one stays as it was,
   for undo). `cue` is one of cuesOf's. */
const withWords = (track, asset, list) => ({
  ...track,
  words: { ...track.words, [asset]: list },
});
/** Track `track` with caption `cue` saying `text` instead: the same number
    of words keep their times; otherwise its time is shared out among the
    new words by their length. Empty text removes it. Words cut out of the
    video between its first and last (`hid`) stay as they were. */
export function setCueText(track, cue, text) {
  const old = track.words[cue.asset];
  if (!old) return track;
  const hid = new Set(cue.hid || []);
  const shown = [];
  for (let x = cue.i; x < cue.j; x++) if (!hid.has(x)) shown.push(x);
  const was = shown.map((x) => old[x]);
  const tokens = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((t) => t.slice(0, 60));
  if (!tokens.length) return removeCue(track, cue);
  let made;
  if (tokens.length === was.length)
    made = was.map((w, k) => [tokens[k], ...w.slice(1)]);
  else {
    // Shared out over the time its shown words are said (around a word
    // cut out of the video, so none lands in the cut).
    const parts = [];
    for (const w of was) {
      const p = parts.at(-1);
      if (p && w[1] <= p.e + 0.75) p.e = Math.max(p.e, w[2]);
      else parts.push({ s: w[1], e: w[2] });
    }
    // What's cut out around a word cut (from the shown word before it to
    // the one after) splits a stretch in two.
    for (const x of hid) {
      if (hid.has(x - 1)) continue;
      let y = x;
      while (hid.has(y + 1)) y++;
      const hs = old[x - 1]?.[2] ?? old[x][1],
        he = old[y + 1]?.[1] ?? old[y][2];
      for (let q = 0; q < parts.length; q++) {
        const p = parts[q];
        if (he <= p.s || hs >= p.e) continue;
        parts.splice(
          q,
          1,
          ...[
            { s: p.s, e: hs },
            { s: he, e: p.e },
          ].filter((r) => r.e - r.s > 0.01),
        );
        break;
      }
    }
    const total = parts.reduce((n, p) => n + (p.e - p.s), 0) || 1;
    // Virtual time `v` (said, the cuts left out) as a time in the file, and
    // the end of the stretch it's in.
    const at = (v) => {
      for (const p of parts) {
        if (v <= p.e - p.s + 1e-9) return [p.s + v, p.e];
        v -= p.e - p.s;
      }
      return [parts.at(-1).e, parts.at(-1).e];
    };
    const weights = tokens.map((t) => t.length + 1);
    const sum = weights.reduce((a, b) => a + b, 0);
    let v = 0;
    // Merged with the next (a caption made one): its words kept together.
    const joined = was.slice(1).some((w) => w[3] === 2);
    made = tokens.map((tok, k) => {
      const d = (total * weights[k]) / sum;
      const [s0, end] = at(v + 1e-6);
      v += d;
      // Within its stretch, so it's never in a cut.
      const e0 = Math.max(s0 + 0.01, Math.min(s0 + d, end));
      return [tok, r2(s0), r2(e0), ...(k && joined ? [2] : [])];
    });
    // Its first word's mark and Start, its last's End.
    made[0] = wordOf(
      made[0][0],
      made[0][1],
      made[0][2],
      was[0][3] || 0,
      tokens.length === 1 ? (was.at(-1)[4] ?? null) : null,
      was[0][5] ?? null,
    );
    if (tokens.length > 1)
      made[made.length - 1] = retimed(
        [
          ...made.at(-1).slice(0, 3),
          made.at(-1)[3] || 0,
          was.at(-1)[4] ?? null,
        ],
        made.at(-1)[1],
        made.at(-1)[2],
      );
  }
  const kept = [...hid].map((x) => old[x]);
  const mid = [...made, ...kept].sort((x, y) => x[1] - y[1]);
  return withWords(track, cue.asset, [
    ...old.slice(0, cue.i),
    ...mid,
    ...old.slice(cue.j),
  ]);
}
/** Track `track` without caption `cue`'s words (its file's last ones
    leave it an empty list: read, so not new). */
export function removeCue(track, cue) {
  const old = track.words[cue.asset];
  if (!old) return track;
  const hid = new Set(cue.hid || []);
  const list = [
    ...old.slice(0, cue.i),
    ...old.slice(cue.i, cue.j).filter((_, k) => hid.has(cue.i + k)),
    ...old.slice(cue.j),
  ];
  return withWords(track, cue.asset, list);
}
/** Track `track` with caption `cue` shown from `at` to `end` on the
    timeline (either may be left out): kept on its first and last words as
    how long before and after them it shows, the words said when they're
    said (so cutting a word still cuts what's said). `c`: its clip. */
export function retimeCue(track, cue, c, { at, end }) {
  const old = track.words[cue.asset];
  if (!old || !cue.words?.length) return track;
  const list = old.slice();
  const first = cue.words[0],
    last = cue.words.at(-1);
  // Shown for a tenth of a second at least: never starting after it ends
  // (an SRT had read 00:00:20 --> 00:00:15.9), nor past its last word.
  if (at != null) {
    const w = list[cue.i];
    const most = Math.min(last.t1, end ?? cue.end ?? last.t1) - 0.1;
    list[cue.i] = wordOf(
      w[0],
      w[1],
      w[2],
      w[3] || 0,
      w[4] ?? null,
      r2(clamp(first.t0 - Math.min(at, most), -30, 30)),
    );
  }
  if (end != null) {
    const w = list[cue.j - 1];
    const least = (at ?? cue.at ?? first.t0) + 0.1;
    list[cue.j - 1] = wordOf(
      w[0],
      w[1],
      w[2],
      w[3] || 0,
      r2(clamp(Math.max(end, least) - last.t1, -30, 30)),
      w[5] ?? null,
    );
  }
  return withWords(track, cue.asset, list);
}
/** Track `track` with caption `cue` `by` seconds later on the timeline (as
    clip `c` plays it): its words, between the words before and after it
    (else they'd be read in another order), and within the part of the
    file its clips play (past it, its words were cut off). */
export function nudgeCue(track, cue, c, by) {
  const old = track.words[cue.asset];
  if (!old) return track;
  const hid = new Set(cue.hid || []);
  // Its shown words in stretches between those cut out.
  const parts = [];
  for (let x = cue.i; x < cue.j; x++) {
    if (hid.has(x)) continue;
    const p = parts.at(-1);
    if (p && p.j === x) p.j = x + 1;
    else parts.push({ i: x, j: x + 1 });
  }
  let lo = -Infinity,
    hi = Infinity;
  for (const p of parts) {
    lo = Math.max(lo, (old[p.i - 1]?.[2] ?? 0) - old[p.i][1]);
    hi = Math.min(hi, (old[p.j]?.[1] ?? Infinity) - old[p.j - 1][2]);
  }
  const from = cue.from ?? c?.in ?? 0,
    to = cue.to ?? (c ? fileEnd(c) : Infinity);
  lo = Math.max(lo, from - old[cue.i][1]);
  hi = Math.min(hi, to - old[cue.j - 1][2]);
  // How far in its file `by` on the timeline takes its first word: at its
  // speed as it goes from there (speedMap.js), so on a ramp the caption
  // lands where it's dragged to.
  const s0 = old[parts[0]?.i ?? cue.i][1];
  const d = r2(
    clamp(
      c ? fileAt(c, timeAt(c, s0) + by) - s0 : by,
      Math.min(0, lo),
      Math.max(0, hi),
    ),
  );
  if (!d) return track;
  const list = old.slice();
  for (const p of parts)
    for (let x = p.i; x < p.j; x++)
      list[x] = retimed(old[x], r2(old[x][1] + d), r2(old[x][2] + d));
  return withWords(track, cue.asset, list);
}
/** Track `track` with caption `cue` split before its `k`th word (from 1). */
export function splitCue(track, cue, k) {
  const old = track.words[cue.asset];
  // Its `k`th shown word (one cut out between isn't counted).
  const at = cue.words?.[k]?.i ?? cue.i + k;
  if (!old || !(k > 0 && at < cue.j)) return track;
  const list = old.slice();
  list[at] = wordOf(
    list[at][0],
    list[at][1],
    list[at][2],
    1,
    list[at][4] ?? null,
    list[at][5] ?? null,
  );
  return withWords(track, cue.asset, list);
}
/** Track `track` with caption `cue` and the one after it (on its clip)
    one caption. */
export function mergeCue(track, cue) {
  const old = track.words[cue.asset];
  // The next caption's first word (past any cut out of the video).
  const at = cue.after ?? cue.j;
  if (!old || at >= old.length) return track;
  const list = old.slice();
  list[at] = wordOf(
    list[at][0],
    list[at][1],
    list[at][2],
    2,
    list[at][4] ?? null,
    list[at][5] ?? null,
  );
  return withWords(track, cue.asset, list);
}

/** Track `track` with word `i` of file `asset` saying `text` instead (its
    time shared out when it's now several words; none removes it). */
export function setWordText(track, asset, i, text) {
  const old = track.words[asset];
  if (!old?.[i]) return track;
  return setCueText(track, { asset, i, j: i + 1 }, text);
}

/* The words as a script to edit the video by (CaptionsTab.jsx). */
/** Captions `cues` as their words in order, each `{ k, cue, clip, asset,
    i, text, t0, t1 }` (`k` its place, `text` as said, not in capitals). */
export function transcriptOf(cues, track) {
  const out = [];
  for (const cue of cues)
    for (const w of cue.words)
      out.push({
        k: out.length,
        cue: cue.id,
        clip: cue.clip,
        asset: cue.asset,
        i: w.i,
        text: track?.words[cue.asset]?.[w.i]?.[0] ?? w.text,
        t0: w.t0,
        t1: w.t1,
      });
  return out;
}
/** The time on the timeline that deleting words `a`–`b` of transcript
    `words` cuts: from the first word's start (after the word before it
    ends) to the next word's start, or a breath after the last when the
    next is further off. */
export function cutSpanOf(words, a, b) {
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  const first = words[lo],
    last = words[hi];
  if (!first || !last) return null;
  const prev = words[lo - 1],
    next = words[hi + 1];
  let t0 = first.t0 - 0.02;
  if (prev && prev.t1 <= first.t0 + EPS) t0 = Math.max(t0, prev.t1);
  let t1 = last.t1 + 0.25;
  if (next && next.t0 >= last.t1 - EPS) t1 = Math.min(t1, next.t0 - 0.02);
  t1 = Math.max(t1, last.t1);
  return [r3(Math.max(0, t0)), r3(t1)];
}

/* Files for YouTube and players. */
const stamp = (t, sep) => {
  const ms = Math.round(Math.max(0, t) * 1000);
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000),
    s = Math.floor((ms % 60000) / 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(ms % 1000, 3)}`;
};
const linesOf = (cue) =>
  cue.lines.map((l) => l.map((w) => w.text).join(' ')).join('\n');
/** Captions `cues` as an SRT file. */
export const toSRT = (cues) =>
  cues
    .map(
      (c, k) =>
        `${k + 1}\n${stamp(c.at, ',')} --> ${stamp(c.end, ',')}\n${linesOf(c)}\n`,
    )
    .join('\n');
// WebVTT's text is markup: "I <3 AT&T" would start a tag and lose words.
const vttText = (t) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Captions `cues` as a WebVTT file. */
export const toVTT = (cues) =>
  'WEBVTT\n\n' +
  cues
    .map(
      (c) =>
        `${stamp(c.at, '.')} --> ${stamp(c.end, '.')}\n${vttText(linesOf(c))}\n`,
    )
    .join('\n');

/* Drawn over the frame. */
const FONT = (S, size) =>
  `${S.weight} ${size}px "${S.font}", "Inter", system-ui, sans-serif`;
const hexA = (hex, a) => {
  const m = /^#([0-9a-f]{6})/i.exec(hex || '');
  if (!m) return hex || '#000';
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${clamp(a, 0, 1)})`;
};
const backOut = (q) => 1 + 2.2 * Math.pow(q - 1, 3) + 1.2 * Math.pow(q - 1, 2);
/** Where caption `cue` sits on frame `F` in look `S`, laid out with `ctx`:
    its lines (each with its words' widths), size and box. */
export function cueLayout(ctx, cue, S, F) {
  let size = S.size;
  ctx.font = FONT(S, size);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(S.track || 0) * size}px`;
  const space = ctx.measureText(' ').width;
  let lines = cue.lines.map((l) => {
    const ws = l.map((w) => ctx.measureText(w.text).width);
    return {
      words: l,
      ws,
      w: ws.reduce((a, b) => a + b, 0) + space * (l.length - 1),
    };
  });
  // Too wide for the frame: smaller.
  const widest = Math.max(1, ...lines.map((l) => l.w));
  const room = F.w * 0.9 - S.size * 0.8;
  const k = widest > room ? room / widest : 1;
  if (k < 1) {
    size = S.size * k;
    lines = lines.map((l) => ({
      ...l,
      ws: l.ws.map((x) => x * k),
      w: l.w * k,
    }));
  }
  const lh = size * 1.28;
  const pad = [size * 0.18, size * 0.36];
  const h = lines.length * lh;
  const m = 0.075 * F.h;
  const cy =
    S.pos === 't'
      ? m + h / 2 + pad[0]
      : S.pos === 'c'
        ? F.h / 2
        : F.h - m - h / 2 - pad[0];
  const top = cy + (S.y || 0) - h / 2;
  return {
    lines,
    size,
    lh,
    pad,
    top,
    h,
    space: space * k,
    w: Math.max(...lines.map((l) => l.w)),
  };
}
/** Draws edit `edit`'s caption at `t` on `ctx` (in frame pixels of frame
    `F`), when it has captions on and their words are here. */
export function drawCaptions(ctx, edit, t, F) {
  const cap = capOf(edit);
  if (!cap?.on) return;
  const cue = cueAt(cuesNow(edit), t);
  if (!cue) return;
  drawCue(ctx, cue, styleAt(cap, t), F, t);
}
export function drawCue(ctx, cue, S, F, t) {
  const L = cueLayout(ctx, cue, S, F);
  const into = t - cue.at,
    left = cue.end - t;
  let op = 1,
    scale = 1,
    dy = 0;
  if (S.anim !== 'none' && S.anim !== 'words') {
    const q = clamp(into / 0.18, 0, 1);
    if (S.anim === 'fade') op = q;
    if (S.anim === 'pop') {
      op = clamp(q * 3, 0, 1);
      scale = 0.82 + 0.18 * backOut(q);
    }
    if (S.anim === 'rise') {
      op = q;
      dy = (1 - (1 - (1 - q) ** 3)) * L.size * 0.45;
    }
  }
  if (S.anim !== 'none') op *= clamp(left / 0.12, 0, 1);
  if (op <= 0.002) return;
  ctx.save();
  const cx = F.w / 2;
  const mid = L.top + L.h / 2;
  ctx.translate(cx, mid + dy);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.translate(-cx, -mid);
  ctx.globalAlpha = op;
  ctx.font = FONT(S, L.size);
  if ('letterSpacing' in ctx)
    ctx.letterSpacing = `${(S.track || 0) * L.size}px`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const r = L.size * 0.24;
  if (S.box === 'bar') {
    // Across the frame, to its edge when low or high in it.
    ctx.fillStyle = hexA(S.bg, S.bgOp);
    const y0 = S.pos === 't' && !S.y ? 0 : L.top - L.pad[0] * 2.5,
      y1 = S.pos === 'b' && !S.y ? F.h : L.top + L.h + L.pad[0] * 2.5;
    ctx.fillRect(0, y0, F.w, y1 - y0);
  }
  if (S.box === 'block') {
    ctx.fillStyle = hexA(S.bg, S.bgOp);
    ctx.beginPath();
    ctx.roundRect(
      cx - L.w / 2 - L.pad[1],
      L.top - L.pad[0],
      L.w + L.pad[1] * 2,
      L.h + L.pad[0] * 2,
      r,
    );
    ctx.fill();
  }
  // The word being said: the last to start.
  let now = -1;
  for (const w of cue.words) if (t >= w.t0 - 0.02) now = w.i;
  L.lines.forEach((line, n) => {
    const y = L.top + L.lh * (n + 0.5);
    if (S.box === 'line') {
      ctx.fillStyle = hexA(S.bg, S.bgOp);
      ctx.beginPath();
      ctx.roundRect(
        cx - line.w / 2 - L.pad[1],
        y - L.lh / 2 - L.pad[0] / 2,
        line.w + L.pad[1] * 2,
        L.lh + L.pad[0],
        r,
      );
      ctx.fill();
    }
    let x = cx - line.w / 2;
    line.words.forEach((w, k) => {
      let a = 1;
      if (S.anim === 'words') a = clamp((t - w.t0 + 0.02) / 0.1, 0, 1);
      if (a > 0.002) {
        ctx.globalAlpha = op * a;
        const said = S.hi && w.i === now;
        // The word said, on a box of its own colour.
        if (said && S.hiBox) {
          const px = L.size * 0.14;
          ctx.fillStyle = S.hi;
          ctx.beginPath();
          ctx.roundRect(
            x - px,
            y - L.lh * 0.42,
            line.ws[k] + px * 2,
            L.lh * 0.84,
            L.size * 0.16,
          );
          ctx.fill();
        }
        const shadow = S.box === 'none' && !(said && S.hiBox);
        if (shadow) {
          // (In the canvas's pixels: shadows aren't scaled by its transform.)
          const m = ctx.getTransform?.();
          const px = m ? Math.hypot(m.a, m.b) : 1;
          // A glow of its colour all round, or a soft shadow under it.
          ctx.shadowColor = S.glow ? hexA(S.glow, 0.85) : 'rgba(0,0,0,0.5)';
          ctx.shadowBlur = L.size * (S.glow ? 0.45 : 0.22) * px;
          ctx.shadowOffsetY = S.glow ? 0 : L.size * 0.04 * px;
        }
        if (S.outline > 0 && !(said && S.hiBox)) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = S.outline * 2 * (L.size / S.size);
          ctx.strokeStyle = S.outColor || '#000';
          ctx.strokeText(w.text, x, y);
          ctx.shadowColor = 'transparent';
        }
        ctx.fillStyle = said && !S.hiBox ? S.hi : S.color;
        ctx.fillText(w.text, x, y);
        if (shadow) ctx.shadowColor = 'transparent';
      }
      x += line.ws[k] + L.space;
    });
  });
  ctx.restore();
}
/** The box caption `cue` takes on the frame, for picking it on the stage. */
export function cueBox(ctx, cue, S, F) {
  const L = cueLayout(ctx, cue, S, F);
  return {
    cx: F.w / 2,
    cy: L.top + L.h / 2 + 0,
    w: L.w + L.pad[1] * 2,
    h: L.h + L.pad[0] * 2,
    rot: 0,
  };
}
/** The font captions `cap` use, as a FontFace load string. */
export const capFont = (cap) => FONT(styleOf(cap), 48);

/* In plain words, for agents (ops.js). */
const SPOT_NAME = { t: 'top', c: 'middle', b: 'bottom' };
const SPOT_OF = { top: 't', middle: 'c', bottom: 'b' };
export const CAP_FIELDS = {
  font: `${FONTS.join(', ')}`,
  size: 'Size in frame pixels (the frame is 1080 on its short side), 16–200',
  weight: '300–900',
  color: 'A CSS colour',
  highlight: 'The colour of the word being said (karaoke), or null for none',
  highlight_box:
    'true: a box of the highlight colour behind the word being said, instead of colouring it',
  box: "Behind the words: 'none', 'line' (each line) or 'block' (the whole caption)",
  background: 'The box’s colour',
  background_opacity: 'The box’s opacity, 0–1',
  outline:
    'An outline round the letters, in frame pixels (0 for none; without a box, a soft shadow)',
  outline_color: 'The outline’s colour',
  position: "'bottom', 'middle' or 'top'",
  offset: 'Down from there, in frame pixels (negative is up)',
  capitals: 'true for capitals',
  animation: `How each caption comes in: ${CAP_ANIMS.map((a) => a[0]).join(', ')}`,
  max_chars: 'Characters a line, 8–80',
  max_lines: 'Lines a caption, 1–3',
  max_words: 'Words a line, 0 for as many as fit',
};
const colour = (v) => (v ? String(v).slice(0, 40) : undefined);
/** Captions `cap` with the plain-named settings `set` (CAP_FIELDS). */
export function setCapStyle(cap, set) {
  const p = {};
  const num = (v) =>
    typeof v === 'number' && Number.isFinite(v)
      ? v
      : typeof v === 'string' && v.trim() && Number.isFinite(+v)
        ? +v
        : undefined;
  if (set.font !== undefined && FONTS.includes(set.font)) p.font = set.font;
  if (num(set.size) !== undefined) p.size = clamp(num(set.size), 16, 200);
  if (num(set.weight) !== undefined)
    p.weight = clamp(Math.round(num(set.weight) / 100) * 100, 300, 900);
  if (set.color) p.color = colour(set.color);
  if (set.highlight !== undefined)
    p.hi = set.highlight ? colour(set.highlight) : null;
  if (set.highlight_box !== undefined) p.hiBox = !!set.highlight_box;
  if (CAP_BOXES.some((b) => b[0] === set.box)) p.box = set.box;
  if (set.background) p.bg = colour(set.background);
  if (num(set.background_opacity) !== undefined)
    p.bgOp = clamp(num(set.background_opacity), 0, 1);
  if (num(set.outline) !== undefined)
    p.outline = clamp(num(set.outline), 0, 24);
  if (set.outline_color) p.outColor = colour(set.outline_color);
  if (SPOT_OF[set.position] || ['t', 'c', 'b'].includes(set.position))
    p.pos = SPOT_OF[set.position] || set.position;
  if (num(set.offset) !== undefined)
    p.y = clamp(Math.round(num(set.offset)), -1000, 1000);
  if (set.capitals !== undefined) p.upper = !!set.capitals;
  if (CAP_ANIMS.some((a) => a[0] === set.animation)) p.anim = set.animation;
  if (num(set.max_chars) !== undefined)
    p.chars = clamp(Math.round(num(set.max_chars)), 8, 80);
  if (num(set.max_lines) !== undefined)
    p.lines = clamp(Math.round(num(set.max_lines)), 1, 3);
  if (num(set.max_words) !== undefined)
    p.words = clamp(Math.round(num(set.max_words)), 0, 20);
  return withStyle(cap, p);
}
/** Captions `cap`'s look in plain words (CAP_FIELDS). */
export function capStyleWords(cap) {
  const S = styleOf(cap);
  return {
    font: S.font,
    size: S.size,
    weight: S.weight,
    color: S.color,
    highlight: S.hi || null,
    highlight_box: !!S.hiBox,
    box: S.box,
    background: S.bg,
    background_opacity: S.bgOp,
    outline: S.outline,
    outline_color: S.outColor,
    position: SPOT_NAME[S.pos] || 'bottom',
    offset: S.y,
    capitals: !!S.upper,
    animation: S.anim,
    max_chars: S.chars,
    max_lines: S.lines,
    max_words: S.words,
  };
}
/** Captions `cap`'s places in plain words: [{ start, end, position,
    offset }]. */
export const placesWords = (cap) =>
  (cap?.places || []).map((p) => ({
    start: r3(p.at),
    end: r3(p.end),
    position: SPOT_NAME[p.pos],
    offset: p.y,
  }));
/** A place from plain words ({ position?, offset? }): a position left out
    is look `S`'s, an offset left out 0 (or `S`'s, with its position). Null
    for a position that isn't one. */
export function placeOf(w, S) {
  const pos =
    w.position == null
      ? S.pos
      : SPOT_OF[w.position] ||
        (['t', 'c', 'b'].includes(w.position) ? w.position : null);
  if (!pos) return null;
  const n =
    typeof w.offset === 'number'
      ? w.offset
      : typeof w.offset === 'string' && w.offset.trim()
        ? +w.offset
        : NaN;
  return {
    pos,
    y: Number.isFinite(n)
      ? clamp(Math.round(n), -1000, 1000)
      : w.position == null
        ? S.y
        : 0,
  };
}
/** Captions `cues` as plain fields: id, start, end, text. */
export const describeCues = (cues) =>
  cues.map((c) => ({
    id: c.id,
    start: r3(c.at),
    end: r3(c.end),
    text: cueText(c),
  }));
