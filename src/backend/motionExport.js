import { mediabunny } from './video/media.js';
import { lottieFacts } from './lottieFile.js';
import { lottiePlayer, readOf as readLottieOf } from './LottieView.jsx';
import { riveRuntime, readOf as readRiveOf } from './RiveView.jsx';
import { riveDefault } from './riveFile.js';
import { assetLinks, pageAssetIds, withLinks } from './pageAssets.js';
import { pageText } from './pageText.js';
import { drivePicture } from './drive.js';
import { driveBlob } from './driveApi.js';
import { withMotion } from './motion.js';
import { withInteractions } from './interactions.js';
import { begin, sceneFrame } from './video/sceneRender.js';
import { backdropAt, drawFrame, prepareFrames } from './deviceFrames.js';
import { gifWriter } from './video/gif.js';
import { pageFor } from './previewLinks.js';
import {
  BACKS,
  FADE,
  PAGE_SHAPES,
  ZOOM_MOST,
  bitsFor,
  deviceLayout,
  fitIn,
  frameSize,
  framesOf,
  ratioOf,
  stopsLike,
  tourFit,
  tourPlan,
  videoName,
  yAt,
  zoomPlan,
  MOST_SECONDS,
} from './motionVideo.js';

/* A Lottie or Rive animation, or a page, made into a video in the browser
   (MotionExport.jsx): each frame drawn at exactly its moment, however long
   drawing it takes, at the size asked for, and encoded (H.264 in an MP4,
   or VP9 in a WebM, see-through where nothing's behind it) with
   Mediabunny, written into the file the person picked as it's made, or
   kept in memory to download or upload.
   - A Lottie: its own player (LottieView.jsx), each frame's SVG drawn as a
     picture at the video's size, so it's as sharp as its vectors.
   - A Rive file: Rive's own runtime, its low-level one, its artboard and
     what plays on it stepped a frame at a time and drawn at the video's
     size.
   - A page: recorded as it's scrolled, in a frame of its own (scripts on,
     an opaque origin) with its clock held (video/sceneRuntime.js): at each
     frame scrolled to where the plan has it (motionVideo.js scrollPlan),
     what follows the scroll told, its clock moved on and its picture drawn,
     so what appears and moves as it's scrolled plays as it would. */

const abort = () => new DOMException('The export was stopped.', 'AbortError');

// H.264's level for `w` × `h` at `fps` (the macroblocks in a frame and in a
// second each allows), as a codec string ends: two hex digits.
const AVC_LEVELS = [
  [0x1f, 3600, 108000],
  [0x20, 5120, 216000],
  [0x28, 8192, 245760],
  [0x2a, 8704, 522240],
  [0x32, 22080, 589824],
  [0x33, 36864, 983040],
  [0x34, 36864, 2073600],
  [0x3c, 139264, 4177920],
  [0x3d, 139264, 8355840],
  [0x3e, 139264, 16711680],
];
const avcLevel = (w, h, fps) => {
  const blocks = Math.ceil(w / 16) * Math.ceil(h / 16);
  return (AVC_LEVELS.find(
    ([, most, rate]) => blocks <= most && blocks * fps <= rate,
  ) || AVC_LEVELS.at(-1))[0].toString(16);
};
// The ways a video is made, in order. Safari (27) says yes to H.264's
// High profile and then never gives a frame back (nothing comes out and
// its flush never ends, so an export stuck at its eighth frame); the
// Baseline profile, HEVC and VP9 do. (High at the realtime pace does too,
// but it may drop frames when it falls behind, and at 4K60 it stops
// partway, so it comes after them.) Each is tried on a few frames first
// (worksHere), and the first that gives them back is used.
const waysFor = ({ w, h, fps, webm, clear }) =>
  clear
    ? [{ codec: 'vp9' }]
    : webm
      ? [{ codec: 'vp9' }, { codec: 'av1' }, { codec: 'vp8' }]
      : [
          { codec: 'avc' },
          { codec: 'avc', fullCodecString: `avc1.42e0${avcLevel(w, h, fps)}` },
          { codec: 'hevc' },
          { codec: 'avc', latencyMode: 'realtime' },
          { codec: 'vp9' },
          { codec: 'av1' },
        ];
