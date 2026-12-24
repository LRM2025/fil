import { EASES, EASE_CURVES, easeFn } from './motion.js';
import { normalCurve } from './curves.js';
import { camerasOf, findCamera, FRAMES, moveAt } from './shots.js';

/* The scene timeline (the Timeline's Scene, as Spline's timeline): keys on
   every part's position, rotation, scale, colour, opacity, glow and
   whether it shows; on each light's strength, colour and direction; on
   the look's exposure, background, sky strength and turn; and on the
   camera, cut to one of the scene's cameras (whose own move plays from
   the cut) or moved between views. Each key eases to the next. Kept in the
   file's extras (root.userData.fil.timeline) as plain data, it plays
   wherever the scene plays: the editor (scrubbed, looped), Preview, its
   page and its code (filScene.js), from the start as the scene opens
   unless told to wait. Pure: no three.js (the server checks the agent's
   keys with it); a part's values go on its object's own position,
   rotation, scale and materials, a light's, the look's and the camera's
   to whoever plays it (createTimeline's hooks).

   fil.timeline = { name, length (seconds), loop, autoplay, frame (the
   shape its camera frames, shots.js FRAMES), tracks: { 'kind:target:prop':
   { kind, target, prop, keys: [{ t, v, e, cut }] } } }: kind part (target
   a part's id), light (a light's id), look (target 'scene'), camera
   (target 'view', prop 'shot'), motion (target 'scene', prop 'clip': the
   character's motions as blocks, each key { clip, len, speed } playing
   from its time for `len` seconds, looping the clip, its last pose held
   after) or text (a text part's id, prop 'play': its animation as blocks,
   textKinds.js, each key { mode in|out, len } playing it in or out from
   its time; before the first, as that one starts) or video (a part's id
   showing a video, prop 'video': each key { mode play|pause|stop } doing
   that to its video then, videoKinds.js) or particles (a part giving them
   off, prop 'particles': each key { mode play|stop|pause|clear } doing that
   to them then, particleKinds.js); keys in time order, `e` the ease to the next (motion.js EASES
   or a curve), `cut` (the camera's) jumps there.

   A scene has several: fil.timeline is its first (id 'main', what older
   copies of the runtime play), fil.timelines the others ({ id: 't1'…,
   name, … as above }, waiting to play unless they autoplay). An
   interaction's Play a timeline action (states.js) plays, reverses,
   pauses or stops one, once, over and over or back and forth, a number of
   times or forever, after a delay (createTimeline's play, timelineAction).
   Each may keep markers (markers: [{ t, name }]): named times on its
   ruler, snapped to while editing, and a place to seek to by name. */

export const PROPS = {
  part: {
    position: 'Position',
    rotation: 'Rotation',
    scale: 'Scale',
    color: 'Colour',
    opacity: 'Opacity',
    glow: 'Glow',
    visible: 'Visible',
  },
  light: {
    strength: 'Strength',
    color: 'Colour',
    around: 'Around',
    height: 'Height',
  },
  look: {
    exposure: 'Exposure',
    background: 'Background',
    skyStrength: 'Sky strength',
    skyRotation: 'Sky turn',
  },
  camera: { shot: 'Camera' },
  motion: { clip: 'Motion' },
  text: { play: 'Text animation' },
  video: { video: 'Video' },
  particles: { particles: 'Particles' },
};
// What each holds: three numbers, a colour, a number, yes or no, a camera.
const TYPE = {
  position: 'v3',
  rotation: 'v3',
  scale: 'v3',
  color: 'color',
  glow: 'color',
  background: 'color',
  opacity: 'n',
  strength: 'n',
  around: 'n',
  height: 'n',
  exposure: 'n',
  skyStrength: 'n',
  skyRotation: 'n',
  visible: 'bool',
  shot: 'shot',
  clip: 'motion',
  play: 'text',
  video: 'video',
  particles: 'particles',
};
const RANGE = {
  opacity: [0, 1],
  strength: [0, 20],
  around: [-3600, 3600],
  height: [-90, 90],
  exposure: [0.1, 4],
  skyStrength: [0, 5],
  skyRotation: [-3600, 3600],
};
export const LENGTH = { min: 0.2, max: 120, start: 4 };
/** The first timeline's id (fil.timeline), and how many a scene keeps. */
export const MAIN = 'main';
export const TIMELINES_MOST = 12;
/** How long one motion block fades into the next. */
export const MOTION_FADE = 0.25;
/** How many markers a timeline keeps. */
export const MARKERS_MOST = 50;
const KEYS_MOST = 600;
const TRACKS_MOST = 300;
const TARGET = {
  part: /^p\d{1,6}$/,
  light: /^l\d{1,3}$/,
  look: /^scene$/,
  camera: /^view$/,
  motion: /^scene$/,
  text: /^p\d{1,6}$/,
  video: /^p\d{1,6}$/,
  particles: /^p\d{1,6}$/,
};
const TIMELINE_ID = /^t\d{1,3}$/;
const REPEAT = ['once', 'loop', 'yoyo'];
const CAMERA = /^c\d{1,3}$/;
const RAD = Math.PI / 180;

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const vec3 = (v, most = 1e4) =>
  Array.isArray(v) && v.length === 3 && v.every(finite)
    ? v.map((x) => r4(clamp(x, -most, most)))
    : null;
