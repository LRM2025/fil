/* What Select's model finds, made fit to mark with: its stray specks and small
   holes gone, its edge moved onto the picture's own edges, and its sizes in
   order. Plain sums with no imports: they run in Select's worker
   (selectWorker.js) and in the tests. */

// Beside the part clicked, other parts stay when they're at least this share
// of its area (a sky cut in two by a tower), and holes go when they're under
// this share of what's kept.
const KEEP_PART = 0.05,
  FILL_HOLE = 0.01;
/** `on` (0 or 1 for each of `w` × `h` pixels) with its stray specks taken out
    and its small holes filled. The part at `at` stays, or the largest part if
    nothing's there. Returns { on, area }. */
export function cleanMask(on, w, h, at) {
  const n = w * h,
    label = new Int32Array(n),
    stack = new Int32Array(n);
  // Each part of it, and each part of what's outside it: how large, and for
  // a part outside, whether it reaches the picture's edge (so it's no hole).
  const parts = [null];
  for (let s = 0; s < n; s++) {
    if (label[s]) continue;
    const id = parts.length,
      value = on[s];
    let size = 0,
      top = 0,
      edge = false;
    stack[top++] = s;
    label[s] = id;
    while (top) {
      const i = stack[--top];
      size++;
      const x = i % w,
        y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      const near = [
        x > 0 ? i - 1 : -1,
        x < w - 1 ? i + 1 : -1,
        y > 0 ? i - w : -1,
        y < h - 1 ? i + w : -1,
      ];
      for (const j of near) {
        if (j >= 0 && !label[j] && on[j] === value) {
          label[j] = id;
          stack[top++] = j;
        }
      }
    }
    parts.push({ value, size, edge });
  }
  const clicked =
    Math.min(h - 1, Math.max(0, Math.round(at[1]))) * w +
    Math.min(w - 1, Math.max(0, Math.round(at[0])));
  let main = on[clicked] ? parts[label[clicked]] : null;
  for (const p of parts)
    if (p?.value && (!main || (!on[clicked] && p.size > main.size))) main = p;
  if (!main) return { on: new Uint8Array(n), area: 0 };
  let area = 0;
  const keep = parts.map((p) => {
    const stays = !!p?.value && (p === main || p.size >= main.size * KEEP_PART);
    if (stays) area += p.size;
    return stays;
  });
  const fill = parts.map(
    (p) => !!p && !p.value && !p.edge && p.size < area * FILL_HOLE,
  );
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const l = label[i];
    if (keep[l] || fill[l]) out[i] = 1;
    if (fill[l]) area++;
  }
  return { on: out, area };
}

/** `src` averaged over a `r`-pixel square around each pixel, into `out`: the
    running sums a guided filter needs, so `r` costs nothing. */
function boxBlur(src, w, h, r, out = new Float32Array(w * h)) {
  const across = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++)
      sum += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      across[row + x] = sum;
      sum +=
        src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  const count = (2 * r + 1) * (2 * r + 1);
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++)
      sum += across[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / count;
      sum +=
        across[Math.min(h - 1, y + r + 1) * w + x] -
        across[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

// How little contrast the picture can have and still move the edge.
const GUIDE_EPS = 0.0006;
/** `alpha` (0–1) with its edge moved onto the edges of `guide` (the picture's
    brightness, 0–1) within `r` pixels: a guided filter, then steepened so the
    edge it finds stays crisp. Far from any edge of `alpha` nothing changes. */
export function refineMask(alpha, guide, w, h, r) {
  const n = w * h,
    product = new Float32Array(n),
    square = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    product[i] = guide[i] * alpha[i];
    square[i] = guide[i] * guide[i];
  }
  const meanI = boxBlur(guide, w, h, r),
    meanA = boxBlur(alpha, w, h, r),
    meanIA = boxBlur(product, w, h, r),
    meanII = boxBlur(square, w, h, r),
    a = new Float32Array(n),
    b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    a[i] =
      (meanIA[i] - meanI[i] * meanA[i]) /
      (meanII[i] - meanI[i] * meanI[i] + GUIDE_EPS);
    b[i] = meanA[i] - a[i] * meanI[i];
  }
  const softA = boxBlur(a, w, h, r),
    softB = boxBlur(b, w, h, r),
    out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = Math.min(
      1,
      Math.max(0, (softA[i] * guide[i] + softB[i] - 0.3) / 0.4),
    );
    out[i] = t * t * (3 - 2 * t);
  }
  return out;
}

// Sizes of one object this close (the larger over the smaller) are one size.
const SAME_SIZE = 1.05;
/** The sizes of what Select's model found at `at`, smallest first: `logits`
    (a Float32Array of `w` × `h` for each size it offers, over 0 inside) and
    how sure it is of each (`scores`), cleaned and fitted to `rgba`, the
    picture. Each is { alpha (0–255), box, area, score }; `best` is the surest
    that holds the click. */
export function levelsOf(logits, scores, rgba, w, h, at) {
  const n = w * h,
    guide = new Float32Array(n);
  for (let i = 0; i < n; i++)
    guide[i] =
      (0.299 * rgba[i * 4] +
        0.587 * rgba[i * 4 + 1] +
        0.114 * rgba[i * 4 + 2]) /
      255;
  const r = Math.max(2, Math.round(Math.max(w, h) / 128));
  const clicked =
    Math.min(h - 1, Math.max(0, Math.round(at[1]))) * w +
    Math.min(w - 1, Math.max(0, Math.round(at[0])));
  const found = [];
  logits.forEach((m, index) => {
    const on = new Uint8Array(n),
      soft = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      on[i] = m[i] > 0 ? 1 : 0;
      soft[i] = 1 / (1 + Math.exp(-2 * m[i]));
    }
    const clean = cleanMask(on, w, h, at);
    if (!clean.area) return;
    for (let i = 0; i < n; i++)
      if (on[i] !== clean.on[i]) soft[i] = clean.on[i];
    const fitted = refineMask(soft, guide, w, h, r);
    const alpha = new Uint8ClampedArray(n);
    let x0 = w,
      y0 = h,
      x1 = -1,
      y1 = -1,
      area = 0;
    for (let i = 0; i < n; i++) {
      alpha[i] = Math.round(fitted[i] * 255);
      if (fitted[i] > 0.5) {
        const x = i % w,
          y = (i - x) / w;
        area++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return;
    found.push({
      alpha,
      box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 },
      area,
      score: scores[index],
      holds: fitted[clicked] > 0.5,
    });
  });
  found.sort((p, q) => p.area - q.area);
  const levels = [];
  for (const f of found) {
    const last = levels.at(-1);
    if (last && f.area < last.area * SAME_SIZE) {
      if (f.score > last.score) levels[levels.length - 1] = f;
    } else levels.push(f);
  }
  let best = 0;
  levels.forEach((l, i) => {
    const was = levels[best];
    if (
      (l.holds && !was.holds) ||
      (l.holds === was.holds && l.score > was.score)
    )
      best = i;
  });
  return {
    levels: levels.map(({ alpha, box, area, score }) => ({
      alpha,
      box,
      area,
      score,
    })),
    best,
  };
}
