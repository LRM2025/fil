/* Clips tilted in 3D (frame.js): a clip's `rx` leans it back about its
   middle, across (its top away, positive), and its `ry` turns it about its
   middle, up and down (its right side away, positive), seen from in front
   of it as CSS's perspective() sees a layer, at PERSP times the frame's
   long side, or its own camera distance (`persp`, frame pixels, as CSS's
   perspective); from in front of its middle, or of a point of its own
   (`eye`: [x, y] frame pixels from the frame's middle, as CSS's
   perspective-origin). A flat layer tilted so is one homography of the frame (a 3 ×
   3 matrix taking a point on it to where it's seen), so a tilted shot is
   drawn flat on a layer of its own, then laid on the frame through that
   matrix on the graphics card (one WebGL2 canvas for the tab), its far
   side as sharp as its mipmaps make it. A group's tilt is its layers' too,
   about the group's middle. A clip's depth of field (`dof`) blurs what's
   further away or nearer than its middle, or than its focus (`focx`,
   `focy`: its own pixels from its middle, keyed), more the further it is,
   as a camera focused there would. Where there's no WebGL2 (a test) it's
   drawn flat. */

// How far in front the eye is: this many of the frame's long side.
export const PERSP = 1.2;
// Tilts are kept within this many degrees either way (edge on, a layer
// can't be seen).
export const TILT_MAX = 80;
// Depth of field: its blur (frame pixels) reaches its whole at this share
// of the eye's distance from the middle, and goes to half again past it.
export const DOF_MAX = 120;
const DOF_REACH = 0.2;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const rad = (d) => (clamp(Number(d) || 0, -TILT_MAX, TILT_MAX) * Math.PI) / 180;

/** Whether pose `P` (or a group's place) is tilted. */
export const isTilted = (P) =>
  !!P && (Math.abs(P.rx || 0) > 0.01 || Math.abs(P.ry || 0) > 0.01);
// Camera distances kept within these frame pixels.
export const PERSP_MIN = 100;
export const PERSP_MAX = 20000;
/** How far in front of pose `P` the eye is on frame `F`: its own camera
    distance, else PERSP of the frame's long side. */
export const perspOf = (P, F) =>
  P?.persp > 0
    ? clamp(P.persp, PERSP_MIN, PERSP_MAX)
    : PERSP * Math.max(F.w, F.h);
/** Where pose `P`'s eye is from point `mid` (its middle), frame pixels:
    in front of it, or of its own point. */
export const eyeOf = (P, F, mid) =>
  Array.isArray(P?.eye)
    ? [F.w / 2 + (+P.eye[0] || 0) - mid[0], F.h / 2 + (+P.eye[1] || 0) - mid[1]]
    : [0, 0];

/* 3 × 3 matrices, row by row in a flat list of 9. */
export function mul3(A, B) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      o[r * 3 + c] =
        A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return o;
}
export function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h,
    B = -(d * i - f * g),
    C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!det) return null;
  const k = 1 / det;
  return [
    A * k,
    -(b * i - c * h) * k,
    (b * f - c * e) * k,
    B * k,
    (a * i - c * g) * k,
    -(a * f - c * d) * k,
    C * k,
    -(a * h - b * g) * k,
    (a * e - b * d) * k,
  ];
}
/** Point (x, y) through matrix `H`: [x, y], or null where it's behind
    the eye. */