const hex = (v) => {
  const s = String(v ?? '')
    .trim()
    .toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s))
    return '#' + [...s.slice(1)].map((c) => c + c).join('');
  return null;
};
export const trackId = (kind, target, prop) => `${kind}:${target}:${prop}`;
/** The type of value prop `prop` keeps ('v3', 'color', 'n', 'bool', 'shot'). */
export const typeOf = (prop) => TYPE[prop] || null;
/** Whether `kind` can key `prop`. */
export const keyable = (kind, prop) =>
  !!PROPS[kind] && Object.hasOwn(PROPS[kind], prop);

/** A value for `prop` as kept, or null when it isn't one. */
export function normalValue(prop, v) {
  switch (TYPE[prop]) {
    case 'v3':
      return vec3(v, prop === 'rotation' ? 36000 : 1e4);
    case 'color':
      return hex(v);
    case 'n':
      return finite(v) ? r4(clamp(v, ...RANGE[prop])) : null;
    case 'bool':
      return typeof v === 'boolean' ? v : null;
    case 'shot': {
      if (typeof v === 'string') return CAMERA.test(v) ? { camera: v } : null;
      if (v && typeof v === 'object' && typeof v.camera === 'string')
        return CAMERA.test(v.camera) ? { camera: v.camera } : null;
      const p = vec3(v?.position);
      const t = vec3(v?.target);
      if (!p || !t) return null;
      return {
        position: p,
        target: t,
        lens: finite(v.lens) ? r4(clamp(v.lens, 10, 300)) : 38,
      };
    }
    case 'motion': {
      // A block: the motion, how long it plays (looping it), how fast.
      const o = typeof v === 'string' ? { clip: v } : v;
      const clip =
        typeof o?.clip === 'string' ? o.clip.trim().slice(0, 120) : '';
      if (!clip) return null;
      return {
        clip,
        len: finite(o.len) ? r4(clamp(o.len, 0.1, LENGTH.max)) : 2,
        speed: finite(o.speed) ? r4(clamp(o.speed, 0.1, 4)) : 1,
      };
    }
    case 'text': {
      // A block: the text's animation in or out (as long as it takes).
      const o = typeof v === 'string' ? { mode: v } : v || {};
      return {
        mode: o.mode === 'out' ? 'out' : 'in',
        len: finite(o.len) ? r4(clamp(o.len, 0.1, LENGTH.max)) : 1,
      };
    }
    case 'video': {
      // Its video played, paused or stopped then.
      const mode = typeof v === 'string' ? v : v?.mode;
      return { mode: ['play', 'pause', 'stop'].includes(mode) ? mode : 'play' };
    }
    case 'particles': {
      // Its particles started, stopped, paused or cleared then.
      const mode = typeof v === 'string' ? v : v?.mode;
      return {
        mode: ['play', 'stop', 'pause', 'clear'].includes(mode) ? mode : 'play',
      };
    }
    default:
      return null;
  }
}
const words = (v, n) =>
  typeof v === 'string' && v.trim()
    ? v.trim().replace(/\s+/g, ' ').slice(0, n)
    : undefined;
const easeOf = (e) => (Object.hasOwn(EASES, e) ? e : normalCurve(e) || 'inout');
function normalKey(prop, k) {
  if (!k || typeof k !== 'object' || !finite(k.t)) return null;
  const v = normalValue(prop, k.v);
  if (v === null) return null;
  return {
    t: r4(clamp(k.t, 0, LENGTH.max)),
    v,
    e: easeOf(k.e),
    ...(prop === 'shot' && k.cut ? { cut: true } : {}),
  };
}
/** Keys `keys` as kept: good ones, in time order, one a time (the last). */
function normalKeys(prop, keys) {
  const by = new Map();
  for (const k of Array.isArray(keys) ? keys : []) {
    const n = normalKey(prop, k);
    if (n) by.set(n.t, n);
  }
  return [...by.values()].sort((a, b) => a.t - b.t);
}

/** Markers `list` as kept on a timeline `length` long: named, in time
    order, one a time, none past its end. */
