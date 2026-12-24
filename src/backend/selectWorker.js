/* Select's model, off the page's thread so the editor keeps moving while it
   reads a picture: SlimSAM, a small Segment Anything, through Transformers.js.
   It reads a picture once (a second or two on a graphics card, about five on
   the processor), then answers each click in a fifth of a second with up to
   three sizes of what's there. Nothing leaves the browser; the model and its
   runtime are fetched once and the browser keeps them. */

import { levelsOf } from './selectMasks.js';

const TRANSFORMERS =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5';
const MODEL = 'Xenova/slimsam-77-uniform';

let T = null,
  model = null,
  processor = null,
  started = null,
  read = null;

/** The model, on the graphics card where there is one: it only reads the
    picture there, as answering a click is quicker on the processor. */
function load() {
  started ||= (async () => {
    T = await import(/* @vite-ignore */ TRANSFORMERS);
    T.env.allowLocalModels = false;
    processor = await T.AutoProcessor.from_pretrained(MODEL);
    const card = await self.navigator?.gpu
      ?.requestAdapter?.()
      .catch(() => null);
    if (card)
      model = await T.SamModel.from_pretrained(MODEL, {
        dtype: { vision_encoder: 'fp32', prompt_encoder_mask_decoder: 'q8' },
        device: {
          vision_encoder: 'webgpu',
          prompt_encoder_mask_decoder: 'wasm',
        },
      }).catch(() => null);
    model ||= await T.SamModel.from_pretrained(MODEL, {
      dtype: 'q8',
      device: 'wasm',
    });
  })().catch((e) => {
    started = null;
    throw e;
  });
  return started;
}

/** Reads a picture (RGBA, `w` × `h`), once. */
async function readPicture({ src, data, w, h }) {
  await load();
  const pixels = new Uint8ClampedArray(data);
  const inputs = await processor(new T.RawImage(pixels, w, h, 4).rgb());
  read = {
    src,
    pixels,
    inputs,
    embeddings: await model.get_image_embeddings(inputs),
  };
}

/** What's at (`x`, `y`), as shares of the picture. */
async function at({ src, x, y }) {
  if (read?.src !== src) throw new Error('That picture hasn’t been read.');
  const { pixels, inputs, embeddings } = read;
  const [rh, rw] = inputs.reshaped_input_sizes[0];
  const out = await model({
    ...embeddings,
    input_points: new T.Tensor('float32', [x * rw, y * rh], [1, 1, 1, 2]),
    input_labels: new T.Tensor('int64', [1n], [1, 1, 1]),
  });
  const [sized] = await processor.post_process_masks(
    out.pred_masks,
    inputs.original_sizes,
    inputs.reshaped_input_sizes,
    {
      binarize: false,
    },
  );
  const h = sized.dims.at(-2),
    w = sized.dims.at(-1),
    count = sized.data.length / (w * h);
  const logits = Array.from({ length: count }, (_, i) =>
    sized.data.subarray(i * w * h, (i + 1) * w * h),
  );
  const { levels, best } = levelsOf(
    logits,
    [...out.iou_scores.data],
    pixels,
    w,
    h,
    [x * w, y * h],
  );
  return { levels, best, w, h, transfer: levels.map((l) => l.alpha.buffer) };
}

const JOBS = { load, read: readPicture, at };
self.onmessage = async ({ data: { id, kind, ...args } }) => {
  try {
    const { transfer = [], ...answer } = (await JOBS[kind](args)) || {};
    self.postMessage({ id, answer }, transfer);
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
