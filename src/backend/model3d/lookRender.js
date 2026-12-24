import {
  AddEquation,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CustomBlending,
  DataTexture,
  DataUtils,
  DepthTexture,
  DirectionalLight,
  DoubleSide,
  EquirectangularReflectionMapping,
  Group,
  HalfFloatType,
  HemisphereLight,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshMatcapMaterial,
  MeshNormalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  OneFactor,
  PCFSoftShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  ShadowMaterial,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  UniformsUtils,
  Vector2,
  Vector3,
  VSMShadowMap,
  WebGLRenderTarget,
  ZeroFactor,
  ACESFilmicToneMapping,
  AgXToneMapping,
  CineonToneMapping,
  NeutralToneMapping,
  NoToneMapping,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import {
  EFFECTS,
  EFFECT_ORDER,
  GROUNDS,
  normalLook,
  photoFile,
  SWEEP_WIDE,
} from './look.js';
import { createFog, createReflection, fogShows } from './lookFloor.js';
import {
  AberrationShader,
  AsciiShader,
  DitherShader,
  GlitchShader,
  GradeShader,
  GrainShader,
  HalftoneShader,
  InkShader,
  PaintShader,
  PixelateShader,
  ScanlinesShader,
  VignetteShader,
  paletteOf,
} from './lookShaders.js';
import {
  createShaderBackground,
  partShadersFrame,
  shaderRatio,
  wearsShader,
} from './shaderLib.js';

/* Draws a model's look (look.js) in a three.js scene: its sky (made here,
   no pictures to fetch, or a photographed one, an HDRI loaded from its
   file), lights placed around the model by its size, a
   floor that catches their shadows or a backdrop (a studio sweep, a
   ground) at its size, what stands on it mirrored in the floor and fog low
   over it (lookFloor.js), a shader moving behind it and the parts' own
   shaders on them (shaderLib.js), and its effects through a composer.
   The viewport (viewport.js) keeps its helpers (grid, gizmo, boxes) on
   layer OVERLAY and draws them over the picture after, untouched by the
   effects; everything else is on layer 0. Other view modes (Solid,
   Wireframe…) draw the model in one material, without the look. */

export const OVERLAY = 1;
const TONE = {
  neutral: NeutralToneMapping,
  aces: ACESFilmicToneMapping,
  agx: AgXToneMapping,
  filmic: CineonToneMapping,
  none: NoToneMapping,
};
const RAD = Math.PI / 180;
/** Where a light at `around`, `height` (degrees) is, from the model's middle. */
export const dirOf = (around, height) =>
  new Vector3(
    Math.sin(around * RAD) * Math.cos(height * RAD),
    Math.sin(height * RAD),
    Math.cos(around * RAD) * Math.cos(height * RAD),
  );

/* Skies: a dome of colour, with a sun, moon or lit panels in it. */
function dome(top, mid, bottom) {
  return new Mesh(
    new SphereGeometry(50, 48, 24),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new Color(top) },
        mid: { value: new Color(mid) },
        bottom: { value: new Color(bottom) },
      },
      vertexShader:
        'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform vec3 top, mid, bottom; varying vec3 vDir; void main() { float y = normalize(vDir).y; vec3 c = y > 0.0 ? mix(mid, top, pow(y, 0.55)) : mix(mid, bottom, pow(-y, 0.35)); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
}
const glow = (color, k, r, at) => {
  const m = new Mesh(
    new SphereGeometry(r, 24, 12),
    new MeshBasicMaterial({ color: new Color(color).multiplyScalar(k) }),
  );
  m.position.copy(at.multiplyScalar(40));
  return m;
};
const panel = (color, k, w, h, at) => {
  const m = new Mesh(
    new PlaneGeometry(w, h),
    new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(k),
      side: DoubleSide,
    }),
  );
  m.position.copy(at.multiplyScalar(30));
  m.lookAt(0, 0, 0);
  return m;
};
function skyScene(kind, day) {
  if (kind === 'studio') return new RoomEnvironment();
  const s = new Scene();
  if (kind === 'day') {
    // Preetham's sky, its sun where the look puts it, hazier with haze.
    const sky = new Sky();
    sky.scale.setScalar(60);
    const u = sky.material.uniforms;
    // Clear air is a deep blue; haze whitens it and spreads the sun's glow.
    u.turbidity.value = 1.4 + day.haze * 11;
    u.rayleigh.value = 2.4 - day.haze * 1.4;
    u.mieCoefficient.value = 0.003 + day.haze * 0.012;
    u.mieDirectionalG.value = 0.8;
    u.sunPosition.value.copy(dirOf(day.around, day.height));
    s.add(sky);
    return s;
  }
  if (kind === 'hdri') {
    // A photo studio, lit as an HDR is: a dim room with a big softbox
    // overhead, a key box at the front left, strip lights behind each side,
    // a white card for fill at the front right, and a warm floor.
    s.add(
      dome('#57524d', '#3b3733', '#2b2520'),
      panel('#ffffff', 5, 30, 18, dirOf(0, 82)),
      panel('#fff3e6', 14, 13, 19, dirOf(45, 24)),
      panel('#ffffff', 9, 4, 26, dirOf(-150, 18)),
      panel('#f1f5ff', 7, 4, 26, dirOf(150, 18)),
      panel('#e9eef7', 1.6, 16, 20, dirOf(-55, 8)),
    );
    return s;
  }
  if (kind === 'soft')
    s.add(
      dome('#d6e2f2', '#f4f6f8', '#5e626b'),
      panel('#ffffff', 2.2, 60, 60, new Vector3(0, 1, 0)),
    );
  else if (kind === 'sunset')
    s.add(
      dome('#2d3170', '#ff9a5c', '#1c1522'),
      glow('#fff0d0', 40, 2.4, dirOf(65, 14)),
    );
  else if (kind === 'night')
    s.add(
      dome('#04071a', '#1a2550', '#020308'),
      glow('#d6e4ff', 14, 1.8, dirOf(-40, 45)),
    );
  else if (kind === 'neon')
    s.add(
      dome('#0c0816', '#120a1f', '#050409'),
      panel('#ff2bb0', 10, 14, 26, dirOf(125, 12)),
      panel('#22e0ff', 10, 14, 26, dirOf(-125, 12)),
      panel('#7a4dff', 4, 40, 6, dirOf(0, 70)),
    );
  return s;
}
/** Where photographed sky `tex`'s sun is (an equirectangular HDR's
    brightest spot, when it stands out from the rest: a clear day's sun, a
    studio's key softbox), as a direction in the sky's own frame, and its
    colour: { dir: [x, y, z], color }, else null (an overcast sky lights
    from all over). */
