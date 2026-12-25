import {
  AnimationMixer,
  Box3,
  Clock,
  LoaderUtils,
  LoadingManager,
  LoopOnce,
  LoopRepeat,
  NeutralToneMapping,
  PerspectiveCamera,
  Raycaster,
  REVISION,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createLook } from './lookRender.js';
import { lightShaders } from './shaderLib.js';
import { BUDGETS, normalLook } from './look.js';
import { createPlayer } from './interact.js';
import { eventsOf, signalName, statesOf } from './states.js';
import {
  camerasOf,
  findCamera,
  pageView,
  storyAt,
  verticalAngle,
  viewAlong,
} from './shots.js';
import { rolesOf } from './motion.js';
import {
  createTimelines,
  lookAt,
  MAIN,
  poseMotions,
  timelineAction,
  timelinesOf,
} from './timeline.js';
import { createTexts } from './textAnim.js';
import { createVideos } from './videoPlay.js';
import { createParticles } from './particlePlay.js';
import { createWebs } from './webPlay.js';
import { checkBasis } from './basisCheck.js';
import { soundsOf, varsOf } from './logic.js';
import { createSounds } from './soundPlay.js';
import { createLiveTexts } from './liveText.js';
import { hasPhysics } from './physicsKinds.js';
import {
  createPhysics,
  loadRapier,
  playerKey,
  RAPIER,
  touchControls,
} from './physicsPlay.js';
import { createSwing } from './swingPlay.js';

/* A 3D scene made in Fil's 3D editor, on any page: mountScene(host,
   options) draws its GLB inside element `host` as the editor draws it,
   with its look (lookRender.js: lights, sky, background, backdrop,
   effects) and its parts' shaders and material layers (shaderLib.js,
   layerLib.js), through its first
   camera or from three-quarters, an idle motion looping when it has one,
   and its interactions played as the editor's Preview plays them
   (interact.js): hover, clicks, presses, keys, scroll, the cursor,
   motions, cameras and links, and the names it tells its page and hears
   from it (Tell the page, The page says); and its scene timelines
   (timeline.js: its parts, lights, look, camera and motions keyed over
   time), the first playing from the start, looping or once, the others
   when an interaction plays them; and its physics (physicsPlay.js): parts
   that fall, roll and are knocked over, and a player walked by the keys
   (a stick and a jump button on a touch screen) with a camera following
   it, Rapier coming in only for a scene that has physics; and its hair,
   scarves and capes that swing (swingPlay.js). Export › Code ships it, this
   file and those it imports, as they are, so a scene keeps its look, its
   timelines, its physics and every interaction on any site.

   Options:
   src         the model, a GLB's address (from the page, as an <img>'s)
   scene       its look, cameras, states, interactions, parts' shaders and
               material layers, and motion roles (Export › Code writes them as <name>.scene.js);
               else those in the model file's extras
   background  false: see-through, the model and its shadow over the page
               (else a look without a background of its own has Fil's soft stage
               behind it, as the editor show it)
   orbit       false: dragging doesn't turn it (nor does it when the page's
               scroll moves the view down its cameras)
   spin        true: it turns slowly by itself
   camera      the camera it's seen through first (its id or name); else
               its first, else three-quarters
   clip        the motion that loops (its name); else its idle
   scroll      what moves its scroll interactions: 'view' (the element
               passing through the window), 'page' (the page scrolled from
               top to bottom), 'sections' (the page's sections, `sections`:
               a scroll story, each section bringing the next of its
               cameras), 'wheel' (the wheel over it) or 'none' (setScroll
               alone, for a scroll library)
   sections    with scroll 'sections': the page's sections, in order (a
               selector, '.story section', or the elements): the view is at
               its first camera while the first section's middle is in the
               window's middle, the next as the next comes there, holding
               each as long as the scroll interaction says
   zoom        whether the wheel and a pinch zoom it: on with scroll 'wheel'
               (and no scroll interactions), else off, so the page scrolls
   keys        false: its key interactions don't listen, nor does its player
   physics     where Rapier is, for a scene with physics: an address, a
               list tried in turn, or a function giving its module (else
               jsDelivr's, then unpkg's)
   draco       where Draco's decoder is, for models compressed with it
   basis       where Basis Universal's transcoder is, for a model's KTX2
               textures (Export › Code writes them): an address, or a list tried
               in turn; where none can be had, or it can't read them, the model
               is drawn without them
   budget      false: on a phone, its full pixel ratio, shaders and floor
               reflection (else at most 1.5 pixels a point, less while it
               can't keep up, its shaders' noise in less detail, and a floor
               reflection small, for a scene it's sure to manage, dropped
               first once it can't keep up)
   poster      a picture of it shown while it loads, fading out once it's
               drawn (an <img>'s src)
   fileSrc     a video's, a web page's picture's, a material layer's picture's
               or a photographed sky's address from its src (fil.videos,
               fil.webs, fil.matLayers, look.photo):
               (src) => address; else the src as it is (Export › Code
               writes each as where it is); videoSrc the same
   onLink(url) a link interaction (else a new tab)
   onEvent(e)  what it tells the page: each name a Tell the page action
               says ({ name: 'open-checkout', on, part }), each
               interaction set off ({ name: 'click', on, part, key, back })
               and each variable as it changes ({ name: 'variable',
               variable, value }); `part` { id, name }. The element it's in
               hears them too, as a 'fil-event' DOM event whose detail is `e`
   sound       false: its sounds don't play (else they play once the page
               is first touched, a tap, a click or a key, as browsers ask,
               a sound that loops fading in then)
   muteButton  false: no mute button over it (a scene with sounds has one
               in its corner; mute(on) does the same)

   It returns { ready, scene, camera, renderer, controls, root, clips,
   on(name, fn), trigger(name), play(name, loop), lookThrough(camera,
   seconds), send(part, state), animateText(part, mode), playVideo(part,
   mode), playParticles(part, mode), push(part, dir, speed),
   restart(part), setScroll(k), timeline, timelines, variables,
   setVariable(name, value), mute(on), muted, dispose() }. Out of sight (scrolled away, the tab hidden) it draws
   nothing, its videos pause and its live web pages are put away, all
   going on where they were once it's back: `timeline` its first scene timeline once loaded ({
   play(how), pause(), rewind(), seek(seconds, or a marker's name), time,
   length, playing }, null without one; `how`: { reverse, repeat: 'once' | 'loop' | 'yoyo',
   count, delay }), `timelines` each of them by its name; `ready` a
   promise of it loaded; on() listens for a name ('*' for all) and returns
   what stops it; trigger() says a name to it (The page says), running the
   interactions that wait for it; `root` the model, a part an object whose
   userData.fid is its id (send takes a part's id or name, a state's id or
   name). dispose() stops it and frees what it holds (a React effect's
   cleanup). */

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
// three's own Draco decoder, as the three this runs with has it.
const DRACO = `https://cdn.jsdelivr.net/npm/three@0.${parseInt(REVISION, 10)}.0/examples/jsm/libs/draco/gltf/`;
// three's Basis Universal transcoder (KTX2 textures), the same: from
// jsDelivr, else from unpkg.
export const BASIS = [
  'https://cdn.jsdelivr.net/npm/',
  'https://unpkg.com/',
].map(
  (cdn) => `${cdn}three@0.${parseInt(REVISION, 10)}.0/examples/jsm/libs/basis/`,
);
// A phone's budget: its frames' gaps measured this many at a time, and
// above this (ms, under about 45 a second) it draws a quarter of a pixel
// a point less, to one.
const BUDGET_FRAMES = 60;
const BUDGET_GAP = 22;
// A floor reflection draws the scene a second time: a phone draws one for a
// scene of up to this many triangles (look.js's guide for a PC or console's, so
// twice that a frame), and drops it, before its pixels, once it falls behind.
export const REFLECT_MOST = BUDGETS.game.triangles;
/** Whether most of the gaps (ms) between a phone's last frames are longer
    than a frame of 45 a second. */
