import { money } from '../src/data/money.js';
import { uuid } from './jobs.js';
import { currentModel } from './models.js';
import { cleanAgentOps, SIDES } from './model3d.js';
import { MOTION_CODE } from '../src/backend/model3d/procMotions.js';
import {
  BACKDROPS,
  EFFECTS,
  GROUNDS,
  LIGHTINGS,
  SHADES,
  SKIES,
  STYLES,
  VIEW_MODES,
} from '../src/backend/model3d/look.js';
import { FINISHES, PHYSICAL } from '../src/backend/model3d/finishes.js';
import { EXPORTS, PRINTERS } from '../src/backend/model3d/formats.js';
import { BUDGETS } from '../src/backend/model3d/look.js';
import { LIMBS, POSES } from '../src/backend/model3d/bones.js';
import { HAND_SHAPES } from '../src/backend/model3d/fingers.js';
import { EASES, MASKS } from '../src/backend/model3d/motion.js';
import { CHECK_FRAMES, FRAMES, MOVES } from '../src/backend/model3d/shots.js';
import {
  AREAS,
  COPIES_MOST,
  DROP_MOST,
  PART_REF,
  SCATTER_MOST,
} from '../src/backend/model3d/arrange.js';
import { TEMPLATES_3D } from '../src/data/templates3d.js';
import { LIBRARY_3D, LIBRARY_3D_KINDS } from '../src/data/library3d.js';
import {
  COMBINE_MODES,
  SHAPE_KINDS,
  shapeRules,
} from '../src/backend/model3d/shapeKinds.js';
import { textAnimRules } from '../src/backend/model3d/textKinds.js';
import { editRules } from '../src/backend/model3d/editKinds.js';
import { videoRules } from '../src/backend/model3d/videoKinds.js';
import {
  PARTICLE_MODES,
  particleRules,
} from '../src/backend/model3d/particleKinds.js';
import { webRules } from '../src/backend/model3d/webKinds.js';
import { physicsRules } from '../src/backend/model3d/physicsKinds.js';
import {
  BG_SHADERS,
  PART_SHADERS,
  SHADER_OBJECTS,
  SHADER_SCALE,
  SHADER_SPEED,
} from '../src/backend/model3d/shaderKinds.js';
import {
  LAYER_BLENDS,
  LAYER_FILES_MOST,
  LAYER_MASKS,
  LAYER_PRESETS,
  LAYERS_MOST,
  layerRules as layerKindRules,
} from '../src/backend/model3d/layerKinds.js';
import {
  ACTION_KINDS,
  EVENT_KINDS,
  REPEATS,
  STATE_EASES,
  STATES_MOST,
  TIMELINE_MODES,
} from '../src/backend/model3d/states.js';
import { logicRules } from '../src/backend/model3d/logic.js';
import { GEAR_AIMS, GEAR_KINDS, GEAR_SLOTS } from './gearPlan.js';
import { JOINTS } from '../src/backend/model3d/rigBuild.js';
import { WEAR_SLOTS } from '../src/backend/model3d/wear.js';
import {
  GEAR_HOLDS_MAX,
  RUNS as RUN_SPECS,
  gearUpCredits,
} from '../src/backend/model3d/runs.js';
import { PRESETS as TIMELINE_PRESETS } from '../src/backend/model3d/timelinePresets.js';

/* The 3D editor's agent (src/backend/model3d/Model3dAgent.jsx): the
   canvas's chat (server/chat.js), asked from inside the 3D editor, as the
   video editor's is (server/videoAgent.js). A message sent there carries
   `model3d`: the model's node, the folder the editor put the scene (as it
   summarizes it) and a picture or two of the view in, and the parts picked.
   It isn't placed on the canvas as a Prompt node, since the model it
   changes is the node. Claude reads the scene with rules for working in it
   and answers with model3d_edit: free changes (commands), code the editor
   runs to build, reshape, repaint, cut out or animate (code), and paid runs
   to propose. The editor makes the free ones at once as one step to undo,
   then shows Claude the result to check (`check`), each check a step of
   the request's task (src/backend/agentTask.js) until a check changes
   nothing or the task's limits run out. Same model and history as the
   canvas's chat. */

// What the editor puts in a message's folder: the scene, and its views:
// as they see it, from a three-quarter angle and close up on a change (a
// check's), and from the front and the side with rulers.
export const SCENE_FILE = 'scene.json';
export const VIEW_FILES = [
  'view.jpg',
  'view2.jpg',
  'view3.jpg',
  'front.jpg',
  'review.jpg',
  'clips.jpg',
];
/** What each view shows, by its file's name. */
const VIEW_WORDS = {
  view: 'the view as they see it, picked parts boxed',
  view2: 'the whole scene from a three-quarter angle',
  view3:
    'close up on what your change touched, from where they look, heights marked (y …)',
  review:
    "the concept it's matched against: its views in the top row (cut out of the picture they gave), the model drawn from the same sides in the row under it, each pair the same height, with how alike their outlines are (reference in the scene says where they differ)",
  clips:
    "every clip (the first six, a row each) held at five moments, drawn from one fixed camera three-quarters in front, framed so it never moves, the concept's front at the left when there is one; a frame outlined red is near something wrong (clipReview in the scene says what)",
  front:
    "the whole scene, nearly flat, with rulers in its own units: on the left straight from the front (+z), heights (y …) up the side and x … across the bottom; on the right from its right side (−x), its front (+z) to the right, z … across the bottom. Read where things are from it (a character's eyes, nose tip, mouth, belt or knees, and how far forward they come) before placing or painting by height or depth",
};
export const SCENE_MAX = 200 * 1024;
export const MAX_PICKED = 40;
// Times the editor shows Claude its change to check, one request without
// a task (an earlier studio's).
export const MAX_CHECKS = 3;
// Checks a message may be: in a task (src/backend/agentTask.js), one a step,
// as many as a task's steps (server/chat.js taskInput).
export const MAX_CHECK = 100;
// Most code a reply runs: steps, and characters of code in all.
const MAX_CODE_STEPS = 8;
const CODE_MAX = 20000;
const CODE_TOTAL = 60000;
const MAX_COMMANDS = 40;
const PART = /^[\w-]{1,24}$/;
export const CODE_KINDS = ['build', 'shape', 'paint', 'part', 'animate'];
// The Claude a 3D message may pick (the first is the chat's own), and how
// much it thinks.
export const AGENT_MODELS = ['claude-sonnet-5-6', 'claude-opus-5-6'];
export const AGENT_EFFORTS = ['low', 'medium', 'high'];

/** The `model3d` a chat message sent from the 3D editor brings, checked:
    `{ node, folder, picked, check, motion, model, effort, run }`; undefined
    without one, null when it's wrong. */
export function model3dInput(v) {
  if (v === undefined) return undefined;
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    !uuid(v.node) ||
    !uuid(v.folder)
  )
    return null;
  const picked = v.picked == null ? [] : v.picked;
  if (
    !Array.isArray(picked) ||
    picked.length > MAX_PICKED ||
    !picked.every((id) => typeof id === 'string' && PART.test(id))
  )
    return null;
  const check = v.check == null ? 0 : v.check;
  if (!Number.isInteger(check) || check < 0 || check > MAX_CHECK) return null;
  // A check of a new motion shows frames of it rather than the view.
  const motion = v.motion == null ? null : v.motion;
  if (
    motion !== null &&
    (typeof motion !== 'string' ||
      !motion.trim() ||
      motion.length > 60 ||
      !check)
  )
    return null;
  if (
    !(v.model == null || AGENT_MODELS.includes(currentModel(v.model))) ||
    !(v.effort == null || AGENT_EFFORTS.includes(v.effort))
  )
    return null;
  // The request it's part of, kept on the node (src/backend/model3d/agentRuns.js).
  const run = v.run == null ? null : v.run;
  if (run !== null && !uuid(run)) return null;
  return {
    node: v.node,
    folder: v.folder,
    picked: [...new Set(picked)],
    ...(check ? { check } : {}),
    ...(motion ? { motion } : {}),
    ...(v.model ? { model: currentModel(v.model) } : {}),
    ...(v.effort ? { effort: v.effort } : {}),
    ...(run ? { run } : {}),
  };
}

/** Where a message's scene and views are. */
export const model3dFiles = (ws, m) => ({
  scene: `${ws}/${m.folder}/${SCENE_FILE}`,
  views: VIEW_FILES.map((f) => `${ws}/${m.folder}/${f}`),
});

const clip = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

// An effect's settings, as the rules list them.
const effectSettings = (e) =>
  e.params
    .map((x) =>
      x.options
        ? `${x.k}: ${Object.keys(x.options).join('|')}`
        : x.color
          ? `${x.k}: #rrggbb`
          : `${x.k} ${x.min}–${x.max}`,
    )
    .join(', ');
/** The look commands (look.js), in the rules. */
const lookRules = () =>
  [
    "Its look, free (the scene's look says how it is now): its lighting, lights, background and effects are kept in the model's file beside it and never change its meshes or textures, so the model stays the same asset in a game, on a page or in a video. Use them for how it's shown: a mood, a style, a render, a check in a game's light. The check shows you the look as it's drawn.",
    `{"op":"style","to":"${Object.keys(SHADES).join('|')}"} draws the whole model in a style, free and at once, without changing its materials, its file or its rig (the scene's look says which, as style): anime is cel shading (each material's own colours and textures in flat bands of light, ink outlines, a key and a rim light, a little more colour), game a stylised game's hand-painted look (soft wrapped light, softer shine, a warm bounce from below), photo photoreal (its own materials in a photo studio's HDRI, soft shadows, ambient occlusion, filmic tone), none as it was made. It sets the lights (${Object.entries(
      SHADES,
    )
      .filter(([k]) => k !== 'none')
      .map(
        ([k, sh]) =>
          `${k}: ${sh.lights.map((l, i) => `l${i + 1} ${l.name} (${l.kind})`).join(', ')}`,
      )
      .join(
        '; ',
      )}), sky, tone and effects it's made for, so give a style first and change those after in the same reply; none puts Studio back while its lights are as it set them. Use it when they ask for a look or a style of render (anime, toon, cel, cartoon; game, stylised, hand-painted; photoreal, realistic, lifelike), even on a character with motions: it plays the same. When they want the model itself in that style, so it stays so in a game or another tool, give the style for now and propose repaint with the same to (and any words of theirs as prompt): Nano Banana redraws it from four sides and that is painted onto its own texture, keeping its shape, UVs, rig and motions. Never propose retexture for a character with a skeleton or motions: Tripo returns a new model without them. When the style should change its shape too (an anime face and eyes, a chibi or stylised build, game proportions), propose remake with the same to: a new model, rigged, its motions brought over.`,
    `{"op":"lighting","preset":"${Object.keys(LIGHTINGS).join('|')}","sky":"${Object.keys(SKIES).join('|')}","day":{"around":40,"height":35,"haze":0.3},"skyStrength":1,"skyRotation":0,"exposure":1,"toneMapping":"neutral|aces|agx|filmic|none","background":{"kind":"none|color|gradient|sky|shader","color":"#rrggbb","color2":"#rrggbb","blur":0.4,"shader":{"type":"aurora","colors":["#rrggbb",…],"speed":1,"scale":1}},"floorShadow":true,"floorOpacity":0.45} (any of them: a preset sets its lights, sky, exposure and tone first, so the rest given with it change those after; a gradient goes from color at the top to color2 at the bottom; floorShadow needs a light with shadow; day is the Daylight sky's sun, in degrees as a light's around and height, and how hazy it is 0 to 1: put a sun light at the same around and height, as the daylight preset does; a sky background with blur 0 shows the sky itself behind the model, as an HDRI does; sky photo is the photographed sky the sky command picked)`,
    `{"op":"sky","find":"a beach at sunset","background":"none|sky|blurred","blur":0.5,"strength":1,"turn":0,"exposure":1,"sun":true} lights the model with a real photographed sky (an HDRI from Poly Haven, CC0, among ~1,000: studios, beaches, cities, forests, mountains, interiors, pure skies, at every time of day and in any weather): the editor picks the closest to find (a place, a time of day, the weather, or a sky's id or name from the scene's look), so its light and reflections are a real place's, in metal, glass, skin and paint. It's the most realistic light there is: use it when they ask for a real place's light ("like a beach at sunset", "an office", "golden hour in a city", "overcast", "a photo studio"), realistic or product lighting, or reflections on metal or glass. Its sun (when it has a clear one) becomes the key light: the first sun light with shadows (else the first sun, else a new Sun) turns to it in its colour, with shadows, so shadows fall as the photo's do; sun false keeps the lights as they are. background: none (nothing behind the model, the page's or a backdrop), sky (the photo itself behind it), blurred (the photo out of focus, blur 0.05–1: a product shot's soft surroundings); left out, the background stays as it is. strength is the sky's light (skyStrength 0–5), turn spins it round (degrees: the sun and reflections move with it), exposure as lighting's. The scene's look then shows sky photo and photo { id, name }; what was picked and its sun come back to you as facts. To leave it, give lighting a preset or another sky.`,
    `A shader background moves behind the model, drawn live (in the editor, its renders and videos and its code), as shaders.com's textures do: give background {"kind":"shader","shader":{"type":…}} (a shader alone makes it the background). Each type, its colours in order and its own setting: ${Object.entries(
      BG_SHADERS,
    )
      .map(
        ([k, x]) =>
          `${k} (${x.label}: ${x.colors.map(([label, c]) => `${label.toLowerCase()} ${c}`).join(', ')}${x.params.map((q) => `; ${q.k} ${q.min}–${q.max}`).join('')})`,
      )
      .join(
        '; ',
      )}. Every one takes speed ${SHADER_SPEED.min}–${SHADER_SPEED.max} (0 holds it still) and scale ${SHADER_SCALE.min}–${SHADER_SCALE.max} (larger features). Another type starts from its own colours; colors replace them in order (null keeps one). Use it when they ask for a moving, animated, live, shader, aurora, gradient, space, neon, retro or abstract background, and pick colours that suit the model.`,
    `A preset replaces the lights, so ids change with it. Each preset's lights, by the ids they get: ${Object.entries(
      LIGHTINGS,
    )
      .map(
        ([k, p]) =>
          `${k}: ${p.lights.map((l, i) => `l${i + 1} ${l.name} (${l.kind})`).join(', ')}`,
      )
      .join('; ')}. A light added after gets the next free id.`,
    `{"op":"light","add":"sun|spot|point|fill",…} adds a light; {"op":"light","id":"l2",…} changes one, or "remove":true takes it away. Fields: name, color, ground (a fill's colour from below), strength (0–20, a sun's brightness where it lands), from (a side as they see it now: ${Object.keys(SIDES).join('|')}; front is their side, behind the far side), or around (degrees around the model: 0 in front of it (+z), 90 at its left (+x), 180 behind, -90 at its right; any angle goes round), height (degrees above the horizon), distance (spot or point, in the model's radii), angle (a spot's cone), softness, shadow, on. When they say where light comes from as they see it ("from the left", "behind her as I look"), give from, not around: the editor turns it to the around for where they look. A key from one side as they see it comes from that front corner (from the left: front-left, 45° toward them), so it lights the face and the side they see; left or right alone lights the far edge of a model turned toward them, and the key reads weak. A fill (kind fill) lights from all around, so from, around and height don\'t place it: a fill or a rim from one side is a sun or a spot added there. A sun or key from behind lights the edges and leaves the front dark: in the same change keep a soft fill or the sky toward the camera, so a face or a product still reads. Lights shape the model only when they outweigh the sky: for a key from a side or a mood (golden hour, night, dramatic), set skyStrength to 0.2–0.5, the key 8–12 with shadow on (dark clothes swallow light: a key of 4 on them reads dim and muddy; 3–4 is enough on a white or pale model), a fill 0.3–0.7; then the light reads in the picture, and things cast shadows onto the floor or the backdrop so they sit on it. When a light's colour should read (warm key, cool rim), keep the sky and the fill at the low end, as their plain light washes it out, and the colours strong (#ff9040, #4f9dff; a pale #ffb36b reads as white). A rim only grazes the edges, and one straight opposite where they look grazes nothing they can see: give it from back-left or back-right, the side away from the key, strength 16–20, no shadow (a shadow eats the thin edge it lights). Lit from behind (backlit, a low sun behind a shoulder): a sun behind them 10–25° high, 14–18 with shadow on, at the far side\'s around (where they look says it) turned 30° toward the shoulder asked for, by the character\'s own sides (facing +z, her right is at -90 and her left at 90: with the far side at -135, behind her right shoulder is -105 and her left -165; turned the other way, its shadows say straight behind her), a second sun in the same place at 12–16 with no shadow for the bright edge; a background gradient with the sky's colour on top and the dark ground below (color #f6a65a, color2 #2a1a22), floorShadow on and floorOpacity 0.6, so they stand against the light with their long shadow falling toward the camera; the warm fill at 1–1.4 and skyStrength 0.3–0.45 so the face reads in soft shade. No light in front of them, whatever the first picture looks like, and no bloom (metal flares): when it's too dark raise the fill and the sky, as a light in front turns a backlight into flat front light. The same from works for day ({"day":{"from":"back-left","height":10}}) and key_light.`,
    `{"op":"effect","type":"bloom","on":true,"strength":0.8} adds or changes an effect with any of its settings ("remove":true takes it off). They're drawn in this order, whatever order they're added: ${Object.entries(
      EFFECTS,
    )
      .map(([t, e]) => `${t} (${effectSettings(e)})`)
      .join('; ')}`,
    `{"op":"effects","preset":"${[...Object.keys(STYLES), 'none'].join('|')}"} replaces all the effects with an effects preset (terminal, comic, gameboy and crt set the background they're made for too; none takes the effects off) · {"op":"view","mode":"${Object.keys(VIEW_MODES).join('|')}","isolate":["p3"] or "none","focus":"p3" or "all","bones":true,"budget":"${Object.keys(BUDGETS).join('|')}","from":"front|back|right|left|top|bottom","ortho":true} changes how the editor shows it, not the model (any of them: rendered shows its look, wire its triangles; isolate shows only those parts; focus frames the camera on one; bones draws the skeleton; budget is what Stats measures against; from turns the view to look from that side of the model, as Blender's 1, 3 and 7 keys do (by its own front: front is the way the character faces (scene.body.head.faces; +z when there's no character), back behind it, right from the right as you face its front (so a character's own left side), left the other, top straight down with its front at the bottom, bottom straight up), and ortho true draws it flat, orthographic, nothing smaller for being further off, false back to perspective: use them when they ask for a front, side or top view, a flat or orthographic view, or a view to line things up by eye; the viewer says from and ortho when they're in one)`,
  ].join('\n');

