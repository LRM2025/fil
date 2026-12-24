import {
  Color,
  Data3DTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
  Vector4,
} from 'three';
import { BLEND_ORDER, LAYER_KINDS, MASK_ORDER } from './layerKinds.js';

/* Draws material layers (layerKinds.js): GLSL laid into a part's own
   material's program by shaderLib.js, around the part's lighting. Each
   stack's program is made from what's in it and in what order (stackShape),
   so one recompiles only when a layer is added, removed or moved; everything
   else about a layer (its blend, its strength, whether it shows, its mask,
   colours, settings, even its noise's style) is a uniform, and a slider
   moves it at once. Every layer is a function of where on the part it is
   (its own place, before a skeleton bends it, so a pattern stays on the skin
   as it moves), which way that faces now and which way the eye is. */

const CHOICES = Object.fromEntries(
  Object.entries(LAYER_KINDS).map(([k, x]) => [
    k,
    x.choice ? Object.keys(x.choice.options) : [],
  ]),
);
const has = (l) => !!(l.src && LAYER_KINDS[l.type].file);

/** What a stack's program depends on: its layers' kinds, in order, a
    picture's way of wrapping. */
export const stackShape = (stack) =>
  stack
    .map((l) =>
      l.type === 'image'
        ? `image${l.wrap === 'surface' ? 'S' : 'A'}`
        : l.type === 'matcap' && has(l)
          ? 'matcapF'
          : l.type,
    )
    .join('.');

/* The layers' noise, a picture of it in three dimensions (made once, the
   first time a stack is drawn), read in one or two looks whatever its detail:
   adding octaves up in the shader, as a shader's own do, took 12 ms a frame
   on a character filling the view, and a stack has to keep up as a slider
   moves. Its red, green and blue are soft noise, four, eight and sixteen
   waves across it; its alpha the edges of cells; it repeats seamlessly. */
const NOISE_SIZE = 64;
let noiseMade = null;
const hash3 = (x, y, z, seed) => {
  const v =
    Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 53.3) * 43758.5453;
  return v - Math.floor(v);
};
/** The noise picture (a seamless 64³, its mipmaps three's to make). */
export function layerNoise() {
  if (noiseMade) return noiseMade;
  const N = NOISE_SIZE;
  const data = new Uint8Array(N * N * N * 4);
  // Soft noise: a lattice of `f` a side that wraps, blended across each cell.
  const smooth = (t) => t * t * (3 - 2 * t);
  [4, 8, 16].forEach((f, ch) => {
    const lat = new Float32Array(f * f * f);
    for (let z = 0; z < f; z++)
      for (let y = 0; y < f; y++)
        for (let x = 0; x < f; x++)
          lat[x + f * (y + f * z)] = hash3(x, y, z, ch + 1);
    const at = (x, y, z) => lat[(x % f) + f * ((y % f) + f * (z % f))];
    for (let z = 0, i = ch; z < N; z++) {
      const zz = (z / N) * f;
      const z0 = Math.floor(zz);
      const wz = smooth(zz - z0);
      for (let y = 0; y < N; y++) {
        const yy = (y / N) * f;
        const y0 = Math.floor(yy);
        const wy = smooth(yy - y0);
        for (let x = 0; x < N; x++, i += 4) {
          const xx = (x / N) * f;
          const x0 = Math.floor(xx);
          const wx = smooth(xx - x0);
          const a = at(x0, y0, z0) + (at(x0 + 1, y0, z0) - at(x0, y0, z0)) * wx;
          const b =
            at(x0, y0 + 1, z0) +
            (at(x0 + 1, y0 + 1, z0) - at(x0, y0 + 1, z0)) * wx;
          const c =
            at(x0, y0, z0 + 1) +
            (at(x0 + 1, y0, z0 + 1) - at(x0, y0, z0 + 1)) * wx;
          const d =
            at(x0, y0 + 1, z0 + 1) +
            (at(x0 + 1, y0 + 1, z0 + 1) - at(x0, y0 + 1, z0 + 1)) * wx;
          const near = a + (b - a) * wy;
          data[i] = (near + (c + (d - c) * wy - near) * wz) * 255;
        }
      }
    }
  });
  // Cells: how near each point is to a border between two scattered ones.
  const C = 5;
  const dots = new Float32Array(C * C * C * 3);
  for (let z = 0; z < C; z++)
    for (let y = 0; y < C; y++)
      for (let x = 0; x < C; x++)
        for (let k = 0; k < 3; k++)
          dots[(x + C * (y + C * z)) * 3 + k] = hash3(x, y, z, 11 + k);
  for (let z = 0, i = 3; z < N; z++) {
    const zz = (z / N) * C;
    const z0 = Math.floor(zz);
    for (let y = 0; y < N; y++) {
      const yy = (y / N) * C;
      const y0 = Math.floor(yy);
      for (let x = 0; x < N; x++, i += 4) {
        const xx = (x / N) * C;
        const x0 = Math.floor(xx);
        let d1 = 9;
        let d2 = 9;
        for (let dz = -1; dz <= 1; dz++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const cx = x0 + dx;
              const cy = y0 + dy;
              const cz = z0 + dz;
              const n =
                (((cx % C) + C) % C) +
                C * (((cy % C) + C) % C) +
                C * C * (((cz % C) + C) % C);
              const ax = cx + dots[n * 3] - xx;
              const ay = cy + dots[n * 3 + 1] - yy;
              const az = cz + dots[n * 3 + 2] - zz;
              const dd = ax * ax + ay * ay + az * az;
              if (dd < d1) {
                d2 = d1;
                d1 = dd;
              } else if (dd < d2) d2 = dd;
            }
        data[i] = Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) * 1.4) * 255;
      }
    }
  }
  const tex = new Data3DTexture(data, N, N, N);
  tex.format = RGBAFormat;
  tex.type = UnsignedByteType;
  tex.wrapS = tex.wrapT = tex.wrapR = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  noiseMade = tex;
  return tex;
}

