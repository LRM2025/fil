import { Vector2, Vector3 } from 'three';

/* The Scene tab's own effects (lookRender.js draws them), each a shader
   over the picture. Those after the tone mapping see it as it shows
   (sRGB). The picture's colours come premultiplied by how much of it is
   there, so the model can sit on a see-through background: each shader
   takes that out (un), works, and puts it back (re); where nothing is
   (light from bloom on a clear background) it works on what's there. */

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const COMMON = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 resolution;
varying vec2 vUv;
vec3 un(vec4 t) { return t.a > 0.004 ? t.rgb / t.a : t.rgb; }
vec4 re(vec3 c, float a) { return vec4(c * (a > 0.004 ? a : 1.0), a); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

const shader = (uniforms, body) => ({
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new Vector2(1, 1) },
    ...uniforms,
  },
  vertexShader: VERTEX,
  fragmentShader: COMMON + body,
});

export const GradeShader = shader(
  {
    contrast: { value: 0 },
    saturation: { value: 0 },
    warmth: { value: 0 },
    brightness: { value: 0 },
  },
  /* glsl */ `
uniform float contrast, saturation, warmth, brightness;
void main() {
  vec4 t = texture2D(tDiffuse, vUv);
  vec3 c = un(t);
  c += brightness * 0.25;
  c = (c - 0.5) * (1.0 + contrast) + 0.5;
  c = mix(vec3(luma(c)), c, 1.0 + saturation);
  c *= vec3(1.0 + warmth * 0.12, 1.0 + warmth * 0.02, 1.0 - warmth * 0.14);
  gl_FragColor = re(clamp(c, 0.0, 1.0), t.a);
}`,
);

/* Painterly (a generalised Kuwahara): each pixel takes a blend of the
   averages of eight sectors of the disc around it, the most even sectors
   counting most, so colour lies in flat strokes and edges stay sharp,
   without the square blocks of the plain filter. `size` the disc's radius
   in pixels (up to 8). */
export const PaintShader = shader(
  { size: { value: 3 } },
  /* glsl */ `
uniform float size;
void main() {
  vec2 px = 1.0 / resolution;
  int r = int(clamp(size, 1.0, 8.0) + 0.5);
  float fr = float(r);
  vec4 mean[8];
  vec3 sq[8];
  float wsum[8];
  for (int k = 0; k < 8; k++) {
    mean[k] = vec4(0.0);
    sq[k] = vec3(0.0);
    wsum[k] = 0.0;
  }
  // Sector weights as polynomials (Kyprianidis et al.): smooth, overlapping.
  float zeta = 2.0 / fr;
  float zc = 0.58;
  float eta = (zeta + cos(zc)) / (sin(zc) * sin(zc));
  float w[8];
  for (int j = -8; j <= 8; j++) {
    if (j < -r || j > r) continue;
    for (int i = -8; i <= 8; i++) {
      if (i < -r || i > r) continue;
      vec2 v = vec2(float(i), float(j)) / fr;
      if (dot(v, v) > 1.0) continue;
      vec4 c = texture2D(tDiffuse, vUv + vec2(float(i), float(j)) * px);
      float vxx = zeta - eta * v.x * v.x;
      float vyy = zeta - eta * v.y * v.y;
      float z;
      z = max(0.0, v.y + vxx); w[0] = z * z;
      z = max(0.0, -v.x + vyy); w[2] = z * z;
      z = max(0.0, -v.y + vxx); w[4] = z * z;
      z = max(0.0, v.x + vyy); w[6] = z * z;
      vec2 d = 0.70710678 * vec2(v.x - v.y, v.x + v.y);
      vxx = zeta - eta * d.x * d.x;
      vyy = zeta - eta * d.y * d.y;
      z = max(0.0, d.y + vxx); w[1] = z * z;
      z = max(0.0, -d.x + vyy); w[3] = z * z;
      z = max(0.0, -d.y + vxx); w[5] = z * z;
      z = max(0.0, d.x + vyy); w[7] = z * z;
      float total = 0.0;
      for (int k = 0; k < 8; k++) total += w[k];
      float g = exp(-3.125 * dot(v, v)) / max(total, 1e-5);
      for (int k = 0; k < 8; k++) {
        float wk = w[k] * g;
        mean[k] += c * wk;
        sq[k] += c.rgb * c.rgb * wk;
        wsum[k] += wk;
      }
    }
  }
  vec4 outc = vec4(0.0);
  float outw = 0.0;
  for (int k = 0; k < 8; k++) {
    if (wsum[k] <= 0.0) continue;
    vec4 m = mean[k] / wsum[k];
    vec3 v = abs(sq[k] / wsum[k] - m.rgb * m.rgb);
    float spread = v.r + v.g + v.b;
    float wk = 1.0 / (1.0 + pow(8000.0 * spread, 4.0));
    outc += m * wk;
    outw += wk;
  }
  gl_FragColor = outw > 0.0 ? outc / outw : texture2D(tDiffuse, vUv);
}`,
);

