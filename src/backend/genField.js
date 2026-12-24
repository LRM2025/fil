/* Generation fields: animated dot-and-particle shaders shown while outputs are
   being made. One WebGL context renders every visible field, then each tile
   copies its frame into its own 2D canvas, so any number of tiles share one
   GPU context. Images resolve from a halftone noise field, video streams in
   rows, 3D drifts over a dotted landscape and pages build a wireframe. */

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uP, uKind, uScale, uMargin, uRadius;
uniform vec3 uBg, uInk, uHi;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
// Antialiased disc of radius r (px) at distance d (px), with a soft edge
// about half a CSS pixel wide so 1–2 px dots stay crisp.
float disc(float d, float r) { return 1.0 - smoothstep(r - 0.6 * uScale, r, d); }
// A soft light band sweeping diagonally across the tile.
float sweep(vec2 q, float speed) {
  float span = uRes.x / uRes.y + 1.4;
  float x = q.x + q.y * 0.35 - (fract(uTime * speed) * span - 0.7);
  return exp(-x * x * 18.0);
}
// Particles wandering through a coarse grid, twinkling as they go.
float sparks(vec2 px) {
  float g = 0.0, S = 52.0 * uScale;
  vec2 base = floor(px / S);
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 c = base + vec2(i, j);
    float h = hash(c);
    if (h > 0.6) continue;
    float sp = 0.25 + h;
    vec2 pos = (c + 0.5 + 0.42 * vec2(sin(uTime * sp + h * 6.28), cos(uTime * sp * 0.8 + h * 9.0))) * S;
    pos.y += mod(uTime * 14.0 * uScale * sp, S) - S * 0.5;
    float d = length(px - pos) / uScale;
    float tw = 0.5 + 0.5 * sin(uTime * 3.0 * sp + h * 20.0);
    g += tw * (exp(-d * d / 0.9) + 0.1 * exp(-d * d / 14.0));
  }
  return g;
}
// A rectangle of the page wireframe in top-down uv; 1 inside.
float box(vec2 p, vec4 r) {
  return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w);
}

// Signed distance from p to a rounded box of half-size b and corner radius r.
float roundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// The busy ring: liquid metal flowing around a node's edge, drawn as a fine
// dot matrix, with particles running along it and drifting off.
vec4 busyRing(vec2 px) {
  vec2 c = uRes * 0.5;
  vec2 p = px - c;
  float d = roundBox(p, c - uMargin, uRadius);
  float u = atan(p.y, p.x) / 6.2832 + 0.5;
  float perim = 2.0 * (uRes.x + uRes.y - 4.0 * uMargin);
  float t = uTime;
  // Chrome: a flowing body with bright specular bands sliding around.
  float flow = fbm(vec2(u * 14.0 - t * 0.22, d / (7.0 * uScale) + t * 0.12));
  float spec = pow(0.5 + 0.5 * sin(u * 6.2832 * 3.0 - t * 1.4 + flow * 5.0), 8.0);
  float spec2 = pow(0.5 + 0.5 * sin(u * 6.2832 * 5.0 + t * 0.9 - flow * 3.0), 12.0);
  float outer = exp(-max(d, 0.0) / (5.0 * uScale));
  float inner = smoothstep(-3.5 * uScale, 0.0, d);
  float I = outer * inner * (0.18 + 0.55 * flow + 0.9 * spec + 0.6 * spec2);
  // 1 px dots on a 3 px pitch carry the metal.
  float s = 3.0 * uScale;
  vec2 cell = floor(px / s);
  float dm = disc(length(px - (cell + 0.5) * s),
                  uScale * (0.35 + 0.55 * clamp(I, 0.0, 1.0)));
  vec3 chrome = mix(vec3(0.42), uHi, clamp(spec + spec2, 0.0, 1.0));
  vec3 col = mix(chrome, uInk, 0.35 + 0.25 * flow);
  float a = dm * clamp(I, 0.0, 1.0);
  // A crisp metal line right on the edge.
  float line = exp(-d * d / (0.8 * uScale * uScale)) * (0.35 + 0.65 * spec);
  a = max(a, line * 0.85);
  // Wisps: smoky, dotted tendrils that curl slowly off the edge and fade.
  float off = max(d, 0.0) / uScale;
  float w = fbm(vec2(u * 26.0 + flow * 1.6 + sin(t * 0.3) * 0.4,
                     off * 0.11 - t * 0.32));
  w = smoothstep(0.52, 0.86, w) * exp(-off / 8.0) * step(0.0, d);
  float wd = disc(length(px - (cell + 0.5) * s), uScale * (0.3 + 0.5 * w));
  a = max(a, wd * w);
  // A soft liquid-metal glow, brighter where the highlights slide past.
  float glow = exp(-off / 4.5) * step(0.0, d) * (0.14 + 0.32 * spec + 0.18 * spec2);
  a = max(a, glow);
  col = mix(col, mix(uHi, uInk, 0.3), clamp(glow * 1.5, 0.0, 0.6));
  return vec4(col, a);
}

