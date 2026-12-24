import {
  Box3,
  Color,
  Matrix4,
  ShaderMaterial,
  Sphere,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import {
  BG_SHADERS,
  normalBgShader,
  normalShaders,
  PART_SHADERS,
} from './shaderKinds.js';
import { normalStacks } from './layerKinds.js';
import {
  driftStack,
  layerPicture,
  picturesCameIn,
  stackGlsl,
  stackShape,
  stackUniforms,
  tuneStack,
} from './layerLib.js';

/* Draws the shaders shaderKinds.js lists, Fil's own GLSL: each a
   function of where it is in the frame and how far into it it is, in the
   colours picked (mixed as a designer's gradients mix them, then made
   linear for the scene). A background is drawn into a texture the size of
   the view each frame, before the scene, and stands as the scene's
   background (lookRender.js), so the effects, renders and pictures see it
   as they see a colour or a gradient there. */

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const COMMON = /* glsl */ `
uniform vec3 uC0, uC1, uC2, uC3;
uniform float uTime, uScale, uA;
uniform vec2 uRes;
varying vec2 vUv;
// Width over height, set first thing.
float aspect;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < FIL_OCTAVES; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}
// Twinkling stars, about one in 30 cells of a fine grid at most.
float stars(vec2 uv, float density, float t) {
  vec2 g = uv * vec2(aspect, 1.0) * min(160.0, uRes.y / 5.0);
  vec2 i = floor(g), f = fract(g) - 0.5;
  float h = hash(i);
  float d = length(f - (hash2(i) - 0.5) * 0.6);
  float on = step(1.0 - 0.03 * density, h);
  return on * (0.6 + 0.4 * sin(t * 1.7 + h * 40.0)) * smoothstep(0.14, 0.0, d);
}
`;

const MAIN = /* glsl */ `
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
void main() {
  aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0) / uScale;
  vec3 c = shade(p, vUv, uTime);
  // A little noise, so a soft gradient doesn't band.
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(toLinear(clamp(c, 0.0, 1.0)), 1.0);
  #include <colorspace_fragment>
}`;

/* Each background: shade(p, uv, t), p the frame's middle at 0 (its height
   1, divided by the scale), uv 0–1 across it, t seconds in at its speed;
   uC0–uC3 its colours and uA its own setting. */
const BODIES = {
  aurora: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec3 c = mix(uC0 * 2.2 + vec3(0.01, 0.015, 0.03), uC0, smoothstep(0.0, 0.9, uv.y));
  c += vec3(stars(uv, 0.8, t)) * 0.8 * smoothstep(0.25, 0.75, uv.y);
  vec3 light = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float x = p.x * (0.9 + fi * 0.3) + fi * 1.9;
    // Each curtain's lower edge, waving; its light rising from it in rays.
    float edge = -0.1 + fi * 0.09 + sin(x * 1.3 + t * 0.3 + fi * 2.0) * 0.08 + (fbm(vec2(x * 0.8 + t * 0.05, t * 0.1 + fi * 7.0)) - 0.5) * 0.45;
    float y = p.y - edge;
    float curtain = smoothstep(-0.015, 0.02, y) * exp(-max(y, 0.0) * (2.6 + fi * 1.4));
    float rays = 0.35 + 0.65 * fbm(vec2(x * 9.0, t * 0.35 + fi * 3.0));
    light += mix(uC1, uC2, smoothstep(0.0, 0.45, y)) * curtain * rays * (0.65 - fi * 0.15);
  }
  return c + light * uA;
}`,
  mesh: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  float a = uA * 3.0 * exp(-length(p) * 1.2) * sin(t * 0.13 + 1.0);
  p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
  p += 0.18 * (vec2(fbm(p * 1.3 + vec2(t * 0.05, 0.0)), fbm(p * 1.3 + vec2(3.7, -t * 0.04))) - 0.5);
  vec2 e = vec2(aspect * 0.5, 0.5);
  vec2 q0 = e * vec2(-0.65 + 0.3 * sin(t * 0.21), 0.55 + 0.3 * cos(t * 0.17));
  vec2 q1 = e * vec2(0.6 + 0.3 * cos(t * 0.19), 0.5 + 0.35 * sin(t * 0.23 + 1.0));
  vec2 q2 = e * vec2(-0.5 + 0.35 * sin(t * 0.15 + 2.0), -0.55 + 0.3 * cos(t * 0.2));
  vec2 q3 = e * vec2(0.55 + 0.3 * cos(t * 0.24 + 3.0), -0.5 + 0.35 * sin(t * 0.18));
  vec4 d = vec4(dot(p - q0, p - q0), dot(p - q1, p - q1), dot(p - q2, p - q2), dot(p - q3, p - q3));
  vec4 w = 1.0 / pow(d + 0.015, vec4(1.6));
  return (uC0 * w.x + uC1 * w.y + uC2 * w.z + uC3 * w.w) / (w.x + w.y + w.z + w.w);
}`,
  silk: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec2 q = p * 1.6;
  for (int i = 1; i < 6; i++) {
    float fi = float(i);
    q += vec2(0.55 / fi * sin(fi * q.y + t * 0.35 + 0.3 * fi), 0.45 / fi * cos(fi * q.x + t * 0.3 + 0.5 * fi));
  }
  float v = 0.5 + 0.5 * sin(q.x * uA * 0.7 + q.y * 0.5 + t * 0.15);
  float w = 0.5 + 0.5 * sin(q.y * uA * 0.6 - q.x * 0.3 - t * 0.12);
  vec3 c = mix(uC0, uC1, smoothstep(0.05, 0.95, v));
  c = mix(c, uC2, smoothstep(0.45, 1.0, v * w));
  float sheen = pow(0.5 + 0.5 * sin(q.x * uA * 1.4 + q.y * 0.8 + t * 0.1), 12.0);
  return c + sheen * 0.18 * (0.4 + 0.6 * v);
}`,
  studio: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec3 c = uC0 * (0.55 + 0.6 * uv.y);
  // A pool of light behind the middle, and two coloured lights drifting at the sides.
  vec2 k = vec2(0.1 * sin(t * 0.17), 0.08 + 0.05 * cos(t * 0.13));
  vec2 a = vec2(-0.4 * aspect + 0.08 * sin(t * 0.21), 0.22 + 0.08 * cos(t * 0.19));
  vec2 b = vec2(0.4 * aspect + 0.08 * cos(t * 0.16), -0.08 + 0.1 * sin(t * 0.23));
  float key = exp(-dot(p - k, p - k) * 12.0);
  float la = exp(-dot(p - a, p - a) * 16.0);
  float lb = exp(-dot(p - b, p - b) * 18.0);
  c += uC1 * key * 0.3 * uA + uC2 * (la * 0.55 + lb * 0.4) * uA;
  // Darker toward the floor.
  return c * mix(0.45, 1.0, smoothstep(0.0, 0.42, uv.y));
}`,
  plasma: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec2 q = p * 3.0;
  float v = sin(q.x * 1.3 + t) + sin(q.y * 1.1 - t * 0.8) + sin((q.x + q.y) * 0.9 + t * 0.6) + sin(length(q + vec2(sin(t * 0.33), cos(t * 0.41)) * 1.5) * 1.6 - t * 1.1);
  v = 0.5 + 0.5 * sin(v * 1.2);
  return mix(mix(uC0, uC1, smoothstep(0.0, 0.55, v)), uC2, smoothstep(0.55, 1.0, v));
}`,
  rays: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  // From just above the top, fanning down.
  vec2 d = (uv - 0.5) * vec2(aspect, 1.0) - vec2(0.0, 0.62);
  float ang = atan(d.x, -d.y);
  float r = length(d);
  float wob = fbm(vec2(ang * 2.0, t * 0.12)) * 3.0;
  float rays = pow(0.5 + 0.5 * sin(ang * 13.0 / uScale + t * 0.5 + wob), 3.0) + 0.6 * pow(0.5 + 0.5 * sin(ang * 29.0 / uScale - t * 0.35 + 1.7), 6.0);
  float cone = 1.0 - smoothstep(uA * 0.55, uA, abs(ang));
  float fall = exp(-r * 1.15);
  vec3 c = uC0 + uC2 * fall * 0.3 + uC1 * rays * cone * fall * 0.5 + uC1 * exp(-r * 5.0) * 0.5;
  // Dust in the light.
  return c + uC1 * stars(uv + vec2(0.0, t * 0.01), 1.0, t) * 0.4 * cone;
}`,
  sunburst: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  float s = sin((atan(p.y, p.x) + t * 0.12) * floor(uA + 0.5));
  float e = fwidth(s) * 1.2 + 1e-4;
  vec3 c = mix(uC1, uC0, smoothstep(-e, e, s));
  float r = length(p);
  c = mix(c, uC1 * 1.15, exp(-r * 7.0) * 0.6);
  return c * (1.0 - 0.3 * smoothstep(0.2, 1.0, r));
}`,
  nebula: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec2 q = p * 1.5 + vec2(t * 0.025, t * 0.01);
  float n = fbm(q + 1.5 * vec2(fbm(q * 1.4 + t * 0.03), fbm(q * 1.4 + 5.2 - t * 0.02)));
  float m = fbm(q * 2.2 - vec2(t * 0.02, 0.0) + 7.7);
  vec3 c = uC0 + uC1 * smoothstep(0.35, 0.85, n) * 0.85 + uC2 * smoothstep(0.5, 0.95, n * (0.6 + m)) * 0.75;
  c += vec3(stars(uv, uA, t)) * (0.5 + 0.5 * uA);
  return c + vec3(stars(uv * 0.53 + 0.31, uA * 0.5, t * 0.7)) * 0.6;
}`,
  cells: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec2 g = p * 5.0;
  vec2 i = floor(g), f = fract(g);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 b = vec2(float(x), float(y));
      vec2 r = b + 0.5 + 0.42 * sin(t * 0.5 + 6.2831 * hash2(i + b)) - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) d2 = d;
    }
  float edge = sqrt(d2) - sqrt(d1);
  float line = 1.0 - smoothstep(0.0, 0.02 + 0.18 * uA, edge);
  return uC0 * (0.45 + 0.8 * sqrt(d1)) + uC1 * (line + exp(-edge * 12.0) * 0.3);
}`,
  synthwave: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec2 P = (uv - 0.5) * vec2(aspect, 1.0);
  float hz = -0.06;
  if (P.y > hz) {
    vec3 c = mix(uC1 * 0.75, uC0, smoothstep(hz, 0.45, P.y));
    // The sun, cut by bands that widen toward its foot.
    vec2 s = P - vec2(0.0, hz + 0.19);
    float d = length(s);
    float e = fwidth(d) + 1e-4;
    float disc = 1.0 - smoothstep(0.21 - e, 0.21 + e, d);
    float band = fract(s.y * 26.0 + t * 0.4);
    float cut = s.y < 0.05 ? smoothstep(0.0, 0.08, band - clamp((0.05 - s.y) / 0.26, 0.0, 1.0) * 0.7) : 1.0;
    c += uC1 * exp(-d * 6.0) * 0.35;
    c += vec3(stars(uv, 0.5, t)) * 0.6 * smoothstep(0.1, 0.4, P.y) * (1.0 - disc);
    return mix(c, mix(uC3, uC1, smoothstep(0.2, -0.2, s.y)), disc * cut);
  }
  // The floor: a grid running toward you, its lines fading into the glow at the horizon.
  float below = hz - P.y;
  float depth = 0.15 / max(below, 1e-3);
  vec2 g = vec2(P.x * depth * 3.0, depth * 2.0 + t * 0.8) / uScale;
  vec2 gd = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-4));
  float line = (1.0 - min(min(gd.x, gd.y) / 1.5, 1.0)) * smoothstep(0.005, 0.1, below);
  return uC0 * 0.35 + uC1 * exp(-below * 14.0) * 0.6 + uC2 * line;
}`,
  lava: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  float f = 0.0;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    if (fi >= uA) break;
    // Each rising and sinking, drifting a little to the sides.
    vec2 at = vec2(sin(t * 0.11 * (0.7 + fi * 0.13) + fi * 1.7) * 0.36 * aspect, sin(t * 0.2 * (0.8 + fi * 0.11) + fi * 2.9) * 0.44);
    float r = 0.075 + 0.03 * sin(fi * 3.1 + 1.0);
    vec2 d = p - at;
    f += r * r / (dot(d, d) + 1e-4);
  }
  float e = fwidth(f) * 0.8 + 1e-4;
  float wax = smoothstep(1.0 - e, 1.0 + e, f);
  vec3 c = mix(uC0 * (0.8 + 0.4 * uv.y) + uC1 * smoothstep(0.4, 1.0, f) * 0.15, uC1, wax);
  return mix(c, uC2, smoothstep(1.4, 3.5, f) * wax);
}`,
  dots: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec2 g = p * 26.0;
  vec2 i = floor(g), f = fract(g) - 0.5;
  float h = hash(i);
  // A ripple out from the middle swells the dots as it passes.
  float wave = 0.5 + 0.5 * sin(length(i) * 0.32 - t * 1.4);
  float r = uA * 0.5 * (0.55 + 0.45 * wave);
  float d = length(f);
  float e = fwidth(d) + 1e-4;
  float disc = 1.0 - smoothstep(r - e, r + e, d);
  float twinkle = step(0.9, h) * (0.5 + 0.5 * sin(t * (1.5 + h * 3.0) + h * 40.0));
  return uC0 + mix(uC1, uC2, twinkle) * disc * (0.35 + 0.65 * wave);
}`,
  smoke: /* glsl */ `
vec3 shade(vec2 p, vec2 uv, float t) {
  vec2 s = p * 1.6;
  vec2 q = vec2(fbm(s + vec2(0.0, -t * 0.12)), fbm(s + vec2(5.2, 1.3) + t * 0.08));
  vec2 r = vec2(fbm(s + 3.5 * q + vec2(1.7, 9.2) + t * 0.1), fbm(s + 3.5 * q + vec2(8.3, 2.8) - t * 0.07));
  float f = fbm(s + 3.5 * r);
  // Thicker with density; lit where it curls most.
  float k = smoothstep(0.55 - 0.25 * uA, 0.95 - 0.2 * uA, f);
  k *= k;
  vec3 c = mix(uC0, uC1, k);
  return mix(c, uC2, smoothstep(0.65, 1.0, length(q)) * k);
}`,
};

