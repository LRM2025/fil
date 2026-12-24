/* Moving and placing precisely in the 3D editor (viewport.js, ModelEditor.jsx):
   the steps a drag with Shift held goes in, what its readout says, the views
   from each side (as Blender's 1, 3 and 7 keys), and which parts a box
   dragged over the view holds. Plain data and arithmetic, no three.js: the
   server reads the sides too, for the agent's view command. */

/* Steps, Shift held while dragging the gizmo: turns of 15°, sizes in 10%
   steps, and moves in a round step about a 150th of the scene (a centimetre
   beside a person). */
export const TURN_STEP = 15;
export const SIZE_STEP = 0.1;

/** The round step (1, 2 or 5 of a power of ten) at or under `x`. */
export function roundStep(x) {
  if (!(x > 0) || !Number.isFinite(x)) return 0.01;
  const p = 10 ** Math.floor(Math.log10(x));
  return [5, 2, 1].map((k) => k * p).find((s) => s <= x * (1 + 1e-9)) || p;
}
/** A move's step in the scene's units, for a scene `size` units across at
    its largest, `perMetre` of its units to a metre: a round number of
    metres, about a 150th of it. */
export function moveStep(size, perMetre = 1) {
  const k = perMetre > 0 ? perMetre : 1;
  return roundStep(Math.max(size, 1e-6) / k / 150) * k;
}
/** `v` (a change since the drag began) to the nearest `step`. */
export const stepped = (v, step) =>
  step > 0 ? Math.round(v / step) * step : v;

const MINUS = '−';
const trim = (x, digits) => String(Number(x.toFixed(digits)));
/** A length in metres, as the readout says it: 4 mm, 12 cm, 1.25 m. */
export function lengthText(m) {
  const a = Math.abs(m);
  const sign = m < 0 && a >= 5e-5 ? MINUS : '';
  if (a < 0.01) return `${sign}${trim(a * 1000, 1)} mm`;
  if (a < 1) return `${sign}${trim(a * 100, 1)} cm`;
  return `${sign}${trim(a, 2)} m`;
}
/** A turn, in degrees: 45°, −7.5°. */
export const turnText = (deg) =>
  `${deg < 0 && Math.abs(deg) >= 0.05 ? MINUS : ''}${trim(Math.abs(deg), 1)}°`;
/** A size against what it was: 120%. */
export const sizeText = (k) => `${trim(k * 100, 0)}%`;

/** What the readout says while the gizmo is dragged: `kind` move, turn or
    size; `axis` the gizmo's handle (X, XY, XYZ, E…); `values` [x, y, z] (a
    move in metres, a size as a share) or a turn in degrees. */
export function readout(kind, axis = '', values) {
  const axes = ['X', 'Y', 'Z'].filter((a) => axis.includes(a));
  if (kind === 'turn')
    return axes.length === 1 && !/E/.test(axis)
      ? `${axes[0].toLowerCase()} ${turnText(values)}`
      : turnText(values);
  const shown = axes.length ? axes : ['X', 'Y', 'Z'];
  if (kind === 'size' && shown.length === 3) {
    const [x, y, z] = values;
    if (Math.abs(x - y) < 1e-6 && Math.abs(y - z) < 1e-6) return sizeText(x);
  }
  return shown
    .map(
      (a) =>
        `${a.toLowerCase()} ${kind === 'size' ? sizeText(values['XYZ'.indexOf(a)]) : lengthText(values['XYZ'.indexOf(a)])}`,
    )
    .join('  ');
}

/* Where the readout goes. By the pointer, as Figma's, but the pointer is on
   a handle, so the readout goes out from the gizmo's middle through the
   pointer, past both, and never sits over the handles it reads. */
/** How far the gizmo's handles reach from its middle on screen, in pixels:
    three's TransformControls draws `size / 4` of a unit per unit of the
    view's height at any distance (`fov` in degrees, a camera's). Its
    arrows and size handles end 0.6 out, its outer ring 0.75. */