/** Shapes that keep their settings, combining parts, and the library's
    models (shapeKinds.js, csg.js, library3d.js), in the rules. */
const addRules = () =>
  [
    'Shapes, free: each keeps its settings, so it can be changed after (the scene lists a shape part\'s shape and settings). {"op":"add_shape","shape":"box","name":"Plinth","width":0.6,"height":0.1,"depth":0.6,"round":0.3,"position":[x,y,z],"rotation":[x,y,z],"color":"#rrggbb","metalness":0,"roughness":0.6,"parent":""} adds one, its middle at position (beside the scene when left out); give any of its settings (lengths in the scene\'s units; a ratio is a share of what the shape allows, so round 1 is as round as it gets). The shapes and their settings:',
    shapeRules(),
    "text is real 3D letters in a font (Google Fonts by name: Inter, Playfair Display, Space Grotesk, Bebas Neue, Pacifico…, or the workspace's own uploaded fonts by their names), size the letters' height, depth how far they stand out (0: flat letters, like a sign or a title card), spacing a share of a letter's size added between letters (0.1 airy, -0.05 tight), leading the line height in letters (1.25; 1 for a tight headline); facing +z, so readable from the front; words about a model go above it, beside it or in front of it, never below the floor it stands on (words asked for under a model that stands on the floor: lift the model, on a plinth or in the air, so they fit beneath it above the floor). svg pushes out an SVG drawing's filled shapes and strokes, one part a colour (a logo, an icon): write simple markup with a viewBox and fills (\"<svg viewBox='0 0 24 24'><path d='…' fill='#e33'/></svg>\"), width its width in the scene. Build a shape from shapes (a lamp from a cylinder and a cone, a table from a box and four cylinders) before code: they stay editable.",
    `{"op":"text_animation","part":"p4","style":"fade","by":"letter","order":"start","duration":0.6,"stagger":0.035,"delay":0,"ease":"out","play":"start","loop":false,"from":0} animates a text part\'s letters, free, as Spline and motion designers do (a text added in the same reply by its name: "part":"@Title", right after its add_shape, so words asked to move come in moving): ${textAnimRules()}. It plays wherever the scene plays (Preview, renders and videos from their start, its code); give any setting (a new style starts from its own feel, so style alone is enough); "style":"none" takes it off. Use it for titles, labels, prices and stats in a scene (count for numbers: "1,250" counts up from 0), with play wait when an interaction or the timeline should bring it in.`,
    `{"op":"set_video","part":"p6","file":"<a name in libraryVideos>","fit":"cover","wrap":"flat","turn":0,"flip":false,"play":"start","loop":true,"sound":false,"volume":1,"delay":0,"glow":1} shows a video on a part over its own material, free, as Spline's Video layer does (a phone's or laptop's screen playing a demo, a TV, a billboard): ${videoRules()}. file is one of libraryVideos by name (only those: say so when there's none, and that they can upload one in Part › Video); give it once, then any setting changes it ("file":"none" takes it off). A part shows a video or a shader, not both. A screen is filled (cover), as a phone or a TV shows a video: fit leaves bands of the part's own colour around it, glossy on glass, and square corners inside a rounded screen, which reads as letterboxed. Filling crops what doesn't fit (the check says how much): a reel losing up to about 15% off each side on a phone is how phones show reels, so keep it filled; fit only when more would go, or when they ask to see all of it. Put it on the screen part itself, flat: the display, or the part the scene says covers it (coveredBy: a phone's dark glass over its Display hides what the Display shows), in the same reply. {"op":"add_video","file":"<a name in libraryVideos>","name":"Demo","height":1,"position":[x,y,z]} adds a thin screen sized to the video showing it (Add › Video), the same settings beside it.`,
    `{"op":"add_particles","preset":"fire","name":"Campfire","position":[x,y,z],"rotation":[x,y,z],…any setting below} adds an emitter, free: an empty part with nothing to draw, its id named in the facts of your next message (or "@Name" in this reply), that you move, turn, key and hide as any part; without a position it goes where the preset belongs (beside the scene, in its middle, over it or filling it). {"op":"set_particles","part":"p6","preset":"sparks",…any setting below} gives any part particles (they leave its surface unless you say "from"), or changes those it has (only what you give changes; "preset":"none" takes them off). {"op":"scene_particles","part":"p6","time":2,"mode":"${Object.keys(PARTICLE_MODES).join('|')}"} starts, stops, pauses or clears them on a scene timeline, and an action {"do":"particles","part":"p6","mode":"…"} does on an interaction (give them "play":"wait" first, so they wait for it). Fire sparks and glow read best on a dark background: make it so, or use blend normal. What waits to be set off (play wait) isn't drawn firing in your check pictures, unless your change was to it alone: none showing is right, so never add it again or take other sparks for it; the facts say it's waiting. ${particleRules()}`,
    `{"op":"set_web","part":"p6","url":"https://…","width":1280,"scroll":0,"live":true} shows a live web page on a part, free, as a browser screen (a laptop's or phone's screen showing a site, a kiosk, a page in a scene): ${webRules()}. "url":"none" takes it off; give width or scroll alone to change them. A part shows a web page, a video or a shader, one at a time. Put it on the screen part itself, flat: the display, or the part that covers it (coveredBy), as for a video. {"op":"add_web","url":"https://…","name":"Site","height":1,"position":[x,y,z],"width":1280} adds a thin 16:10 screen showing the page (Add › Web page).`,
    '{"op":"set_shape","part":"p4","round":0.6,"sides":8} changes a shape part\'s settings (any it has: its size, how round, its sides, a text\'s words, font or weight); its material and place stay. Only shapes made here have settings: to resize anything else, transform it.',
    `{"op":"combine","parts":["p3","p5"],"mode":"${Object.keys(COMBINE_MODES).join('|')}","name":"…"} makes parts one: union joins them, subtract cuts the others out of the first (a hole through a box, a bite from an apple, a window in a wall), intersect keeps only where they overlap; the result is a part of its own, named as the first, each face keeping its part\'s material (the inside of a cut shows the cutter\'s colour: colour the cutter to match first, or after with a material). Not on parts that bend with a skeleton or scatters. Place the cutter where it should cut (overlapping) before combining, in the same reply.`,
    `Library models, free: {"op":"add_asset","asset":"<an id or what it is>","style":"low poly|realistic","position":[x,y,z],"height":h,"name":"…"} puts a ready-made model in, at its real size (a chair as tall as a chair beside a character), its base at position (beside the scene when left out; then place it). Low poly ones are by Kenney, each colour its own part to recolour (a material on that part); realistic ones (any furniture, plants, food, tools, props, lamps…) come from Poly Haven: give style realistic and say what it is. Use the library before code for everyday objects, and before a paid add_object. The low-poly ones (id: name): ${Object.entries(
      LIBRARY_3D_KINDS,
    )
      .map(
        ([k, label]) =>
          `${label}: ${LIBRARY_3D.filter((m) => m.kind === k)
            .map(
              (m) =>
                `${m.id}${m.name.toLowerCase() === m.id.replace(/-/g, ' ') ? '' : ` (${m.name})`}`,
            )
            .join(', ')}`,
      )
      .filter((line) => !line.endsWith(': '))
      .join('; ')}.`,
  ].join('\n');

/** States and interactions (states.js), in the rules. */
const interactRules = () =>
  [
    `States and interactions, free, like Spline's: a part's states are other ways it can be (raised, open, lit up, hidden), kept in its file; interactions say when it goes to one. The scene lists each part's states (id, name, what changes from Base) and interactions (what each does). Base is the part as it is. They play in Preview (the Preview button, ⇧P): tell them to try it there.`,
    `{"op":"add_state","part":"p3","name":"Hover","move":[0,0.05,0],"turn":[0,15,0],"grow":1.1,"color":"#rrggbb","opacity":1,"glow":"#rrggbb","visible":true} adds a state (up to ${STATES_MOST} a part): move adds to its position, turn to its rotation (degrees), grow multiplies its scale (one number or three), or give position, rotation and scale outright; what you leave out stays as Base. A door opens by turning about its hinge: a part turns about its own origin, so put a door in a group at its hinge first if it turns about its middle. · {"op":"set_state","part":"p3","state":"Hover",…same fields; "color":null takes a colour off} · {"op":"delete_state","part":"p3","state":"Hover"} (a state by its name or id)`,
    `{"op":"add_interaction","on":"${Object.keys(EVENT_KINDS).join('|')}","part":"p3","key":"Space","toggle":true,"hold":false,"amount":25,"rest":0.4,"actions":[{"do":"${Object.keys(ACTION_KINDS).join('|')}","part":"p5","state":"Hover","duration":0.4,"delay":0,"ease":"${Object.keys(STATE_EASES).join('|')}","repeat":"${Object.keys(REPEATS).join('|')}","name":"<a motion>","loop":false,"camera":"c1","url":"https://…","timeline":"<a timeline's id or name>","mode":"${Object.keys(TIMELINE_MODES).join('|')}","count":3}]} adds one: hover goes to the state while the pointer is over the part and back after; click goes there on each click (toggle: a second click goes back); press while held down; key on that key (Space, Enter, ArrowUp, a letter; toggle as click, hold: back when let go); scroll eases from Base to the state as the page scrolls (a turntable: turn 360), and its camera actions make a path down the page: the view goes from where it starts through each camera in turn as it scrolls, stopping at each (a scrollytelling page, a scroll story: add the cameras first, one per chapter, each with fit so it frames what it's about with room (the whole model: "fit":"all" from the front; a detail: its part, from the side it's on); dragging to turn is off then), and rest (0 to 0.9) is how much of each camera's part of the page the view holds there before it moves on (0.4 for a story that rests at each, 0 to keep moving; on a page of sections, each section brings its camera and holds it while it's on screen, and the scene's code, Copy HTML above all, comes as a story page with a section per view); start on starting (repeat yoyo goes back and forth for ever, loop starts over: a floating, bobbing or spinning idle); follow turns the part toward the cursor, up to amount degrees (no actions); page runs when the page it's on says its "name" (kebab-case, "show-sale": the site's code calls view.trigger("show-sale"), to show a sale or open a door from a button of its own). An action goes to a state (on part, the interaction's own when left out; "state":"base" goes back), plays a motion, plays one of the scene's timelines ({"do":"timeline","timeline":"Open","mode":"play|reverse|pause|stop","repeat":"once|loop|yoyo","count":3,"delay":0.5}: play or reverse it once, over and over or back and forth, count times or forever without count, after delay; pause holds it; stop puts it back at its start; on hover, press, a held key or a toggle it plays back to its start when undone: the way to animate many parts, the camera and the character together on a click or hover), animates a text's letters in or out ({"do":"text","part":"p4","mode":"in|out"}: its text_animation, which should play wait; undone, it goes back the other way), plays, pauses or stops a part's video ({"do":"video","part":"p6","mode":"play|pause|stop"}: its set_video, which should play wait; stop goes back to its first frame; undone, a play pauses and a pause plays on), looks through a camera, opens a link, tells the page a name ({"do":"emit","name":"open-checkout"}: the site's code hears it with view.on("open-checkout"), to open a checkout, a form or a section: use it when they want the 3D to do something on their site), or puts everything back (reset). States made in the same reply can be named before they have ids. Several moves of one part in one interaction play one after another (a button pressed down in 0.1 s, then back to base with a spring); moves of different parts play together, each after its delay. Keep moves small and quick (0.2–0.5 s) for hover and click, springy (spring or back) for buttons and toggles, slower for doors and reveals. An ease may also be a curve of your own, written as CSS writes it: "cubic-bezier(0.2,0.9,0.1,1)" snaps into place, "cubic-bezier(0.34,1.56,0.64,1)" goes past and settles back (heights past 0 to 1 overshoot); use one when they describe a feel the named eases don't have.`,
    '{"op":"set_interaction","id":"e2",…any of those} · {"op":"delete_interaction","id":"e2"}',
    logicRules(),
    `Physics and a player, free, playing in Preview, Play and its code (scene.physics says the gravity, the floor and who the player is; each part's physics is on it). The drop command settles parts once, in the editor; this is live, as it plays. ${physicsRules()}`,
  ].join('\n');

