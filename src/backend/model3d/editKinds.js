/* Editing a mesh's shape by hand (meshEdit.js), as plain data the server
   reads too: its limits, the ways a face can be said to face, the agent's
   commands for it and their rules. */

/** Most triangles a part may have to be edited by hand. */
export const EDIT_MOST = 50000;
/** Most segments a bevel rounds an edge with. */
export const BEVEL_MOST = 12;
/** The ways a face can face, in the world: y is up, the model's front +z. */
export const FACINGS = {
  up: [0, 1, 0],
  down: [0, -1, 0],
  front: [0, 0, 1],
  back: [0, 0, -1],
  '+x': [1, 0, 0],
  '-x': [-1, 0, 0],
  '+y': [0, 1, 0],
  '-y': [0, -1, 0],
  '+z': [0, 0, 1],
  '-z': [0, 0, -1],
};

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const vec = (v) => Array.isArray(v) && v.length === 3 && v.every(finite);

/** An agent command's faces ({ facing, within, box }) as an op's `pick`, or
    null: facing a way within so many degrees (20 unless said), in a box in
    the world, or both. */
export function facesPick(o) {
  const facing =
    typeof o?.facing === 'string'
      ? FACINGS[o.facing.trim().toLowerCase()]
      : vec(o?.facing) && o.facing.some((x) => x !== 0)
        ? o.facing.map((x) => Math.min(1e3, Math.max(-1e3, x)))
        : null;
  const box =
    Array.isArray(o?.box) && o.box.length === 2 && o.box.every(vec)
      ? o.box.map((p) => p.map((x) => Math.min(1e4, Math.max(-1e4, x))))
      : null;
  if (!facing && !box) return null;
  return {
    ...(facing
      ? {
          facing: [...facing],
          within: finite(o.within) ? Math.min(90, Math.max(0, o.within)) : 20,
        }
      : {}),
    ...(box ? { box } : {}),
  };
}

/** The agent's rules for editing by hand. */
export const editRules = () =>
  [
    `Edit by hand, free, like Blender's edit mode, for hard-surface work (a box into a little building, a blade's edges bevelled, a handle pushed out of a lid, a window inset in a wall): faces are picked by the way they face in the world, "facing":"${Object.keys(FACINGS).slice(0, 4).join('|')}|+x|-x|+z|-z" or [x,y,z], within "within" degrees (20 if not said), and/or by "box":[[x,y,z],[x,y,z]] their middles are in (world, metres); lengths are metres in the world. A part up to ${EDIT_MOST.toLocaleString('en-US')} triangles; a shape that keeps its settings becomes a plain mesh once edited (say so); a rigged part is edited as it was rigged, new points moving with the bones of the points they came from.`,
    `{"op":"extrude","part":"p3","facing":"up","within":20,"distance":0.3} pushes those faces out that far along the way they face, together, with side faces joining them (negative pushes in: a pocket) · {"op":"inset","part":"p3","facing":"front","thickness":0.05} shrinks each area of them within itself, a rim of new faces around (then extrude the same pick to raise or sink the middle) · {"op":"bevel","part":"p3","box":[[x,y,z],[x,y,z]],"width":0.02,"segments":3} rounds off the edges of the faces picked (segments 1 cuts them flat, up to ${BEVEL_MOST}; it stops short where faces would cross) · {"op":"delete_faces","part":"p3","facing":"down"} takes them out, leaving a hole · {"op":"flip_faces","part":"p3"} turns faces the other way round (picked, or all) when a part shows inside out · {"op":"merge_points","part":"p3","distance":0.0001} makes points closer than that one (a seam split open). The check says how many faces each touched and the triangles after; the next pick reads the shape as it is then (an inset's middle faces the same way as before, so pick it with a box). scene.parts shows editedByHand on a part changed this way.`,
  ].join('\n');
