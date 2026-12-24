import { claude } from './anthropic.js';
import sharp from 'sharp';
import { sheetCheck, sheetWords } from '../src/backend/model3d/sheetCheck.js';

/* Before Tripo models a reference image, Claude Sonnet 5.5 looks at it and
   picks how to feed it. Tripo reconstructs everything in an image as one
   object, so a clean single figure goes straight in (cropped to it); a clean
   turnaround's full-body views are cropped and sent together as a multiview;
   and anything else (a painted scene, an action pose, a cropped figure, a
   crowd, a sheet with detail panels or props) is first redrawn as one clean,
   whole figure. The review before a run (server/review.js) judges by the
   same standard and offers that redraw to the user first. */

// A sheet's pixels are measured at this size (sheetCheck.js).
const MEASURE_PX = 900;
/** What's measured on `image` (a picture's bytes) before 3D is made from
    it (sheetCheck.js): its views, which way each profile faces, and what
    would go wrong (views joined, cut off, at different sizes, two profiles
    facing one way, a shadow under the feet, arms against the body). Exact
    and free; { words, problems }, or null when it can't be read. */
export async function sheetFacts(image) {
  try {
    const { data, info } = await sharp(image)
      .rotate()
      .resize(MEASURE_PX, MEASURE_PX, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const c = sheetCheck(
      new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
      info.width,
      info.height,
    );
    return { words: sheetWords(c), problems: c.problems, views: c.views };
  } catch {
    return null;
  }
}

/** What Tripo needs from an image, shared with the review before a run. */
export const TRIPO_INPUT = `Tripo reconstructs everything it sees as a single object, so it works best from one subject, shown whole, on a plain background, in a neutral pose, with nothing cropped or hidden. Backgrounds, extra figures, close-ups, detail panels, text, colour swatches and loose props all end up fused into the model.`;

// What any image made for Tripo asks for, whatever its layout: light Tripo
// won't bake in, a face it can read, and the design kept exactly.
const MADE_FOR_TRIPO = `A plain light grey background, flat, even, diffuse light from the front, no cast shadows, nothing cropped, no text, labels, panels or other figures. Tripo bakes whatever light and shine it sees into the model's surfaces, so ask for matte skin and hair with no dramatic, coloured or rim light and no glossy highlights. For a character, the face decides how the model looks: ask for the same face, clear and in sharp focus, with a calm expression, the eyes looking at the viewer in the front view, and the hair falling behind the shoulders or away from the face so that no strands cross it. It keeps the design exactly, naming the specific details to keep: the face (its shape, eyes, brows, nose, lips, skin tone and age), hair colour and length, costume or armour, colours, materials, markings, proportions, and held items that belong to the design (a weapon can hang at the side or sit in its sheath).`;

/** How to ask an image model for the clean single figure Tripo needs. */
export const PREPARE_GUIDE = `The prompt asks for the main subject of the reference (or the one the user's prompt names) as a single, centred, full-body figure filling the frame from top to bottom: for a character, standing facing the viewer in a relaxed A-pose with the arms slightly away from the body; for an object or creature, a clear three-quarter view of its whole shape. ${MADE_FOR_TRIPO} Three to five sentences.`;

/** How to ask for a clean turnaround, which Tripo models from every side
    (plannedSubmit crops its views into a multiview). */
export const TURNAROUND_GUIDE = `The prompt asks for a clean turnaround sheet of the main subject of the reference (or the one the user's prompt names): exactly three full-body views side by side, front, side profile and back, left to right, of the same subject at the same scale and in the same pose (for a character, a relaxed A-pose with the arms slightly away from the body), standing on one shared baseline, evenly spaced with clear empty space between and around the views, each whole from top to bottom. Nothing else is on the sheet: no close-ups, detail panels, colour swatches, props drawn on their own, text or labels. ${MADE_FOR_TRIPO} Four to six sentences.`;

/** When a sheet's views can go to Tripo as they are. Generated sheets often
    fail this, and a multiview from them fuses panels and props into the
    model, so anything less is redrawn. */
export const CLEAN_SHEET = `A clean turnaround shows nothing but full-body views of the one subject (front, side, back), all at the same scale and in the same pose, standing side by side on one baseline with clear space around each, on a plain background. Detail panels, close-ups, faces, colour swatches, props or weapons drawn on their own, text and labels anywhere on the sheet, views at different sizes or in different poses, or anything touching or overlapping a view make it unclean.`;

/* A gear up's check (model3dRepaint.js remakePrompt: "…, wearing …, made
   as one character"): Sonnet checks every reference before a Tripo run and
   it's made again until it's right. A
   picture that misses the gear, closes a helmet over the face, draws a cape
   as a solid shell or puts something in the hands is redrawn ("prepare",
   in the planned price) before Tripo models it. */
export const GEAR_CHECK = `When the user's prompt says the subject is "wearing" gear and is "made as one character", the route is also a check that the image shows that gear as said: each piece there and as described (its colours and materials), worn as it would be (a helmet or hat on the head at the brow with the face showing under it, armour lying on the body, a cape or cloak hanging from the shoulders as thin cloth), the hands empty and holding nothing, and the subject otherwise unchanged. If any of that is off, choose "prepare" and write the prompt so the redraw shows the gear as the user's prompt says, keeping everything else.`;

const SYSTEM = `You prepare reference images for Tripo, which turns an image into one textured 3D model. ${TRIPO_INPUT}

Look at the reference and the user's prompt, which may be empty or may say which subject to make, and choose one route:

- "ready": one subject, whole (head to feet for a character, every edge for an object), on a plain or simple background, in a pose Tripo can model (standing, A-pose or T-pose for characters). Give its box.
- "views": only for a clean turnaround. ${CLEAN_SHEET} Give the box of each full-body view: "front" faces the viewer, "back" shows their back, and each profile goes in "sides" with the edge of the image the subject's face or front points toward ("left edge" or "right edge"), judged by where the nose, toes or chest point in the picture. A front view is required; give null or an empty list for views the sheet doesn't show. Leave out three-quarter views. If only the front is shown at full body, and the sheet is otherwise clean, use "ready" with its box.
- Measured facts about the image, when the message gives them, are exact (taken from its outline): use them with what you see. A measured problem (views joined or cut off, views at different sizes or not on one line, both profiles facing one way) means it isn't a clean turnaround. A profile's facing by its feet is usually right; when its face points the other way, the sheet contradicts itself: choose "prepare".
- "prepare": anything else, for example a painted or photographed scene, an action or dynamic pose, a subject that is cropped or partly hidden, several different subjects, a character sheet that isn't a clean turnaround, or a sheet without a usable full-body front view. When unsure between "views" and "prepare", choose "prepare".

Boxes give each edge in thousandths of the image: left and right across the width, top and bottom down the height, from 0 to 1000. A box hugs the whole subject, including hair, headwear, weapons it holds and capes, with a small margin, and leaves out neighbouring figures, panels and labels.

${GEAR_CHECK}

Always write the prompt: the prompt for an image model that redraws image[1] as the clean input Tripo needs. It is used for "prepare", and for any route whose boxes turn out unusable. ${PREPARE_GUIDE}

The ratio is the redraw's frame: "9:16" for a standing figure, "3:4" for a stocky one, "1:1" for a compact object or creature, "4:3" or "16:9" for a long one such as a horse or a car.

The note tells the user in one short sentence what you did, for example "Used the sheet's front, side and back views." or "Redrew her standing in an A-pose on a plain background first."`;

const BOX = {
  type: 'object',
  properties: {
    left: { type: 'number' },
    top: { type: 'number' },
    right: { type: 'number' },
    bottom: { type: 'number' },
  },
  required: ['left', 'top', 'right', 'bottom'],
  additionalProperties: false,
};
const maybe = (schema) => ({ anyOf: [schema, { type: 'null' }] });
const VIEWS = ['front', 'left', 'back', 'right'];
const SIDE = {
  type: 'object',
  properties: {
    box: BOX,
    faces: { type: 'string', enum: ['left edge', 'right edge'] },
  },
  required: ['box', 'faces'],
  additionalProperties: false,
};
// Frames the redraw can take; a standing figure is the common case.
const RATIOS = ['9:16', '3:4', '1:1', '4:3', '16:9'];
const SCHEMA = {
  type: 'object',
  properties: {
    subject: {
      type: 'string',
      description:
        'What will be modelled, in a few words, for example "armoured knight in a red cape".',
    },
    route: { type: 'string', enum: ['ready', 'views', 'prepare'] },
    box: maybe(BOX),
    views: {
      type: 'object',
      properties: {
        front: maybe(BOX),
        back: maybe(BOX),
        sides: { type: 'array', items: SIDE },
      },
      required: ['front', 'back', 'sides'],
      additionalProperties: false,
    },
    prompt: { type: 'string' },
    ratio: { type: 'string', enum: RATIOS },
    note: { type: 'string' },
  },
  required: ['subject', 'route', 'box', 'views', 'prompt', 'ratio', 'note'],
  additionalProperties: false,
};

// What Claude sees: the reference at most 1568 px on its long edge.
const PLAN_PX = 1568;
// Sonnet 5.5 list prices, USD per million tokens, for what a run costs.
const PRICE = { in: 2, out: 10 };

/** A box in thousandths, as whole pixels of a `w` × `h` image, widened by a
    small margin and kept inside the image. Null when it is unusable. */
export function pixelBox(box, w, h) {
  if (!box) return null;
  const n = (v) => Math.min(1000, Math.max(0, Number(v) || 0)) / 1000;
  let [x0, x1] = [n(box.left) * w, n(box.right) * w].sort((a, b) => a - b);
  let [y0, y1] = [n(box.top) * h, n(box.bottom) * h].sort((a, b) => a - b);
  const pad = Math.max(x1 - x0, y1 - y0) * 0.02;
  x0 = Math.max(0, Math.floor(x0 - pad));
  y0 = Math.max(0, Math.floor(y0 - pad));
  x1 = Math.min(w, Math.ceil(x1 + pad));
  y1 = Math.min(h, Math.ceil(y1 + pad));
  // Too small to model: a stray mark, not a figure.
  if (x1 - x0 < 64 || y1 - y0 < 64) return null;
  return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 };
}

