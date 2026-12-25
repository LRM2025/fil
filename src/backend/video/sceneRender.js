import shot from 'modern-screenshot/dist/index.js?raw';
import { sceneRuntime, withSceneRuntime } from './sceneRuntime.js';
import { askedKinds } from './sceneKinds.js';
import { sceneAlpha, sceneDuration } from './scene.js';

/* HTML scenes drawn as video (media.js): the scene loads in a frame of its
   own (scripts on, an opaque origin, so it can't reach the studio), in the
   window but unseen, with its clock held (sceneRuntime.js); each frame is
   asked for in turn, drawn there and sent back as a bitmap, and the
   frames are made into a silent MP4 with Mediabunny, which the editor
   plays, trims and exports like any video. A see-through scene
   (scene.js sceneAlpha) is a WebM instead, VP9 with its alpha, so the
   lanes under it show through it in the player and the export, where
   this browser makes and plays one (seeThroughVideos); elsewhere it's
   drawn on black, as before. */

// How sharp a scene's video is, for a 1080p frame (flat colour and type
// need little).
const BITS_1080 = 6_000_000;
// How long a scene may take to load (fonts, pictures), and a frame to draw.
const START_MS = 30_000,
  FRAME_MS = 20_000;

let script = null;
const runtime = () => (script ||= sceneRuntime(shot));

let clearPlays = null;
/** Whether this browser makes see-through videos and plays them so
    (Mediabunny `mb`): a small one, clear but for a square, played in a
    <video>, sent to a frame and drawn, its corner and its middle looked
    at. Safari makes one but plays it on black. Found once a tab. */
export function seeThroughVideos(mb) {
  return (clearPlays ||= (async () => {
    const W = 64,
      H = 64,
      bitrate = 200_000;
    if (
      typeof document === 'undefined' ||
      !(await mb.canEncodeVideo('vp9', {
        width: W,
        height: H,
        bitrate,
        alpha: 'keep',
      }))
    )
      return false;
    const canvas = new OffscreenCanvas(W, H);
    const g = canvas.getContext('2d');
    const output = new mb.Output({
      format: new mb.WebMOutputFormat(),
      target: new mb.BufferTarget(),
    });
    const source = new mb.CanvasSource(canvas, {
      codec: 'vp9',
      quality: new mb.Quality({ bitrate }),
      keyFrameInterval: 1,
      alpha: 'keep',
    });
    output.addVideoTrack(source, { frameRate: 30 });
    await output.start();
    g.fillStyle = '#fff';
    g.fillRect(16, 16, 32, 32);
    for (let i = 0; i < 4; i++) await source.add(i / 30, 1 / 30);
    source.close();
    await output.finalize();
    const v = document.createElement('video');
    v.muted = true;
    v.src = URL.createObjectURL(
      new Blob([output.target.buffer], { type: 'video/webm' }),
    );
    try {
      const on = (ev) =>
        new Promise((ok, no) => {
          v.addEventListener(ev, ok, { once: true });
          v.onerror = no;
          setTimeout(no, 8000);
        });
      await on('loadeddata');
      // (Loaded, it may have no frame to draw yet: one it was sent to has.)
      v.currentTime = 1 / 20;
      await on('seeked');
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const look = c.getContext('2d', { willReadFrequently: true });
      look.drawImage(v, 0, 0, W, H);
      return (
        look.getImageData(2, 2, 1, 1).data[3] < 16 &&
        look.getImageData(32, 32, 1, 1).data[3] > 200
      );
    } finally {
      URL.revokeObjectURL(v.src);
      v.removeAttribute('src');
      v.load();
    }
  })().catch(() => false));
}