export function budgetSlow(gaps) {
  if (gaps.length < BUDGET_FRAMES) return false;
  return [...gaps].sort((a, b) => a - b)[gaps.length >> 1] > BUDGET_GAP;
}
/** The pixel ratio a phone's scene draws at next, from the gaps (ms)
    between its last frames: a quarter less, down to one, while most of
    them are longer than a frame of 45 a second; as it is otherwise. */
export function budgetRatio(gaps, ratio) {
  if (gaps.length < BUDGET_FRAMES || ratio <= 1) return ratio;
  const middle = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  return middle > BUDGET_GAP
    ? Math.max(1, Math.round((ratio - 0.25) * 4) / 4)
    : ratio;
}
/** The first `n` bytes of chunks `parts`, as one. */
function joined(parts, n) {
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    if (at >= n) break;
    out.set(p.subarray(0, n - at), at);
    at += p.length;
  }
  return out;
}
/** Whether glTF `buffer` (a GLB, or a .gltf's text) has KTX2 textures. */
function usesBasis(buffer) {
  try {
    const head = new DataView(buffer);
    const glb =
      buffer.byteLength >= 20 && head.getUint32(0, true) === 0x46546c67;
    const json = JSON.parse(
      new TextDecoder().decode(
        glb ? new Uint8Array(buffer, 20, head.getUint32(12, true)) : buffer,
      ),
    );
    return (json.extensionsUsed || []).includes('KHR_texture_basisu');
  } catch {
    return false;
  }
}
/** What `root` really is as it stands, for the view to hold: each of its
    points (of a large mesh's, every `step`th) in the world, added to `out`
    (x, y, z, x, y, z…); a scatter by its box's corners. */
function pointsOf(root, out = [], step = 1) {
  const v = new Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    if (o.isInstancedMesh) {
      if (!o.boundingBox) o.computeBoundingBox();
      const { min, max } = o.boundingBox;
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z])
            out.push(...v.set(x, y, z).applyMatrix4(o.matrixWorld).toArray());
      return;
    }
    const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i += step) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      out.push(v.x, v.y, v.z);
    }
  });
  return out;
}
// One transcoder for the page's scenes (each would load its own, and
// start its own workers), from the first of the places given that has it;
// null when none does. Kept off ETC where the GPU draws it wrong
// (basisCheck.js: Safari in the iOS Simulator).
let basis = null;
const basisFor = (renderer, paths) =>
  (basis ||= (async () => {
    for (const path of [].concat(paths || [])) {
      const k = checkBasis(
        new KTX2Loader().setTranscoderPath(path).detectSupport(renderer),
        renderer,
      );
      try {
        await k.init();
        return k;
      } catch {
        k.dispose();
      }
    }
    return null;
  })());
