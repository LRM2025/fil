/* Where the floating bar on the stage goes (FloatBar.jsx), and the
   popovers opened from it (designFields.jsx's Popover, the bar's own). */

// Clear of the layer's name and its rotate handle above it, and of its
// size below it; and of the stage's edges.
const ABOVE = 36;
const BELOW = 32;
const EDGE = 8;

/** The bar, `w` × `h`, by the selection's `box` on a stage `sw` × `sh`
    (stage pixels): over it when there's room, else under it, else at the
    stage's top over it (a layer taller than the view), centred on it and
    kept in the stage. `away` is the side its popovers open on. */
export function barPlace(box, [sw, sh], [w, h]) {
  const up = box.top - ABOVE - h,
    down = box.top + box.height + BELOW;
  const at =
    up >= EDGE
      ? { top: up, away: 'up' }
      : down + h <= sh - EDGE
        ? { top: down, away: 'down' }
        : {
            top: Math.max(EDGE, Math.min(sh - h - EDGE, box.top + EDGE)),
            away: 'down',
          };
  return {
    ...at,
    left: Math.max(
      EDGE,
      Math.min(sw - w - EDGE, box.left + box.width / 2 - w / 2),
    ),
  };
}

/** Where a popover `w` × `h` opened from `anchor` goes by the floating
    bar (`by`, as PopBeside gives it). */
export function placeBy(
  by,
  anchor,
  w,
  h,
  view = { width: innerWidth, height: innerHeight },
) {
  const clampX = (x) => Math.max(8, Math.min(view.width - w - 8, x));
  const clampY = (y) => Math.max(8, Math.min(view.height - h - 8, y));
  if (by.beside) {
    // On the right of the popover it opened from when there's room, else
    // on its left.
    let left = by.beside.right + 8;
    if (left + w > view.width - 8) left = by.beside.left - w - 8;
    return {
      left: left < 8 ? clampX(anchor.left) : left,
      top: clampY(anchor.top - 12),
    };
  }
  // Clear of the selection: on the bar's far side when it fits there,
  // else beside the selection in the stage, else on the bar's near side,
  // over the selection.
  const up = by.bar.top - h - 8,
    down = by.bar.bottom + 8;
  const fitsUp = up >= 8,
    fitsDown = down + h <= view.height - 8;
  if (by.away === 'up' ? fitsUp : fitsDown)
    return { left: clampX(anchor.left - 6), top: by.away === 'up' ? up : down };
  const s = by.sel,
    area = by.area || { left: 0, right: view.width };
  if (s) {
    // Level with the bar or the selection, whichever is higher; under the
    // bar where it would cover the bar's end (a bar wider than the
    // selection).
    const top = (left) =>
      clampY(
        left < by.bar.right + 8 && left + w > by.bar.left - 8
          ? Math.max(by.bar.bottom + 8, s.top)
          : Math.min(by.bar.top, s.top),
      );
    if (s.right + 12 + w <= area.right - 8)
      return { left: s.right + 12, top: top(s.right + 12) };
    if (s.left - 12 - w >= area.left + 8)
      return { left: s.left - 12 - w, top: top(s.left - 12 - w) };
  }
  const top =
    by.away === 'up'
      ? fitsDown
        ? down
        : clampY(up)
      : fitsUp
        ? up
        : clampY(down);
  return { left: clampX(anchor.left - 6), top };
}