let seq = 0;
// A browser's own styles for each kind of element (and its ::before and
// ::after), as a page with no styles of its own shows them: modern-
// screenshot leaves those out of each frame it draws, but works them out
// in a frame of its own, which a scene's sandbox can't make, so it had
// written all of every element's. Worked out here once a tab, as it would
// (its getDefaultStyle), and given to each scene's frame (sceneRuntime.js
// 'defaults'): the same picture, drawn in about half the time.
const NOT_DEFAULT = ['width', 'height', '-webkit-text-fill-color'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const defaults = new Map();
let blank = null;
async function defaultsFor(keys) {
  blank ||= new Promise((ok) => {
    const f = document.createElement('iframe');
    // It's Fil's own page, to be read from here, and no script or handler
    // runs in it.
    f.setAttribute('sandbox', 'allow-same-origin');
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    Object.assign(f.style, {
      position: 'fixed',
      width: '0',
      height: '0',
      border: '0',
      visibility: 'hidden',
    });
    f.onload = () => ok(f);
    f.srcdoc = '<!DOCTYPE html><meta charset="UTF-8"><title></title><body>';
    document.body.appendChild(f);
  });
  const f = await blank;
  const doc = f.contentDocument;
  const out = {};
  for (const [key, k] of askedKinds(keys)) {
    if (!defaults.has(key)) {
      let root, el;
      if (k.svg) {
        root = doc.createElementNS(SVG_NS, 'svg');
        el = doc.createElementNS(SVG_NS, k.tag);
        for (const [name, value] of k.attrs)
          el.setAttributeNS(null, name, value);
        root.appendChild(el);
      } else root = el = doc.createElement(k.tag);
      el.textContent = ' ';
      doc.body.appendChild(root);
      const cs = f.contentWindow.getComputedStyle(el, k.pseudo);
      const list = [];
      for (let i = 0; i < cs.length; i++) {
        const prop = cs.item(i);
        if (!NOT_DEFAULT.includes(prop))
          list.push([prop, cs.getPropertyValue(prop)]);
      }
      doc.body.removeChild(root);
      defaults.set(key, list);
    }
    out[key] = defaults.get(key);
  }
  return out;
}

/** Scene `frame` (sceneFrame's) started (`msg`, the 'start' op's), and
    given the default styles of what's in it (defaultsFor): what start
    answered. */
export async function begin(frame, msg) {
  await frame.ready;
  const started = await frame.ask({ op: 'start', ...msg }, START_MS);
  const { keys } = await frame.ask({ op: 'keys' });
  await frame.ask({ op: 'defaults', defaults: await defaultsFor(keys) });
  return started;
}

/** A frame holding scene `html` at `w` × `h`, to ask for its frames:
    { ready, ask(msg), close() }. `pre`: a script to run before the
    runtime (motionExport.js keeps a 3D page's frames readable). */
export function sceneFrame(html, w, h, pre = '') {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: w + 'px',
    height: h + 'px',
    border: '0',
    opacity: '0',
    pointerEvents: 'none',
    zIndex: '-1',
  });
  const waiting = new Map();
  let fail = null;
  const heard = (e) => {
    if (e.source !== frame.contentWindow || e.data?.fil !== 'scene') return;
    const d = e.data;
    if (d.op === 'loaded') return loaded();
    const p = waiting.get(d.id);
    if (!p) return;
    waiting.delete(d.id);
    clearTimeout(p.timer);
    if (d.op === 'error')
      p.no(new Error(d.error || 'The scene couldn’t be drawn.'));
    else p.ok(d);
  };
  let loaded;
  const ready = new Promise((ok, no) => {
    loaded = ok;
    fail = no;
  });
  const timer = setTimeout(
    () => fail(new Error('The scene took too long to load.')),
    START_MS,
  );
  ready.then(
    () => clearTimeout(timer),
    () => {},
  );
  addEventListener('message', heard);
  // In place and laid out first, so the scene's scripts measure the frame
  // it's drawn at, not an empty one.
  document.body.appendChild(frame);
  void frame.offsetWidth;
  frame.srcdoc = withSceneRuntime(html, pre + runtime());
  return {
    ready,
    ask(msg, ms = FRAME_MS) {
      const id = ++seq;
      return new Promise((ok, no) => {
        const timer = setTimeout(() => {
          waiting.delete(id);
          no(new Error('The scene took too long to draw.'));
        }, ms);
        waiting.set(id, { ok, no, timer });
        frame.contentWindow?.postMessage({ fil: 'scene', ...msg, id }, '*');
      });
    },
    close() {
      removeEventListener('message', heard);
      for (const p of waiting.values()) {
        clearTimeout(p.timer);
        p.no(new Error('Stopped.'));
      }
      waiting.clear();
      clearTimeout(timer);
      frame.remove();
    },
  };
}

/** Scene `html` drawn as a silent MP4 (a Blob), `w` × `h` at `fps`, as
    long as the scene says it plays, or a see-through one's as a WebM with
    its alpha; its `whole` false when it was drawn without a font or
    picture that didn't load in time. `media`: the library videos and
    sounds it plays by address, their files by id (media.js withPictures).
    `lay`: the size it's laid out at when smaller (the edit's frame, for a
    4K export), drawn scaled up to `w` × `h`, so a page made for 1920 ×
    1080 fills the frame instead of its top left quarter.
    `onProgress(0–1)` hears each frame, `onFrame(bitmap, i, n)` may look at
    each one before it's let go (a poster), and `stopped()` ends it early.
    Its frames are drawn in this page (pageFrames). */
