import { TEXT_STYLES, TEXT_DUR, frameOf } from './edit.js';
import { REC_DUR, recItem } from './record.js';
import { TRANSITIONS } from './keys.js';
import {
  SCENE_STYLES,
  SCENE_KIT,
  FAMILY_BY_ID,
} from '../../data/sceneStyles.js';

/* What the video editor's Insert tab (InsertTab.jsx) puts in an edit, and
   agents too (ops.js `{ op: 'add', insert }`): words in a look, graphics
   (transparent pictures: buttons drawn for Fil), B-roll (your own pictures
   and videos, played over the story rather than in it), shapes drawn on
   the frame (shapes.js), transitions between scenes, and
   scenes: Fil's own HTML motion design (src/data/sceneStyles.js), five
   seconds each, which play over the story as B-roll does (on a lane above
   it, the story left as it is) and whose words and colours are changed in
   the inspector.
   Their files ship with Fil, in public/video-kit/<version>/, and a clip
   names one as `kit:<version>/<path>` where it would name a library file:
   media.js fetches it from there, the server leaves it be. Files made
   again go under a new version, so a kept copy is never stale. */

export const KIT_RE =
  /^kit:\d{1,3}\/[a-z0-9-]+\/[a-z0-9-]+\.(jpg|png|mp4|mp3|html)$/;
/** Whether `id` names a file of the kit. */
export const isKit = (id) => typeof id === 'string' && KIT_RE.test(id);
/** Where kit file `id` is, or null. */
export const kitUrl = (id) => (isKit(id) ? '/video-kit/' + id.slice(4) : null);
const V = 'kit:1/';

export const GROUPS = [
  ['record', 'Record'],
  ['scenes', 'Scenes'],
  ['text', 'Text'],
  ['graphics', 'Graphics'],
  ['broll', 'B-roll'],
  ['shapes', 'Shapes'],
  ['transitions', 'Transitions'],
];

// A graphic: a transparent picture over the frame, `scale` of the frame
// it'd fill, `y` down from the middle, popping in.
const gfx = (id, label, w, h, scale, more = {}) => ({
  id,
  group: 'graphics',
  label,
  kind: 'image',
  file: `${V}gfx/${id}.png`,
  w,
  h,
  set: {
    fit: 'contain',
    scale,
    y: 330,
    anIn: 'pop',
    anInDur: 0.45,
    anOut: 'fade',
    anOutDur: 0.3,
    ...more,
  },
});
// A shape: its fields (shapes.js).
const shape = (id, label, set, more = {}) => ({
  id,
  group: 'shapes',
  label,
  kind: 'shape',
  set,
  ...more,
});

const RED = '#ff453a',
  YELLOW = '#ffd60a';

// An HTML scene, drawn from its page: over the story, as B-roll, fading
// in and out.
const scene = (s) => ({
  id: s.id,
  group: 'scenes',
  family: FAMILY_BY_ID[s.family]?.name || null,
  label: s.name,
  about: s.about,
  kind: 'video',
  html: true,
  file: `${SCENE_KIT}${s.id}.html`,
  thumb: `${SCENE_KIT}${s.id}.jpg`,
  w: 1920,
  h: 1080,
  len: 5,
  dur: 5,
  set: { anIn: 'fade', anInDur: 0.3, anOut: 'fade', anOutDur: 0.3 },
});

