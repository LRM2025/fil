/* Where a speaker's camera bubble really is in a video's frames, for Clips'
   stacked pieces (videoClips.js restack). The reading gives one camera box
   for a whole stretch, and a bubble that grows and shrinks inside it would
   show its edges and the screen round it. A frame's edges at 320 × 180: a
   bubble's border is a straight step along most of the span it crosses;
   scanning out from the face, the first such line on each side, refined three
   times. The screen beside it, drawn a few hundredths out, would show a strip
   of the desktop round its window: its sides are found the same way, as strong
   straight steps with a quiet wallpaper past them (screenIn). */

export const EDGE_W = 320,
  EDGE_H = 180;
// A colour step this big (0–1) between neighbours is an edge.
const STEP = 0.05;
// A line along this much of a little span near the face may be a side;
// one along this much of a whole side is a border.
const LINE = 0.75,
  SIDE = 0.8;
// A border's own run of lines steps along this much of it (the picture
// inside has lines nearly as long: hands, a shirt's folds).
const SOLID = 0.95;
// ...and stands out this much from the steps a little way off.
const THIN = 0.45;
// Bubbles have round corners about this much of their width.
const CORNER = 0.08;
// A bubble is looked for this far (a share of the frame) round the
// reading's window.
const GROW = 0.15;
// ...and is about the shape of that window (within this factor, width over
// height) and no smaller than this share of it: a straight line across the
// face (a desk behind it, a collar) closes off a box of its own, wider than
// a bubble, and a box inside the face is narrow and small.
const SHAPE = 1.4,
  AREA = 0.2;
// Its sides run on to its round corners: past the corner, each runs along
// at least this share of the next tenth (END) of its length (a line of
// something else that meets the bubble's border stops short of it).
const END = 0.1,
  REACH = 0.65;
// A bubble keeps its shape as it grows and shrinks, within this factor.
const SAME = 1.15;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r3 = (n) => Math.round(n * 1000) / 1000;

/** The steps across (`gx`) and down (`gy`), 0–1, of a frame's RGBA pixels
    `data`, `w` × `h`; `ar` its picture's width over height. Only round
    `box` ([x0, y0, x1, y1] shares), when given: where bubbleIn looks. */
export function edgesOf(data, w, h, ar = 16 / 9, box = null) {
  const gx = new Float32Array(w * h),
    gy = new Float32Array(w * h);
  const [x0, y0, x1, y1] = box
    ? [
        Math.floor((box[0] - 0.12) * w),
        Math.floor((box[1] - 0.12) * h),
        Math.ceil((box[2] + 0.12) * w),
        Math.ceil((box[3] + 0.12) * h),
      ]
    : [0, 0, w, h];
  for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++)
    for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
      const i = y * w + x;
      let a = 0,
        b = 0;
      for (let c = 0; c < 3; c++) {
        a = Math.max(
          a,
          Math.abs(data[(i + 1) * 4 + c] - data[(i - 1) * 4 + c]),
        );
        b = Math.max(
          b,
          Math.abs(data[(i + w) * 4 + c] - data[(i - w) * 4 + c]),
        );
      }
      gx[i] = a / 255;
      gy[i] = b / 255;
    }
  return { gx, gy, w, h, ar };
}

/** The camera bubble of stacked piece `p` (its reading's window `win`, face
    middle `x`, `y` and face `head`) in frame edges `E`: of the boxes round
    the face whose four sides are thin straight lines along their length (a
    face's or hair's edges are thick with steps), the one whose weakest side
    stands out most. `{ win, edge }`, [x0, y0, x1, y1] shares of the
    picture: inside its border and clear of its round corners top and
    bottom (what to show), and out to the far side of its border's run of
    lines (what a screen beside it stays clear of); null when none. */
