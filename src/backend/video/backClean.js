/* A light clean of words put back from a recording (lostWords.js): they're
   the raw voice raised to match the clean sound around them, so the room comes
   up under them, out of a clean sound that's otherwise silent. Here the room,
   as measured in the seconds around the word, is taken down a little, in the
   tab, free, the same for the preview and exports (both play this one
   result). It's meant to be conservative: Studio Sound taking quiet words out
   is what this all exists to fix, so a word's quiet end counts for more than a
   quiet room, and where the room can't be told from the voice, it's left. */

// Each frame about this long, overlapping 3 in 4 (s).
const FRAME_S = 0.021;
// The quietest share of the frames around a word: the room, if they're quiet
// enough to be; and how much over its voice must be not to be taken for it.
const ROOM_SHARE = 0.15,
  ROOM_MOST = -38,
  UNDER_VOICE = 18,
  OVER = 2;
// At most this much off the room; where a frame is plainly voice, this much
// (a word's quiet end stays, its harmonics and breath included) (dB).
const MOST_OFF = -10,
  VOICE_OFF = -4;
// A frame this far over the room is plainly voice (dB).
const VOICE_OVER = 10;
// Rumble: below these it's taken down all the way, to nothing off (Hz).
const RUMBLE = [55, 80];
// How fast a sound's let go of: its gain falls by at most this a frame (a word
// dies away over tens of milliseconds; its end isn't chopped).
const LET_GO = 0.82;
// What a word keeps: if it lost more than this, the clean is halved (dB).
const KEEPS = -1.5;

// How much of the recording either side of a word it's measured in (s).
export const ROOM_AROUND = 1.5;

const db = (p) => 10 * Math.log10(p + 1e-12);
const up = (d) => 10 ** (d / 20);

function fftInto(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k,
          q = p + len / 2;
        const tr = re[q] * cr - im[q] * ci,
          ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
        const nc = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nc;
      }
    }
  }
}
/** The frame length for `rate`: a power of two, about FRAME_S. */
const frameLen = (rate) => 2 ** Math.round(Math.log2(rate * FRAME_S));

/** Each frame of `d`'s power by bin: { frames: Float32Array[], N, hop, win }.
    (Frames start a frame before the samples, so every sample has its four.) */
function spectra(d, rate) {
  const N = frameLen(rate),
    hop = N / 4;
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = Math.sin((Math.PI * (i + 0.5)) / N);
  const out = [];
  const re = new Float32Array(N),
    im = new Float32Array(N);
  for (let s = -N + hop; s < d.length; s += hop) {
    for (let i = 0; i < N; i++) {
      const x = s + i;
      re[i] = (x >= 0 && x < d.length ? d[x] : 0) * win[i];
      im[i] = 0;
    }
    fftInto(re, im);
    const p = new Float32Array(N / 2 + 1);
    for (let k = 0; k <= N / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k];
    out.push({ s, p, re: re.slice(0, N / 2 + 1), im: im.slice(0, N / 2 + 1) });
  }
  return { frames: out, N, hop, win };
}
// A frame's level (dB of a sample's power), as its window's power counts it.
const levelOf = (p, N) => {
  let sum = 0;
  for (let k = 0; k < p.length; k++)
    sum += p[k] * (k === 0 || k === p.length - 1 ? 1 : 2);
  return db(sum / (N * N * 0.5));
};

/** What the room sounds like in `frames` (spectra's), by bin, and how loud:
    { room, level }, or null where nothing around is quiet enough to be it,
    or far enough under the voice (with words all around, the quietest frames
    are the quiet ends of words). */
export function roomOf(frames, N) {
  if (frames.length < 8) return null;
  const levels = frames.map((f) => levelOf(f.p, N));
  const sorted = [...levels].sort((a, b) => a - b);
  const line = sorted[Math.floor(frames.length * ROOM_SHARE)];
  const level = line;
  if (
    level > ROOM_MOST ||
    sorted[Math.floor(frames.length * 0.95)] - level < UNDER_VOICE
  )
    return null;
  const quiet = frames.filter((_, i) => levels[i] <= line);
  const room = new Float32Array(frames[0].p.length);
  for (const f of quiet)
    for (let k = 0; k < room.length; k++) room[k] += f.p[k];
  for (let k = 0; k < room.length; k++) room[k] /= quiet.length;
  return { room, level };
}

