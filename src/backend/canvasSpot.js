/* Where each canvas was left in this browser, so it opens there again: the
   point of the canvas at the middle of what showed, and the zoom. Kept as
   a point rather than as the pan, it holds whatever the window's size or
   the panels open beside the canvas when it opens again. */

const KEY = 'fil.canvasSpots';
// The canvases kept, the ones left longest ago forgotten first.
const MAX = 200;

const finite = (s) =>
  !!s &&
  Number.isFinite(s.x) &&
  Number.isFinite(s.y) &&
  Number.isFinite(s.k) &&
  s.k > 0;

/** The spot `view` ({ tx, ty, k }) shows at the middle of `box`, the part
    of the canvas not under a panel: { l, r, w, h }, its left and right
    insets and the canvas's width and height. */
export function spotOf(view, box) {
  const cx = box.l + (box.w - box.l - box.r) / 2,
    cy = box.h / 2;
  return {
    x: Math.round((cx - view.tx) / view.k),
    y: Math.round((cy - view.ty) / view.k),
    k: Math.round(view.k * 1000) / 1000,
  };
}

/** The view showing `spot` at the middle of `box` (spotOf's). */
export function viewOf(spot, box) {
  const cx = box.l + (box.w - box.l - box.r) / 2,
    cy = box.h / 2;
  return { k: spot.k, tx: cx - spot.x * spot.k, ty: cy - spot.y * spot.k };
}

/** Whether any of `rects` ({ x, y, w, h }, in the canvas's space) shows in
    `box` at `view`. */
export function anyInView(rects, view, box) {
  const x0 = (box.l - view.tx) / view.k,
    x1 = (box.w - box.r - view.tx) / view.k,
    y0 = -view.ty / view.k,
    y1 = (box.h - view.ty) / view.k;
  return rects.some(
    (r) => r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0,
  );
}

/** The spots of `storage` (localStorage when it's there). */
export function canvasSpots(storage = () => localStorage, now = Date.now) {
  const all = () => {
    try {
      const v = JSON.parse(storage().getItem(KEY) || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  };
  return {
    /** Canvas `id`'s spot, or null when it's never been left here. */
    get(id) {
      const s = all()[id];
      return finite(s) ? { x: s.x, y: s.y, k: s.k } : null;
    },
    set(id, spot) {
      if (!id || !finite(spot)) return;
      const kept = all();
      kept[id] = { x: spot.x, y: spot.y, k: spot.k, at: now() };
      const ids = Object.keys(kept);
      if (ids.length > MAX)
        for (const old of ids
          .sort((a, b) => (kept[a].at || 0) - (kept[b].at || 0))
          .slice(0, ids.length - MAX))
          delete kept[old];
      try {
        storage().setItem(KEY, JSON.stringify(kept));
      } catch {
        /* Private windows can refuse storage: it opens fitted next time. */
      }
    },
  };
}

export const spots = canvasSpots();
