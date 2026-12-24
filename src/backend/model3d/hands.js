/* A hand measured on its own points, for what it holds or points with
   (pure, no three.js: the worker uses it too). Most game characters have no
   finger bones, so nothing can pose their fingers: a sword's grip went
   through a flat open hand and "pointing" was a flat hand held out, round
   after round. Their fingers are still there in the mesh, so they can be
   bent there.

   handFrame gives a hand's axes from its points: `way` the fingers run,
   `across` the knuckles' line (the thumb's side of it along +), `palm` out of
   the palm, its `knuckle` line's middle, and `grip`, where a handle held across
   the palm has its middle. curlFingers bends the points past the knuckles
   around that handle, on an arc, `keep` leaving one finger straight. */

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const r3 = (v) => Math.round(v * 1000) / 1000;
const at = (o, a, k) => [o[0] + a[0] * k, o[1] + a[1] * k, o[2] + a[2] * k];
// (A hand on a dense mesh has too many points to spread as arguments.)
const most = (list) => list.reduce((a, v) => (v > a ? v : a), -Infinity);
const least = (list) => list.reduce((a, v) => (v < a ? v : a), Infinity);

/** `pts` a hand's points (a flat x, y, z list, in the world), `wrist` its
    joint, `toward` a point on the body's middle (the palm faces it in a rest
    pose and a T-pose alike), `faces` the way the character faces [x, z]. */
/** `pts` without the points past a clear gap from the wrist: a rig can
    weight a little of a sleeve or a cape to the hand (a hand within 10 cm of
    the wrist, points of cloth at 18 to 21 cm), and those would stretch the hand
    to twice its length, with no points left half way down it. A gap counts past
    the nearer half of the points, wider than 40% of the distance it starts
    at. */
export function nearHand(pts, wrist) {
  const cut = handReach(pts, wrist);
  if (cut === Infinity) return pts;
  const out = [];
  for (let i = 0; i + 2 < pts.length; i += 3)
    if (
      Math.hypot(
        pts[i] - wrist[0],
        pts[i + 1] - wrist[1],
        pts[i + 2] - wrist[2],
      ) <= cut
    )
      out.push(pts[i], pts[i + 1], pts[i + 2]);
  return out;
}
/** How far from the wrist the hand's own points reach (nearHand), or
    Infinity when there's no gap. */
export function handReach(pts, wrist) {
  const n = Math.floor(pts.length / 3);
  if (n < 12 || !wrist) return Infinity;
  const d = [];
  for (let i = 0; i < n; i++)
    d.push(
      Math.hypot(
        pts[i * 3] - wrist[0],
        pts[i * 3 + 1] - wrist[1],
        pts[i * 3 + 2] - wrist[2],
      ),
    );
  const by = [...d].sort((a, b) => a - b);
  let cut = Infinity;
  for (let i = Math.floor(n / 2); i + 1 < n; i++)
    if (by[i] > 0 && by[i + 1] - by[i] > by[i] * 0.4) {
      cut = by[i];
      break;
    }
  return cut;
}