export const INSERTS = [
  // Recorded here (record.js): the canvas's four ways (RECORD_WAYS), a
  // placeholder at the playhead and its recorder at once. A talking head
  // and a screen with a camera are picked in the recorder; they stay here
  // (`hidden` from the Insert tab) for agents' adds.
  {
    id: 'camera',
    group: 'record',
    way: 'camera',
    label: 'Camera recording',
    kind: 'video',
    rec: 'cam',
    shape: 'round',
    dur: REC_DUR,
  },
  {
    id: 'screen',
    group: 'record',
    way: 'screen',
    label: 'Screen recording',
    kind: 'video',
    rec: 'screen',
    dur: REC_DUR,
  },
  {
    id: 'voice',
    group: 'record',
    way: 'mic',
    label: 'Voice recording',
    kind: 'audio',
    rec: 'mic',
    dur: REC_DUR,
  },
  {
    id: 'talking-head',
    group: 'record',
    label: 'Talking head',
    kind: 'video',
    rec: 'cam',
    shape: 'full',
    dur: REC_DUR,
    hidden: true,
  },
  {
    id: 'screen-camera',
    group: 'record',
    label: 'Screen and camera',
    kind: 'video',
    rec: 'screen',
    withCam: true,
    dur: REC_DUR,
    hidden: true,
  },
  ...SCENE_STYLES.map(scene),
  ...Object.entries(TEXT_STYLES).map(([key, s]) => ({
    id: key,
    group: 'text',
    label: s.label,
    kind: 'text',
    style: key,
    text: s.sample,
    dur: TEXT_DUR,
  })),

  gfx('subscribe', 'Subscribe', 980, 400, 0.34),
  gfx('subscribed', 'Subscribed', 1046, 400, 0.36),
  gfx('like', 'Like', 646, 400, 0.24),
  gfx('bell', 'Bell', 496, 528, 0.2, { x: 0 }),
  gfx('comment', 'Comment', 1190, 400, 0.36),
  gfx('link', 'Link below', 1220, 400, 0.38),
  gfx('new', 'New', 800, 492, 0.24, { y: -300, x: -620, rot: 0 }),
  gfx('cursor', 'Cursor', 300, 400, 0.1, { y: 0, anIn: 'fade' }),

  shape('box', 'Box', {
    shape: 'rect',
    w: 640,
    h: 360,
    stroke: RED,
    sw: 10,
    rad: 18,
    anIn: 'draw',
    anInDur: 0.6,
  }),
  shape('solid', 'Solid box', {
    shape: 'rect',
    w: 560,
    h: 120,
    fill: '#1c1c1e',
    rad: 14,
  }),
  shape('blur-box', 'Blur', {
    shape: 'blur',
    w: 560,
    h: 140,
    rad: 18,
    amt: 0.6,
  }),
  shape('pixelate', 'Pixelate', {
    shape: 'pixel',
    w: 560,
    h: 140,
    rad: 8,
    amt: 0.35,
  }),
  shape('spotlight', 'Spotlight', {
    shape: 'spot',
    w: 640,
    h: 360,
    rad: 24,
    amt: 0.62,
    anIn: 'fade',
    anInDur: 0.4,
    anOut: 'fade',
    anOutDur: 0.4,
  }),
  shape('highlight', 'Highlighter', {
    shape: 'mark',
    w: 520,
    h: 72,
    fill: YELLOW + '66',
    rad: 10,
    anIn: 'draw',
    anInDur: 0.4,
  }),
  shape('circle', 'Circle', {
    shape: 'ellipse',
    w: 420,
    h: 300,
    stroke: RED,
    sw: 10,
    anIn: 'draw',
    anInDur: 0.6,
  }),
  shape('arrow', 'Arrow', {
    shape: 'arrow',
    w: 420,
    h: 60,
    stroke: RED,
    sw: 14,
    anIn: 'draw',
    anInDur: 0.4,
  }),
  shape('line', 'Line', {
    shape: 'line',
    w: 480,
    h: 60,
    stroke: '#ffffff',
    sw: 8,
  }),
  shape('ring', 'Hand-drawn circle', {
    shape: 'ring',
    w: 460,
    h: 300,
    stroke: RED,
    sw: 12,
    anIn: 'draw',
    anInDur: 0.7,
  }),
  shape('scrawl', 'Hand-drawn arrow', {
    shape: 'scrawl',
    w: 420,
    h: 260,
    stroke: YELLOW,
    sw: 12,
    anIn: 'draw',
    anInDur: 0.6,
  }),
  shape('underline', 'Underline', {
    shape: 'under',
    w: 520,
    h: 70,
    stroke: YELLOW,
    sw: 14,
    anIn: 'draw',
    anInDur: 0.45,
  }),
  shape('tick', 'Tick', {
    shape: 'tick',
    w: 220,
    h: 200,
    stroke: '#30d158',
    sw: 18,
    anIn: 'draw',
    anInDur: 0.45,
  }),
  shape(
    'pen',
    'Draw',
    { shape: 'pen', stroke: RED, sw: 10, anIn: 'draw', anInDur: 0.6 },
    { pen: true },
  ),
  // Behind everything (a lane under the rest), as big as the frame: a
  // background that holds under a title or a logo.
  shape(
    'glow-bg',
    'Glow',
    { shape: 'glow', fill: '#2f55e6', anIn: 'fade', anInDur: 0.6 },
    {
      back: true,
      fit: (F) => ({ w: Math.round(F.w * 1.15), h: Math.round(F.h * 1.4) }),
    },
  ),
  shape(
    'gradient',
    'Gradient',
    { shape: 'grad', fill: '#16245e', fill2: '#03050d' },
    { back: true, fit: (F) => ({ w: F.w, h: F.h }) },
  ),

  ...TRANSITIONS.map(([type, label]) => ({
    id: type,
    group: 'transitions',
    label,
    trans: type,
  })),
];
export const INSERT_BY_ID = Object.fromEntries(
  INSERTS.map((it) => [it.id, it]),
);
// (Each name is one insert's: a shape's aren't its transitions'.)
export const INSERT_IDS = INSERTS.map((it) => it.id);
const KIT_BY_FILE = new Map(
  INSERTS.filter((it) => it.file).map((it) => [it.file, it]),
);
/** The insert that kit file `id` is, or null. */
export const kitInsert = (id) => KIT_BY_FILE.get(id) || null;

/** What insert `it` adds (edit.js addItemAt's item), or null for a
    transition (that goes on a cut, not a lane). `text` replaces a text
    insert's words. */
