/* What a take's file says of its picture, read from its index, no frame decoded:
   when each frame shows, and how long its picture and sound run. MediaRecorder's
   files have frames at whatever time they came (older takes have freezes of 200
   to 400 ms baked in, recorded while the editor kept redrawing behind the
   recorder), so a gap between two frames' times IS a freeze; and under heavy load
   a picture has been seen to end before its sound. Neither can be fixed for free,
   so both are only found (takeCheck.js), the second as soon as the take's
   reviewed too (Recorder.jsx). */

// A gap this long is a freeze, or this many times the file's usual gap, for a
// camera that's slow in low light (s).
const FREEZE = 0.18,
  USUAL_TIMES = 4;
// A camera settles at its start and a recorder at its end: no freezes there (s).
const SETTLE = 1,
  ENDING = 0.3;

// The picture stops this long before the sound (s), for it to be said.
const SHORT = 0.25;
const r3 = (n) => Math.round(n * 1000) / 1000;

/** Frame times `stamps` (seconds, any order) as what's looked at: `step` the
    usual gap between frames, and `gaps`: [[when it stops, for how long]…]. */
export function gapsIn(stamps) {
  const t = [...stamps].sort((a, b) => a - b);
  if (t.length < 3) return { step: 0, gaps: [] };
  const diffs = [];
  for (let i = 1; i < t.length; i++) diffs.push(t[i] - t[i - 1]);
  const step = [...diffs].sort((a, b) => a - b)[Math.floor(diffs.length / 2)];
  const line = Math.max(FREEZE, step * USUAL_TIMES);
  const gaps = [];
  for (let i = 0; i < diffs.length; i++) {
    if (diffs[i] < line) continue;
    // (Not as the camera comes up, or as it stops.)
    if (t[i] < t[0] + SETTLE || t[i + 1] > t.at(-1) - ENDING) continue;
    gaps.push([r3(t[i]), r3(diffs[i])]);
  }
  return { step: r3(step), gaps };
}

/** Of take `f` (readFrames's), the freezes file seconds `from` to `to` show. */
export const freezesIn = (f, from, to) =>
  (f?.gaps || []).filter(([t, d]) => t + d > from && t < to);
/** How long before its sound take `f`'s picture stops (readFrames's, readEnds's),
    if it's enough to say, else 0. */
export const shortBy = (f) =>
  f?.picture > 0 && f.sound - f.picture >= SHORT ? r3(f.sound - f.picture) : 0;

/** What source `source` (Mediabunny's `mb`) holds: { step, gaps, picture (when its
    last frame ends), sound (its sound's end), frames }, or null when it has no
    picture. No frame's data is read, only the file's index. */
export async function readFrames(mb, source) {
  const input = new mb.Input({ source, formats: mb.ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) return null;
    const sink = new mb.EncodedPacketSink(video);
    const only = { metadataOnly: true };
    const stamps = [];
    let picture = 0;
    for await (const p of sink.packets(undefined, undefined, only)) {
      stamps.push(p.timestamp);
      picture = Math.max(picture, p.timestamp + p.duration);
    }
    const audio = await input.getPrimaryAudioTrack();
    const last = audio
      ? await new mb.EncodedPacketSink(audio).getPacket(Infinity, only)
      : null;
    return {
      ...gapsIn(stamps),
      picture: r3(picture),
      sound: last ? r3(last.timestamp + last.duration) : 0,
      frames: stamps.length,
    };
  } finally {
    input.dispose();
  }
}

/** Just how long source `source`'s picture and sound run: { picture, sound }, or
    null with no picture. For a take on review: no frame's looked at. */
export async function readEnds(mb, source) {
  const input = new mb.Input({ source, formats: mb.ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) return null;
    const only = { metadataOnly: true };
    const end = async (track) => {
      const p =
        track &&
        (await new mb.EncodedPacketSink(track).getPacket(Infinity, only));
      return p ? r3(p.timestamp + p.duration) : 0;
    };
    return {
      picture: await end(video),
      sound: await end(await input.getPrimaryAudioTrack()),
    };
  } finally {
    input.dispose();
  }
}

// Read at least this much at a time over the network (an index comes in pieces
// a few KB long); and the most of a file that's read, more or less, for its index:
// a file laid out so its index is the whole of it isn't worth it (bytes).
export const FRAME_BLOCK = 4 * 1024;
const LEAST_BUDGET = 512 * 1024,
  BUDGET_SHARE = 0.05;
export class TooDear extends Error {}

/** What reads a file `size` bytes long through `get(from, to)` (bytes from `from`
    to `to`, not including it, as a Uint8Array) only as asked, `first` its first
    FRAME_BLOCK if it's been read: `read(from, to)`, and `got.bytes` and `got.reads`
    saying what it took. It stops with TooDear past its budget. */
export function rangeReader(size, get, first = null) {
  const got = { bytes: first ? first.length : 0, reads: first ? 1 : 0 };
  const budget = Math.max(LEAST_BUDGET, size * BUDGET_SHARE);
  let held = first ? { from: 0, to: first.length, d: first } : null;
  const read = async (from, to) => {
    if (held && from >= held.from && to <= held.to)
      return held.d.subarray(from - held.from, to - held.from);
    const upto = Math.min(size, Math.max(to, from + FRAME_BLOCK));
    got.bytes += upto - from;
    got.reads++;
    if (got.bytes > budget)
      throw new TooDear('Its index is too much to read for this.');
    held = { from, to: upto, d: await get(from, upto) };
    return held.d.subarray(0, to - from);
  };
  return { read, got };
}
/** rangeReader as Mediabunny's source, with `got`. No read-ahead: Mediabunny's for
    a network would take in the whole of a fragmented file. */
export function rangeSource(mb, size, get, first = null) {
  const { read, got } = rangeReader(size, get, first);
  return {
    source: new mb.CustomSource({
      getSize: () => size,
      read,
      prefetchProfile: 'none',
      maxCacheSize: 2 * 1024 * 1024,
    }),
    got,
  };
}
