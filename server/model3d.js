import { hasKey, missingKey } from './keys.js';
import { money } from '../src/data/money.js';
import { timingSafeEqual } from 'node:crypto';
import { agentRunSig } from './agentRunSig.js';
import { claude } from './anthropic.js';
import { take, uuid, updateJob, stashFor, STORE_MAX } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { generationFingerprint, makeQuote, checkQuote } from './billing.js';
import { tripo, chainSubmit } from './tripo.js';
import { chainId, tripoTexture, meshyRigLive } from './models.js';
import { meshyRigSubmit, meshyMotionSubmit } from './meshy.js';
import { MOTIONS as LIBRARY } from '../src/data/meshyMotions.js';
import { readGlb } from './glb.js';
import { safeOutputUrl } from './higgsfield.js';
import { GEAR_AIMS, GEAR_KINDS, GEAR_SLOTS } from './gearPlan.js';
import {
  agentLookPatch,
  VIEW_MODES,
  wrapAngle,
} from '../src/backend/model3d/look.js';
import { FINISHES, PHYSICAL } from '../src/backend/model3d/finishes.js';
import {
  agentPartShader,
  SHADER_OBJECTS,
} from '../src/backend/model3d/shaderKinds.js';
import {
  agentLayer,
  LAYER_PRESETS,
} from '../src/backend/model3d/layerKinds.js';
import { EXPORTS, PRINTERS } from '../src/backend/model3d/formats.js';
import { JOINTS } from '../src/backend/model3d/rigBuild.js';
import { HAND_SHAPES } from '../src/backend/model3d/fingers.js';
import { SWING_MOST } from '../src/backend/model3d/springs.js';
import { WEAR_SLOTS } from '../src/backend/model3d/wear.js';
import { BUDGETS } from '../src/backend/model3d/look.js';
import { SIDES as VIEW_SIDES } from '../src/backend/model3d/precise.js';
import { LIMBS, POSES, ROLES } from '../src/backend/model3d/bones.js';
import { EASES, MASKS } from '../src/backend/model3d/motion.js';
import { FRAMES, MOVES } from '../src/backend/model3d/shots.js';
import {
  ALIGN_TO,
  AXES,
  COPIES_MOST,
  normalScatter,
  PART_REF,
  pivotSpot,
  SCATTER,
} from '../src/backend/model3d/arrange.js';
import {
  COMBINE_MODES,
  givenShapeParams,
  SHAPE_KINDS,
  SHAPE_PARAMS,
  SVG_MOST,
  TEXT_MOST,
} from '../src/backend/model3d/shapeKinds.js';
import { BEVEL_MOST, facesPick } from '../src/backend/model3d/editKinds.js';
import {
  ACTION_KINDS,
  ACTIONS_MOST,
  EVENT_KINDS,
  REPEATS,
  STATE_EASES,
  TIMELINE_MODES,
} from '../src/backend/model3d/states.js';
import {
  CHANGE_TESTS,
  DRAG_ALONG,
  DRAG_AXES,
  IF_JOINS,
  normalIfs,
  plainValue,
  SET_HOWS,
  VAR_KINDS,
  varName,
} from '../src/backend/model3d/logic.js';
import {
  TEXT_BY,
  TEXT_ORDERS,
  TEXT_PLAYS,
  TEXT_STYLES,
} from '../src/backend/model3d/textKinds.js';
import {
  VIDEO_FITS,
  VIDEO_MODES,
  VIDEO_PLAYS,
  VIDEO_TURNS,
  VIDEO_WRAPS,
} from '../src/backend/model3d/videoKinds.js';
import {
  agentParticles,
  PARTICLE_MODES,
  PARTICLE_PRESETS,
} from '../src/backend/model3d/particleKinds.js';
import { WEB_WIDTHS, webUrl } from '../src/backend/model3d/webKinds.js';
import {
  agentBody,
  PLAYER_CAMERAS,
  PUSH_DIRS,
} from '../src/backend/model3d/physicsKinds.js';
import { normalCurve } from '../src/backend/model3d/curves.js';
import {
  LENGTH as TIMELINE_LENGTH,
  PROPS as TIMELINE_PROPS,
} from '../src/backend/model3d/timeline.js';
import { PRESETS as TIMELINE_PRESETS } from '../src/backend/model3d/timelinePresets.js';

/** The sizes the agent names renders by, as RenderPanel's. */
export const AGENT_SIZES = {
  still: { 1080: 'hd', '2k': 'qhd', '4k': 'uhd' },
  mp4: { 720: 'sd', 1080: 'hd', '4k': 'uhd' },
  gif: { 480: 's', 640: 'm', 800: 'l' },
  webm: { 720: 'sd', 1080: 'hd', '4k': 'uhd' },
};
const sizeKey = (kind, v) =>
  AGENT_SIZES[kind][
    String(v ?? '')
      .toLowerCase()
      .replace(/p$/, '')
  ];
import {
  RUNS,
  RUN_KINDS,
  RUN_PROMPT_MAX,
  RUN_GLB_MAX,
  RUN_PNG_MAX,
  MAX_RUN_ACTIONS,
  MOTION_WORDS_MAX,
  REMAKE_MODEL,
  REMAKE_SETTINGS,
  REPAINT_STYLES,
  RESTYLE_WORDS_MAX,
  GEAR_UP,
  GEAR_HOLDS_MAX,
  FBX_PRESETS,
  RETOPO_FACES,
  RETOPO_QUAD_MOST,
  UPSCALES,
  UPSCALE_VIEWS,
  isSendPath,
  runCredits,
  validSeconds,
} from '../src/backend/model3d/runs.js';
import {
  RESTYLE_MODEL,
  brushPrompt,
  remakePrompt,
  restylePrompt,
} from './model3dRepaint.js';
import { DEFAULT_MOTIONS } from './models.js';

/* The 3D editor's server side (src/backend/model3d, the full view's Edit
   tab for a 3D model):

   - model3dSave: the scene as edited, a GLB the editor put in storage,
     saved free as a new version of the model (a finished run on its node,
     recording the file it was made from, as Design's saves do).
   - model3dAgent: Claude Sonnet 5.5 reads the scene (its parts, their
     places and looks, and a picture of the view) and answers with a reply
     and changes to make (ops), which the editor applies and can undo. A
     helper call, like Ask Claude on a document. Changes that make a new
     model (a part made again, retextured, the model split into parts, an
     object added from words) come back as proposals the editor prices and
     asks about first.
   - model3dIdeas: Sonnet looks at the model (its parts and a picture of
     all of it) and suggests what to ask the agent to make it better, for
     the Agent tab to offer before a thread starts. A helper call too.
   - model3dRun: those runs, on Tripo, priced and held like any run and
     sent as ordinary runs (no node of their own), which the studio polls
     and saves to the library (advance in server/studio.js); the editor
     waits on its run and puts the model it made in the scene. */

const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
const BUCKET = 'library';

/* Saving. */

/** The run that made 3D file `from`, for its model and prompt. */
async function madeBy(admin, from) {
  const made = take(
    await admin
      .from('generation_jobs')
      .select('model,prompt,workspace_id')
      .eq('id', from.storage_path.split('/')[1] || '')
      .maybeSingle(),
  );
  return made?.workspace_id === from.workspace_id ? made : null;
}

/** Saves the editor's GLB (`upload`, a path it sent) as a new version of
    3D file `assetId`, with its picture (`thumb`) when sent; the sent files
    go once it's saved. Or an earlier version (`restore`, its file's id)
    copied as the newest. Returns { job, asset }. */
export async function model3dSave(
  admin,
  scoped,
  user,
  body,
  { saveVersion, newestOnNode, earlierOnNode },
) {
  const ws = body.workspaceId;
  const restoring = body.restore != null;
  if (
    !uuid(ws) ||
    !uuid(body.assetId) ||
    !(body.canvasId == null || uuid(body.canvasId)) ||
    (restoring
      ? !uuid(body.restore) || body.upload != null || body.thumb != null
      : !isSendPath(body.upload, ws, ['edit.glb'])) ||
    !(body.thumb == null || isSendPath(body.thumb, ws, ['edit.png'])) ||
    (body.thumb && body.thumb.split('/')[1] !== body.upload?.split('/')[1]) ||
    (body.note != null &&
      (typeof body.note !== 'string' ||
        !body.note.trim() ||
        body.note.length > 120)) ||
    (body.guard != null && typeof body.guard !== 'boolean') ||
    (body.nodeId != null && !uuid(body.nodeId))
  )
    throw fail('Invalid 3D save.');
  const access = await accessIn(scoped, admin, user, ws);
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  // The caller's token reads the file, so RLS proves access.
  const from = take(
    await scoped
      .from('assets')
      .select(
        'id,kind,name,prompt,model,mime_type,storage_path,workspace_id,archived',
      )
      .eq('id', body.assetId)
      .maybeSingle(),
  );
  if (!from || from.archived || from.workspace_id !== ws || from.kind !== '3d')
    throw fail('That model can’t be saved here.');
  const store = admin.storage.from(BUCKET);
  const made = await madeBy(admin, from);
  const version = (data, extra = {}) =>
    saveVersion(admin, {
      workspaceId: ws,
      user,
      from,
      prefix: restoring ? 'restore' : 'design',
      medium: '3d',
      note: body.note?.trim() || (restoring ? 'Restored' : 'Edited in 3D'),
      model: made?.model || from.model || 'edit/3d',
      prompt: made?.prompt || from.prompt || from.name,
      file: { data, mime: 'model/gltf-binary', name: from.name, ...extra },
      failure: 'The model couldn’t be saved. Try again.',
    });
  if (restoring) {
    // An earlier 3D file of this workspace, read with the caller's token.
    const old = take(
      await scoped
        .from('assets')
        .select('id,kind,storage_path,workspace_id,size_bytes')
        .eq('id', body.restore)
        .maybeSingle(),
    );
    if (
      !old ||
      old.workspace_id !== ws ||
      old.kind !== '3d' ||
      old.size_bytes > STORE_MAX
    )
      throw fail('That version can’t be restored here.');
    const data = Buffer.from(
      await take(await store.download(old.storage_path)).arrayBuffer(),
    );
    return version(data);
  }
  const sent = [body.upload, ...(body.thumb ? [body.thumb] : [])];
  // A newer version's file, for the caller to bring in (it may not have
  // heard of it yet, so its address comes along).
  const withLink = async (file) => ({
    ...file,
    url: take(await store.createSignedUrl(file.storage_path, 600)).signedUrl,
  });
  try {
    // `guard`: only on top of the newest version. A newer one saved from this
    // file, on the node it's saved on (`nodeId`), comes back instead of a save,
    // for the editor to put this person's edits on (ModelEditor.jsx bringIn).
    // A failure here never stands in a save's way.
    const guarded = body.guard === true;
    if (guarded) {
      const newer = await newestOnNode(admin, scoped, ws, from, body.nodeId)
        .then((f) => f && withLink(f))
        .catch(() => null);
      if (newer) return { moved: newer };
    }
    const blob = take(await store.download(body.upload));
    if (blob.size > STORE_MAX)
      throw fail('This model is larger than the library takes (100 MB).');
    const data = Buffer.from(await blob.arrayBuffer());
    try {
      readGlb(data);
    } catch {
      throw fail('That isn’t a GLB model.');
    }
    const thumb = body.thumb
      ? take(await store.createSignedUrl(body.thumb, 600)).signedUrl
      : null;
    const saved = await version(data, thumb ? { thumb } : {});
    // Saved at the same moment as someone else's, from the same version: the
    // later of the two is told, and goes on top of the earlier.
    if (guarded) {
      const behind = await earlierOnNode(
        admin,
        scoped,
        ws,
        from,
        saved.job,
        body.nodeId,
      )
        .then((f) => f && withLink(f))
        .catch(() => null);
      if (behind) return { ...saved, behind };
    }
    return saved;
  } finally {
    await store.remove(sent).catch(() => {});
  }
}

/* The agent. */

export const AGENT_PROMPT_MAX = 2000;
export const AGENT_SCENE_MAX = 60000;
export const AGENT_IMAGE_MAX = 500 * 1024;
export const AGENT_HISTORY_MOST = 8;
export const MODEL3D_AGENT_BODY_MAX =
  AGENT_SCENE_MAX +
  AGENT_IMAGE_MAX +
  AGENT_PROMPT_MAX * (AGENT_HISTORY_MOST + 1) * 2 +
  16 * 1024;
const OPS_MOST = 40;

const vec = { type: 'array', items: { type: 'number' } };
const part = {
  type: 'string',
  description: 'A part’s id, as the scene lists it.',
};
const OP_SCHEMAS = [
  {
    type: 'object',
    properties: {
      op: { const: 'transform' },
      part,
      position: vec,
      rotation: { ...vec, description: 'Degrees about x, y, z.' },
      scale: vec,
      relative: {
        type: 'boolean',
        description:
          'Added to (position, rotation) or multiplied by (scale) what it is now.',
      },
    },
    required: ['op', 'part', 'relative'],
    additionalProperties: false,
  },
  {
    type: 'object',
    properties: {
      op: { const: 'material' },
      part,
      color: { type: 'string', description: '#rrggbb' },
      metalness: { type: 'number' },
      roughness: { type: 'number' },
      emissive: { type: 'string', description: '#rrggbb' },
      emissiveIntensity: { type: 'number' },
      opacity: { type: 'number' },
      removeTexture: {
        type: 'boolean',
        description:
          'Take its texture off, so the colour shows as it is rather than tinting the texture.',
      },
    },
    required: ['op', 'part'],
    additionalProperties: false,
  },
  {
    type: 'object',
    properties: {
      op: { const: 'visibility' },
      part,
      visible: { type: 'boolean' },
    },
    required: ['op', 'part', 'visible'],
    additionalProperties: false,
  },
  {
    type: 'object',
    properties: { op: { const: 'rename' }, part, name: { type: 'string' } },
    required: ['op', 'part', 'name'],
    additionalProperties: false,
  },
  {
    type: 'object',
    properties: { op: { const: 'delete' }, part },
    required: ['op', 'part'],
    additionalProperties: false,
  },
  {
    type: 'object',
    properties: { op: { const: 'duplicate' }, part, offset: vec },
    required: ['op', 'part'],
    additionalProperties: false,
  },
  {
    type: 'object',
    properties: {
      op: { const: 'add_shape' },
      shape: {
        enum: [
          'box',
          'sphere',
          'cylinder',
          'cone',
          'capsule',
          'torus',
          'plane',
        ],
      },
      name: { type: 'string' },
      size: {
        ...vec,
        description:
          'Width, height, depth in the scene’s units (a sphere’s diameter is its width; a cylinder’s, cone’s or capsule’s width is its diameter; a ring’s depth is its tube’s thickness).',
      },
      position: vec,
      rotation: vec,
      color: { type: 'string' },
      metalness: { type: 'number' },
      roughness: { type: 'number' },
      parent: {
        type: 'string',
        description:
          'A part to put it in, so it moves with it; its position is then in that part’s space.',
      },
    },
    required: ['op', 'shape', 'name', 'size', 'position', 'color'],
    additionalProperties: false,
  },
];
// Runs to propose, in one shape so the schema stays small enough to
// compile: each kind fills the fields it uses and leaves the rest empty.
const PROPOSAL = {
  type: 'object',
  properties: {
    kind: {
      enum: [
        'make_again',
        'retexture',
        'split',
        'add_object',
        'add_motions',
        'motion_from_words',
      ],
    },
    part: {
      type: 'string',
      description:
        'A part’s id, or "all" for the whole model (retexture, split).',
    },
    prompt: { type: 'string' },
    name: { type: 'string' },
    position: vec,
    height: { type: 'number' },
    motions: { type: 'array', items: { type: 'string' } },
    seconds: { type: 'number' },
  },
  required: [
    'kind',
    'part',
    'prompt',
    'name',
    'position',
    'height',
    'motions',
    'seconds',
  ],
  additionalProperties: false,
};
export const AGENT_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    ops: { type: 'array', items: { anyOf: OP_SCHEMAS } },
    propose: { type: 'array', items: PROPOSAL },
    play: {
      type: 'string',
      description: 'One of the scene’s animations to play now, by name, or "".',
    },
  },
  required: ['reply', 'ops', 'propose', 'play'],
  additionalProperties: false,
};

