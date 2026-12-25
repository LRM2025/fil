/* Runs the 3D agent's code (proc.js) away from the page: a module worker
   with three.js and a small modelling kit, no network, no storage, and a
   time limit kept by proc.js (it ends the worker). Code is the body of a
   function given the kit; each task reads what it returns:

   build    an Object3D (a Mesh or Group), sent back as three's JSON, with
            the settings it declared (settings({ seed: {value: 7}, … }),
            which returns their values: the ones given, else its own).
   shape    nothing: it moves the part's points (`each`), sent back.
   paint    a colour per face (`paint`), drawn into the part's texture
            (its pixels recoloured, their light and shade kept) or, with no
            texture, into its vertex colours.
   part     a yes or no per face (`pick`): those faces become a part.
   animate  a function of time posing bones and parts (`turn`, `move`,
            `size`), sampled into keyframes.

   Points and faces are in the scene's world space (y up, the model facing
   +z), so code reads as the agent sees the scene. */
import * as THREE from 'three';
import { curlFingers, handFrame, heldRadius } from './hands.js';
import { normalSettings, valuesOf } from './sourceSettings.js';
import { GEAR_KIT } from './gearKit.js';

// No way out: the code reads what it's given and sends back what it makes.
// What keeps it in is the policy this file is served with (workerPolicy in
// server/local/app.js): the browser refuses every request it makes, import()
// too. These names go as well, the network's and those of what Fil stores in
// this browser, here and on what the worker inherits from, where another copy
// of each is.
const hide = (from, names) => {
  for (
    let on = from;
    on && on !== Object.prototype;
    on = Object.getPrototypeOf(on)
  )
    for (const k of names)
      try {
        if (on === from || Object.hasOwn(on, k))
          Object.defineProperty(on, k, {
            value: undefined,
            writable: false,
            configurable: false,
          });
      } catch {
        /* already gone */
      }
};
hide(
  self,
  'fetch XMLHttpRequest WebSocket WebSocketStream WebTransport EventSource importScripts FontFace fonts Notification indexedDB caches cookieStore BroadcastChannel webkitRequestFileSystem webkitRequestFileSystemSync webkitResolveLocalFileSystemURL webkitResolveLocalFileSystemSyncURL Worker SharedWorker'.split(
    ' ',
  ),
);
hide(self.navigator, ['storage', 'storageBuckets', 'locks', 'serviceWorker']);

/* The kit. */
const { Vector3, Color } = THREE;
const DEG = Math.PI / 180;
// A vector reads as the scene shows it too. The scene the agent reads has
// [x, y, z] where its code has a Vector3, so it wrote grip[0] and nose[2]:
// undefined, a sword off the hand and glasses that came out not-a-number.
['x', 'y', 'z'].forEach((k, i) =>
  Object.defineProperty(Vector3.prototype, i, {
    get() {
      return this[k];
    },
    set(v) {
      this[k] = v;
    },
    configurable: true,
  }),
);
const mat = (color = '#c8c8cc', o = {}) =>
  new THREE.MeshStandardMaterial({
    color,
    metalness: o.metal ?? 0,
    roughness: o.rough ?? 0.6,
    emissive: o.glow || '#000000',
    emissiveIntensity: o.glow ? (o.glowStrength ?? 1) : 1,
    transparent: (o.opacity ?? 1) < 1,
    opacity: o.opacity ?? 1,
    side: o.double ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: !!o.flat,
    vertexColors: !!o.vertexColors,
  });
const asMat = (m) =>
  m && m.isMaterial
    ? m
    : mat(
        typeof m === 'string' ? m : undefined,
        typeof m === 'object' && m ? m : {},
      );
const mesh = (geometry, m) => new THREE.Mesh(geometry, asMat(m));
const box = (w = 1, h = 1, d = 1, m) => mesh(new THREE.BoxGeometry(w, h, d), m);
const sphere = (r = 0.5, m, seg = 32) =>
  mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg >> 1)), m);
const cylinder = (rTop = 0.5, rBottom = rTop, h = 1, m, seg = 32) =>
  mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), m);
const cone = (r = 0.5, h = 1, m, seg = 32) =>
  mesh(new THREE.ConeGeometry(r, h, seg), m);
const torus = (r = 0.5, tube = 0.15, m, seg = 48) =>
  mesh(new THREE.TorusGeometry(r, tube, 16, seg), m);
const capsule = (r = 0.25, len = 0.5, m) =>
  mesh(new THREE.CapsuleGeometry(r, len, 8, 24), m);
const plane = (w = 1, h = 1, m) => mesh(new THREE.PlaneGeometry(w, h), m);
/** Turned around y from a profile: [[radius, y], …] bottom to top. */
const lathe = (points, m, seg = 48) =>
  mesh(
    new THREE.LatheGeometry(
      points.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)),
      seg,
    ),
    m,
  );
/** A flat outline [[x, y], …] given depth along z, centred. */
const extrude = (points, depth = 0.1, m, o = {}) => {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: !!o.bevel,
    bevelThickness: o.bevel || 0,
    bevelSize: o.bevel || 0,
    bevelSegments: 3,
    curveSegments: o.curve ?? 24,
  });
  g.translate(0, 0, -depth / 2);
  return mesh(g, m);
};
/** A tube through [[x, y, z], …]; o.taper is its radius at the end, as a
    share of it at the start (a stem thinning toward its leaf). */
const tube = (points, radius = 0.05, m, o = {}) => {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new Vector3(...p)),
    !!o.closed,
  );
  const segs = o.segments ?? Math.max(16, points.length * 12);
  const radial = o.radial ?? 12;
  const g = new THREE.TubeGeometry(curve, segs, radius, radial, !!o.closed);
  if (typeof o.taper === 'number' && o.taper !== 1) {
    const a = g.attributes.position;
    const p = new Vector3();
    for (let i = 0; i <= segs; i++) {
      const c = curve.getPointAt(i / segs);
      const k = lerp(1, Math.max(0.02, o.taper), i / segs);
      for (let j = 0; j <= radial; j++) {
        const n = i * (radial + 1) + j;
        p.fromBufferAttribute(a, n).sub(c).multiplyScalar(k).add(c);
        a.setXYZ(n, p.x, p.y, p.z);
      }
    }
  }
  return mesh(g, m);
};
/** A surface from (u, v) → [x, y, z], each 0 to 1 over its segments, or
    null where it has a hole: a petal, a shell, a flag, a cut leaf. */
