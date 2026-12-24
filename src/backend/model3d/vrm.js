import { Bone, Box3, BufferAttribute, Vector3 } from 'three';
import { clone as cloneDeep } from 'three/addons/utils/SkeletonUtils.js';
import { posePreset, skeletonOf } from './pose.js';
import {
  keptBalls,
  nodeName,
  sizeOf,
  swingChains,
  swingColliders,
} from './swingPlay.js';
import { vrmFingers } from './fingers.js';

/* A rigged character as a VRM (Export › VRM, the agent's export "vrm"): a
   GLB that VTuber apps and avatar worlds take as an avatar, VRM 1.0
   (VRMC_vrm). A copy of the character, never the model itself:

   - standing on the origin, facing +z, a person's height in metres if it's
     far from one (a VRM is in metres);
   - in a T-pose, made its rest (the skin drawn again around the bones as
     they stand, their inverses worked out again), as VRM asks;
   - its humanoid bones named from the skeleton's roles (bones.js), the
     fifteen VRM needs and the neck, chest and shoulders when it has them,
     and its fingers when they're named as Mixamo's (fingers.js), so a VRM
     app's hand tracking moves them;
   - its blend shapes that are a VRM expression by name (blink, aa, happy…)
     as those expressions;
   - its hair, scarves and capes that swing (Part › Swing) as VRM's own
     spring bones (VRMC_springBone), with the head, chest and hips as the
     balls they stay out of, so a VRM app swings them as Fil does;
   - its meta: its name, Fil as its author, and the most careful licence
     (only the author may use it as an avatar, not for money, not shared
     or changed), which the person can loosen in a VRM tool.

   Without motions: a VRM app moves an avatar itself. */

// The skeleton's roles (bones.js) as VRM's humanoid bones.
export const VRM_BONES = {
  hips: 'hips',
  spine: 'spine',
  chest: 'chest',
  neck: 'neck',
  head: 'head',
  leftShoulder: 'leftShoulder',
  leftUpperArm: 'leftUpperArm',
  leftForearm: 'leftLowerArm',
  leftHand: 'leftHand',
  rightShoulder: 'rightShoulder',
  rightUpperArm: 'rightUpperArm',
  rightForearm: 'rightLowerArm',
  rightHand: 'rightHand',
  leftThigh: 'leftUpperLeg',
  leftShin: 'leftLowerLeg',
  leftFoot: 'leftFoot',
  rightThigh: 'rightUpperLeg',
  rightShin: 'rightLowerLeg',
  rightFoot: 'rightFoot',
};
// The roles a VRM can't do without.
export const VRM_NEEDS = [
  'hips',
  'spine',
  'head',
  'leftUpperArm',
  'leftForearm',
  'leftHand',
  'rightUpperArm',
  'rightForearm',
  'rightHand',
  'leftThigh',
  'leftShin',
  'leftFoot',
  'rightThigh',
  'rightShin',
  'rightFoot',
];
const ROLE_WORDS = {
  leftForearm: 'left forearm',
  rightForearm: 'right forearm',
  leftThigh: 'left thigh',
  rightThigh: 'right thigh',
  leftShin: 'left shin',
  rightShin: 'right shin',
  leftUpperArm: 'left upper arm',
  rightUpperArm: 'right upper arm',
  leftHand: 'left hand',
  rightHand: 'right hand',
  leftFoot: 'left foot',
  rightFoot: 'right foot',
};

