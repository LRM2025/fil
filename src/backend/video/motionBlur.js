/* Motion blur as Screen Studio has it (screenFx.js): the frame drawn once,
   sharp, then each pixel smeared along where it moves while the shutter's
   open, on the GPU. The motion is a field m(o) = a·o + b (o a pixel of the
   picture, from its top left): a zoom (a ≠ 0) smears outwards from where
   it zooms, a pan or a moving cursor (a = 0) along one line. Every pixel
   averages `n` samples along its own path, in full precision, so a fast
   move is one smooth streak, never copies of the picture side by side,
   and nothing darkens. Where WebGL can't be had, nothing is blurred. */

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D img;
uniform vec2 size;
uniform float a;
uniform vec2 b;
uniform int n;
out vec4 color;
void main() {
  // This pixel, from the picture's top left.
  vec2 o = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 m = a * o + b;
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 96; k++) {
    if (k >= n) break;
    float u = (float(k) + 0.5) / float(n) - 0.5;
    sum += texture(img, (o - m * u) / size);
  }
  color = sum / float(n);
}`;

// The samples a pixel takes, at most, and one every this many pixels of
// its path.
export const MAX_TAPS = 96;
const STEP = 1.25;

let gl = null,
  canvas = null,
  prog = null,
  tex = null,
  loc = null,
  failed = false;
function setup() {
  if (gl || failed) return gl;
  try {
    if (typeof OffscreenCanvas === 'undefined')
      throw new Error('no OffscreenCanvas');
    canvas = new OffscreenCanvas(2, 2);
    gl = canvas.getContext('webgl2', {
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error('no WebGL2');
    const shader = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const p = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    loc = {
      size: gl.getUniformLocation(prog, 'size'),
      a: gl.getUniformLocation(prog, 'a'),
      b: gl.getUniformLocation(prog, 'b'),
      n: gl.getUniformLocation(prog, 'n'),
    };
    // The GPU let go of it (too many 3D nodes open, a GPU reset): sharp
    // frames until it's back, then set up again.
    canvas.addEventListener?.('webglcontextlost', (e) => {
      e.preventDefault();
      gl = null;
    });
    canvas.addEventListener?.('webglcontextrestored', () => {
      gl = null;
      failed = false;
    });
  } catch {
    gl = null;
    failed = true;
  }
  return gl;
}

/** How many samples a pixel takes for a path `len` pixels long (0: no
    blur to see). */
export const tapsFor = (len) =>
  len < 0.75 ? 0 : Math.min(MAX_TAPS, Math.max(3, Math.ceil(len / STEP)));
/** The longest path of field a·o + b over a picture `w` × `h` (its
    corners). */
export function longest(a, b, w, h) {
  let most = 0;
  for (const [x, y] of [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ])
    most = Math.max(most, Math.hypot(a * x + b[0], a * y + b[1]));
  return most;
}

/** Picture `src` (a canvas, `w` × `h` pixels) smeared along field a·o + b
    (pixels), `n` samples a pixel: a canvas to draw, or null where WebGL
    can't be had. Valid until the next call. */
export function smear(src, w, h, a, b, n) {
  const g = setup();
  if (!g || n < 2) return null;
  // Lost (its event may not have come yet): nothing it draws would show.
  if (g.isContextLost?.()) return null;
  try {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    g.viewport(0, 0, w, h);
    g.bindTexture(g.TEXTURE_2D, tex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
    g.uniform2f(loc.size, w, h);
    g.uniform1f(loc.a, a);
    g.uniform2f(loc.b, b[0], b[1]);
    g.uniform1i(loc.n, Math.min(MAX_TAPS, n));
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    return canvas;
  } catch {
    return null;
  }
}

/** A 2D canvas `w` × `h` to draw a sharp picture in before it's smeared
    (one kept per use, `slot`, and per canvas drawn on, `owner`, when
    given), or null where there's none. (A picture of another site's drawn
    without CORS makes a canvas unreadable for good, so a pad shared by a
    preview and an export would make the export's frames "tainted".) */
const pads = new Map();
const owned = new WeakMap();
export function pad(slot, w, h, owner = null) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  let mine = pads;
  if (owner) {
    mine = owned.get(owner);
    if (!mine) owned.set(owner, (mine = new Map()));
  }
  let c = mine.get(slot);
  if (!c) mine.set(slot, (c = new OffscreenCanvas(w, h)));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { canvas: c, ctx };
}
