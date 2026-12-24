import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

/* Live tiles: how many pages, 3D models and videos run at once. Each tile
   that would run something (a page in its frame, a turning model, a video
   ready to play) asks here first, and shows its picture until it's let:
   a page's still (pageThumbs.js), a model's thumbnail, a video's poster.
   Once the view settles, the tiles on screen and big enough to be seen are
   let run, the largest first and those of a selected node before any, up
   to a few of each kind. The rest, off screen, too small to read or past
   the limit, show their pictures and run nothing, so a canvas full of
   sites, models and clips stays as quick as one with a handful. A tile
   already running keeps its place over one a little larger, so nothing
   flickers between the two. Full views and edits don't ask: they always
   run. */

// The most of each kind that run at once. A page can be a whole WebGL
// scene drawn at 1280 px, so fewer of those; a phone or a small laptop
// (little memory, few cores) runs half as many.
const LEAN =
  typeof navigator !== 'undefined' &&
  ((navigator.deviceMemory || 8) <= 4 ||
    (navigator.hardwareConcurrency || 8) <= 4);
// A Custom node's page (CustomNode.jsx) is a small tool, drawn at its own
// size, so more of those; a Lottie animation (LottieView.jsx) is vector
// shapes drawn in the page, lighter still. A Rive animation (RiveView.jsx)
// is drawn by its runtime into a canvas of its own each frame.
const CAP = LEAN
  ? { page: 2, model: 3, video: 4, node: 4, lottie: 6, rive: 4 }
  : { page: 4, model: 6, video: 8, node: 8, lottie: 12, rive: 8 };
// Narrower than this on screen (CSS px), a tile with a picture shows it: a
// page scaled down this far can't be read, and a model or a clip is a
// thumbnail anyway. One running already stops a little below it. A tile
// without a picture yet runs at any size (a model's first view saves its
// thumbnail).
const MIN = {
  page: 180,
  model: 96,
  video: 96,
  node: 120,
  lottie: 64,
  rive: 64,
};
const KEEP = 0.8;
// How much larger a tile must be to take a running one's place.
const HOLD = 1.3;
// Quiet time after the view moves before tiles are weighed again, and the
// wait for tiles that just arrived (a render's worth, together).
const SETTLE = 220,
  SOON = 40;

const tiles = new Set();
let timer = 0,
  due = 0,
  watching = false,
  ro = null;

/** Weighs the tiles again once the view has been still for `wait` ms. The
    canvas calls it as it pans and zooms. */
export function nudgeLive(wait = SETTLE) {
  const at = performance.now() + wait;
  // A weighing due sooner covers a quick one; the view moving again puts it
  // off until it settles.
  if (timer && wait < SETTLE && due <= at) return;
  clearTimeout(timer);
  due = at;
  timer = setTimeout(weigh, wait);
}

function watch() {
  if (watching) return;
  watching = true;
  const later = () => nudgeLive();
  addEventListener('resize', later);
  // Any list scrolling (the library, a chat) moves its tiles.
  addEventListener('scroll', later, { capture: true, passive: true });
  // A tile resized, or shown again in a pane that was hidden.
  ro = new ResizeObserver(() => nudgeLive(SOON));
}

// Held (a page being made into a video, MotionExport.jsx): every tile shows
// its picture and runs nothing, and a full view's page stands still and
// shows what's being recorded instead (PagePreview), so the export has the
// graphics card to itself. A WebGL page playing in the full view as it's
// recorded made the export about twice as long.
const holds = new Set();
const heldSubs = new Set();
let shown = null; // the latest frame recorded (an ImageBitmap), or null
const tell = () => heldSubs.forEach((f) => f());
/** Holds every live tile (and a full view's page) still until the
    returned function is called. */
export function holdLive() {
  const key = {};
  holds.add(key);
  tell();
  nudgeLive(SOON);
  return () => {
    if (!holds.delete(key)) return;
    if (!holds.size) setHeldPicture(null);
    tell();
    nudgeLive(SOON);
  };
}
/** What a held full view shows: a frame being recorded (an ImageBitmap,
    let go when the next comes), or null. */