export function bubbleIn(E, p) {
  const win = p.win || p.face;
  if (!E || !win) return null;
  const { w: W, h: H } = E;
  const px = (v) => Math.round(v * W),
    py = (v) => Math.round(v * H);
  // Where to look: the reading's window and room round it for the bubble
  // to grow (a small one drawn, a big one's top and bottom are a tenth of
  // the frame further out, and a box inside the face would do instead).
  const lx0 = clamp(px(win[0] - GROW), 2, W - 3),
    lx1 = clamp(px(win[2] + GROW), 2, W - 3),
    ly0 = clamp(py(win[1] - GROW), 2, H - 3),
    ly1 = clamp(py(win[3] + GROW), 2, H - 3);
  if (lx1 - lx0 < 32 || ly1 - ly0 < 32) return null;
  const sx = clamp(px(p.x ?? (win[0] + win[2]) / 2), lx0 + 8, lx1 - 8),
    sy = clamp(py(p.y ?? (win[1] + win[3]) / 2), ly0 + 8, ly1 - 8);
  // Running counts of steps (±1 pixel) down each column and across each row.
  const nx = ly1 - ly0 + 2,
    ny = lx1 - lx0 + 2;
  const down = new Uint16Array((lx1 - lx0 + 1) * nx),
    across = new Uint16Array((ly1 - ly0 + 1) * ny);
  for (let x = lx0; x <= lx1; x++)
    for (let y = ly0; y <= ly1; y++) {
      const i = y * W + x;
      down[(x - lx0) * nx + y - ly0 + 1] =
        down[(x - lx0) * nx + y - ly0] +
        (Math.max(E.gx[i - 1], E.gx[i], E.gx[i + 1]) > STEP ? 1 : 0);
    }
  for (let y = ly0; y <= ly1; y++)
    for (let x = lx0; x <= lx1; x++) {
      const i = y * W + x;
      across[(y - ly0) * ny + x - lx0 + 1] =
        across[(y - ly0) * ny + x - lx0] +
        (Math.max(E.gy[i - W], E.gy[i], E.gy[i + W]) > STEP ? 1 : 0);
    }
  // The share of rows y0–y1 where column x steps, and of columns x0–x1 where row y does.
  const col = (x, y0, y1) =>
    (down[(x - lx0) * nx + y1 - ly0 + 1] - down[(x - lx0) * nx + y0 - ly0]) /
    (y1 - y0 + 1);
  const row = (y, x0, x1) =>
    (across[(y - ly0) * ny + x1 - lx0 + 1] -
      across[(y - ly0) * ny + x0 - lx0]) /
    (x1 - x0 + 1);
  // Sides: lines past the face's middle (checked along a little of it first).
  const lefts = [],
    rights = [],
    tops = [],
    bottoms = [];
  for (let x = lx0; x <= lx1; x++)
    if (col(x, sy - 6, sy + 6) >= LINE)
      (x < sx - 4 ? lefts : x > sx + 4 ? rights : []).push(x);
  for (let y = ly0; y <= ly1; y++)
    if (row(y, sx - 6, sx + 6) >= LINE)
      (y < sy - 4 ? tops : y > sy + 4 ? bottoms : []).push(y);
  // A border is a thin line: steps along it, and few a little way off on
  // one side of it at least (a face's or hair's are thick with them).
  // How much: its share of steps less the quieter side's (0 when not one).
  const OFF = 4;
  const colThin = (x, y0, y1) => {
    const on = col(x, y0, y1);
    const near = Math.min(
      x - OFF >= lx0 ? col(x - OFF, y0, y1) : 1,
      x + OFF <= lx1 ? col(x + OFF, y0, y1) : 1,
    );
    return on >= SIDE && on - near >= THIN ? on - near : 0;
  };
  const rowThin = (y, x0, x1) => {
    const on = row(y, x0, x1);
    const near = Math.min(
      y - OFF >= ly0 ? row(y - OFF, x0, x1) : 1,
      y + OFF <= ly1 ? row(y + OFF, x0, x1) : 1,
    );
    return on >= SIDE && on - near >= THIN ? on - near : 0;
  };
  // At least about as big as the face the reading saw, and shaped like its window.
  const head = p.head;
  const minW = Math.max(
      24,
      head ? Math.round((head[2] - head[0]) * W * 0.8) : 0,
    ),
    minH = Math.max(24, head ? Math.round((head[3] - head[1]) * H * 0.8) : 0);
  const wantShape = ((win[2] - win[0]) * W) / ((win[3] - win[1]) * H),
    wantArea = (win[2] - win[0]) * W * (win[3] - win[1]) * H;
  const shaped = (w, h) =>
    w / h <= wantShape * SHAPE &&
    w / h >= wantShape / SHAPE &&
    w * h >= wantArea * AREA;
  // The box whose weakest side stands out most; the smaller of two as good.
  let best = null;
  for (const l of lefts)
    for (const r of rights) {
      if (r - l < minW) continue;
      const ix = Math.round((r - l) / 7);
      for (const t of tops)
        for (const b of bottoms) {
          if (b - t < minH || !shaped(r - l, b - t)) continue;
          const cr = Math.max(2, Math.round((r - l) * CORNER)),
            kx = Math.max(4, Math.round((r - l) * END)),
            ky = Math.max(4, Math.round((b - t) * END));
          const ends = [
            col(l, t + cr, t + cr + ky),
            col(l, b - cr - ky, b - cr),
            col(r, t + cr, t + cr + ky),
            col(r, b - cr - ky, b - cr),
            row(t, l + cr, l + cr + kx),
            row(t, r - cr - kx, r - cr),
            row(b, l + cr, l + cr + kx),
            row(b, r - cr - kx, r - cr),
          ];
          if (Math.min(...ends) < REACH) continue;
          const iy = Math.round((b - t) / 7);
          // (Each side checked only while the box could still be the best.)
          const floor = best ? best.score - 0.02 : 0;
          let score = rowThin(t, l + ix, r - ix);
          if (score > floor)
            score = Math.min(score, rowThin(b, l + ix, r - ix));
          if (score > floor)
            score = Math.min(score, colThin(l, t + iy, b - iy));
          if (score > floor)
            score = Math.min(score, colThin(r, t + iy, b - iy));
          const area = (r - l) * (b - t);
          if (
            score > floor &&
            (!best || score > best.score + 0.02 || area < best.area)
          )
            best = { l, r, t, b, area, score };
        }
    }
  if (!best) return null;
  // A border, its shadow and a window beside it can run together: each side
  // in to the inner edge of its run of lines, and out to its outer edge.
  const { l, r, t, b } = best;
  const ix = Math.round((r - l) / 7),
    iy = Math.round((b - t) / 7);
  const isCol = (x) => x >= lx0 && x <= lx1 && col(x, t + iy, b - iy) >= SIDE,
    isRow = (y) => y >= ly0 && y <= ly1 && row(y, l + ix, r - ix) >= SIDE;
  const run = (k, d, is, stop) => {
    while (k + d !== stop && is(k + d)) k += d;
    return k;
  };
  // In, through its solid lines (over one softer line between two) and on
  // to one softer line, its inner edge: two softer lines in a row are the
  // picture's (hands across the bottom, a shirt's folds).
  const colOf = (x) => (x >= lx0 && x <= lx1 ? col(x, t + iy, b - iy) : 0),
    rowOf = (y) => (y >= ly0 && y <= ly1 ? row(y, l + ix, r - ix) : 0);
  const runIn = (k, d, of, stop) => {
    for (;;) {
      if (k + d !== stop && of(k + d) >= SOLID) k += d;
      else if (k + d !== stop && k + 2 * d !== stop && of(k + 2 * d) >= SOLID)
        k += 2 * d;
      else return k + d !== stop && of(k + d) >= SIDE ? k + d : k;
    }
  };
  const [il, ir, it, ib] = [
    runIn(l, 1, colOf, sx),
    runIn(r, -1, colOf, sx),
    runIn(t, 1, rowOf, sy),
    runIn(b, -1, rowOf, sy),
  ];
  const [ol, or, ot, ob] = [
    run(l, -1, isCol, lx0 - 1),
    run(r, 1, isCol, lx1 + 1),
    run(t, -1, isRow, ly0 - 1),
    run(b, 1, isRow, ly1 + 1),
  ];
  // Inside the border, and its corners' round off the top and bottom.
  const x0 = (il + 2) / W,
    x1 = (ir - 2) / W;
  const corner = (x1 - x0) * CORNER * (E.ar || W / H);
  const y0 = (it + 2) / H + corner,
    y1 = (ib - 2) / H - corner;
  if (
    x1 - x0 < 0.06 ||
    y1 - y0 < 0.12 ||
    (x1 - x0) * (y1 - y0) > 0.45 ||
    !shaped((x1 - x0) * W, (y1 - y0) * H)
  )
    return null;
  return {
    win: [x0, y0, x1, y1].map(r3),
    edge: [(ol - 2) / W, (ot - 2) / H, (or + 2) / W, (ob + 2) / H].map((n) =>
      r3(clamp(n, 0, 1)),
    ),
  };
}