/** The scene commands (arrange.js, scene.js) and backdrops, in the rules. */
const sceneRules = () =>
  [
    `Scenes, free: several models and shapes in one scene, lined up, copied, scattered and dropped like objects in a real room. The floor is the scene's lowest point (where the rest stands; floor in the scene says where), 0 when there's nothing else. Put a library model in with add_model first, then arrange it; check the picture for things floating or sunk into each other.`,
    `Gear, free: a weapon, shield, cape or bag made apart from a rigged character, put on its bones so it moves with them. gear3d (when there is) lists the gear made for this character on the canvas, each a model in library3d with where it's worn, and on once it's there. {"op":"equip","model":"<a model in library3d>","slot":"${Object.keys(GEAR_SLOTS).join('|')}","kind":"${GEAR_KINDS.join('|')}","size":0.55,"grip":0.08,"aim":"${GEAR_AIMS.join('|')}","name":"Longsword"} fits it as the character stands at rest and attaches it to that bone: size is its length (as it stands, up its +y) as a share of the character's height; a held piece closes in the fist at grip (0 its bottom end, 1 its top), its top out of the thumb's side (forward) or the little finger's (reverse); a staff, spear or other pole (by its name) stands upright through the hand instead, about the character's height (size 1) and gripped where its foot meets the ground unless you give size or grip; a shield goes on the outside of a forearm, a cape hangs from the shoulders, a sword or quiver goes across the back, a scabbard or bag at a hip. A cape bends with the body once it's on ("bend":false keeps it stiff on its bone; "bend":true bends any other soft piece). Equip what gear3d lists with its own settings when they ask to equip, arm or dress the character; to change one after, move, turn or scale its part. The check says when what's held or worn is out of scale with the character (a sword longer than the hero, a helmet three heads wide, a sword shrunk to a toy) and by about how much to scale it: do that before anything else.`,
    `Clothes that bend with the body, free: {"op":"bind_to_body","part":"p5"} makes a part worn on a rigged character bend with it as it moves, its points following the body's bones where they lie on it (its skin weights moved over from the body, as it stands now), so a cape sways with the back and the legs, a scarf turns with the neck, a sleeve bends at the elbow; it stays in the GLB, FBX and USDZ as a skin like the body's. {"op":"bind_to_body","part":"p5","bend":false} makes it stiff again, riding one bone (the one it rode before, or the one it follows most). Soft things bind: capes, cloaks, skirts, tabards, robes, scarves, sleeves, straps, belts and sashes that wrap the body. Hard things ride one bone: swords, shields, helmets, crowns, pauldrons, bracers of metal, staffs, glasses. Build soft clothes close over the body where they rest on it (a cape on the shoulders and down the back, a skirt round the hips, a scarf round the neck), worn on a bone with on, then bind them in the same change ("part":"@Cape"): what lies on the body takes its weights, what hangs free takes those of what it hangs from. Put it on and in place first, then bind it: it's bound as it stands, so to move or resize it after, make it stiff, change it, and bind it again. scene.parts says bendsWithBody for each part that does. Check it in a motion: a walk's frames from the side and the back.`,
    `{"op":"place","part":"p7","on":"p3"} rests a part on another's top (or "on":"floor"), its middle over the other's middle or at "at":[x,z], lowered until it touches whatever is under it there (a lemon on a board, a vase on a shelf, a hat on a stand), turned as it was · {"op":"place","part":"p7","beside":"p3","side":"left|right|front|back|front-left|…|+x|-x|+z|-z","gap":0.02} stands it beside another, on that side as they see it now (or along a world axis), gap metres between their boxes, centred on it the other way, on what that stands on (never on a third thing in the spot). Use place for on, next to, behind, in front of: it measures their surfaces, so nothing floats or sinks; then check the objects in the scene. When the spot is taken by something else (the lemon already there), move that aside in the same change and say so, rather than stacking on it or asking.`,
    `{"op":"align","parts":["p3","p5"],"axis":"x|y|z","to":"min|center|max","with":"p3"} lines parts up on an axis by their boxes (y min: their bottoms; z max: their fronts), against the box of them all or against part "with", which stays put; one part alone lines up with the rest of the scene · {"op":"distribute","parts":[…],"axis":"x","gap":0.2} spaces three or more out evenly between the first and the last, or with "gap" (scene units) between each from the first on · {"op":"on_floor","parts":[…]} stands each on the floor · {"op":"group","parts":[…],"name":"Table set"} puts them in a new group, one part to move (its origin at the middle of their base) · {"op":"ungroup","part":"p9"}`,
    `{"op":"set_pivot","part":"p3","spot":"left"} moves the point a part turns and sizes about, and it doesn't move: a door to its hinge, a lid to its back edge, a thing that grows from its base to its bottom. "spot" is a spot of its own box, words of left|right, top|bottom, front|back, middle, together for an edge or a corner ("bottom left", "top back", "bottom left front"): as if the part weren't turned, so a door's left stays its own left once it's open; or "place":[x,y,z] instead, in the world. It's the part's real origin, so everything turns about it: transforms, keys, states, its page, a GLB in another tool. Do it before you key a swing, in the same change (a new part by "@Name"), then key only its rotation: rotating about it leaves its position alone, so don't key a position to fake a hinge. Afterwards the part's position is that place, and scene.parts shows its pivot. What's keyed already follows: position-only keys move with it; a part keyed turning or sizing where it stands now does so about the new pivot, from where it starts; one that travels as it turns keeps the same path, with more position keys. A linked copy gets its own mesh and stops being linked, the others stay as they are. A rigged character's skinned mesh, a rig's own group, a bone (they go by their bones: pose them, or to turn a whole character about one place, group it in this change and set the group's pivot), a scatter and an emitter can't: the check says so, and so say that to them. The check says where it landed and what followed. Trust it, and check a swing by its frames.`,
    `{"op":"copies","part":"p3","count":4,"offset":[x,y,z]} makes linked copies in a row, each offset (in the world) further on; or "ring":{"center":[x,y,z],"face":true} instead of offset puts them around a middle with the part, evenly spaced, each turned to face it as the part does (chairs around a table; center leaves out: the scene's middle). Each copy is a part of its own to move, but they draw one mesh and materials (the file keeps one, however many); a material changed on one gives that one its own. Up to ${COPIES_MOST}.`,
    `{"op":"scatter","part":"p3" or "model":"<a model in library3d>" or "shape":"box|sphere|cylinder|cone|pyramid|tube|polygon|capsule|torus|star|knot|plane","size":[w,h,d],"color":"#rrggbb","on":"floor" or "p5","count":40,"area":"${Object.keys(AREAS).join('|')}","spread":[w,d],"center":[x,z],"scale":[0.8,1.2],"turn":360,"tilt":0,"align":false,"gap":0,"avoid":true,"seed":1,"height":0.3,"name":"Rocks"} scatters copies as GPU instances: one part, drawn at once, kept as instances in the GLB (EXT_mesh_gpu_instancing). Over the floor (an area spread across and deep, about three times what's there when left out, around center, the scene's middle when left out; avoid keeps them off what stands there) or over a part's surface (on its faces looking up; align stands them along its normals, on any face); each scaled between the two, turned about up by up to turn degrees, tipped up to tilt; gap is the least room between them (0: no overlaps); seed picks another arrangement of the same. A part scattered becomes the scatter (keeping its id); a model or a shape is height tall when given, else as it is. "drop":true lifts the copies a little as they're made and lets them fall onto what they're over and each other (fruit on a board, stones on the ground), in the same change: use it for anything that should rest naturally, since a new scatter's id isn't known until your next change. Make a rock, a tree or a flower with code first (do "build") and scatter it in your next change, or scatter a shape now. Up to ${SCATTER_MOST}.`,
    `{"op":"set_scatter","part":"p12",…any of those settings} changes a scatter: it scatters again from its seed, so a drop of it is undone by it.`,
    `{"op":"drop","parts":["p3","p12"]} lets them fall (physics) onto the floor, what stays and each other until they rest (tipping over, rolling, stacking, landing on a table), one step to undo; a scatter's copies each fall on their own (a heap of rocks, fruit in a bowl). Lift them first (a transform, relative) to drop them from higher; what's already resting stays. At most ${DROP_MOST} things, a scatter's copies one each. The check tells you how long they took to rest.`,
    `{"op":"backdrop","kind":"${Object.keys(BACKDROPS).join('|')}","color":"#rrggbb","material":"${Object.keys(GROUNDS).join('|')}","size":6,"distance":1.6,"height":3,"curve":0.4,"turn":0,"fade":0.5,"tile":1} stands behind and under the model in its pictures and renders, at its size (in the model's radii), and is never part of the GLB: sweep is a photo studio's floor bending up into a wall behind (distance behind, height tall, curve the share of the height the bend takes), for a product shot; ground is a floor of the material reaching size, its edge fading into the background (fade), for outdoors with the Daylight sky and a sky background. turn faces it another way (0: the wall at the back, −z); tile scales a pattern; a patterned material brings its own colour unless one is given. It catches the shadows in place of floorShadow. For a product shot on white: a matte sweep (satin's sheen shows), with turn their around from viewer, so the wall stands square behind what they see.`,
    `{"op":"reflection","strength":0.7,"blur":0.22,"fade":0.38,"on":true} polishes the floor: what stands on it (rigged characters in the pose they're in) mirrored in the backdrop's floor, or with no backdrop on nothing but what's behind, as a product shot on plain colour. strength 0–1 is how much shows; blur 0–1 how soft it is, 0 a mirror (avoid it: it reads as fake), 0.2–0.35 a polished floor, crisp at the feet and softer going up, 0.6 a soft glow; fade 0–1 how soon it's gone going up, higher sooner. {"op":"fog","color":"#8d94a3","height":0.45,"thickness":0.16,"on":true} lays fog low on the floor, thick there and gone by height (in the model's radii: a person is a little under 2, so 0.45 stays round the shins, 0.8 to the thighs), heads clear; thickness 0–1, 0.1–0.25 is a mist that still shows the floor, over 0.4 hides feet; it thins away from the scene's middle and over the background near the horizon, and falls on parts wearing shaders, videos and the backdrop, not on particles. On a dark floor keep its colour dim (#6b7382); on a light one, near white. Settings given turn them on; "on":false turns them off. Both are free, kept beside the model, and play in renders, videos and on its page. Use reflection for a glossy, grounded, product-shot or showroom floor, fog for mist, haze, atmosphere or depth on the ground; check the picture and lower thickness if it greys the floor. Fog with a reflection on a dark floor is the "stage" lighting preset's look: {"op":"lighting","preset":"stage"} sets a black background, a dark ground, a reflection and fog as well as its lights, the quickest way to a dramatic character or product shot.`,
  ].join('\n');

/** Shaders on parts (shaderKinds.js PART_SHADERS), in the rules. */
const shaderRules = () =>
  `{"op":"shader","part":"p3","shader":{"type":"foil","colors":["#rrggbb",…],"speed":1,"scale":1}} lays a moving shader over a part's own material, free and at once, as shaders.com's shape effects do: it plays in the editor, its renders and videos and its code; the part keeps its shape, rig, motions and material underneath (the GLB keeps the plain material), and every mesh in a group wears it. It brings its own colour, glow and shine in place of the material's while it's on, so don't change that part's material with it, and its glow reads without bloom. "shader":"none" takes it off. Each type, its colours in order and its own setting: ${Object.entries(
    PART_SHADERS,
  )
    .map(
      ([k, x]) =>
        `${k} (${x.label}${x.see ? ', see-through' : ''}: ${x.colors.map(([l, c]) => `${l.toLowerCase()} ${c}`).join(', ')}${x.params.length ? `; ${x.params.map((q) => `${q.k} ${q.min}–${q.max}`).join(', ')}` : ''})`,
    )
    .join(
      '; ',
    )}. Every one takes speed ${SHADER_SPEED.min}–${SHADER_SPEED.max} (0 holds it still; dissolve then stays at its amount) and scale ${SHADER_SCALE.min}–${SHADER_SCALE.max} (larger features). Another type starts from its own colours; colors replace them in order (null keeps one); a part that already wears one takes just the settings that change. The scene lists a part's shader. Use it when they ask for a holographic, iridescent, chrome-liquid, hologram, neon, glowing-edge, lava, water, oil-slick, marble, striped, toon, dissolving, x-ray or animated look on a part, and pick colours that suit the model; for a still material (gold, glass, velvet) use material with a finish instead. {"op":"add_shader_object","object":"floor","name":"Grid floor","position":[x,y,z],"shader":{"colors":["#rrggbb",…],"speed":1}} adds a shape made to wear a shader (Add › Shaders), free: ${Object.entries(
    SHADER_OBJECTS,
  )
    .map(
      ([k, x]) =>
        `${k} (${x.is}: a ${SHAPE_KINDS[x.shape].label.toLowerCase()} wearing ${x.shader.type})`,
    )
    .join(
      '; ',
    )}; the rest go beside what's there. position puts it there instead (its bottom on y). shader changes its colours and settings (or "type" another shader). Then it's a shape like any other (transform, set_shape, shader, delete). Use it for a glowing floor, mist, a spotlight's beam, a portal, a neon ring, an energy orb or a gradient panel in a scene.`;

