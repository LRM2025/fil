/* Sounds played (Play a sound and Stop sounds actions, logic.js): each
   file read and decoded once, played through the page's one audio
   context at its volume, once or over and over, heard everywhere or from
   a part (nearer and further, left and right, as the view moves round
   it). Browsers let a page make a sound only once someone has tapped,
   clicked or pressed a key on it: until then, a sound that loops waits
   and comes in with that first touch, fading up; one that plays once is
   let go. Muted, they go on silently, so unmuting brings back what's
   playing.

   createSounds({ resolve, size, camera, unlocked }) plays a scene's
   sounds: `resolve` gives a sound's address from its src (a library
   file's in the editor, may be a promise; its copy beside the page,
   downloaded); `size` how far (the scene's radius) a part's sound is heard at
   its full volume; `camera` the view, heard from; `unlocked` that someone has
   touched the page already (the editor's Preview, pressed). play(action, part)
   plays one (`part` the object it's heard from), stop(src) stops one or (none)
   all, unlock() as the page is first touched, mute(on), tick() each frame
   (where a part's sound comes from), preload(srcs), dispose(). `played` counts
   what started, for checks. */

const Ctx = () =>
  typeof window !== 'undefined'
    ? window.AudioContext || window.webkitAudioContext
    : null;
const Offline = () =>
  typeof window !== 'undefined'
    ? window.OfflineAudioContext || window.webkitOfflineAudioContext
    : null;

export function createSounds({
  resolve = (src) => src,
  size = 1,
  camera = null,
  unlocked = false,
} = {}) {
  let ctx = null;
  let master = null;
  let decoder = null;
  let muted = false;
  let ready = unlocked;
  let gone = false;
  let played = 0;
  const buffers = new Map();
  const playing = new Set();
  // Loops asked for before the first touch: [action, part].
  let waiting = [];
  const audio = () => {
    const C = Ctx();
    if (!ctx && C && !gone) {
      ctx = new C();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
    }
    return ctx;
  };
  // Decoded ahead, before the page has been touched (an audio context
  // made then only waits, and says so in the console): offline.
  const decode = (bytes) => {
    const O = Offline();
    if (!decoder && O && !ctx) decoder = new O(2, 1, 44100);
    const by = ctx || decoder || audio();
    return by
      ? new Promise((ok, no) => by.decodeAudioData(bytes, ok, no))
      : Promise.resolve(null);
  };
  const bufferOf = (src) => {
    if (!buffers.has(src))
      buffers.set(
        src,
        (async () => {
          const url = await resolve(src);
          if (!url) return null;
          const res = await fetch(url);
          if (!res.ok) return null;
          return await decode(await res.arrayBuffer());
        })().catch(() => null),
      );
    return buffers.get(src);
  };
  /** Where sound `x` is heard from, and the view hearing it, now. */
  const place = (x) => {
    if (!x.panner || !x.part) return;
    x.part.updateWorldMatrix(true, false);
    const e = x.part.matrixWorld.elements;
    const p = x.panner;
    if (p.positionX) {
      p.positionX.value = e[12];
      p.positionY.value = e[13];
      p.positionZ.value = e[14];
    } else p.setPosition(e[12], e[13], e[14]);
  };
  const hear = () => {
    const cam = typeof camera === 'function' ? camera() : camera;
    if (!ctx || !cam) return;
    cam.updateMatrixWorld();
    const m = cam.matrixWorld.elements;
    const l = ctx.listener;
    // Its place, the way it looks (−z) and its up (y).
    const at = [m[12], m[13], m[14]];
    const fwd = [-m[8], -m[9], -m[10]];
    const up = [m[4], m[5], m[6]];
    if (l.positionX) {
      l.positionX.value = at[0];
      l.positionY.value = at[1];
      l.positionZ.value = at[2];
      l.forwardX.value = fwd[0];
      l.forwardY.value = fwd[1];
      l.forwardZ.value = fwd[2];
      l.upX.value = up[0];
      l.upY.value = up[1];
      l.upZ.value = up[2];
    } else {
      l.setPosition(...at);
      l.setOrientation(...fwd, ...up);
    }
  };
  const start = async (a, part, fade) => {
    const buffer = await bufferOf(a.src);
    const c = buffer && audio();
    if (!c || gone) return;
    // (A sound looping already loops on, once.)
    if (a.loop && [...playing].some((x) => x.src === a.src && x.loop)) return;
    const node = c.createBufferSource();
    node.buffer = buffer;
    node.loop = !!a.loop;
    const gain = c.createGain();
    const volume = a.volume ?? 1;
    if (fade) {
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(volume, c.currentTime + 0.8);
    } else gain.gain.value = volume;
    node.connect(gain);
    let panner = null;
    if (part) {
      panner = c.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = Math.max(0.01, size);
      panner.rolloffFactor = 1;
      gain.connect(panner);
      panner.connect(master);
    } else gain.connect(master);
    const x = { src: a.src, loop: !!a.loop, node, gain, panner, part };
    playing.add(x);
    node.onended = () => playing.delete(x);
    place(x);
    hear();
    node.start();
    played++;
  };
  const end = (x, now = false) => {
    playing.delete(x);
    try {
      if (now || !ctx) x.node.stop();
      else {
        // Faded out, not cut (a cut clicks).
        x.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
        x.node.stop(ctx.currentTime + 0.2);
      }
    } catch {
      // (Stopped already.)
    }
  };
  return {
    get played() {
      return played;
    },
    /** The sounds playing now, by their src. */
    get playing() {
      return [...playing].map((x) => x.src);
    },
    get muted() {
      return muted;
    },
    get unlocked() {
      return ready;
    },
    /** Sound action `a` (logic.js) played, heard from object `part` when
        it's from a part. */
    play(a, part = null) {
      if (gone || !a?.src) return;
      if (!ready) {
        if (a.loop && !waiting.some(([w]) => w.src === a.src))
          waiting.push([a, part]);
        return;
      }
      start(a, part, false);
    },
    /** Sound `src` stopped (none: every sound). */
    stop(src = null) {
      waiting = waiting.filter(([w]) => src && w.src !== src);
      for (const x of [...playing]) if (!src || x.src === src) end(x);
    },
    /** The page touched: sounds may play from now on, those waiting fading up. */
    unlock() {
      if (ready || gone) return;
      ready = true;
      const c = audio();
      c?.resume?.().catch(() => {});
      const list = waiting;
      waiting = [];
      for (const [a, part] of list) start(a, part, true);
    },
    mute(on) {
      muted = !!on;
      if (master && ctx)
        master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.05);
    },
    /** Each sound read ahead, to play the moment it's asked for. */
    preload(srcs = []) {
      for (const s of srcs) bufferOf(s);
    },
    tick() {
      if (!playing.size) return;
      hear();
      for (const x of playing) place(x);
    },
    dispose() {
      gone = true;
      for (const x of [...playing]) end(x, true);
      waiting = [];
      ctx?.close?.().catch(() => {});
      ctx = null;
    },
  };
}