// A window's side on a desktop is a step this big (0–1; its shadow's and
// a wallpaper's are a few hundredths)...
const STRONG = 0.2;
// ...along this much of the middle of the side, and what's past it has
// strong steps in at most this share of it (a wallpaper has none to a
// few thousandths, a page dimmed behind a dialog its faint words).
const QUIET = 0.01;
// A screen's sides are looked for this far in from where the reading drew
// them (it draws them a few hundredths out).
const IN = 0.08;
// Windows have round corners about this much of the frame's width.
const WINDOW_CORNER = 0.008;

/** Screen box `box` ([x0, y0, x1, y1] shares) in frame edges `E`, clear
    of the desktop round its window: each side in to just past the first
    straight strong line along the middle of it, when what's outside that
    line is quiet (a wallpaper, a window's shadow; a quiet strip lost costs
    nothing, so a line inside a window counts too). The box moved, or null
    when no side did. */
export function screenIn(E, box) {
  if (!E || !box) return null;
  const { w: W, h: H } = E;
  let l = clamp(Math.round(box[0] * W), 1, W - 2),
    t = clamp(Math.round(box[1] * H), 1, H - 2),
    r = clamp(Math.round(box[2] * W) - 1, 1, W - 2),
    b = clamp(Math.round(box[3] * H) - 1, 1, H - 2);
  if (r - l < 32 || b - t < 32) return null;
  const strong = (g, i) => g[i] > STRONG;
  // The share of columns x0–x1 where row y steps (±1 row), and of rows
  // y0–y1 where column x does.
  const row = (y, x0, x1) => {
    let n = 0;
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (strong(E.gy, i - W) || strong(E.gy, i) || strong(E.gy, i + W)) n++;
    }
    return n / (x1 - x0 + 1);
  };
  const col = (x, y0, y1) => {
    let n = 0;
    for (let y = y0; y <= y1; y++) {
      const i = y * W + x;
      if (strong(E.gx, i - 1) || strong(E.gx, i) || strong(E.gx, i + 1)) n++;
    }
    return n / (y1 - y0 + 1);
  };
  // The share of the pixels between (x0, y0) and (x1, y1) that step either way.
  const busy = (x0, y0, x1, y1) => {
    let n = 0;
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
        if (strong(E.gx, y * W + x) || strong(E.gy, y * W + x)) n++;
    return n / ((Math.abs(x1 - x0) + 1) * (Math.abs(y1 - y0) + 1));
  };
  // Side `k` moved `d` (±1) to just past the first line in `n` of it (the
  // line's run is a row either side of its step; its far row is the first
  // clean one past the pixel the step blends), when what it passes
  // (`strip(k, j)`) is quiet.
  const side = (k, d, n, isLine, strip) => {
    for (let j = k; Math.abs(j - k) <= n; j += d) {
      if (!isLine(j)) continue;
      if (j !== k && strip(k, j - d) > QUIET) return k;
      let e = j;
      while (Math.abs(e - j) < 6 && isLine(e + d)) e += d;
      return e;
    }
    return k;
  };
  const was = [l, t, r, b];
  // Twice: each side along the middle of the others as they've moved.
  for (let pass = 0; pass < 2; pass++) {
    const mx = Math.round((r - l) * 0.15),
      my = Math.round((b - t) * 0.15);
    const nx = Math.round(IN * W),
      ny = Math.round(IN * H);
    const isRow = (y) => y > 0 && y < H - 1 && row(y, l + mx, r - mx) >= SIDE,
      isCol = (x) => x > 0 && x < W - 1 && col(x, t + my, b - my) >= SIDE;
    t = side(t, 1, ny, isRow, (a, z) => busy(l, a, r, z));
    b = side(b, -1, ny, isRow, (a, z) => busy(l, a, r, z));
    l = side(l, 1, nx, isCol, (a, z) => busy(a, t, z, b));
    r = side(r, -1, nx, isCol, (a, z) => busy(a, t, z, b));
  }
  // Where a side found meets a top or bottom found, a window's round
  // corner shows the desktop: the side in clear of it (the top and bottom
  // stay, so a title bar's kept whole).
  const round = Math.round(W * WINDOW_CORNER);
  if (t !== was[1] || b !== was[3]) {
    if (l !== was[0]) l += round;
    if (r !== was[2]) r -= round;
  }
  if (r - l < (was[2] - was[0]) / 2 || b - t < (was[3] - was[1]) / 2)
    return null;
  if ([l, t, r, b].every((n, i) => n === was[i])) return null;
  // (Each side as the reading drew it where it didn't move.)
  return [
    l === was[0] ? box[0] : l / W,
    t === was[1] ? box[1] : t / H,
    r === was[2] ? box[2] : (r + 1) / W,
    b === was[3] ? box[3] : (b + 1) / H,
  ].map(r3);
}

