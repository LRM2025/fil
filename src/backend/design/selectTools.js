/* Selecting and directly editing layers on the Design tab's stage, as
   Figma and Framer do it: the rules that need no page, so they're tested
   on their own (DesignEditor uses them).
   - A press only becomes a drag past a few screen pixels: a click on a
     resize handle, or a double-click on the text it edits, changes nothing.
   - A layer too small on screen for its handles keeps its middle for moving
     it: the handles that would cover it aren't drawn, and a press inside it
     on one that is drawn moves it.
   - A marquee selects the layers it touches: of everything under it, the
     top-level children of the deepest layer holding them all. */

/** How far (screen px) a press moves before it's a drag. */
export const DRAG_MIN = 3;
/** Under this many screen px in an axis, a layer is too small for that
    axis's middle handles. */
export const SMALL = 24;
export const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

/** Whether the pointer at `ev` is a drag away from press `t` ({ x0, y0 }). */
export const movedFar = (t, ev, min = DRAG_MIN) =>
  !!t && !!ev && Math.hypot(ev.clientX - t.x0, ev.clientY - t.y0) >= min;

/** Which of a layer's sides a resize from box `r0` to `r` ([x, y, w, h])
    really changed: only those are written. */
export const resizedAxes = (r0, r) => ({
  w: !!r0 && !!r && Math.abs(r[2] - r0[2]) >= 0.5,
  h: !!r0 && !!r && Math.abs(r[3] - r0[3]) >= 0.5,
});

/** The handles drawn on a layer `w` × `h` screen px. One too short for
    them keeps just its left and right ones, at its ends (the others would
    pile up over its middle); one too narrow, its top and bottom ones; one
    small both ways, its corners. */
export function handlesFor(w, h, small = SMALL) {
  const short = h < small,
    narrow = w < small;
  if (short && narrow) return ['ne', 'nw', 'se', 'sw'];
  if (short) return ['e', 'w'];
  if (narrow) return ['n', 's'];
  return HANDLES.slice();
}

/** Whether a press at point `p` on handle `k` of layer box `r` (both in
    the frame's px, `z` its zoom) is a press on the layer itself, to move
    it: it's inside the layer, and the layer is too small on screen in an
    axis that handle resizes. */
export function pressMoves(r, p, k, z = 1, small = SMALL) {
  if (!r || !p) return false;
  const inside =
    p[0] > r[0] && p[0] < r[0] + r[2] && p[1] > r[1] && p[1] < r[1] + r[3];
  if (!inside) return false;
  return (
    (/[ns]/.test(k) && r[3] * z < small) || (/[ew]/.test(k) && r[2] * z < small)
  );
}

/** The box `b` clipped to `to`, or null where they don't meet. */
export function clipBox(b, to) {
  const x0 = Math.max(b[0], to[0]),
    y0 = Math.max(b[1], to[1]);
  const x1 = Math.min(b[0] + b[2], to[0] + to[2]),
    y1 = Math.min(b[1] + b[3], to[1] + to[3]);
  return x1 >= x0 && y1 >= y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/** What a marquee over a page selects, as Figma's does: of the layers it
    touches (`touched`, ids in page order, never the page itself), the
    deepest layer holding all of them; its children that are touched or
    hold a touched layer. One layer touched alone is itself. `parentOf(id)`
    is a layer's parent's id (null above the page). */
export function marqueePick(touched, parentOf) {
  const set = new Set(touched);
  if (!set.size) return [];
  const up = (id) => {
    const out = [];
    for (let p = parentOf(id); p != null; p = parentOf(p)) out.push(p);
    return out;
  };
  const chains = new Map(touched.map((id) => [id, up(id)]));
  // Leaves: touched layers holding no other touched layer.
  const holds = new Set();
  for (const id of touched)
    for (const a of chains.get(id)) if (set.has(a)) holds.add(a);
  const leaves = touched.filter((id) => !holds.has(id));
  if (!leaves.length) return [];
  if (leaves.length === 1) return leaves;
  // The deepest layer holding them all.
  const first = chains.get(leaves[0]);
  const common = first.find((a) =>
    leaves.every((l) => chains.get(l).includes(a)),
  );
  if (common == null) return leaves;
  // Each leaf's way up to it: the child of `common` it's in.
  const out = [];
  for (const l of leaves) {
    const chain = [l, ...chains.get(l)];
    const i = chain.indexOf(common);
    const kid = i > 0 ? chain[i - 1] : null;
    if (kid != null && !out.includes(kid)) out.push(kid);
  }
  return out;
}