export const AberrationShader = shader(
  { amount: { value: 0.35 } },
  /* glsl */ `
uniform float amount;
void main() {
  vec2 d = vUv - 0.5;
  vec2 off = d * amount * 0.035;
  vec4 r = texture2D(tDiffuse, vUv + off);
  vec4 g = texture2D(tDiffuse, vUv);
  vec4 b = texture2D(tDiffuse, vUv - off);
  gl_FragColor = vec4(r.r, g.g, b.b, max(max(r.a, g.a), b.a));
}`,
);

export const GlitchShader = shader(
  { amount: { value: 0.4 }, speed: { value: 0.5 }, time: { value: 0 } },
  /* glsl */ `
uniform float amount, speed, time;
float h(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float t = floor(time * (2.0 + speed * 18.0));
  float band = floor(vUv.y * 28.0);
  float on = step(1.0 - amount * 0.4, h(band + t * 7.13));
  float shift = (h(band * 3.1 + t) - 0.5) * 0.09 * amount * on;
  vec2 uv = vec2(fract(vUv.x + shift), vUv.y);
  float split = 0.006 * amount * (on + 0.25);
  vec4 c = texture2D(tDiffuse, uv);
  vec4 r = texture2D(tDiffuse, uv + vec2(split, 0.0));
  vec4 b = texture2D(tDiffuse, uv - vec2(split, 0.0));
  gl_FragColor = vec4(r.r, c.g, b.b, max(max(r.a, c.a), b.a));
}`,
);

export const PixelateShader = shader(
  { size: { value: 6 } },
  /* glsl */ `
uniform float size;
void main() {
  vec2 px = size / resolution;
  gl_FragColor = texture2D(tDiffuse, (floor(vUv / px) + 0.5) * px);
}`,
);

export const HalftoneShader = shader(
  {
    size: { value: 8 },
    angle: { value: 0.785 },
    mono: { value: 0 },
    ink: { value: new Vector3(0.08, 0.08, 0.08) },
  },
  /* glsl */ `
uniform float size, angle, mono;
uniform vec3 ink;
// How much of the dot in this pixel's cell (on a grid turned by a) is
// inked, its size by the picture's value v at the cell's middle.
float cellValue(vec2 fc, float a, int ch, out vec2 inCell) {
  float s = sin(a), c = cos(a);
  vec2 p = vec2(c * fc.x - s * fc.y, s * fc.x + c * fc.y);
  vec2 mid = (floor(p / size) + 0.5) * size;
  inCell = p - mid;
  vec2 back = vec2(c * mid.x + s * mid.y, -s * mid.x + c * mid.y);
  vec3 col = un(texture2D(tDiffuse, back / resolution));
  float k = 1.0 - max(max(col.r, col.g), col.b);
  if (ch == 0) return 1.0 - luma(col);
  if (ch == 4) return k;
  float v = ch == 1 ? 1.0 - col.r : ch == 2 ? 1.0 - col.g : 1.0 - col.b;
  return k < 0.999 ? (v - k) / (1.0 - k) : 0.0;
}
float dotAt(vec2 fc, float a, int ch) {
  vec2 inCell;
  // The lightest tones are paper; past that, a dot covers about as much of
  // its cell as the tone asks (a circle's area grows with r squared).
  float v = clamp((cellValue(fc, a, ch, inCell) - 0.08) / 0.92, 0.0, 1.0);
  if (v <= 0.0) return 0.0;
  float r = size * 0.6 * sqrt(v);
  return 1.0 - smoothstep(r - 0.7, r + 0.7, length(inCell));
}
void main() {
  vec4 t = texture2D(tDiffuse, vUv);
  vec2 fc = vUv * resolution;
  vec3 paper = vec3(0.97, 0.96, 0.93);
  vec3 c;
  if (mono > 0.5) c = mix(paper, ink, dotAt(fc, angle, 0));
  else {
    float cy = dotAt(fc, angle + 0.262, 1);
    float mg = dotAt(fc, angle + 1.309, 2);
    float ye = dotAt(fc, angle, 3);
    float bk = dotAt(fc, angle + 0.785, 4);
    c = paper * vec3(1.0 - cy, 1.0 - mg, 1.0 - ye) * (1.0 - bk * 0.92);
  }
  // Ink lines and deep shadow stay solid, as printed.
  c = mix(c, vec3(0.05), 1.0 - smoothstep(0.03, 0.08, luma(un(t))));
  gl_FragColor = re(c, t.a);
}`,
);