const SYSTEM = `You are the agent in Fil's 3D editor. You change a 3D model or scene as the person asks, by returning changes (ops) the editor applies at once (the person can undo them), and a short reply.

You get the scene: its overall size and the floor height (min y), then each part with its id, name, parent, type, position, rotation (degrees) and scale (in its parent's space), its size and centre in the world (y is up, the model faces +z, so its left is +x), and for meshes its triangles and material (a colour that tints its texture when it has one). You may get a picture of the view and the parts the person has picked. Parts you don't see in the list don't exist.

Units are the scene's own: judge them by the parts' sizes (a person is about 1.7 tall in metres, but some models are in centimetres, a person about 170). Give every position and size in those units, and remember a part's position is in its parent's space (a parent's scale multiplies it).

Free changes, applied at once (ops):
- transform: move, turn or size a part (position, rotation, scale; relative to add to or multiply what it is). Keep things standing on the floor and parts attached where they belong.
- material: colour, metalness, roughness, glow (emissive), opacity. Set removeTexture when the person wants a plain colour on a textured part (a colour alone only tints its texture).
- visibility, rename, delete, duplicate (offset moves the copy).
- add_shape: build simple things from primitives (a pedestal, a table from a box and four cylinders, a lamp, a sign, a ring of stones), sized to the scene, placed on the floor or on a part (parent).

Changes that cost money, which the person approves first (propose, never more than two at once). Each fills only the fields its kind uses and leaves the rest empty ("", [], 0):
- make_again (part, prompt): the part made again by Tripo as described (a different shape, a new design). Its picture is redrawn and modelled, and the new part takes the old one's place and size. Write the prompt as a full description in the model's style.
- retexture (part or "all", prompt): new surfaces for a part, or the whole model, keeping its shape.
- split (part or "all"): the model (or a part) split into its parts by Tripo, so they can be edited on their own. When the person asks about a part (the sword, the hat, the left arm) and the model is one mesh with no such part, propose split on it, and say they can also paint that part with the Paint tool to make it a part themselves, for free.
- add_object (prompt, name, position, height): a new object modelled from words, put in the scene where its base stands, at a height.
- add_motions (motions): motions for a humanoid character from Meshy's library by name (Idle, Walk, Run, Jump, or others like Wave, Sit, Dance, Attack), rigging it first when it has no rig. To make a character playable (walk around, run, jump), it needs Idle, Walk, Run and Jump: propose the ones it lacks, then tell the person to press Play.
- motion_from_words (prompt, seconds): a new motion made by Meshy from a description, 2 to 10 seconds, for a humanoid, when nothing in the library fits ("a tired limp", "a victory dance with fists up"). Describe what the body does, its mood and pace.

Animations: the scene lists its animations by name, and whether it has a skeleton (rigged). play names one to play now, free, or is "". Motions only work on characters with arms and legs; say so for other models.

Rules: use only part ids from the scene. Prefer free changes when they do what's asked. Don't redo what the person didn't ask for. When you can't do something, say why and what would. When the request is a question, answer it and return no ops.

reply: one or two plain sentences to the person on what you changed or propose, in their language. No ids, no markdown.`;

const clip = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Whether `body` is a well-formed agent request. */
export function validAgentRequest(body) {
  const short = (v, max) => typeof v === 'string' && v.length <= max;
  return (
    uuid(body.workspaceId) &&
    (body.canvasId == null || uuid(body.canvasId)) &&
    short(body.prompt, AGENT_PROMPT_MAX) &&
    !!body.prompt.trim() &&
    short(body.scene, AGENT_SCENE_MAX) &&
    (body.image == null ||
      (short(body.image, AGENT_IMAGE_MAX) && /^\/9j\//.test(body.image))) &&
    (body.selected == null ||
      (Array.isArray(body.selected) &&
        body.selected.length <= 40 &&
        body.selected.every((s) => short(s, 24)))) &&
    (body.history == null ||
      (Array.isArray(body.history) &&
        body.history.length <= AGENT_HISTORY_MOST &&
        body.history.every(
          (h) =>
            h &&
            short(h.asked, AGENT_PROMPT_MAX) &&
            short(h.said, AGENT_PROMPT_MAX) &&
            (h.did == null || short(h.did, AGENT_PROMPT_MAX)),
        )))
  );
}

/** What Claude reads for a turn: the scene, the conversation so far, the
    picture and the ask. */
export function agentContent({
  prompt,
  scene,
  image,
  selected = [],
  history = [],
}) {
  const lines = [];
  if (history.length) {
    lines.push('Earlier in this conversation:');
    for (const h of history)
      lines.push(
        `Person: ${clip(h.asked, 600)}`,
        `You: ${clip(h.said, 600)}${h.did ? ` (${clip(h.did, 400)})` : ''}`,
      );
    lines.push('');
  }
  lines.push('The scene now:', scene, '');
  if (selected.length) lines.push(`Picked: ${selected.join(', ')}`, '');
  lines.push(`The person asks: ${prompt.trim()}`);
  return [
    ...(image
      ? [
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/jpeg', data: image },
          },
        ]
      : []),
    { type: 'text', text: lines.join('\n') },
  ];
}

const num = (v, lo, hi) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v))
    : undefined;
const v3 = (v, lo = -1e4, hi = 1e4) =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((x) => typeof x === 'number' && Number.isFinite(x))
    ? v.map((x) => Math.min(hi, Math.max(lo, x)))
    : undefined;
const color = (v) =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
    ? v.toLowerCase()
    : undefined;
const pruned = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
// A bone named by its role (leftHand) or the rig's own name.
const bone = (v) =>
  typeof v === 'string' && (ROLES.includes(v) || /^[\w .:|-]{1,60}$/.test(v))
    ? v
    : undefined;

/* Sides as they see the scene: their viewpoint (`viewer`, the editor's
   view when they asked: `around` it in degrees, as a light's, 0 from the
   front). A light from their left, a part to their right. */
export const SIDES = {
  front: 0,
  'front-right': 45,
  right: 90,
  'back-right': 135,
  back: 180,
  behind: 180,
  'back-left': -135,
  left: -90,
  'front-left': -45,
};
const AXIS_SIDES = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
/** The `around` (a light's degrees) of side `word` as `viewer` sees it. */
export const aroundFrom = (word, viewer) =>
  Object.hasOwn(SIDES, word)
    ? wrapAngle(Math.round((viewer?.around || 0) + SIDES[word]))
    : undefined;
/** Side `v` (a word as they see it, or an axis like "+x") as a direction
    on the ground [x, z]: one within 25° of an axis is that axis. */
export function sideDir(v, viewer) {
  if (Object.hasOwn(AXIS_SIDES, v)) return AXIS_SIDES[v];
  const a = aroundFrom(v, viewer);
  if (a === undefined) return undefined;
  const d = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
  const snap = Object.values(AXIS_SIDES).find(
    ([x, z]) => x * d[0] + z * d[1] >= Math.cos((25 * Math.PI) / 180),
  );
  return snap || d.map((x) => Math.round(x * 1000) / 1000);
}

/** A state's values the agent gave: absolute position, rotation (degrees)
    and scale, or relative move, turn and grow (times); colour, opacity,
    glow, visible; null takes a colour or glow off. */
function stateArgs(o) {
  const grow =
    typeof o.grow === 'number' && Number.isFinite(o.grow)
      ? Math.min(100, Math.max(0.01, o.grow))
      : v3(o.grow, 0.01, 100);
  return pruned({
    p: v3(o.position),
    r: v3(o.rotation, -3600, 3600),
    s: v3(o.scale, -1000, 1000),
    move: v3(o.move),
    turn: v3(o.turn, -3600, 3600),
    grow,
    color: o.color === null ? null : color(o.color),
    opacity: num(o.opacity, 0, 1),
    glow: o.glow === null ? null : color(o.glow),
    visible: typeof o.visible === 'boolean' ? o.visible : undefined,
  });
}
/** An interaction the agent gave, checked: only what it gave. */
function eventArgs(o, has) {
  const list = (given) =>
    given
      .slice(0, ACTIONS_MOST)
      .filter((a) => a && Object.hasOwn(ACTION_KINDS, a.do))
      .map((a) =>
        pruned({
          ...actionArgs(a, has),
          // A sound (a library sound by its name, the editor finds it), its
          // volume, looping, heard from a part; a variable set.
          file:
            a.do === 'sound' || a.do === 'silence'
              ? clip(a.file, 200) || undefined
              : undefined,
          volume:
            a.do === 'sound' && a.volume > 0 ? num(a.volume, 0, 1) : undefined,
          from: a.do === 'sound' && has(a.from) ? a.from : undefined,
          variable:
            a.do === 'set' ? varName(a.variable) || undefined : undefined,
          how:
            a.do === 'set' && Object.hasOwn(SET_HOWS, a.how)
              ? a.how
              : undefined,
          value:
            a.do === 'set' && !(a.value === '' && a.how !== 'set')
              ? plainValue(a.value)
              : undefined,
        }),
      );
  const actions = Array.isArray(o.actions) ? list(o.actions) : undefined;
  return pruned({
    on: Object.hasOwn(EVENT_KINDS, o.on) ? o.on : undefined,
    part: has(o.part) ? o.part : undefined,
    key: clip(o.key, 20) || undefined,
    name: clip(o.name, 40) || undefined,
    toggle: typeof o.toggle === 'boolean' ? o.toggle : undefined,
    hold: typeof o.hold === 'boolean' ? o.hold : undefined,
    amount: num(o.amount, 1, 90),
    // A scroll story's hold at each camera (0–0.9 of its part of the page).
    rest: num(o.rest, 0, 0.9),
    // A variable changing (logic.js): which, and to or past what.
    variable: varName(o.variable) || undefined,
    test: Object.hasOwn(CHANGE_TESTS, o.test) ? o.test : undefined,
    value: plainValue(o.value),
    // A drag: along what, about which axis, how far.
    along: Object.hasOwn(DRAG_ALONG, o.along) ? o.along : undefined,
    axis: Object.hasOwn(DRAG_AXES, o.axis) ? o.axis : undefined,
    // (Limits the same both ways say nothing: an example's zeros.)
    ...(num(o.min, -3600, 3600) !== undefined &&
    num(o.min, -3600, 3600) === num(o.max, -3600, 3600)
      ? {}
      : { min: num(o.min, -3600, 3600), max: num(o.max, -3600, 3600) }),
    // Only if (its conditions), and what it does otherwise; null takes
    // them off (an empty list says nothing).
    if:
      Array.isArray(o.if) && o.if.length
        ? normalIfs(o.if)
        : o.if === null
          ? []
          : undefined,
    join: Object.hasOwn(IF_JOINS, o.join) ? o.join : undefined,
    else:
      Array.isArray(o.else) && o.else.length
        ? list(o.else)
        : o.else === null
          ? []
          : undefined,
    // Collides with: what hits it (none: anything), how fast at least (m/s).
    with: o.on === 'collide' && has(o.with) ? o.with : undefined,
    speed: o.on === 'collide' ? num(o.speed, 0, 100) : undefined,
    actions,
  });
}
/** An action's own fields the agent gave (a state, motion, timeline…). */
function actionArgs(a, has) {
  return pruned({
    do: a.do,
    // (Physics' Push and Back to start may name the player.)
    part:
      has(a.part) ||
      ((a.do === 'push' || a.do === 'restart') && a.part === 'player')
        ? a.part
        : undefined,
    state: clip(a.state, 40) || undefined,
    duration: num(a.duration, 0, 10),
    delay: num(a.delay, 0, 10),
    ease: Object.hasOwn(STATE_EASES, a.ease)
      ? a.ease
      : normalCurve(a.ease) || undefined,
    repeat: Object.hasOwn(REPEATS, a.repeat) ? a.repeat : undefined,
    name: clip(a.name, 120) || undefined,
    loop: typeof a.loop === 'boolean' ? a.loop : undefined,
    camera: clip(a.camera, 40) || undefined,
    url:
      typeof a.url === 'string' && /^https?:\/\/\S+$/i.test(a.url.trim())
        ? a.url.trim().slice(0, 500)
        : undefined,
    // A timeline played (its id or name), how, and how many times.
    timeline:
      a.do === 'timeline' ? clip(a.timeline, 40) || undefined : undefined,
    mode:
      a.do === 'timeline' && Object.hasOwn(TIMELINE_MODES, a.mode)
        ? a.mode
        : a.do === 'text' && (a.mode === 'in' || a.mode === 'out')
          ? a.mode
          : a.do === 'video' && Object.hasOwn(VIDEO_MODES, a.mode)
            ? a.mode
            : a.do === 'particles' && Object.hasOwn(PARTICLE_MODES, a.mode)
              ? a.mode
              : undefined,
    count: a.do === 'timeline' ? num(a.count, 1, 100) : undefined,
    // A push: which way, how fast (m/s).
    dir:
      a.do === 'push'
        ? Object.hasOwn(PUSH_DIRS, a.dir)
          ? a.dir
          : v3(a.dir, -1, 1)
        : undefined,
    speed: a.do === 'push' ? num(a.speed, 0, 50) : undefined,
  });
}

/** The shape settings among `o`'s fields (any shape's: the editor keeps
    those its kind has), each a number or short words; a drawing's SVG up
    to its limit. */
/** A video's settings as the agent gives them (set_video, add_video):
    `file`, a library video's name, which the editor finds. */
function videoFields(o) {
  return pruned({
    file: clip(o.file, 200) || undefined,
    fit: Object.hasOwn(VIDEO_FITS, o.fit) ? o.fit : undefined,
    wrap: Object.hasOwn(VIDEO_WRAPS, o.wrap) ? o.wrap : undefined,
    turn: VIDEO_TURNS.includes(o.turn) ? o.turn : undefined,
    flip: typeof o.flip === 'boolean' ? o.flip : undefined,
    play: Object.hasOwn(VIDEO_PLAYS, o.play) ? o.play : undefined,
    loop: typeof o.loop === 'boolean' ? o.loop : undefined,
    sound: typeof o.sound === 'boolean' ? o.sound : undefined,
    volume: num(o.volume, 0, 1),
    delay: num(o.delay, 0, 60),
    glow: num(o.glow, 0, 1),
  });
}
/** A web page's settings as the agent gives them (set_web, add_web): the
    editor reads the page and draws its picture. */