const near = (a, b) =>
  (!a && !b) || (!!a && !!b && a.every((n, i) => Math.abs(n - b[i]) <= 0.025));
/** What boxes `boxes` ([x0, y0, x1, y1]) all show; null for none. */
export const shared = (boxes) =>
  boxes.length
    ? [0, 1, 2, 3].map((i) =>
        (i < 2 ? Math.max : Math.min)(...boxes.map((b) => b[i])),
      )
    : null;
/** How many sides of camera bubble `next` (a box) sit more than `move`
    inside `shown`'s, as a shrinking bubble's do; -1 when any is more than
    `out` past it. */
export const movedIn = (next, shown, move = 0.008, out = 0.005) =>
  next.some((n, i) => (i < 2 ? shown[i] - n : n - shown[i]) > out)
    ? -1
    : next.filter((n, i) => (i < 2 ? n - shown[i] : shown[i] - n) > move)
        .length;
/** The box most of `boxes` show: each side's middle. */
export const middle = (boxes) =>
  boxes.length
    ? [0, 1, 2, 3].map(
        (i) => boxes.map((b) => b[i]).sort((m, n) => m - n)[boxes.length >> 1],
      )
    : null;
/** Whether looks `a` and `b` (a camera bubble, bubbleIn's, and a screen,
    screenIn's) are the same, within a few hundredths; with `screens`
    false, their bubbles. */
