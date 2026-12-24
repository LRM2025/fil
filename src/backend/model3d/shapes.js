/* The shapes' geometry from their settings (shapeKinds.js): each centred
   on its own box, so the gizmo and a change of size keep it where it is.

   Turned shapes (cylinder, cone, pyramid, tube, polygon) and stars are an
   outline drawn flat and pushed up: a regular polygon, a sector of one, a
   ring, or a star, rounded at its edges by a bevel, narrowed toward its top
   by `top`, then given normals that stay smooth across small angles and
   sharp across large ones (a 64-sided cylinder reads round, a hexagon's
   faces stay flat). Text is a font's letters, set one by one (letter
   spacing, line height; textAnim.js layoutText) and pushed out the same
   way, or left flat; a drawing (SVG) its filled shapes, and its strokes
   as flat bands pushed out, one mesh a colour.

   Fonts are the workspace's own (TrueType, OpenType or WOFF), Google's
   from Fontsource (as TTF, on jsDelivr) or this computer's, kept here once
   loaded: making a text shape needs its font loaded first (loadFont), as
   applyOp is sync. A text keeps its letters' shapes, so it shows on any
   computer; only changing it needs the font. */
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TorusKnotGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  normalShapeParams,
  paramsFromSize,
  SHAPE_KINDS,
} from './shapeKinds.js';
import { creasedGeometry, layoutText, plainGeometry } from './textAnim.js';
import { DIGITS, SCRAMBLE_GLYPHS } from './textKinds.js';

const TAU = Math.PI * 2;

const fail = (message) => Object.assign(new Error(message), { op: true });

/** `g` centred on its own box. */
function centred(g) {
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(g.boundingBox.min.clone());
  g.translate(-c.x, -c.y, -c.z);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// (Shared with the text's letters, textAnim.js.)
const plain = plainGeometry;
const creased = creasedGeometry;

/** An outline pushed up `height` along y from flat (x, -z), rounded by
    `bevel` at its top and bottom edges and narrowed to `top` of its width
    at the top. */
function pushedUp(shapes, height, bevel, top = 1) {
  const b = Math.max(0, Math.min(bevel, height / 2 - 1e-4));
  const g = new ExtrudeGeometry(shapes, {
    depth: Math.max(1e-4, height - 2 * b),
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: b > 0 ? 6 : 0,
    curveSegments: 12,
    steps: 1,
  });
  const p = g.attributes.position;
  const z0 = -b;
  const core = Math.max(1e-4, height - 2 * b);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Narrowed along its wall; the rounded rims keep their end's width.
    const s =
      top === 1 ? 1 : 1 + (top - 1) * Math.min(1, Math.max(0, z / core));
    // A turn of -90° about x: up is the push, the outline lies flat.
    p.setXYZ(i, x * s, z - z0 - height / 2, -y * s);
  }
  return creased(g);
}

/** A regular polygon of `n` corners `r` from the middle, over `sweep`
    radians (a whole turn when it's TAU), flat side to the front. */
