/* Text parts' letters, and their animations (textKinds.js) played. A text
   is one mesh, its letters merged, everywhere it's kept and sent; while
   its animation plays, the part draws nothing itself and a mesh a letter
   stands in for it (each made again from the outlines its animation keeps,
   so it plays without the font: in the editor, Preview, renders, its page
   and its code), moved, sized and faded on its own, swapped for another
   glyph (a scramble, a count), cut along its line (a rise) or softened by
   faint copies around it (a blur). Once it's in, the part draws itself
   again. The letters are no part of the model: never saved, never given
   an id (scene.js ensureIds), never listed. */

import {
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  Mesh,
  Plane,
  ShapeGeometry,
  Vector3,
} from 'three';
import { Font } from 'three/addons/loaders/FontLoader.js';
import {
  mergeVertices,
  toCreasedNormals,
} from 'three/addons/utils/BufferGeometryUtils.js';
import {
  numbersIn,
  ranksOf,
  SCRAMBLE_GLYPHS,
  textLength,
  textsOf,
  unitAt,
  unitsOf,
  writeNumber,
} from './textKinds.js';

// Faces meeting at less than this read as one smooth surface.
const CREASE = (40 * Math.PI) / 180;
// A layer nothing draws: the part's own mesh, while its letters stand in.
const AWAY = 31;
// Where a blur's faint copies sit around a letter.
const AROUND = Array.from({ length: 8 }, (_, i) => [
  Math.cos((i * Math.PI) / 4),
  Math.sin((i * Math.PI) / 4),
]);

/** Only the attributes every mesh in the scene shares (positions, normals,
    UVs), so shapes merge, export and combine cleanly; triangles one by one
    when `flat`, else as they were. */
export function plainGeometry(g, flat = false) {
  const out = new BufferGeometry();
  const src = flat && g.index ? g.toNonIndexed() : g;
  out.setAttribute('position', src.getAttribute('position'));
  if (src.getAttribute('normal'))
    out.setAttribute('normal', src.getAttribute('normal'));
  out.setAttribute(
    'uv',
    src.getAttribute('uv') ||
      new BufferAttribute(
        new Float32Array(src.getAttribute('position').count * 2),
        2,
      ),
  );
  if (src.index) out.setIndex(src.index);
  return out;
}
/** Normals smooth across small angles, sharp across large ones, and the
    points faces share shared again (a smaller file). */
export const creasedGeometry = (g) =>
  mergeVertices(plainGeometry(toCreasedNormals(g, CREASE)));

/** How deep a text's rounded edge goes, at its settings `p`. */
export const textBevel = (p) => p.round * Math.min(p.depth / 2, p.size * 0.06);

/** Glyph `ch` of font `font` (three's) at settings `p` ({ size, depth,
    round }): its letter with its pen at the origin, on its baseline,
    pushed out `depth` (flat at 0); triangles one by one (creased once
    they're together), or null when it draws nothing. */
export function glyphGeometry(font, ch, p) {
  const shapes = font.generateShapes(ch, p.size);
  if (!shapes.length) return null;
  if (p.depth <= 0) return plainGeometry(new ShapeGeometry(shapes, 8), true);
  const b = textBevel(p);
  const g = new ExtrudeGeometry(shapes, {
    depth: Math.max(1e-4, p.depth - 2 * b),
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b * 0.7,
    bevelOffset: -b * 0.7,
    bevelSegments: b > 0 ? 4 : 0,
    curveSegments: 8,
  });
  return plainGeometry(g, true);
}

/** Text settings `p` laid out in font `font`: { letters: [[ch, x, y,
    word, line, ha]] (each letter's pen on its baseline, spaces and what
    draws nothing left out, its advance `ha`), geos (each glyph's
    geometry by its character) }. Lines `leading` letters apart, letters
    `spacing` of a letter further apart than the font sets them, each line
    placed by the ink it draws as `align` says. */