export function gizmoReach(viewHeight, size, fov, mode = 'rotate') {
  const t = Math.tan((Math.PI * fov) / 360);
  return (
    (mode === 'rotate' ? 0.75 : 0.6) *
    (size / 4) *
    (Math.min(1.9 * t, 7) / (2 * t)) *
    viewHeight
  );
}
/** The readout's top left in a view `w` × `h`: the pointer at `pointer`,
    the gizmo's middle at `middle`, its handles `reach` out, the readout
    `[width, height]`. It grows away from the gizmo, so all of it is
    farther out than its nearest corner. Where the view's edge would push
    it back over the handles, it goes round the gizmo to a side that's
    clear. */
export function readoutSpot(pointer, middle, reach, [width, height], w, h) {
  let dx = pointer[0] - middle[0],
    dy = pointer[1] - middle[1];
  const far = Math.hypot(dx, dy);
  if (far < 1) [dx, dy] = [Math.SQRT1_2, Math.SQRT1_2];
  else [dx, dy] = [dx / far, dy / far];
  const spot = (ux, uy, out) => {
    const x = middle[0] + ux * out - (ux < 0 ? width : 0);
    const y = middle[1] + uy * out - (uy < 0 ? height : 0);
    return [
      Math.max(6, Math.min(x, w - width - 6)),
      Math.max(6, Math.min(y, h - height - 6)),
    ];
  };
  const clear = ([x, y]) =>
    Math.hypot(
      Math.max(x - middle[0], 0, middle[0] - x - width),
      Math.max(y - middle[1], 0, middle[1] - y - height),
    ) > reach;
  const first = spot(dx, dy, Math.max(far + 16, reach + 10));
  if (clear(first)) return first;
  for (const turn of [1, -1, 2, -2]) {
    const a = (turn * Math.PI) / 3;
    const at = spot(
      dx * Math.cos(a) - dy * Math.sin(a),
      dx * Math.sin(a) + dy * Math.cos(a),
      reach + 10,
    );
    if (clear(at)) return at;
  }
  return first;
}

/* The views from each side, as Blender's, of the model's own front: the
   way a character in the scene faces (scene.js facingOf), else the scene's
   front, +z. Front looks at that front, right from the right as you face
   it (a character's own left), top straight down with the front at the
   bottom. `phi` and `theta` are where the camera stands about what it looks
   at with the front at +z, as three's Spherical has them (phi from straight
   up, theta from +z toward +x); `turn` (radians, sideTurn) turns them to
   the model's front. */
const POLE = 1e-4;
export const SIDES = {
  front: {
    label: 'Front',
    key: '1',
    phi: Math.PI / 2,
    theta: 0,
    dir: [0, 0, 1],
  },
  back: {
    label: 'Back',
    key: '⌥1',
    phi: Math.PI / 2,
    theta: Math.PI,
    dir: [0, 0, -1],
  },
  right: {
    label: 'Right',
    key: '3',
    phi: Math.PI / 2,
    theta: Math.PI / 2,
    dir: [1, 0, 0],
  },
  left: {
    label: 'Left',
    key: '⌥3',
    phi: Math.PI / 2,
    theta: -Math.PI / 2,
    dir: [-1, 0, 0],
  },
  top: { label: 'Top', key: '7', phi: POLE, theta: 0, dir: [0, 1, 0] },
  bottom: {
    label: 'Bottom',
    key: '⌥7',
    phi: Math.PI - POLE,
    theta: 0,
    dir: [0, -1, 0],
  },
};
// The keys, by where they are (any keyboard's layout, the number pad too),
// and the side with ⌥ (or ⌘, Ctrl where the browser lets them through).
const SIDE_KEYS = {
  Digit1: 'front',
  Numpad1: 'front',
  Digit3: 'right',
  Numpad3: 'right',
  Digit7: 'top',
  Numpad7: 'top',
};
const OPPOSITE = { front: 'back', right: 'left', top: 'bottom' };
/** The side a key press asks for, or null: `e` a keydown's { code, altKey,
    metaKey, ctrlKey, shiftKey }. */
