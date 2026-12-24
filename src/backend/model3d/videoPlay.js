import {
  Box3,
  Matrix3,
  Matrix4,
  SRGBColorSpace,
  Vector3,
  VideoTexture,
} from 'three';
import { videoClock, videoScale, videosOf } from './videoKinds.js';

/* Videos on parts, playing (fil.videos, videoKinds.js): each a <video>
   drawn on its part's own material, its program changed as it's made
   (onBeforeCompile), so the part keeps its own material underneath (the
   GLB keeps it plain, and recolouring it still works) and the video
   shows over it where it lands: across the part's face as seen from its
   front (flat: its thinnest side its facing), or along its own UVs
   (surface), filling it, fitting in it (the part's own colour around it)
   or stretched, turned and mirrored. Lit as the part's colour, and
   shining as a screen does by its glow.

   createVideos(root, { resolve, quiet }) plays model `root`'s: `resolve`
   gives a video's address from its src (a library file's, in the editor; its
   copy beside the page, downloaded); `quiet` keeps them muted (the editor, but
   Preview). Ticked each frame, it puts them on their parts (as they change),
   starts those that play as the scene opens after their delay, and plays,
   pauses or stops one as an interaction asks; a scene timeline puts each where
   its keys say (set); a render seeks each to where it is at its frame's time
   and waits for that frame (at); out of sight, those playing pause until it's
   back (away). */

const put = (src, at, code, before = false) =>
  src.includes(at)
    ? src.replace(at, before ? `${code}\n${at}` : `${at}\n${code}`)
    : src;
function videoProgram(sh) {
  sh.vertexShader = put(
    sh.vertexShader,
    '#include <common>',
    'uniform mat4 uFilVidP;\nuniform mat3 uFilVidS;\nuniform float uFilVidFlat;\nvarying vec2 vFilVidUv;\nvarying float vFilVidFace;',
  );
  // Flat: only on faces looking the way the part faces (not its edges).
  sh.vertexShader = put(
    sh.vertexShader,
    '#include <begin_vertex>',
    'vFilVidUv = uFilVidFlat > 0.5 ? (uFilVidP * vec4(position, 1.0)).xy : (uFilVidS * vec3(uv, 1.0)).xy;\nvFilVidFace = uFilVidFlat > 0.5 ? abs((uFilVidP * vec4(normalize(normal), 0.0)).z) : 1.0;',
  );
  let f = put(
    sh.fragmentShader,
    '#include <common>',
    'uniform sampler2D uFilVid;\nuniform mat3 uFilVidM;\nuniform float uFilVidOn;\nuniform float uFilVidGlow;\nuniform float uFilVidHole;\nvarying vec2 vFilVidUv;\nvarying float vFilVidFace;',
  );
  // Where on the video this is (outside it: the part's own colour).
  f = put(
    f,
    '#include <color_fragment>',
    /* glsl */ `vec2 fvUv = (uFilVidM * vec3(vFilVidUv, 1.0)).xy;
float fvIn = uFilVidOn * step(0.5, vFilVidFace) * step(0.0, fvUv.x) * step(fvUv.x, 1.0) * step(0.0, fvUv.y) * step(fvUv.y, 1.0);
vec3 fvC = texture2D(uFilVid, clamp(fvUv, 0.0, 1.0)).rgb;
diffuseColor.rgb = mix(diffuseColor.rgb, fvC, fvIn);`,
  );
  // Shining as a screen does: its own colour, whatever lights it.
  f = put(
    f,
    '#include <opaque_fragment>',
    'outgoingLight = mix(outgoingLight, fvC, fvIn * uFilVidGlow);',
    true,
  );
  // A hole where a live page shows through (webPlay.js: the page in a
  // frame behind the canvas), what's in front still drawn over it.
  f = put(
    f,
    '#include <dithering_fragment>',
    'if (uFilVidHole > 0.5 && fvIn > 0.5) gl_FragColor = vec4(0.0);',
  );
  sh.fragmentShader = f;
}