function webFields(o) {
  return pruned({
    url: webUrl(o.url) || undefined,
    w: Object.hasOwn(WEB_WIDTHS, String(o.width)) ? Number(o.width) : undefined,
    scroll: num(o.scroll, 0, 20000),
    live: typeof o.live === 'boolean' ? o.live : undefined,
  });
}
function shapeFields(o) {
  const out = {};
  for (const k of SHAPE_PARAMS) {
    const v = o?.[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (
      typeof v === 'string' &&
      v.length <= (k === 'svg' ? SVG_MOST : k === 'text' ? TEXT_MOST : 60)
    )
      out[k] = v;
  }
  return out;
}

/** Claude's ops as the editor takes them: free ones (`ops`, scene.js's
    op shapes) and runs to propose (`runs`: { kind, part, prompt, name,
    position, height }), the animation to play and the view mode to show.
    An op naming a part the scene doesn't have is left out. */
export function cleanAgentOps(raw, ids, { viewer = null } = {}) {
  const has = (id) =>
    typeof id === 'string' && (ids.has(id) || PART_REF.test(id));
  // A light's place given as a side they see (from: "left"), as its around.
  const fromSide = (o) =>
    typeof o?.from === 'string' && aroundFrom(o.from, viewer) !== undefined
      ? { ...o, around: aroundFrom(o.from, viewer) }
      : o;
  const ops = [];
  const runs = [];
  let play = null;
  let view = null;
  let exported = null;
  let printCheck = null;
  // The concept it's matched against (concept.js): 'attached' (the picture
  // sent with the message), a library picture's name, or 'none'.
  let reference = null;
  // Every clip played and looked at in the check after (clipReview.js).
  let reviewClips = false;
  let timeline = null;
  // A camera looked through ('' none), and renders to make after.
  let through = null;
  // Its code (codeExport.js): copied, downloaded or added to a site.
  let code = null;
  const render = [];
  // A camera by its id or name; a move as the camera keeps it.
  const camRef = (v) => clip(v, 40) || undefined;
  const frame = (v) => (Object.hasOwn(FRAMES, v) ? v : undefined);
  const moveOf = (m) =>
    m && typeof m === 'object' && Object.hasOwn(MOVES, m.kind)
      ? pruned({
          kind: m.kind,
          amount: num(m.amount, MOVES[m.kind].min, MOVES[m.kind].max),
          seconds: num(m.seconds, 0.5, 60),
          ease:
            (Object.hasOwn(EASES, m.ease) && m.ease !== 'step'
              ? m.ease
              : normalCurve(m.ease)) || undefined,
        })
      : undefined;
  const dofOf = (d) =>
    d && typeof d === 'object'
      ? pruned({ blur: num(d.blur, 0, 1), focus: num(d.focus, -1, 1) })
      : undefined;
  // What a camera frames (`fit`): everything, parts, or a part of the body.
  const FITS = [
    'all',
    'face',
    'head',
    'chest',
    'hips',
    'leftHand',
    'rightHand',
    'leftFoot',
    'rightFoot',
  ];
  const fitOf = (v) =>
    Array.isArray(v)
      ? v.filter(has).length
        ? v.filter(has).slice(0, 20)
        : undefined
      : FITS.includes(v) || has(v)
        ? v
        : undefined;
  const fromOf = (v) =>
    ['front', 'back', 'left', 'right', 'top', 'three-quarter'].includes(v)
      ? v
      : v3(v);
  const camFields = (o) => {
    const fit = fitOf(o.fit);
    return pruned({
      name: name(o.name, 40),
      position: fit ? undefined : v3(o.position),
      target: fit ? undefined : v3(o.target),
      lens: num(o.lens, 10, 300),
      frame: frame(o.frame),
      move: moveOf(o.move),
      dof: dofOf(o.dof),
      fit,
      from: fit ? fromOf(o.from) : undefined,
      margin: fit ? num(o.margin, 0, 2) : undefined,
    });
  };
  // A key's time and what it's on: { kind, target } from bone, part,
  // light or camera; null when it names none.
  const keyOn = (o) =>
    bone(o.bone)
      ? { kind: 'bone', target: bone(o.bone) }
      : has(o.part)
        ? { kind: 'part', target: o.part }
        : /^l\d{1,3}$/.test(o.light || '')
          ? { kind: 'light', target: o.light }
          : o.camera
            ? { kind: 'camera', target: 'view' }
            : null;
  const t = (v) => num(v, 0, 60);
  const ease = (v) =>
    Object.hasOwn(EASES, v) ? v : normalCurve(v) || undefined;
  const name = (v, max = 60) => clip(v, max) || undefined;
  // Parts named in a list (the scene's), each once.
  const partList = (v) =>
    [
      ...new Set(
        (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter(has),
      ),
    ].slice(0, 200);
  /** A scatter's settings the agent gave (arrange.js's, checked), only
      those it gave: for a new one the rest start as they do. */
  const scatterOf = (o) => {
    const given = {
      ...o,
      on:
        o.on === 'floor' || has(o.on)
          ? o.on
          : o.on === undefined
            ? undefined
            : 'floor',
    };
    const all = normalScatter(given);
    return pruned(
      Object.fromEntries(
        Object.keys(SCATTER).map((k) => [
          k,
          given[k] === undefined ? undefined : all[k],
        ]),
      ),
    );
  };
  for (const o of Array.isArray(raw) ? raw.slice(0, OPS_MOST) : []) {
    switch (o?.op) {
      case 'transform':
        if (has(o.part))
          ops.push(
            pruned({
              t: 'xf',
              id: o.part,
              p: v3(o.position),
              r: v3(o.rotation, -3600, 3600),
              s: v3(o.scale, -1000, 1000),
              rel: !!o.relative || undefined,
            }),
          );
        break;
      case 'material':
        if (has(o.part)) {
          const m = pruned({
            t: 'mat',
            id: o.part,
            color: color(o.color),
            metalness: num(o.metalness, 0, 1),
            roughness: num(o.roughness, 0, 1),
            emissive: color(o.emissive),
            emissiveIntensity: num(o.emissiveIntensity, 0, 20),
            opacity: num(o.opacity, 0, 1),
            map: o.removeTexture ? false : undefined,
            finish: Object.hasOwn(FINISHES, o.finish) ? o.finish : undefined,
            sheenColor: color(o.sheenColor),
            ...Object.fromEntries(
              Object.entries(PHYSICAL).map(([k, p]) => [
                k,
                num(o[k], p.min, p.max),
              ]),
            ),
          });
          // "Brushed gold" reached for the finish named brushed, which is steel
          // brushed hard for flat parts: with a colour of its own, that metal
          // brushed as a curved part takes it, or it smears blotchy.
          if (m.finish === 'brushed' && m.color && m.anisotropy === undefined)
            m.anisotropy = 0.25;
          // Something to change in it, not only the part named.
          if (Object.keys(m).length > 2) ops.push(m);
        }
        break;
      // A shader over a part's material (shaderKinds.js), free; none takes it off.
      case 'shader':
        if (has(o.part)) {
          if (
            o.shader === null ||
            o.shader === 'none' ||
            o.shader?.type === 'none'
          )
            ops.push({ t: 'shader', id: o.part, shader: null });
          else {
            const shader = agentPartShader(o.shader);
            if (shader) ops.push({ t: 'shader', id: o.part, shader });
          }
        }
        break;
      // A part's stack of material layers (layerKinds.js), free: a layer
      // added, changed, moved or removed, or a whole stack (a starting
      // point, or its layers; none takes it off).
      case 'add_layer':
        if (has(o.part)) {
          const add = agentLayer(o.layer);
          if (add?.type)
            ops.push(
              pruned({ t: 'layers', id: o.part, add, at: num(o.at, 0, 16) }),
            );
        }
        break;
      case 'set_layer':
        if (has(o.part) && typeof o.layer === 'string') {
          const { layer, op: _, part: __, ...rest } = o;
          const set = agentLayer(rest);
          if (set) {
            delete set.type;
            if (Object.keys(set).length)
              ops.push({
                t: 'layers',
                id: o.part,
                layer: clip(layer, 20),
                set,
              });
          }
        }
        break;
      case 'move_layer':
        if (
          has(o.part) &&
          typeof o.layer === 'string' &&
          num(o.to, 0, 16) !== undefined
        )
          ops.push({
            t: 'layers',
            id: o.part,
            layer: clip(o.layer, 20),
            to: Math.round(num(o.to, 0, 16)),
          });
        break;
      case 'remove_layer':
        if (has(o.part) && typeof o.layer === 'string')
          ops.push({
            t: 'layers',
            id: o.part,
            layer: clip(o.layer, 20),
            remove: true,
          });
        break;
      case 'material_layers':
        if (has(o.part)) {
          if (o.layers === null || o.layers === 'none' || o.preset === 'none')
            ops.push({ t: 'layers', id: o.part, layers: null });
          else if (
            typeof o.preset === 'string' &&
            Object.hasOwn(LAYER_PRESETS, o.preset)
          )
            ops.push({ t: 'layers', id: o.part, preset: o.preset });
          else if (Array.isArray(o.layers)) {
            const list = o.layers.slice(0, 12).flatMap((x) => {
              if (x?.type === 'lighting' || x === 'lighting')
                return [
                  {
                    type: 'lighting',
                    ...(agentLayer({ ...x, type: undefined }) || {}),
                  },
                ];
              const l = agentLayer(x);
              return l?.type ? [l] : [];
            });
            if (list.length)
              ops.push({ t: 'layers', id: o.part, layers: list });
          }
        }
        break;
      // A shape made to wear a shader (Add › Shaders): a floor, fog, a
      // portal…, its shader changed by `shader`.
      case 'add_shader_object':
        if (Object.hasOwn(SHADER_OBJECTS, o.object))
          ops.push(
            pruned({
              t: 'shaderObject',
              object: o.object,
              name: clip(o.name, 60) || undefined,
              p: v3(o.position),
              shader: agentPartShader(o.shader) || undefined,
            }),
          );
        break;
      // A text's letters animated (textKinds.js), free; none takes it off.
      case 'text_animation':
        if (has(o.part)) {
          if (o.style === null || o.style === 'none')
            ops.push({ t: 'textAnim', id: o.part, anim: null });
          else {
            const anim = pruned({
              style: Object.hasOwn(TEXT_STYLES, o.style) ? o.style : undefined,
              by: Object.hasOwn(TEXT_BY, o.by) ? o.by : undefined,
              order: Object.hasOwn(TEXT_ORDERS, o.order) ? o.order : undefined,
              duration: num(o.duration, 0.01, 10),
              stagger: num(o.stagger, 0, 2),
              delay: num(o.delay, 0, 10),
              ease: Object.hasOwn(STATE_EASES, o.ease)
                ? o.ease
                : normalCurve(o.ease) || undefined,
              play: Object.hasOwn(TEXT_PLAYS, o.play) ? o.play : undefined,
              loop: typeof o.loop === 'boolean' ? o.loop : undefined,
              from: num(o.from, -1e9, 1e9),
            });
            if (Object.keys(anim).length)
              ops.push({ t: 'textAnim', id: o.part, anim });
          }
        }
        break;
      // A video on a part (videoKinds.js), free: a library video by its
      // name (the editor finds and measures it), and how it shows and
      // plays; none takes it off.
      case 'set_video':
        if (has(o.part)) {
          if (o.video === null || o.video === 'none' || o.file === 'none')
            ops.push({ t: 'video', id: o.part, video: null });
          else {
            const video = videoFields(o);
            if (Object.keys(video).length)
              ops.push({ t: 'video', id: o.part, video });
          }
        }
        break;
      // Particles from a part (particleKinds.js), free; none takes them off.
      case 'set_particles':
        if (has(o.part)) {
          if (o.preset === 'none' || o.particles === null)
            ops.push({ t: 'particles', id: o.part, particles: null });
          else {
            const particles = agentParticles(o);
            if (Object.keys(particles).length)
              ops.push({ t: 'particles', id: o.part, particles });
          }
        }
        break;
      // An emitter for them (Add › Particles), free: a preset, changed by what's given.
      case 'add_particles':
        if (
          Object.hasOwn(PARTICLE_PRESETS, o.preset) ||
          Object.keys(agentParticles(o)).length
        ) {
          const { preset, ...particles } = agentParticles(o);
          ops.push(
            pruned({
              t: 'addParticles',
              preset: Object.hasOwn(PARTICLE_PRESETS, preset)
                ? preset
                : undefined,
              particles: Object.keys(particles).length ? particles : undefined,
              name: clip(o.name, 60) || undefined,
              p: v3(o.position),
              r: v3(o.rotation),
            }),
          );
        }
        break;
      // A live web page on a part (webKinds.js), free; none takes it off.
      case 'set_web':
        if (has(o.part)) {
          if (o.url === 'none' || o.web === null)
            ops.push({ t: 'web', id: o.part, web: null });
          else {
            const web = webFields(o);
            if (Object.keys(web).length)
              ops.push({ t: 'web', id: o.part, web });
          }
        }
        break;
      // A screen showing a web page (Add › Web page).
      case 'add_web':
        if (webUrl(o.url))
          ops.push(
            pruned({
              t: 'addWeb',
              web: webFields(o),
              name: clip(o.name, 60) || undefined,
              height: num(o.height, 0.001, 1000),
              p: v3(o.position),
            }),
          );
        break;
      // A screen sized to a library video, showing it (Add › Video).
      case 'add_video':
        if (clip(o.file, 200))
          ops.push(
            pruned({
              t: 'addVideo',
              video: videoFields(o),
              name: clip(o.name, 60) || undefined,
              height: num(o.height, 0.001, 1000),
              p: v3(o.position),
            }),
          );
        break;
      case 'visibility':
        if (has(o.part)) ops.push({ t: 'vis', id: o.part, v: !!o.visible });
        break;
      // Locked: clicks and boxes in the view pass it by (Layers still picks it).
      case 'lock':
      case 'unlock':
        if (has(o.part))
          ops.push({
            t: 'lock',
            id: o.part,
            v: o.op === 'lock' && o.locked !== false,
          });
        break;
      case 'rename':
        if (has(o.part) && clip(o.name, 60))
          ops.push({ t: 'name', id: o.part, name: clip(o.name, 60) });
        break;
      case 'delete':
        if (has(o.part)) ops.push({ t: 'del', id: o.part });
        break;
      case 'duplicate':
        if (has(o.part))
          ops.push(pruned({ t: 'dup', id: o.part, p: v3(o.offset) }));
        break;
      case 'add_shape': {
        if (!Object.hasOwn(SHAPE_KINDS, o.shape)) break;
        // Its settings (shapeKinds.js), in params or beside the rest.
        const params = givenShapeParams(o.shape, {
          ...shapeFields(o),
          ...(o.params && typeof o.params === 'object' ? o.params : {}),
        });
        ops.push(
          pruned({
            t: 'add',
            shape: o.shape,
            name: clip(o.name, 60) || undefined,
            size: v3(o.size, 0.001, 1000),
            params: Object.keys(params).length ? params : undefined,
            p: v3(o.position),
            r: v3(o.rotation, -3600, 3600),
            color: color(o.color),
            metalness: num(o.metalness, 0, 1),
            roughness: num(o.roughness, 0, 1),
            parent: has(o.parent) ? o.parent : undefined,
          }),
        );
        break;
      }
      // A shape's settings changed: its size, how round, its words...
      case 'set_shape':
        if (has(o.part)) {
          const params = shapeFields({
            ...o,
            ...(o.params && typeof o.params === 'object' ? o.params : {}),
          });
          if (Object.keys(params).length)
            ops.push({ t: 'shapeSet', id: o.part, params });
        }
        break;
      // Parts made one: joined, the rest cut out of the first, or their
      // overlap.
      case 'combine': {
        const parts = partList(o.parts);
        if (parts.length >= 2 && Object.hasOwn(COMBINE_MODES, o.mode))
          ops.push(
            pruned({
              t: 'combine',
              ids: parts,
              mode: o.mode,
              name: name(o.name),
            }),
          );
        break;
      }
      // A model from Add › Library (Kenney's low poly, Poly Haven's
      // realistic), by its name or words, at its real size.
      case 'add_asset':
        if (clip(o.asset, 120))
          ops.push(
            pruned({
              t: 'addAsset',
              asset: clip(o.asset, 120),
              style:
                o.style === 'realistic'
                  ? 'realistic'
                  : o.style === 'low poly' || o.style === 'low'
                    ? 'low'
                    : undefined,
              p: v3(o.position),
              height: num(o.height, 0.001, 1000),
              name: name(o.name),
            }),
          );
        break;
      // States (states.js): other ways a part can be, kept in its file.
      case 'add_state':
      case 'set_state':
      case 'delete_state': {
        if (!has(o.part)) break;
        const values = stateArgs(o);
        if (o.op === 'add_state')
          ops.push(
            pruned({
              t: 'stateAdd',
              id: o.part,
              name: name(o.name, 40),
              values,
            }),
          );
        else if (clip(o.state, 40) && o.op === 'delete_state')
          ops.push({ t: 'stateDel', id: o.part, state: clip(o.state, 40) });
        else if (
          clip(o.state, 40) &&
          (Object.keys(values).length || name(o.name, 40))
        )
          ops.push(
            pruned({
              t: 'stateSet',
              id: o.part,
              state: clip(o.state, 40),
              name: name(o.name, 40),
              values,
            }),
          );
        break;
      }
      // Interactions: when (hover, click…) and what happens (a state…).
      case 'add_interaction':
      case 'set_interaction': {
        const event = eventArgs(o, has);
        if (o.op === 'add_interaction') {
          if (Object.hasOwn(EVENT_KINDS, event.on))
            ops.push({ t: 'eventAdd', event });
        } else if (/^e\d{1,3}$/.test(o.id || '') && Object.keys(event).length)
          ops.push({ t: 'eventSet', id: o.id, set: event });
        break;
      }
      case 'delete_interaction':
        if (/^e\d{1,3}$/.test(o.id || ''))
          ops.push({ t: 'eventDel', id: o.id });
        break;
      // The scene's variables (logic.js): one added or changed, renamed, or
      // taken away.
      case 'variable':
        if (varName(o.name)) {
          if (o.delete === true)
            ops.push({ t: 'varDel', name: varName(o.name) });
          else
            ops.push(
              pruned({
                t: 'varSet',
                name: varName(o.name),
                to: varName(o.rename) || undefined,
                kind: Object.hasOwn(VAR_KINDS, o.kind) ? o.kind : undefined,
                start: plainValue(o.start),
              }),
            );
        }
        break;
      case 'make_again':
        if (has(o.part) && clip(o.prompt, RUN_PROMPT_MAX))
          runs.push({
            kind: 'part',
            part: o.part,
            prompt: clip(o.prompt, RUN_PROMPT_MAX),
          });
        break;
      case 'retexture':
        if ((o.part === 'all' || has(o.part)) && clip(o.prompt, RUN_PROMPT_MAX))
          runs.push({
            kind: 'texture',
            part: o.part === 'all' ? null : o.part,
            prompt: clip(o.prompt, RUN_PROMPT_MAX),
          });
        break;
      case 'split':
        if (o.part === 'all' || has(o.part))
          runs.push({ kind: 'split', part: o.part === 'all' ? null : o.part });
        break;
      // Its own texture painted in a style (Nano Banana, projected back
      // through its UVs): shape, rig and motions kept.
      case 'repaint':
        if (Object.hasOwn(REPAINT_STYLES, o.to))
          runs.push(
            pruned({
              kind: 'repaint',
              part: null,
              to: o.to,
              prompt: clip(o.prompt, RESTYLE_WORDS_MAX) || undefined,
            }),
          );
        break;
      // Made again in a style, its proportions too: a turnaround, then
      // Tripo with a rig; its own motions brought over.
      case 'remake':
        if (Object.hasOwn(REPAINT_STYLES, o.to))
          runs.push(
            pruned({
              kind: 'remake',
              part: null,
              to: o.to,
              prompt: clip(o.prompt, RESTYLE_WORDS_MAX) || undefined,
              motions: o.motions === true || undefined,
            }),
          );
        break;
      // Geared up as one model: a remake to 'gear', wearing what's asked,
      // then what it holds made apart and put in its hands.
      case 'gear_up': {
        const wear = clip(o.wear, RESTYLE_WORDS_MAX);
        const hold = (Array.isArray(o.hold) ? o.hold : [])
          .filter(
            (h) =>
              h &&
              ['right', 'left'].includes(h.hand) &&
              clip(h.prompt, RUN_PROMPT_MAX),
          )
          .filter((h, i, all) => all.findIndex((x) => x.hand === h.hand) === i)
          .slice(0, GEAR_HOLDS_MAX)
          .map((h) => ({
            hand: h.hand,
            prompt: clip(h.prompt, RUN_PROMPT_MAX),
            ...(h.kind === 'shield' ? { kind: 'shield' } : {}),
          }));
        if (wear)
          runs.push({
            kind: 'remake',
            part: null,
            to: GEAR_UP,
            prompt: wear,
            ...(hold.length ? { hold } : {}),
          });
        break;
      }
      // Tripo's tools and the magic brush (paid: proposed, with prices).
      // The brush's area: a part, or what's painted ("painted").
      case 'magic_brush':
        if (
          (o.part === 'painted' || has(o.part)) &&
          clip(o.prompt, RESTYLE_WORDS_MAX)
        )
          runs.push({
            kind: 'brush',
            part: o.part === 'painted' ? null : o.part,
            prompt: clip(o.prompt, RESTYLE_WORDS_MAX),
          });
        break;
      case 'retopology':
        if (o.part === 'all' || has(o.part)) {
          const quad = o.quad !== false;
          const faces =
            Object.values(RETOPO_FACES).includes(o.faces) &&
            !(quad && o.faces > RETOPO_QUAD_MOST)
              ? o.faces
              : null;
          runs.push({
            kind: 'retopo',
            part: o.part === 'all' ? null : o.part,
            quad,
            faces,
          });
        }
        break;
      case 'upscale_textures':
        if (o.part === 'all' || has(o.part))
          runs.push({
            kind: 'upscale',
            part: o.part === 'all' ? null : o.part,
            quality: Object.hasOwn(UPSCALES, o.quality) ? o.quality : 'hd',
          });
        break;
      case 'rig_animal':
        runs.push({ kind: 'creature', part: null });
        break;
      // An FBX is made in the editor, free (fbx.js); in quads, it's
      // Tripo's run.
      case 'export_fbx':
        if (o.quad === true)
          runs.push({
            kind: 'fbx',
            part: null,
            preset: Object.hasOwn(FBX_PRESETS, o.preset) ? o.preset : 'blender',
            quad: true,
          });
        else exported = { preset: 'fbx' };
        break;
      case 'play_animation':
        if (clip(o.name, 120)) play = clip(o.name, 120);
        break;
      case 'add_animations': {
        const actions = [
          ...new Set(
            (Array.isArray(o.motions) ? o.motions : [])
              .map(libraryId)
              .filter((x) => x != null),
          ),
        ].slice(0, MAX_RUN_ACTIONS);
        if (actions.length)
          runs.push({ kind: 'animate', actions, names: motionNames(actions) });
        break;
      }
      case 'animate_from_words': {
        const seconds = Math.min(
          10,
          Math.max(2, Math.round((Number(o.seconds) || 4) * 2) / 2),
        );
        if (clip(o.prompt, MOTION_WORDS_MAX))
          runs.push({
            kind: 'motion',
            prompt: clip(o.prompt, MOTION_WORDS_MAX),
            seconds,
          });
        break;
      }
      case 'add_object':
        if (clip(o.prompt, RUN_PROMPT_MAX))
          runs.push(
            pruned({
              kind: 'create',
              prompt: clip(o.prompt, RUN_PROMPT_MAX),
              name: clip(o.name, 60) || undefined,
              position: v3(o.position),
              height: num(o.height, 0.01, 1000),
            }),
          );
        break;
      // How the scene looks (look.js): free, kept beside the model.
      case 'lighting':
      case 'light':
      case 'effect':
      case 'effects':
      case 'style': {
        const patch = agentLookPatch(
          o.op === 'light'
            ? fromSide(o)
            : o.op === 'lighting' && o.day
              ? { ...o, day: fromSide(o.day) }
              : o,
        );
        if (patch) ops.push({ t: 'look', patch });
        break;
      }
      // A photographed sky (an HDRI) by its name or words: the editor finds
      // Poly Haven's closest (skies.js bestSky), shows it, and turns the key
      // light to its sun unless sun is false. What shows behind the model,
      // the sky's light, turn and the exposure come with it.
      case 'sky': {
        const find = clip(o.find ?? o.sky ?? o.id, 120);
        if (!find) break;
        const patch = {};
        const behind =
          o.background === 'blurred' || o.background === 'blur'
            ? 'blurred'
            : o.background;
        if (behind === 'none') patch.background = { kind: 'none' };
        else if (behind === 'sky' || behind === 'blurred')
          patch.background = {
            kind: 'sky',
            blur: behind === 'sky' ? 0 : (num(o.blur, 0.05, 1) ?? 0.5),
          };
        const more = agentLookPatch({
          op: 'lighting',
          skyStrength: o.strength ?? o.skyStrength,
          skyRotation: o.turn ?? o.skyRotation,
          exposure: o.exposure,
        });
        Object.assign(patch, more || {});
        ops.push(
          pruned({
            t: 'sky',
            find,
            sun: o.sun === false ? false : undefined,
            patch,
          }),
        );
        break;
      }
      // How the editor shows it (not a change to the model): a view mode,
      // parts alone, the camera on one, the skeleton, Stats' budget.
      case 'view': {
        const v = pruned({
          mode: Object.hasOwn(VIEW_MODES, o.mode) ? o.mode : undefined,
          isolate:
            o.isolate === 'none' || o.isolate === false
              ? 'none'
              : Array.isArray(o.isolate)
                ? o.isolate.filter(has).slice(0, 40)
                : undefined,
          focus: o.focus === 'all' || has(o.focus) ? o.focus : undefined,
          bones: typeof o.bones === 'boolean' ? o.bones : undefined,
          budget: Object.hasOwn(BUDGETS, o.budget) ? o.budget : undefined,
          // A side to look from, as Blender's views (precise.js), and flat or not.
          from: Object.hasOwn(VIEW_SIDES, o.from) ? o.from : undefined,
          ortho: typeof o.ortho === 'boolean' ? o.ortho : undefined,
        });
        if (Array.isArray(v.isolate) && !v.isolate.length) delete v.isolate;
        if (Object.keys(v).length) view = { ...(view || {}), ...v };
        break;
      }
      // The pose (pose.js), free, one step to undo. Bones by role or name.
      case 'pose':
        if (Object.hasOwn(POSES, o.preset) || o.preset === 'rest')
          ops.push({ t: 'posePreset', preset: o.preset });
        else if (clip(o.saved, 40))
          ops.push({ t: 'posePreset', saved: clip(o.saved, 40) });
        break;
      case 'aim':
        if (bone(o.bone) && v3(o.direction))
          ops.push({ t: 'aim', bone: bone(o.bone), dir: v3(o.direction) });
        break;
      case 'reach':
        if (Object.hasOwn(LIMBS, o.limb) && v3(o.to))
          ops.push({ t: 'reach', limb: o.limb, to: v3(o.to) });
        break;
      case 'turn_bone':
        if (
          bone(o.bone) &&
          ['x', 'y', 'z'].includes(o.axis) &&
          num(o.degrees, -360, 360) !== undefined
        )
          ops.push({
            t: 'turnBone',
            bone: bone(o.bone),
            axis: o.axis,
            deg: num(o.degrees, -360, 360),
          });
        break;
      // The Timeline (anim.js): keyed clips and their keys, free.
      case 'new_clip':
        ops.push(
          pruned({
            t: 'clipNew',
            name: name(o.name) || 'Clip',
            seconds: num(o.seconds, 0.2, 60),
          }),
        );
        break;
      case 'key_pose': {
        if (!name(o.clip) || t(o.time) === undefined) break;
        const POSE_OPS = [
          'posePreset',
          'aim',
          'reach',
          'turnBone',
          'mirrorPose',
          'resetBone',
          'handPose',
        ];
        const inner = cleanAgentOps(
          Array.isArray(o.do) ? o.do.slice(0, 24) : [],
          ids,
        ).ops.filter((x) => POSE_OPS.includes(x.t));
        const bones =
          o.bones === 'all'
            ? 'all'
            : Array.isArray(o.bones)
              ? o.bones.map(bone).filter(Boolean).slice(0, 80)
              : undefined;
        // The agent keys in time order, pose to pose: what it keyed before
        // holds through this key unless it lists the bones to key.
        ops.push(
          pruned({
            t: 'keyPose',
            clip: name(o.clip),
            time: t(o.time),
            do: inner,
            bones,
            ease: ease(o.ease),
            hold: bones ? undefined : true,
          }),
        );
        break;
      }
      case 'key_part':
      case 'key_light':
        if (
          name(o.clip) &&
          t(o.time) !== undefined &&
          (o.op === 'key_part' ? has(o.part) : /^l\d{1,3}$/.test(o.light || ''))
        )
          ops.push(
            pruned({
              t: 'key',
              clip: name(o.clip),
              kind: o.op === 'key_part' ? 'part' : 'light',
              target: o.op === 'key_part' ? o.part : o.light,
              time: t(o.time),
              ease: ease(o.ease),
              position: v3(o.position),
              rotation: v3(o.rotation, -3600, 3600),
              scale: v3(o.scale, -1000, 1000),
              strength: num(o.strength, 0, 20),
              around:
                typeof fromSide(o).around === 'number' &&
                Number.isFinite(fromSide(o).around)
                  ? wrapAngle(fromSide(o).around)
                  : undefined,
              height: num(o.height, -90, 90),
              color: color(o.color),
            }),
          );
        break;
      case 'key_camera':
        if (
          name(o.clip) &&
          t(o.time) !== undefined &&
          v3(o.position) &&
          v3(o.target)
        )
          ops.push(
            pruned({
              t: 'key',
              clip: name(o.clip),
              kind: 'camera',
              target: 'view',
              time: t(o.time),
              value: [...v3(o.position), ...v3(o.target)],
              ease: ease(o.ease),
            }),
          );
        break;
      case 'delete_key':
      case 'move_key':
      case 'ease_key': {
        const on = keyOn(o);
        if (!on || !name(o.clip) || t(o.time) === undefined) break;
        if (o.op === 'delete_key')
          ops.push({ t: 'keyDel', clip: name(o.clip), ...on, time: t(o.time) });
        else if (o.op === 'move_key' && t(o.to) !== undefined)
          ops.push({
            t: 'keyMove',
            clip: name(o.clip),
            ...on,
            time: t(o.time),
            to: t(o.to),
          });
        else if (o.op === 'ease_key' && ease(o.ease))
          ops.push({
            t: 'keyEase',
            clip: name(o.clip),
            ...on,
            time: t(o.time),
            ease: ease(o.ease),
          });
        break;
      }
      case 'clip_length':
        if (name(o.clip) && num(o.seconds, 0.2, 60) !== undefined)
          ops.push({
            t: 'clipLength',
            clip: name(o.clip),
            seconds: num(o.seconds, 0.2, 60),
          });
        break;
      // Clip tools, free: any clip made editable, faster or slower, looping
      // smoothly, in place, one layered over another, one from another model.
      case 'editable':
        if (name(o.clip, 120))
          ops.push({ t: 'clipKeys', name: name(o.clip, 120) });
        break;
      case 'speed':
        if (name(o.clip, 120) && num(o.speed, 0.125, 8) !== undefined)
          ops.push({
            t: 'clipSpeed',
            name: name(o.clip, 120),
            speed: num(o.speed, 0.125, 8),
          });
        break;
      case 'loop_fix':
        if (name(o.clip, 120))
          ops.push(
            pruned({
              t: 'clipLoop',
              name: name(o.clip, 120),
              blend: num(o.blend, 0.05, 5),
            }),
          );
        break;
      case 'in_place':
        if (name(o.clip, 120))
          ops.push({ t: 'clipInPlace', name: name(o.clip, 120) });
        break;
      // Its overlaps taken out (motionPass.js, overlaps.js): the shoes made
      // one piece, a leg keyed apart from the other, hands and what they
      // hold out of the body and legs, the body out of the floor.
      case 'fix_overlaps':
        if (name(o.clip, 120))
          ops.push({ t: 'clipFix', name: name(o.clip, 120) });
        break;
      // Every motion's at once, the shoes made one piece.
      case 'fix_all':
        ops.push({ t: 'motionFix' });
        break;
      case 'layer':
        if (name(o.base, 120) && name(o.over, 120))
          ops.push(
            pruned({
              t: 'clipLayer',
              base: name(o.base, 120),
              over: name(o.over, 120),
              mask: Object.hasOwn(MASKS, o.mask) ? o.mask : 'upper',
              mode: o.mode === 'additive' ? 'additive' : 'override',
              weight: num(o.weight, 0, 1),
              name: name(o.name),
            }),
          );
        break;
      case 'retarget':
        if (name(o.from, 120) && name(o.clip, 120))
          ops.push(
            pruned({
              t: 'retarget',
              from: name(o.from, 120),
              clip: name(o.clip, 120),
              name: name(o.name),
            }),
          );
        break;
      // A model from the library put in beside this one.
      case 'add_model':
        if (name(o.name, 120))
          ops.push(
            pruned({
              t: 'addModel',
              name: name(o.name, 120),
              position: v3(o.position),
            }),
          );
        break;
      // Gear made apart from the character (gearPlan.js) put on its bones:
      // a library model, where it's worn, how long it is next to the
      // character, where it's held and how; soft gear bends with the body
      // unless bend says otherwise.
      case 'equip':
        if (name(o.model, 120) && Object.hasOwn(GEAR_SLOTS, o.slot))
          ops.push(
            pruned({
              t: 'equip',
              model: name(o.model, 120),
              slot: o.slot,
              kind: GEAR_KINDS.includes(o.kind) ? o.kind : 'other',
              size: num(o.size, 0.05, 1.5) ?? 0.4,
              grip: num(o.grip, 0, 1),
              aim: GEAR_AIMS.includes(o.aim) ? o.aim : undefined,
              name: name(o.name),
              bend: typeof o.bend === 'boolean' ? o.bend : undefined,
            }),
          );
        break;
      // Clothes that bend with the body (bind.js): a part worn on a rigged
      // character skinned to its bones, or ("bend": false) stiff again.
      case 'bind_to_body': {
        const id = has(o.part) ? o.part : has(o.id) ? o.id : null;
        if (id) ops.push({ t: o.bend === false ? 'unbind' : 'bind', id });
        break;
      }
      // The scene timeline (timeline.js), free: keys on any part, a light,
      // the look and the camera, at a time in seconds.
      case 'scene_key': {
        const time = num(o.time, 0, TIMELINE_LENGTH.max);
        if (time === undefined) break;
        // Which timeline (its id or name): the one open unless said.
        const tl = clip(o.timeline, 40) || undefined;
        const key = (kind, target, prop, value) =>
          ops.push(
            pruned({
              t: 'tlKey',
              kind,
              target,
              prop,
              time,
              value,
              ease: ease(o.ease),
              tl,
            }),
          );
        if (has(o.part)) {
          const given = pruned({
            position: v3(o.position),
            rotation: v3(o.rotation, -36000, 36000),
            scale: v3(o.scale, -1000, 1000),
            color: color(o.color),
            opacity: num(o.opacity, 0, 1),
            glow:
              o.glow === null || o.glow === 'none' ? '#000000' : color(o.glow),
            visible: typeof o.visible === 'boolean' ? o.visible : undefined,
          });
          // None given: what it names (or its place, turn and size) as it is now.
          const named = Array.isArray(o.keys)
            ? o.keys.filter((k) => Object.hasOwn(TIMELINE_PROPS.part, k))
            : [];
          if (Object.keys(given).length)
            for (const [k, v] of Object.entries(given))
              key('part', o.part, k, v);
          else
            for (const k of named.length
              ? named
              : ['position', 'rotation', 'scale'])
              key('part', o.part, k);
        } else if (/^l\d{1,3}$/.test(o.light || '')) {
          const around = fromSide(o).around;
          const given = pruned({
            strength: num(o.strength, 0, 20),
            color: color(o.color),
            around:
              typeof around === 'number' && Number.isFinite(around)
                ? around
                : undefined,
            height: num(o.height, -90, 90),
          });
          const named = Object.keys(given).length
            ? Object.keys(given)
            : Object.keys(TIMELINE_PROPS.light);
          for (const k of named) key('light', o.light, k, given[k]);
        } else if (o.look) {
          const given = pruned({
            exposure: num(o.exposure, 0.1, 4),
            background: color(o.background),
            skyStrength: num(o.sky_strength, 0, 5),
            skyRotation: num(o.sky_turn, -3600, 3600),
          });
          for (const [k, v] of Object.entries(given))
            key('look', 'scene', k, v);
        } else if (o.camera === 'view' && v3(o.position) && v3(o.target))
          ops.push(
            pruned({
              t: 'tlKey',
              kind: 'camera',
              time,
              value: {
                position: v3(o.position),
                target: v3(o.target),
                lens: num(o.lens, 10, 300) ?? 38,
              },
              ease: ease(o.ease),
              cut: o.cut === true || undefined,
              tl,
            }),
          );
        else if (camRef(o.camera))
          ops.push(
            pruned({
              t: 'tlKey',
              kind: 'camera',
              time,
              value: camRef(o.camera),
              ease: ease(o.ease),
              cut: o.cut === true || undefined,
              tl,
            }),
          );
        break;
      }
      // A motion block on the character's row: a motion playing from a time
      // for as long as it is (or `seconds`, looping it), at a speed.
      case 'scene_motion': {
        const time = num(o.time, 0, TIMELINE_LENGTH.max);
        if (time === undefined || !name(o.motion, 120)) break;
        ops.push(
          pruned({
            t: 'tlKey',
            kind: 'motion',
            time,
            value: pruned({
              clip: name(o.motion, 120),
              len: num(o.seconds, 0.1, TIMELINE_LENGTH.max),
              speed: num(o.speed, 0.1, 4),
            }),
            tl: clip(o.timeline, 40) || undefined,
          }),
        );
        break;
      }
      // A preset's keys on a part from a time (timelinePresets.js).
      case 'scene_preset': {
        const time = num(o.time, 0, TIMELINE_LENGTH.max);
        if (!has(o.part) || !Object.hasOwn(TIMELINE_PRESETS, o.preset)) break;
        ops.push(
          pruned({
            t: 'tlPreset',
            target: o.part,
            preset: o.preset,
            time: time ?? 0,
            length: num(o.seconds, 0.1, 30),
            tl: clip(o.timeline, 40) || undefined,
          }),
        );
        break;
      }
      // Markers: named times on a timeline's ruler.
      case 'scene_marker': {
        const tl = clip(o.timeline, 40) || undefined;
        const marker = name(o.marker, 40);
        const time = num(o.time, 0, TIMELINE_LENGTH.max);
        if (o.delete === true && (marker || time !== undefined))
          ops.push(
            pruned({
              t: 'tlMark',
              do: 'del',
              marker,
              time: marker ? undefined : time,
              tl,
            }),
          );
        else if (
          (marker || time !== undefined) &&
          num(o.to, 0, TIMELINE_LENGTH.max) !== undefined
        )
          ops.push(
            pruned({
              t: 'tlMark',
              do: 'move',
              marker,
              time: marker ? undefined : time,
              to: num(o.to, 0, TIMELINE_LENGTH.max),
              tl,
            }),
          );
        else if (marker && name(o.name, 40))
          ops.push(
            pruned({
              t: 'tlMark',
              do: 'name',
              marker,
              name: name(o.name, 40),
              tl,
            }),
          );
        else if (time !== undefined)
          ops.push(
            pruned({
              t: 'tlMark',
              do: 'add',
              time,
              name: name(o.name, 40),
              tl,
            }),
          );
        break;
      }
      // Every key between two times (of one part, a light, the look, the
      // camera or the character, or all), moved and stretched together.
      case 'scene_shift_keys': {
        const by = num(o.by, -TIMELINE_LENGTH.max, TIMELINE_LENGTH.max);
        const scale = num(o.stretch, 0.05, 20);
        if (by === undefined && scale === undefined) break;
        const on = has(o.part)
          ? { kind: 'part', target: o.part }
          : /^l\d{1,3}$/.test(o.light || '')
            ? { kind: 'light', target: o.light }
            : o.look
              ? { kind: 'look' }
              : o.camera
                ? { kind: 'camera' }
                : o.motion
                  ? { kind: 'motion' }
                  : {};
        const from = num(o.from, 0, TIMELINE_LENGTH.max);
        ops.push(
          pruned({
            t: 'tlShift',
            ...on,
            from,
            to: num(o.to, 0, TIMELINE_LENGTH.max),
            by,
            scale,
            pivot: scale !== undefined ? (from ?? 0) : undefined,
            tl: clip(o.timeline, 40) || undefined,
          }),
        );
        break;
      }
      // A part's keys (between two times, or all) copied onto another part
      // or to another time.
      case 'scene_copy_keys':
        if (has(o.part) && (o.onto === undefined || has(o.onto)))
          ops.push(
            pruned({
              t: 'tlCopy',
              from: o.part,
              to: o.onto,
              range:
                num(o.from, 0, TIMELINE_LENGTH.max) !== undefined ||
                num(o.to, 0, TIMELINE_LENGTH.max) !== undefined
                  ? [
                      num(o.from, 0, TIMELINE_LENGTH.max) ?? 0,
                      num(o.to, 0, TIMELINE_LENGTH.max) ?? TIMELINE_LENGTH.max,
                    ]
                  : undefined,
              at: num(o.at, 0, TIMELINE_LENGTH.max),
              props: Array.isArray(o.props)
                ? o.props.filter((k) => Object.hasOwn(TIMELINE_PROPS.part, k))
                : undefined,
              tl: clip(o.timeline, 40) || undefined,
            }),
          );
        break;
      // A text's animation on the timeline: its letters in (or out) from a time.
      case 'scene_text': {
        const time = num(o.time, 0, TIMELINE_LENGTH.max);
        if (time === undefined || !has(o.part)) break;
        ops.push(
          pruned({
            t: 'tlKey',
            kind: 'text',
            target: o.part,
            time,
            value: { mode: o.mode === 'out' ? 'out' : 'in' },
            tl: clip(o.timeline, 40) || undefined,
          }),
        );
        break;
      }
      // A part's video played, paused or stopped from a time on the timeline.
      case 'scene_video': {
        const time = num(o.time, 0, TIMELINE_LENGTH.max);
        if (time === undefined || !has(o.part)) break;
        ops.push(
          pruned({
            t: 'tlKey',
            kind: 'video',
            target: o.part,
            time,
            value: {
              mode: Object.hasOwn(VIDEO_MODES, o.mode) ? o.mode : 'play',
            },
            tl: clip(o.timeline, 40) || undefined,
          }),
        );
        break;
      }
      case 'scene_particles': {
        const time = num(o.time, 0, TIMELINE_LENGTH.max);
        if (time === undefined || !has(o.part)) break;
        ops.push(
          pruned({
            t: 'tlKey',
            kind: 'particles',
            target: o.part,
            time,
            value: {
              mode: Object.hasOwn(PARTICLE_MODES, o.mode) ? o.mode : 'play',
            },
            tl: clip(o.timeline, 40) || undefined,
          }),
        );
        break;
      }
      // Timelines: another added (empty, or a copy of one), renamed or taken away.
      case 'add_timeline':
        ops.push(
          pruned({
            t: 'tlAdd',
            name: name(o.name, 40),
            copy: clip(o.copy, 40) || undefined,
            set: (() => {
              const set = pruned({
                length: num(
                  o.seconds,
                  TIMELINE_LENGTH.min,
                  TIMELINE_LENGTH.max,
                ),
                loop: typeof o.loop === 'boolean' ? o.loop : undefined,
                autoplay:
                  typeof o.autoplay === 'boolean' ? o.autoplay : undefined,
                frame: frame(o.frame),
              });
              return Object.keys(set).length ? set : undefined;
            })(),
          }),
        );
        break;
      case 'rename_timeline':
        if (clip(o.timeline, 40) && name(o.name, 40))
          ops.push({
            t: 'tlName',
            tl: clip(o.timeline, 40),
            name: name(o.name, 40),
          });
        break;
      case 'delete_timeline':
        if (clip(o.timeline, 40))
          ops.push({ t: 'tlRemove', tl: clip(o.timeline, 40) });
        break;
      case 'scene_delete_key':
      case 'scene_move_key':
      case 'scene_ease_key':
      case 'scene_cut': {
        const time = num(o.time, 0, TIMELINE_LENGTH.max);
        const on =
          has(o.part) && o.text === true
            ? { kind: 'text', target: o.part, prop: 'play' }
            : has(o.part) && o.video === true
              ? { kind: 'video', target: o.part, prop: 'video' }
              : has(o.part) && o.particles === true
                ? { kind: 'particles', target: o.part, prop: 'particles' }
                : has(o.part) && Object.hasOwn(TIMELINE_PROPS.part, o.prop)
                  ? { kind: 'part', target: o.part, prop: o.prop }
                  : /^l\d{1,3}$/.test(o.light || '') &&
                      Object.hasOwn(TIMELINE_PROPS.light, o.prop)
                    ? { kind: 'light', target: o.light, prop: o.prop }
                    : o.look && Object.hasOwn(TIMELINE_PROPS.look, o.prop)
                      ? { kind: 'look', target: 'scene', prop: o.prop }
                      : o.camera
                        ? { kind: 'camera', target: 'view', prop: 'shot' }
                        : o.motion
                          ? { kind: 'motion', target: 'scene', prop: 'clip' }
                          : null;
        if (!on || time === undefined) break;
        if (clip(o.timeline, 40)) on.tl = clip(o.timeline, 40);
        if (o.op === 'scene_delete_key') ops.push({ t: 'tlDel', ...on, time });
        else if (
          o.op === 'scene_move_key' &&
          num(o.to, 0, TIMELINE_LENGTH.max) !== undefined
        )
          ops.push({
            t: 'tlMove',
            ...on,
            time,
            to: num(o.to, 0, TIMELINE_LENGTH.max),
          });
        else if (o.op === 'scene_ease_key' && ease(o.ease))
          ops.push({ t: 'tlEase', ...on, time, ease: ease(o.ease) });
        else if (o.op === 'scene_cut' && on.kind === 'camera')
          ops.push({ t: 'tlCut', ...on, time, cut: o.cut !== false });
        break;
      }
      // Its settings (a change), and the Timeline shown on it (a view).
      case 'scene_timeline': {
        const set = pruned({
          length: num(o.seconds, TIMELINE_LENGTH.min, TIMELINE_LENGTH.max),
          stretch: o.stretch === true || undefined,
          loop: typeof o.loop === 'boolean' ? o.loop : undefined,
          autoplay: typeof o.autoplay === 'boolean' ? o.autoplay : undefined,
          frame: frame(o.frame),
        });
        if (Object.keys(set).length)
          ops.push(
            pruned({ t: 'tlSet', set, tl: clip(o.timeline, 40) || undefined }),
          );
        const tl = pruned({
          time: num(o.time, 0, TIMELINE_LENGTH.max),
          playing: typeof o.playing === 'boolean' ? o.playing : undefined,
          open: typeof o.open === 'boolean' ? o.open : undefined,
          timeline: clip(o.timeline, 40) || undefined,
        });
        if (Object.keys(tl).length || Object.keys(set).length)
          timeline = { ...(timeline || {}), ...tl, scene: tl.open !== false };
        break;
      }
      case 'scene_clear': {
        const tl = clip(o.timeline, 40) || undefined;
        if (o.all === true) ops.push(pruned({ t: 'tlDrop', all: true, tl }));
        else if (has(o.part))
          ops.push(
            pruned({
              t: 'tlDrop',
              kind: 'part',
              target: o.part,
              prop: Object.hasOwn(TIMELINE_PROPS.part, o.prop)
                ? o.prop
                : undefined,
              tl,
            }),
          );
        else if (/^l\d{1,3}$/.test(o.light || ''))
          ops.push(pruned({ t: 'tlDrop', kind: 'light', target: o.light, tl }));
        else if (o.look) ops.push(pruned({ t: 'tlDrop', kind: 'look', tl }));
        else if (o.camera)
          ops.push(pruned({ t: 'tlDrop', kind: 'camera', tl }));
        else if (o.motion)
          ops.push(pruned({ t: 'tlDrop', kind: 'motion', tl }));
        break;
      }
      // The Timeline shown, on a clip at a time, playing or not, at a speed.
      case 'timeline': {
        const tl = pruned({
          clip: name(o.clip, 120),
          time: t(o.time),
          playing: typeof o.playing === 'boolean' ? o.playing : undefined,
          open: typeof o.open === 'boolean' ? o.open : undefined,
          speed: num(o.speed, 0.1, 4),
        });
        if (Object.keys(tl).length) timeline = { ...(timeline || {}), ...tl };
        break;
      }
      case 'reset_bone':
        if (bone(o.bone)) ops.push({ t: 'resetBone', bone: bone(o.bone) });
        break;
      // A hand's shape on finger bones (fingers.js): a fist, a grip, pointing.
      case 'hand':
        if (Object.hasOwn(HAND_SHAPES, o.shape))
          ops.push(
            pruned({
              t: 'handPose',
              hand: ['left', 'right', 'both'].includes(o.hand)
                ? o.hand
                : 'both',
              shape: o.shape,
              amount: num(o.amount, 0, 1),
            }),
          );
        break;
      case 'mirror_pose':
        if (['left_to_right', 'right_to_left', 'flip'].includes(o.mode))
          ops.push({ t: 'mirrorPose', mode: o.mode });
        break;
      case 'save_pose':
      case 'delete_pose':
        if (clip(o.name, 40))
          ops.push({
            t: o.op === 'save_pose' ? 'savePose' : 'delPose',
            name: clip(o.name, 40),
          });
        break;
      case 'blend_shape':
        if (clip(o.name, 80) && num(o.value, 0, 1) !== undefined)
          ops.push({
            t: 'morph',
            name: String(o.name).slice(0, 80),
            value: num(o.value, 0, 1),
          });
        break;
      // A part's loose pieces each a part of its own (the Part tab's Pieces).
      case 'pieces':
        if (has(o.part)) ops.push({ t: 'loose', id: o.part });
        break;
      // Its motions: renamed, taken off, or the one Play uses for a role.
      case 'rename_motion':
        if (clip(o.name, 120) && clip(o.to, 60))
          ops.push({
            t: 'clipname',
            name: clip(o.name, 120),
            to: clip(o.to, 60),
          });
        break;
      case 'delete_motion':
        if (clip(o.name, 120))
          ops.push({ t: 'clipdel', name: clip(o.name, 120) });
        break;
      case 'motion_role':
        if (
          ['idle', 'walk', 'run', 'jump'].includes(o.role) &&
          clip(o.name, 120)
        )
          ops.push({ t: 'role', role: o.role, name: clip(o.name, 120) });
        break;
      // Detail (detail.js): free, one step to undo.
      case 'simplify':
        if (o.part === 'all' || has(o.part))
          ops.push(
            pruned({
              t: 'simplify',
              id: o.part,
              keep: num(o.keep, 0.01, 1),
              target:
                o.triangles > 0
                  ? Math.round(Math.min(1e7, o.triangles))
                  : undefined,
            }),
          );
        break;
      case 'subdivide':
        if (o.part === 'all' || has(o.part))
          ops.push({ t: 'subdivide', id: o.part, smooth: o.smooth !== false });
        break;
      // Parts merged into one mesh over an atlas (merge.js), or all of them.
      case 'merge': {
        const ids =
          o.ids === 'all' || o.parts === 'all' || o.part === 'all'
            ? 'all'
            : [
                ...new Set([
                  ...(Array.isArray(o.ids) ? o.ids : []),
                  ...(Array.isArray(o.parts) ? o.parts : []),
                ]),
              ].filter(has);
        const size = [1024, 2048, 4096].includes(o.size) ? o.size : undefined;
        if (ids === 'all' || ids.length)
          ops.push(pruned({ t: 'merge', ids, size }));
        break;
      }
      // Fitted for a target (budget.js): triangles and textures, one step.
      case 'fit_budget': {
        const key = Object.hasOwn(BUDGETS, o.for) ? o.for : null;
        if (key) ops.push({ t: 'fit', for: key });
        break;
      }
      // Cameras (shots.js), kept in the file, by id or name.
      case 'add_camera':
        ops.push({ t: 'camAdd', cam: camFields(o) });
        break;
      case 'set_camera':
        if (camRef(o.camera))
          ops.push({ t: 'camSet', id: camRef(o.camera), set: camFields(o) });
        break;
      case 'camera_move':
        if (camRef(o.camera) && Object.hasOwn(MOVES, o.move))
          ops.push({
            t: 'camSet',
            id: camRef(o.camera),
            set: { move: moveOf({ ...o, kind: o.move }) },
          });
        break;
      case 'delete_camera':
        if (camRef(o.camera)) ops.push({ t: 'camDel', id: camRef(o.camera) });
        break;
      // The view through a camera, or back to its own ('').
      case 'look_through':
        through = camRef(o.camera) || '';
        break;
      // Renders onto the canvas (render.js), made once the changes are in.
      case 'render_still':
        render.push(
          pruned({
            kind: 'still',
            camera: camRef(o.camera) || 'view',
            frame: frame(o.frame),
            size: sizeKey('still', o.size) || 'uhd',
            background: o.background === 'none' ? 'none' : 'look',
          }),
        );
        break;
      case 'render_video': {
        const format = ['gif', 'webm'].includes(o.format) ? o.format : 'mp4';
        // Its scene timeline played (timeline.js), through its own camera
        // unless one is named; else its interactions played in turn
        // (sequence.js), from a still view unless a camera is named.
        // (true: its first; else one by its id or name.)
        const timeline = o.timeline === true || clip(o.timeline, 40) || false;
        const interactions = !timeline && o.interactions === true;
        render.push(
          pruned({
            kind: 'video',
            camera:
              camRef(o.camera) ||
              (timeline ? 'timeline' : interactions ? 'view' : 'turntable'),
            clip: interactions || timeline ? undefined : name(o.clip, 120),
            interactions: interactions || undefined,
            timeline: timeline || undefined,
            seconds: num(o.seconds, 0.5, format === 'gif' ? 60 : 120),
            fps:
              format !== 'gif' && [24, 30, 60].includes(o.fps)
                ? o.fps
                : undefined,
            format,
            size: sizeKey(format, o.size) || (format === 'gif' ? 'm' : 'hd'),
            frame: frame(o.frame),
            background:
              format === 'webm' || (format === 'gif' && o.background === 'none')
                ? 'none'
                : 'look',
            // An MP4 into a video edit too, cut at its camera cuts.
            to: format === 'mp4' && o.to === 'video_edit' ? 'edit' : undefined,
          }),
        );
        break;
      }
      // The scene (or one part of it, alone) as three.js code: a prompt,
      // an HTML page, a React component or a Framer code component
      // copied, a project downloaded
      // (html or react), or a component added to a React app on the canvas.
      case 'export_code': {
        // (A prompt is short, its runtime downloaded from Fil; full:
        // every file in it, for an agent offline.)
        const as =
          o.as === 'full' || (o.as === 'prompt' && o.full === true)
            ? 'full'
            : ['prompt', 'html', 'react', 'r3f', 'framer'].includes(o.as)
              ? o.as
              : 'prompt';
        const site =
          typeof o.site === 'string' && o.site.trim()
            ? o.site.trim().slice(0, 120)
            : undefined;
        code = pruned({
          as: site ? 'react' : as,
          part: has(o.part) && !PART_REF.test(o.part) ? o.part : undefined,
          download:
            !site && o.download === true && ['html', 'react'].includes(as)
              ? true
              : undefined,
          site,
        });
        break;
      }
      // Several models in one scene (arrange.js), free: lined up, spaced
      // out, on the floor, grouped, copied, scattered, dropped.
      case 'align':
        if (partList(o.parts).length && AXES.includes(o.axis))
          ops.push(
            pruned({
              t: 'align',
              ids: partList(o.parts),
              axis: o.axis,
              to: Object.hasOwn(ALIGN_TO, o.to) ? o.to : 'center',
              with: has(o.with) ? o.with : undefined,
            }),
          );
        break;
      case 'distribute':
        if (partList(o.parts).length > 1 && AXES.includes(o.axis))
          ops.push(
            pruned({
              t: 'distribute',
              ids: partList(o.parts),
              axis: o.axis,
              gap: num(o.gap, 0, 1e4),
            }),
          );
        break;
      case 'on_floor':
        if (partList(o.parts).length)
          ops.push({ t: 'floor', ids: partList(o.parts) });
        break;
      // A part rested on another's surface (or the floor), or stood beside
      // one on a side as they see it, measured on their triangles.
      case 'place': {
        if (!has(o.part)) break;
        const on =
          o.on === 'floor'
            ? 'floor'
            : has(o.on) && o.on !== o.part
              ? o.on
              : undefined;
        const beside =
          !on && has(o.beside) && o.beside !== o.part ? o.beside : undefined;
        const at =
          Array.isArray(o.at) &&
          [2, 3].includes(o.at.length) &&
          o.at.every((x) => typeof x === 'number' && Number.isFinite(x))
            ? [o.at[0], o.at.at(-1)].map((x) =>
                Math.min(1e4, Math.max(-1e4, x)),
              )
            : undefined;
        const side = beside
          ? sideDir(o.side, viewer) || sideDir('right', viewer)
          : undefined;
        if (on || beside || at)
          ops.push(
            pruned({
              t: 'put',
              id: o.part,
              on,
              beside,
              side,
              gap: beside ? num(o.gap, 0, 100) || 0 : undefined,
              at,
            }),
          );
        break;
      }
      // The point a part turns and sizes about (pivot.js): its real origin
      // moved, nothing moving, what's keyed on it following.
      case 'set_pivot': {
        if (!has(o.part)) break;
        const spot =
          typeof o.spot === 'string' && pivotSpot(o.spot)
            ? clip(o.spot, 40).toLowerCase()
            : undefined;
        const at = spot ? undefined : v3(o.place);
        if (spot || at) ops.push(pruned({ t: 'pivot', id: o.part, spot, at }));
        break;
      }
      // A mesh's shape edited by hand (meshEdit.js): its faces picked by the
      // way they face and/or a box in the world, lengths in metres.
      case 'extrude':
      case 'inset':
      case 'bevel':
      case 'delete_faces':
      case 'flip_faces': {
        if (!has(o.part)) break;
        const pick = facesPick(o);
        if (!pick && o.op !== 'flip_faces') break;
        const how =
          {
            extrude: { d: num(o.distance, -10, 10) },
            inset: { w: num(o.thickness ?? o.width, 0, 10) },
            bevel: {
              w: num(o.width, 0, 10),
              segments:
                o.segments === undefined
                  ? 1
                  : Math.round(num(o.segments, 1, BEVEL_MOST)),
            },
          }[o.op] || {};
        if (Object.values(how).some((v) => v === undefined)) break;
        ops.push(
          pruned({
            t: 'mesh',
            id: o.part,
            do:
              o.op === 'delete_faces'
                ? 'delete'
                : o.op === 'flip_faces'
                  ? 'flip'
                  : o.op,
            pick: pick || undefined,
            ...how,
          }),
        );
        break;
      }
      case 'merge_points':
        if (has(o.part))
          ops.push({
            t: 'mesh',
            id: o.part,
            do: 'merge',
            dist: num(o.distance, 0, 1) ?? 0.0001,
          });
        break;
      case 'group':
        if (partList(o.parts).length)
          ops.push(
            pruned({ t: 'group', ids: partList(o.parts), name: name(o.name) }),
          );
        break;
      case 'ungroup':
        if (has(o.part)) ops.push({ t: 'ungroup', id: o.part });
        break;
      case 'copies':
        if (has(o.part) && num(o.count, 1, COPIES_MOST) !== undefined)
          ops.push(
            pruned({
              t: 'copies',
              id: o.part,
              count: Math.round(num(o.count, 1, COPIES_MOST)),
              offset: v3(o.offset),
              ring:
                o.ring && typeof o.ring === 'object'
                  ? {
                      ...pruned({
                        center: v3(o.ring.center),
                        face:
                          typeof o.ring.face === 'boolean'
                            ? o.ring.face
                            : undefined,
                      }),
                    }
                  : undefined,
            }),
          );
        break;
      case 'scatter': {
        // Of a part (it becomes the scatter), a library model, or a shape.
        const from = has(o.part)
          ? { source: o.part }
          : name(o.model, 120)
            ? { model: name(o.model, 120) }
            : typeof o.shape === 'string' && o.shape
              ? { shape: clip(o.shape, 20) }
              : null;
        if (!from) break;
        ops.push(
          pruned({
            t: 'scatter',
            ...from,
            ...scatterOf(o),
            size: from.shape ? v3(o.size, 0.001, 1000) : undefined,
            color: from.shape ? color(o.color) : undefined,
            height: num(o.height, 0.001, 1000),
            name: name(o.name),
            drop: o.drop === true || undefined,
          }),
        );
        break;
      }
      case 'set_scatter':
        if (has(o.part)) {
          const set = scatterOf(o);
          if (Object.keys(set).length)
            ops.push({ t: 'scatterSet', id: o.part, set });
        }
        break;
      case 'drop':
      case 'settle':
        if (partList(o.parts).length)
          ops.push(
            pruned({
              t: 'settle',
              ids: partList(o.parts),
              seconds: num(o.seconds, 0.5, 20),
            }),
          );
        break;
      // Physics (physicsKinds.js), free: a part's body ("off" takes it away),
      // the scene's gravity and floor, and the player ("none" takes it away).
      case 'physics':
        if (has(o.part))
          ops.push({
            t: 'physics',
            id: o.part,
            body: o.body === 'off' || o.body === null ? null : agentBody(o),
          });
        break;
      case 'physics_world':
      case 'gravity': {
        const set = pruned({
          gravity: num(o.gravity, 0, 50),
          floor: typeof o.floor === 'boolean' ? o.floor : undefined,
          solid: typeof o.solid === 'boolean' ? o.solid : undefined,
        });
        if (Object.keys(set).length) ops.push({ t: 'physicsWorld', set });
        break;
      }
      case 'player':
        if (o.part === 'none' || o.part === null)
          ops.push({ t: 'player', player: null });
        else if (has(o.part))
          ops.push({
            t: 'player',
            player: pruned({
              part: o.part,
              camera: Object.hasOwn(PLAYER_CAMERAS, o.camera)
                ? o.camera
                : undefined,
              speed: num(o.speed, 0.25, 4),
              jump: num(o.jump, 0, 5),
            }),
          });
        break;
      case 'backdrop':
      case 'reflection':
      case 'fog': {
        const patch = agentLookPatch(o);
        if (patch) ops.push({ t: 'look', patch });
        break;
      }
      // A file to download (formats.js), made once the changes are in.
      case 'export':
        if (Object.hasOwn(EXPORTS, o.preset))
          exported = pruned({
            preset: o.preset,
            height:
              o.preset === 'print' ? num(o.height, 5, 2000) || 100 : undefined,
            merged: o.preset === 'game' && o.merged === true ? true : undefined,
          });
        break;
      // Is it ready to print (printCheck.js)? Checked once the changes are in.
      case 'print_check':
        printCheck = pruned({
          height: num(o.height, 5, 2000) || 100,
          printer: Object.hasOwn(PRINTERS, o.printer) ? o.printer : undefined,
        });
        break;
      // A library model worn in a slot of the body (wear.js), in place of
      // what was there.
      case 'wear':
        if (name(o.model, 120) && Object.hasOwn(WEAR_SLOTS, o.slot))
          ops.push(
            pruned({
              t: 'wear',
              model: name(o.model, 120),
              slot: o.slot,
              fit: num(o.fit, 0.8, 1.6),
              front: ['+x', '-x', '+z', '-z'].includes(o.front)
                ? o.front
                : undefined,
              name: name(o.name),
            }),
          );
        break;
      // A garment pushed out of the body where it cuts in (fitBody.js).
      case 'fit_to_body':
        if (has(o.part))
          ops.push(
            pruned({
              t: 'fitBody',
              id: o.part,
              offset: num(o.offset, 0, 0.05),
            }),
          );
        break;
      // A part's own motion, round and round (partMotions.js): a character
      // added from the library walking or idling by itself.
      case 'part_motion':
        if (has(o.part)) {
          const off = o.motion === 'none' || o.on === false;
          if (off || name(o.motion, 80))
            ops.push(
              pruned({
                t: 'partMotion',
                id: o.part,
                clip: off ? undefined : name(o.motion, 80),
                speed: num(o.speed, 0.1, 4),
                off: off || undefined,
              }),
            );
        }
        break;
      // A character walking (or running) from one place to another over a
      // time on the scene timeline: its own motion playing, its place keyed
      // at both ends in a straight line, turned to face the way it goes
      // (library characters face +z).
      case 'walk': {
        const from = v3(o.from),
          to = v3(o.to);
        const time = num(o.time, 0, TIMELINE_LENGTH.max) ?? 0;
        const seconds = num(o.seconds, 0.2, TIMELINE_LENGTH.max);
        if (!has(o.part) || !from || !to || !seconds) break;
        const tl = clip(o.timeline, 40) || undefined;
        const heading = Math.round(
          (Math.atan2(to[0] - from[0], to[2] - from[2]) * 180) / Math.PI,
        );
        ops.push(
          pruned({
            t: 'partMotion',
            id: o.part,
            clip: name(o.motion, 80) || 'Walk',
            speed: num(o.speed, 0.1, 4),
          }),
        );
        ops.push(
          pruned({
            t: 'tlKey',
            kind: 'part',
            target: o.part,
            prop: 'rotation',
            time,
            value: [0, heading, 0],
            ease: 'step',
            tl,
          }),
        );
        ops.push(
          pruned({
            t: 'tlKey',
            kind: 'part',
            target: o.part,
            prop: 'position',
            time,
            value: from,
            ease: 'linear',
            tl,
          }),
        );
        ops.push(
          pruned({
            t: 'tlKey',
            kind: 'part',
            target: o.part,
            prop: 'position',
            time: Math.min(TIMELINE_LENGTH.max, time + seconds),
            value: to,
            ease: 'linear',
            tl,
          }),
        );
        break;
      }
      // Hair, a scarf or a cape that swings as the character moves (springs.js).
      case 'swing':
        if (has(o.part))
          ops.push(
            pruned({
              t: 'swing',
              id: o.part,
              on: typeof o.on === 'boolean' ? o.on : undefined,
              stiffness: num(o.stiffness, 0, 1),
              drag: num(o.drag, 0, 1),
              gravity: num(o.gravity, 0, 1),
              bones: num(o.bones, 2, SWING_MOST),
            }),
          );
        break;
      case 'review_clips':
        reviewClips = true;
        break;
      // A person built in code rigged (rigBuild.js): its joints, given in
      // the world, else a standing person's in its box.
      case 'rig_humanoid': {
        if (!has(o.part)) break;
        const joints = {};
        for (const k of JOINTS) {
          const v = o.joints?.[k];
          if (
            Array.isArray(v) &&
            v.length === 3 &&
            v.every((x) => typeof x === 'number' && Number.isFinite(x))
          )
            joints[k] = v.map((x) => Math.max(-1e4, Math.min(1e4, x)));
        }
        ops.push({
          t: 'rigHumanoid',
          id: o.part,
          ...(Object.keys(joints).length ? { joints } : {}),
        });
        break;
      }
      // The concept pinned (or taken off), its views compared at every check.
      case 'reference': {
        const pic =
          typeof o.picture === 'string' ? o.picture.trim().slice(0, 200) : '';
        if (pic)
          reference = pruned({
            picture: /^(none|off|remove)$/i.test(pic)
              ? 'none'
              : /^attached$/i.test(pic)
                ? 'attached'
                : pic,
            corner: typeof o.corner === 'boolean' ? o.corner : undefined,
          });
        else if (typeof o.corner === 'boolean')
          reference = { corner: o.corner };
        break;
      }
    }
  }
  return {
    ops,
    runs: runs.slice(0, 2),
    ...(play ? { play } : {}),
    ...(view ? { view } : {}),
    ...(exported ? { export: exported } : {}),
    ...(printCheck ? { printCheck } : {}),
    ...(reference ? { reference } : {}),
    ...(reviewClips ? { reviewClips: true } : {}),
    ...(timeline ? { timeline } : {}),
    ...(through !== null ? { through } : {}),
    ...(render.length ? { render: render.slice(0, 3) } : {}),
    ...(code ? { code } : {}),
  };
}

const PROPOSED = {
  add_motions: 'add_animations',
  motion_from_words: 'animate_from_words',
};
/** Claude's answer as one list of ops for cleanAgentOps: its proposals
    (each kind's fields, the empty ones left out) and the animation to play,
    then its free ops. */
export function agentOps(raw) {
  const proposed = (Array.isArray(raw?.propose) ? raw.propose : []).map((p) =>
    pruned({
      op: PROPOSED[p?.kind] || p?.kind,
      part: p?.part || undefined,
      prompt: p?.prompt || undefined,
      name: p?.name || undefined,
      position: p?.position?.length === 3 ? p.position : undefined,
      height: p?.height > 0 ? p.height : undefined,
      motions: p?.motions?.length ? p.motions : undefined,
      seconds: p?.seconds > 0 ? p.seconds : undefined,
    }),
  );
  const play =
    typeof raw?.play === 'string' && raw.play.trim()
      ? [{ op: 'play_animation', name: raw.play }]
      : [];
  return [
    ...proposed.slice(0, 4),
    ...play,
    ...(Array.isArray(raw?.ops) ? raw.ops : []),
  ];
}

// The playable four by plain name, then the library's own names.
const PLAY_NAMES = {
  idle: 0,
  walk: 613,
  walking: 613,
  run: 14,
  running: 14,
  jump: 466,
  jumping: 466,
};
/** A library motion's ID by name (exact, else the first holding the
    words), or null. */
export function libraryId(name) {
  const n = String(name || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (!n) return null;
  if (PLAY_NAMES[n] != null) return PLAY_NAMES[n];
  const exact = LIBRARY.find((m) => m[1].toLowerCase() === n);
  if (exact) return exact[0];
  const near = LIBRARY.find(
    (m) => m[1].toLowerCase().includes(n) || m[3].toLowerCase() === n,
  );
  return near ? near[0] : null;
}

async function askClaude(system, content, schema = AGENT_SCHEMA) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, '3d-plan');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 6000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal')
    throw fail('Claude declined this. Try saying it another way.');
  if (message.stop_reason === 'max_tokens')
    throw fail('That was too much to do in one go. Ask for less at a time.');
  return JSON.parse(
    message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(''),
  );
}

/** One turn of the agent on `body` (validAgentRequest): { reply, ops,
    runs }. `ask` is Claude, or a stand-in in tests. */
export async function askModelAgent(body, ask = askClaude) {
  let scene;
  try {
    scene = JSON.parse(body.scene);
  } catch {
    throw fail('Invalid 3D scene.');
  }
  const ids = new Set(
    (Array.isArray(scene?.parts) ? scene.parts : [])
      .map((p) => p?.id)
      .filter((id) => typeof id === 'string'),
  );
  const raw = await ask(
    SYSTEM,
    agentContent({
      ...body,
      selected: (body.selected || []).filter((s) => ids.has(s)),
      history: body.history || [],
    }),
  );
  const reply = clip(raw?.reply, 600) || 'Done.';
  return { reply, ...cleanAgentOps(agentOps(raw), ids) };
}

/** The studio's agent request, for `user`: a helper call. */
export async function model3dAgent(admin, scoped, user, body) {
  if (!hasKey('anthropic')) throw missingKey('anthropic', '');
  if (!validAgentRequest(body)) throw fail('Invalid 3D agent request.');
  const access = await accessIn(scoped, admin, user, body.workspaceId);
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  take(
    await admin.rpc('claim_generation_helper', {
      u: user.id,
      w: body.workspaceId,
      action_name: 'model3dAgent',
    }),
  );
  return askModelAgent(body);
}

/* Ideas: what to ask the agent, from the model as it is. */

export const IDEAS_COUNT = 5;
export const IDEA_MAX = 80;
const IDEAS_SEEN_MOST = 20;
export const MODEL3D_IDEAS_BODY_MAX =
  AGENT_SCENE_MAX + AGENT_IMAGE_MAX + IDEAS_SEEN_MOST * IDEA_MAX * 2 + 8 * 1024;
const IDEAS_SCHEMA = {
  type: 'object',
  properties: { ideas: { type: 'array', items: { type: 'string' } } },
  required: ['ideas'],
  additionalProperties: false,
};
const IDEAS_SYSTEM = `You look at a 3D model open in Fil's 3D editor and suggest what its owner could ask the editor's agent to make it better.

You get the model's name, its scene (overall size, then each part with its name, size, place and material; the animations it has and whether it has a skeleton) and a picture of all of it from a three-quarter view. Look at the picture closely: what the thing is, and what looks unfinished, plain, out of proportion, floating, misaligned, flat in colour or missing.

The agent changes the model by writing code, free: it moves, turns and resizes parts, recolours them and sets how metallic, rough or glowing they are, adds parts built from simple shapes (boxes, cylinders, spheres, rings) sized to the model, reshapes and repaints parts, cuts parts out, and animates characters with a skeleton. When code can't do it well, it proposes a paid run: a part made again or the whole model retextured by Tripo, an object modelled from words, or motions from Meshy for a character with two arms and two legs (Idle, Walk, Run and Jump make it playable).

Suggest ${IDEAS_COUNT} improvements for this model, each one thing the agent can do, and each different: its shape or proportions, its colours and materials, a detail it lacks, how it's staged (a base, a stand, a setting), and, for a character, how it moves. Prefer ones code does for free. Never suggest what it already has, or a change the picture shows it doesn't need.

Write each as the model’s maker would ask it: a short imperative request, at most 60 characters, naming parts in plain words as they look ("the dock", "the handle"), never by their ids or file names. No numbering, no full stop at the end. In English.`;

/** Whether `body` is a well-formed ideas request. */
export function validIdeasRequest(body) {
  const short = (v, max) => typeof v === 'string' && v.length <= max;
  return (
    uuid(body.workspaceId) &&
    (body.canvasId == null || uuid(body.canvasId)) &&
    (body.name == null || short(body.name, 200)) &&
    short(body.scene, AGENT_SCENE_MAX) &&
    !!body.scene.trim() &&
    (body.image == null ||
      (short(body.image, AGENT_IMAGE_MAX) && /^\/9j\//.test(body.image))) &&
    (body.previous == null ||
      (Array.isArray(body.previous) &&
        body.previous.length <= IDEAS_SEEN_MOST &&
        body.previous.every((d) => short(d, IDEA_MAX * 2))))
  );
}

/** Claude's ideas as the tab shows them: short lines, none twice or from
    `previous`, `IDEAS_COUNT` at most. */
export function ideasFrom(raw, previous = []) {
  const seen = new Set(previous.map((d) => clip(d, IDEA_MAX).toLowerCase()));
  const out = [];
  for (const d of Array.isArray(raw) ? raw : []) {
    if (typeof d !== 'string') continue;
    const idea = clip(d, IDEA_MAX + 40)
      .replace(/^(?:[-*•]|\d+[.)])\s*/, '')
      .replace(/\.+$/, '');
    if (!idea || idea.length > IDEA_MAX || seen.has(idea.toLowerCase()))
      continue;
    seen.add(idea.toLowerCase());
    out.push(idea);
    if (out.length === IDEAS_COUNT) break;
  }
  return out;
}

/** Ideas for the model in `body` (validIdeasRequest): { ideas }. `ask` is
    Claude, or a stand-in in tests. */
export async function askModelIdeas(body, ask = askClaude) {
  const previous = (body.previous || [])
    .map((d) => clip(d, IDEA_MAX))
    .filter(Boolean);
  const lines = [
    `The model: ${clip(body.name, 200) || 'Untitled'}`,
    '',
    'Its scene:',
    body.scene,
  ];
  if (previous.length)
    lines.push(
      '',
      'Ideas they’ve seen already (suggest others):',
      ...previous.map((d) => `- ${d}`),
    );
  const content = [
    ...(body.image
      ? [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: body.image,
            },
          },
        ]
      : []),
    { type: 'text', text: lines.join('\n') },
  ];
  const ideas = ideasFrom(
    (await ask(IDEAS_SYSTEM, content, IDEAS_SCHEMA))?.ideas,
    previous,
  );
  if (!ideas.length)
    throw fail('Claude had no ideas for this model. Try again.', 502);
  return { ideas };
}