// Whether `way` makes frames here: once its encoder's set up and has taken a
// first frame (a browser may take a while to), one comes back encoded within
// five seconds of up to eight going in. (Cancelled after, which closes its
// encoder even when it's stuck.) Asked once a tab for each way and size.
const worked = new Map();
const wayKey = (way, o) => JSON.stringify([way, o.w, o.h, o.fps, o.clear]);
function worksHere(mb, way, o) {
  const key = wayKey(way, o);
  if (!worked.has(key)) worked.set(key, tryWay(mb, way, o));
  return worked.get(key);
}
const within = (p, ms) => {
  let late = null;
  return Promise.race([
    p,
    new Promise((ok) => (late = setTimeout(() => ok(false), ms))),
  ]).finally(() => clearTimeout(late));
};
async function tryWay(mb, way, { w, h, fps, bitrate, clear }) {
  if (
    !(await mb
      .canEncodeVideo(way.codec, {
        width: w,
        height: h,
        bitrate,
        ...(clear ? { alpha: 'keep' } : {}),
      })
      .catch(() => false))
  )
    return false;
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d', { alpha: clear });
  let came;
  const back = new Promise((ok) => (came = ok));
  const output = new mb.Output({
    format:
      clear || way.codec === 'vp8'
        ? new mb.WebMOutputFormat()
        : new mb.Mp4OutputFormat(),
    target: new mb.NullTarget(),
  });
  const source = new mb.CanvasSource(canvas, {
    ...way,
    quality: new mb.Quality({ bitrate }),
    ...(clear ? { alpha: 'keep' } : {}),
    onEncodedPacket: () => came(true),
  });
  output.addVideoTrack(source, { frameRate: fps });
  const add = (i) => {
    g.fillStyle = `hsl(${i * 45} 60% 50%)`;
    g.fillRect(0, 0, w, h);
    return source.add(i / fps, 1 / fps);
  };
  let fed = (async () => {
    await output.start();
    await add(0);
    return true;
  })();
  try {
    if (!(await within(fed, 20_000))) return false;
    fed = (async () => {
      for (let i = 1; i < 8; i++) await add(i);
    })();
    return await within(Promise.race([back, fed.then(() => back)]), 5000);
  } catch {
    return false;
  } finally {
    fed.catch(() => {});
    // Let go before the export's own encoder starts (a Mac has few at 4K).
    await within(
      output.cancel().catch(() => {}),
      2000,
    );
  }
}

// The first way that makes frames here for `o` ({ w, h, fps, webm, clear,
// bitrate }), or null.
async function wayFor(mb, o, stopped = () => false) {
  for (const one of waysFor(o)) {
    if (stopped()) throw abort();
    if (await worksHere(mb, one, o)) return one;
  }
  return null;
}
// The way a `w` × `h` MP4 at `fps` is made, found ahead (as a page loads),
// so encodeFrames has it at once.
const wayAhead = (w, h, fps) => {
  mediabunny()
    .then((mb) =>
      wayFor(mb, {
        w,
        h,
        fps,
        webm: false,
        clear: false,
        bitrate: bitsFor(w, h, fps),
      }),
    )
    .catch(() => {});
};

/** `n` frames at `fps`, `w` × `h`, each drawn by `draw(i, g)` onto a
    2D context, made into a video: an MP4, or a WebM (`webm`), see-through
    with `clear`; or a GIF that loops (`gif`, see-through with `clear`,
    video/gif.js). Into `handle` (a picked file) when given, as it's made,
    resolving to null; else a Blob. `onProgress(0–1)`, `stopped()`. */
export async function encodeFrames({
  w,
  h,
  fps,
  n,
  draw,
  webm = false,
  clear = false,
  gif = false,
  handle = null,
  onProgress,
  stopped = () => false,
}) {
  if (gif)
    return encodeGif({
      w,
      h,
      fps,
      n,
      draw,
      clear,
      handle,
      onProgress,
      stopped,
    });
  const mb = await mediabunny();
  const bitrate = bitsFor(w, h, fps);
  const way = await wayFor(mb, { w, h, fps, webm, clear, bitrate }, stopped);
  if (!way)
    throw new Error(
      clear
        ? 'This browser can’t make see-through videos. Try Chrome or Edge, or pick a background.'
        : 'This browser can’t make videos this size. Try a smaller resolution, or Chrome, Edge or Safari.',
    );
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d', { alpha: clear });
  let writer = null;
  if (handle) writer = await handle.createWritable({ keepExistingData: false });
  const target = writer
    ? new mb.StreamTarget(
        new WritableStream({
          write: (chunk) => writer.write(chunk),
          close: () => writer.close(),
          abort: (why) => writer.abort(why),
        }),
        { chunked: true, chunkSize: 8 * 1024 * 1024 },
      )
    : new mb.BufferTarget();
  const output = new mb.Output({
    format:
      webm || clear
        ? new mb.WebMOutputFormat()
        : new mb.Mp4OutputFormat({
            fastStart: writer ? 'reserve' : 'in-memory',
          }),
    target,
  });
  const source = new mb.CanvasSource(canvas, {
    ...way,
    quality: new mb.Quality({ bitrate }),
    keyFrameInterval: 2,
    ...(clear ? { alpha: 'keep' } : {}),
  });
  output.addVideoTrack(source, { frameRate: fps, maximumPacketCount: n + 8 });
  await output.start();
  try {
    for (let i = 0; i < n; i++) {
      if (stopped()) throw abort();
      g.clearRect(0, 0, w, h);
      await draw(i, g);
      await source.add(i / fps, 1 / fps);
      onProgress?.((i + 1) / n);
    }
    source.close();
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    await writer?.abort().catch(() => {});
    // Its encoder gave up partway (Safari's can at 4K60): the next export
    // here makes it another way.
    if (e?.name === 'EncodingError' || e?.name === 'OperationError') {
      worked.set(wayKey(way, { w, h, fps, clear }), Promise.resolve(false));
      throw Object.assign(
        new Error(
          `This browser’s video encoder stopped partway at ${w} × ${h}, ${fps} fps. Export it again to make it another way, or pick a lower resolution or frame rate.`,
        ),
        { again: true },
      );
    }
    throw e;
  }
  return writer
    ? null
    : new Blob([target.buffer], {
        type: webm || clear ? 'video/webm' : 'video/mp4',
      });
}
// Made again from the start, once, when its encoder gave up partway (Safari's
// can, with no software one to fall back on): the next way is used then.
async function twice(make, stopped = () => false) {
  try {
    return await make();
  } catch (e) {
    if (!e?.again || stopped()) throw e;
    return make();
  }
}

