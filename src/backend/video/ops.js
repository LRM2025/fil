import * as E from './edit.js';
import {
  ANIMS,
  CROP_KEYS,
  MOTIONS,
  NEAR,
  TRANSITIONS,
  TRANS_DUR,
  TEXT_POS,
  KEY_EASES,
  animsFor,
  keyableFor,
  valueAt,
  withKey,
  withoutKey,
} from './keys.js';
import { SPRINGS, normalEase } from './eases.js';
import {
  GROUP_UNITS,
  LOOPS,
  ORDERS,
  TEXT_UNITS,
  WIPES,
  animsOf,
  loopDur,
  normAnims,
  withAnims,
} from './anims.js';
import {
  bendOf,
  hasBends,
  pathPoints,
  roundPoint,
  withPoints,
} from './paths.js';
import { boxOf, layerOrder } from './frame.js';
import { cutInto, withSplit } from './splits.js';
import {
  BACKGROUNDS,
  CURSOR_MAX,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_SPEEDS,
  isBackground,
  isScreen,
  screenPatch,
  zoomsOf,
} from './screenFx.js';
import { CURSOR_STYLES } from './cursors.js';
import { CLICK_VOL } from './clickSounds.js';
import * as C from './captions.js';
import {
  INSERTS,
  INSERT_BY_ID,
  INSERT_IDS,
  itemOf as insertItem,
  kitInsert,
} from './inserts.js';
import * as SH from './shapes.js';
import { reshapeEdit, reshapedOf, withScenesFit } from './reshape.js';
import { hasBack, isBack } from './fitBack.js';
import * as T from './tighten.js';
import { cleanCustom } from './scene.js';
import { CUTS, CUT_BLUR, cutBack } from './cutout.js';
import { DOF_MAX, PERSP_MAX, PERSP_MIN, TILT_MAX } from './tilt.js';
import { SCENE_FONTS } from '../../data/sceneFonts.js';
import { ROLES, DUCK } from './mix.js';
import { LOUDNESS, loudOf } from './loudness.js';
import * as CH from './chapterMarks.js';
import * as MK from './markers.js';
import { FREEZE_DUR, FREEZE_MAX, freezeAt } from './freeze.js';
import {
  rollCut,
  rollMate,
  rollRoom,
  slipClip,
  slipRoom,
  whyNoSlip,
} from './slipRoll.js';
import {
  EFFECT_BY_ID,
  EFFECT_HELP,
  describeEffects,
  effectsFor,
  effectsFromAgent,
} from '../effects.js';
import {
  canMove,
  copyMotion,
  motionParts,
  pasteMotionOn,
} from './motionCopy.js';
import {
  CAM_BOXES,
  CAM_FILLS,
  CAM_SPLITS,
  camLayoutOf,
  camShapeOf,
  shapeChange,
} from './record.js';
import { checkTakes, findingKey, fixFinding, pressable } from './takeCheck.js';
import {
  LIFT_FILLS,
  cameraOf,
  fillOf,
  keepLifts,
  liftable,
  normBox,
  setFill,
  squareBox,
  withLift,
  withoutLift,
} from './lift.js';
import {
  RAMPS,
  SPEED_MAX,
  SPEED_MIN,
  fileAt,
  overrun,
  ramped,
  timeAt,
} from './speedMap.js';
import { MATTES, mattesOf } from './trackMattes.js';
import { camerasUnder, canBehind, namedLane } from './behind.js';
// Fonts by role, as agents may name them.
const FONT_ROLE = {
  headlines: '--font-display',
  headline: '--font-display',
  display: '--font-display',
  text: '--font-text',
  body: '--font-text',
  labels: '--font-mono',
  label: '--font-mono',
  mono: '--font-mono',
};

/* The video editor's commands, for whatever drives an edit without its
   timeline: agents over MCP (server/mcpTools.js), the canvas chat, the
   command menu. Each is a plain object (`{ op: 'add', node: … }`) applied
   to an edit as the editor would apply it (edit.js), scenes kept together
   the same way. Fields use plain names (rotation, animate_in, fade_out),
   and describeEdit reads an edit back in the same words. */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r3 = (n) => Math.round(n * 1000) / 1000;
const num = (v) =>
  typeof v === 'number' && Number.isFinite(v)
    ? v
    : typeof v === 'string' && v.trim() && Number.isFinite(+v)
      ? +v
      : undefined;

