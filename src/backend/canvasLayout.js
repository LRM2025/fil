/* Where the canvas puts new nodes: in a free spot near where they're made,
   or inserted into a flow with what's in the way moved aside. Rects are
   { id, x, y, w, h } in canvas px. */

// A node's title sits this far above it, so nodes this close still touch.
const TITLE = 24;

/** True when `a` and `b` share a row: they overlap vertically, titles included. */
const sharesRow = (a, b) => a.y < b.y + b.h + TITLE && a.y + a.h + TITLE > b.y;

/** A column `w` wide and `h` tall inserted in front of `target`, fed by
    the references in `left` (all to its left, and never moved): in the gap
    after them, centred when it's wide and clear; otherwise right after them,
    or in the target's place when there are none. What's in the way moves
    right by `dx` so the column has `gap` after it: every node the column
    would cover, the target, anything beside those on their row further
    right, and everything downstream of them. Returns { x, dx, moving }. */
export function insertColumn({
  nodes,
  edges,
  target,
  left = [],
  w,
  h,
  gap,
  grid = 24,
}) {
  const snap = (v) => Math.ceil(v / grid) * grid;
  const stay = new Set(left.map((r) => r.id));
  const others = nodes.filter((n) => n.id !== target.id && !stay.has(n.id));
  // The nodes a column at `cx` would cover, or come closer than `gap` to.
  const column = (cx) => ({ x: cx, y: target.y, w, h });
  const covered = (cx) =>
    others.filter(
      (n) => n.x < cx + w + gap && n.x + n.w > cx && sharesRow(n, column(cx)),
    );
  const from = left.length ? Math.max(...left.map((r) => r.x + r.w)) : null;
  let x = from == null ? target.x : snap(from + gap);
  if (from != null && target.x - from >= w + gap * 2) {
    const mid = snap(from + (target.x - from - w) / 2);
    if (!covered(mid).length) x = mid;
  }
  // The target and what the column covers, then what's beside them on
  // their rows, further right.
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seeds = [target, ...covered(x)];
  const moving = new Map();
  const stack = [...seeds];
  while (stack.length) {
    const n = stack.pop();
    if (moving.has(n.id)) continue;
    moving.set(n.id, n);
    for (const m of others)
      if (!moving.has(m.id) && m.x >= n.x && sharesRow(m, n)) stack.push(m);
  }
  const dx = snap(
    Math.max(0, x + w + gap - Math.min(...seeds.map((n) => n.x))),
  );
  if (!dx) return { x, dx: 0, moving: [] };
  // Downstream of them comes along, so each flow keeps its shape.
  const down = [...moving.keys()];
  while (down.length) {
    const id = down.pop();
    for (const e of edges) {
      if (e.from !== id || moving.has(e.to) || stay.has(e.to)) continue;
      const n = byId.get(e.to);
      if (!n) continue;
      moving.set(n.id, n);
      down.push(n.id);
    }
  }
  return { x, dx, moving: [...moving.keys()] };
}

/** Whether a `w` × `h` node at (x, y) keeps clear of every rect in `rects`,
    with room for the titles above them and a margin between. */
export const clearOf = (rects, x, y, w, h) =>
  !rects.some(
    (r) =>
      x < r.x + r.w + 28 &&
      x + w + 28 > r.x &&
      y - 26 < r.y + r.h + 28 &&
      y + h + 28 > r.y - 26,
  );

/** A spot for a `w` × `h` node right beside box `b` ({ x, y, r, b }), `gap`
    from it and clear of `rects`: on its right when there's room, else the
    nearest free spot on any side, on a crowded canvas too. */
export function findBeside(rects, b, w, h, gap = 72, grid = 24) {
  const free = (x, y) => clearOf(rects, x, y, w, h);
  // Ever further out, each side's row from its middle both ways.
  for (let d = 0; d <= 12000; d += grid) {
    for (let t = 0; t <= d; t += grid)
      for (const s of t ? [t, -t] : [0]) {
        const spots = [
          [b.r + gap + d, b.y + s],
          [b.x + s, b.b + gap + d],
          [b.x - gap - w - d, b.y + s],
          [b.x + s, b.y - gap - h - d],
        ];
        for (const [x, y] of spots) if (free(x, y)) return [x, y];
      }
  }
  return findSpot(rects, b.r + gap, b.y, w, h, 'right', grid);
}

/** A spot for a `w` × `h` node near (x, y), clear of every rect in `rects`.
    With `dir` 'right' (a node beside its source, at x), the nearest empty
    space on the right: level with the source, else slid down, else up,
    while it still sits beside it, and at worst further right. Any other
    `dir` (`true` is down) looks straight below; otherwise the nearest ring.
    When all of that is taken (a crowded canvas), further along past
    everything in the way: down a column, else right along the row. Never
    on top of a node. */
export function findSpot(rects, x, y, w, h, dir, grid = 24) {
  const free = (cx, cy) => clearOf(rects, cx, cy, w, h);
  if (dir === 'right') {
    let best = null;
    // Moving right costs twice a slide, and sliding up a little more
    // than down.
    for (let dx = 0; dx <= 2400 && !(best && dx * 2 > best.cost); dx += grid)
      for (let dy = -h; dy <= h; dy += grid) {
        const cost = dx * 2 + Math.abs(dy) * (dy < 0 ? 1.2 : 1);
        if ((!best || cost < best.cost) && free(x + dx, y + dy))
          best = { cost, at: [x + dx, y + dy] };
      }
    if (best) return best.at;
  }
  if (dir)
    for (let dy = 0; dy <= 1400; dy += 40)
      if (free(x, y + dy)) return [x, y + dy];
  if (free(x, y)) return [x, y];
  for (let ring = 1; ring < 14; ring++)
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2,
        cx = x + Math.cos(ang) * ring * 80,
        cy = y + Math.sin(ang) * ring * 80;
      if (free(cx, cy)) return [cx, cy];
    }
  // Past the last thing in the way, the column or row is always clear.
  const down = !!dir && dir !== 'right';
  const start = down ? y : x;
  const end = Math.max(
    start,
    ...rects.map((r) => (down ? r.y + r.h + 54 : r.x + r.w + 28)),
  );
  for (let at = start; at < end; at += grid) {
    const spot = down ? [x, at] : [at, y];
    if (free(...spot)) return spot;
  }
  return down ? [x, end] : [end, y];
}