function ring(n, r, sweep = TAU, start = -Math.PI / 2 + Math.PI / n) {
  const whole = sweep >= TAU - 1e-6;
  const steps = whole ? n : Math.max(1, Math.ceil((n * sweep) / TAU));
  const pts = [];
  for (let i = 0; i < (whole ? steps : steps + 1); i++) {
    const a = start + (sweep * i) / steps;
    pts.push(new Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  return pts;
}

/** A turned shape's outline: a polygon, its sector, with a hole when
    hollow. */
function turnedShape(p) {
  const r = turnedRadius(p);
  const sweep = (p.sweep / 360) * TAU;
  const whole = sweep >= TAU - 1e-6;
  const outer = ring(p.sides, r, sweep, whole ? undefined : 0);
  const inner =
    p.hollow > 0
      ? ring(p.sides, r * p.hollow, sweep, whole ? undefined : 0)
      : null;
  let s;
  if (whole) {
    s = new Shape(outer);
    if (inner) s.holes.push(new Path(inner.reverse()));
  } else
    s = new Shape(
      inner ? [...outer, ...inner.reverse()] : [new Vector2(0, 0), ...outer],
    );
  return s;
}

/** A turned shape's corners' distance from its middle: its whole outline
    (swept all the way round) as wide or deep as its diameter, so a
    pyramid of size 1 stands on a square 1 across. */
function turnedRadius(p) {
  const pts = ring(p.sides, 1);
  const w = Math.max(...pts.map((v) => v.x)) - Math.min(...pts.map((v) => v.x));
  const d = Math.max(...pts.map((v) => v.y)) - Math.min(...pts.map((v) => v.y));
  return p.diameter / Math.max(w, d);
}

/** How round a turned shape's edges may get: half its height, or its
    wall, or what its corners leave. */
function bevelFor(p, r) {
  const wall =
    p.hollow > 0 ? (r * (1 - p.hollow)) / 2 : r * Math.cos(Math.PI / p.sides);
  const sweep = p.sweep < 360 ? r * 0.35 : Infinity;
  return p.round * 0.98 * Math.min(p.height / 2, wall, sweep);
}

function starShape(p) {
  const r = p.diameter / 2;
  const pts = [];
  for (let i = 0; i < p.points * 2; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / p.points;
    const d = i % 2 ? r * p.inner : r;
    pts.push(new Vector2(Math.cos(a) * d, -Math.sin(a) * d));
  }
  return new Shape(pts);
}

function roundedRect(w, d, r) {
  const s = new Shape();
  const x = -w / 2;
  const y = -d / 2;
  r = Math.min(r, w / 2, d / 2);
  if (r <= 1e-6) {
    s.moveTo(x, y)
      .lineTo(x + w, y)
      .lineTo(x + w, y + d)
      .lineTo(x, y + d)
      .lineTo(x, y);
    return s;
  }
  s.moveTo(x + r, y)
    .lineTo(x + w - r, y)
    .quadraticCurveTo(x + w, y, x + w, y + r)
    .lineTo(x + w, y + d - r)
    .quadraticCurveTo(x + w, y + d, x + w - r, y + d)
    .lineTo(x + r, y + d)
    .quadraticCurveTo(x, y + d, x, y + d - r)
    .lineTo(x, y + r)
    .quadraticCurveTo(x, y, x + r, y);
  return s;
}

/* Fonts. */

const fonts = new Map();
const fontKey = (name, weight) => `${name}|${weight}`;
/** A font's Fontsource address (Google Fonts' families by their names). */
const fontUrl = (name, weight) =>
  `https://cdn.jsdelivr.net/fontsource/fonts/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@latest/latin-${weight}-normal.ttf`;
const WEIGHT_WORDS = [
  [/thin|hairline/i, 100],
  [/extra ?light|ultra ?light/i, 200],
  [/light/i, 300],
  [/medium/i, 500],
  [/semi ?bold|demi ?bold/i, 600],
  [/extra ?bold|ultra ?bold|heavy/i, 800],
  [/black/i, 900],
  [/bold/i, 700],
];
const weightOfStyle = (style) =>
  WEIGHT_WORDS.find(([re]) => re.test(style || ''))?.[1] || 400;
/** The face of `faces` ({ weight, italic, … }) nearest `weight`, upright first. */
const nearestFace = (faces, weight) =>
  [...faces].sort(
    (a, b) =>
      !!a.italic - !!b.italic ||
      Math.abs(a.weight - weight) - Math.abs(b.weight - weight),
  )[0] || null;
/** A font file's bytes as three's Font (TrueType, OpenType or WOFF; not WOFF2). */
async function fontOfBytes(buf, name) {
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) === 'wOF2')
    throw new Error(
      `3D letters can’t be made from ${name}’s WOFF2 file yet: add its .ttf or .otf to the workspace.`,
    );
  const [{ TTFLoader }, { Font }] = await Promise.all([
    import('three/addons/loaders/TTFLoader.js'),
    import('three/addons/loaders/FontLoader.js'),
  ]);
  try {
    return new Font(new TTFLoader().parse(buf));
  } catch {
    throw new Error(`${name} couldn’t be read to make 3D letters.`);
  }
}
/** The workspace's own font `name` (workspaceFonts.js), or this
    computer's, at the face nearest `weight`: { font, weight }, or null
    when neither has it. */
