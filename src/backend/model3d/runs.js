/* The 3D editor's paid runs (server/model3d.js runs them on Tripo, as
   ordinary runs the studio polls and saves): what each makes, and its price in
   cents (a Tripo credit is one), so the price on the button is the one the
   server holds. The model a run makes lands in the library; the editor puts it
   in the scene.

   split    the part (or the whole model) split into parts: Tripo's
            semantic segmentation (v2), 40.
   texture  the part painted anew from words, its shape kept: Tripo's
            texture model (v3.5, detailed), 20.
   part     the part made again: its picture redrawn as described (Banana
            Pro on Tripo, 15), then modelled from that (Tripo 3.1, 30, and
            10 for the detailed texture), 55.
   create   a new object from words (Tripo 3.1, 20, and 10 detailed), 30.
   picture  a new object from a picture (Tripo 3.1 image to model, 20, and
            10 detailed), 30.

   Motion runs are Meshy's (its credits held at 2¢, MESHY_CREDIT_USD), on a
   humanoid it rigs (5) unless it has rigged this one lately (a rig lives
   three days; the editor keeps its ID in the model's file):
   animate  library motions (Idle, Casual Walk, Run 2, Regular Jump…), 3
            each.
   motion   a motion from words: Text to Motion (prime, 10), put on the
            rig (3).

   repaint  the model's own texture painted in a style (Anime, Stylised
            game, Photoreal), its shape, rig and motions kept: Nano Banana
            2.1 restyles a sheet of it from four sides at 4K (held at its
            price for one picture, settled on what Google reports), and the
            editor paints it back through its UVs (repaint.js).
   remake   the model made again in a style, its proportions too (an anime
            face, a chibi build), in two runs the editor chains after one
            ask: `turnaround`, Nano Banana redrawing the sheet as a clean
            turnaround in the style (13), then `remake`, Tripo 3.1 modelling
            it from that as a canvas's 3D run does (planned by Claude, a
            multiview from its views, detailed texture) and rigging it (82),
            with Tripo's four motions (122) when it has none of its own to
            bring over.
   brush    the magic brush: an area painted on the model redrawn as
            described, everything else and its shape, rig and motions kept:
            Nano Banana redraws the four-side sheet with a second picture
            marking the area, and the editor paints it back into that area
            alone (repaint.js), at its price for one picture from two.

   Tripo's tools for a model that's going somewhere else:
   retopo   retopology: the part (or the whole model) made again as a clean
            mesh of quads or triangles at a polycount, its textures baked
            onto it (mesh/decimate v3.0), 40 for quads, 35 for triangles.
   upscale  its textures made again sharper, HD (detailed) 20 or 8K Ultra
            (extreme) 30, from four renders of it so it keeps its look.
   creature an animal (four legs, wings, a snake's body, fins, six or eight
            legs) rigged by Tripo, which finds its body type, with its walk:
            rig 25, walk 10.
   fbx      the model remeshed in quads as an FBX (models/convert, which
            keeps its skeleton but leaves a sent GLB's motions out): 10 (5
            without quads, which the editor now makes itself, free, with
            every motion: fbx.js). It lands in the library as a file and
            downloads. */
import {
  FBX_PRESETS,
  MESHY_CREDIT_USD,
  NANO_BANANA_USD,
  RETOPO_QUAD_MOST,
  TOOL_CREDITS,
  creditsFor,
  modelFor,
} from '../../../server/models.js';

/** Nano Banana 2.1's price for one 4K picture from `refs` references, thinking
    a medium while, in cents (as the canvas holds it). */
const nanoCredits = (refs = 1) => {
  const p = NANO_BANANA_USD;
  return Math.ceil(
    (p.imageTokens['4k'] * p.image +
      p.thinking.medium * p.text +
      (500 + refs * p.refTokens) * p.input) *
      100 -
      1e-6,
  );
};