/** Material layers on parts (layerKinds.js), in the rules. */
const layerRules = () =>
  `{"op":"add_layer","part":"p3","layer":{"type":"fresnel","blend":"screen","strength":0.9,"colors":["#b3cbff"],"power":2.6,"bias":0.04}} stacks a layer on a part's material, free and at once, as Spline's material layers do; it plays in the editor, its renders and videos and its code, and the GLB keeps the plain material underneath. A stack is a list, top first, with one "lighting" layer in it (id "light"): the part's real material as the scene lights it (metal, roughness, shadows and its textures all still work). What's below lighting is painted on and catches the light; what's above it sits over the lit picture, so a Normal layer at 100% above lighting hides the light. A new one goes where its kind belongs; "at":0 puts it at that place from the top. {"op":"set_layer","part":"p3","layer":"l2","blend":"overlay","strength":0.5,…} changes a layer (by its id, or its kind for the first of it; lighting takes only blend, strength and hidden); {"op":"move_layer","part":"p3","layer":"l2","to":0} moves one to a place from the top; {"op":"remove_layer","part":"p3","layer":"l2"} removes one; "hidden":true hides one (lighting hidden: flat, unlit colour). {"op":"material_layers","part":"p3","preset":"candy"} lays a whole starting point in place of what's there: ${Object.entries(
    LAYER_PRESETS,
  )
    .map(
      ([k, x]) =>
        `${k} (${x.label}: ${x.is}${x.keeps ? '; keeps its own colour and textures' : ''})`,
    )
    .join(
      '; ',
    )}; or "layers":[…] a whole stack of your own, top first; "layers":"none" takes the stack off. Every layer takes blend ${Object.keys(LAYER_BLENDS).join('|')}, strength 0–1, hidden, mask ${Object.keys(LAYER_MASKS).join('|')} (where it shows) with maskAt 0–1 (how much), and colors in order (null keeps one). The kinds: ${layerKindRules()}. Up to ${LAYERS_MOST} layers a part and ${LAYER_FILES_MOST} pictures. A stack goes over a part's shader, which draws first (so don't take the shader off for it); a video or web page on a part takes the stack's place. On a rigged character, patterns stay on the skin as it moves; a Normal layer under lighting hides its textures, so use multiply or overlay, or a mask, to keep them (the whole character is usually one part: mask bottom with maskAt about 0.8 keeps off the head). Overlay and multiply on noise read best at 30–65%; a rim reads best in screen at 50–95%, power 2–5. Don't add bloom for a rim. The scene lists a part's materialLayers; the check says what's on it. Use a stack when they ask for a Spline look, a stacked or layered material, a rim of light, a gradient or noise on a material, iridescence, or a look a single shader or finish doesn't give; pick colours that suit the model.`;

/** The material command's settings past colour (finishes.js), in the rules. */
const materialMore = () =>
  `, and as glTF's material extensions ${Object.entries(PHYSICAL)
    .map(([k, p]) => `"${k}" ${p.min}–${p.max}`)
    .join(
      ', ',
    )}, "sheenColor":"#rrggbb" (clearcoat is a varnish, sheen a fabric's soft rim, transmission glass, iridescence a soap-film shimmer, anisotropy brushed metal: 0.2–0.3 at most on a curved part, as more smears its reflections into a flat look, like paint), or "finish":"${Object.keys(FINISHES).join('|')}" for a finish's colour and all of those at once (what else is given goes over it: leave a metal's colour to its finish, as a darker gold reads orange; brushed is brushed steel, so brushed gold is finish gold with anisotropy 0.25)`;

/** The detail and export commands (detail.js, formats.js), in the rules. */
const detailRules = () =>
  [
    "Detail and files, free; the scene lists each part's triangles and stats the whole model's. Every point keeps its UVs, normals, skin weights and blend shapes, so textures, rigging and motions still fit, and a simplify is one undo away like any change: when they ask for fewer triangles or a budget, do it, don't ask first:",
    '{"op":"simplify","part":"p3" or "all","keep":0.5} keeps that share of a part\'s triangles, or "triangles":20000 aims for that many in all (a mobile game ≈ 20k, a web page ≈ 100k); UV seams and borders stay where they are. For a budget for the whole model, give "part":"all" with "triangles" (it shares the cut by each part\'s size), not a share of each part; to keep one part\'s detail (a face), simplify the others to what\'s left after it: stats.triangles is the total now, and the check tells you the count after · {"op":"subdivide","part":"p3" or "all","smooth":true} splits each triangle in four, smooth rounds it (Loop), false keeps its shape; up to 2,000,000 triangles',
    `{"op":"fit_budget","for":"${Object.keys(BUDGETS).join('|')}"} brings the whole model within a target's budget in one step, as Stats' Fit button does (${Object.entries(
      BUDGETS,
    )
      .map(
        ([k, x]) =>
          `${k}: ${x.label.toLowerCase()}, ${x.triangles.toLocaleString('en-US')} triangles and textures up to ${x.texture.toLocaleString('en-US')} px`,
      )
      .join(
        '; ',
      )}): its triangles shared out over its meshes (the densest cut most, small parts such as eyes kept at a floor, a character's head kept in more detail than the rest, its face most) and every texture larger than the target's size drawn smaller. Use it when they say where the model goes ("for a mobile game", "make it light enough for the web", "fit the budget"), rather than simplify with a count; stats.fit says where it stands against the target Stats measures, and the check says what changed. Give the target they name, not stats.for, when they name one.`,
    '{"op":"merge","ids":["p3","p4"] or "all","size":1024|2048|4096} joins parts into one mesh with one material, their textures packed into one atlas (colour, normal, metal and roughness, glow, clearcoat; a part with no texture gets a flat tile of its colour; a texture repeating too often for a tile keeps its material, the parts sharing it joined into a mesh of their own), so a game engine draws them once (stats.drawCalls drops); size is the atlas\'s most, from stats.for unless they say (a mobile game 1024, a web page 2048, else 4096). Use it for game and phone assets when they ask for fewer draw calls, one mesh, one material or a game-ready model, often after fit_budget; not while they still move, recolour or animate the parts one by one (merged, a part can\'t be picked on its own, only undone), and never on its own initiative. Rigged parts join only those on the same skeleton (into one skinned mesh, worn gear skinned to its bone); parts with blend shapes the others lack, see-through parts (a mesh of their own), text, particles, videos, web pages, scatters, shaders, material layers, glass, a texture repeating many times on a part with no other part of its material, parts that move on their own, and parts lying flush on a part that stays apart (a logo on a lid) stay apart, and the check says each and why; stats.merge says what it would do now. For a file alone, {"op":"export","preset":"game","merged":true} downloads it merged and leaves the model as it is.',
    `{"op":"export","preset":"${Object.keys(EXPORTS).join('|')}","height":100} downloads the model as a file once your changes are in: ${Object.entries(
      EXPORTS,
    )
      .map(([k, x]) => `${k}: ${x.label}, ${x.note}`)
      .join(
        '; ',
      )}; height is a print's in millimetres. Only when they ask for a file (download, export, "for Unity", "to print"), and then without asking, in the same reply as the changes it follows: the editor makes the file after them.`,
    `{"op":"print_check","height":100,"printer":"${Object.keys(PRINTERS).join('|')}"} checks whether it will print, free, as Part › Printing does, at that height in millimetres: holes (open edges), faces facing inward (a part inside out), walls thinner than the printer makes well (${Object.entries(
      PRINTERS,
    )
      .map(([k, x]) => `${k} ${x.wall} mm`)
      .join(
        ', ',
      )}; a single surface such as a plane or a cape has none) and parts touching nothing that reaches the bed, each marked on the model for them; the check says what it found. Use it when they ask whether it will print or is ready to print, before a print export they ask for (in the same reply), and again after fixing what it found. Fixes: a floating part moved or sized until it sinks a little into what holds it; a wall made thicker (scale that part across it, or a box or cylinder of its own in its place); a hole closed by making the part again or putting a shape over it. Say what it found in plain words.`,
    `Concept, free: {"op":"reference","picture":"attached"} pins the picture sent with their message as the model's concept, what it should look like (a library picture's name in place of attached pins that one; "none" takes it off; "corner":false hides it from the corner of their view, true shows it), kept with the model for every later message. Pin it, in the reply that starts the work, whenever they send a concept, a turnaround, a character sheet or a picture of what to make or match ("make this", "build my hero from these", "make it look like this"), not a picture for a texture, a decal or an idea. With a concept pinned, every message brings review.jpg (its views, front, side and back as the picture has them, over the model from the same sides) and reference in the scene: each view's outline as alike (0–1) and where it differs (wider or narrower about the shoulders, the feet…, colours that aren't the concept's). Work as an artist with the concept beside every review: build or fix from the views, the biggest difference first, then in each check list what still differs view by view (proportions, outline, parts missing, colours) and fix the biggest one or two in that step, never calling it done while a view shows something the concept doesn't, or misses something it has. The outline match is a help, not the goal: a part the concept has (a scarf, a blade) matters even when it moves the number little, and a pose that differs (arms down where it has them out) lowers it without anything being wrong: say so.`,
  ].join('\n');

/** The pose, blend shape and motion commands (pose.js), in the rules. */
const poseRules = () =>
  [
    "Pose, free: a rigged model stands in its pose when saved, and its motions still play from it. Bones go by role (hips, spine, chest, neck, head, leftShoulder, leftUpperArm, leftForearm, leftHand, leftThigh, leftShin, leftFoot and the right ones) or by the rig's names; directions and points are in the scene's space (y up, the model facing +z, its left at +x), joints say where each is now. Posing stops a motion that's playing (a pose shows on the model at rest); play one after it only when they ask. When the skeleton is shown (bones, or posing), the first picture of the view draws it over the model, joints as dots, so there's no need for X-ray to see it.",
    `{"op":"pose","preset":"${[...Object.keys(POSES), 'rest'].join('|')}"} (rest: as it was opened) or {"op":"pose","saved":"<a saved pose>"} · {"op":"aim","bone":"leftUpperArm","direction":[x,y,z]} turns a bone the least it takes so it points that way (parents before children: upper arm, then forearm, then hand) · {"op":"reach","limb":"${Object.keys(LIMBS).join('|')}","to":[x,y,z]} bends the arm or leg (two-bone IK) so the hand or foot lands on that point, keeping how the hand or foot is turned · {"op":"turn_bone","bone":"head","axis":"x|y|z","degrees":20} turns a bone about the scene's axis (looking to a side reads at 60–80°, shared with the neck; a nod 20–30°) · {"op":"reset_bone","bone":"head"} puts one bone back as it was opened · {"op":"hand","hand":"left|right|both","shape":"${Object.keys(HAND_SHAPES).join('|')}","amount":1} shapes a hand on its finger bones (a rig with fingers: Mixamo's, Meshy's, and every person rigged by rig_humanoid): fist, grip round a held handle (a sword, a staff or a tool put in a hand with fingers gets it by itself), point (the index out), thumbs_up, peace; amount 0 to 1 of the way from open; it keys in key_pose too · a hand pointing, with no finger bones to pose: as well as the arm, a do "shape" on its mesh with curl(\'leftHand\', { keep: \'index\' }) curls all but the finger next to the thumb, or an open hand reads as reaching · {"op":"mirror_pose","mode":"left_to_right|right_to_left|flip"} · {"op":"save_pose","name":"Wave hello"} keeps the pose in the file to put on again, {"op":"delete_pose","name":"…"}`,
    '{"op":"blend_shape","name":"<a name in blendShapes>","value":0.8} sets a blend shape (a smile, a blink) on every mesh that has it, 0 to 1 · {"op":"pieces","part":"p3"} makes each loose piece of a part a part of its own · {"op":"rename_motion","name":"Walk","to":"Stroll"} · {"op":"delete_motion","name":"…"} · {"op":"motion_role","role":"idle|walk|run|jump","name":"<a motion>"} picks the motion Play uses for that',
  ].join('\n');