void main() {
  vec2 px = gl_FragCoord.xy;
  if (uKind > 3.5) {
    gl_FragColor = busyRing(px);
    return;
  }
  vec2 uv = px / uRes;
  vec2 q = px / uRes.y;
  // Dot pitch: a fine 5 px matrix of 1–2 px dots.
  float s = 5.0 * uScale;
  vec3 col = uBg;
  vec3 ink = uInk, hi = uHi;

  if (uKind < 0.5) {
    // Image: a halftone field resolving out of drifting noise.
    vec2 cell = floor(px / s);
    vec2 c = (cell + 0.5) * s / uRes.y;
    vec2 w = vec2(fbm(c * 2.0 + uTime * 0.07), fbm(c * 2.0 + 5.2 - uTime * 0.06));
    float n = fbm(c * 2.6 + w * (1.8 - uP) + vec2(uTime * 0.04, 0.0));
    float I = smoothstep(0.32 - uP * 0.1, 0.78, n);
    float b = sweep(q, 0.16);
    float r = uScale * (0.35 + 0.6 * I + 0.15 * b);
    float dm = disc(length(px - (cell + 0.5) * s), r);
    vec3 dc = mix(ink * 0.45, ink, I) + hi * b * 0.45;
    col = mix(col, dc, dm * clamp(0.3 + 0.7 * I + b * 0.5, 0.0, 1.0));
  } else if (uKind < 1.5) {
    // Video: rows of dashes streaming past at their own speeds, like frames.
    float row = floor(px.y / s);
    float speed = 0.6 + hash(vec2(row, 3.0)) * 1.8;
    float x = px.x / s - uTime * speed * 2.2;
    float cx = floor(x);
    vec2 f = vec2((fract(x) - 0.5) * s, (fract(px.y / s) - 0.5) * s);
    float n = fbm(vec2(cx * 0.09, row * 0.21) + uTime * 0.05);
    float I = smoothstep(0.3, 0.8, n);
    float b = sweep(q, 0.12);
    float dm = disc(length(f * vec2(0.55, 1.0)), uScale * (0.35 + 0.6 * I));
    vec3 dc = mix(ink * 0.45, ink, I) + hi * b * 0.4;
    col = mix(col, dc, dm * clamp(0.3 + 0.7 * I + b * 0.5, 0.0, 1.0));
  } else if (uKind < 2.5) {
    // 3D: rows of dots on low hills, receding to a hazy horizon as the
    // ground drifts slowly toward the viewer. Nearer hills hide the rows
    // behind them, and the hills rise a little as the run progresses.
    float H = 0.32, z0 = 0.35, dz = 0.12, dx = 0.035;
    float hy = 0.64 * uRes.y;
    float travel = uTime * 0.12;
    float camX = sin(uTime * 0.05) * 0.3;
    float amp = 0.11 + 0.08 * uP;
    float X = (px.x - 0.5 * uRes.x) / uRes.y;
    float cover = -1e4;
    for (int i = 0; i < 28; i++) {
      float k = float(i) + floor(travel / dz);
      float z = z0 + (float(i) - fract(travel / dz)) * dz;
      if (z < 0.2) continue;
      float cx = floor((X * z + camX) / dx + 0.5);
      vec2 w = vec2(cx * dx, k * dz) * 1.25;
      float h = noise(w) * 0.55 + noise(w * 2.1 + 5.3) * 0.3 +
        noise(w * 4.3 + 1.7) * 0.15;
      vec2 pt = vec2(0.5 * uRes.x + (cx * dx - camX) / z * uRes.y,
                      hy - (H - amp * h) / z * uRes.y);
      // Rows fade in at the near edge and into haze toward the horizon.
      float depth = (z - z0) / (28.0 * dz);
      float fade = smoothstep(z0, z0 + dz, z) * (1.0 - smoothstep(0.35, 1.0, depth));
      float shown = step(cover, pt.y + 0.5 * uScale);
      float I = fade * (0.35 + 0.65 * h);
      float dm = disc(length(px - pt), uScale * mix(1.05, 0.35, depth));
      vec3 dc = mix(ink * 0.45, ink, I) + hi * sweep(q, 0.1) * 0.3 * fade;
      col = mix(col, dc, dm * shown * clamp(0.25 + 0.75 * I, 0.0, 1.0) * fade);
      cover = max(cover, pt.y);
    }
  } else {
    // Code: a page wireframe of dots, built line by line behind a scan line.
    vec2 cell = floor(px / s);
    vec2 c = (cell + 0.5) * s / uRes;
    vec2 p = vec2(c.x, 1.0 - c.y);
    float accent = box(p, vec4(0.06, 0.07, 0.15, 0.12)) + box(p, vec4(0.08, 0.56, 0.25, 0.62));
    float block = accent
      + box(p, vec4(0.6, 0.08, 0.94, 0.11))
      + box(p, vec4(0.08, 0.2, 0.56, 0.27)) + box(p, vec4(0.08, 0.29, 0.46, 0.36))
      + box(p, vec4(0.08, 0.41, 0.5, 0.44)) + box(p, vec4(0.08, 0.47, 0.42, 0.5))
      + box(p, vec4(0.6, 0.19, 0.92, 0.64))
      + box(p, vec4(0.08, 0.72, 0.34, 0.92)) + box(p, vec4(0.37, 0.72, 0.63, 0.92))
      + box(p, vec4(0.66, 0.72, 0.92, 0.92));
    block = min(block, 1.0);
    float scan = fract(uTime * 0.11 + 0.08) * 1.25 - 0.1;
    float built = smoothstep(p.y - 0.02, p.y, scan);
    // The layout shows faintly at once; the scan line builds it to full.
    float I = block * mix(0.3, 1.0, built) *
      (0.55 + 0.45 * noise(cell * 0.35 + uTime * 0.8));
    float head = exp(-pow((p.y - scan) * 36.0, 2.0)) * block;
    float r = uScale * (0.4 + 0.6 * max(I, head));
    float dm = disc(length(px - (cell + 0.5) * s), r);
    vec3 dc = mix(ink * 0.5, mix(hi, ink, 0.5), I) + hi * head * 0.6;
    dc = mix(dc, ink * 1.15, accent * built);
    col = mix(col, dc, dm * clamp(0.25 + I + head, 0.0, 1.0));
  }

  col += mix(hi, ink, 0.4) * sparks(px) * (uKind > 1.5 ? 0.25 : 0.55);
  // Ease in from the tile colour, and keep the edges calm.
  float vig = smoothstep(0.45, 0.95, length(uv - 0.5) * 1.3);
  col = mix(col, uBg, vig * 0.5);
  col = mix(uBg, col, smoothstep(0.0, 0.8, uTime));
  gl_FragColor = vec4(col, 1.0);
}`;
const VERT = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

// Audio borrows the video field, in its own colour.
const KINDS = { image: 0, video: 1, '3d': 2, code: 3, audio: 1, ring: 4 };
const ACCENT = {
  image: '--c1',
  video: '--c2',
  '3d': '--c3',
  code: '--ok',
  audio: '--c5',
};
// Seconds after which a job is about two thirds done, for the progress feel.
const TAU = { image: 25, video: 80, '3d': 70, code: 70, audio: 30 };
const MAX_PX = 1100;

let gl = null,
  glCanvas = null,
  uni = null,
  failed = false,
  raf = 0;
const fields = new Set();
const reduced =
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)');

function setup() {
  if (gl || failed) return !!gl;
  glCanvas = document.createElement('canvas');
  gl = glCanvas.getContext('webgl', {
    // Alpha so the busy ring can draw around a node over the canvas.
    alpha: true,
    antialias: false,
    depth: false,
    premultipliedAlpha: false,
  });
  if (!gl) return !(failed = true);
  const sh = (type, src) => {
    const x = gl.createShader(type);
    gl.shaderSource(x, src);
    gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(x));
    return x;
  };
  try {
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const a = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    uni = Object.fromEntries(
      [
        'uRes',
        'uTime',
        'uP',
        'uKind',
        'uScale',
        'uMargin',
        'uRadius',
        'uBg',
        'uInk',
        'uHi',
      ].map((n) => [n, gl.getUniformLocation(prog, n)]),
    );
  } catch (e) {
    console.warn('Generation shader unavailable', e?.message);
    gl = null;
    return !(failed = true);
  }
  glCanvas.addEventListener('webglcontextlost', () => {
    gl = null;
    failed = true;
    for (const f of fields) f.canvas.classList.add('off');
  });
  return true;
}

// CSS colours as 0–1 RGB, read through a 2D context so any syntax works.
let probe;
function rgb(value) {
  probe ||= document.createElement('canvas').getContext('2d');
  probe.fillStyle = '#000';
  probe.fillStyle = value.trim() || '#000';
  const v = probe.fillStyle;
  if (v.startsWith('#'))
    return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  return (v.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map((x) => x / 255);
}
function colors(f) {
  const cs = getComputedStyle(f.canvas);
  f.bg = rgb(cs.getPropertyValue('--tile'));
  f.ink = rgb(cs.getPropertyValue(ACCENT[f.tint || f.kind] || '--c1'));
  f.hi = rgb(cs.getPropertyValue('--fg'));
  f.read = performance.now();
}
function measure(f) {
  const r = f.canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = r.width * dpr,
    h = r.height * dpr;
  const k = Math.min(1, MAX_PX / Math.max(w, h, 1));
  w = Math.max(1, Math.round(w * k));
  h = Math.max(1, Math.round(h * k));
  if (f.canvas.width !== w || f.canvas.height !== h) {
    f.canvas.width = w;
    f.canvas.height = h;
  }
  // Dots keep their size relative to the tile at any zoom.
  f.scale = w / Math.max(f.canvas.offsetWidth, 1) || 1;
  f.measured = performance.now();
}
function draw(f, now) {
  if (now - f.measured > 500) measure(f);
  if (now - f.read > 2000) colors(f);
  const { width: w, height: h } = f.canvas;
  if (glCanvas.width < w || glCanvas.height < h) {
    glCanvas.width = Math.max(glCanvas.width, w);
    glCanvas.height = Math.max(glCanvas.height, h);
  }
  const t = f.elapsed();
  gl.viewport(0, 0, w, h);
  gl.uniform2f(uni.uRes, w, h);
  gl.uniform1f(uni.uTime, reduced?.matches ? 4 : t);
  gl.uniform1f(
    uni.uP,
    f.progress != null ? f.progress : 1 - Math.exp(-t / (TAU[f.kind] || 40)),
  );
  gl.uniform1f(uni.uKind, KINDS[f.kind] ?? 0);
  gl.uniform1f(uni.uScale, f.scale);
  gl.uniform1f(uni.uMargin, (f.margin || 0) * f.scale);
  gl.uniform1f(uni.uRadius, (f.radius || 0) * f.scale);
  gl.uniform3fv(uni.uBg, f.bg);
  gl.uniform3fv(uni.uInk, f.ink);
  gl.uniform3fv(uni.uHi, f.hi);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  // Copy now, before the browser clears the drawing buffer.
  f.ctx.clearRect(0, 0, w, h);
  f.ctx.drawImage(glCanvas, 0, glCanvas.height - h, w, h, 0, 0, w, h);
  f.drawn = now;
}
function loop(now) {
  raf = 0;
  if (!gl) return;
  for (const f of fields)
    // Reduced motion: a still frame that refreshes every few seconds.
    if (f.visible && (!reduced?.matches || now - (f.drawn || 0) > 3000))
      draw(f, now);
  if ([...fields].some((f) => f.visible) && !document.hidden)
    raf = requestAnimationFrame(loop);
}
const wake = () => {
  if (!raf && gl) raf = requestAnimationFrame(loop);
};
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', wake);

/** Starts a field on `canvas`. `since` (ms) dates the job; `progress` (0–1)
    replaces the time-based estimate when real progress is known. Returns
    { set, stop }, or null when WebGL isn't available (CSS then shows instead). */
export function attachField(
  canvas,
  { kind, since, progress, offset = 0, tint, margin, radius },
) {
  if (!setup()) return null;
  const start = since || Date.now();
  const f = {
    canvas,
    kind,
    tint,
    margin,
    radius,
    progress,
    ctx: canvas.getContext('2d'),
    // Offset shifts the pattern so neighbouring tiles don't move in step.
    elapsed: () => Math.max(0, (Date.now() - start) / 1000) + offset,
    visible: false,
    measured: 0,
    read: 0,
  };
  if (!f.ctx) return null;
  colors(f);
  measure(f);
  const io = new IntersectionObserver(([e]) => {
    f.visible = e.isIntersecting;
    if (f.visible) wake();
  });
  io.observe(canvas);
  fields.add(f);
  return {
    set(next) {
      Object.assign(f, next);
    },
    stop() {
      io.disconnect();
      fields.delete(f);
    },
  };
}