// A blend shape's name as the VRM expression it is ([expression, test]).
const EXPRESSIONS = [
  [
    'blinkLeft',
    /^(eye_?)?blink_?(l|left)$|^eyeblinkleft$|^eye_?close_?(l|left)$/,
  ],
  [
    'blinkRight',
    /^(eye_?)?blink_?(r|right)$|^eyeblinkright$|^eye_?close_?(r|right)$/,
  ],
  ['blink', /^(eyes?_?)?blink$|^blink_?both$|^eyes?_?clos(e|ed)$/],
  ['aa', /^(mouth_?|viseme_?|vrc_?v_?)?(a|aa)$|^jaw_?open$|^mouth_?open$/],
  ['ih', /^(mouth_?|viseme_?|vrc_?v_?)?(i|ih)$/],
  ['ou', /^(mouth_?|viseme_?|vrc_?v_?)?(u|ou)$|^mouth_?pucker$/],
  ['ee', /^(mouth_?|viseme_?|vrc_?v_?)?(e|ee)$/],
  ['oh', /^(mouth_?|viseme_?|vrc_?v_?)?(o|oh)$|^mouth_?funnel$/],
  ['happy', /^(happy|joy|smile|mouth_?smile)$/],
  ['angry', /^(angry|anger|mad)$/],
  ['sad', /^(sad|sorrow)$/],
  ['relaxed', /^(relaxed|relax|fun|calm)$/],
  ['surprised', /^(surprised|surprise|shock(ed)?)$/],
];
/** The VRM expression a blend shape named `name` is, or null. */
export function expressionOf(name) {
  const n = String(name || '')
    .toLowerCase()
    .replace(/^(blendshape\d*\.|shape_?key_?|fcl_(all|eye|mth)_)/, '')
    .replace(/[\s.-]+/g, '_');
  for (const [e, re] of EXPRESSIONS) if (re.test(n)) return e;
  return null;
}

/** Why model `root` can't be a VRM, in words, or null when it can. */
export function vrmRefusal(root) {
  const sk = skeletonOf(root);
  if (!sk.list.length)
    return 'A VRM is a rigged character: rig it first (Motion › Rig it).';
  const missing = VRM_NEEDS.filter((r) => !sk.roles[r]);
  if (missing.length > 4)
    return 'A VRM needs a person’s skeleton (hips, spine, head, arms and legs), and this one’s bones aren’t a person’s.';
  if (missing.length)
    return `A VRM needs a person’s skeleton, and this one has no ${missing.map((r) => ROLE_WORDS[r] || r).join(', ')}.`;
  return null;
}

/** The copy of `root` a VRM is made from (see above): { copy, height, scaled }.
    `facing`: the way the character faces ([x, z], scene.js facingOf), +z
    when left out. */
export function vrmCopy(root, { facing = null } = {}) {
  root.updateMatrixWorld(true);
  const copy = cloneDeep(root);
  root.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
  copy.updateMatrixWorld(true);
  // Facing +z.
  if (facing && (facing[0] || facing[1] < 0))
    copy.rotateOnWorldAxis(
      new Vector3(0, 1, 0),
      -Math.atan2(facing[0], facing[1]),
    );
  copy.updateMatrixWorld(true);
  // On the origin, a person's height in metres if it's far from one.
  const box = boxOf(copy);
  const tall = box.max.y - box.min.y;
  const scaled = !(tall >= 0.3 && tall <= 3.5);
  const k = scaled ? 1.7 / Math.max(tall, 1e-6) : 1;
  copy.scale.multiplyScalar(k);
  copy.updateMatrixWorld(true);
  const moved = boxOf(copy);
  copy.position.sub(
    new Vector3(
      (moved.min.x + moved.max.x) / 2,
      moved.min.y,
      (moved.min.z + moved.max.z) / 2,
    ),
  );
  copy.updateMatrixWorld(true);
  // What swings, at rest (not as it swung when exported).
  const chains = swingChains(copy);
  for (const c of chains)
    for (const b of c.bones) b.quaternion.fromArray(b.userData.swing.rest);
  // A T-pose, made its rest.
  posePreset(copy, 'tpose');
  copy.updateMatrixWorld(true);
  restHere(copy);
  // Each chain's bones named once in the file, and its far end a node of
  // its own, as VRM's spring bones end.
  const names = new Set();
  copy.traverse((o) => names.add(o.name));
  chains.forEach((c) => {
    let base = nodeName(c.piece.name || 'Swing') || 'Swing';
    for (
      let n = 2;
      c.bones.some((_, i) => names.has(`${base}_swing_${i + 1}`)) ||
      names.has(`${base}_swing_end`);
      n++
    )
      base = `${nodeName(c.piece.name || 'Swing') || 'Swing'}_${n}`;
    c.bones.forEach((b, i) => names.add((b.name = `${base}_swing_${i + 1}`)));
    c.piece.userData.springs = {
      ...c.piece.userData.springs,
      first: c.bones[0].name,
    };
    const end = new Bone();
    end.name = `${base}_swing_end`;
    end.position.copy(c.tip);
    c.bones.at(-1).add(end);
    names.add(end.name);
  });
  copy.updateMatrixWorld(true);
  return { copy, height: Math.round(tall * k * 1000) / 1000, scaled };
}