// The same as a GIF: each frame's colours cut to its own 256, only what
// changed written (video/gif.js), kept in memory and written at the end.
async function encodeGif({
  w,
  h,
  fps,
  n,
  draw,
  clear,
  handle,
  onProgress,
  stopped,
}) {
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d', { alpha: clear, willReadFrequently: true });
  const out = gifWriter(w, h, { clear });
  for (let i = 0; i < n; i++) {
    if (stopped()) throw abort();
    g.clearRect(0, 0, w, h);
    await draw(i, g);
    out.frame(g.getImageData(0, 0, w, h).data, 1000 / fps);
    onProgress?.((i + 1) / n);
  }
  const blob = out.done();
  if (!handle) return blob;
  const writer = await handle.createWritable({ keepExistingData: false });
  try {
    await writer.write(blob);
    await writer.close();
  } catch (e) {
    await writer.abort().catch(() => {});
    throw e;
  }
  return null;
}

// Out of sight, but laid out (a player sizes its drawing to it).
function offstage(w, h) {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `position:fixed;left:-20000px;top:0;width:${Math.round(w)}px;height:${Math.round(h)}px;overflow:hidden;pointer-events:none`;
  document.body.append(el);
  return el;
}
const ground = (g, back, w, h) => {
  if (!back) return;
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
};

/** Lottie file `asset`'s animation (`animation`: a dotLottie's, else the
    one it plays) as a video `w` × `h` at `fps`, played `plays` times,
    fitted in the frame on `back` (a colour, or null: see-through, a
    WebM; with `gif`, a GIF). The rest as encodeFrames. */
export function lottieVideo(asset, o) {
  return twice(() => lottieOnce(asset, o), o.stopped);
}
async function lottieOnce(
  asset,
  {
    animation = null,
    w,
    h,
    fps,
    plays = 1,
    back = '#ffffff',
    webm = false,
    gif = false,
    handle,
    onProgress,
    stopped,
  },
) {
  const parsed = await readLottieOf(asset);
  const shown =
    parsed.animations.find((a) => a.id === (animation || parsed.active)) ||
    parsed.animations[0];
  const f = lottieFacts(shown.json);
  if (!(f.frames > 0 && f.fr > 0))
    throw new Error('That animation has no frames to play.');
  const box = fitIn(f.w, f.h, w, h);
  const lottie = await lottiePlayer();
  const host = offstage(box.w, box.h);
  let anim = null;
  try {
    anim = lottie.loadAnimation({
      container: host,
      renderer: 'svg',
      loop: false,
      autoplay: false,
      animationData: structuredClone(shown.json),
      rendererSettings: {
        preserveAspectRatio: 'xMidYMid meet',
        progressiveLoad: false,
      },
    });
    const n = framesOf(
      Math.min(MOST_SECONDS, f.seconds * Math.max(1, plays)),
      fps,
    );
    const img = new Image();
    return await encodeFrames({
      w,
      h,
      fps,
      n,
      webm,
      gif,
      clear: !back,
      handle,
      onProgress,
      stopped,
      draw: async (i, g) => {
        // Its frame at this moment, between its own where the video has more.
        anim.goToAndStop(((i / fps) * f.fr) % f.frames, true);
        const svg = host.querySelector('svg')?.cloneNode(true);
        if (!svg) throw new Error('The animation didn’t draw.');
        svg.setAttribute('width', box.w);
        svg.setAttribute('height', box.h);
        svg.removeAttribute('style');
        const url = URL.createObjectURL(
          new Blob([new XMLSerializer().serializeToString(svg)], {
            type: 'image/svg+xml',
          }),
        );
        try {
          img.src = url;
          await img.decode();
          ground(g, back, w, h);
          g.drawImage(img, box.x, box.y, box.w, box.h);
        } finally {
          URL.revokeObjectURL(url);
        }
      },
    });
  } finally {
    anim?.destroy();
    host.remove();
  }
}