export const sameBubble = (a, b, screens = true) =>
  (!a && !b) ||
  (!!a && !!b && near(a.win, b.win) && (!screens || near(a.screen, b.screen)));
/** A box's width over its height (shares of the frame). */
export const shapeOf = (w) => (w[2] - w[0]) / (w[3] - w[1]);
const areaOf = (w) => (w[2] - w[0]) * (w[3] - w[1]);
/** The shape most of `shapes` (shapeOf's) are: their middle one. */
export const usualShape = (shapes) =>
  shapes.length ? [...shapes].sort((a, b) => a - b)[shapes.length >> 1] : null;
/** Whether camera bubble `next` (a box, [x0, y0, x1, y1]) may take over
    from `shown`: it's about the same shape (a bubble grows and shrinks
    whole), or it's the shape the bubbles found have `usual`ly been and
    the one shown isn't (the one shown was the odd one). A box that
    changes the shape is a line beyond the bubble taken for one of its
    sides. */
export function keepsShape(next, shown, usual = null) {
  if (!next || !shown) return true;
  const near = (a, b) => Math.abs(Math.log(a / b)) <= Math.log(SAME);
  return (
    near(shapeOf(next), shapeOf(shown)) ||
    (usual != null &&
      near(shapeOf(next), usual) &&
      !near(shapeOf(shown), usual))
  );
}
/** Of looks [{ t, got }] at one moment after another (got: a camera bubble
    and screen, as sameBubble takes them; null when none was found), the
    first of the most that find the same bubble, as long as at least two
    do (a preview takes a new bubble only once two looks agree); null when
    no two do. */