// A picked colour as it's written (#rrggbb), 0–1 a channel.
// How many octaves of noise each shader adds up: 5, or 3 for a phone
// (lightShaders), whose screen shows little of the finest two.
let octaves = 5;
const octavesLine = () => `#define FIL_OCTAVES ${octaves}\n`;
/** Every shader made from now on with less detail in its noise and less
    work (`on`: a phone's, filScene.js), or as it is; a background drawn
    at most a pixel a point there (else one and a half). */
export function lightShaders(on) {
  octaves = on ? 3 : 5;
}
/** The most pixels a point a shader background is drawn at. */
export const shaderRatio = () => (octaves < 5 ? 1 : 1.5);

const srgb = (hex) =>
  new Vector3(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  );

/** The material that draws background shader `type` over a full-frame
    quad (tuneBgShader sets what it draws). */
export function bgShaderMaterial(type) {
  return new ShaderMaterial({
    uniforms: {
      uC0: { value: new Vector3() },
      uC1: { value: new Vector3() },
      uC2: { value: new Vector3() },
      uC3: { value: new Vector3() },
      uTime: { value: 0 },
      uScale: { value: 1 },
      uA: { value: 0 },
      uRes: { value: new Vector2(1, 1) },
    },
    vertexShader: VERTEX,
    fragmentShader:
      octavesLine() +
      COMMON +
      BODIES[BG_SHADERS[type] ? type : 'aurora'] +
      MAIN,
    depthTest: false,
    depthWrite: false,
  });
}