let rive = null;
// Rive's low-level runtime, which steps an artboard a frame at a time.
const riveLow = () =>
  (rive ||= riveRuntime().then((R) => R.RuntimeLoader.awaitInstance()));

/** What Rive file `asset` holds: its artboards, each with its shape
    (width over height) and its state machines and animations (an
    animation's length in seconds), as [{ name, ratio, choices: [{ kind,
    name, seconds }] }]. */
export async function riveContents(asset) {
  const [bytes, low] = await Promise.all([readRiveOf(asset), riveLow()]);
  const file = await low.load(new Uint8Array(bytes));
  try {
    const out = [];
    for (let i = 0; i < file.artboardCount(); i++) {
      const ab = file.artboardByIndex(i);
      const choices = [];
      for (let k = 0; k < ab.stateMachineCount(); k++)
        choices.push({
          kind: 'machine',
          name: ab.stateMachineByIndex(k).name,
          seconds: 0,
        });
      for (let k = 0; k < ab.animationCount(); k++) {
        const one = ab.animationByIndex(k);
        choices.push({
          kind: 'animation',
          name: one.name,
          seconds: animationSeconds(one),
        });
      }
      const b = ab.bounds;
      const bw = b.maxX - b.minX,
        bh = b.maxY - b.minY;
      out.push({
        name: ab.name,
        choices,
        ratio: bw > 0 && bh > 0 ? bw / bh : 1,
      });
      ab.delete();
    }
    return out;
  } finally {
    file.unref?.();
  }
}
// How long animation `a` (the file's, in frames) plays once, in seconds:
// its work area where it uses one.
function animationSeconds(a) {
  const fps = a.fps || 60;
  const frames =
    a.enableWorkArea && a.workEnd > a.workStart
      ? a.workEnd - a.workStart
      : a.duration;
  const s = frames / fps;
  return isFinite(s) && s > 0 ? Math.round(s * 1000) / 1000 : 0;
}

/** Rive file `asset`'s `artboard` playing `plays` ({ kind, name }; its
    first state machine, else its first animation) as a video `w` × `h`
    at `fps`, `seconds` long, fitted in the frame on `back` (a colour, or
    null: see-through, a WebM; with `gif`, a GIF). The rest as encodeFrames. */
export function riveVideo(asset, o) {
  return twice(() => riveOnce(asset, o), o.stopped);
}
async function riveOnce(
  asset,
  {
    artboard = null,
    plays = null,
    seconds = 5,
    w,
    h,
    fps,
    back = '#ffffff',
    webm = false,
    gif = false,
    handle,
    onProgress,
    stopped,
  },
) {
  const [bytes, low] = await Promise.all([readRiveOf(asset), riveLow()]);
  const file = await low.load(new Uint8Array(bytes));
  const made = [];
  const keep = (x) => (made.push(x), x);
  try {
    const ab = keep(
      artboard ? file.artboardByName(artboard) : file.defaultArtboard(),
    );
    if (!ab) throw new Error('That artboard isn’t in this file any more.');
    let what = plays;
    if (!what) {
      const machines = Array.from(
        { length: ab.stateMachineCount() },
        (_, k) => ab.stateMachineByIndex(k).name,
      );
      const anims = Array.from(
        { length: ab.animationCount() },
        (_, k) => ab.animationByIndex(k).name,
      );
      what = riveDefault({ stateMachines: machines, animations: anims });
    }
    const machine =
      what?.kind === 'machine'
        ? keep(
            new low.StateMachineInstance(ab.stateMachineByName(what.name), ab),
          )
        : null;
    const anim =
      what?.kind === 'animation'
        ? keep(
            new low.LinearAnimationInstance(ab.animationByName(what.name), ab),
          )
        : null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const renderer = keep(low.makeRenderer(canvas));
    const frame = { minX: 0, minY: 0, maxX: w, maxY: h };
    // Its pictures and fonts, decoded as it loads, in before the first frame.
    await new Promise((r) => setTimeout(r, 250));
    return await encodeFrames({
      w,
      h,
      fps,
      n: framesOf(Math.min(MOST_SECONDS, seconds), fps),
      webm,
      gif,
      clear: !back,
      handle,
      onProgress,
      stopped,
      draw: (i, g) => {
        const dt = i === 0 ? 0 : 1 / fps;
        if (machine) machine.advance(dt);
        if (anim) {
          anim.advance(dt);
          anim.apply(1);
        }
        ab.advance(dt);
        renderer.clear();
        renderer.save();
        renderer.align(low.Fit.contain, low.Alignment.center, frame, ab.bounds);
        ab.draw(renderer);
        renderer.restore();
        renderer.flush?.();
        low.resolveAnimationFrame();
        ground(g, back, w, h);
        g.drawImage(canvas, 0, 0);
      },
    });
  } finally {
    for (const x of made.reverse()) {
      try {
        x.delete();
      } catch {
        // Already let go.
      }
    }
    file.unref?.();
  }
}

