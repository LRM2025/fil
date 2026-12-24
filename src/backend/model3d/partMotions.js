import {
  AnimationClip,
  AnimationMixer,
  LoopRepeat,
  PropertyBinding,
} from 'three';

/* Motions a part keeps of its own (a character added to a scene from the
   library, each person in a street walking by themselves): the model's
   motions are the character's (anims), one at a time; a part's are its
   own, played round and round as its `userData.motion` says ({ clip,
   speed, off }), beside anything else that moves. Their tracks name the
   part's nodes by uuid, so two people made from one file (the same bone
   names) each move only themselves. In the file they're the model's
   animations named "<part id>|<motion>", given back to their part as it
   opens. Plain three.js: the editor, renders and tests share it. */

const clipsOf = new WeakMap();
const SEP = '|';

/** Clip `c` made `part`'s: each track on the node it names inside the part
    (by name, the first such), by that node's uuid; tracks it can't place
    are left out. Null when none of it is the part's. */
function rebound(c, part) {
  const tracks = [];
  for (const t of c.tracks) {
    const b = PropertyBinding.parseTrackName(t.name);
    const node = PropertyBinding.findNode(part, b.nodeName);
    if (!node) continue;
    const copy = t.clone();
    copy.name = `${node.uuid}.${b.propertyName}${b.propertyIndex != null ? `[${b.propertyIndex}]` : ''}`;
    tracks.push(copy);
  }
  return tracks.length ? new AnimationClip(c.name, c.duration, tracks) : null;
}

/** `clips` (as loaded with `scope`, a file's root) bound to its nodes by
    uuid: they stay its nodes' when the nodes are moved or renamed (the
    library's tidying names meshes for their colours). */
export const bindMotions = (scope, clips = []) =>
  clips.map((c) => rebound(c, scope)).filter(Boolean);
/** Clips already bound (bindMotions) kept as `part`'s own motions. */
export function setMotions(part, own = []) {
  if (own.length) clipsOf.set(part, own);
  else clipsOf.delete(part);
  return own;
}
/** `clips` (as loaded with the part's file) kept as `part`'s own motions. */
export const keepMotions = (part, clips = []) =>
  setMotions(part, bindMotions(part, clips));
/** Whether `o` is inside a part with motions of its own (a library
    character added to a scene), not the model's own character. */
export function inPartWithMotions(o) {
  for (let x = o; x; x = x.parent) if (clipsOf.has(x)) return true;
  return false;
}
/** Part `part`'s own motions (none: []). */
export const motionsOf = (part) => clipsOf.get(part) || [];
/** The parts in `root` with motions of their own. */
export function partsWithMotions(root) {
  const out = [];
  root.traverse((o) => o !== root && clipsOf.has(o) && out.push(o));
  return out;
}
/** What `part` plays now ({ clip, speed }), or null. */
export function motionNow(part) {
  const m = part.userData?.motion;
  if (!m || m.off || !m.clip) return null;
  return motionsOf(part).some((c) => c.name === m.clip)
    ? { clip: m.clip, speed: Number.isFinite(m.speed) ? m.speed : 1 }
    : null;
}
/** The motion of `part` named like `name` (Walk, "walk", "Walk cycle"), or null. */
export function motionNamed(part, name) {
  const want = String(name || '')
    .trim()
    .toLowerCase();
  if (!want) return null;
  const list = motionsOf(part);
  return (
    list.find((c) => c.name.toLowerCase() === want) ||
    list.find((c) => c.name.toLowerCase().startsWith(want)) ||
    list.find((c) => c.name.toLowerCase().includes(want)) ||
    null
  );
}

/** Every part's motions as the file's animations ("p12|Walk"), its tracks
    by uuid so the exporter finds each part's own nodes. */
export function motionsToSave(root) {
  const out = [];
  for (const part of partsWithMotions(root)) {
    const id = part.userData?.fid;
    if (!id) continue;
    for (const c of motionsOf(part))
      out.push(new AnimationClip(`${id}${SEP}${c.name}`, c.duration, c.tracks));
  }
  return out;
}
/** A file's animations split: those named for a part given back to it
    (by its id), the rest the model's own. */
export function motionsFromFile(root, animations = []) {
  const byId = new Map();
  root.traverse((o) => o.userData?.fid && byId.set(o.userData.fid, o));
  const mine = new Map();
  const rest = [];
  for (const c of animations) {
    const at = c.name.indexOf(SEP);
    const part = at > 0 ? byId.get(c.name.slice(0, at)) : null;
    if (!part) {
      rest.push(c);
      continue;
    }
    if (!mine.has(part)) mine.set(part, []);
    mine
      .get(part)
      .push(new AnimationClip(c.name.slice(at + 1), c.duration, c.tracks));
  }
  for (const [part, list] of mine) keepMotions(part, list);
  return rest;
}

/** The parts' motions played (viewport.js): each part that plays one on a
    mixer of its own, round and round. tick(dt) as the view draws, at(t)
    for a render's frame (the same every render), reset() after a change,
    rest() back to how they stand. */
export function createPartMotions(root) {
  let players = [];
  const scan = () => {
    for (const p of players) p.mixer.stopAllAction();
    players = [];
    for (const part of partsWithMotions(root)) {
      const now = motionNow(part);
      if (!now) continue;
      const clip = motionsOf(part).find((c) => c.name === now.clip);
      const mixer = new AnimationMixer(part);
      const action = mixer.clipAction(clip);
      action.setLoop(LoopRepeat, Infinity);
      action.timeScale = now.speed;
      action.play();
      players.push({ part, mixer, action, clip, speed: now.speed });
    }
  };
  scan();
  return {
    get count() {
      return players.length;
    },
    tick(dt) {
      for (const p of players) p.mixer.update(dt);
    },
    at(t) {
      for (const p of players) {
        p.action.time =
          (((t * p.speed) % p.clip.duration) + p.clip.duration) %
          p.clip.duration;
        p.mixer.update(0);
      }
    },
    reset() {
      scan();
    },
    rest() {
      for (const p of players) p.mixer.stopAllAction();
      players = [];
    },
  };
}