/** Material `m` (bgShaderMaterial's) drawing shader `s` (normalBgShader's)
    `time` seconds into it, on `width` × `height` pixels. */
export function tuneBgShader(m, s, time, width, height) {
  const u = m.uniforms;
  s.colors.forEach((c, i) => u[`uC${i}`].value.copy(srgb(c)));
  u.uTime.value = time;
  u.uScale.value = s.scale;
  u.uA.value = s[BG_SHADERS[s.type].params[0]?.k] ?? 0;
  u.uRes.value.set(width, height);
}

/** A background shader drawn into a texture (`texture`, the scene's
    background): set() the shader, setSize() as the view's pixels, draw()
    each frame before the scene, at `at` seconds in for a render (else as
    time goes by, at its speed). */
export function createShaderBackground() {
  const target = new WebGLRenderTarget(1, 1, {
    colorSpace: SRGBColorSpace,
    depthBuffer: false,
  });
  const quad = new FullScreenQuad(null);
  const made = new Map();
  let shader = normalBgShader();
  let time = 0;
  let last = null;
  return {
    texture: target.texture,
    set(next) {
      shader = normalBgShader(next);
    },
    setSize(width, height) {
      target.setSize(
        Math.max(1, Math.round(width)),
        Math.max(1, Math.round(height)),
      );
    },
    draw(renderer, at = null) {
      const now = performance.now() / 1000;
      // A long pause (the tab away, the view held) doesn't jump it on.
      if (last != null)
        time = (time + Math.min(0.1, now - last) * shader.speed) % 3600;
      last = now;
      let m = made.get(shader.type);
      if (!m) made.set(shader.type, (m = bgShaderMaterial(shader.type)));
      tuneBgShader(
        m,
        shader,
        at != null ? at * shader.speed : time,
        target.width,
        target.height,
      );
      quad.material = m;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      quad.render(renderer);
      renderer.setRenderTarget(was);
    },
    dispose() {
      target.dispose();
      for (const m of made.values()) m.dispose();
      made.clear();
    },
  };
}

/* Shaders on parts (fil.shaders: { part id: shader }): each laid over the
   part's own material (its program changed as it's made, onBeforeCompile),
   so the scene's lights, shadows, skeleton and the material's own maps
   still work, and the GLB keeps its plain material. Each is a function of
   where on the part it is (its own place, before a skeleton bends it, so
   the pattern stays on the surface), which way that faces and which way
   the eye is, how far into it it is, and the part's own colour; it sets
   the colour and the glow (in place of the material's), roughness and
   metal, can bend the normal and make it see-through (or cut it away). */

