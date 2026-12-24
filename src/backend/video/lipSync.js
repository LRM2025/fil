import { markerOf } from './realEyes.js';

/* A take's sound against its lips (Sound › Sync, by itself). A browser's
   camera often hands its picture over late, so a take's lips move after
   what they say; Sync plays its sound later (+) or earlier (−) to match.
   Measured from the take: how open the mouth is, frame by frame
   (MediaPipe's face landmarker, as realEyes.js finds eyes), against how
   loud the voice is, both read on one fine grid; each drift slower than
   speech taken out, the sound slid against the mouth up to MOST either
   way, and Sync is where they agree best, both as they are and as they
   change (how fast the mouth opens against how fast the voice gets
   louder: speech's beats). Where there's no face, too little speech or no
   one place they clearly agree, it's left alone. On a take's own sound
   moved by 80 to 300 ms either way, it found each move to 10 ms; native
   camera recordings in sync read within 30 ms of it. Nothing leaves the
   browser, and it's free.

   Only on LEAST seconds or more, and only when asked: lips against loudness
   is too loose a measure over a short take. Short windows of one recording
   in sync read −400, −90 and −60 ms among their confident answers, and
   every 30 s window within 30 ms of it. Set on short takes by itself, it would
   put takes recorded in sync out of it. */

/** Seconds of a take measured at least, for an answer to be sure of. */
export const LEAST = 20;
/** Sync past this either way (seconds) isn't believed: a camera's picture
    isn't that late. */
export const LATEST = 0.3;
/** Seconds of a take measured at most. */
export const SPAN = 30;
/** The grid both are read on (seconds). */
export const STEP = 0.01;
/** How far apart they're looked for, either way (seconds). */
export const MOST = 0.5;
// Where a take in sync agrees best, its sound is this much behind its
// mouth (seconds): two native camera recordings read 20 and 30 ms ahead.
export const LEAD = -0.02;
// How well they must agree (correlation) at best, and how far above the
// best of the rest (further than AROUND from it) that is.
export const AGREE = 0.2,
  CLEAR = 0.04,
  AROUND = 0.12;
// A face in at least this share of the frames, and a voice in this share
// of the grid.
const SEEN = 0.5,
  SPOKEN = 0.15;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* The mouth. */
// The inner lips' gaps (top, bottom) across the mouth, and the eyes' outer
// corners (MediaPipe's 478-point face).
const LIPS = [
  [13, 14],
  [82, 87],
  [312, 317],
];
const EYES = [33, 263];
/** How open the mouth is in a face (MediaPipe's landmarks, as shares of
    a `w` × `h` frame): the inner lips' gap over the eyes' width, so a near
    face and a far one read alike; null without one. */
export function mouthOf(points, w = 1, h = 1) {
  if (!points || points.length < 468) return null;
  const d = ([i, j]) =>
    Math.hypot(
      (points[i].x - points[j].x) * w,
      (points[i].y - points[j].y) * h,
    );
  const eyes = d(EYES);
  if (!(eyes > 0)) return null;
  return LIPS.reduce((s, p) => s + d(p), 0) / LIPS.length / eyes;
}

/* The grid. */
/** Values `v` at times `t` (seconds, rising; null where none) read on a
    grid of `n` points from `t0` every `step`: straight between two, null
    where they're more than `gap` apart or past either end. */
export function onGrid(t, v, t0, step, n, gap = 0.2) {
  const out = new Array(n).fill(null);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const x = t0 + i * step;
    while (j < t.length - 1 && t[j + 1] <= x) j++;
    // On a frame: its own.
    if (Math.abs(t[j] - x) < 1e-9) {
      out[i] = v[j];
      continue;
    }
    if (t[j] > x || j >= t.length - 1) continue;
    const a = v[j],
      b = v[j + 1];
    if (a == null || b == null || t[j + 1] - t[j] > gap) continue;
    out[i] = a + ((b - a) * (x - t[j])) / (t[j + 1] - t[j]);
  }
  return out;
}

/** How loud a sound is on the grid: the RMS of `samples` (one channel,
    `rate` a second, the first at `start` seconds) over `win` seconds
    about each of `n` points from `t0` every `step`; null off its ends. */
export function loudness(samples, rate, start, t0, step, n, win = 0.04) {
  const out = new Array(n).fill(null);
  const half = Math.max(1, Math.round((win * rate) / 2));
  // Running sums of squares, so each point is two reads.
  const sq = new Float64Array(samples.length + 1);
  for (let i = 0; i < samples.length; i++)
    sq[i + 1] = sq[i] + samples[i] * samples[i];
  for (let i = 0; i < n; i++) {
    const c = Math.round((t0 + i * step - start) * rate);
    const a = c - half,
      b = c + half;
    if (a < 0 || b > samples.length) continue;
    out[i] = Math.sqrt((sq[b] - sq[a]) / (b - a));
  }
  return out;
}

