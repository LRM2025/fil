/* Lining several layers up, as Figma does it (the Design tab's Position
   section): each takes boxes { id, x, y, w, h } and gives how far each layer
   moves, by id, as { dx, dy }. Pure, so they're tested on their own. */

/** Moves to line `boxes` up along the edge or centre `dir` ('l', 'c', 'r',
    't', 'm' or 'b') of the box around them all. */
export function alignBoxes(boxes, dir) {
  if (boxes.length < 2) return {};
  const left = Math.min(...boxes.map((b) => b.x)),
    right = Math.max(...boxes.map((b) => b.x + b.w)),
    top = Math.min(...boxes.map((b) => b.y)),
    bottom = Math.max(...boxes.map((b) => b.y + b.h));
  const out = {};
  for (const b of boxes) {
    if (dir === 'l') out[b.id] = { dx: left - b.x, dy: 0 };
    else if (dir === 'c')
      out[b.id] = { dx: (left + right) / 2 - (b.x + b.w / 2), dy: 0 };
    else if (dir === 'r') out[b.id] = { dx: right - (b.x + b.w), dy: 0 };
    else if (dir === 't') out[b.id] = { dx: 0, dy: top - b.y };
    else if (dir === 'm')
      out[b.id] = { dx: 0, dy: (top + bottom) / 2 - (b.y + b.h / 2) };
    else if (dir === 'b') out[b.id] = { dx: 0, dy: bottom - (b.y + b.h) };
  }
  return out;
}

/** Moves that make the gaps between `boxes` equal along `axis` ('x' or 'y'):
    the first and last stay where they are, the others share what's between.
    It takes at least three to have anything to share. */
export function distributeBoxes(boxes, axis) {
  if (boxes.length < 3) return {};
  const [at, size] = axis === 'x' ? ['x', 'w'] : ['y', 'h'];
  const line = [...boxes].sort((a, b) => a[at] - b[at]);
  const first = line[0],
    last = line.at(-1);
  const taken = line.reduce((n, b) => n + b[size], 0);
  const gap = (last[at] + last[size] - first[at] - taken) / (line.length - 1);
  const out = {};
  let next = first[at];
  for (const b of line) {
    out[b.id] =
      axis === 'x' ? { dx: next - b.x, dy: 0 } : { dx: 0, dy: next - b.y };
    next += b[size] + gap;
  }
  return out;
}

const median = (list) => {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** The rows `boxes` read as: top to bottom, each left to right, a box joining
    a row its middle falls within. */
export function rowsOf(boxes) {
  const rows = [];
  for (const b of [...boxes].sort((p, q) => p.y + p.h / 2 - (q.y + q.h / 2))) {
    const mid = b.y + b.h / 2;
    const row = rows.find((r) => mid >= r.top && mid <= r.bottom);
    if (row) {
      row.items.push(b);
      row.top = Math.min(row.top, b.y);
      row.bottom = Math.max(row.bottom, b.y + b.h);
    } else rows.push({ top: b.y, bottom: b.y + b.h, items: [b] });
  }
  for (const r of rows) r.items.sort((p, q) => p.x - q.x);
  return rows;
}

/** Moves that tidy `boxes` into the rows they already read as, the gaps
    within and between rows evened out to what most of them are now, its
    top left corner staying where it is. */
export function tidyBoxes(boxes) {
  if (boxes.length < 2) return {};
  const rows = rowsOf(boxes);
  const across = rows.flatMap((r) =>
    r.items.slice(1).map((b, i) => b.x - (r.items[i].x + r.items[i].w)),
  );
  const down = rows.slice(1).map((r, i) => r.top - rows[i].bottom);
  const gapX = Math.max(0, Math.round(median(across)));
  const gapY = Math.max(0, Math.round(median(down)));
  const left = Math.min(...boxes.map((b) => b.x));
  const out = {};
  let y = Math.min(...boxes.map((b) => b.y));
  for (const r of rows) {
    let x = left;
    for (const b of r.items) {
      out[b.id] = { dx: x - b.x, dy: y - b.y };
      x += b.w + gapX;
    }
    y += Math.max(...r.items.map((b) => b.h)) + gapY;
  }
  return out;
}