const PART_COMMON = /* glsl */ `
uniform vec3 uFilC0, uFilC1, uFilC2;
uniform float uFilTime, uFilScale, uFilA, uFilSpeed;
// Half the part's box, in vFilP's units: vFilP / uFilHalf is -1 to 1 across it.
uniform vec3 uFilHalf;
varying vec3 vFilP;
varying vec3 vFilN;
varying vec3 vFilV;
// What the shader says, its defaults set before it.
vec3 filColor;
vec3 filGlow;
float filRough;
float filMetal;
float filAlpha;
vec3 filBend;
float filEdge;
float filH(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float filNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(filH(i), filH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(filH(i + vec3(0.0, 1.0, 0.0)), filH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(filH(i + vec3(0.0, 0.0, 1.0)), filH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(filH(i + vec3(0.0, 1.0, 1.0)), filH(i + vec3(1.0)), f.x), f.y), f.z);
}
float filFbm(vec3 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < FIL_OCTAVES; i++) {
    v += a * filNoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return v;
}
// The nearest and next of points scattered in cells (Worley).
vec2 filCells(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int z = -1; z <= 1; z++)
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = vec3(filH(i + g), filH(i + g + 19.1), filH(i + g + 47.3));
        float d = length(g + o - f);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
  return vec2(d1, d2);
}
vec3 filHue(float h) { return clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
// How much a face turns from the eye (1 at its edge).
float filRim(vec3 n, vec3 v, float k) { return pow(1.0 - clamp(dot(n, v), 0.0, 1.0), k); }
vec3 filBox() { return vFilP / max(uFilHalf, vec3(1e-4)); }
`;

/* Each part shader: filShade(p, n, v, t, base), p its place on the part
   (its middle 0, about 1 to its edge, over the scale), n the way the face
   looks and v toward the eye (the view's space), t seconds in at its
   speed, base the part's colour (linear); uFilC0–2 its colours (linear),
   uFilA its own setting. filBox() is where it is in the part's box, -1 to
   1 each way whatever its scale, for a shader shaped to its part (a
   portal's rim, a beam's length). FIL_LIGHT: filLight(c, base) changes
   the light it ends up with (toon bands). */