const COMMON = /* glsl */ `
uniform highp sampler3D uFilNoise;
vec3 filN, filV, filP, filQ, filBase;
vec3 filAlbedo;
// Soft noise over about 0 to 1, features about a unit across (each channel
// its own octave; a phone's screen doesn't need the second look's).
float filSoft(vec3 p) {
  vec4 a = texture(uFilNoise, p * 0.25);
  float n = a.r * 0.533 + a.g * 0.267 + a.b * 0.133;
#if FIL_OCTAVES > 3
  n += texture(uFilNoise, p * 0.5 + 0.37).b * 0.067;
#else
  n += 0.033;
#endif
  return n;
}
float filMask(float kind, float at) {
  if (kind < 0.5) return 1.0;
  float ndv = clamp(dot(filN, filV), 0.0, 1.0);
  float v;
  if (kind < 1.5) v = 1.0 - ndv;
  else if (kind < 2.5) v = ndv;
  else if (kind < 3.5) v = 0.5 + 0.5 * filQ.y;
  else if (kind < 4.5) v = 0.5 - 0.5 * filQ.y;
  else if (kind < 5.5) v = smoothstep(0.28, 0.72, filSoft(filP * 2.2 + 11.0));
  else {
    // How light its own colour is here, as the eye reads it.
    float l = sqrt(clamp(dot(filBase, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0));
    v = kind < 6.5 ? l : 1.0 - l;
  }
  float e = 0.1 + 0.06 * at;
  return smoothstep(1.0 - at - e, 1.0 - at + e, v) * smoothstep(0.0, 0.02, at);
}
// Layer s over what's beneath, b, both linear: m its blend, strength, mask
// and how much of it. Over the lit picture b can be brighter than white, and
// stays so; overlay reads both as the eye does (else it turns muddy).
vec3 filOver(vec3 b, vec4 s, vec4 m) {
  float k = m.y * s.a * filMask(m.z, m.w);
  if (k <= 0.0) return b;
  vec3 c = s.rgb;
  vec3 r;
  if (m.x < 0.5) r = c;
  else if (m.x < 1.5) r = b * c;
  else if (m.x < 2.5) r = b + c * (1.0 - min(b, vec3(1.0)));
  else if (m.x < 3.5) {
    vec3 g = sqrt(clamp(b, 0.0, 1.0));
    vec3 t = sqrt(clamp(c, 0.0, 1.0));
    vec3 o = mix(2.0 * g * t, 1.0 - 2.0 * (1.0 - g) * (1.0 - t), step(0.5, g));
    r = b * (o * o) / max(g * g, vec3(1e-4));
  } else r = b + c;
  return mix(b, r, k);
}`;

