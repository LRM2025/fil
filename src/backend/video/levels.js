import { kFilters } from './loudness.js';

/* The video editor's level meters (Levels.jsx, under the stage): what the
   edit sounds like as it plays, read from the player's own sound on its
   way to the speakers (player.js bus), so its volumes and keyframes,
   fades, music lower under voices, muted and soloed lanes are all in it.
   Each side's peak (a bar that falls back slowly, its highest a moment
   held), whether it reached full scale (marked until it's clicked), and
   how loud its last three seconds were: short-term loudness, K-weighted
   as an export is measured (loudness.js), in LUFS.

   It's measured on the sound's own thread (an AudioWorklet), every
   sample, as two speakers play it (a 5.1 file's centre on both sides),
   and only while it plays; the meter reads it each frame, each reading
   once it's heard (the speakers, or Bluetooth headphones, play it a
   moment after it's made, as player.js now() has it). */

/** The meter's scale: from FLOOR to 0 dBFS, amber from AMBER, red from
    RED (where an export's peaks are held under: loudness.js CEILING). */
export const FLOOR = -60,
  AMBER = -6,
  RED = -1;
// The bars fall back this many dB a second; a peak's mark stays HOLD
// seconds, then falls as they do.
const FALL = 24,
  HOLD = 1.5;

/** What the meter measures, sample by sample: each side's peak since it
    was last read, whether each reached full scale, and the short-term
    loudness of the last 3 seconds (thirty 100 ms steps, ungated, as EBU
    R 128 has it). `f`: K-weighting's filters (loudness.js kFilters). It
    runs in the worklet (WORKLET, from its own source) as well as here,
    so it names nothing outside itself. */
export class LevelDsp {
  constructor(rate, f) {
    this.f = [...f[0].b, ...f[0].a, ...f[1].b, ...f[1].a];
    this.step = Math.max(1, Math.round(rate / 10));
    this.reset();
  }
  reset() {
    this.st = [new Float64Array(8), new Float64Array(8)];
    this.steps = new Float64Array(30);
    this.at = 0;
    this.had = 0;
    this.inStep = 0;
    this.acc = 0;
    this.peak = [0, 0];
    this.over = [0, 0];
  }
  // One sample of a side through both filters (shelf, then high pass).
  k(st, x) {
    const f = this.f;
    const y1 =
      f[0] * x + f[1] * st[0] + f[2] * st[1] - f[3] * st[2] - f[4] * st[3];
    st[1] = st[0];
    st[0] = x;
    st[3] = st[2];
    st[2] = y1;
    const y2 =
      f[5] * y1 + f[6] * st[4] + f[7] * st[5] - f[8] * st[6] - f[9] * st[7];
    st[5] = st[4];
    st[4] = y1;
    st[7] = st[6];
    st[6] = y2;
    return y2;
  }
  /** `n` samples of the left side `l` and the right `r` (Float32Arrays):
      one side alone is heard from both, none is silence. */
  add(l, r, n) {
    const [a, b] = this.st;
    let pl = this.peak[0],
      pr = this.peak[1];
    for (let i = 0; i < n; i++) {
      const x = l ? l[i] : 0;
      const ax = x < 0 ? -x : x;
      if (ax > pl) pl = ax;
      const y = this.k(a, x);
      if (r) {
        const z = r[i];
        const az = z < 0 ? -z : z;
        if (az > pr) pr = az;
        const w = this.k(b, z);
        this.acc += y * y + w * w;
      } else {
        if (ax > pr) pr = ax;
        this.acc += 2 * y * y;
      }
      if (++this.inStep === this.step) {
        this.steps[this.at] = this.acc / this.step;
        this.at = (this.at + 1) % this.steps.length;
        if (this.had < this.steps.length) this.had++;
        this.acc = 0;
        this.inStep = 0;
      }
    }
    // (At full scale: clipped.)
    if (pl >= 0.9999) this.over[0] = 1;
    if (pr >= 0.9999) this.over[1] = 1;
    this.peak[0] = pl;
    this.peak[1] = pr;
  }
  /** The short-term loudness (LUFS, -Infinity for silence), over as much
      of the last 3 seconds as it's heard. */
  lufs() {
    if (!this.had) return -Infinity;
    let z = 0;
    for (let i = 0; i < this.had; i++) z += this.steps[i];
    z /= this.had;
    return z > 0 ? -0.691 + 10 * Math.log10(z) : -Infinity;
  }
  /** [left peak, right peak, left at full scale, right at full scale
      (1/0), short-term LUFS], the peaks and full scale since the last
      read. */
  read() {
    const out = [
      this.peak[0],
      this.peak[1],
      this.over[0],
      this.over[1],
      this.lufs(),
    ];
    this.peak[0] = this.peak[1] = 0;
    this.over[0] = this.over[1] = 0;
    return out;
  }
}