/* Palettes, as they show (sRGB, 0 to 1). */
const rgb = (h) =>
  new Vector3(
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  );
export const PALETTES = {
  gameboy: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  pico: [
    '#000000',
    '#1d2b53',
    '#7e2553',
    '#008751',
    '#ab5236',
    '#5f574f',
    '#c2c3c7',
    '#fff1e8',
    '#ff004d',
    '#ffa300',
    '#ffec27',
    '#00e436',
    '#29adff',
    '#83769c',
    '#ff77a8',
    '#ffccaa',
  ],
  cga: ['#000000', '#55ffff', '#ff55ff', '#ffffff'],
};
export const paletteOf = (name, dark = '#000000', light = '#ffffff') => {
  const list =
    name === 'mono'
      ? ['#000000', '#ffffff']
      : name === 'duo'
        ? [dark, light]
        : PALETTES[name] || PALETTES.cga;
  const out = list.map(rgb);
  while (out.length < 16) out.push(out[out.length - 1].clone());
  return { colors: out, count: list.length };
};

export const DitherShader = shader(
  {
    scale: { value: 2 },
    mode: { value: 0 },
    count: { value: 2 },
    spread: { value: 0.5 },
    pal: { value: paletteOf('mono').colors },
  },
  /* glsl */ `
uniform float scale, mode, count, spread;
uniform vec3 pal[16];
float b2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float b4(vec2 a) { return b2(0.5 * a) * 0.25 + b2(a); }
float b8(vec2 a) { return b4(0.5 * a) * 0.25 + b2(a); }
void main() {
  vec2 cell = floor(vUv * resolution / scale);
  vec4 t = texture2D(tDiffuse, (cell + 0.5) * scale / resolution);
  vec3 c = un(t);
  float th = b8(cell);
  // Light levels spread over the whole range first, so near-white is white.
  float L = smoothstep(0.04, 0.92, luma(c));
  vec3 o;
  if (mode < 0.5) {
    // Two colours: the light one where the picture is lighter than the pattern.
    o = L > th ? pal[1] : pal[0];
  } else if (mode < 1.5) {
    // Shades of one colour, darkest first (Game Boy).
    float n = count - 1.0;
    float i = clamp(floor(pow(L, 1.3) * n + th), 0.0, n);
    o = pal[0];
    for (int k = 1; k < 16; k++) if (float(k) <= i) o = pal[k];
  } else {
    // The nearest of the palette's colours, nudged by the pattern.
    vec3 q = c + (th - 0.5) * spread;
    float best = 1e9;
    o = pal[0];
    for (int k = 0; k < 16; k++) {
      if (float(k) >= count) break;
      vec3 d = q - pal[k];
      float e = dot(d, d * vec3(0.3, 0.59, 0.11));
      if (e < best) { best = e; o = pal[k]; }
    }
  }
  gl_FragColor = re(o, t.a);
}`,
);

export const AsciiShader = shader(
  {
    tFont: { value: null },
    size: { value: 10 },
    glyphs: { value: 10 },
    mono: { value: 0 },
    ink: { value: new Vector3(0.49, 1, 0.6) },
  },
  /* glsl */ `
uniform sampler2D tFont;
uniform float size, glyphs, mono;
uniform vec3 ink;
void main() {
  vec2 fc = vUv * resolution;
  vec2 cell = floor(fc / size);
  vec4 t = texture2D(tDiffuse, (cell + 0.5) * size / resolution);
  vec3 c = un(t);
  float l = clamp(pow(luma(c), 0.7) * 1.2, 0.0, 0.999);
  float i = floor(l * glyphs);
  vec2 inCell = fract(fc / size);
  float g = texture2D(tFont, vec2((i + inCell.x) / glyphs, inCell.y)).r;
  vec3 col = mono > 0.5 ? ink : min(c * 1.25 + 0.05, 1.0);
  gl_FragColor = re(col * g, t.a);
}`,
);