/** Every skinned mesh's skin under `root` drawn around its bones as they
    stand, and that its rest: its points and normals where they are now,
    its bones' inverses from where they are now. Blend shapes are left out
    while it's worked out, so they still add to it. */
function restHere(root) {
  const meshes = [];
  root.traverse(
    (o) =>
      o.isSkinnedMesh &&
      o.skeleton &&
      o.geometry?.attributes?.position &&
      meshes.push(o),
  );
  const v = new Vector3();
  const n = new Vector3();
  const zero = new Vector3();
  for (const m of meshes) {
    const was = m.morphTargetInfluences ? [...m.morphTargetInfluences] : null;
    if (was) m.morphTargetInfluences.fill(0);
    m.skeleton.update();
    const g = m.geometry.clone();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const p = new Float32Array(pos.count * 3);
    const q = nor ? new Float32Array(nor.count * 3) : null;
    for (let i = 0; i < pos.count; i++) {
      m.getVertexPosition(i, v).toArray(p, i * 3);
      if (q) {
        n.fromBufferAttribute(nor, i);
        m.applyBoneTransform(i, zero.set(0, 0, 0));
        m.applyBoneTransform(i, n)
          .sub(zero)
          .normalize()
          .toArray(q, i * 3);
      }
    }
    g.setAttribute('position', new BufferAttribute(p, 3));
    if (q) g.setAttribute('normal', new BufferAttribute(q, 3));
    // (Its tangents went with its old shape.)
    if (g.attributes.tangent) g.deleteAttribute('tangent');
    g.computeBoundingBox();
    g.computeBoundingSphere();
    m.geometry = g;
    if (was) was.forEach((x, i) => (m.morphTargetInfluences[i] = x));
  }
  const skeletons = new Set(meshes.map((m) => m.skeleton));
  // (A cloned skeleton shares its inverses with the model's: its own first.)
  for (const s of skeletons) {
    s.boneInverses = s.boneInverses.map((m) => m.clone());
    s.calculateInverses();
  }
  for (const m of meshes) m.bind(m.skeleton, m.matrixWorld.clone());
}
/** A model's box as it stands (its skinned meshes as posed). */
function boxOf(root) {
  const box = new Box3();
  const v = new Vector3();
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const pos = o.geometry.attributes.position;
    o.skeleton?.update();
    const step = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += step)
      box.expandByPoint(
        (o.isSkinnedMesh
          ? o.getVertexPosition(i, v)
          : v.fromBufferAttribute(pos, i)
        ).applyMatrix4(o.matrixWorld),
      );
  });
  return box;
}