export function sunOf(tex) {
  const { data, width: w, height: h } = tex?.image || {};
  if (!data || !w || !h) return null;
  const half = data instanceof Uint16Array;
  const at = (i) => (half ? DataUtils.fromHalfFloat(data[i]) : data[i]);
  const lum = (i) => 0.2126 * at(i) + 0.7152 * at(i + 1) + 0.0722 * at(i + 2);
  const step = Math.max(1, Math.floor(w / 256));
  let best = -1;
  let px = 0;
  let py = 0;
  let sum = 0;
  let n = 0;
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) {
      const l = lum((y * w + x) * 4);
      sum += l;
      n += 1;
      if (l > best) [best, px, py] = [l, x, y];
    }
  // (A clear sky's sun is thousands of times the rest, a sunset's ten or more; an overcast sky five.)
  if (!(best > 0) || best < (sum / n) * 9) return null;
  // Its colour: the spot's, brightest channel at one, softened toward
  // white (a sunset's sun is nearly red where it burns, warm in its light).
  const c = [0, 0, 0];
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const i =
        (Math.min(h - 1, Math.max(0, py + dy)) * w + ((px + dx + w) % w)) * 4;
      for (let k = 0; k < 3; k++) c[k] += at(i + k);
    }
  const top = Math.max(...c) || 1;
  // Row 0 is the top (the file's first line, drawn flipped), and three
  // reads an equirectangular picture at u = atan(z, x) / 2π + ½.
  const lat = (0.5 - (py + 0.5) / h) * Math.PI;
  const lon = ((px + 0.5) / w - 0.5) * 2 * Math.PI;
  return {
    dir: [
      Math.cos(lon) * Math.cos(lat),
      Math.sin(lat),
      Math.sin(lon) * Math.cos(lat),
    ],
    color:
      '#' +
      c
        .map((v) =>
          Math.round((0.45 + 0.55 * Math.sqrt(Math.max(0, v) / top)) * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join(''),
  };
}

const disposeScene = (s) =>
  s.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose?.();
  });