// Its KTX2 textures left out (no transcoder, or one that can't read
// them): its materials keep their colours.
const withoutBasis = (parser) => ({
  name: 'KHR_texture_basisu',
  loadTexture: (i) =>
    parser.json.textures?.[i]?.extensions?.KHR_texture_basisu
      ? Promise.resolve(null)
      : null,
});
// Fil's stage, behind a look without a background of its own.
const STAGE = {
  light: 'radial-gradient(circle at 50% 40%,#fbfbfc,#e8e8ec)',
  dark: 'radial-gradient(circle at 50% 40%,#25272d,#121316)',
};
const lightness = (hex) => {
  const n = parseInt(String(hex || '').slice(1, 7), 16) || 0;
  return (
    (0.2126 * ((n >> 16) & 255) +
      0.7152 * ((n >> 8) & 255) +
      0.0722 * (n & 255)) /
    255
  );
};
const typing = (t) =>
  !!t &&
  (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
const clamp01 = (k) => Math.min(1, Math.max(0, k));

export function mountScene(host, options = {}) {
  const opts = {
    background: true,
    orbit: true,
    spin: false,
    camera: null,
    clip: null,
    scroll: 'view',
    keys: true,
    draco: DRACO,
    basis: BASIS,
    budget: true,
    ...options,
  };
  // What it added to the page, and its listeners, for dispose().
  const off = [];
  const listen = (target, type, fn, o) => {
    target.addEventListener(type, fn, o);
    off.push(() => target.removeEventListener(type, fn, o));
  };
  let gone = false;

  // A phone or a tablet (a narrow window, or a touch screen): at most one
  // and a half pixels a point, and less while it can't keep up (`budget`),
  // its shaders' noise in less detail.
  const small =
    window.innerWidth < 700 ||
    (typeof matchMedia === 'function' &&
      matchMedia('(pointer: coarse)').matches);
  let budget = small && opts.budget !== false;
  if (budget) lightShaders(true);
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(
    Math.min(small ? 1.5 : 2, window.devicePixelRatio || 1),
  );
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);
  // (A text's letters rising from under their line are cut along it.)
  renderer.localClippingEnabled = true;
  const canvas = renderer.domElement;
  canvas.style.cssText =
    'display:block;width:100%;height:100%;touch-action:none;outline:none';
  canvas.tabIndex = 0;
  if (getComputedStyle(host).position === 'static')
    host.style.position = 'relative';
  host.append(canvas);
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 0.01, 1000);
  // Its photographed sky (an HDRI) at 1k on a phone, its own file where fileSrc says.
  const look = createLook(renderer, scene, camera, {
    resolve: opts.fileSrc || opts.videoSrc || null,
    phone: small,
    small: budget,
  });
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.12;
  orbit.enabled = opts.orbit;
  orbit.enableZoom = opts.zoom ?? opts.scroll === 'wheel';
  orbit.autoRotate = opts.spin;
  orbit.autoRotateSpeed = 0.8;
  // Dragged or pinched: it stays as they leave it.
  listen(orbit, 'start', () => (fit = null));

  // Loading: a hairline that fills; a sentence if it can't.
  const bar = document.createElement('div');
  bar.style.cssText =
    'position:absolute;left:50%;bottom:18px;width:120px;height:2px;margin-left:-60px;border-radius:2px;background:rgba(128,128,128,.25);overflow:hidden;pointer-events:none';
  const fill = document.createElement('i');
  fill.style.cssText =
    'display:block;height:100%;width:0;background:rgba(128,128,128,.9);transition:width .2s';
  bar.append(fill);
  host.append(bar);
  // Its picture, while it loads.
  let poster = null;
  if (opts.poster) {
    poster = document.createElement('img');
    poster.src = opts.poster;
    poster.alt = '';
    poster.decoding = 'async';
    poster.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;transition:opacity .4s';
    host.append(poster);
  }
  let note = null;
  const say = (text) => {
    bar.remove();
    note = document.createElement('p');
    note.textContent = text;
    note.style.cssText =
      'position:absolute;inset:auto 0 45%;margin:0;text-align:center;font:14px/1.4 system-ui,sans-serif;color:#888';
    host.append(note);
  };

  let root = null,
    mixer = null,
    clips = [],
    idle = null,
    player = null,
    texts = null,
    videos = null,
    particles = null,
    swing = null,
    webs = null,
    sounds = null,
    lives = null,
    physics = null,
    pads = null,
    timelines = new Map(),
    fly = null,
    home = null,
    scrolled = false,
    staged = false;
  // The camera it's seen through: { lens } of one of its cameras, else none.
  const view = { lens: null };
  // What frame() last fitted the window to, until someone moves the view.
  let fit = null;
  const size = () => {
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    look.setSize(w, h, renderer.getPixelRatio());
    webs?.size(w, h);
    if (view.lens) camera.fov = verticalAngle(view.lens, camera.aspect);
    camera.updateProjectionMatrix();
    // A phone turned, an embed resized: fitted to the window as it is now.
    if (fit && fit.aspect !== camera.aspect) frame(fit.box, fit.points);
  };
  const place = ({ position, target, lens }) => {
    fit = null;
    camera.position.fromArray(position);
    orbit.target.fromArray(target);
    view.lens = lens || null;
    camera.fov = lens ? verticalAngle(lens, camera.aspect) : 35;
    camera.updateProjectionMatrix();
    orbit.update();
  };
  /** From three-quarters, filling the window with a little room (`points`:
      what it really is, pageView). */
  const frame = (box, points = null) => {
    const size = box.getSize(new Vector3());
    const r = Math.max(size.length() / 2, 0.01);
    // (Refitted while it spins: from the turn it has got to.)
    const from =
      fit && opts.spin ? camera.position.clone().sub(orbit.target) : null;
    const {
      position,
      target,
      distance,
      reach: d,
    } = pageView(
      box.getCenter(new Vector3()).toArray(),
      size.toArray(),
      camera.aspect,
      points,
    );
    place({
      position: from
        ? from
            .setLength(distance)
            .add(new Vector3().fromArray(target))
            .toArray()
        : position,
      target,
      lens: null,
    });
    camera.near = Math.max(0.001, d / 100);
    camera.far = d * 50;
    camera.updateProjectionMatrix();
    orbit.minDistance = r * 0.3;
    orbit.maxDistance = d * 6;
    fit = { box, points, aspect: camera.aspect };
  };
  const flyTo = (id, seconds = 1) => {
    const c = root && findCamera(camerasOf(root), id);
    if (c) {
      fit = null;
      fly = {
        from: {
          position: camera.position.toArray(),
          target: orbit.target.toArray(),
        },
        to: c,
        t: 0,
        seconds: Math.max(0, seconds),
      };
    }
  };
  const clipNamed = (name) =>
    clips.find((c) => c.name === name) ||
    clips.find(
      (c) => c.name.toLowerCase() === String(name || '').toLowerCase(),
    ) ||
    null;
  let playing = null;
  const play = (clip, loop = true) => {
    if (!mixer || !clip) return;
    const next = mixer.clipAction(clip);
    next.reset();
    next.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    if (playing && playing !== next) next.crossFadeFrom(playing, 0.25, false);
    next.play();
    playing = next;
  };

  let loaded, failed;
  const ready = new Promise((ok, no) => {
    loaded = ok;
    failed = no;
  });
  // (Nobody need wait for it.)
  ready.catch(() => {});
  const draco = new DRACOLoader().setDecoderPath(opts.draco);
  // Only what the model holds, or its own address does: one that names a
  // file elsewhere would tell that address who opened it, and when.
  const ownFiles = new LoadingManager().setURLModifier((u) => {
    try {
      const at = new URL(u, location.href);
      return /^(data|blob):$/.test(at.protocol) ||
        at.origin === location.origin ||
        at.origin === new URL(href, location.href).origin
        ? u
        : 'data:,';
    } catch {
      return 'data:,';
    }
  });
  // KTX2 textures read with `ktx2`; with false, left out.
  const loaderFor = (ktx2) => {
    const l = new GLTFLoader(ownFiles)
      .setMeshoptDecoder(MeshoptDecoder)
      .setDRACOLoader(draco);
    if (ktx2) l.setKTX2Loader(ktx2);
    else if (ktx2 === false) l.register(withoutBasis);
    return l;
  };
  const show = (gltf) => {
    if (gone) return;
    bar.remove();
    root = gltf.scene;
    root.traverse((o) => {
      // A skinned mesh's bounds are its rest pose's: never culled by them.
      if (o.isSkinnedMesh) o.frustumCulled = false;
    });
    // Its look, cameras and interactions as the code has them.
    if (opts.scene)
      root.userData.fil = { ...(root.userData.fil || {}), ...opts.scene };
    scene.add(root);
    const fil = root.userData.fil || {};
    const mine = normalLook(fil.look);
    // See-through: the model and its shadow alone, over the page it's in.
    const shown = opts.background
      ? mine
      : {
          ...mine,
          background: { ...mine.background, kind: 'none' },
          backdrop: { ...mine.backdrop, kind: 'none' },
        };
    look.set(shown);
    if (
      opts.background &&
      mine.background.kind === 'none' &&
      !host.style.background
    ) {
      // As dark as its backdrop, so the backdrop's edge melts into it;
      // without one, as the page's theme.
      const dark =
        mine.backdrop.kind !== 'none'
          ? lightness(mine.backdrop.color) < 0.45
          : matchMedia('(prefers-color-scheme: dark)').matches;
      host.style.background = STAGE[dark ? 'dark' : 'light'];
      staged = true;
    }
    // Measured as it stands (a skinned mesh's own bounds are its rest
    // pose's), unless it's too large to measure vertex by vertex.
    let verts = 0;
    let tris = 0;
    root.traverse((o) => {
      if (!o.isMesh) return;
      verts += o.geometry.attributes.position?.count || 0;
      tris +=
        (((o.geometry.index?.count ?? o.geometry.attributes.position?.count) ||
          0) /
          3) *
        (o.isInstancedMesh ? o.count : 1);
    });
    if (budget && tris > REFLECT_MOST) look.dropReflection();
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root, verts < 400000);
    look.fit(root, box);
    size();
    clips = gltf.animations || [];
    handle.clips = clips;
    if (clips.length) {
      mixer = new AnimationMixer(root);
      // A motion played once goes back to the idle one.
      mixer.addEventListener(
        'finished',
        (e) => e.action === playing && idle && play(idle),
      );
      idle =
        clipNamed(opts.clip) ||
        clipNamed(
          rolesOf(
            clips.map((c) => c.name),
            fil.roles,
          ).idle,
        );
      if (idle) play(idle);
    }
    // Through its own camera, as that has it; else it fills the window, as
    // it stands in its idle motion and as far as that takes it.
    const cam = findCamera(camerasOf(root), opts.camera) || camerasOf(root)[0];
    let points = null;
    if (!cam && verts < 400000) {
      if (idle) mixer.update(0);
      points = pointsOf(root);
      if (idle) {
        for (const k of [0.25, 0.5, 0.75]) {
          playing.time = k * idle.duration;
          mixer.update(0);
          pointsOf(root, points, 16);
        }
        playing.time = 0;
        mixer.update(0);
      }
    }
    frame(box, points);
    if (cam) place(cam);
    // Where a scroll's camera path starts: the view it opens on.
    home = {
      position: camera.position.toArray(),
      target: orbit.target.toArray(),
      lens: view.lens,
    };
    // Its timelines, before its interactions (a Start may play one): a
    // camera one holds the view while it plays (dragging doesn't turn
    // it then), given back once none that moves it plays.
    const radius = box.getSize(new Vector3()).length() / 2 || 1;
    let orbits = opts.orbit;
    let held = false;
    const hold = () => {
      const busy = [...timelines.values()].some((t) => t.moves && t.playing);
      if (busy === held) return;
      held = busy;
      opts.orbit = busy ? false : orbits;
      orbit.enabled = opts.orbit;
      if (busy) orbit.autoRotate = false;
    };
    // Its motions as a timeline poses them, in place of the idle one
    // (back once none are posed).
    const driven = new Map();
    // Its texts' letters, as they come in, and the videos on its parts.
    texts = createTexts(root);
    const fileSrc = opts.fileSrc || opts.videoSrc || ((src) => src);
    videos = createVideos(root, { resolve: fileSrc });
    // Its particles, half as many on a phone.
    particles = createParticles(root, {
      scale: window.matchMedia?.('(pointer: coarse)').matches ? 0.5 : 1,
    });
    // Its hair, scarves and capes that swing (swingPlay.js), as in the editor.
    swing = createSwing(root);
    // Its web pages: live and clickable where their sites let them be.
    webs = createWebs(root, {
      resolve: fileSrc,
      live: true,
      host,
      canvas,
      camera,
    });
    webs.size(
      host.clientWidth || window.innerWidth,
      host.clientHeight || window.innerHeight,
    );
    timelines = createTimelines(root, {
      view: (s) => place(s),
      // A see-through scene keeps no background, keyed or not.
      look: (over) =>
        look.set(
          over
            ? lookAt(
                shown,
                opts.background ? over : { ...over, background: undefined },
              )
            : shown,
        ),
      size: () => radius,
      motion: (list) => {
        if (!mixer) return;
        if (list?.length && playing) {
          playing.stop();
          playing = null;
        }
        poseMotions(mixer, clips, list?.length ? list : null, driven);
        if (!list?.length && !playing && idle) play(idle);
      },
      text: (list) => {
        for (const x of list || []) texts.set(x.part, x.at, x.mode);
      },
      video: (list) => videos.set(list),
      particles: (list) => particles.set(list),
      end: () => hold(),
    });
    const events = eventsOf(root);
    // Its sounds (soundPlay.js), heard from the view, and its texts that
    // show its variables (liveText.js).
    if (soundsOf(events).length && opts.sound !== false) {
      sounds = createSounds({
        resolve: fileSrc,
        size: radius,
        camera,
        unlocked: touched,
      });
      sounds.preload(soundsOf(events));
      muteButton();
    }
    lives = createLiveTexts(root);
    if (
      events.length ||
      Object.keys(statesOf(root)).length ||
      varsOf(root).length
    ) {
      player = createPlayer(root, {
        push: (part, dir, speed, e) => physics?.push(part, dir, speed, e?.part),
        restart: (part) => physics?.restart(part),
        clip: (name, loop) => play(clipNamed(name), loop),
        timeline: (a) => {
          timelineAction(timelines, a, root);
          hold();
        },
        text: (part, mode) => texts.play(part, mode),
        video: (part, mode) => videos.play(part, mode),
        particles: (part, mode) => particles.play(part, mode),
        camera: (id, seconds) => flyTo(id, seconds),
        link: (url) =>
          opts.onLink
            ? opts.onLink(url)
            : window.open(url, '_blank', 'noopener'),
        emit: (name, e) => tell({ name, on: e.on, part: partOf(e.part) }),
        sound: (a) => sounds?.play(a, a.from ? partObject(a.from) : null),
        silence: (a) => sounds?.stop(a.src || null),
        vars: (values, name) => {
          lives.set(values);
          if (name)
            tell({
              name: 'variable',
              part: null,
              variable: name,
              value: values[name],
            });
        },
        scrollCamera: (ids, k, rest) => {
          const cams = ids
            .map((id) => findCamera(camerasOf(root), id))
            .filter(Boolean);
          if (!cams.length || fly) return;
          const v = viewAlong(home, cams, k, rest);
          camera.position.fromArray(v.position);
          orbit.target.fromArray(v.target);
          view.lens = v.lens;
          camera.fov = verticalAngle(v.lens, camera.aspect);
          camera.updateProjectionMatrix();
        },
        event: (e, back) =>
          tell({
            name: e.on,
            on: e.on,
            part: partOf(e.part),
            ...(e.key ? { key: e.key } : {}),
            ...(back ? { back: true } : {}),
          }),
      });
      scrolled = events.some((e) => e.on === 'scroll');
      // The wheel scrolls its scroll interactions instead of zooming.
      if (scrolled && opts.scroll === 'wheel') orbit.enableZoom = false;
      // The page's scroll moves the view: dragging doesn't too.
      if (
        events.some(
          (e) => e.on === 'scroll' && e.actions.some((a) => a.do === 'camera'),
        )
      ) {
        orbit.enabled =
          orbit.enableZoom =
          orbit.autoRotate =
          opts.orbit =
            false;
        fit = null;
      }
    }
    // (What the interactions let the view do is what the timelines give back.)
    orbits = opts.orbit;
    // Each timeline for the page's code, and those that play as it opens.
    const named = Object.fromEntries(timelinesOf(root).map((x) => [x.id, x]));
    const controls = (t) => ({
      name: named[t.id]?.name,
      play: (how) => (t.play(how), hold()),
      pause: () => (t.pause(), hold()),
      rewind: () => (t.rewind(), hold()),
      seek: (s) => t.seek(s),
      get time() {
        return t.time;
      },
      length: t.length,
      get playing() {
        return t.playing;
      },
    });
    handle.timelines = Object.fromEntries(
      [...timelines.values()].map((t) => [
        named[t.id]?.name || t.id,
        controls(t),
      ]),
    );
    handle.timeline = timelines.has(MAIN)
      ? controls(timelines.get(MAIN))
      : null;
    // Texts that come in as it opens, from their start; those that wait,
    // hidden. Videos and particles that play as it opens, after their delay.
    texts.start();
    videos.start();
    particles.start();
    for (const t of timelines.values())
      if (named[t.id]?.autoplay) {
        t.at(0);
        t.play();
      }
    hold();
    // (Out of sight already: its videos and pages wait.)
    awayNow(true);
    if (hasPhysics(fil.physics)) startPhysics(fil, box);
    loaded(handle);
  };
  /* Its physics, once Rapier is in: areas hidden from the start, a player
     followed by the camera (behind it dragging still turns the view),
     its motions by its speed. */
  const walking = new Map();
  const startPhysics = (fil, box) => {
    for (const [id, b] of Object.entries(fil.physics.bodies || {}))
      if (b?.body === 'area')
        root.traverse((o) => o.userData?.fid === id && (o.visible = false));
    loadRapier(opts.physics || RAPIER)
      .then((R) => {
        if (gone) return;
        physics = createPhysics(root, R, {
          floor: box.min.y,
          box,
          roles: rolesOf(
            clips.map((c) => c.name),
            fil.roles,
          ),
          durations: Object.fromEntries(clips.map((c) => [c.name, c.duration])),
          hooks: {
            collide: (part, other, speed) =>
              player?.physics('collide', part, other, speed),
            area: (part) => player?.physics('area', part),
          },
        });
        const p = physics.player;
        if (!p) return;
        fit = null;
        orbit.autoRotate = false;
        // (Close behind a small player in a large scene, as far as it says.)
        orbit.minDistance = 0;
        if (p.camera === 'side' || p.camera === 'top')
          orbit.enabled = opts.orbit = false;
        if (
          opts.keys &&
          typeof matchMedia === 'function' &&
          matchMedia('(pointer: coarse)').matches
        )
          pads = touchControls(host, physics);
      })
      .catch((err) =>
        console.warn(
          'Fil 3D: physics couldn’t be loaded, so this scene’s parts stand still.',
          err,
        ),
      );
  };
  const fail = (err) => {
    if (gone) return;
    say('This 3D scene couldn’t be loaded.');
    failed(err);
  };
  const href = new URL(opts.src, document.baseURI).href;
  (async () => {
    // The file as it comes in: once its start (a GLB's glTF) says it has
    // KTX2 textures, Basis Universal's transcoder comes in beside the rest.
    const res = await fetch(href);
    if (!res.ok)
      throw new Error(`The model couldn’t be loaded (${res.status}).`);
    const total = Number(res.headers.get('content-length')) || 0;
    let early = null;
    let buffer;
    const reader = res.body?.getReader?.();
    if (reader) {
      const parts = [];
      let got = 0;
      let peeked = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (gone) return reader.cancel();
        parts.push(value);
        got += value.length;
        if (total)
          fill.style.width = `${Math.min(100, Math.round((got / total) * 100))}%`;
        if (!peeked && got >= 20) {
          const head = joined(parts, 20);
          const glb =
            new DataView(head.buffer).getUint32(0, true) === 0x46546c67;
          const need = glb
            ? 20 + new DataView(head.buffer).getUint32(12, true)
            : Infinity;
          peeked = !glb || got >= need;
          if (glb && peeked && usesBasis(joined(parts, need).buffer))
            early = basisFor(renderer, opts.basis);
        }
      }
      buffer = joined(parts, got).buffer;
    } else buffer = await res.arrayBuffer();
    if (gone) return;
    const parse = (ktx2) =>
      new Promise((ok, no) =>
        loaderFor(ktx2).parse(buffer, LoaderUtils.extractUrlBase(href), ok, no),
      );
    // KTX2 textures, read by the transcoder; where none can be had, or it
    // can't read them, the model without them.
    const textured = !!early || usesBasis(buffer);
    const ktx2 = textured
      ? await (early || basisFor(renderer, opts.basis))
      : null;
    if (textured && !ktx2)
      console.warn(
        'Fil 3D: Basis Universal’s transcoder couldn’t be loaded, so this model is drawn without its textures.',
      );
    const gltf = await parse(textured ? ktx2 || false : null).catch((err) => {
      if (!ktx2) throw err;
      console.warn(
        'Fil 3D: this model’s KTX2 textures couldn’t be read here, so it’s drawn without them.',
        err,
      );
      return parse(false);
    });
    show(gltf);
  })().catch(fail);

  /* What it tells the page: onEvent, on() listeners and a DOM event. */
  const heard = new Map();
  const partObject = (id) => {
    let hit = null;
    if (id) root?.traverse((o) => (hit ||= o.userData?.fid === id ? o : null));
    return hit;
  };
  const partOf = (id) => {
    const hit = partObject(id);
    return hit ? { id, name: hit.name || id } : null;
  };

  /* Sound: none until the page is first touched (browsers ask for it),
     then on; a mute button in its corner. */
  let touched = false;
  const touch = () => {
    if (touched) return;
    touched = true;
    sounds?.unlock();
  };
  for (const type of ['pointerdown', 'keydown', 'touchstart'])
    listen(window, type, touch, { capture: true, passive: true });
  let mute = null;
  let drawMute = () => {};
  const SPEAKER = '<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>';
  const muteButton = () => {
    if (mute || opts.muteButton === false) return;
    mute = document.createElement('button');
    mute.type = 'button';
    mute.style.cssText =
      'position:absolute;right:12px;bottom:12px;width:32px;height:32px;padding:0;border:0;border-radius:50%;display:grid;place-items:center;background:rgba(20,21,24,.42);color:#fff;cursor:pointer;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);z-index:2';
    const draw = (drawMute = () => {
      const off = !!sounds?.muted;
      mute.setAttribute('aria-label', off ? 'Unmute' : 'Mute');
      mute.title = off ? 'Unmute' : 'Mute';
      mute.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">${SPEAKER}${off ? '<path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' : '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/>'}</svg>`;
    });
    mute.addEventListener('click', (e) => {
      e.stopPropagation();
      sounds?.mute(!sounds.muted);
      draw();
    });
    draw();
    host.append(mute);
  };
  const tell = (e) => {
    for (const fn of [
      opts.onEvent,
      ...(heard.get(e.name) || []),
      ...(heard.get('*') || []),
    ])
      try {
        fn?.(e);
      } catch (err) {
        console.error(err);
      }
    host.dispatchEvent(
      new CustomEvent('fil-event', { detail: e, bubbles: true }),
    );
  };
  /** A part's id, from its id or its name. */
  const fidOf = (ref) => {
    let hit = null;
    root?.traverse(
      (o) =>
        (hit ||=
          o.userData?.fid && (o.userData.fid === ref || o.name === ref)
            ? o.userData.fid
            : null),
    );
    return hit;
  };

  /* The pointer, keys and the wheel, for its interactions. */
  const ray = new Raycaster();
  const ndc = new Vector2();
  // Where the pointer last met a part (a drag holds it there).
  let met = null;
  const hit = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    if (!root) return null;
    ray.setFromCamera(ndc, camera);
    const x = ray
      .intersectObject(root, true)
      .find((x) => x.object.isMesh && x.object.visible);
    met = x?.point || null;
    return x?.object || null;
  };
  const cursorOf = (o) =>
    !o || !player.wants(o) ? '' : player.grabs?.(o) ? 'grab' : 'pointer';
  let down = null;
  listen(canvas, 'pointermove', (e) => {
    if (!player || (down && down.dragging)) return;
    const o = hit(e);
    player.pointer({
      type: 'move',
      object: o,
      x: ndc.x,
      y: ndc.y,
      ray: ray.ray,
    });
    canvas.style.cursor = player.dragging ? 'grabbing' : cursorOf(o);
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4)
      down.dragging = !down.part;
  });
  listen(canvas, 'pointerdown', (e) => {
    if (!player || e.button !== 0) return;
    const o = hit(e);
    const part = !!o && player.wants(o);
    down = { x: e.clientX, y: e.clientY, part, dragging: false };
    // A press on a part is the part's, not a turn of the view.
    if (part) orbit.enabled = false;
    // (Dragged: it follows the pointer off the scene too.)
    if (
      player.pointer({
        type: 'down',
        object: o,
        x: ndc.x,
        y: ndc.y,
        ray: ray.ray,
        point: met,
      })
    ) {
      canvas.setPointerCapture?.(e.pointerId);
      canvas.style.cursor = 'grabbing';
    }
  });
  listen(canvas, 'pointerup', (e) => {
    if (!player || !down) return;
    const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 4;
    player.pointer({ type: 'up' });
    if (canvas.style.cursor === 'grabbing') canvas.style.cursor = 'grab';
    if (still)
      player.pointer({ type: 'click', object: hit(e), x: ndc.x, y: ndc.y });
    down = null;
    orbit.enabled = opts.orbit;
  });
  listen(canvas, 'pointercancel', () => {
    down = null;
    orbit.enabled = opts.orbit;
    player?.pointer({ type: 'up' });
  });
  listen(canvas, 'pointerleave', () =>
    player?.pointer({ type: 'move', object: null }),
  );
  listen(
    canvas,
    'wheel',
    (e) => {
      if (opts.scroll === 'wheel' && player?.wheel(e.deltaY))
        e.preventDefault();
    },
    { passive: false },
  );
  const keyOf = (e) => (e.key === ' ' ? 'Space' : e.key);
  const keyed = (e) =>
    opts.keys &&
    !!player &&
    !typing(e.target) &&
    eventsOf(root).some(
      (x) =>
        x.on === 'key' &&
        String(x.key).toLowerCase() === keyOf(e).toLowerCase(),
    );
  listen(window, 'keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || !keyed(e)) return;
    e.preventDefault();
    player.key({ type: 'down', key: keyOf(e) });
  });
  listen(
    window,
    'keyup',
    (e) => keyed(e) && player.key({ type: 'up', key: keyOf(e) }),
  );
  // The player's keys, while the scene's in sight: WASD or the arrows,
  // Space, Shift (the page doesn't scroll with them then).
  const walks = (e) =>
    opts.keys &&
    !!physics?.player &&
    seen &&
    !document.hidden &&
    !typing(e.target) &&
    playerKey(e.code);
  listen(window, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || !walks(e)) return;
    e.preventDefault();
    physics.key(e.code, true);
  });
  listen(window, 'keyup', (e) => walks(e) && physics.key(e.code, false));
  listen(window, 'blur', () => physics?.letGo());
  /** How far the page has scrolled it, 0–1, as `scroll` says. */
  const scrollAt = () => {
    // A story: as far as the window's middle is down its sections.
    if (opts.scroll === 'sections') {
      const list =
        typeof opts.sections === 'string'
          ? document.querySelectorAll(opts.sections)
          : opts.sections;
      const boxes = [...(list || [])]
        .map((el) => el?.getBoundingClientRect?.())
        .filter(Boolean);
      // Read at the window's middle; where the scene spans the window over
      // it (a phone's story, the scene above the words), in the middle of
      // what it leaves.
      const h = window.innerHeight;
      const r = host.getBoundingClientRect();
      let line = h / 2;
      if (
        r.width >= window.innerWidth * 0.8 &&
        r.top < h / 2 &&
        r.bottom > h / 2
      )
        line =
          h - r.bottom >= r.top
            ? (Math.max(0, r.bottom) + h) / 2
            : Math.max(0, r.top) / 2;
      if (boxes.length > 1) return storyAt(boxes, h, line);
    }
    if (opts.scroll === 'page' || opts.scroll === 'sections') {
      const most = document.documentElement.scrollHeight - window.innerHeight;
      return most > 0 ? clamp01(window.scrollY / most) : 0;
    }
    const r = host.getBoundingClientRect();
    return clamp01(
      (window.innerHeight - r.top) / Math.max(1, window.innerHeight + r.height),
    );
  };

  /* Drawing, while it's in sight; out of it (scrolled away, the tab
     hidden), its videos paused and its live pages put away, until it's
     back. (Its motions, timelines and shaders move on only as it draws.) */
  let seen = true;
  let away = false;
  // A phone's frames, for its budget: their gaps (ms), once its first
  // second (shaders compiling, textures going up) is past.
  const gaps = [];
  let drawn = 0;
  const awayNow = (again = false) => {
    const now = !seen || document.hidden;
    if (now === away && !again) return;
    away = now;
    gaps.length = 0;
    videos?.away(now);
    particles?.away(now);
    webs?.away(now);
  };
  const io = new IntersectionObserver(([en]) => {
    seen = en.isIntersecting;
    awayNow();
  });
  io.observe(host);
  listen(document, 'visibilitychange', () => awayNow());
  const ro =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => size())
      : null;
  if (ro) ro.observe(host);
  else listen(window, 'resize', size);
  size();
  const clock = new Clock();
  // Its first frame waits a moment for a photographed sky, so it opens in its light.
  const opened = performance.now();
  let first = true;
  renderer.setAnimationLoop(() => {
    const gap = clock.getDelta();
    const dt = Math.min(0.1, gap);
    if (!seen || document.hidden || !root) return;
    if (first && look.loading && performance.now() - opened < 6000) return;
    first = false;
    if (budget && ++drawn > BUDGET_FRAMES && gap < 0.25) {
      gaps.push(gap * 1000);
      if (look.reflecting && budgetSlow(gaps)) {
        // Falling behind: the reflection goes first, which saves the most.
        look.dropReflection();
        gaps.length = 0;
      }
      if (gaps.length >= BUDGET_FRAMES) {
        const was = renderer.getPixelRatio();
        const next = budgetRatio(gaps, was);
        gaps.length = 0;
        if (next !== was) {
          renderer.setPixelRatio(next);
          size();
        }
        // (At one: as it is from now on.)
        if (next <= 1) budget = false;
      }
    }
    mixer?.update(dt);
    if (scrolled && ['view', 'page', 'sections'].includes(opts.scroll))
      player.setScroll(scrollAt());
    // The timelines first: an interaction moving the same part wins as it plays.
    for (const t of timelines.values()) t.tick(dt);
    player?.tick(dt);
    // Physics after what moves parts by their motion, states and timelines.
    if (physics) {
      physics.tick(dt);
      const list = physics.motions();
      if (list && mixer) {
        if (playing) {
          playing.stop();
          playing = null;
        }
        poseMotions(mixer, clips, list, walking);
      }
      const v = physics.follow(
        { position: camera.position.toArray(), target: orbit.target.toArray() },
        dt,
        camera.aspect,
      );
      if (v && !fly) {
        camera.position.fromArray(v.position);
        orbit.target.fromArray(v.target);
      }
    }
    // What swings, after everything that moves the body.
    swing?.tick(dt);
    texts?.tick(dt);
    videos?.tick(dt);
    particles?.tick(dt);
    webs?.tick();
    sounds?.tick();
    if (fly) {
      fly.t += dt;
      const k = ease(fly.seconds > 0 ? Math.min(1, fly.t / fly.seconds) : 1);
      const at = (a, b) => a.map((x, i) => x + (b[i] - x) * k);
      camera.position.fromArray(at(fly.from.position, fly.to.position));
      orbit.target.fromArray(at(fly.from.target, fly.to.target));
      if (k >= 1) fly = null;
    }
    orbit.update();
    look.draw({ mode: 'rendered', overlays: false });
    webs?.render();
    // Drawn: its picture fades.
    if (poster) {
      const p = poster;
      poster = null;
      p.style.opacity = '0';
      setTimeout(() => p.remove(), 450);
    }
  });

  const handle = {
    ready,
    scene,
    camera,
    renderer,
    controls: orbit,
    look,
    clips,
    /** Its first scene timeline, once loaded (null without one), and
        every timeline by its name. */
    timeline: null,
    timelines: {},
    get root() {
      return root;
    },
    /** Motion `name` played (looping unless `loop` is false: then back to
        the idle). */
    play: (name, loop = true) => play(clipNamed(name), loop),
    /** Seen through camera `id` (its id or name), getting there in `seconds`. */
    lookThrough: (id, seconds = 1) => flyTo(id, seconds),
    /** Text part `part` (its id or name)'s letters animated in, or out
        (`mode` 'out'), as its Text animation says. */
    animateText: (part, mode = 'in') => {
      const id = fidOf(part);
      if (id) texts?.play(id, mode === 'out' ? 'out' : 'in');
    },
    /** The video on part `part` (its id or name) played, paused or
        stopped (`mode` 'play', 'pause' or 'stop'). */
    playVideo: (part, mode = 'play') => {
      const id = fidOf(part);
      if (id)
        videos?.play(id, ['pause', 'stop'].includes(mode) ? mode : 'play');
    },
    /** The particles from part `part` (its id or name) started, stopped,
        paused or cleared (`mode` 'play', 'stop', 'pause' or 'clear'). */
    playParticles: (part, mode = 'play') => {
      const id = fidOf(part);
      if (id)
        particles?.play(
          id,
          ['stop', 'pause', 'clear'].includes(mode) ? mode : 'play',
        );
    },
    /** Part `part` (its id or name, or 'player') pushed `dir` ('up',
        'away' from the player, 'forward' the way it faces, or [x, y, z]) at
        `speed` m/s, as a Push action does. */
    push: (part, dir = 'up', speed = 3) =>
      physics?.push(part === 'player' ? part : fidOf(part), dir, speed),
    /** Part `part` (its id or name, or 'player') back where it started;
        none: everything. */
    restart: (part = null) =>
      physics?.restart(part === 'player' || !part ? part : fidOf(part)),
    /** Part `part` (its id or name) to its state `state` (its id or
        name; 'base': back as it was). */
    send: (part, state, a) => {
      const id = fidOf(part);
      const want = String(state ?? '').toLowerCase();
      const sid =
        want === 'base'
          ? 'base'
          : (statesOf(root)[id] || []).find(
              (s) => s.id === state || s.name.toLowerCase() === want,
            )?.id;
      if (id && sid) player?.send(id, sid, a);
    },
    /** Listens for `name` (a name it tells the page, or an interaction's
        kind: 'click'; '*' for all); returns what stops it. */
    on(name, fn) {
      const k = name === '*' ? '*' : signalName(name) || name;
      heard.set(k, [...(heard.get(k) || []), fn]);
      return () =>
        heard.set(
          k,
          (heard.get(k) || []).filter((f) => f !== fn),
        );
    },
    /** The page says `name`: the interactions waiting for it run. */
    trigger: (name) => player?.trigger(name) || 0,
    /** Its scroll interactions as far along as `k` (0–1). */
    setScroll: (k) => player?.setScroll(k),
    /** Its variables as they are now ({ name: value }), once loaded. */
    get variables() {
      return player?.variables || {};
    },
    /** Variable `name` set to `value`, as a Set a variable action would
        (what waits on it runs, texts showing it change). */
    setVariable: (name, value) => player?.setVariable(name, value) || false,
    /** Its sounds muted, or (false) heard again. */
    mute: (on = true) => {
      sounds?.mute(on);
      drawMute();
    },
    get muted() {
      return !!sounds?.muted;
    },
    /** What scrolls its scroll interactions from now on, as the `scroll`
        option says: 'none' for setScroll alone. */
    scrollWith: (mode) => void (opts.scroll = mode),
    dispose() {
      if (gone) return;
      gone = true;
      renderer.setAnimationLoop(null);
      for (const f of off) f();
      heard.clear();
      io.disconnect();
      ro?.disconnect();
      player?.stop();
      for (const t of timelines.values()) t.stop();
      sounds?.dispose();
      lives?.stop();
      mute?.remove();
      texts?.stop();
      videos?.dispose();
      particles?.dispose();
      webs?.dispose();
      physics?.stop();
      pads?.();
      mixer?.stopAllAction();
      orbit.dispose();
      look.dispose();
      draco.dispose();
      root?.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [].concat(o.material || [])) {
          for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
          m.dispose();
        }
      });
      renderer.dispose();
      canvas.remove();
      bar.remove();
      note?.remove();
      poster?.remove();
      if (staged) host.style.background = '';
    },
  };
  return handle;
}