// Run in the page's frame before its own scripts: a 3D scene keeps its
// last frame, so the drawing can read it (as pageThumbs.js does).
const GL_KEEP = `<script>(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, opts) {
    return get.call(this, type, /webgl/i.test(type) ? { ...(opts || {}), preserveDrawingBuffer: true } : opts);
  };
})();</script>`;

// A Drive's HTML files, each read once, as its full view reads one: from a
// link of its own, told as one read, not by its /f/ link, where each read
// is a download (driveApi.js).
const driveTexts = new Map();
function driveText(asset) {
  if (!driveTexts.has(asset.id)) {
    const p = driveBlob(asset).then((b) => {
      return b.text();
    });
    p.catch(() => driveTexts.delete(asset.id));
    driveTexts.set(asset.id, p);
  }
  return driveTexts.get(asset.id);
}

/** Page `asset`'s HTML (a Code node's page, or an HTML file in a Drive) as
    its View tab plays it: its library pictures by their links, its motion
    and interactions running. */
export async function pageHtml(asset) {
  let html = await (asset?.kind === 'file' && drivePicture(asset) === 'page'
    ? driveText(asset)
    : pageText(asset));
  if (!html) throw new Error('This page has nothing to record.');
  const ids = pageAssetIds(html);
  if (ids.length) await assetLinks(asset.workspace_id, ids);
  html = withLinks(html, asset.workspace_id);
  return withInteractions(withMotion(html));
}

// A React app builds itself once it's loaded: a moment for it.
const SETTLE = 1200;

/** What page `html` is laid out at `lay` ({ w, h }): how far it scrolls
    (`height`), where its sections start, what's pinned over its top, its
    headings and cards (`marks`), its links (`links`), its own colour and
    title (the runtime's __filPage.start). */
export async function pageFacts(html, lay) {
  const frame = sceneFrame(html, lay.w, lay.h, GL_KEEP);
  try {
    await frame.ready;
    const got = await frame.ask(
      {
        op: 'start',
        w: lay.w,
        h: lay.h,
        scale: 1,
        scroll: true,
        measure: true,
        settle: SETTLE,
      },
      45_000,
    );
    return {
      height: Math.max(0, Math.round(got.height || 0)),
      sections: got.sections || [],
      under: got.under || 0,
      marks: got.marks || [],
      links: got.links || [],
      ground: got.ground || '#ffffff',
      title: got.title || '',
    };
  } finally {
    frame.close();
  }
}

// How far into a page's clock a video that goes round starts (seconds).
const LOOP_LEAD = 2.5;
// Part `part`'s page drawn in a frame in this page (the scene runtime's
// scroll mode, modern-screenshot).
async function framePage(html, part, scale) {
  const frame = sceneFrame(html, part.lay.w, part.lay.h, GL_KEEP);
  try {
    const info = await begin(frame, {
      w: part.lay.w,
      h: part.lay.h,
      scale,
      scroll: true,
      settle: SETTLE,
    });
    let want = null;
    return {
      info,
      async begin(o) {
        want = o.want;
        if (o.cursor) await frame.ask({ op: 'cursor', ...o.cursor });
      },
      async frame(i) {
        const { t, y } = want(i);
        const got = await frame.ask({ op: 'frame', t, y });
        return { bmp: got.bmp, pointer: got.pointer || null };
      },
      close: () => frame.close(),
    };
  } catch (e) {
    frame.close();
    throw e;
  }
}

