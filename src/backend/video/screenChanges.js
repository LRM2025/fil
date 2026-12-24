import { mediabunny } from './media.js';
import { AUTO, ZOOM, ZOOM_MIN, ZOOM_SPEEDS } from './screenFx.js';

/* Zooms for a screen recording Fil has no clicks for (one made elsewhere:
   QuickTime, Loom, OBS, a phone), made from where its picture changes, as
   an editor zooms by hand: in on a menu that opens, a dialog, a panel, a
   form being filled in, and back out once it settles; never on the whole
   screen changing (a new page, a scroll), nor on the cursor passing over.

   The take is read small and grey, a few frames a second (readChanges).
   A part of the picture counts as changed when it differs from a second
   before and still differs a second after: what appears and stays (a
   menu, typed words), not a cursor going by; and not a patch no bigger
   than a cursor either, where one came to rest or left. Changes close in
   time and
   place are one burst (as autoZooms' clicks are), the zoom held on where
   it happened, as far in as fits it (changeZooms). */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r3 = (n) => Math.round(n * 1000) / 1000;

/** How it's read: frames a second (fewer for long takes), the width they're
    read at, and the grid of parts counted. */
export const CHANGES = {
  fps: 5,
  longFps: 3, // past `long` seconds
  long: 300,
  w: 384,
  gw: 24,
  gh: 15,
  level: 22, // grey levels apart (of 255) to count as changed
  keep: 1, // seconds it must stay changed (before and after)
  cursor: [8, 11], // a patch this small (pixels across and down, at w) is a cursor
};
/** What makes a zoom of them: changes this close in time (seconds) and
    place (a share of the picture) are one; a moment with less than `least`
    of a part changed is quiet (a few typed letters are about a fifth); more
    than `whole` of the picture changed at once is a new page or a scroll
    (no zoom, and it ends one); a burst with less than `weight` in all
    makes none. `fill`: the share of the view what changed fills, zoomed
    in; what's too big to zoom in on `deep` makes none. */
export const CHANGE_ZOOM = {
  gap: 2.6,
  reach: 0.34,
  least: 0.12,
  whole: 0.35,
  weight: 3,
  fill: 0.75,
  deep: 1.3,
  hold: 1.5,
  most: 6,
  pan: 0.2,
};

const reads = new Map(); // asset id → Promise of what readChanges reads

/** How much each part of video `id`'s picture (from `store`, media.js)
    changed for good about each moment: { fps, gw, gh, len, t: [seconds],
    cells: [Float32Array(gw × gh), shares of each part 0–1] }. Read once a
    tab; `onProgress(0–1)` as it goes. */
export function readChanges(store, id, { onProgress } = {}) {
  let p = reads.get(id);
  if (!p) {
    p = readAll(store, id, onProgress);
    reads.set(id, p);
    p.catch(() => reads.delete(id));
  }
  return p;
}

async function readAll(store, id, onProgress) {
  const blob = await store.blob(id);
  const mb = await mediabunny();
  const input = new mb.Input({
    source: new mb.BlobSource(blob),
    formats: mb.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode()))
      throw new Error('This video can’t be read here.');
    const len = await track.computeDuration();
    const w = await track.getDisplayWidth(),
      h = await track.getDisplayHeight();
    const fps = len > CHANGES.long ? CHANGES.longFps : CHANGES.fps;
    const W = CHANGES.w,
      H = Math.max(8, Math.round((W * h) / w));
    const times = [];
    for (let t = 0; t < len; t += 1 / fps) times.push(r3(t + 0.01));
    const sink = new mb.CanvasSink(track, { width: W, height: H, fit: 'fill' });
    const reader = changeReader({ W, H, fps });
    let i = 0;
    for await (const wc of sink.canvasesAtTimestamps(times)) {
      const g = wc && greyOf(wc.canvas, W, H);
      reader.push(times[i], g);
      if (++i % 10 === 0) onProgress?.(i / times.length);
    }
    onProgress?.(1);
    return { ...reader.done(), len };
  } finally {
    input.dispose?.();
  }
}

// A canvas's pixels as grey levels.
function greyOf(cv, W, H) {
  const px = cv
    .getContext('2d', { willReadFrequently: true })
    .getImageData(0, 0, W, H).data;
  const g = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < g.length; i++, j += 4)
    g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
  return g;
}

/** Reads frames as they come (`push(t, grey)`, grey levels `W` × `H`, or
    null for one that couldn't be read) and gives back each moment's lasting
    changes (`done()`): a frame's part counts where it differs from the
    frame `keep` seconds before and the one `keep` after differs from that
    one too. */