export function agreedLook(looks) {
  let best = null,
    most = 1;
  for (const a of looks) {
    if (!a.got?.win) continue;
    const n = looks.filter(
      (b) => b.got?.win && sameBubble(a.got, b.got, false),
    ).length;
    if (n > most) [best, most] = [a, n];
  }
  return best;
}

// A preview (clipsPlayer) looks at its bubble and screen every this many
// frames, and on every new frame while its looks move in (lookDue).
const LOOK_EVERY = 4;
// ...takes a new bubble once two looks in a row agree, and a new screen
// beside the same bubble once this many do (a window zooming changes every
// look).
const SCREEN_LOOKS = 6;
// ...keeps the shape its last this many looks' bubbles mostly had (10 s
// of looks), so an odd box that changes it isn't taken (keepsShape).
const SHAPE_LOOKS = 150;
// ...shows its bubble as the last this many looks agreeing with it mostly
// do (each side's middle), so a look a little off either way, a little big
// mid-resize or a little tight, doesn't move it.
const AGREE_LOOKS = 5;
// ...but follows a bubble as it shrinks: once this many looks in a row sit
// inside the one shown with two sides or more moved in (movedIn), each is
// shown as it comes, as waiting for it to settle shows the border and the
// screen round it.
const SHRINK_LOOKS = 2;
// A look with a side read up to this much out still counts as moving in
// (mid-shrink, a side caught on the bubble's shadow or the screen beside
// it), though only one with none out is shown.
const READ_OUT = 0.03;

/** What a preview has seen of a clip's frames, for followLook. */
export const newSeen = () => ({
  bubble: null,
  maybe: null,
  n: 0,
  shapes: [],
  wins: null,
  inward: 0,
});
/** Whether a preview that has seen `seen` looks at its `frame`th frame of
    stacked pieces: every LOOK_EVERY frames, and every frame while its
    looks move in, so a shrink is taken on the frame after its first look
    and followed frame by frame (on every fourth, the bigger bubble's
    border showed for a tenth of a second as it went). */
export const lookDue = (seen, frame) =>
  frame % LOOK_EVERY === 0 || seen.inward > 0;
/** A preview's `seen` (newSeen's) after look `got` (a camera bubble's
    `win` and `edge`, bubbleIn's, and a `screen`, screenIn's; null when
    neither's found): `seen.bubble` is the one to show. A look that finds
    no bubble (an odd box turned down, a hand across the border), or a box
    of another shape, keeps the one shown rather than going back to the
    reading's window, as Keep's scan does. `seen.inward` counts the looks
    in a row that moved in: a shrink starting, then being followed. */