export function handFrame(all, wrist, toward = null, faces = null) {
  const pts = nearHand(all, wrist);
  const n = Math.floor(pts.length / 3);
  if (n < 12 || !wrist) return null;
  const rel = [];
  for (let i = 0; i < n; i++)
    rel.push([
      pts[i * 3] - wrist[0],
      pts[i * 3 + 1] - wrist[1],
      pts[i * 3 + 2] - wrist[2],
    ]);
  // The way the fingers run: to the furthest points from the wrist.
  const by = rel.map((p) => dot(p, p)).sort((a, b) => a - b);
  const cut = by[Math.floor(n * 0.85)];
  let tips = [0, 0, 0];
  let tipN = 0;
  for (const p of rel)
    if (dot(p, p) >= cut)
      ((tips = [tips[0] + p[0], tips[1] + p[1], tips[2] + p[2]]), tipN++);
  let way = norm(tips);
  // From the knuckles rather than the wrist, which needn't be in line with them.
  const reach0 = most(rel.map((p) => dot(p, way)));
  const mids = rel.filter(
    (p) => Math.abs(dot(p, way) - reach0 * 0.5) < reach0 * 0.12,
  );
  if (mids.length) {
    const m = mids.reduce(
      (a, p) => [
        a[0] + p[0] / mids.length,
        a[1] + p[1] / mids.length,
        a[2] + p[2] / mids.length,
      ],
      [0, 0, 0],
    );
    way = norm([
      tips[0] / tipN - m[0],
      tips[1] / tipN - m[1],
      tips[2] / tipN - m[2],
    ]);
  }
  // Across: how the points spread most, square to that (the hand is flat).
  const flat = rel.map((p) => at(p, way, -dot(p, way)));
  const mean = flat.reduce(
    (s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n],
    [0, 0, 0],
  );
  let across = norm(cross(way, [0.31, 0.53, 0.79]));
  for (let k = 0; k < 24; k++) {
    let next = [0, 0, 0];
    for (const p of flat) {
      const q = [p[0] - mean[0], p[1] - mean[1], p[2] - mean[2]];
      next = at(next, q, dot(q, across));
    }
    across = norm(next);
  }
  // The thumb's side: forward on an arm that hangs or is held out to the
  // side, up on one held out in front.
  const hint = [faces?.[0] ?? 0, 1, faces?.[1] ?? 1];
  if (dot(across, hint) < 0) across = across.map((v) => -v);
  let palm = cross(way, across);
  if (
    toward &&
    dot(palm, [
      toward[0] - wrist[0],
      toward[1] - wrist[1],
      toward[2] - wrist[2],
    ]) < 0
  )
    palm = palm.map((v) => -v);
  const s = rel.map((p) => dot(p, way));
  const length = most(s);
  if (!(length > 0)) return null;
  // The knuckles about half way down it; a finger's thickness from what's
  // past them.
  const sK = length * 0.5;
  const near = rel.filter(
    (_, i) => s[i] > sK - length * 0.1 && s[i] < sK + length * 0.1,
  );
  if (!near.length) return null;
  const midAcross = near.reduce((a, p) => a + dot(p, across), 0) / near.length;
  const midPalm = near.reduce((a, p) => a + dot(p, palm), 0) / near.length;
  const knuckle = at(at(at(wrist, way, sK), across, midAcross), palm, midPalm);
  const wide = (() => {
    const v = near.map((p) => dot(p, across)).sort((a, b) => a - b);
    return v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)];
  })();
  const thick = (() => {
    const v = rel
      .filter((_, i) => s[i] > length * 0.65)
      .map((p) => dot(p, palm))
      .sort((a, b) => a - b);
    return v.length
      ? v[Math.floor(v.length * 0.9)] - v[Math.floor(v.length * 0.1)]
      : wide * 0.25;
  })();
  // A handle's radius about an eighth of the hand's width (thick enough to
  // read, thin enough for fingers this long to come round it), a finger's
  // thickness (about a quarter of the width, whatever the points add up to)
  // around it.
  const handle = wide * 0.125;
  const reach = handle + Math.min(thick, wide * 0.3) * 0.5;
  // How far from the grip's middle, along it, a guard (or a blade's base)
  // stands a finger's width clear of the hand once it's closed: the hand's
  // edge there (the further side, near all its points, the thumb's too) and
  // two fingers' widths, as the curled fingers and thumb spread along it.
  const sides = rel
    .map((p) => Math.abs(dot(p, across) - midAcross))
    .sort((a, b) => a - b);
  const guard =
    sides[Math.floor((sides.length - 1) * 0.98)] +
    2 * Math.min(thick, wide * 0.3);
  return {
    way,
    across,
    palm,
    wrist: [...wrist],
    knuckle,
    grip: at(knuckle, palm, reach),
    reach,
    handle,
    guard,
    length,
    sK,
  };
}