/** Series `v` with its slow drift taken out: each value less the average
    of those within `k` points of it (nulls stay null). */
export function detrend(v, k) {
  const n = v.length;
  const s = new Float64Array(n + 1),
    c = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    s[i + 1] = s[i] + (v[i] ?? 0);
    c[i + 1] = c[i] + (v[i] == null ? 0 : 1);
  }
  return v.map((x, i) => {
    if (x == null) return null;
    const a = Math.max(0, i - k),
      b = Math.min(n, i + k + 1);
    return x - (s[b] - s[a]) / Math.max(1, c[b] - c[a]);
  });
}

/** How well series `a` and `b` (on a grid every `step`) agree with `b`
    slid later by each lag up to `most` seconds either way, earliest
    first: their correlation, null where fewer than 50 points have both. */
export function agreement(a, b, step, most = MOST) {
  const K = Math.round(most / step);
  const rs = [];
  for (let k = -K; k <= K; k++) {
    let n = 0,
      sa = 0,
      sb = 0,
      saa = 0,
      sbb = 0,
      sab = 0;
    for (let i = Math.max(0, -k); i < a.length && i + k < b.length; i++) {
      const x = a[i],
        y = b[i + k];
      if (x == null || y == null) continue;
      n++;
      sa += x;
      sb += y;
      saa += x * x;
      sbb += y * y;
      sab += x * y;
    }
    if (n < 50) {
      rs.push(null);
      continue;
    }
    const va = saa - (sa * sa) / n,
      vb = sbb - (sb * sb) / n;
    rs.push(
      va > 0 && vb > 0 ? (sab - (sa * sb) / n) / Math.sqrt(va * vb) : null,
    );
  }
  return rs;
}

/** Where agreement `rs` (agreement's, over lags up to `most` seconds
    either way on a grid every `step`) is best: `{ lag (seconds, between
    grid points), r (the agreement there), clear (how far above the best
    further than AROUND from it) }`, or null. */
export function bestOf(rs, step, most = MOST) {
  const K = Math.round(most / step);
  let best = -1;
  for (let i = 0; i < rs.length; i++)
    if (rs[i] != null && (best < 0 || rs[i] > rs[best])) best = i;
  if (best < 0) return null;
  // Between grid points: the parabola through the best and either side.
  let off = 0;
  const l = rs[best - 1],
    r = rs[best + 1];
  if (l != null && r != null) {
    const den = l - 2 * rs[best] + r;
    if (den < 0) off = clamp((0.5 * (l - r)) / den, -0.5, 0.5);
  }
  const away = Math.round(AROUND / step);
  let rest = -1;
  for (let i = 0; i < rs.length; i++)
    if (rs[i] != null && Math.abs(i - best) > away)
      rest = Math.max(rest, rs[i]);
  return { lag: (best - K + off) * step, r: rs[best], clear: rs[best] - rest };
}

/** How fast series `v` changes about each point: across the `k` points
    either side, each first averaged over them (null where any is). */
export function change(v, k = 2) {
  const avg = v.map((x, i) => {
    if (x == null) return null;
    let s = 0;
    for (let j = i - k; j <= i + k; j++) {
      if (v[j] == null) return null;
      s += v[j];
    }
    return s / (2 * k + 1);
  });
  return avg.map((x, i) =>
    avg[i - 1] != null && avg[i + 1] != null ? avg[i + 1] - avg[i - 1] : null,
  );
}

/** How far behind series `a` series `b` runs, up to `most` seconds either
    way (both on a grid every `step`): bestOf their agreement, or null. */
export const lagOf = (a, b, step, most = MOST) =>
  bestOf(agreement(a, b, step, most), step, most);

/** Sync for a take whose sound runs `lag` seconds behind its mouth
    (lagOf's): how much later its sound should play, to 10 ms. */
export const syncFor = (lag) => Math.round((LEAD - lag) * 100) / 100 || 0;

/* The take. */
const stoppedError = () =>
  Object.assign(new Error('Stopped.'), { stopped: true });

/** What's read from video file `blob` for its Sync, over up to `span`
    seconds from `from`: the grid's start `a` and length `n`, the voice's
    loudness on it, and the mouth at each frame (`times`, `mouth`, null
    where no face), or null where it has no picture or sound, or too
    little speech. `progress(0–1)`; `stopped()`. */