export function followLook(seen, got) {
  if (got?.win)
    seen.shapes = [...seen.shapes.slice(1 - SHAPE_LOOKS), shapeOf(got.win)];
  const inward =
    got?.win &&
    seen.bubble?.win &&
    movedIn(got.win, seen.bubble.win, undefined, READ_OUT) >= 2;
  seen.inward = inward ? seen.inward + 1 : 0;
  if (
    !got ||
    (seen.bubble?.win &&
      (!got.win ||
        !keepsShape(got.win, seen.bubble.win, usualShape(seen.shapes))))
  )
    return seen;
  // Moving in with a side read out: the next clean look is shown.
  if (inward && movedIn(got.win, seen.bubble.win) < 2) return seen;
  if (seen.inward >= SHRINK_LOOKS) {
    // Shrinking: shown as it is now; its looks start afresh.
    seen.bubble = { ...got, screen: got.screen || seen.bubble.screen };
    seen.wins = seen.maybe = null;
    seen.n = 0;
  } else if (!sameBubble(got, seen.bubble)) {
    seen.n = sameBubble(got, seen.maybe) ? seen.n + 1 : 1;
    seen.maybe = got;
    if (
      !seen.bubble ||
      seen.n >= (sameBubble(got, seen.bubble, false) ? SCREEN_LOOKS : 2)
    ) {
      // A new bubble's looks start afresh; a new screen beside it keeps them.
      if (!sameBubble(got, seen.bubble, false)) seen.wins = null;
      seen.bubble = got;
    }
  } else {
    // The same bubble and screen: the bubble shown as its last few
    // agreeing looks mostly show it, the screen as every look agreeing
    // with it shows it.
    if (got.win && seen.bubble.win) {
      seen.wins = [
        ...(seen.wins || [seen.bubble.win]).slice(1 - AGREE_LOOKS),
        got.win,
      ];
      seen.bubble = { ...seen.bubble, win: middle(seen.wins) };
    }
    if (got.screen)
      seen.bubble = {
        ...seen.bubble,
        screen: shared([seen.bubble.screen, got.screen]),
      };
  }
  return seen;
}
// A stretch this short (seconds) whose bubble is its neighbour's is a
// window moving (a zoom, a scroll), so it runs on in that neighbour's
// framing rather than cutting twice.
const SHORT = 1.2;
// A bubble grows or shrinks in about half a second: a sample caught doing
// it is taken as a look this many seconds on, once it's settled.
const SETTLE = 0.6;

/** The moments from `s` to `e` seconds on a video's own clock: each
    `step` seconds (half way between), or the middle of a shorter stretch. */
export function clockTimes(s, e, step) {
  const out = [];
  for (
    let t = (Math.floor(s / step - 0.5) + 1.5) * step;
    t < e - 1e-6;
    t += step
  )
    out.push(Math.round(t * 1000) / 1000);
  return out.length ? out : [Math.round(((s + e) / 2) * 1000) / 1000];
}
/** Stacked piece `p`'s stretches by what `look(t)` finds at source second
    t (a camera bubble's `win` and `edge`, bubbleIn's, and a `screen`,
    screenIn's, either null when not found; or null when neither is):
    sampled every `step` seconds of the video's own clock (so pieces of one
    video look at the same moments, kept by videoScans.js), each change
    narrowed down `depth` halvings: [{ s, e, win, edge, screen }]. A sample with none found is
    taken as the one before it (or after, at the start). `before`: the
    stretch the clip's piece before ended on, and `shapes` the shapes of
    the bubbles found in it so far (added to), as a preview carries its
    bubble on from piece to piece. */