function normalMarkers(list, length) {
  const by = new Map();
  for (const m of Array.isArray(list) ? list : []) {
    if (!m || !finite(m.t) || m.t < 0 || m.t > length + 1e-6) continue;
    const t = r4(m.t);
    by.set(t, { t, name: words(m.name, 40) || 'Marker' });
  }
  return [...by.values()].sort((a, b) => a.t - b.t).slice(0, MARKERS_MOST);
}
/** A timeline as kept, from what's given (null when it isn't one). */
export function normalTimeline(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tracks = {};
  let keys = 0;
  for (const tr of Object.values(
    raw.tracks && typeof raw.tracks === 'object' ? raw.tracks : {},
  )) {
    if (Object.keys(tracks).length >= TRACKS_MOST) break;
    const { kind, prop } = tr || {};
    const target =
      kind === 'look' || kind === 'motion'
        ? 'scene'
        : kind === 'camera'
          ? 'view'
          : tr?.target;
    if (!keyable(kind, prop) || !TARGET[kind].test(String(target))) continue;
    const list = normalKeys(prop, tr.keys).slice(
      0,
      Math.max(0, KEYS_MOST - keys),
    );
    if (!list.length) continue;
    keys += list.length;
    tracks[trackId(kind, target, prop)] = { kind, target, prop, keys: list };
  }
  // (A motion block ends where it stops playing.)
  const last = Math.max(
    0,
    ...Object.values(tracks).flatMap((t) =>
      t.keys.map(
        (k) => k.t + (t.prop === 'clip' || t.prop === 'play' ? k.v.len : 0),
      ),
    ),
  );
  const length = r4(
    clamp(
      finite(raw.length)
        ? Math.max(raw.length, last)
        : Math.max(LENGTH.start, last),
      LENGTH.min,
      LENGTH.max,
    ),
  );
  const markers = normalMarkers(raw.markers, length);
  return {
    ...(TIMELINE_ID.test(String(raw.id)) ? { id: raw.id } : {}),
    ...(words(raw.name, 40) ? { name: words(raw.name, 40) } : {}),
    length,
    loop: raw.loop !== false,
    autoplay: raw.autoplay !== false,
    frame:
      typeof raw.frame === 'string' && Object.hasOwn(FRAMES, raw.frame)
        ? raw.frame
        : '16:9',
    tracks,
    ...(markers.length ? { markers } : {}),
  };
}
/** The time of timeline `tl`'s marker `ref` (its name, any case), or null. */
export function markerTime(tl, ref) {
  const want = String(ref ?? '')
    .trim()
    .toLowerCase();
  return tl?.markers?.find((m) => m.name.toLowerCase() === want)?.t ?? null;
}
/** Model `root`'s timeline `id` (normalTimeline's shape; the first, its
    main one, unless an id is given), or null. */
export function timelineOf(root, id = MAIN) {
  const fil = root?.userData?.fil;
  if (!fil) return null;
  if (!id || id === MAIN)
    return fil.timeline ? normalTimeline(fil.timeline) : null;
  const raw = (Array.isArray(fil.timelines) ? fil.timelines : []).find(
    (t) => t?.id === id,
  );
  return raw ? normalTimeline(raw) : null;
}
/** Every timeline of model `root`, its first (main, maybe empty) first,
    each with its id and a name. */
export function timelinesOf(root) {
  const fil = root?.userData?.fil || {};
  const main = { ...normalTimeline(fil.timeline || {}), id: MAIN };
  main.name ||= 'Timeline 1';
  const rest = (Array.isArray(fil.timelines) ? fil.timelines : [])
    .map((raw) => normalTimeline(raw))
    .filter((t) => t?.id)
    .slice(0, TIMELINES_MOST - 1)
    .map((t, i) => ({ ...t, name: t.name || `Timeline ${i + 2}` }));
  return [main, ...rest];
}
/** The id of model `root`'s timeline `ref` (its id or its name, any
    case), or null. */
export function findTimeline(root, ref) {
  if (ref === undefined || ref === null || ref === '') return null;
  const list = timelinesOf(root);
  const want = String(ref).trim().toLowerCase();
  return (
    (
      list.find((t) => t.id === ref) ||
      list.find((t) => t.name.toLowerCase() === want)
    )?.id || null
  );
}
/** The id a new timeline of model `root`'s takes. */
export function nextTimelineId(root, start = 1) {
  const taken = new Set(timelinesOf(root).map((t) => t.id));
  let n = start;
  while (taken.has('t' + n)) n++;
  return 't' + n;
}
/** Whether timeline `tl` keys anything. */
export const hasKeys = (tl) => !!tl && Object.keys(tl.tracks).length > 0;

/** Timeline `tl` with a key set (one at the same time is replaced): at
    time `t` on `kind` `target`'s `prop`, value `v`, eased `e` to the next. */
