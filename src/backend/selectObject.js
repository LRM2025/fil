/* Select in the image editor (ImageEditor.jsx): the object under a click,
   found by MediaPipe's interactive segmenter (its "magic touch" model, the
   one published; MediaPipe 1.0's InteractiveSegmenter wants a newer bundle
   that isn't, so it runs as InteractiveSegmenterLegacy),
   run in this browser on the graphics card. Its code and WebAssembly come
   from jsDelivr (pinned, as video/cutout.js loads its segmenter), its
   model (6 MB) from Google's MediaPipe models, the first time Select is
   used. Nothing leaves the browser, and it's free. The picture is read at
   most PICK_SIDE a side; what's found is a soft-edged mask of the object
   (imageTools.js pickAlpha) as a canvas, white where it is. */

import { PICK_SIDE, pickAlpha } from './imageTools.js';

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1';
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';

let ready = null,
  loaded = false;
/** MediaPipe's segmenter, loaded once, for when Select's own model can't run
    here; null when it can't load either. */
function load() {
  if (ready) return ready;
  ready = (async () => {
    const { FilesetResolver, InteractiveSegmenterLegacy } = await import(
      /* @vite-ignore */ `${VISION}/vision_bundle.mjs`
    );
    const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
    const make = (delegate) =>
      InteractiveSegmenterLegacy.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
    const segmenter = await make('GPU').catch(() => make('CPU'));
    loaded = true;
    return segmenter;
  })().catch(() => {
    // Tried again on the next click.
    ready = null;
    return null;
  });
  return ready;
}

/* ---------- Select's own model, in its worker (selectWorker.js) ---------- */

let worker = null,
  asked = 0,
  sam = null,
  reading = null,
  readSrc = null;
const asks = new Map();
/** Asks the worker for something: its answer, or the error it had. */
const ask = (kind, args = {}, transfer = []) =>
  new Promise((done, fail) => {
    const id = ++asked;
    asks.set(id, { done, fail });
    worker.postMessage({ id, kind, ...args }, transfer);
  });
/** Whether the model can run here, loading it the first time. */
function samReady() {
  sam ||= (async () => {
    worker = new Worker(new URL('./selectWorker.js', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = ({ data: { id, answer, error } }) => {
      const a = asks.get(id);
      asks.delete(id);
      if (error) a?.fail(new Error(error));
      else a?.done(answer);
    };
    worker.onerror = () => {
      sam = Promise.resolve(false);
      for (const a of asks.values())
        a.fail(new Error('Select’s worker stopped.'));
      asks.clear();
    };
    await ask('load');
    return true;
  })().catch(() => false);
  return sam;
}
/** Has the worker read picture `src`, once. */
function samRead(src) {
  if (reading?.src === src) return reading.done;
  const done = (async () => {
    const picture = await pictureOf(src);
    const { width: w, height: h } = picture;
    const { data } = picture.getContext('2d').getImageData(0, 0, w, h);
    await ask('read', { src, data: data.buffer, w, h }, [data.buffer]);
    readSrc = src;
  })();
  reading = { src, done };
  done.catch(() => {
    if (reading?.src === src) reading = null;
  });
  return done;
}
/** Whether a click on picture `src` finds its object at once. */
export const selectLoaded = (src) => readSrc === src;
/** Starts Select on picture `src`, so the first click is quicker. */
export const warmSelect = (src) =>
  void samReady()
    .then((ok) => (ok ? samRead(src) : load()))
    .catch(() => {});
/** Alpha `alpha` (0–255) as a mask canvas, white where the object is. */
function maskOf(alpha, w, h) {
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const data = new ImageData(w, h);
  for (let k = 0; k < w * h; k++) {
    data.data[k * 4] = data.data[k * 4 + 1] = data.data[k * 4 + 2] = 255;
    data.data[k * 4 + 3] = alpha[k];
  }
  mask.getContext('2d').putImageData(data, 0, 0);
  return mask;
}

// The last picture read, as Select reads it.
let read = { src: null, canvas: null };
/** Picture `src` at most PICK_SIDE a side, read once for every click on it. */
async function pictureOf(src) {
  if (read.src === src) return read.canvas;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const k = Math.min(
    1,
    PICK_SIDE / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  read = { src, canvas };
  return canvas;
}

/** The object at (`x`, `y`) of picture `src`, `nat` pixels in size: {
    mask (a canvas, white where the object is), box (in the picture's
    pixels), levels (each size of it found, smallest first), level (which
    this is) }, or null when nothing's there. Throws when Select can't run
    in this browser. */
export async function selectAt(src, [x, y], nat) {
  const [W, H] = nat;
  if (await samReady()) {
    try {
      await samRead(src);
      const { levels, best, w, h } = await ask('at', {
        src,
        x: x / W,
        y: y / H,
      });
      if (!levels.length) return null;
      const list = levels.map(({ alpha, box }) => ({
        mask: maskOf(alpha, w, h),
        box: {
          x: (box.x * W) / w,
          y: (box.y * H) / h,
          w: (box.w * W) / w,
          h: (box.h * H) / h,
        },
      }));
      return { ...list[best], levels: list, level: best };
    } catch (e) {
      // Another picture read meanwhile is no reason to give up on the model.
      if (!/hasn’t been read/.test(e.message)) sam = Promise.resolve(false);
    }
  }
  return touchAt(src, [x, y], nat);
}
/** The same, by MediaPipe's segmenter, with one size. */
async function touchAt(src, [x, y], nat) {
  const [segmenter, picture] = await Promise.all([load(), pictureOf(src)]);
  if (!segmenter) throw new Error('Select couldn’t start in this browser.');
  const [W, H] = nat;
  return new Promise((done, fail) => {
    try {
      segmenter.segment(
        picture,
        { keypoint: { x: x / W, y: y / H } },
        (result) => {
          const list = result.confidenceMasks || [];
          const w = list[0]?.width || picture.width,
            h = list[0]?.height || picture.height;
          // The masks last only as long as this call.
          const masks = list.map((m) => m.getAsFloat32Array().slice());
          const found = pickAlpha(masks, w, h, [(x / W) * w, (y / H) * h]);
          if (!found) return done(null);
          const mask = maskOf(found.alpha, w, h);
          const sx = W / w,
            sy = H / h;
          done({
            mask,
            box: {
              x: found.box.x * sx,
              y: found.box.y * sy,
              w: found.box.w * sx,
              h: found.box.h * sy,
            },
          });
        },
      );
    } catch (e) {
      fail(e);
    }
  });
}
