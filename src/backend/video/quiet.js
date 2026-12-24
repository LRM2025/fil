/* Where a sound is quiet, measured from its decoded samples: the video
   editor's Remove pauses (tighten.js) cuts only where every voice is
   quiet, never from gaps between captions. The sound reader (sound.js)
   takes a file's loudness every STEP seconds as it reads its waveform
   (the RMS of each stretch, the louder channel's), and quietOf tells what
   is quiet from speech by the file's own levels: well under its loudest
   parts, over its floor, so a quiet room and a noisy one both work. What's
   kept is a small record a file (`{ v, len, at, floor, loud, q }`, `q` the
   quiet stretches as start, end, start, end… in seconds of the file),
   the same in the editor and on the server (server/videoEdits.js). */

export const STEP = 0.01;
const LOWEST = -100;
// Speech is this far under the file's loud parts at most, and this far
// over its floor at least (dB).
const UNDER_LOUD = 26,
  OVER_FLOOR = 9;
// Nothing in a file this quiet is said (a voice lane of someone silent).
const SILENT = -55;
// Sound shorter than BLIP in the quiet is a click, not speech; speech holds
// on HANG either side (its tail fades under the line); quiet shorter than
// MIN_QUIET isn't kept (seconds).
const BLIP = 0.04,
  HANG = 0.03,
  MIN_QUIET = 0.1;

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;

/** A loudness meter for a sound at `rate` with `frames` samples: `add`
    each channel's samples as they're decoded (the first at sample `at` of
    the file), then `levels()`, dB every STEP (the louder of the first two
    channels). */
export function meter(rate, frames) {
  const N = Math.max(1, Math.round(rate * STEP));
  const n = Math.max(1, Math.ceil(frames / N));
  const sq = [new Float64Array(n), new Float64Array(n)];
  return {
    add(ch, d, at, i0 = 0, i1 = d.length) {
      if (ch > 1) return;
      const s = sq[ch];
      let q = Math.max(i0, -at);
      while (q < i1) {
        const k = Math.floor((at + q) / N);
        if (k >= n) break;
        const stop = Math.min(i1, (k + 1) * N - at);
        let acc = 0;
        for (; q < stop; q++) acc += d[q] * d[q];
        s[k] += acc;
      }
    },
    levels() {
      const out = new Float32Array(n);
      for (let k = 0; k < n; k++)
        out[k] = Math.max(
          LOWEST,
          10 * Math.log10(Math.max(sq[0][k], sq[1][k]) / N + 1e-12),
        );
      return out;
    },
  };
}

/** The levels of channels `planes` (Float32Arrays) at `rate`, as `meter`
    gives them. */
export function levelsOf(planes, rate) {
  const m = meter(rate, planes[0]?.length || 0);
  planes.slice(0, 2).forEach((d, c) => m.add(c, d, 0));
  return m.levels();
}

/** Levels `levels` (dB every `step` s) as a quiet record: the line between
    quiet and speech (`at`, dB), the file's floor and loud parts, and its
    quiet stretches `q` (start, end, … in seconds). */
export function quietOf(levels, step = STEP) {
  const n = levels.length;
  const len = r2(n * step);
  if (!n) return { v: 1, len: 0, at: 0, floor: LOWEST, loud: LOWEST, q: [] };
  const sorted = Float32Array.from(levels).sort();
  const pick = (p) => sorted[Math.min(n - 1, Math.floor(p * n))];
  const floor = pick(0.1),
    loud = pick(0.995);
  // Nothing said: quiet throughout.
  if (loud < SILENT)
    return {
      v: 1,
      len,
      at: r1(loud + 1),
      floor: r1(floor),
      loud: r1(loud),
      q: [0, len],
    };
  const at = Math.max(floor + OVER_FLOOR, loud - UNDER_LOUD);
  const said = new Uint8Array(n);
  for (let k = 0; k < n; k++) said[k] = levels[k] >= at ? 1 : 0;
  // Clicks in the quiet aren't speech.
  const blip = Math.max(1, Math.round(BLIP / step));
  for (let k = 0; k < n; ) {
    if (!said[k]) {
      k++;
      continue;
    }
    let e = k;
    while (e < n && said[e]) e++;
    if (e - k < blip && k > 0 && e < n) said.fill(0, k, e);
    k = e;
  }
  // Speech's edges held a moment longer.
  const hang = Math.round(HANG / step);
  const held = said.slice();
  for (let k = 0; k < n; k++) {
    if (!said[k]) continue;
    if (k > 0 && !said[k - 1]) held.fill(1, Math.max(0, k - hang), k);
    if (k < n - 1 && !said[k + 1])
      held.fill(1, k + 1, Math.min(n, k + 1 + hang));
  }
  const q = [];
  const least = Math.round(MIN_QUIET / step);
  for (let k = 0; k < n; ) {
    if (held[k]) {
      k++;
      continue;
    }
    let e = k;
    while (e < n && !held[e]) e++;
    if (e - k >= least) q.push(r2(k * step), r2(Math.min(len, e * step)));
    k = e;
  }
  return { v: 1, len, at: r1(at), floor: r1(floor), loud: r1(loud), q };
}

