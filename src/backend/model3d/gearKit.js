import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  Shape,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* Gear built in code, ready to wear (the 3D agent's build kit, `gear`, and
   anything else that makes gear). Gear written from boxes and spheres reads as
   placeholders (a cape a flat slab, a helmet a bowl, a staff a stick with a
   ball). Each piece here is shaped as the real thing is, sized from what it's
   for, and made the way equip and wear measure a piece (equip.js, wear.js):
   standing up its +y, its front towards +x (a cape's outer face, a helmet's
   face side, a staff's front), so they put it on right. Pure three.js. */

const metal = (color, rough = 0.32) =>
  new MeshStandardMaterial({ color, metalness: 0.9, roughness: rough });
const cloth = (color, side = DoubleSide) =>
  new MeshPhysicalMaterial({
    color,
    roughness: 0.82,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.6,
    sheenColor: new Color(color).lerp(new Color('#ffffff'), 0.45),
    side,
  });
const named = (o, name) => ((o.name = name), o);

/** A grid of points `cols` × `rows`, `at(u, v)` giving each ([u across
    0–1, v down 0–1] → Vector3), as a mesh's geometry with normals and UVs. */
function sheet(cols, rows, at) {
  const pos = [],
    uv = [],
    index = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const p = at(i / cols, j / rows);
      pos.push(p.x, p.y, p.z);
      uv.push(i / cols, 1 - j / rows);
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i,
        b = a + 1,
        c = a + cols + 1,
        d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A cape that hangs from the shoulders: `width` across the shoulders,
    `length` from them down, `flare` how much wider its hem is, `folds` how
    many soft folds run down it (deeper towards the hem), its top wrapping
    round the shoulders and a gold `trim` band along its hem and sides,
    clasps where it fastens. Its outer face towards +x, hanging down from
    y 0. A Group; Swing and bend with the body work on it. */
export function cape({
  width = 0.42,
  length = 1,
  flare = 1.5,
  folds = 7,
  color = '#2f4f8f',
  trim = '#c9a54c',
  clasps = true,
} = {}) {
  const g = named(new Group(), 'Cape');
  const W = width;
  // Where a point of it is: u across (0 left to 1 right), v down (0 top to 1 hem).
  const at = (u, v, out = 0) => {
    const s = u * 2 - 1;
    const half = (W / 2) * (1 + (flare - 1) * Math.pow(v, 0.85));
    // Round the shoulders at the top, opening out lower down.
    const wrap = W * (0.42 - 0.24 * Math.pow(v, 0.6));
    // Soft folds standing out from it like pleats, deeper towards the hem,
    // a smaller ripple over them; never in towards the body it hangs over
    // (folds dipping in cut into a walking robe).
    const pleat = 0.5 + 0.5 * Math.sin(s * folds * Math.PI * 0.5 + 0.6);
    const fold =
      (pleat * 0.06 +
        (0.5 + 0.5 * Math.sin(s * folds * Math.PI * 1.3 + 1.1)) * 0.012) *
      W *
      Math.pow(v, 1.05);
    const bell = W * 0.14 * Math.pow(v, 1.4);
    const x = -wrap * s * s + fold + bell + out;
    const y =
      -v * length +
      Math.sin(s * folds * Math.PI * 0.5) * length * 0.012 * Math.pow(v, 3);
    return new Vector3(x, y, s * half);
  };
  const body = named(
    new Mesh(
      sheet(30, 44, (u, v) => at(u, v)),
      cloth(color),
    ),
    'Cape cloth',
  );
  g.add(body);
  if (trim) {
    // A band along the hem and up the sides, a hair outside the cloth.
    const band = 0.035;
    const hem = sheet(60, 2, (u, t) => at(u, 1 - band * (1 - t), W * 0.006));
    g.add(named(new Mesh(hem, metal(trim, 0.45)), 'Cape trim'));
    for (const u of [0, 1]) {
      const side = sheet(2, 44, (t, v) =>
        at(u === 0 ? t * 0.025 : 1 - t * 0.025, v, W * 0.006),
      );
      g.add(named(new Mesh(side, metal(trim, 0.45)), 'Cape edge'));
    }
  }
  if (clasps)
    for (const u of [0.06, 0.94]) {
      const p = at(u, 0.02, W * 0.02);
      const c = named(
        new Mesh(
          new SphereGeometry(W * 0.055, 20, 12).scale(1, 1, 0.45),
          metal(trim, 0.28),
        ),
        'Clasp',
      );
      c.position.copy(p);
      c.rotation.y = Math.PI / 2;
      g.add(c);
    }
  return g;
}

/** Where a head's brows are (y), from its eyes and how wide its face is
    there (scene.js bodyPartsOf's head), else about 62% up its box, hair
    and all. */
export function browOf(head) {
  if (!head) return null;
  if (Number.isFinite(head.eyes) && Number.isFinite(head.faceWide))
    return head.eyes + head.faceWide * 0.28;
  return head.min[1] + (head.max[1] - head.min[1]) * 0.62;
}

/** A helmet sized from inside to the head it goes on (`head`: the head's
    box, { min, max } arrays, hair and all, with its eyes when known; else
    `width`, `depth`, `height`), its rim at the brows (y 0, kept as
    userData.rim, so wear seats it there) and its face side towards +x: a
    dome with a brow band, a crest from front to back, cheek guards and a
    nose guard (`style` 'open' leaves the face bare but for the band). */
export function helmet({
  head = null,
  width = 0.2,
  depth = 0.22,
  height = 0.14,
  color = '#d2a84c',
  trimColor = '#8a6a2a',
  crest = true,
  style = 'guarded',
} = {}) {
  const g = named(new Group(), 'Helmet');
  if (head) {
    width =
      head.max[2] - head.min[2] > head.max[0] - head.min[0]
        ? head.max[0] - head.min[0]
        : head.max[2] - head.min[2];
    depth = Math.max(head.max[0] - head.min[0], head.max[2] - head.min[2]);
    // From the brows to over the top, hair and all.
    height = Math.max(
      head.max[1] - browOf(head),
      (head.max[1] - head.min[1]) * 0.3,
    );
  }
  // A little room inside, as worn over the hair.
  const rx = (depth / 2) * 1.08,
    rz = (width / 2) * 1.1,
    // As tall over the brows as a skull is for its width, not a flat bowl
    // (a dome half as tall as wide reads as a pot).
    h = Math.max(height * 1.06, Math.max(rx, rz) * 0.82);
  const shell = metal(color, 0.28);
  const trim = metal(trimColor, 0.4);
  // Its rim dips to a point over the nose, as a helmet's brow does
  // (a flat ring all round reads as a pot).
  const peak = (x, z, y) => {
    const c = x / Math.max(1e-6, Math.hypot(x, z));
    return c > 0.75
      ? 0.16 * ((c - 0.75) / 0.25) ** 2 * Math.max(0, 1 - y / 0.35)
      : 0;
  };
  const dip = (g) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++)
      p.setY(i, p.getY(i) - peak(p.getX(i), p.getZ(i), p.getY(i)));
    g.computeVertexNormals();
    return g;
  };
  // The skull: fuller at the temples than a bowl, from the rim up.
  const prof = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * (Math.PI / 2);
    prof.push(new Vector2(Math.max(0.0005, Math.cos(a) ** 0.8), Math.sin(a)));
  }
  const dome = new Mesh(dip(new LatheGeometry(prof, 72)), shell);
  dome.scale.set(rx, h, rz);
  g.add(named(dome, 'Helmet dome'));
  // A brow band flush round the rim, riveted.
  const band = new Mesh(
    dip(
      new LatheGeometry(
        [
          new Vector2(1.012, -0.012),
          new Vector2(1.03, 0.008),
          new Vector2(1.03, 0.085),
          new Vector2(1.012, 0.105),
        ],
        96,
      ),
    ),
    trim,
  );
  band.scale.set(rx, h, rz);
  g.add(named(band, 'Brow band'));
  // (One part, not a row in Layers each.)
  const studs = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + Math.PI / 18;
    if (Math.cos(a) > 0.88) continue;
    const x = Math.cos(a),
      z = Math.sin(a);
    studs.push(
      new SphereGeometry(Math.min(rx, rz) * 0.028, 10, 8).translate(
        x * rx * 1.035,
        (0.048 - peak(x, z, 0.048)) * h,
        z * rz * 1.035,
      ),
    );
  }
  g.add(named(new Mesh(mergeGeometries(studs), trim), 'Rivets'));
  if (crest) {
    // A comb from over the brow, over the top, to the back: a raised plate.
    const sh = new Shape();
    const steps = 32,
      a0 = 0.2 * Math.PI,
      a1 = 0.94 * Math.PI;
    const at = (a, k) => [
      Math.abs(Math.cos(a)) ** 0.8 * Math.sign(Math.cos(a)) * rx * k,
      Math.sin(a) * h * k,
    ];
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const lift = 1.03 + 0.07 * Math.sin((Math.PI * i) / steps);
      const [x, y] = at(a, lift);
      i ? sh.lineTo(x, y) : sh.moveTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const [x, y] = at(a0 + ((a1 - a0) * i) / steps, 0.97);
      sh.lineTo(x, y);
    }
    const t = Math.min(rx, rz) * 0.07;
    const comb = new Mesh(
      new ExtrudeGeometry(sh, {
        depth: t,
        bevelEnabled: true,
        bevelThickness: t * 0.3,
        bevelSize: t * 0.25,
        bevelSegments: 2,
        curveSegments: 4,
      }).translate(0, 0, -t / 2),
      trim,
    );
    g.add(named(comb, 'Crest'));
  }
  if (style !== 'open') {
    // Cheek guards hanging from the band at the sides, forward of the
    // ears (+x is the face), narrowing to a rounded foot, their edges rolled.
    for (const side of [-1, 1]) {
      const spot = (u, v) => {
        const a =
          side * 0.36 * Math.PI + (u - 0.5) * 0.5 * side * (1 - 0.4 * v);
        const k = 1.02 - v * 0.1 + Math.sin(Math.PI * u) * 0.015;
        return new Vector3(
          Math.cos(a) * rx * k,
          -v * h * 0.72 - Math.sin(Math.PI * u) * v * h * 0.08,
          Math.sin(a) * rz * k,
        );
      };
      const plate = sheet(10, 12, spot);
      g.add(
        named(
          new Mesh(
            plate,
            new MeshStandardMaterial({
              color,
              metalness: 0.9,
              roughness: 0.3,
              side: DoubleSide,
            }),
          ),
          'Cheek guard',
        ),
      );
      const edge = [];
      for (let i = 0; i <= 12; i++) edge.push(spot(0, i / 12));
      for (let i = 1; i <= 10; i++) edge.push(spot(i / 10, 1));
      for (let i = 11; i >= 0; i--) edge.push(spot(1, i / 12));
      g.add(
        named(
          new Mesh(
            new TubeGeometry(
              new CatmullRomCurve3(edge),
              64,
              Math.min(rx, rz) * 0.018,
              6,
            ),
            trim,
          ),
          'Cheek guard edge',
        ),
      );
    }
    // A nose guard: a flat bar narrowing down from the brow's point.
    const ns = new Shape();
    const w0 = rz * 0.09,
      w1 = rz * 0.05,
      L = h * 0.62;
    ns.moveTo(-w0 / 2, 0);
    ns.lineTo(w0 / 2, 0);
    ns.lineTo(w1 / 2, -L);
    ns.quadraticCurveTo(0, -L - w1 * 0.4, -w1 / 2, -L);
    ns.closePath();
    const nose = new Mesh(
      new ExtrudeGeometry(ns, {
        depth: rx * 0.025,
        bevelEnabled: true,
        bevelThickness: rx * 0.006,
        bevelSize: rx * 0.006,
        bevelSegments: 2,
      }).rotateY(Math.PI / 2),
      trim,
    );
    nose.position.set(rx * 1.03, h * (0.02 - 0.16), 0);
    g.add(named(nose, 'Nose guard'));
  }
  // Its rim, for wear and the check: at the brows.
  g.userData.rim = 0;
  return g;
}