const PART_BODIES = {
  foil: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float h = (1.0 - ndv) * uFilA * 0.55 + dot(p, vec3(0.35, 0.6, 0.25)) * uFilA * 0.3 + filFbm(p * 2.5 + t * 0.12) * 0.7 + t * 0.04;
  vec3 rainbow = mix(filHue(h), vec3(1.0), 0.3);
  // Glints: fine flakes catching the light.
  float glint = smoothstep(0.92, 1.0, filNoise(p * 70.0 + vec3(0.0, 0.0, t * 0.6))) * pow(ndv, 2.0);
  filColor = uFilC0 * rainbow;
  filMetal = 1.0;
  filRough = 0.16;
  filGlow = uFilC0 * rainbow * 0.1 + vec3(glint * 1.5);
}`,
  liquid: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  vec3 q = p * 1.4;
  vec3 w = vec3(filFbm(q + vec3(0.0, t * 0.25, 0.0)), filFbm(q + vec3(5.2, -t * 0.2, 1.3)), filFbm(q + vec3(2.1, 1.7, t * 0.22)));
  float m = filFbm(q + (w - 0.5) * 4.0 * uFilA + vec3(0.0, 0.0, t * 0.1));
  filColor = mix(uFilC1, uFilC0, smoothstep(0.32, 0.68, m));
  filMetal = 1.0;
  filRough = 0.05 + 0.08 * (1.0 - m);
  filBend = (w - 0.5) * 1.6 * uFilA;
}`,
  hologram: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float f = filRim(n, v, 2.2);
  float y = p.y * uFilA * 0.5 - t * 0.8;
  // Lines too fine for the pixels fade, not shimmer.
  float line = pow(abs(sin(y * 3.14159)), 10.0) * (1.0 - smoothstep(0.2, 0.5, fwidth(y)));
  // A brighter band sweeping up it, and now and then a flicker.
  float sweep = exp(-pow((fract(p.y * 0.2 - t * 0.12) - 0.5) * 9.0, 2.0));
  float flick = 1.0 - 0.35 * step(0.93, filNoise(vec3(t * 7.0, 0.0, 0.0)));
  filColor = vec3(0.0);
  filMetal = 0.0;
  filRough = 1.0;
  filGlow = mix(uFilC0, uFilC1, f) * (0.35 + 2.2 * f + 0.9 * line + 1.2 * sweep) * flick;
  filAlpha = clamp(0.12 + 0.75 * f + 0.4 * line + 0.3 * sweep, 0.0, 1.0) * flick;
}`,
  neon: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float f = filRim(n, v, mix(6.0, 1.5, uFilA));
  float pulse = 0.85 + 0.15 * sin(t * 2.5);
  filColor = uFilC0;
  filMetal = 0.0;
  filRough = 0.35;
  filGlow = uFilC1 * (f * 4.5 + 0.03) * pulse;
}`,
  gradient: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  vec3 q = p * 1.1;
  float a = filFbm(q + vec3(t * 0.09, 0.0, 0.0));
  float b = filFbm(q + vec3(4.1, t * 0.08, 2.0));
  vec3 c = mix(uFilC0, uFilC1, smoothstep(0.15, 0.85, a + p.y * 0.35));
  c = mix(c, uFilC2, smoothstep(0.4, 0.8, b));
  filColor = c;
  filMetal = 0.0;
  filRough = 0.4;
  filGlow = c * uFilA;
}`,
  lava: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  vec3 q = p * 2.0 + vec3(0.0, -t * 0.07, 0.0);
  vec2 c = filCells(q + (filFbm(q * 1.3 + t * 0.08) - 0.5) * 0.8);
  float crack = 1.0 - smoothstep(0.0, 0.04 + 0.22 * uFilA, c.y - c.x);
  float heat = crack * (0.55 + 0.45 * filFbm(q * 3.0 + vec3(0.0, t * 0.4, 0.0)));
  filColor = uFilC0 * (0.6 + 0.6 * filFbm(q * 5.0));
  filMetal = 0.0;
  filRough = 0.9;
  filGlow = mix(uFilC1, uFilC2, heat * heat) * heat * 4.0;
}`,
  water: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  vec3 q = p * 2.4;
  vec2 c = filCells(q + vec3(t * 0.15, t * 0.1, t * 0.3));
  float web = pow(1.0 - smoothstep(0.0, 0.3, c.y - c.x), 3.0);
  filColor = mix(uFilC0, uFilC1, 0.1 + 0.25 * filFbm(q + t * 0.1));
  filMetal = 0.0;
  filRough = 0.04;
  filGlow = uFilC1 * web * 0.8;
  filBend = (vec3(filFbm(q * 1.5 + t * 0.4), filFbm(q * 1.5 + 3.1 - t * 0.35), 0.5) - 0.5) * 1.2 * uFilA;
}`,
  film: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  // Light crossing a thin film and back: the colours it cancels.
  float d = (0.25 + uFilA * 1.2) * (0.7 + 0.8 * filFbm(p * 1.8 + vec3(t * 0.1, t * 0.06, 0.0)));
  float path = 2.0 * d * sqrt(1.0 - (1.0 - ndv * ndv) / 1.77);
  vec3 film = 0.5 + 0.5 * cos(6.2832 * path * vec3(1.0 / 0.65, 1.0 / 0.53, 1.0 / 0.45) * 1.6);
  filColor = mix(uFilC0, film, 0.85);
  filMetal = 1.0;
  filRough = 0.14;
  filGlow = film * 0.04;
}`,
  marble: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  vec3 q = p * 1.4 + vec3(0.0, 0.0, t * 0.02);
  // Soft veins flowing across it, fine gold ones here and there, the stone clouded.
  float s = sin((q.x * 0.8 + q.y * 0.5 + filFbm(q * 1.2) * (2.0 + 2.0 * uFilA)) * 3.0);
  float vein = pow(1.0 - smoothstep(0.0, 0.2, abs(s)), 2.0);
  float s2 = sin((q.y - q.z * 0.7 + filFbm(q * 2.5) * 1.6) * 7.0);
  float fine = (1.0 - smoothstep(0.0, 0.06, abs(s2))) * smoothstep(0.4, 0.6, filFbm(q * 1.7 + 5.0));
  vec3 c = mix(uFilC0, uFilC0 * 0.92, filFbm(q * 3.0));
  c = mix(c, uFilC1, vein * (0.45 + 0.45 * uFilA));
  c = mix(c, uFilC2, fine * uFilA);
  filColor = c;
  filMetal = fine * uFilA * 0.9;
  filRough = 0.2;
}`,
  stripes: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float s = fract((p.x + p.y) * uFilA * 0.25 - t * 0.3);
  float w = fwidth(s) * 1.5;
  float k = smoothstep(0.5 - w, 0.5 + w, s) * (1.0 - smoothstep(1.0 - w, 1.0, s));
  filColor = mix(uFilC0, uFilC1, k);
  filMetal = 0.0;
  filRough = 0.45;
}`,
  toon: /* glsl */ `
#define FIL_LIGHT
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  filMetal = 0.0;
  filRough = 0.9;
  filEdge = smoothstep(0.55, 0.7, filRim(n, v, 1.0));
}
vec3 filLight(vec3 c, vec3 base) {
  // How lit it is (its light over its own colour), in a few flat bands.
  vec3 w = vec3(0.2126, 0.7152, 0.0722);
  float l = dot(c, w) / max(dot(base, w), 0.03);
  float steps = floor(uFilA + 0.5);
  float b = floor(clamp(l * 0.75, 0.0, 0.999) * steps) / (steps - 1.0);
  vec3 lit = mix(uFilC0 * base * 1.5 + uFilC0 * 0.15, base * 1.1, clamp(b, 0.0, 1.0));
  return mix(lit, uFilC1, filEdge);
}`,
  dissolve: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float k = uFilA * (uFilSpeed > 0.0 ? 0.5 - 0.5 * cos(t * 0.8) : 1.0);
  float d = filFbm(p * 2.6 + 3.0);
  float cut = mix(0.18, 0.82, k);
  if (k > 0.002 && d < cut) discard;
  float e = (1.0 - smoothstep(0.0, 0.05, d - cut)) * step(0.002, k);
  filGlow = mix(uFilC0, uFilC1, e) * e * 5.0;
}`,
  xray: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float f = filRim(n, v, mix(4.0, 1.2, uFilA));
  float drift = 0.85 + 0.15 * filNoise(p * 3.0 + vec3(0.0, t * 0.5, 0.0));
  filColor = vec3(0.0);
  filMetal = 0.0;
  filRough = 1.0;
  filGlow = uFilC0 * (0.12 + 2.6 * f) * drift;
  filAlpha = clamp(0.05 + f * 0.95, 0.0, 1.0);
}`,
  plasma: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float f = filRim(n, v, 2.5);
  vec3 q = p * 1.6;
  // Noise folding over itself as it flows: bright threads where it folds.
  vec3 w = vec3(filFbm(q + vec3(0.0, t * 0.3, 0.0)), filFbm(q + vec3(3.1, 0.0, t * 0.27)), filFbm(q + vec3(t * 0.25, 1.7, 4.2)));
  float m = filFbm(q + (w - 0.5) * (1.5 + 3.0 * uFilA));
  float threads = pow(1.0 - abs(m - 0.5) * 2.0, 6.0);
  vec3 c = mix(uFilC1, uFilC2, smoothstep(0.4, 0.65, w.x));
  filColor = uFilC0;
  filMetal = 0.0;
  filRough = 0.25;
  filGlow = c * (threads * 2.4 + f * 1.6 + 0.12);
}`,
  portal: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  vec3 b = filBox();
  float r = length(b.xz);
  float a = atan(b.z, b.x);
  // Arms spiralling in to its middle, wobbling, dark at its heart, its rim lit.
  float s = sin(3.0 * a - (3.0 + 9.0 * uFilA) * log(max(r, 0.03)) / uFilScale - t * 2.0);
  float wob = filFbm(vec3(cos(a) * 1.5, sin(a) * 1.5, r * 3.0 / uFilScale - t * 0.6));
  float arms = smoothstep(0.35, 0.95, 0.5 + 0.5 * s + (wob - 0.5) * 0.9);
  float deep = smoothstep(0.05, 0.75, r);
  float rim = exp(-pow((r - 0.95) * 12.0, 2.0));
  filColor = mix(uFilC0, uFilC1, arms * deep * 0.5);
  filMetal = 0.0;
  filRough = 0.6;
  filGlow = uFilC1 * arms * deep * 1.8 + uFilC2 * (rim * 3.2 + arms * pow(r, 4.0) * 0.8);
}`,
  grid: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  vec3 b = filBox();
  float d = length(b.xz);
  // Lines across its floor sliding toward the eye, a pulse running out
  // from its middle, the whole of it fading out to its edges.
  vec2 g = p.xz * uFilA * 0.5 + vec2(0.0, t * 0.25);
  vec2 e = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-4));
  float line = 1.0 - min(min(e.x, e.y), 1.0);
  float pulse = exp(-pow((d - fract(t * 0.15) * 1.5) * 7.0, 2.0));
  float fade = 1.0 - smoothstep(0.3, 1.0, d);
  filColor = uFilC0;
  filMetal = 0.0;
  filRough = 0.35;
  filGlow = uFilC1 * line * (0.7 + 2.2 * pulse) * fade;
  filAlpha = fade * (0.82 + 0.18 * line);
}`,
  beam: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  vec3 b = filBox();
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  // Brightest at its top, gone by its bottom, soft at its sides, dust
  // drifting through it.
  float down = smoothstep(-1.05, 1.0, b.y);
  float k = down * (0.35 + 0.65 * down) * pow(ndv, 1.2) * (0.7 + 0.3 * filFbm(vec3(p.x * 2.0, p.y * 0.6 + t * 0.2, p.z * 2.0)));
  float dust = smoothstep(0.86, 1.0, filNoise(p * 16.0 + vec3(t * 0.05, -t * 0.35, 0.0))) * uFilA * down;
  filColor = vec3(0.0);
  filMetal = 0.0;
  filRough = 1.0;
  filGlow = uFilC0 * k * 2.2 + uFilC1 * dust * 2.5;
  filAlpha = clamp(k * 0.85 + dust * 0.7, 0.0, 1.0);
}`,
  fog: /* glsl */ `
void filShade(vec3 p, vec3 n, vec3 v, float t, vec3 base) {
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  // Soft billows drifting, thinning to nothing at its edges.
  float d = filFbm(p * 1.8 + vec3(t * 0.12, t * 0.03, -t * 0.08));
  d = smoothstep(0.28, 0.78, d + 0.15 * filFbm(p * 4.0 - t * 0.2));
  filColor = vec3(0.0);
  filMetal = 0.0;
  filRough = 1.0;
  filGlow = uFilC0 * (0.35 + 0.65 * d);
  filAlpha = clamp(d * pow(ndv, 1.2) * (0.25 + 0.75 * uFilA), 0.0, 1.0);
}`,
};

