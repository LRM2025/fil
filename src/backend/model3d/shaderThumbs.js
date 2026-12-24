/* Pictures of the shaders for Scene › Background, Part › Shader and Add ›
   Shaders, drawn once in the browser by the same shaders the scene draws
   (shaderLib.js), each in its own colours a few seconds in: a background
   filling its tile, a part's on a ball in a studio's light (a floor's,
   a beam's and fog's on their own shapes), Add's on the shape it's made
   with. */
import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BG_SHADER_ORDER,
  normalBgShader,
  PART_SHADER_ORDER,
  SHADER_OBJECT_ORDER,
  SHADER_OBJECTS,
} from './shaderKinds.js';
import { LAYER_PRESET_ORDER, presetStack } from './layerKinds.js';
import {
  bgShaderMaterial,
  partShadersFrame,
  tuneBgShader,
} from './shaderLib.js';
import { shapeDefaults } from './shapeKinds.js';
import { shapeGeometry } from './shapes.js';

const W = 128;
const H = 96;
// Fine ones larger in a tile, so they read at its size.
const SHOWN = { dots: { scale: 2.4 }, cells: { scale: 1.4 } };

let made = null;
/** { type: data URL } for every background shader (none without WebGL:
    the tiles show their colours). */
export function bgShaderThumbs() {
  if (made) return made;
  made = {};
  let r = null;
  try {
    r = new WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(W, H, false);
    r.outputColorSpace = SRGBColorSpace;
    const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new Mesh(new PlaneGeometry(2, 2));
    for (const type of BG_SHADER_ORDER) {
      const m = bgShaderMaterial(type);
      tuneBgShader(m, normalBgShader({ type, ...SHOWN[type] }), 6, W, H);
      quad.material = m;
      r.render(quad, cam);
      made[type] = r.domElement.toDataURL('image/jpeg', 0.9);
      m.dispose();
    }
    quad.geometry.dispose();
  } catch {
    // Without WebGL, the tiles show their colours.
  } finally {
    r?.dispose();
    r?.forceContextLoss();
  }
  return made;
}

// Each as it reads best in a tile: a ball's colour, its own settings, when.
const SHOWN_PART = {
  toon: { ball: 0xe8794a },
  marble: { veins: 0.8 },
  dissolve: { at: 1.6 },
  xray: { edge: 0.85 },
  portal: { tilt: 70 },
};

let parts = null;
/** { type: data URL } for every part shader, each on a ball, and the
    plain ball (none; nothing without WebGL: the tiles show their
    colours). */
export function partShaderThumbs() {
  if (parts) return parts;
  parts = {};
  let r = null;
  let env = null;
  const ball = new Mesh(
    new SphereGeometry(1, 96, 64),
    new MeshStandardMaterial({ color: 0xc9cacf, roughness: 0.45 }),
  );
  try {
    r = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(W, H, false);
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    const scene = new Scene();
    scene.background = new Color(0x16171b);
    const pmrem = new PMREMGenerator(r);
    env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environment = env;
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(-2, 3, 4);
    scene.add(key);
    const cam = new PerspectiveCamera(30, W / H, 0.1, 20);
    cam.position.set(0, 0, 5.2);
    const root = new Group();
    ball.userData.fid = 'ball';
    root.add(ball);
    scene.add(root);
    for (const type of ['none', ...PART_SHADER_ORDER]) {
      // (A shader around the part's up, the ball tipped toward the eye.)
      const {
        ball: tint = 0xc9cacf,
        at = 2.5,
        tilt = 0,
        ...own
      } = SHOWN_PART[type] || {};
      ball.material.color.set(tint);
      ball.rotation.x = MathUtils.degToRad(tilt);
      root.userData.fil = {
        shaders: type === 'none' ? {} : { ball: { type, ...own } },
      };
      partShadersFrame(root, at);
      r.render(scene, cam);
      parts[type] = r.domElement.toDataURL('image/jpeg', 0.9);
    }
  } catch {
    // Without WebGL, the tiles show their colours.
  } finally {
    ball.geometry.dispose();
    ball.material.dispose();
    env?.dispose();
    r?.dispose();
    r?.forceContextLoss();
  }
  // A floor's, a beam's and fog's read on their own shapes, not a ball.
  const own = shaderObjectThumbs();
  for (const [k, o] of Object.entries(SHADER_OBJECTS))
    if (o.at && own[k]) parts[o.shader.type] = own[k];
  return parts;
}

