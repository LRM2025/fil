import { captionsOf, restack, bubbleSplit } from './videoClips.js';
import {
  EDGE_W,
  EDGE_H,
  edgesOf,
  bubbleIn,
  screenIn,
  bubbleSpans,
  agreedLook,
  newSeen,
  lookDue,
  followLook,
} from './clipsBubble.js';
import {
  FILL_OPACITY,
  stackIn,
  seamOf,
  faceStretches,
  faceCrop,
  clipEdit,
} from './video/clipsEdit.js';
import { cuesOf, cueAt, drawCue, styleOf, capFont } from './video/captions.js';
import { frameOf } from './video/edit.js';
import { drawBlurred } from './canvasFilter.js';
import { detectorOf, faceOf } from './video/faces.js';
import { scanOf, momentOf, framingOf } from './videoScans.js';

/* Clips' previews (ClipsNode.jsx): a clip played from its source video the
   way its 9:16 short looks once kept (video/clipsEdit.js), drawn on a
   canvas: its pieces one after another, the next waiting in a second video
   so a cut doesn't stall; each a screen stacked over its speaker's camera
   window, cropped on its speaker, or shown whole over a blurred copy of
   itself; its hook at the top for the first seconds; its words as
   captions, the one being said lit (in another look than Bold social, drawn
   as its kept edit draws them, captions.js). A stacked piece is framed from the
   camera bubble and the screen's window found in the frame playing
   (clipsBubble.js), and Keep from those found all through it (refine); a
   cropped one round the face found through it (faces.js), closer on
   a far one (clipsEdit.js faceCrop). What's found is kept by the video
   (videoScans.js), so Clips, Keep and Reframe look at a moment once. One
   player a source, playing one clip at a time; a still of each clip's
   first moment for its tile. */

const HOOK_S = 3;
// The 9:16 frame a kept clip is made in (frame pixels).
const F = frameOf('9:16');
const HI = '#ffd60a';
const ready = (v) => v.readyState >= 2 && v.videoWidth > 0;
// A tile's still looks this many seconds into its first piece (spread
// through it when it's shorter).
const STILL_LOOKS = [0.3, 0.9, 1.5];
// A cropped piece looks for its face every FACE_STEP seconds through it
// (FACE_LEAST times at least, FACE_MOST at most), and is framed round where
// the looks agree it is, afresh where it moves (faceStretches).
const FACE_STEP = 2,
  FACE_LEAST = 5,
  FACE_MOST = 300;
/** The moments from `s` to `e` seconds a cropped piece looks for its face:
    every FACE_STEP seconds of the video's own clock, twice as far apart
    until there are FACE_MOST at most, half as far until there are
    FACE_LEAST at least (so pieces of one video share them). */
export function faceTimes(s, e) {
  const count = (k) => Math.ceil(e / k - 1e-6) - Math.floor(s / k) - 1;
  let k = FACE_STEP;
  while (count(k) > FACE_MOST) k *= 2;
  while (count(k) < FACE_LEAST && k > 1 / 16) k /= 2;
  const out = [];
  for (let i = Math.floor(s / k) + 1; i * k < e - 1e-6; i++)
    out.push(Math.round(i * k * 1000) / 1000);
  return out.length ? out : [Math.round(((s + e) / 2) * 1000) / 1000];
}
// Frames are looked at this big for a face (the detector reads 128 px),
// and a face found this sure at least is taken (a webcam's: 0.9 and up;
// leaves, lanterns and stitching it took for faces: 0.71 at most).
const FACE_PX = 256,
  FACE_SURE = 0.75;
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

// Frames read back small, to find bubbles and windows in.
let looker = null;
// A few hundred of a frame's bytes, to tell it from the one before.
const picOf = (data) => {
  let h = 0;
  for (let k = 0; k < data.length; k += 397) h = (h * 31 + data[k]) | 0;
  return h;
};
/** What stacked piece `p` shows in video `v`'s frame now: its camera
    bubble (bubbleIn's `win` and `edge`, null when none's found) and its
    screen clear of the desktop round it (screenIn's, from the screen beside
    that bubble; null when it's as drawn); null when neither's found,
    undefined when the frame can't be read, or when it's the picture a
    playing preview's `seen` looked at last (a 30 fps video on a 60 Hz
    screen, or any on a 120 Hz one, shows a frame for more than one of the
    screen's, and a second look at it would agree with the first for
    nothing). */