async function ownFont(name, weight) {
  let rows = [];
  try {
    rows = (await import('../workspaceFonts.js')).workspaceFaces(name);
  } catch {
    /* no studio here (tests) */
  }
  if (rows.length) {
    const faces = rows.map((r) => ({
      ...r,
      weight:
        weight >= r.weight_min && weight <= r.weight_max
          ? weight
          : r.weight_min,
    }));
    const f = nearestFace(faces, weight);
    const res = await fetch(f.url).catch(() => null);
    if (!res?.ok) throw new Error(`Couldn’t load the font ${name}.`);
    return {
      font: await fontOfBytes(await res.arrayBuffer(), name),
      weight: f.weight,
    };
  }
  if (
    typeof window === 'undefined' ||
    typeof window.queryLocalFonts !== 'function'
  )
    return null;
  const local = await window.queryLocalFonts().catch(() => []);
  const faces = local
    .filter((f) => f.family === name)
    .map((f) => ({
      f,
      weight: weightOfStyle(f.style),
      italic: /italic|oblique/i.test(f.style),
    }));
  const f = nearestFace(faces, weight);
  if (!f) return null;
  return {
    font: await fontOfBytes(await (await f.f.blob()).arrayBuffer(), name),
    weight: f.weight,
  };
}
/** The font `name` at `weight` (or the nearest weight it has), loaded
    once: one of the workspace's own fonts, a Google font, or one on this
    computer; resolves to the weight it has. */
export async function loadFont(name, weight = 400) {
  if (fonts.has(fontKey(name, weight))) return weight;
  const own = await ownFont(name, weight).catch((e) => {
    if (/WOFF2|couldn’t be read/.test(e.message)) throw e;
    return null;
  });
  if (own) {
    fonts.set(fontKey(name, own.weight), own.font);
    fonts.set(fontKey(name, weight), own.font);
    return own.weight;
  }
  const tries = [
    weight,
    ...[400, 700, 500, 600, 300, 800, 900, 200, 100].filter(
      (w) => w !== weight,
    ),
  ];
  for (const w of tries) {
    if (fonts.has(fontKey(name, w))) {
      fonts.set(fontKey(name, weight), fonts.get(fontKey(name, w)));
      return w;
    }
    const res = await fetch(fontUrl(name, w)).catch(() => null);
    if (!res?.ok) continue;
    const font = await fontOfBytes(await res.arrayBuffer(), name);
    fonts.set(fontKey(name, w), font);
    fonts.set(fontKey(name, weight), font);
    return w;
  }
  throw new Error(`Couldn’t load the font ${name}.`);
}
export const fontLoaded = (name, weight) => fonts.has(fontKey(name, weight));
/** Whether text settings `p`'s font is here to make its letters with. */
export const hasFont = (p) => !!fonts.get(fontKey(p.font, p.weight));

const fontFor = (p) => {
  const font = fonts.get(fontKey(p.font, p.weight));
  if (!font) throw fail(`The font ${p.font} isn’t loaded.`);
  return font;
};
/** The letters of text settings `p` merged (centred by shapeGeometry). */
function textGeometry(p, font = null) {
  const { letters, geos } = layoutText(font || fontFor(p), p);
  if (!letters.length)
    return plain(
      new BoxGeometry(p.size * 0.2, p.size, Math.max(p.depth, 1e-3)),
    );
  return creased(
    mergeGeometries(
      letters.map(([ch, x, y]) => geos.get(ch).clone().translate(x, y, 0)),
    ),
  );
}
const r5 = (v) => Math.round(v * 1e5) / 1e5;
/** Text settings `p` as one string: a text animation's letters are made
    again only once it changes (so it changes without the font). */