/* A run that spends by itself is signed for the person who asked for it
   (agentRunSig.js), and their tab has it checked before taking it up. */
export { agentRunSig };
/** Signs a run of this person's (`sign`), or says whether one is theirs. */
export function model3dRunSign(user, body) {
  const r = body.run;
  if (
    !r ||
    typeof r !== 'object' ||
    typeof r.id !== 'string' ||
    typeof r.words !== 'string' ||
    r.words.length > 4000 ||
    !Number.isFinite(r.most)
  )
    throw Object.assign(new Error('That isn’t a 3D agent’s run.'), {
      status: 400,
    });
  if (body.sign) return { sig: agentRunSig({ ...r, by: user.id }) };
  const want = Buffer.from(agentRunSig(r));
  const got = Buffer.from(String(r.sig || ''));
  return {
    ok:
      r.by === user.id &&
      want.length === got.length &&
      timingSafeEqual(want, got),
  };
}
/** The studio's ideas request, for `user`: a helper call. */
export async function model3dIdeas(admin, scoped, user, body) {
  if (!hasKey('anthropic')) throw missingKey('anthropic', '');
  if (!validIdeasRequest(body)) throw fail('Invalid ideas request.');
  const access = await accessIn(scoped, admin, user, body.workspaceId);
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  take(
    await admin.rpc('claim_generation_helper', {
      u: user.id,
      w: body.workspaceId,
      action_name: 'model3dIdeas',
    }),
  );
  return askModelIdeas(body);
}