const BODIES = {
  color: /* glsl */ `
vec4 filColorOf(vec3 c0) { return vec4(c0, 1.0); }`,
  gradient: /* glsl */ `
// a: its angle, spread, shift, wobble. Past its ends it comes back, so a
// small spread is bands of it.
vec4 filGradientOf(vec3 c0, vec3 c1, vec3 c2, vec4 a, float shape) {
  float t;
  if (shape < 0.5) t = dot(filQ.xy, vec2(sin(a.x), cos(a.x))) * 0.5 + 0.5;
  else if (shape < 1.5) t = length(filP);
  else t = 1.0 - clamp(dot(filN, filV), 0.0, 1.0);
  if (a.w > 0.0) t += (texture(uFilNoise, filP * 0.325 + 0.7).r - 0.5) * a.w * 1.5;
  t = (t - 0.5) / a.y + 0.5 + a.z;
  t = 1.0 - abs(1.0 - mod(t, 2.0));
  t = t * t * (3.0 - 2.0 * t);
  return vec4(t < 0.5 ? mix(c0, c1, t * 2.0) : mix(c1, c2, t * 2.0 - 1.0), 1.0);
}`,
  noise: /* glsl */ `
// a: its size, contrast; t how far it has drifted.
vec4 filNoiseOf(vec3 c0, vec3 c1, vec4 a, float style, float t) {
  vec3 q = filP / a.x + vec3(t * 0.3, t * 0.2, -t * 0.25);
  float n;
  if (style < 0.5) {
    // Clouds folded over themselves, soft-edged.
    vec4 w = texture(uFilNoise, q * 0.27 + 0.13);
    n = filSoft(q * 1.5 + (w.gbr - 0.5) * 1.4);
    n = 0.5 + (n - 0.5) * 2.2;
  } else if (style < 1.5) {
    // Veins: dark where a wave folded by the noise crosses nothing.
    float w = filSoft(q * 1.1);
    n = smoothstep(0.0, 0.62, abs(sin((q.x * 1.1 + q.y * 0.7 + w * 6.0) * 3.2)));
  } else {
    // Dark along the borders between cells, light inside them.
    n = smoothstep(0.02, 0.2, texture(uFilNoise, q * 0.36).a);
  }
  float w = mix(0.6, 0.04, a.y);
  n = smoothstep(0.5 - w, 0.5 + w, n);
  return vec4(mix(c0, c1, n), 1.0);
}`,
  fresnel: /* glsl */ `
// a: its power, bias.
vec4 filFresnelOf(vec3 c0, vec4 a) {
  float f = pow(1.0 - clamp(dot(filN, filV), 0.0, 1.0), a.x);
  return vec4(c0, clamp(a.y + (1.0 - a.y) * f, 0.0, 1.0));
}`,
  imageA: /* glsl */ `
// A picture thrown onto it from three sides, blended where they meet, so it
// wraps a part whose own UVs are a jumble of islands. a: its size, turn (cos,
// sin), and whether it's in yet.
vec4 filImageAround(sampler2D tex, vec4 a) {
  vec3 w = abs(normalize(vFilO));
  w = pow(w, vec3(5.0));
  w /= max(w.x + w.y + w.z, 1e-4);
  vec3 q = filP / a.x * 0.5 + 0.5;
  mat2 R = mat2(a.y, a.z, -a.z, a.y);
  vec4 c = texture2D(tex, R * q.zy) * w.x + texture2D(tex, R * q.xz) * w.y + texture2D(tex, R * q.xy) * w.z;
  return vec4(c.rgb, c.a * a.w);
}`,
  imageS: /* glsl */ `
// A picture along the part's own UVs. a as above.
vec4 filImageSurface(sampler2D tex, vec4 a) {
  mat2 R = mat2(a.y, a.z, -a.z, a.y);
  vec4 c = texture2D(tex, R * ((vFilUv - 0.5) / a.x) + 0.5);
  return vec4(c.rgb, c.a * a.w);
}`,
  matcap: /* glsl */ `
// Its ball, drawn: m is where the point's facing lands on it.
vec4 filMatcapOf(vec3 tint, float look) {
  vec2 m = filN.xy;
  float y = m.y;
  float r2 = clamp(dot(m, m), 0.0, 1.0);
  vec3 c;
  if (look < 0.5) {
    // Pearl: milky, a soft highlight high on the left, a blush and a blue at its edge.
    float hi = exp(-dot(m - vec2(-0.32, 0.42), m - vec2(-0.32, 0.42)) * 3.2);
    vec3 sheen = mix(vec3(1.0, 0.76, 0.86), vec3(0.72, 0.84, 1.0), 0.5 + 0.5 * m.x + 0.3 * y);
    c = mix(vec3(0.82, 0.79, 0.76), sheen, smoothstep(0.25, 0.95, r2));
    c = c * (0.72 + 0.28 * (y * 0.5 + 0.5)) + vec3(0.42) * hi;
  } else if (look < 1.5) {
    // Chrome: a bright sky down to a dark horizon, the ground's light under it.
    float bend = y + 0.1 * m.x;
    vec3 sky = mix(vec3(0.72, 0.8, 0.92), vec3(0.09, 0.11, 0.15), smoothstep(0.0, 0.95, bend));
    vec3 ground = mix(vec3(0.05), vec3(0.62, 0.58, 0.52), smoothstep(-0.02, -0.72, bend));
    c = mix(ground, sky, smoothstep(-0.03, 0.03, bend));
    c += vec3(1.1) * exp(-dot(m - vec2(-0.36, 0.5), m - vec2(-0.36, 0.5)) * 26.0);
    c *= 1.0 + 1.1 * smoothstep(0.82, 1.0, r2);
  } else if (look < 2.5) {
    // Clay: soft, matte, lit from above, darkening to its edge.
    float l = 0.5 + 0.5 * dot(normalize(vec3(m, sqrt(max(0.0, 1.0 - r2)))), normalize(vec3(-0.35, 0.65, 0.68)));
    c = mix(vec3(0.12, 0.09, 0.08), vec3(0.78, 0.68, 0.6), l * l);
  } else {
    // Oil: thin film colours running across it.
    float a = 6.2832 * (r2 * 0.8 + y * 0.16 + m.x * 0.1) + 0.6;
    c = 0.5 + 0.5 * cos(a + vec3(0.0, 2.1, 4.2));
    c = mix(vec3(0.2, 0.21, 0.28), c * c, 0.5) * mix(0.8, 1.2, r2) + vec3(0.5) * exp(-dot(m - vec2(-0.3, 0.45), m - vec2(-0.3, 0.45)) * 18.0);
  }
  return vec4(c * tint, 1.0);
}`,
  matcapF: /* glsl */ `
// Its ball, a picture. a.w: whether it's in yet.
vec4 filMatcapFile(sampler2D tex, vec3 tint, vec4 a) {
  vec4 c = texture2D(tex, filN.xy * 0.495 + 0.5);
  return vec4(c.rgb * tint, c.a * a.w);
}`,
};

