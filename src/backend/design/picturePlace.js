/* What a page's picture keeps in frame when its box crops it (the Design
   tab's Image section): the part of the picture a box shows at
   `object-fit: cover`, and where `object-position` puts that part. Written
   as percents, as CSS reads them: X% lines up the picture's X% with the
   box's, so 0% shows its left edge and 100% its right. */

const WORDS = { left: 0, top: 0, center: 50, right: 100, bottom: 100 };

/** A computed or written `object-position` as { x, y } percents; 50 for
    what can't be read as one (a length, a calc()). */
export function parsePlace(value) {
  const parts = String(value || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const one = (p) => {
    if (p in WORDS) return WORDS[p];
    const m = /^(-?[\d.]+)%$/.exec(p);
    return m ? Math.min(100, Math.max(0, parseFloat(m[1]))) : 50;
  };
  if (!parts.length) return { x: 50, y: 50 };
  // A lone word or value: the other axis is centred, as in CSS.
  if (parts.length === 1)
    return parts[0] === 'top' || parts[0] === 'bottom'
      ? { x: 50, y: one(parts[0]) }
      : { x: one(parts[0]), y: 50 };
  // "top left" reads the same as "left top".
  if (
    parts[0] === 'top' ||
    parts[0] === 'bottom' ||
    parts[1] === 'left' ||
    parts[1] === 'right'
  )
    return { x: one(parts[1]), y: one(parts[0]) };
  return { x: one(parts[0]), y: one(parts[1]) };
}

/** It, as CSS writes it. */
export const placeValue = ({ x, y }) => `${Math.round(x)}% ${Math.round(y)}%`;

/** How much of a picture sized `natural` ([w, h]) a box sized `box` ([w, h])
    shows at cover: { w, h }, each a share of the picture's own (1 when none
    of that side is cut). Null without both sizes. */
export function cropWindow(natural, box) {
  const [nw, nh] = natural || [];
  const [bw, bh] = box || [];
  if (!(nw > 0 && nh > 0 && bw > 0 && bh > 0)) return null;
  const picture = nw / nh,
    frame = bw / bh;
  return picture > frame
    ? { w: frame / picture, h: 1 }
    : { w: 1, h: picture / frame };
}

// A side cut by less than this reads as whole: rounding, not a crop.
const WHOLE = 0.995;
/** Whether a side's cut at all, or the box shows the picture whole. */
export const cropsAcross = (win) => !!win && win.w < WHOLE;
export const cropsDown = (win) => !!win && win.h < WHOLE;
export const cropsAtAll = (win) => cropsAcross(win) || cropsDown(win);

/** Where that part sits on the picture at place `at`: { left, top, width,
    height }, each a share of the picture. */
export const windowRect = (win, at) => ({
  left: ((1 - win.w) * at.x) / 100,
  top: ((1 - win.h) * at.y) / 100,
  width: win.w,
  height: win.h,
});

/** The place that centres the window on (`cx`, `cy`), shares of the picture,
    in whole percents; a side that isn't cut keeps `at`'s. */
export function placeAt(win, cx, cy, at = { x: 50, y: 50 }) {
  const side = (cut, size, c, was) => {
    if (!cut) return was;
    return Math.round(
      Math.min(100, Math.max(0, ((c - size / 2) / (1 - size)) * 100)),
    );
  };
  return {
    x: side(cropsAcross(win), win.w, cx, at.x),
    y: side(cropsDown(win), win.h, cy, at.y),
  };
}
