/* Big canvases draw only what's near the view. A board of a thousand
   nodes is tens of thousands of elements, and every one of them is styled
   again, laid out and kept in memory whether it's seen or not; a picture
   that hasn't loaded (lazily, so never, off screen) pulses on and on. Past
   CULL_FROM nodes, the canvas draws the nodes and links in an area around
   the view, and the rest wait, off the page, until the view comes near.

   The area moves in steps, not with every frame: the view's centre in a
   grid of eighths of a view, at a zoom in steps of a quarter octave.
   Panning inside a step changes nothing, so the canvas only adds and drops
   nodes every eighth of a view or so, a few dozen at a time (a quarter
   view's worth at once held a pan for up to a tenth of a second), and
   what's around the view is drawn before it comes in. A smaller canvas
   draws everything, as it always has. */

// Fewer nodes than this: everything is drawn.
export const CULL_FROM = 200;
// Zoomed out to this or less, a node's scrolling parts (a note's preview, a
// long prompt) scroll only while it's pointed at, picked or typed in
// (.cv-far in workspace.css). Each part that can scroll is a layer of its
// own for the graphics card, and so is whatever is drawn over one: a board
// of notes and prompts far out had about 150, sorted again on every frame
// of a pan.
export const FAR_K = 0.5;
// The area reaches this many views (at the step's zoom) from its middle:
// the view itself at the farthest it can be from it, and some more.
const REACH = 0.8;
// Steps across a view.
const CELLS = 8;
// A node not measured yet is taken to be this tall, so a long one isn't
// left out while part of it shows.
const TALL = 1200;

const step = (k) => Math.round(Math.log2(k) * 4);

/** The step the view at `v` ({ tx, ty, k }) is in, on a host `w` × `h`:
    the same string for every view the same area covers. */
export function cullStep(v, w, h) {
  if (!w || !h || !v.k) return '';
  const z = step(v.k),
    k = 2 ** (z / 4);
  const cw = w / k / CELLS,
    ch = h / k / CELLS;
  const cx = (w / 2 - v.tx) / v.k,
    cy = (h / 2 - v.ty) / v.k;
  return `${z}:${Math.floor(cx / cw)}:${Math.floor(cy / ch)}:${w}:${h}`;
}

/** The area (world units, { x0, y0, x1, y1 }) drawn for step `s`. */
export function cullArea(s) {
  const [z, i, j, w, h] = s.split(':').map(Number);
  const k = 2 ** (z / 4);
  const vw = w / k,
    vh = h / k;
  const cx = (i + 0.5) * (vw / CELLS),
    cy = (j + 0.5) * (vh / CELLS);
  return {
    x0: cx - vw * REACH,
    y0: cy - vh * REACH,
    x1: cx + vw * REACH,
    y1: cy + vh * REACH,
  };
}

/** Both areas and what's between them: the view on its way from one to
    the other (a glide). */
export const spanOf = (a, b) =>
  a && b
    ? {
        x0: Math.min(a.x0, b.x0),
        y0: Math.min(a.y0, b.y0),
        x1: Math.max(a.x1, b.x1),
        y1: Math.max(a.y1, b.y1),
      }
    : a || b;

/** Whether a node at (x, y), `w` wide and `h` tall (null: not measured),
    reaches into area `a`. */
export const nearArea = (a, x, y, w, h) =>
  x <= a.x1 && x + w >= a.x0 && y <= a.y1 && y + (h ?? TALL) >= a.y0;

/** Whether a link from (x1, y1) to (x2, y2) may cross area `a`: its box,
    with room for the curve. */
export function linkNear(a, x1, y1, x2, y2) {
  const bend = Math.abs(x2 - x1) / 2 + 80;
  return (
    Math.min(x1, x2) - bend <= a.x1 &&
    Math.max(x1, x2) + bend >= a.x0 &&
    Math.min(y1, y2) - 80 <= a.y1 &&
    Math.max(y1, y2) + 80 >= a.y0
  );
}
