import { bitrateOf, renderVideo, videoFit } from '../layerVideo.js';
import { gifWriter, mapper, onlyChanged, paletteOf } from '../gifEncode.js';
import { crc32 } from '../crc32.js';
import { ZIP_MAX, zipWriter } from '../driveZip.js';

/* Renders from the 3D editor (RenderPanel.jsx, the Export menu): a still,
   an MP4, a GIF or a see-through WebM of the model as its look draws it,
   from a camera that may move, with a motion, its interactions or its
   scene timeline playing, or its frames as PNGs in a ZIP, made in the
   browser from the view's own renderer (viewport.js
   startRender) and put on the canvas beside the model, or downloaded.
   `shotAt(t)` says where the camera is `t` seconds in: { position,
   target, angle, time, look } (time: the motion's, or null; look: the
   look the scene timeline keys it to then, if it does). `backdrop(ctx, w,
   h)`, when the look is see-through and the render can't be, paints what
   shows behind it (the editor's stage) first. `ready(t)`, when given, is
   waited for before the frame at `t` is drawn (its parts' videos seeked
   there, videoPlay.js). Each waits for the look's sky to be in (a
   photographed one's file loaded) before its first frame. */

const abort = () => new DOMException('The render was stopped.', 'AbortError');
const breathe = () => new Promise((done) => setTimeout(done, 0));
const blobOf = (canvas, type, quality) =>
  new Promise((ok) => canvas.toBlob(ok, type, quality));

/** A still `width` × `height` from `shot`: a JPEG, or a PNG when
    see-through; smaller in quality, then in size, until it fits `limit`
    bytes. { blob, width, height }. */
export async function renderStill(
  view,
  {
    width,
    height,
    fx = 1,
    transparent = false,
    backdrop = null,
    shot,
    limit = Infinity,
  },
) {
  await view.skyReady?.();
  const type = transparent ? 'image/png' : 'image/jpeg';
  let [W, H] = [width, height];
  for (let tries = 0; tries < 4; tries++) {
    for (const quality of transparent ? [1] : [0.92, 0.82]) {
      const r = view.startRender({
        width: W,
        height: H,
        fx: (fx * W) / width,
        transparent,
      });
      let blob;
      try {
        r.frame(shot);
        let out = r.canvas;
        if (backdrop) {
          out = document.createElement('canvas');
          out.width = W;
          out.height = H;
          const ctx = out.getContext('2d');
          backdrop(ctx, W, H);
          ctx.drawImage(r.canvas, 0, 0, W, H);
        }
        blob = blobOf(out, type, quality);
      } finally {
        r.end();
      }
      blob = await blob;
      if (!blob) throw new Error('The picture couldn’t be made.');
      if (blob.size <= limit) return { blob, width: W, height: H };
    }
    W = Math.round((W * 0.75) / 2) * 2;
    H = Math.round((H * 0.75) / 2) * 2;
  }
  throw new Error('That picture is too large to keep, even made smaller.');
}

/** An MP4 `seconds` long of `shotAt`, `fps` frames a second, that loops
    without a repeated frame; within `limit` bytes (made smaller and at a
    lower bitrate when it must be). { blob, width, height }. */
export async function renderMp4(
  view,
  {
    width,
    height,
    fx = 1,
    backdrop = null,
    seconds,
    fps = 30,
    shotAt,
    ready = null,
    limit = Infinity,
    onProgress,
    stopped = () => false,
  },
) {
  await view.skyReady?.();
  let [W, H] = [width, height];
  let bitrate = bitrateOf(W, H, fps);
  if ((bitrate * seconds) / 8 > limit * 0.8) {
    const fit = videoFit(W, H, seconds, fps, limit);
    const s = Math.min(1, fit.max / Math.max(W, H));
    W = Math.max(2, Math.round((W * s) / 2) * 2);
    H = Math.max(2, Math.round((H * s) / 2) * 2);
    bitrate = fit.bitrate;
  }
  const r = view.startRender({ width: W, height: H, fx: (fx * W) / width });
  try {
    const blob = await renderVideo({
      w: W,
      h: H,
      // The last frame a frame short of the end, so a loop doesn't stutter.
      length: Math.max(0, seconds - 1 / fps),
      fps,
      max: Math.max(W, H),
      bitrate,
      draw: (ctx, t) => {
        r.frame({ ...shotAt(t), at: t });
        backdrop?.(ctx, W, H);
        ctx.drawImage(r.canvas, 0, 0, W, H);
      },
      ready,
      onProgress,
      stopped,
    });
    return { blob, width: W, height: H };
  } finally {
    r.end();
  }
}

/** A see-through WebM `seconds` long of `shotAt`: VP9 with its alpha, the
    model and its look's light with nothing behind them, to go over a page
    or another video (mediabunny, loaded when one is made). Chrome, Edge and
    Firefox make and play them; Safari doesn't. { blob, width, height }. */