export function mapPoint(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  if (!(w > 1e-9)) return null;
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/** The homography that tilts the frame `rx`, `ry` degrees about point
    (`px`, `py`), seen from `d` frame pixels in front of it, or of the
    point (`ex`, `ey`) from it. */
export function tiltMatrix(rx, ry, px, py, d, ex = 0, ey = 0) {
  const a = rad(rx),
    b = rad(ry);
  const sa = Math.sin(a),
    ca = Math.cos(a),
    sb = Math.sin(b),
    cb = Math.cos(b);
  // Turned about the middle (x across, y down, z towards the eye): leant
  // back by a, then turned by b; then seen from d in front (of the eye's
  // point: what's nearer moves away from it, what's further towards it).
  const M = [
    d * cb + ex * sb,
    d * sa * sb - ex * sa * cb,
    0,
    ey * sb,
    d * ca - ey * sa * cb,
    0,
    sb,
    -sa * cb,
    d,
  ];
  return mul3(mul3([1, 0, px, 0, 1, py, 0, 0, 1], M), [
    1,
    0,
    -px,
    0,
    1,
    -py,
    0,
    0,
    1,
  ]);
}

/** Shot `shot`'s tilt on frame `F` as one homography (its own, then its
    group's, then those of the groups that's in, outward), its own about
    point `mid` (where its middle is drawn), each group's about where its
    middle is drawn; or null when it isn't tilted. */
export function shotTilt(shot, F, mid) {
  const P = shot.pose,
    gr = shot.group;
  const own = isTilted(P),
    grp = isTilted(gr);
  if (!own && !grp) return null;
  let H = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (own)
    H = tiltMatrix(
      P.rx,
      P.ry,
      mid[0],
      mid[1],
      perspOf(P, F),
      ...eyeOf(P, F, mid),
    );
  // (A group in a group keeps each one's: frame.js within.)
  const each = grp
    ? gr.tilts || [
        {
          rx: gr.rx,
          ry: gr.ry,
          persp: gr.persp,
          eye: gr.eye,
          m: [gr.cx + gr.x, gr.cy + gr.y],
        },
      ]
    : [];
  for (const g of each)
    H = mul3(
      tiltMatrix(
        g.rx,
        g.ry,
        g.m[0],
        g.m[1],
        perspOf(g, F),
        ...eyeOf(g, F, g.m),
      ),
      H,
    );
  return H;
}

/** How far from the eye frame point (`x`, `y`), drawn flat, is once
    tilted by homography `H` (its matrix's w), as a share of `d`, the eye's
    distance from the tilt's middle: 1 at the middle, more further away. */
export const depthAt = (H, x, y, d) => (H[6] * x + H[7] * y + H[8]) / d;

/** CSS that tilts a box drawn round a clip's middle as the clip is (the
    stage's outline): `k` pixels to a frame pixel, its middle at frame
    point `mid`. */
export function tiltCss(P, F, k, mid = [F.w / 2, F.h / 2]) {
  if (!isTilted(P)) return '';
  const d = perspOf(P, F) * k;
  const [ex, ey] = eyeOf(P, F, mid).map((v) => v * k);
  const turn = `rotateY(${clamp(P.ry || 0, -TILT_MAX, TILT_MAX)}deg) rotateX(${clamp(P.rx || 0, -TILT_MAX, TILT_MAX)}deg)`;
  if (!ex && !ey) return ` perspective(${d.toFixed(1)}px) ${turn}`;
  return ` translate(${ex.toFixed(1)}px, ${ey.toFixed(1)}px) perspective(${d.toFixed(1)}px) translate(${(-ex).toFixed(1)}px, ${(-ey).toFixed(1)}px) ${turn}`;
}

/* The graphics card's part: a layer laid on the frame through a matrix. */
const VS = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
// Each pixel made (from the top left) taken back through the matrix to
// where it is on the layer, and read there.
const FS = `#version 300 es
precision highp float;
uniform sampler2D t;
uniform mat3 u_inv;
uniform vec2 u_out;
uniform vec4 u_layer;
uniform float u_dof;
uniform float u_d;
uniform float u_f;
out vec4 o;
vec4 at(vec2 px, float bias) {
  vec3 s = u_inv * vec3(px, 1.0);
  if (s.z <= 0.0) return vec4(0.0);
  vec2 uv = (s.xy / s.z - u_layer.xy) * u_layer.zw;
  vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return texture(t, uv, bias) * e.x * e.y;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, u_out.y - gl_FragCoord.y);
  vec3 s = u_inv * vec3(px, 1.0);
  // How far it is from the depth in focus (the middle's, 1, or its focus
  // point's), as a share of the eye's distance (the matrix's w is the
  // eye's distance to it).
  float r = s.z > 0.0 ? abs(1.0 / (s.z * u_d) - u_f) : 0.0;
  float rad = u_dof * clamp(r / ${DOF_REACH.toFixed(2)}, 0.0, 1.5);
  if (rad < 0.6) { o = at(px, 0.0); return; }
  // A disc of taps (golden angle), each read from a smaller mip, softened
  // as far as the taps are apart, so they blend without grain.
  float bias = log2(max(1.0, rad / 2.0));
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 24; i++) {
    float k = (float(i) + 0.5) / 24.0;
    float a = float(i) * 2.39996;
    sum += at(px + vec2(cos(a), sin(a)) * rad * sqrt(k), bias);
  }
  o = sum / 24.0;
}`;

let gl = null;
let failed = false;
function setup() {
  if (gl || failed) return gl;
  try {
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(16, 16)
        : typeof document !== 'undefined'
          ? document.createElement('canvas')
          : null;
    const g = canvas?.getContext('webgl2', {
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      antialias: false,
      alpha: true,
      depth: false,
      stencil: false,
    });
    if (!g) throw new Error('No WebGL2');
    const sh = (type, src) => {
      const s = g.createShader(type);
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS))
        throw new Error(g.getShaderInfoLog(s) || 'A shader didn’t compile');
      return s;
    };
    const p = g.createProgram();
    g.attachShader(p, sh(g.VERTEX_SHADER, VS));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, FS));
    g.bindAttribLocation(p, 0, 'p');
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS))
      throw new Error(g.getProgramInfoLog(p) || 'A shader didn’t link');
    const buf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    g.bufferData(
      g.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      g.STATIC_DRAW,
    );
    const tex = g.createTexture();
    const u = Object.fromEntries(
      ['t', 'u_inv', 'u_out', 'u_layer', 'u_dof', 'u_d', 'u_f'].map((n) => [
        n,
        g.getUniformLocation(p, n),
      ]),
    );
    gl = {
      g,
      canvas,
      p,
      buf,
      tex,
      u,
      max: Math.min(8192, g.getParameter(g.MAX_TEXTURE_SIZE) || 4096),
    };
    canvas.addEventListener?.('webglcontextlost', (e) => {
      e.preventDefault();
      gl = null;
    });
    return gl;
  } catch {
    failed = true;
    return null;
  }
}