function lookOf(v, p, seen = null) {
  if (p.fit !== 'stack' || !ready(v)) return undefined;
  try {
    looker ||= document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true });
    looker.canvas.width = EDGE_W;
    looker.canvas.height = EDGE_H;
    looker.drawImage(v, 0, 0, EDGE_W, EDGE_H);
    const { data } = looker.getImageData(0, 0, EDGE_W, EDGE_H);
    if (seen) {
      const pic = picOf(data);
      if (pic === seen.pic) return undefined;
      seen.pic = pic;
    }
    const E = edgesOf(data, EDGE_W, EDGE_H, v.videoWidth / v.videoHeight);
    const bubble = bubbleIn(E, p);
    const screen = screenIn(E, (bubble ? restack(p, bubble) : p).screen);
    return bubble || screen
      ? { win: bubble?.win || null, edge: bubble?.edge || null, screen }
      : null;
  } catch {
    return undefined;
  }
}

let facer = null;
/** The face in video `v`'s frame now, [cx, cy, h] (its middle and height
    as shares of the picture, faces.js faceOf's, of those found at
    least FACE_SURE), looked for in a square as tall as the picture round
    where it was last seen (`near`, [cx, cy]; else where cropped piece `p`
    has it), then in one half as big (a far face is too small for the
    detector in the first), then at the picture's two sides (a face that's
    moved); null when none's found, undefined when the frame can't be read
    or the detector can't load. */
async function faceLook(v, p, near = null) {
  if (!ready(v)) return undefined;
  try {
    const d = await detectorOf();
    const vw = v.videoWidth,
      vh = v.videoHeight;
    const [hx, hy] =
      near ||
      (p.head
        ? [(p.head[0] + p.head[2]) / 2, (p.head[1] + p.head[3]) / 2]
        : [p.x ?? 0.5, 0.4]);
    facer ||= document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true });
    facer.canvas.width = facer.canvas.height = FACE_PX;
    const full = Math.min(vw, vh);
    const squares = [
      [full, hx, hy],
      [full / 2, hx, hy],
      [full, 0, 0.5],
      [full, 1, 0.5],
    ];
    for (const [side, x, y] of squares) {
      const sx = clamp(x * vw - side / 2, 0, vw - side),
        sy = clamp(y * vh - side / 2, 0, vh - side);
      facer.drawImage(v, sx, sy, side, side, 0, 0, FACE_PX, FACE_PX);
      const sure = d
        .detect(facer.canvas)
        .detections.filter((q) => (q.categories?.[0]?.score ?? 0) >= FACE_SURE);
      const f = faceOf(sure, FACE_PX, FACE_PX);
      if (f)
        return [
          r3((sx + f[0] * side) / vw),
          r3((sy + f[1] * side) / vh),
          r3((f[2] * side) / vh),
        ];
    }
    return null;
  } catch {
    return undefined;
  }
}