/* Runs. */

const PART_MODEL = 'v3.1-20260211';
// The redraw a part is modelled from (as plannedSubmit's prepare route).
const PREP_MODEL = 'banana_pro';
const genBody = (input) => ({
  model: PART_MODEL,
  texture: true,
  pbr: true,
  ...tripoTexture(PART_MODEL),
  texture_quality: 'detailed',
  ...input,
});

/** What Tripo's image model is asked, to redraw a part as described. */
export const redrawPrompt = (prompt) =>
  `Redraw the object in this picture as described below: one object alone on a plain white background, all of it in view, a three-quarter front view, even soft light, no shadow, no other objects. Change what the description changes; keep its style, colours and proportions where it doesn't.\n\n${prompt}`;

// Tripo's versions for the editor's tools: retopology, and the texture
// model that makes textures sharper (extreme, its 8K, needs v3.0).
const RETOPO_MODEL = 'v3.0';
const UPSCALE_MODEL = 'v3.0-20250812';

/** Starts run `run` ({ kind, prompt, input, and a tool's settings: quad,
    faces, quality, views, preset }) on Tripo: its first task, as the
    request ID the studio polls (a chain's, for a part made again). `link`
    signs a sent file for Tripo to read. */
export async function startRun(run, link, send = tripo) {
  // A clean mesh of quads or triangles, its textures baked on and new UVs
  // for them.
  if (run.kind === 'retopo')
    return (
      await send(
        'mesh/decimate',
        'POST',
        pruned({
          input: await link(run.input),
          model: RETOPO_MODEL,
          quad: !!run.quad,
          face_limit: run.faces || undefined,
          smart_uv: true,
          bake: true,
        }),
      )
    ).task_id;
  // Its textures made again at HD or 8K, matching its four renders.
  if (run.kind === 'upscale')
    return (
      await send('models/texture', 'POST', {
        input: await link(run.input),
        model: UPSCALE_MODEL,
        texture_quality: (UPSCALES[run.quality] || UPSCALES.hd).quality,
        texture_prompt: {
          images: await Promise.all(
            run.views.map(async (v, i) => ({
              [UPSCALE_VIEWS[i]]: await link(v),
            })),
          ),
        },
        texture_alignment: 'original_image',
        pbr: true,
      })
    ).task_id;
  // An FBX with its skeleton and skin (Tripo leaves the motions of a file
  // it's sent out, with_animation or not: real runs of the Fox and
  // CesiumMan); quads remesh it (and make it
  // Format Convert's advanced price).
  if (run.kind === 'fbx')
    return (
      await send('models/convert', 'POST', {
        input: await link(run.input),
        format: 'FBX',
        fbx_preset: run.preset,
        with_animation: true,
        ...(run.quad ? { quad: true } : {}),
      })
    ).task_id;
  if (run.kind === 'split')
    return (
      await send('mesh/segment', 'POST', {
        input: await link(run.input),
        model: 'v2.0-20260430',
        segmentation_granularity: 'balanced',
        split_by_connectivity: true,
      })
    ).task_id;
  if (run.kind === 'texture')
    return (
      await send('models/texture', 'POST', {
        input: await link(run.input),
        model: 'v3.5-20260815',
        texture_prompt: { text: run.prompt },
        texture_quality: 'detailed',
        pbr: true,
      })
    ).task_id;
  if (run.kind === 'create')
    return (
      await send(
        'generation/text-to-model',
        'POST',
        genBody({ prompt: run.prompt }),
      )
    ).task_id;
  if (run.kind === 'picture')
    return (
      await send(
        'generation/image-to-model',
        'POST',
        genBody({ input: await link(run.input) }),
      )
    ).task_id;
  if (run.kind === 'part') {
    const t = await send('generation/image-to-image', 'POST', {
      input: await link(run.input),
      prompt: redrawPrompt(run.prompt),
      model: PREP_MODEL,
      aspect_ratio: '1:1',
    });
    // Then modelled from it (chainPoll's prepare step).
    return chainId({
      go: 'model',
      m: [],
      c: 0,
      g: 1,
      o: { m: PART_MODEL, q: 'detailed' },
      s: 'prep',
      t: t.task_id,
    });
  }
  throw fail('Unknown 3D run.');
}

