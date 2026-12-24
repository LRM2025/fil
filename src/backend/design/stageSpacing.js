/* Spacing and grids on the Design tab's stage: a frame's padding and gaps as
   bands with handles to drag, its grid's columns with lines to drag. The
   frame measures itself (bridge.js spacing); these are the sums, in the page's
   px, kept apart so they can be tested. */

/** The bands of a frame's padding, from `s` (bridge.js spacing): [{ key,
    prop, rect, axis, sign }], `sign` which way a drag makes it grow. */
export function paddingBands(s) {
  if (!s) return [];
  const [x, y, w, h] = s.rect;
  const [t, r, b, l] = s.pad;
  return [
    {
      key: 'pad-top',
      prop: 'padding-top',
      axis: 'y',
      sign: 1,
      value: t,
      rect: [x, y, w, t],
    },
    {
      key: 'pad-right',
      prop: 'padding-right',
      axis: 'x',
      sign: -1,
      value: r,
      rect: [x + w - r, y, r, h],
    },
    {
      key: 'pad-bottom',
      prop: 'padding-bottom',
      axis: 'y',
      sign: -1,
      value: b,
      rect: [x, y + h - b, w, b],
    },
    {
      key: 'pad-left',
      prop: 'padding-left',
      axis: 'x',
      sign: 1,
      value: l,
      rect: [x, y, l, h],
    },
  ];
}

/** A padding drag's changes: `prop` to `value`, with Shift its opposite side
    too, with Alt all four. */
export function paddingChange(prop, value, { both = false, all = false } = {}) {
  const px = `${value}px`;
  if (all)
    return {
      'padding-top': px,
      'padding-right': px,
      'padding-bottom': px,
      'padding-left': px,
    };
  if (!both) return { [prop]: px };
  const across = {
    'padding-top': 'padding-bottom',
    'padding-bottom': 'padding-top',
    'padding-left': 'padding-right',
    'padding-right': 'padding-left',
  };
  return { [prop]: px, [across[prop]]: px };
}

/** A px value a drag reaches: whole, never under nothing. */
export const dragged = (from, by) => Math.max(0, Math.round(from + by));

/** Where a column's right edge is, by its tracks (px) and the gap. */
export function trackEdges(x0, tracks, gap) {
  const out = [];
  let at = x0;
  for (let i = 0; i < tracks.length - 1; i++) {
    at += tracks[i];
    out.push({ i, x: at, mid: at + gap / 2 });
    at += gap;
  }
  return out;
}

const fr = (n) => `${Math.round(n * 100) / 100}fr`;
/** Columns `tracks` (px) with the edge after column `i` moved by `by` px, as
    a list of fr: its two sides trade room, at least `least` px each, and
    what they were to the others stays. */
export function resizedTracks(tracks, i, by, least = 24) {
  const a = tracks[i];
  const b = tracks[i + 1];
  if (a == null || b == null) return null;
  const moved = Math.max(least - a, Math.min(b - least, by));
  const next = tracks.map((t, k) =>
    k === i ? a + moved : k === i + 1 ? b - moved : t,
  );
  const unit = Math.min(...next);
  return next.map((t) => fr(t / unit)).join(' ');
}