/* Each dressed material → { fn, uniforms }. */
const dressedBy = new WeakMap();
/** Material `mat` with the program that draws a picture over it (its
    uniforms: the picture, where on it, flat or along its surface, shown
    yet, its glow, a hole). */
export function dress(mat) {
  let L = dressedBy.get(mat);
  if (L && mat.onBeforeCompile === L.fn) return L;
  const uniforms = L?.uniforms || {
    uFilVid: { value: null },
    uFilVidM: { value: new Matrix3() },
    uFilVidS: { value: new Matrix3() },
    uFilVidP: { value: new Matrix4() },
    uFilVidFlat: { value: 1 },
    uFilVidOn: { value: 0 },
    uFilVidGlow: { value: 1 },
    uFilVidHole: { value: 0 },
  };
  const fn = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    videoProgram(sh);
  };
  mat.onBeforeCompile = fn;
  mat.customProgramCacheKey = () => 'fil-video';
  mat.needsUpdate = true;
  L = { fn, uniforms };
  dressedBy.set(mat, L);
  return L;
}
export function undress(mat) {
  const L = dressedBy.get(mat);
  if (!L) return;
  dressedBy.delete(mat);
  if (mat.onBeforeCompile === L.fn) {
    delete mat.onBeforeCompile;
    delete mat.customProgramCacheKey;
    mat.needsUpdate = true;
  }
}
export const materialsOf = (o) =>
  (Array.isArray(o.material) ? o.material : [o.material]).filter(
    (m) => m?.isMaterial && !m.isShaderMaterial,
  );

const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const box = new Box3();
const one = new Box3();
const partInv = new Matrix4();
const rel = new Matrix4();
const scale = new Vector3();
const size = new Vector3();
const mid = new Vector3();

/** Part `part`'s face as video `v` lands on it flat: its meshes, the
    matrix from each one's own place to where on the face (0–1 across and
    up), and the face's size (its own units, scaled as it's shown). The
    face is its two longer sides (the thinnest its facing); across is x,
    else z, up is y, else z (away, for a part lying down). */
export function faceOf(part, meshes) {
  partInv.copy(part.matrixWorld).invert();
  box.makeEmpty();
  const rels = [];
  for (const mesh of meshes) {
    const g = mesh.geometry;
    g.boundingBox || g.computeBoundingBox();
    const r = new Matrix4().multiplyMatrices(partInv, mesh.matrixWorld);
    rels.push(r);
    box.union(one.copy(g.boundingBox).applyMatrix4(r));
  }
  if (box.isEmpty()) return null;
  part.getWorldScale(scale);
  box
    .getSize(size)
    .multiply(
      scale.set(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z)),
    );
  box.getCenter(mid);
  const d = size.toArray();
  const thin = d.indexOf(Math.min(...d));
  const across = thin === 0 ? 2 : 0;
  const up = thin === 1 ? 2 : 1;
  // Lying down, the video's top is away from the front (−z); facing +x,
  // its right is −z.
  const su = thin === 0 ? -1 : 1;
  const sv = thin === 1 ? -1 : 1;
  const own = [
    box.max.x - box.min.x,
    box.max.y - box.min.y,
    box.max.z - box.min.z,
  ];
  const c = mid.toArray();
  const face = new Matrix4();
  const e = face.elements;
  // Rows (column-major): u = su·(p[across] − c)/len + 0.5, v likewise.
  e.fill(0);
  e[across * 4 + 0] = su / Math.max(1e-6, own[across]);
  e[12] = 0.5 - (su * c[across]) / Math.max(1e-6, own[across]);
  e[up * 4 + 1] = sv / Math.max(1e-6, own[up]);
  e[13] = 0.5 - (sv * c[up]) / Math.max(1e-6, own[up]);
  // (Its third row: how much a direction goes the way it faces.)
  e[thin * 4 + 2] = 1;
  e[15] = 1;
  // (`frame`: where the face is in the part, for a page laid on it.)
  return {
    W: d[across],
    H: d[up],
    at: rels.map((r) => new Matrix4().multiplyMatrices(face, r)),
    frame: { c, own, across, up, thin, su, sv },
  };
}