// Remake's model, as a canvas's 3D run makes it from a picture.
export const REMAKE_MODEL = modelFor('3d', 'tripo-3.1');
export const REMAKE_SETTINGS = { res: 'detailed', planned: true };
const MESHY = { rig: 5, action: 3, words: 10 };
const meshyCredits = (n) => Math.round(n * MESHY_CREDIT_USD * 100);
export const RUNS = {
  split: {
    credits: TOOL_CREDITS.split,
    label: 'Split into parts',
    model: 'tripo/split',
    input: 'glb',
  },
  texture: {
    credits: TOOL_CREDITS.retexture,
    label: 'Retexture',
    model: 'tripo/texture',
    input: 'glb',
    prompt: true,
  },
  part: {
    credits: 55,
    label: 'Make again',
    model: 'tripo/part',
    input: 'png',
    prompt: true,
  },
  create: {
    credits: 30,
    label: 'Add from words',
    model: 'tripo/create',
    prompt: true,
  },
  picture: {
    credits: 30,
    label: 'Add from a picture',
    model: 'tripo/picture',
    input: 'png',
  },
  animate: {
    label: 'Animate',
    model: 'meshy/editor-animate',
    input: 'glb',
    meshy: true,
  },
  motion: {
    label: 'Motion from words',
    model: 'meshy/editor-motion',
    input: 'glb',
    prompt: true,
    meshy: true,
  },
  // (`style`: it takes one of RESTYLES; `words`: optional ones of yours.)
  repaint: {
    credits: nanoCredits(),
    label: 'Repaint',
    model: 'google/gemini-nano-banana-2.1',
    input: 'png',
    style: true,
    words: true,
  },
  // (`source`: a picture in the library it's made from, the turnaround.)
  // (`gear`: it can be a gear up's, to 'gear' with what it wears as words.)
  turnaround: {
    credits: nanoCredits(),
    label: 'Turnaround',
    model: 'google/gemini-nano-banana-2.1',
    input: 'png',
    style: true,
    words: true,
    gear: true,
  },
  remake: {
    label: 'Remake',
    model: REMAKE_MODEL.endpoint,
    source: true,
    style: true,
    words: true,
    gear: true,
  },
  // (`brush`: Nano Banana from the sheet and its mask, mask.png.)
  brush: {
    credits: nanoCredits(2),
    label: 'Magic brush',
    model: 'google/gemini-nano-banana-2.1',
    input: 'png',
    prompt: true,
    brush: true,
  },
  // (Their own settings: `quad` and `faces`; `quality`; `preset` and `quad`.)
  retopo: {
    credits: TOOL_CREDITS.retopo.quad,
    label: 'Retopology',
    model: 'tripo/retopo',
    input: 'glb',
  },
  upscale: {
    credits: TOOL_CREDITS.upscale.hd,
    label: 'Upscale textures',
    model: 'tripo/upscale',
    input: 'glb',
    views: true,
  },
  creature: {
    credits: 35,
    label: 'Rig an animal',
    model: 'tripo/creature',
    input: 'glb',
  },
  fbx: {
    credits: TOOL_CREDITS.fbx.keep,
    label: 'FBX',
    model: 'tripo/convert',
    input: 'glb',
    file: true,
  },
};
// Retopology's polycounts (mesh/decimate v3.0: quads up to 10,000, triangles
// up to 20,000), null for Tripo's own choice, and its price by mesh. (The
// prices are server/models.js TOOL_CREDITS, which a canvas node's run holds too.)
export const RETOPO_FACES = {
  auto: null,
  2000: 2000,
  5000: 5000,
  10000: 10000,
  20000: 20000,
};
export const RETOPO_CREDITS = TOOL_CREDITS.retopo;
export { RETOPO_QUAD_MOST };
// Upscale's two qualities, as Tripo names them and prices them.
export const UPSCALES = {
  hd: { label: 'HD', quality: 'detailed', credits: TOOL_CREDITS.upscale.hd },
  ultra: {
    label: '8K Ultra',
    quality: 'extreme',
    credits: TOOL_CREDITS.upscale.ultra,
  },
};
// An FBX's presets (models/convert's fbx_preset), for where it's going.
export { FBX_PRESETS };
// Format Convert's basic and advanced prices: quads are advanced.
export const FBX_CREDITS = {
  plain: TOOL_CREDITS.fbx.keep,
  quad: TOOL_CREDITS.fbx.quad,
};
// The four renders an upscale keeps its look from, as Tripo names them.
export const UPSCALE_VIEWS = ['front', 'left', 'back', 'right'];
// Each run's mark on its button and the agent's card.
export const RUN_ICONS = {
  split: 'scissors',
  texture: 'palette',
  repaint: 'palette',
  brush: 'palette',
  retopo: 'mesh',
  upscale: 'sparkle',
  creature: 'steps',
  fbx: 'download',
};
/** A run's settings in words, for the agent's card ("Quads, 5,000 faces"). */
export function runDetail(o) {
  if (o.kind === 'retopo')
    return `${o.quad ? 'Quads' : 'Triangles'}, ${o.faces ? `${Number(o.faces).toLocaleString('en-US')} faces` : 'the polycount Tripo chooses'}`;
  if (o.kind === 'upscale') return (UPSCALES[o.quality] || UPSCALES.hd).label;
  if (o.kind === 'fbx')
    return `For ${FBX_PRESETS[o.preset] || FBX_PRESETS.blender}${o.quad ? ', quads' : ''}`;
  if (o.kind === 'creature') return 'Rigged with its walk';
  if (o.kind === 'brush') return o.part ? '' : 'The painted area';
  return '';
}
// The styles a repaint paints in (server/model3dRepaint.js words them).
export const REPAINT_STYLES = {
  anime: 'Anime',
  game: 'Stylised game',
  photo: 'Photoreal',
};
/** A whole remake, as asked: its turnaround and its model, rigged, with
    Tripo's motions unless `rigging` is 'rig'. */
