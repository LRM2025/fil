import { Mesh, Scene } from 'three';
import { clone as cloneDeep } from 'three/addons/utils/SkeletonUtils.js';
import { byId, displayName, staticCopy } from './scene.js';
import { eventsOf, statesOf } from './states.js';
import { exportGlb } from './exports.js';

/* Copy and paste of parts in the 3D editor (⌘C, ⌘X, ⌘V): the parts picked,
   as a GLB of their own where each stands in the world, with what the file
   keeps of them in its extras beside it (shaders, layers, letters, videos,
   pages, particles, states, interactions), kept in this browser's IndexedDB
   so any of its tabs can paste them, into this model or another, until
   something else is copied. scene.js's `paste` op puts them in. A part on a
   skeleton whose bones aren't copied with it (a character's body picked
   alone) goes as its mesh at rest with its bones' names and where they were,
   so a model with those bones takes it on its skeleton and any other gets it
   still, as it stood. Nothing here goes to a server. */

const DB = 'fil-3d';
const STORE = 'clip';
const KEY = 'parts';
// Kept for this tab too, for a browser without IndexedDB (or with it full).
let here = null;
let pending = null;

/** The picked `objs` without any inside another picked one. */
export function topParts(objs) {
  return objs.filter((o) => !objs.some((p) => p !== o && isIn(o, p)));
}
const isIn = (o, p) => {
  for (let x = o.parent; x; x = x.parent) if (x === p) return true;
  return false;
};
const bonesIn = (o) => {
  const out = new Set();
  o.traverse((x) => x.isBone && out.add(x));
  return out;
};
// What the file keeps by part, by id.
const KEPT = ['shaders', 'matLayers', 'texts', 'videos', 'webs', 'particles'];

/** The copy of parts `objs` of scene `root`: { glb (an ArrayBuffer), meta }. */
export async function clipOfParts(root, objs) {
  const tops = topParts(objs.filter((o) => o && o !== root && !o.isBone));
  if (!tops.length) throw new Error('Pick the parts to copy first.');
  root.updateMatrixWorld(true);
  const out = new Scene();
  const parts = [];
  const ids = new Set();
  for (const o of tops) {
    const i = parts.length;
    const part = {
      name: displayName(o),
      ...(o.visible ? {} : { hidden: true }),
    };
    // Worn on a bone (a sword in a hand): a model with that bone wears it too.
    for (let x = o.parent; x && x !== root; x = x.parent)
      if (x.isBone) {
        part.worn = x.name;
        break;
      }
    let copy;
    const own =
      o.isSkinnedMesh &&
      o.skeleton &&
      !o.skeleton.bones.some((b) => isIn(b, o));
    if (own) {
      // Its points at rest on their bones, and the bones it needs by name.
      o.skeleton.update();
      copy = new Mesh(o.geometry, o.material);
      copy.name = o.name;
      copy.userData = JSON.parse(JSON.stringify(o.userData || {}));
      part.skin = {
        bones: o.skeleton.bones.map((b) => b.name),
        inverses: o.skeleton.boneInverses.flatMap((m) => m.toArray()),
        bind: o.bindMatrix.toArray(),
        pose: o.skeleton.bones.flatMap((b) => b.matrixWorld.toArray()),
      };
    } else {
      copy = cloneDeep(o);
      stillInside(o, copy);
      // (Not a text's letters, while its animation plays: textAnim.js.)
      const letters = [];
      copy.traverse((x) => x.userData?.letterOf && letters.push(x));
      for (const x of letters) {
        x.parent?.layers.set(0);
        x.removeFromParent();
      }
      o.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
      copy.visible = true;
    }
    copy.userData.clipPart = i;
    copy.traverse((x) => x.userData?.fid && ids.add(x.userData.fid));
    out.add(copy);
    parts.push(part);
  }
  // What the file keeps of them, by their ids now (paste gives them new ones).
  const fil = root.userData.fil || {};
  const kept = {};
  for (const k of KEPT) {
    const of = Object.entries(fil[k] || {}).filter(([id]) => ids.has(id));
    if (of.length) kept[k] = Object.fromEntries(of);
  }
  const states = Object.entries(statesOf(root)).filter(([id]) => ids.has(id));
  if (states.length) kept.states = Object.fromEntries(states);
  const events = eventsOf(root).filter((e) => ids.has(e.part));
  // The other parts they point at, by name: pasted into this model they're
  // still there; another model's part of that id is another part.
  const names = {};
  for (const e of events)
    for (const a of e.actions || []) {
      const o = a.part && !ids.has(a.part) && byId(root, a.part);
      if (o) names[a.part] = displayName(o);
    }
  const glb = await exportGlb(out);
  return {
    glb,
    meta: { v: 1, at: Date.now(), parts, fil: kept, events, names },
  };
}

/** In copy `copy` of `o`: each mesh on a skeleton whose bones weren't
    copied with it, still, as it stands (else it would point at bones
    the copy hasn't). */
function stillInside(o, copy) {
  const mine = bonesIn(o);
  const pairs = [];
  const walk = (a, b) => {
    pairs.push([a, b]);
    a.children.forEach((c, i) => b.children[i] && walk(c, b.children[i]));
  };
  walk(o, copy);
  for (const [a, b] of pairs) {
    if (
      !a.isSkinnedMesh ||
      a === o ||
      a.skeleton?.bones.every((x) => mine.has(x))
    )
      continue;
    const still = staticCopy(a).children[0];
    if (!still) continue;
    still.userData = JSON.parse(JSON.stringify(a.userData || {}));
    // Its points are in the world: placed so the copy's world is none.
    a.parent.updateWorldMatrix(true, false);
    a.parent.matrixWorld
      .clone()
      .invert()
      .decompose(still.position, still.quaternion, still.scale);
    b.parent.add(still);
    b.parent.remove(b);
  }
}

/* The copy kept: IndexedDB, one record, for every tab of this browser. */
const open = () =>
  new Promise((ok, no) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
async function stored(mode, fn) {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => ok(req?.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally {
    db.close();
  }
}
/** Parts `objs` of `root` copied, for any tab to paste: how many. */
export async function keepParts(root, objs) {
  const made = clipOfParts(root, objs);
  pending = made.catch(() => null);
  const clip = await made;
  here = clip;
  try {
    await stored('readwrite', (s) => s.put(clip, KEY));
  } catch {
    // (This tab still has it.)
  }
  return clip.meta.parts.length;
}
/** What was copied last, in any tab ({ glb, meta }), or null. */
export async function partsKept() {
  await pending;
  try {
    const clip = await stored('readonly', (s) => s.get(KEY));
    if (clip?.glb && clip.meta?.parts) return clip;
  } catch {
    // (Then this tab's own.)
  }
  return here;
}