export function withKey(tl, { kind, target, prop, t, v, e, cut }) {
  const base = normalTimeline(tl || {});
  const tgt =
    kind === 'look' || kind === 'motion'
      ? 'scene'
      : kind === 'camera'
        ? 'view'
        : target;
  if (!keyable(kind, prop)) throw new Error(`A ${kind} can’t key ${prop}.`);
  if (!TARGET[kind].test(String(tgt)))
    throw new Error(`There’s no ${kind} ${target}.`);
  const key = normalKey(prop, { t, v, e, cut });
  if (!key)
    throw new Error(
      `That isn’t a value for ${PROPS[kind][prop].toLowerCase()}.`,
    );
  const id = trackId(kind, tgt, prop);
  const was = base.tracks[id]?.keys || [];
  // A key at the same time keeps its ease unless one is given.
  const same = was.find((k) => Math.abs(k.t - key.t) < 1e-3);
  if (same && e === undefined) key.e = same.e;
  if (same?.cut && cut === undefined) key.cut = true;
  const keys = [...was.filter((k) => Math.abs(k.t - key.t) >= 1e-3), key].sort(
    (a, b) => a.t - b.t,
  );
  // (A motion block makes it at least as long as it plays.)
  return {
    ...base,
    length: Math.min(
      LENGTH.max,
      Math.max(
        base.length,
        key.t + (prop === 'clip' || prop === 'play' ? key.v.len : 0),
      ),
    ),
    tracks: { ...base.tracks, [id]: { kind, target: tgt, prop, keys } },
  };
}
/** Timeline `tl` with the key at `t` on track `id` changed by `fn` (null
    takes it away; a track left with none goes). */
export function mapKey(tl, id, t, fn) {
  const base = normalTimeline(tl || {});
  const tr = base.tracks[id];
  const at = tr ? tr.keys.findIndex((k) => Math.abs(k.t - t) < 1e-3) : -1;
  if (at < 0) throw new Error('There’s no key there.');
  const keys = normalKeys(
    tr.prop,
    tr.keys.map((k, i) => (i === at ? fn(k) : k)).filter(Boolean),
  );
  const tracks = { ...base.tracks };
  if (keys.length) tracks[id] = { ...tr, keys };
  else delete tracks[id];
  return { ...base, tracks };
}
/** Timeline `tl` with keys `picks` ([{ id: a track's, t }]) moved `by`
    seconds and stretched `scale` times about time `pivot`, all together
    (one landing on a key not moved replaces it; a motion block plays as
    much longer as it's stretched). It grows to hold them. */
export function shiftKeys(tl, picks, { by = 0, scale = 1, pivot = 0 } = {}) {
  const base = normalTimeline(tl || {});
  const k = finite(scale) && scale > 0 ? scale : 1;
  const d = finite(by) ? by : 0;
  const want = new Map();
  for (const p of Array.isArray(picks) ? picks : [])
    if (base.tracks[p?.id] && finite(p.t))
      want.set(p.id, [...(want.get(p.id) || []), p.t]);
  const tracks = { ...base.tracks };
  let end = 0;
  for (const [id, times] of want) {
    const tr = tracks[id];
    const picked = (x) => times.some((t) => Math.abs(t - x.t) < 1e-3);
    const moved = tr.keys.filter(picked).map((x) => ({
      ...x,
      t: r4(clamp(pivot + (x.t - pivot) * k + d, 0, LENGTH.max)),
      ...(tr.prop === 'clip' && k !== 1
        ? {
            v: {
              ...x.v,
              len: Math.round(clamp(x.v.len * k, 0.1, LENGTH.max) * 100) / 100,
            },
          }
        : {}),
    }));
    const kept = tr.keys.filter(
      (x) => !picked(x) && !moved.some((m) => Math.abs(m.t - x.t) < 1e-3),
    );
    tracks[id] = { ...tr, keys: [...kept, ...moved].sort((a, b) => a.t - b.t) };
    for (const m of moved)
      end = Math.max(
        end,
        m.t + (tr.prop === 'clip' || tr.prop === 'play' ? m.v.len : 0),
      );
  }
  return normalTimeline({
    ...base,
    length: Math.min(LENGTH.max, Math.max(base.length, end)),
    tracks,
  });
}
/** Timeline `tl` without the tracks `drop(track)` says go (a part
    deleted, a light taken away). */
export const withoutTracks = (tl, drop) => ({
  ...tl,
  tracks: Object.fromEntries(
    Object.entries(tl.tracks).filter(([, tr]) => !drop(tr)),
  ),
});