// An agent's words for what's behind someone cut out, as a clip keeps it.
const backFromAgent = (v) => {
  if (v == null || v === '') return null;
  const [c, c2] = String(v)
    .split(',')
    .map((x) => x.trim());
  return cutBack(/^#/.test(c) ? { c, c2 } : { asset: c }) || null;
};
export const OPS = [
  'add',
  'move',
  'reorder',
  'trim',
  'split',
  'remove',
  'duplicate',
  'set',
  'transitions',
  'keyframe',
  'lane',
  'settings',
  'captions',
  'caption',
  'cut',
  'replace',
  'pauses',
  'fillers',
  'chapter',
  'chapters',
  'group',
  'ungroup',
  'layers',
  'motion',
  'lift',
  'marker',
  'freeze',
  'slip',
  'roll',
  'fix',
  'undo',
];
/** What Check takes finds (takeCheck.js), each kind as edit_video's fix names it. */
export const FINDING_KINDS = [
  'cut',
  'voices',
  'pop',
  'step',
  'line',
  'freeze',
  'short',
  'lost',
  'blink',
];
/** The commands that cut by what's heard (tighten.js): asked from the
    canvas chat or the editor's agent, they open the editor's Tighten with
    their cuts listed to check first. */
export const TIGHTEN_OPS = ['pauses', 'fillers'];

export const CAP_PRESET_KEYS = Object.keys(C.CAP_PRESETS);
export const STYLES = Object.keys(E.TEXT_STYLES);
export const SHAPES = E.RATIOS.map((r) => r[0]);
// How scenes that don't fill the frame show (reshape.js).
export const SCENE_FITS = ['auto', 'fit', 'fill'];
const KEY_PROPS = {
  x: 'x',
  y: 'y',
  scale: 'scale',
  rotation: 'rot',
  opacity: 'opacity',
  blur: 'blur',
  tilt_x: 'rx',
  tilt_y: 'ry',
  focus_x: 'focx',
  focus_y: 'focy',
};
const SEEN_NAMES = Object.fromEntries(
  Object.entries(KEY_PROPS).map(([a, b]) => [b, a]),
);
// What keyframes can change (keys.js keyableFor): the place, size, turn,
// opacity, blur and tilt in 3D, words' colour, size and letter spacing, a shape's
// size, fill, line and corners, a picture's or video's corners, and a
// sound's volume (mix.js) and a video's or a sound's speed (a speed ramp,
// speedMap.js). A shape's colour is its fill.
const LOOK_PROPS = {
  color: 'color',
  size: 'size',
  letter_spacing: 'ls',
  width: 'w',
  height: 'h',
  fill: 'fill',
  stroke: 'stroke',
  stroke_width: 'sw',
  corner_radius: 'rad',
};
const KEYFRAME_PROPS = {
  ...KEY_PROPS,
  ...LOOK_PROPS,
  volume: 'vol',
  speed: 'speed',
};
export const KEYFRAME_NAMES = Object.keys(KEYFRAME_PROPS);
const KEY_NAMES = {
  ...Object.fromEntries(Object.entries(KEYFRAME_PROPS).map(([a, b]) => [b, a])),
  color: 'color',
};
// Each keyed value's bounds.
const KEY_RANGE = {
  scale: [0.05, 10],
  opacity: [0, 1],
  blur: [0, 400],
  rx: [-TILT_MAX, TILT_MAX],
  ry: [-TILT_MAX, TILT_MAX],
  focx: [-20000, 20000],
  focy: [-20000, 20000],
  vol: [0, 2],
  speed: [SPEED_MIN, SPEED_MAX],
  size: [8, 600],
  w: [8, 8000],
  h: [8, 8000],
  sw: [0, 200],
  rad: [0, 2000],
};
const keyedValue = (prop, v) =>
  KEY_RANGE[prop] ? clamp(v, ...KEY_RANGE[prop]) : v;
// A value past its bounds is kept to them; the answer says so, by the
// name it was given.
const keptNote = (name, v, [lo, hi]) =>
  `${name} ${r3(v)} is ${v < lo ? 'under its least' : 'over its most'}, so it’s ${v < lo ? lo : hi}`;
/** What `set` asks past the bounds kept to (keyedValue's, a speed's), for
    clip `c`: a picture's or a video's width and height are its own
    (pixelScale). */
function keptNotes(set, c) {
  const out = [];
  const seen = c && (c.kind === 'video' || c.kind === 'image');
  for (const [name, prop] of Object.entries(KEYFRAME_PROPS)) {
    const v = num(set?.[name]);
    if (
      v === undefined ||
      !KEY_RANGE[prop] ||
      (seen && (name === 'width' || name === 'height'))
    )
      continue;
    if (v < KEY_RANGE[prop][0] || v > KEY_RANGE[prop][1])
      out.push(keptNote(name, v, KEY_RANGE[prop]));
  }
  return out;
}
/** Why clip `c` has no speed to ramp (keys.js keyableFor), for an error. */
const noRamp = (c) =>
  `Clip ${c.id} (${c.kind}) has no speed to ramp: ${c.html ? 'an HTML scene plays at one speed' : c.lift || c.lifted ? 'a camera lifted out of a recording keeps that recording’s one speed' : 'speed ramps are for videos and sounds'}.`;
/** What clip `c` running past its file's end (speedMap.js overrun) means,
    for an answer; null when it doesn't. */
function overrunNote(c) {
  const by = c && overrun(c);
  return by
    ? `Clip ${c.id}’s speed plays to its file’s end ${r3(by)} s before the clip ends: ${c.kind === 'video' ? 'its last frame holds, silent,' : 'it’s silent'} from there. Trim its end, or slow it down.`
    : null;
}
/** What a keyframe of `name` (`prop`) at `lt` does to clip `c`'s others: one
    that close is the same keyframe, and it silently takes the new value. */
function mergedNote(c, name, prop, lt) {
  const k = c.keys?.[prop]?.find(
    ([t]) => Math.abs(t - lt) <= NEAR && Math.abs(t - lt) > 1e-3,
  );
  return k
    ? `The ${name} keyframe at ${r3(lt)} s replaced the one at ${r3(k[0])} s, which keeps its time: keyframes under 0.02 s apart are one keyframe. Set them at least 0.03 s apart.`
    : null;
}
/** The size (scale) that draws picture or video clip `c` `set.width` or
    `set.height` frame pixels across, as it's cropped and fitted in edit
    `e`'s frame; undefined when neither is given. */
function pixelScale(e, c, set) {
  const w = num(set.width),
    h = num(set.height);
  if (w === undefined && h === undefined) return undefined;
  if (!(w === undefined || w > 0) || !(h === undefined || h > 0))
    throw new Error('width and height are frame pixels, more than 0.');
  if (!(c.ar > 0) && !isScreen(c))
    throw new Error(
      `Clip ${c.id}’s file hasn’t been measured yet, so it can’t be sized in pixels: set its size (scale) instead.`,
    );
  const F = E.frameOf(e.ratio);
  const b = boxOf({ clip: c, pose: { x: 0, y: 0, s: 1, rot: 0 } }, F, {
    dims: () => null,
  });
  const sw = w !== undefined ? w / b.w : undefined,
    sh = h !== undefined ? h / b.h : undefined;
  if (sw !== undefined && sh !== undefined && Math.abs(sw / sh - 1) > 0.02)
    throw new Error(
      `Clip ${c.id} is ${Math.round(b.w)} × ${Math.round(b.h)} at size 1 (as cropped), so ${r3(w)} × ${r3(h)} would stretch it: give width or height, or crop it to that shape first.`,
    );
  return sw ?? sh;
}
/** How keyframes ease, for tools' help. */
export const EASE_HELP = `${KEY_EASES.map((k) => k[0]).join(', ')} (smooth when left out); a curve as CSS writes one, "cubic-bezier(0.34, 1.56, 0.64, 1)" (its handles' heights may go past 0–1 to overshoot); or a spring, "spring(stiffness, damping, mass)" ("spring(300, 20, 1)") or by name, ${Object.keys(SPRINGS).join(', ')}, fitted from its push to its rest between this keyframe and the next`;
const ROLE_IDS = ROLES.map(([r]) => r);
const LOUD_IDS = LOUDNESS.map(([v]) => v);
const FITS = {
  fill: 'cover',
  fit: 'contain',
  cover: 'cover',
  contain: 'contain',
};

/** What each command takes, for tools' schemas and help. */
export const SET_FIELDS = {
  x: 'Across from the middle of the frame, in frame pixels (the frame is 1080 on its short side)',
  y: 'Down from the middle, in frame pixels (words: from their spot)',
  scale:
    'Size, 1 = as it fits (0.05–10): a picture or video is fitted to the frame first, as cropped (fill covers it, so a wide crop grows), then sized; width or height sets it in pixels instead',
  rotation: 'Turn in degrees',
  opacity: '0–1',
  blur: 'Blur, in frame pixels (0 for none)',
  tilt_x: `Tilt in 3D about its middle, across, in degrees (−${TILT_MAX} to ${TILT_MAX}): its top leans back (away), negative its bottom; seen in perspective, as CSS's rotateX. With tilt_y and rotation, a screenshot laid back as a wall or a floor, words leaning into the distance; a group's tilts its layers together`,
  tilt_y: `Tilt in 3D about its middle, up and down, in degrees (−${TILT_MAX} to ${TILT_MAX}): its right side turns away, negative its left; as CSS's rotateY`,
  depth_of_field: `Tilted clips: what's further away or nearer than its middle blurred, as a camera focused on it would, in frame pixels at its furthest (0–${DOF_MAX}; 0 for none)`,
  focus_x:
    "Tilted clips with a depth_of_field: where it's sharp, in its own frame pixels across from its middle (0, its middle; moves and turns with it). Keyframe focus_x and focus_y to follow what's in it, as words are typed",
  focus_y:
    "Tilted clips with a depth_of_field: where it's sharp, in its own frame pixels down from its middle",
  perspective: `Tilted clips: how far in front of it the camera is, in frame pixels (${PERSP_MIN}–${PERSP_MAX}, as CSS's perspective: nearer tilts it more steeply), or null for Fil's own (1.2 times the frame's long side)`,
  look_from:
    'Tilted clips: the point the camera looks from, {"x":0,"y":0} in frame pixels from the frame\'s middle (as CSS\'s perspective-origin: a clip off to one side is seen at an angle), or null for in front of its own middle',
  fit: "Pictures and videos: 'fill' the frame (cropped) or 'fit' it all (bars, unless fit_background says what's behind it)",
  fit_background:
    "Pictures and videos shown whole in the frame ('fit' it all): what's behind them where they don't reach its edges. 'auto' carries the picture's own edges on, so a scene on a plain ground shows no seam, and blurs a copy of it where its edges are busy; 'blur' is always that copy; a colour (\"#0b0c10\") is that colour; null leaves bars of the edit's background. Setting it fits the clip",
  crop: 'Pictures and videos: the part of it shown, [left, top, right, bottom] as shares of it (0–1; a face framed), or null for all of it',
  motion: `A slow move while it shows: ${MOTIONS.map((m) => m[0]).join(', ')}, or null`,
  motion_amount: 'How far it moves, 0.01–0.6 (0.1 = 10%)',
  animate_in: `How it comes in: ${ANIMS.map((a) => a[0]).join(', ')} (type and count are for words: count counts its numbers up from 0, "7,000+" keeping its marks), or null`,
  animate_in_duration: 'Seconds',
  animate_out: 'How it goes out: the same names, or null',
  animate_out_duration: 'Seconds',
  animations: `Its animations, stacked, replacing what it has (animate_in and animate_out too), or null for none: [{"when":"in","style":"rise","duration":0.5,"by":"word","stagger":0.08},{"when":"while","style":"float"},{"when":"out","style":"fade","delay":0.2}]. when: in, while (it shows, round and round) or out. style: in and out, ${ANIMS.map((a) => a[0]).join(', ')} (type and count for words: count counts its numbers up from 0; draw for shapes); while, ${LOOPS.map((l) => l[0]).join(', ')}. duration: seconds (a while's one round). delay: an in's or a while's seconds from the clip's start, an out's before its end. by: words ${TEXT_UNITS.map((u) => u[0]).join(', ')}, a group's ${GROUP_UNITS.map((u) => u[0]).join(' or ')}, one after another, stagger seconds apart, order ${ORDERS.map((o) => o[0]).join(', ')}. ease: as a keyframe's (the style's own when left out). strength: how far it goes, 1 as made (an in's or out's move, size, turn or blur; a while's movement). fade: false for an in or out that moves, sizes or blurs it without fading it. behind: true for a rise, drop, left or right in or out that moves from behind its own edge (each line's, word's or letter's when played by them, each layer's by layer), seen only where it settles. from: a wipe's side, ${WIPES.map((w) => w[0]).join(', ')} (left when left out): where an in uncovers it from, where an out goes to. start: where in its round a while starts, 0–1 (0.75: a float from its lowest). caret: true for a type in with a typing bar after its letters, blinking once it's typed. count_spaces: true for one by letter whose spaces take a turn too (as a page's letters, staggered by their place in the line). rounds (a while's, all of the clip when left out)`,
  path: 'Its motion path: its position keyframes as points the middle passes through, replacing its x and y keyframes ([{"at":1,"x":-500,"y":200},{"at":2,"x":0,"y":-120,"round":true},{"at":3,"x":500,"y":200}]), or null for none (it stays where it was). at: seconds on the timeline; x, y: offsets in frame pixels as set.x and set.y. round: true curves the path smoothly through the point; or its handles, out and in, [dx, dy] frame pixels from the point (a curve’s pull after and before it). ease: as a keyframe’s, to the next point. It moves along a curve at an even speed',
  turn_along_path:
    'true to turn it the way it heads along its path (its rotation adds to that)',
  transition: `Into this scene from the one before: ${TRANSITIONS.map((t) => t[0]).join(', ')}, or null for a cut`,
  transition_duration: 'Seconds (0.1–3)',
  sound_lead:
    'Scenes with a scene before them: a J or L cut at that cut. Seconds this scene’s sound starts before its picture (a J cut: heard before it’s seen, from earlier in its file, the scene before’s sound stopping there); negative, seconds the scene before’s sound carries on over this one (an L cut); 0 for a straight cut. Kept to the file there is either side',
  volume:
    'Videos and sounds: 0–2 (1 as it is); with volume keyframes, a keyframe at `at`',
  sound: `Videos and sounds: what it is, ${ROLE_IDS.join(', ')} (music goes quieter while a voice speaks), or null for Fil to tell from what made it and how it sounds`,
  under_voices: `Videos and sounds: how loud it plays while someone speaks, 0–0.9 of itself (music goes to ${DUCK} to start with), false to keep it as it is, or null for Fil to decide`,
  fade_in: 'Seconds of sound fading in',
  fade_out: 'Seconds of sound fading out',
  mute: 'true to silence it',
  speed:
    'Videos and sounds: 0.25–4, all of it (a speed ramp’s keyframes give way); the same part of its file plays, so its length follows. A speed that changes as it plays: keyframe with prop speed (its length stays, the part of its file it plays follows), or speed_ramp',
  speed_ramp: `Videos and sounds: a speed ramp made in one go, from its speed, eased: ${RAMPS.map(([v, l]) => `${v} (${l.toLowerCase()})`).join(', ')}: up to twice as fast and back, up to twice as fast, or down from it; or none for one speed again. As speed does, the same part of its file plays, so its length follows`,
  text: 'Words: what it says',
  font: `Words: ${E.FONTS.join(', ')}`,
  size: 'Words: size in frame pixels',
  weight: 'Words: 300–800',
  color: 'Words: a CSS colour',
  background:
    'Words: a box behind them, a CSS colour with alpha (#000000b3), or null',
  align: "Words: 'left', 'center' or 'right'",
  position: `Words: where on the frame, ${TEXT_POS.join(', ')} (t top, b bottom, l left, r right, c middle)`,
  letter_spacing: 'Words: in frame pixels',
  line_height: 'Words: 0.6–3',
  max_width:
    "Words: how wide a line may run before it wraps, a share of the frame's width (0.84 to start; 4 keeps every line whole)",
  capitals: 'Words: true for capitals',
  italic:
    'Words: true for italic (a serif’s italic, Instrument Serif’s, for an accent line)',
  shadow: 'Words without a background: false to drop the soft shadow',
  shape: `Shapes: ${SH.SHAPES.filter(([v]) => v !== 'pen')
    .map(([v, l]) => `${v} (${l.toLowerCase()})`)
    .join(', ')}`,
  width:
    'Shapes: width in frame pixels (a line or an arrow: its length; turn it with rotation). Pictures and videos: the width they’re drawn at, in frame pixels, as cropped (sets their size; the height follows their shape)',
  height:
    'Shapes: height in frame pixels. Pictures and videos: the height they’re drawn at, in frame pixels, as cropped (sets their size)',
  fill: 'Shapes: a fill colour with alpha (#1c1c1e, #ffd60a66), or null',
  stroke: 'Shapes: the line or border colour, or null',
  stroke_width: 'Shapes: how thick the line is, in frame pixels',
  fill_to:
    'Glow and gradient shapes: the colour they shade to from fill (a glow’s edge, see-through when left out; a gradient’s bottom), or null for their own',
  colors_between:
    'Glow and gradient shapes: colours between fill and fill_to, [{"at":0.45,"color":"#0b1650"}] (at, 0–1 of the way), or null for none',
  angle:
    'Gradient shapes: the angle its colours run along, in degrees as CSS turns one (180 top to bottom, 90 left to right, 135 corner to corner)',
  dash: 'Lines, arrows, hand-drawn marks and drawings: dashed, [dash, gap] in frame pixels (with pulse, the dashes travel one dash and gap along every pulse seconds, instead of a light), or null for a whole line',
  pulse:
    'Lines, arrows, hand-drawn marks and drawings: a light running along it, every this many seconds (0.3–20), glowing in its colour; 0 or null for none',
  corner_radius:
    'Shapes, pictures and videos: rounded corners, in frame pixels (0 for square). A picture or video in a rounded box floats over what’s under it with a soft shadow, as a camera bubble; on a square crop, half its width makes a circle. A screen recording: its window’s corners',
  screen:
    'Videos and pictures: true to draw it as a screen recording or a screenshot, as Screen Studio does (on a background, inset, with round corners and a shadow, zooming in), false to draw it plain. Setting any of the screen fields below makes it one. Screen recordings made in Fil always are',
  screen_background: `Screen recordings: what’s behind the window, ${BACKGROUNDS.map((b) => b[0]).join(', ')} (blur: the recording itself, blurred), a colour (#1c1c1e), or none (the recording fills its box)`,
  inset:
    'Screen recordings on a background: the margin round the window, a share of the frame’s short side (0–0.3, 0.06 to start)',
  window_shadow:
    'Screen recordings on a background: the shadow under the window, 0–1 (0.5 to start, 0 for none)',
  motion_blur: 'Screen recordings: blur on fast zooms and cursor moves, 0–1',
  zooms:
    'Screen recordings: its zooms, replacing what it has, or null for none: [{"at":3,"duration":2.5,"scale":1.8,"x":0.7,"y":0.3}]. at and duration: seconds on the timeline, inside the clip; scale: how far in, 1.1–4; x, y: the point it holds on, 0–1 across and down the recording (leave both out to follow the cursor, where Fil recorded it). Each eases in and back out; zooms that touch go straight from one to the next',
  zoom_speed: `Screen recordings: how fast its zooms go in and out, ${ZOOM_SPEEDS.map((z) => z[0]).join(', ')} (calm to start)`,
  cursor_size: `Screen recordings Fil drew the cursor of (made in Fil): its size, 0.6–${CURSOR_MAX} (3 to start)`,
  cursor_smoothing:
    'Screen recordings Fil drew the cursor of: how much its path is smoothed, 0–1 (0.5 to start)',
  cursor_style: `Screen recordings Fil drew the cursor of: ${CURSOR_STYLES.map((s) => s[0]).join(', ')} (mac to start)`,
  cursor_tilt:
    'Screen recordings Fil drew the cursor of: true to have it lean as it moves',
  studio_sound:
    'Recorded cameras and voices with Studio Sound made (get_video says studio_sound on or off): false plays its own sound instead, true its Studio Sound again, in every clip of that take, as the inspector’s Studio Sound switch does. To make Studio Sound for a take, fix_cameras (it costs money)',
  click_sounds: `Screen recordings made in Fil (which recorded where they were clicked): a soft click heard at each click, how loud 0–1 (true for ${CLICK_VOL}), or false for none (to start with)`,
  cutout: `Videos and pictures of a person (a camera take): ${CUTS.map(([v, l]) => `"${v}"`).join(' or ')}: "remove" takes the background away, the person cut out over whatever is under the clip (put a picture, a scene or words behind them on a lower lane); "blur" blurs the background behind them; null keeps it. Made in the browser as it plays, free`,
  camera:
    'Cameras (to record, or recorded): how they show, as the inspector’s Camera rows set them: "circle" in the corner, "rounded" (a box with rounded corners in the corner, camera_box its shape, portrait to start) or "full" (the whole frame). Each is laid out afresh, its place and size too; x, y and scale given with it move it from there. A matched take’s pieces: name each',
  camera_glide:
    'Cameras: with camera, camera_box or camera_size and an `at`, the seconds (0–5) to glide to that shape, ending at `at`; it keeps it from there, and the rest of the take keeps its shape before it. Without it, the shape is the whole take’s, and clears its keyframes',
  camera_box: `Cameras in a rounded box in the corner: its shape, ${CAM_BOXES.map(([b]) => b).join(', ')}`,
  camera_size: `Cameras: "corner" (a rounded box or a circle) or "whole" (full frame) as their shape lays them out, or ${CAM_FILLS.map(([f]) => `"${f}"`).join(' or ')} of the frame (camera_split which way)`,
  camera_split: `Cameras filling half or a third of the frame: ${CAM_SPLITS.map(([v, , tip]) => `"${v}" ${tip.toLowerCase()}`).join(', ')}`,
  cutout_blur: `Videos and pictures with cutout "blur": how blurred the background is, in frame pixels (4–120, ${CUT_BLUR} to start)`,
  cutout_background:
    'Videos and pictures with cutout "remove": what shows behind the person, moving and masked with the clip: a colour ("#17191e"), two for a gradient from the top down ("#2a2140,#d9786b"), or a library picture’s asset id. null for none (what’s on the lanes under it shows)',
  behind_person:
    'Words, shapes, pictures, HTML scenes and B-roll on a lane over a camera: true to sit behind the person in the camera under it (a title behind someone’s head): Fil cuts them out of that camera as it plays and draws them again over this clip, and over every lane between, the lanes above still over them. It follows the camera’s trims, splits, keyframes and takes by itself, with no copy of the camera to keep in step, and uses its finer edges when it has them. The camera under it is the top lane under its own with a video playing then; a lane’s id (get_video’s lanes) picks the camera on that lane when more than one plays under it. false or null for in front again. Made in the browser as it plays, free',
  over: 'Pictures and videos: true to play over the story where it is (a camera bubble, a split’s half, picture in picture), so trimming, replacing or removing it never moves the scenes; false to make it a scene of the story again',
  hard_cut:
    'Pictures, videos and HTML layers over the story (cameras, windows with a screen look) and groups: true to cut straight in from the clip before it on its lane; left out (or false), it glides from that clip’s place, size and corners as they cross-fade (a camera going from full frame to a bubble, its takes swapping midway so two faces never show), or cross-fades when they’re laid out alike (a group always cross-fades from the group before it, its layers with it)',
  strength: 'Blur, pixelate and spotlight shapes: how much, 0–1',
  effects: `Effects, as Figma's and Photoshop's, applied top to bottom: the clip's whole list, replacing what it has ([{"type":"contrast","amount":20},{"type":"vignette","amount":40}]), or null for none; get_video lists a clip's. Each is {type, its settings (missing ones at their defaults), hidden?}. Pictures and videos take any; words, shapes and groups take blur, drop_shadow, glow and outline (a group's on all its layers drawn as one: a shadow under a card of words and a shape). Lengths are in frame pixels (the frame is 1080 on its short side) and scale and turn with the clip. Effects: ${EFFECT_HELP}`,
  matte: `Pictures, videos, words, shapes and groups: shown only through what's on the lane just above its own (the nearest lane over it with something on it while it plays; that's its matte, as After Effects' track mattes, and it isn't drawn itself): ${MATTES.map(([v]) => `"${v}"`).join(' or ')}, or null for none. shape: only where the matte is drawn (a video inside big words, a picture in a shape); brightness: as much as the matte is bright (white shows it, black hides it). The matte's place, keyframes and animations move the window; a group there is a matte with all its layers. Put the matte on the lane just above with a lane op ({"op":"lane","lane":…,"above":…}) or by adding it there`,
  matte_inverted:
    'With a matte: true to show it only where the matte isn’t (or is dark), false for where it is',
  words:
    'HTML scenes: their words by name, as get_video lists them ({"headline": "Ship it"}); a name set to null goes back to the scene’s own words. A list’s items are separated by " · "',
  colors:
    'HTML scenes: their colours in light mode by variable, as get_video lists them ({"--accent": "#5560e0"}); null goes back to the scene’s own',
  dark_colors:
    'HTML scenes: their colours in dark mode by variable, as get_video lists them ({"--accent": "#a3abff"}); null goes back to the scene’s own',
  mode: 'HTML scenes: "light" or "dark", or null for the scene’s own',
  fonts: `HTML scenes: their fonts by role, headlines, text and labels (or by variable: --font-display, --font-text, --font-mono), each one of ${SCENE_FONTS.map((f) => f.name).join(', ')}; null goes back to the scene’s own`,
  pictures:
    'HTML scenes: the pictures their slots show by name, as get_video lists them, each a library picture by its facet:asset/<id> address ({"shot": "facet:asset/0d4c…"}); null goes back to what the scene draws there',
};
/** Fil's inserts by group, for tools' help. */
export const INSERT_HELP = [
  'scenes',
  'text',
  'graphics',
  'shapes',
  'transitions',
]
  .map(
    (g) =>
      `${{ scenes: 'scenes (HTML motion design, 5 s, over what plays, as B-roll; words, mode, fonts, colours and pictures by set.words, set.mode, set.fonts, set.colors, set.dark_colors and set.pictures, listed by get_video)', text: 'text looks', graphics: 'graphics (transparent PNGs)', shapes: 'shapes (pen takes points)', transitions: 'transitions (onto the cut nearest at)' }[g]}: ${INSERTS.filter(
        (it) => it.group === g,
      )
        .map((it) => it.id)
        .join(', ')}`,
  )
  .join('; ');
export { INSERT_IDS };

/** An item for `add` from a reference: a canvas node (its shown file, a
    prompt's words), a file, or words. `item(ref)` is the caller's: it
    looks nodes and files up. */
function itemFor(op, item) {
  if (op.text != null && op.node == null && op.file == null)
    return {
      kind: 'text',
      text: String(op.text).slice(0, 280),
      style: STYLES.includes(op.style) ? op.style : 'title',
    };
  const it = item(op.node != null ? { node: op.node } : { file: op.file });
  if (!it)
    throw new Error(
      op.node != null
        ? `Node ${op.node} has nothing to add (no video, picture, sound or words yet).`
        : `File ${op.file} isn’t a video, picture or sound on this canvas.`,
    );
  if (it.kind === 'text' && STYLES.includes(op.style)) it.style = op.style;
  return it;
}

// A video or picture added as an `overlay` plays over the story from then
// on (edit.js `ov`), as B-roll does: trimming, replacing or removing it
// leaves the scenes where they are, and a picture comes in still.
const overlaid = (it, op) =>
  op.overlay && (it.kind === 'video' || it.kind === 'image')
    ? { ...it, ov: true }
    : it;

const clipIds = (op) =>
  Array.isArray(op.clips) ? op.clips : op.clip != null ? [op.clip] : [];
function need(edit, id) {
  const c = E.clipOf(edit, id);
  if (!c) throw new Error(`There’s no clip ${id} in this video.`);
  return c;
}
// Clip `id`, to change: not on a locked lane (a remove had said it was
// done, a move had taken a voiceover off its locked lane).
function free(edit, id) {
  const c = need(edit, id);
  if (E.trackOf(edit, c.track)?.lock)
    throw new Error(
      `Clip ${c.id} is on a locked lane (${c.track}): unlock it first with {"op":"lane","lane":"${c.track}","lock":false}.`,
    );
  return c;
}
// A time in seconds on the timeline, `op[key]`: within the hour a video
// can be (milliseconds had made a 25-hour edit).
function secs(op, key) {
  const v = num(op[key]);
  if (v !== undefined && Math.abs(v) > E.MAX_LEN)
    throw new Error(
      `${key} is ${v}: times are in seconds, and a video is an hour at most.`,
    );
  return v;
}
// A lane by id, or the first (main) lane of a kind.
function laneOf(edit, ref) {
  if (!ref) return null;
  if (E.trackOf(edit, ref)) return ref;
  if (E.LANES.includes(ref))
    return edit.tracks.filter((t) => t.kind === ref).at(-1)?.id || null;
  throw new Error(
    `There’s no lane ${ref}. Lanes: ${edit.tracks.map((t) => t.id).join(', ')}, or a kind (shape, text, image, video, audio).`,
  );
}

// A camera's shape as agents name it, as record.js names it.
const CAM_NAMES = { circle: 'circle', rounded: 'round', full: 'full' };
/** Camera `c` laid out as `set`'s camera fields say (record.js camLayout),
    as the inspector's Camera rows do: a new shape starts as that shape
    does (a rounded one a portrait in the corner), and what isn't named is
    kept from how it shows now. Any other clip as it is. */
function camLook(e, c, set, lt, at) {
  const {
    camera,
    camera_box: box,
    camera_size: size,
    camera_split: split,
    camera_glide: glide,
  } = set;
  if ([camera, box, size, split].every((v) => v === undefined)) {
    if (glide !== undefined)
      throw new Error(
        'camera_glide goes with camera, camera_box or camera_size: the shape to glide to.',
      );
    return c;
  }
  if (c.rec !== 'cam')
    throw new Error(
      `Clip ${c.id} isn’t a camera: camera, camera_box, camera_size and camera_split lay out cameras.`,
    );
  if (camera !== undefined && !CAM_NAMES[camera])
    throw new Error('camera is "circle", "rounded" or "full".');
  if (box !== undefined && !CAM_BOXES.some(([b]) => b === box))
    throw new Error(
      `camera_box is ${CAM_BOXES.map(([b]) => `"${b}"`).join(', ')}.`,
    );
  if (
    size !== undefined &&
    !['corner', 'whole', ...CAM_FILLS.map(([f]) => f)].includes(size)
  )
    throw new Error(
      `camera_size is "corner", "whole", ${CAM_FILLS.map(([f]) => `"${f}"`).join(' or ')}.`,
    );
  if (split !== undefined && !CAM_SPLITS.some(([v]) => v === split))
    throw new Error(
      `camera_split is ${CAM_SPLITS.map(([v]) => `"${v}"`).join(' or ')}.`,
    );
  let shape = camera !== undefined ? CAM_NAMES[camera] : camShapeOf(c);
  const fill =
    size !== undefined
      ? CAM_FILLS.find(([f]) => f === size)?.[0]
      : camera === undefined && CAM_FILLS.some(([f]) => f === c.fill)
        ? c.fill
        : undefined;
  // A circle given a box or a part of the frame becomes a rounded box.
  if (shape === 'circle' && (box || fill)) shape = 'round';
  const lay = camLayoutOf(c, shape, E.frameOf(e.ratio), {
    box:
      shape === 'round' && !fill
        ? (box ?? (camera === undefined ? c.box : undefined) ?? 'portrait')
        : undefined,
    fill,
    split: split ?? c.split,
  });
  let change = lay;
  if (glide !== undefined) {
    const g = num(glide);
    if (g === undefined || g < 0 || g > 5)
      throw new Error('camera_glide is 0 to 5 seconds.');
    if (at === undefined)
      throw new Error(
        'camera_glide needs at: the time on the timeline to have the new shape by.',
      );
    change = shapeChange(c, lt, lay, E.frameOf(e.ratio), g);
  }
  const x = { ...c };
  for (const [k, v] of Object.entries(change)) {
    if (v === undefined) delete x[k];
    else x[k] = v;
  }
  return x;
}

/** Clip `c` with the plain-named settings in `set` (SET_FIELDS) applied;
    keyed properties set a keyframe at `lt` when the clip has keyframes
    for them. */
export function setClip(c, set, lt = 0) {
  let x = { ...c };
  const put = (k, v) => {
    if (v === undefined) return;
    if (v === null) delete x[k];
    else x[k] = v;
  };
  for (const [name, prop] of Object.entries(KEY_PROPS)) {
    let v = num(set[name]);
    if (v === undefined) continue;
    v = keyedValue(prop, v);
    x = x.keys?.[prop]?.length
      ? withKey(x, prop, clamp(lt, 0, x.dur), v)
      : { ...x, [prop]: v };
  }
  // A look with keyframes (a colour, a shape's size): a keyframe at `lt`.
  const putKeyed = (k, v) => {
    if (v != null && x.keys?.[k]?.length)
      x = withKey(x, k, clamp(lt, 0, x.dur), v);
    else put(k, v);
  };
  if (set.fit !== undefined)
    put('fit', set.fit === null ? null : FITS[set.fit] || x.fit);
  if (
    set.fit_background !== undefined &&
    (x.kind === 'video' || x.kind === 'image')
  ) {
    if (set.fit_background !== null && !isBack(set.fit_background))
      throw new Error(
        'fit_background is auto, blur, a colour (#0b0c10), or null for none.',
      );
    put('back', set.fit_background);
    if (set.fit_background !== null && set.fit === undefined)
      put('fit', 'contain');
  }
  if (set.crop !== undefined && x.kind !== 'text' && x.kind !== 'shape') {
    const k =
      Array.isArray(set.crop) && set.crop.length === 4
        ? set.crop.map((v) => clamp(num(v) ?? NaN, 0, 1))
        : null;
    if (
      set.crop !== null &&
      !(
        k &&
        k.every(Number.isFinite) &&
        k[2] - k[0] >= 0.02 &&
        k[3] - k[1] >= 0.02
      )
    )
      throw new Error(
        'crop is [left, top, right, bottom], each a share of the picture from 0 to 1, right past left and bottom past top.',
      );
    put('crop', k ? k.map(r3) : null);
  }
  if (
    (x.kind === 'video' || x.kind === 'image') &&
    (x.rec === 'screen' || !x.rec)
  )
    x = screenLook(x, set);
  if ((x.kind === 'video' || x.kind === 'image') && !x.rec) {
    // In a box with rounded corners (frame.js masks it), or square again; a
    // screen recording's window.
    if (num(set.corner_radius) !== undefined && isScreen(x))
      put('rad', clamp(num(set.corner_radius), 0, 400) || null);
    else if (num(set.corner_radius) !== undefined) {
      const r = clamp(num(set.corner_radius), 0, 2000);
      if (x.keys?.rad?.length) putKeyed('rad', r3(r));
      else {
        put('mask', r > 0 ? 'round' : null);
        put('rad', r > 0 ? r3(r) : null);
      }
    }
    // Over the story, or one of its scenes.
    if (set.over !== undefined) put('ov', set.over ? true : null);
  }
  // A cut from the clip before on its lane, not a glide (frame.js
  // carriesOf): a camera's too, and a group's from the group before it.
  if (
    set.hard_cut !== undefined &&
    (x.kind === 'video' || x.kind === 'image' || x.kind === 'group')
  )
    put('hard', set.hard_cut ? true : null);
  if ((x.kind === 'video' || x.kind === 'image') && !x.html && !isScreen(x)) {
    // The person cut out, or the background behind them blurred (cutout.js).
    if (set.cutout !== undefined)
      put('cut', CUTS.some(([v]) => v === set.cutout) ? set.cutout : null);
    if (num(set.cutout_blur) !== undefined)
      put('cutBlur', clamp(num(set.cutout_blur), 4, 120));
    if (set.cutout_background !== undefined)
      put('cutBg', backFromAgent(set.cutout_background));
  }
  if (num(set.depth_of_field) !== undefined)
    put('dof', clamp(num(set.depth_of_field), 0, DOF_MAX) || null);
  if (set.depth_of_field === null) put('dof', null);
  // Its own camera (tilt.js).
  if (num(set.perspective) !== undefined)
    put('persp', r3(clamp(num(set.perspective), PERSP_MIN, PERSP_MAX)));
  if (set.perspective === null) put('persp', null);
  if (
    set.look_from &&
    typeof set.look_from === 'object' &&
    num(set.look_from.x) !== undefined &&
    num(set.look_from.y) !== undefined
  )
    put('eye', [
      r3(clamp(num(set.look_from.x), -20000, 20000)),
      r3(clamp(num(set.look_from.y), -20000, 20000)),
    ]);
  if (set.look_from === null) put('eye', null);
  if (set.motion !== undefined)
    put(
      'motion',
      set.motion && MOTIONS.some((m) => m[0] === set.motion)
        ? set.motion
        : null,
    );
  if (num(set.motion_amount) !== undefined)
    put('amount', clamp(num(set.motion_amount), 0.01, 0.6));
  const anim = (v) =>
    v && animsFor(x.kind).some((a) => a[0] === v) ? v : null;
  if (set.animate_in !== undefined) put('anIn', anim(set.animate_in));
  if (set.animate_out !== undefined) put('anOut', anim(set.animate_out));
  if (num(set.animate_in_duration) !== undefined)
    put('anInDur', clamp(num(set.animate_in_duration), 0.05, x.dur));
  if (num(set.animate_out_duration) !== undefined)
    put('anOutDur', clamp(num(set.animate_out_duration), 0.05, x.dur));
  if (set.animations !== undefined)
    x = {
      ...x,
      ...withAnims(
        set.animations === null ? [] : animsFromAgent(set.animations, x.kind),
      ),
    };
  if (set.path !== undefined) x = withPath(x, set.path);
  if (set.turn_along_path !== undefined)
    put('orient', set.turn_along_path ? true : null);
  if (
    set.transition !== undefined ||
    num(set.transition_duration) !== undefined
  ) {
    const type =
      set.transition === undefined
        ? x.trans?.type
        : set.transition && TRANSITIONS.some((t) => t[0] === set.transition)
          ? set.transition
          : null;
    const dur =
      num(set.transition_duration) !== undefined
        ? clamp(num(set.transition_duration), 0.1, 3)
        : (x.trans?.dur ?? TRANS_DUR);
    put('trans', type && E.isScene(x) ? { type, dur } : null);
  }
  if (num(set.volume) !== undefined) {
    const v = clamp(num(set.volume), 0, 2);
    x = x.keys?.vol?.length
      ? withKey(x, 'vol', clamp(lt, 0, x.dur), v)
      : { ...x, vol: v };
  }
  if (set.sound !== undefined)
    put('role', ROLE_IDS.includes(set.sound) ? set.sound : null);
  if (set.under_voices !== undefined)
    put(
      'duck',
      set.under_voices === false
        ? false
        : num(set.under_voices) !== undefined
          ? clamp(num(set.under_voices), 0, 0.9)
          : null,
    );
  if (num(set.fade_in) !== undefined)
    put('fadeIn', clamp(num(set.fade_in), 0, x.dur / 2) || null);
  if (num(set.fade_out) !== undefined)
    put('fadeOut', clamp(num(set.fade_out), 0, x.dur / 2) || null);
  if (set.mute !== undefined) put('mute', set.mute ? true : null);
  if (set.effects !== undefined) {
    // Its effects (effects.js): words, shapes and groups take the layer's own.
    const list = effectsFromAgent(set.effects);
    const can = new Set(effectsFor(x.kind).map((d) => d.id));
    const bad = list?.find((e) => !can.has(e.t));
    if (bad)
      throw new Error(
        `${EFFECT_BY_ID[bad.t].label} is for pictures and videos: ${x.kind === 'text' ? 'words' : x.kind === 'group' ? 'groups' : 'shapes'} take ${[...can].join(', ')}.`,
      );
    put('fx', list || null);
  }
  // Seen through what's on the lane above (trackMattes.js).
  if (set.matte !== undefined && x.kind !== 'audio') {
    if (set.matte !== null && !MATTES.some(([v]) => v === set.matte))
      throw new Error(
        `matte is ${MATTES.map(([v]) => `"${v}"`).join(' or ')}, or null for none.`,
      );
    put('tm', set.matte);
    if (set.matte === null) put('tmInv', null);
  }
  if (set.matte_inverted !== undefined && x.kind !== 'audio')
    put('tmInv', set.matte_inverted ? true : null);
  if (x.kind === 'text') {
    if (set.text !== undefined)
      put('text', String(set.text ?? '').slice(0, 280));
    if (set.font !== undefined)
      put('font', E.FONTS.includes(set.font) ? set.font : x.font);
    if (num(set.size) !== undefined)
      putKeyed('size', clamp(num(set.size), 8, 600));
    if (num(set.weight) !== undefined)
      put('weight', clamp(Math.round(num(set.weight) / 100) * 100, 100, 900));
    if (set.color !== undefined && set.color)
      putKeyed('color', String(set.color).slice(0, 40));
    if (set.background !== undefined)
      put('bg', set.background ? String(set.background).slice(0, 40) : null);
    if (set.align !== undefined)
      put(
        'align',
        ['left', 'center', 'right'].includes(set.align) ? set.align : x.align,
      );
    if (set.position !== undefined)
      put('pos', TEXT_POS.includes(set.position) ? set.position : x.pos);
    if (num(set.letter_spacing) !== undefined)
      putKeyed('ls', num(set.letter_spacing));
    if (num(set.line_height) !== undefined)
      put('lh', clamp(num(set.line_height), 0.6, 3));
    if (num(set.max_width) !== undefined)
      put('wrap', r3(clamp(num(set.max_width), 0.1, 4)));
    if (set.capitals !== undefined) put('upper', set.capitals ? true : null);
    if (set.italic !== undefined) put('italic', set.italic ? true : null);
    if (set.shadow !== undefined)
      put('shadow', set.shadow === false ? false : null);
  }
  if (
    x.html &&
    ['words', 'colors', 'dark_colors', 'mode', 'fonts', 'pictures'].some(
      (k) => set[k] !== undefined,
    )
  ) {
    // Words, colours (each mode's), the mode, fonts and its slots'
    // pictures (library files, by id or facet:asset/<id>) set over the
    // scene's own (scene.js); null for one takes it off, null for all of
    // them every one.
    const merge = (was, by) =>
      by === null
        ? {}
        : Object.fromEntries(
            Object.entries({ ...was, ...(by || {}) }).filter(
              ([, v]) => v != null,
            ),
          );
    const fonts =
      set.fonts && typeof set.fonts === 'object'
        ? Object.fromEntries(
            Object.entries(set.fonts).map(([k, v]) => [
              FONT_ROLE[k.toLowerCase()] || k,
              v,
            ]),
          )
        : set.fonts;
    const pictures =
      set.pictures && typeof set.pictures === 'object'
        ? Object.fromEntries(
            Object.entries(set.pictures).map(([k, v]) => [
              k,
              typeof v === 'string' ? v.replace(/^facet:asset\//, '') : v,
            ]),
          )
        : set.pictures;
    const m = set.mode === undefined ? x.html.m : set.mode;
    const html = cleanCustom({
      t: merge(x.html.t, set.words),
      v: merge(x.html.v, set.colors),
      vd: merge(x.html.vd, set.dark_colors),
      f: merge(x.html.f, fonts),
      m,
      i: merge(x.html.i, pictures),
      h: x.html.h,
    });
    x = { ...x, html };
  }
  if (x.kind === 'shape') {
    // A drawing stays a drawing.
    if (
      set.shape !== undefined &&
      SH.SHAPE_LABEL[set.shape] &&
      (set.shape === 'pen') === (x.shape === 'pen')
    )
      put('shape', set.shape);
    if (num(set.width) !== undefined)
      putKeyed('w', clamp(num(set.width), 8, 8000));
    if (num(set.height) !== undefined)
      putKeyed('h', clamp(num(set.height), 8, 8000));
    // (A shape's colour is its fill.)
    const fill = set.fill !== undefined ? set.fill : set.color;
    if (fill !== undefined)
      putKeyed('fill', fill ? String(fill).slice(0, 40) : null);
    if (set.stroke !== undefined)
      putKeyed('stroke', set.stroke ? String(set.stroke).slice(0, 40) : null);
    if (num(set.stroke_width) !== undefined)
      putKeyed('sw', clamp(num(set.stroke_width), 0, 200) || null);
    if (num(set.corner_radius) !== undefined)
      putKeyed('rad', clamp(num(set.corner_radius), 0, 2000) || null);
    if (num(set.strength) !== undefined)
      put('amt', clamp(num(set.strength), 0, 1));
    if (set.fill_to !== undefined)
      put('fill2', set.fill_to ? String(set.fill_to).slice(0, 40) : null);
    if (set.colors_between !== undefined)
      put(
        'stops',
        Array.isArray(set.colors_between) && set.colors_between.length
          ? set.colors_between
              .slice(0, 16)
              .filter((x) => x && num(x.at) !== undefined && x.color)
              .map((x) => [
                r3(clamp(num(x.at), 0.001, 0.999)),
                String(x.color).slice(0, 40),
              ])
              .sort((a, b) => a[0] - b[0])
          : null,
      );
    if (num(set.angle) !== undefined)
      put('ang', r3(((num(set.angle) % 360) + 360) % 360));
    if (set.dash !== undefined)
      put(
        'dash',
        Array.isArray(set.dash) && num(set.dash[0]) > 0 && num(set.dash[1]) > 0
          ? [
              r3(clamp(num(set.dash[0]), 0.5, 4000)),
              r3(clamp(num(set.dash[1]), 0.5, 4000)),
              ...(num(set.dash[2]) ? [r3(num(set.dash[2]))] : []),
            ]
          : null,
      );
    if (set.pulse !== undefined)
      put(
        'pulse',
        num(set.pulse) > 0 ? r3(clamp(num(set.pulse), 0.3, 20)) : null,
      );
  }
  return x;
}

/** What an export asked for by an agent, the chat or ⌘K makes: 'mp4' (it
    plays on the video edit's node), 'webm' or 'gif' (each a file node
    beside it); true, an older yes, is an MP4; null for none. */
export const EXPORT_FORMATS = ['mp4', 'webm', 'gif'];
export const exportFormat = (v) => {
  if (v === true) return 'mp4';
  const f = String(v ?? '')
    .trim()
    .toLowerCase();
  return EXPORT_FORMATS.includes(f) ? f : null;
};

const SCREEN_SET = [
  'screen_background',
  'inset',
  'window_shadow',
  'motion_blur',
  'zooms',
  'zoom_speed',
  'cursor_size',
  'cursor_smoothing',
  'cursor_style',
  'cursor_tilt',
];
/** Video or picture `c` with the screen look in `set` (SET_FIELDS.screen
    and the rest; screenFx.js): drawn as a screen recording or plain, its
    background, inset, shadow, blur, zooms (timeline seconds as agents give
    them, kept in seconds of its take) and cursor. Any of them makes it a
    screen recording. */
function screenLook(c, set) {
  const any = SCREEN_SET.some((k) => set[k] !== undefined);
  let x = c;
  const tidy = (patch) =>
    Object.fromEntries(
      Object.entries(patch).filter(([, v]) => v !== undefined),
    );
  const put = (k, v) => {
    x = { ...x, [k]: v };
    if (v == null) delete x[k];
  };
  if (!c.rec && (set.screen !== undefined || any)) {
    const on = set.screen === undefined ? true : !!set.screen;
    if (on !== !!c.scr) {
      const p = screenPatch(c, on);
      x = { ...x, ...tidy(p) };
      if (!on) delete x.scr;
    }
  }
  // A soft click at each click it recorded (clickSounds.js): a screen
  // recording's, never what makes a clip one.
  if (set.click_sounds !== undefined) {
    if (!isScreen(x) || x.kind !== 'video')
      throw new Error(
        'click_sounds is for screen recordings made in Fil, which kept where they were clicked: this clip isn’t one.',
      );
    const v = set.click_sounds === true ? CLICK_VOL : num(set.click_sounds);
    put('cks', v > 0 ? r3(clamp(v, 0, 1)) : null);
  }
  if (!any) return x;
  if (!isScreen(x))
    throw new Error(
      'This clip isn’t a screen recording: set screen true to draw it as one.',
    );
  if (set.screen_background !== undefined) {
    const v =
      set.screen_background == null || set.screen_background === 'none'
        ? null
        : String(set.screen_background).toLowerCase();
    if (v && !isBackground(v))
      throw new Error(
        `screen_background is ${BACKGROUNDS.map((b) => b[0]).join(', ')}, a colour (#1c1c1e) or none.`,
      );
    put('bgc', v);
  }
  if (num(set.inset) !== undefined)
    put('pad', r3(clamp(num(set.inset), 0, 0.3)));
  if (num(set.window_shadow) !== undefined) {
    const v = clamp(num(set.window_shadow), 0, 1);
    put('shadow', v ? null : false);
    put('sh', v && v !== 0.5 ? r3(v) : null);
  }
  if (num(set.motion_blur) !== undefined)
    put('mb', r3(clamp(num(set.motion_blur), 0, 1)) || null);
  if (set.zoom_speed !== undefined) {
    if (
      set.zoom_speed != null &&
      !ZOOM_SPEEDS.some((z) => z[0] === set.zoom_speed)
    )
      throw new Error(
        `zoom_speed is ${ZOOM_SPEEDS.map((z) => z[0]).join(', ')}.`,
      );
    put(
      'zsp',
      set.zoom_speed && set.zoom_speed !== 'calm' ? set.zoom_speed : null,
    );
  }
  if (set.zooms !== undefined)
    put('zooms', set.zooms === null ? null : zoomsFromAgent(x, set.zooms));
  const fil = x.kind === 'video';
  if (num(set.cursor_size) !== undefined && fil)
    put('cz', r3(clamp(num(set.cursor_size), 0.6, CURSOR_MAX)));
  if (num(set.cursor_smoothing) !== undefined && fil)
    put('cs', r3(clamp(num(set.cursor_smoothing), 0, 1)));
  if (set.cursor_style !== undefined && fil) {
    if (
      set.cursor_style != null &&
      !CURSOR_STYLES.some((s) => s[0] === set.cursor_style)
    )
      throw new Error(
        `cursor_style is ${CURSOR_STYLES.map((s) => s[0]).join(', ')}.`,
      );
    put(
      'cst',
      set.cursor_style && set.cursor_style !== 'mac' ? set.cursor_style : null,
    );
  }
  if (set.cursor_tilt !== undefined && fil)
    put('ct', set.cursor_tilt ? true : null);
  return x;
}
/** Zooms an agent gives (SET_FIELDS.zooms, timeline seconds) as clip `c`
    keeps them: [at, dur, scale, x?, y?] in seconds of its take, in order,
    each ending where the next starts. */
function zoomsFromAgent(c, list) {
  if (!Array.isArray(list))
    throw new Error(
      'zooms is a list: [{"at":3,"duration":2.5,"scale":1.8}, …].',
    );
  // (In seconds of its take, at its speed as it goes: speedMap.js.)
  const sp = E.speedOf(c);
  const out = list
    .map((z) => {
      const at = num(z?.at),
        dur = num(z?.duration);
      if (at === undefined || !(dur > 0))
        throw new Error(
          'Each zoom has at and duration, in seconds on the timeline.',
        );
      const a = clamp(at, c.at, c.at + c.dur - 0.5);
      const d = Math.min(dur, c.at + c.dur - a);
      const x = num(z.x),
        y = num(z.y);
      const s = clamp(num(z.scale) ?? 1.8, ZOOM_MIN, ZOOM_MAX);
      return [
        r3(fileAt(c, a - c.at)),
        r3(ramped(c) ? fileAt(c, a - c.at + d) - fileAt(c, a - c.at) : d * sp),
        r3(s),
        ...(x !== undefined && y !== undefined
          ? [r3(clamp(x, 0, 1)), r3(clamp(y, 0, 1))]
          : []),
      ];
    })
    .sort((a, b) => a[0] - b[0]);
  out.forEach((z, i) => {
    const next = out[i + 1];
    if (next && z[0] + z[1] > next[0]) z[1] = r3(Math.max(0.3, next[0] - z[0]));
  });
  return out.length ? out : null;
}

const WHEN = { in: 'in', while: 'loop', loop: 'loop', out: 'out' };
const WHEN_NAME = { in: 'in', loop: 'while', out: 'out' };
/** Animations an agent gives (SET_FIELDS.animations) as a clip keeps them
    (anims.js), or why not. */
function animsFromAgent(list, kind) {
  if (!Array.isArray(list))
    throw new Error('animations is a list: [{"when":"in","style":"rise"}, …].');
  const out = list.map((a) => {
    const k = WHEN[a?.when] || 'in';
    const style = String(a?.style ?? a?.type ?? '');
    const ok =
      k === 'loop'
        ? LOOPS.some(([v]) => v === style)
        : animsFor(kind).some(([v]) => v === style);
    if (!ok)
      throw new Error(
        k === 'loop'
          ? `A while animation is ${LOOPS.map((l) => l[0]).join(', ')}.`
          : `An ${k} animation for ${kind === 'text' ? 'words' : kind === 'shape' ? 'a shape' : kind === 'group' ? 'a group' : 'a picture or video'} is ${animsFor(
              kind,
            )
              .map((v) => v[0])
              .join(', ')}.`,
      );
    const by = a.by && a.by !== 'all' ? String(a.by) : undefined;
    const units =
      kind === 'text' ? TEXT_UNITS : kind === 'group' ? GROUP_UNITS : [];
    if (by && !units.some(([v]) => v === by))
      throw new Error(
        kind === 'text'
          ? 'Words play by line, word or letter.'
          : kind === 'group'
            ? 'A group plays by layer.'
            : 'Only words (by line, word or letter) and groups (by layer) play one by one.',
      );
    if (a.ease != null && !normalEase(String(a.ease)))
      throw new Error(`ease is ${EASE_HELP}.`);
    if (
      a.from != null &&
      !(style === 'wipe' && k !== 'loop' && WIPES.some(([v]) => v === a.from))
    )
      throw new Error(
        `from is a wipe's side: ${WIPES.map((w) => w[0]).join(', ')}.`,
      );
    return {
      k,
      type: style,
      dur: num(a.duration) ?? (k === 'loop' ? loopDur(style) : 0.5),
      at: num(a.delay),
      by,
      gap: num(a.stagger),
      order: a.order,
      ease: a.ease ?? undefined,
      amt: num(a.strength),
      n: num(a.rounds),
      ph: num(a.start),
      ...(a.fade === false ? { fade: false } : {}),
      ...(a.behind ? { mask: 0 } : {}),
      ...(a.from ? { from: String(a.from) } : {}),
      ...(a.caret ? { caret: true } : {}),
      ...(a.count_spaces ? { spaces: true } : {}),
    };
  });
  return normAnims(out);
}
/** Clip `c`'s animations in an agent's words (SET_FIELDS.animations). */
function animsToAgent(c) {
  return animsOf(c).map((a) => ({
    when: WHEN_NAME[a.k],
    style: a.type,
    duration: round(a.dur),
    ...(a.at ? { delay: round(a.at) } : {}),
    ...(a.by
      ? {
          by: a.by,
          stagger: round(a.gap ?? 0),
          ...(a.order ? { order: a.order } : {}),
        }
      : {}),
    ...(a.ease ? { ease: a.ease } : {}),
    ...(a.amt != null && a.amt !== 1 ? { strength: round(a.amt) } : {}),
    ...(a.fade === false ? { fade: false } : {}),
    ...(a.mask != null ? { behind: true } : {}),
    ...(a.from ? { from: a.from } : {}),
    ...(a.n ? { rounds: a.n } : {}),
    ...(a.ph ? { start: a.ph } : {}),
    ...(a.caret ? { caret: true } : {}),
    ...(a.spaces ? { count_spaces: true } : {}),
  }));
}
/** Clip `c` with path `list` (SET_FIELDS.path) as its position keyframes. */
function withPath(c, list) {
  if (list === null) {
    const pos = valueAt(c, 'x', 0),
      posy = valueAt(c, 'y', 0);
    const keys = { ...c.keys };
    delete keys.x;
    delete keys.y;
    return {
      ...c,
      x: pos || undefined,
      y: posy || undefined,
      keys: Object.keys(keys).length ? keys : undefined,
      orient: undefined,
    };
  }
  if (!Array.isArray(list) || list.length < 2)
    throw new Error(
      'path is two or more points: [{"at":1,"x":-500,"y":200}, {"at":3,"x":500,"y":200}].',
    );
  const pair = (v) =>
    Array.isArray(v) && v.length === 2 && v.every((n) => num(n) !== undefined)
      ? [clamp(num(v[0]), -20000, 20000), clamp(num(v[1]), -20000, 20000)]
      : null;
  let pts = list
    .map((p) => {
      const at = num(p?.at),
        x = num(p?.x),
        y = num(p?.y);
      if (at === undefined || x === undefined || y === undefined)
        throw new Error(
          'Each point of a path has at (seconds on the timeline), x and y.',
        );
      const out = pair(p.out),
        inn = pair(p.in);
      return {
        t: r3(clamp(at - c.at, 0, c.dur)),
        x: clamp(x, -20000, 20000),
        y: clamp(y, -20000, 20000),
        out: out || (inn ? [-inn[0], -inn[1]] : null),
        in: inn || (out ? [-out[0], -out[1]] : null),
        round: !!p.round && !out && !inn,
        ease: p.ease,
      };
    })
    .sort((a, b) => a.t - b.t)
    .filter((p, i, all) => !i || p.t - all[i - 1].t > 1 / 60);
  pts.forEach((p, i) => {
    if (p.round) pts = roundPoint(pts, i);
  });
  let x = withPoints({ ...c, keys: { ...c.keys, x: [], y: [] } }, pts);
  // Each point's ease to the next.
  for (const p of pts) {
    if (p.ease == null) continue;
    const e = normalEase(String(p.ease));
    if (!e) throw new Error(`A point's ease is ${EASE_HELP}.`);
    const ease = e === 'smooth' ? null : e;
    for (const prop of ['x', 'y'])
      x.keys[prop] = x.keys[prop].map((k) =>
        Math.abs(k[0] - p.t) > 1 / 60
          ? k
          : bendOf(k)
            ? [k[0], k[1], ease, k[3]]
            : ease
              ? [k[0], k[1], ease]
              : [k[0], k[1]],
      );
  }
  return x;
}
/** Where clips `ids`'s middles are, about (frame pixels from the frame's
    middle; words placed by their spot on the frame; a group by its own
    middle). */
function middleOf(e, ids) {
  const F = E.frameOf(e.ratio);
  const list = ids
    .map((id) => E.clipOf(e, id))
    .filter((c) => c && c.kind !== 'audio');
  if (!list.length) return [0, 0];
  const at = (c) => {
    if (c.kind === 'group')
      return [
        (c.px || 0) + valueAt(c, 'x', 0),
        (c.py || 0) + valueAt(c, 'y', 0),
      ];
    const pos = c.kind === 'text' ? c.pos || 'c' : 'c';
    const col = pos.endsWith('l') ? -1 : pos.endsWith('r') ? 1 : 0,
      row = pos.startsWith('t') ? -1 : pos.startsWith('b') ? 1 : 0;
    return [
      col * F.w * 0.3 + valueAt(c, 'x', 0),
      row * F.h * 0.38 + valueAt(c, 'y', 0),
    ];
  };
  const xs = list.map((c) => at(c)[0]),
    ys = list.map((c) => at(c)[1]);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
}

/** One of Fil's inserts (inserts.js) added at `op.at` (0 when left out):
    words, a graphic, B-roll or a scene (over what plays, a scene's words
    and colours set by `set`), a shape, a sound effect, or a transition
    onto the cut nearest `at` (or into scene `op.clip`). */
function addInsert(e, op) {
  const it = INSERT_BY_ID[op.insert];
  if (!it)
    throw new Error(
      `There’s no insert ${op.insert}. Inserts: ${INSERT_IDS.join(', ')}.`,
    );
  const at = Math.max(0, num(op.at) ?? 0);
  if (it.trans) {
    const cuts = E.cutsOf(e);
    const cut =
      op.clip != null
        ? cuts.find((x) => x.clip.id === op.clip)
        : cuts.reduce(
            (best, x) =>
              !best || Math.abs(x.at - at) < Math.abs(best.at - at) ? x : best,
            null,
          );
    if (!cut)
      throw new Error(
        op.clip != null
          ? `Clip ${op.clip} doesn’t follow another scene, so it has no cut for a transition.`
          : 'A transition goes on a cut between two scenes, and there are none yet.',
      );
    return [
      setOne(
        e,
        cut.clip.id,
        { transition: it.trans, transition_duration: num(op.dur) },
        undefined,
      ),
      { clips: [cut.clip.id] },
    ];
  }
  let item = insertItem(it, {
    text: op.text != null ? String(op.text).slice(0, 280) : undefined,
    frame: E.frameOf(e.ratio),
  });
  let place = null;
  if (it.pen) {
    // A drawing from its strokes, in frame pixels.
    const raw = Array.isArray(op.points) ? op.points : [];
    const strokes = (Array.isArray(raw[0]?.[0]) ? raw : [raw])
      .map((st) =>
        Array.isArray(st)
          ? st
              .filter(
                (q) =>
                  Array.isArray(q) &&
                  num(q[0]) !== undefined &&
                  num(q[1]) !== undefined,
              )
              .map((q) => [num(q[0]), num(q[1])])
          : [],
      )
      .filter((st) => st.length > 1)
      .slice(0, 60);
    if (!strokes.length)
      throw new Error(
        'A drawing (insert pen) needs points: its strokes, each a list of [x, y] in frame pixels.',
      );
    const { x, y, ...box } = SH.penBox(strokes, E.frameOf(e.ratio));
    item = { ...item, set: { ...item.set, ...box } };
    place = { x, y };
  }
  let [next, id] = E.addItemAt(e, item, at, laneOf(e, op.lane));
  if (place) next = E.patchClip(next, id, place);
  if (num(op.dur) !== undefined)
    next = E.trimClip(next, id, 'end', at + Math.max(E.MIN_DUR, num(op.dur)));
  if (op.set) next = setOne(next, id, op.set, 0);
  return [next, { clips: [id] }];
}

/** Edit `edit` with commands `ops` applied in order: the edit, and for
    each command what came of it (`{ op, ok, clips?, error? }`). A command
    that can't be done is skipped and says why; the rest still apply.
    `item(ref)` turns `{ node }` or `{ file }` into an item to add. `track`:
    the edit's caption words (captions.js), for changing a caption; the
    track as it is after is returned too (a new one when a caption
    changed). Making captions costs money, so a command asking for them only
    says so (`generate`): the caller makes them. `quiet`: the heard files' quiet
    records (quiet.js, asset → record, null for no sound), for removing pauses;
    `skip(asset)`: files that aren't speech (music). */
export function applyOps(
  edit,
  ops,
  {
    item = () => null,
    track = null,
    quiet = null,
    skip,
    model = () => '',
  } = {},
) {
  let e = edit;
  const results = [];
  // (The edit and captions as they were: a caption's id and word numbers
  // are those the agent read, before this reply's commands.)
  const box = { track, e0: edit, quiet, skip, model };
  for (const raw of ops || []) {
    const op = raw || {};
    try {
      let out;
      const was = e;
      [e, out] = applyOne(e, op, item, box);
      // Chapters start on their scenes still (chapterMarks.js), markers
      // stay on their moments (markers.js), captions' places stay on theirs
      // (captions.js), and groups span their layers (edit.js).
      e = keepLifts(
        was,
        E.fitGroups(
          C.followPlaces(was, MK.followMarkers(was, CH.followChapters(was, e))),
        ),
      );
      results.push({ op: op.op, ok: true, ...out });
    } catch (err) {
      results.push({ op: op.op, ok: false, error: err.message || String(err) });
    }
  }
  return { edit: E.tidyLanes(e), results, track: box.track };
}

function applyOne(e, op, item, box) {
  switch (op.op) {
    case 'captions':
      return captionsOp(e, op);
    case 'cut': {
      // The time from start to end out of every lane, the rest moving up.
      const a = secs(op, 'start'),
        b = secs(op, 'end');
      if (a === undefined || b === undefined || !(b > a))
        throw new Error(
          'Say what to cut: start and end, in seconds on the timeline.',
        );
      return [E.cutSpan(e, Math.max(0, a), b), {}];
    }
    case 'caption':
      return captionOp(e, op, box);
    case 'layers': {
      // An HTML scene opened as layers: read in the browser (sceneLayers.js),
      // so only asked for here, and made by the editor or a studio with
      // the canvas open.
      const c = need(e, op.clip);
      if (!c.html || !c.asset)
        throw new Error(
          `Clip ${c.id} isn’t an HTML scene: only a scene opens as layers.`,
        );
      return [
        e,
        {
          layers: c.id,
          line: `scene ${c.id} opens as layers in Fil, in the browser`,
        },
      ];
    }
    case 'pauses':
      return pausesOp(e, op, box);
    case 'fillers':
      return fillersOp(e, op, box);
    case 'add': {
      if (op.insert != null) return addInsert(e, op);
      // Several nodes or files at once: a story, as Add to video editor.
      const refs = Array.isArray(op.nodes)
        ? op.nodes.map((node) => ({ node }))
        : Array.isArray(op.files)
          ? op.files.map((file) => ({ file }))
          : null;
      if (refs) {
        const items = refs.map((r) => overlaid(itemFor(r, item), op));
        const at =
          secs(op, 'at') !== undefined ? Math.max(0, num(op.at)) : undefined;
        let [next, ids] = E.addItems(e, items, at !== undefined ? { at } : {});
        // Scenes go into the story at the cut nearest `at` when it plays
        // there, as one does (not over it), unless `overlay`.
        const scenes = ids.filter((id) => E.isScene(E.clipOf(next, id)));
        if (
          at !== undefined &&
          scenes.length &&
          !op.overlay &&
          E.sceneAt(e, at)
        ) {
          const home = Object.fromEntries(
            scenes.map((id) => [
              id,
              next.tracks
                .filter((t) => t.kind === E.clipOf(next, id).kind)
                .at(-1)?.id,
            ]),
          );
          // What's added with them (a voiceover, words) goes in with them.
          next = E.insertScenes(next, scenes, at, home, {
            fresh: true,
            riders: ids.filter((id) => !scenes.includes(id)),
          });
        }
        return [next, { clips: ids }];
      }
      const over = op.over != null ? need(e, op.over) : null;
      // Over a clip, a picture or video stays on top (not a scene).
      let it = overlaid(
        itemFor(op, item),
        over ? { ...op, overlay: true } : op,
      );
      let at = secs(op, 'at');
      // Over a clip: from its start (or at), as long as it shows.
      if (over && at === undefined) at = over.at;
      // Over the story with no time said: from its start.
      if (at === undefined && it.ov) at = 0;
      let next, id;
      if (at === undefined) {
        // Scenes after the last; sound under the scenes; words at the start.
        [next, [id]] = E.addItems(e, [it]);
      } else {
        let lane = laneOf(e, op.lane),
          base = e;
        // Over a clip with no lane said: on a lane over its own, so it
        // shows over it, for the time it's put there.
        if (over && !lane) {
          const span =
            num(op.dur) ?? Math.max(E.MIN_DUR, E.endOf(over) - Math.max(0, at));
          it = { ...it, dur: span };
          [base, lane] = E.laneOver(e, it.kind, over, Math.max(0, at), span);
        }
        [next, id] = E.addItemAt(base, it, Math.max(0, at), lane);
        const home = {
          [id]:
            lane || next.tracks.filter((t) => t.kind === it.kind).at(-1)?.id,
        };
        // A scene goes into the story at the cut nearest `at` when the story
        // plays there (or it lands on a scene on its lane); `overlay` (or a
        // free spot on the lane asked for) keeps it on top, where it's put.
        const story = !op.overlay && !lane && E.sceneAt(e, at);
        if (
          E.isScene(E.clipOf(next, id)) &&
          (story || (!op.overlay && E.landsOnScene(next, [id], 0, home)))
        )
          next = E.insertScenes(next, [id], at, home, { fresh: true });
      }
      if (over && E.clipOf(next, id))
        next = E.trimClip(next, id, 'end', over.at + over.dur);
      if (num(op.dur) !== undefined)
        next = E.trimStory(
          next,
          id,
          'end',
          E.clipOf(next, id).at + Math.max(E.MIN_DUR, num(op.dur)),
        );
      const notes = [];
      if (op.set) next = setOne(next, id, op.set, 0, notes);
      return [next, { clips: [id], ...(notes.length ? { notes } : {}) }];
    }
    case 'move': {
      const c = free(e, op.clip);
      const at = secs(op, 'at') ?? c.at;
      const lane = op.lane ? laneOf(e, op.lane) : null;
      const to = lane ? { [c.id]: lane } : {};
      const overlay =
        lane &&
        lane !== c.track &&
        E.isFree(e, lane, at, c.dur, new Set([c.id]));
      if (
        E.isScene(c) &&
        !overlay &&
        (E.inStory(e, c) || E.landsOnScene(e, [c.id], at - c.at, to))
      ) {
        // Into the story at a cut, taking what plays during it, but `alone`.
        const went = op.alone === true ? [] : E.attachedTo(e, [c.id]);
        return [
          E.insertScenes(e, [c.id], E.insertPoint(e, [c.id], at), to, {
            riders: went,
          }),
          { clips: [c.id], ...(went.length ? { with: went } : {}) },
        ];
      }
      return [E.moveClips(e, [c.id], at - c.at, to), { clips: [c.id] }];
    }
    case 'reorder': {
      // Scenes `clips` played end to end in that order, from where the
      // first of them started, the rest of the story making room; each
      // taking what plays during it along (but `alone`).
      const list = clipIds(op).map((id) => free(e, id));
      if (!list.length)
        throw new Error('Name the scenes in the order they should play.');
      if (!list.every(E.isScene))
        throw new Error('Only videos and pictures (scenes) can be reordered.');
      const ridersOf = (id) => (op.alone === true ? [] : E.attachedTo(e, [id]));
      const went = [...new Set(list.flatMap((c) => ridersOf(c.id)))];
      const next = E.reorderScenes(
        e,
        list.map((c) => c.id),
        ridersOf,
      );
      return [
        next,
        {
          clips: list.map((c) => c.id),
          ...(went.length ? { with: went } : {}),
        },
      ];
    }
    case 'trim': {
      const c = free(e, op.clip);
      for (const k of ['start', 'end', 'dur']) secs(op, k);
      let next = e;
      if (
        num(op.from) !== undefined &&
        (c.kind === 'video' || c.kind === 'audio')
      ) {
        // Where in its file it starts, keeping where it is.
        const want = Math.max(0, num(op.from));
        if (E.isScene(c))
          next = E.trimStory(next, c.id, 'start', c.at + timeAt(c, want));
        else {
          // Over the story (a camera, a sound): as long, where it is, no
          // longer than what's left of its file (at its speed as it goes).
          const from =
            c.len > 0 ? Math.min(want, c.len - E.MIN_DUR * E.speedOf(c)) : want;
          const dur =
            c.len > 0
              ? Math.min(
                  c.dur,
                  ramped(c)
                    ? timeAt({ ...c, in: from }, c.len)
                    : (c.len - from) / E.speedOf(c),
                )
              : c.dur;
          next = E.patchClip(next, c.id, {
            in: r3(from) || undefined,
            dur: r3(Math.max(E.MIN_DUR, dur)),
          });
        }
      }
      if (num(op.start) !== undefined)
        next = E.trimStory(next, c.id, 'start', num(op.start));
      const x = E.clipOf(next, c.id);
      if (num(op.dur) !== undefined)
        next = E.trimStory(
          next,
          c.id,
          'end',
          x.at + Math.max(E.MIN_DUR, num(op.dur)),
        );
      else if (num(op.end) !== undefined)
        next = E.trimStory(next, c.id, 'end', num(op.end));
      return [next, { clips: [c.id] }];
    }
    case 'split': {
      const at = secs(op, 'at');
      if (at === undefined)
        throw new Error('Say where to split (at, in seconds).');
      const ids = clipIds(op);
      ids.forEach((id) => free(e, id));
      const [next, made] = E.splitClips(e, ids.length ? ids : null, at);
      if (!made.length) throw new Error(`Nothing to split at ${at} s.`);
      return [next, { clips: made }];
    }
    case 'remove': {
      const ids = clipIds(op);
      if (!ids.length) throw new Error('Name the clips to remove.');
      ids.forEach((id) => free(e, id));
      const ripple =
        op.close_gap === false
          ? false
          : op.close_gap === 'all'
            ? true
            : 'scenes';
      // A scene takes what plays during it (its voiceover), but `alone`.
      const went = ripple && op.alone !== true ? E.attachedTo(e, ids) : [];
      return [
        E.removeClips(e, ids, { ripple, attached: !!went.length }),
        { clips: ids, ...(went.length ? { with: went } : {}) },
      ];
    }
    case 'duplicate': {
      const ids = clipIds(op);
      if (!ids.length) throw new Error('Name the clips to duplicate.');
      const src = ids.map((id) => free(e, id));
      let [next, made] = E.duplicateClips(e, ids);
      if (src.every(E.isScene))
        next = E.insertScenes(
          next,
          made,
          Math.max(...src.map(E.endOf)),
          E.homesOf(made, src),
          { fresh: true },
        );
      return [next, { clips: made }];
    }
    case 'set': {
      const ids = clipIds(op);
      if (!ids.length) throw new Error('Name the clips to change.');
      ids.forEach((id) => free(e, id));
      let next = e;
      const set = op.set || op;
      const notes = [];
      for (const id of ids) next = setOne(next, id, set, num(op.at), notes);
      return [next, { clips: ids, ...(notes.length ? { notes } : {}) }];
    }
    case 'lift': {
      // A camera burned into a video lifted out as its own clip (lift.js), or
      // put back; the box is one the agent has seen, there's no looking here.
      const c = free(e, op.clip);
      if (op.back === true) {
        if (!c.lift && !c.lifted)
          throw new Error(`Clip ${c.id} has no camera lifted out of it.`);
        return [withoutLift(e, c.id), { clips: [c.id] }];
      }
      if (c.lift) {
        if (!LIFT_FILLS.some(([f]) => f === op.fill))
          throw new Error(
            `Clip ${c.id} has its camera lifted out already: to change what fills it, give fill (${LIFT_FILLS.map(([f]) => f).join(', ')}); back: true puts it back.`,
          );
        const next = setFill(e, c.id, op.fill);
        if (op.fill === 'crop' && next === e && fillOf(c) !== 'crop')
          throw new Error(
            'That box leaves too little of the picture to crop to.',
          );
        return [
          next,
          {
            clips: [c.id],
            ...(cameraOf(next, c) ? { camera: cameraOf(next, c).id } : {}),
          },
        ];
      }
      if (!liftable(c))
        throw new Error(
          ramped(c)
            ? `Clip ${c.id}’s speed ramps, and a camera lifted out keeps one speed with its recording: set it one speed first (speed_ramp none).`
            : `Clip ${c.id} isn’t a video with a camera to lift out: not a camera, a scene, a clip in a group or one tilted in 3D.`,
        );
      if (op.fill !== undefined && !LIFT_FILLS.some(([f]) => f === op.fill))
        throw new Error(`fill is ${LIFT_FILLS.map(([f]) => f).join(', ')}.`);
      if (
        op.camera_shape !== undefined &&
        !['circle', 'rounded', 'box'].includes(op.camera_shape)
      )
        throw new Error('camera_shape is circle, rounded or box.');
      const ar = c.ar > 0 ? c.ar : 16 / 9;
      const box = normBox(op.box);
      if (!box)
        throw new Error(
          'box is where the camera is in the picture: [left, top, right, bottom], shares of it (0–1). save_frame shows you the frame.',
        );
      const shape = op.camera_shape === 'circle' ? 'circle' : 'round';
      const spans = Array.isArray(op.spans)
        ? op.spans
            .map((s) => [num(s?.[0]), num(s?.[1])])
            .filter(([a, b]) => a !== undefined && b !== undefined && b > a)
        : null;
      const got = withLift(
        e,
        c.id,
        {
          box: shape === 'circle' ? squareBox(box, ar) : box,
          shape,
          r: op.camera_shape === 'box' ? 0 : 0.1,
          lines: op.fill === 'lines',
        },
        {
          dims: () => ({ w: ar * 1000, h: 1000 }),
          spans: spans?.length ? spans : null,
        },
      );
      if (!got.cams.length)
        throw new Error(
          'Nothing to lift there: its spans are outside this clip.',
        );
      let next = got.edit;
      if (op.fill === 'crop')
        for (const id of got.recs) next = setFill(next, id, 'crop');
      return [next, { clips: got.recs, cameras: got.cams }];
    }
    case 'group': {
      // Clips in a group (moved, sized, turned and animated as one), set
      // as `set` says; its id is the result's. Groups named go in it whole
      // (a group in a group); it goes in the group they're all in.
      const ids = clipIds(op);
      if (!ids.length) throw new Error('Name the clips to group.');
      ids.forEach((id) => free(e, id));
      let [next, gid] = E.groupClips(
        e,
        ids,
        middleOf(
          e,
          E.groupable(e, ids).list.map((c) => c.id),
        ),
      );
      if (!gid)
        throw new Error(
          'Group pictures, videos, words, shapes or groups (not sounds).',
        );
      if (op.name)
        next = E.patchClip(next, gid, { name: String(op.name).slice(0, 60) });
      if (op.set) next = setOne(E.fitGroups(next), gid, op.set, num(op.at));
      return [next, { clips: [gid] }];
    }
    case 'ungroup': {
      // Groups named (or the groups of the layers named) undone, a level
      // each, their layers (a group in one among them) where the group had
      // put them, in the group it was in.
      const ids = clipIds(op);
      const gids = [
        ...new Set(
          ids
            .map((id) => need(e, id))
            .map((c) => (c.kind === 'group' ? c.id : c.grp))
            .filter(Boolean),
        ),
      ];
      if (!gids.length)
        throw new Error('Name a group (or one of its layers) to ungroup.');
      const layers = gids.flatMap((g) => E.membersOf(e, g).map((c) => c.id));
      return [E.ungroupClips(e, gids), { clips: layers }];
    }
    case 'motion': {
      // Clip `clip`'s motion pasted onto `clips` (motionCopy.js), as the
      // clip menu's Paste motion does: all of it, or `part`.
      const from = need(e, op.clip);
      const m = copyMotion(from);
      if (!m)
        throw new Error(
          `Clip ${from.id} has no motion to copy: no animations, slow move or keyframes.`,
        );
      const ids = (Array.isArray(op.clips) ? op.clips : []).filter(
        (id) => id !== from.id,
      );
      if (!ids.length)
        throw new Error('Name the clips to paste its motion on (clips).');
      const part = { animations: 'anims', keyframes: 'keys' }[op.part] || 'all';
      if (part !== 'all' && !motionParts(m)[part])
        throw new Error(`Clip ${from.id} has no ${op.part} to copy.`);
      const to = ids.map((id) => free(e, id));
      const sound = to.find((c) => !canMove(c));
      if (sound)
        throw new Error(
          `Clip ${sound.id} is a sound: motion is for pictures, videos, words, shapes and groups.`,
        );
      const r = pasteMotionOn(e, ids, m, part);
      return [
        r.edit,
        { clips: r.ids, ...(r.left.length ? { left_out: r.left } : {}) },
      ];
    }
    case 'transitions': {
      // One transition (or a cut, null) between every scene and the next.
      const ids = E.cutsOf(e)
        .map((x) => x.clip)
        .filter((c) => !E.trackOf(e, c.track)?.lock)
        .map((c) => c.id);
      if (!ids.length) throw new Error('There are no cuts between scenes yet.');
      let next = e;
      for (const id of ids)
        next = setOne(
          next,
          id,
          {
            transition: op.transition ?? null,
            transition_duration: op.transition_duration,
          },
          undefined,
        );
      return [next, { clips: ids }];
    }
    case 'keyframe': {
      const c = free(e, op.clip);
      if (op.prop === 'crop') {
        if (c.kind !== 'video' && c.kind !== 'image')
          throw new Error(
            `Clip ${c.id} (${c.kind}) has no picture to crop: crop keyframes are for videos and pictures.`,
          );
        const lt = clamp(secs(op, 'at') - c.at, 0, c.dur);
        if (op.remove)
          return [
            {
              ...e,
              clips: e.clips.map((o) =>
                o.id === c.id
                  ? CROP_KEYS.reduce((y, p) => withoutKey(y, p, lt), c)
                  : o,
              ),
            },
            { clips: [c.id] },
          ];
        const k =
          Array.isArray(op.value) && op.value.length === 4
            ? op.value.map((v) => clamp(num(v) ?? NaN, 0, 1))
            : null;
        if (
          !k ||
          !k.every(Number.isFinite) ||
          k[2] - k[0] < 0.02 ||
          k[3] - k[1] < 0.02
        )
          throw new Error(
            'A crop keyframe’s value is [left, top, right, bottom], each 0 to 1 of the picture.',
          );
        const x = CROP_KEYS.reduce((y, p, i) => withKey(y, p, lt, r3(k[i])), c);
        return [
          { ...e, clips: e.clips.map((o) => (o.id === c.id ? x : o)) },
          { clips: [c.id] },
        ];
      }
      let prop = KEYFRAME_PROPS[op.prop];
      if (!prop)
        throw new Error(`Keyframes are for ${KEYFRAME_NAMES.join(', ')}.`);
      if (prop === 'color' && c.kind === 'shape') prop = 'fill';
      const can = keyableFor(c);
      if (!can.includes(prop)) {
        if (prop === 'vol')
          throw new Error(
            `Clip ${c.id} has no sound: volume keyframes are for videos and sounds.`,
          );
        if (prop === 'speed') throw new Error(noRamp(c));
        throw new Error(
          `Clip ${c.id} (${c.kind}) has keyframes for ${can.map((p) => KEY_NAMES[p] || p).join(', ')}.`,
        );
      }
      const at = secs(op, 'at');
      if (at === undefined)
        throw new Error('Say when (at, in seconds on the timeline).');
      const lt = clamp(at - c.at, 0, c.dur);
      let x, note;
      if (op.remove) x = withoutKey(c, prop, lt);
      else {
        const colour = prop === 'color' || prop === 'fill' || prop === 'stroke';
        let v =
          op.value == null
            ? valueAt(c, prop, lt)
            : colour
              ? typeof op.value === 'string' && op.value.trim()
                ? op.value.trim().slice(0, 40)
                : undefined
              : num(op.value);
        if (v == null)
          throw new Error(
            colour
              ? `Give the ${KEY_NAMES[prop] || prop} as a CSS colour (value "#ff453a").`
              : `Give the ${KEY_NAMES[prop] || prop} as a number (value).`,
          );
        if (typeof v === 'number') {
          const k = keyedValue(prop, v);
          if (k !== v) note = keptNote(op.prop, v, KEY_RANGE[prop]);
          v = k;
        }
        note = note || mergedNote(c, op.prop, prop, lt);
        x = withKey(c, prop, lt, v);
        if (op.ease != null) {
          const ease = normalEase(String(op.ease));
          if (!ease) throw new Error(`ease is ${EASE_HELP}.`);
          x.keys[prop] = x.keys[prop].map((k) =>
            Math.abs(k[0] - lt) <= 1 / 60
              ? ease === 'smooth'
                ? [k[0], k[1]]
                : [k[0], k[1], ease]
              : k,
          );
        }
      }
      // A speed keyframe leaves it as long: past its file's end, said.
      const notes = [note, prop === 'speed' && overrunNote(x)].filter(Boolean);
      return [
        { ...e, clips: e.clips.map((o) => (o.id === c.id ? x : o)) },
        { clips: [c.id], ...(notes.length ? { notes } : {}) },
      ];
    }
    case 'lane': {
      const id = laneOf(e, op.lane);
      if (!id) throw new Error('Name the lane.');
      const patch = {};
      for (const k of ['mute', 'hide', 'lock'])
        if (op[k] !== undefined) patch[k] = op[k] ? true : undefined;
      // Its name on the timeline ("" gives it back its own, laneName's).
      if (op.name !== undefined) patch.name = E.laneLabel(op.name);
      let next = E.patchTrack(e, id, patch);
      // Moved straight above another lane (so it shows over it) or under it.
      const by = op.above ?? op.below;
      if (by != null) {
        const other = laneOf(next, by);
        if (other === id)
          throw new Error('Move a lane above or below another lane.');
        const at =
          next.tracks.findIndex((t) => t.id === other) +
          (op.above != null ? 0 : 1);
        const [lo, hi] = E.laneRoom(next, id);
        if (at < lo || at > hi)
          throw new Error(
            'Lanes that are seen (words, shapes, pictures, videos) stay above the sound lanes.',
          );
        next = E.moveLane(next, id, at);
      }
      return [next, { lane: id }];
    }
    case 'settings': {
      let next = { ...e };
      const out = {};
      const shape = op.shape ?? op.ratio;
      if (op.copy)
        throw new Error(
          'A copy in another shape is made over MCP (edit_video) or from the video editor’s shape menu.',
        );
      if (op.scenes !== undefined && !SCENE_FITS.includes(op.scenes))
        throw new Error(`scenes: ${SCENE_FITS.join(', ')}.`);
      if (op.scene_background !== undefined && !isBack(op.scene_background))
        throw new Error(
          'scene_background is auto, blur or a colour (#0b0c10).',
        );
      if (shape !== undefined) {
        if (!SHAPES.includes(shape))
          throw new Error(`Shapes: ${SHAPES.join(', ')}.`);
        // The whole edit laid out for it (reshape.js).
        const made = reshapeEdit(next, shape, {
          scenes: op.scenes ?? 'auto',
          back: op.scene_background ?? 'auto',
        });
        next = made.edit;
        delete next.auto;
        if (made.report) out.line = shapeLine(next);
      } else if (op.scenes !== undefined || op.scene_background !== undefined) {
        // Scenes that don't fill the frame, all at once.
        const mode = op.scenes === 'auto' ? 'fit' : (op.scenes ?? 'fit');
        next = withScenesFit(next, mode, op.scene_background);
        out.line = `${mode === 'fit' ? 'Fit on a background' : 'Filling the frame'}: every scene that doesn’t fill it.`;
      }
      if (op.fps !== undefined) {
        if (!E.FPS_LIST.includes(+op.fps))
          throw new Error(`Frame rates: ${E.FPS_LIST.join(', ')}.`);
        next.fps = +op.fps;
      }
      if (op.background !== undefined)
        next.bg = op.background
          ? String(op.background).slice(0, 40)
          : '#000000';
      if (op.loudness !== undefined) {
        const v =
          op.loudness === null ? -14 : (num(op.loudness) ?? op.loudness);
        if (!LOUD_IDS.includes(v))
          throw new Error(
            `Loudness: ${LOUD_IDS.join(', ')} (LUFS, or "off" to export it as mixed).`,
          );
        next.loud = v === -14 ? undefined : v;
      }
      return [next, out];
    }
    case 'replace': {
      // A scene's file swapped for a node's or a library file's, the clip
      // keeping its place, length, layout, motion, animations and
      // transition (edit.js replaceMedia).
      const c = free(e, op.clip);
      const seen = (x) => x.kind === 'video' || x.kind === 'image';
      if (!seen(c))
        throw new Error(
          `Clip ${c.id} isn’t a video or a picture: only those can have their file replaced.`,
        );
      if (op.node == null && op.file == null)
        throw new Error(
          'Say what replaces it: a node (its picture or video) or a file.',
        );
      const it = itemFor({ node: op.node, file: op.file }, item);
      if (!seen(it))
        throw new Error(
          `${op.node != null ? `Node ${op.node}` : `File ${op.file}`} isn’t a video or a picture.`,
        );
      // `everywhere`: every clip showing its file, each keeping its crop,
      // size, timing and in-point (a new version of one recording).
      if (op.everywhere) {
        const all = E.clipsShowing(e, c.asset).map((x) => x.id);
        return [E.replaceEverywhere(e, c.asset, it), { clips: all }];
      }
      return [
        E.replaceMedia(e, c.id, it, { keepIn: !!op.keep_in }),
        { clips: [c.id] },
      ];
    }
    case 'chapter':
      return chapterOp(e, op);
    case 'marker':
      return markerOp(e, op);
    case 'fix':
      return fixOp(e, op, box);
    case 'undo':
      // (edit_video puts the edit back itself, before any command.)
      throw new Error('undo goes alone, as edit_video’s only command.');
    case 'freeze': {
      // A frame held (freeze.js): at `at` (its end, its last frame, when
      // left out), for `dur` seconds.
      const c = free(e, op.clip);
      const at = secs(op, 'at') ?? E.endOf(c);
      const dur = num(op.dur) ?? FREEZE_DUR;
      if (!(dur > 0) || dur > FREEZE_MAX)
        throw new Error(
          `dur is how long the frame holds, 0.1 to ${FREEZE_MAX} seconds.`,
        );
      const r = freezeAt(e, c.id, E.onFrame(at, e.fps || 30), dur);
      if (r.why) throw new Error(`Clip ${c.id} can’t be frozen: ${r.why}`);
      const f = E.clipOf(r.edit, r.id);
      return [
        r.edit,
        {
          clips: [r.id],
          line: `freeze frame ${r.id} holds ${r3(f.freeze)} s of its file from ${r3(f.at)} to ${r3(E.endOf(f))} s`,
        },
      ];
    }
    case 'slip': {
      // Another part of its file in it, the clip staying put (slipRoll.js).
      const c = free(e, op.clip);
      const why = whyNoSlip(e, c);
      if (why) throw new Error(`Clip ${c.id} can’t slip: ${why}`);
      const by =
        num(op.from) !== undefined ? num(op.from) - (c.in || 0) : num(op.by);
      if (by === undefined)
        throw new Error(
          'Say how far: by (seconds of its file, later; negative earlier) or from (where in its file it starts).',
        );
      const next = slipClip(e, c.id, by);
      const got = r3((E.clipOf(next, c.id).in || 0) - (c.in || 0));
      const [lo, hi] = slipRoom(e, c);
      const notes =
        Math.abs(got - by) > 1e-3
          ? [
              `Its file has room to slip ${r3(lo)} to ${r3(hi)} s, so it slipped ${got} s.`,
            ]
          : [];
      return [
        next,
        {
          clips: [c.id],
          from: r3(E.clipOf(next, c.id).in || 0),
          ...(notes.length ? { notes } : {}),
        },
      ];
    }
    case 'roll': {
      // The cut into `clip` moved, the clip before it longer or shorter
      // as it gets shorter or longer (slipRoll.js).
      const b = free(e, op.clip);
      const a = rollMate(e, b.id);
      if (!a)
        throw new Error(
          `No clip ends where ${b.id} starts, so there’s no cut to roll.`,
        );
      free(e, a.id);
      const by = num(op.by);
      if (by === undefined)
        throw new Error('Say how far: by, seconds later (negative earlier).');
      const next = rollCut(e, b.id, by);
      const got = r3(E.clipOf(next, b.id).at - b.at);
      const [lo, hi] = rollRoom(e, a, b);
      const notes =
        Math.abs(got - by) > 1e-3
          ? [
              `The cut has room to roll ${r3(lo)} to ${r3(hi)} s, so it rolled ${got} s.`,
            ]
          : [];
      return [
        next,
        {
          clips: [a.id, b.id],
          cut: r3(E.clipOf(next, b.id).at),
          ...(notes.length ? { notes } : {}),
        },
      ];
    }
    case 'chapters': {
      // Every chapter at once, or none.
      if (op.remove) return [CH.withChapters(e, []), { chapters: 0 }];
      if (!Array.isArray(op.chapters) || !op.chapters.length)
        throw new Error(
          'Give chapters: a list of {"at": seconds, "name": "…"}, the first at 0 (or "remove": true to take them off).',
        );
      const list = op.chapters.map((c) => ({ at: num(c?.at), name: c?.name }));
      if (list.some((c) => c.at === undefined || c.at < 0))
        throw new Error(
          'Each chapter needs at: where it starts, in seconds on the timeline.',
        );
      const next = CH.withChapters(e, list);
      return [next, { chapters: next.chapters?.length || 0 }];
    }
    default:
      throw new Error(
        `There’s no command ${op.op}. Commands: ${OPS.join(', ')}.`,
      );
  }
}

// One chapter (chapterMarks.js): added at `at` (the part playing there in
// two), or by its id renamed, moved or taken out.
function chapterOp(e, op) {
  const list = e.chapters || [];
  if (op.chapter == null) {
    const at = num(op.at);
    if (at === undefined || at < 0)
      throw new Error(
        'Say where the chapter starts: at, in seconds (or chapter, an id from get_video, to change one).',
      );
    const [next, id] = CH.addChapter(e, at, op.name ?? '');
    // One there already: renamed, when a name was given.
    if (next === e)
      return [
        op.name != null ? CH.setChapter(e, id, { name: op.name }) : e,
        { chapter: id },
      ];
    return [next, { chapter: id }];
  }
  const c = list.find((x) => x.id === op.chapter);
  if (!c)
    throw new Error(
      `There’s no chapter ${op.chapter}. get_video lists each one’s id.`,
    );
  if (op.remove) return [CH.removeChapter(e, c.id), { chapter: c.id }];
  const at = num(op.at);
  if (at !== undefined) {
    if (list[0].id === c.id)
      throw new Error(
        'The first chapter starts at 0:00, as YouTube has it: move the next one instead.',
      );
    const there = list.find(
      (x) => x.id !== c.id && Math.abs(x.at - at) < E.CHAPTER_GAP,
    );
    if (there) throw new Error(`Chapter ${there.id} starts there already.`);
  }
  if (at === undefined && op.name === undefined)
    throw new Error('Say what changes: name, at, or remove.');
  return [CH.setChapter(e, c.id, { name: op.name, at }), { chapter: c.id }];
}

// One marker (markers.js): added at `at`, or by its id changed (its note,
// colour or time), made a chapter, or taken out.
function markerOp(e, op) {
  const color = op.color == null ? undefined : String(op.color).toLowerCase();
  if (color !== undefined && !E.MARKER_COLORS.includes(color))
    throw new Error(`A marker's colour is ${E.MARKER_COLORS.join(', ')}.`);
  if (op.marker == null) {
    const at = secs(op, 'at');
    if (at === undefined || at < 0)
      throw new Error(
        'Say where the marker goes: at, in seconds (or marker, an id from get_video, to change one).',
      );
    const [next, id] = MK.addMarker(e, at, { name: op.name ?? '', color });
    if (!id) throw new Error(MK.FULL);
    // One there already: changed as asked.
    if (next === e)
      return [
        markerSet(e, id, { name: op.name ?? undefined, color }),
        { marker: id },
      ];
    return [next, { marker: id }];
  }
  const m = (e.markers || []).find((x) => x.id === op.marker);
  if (!m)
    throw new Error(
      `There’s no marker ${op.marker}. get_video lists each one’s id.`,
    );
  if (op.remove) return [MK.removeMarker(e, m.id), { marker: m.id }];
  if (op.make_chapter === true) {
    const [next, ch] = MK.markerToChapter(e, m.id);
    if (!ch)
      throw new Error(
        'It can’t be a chapter there: past the end, or too close to another chapter.',
      );
    return [next, { chapter: ch }];
  }
  const at = secs(op, 'at');
  if (at === undefined && op.name === undefined && color === undefined)
    throw new Error(
      'Say what changes: name, color, at, make_chapter (true makes it a chapter) or remove.',
    );
  return [markerSet(e, m.id, { at, name: op.name, color }), { marker: m.id }];
}
// Marker `id` changed as `patch` says, or why not: a longer note with no room for it.
function markerSet(e, id, patch) {
  const next = MK.setMarker(e, id, patch);
  const m = (e.markers || []).find((x) => x.id === id);
  const said = String(patch.name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, E.MARKER_NAME_MAX);
  if (next === e && patch.name !== undefined && m && said !== (m.name || ''))
    throw new Error(MK.FULL);
  return next;
}

// The captions as a whole: made (by the caller), shown or not, their look
// (a preset, then settings by name), or taken off.
/* Removing pauses and filler words (tighten.js): every cut found, but
   those `skip` names (numbers from 1, as a preview lists them); `preview`
   lists them and changes nothing. */
const namesOf = (e, assets) =>
  assets
    .map((a) => `“${e.clips.find((c) => c.asset === a)?.name || 'a sound'}”`)
    .join(', ');
function picked(list, op) {
  const skip = new Set(
    (Array.isArray(op.skip) ? op.skip : [])
      .map(num)
      .filter((n) => n !== undefined),
  );
  return list.filter((_, i) => !skip.has(i + 1));
}
function tightened(e, op, cuts, all, what) {
  const out = {
    cuts: all.map((c, i) => ({ n: i + 1, ...c, cut: r3(c.end - c.at) })),
    saved: T.savedBy(cuts),
  };
  const list = all.map(
    (c, i) => `  ${i + 1}. ${T.cutLine(c)}${cuts.includes(c) ? '' : ' (left)'}`,
  );
  const n = (k) => `${k} ${what}${k === 1 ? '' : 's'}`;
  if (op.preview)
    return [
      e,
      {
        ...out,
        line: `${all.length ? `${n(all.length)} found, ${out.saved.toFixed(1)} s in all` : `No ${what}s found`} (a preview: nothing cut)${list.length ? ':\n' + list.join('\n') : ''}`,
      },
    ];
  return [
    cuts.length ? T.applyCuts(e, cuts) : e,
    {
      ...out,
      line: `${cuts.length ? `${n(cuts.length)} cut, ${out.saved.toFixed(1)} s shorter` : `No ${what}s cut`}${list.length ? ':\n' + list.join('\n') : ''}`,
    },
  ];
}
function pausesOp(e, op, box) {
  const over = num(op.longer_than) ?? T.PAUSE.over,
    keep = num(op.keep) ?? T.PAUSE.keep;
  const [lo, hi] = T.PAUSE_RANGE.over;
  if (!(over >= lo && over <= hi))
    throw new Error(
      `longer_than is in seconds, ${lo}–${hi} (${T.PAUSE.over} as Fil has it).`,
    );
  if (!(keep >= 0 && keep < over))
    throw new Error(
      `keep is the seconds left of each pause, from 0 to under longer_than (${T.PAUSE.keep} as Fil has it).`,
    );
  const plan = T.pausesIn(e, box.quiet || {}, { over, keep, skip: box.skip });
  if (plan.missing.length)
    throw new Error(
      `Fil hasn’t measured the sound of ${namesOf(e, plan.missing)} yet: pauses are measured from the sound itself, which Fil’s video editor does when this edit is open there. Ask the user to open it in Fil once, then try again.`,
    );
  if (!plan.voices)
    throw new Error(
      'Nothing in this video is heard saying anything, so there are no pauses to remove.',
    );
  // Long pauses where a video plays are left unless asked for.
  const all = plan.cuts;
  return tightened(
    e,
    op,
    picked(all, op).filter((c) => !c.long || op.long),
    all,
    'pause',
  );
}
function fillersOp(e, op, box) {
  const only = Array.isArray(op.only)
    ? op.only.filter((k) => T.FILLER_KINDS.includes(k))
    : T.FILLER_KINDS;
  if (!only.length)
    throw new Error(`only: some of ${T.FILLER_KINDS.join(', ')}.`);
  const plan = T.fillersIn(e, box.track, box.quiet || {}, {
    only,
    skip: box.skip,
  });
  if (!plan.voices)
    throw new Error(
      'Nothing in this video is heard saying anything, so there are no filler words to remove.',
    );
  // No words anywhere: there's nothing to go on. Some files without any (an
  // end card nobody speaks over): the rest are gone through, and it says so.
  if (plan.missing.length === plan.files)
    throw new Error(
      `There are no words for ${namesOf(e, plan.missing)} yet: filler words are found in what’s said, so make captions first ({"op":"captions","generate":"new","on":false} makes them without showing them, priced by the length of sound), then remove filler words.`,
    );
  const all = plan.cuts;
  const [next, out] = tightened(e, op, picked(all, op), all, 'filler word');
  if (plan.blocked)
    out.line += `\n(${plan.blocked} more left where someone else is speaking at the same time.)`;
  if (plan.missing.length)
    out.line += `\n(Skipped ${namesOf(e, plan.missing)}: no words, so no filler words to find there. If someone speaks in ${plan.missing.length === 1 ? 'it' : 'them'}, make captions first: {"op":"captions","generate":"new","on":false}.)`;
  return [next, { ...out, blocked: plan.blocked, skipped: plan.missing }];
}

function captionsOp(e, op) {
  if (op.remove) {
    const next = { ...e };
    delete next.cap;
    return [next, {}];
  }
  let cap = C.capOf(e) || { on: true };
  if (op.preset !== undefined) {
    if (!C.CAP_PRESETS[op.preset])
      throw new Error(`Caption looks: ${CAP_PRESET_KEYS.join(', ')}.`);
    cap = C.withPreset(cap, op.preset);
  }
  if (op.look && typeof op.look === 'object') cap = C.setCapStyle(cap, op.look);
  if (op.on !== undefined) cap = { ...cap, on: !!op.on };
  // Where they sit for stretches of time, instead of where the look puts
  // them (every one there was replaced; a later range wins over an earlier).
  if (op.ranges !== undefined) {
    if (!Array.isArray(op.ranges))
      throw new Error(
        'ranges is a list, [{"start":4.1,"end":5,"position":"bottom","offset":-380}], or [] for none.',
      );
    const S = C.styleOf(cap);
    let next = C.withPlaces(cap, []);
    for (const r of op.ranges) {
      const a = num(r?.start),
        b = num(r?.end);
      if (a === undefined || b === undefined || !(b - a >= 0.05))
        throw new Error(
          'Each range has a start and an end, in seconds on the timeline, the end after the start.',
        );
      const place = C.placeOf(r, S);
      if (!place)
        throw new Error('A range’s position is bottom, middle or top.');
      next = C.withPlace(next, a, b, place);
    }
    cap = next;
  }
  const out = {};
  if (op.generate) {
    if (!C.soundsOf(e).length)
      throw new Error(
        'Nothing in this video is heard: add a voiceover, a sound or a video with sound first.',
      );
    out.generate = op.generate === 'new' ? 'new' : 'all';
    // Made but not shown (words to find filler words in).
    if (op.on === false) out.hide = true;
    if (op.service !== undefined) {
      if (!C.CAPTION_SERVICES[op.service])
        throw new Error(
          `Caption services: ${Object.keys(C.CAPTION_SERVICES).join(', ')}.`,
        );
      out.service = op.service;
    }
  } else if (
    !cap.file &&
    op.preset === undefined &&
    !op.look &&
    op.on === undefined &&
    op.ranges === undefined
  )
    throw new Error(
      'There are no captions yet: make them with {"op":"captions","generate":true}.',
    );
  return [{ ...e, cap }, out];
}
// One caption, by its id (get_video lists them): its words, its time, or
// split, merged with the next, or taken out.
function captionOp(e, op, box) {
  const cap = C.capOf(e);
  if (!cap?.file)
    throw new Error(
      'There are no captions yet: make them with {"op":"captions","generate":true}.',
    );
  if (!box.track) throw new Error('The captions couldn’t be read. Try again.');
  const cues = C.cuesOf(e, box.track);
  // The caption as the agent read it (several commands in one reply each
  // name one from that list: a cut before had split its clip and renamed
  // the rest, a fix had moved their words), and where its words are now.
  box.read ||= C.cuesOf(box.e0 || e, box.track);
  const was = box.read.find((c) => c.id === op.caption);
  const now = (i) =>
    (box.shifts || []).reduce(
      (x, [asset, j, d]) => (asset === was.asset && x >= j ? x + d : x),
      i,
    );
  const cue = was
    ? cues.find(
        (c) =>
          c.asset === was.asset &&
          was.words.some((w) => c.words.some((x) => x.i === now(w.i))),
      )
    : cues.find((c) => c.id === op.caption);
  if (!cue)
    throw new Error(
      was
        ? `Caption ${op.caption}’s words aren’t in the video any more.`
        : `There’s no caption ${op.caption}. get_video with captions "list" shows each one’s id.`,
    );
  const placing = op.position !== undefined || op.offset !== undefined;
  if (
    placing &&
    op.position != null &&
    op.position !== 'default' &&
    !C.placeOf({ position: op.position }, C.styleOf(cap))
  )
    throw new Error(
      'position is bottom, middle or top, or default (where the rest are then).',
    );
  const read = was || cue;
  const clip = E.clipOf(e, cue.clip);
  // Its words cut out of the video (all of them, or some by number).
  if (op.cut || Array.isArray(op.cut_words)) {
    const words = C.transcriptOf(cues, box.track);
    let [a, b] = Array.isArray(op.cut_words)
      ? op.cut_words.map((n) => Math.round(num(n)))
      : [1, read.words.length];
    if (!(a >= 1 && b >= a && b <= read.words.length))
      throw new Error(
        `cut_words is [first, last] of this caption’s words, 1–${read.words.length}.`,
      );
    // Those words where they are now (one cut already isn't).
    const at = read.words
      .slice(a - 1, b)
      .map((w) =>
        words.findIndex(
          (x) => x.asset === read.asset && x.i === (was ? now(w.i) : w.i),
        ),
      )
      .filter((k) => k >= 0);
    if (!at.length) throw new Error('Those words are cut out already.');
    const span = C.cutSpanOf(words, Math.min(...at), Math.max(...at));
    return [
      E.cutSpan(e, span[0], span[1]),
      { caption: cue.id, cut: r3(span[1] - span[0]) },
    ];
  }
  let t = box.track;
  if (op.remove) t = C.removeCue(t, cue);
  else if (op.merge) t = C.mergeCue(t, cue);
  else if (num(op.split_after) !== undefined) {
    const k = Math.round(num(op.split_after));
    if (!(k >= 1 && k < read.words.length))
      throw new Error(
        `split_after is a word of this caption’s, 1–${read.words.length - 1}.`,
      );
    const there = was
      ? cue.words.findIndex((w) => w.i === now(read.words[k].i))
      : k;
    if (!(there > 0))
      throw new Error('That word isn’t in this caption any more.');
    t = C.splitCue(t, cue, there);
  } else {
    if (num(op.nudge) !== undefined)
      t = C.nudgeCue(t, cue, clip, clamp(num(op.nudge), -10, 10));
    if (num(op.start) !== undefined || num(op.end) !== undefined) {
      const moved =
        C.cuesOf({ ...e }, t).find(
          (c) => c.asset === cue.asset && c.i === cue.i,
        ) || cue;
      t = C.retimeCue(t, moved, clip, { at: num(op.start), end: num(op.end) });
    }
    if (op.text !== undefined)
      t = C.setCueText(t, { ...cue }, String(op.text).slice(0, 400));
  }
  let next = e;
  if (t !== box.track) {
    // Words added or taken out move those after them in the file's list.
    const d =
      (t.words[cue.asset]?.length ?? 0) -
      (box.track.words[cue.asset]?.length ?? 0);
    if (d) (box.shifts ||= []).push([cue.asset, cue.j, d]);
    box.track = t;
    next = { ...e, cap: { ...cap, file: C.trackId(t), n: C.wordCount(t) } };
  }
  if (placing && !op.remove) next = placeCue(next, op, cue, t);
  return [next, { caption: cue.id }];
}
// A caption at a place of its own for its time as it is now (its stretch
// over the places there), or with position "default" back where the rest
// are then. An offset alone keeps where it is and moves it from there.
function placeCue(e, op, cue, track) {
  const cap = C.capOf(e);
  const now =
    C.cuesOf(e, track).find((c) => c.asset === cue.asset && c.i === cue.i) ||
    cue;
  if (op.position === null || op.position === 'default')
    return { ...e, cap: C.withPlace(cap, now.at, now.end, null) };
  const place = C.placeOf(op, C.styleAt(cap, (now.at + now.end) / 2));
  return { ...e, cap: C.withPlace(cap, now.at, now.end, place) };
}

// Clip `c` behind the person in a camera under it (behind.js), as
// set.behind_person says: true for the camera under it, a lane's id for the
// camera on that lane, false or null for in front again.
function behindPerson(e, c, v, notes) {
  if (v === null || v === false) {
    const { behind: _b, ...rest } = c;
    return rest;
  }
  if (!canBehind(c))
    throw new Error(
      `Clip ${c.id} can’t sit behind a person: words, shapes, pictures, HTML scenes and B-roll can, ${c.rec || c.lifted ? 'and it’s a recording' : c.kind === 'group' ? 'set on its layers' : c.kind === 'audio' ? 'and it’s a sound' : 'and it’s a screen recording'}.`,
    );
  const under = camerasUnder(e, c);
  const lanes = under
    .map((id) => `${id} (${E.laneName(e, E.trackOf(e, id))})`)
    .join(', ');
  if (v === true || v === 'auto') {
    if (!under.length)
      notes.push(
        `No camera plays under clip ${c.id} while it shows, so no one is drawn over it yet: it sits behind the person in a video on a lane under its own.`,
      );
    return { ...c, behind: true };
  }
  if (typeof v !== 'string' || !E.trackOf(e, v))
    throw new Error(
      `behind_person is true (the camera under it), a lane’s id${under.length ? ` (${lanes})` : ''}, or false.`,
    );
  if (!namedLane(e, { ...c, behind: v }))
    throw new Error(
      `Lane ${v} isn’t under clip ${c.id}’s lane (${c.track}), so its camera can’t be drawn over it${under.length ? `: cameras under it are on ${lanes}` : ''}.`,
    );
  if (!under.includes(v))
    notes.push(
      `Nothing on lane ${v} plays a video of someone while clip ${c.id} shows, so no one is drawn over it yet${under.length ? `: cameras under it are on ${lanes}` : ''}.`,
    );
  return { ...c, behind: v };
}

/* Check takes' presses (takeCheck.js), made as the inspector's buttons
   make them: one finding's (by its clip, kind and side, as check_takes lists
   them), or every one there is (`all`), each looked for afresh after the
   last, as the inspector checks again after each press. What only
   recording again can fix is said, not done. */
const PRESSES_MOST = 40;
function fixOp(e, op, box) {
  const all = op.all === true;
  if (!all && !op.clip)
    throw new Error(
      'Say which: clip (with kind, and side for a cut, as check_takes lists them), or all: true for every press there is.',
    );
  if (op.kind != null && !FINDING_KINDS.includes(op.kind))
    throw new Error(
      `kind is one of ${FINDING_KINDS.join(', ')}, as check_takes says.`,
    );
  if (op.side != null && op.side !== 'start' && op.side !== 'end')
    throw new Error('side is start or end (a cut).');
  const track = box.track || { words: {} };
  const info = {
    model: box.model || (() => ''),
    words: (id) => !!track.words?.[id]?.length,
    quiet: (id) =>
      box.quiet && Object.hasOwn(box.quiet, id) ? box.quiet[id] : undefined,
  };
  const wants = (f) =>
    (all || f.clip === op.clip) &&
    (op.kind == null || f.kind === op.kind) &&
    (op.side == null || f.side === op.side);
  // Two recordings heard at once: which to keep is the person's (or the
  // agent's, by clip), never every one's.
  const both = (f) =>
    f.kind === 'voices' && ['cam', 'mic'].includes(E.clipOf(e, f.clip)?.rec);
  const may = (f) => pressable(f) && !(all && both(f));
  const done = [],
    clips = new Set(),
    tried = new Set();
  let left = [];
  for (let k = 0; k < PRESSES_MOST; k++) {
    const found = checkTakes(e, track, info).findings.filter(wants);
    const f = found.find((x) => may(x) && !tried.has(findingKey(x)));
    left = found.filter((x) => x !== f);
    if (!f) break;
    tried.add(findingKey(f));
    const next = fixFinding(e, f.fix);
    if (next === e) continue;
    e = next;
    done.push(
      `${f.fix.label} (${f.kind}${f.side ? ` ${f.side}` : ''} on clip ${f.clip})`,
    );
    for (const id of [f.clip, f.with, f.fix.clip, f.fix.with, f.fix.from])
      if (id && E.clipOf(e, id)) clips.add(id);
    if (!all) {
      left = checkTakes(e, track, info).findings.filter(wants);
      break;
    }
  }
  if (!done.length) {
    if (!left.length)
      throw new Error(
        all
          ? 'check_takes finds nothing to press.'
          : `check_takes finds nothing${op.kind ? ` of kind ${op.kind}` : ''}${op.side ? ` at its ${op.side}` : ''} on clip ${op.clip}.`,
      );
    throw new Error(
      `Nothing there has a press to make: ${left
        .slice(0, 4)
        .map(
          (f) =>
            `${f.text}${f.fix && !pressable(f) ? ' (only recording it again fixes it)' : ''}`,
        )
        .join(' ')}`,
    );
  }
  const notes = left.length
    ? [
        `still to look at: ${left
          .slice(0, 8)
          .map(
            (f) =>
              `${f.kind} on clip ${f.clip}${f.fix && !pressable(f) ? ' (record it again)' : all && both(f) ? ' (two recordings at once: say which to turn off, by clip)' : ''}`,
          )
          .join(
            ', ',
          )}${left.length > 8 ? `, and ${left.length - 8} more` : ''}`,
      ]
    : [];
  return [
    e,
    {
      clips: [...clips],
      line: `pressed ${done.length}: ${done.join('; ')}`,
      ...(notes.length ? { notes } : {}),
    },
  ];
}

function setOne(e, id, set, at, notes = []) {
  const c = need(e, id);
  const lt = at === undefined ? 0 : at - c.at;
  let x = setClip(camLook(e, c, set, lt, at), set, lt);
  if (set.behind_person !== undefined)
    x = behindPerson(e, x, set.behind_person, notes);
  for (const n of keptNotes(set, c)) if (!notes.includes(n)) notes.push(n);
  // Click sounds on a screen recording not made in Fil: its clicks are heard
  // only where its file kept them (a Fil take copied in).
  if (x.cks > 0 && !c.cks && x.rec !== 'screen')
    notes.push(
      'click_sounds are heard only where a screen recording made in Fil kept its clicks; this one wasn’t recorded in Fil, so it may stay silent.',
    );
  for (const [name, prop] of Object.entries(KEY_PROPS)) {
    const n = num(set[name]) !== undefined && mergedNote(c, name, prop, lt);
    if (n && !notes.includes(n)) notes.push(n);
  }
  // A picture or video sized in pixels (as cropped and fitted now).
  if (x.kind === 'video' || x.kind === 'image') {
    const s = pixelScale(e, x, set);
    if (s !== undefined) {
      const v = keyedValue('scale', s);
      if (v !== s)
        notes.push(
          `${num(set.width) !== undefined ? `width ${r3(num(set.width))}` : `height ${r3(num(set.height))}`} needs size ${r3(s)}, ${s < v ? 'under its least' : 'over its most'}, so it’s ${v}`,
        );
      x = x.keys?.scale?.length
        ? withKey(x, 'scale', clamp(lt, 0, x.dur), r3(v))
        : { ...x, scale: r3(v) };
    }
  }
  let next = { ...e, clips: e.clips.map((o) => (o.id === id ? x : o)) };
  // Studio Sound or its own sound, for every clip of its take (the
  // inspector's switch: VideoEditor.jsx), as its file was made.
  if (set.studio_sound !== undefined) {
    const cl = c.clean;
    if (typeof set.studio_sound !== 'boolean')
      throw new Error(
        'studio_sound is true (its Studio Sound) or false (its own sound).',
      );
    if (!cl?.id)
      throw new Error(
        cl?.job
          ? `Clip ${id}’s Studio Sound is still being made: try again once get_video says it’s on.`
          : cl?.err
            ? `Clip ${id}’s Studio Sound failed: ${cl.err}`
            : `Clip ${id} has no Studio Sound: fix_cameras with fix ["studio_sound"] makes it (it costs money).`,
      );
    const clean = set.studio_sound
      ? (({ off: _off, ...on }) => on)(cl)
      : { ...cl, off: true };
    next = {
      ...next,
      clips: next.clips.map((o) =>
        o.asset === c.asset && o.clean?.id === cl.id ? { ...o, clean } : o,
      ),
    };
  }
  // A J or L cut, kept to the room the cut into it has (splits.js).
  if (num(set.sound_lead) !== undefined) {
    if (!cutInto(next, id))
      throw new Error(
        `Clip ${id} doesn’t follow another scene, so it has no cut for a J or L cut.`,
      );
    next = withSplit(next, id, num(set.sound_lead));
  }
  // Speed keeps the part of the file it plays, all at one speed or ramped
  // (speedMap.js).
  const sp = num(set.speed);
  if (sp !== undefined && (c.kind === 'video' || c.kind === 'audio'))
    next = E.setSpeed(
      {
        ...next,
        clips: next.clips.map((o) =>
          o.id === id ? { ...x, speed: c.speed, dur: c.dur } : o,
        ),
      },
      id,
      clamp(sp, SPEED_MIN, SPEED_MAX),
    );
  if (set.speed_ramp !== undefined) {
    const kind =
      set.speed_ramp == null || set.speed_ramp === 'none'
        ? null
        : String(set.speed_ramp);
    if (kind && !RAMPS.some(([v]) => v === kind))
      throw new Error(
        `speed_ramp is ${RAMPS.map(([v]) => v).join(', ')} or none.`,
      );
    if (!keyableFor(c).includes('speed')) throw new Error(noRamp(c));
    next = E.setRamp(next, id, kind);
  }
  return next;
}

/* Reading an edit back. */
const round = (n) => (typeof n === 'number' ? r3(n) : n);
/** Clip `c` as plain fields, the defaults left out (`name(c)`: what it's
    called, `file(c)`: its file's details). */
export function describeClip(c, { name, file, camera } = {}) {
  const d = {
    id: c.id,
    kind: c.kind,
    lane: c.track,
    start: round(c.at),
    duration: round(c.dur),
    end: round(c.at + c.dur),
  };
  if (c.kind === 'text') d.text = c.text;
  else {
    d.name = name?.(c) || c.name || undefined;
    if (c.node) d.node = c.node;
    if (c.asset) d.file = c.asset;
    const f = file?.(c);
    if (f) Object.assign(d, f);
    // A freeze frame (freeze.js): the one moment of its file it shows.
    if (E.isFreeze(c)) d.freeze_frame = round(c.freeze);
    else if (c.in) d.from = round(c.in);
    if (c.len) d.file_length = round(c.len);
    // One of Fil's inserts, and played over the story (B-roll, a graphic).
    if (kitInsert(c.asset)) d.insert = kitInsert(c.asset).id;
    if (c.ov) d.over = true;
    if (c.hard) d.hard_cut = true;
    // A recording (record.js): the camera, recorded here by the person
    // (a placeholder until they do), and how it shows.
    if (c.rec) {
      d.recording = c.rec === 'cam' ? 'camera' : c.rec;
      if (!c.asset) d.recorded = false;
      if (c.mask) d.shape = c.mask === 'round' ? 'rounded' : c.mask;
      if (c.rec === 'cam' && c.box) d.camera_box = c.box;
      if (c.rec === 'cam' && c.fill) d.camera_size = c.fill;
      if (c.rec === 'cam' && c.fill && c.split) d.camera_split = c.split;
    }
    // A camera burned into it lifted out as its own clip (lift.js).
    if (c.lift)
      d.camera_lifted = {
        box: c.lift.box,
        shape: c.lift.shape === 'circle' ? 'circle' : 'rounded',
        fill: fillOf(c),
      };
    if (c.lifted)
      d.lifted_camera =
        'Shows the box of the video it came from, silent: its sound stays on that video. Recording over it makes it a take.';
    // (The two share this while they stay in step.)
    if (c.lf) d.lifted_pair = c.lf;
    // A screen recording's look (screenFx.js), its zooms in timeline seconds.
    if (isScreen(c)) {
      if (!c.rec) d.screen = true;
      const sp = E.speedOf(c);
      if (c.zooms?.length)
        d.zooms = zoomsOf(c).map((z) => ({
          at: round(c.at + timeAt(c, z.at)),
          duration: round(
            ramped(c) ? timeAt(c, z.at + z.dur) - timeAt(c, z.at) : z.dur / sp,
          ),
          scale: round(z.s),
          ...(z.x != null ? { x: round(z.x), y: round(z.y) } : {}),
        }));
      if (c.zsp) d.zoom_speed = c.zsp;
      d.screen_background = isBackground(c.bgc) ? c.bgc : 'none';
      if (isBackground(c.bgc)) {
        d.inset = round(c.pad ?? 0.06);
        d.window_shadow = c.shadow === false ? 0 : round(c.sh ?? 0.5);
      }
      if (c.rad) d.corner_radius = round(c.rad);
      if (c.mb) d.motion_blur = round(c.mb);
      if (c.cz != null) d.cursor_size = round(c.cz);
      if (c.cst) d.cursor_style = c.cst;
      if (c.ct) d.cursor_tilt = true;
      if (c.cks > 0) d.click_sounds = round(c.cks);
    }
    // An HTML scene, and the words and colours set over its own.
    if (c.html) {
      d.scene = true;
      if (c.html.t && Object.keys(c.html.t).length) d.words = c.html.t;
      if (c.html.v && Object.keys(c.html.v).length) d.colors = c.html.v;
      if (c.html.vd && Object.keys(c.html.vd).length) d.dark_colors = c.html.vd;
      if (c.html.m) d.mode = c.html.m;
      if (c.html.f && Object.keys(c.html.f).length) d.fonts = c.html.f;
      if (c.html.i && Object.keys(c.html.i).length)
        d.pictures = Object.fromEntries(
          Object.entries(c.html.i).map(([k, id]) => [k, `facet:asset/${id}`]),
        );
    }
  }
  const add = (k, v) => v !== undefined && v !== null && (d[k] = round(v));
  if (c.kind === 'shape') {
    const { w, h } = SH.shapeSize(c);
    d.shape = SH.SHAPE_LABEL[c.shape] ? c.shape : 'rect';
    add('width', w);
    if (!SH.LINE_SHAPES.includes(d.shape)) add('height', h);
    add('fill', c.fill);
    add('stroke', c.stroke);
    if (c.stroke) add('stroke_width', c.sw ?? 10);
    add('corner_radius', c.rad);
    if (SH.LENS_SHAPES.includes(d.shape))
      add('strength', c.amt ?? (d.shape === 'spot' ? 0.6 : 0.5));
    add('fill_to', c.fill2);
    if (Array.isArray(c.stops) && c.stops.length)
      d.colors_between = c.stops.map(([at, color]) => ({ at, color }));
    if (d.shape === 'grad') add('angle', c.ang);
    if (Array.isArray(c.dash)) d.dash = c.dash.slice(0, 2);
    add('pulse', c.pulse);
    if (d.shape === 'pen') d.strokes = SH.penStrokes(c).length;
  }
  if (c.speed && c.speed !== 1) add('speed', c.speed);
  // A speed ramp (speedMap.js): its speed keyframes are with the others,
  // and the part of its file it plays follows them.
  if (ramped(c)) {
    d.speed_ramp = true;
    d.plays_file = [round(c.in || 0), round(fileAt(c, c.dur))];
  }
  if (overrun(c))
    d.file_runs_out = `${round(overrun(c))} s before its end: ${c.kind === 'video' ? 'its last frame holds, silent' : 'silent'} from there`;
  if (c.fit === 'contain') add('fit', 'fit');
  if (hasBack(c)) add('fit_background', c.back);
  if (Array.isArray(c.crop) && c.kind !== 'text' && c.kind !== 'shape')
    d.crop = c.crop.map(round);
  // A camera in a bubble, or a picture or video in a rounded box.
  if (c.mask === 'round' && !c.rec) add('corner_radius', c.rad ?? 24);
  add('depth_of_field', c.dof);
  add('perspective', c.persp);
  if (Array.isArray(c.eye))
    d.look_from = { x: round(c.eye[0]), y: round(c.eye[1]) };
  if (c.cut) {
    d.cutout = c.cut;
    if (c.cut === 'blur') add('cutout_blur', c.cutBlur ?? CUT_BLUR);
    if (c.cut === 'remove' && c.cutBg)
      d.cutout_background =
        c.cutBg.asset ||
        (c.cutBg.c2 ? `${c.cutBg.c},${c.cutBg.c2}` : c.cutBg.c);
  } else if (c.mask && !c.rec && c.kind === 'video') d.shape = c.mask;
  for (const [prop, nm] of Object.entries(SEEN_NAMES))
    if (
      c[prop] !== undefined &&
      c[prop] !== (prop === 'scale' || prop === 'opacity' ? 1 : 0)
    )
      add(nm, c[prop]);
  add('motion', c.motion);
  if (c.motion && c.amount !== undefined) add('motion_amount', c.amount);
  // Stacked animations in full; one simple in and out as they've always read.
  if (c.anims?.length) d.animations = animsToAgent(c);
  else {
    add('animate_in', c.anIn);
    if (c.anIn && c.anInDur !== undefined)
      add('animate_in_duration', c.anInDur);
    add('animate_out', c.anOut);
    if (c.anOut && c.anOutDur !== undefined)
      add('animate_out_duration', c.anOutDur);
  }
  // A group (edit.js) and a layer's.
  if (c.grp) d.group = c.grp;
  // Seen through what's on the lane above (trackMattes.js).
  if (c.tm && c.kind !== 'audio') {
    d.matte = c.tm;
    if (c.tmInv) d.matte_inverted = true;
  }
  if (c.orient) d.turn_along_path = true;
  if (c.trans?.type) {
    add('transition', c.trans.type);
    add('transition_duration', c.trans.dur ?? TRANS_DUR);
  }
  if (c.split) add('sound_lead', c.split);
  if (c.vol !== undefined && c.vol !== 1) add('volume', c.vol);
  add('fade_in', c.fadeIn);
  add('fade_out', c.fadeOut);
  if (c.mute) d.mute = true;
  // What it's heard as (mix.js), how loud under voices, and Studio Sound.
  if (c.role) d.sound = c.role;
  if (c.duck === false || Number.isFinite(c.duck))
    d.under_voices = c.duck === false ? false : round(c.duck);
  if (c.clean?.id) d.studio_sound = c.clean.off ? 'off (its own sound)' : 'on';
  else if (c.clean?.err) d.studio_sound = `failed: ${c.clean.err}`;
  else if (c.clean?.job) d.studio_sound = 'being made';
  if (c.clean?.id) d.clean_sound = c.clean.id;
  // What Studio Sound lost of it, heard from the recording (lostWords.js).
  if (c.clean?.id && !c.clean.off) {
    const back = c.clean.back;
    d.lost_words = !back
      ? 'not checked yet: it’s checked against its recording while the edit is open in Fil'
      : !back.length
        ? 'none'
        : `${back.map(([a, b, said]) => `${said ? `“${said}”` : 'its voice'} at ${round(a)}–${round(b)} s of its file`).join(', ')}, ${c.clean.noBack ? 'left out' : 'played from the recording'}`;
  }
  // A camera's take, as its runs stand (server/cameraFix.js cameraState).
  if (camera) Object.assign(d, camera(c));
  if (c.kind === 'text') {
    add('font', c.font);
    add('size', c.size);
    add('weight', c.weight);
    add('color', c.color);
    add('background', c.bg);
    add('align', c.align);
    add('position', c.pos);
    add('letter_spacing', c.ls);
    add('line_height', c.lh);
    add('max_width', c.wrap);
    if (c.upper) d.capitals = true;
    if (c.italic) d.italic = true;
    if (c.shadow === false) d.shadow = false;
  }
  if (c.fx?.length) d.effects = describeEffects(c.fx);
  if (c.keys) {
    d.keyframes = {};
    for (const [prop, list] of Object.entries(c.keys))
      d.keyframes[KEY_NAMES[prop] || prop] = list.map(([t, v, ease]) => ({
        at: round(c.at + t),
        value: typeof v === 'number' ? round(v) : v,
        ...(ease ? { ease } : {}),
      }));
    // A curved path: its points with their handles (set.path's words).
    if (hasBends(c))
      d.path = pathPoints(c, (u) => [
        valueAt(c, 'x', u),
        valueAt(c, 'y', u),
      ]).map((p) => ({
        at: round(c.at + p.t),
        x: round(p.x),
        y: round(p.y),
        ...(p.out ? { out: p.out.map(round), in: p.in.map(round) } : {}),
      }));
  }
  return d;
}

/** Edit `edit`'s captions in plain words (or null for none): whether they
    show, their look, how many, and with `cues` each one (`track`: their
    words, when read). */
export function describeCaptions(edit, { track, cues: list } = {}) {
  const cap = C.capOf(edit);
  if (!cap) return null;
  const cues = track ? C.cuesOf(edit, track) : null;
  return {
    on: !!cap.on,
    look: C.CAP_PRESETS[cap.preset] ? cap.preset : 'clean',
    style: C.capStyleWords(cap),
    // Where they sit instead for stretches of time.
    ...(cap.places?.length ? { ranges: C.placesWords(cap) } : {}),
    ...(cap.file ? {} : { made: false }),
    ...(cues
      ? { count: cues.length, sounds: Object.keys(track.words).length }
      : cap.n
        ? { words: cap.n }
        : {}),
    ...(cues && list ? { captions: C.describeCues(cues) } : {}),
  };
}
/** Edit `edit` in plain words: its shape, frame rate and length, its
    lanes top to bottom, its clips by start, its scenes in order, and its
    captions. */
export function describeEdit(edit, opts = {}) {
  const F = E.frameOf(edit.ratio);
  const clips = edit.clips
    .slice()
    .sort((a, b) => a.at - b.at || a.track.localeCompare(b.track));
  const captions = describeCaptions(edit, opts);
  // Mattes (trackMattes.js): what each clip with one is seen through, and
  // what's seen through each that is one.
  const M = mattesOf(edit);
  const through = (id) =>
    [...M.mattes].filter(([, list]) => list.includes(id)).map(([m]) => m);
  const told = (c) => {
    const d =
      c.kind === 'group'
        ? { ...describeClip(c, opts), layers: layerOrder(edit, c) }
        : describeClip(c, opts);
    if (d.matte) d.seen_through = M.through.has(c.id) ? through(c.id) : [];
    if (M.mattes.has(c.id)) d.matte_for = M.mattes.get(c.id);
    // Behind the person in a camera under it (behind.js): true for the
    // camera under it, or the lane it names.
    if (c.behind && canBehind(c)) {
      d.behind_person = namedLane(edit, c) || true;
      if (!camerasUnder(edit, c).length)
        d.behind_person_note =
          'no camera plays under it while it shows, so no one is drawn over it';
    }
    return d;
  };
  return {
    shape: edit.ratio,
    frame: `${F.w} × ${F.h}`,
    fps: edit.fps,
    background: edit.bg || '#000000',
    length: round(E.lengthOf(edit)),
    lanes: edit.tracks.map((t) => ({
      id: t.id,
      kind: t.kind,
      name: E.laneName(edit, t),
      ...(t.mute ? { mute: true } : {}),
      ...(t.hide ? { hide: true } : {}),
      ...(t.lock ? { lock: true } : {}),
    })),
    // How loud its MP4 is made (loudness.js).
    loudness: loudOf(edit) ?? 'off',
    scenes: clips.filter(E.isScene).map((c) => c.id),
    clips: clips.map(told),
    ...(captions ? { captions } : {}),
    // Its chapters (YouTube's), each with its id.
    ...(edit.chapters?.length
      ? {
          chapters: CH.chaptersOf(edit).map((c) => ({
            id: c.id,
            name: CH.chapterName(c),
            start: round(c.at),
            end: round(c.end),
          })),
        }
      : {}),
    // Its markers: notes for whoever edits it, not in the video.
    ...(edit.markers?.length
      ? {
          markers: edit.markers.map((m) => ({
            id: m.id,
            at: round(m.at),
            ...(m.name ? { name: m.name } : {}),
            color: MK.colorOf(m),
          })),
        }
      : {}),
    // Its last change of shape: what was adapted, what to look at.
    ...(reshapedOf(edit) ? { reshaped: reshapedOf(edit) } : {}),
  };
}
// What edit `edit` says of its last change of shape, in a line.
function shapeLine(edit) {
  const r = reshapedOf(edit);
  if (!r) return '';
  const look = r.look
    .map((n) => n.text + (n.clip ? ` (${n.clip})` : ''))
    .join(' ');
  return `Made ${edit.ratio} from ${r.from}${r.said ? `: ${r.said}` : ''}.${look ? ` For a person’s eye: ${look}` : ' Nothing needs a person’s eye.'}`;
}

/** Edit `edit` as lines an agent reads: its settings, lanes, scenes in
    order, and every clip with its id and settings (describeClip's names). */
/** The clips edit `b` changed from edit `a`: the ids of those new or
    changed (moved up by a trim, too), and of those taken out. */
export function clipsChanged(a, b) {
  const was = new Map((a?.clips || []).map((c) => [c.id, JSON.stringify(c)]));
  const now = new Set(b.clips.map((c) => c.id));
  return {
    changed: b.clips
      .filter((c) => was.get(c.id) !== JSON.stringify(c))
      .map((c) => c.id),
    removed: (a?.clips || []).filter((c) => !now.has(c.id)).map((c) => c.id),
  };
}

/** Edit `edit` as text for agents; `only` (clipsChanged's) gives just the
    clips changed, with its length and lanes: a long edit's answer had run
    to 80 KB a command. */
export function editText(edit, opts = {}) {
  const d = describeEdit(edit, opts);
  const only = opts.only;
  const shown = only
    ? d.clips.filter((c) => only.changed.includes(c.id))
    : d.clips;
  const skip = new Set([
    'id',
    'kind',
    'lane',
    'start',
    'end',
    'duration',
    'name',
    'text',
    'node',
    'file',
    'keyframes',
  ]);
  const fmt = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
  const lines = [
    `${editLine(edit)} · ${d.frame}, ${d.fps} fps${d.background !== '#000000' ? ` · background ${d.background}` : ''}`,
    `Lanes, top to bottom (higher lanes draw over lower): ${d.lanes.map((l) => `${l.id} ${l.name}${l.mute ? ' (muted)' : ''}${l.hide ? ' (hidden)' : ''}${l.lock ? ' (locked)' : ''}`).join(' · ')}`,
    ...(reshapedOf(edit) && !only ? [shapeLine(edit)] : []),
    ...(only
      ? []
      : [
          `Sound: music goes quieter while a voice speaks (set sound and under_voices on a clip); the MP4 is made ${d.loudness === 'off' ? 'as loud as it plays' : `${d.loudness} LUFS loud`} ({"op":"settings","loudness":…}).`,
        ]),
    ...(only
      ? [
          shown.length
            ? `Clips changed, ${shown.length} of ${d.clips.length} (get_video reads them all):`
            : `No clips changed, of ${d.clips.length} (get_video reads them all).`,
        ]
      : [
          d.scenes.length
            ? `Scenes in order: ${d.scenes.join(', ')}`
            : 'No scenes yet.',
          ...groupLines(edit),
          d.clips.length ? 'Clips:' : 'No clips yet.',
        ]),
    ...shown.map((c) => {
      const what =
        c.kind === 'text'
          ? `text “${String(c.text).slice(0, 80)}”`
          : `${c.kind} “${c.name || 'clip'}”${c.node ? ` (node ${c.node})` : ''}`;
      const rest = Object.entries(c)
        .filter(([k, v]) => !skip.has(k) && v !== undefined)
        .map(([k, v]) => `${k} ${fmt(v)}`);
      const keys = c.keyframes
        ? Object.entries(c.keyframes).map(
            ([p, list]) =>
              `${p} keyframes ${list.map((k) => `${k.at}s→${k.value}${k.ease ? ` ${k.ease}` : ''}`).join(', ')}`,
          )
        : [];
      return `- ${c.id} · ${what} · lane ${c.lane} · ${c.start}–${c.end} s${rest.length ? ' · ' + rest.join(' · ') : ''}${keys.length ? ' · ' + keys.join(' · ') : ''}`;
    }),
    ...(only?.removed.length ? [`Removed: ${only.removed.join(', ')}`] : []),
    ...(only ? [] : captionLines(d.captions)),
    ...(d.chapters && !only
      ? [
          `Chapters (YouTube’s, the first at 0:00, each running to the next): ${d.chapters.map((c) => `${c.id} “${c.name}” ${c.start}–${c.end} s`).join(' · ')}`,
        ]
      : []),
    ...(d.markers && !only
      ? [
          `Markers (notes for whoever edits it, never in the video): ${d.markers.map((m) => `${m.id} ${m.at} s${m.name ? ` “${m.name}”` : ''} ${m.color}`).join(' · ')}`,
        ]
      : []),
  ];
  return lines.join('\n');
}
// Edit `edit`'s groups as a tree, its layers in each one's [ ] in reading
// order (a group in a group inside it), or no line when it has none.
function groupLines(edit) {
  const tops = edit.clips.filter((c) => E.isGroup(c) && !E.groupOf(edit, c));
  if (!tops.length) return [];
  const tree = (g, seen) =>
    `${g.id}${g.name ? ` “${g.name}”` : ''} [${layerOrder(edit, g)
      .map((id) => {
        const c = E.clipOf(edit, id);
        return c?.kind === 'group' && !seen.has(id)
          ? tree(c, new Set([...seen, id]))
          : id;
      })
      .join(', ')}]`;
  return [
    `Groups (each one’s layers in [ ], a group in a group inside it): ${tops.map((g) => tree(g, new Set([g.id]))).join(' · ')}`,
  ];
}
function captionLines(k) {
  if (!k) return [];
  const st = Object.entries(k.style)
    .map(([a, b]) => `${a} ${typeof b === 'string' ? b : JSON.stringify(b)}`)
    .join(' · ');
  const many =
    k.count != null
      ? `${k.count} captions from ${k.sounds} ${k.sounds === 1 ? 'sound' : 'sounds'}`
      : k.words
        ? `${k.words} words`
        : 'not made yet';
  return [
    `Captions: ${k.on ? 'shown' : 'hidden'} · ${C.CAP_PRESETS[k.look].label} · ${many}`,
    `Caption look: ${st}`,
    ...(k.ranges
      ? [
          `Captions sit elsewhere for stretches of time (ranges; position and offset as in the look): ${k.ranges.map((r) => `${r.start}–${r.end} s ${r.position}, offset ${r.offset}`).join(' · ')}`,
        ]
      : []),
    ...(k.captions || []).map(
      (c) => `- ${c.id} · ${c.start}–${c.end} s · “${c.text}”`,
    ),
  ];
}

/** A line about an edit: "4 scenes · 0:20 · 16:9" (and "captions"). */
export function editLine(edit) {
  const scenes = edit.clips.filter(E.isScene).length;
  const cap = C.capOf(edit);
  return `${scenes} ${scenes === 1 ? 'scene' : 'scenes'} · ${E.lengthLabel(E.lengthOf(edit))} · ${edit.ratio}${cap?.file ? ` · captions ${cap.on ? 'on' : 'off'}` : ''}`;
}