let layer = null;
// The layer a tilted shot is drawn flat on, at least `w` × `h`.
function layerOf(w, h) {
  if (!layer)
    layer =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(w, h)
        : document.createElement('canvas');
  if (layer.width !== w) layer.width = w;
  if (layer.height !== h) layer.height = h;
  return layer;
}

/** Draws what `draw(lctx, k)` draws (in frame pixels, `k` of its canvas's
    to one) onto `ctx` (a `W` × `H` canvas set to frame `F`), tilted by
    homography `Hf` (frame pixels to frame pixels), what's away from its
    middle's depth (or `focus`'s, depthAt) blurred up to `dof` frame
    pixels. Gives false when it can't (no WebGL2), having drawn nothing. */
export function drawTilted(
  ctx,
  F,
  Hf,
  draw,
  { dof = 0, d = PERSP * Math.max(F.w, F.h), focus = 1 } = {},
) {
  const S = setup();
  const cv = ctx.canvas;
  if (!S || !cv?.width || !cv?.height) return false;
  const W = cv.width,
    Hc = cv.height;
  const kx = W / F.w,
    ky = Hc / F.h;
  // The matrix in the canvas's pixels, and back.
  const Hp = mul3(mul3([kx, 0, 0, 0, ky, 0, 0, 0, 1], Hf), [
    1 / kx,
    0,
    0,
    0,
    1 / ky,
    0,
    0,
    0,
    1,
  ]);
  const inv = inv3(Hp);
  if (!inv) return false;
  // What of the layer can be seen on the frame: where the frame's corners
  // come from (no further than a frame past each side).
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    behind = false;
  for (const [x, y] of [
    [0, 0],
    [W, 0],
    [0, Hc],
    [W, Hc],
  ]) {
    const q = mapPoint(inv, x, y);
    if (!q) {
      behind = true;
      continue;
    }
    x0 = Math.min(x0, q[0]);
    y0 = Math.min(y0, q[1]);
    x1 = Math.max(x1, q[0]);
    y1 = Math.max(y1, q[1]);
  }
  if (behind || !Number.isFinite(x0))
    [x0, y0, x1, y1] = [-W, -Hc, 2 * W, 2 * Hc];
  x0 = Math.floor(clamp(x0, -W, 2 * W));
  y0 = Math.floor(clamp(y0, -Hc, 2 * Hc));
  x1 = Math.ceil(clamp(x1, -W, 2 * W));
  y1 = Math.ceil(clamp(y1, -Hc, 2 * Hc));
  const rw = Math.max(1, x1 - x0),
    rh = Math.max(1, y1 - y0);
  // As sharp as the canvas, no bigger than the card takes or twice the
  // canvas's pixels.
  const q = Math.min(
    1,
    S.max / rw,
    S.max / rh,
    Math.sqrt((2 * W * Hc) / (rw * rh)),
  );
  const lw = Math.max(1, Math.round(rw * q)),
    lh = Math.max(1, Math.round(rh * q));
  const L = layerOf(lw, lh);
  const lc = L.getContext('2d');
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.globalAlpha = 1;
  lc.filter = 'none';
  lc.globalCompositeOperation = 'source-over';
  lc.clearRect(0, 0, lw, lh);
  lc.setTransform(kx * q, 0, 0, ky * q, -x0 * q, -y0 * q);
  draw(lc, kx * q);
  const { g, u } = S;
  try {
    if (S.canvas.width !== W) S.canvas.width = W;
    if (S.canvas.height !== Hc) S.canvas.height = Hc;
    g.viewport(0, 0, W, Hc);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    g.disable(g.BLEND);
    g.useProgram(S.p);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, S.tex);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, L);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.uniform1i(u.t, 0);
    // (GLSL's mat3 is by columns.)
    g.uniformMatrix3fv(u.u_inv, false, [
      inv[0],
      inv[3],
      inv[6],
      inv[1],
      inv[4],
      inv[7],
      inv[2],
      inv[5],
      inv[8],
    ]);
    g.uniform2f(u.u_out, W, Hc);
    g.uniform4f(u.u_layer, x0, y0, q / lw, q / lh);
    g.uniform1f(u.u_dof, clamp(Number(dof) || 0, 0, DOF_MAX) * kx);
    g.uniform1f(u.u_d, d);
    g.uniform1f(u.u_f, Number.isFinite(focus) && focus > 0 ? focus : 1);
    g.bindBuffer(g.ARRAY_BUFFER, S.buf);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  } catch {
    return false;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.drawImage(S.canvas, 0, 0, W, Hc, 0, 0, W, Hc);
  ctx.restore();
  return true;
}