export const ScanlinesShader = shader(
  { amount: { value: 0.35 }, size: { value: 3 } },
  /* glsl */ `
uniform float amount, size;
void main() {
  vec4 t = texture2D(tDiffuse, vUv);
  vec3 c = un(t);
  float line = 0.5 + 0.5 * cos(6.2831853 * vUv.y * resolution.y / size);
  c *= (1.0 - amount * 0.6 * line) * (1.0 + amount * 0.3);
  float x = mod(floor(vUv.x * resolution.x / max(1.0, size / 3.0)), 3.0);
  vec3 mask = vec3(x < 0.5 ? 1.0 : 0.8, x > 0.5 && x < 1.5 ? 1.0 : 0.8, x > 1.5 ? 1.0 : 0.8);
  c *= mix(vec3(1.0), mask, amount * 0.6);
  gl_FragColor = re(clamp(c, 0.0, 1.0), t.a);
}`,
);

export const GrainShader = shader(
  { amount: { value: 0.25 }, time: { value: 0 } },
  /* glsl */ `
uniform float amount, time;
void main() {
  vec4 t = texture2D(tDiffuse, vUv);
  vec3 c = un(t);
  float n = hash(floor(vUv * resolution) + fract(time) * 97.0) - 0.5;
  c += n * amount * 0.28 * (1.0 - luma(c) * 0.5);
  gl_FragColor = re(clamp(c, 0.0, 1.0), t.a);
}`,
);

export const VignetteShader = shader(
  { amount: { value: 0.45 }, softness: { value: 0.5 } },
  /* glsl */ `
uniform float amount, softness;
void main() {
  vec4 t = texture2D(tDiffuse, vUv);
  vec2 d = vUv - 0.5;
  d.x *= resolution.x / resolution.y;
  float v = 1.0 - amount * smoothstep(0.62 - softness * 0.45, 0.95, length(d) * 1.25);
  gl_FragColor = vec4(t.rgb * v, t.a);
}`,
);

/* Ink outlines: edges where depth or the surface's direction jumps, from
   a picture of the scene's normals and depth (lookRender.js's InkPass),
   drawn over the picture (before the tone mapping, so `ink` is linear). */
export const InkShader = {
  uniforms: {
    tDiffuse: { value: null },
    tNormal: { value: null },
    tDepth: { value: null },
    resolution: { value: new Vector2(1, 1) },
    thickness: { value: 1.4 },
    strength: { value: 1 },
    ink: { value: new Vector3(0, 0, 0) },
    near: { value: 0.1 },
    far: { value: 100 },
  },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse, tNormal, tDepth;
uniform vec2 resolution;
uniform float thickness, strength, near, far;
uniform vec3 ink;
varying vec2 vUv;
float lin(float d) { float z = d * 2.0 - 1.0; return (2.0 * near * far) / (far + near - z * (far - near)); }
void main() {
  vec2 px = thickness / resolution;
  float d = lin(texture2D(tDepth, vUv).x);
  vec4 n = texture2D(tNormal, vUv);
  float de = 0.0, ne = 0.0, ae = 0.0;
  vec2 o[4];
  o[0] = vec2(px.x, 0.0); o[1] = vec2(-px.x, 0.0); o[2] = vec2(0.0, px.y); o[3] = vec2(0.0, -px.y);
  for (int i = 0; i < 4; i++) {
    float dd = lin(texture2D(tDepth, vUv + o[i]).x);
    vec4 nn = texture2D(tNormal, vUv + o[i]);
    de += abs(dd - d);
    ne += distance(nn.rgb, n.rgb) * min(nn.a, n.a);
    ae = max(ae, abs(nn.a - n.a));
  }
  // Silhouettes, steps in depth and creases; not every small turn of a
  // detailed surface.
  float edge = max(max(smoothstep(0.03, 0.08, de / max(d, 1e-4)) * n.a, smoothstep(1.1, 1.8, ne)), step(0.5, ae));
  float e = clamp(edge * strength, 0.0, 1.0);
  vec4 t = texture2D(tDiffuse, vUv);
  gl_FragColor = vec4(t.rgb * (1.0 - e) + ink * e, t.a * (1.0 - e) + e);
}`,
};
