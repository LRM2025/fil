import { levelsOf, quietOf } from './quiet.js';
import { speechOf } from './camTakes.js';

/* A take recorded again, on review (Recorder.jsx TakeTrim): its sound
   heard here before it goes up, where its speech starts and ends, and
   its fit: the part's stretch laid over it, slid along it, its ends
   optionally trimmed in. */

const r2 = (n) => Math.round(n * 100) / 100;
// The least of a take kept, or of its part's stretch over it (seconds).
export const CUT_LEAST = 0.3;

/** Take `blob`'s sound heard: { levels (dB every STEP), len, said
    ([start, end] of its speech, or null) }, or null when it has none or
    can't be decoded. */
export async function hearTake(blob) {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC || !blob?.size) return null;
  const ctx = new AC();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const planes = Array.from(
      { length: Math.min(2, buf.numberOfChannels) },
      (_, c) => buf.getChannelData(c),
    );
    const levels = levelsOf(planes, buf.sampleRate);
    const len = buf.duration;
    return { levels, len, said: speechOf(quietOf(levels), len) };
  } catch {
    return null;
  } finally {
    ctx.close?.().catch(() => {});
  }
}

/** Levels `levels` (dB every STEP) as `n` bars, each 0 to 1: the loudest
    in its stretch, from the file's floor to its loudest. */
export function barsOf(levels, n) {
  if (!levels?.length || !(n > 0)) return [];
  let lo = Infinity,
    hi = -Infinity;
  for (const v of levels) {
    if (v > -99) lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (!(hi > lo)) return Array(n).fill(0);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * levels.length) / n),
      b = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / n));
    let m = -Infinity;
    for (let k = a; k < b; k++) m = Math.max(m, levels[k]);
    out.push(
      Math.round(Math.min(1, Math.max(0, (m - lo) / (hi - lo))) * 100) / 100,
    );
  }
  return out;
}

/* A take's fit: its part's stretch, `span` seconds of the take's, laid
   over it from `off` seconds in (before its start when under 0), the
   take's frames filling it as they come, and trimmed in to `r` ([start,
   end], seconds into the stretch: [0, span] untrimmed). The take goes in
   from where the stretch starts, so whole and over the take it fills its
   part exactly, no gap before it or after. */
// A gap this short or shorter is none (seconds).
export const EXACT = 0.02;
// Speech further out of what's kept than this is cut off (seconds).
export const CUT_OFF = 0.08;

const clamp = (x, a, b) => Math.min(Math.max(x, a), b);

/** Where the stretch can slide over a take `len` seconds long, `span`
    long: [least, most] `off`. Over the take all the way when it's as long
    as the take or shorter, else all of the take within it. */
export const slideRange = (len, span) =>
  [Math.min(0, len - span), Math.max(0, len - span)].map(r2);

/** A take `len` seconds long, its speech `said` ([start, end] or null),
    fitted to its part's `span` seconds (its original's first word `w0`
    in): its first word where the original's is, moved only as far as
    keeps all its speech in, and no further than keeps the stretch over
    the take (slideRange). From its start with `quiet` (the quiet before
    its first word kept) or nothing heard. { off, r: [0, span] }. */
export function fitOf(said, len, span, w0 = 0, quiet = false) {
  const s = span > 0 ? span : len;
  const [lo, hi] = slideRange(len, s);
  let off = quiet || !said ? lo : said[0] - w0;
  if (said && !quiet && said[1] - said[0] <= s)
    off = clamp(off, said[1] - s, said[0]);
  return { off: r2(clamp(off, lo, hi)), r: [0, r2(s)] };
}
/** Fit `fit` of a take `len` seconds long to its part's `span`: the
    take's seconds that go in (`from`, `to`), where they start in the part
    (`lead`), the gaps they leave in it (`before`, `after`, seconds), the
    speech `said` they cut off (`cutStart`, `cutEnd`, seconds) and whether
    it all fits (`exact`). */
export function keptOf(fit, len, span, said = null) {
  const { off, r } = fit;
  const from = clamp(off + r[0], 0, len),
    to = clamp(off + r[1], from, len);
  const before = r2(from - off),
    after = r2(Math.max(0, off + span - to));
  const cutStart =
    said && said[0] < from - CUT_OFF
      ? r2(Math.min(said[1], from) - said[0])
      : 0;
  const cutEnd =
    said && said[1] > to + CUT_OFF ? r2(said[1] - Math.max(said[0], to)) : 0;
  return {
    from: r2(from),
    to: r2(to),
    lead: before,
    before,
    after,
    cutStart,
    cutEnd,
    exact: before <= EXACT && after <= EXACT && !cutStart && !cutEnd,
  };
}
// Kept after a whole take's last word (seconds).
const WHOLE_TAIL = 0.45;
/** The part's stretch that keeps all of a take `len` seconds long from fit
    `fit`, its speech `said`, no shorter than `span` (seconds of the take). */
export const wholeSpan = (fit, len, span, said) =>
  r2(
    Math.max(span, Math.min(len, said ? said[1] + WHOLE_TAIL : len) - fit.off),
  );
/** Fit `fit` of a take `len` seconds long slid `d` seconds along it, within
    slideRange. */
export function slideFit(fit, d, len, span) {
  const [lo, hi] = slideRange(len, span);
  return { ...fit, off: r2(clamp(fit.off + d, lo, hi)) };
}
/** Fit `fit` with its start (`end` 0) or end (1) trimmed in to the take's
    `t` seconds: within its stretch (`span`) and the take (`len`), and
    never closer to its other end than CUT_LEAST. */
export function trimFit(fit, end, t, len, span) {
  const x =
    clamp(t, Math.max(0, fit.off), Math.min(len, fit.off + span)) - fit.off;
  const r =
    end === 0
      ? [Math.min(x, fit.r[1] - CUT_LEAST), fit.r[1]]
      : [fit.r[0], Math.max(x, fit.r[0] + CUT_LEAST)];
  return { ...fit, r: [r2(Math.max(0, r[0])), r2(Math.min(span, r[1]))] };
}
/** What's wrong with fit `k` (keptOf's) in its part, worst first, each
    a short line: speech cut off, then gaps. */
export function fitTrouble(k, sec) {
  return [
    k.cutStart > 0 && `Cuts off ${sec(k.cutStart)} of speech at the start`,
    k.cutEnd > 0 && `Cuts off ${sec(k.cutEnd)} of speech at the end`,
    k.before > EXACT && `${sec(k.before)} gap at the start`,
    k.after > EXACT && `${sec(k.after)} gap at the end`,
  ].filter(Boolean);
}