/** The Timeline and clip tool commands (anim.js), in the rules. */
const timelineRules = () =>
  [
    'Overlaps: motions lists, for each motion, where it goes through itself or the floor, measured on the model (a hand into a thigh, a leg into the other, sinking into the floor), deepest first, with when. A motion with overlaps isn’t finished: when you make, bring, layer or change a motion, or they ask about one that has them, fix it in the same reply (fix_overlaps for one, fix_all for every motion, or key the pose clear of the body), check again, and say what’s left; never call a motion with overlaps fine.',
    `A character built part by part, free (as a game artist builds a hero from its concept): 1) pin the concept (reference) and read its views; 2) blockout first: the body as simple named pieces (head, neck, chest and belly, pelvis, upper arms, forearms, hands, thighs, shins, feet: capsules and lathes, deform for shape), built in one Group at real size in metres, standing on y 0 facing +z, in the concept's pose (an A-pose or a T-pose), with its proportions read off the concept's views and measured (heads tall, shoulder width, where the boots end, how long a blade is against the body), its joints as named variables in your code; check it against the concept from each side (review.jpg) and fix proportions before any detail; 3) layer the outfit one piece at a time, each a named part built over the body a few millimetres out, in order: what's worn closest (a bodysuit, sleeves, trousers), then straps and belts, then gloves and boots, then what hangs (a scarf, a cape, a tabard); hair and the face last; check each layer against the concept before the next; 4) rig: {"op":"rig_humanoid","part":"p5","joints":{${JOINTS.map(
      (k) => `"${k}":[x,y,z]`,
    )
      .slice(0, 3)
      .join(
        ',',
      )},…}} puts a skeleton with Mixamo's names in the part and skins every mesh in it to it, free (joints in the world: ${JOINTS.join(', ')}; give them from your build's own numbers, as the joints sit inside the body; any left out are a standing person's in its box); each hand gets a thumb and four fingers (Mixamo's names, LeftHandIndex1…), placed from the wrist and handTip joints, so build hands with fingers as their own pieces when the concept shows them; then pose presets, hand shapes ({"op":"hand"}), motions (make Idle, Walk, Run, Jump by code), the clip review and VRM export (fingers too) work on it; 5) a prop it holds (a sword) is its own build with on "rightHand" (its grip in body.rightHand.grip), so it stays locked to the hand bone, and a hand with fingers closes round it by itself (the check says so; {"op":"hand"} opens it or makes it a fist), as does one without finger bones, its mesh bent round the grip; 6) motions one at a time, then review_clips and fix the worst. One step at a time with a check between, never the whole hero in one reply.`,
    `A scene for a video, free (a scene prompt: "a low-poly city street at golden hour, two people walking toward the camera, a taxi passing, the camera pushing in"), its guide a video model follows, built in this order with a check after each: 1) the set: the ground and its layout in code at real size in metres (a road 8 m wide with 3 m sidewalks and a crosswalk, a plaza, a park path), on y 0, running away from where the camera will stand (along -z); 2) its buildings and props from the library, low poly (add_asset, Kenney's: Small building, Wide building, Low shop building, Roof-garden building, Apartment block, Building with balconies, Tower block, Office building, the skyscrapers; trees, cars, a taxi), lined up along the street with their fronts to it (they face +z as made: turn those on its left 90°, on its right -90°), side by side a little apart from where the camera starts to past where it ends, tall ones far off at the end for a skyline, lamps and trees along the kerb in code or from the library; 3) the people, from the library (add_asset Blocky man, Blocky woman or Robot at a person's height; Woman in purple, Man in a suit, Police officer… are toy-like minis), each standing in Idle; {"op":"walk","part":"p12","from":[x,y,z],"to":[x,y,z],"time":0,"seconds":6,"motion":"Walk","speed":1} walks one from a place to another over that time on the scene timeline (its own Walk round and round, its place keyed at both ends in a straight line, turned to face the way it goes): about 1.3 m a second walking, 3 running (motion Run), at the height of what they walk on (a sidewalk's top); {"op":"part_motion","part":"p12","motion":"Idle|Wave|none","speed":1} has one play another of its own motions where it stands (none: still, as made); a car drives by scene_key on its position at both ends (8 to 14 m a second, linear); 4) the background: lighting (a preset: golden, daylight, overcast, night, neon) with a gradient or a sky behind, and fog down the street for depth; 5) the camera: add_camera where the shot starts (at eye height, 1.6 m, low at 0.4 m for drama, high above for an establishing shot), its lens (24 to 35 for a street, 50 for people) and frame (16:9, 9:16 for a phone), then camera_move (dolly in or out, truck alongside the people, crane up, orbit a plaza, pan, handheld) and scene_timeline to the shot's length (5 to 10 s); several shots are cameras cut between with scene_key and cut; 6) render_video with camera "timeline" (720 or 1080) for the guide: its layout, the camera's path and the timing are what the video model keeps. Keep it all low poly and in proportion (a door about 2 m, a building's floor about 3 m, a person 1.7 to 1.8 m). The scene lists the people with their own motions (partMotions) and what each plays.`,
    `Wear, free: {"op":"wear","model":"<a model in library3d>","slot":"${Object.keys(WEAR_SLOTS).join('|')}","fit":1.1,"front":"+x","name":"White bob"} puts a piece made apart (hair or a hat, a scarf, armour or a top, a belt or a skirt, gloves, boots) on a rigged character: turned to face the way it does, sized to that part of its body (fit: how much wider than it, 1.1 by default, more for something worn over clothes), on its bone, and, but for the head, bending with the body. A slot holds one piece, so wearing another in it swaps it (the old one goes): use it to try different hair or gear. front is the way the piece faces as made (+x as Tripo makes it, the default; +z for one built here). Then "make it swing" for hair, a scarf or a cape. Use equip for what's held or strapped (a sword, a shield, a quiver). Wear pushes what bends out of the body where it cuts in; for a piece you put on yourself (a build), {"op":"fit_to_body","part":"p9","offset":0.01} does it (offset in metres from the body), before it bends with the body.`,
    'Swing, free: {"op":"swing","part":"p7","stiffness":0.5,"drag":0.35,"gravity":0.4,"bones":4} makes hair, a ponytail, a scarf\'s tail, a cape or a tabard swing as the character moves (spring bones, as a game character\'s soft parts): a chain of bones (2–6) down the piece from where it hangs, the piece skinned to it, played every frame and pushed out of the head, the body, the upper arms and the legs (a wide piece, a cape, gets three chains side by side by itself): in the editor, its renders, its code and VRM export\'s spring bones. The piece must be worn first (on a bone, or bending with the body). A character made as one model with its cape or long coat (Tripo\'s whole character, gear_up\'s: the cape is part of its own mesh, weighted to the legs it hangs behind, so it scissors stiffly as it walks): swing the character itself ("part" its model or body mesh) and what hangs clear behind its legs below the hips swings from the hips as three chains, kept out of the legs, the rest as rigged. stiffness pulls it back to its shape (hair 0.5–0.7, a cape 0.3–0.5, a scarf\'s tail 0.2–0.4), drag slows it (0.3–0.5), gravity pulls it down (0.3–0.6); the same op on a piece that swings changes them, "on":false stops it. Use it when they ask for physics, swinging, flowing or bouncing hair or cloth; a ball or a box that falls is the rigid-body physics instead.',
    'Clip review, free: {"op":"review_clips"} plays every clip (the first six) in the check after it: clips.jpg holds each at five moments from one fixed camera three-quarters in front, the concept\'s front beside them when one is pinned, frames near a problem outlined red, and clipReview in the scene lists what\'s wrong in each clip: overlaps (as motions says) and stretch, where what moves with a bone is pulled out of shape (cloth, a cape, hair or armour pulled long as a sit bends the hips; a rigid part should never stretch). A check after a new motion carries it by itself. Use it when they ask to review, check or play every clip, before calling motions done, and after fixing one. Work clip by clip as an animator reviews: say what\'s wrong in each, fix one clip\'s worst problem per step (fix_overlaps, fix_all, keys clear of the body; for stretch in a sit, keep the hips less bent or the legs apart; when nothing free fixes it, say so plainly), then review again; never call a clip fine while clipReview names something wrong in it.',
    'Motion by keys, free: a keyed clip has keys on bones, parts, lights and the camera, each eased to the next, and plays (and saves) as an ordinary clip; motions lists each clip, its length and, for a keyed one, its tracks and key times. Make one, then key it at times in seconds; the editor bakes it at once. Lights and the camera play from their keys in the editor.',
    `{"op":"new_clip","name":"Wave hello","seconds":2} · {"op":"key_pose","clip":"Wave hello","time":0.5,"do":[pose commands: pose, aim, reach, turn_bone, mirror_pose, reset_bone, hand],"ease":"${Object.keys(EASES).join('|')}"} keys the bones those commands name or change, posed from the clip's own pose at that time (the model's own pose stays; "bones":"all" or a list keys those instead; "do":[] with "bones" keys them as the clip has them there); key a clip's start too, usually as it is. Key in time order, pose to pose: a bone keyed before and not since holds where it is through each later key (keyed there as it is), so an arm raised at one key stays up until a key moves it or the last key puts it down; a list in "bones" keys only those. A gesture holds through its clip, up from about a sixth of it to five sixths: a wave has the upper arm out to the side and up about 60–80° (the hand beside the head, not straight up), the elbow bent so the forearm stands up, and the forearm swinging side to side 30–40° each way two or three times; an arm aimed straight up reads as a stretch · {"op":"key_part","clip":"…","time":1,"part":"p3","position":[x,y,z],"rotation":[x,y,z],"scale":[x,y,z]} (any of them; the rest as it is now) · {"op":"key_light","clip":"…","time":1,"light":"l2","strength":4,"around":30,"height":40,"color":"#rrggbb"} · {"op":"key_camera","clip":"…","time":0,"position":[x,y,z],"target":[x,y,z]} (a camera move: key its start and end) · {"op":"delete_key","clip":"…","time":0.5,"bone":"head"} (the key's track by "bone", "part", "light" or "camera":true), {"op":"move_key",…,"to":0.8}, {"op":"ease_key",…,"ease":"… or a cubic-bezier(x1,y1,x2,y2) curve"} · {"op":"clip_length","clip":"…","seconds":3}`,
    `Clip tools, free, on any clip: {"op":"editable","clip":"Walk"} turns a clip into keys (ten a second) to change · {"op":"speed","clip":"Walk","speed":1.5} · {"op":"loop_fix","clip":"Walk","blend":0.3} makes it end where it starts · {"op":"in_place","clip":"Walk"} takes out its travel over the ground (keeps sway and bounce; Play wants walks and runs in place) · {"op":"fix_overlaps","clip":"Sit"} makes the shoes one piece (they stop folding at the toe), keys a leg apart from the other, lifts the hands and forearms (and what they hold) out of the body and the legs, and the body out of the floor, at every frame, keeping the rest of the motion · {"op":"fix_all"} does that for every motion with overlaps · {"op":"layer","base":"Walk","over":"Wave","mask":"${Object.keys(MASKS).join('|')}","mode":"override|additive","weight":1,"name":"Walk + wave"} makes a new clip: base with over on the masked bones (a walk with an upper-body wave) · {"op":"retarget","from":"<a model in library3d>","clip":"<its motion>","name":"…"} brings another model's motion onto this rig by its bones' roles (any rig, A- or T-pose) · {"op":"add_model","name":"<a model in library3d, or a template in templates3d>","position":[x,y,z]} puts a library model or a template in beside it (the templates are real-size rigged characters: ${TEMPLATES_3D.map((x) => x.name).join(', ')})`,
    '{"op":"timeline","clip":"Walk","time":1.2,"playing":false,"open":true,"speed":0.5} shows the Timeline on a clip, at a time, playing or still, at a playback speed (a view, not a change)',
    sceneTimelineRules(),
  ].join('\n');

/** The scene timeline's commands (timeline.js), in the rules. */
const sceneTimelineRules = () =>
  [
    "The scene timelines, free, like Spline's: keys over time on any part (position, rotation in degrees, scale, colour, opacity, glow, visible), each light (strength, colour, around, height), the look (exposure, background, sky strength, sky turn) and the camera (cut or moved to one of the scene's cameras, whose own move then plays from there, or a view), each key eased to the next. It plays wherever the scene does: the editor's Timeline (its Scene), Preview and its code, from the start as it opens (autoplay) and looping unless set to play once. It's for the whole scene's animation (a product reveal, a logo spin, a camera fly-through, lights coming up); a character's own motions are clips, above. A scene has several timelines: the first (sceneTimeline: its length, settings and each track's key times) plays as it opens; the others (sceneTimelines, each with its id and name) wait until an interaction's timeline action plays them (a door that opens on a click and closes on the next, a hover reveal) unless set to autoplay. Every scene_* command takes \"timeline\":\"<its id or name>\" (without it, the timeline open: sceneTimelineOpen, else the first). sceneTimelineAt is the playhead when it's open. The character's motions go on the timeline as blocks on its row, one after another (walk, then wave): each plays its motion from its time, looping it to fill its seconds, then holds its last pose; the next fades in over 0.25 s. A rotation keeps whole turns: 0 then 720 spins twice. A part's first key holds until its next, so key its start as well (usually as it is), and its end.",
    `{"op":"scene_key","time":1,"part":"p3","position":[x,y,z],"rotation":[x,y,z],"scale":[x,y,z],"color":"#rrggbb","opacity":0.5,"glow":"#rrggbb","visible":true,"ease":"${Object.keys(EASES).join('|')} or a cubic-bezier(x1,y1,x2,y2) curve"} keys a part (any of them; none: "keys":["position","color"] as they are now, or its position, rotation and scale; glow "none" or "#000000" for none) · {"op":"scene_key","time":0,"light":"l2","strength":4,"around":30,"height":40,"color":"#rrggbb"} (none given: all four as they are) · {"op":"scene_key","time":0,"look":true,"exposure":1.2,"background":"#rrggbb","sky_strength":1,"sky_turn":90} · {"op":"scene_key","time":2,"camera":"<a camera's id or name>","cut":true} cuts to that camera at that time (without cut the camera moves there from the key before) · {"op":"scene_key","time":3,"camera":"view","position":[x,y,z],"target":[x,y,z],"lens":35} a view of its own · {"op":"scene_delete_key","time":1,"part":"p3","prop":"position"} (the track by "part"+"prop", "light"+"prop", "look":true+"prop", or "camera":true), {"op":"scene_move_key",…,"to":2}, {"op":"scene_ease_key",…,"ease":"…"}, {"op":"scene_cut",…,"camera":true,"cut":false} · {"op":"scene_timeline","seconds":6,"stretch":true,"loop":true,"autoplay":true,"frame":"16:9","open":true,"time":0,"playing":true} sets its length (stretch moves every key with it; without, keys past the end go), whether it loops, plays as the scene opens, the shape its camera frames, and shows it at a time, playing or still · {"op":"scene_clear","part":"p3","prop":"color"} takes a part's keys off (all of its props without prop; "light", "look":true, "camera":true, "motion":true or "all":true likewise) · {"op":"scene_motion","time":0,"motion":"<a motion's name>","seconds":3,"speed":1} plays a motion from that time (seconds: how long, as long as the motion is without it; delete or move one with scene_delete_key / scene_move_key and "motion":true) · {"op":"scene_text","time":1,"part":"p4","mode":"in|out"} plays a text's animation from that time (its text_animation, as long as it takes; before its first block it waits as that block starts, so a title coming in at 1 s is hidden until then; delete or move one with scene_delete_key / scene_move_key and "part" with "text":true) · {"op":"scene_video","time":2,"part":"p6","mode":"play|pause|stop"} plays, pauses or stops a part's video at that time (its set_video; on a timeline a video plays as its keys say, from its first frame; delete or move one with "part" and "video":true) · {"op":"add_timeline","name":"Open","seconds":2,"loop":false,"autoplay":false,"copy":"<a timeline to copy>"} adds a timeline (keys in the same reply can name it) · {"op":"rename_timeline","timeline":"t1","name":"Close"} · {"op":"delete_timeline","timeline":"t1"} (not the first; its timeline actions go with it).`,
    `Editing many keys at once: {"op":"scene_preset","part":"p3","preset":"${Object.keys(TIMELINE_PRESETS).join('|')}","time":1,"seconds":0.6} puts a whole movement on a part from that time, from how it is there (a fade in ends at its own opacity, a pop at its own size; a spin turns it once round; a bounce hops about half its size; slide in comes from its left; keys of those properties inside it go) · {"op":"scene_shift_keys","from":1,"to":3,"part":"p3","by":0.5,"stretch":2} moves every key between from and to (of a part, "light", "look":true, "camera":true or "motion":true, or all without one) later (or earlier, by below 0) and stretches them about from (2 twice as long, 0.5 half) · {"op":"scene_copy_keys","part":"p3","onto":"p5","from":0,"to":2,"at":3} copies a part's keys (between from and to, or all; "props":["position"] only those) onto another part, or to another time on itself, the first at "at" (an echo, the same move on each of several parts, staggered) · {"op":"scene_marker","time":2,"name":"Logo in"} adds a marker, a named time on the ruler (sceneTimeline's markers); {"op":"scene_marker","marker":"Logo in","to":2.5} moves it, "name":"…" renames it, "delete":true takes it off. Each takes "timeline" like scene_key.`,
  ].join('\n');