export const remakeCredits = (rigging = 'animate') =>
  RUNS.turnaround.credits + runCredits('remake', { rigging });
export const RESTYLE_WORDS_MAX = 400;
/* Gear up (the agent's gear_up): a remake to 'gear', the character made
   again wearing what's asked, rigged in its place with its own motions
   brought over, then each thing it holds made from words (create) and put
   in its hand. One price for all of it, asked once. */
export const GEAR_UP = 'gear';
// At most two held things (a hand each), what's worn and each held thing's
// words at most RESTYLE_WORDS_MAX and RUN_PROMPT_MAX long.
export const GEAR_HOLDS_MAX = 2;
/** A gear up's whole price: its turnaround, its model rigged (with Tripo's
    motions only when it has none of its own), and each held thing. */
export const gearUpCredits = (holds = 0, rigging = 'rig') =>
  remakeCredits(rigging) + holds * RUNS.create.credits;
/** A run's price in cents: `actions` (Animate's library motions) and `rigged`
    (Meshy still has a rig of this character) set a motion run's. */
export function runCredits(
  kind,
  {
    actions = [],
    rigged = false,
    rigging = 'animate',
    quad = false,
    quality = 'hd',
  } = {},
) {
  const spec = RUNS[kind];
  if (kind === 'remake')
    return creditsFor(REMAKE_MODEL, {
      ...REMAKE_SETTINGS,
      rigging: rigging === 'rig' ? 'rig' : 'animate',
    });
  if (kind === 'retopo') return quad ? RETOPO_CREDITS.quad : RETOPO_CREDITS.tri;
  if (kind === 'upscale') return (UPSCALES[quality] || UPSCALES.hd).credits;
  if (kind === 'fbx') return quad ? FBX_CREDITS.quad : FBX_CREDITS.plain;
  if (!spec?.meshy) return spec?.credits ?? 0;
  const rig = rigged ? 0 : MESHY.rig;
  return meshyCredits(
    rig +
      (kind === 'animate'
        ? MESHY.action * actions.length
        : MESHY.words + MESHY.action),
  );
}
// Motions: at most ten library motions a run (Meshy's), and a motion from
// words 2 to 10 seconds long in half seconds, its words at most 400
// characters (Meshy's limits).
export const MAX_RUN_ACTIONS = 10;
export const MOTION_WORDS_MAX = 400;
export const validSeconds = (s) =>
  typeof s === 'number' && s >= 2 && s <= 10 && Number.isInteger(s * 2);
// The four a character needs to play (Meshy's library): Idle, Casual Walk,
// Run 2 and Regular Jump.
export const PLAY_ACTIONS = [0, 613, 14, 466];
export const RUN_KINDS = Object.keys(RUNS);
// What a run's words can be, as Tripo takes them.
export const RUN_PROMPT_MAX = 1000;
// A file the editor sends a run: a part as a GLB (Tripo reads up to 150
// MB), or a picture of it.
export const RUN_GLB_MAX = 150 * 1024 * 1024;
export const RUN_PNG_MAX = 8 * 1024 * 1024;

export const SEND_NAMES = [
  'edit.glb',
  'edit.png',
  'part.glb',
  'part.png',
  'mask.png',
  ...['front', 'left', 'back', 'right'].map((v) => `view-${v}.png`),
];
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** Whether `path` is one the editor sent, in workspace `ws`, named `name`. */
export const isSendPath = (path, ws, names = SEND_NAMES) =>
  typeof path === 'string' &&
  new RegExp(
    `^${UUID}/${UUID}/(${names.map((n) => n.replace('.', '\\.')).join('|')})$`,
  ).test(path) &&
  path.split('/')[0] === ws;
