import { Matrix4, Quaternion, Vector3 } from 'three';

/* Fingers. With one bone from the wrist to the fingertips, a fist or a hand
   round a sword's grip can only be the mesh bent (hands.js), and reads as a
   lump. So a person built in code and rigged (rigBuild.js) has a thumb and four
   fingers on each hand, three joints and an end each, with Mixamo's names
   (LeftHandThumb1…4, LeftHandIndex1…4, …Middle, Ring, Pinky), and any rig with
   fingers so named (Mixamo's, Meshy's, Fil's own) takes a hand shape: open,
   relaxed, a fist, a grip round a handle, pointing, a thumbs up, a peace sign.
   Pure but for three.js's maths. */

export const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

// Where each finger starts across the palm (in palm widths, + toward the
// thumb), how far down the hand its knuckle is (in hand lengths), how long
// it is to its tip (hand lengths), how it splays, and its three bones'
// shares of that length.
const LAYOUT = {
  Index: { across: 0.27, knuckle: 0.45, length: 0.49, splay: 0.06 },
  Middle: { across: 0, knuckle: 0.47, length: 0.53, splay: 0 },
  Ring: { across: -0.24, knuckle: 0.45, length: 0.49, splay: -0.05 },
  Pinky: { across: -0.46, knuckle: 0.42, length: 0.4, splay: -0.13 },
};
const SHARES = [0.45, 0.3, 0.25];
const THUMB_SHARES = [0.38, 0.33, 0.29];
// A palm is about 0.45 of the hand's length across.
const PALM = 0.45;

const v = (a) => (a?.isVector3 ? a.clone() : new Vector3(...a));

/** A hand's axes from its wrist and fingertip and the body's left and up
    (world arrays or Vector3s): { way, across, palm, length, width }: `way`
    the fingers run, `across` toward the thumb (the way the character faces,
    for a hand at rest or in a T-pose), `palm` out of the palm. */
export function handAxes(wrist, tip, { left, up, side }) {
  const w = v(wrist),
    t = v(tip);
  const length = w.distanceTo(t) || 0.18;
  const way = t.clone().sub(w).normalize();
  const L = v(left).normalize(),
    U = v(up).normalize();
  // Facing: the left × up (a person facing +z has its left at +x).
  const forward = L.clone().cross(U).normalize();
  let across = forward.clone().addScaledVector(way, -forward.dot(way));
  // A hand pointing forward: its thumb up.
  if (across.length() < 0.2)
    across = U.clone().addScaledVector(way, -U.dot(way));
  across.normalize();
  const palm = way
    .clone()
    .cross(across)
    .normalize()
    .multiplyScalar(side === 'right' ? -1 : 1);
  return { way, across, palm, length, width: length * PALM };
}

/** Where each finger joint of one hand is in the world, for a hand from
    `wrist` to `tip` (the middle finger's tip): { Thumb: [p1, p2, p3, p4],
    Index: […], … }, p4 its tip. */
export function fingerJoints(wrist, tip, body) {
  const { way, across, palm, length, width } = handAxes(wrist, tip, body);
  const w = v(wrist);
  const out = {};
  for (const [name, f] of Object.entries(LAYOUT)) {
    const base = w
      .clone()
      .addScaledVector(way, f.knuckle * length)
      .addScaledVector(across, f.across * width);
    const dir = way.clone().addScaledVector(across, f.splay).normalize();
    const len = f.length * length;
    const pts = [base];
    let at = 0;
    for (const s of SHARES)
      pts.push(base.clone().addScaledVector(dir, len * (at += s)));
    out[name] = pts;
  }
  // The thumb: from beside the wrist on the palm's side, out toward the
  // index finger and forward of it.
  const base = w
    .clone()
    .addScaledVector(way, 0.1 * length)
    .addScaledVector(across, 0.3 * width)
    .addScaledVector(palm, 0.12 * width);
  const dir = way
    .clone()
    .multiplyScalar(0.62)
    .addScaledVector(across, 0.74)
    .addScaledVector(palm, 0.26)
    .normalize();
  const len = 0.55 * length;
  const pts = [base];
  let at = 0;
  for (const s of THUMB_SHARES)
    pts.push(base.clone().addScaledVector(dir, len * (at += s)));
  out.Thumb = pts;
  return out;
}