export const textKey = (p) =>
  JSON.stringify(
    [
      'text',
      'font',
      'weight',
      'size',
      'depth',
      'round',
      'spacing',
      'leading',
      'align',
    ].map((k) => p[k]),
  );
/** What a text animation keeps of text settings `p` (textKinds.js
    `data`): each letter where it sits in its part (as shapeGeometry
    centres them), its word and line, and the outline of every glyph it
    uses and a scramble or a count could swap in, so its letters can be
    made again without the font (and `more`, characters it might show:
    liveTextData). Its font must be loaded, or `given` (three's Font). */
export function textData(p, more = '', given = null) {
  const font = given || fontFor(p);
  const { letters, geos } = layoutText(font, p);
  // Where shapeGeometry's centring moves them.
  const box = new Box3();
  for (const [ch, x, y] of letters) {
    const bb = geos.get(ch).boundingBox;
    box.union(
      new Box3(
        bb.min.clone().add(new Vector3(x, y, 0)),
        bb.max.clone().add(new Vector3(x, y, 0)),
      ),
    );
  }
  const mid = box.isEmpty() ? new Vector3() : box.getCenter(new Vector3());
  const glyphs = {};
  for (const ch of new Set([
    ...letters.map((l) => l[0]),
    ...SCRAMBLE_GLYPHS,
    ...DIGITS,
    ',',
    '.',
    '-',
    ...more,
  ])) {
    const g =
      font.data.glyphs[ch] ||
      (letters.some((l) => l[0] === ch) ? font.data.glyphs['?'] : null);
    if (g?.o !== undefined) glyphs[ch] = { ha: g.ha, o: g.o };
  }
  return {
    key: textKey(p),
    size: p.size,
    depth: p.depth,
    round: p.round,
    leading: p.leading,
    shift: [-mid.x, -mid.y, -mid.z].map(r5),
    letters: letters.map(([ch, x, y, word, line, ha]) => [
      ch,
      r5(x - mid.x),
      r5(y - mid.y),
      word,
      line,
      r5(ha),
    ]),
    font: { resolution: font.data.resolution, glyphs },
  };
}

// What a text showing variables might show: every printable character.
const PRINTABLE = Array.from({ length: 95 }, (_, i) =>
  String.fromCharCode(32 + i),
).join('');
/** What a text showing variables keeps ({score} in its words, logic.js):
    its letters (textData) with the outline of every printable glyph, so
    its words can be made again with any value without the font
    (liveText.js), and its words, spacing and alignment as set. */
export function liveTextData(p, font = null) {
  return {
    ...textData(p, PRINTABLE, font),
    text: String(p.text || ''),
    spacing: p.spacing ?? 0,
    align: p.align || 'center',
  };
}

/* Drawings (SVG). */

/** A flat band (a stroke's triangles) pushed out `depth`: the band at
    front and back, and a wall along its outline. */
function pushedFlat(flat, depth) {
  const src = flat.index ? flat.toNonIndexed() : flat;
  const p = src.getAttribute('position');
  const out = [];
  const edges = new Map();
  const key = (a, b) => `${a.toFixed(5)},${b.toFixed(5)}`;
  for (let i = 0; i < p.count; i += 3) {
    const t = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k)]);
    // Each turned counter-clockwise (a stroke's joins and caps come either
    // way), so its front faces out and its outline's walls face away.
    if (
      (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) -
        (t[2][0] - t[0][0]) * (t[1][1] - t[0][1]) <
      0
    )
      [t[1], t[2]] = [t[2], t[1]];
    // Front and back, each facing out.
    out.push(...t[0], depth / 2, ...t[1], depth / 2, ...t[2], depth / 2);
    out.push(...t[0], -depth / 2, ...t[2], -depth / 2, ...t[1], -depth / 2);
    for (let k = 0; k < 3; k++) {
      const a = t[k];
      const b = t[(k + 1) % 3];
      const ka = key(...a);
      const kb = key(...b);
      const back = `${kb}|${ka}`;
      if (edges.has(back)) edges.delete(back);
      else edges.set(`${ka}|${kb}`, [a, b]);
    }
  }
  // The outline: edges only one triangle has.
  for (const [a, b] of edges.values())
    out.push(
      a[0],
      a[1],
      depth / 2,
      a[0],
      a[1],
      -depth / 2,
      b[0],
      b[1],
      depth / 2,
      b[0],
      b[1],
      depth / 2,
      a[0],
      a[1],
      -depth / 2,
      b[0],
      b[1],
      -depth / 2,
    );
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
  g.computeVertexNormals();
  return plain(g, true);
}