const surface = (fn, us = 32, vs = 32, m) => {
  const pos = [];
  const uv = [];
  const ok = [];
  for (let j = 0; j <= vs; j++)
    for (let i = 0; i <= us; i++) {
      const q = fn(i / us, j / vs);
      ok.push(!!q);
      pos.push(...(q || [0, 0, 0]));
      uv.push(i / us, j / vs);
    }
  const index = [];
  for (let j = 0; j < vs; j++)
    for (let i = 0; i < us; i++) {
      const a = j * (us + 1) + i;
      const b = a + 1,
        c = a + us + 1,
        d = c + 1;
      if (ok[a] && ok[b] && ok[c] && ok[d]) index.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return mesh(g, m);
};
// A leaf's half width along it (t 0 at its base, 1 at its tip), by shape;
// a heart's starts wide, its lobes below the stalk.
const LEAF_SHAPES = {
  oval: (t) => Math.pow(Math.sin(Math.PI * t), 0.75) * (1 - 0.25 * t) * 1.12,
  lance: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 1.3),
  round: (t) => Math.pow(Math.sin(Math.PI * t), 0.5),
  heart: (t) => Math.min(1, 1.35 * Math.pow(1 - t, 0.7) * (0.68 + 0.9 * t)),
  // A fiddle leaf fig's: an egg broadest toward its tip, the tip rounded
  // off wide, a light waist below its middle like a violin's, and a
  // narrower base rounded into the stalk, never a point.
  fiddle: (t) =>
    Math.sqrt(1 - (1 - Math.min(1, t / 0.12)) ** 2) *
    Math.sqrt(Math.max(0, 1 - (Math.max(0, t - 0.7) / 0.3) ** 2)) *
    (0.35 +
      0.65 * Math.pow(Math.sin((Math.PI / 2) * Math.min(1, t / 0.7)), 1.6)) *
    (1 - 0.07 * Math.exp(-((t - 0.38) ** 2) / 0.006)),
};
/** A leaf `length` long and `width` across at its widest, its stalk's end
    at the origin, its tip along +y and its face toward +z: a surface seen
    from both sides, folded at its midrib, cupped, drooping toward its tip.
    o: shape (oval, lance, round, heart: lobes either side of the stalk),
    cup (0–1, its halves curl up), fold (0–1, a crease at the midrib),
    droop (0–1, its tip bends down behind its face), twist (degrees about
    its midrib by the tip), splits (cuts from its edge toward its midrib on
    each side, a monstera's), holes (windows by its midrib on each side),
    lobes and lobeDepth (0–1; an oak's or a fig's), teeth (a serrated
    edge), veins (side veins each side, pressed into its face, arcing toward
    its tip), seed (where its splits and holes fall), segments. Each split
    and hole is a row of its own whose edges follow the cut, so they're
    smooth. */
const leaf = (width = 0.1, length = 0.2, m, o = {}) => {
  const shape = LEAF_SHAPES[o.shape] || LEAF_SHAPES.oval;
  const heart = o.shape === 'heart';
  const from = heart ? -0.18 : 0;
  const cup = o.cup ?? 0.35;
  const fold = o.fold ?? 0.15;
  const droop = o.droop ?? 0.3;
  const twist = (o.twist ?? 0) * DEG;
  const r = rand(o.seed ?? 1);
  const splits = Math.max(0, Math.min(10, Math.round(o.splits ?? 0)));
  const holes = Math.max(0, Math.min(8, Math.round(o.holes ?? 0)));
  const lobes = Math.max(0, Math.min(9, Math.round(o.lobes ?? 0)));
  const teeth = Math.max(0, Math.min(80, Math.round(o.teeth ?? 0)));
  const veins = Math.max(0, Math.min(16, Math.round(o.veins ?? 0)));
  // Veins need rows fine enough to draw their grooves (about 6,700
  // triangles a leaf, against 4,900 without).
  const rows = Math.max(16, o.segments ?? (veins ? 64 : 56));
  const cols = Math.max(8, Math.round(rows * 0.4));
  const outer = (v) => {
    const t = clamp((v - from) / (1 - from));
    let h =
      heart && v < 0
        ? 0.92 * 0.5 * (1 + Math.sqrt(Math.max(0, 1 - (v / from) ** 2)))
        : shape(t);
    if (lobes)
      h *=
        1 -
        (o.lobeDepth ?? 0.35) * 0.5 * (1 - Math.cos(2 * Math.PI * lobes * t));
    if (teeth) h *= 1 - 0.06 * Math.abs(Math.sin(Math.PI * teeth * t));
    return h;
  };
  // A heart's lobes start out from its notch, below the stalk.
  const inner = (v) =>
    heart && v < 0
      ? 0.92 * 0.5 * (1 - Math.sqrt(Math.max(0, 1 - (v / from) ** 2)))
      : 0;
  // A cut's middle along the leaf, a across (0 midrib, 1 edge), arcing
  // toward the tip as the veins do.
  const line = (c, a) => c + 0.16 * a + 0.06 * a * a;
  const half = (sign) => {
    const cuts = [];
    for (let k = 0; k < splits; k++) {
      const start = 0.16 + r() * 0.1;
      cuts.push({
        c: 0.1 + ((k + 0.5 + (r() - 0.5) * 0.45) / splits) * 0.64,
        w: (a) => smooth(start - 0.03, start + 0.12, a) * (0.012 + 0.03 * a),
      });
    }
    for (let k = 0; k < holes; k++) {
      const a0 = 0.1 + r() * 0.08;
      const a1 = a0 + 0.16 + r() * 0.14;
      const wide = 0.022 + r() * 0.016;
      const c = splits
        ? (cuts[Math.min(k, splits - 1)].c +
            (k + 1 < splits ? cuts[k + 1].c : 0.86)) /
          2
        : 0.14 + ((k + 0.5) / holes) * 0.6;
      cuts.push({
        c: c + (r() - 0.5) * 0.02,
        w: (a) =>
          a > a0 && a < a1
            ? Math.pow(Math.sin((Math.PI * (a - a0)) / (a1 - a0)), 0.8) * wide
            : 0,
      });
    }
    cuts.sort((x, y) => x.c - y.c);
    const kept = cuts.filter((c, i) => i === 0 || c.c - cuts[i - 1].c > 0.045);
    // Rows: the plain stretches between cuts, and one row a cut.
    const marks = (a) => {
      const out = [from];
      for (const c of kept) {
        const mid = line(c.c, a);
        const w = c.w(a);
        out.push(Math.min(1, mid - w / 2), Math.min(1, mid + w / 2));
      }
      out.push(1);
      for (let i = 1; i < out.length; i++)
        out[i] = Math.max(out[i], out[i - 1]);
      return out;
    };
    const at5 = marks(0.5);
    const plain = [];
    for (let i = 0; i < at5.length - 1; i += 2)
      plain.push(
        Math.max(2, Math.round(((at5[i + 1] - at5[i]) / (1 - from)) * rows)),
      );
    const pos = [];
    const vs = [];
    for (let i = 0; i <= cols; i++) {
      const a = i / cols;
      const mk = marks(a);
      const col = [];
      for (let s = 0; s < plain.length; s++) {
        const lo = mk[2 * s],
          hi = mk[2 * s + 1];
        for (let j = s ? 0 : 0; j <= plain[s]; j++)
          if (!(s && j === 0)) col.push(lerp(lo, hi, j / plain[s]));
        if (s < plain.length - 1) col.push(mk[2 * s + 2]);
      }
      vs.push(col);
      for (const v of col) {
        const x = sign * lerp(inner(v), outer(v), a) * width * 0.5;
        const k = x / (width * 0.5);
        let z =
          cup * k * k * width * 0.45 +
          fold * Math.abs(k) * width * 0.12 -
          droop * length * 0.6 * Math.max(0, v) ** 2;
        // Side veins pressed in along their arcs, fading toward the edge,
        // and the midrib with them.
        if (veins) {
          let g = Math.exp(-((Math.abs(k) / 0.05) ** 2));
          const w = Math.max(0.016, 1.3 / rows);
          for (let q = 0; q < veins; q++)
            g = Math.max(
              g,
              Math.exp(
                -(
                  ((v - line(0.08 + ((q + 0.5) / veins) * 0.78, Math.abs(k))) /
                    w) **
                  2
                ),
              ) *
                (1 - 0.7 * Math.abs(k)),
            );
          z -= g * width * 0.018;
        }
        const ang = twist * Math.max(0, v);
        pos.push(
          x * Math.cos(ang) - z * Math.sin(ang),
          v * length,
          x * Math.sin(ang) + z * Math.cos(ang),
        );
      }
    }
    // Which rows are a cut's, and where across it's open.
    const n = vs[0].length;
    const cutRow = [];
    {
      let j = 0;
      for (let s = 0; s < plain.length; s++) {
        j += plain[s];
        if (s < plain.length - 1) (cutRow.push({ j, c: kept[s] }), (j += 1));
      }
    }
    const index = [];
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < n - 1; j++) {
        const cut = cutRow.find((x) => x.j === j);
        if (cut && cut.c.w((i + 0.5) / cols) > 0.003) continue;
        const a = i * n + j,
          b = a + n,
          c = a + 1,
          d = b + 1;
        if (sign > 0) index.push(a, b, d, a, d, c);
        else index.push(a, d, b, a, c, d);
      }
    return { pos, index };
  };
  const right = half(1);
  const left = half(-1);
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([...right.pos, ...left.pos], 3),
  );
  const off = right.pos.length / 3;
  g.setIndex([...right.index, ...left.index.map((i) => i + off)]);
  g.computeVertexNormals();
  return mesh(g, Object.assign(asMat(m), { side: THREE.DoubleSide }));
};
const group = (...children) => {
  const g = new THREE.Group();
  for (const c of children.flat()) if (c && c.isObject3D) g.add(c);
  return g;
};
/** Moved to x, y, z, or to a point [x, y, z] or Vector3. One given as
    nothing (a name misread) is refused here, where it says what's wrong:
    taken as 0, it put a sword at the feet with no word why. */