/** Part `part`'s surface as its UVs lay it out: the matrix from its UVs
    to 0–1 across their range, and about how large that range is (from
    how far a step in its UVs goes on the part, as it's shown). */
export function surfaceOf(part, meshes) {
  let u0 = Infinity,
    v0 = Infinity,
    u1 = -Infinity,
    v1 = -Infinity;
  let du = 0,
    dv = 0,
    weight = 0;
  const p = [new Vector3(), new Vector3(), new Vector3()];
  const e1 = new Vector3(),
    e2 = new Vector3(),
    a = new Vector3(),
    b = new Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    if (!uv) continue;
    for (let i = 0; i < uv.count; i++) {
      const x = uv.getX(i),
        y = uv.getY(i);
      if (x < u0) u0 = x;
      if (x > u1) u1 = x;
      if (y < v0) v0 = y;
      if (y > v1) v1 = y;
    }
    // A step in its UVs, on the part (a sample of its triangles).
    const idx = g.index;
    const tris = Math.floor((idx ? idx.count : pos.count) / 3);
    const stride = Math.max(1, Math.floor(tris / 1500));
    for (let t = 0; t < tris; t += stride) {
      const ids = [0, 1, 2].map((k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k));
      ids.forEach((id, k) =>
        p[k].fromBufferAttribute(pos, id).applyMatrix4(mesh.matrixWorld),
      );
      const [s0, t0, s1, t1, s2, t2] = ids.flatMap((id) => [
        uv.getX(id),
        uv.getY(id),
      ]);
      const d1u = s1 - s0,
        d1v = t1 - t0,
        d2u = s2 - s0,
        d2v = t2 - t0;
      const det = d1u * d2v - d2u * d1v;
      if (Math.abs(det) < 1e-12) continue;
      e1.subVectors(p[1], p[0]);
      e2.subVectors(p[2], p[0]);
      const area = a.crossVectors(e1, e2).length();
      a.copy(e1)
        .multiplyScalar(d2v)
        .addScaledVector(e2, -d1v)
        .divideScalar(det);
      b.copy(e2)
        .multiplyScalar(d1u)
        .addScaledVector(e1, -d2u)
        .divideScalar(det);
      du += a.length() * area;
      dv += b.length() * area;
      weight += area;
    }
  }
  if (!(u1 > u0) || !(v1 > v0)) return null;
  const S = new Matrix3().set(
    1 / (u1 - u0),
    0,
    -u0 / (u1 - u0),
    0,
    1 / (v1 - v0),
    -v0 / (v1 - v0),
    0,
    0,
    1,
  );
  const W = weight ? (u1 - u0) * (du / weight) : 1;
  const H = weight ? (v1 - v0) * (dv / weight) : 1;
  return { W, H, S };
}

/** From where on the face (0–1) to where on video `v`: turned, mirrored,
    then filled, fitted or stretched across a face `W` × `H`. */
export function videoMatrix(v, W, H, out = new Matrix3()) {
  const k = videoScale(v, W, H);
  const a = (-v.turn * Math.PI) / 180;
  const c = Math.round(Math.cos(a)),
    s = Math.round(Math.sin(a));
  const fx = v.flip ? -1 : 1;
  // p' = 0.5 + K·F·R·(p − 0.5)
  const m00 = k.x * fx * c,
    m01 = -k.x * fx * s,
    m10 = k.y * s,
    m11 = k.y * c;
  return out.set(
    m00,
    m01,
    0.5 - 0.5 * (m00 + m01),
    m10,
    m11,
    0.5 - 0.5 * (m10 + m11),
    0,
    0,
    1,
  );
}