/* Values between keys. */
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const toHex = (c) =>
  '#' +
  c
    .map((x) =>
      Math.round(clamp(x, 0, 1) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);
/** Where key `k` (a camera's) has the camera at time `t`: a camera of the
    scene's (`cams`) doing its move from the key's time, or the view kept. */
function shotOf(k, t, ctx) {
  if (!k.v.camera) return k.v;
  const c = findCamera(ctx.cameras || [], k.v.camera);
  if (!c) return null;
  const s =
    c.move?.kind && c.move.kind !== 'still'
      ? moveAt(c, Math.max(0, t - k.t), ctx.size || 1)
      : c;
  return { position: s.position, target: s.target, lens: s.lens };
}
/** Track `tr`'s value at time `t`: its keys eased between (a colour mixed,
    a yes-or-no held to the next key, the camera cut or moved). `ctx` (the
    camera's): { cameras, size }. */
export function valueAt(tr, t, ctx = {}) {
  const k = tr.keys;
  if (!k.length) return null;
  const type = TYPE[tr.prop];
  let i = 0;
  while (i < k.length - 1 && k[i + 1].t <= t) i++;
  const a = k[i];
  const b = t < a.t ? null : k[i + 1];
  if (type === 'motion') {
    // Nothing before the first block; a block plays, then holds its last
    // pose; the next fades in over the one before.
    if (t < a.t) return [];
    const at = (x) => r4(Math.min(t - x.t, x.v.len) * x.v.speed);
    const now = { clip: a.v.clip, at: at(a), weight: 1 };
    const prev = k[i - 1];
    const f = (t - a.t) / MOTION_FADE;
    if (prev && f < 1 && prev.v.clip !== a.v.clip)
      return [
        { clip: prev.v.clip, at: at(prev), weight: r4(1 - f) },
        { ...now, weight: r4(f) },
      ];
    return [now];
  }
  if (type === 'text') {
    // Before the first block, as it starts; then as far into the block
    // it's in (past its end: as it ends).
    if (t < a.t) return { at: 0, mode: a.v.mode };
    return { at: r4(t - a.t), mode: a.v.mode };
  }
  if (type === 'video' || type === 'particles') {
    // What's been asked of it by then (videoKinds.js videoClock; particleSim.js at).
    return { cues: k.filter((x) => x.t <= t).map((x) => [x.t, x.v.mode]), t };
  }
  if (type === 'shot') {
    // Before the first key, at its start; held through a cut or a Hold.
    if (t < a.t) return shotOf(a, a.t, ctx);
    if (!b || b.cut || a.e === 'step') return shotOf(a, t, ctx);
    const from = shotOf(a, t, ctx);
    const to = shotOf(b, b.t, ctx);
    if (!from || !to) return from || to;
    const f = (easeFn(a.e) || EASE_CURVES.inout)(
      (t - a.t) / Math.max(1e-6, b.t - a.t),
    );
    return {
      position: mix(from.position, to.position, f),
      target: mix(from.target, to.target, f),
      lens: from.lens + (to.lens - from.lens) * f,
    };
  }
  if (!b || t <= a.t || type === 'bool')
    return Array.isArray(a.v) ? a.v.slice() : a.v;
  const f = (easeFn(a.e) || EASE_CURVES.inout)(
    (t - a.t) / Math.max(1e-6, b.t - a.t),
  );
  if (type === 'v3') return mix(a.v, b.v, f);
  if (type === 'color') return toHex(mix(rgb(a.v), rgb(b.v), clamp(f, 0, 1)));
  const n = a.v + (b.v - a.v) * f;
  return tr.prop === 'opacity' ? clamp(n, 0, 1) : n;
}
/** Angles `v` (degrees) turned by whole turns to be nearest `near`: a
    rotation read back from a part (always within ±180°) keyed after a key
    of 350° goes on to 370°, not back to 10°. */
export function nearTurn(v, near) {
  if (!near) return v;
  return v.map((x, i) => x + Math.round((near[i] - x) / 360) * 360);
}

/** Where in a clip `d` seconds long a block is `at` seconds in, looping
    it (a block held at its end shows the clip's end, not its start). */
export function motionTime(at, d) {
  if (!(d > 0) || !(at > 0)) return 0;
  const x = at % d;
  return x < 1e-6 ? d : x;
}
/** Mixer `mixer` (three's AnimationMixer on the model) posed as motion
    blocks `list` say (createTimeline's hooks.motion): each of `clips`
    named, paused at its time and weighted; those it drove before and
    not now stopped. `driven` (a Map) is kept between calls; null for
    `list` stops them all. */
export function poseMotions(mixer, clips, list, driven) {
  const on = new Set();
  for (const m of list || []) {
    const c = clips.find((x) => x.name === m.clip);
    if (!c) continue;
    const a = mixer.clipAction(c);
    if (!driven.has(c.name)) {
      a.reset();
      a.play();
    }
    a.enabled = true;
    a.paused = true;
    a.setEffectiveWeight(m.weight);
    a.time = motionTime(m.at, c.duration);
    driven.set(c.name, a);
    on.add(c.name);
  }
  for (const [name, a] of driven)
    if (!on.has(name)) {
      a.stop();
      driven.delete(name);
    }
  mixer.update(0);
}

/** Look `look` (look.js's shape) with the timeline's look and lights at a
    time (`over`, createTimeline's): a background keyed shows as a colour
    when the look has none. */
export function lookAt(look, over) {
  if (!over) return look;
  // None becomes a colour; a gradient, sky or shader takes it as its first.
  const bg = over.background
    ? {
        ...look.background,
        kind: look.background.kind === 'none' ? 'color' : look.background.kind,
        color: over.background,
      }
    : look.background;
  return {
    ...look,
    ...(over.exposure !== undefined ? { exposure: over.exposure } : {}),
    ...(over.skyStrength !== undefined
      ? { skyStrength: over.skyStrength }
      : {}),
    ...(over.skyRotation !== undefined
      ? { skyRotation: ((((over.skyRotation + 180) % 360) + 360) % 360) - 180 }
      : {}),
    background: bg,
    lights: look.lights.map((l) =>
      over.lights?.[l.id]
        ? {
            ...l,
            ...over.lights[l.id],
            ...(over.lights[l.id].around !== undefined
              ? {
                  around:
                    ((((over.lights[l.id].around + 180) % 360) + 360) % 360) -
                    180,
                }
              : {}),
          }
        : l,
    ),
  };
}

/* Parts as they are, and put back. */
const byFid = (root, id) => {
  let hit = null;
  root.traverse((o) => (hit ||= o.userData?.fid === id ? o : null));
  return hit;
};
const materialsIn = (o) => {
  const out = [];
  o.traverse((m) => {
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material])
      if (mat && !out.includes(mat)) out.push(mat);
  });
  return out;
};
function snapshot(o) {
  return {
    p: o.position.clone(),
    q: o.quaternion.clone(),
    s: o.scale.clone(),
    visible: o.visible,
    mats: materialsIn(o).map((m) => ({
      m,
      color: m.color?.clone(),
      opacity: m.opacity,
      transparent: m.transparent,
      emissive: m.emissive?.clone(),
      glow: m.emissiveIntensity,
    })),
  };
}
function restore(o, v) {
  o.position.copy(v.p);
  o.quaternion.copy(v.q);
  o.scale.copy(v.s);
  o.visible = v.visible;
  for (const x of v.mats) {
    if (x.color) x.m.color.copy(x.color);
    x.m.opacity = x.opacity;
    x.m.transparent = x.transparent;
    if (x.emissive) x.m.emissive.copy(x.emissive);
    if (x.glow !== undefined) x.m.emissiveIntensity = x.glow;
  }
}
const PUT = {
  position: (o, v) => o.position.set(v[0], v[1], v[2]),
  rotation: (o, v) => o.rotation.set(v[0] * RAD, v[1] * RAD, v[2] * RAD),
  scale: (o, v) => o.scale.set(v[0], v[1], v[2]),
  visible: (o, v) => (o.visible = !!v),
  color: (o, v, base) => base.mats.forEach((x) => x.m.color?.set(v)),
  opacity: (o, v, base) =>
    base.mats.forEach((x) => {
      x.m.opacity = v;
      x.m.transparent = v < 1 || x.transparent;
    }),
  glow: (o, v, base) =>
    base.mats.forEach((x) => {
      if (!x.m.emissive) return;
      x.m.emissive.set(v);
      x.m.emissiveIntensity = Math.max(1, x.glow || 0);
    }),
};