export async function renderWebm(
  view,
  {
    width,
    height,
    fx = 1,
    seconds,
    fps = 30,
    shotAt,
    ready = null,
    onProgress,
    stopped = () => false,
  },
) {
  await view.skyReady?.();
  const mb = await import('mediabunny');
  const bitrate = bitrateOf(width, height, fps);
  const config = { codec: 'vp9', bitrate, alpha: 'keep', keyFrameInterval: 2 };
  if (
    typeof VideoEncoder === 'undefined' ||
    !(await mb
      .canEncodeVideo('vp9', { width, height, bitrate, alpha: 'keep' })
      .catch(() => false))
  )
    throw new Error(
      'This browser can’t make see-through videos. Try Chrome or Edge, or a see-through GIF.',
    );
  const board = document.createElement('canvas');
  board.width = width;
  board.height = height;
  const ctx = board.getContext('2d');
  const output = new mb.Output({
    format: new mb.WebMOutputFormat(),
    target: new mb.BufferTarget(),
  });
  const source = new mb.CanvasSource(board, config);
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  const r = view.startRender({ width, height, fx, transparent: true });
  try {
    // The last frame a frame short of the end, so a loop doesn't stutter.
    const n = Math.max(1, Math.round(seconds * fps));
    for (let i = 0; i < n; i++) {
      if (stopped()) throw abort();
      await ready?.(i / fps);
      r.frame({ ...shotAt(i / fps), at: i / fps });
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(r.canvas, 0, 0, width, height);
      await source.add(i / fps, 1 / fps);
      onProgress?.((i + 1) / n);
      if (i % 3 === 2) await breathe();
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    r.end();
  }
  return {
    blob: new Blob([output.target.buffer], { type: 'video/webm' }),
    width,
    height,
  };
}

/** A GIF `seconds` long of `shotAt`, looping forever: one palette from
    eight frames across it. { blob, width, height }. */
export async function renderGif(
  view,
  {
    width,
    height,
    fx = 1,
    transparent = false,
    backdrop = null,
    seconds,
    fps = 20,
    shotAt,
    ready = null,
    onProgress,
    stopped = () => false,
  },
) {
  await view.skyReady?.();
  const r = view.startRender({ width, height, fx, transparent });
  try {
    const board = document.createElement('canvas');
    board.width = width;
    board.height = height;
    const ctx = board.getContext('2d', { willReadFrequently: true });
    const n = Math.max(1, Math.round(seconds * fps));
    const grab = async (i) => {
      await ready?.(i / fps);
      r.frame({ ...shotAt(i / fps), at: i / fps });
      ctx.clearRect(0, 0, width, height);
      backdrop?.(ctx, width, height);
      ctx.drawImage(r.canvas, 0, 0, width, height);
      return ctx.getImageData(0, 0, width, height).data;
    };
    const k = Math.min(8, n);
    const samples = [];
    for (let j = 0; j < k; j++)
      samples.push(await grab(Math.floor((j * n) / k)));
    // See-through pixels: each frame drawn whole, over a cleared one (a
    // pixel left see-through can't also mean "as it was").
    const clean = samples.some((px) =>
      px.some((v, i) => i % 4 === 3 && v < 128),
    );
    const pal = paletteOf(samples);
    const map = mapper(pal, 6);
    const gif = gifWriter({ width, height, pal, clean });
    const ix = new Uint8Array(width * height),
      prev = new Uint8Array(width * height);
    for (let i = 0; i < n; i++) {
      if (stopped()) throw abort();
      map(await grab(i), width, ix);
      const delay =
        Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps);
      if (i === 0 || clean) {
        prev.set(ix);
        gif.add(ix, delay);
      } else gif.add(onlyChanged(ix, prev), delay);
      onProgress?.((i + 1) / n);
      if (i % 2) await breathe();
    }
    return {
      blob: new Blob([gif.bytes()], { type: 'image/gif' }),
      width,
      height,
    };
  } finally {
    r.end();
  }
}

/** Frames `seconds` long of `shotAt`, `fps` a second, each a PNG
    (see-through when `transparent`), in a ZIP: "<name>/<name> 0001.png"
    on. { blob, width, height, count }. */
export async function renderFrames(
  view,
  {
    width,
    height,
    fx = 1,
    transparent = false,
    backdrop = null,
    seconds,
    fps = 30,
    shotAt,
    ready = null,
    name = 'Frames',
    onProgress,
    stopped = () => false,
  },
) {
  await view.skyReady?.();
  const r = view.startRender({ width, height, fx, transparent });
  const zip = zipWriter();
  try {
    let out = r.canvas;
    let ctx = null;
    if (backdrop) {
      out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      ctx = out.getContext('2d');
    }
    const n = Math.max(1, Math.round(seconds * fps));
    const digits = Math.max(4, String(n).length);
    zip.add(name + '/');
    let bytes = 0;
    for (let i = 0; i < n; i++) {
      if (stopped()) throw abort();
      await ready?.(i / fps);
      r.frame({ ...shotAt(i / fps), at: i / fps });
      if (ctx) {
        ctx.clearRect(0, 0, width, height);
        backdrop(ctx, width, height);
        ctx.drawImage(r.canvas, 0, 0, width, height);
      }
      const png = await blobOf(out, 'image/png');
      if (!png) throw new Error('A frame couldn’t be made.');
      bytes += png.size;
      if (bytes > ZIP_MAX)
        throw new Error(
          'Those frames are too many to download as one ZIP. Try them smaller or shorter.',
        );
      zip.add(
        `${name}/${name} ${String(i + 1).padStart(digits, '0')}.png`,
        png,
        crc32(new Uint8Array(await png.arrayBuffer())),
      );
      onProgress?.((i + 1) / n);
    }
    return { blob: zip.blob(), width, height, count: n };
  } finally {
    r.end();
  }
}
