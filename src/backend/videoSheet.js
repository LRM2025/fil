/* A video's storyboard: what Claude sees of a video, which it can't play.
   Frames taken across it, each stamped with its time, in one picture read
   left to right, then top to bottom. The studio makes it (makeSheet: the
   server can't decode video), the server keeps it by file at sheetPath
   (server/videoSheet.js), and the canvas chat shows it with the videos a
   message is about (server/chat.js), so Claude can say what's in them:
   their scenes, camera, look and timing. */

// The fewest and most frames a storyboard takes, about one every SPACING
// seconds between.
export const SHEET_MIN = 4;
export const SHEET_MAX = 12;
const SPACING = 2.5;
// Its longest side and its most pixels: what Claude reads whole, without
// shrinking it first.
export const SHEET_LONG = 1568;
export const SHEET_AREA = 1_200_000;
// The most a storyboard sent to be kept weighs.
export const SHEET_BYTES = 2 * 1024 * 1024;
// The longest video the studio makes one for on its own (a longer one
// when a message names it).
export const SHEET_AUTO_S = 20 * 60;

/** Where file `asset`'s storyboard is kept in workspace `ws`. */
export const sheetPath = (ws, asset) => `${ws}/sheets/${asset}.jpg`;

/** The seconds a storyboard of `secs` of video takes its frames at: about
    one every 2.5 s, 4 to 12, each from the middle of its stretch, so none
    is the blank first frame or the last. */
export function sheetTimes(secs) {
  const d = Number(secs);
  if (!(d > 0) || !Number.isFinite(d)) return [];
  const n = Math.max(SHEET_MIN, Math.min(SHEET_MAX, Math.round(d / SPACING)));
  return Array.from(
    { length: n },
    (_, i) => Math.round(((i + 0.5) * d * 100) / n) / 100,
  );
}

/** How `n` frames of a `w` × `h` video sit in a storyboard: the columns and
    rows giving each frame the most room, its longest side at most
    SHEET_LONG and its pixels at most SHEET_AREA (a tall video takes more
    columns; of two as roomy, the wider). { cols, rows, cw, ch, W, H },
    cells at the video's shape. */
export function sheetLayout(n, w, h) {
  const a = w > 0 && h > 0 ? w / h : 16 / 9;
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = Math.floor(
      Math.min(
        SHEET_LONG / Math.max(cols, rows / a),
        Math.sqrt((SHEET_AREA * a) / (cols * rows)),
      ),
    );
    const empty = cols * rows - n;
    if (!best || cw > best.cw || (cw === best.cw && empty <= best.empty))
      best = { cols, rows, cw, empty };
  }
  const ch = Math.max(1, Math.floor(best.cw / a));
  return {
    cols: best.cols,
    rows: best.rows,
    cw: best.cw,
    ch,
    W: best.cols * best.cw,
    H: best.rows * ch,
  };
}

/** Second `t` as a frame's stamp: m:ss, with tenths in a video under two
    minutes (its scenes are seconds long). */
export function sheetStamp(t, secs) {
  const s = Math.max(0, Number(t) || 0);
  const m = Math.floor(s / 60);
  if (secs < 120) {
    const r = (s % 60).toFixed(1).padStart(4, '0');
    return `${m}:${r}`;
  }
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

/* ---------- made in the studio ---------- */

// Waits for `event` on `el` after `start`, at most `ms`: whether it came.
function once(el, event, ms, start) {
  return new Promise((done) => {
    const end = (ok) => {
      clearTimeout(timer);
      el.removeEventListener(event, yes);
      el.removeEventListener('error', no);
      done(ok);
    };
    const yes = () => end(true);
    const no = () => end(false);
    const timer = setTimeout(no, ms);
    el.addEventListener(event, yes);
    el.addEventListener('error', no);
    start();
  });
}

// A frame's time, on a dark pill in its top left corner.
function stampOn(g, text, x, y, cw) {
  const size = Math.max(11, Math.round(cw / 26));
  g.font = `600 ${size}px system-ui, -apple-system, sans-serif`;
  const pad = Math.round(size * 0.45);
  const tw = g.measureText(text).width;
  g.fillStyle = 'rgba(0, 0, 0, 0.72)';
  g.fillRect(x + pad, y + pad, tw + pad * 2, size + pad * 1.4);
  g.fillStyle = '#fff';
  g.textBaseline = 'top';
  g.fillText(text, x + pad * 2, y + pad * 1.7);
}

/** The storyboard of the video at `url` (`secs` long, when the file
    doesn't say), made in the browser: its frames at sheetTimes, each
    stamped, as a JPEG. A frame that won't load in 8 s is left out.
    Resolves to { blob, times, secs, w, h }. */
export async function makeSheet(url, secs) {
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous';
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  try {
    if (!(await once(v, 'loadeddata', 20000, () => (v.src = url))))
      throw new Error('The video didn’t load.');
    const d =
      Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Number(secs);
    const times = sheetTimes(d);
    if (!times.length || !v.videoWidth)
      throw new Error('The video’s length couldn’t be read.');
    const L = sheetLayout(times.length, v.videoWidth, v.videoHeight);
    const c = document.createElement('canvas');
    c.width = L.W;
    c.height = L.H;
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, L.W, L.H);
    const kept = [];
    for (const [i, t] of times.entries()) {
      if (!(await once(v, 'seeked', 8000, () => (v.currentTime = t)))) continue;
      const x = (i % L.cols) * L.cw;
      const y = Math.floor(i / L.cols) * L.ch;
      g.drawImage(v, x, y, L.cw, L.ch);
      stampOn(g, sheetStamp(t, d), x, y, L.cw);
      kept.push(t);
    }
    if (!kept.length) throw new Error('No frame of the video could be read.');
    const blob = await new Promise((ok, bad) =>
      c.toBlob(
        (b) => (b ? ok(b) : bad(new Error('The storyboard couldn’t be made.'))),
        'image/jpeg',
        0.82,
      ),
    );
    return { blob, times: kept, secs: d, w: v.videoWidth, h: v.videoHeight };
  } finally {
    v.removeAttribute('src');
    v.load();
  }
}