export function sideOfKey(e) {
  const s = SIDE_KEYS[e?.code];
  if (!s || e.shiftKey) return null;
  return e.altKey || e.metaKey || e.ctrlKey ? OPPOSITE[s] : s;
}
/** Whether a key press toggles orthographic (5). */
export const orthoKey = (e) =>
  (e?.code === 'Digit5' || e?.code === 'Numpad5') &&
  !e.shiftKey &&
  !e.altKey &&
  !e.metaKey &&
  !e.ctrlKey;
/** What the view's name says: "Front · Orthographic", "Orthographic", or '' in a view of your own. */
export function viewName(side, ortho) {
  return [SIDES[side]?.label, ortho ? 'Orthographic' : '']
    .filter(Boolean)
    .join(' · ');
}
/** Whether a camera looking from direction `d` (from what it looks at to
    it, any length) is still on side `side`, within `deg` degrees, the
    model's front turned `turn` from +z. */
export function onSide(side, d, deg = 0.5, turn = 0) {
  const dir = sideDir(side, turn);
  if (!dir) return false;
  const l = Math.hypot(...d) || 1;
  const c = (d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2]) / l;
  return c >= Math.cos((deg * Math.PI) / 180);
}
/** How far round the model's front is from +z (radians, as theta): `facing`
    [x, z] the way it faces on the floor, or null for +z. */
export const sideTurn = (facing) =>
  Array.isArray(facing) && Math.hypot(facing[0], facing[1]) > 1e-6
    ? Math.atan2(facing[0], facing[1])
    : 0;
/** Where side `side`'s camera stands from what it looks at, the model's
    front turned `turn` from +z: [x, y, z], or null. */
export function sideDir(side, turn = 0) {
  const s = SIDES[side];
  if (!s) return null;
  const [x, y, z] = s.dir;
  const c = Math.cos(turn);
  const n = Math.sin(turn);
  return [x * c + z * n, y, -x * n + z * c].map((v) =>
    Math.abs(v) < 1e-12 ? 0 : v,
  );
}
/** The shorter way from angle `a` to `b` (radians): b, or b ± 2π. */
export function nearAngle(a, b) {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d;
}
/** Eased 0 to 1, in and out. */
export const glide = (t) =>
  t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/* A box dragged over the view. Rects are { x0, y0, x1, y1 } in the view's
   pixels, either way round. */
const norm = (r) => ({
  x0: Math.min(r.x0, r.x1),
  y0: Math.min(r.y0, r.y1),
  x1: Math.max(r.x0, r.x1),
  y1: Math.max(r.y0, r.y1),
});
/** How much of rect `part` lies in rect `box`, 0 to 1. A part a few pixels
    across counts by its middle. */
export function shareIn(part, box) {
  const a = norm(part);
  const b = norm(box);
  const w = a.x1 - a.x0;
  const h = a.y1 - a.y0;
  if (w * h < 9) {
    const x = (a.x0 + a.x1) / 2;
    const y = (a.y0 + a.y1) / 2;
    return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 ? 1 : 0;
  }
  const iw = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const ih = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  return (iw * ih) / (w * h);
}
// Mostly inside: three fifths of it or more, by its box on screen.
export const MOSTLY = 0.6;
/** The ids a box picks: `rects` [{ id, rect }] of what can be picked, those
    mostly inside `box`; `how` set (a new pick), add (⇧) or take (⌘/Ctrl)
    from `had`, the ids picked when the box began. */
export function boxPick(rects, box, how = 'set', had = []) {
  const inside = rects
    .filter((r) => shareIn(r.rect, box) >= MOSTLY)
    .map((r) => r.id);
  if (how === 'add')
    return [...had, ...inside.filter((id) => !had.includes(id))];
  if (how === 'take') return had.filter((id) => !inside.includes(id));
  return inside;
}
