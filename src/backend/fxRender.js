import { normEffect, pixelList, rgbOf } from './effects.js';

/* Pixel effects (effects.js) drawn on the graphics card: a picture, a
   video's frame or a canvas is read into a texture, made the size it's
   drawn (`w` × `h`), then each effect is one pass over it, in order, and
   the last is drawn on a canvas the caller draws from. Brightness,
   contrast, saturation, hue, black and white, sepia and invert are the
   sums CSS's filters do, so a layer looks as it did with them. One WebGL2
   canvas does it for the whole tab (the editor's stage, the export, the
   Layers editor), taking each picture as it comes: what it gives back is
   good until the next one. Where there's no WebGL2 (a test, an old
   browser) it gives back null, and callers draw what CSS can. */

const VS = `#version 300 es
in vec2 p;
uniform vec4 u_rect;
uniform float u_flip;
out vec2 uv;
out vec2 q;
void main() {
  vec2 s = p * 0.5 + 0.5;
  q = vec2(s.x, u_flip > 0.5 ? 1.0 - s.y : s.y);
  uv = u_rect.xy + q * u_rect.zw;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// Each pass's start: what it reads (`t`, the part `u_rect` of it, a texel
// `u_px`), where on what's made it is (`q`, 0–1 from the top left; `u_out`
// pixels in all), its settings, and sums the passes share.
const HEAD = `#version 300 es
precision highp float;
uniform sampler2D t;
uniform vec4 u_rect;
uniform vec2 u_px;
uniform vec2 u_out;
uniform vec4 u_view;
uniform float u_v, u_s, u_f, u_a, u_o, u_k, u_seed;
uniform vec3 u_c;
in vec2 uv;
in vec2 q;
out vec4 o;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec4 at(vec2 p) { return texture(t, clamp(p, u_rect.xy + 0.5 * u_px, u_rect.xy + u_rect.zw - 0.5 * u_px)); }
float hash(vec2 p) { vec3 a = fract(vec3(p.xyx) * 0.1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
`;
const pass = (body) => `${HEAD}void main() {
  vec4 c = at(uv);
  ${body}
  o = vec4(clamp(c.rgb, 0.0, 1.0), c.a);
}`;
// A filter or shader (effects.js): `x` the colour to make of `c`, `l` its
// lightness, as much of it as its amount says. Its sums share these.
const MADE = `vec3 sat(vec3 a, float s) { return mix(vec3(luma(a)), a, s); }
vec3 curve(vec3 a, float k) { vec3 b = clamp(a, 0.0, 1.0); return mix(a, b * b * (3.0 - 2.0 * b), k); }
float edges(float reach) {
  vec2 d = u_px * max(1.0, reach);
  float tl = luma(at(uv + d * vec2(-1.0, -1.0)).rgb), t = luma(at(uv + d * vec2(0.0, -1.0)).rgb), tr = luma(at(uv + d * vec2(1.0, -1.0)).rgb);
  float ml = luma(at(uv + d * vec2(-1.0, 0.0)).rgb), mr = luma(at(uv + d * vec2(1.0, 0.0)).rgb);
  float bl = luma(at(uv + d * vec2(-1.0, 1.0)).rgb), b = luma(at(uv + d * vec2(0.0, 1.0)).rgb), br = luma(at(uv + d * vec2(1.0, 1.0)).rgb);
  return length(vec2(tr + 2.0 * mr + br - tl - 2.0 * ml - bl, bl + 2.0 * b + br - tl - 2.0 * t - tr));
}
`;
const made = (body) => `${HEAD}${MADE}void main() {
  vec4 c = at(uv);
  vec3 x = c.rgb;
  float l = luma(x);
  ${body}
  o = vec4(clamp(mix(c.rgb, x, u_v / 100.0), 0.0, 1.0), c.a);
}`;
// CSS's colour matrices (Filter Effects 1), as GLSL's columns.
const SHADERS = {
  copy: pass(''),
  present: `${HEAD}void main() { vec4 c = at(uv); o = vec4(clamp(c.rgb, 0.0, 1.0) * c.a, c.a); }`,
  exposure: pass(
    'c.rgb = srgb(lin(clamp(c.rgb, 0.0, 1.0)) * exp2(u_v / 50.0));',
  ),
  brightness: pass('c.rgb *= 1.0 + u_v / 100.0;'),
  contrast: pass('c.rgb = (c.rgb - 0.5) * (1.0 + u_v / 100.0) + 0.5;'),
  highlights: pass(
    'float w = smoothstep(0.35, 1.0, luma(c.rgb)); c.rgb += u_v / 100.0 * w * 0.35;',
  ),
  shadows: pass(
    'float w = 1.0 - smoothstep(0.0, 0.6, luma(c.rgb)); c.rgb += u_v / 100.0 * w * 0.35;',
  ),
  saturation: pass(`float s = 1.0 + u_v / 100.0;
  c.rgb = mat3(0.213 + 0.787 * s, 0.213 - 0.213 * s, 0.213 - 0.213 * s,
               0.715 - 0.715 * s, 0.715 + 0.285 * s, 0.715 - 0.715 * s,
               0.072 - 0.072 * s, 0.072 - 0.072 * s, 0.072 + 0.928 * s) * c.rgb;`),
  // More to the colours that have less (skin and the sky kept from going
  // loud).
  vibrance:
    pass(`float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float k = u_v / 100.0 * (1.0 - (mx - mn)) * 1.4;
  c.rgb = mix(vec3(luma(c.rgb)), c.rgb, 1.0 + k);`),
  warmth: pass(
    'float w = u_v / 100.0; c.rgb *= vec3(1.0 + 0.16 * w, 1.0 + 0.03 * w, 1.0 - 0.18 * w);',
  ),
  tint: pass(
    'float w = u_v / 100.0; c.rgb *= vec3(1.0 + 0.08 * w, 1.0 - 0.14 * w, 1.0 + 0.08 * w);',
  ),
  hue: pass(`float a = radians(u_v), cs = cos(a), sn = sin(a);
  c.rgb = mat3(0.213 + cs * 0.787 - sn * 0.213, 0.213 - cs * 0.213 + sn * 0.143, 0.213 - cs * 0.213 - sn * 0.787,
               0.715 - cs * 0.715 - sn * 0.715, 0.715 + cs * 0.285 + sn * 0.140, 0.715 - cs * 0.715 + sn * 0.715,
               0.072 - cs * 0.072 + sn * 0.928, 0.072 - cs * 0.072 - sn * 0.283, 0.072 + cs * 0.928 + sn * 0.072) * c.rgb;`),
  mono: pass(`float g = 1.0 - u_v / 100.0;
  c.rgb = mat3(0.2126 + 0.7874 * g, 0.2126 - 0.2126 * g, 0.2126 - 0.2126 * g,
               0.7152 - 0.7152 * g, 0.7152 + 0.2848 * g, 0.7152 - 0.7152 * g,
               0.0722 - 0.0722 * g, 0.0722 - 0.0722 * g, 0.0722 + 0.9278 * g) * c.rgb;`),
  sepia: pass(`float g = 1.0 - u_v / 100.0;
  c.rgb = mat3(0.393 + 0.607 * g, 0.349 - 0.349 * g, 0.272 - 0.272 * g,
               0.769 - 0.769 * g, 0.686 + 0.314 * g, 0.534 - 0.534 * g,
               0.189 - 0.189 * g, 0.168 - 0.168 * g, 0.131 + 0.869 * g) * c.rgb;`),
  invert: pass('float a = u_v / 100.0; c.rgb = a + c.rgb * (1.0 - 2.0 * a);'),
  overlay: pass('c.rgb = mix(c.rgb, u_c, u_v / 100.0);'),
  // The picture less a soft copy of itself, a pixel of the layer's out.
  sharpen: pass(`vec2 d = u_px * max(1.0, u_k);
  vec3 b = c.rgb * 0.25
    + (at(uv + vec2(d.x, 0.0)).rgb + at(uv - vec2(d.x, 0.0)).rgb + at(uv + vec2(0.0, d.y)).rgb + at(uv - vec2(0.0, d.y)).rgb) * 0.125
    + (at(uv + d).rgb + at(uv - d).rgb + at(uv + vec2(d.x, -d.y)).rgb + at(uv + vec2(-d.x, d.y)).rgb) * 0.0625;
  c.rgb += (c.rgb - b) * u_v / 100.0 * 2.5;`),
  // Grain the layer's size `u_s` pixels, strongest in the mid tones, a new
  // pattern each frame (`u_seed`).
  grain: pass(`vec2 cell = floor(q * u_out / max(1.0, u_s * u_k));
  float n = hash(cell + u_seed * 37.0) + hash(cell * 1.7 + u_seed * 11.0 + 5.3) - 1.0;
  float l = luma(c.rgb);
  c.rgb += n * u_v / 100.0 * 0.28 * (1.0 - 0.6 * pow(abs(2.0 * l - 1.0), 2.0));`),
  pixelate: `${HEAD}void main() {
  vec2 b = vec2(max(1.0, u_s * u_k));
  vec2 m = (floor(q * u_out / b) + 0.5) * b / u_out;
  vec4 c = at(u_rect.xy + clamp(m, 0.0, 1.0) * u_rect.zw);
  o = vec4(clamp(c.rgb, 0.0, 1.0), c.a);
}`,
  // Lit by how near a pixel is to an edge that faces the light (from `u_a`
  // degrees, 0 above, 90 the right), looking `u_s` of the layer's pixels that
  // way for where the layer ends. Its alpha, and all that's further in, stay.
  rim_light:
    pass(`float r = radians(u_a), e = max(0.02, u_f / 100.0), lit = 0.0;
  vec2 d = vec2(sin(r), -cos(r)) * max(1.0, u_s * u_k) * u_px;
  for (int i = 1; i <= 32; i++) {
    float t = float(i) / 32.0;
    lit = max(lit, (1.0 - at(uv + d * t).a) * (1.0 - smoothstep(1.0 - e, 1.0, t)));
  }
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - u_c * lit * u_o / 100.0);`),
  // Darker (or lighter) toward the edges of what shows (`u_view`), an
  // ellipse its shape.
  vignette:
    pass(`vec2 mid = (u_view.xy + u_view.zw) * 0.5, hs = max((u_view.zw - u_view.xy) * 0.5, vec2(1e-3));
  float d = length((q - mid) / hs);
  float r0 = 1.25 - u_s / 100.0;
  float k = smoothstep(r0, r0 + 0.05 + 0.95 * u_f / 100.0, d) * u_v / 100.0;
  c.rgb = k > 0.0 ? c.rgb * (1.0 - k) : mix(c.rgb, vec3(1.0), -k);`),
  /* Filters. */
  film: made(`x = curve(sat(x, 0.88), 0.55);
  x = mix(x * vec3(0.94, 1.0, 1.06), x * vec3(1.05, 1.0, 0.92), smoothstep(0.2, 0.8, l));
  x = x * 0.93 + 0.045;`),
  golden: made(
    `x = curve(x * vec3(1.1, 1.0, 0.84), 0.35) * 0.96 + vec3(0.04, 0.02, 0.0);`,
  ),
  cool: made(`x = sat(curve(x * vec3(0.92, 0.99, 1.1), 0.25), 0.92);`),
  faded: made(`x = sat(x, 0.78) * 0.78 + 0.13;`),
  vivid: made(`x = curve(sat(x, 1.3), 0.4);`),
  teal_orange:
    made(`x = mix(x * vec3(0.82, 1.02, 1.14), x * vec3(1.14, 1.0, 0.84), smoothstep(0.25, 0.75, l));
  x = curve(sat(x, 1.12), 0.3);`),
  noir: made(`x = curve(curve(vec3(l), 1.0), 0.6);
  x *= 1.0 - smoothstep(0.45, 1.1, length(q - 0.5) * 1.4) * 0.55;`),
  silver: made(`x = curve(vec3(l) * 0.86 + 0.09, 0.3);`),
  retro: made(
    `x = sat(vec3(pow(max(x.r, 0.0), 0.85), x.g * 0.96 + 0.02, x.b * 0.82 + 0.1), 0.85);`,
  ),
  // Its light blooming over what's round it.
  dream: made(`vec2 d = u_px * 24.0 * max(u_k, 0.25);
  vec3 b = (at(uv + d * vec2(1.0, 0.0)).rgb + at(uv + d * vec2(-1.0, 0.0)).rgb + at(uv + d * vec2(0.0, 1.0)).rgb + at(uv + d * vec2(0.0, -1.0)).rgb
    + at(uv + d * vec2(0.7, 0.7)).rgb + at(uv + d * vec2(-0.7, 0.7)).rgb + at(uv + d * vec2(0.7, -0.7)).rgb + at(uv + d * vec2(-0.7, -0.7)).rgb) / 8.0;
  x = sat(1.0 - (1.0 - x) * (1.0 - b * 0.45), 0.92);`),
  /* Shaders. */
  // Ink dots as large as it's dark, on a turned grid `u_s` of the layer's
  // pixels apart, on paper.
  halftone:
    made(`float a = radians(30.0), cs = cos(a), sn = sin(a), size = max(2.0, u_s * u_k);
  vec2 p = q * u_out;
  vec2 f = fract(vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y) / size) - 0.5;
  float r = sqrt(max(1.0 - l, 0.0)) * 0.72, e = 1.5 / size;
  x = mix(vec3(0.96, 0.95, 0.92), vec3(0.07, 0.08, 0.1), smoothstep(r + e, r - e, length(f)));`),
  // One bit, by a Bayer matrix, cells `u_s` of the layer's pixels square.
  dither: made(`float size = max(1.0, u_s * u_k);
  vec2 cell = floor(q * u_out / size);
  float m = luma(at(u_rect.xy + clamp((cell + 0.5) * size / u_out, 0.0, 1.0) * u_rect.zw).rgb);
  vec2 b = mod(cell, 4.0);
  float t = (mod(b.x * 2.0 + b.y * 3.0, 4.0) * 4.0 + mod(b.x * 3.0 + b.y * 2.0 + floor(b.y / 2.0) * 2.0, 4.0) + 0.5) / 16.0;
  x = m > t ? vec3(0.96, 0.95, 0.92) : vec3(0.07, 0.08, 0.1);`),
  posterize: made(
    `float n = max(1.0, u_s - 1.0); x = floor(clamp(x, 0.0, 1.0) * n + 0.5) / n;`,
  ),
  // Its red and blue pulled apart, `u_s` of the layer's pixels.
  rgb_split: made(
    `vec2 d = vec2(u_s * u_k, 0.0) * u_px; x = vec3(at(uv + d).r, x.g, at(uv - d).b);`,
  ),
  // Scanlines `u_s` of the layer's pixels apart, a stripe of red, green and
  // blue across them, the tube's edges darker.
  crt: made(`float size = max(1.5, u_s * u_k);
  x *= 0.72 + 0.28 * sin(q.y * u_out.y / size * 6.28318);
  float m = mod(floor(q.x * u_out.x / max(1.0, size / 2.0)), 3.0);
  x *= vec3(m < 0.5 ? 1.12 : 0.92, m >= 0.5 && m < 1.5 ? 1.12 : 0.92, m >= 1.5 ? 1.12 : 0.92) * 1.28;
  x *= 1.0 - smoothstep(0.55, 1.05, length(q - 0.5) * 1.4) * 0.6;`),
  // Bands of the picture knocked sideways, fresh every few frames.
  glitch: made(`float t = floor(u_seed / 3.0), band = floor(q.y * 20.0);
  float on = step(0.82, hash(vec2(band, t)));
  vec2 p = uv + vec2((hash(vec2(band + 3.0, t)) - 0.5) * 0.14 * on, 0.0) * u_rect.zw;
  float d = (0.004 + 0.012 * on) * u_rect.z;
  x = vec3(at(p + vec2(d, 0.0)).r, at(p).g, at(p - vec2(d, 0.0)).b);`),
  thermal: made(`float t = clamp(l, 0.0, 1.0) * 4.0;
  x = t < 1.0 ? mix(vec3(0.03, 0.02, 0.25), vec3(0.45, 0.05, 0.6), t) : t < 2.0 ? mix(vec3(0.45, 0.05, 0.6), vec3(0.95, 0.2, 0.2), t - 1.0) : t < 3.0 ? mix(vec3(0.95, 0.2, 0.2), vec3(1.0, 0.75, 0.1), t - 2.0) : mix(vec3(1.0, 0.75, 0.1), vec3(1.0, 1.0, 0.9), t - 3.0);`),
  // Pencil on paper: its edges, a line `u_s` of the layer's pixels wide.
  sketch: made(
    `float e = edges(u_s * u_k); x = vec3(0.98, 0.97, 0.94) * (1.0 - smoothstep(0.1, 0.42, e));`,
  ),
  // Its edges lit in their own colours, on the dark.
  neon: made(
    `float e = edges(u_s * u_k); x = sat(c.rgb, 1.6) * smoothstep(0.06, 0.34, e) * 2.4;`,
  ),
};

/** The passes it can draw, by effect id (and its own copy and present). */
// A camera lifted out of a recording (video/liftFill.js): what's under it
// wasn't recorded, so it's filled from round it. First the colours just
// outside the hole, each a little averaged so a compression speck there
// doesn't reach across; then each pixel in the hole leans on the nearest of
// them, and, for a screen (`u_lines`), on the two either side of it across
// and the two above and below it, whichever two agree, so a panel's edge
// or a hairline runs on through. Its edge fades into the picture.
export const FILL_POINTS = 72;
// A blur's pass: one way across, as a canvas's filter blurs. What it reads
// is premultiplied, so a see-through edge doesn't go dark.
const GAUSS = `${HEAD}uniform vec2 u_dir;
uniform float u_sigma;
void main() {
  vec4 sum = vec4(0.0);
  float all_ = 0.0;
  int r = int(ceil(u_sigma * 3.0));
  for (int i = -r; i <= r; i++) {
    float g = exp(-0.5 * float(i * i) / (u_sigma * u_sigma));
    sum += at(uv + u_dir * float(i)) * g;
    all_ += g;
  }
  o = sum / all_;
}`;
// A brightness matte's pass (video/trackMattes.js): as see-through as the
// picture is dark, its brightness over black (what it reads is
// premultiplied) its opacity.
const LUMA = `${HEAD}void main() { vec4 c = at(uv); o = vec4(0.0, 0.0, 0.0, clamp(luma(c.rgb), 0.0, 1.0)); }`;
const FILLS = {
  'fill-ring': `#version 300 es