const at = (o, ...p) => {
  const [x = 0, y = 0, z = 0] =
    p.length === 1 && p[0] && typeof p[0] === 'object' ? [...p[0]] : p;
  if (p.some((v) => v === undefined))
    throw new Error(
      'at() was given no number for a place: its numbers came out not-a-number. Check what each is read from.',
    );
  return (o.position.set(x, y, z), o);
};
const turn = (o, x = 0, y = 0, z = 0) => (
  o.rotation.set(x * DEG, y * DEG, z * DEG),
  o
);
const scale = (o, x = 1, y = x, z = x) => (o.scale.set(x, y, z), o);
/** Moves geometry `o`'s points (or mesh `o`'s) by `fn(p, i)` (p a
    Vector3 to change). */
const deform = (o, fn) => {
  const g = o?.isMesh ? o.geometry : o;
  const a = g.attributes.position;
  const p = new Vector3();
  for (let i = 0; i < a.count; i++) {
    p.fromBufferAttribute(a, i);
    fn(p, i);
    a.setXYZ(i, p.x, p.y, p.z);
  }
  a.needsUpdate = true;
  g.computeVertexNormals();
  return o;
};
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
/** A seeded random number generator: rand(7)() → 0…1. */
const rand = (seed = 1) => {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
// 3D value noise, smooth, -1…1; fbm adds octaves.
const hash = (x, y, z) => {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const noise = (x, y = 0, z = 0) => {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi),
    v = f(y - yi),
    w = f(z - zi);
  const c = (dx, dy, dz) => hash(xi + dx, yi + dy, zi + dz);
  const l = (a, b, t) => a + (b - a) * t;
  return (
    l(
      l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
      l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
      w,
    ) *
      2 -
    1
  );
};
const fbm = (x, y = 0, z = 0, octaves = 4) => {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < octaves; i++, a *= 0.5, f *= 2)
    s += a * noise(x * f, y * f, z * f);
  return s;
};
/* Colours as a picture's pixels are: sRGB, 0 to 1 (three's Color keeps
   linear values, which a texture's bytes aren't). */
const hexOf = (v) => (typeof v === 'number' ? v : new Color(v).getHex());
const rgbOf = (hex) => {
  const h = hexOf(hex);
  return {
    r: ((h >> 16) & 255) / 255,
    g: ((h >> 8) & 255) / 255,
    b: (h & 255) / 255,
  };
};
function hslOf(r, g, b, out = {}) {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0,
    s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h =
      max === r
        ? (g - b) / d + (g < b ? 6 : 0)
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
    h /= 6;
  }
  out.h = h;
  out.s = s;
  out.l = l;
  return out;
}
function rgbFromHsl(h, s, l, out = {}) {
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  out.r = f(0);
  out.g = f(8);
  out.b = f(4);
  return out;
}
/** Whether colour `c` (r, g, b from 0 to 1, as faces and pixels give
    them) is within `tolerance` (0 to 1) of `hex`. */
const like = (c, hex, tolerance = 0.12) => {
  if (!c) return false;
  const t = rgbOf(hex);
  return (
    Math.hypot(c.r - t.r, c.g - t.g, c.b - t.b) / Math.sqrt(3) <= tolerance
  );
};
const KIT = {
  gear: GEAR_KIT,
  THREE,
  Vector3,
  Color,
  like,
  mat,
  mesh,
  box,
  sphere,
  cylinder,
  cone,
  torus,
  capsule,
  plane,
  lathe,
  extrude,
  tube,
  surface,
  leaf,
  group,
  at,
  turn,
  scale,
  deform,
  lerp,
  clamp,
  smooth,
  rand,
  noise,
  fbm,
  DEG,
  PI: Math.PI,
};

/** Runs `code` as a function of the kit's names and the task's own
    (`extra`), a task's name (a part's `box`) in place of the kit's. In a
    block of its own, so its `const cone = …` stands in for the kit's cone
    rather than failing as a name declared twice (it cost a wizard hat a
    reply). */
function call(code, extra) {
  const names = { ...KIT, ...extra };
  try {
    // eslint-disable-next-line no-new-func
    return new Function(...Object.keys(names), `"use strict";\n{\n${code}\n}`)(
      ...Object.values(names),
    );
  } catch (e) {
    // Its `const tube = 0.002` hides the kit's tube, which D5 took for the
    // tool being missing.
    const hidden = /^(\w+) is not a function/.exec(e?.message || '')?.[1];
    if (hidden && names[hidden])
      throw new Error(
        `${e.message}: your code gives ${hidden} a value of its own, which hides the kit's ${hidden}. Call yours something else.`,
      );
    throw e;
  }
}
/** Joints as Vector3s: { head: Vector3, … }. */
const jointsAt = (j = {}) =>
  Object.fromEntries(Object.entries(j).map(([k, v]) => [k, new Vector3(...v)]));
const boxOf = (b) => {
  const min = new Vector3(...b.min),
    max = new Vector3(...b.max);
  return {
    min,
    max,
    size: max.clone().sub(min),
    center: min.clone().add(max).multiplyScalar(0.5),
  };
};
// A character's head, hands, feet… as boxes ({} with none), and all the
// scene says of each: points as vectors (lists of them too: the ears, and
// the temples' two lists), numbers and words as they are, so what the agent
// reads there is here under the same name.
const isPoint = (x) =>
  Array.isArray(x) && x.length === 3 && x.every(Number.isFinite);
const asPoints = (x) =>
  isPoint(x)
    ? new Vector3(...x)
    : Array.isArray(x) &&
        x.length &&
        x.every(
          (y) =>
            isPoint(y) || (Array.isArray(y) && y.length && y.every(isPoint)),
        )
      ? x.map(asPoints)
      : x;