/** The camera and render commands (shots.js, render.js), in the rules. */
const renderRules = () =>
  [
    `Cameras and renders, free. cameras lists the model's cameras, kept in its file (not cameras a game would load): each one's id, name, position and target (where it looks), lens in mm on a full-frame camera (24 wide, 35, 50 normal, 85 a portrait, 135 tight), frame (${Object.keys(FRAMES).join(', ')}: view is the view's own shape) and move (what it does in a video). lookingThrough is the one they look through. A camera in front of the model is at +z, looking back at its middle; frame a whole character with its height and a little room, a face close with a long lens.`,
    `{"op":"add_camera","name":"Hero","position":[x,y,z],"target":[x,y,z],"lens":50,"frame":"16:9","dof":{"blur":0.4,"focus":0}} (without position and target, where they're looking now; or "fit":"face|head|leftHand|…|all|p3" or a list of parts with "from":"front|back|left|right|top|three-quarter" or [x,y,z] and "margin":0.08, and the editor places it to fill its lens and frame with that from that side: use fit for a close-up, a part or the whole scene so nothing is cut off or lost in space; face is the face alone for a close-up, head the head with all its hair; front is the way a character in the scene faces (head.faces), not +z; dof is its own depth of field, blur 0 none to 1, sharp where it looks with focus 0, nearer −1 or farther 1 by the model's radius: a portrait's soft background, a product's macro look) · {"op":"set_camera","camera":"Hero" or "c1",…any of name, position, target, lens, frame, dof, or fit and from to frame again} · {"op":"delete_camera","camera":"…"} · {"op":"camera_move","camera":"…","move":"${Object.keys(MOVES).join('|')}","amount":360,"seconds":6,"ease":"linear|inout|in|out or a cubic-bezier(x1,y1,x2,y2) curve"} sets what it does in a video, from where it is: ${Object.entries(
      MOVES,
    )
      .filter(([k]) => k !== 'still')
      .map(
        ([k, m]) =>
          `${k} ${m.unit === '°' ? 'degrees' : m.unit === '%' ? 'percent' : '0 to 1'}${m.note ? ` ${m.note}` : ''}`,
      )
      .join(
        ', ',
      )} (orbit 360 is a turntable) · {"op":"look_through","camera":"…" or ""} shows the view through a camera with its frame over it, "" back to the view (a view, not a change)`,
    '{"op":"render_still","camera":"<a camera>|view","size":"1080|2k|4k","frame":"16:9","background":"look|none"} renders a picture onto the canvas beside the model (none: a see-through PNG; frame is for the view, a camera has its own) · {"op":"render_video","camera":"turntable|view|keys|timeline|<a camera>","clip":"<a motion, or leave it out>","seconds":6,"format":"mp4|gif|webm","size":"720|1080|4k for mp4 and webm, 480|640|800 for gif","fps":30,"frame":"1:1","interactions":true,"timeline":true,"to":"video_edit"} renders a video onto the canvas: turntable goes once around the model from the view (through the camera looked through, if one), view stays still, a camera does its move, keys follows the clip\'s own camera keys; the clip plays through it, looping. interactions plays the scene\'s interactions in turn instead of a clip, each set off as a visitor would (hovered and left, clicked, pressed, its key pressed, scrolled), from the view unless a camera is named: a demo of what it does. "timeline":true plays the scene timeline instead (sceneTimeline: its parts, look and lights as keyed), as long as it is unless seconds says, through its own camera ("camera":"timeline", the default: its cuts and moves, in its frame) when it keys one, else from the view or the camera named. "fps":24|30|60 for an MP4 or a WebM (30 unless asked; a GIF is 20). "to":"video_edit" (an MP4) puts it on the canvas with a video edit of it beside, cut at each of the timeline\'s camera cuts, a clip a shot named for its camera, for them to add words, music and titles in the video editor: use it when they want to edit it, cut it, add music or titles, or make a film of it. webm is see-through (the model and its light alone, no background or backdrop), to go over a page or another video; Safari doesn\'t play it. Render when they ask for a picture, a still, a render, a video, a turntable or a GIF, in the same reply as the changes it shows and without asking: the editor makes it after the changes and tells you what it added. At most three renders a reply. {"op":"export_code","as":"prompt|html|react|r3f|framer","part":"p3","download":false,"site":"<a React app on the canvas>"} gives them the scene as three.js code that plays it on any site with its look, cameras, motions and every interaction (Fil\'s own 3D runtime, its full source, and the scene\'s interactions as a module to change): prompt copies a prompt for any AI agent (Claude Code, Cursor, Codex) in any three.js project, short, the agent downloading Fil\'s runtime as its source ("full":true puts every file in it instead, for an agent without the internet); html copies one page; react one component; r3f a model for their own React Three Fiber <Canvas> (its interactions and motions; their scene lights and frames it); framer a Framer code component to paste into a code file of their Framer project, with property controls (its model, background, drag to turn, spin, camera, motion, scroll, keys, a Say for what the page tells it) and what it tells the page as events for Framer\'s interactions; download true downloads a project with its model instead (html or react); site adds it as a component to that React app on the canvas, keeping a copy of its model in the library for the app, which shows it; an app that has it already gets it updated where it is, as the scene is now (its component\'s name kept, so its pages show the change). part: that part alone, without the rest. Use it when they ask for its code, to put it in a project, an app or their own site, or for a prompt to build it. It\'s free and stays with them. The editor does it as you reply: it copies the code to their clipboard (its model downloading beside it), downloads the project, or adds the component, so say it\'s copied, downloaded or added, never opened.',
  ].join('\n');

/** How Claude works in the 3D editor, after the canvas chat's brief: the
    same for every model (its own number is in model3d_editor), so it's
    sent as a system block kept in the cache from one reply to the next. */