/** The worklet: the meter's sums on the sound's thread, read out to it
    every 512 samples (about 90 times a second), each with the time on the
    sound's clock its last sample is at. */
export const WORKLET = `const Dsp = (${LevelDsp});
class FilLevels extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.dsp = new Dsp(sampleRate, o.processorOptions.f);
    this.n = 0;
    // Ended: never run again.
    this.port.onmessage = () => (this.done = true);
  }
  process(inputs) {
    if (this.done) return false;
    const ch = inputs[0] || [];
    this.dsp.add(ch[0], ch[1], ch[0] ? ch[0].length : 128);
    if ((this.n += 128) >= 512) {
      this.n = 0;
      this.port.postMessage([...this.dsp.read(), currentTime + 128 / sampleRate]);
    }
    return true;
  }
}
registerProcessor('fil-levels', FilLevels);
`;
let workletUrl = null;
/** How the meter's node hears the bus: as two speakers do, whatever the
    files' channels (a 5.1 file's centre heard on both sides, as it's
    played on a Mac's speakers). */
export const HEARS = {
  numberOfInputs: 1,
  numberOfOutputs: 1,
  outputChannelCount: [1],
  channelCount: 2,
  channelCountMode: 'explicit',
  channelInterpretation: 'speakers',
};
// Readings waiting to be heard, at most (a tab out of sight draws no
// frames, so none are taken meanwhile).
const MOST_DUE = 400;
// Each audio context's worklet, loaded once.
const loaded = new WeakMap();

/** dB of `v` (0–1 and up), FLOOR and below as FLOOR. */
export const dbOf = (v) =>
  v > 0 ? Math.max(FLOOR, 20 * Math.log10(v)) : FLOOR;
/** How far along the meter `db` is (0–1). */
export const along = (db) => Math.min(1, Math.max(0, (db - FLOOR) / -FLOOR));
/** A short-term loudness as the meter says it ("−18"), or "–". */
export const lufsText = (l) =>
  Number.isFinite(l) && l > -70
    ? (Math.round(l) < 0 ? '−' : '') + Math.abs(Math.round(l))
    : '–';

/** What the meter shows, from what it's heard: each side's bar (`bar`,
    dB) and held peak (`hold`, dB, `held` until when, seconds), whether
    each reached full scale (`over`, until it's cleared), the short-term
    loudness (`lufs`). */
export function newSeen() {
  return {
    bar: [FLOOR, FLOOR],
    hold: [FLOOR, FLOOR],
    held: [0, 0],
    over: [false, false],
    lufs: -Infinity,
  };
}
/** Of readings `due` ([left, right, left over, right over, LUFS, time],
    oldest first), those heard by `heard` on the sound's clock, taken out
    of it: their highest peaks, whether either side reached full scale, the
    last one's loudness (`lufs` when none is heard yet). */