const bodyAt = (b = {}) =>
  Object.fromEntries(
    Object.entries(b || {})
      .filter(([, v]) => v)
      .map(([k, v]) => [
        k,
        {
          ...Object.fromEntries(
            Object.entries(v).map(([f, x]) => [f, asPoints(x)]),
          ),
          ...(v.min && v.max ? boxOf(v) : {}),
        },
      ]),
  );

/** Refuses what came out not-a-number before it can reach the scene: a place,
    a turn, a size or a point that's NaN or infinite takes the whole view with
    it (its box is NaN, so is every frame on it). */
function refuseNotANumber(made) {
  const said = (o) => (o.name ? `${o.name}'s` : 'a piece’s');
  made.updateMatrixWorld(true);
  made.traverse((o) => {
    if (!o.matrixWorld.elements.every(Number.isFinite))
      throw new Error(
        `its numbers came out not-a-number: ${said(o)} place, turn or size is NaN or infinite. Check what each is read from.`,
      );
    if (!o.isMesh) return;
    if (!o.geometry.attributes.position.array.every(Number.isFinite))
      throw new Error(
        `its numbers came out not-a-number: ${said(o)} points are NaN or infinite. Check what each is read from.`,
      );
    if (o.isInstancedMesh && !o.instanceMatrix.array.every(Number.isFinite))
      throw new Error(
        `its numbers came out not-a-number: ${said(o)} copies are NaN or infinite. Check what each is read from.`,
      );
  });
}

/* Tasks. */

const MOST_TRIANGLES = 400000;
function build({ code, all, joints, body, values }) {
  let declared = {};
  // Its settings, declared once: what it's built with, the values given
  // where they're right.
  const settings = (raw) => {
    declared = normalSettings(raw);
    return valuesOf(declared, values || {});
  };
  const made = call(code, {
    all: boxOf(all),
    joints: jointsAt(joints),
    body: bodyAt(body),
    settings,
  });
  if (!made || !made.isObject3D)
    throw new Error(
      'The code has to return the object it built (a Mesh or a Group).',
    );
  let tris = 0;
  made.traverse((o) => {
    if (o.isMesh) {
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (!g.attributes.normal) g.computeVertexNormals();
    }
  });
  refuseNotANumber(made);
  if (!tris) throw new Error('What the code built has no surfaces.');
  if (tris > MOST_TRIANGLES)
    throw new Error(
      `What the code built has ${Math.round(tris)} triangles; keep it under ${MOST_TRIANGLES}.`,
    );
  // Sent as its points: a cylinder or a lathe goes as its parameters
  // alone, and is made again from them, without what deform, translate or
  // rotate did to it.
  const plain = new Map();
  made.traverse((o) => {
    if (!o.isMesh || !o.geometry.parameters) return;
    if (!plain.has(o.geometry))
      plain.set(o.geometry, new THREE.BufferGeometry().copy(o.geometry));
    o.geometry = plain.get(o.geometry);
  });
  made.updateMatrixWorld(true);
  return { json: made.toJSON(), settings: declared };
}

function shape({
  code,
  pos,
  nor,
  box: b,
  all,
  joints,
  body,
  pointRoles = null,
  roleNames = [],
  held = null,
}) {
  const p = new Vector3(),
    n = new Vector3();
  // curl('rightHand', { keep: 'index', around: [x, y, z], amount: 1 }): that
  // hand's fingers bent in the mesh (hands.js), for a character without
  // finger bones. On this mesh only if it has that hand.
  const curl = (role, opts = {}) => {
    const want = roleNames.indexOf(role) + 1;
    const list = [];
    if (want && pointRoles)
      for (let i = 0; i < pointRoles.length; i++)
        if (pointRoles[i] === want) list.push(i);
    if (!list.length) return 0;
    const pts = new Float32Array(list.length * 3);
    list.forEach((i, k) => pts.set(pos.subarray(i * 3, i * 3 + 3), k * 3));
    const faces = body?.head?.faces;
    const way = Array.isArray(faces)
      ? faces
      : { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] }[faces] || [
          0, 1,
        ];
    const frame = handFrame(pts, joints?.[role], joints?.hips, way);
    if (!frame)
      throw new Error(`There's too little of the ${role} in the mesh to bend.`);
    const around = opts.around?.isVector3 ? opts.around.toArray() : opts.around;
    // Round what the hand holds (a grip built thicker than body's handle),
    // so the fingers close on it rather than through it.
    const fit = !around && held?.[role] ? heldRadius(held[role], frame) : 0;
    return curlFingers(pos, list, frame, {
      ...opts,
      around,
      ...(fit ? { fit } : {}),
    });
  };
  const each = (fn) => {
    for (let i = 0; i < pos.length / 3; i++) {
      p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      n.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
      fn(p, n, i);
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
    }
  };
  call(code, {
    each,
    curl,
    box: boxOf(b),
    all: boxOf(all),
    joints: jointsAt(joints),
    body: bodyAt(body),
    count: pos.length / 3,
  });
  for (const v of pos)
    if (!Number.isFinite(v))
      throw new Error(
        'its numbers came out not-a-number: the code moved points to NaN or infinity. Check what each is read from.',
      );
  return pos;
}

/** The faces of a part as the code sees them: centre, normal and the
    texture's colour there. */
function facesOf({
  pos,
  index,
  uv,
  image,
  flipY,
  roles = null,
  roleNames = [],
}) {
  const n = (index ? index.length : pos.length / 3) / 3;
  const v = (f, k) => (index ? index[f * 3 + k] : f * 3 + k);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    centre = new Vector3(),
    normal = new Vector3();
  const hsl = {};
  const sample = (f) => {
    if (!image || !uv) return null;
    let u = 0,
      w = 0;
    for (let k = 0; k < 3; k++) {
      u += uv[v(f, k) * 2];
      w += uv[v(f, k) * 2 + 1];
    }
    u = u / 3 - Math.floor(u / 3);
    w = w / 3 - Math.floor(w / 3);
    const x = Math.min(image.width - 1, Math.floor(u * image.width));
    const y = Math.min(
      image.height - 1,
      Math.floor((flipY ? 1 - w : w) * image.height),
    );
    const i = (y * image.width + x) * 4;
    const [r, g, b] = [
      image.data[i] / 255,
      image.data[i + 1] / 255,
      image.data[i + 2] / 255,
    ];
    hslOf(r, g, b, hsl);
    return {
      r,
      g,
      b,
      h: hsl.h,
      s: hsl.s,
      l: hsl.l,
      hex:
        '#' +
        (
          (1 << 24) |
          (image.data[i] << 16) |
          (image.data[i + 1] << 8) |
          image.data[i + 2]
        )
          .toString(16)
          .slice(1),
    };
  };
  // A face's colour, its texture's averaged at four points of it.
  const colourAt = (f) => {
    if (!image || !uv) return null;
    let r = 0,
      g = 0,
      bl = 0;
    for (const [wa, wb, wc] of [
      [1 / 3, 1 / 3, 1 / 3],
      [0.6, 0.2, 0.2],
      [0.2, 0.6, 0.2],
      [0.2, 0.2, 0.6],
    ]) {
      let u = 0,
        w = 0;
      for (const [k, wt] of [
        [0, wa],
        [1, wb],
        [2, wc],
      ]) {
        u += uv[v(f, k) * 2] * wt;
        w += uv[v(f, k) * 2 + 1] * wt;
      }
      u -= Math.floor(u);
      w -= Math.floor(w);
      const x = Math.min(image.width - 1, Math.floor(u * image.width));
      const y = Math.min(
        image.height - 1,
        Math.floor((flipY ? 1 - w : w) * image.height),
      );
      const i = (y * image.width + x) * 4;
      r += image.data[i] / 1020;
      g += image.data[i + 1] / 1020;
      bl += image.data[i + 2] / 1020;
    }
    return { r, g, b: bl };
  };
  return {
    count: n,
    colourAt,
    /** Face `f`'s centre into `out`. */
    centre(f, out) {
      out.set(0, 0, 0);
      for (let k = 0; k < 3; k++)
        ((out.x += pos[v(f, k) * 3] / 3),
          (out.y += pos[v(f, k) * 3 + 1] / 3),
          (out.z += pos[v(f, k) * 3 + 2] / 3));
      return out;
    },
    corner: v,
    each(fn) {
      for (let f = 0; f < n; f++) {
        a.fromArray(pos, v(f, 0) * 3);
        b.fromArray(pos, v(f, 1) * 3);
        c.fromArray(pos, v(f, 2) * 3);
        centre
          .copy(a)
          .add(b)
          .add(c)
          .multiplyScalar(1 / 3);
        normal.subVectors(c, b).cross(a.clone().sub(b)).normalize();
        fn({
          p: centre,
          n: normal,
          c: sample(f),
          i: f,
          bone: roles && roles[f] ? roleNames[roles[f] - 1] : null,
        });
      }
    },
  };
}