// One layer's color, as a call of its function (i its place).
function layerCall(l, i) {
  const c = (n) => `uFilL${i}C${n}`;
  const A = `uFilL${i}A`;
  const K = `uFilL${i}K`;
  switch (l.type) {
    case 'color':
      return `filColorOf(${c(0)})`;
    case 'gradient':
      return `filGradientOf(${c(0)}, ${c(1)}, ${c(2)}, ${A}, ${K})`;
    case 'noise':
      return `filNoiseOf(${c(0)}, ${c(1)}, ${A}, ${K}, uFilL${i}T)`;
    case 'fresnel':
      return `filFresnelOf(${c(0)}, ${A})`;
    case 'image':
      return `${l.wrap === 'surface' ? 'filImageSurface' : 'filImageAround'}(uFilL${i}S, ${A})`;
    case 'matcap':
      return has(l)
        ? `filMatcapFile(uFilL${i}S, ${c(0)}, ${A})`
        : `filMatcapOf(${c(0)}, ${K})`;
    default:
      return 'vec4(0.0)';
  }
}

/** Stack `stack`'s GLSL: { common (for the fragment's top), paint(c) what's
    under the lighting, over colour c, lit(c) the lighting and what's over it,
    over colour c, the part's light in litNow; `vertex`, what the vertex
    shader adds }. */