/** The part of `image` (bytes) inside `box` (pixels), as a PNG. */
export const cropTo = (image, box) =>
  sharp(image).extract(box).png().toBuffer();

// How much taller one view may be than another on a clean sheet, and how
// far two views' boxes (each with its own small margin) may overlap.
const VIEW_SPREAD = 1.15;
const VIEW_OVERLAP = 0.1;
/** Whether a sheet's views (boxes in thousandths of a `w` × `h` image) look
    like one turnaround: about the same height, and none running into
    another. */
export function evenViews(boxes, w, h) {
  const r = boxes.map((b) => {
    const [x0, x1] = [b.left * w, b.right * w].sort((p, q) => p - q);
    const [y0, y1] = [b.top * h, b.bottom * h].sort((p, q) => p - q);
    return { x0, x1, y0, y1 };
  });
  const hs = r.map((b) => b.y1 - b.y0);
  if (Math.max(...hs) > VIEW_SPREAD * Math.min(...hs)) return false;
  const apart = (a, b) =>
    Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) <
      VIEW_OVERLAP * Math.min(a.x1 - a.x0, b.x1 - b.x0) ||
    Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) <
      VIEW_OVERLAP * Math.min(a.y1 - a.y0, b.y1 - b.y0);
  return r.every((a, i) => r.slice(i + 1).every((b) => apart(a, b)));
}