/** Corners welded by place, and the faces at each (offsets into a list). */
function weldedFaces(faces, pos) {
  const n = faces.count;
  const weld = new Map();
  const corner = new Int32Array(n * 3);
  for (let f = 0; f < n; f++)
    for (let k = 0; k < 3; k++) {
      const i = faces.corner(f, k) * 3;
      const key = `${Math.round(pos[i] * 1e4)},${Math.round(pos[i + 1] * 1e4)},${Math.round(pos[i + 2] * 1e4)}`;
      let id = weld.get(key);
      if (id === undefined) weld.set(key, (id = weld.size));
      corner[f * 3 + k] = id;
    }
  const start = new Int32Array(weld.size + 1);
  for (const c of corner) start[c + 1]++;
  for (let i = 0; i < weld.size; i++) start[i + 1] += start[i];
  const fill = start.slice(0, weld.size);
  const at = new Int32Array(n * 3);
  for (let j = 0; j < n * 3; j++) at[fill[corner[j]]++] = (j / 3) | 0;
  return { corner, start, at };
}
/** Whether the face test stopped the paint short: the colour goes straight on
    across the cut, the way a boot's black goes on above the knee where the code
    stopped at the knee. Faces left out, reached from those painted across
    shared corners, each passing the colour test and close to the colour of the
    face before it, as a wand walks. Null unless it's plainly that: a good
    length of the edge runs on, and what lies past it is a stretch of the same
    thing, not half the body. A broad test (the mid browns of hair, which leather
    and shadows pass too) walked 8,566 faces down the arm and the chest, and
    sent the agent off to paint what wasn't there. */
function runsOn(faces, geo, colour, keep) {
  const n = faces.count;
  const { corner, start, at } = weldedFaces(faces, geo.pos);
  const px = {};
  const rgb = new Float32Array(n * 3).fill(-1);
  const of = (f) => {
    if (rgb[f * 3] < 0) {
      const c = faces.colourAt(f) || { r: 0, g: 0, b: 0 };
      rgb[f * 3] = c.r;
      rgb[f * 3 + 1] = c.g;
      rgb[f * 3 + 2] = c.b;
    }
    return f * 3;
  };
  const passes = (f) => {
    const i = of(f);
    px.r = rgb[i];
    px.g = rgb[i + 1];
    px.b = rgb[i + 2];
    hslOf(px.r, px.g, px.b, px);
    return !!keep(px);
  };
  const seen = new Int8Array(n);
  const queue = [];
  let painted = 0;
  const mean = [0, 0, 0];
  for (let f = 0; f < n; f++) {
    if (colour[f] < 0) continue;
    painted++;
    seen[f] = 1;
    if (!passes(f)) continue;
    queue.push(f);
    for (let k = 0; k < 3; k++) mean[k] += rgb[f * 3 + k];
  }
  if (!queue.length) return null;
  for (let k = 0; k < 3; k++) mean[k] /= queue.length;
  // Close to the face before it (no sudden change), and still close to what
  // was painted (no drifting from hair to leather a shade at a time).
  const close = (f, g) => {
    const [a, b] = [of(f), of(g)];
    return (
      Math.hypot(
        rgb[a] - rgb[b],
        rgb[a + 1] - rgb[b + 1],
        rgb[a + 2] - rgb[b + 2],
      ) /
        Math.sqrt(3) <=
        0.1 &&
      Math.hypot(rgb[b] - mean[0], rgb[b + 1] - mean[1], rgb[b + 2] - mean[2]) /
        Math.sqrt(3) <=
        0.16
    );
  };
  const most = painted * 1.5;
  // The faces just past the edge, those the colour goes on into and those it doesn't.
  const edge = new Uint8Array(n);
  let [onto, stops] = [0, 0];
  const found = [];
  while (queue.length && found.length <= most) {
    const f = queue.pop();
    for (let k = 0; k < 3; k++) {
      const w = corner[f * 3 + k];
      for (let j = start[w]; j < start[w + 1]; j++) {
        const g = at[j];
        if (colour[g] >= 0 || seen[g] === 1) continue;
        const goes = passes(g) && close(f, g);
        if (colour[f] >= 0 && !edge[g]) {
          edge[g] = goes ? 1 : 2;
          if (goes) onto++;
          else stops++;
        } else if (colour[f] >= 0 && edge[g] === 2 && goes) {
          edge[g] = 1;
          stops--;
          onto++;
        }
        if (!goes) continue;
        seen[g] = 1;
        found.push(g);
        queue.push(g);
      }
    }
  }
  if (
    found.length > most ||
    found.length < Math.max(24, painted * 0.04) ||
    onto < Math.max(2, (onto + stops) * 0.12)
  )
    return null;
  const names = geo.roles ? new Set() : null;
  const c = new Vector3();
  let [lo, hi] = [Infinity, -Infinity];
  for (const f of found) {
    faces.centre(f, c);
    lo = Math.min(lo, c.y);
    hi = Math.max(hi, c.y);
    const r = geo.roles?.[f];
    if (r && geo.roleNames?.[r - 1]) names.add(geo.roleNames[r - 1]);
  }
  // (Across more of the body than a thing is worn on, it's the colour that's common, not the thing that goes on.)
  if (names && names.size > 3) return null;
  return {
    faces: found.length,
    bones: names ? [...names] : [],
    low: lo,
    high: hi,
  };
}

/** A magic wand on the model: the faces reached from those nearest
    `points` ([x, y, z], or a list of them) across the surface, faces that
    share a corner (welded by place) one to the next, while each one's
    colour stays within `tolerance` (0 to 1, as like's) of a starting
    face's. Hair from the top of the head stops where the skin starts.
    A function of a face: f => true or false. */
