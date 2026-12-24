/* Edge light follows the pointer: the hovered surface's border brightens
   only near the cursor (see "Edge light" in workspace.css). One listener
   for the document hands the cursor's position, relative to the surface,
   to its --mx and --my, once a frame. */
export const EDGE = [
  '.composer',
  '.lv-sug',
  '.lv-cmp-opts button.chip',
  '.model-sel',
  '.lv-set-card',
  '.menu',
  'input.input',
  'textarea.input',
].join(',');

/** Starts following the pointer; returns a function that stops. */
export function followEdges(root = document) {
  let frame = 0,
    last = null;
  const place = () => {
    frame = 0;
    if (!last?.target?.closest) return;
    // A canvas or project card lights its picture wherever it's hovered.
    const card = last.target.closest('.lv-ccard-a');
    const el =
      last.target.closest(EDGE) ||
      card?.querySelector(':scope > :is(.lv-thumb, .lv-pcover)');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${Math.round(last.clientX - r.left)}px`);
    el.style.setProperty('--my', `${Math.round(last.clientY - r.top)}px`);
  };
  const move = (e) => {
    last = e;
    frame ||= requestAnimationFrame(place);
  };
  root.addEventListener('pointermove', move, { passive: true });
  return () => {
    root.removeEventListener('pointermove', move);
    cancelAnimationFrame(frame);
  };
}