export async function renderScene(
  html,
  {
    w = 1920,
    h = 1080,
    lay = null,
    fps = 30,
    media,
    onProgress,
    onFrame,
    stopped = () => false,
  } = {},
) {
  const dur = sceneDuration(html);
  const n = Math.max(1, Math.round(dur * fps));
  const box =
    lay && lay.w > 0 && lay.w < w
      ? { w: lay.w, h: lay.h, scale: w / lay.w }
      : { w, h, scale: 1 };
  let frames = null;
  try {
    const mb = await import('mediabunny');
    const bitrate = Math.round(BITS_1080 * ((w * h) / (1920 * 1080)));
    const alpha =
      sceneAlpha(html) &&
      (await seeThroughVideos(mb)) &&
      (await mb.canEncodeVideo('vp9', {
        width: w,
        height: h,
        bitrate,
        alpha: 'keep',
      }));
    frames = await pageFrames(html, { box, fps, alpha, media });
    const { whole } = frames;
    const codec = alpha
      ? 'vp9'
      : await mb.getFirstEncodableVideoCodec(['avc', 'vp9', 'av1', 'hevc'], {
          width: w,
          height: h,
          bitrate,
        });
    if (!codec)
      throw new Error(
        'This browser can’t make videos. Try Chrome, Edge or Safari.',
      );
    const canvas = new OffscreenCanvas(w, h);
    const g = canvas.getContext('2d', { alpha });
    const output = new mb.Output({
      format: alpha
        ? new mb.WebMOutputFormat()
        : new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    // A key frame every second, so it seeks at once anywhere in it.
    const source = new mb.CanvasSource(canvas, {
      codec,
      quality: new mb.Quality({ bitrate }),
      keyFrameInterval: 1,
      ...(alpha ? { alpha: 'keep' } : {}),
    });
    output.addVideoTrack(source, { frameRate: fps, maximumPacketCount: n + 8 });
    await output.start();
    try {
      for (let i = 0; i < n; i++) {
        if (stopped()) throw new Error('Stopped.');
        const bmp = await frames.frame(i);
        // (See-through: each frame on a clear one, not over the last.)
        if (alpha) g.clearRect(0, 0, w, h);
        g.drawImage(bmp, 0, 0, w, h);
        onFrame?.(bmp, i, n);
        bmp.close();
        await source.add(i / fps, 1 / fps);
        onProgress?.((i + 1) / n);
      }
      source.close();
      await output.finalize();
    } catch (e) {
      await output.cancel().catch(() => {});
      throw e;
    }
    return Object.assign(
      new Blob([output.target.buffer], {
        type: output.format.mimeType || (alpha ? 'video/webm' : 'video/mp4'),
      }),
      { whole: whole !== false },
    );
  } finally {
    frames?.close();
  }
}

// Scene `html`'s frames, drawn in a frame in this page laid out at `box`
// and drawn at its `scale`: { whole, frame(i) (a bitmap), close() }.
async function pageFrames(html, { box, fps, alpha, media }) {
  const frame = sceneFrame(html, box.w, box.h);
  try {
    const { whole } = await begin(frame, {
      w: box.w,
      h: box.h,
      scale: box.scale,
      alpha,
      media,
    });
    return {
      whole,
      frame: async (i) => (await frame.ask({ op: 'frame', t: i / fps })).bmp,
      close: () => frame.close(),
    };
  } catch (e) {
    frame.close();
    throw e;
  }
}

/** Scene `html` at each of `times` (seconds, earliest first: its clock
    only moves on) as { t, bmp, words }, `w` × `h`, from one load: a few of its
    frames for a check, with the words on the stage at each (sceneRuntime.js),
    without making its video. */
export async function sceneFrames(
  html,
  times,
  { w = 960, h = 540, media } = {},
) {
  const frame = sceneFrame(html, w, h);
  const out = [];
  try {
    await begin(frame, { w, h, scale: 1, media });
    const dur = sceneDuration(html);
    for (const t of times) {
      const { bmp, words } = await frame.ask({
        op: 'frame',
        t: Math.max(0, Math.min(t, dur)),
        words: true,
      });
      out.push({ t, bmp, words: words || [] });
    }
    return out;
  } catch (e) {
    for (const f of out) f.bmp.close();
    throw e;
  } finally {
    frame.close();
  }
}

/** Scene `html` at `t` seconds as a picture (an ImageBitmap), `w` × `h`:
    for a tile or a poster, without making the whole video. */
export async function sceneStill(html, t, { w = 960, h = 540, media } = {}) {
  const frame = sceneFrame(html, w, h);
  try {
    await begin(frame, { w, h, scale: 1, media });
    const { bmp } = await frame.ask({
      op: 'frame',
      t: Math.max(0, Math.min(t, sceneDuration(html))),
    });
    return bmp;
  } finally {
    frame.close();
  }
}