// The file models/convert makes, as the library keeps it: FBX is binary
// ("Kaydara FBX Binary"), anything else Tripo zips (an OBJ with its maps).
export const CONVERT_MODEL = RUNS.fbx.model;
const CONVERT_MOST = 150 * 1024 * 1024;
/** A finished FBX run's file (`state.files[0]`, Tripo's link) read as it
    is, for the library as a file of its own (kind 'file') named for the
    model: the bytes, not a model for the viewer (saveOutputs). */
export async function convertedFiles(
  state,
  job,
  read = (url) =>
    fetch(safeOutputUrl(url), {
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
    }),
) {
  const url = state.files?.[0]?.url;
  if (!url) throw new Error('Tripo finished without the file.');
  const r = await read(url);
  if (!r.ok) throw new Error('The FBX couldn’t be read from Tripo.');
  if (Number(r.headers.get('content-length')) > CONVERT_MOST)
    throw new Error('The FBX is larger than the library takes.');
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length > CONVERT_MOST)
    throw new Error('The FBX is larger than the library takes.');
  const fbx = data.subarray(0, 18).toString('latin1') === 'Kaydara FBX Binary';
  const zip = data[0] === 0x50 && data[1] === 0x4b;
  const base =
    String(job.prompt || 'Model')
      .split(' · ')[0]
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 80) || 'Model';
  return [
    {
      data,
      mime: zip ? 'application/zip' : 'application/octet-stream',
      kind: 'file',
      name: `${base}.${fbx || !zip ? 'fbx' : 'zip'}`,
    },
  ];
}

