/* Combining parts into one (three-bvh-csg): joined, the later ones cut out
   of the first, or only where they overlap. Each part's faces keep their
   own material, so a box with a sphere cut out shows the sphere's colour
   inside the cut. The library loads the first time it's needed
   (csgReady), since applyOp is sync. */
import { BufferAttribute, BufferGeometry, Mesh, Matrix4, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let lib = null;
/** Loads the combining library once. */
export async function csgReady() {
  lib ||= await import('three-bvh-csg');
  return lib;
}

export { COMBINE_MODES } from './shapeKinds.js';

const fail = (message) => Object.assign(new Error(message), { op: true });

/** What `o` draws, as one geometry in world space (a group per mesh) and
    its materials, for a brush. */
function brushParts(o) {
  o.updateWorldMatrix(true, true);
  const geos = [];
  const mats = [];
  o.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    if (m.isSkinnedMesh)
      throw fail(
        `${m.name || 'That part'} bends with a skeleton, so it can’t be combined.`,
      );
    if (m.isInstancedMesh) throw fail('A scatter can’t be combined.');
    // Positions, normals and UVs only, triangle by triangle, as the
    // library wants them; normalised (quantized) ones read as floats.
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const out = new BufferGeometry();
    const asFloat = (a) => {
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++)
        for (let k = 0; k < a.itemSize; k++)
          f[i * a.itemSize + k] = a.getComponent(i, k);
      return new BufferAttribute(f, a.itemSize);
    };
    out.setAttribute('position', asFloat(src.getAttribute('position')));
    if (src.getAttribute('normal'))
      out.setAttribute('normal', asFloat(src.getAttribute('normal')));
    else out.computeVertexNormals();
    out.setAttribute(
      'uv',
      src.getAttribute('uv')
        ? asFloat(src.getAttribute('uv'))
        : new BufferAttribute(
            new Float32Array(src.getAttribute('position').count * 2),
            2,
          ),
    );
    out.applyMatrix4(m.matrixWorld);
    geos.push(out);
    mats.push(Array.isArray(m.material) ? m.material[0] : m.material);
  });
  if (!geos.length)
    throw fail(`${o.name || 'That part'} has nothing to combine.`);
  return { geometry: mergeGeometries(geos, true), materials: mats };
}

/** Parts `objs` combined by `mode`: a new mesh in world space, centred on
    its own middle (its position the middle), with a material per part. */
export function combineParts(objs, mode) {
  if (!lib) throw fail('Combining is still loading. Try again in a moment.');
  const op = {
    union: lib.ADDITION,
    subtract: lib.SUBTRACTION,
    intersect: lib.INTERSECTION,
  }[mode];
  if (op === undefined) throw fail('Combine by union, subtract or intersect.');
  if (objs.length < 2) throw fail('Pick two parts or more to combine.');
  const ev = new lib.Evaluator();
  ev.attributes = ['position', 'uv', 'normal'];
  ev.useGroups = true;
  let result = null;
  for (const o of objs) {
    const { geometry, materials } = brushParts(o);
    const brush = new lib.Brush(geometry, materials);
    brush.updateMatrixWorld();
    result = result ? ev.evaluate(result, brush, op) : brush;
  }
  const g = result.geometry;
  if (!g.getAttribute('position')?.count)
    throw fail(
      mode === 'intersect'
        ? 'Those parts don’t overlap, so nothing is left.'
        : 'Nothing was left after combining.',
    );
  // The materials the faces use, each once.
  const mats = Array.isArray(result.material)
    ? result.material
    : [result.material];
  const used = [
    ...new Set(g.groups.map((gr) => mats[gr.materialIndex])),
  ].filter(Boolean);
  for (const gr of g.groups)
    gr.materialIndex = used.indexOf(mats[gr.materialIndex]);
  g.computeBoundingBox();
  const mid = g.boundingBox.getCenter(new Vector3());
  g.translate(-mid.x, -mid.y, -mid.z);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  const mesh = new Mesh(g, used.length === 1 ? used[0] : used);
  if (used.length === 1) g.clearGroups();
  mesh.position.copy(mid);
  return mesh;
}

/** `mesh` (made in world space) put under `parent` where it shows. */
export function intoParent(mesh, parent) {
  parent.updateWorldMatrix(true, false);
  const inv = new Matrix4().copy(parent.matrixWorld).invert();
  mesh.applyMatrix4(inv);
  return mesh;
}
