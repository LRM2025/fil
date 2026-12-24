/* A video edit's cover on the canvas: its first frame, as Reels, TikTok
   and Shorts show a video before it plays, drawn by frame.js from the
   files showing then. Each look of that frame is drawn once and kept,
   two at a time, so a board of edits doesn't load every video at once. */
import { corsFor } from '../pageSound.js';

// A clip showing at 0 s (one that starts a frame in still shows then).
const atStart = (c) =>
  c.kind !== 'audio' && c.at <= 1e-3 && c.at + c.dur > 1e-3;

/** The clips showing at 0 s that come from a file. */
export const startClips = (edit) =>
  edit.clips.filter((c) => c.asset && atStart(c));

/** What the first frame depends on: the shape, the ground, every clip
    showing at 0 s (words and shapes too) and their lanes, in order. */
export function coverKey(edit) {
  const shown = edit.clips.filter(atStart);
  const lanes = (edit.tracks || [])
    .filter((t) => shown.some((c) => c.track === t.id))
    .map((t) => [t.id, !!t.hide]);
  return JSON.stringify([edit.ratio, edit.bg, lanes, shown]);
}

// Drawn covers, newest last; and the ones being drawn.
const done = new Map();
const busy = new Map();
const KEEP = 24;
let running = 0;
const waiting = [];
const turn = () =>
  new Promise((go) => (running < 2 ? (running++, go()) : waiting.push(go)));
const next = () => {
  const go = waiting.shift();
  if (go) go();
  else running--;
};

const once = (el, ok, ms = 12000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timed out')), ms);
    el.addEventListener(ok, () => (clearTimeout(t), resolve()), { once: true });
    el.addEventListener(
      'error',
      () => (clearTimeout(t), reject(new Error('unreadable'))),
      { once: true },
    );
  });

/** What clip `c` (from file `a`) shows at 0 s: a picture, an HTML scene's
    page picture, or a video's frame where the clip starts in it. */
async function mediaOf(c, a) {
  const still =
    a.kind === 'code' ? a.thumb : c.kind === 'image' ? a.url || a.thumb : null;
  if (still || c.kind === 'image') {
    if (!still) return null;
    const im = new Image();
    const cors = corsFor(still);
    if (cors) im.crossOrigin = cors;
    im.src = still;
    await im.decode();
    return { img: im, w: im.naturalWidth, h: im.naturalHeight };
  }
  if (!a.url) return null;
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  const cors = corsFor(a.url);
  if (cors) v.crossOrigin = cors;
  v.src = a.url;
  await once(v, 'loadedmetadata');
  // Just past where it starts (a file's very first frame can be blank).
  v.currentTime = Math.max(0.05, Math.min(c.in || 0, (v.duration || 1) - 0.05));
  await once(v, 'seeked');
  return {
    img: v,
    w: v.videoWidth,
    h: v.videoHeight,
    free: () => (v.removeAttribute('src'), v.load()),
  };
}

/** Edit `edit`'s first frame, `width` pixels wide, on a canvas of its own
    (kept, so call again for free), its files from `assets` (asset id →
    asset). Null when none of them could be read. */
export function coverOf(edit, assets, width = 360) {
  const key = coverKey(edit) + width;
  if (done.has(key)) {
    const cv = done.get(key);
    done.delete(key);
    done.set(key, cv);
    return Promise.resolve(cv);
  }
  if (busy.has(key)) return busy.get(key);
  const p = (async () => {
    await turn();
    const media = new Map();
    try {
      const [{ drawFrame, passesFor }, { frameOf }, { passesReady }] =
        await Promise.all([
          import('./frame.js'),
          import('./edit.js'),
          import('../fxRender.js'),
        ]);
      const shown = startClips(edit);
      await Promise.all(
        shown.map(async (c) => {
          const a = assets.get(c.asset);
          const m = a && (await mediaOf(c, a).catch(() => null));
          if (m) media.set(c.id, m);
        }),
      );
      if (shown.length && !media.size) return null;
      // Its looks', mattes' and lifted cameras' graphics card passes made
      // ahead first, so drawing it never holds the page up making them.
      await passesReady(passesFor(edit));
      const F = frameOf(edit.ratio);
      const cv = document.createElement('canvas');
      cv.width = width;
      cv.height = Math.round((width * F.h) / F.w);
      drawFrame(cv.getContext('2d'), edit, 0, {
        W: cv.width,
        H: cv.height,
        media: (c) => media.get(c.id) || null,
      });
      done.set(key, cv);
      if (done.size > KEEP) done.delete(done.keys().next().value);
      return cv;
    } finally {
      for (const m of media.values()) m.free?.();
      busy.delete(key);
      next();
    }
  })();
  busy.set(key, p);
  return p;
}