const colourOf = (v) => {
  if (!v || v === 'none' || v === 'transparent' || /^url\(/.test(v))
    return null;
  try {
    return '#' + new Color().setStyle(v).getHexString();
  } catch {
    return null;
  }
};

/** A drawing's colours, each as one geometry: { colour: geometry }, laid
    out x right, y up, at `width` across, centred, `depth` thick. */
function drawingGeometries(p) {
  if (!p.svg?.trim()) throw fail('Add a drawing (SVG) first.');
  let data;
  try {
    data = new SVGLoader().parse(p.svg);
  } catch {
    throw fail('That SVG couldn’t be read.');
  }
  // What it draws, flat, in the drawing's own units: filled shapes and
  // strokes' bands, by colour.
  const fills = [];
  const strokes = [];
  for (const path of data.paths) {
    const style = path.userData?.style || {};
    const fill = colourOf(style.fill);
    if (fill && style.fillOpacity !== 0) {
      const shapes = SVGLoader.createShapes(path);
      if (shapes.length) fills.push([fill, shapes]);
    }
    const stroke = colourOf(style.stroke);
    if (stroke && (style.strokeWidth ?? 1) > 0)
      for (const sub of path.subPaths) {
        const flat = SVGLoader.pointsToStroke(sub.getPoints(), style);
        if (flat) strokes.push([stroke, flat]);
      }
  }
  if (!fills.length && !strokes.length)
    throw fail('That SVG has nothing filled or stroked to make.');
  // Its size and middle, from the flat outlines, so it's pushed out and
  // rounded in its own units and scaled once, evenly.
  const flatAll = mergeGeometries([
    ...fills.map(([, sh]) => plain(new ShapeGeometry(sh, 4), true)),
    ...strokes.map(([, g]) => plain(g, true)),
  ]);
  flatAll.computeBoundingBox();
  const bb = flatAll.boundingBox;
  const across = Math.max(1e-6, bb.max.x - bb.min.x);
  const s = p.width / across;
  const depth = p.depth / s;
  const bevel = (p.round * Math.min(p.depth / 2, p.width * 0.02)) / s;
  const byColour = new Map();
  const add = (colour, g) => {
    if (!byColour.has(colour)) byColour.set(colour, []);
    byColour.get(colour).push(g);
  };
  for (const [c, shapes] of fills)
    add(
      c,
      plain(
        new ExtrudeGeometry(shapes, {
          depth: Math.max(depth * 1e-3, depth - 2 * bevel),
          bevelEnabled: bevel > 0,
          bevelThickness: bevel,
          bevelSize: bevel * 0.7,
          bevelOffset: -bevel * 0.7,
          bevelSegments: bevel > 0 ? 4 : 0,
          curveSegments: 32,
        }),
        true,
      ).translate(0, 0, -depth / 2 + bevel),
    );
  for (const [c, g] of strokes) add(c, pushedFlat(g, depth));
  const cx = (bb.min.x + bb.max.x) / 2;
  const cy = (bb.min.y + bb.max.y) / 2;
  const out = new Map();
  for (const [c, gs] of byColour) {
    const g = mergeGeometries(gs);
    // SVG's y runs down: flipped, which turns faces inside out, so the
    // triangles' order flips back.
    g.translate(-cx, -cy, 0);
    g.scale(s, -s, s);
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i += 3) {
      for (const a of [pos, uv]) {
        const t = [
          a.getX(i + 1),
          a.getY(i + 1),
          a.itemSize === 3 ? a.getZ(i + 1) : 0,
        ];
        a.setXY(i + 1, a.getX(i + 2), a.getY(i + 2));
        if (a.itemSize === 3) a.setZ(i + 1, a.getZ(i + 2));
        a.setXY(i + 2, t[0], t[1]);
        if (a.itemSize === 3) a.setZ(i + 2, t[2]);
      }
    }
    g.computeVertexNormals();
    out.set(c, creased(g));
  }
  return out;
}