/** What part `o` has for `prop` now (a key made from it): its position,
    rotation (degrees), scale, colour, opacity, glow or whether it shows. */
export function partValue(o, prop) {
  const m = materialsIn(o)[0];
  switch (prop) {
    case 'position':
      return o.position.toArray().map(r4);
    case 'rotation':
      return [o.rotation.x, o.rotation.y, o.rotation.z].map((x) => r4(x / RAD));
    case 'scale':
      return o.scale.toArray().map(r4);
    case 'visible':
      return o.visible;
    case 'color':
      return m?.color ? '#' + m.color.getHexString() : '#ffffff';
    case 'opacity':
      return r4(m?.opacity ?? 1);
    case 'glow':
      return m?.emissive && (m.emissiveIntensity ?? 1) > 0
        ? '#' + m.emissive.getHexString()
        : '#000000';
    default:
      return null;
  }
}

/** A player for model `root`'s timeline (none: one that does nothing).
    `hooks`: { view(shot) (the camera at a time: { position, target,
    lens }), look(over) (the look's and the lights' values at a time:
    { exposure, background, skyStrength, skyRotation, lights: { id: {
    strength, color, around, height } } }, null when it stops), end() (a
    timeline that doesn't loop got to its end), cameras() (the scene's,
    shots.js; its file's by default), size() (the model's size, for
    cameras' moves), motion(list) (its motion blocks at a time: [{ clip,
    at, weight }], poseMotions; null when it stops), text(list) (its texts'
    animations at a time: [{ part, at, mode }], textAnim.js set; null when
    it stops), video(list) (its videos at a time: [{ part, cues, t, held,
    rate }], videoPlay.js set; held while it's paused or played back;
    null once it stops), particles(list) (its particles at a time: [{ part,
    cues, t }], particlePlay.js set;
    null when it stops) }; `id` the timeline
    (its first by default). at(t) shows it at a time; play()/pause()/
    seek(t) and tick(seconds) each frame play it; play({ reverse, repeat:
    once|loop|yoyo, count (times, or forever), delay, keep }) as an
    interaction asks (`keep`: on from where it is, even at its end);
    rewind() back to its start, held; stop() puts every part back. */