// Samples back from each frame's bins taken down by its gains.
function rebuilt(sp, gains, length) {
  const { frames, N, win } = sp;
  const out = new Float32Array(length);
  const re = new Float32Array(N),
    im = new Float32Array(N);
  // (Sine windows at 3 in 4 overlapping sum to 2, in and out.)
  frames.forEach((f, t) => {
    const g = gains[t];
    for (let k = 0; k <= N / 2; k++) {
      re[k] = f.re[k] * g[k];
      im[k] = -f.im[k] * g[k];
      if (k && k < N / 2) {
        re[N - k] = re[k];
        im[N - k] = -im[k];
      }
    }
    fftInto(re, im);
    for (let i = 0; i < N; i++) {
      const x = f.s + i;
      if (x >= 0 && x < length) out[x] += (re[i] / N) * win[i] * 0.5;
    }
  });
  return out;
}

// The gain of each bin of each frame.
function gainsFor(sp, rate, room, level, most, voice) {
  const { frames, N } = sp;
  const hz = rate / N;
  const low = most,
    high = voice;
  const gains = [];
  let last = null;
  for (const f of frames) {
    const g = new Float32Array(f.p.length);
    const over = levelOf(f.p, N) - level;
    // Plainly voice: taken down less, in step with how far over the room.
    const w = Math.max(0, Math.min(1, over / VOICE_OVER));
    const floor = up(low + (high - low) * w);
    for (let k = 0; k < g.length; k++) {
      const r = room[k] * OVER;
      const x = f.p[k] > 0 ? Math.max(0, 1 - r / f.p[k]) : 0;
      g[k] = Math.max(floor, Math.sqrt(x));
    }
    // Across neighbouring bins: no lone bins singing.
    const s = new Float32Array(g.length);
    for (let k = 0; k < g.length; k++) {
      const a = g[Math.max(0, k - 1)],
        b = g[k],
        c = g[Math.min(g.length - 1, k + 1)];
      s[k] = (a + 2 * b + c) / 4;
    }
    // Rumble goes, whatever else.
    for (let k = 0; k < s.length; k++) {
      const f0 = k * hz;
      if (f0 < RUMBLE[1])
        s[k] *=
          f0 <= RUMBLE[0]
            ? 0.1
            : 0.1 + (0.9 * (f0 - RUMBLE[0])) / (RUMBLE[1] - RUMBLE[0]);
    }
    // A sound's let go of slowly.
    if (last)
      for (let k = 0; k < s.length; k++)
        s[k] = Math.max(s[k], last[k] * LET_GO);
    gains.push(s);
    last = s;
  }
  return gains;
}
const energyOver = (d, a, b) => {
  let s = 0;
  for (let i = a; i < b; i++) s += d[i] * d[i];
  return s;
};
/** Mono samples `d` at `rate` with the room down, those from `from` to `to`
    (sample numbers) being what's kept, the rest being the room around them to
    measure: the same length as `d`. `d` itself where nothing's taken for
    the room. */
export function roomDown(d, rate, from = 0, to = d.length) {
  const sp = spectra(d, rate);
  const r = roomOf(sp.frames, sp.N);
  if (!r) return d;
  let most = MOST_OFF;
  let voice = VOICE_OFF;
  for (let round = 0; round < 3; round++) {
    const out = rebuilt(
      sp,
      gainsFor(sp, rate, r.room, r.level, most, voice),
      d.length,
    );
    // What the word keeps, by its voice's frames.
    const keeps =
      db(energyOver(out, from, to) + 1e-12) -
      db(energyOver(d, from, to) + 1e-12);
    if (keeps >= KEEPS) return out;
    most /= 2;
    voice /= 2;
  }
  return d;
}

/** The stretch `got` ({ buf, at }: an AudioBuffer of the recording, from `at`
    seconds into it) with the room down, for playing `p` to `q` seconds of it:
    { buf, at, end }, as MediaStore's parts are. */
export function cleanedPart(got, p, q) {
  const { buf, at } = got;
  const rate = buf.sampleRate;
  const a = Math.max(0, Math.round((p - ROOM_AROUND - at) * rate)),
    b = Math.min(buf.length, Math.round((q + ROOM_AROUND - at) * rate));
  const from = Math.round((p - at) * rate) - a,
    to = Math.round((q - at) * rate) - a;
  const out = new AudioBuffer({
    length: b - a,
    numberOfChannels: buf.numberOfChannels,
    sampleRate: rate,
  });
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch).subarray(a, b);
    out.copyToChannel(roomDown(d, rate, from, to), ch);
  }
  return { buf: out, at: at + a / rate, end: q };
}