export function changeReader({
  W,
  H,
  fps,
  gw = CHANGES.gw,
  gh = CHANGES.gh,
  level = CHANGES.level,
  keep = CHANGES.keep,
}) {
  const [cw, ch] = CHANGES.cursor.map((v) =>
    Math.max(2, Math.round((v * W) / CHANGES.w)),
  );
  const hit = new Uint8Array(W * H),
    near = new Uint8Array(W * H),
    seen = new Uint8Array(W * H),
    queue = new Int32Array(W * H);
  const k = Math.max(1, Math.round(keep * fps));
  const ring = []; // the last 2k + 1 frames: [t, grey]
  const t = [],
    cells = [];
  const area = new Float32Array(gw * gh);
  // Each pixel's part.
  const part = new Uint16Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p =
        Math.min(gh - 1, Math.floor((y * gh) / H)) * gw +
        Math.min(gw - 1, Math.floor((x * gw) / W));
      part[y * W + x] = p;
      area[p]++;
    }
  // Frame `mid` (the one k before the newest) against the one k before it,
  // and the newest against that one too.
  const judge = () => {
    const [ta, a] = ring[0],
      [tm, m] = ring[k],
      [, b] = ring[2 * k];
    const out = new Float32Array(gw * gh);
    if (a && m && b) {
      let any = false;
      for (let i = 0; i < m.length; i++)
        any =
          (hit[i] =
            Math.abs(m[i] - a[i]) > level && Math.abs(b[i] - a[i]) > level
              ? 1
              : 0) || any;
      if (any) {
        patches(hit, near, seen, queue, W, H, cw, ch);
        for (let i = 0; i < m.length; i++) if (hit[i]) out[part[i]]++;
        for (let p = 0; p < out.length; p++) out[p] /= area[p];
      }
    }
    // When it changed: between the frame before and this one.
    t.push(r3(tm - (tm - ta) / (2 * k)));
    cells.push(out);
  };
  return {
    push(at, grey) {
      ring.push([at, grey]);
      if (ring.length > 2 * k + 1) ring.shift();
      if (ring.length === 2 * k + 1) judge();
    },
    done: () => ({ fps, gw, gh, t, cells }),
  };
}

// Leaves in `hit` (1 where a pixel changed) only the patches bigger than a
// cursor (`cw` × `ch`): pixels a pixel apart joined into one patch (letters
// typed into a word), each patch's box measured.
function patches(hit, near, seen, queue, W, H, cw, ch) {
  near.fill(0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (hit[y * W + x])
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X >= 0 && Y >= 0 && X < W && Y < H) near[Y * W + X] = 1;
          }
  seen.fill(0);
  for (let i = 0; i < near.length; i++) {
    if (!near[i] || seen[i]) continue;
    let n = 0,
      lx = W,
      hx = 0,
      ly = H,
      hy = 0;
    queue[n++] = i;
    seen[i] = 1;
    for (let q = 0; q < n; q++) {
      const j = queue[q],
        x = j % W,
        y = (j / W) | 0;
      if (x < lx) lx = x;
      if (x > hx) hx = x;
      if (y < ly) ly = y;
      if (y > hy) hy = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx,
            Y = y + dy;
          if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const k = Y * W + X;
          if (near[k] && !seen[k]) {
            seen[k] = 1;
            queue[n++] = k;
          }
        }
    }
    // A cursor's size: not a change.
    if (hx - lx + 1 <= cw && hy - ly + 1 <= ch)
      for (let q = 0; q < n; q++) hit[queue[q]] = 0;
  }
}

/** Zooms where `rec`'s picture changed (readChanges): [[at, dur, scale, x,
    y], ...] in seconds into a take `len` seconds long, each held on what
    changed, as far in as fits it (`scale` at most), touching where one
    change leads to the next so the view moves across rather than out and
    in. `crop` ([x0, y0, x1, y1]): only the region shown, its places
    across it. `zsp`: the zoom speed (screenFx.js ZOOM_SPEEDS). */