/** What's kept for a file with no sound (a camera's video): nothing to
    measure, so it's no voice. */
/* Stop on time (Recorder.jsx): a take recorded again runs to its part's
   length, then on to the first pause, so it never ends mid-word or while
   you're still reading. */
// The pause it ends on (longer than a breath between sentences), and the
// most it runs past its part while you talk on (seconds, or this share of a
// long part).
export const PAUSE_HOLD = 1.2,
  PAUSE_MOST = 15,
  PAUSE_SHARE = 0.5;

/** Stop on time for a take `target` seconds long, told the microphone's
    level as it records (`hear(db, t)`: dB, `t` seconds into the take):
    `stop(t)` once it's at `target` or past it and has been quiet
    PAUSE_HOLD (as quietOf judges quiet, by what it's heard so far), or
    PAUSE_MOST (PAUSE_SHARE of a long part) past it. With nothing heard it
    stops at `target`. */
export function pauseStop(target) {
  // Its levels counted a dB at a time, for its floor and loud parts.
  const bins = new Uint32Array(-LOWEST + 1);
  let n = 0,
    said = -Infinity;
  const pick = (p) => {
    let k = Math.floor(p * n);
    for (let i = 0; i < bins.length; i++)
      if ((k -= bins[i]) < 0) return LOWEST + i;
    return 0;
  };
  return {
    hear(db, t) {
      const v = Math.max(LOWEST, Math.min(0, db));
      bins[Math.round(v - LOWEST)]++;
      n++;
      // (Till it's heard real quiet, anything over SILENT is said.)
      const floor = pick(0.1),
        loud = pick(0.995);
      if (
        v >= SILENT &&
        (loud - floor < OVER_FLOOR + 3 ||
          v >= Math.max(floor + OVER_FLOOR, loud - UNDER_LOUD))
      )
        said = t;
    },
    stop: (t) =>
      t >= target &&
      (t >= target + Math.max(PAUSE_MOST, target * PAUSE_SHARE) ||
        t - Math.max(said, 0) >= PAUSE_HOLD),
  };
}

export const NO_SOUND = { v: 1, none: true, len: 0, q: [] };
/** Whether quiet record `rec` (null for a file with no sound) has nothing to
    hear: no sound at all, or none loud enough to be said (quietOf). A steady
    loud sound can be quiet throughout too, by its own levels: it isn't this. */
export const nothingHeard = (rec) =>
  !rec?.len || (rec.loud < SILENT && rec.q?.length === 2);
/** Quiet record `raw` as kept (from a file or a request), or null. */
export function normQuiet(raw) {
  if (raw?.none === true) return NO_SOUND;
  if (
    !raw ||
    typeof raw !== 'object' ||
    !Array.isArray(raw.q) ||
    raw.q.length % 2 ||
    raw.q.length > 400000
  )
    return null;
  const len = Number(raw.len);
  if (!(len >= 0) || len > 4 * 3600) return null;
  const q = [];
  let last = -1;
  for (let i = 0; i < raw.q.length; i += 2) {
    const a = Number(raw.q[i]),
      b = Number(raw.q[i + 1]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < last - 1e-6 || b < a)
      return null;
    q.push(r2(a), r2(b));
    last = b;
  }
  const db = (v) =>
    Number.isFinite(Number(v))
      ? r1(Math.max(LOWEST, Math.min(0, Number(v))))
      : LOWEST;
  return {
    v: 1,
    len: r2(len),
    at: db(raw.at),
    floor: db(raw.floor),
    loud: db(raw.loud),
    q,
  };
}

/** Quiet record `rec`'s stretches as [start, end] pairs. */
export const quietSpans = (rec) => {
  const out = [];
  for (let i = 0; i + 1 < (rec?.q?.length || 0); i += 2)
    out.push([rec.q[i], rec.q[i + 1]]);
  return out;
};