/** Model `root`'s videos playing (see above). */
export function createVideos(
  root,
  { resolve = (src) => src, quiet = false } = {},
) {
  // part id → { v, el, tex, ready, wait, loud, driven, gone }
  const players = new Map();
  let kept = null;
  let loud = !quiet;
  // Started (the scene open): one added since plays as it would have.
  let started = false;
  const dressed = new Set();
  let unmuteOn = false;
  const unmute = () => {
    unmuteOn = false;
    for (const P of players.values())
      if (P.v.sound && loud && P.blocked)
        ((P.el.muted = false), (P.blocked = false));
  };
  // Out of sight (filScene.js): what would play waits until it's back.
  let hidden = false;
  const tryPlay = (P) => {
    if (hidden) return void (P.resume = true);
    if (!P.el.src) return void (P.later = true);
    const go = P.el.play();
    go?.catch?.(() => {
      // Its sound needs a click first: muted until there is one.
      if (P.el.muted) return;
      P.el.muted = true;
      P.blocked = true;
      P.el.play().catch(() => {});
      if (!unmuteOn && typeof document !== 'undefined') {
        unmuteOn = true;
        document.addEventListener('pointerdown', unmute, {
          once: true,
          capture: true,
        });
        document.addEventListener('keydown', unmute, {
          once: true,
          capture: true,
        });
      }
    });
  };
  const tune = (P) => {
    P.el.loop = P.v.loop;
    P.el.muted = !loud || !P.v.sound || !!P.blocked;
    P.el.volume = P.v.volume;
  };
  function make(id, v) {
    const el = document.createElement('video');
    el.crossOrigin = 'anonymous';
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.muted = true;
    el.preload = 'auto';
    const tex = new VideoTexture(el);
    tex.colorSpace = SRGBColorSpace;
    const P = {
      id,
      v,
      el,
      tex,
      ready: false,
      wait: null,
      later: false,
      driven: false,
      gone: false,
    };
    el.addEventListener('loadeddata', () => {
      P.ready = true;
      tex.needsUpdate = true;
    });
    tune(P);
    Promise.resolve(resolve(v.src))
      .then((url) => {
        if (P.gone || !url) return;
        el.src = url;
        el.load();
        if (P.later) {
          P.later = false;
          tryPlay(P);
        }
      })
      .catch(() => {});
    return P;
  }
  function drop(P) {
    P.gone = true;
    P.el.pause();
    P.el.removeAttribute('src');
    P.el.load();
    P.tex.dispose();
  }
  /** The players as the file says (each made once, its settings kept up to date). */
  function sync() {
    const raw = root?.userData?.fil?.videos;
    if (raw === kept) return;
    kept = raw;
    const want = videosOf(root);
    for (const [id, P] of players)
      if (!want[id] || want[id].src !== P.v.src) {
        drop(P);
        players.delete(id);
      }
    for (const [id, v] of Object.entries(want)) {
      const P = players.get(id);
      if (!P) {
        const made = make(id, v);
        if (started && v.play === 'start') made.wait = v.delay;
        players.set(id, made);
      } else {
        // Waiting now: on its first frame; playing at the start now: as it would.
        if (v.play !== P.v.play && !P.driven) {
          if (v.play === 'wait') {
            P.wait = null;
            at0(P);
          } else if (started) P.wait = v.delay;
        }
        P.v = v;
        tune(P);
      }
    }
  }
  // (Not a part wearing a shader too: shaderLib.js has its materials.)
  const partsOf = () => {
    const out = [];
    const shaders = root?.userData?.fil?.shaders || {};
    root?.traverse((o) => {
      const id = o.userData?.fid;
      const P = id && !shaders[id] && players.get(id);
      if (P) out.push([o, P]);
    });
    return out;
  };
  /** Each video on its part's materials, placed for where the part is now. */
  function frame() {
    const touched = new Set();
    for (const [part, P] of partsOf()) {
      const meshes = [];
      part.traverse((o) => {
        if (
          o.isMesh &&
          o.material &&
          o.geometry?.attributes?.position &&
          !o.userData?.helper &&
          !o.userData?.letterOf
        )
          meshes.push(o);
      });
      if (!meshes.length) continue;
      const flat = P.v.wrap !== 'surface';
      let f;
      if (flat) f = faceOf(part, meshes);
      else {
        // Measured once for its meshes as they are, and its size.
        part.getWorldScale(scale);
        const key =
          meshes.map((m) => m.geometry.uuid).join() + scale.toArray().join();
        if (P.surf?.key !== key) P.surf = { key, f: surfaceOf(part, meshes) };
        f = P.surf.f;
      }
      if (!f) continue;
      // A new frame of it, drawn (a video off the page may not say so).
      if (P.ready && P.el.currentTime !== P.shown) {
        P.shown = P.el.currentTime;
        P.tex.needsUpdate = true;
      }
      const M = videoMatrix(P.v, f.W, f.H);
      meshes.forEach((mesh, i) => {
        for (const m of materialsOf(mesh)) {
          const L = dress(m);
          const u = L.uniforms;
          u.uFilVid.value = P.tex;
          u.uFilVidM.value.copy(M);
          u.uFilVidFlat.value = flat ? 1 : 0;
          if (flat) u.uFilVidP.value.copy(f.at[i]);
          else u.uFilVidS.value.copy(f.S);
          u.uFilVidOn.value = P.ready ? 1 : 0;
          u.uFilVidGlow.value = P.v.glow;
          touched.add(m);
          dressed.add(m);
        }
      });
    }
    for (const m of dressed)
      if (!touched.has(m)) {
        undress(m);
        dressed.delete(m);
      }
  }
  const at0 = (P) => {
    P.resume = false;
    P.el.pause();
    if (P.el.currentTime) P.el.currentTime = 0;
  };
  return {
    /** Moves them on `dt` seconds: on their parts, those waiting to start started. */
    tick(dt = 0) {
      sync();
      for (const P of players.values()) {
        if (P.wait === null || P.driven) continue;
        P.wait -= dt;
        if (P.wait <= 0) {
          P.wait = null;
          tryPlay(P);
        }
      }
      frame();
    },
    /** Once each has its first frame to draw, or after `most` ms: a
        picture of the view taken then shows them (not a black screen). */
    loaded(most = 3000) {
      sync();
      const t0 = performance.now();
      return new Promise((done) => {
        const look = () =>
          [...players.values()].every((P) => P.ready || P.gone) ||
          performance.now() - t0 > most
            ? done()
            : setTimeout(look, 50);
        look();
      });
    },
    /** As the scene opens: those that play at the start, after their delay; the rest on their first frame. */
    start() {
      sync();
      started = true;
      for (const P of players.values()) {
        P.driven = false;
        at0(P);
        P.wait = P.v.play === 'start' ? P.v.delay : null;
      }
    },
    /** Video on part `id` played, paused or stopped (an interaction's action). */
    play(id, mode = 'play') {
      sync();
      const P = players.get(id);
      if (!P) return;
      P.wait = null;
      P.driven = false;
      if (mode !== 'play') P.resume = false;
      if (mode === 'pause') P.el.pause();
      else if (mode === 'stop') at0(P);
      else {
        if (
          P.el.ended ||
          (P.v.duration && !P.v.loop && P.el.currentTime >= P.v.duration - 0.05)
        )
          P.el.currentTime = 0;
        tryPlay(P);
      }
    },
    /** Whether part `id`'s video is playing. */
    playing(id) {
      const P = players.get(id);
      return !!P && !P.el.paused && !P.el.ended;
    },
    /** Where a scene timeline puts them ([{ part, cues, t, held, rate }],
        timeline.js: held still while it's paused, scrubbed or played
        back), or (null) let go of those it had. */
    set(list) {
      sync();
      if (!list) {
        for (const P of players.values())
          if (P.driven) {
            P.driven = false;
            P.el.playbackRate = 1;
            at0(P);
          }
        return;
      }
      for (const x of list) {
        const P = players.get(x.part);
        if (!P) continue;
        P.driven = true;
        P.wait = null;
        const c = videoClock(P.v, x.cues, x.t, false);
        const el = P.el;
        const drift = Math.abs(el.currentTime - c.time);
        el.playbackRate = x.rate > 0 ? Math.min(4, Math.max(0.25, x.rate)) : 1;
        if (c.playing && !x.held) {
          if (drift > 0.3) el.currentTime = c.time;
          if (el.paused) tryPlay(P);
        } else {
          if (!el.paused) el.pause();
          if (drift > 0.04) el.currentTime = c.time;
        }
      }
    },
    /** A render's frame `t` seconds in: each seeked to where it is then
        (`cues`: { part: [[at, mode], …] } its interactions asked of it;
        `timeline`: { part: { cues, t } } where a scene timeline has it by
        its own clock, in place of its own start and the interactions'),
        its frame waited for. */
    async at(t, { cues = {}, timeline = {} } = {}) {
      sync();
      const waits = [];
      for (const P of players.values()) {
        P.wait = null;
        const tl = timeline[P.id];
        const c = tl
          ? videoClock(P.v, tl.cues, tl.t, false)
          : videoClock(P.v, cues[P.id] || [], t, true);
        const el = P.el;
        if (!el.paused) el.pause();
        const dur =
          el.duration > 0 && Number.isFinite(el.duration)
            ? el.duration
            : P.v.duration || Infinity;
        const time = Math.max(0, Math.min(c.time, dur - 0.001));
        waits.push(seekTo(P, time));
      }
      await Promise.all(waits);
      frame();
    },
    /** Everything paused on its first frame, nothing waiting (the editor
        between plays, a render's end). */
    stop() {
      for (const P of players.values()) {
        P.wait = null;
        P.driven = false;
        at0(P);
      }
    },
    /** Out of sight (`on`: scrolled away, the tab hidden): those playing
        paused, playing on where they were once it's back. */
    away(on) {
      on = !!on;
      if (on === hidden) return;
      hidden = on;
      for (const P of players.values()) {
        if (on && !P.el.paused) {
          P.el.pause();
          P.resume = true;
        } else if (!on && P.resume) {
          P.resume = false;
          tryPlay(P);
        }
      }
    },
    /** Their sound on or off (the editor's Preview plays it; the view itself doesn't). */
    sound(on) {
      loud = !!on;
      for (const P of players.values()) tune(P);
    },
    /** The parts showing a video. */
    get parts() {
      sync();
      return [...players.keys()];
    },
    dispose() {
      for (const P of players.values()) drop(P);
      players.clear();
      for (const m of dressed) undress(m);
      dressed.clear();
      if (unmuteOn) {
        document.removeEventListener('pointerdown', unmute, { capture: true });
        document.removeEventListener('keydown', unmute, { capture: true });
      }
    },
  };
}

/** Player `P`'s video at `time`, its frame ready to draw (2 s at most). */
function seekTo(P, time) {
  const el = P.el;
  return new Promise((done) => {
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      el.removeEventListener('seeked', finish);
      el.removeEventListener('loadeddata', again);
      P.tex.needsUpdate = true;
      done();
    };
    const again = () => {
      if (Math.abs(el.currentTime - time) < 0.002) finish();
      else el.currentTime = time;
    };
    const timer = setTimeout(finish, 2000);
    el.addEventListener('seeked', finish);
    if (el.readyState < 2) el.addEventListener('loadeddata', again);
    else if (Math.abs(el.currentTime - time) < 0.002) finish();
    else el.currentTime = time;
  });
}