export function layoutText(font, p) {
  const scale = p.size / font.data.resolution;
  const lead = p.size * (p.leading ?? 1.25);
  const gap = p.size * (p.spacing ?? 0);
  const geos = new Map();
  const geo = (ch) => {
    if (!geos.has(ch)) {
      const g = glyphGeometry(font, ch, p);
      g?.computeBoundingBox();
      geos.set(ch, g);
    }
    return geos.get(ch);
  };
  const letters = [];
  let word = 0;
  String(p.text || ' ')
    .split('\n')
    .forEach((line, li) => {
      const row = [];
      let pen = 0;
      let spaced = true;
      for (const ch of Array.from(line)) {
        const ha =
          (font.data.glyphs[ch] || font.data.glyphs['?'])?.ha * scale || 0;
        if (/\s/.test(ch)) {
          if (!spaced) word++;
          spaced = true;
        } else {
          spaced = false;
          if (geo(ch)) row.push([ch, pen, -li * lead, word, li, ha]);
        }
        pen += ha + gap;
      }
      word++;
      if (!row.length) return;
      let lo = Infinity;
      let hi = -Infinity;
      for (const l of row) {
        const bb = geo(l[0]).boundingBox;
        lo = Math.min(lo, l[1] + bb.min.x);
        hi = Math.max(hi, l[1] + bb.max.x);
      }
      const dx =
        p.align === 'left' ? -lo : p.align === 'right' ? -hi : -(lo + hi) / 2;
      for (const l of row) {
        l[1] += dx;
        letters.push(l);
      }
    });
  return { letters, geos };
}

/* What a text's data makes: its font (just the glyphs it keeps), each
   glyph's geometry, and its letters. Made once a data. */
const madeOf = new WeakMap();
function made(data) {
  let m = madeOf.get(data);
  if (m) return m;
  // Copies: three's Font keeps each outline it reads on the glyph.
  const glyphs = Object.fromEntries(
    Object.entries(data.font?.glyphs || {}).map(([k, g]) => [
      k,
      { ha: g.ha, o: g.o },
    ]),
  );
  const font = new Font({
    glyphs,
    resolution: data.font?.resolution || 1000,
    boundingBox: { yMin: 0, yMax: 0 },
    underlineThickness: 0,
    familyName: 'its font',
  });
  const p = { size: data.size, depth: data.depth, round: data.round };
  const scale = p.size / font.data.resolution;
  const geos = new Map();
  const geo = (ch) => {
    if (!geos.has(ch)) {
      const raw = glyphs[ch] ? glyphGeometry(font, ch, p) : null;
      const g = raw && creasedGeometry(raw);
      g?.computeBoundingBox();
      geos.set(ch, g);
    }
    return geos.get(ch);
  };
  const letters = (data.letters || []).map(([ch, x, y, word, line, ha]) => ({
    ch,
    x,
    y,
    word,
    line,
    ha,
    g: geo(ch),
  }));
  const own = [...new Set(letters.map((l) => l.ch))];
  m = {
    letters,
    geo,
    z: data.shift?.[2] || 0,
    advance: (ch) => (glyphs[ch]?.ha || 0) * scale,
    // What a scramble flickers through: its own letters and a few more.
    scramble: [...new Set([...own, ...SCRAMBLE_GLYPHS])].filter(
      (ch) => glyphs[ch] && geo(ch),
    ),
  };
  madeOf.set(data, m);
  return m;
}

/** How animation `a` lays its letters out (its units, their turns, where
    each unit's middle is, each line's foot), made once an animation. */