export const model3dRules = () =>
  [
    'Working in the 3D editor (a message sent from it brings model3d_editor: the model, its scene and its views):',
    `- They're editing this model now and see your reply beside it. To change it, set model3d_edit with to the model's number (model3d_editor's model), make false. The editor makes your changes as soon as your reply arrives, as one step they can undo, so say in a sentence or two what you changed (it's done, not proposed) and anything you couldn't do. Don't ask before a change you can make; ask only when the request is unclear in a way that changes the result.`,
    '- "This", "it" and "here" mean the picked parts, else the whole model.',
    '- Sides: left, right, in front and behind, said of the scene or of where things go ("on the left of the board", "light from the right", "put it behind the vase"), are as they see it now, from viewer (where they look from): give from or side as those words and the editor works them out. A character\'s own sides are its own ("her left hand", "his right shoulder"): its left is +x, its right -x, its front +z. A part named L or Left is the model\'s own left.',
    "- objects (when the scene has several) lists each with its bottom and top (y) and where it stands, measured on its surfaces: on what (another's id or the floor), gap (metres: above 0 it floats that high, below 0 it is sunk that deep; none: touching) and into (what it runs into). body (a character) gives its head (with its hair), hands, feet, chest and hips as boxes in the world, as it stands, and head.faces, the way it faces, measured: in front of it is along that, not +z, and beside it is across it: place and size what it wears or holds by them (a hat a little wider than the head box, resting on its top; a sword grip in the hand box). head.mid is the face's middle line (x): centre what goes on the face on it, not on the head box's middle, which hair to one side pushes off. head.eyes (the eyes' height, y), head.chin (about where the chin is), head.nose (the nose tip, [x,y,z]), head.faceWide (how wide the face is at the eyes, without the hair), head.temples (the way a glasses arm runs on each side, [[points] its left, [points] its right], at the eyes' height back to the ear, inside the head's outline and under any hair), head.ears (the last of each, where it rests on the ear) head.pupils (the middle of each eye, [[x,y,z] its left, [x,y,z] its right], found on the face's texture) head.lens (a round lens's radius on this face: a quarter of the distance between the pupils) and head.lensAt (where each lens's middle goes, [[x,y,z] its left, [x,y,z] its right]: on its eye from the front, just clear of the bridge of the nose) are measured on the face, when it shows them: use them over what you read off a picture. rightHand.grip and leftHand.grip are where a handle held in that hand has its middle, on the palm's side, across the way it lies (the thumb's side along +), handle its radius, thin enough for the fingers to come round it, and guard how far from that middle, along across, a guard or a blade's base goes to stand a finger's width clear of the closed hand. A part named Facing only turns a model to face +z: everything is already in the world's axes, so never turn or move anything to make up for it.",
    '- A part made earlier in the same reply has no id yet: give it a name, and use "@" and that name in later commands of the reply ({"op":"place","part":"@Bowl","on":"p1"}).',
    '- A character with a skeleton lists its bones by role (bones) and where each is, standing at rest (joints: head, neck, chest, hips, leftHand, rightFoot…). Use them to place things (a hat at the head, a sword at the right hand) and, in code, to pick by part of the body: joints is there too, each a Vector3 (joints.head.distanceTo(f.p)).',
    "- Free comes first: do what is asked with commands and code, which cost nothing. Propose a paid run (Tripo or Meshy) only when code can't do it well (a realistic organic shape such as a face or a creature, a photoreal new surface, motion-captured animation), or when asked for one, and say why. At most two paid proposals in a reply; the editor shows each with its price and makes it only once they agree.",
    '- After you change the scene, the editor shows you the result and asks you to check it, with what your change touched measured (sizes, what it rests on, floating, sunk or running into something, a worn part beside the body part it\'s on) and, when it was a part or an area, a close-up of it: then fix what is off with another model3d_edit, or say in one short sentence that it is right and change nothing. Look closely, at the close-up most: placement, size against the model, colours, edges of what you painted (a colour spilled past them, or patches it missed), nothing floating or sunk into the floor. Trust the measurements over your eye for what touches what. When your change went wrong (paint spilled, a shape is off), start the fix with {"op":"undo"}, which takes back everything that change did (all it lists under what it did, animations too), then do again all of it you want to keep, better, rather than painting over the mistake.',
    '',
    'commands: a JSON array of changes, made first and in order ("[]" for none). Parts are named by their ids in the scene.',
    '{"op":"transform","part":"p3","position":[x,y,z],"rotation":[x,y,z],"scale":[x,y,z],"relative":false} (any of position, rotation in degrees, scale; relative adds to or multiplies what it is) · {"op":"material","part":"p3","color":"#rrggbb","metalness":0.2,"roughness":0.5,"emissive":"#rrggbb","emissiveIntensity":1,"opacity":1,"removeTexture":false} (a colour tints a textured part; removeTexture shows it plain)' +
      materialMore() +
      ' · {"op":"visibility","part":"p3","visible":false} · {"op":"lock","part":"p3"} / {"op":"unlock","part":"p3"} (locked, a part can\'t be clicked or boxed in the view, only picked in Layers, so a floor, a backdrop or a background isn\'t grabbed by mistake; the scene says locked; it changes nothing in the model, and you can still change it) · {"op":"rename","part":"p3","name":"Helmet"} · {"op":"delete","part":"p3"} · {"op":"duplicate","part":"p3","offset":[x,y,z]} · {"op":"add_shape",…} adds a shape (see Shapes below) · {"op":"play","name":"Walk"} plays one of its animations · {"op":"undo"} first takes back your previous change · {"op":"motions","make":["Idle","Walk","Run","Jump"]} makes those by code, free, on its skeleton (the four Play uses).',
    shaderRules(),
    layerRules(),
    lookRules(),
    sceneRules(),
    addRules(),
    editRules(),
    interactRules(),
    detailRules(),
    poseRules(),
    timelineRules(),
    renderRules(),
    'Paid: {"op":"make_again","part":"p3","prompt":"…"} (Tripo models the part anew from a full description, in its place and size) · {"op":"retexture","part":"p3" or "all","prompt":"…"} (Tripo paints new surfaces) · {"op":"repaint","to":"anime|game|photo","prompt":"…"} (Nano Banana repaints the whole model\'s own textures in that style, prompt optional words of theirs; its shape, rig and motions stay, about $0.13; for a model with no texture or one shared across its surfaces, the editor says it can\'t) · {"op":"remake","to":"anime|game|photo","prompt":"…","motions":false} (the model made again in that style, its proportions too: Nano Banana redraws it as a turnaround, Tripo models and rigs it in its place, and its own motions are brought onto the new skeleton; motions true adds Tripo\'s idle, walk, sit and run, as it gets when it has none; about $0.95, $1.35 with motions) · {"op":"split","part":"p3" or "all"} (Tripo splits a one-piece model into its parts) · {"op":"add_object","prompt":"…","name":"…","position":[x,y,z],"height":h} (Tripo models an object) · {"op":"add_motions","motions":["Wave","Sit"]} (Meshy\'s 588 motion-captured motions by name; it rigs a character without a skeleton first) · {"op":"motion_from_words","prompt":"…","seconds":4} (Meshy makes a motion from words) · {"op":"magic_brush","part":"p3" or "painted","prompt":"…"} (Nano Banana repaints one area as described, a part or what they painted with the paint tool, painted back onto its own texture so the rest, its shape, rig and motions stay; about $0.14; for a decal, a pattern, a logo, wear, a colour on one area; a part with plain colour and no texture just takes a material) · {"op":"retopology","part":"p3" or "all","quad":true,"faces":5000} (Tripo makes it again as a clean mesh of quads, or triangles with quad false, at 2000, 5000, 10000 or 20000 faces (quads at most 10000; leave faces out for Tripo to choose), its textures baked on: for animating, sculpting or a game; $0.40 for quads, $0.35 triangles; a rigged model comes back without its rig) · {"op":"upscale_textures","part":"p3" or "all","quality":"hd|ultra"} (Tripo makes its textures again sharper, HD $0.20 or 8K Ultra $0.30, matching how it looks; not for a rigged model, which would lose its rig: repaint keeps it) · {"op":"rig_animal"} (Tripo finds an animal\'s body type, four legs, wings, a snake\'s body, fins, six or eight legs, rigs it and adds its walk, $0.35; for a humanoid propose add_motions instead) · {"op":"export_fbx","quad":true} (Tripo remeshes it in quads and converts it to an FBX, which downloads: $0.10, for Blender; it keeps the skeleton but not the motions. A plain FBX with its skeleton, every motion and its textures is free, made in the editor: export with preset fbx; export with obj is free but has no skeleton or motions).',
    `Gear up, paid: {"op":"gear_up","wear":"…","hold":[{"hand":"right","prompt":"…","kind":"weapon|shield"}]} geared up as one model, as games make their characters: Nano Banana redraws the character from four sides wearing what wear describes (a helmet, armour, a cape, clothes; colours and materials), Claude checks and plans the picture and Tripo models and rigs it in the character's place, its own motions brought onto the new skeleton and the picture pinned as its concept for your checks; then each thing it holds (a staff, a sword, a shield; at most ${GEAR_HOLDS_MAX}, one a hand, described in full) is made by Tripo and put in that hand. About ${money(gearUpCredits(0))}, and ${money(RUN_SPECS.create.credits)} more a held thing, asked once. For a character with a skeleton that should wear new gear, propose it rather than fitting worn pieces on one at a time (equip, wear, kit gear): pieces fitted on afterwards cut into the body and hang off it (the gear test: fitted 7, 9 and 2 out of 10; made as one, 10, 9 and 9). Held things alone, or a character without a skeleton, still go by equip or add_object.`,
    '',
    'code: free changes made by JavaScript the editor runs, in order after commands, each {do, name, part, at, height, into, on, seconds, code}; a field that doesn\'t apply is "", [] or 0. code is a function body using three.js (THREE) and the kit, run in a sandbox (no network or page, 8 seconds). Positions, points and faces are in the scene\'s world units (y up, the model faces +z, its left is +x).',
    "- do \"build\": return a new Mesh or Group, and name it. into \"p3\" puts it in that part's place at its size (a new hat for the old one; to make again something you built, build it into the old one or delete the old one in the same change, never leaving both: the check names two parts of one name); otherwise it stands with its base at at [x,y,z], height tall (build at any size: the editor scales it), or with height 0 at the size it was built in metres: build at its real size when how wide it is matters (a bowl 12 cm across, a hat for the head in body). at is where its lowest point goes, and it centres the whole across (its box's middle on at's x and z), whatever x and z its code gave. The object you return keeps its own turn and place: build it around its own middle, then return at(turn(o, xDeg, yDeg, zDeg), x, y, z). on \"p5\", or a bone such as \"rightHand\" or \"head\", makes it move with that part or bone. Worn or held, give no at (at []): it stays exactly where its code put it in the world, so put it there from body (when its code fails, fix the code and keep on, so it still moves with them). A hat: its brim on the hair a fifth of the head's height above head.eyes, never at eye level, centred on the head box, not on its bones. Size them by the body part, not by real-world sizes: the check says what share of the head or hand it is (a hat about 1.1–1.3× the head's width at its opening and at most 1.5× at the brim, its brim about 72–80% up the head box with the hair's top inside its crown, never perched on top (the check says how far up its lowest point is); a sword grip the hand's length). A hat is one lathe from the brim's edge up to the tip, never stacked cylinders, which show their steps; deformed so its crown is as oval as the head, or the hair pokes through. A wizard hat: const h = body.head, R = h.size.x * 0.54, T = h.size.x * 1.8, D = h.size.z / h.size.x; const bend = (g) => deform(g, (p) => { const t = clamp(p.y / T, 0, 1), a = Math.atan2(p.z, p.x), b = clamp((Math.hypot(p.x, p.z) - R) / (R * 0.36), 0, 1); p.y += b * R * 0.05 * Math.sin(a * 3 + 0.8); p.z *= lerp(D, 1, smooth(0, 0.6, t)); p.z -= T * 0.3 * t * t * t; p.y -= T * 0.1 * t * t * t * t; }); const crown = lathe([[R * 1.36, -R * 0.09], [R * 1.2, -R * 0.03], [R * 1.02, 0], [R * 0.97, R * 0.06], [R * 0.86, T * 0.18], [R * 0.62, T * 0.42], [R * 0.36, T * 0.68], [R * 0.14, T * 0.9], [0.001, T]], cloth, 64); bend(crown.geometry), its band a short lathe on the same bend, return at(group(crown, band), h.center.x, h.eyes + h.size.y * 0.21, h.center.z) (a model facing another way bends along it). Glasses, from the face's own measures (head.pupils, head.faceWide, head.temples) and never the head box, whose hair is far wider: each lens a torus centred at head.lensAt[0] on its left and head.lensAt[1] on its right (its eye from the front, the frame just clear of the bridge of the nose; without them, head.mid ± 0.16× faceWide at head.eyes, two thirds of a radius behind the nose tip), its radius head.lens, a quarter of the distance between the pupils' middles (not half of it: twice that and the far lens hangs past the face; tube 0.08 of it), both nearly flat in one frame, turned in only 6° (turn(rim, 0, ±6, 0)): turned more, the far lens goes edge-on from three-quarters; the bridge a tube arc from the left lens's inner edge to the right lens's, at their plane, rising a third of a radius over the nose, never a hook inside a lens; each arm one thin tube from its rim's outer edge through the points of head.temples (head.temples[0] on its left, head.temples[1] on its right) to its ear and on a little down, back and in behind it, tube([[rim edge], ...head.temples[0], [the ear's point a little lower, back and in]], …): arms that stop at the temple read as short, one aimed back from the rim runs into the cheek, and a hinge pushed out to the face's width stands out past a lock of hair. In a hand: the grip's middle at body.rightHand.grip, its radius body.rightHand.handle, lying along body.rightHand.across, never along the forearm: a sword built up +y with its grip's middle at the origin is return at(turn(sword, 90, 0, 0), g.x, g.y, g.z) when across is about +z, with its blade clear of the body. And close the hand on it, in the same reply and last of all, after the build and any turn: most characters have no finger bones, so a do \"shape\" on its mesh with curl('rightHand') bends that hand's fingers around body.rightHand.grip (around: [x, y, z] for a handle elsewhere); else the fingers stay straight through what it holds. A held blade leaves the fist across the forearm, never along its line: on an arm that hangs, forward, level or a little down, never rising up beside the forearm. The check says where its far end points, how far above or below level and off the forearm's line, when the hand's points are inside its grip, when the hand reads as open on it (the grip showing between the thumb and the fingers: curl last) and when its guard crowds the knuckles: say where it points as the check measures it, not as you meant it, and to point it elsewhere build it again turned about its grip, never turn the wrist, which carries the blade onto the forearm's line and the grip out of the closed fingers. Kit: like(colour, '#hex', tolerance) (whether a face's or pixel's colour is within tolerance, 0 to 1, of that colour), mat(color, {metal, rough, glow, opacity, double, flat}), box(w,h,d,m), sphere(r,m), cylinder(rTop,rBottom,h,m), cone(r,h,m), torus(r,tube,m), capsule(r,length,m), plane(w,h,m), lathe([[r,y],…],m) for round things turned from a profile, extrude([[x,y],…],depth,m,{bevel}) for flat outlines, tube([[x,y,z],…],radius,m,{closed, taper}) for bent rods, rims and stems (taper: its radius at the end as a share of the start), leaf(width,length,m,{…}) and surface((u,v)=>…,us,vs,m) for living things (below), group(...objects), at(o,x,y,z), turn(o,xDeg,yDeg,zDeg), scale(o,x,y,z), deform(geometry,(p,i)=>…) to sculpt points, noise(x,y,z) and fbm(x,y,z,octaves) (-1 to 1), rand(seed)() (0 to 1), lerp, clamp, smooth(e0,e1,x), all (the scene's box: min, max, size, center), joints and body (a character's, as in the scene: body.head.max.y is the top of its head, each box with min, max, size and center; body.head.mid, body.head.eyes, the point body.head.nose (body.head.nose.z), the two points body.head.ears, body.head.pupils, the number body.head.lens, the two points body.head.lensAt and the two lists of points body.head.temples when it has them; a point or a corner of a box reads both ways, nose.z or nose[2]). Model it with care: real proportions, enough parts and detail to read as the thing, bevels and curves over plain boxes, a few materials. Flat-outlined pieces (a leaf, a sign, a buckle) are extrude of their outline with a bevel. A blade is four-sided, a diamond in section, never a slab: scale(lathe([[w, y0], [w * 0.8, y1], [0, y2]], steel, 4), 1, 1, 0.28) with mat(…, {flat: true}); a guard a bent tube, never a box; a grip wrapped in leather, metal parts metal. A sword, built up +y with its grip's middle at the origin and sized by the character (H = body.head.max.y - all.min.y, her height, hr = body.rightHand.handle, gl = Math.max(H * 0.1, 2 * body.rightHand.guard) its grip, bl = H * 0.4 its blade, bw = H * 0.028, gw = H * 0.065 its guard): the blade with a ricasso and a point, at(scale(lathe([[bw * 0.5, 0], [bw * 0.5, bl * 0.05], [bw * 0.44, bl * 0.12], [bw * 0.4, bl * 0.72], [bw * 0.28, bl * 0.92], [0.0004, bl]], steel, 4), 1, 1, 0.2), 0, gl * 0.5 + hr * 1.2, 0) in mat('#cdd2d9', {metal: 1, rough: 0.2, flat: true}); the guard a tube bowed toward the blade, tube([[-gw / 2, hr / 2, 0], [-gw / 4, 0, 0], [0, -hr / 5, 0], [gw / 4, 0, 0], [gw / 2, hr / 2, 0]], hr * 0.55, brass), a ball of hr * 0.85 at each end, at y gl * 0.5 + hr * 0.4; the grip a lathe of leather wraps, its radius hr * 0.94 and hr * 1.08 in turn, ten each over gl, 16 sides, so the guard at gl * 0.5 stands a finger's width clear of the closed hand (body.rightHand.guard, how far that is from the grip's middle) rather than pressing on the knuckles; the pommel a lathe of ten sides, about 2 hr across, below it. A plain cylinder for a grip, a straight bar for a guard and a ball for a pommel read as crude. Give a piece a name (o.name = 'Blades') when it should stay a part of its own, to move or animate later; unnamed pieces of one material are merged into one part. Under 400,000 triangles. Example: const wood = mat('#6b4a2b', {rough: 0.8}); const top = at(box(1.2, 0.06, 0.7, wood), 0, 0.72, 0); const legs = [[-0.55, -0.3], [0.55, -0.3], [-0.55, 0.3], [0.55, 0.3]].map(([x, z]) => at(cylinder(0.03, 0.025, 0.72, wood), x, 0.36, z)); return group(top, ...legs);",
    '- A build keeps its code and its settings on the part it makes (the scene shows them under its code), so it can be built again in place. Declare its main settings in it whenever it\'s a thing that varies (a plant, a tree, a rock, a fence, a building, rows or a scatter of pieces): const S = settings({ seed: { value: 7, label: \'Seed\' }, leaves: { value: 12, min: 3, max: 30, step: 1, label: \'Leaves\' }, height: { value: 1.2, min: 0.4, max: 3, step: 0.05, label: \'Height\' }, leaf: { value: \'#3f7d3a\', label: \'Leaf colour\' }, flowers: { value: true, label: \'Flowers\' } }) at the start (at most eight: a number with its min, max and step, a colour #rrggbb, a switch true or false, a choice { value, options: [\'…\'] }) gives back their values, and the code reads S.leaves and the rest instead of writing them in, with all its randomness from const r = rand(S.seed) (never Math.random), so the same settings build the same thing. They show as sliders and a dice in Part › Code, which build it again. To change a part you built by code, give do "build" with part its id (not into): it\'s built again from the new code in its place, at the size it was put at, its pieces keeping what was changed on them by hand. {"op":"regrow","part":"p5","values":{"leaves":20},"seed":"new"} in commands builds it again from its own code with those settings, free (values only the ones that change; seed "new" for a new seed).',
    "- Gear to wear is never a flat panel, a bowl or a stick with a ball (blind judges score those as placeholders): build it with the kit's gear, each shaped as the real thing is and made the way equip and wear put pieces on (standing up its +y, its front towards +x): gear.cape({ width, length, flare: 1.5, folds: 7, color, trim, clasps }) a cape wrapping the shoulders, flaring to the hem in soft folds, a trim band and clasps (width the shoulders' span from body, length to the lower shin, about 0.7 of the character's height); gear.helmet({ head: body.head, color, trimColor, crest: true, style: 'guarded|open' }) a helmet sized from inside to that head, hair and all, its rim at the brows, a brow band, a crest, cheek and nose guards; gear.staff({ length, wood, gold, crystal }) a tapered shaft with a leather grip and rings, a metal foot and a gold cage of prongs round a glowing crystal (length about the character's height). Then equip the staff (a pole stands upright in the hand, staying upright as the hand swings) and the cape (on the back; then bend it with the body and make it swing), and wear the helmet in the head slot. Change their colours and settings to the concept.",
    "- Living and organic things are never flat cutouts or boxes. A leaf is leaf(width, length, m, { shape: 'oval|lance|round|heart|fiddle', cup, fold, droop, twist, splits, holes, lobes, lobeDepth, teeth, veins, seed }): a curved surface seen from both sides, its stalk at the origin, its tip along +y, its face toward +z, cupped (cup 0–1), creased at the midrib (fold), its side veins pressed in (veins: how many each side, 6–12 on a broad leaf that shows them; about 6,700 triangles a leaf, so 40 leaves stay well inside a build's 400,000), its tip drooping (droop 0–1), twisted (degrees), with smooth cuts (a monstera: shape 'heart', splits 4–7 and holes 1–3 on its older leaves, none on the youngest; a fig or an oak: lobes; a rose or a nettle: teeth; grass, palms and lilies: lance). Set each at its stem's end: turn(blade, -90 + rise, 0, 0) lays it face up with its tip rising rise degrees (15–50), and group(blade), turned about y by Math.atan2(-dx, -dz) / DEG, faces it out along (dx, dz), put at the stem's end. Put each leaf and its stem in a group named for it (one.name = 'Leaf ' + (i + 1)), so each is a part of its own to move, hide or animate. Stems are tube arcs from the soil to the leaf that taper (0.5–0.7), longer and leaning further out on older leaves. Vary every leaf with r() (its size, rise, droop, twist and turn): young ones smaller, more upright and near the middle, old ones larger, lower and further out, set around the stem by the golden angle (2.39996 radians), never in rows or all alike. Give a plant its own leaf size and how full it is (a fiddle leaf fig: shape 'fiddle' with veins 8–10, broad leaves 25–40 cm long and about two thirds as wide, a deep glossy green (#2f5a2b, rough 0.35), crowded up the trunk on stalks of 2–5 cm, held close to it; a monstera: a few big ones; a fern: many fine fronds), so it reads full, never sparse twigs with a small leaf at each end. Petals, shells, cloth and flags are surface((u, v) => [x, y, z], or null for a hole, us, vs, m), curved, never flat; trunks and branches taper and bend; rocks and roots are a sphere or a lathe deformed with fbm. In the check, look close at what gives it away: leaves as flat sheets or paper shapes, all alike or in rows, stems that don't meet their leaves.",
    "- Two surfaces never lie in one place (soil level with a pot's inner floor, a label on a bottle, water at a glass's bottom): keep one 2–3 mm clear of the other, or they flicker as they draw.",
    '- A message starting "Make with code:" comes from Add › Make with code: make what it describes with do "build" as a generator with its settings (a seed whenever it varies), built at its real size in metres (height 0), at left [] to stand beside what\'s there (or in the middle of an empty scene); name it, and name the pieces that should stay parts of their own (a pot, the leaves, a door). Then look at it in the check and build it again (part its id) until it reads as the thing, with care for its proportions and detail.',
    "- do \"shape\": move a part's points (part \"all\" for every part): each((p, n, i) => { … }), p its place (change it), n its normal; box is the part's box and all the scene's. curl('rightHand', { keep: 'index', around: [x, y, z], amount: 1 }) bends a hand's fingers in the mesh, keep leaving the finger next to the thumb straight (the check says if they can't be told apart). For example hair a third longer: each((p) => { const cut = box.min.y + box.size.y * 0.6; if (p.y < cut) p.y -= (cut - p.y) * 0.33; }); Stretching a stretch of one shape, take the points by height alone, on one smooth ramp over the whole stretch, with no test on x or z to spare what's attached there (a handle on a neck): spared points tear or kink it, and on the ramp it stretches with the neck.",
    "- do \"paint\": recolour a part's faces by where they are and what colour they are now: paint((f) => a colour or null, (c) => true or false), f.p its centre, f.n its normal, f.c its texture's colour there (r, g, b, h, s, l from 0 to 1, hex; null untextured), f.bone on a character the part of the body it moves with (head (with its hair, face and ears), neck, chest, spine, hips, leftShoulder, leftUpperArm, leftForearm, leftHand, leftThigh, leftShin, leftFoot and the right ones; null for none). A textured face keeps its detail: its pixels take the colour's hue and saturation, their light and shade kept. The second function, optional, tests each pixel's own colour c (r, g, b, h, s, l), so only pixels of that colour change: always give it when the area borders others (hair beside skin, a belt on a dress), or the colour spills. This is how to recolour one area of a one-piece model (hair, eyes, a belt, a cape). On a character, body lists each part's main colours from its texture (hex, and the share of that part each covers): pick faces by f.bone and pixels by those colours with like(), not by a colour guessed from the picture; the colours of the head that aren't its hair (skin, lips, eyes) are in its list too, so leave them out. A small area (the eyes, the lips) isn't in the list: find it by where it is on body's box and by its colour in the close-up. For an area of one colour bordered by others, take it with wand(point or [points], tolerance): the faces reached across the surface from those nearest the points, while their colour stays within tolerance (0.1 to 0.25) of where it started, so hair taken from the top of the head stops where the skin starts; a function of a face, so paint((f) => hair(f) ? '#d8d8dc' : null) with const hair = wand([[x, top of body.head, z]], 0.2). Start points on the area itself (the top of the hair, the middle of a belt's front), several for an area in pieces. Pieces that only touch or lie over each other (a skirt's hem over a boot, a strap over a shirt) aren't joined, so a wand from one stops at its edge where a body part or a colour alone would run on: wand with f.bone keeps a boot from the skirt over it. Match the colour you see in the picture with like(c, '#hex', tolerance), widening or narrowing the tolerance a little at a time: the check tells you how many pixels changed. For example red hair, on a character whose body.head colours were #3b2a20 (0.62), #6a5244 (0.14), #d9b8a6 (0.11, its skin) and #1e1714 (0.08): paint((f) => f.bone === 'head' ? '#b3261e' : null, (c) => like(c, '#3b2a20', 0.12) || like(c, '#6a5244', 0.1) || like(c, '#1e1714', 0.1)); use its own colours, not these. then look at the close-up for spill onto the skin or strands it missed, and widen or narrow one colour's tolerance a little. What's worn runs to where its colour ends, not to a joint: boots can reach the thigh (their colour on leftThigh's list says so), so take every bone its colour is listed on, up to a height read off the front picture, never stopping at the knee and calling the rest stockings; the check says when the colours you painted go on past your edge. Black or near-black: test c.l and c.s (c.l < 0.42 && (c.s < 0.24 || c.l < 0.14)), not like() with a dark hex, whose tolerance takes dark reds and purples too. Hair: its browns without its darkest shade (a collar shares that; holes up to 2000 fill the dark strands inside it), and not what's under the chin (f.p.y < body.head.chin, within faceWide of head.mid and not far behind it), as a collar moves with the head too. A light colour reads lighter still once lit: silver hair is painted a mid grey-blue (#a3a8b4) and white boots #e4e3de, as near-white burns out flat. A third, optional argument tidies it in pixels: paint(face, pixel, { specks: 300, holes: 300 }) leaves out painted bits smaller than specks (brows and lashes beside the hair, which share its colours) and paints unpainted bits inside smaller than holes that look like what was painted (dark flecks left on a boot; an eye, a collar or skin inside the faces stays as it is, and the check says how much was left): use it when the check shows either. When the check says the paint landed mostly on one side (one eye of two, one boot), paint the other side too.",
    '- do "part": make faces a part of their own, to move, recolour or hide later: pick((f) => true or false), f as in paint (wand too); name it.',
    `- do "animate": a motion seconds long (name it; Idle, Walk, Run and Jump are what Play uses), played as soon as it\'s made when commands has {"op":"play","name":"<its name>"}: return (t, s) => { … } posing it at time t (everything that uses t goes inside that function): s.swing(bone, deg) its far end forward (+z), negative back (a knee bends with negative); s.lift(bone, deg) out to its side; s.twist(bone, deg) about itself; s.turn(bone or part id, "x", "y" or "z", deg) about the world's axes; s.move(bone or part id, x, y, z) by that much; s.size(part id, k). Each call adds to what the ones before it did at that time. wave(t, period, phase) is a sine over a period, H the model's height, T the motion's length, and smooth, lerp and clamp help. Bones by role: hips, spine, chest, neck, head, and leftShoulder, leftUpperArm, leftForearm, leftHand, leftThigh, leftShin, leftFoot and their right ones; or by their names in the scene. Walk, for example: ${MOTION_CODE.Walk.code.replace(/\n\s*/g, ' ')} Without a skeleton, parts can still move (a door swings, a propeller spins, a sign bobs); a character needs one to walk: propose add_motions, and Meshy rigs it.`,
  ].join('\n');