function wandOf(faces, { pos }, points, tolerance = 0.15) {
  const n = faces.count;
  const asPoint = (p) => (p?.isVector3 ? [p.x, p.y, p.z] : p);
  const seeds = (
    Array.isArray(points) && typeof points[0] !== 'number' ? points : [points]
  )
    .map(asPoint)
    .filter(
      (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite),
    )
    .slice(0, 12);
  if (!seeds.length)
    throw new Error(
      'wand takes a point [x, y, z] on the model, or a list of them.',
    );
  const { corner, start, at } = weldedFaces(faces, pos);
  // Each face's colour once.
  const col = new Float32Array(n * 3).fill(-1);
  const colour = (f) => {
    if (col[f * 3] < 0) {
      const c = faces.colourAt(f) || { r: 0, g: 0, b: 0 };
      col[f * 3] = c.r;
      col[f * 3 + 1] = c.g;
      col[f * 3 + 2] = c.b;
    }
    return f * 3;
  };
  const p = new Vector3(),
    c = new Vector3();
  const on = new Uint8Array(n);
  const queue = [];
  const from = [];
  for (const s of seeds) {
    p.set(...s);
    let best = -1,
      d = Infinity;
    for (let f = 0; f < n; f++) {
      const e = faces.centre(f, c).distanceToSquared(p);
      if (e < d) ((d = e), (best = f));
    }
    if (best < 0) continue;
    const i = colour(best);
    from.push([col[i], col[i + 1], col[i + 2]]);
    on[best] = 1;
    queue.push(best);
  }
  const near = (f) => {
    const i = colour(f);
    return from.some(
      ([r, g, b]) =>
        Math.hypot(col[i] - r, col[i + 1] - g, col[i + 2] - b) / Math.sqrt(3) <=
        tolerance,
    );
  };
  while (queue.length) {
    const f = queue.pop();
    for (let k = 0; k < 3; k++) {
      const w = corner[f * 3 + k];
      for (let j = start[w]; j < start[w + 1]; j++) {
        const g = at[j];
        if (on[g]) continue;
        if (!near(g)) {
          on[g] = 2;
          continue;
        }
        on[g] = 1;
        queue.push(g);
      }
    }
  }
  return (f) => on[typeof f === 'number' ? f : f?.i] === 1;
}

function pick({ code, box: b, all, joints, body, ...geo }) {
  const faces = facesOf(geo);
  const out = new Uint8Array(faces.count);
  let fn = null;
  call(code, {
    pick: (f) => (fn = f),
    wand: (points, tolerance) => wandOf(faces, geo, points, tolerance),
    box: boxOf(b),
    all: boxOf(all),
    joints: jointsAt(joints),
    body: bodyAt(body),
    count: faces.count,
  });
  if (typeof fn !== 'function')
    throw new Error(
      'Call pick(face => true or false) with which faces to take.',
    );
  faces.each((f) => (out[f.i] = fn(f) ? 1 : 0));
  return out;
}

function paint({ code, box: b, all, joints, body, ...geo }) {
  const faces = facesOf(geo);
  const colour = new Int32Array(faces.count).fill(-1);
  let fn = null,
    keep = null,
    tidy = {};
  // paint(face test, pixel test, { specks, holes }): the last, a clean-up
  // in pixels (specks: painted bits smaller than that left as they were;
  // holes: unpainted bits inside smaller than that painted too).
  const set = (f, k, o) => {
    fn = f;
    if (typeof k === 'function') keep = k;
    const opts = typeof k === 'object' && k ? k : o;
    if (opts && typeof opts === 'object')
      tidy = {
        specks: Math.max(0, Math.min(1e6, +opts.specks || 0)),
        holes: Math.max(0, Math.min(1e6, +opts.holes || 0)),
      };
  };
  call(code, {
    paint: set,
    wand: (points, tolerance) => wandOf(faces, geo, points, tolerance),
    box: boxOf(b),
    all: boxOf(all),
    joints: jointsAt(joints),
    body: bodyAt(body),
    count: faces.count,
  });
  if (typeof fn !== 'function')
    throw new Error(
      'Call paint(face => a colour or null) with the colour of each face.',
    );
  let any = 0;
  // Where the painted faces are, for a close look at them after, and on
  // which side of the model's middle each is (its left, +x, or right).
  const region = [
    Infinity,
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
    -Infinity,
  ];
  const side = new Int8Array(faces.count);
  const mid = b ? (b.min[0] + b.max[0]) / 2 : 0;
  const tiny = b ? (b.max[0] - b.min[0]) * 0.01 : 0;
  faces.each((f) => {
    const got = fn(f);
    if (got == null || got === false) return;
    let hex;
    try {
      hex = hexOf(got);
    } catch {
      return;
    }
    colour[f.i] = hex;
    side[f.i] = f.p.x > mid + tiny ? 1 : f.p.x < mid - tiny ? -1 : 0;
    any++;
    for (const [k, x] of [f.p.x, f.p.y, f.p.z].entries()) {
      region[k] = Math.min(region[k], x);
      region[k + 3] = Math.max(region[k + 3], x);
    }
  });
  if (!any) throw new Error('paint coloured no faces.');
  if (geo.image && geo.uv) {
    const image = recolour(geo, colour, keep, tidy, side);
    const runs = keep ? runsOn(faces, geo, colour, keep) : null;
    return {
      image,
      painted: image.painted,
      sides: image.sides,
      filled: image.filled,
      unfilled: image.unfilled,
      faces: any,
      region,
      ...(runs ? { runs } : {}),
    };
  }
  const sides = [0, 0];
  for (let i = 0; i < side.length; i++)
    if (colour[i] >= 0 && side[i]) sides[side[i] > 0 ? 0 : 1]++;
  return { colors: vertexColours(geo, colour), faces: any, sides, region };
}

/** Each region of pixels that `inside(i)` (touching side by side) in a
    `W` × `H` image, given to `fn(list of pixel indexes)`. */
function regionsOf(W, H, inside, fn) {
  const seen = new Uint8Array(W * H);
  const stack = [];
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || !inside(s)) continue;
    const list = [];
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop();
      list.push(i);
      const x = i % W;
      for (const j of [
        x > 0 ? i - 1 : -1,
        x < W - 1 ? i + 1 : -1,
        i - W,
        i + W,
      ]) {
        if (j < 0 || j >= W * H || seen[j] || !inside(j)) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    fn(list);
  }
}

/** Texture `image` with each painted face's pixels taken to its colour:
    the colour's hue and saturation, their lightness kept relative to the
    region's, so folds, strands and shading stay. */