export function changeZooms(
  rec,
  { len = rec.len, scale = ZOOM, crop = null, zsp } = {},
) {
  if (!rec?.t?.length || !(len > 0)) return [];
  const Z = CHANGE_ZOOM;
  const { gw, gh } = rec;
  const [x0, y0, x1, y1] = crop || [0, 0, 1, 1];
  const ramp = (ZOOM_SPEEDS.find((z) => z[0] === zsp) || ZOOM_SPEEDS[1])[2];
  // Each moment: how much changed and where (its middle, and the box
  // round most of it), in the region's shares.
  const moments = [];
  for (let i = 0; i < rec.t.length; i++) {
    const c = rec.cells[i];
    let sum = 0,
      all = 0,
      sx = 0,
      sy = 0;
    const xs = [],
      ys = [];
    for (let gy = 0; gy < gh; gy++)
      for (let gx = 0; gx < gw; gx++) {
        const v = c[gy * gw + gx];
        all += v;
        // Its middle in the region; a part outside it doesn't count.
        const x = ((gx + 0.5) / gw - x0) / (x1 - x0),
          y = ((gy + 0.5) / gh - y0) / (y1 - y0);
        if (v < 0.02 || x < 0 || x > 1 || y < 0 || y > 1) continue;
        sum += v;
        sx += v * x;
        sy += v * y;
        xs.push([x, v]);
        ys.push([y, v]);
      }
    const whole = all / (gw * gh) > Z.whole;
    if (whole) moments.push({ t: rec.t[i], whole: true });
    else if (sum >= Z.least)
      moments.push({
        t: rec.t[i],
        w: sum,
        x: sx / sum,
        y: sy / sum,
        box: [spread(xs, sum), spread(ys, sum)],
        cx: 1 / gw / (x1 - x0),
        cy: 1 / gh / (y1 - y0),
      });
  }
  // Bursts: changes near each other in time and place, a whole-screen
  // change between them ending one.
  const bursts = [];
  let b = null;
  for (const m of moments) {
    if (m.whole) {
      b = null;
      continue;
    }
    const was = b?.at(-1);
    if (
      was &&
      m.t - was.t < Z.gap &&
      Math.hypot(m.x - b.x, m.y - b.y) < Z.reach
    ) {
      b.push(m);
      b.w += m.w;
    } else {
      b = Object.assign([m], { w: m.w, x: m.x, y: m.y });
      bursts.push(b);
    }
  }
  const lead = Math.max(AUTO.lead, ramp + 0.05);
  const out = [];
  for (const burst of bursts) {
    if (burst.w < Z.weight) continue;
    // Where the view goes as the burst goes on: a part each time what
    // changes moves on (a form filled in down the page).
    const parts = [];
    for (const m of burst) {
      const p = parts.at(-1);
      if (p && Math.hypot(m.x - p.x, m.y - p.y) < Z.pan) p.ms.push(m);
      else parts.push({ x: m.x, y: m.y, ms: [m] });
    }
    let at = Math.max(AUTO.open, burst[0].t - lead);
    const end = Math.min(
      burst.at(-1).t + Z.hold,
      burst.at(-1).t + Z.most,
      len - AUTO.close,
    );
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const [x, y, s] = aimOf(p.ms, scale);
      const next = parts[i + 1];
      const e = next ? Math.max(at + 0.6, next.ms[0].t - ramp) : end;
      if (e > at && s >= Z.deep) out.push([at, e - at, s, x, y]);
      at = e;
    }
  }
  // Zooms close together made to touch (the view moving on rather than out
  // and in), and none past the take's whole last moments.
  const kept = [];
  for (const [at, d, ...rest] of out) {
    const dur = Math.min(d, len - AUTO.close - at);
    const prev = kept.at(-1);
    if (prev && at - prev[0] < 0.5) kept.pop();
    else if (prev && at - (prev[0] + prev[1]) < AUTO.bridge)
      prev[1] = at - prev[0];
    if (dur >= 0.5) kept.push([at, dur, ...rest]);
  }
  // One on its own made at least as long as the shortest, room allowing.
  kept.forEach((z, i) => {
    const next = kept[i + 1];
    if (next && Math.abs(z[0] + z[1] - next[0]) < 1e-6) return;
    if (z[1] < AUTO.min)
      z[1] = Math.max(
        z[1],
        Math.min(AUTO.min, (next ? next[0] : len - AUTO.close) - z[0]),
      );
  });
  return kept.map((z) => z.map(r3));
}

// The middle 80% of where things changed along one side (weighted), as
// [from, to].
function spread(vals, sum) {
  vals.sort((a, b) => a[0] - b[0]);
  let acc = 0,
    lo = vals[0][0],
    hi = vals.at(-1)[0];
  let got = false;
  for (const [v, w] of vals) {
    acc += w;
    if (!got && acc >= sum * 0.1) ((lo = v), (got = true));
    if (acc >= sum * 0.9) {
      hi = v;
      break;
    }
  }
  return [lo, hi];
}

// Where a part of a burst is held, and how far in: the middle of what
// changed, as far in as shows all of it with room round it.
function aimOf(ms, most) {
  let lx = 1,
    hx = 0,
    ly = 1,
    hy = 0;
  for (const m of ms) {
    lx = Math.min(lx, m.box[0][0]);
    hx = Math.max(hx, m.box[0][1]);
    ly = Math.min(ly, m.box[1][0]);
    hy = Math.max(hy, m.box[1][1]);
  }
  // (Its parts are a part across, not points.)
  const bw = hx - lx + ms[0].cx,
    bh = hy - ly + ms[0].cy;
  const s = clamp(CHANGE_ZOOM.fill / Math.max(bw, bh, 0.05), ZOOM_MIN, most);
  return [clamp((lx + hx) / 2, 0, 1), clamp((ly + hy) / 2, 0, 1), s];
}