/** Page `html` recorded as it's scrolled, in a `W` × `H` video at `fps`:
    in `look` ({ device, back, theme, margin, shadow }: deviceFrames.js,
    motionVideo.js deviceLayout; `lay`, the shape's window, when it has no
    frame), from its top to its bottom or stopping at each section
    (`sections`, `pause` seconds), at `speed` pixels a second, still `hold`
    seconds at its top and bottom, with a pointer that goes to what can be
    clicked in each pause (`cursor`, and clicks it with `clicks`). A
    desktop and a phone side by side scroll in step, the phone stopping at
    the same sections. `address`: what the browser's bar says (else the
    page's title, else `name`).
    `tour`: more pages of its site, visited after it in order ([{ html,
    name, slug (its address in the site), is(href) (whether a link opens
    it) }]; `self`, this page's { slug, is }): the pointer clicks each
    page's link to the next in its last pause, and one crossfades into the
    next (motionVideo.js tourPlan). `loop`: it goes round, a page scrolling
    back up to its top at the end, a tour coming back to its first page.
    `zoom`: gentle push-ins on its headings and cards as they arrive
    (zoomPlan), drawn sharp. `gif`: a GIF, not a video.
    `seconds`: how long it runs, its speed (and where it must, its pauses)
    found to fit (motionVideo.js tourFit); else as `speed` has it.
    `onPlan(plan)` hears how long it runs once it's loaded; `onFrame(g,
    i)` sees each frame once it's drawn (`g`, its 2D context); `whole` on
    the result is false when a font or picture didn't load in time. The
    rest as encodeFrames. */