export async function readTake(
  blob,
  { from = 0, span = SPAN, progress, stopped = () => false } = {},
) {
  const mb = await import('mediabunny');
  const input = new mb.Input({
    source: new mb.BlobSource(blob),
    formats: mb.ALL_FORMATS,
  });
  let marker = null;
  try {
    const [video, sound] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
    ]).catch(() => [null, null]);
    if (
      !video ||
      !sound ||
      !(await video.canDecode()) ||
      !(await sound.canDecode())
    )
      return null;
    const len = await input.computeDuration();
    const a = clamp(from, 0, len),
      b = Math.min(len, a + span);
    const n = Math.floor((b - a) / STEP);
    if (n < 300) return null;

    // The voice: one channel, as loud as it is about each grid point.
    const parts = [];
    let start = null,
      rate = 0,
      count = 0;
    for await (const { buffer, timestamp } of new mb.AudioBufferSink(
      sound,
    ).buffers(a, b)) {
      if (stopped()) throw stoppedError();
      if (start == null) {
        start = timestamp;
        rate = buffer.sampleRate;
      }
      const mono = new Float32Array(buffer.length);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const ch = buffer.getChannelData(c);
        for (let i = 0; i < ch.length; i++)
          mono[i] += ch[i] / buffer.numberOfChannels;
      }
      parts.push(mono);
      count += mono.length;
    }
    if (start == null) return null;
    const samples = new Float32Array(count);
    let at = 0;
    for (const p of parts) {
      samples.set(p, at);
      at += p.length;
    }
    const loud = loudness(samples, rate, start, a, STEP, n);
    const peak = Math.max(...loud.filter((x) => x != null));
    if (!(peak > 0) || loud.filter((x) => x > peak * 0.15).length < n * SPOKEN)
      return null;
    progress?.(0.1);

    // The mouth, frame by frame, its picture made small to read quickly.
    const W = await video.getDisplayWidth(),
      H = await video.getDisplayHeight();
    const w = Math.min(W, 640),
      h = Math.max(2, Math.round((w * H) / W));
    marker = await markerOf();
    const times = [],
      mouth = [];
    let last = -1;
    for await (const { canvas, timestamp } of new mb.CanvasSink(video, {
      width: w,
      height: h,
      fit: 'fill',
      poolSize: 2,
    }).canvases(a, b)) {
      if (stopped()) throw stoppedError();
      last = Math.max(last + 1, Math.round(timestamp * 1000));
      times.push(timestamp);
      mouth.push(
        mouthOf(marker.detectForVideo(canvas, last)?.faceLandmarks?.[0], w, h),
      );
      progress?.(0.1 + 0.9 * clamp((timestamp - a) / (b - a), 0, 1));
    }
    return { a, n, loud, times, mouth, samples, rate, start };
  } finally {
    marker?.close?.();
    input.dispose?.();
  }
}

/** A take's Sync from what readTake read: `{ sd, r, clear, seen, sure }`,
    `sure` false where there's no one place they clearly agree; null with
    too few frames or too few with a face. */
export function syncOf({ a, n, loud, times, mouth }) {
  const seen = mouth.filter((m) => m != null).length;
  if (times.length < 30 || seen < times.length * SEEN) return null;
  // Both with their slow drift out (a second either side), slid against
  // each other; and how fast each changes (over 50 ms), slid too. Where
  // the two agreements average best.
  const k = Math.round(1 / STEP);
  const m = onGrid(times, mouth, a, STEP, n);
  const as = agreement(detrend(m, k), detrend(loud, k), STEP),
    fast = agreement(change(m), change(loud), STEP);
  const lag = bestOf(
    as.map((x, i) => (x == null || fast[i] == null ? null : (x + fast[i]) / 2)),
    STEP,
  );
  if (!lag) return null;
  const sd = syncFor(lag.lag);
  const short = n * STEP < LEAST;
  return {
    sd,
    r: lag.r,
    clear: lag.clear,
    seen: seen / times.length,
    short,
    least: LEAST,
    sure:
      !short && Math.abs(sd) <= LATEST && lag.r >= AGREE && lag.clear >= CLEAR,
  };
}

/** Sound › Sync for video file `blob` (a camera take): how much later its
    sound should play for its lips (seconds, + later, to 10 ms), measured
    over up to `span` seconds from `from`: `{ sd, r, clear, seen, sure }`,
    `sure` false where there's no one place they clearly agree; null where
    it can't tell at all (no face, or too little speech). `progress(0–1)`
    hears how far it's got; `stopped()` ends it (with an error marked
    `stopped`). */
export async function lipSync(blob, opts = {}) {
  const read = await readTake(blob, opts);
  return read && syncOf(read);
}