export function setHeldPicture(bmp) {
  if (shown === bmp) return;
  shown?.close?.();
  shown = holds.size ? bmp : null;
  if (!shown) bmp?.close?.();
  tell();
}
const subscribeHeld = (f) => {
  heldSubs.add(f);
  return () => heldSubs.delete(f);
};
// Whether tiles are held, and the frame being recorded.
let heldNow = { held: false, picture: null };
const heldSnap = () => {
  if (heldNow.held !== holds.size > 0 || heldNow.picture !== shown)
    heldNow = { held: holds.size > 0, picture: shown };
  return heldNow;
};
const NOT_HELD = { held: false, picture: null };
const noSub = () => () => {};
const notHeld = () => NOT_HELD;
/** { held, picture } where `on` (a full view's page), so tiles don't
    listen. */
export function useLiveHeld(on = true) {
  return useSyncExternalStore(
    on ? subscribeHeld : noSub,
    on ? heldSnap : notHeld,
    on ? heldSnap : notHeld,
  );
}
function weigh() {
  timer = 0;
  if (holds.size) {
    for (const t of tiles) give(t, false);
    return;
  }
  const vw = innerWidth,
    vh = innerHeight;
  const roots = new Map();
  const want = [];
  for (const t of tiles) {
    if (!t.on || !t.el?.isConnected) continue;
    const r = t.el.getBoundingClientRect();
    // On screen: inside the window and the canvas (or list) it's in.
    let x0 = 0,
      y0 = 0,
      x1 = vw,
      y1 = vh;
    const root = t.el.closest('[data-live-root]');
    if (root) {
      let q = roots.get(root);
      if (!q) roots.set(root, (q = root.getBoundingClientRect()));
      x0 = Math.max(x0, q.left);
      y0 = Math.max(y0, q.top);
      x1 = Math.min(x1, q.right);
      y1 = Math.min(y1, q.bottom);
    }
    const w = Math.min(r.right, x1) - Math.max(r.left, x0),
      h = Math.min(r.bottom, y1) - Math.max(r.top, y0);
    const small = t.pictured && r.width < MIN[t.kind] * (t.live ? KEEP : 1);
    if (w <= 0 || h <= 0 || small) {
      give(t, false);
      continue;
    }
    const first = !!t.el.closest('.node.sel');
    want.push({ t, score: w * h * (t.live ? HOLD : 1) + (first ? 1e9 : 0) });
  }
  want.sort((a, b) => b.score - a.score);
  const used = {};
  for (const { t } of want) {
    used[t.kind] = (used[t.kind] || 0) + 1;
    give(t, used[t.kind] <= CAP[t.kind]);
  }
}

function give(t, live) {
  if (t.live === live) return;
  t.live = live;
  t.set(live);
}

/** Whether a tile of `kind` ('page', 'model', 'video', 'node', 'lottie' or 'rive') may run now, and
    the ref for the element it shows (its picture or the live thing; both
    fill the tile). With `on` false it doesn't ask and always runs;
    `pictured` says it has a picture to show meanwhile. */
export function useLive(kind, on = true, pictured = true) {
  const [live, setLive] = useState(false);
  const tile = useRef(null);
  if (!tile.current)
    tile.current = { el: null, kind, on, live: false, set: setLive };
  const t = tile.current;
  t.kind = kind;
  t.pictured = pictured;
  const ref = useCallback(
    (el) => {
      if (el === t.el) return;
      if (t.el) ro?.unobserve(t.el);
      t.el = el;
      if (el) {
        watch();
        tiles.add(t);
        ro.observe(el);
      } else tiles.delete(t);
      nudgeLive(SOON);
    },
    [t],
  );
  useEffect(() => {
    t.on = on;
    // Not asking any more: it gives back its place.
    if (!on && t.live) {
      t.live = false;
      setLive(false);
    }
    nudgeLive(SOON);
  }, [t, on]);
  return [!on || live, ref];
}