/* Hand shapes: each finger's three joints bent toward the palm, in degrees
   (the thumb across it). Open is the rig's own rest. */
const FIST = [85, 100, 65];
const GRIP = [62, 78, 45];
const STRAIGHT = [0, 0, 0];
export const HAND_SHAPES = {
  open: { label: 'Open', fingers: STRAIGHT, thumb: STRAIGHT },
  relaxed: { label: 'Relaxed', fingers: [14, 20, 12], thumb: [6, 10, 10] },
  fist: { label: 'Fist', fingers: FIST, thumb: [28, 38, 45] },
  grip: { label: 'Grip', fingers: GRIP, thumb: [22, 30, 28] },
  point: {
    label: 'Point',
    fingers: FIST,
    thumb: [28, 38, 45],
    own: { Index: STRAIGHT },
  },
  thumbs_up: { label: 'Thumbs up', fingers: FIST, thumb: [-12, 0, 0] },
  peace: {
    label: 'Peace',
    fingers: FIST,
    thumb: [28, 38, 45],
    own: { Index: [0, 0, 0], Middle: [0, 0, 0] },
  },
};

// A finger bone's name, whatever its rig's prefix: mixamorigLeftHandIndex2,
// mixamorig:RightHandPinky1, LeftHandThumb3 (Little as Pinky).
const FINGER_NAME =
  /(left|right)hand(thumb|index|middle|ring|pinky|little)([1-4])$/i;
/** Which finger bone a name is: { side, finger, joint } or null. */
export function fingerOf(name) {
  const m = FINGER_NAME.exec(String(name || '').replace(/[^a-z0-9]/gi, ''));
  if (!m) return null;
  const f = m[2].toLowerCase();
  return {
    side: m[1].toLowerCase(),
    finger: f === 'little' ? 'Pinky' : f[0].toUpperCase() + f.slice(1),
    joint: Number(m[3]),
  };
}

/** The finger bones under `root` by hand: { left: { Thumb: [b1, b2, b3],
    … }, right: … }, a finger only with its first three joints. */
export function fingersOf(root) {
  const out = { left: {}, right: {} };
  root?.traverse((o) => {
    if (!o.isBone) return;
    const f = fingerOf(o.name);
    if (!f || f.joint > 3) return;
    (out[f.side][f.finger] ||= [])[f.joint - 1] = o;
  });
  for (const side of ['left', 'right'])
    for (const k of Object.keys(out[side]))
      if (out[side][k].filter(Boolean).length !== 3) delete out[side][k];
  return out;
}
/** Whether `root` has fingers to shape (a hand with at least four). */
export const hasFingers = (root) =>
  ['left', 'right'].some((s) => Object.keys(fingersOf(root)[s]).length >= 4);

/** Each bone's place and turn as the skin was bound to it (its skeleton's
    inverse), or as it stands now when no skin uses it. */
function boundOf(root) {
  const bound = new Map();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.skeleton) return;
    o.skeleton.bones.forEach((b, i) => {
      if (b && o.skeleton.boneInverses[i] && !bound.has(b))
        bound.set(b, new Matrix4().copy(o.skeleton.boneInverses[i]).invert());
    });
  });
  return (b) => bound.get(b) || b.matrixWorld;
}

/** `shape` (HAND_SHAPES) on hand `hand` ('left', 'right' or 'both') of
    the rig under `root`, `amount` of the way from open (0 to 1): each
    finger joint turned from its rest toward the palm. The hands it shaped,
    or throws when there are no fingers to shape. */