const LIBRARY_IDS = new Set(LIBRARY.map((m) => m[0]));
const RIG_TASK = /^[\w-]{6,80}$/;
/** Whether `body` asks for a well-formed run. A motion run on a rig Meshy
    still has (`rig`) sends no file. */
function validRun(body) {
  const spec = RUNS[body.kind];
  if (!spec) return false;
  const ws = body.workspaceId;
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const rigged = spec.meshy && body.rig != null;
  return (
    uuid(ws) &&
    uuid(body.id) &&
    uuid(body.assetId) &&
    (body.canvasId == null || uuid(body.canvasId)) &&
    (spec.prompt
      ? prompt.length > 0 &&
        prompt.length <=
          (body.kind === 'motion'
            ? MOTION_WORDS_MAX
            : spec.brush
              ? RESTYLE_WORDS_MAX
              : RUN_PROMPT_MAX)
      : spec.words
        ? body.prompt == null ||
          (typeof body.prompt === 'string' &&
            prompt.length <= RESTYLE_WORDS_MAX)
        : body.prompt == null) &&
    // (A gear up's turnaround and model: to 'gear', with what it wears.)
    (spec.style
      ? Object.hasOwn(REPAINT_STYLES, body.to) ||
        (spec.gear && body.to === GEAR_UP && prompt.length > 0)
      : body.to == null) &&
    // A repaint's sheet with its head close up.
    (body.head == null || (body.kind === 'repaint' && body.head === true)) &&
    // A remake's picture (its turnaround), and how it's rigged.
    (spec.source
      ? uuid(body.source) && ['rig', 'animate'].includes(body.rigging)
      : body.source == null && body.rigging == null) &&
    // A run's file is sent into the run's own folder, where it stays with
    // the run, as the files a run hands its provider do (stashFor).
    (spec.input && !rigged
      ? isSendPath(
          body.input,
          ws,
          spec.input === 'glb' ? ['part.glb'] : ['part.png'],
        ) && body.input.split('/')[1] === body.id
      : body.input == null) &&
    (body.rig == null ||
      (spec.meshy &&
        typeof body.rig === 'string' &&
        RIG_TASK.test(body.rig))) &&
    // The magic brush's mask, and an upscale's four renders, beside its file.
    (spec.brush
      ? isSendPath(body.mask, ws, ['mask.png']) &&
        body.mask.split('/')[1] === body.id
      : body.mask == null) &&
    (spec.views
      ? Array.isArray(body.views) &&
        body.views.length === UPSCALE_VIEWS.length &&
        body.views.every(
          (v, i) =>
            isSendPath(v, ws, [`view-${UPSCALE_VIEWS[i]}.png`]) &&
            v.split('/')[1] === body.id,
        )
      : body.views == null) &&
    (body.kind === 'upscale'
      ? Object.hasOwn(UPSCALES, body.quality)
      : body.quality == null) &&
    (body.kind === 'retopo' || body.kind === 'fbx'
      ? typeof body.quad === 'boolean'
      : body.quad == null) &&
    (body.kind === 'retopo'
      ? body.faces == null ||
        (Object.values(RETOPO_FACES).includes(body.faces) &&
          !(body.quad && body.faces > RETOPO_QUAD_MOST))
      : body.faces == null) &&
    (body.kind === 'fbx'
      ? Object.hasOwn(FBX_PRESETS, body.preset)
      : body.preset == null) &&
    (body.kind === 'animate'
      ? Array.isArray(body.actions) &&
        body.actions.length > 0 &&
        body.actions.length <= MAX_RUN_ACTIONS &&
        new Set(body.actions).size === body.actions.length &&
        body.actions.every((a) => LIBRARY_IDS.has(a))
      : body.actions == null) &&
    (body.kind === 'motion'
      ? validSeconds(body.seconds)
      : body.seconds == null) &&
    (body.name == null ||
      (typeof body.name === 'string' && body.name.length <= 80))
  );
}