/* Matcaps for Solid, Matcap and X-ray, painted on a canvas. */
function matcap(stops, shine) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(100, 92, 8, 128, 128, 132);
  stops.forEach(([at, c]) => grad.addColorStop(at, c));
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  if (shine) {
    const s = g.createRadialGradient(92, 80, 0, 92, 80, 46);
    s.addColorStop(0, 'rgba(255,255,255,0.85)');
    s.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = s;
    g.fillRect(0, 0, 256, 256);
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}
/* The glyphs ASCII draws, darkest first. */
const GLYPHS = ' .:-=+*#%@';
function glyphAtlas() {
  const cell = 48;
  const cv = document.createElement('canvas');
  cv.width = cell * GLYPHS.length;
  cv.height = cell;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#fff';
  g.font = `700 ${cell * 0.8}px ui-monospace, Menlo, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...GLYPHS].forEach((ch, i) =>
    g.fillText(ch, i * cell + cell / 2, cell / 2 + 2),
  );
  const t = new CanvasTexture(cv);
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  return t;
}
function gradientTexture(top, bottom) {
  const cv = document.createElement('canvas');
  cv.width = 2;
  cv.height = 256;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}
const linear = (hex) => {
  const c = new Color(hex);
  return new Vector3(c.r, c.g, c.b);
};
const srgb = (hex) =>
  new Vector3(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  );

/** Ink outlines (lookShaders.js InkShader): the scene's normals and depth
    drawn first, then edges over the picture. `hidden()`: what to leave out
    (the floor). */
class InkPass extends Pass {
  constructor(scene, camera, hidden) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.hidden = hidden;
    this.target = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      depthTexture: new DepthTexture(1, 1),
    });
    this.normals = new MeshNormalMaterial();
    this.material = new ShaderMaterial({
      ...InkShader,
      uniforms: UniformsUtils.clone(InkShader.uniforms),
    });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) {
    this.target.setSize(w, h);
    this.material.uniforms.resolution.value.set(w, h);
  }
  render(renderer, writeBuffer, readBuffer) {
    const { scene, camera } = this;
    const off = this.hidden().filter((o) => o.visible);
    off.forEach((o) => (o.visible = false));
    const bg = scene.background;
    const clear = renderer.getClearColor(new Color());
    const alpha = renderer.getClearAlpha();
    scene.background = null;
    scene.overrideMaterial = this.normals;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    scene.background = bg;
    renderer.setClearColor(clear, alpha);
    off.forEach((o) => (o.visible = true));
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tNormal.value = this.target.texture;
    u.tDepth.value = this.target.depthTexture;
    u.near.value = camera.near;
    u.far.value = camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (!this.renderToScreen && this.clear) renderer.clear();
    this.quad.render(renderer);
  }
  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.normals.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
/** `pass` drawing the scene for itself (depth, normals) without the
    background in it, which would read as something there, nor what
    `hidden()` says (layers that aren't surfaces). */
function bareRender(pass, scene, hidden = null) {
  const render = pass.render.bind(pass);
  pass.render = (...args) => {
    const bg = scene.background;
    const off = hidden ? hidden().filter((o) => o.visible) : [];
    scene.background = null;
    for (const o of off) o.visible = false;
    try {
      render(...args);
    } finally {
      scene.background = bg;
      for (const o of off) o.visible = true;
    }
  };
  return pass;
}

/* Backdrops, at a radius of 1 (scaled to the model's): a studio's sweep
   and a ground, with their materials' patterns painted on a canvas. */

/** A sweep: a floor from `size` in front, to the wall `distance` behind,
    bending up into it over `curve` of its `height`, and far wider than that
    to each side: from any corner of the room a view looked past `size`, and
    its end showed as a curved edge against the background. UVs in the same
    units, for its pattern's tiles. */
export function sweepGeometry({ size, distance, height, curve }) {
  const R = Math.max(
    0.001,
    Math.min(curve * height, height, distance + size * 0.9),
  );
  const back = -distance;
  const prof = [
    [size, 0],
    [back + R, 0],
  ];
  const N = 28;
  for (let i = 1; i <= N; i++) {
    const a = -Math.PI / 2 - (i / N) * (Math.PI / 2);
    prof.push([back + R + R * Math.cos(a), R + R * Math.sin(a)]);
  }
  prof.push([back, height]);
  const pos = [];
  const nor = [];
  const uv = [];
  let arc = 0;
  prof.forEach(([z, y], i) => {
    if (i) arc += Math.hypot(z - prof[i - 1][0], y - prof[i - 1][1]);
    // Facing the model: up on the floor, forward on the wall.
    const [z0, y0] = prof[Math.max(0, i - 1)];
    const [z1, y1] = prof[Math.min(prof.length - 1, i + 1)];
    const tl = Math.hypot(z1 - z0, y1 - y0) || 1;
    const [nz, ny] = [(y1 - y0) / tl, -(z1 - z0) / tl];
    for (const x of [-size * SWEEP_WIDE, size * SWEEP_WIDE]) {
      pos.push(x, y, z);
      nor.push(0, ny, nz);
      uv.push(x, -arc);
    }
  });
  const index = [];
  for (let i = 0; i + 1 < prof.length; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  return g;
}
/** A ground: a disc `size` across from its middle, UVs in the same units. */
function groundGeometry(size) {
  const g = new CircleGeometry(size, 96).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  return g;
}
/** Pattern `kind` (look.js GROUNDS) in greys about white, for the
    backdrop's colour to tint: one tile of it. */
function patternTexture(kind) {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  if (kind === 'concrete' || kind === 'sand') {
    // Blotches, then grains.
    for (let i = 0; i < (kind === 'sand' ? 30 : 90); i++) {
      const r = (kind === 'sand' ? 60 : 30) + rnd() * 90;
      const x = rnd() * S,
        y = rnd() * S;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, grey(Math.round(200 + rnd() * 40), 0.35));
      grad.addColorStop(1, grey(230, 0));
      g.fillStyle = grad;
      for (const [ox, oy] of [
        [0, 0],
        [S, 0],
        [-S, 0],
        [0, S],
        [0, -S],
      ])
        g.fillRect(x - r + ox, y - r + oy, r * 2, r * 2);
    }
    for (let i = 0; i < (kind === 'sand' ? 26000 : 14000); i++) {
      g.fillStyle = grey(
        Math.round(150 + rnd() * 105),
        kind === 'sand' ? 0.55 : 0.4,
      );
      g.fillRect(
        rnd() * S,
        rnd() * S,
        kind === 'sand' ? 1.5 : 2,
        kind === 'sand' ? 1.5 : 2,
      );
    }
    if (kind === 'sand')
      for (let y = 0; y < S; y += 18) {
        g.strokeStyle = grey(205, 0.25);
        g.lineWidth = 3;
        g.beginPath();
        for (let x = 0; x <= S; x += 8)
          g.lineTo(x, y + Math.sin((x / S) * Math.PI * 4 + y) * 5);
        g.stroke();
      }
  } else if (kind === 'grass') {
    g.fillStyle = grey(170);
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * S,
        y = rnd() * S,
        l = 6 + rnd() * 14,
        lean = (rnd() - 0.5) * 8;
      g.strokeStyle = grey(Math.round(140 + rnd() * 115), 0.85);
      g.lineWidth = 1 + rnd() * 1.2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + lean, y - l);
      g.stroke();
    }
  } else if (kind === 'wood') {
    const planks = 5;
    const w = S / planks;
    for (let i = 0; i < planks; i++) {
      g.fillStyle = grey(Math.round(200 + rnd() * 50));
      g.fillRect(i * w, 0, w, S);
      for (let k = 0; k < 40; k++) {
        g.strokeStyle = grey(Math.round(150 + rnd() * 60), 0.35);
        g.lineWidth = 0.6 + rnd() * 1.6;
        const x0 = i * w + rnd() * w;
        g.beginPath();
        for (let y = 0; y <= S; y += 16)
          g.lineTo(x0 + Math.sin(y / 60 + k) * 3, y);
        g.stroke();
      }
      g.fillStyle = grey(110, 0.8);
      g.fillRect(i * w, 0, 2, S);
      const seam = rnd() * S;
      g.fillRect(i * w, seam, w, 2);
    }
  } else if (kind === 'tiles') {
    const n = 4;
    const w = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = grey(Math.round(236 + rnd() * 18));
        g.fillRect(i * w, j * w, w, w);
      }
    g.fillStyle = grey(150);
    for (let i = 0; i < n; i++) {
      g.fillRect(i * w, 0, 4, S);
      g.fillRect(0, i * w, S, 4);
    }
  } else if (kind === 'checker') {
    g.fillStyle = grey(95);
    g.fillRect(0, 0, S / 2, S / 2);
    g.fillRect(S / 2, S / 2, S / 2, S / 2);
  } else if (kind === 'grid') {
    g.fillStyle = grey(160);
    for (let i = 0; i < 8; i++) {
      const w = i % 4 === 0 ? 3 : 1.5;
      g.fillRect((i * S) / 8, 0, w, S);
      g.fillRect(0, (i * S) / 8, S, w);
    }
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
/** A ground's edge melting away: solid to `1 − fade` of its radius. */
function fadeTexture(fade) {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(Math.max(0, Math.min(0.99, 1 - fade)), '#fff');
  grad.addColorStop(1, '#000');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return new CanvasTexture(cv);
}

/* Styles (look.js SHADES) on the model's own materials: each drawn as a
   toon (Anime) or a soft painted material (Stylised game) made from it,
   swapped in only while the picture is drawn and put back after, so its
   own (what's saved, inspected and painted) never change. Its colour,
   textures, see-through and glow carry over; Photoreal keeps them. */
const SHADED = { anime: 'toon', game: 'painted' };
/** Anime's light, by how squarely it lands (n·l): none past the edge, a
    half band, then full. What's turned away takes the fill's light alone,
    so a rim from behind only lights the edges. */
function toonRamp() {
  const W = 256;
  const d = new Uint8Array(W);
  for (let i = 0; i < W; i++) {
    const nl = (i / (W - 1)) * 2 - 1;
    d[i] = nl < 0.06 ? 0 : nl < 0.5 ? 150 : 255;
  }
  const t = new DataTexture(d, W, 1, RedFormat);
  t.minFilter = t.magFilter = NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
/* Stylised game's light: wrapped a little round the shaded side and
   stepped softly, as a painter shades, with no hard line where it ends. */
const PAINTED_LIGHT = ShaderChunk.lights_physical_pars_fragment.replace(
  'vec3 irradiance = dotNL * directLight.color;',
  'float wrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + 0.4 ) / 1.4 ); wrapNL = mix( wrapNL, smoothstep( 0.15, 0.85, wrapNL ), 0.55 ); vec3 irradiance = wrapNL * directLight.color;',
);
// What a style's material takes from the model's own, as it is now.
const CARRY = [
  'map',
  'alphaMap',
  'alphaTest',
  'alphaHash',
  'aoMap',
  'aoMapIntensity',
  'emissiveMap',
  'emissiveIntensity',
  'normalMap',
  'normalMapType',
  'bumpMap',
  'bumpScale',
  'displacementMap',
  'displacementScale',
  'displacementBias',
  'lightMap',
  'lightMapIntensity',
  'opacity',
  'transparent',
  'side',
  'shadowSide',
  'vertexColors',
  'depthTest',
  'depthWrite',
  'colorWrite',
  'visible',
  'flatShading',
  'fog',
  'blending',
  'premultipliedAlpha',
  'alphaToCoverage',
  'polygonOffset',
  'polygonOffsetFactor',
  'polygonOffsetUnits',
  'wireframe',
];
const PBR = ['roughnessMap', 'metalnessMap', 'envMap'];
/** What a change to needs the material's shader made again. */
const programOf = (m) =>
  [
    m.map,
    m.alphaMap,
    m.aoMap,
    m.emissiveMap,
    m.normalMap,
    m.bumpMap,
    m.displacementMap,
    m.lightMap,
    m.roughnessMap,
    m.metalnessMap,
  ]
    .map((x) => (x ? 1 : 0))
    .join('') +
  `${m.vertexColors}${m.flatShading}${m.alphaTest > 0}${m.alphaHash}${m.side}${m.transparent}${m.normalMapType}${m.premultipliedAlpha}`;
/** Whether a style redraws material `m`: lit ones, not glass, nor one
    wearing a part's shader (shaderLib.js), which keeps it. */
const restyles = (m) =>
  !!m &&
  (m.isMeshStandardMaterial ||
    m.isMeshPhongMaterial ||
    m.isMeshLambertMaterial) &&
  !(m.transmission > 0) &&
  !wearsShader(m);

/** The look for `scene` seen by `camera`, drawn by `renderer`. A
    photographed sky's file is loaded from its address as `resolve(src)`
    gives it (a library file's, signed; one beside the page), else as it
    is; its 1k copy on a `phone`. `small` (a phone, too): a floor reflection
    in less detail. */
export function createLook(
  renderer,
  scene,
  camera,
  { resolve = null, phone = false, small = phone } = {},
) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const pmrem = new PMREMGenerator(renderer);
  const skies = new Map();
  let gone = false;
  // The Daylight sky is made again as its sun moves: only the last kept.
  let dayKey = '';
  /* A photographed sky (look.photo): its HDR file loaded and made the
     environment through PMREM. Until it's in, the one before it shows
     (Studio the first time); one whose file can't be had shows Studio. */
  const photo = { file: '', env: null, sun: null, wait: null, failed: false };
  let photoN = 0;
  const photoSky = () => {
    const file = photoFile(look.photo, phone);
    if (file && file !== photo.file) {
      photo.file = file;
      photo.failed = false;
      const n = ++photoN;
      photo.wait = (async () => {
        const url = resolve ? await resolve(file) : file;
        if (!url) throw new Error('Its file can’t be read.');
        const tex = await new RGBELoader().loadAsync(url);
        if (n !== photoN || gone) return tex.dispose();
        tex.mapping = EquirectangularReflectionMapping;
        const env = pmrem.fromEquirectangular(tex).texture;
        const sun = sunOf(tex);
        tex.dispose();
        photo.env?.dispose();
        Object.assign(photo, { env, sun });
        surroundings();
      })()
        .catch((e) => {
          if (n !== photoN || gone) return;
          photo.failed = true;
          surroundings();
          console.warn('The photo sky couldn’t be loaded:', e?.message || e);
        })
        .finally(() => {
          if (n === photoN) photo.wait = null;
        });
    }
    return photo.failed ? null : photo.env;
  };
  const skyOf = (kind) => {
    if (kind === 'none') return null;
    if (kind === 'photo') return photoSky() || skyOf('studio');
    const key =
      kind === 'day'
        ? `day:${look.day.around}:${look.day.height}:${look.day.haze}`
        : kind;
    if (kind === 'day' && key !== dayKey) {
      skies.get(dayKey)?.dispose();
      skies.delete(dayKey);
      dayKey = key;
    }
    if (!skies.has(key)) {
      const s = skyScene(kind, look.day);
      skies.set(key, pmrem.fromScene(s, kind === 'day' ? 0.01 : 0.04).texture);
      disposeScene(s);
    }
    return skies.get(key);
  };
  const rig = new Group();
  rig.name = 'Look';
  scene.add(rig);
  const floor = new Mesh(
    new PlaneGeometry(1, 1),
    new ShadowMaterial({ opacity: 0.45, depthWrite: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.visible = false;
  scene.add(floor);
  // The backdrop, in place of the shadow floor when there is one.
  const stage = new Group();
  stage.name = 'Backdrop';
  scene.add(stage);
  const stageMat = new MeshStandardMaterial({
    color: 0xd6d3cd,
    roughness: 0.9,
    metalness: 0,
  });
  const stageMesh = new Mesh(new BufferGeometry(), stageMat);
  stageMesh.receiveShadow = true;
  stage.add(stageMesh);
  stage.visible = false;
  let stageKey = '';
  const patterns = new Map();
  let fadeKey = -1;
  let fadeMap = null;

  let look = normalLook(undefined);

  /* The floor's reflection and the fog (lookFloor.js), each made the first
     time it's on. `noMirror`: a phone's budget has dropped the reflection.
     `mirrorTo`: how far Play's floor reaches, past the look's own. */
  let mirror = null;
  let mist = null;
  let noMirror = false;
  let mirrorTo = 0;
  const reflects = () =>
    look.reflection.on && look.reflection.strength > 0 && !noMirror;
  // (Other layers that aren't surfaces, for passes drawing depth or normals.)
  const notSurfaces = () => [mist?.layer, mirror?.mesh].filter(Boolean);
  // Where the plane goes: as the backdrop's floor, or a soft disc on nothing.
  function mirrorShape() {
    const b = look.backdrop;
    const { c, r, floor: y } = fit;
    if (mirrorTo)
      return { c, r, floor: y, turn: 0, size: mirrorTo / r, fade: 0.4 };
    if (b.kind === 'ground')
      return {
        c,
        r,
        floor: y,
        turn: b.turn,
        size: b.size,
        fade: Math.max(0.05, b.fade),
      };
    if (b.kind === 'sweep') {
      const bend = Math.max(
        0.001,
        Math.min(b.curve * b.height, b.height, b.distance + b.size * 0.9),
      );
      return {
        c,
        r,
        floor: y,
        turn: b.turn,
        size: b.size,
        fade: 0,
        back: (bend - b.distance) / b.size,
      };
    }
    return { c, r, floor: y, turn: 0, size: 8, fade: 0.6 };
  }
  // How far the fog reaches, in radii: to the backdrop's floor's edge.
  const fogReach = () =>
    Math.max(7, look.backdrop.kind === 'none' ? 0 : look.backdrop.size);
  function floorLook() {
    if (reflects()) {
      mirror ||= createReflection(renderer, scene, camera, { small });
      mirror.setSize(w * pr, h * pr);
      mirror.set(look.reflection, mirrorShape());
    } else if (mirror) mirror.mesh.visible = false;
    if (fogShows(look.fog)) mist ||= createFog(scene);
    else if (mist) mist.layer.visible = false;
    // In their order, once there's a layer between the floor and the rest:
    // the fog behind all, the floor, the reflection on it, then what's over it.
    const layered = reflects() || fogShows(look.fog);
    floor.renderOrder = stageMesh.renderOrder = layered ? -2 : 0;
    if (mist) mist.layer.renderOrder = -3;
    if (mirror) mirror.mesh.renderOrder = -1;
  }

  /* The style's materials, made from the model's own (`made`: its own →
     { mat, program }), swapped in by restyle() for a picture. */
  const made = new Map();
  let ramp = null;
  function styledOf(src, kind) {
    let got = made.get(src);
    if (!got || got.kind !== kind) {
      got?.mat.dispose();
      let mat;
      if (kind === 'toon') {
        ramp ||= toonRamp();
        mat = new MeshToonMaterial({ gradientMap: ramp });
      } else {
        mat = new MeshStandardMaterial();
        mat.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace(
            '#include <lights_physical_pars_fragment>',
            PAINTED_LIGHT,
          );
        };
        mat.customProgramCacheKey = () => 'fil-painted';
      }
      mat.name = src.name;
      got = { kind, mat, program: '' };
      made.set(src, got);
    }
    // As the model's own is now (a colour or texture just changed).
    const { mat } = got;
    for (const k of CARRY) if (k in src && k in mat) mat[k] = src[k];
    mat.color.copy(src.color);
    if (src.emissive) mat.emissive.copy(src.emissive);
    if (src.normalScale) mat.normalScale.copy(src.normalScale);
    if (kind === 'painted') {
      for (const k of PBR) mat[k] = src[k] ?? null;
      // Softer specular: rougher, less metal, less of the sky in it.
      mat.roughness = Math.max(src.roughness ?? 1, 0.72);
      mat.metalness = (src.metalness ?? 0) * 0.35;
      mat.envMapIntensity = (src.envMapIntensity ?? 1) * 0.7;
    }
    const program = programOf(src);
    if (program !== got.program) {
      got.program = program;
      mat.needsUpdate = true;
    }
    return mat;
  }
  /** The style's materials on the model's meshes (not helpers), for
      `undo()` to put the model's own back. */
  function restyle() {
    const kind = SHADED[look.shade];
    if (!kind || !root) return null;
    const was = [];
    const walk = (o) => {
      if (o.userData?.helper || !o.visible) return;
      if (o.isMesh && o.material) {
        const m = o.material;
        const next = Array.isArray(m)
          ? m.map((x) => (restyles(x) ? styledOf(x, kind) : x))
          : restyles(m)
            ? styledOf(m, kind)
            : m;
        if (next !== m) {
          was.push([o, m]);
          o.material = next;
        }
      }
      for (const c of o.children) walk(c);
    };
    walk(root);
    return () => {
      for (const [o, m] of was) o.material = m;
    };
  }
  function dropMade() {
    for (const { mat } of made.values()) mat.dispose();
    made.clear();
  }
  // Photoreal's shadows are soft (variance maps, blurred by the light's
  // softness); the rest, as they were.
  let shadowKind = PCFSoftShadowMap;
  function shadowType() {
    const next = look.shade === 'photo' ? VSMShadowMap : PCFSoftShadowMap;
    if (next === shadowKind) return;
    shadowKind = next;
    renderer.shadowMap.type = next;
    // Every material's shader reads the shadow its own way: made again.
    scene.traverse((o) => {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        m.needsUpdate = true;
    });
    for (const { mat } of made.values()) mat.needsUpdate = true;
  }
  // A camera's own depth of field (looked through, rendered from): blur and
  // focus, sharp at what it looks at (`lensAt`), over the look's own.
  let lens = null;
  const lensAim = new Vector3();
  let lightsKey = '';
  const lights = new Map();
  // The model's middle, radius and floor, which lights and effects are
  // placed and sized by.
  const fit = { c: new Vector3(), r: 1, floor: 0 };
  let root = null;
  let bgKey = '';
  let bgTexture = null;
  // A shader background, made the first time one's picked.
  let shaderBg = null;
  let w = 1,
    h = 1,
    pr = 1,
    // How large effects' pixels are drawn (outline, pixelate, halftone,
    // dither, ASCII, scanlines): the pixel ratio, or more for a render
    // larger than the view, so it looks as the view does.
    fxs = 1;

  /* Lights. */
  function buildLights() {
    for (const o of lights.values()) {
      rig.remove(o);
      if (o.target) rig.remove(o.target);
      o.dispose?.();
    }
    lights.clear();
    for (const l of look.lights) {
      const o =
        l.kind === 'fill'
          ? new HemisphereLight()
          : l.kind === 'spot'
            ? new SpotLight()
            : l.kind === 'point'
              ? new PointLight()
              : new DirectionalLight();
      o.name = l.name;
      if (o.target) rig.add(o.target);
      if (l.kind !== 'fill' && l.shadow) {
        o.castShadow = true;
        o.shadow.mapSize.set(
          l.kind === 'point' ? 1024 : 2048,
          l.kind === 'point' ? 1024 : 2048,
        );
      }
      rig.add(o);
      lights.set(l.id, o);
    }
  }
  function placeLights() {
    const { c, r } = fit;
    for (const l of look.lights) {
      const o = lights.get(l.id);
      if (!o) continue;
      o.visible = l.on;
      o.color.set(l.color);
      if (l.kind === 'fill') {
        o.groundColor.set(l.ground);
        o.intensity = l.strength;
        continue;
      }
      const dir = dirOf(l.around, l.height);
      const far = l.kind === 'sun' ? r * 4 : r * l.distance;
      o.position.copy(c).addScaledVector(dir, far);
      if (o.target) o.target.position.copy(c);
      // As bright where it lands as a sun of that strength, at any size.
      o.intensity = l.kind === 'sun' ? l.strength : l.strength * far * far;
      if (l.kind === 'spot') {
        o.angle = l.angle * RAD;
        o.penumbra = l.softness;
      }
      if (o.castShadow) {
        const s = o.shadow;
        s.bias = -0.0003;
        s.normalBias = r * 0.012;
        s.radius = shadowKind === VSMShadowMap ? 2 + l.softness * 14 : 1;
        s.blurSamples = 16;
        if (l.kind === 'sun') {
          const k = r * 1.3;
          Object.assign(s.camera, {
            left: -k,
            right: k,
            top: k,
            bottom: -k,
            near: r * 0.5,
            far: r * 8,
          });
        } else Object.assign(s.camera, { near: r * 0.05, far: far + r * 4 });
        s.camera.updateProjectionMatrix();
        s.needsUpdate = true;
      }
    }
  }
  /** Meshes cast and catch shadows when a light makes them. */
  function shadows() {
    const on = look.lights.some((l) => l.on && l.shadow && l.kind !== 'fill');
    root?.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = on;
        o.receiveShadow = on;
      }
    });
    floor.visible = on && look.floor.shadow && look.backdrop.kind === 'none';
    stageMesh.receiveShadow = on;
  }
  /** The backdrop as the look has it, at the model's place and size. */
  function backdrop() {
    const b = look.backdrop;
    stage.visible = b.kind !== 'none';
    if (!stage.visible) return;
    const key =
      b.kind === 'sweep'
        ? `sweep:${b.size}:${b.distance}:${b.height}:${b.curve}`
        : `ground:${b.size}`;
    if (key !== stageKey) {
      stageKey = key;
      stageMesh.geometry.dispose();
      stageMesh.geometry =
        b.kind === 'sweep' ? sweepGeometry(b) : groundGeometry(b.size);
    }
    const kind = GROUNDS[b.material];
    stageMat.color.set(b.color);
    stageMat.roughness = kind.rough;
    let map = null;
    if (kind.pattern) {
      if (!patterns.has(kind.pattern))
        patterns.set(kind.pattern, patternTexture(kind.pattern));
      map = patterns.get(kind.pattern);
      map.repeat.set(1 / b.tile, 1 / b.tile);
    }
    // A ground's edge melts into what's behind (a sweep has its own wall).
    const fade = b.kind === 'ground' ? b.fade : 0;
    if (fade !== fadeKey) {
      fadeKey = fade;
      fadeMap?.dispose();
      fadeMap = fade > 0 ? fadeTexture(fade) : null;
    }
    if (stageMat.map !== map || stageMat.alphaMap !== fadeMap) {
      stageMat.map = map;
      stageMat.alphaMap = fadeMap;
      stageMat.transparent = !!fadeMap;
      stageMat.needsUpdate = true;
    }
    // CircleGeometry's own UVs for the fade: the disc's 0 to 1.
    if (fadeMap) {
      fadeMap.repeat.set(1 / (2 * b.size), 1 / (2 * b.size));
      fadeMap.offset.set(0.5, 0.5);
    }
    placeStage();
  }
  function placeStage() {
    const { c, r } = fit;
    stage.position.set(c.x, fit.floor, c.z);
    stage.rotation.set(0, (look.backdrop.turn * Math.PI) / 180, 0);
    stage.scale.setScalar(r);
  }

  /* Effects. */
  let composer = null;
  let chain = '';
  const passes = {};
  let ascii = null;
  const on = () =>
    EFFECT_ORDER.filter((t) => look.effects[t]?.on || (t === 'dof' && lens));
  // Depth of field: the camera's, else the look's.
  const dofOf = () =>
    lens ? { blur: lens.blur, focus: lens.focus } : look.effects.dof;
  const focusAt = (e) =>
    (lens
      ? camera.position.distanceTo(lensAim)
      : camera.position.distanceTo(fit.c)) +
    (e?.focus || 0) * fit.r;
  function makePass(type) {
    switch (type) {
      case 'ao': {
        const pass = bareRender(
          new GTAOPass(scene, camera, Math.max(1, w * pr), Math.max(1, h * pr)),
          scene,
          notSurfaces,
        );
        return pass;
      }
      case 'outline':
        return new InkPass(scene, camera, () => [
          floor,
          stage,
          ...notSurfaces(),
        ]);
      case 'dof': {
        // (The reflection's plane stays: what's in it is as far as the floor.)
        const pass = bareRender(
          new BokehPass(scene, camera, {
            focus: 1,
            aperture: 0.002,
            maxblur: 0.01,
          }),
          scene,
          () => [mist?.layer].filter(Boolean),
        );
        // Its own alpha, blurred, so a clear background stays clear.
        pass.materialBokeh.fragmentShader =
          pass.materialBokeh.fragmentShader.replace(
            'gl_FragColor.a = 1.0;',
            '',
          );
        pass.materialBokeh.needsUpdate = true;
        return pass;
      }
      case 'bloom': {
        const pass = new UnrealBloomPass(
          new Vector2(w * pr, h * pr),
          0.8,
          0.4,
          0.8,
        );
        // Light added, the picture's alpha kept (glow shows over a clear
        // background as light).
        Object.assign(pass.blendMaterial, {
          blending: CustomBlending,
          blendEquation: AddEquation,
          blendSrc: OneFactor,
          blendDst: OneFactor,
          blendSrcAlpha: ZeroFactor,
          blendDstAlpha: OneFactor,
        });
        return pass;
      }
      case 'trail':
        return new AfterimagePass(0.9);
      case 'paint':
        return new ShaderPass(PaintShader);
      case 'grade':
        return new ShaderPass(GradeShader);
      case 'aberration':
        return new ShaderPass(AberrationShader);
      case 'glitch':
        return new ShaderPass(GlitchShader);
      case 'pixelate':
        return new ShaderPass(PixelateShader);
      case 'halftone':
        return new ShaderPass(HalftoneShader);
      case 'dither':
        return new ShaderPass(DitherShader);
      case 'ascii': {
        const pass = new ShaderPass(AsciiShader);
        ascii ||= glyphAtlas();
        pass.uniforms.tFont.value = ascii;
        return pass;
      }
      case 'scanlines':
        return new ShaderPass(ScanlinesShader);
      case 'grain':
        return new ShaderPass(GrainShader);
      case 'vignette':
        return new ShaderPass(VignetteShader);
    }
    return null;
  }
  function buildComposer(types) {
    dropComposer();
    if (!types.length) return;
    const target = new WebGLRenderTarget(
      Math.max(1, w * pr),
      Math.max(1, h * pr),
      { type: HalfFloatType, samples: 4 },
    );
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    let output = false;
    for (const t of types) {
      if (!EFFECTS[t].lens && !output) {
        composer.addPass(new OutputPass());
        output = true;
      }
      const pass = makePass(t);
      if (!pass) continue;
      passes[t] = pass;
      composer.addPass(pass);
    }
    if (!output) composer.addPass(new OutputPass());
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
  }
  function dropComposer() {
    if (!composer) return;
    for (const p of composer.passes) p.dispose?.();
    composer.dispose();
    composer = null;
    for (const k of Object.keys(passes)) delete passes[k];
  }
  /** Each effect's settings into its pass. */
  function tune() {
    const { c, r } = fit;
    const res = new Vector2(Math.max(1, w * pr), Math.max(1, h * pr));
    for (const [t, pass] of Object.entries(passes)) {
      const e = t === 'dof' ? dofOf() : look.effects[t];
      if (!e) continue;
      const u = pass.uniforms || pass.material?.uniforms;
      u?.resolution?.value.copy(res);
      switch (t) {
        case 'ao':
          pass.blendIntensity = e.strength;
          pass.updateGtaoMaterial({
            radius: r * e.radius,
            thickness: r * 0.25,
            distanceExponent: 1,
            scale: 1,
          });
          break;
        case 'outline': {
          const m = pass.material.uniforms;
          m.thickness.value = e.thickness * fxs;
          m.strength.value = e.strength;
          m.ink.value.copy(linear(e.ink));
          break;
        }
        case 'dof': {
          const b = pass.uniforms;
          b.focus.value = focusAt(e);
          b.aperture.value = (e.blur * 0.012) / Math.max(r, 1e-4);
          b.maxblur.value = 0.002 + e.blur * 0.014;
          break;
        }
        case 'bloom':
          pass.strength = e.strength;
          pass.radius = e.radius;
          pass.threshold = e.threshold;
          break;
        case 'trail':
          pass.uniforms.damp.value = 0.8 + e.length * 0.17;
          break;
        case 'paint':
          u.size.value = e.size * fxs;
          break;
        case 'grade':
          for (const k of ['contrast', 'saturation', 'warmth', 'brightness'])
            u[k].value = e[k];
          break;
        case 'aberration':
          u.amount.value = e.amount;
          break;
        case 'glitch':
          u.amount.value = e.amount;
          u.speed.value = e.speed;
          break;
        case 'pixelate':
          u.size.value = e.size * fxs;
          break;
        case 'halftone':
          u.size.value = e.size * fxs;
          u.angle.value = e.angle * RAD;
          u.mono.value = e.style === 'mono' ? 1 : 0;
          u.ink.value.copy(srgb(e.ink));
          break;
        case 'dither': {
          const pal = paletteOf(e.palette, e.dark, e.light);
          u.scale.value = e.scale * fxs;
          u.mode.value =
            e.palette === 'mono' || e.palette === 'duo'
              ? 0
              : e.palette === 'gameboy'
                ? 1
                : 2;
          u.count.value = pal.count;
          u.spread.value = e.palette === 'pico' ? 0.12 : 0.45;
          u.pal.value = pal.colors;
          break;
        }
        case 'ascii':
          u.size.value = e.size * fxs;
          u.mono.value = e.tint === 'mono' ? 1 : 0;
          u.ink.value.copy(srgb(e.ink));
          break;
        case 'scanlines':
          u.amount.value = e.amount;
          u.size.value = e.size * fxs;
          break;
        case 'grain':
          u.amount.value = e.amount;
          break;
        case 'vignette':
          u.amount.value = e.amount;
          u.softness.value = e.softness;
          break;
      }
    }
  }

  /* Sky, background, exposure. */
  function surroundings() {
    const env = skyOf(look.sky);
    scene.environment = env;
    // Preetham's sky is brighter than the made-up ones: as bright as them.
    scene.environmentIntensity =
      look.skyStrength * (look.sky === 'day' ? 0.45 : 1);
    scene.environmentRotation.set(0, look.skyRotation * RAD, 0);
    const b = look.background;
    const key = `${b.kind}:${b.color}:${b.color2}`;
    if (key !== bgKey) {
      bgKey = key;
      bgTexture?.dispose();
      bgTexture =
        b.kind === 'gradient' ? gradientTexture(b.color, b.color2) : null;
    }
    if (b.kind === 'shader') {
      shaderBg ||= createShaderBackground();
      shaderBg.set(b.shader);
      sizeShader();
    }
    scene.background =
      b.kind === 'color'
        ? new Color(b.color)
        : b.kind === 'gradient'
          ? bgTexture
          : b.kind === 'sky'
            ? env || new Color(b.color)
            : b.kind === 'shader'
              ? shaderBg.texture
              : null;
    scene.backgroundBlurriness = b.kind === 'sky' ? b.blur : 0;
    scene.backgroundIntensity =
      b.kind === 'sky'
        ? Math.max(0.05, look.skyStrength) * (look.sky === 'day' ? 0.6 : 1)
        : 1;
    scene.backgroundRotation.set(0, look.skyRotation * RAD, 0);
    renderer.toneMapping = TONE[look.tone];
    renderer.toneMappingExposure = look.exposure;
    floor.material.opacity = look.floor.opacity;
  }

  // At the view's pixels, up to one and a half a point (it's soft; one on a phone).
  const sizeShader = () =>
    shaderBg?.setSize(
      w * Math.min(pr, shaderRatio()),
      h * Math.min(pr, shaderRatio()),
    );

  const overrides = {};
  const overrideOf = (mode) => {
    if (overrides[mode]) return overrides[mode];
    const clay = () =>
      matcap(
        [
          [0, '#f4f4f6'],
          [0.55, '#b4b5bb'],
          [1, '#3e3f46'],
        ],
        true,
      );
    overrides[mode] =
      mode === 'solid'
        ? new MeshMatcapMaterial({ matcap: clay() })
        : mode === 'matcap'
          ? new MeshMatcapMaterial({
              matcap: matcap(
                [
                  [0, '#ffd9c2'],
                  [0.5, '#d4704f'],
                  [1, '#3a120c'],
                ],
                true,
              ),
            })
          : mode === 'wire'
            ? new MeshBasicMaterial({ color: 0xc6cad6, wireframe: true })
            : mode === 'normals'
              ? new MeshNormalMaterial()
              : new MeshMatcapMaterial({
                  matcap: clay(),
                  transparent: true,
                  opacity: 0.28,
                  depthWrite: false,
                  side: DoubleSide,
                });
    return overrides[mode];
  };
  const depthOnly = new MeshBasicMaterial({ colorWrite: false });

  const api = {
    floor,
    stage,
    // The lights, as one group (Play moves it with the character).
    rig,
    get look() {
      return look;
    },
    /** A reflection reaching `reach` (Play's floor, past the look's own). */
    reflectTo(reach) {
      mirrorTo = reach;
      floorLook();
    },
    /** Whether a floor reflection is being drawn. */
    get reflecting() {
      return reflects();
    },
    /** No more floor reflection from here on (a phone that can't keep up). */
    dropReflection() {
      noMirror = true;
      mirror?.dispose();
      mirror = null;
      floorLook();
    },
    /** Shows look `next` (look.js's shape; normalized here). */
    set(next) {
      look = normalLook(next);
      shadowType();
      const key = look.lights
        .map((l) => `${l.id}:${l.kind}:${l.shadow}`)
        .join(',');
      if (key !== lightsKey) {
        lightsKey = key;
        buildLights();
      }
      placeLights();
      shadows();
      surroundings();
      backdrop();
      floorLook();
      const types = on();
      if (types.join(',') !== chain) {
        chain = types.join(',');
        buildComposer(types);
      }
      tune();
    },
    /** The model (`root`) the look is placed around, measured by `box`. */
    fit(next, box) {
      if (next !== root) dropMade();
      root = next;
      if (box && !box.isEmpty()) {
        box.getCenter(fit.c);
        fit.r = Math.max(box.getSize(new Vector3()).length() / 2, 0.01);
        fit.floor = box.min.y;
      }
      floor.position.set(fit.c.x, fit.floor - fit.r * 0.002, fit.c.z);
      floor.scale.setScalar(fit.r * 8);
      placeStage();
      placeLights();
      shadows();
      floorLook();
      tune();
    },
    /** A camera's depth of field ({ blur, focus }, normalDof's) over the
        look's, or null for the look's own. */
    setLens(next) {
      lens =
        next && next.blur > 0
          ? { blur: next.blur, focus: next.focus || 0 }
          : null;
      const types = on();
      if (types.join(',') !== chain) {
        chain = types.join(',');
        buildComposer(types);
      }
      tune();
    },
    /** Where the camera looks, which its depth of field is sharp at. */
    lensAt(target) {
      lensAim.copy(target);
    },
    setSize(width, height, ratio, scale = ratio) {
      w = width;
      h = height;
      pr = ratio;
      fxs = scale;
      sizeShader();
      if (mirror) mirror.setSize(w * pr, h * pr);
      if (composer) {
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
      }
      tune();
    },
    /** Whether the look draws through effects (the canvas then has no
        depth left for overlays). */
    get effects() {
      return !!composer;
    },
    /** Once the sky shown is in (a photographed one's file loaded, or
        given up on). */
    ready() {
      return look.sky === 'photo' && photo.wait
        ? photo.wait.then(() => api.ready())
        : Promise.resolve();
    },
    /** Whether a photographed sky is still on its way. */
    get loading() {
      return look.sky === 'photo' && !!photo.wait;
    },
    /** The photographed sky's sun as the scene has it, turned with the
        sky: { around, height, color } (a light's), or null when it has
        none (or another sky shows). */
    sun() {
      if (
        look.sky !== 'photo' ||
        photo.failed ||
        !photo.sun ||
        photo.file !== photoFile(look.photo, phone)
      )
        return null;
      const [x, y, z] = photo.sun.dir;
      const t = look.skyRotation * RAD;
      const wx = x * Math.cos(t) + z * Math.sin(t);
      const wz = -x * Math.sin(t) + z * Math.cos(t);
      const r1 = (v) => Math.round(v * 10) / 10;
      return {
        around: r1(Math.atan2(wx, wz) / RAD),
        height: r1(Math.asin(Math.max(-1, Math.min(1, y))) / RAD),
        color: photo.sun.color,
      };
    },
    /** Draws the scene's layer 0 to the canvas in `mode` (VIEW_MODES),
        leaving out meshes `hide` (Isolate); `trail` false skips Motion
        trail (a picture taken); `at`: a render's time in seconds, which a
        shader background and the parts' shaders are drawn at (else they
        move as time goes by). Then the overlays (layer OVERLAY) on top, unless `overlays` is
        false. */
    draw({
      mode = 'rendered',
      hide = null,
      overlays = true,
      trail = true,
      at = null,
    } = {}) {
      // The shader behind it, drawn first (unless a picture put another background in its place).
      if (
        mode === 'rendered' &&
        shaderBg &&
        scene.background === shaderBg.texture
      )
        shaderBg.draw(renderer, at);
      // The parts' own shaders, on and moved on.
      partShadersFrame(root, at, { resolve, renderer });
      const off = [];
      if (hide)
        for (const o of hide) if (o.visible) (off.push(o), (o.visible = false));
      camera.layers.set(0);
      const fx = mode === 'rendered' && composer;
      const unstyle = mode === 'rendered' ? restyle() : null;
      // The fog and the reflection are the picture's: another view mode has neither.
      const fogged = mode === 'rendered' && fogShows(look.fog);
      if (mist)
        mist.frame(
          fogged,
          look.fog,
          fit,
          fogReach(),
          rig.position,
          at ?? performance.now() / 1000,
        );
      let mirrored = false;
      const shadowsOn = renderer.shadowMap.autoUpdate;
      try {
        if (mirror) mirror.mesh.visible = false;
        if (mode === 'rendered' && reflects()) {
          // (The shadows are worked out here: once a frame is enough.)
          mirrored = mirror.draw([floor, stage, ...(mist ? [mist.layer] : [])]);
          if (mirrored) renderer.shadowMap.autoUpdate = false;
        }
        if (mode !== 'rendered') {
          const bg = scene.background;
          const tone = renderer.toneMapping;
          const exposure = renderer.toneMappingExposure;
          const fl = floor.visible;
          const st = stage.visible;
          scene.background = null;
          floor.visible = false;
          stage.visible = false;
          renderer.toneMapping = NeutralToneMapping;
          renderer.toneMappingExposure = 1;
          scene.overrideMaterial = overrideOf(mode);
          renderer.render(scene, camera);
          scene.overrideMaterial = null;
          scene.background = bg;
          floor.visible = fl;
          stage.visible = st;
          renderer.toneMapping = tone;
          renderer.toneMappingExposure = exposure;
        } else if (fx) {
          const t = performance.now() / 1000;
          if (passes.glitch) passes.glitch.uniforms.time.value = t;
          if (passes.grain) passes.grain.uniforms.time.value = t;
          if (passes.dof) passes.dof.uniforms.focus.value = focusAt(dofOf());
          if (passes.trail) passes.trail.enabled = trail;
          composer.render();
          if (passes.trail) passes.trail.enabled = true;
        } else renderer.render(scene, camera);
        if (!overlays) return;
        const auto = renderer.autoClear;
        const bg = scene.background;
        renderer.autoClear = false;
        scene.background = null;
        // (No fog on the helpers, nor anything but surfaces in their depth.)
        mist?.done();
        if (mist) mist.layer.visible = false;
        if (mirror) mirror.mesh.visible = false;
        if (fx) {
          // The model's depth again, so the grid hides behind it.
          renderer.clearDepth();
          const fl = floor.visible;
          const st = stage.visible;
          floor.visible = false;
          stage.visible = false;
          scene.overrideMaterial = depthOnly;
          renderer.render(scene, camera);
          scene.overrideMaterial = null;
          floor.visible = fl;
          stage.visible = st;
        }
        camera.layers.set(OVERLAY);
        renderer.render(scene, camera);
        scene.background = bg;
        renderer.autoClear = auto;
      } finally {
        unstyle?.();
        camera.layers.set(0);
        for (const o of off) o.visible = true;
        renderer.shadowMap.autoUpdate = shadowsOn;
        mist?.done();
        if (mirror) mirror.mesh.visible = mirrored;
      }
    },
    dispose() {
      gone = true;
      mirror?.dispose();
      mist?.dispose();
      dropComposer();
      dropMade();
      ramp?.dispose();
      for (const t of skies.values()) t.dispose();
      photo.env?.dispose();
      pmrem.dispose();
      bgTexture?.dispose();
      shaderBg?.dispose();
      ascii?.dispose();
      for (const m of Object.values(overrides)) {
        m.matcap?.dispose();
        m.dispose();
      }
      depthOnly.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      stageMesh.geometry.dispose();
      stageMat.dispose();
      for (const t of patterns.values()) t.dispose();
      fadeMap?.dispose();
      scene.remove(rig, floor, stage);
    },
  };
  return api;
}