export function shapeHand(root, hand = 'both', shape = 'fist', amount = 1) {
  const spec = HAND_SHAPES[shape];
  if (!spec)
    throw new Error(
      `A hand shape is one of ${Object.keys(HAND_SHAPES).join(', ')}.`,
    );
  const k = Math.min(1, Math.max(0, Number.isFinite(amount) ? amount : 1));
  const all = fingersOf(root);
  const sides = hand === 'both' ? ['left', 'right'] : [hand];
  const bindOf = boundOf(root);
  const shaped = [];
  const pos = (b) => new Vector3().setFromMatrixPosition(bindOf(b));
  const quat = (b) => {
    const q = new Quaternion();
    bindOf(b).decompose(new Vector3(), q, new Vector3());
    return q;
  };
  for (const side of sides) {
    const f = all[side];
    if (!f || Object.keys(f).length < 4) continue;
    const hand0 = f.Middle?.[0]?.parent;
    if (!hand0 || !f.Index || !f.Pinky) continue;
    // The hand at rest: the way the fingers run, toward the thumb, out of the palm.
    const way = pos(f.Middle[0]).sub(pos(hand0)).normalize();
    const across = pos(f.Index[0]).sub(pos(f.Pinky[0]));
    across.addScaledVector(way, -across.dot(way)).normalize();
    const palm = way
      .clone()
      .cross(across)
      .normalize()
      .multiplyScalar(side === 'right' ? -1 : 1);
    for (const [name, bones] of Object.entries(f)) {
      const angles =
        spec.own?.[name] || (name === 'Thumb' ? spec.thumb : spec.fingers);
      bones.forEach((b, j) => {
        // Its rest turn under its parent, as bound.
        const parentBind = b.parent?.isBone ? quat(b.parent) : null;
        const rest = parentBind
          ? parentBind.clone().invert().multiply(quat(b))
          : b.quaternion.clone();
        // Its way at rest: to the next joint (or its end).
        const next = b.children.find((c) => c.isBone);
        const dir = next ? pos(next).sub(pos(b)).normalize() : way.clone();
        // Bent toward the palm; the thumb across it toward the little finger.
        const toward =
          name === 'Thumb'
            ? palm
                .clone()
                .multiplyScalar(0.75)
                .addScaledVector(across, -0.66)
                .normalize()
            : palm;
        const axis = dir.clone().cross(toward);
        if (axis.lengthSq() < 1e-8) return;
        axis.normalize().applyQuaternion(quat(b).invert());
        const deg = angles[j] * k;
        b.quaternion
          .copy(rest)
          .multiply(
            new Quaternion().setFromAxisAngle(axis, (deg * Math.PI) / 180),
          );
      });
    }
    shaped.push(side);
  }
  if (!shaped.length)
    throw new Error(
      'This rig has no finger bones to shape (its hands are one bone each). Rig as a person gives a character built in code a thumb and four fingers.',
    );
  root.updateMatrixWorld(true);
  return shaped;
}

/* VRM's finger bones (VRMC_vrm humanoid), from Mixamo's names. */
const VRM_FINGER = {
  Thumb: ['Metacarpal', 'Proximal', 'Distal'],
  Index: ['Proximal', 'Intermediate', 'Distal'],
  Middle: ['Proximal', 'Intermediate', 'Distal'],
  Ring: ['Proximal', 'Intermediate', 'Distal'],
  Pinky: ['Proximal', 'Intermediate', 'Distal'],
};
/** `root`'s finger bones as VRM's humanoid names: [[vrmName, bone]]. */
export function vrmFingers(root) {
  const out = [];
  const all = fingersOf(root);
  for (const side of ['left', 'right'])
    for (const [name, bones] of Object.entries(all[side]))
      bones.forEach((b, j) =>
        out.push([
          `${side}${name === 'Pinky' ? 'Little' : name}${VRM_FINGER[name][j]}`,
          b,
        ]),
      );
  return out;
}