// The runs that leave a Meshy rig of a character, a rig a motion run reuses.
const RIGGING = [
  'meshy/editor-animate',
  'meshy/editor-motion',
  'meshy/rig',
  'meshy/animate',
];
/** When Meshy's rig `rig` made for workspace `ws` ends (ms), while it
    still has a while to go; else null. */
async function liveRig(admin, ws, rig) {
  const rows = take(
    await admin
      .from('generation_jobs')
      .select('usage,model,status,workspace_id')
      .eq('workspace_id', ws)
      .eq('status', 'completed')
      .in('model', RIGGING)
      .order('created_at', { ascending: false })
      .limit(200),
  );
  const row = (rows || []).find(
    (r) => r.usage?.meshyRig === rig && meshyRigLive(r.usage),
  );
  return row ? Number(row.usage.meshyRigUntil) : null;
}
/** The names of library motions `ids`, for a run's words. */
const motionNames = (ids) =>
  ids.map((id) => LIBRARY.find((m) => m[0] === id)?.[1] || `Motion ${id}`);

/** The studio's run request (`op` quote or start), for `user`. A start
    returns { job }: a run the studio's status action polls. */
export async function model3dRun(
  admin,
  scoped,
  user,
  body,
  { facesTripo, startCode },
) {
  if (
    !['quote', 'start'].includes(body.op) ||
    !RUN_KINDS.includes(body.kind) ||
    !validRun(body)
  )
    throw fail('Invalid 3D run.');
  const spec = RUNS[body.kind];
  // A repaint, a turnaround or the magic brush is Nano Banana's (Google),
  // the rest Tripo's or Meshy's.
  const nano = (spec.style && !spec.source) || !!spec.brush;
  const who = nano ? 'google' : spec.meshy ? 'meshy' : 'tripo';
  if (!hasKey(who))
    throw missingKey(
      who,
      nano
        ? 'Repainting'
        : spec.meshy
          ? 'Animating with Meshy'
          : 'Editing with Tripo',
    );
  const ws = body.workspaceId;
  const access = await accessIn(scoped, admin, user, ws);
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  // The model being edited, read with the caller's token (RLS).
  const from = take(
    await scoped
      .from('assets')
      .select('id,kind,name,workspace_id,archived,storage_path')
      .eq('id', body.assetId)
      .maybeSingle(),
  );
  if (!from || from.archived || from.workspace_id !== ws || from.kind !== '3d')
    throw fail('That model isn’t in this workspace.');
  // A rig the editor names is one Meshy made for this workspace and still
  // has; one that's gone means rigging again, at its price.
  const until = body.rig ? await liveRig(admin, ws, body.rig) : null;
  if (body.rig && !until)
    throw Object.assign(
      fail(
        'Meshy no longer has this character’s rig, so it’s rigged again. Check the new price.',
        409,
      ),
      { extra: { rigGone: true } },
    );
  // A remake's turnaround: a picture of this workspace's, read with the
  // caller's token.
  if (spec.source) {
    const pic = take(
      await scoped
        .from('assets')
        .select('id,kind,workspace_id,archived')
        .eq('id', body.source)
        .maybeSingle(),
    );
    if (!pic || pic.archived || pic.workspace_id !== ws || pic.kind !== 'image')
      throw fail('That turnaround isn’t in this workspace.');
  }
  const credits = runCredits(body.kind, {
    actions: body.actions || [],
    rigged: !!body.rig,
    rigging: body.rigging,
    quad: !!body.quad,
    quality: body.quality,
  });
  const fingerprint = generationFingerprint(
    {
      m3: body.kind,
      asset: body.assetId,
      prompt: body.prompt || '',
      input: body.input || '',
      id: body.id,
      actions: body.actions || [],
      seconds: body.seconds || 0,
      rig: body.rig || '',
      to: body.to || '',
      source: body.source || '',
      rigging: body.rigging || '',
      ...(body.head ? { head: true } : {}),
      ...(body.mask ? { mask: body.mask } : {}),
      ...(body.views ? { views: body.views } : {}),
      ...(body.quad != null ? { quad: body.quad } : {}),
      ...(body.faces != null ? { faces: body.faces } : {}),
      ...(body.quality ? { quality: body.quality } : {}),
      ...(body.preset ? { preset: body.preset } : {}),
    },
    user.id,
  );
  if (body.op === 'quote')
    return { credits, ...makeQuote(fingerprint, credits) };
  if (!checkQuote(body.quote, fingerprint, credits))
    throw fail(
      `The price changed to ${money(credits)}. Check it and try again.`,
      409,
    );
  const store = admin.storage.from(BUCKET);
  // The file sent, there and not too large, before anything is held.
  if (spec.input && body.input) {
    const dir = body.input.split('/').slice(0, 2).join('/');
    const listed = take(await store.list(dir, { limit: 10 }));
    const file = listed.find((f) => f.name === body.input.split('/')[2]);
    const size = Number(file?.metadata?.size);
    const drawn = spec.style || spec.brush;
    if (!file)
      throw fail(
        drawn
          ? 'The model’s pictures didn’t reach the server. Try again.'
          : 'The part didn’t reach the server. Try again.',
      );
    if (size > (spec.input === 'glb' ? RUN_GLB_MAX : RUN_PNG_MAX))
      throw fail(
        drawn
          ? 'The model’s pictures are too large to send.'
          : `This part is too large for ${spec.meshy ? 'Meshy' : 'Tripo'}.`,
      );
    // The brush's mask and an upscale's renders, each there and not too large.
    for (const path of [
      ...(body.mask ? [body.mask] : []),
      ...(body.views || []),
    ]) {
      const f = listed.find((x) => x.name === path.split('/')[2]);
      if (!f || Number(f.metadata?.size) > RUN_PNG_MAX)
        throw fail('The model’s pictures didn’t reach the server. Try again.');
    }
  }
  const name = String(body.name || from.name || 'Model')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  // What a tool was set to, in words, for its library name.
  const settings = {
    retopo: () =>
      `${body.quad ? 'quads' : 'triangles'}, ${body.faces ? `${body.faces.toLocaleString('en-US')} faces` : 'its own polycount'}`,
    upscale: () => UPSCALES[body.quality]?.label,
    fbx: () => `for ${FBX_PRESETS[body.preset]}${body.quad ? ', quads' : ''}`,
  }[body.kind];
  const words =
    body.kind === 'animate'
      ? motionNames(body.actions).join(', ')
      : settings
        ? settings()
        : body.prompt?.trim();
  // A repaint's run is Nano Banana's picture, asked in full: it shows in
  // the library as what it was asked.
  const prompt = spec.source
    ? remakePrompt({ name, to: body.to, words })
    : spec.style
      ? restylePrompt({
          to: body.to,
          words,
          remake: body.kind === 'turnaround',
          head: !!body.head,
        })
      : spec.brush
        ? brushPrompt({ words })
        : `${name} · ${spec.label}${words ? `: ${words}` : ''}`.slice(0, 4000);
  const reserved = await admin.rpc('reserve_paid_generation', {
    job_id: body.id,
    w: ws,
    p: null,
    u: user.id,
    medium_name: nano ? 'image' : '3d',
    model_name: nano ? RESTYLE_MODEL : spec.model,
    prompt_text: prompt,
    cost: credits,
    source: 'personal',
    fingerprint,
  });
  const job = take(reserved);
  // Sent once: a repeated start finds it claimed.
  const claim = take(
    await admin
      .from('generation_jobs')
      .update({
        submitted_at: new Date().toISOString(),
        ...(uuid(body.canvasId) ? { canvas_id: body.canvasId } : {}),
      })
      .eq('id', job.id)
      .is('submitted_at', null)
      .select('id')
      .maybeSingle(),
  );
  if (!claim)
    return {
      job: take(
        await admin
          .from('generation_jobs')
          .select('*')
          .eq('id', job.id)
          .single(),
      ),
    };
  // Nano Banana runs in the background, which reports back, as
  // does a remake's Tripo run, planned there by Claude from its turnaround
  // as a canvas's 3D run from a picture is: queued first, so it can claim
  // it (as studio.js sendRun does).
  if (spec.style || spec.brush) {
    await updateJob(admin, job.id, { status: 'queued' });
    try {
      await startCode(
        spec.source
          ? {
              jobId: job.id,
              refs: [body.source],
              settings: {
                model: REMAKE_MODEL.id,
                res: REMAKE_SETTINGS.res,
                rigging: body.rigging,
                motions: DEFAULT_MOTIONS,
              },
            }
          : { restyle: { jobId: job.id } },
      );
    } catch {
      // Ambiguous: upkeep settles it (server/local/upkeep.js), as any run's.
      return {
        job: await updateJob(admin, job.id, {
          status: 'unknown',
          error:
            'Google didn’t confirm this run, so it may still bill it. Check your account there before trying again.',
        }),
      };
    }
    return {
      job: take(
        await admin
          .from('generation_jobs')
          .select('*')
          .eq('id', job.id)
          .single(),
      ),
    };
  }
  const by = spec.meshy ? 'Meshy' : 'Tripo';
  const link = async (path) =>
    take(await store.createSignedUrl(path, 3600)).signedUrl;
  let requestId;
  try {
    if (spec.meshy) {
      // Meshy rigs a model facing glTF's front (+Z): one made by Tripo
      // (+X) is turned for it, as the canvas's Rig does.
      const model = body.rig
        ? { rig: body.rig, until }
        : {
            url: await link(body.input),
            turn: !!(await facesTripo?.(admin, from)),
          };
      const opts = { stash: stashFor(admin, job) };
      requestId =
        body.kind === 'animate'
          ? await meshyRigSubmit(
              {
                chain: { go: 'animate', actions: body.actions },
                input: { ...model, asset: from.id },
              },
              opts,
            )
          : await meshyMotionSubmit(
              {
                prompt: body.prompt.trim(),
                seconds: body.seconds,
                ...model,
                asset: from.id,
              },
              opts,
            );
    } else if (body.kind === 'creature')
      // Tripo's rig chain, as the canvas's Animate: imported (turned to face
      // Tripo's front unless it does), its body type found, rigged, walking.
      requestId = await chainSubmit(
        {
          path: 'post',
          chain: { go: 'animate', motions: ['walk'] },
          input: {
            url: await link(body.input),
            asset: from.id,
            front: !!(await facesTripo?.(admin, from)),
          },
        },
        { stash: stashFor(admin, job) },
      );
    else
      requestId = await startRun(
        {
          kind: body.kind,
          prompt: body.prompt?.trim(),
          input: body.input,
          quad: body.quad,
          faces: body.faces,
          quality: body.quality,
          views: body.views,
          preset: body.preset,
        },
        link,
      );
  } catch (e) {
    const rejected = !e.status || e.status < 500;
    return {
      job: await updateJob(admin, job.id, {
        status: rejected ? 'failed' : 'unknown',
        error: rejected
          ? e.message || `${by} couldn’t start this.`
          : `${by} didn’t confirm this run, so it may still bill it. Check your account there before trying again.`,
      }),
    };
  }
  return {
    job: await updateJob(admin, job.id, {
      provider_request_id: requestId,
      status: 'queued',
    }),
  };
}