const plans = new WeakMap();
function planOf(a, m) {
  let plan = plans.get(a);
  if (plan) return plan;
  const { unit, count } = unitsOf(
    m.letters.map((l) => [l.ch, l.x, l.y, l.word, l.line, l.ha]),
    a.by,
  );
  const ranks = ranksOf(count, a.order);
  const boxes = Array.from({ length: count }, () => [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ]);
  const feet = new Map();
  m.letters.forEach((l, i) => {
    if (!l.g) return;
    const bb = l.g.boundingBox;
    const b = boxes[unit[i]];
    b[0] = Math.min(b[0], l.x + bb.min.x);
    b[1] = Math.min(b[1], l.y + bb.min.y);
    b[2] = Math.max(b[2], l.x + bb.max.x);
    b[3] = Math.max(b[3], l.y + bb.max.y);
    feet.set(l.line, Math.min(feet.get(l.line) ?? Infinity, l.y + bb.min.y));
  });
  plan = {
    unit,
    ranks,
    length: textLength(a, count),
    middles: boxes.map(
      (b) => new Vector3((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 0),
    ),
    feet,
    numbers: a.style === 'count' ? numbersIn(m.letters.map((l) => l.ch)) : [],
  };
  plans.set(a, plan);
  return plan;
}

const hash = (a, b) => {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const v3 = new Vector3();
const moved = new Vector3();
const local = new Plane();

/** What letter `i` of a text shows `t` seconds into animation `a` (as it
    comes in): { ch (its glyph), dx, dy (moved, part units), k (size),
    alpha, blur (0–1), cut (a rise's line foot, or null) }. */
function letterAt(a, m, plan, i, t) {
  const l = m.letters[i];
  const s = a.data.size;
  const { p, e } = unitAt(a, plan.ranks[plan.unit[i]], t);
  const out = { ch: l.ch, dx: 0, dy: 0, k: 1, alpha: 1, blur: 0, cut: null };
  switch (a.style) {
    case 'type':
      out.alpha = p > 0 ? 1 : 0;
      break;
    case 'fade':
      out.alpha = e;
      out.dy = -(1 - e) * 0.4 * s;
      break;
    case 'rise':
      out.dy = -(1 - e) * s * (a.data.leading ?? 1.25);
      out.cut = plan.feet.get(l.line) ?? null;
      out.alpha = p > 0 ? 1 : 0;
      break;
    case 'pop':
      out.k = Math.max(1e-4, e);
      out.alpha = Math.min(1, p * 4);
      break;
    case 'wave':
      out.dy = Math.sin(Math.PI * Math.min(1, Math.max(0, e))) * 0.45 * s;
      break;
    case 'blur':
      out.alpha = Math.min(1, Math.max(0, e));
      out.k = 1 + 0.3 * (1 - e);
      out.blur = 1 - Math.min(1, Math.max(0, e));
      break;
    case 'scramble':
      out.alpha = p > 0 ? 1 : 0;
      if (p > 0 && p < 1 && m.scramble.length)
        out.ch = m.scramble[hash(i, Math.floor(t * 18)) % m.scramble.length];
      break;
    case 'count': {
      const n = plan.numbers.find((x) => i >= x.start && i <= x.end);
      if (!n) break;
      const { e: k } = unitAt(a, 0, t);
      if (k >= 1) break;
      const from = finite(a.from) ? a.from : 0;
      const shown = writeNumber(from + (n.value - from) * k, n);
      // Right-aligned on its own places: the ones stay put.
      const at = shown.length - (n.end - n.start + 1) + (i - n.start);
      if (at < 0) out.alpha = 0;
      else out.ch = shown[at];
      break;
    }
  }
  return out;
}

/** A player for model `root`'s text animations (fil.texts): set(id, t,
    mode) shows text `id` `t` seconds into its animation (mode 'in', or
    'out': played backward), as a timeline asks; play(id, mode, { rest })
    plays it from where it is (`rest`: drawn as itself again once it's
    done, as the editor's Play does); start() plays those that play as the
    scene opens and hides those that wait; tick(seconds) each frame;
    rest() draws every text as itself again (returning what shows them as
    they were: atRest); stop() rests them all and forgets. */
export function createTexts(root) {
  const states = new Map();
  let anims = {};
  let animsRaw = null;
  const animOf = (id) => {
    const raw = root.userData?.fil?.texts;
    if (raw !== animsRaw) {
      animsRaw = raw;
      anims = textsOf(root);
    }
    return anims[id] || null;
  };
  const partOf = (id) => {
    let hit = null;
    root.traverse(
      (o) =>
        (hit ||=
          o.userData?.fid === id && o.isMesh && o.userData.shape === 'text'
            ? o
            : null),
    );
    return hit;
  };
  /** Text `id`'s state: { id, o, a, m, plan, k (seconds in, as it comes
      in), dir, playing, loop, rest, meshes, ghosts, mask }, made as its
      animation is now (another animation: made again). */
  const stateOf = (id) => {
    const a = animOf(id);
    let st = states.get(id);
    if (st && st.a !== a) {
      hide(st);
      states.delete(id);
      st = null;
    }
    if (st) return st;
    if (!a?.data?.letters?.length) return null;
    const o = partOf(id);
    if (!o) return null;
    const m = made(a.data);
    st = {
      id,
      o,
      a,
      m,
      plan: planOf(a, m),
      k: 0,
      dir: 1,
      playing: false,
      rest: false,
      meshes: null,
      ghosts: null,
      mask: null,
    };
    states.set(id, st);
    return st;
  };
  const material = (o) =>
    Array.isArray(o.material) ? o.material[0] : o.material;
  /** Text `st`'s letters in its part's place, the part drawing nothing. */
  const show = (st) => {
    if (st.meshes && st.meshes[0]?.parent === st.o) return;
    const src = material(st.o);
    if (!st.meshes) {
      st.meshes = st.m.letters.map((l) => {
        const mesh = new Mesh(l.g, src.clone());
        mesh.userData.letterOf = st.id;
        mesh.material.transparent = true;
        return mesh;
      });
      if (st.a.style === 'blur')
        st.ghosts = st.meshes.map((lm) => {
          const mat = src.clone();
          mat.transparent = true;
          mat.depthWrite = false;
          return AROUND.map(() => {
            const g = new Mesh(lm.geometry, mat);
            g.userData.letterOf = st.id;
            g.castShadow = false;
            return g;
          });
        });
    }
    for (const mesh of st.meshes) {
      mesh.castShadow = st.o.castShadow;
      mesh.receiveShadow = st.o.receiveShadow;
      st.o.add(mesh);
    }
    for (const list of st.ghosts || []) for (const g of list) st.o.add(g);
    st.mask = st.o.layers.mask;
    st.o.layers.set(AWAY);
  };
  /** Text `st` drawn as itself again. */
  const hide = (st) => {
    if (!st.meshes || st.meshes[0]?.parent !== st.o) return;
    for (const mesh of st.meshes) st.o.remove(mesh);
    for (const list of st.ghosts || []) for (const g of list) st.o.remove(g);
    if (st.mask !== null) st.o.layers.mask = st.mask;
    st.mask = null;
  };
  /** Text `st` as it is `st.k` seconds in. */
  const draw = (st) => {
    const { a, m, plan, o } = st;
    // In: as itself.
    if (st.k >= plan.length - 1e-4 && !st.loop) {
      hide(st);
      return;
    }
    show(st);
    const src = material(o);
    o.updateWorldMatrix(true, false);
    // A pivot moved (pivot.js) moved its mesh from its middle, and its
    // letters with it.
    const off =
      o.userData?.pivot && o.geometry
        ? (
            o.geometry.boundingBox ||
            (o.geometry.computeBoundingBox(), o.geometry.boundingBox)
          ).getCenter(moved)
        : moved.set(0, 0, 0);
    m.letters.forEach((l, i) => {
      const mesh = st.meshes[i];
      if (!l.g) {
        mesh.visible = false;
        return;
      }
      const at = letterAt(a, m, plan, i, st.k);
      const g = at.ch === l.ch ? l.g : m.geo(at.ch);
      const mat = mesh.material;
      mat.color?.copy(src.color);
      mat.emissive?.copy(src.emissive);
      if (src.emissiveIntensity !== undefined)
        mat.emissiveIntensity = src.emissiveIntensity;
      const alpha = Math.min(1, Math.max(0, at.alpha));
      mesh.visible = alpha > 1e-3 && !!g;
      if (!mesh.visible) {
        for (const gh of st.ghosts?.[i] || []) gh.visible = false;
        return;
      }
      mesh.geometry = g;
      // Another glyph sits in the middle of this one's place.
      const ox = g === l.g ? 0 : (l.ha - m.advance(at.ch)) / 2;
      const mid = plan.middles[plan.unit[i]];
      v3.set(l.x + ox, l.y, m.z)
        .sub(mid)
        .multiplyScalar(at.k)
        .add(mid);
      mesh.position.set(
        v3.x + at.dx + off.x,
        v3.y + at.dy + off.y,
        v3.z + off.z,
      );
      mesh.scale.setScalar(at.k);
      mat.opacity = src.opacity * alpha * (1 - 0.8 * at.blur);
      if (at.cut !== null) {
        mat.clippingPlanes ||= [new Plane()];
        local.set(v3.set(0, 1, 0), -at.cut - off.y);
        mat.clippingPlanes[0].copy(local).applyMatrix4(o.matrixWorld);
      } else if (mat.clippingPlanes) mat.clippingPlanes = null;
      const ghosts = st.ghosts?.[i];
      if (ghosts) {
        const r = at.blur * 0.12 * a.data.size;
        ghosts.forEach((gh, j) => {
          gh.visible = at.blur > 0.01;
          if (!gh.visible) return;
          gh.geometry = g;
          gh.position.set(
            mesh.position.x + AROUND[j][0] * r,
            mesh.position.y + AROUND[j][1] * r,
            mesh.position.z,
          );
          gh.scale.copy(mesh.scale);
          gh.material.color?.copy(src.color);
          gh.material.opacity = src.opacity * alpha * 0.22 * at.blur;
        });
      }
    });
  };
  const ended = (st) => {
    st.playing = false;
    if (st.rest) {
      hide(st);
      states.delete(st.id);
    }
  };
  return {
    /** Text `id` `t` seconds into its animation as it comes in (`mode`
        'out': as it goes, backward); null `t`: as itself. */
    set(id, t, mode = 'in') {
      const st = stateOf(id);
      if (!st) return;
      st.playing = false;
      st.loop = false;
      if (!finite(t)) {
        st.k = st.plan.length;
        hide(st);
        return;
      }
      const L = st.plan.length;
      const x = Math.min(L, Math.max(0, t));
      st.k = mode === 'out' ? L - x : x;
      draw(st);
    },
    /** Text `id` played in (or out) from where it is: from its start once
        it's in (or, out, once it's gone). */
    play(id, mode = 'in', { rest = false } = {}) {
      const st = stateOf(id);
      if (!st) return;
      const L = st.plan.length;
      st.dir = mode === 'out' ? -1 : 1;
      if (st.dir > 0 && st.k >= L - 1e-4) st.k = 0;
      if (st.dir < 0 && st.k <= 1e-4) st.k = L;
      st.loop = st.a.loop && st.dir > 0;
      st.rest = rest;
      st.playing = true;
      draw(st);
    },
    /** Those that play as the scene opens, from their start; those that
        wait, hidden till they're played. */
    start() {
      for (const [id, a] of Object.entries(textsOf(root))) {
        const st = stateOf(id);
        if (!st) continue;
        st.k = 0;
        st.playing = false;
        if (a.play === 'start') this.play(id, 'in');
        else draw(st);
      }
    },
    /** Every text that plays as the scene opens `t` seconds in (a
        render's frame: a loop goes round again), those that wait hidden. */
    startAt(t) {
      for (const [id, a] of Object.entries(textsOf(root))) {
        if (a.play !== 'start') {
          this.set(id, 0);
          continue;
        }
        const st = stateOf(id);
        if (!st) continue;
        const L = Math.max(1e-3, st.plan.length);
        st.playing = false;
        st.loop = a.loop;
        st.k = a.loop ? t % L : Math.min(L, t);
        draw(st);
      }
    },
    tick(dt) {
      for (const st of [...states.values()]) {
        if (!st.playing) continue;
        if (stateOf(st.id) !== st) continue;
        const L = st.plan.length;
        st.k += st.dir * dt;
        if (st.dir > 0 && st.k >= L) {
          if (st.loop) st.k %= Math.max(1e-3, L);
          else {
            st.k = L;
            draw(st);
            ended(st);
            continue;
          }
        } else if (st.dir < 0 && st.k <= 0) {
          st.k = 0;
          draw(st);
          ended(st);
          continue;
        }
        draw(st);
      }
    },
    /** Whether any text is playing now. */
    get playing() {
      return [...states.values()].some((st) => st.playing);
    },
    /** Whether text `id` is playing now. */
    plays: (id) => !!states.get(id)?.playing,
    /** Every text drawn as itself; returns what puts them back. */
    rest() {
      const shown = [...states.values()].filter(
        (st) => st.meshes && st.meshes[0]?.parent === st.o,
      );
      for (const st of shown) hide(st);
      return () => {
        for (const st of shown) if (states.get(st.id) === st) draw(st);
      };
    },
    /** Text `id` (or every text) as itself, forgotten. */
    stop(id = null) {
      for (const st of [...states.values()]) {
        if (id && st.id !== id) continue;
        hide(st);
        states.delete(st.id);
      }
    },
  };
}