/** A hand's frame as the agent reads it (body.rightHand.grip, .across, .handle, .guard). */
export const handWords = (f) =>
  f
    ? {
        grip: f.grip.map(r3),
        across: f.across.map((v) => Math.round(v * 100) / 100),
        handle: r3(f.handle),
        guard: r3(f.guard),
      }
    : {};

/** The stretch across the hand of the finger next to the thumb, from how
    far the points reach past the knuckles at each place across it: fingers
    are its peaks, the gaps between them its valleys (low-poly fingers share
    points near their tips, so the mesh's pieces don't say it). [lo, hi], or
    null when they can't be told apart (a mitten, fingers modelled as one). */
function fingerBand(pos, list, frame) {
  const F = frame.length - frame.sK;
  const pts = [];
  for (const i of list) {
    const p = [
      pos[i * 3] - frame.knuckle[0],
      pos[i * 3 + 1] - frame.knuckle[1],
      pos[i * 3 + 2] - frame.knuckle[2],
    ];
    const t = dot(p, frame.way);
    if (t > 0) pts.push([dot(p, frame.across), t]);
  }
  if (pts.length < 12) return null;
  const vs = pts.map((p) => p[0]);
  const [lo, hi] = [least(vs), most(vs)];
  const N = 26;
  const reach = new Array(N).fill(0);
  for (const [v, t] of pts) {
    const b = Math.min(
      N - 1,
      Math.floor(((v - lo) / Math.max(hi - lo, 1e-9)) * N),
    );
    reach[b] = Math.max(reach[b], t);
  }
  // Cuts at the valleys that a finger stands well clear of on both sides,
  // from the thumb's side (high) down.
  const deep = F * 0.12;
  const cuts = [];
  let from = N - 1;
  for (let b = N - 2; b > 0; b--) {
    if (reach[b] > reach[b + 1] || reach[b] > reach[b - 1]) continue;
    const before = most(reach.slice(b + 1, from + 1));
    const after = most(reach.slice(Math.max(0, b - 6), b));
    if (Math.min(before, after) - reach[b] >= deep) {
      cuts.push(b);
      from = b - 1;
    }
  }
  const at0 = (b) => lo + ((b + 0.5) / N) * (hi - lo);
  const edges = [N, ...cuts, -1];
  const groups = edges.slice(1).map((end, k) => ({
    top: edges[k],
    end,
    tip: most(reach.slice(end + 1, edges[k])),
  }));
  const longest = most(groups.map((g) => g.tip));
  // The thumb on the near end, far shorter past the knuckles than the rest
  // (in pieces, when the mesh has few points on it).
  const fingers = groups.filter((g) => g.tip >= longest * 0.5);
  if (fingers.length < 2) return null;
  const g = fingers[0];
  return [at0(g.end), g.top >= N ? Infinity : at0(g.top)];
}

/** How thick what a hand holds is where its fingers close, from its points
    (a flat x, y, z list in the world): the middle distance from the grip's
    line (along `across`, through `grip`) of those within the hand's width of
    it; 0 when nothing held lies there. */
export function heldRadius(pts, frame) {
  const half = frame.handle * 4;
  const ds = [];
  for (let i = 0; i + 2 < pts.length; i += 3) {
    const d = [
      pts[i] - frame.grip[0],
      pts[i + 1] - frame.grip[1],
      pts[i + 2] - frame.grip[2],
    ];
    const s = dot(d, frame.across);
    if (Math.abs(s) > half) continue;
    const r = Math.hypot(
      d[0] - frame.across[0] * s,
      d[1] - frame.across[1] * s,
      d[2] - frame.across[2] * s,
    );
    if (r < frame.length * 0.4) ds.push(r);
  }
  if (ds.length < 8) return 0;
  ds.sort((a, b) => a - b);
  return ds[Math.floor(ds.length / 2)];
}

/** Bends the points `list` of `pos` (x, y, z in the world, changed in place)
    past the knuckles toward the palm, around a handle at `around` (the frame's
    grip when not given), `amount` 0 to 1 how far, `keep` 'index' leaving that
    finger straight; `fit` the radius of what's held there (heldRadius), when
    it's thicker than the handle the frame expects. The number of points
    moved; throws when it can't. */