/** Piece `p` (layoutOf's) of video `v` drawn over `ctx`'s W × H. */
export function drawPiece(ctx, v, p, W, H) {
  const vw = v.videoWidth,
    vh = v.videoHeight;
  if (!vw || !vh) return;
  const cover = Math.max(W / vw, H / vh);
  const bw = vw * cover,
    bh = vh * cover;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (p.fit === 'stack') {
    // The screen across the top, the face filling the frame under it.
    const k = stackIn(p, vw, vh);
    const top = Math.round((k.top / F.h) * H);
    const put = ([x0, y0, x1, y1], y, h) =>
      ctx.drawImage(
        v,
        x0 * vw,
        y0 * vh,
        (x1 - x0) * vw,
        (y1 - y0) * vh,
        0,
        y,
        W,
        h,
      );
    put(k.face, top, H - top);
    put(k.screen, 0, top);
    return;
  }
  if (p.fit === 'crop' && p.box) {
    const [x0, y0, x1, y1] = p.box;
    ctx.drawImage(
      v,
      x0 * vw,
      y0 * vh,
      (x1 - x0) * vw,
      (y1 - y0) * vh,
      0,
      0,
      W,
      H,
    );
    return;
  }
  if (p.fit === 'crop') {
    const most = Math.max(0, (bw - W) / 2);
    const dx = Math.max(-most, Math.min(most, (0.5 - (p.x ?? 0.5)) * bw));
    ctx.drawImage(v, (W - bw) / 2 + dx, (H - bh) / 2, bw, bh);
    return;
  }
  // Whole, over a blurred copy of itself.
  const k = 1.12;
  drawBlurred(
    ctx,
    v,
    (W - bw * k) / 2,
    (H - bh * k) / 2,
    bw * k,
    bh * k,
    Math.round(W * 0.045),
  );
  // Dimmed, as the kept edit's copy is (its opacity over black).
  ctx.fillStyle = `rgba(0, 0, 0, ${1 - FILL_OPACITY})`;
  ctx.fillRect(0, 0, W, H);
  const fit = Math.min(W / vw, H / vh);
  ctx.drawImage(v, (W - vw * fit) / 2, (H - vh * fit) / 2, vw * fit, vh * fit);
}

/** Lines of `words` (measured with `ctx`'s font) no wider than `max`. */
function wrap(ctx, words, max) {
  const lines = [[]];
  for (const w of words) {
    const line = lines.at(-1);
    const next = [...line, w].map((x) => x.text).join(' ');
    if (line.length && ctx.measureText(next).width > max) lines.push([w]);
    else line.push(w);
  }
  return lines;
}

/** The hook at the top and the caption being said at `t` (seconds into
    the clip), over `ctx`'s W × H, `capY` of the way down (where a stacked
    clip's screen meets the face, as its kept edit has them). `caps` is
    captionsOf(clip.words). */