/** A drawing's meshes under `group`, one a colour; a colour it had keeps
    its material (recoloured by hand). */
function fillDrawing(group, p) {
  const geos = drawingGeometries(p);
  const old = new Map(
    group.children.filter((c) => c.isMesh).map((c) => [c.userData.svgFill, c]),
  );
  for (const c of [...group.children]) group.remove(c);
  let i = 0;
  for (const [colour, g] of geos) {
    const was = old.get(colour);
    const mesh = new Mesh(
      g,
      was?.material ||
        new MeshStandardMaterial({
          color: colour,
          metalness: 0,
          roughness: 0.55,
        }),
    );
    mesh.name = was?.name || (geos.size === 1 ? 'Drawing' : `Colour ${++i}`);
    mesh.userData.svgFill = colour;
    if (was?.userData.fid) mesh.userData.fid = was.userData.fid;
    group.add(mesh);
  }
  return group;
}

/** Shape `kind`'s geometry from settings `p` (normalShapeParams'; a
    text's letters in `font` when given). */
export function shapeGeometry(kind, p, font = null) {
  switch (kind) {
    case 'box': {
      const r = p.round * 0.499 * Math.min(p.width, p.height, p.depth);
      return plain(
        r > 1e-5
          ? new RoundedBoxGeometry(p.width, p.height, p.depth, 5, r)
          : new BoxGeometry(p.width, p.height, p.depth),
      );
    }
    case 'sphere': {
      const r = p.diameter / 2;
      const theta = p.cut * Math.PI;
      const g = plain(
        new SphereGeometry(r, 48, 24, 0, (p.sweep / 360) * TAU, 0, theta),
      );
      // A dome closed at its cut.
      if (p.cut < 0.999 && p.sweep >= 360) {
        const cap = new CircleGeometry(r * Math.sin(theta), 48)
          .rotateX(Math.PI / 2)
          .translate(0, r * Math.cos(theta), 0);
        return centred(mergeGeometries([g, plain(cap)]));
      }
      return centred(g);
    }
    case 'cylinder':
    case 'cone':
    case 'pyramid':
    case 'tube':
    case 'polygon':
      return centred(
        pushedUp(turnedShape(p), p.height, bevelFor(p, turnedRadius(p)), p.top),
      );
    case 'capsule':
      return plain(
        new CapsuleGeometry(
          p.diameter / 2,
          Math.max(0.001, p.height - p.diameter),
          12,
          48,
        ),
      );
    case 'torus': {
      const rc = p.diameter / 2 / (1 + p.thickness);
      return centred(
        plain(
          new TorusGeometry(
            rc,
            rc * p.thickness,
            32,
            128,
            (p.sweep / 360) * TAU,
          ),
        ),
      );
    }
    case 'star': {
      const r = (p.diameter / 2) * p.inner;
      return centred(
        pushedUp(
          starShape(p),
          p.height,
          p.round * 0.98 * Math.min(p.height / 2, r * 0.35),
          p.top,
        ),
      );
    }
    case 'knot': {
      const g = new TorusKnotGeometry(
        1,
        p.thickness * 0.5,
        300,
        32,
        p.turns,
        p.loops,
      );
      g.computeBoundingBox();
      const across = Math.max(
        ...g.boundingBox.getSize(g.boundingBox.min.clone()).toArray(),
      );
      g.scale(p.diameter / across, p.diameter / across, p.diameter / across);
      return centred(plain(g));
    }
    case 'plane': {
      const g = new ShapeGeometry(
        roundedRect(
          p.width,
          p.depth,
          p.round * 0.5 * Math.min(p.width, p.depth),
        ),
        16,
      );
      g.rotateX(-Math.PI / 2);
      return centred(plain(g));
    }
    case 'text':
      return centred(textGeometry(p, font));
    default:
      throw fail(`Shapes can be ${Object.keys(SHAPE_KINDS).join(', ')}.`);
  }
}