/* Where the shader goes into a three.js material's own program. */
const put = (src, at, code, before = false) =>
  src.includes(at)
    ? src.replace(at, before ? `${code}\n${at}` : `${at}\n${code}`)
    : src;
/* A part's program: its shader `type` (or none) laid into three.js's, and
   its stack of layers (`stack`, or none) on top of that: what's under the
   stack's lighting into the surface's colour, what's over it onto the lit
   picture. */
function partProgram(type, sh, lit, stack = null) {
  const layered = stack ? stackGlsl(stack) : null;
  // The facing as the material has it (bent by a skeleton, copies' own
  // turns), or the mesh's own where a plain material has none.
  sh.vertexShader = put(
    sh.vertexShader,
    '#include <common>',
    `uniform mat4 uFilFrame;\nvarying vec3 vFilP;\nvarying vec3 vFilN;\nvarying vec3 vFilV;\n${layered?.vary || ''}`,
  );
  sh.vertexShader = put(
    sh.vertexShader,
    '#include <project_vertex>',
    `vFilP = (uFilFrame * vec4(position, 1.0)).xyz;\nvFilV = -mvPosition.xyz;\nvFilN = ${sh.vertexShader.includes('#include <defaultnormal_vertex>') && lit ? 'transformedNormal' : 'normalMatrix * normal'};\n${layered?.vertex || ''}`,
  );
  let f = put(
    sh.fragmentShader,
    '#include <common>',
    octavesLine() +
      PART_COMMON +
      (type ? PART_BODIES[type] : '') +
      (layered ? layered.common : ''),
  );
  f = put(
    f,
    '#include <color_fragment>',
    /* glsl */ `{
  vec3 fv = normalize(vFilV);
  vec3 fn = normalize(vFilN);
  // A face seen from behind faces the eye too.
  if (dot(fn, fv) < 0.0) fn = -fn;
${
  type
    ? `  filColor = diffuseColor.rgb; filGlow = vec3(0.0); filRough = -1.0; filMetal = -1.0; filAlpha = 1.0; filBend = vec3(0.0); filEdge = 0.0;
  filShade(vFilP / uFilScale, fn, fv, uFilTime, diffuseColor.rgb);
  diffuseColor.rgb = filColor;
  diffuseColor.a *= filAlpha;`
    : ''
}
${
  layered
    ? `  filN = fn; filV = fv; filP = vFilP; filQ = filBox(); filBase = diffuseColor.rgb;
  diffuseColor.rgb = filPaint(diffuseColor.rgb);
  filAlbedo = diffuseColor.rgb;`
    : ''
}
}`,
  );
  if (type) {
    f = put(
      f,
      '#include <roughnessmap_fragment>',
      'if (filRough >= 0.0) roughnessFactor = filRough;',
    );
    f = put(
      f,
      '#include <metalnessmap_fragment>',
      'if (filMetal >= 0.0) metalnessFactor = filMetal;',
    );
    f = put(
      f,
      '#include <normal_fragment_maps>',
      'normal = normalize(normal + filBend);',
    );
    // Its glow in place of the material's own (kept underneath for when it comes off).
    f = f.includes('#include <emissivemap_fragment>')
      ? put(
          f,
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance = filGlow;',
        )
      : put(f, '#include <opaque_fragment>', 'outgoingLight += filGlow;', true);
    f = put(
      f,
      '#include <opaque_fragment>',
      '#ifdef FIL_LIGHT\noutgoingLight = filLight(outgoingLight, diffuseColor.rgb);\n#endif',
      true,
    );
  }
  if (layered)
    f = put(
      f,
      '#include <opaque_fragment>',
      'outgoingLight = filLit(filAlbedo, outgoingLight);',
      true,
    );
  sh.fragmentShader = f;
}

