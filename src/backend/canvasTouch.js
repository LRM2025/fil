/* Two fingers on the canvas (WorkspaceCanvas's pinch): it zooms by how far
   apart they've moved and goes with them, the point of the board that was
   between them staying between them. `box` is the canvas's place on the
   page ({ left, top }); a view is { k, tx, ty }, as the canvas keeps it. */

export const PINCH_MIN = 0.2;
export const PINCH_MAX = 3;

/** The two fingers' midpoint and how far apart they are. */
export const spanOf = ([a, b]) => [
  (a[0] + b[0]) / 2,
  (a[1] + b[1]) / 2,
  Math.hypot(a[0] - b[0], a[1] - b[1]),
];

/** What a pinch holds from its start: the scale, the fingers' distance and
    the board's point between them. */
export function pinchFrom(view, fingers, box) {
  const [mx, my, d] = spanOf(fingers);
  return {
    k: view.k,
    d: Math.max(d, 1),
    wx: (mx - box.left - view.tx) / view.k,
    wy: (my - box.top - view.ty) / view.k,
  };
}

/** The view for the fingers where they are now. */
export function pinchView(pinch, fingers, box) {
  const [mx, my, d] = spanOf(fingers);
  const k = Math.min(PINCH_MAX, Math.max(PINCH_MIN, (pinch.k * d) / pinch.d));
  return {
    k,
    tx: mx - box.left - pinch.wx * k,
    ty: my - box.top - pinch.wy * k,
  };
}

/* One finger on a node (WorkspaceCanvas onPointerDown). On a node that
   isn't picked it moves the canvas wherever it lands, on its text, its
   buttons and its previews alike (a tap still picks the node and presses
   the button), except on the parts below, which need the finger's own
   travel. Once the node is picked its contents take the finger: text is
   selected, a long document or chat scrolls, a page that's in use gets the
   touch. */
export const TOUCH_KEEPS =
  'input,textarea,select,[contenteditable],.port,[data-rz],[role=slider],video[controls],audio,model-viewer,iframe';

/** Whether a finger down on `target`, in a node that is or isn't picked,
    moves the canvas. */
export const fingerPans = (target, picked) =>
  !picked && !target.closest(TOUCH_KEEPS);

/** The scrolling area a finger is in, from `target` up to (not including)
    `stop`: one with more to show than fits, scrolling up and down. A
    picked node's own scroll takes the finger there, so the node stays put.
    `styleOf` is getComputedStyle. */
export function scrollerOf(target, stop, styleOf) {
  for (let el = target; el && el !== stop; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1) continue;
    const y = styleOf(el).overflowY;
    if (y === 'auto' || y === 'scroll') return el;
  }
  return null;
}

/** Whether the canvas has the fingers (one moving it or something on it,
    or two pinching), so nothing under them may scroll: `drag` is the
    canvas's drag under way. */
export const canvasHasTouch = (drag, pinching) => !!pinching || !!drag;

/* Hover follows the pointer, never the board moving under it. A pinch, or a
   finger moving the canvas or a node, slides things under a pointer that
   stays where it is (a mouse resting beside a laptop's touchscreen, an
   iPad's trackpad pointer), and the browser tells what comes under it that
   the pointer entered, and what slides away that it left. A video tile
   plays while it's hovered (media.jsx VideoTile), so a pinch started or
   stopped the video it went over. From the moment fingers move something
   on the canvas until a pointer moves, presses or scrolls, those hover
   events don't reach what's on it. A finger's own come and go passes, and
   so does a tap's: its finger landing lets them through again, so a tap
   still plays a video as it did.
   CSS hover is the browser's own, so while hover holds, the canvas wears
   the HOVER_STILL attribute (not a class: React sets the canvas's when a
   drag ends): Mobile Safari leaves :hover on whatever is under a finger
   when it lifts after moving the canvas (the canvas holds that finger). */
export const HOVER_STILL = 'data-hover-still';
export const HOVER_EVENTS = [
  'mouseover',
  'mouseout',
  'mouseenter',
  'mouseleave',
  'pointerover',
  'pointerout',
  'pointerenter',
  'pointerleave',
];

/** Keeps hover where it was on `host` from `hold()` until a pointer
    moves, presses or scrolls anywhere on the page; `stop()` takes its
    listeners off. */
export function hoverStays(host) {
  const win = host.ownerDocument.defaultView;
  // (Kept across a new one for the same canvas: the canvas makes one again
  // when a drag ends, as the finger lifts.)
  let still = !!host.hasAttribute?.(HOVER_STILL);
  const mark = (on) => {
    still = on;
    host.toggleAttribute?.(HOVER_STILL, on);
  };
  const keep = (e) => {
    if (still && e.pointerType !== 'touch') e.stopPropagation();
  };
  const moved = (e) => {
    if (still && (e.type !== 'pointermove' || e.pointerType !== 'touch'))
      mark(false);
  };
  const wake = ['pointerdown', 'pointermove', 'wheel'];
  for (const t of HOVER_EVENTS) host.addEventListener(t, keep, true);
  for (const t of wake)
    win.addEventListener(t, moved, { capture: true, passive: true });
  return {
    hold: () => {
      if (!still) mark(true);
    },
    stop: () => {
      for (const t of HOVER_EVENTS) host.removeEventListener(t, keep, true);
      for (const t of wake)
        win.removeEventListener(t, moved, { capture: true });
    },
  };
}

/* One finger held still on a node opens its menu, as a right-click does:
   Duplicate, Delete and the rest without the properties sheet. It's a
   hold when the finger stays within HOLD_SLOP of where it landed for
   HOLD_MS, as a phone's own long press. */
export const HOLD_MS = 500;
export const HOLD_SLOP = 8;

/** Whether a finger held on `target` opens a menu: on a node, or a
    section's title, but not on the parts that keep the finger
    (TOUCH_KEEPS), nor on a picked node's text, where a long press selects
    words. `picked`: whether the node under it is picked. */
export function holdsMenu(target, picked) {
  if (target.closest(TOUCH_KEEPS)) return false;
  if (target.closest('.node'))
    return !(picked && target.closest('[data-select]'));
  return !!target.closest('[data-sgrip]');
}

/** Where a menu opened by a held finger goes: an anchor the height of a
    fingertip around (`x`, `y`), so the menu opens below the finger (or
    above it, near the bottom), never under it. */
export const fingerAnchor = (x, y, r = 28) => ({
  getBoundingClientRect: () => ({
    left: x,
    right: x,
    top: y - r,
    bottom: y + r,
    width: 0,
    height: 2 * r,
  }),
});