/** The settings a shape part has: its own, or, saved before shapes kept
    them, read off the box it fills. */
export function paramsOf(o) {
  const kind = o?.userData?.shape;
  if (!SHAPE_KINDS[kind]) return null;
  if (o.userData.shapeParams)
    return normalShapeParams(kind, o.userData.shapeParams);
  const g = o.geometry;
  if (g) {
    g.computeBoundingBox();
    return normalShapeParams(
      kind,
      paramsFromSize(
        kind,
        g.boundingBox.getSize(g.boundingBox.min.clone()).toArray(),
      ),
    );
  }
  return normalShapeParams(kind, {});
}

/** A new shape part: a mesh (a group of one mesh a colour, for a
    drawing), its settings kept on it. */
export function makeShape(kind, params, material) {
  const p = normalShapeParams(kind, params);
  if (!p) throw fail(`Shapes can be ${Object.keys(SHAPE_KINDS).join(', ')}.`);
  let o;
  if (kind === 'svg') o = fillDrawing(new Group(), p);
  else {
    o = new Mesh(shapeGeometry(kind, p), material);
    // An open surface (a plane, a sphere cut along its sweep, flat text) shows both sides.
    if (
      kind === 'plane' ||
      (kind === 'sphere' && p.sweep < 360) ||
      (kind === 'torus' && p.sweep < 360) ||
      (kind === 'text' && p.depth <= 0)
    )
      material.side = DoubleSide;
  }
  o.userData.shape = kind;
  o.userData.shapeParams = p;
  return o;
}

/** Shape part `o` remade with settings `params` over its own: returns
    { undo, redo }. A text's letters are its font's, or `font`'s (three's
    Font: the glyphs it keeps, liveText.js liveFont, when its own isn't
    loaded). */
export function reshape(o, params, { font = null } = {}) {
  const kind = o.userData.shape;
  const was = {
    params: o.userData.shapeParams,
    geometry: o.geometry,
    children: o.isMesh ? null : [...o.children],
    name: o.name,
  };
  const before = paramsOf(o);
  const p = normalShapeParams(kind, params, before);
  // Words named by their first line keep being, as they change.
  const line = (t) =>
    String(t || '')
      .split('\n')[0]
      .trim()
      .slice(0, 40);
  const name =
    kind === 'text' &&
    line(p.text) &&
    (o.name === line(before.text) || o.name === SHAPE_KINDS.text.label)
      ? line(p.text)
      : o.name;
  let after;
  if (kind === 'svg') {
    fillDrawing(o, p);
    after = { children: [...o.children] };
  } else {
    o.geometry = shapeGeometry(kind, p, font);
    after = { geometry: o.geometry };
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m && (kind === 'sphere' || kind === 'torus'))
      m.side = p.sweep < 360 ? DoubleSide : m.side;
    if (m && kind === 'text' && p.depth <= 0) m.side = DoubleSide;
  }
  o.userData.shapeParams = p;
  o.name = name;
  const put = (s, kids) => {
    o.userData.shapeParams = s.params;
    o.name = s.name;
    if (kids) {
      for (const c of [...o.children]) o.remove(c);
      for (const c of kids) o.add(c);
    } else o.geometry = s.geometry;
  };
  return {
    undo: () => put(was, was.children),
    redo: () =>
      put({ params: p, geometry: after.geometry, name }, after.children),
  };
}