export function heardOf(due, heard, lufs = -Infinity) {
  const out = { peak: [0, 0], over: [false, false], lufs };
  let n = 0;
  for (; n < due.length && due[n][5] <= heard; n++) {
    const d = due[n];
    if (d[0] > out.peak[0]) out.peak[0] = d[0];
    if (d[1] > out.peak[1]) out.peak[1] = d[1];
    if (d[2]) out.over[0] = true;
    if (d[3]) out.over[1] = true;
    out.lufs = d[4];
  }
  due.splice(0, n);
  return out;
}
/** Seen `s` moved on to `now` (seconds), `dt` after it was last: each
    bar up to `peak` (0–1 a side, the highest since) at once, or falling
    back, its held peak too once HOLD is over. Whether anything still
    shows above the floor (so there's more to draw). */
export function settle(s, peak, dt, now) {
  let more = false;
  for (let i = 0; i < 2; i++) {
    const p = dbOf(peak[i]);
    s.bar[i] = Math.max(p, s.bar[i] - FALL * dt);
    if (p >= s.hold[i]) {
      s.hold[i] = p;
      s.held[i] = now + HOLD;
    } else if (now > s.held[i])
      s.hold[i] = Math.max(s.bar[i], s.hold[i] - FALL * dt);
    if (s.bar[i] > FLOOR || s.hold[i] > FLOOR) more = true;
  }
  return more;
}

/** The meter on player `player`'s sound (its bus): `start()` while it
    plays, `stop()` once it doesn't, and what's been heard since it was
    last asked (`take()`: heardOf's). */
export class Levels {
  constructor(player) {
    this.player = player;
    this.due = [];
    this.lufs = -Infinity;
    this.on = false;
    this.seen = newSeen();
  }
  // The worklet's module, loaded once in the player's audio context.
  async ready() {
    const ac = this.player.store.audioContext();
    if (!ac.audioWorklet) return null;
    if (!loaded.has(ac)) {
      workletUrl ||= URL.createObjectURL(
        new Blob([WORKLET], { type: 'text/javascript' }),
      );
      loaded.set(ac, ac.audioWorklet.addModule(workletUrl));
    }
    await loaded.get(ac);
    return ac;
  }
  /** Hearing the player's sound from now (its last 3 seconds anew): a
      node of its own each time it plays, ended once it stops, so nothing
      runs on the sound's thread meanwhile (a node let go of but not
      ended goes on being run). */
  async start() {
    this.on = true;
    const ac = await this.ready().catch(() => null);
    if (!ac || !this.on || this.worklet) return;
    const w = new AudioWorkletNode(ac, 'fil-levels', {
      ...HEARS,
      processorOptions: { f: kFilters(ac.sampleRate) },
    });
    w.port.onmessage = (e) => {
      this.due.push(e.data);
      if (this.due.length > MOST_DUE)
        this.due.splice(0, this.due.length - MOST_DUE / 2);
    };
    // Pulled along with what's heard, silently.
    const mute = ac.createGain();
    mute.gain.value = 0;
    const bus = this.player.bus();
    this.due = [];
    this.lufs = -Infinity;
    bus.connect(w);
    w.connect(mute).connect(ac.destination);
    Object.assign(this, { ac, worklet: w, mute, wired: bus });
  }
  /** Not hearing it. (What it measured that isn't heard yet still shows,
      as it's heard.) */
  stop() {
    this.on = false;
    const w = this.worklet;
    if (!w) return;
    try {
      this.wired.disconnect(w);
    } catch {
      /* already let go */
    }
    w.disconnect();
    this.mute.disconnect();
    w.port.postMessage('end');
    this.worklet = this.mute = this.wired = null;
  }
  /** What's been heard since it was last asked: what was played up to
      the sound's clock less the time it takes to reach the ears. */
  take() {
    const ac = this.ac;
    const heard = ac
      ? ac.currentTime - (ac.baseLatency || 0) - (ac.outputLatency || 0)
      : 0;
    const out = heardOf(this.due, heard, this.lufs);
    this.lufs = out.lufs;
    return out;
  }
}
// Each player's meter (one for the stage).
const meters = new WeakMap();
/** Player `player`'s meter. */
export function levelsOf(player) {
  let m = meters.get(player);
  if (!m) meters.set(player, (m = new Levels(player)));
  return m;
}