precision highp float;
uniform sampler2D t;
uniform vec2 u_pts[${FILL_POINTS}];
uniform vec2 u_spread;
out vec4 o;
void main() {
  vec2 p = u_pts[int(gl_FragCoord.x)];
  vec3 s = vec3(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) s += texture(t, clamp(p + vec2(float(i), float(j)) * u_spread, 0.0, 1.0)).rgb;
  o = vec4(s / 9.0, 1.0);
}`,
  'fill-hole': `#version 300 es
precision highp float;
uniform sampler2D t;
uniform sampler2D u_ring;
uniform vec2 u_pts[${FILL_POINTS}];
uniform vec2 u_size;
uniform vec4 u_box;
uniform float u_r, u_grow, u_soft, u_lines;
in vec2 uv;
out vec4 o;
float edge(vec2 d) {
  vec2 q = abs(d) - u_box.zw + u_r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_r;
}
// Half the hole's width this far from its middle down (or its height, across).
float half_(float d, float a, float b, float r) {
  float k = abs(d) - (b - r);
  return k <= 0.0 ? a : a - r + sqrt(max(0.0, r * r - k * k));
}
vec3 along(vec2 p, vec2 dir) {
  vec3 s = vec3(0.0);
  for (int i = -2; i <= 2; i++) s += texture(t, clamp((p + dir * float(i)) / u_size, 0.0, 1.0)).rgb;
  return s / 5.0;
}
float gap(vec3 a, vec3 b) {
  vec3 d = abs(a - b) * 255.0;
  return d.r + d.g + d.b;
}
void main() {
  vec2 p = uv * u_size;
  vec2 d = p - u_box.xy;
  float a = 1.0 - smoothstep(u_grow, u_grow + u_soft, edge(d));
  if (a <= 0.0) {
    o = vec4(0.0);
    return;
  }
  vec3 sum = vec3(0.0);
  float w = 0.0;
  for (int i = 0; i < ${FILL_POINTS}; i++) {
    vec2 q = u_pts[i] * u_size - p;
    float dd = dot(q, q) + 1.0;
    float k = 1.0 / (dd * sqrt(dd));
    sum += k * texelFetch(u_ring, ivec2(i, 0), 0).rgb;
    w += k;
  }
  vec3 c = sum / w;
  if (u_lines > 0.5) {
    float out_ = u_grow + u_soft;
    float hx = u_box.z + out_, hy = u_box.w + out_, r = u_r + out_;
    float across = half_(d.y, hx, hy, r), down = half_(d.x, hy, hx, r);
    vec3 L = along(vec2(u_box.x - across, p.y), vec2(0.0, 1.0)), R = along(vec2(u_box.x + across, p.y), vec2(0.0, 1.0));
    vec3 T = along(vec2(p.x, u_box.y - down), vec2(1.0, 0.0)), B = along(vec2(p.x, u_box.y + down), vec2(1.0, 0.0));
    float gh = gap(L, R), gv = gap(T, B);
    float wh = 1.0 / (64.0 + gh * gh), wv = 1.0 / (64.0 + gv * gv);
    vec3 H = mix(L, R, clamp((d.x + across) / (2.0 * across), 0.0, 1.0)), V = mix(T, B, clamp((d.y + down) / (2.0 * down), 0.0, 1.0));
    c = mix(c, (H * wh + V * wv) / (wh + wv), max(0.0, 1.0 - min(gh, gv) / 36.0));
  }
  o = vec4(clamp(c, 0.0, 1.0) * a, a);
}`,
};

export const FX_SHADERS = Object.keys(SHADERS);
/** Each pass's fragment shader, by id: the server's copy of their sums
    (server/imageEffects.js) is tested against them. */
export const FX_SOURCES = SHADERS;

let state = null;
let failed = false;
/** The graphics card's canvas, its passes and textures, made once. */
function setup() {
  if (state || failed) return state;
  try {
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(256, 256)
        : typeof document !== 'undefined'
          ? document.createElement('canvas')
          : null;
    const gl = canvas?.getContext('webgl2', {
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      antialias: false,
      alpha: true,
      depth: false,
      stencil: false,
    });
    if (!gl) throw new Error('No WebGL2');
    // Passes made side by side, off the page's thread, where the browser
    // can (each had held the page up until it was made, ~90 ms on a Mac):
    // a pass's shaders are then checked once, when it's linked.
    const par = gl.getExtension('KHR_parallel_shader_compile');
    const vs = shader(gl, gl.VERTEX_SHADER, VS, !par);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    // Half floats between passes when it can draw into them (no banding
    // after a few), else bytes.
    const half =
      !!gl.getExtension('EXT_color_buffer_float') ||
      !!gl.getExtension('EXT_color_buffer_half_float');
    state = {
      canvas,
      gl,
      par,
      vs,
      buf,
      half,
      progs: {},
      src: gl.createTexture(),
      pp: [null, null],
      cw: 0,
      ch: 0,
      max: Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096),
    };
    canvas.addEventListener?.('webglcontextlost', (e) => {
      e.preventDefault();
      state = null;
    });
    return state;
  } catch {
    failed = true;
    return null;
  }
}
function shader(gl, type, src, check = true) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (check && !gl.getShaderParameter(s, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(s) || 'A shader didn’t compile');
  return s;
}
// Pass `id`, made the first time it's asked for and ready once linked.
// `soon` (the editor's stage, as it draws): not waited for, null until
// the graphics card says it's made.
function program(S, id, soon = false) {
  const P = (S.progs[id] ||= begin(S, id));
  if (P.u) return P;
  if (
    soon &&
    !(S.par && S.gl.getProgramParameter(P.p, S.par.COMPLETION_STATUS_KHR))
  )
    return null;
  const { gl } = S;
  if (!gl.getProgramParameter(P.p, gl.LINK_STATUS))
    throw new Error(
      gl.getProgramInfoLog(P.p) ||
        gl.getShaderInfoLog(P.fs) ||
        'A shader didn’t link',
    );
  const u = {};
  for (const n of [
    't',
    'u_dir',
    'u_sigma',
    'u_rect',
    'u_flip',
    'u_px',
    'u_out',
    'u_view',
    'u_v',
    'u_s',
    'u_f',
    'u_a',
    'u_o',
    'u_k',
    'u_seed',
    'u_c',
    'u_pts',
    'u_spread',
    'u_ring',
    'u_size',
    'u_box',
    'u_r',
    'u_grow',
    'u_soft',
    'u_lines',
  ])
    u[n] = gl.getUniformLocation(P.p, n);
  P.u = u;
  return P;
}
// Pass `id` sent to be made (nothing waited for where passes are made
// side by side).
function begin(S, id) {
  const { gl } = S;
  const p = gl.createProgram();
  const fs = shader(
    gl,
    gl.FRAGMENT_SHADER,
    id === 'gauss' ? GAUSS : id === 'luma' ? LUMA : SHADERS[id] || FILLS[id],
    !S.par,
  );
  gl.attachShader(p, S.vs);
  gl.attachShader(p, fs);
  gl.bindAttribLocation(p, 0, 'p');
  gl.linkProgram(p);
  return { p, fs, u: null };
}

/* Made ahead. The first frame of the editor's stage with a look had made
   the graphics card's canvas and the look's passes as it drew, holding the
   page up 200 to 400 ms (a pinch on the timeline stopped dead). Now what
   an edit's looks need is made in time the page has spare, the stage
   draws what CSS can of a look until it's ready (pixelsNow), and is told
   when it is (onPixelsReady). */
const wanted = new Set();
const readyFns = new Set();
let warmTimer = 0;
const spare = (fn) =>
  typeof requestIdleCallback === 'function'
    ? requestIdleCallback(fn, { timeout: 400 })
    : setTimeout(fn, 30);
// The passes effects `list` (effects.js) are drawn with (fxPixels).
const passesOf = (list) => [
  'copy',
  'present',
  ...new Set(pixelList(list).map((e) => e.t)),
];
/** The passes looks `list` are drawn with, to make ahead (warmPasses). */
export const lookPasses = (list) => passesOf(list);
/** The graphics card's canvas and the passes effects `list` need, made
    ahead in time the page has spare. */
export function warmPixels(list) {
  warmPasses(passesOf(list));
}
/* A brightness matte's pass (fxLuma) and a lifted camera's fill's (fxFill),
   made ahead the same way: their first frame on the stage made them as it
   drew, as looks' had (video/player.js asks for them). */
export const LUMA_PASSES = ['luma'],
  FILL_PASSES = ['fill-ring', 'fill-hole'];
/** The graphics card's canvas and passes `ids`, made ahead in time the page
    has spare. */
export function warmPasses(ids) {
  if (
    failed ||
    (typeof OffscreenCanvas === 'undefined' && typeof document === 'undefined')
  )
    return;
  if (state && ids.every((id) => state.progs[id]?.u)) return;
  for (const id of ids) wanted.add(id);
  if (!warmTimer) warmTimer = spare(warm);
}
// Whether passes `ids` can be drawn now with nothing waited for: else
// they're made ahead (warmPasses) and false (onPixelsReady says when).
function readyNow(ids) {
  try {
    if (state && ids.every((id) => program(state, id, true))) return true;
  } catch {
    return false;
  }
  warmPasses(ids);
  return false;
}
// Asked after each frame whether they're made; past about 4 s of that,
// finished one each spare moment, as where they can't be made side by side.
let asked = 0;
function warm() {
  warmTimer = 0;
  const S = setup();
  if (!S) return wanted.clear();
  const sideBySide = S.par && asked < 250;
  for (const id of wanted) {
    try {
      const P = program(S, id, true);
      if (P || !sideBySide) {
        if (!P) program(S, id);
        wanted.delete(id);
        if (!sideBySide) break;
      }
    } catch {
      wanted.delete(id);
    }
  }
  if (wanted.size) {
    asked++;
    warmTimer = sideBySide ? setTimeout(warm, 16) : spare(warm);
    return;
  }
  asked = 0;
  for (const fn of readyFns) fn();
}
/** Settled once passes `ids` are made ahead (warmPasses), at most `most` ms
    on: what's drawn once and kept (a video edit's cover on the canvas) waits
    for them this way, never holding the page up, then draws them on the
    card as it always has. */
export function passesReady(ids, most = 4000) {
  if (failed || !ids.length || readyNow(ids)) return Promise.resolve();
  return new Promise((done) => {
    let off = null;
    const finish = () => {
      clearTimeout(timer);
      off?.();
      done();
    };
    const timer = setTimeout(finish, most);
    off = onPixelsReady(() => readyNow(ids) && finish());
  });
}
/** Whether effects `list` can be drawn on the graphics card now without
    waiting for it (the editor's stage, as it draws): when they can't yet,
    they're made ahead (warmPixels), and onPixelsReady says when. */
export function pixelsNow(list) {
  return !failed && readyNow(passesOf(list));
}
/** `fn` called each time passes made ahead are ready. Gives the way to
    stop it. */
export function onPixelsReady(fn) {
  readyFns.add(fn);
  return () => readyFns.delete(fn);
}
// A texture `w` × `h` (at least) to draw a pass into, kept and grown.
function target(S, i, w, h) {
  const { gl } = S;
  let x = S.pp[i];
  if (x && x.w >= w && x.h >= h) return x;
  if (x) {
    gl.deleteTexture(x.tex);
    gl.deleteFramebuffer(x.fb);
  }
  const W = Math.max(w, x?.w || 0),
    H = Math.max(h, x?.h || 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    S.half ? gl.RGBA16F : gl.RGBA8,
    W,
    H,
    0,
    gl.RGBA,
    S.half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
    null,
  );
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    tex,
    0,
  );
  return (S.pp[i] = { tex, fb, w: W, h: H });
}
const sizeOf = (src) => [
  src.videoWidth || src.naturalWidth || src.displayWidth || src.width || 0,
  src.videoHeight || src.naturalHeight || src.displayHeight || src.height || 0,
];

/** Whether pixel effects can be drawn here. */
export const canPixels = () => !!setup();

/** Picture `src` (an image, a bitmap, a video or its frame, a canvas) with
    the pixel effects of `list` drawn on it, `w` × `h` pixels (as large as
    it's drawn; no larger than the picture): `rect` the part of it used
    ([x0, y0, x1, y1], shares), `k` pixels made to each of the layer's (its
    lengths: grain, pixelate, sharpen), `view` the part of what's made that
    shows ([x0, y0, x1, y1], shares: a vignette's edges), `seed` a new
    grain each frame. Gives `{ img, sx, sy, sw, sh }` to draw from (good
    until the next call), or null when there's nothing to draw or no way
    to. */
export function fxPixels(
  src,
  list,
  { w, h, rect, k = 1, view, seed = 0 } = {},
) {
  const fx = pixelList(list);
  if (!fx.length || !src) return null;
  const S = setup();
  if (!S) return null;
  const [iw, ih] = sizeOf(src);
  if (!(iw > 0 && ih > 0)) return null;
  const r = Array.isArray(rect) ? rect : [0, 0, 1, 1];
  w = w || iw * (r[2] - r[0]);
  h = h || ih * (r[3] - r[1]);
  // No larger than the card takes, its shape kept.
  const over = Math.max(w, h) / S.max;
  if (over > 1) {
    w /= over;
    h /= over;
    k /= over;
  }
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  const { gl } = S;
  try {
    // The picture, in a texture with smaller copies of itself when it's
    // drawn much smaller (no shimmer).
    gl.bindTexture(gl.TEXTURE_2D, S.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const small =
      (iw * (r[2] - r[0])) / w > 1.5 || (ih * (r[3] - r[1])) / h > 1.5;
    if (small) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, S.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const v = Array.isArray(view) ? view : [0, 0, 1, 1];
    const run = (id, from, into, e = {}) => {
      const P = program(S, id);
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      gl.uniform1i(P.u.t, 0);
      gl.uniform4f(P.u.u_rect, ...from.rect);
      gl.uniform2f(P.u.u_px, 1 / from.w, 1 / from.h);
      gl.uniform2f(P.u.u_out, w, h);
      gl.uniform4f(P.u.u_view, v[0], v[1], v[2], v[3]);
      gl.uniform1f(P.u.u_flip, into ? 0 : 1);
      gl.uniform1f(P.u.u_v, e.v ?? 0);
      gl.uniform1f(P.u.u_s, e.s ?? 0);
      gl.uniform1f(P.u.u_f, e.f ?? 0);
      gl.uniform1f(P.u.u_a, e.a ?? 0);
      gl.uniform1f(P.u.u_o, e.o ?? 0);
      gl.uniform1f(P.u.u_k, k);
      gl.uniform1f(P.u.u_seed, seed % 997);
      const [cr, cg, cb] = rgbOf(e.c);
      gl.uniform3f(P.u.u_c, cr / 255, cg / 255, cb / 255);
      if (into) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, into.fb);
        gl.viewport(0, 0, w, h);
      } else {
        // The canvas: grown when it's too small, what's made at its top left.
        if (S.cw < w || S.ch < h) {
          S.cw = S.canvas.width = Math.max(S.cw, w);
          S.ch = S.canvas.height = Math.max(S.ch, h);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, S.ch - h, w, h);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const a = target(S, 0, w, h),
      b = target(S, 1, w, h);
    const read = (x) => ({
      tex: x.tex,
      w: x.w,
      h: x.h,
      rect: [0, 0, w / x.w, h / x.h],
    });
    run(
      'copy',
      {
        tex: S.src,
        w: iw,
        h: ih,
        rect: [r[0], r[1], r[2] - r[0], r[3] - r[1]],
      },
      a,
    );
    let from = a,
      into = b;
    for (const e of fx) {
      run(e.t, read(from), into, normEffect(e));
      [from, into] = [into, from];
    }
    run('present', read(from), null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { img: S.canvas, sx: 0, sy: 0, sw: w, sh: h };
  } catch {
    return null;
  }
}

/** Canvas or picture `src` blurred by `spread` of its pixels, its edges carried
    on: { img, sx, sy, sw, sh } to draw straight away, or null where there's no
    graphics card. What a canvas's `filter` does where it has none (Safari), at
    a video's speed: a wide blur is worked out smaller, which looks the same. */
export function fxBlur(src, spread) {
  const S = setup();
  if (!S) return null;
  const [w, h] = sizeOf(src);
  if (!(w > 0 && h > 0) || w > S.max || h > S.max) return null;
  const k = Math.min(1, 4 / spread);
  const sw = Math.max(1, Math.round(w * k)),
    sh = Math.max(1, Math.round(h * k));
  const { gl } = S;
  try {
    gl.bindTexture(gl.TEXTURE_2D, S.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (k < 0.75) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      k < 0.75 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, S.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const run = (id, from, into, dir) => {
      const P = program(S, id);
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      gl.uniform1i(P.u.t, 0);
      gl.uniform4f(P.u.u_rect, ...from.rect);
      gl.uniform2f(P.u.u_px, 1 / from.w, 1 / from.h);
      gl.uniform1f(P.u.u_flip, into ? 0 : 1);
      if (dir) {
        gl.uniform2f(P.u.u_dir, dir[0], dir[1]);
        gl.uniform1f(P.u.u_sigma, spread * k);
      }
      if (into) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, into.fb);
        gl.viewport(0, 0, sw, sh);
      } else {
        if (S.cw < w || S.ch < h) {
          S.cw = S.canvas.width = Math.max(S.cw, w);
          S.ch = S.canvas.height = Math.max(S.ch, h);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, S.ch - h, w, h);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const a = target(S, 0, sw, sh),
      b = target(S, 1, sw, sh);
    const read = (x) => ({
      tex: x.tex,
      w: x.w,
      h: x.h,
      rect: [0, 0, sw / x.w, sh / x.h],
    });
    run('gauss', { tex: S.src, w, h, rect: [0, 0, 1, 1] }, a, [1 / sw, 0]);
    run('gauss', read(a), b, [0, 1 / b.h]);
    run('copy', read(b), null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { img: S.canvas, sx: 0, sy: 0, sw: w, sh: h };
  } catch {
    return null;
  }
}

/** Picture `src` (a canvas) as a brightness matte: black, as opaque as it's
    bright over black (video/trackMattes.js), its size. Gives `{ img, sx,
    sy, sw, sh }` to draw straight away, or null where there's no graphics
    card, or (`soon`: the editor's stage) while its pass is still being
    made ahead. */
export function fxLuma(src, { soon = false } = {}) {
  if (soon && !readyNow(LUMA_PASSES)) return null;
  const S = setup();
  if (!S) return null;
  const [w, h] = sizeOf(src);
  if (!(w > 0 && h > 0) || w > S.max || h > S.max) return null;
  const { gl } = S;
  try {
    gl.bindTexture(gl.TEXTURE_2D, S.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, S.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const P = program(S, 'luma');
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(P.u.t, 0);
    gl.uniform4f(P.u.u_rect, 0, 0, 1, 1);
    gl.uniform2f(P.u.u_px, 1 / w, 1 / h);
    gl.uniform1f(P.u.u_flip, 1);
    if (S.cw < w || S.ch < h) {
      S.cw = S.canvas.width = Math.max(S.cw, w);
      S.ch = S.canvas.height = Math.max(S.ch, h);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, S.ch - h, w, h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return { img: S.canvas, sx: 0, sy: 0, sw: w, sh: h };
  } catch {
    return null;
  }
}

/** fxPixels' picture copied onto a canvas of its own, exactly its size (for
    what draws a whole picture: a screen take, the Layers editor's stage),
    `into` reused when given. */
export function fxCopy(src, list, o = {}, into = null) {
  const got = fxPixels(src, list, o);
  if (!got) return null;
  const c =
    into ||
    (typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(got.sw, got.sh)
      : document.createElement('canvas'));
  if (c.width !== got.sw) c.width = got.sw;
  if (c.height !== got.sh) c.height = got.sh;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  g.drawImage(got.img, got.sx, got.sy, got.sw, got.sh, 0, 0, got.sw, got.sh);
  return c;
}

/** What's under a camera lifted out of picture `src` (video/liftFill.js):
    `pts` the points round the hole (FILL_POINTS, shares of the picture, in
    turn across and down), `box` the hole before it's grown, `r`, `grow` and
    `soft` its corners, how far it reaches past the box and how far it
    fades from there (shares of the picture's width), `rect` the part of
    the picture to make ([x0, y0, x1, y1], shares), at most `most` pixels
    long, `lines` for a screen's straight edges. Gives `{ img, sx, sy, sw,
    sh }` to draw from, its alpha the hole's (good until the next call), or
    null with no way to make it. */
export function fxFill(
  src,
  {
    pts,
    box,
    r = 0,
    grow = 0,
    soft = 0,
    rect,
    lines = false,
    most = 512,
    soon = false,
  },
) {
  // (`soon`, the editor's stage: null while its passes are made ahead.)
  if (soon && !readyNow(FILL_PASSES)) return null;
  const S = setup();
  if (!S || !src) return null;
  const [iw, ih] = sizeOf(src);
  if (!(iw > 0 && ih > 0)) return null;
  const big = Math.max((rect[2] - rect[0]) * iw, (rect[3] - rect[1]) * ih);
  const k = Math.min(1, most / big);
  const w = Math.max(1, Math.round((rect[2] - rect[0]) * iw * k)),
    h = Math.max(1, Math.round((rect[3] - rect[1]) * ih * k));
  const { gl } = S;
  try {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, S.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const [p, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, S.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // The colours round the hole, a row of them.
    if (!S.ring) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        FILL_POINTS,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        tex,
        0,
      );
      S.ring = { tex, fb };
    }
    const R = program(S, 'fill-ring');
    gl.useProgram(R.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, S.src);
    gl.uniform1i(R.u.t, 0);
    gl.uniform4f(R.u.u_rect, 0, 0, 1, 1);
    gl.uniform1f(R.u.u_flip, 0);
    gl.uniform2fv(R.u.u_pts, pts);
    gl.uniform2f(R.u.u_spread, 2 / Math.max(1, iw), 2 / Math.max(1, ih));
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.ring.fb);
    gl.viewport(0, 0, FILL_POINTS, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // The hole, at the top left of the canvas.
    if (S.cw < w || S.ch < h) {
      S.cw = S.canvas.width = Math.max(S.cw, w);
      S.ch = S.canvas.height = Math.max(S.ch, h);
    }
    const P = program(S, 'fill-hole');
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, S.ring.tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, S.src);
    gl.uniform1i(P.u.t, 0);
    gl.uniform1i(P.u.u_ring, 1);
    gl.uniform4f(
      P.u.u_rect,
      rect[0],
      rect[1],
      rect[2] - rect[0],
      rect[3] - rect[1],
    );
    gl.uniform1f(P.u.u_flip, 1);
    gl.uniform2fv(P.u.u_pts, pts);
    gl.uniform2f(P.u.u_size, iw, ih);
    gl.uniform4f(
      P.u.u_box,
      ((box[0] + box[2]) / 2) * iw,
      ((box[1] + box[3]) / 2) * ih,
      ((box[2] - box[0]) / 2) * iw,
      ((box[3] - box[1]) / 2) * ih,
    );
    gl.uniform1f(P.u.u_r, r * iw);
    gl.uniform1f(P.u.u_grow, grow * iw);
    gl.uniform1f(P.u.u_soft, Math.max(1e-3, soft * iw));
    gl.uniform1f(P.u.u_lines, lines ? 1 : 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, S.ch - h, w, h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return { img: S.canvas, sx: 0, sy: 0, sw: w, sh: h };
  } catch {
    return null;
  }
}