export function drawWords(ctx, clip, caps, t, W, H, capY = 0.7) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const hook = String(clip.hookText || '').trim();
  if (hook && t < Math.min(HOOK_S, clip.secs || HOOK_S)) {
    const size = Math.round(W * 0.062);
    ctx.font = `800 ${size}px "Inter Tight", Inter, system-ui, sans-serif`;
    const lines = wrap(
      ctx,
      hook.split(/\s+/).map((text) => ({ text })),
      W * 0.78,
    ).slice(0, 3);
    const lh = size * 1.18,
      pad = size * 0.5;
    const widths = lines.map(
      (l) => ctx.measureText(l.map((x) => x.text).join(' ')).width,
    );
    const bw = Math.max(...widths) + pad * 2,
      bh = lines.length * lh + pad * 1.2;
    const x0 = (W - bw) / 2,
      y0 = H * 0.11;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x0, y0, bw, bh, size * 0.3);
    ctx.fill();
    ctx.fillStyle = '#111111';
    lines.forEach((l, i) =>
      ctx.fillText(
        l.map((x) => x.text).join(' '),
        (W - widths[i]) / 2,
        y0 + pad * 0.6 + lh * (i + 0.5),
      ),
    );
  }
  const cap = caps.find((c) => t >= c.t0 - 0.05 && t <= c.t1 + 0.25);
  if (cap) {
    const size = Math.round(W * 0.085);
    ctx.font = `800 ${size}px "Inter Tight", Inter, system-ui, sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.17;
    ctx.strokeStyle = '#000000';
    const words = cap.words.map((w) => ({
      text: String(w[0])
        .toUpperCase()
        .replace(/[.,;:]+$/, ''),
      on: t >= w[1] - 0.02 && t < w[2] + 0.08,
      em: w[3] === 1,
    }));
    const lines = wrap(ctx, words, W * 0.86);
    const lh = size * 1.12;
    lines.forEach((line, i) => {
      const gap = ctx.measureText(' ').width;
      const widths = line.map((w) => ctx.measureText(w.text).width);
      let x =
        (W - (widths.reduce((a, b) => a + b, 0) + gap * (line.length - 1))) / 2;
      const y = H * capY + (i - (lines.length - 1) / 2) * lh;
      line.forEach((w, k) => {
        ctx.strokeText(w.text, x, y);
        ctx.fillStyle = w.on || w.em ? HI : '#ffffff';
        ctx.fillText(w.text, x, y);
        x += widths[k] + gap;
      });
    });
  }
  ctx.restore();
}

// A clip's captions in a look of the Clips node's other than Bold social,
// as its kept edit has them (clipsEdit.js, captions.js): by clip, look and
// the source's size (a stacked clip's sit where its screen meets the face).
const looked = new Map();
// (A stand-in for the source's file id, which its words are kept by.)
const LOOK_FILE = '00000000-0000-4000-8000-00000000c11b';
function lookCues(clip, look, w, h) {
  const key = `${clip.id}|${look}|${w}x${h}`;
  if (!looked.has(key)) {
    const { edit, track } = clipEdit(clip, {
      asset: LOOK_FILE,
      len: 1e6,
      w,
      h,
      look,
    });
    const S = styleOf(edit.cap);
    looked.set(key, { S, cues: track ? cuesOf(edit, track, S) : [] });
  }
  return looked.get(key);
}
/** Clip `clip`'s caption `t` seconds into it in look `look` (its source
    `w` × `h`) over `ctx`'s W × H; `first`: its first caption, half way
    through, whatever `t` is (a tile's still). */
export function drawLook(ctx, clip, look, t, W, H, w, h, first = false) {
  const { S, cues } = lookCues(clip, look, w, h);
  const cue = first ? cues[0] : cueAt(cues, t);
  if (!cue) return;
  ctx.save();
  ctx.scale(W / F.w, H / F.h);
  drawCue(ctx, cue, S, F, first ? (cue.at + cue.end) / 2 : t);
  ctx.restore();
}
// A look's font, there before it's drawn (a moment at most).
const fontOf = (look) =>
  look && look !== 'bold' && document.fonts?.load
    ? Promise.race([
        document.fonts.load(capFont({ preset: look })).catch(() => {}),
        new Promise((ok) => setTimeout(ok, 1500)),
      ])
    : Promise.resolve();

/** The piece of `clip` playing at `t` seconds into it. */
export const pieceAt = (clip, t) =>
  clip.pieces.findLast((p) => t >= p.at - 1e-3) || clip.pieces[0];

const players = new Map();
/** Source `url`'s player (made once; `key`, its file's id, keeps what's
    found in its frames by the video, videoScans.js): `play(clip, canvas, { onTime, onEnd })`
    plays clip `clip` on `canvas` with its sound (stopping any other),
    `stop({ quiet })`, `still(clip, canvas)` draws its first moment,
    `refine(clip, { ratio })` frames it from what's found in its frames (for
    Keep and Reframe), and `size()` the source's width and height once known
    (`measure()` reads them from the file). */
export function playerFor(url, key) {
  if (players.has(url)) return players.get(url);
  const kept = scanOf(key);
  const make = () => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.playsInline = true;
    // Read back too, to find camera bubbles in (as the video editor does).
    v.crossOrigin = 'anonymous';
    v.src = url;
    return v;
  };
  let pair = null,
    still = null,
    scan = null;
  // Clips framed from the bubbles found all through them, by clip.
  const refined = new Map();
  let scans = Promise.resolve();
  let run = null;
  const seek = (v, t) =>
    new Promise((done) => {
      if (Math.abs(v.currentTime - t) < 0.01 && ready(v)) return done();
      const go = () => (v.removeEventListener('seeked', go), done());
      v.addEventListener('seeked', go);
      v.currentTime = t;
      setTimeout(go, 6000);
    });
  // Stills, one at a time, from a video of their own.
  let stills = Promise.resolve();
  // Cropped pieces' face looks through them (with the picture's size; null
  // where the frames can't be read), by piece: looked for one piece at a
  // time, from a video of their own (`onLook` hears how far, 0–1), and
  // once found (`found`) framed for the preview to draw.
  const faces = new Map(),
    found = new Map(),
    framed = new Map();
  let facing = Promise.resolve(),
    fv = null;
  const keyOf = (p) => `${p.s}:${p.e}`;
  const faceFrame = (p, onLook) => {
    const key = keyOf(p);
    if (!faces.has(key)) {
      const job = facing
        .then(async () => {
          await kept.ready;
          const looks = [];
          const times = faceTimes(p.s, p.e);
          for (const [k, t] of times.entries()) {
            // A moment looked at before (by any piece) isn't again.
            let f = kept.faces.get(momentOf(t));
            if (f === undefined) {
              fv ||= make();
              fv.muted = true;
              await seek(fv, t);
              // Looked for where it was last seen first.
              f = await faceLook(fv, p, looks.at(-1)?.slice(1, 3));
              // Frames that can't be read: framed as read.
              if (f === undefined) return null;
              kept.faces.set(momentOf(t), f);
              kept.size ||= { w: fv.videoWidth, h: fv.videoHeight };
              kept.keep();
            }
            if (f) looks.push([t, ...f]);
            onLook?.((k + 1) / times.length);
          }
          const size = kept.size || (await api.measure());
          return size ? { looks, ...size } : null;
        })
        .catch(() => null)
        .then((got) => (found.set(key, got), got));
      faces.set(key, job);
      facing = job;
    }
    return faces.get(key);
  };
  // Cropped piece `p`'s framings in a `ratio` frame, [{ s, e, box }] in
  // source seconds (faceStretches round faceCrop): [] where no face is
  // steady, undefined until it's looked for.
  const boxesOf = (p, ratio = '9:16') => {
    const got = found.get(keyOf(p));
    if (got === undefined) return undefined;
    if (!got) return [];
    const k = `${keyOf(p)}:${ratio}`;
    if (!framed.has(k))
      framed.set(
        k,
        faceStretches(got.looks, got.w, got.h, { s: p.s, e: p.e, ratio }).map(
          (x) => ({
            s: x.s,
            e: x.e,
            box: faceCrop(x.face, got.w, got.h, ratio),
          }),
        ),
      );
    return framed.get(k);
  };
  // Its box at source time `t` (the first framing's without one): null
  // where no face is steady, undefined until it's looked for.
  const boxOf = (p, ratio = '9:16', t) => {
    const b = boxesOf(p, ratio);
    if (!b) return b;
    if (!b.length) return null;
    return (t == null ? b[0] : b.find((x) => t < x.e) || b.at(-1)).box;
  };
  // Clip `clip`'s cropped pieces framed round their faces in a `ratio`
  // frame, as far as found: `box` its first framing, `boxes` all of them
  // where the face moves.
  const withBoxes = (clip, ratio) => ({
    ...clip,
    pieces: clip.pieces.map((p) => {
      const b = p.fit === 'crop' ? boxesOf(p, ratio) : null;
      return b?.length
        ? { ...p, box: b[0].box, ...(b.length > 1 ? { boxes: b } : {}) }
        : p;
    }),
  });
  const api = {
    size: () => {
      const v = pair?.[0] || still || fv || scan;
      return v?.videoWidth ? { w: v.videoWidth, h: v.videoHeight } : kept.size;
    },
    /** The source's width and height, read from its file when nothing's
        played it yet (null when it can't be). */
    measure: () =>
      new Promise((done) => {
        scan ||= make();
        scan.muted = true;
        const got = () =>
          done(
            scan.videoWidth
              ? (kept.size ||= { w: scan.videoWidth, h: scan.videoHeight })
              : null,
          );
        if (scan.videoWidth) return got();
        scan.addEventListener('loadedmetadata', got, { once: true });
        scan.addEventListener('error', got, { once: true });
        setTimeout(got, 8000);
      }),
    still(clip, canvas) {
      stills = stills.then(async () => {
        still ||= make();
        still.muted = true;
        const p = clip.pieces[0];
        // A stacked piece looks a few times in its first seconds and is
        // framed from a bubble two looks agree on, as it plays (one look
        // can take a straight line across the face, a desk behind it, for
        // the bubble's edge); else as the reading framed it.
        const span = p.e - p.s;
        const into =
          p.fit !== 'stack'
            ? [Math.min(0.6, span / 2)]
            : span > STILL_LOOKS.at(-1) + 0.1
              ? STILL_LOOKS
              : [0.25, 0.5, 0.75].map((k) => k * span);
        const at = into.map((d) => p.s + d);
        const looks = [];
        for (const t of at) {
          await seek(still, t);
          if (!canvas.isConnected) return;
          looks.push({ t, got: lookOf(still, p) });
        }
        const look = p.fit === 'stack' ? agreedLook(looks) : null;
        await seek(still, look?.t ?? at[0]);
        if (!ready(still) || !canvas.isConnected) return;
        const ctx = canvas.getContext('2d');
        // Its first caption in its look, as kept.
        const capLook = clip.look && clip.look !== 'bold' ? clip.look : null;
        if (capLook) await fontOf(capLook);
        if (!canvas.isConnected) return;
        const draw = (q) => {
          drawPiece(ctx, still, q, canvas.width, canvas.height);
          drawWords(ctx, clip, [], 0, canvas.width, canvas.height);
          if (capLook)
            drawLook(
              ctx,
              clip,
              capLook,
              0,
              canvas.width,
              canvas.height,
              still.videoWidth,
              still.videoHeight,
              true,
            );
        };
        // A cropped one round its face, as it plays: as read until it's
        // found.
        const box = p.fit === 'crop' ? boxOf(p) : undefined;
        draw(look ? restack(p, look.got) : box ? { ...p, box } : p);
        if (p.fit === 'crop' && box === undefined) {
          await faceFrame(p);
          if (boxOf(p) && canvas.isConnected && ready(still))
            draw({ ...p, box: boxOf(p) });
        }
      });
      return stills;
    },
    /** Clip `clip` with its stacked pieces cut and framed by the camera
        bubble and window found all through them (videoClips.js
        bubbleSplit), from a video of its own, one clip at a time, and its
        cropped ones round their faces (faceFrame) for a `ratio` frame (9:16
        unless said); as it is when frames can't be read. `onProgress`
        hears how far through its stacked and cropped pieces it's looked
        (0–1). */
    refine(clip, { ratio = '9:16', onProgress } = {}) {
      if (!clip.pieces.some((p) => p.fit === 'stack' || p.fit === 'crop'))
        return Promise.resolve(clip);
      const key = `${clip.id}:${clip.pieces.length}:${clip.pieces[0]?.s}`;
      if (!refined.has(key)) {
        // How far through, by the pieces' lengths.
        const lens = clip.pieces.map((p) =>
          p.fit === 'stack' || p.fit === 'crop' ? p.e - p.s : 0,
        );
        const total = lens.reduce((a, b) => a + b, 0) || 1;
        const shares = lens.map(() => 0);
        const tell = (i, k) => {
          shares[i] = Math.max(shares[i], Math.min(1, k));
          onProgress?.(
            Math.min(1, shares.reduce((n, x, j) => n + x * lens[j], 0) / total),
          );
        };
        const cropped = Promise.all(
          clip.pieces.map(
            (p, i) =>
              p.fit === 'crop' &&
              faceFrame(p, (k) => tell(i, k)).then(() => tell(i, 1)),
          ),
        );
        if (!clip.pieces.some((p) => p.fit === 'stack')) {
          refined.set(
            key,
            cropped.then(() => clip),
          );
          return refined.get(key).then((c) => withBoxes(c, ratio));
        }
        const job = scans
          .then(async () => {
            await kept.ready;
            const spans = [];
            let before = null;
            const shapes = [];
            for (const [k, p] of clip.pieces.entries()) {
              if (p.fit !== 'stack') continue;
              spans[k] = await bubbleSpans(
                p,
                async (t) => {
                  tell(k, Math.max(0, t - p.s) / (p.e - p.s));
                  // A moment looked at before, framed the same way, isn't
                  // again.
                  const at = `${momentOf(t)}|${framingOf(p)}`;
                  if (kept.looks.has(at)) return kept.looks.get(at);
                  scan ||= make();
                  scan.muted = true;
                  await seek(scan, t);
                  const got = lookOf(scan, p);
                  // A video whose frames can't be read: framed as read.
                  if (got === undefined) throw new Error('Unreadable frames');
                  kept.looks.set(at, got);
                  kept.keep();
                  return got;
                },
                { before, shapes },
              );
              before = spans[k].at(-1);
              tell(k, 1);
            }
            return bubbleSplit(clip, spans);
          })
          .catch(() => clip)
          .then(async (c) => (await cropped, c));
        refined.set(key, job);
        scans = job;
      }
      return refined.get(key).then((c) => withBoxes(c, ratio));
    },
    // (`quiet`: without telling the one playing, as when it's let go.)
    stop({ quiet = false } = {}) {
      if (!run) return;
      const was = run;
      run = null;
      was.gone = true;
      cancelAnimationFrame(was.raf);
      pair?.forEach((v) => v.pause());
      if (!quiet) was.onEnd?.();
    },
    async play(clip, canvas, { onTime, onEnd, from = 0 } = {}) {
      api.stop();
      pair ||= [make(), make()];
      const me = (run = { gone: false, onEnd, raf: 0, frames: 0 });
      const caps = captionsOf(clip.words || []);
      // Another look than Bold social: drawn as kept.
      const capLook = clip.look && clip.look !== 'bold' ? clip.look : null;
      if (capLook) await fontOf(capLook);
      if (me.gone) return;
      let capY;
      const ctx = canvas.getContext('2d');
      const W = canvas.width,
        H = canvas.height;
      let i = Math.max(0, clip.pieces.indexOf(pieceAt(clip, from)));
      let [a, b] = pair;
      a.muted = b.muted = false;
      // The bubble and window found in the frames playing (followLook).
      const seen = newSeen();
      const startOf = (k) =>
        clip.pieces[k].s +
        (k === i ? Math.max(0, from - clip.pieces[k].at) : 0);
      // A cropped first piece starts round its face (its tile's still
      // found it, as a rule), waiting a moment for it at most.
      const first = clip.pieces[i];
      if (first.fit === 'crop' && !found.has(keyOf(first)))
        await Promise.race([
          faceFrame(first),
          new Promise((ok) => setTimeout(ok, 1500)),
        ]);
      if (me.gone) return;
      await seek(a, startOf(i));
      if (me.gone) return;
      const preload = (k) => clip.pieces[k] && seek(b, clip.pieces[k].s);
      preload(i + 1);
      a.play().catch(() => {});
      // Ready for Keep by the time it's watched.
      api.refine(clip);
      const frame = () => {
        if (me.gone) return;
        const p = clip.pieces[i];
        if (a.currentTime >= p.e - 0.02 || a.ended) {
          if (!clip.pieces[i + 1]) {
            a.pause();
            run = null;
            onTime?.(clip.secs);
            return onEnd?.();
          }
          i++;
          a.pause();
          [a, b] = [b, a];
          if (Math.abs(a.currentTime - clip.pieces[i].s) > 0.15)
            a.currentTime = clip.pieces[i].s;
          a.play().catch(() => {});
          preload(i + 1);
        }
        const q = clip.pieces[i];
        const t = q.at + Math.max(0, a.currentTime - q.s);
        if (ready(a)) {
          if (capY === undefined) {
            const seam = seamOf(clip, a.videoWidth, a.videoHeight);
            capY = seam == null ? 0.7 : seam / F.h;
          }
          const got =
            q.fit === 'stack' && lookDue(seen, me.frames++)
              ? lookOf(a, q, seen)
              : undefined;
          if (got !== undefined) followLook(seen, got);
          const box = q.fit === 'crop' ? boxOf(q, '9:16', a.currentTime) : null;
          drawPiece(
            ctx,
            a,
            q.fit === 'stack' && seen.bubble
              ? restack(q, seen.bubble)
              : box
                ? { ...q, box }
                : q,
            W,
            H,
          );
          drawWords(ctx, clip, capLook ? [] : caps, t, W, H, capY);
          if (capLook)
            drawLook(ctx, clip, capLook, t, W, H, a.videoWidth, a.videoHeight);
        }
        onTime?.(t);
        me.raf = requestAnimationFrame(frame);
      };
      me.raf = requestAnimationFrame(frame);
    },
  };
  players.set(url, api);
  return api;
}