/* A GLB's JSON, and the GLB again with it changed. */
/** GLB `bytes` (an ArrayBuffer or a view of one) as { json, bin }. */
export function readGlb(bytes) {
  const buf =
    bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes)
      : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67)
    throw new Error('That isn’t a GLB.');
  const jsonLength = dv.getUint32(12, true);
  const json = JSON.parse(
    new TextDecoder().decode(buf.subarray(20, 20 + jsonLength)),
  );
  let bin = null;
  const at = 20 + jsonLength;
  if (at + 8 <= buf.length) {
    const binLength = dv.getUint32(at, true);
    bin = buf.subarray(at + 8, at + 8 + binLength);
  }
  return { json, bin };
}
/** A GLB of `json` and `bin`. */
export function writeGlb(json, bin) {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(text.length / 4) * 4;
  const binLength = bin ? Math.ceil(bin.length / 4) * 4 : 0;
  const total = 12 + 8 + jsonLength + (bin ? 8 + binLength : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLength, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  for (let i = 20 + text.length; i < 20 + jsonLength; i++) out[i] = 0x20;
  if (bin) {
    const at = 20 + jsonLength;
    dv.setUint32(at, binLength, true);
    dv.setUint32(at + 4, 0x004e4942, true);
    out.set(bin, at + 8);
  }
  return out;
}

/** VRM 1.0's own part of a GLB of `copy` (vrmCopy's), its JSON `json`:
    its humanoid, expressions and meta, added to `json`. */
export function addVrm(json, copy, { name = 'Avatar' } = {}) {
  const sk = skeletonOf(copy);
  const nodes = json.nodes || [];
  // Each bone's node: by name, among the skins' joints when names repeat.
  const joints = new Set((json.skins || []).flatMap((s) => s.joints || []));
  const nodeOf = (bone) => {
    const named = nodes
      .map((nd, i) => [nd, i])
      .filter(([nd]) => nd.name === bone.name);
    const joint = named.find(([, i]) => joints.has(i)) || named[0];
    return joint ? joint[1] : -1;
  };
  const humanBones = {};
  const used = new Set();
  for (const [role, vrm] of Object.entries(VRM_BONES)) {
    const b = sk.roles[role];
    if (!b) continue;
    const i = nodeOf(b);
    if (i < 0 || used.has(i)) continue;
    humanBones[vrm] = { node: i };
    used.add(i);
  }
  // Its fingers, by Mixamo's names (VRM's leftIndexProximal…), each under its hand.
  for (const [vrm, b] of vrmFingers(copy)) {
    const i = nodeOf(b);
    const hand = sk.roles[vrm.startsWith('left') ? 'leftHand' : 'rightHand'];
    if (i < 0 || used.has(i) || !hand || !under(b, hand)) continue;
    humanBones[vrm] = { node: i };
    used.add(i);
  }
  // A chest that's the spine itself, or not under it, isn't one.
  if (
    humanBones.chest &&
    (sk.roles.chest === sk.roles.spine ||
      !under(sk.roles.chest, sk.roles.spine))
  )
    delete humanBones.chest;
  const missing = VRM_NEEDS.filter((r) => !humanBones[VRM_BONES[r]]);
  if (missing.length)
    throw new Error(
      `Its ${missing.map((r) => ROLE_WORDS[r] || r).join(', ')} couldn’t be found in the file.`,
    );
  // Blend shapes that are expressions, each on every mesh that has it.
  const preset = {};
  (json.meshes || []).forEach((mesh, mi) => {
    const names = mesh.extras?.targetNames || [];
    const at = nodes.map((nd, i) => [nd, i]).filter(([nd]) => nd.mesh === mi);
    names.forEach((t, index) => {
      const e = expressionOf(t);
      if (!e) return;
      preset[e] ||= {
        morphTargetBinds: [],
        isBinary: false,
        overrideBlink: 'none',
        overrideLookAt: 'none',
        overrideMouth: 'none',
      };
      for (const [, node] of at)
        preset[e].morphTargetBinds.push({ node, index, weight: 1 });
    });
  });
  const springBone = springBones(copy, nodeOf);
  json.extensionsUsed = [
    ...new Set([
      ...(json.extensionsUsed || []),
      'VRMC_vrm',
      ...(springBone ? ['VRMC_springBone'] : []),
    ]),
  ];
  json.extensions = { ...(json.extensions || {}) };
  json.extensions.VRMC_vrm = {
    specVersion: '1.0',
    meta: {
      name: String(name || 'Avatar').slice(0, 120),
      version: '1',
      authors: ['Fil'],
      licenseUrl: 'https://vrm.dev/licenses/1.0/',
      avatarPermission: 'onlyAuthor',
      allowExcessivelyViolentUsage: false,
      allowExcessivelySexualUsage: false,
      commercialUsage: 'personalNonProfit',
      allowPoliticalOrReligiousUsage: false,
      allowAntisocialOrHateUsage: false,
      creditNotation: 'required',
      allowRedistribution: false,
      modification: 'prohibited',
    },
    humanoid: { humanBones },
    ...(Object.keys(preset).length ? { expressions: { preset } } : {}),
  };
  if (springBone) json.extensions.VRMC_springBone = springBone;
  return {
    bones: Object.keys(humanBones),
    expressions: Object.keys(preset),
    swings: springBone?.springs.map((x) => x.name) || [],
  };
}

/** VRM 1.0's spring bones (VRMC_springBone) for what swings in `copy`
    (vrmCopy's, its chains named and ended), `nodeOf(object)` its node in
    the file; null when nothing swings. Fil's swing steps as VRM's does
    (swingPlay.js), so its settings carry over: stiffness × 4, gravity ×
    2, drag as it is; the head, chest and hips are spheres and the thighs,
    shins and upper arms capsules, at a place in each bone's own space, as the swing
    keeps them, their radius in metres as the world has it (as three-vrm
    reads it). */
function springBones(copy, nodeOf) {
  const chains = swingChains(copy);
  if (!chains.length) return null;
  const sk = skeletonOf(copy);
  const round = (x) => Math.round(x * 1e5) / 1e5;
  const colliders = swingColliders(copy, sk, keptBalls(copy))
    .map((c) => {
      const radius = round(c.radius * sizeOf(c.bone));
      const offset = c.offset.toArray().map(round);
      // The legs and upper arms as capsules from their bone to the next.
      return {
        node: nodeOf(c.bone),
        shape: c.tail
          ? { capsule: { offset, radius, tail: c.tail.toArray().map(round) } }
          : { sphere: { offset, radius } },
      };
    })
    .filter((c) => c.node >= 0);
  const springs = [];
  for (const c of chains) {
    const end = c.bones
      .at(-1)
      .children.find((o) => o.isBone && !o.userData?.swing);
    const joints = [...c.bones, end].map((b) => (b ? nodeOf(b) : -1));
    if (joints.some((i) => i < 0)) continue;
    springs.push({
      name: c.piece.name || 'Swing',
      joints: joints.map((node, i) =>
        i < joints.length - 1
          ? {
              node,
              hitRadius: 0,
              stiffness: round(c.s.stiffness * 4),
              gravityPower: round(c.s.gravity * 2),
              gravityDir: [0, -1, 0],
              dragForce: round(c.s.drag),
            }
          : { node },
      ),
      ...(colliders.length ? { colliderGroups: [0] } : {}),
    });
  }
  if (!springs.length) return null;
  return {
    specVersion: '1.0',
    colliders,
    ...(colliders.length
      ? {
          colliderGroups: [
            { name: 'Body', colliders: colliders.map((_, i) => i) },
          ],
        }
      : {}),
    springs,
  };
}
const under = (b, top) => {
  for (let p = b?.parent; p; p = p.parent) if (p === top) return true;
  return false;
};

/** Model `root` as a VRM file's bytes: { bytes, height, scaled, bones,
    expressions }. `exportGlb(copy)` writes a copy as a GLB (exports.js's,
    passed in, so this stays free of the exporter). */
export async function vrmFile(
  root,
  { name = 'Avatar', facing = null, exportGlb } = {},
) {
  const why = vrmRefusal(root);
  if (why) throw new Error(why);
  const { copy, height, scaled } = vrmCopy(root, { facing });
  const glb = await exportGlb(copy);
  const { json, bin } = readGlb(glb);
  const said = addVrm(json, copy, { name });
  return { bytes: writeGlb(json, bin), height, scaled, ...said };
}