/** Claude's answer as a plan for an image of `w` × `h` pixels: boxes in
    pixels, profiles named by the side of the subject they show, and a route
    that the boxes can actually support. */
export function resolvePlan(out, w, h) {
  // Tripo names profiles by the side of the subject they show: one facing the
  // image's left edge shows the subject's own left side.
  const sides = {};
  for (const s of out.views?.sides || []) {
    const v = s.faces === 'left edge' ? 'left' : 'right';
    sides[v] ||= s.box;
  }
  const raw = { front: out.views?.front, back: out.views?.back, ...sides };
  const used = VIEWS.filter((v) => pixelBox(raw[v], w, h));
  const views = Object.fromEntries(
    used.map((v) => [v, pixelBox(raw[v], w, h)]),
  );
  let route = out.route;
  // A sheet needs a front view and one more; otherwise treat what's there.
  if (route === 'views' && !(views.front && used.length > 1))
    route = views.front ? 'ready' : 'prepare';
  // Views at different sizes, or boxes that run into each other, carry
  // panels and props into the model: redraw instead.
  if (
    route === 'views' &&
    !evenViews(
      used.map((v) => raw[v]),
      w / 1000,
      h / 1000,
    )
  )
    route = 'prepare';
  const redraw = String(out.prompt || '')
    .trim()
    .slice(0, 2000);
  const box = pixelBox(out.box, w, h) || views.front || null;
  if (route === 'ready' && !box) route = 'prepare';
  // Without a redraw prompt, the subject (or the whole reference) goes in.
  if (route === 'prepare' && !redraw) route = 'ready';
  return {
    subject: String(out.subject || '').slice(0, 120),
    route,
    box: route === 'ready' ? box : null,
    views: route === 'views' ? views : null,
    prompt: route === 'prepare' ? redraw : '',
    ratio:
      route === 'prepare'
        ? RATIOS.includes(out.ratio)
          ? out.ratio
          : '9:16'
        : null,
    note: String(out.note || '').slice(0, 200),
    size: [w, h],
  };
}