function recolour(
  { index, uv, image, flipY },
  colour,
  keep = null,
  { specks = 0, holes = 0 } = {},
  side = null,
) {
  const { width: W, height: H } = image;
  const src = image.data;
  const out = new Uint8ClampedArray(src);
  const n = colour.length;
  const v = (f, k) => (index ? index[f * 3 + k] : f * 3 + k);
  const tHsl = {},
    hsl = {},
    rgb = {};
  // Each painted pixel once, with its face's colour (and its face's side).
  const mark = new Int32Array(W * H).fill(-1);
  const sideAt = new Int8Array(W * H);
  const P = [0, 0, 0, 0, 0, 0];
  for (let f = 0; f < n; f++) {
    if (colour[f] < 0) continue;
    for (let k = 0; k < 3; k++) {
      let u = uv[v(f, k) * 2],
        w = uv[v(f, k) * 2 + 1];
      P[k * 2] = u * W;
      P[k * 2 + 1] = (flipY ? 1 - w : w) * H;
    }
    // The triangle's pixels (and a pixel around it, against seams).
    const minX = Math.floor(Math.min(P[0], P[2], P[4])) - 1,
      maxX = Math.ceil(Math.max(P[0], P[2], P[4])) + 1;
    const minY = Math.floor(Math.min(P[1], P[3], P[5])) - 1,
      maxY = Math.ceil(Math.max(P[1], P[3], P[5])) + 1;
    if (maxX - minX > W * 2 || maxY - minY > H * 2) continue;
    const d = (P[3] - P[5]) * (P[0] - P[4]) + (P[4] - P[2]) * (P[1] - P[5]);
    if (Math.abs(d) < 1e-9) continue;
    const pad = 1.5 / Math.max(1, Math.sqrt(Math.abs(d)));
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5,
          py = y + 0.5;
        const l1 =
          ((P[3] - P[5]) * (px - P[4]) + (P[4] - P[2]) * (py - P[5])) / d;
        const l2 =
          ((P[5] - P[1]) * (px - P[4]) + (P[0] - P[4]) * (py - P[5])) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < -pad || l2 < -pad || l3 < -pad) continue;
        const xx = ((x % W) + W) % W,
          yy = ((y % H) + H) % H;
        mark[yy * W + xx] = colour[f];
        if (side) sideAt[yy * W + xx] = side[f];
      }
  }
  // Only pixels whose own colour passes `keep` (hair beside skin), then
  // the painted region's mean lightness per colour, to scale to.
  const faceMark = holes ? mark.slice() : null;
  if (keep) {
    const px = { r: 0, g: 0, b: 0, h: 0, s: 0, l: 0 };
    for (let i = 0; i < mark.length; i++) {
      if (mark[i] < 0) continue;
      px.r = src[i * 4] / 255;
      px.g = src[i * 4 + 1] / 255;
      px.b = src[i * 4 + 2] / 255;
      hslOf(px.r, px.g, px.b, px);
      if (!keep(px)) mark[i] = -1;
    }
  }
  // Cleaned up: painted specks too small to be the area (a brow by the
  // hair) left out, and small unpainted holes inside it (a fleck the pixel
  // test missed) painted.
  if (specks)
    regionsOf(
      W,
      H,
      (i) => mark[i] >= 0,
      (list) => list.length < specks && list.forEach((i) => (mark[i] = -1)),
    );
  // A hole is filled only when it looks like what was painted around it
  // (a fleck of the same brown the pixel test missed), never an eye, a
  // collar or skin that the faces happen to surround.
  let filled = 0,
    unfilled = 0;
  if (holes && faceMark) {
    const like = paintedLooks(src, mark);
    regionsOf(
      W,
      H,
      (i) => mark[i] < 0 && faceMark[i] >= 0,
      (list) => {
        if (list.length >= holes) return;
        if (!like(list)) return void (unfilled += list.length);
        filled += list.length;
        list.forEach((i) => (mark[i] = faceMark[i]));
      },
    );
  }
  // Each colour's region: its mean lightness and how far its light and
  // dark (the 95th and 5th percentiles) reach, from a histogram.
  const sums = new Map();
  for (let i = 0; i < mark.length; i++) {
    if (mark[i] < 0) continue;
    hslOf(src[i * 4] / 255, src[i * 4 + 1] / 255, src[i * 4 + 2] / 255, hsl);
    const s = sums.get(mark[i]) || { sum: 0, n: 0, bins: new Uint32Array(64) };
    s.sum += hsl.l;
    s.n++;
    s.bins[Math.min(63, Math.floor(hsl.l * 64))]++;
    sums.set(mark[i], s);
  }
  for (const s of sums.values()) {
    const at = (q) => {
      let acc = 0;
      for (let b = 0; b < 64; b++)
        if ((acc += s.bins[b]) >= q * s.n) return (b + 0.5) / 64;
      return 1;
    };
    s.mean = Math.max(0.02, s.sum / s.n);
    s.lo = at(0.05);
    s.hi = at(0.95);
  }
  // How strongly each colour's shading carries over: as its lightness
  // scales (a mid brown to a dark red), but never so much that its light
  // (or dark) end goes past white (or black): a dark brown made silver
  // keeps its strands without its highlights burning out.
  const slope = (s, l) =>
    Math.max(
      0,
      Math.min(
        l / s.mean,
        (1 - l) / Math.max(1e-3, s.hi - s.mean),
        l / Math.max(1e-3, s.mean - s.lo),
      ),
    );
  // Lightened near white, most of its shading kept (once 0.6 of it:
  // silver hair read as a flat white hood), the colour's middle a little
  // darker to make room under white.
  const KEEP = 0.9;
  const toward = (s, l) => {
    const k = slope(s, l);
    if (l <= s.mean || k >= KEEP) return [l, k];
    const kk = Math.min(KEEP, l / Math.max(1e-3, s.mean - s.lo));
    return [
      Math.max(s.mean, Math.min(l, 0.97 - kk * Math.max(0, s.hi - s.mean))),
      kk,
    ];
  };
  let painted = 0;
  const sides = [0, 0];
  for (let i = 0; i < mark.length; i++) {
    const m = mark[i];
    if (m < 0) continue;
    painted++;
    if (sideAt[i]) sides[sideAt[i] > 0 ? 0 : 1]++;
    const t = rgbOf(m);
    hslOf(t.r, t.g, t.b, tHsl);
    const region = sums.get(m);
    hslOf(src[i * 4] / 255, src[i * 4 + 1] / 255, src[i * 4 + 2] / 255, hsl);
    const [l, k] = toward(region, tHsl.l);
    rgbFromHsl(tHsl.h, tHsl.s, clamp(l + (hsl.l - region.mean) * k), rgb);
    out[i * 4] = Math.round(rgb.r * 255);
    out[i * 4 + 1] = Math.round(rgb.g * 255);
    out[i * 4 + 2] = Math.round(rgb.b * 255);
  }
  return { width: W, height: H, data: out, painted, sides, filled, unfilled };
}

/** Whether a region of pixels looks like the painted ones in `mark`: its
    middle lightness within theirs (5th to 95th percentile, with a little
    room) and, where both have colour, its hue near theirs. */
function paintedLooks(src, mark) {
  const bins = new Uint32Array(64);
  let n = 0,
    hx = 0,
    hy = 0,
    sat = 0;
  const c = {};
  for (let i = 0; i < mark.length; i++) {
    if (mark[i] < 0) continue;
    hslOf(src[i * 4] / 255, src[i * 4 + 1] / 255, src[i * 4 + 2] / 255, c);
    bins[Math.min(63, Math.floor(c.l * 64))]++;
    hx += Math.cos(c.h * 2 * Math.PI) * c.s;
    hy += Math.sin(c.h * 2 * Math.PI) * c.s;
    sat += c.s;
    n++;
  }
  if (!n) return () => false;
  const at = (q) => {
    let acc = 0;
    for (let b = 0; b < 64; b++)
      if ((acc += bins[b]) >= q * n) return (b + 0.5) / 64;
    return 1;
  };
  const [lo, hi] = [at(0.05) - 0.1, at(0.95) + 0.1];
  const hue = (Math.atan2(hy, hx) / (2 * Math.PI) + 1) % 1;
  const ps = sat / n;
  return (list) => {
    let l = 0,
      x = 0,
      y = 0,
      s = 0;
    for (const i of list) {
      hslOf(src[i * 4] / 255, src[i * 4 + 1] / 255, src[i * 4 + 2] / 255, c);
      l += c.l;
      x += Math.cos(c.h * 2 * Math.PI) * c.s;
      y += Math.sin(c.h * 2 * Math.PI) * c.s;
      s += c.s;
    }
    l /= list.length;
    if (l < lo || l > hi) return false;
    const hs = s / list.length;
    // Grey beside grey (dark leather), colour beside the same colour
    // (brown hair): a grey collar inside brown hair isn't hair.
    if (ps <= 0.15) return hs <= Math.max(0.25, ps * 2);
    if (hs < ps * 0.5) return false;
    const d = Math.abs(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) - hue);
    return Math.min(d, 1 - d) < 0.1;
  };
}