/* What a see-through one casts in a light's shadow: nothing (a beam,
   fog, a hologram cast none). */
const CASTS_NONE = /* glsl */ `void main() { discard; }`;
const castsNone = () =>
  new ShaderMaterial({
    vertexShader:
      'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: CASTS_NONE,
  });
let noShadow = null;
// The meshes casting none for their shader.
const unshadowed = new WeakSet();
function castShadow(mesh, on) {
  if (on) {
    if (!unshadowed.has(mesh)) return;
    unshadowed.delete(mesh);
    if (mesh.customDepthMaterial === noShadow?.depth)
      delete mesh.customDepthMaterial;
    if (mesh.customDistanceMaterial === noShadow?.distance)
      delete mesh.customDistanceMaterial;
    return;
  }
  noShadow ||= { depth: castsNone(), distance: castsNone() };
  unshadowed.add(mesh);
  mesh.customDepthMaterial = noShadow.depth;
  mesh.customDistanceMaterial = noShadow.distance;
}

/* The shaders on materials: each material → { type, spec, uniforms, t }. */
const layers = new WeakMap();
// The last time each model's shaders were moved on.
const lastAt = new WeakMap();
// Models that had a shader on a part, to take them off when it goes.
const shaded = new WeakSet();
const specOf = new WeakMap();
const box = new Box3();
const one = new Box3();
const sphere = new Sphere();
const partInv = new Matrix4();
const fit = new Matrix4();
const shift = new Matrix4();
const half = new Vector3();
// Each shaded mesh's place in its part, this frame.
const toPart = new WeakMap();

// Stacks that wouldn't compile here, by their programs' keys: their parts
// show what's under them instead.
const broken = new Set();
const stackKey = (type, lit, shape) =>
  `fil-part-${type || 'none'}-${lit}-${octaves}${shape ? `-${shape}` : ''}`;

/** Material `mat` wearing shader `s` and stack `st` (either may be null). */
function dress(mat, s, st = null, images = null) {
  let L = layers.get(mat);
  const kind = s ? PART_SHADERS[s.type] : null;
  const type = s?.type || null;
  const shape = st ? stackShape(st) : '';
  if (!L || L.type !== type || L.shape !== shape) {
    // Its own see-through settings, kept (a copy of a shaded material
    // brings them in its userData) to put back when the shader goes.
    mat.userData.filOwn ||= {
      transparent: mat.transparent,
      depthWrite: mat.depthWrite,
    };
    const uniforms = L?.uniforms || {
      uFilC0: { value: new Color() },
      uFilC1: { value: new Color() },
      uFilC2: { value: new Color() },
      uFilTime: { value: 0 },
      uFilScale: { value: 1 },
      uFilA: { value: 0 },
      uFilSpeed: { value: 1 },
      uFilFrame: { value: new Matrix4() },
      uFilHalf: { value: new Vector3(1, 1, 1) },
    };
    if (st) stackUniforms(st, uniforms);
    const lit = !mat.isMeshBasicMaterial;
    const key = stackKey(type, lit, shape);
    L = {
      type,
      shape,
      key,
      spec: null,
      stack: null,
      uniforms,
      t: L?.t || 0,
      clocks: L?.clocks || {},
      seen: false,
      fresh: true,
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      try {
        partProgram(type, sh, lit, st);
      } catch (e) {
        // (Never in the way of the frame: the next one shows what's under it.)
        broken.add(key);
        console.warn('A part’s layers couldn’t be made:', e?.message || e);
      }
    };
    mat.customProgramCacheKey = () => key;
    mat.needsUpdate = true;
    layers.set(mat, L);
  }
  if (s && L.spec !== s) {
    L.spec = s;
    const u = L.uniforms;
    for (let i = 0; i < 3; i++)
      u[`uFilC${i}`].value.set(s.colors[i] || s.colors[s.colors.length - 1]);
    u.uFilScale.value = s.scale;
    u.uFilA.value = s[kind.params[0]?.k] ?? 0;
    u.uFilSpeed.value = s.speed;
  }
  if (st && (L.stack !== st || images?.fresh)) {
    L.stack = st;
    tuneStack(L.uniforms, st, (src) => images?.of(src) || null);
  }
  // See-through ones draw after the rest, without hiding what's behind.
  const see = !!kind?.see;
  if (see !== L.see || (see && (!mat.transparent || mat.depthWrite))) {
    L.see = see;
    const own = mat.userData.filOwn;
    mat.transparent = see || own.transparent || mat.opacity < 1;
    mat.depthWrite = see ? false : own.depthWrite;
    mat.needsUpdate = true;
  }
  return L;
}

function undress(mat) {
  const own = mat.userData.filOwn;
  if (!layers.has(mat) && !own) return;
  layers.delete(mat);
  delete mat.onBeforeCompile;
  delete mat.customProgramCacheKey;
  if (own) {
    mat.transparent = own.transparent || mat.opacity < 1;
    mat.depthWrite = own.depthWrite;
    delete mat.userData.filOwn;
  }
  mat.needsUpdate = true;
}

/** Puts the shaders and stacks of layers model `root` keeps (its
    root.userData.fil's shaders and matLayers) on its parts' materials, a
    part's on every mesh in it (unless one inside has its own), takes them
    off those that no longer have one, and moves them on: to `at` seconds
    for a render, else by the time since the last call. A pattern is laid
    across the whole part, its middle at the part's, about 1 to its edge, so
    it's as large on a sword as on the body it's in. A model with neither
    is left alone: this does nothing to it, its materials or their programs.
    `resolve` gives a layer's picture's address; with `renderer`, a stack that
    wouldn't compile comes off (the part shows what's under it). lookRender.js
    calls it before each frame. */