export function itemOf(it, { text, frame } = {}) {
  if (!it || it.trans) return null;
  // Shown as it fits the edit's frame (`frame`, edit.js frameOf).
  if (it.rec)
    return recItem(it.rec, frame || frameOf('16:9'), it.shape, {
      withCam: it.withCam,
    });
  if (it.kind === 'text')
    return { kind: 'text', text: text ?? it.text, style: it.style };
  if (it.kind === 'shape')
    return {
      kind: 'shape',
      name: it.pen ? 'Drawing' : it.label,
      set: { ...it.set, ...(it.fit ? it.fit(frame || frameOf('16:9')) : {}) },
      ...(it.back ? { back: true } : {}),
    };
  const item = {
    kind: it.kind,
    asset: it.file,
    name: it.label,
    w: it.w,
    h: it.h,
  };
  if (it.html) item.html = {};
  if (it.len) item.len = it.len;
  if (it.dur) item.dur = it.dur;
  if (it.set) item.set = { ...it.set };
  if (it.group === 'graphics' || it.group === 'broll' || it.group === 'scenes')
    item.ov = true;
  return item;
}
/** A kit file's row, as the library's (media.js asks for a video's poster
    and a picture's small version while they load). */
export function kitAsset(id) {
  const it = kitInsert(id);
  if (!it) return null;
  const thumb = kitUrl(it.thumb || it.file);
  return {
    id,
    name: it.label,
    kind: it.kind,
    url: kitUrl(id),
    thumb,
    kit: true,
  };
}

/* This person's own files as inserts (the Insert tab's Upload, and its
   "Yours" tiles): a graphic shown whole over the video, popping in; B-roll
   filling the frame over the story, fading in and out, a picture slowly
   closing in, a video's own sound off so the voice under it carries on
   (the inspector turns it back on). */
export const OWN_SET = {
  graphics: {
    fit: 'contain',
    scale: 0.3,
    anIn: 'pop',
    anInDur: 0.45,
    anOut: 'fade',
    anOutDur: 0.3,
  },
  broll: {
    fit: 'cover',
    anIn: 'fade',
    anInDur: 0.3,
    anOut: 'fade',
    anOutDur: 0.3,
  },
};
/** Files a group's Upload takes (an input's `accept`). */
export const OWN_ACCEPT = {
  graphics: 'image/png,image/svg+xml,image/webp,image/gif',
  broll: 'video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp',
};
/** Whether file type `type` is one group `g`'s Upload takes. */
export const ownTakes = (g, type) =>
  !!type && OWN_ACCEPT[g]?.split(',').includes(type);
/** Canvas file `f` (`{ kind, asset, node, name, len }`, as a clip takes
    it) as an insert of group `g` ('graphics' or 'broll'), for edit.js
    addItemAt; null for one that can't be. */
export function ownItem(f, g) {
  if (
    !OWN_SET[g] ||
    !f?.asset ||
    !(f.kind === 'image' || (f.kind === 'video' && g === 'broll'))
  )
    return null;
  const item = {
    kind: f.kind,
    asset: f.asset,
    name: f.name,
    ov: true,
    set: { ...OWN_SET[g] },
  };
  if (f.node) item.node = f.node;
  if (f.len > 0) item.len = f.len;
  if (g === 'broll' && f.kind === 'image')
    Object.assign(item, {
      dur: 4,
      set: { ...item.set, motion: 'in', amount: 0.06 },
    });
  if (g === 'broll' && f.kind === 'video') item.set.mute = true;
  return item;
}

const lenOf = (a) => (a?.duration_ms > 0 ? a.duration_ms / 1000 : undefined);
/** The canvas's pictures that can be see-through (a logo) as graphics'
    tiles, from `library` (the editor's: { kind, asset, node, name }). */
export const ownGraphics = (library) =>
  library
    .filter(
      (it) => it.kind === 'image' && ownTakes('graphics', it.asset.mime_type),
    )
    .map((it) => ({
      id: 'own:' + it.asset.id + (it.node || ''),
      group: 'graphics',
      kind: 'image',
      label: it.name,
      src: it.asset.thumb || it.asset.url,
      own: ownItem(
        { kind: 'image', asset: it.asset.id, node: it.node, name: it.name },
        'graphics',
      ),
    }));
/** This person's B-roll already in `edit` (a canvas file's video or
    picture over the story, filling the frame) as B-roll's tiles, once a
    file, from `library`. */
export function ownBroll(edit, library) {
  const seen = new Set();
  const out = [];
  for (const c of edit?.clips || []) {
    if (
      !c.ov ||
      !(c.kind === 'video' || c.kind === 'image') ||
      c.fit === 'contain' ||
      isKit(c.asset) ||
      seen.has(c.asset)
    )
      continue;
    seen.add(c.asset);
    const it = library.find((x) => x.asset.id === c.asset);
    if (!it) continue;
    const a = it.asset;
    const len = c.len || lenOf(a);
    out.push({
      id: 'own-broll:' + a.id,
      group: 'broll',
      kind: c.kind,
      label: it.name,
      src: a.thumb || (c.kind === 'image' ? a.url : null),
      url: a.url,
      len,
      own: ownItem(
        { kind: c.kind, asset: a.id, node: it.node, name: it.name, len },
        'broll',
      ),
    });
  }
  return out;
}