export function stackGlsl(stack) {
  const shape = stackShape(stack).split('.');
  const parts = [...new Set(shape)].flatMap((k) =>
    BODIES[k] ? [BODIES[k]] : [],
  );
  const declare = stack.map((l, i) => {
    const out = [`uniform vec4 uFilL${i}M;`];
    if (l.type === 'lighting') return out[0];
    out.push(
      `uniform vec4 uFilL${i}A;`,
      `uniform float uFilL${i}K;`,
      `uniform float uFilL${i}T;`,
    );
    LAYER_KINDS[l.type].colors.forEach((_, n) =>
      out.push(`uniform vec3 uFilL${i}C${n};`),
    );
    if (l.type === 'image' || has(l)) out.push(`uniform sampler2D uFilL${i}S;`);
    return out.join(' ');
  });
  const light = stack.findIndex((l) => l.type === 'lighting');
  const step = (l, i) =>
    `if (uFilL${i}M.y > 0.0) c = filOver(c, ${layerCall(l, i)}, uFilL${i}M);`;
  const paint = [];
  for (let i = stack.length - 1; i > light; i--) paint.push(step(stack[i], i));
  const lit = [
    `if (uFilL${light}M.y > 0.0) c = filOver(c, vec4(litNow, 1.0), uFilL${light}M);`,
  ];
  for (let i = light - 1; i >= 0; i--) lit.push(step(stack[i], i));
  const around = shape.includes('imageA');
  const surface = shape.includes('imageS');
  const vary = `${around ? 'varying vec3 vFilO;\n' : ''}${surface ? 'varying vec2 vFilUv;\n' : ''}`;
  return {
    vary,
    vertex: `${around ? 'vFilO = mat3(uFilFrame) * normal;\n' : ''}${surface ? 'vFilUv = uv;\n' : ''}`,
    common: [
      vary,
      ...declare,
      COMMON,
      ...parts,
      `vec3 filPaint(vec3 c) {\n${paint.join('\n')}\nreturn c;\n}`,
      `vec3 filLit(vec3 c, vec3 litNow) {\n${lit.join('\n')}\nreturn c;\n}`,
    ].join('\n'),
  };
}

// (A picture that isn't in yet: nothing drawn.)
const nothing = new Texture();

/** Uniforms `u` with those stack `stack` needs added. (A material's only
    grow: three keeps its programs by what's in them, and a stack moved back
    to how it was takes its old program up again with the uniforms it has.) */
export function stackUniforms(stack, u) {
  const keep = (name, make) => (u[name] ||= { value: make() });
  keep('uFilNoise', layerNoise);
  stack.forEach((l, i) => {
    keep(`uFilL${i}M`, () => new Vector4());
    if (l.type === 'lighting') return;
    keep(`uFilL${i}A`, () => new Vector4());
    keep(`uFilL${i}K`, () => 0);
    keep(`uFilL${i}T`, () => 0);
    LAYER_KINDS[l.type].colors.forEach((_, n) =>
      keep(`uFilL${i}C${n}`, () => new Color()),
    );
    if (l.type === 'image' || has(l)) keep(`uFilL${i}S`, () => nothing);
  });
  return u;
}