export function pageVideo(html, o) {
  return twice(() => pageOnce(html, o), o.stopped);
}
async function pageOnce(
  html,
  {
    look = {},
    lay,
    W,
    H,
    fps,
    speed,
    seconds = 0,
    sections = false,
    pause = 1.5,
    hold = [1, 1],
    cursor = false,
    clicks = false,
    address = '',
    name = '',
    zoom = false,
    loop = false,
    gif = false,
    self = null,
    tour = [],
    handle,
    onPlan,
    onFrame,
    onProgress,
    stopped = () => false,
  },
) {
  if (!gif) wayAhead(W, H, fps);
  const parts = deviceLayout({
    device: look.device || 'none',
    W,
    H,
    margin: look.margin || 0,
    lay,
    corners: look.corners ?? null,
  });
  const list = [
    { html, name, slug: self?.slug ?? null, is: self?.is || null },
    ...(tour || []),
  ];
  // Each page's parts, each recorded in a frame of its own: rows[page][part].
  const rows = [];
  let into = null, // the page before's last pictures, faded out over the next
    firsts = null; // the video's first, the last page fading into them (a tour that loops)
  try {
    for (const pg of list) {
      const row = [];
      rows.push(row);
      for (const [k, part] of parts.entries()) {
        if (stopped()) throw abort();
        // (Drawn sharper where a push-in may show less of it.)
        const scale = part.s * (zoom && k === 0 ? ZOOM_MOST : 1);
        row.push(await framePage(pg.html, part, scale));
      }
    }
    if (stopped()) throw abort();
    const infos = rows.map((row) => row[0].info);
    const view = parts[0].lay;
    // Each page's links to the next (after the last, the first).
    const to = list.map((_, k) => {
      const next = list[(k + 1) % list.length];
      return list.length > 1 && next.is
        ? (infos[k].links || []).filter((l) => next.is(l.href))
        : [];
    });
    const tpo = { sections, speed, pause, hold, view: view.h, cursor, loop };
    const pagesOf = infos.map((facts, k) => ({ facts, to: to[k] }));
    const tp =
      seconds > 0
        ? tourFit(pagesOf, tpo, seconds).plan
        : tourPlan(pagesOf, tpo);
    if (tp.length > MOST_SECONDS)
      throw new Error(
        `At this speed it would run ${Math.round(tp.length / 60)} minutes. Scroll faster, or record less of it.`,
      );
    onPlan?.(tp);
    const n = framesOf(tp.length, fps);
    const last = tp.segs.length - 1;
    const segs = tp.segs.map((seg, k) => {
      const { plan } = seg;
      // Each part's own stops: the same sections, where its layout has them.
      const ys = rows[k].map((p, j) =>
        j === 0
          ? plan.stops
          : sections
            ? stopsLike(plan.marks, {
                sections: p.info.sections,
                distance: p.info.height,
                under: p.info.under,
              })
            : [0, p.info.height],
      );
      // Going round, the pointer goes back to where the video starts: as
      // the page scrolls back up, or as the last page fades into the first.
      const home =
        !loop || k !== last
          ? null
          : tp.fadeOut
            ? [plan.length, seg.length]
            : plan.up
              ? [plan.up.from, plan.up.from + plan.up.move]
              : null;
      // Going round, the first page's clock starts a moment in, so what
      // comes in as it loads has by the first frame, as it has by the last.
      const lead = loop && k === 0 ? LOOP_LEAD : 0;
      const later = (w) => w && w.map((v) => v + lead);
      return {
        ...seg,
        lead,
        still: plan.still.map(later),
        home: later(home),
        i0: Math.round(seg.from * fps),
        i1: k === last ? n : Math.round(tp.segs[k + 1].from * fps),
        ys,
        zp: zoom
          ? zoomPlan(plan, infos[k], {
              view,
              sections,
              skip: seg.go ? [plan.still.length - 1] : [],
            })
          : null,
        begun: false,
      };
    });
    const segAt = (i) => {
      for (let k = last; k > 0; k--) if (i >= segs[k].i0) return k;
      return 0;
    };
    // The browser's bar: the address given (in a tour, each page's own
    // after it), else each page's title.
    const titleOf = (k) =>
      address
        ? list.length > 1 && list[k].slug
          ? `${address.replace(/\/+$/, '')}/${list[k].slug}`
          : address
        : infos[k].title || list[k].name || name;
    // Its devices and background drawn once, ahead (deviceFrames.js); a
    // browser's bar again for each page, over the same background (one
    // picture or video of the person's, playing on through the tour).
    const shown = { back: 'none', theme: 'light', shadow: 0.5, ...look };
    const browser = parts.some((p) => p.fam === 'browser');
    const scale = Math.min(W, H) / 1080;
    const prepared = [
      await prepareFrames(parts, shown, { title: titleOf(0), scale }),
    ];
    for (let k = 1; k < list.length; k++)
      prepared.push(
        browser
          ? {
              ...prepared[0],
              kits: (
                await prepareFrames(
                  parts,
                  { ...shown, back: 'none' },
                  { title: titleOf(k), scale },
                )
              ).kits,
            }
          : prepared[0],
      );
    const grounds = rows.map((row) =>
      row.map((p) => p.info.ground || '#ffffff'),
    );
    let pointer = null;
    const blob = await encodeFrames({
      w: W,
      h: H,
      fps,
      n,
      gif,
      handle,
      onProgress,
      stopped,
      draw: async (i, g) => {
        const k = segAt(i);
        const seg = segs[k];
        if (!seg.begun) {
          // A page's clock starts as it comes in; its pointer where the
          // page before's clicked.
          seg.begun = true;
          for (const [j, p] of rows[k].entries())
            await p.begin({
              want: (x) => {
                const t = (x - seg.i0) / fps;
                return { t: t + seg.lead, y: yAt(seg.ys[j], seg.plan.at(t)) };
              },
              cursor:
                cursor && j === 0
                  ? {
                      still: seg.still,
                      clicks,
                      from: k > 0 ? pointer : null,
                      go: seg.go,
                      views: seg.zp?.views || [],
                      home: seg.home,
                    }
                  : null,
            });
        }
        const [got] = await Promise.all([
          Promise.all(rows[k].map((p) => p.frame(i))),
          backdropAt(prepared[k], i / fps),
        ]);
        const t = (i - seg.i0) / fps;
        const fade =
          k > 0 && into && t < FADE
            ? { bmps: into, a: 1 - t / FADE }
            : tp.fadeOut && k === last && firsts && t > seg.length - FADE
              ? { bmps: firsts, a: (t - (seg.length - FADE)) / FADE }
              : null;
        const keep = new Set();
        try {
          drawFrame(g, {
            W,
            H,
            parts,
            look: shown,
            bmps: got.map((f) => f.bmp),
            grounds: grounds[k],
            pointer: got[0].pointer,
            prepared: prepared[k],
            views: [seg.zp?.at(t) || null],
            fade,
          });
          onFrame?.(g, i);
          if (got[0].pointer)
            pointer = { x: got[0].pointer.x, y: got[0].pointer.y };
          // Kept past this frame: the video's first pictures (a tour that
          // loops ends on them), and a page's last (the next fades in).
          if (i === 0 && tp.fadeOut) {
            firsts = got.map((f) => f.bmp);
            firsts.forEach((b) => keep.add(b));
          }
          if (i === seg.i1 - 1 && k < last) {
            letGo(into, firsts);
            into = got.map((f) => f.bmp);
            into.forEach((b) => keep.add(b));
          } else if (into && k > 0 && t >= FADE) {
            letGo(into, firsts);
            into = null;
          }
        } finally {
          for (const f of got) if (!keep.has(f.bmp)) f.bmp.close();
        }
      },
    });
    return {
      blob,
      whole: rows.every((row) => row.every((p) => p.info.whole !== false)),
      plan: tp,
    };
  } finally {
    letGo(into, firsts);
    letGo(firsts);
    for (const row of rows) for (const p of row) p.close();
  }
}
// Pictures `bmps` closed, but those in `but`.
function letGo(bmps, but = null) {
  for (const b of bmps || []) if (!but?.includes(b)) b.close();
}

/** Whether a link opens page `k` of a site's `pages` ([{ name, slug,
    path, home }], previewLinks.js pageFor): by its address, else its name. */