export function curlFingers(
  pos,
  list,
  frame,
  { around = null, amount = 1, keep = null, fit = 0 } = {},
) {
  const band = keep ? fingerBand(pos, list, frame) : null;
  if (keep && !band)
    throw new Error(
      'Its fingers can’t be told apart in the mesh, so it can’t leave one straight.',
    );
  const centre = around ? [around[0], around[1], around[2]] : frame.grip;
  const k = Math.max(0, Math.min(1, amount));
  if (!k) return 0;
  const toCentre = [
    centre[0] - frame.knuckle[0],
    centre[1] - frame.knuckle[1],
    centre[2] - frame.knuckle[2],
  ];
  // A finger's half thickness, which lies between the handle and the arc
  // its middle bends on.
  const half = frame.reach - frame.handle;
  // How tight: around the handle at full, straighter (a larger arc) for less;
  // round something held thicker than the handle, wider by as much.
  const rho =
    Math.max(
      frame.length * 0.08,
      Math.abs(dot(toCentre, frame.palm)) || frame.reach,
      fit > frame.handle ? fit + half : 0,
    ) / k;
  // Where the handle's middle is, across the palm and along the fingers.
  const [uC, tC] = [dot(toCentre, frame.palm), dot(toCentre, frame.way)];
  const round = 3.2;
  let moved = 0;
  for (const i of list) {
    const p = [
      pos[i * 3] - frame.knuckle[0],
      pos[i * 3 + 1] - frame.knuckle[1],
      pos[i * 3 + 2] - frame.knuckle[2],
    ];
    const t = dot(p, frame.way);
    const u = dot(p, frame.palm);
    // Well out on the palm's side, it's the thumb: it stays as it is, over the
    // handle, where bending it round would crush it into the handle's middle;
    // with something held, it's laid against it rather than through it.
    if (u > rho * 0.75) {
      const [du, dt] = [u - uC, t - tC];
      const d = Math.hypot(du, dt);
      // Below its root, out over the curled fingers rather than on the grip
      // between them, so the hand reads as a fist round it.
      const clear =
        fit * 1.03 + (t > -rho ? Math.min(1, (t + rho) / rho) * half * 2 : 0);
      if (!fit || d >= clear) continue;
      const [nu, nt] = d > 1e-6 ? [du / d, dt / d] : [1, 0];
      const q = at(
        at(p, frame.palm, nu * clear - du),
        frame.way,
        nt * clear - dt,
      );
      pos[i * 3] = frame.knuckle[0] + q[0];
      pos[i * 3 + 1] = frame.knuckle[1] + q[1];
      pos[i * 3 + 2] = frame.knuckle[2] + q[2];
      moved++;
      continue;
    }
    if (t <= 0) continue;
    const v = dot(p, frame.across);
    if (band && v > band[0] && v < band[1]) continue;
    const a = Math.min(round, t / rho);
    const r = rho - u;
    // Past the most it bends, it goes on straight.
    const on = Math.max(0, t - round * rho);
    let [U, T] = [
      rho - r * Math.cos(a) + on * Math.sin(a),
      r * Math.sin(a) + on * Math.cos(a),
    ];
    // Round something thick, what still comes inside it by the knuckles
    // (where the arc starts nearer its middle than its surface) lies on it.
    if (fit) {
      const d = Math.hypot(U - uC, T - tC);
      const clear = fit + Math.max(0, half - u);
      if (d < clear && d > 1e-6)
        [U, T] = [uC + ((U - uC) / d) * clear, tC + ((T - tC) / d) * clear];
    }
    const q = at(
      at(at(frame.knuckle, frame.across, v), frame.palm, U),
      frame.way,
      T,
    );
    pos[i * 3] = q[0];
    pos[i * 3 + 1] = q[1];
    pos[i * 3 + 2] = q[2];
    moved++;
  }
  return moved;
}