const RAD = Math.PI / 180;
/** Stack `stack`'s values into its uniforms `u`; `imageOf(src)` its picture
    (null until it's in). */
export function tuneStack(u, stack, imageOf) {
  stack.forEach((l, i) => {
    u[`uFilL${i}M`].value.set(
      BLEND_ORDER.indexOf(l.blend),
      l.hidden ? 0 : l.strength,
      MASK_ORDER.indexOf(l.mask || 'none'),
      l.maskAt ?? 0.5,
    );
    if (l.type === 'lighting') return;
    const kind = LAYER_KINDS[l.type];
    const A = u[`uFilL${i}A`].value;
    if (l.type === 'gradient')
      A.set(l.angle * RAD, l.spread, l.shift, l.wobble);
    else if (l.type === 'noise') A.set(l.size, l.contrast, 0, 0);
    else if (l.type === 'fresnel') A.set(l.power, l.bias, 0, 0);
    else if (l.type === 'image')
      A.set(l.size, Math.cos(l.turn * RAD), Math.sin(l.turn * RAD), 0);
    else A.set(0, 0, 0, 0);
    if (kind.choice)
      u[`uFilL${i}K`].value = CHOICES[l.type].indexOf(l[kind.choice.k]);
    kind.colors.forEach((_, n) => u[`uFilL${i}C${n}`].value.set(l.colors[n]));
    if (l.type === 'image' || has(l)) {
      const tex = l.src ? imageOf(l.src) : null;
      u[`uFilL${i}S`].value = tex || nothing;
      A.w = tex ? 1 : 0;
    }
  });
}

/** Moves the layers that drift on, by `dt` seconds, or to `at` (a render's
    time): each its own clock in `clocks`, so a slider moving its speed
    doesn't make it jump. */
export function driftStack(u, stack, clocks, dt, at = null) {
  stack.forEach((l, i) => {
    if (l.type !== 'noise') return;
    if (l.drift) clocks[l.id] = ((clocks[l.id] || 0) + dt * l.drift) % 3600;
    u[`uFilL${i}T`].value = at != null ? at * l.drift : clocks[l.id] || 0;
  });
}

/* The pictures layers show, loaded once each. */
const pictures = new Map();
// A phone's pictures no larger than this (`small`), to its budget.
const SMALL = 1024;
const PICTURES_MOST = 16;

/** Picture `src` as a texture for a layer, or null until it's in. `resolve`
    gives its address (a library file's, signed; one beside the page);
    `small`: at most SMALL on a side. One that can't be had stays null: the
    layer shows nothing, and what's beneath it does. */
export function layerPicture(src, resolve, small = false) {
  let got = pictures.get(src);
  if (got) return got.tex;
  got = { tex: null };
  pictures.set(src, got);
  if (pictures.size > PICTURES_MOST) {
    const [old, o] = pictures.entries().next().value;
    pictures.delete(old);
    o.tex?.dispose();
  }
  (async () => {
    const url = resolve ? await resolve(src) : src;
    if (!url) throw new Error('Its file can’t be read.');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    let from = img;
    const most = Math.max(img.naturalWidth, img.naturalHeight);
    if (small && most > SMALL) {
      from = document.createElement('canvas');
      from.width = Math.round((img.naturalWidth * SMALL) / most);
      from.height = Math.round((img.naturalHeight * SMALL) / most);
      from.getContext('2d').drawImage(img, 0, 0, from.width, from.height);
    }
    const tex = new Texture(from);
    tex.colorSpace = SRGBColorSpace;
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    got.tex = tex;
    got.fresh = true;
  })().catch((e) =>
    console.warn('A layer’s picture couldn’t be loaded:', e?.message || e),
  );
  return null;
}
/** Whether a picture came in since this was last asked: its layers look again. */
export function picturesCameIn() {
  let any = false;
  for (const g of pictures.values())
    if (g.fresh) {
      g.fresh = false;
      any = true;
    }
  return any;
}