export const opens = (pages, k) => (href) => pageFor(href, pages) === pages[k];

// An ask's background picture or video of the person's (`o.media`: its
// file), by `fileOf(id)` (a library file): { url, kind }.
function backMedia(o, fileOf) {
  if (o.back !== 'media' || !o.media?.file) return null;
  const f = fileOf(o.media.file);
  if (!f?.url)
    throw new Error(
      'Its background picture or video isn’t in the library any more.',
    );
  return { url: f.url, kind: o.media.kind };
}

/** Library file `asset` (a `kind`: 'lottie', 'rive' or 'page') made into a
    video as `o` asks (motionVideo.js motionAsk's options), in memory:
    { blob, name, ratio (height over width), whole }. `fileOf(id)` finds a
    library file: a background picture or video of the person's, a page's
    tour's other pages. For an export asked for by an agent or the chat
    (motionQueue.js). */
export async function exportAsked(
  asset,
  kind,
  o,
  { onProgress, stopped, fileOf = () => null } = {},
) {
  const gif = o.format === 'gif';
  const clear = kind !== 'page' && o.back === 'clear';
  const name = videoName(
    asset.name || asset.prompt,
    gif ? 'gif' : clear ? 'webm' : 'mp4',
  );
  const back = BACKS.find((b) => b[0] === o.back)?.[2] ?? '#ffffff';
  if (kind === 'page') {
    const shape = PAGE_SHAPES.find((s) => s.id === o.shape) || PAGE_SHAPES[0];
    const { w, h } = frameSize(ratioOf(shape.id), o.short);
    const html = await pageHtml(asset);
    // The site's pages it visits, by their addresses (the server's).
    const site = [
      { name: asset.name || '', slug: o.slug ?? null },
      ...(o.tour || []),
    ];
    const tour = [];
    for (const [k, p] of (o.tour || []).entries()) {
      const file = fileOf(p.file);
      if (!file)
        throw new Error(
          `“${p.name || 'A page'}” isn’t in the library any more.`,
        );
      tour.push({
        html: await pageHtml(file),
        name: p.name,
        slug: p.slug,
        is: opens(site, k + 1),
      });
    }
    const got = await pageVideo(html, {
      W: w,
      H: h,
      fps: o.fps,
      look: {
        device: o.device,
        back: o.back,
        win: o.win,
        dim: o.dim,
        theme: o.theme,
        glass: !!o.glass,
        margin: o.margin,
        shadow: o.shadow,
        fins: o.fins || {},
        corners: o.corners,
        stroke: o.stroke,
        blur: o.blur,
        media: backMedia(o, fileOf),
      },
      lay: shape.lay,
      speed: o.speed,
      seconds: o.seconds || 0,
      sections: o.sections,
      pause: o.pause,
      hold: [o.hold, o.hold],
      cursor: o.cursor,
      clicks: o.clicks,
      address: o.address,
      name: asset.name || '',
      zoom: !!o.zoom,
      loop: !!o.loop,
      gif,
      self: { slug: o.slug ?? null, is: opens(site, 0) },
      tour,
      onProgress,
      stopped,
    });
    return { blob: got.blob, name, ratio: h / w, whole: got.whole };
  }
  if (kind === 'lottie') {
    const parsed = await readLottieOf(asset);
    const shown =
      parsed.animations.find((a) => a.id === (o.animation || parsed.active)) ||
      parsed.animations[0];
    const { w, h } = frameSize(
      o.shape === 'own' ? lottieFacts(shown.json).ratio : ratioOf(o.shape),
      o.short,
    );
    const blob = await lottieVideo(asset, {
      animation: shown.id,
      w,
      h,
      fps: o.fps,
      plays: o.plays,
      back,
      gif,
      onProgress,
      stopped,
    });
    return { blob, name, ratio: h / w, whole: true };
  }
  const boards = await riveContents(asset);
  const board = boards.find((b) => b.name === o.artboard) || boards[0];
  if (!board) throw new Error('That Rive file has no artboard.');
  const choice =
    (o.play && board.choices.find((c) => c.name === o.play)) ||
    board.choices[0] ||
    null;
  const once =
    choice?.kind === 'animation' && choice.seconds > 0 ? choice.seconds : 0;
  const { w, h } = frameSize(
    o.shape === 'own' ? board.ratio : ratioOf(o.shape),
    o.short,
  );
  const blob = await riveVideo(asset, {
    artboard: board.name,
    plays: choice && { kind: choice.kind, name: choice.name },
    seconds: once ? once * o.plays : o.seconds,
    w,
    h,
    fps: o.fps,
    back,
    gif,
    onProgress,
    stopped,
  });
  return { blob, name, ratio: h / w, whole: true };
}