let stacked = null;
/** { preset: data URL } for every starting point of material layers, each on
    a ball by the real shader, and the plain ball (none; nothing without
    WebGL: the tiles show a dark square). */
export function layerPresetThumbs() {
  if (stacked) return stacked;
  stacked = {};
  let r = null;
  let env = null;
  const ball = new Mesh(
    new SphereGeometry(1, 96, 64),
    new MeshStandardMaterial({ color: 0xc9cacf, roughness: 0.45 }),
  );
  try {
    r = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(W, H, false);
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = NeutralToneMapping;
    const scene = new Scene();
    scene.background = new Color(0x16171b);
    const pmrem = new PMREMGenerator(r);
    env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environment = env;
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(-2, 3, 4);
    scene.add(key);
    const cam = new PerspectiveCamera(30, W / H, 0.1, 20);
    cam.position.set(0, 0, 5.2);
    const root = new Group();
    ball.userData.fid = 'ball';
    root.add(ball);
    scene.add(root);
    for (const k of ['none', ...LAYER_PRESET_ORDER]) {
      root.userData.fil = {
        matLayers: k === 'none' ? {} : { ball: presetStack(k) },
      };
      partShadersFrame(root, 2);
      r.render(scene, cam);
      stacked[k] = r.domElement.toDataURL('image/jpeg', 0.9);
    }
  } catch {
    // Without WebGL, the tiles show a dark square.
  } finally {
    ball.geometry.dispose();
    ball.material.dispose();
    env?.dispose();
    r?.dispose();
    r?.forceContextLoss();
  }
  return stacked;
}

// How each is seen in its tile: from how high, how near, when.
const SHOWN_OBJECT = {
  floor: { up: 0.8, near: 0.55 },
  fog: { up: 0.75, near: 0.8 },
  beam: { up: 0.1, near: 0.62, at: [0, 0.25, 0] },
  portal: { up: 0.2 },
  panel: { up: 0.25 },
};
const TILE = 144;

let objects = null;
/** { object: data URL } for every Add › Shaders object, its shape wearing
    its shader on a dark ground (nothing without WebGL: the tiles show an
    icon). */
export function shaderObjectThumbs() {
  if (objects) return objects;
  objects = {};
  let r = null;
  let env = null;
  try {
    r = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(TILE, TILE, false);
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    const scene = new Scene();
    scene.background = new Color(0x111217);
    const pmrem = new PMREMGenerator(r);
    env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environment = env;
    const key = new DirectionalLight(0xffffff, 1.4);
    key.position.set(-2, 3, 4);
    scene.add(key);
    const cam = new PerspectiveCamera(30, 1, 0.01, 100);
    const root = new Group();
    scene.add(root);
    for (const k of SHADER_OBJECT_ORDER) {
      const o = SHADER_OBJECTS[k];
      const mesh = new Mesh(
        shapeGeometry(o.shape, { ...shapeDefaults(o.shape, 1), ...o.params }),
        new MeshStandardMaterial({ color: 0x2a2b31, roughness: 0.6 }),
      );
      if (o.r) mesh.rotation.set(...o.r.map(MathUtils.degToRad));
      if (o.s) mesh.scale.set(...o.s);
      mesh.userData.fid = 'it';
      root.add(mesh);
      root.userData.fil = { shaders: { it: o.shader } };
      root.updateMatrixWorld(true);
      mesh.geometry.computeBoundingSphere();
      const rad =
        mesh.geometry.boundingSphere.radius * Math.max(...mesh.scale.toArray());
      const { up = 0.45, near = 1, at = [0, 0, 0] } = SHOWN_OBJECT[k] || {};
      const dir = new Vector3(0.9, up, 1.6).normalize();
      cam.position
        .copy(
          dir.multiplyScalar(
            (rad / Math.sin((cam.fov * Math.PI) / 360)) * 1.04 * near,
          ),
        )
        .add(new Vector3(...at));
      cam.lookAt(...at);
      partShadersFrame(root, 2.5);
      r.render(scene, cam);
      objects[k] = r.domElement.toDataURL('image/jpeg', 0.9);
      root.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  } catch {
    // Without WebGL, the tiles show an icon.
  } finally {
    env?.dispose();
    r?.dispose();
    r?.forceContextLoss();
  }
  return objects;
}