/** A staff `length` long standing up from its foot at y 0, its front
    towards +x: a tapered wooden shaft with a leather grip and gold rings, a
    metal foot, and a gold cage of curling prongs holding a glowing
    `crystal` at its head. */
export function staff({
  length = 1.7,
  wood = '#5b3b22',
  gold = '#d2a84c',
  crystal = '#8fd8ff',
  grip = 0.48,
} = {}) {
  const g = named(new Group(), 'Staff');
  const L = length,
    r = L * 0.012;
  // The shaft: a gentle curve up, thinner at its foot.
  const spine = new CatmullRomCurve3(
    [0, 0.2, 0.45, 0.7, 0.86].map(
      (t, i) =>
        new Vector3(
          Math.sin(i * 1.7) * r * 0.5,
          t * L,
          Math.cos(i * 1.3) * r * 0.4,
        ),
    ),
  );
  const shaft = new Mesh(
    new TubeGeometry(spine, 80, r, 12),
    new MeshStandardMaterial({ color: wood, roughness: 0.62, metalness: 0.05 }),
  );
  g.add(named(shaft, 'Shaft'));
  // A leather grip with ridges, where it's held.
  const gripMesh = new Mesh(
    new CylinderGeometry(r * 1.25, r * 1.25, L * 0.14, 16, 6).translate(
      0,
      L * grip,
      0,
    ),
    new MeshStandardMaterial({ color: '#3a2416', roughness: 0.85 }),
  );
  g.add(named(gripMesh, 'Grip'));
  for (const t of [grip - 0.075, grip + 0.075, 0.82, 0.86]) {
    const ring = new Mesh(
      new TorusGeometry(r * 1.35, r * 0.28, 8, 24)
        .rotateX(Math.PI / 2)
        .translate(0, L * t, 0),
      metal(gold, 0.3),
    );
    g.add(named(ring, 'Ring'));
  }
  // A metal foot.
  g.add(
    named(
      new Mesh(
        new CylinderGeometry(r * 1.1, r * 0.6, L * 0.035, 12).translate(
          0,
          L * 0.017,
          0,
        ),
        metal('#9aa1a8', 0.4),
      ),
      'Foot',
    ),
  );
  // The head: prongs curling up round a crystal.
  const top = L * 0.86;
  const gem = new Mesh(
    new IcosahedronGeometry(r * 3.2, 1).scale(1, 1.7, 1),
    new MeshPhysicalMaterial({
      color: crystal,
      emissive: crystal,
      emissiveIntensity: 0.55,
      roughness: 0.08,
      metalness: 0,
      transmission: 0.2,
      clearcoat: 1,
    }),
  );
  gem.position.y = top + L * 0.075;
  g.add(named(gem, 'Crystal'));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const pts = [0, 0.3, 0.65, 1].map((t) => {
      const out = Math.sin(t * Math.PI) * r * 4.2 + r;
      return new Vector3(
        Math.cos(a) * out,
        top + t * L * 0.15,
        Math.sin(a) * out,
      );
    });
    pts.push(
      new Vector3(
        Math.cos(a) * r * 1.2,
        top + L * 0.165,
        Math.sin(a) * r * 1.2,
      ),
    );
    g.add(
      named(
        new Mesh(
          new TubeGeometry(new CatmullRomCurve3(pts), 24, r * 0.42, 8),
          metal(gold, 0.28),
        ),
        'Prong',
      ),
    );
  }
  return g;
}

/** The kit's gear, for the agent's build code: gear.cape({...}), gear.helmet({ head: body.head }), gear.staff({ length }). */
export const GEAR_KIT = { cape, helmet, staff };