/** How to feed `image` (bytes) to Tripo, given the node's `prompt`. Returns
    { subject, route, box, views, prompt, ratio, note, size: [w, h], usage }, with
    boxes in pixels of the original image. */
export async function plan3d({ image, prompt = '' }) {
  const client = claude({ timeout: 90000, maxRetries: 1 }, '3d-views');
  const meta = await sharp(image).metadata();
  const w = meta.width,
    h = meta.height;
  if (!w || !h) throw new Error('The reference image could not be read.');
  const measured = await sheetFacts(image);
  const shown = await sharp(image)
    .rotate()
    .resize(PLAN_PX, PLAN_PX, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 88 })
    .toBuffer();
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 8000,
    // Boxes need care; the judgement itself is quick.
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: shown.toString('base64'),
            },
          },
          {
            type: 'text',
            text: [
              measured &&
                `Measured on the image (exact, from its outline): ${measured.words}`,
              prompt.trim()
                ? `The user's prompt:\n${prompt.trim()}`
                : 'The user gave no prompt.',
            ]
              .filter(Boolean)
              .join('\n\n'),
          },
        ],
      },
    ],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(
      new Error('Claude declined to prepare this reference for 3D.'),
      { status: 400 },
    );
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  const out = JSON.parse(text);
  const u = message.usage || {};
  const usd =
    ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25) *
      (PRICE.in / 1e6) +
    (u.cache_read_input_tokens || 0) * (PRICE.in / 10 / 1e6) +
    (u.output_tokens || 0) * (PRICE.out / 1e6);
  return {
    ...resolvePlan(out, w, h),
    usage: {
      input: u.input_tokens || 0,
      output: u.output_tokens || 0,
      usd: Math.round(usd * 1e6) / 1e6,
    },
  };
}
