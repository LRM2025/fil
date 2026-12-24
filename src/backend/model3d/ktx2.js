import {
  getTextureColorSpace,
  listTextureSlots,
} from '@gltf-transform/functions';
import encoderWasm from '../../../node_modules/ktx2-encoder/dist/basis/basis_encoder.wasm?url';
import {
  KTX2_MOST,
  KTX2_SMALLEST,
  ktx2Mode,
  ktx2Most,
  ktx2Options,
  ktx2Size,
} from './ktx2Kinds.js';

/* KTX2 textures (Basis Universal, glTF's KHR_texture_basisu) in the files
   pages load: For the web and Export › Code (exports.js). A KTX2 texture stays
   compressed on the GPU, transcoded as it loads into what the GPU reads (ASTC
   or ETC2 on a phone, BC on a computer: three's KTX2Loader, filScene.js), so a
   2048 px map takes 3 to 6 MB of its memory with its mipmaps, where a JPEG's,
   PNG's or WebP's pixels take about 21: on a phone, what keeps a heavy scene
   from being dropped by the browser.

   Normal maps go as UASTC (light shows their fine detail), every other map
   as ETC1S (small files, a little soft); each with its mipmaps, a power of
   two across, at most `most` (2048 px; a normal map 1024) on a side. Maps under 512 px stay
   as they are: they'd save little, and ETC1S's 4 × 4 blocks smudge a
   palette's swatches. Encoded in the browser by Basis Universal's own
   encoder compiled to WebAssembly (ktx2-encoder), in a worker, so Safari's
   file is Chrome's. Which way and how large: ktx2Kinds.js. */

/** Texture file `bytes` (a JPEG, PNG or WebP, `type`) as RGBA pixels at
    ktx2Size's size, as it's stored (no colour conversion, not
    premultiplied: a normal map's numbers stay its own); null when it's
    smaller than KTX2_SMALLEST across. */
async function pixelsOf(bytes, type, most) {
  const bitmap = await createImageBitmap(new Blob([bytes], { type }), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  try {
    if (Math.max(bitmap.width, bitmap.height) < KTX2_SMALLEST) return null;
    const [width, height] = ktx2Size(bitmap.width, bitmap.height, most);
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, width, height);
    return {
      width,
      height,
      data: new Uint8Array(g.getImageData(0, 0, width, height).data.buffer),
    };
  } finally {
    bitmap.close?.();
  }
}

/* The encoders: up to two at once where the machine has the cores (an
   encode takes seconds, and each holds the memory a map takes), each in
   a worker of its own, closed once the file's made; on the page itself
   where a module worker can't start. */
const ENCODERS = () =>
  Math.max(
    1,
    Math.min(
      2,
      Math.floor((globalThis.navigator?.hardwareConcurrency || 2) / 2),
    ),
  );
function encoder() {
  let worker = null;
  let seq = 0;
  const waiting = new Map();
  const start = () => {
    try {
      worker = new Worker(new URL('./ktx2Worker.js', import.meta.url), {
        type: 'module',
      });
    } catch {
      return (worker = false);
    }
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      if (!w) return;
      waiting.delete(data.id);
      data.ok ? w.done(data.bytes) : w.fail(new Error(data.error));
    };
    worker.onerror = (e) => {
      for (const w of waiting.values())
        w.fail(new Error(e.message || 'The KTX2 encoder stopped.'));
      waiting.clear();
      worker.terminate();
      worker = false;
    };
    return worker;
  };
  return {
    encode(job) {
      if (worker === null) start();
      if (!worker) return onPage(job);
      const id = ++seq;
      return new Promise((done, fail) => {
        waiting.set(id, { done, fail });
        worker.postMessage({ id, wasmUrl: encoderWasm, ...job }, [
          job.data.buffer,
        ]);
      });
    },
    close: () => worker && worker.terminate(),
  };
}
async function onPage({ width, height, data, options }) {
  const { encodeToKTX2 } = await import('ktx2-encoder');
  return encodeToKTX2(data, {
    ...options,
    wasmUrl: encoderWasm,
    imageDecoder: async () => ({ width, height, data }),
  });
}

/** Each of glTF-Transform document `doc`'s textures large enough to be
    worth it written again as KTX2 (see above). `onStep(done, of)` as each
    is. How many were. */
export async function ktx2Textures(doc, { most = KTX2_MOST, onStep } = {}) {
  const all = doc.getRoot().listTextures();
  const lanes = Array.from(
    { length: Math.min(ENCODERS(), all.length) },
    encoder,
  );
  let next = 0;
  let done = 0;
  let n = 0;
  const one = async (t, enc) => {
    const type = t.getMimeType();
    const was = t.getImage();
    if (!was || !/^image\/(jpeg|png|webp)$/.test(type)) return;
    try {
      const mode = ktx2Mode(
        listTextureSlots(t),
        getTextureColorSpace(t) === 'srgb',
      );
      const px = await pixelsOf(was, type, ktx2Most(mode, most));
      if (!px) return;
      const bytes = await enc.encode({ ...px, options: ktx2Options(mode) });
      if (!bytes?.byteLength) return;
      t.setImage(new Uint8Array(bytes)).setMimeType('image/ktx2');
      if (t.getURI()) t.setURI(t.getURI().replace(/\.\w+$/, '.ktx2'));
      n++;
    } catch (e) {
      // This one stays as it was.
      console.warn('A texture stays as it was (KTX2):', e?.message || e);
    }
  };
  try {
    await Promise.all(
      lanes.map(async (enc) => {
        while (next < all.length) {
          await one(all[next++], enc);
          onStep?.(++done, all.length);
        }
      }),
    );
  } finally {
    for (const enc of lanes) enc.close();
  }
  return n;
}
