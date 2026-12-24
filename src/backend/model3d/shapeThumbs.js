/* Pictures of the shapes for Add › Shapes, drawn once in the browser from
   the same geometry Add makes (so a rounded box looks as it will), light
   grey under a soft studio light on a see-through background. */
import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { shapeDefaults, SHAPE_KINDS } from './shapeKinds.js';
import { shapeGeometry } from './shapes.js';

// How each looks best in a tile: a rounded box, a dome, a hexagon...
const SHOWN = {
  box: { round: 0.35 },
  cylinder: { round: 0.25 },
  polygon: { round: 0.2 },
  star: { round: 0.4, height: 0.3 },
  plane: { round: 0.6 },
  tube: { round: 0.4 },
};
const SIZE = 144;

let made = null;
/** { kind: data URL } for every shape but words and drawings (they show
    their icons). */
export function shapeThumbs() {
  if (made) return made;
  made = {};
  let r = null;
  try {
    r = new WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    r.setPixelRatio(1);
    r.setSize(SIZE, SIZE, false);
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = NeutralToneMapping;
    r.setClearColor(0x000000, 0);
    const scene = new Scene();
    scene.add(new HemisphereLight(0xffffff, 0x4a4d57, 1.6));
    const key = new DirectionalLight(0xffffff, 2.4);
    key.position.set(-2, 4, 3);
    scene.add(key);
    const rim = new DirectionalLight(0xffffff, 1.2);
    rim.position.set(3, 2, -3);
    scene.add(rim);
    const cam = new PerspectiveCamera(28, 1, 0.01, 100);
    const mat = new MeshStandardMaterial({
      color: '#d4d6de',
      roughness: 0.42,
      metalness: 0,
    });
    for (const kind of Object.keys(SHAPE_KINDS)) {
      if (kind === 'text' || kind === 'svg') continue;
      const g = shapeGeometry(kind, {
        ...shapeDefaults(kind, 1),
        ...SHOWN[kind],
      });
      const mesh = new Mesh(g, mat);
      scene.add(mesh);
      g.computeBoundingSphere();
      const rad = g.boundingSphere.radius;
      const dir = new Vector3(
        1.1,
        kind === 'plane' ? 1.4 : 0.75,
        1.5,
      ).normalize();
      cam.position.copy(
        dir.multiplyScalar((rad / Math.sin((cam.fov * Math.PI) / 360)) * 1.08),
      );
      cam.lookAt(0, 0, 0);
      r.render(scene, cam);
      made[kind] = r.domElement.toDataURL('image/png');
      scene.remove(mesh);
      g.dispose();
    }
    mat.dispose();
  } catch {
    // Without WebGL, the tiles show icons.
  } finally {
    r?.dispose();
    r?.forceContextLoss();
  }
  return made;
}
