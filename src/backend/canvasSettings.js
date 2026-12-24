/* A canvas's look, saved with it (canvases.settings): the background pattern
   and tint, how links are drawn, and whether dragged nodes snap to the grid.
   The values match the column's check in server/db/schema.sql. */

export const BACKGROUNDS = ['dots', 'lines', 'plain'];
export const LINK_STYLES = ['curved', 'straight', 'angled'];
// Mixed into the canvas's own surface colour, so each works in light and dark.
export const TINTS = {
  slate: '#64748b',
  blue: '#3b82f6',
  violet: '#8b5cf6',
  green: '#22c55e',
  amber: '#f59e0b',
  rose: '#f43f5e',
};

/** A canvas's settings with the defaults filled in; unknown values are ignored. */
export function canvasLook(canvas) {
  const s = canvas?.settings || {};
  return {
    bg: BACKGROUNDS.includes(s.bg) ? s.bg : 'dots',
    color: Object.hasOwn(TINTS, s.color ?? '') ? s.color : null,
    links: LINK_STYLES.includes(s.links) ? s.links : 'curved',
    snap: s.snap !== false,
  };
}

const f = (v) => v.toFixed(1);

/** The SVG path of a link from an output port `a` to an input port `b`.
    Curved and straight links are one cubic, which noodles.js bends under
    the cursor; angled ones aren't, so they stay put. */
export function linkPath(a, b, style = 'curved') {
  if (style === 'angled') {
    // Out to halfway, across, and in, with rounded corners.
    const mx = (a[0] + b[0]) / 2,
      dy = b[1] - a[1],
      r = Math.min(12, Math.abs(dy) / 2, Math.abs(mx - a[0]));
    if (r < 1) return `M${f(a[0])} ${f(a[1])}H${f(mx)}V${f(b[1])}H${f(b[0])}`;
    const sx = Math.sign(mx - a[0]),
      sy = Math.sign(dy);
    return (
      `M${f(a[0])} ${f(a[1])}H${f(mx - sx * r)}` +
      `Q${f(mx)} ${f(a[1])} ${f(mx)} ${f(a[1] + sy * r)}V${f(b[1] - sy * r)}` +
      `Q${f(mx)} ${f(b[1])} ${f(mx + sx * r)} ${f(b[1])}H${f(b[0])}`
    );
  }
  let c1, c2;
  if (style === 'straight') {
    // Control points on the line, a third of the way in from each end.
    const tx = (b[0] - a[0]) / 3,
      ty = (b[1] - a[1]) / 3;
    c1 = [a[0] + tx, a[1] + ty];
    c2 = [b[0] - tx, b[1] - ty];
  } else {
    const dx = Math.max(48, Math.abs(b[0] - a[0]) * 0.5);
    c1 = [a[0] + dx, a[1]];
    c2 = [b[0] - dx, b[1]];
  }
  return `M${f(a[0])} ${f(a[1])}C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(b[0])} ${f(b[1])}`;
}