export function createTimeline(root, hooks = {}, id = MAIN) {
  const tl = timelineOf(root, id);
  const tracks = tl ? Object.values(tl.tracks) : [];
  const parts = new Map();
  for (const tr of tracks) {
    if (tr.kind !== 'part' || parts.has(tr.target)) continue;
    const o = byFid(root, tr.target);
    if (o) parts.set(tr.target, { o, base: snapshot(o) });
  }
  const lit = tracks.filter((tr) => tr.kind === 'light' || tr.kind === 'look');
  const cam = tracks.find((tr) => tr.kind === 'camera') || null;
  const motions = tracks.filter((tr) => tr.kind === 'motion');
  const texts = tracks.filter((tr) => tr.kind === 'text');
  const videos = tracks.filter((tr) => tr.kind === 'video');
  const sprays = tracks.filter((tr) => tr.kind === 'particles');
  const length = tl?.length || LENGTH.start;
  let time = 0;
  let playing = false;
  let loop = tl?.loop !== false;
  let speed = 1;
  let stopped = false;
  // How it's playing: forward or back, how it repeats, the passes left
  // (a pass is once through, either way), and the delay still to wait.
  let dir = 1;
  let repeat = 'once';
  let left = 1;
  let wait = 0;
  // Playing as its own loop setting says (that setting changed, it follows).
  let own = true;

  function at(t) {
    if (stopped) return;
    time = clamp(t, 0, length);
    for (const tr of tracks) {
      if (tr.kind !== 'part') continue;
      const p = parts.get(tr.target);
      if (p) PUT[tr.prop](p.o, valueAt(tr, time), p.base);
    }
    if (lit.length && hooks.look) {
      const over = { lights: {} };
      for (const tr of lit) {
        const v = valueAt(tr, time);
        if (tr.kind === 'look') over[tr.prop] = v;
        else (over.lights[tr.target] ||= {})[tr.prop] = v;
      }
      hooks.look(over);
    }
    if (cam && hooks.view) {
      const s = valueAt(cam, time, {
        cameras: hooks.cameras ? hooks.cameras() : camerasOf(root),
        size: hooks.size ? hooks.size() : 1,
      });
      if (s) hooks.view(s);
    }
    if (motions.length && hooks.motion)
      hooks.motion(motions.flatMap((tr) => valueAt(tr, time)));
    if (texts.length && hooks.text)
      hooks.text(
        texts.map((tr) => ({ part: tr.target, ...valueAt(tr, time) })),
      );
    if (videos.length && hooks.video)
      hooks.video(
        videos.map((tr) => ({
          part: tr.target,
          ...valueAt(tr, time),
          held: !playing || dir < 0,
          rate: speed,
        })),
      );
    if (sprays.length && hooks.particles)
      hooks.particles(
        sprays.map((tr) => ({ part: tr.target, ...valueAt(tr, time) })),
      );
  }
  return {
    id: tl?.id || (id === MAIN ? MAIN : id),
    timeline: tl,
    length,
    /** Whether it keys anything (else there's nothing to play). */
    keyed: tracks.length > 0,
    /** Whether it moves the camera (the view follows it). */
    moves: !!cam,
    /** Whether it plays backward now. */
    get reversed() {
      return dir < 0;
    },
    get time() {
      return time;
    },
    get playing() {
      return playing;
    },
    get loop() {
      return loop;
    },
    setLoop(on) {
      loop = !!on;
      if (own) {
        repeat = loop ? 'loop' : 'once';
        left = loop ? Infinity : 1;
      }
    },
    setSpeed(k) {
      speed = finite(k) && k > 0 ? k : 1;
    },
    at,
    /** To time `t`, or to the marker named `t`. */
    seek(t) {
      at(typeof t === 'string' ? (markerTime(tl, t) ?? time) : t);
    },
    /** Plays on from where it is (from the start once it's at its end),
        looping or once as it's set; or as `how` says (an interaction's
        Play a timeline: forward or back, once, over and over or back and
        forth, `count` times or forever, after `delay` seconds). */
    play(how) {
      own = !how;
      if (!how) {
        dir = 1;
        repeat = loop ? 'loop' : 'once';
        left = loop ? Infinity : 1;
        wait = 0;
        if (!loop && time >= length - 1e-4) time = 0;
      } else {
        dir = how.reverse ? -1 : 1;
        repeat = REPEAT.includes(how.repeat) ? how.repeat : 'once';
        const n =
          finite(how.count) && how.count >= 1
            ? Math.round(how.count)
            : Infinity;
        left = repeat === 'once' ? 1 : repeat === 'yoyo' ? n * 2 : n;
        wait = finite(how.delay) ? Math.max(0, how.delay) : 0;
        // From the end it plays toward: the start again, or (back) the end.
        if (!how.keep && dir > 0 && time >= length - 1e-4) time = 0;
        if (!how.keep && dir < 0 && time <= 1e-4) time = length;
      }
      playing = true;
    },
    pause() {
      playing = false;
      wait = 0;
      if (videos.length) at(time);
    },
    /** Back to its start, and held there. */
    rewind() {
      playing = false;
      wait = 0;
      dir = 1;
      at(0);
    },
    tick(dt) {
      if (!playing || stopped || !tracks.length) return;
      if (wait > 0) {
        wait -= dt;
        if (wait > 0) return;
        dt = -wait;
        wait = 0;
      }
      let t = time + dir * dt * speed;
      let ended = false;
      // Past an end (more than one, a long step): again, back, or done.
      for (
        let n = 0;
        !ended && (dir > 0 ? t >= length : t <= 0) && n < 1000;
        n++
      ) {
        left -= 1;
        if (left <= 0) {
          t = dir > 0 ? length : 0;
          ended = true;
        } else if (repeat === 'yoyo') {
          dir = -dir;
          t = dir < 0 ? 2 * length - t : -t;
        } else t = dir > 0 ? t - length : t + length;
      }
      t = clamp(t, 0, length);
      at(t);
      if (ended) {
        playing = false;
        if (videos.length) at(t);
        hooks.end?.();
      }
    },
    /** Every part back as it was, and the look's own (hooks.look(null)). */
    stop() {
      if (stopped) return;
      stopped = true;
      playing = false;
      for (const { o, base } of parts.values()) restore(o, base);
      if (lit.length) hooks.look?.(null);
      if (motions.length) hooks.motion?.(null);
      if (texts.length) hooks.text?.(null);
      if (videos.length) hooks.video?.(null);
      if (sprays.length) hooks.particles?.(null);
    },
  };
}

