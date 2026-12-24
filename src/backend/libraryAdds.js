/* Library items going onto a canvas. The library is browsed outside a canvas,
   so an item to add waits here until the canvas it's for opens (WorkspaceCanvas
   takes them), and lands as a pasted link would: a page as a Clone (its HTML,
   to edit); a picture, a video or a GLB as its file; an icon as an SVG file. */

const waiting = [];
const told = new Set();

/** Puts `add` (addOf's) on the canvas that opens next. */
export function queueCanvasAdd(add) {
  if (!add) return;
  waiting.push(add);
  told.forEach((fn) => fn());
}
/** The adds waiting, taken (each is added once). */
export const takeCanvasAdds = () => waiting.splice(0, waiting.length);
/** `fn` runs when an add starts waiting; returns a stop. */
export function onCanvasAdds(fn) {
  told.add(fn);
  return () => told.delete(fn);
}