export async function bubbleSpans(
  p,
  look,
  { step = 1.5, depth = 3, before = null, shapes = [] } = {},
) {
  const seen = [];
  for (const t of clockTimes(p.s, p.e, step))
    seen.push({ t, win: await look(t) });
  // Where a bubble's found, a look with none (or one of another shape,
  // keepsShape) is taken as the one before it (or after, at the start).
  const from = before?.win ? before : null;
  const bubbled = from || seen.some((x) => x.win?.win);
  for (const x of seen) if (bubbled && !x.win?.win) x.win = null;
  for (const x of seen) if (x.win) shapes.push(shapeOf(x.win.win));
  const usual = usualShape(shapes);
  let last = from;
  for (const x of seen) {
    if (x.win && last && !keepsShape(x.win.win, last.win, usual)) x.win = null;
    if (x.win) last = x.win;
  }
  const known = seen.find((x) => x.win)?.win || from;
  last = known;
  for (const x of seen) {
    x.win ||= last;
    last = x.win;
  }
  // One unlike both its neighbours (an odd frame) is taken as them; the
  // first or last, unlike the two next to it, only when a look between it
  // and the piece's end shows them too (a piece can open on a bubble that
  // changes a second in, or end as one changes).
  const like = (i, j) => sameBubble(seen[i].win, seen[j].win);
  for (let i = 0; i < seen.length; i++) {
    const [a, b] =
      i === 0
        ? [1, 2]
        : i === seen.length - 1
          ? [i - 1, i - 2]
          : [i - 1, i + 1];
    if (!seen[b] || like(i, a) || !like(a, b)) continue;
    if (i === 0 || i === seen.length - 1) {
      const w = await look(
        i === 0 ? (p.s + seen[i].t) / 2 : (seen[i].t + p.e) / 2,
      );
      if (!(w && sameBubble(w, seen[a].win))) continue;
    }
    seen[i].win = seen[a].win;
  }
  // One still unlike the bubble before it and the one after, between the
  // one before and what it settles to a moment on (caught growing or
  // shrinking, the last before the piece ends too), is taken as that.
  const between = (a, x, b) =>
    [0, 1, 2, 3].every(
      (k) =>
        x[k] >= Math.min(a[k], b[k]) - 0.01 &&
        x[k] <= Math.max(a[k], b[k]) + 0.01,
    );
  for (let i = 0; i < seen.length; i++) {
    const x = seen[i].win,
      prev = i ? seen[i - 1].win : from,
      next = seen[i + 1];
    if (
      !x?.win ||
      !prev?.win ||
      sameBubble(x, prev, false) ||
      (next && sameBubble(x, next.win, false))
    )
      continue;
    const t = Math.min(seen[i].t + SETTLE, next ? next.t - 0.05 : p.e - 0.02);
    if (t <= seen[i].t) continue;
    const w = await look(t);
    if (w?.win && !sameBubble(w, x, false) && between(prev.win, x.win, w.win))
      seen[i] = { t, win: w };
  }
  const out = [{ s: p.s, e: p.e, win: seen[0].win, all: [seen[0].win] }];
  for (let i = 1; i < seen.length; i++) {
    if (sameBubble(seen[i].win, out.at(-1).win)) {
      out.at(-1).all.push(seen[i].win);
      continue;
    }
    let a = seen[i - 1].t,
      b = seen[i].t;
    // The smaller bubble is shown while it grows or shrinks (the bigger
    // would show the border and the screen round the bubble): a shrink cut
    // where the looks stop showing the bigger, a grow where they start.
    const was = out.at(-1).win,
      now = seen[i].win;
    const shrinks =
      !!(was?.win && now?.win) &&
      areaOf(now.win) < areaOf(was.win) &&
      !sameBubble(was, now, false);
    for (let d = 0; d < depth; d++) {
      const m = (a + b) / 2;
      const w = await look(m);
      if (shrinks ? !(w && sameBubble(w, was, false)) : w && sameBubble(w, now))
        b = m;
      else a = m;
    }
    const cut = Math.round(((a + b) / 2) * 1000) / 1000;
    out.at(-1).e = cut;
    out.push({ s: cut, e: p.e, win: seen[i].win, all: [seen[i].win] });
  }
  for (let i = 0; i < out.length && out.length > 1; i++) {
    const x = out[i],
      prev = out[i - 1],
      next = out[i + 1];
    if (x.e - x.s >= SHORT) continue;
    if (prev && sameBubble(prev.win, x.win, false)) prev.e = x.e;
    else if (next && sameBubble(next.win, x.win, false)) next.s = x.s;
    else continue;
    out.splice(i--, 1);
  }
  // Each stretch shows what all its samples share, so none shows a border
  // or the desktop, and its screen stays clear of all their borders.
  const join = (boxes) =>
    boxes.length
      ? [0, 1, 2, 3].map((i) =>
          (i < 2 ? Math.min : Math.max)(...boxes.map((b) => b[i])),
        )
      : null;
  return out.map(({ s, e, all }) => {
    const got = all.filter(Boolean);
    const of = (k) => got.map((g) => g[k]).filter(Boolean);
    return {
      s,
      e,
      win: shared(of('win')),
      edge: join(of('edge')),
      screen: shared(of('screen')),
    };
  });
}