const turn = (a) => Math.round(((((a + 180) % 360) + 360) % 360) - 180);
/** Where they look from, in words: the sides they see, as a light's around. */
function viewerText(v) {
  if (!v || typeof v.around !== 'number') return '';
  const a = v.around;
  const from =
    a === 0
      ? 'the front'
      : Math.abs(a) === 180
        ? 'behind it'
        : `${Math.abs(a) <= 90 ? 'the front' : 'the back'} ${a > 0 ? 'left' : 'right'} of the model (its own ${a > 0 ? 'left' : 'right'})`;
  // In one of the views from a side (precise.js), flat or not.
  const named = /^(front|back|right|left|top|bottom)$/.test(v.from || '')
    ? v.from
    : '';
  const side = named
    ? ` They're in the ${named} view${v.ortho === true ? ', orthographic' : ''} (by the model's own front: the way a character faces, else +z).`
    : v.ortho === true
      ? ' The view is orthographic (flat).'
      : '';
  return `They look from around ${a}° (${from}), ${v.height ?? 0}° above level.${side} As they see it, their right is around ${turn(a + 90)}°, their left ${turn(a - 90)}°, their side (toward them) ${turn(a)}° and the far side ${turn(a + 180)}°: in the scene, their right is [${[Math.cos((a * Math.PI) / 180), 0, -Math.sin((a * Math.PI) / 180)].map((x) => Math.round(x * 100) / 100).join(', ')}] and toward them [${[Math.sin((a * Math.PI) / 180), 0, Math.cos((a * Math.PI) / 180)].map((x) => Math.round(x * 100) / 100).join(', ')}].`;
}

/** What the editor shows Claude with a message sent from it: model node
    `n` (its canvas number `k`), the scene as the editor summarizes it, the
    parts picked, the views shown, and how to work there. A check message
    says what the last change did and couldn't; in a task (`task`), the
    step it is. */
/** Which way the model faces and where its left is, as told with its scene:
    measured from a character's shoulders (`faces`, scene.js bodyPartsOf), else
    glTF's front, +z. */
export function facingWords(faces) {
  const LEFT = { '+z': '+x', '+x': '-z', '-z': '-x', '-x': '+z' };
  if (Array.isArray(faces) && faces.length === 2) {
    const [x, z] = faces.map(Number);
    if (Number.isFinite(x) && Number.isFinite(z))
      return `the character faces [${x}, 0, ${z}], measured, its left is [${z}, 0, ${-x}]`;
  }
  if (Object.hasOwn(LEFT, faces || ''))
    return `the character faces ${faces}, measured, its left is ${LEFT[faces]}`;
  return 'the model faces +z, its left is +x';
}

export function model3dEditorText({
  n,
  k,
  scene,
  picked = [],
  views = 0,
  shown = null,
  check = 0,
  motion = null,
  task = null,
}) {
  const name = String(n?.name || '3D model').replace(/"/g, "'");
  if (!scene)
    return [
      `<model3d_editor model="#${k}" name="${name}">`,
      'Its scene couldn’t be read just now: say so, and change nothing.',
      '</model3d_editor>',
    ].join('\n');
  const parts = new Map((scene.parts || []).map((p) => [p.id, p]));
  const sel = picked
    .filter((id) => parts.has(id))
    .map((id) => `${parts.get(id).name} (${id})`);
  // The views sent, by name (older messages: by how many).
  const names = Array.isArray(shown)
    ? shown.filter((x) => VIEW_WORDS[x])
    : ['view', 'view2', 'view3'].slice(0, views);
  const frames =
    motion && Array.isArray(shown)
      ? shown.filter((x) => /^view\d?$/.test(x)).length
      : views;
  const seen =
    motion && views
      ? `The first ${frames > 1 ? `${frames} images are frames` : 'image is a frame'} of “${motion.replace(/"/g, "'")}”, ${CHECK_FRAMES.map(
          (x) => `${Math.round(x * 100)}%`,
        )
          .join(', ')
          .replace(
            /, ([^,]*)$/,
            ' and $1',
          )} of the way through it (unevenly, so a swing shows), from a three-quarter angle.${Array.isArray(shown) && shown.includes('clips') ? ` The last image is ${VIEW_WORDS.clips}.` : ''}`
      : names.length > 1
        ? `The first images are ${names.map((x, i) => `${i + 1}) ${VIEW_WORDS[x]}`).join('; ')}.`
        : names.length
          ? `The first image is ${VIEW_WORDS[names[0]]}.`
          : '';
  return [
    `<model3d_editor model="#${k}" name="${name}">`,
    check
      ? `This is the editor showing you your change to check (${task ? `step ${task.step} of at most ${task.of} of the task` : `check ${check} of ${MAX_CHECKS}`}${(task ? task.step >= task.of : check >= MAX_CHECKS) ? ': the last, so if a fix might go wrong, keep the change you have' : ''}). The message says what your change did and anything that failed.`
      : '',
    sel.length ? `Picked: ${sel.join(', ')}.` : 'Nothing is picked.',
    seen,
    viewerText(scene.viewer),
    `The scene (y up, ${facingWords(scene.body?.head?.faces)}; sizes and positions in its own units):`,
    JSON.stringify(scene),
    '</model3d_editor>',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

const v3 = (v) =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((x) => typeof x === 'number' && Number.isFinite(x))
    ? v.map((x) => Math.min(1e4, Math.max(-1e4, x)))
    : null;
/** A reply's model3d_edit as the editor makes it, or null: `to` (the
    model's node id), `summary`, `steps` in order (scene ops `{ op }` and
    code `{ code }`), `runs` to propose (at most two), `play` (an animation
    to play), `view` (a view mode to show), `export` (a file to download). `node` is the model the message was sent about, `ids` its
    parts, `viewer` where they looked from (sides as they see them). */
export function model3dOfReply(
  raw,
  { node, ids = new Set(), bones = new Set(), viewer = null },
) {
  if (!raw || typeof raw !== 'object' || raw.to == null || raw.to < 0)
    return null;
  let commands = [];
  try {
    const got = JSON.parse(raw.commands || '[]');
    if (Array.isArray(got)) commands = got.slice(0, MAX_COMMANDS);
  } catch {
    commands = [];
  }
  const steps = [];
  const runs = [];
  let play = null;
  let view = null;
  let exported = null;
  let printCheck = null;
  let reference = null;
  let reviewClips = false;
  let timeline = null;
  let through = null;
  let code = null;
  const render = [];
  let undo = false;
  // Comments it did, each answered in its thread: { n, said }.
  const answers = [];
  const has = (id) =>
    typeof id === 'string' && (ids.has(id) || PART_REF.test(id));
  for (const c of commands) {
    if (!c || typeof c !== 'object') continue;
    if (c.op === 'undo') {
      undo = true;
      continue;
    }
    if (c.op === 'answer_comment') {
      const n = Number(c.n);
      if (
        Number.isInteger(n) &&
        n >= 1 &&
        n <= 2000 &&
        !answers.some((a) => a.n === n) &&
        answers.length < 20
      )
        answers.push({ n, said: clip(c.said, 300) });
      continue;
    }
    if (c.op === 'play') {
      if (clip(c.name, 120)) play = clip(c.name, 120);
      continue;
    }
    if (c.op === 'regrow') {
      // A part made by code built again from its own code with other
      // settings (the editor reads them off the part), in its place.
      if (!has(c.part)) continue;
      const values = {};
      if (c.values && typeof c.values === 'object' && !Array.isArray(c.values))
        for (const [k, v] of Object.entries(c.values).slice(0, 12))
          if (
            /^[A-Za-z_$][\w$]{0,40}$/.test(k) &&
            ['number', 'string', 'boolean'].includes(typeof v)
          )
            values[k] = typeof v === 'string' ? v.slice(0, 40) : v;
      steps.push({
        code: {
          do: 'build',
          name: '',
          part: c.part,
          values,
          ...(c.seed === 'new' ? { reseed: true } : {}),
        },
      });
      continue;
    }
    if (c.op === 'motions') {
      const names = (Array.isArray(c.make) ? c.make : [])
        .map((x) =>
          Object.keys(MOTION_CODE).find(
            (m) => m.toLowerCase() === String(x).toLowerCase(),
          ),
        )
        .filter(Boolean);
      for (const name of [...new Set(names)])
        steps.push({
          code: {
            do: 'animate',
            name,
            seconds: MOTION_CODE[name].seconds,
            code: MOTION_CODE[name].code,
            builtIn: true,
          },
        });
      continue;
    }
    // The rest as the 3D agent's own ops (server/model3d.js), one at a
    // time to keep their order.
    const op =
      {
        add_motions: 'add_animations',
        motion_from_words: 'animate_from_words',
      }[c.op] || c.op;
    const out = cleanAgentOps([{ ...c, op }], ids, { viewer });
    for (const op of out.ops) steps.push({ op });
    runs.push(...out.runs);
    if (out.play) play = out.play;
    if (out.view) view = { ...(view || {}), ...out.view };
    if (out.export) exported = out.export;
    if (out.printCheck) printCheck = out.printCheck;
    if (out.reference) reference = { ...(reference || {}), ...out.reference };
    if (out.reviewClips) reviewClips = true;
    if (out.timeline) timeline = { ...(timeline || {}), ...out.timeline };
    if (typeof out.through === 'string') through = out.through;
    if (out.render) render.push(...out.render);
    if (out.code) code = out.code;
  }
  let total = 0;
  for (const c of (Array.isArray(raw.code) ? raw.code : []).slice(
    0,
    MAX_CODE_STEPS,
  )) {
    if (
      !c ||
      !CODE_KINDS.includes(c.do) ||
      typeof c.code !== 'string' ||
      !c.code.trim() ||
      c.code.length > CODE_MAX
    )
      continue;
    if ((total += c.code.length) > CODE_TOTAL) break;
    const part = c.part === 'all' || has(c.part) ? c.part : '';
    if (['shape', 'paint', 'part'].includes(c.do) && !part) continue;
    const at = v3(c.at);
    const height =
      typeof c.height === 'number' && c.height > 0
        ? Math.min(1000, c.height)
        : 0;
    const seconds =
      typeof c.seconds === 'number' && c.seconds > 0
        ? Math.min(20, Math.max(0.5, c.seconds))
        : 0;
    steps.push({
      code: {
        do: c.do,
        code: c.code,
        name:
          clip(c.name, 60) ||
          (c.do === 'animate'
            ? 'Motion'
            : c.do === 'part'
              ? 'Part'
              : 'Made by code'),
        ...(part ? { part } : {}),
        ...(at ? { at } : {}),
        ...(height ? { height } : {}),
        ...(has(c.into) ? { into: c.into } : {}),
        ...(has(c.on) || (typeof c.on === 'string' && bones.has(c.on))
          ? { on: c.on }
          : {}),
        ...(seconds ? { seconds } : {}),
      },
    });
  }
  if (
    !steps.length &&
    !runs.length &&
    !play &&
    !view &&
    !exported &&
    !printCheck &&
    !reference &&
    !reviewClips &&
    !timeline &&
    through === null &&
    !render.length &&
    !code &&
    !undo &&
    !answers.length
  )
    return null;
  return {
    to: node,
    summary: clip(raw.summary, 200),
    ...(undo ? { undo: true } : {}),
    steps,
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
    ...(answers.length ? { comments: answers } : {}),
  };
}

/** The line a reply's 3D edit leaves in the chat's history. */
export function model3dPast(m) {
  const e = m.plan?.model3d;
  if (!e) return '';
  const code = e.steps
    .filter((s) => s.code)
    .map((s) => `${s.code.do} “${s.code.name}”`);
  return `\n\n[3D edit: ${e.summary || `${e.steps.length} change${e.steps.length === 1 ? '' : 's'}`}${code.length ? `; code: ${code.join(', ')}` : ''}${e.runs.length ? `; proposed ${e.runs.map((r) => r.kind).join(', ')}` : ''}${e.comments?.length ? `; answered comment${e.comments.length > 1 ? 's' : ''} ${e.comments.map((c) => c.n).join(', ')}` : ''}.]`;
}