/** Each point's colour, from the faces painted around it (white where
    none: the material's own colour shows). */
function vertexColours({ pos, index }, colour) {
  const count = pos.length / 3;
  const out = new Float32Array(count * 3).fill(1);
  const c = new Color();
  for (let f = 0; f < colour.length; f++) {
    if (colour[f] < 0) continue;
    c.setHex(colour[f]);
    for (let k = 0; k < 3; k++) {
      const i = index ? index[f * 3 + k] : f * 3 + k;
      out[i * 3] = c.r;
      out[i * 3 + 1] = c.g;
      out[i * 3 + 2] = c.b;
    }
  }
  return out;
}

const FORWARD = new Vector3(0, 0, 1),
  UP = new Vector3(0, 1, 0);
/** The axis that swings a bone pointing `dir` (world) forward. */
function swingAxis(dir = [0, -1, 0]) {
  const d = new Vector3(...dir).normalize();
  const a = d.clone().cross(FORWARD);
  return a.lengthSq() > 1e-4 ? a.normalize() : d.clone().cross(UP).normalize();
}
/** The axis that lifts a bone out to its side (left is +x). */
function liftAxis(t) {
  const d = new Vector3(...(t?.dir || [0, -1, 0])).normalize();
  const out = new Vector3(t?.side === 'right' ? -1 : 1, 0, 0);
  const a = d.clone().cross(out);
  return a.lengthSq() > 0.05 ? a.normalize() : d.clone().cross(UP).normalize();
}

/** Keyframes of a motion: `code` returns a function (t, s) posing the
    targets at time t through s.turn / s.move / s.size, in world terms;
    each target's local rotation is its rest one turned by that, seen from
    its parent at rest (L' = P⁻¹ R P L), its position its rest one moved. */
function animate({ code, targets, roles, seconds, fps, height }) {
  const byKey = new Map();
  for (const t of targets) {
    byKey.set(t.name, t);
    if (t.id) byKey.set(t.id, t);
  }
  for (const [role, name] of Object.entries(roles))
    if (byKey.has(name)) byKey.set(role, byKey.get(name));
  const fn = call(code, {
    H: height,
    T: seconds,
    roles: Object.keys(roles),
    wave: (t, period = 1, phase = 0) =>
      Math.sin(2 * Math.PI * (t / period + phase)),
  });
  if (typeof fn !== 'function')
    throw new Error(
      'The code has to return a function (t, s) that poses the character at time t.',
    );
  const frames = Math.max(2, Math.round(seconds * fps) + 1);
  const times = new Float32Array(frames);
  const used = new Map();
  const axes = {
    x: new Vector3(1, 0, 0),
    y: new Vector3(0, 1, 0),
    z: new Vector3(0, 0, 1),
  };
  const q = new THREE.Quaternion();
  for (let k = 0; k < frames; k++) {
    const t = (k / (frames - 1)) * seconds;
    times[k] = t;
    const pose = new Map();
    const of = (key) => {
      const target = byKey.get(key);
      if (!target)
        throw new Error(
          `There's no bone or part “${key}”. Use ${[...Object.keys(roles), ...targets.slice(0, 12).map((x) => x.name)].join(', ')}.`,
        );
      if (!pose.has(target))
        pose.set(target, { r: new THREE.Quaternion(), m: new Vector3(), s: 1 });
      return pose.get(target);
    };
    const rotate = (key, a, deg) => {
      of(key).r.premultiply(q.setFromAxisAngle(a, (deg || 0) * DEG));
      return s;
    };
    const s = {
      turn(key, axis, deg) {
        const a =
          typeof axis === 'string'
            ? axes[axis]
            : new Vector3(...axis).normalize();
        if (!a)
          throw new Error('turn takes an axis "x", "y", "z" or [x, y, z].');
        return rotate(key, a, deg);
      },
      // Its far end forward (+z) by deg; negative, back (a knee bending).
      swing: (key, deg) => rotate(key, swingAxis(byKey.get(key)?.dir), deg),
      // Its far end out to its side (or up, for an arm held out); negative, in.
      lift: (key, deg) => rotate(key, liftAxis(byKey.get(key)), deg),
      // Turned about itself.
      twist: (key, deg) =>
        rotate(
          key,
          new Vector3(...(byKey.get(key)?.dir || [0, 1, 0])).normalize(),
          deg,
        ),
      move(key, x = 0, y = 0, z = 0) {
        of(key).m.add(new Vector3(x, y, z));
        return s;
      },
      size(key, k = 1) {
        of(key).s *= k;
        return s;
      },
    };
    fn(t, s);
    for (const [target, p] of pose) {
      if (!used.has(target))
        used.set(target, {
          q: new Float32Array(frames * 4),
          p: new Float32Array(frames * 3),
          s: new Float32Array(frames * 3),
          moved: false,
          sized: false,
          turned: false,
        });
      const u = used.get(target);
      const P = new THREE.Quaternion(...target.parentQ);
      const L = new THREE.Quaternion(...target.q);
      const local = P.clone().invert().multiply(p.r).multiply(P).multiply(L);
      local.toArray(u.q, k * 4);
      const off = p.m
        .clone()
        .divideScalar(target.parentS || 1)
        .applyQuaternion(P.clone().invert());
      new Vector3(...target.p).add(off).toArray(u.p, k * 3);
      new Vector3(...target.s).multiplyScalar(p.s).toArray(u.s, k * 3);
      u.turned ||= p.r.w < 0.999999;
      u.moved ||= p.m.lengthSq() > 0;
      u.sized ||= p.s !== 1;
    }
    // A target posed in some frames but not this one stays at rest here.
    for (const [target, u] of used)
      if (!pose.has(target)) {
        u.q.set(target.q, k * 4);
        u.p.set(target.p, k * 3);
        u.s.set(target.s, k * 3);
      }
  }
  const tracks = [];
  for (const [target, u] of used) {
    if (u.turned)
      tracks.push({
        node: target.track,
        path: 'quaternion',
        times,
        values: u.q,
      });
    if (u.moved)
      tracks.push({ node: target.track, path: 'position', times, values: u.p });
    if (u.sized)
      tracks.push({ node: target.track, path: 'scale', times, values: u.s });
  }
  if (!tracks.length) throw new Error('The motion moved nothing.');
  return { tracks };
}

const TASKS = { build, shape, paint, part: pick, animate };
self.onmessage = ({ data }) => {
  const { id, task, input } = data;
  try {
    const run = TASKS[task];
    if (!run) throw new Error(`Unknown task ${task}.`);
    const out = run(input);
    const moved = [];
    const walk = (v) => {
      if (!v || typeof v !== 'object') return;
      if (ArrayBuffer.isView(v)) moved.push(v.buffer);
      else for (const x of Object.values(v)) walk(x);
    };
    walk(out);
    self.postMessage({ id, ok: true, out }, [...new Set(moved)]);
  } catch (e) {
    self.postMessage({
      id,
      ok: false,
      error: String(e?.message || e).slice(0, 600),
    });
  }
};