export function partShadersFrame(
  root,
  at = null,
  { resolve = null, renderer = null } = {},
) {
  if (!root) return;
  const raw = root.userData.fil?.shaders;
  const rawStacks = root.userData.fil?.matLayers;
  const any =
    (raw && Object.keys(raw).length > 0) ||
    (rawStacks && Object.keys(rawStacks).length > 0);
  if (!any && !shaded.has(root)) return;
  if (any) shaded.add(root);
  else shaded.delete(root);
  let specs = raw ? specOf.get(raw) : {};
  if (!specs) specOf.set(raw, (specs = normalShaders(raw)));
  let stacks = rawStacks ? specOf.get(rawStacks) : {};
  if (!stacks) specOf.set(rawStacks, (stacks = normalStacks(rawStacks)));
  const images = {
    of: (src) => layerPicture(src, resolve, octaves < 5),
    fresh: picturesCameIn(),
  };
  const now = performance.now() / 1000;
  const was = lastAt.get(root);
  lastAt.set(root, now);
  // A long pause (the tab away, the view held) doesn't jump them on.
  const dt = was == null ? 0 : Math.min(0.1, Math.max(0, now - was));
  // The parts wearing one, each with its meshes; the meshes wearing none.
  const parts = [];
  const plain = [];
  const fil = root.userData.fil;
  const walk = (o, part) => {
    if (o.userData?.helper) return;
    const id = o.userData?.fid;
    // (A part showing a video or a web page draws its own program, whatever
    // the group it's in wears.)
    if (id && (fil?.videos?.[id] || fil?.webs?.[id])) part = null;
    if (id && (specs[id] || stacks[id]))
      parts.push(
        (part = {
          o,
          s: specs[id] || part?.s || null,
          st: stacks[id] || part?.st || null,
          meshes: [],
        }),
      );
    if (o.isMesh && o.material) (part ? part.meshes : plain).push(o);
    for (const c of o.children) walk(c, part);
  };
  walk(root, null);
  // Each material on one mesh while it's shaded (its pattern placed for
  // that mesh): one a shaded mesh shares with another becomes two.
  const claimed = new Map();
  const own = (o, by) => {
    const list = Array.isArray(o.material) ? o.material : [o.material];
    let changed = false;
    const next = list.map((m) => {
      if (!m?.isMaterial) return m;
      if (claimed.has(m) && claimed.get(m) !== by) {
        changed = true;
        m = m.clone();
      }
      claimed.set(m, by);
      return m;
    });
    if (changed) o.material = Array.isArray(o.material) ? next : next[0];
    return next.filter((m) => m?.isMaterial);
  };
  for (const o of plain) {
    for (const m of own(o, null)) undress(m);
    castShadow(o, true);
  }
  for (const { o: part, s, st, meshes } of parts) {
    partInv.copy(part.matrixWorld).invert();
    box.makeEmpty();
    for (const mesh of meshes) {
      const g = mesh.geometry;
      if (!g?.attributes?.position) continue;
      g.boundingBox || g.computeBoundingBox();
      let rel = toPart.get(mesh);
      if (!rel) toPart.set(mesh, (rel = new Matrix4()));
      rel.multiplyMatrices(partInv, mesh.matrixWorld);
      box.union(one.copy(g.boundingBox).applyMatrix4(rel));
    }
    if (box.isEmpty()) continue;
    const r = Math.max(box.getBoundingSphere(sphere).radius, 1e-6);
    fit
      .makeScale(1 / r, 1 / r, 1 / r)
      .multiply(
        shift.makeTranslation(
          -sphere.center.x,
          -sphere.center.y,
          -sphere.center.z,
        ),
      );
    box.getSize(half).multiplyScalar(0.5 / r);
    const see = !!(s && PART_SHADERS[s.type].see);
    for (const mesh of meshes) {
      if (!mesh.geometry?.attributes?.position) continue;
      castShadow(mesh, !see);
      for (const m of own(mesh, mesh)) {
        // (A stack that won't compile: the shader alone, or the plain material.)
        const lit = !m.isMeshBasicMaterial;
        const worn =
          st && !broken.has(stackKey(s?.type, lit, stackShape(st))) ? st : null;
        if (!s && !worn) {
          undress(m);
          continue;
        }
        const L = dress(m, s, worn, images);
        // A program it had before comes back from three's own cache, its
        // shader not made again, and with whatever uniforms the last one made
        // had: a plain material's has none of these (their values stop, and a
        // noise picture left unbound draws nothing at all). So they're told.
        if (L.fresh && renderer) {
          L.fresh = false;
          const held = renderer.properties.get(m)?.uniforms;
          if (held) Object.assign(held, L.uniforms);
        }
        L.uniforms.uFilFrame.value.multiplyMatrices(fit, toPart.get(mesh));
        L.uniforms.uFilHalf.value.copy(half);
        if (L.ticked !== now) {
          L.ticked = now;
          if (s) {
            L.t = at != null ? at * s.speed : (L.t + dt * s.speed) % 3600;
            L.uniforms.uFilTime.value = L.t;
          }
          if (worn) driftStack(L.uniforms, worn, L.clocks, dt, at);
        }
        if (worn && renderer && !L.seen) checkProgram(m, L, renderer);
      }
    }
  }
}

/* Whether material `m`'s stack compiled, once three has tried: one that
   didn't would draw nothing, so it comes off. (three looks when it first
   uses a program, and says on the program's diagnostics.) */
function checkProgram(m, L, renderer) {
  const program = renderer.properties.get(m)?.currentProgram;
  const said = program?.diagnostics;
  if (!said) return;
  L.seen = true;
  if (said.runnable) return;
  broken.add(L.key);
  console.warn(
    'A part’s layers didn’t compile here, so it shows its own material.',
  );
}

/** Whether stack `st` couldn't be drawn here, over shader type `type`. */
export const stackBroken = (st, type = null) =>
  !!st?.length &&
  (broken.has(stackKey(type, true, stackShape(st))) ||
    broken.has(stackKey(type, false, stackShape(st))));

/** Whether material `m` wears a part's shader now. */
export const wearsShader = (m) => layers.has(m);

/** Runs `fn` with model `root`'s materials as their own (not see-through
    for a shader), for the GLB to keep them so; the next frame dresses
    them again. */
export async function withoutPartShaders(root, fn) {
  const kept = [];
  root?.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      const own = m?.userData?.filOwn;
      if (!own) continue;
      kept.push([m, own, m.transparent, m.depthWrite]);
      m.transparent = own.transparent || m.opacity < 1;
      m.depthWrite = own.depthWrite;
      delete m.userData.filOwn;
    }
  });
  try {
    return await fn();
  } finally {
    for (const [m, own, transparent, depthWrite] of kept) {
      m.userData.filOwn = own;
      m.transparent = transparent;
      m.depthWrite = depthWrite;
    }
  }
}