/** A player for each of model `root`'s timelines that keys anything
    (createTimeline's, the same `hooks` for all; end(id) hears which):
    a Map of id → player. */
export function createTimelines(root, hooks = {}) {
  const out = new Map();
  for (const t of timelinesOf(root))
    if (hasKeys(t))
      out.set(
        t.id,
        createTimeline(root, { ...hooks, end: () => hooks.end?.(t.id) }, t.id),
      );
  return out;
}
/** Interaction action `a` (states.js: Play a timeline) done on players
    `players` (createTimelines'): the timeline it names played, reversed,
    paused or rewound to its start. The player, or null. */
export function timelineAction(players, a, root) {
  const id = findTimeline(root, a.timeline);
  const p = id ? players.get(id) : null;
  if (!p) return null;
  if (a.mode === 'pause') p.pause();
  else if (a.mode === 'stop') p.rewind();
  else
    p.play({
      reverse: a.mode === 'reverse',
      repeat: a.repeat,
      count: a.count,
      delay: a.delay,
      keep: a.keep,
    });
  return p;
}

/** Timeline `tl` in words for the agent: its length and settings, and
    each track's key times (a part by `nameOf(id)`). */
export function timelineWords(tl, nameOf = (id) => id) {
  if (!tl) return null;
  const tracks = Object.values(tl.tracks).map((tr) => {
    const on =
      tr.kind === 'part' ||
      tr.kind === 'text' ||
      tr.kind === 'video' ||
      tr.kind === 'particles'
        ? nameOf(tr.target)
        : tr.kind === 'light'
          ? `light ${tr.target}`
          : tr.kind === 'look'
            ? 'look'
            : tr.kind === 'motion'
              ? 'character'
              : 'camera';
    const keys = tr.keys
      .map(
        (k) =>
          `${k.t}${tr.prop === 'shot' ? (k.v.camera ? ` ${k.cut ? 'cut to' : 'to'} ${k.v.camera}` : ' view') : tr.prop === 'clip' ? ` ${k.v.clip} for ${k.v.len} s${k.v.speed !== 1 ? ` at ${k.v.speed}×` : ''}` : tr.prop === 'play' || tr.prop === 'video' || tr.prop === 'particles' ? ` ${k.v.mode}` : ''}`,
      )
      .join(', ');
    return `${on} ${tr.prop === 'clip' ? 'motions' : tr.prop === 'play' ? 'text animation' : tr.prop}: ${keys}`;
  });
  return {
    ...(tl.id ? { id: tl.id } : {}),
    ...(tl.name ? { name: tl.name } : {}),
    seconds: tl.length,
    loop: tl.loop,
    autoplay: tl.autoplay,
    frame: tl.frame,
    tracks: tracks.slice(0, 80),
    ...(tl.markers?.length
      ? { markers: tl.markers.map((m) => `${m.name} at ${m.t}`) }
      : {}),
  };
}
