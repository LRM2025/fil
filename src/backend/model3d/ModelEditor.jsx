import { money } from '../../data/money.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box3,
  Euler,
  FileLoader,
  Group,
  LoadingManager,
  Scene,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import dracoWasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import dracoWrapper from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import dracoJs from 'three/examples/jsm/libs/draco/gltf/draco_decoder.js?url';
import basisJs from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import basisWasm from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Boundary, Icon, PartTrouble, useUI } from '../ui.jsx';
import DesignHistory, { versionWhen } from '../design/DesignHistory.jsx';
import { pressing, useAutosave, SaveState } from '../design/autosave.jsx';
import '../design/design.css';
import { createViewport } from './viewport.js';
import { checkBasis } from './basisCheck.js';
import {
  applyOp,
  applyOps,
  bodyPartsOf,
  byId,
  changeFacts,
  characterParts,
  coverOf,
  displayName,
  faceEye,
  ensureIds,
  facingOf,
  idMark,
  setIdMark,
  startIdRun,
  stopIdRun,
  floorOf,
  hasSkeleton,
  isLocked,
  layerRows,
  objectsBrief,
  setTitle,
  staticCopy,
  statsOf,
  summarize,
  worldBox,
} from './scene.js';
import { keepParts, partsKept, topParts } from './partClip.js';
import { orthoKey, SIDES, sideOfKey, viewName } from './precise.js';
import { PART_REF } from './arrange.js';
import { TEMPLATES_3D, templateNamed } from '../../data/templates3d.js';
import { LIBRARY_3D } from '../../data/library3d.js';
import { AddPanel, DRAG_TYPE } from './AddPanel.jsx';
import { ShapeSection } from './ShapePanel.jsx';
import { shapeDefaults, SHAPE_KINDS } from './shapeKinds.js';
import { loadFont, paramsOf, textKey } from './shapes.js';
import { TextAnimSection } from './TextAnimPanel.jsx';
import { VideoSection } from './VideoPanel.jsx';
import { VIDEO_BYTES_MOST, videoAsset, videoRef } from './videoKinds.js';
import {
  PARTICLE_PRESETS,
  particlesOf,
  waitingInCheck,
} from './particleKinds.js';
import { ParticleSection } from './ParticlePanel.jsx';
import { particlePicture } from './particlePicture.js';
import { vrmRefusal } from './vrm.js';
import { PhysicsSection } from './PhysicsPanel.jsx';
import { hasPhysics, physicsOf } from './physicsKinds.js';
import { WebSection } from './WebPanel.jsx';
import {
  WEB_WIDTH,
  webHeight,
  webPicture,
  websOf,
  webUrl,
} from './webKinds.js';
import { faceOf } from './videoPlay.js';
import { drawPage } from '../pageThumbs.js';
import { COMBINE_MODES, csgReady } from './csg.js';
import { loadPolyHaven, polyHavenModels, polyHavenSkies } from './polyHaven.js';
import { bestSky, SKY_KINDS, SKY_PICKS } from './skies.js';
import { bestAsset } from './assetMatch.js';
import {
  InteractionsSection,
  previewHints,
  StatesSection,
  VariablesSection,
} from './InteractPanel.jsx';
import { createPlayer, showState } from './interact.js';
import {
  shownValue,
  soundAsset,
  soundNames,
  soundsOf,
  SOUND_BYTES_MOST,
  varsIn,
  varsOf,
} from './logic.js';
import { createSounds } from './soundPlay.js';
import { createLiveTexts } from './liveText.js';
import {
  ACTIONS_MOST,
  easeAt,
  eventsOf,
  eventWords,
  pageSignals,
  statesOf,
  stateValues,
} from './states.js';
import { lookBrief, lookOf, photoFile, VIEW_MODES } from './look.js';
import ScenePanel, { StatsSection } from './ScenePanel.jsx';
import PrintSection from './PrintSection.jsx';
import ConceptSection from './ConceptSection.jsx';
import { conceptCuts, readConcept, reviewOf } from './conceptReview.js';
import { VIEW_LABELS } from './concept.js';
import {
  clipSheet,
  clipStretch,
  frameMarked,
  REVIEW_AT,
  REVIEW_CLIPS_MOST,
  SAY_MOST,
  stretchEdges,
  stretchWords,
} from './clipReview.js';
import {
  PRINT_KINDS,
  printCheck,
  printInput,
  printWords,
} from './printCheck.js';
import SourceSection, { BuildSection } from './SourcePanel.jsx';
import { ColorWell, Num, Section, Seg, Slide, Toggle } from './controls.jsx';
import {
  clipsFor,
  codeGlb,
  download,
  exportFor,
  exportGlb,
  EXPORTS,
  PRINT_HEIGHTS,
} from './exports.js';
import {
  bindMotions,
  inPartWithMotions,
  motionsFromFile,
  motionsOf,
  motionsToSave,
  setMotions,
} from './partMotions.js';
import {
  CODE_KINDS as CODE_SAY,
  fingerprint,
  oneFile,
  projectFiles,
  promptText,
  sceneData,
  sceneFacts,
  siteFiles,
  sitePlace,
  slugOf,
  THREE_VERSION,
} from './codeExport.js';
import { copyText } from '../copyText.js';
import { detailReady } from './detail.js';
import { budgetWords } from './budget.js';
import { atlasFor, mergePreview, mergeWords } from './merge.js';
import { FINISHES, finishSwatch, PHYSICAL } from './finishes.js';
import { ShaderSection } from './ShaderPanel.jsx';
import { MeshEditSection } from './MeshEditPanel.jsx';
import { editNotes, editRefusal, toRanges } from './meshEdit.js';
import { LayerSection } from './LayerPanel.jsx';
import { SHADER_OBJECTS } from './shaderKinds.js';
import PosePanel from './PosePanel.jsx';
import Timeline from './Timeline.jsx';
import SceneTimeline, { forgetCopiedKeys } from './SceneTimeline.jsx';
import {
  createTimeline,
  createTimelines,
  findTimeline,
  hasKeys,
  lookAt,
  MAIN,
  timelineAction,
  timelineOf,
  timelinesOf,
  timelineWords,
} from './timeline.js';
import { timelineShots } from './timelineKeys.js';
import { cameraAt, keyedOf, lightsAt, retargetClip } from './anim.js';
import { clone as cloneDeep } from 'three/addons/utils/SkeletonUtils.js';
import { blendShapesOf, rememberPose, skeletonOf } from './pose.js';
import { BUDGETS } from './look.js';
import {
  FBX_PRESETS,
  GEAR_UP,
  REPAINT_STYLES,
  RUN_ICONS,
  RUN_PNG_MAX,
  RUNS,
  UPSCALES,
  UPSCALE_VIEWS,
  gearUpCredits,
  remakeCredits,
  runCredits,
} from './runs.js';
import {
  bakeModel,
  forwardOf,
  layoutViews,
  maskModel,
  maskSheetOf,
  paintableOf,
  paintBack,
  sheetOf,
  VIEWS,
} from './repaint.js';
import { nameClips, playable, rolesOf, wordsName } from './motion.js';
import MotionPanel from './MotionPanel.jsx';
import PlayView from './PlayView.jsx';
import { bodyColours, compileCode, eyesOf, lensesOf } from './proc.js';
import { boneRoles, jointsOf } from './bones.js';
import { clothOf } from './springs.js';
import { placeGear } from './equip.js';
import { dropStrays, wearFit, wornIn } from './wear.js';
import { bendsWithBody, nearBody } from './bind.js';
import { bendsOnEquip } from '../../../server/gearPlan.js';
import { bodyOf, clipOverlaps, fixOverlaps, overlapWords } from './overlaps.js';
import Model3dAgent, { useModel3dAgent } from './Model3dAgent.jsx';
import { MOTION_CODE } from './procMotions.js';
import RenderPanel from './RenderPanel.jsx';
import {
  ArrangeSection,
  CopiesSection,
  PivotRow,
  PlaceButtons,
  ScatterSection,
} from './ArrangePanel.jsx';
import {
  renderFrames,
  renderGif,
  renderMp4,
  renderStill,
  renderWebm,
} from './render.js';
import { createSequence, sequenceSteps, stepWords } from './sequence.js';
import { RetopoSection, UpscaleSection } from './TripoTools.jsx';
import {
  CHECK_FRAMES,
  camerasOf,
  findCamera,
  frameIn,
  GIF_SIZES,
  lensFor,
  moveAt,
  moveWords,
  normalMove,
  ratioOf,
  sizeOf,
  STILL_SIZES,
  FRAME_RATES,
  VIDEO_FPS,
  VIDEO_MOST,
  VIDEO_SIZES,
  VIEW_FOV,
  VIEW_LENS,
  verticalAngle,
  viewAlong,
} from './shots.js';
import './model3d.css';

/* The full view's Edit tab for a 3D model: the model as a scene of parts
   (Layers), a viewport to orbit, pick, move, turn and size them, and paint
   faces into parts of their own; the picked part's place and look; an
   agent that changes the scene as asked (server/model3d.js); and runs on
   Tripo that split the model into parts, retexture a part, make one again
   or add an object from words or a picture; and Add (AddPanel.jsx), the
   left panel's second tab: shapes that keep their settings, the library
   of models, your own, templates. Every change can be undone. It saves
   itself as Design does: each save a new version of the model, which
   Version history (beside the top bar's save state) lists. `setup`
   (WorkspaceCanvas): { save, agent, run, result, send, history, assetOf,
   library, whyNot, tripo }. */

const TOOLS = [
  ['select', 'Select', 'V', 'pointer'],
  ['translate', 'Move', 'W', 'move3d'],
  ['rotate', 'Rotate', 'E', 'rotate3d'],
  ['scale', 'Scale', 'R', 'expand'],
  ['pivot', 'Pivot', 'Y', 'pivot'],
  // (Tab only while the view has the keys, after a click in it: anywhere
  // else Tab still goes from control to control.)
  ['edit', 'Edit', 'Tab', 'pen-tool'],
  ['paint', 'Paint', 'B', 'brush'],
  ['pose', 'Pose', 'O', 'bone'],
];
// A model this large opens as its lighter copy (the view version), when
// it has one: editing millions of triangles in a browser tab stalls it.
const LEAN_FROM = 40 * 1024 * 1024;
const POLL = 4000;
// The view modes' icons, in the order Z goes through them.
const MODE_ICONS = {
  rendered: 'sun',
  solid: 'circle',
  matcap: 'droplet',
  wire: 'mesh',
  normals: 'compass',
  xray: 'scan-eye',
};
// A save comes a moment after changes settle, and while they keep coming
// at most every two minutes: each is the whole model, a big file.
const SAVE_WAIT = 2500;
const SAVE_GAP = 120000;
// How long a version saved elsewhere may take to show on the node.
const NODE_CATCHES_UP = 4000;

/* Draco-compressed models (an upload from elsewhere) decode with three's
   own decoder, served with the app rather than from a CDN. */
const DRACO_FILES = {
  'draco_decoder.wasm': dracoWasm,
  'draco_wasm_wrapper.js': dracoWrapper,
  'draco_decoder.js': dracoJs,
};
class Draco extends DRACOLoader {
  _loadLibrary(name, type) {
    const files = new FileLoader(this.manager);
    files.setResponseType(type);
    return new Promise((ok, no) =>
      files.load(DRACO_FILES[name], ok, undefined, no),
    );
  }
}
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
loader.setDRACOLoader(new Draco());
/* KTX2 textures (a model made for the web: Export's For the web, a
   page's code) transcode with three's own Basis Universal transcoder,
   served with the app too, into what this GPU reads (asked once, of a
   context of its own, its ETC2 drawn first: basisCheck.js). */
const basisFiles = new LoadingManager().setURLModifier((u) =>
  /basis_transcoder\.js$/.test(u)
    ? basisJs
    : /basis_transcoder\.wasm$/.test(u)
      ? basisWasm
      : u,
);
let ktx2 = null;
function readKtx2() {
  if (ktx2 || typeof document === 'undefined') return;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return;
  ktx2 = checkBasis(
    new KTX2Loader(basisFiles).detectSupport({
      extensions: {
        has: (n) => !!gl.getExtension(n),
        get: (n) => gl.getExtension(n),
      },
    }),
    gl,
  );
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  loader.setKTX2Loader(ktx2);
}

/** A GLB at `url` as a scene of its own, its parts given ids, and its
    motions. */
async function loadScene(url, onProgress) {
  readKtx2();
  const gltf = await loader.loadAsync(
    url,
    (e) => e.total && onProgress?.(e.loaded / e.total),
  );
  const root = new Scene();
  root.name = gltf.scene.name || 'Scene';
  // What the editor keeps in the file (its Meshy rig, Play's roles).
  Object.assign(root.userData, gltf.scene.userData);
  for (const c of [...gltf.scene.children]) root.add(c);
  root.traverse((o) => {
    // A skinned mesh's bounds are its rest pose's; don't cull it by them.
    if (o.isSkinnedMesh) o.frustumCulled = false;
  });
  ensureIds(root, { opening: true });
  // The pose it came in, for As opened and a bone's Reset.
  rememberPose(root);
  return { root, animations: gltf.animations || [] };
}

const uid = () => Math.random().toString(36).slice(2, 10);
// Meshy keeps a rig three days; one with half an hour left is used.
const rigLiveOf = (fil) =>
  !!fil?.meshyRig && Number(fil.meshyRigUntil) > Date.now() + 30 * 60 * 1000;
/** The character's parts alone, as drawn, for Meshy to rig. */
function characterCopy(root) {
  const g = new Group();
  for (const c of characterParts(root)) g.add(staticCopy(c));
  return g;
}
const short = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
/** Model `root`'s variables at their start values (logic.js), as its
    texts show them in a render or a picture of it. */
const startValues = (root) =>
  Object.fromEntries(varsOf(root).map((v) => [v.name, v.start]));
/** Library files, one of each name (its versions share it): the newest. */
const onceEach = (list) => {
  const seen = new Set();
  return [...list]
    .sort((a, b) =>
      String(b.created_at || '').localeCompare(String(a.created_at || '')),
    )
    .filter((a) => {
      const k = String(a.name || '').toLowerCase();
      return !seen.has(k) && seen.add(k);
    });
};
/** A library model's parts named for people (library3d.js): the wrappers
    its file was packed in taken out (one inside another, a "(Clone)"),
    so Layers shows the model and then its colours, each part named by its
    colour (its material's name: "Red", "Light brown"). */
function tidyLibrary(root) {
  const plainWrap = (o) =>
    o && !o.isMesh && !o.isBone && !o.children.some((c) => c.isBone);
  const hoist = (o) => {
    const p = o.parent;
    for (const c of [...o.children]) p.attach(c);
    p.remove(o);
  };
  root.updateMatrixWorld(true);
  while (root.children.length === 1 && plainWrap(root.children[0]))
    hoist(root.children[0]);
  const clones = [];
  root.traverse(
    (o) =>
      o !== root && plainWrap(o) && /\(Clone\)$/.test(o.name) && clones.push(o),
  );
  clones.forEach(hoist);
  root.traverse((o) => {
    if (o.isMesh && !Array.isArray(o.material) && o.material?.name)
      o.name = o.material.name;
  });
  return root;
}
/** The parts with motions of their own (library people in a scene), as
    the agent reads them: id, name, what they play, their first motions. */
function partsWithOwnMotions(r) {
  const out = [];
  r.traverse((o) => {
    const list = o.userData?.fid ? motionsOf(o) : [];
    if (list.length && out.length < 30)
      out.push({
        part: o.userData.fid,
        name: o.name,
        playing:
          o.userData.motion && !o.userData.motion.off
            ? o.userData.motion.clip
            : null,
        motions: list.slice(0, 16).map((c) => c.name),
      });
  });
  return out;
}
const VIEW_LIST = Object.keys(VIEW_MODES);

function RunButton({ kind, why, busy, onRun, label, credits }) {
  const spec = RUNS[kind];
  return (
    <button
      type="button"
      className="btn btn-sm m3-run"
      disabled={!!why || busy}
      data-tip={why || undefined}
      onClick={onRun}
    >
      {busy ? (
        <span className="spin" />
      ) : (
        <Icon name={RUN_ICONS[kind] || (spec.meshy ? 'steps' : 'wand')} />
      )}
      {label || spec.label}
      <span className="m3-price">{money(credits ?? spec.credits)}</span>
    </button>
  );
}

/** What a run is doing, in words: Tripo's edits, or Meshy's motions. */
const runWords = (r) => {
  if (r.kind === 'remake')
    return {
      starting: 'Drawing it from four sides…',
      running:
        r.phase === 'model'
          ? 'Tripo is modelling and rigging it · 3–6 min'
          : r.to === GEAR_UP
            ? 'Nano Banana is drawing it in the gear · about a minute'
            : 'Nano Banana is drawing its turnaround · about a minute',
      placing: 'Putting it in and bringing its motions over…',
      done: 'Done',
      failed: 'Didn’t work',
    }[r.status];
  if (RUNS[r.kind]?.style || RUNS[r.kind]?.brush)
    return {
      starting: 'Drawing it from four sides…',
      running: `Nano Banana is ${r.kind === 'brush' ? 'painting the area' : 'repainting it'} · about a minute`,
      placing: 'Painting it onto its texture…',
      done: 'Done',
      failed: 'Didn’t work',
    }[r.status];
  const who = RUNS[r.kind]?.meshy ? 'Meshy' : 'Tripo';
  return {
    starting: `Sending to ${who}…`,
    running: `${who} is making it · ${who === 'Meshy' ? '2–5' : '1–3'} min`,
    placing: 'Putting it in…',
    done: 'Done',
    failed: 'Didn’t work',
  }[r.status];
};

/** Where they look from, for the agent: around the model in degrees (as a
    light's: 0 from the front, +z; 90 from its left, +x), how high (degrees
    above level), how far, and what at; the side's view they're in (Front,
    Top…: `from`) and whether it's drawn orthographic. */
export function viewerOf({ position, target, side = null, ortho = false }) {
  const d = position.map((x, i) => x - target[i]);
  const flat = Math.hypot(d[0], d[2]);
  const deg = (v) => Math.round((v * 180) / Math.PI);
  return {
    around: deg(Math.atan2(d[0], d[2])),
    height: deg(Math.atan2(d[1], flat)),
    distance: Math.round(Math.hypot(...d) * 1000) / 1000,
    target: target.map((x) => Math.round(x * 1000) / 1000),
    ...(side ? { from: side } : {}),
    ...(ortho ? { ortho: true } : {}),
  };
}

/** The model from the front and from its right side, each with a ruler,
    side by side in one JPEG (null when either can't be drawn). */
async function frontAndSide(view) {
  const [front, side] = await Promise.all([
    view.shot({
      width: 640,
      height: 800,
      type: 'image/png',
      front: true,
      ruler: true,
    }),
    view.shot({
      width: 640,
      height: 800,
      type: 'image/png',
      side: true,
      ruler: true,
    }),
  ]);
  if (!front || !side) return front || null;
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 800;
  const g = c.getContext('2d');
  const [a, b] = await Promise.all([
    createImageBitmap(front),
    createImageBitmap(side),
  ]);
  g.drawImage(a, 0, 0);
  g.drawImage(b, 640, 0);
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(639, 0, 2, 800);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}

export default function ModelEditor({
  asset,
  setup,
  tabs,
  active,
  onClose,
  onDirty,
  onSaved,
  ask = 0,
  behind = false,
}) {
  const { toast } = useUI();
  const setupRef = useRef(setup);
  setupRef.current = setup;
  // Its node, when it's one of the canvas's and not a file opened from the
  // Library: the one it was opened on. Its saves go back there, whatever
  // happens to the file.
  const nodeId = useRef(setup.sceneKey || null);
  const host = useRef(null);
  const view = useRef(null);
  const timeAt = useRef(0);
  const rootRef = useRef(null);
  // The clip playing, for work that outlives a render (snapshot).
  const playingRef = useRef(null);
  // A motion previewed under the pointer (previewClip): { was, time, paused, shown, wait }.
  const hoverClip = useRef(null);
  const anims = useRef([]);
  if (import.meta.env.DEV)
    window.__m3 = {
      root: () => rootRef.current,
      view: () => view.current,
      run: (ops, label) => run(ops, label),
      anims: () => anims.current,
      loadFont,
      undo: () => undo(),
      redo: () => redo(),
      pick: (id, add) => pick(id, add),
      // (Preview's physics, for the kit's checks.)
      physics: () => physicsRef.current,
      modelFrom: (a, op) => modelFrom(a, op),
      assetOf: (id) => setup.assetOf(id),
      models: () => models.current,
      startRun: (spec) => startRun(spec),
      setRuns: (fn) => setRuns(fn),
      playClip: (name) => playClip(name),
    };
  const models = useRef(new Map());
  // What the agent's last change touched, for a close look when it checks.
  const closeUp = useRef(null);
  // What the last change touched, for what its check pictures draw.
  const checkIds = useRef([]);
  // Steps: { id, label, undo, redo }.
  const past = useRef([]);
  const future = useRef([]);
  // Saved steps undone since: a newer version comes in with them still there.
  const undoneSaved = useRef([]);
  const pending = useRef(null);
  const [rev, setRev] = useState(0);
  const bump = () => setRev((n) => n + 1);
  const [savedAt, setSavedAt] = useState(0);
  const savedAtRef = useRef(0);
  savedAtRef.current = savedAt;
  const [loading, setLoading] = useState({ p: 0 });
  const [lean, setLean] = useState(false);
  const [current, setCurrent] = useState(asset);
  // What the magic brush paints the painted area as.
  const [brushWords, setBrushWords] = useState('');
  const currentRef = useRef(asset);
  currentRef.current = current;
  const [selected, setSelected] = useState([]);
  const [tool, setTool] = useState('select');
  const [brush, setBrush] = useState(0.04);
  const [paintedN, setPaintedN] = useState(0);
  // It opens on the agent, when there's one to ask.
  const [side, setSide] = useState(() => (setup.agent ? 'agent' : 'part'));
  // The scene timeline's Render: the Render tab with the timeline picked.
  const [renderWant, setRenderWant] = useState(null);
  useEffect(() => {
    if (side !== 'render') setRenderWant(null);
  }, [side]);
  // The left panel: Layers, or Add.
  const [left, setLeft] = useState('layers');
  // A part's state being edited ({ id, state }: Part › States), shown on
  // the part; and Preview, its interactions played (interact.js).
  const [stateEdit, setStateEdit] = useState(null);
  const stateEditRef = useRef(null);
  stateEditRef.current = stateEdit;
  const stateShown = useRef(null);
  const [previewOn, setPreviewOn] = useState(false);
  // A name Preview's interactions just told the page (Tell the page).
  const [told, setTold] = useState(null);
  const toldTimer = useRef(0);
  const playerRef = useRef(null);
  // Preview's sounds and texts showing variables (soundPlay.js,
  // liveText.js), and the variables as they are, shown in its bar.
  const previewSounds = useRef(null);
  const previewLives = useRef(null);
  const [previewVars, setPreviewVars] = useState(null);
  const [previewMuted, setPreviewMuted] = useState(false);
  // Preview's physics (physicsPlay.js), once Rapier is in.
  const physicsRef = useRef(null);
  // The Timeline's Scene while it's open (SceneTimeline.jsx): its keys, its ops at base.
  const sceneTl = useRef(null);
  // Preview's scene timeline, playing from the start.
  const previewTl = useRef(null);
  const viewBefore = useRef(null);
  const addSearch = useRef(null);
  // Version history, in the side in place of its tabs (as Design's).
  const [showHist, setShowHist] = useState(false);
  const sideOver = showHist || false;
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // Changes being made over a while (code running): no save till they're in.
  const making = useRef(0);
  const [renaming, setRenaming] = useState(null);
  const [runs, setRuns] = useState([]);
  // A repaint's model as it was drawn for it (repaint.js), by its run's key,
  // to paint the restyled picture back onto when it comes.
  const sheets = useRef(new Map());
  const [viewing, setViewing] = useState(null);
  const [histRev, setHistRev] = useState(0);
  // The clip playing in the viewport, where it is, and Play mode.
  const [playing, setPlaying] = useState(null);
  const [clipTime, setClipTime] = useState(0);
  const [clipPaused, setClipPaused] = useState(false);
  const [playMode, setPlayMode] = useState(false);
  // How the view draws the model (look.js VIEW_MODES), and the picked
  // parts shown alone (Isolate).
  const [viewMode, setViewMode] = useState('rendered');
  // The side the view looks from (Front, Top…: precise.js SIDES) and
  // whether it's orthographic, as the viewport says.
  const [viewSide, setViewSide] = useState({ side: null, ortho: false });
  // The bone picked in Pose (by name), the skeleton shown, and the budget Stats
  // measures against (as last picked).
  const [boneSel, setBoneSel] = useState(null);
  const [showBones, setShowBones] = useState(false);
  const [budget, setBudgetState] = useState(() => {
    try {
      return BUDGETS[localStorage.getItem('fil.3d.budget')]
        ? localStorage.getItem('fil.3d.budget')
        : 'web';
    } catch {
      return 'web';
    }
  });
  const setBudget = (v) => {
    if (!BUDGETS[v]) return;
    setBudgetState(v);
    try {
      localStorage.setItem('fil.3d.budget', v);
    } catch {
      // (Kept for this visit only.)
    }
  };
  const [isolate, setIsolate] = useState(false);
  // Scene › Source growing it again (regrow).
  const [regrowing, setRegrowing] = useState(false);
  // The part made by code being built again (Part › Code).
  const [rebuilding, setRebuilding] = useState(null);
  const top = past.current.at(-1)?.id || 0;
  const dirty = top !== savedAt;
  useEffect(() => onDirty?.(dirty), [dirty]);

  // A part's video or a photographed sky's own file (fil.videos,
  // look.photo): a library file's address, fresh. The view and Play use it.
  const fileSource = async (src) => {
    const id = videoAsset(src);
    if (!id) return src;
    return (await setup.assetOf?.(id))?.url || null;
  };

  // New parts' ids, this person's own (scene.js startIdRun).
  useEffect(() => {
    startIdRun();
    return stopIdRun;
  }, []);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /* The viewport, and the model in it. */
  const loadInto = useCallback(async (a, { quiet = false } = {}) => {
    const big = (a.size_bytes || 0) > LEAN_FROM && a.view;
    const tries = big
      ? [[a.view, true]]
      : [
          [a.url, false],
          ...(a.view && a.view !== a.url ? [[a.view, true]] : []),
        ];
    let last;
    for (const [url, isLean] of tries) {
      try {
        if (!quiet) setLoading({ p: 0 });
        const got = await loadScene(
          url,
          quiet ? undefined : (p) => setLoading({ p }),
        );
        return { ...got, lean: isLean };
      } catch (e) {
        last = e;
      }
    }
    throw last || new Error('This model couldn’t be opened.');
  }, []);
  useEffect(() => {
    const v = createViewport(host.current, {
      select: (id, add) => pick(id, add),
      // A box dragged over the view: what it picks as it goes.
      pick: (ids) => {
        setSelected(ids);
        if (ids.length) setShowHist(false);
      },
      side: (s) => setViewSide(s),
      locked: (o) => isLocked(rootRef.current, o),
      unit: () => unitsPerMetre(),
      // The views' front: the way a character faces, else +z.
      front: () => (rootRef.current ? facingOf(rootRef.current) : null),
      pickBone: (name) => setBoneSel(name),
      change: (op) => changed(op),
      paint: (n) => setPaintedN(n),
      // The Edit tool: what it has picked, an edit to make, a word to say.
      edit: {
        state: (st) => setEditState(st),
        commit: (op, label) => editCommit.current(op, label),
        say: (words) => toast(words, { quiet: true }),
      },
      moving: () => {
        setRev((n) => n + 1);
      },
      // Looking through a camera: where its frame is, and where it's moved.
      frame: (r) =>
        setFrameRect((was) =>
          r &&
          was &&
          ['x', 'y', 'w', 'h'].every((k) => Math.abs(r[k] - was[k]) < 0.5)
            ? was
            : r,
        ),
      viewEnd: (at) => viewEnded.current?.(at),
      // The clip's time, for its scrubber, ten times a second.
      time: (t) => {
        const now = performance.now();
        // (A motion previewed under the pointer leaves the scrubber be.)
        if (
          hoverClip.current?.shown ||
          now - (timeAt.current || 0) < (timelineRef.current ? 33 : 100)
        )
          return;
        timeAt.current = now;
        setClipTime(t);
      },
    });
    view.current = v;
    v.setVideoSource(fileSource);
    let live = true;
    // Simplify's WebAssembly, ready before it's asked for.
    detailReady().catch(() => {});
    loadInto(asset)
      .then(async (first) => {
        if (!live) return;
        const got = first;
        setTitle(got.root, asset.name?.replace(/\.glb$/i, ''));
        rootRef.current = got.root;
        // (Each part's own motions back to it: partMotions.js.)
        anims.current = motionsFromFile(got.root, got.animations);
        setLean(got.lean);
        v.setModel(got.root);
        v.setPickable(pickable);
        setLoading(null);
        bump();
      })
      .catch(
        (e) =>
          live &&
          setLoading({ error: e?.message || 'This model couldn’t be opened.' }),
      );
    return () => {
      live = false;
      v.dispose();
    };
    // The editor opens on one model; a version opened replaces its scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const root = rootRef.current;
  // A version being looked at shows its own parts.
  const shownRoot = viewing?.root || root;
  const rows = useMemo(
    () => (shownRoot ? layerRows(shownRoot) : []),
    [shownRoot, rev],
  );
  const sel = useMemo(
    () => selected.map((id) => root && byId(root, id)).filter(Boolean),
    [selected, root, rev],
  );
  const one = sel.length === 1 ? sel[0] : null;
  // In Pose the bone picked has the gizmo; otherwise the parts.
  const boneObj = useMemo(
    () =>
      boneSel && root ? skeletonOf(root).byName.get(boneSel) || null : null,
    [boneSel, root, rev],
  );
  const rigged = useMemo(
    () => !!root && skeletonOf(root).list.length > 0,
    [root, rev],
  );
  useEffect(() => {
    view.current?.select(
      previewOn ? [] : tool === 'pose' ? (boneObj ? [boneObj] : []) : sel,
    );
  }, [sel, tool, boneObj, previewOn]);
  useEffect(() => view.current?.setMode(tool), [tool]);
  /* Edit: one mesh part's shape by hand (meshEdit.js, meshEditView.js). The
     part picked is edited while the tool is on; a motion stops first, as its
     shape is edited at rest. */
  const [editState, setEditState] = useState(null);
  const [lastEdit, setLastEdit] = useState(null);
  const editWhy = tool === 'edit' && one ? editRefusal(one, root) : '';
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    if (
      tool === 'edit' &&
      one &&
      !editWhy &&
      !viewing &&
      !previewOn &&
      !loading
    ) {
      if (v.edit.mesh !== one) {
        playClip(null);
        v.edit.start(one);
        // (No box round the part while its shape is edited.)
        v.refreshSelection();
      }
    } else if (v.edit.active) {
      v.edit.stop();
      v.refreshSelection();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, one, editWhy, viewing, previewOn, loading]);
  useEffect(() => setLastEdit(null), [one, tool]);
  // (Its edits are in the Part tab.)
  useEffect(() => {
    if (tool === 'edit') setSide('part');
  }, [tool]);
  const editCommit = useRef(() => {});
  /** An edit made (the gizmo let go, an extrude kept, a button): one step to
      undo, with what was picked before and after it. */
  editCommit.current = (op, label) => {
    const ed = view.current?.edit;
    if (!ed?.active) return null;
    const before = ed.pickNow();
    const step = run([op], label);
    if (!step?.count) return null;
    ed.setNextPick(step.meshPick);
    const top = past.current.at(-1);
    if (top) top.editPick = { before, after: step.meshPick };
    setLastEdit(
      ['extrude', 'inset', 'bevel', 'merge'].includes(op.do) && top
        ? { op, stepId: top.id }
        : null,
    );
    return step;
  };
  /** The last edit again with other numbers (the panel's Last): in its place. */
  const adjustEdit = (op) => {
    if (!lastEdit || past.current.at(-1)?.id !== lastEdit.stepId) return;
    undo();
    editCommit.current(
      op,
      { extrude: 'Extrude', inset: 'Inset', bevel: 'Bevel', merge: 'Merge' }[
        op.do
      ],
    );
  };
  /** An edit or a pick asked for by a key or the panel. */
  function editAct(what) {
    const ed = view.current?.edit;
    if (!ed?.active || locked) return;
    const id = ed.mesh.userData.fid;
    const { faces, points } = ed.picked();
    const ranges = (list) => toRanges(list);
    if (what.startsWith('mode:')) return ed.setMode(what.slice(5));
    if (what.startsWith('kind:')) return ed.setKind(what.slice(5));
    if (what === 'pick:all') return ed.all();
    if (what === 'pick:linked') return ed.linked();
    if (what === 'pick:box') return ed.arm();
    if (what === 'xray') return ed.setXray(!ed.xray);
    if (what === 'extrude' || what === 'inset' || what === 'bevel')
      return ed.startModal(what);
    if (what === 'delete') {
      if (!faces.length)
        return toast('Pick faces to delete (3 for faces).', { quiet: true });
      return editCommit.current(
        { t: 'mesh', id, do: 'delete', faces: ranges(faces) },
        'Delete faces',
      );
    }
    if (what === 'merge')
      return editCommit.current(
        { t: 'mesh', id, do: 'merge', points: ranges(points), dist: 0.0001 },
        'Merge',
      );
    if (what === 'flip')
      return editCommit.current(
        { t: 'mesh', id, do: 'flip', faces: ranges(faces) },
        'Flip',
      );
  }
  // Posing stops any motion: bones are turned from the pose they stand in.
  useEffect(() => {
    // (Not while keying: the clip's pose is what's keyed.)
    if (tool === 'pose' && !keyingRef.current) playClip(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);
  useEffect(() => view.current?.setBones(showBones), [showBones]);
  // Hidden behind View, it draws nothing.
  useEffect(() => view.current?.pause(!active || playMode), [active, playMode]);
  useEffect(() => view.current?.setBrush(brush), [brush, root]);
  // The scene's look, as the Scene tab and the agent change it.
  useEffect(
    () => view.current?.setLook(shownRoot?.userData.fil?.look),
    [shownRoot, rev],
  );
  // Its photographed sky as the view has it: on its way, then in (with a
  // sun to light from, or none).
  const lookShown = shownRoot ? lookOf(shownRoot) : null;
  const skyFile = lookShown?.sky === 'photo' ? photoFile(lookShown.photo) : '';
  const [sky, setSky] = useState({ file: '', loading: false, sun: false });
  const [skyBusy, setSkyBusy] = useState(false);
  useEffect(() => {
    const v = view.current;
    if (!skyFile || !v)
      return void setSky({ file: '', loading: false, sun: false });
    let live = true;
    setSky((was) =>
      was.file === skyFile ? was : { file: skyFile, loading: true, sun: false },
    );
    v.skyReady().then(
      () =>
        live && setSky({ file: skyFile, loading: false, sun: !!v.skySun() }),
    );
    return () => {
      live = false;
    };
  }, [skyFile]);
  useEffect(() => view.current?.setViewMode(viewMode), [viewMode]);
  useEffect(
    () => view.current?.setIsolate(isolate ? sel : null),
    [isolate, sel],
  );

  // A click on a model put in picks it whole, then, clicked again, the
  // part of it clicked.
  function pickable(mesh) {
    const r = rootRef.current;
    let outer = null;
    for (let x = mesh; x && x !== r; x = x.parent) {
      // A scatter's copies are one part, always picked whole.
      if (x.userData?.scatter) return x;
      if (x.userData?.model && drawsAny(x)) outer = x;
    }
    if (!outer) return mesh;
    const inside = (id) => {
      const o = byId(r, id);
      for (let x = o; x; x = x.parent) if (x === outer) return true;
      return false;
    };
    return selectedRef.current.some(inside) ? mesh : outer;
  }
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  function pick(id, add) {
    setSelected((s) =>
      !id
        ? []
        : add
          ? s.includes(id)
            ? s.filter((x) => x !== id)
            : [...s, id]
          : [id],
    );
    if (id) setShowHist(false);
  }
  const placeLabel = () =>
    ({ translate: 'Move', rotate: 'Rotate', scale: 'Scale' })[
      view.current?.mode
    ] || 'Move';

  /* History. */
  function commit(label, step) {
    if (!step) return;
    stopDrop();
    past.current.push({ id: uid(), label, ...step });
    future.current = [];
    view.current?.forgetFaces();
    view.current?.refit();
    afterPose(step);
    bump();
    playDrop(step);
  }
  /* Drop: what fell shown falling, thirty frames a second, then where it
     rests (the step as made). Anything else done meanwhile ends it there. */
  const dropAnim = useRef(null);
  function playDrop(step) {
    const list = step.replays || [];
    if (!list.length) return;
    const total = Math.max(...list.map((r) => r.frames));
    const t0 = performance.now();
    const anim = { list, raf: 0 };
    const tick = () => {
      const k = Math.floor(((performance.now() - t0) / 1000) * 30);
      if (k >= total) return stopDrop();
      for (const r of list) r.replay(Math.min(k, r.frames - 1));
      anim.raf = requestAnimationFrame(tick);
    };
    dropAnim.current = anim;
    tick();
  }
  function stopDrop() {
    const a = dropAnim.current;
    if (!a) return;
    cancelAnimationFrame(a.raf);
    dropAnim.current = null;
    for (const r of a.list) r.rest();
    view.current?.refit();
  }
  const [dropping, setDropping] = useState(false);
  /** Parts `ids` dropped (scene.js settle): a moment's work, then shown falling. */
  function drop(ids) {
    if (dropping || !ids.length) return;
    settle();
    setDropping(true);
    setTimeout(() => {
      try {
        const step = run([{ t: 'settle', ids }], 'Drop');
        if (step?.facts?.[0])
          toast(
            step.facts[0].replace(/^./, (c) => c.toUpperCase()),
            { quiet: true },
          );
      } finally {
        setDropping(false);
      }
    }, 30);
  }
  /** After bones turned: the pose kept as the one to come back to, and
      the skeleton drawn anew when there are new bones. */
  const boneCount = useRef(0);
  function afterPose(step) {
    if (step?.pose) view.current?.holdPose();
    let n = 0;
    rootRef.current?.traverse((o) => o.isBone && n++);
    if (n !== boneCount.current) {
      boneCount.current = n;
      view.current?.refreshBones();
    }
  }
  /** Ops on the part whose state is being edited, as changes to that
      state: its place, turn, size, colour, opacity, glow, whether it
      shows. The rest of a material (metal, a finish) stays the part's. */
  function asStateOps(ops) {
    const se = stateEditRef.current;
    if (!se) return sceneTl.current ? sceneTl.current.keyOps(ops) : ops;
    return ops.flatMap((op) => {
      if (op?.id !== se.id) return [op];
      if (op.t === 'xf' && !op.rel)
        return [
          {
            t: 'stateSet',
            id: se.id,
            state: se.state,
            values: stateValues({ p: op.p, r: op.r, s: op.s }),
          },
        ];
      if (op.t === 'vis')
        return [
          {
            t: 'stateSet',
            id: se.id,
            state: se.state,
            values: { visible: !!op.v },
          },
        ];
      if (op.t === 'mat') {
        const values = stateValues({
          color: op.color,
          opacity: op.opacity,
          glow: op.emissive,
        });
        const { t, id, color, opacity, emissive, emissiveIntensity, ...rest } =
          op;
        const left = Object.keys(rest).length ? [{ t, id, ...rest }] : [];
        return Object.keys(values).length
          ? [{ t: 'stateSet', id: se.id, state: se.state, values }, ...left]
          : left;
      }
      return [op];
    });
  }
  function run(ops, label, { select = false, based = false } = {}) {
    const r = rootRef.current;
    if (!r) return null;
    // With the scene timeline open, changes are made to the scene as it is.
    if (sceneTl.current && !based)
      return sceneTl.current.atBase(() =>
        run(ops, label, { select, based: true }),
      );
    // A pivot moves the part's rest place, and every key and state with it:
    // read at rest, not under a motion or a state being edited. A merge
    // takes skins over as they stand, so at rest too.
    if (
      ops.some(
        (o) =>
          o?.t === 'pivot' ||
          o?.t === 'merge' ||
          o?.t === 'swing' ||
          o?.t === 'rigHumanoid',
      )
    ) {
      if (playingRef.current) playClip(null);
      stateShown.current?.();
      stateShown.current = null;
    }
    ops = asStateOps(ops);
    try {
      const step = applyOps({ root: r, models: models.current, anims }, ops);
      if (!step.count) {
        if (step.skipped.length) toast(step.skipped[0].why, { bad: true });
        return step;
      }
      commit(label, step);
      if (select && step.ids.length) setSelected(step.ids.slice(0, 1));
      else setSelected((s) => s.filter((id) => byId(r, id)));
      return step;
    } catch (e) {
      toast(e?.message || 'That change couldn’t be made.', { bad: true });
      return null;
    }
  }
  /** Scene › Source: a model opened from a Three.js scene grown again from
      its page with `values` (pageRun.js) and put in place of the old growth,
      with what was changed by hand on its parts kept (regrow.js), as one
      step to undo. */
  async function regrow(values) {
    const src = rootRef.current?.userData?.fil?.source;
    if (!src || regrowing) return;
    setRegrowing(true);
    try {
      // Parts read at rest, not mid-motion.
      toBase();
      playClip(null);
      const page = await setup.assetOf?.(src.asset);
      if (!page?.url)
        throw new Error(
          'Its page couldn’t be found: it may have been deleted.',
        );
      const text = await (await fetch(page.url)).text();
      const { growAgain } = await import('./pageRun.js');
      const got = await growAgain(src, values, text, {
        workspaceId: current?.workspace_id || asset.workspace_id,
      });
      const key = 'regrow:' + uid();
      models.current.set(key, got);
      const step = run([{ t: 'regrow', key }], 'Regrow');
      models.current.delete(key);
      if (step?.count) toast(step.facts[0] || 'Regrown', { quiet: true });
    } catch (e) {
      toast(e?.message || 'It couldn’t be grown again. Try again.', {
        bad: true,
      });
    } finally {
      setRegrowing(false);
    }
  }
  /** Part › Code: part `id`, made by code, built again in place from its
      code (or `code`, changed) with `values`, what was changed by hand on
      its pieces kept (regrow.js rebuildStep), as one step to undo. */
  async function rebuild(id, values, code) {
    if (rebuilding) return;
    // Rigged as a person (rigBuild.js): built again, its meshes would come
    // back off its skeleton.
    let rigged = false;
    byId(rootRef.current, id)?.traverse((o) => (rigged ||= !!o.isBone));
    if (rigged)
      return toast(
        'It’s rigged as a person: undo the rig to build it again, then rig it again.',
        { bad: true },
      );
    setRebuilding(id);
    try {
      toBase();
      playClip(null);
      const key = 'rebuild:' + uid();
      const out = await compileCode(
        { do: 'build', part: id, values, ...(code ? { code } : {}) },
        { root: rootRef.current, anims, key },
      );
      for (const [k, v] of out.models) models.current.set(k, v);
      const step = run(out.ops, code ? 'Run code' : 'Regrow');
      for (const [k] of out.models) models.current.delete(k);
      if (step?.count) toast(step.facts[0] || 'Built again', { quiet: true });
    } catch (e) {
      toast(e?.message || 'It couldn’t be built again.', { bad: true });
    } finally {
      setRebuilding(null);
    }
  }
  /** Part › On the body: a part worn on the character made to bend with
      the body (bind.js), or stiff again on one bone, measured at rest. */
  const [bending, setBending] = useState(false);
  function bend(id, on) {
    if (bending) return;
    toBase();
    playClip(null);
    setBending(true);
    // (A moment for the button to show it's at work: the weights take one.)
    setTimeout(() => {
      try {
        const step = run(
          [{ t: on ? 'bind' : 'unbind', id }],
          on ? 'Bend with the body' : 'Keep it stiff',
          { select: true },
        );
        const part = step?.count && byId(rootRef.current, step.ids[0]);
        if (part)
          toast(
            on
              ? `${displayName(part)} bends with the body`
              : `${displayName(part)} is stiff again`,
            { quiet: true },
          );
      } finally {
        setBending(false);
      }
    }, 30);
  }
  /** Steps made as one step to undo (`label`): scene ops as they are,
      and code (proc.js) run on the scene as the steps before it left it.
      Resolves to { step, notes }: notes say what couldn't be made. */
  async function makeSteps(steps, label) {
    toBase();
    const r = rootRef.current;
    if (!r) return { step: null, notes: ['The model isn’t open.'] };
    settle();
    // Code reads the character at rest.
    playClip(null);
    stopDrop();
    const done = [];
    const notes = [];
    const facts = [];
    const ids = [];
    // Where code painted, for a close look after.
    const regions = [];
    // A part the reply made earlier, by name ("@Bowl"), as its id: the
    // newest of that name.
    const refOf = (v) => {
      const want = v.slice(1).trim().toLowerCase();
      let hit = null;
      r.traverse((o) => {
        if (
          !o.userData?.fid ||
          ![o.name, displayName(o)].some(
            (n) =>
              String(n || '')
                .trim()
                .toLowerCase() === want,
          )
        )
          return;
        if (!hit || ids.lastIndexOf(o.userData.fid) > ids.lastIndexOf(hit))
          hit = o.userData.fid;
      });
      if (!hit) throw new Error(`There’s no part named ${v.slice(1)} yet.`);
      return hit;
    };
    const resolve = (v, key = '') =>
      typeof v === 'string' && key !== 'code' && PART_REF.test(v)
        ? refOf(v)
        : Array.isArray(v)
          ? v.map((x) => resolve(x))
          : v && typeof v === 'object' && !(v instanceof Float32Array)
            ? Object.fromEntries(
                Object.entries(v).map(([k, x]) => [k, resolve(x, k)]),
              )
            : v;
    const apply = (ops) => {
      const s = applyOps({ root: r, models: models.current, anims }, ops);
      if (s.count) done.push(s);
      ids.push(...s.ids);
      facts.push(...(s.facts || []));
      for (const x of s.skipped) notes.push(x.why);
    };
    making.current += 1;
    try {
      for (const raw of steps) {
        try {
          const s = resolve(raw);
          if (s.code) {
            const key = uid();
            const out = await compileCode(s.code, { root: r, anims, key });
            for (const [k, v] of out.models) models.current.set(k, v);
            apply(out.ops);
            facts.push(...(out.facts || []));
            if (out.region) regions.push(out.region);
          } else if (s.op?.t === 'retarget') {
            // A motion from a library model, by its name: loaded first.
            const key = await loadLibraryModel(s.op.from);
            apply([
              {
                t: 'clipRetarget',
                key,
                clip: s.op.clip,
                ...(s.op.name ? { name: s.op.name } : {}),
              },
            ]);
          } else if (s.op?.t === 'addModel') {
            const { key, a } = await loadLibraryModel(s.op.name, {
              asGroup: true,
            });
            sizeLikeCharacter(a.template, models.current.get(key));
            apply([
              {
                t: 'model',
                key,
                asset: a.id,
                name: a.name.replace(/\.glb$/i, ''),
                match: !a.template,
                ...(s.op.position ? { p: s.op.position } : {}),
              },
            ]);
          } else if (s.op?.t === 'equip') {
            // Gear made apart from the character (server/gearPlan.js), by
            // its name: loaded, fitted where it's worn as the character
            // stands at rest (equip.js), then moving with its bone.
            const { key, a } = await loadLibraryModel(s.op.model, {
              asGroup: true,
            });
            const name = s.op.name || a.name.replace(/\.glb$/i, '');
            const fit = placeGear(r, models.current.get(key), {
              ...s.op,
              name,
              asset: a.id,
            });
            apply([
              { t: 'model', key, asset: a.id, name, keep: true, on: fit.bone },
            ]);
            facts.push(fit.fact);
            // Soft gear (a cape) then bends with the body (bind.js).
            const made = models.current.get(key)?.userData?.fid;
            if (bendsOnEquip(s.op) && made && byId(r, made))
              apply([{ t: 'bind', id: made }]);
          } else if (s.op?.t === 'wear') {
            // A piece worn in a slot of the body (wear.js): turned to face
            // as the character does, sized to that part of it, in place of
            // what was there, then bending with the body or riding its bone.
            const { key, a } = await loadLibraryModel(s.op.model, {
              asGroup: true,
            });
            const name = s.op.name || a.name.replace(/\.glb$/i, '');
            const obj = models.current.get(key);
            // (A helmet's stray scraps underneath, as Tripo leaves some, out first.)
            const strays = s.op.slot === 'head' ? dropStrays(obj) : 0;
            const fit = wearFit(r, obj, {
              slot: s.op.slot,
              body: bodyPartsOf(r),
              faces: facingOf(r) || [0, 1],
              front: s.op.front || '+x',
              ...(s.op.fit ? { fit: s.op.fit } : {}),
              name,
            });
            obj.position.copy(fit.position);
            obj.quaternion.copy(fit.quaternion);
            obj.scale.copy(fit.scale);
            obj.userData.worn = { slot: s.op.slot, asset: a.id };
            const old = wornIn(r, s.op.slot);
            if (old.length) apply(old.map((id) => ({ t: 'del', id })));
            apply([
              { t: 'model', key, asset: a.id, name, keep: true, on: fit.bone },
            ]);
            facts.push(
              fit.fact +
                (old.length ? ', in place of what was worn there' : '') +
                (strays
                  ? `, a loose scrap under it taken out (${strays.toLocaleString('en-US')} triangles)`
                  : ''),
            );
            const made = obj.userData?.fid;
            // Out of the body where it cuts in (a helmet the head pokes
            // through, a plate made for a flatter chest), then bending with
            // it where it should.
            if (made && byId(r, made))
              apply([
                { t: 'fitBody', id: made },
                ...(fit.bend ? [{ t: 'bind', id: made }] : []),
              ]);
          } else if (s.op?.t === 'scatter' && s.op.model) {
            // Copies of a library model, by its name: loaded first.
            const { key, a } = await loadLibraryModel(s.op.model, {
              asGroup: true,
            });
            const { model, ...op } = s.op;
            apply([{ ...op, key, label: a.name.replace(/\.glb$/i, '') }]);
          } else if (s.op?.t === 'addAsset') {
            // A model from Add › Library by its name or words: the closest
            // match (low poly first, unless they want it realistic), at its
            // real size.
            const low =
              s.op.style === 'realistic'
                ? null
                : bestAsset(s.op.asset, LIBRARY_3D);
            const item =
              low ||
              (s.op.style === 'low'
                ? null
                : bestAsset(
                    s.op.asset,
                    await polyHavenModels().catch(() => []),
                  ));
            if (!item)
              throw new Error(
                `The library has nothing like “${s.op.asset}”. Build it with code, or propose add_object.`,
              );
            const gltf = item.ph ? await loadPolyHaven(item.ph) : null;
            const got = gltf
              ? { root: gltf.scene, animations: gltf.animations || [] }
              : await loadScene(`/library/3d/${item.id}.glb`);
            // Its motions, its own (a person added to a scene walks by
            // themselves): bound before the tidying renames its meshes.
            const own = bindMotions(got.root, got.animations || []);
            if (!gltf) tidyLibrary(got.root);
            const g = new Group();
            for (const c of [...got.root.children]) g.add(c);
            g.traverse((o) => {
              if (o.userData) delete o.userData.fid;
              if (o.isSkinnedMesh) o.frustumCulled = false;
            });
            const tall = worldBox(g).getSize(new Vector3()).y;
            g.scale.multiplyScalar(unitsPerMetre());
            if (own.length) {
              setMotions(g, own);
              // Standing as people do, not in its T-pose.
              const idle = own.find((c) => /^idle$/i.test(c.name));
              if (idle) g.userData.motion = { clip: idle.name, speed: 1 };
            }
            const key = uid();
            models.current.set(key, g);
            apply([
              {
                t: 'model',
                key,
                asset: item.ph ? 'polyhaven:' + item.ph : 'library:' + item.id,
                name: s.op.name || item.name,
                ...(s.op.p ? { p: s.op.p } : {}),
                ...(s.op.height ? { height: s.op.height } : {}),
              },
            ]);
            facts.push(
              `${s.op.name || item.name}${g.userData.fid ? ` (${g.userData.fid})` : ''}: from the library (${item.ph ? 'Poly Haven, realistic' : 'low poly, each colour its own part'}), ${Math.round((s.op.height ? s.op.height / unitsPerMetre() : tall) * 100) / 100} m tall${
                own.length
                  ? `; its own motions: ${own
                      .slice(0, 16)
                      .map((c) => c.name)
                      .join(
                        ', ',
                      )}${g.userData.motion ? ` (playing ${g.userData.motion.clip})` : ''}`
                  : ''
              }`,
            );
          } else if (s.op?.t === 'sky') {
            // A photographed sky by its name or words ("a beach at
            // sunset"): Poly Haven's closest, shown and loaded, then the
            // key light turned to its sun (unless sun is false).
            const all = await polyHavenSkies().catch(() => SKY_PICKS);
            const item =
              bestSky(s.op.find, all) ||
              (all !== SKY_PICKS ? bestSky(s.op.find, SKY_PICKS) : null);
            if (!item)
              throw new Error(
                `Poly Haven has no sky like “${s.op.find}”. Say a place, a time of day or the weather (a beach, sunset, overcast, a studio).`,
              );
            apply([
              {
                t: 'look',
                patch: {
                  ...s.op.patch,
                  photo: { ph: item.id, name: item.name },
                },
              },
            ]);
            const v = view.current;
            v?.setLook(r.userData.fil?.look);
            await v?.skyReady();
            const sun = s.op.sun === false ? null : v?.skySun();
            const lit = sun && sunPatch();
            if (lit) apply([{ t: 'look', patch: lit }]);
            const keyLight =
              lit &&
              lookOf(r).lights.find(
                (l) =>
                  l.id === lit.light.id || (lit.light.add && l.name === 'Sun'),
              );
            facts.push(
              `Sky: ${item.name} (Poly Haven ${item.id}; ${item.kinds.map((k) => SKY_KINDS[k].toLowerCase()).join(', ') || 'outdoors'}). ${
                lit
                  ? `Its sun is at around ${sun.around}°, height ${sun.height}°: ${keyLight ? `${keyLight.name} (${keyLight.id})` : 'the key light'} turned there with shadows, in its colour ${sun.color}`
                  : sun === null && s.op.sun !== false
                    ? 'It has no clear sun (even, soft light): the lights are as they were'
                    : 'Lights as they were'
              }`,
            );
          } else if (s.op?.t === 'combine') {
            await csgReady();
            apply([s.op]);
          } else if (
            (s.op?.t === 'add' && s.op.shape === 'text') ||
            (s.op?.t === 'shapeSet' &&
              byId(r, s.op.id)?.userData.shape === 'text')
          ) {
            // Words are made from their font: loaded first, at the weight
            // it has.
            const was =
              s.op.t === 'shapeSet'
                ? paramsOf(byId(r, s.op.id))
                : SHAPE_KINDS.text.params;
            const font =
              s.op.params?.font ||
              (s.op.t === 'shapeSet' ? was.font : was.font.def);
            const weight =
              s.op.params?.weight ||
              (s.op.t === 'shapeSet' ? was.weight : was.weight.def);
            const got = await loadFont(font, weight);
            apply([{ ...s.op, params: { ...s.op.params, weight: got } }]);
          } else if (
            s.op?.t === 'textAnim' &&
            s.op.anim &&
            byId(r, s.op.id)?.userData.shape === 'text'
          ) {
            // Its letters are kept from its font: loaded first (unless they're kept already).
            const p = paramsOf(byId(r, s.op.id));
            if (r.userData.fil?.texts?.[s.op.id]?.data?.key !== textKey(p))
              await loadFont(p.font, p.weight);
            apply([s.op]);
          } else if (
            (s.op?.t === 'eventAdd' || s.op?.t === 'eventSet') &&
            [
              ...((s.op.event || s.op.set)?.actions || []),
              ...((s.op.event || s.op.set)?.else || []),
            ].some((a) => (a?.do === 'sound' || a?.do === 'silence') && a.file)
          ) {
            // A library sound by its name, measured (one stopped, by its name too).
            const named = (list) =>
              Promise.all(
                list.map(async (a) => {
                  if ((a?.do !== 'sound' && a?.do !== 'silence') || !a.file)
                    return a;
                  const { file, ...rest } = a;
                  const got = await soundNamed(file);
                  return a.do === 'sound'
                    ? { ...rest, ...got }
                    : { ...rest, src: got.src };
                }),
              );
            const body = s.op.event || s.op.set;
            const fixed = {
              ...body,
              ...(Array.isArray(body.actions)
                ? { actions: await named(body.actions) }
                : {}),
              ...(Array.isArray(body.else)
                ? { else: await named(body.else) }
                : {}),
            };
            apply([
              { ...s.op, ...(s.op.event ? { event: fixed } : { set: fixed }) },
            ]);
          } else if (s.op?.t === 'video' && s.op.video?.file) {
            // A library video by its name, measured.
            const { file, ...rest } = s.op.video;
            apply([
              { ...s.op, video: { ...rest, ...(await videoNamed(file)) } },
            ]);
            // A part in front of it (a phone's dark glass) hides it: said, to fix.
            const cover = coverOf(
              r,
              s.op.id,
              faceEye(byId(r, s.op.id)) ||
                view.current?.camera?.position.clone(),
            );
            if (cover)
              facts.push(
                `${displayName(byId(r, s.op.id))} (${s.op.id})'s video is hidden by ${displayName(cover)} (${cover.userData.fid}) in front of it: set_video on ${cover.userData.fid} instead, and "file":"none" on ${s.op.id}`,
              );
          } else if (
            s.op?.t === 'layers' &&
            (s.op.add?.file ||
              s.op.set?.file ||
              s.op.layers?.some?.((l) => l.file))
          ) {
            // A layer's library picture by its name.
            const named = ({ file, ...rest }) =>
              file ? { ...rest, ...imageNamed(file) } : rest;
            apply([
              {
                ...s.op,
                ...(s.op.add ? { add: named(s.op.add) } : {}),
                ...(s.op.set ? { set: named(s.op.set) } : {}),
                ...(s.op.layers ? { layers: s.op.layers.map(named) } : {}),
              },
            ]);
          } else if (
            s.op?.t === 'web' &&
            s.op.web &&
            (s.op.web.url || s.op.web.w || s.op.web.scroll !== undefined)
          ) {
            // A page read and its picture drawn first (as Part › Web page does).
            const cur = websOf(r)[s.op.id];
            const got = await capturePage(s.op.id, s.op.web.url || cur?.url, {
              w: s.op.web.w || cur?.w || WEB_WIDTH,
              scroll: s.op.web.scroll ?? cur?.scroll ?? 0,
            });
            apply([{ ...s.op, web: { ...s.op.web, ...got } }]);
            const cover = coverOf(
              r,
              s.op.id,
              faceEye(byId(r, s.op.id)) ||
                view.current?.camera?.position.clone(),
            );
            if (cover)
              facts.push(
                `${displayName(byId(r, s.op.id))} (${s.op.id})'s page is hidden by ${displayName(cover)} (${cover.userData.fid}) in front of it: set_web on ${cover.userData.fid} instead, and "url":"none" on ${s.op.id}`,
              );
          } else if (s.op?.t === 'addWeb') {
            const got = await capturePage(null, s.op.web?.url, {
              w: s.op.web?.w || WEB_WIDTH,
              scroll: s.op.web?.scroll || 0,
            });
            apply([webScreenOp({ ...s.op.web, ...got }, s.op)]);
            facts.push(pageFact(got));
          } else if (s.op?.t === 'addVideo') {
            // A screen showing a library video, sized to it.
            const { file, ...rest } = s.op.video || {};
            apply([screenOp({ ...rest, ...(await videoNamed(file)) }, s.op)]);
            facts.push(`${s.op.name || 'A screen'}: added, showing ${file}`);
          } else if (
            s.op?.t === 'shaderObject' ||
            s.op?.t === 'addParticles' ||
            s.op?.t === 'particles'
          ) {
            // At a new shape's size here; a library picture by its name, read.
            const named =
              typeof s.op.particles?.picture === 'string'
                ? {
                    ...s.op.particles,
                    picture: await particlePictureNamed(s.op.particles.picture),
                  }
                : s.op.particles;
            apply([
              {
                unit: shapeUnit(),
                ...s.op,
                ...(named ? { particles: named } : {}),
              },
            ]);
          } else if (
            s.op?.t === 'camAdd' &&
            !s.op.cam?.fit &&
            !(s.op.cam?.position && s.op.cam?.target)
          ) {
            // A camera not placed: where they're looking.
            const at = view.current.getView();
            apply([
              {
                ...s.op,
                cam: {
                  lens: VIEW_LENS,
                  ...s.op.cam,
                  position: s.op.cam?.position || at.position,
                  target: s.op.cam?.target || at.target,
                },
              },
            ]);
          } else if (s.op) apply([s.op]);
        } catch (e) {
          const what = raw.code ? `${raw.code.name || raw.code.do}: ` : '';
          notes.push(what + (e?.message || 'That change couldn’t be made.'));
        }
      }
    } finally {
      making.current -= 1;
    }
    if (!done.length) return { step: null, notes, facts, regions };
    const step = {
      undo: () => [...done].reverse().forEach((d) => d.undo()),
      redo: () => done.forEach((d) => d.redo()),
      ops: done.flatMap((d) => d.ops),
      idFrom: done[0].idFrom,
      ids,
      count: done.reduce((n, d) => n + d.count, 0),
      pose: done.some((d) => d.pose),
      replays: done.flatMap((d) => d.replays || []),
      skipped: [],
    };
    commit(label, step);
    setSelected((sel) => sel.filter((id) => byId(r, id)));
    return { step, notes, facts, regions };
  }
  /** Idle, Walk, Run and Jump (or `names`) made by code for a character
      with a skeleton, free. */
  async function codeMotions(names) {
    const steps = names.map((name) => ({
      code: {
        do: 'animate',
        name,
        seconds: MOTION_CODE[name].seconds,
        code: MOTION_CODE[name].code,
      },
    }));
    const { step, notes } = await makeSteps(
      steps,
      `Motions by code: ${names.join(', ')}`,
    );
    if (notes.length) toast(notes[0], { bad: true });
    if (step?.count) {
      setSide('motion');
      playClip(names.includes('Walk') ? 'Walk' : names[0]);
      toast(
        `${names.length === 1 ? names[0] : `${names.length} motions`} made by code · ready to play`,
        { quiet: true },
      );
    }
  }
  // A slider or colour as it moves: shown, then kept as one step.
  function preview(op, label = 'Material', based = false, quiet = false) {
    const r = rootRef.current;
    if (!r) return;
    if (sceneTl.current && !based)
      return sceneTl.current.atBase(() => preview(op, label, true, quiet));
    pending.current?.step.undo();
    try {
      const [first, ...more] = asStateOps([op]);
      const idFrom = idMark();
      pending.current = {
        step: more.length
          ? applyOps({ root: r, models: models.current, anims }, [
              first,
              ...more,
            ])
          : applyOp({ root: r, models: models.current, anims }, first),
        label,
        ops: [first, ...more],
        idFrom,
      };
    } catch {
      pending.current = null;
    }
    // (`quiet`: the panel asking shows it itself, and the editor needn't be
    // drawn again for it, at every step of a slider, on a heavy model.)
    if (!quiet) bump();
  }
  function settle() {
    const p = pending.current;
    pending.current = null;
    if (p) commit(p.label, { ...p.step, ops: p.ops, idFrom: p.idFrom });
  }
  const undo = () => {
    settle();
    stopDrop();
    const s = past.current.pop();
    if (!s) return;
    // A pose comes back on the model at rest, not under a motion.
    if (s.pose && playingRef.current) playClip(null);
    if (sceneTl.current) sceneTl.current.atBase(() => s.undo());
    else s.undo();
    afterPose(s);
    // A shape edited by hand: picked again as it was before.
    if (s.editPick) view.current?.edit.setNextPick(s.editPick.before);
    if (s.file) undoneSaved.current.push(s);
    future.current.push(s);
    setSelected((x) => x.filter((id) => byId(rootRef.current, id)));
    view.current?.forgetFaces();
    view.current?.refit();
    bump();
  };
  const redo = () => {
    stopDrop();
    const s = future.current.pop();
    if (!s) return;
    if (s.pose && playingRef.current) playClip(null);
    if (sceneTl.current) sceneTl.current.atBase(() => s.redo());
    else s.redo();
    afterPose(s);
    if (s.editPick) view.current?.edit.setNextPick(s.editPick.after);
    undoneSaved.current = undoneSaved.current.filter((x) => x !== s);
    past.current.push(s);
    view.current?.forgetFaces();
    view.current?.refit();
    bump();
  };

  /* Saving, as Design's tab does (autosave.jsx): on its own a moment after
     changes settle, at once when the editor is put away, and now with ⌘S.
     Never mid-drag, while a version is looked at, in Play, or while the
     agent's changes are on their way. Resolves to whether it saved, or
     null when it couldn't yet. */
  async function save({ auto = false, note = null } = {}) {
    toBase({ saving: true });
    if (!rootRef.current || savingRef.current) return null;
    settle();
    stopDrop();
    savingRef.current = true;
    setSaving(true);
    try {
      await bringing.current;
      // On top of the newest version, with this person's edits on it: the
      // server says when one was saved that this copy hasn't heard of, or a
      // moment before this one from the same version. If that version can't
      // come in, it saves as it is, so the work is still kept.
      let guard = true;
      let out, at, bytes, glb, madeIn;
      for (let tries = 0; ; tries++) {
        if (tries >= 5) guard = false;
        const known = newestNow();
        if (known) {
          try {
            await bringIn(known.file, { side: known.side, force: true });
          } catch (e) {
            console.warn(
              'Fil: a newer version couldn’t come in before saving.',
              e,
            );
            guard = false;
          }
        }
        // The changes up to here: any made while it saves are saved next.
        at = past.current.at(-1)?.id || 0;
        if (at === savedAtRef.current) return true;
        const r = rootRef.current;
        let thumb;
        [bytes, thumb] = await view.current.atRest(async () => [
          await exportGlb(r, [...anims.current, ...motionsToSave(r)]),
          await view.current
            .shot({ width: 512, height: 512, type: 'image/png', whole: true })
            .catch(() => null),
        ]);
        glb = new Blob([bytes], { type: 'model/gltf-binary' });
        const parts = layerRows(r).length;
        // The agent's replies now in it, kept with it on the node (agentRuns.js).
        madeIn = live.current.agentMade?.() || [];
        out = await setupRef.current.save({
          asset: currentRef.current,
          nodeId: nodeId.current,
          glb,
          thumb,
          note: note || `Edited in 3D · ${parts} part${parts === 1 ? '' : 's'}`,
          ...(guard ? { guard } : {}),
          ...(madeIn.length ? { made: madeIn } : {}),
        });
        if (!out?.asset && !out?.moved)
          throw new Error('The model couldn’t be saved. Try again.');
        const newer = guard && (out.moved || out.behind);
        if (!newer) break;
        // Not on this node: a copy of this file elsewhere, going its own way.
        if (!(await reachesNode(newer))) {
          guard = false;
          continue;
        }
        // (Saved a moment after theirs too: it's saved again, on top of theirs.)
        try {
          await bringIn(newer, { force: true });
        } catch (e) {
          console.warn(
            'Fil: a newer version couldn’t come in before saving.',
            e,
          );
          guard = false;
        }
      }
      live.current.agentSaved?.(madeIn);
      // What this version has in it (bringIn).
      for (const s of past.current) {
        s.file ||= out.asset.id;
        if (s.id === at) break;
      }
      undoneSaved.current = [];
      savedAtRef.current = at;
      setSavedAt(at);
      currentRef.current = out.asset;
      setCurrent(out.asset);
      setHistRev((n) => n + 1);
      onSaved?.(out.asset, glb);
      if (!auto)
        toast(
          `Saved a new version of ${asset.name?.replace(/\.glb$/i, '') || 'the model'}`,
          { quiet: true },
        );
      return true;
    } catch (e) {
      if (!auto)
        toast(e?.message || 'The model couldn’t be saved. Try again.', {
          bad: true,
        });
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  /* A newer version, saved elsewhere, comes in with this person's edits that
     aren't saved yet made again on it, and the same camera and selection:
     nothing here has to reload. An edit that can't be made there (its part
     was deleted) is named. Undo goes back through what came along. One at a
     time. True when it came in; false when it's not a good moment. */
  const bringing = useRef(Promise.resolve());
  const saidIn = useRef(false);
  const fetched = useRef(null);
  const newestNow = () => {
    const a = currentRef.current;
    const h = setupRef.current.history;
    if (!a) return null;
    const later = h?.newest?.(a, nodeId.current);
    if (later?.id && later.id !== a.id) return { file: later, side: false };
    const off = nodeId.current ? h?.offNode?.(a, nodeId.current) : null;
    return off ? { file: off, side: true } : null;
  };
  /** Whether a version the server knows of is on this model's node. Someone
      here who's just saved says so a moment later, so it waits that moment. */
  async function reachesNode(file) {
    for (let waited = 0; waited < NODE_CATCHES_UP; waited += 200) {
      if (setupRef.current.history?.isOnNode?.(file, nodeId.current))
        return true;
      await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  }
  function bringIn(newer, { side = false, force = false } = {}) {
    const go = async () => {
      if (!newer?.id || newer.id === currentRef.current?.id || !alive.current)
        return false;
      let got = fetched.current?.id === newer.id ? fetched.current.got : null;
      if (!got) {
        const a =
          (await Promise.resolve(setupRef.current.assetOf?.(newer.id)).catch(
            () => null,
          )) || newer;
        if (!a.url) throw new Error('That version couldn’t be opened.');
        got = { ...(await loadInto(a, { quiet: true })), url: a.url };
      }
      if (!alive.current) return false;
      // (Started something meanwhile: when that's done, from what's fetched.)
      if (!force && busyNow()) {
        fetched.current = { id: newer.id, got };
        return false;
      }
      fetched.current = null;
      settle();
      stopDrop();
      setTitle(got.root, asset.name?.replace(/\.glb$/i, ''));
      const v = view.current;
      const camera = v.getView();
      const wasPlaying = playingRef.current;
      const isBefore = setupRef.current.history?.isBefore;
      // Beside it, this person's saved steps aren't in that file either.
      const mine = past.current.filter(
        (s) => !s.file || (side && !isBefore?.(s.file, newer.id)),
      );
      const lost = undoneSaved.current.map((s) => `your undo of ${s.label}`);
      const kept = [];
      anims.current = motionsFromFile(got.root, got.animations);
      const ctx = {
        root: got.root,
        models: models.current,
        anims,
        again: true,
      };
      const mark = idMark();
      for (const s of mine) {
        try {
          if (!s.ops?.length) throw new Error('It has no edits to make again.');
          setIdMark(s.idFrom);
          const step = applyOps(ctx, s.ops);
          if (step.count) kept.push({ ...s, ...step, file: null });
          if (step.skipped.length) lost.push(s.label);
        } catch {
          lost.push(s.label);
        }
      }
      setIdMark(mark);
      rootRef.current = got.root;
      v.setModel(got.root);
      v.setView(camera);
      past.current = kept;
      future.current = [];
      undoneSaved.current = [];
      savedAtRef.current = 0;
      setSavedAt(0);
      currentRef.current = newer;
      setCurrent(newer);
      setLean(got.lean);
      setSelected((x) => x.filter((id) => byId(got.root, id)));
      afterPose({});
      if (wasPlaying) playClip(wasPlaying);
      v.refit();
      setHistRev((n) => n + 1);
      onSaved?.(newer, got.url);
      bump();
      if (lost.length) {
        const what =
          lost.length === 1 ? lost[0] : `${lost.length} of your edits`;
        toast(
          `A newer version is in, but ${what} couldn’t go on top of them.`,
          { bad: true },
        );
      } else if (!saidIn.current) {
        saidIn.current = true;
        toast('Updated to the newest version, saved elsewhere.', {
          quiet: true,
        });
      }
      return true;
    };
    const p = bringing.current.then(go, go);
    bringing.current = p.catch(() => {});
    return p;
  }

  const live = useRef({});
  // A render under way: the model mustn't be posed at rest to save meanwhile.
  const renderBusy = useRef(false);
  live.current = {
    viewing,
    playMode,
    loading,
    agentBusy: false,
    posed: !!stateEdit || previewOn,
    // (A paid run lands on the parts it was started from; marks and names being
    // typed would go with the scene they're on.)
    held:
      runs.some((r) => r.status !== 'done' && r.status !== 'failed') ||
      paintedN > 0 ||
      !!renaming,
    onScene:
      runs.some(
        (r) =>
          r.status !== 'done' &&
          r.status !== 'failed' &&
          (RUNS[r.kind]?.style || RUNS[r.kind]?.brush),
      ) ||
      paintedN > 0 ||
      !!renaming,
  };
  const autosave = useAutosave({
    dirty,
    change: top,
    save,
    active,
    ready: () => {
      const l = live.current;
      // (An edit made in another tab doesn't wait for the agent here.) (Nor
      // while an extrude, inset, bevel or move of points is shown being
      // dragged.)
      return (
        !l.viewing &&
        !l.playMode &&
        !l.loading &&
        !l.agentBusy &&
        !l.posed &&
        !renderBusy.current &&
        !making.current &&
        !pending.current &&
        !view.current?.edit.busy
      );
    },
    // A version only for what can't travel; the rest is safe in the log.
    wait: SAVE_WAIT,
    gap: SAVE_GAP,
  });
  /** Whether a newer version should wait: not under a drag, while typing in
      a panel, or with anything played or made on this scene. */
  function busyNow() {
    const l = live.current;
    return (
      !!l.viewing ||
      l.playMode ||
      !!l.loading ||
      l.agentBusy ||
      l.posed ||
      l.held ||
      renderBusy.current ||
      !!making.current ||
      !!pending.current ||
      savingRef.current ||
      pressing() ||
      !!view.current?.edit.busy ||
      !!document.activeElement?.matches?.('.m3-side input, .m3-side select')
    );
  }
  // Saved elsewhere: it comes in as soon as it's a good moment, and not to a
  // tab nobody's looking at.
  const newerId = !loading ? newestNow()?.file.id : null;
  useEffect(() => {
    if (!newerId || newerId === current?.id || !active) return;
    let t;
    let gone = false;
    const go = async () => {
      if (gone) return;
      if (busyNow() || document.hidden) {
        t = setTimeout(go, 900);
        return;
      }
      const known = newestNow();
      if (!known) return;
      try {
        if (!(await bringIn(known.file, { side: known.side })) && !gone)
          t = setTimeout(go, 900);
      } catch (e) {
        console.warn('Fil: a newer version couldn’t come in.', e);
        if (!gone) t = setTimeout(go, 30000);
      }
    };
    go();
    return () => {
      gone = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newerId, current?.id, active]);
  const saveNow = () =>
    dirty
      ? autosave.flush({ force: true, manual: true })
      : toast('Saved: every change saves as you go.', { quiet: true });

  /* Leaving saves what's left first; asked only when that save fails
     (FullView's close asks here too). */
  const [leave, setLeave] = useState(false);
  const leaving = async () => {
    // The agent still at it: it goes on behind the canvas, and saves as it ends.
    if (live.current.agentWorking) return true;
    toBase();
    if (viewing) backToCurrent();
    if (!dirty || (await autosave.flush({ force: true }))) {
      // Saved: nothing more as it goes (it closes before it shows saved).
      autosave.drop();
      return true;
    }
    setLeave(true);
    return false;
  };
  const asked = useRef(ask);
  useEffect(() => {
    if (ask === asked.current) return;
    asked.current = ask;
    leaving().then((ok) => ok && onClose());
  }, [ask]);
  const close = async () => (await leaving()) && onClose();

  /* Views (the view bar's views menu, 1 3 7 and 5, the agent's view): `side`
     a side to look from (precise.js SIDES), `ortho` flat or in perspective
     (left out, a side turns orthographic until it's orbited off); `now`
     there at once (the agent's: its check's pictures are taken right after).
     Looking through a camera, or a camera's move playing, ends first. */
  function toView({ side, ortho, now = false } = {}) {
    const v = view.current;
    if (!v) return;
    if (throughRef.current || previewing) {
      if (previewing) previewMove(null);
      lookThrough(null);
      v.setFraming(null);
    }
    if (side)
      v.setSide(side, {
        ...(typeof ortho === 'boolean' ? { ortho } : {}),
        now,
      });
    else if (typeof ortho === 'boolean') v.setOrtho(ortho, { now });
  }

  /* Copy and paste parts (partClip.js): ⌘C keeps the picked parts where any
     of this browser's tabs can paste them, into this model or another; ⌘X
     cuts them (one step to undo); ⌘V puts them in where they were, picked,
     as one step. */
  const clipBusy = useRef(false);
  async function copyParts(cut = false) {
    const r = rootRef.current;
    const list = topParts(sel.filter((o) => !o.isBone));
    if (!r || !list.length || clipBusy.current) return;
    // (Keys copied on the Timeline before: ⌘V means these now.)
    forgetCopiedKeys();
    clipBusy.current = true;
    try {
      const n = await keepParts(r, list);
      if (cut)
        run(
          list.map((o) => ({ t: 'del', id: o.userData.fid })),
          n === 1 ? 'Cut' : `Cut ${n} parts`,
        );
      toast(
        `${cut ? 'Cut' : 'Copied'} ${n === 1 ? displayName(list[0]) : `${n} parts`}`,
        { quiet: true },
      );
    } catch (e) {
      toast(e?.message || 'Those parts couldn’t be copied.', { bad: true });
    } finally {
      clipBusy.current = false;
    }
  }
  async function pasteParts() {
    if (clipBusy.current || !rootRef.current) return;
    clipBusy.current = true;
    try {
      const clip = await partsKept();
      if (!clip)
        return void toast('Nothing copied yet: pick parts and press ⌘C.', {
          quiet: true,
        });
      const url = URL.createObjectURL(
        new Blob([clip.glb], { type: 'model/gltf-binary' }),
      );
      let got;
      try {
        got = await loadScene(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const key = 'paste:' + uid();
      models.current.set(key, { scene: got.root, meta: clip.meta });
      const n = clip.meta.parts.length;
      const step = run(
        [{ t: 'paste', key }],
        n === 1 ? 'Paste' : `Paste ${n} parts`,
      );
      if (!step?.count) return;
      setSelected(step.ids);
      setSide('part');
      // From another model, maybe out of view: all of it in view.
      const cam = view.current?.camera;
      const out = (b) =>
        b.isEmpty() ||
        [b.min, b.max].some((p) => {
          const s = p.clone().project(cam);
          return Math.abs(s.x) > 1 || Math.abs(s.y) > 1 || s.z > 1;
        });
      if (
        cam &&
        step.ids.some((id) =>
          out(worldBox(byId(rootRef.current, id) || new Group())),
        )
      )
        view.current.frame(null);
      if (step.facts[0])
        toast(
          step.facts[0].replace(/^./, (c) => c.toUpperCase()),
          { quiet: true },
        );
    } catch (e) {
      toast(e?.message || 'Those parts couldn’t be pasted.', { bad: true });
    } finally {
      clipBusy.current = false;
    }
  }

  /* Keys. */
  const keys = useRef();
  keys.current = (e) => {
    if (!active || leave || playMode) return;
    const typing = e.target.closest?.(
      'input,textarea,select,[contenteditable]',
    );
    const k = e.key.toLowerCase();
    const mod = e.metaKey || e.ctrlKey;
    // Preview: keys go to its interactions; Esc or ⇧P stops it.
    if (playerRef.current) {
      if (typing) return;
      if (e.key === 'Escape' || (k === 'p' && e.shiftKey && !mod))
        stopPreview();
      else if (mod) return;
      else {
        // The player's keys (WASD, the arrows, Space, Shift), and its interactions'.
        physicsRef.current?.key(e.code, true);
        if (!e.repeat) playerRef.current.key({ type: 'down', key: e.key });
      }
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // Extrude, inset or bevel being dragged: numbers typed, Enter, Esc.
    const ed = view.current?.edit;
    if (ed?.busy && !typing && ed.modalKey(e)) return;
    if (e.key === 'Escape') {
      if (typing) return;
      if (viewing) setViewing(null);
      else if (stateEdit) setStateEdit(null);
      else if (previewing) previewMove(null);
      else if (through) setThrough(null);
      else if (tool === 'pose' && boneSel) setBoneSel(null);
      else if (sceneTl.current?.unselect()) {
        // The Timeline's Scene: its keys picked let go first.
      } else if (tool === 'edit' && ed?.armed) ed.arm(false);
      else if (tool === 'edit' && ed?.clearPick()) {
        // Edit: what's picked of the part let go first, then the tool.
      } else if (tool === 'edit') setTool('select');
      else if (selected.length) setSelected([]);
      else close();
    } else if (mod && k === 's') saveNow();
    else if (typing) return;
    else if (
      e.key === 'Tab' &&
      !mod &&
      !e.altKey &&
      e.target === host.current &&
      (tool === 'edit' || one?.isMesh)
    )
      setTool(tool === 'edit' ? 'select' : 'edit');
    else if (tool === 'edit' && ed?.active && editKey(e, k, mod)) {
      // Edit's keys (E extrudes here; outside it, E rotates).
    } else if (mod && k === 'z') (e.shiftKey ? redo : undo)();
    else if (mod && k === 'y') redo();
    else if (mod && k === 'd' && one)
      run([{ t: 'dup', id: one.userData.fid }], 'Duplicate', { select: true });
    else if (
      mod &&
      k === 'g' &&
      e.shiftKey &&
      one &&
      !one.isMesh &&
      !one.userData.scatter
    )
      run([{ t: 'ungroup', id: one.userData.fid }], 'Ungroup');
    else if (mod && k === 'g' && !e.shiftKey && sel.length)
      run([{ t: 'group', ids: sel.map((o) => o.userData.fid) }], 'Group', {
        select: true,
      });
    else if (sceneTl.current?.onKey(e)) {
      // The Timeline's Scene: Space plays, Delete takes its keys off, K keys
      // the part, M adds a marker; ⌘C, ⌘X and ⌘V copy and paste its keys.
    } else if (
      mod &&
      !e.shiftKey &&
      !e.altKey &&
      (k === 'c' || k === 'x') &&
      sel.length &&
      !locked
    )
      copyParts(k === 'x');
    else if (mod && !e.shiftKey && !e.altKey && k === 'v' && !locked)
      pasteParts();
    else if (sideOfKey(e)) {
      // Views as Blender's: 1 front, 3 right, 7 top; with ⌥ (or ⌘, Ctrl
      // where the browser lets them through) the side opposite.
      toView({ side: sideOfKey(e) });
    } else if (orthoKey(e)) toView({ ortho: !viewSide.ortho });
    else if ((e.key === 'Delete' || e.key === 'Backspace') && keySel && keying)
      run(
        [
          {
            t: 'keyDel',
            clip: keying,
            kind: keySel.kind,
            target: keySel.target,
            time: keySel.t,
          },
        ],
        'Delete key',
      );
    else if (k === 'k' && keying && !mod)
      keyNow(
        tool === 'pose' && boneSel
          ? { kind: 'bone' }
          : one
            ? { kind: 'part' }
            : rigged
              ? { kind: 'pose' }
              : { kind: 'camera' },
      );
    else if (e.key === ' ' && timeline && playing) {
      view.current?.pauseClip(!clipPaused);
      setClipPaused(!clipPaused);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length)
      run(
        sel.map((o) => ({ t: 'del', id: o.userData.fid })),
        'Delete',
      );
    else if (mod || e.altKey) return;
    else if (k === 'f') view.current?.frame(one || null);
    else if (k === 'z')
      setViewMode(
        (m) =>
          VIEW_LIST[
            (VIEW_LIST.indexOf(m) + (e.shiftKey ? VIEW_LIST.length - 1 : 1)) %
              VIEW_LIST.length
          ],
      );
    else if (e.key === '/') setIsolate((on) => !on && !!sel.length);
    else if (k === 'p' && e.shiftKey && !mod) startPreview();
    else if (k === 'p') startPlay();
    else if (k === 'a' && e.shiftKey && !mod) openAdd();
    else if (k === 'c' && (through || cameras.length))
      lookThrough(through ? null : camPick || cameras[0].id);
    else if (
      TOOLS.some(
        (t) =>
          t[2].toLowerCase() === k &&
          t[0] !== 'edit' &&
          (t[0] !== 'pose' || rigged),
      )
    )
      setTool(TOOLS.find((t) => t[2].toLowerCase() === k)[0]);
    else if (k === 'h' && sel.length)
      run(
        sel.map((o) => ({ t: 'vis', id: o.userData.fid, v: !o.visible })),
        'Hide',
      );
    else if (tool === 'paint' && k === '[')
      setBrush((b) => Math.max(0.005, b / 1.25));
    else if (tool === 'paint' && k === ']')
      setBrush((b) => Math.min(0.3, b * 1.25));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** A key while editing a part's shape: true when it was Edit's. */
  function editKey(e, k, mod) {
    if (mod)
      return k === 'b' && !e.shiftKey && !e.altKey
        ? (editAct('bevel'), true)
        : false;
    if (e.altKey) return e.code === 'KeyZ' ? (editAct('xray'), true) : false;
    if (e.shiftKey) return k === 'n' ? (editAct('flip'), true) : false;
    if (k === 'f') {
      if (!view.current.edit.frame()) view.current.frame(one);
      return true;
    }
    // (H would hide the part being edited.)
    if (k === 'h') return true;
    const what = {
      1: 'mode:vert',
      2: 'mode:edge',
      3: 'mode:face',
      a: 'pick:all',
      l: 'pick:linked',
      b: 'pick:box',
      e: 'extrude',
      i: 'inset',
      x: 'delete',
      delete: 'delete',
      backspace: 'delete',
      m: 'merge',
      g: 'kind:translate',
      w: 'kind:translate',
      r: 'kind:rotate',
      s: 'kind:scale',
    }[k];
    if (!what) return false;
    editAct(what);
    return true;
  }
  useEffect(() => {
    const on = (e) => keys.current(e);
    // A key let go, for Preview's "only while held".
    const up = (e) => {
      if (
        !playerRef.current ||
        e.target.closest?.('input,textarea,select,[contenteditable]')
      )
        return;
      physicsRef.current?.key(e.code, false);
      playerRef.current.key({ type: 'up', key: e.key });
    };
    // (Keys held as the window lost them are let go.)
    const away = () => physicsRef.current?.letGo();
    document.addEventListener('keydown', on, true);
    document.addEventListener('keyup', up, true);
    window.addEventListener('blur', away);
    return () => {
      document.removeEventListener('keydown', on, true);
      document.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', away);
    };
  }, []);

  /* Paint a part. */
  function makePainted() {
    const v = view.current;
    const list = v.paintedFaces();
    if (!list.length) return;
    const ops = list.map(({ mesh, faces }, i) => ({
      t: 'split',
      id: mesh.userData.fid,
      faces,
      name: list.length > 1 ? `Painted part ${i + 1}` : 'Painted part',
    }));
    const step = run(ops, 'Paint a part', { select: true });
    if (step?.count) {
      v.clearPaint();
      setTool('select');
      setSide('part');
      setRenaming(step.ids[0] || null);
    }
  }

  /* Models put in: from the library, or made by a run. */
  async function modelFrom(
    a,
    op,
    more = [],
    tpl = null,
    { got = null, scale = 1, motions = [] } = {},
  ) {
    got ||= await loadScene(a.url);
    const g = new Group();
    for (const c of [...got.root.children]) g.add(c);
    g.traverse((o) => {
      if (o.userData) delete o.userData.fid;
      if (o.isSkinnedMesh) o.frustumCulled = false;
    });
    sizeLikeCharacter(tpl, g);
    if (scale !== 1) g.scale.multiplyScalar(scale);
    // A library person's motions, its own (partMotions.js), standing idle.
    if (motions.length) {
      setMotions(g, motions);
      const idle = motions.find((c) => /^idle$/i.test(c.name));
      if (idle) g.userData.motion = { clip: idle.name, speed: 1 };
    }
    const key = uid();
    models.current.set(key, g);
    const step = run(
      [{ ...op, t: 'model', key, asset: a.id }, ...more],
      op.label || 'Add model',
      { select: true },
    );
    // Something new beside the scene: all of it in view.
    if (step?.count && !op.into && !op.whole) view.current?.frame(null);
    return step;
  }
  /** A character template `tpl` (group `g`, in metres) beside a character
      already in the scene, sized as if that one were a person 1.7 m tall:
      models come in their own units (a character a unit tall), so a
      knight 1.6 m tall would tower over it and a fox wouldn't be knee
      high. Without one it keeps its real size. */
  function sizeLikeCharacter(tpl, g) {
    const r = view.current?.root;
    if (!tpl || !r || !hasSkeleton(r)) return;
    const box = new Box3();
    r.traverseVisible(
      (o) => o.isSkinnedMesh && !inPartWithMotions(o) && box.union(worldBox(o)),
    );
    const tall = box.isEmpty() ? 0 : box.max.y - box.min.y;
    if (tall > 0) g.scale.multiplyScalar(tall / 1.7);
  }
  /** A template (templates3d.js), a character, put in the scene beside
      what's there. */
  async function addTemplate(tpl, at = null) {
    try {
      await modelFrom(
        { id: 'template:' + tpl.id, url: tpl.file },
        { name: tpl.name, label: `Add ${tpl.name}`, ...(at ? { p: at } : {}) },
        [],
        tpl,
      );
    } catch (e) {
      toast(e?.message || 'That template couldn’t be added.', { bad: true });
    }
  }
  async function addFromLibrary(a, at = null) {
    try {
      const url = a.url || (await setup.assetOf?.(a.id))?.url;
      if (!url) throw new Error('That model couldn’t be opened.');
      await modelFrom(
        { ...a, url },
        {
          name: a.name?.replace(/\.glb$/i, '') || 'Model',
          label: 'Add model',
          match: true,
          ...(at ? { p: at } : {}),
        },
      );
    } catch (e) {
      toast(e?.message || 'That model couldn’t be added.', { bad: true });
    }
  }

  /* Add (AddPanel.jsx): shapes, the library's models, your own, templates,
     beside what's there, or where they're dropped in the view (`at`, a
     point in the scene); the Part tab shows what was added. */
  /** How many of the scene's units make a metre: a character in it is
      taken to be 1.7 m tall; without one, the scene is in metres. */
  function unitsPerMetre() {
    const r = rootRef.current;
    if (!r || !hasSkeleton(r)) return 1;
    const box = new Box3();
    // (The model's character, not people added to a scene from the library.)
    r.traverseVisible(
      (o) => o.isSkinnedMesh && !inPartWithMotions(o) && box.union(worldBox(o)),
    );
    const tall = box.isEmpty() ? 0 : box.max.y - box.min.y;
    return tall > 0 ? tall / 1.7 : 1;
  }
  /** A new shape's size: half a metre beside a character, a unit in an
      empty scene, else a round third of what's there. */
  function shapeUnit() {
    const r = rootRef.current;
    if (!r || hasSkeleton(r)) return unitsPerMetre() * 0.5;
    const box = worldBox(r);
    if (box.isEmpty()) return 1;
    const s = box.getSize(new Vector3());
    const m = Math.max(s.x, s.y, s.z) * 0.35;
    const p = Math.pow(10, Math.floor(Math.log10(m)));
    return Math.round(m / p) * p;
  }
  // What's added is picked, its settings in Part; put beside the scene,
  // all of it in view.
  const added = (step, at = null) => {
    if (step?.count) {
      setSide('part');
      if (!at) view.current?.frame(null);
    }
    return step;
  };
  async function addShape(kind, at = null) {
    const params = shapeDefaults(kind, shapeUnit());
    if (kind === 'text') {
      try {
        params.weight = await loadFont(params.font, params.weight);
      } catch (e) {
        toast(e?.message || 'The font couldn’t be loaded.', { bad: true });
        return null;
      }
    }
    return added(
      run(
        [
          {
            t: 'add',
            shape: kind,
            params,
            ...(at ? { p: at, base: true } : {}),
          },
        ],
        `Add ${SHAPE_KINDS[kind].label.toLowerCase()}`,
        { select: true },
      ),
      at,
    );
  }
  /** Video `url`'s size and length, read from it (it plays here, or it can't be shown). */
  function videoMeta(url) {
    return new Promise((ok, no) => {
      const el = document.createElement('video');
      el.preload = 'metadata';
      el.muted = true;
      el.crossOrigin = 'anonymous';
      const end = () => {
        clearTimeout(timer);
        el.removeAttribute('src');
        el.load();
      };
      const timer = setTimeout(
        () => (end(), no(new Error('That video took too long to open.'))),
        20000,
      );
      el.onloadedmetadata = () => {
        const out = {
          w: el.videoWidth || 1920,
          h: el.videoHeight || 1080,
          duration: Number.isFinite(el.duration)
            ? Math.round(el.duration * 1000) / 1000
            : 0,
        };
        end();
        ok(out);
      };
      el.onerror = () => (
        end(),
        no(
          new Error(
            'That video can’t be played in a browser. Try it as an MP4 (H.264) or WebM.',
          ),
        )
      );
      el.src = url;
    });
  }
  /** The library's videos, one of each name, newest first. */
  const libraryVideos = () =>
    onceEach(
      (setup.library || []).filter((a) => a.kind === 'video' && !a.archived),
    );
  /** Library video `a` as a part shows it (videoKinds.js). */
  async function videoOfAsset(a) {
    if (Number(a.size_bytes) > VIDEO_BYTES_MOST)
      throw new Error(
        `That video is ${mbOf(Number(a.size_bytes))}: a part shows videos up to ${mbOf(VIDEO_BYTES_MOST)}. Trim it in a video edit first.`,
      );
    const url = (await setup.assetOf?.(a.id))?.url || a.url;
    if (!url) throw new Error('That video couldn’t be opened.');
    return {
      src: videoRef(a.id),
      name: a.name || 'Video',
      ...(await videoMeta(url)),
    };
  }
  /** The library video named `name` (the agent's), as a part shows it. */
  async function videoNamed(name) {
    const want = String(name || '')
      .trim()
      .toLowerCase();
    const list = libraryVideos();
    const bare = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/\.\w+$/, '');
    const a =
      list.find((x) => String(x.name || '').toLowerCase() === want) ||
      list.find((x) => bare(x.name) === bare(want)) ||
      list.find((x) => bare(x.name).includes(bare(want)));
    if (!a)
      throw new Error(
        want
          ? `The library has no video named “${name}”.`
          : 'Say which library video it shows.',
      );
    return videoOfAsset(a);
  }
  /** A video picked for a part (Part › Video, Add › Video): from the
      library, or from this computer (kept in the library first), then
      given to `then` as a part shows it. */
  function chooseVideo(anchor, then) {
    const list = libraryVideos().slice(0, 30);
    const fail = (e) =>
      toast(e?.message || 'That video couldn’t be added.', { bad: true });
    openMenu(
      anchor,
      [
        { v: 'file', label: 'From this computer…', icon: 'upload' },
        ...(list.length
          ? [
              { sep: true },
              { h: 'From your library' },
              ...list.map((a) => ({
                v: 'lib:' + a.id,
                label: a.name,
                icon: 'video',
              })),
            ]
          : []),
      ],
      (v) => {
        if (v.startsWith('lib:')) {
          const a = list.find((x) => x.id === v.slice(4));
          if (a) videoOfAsset(a).then(then, fail);
          return;
        }
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'video/mp4,video/webm,video/quicktime';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          try {
            if (file.size > VIDEO_BYTES_MOST)
              throw new Error(
                `That video is ${mbOf(file.size)}: a part shows videos up to ${mbOf(VIDEO_BYTES_MOST)}.`,
              );
            const local = URL.createObjectURL(file);
            const meta = await videoMeta(local).finally(() =>
              URL.revokeObjectURL(local),
            );
            const kept = await setup.keepFile?.(file);
            if (!kept?.id)
              throw new Error(
                'That video couldn’t be kept in your library. Try again.',
              );
            then({ src: videoRef(kept.id), name: file.name, ...meta });
          } catch (e) {
            fail(e);
          }
        };
        input.click();
      },
    );
  }
  /* Sounds for Play a sound (logic.js): those on this canvas (Fil's sound
     effects and music, an audio node's), then the library's, or one from
     this computer, kept in the library first. */
  const librarySounds = () =>
    onceEach(
      (setup.library || []).filter((a) => a.kind === 'audio' && !a.archived),
    );
  const canvasSounds = () => {
    const on = new Set(
      (setup.canvas || [])
        .filter((a) => a.kind === 'audio' && !a.archived)
        .map((a) => a.id),
    );
    return librarySounds().filter((a) => on.has(a.id));
  };
  /** How long sound file `url` plays: seconds (0 when it can't tell). */
  function soundLength(url) {
    return new Promise((ok) => {
      const el = new Audio();
      el.preload = 'metadata';
      const end = (n) => {
        clearTimeout(timer);
        el.removeAttribute('src');
        el.load();
        ok(n);
      };
      const timer = setTimeout(() => end(0), 10000);
      el.onloadedmetadata = () =>
        end(
          Number.isFinite(el.duration)
            ? Math.round(el.duration * 1000) / 1000
            : 0,
        );
      el.onerror = () => end(0);
      el.src = url;
    });
  }
  /** Library sound `a` as a Play a sound action plays it. */
  async function soundOfAsset(a) {
    if (Number(a.size_bytes) > SOUND_BYTES_MOST)
      throw new Error(
        `That sound is ${mbOf(Number(a.size_bytes))}: a scene plays sounds up to ${mbOf(SOUND_BYTES_MOST)}. Trim it in a video edit first.`,
      );
    const url = (await setup.assetOf?.(a.id))?.url || a.url;
    return {
      src: videoRef(a.id),
      name: String(a.name || 'Sound').replace(/\.\w+$/, ''),
      duration: url ? await soundLength(url) : 0,
    };
  }
  /** The library sound named `name` (the agent's), as an action plays it. */
  async function soundNamed(name) {
    const want = String(name || '')
      .trim()
      .toLowerCase();
    const list = librarySounds();
    const bare = (x) =>
      String(x || '')
        .toLowerCase()
        .replace(/\.\w+$/, '');
    const a =
      list.find((x) => String(x.name || '').toLowerCase() === want) ||
      list.find((x) => bare(x.name) === bare(want)) ||
      list.find((x) => bare(x.name).includes(bare(want)));
    if (!a)
      throw new Error(
        want
          ? `The library has no sound named “${name}”.`
          : 'Say which sound it plays.',
      );
    return soundOfAsset(a);
  }
  /** A sound picked for Play a sound: from this canvas, the library or
      this computer (kept in the library first), then given to `then`. */
  function chooseSound(anchor, then) {
    const here = canvasSounds().slice(0, 20);
    const rest = librarySounds()
      .filter((a) => !here.includes(a))
      .slice(0, 30);
    const fail = (e) =>
      toast(e?.message || 'That sound couldn’t be added.', { bad: true });
    const row = (a) => ({ v: 'lib:' + a.id, label: a.name, icon: 'music' });
    openMenu(
      anchor,
      [
        { v: 'file', label: 'From this computer…', icon: 'upload' },
        ...(here.length
          ? [{ sep: true }, { h: 'On this canvas' }, ...here.map(row)]
          : []),
        ...(rest.length
          ? [{ sep: true }, { h: 'From your library' }, ...rest.map(row)]
          : []),
      ],
      (v) => {
        if (v.startsWith('lib:')) {
          const a = librarySounds().find((x) => x.id === v.slice(4));
          if (a) soundOfAsset(a).then(then, fail);
          return;
        }
        const input = document.createElement('input');
        input.type = 'file';
        input.accept =
          'audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/aac,audio/webm';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          try {
            if (file.size > SOUND_BYTES_MOST)
              throw new Error(
                `That sound is ${mbOf(file.size)}: a scene plays sounds up to ${mbOf(SOUND_BYTES_MOST)}.`,
              );
            const local = URL.createObjectURL(file);
            const duration = await soundLength(local).finally(() =>
              URL.revokeObjectURL(local),
            );
            const kept = await setup.keepFile?.(file);
            if (!kept?.id)
              throw new Error(
                'That sound couldn’t be kept in your library. Try again.',
              );
            then({
              src: videoRef(kept.id),
              name: file.name.replace(/\.\w+$/, ''),
              duration,
            });
          } catch (e) {
            fail(e);
          }
        };
        input.click();
      },
    );
  }
  // A sound heard from its action's row (Hear it), once, from the start.
  const hearing = useRef(null);
  const hearSound = (a) => {
    hearing.current ||= createSounds({ resolve: fileSource, unlocked: true });
    hearing.current.stop();
    hearing.current.play({ ...a, loop: false, from: undefined });
  };
  useEffect(() => () => hearing.current?.dispose(), []);
  /* Pictures from the library, for material layers. */
  const libraryImages = () =>
    onceEach(
      (setup.library || []).filter((a) => a.kind === 'image' && !a.archived),
    );
  /** The library picture named `name` (the agent's), as a layer shows it. */
  function imageNamed(name) {
    const want = String(name || '')
      .trim()
      .toLowerCase();
    const list = libraryImages();
    const bare = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/\.\w+$/, '');
    const a =
      list.find((x) => String(x.name || '').toLowerCase() === want) ||
      list.find((x) => bare(x.name) === bare(want)) ||
      list.find((x) => bare(x.name).includes(bare(want)));
    if (!a)
      throw new Error(
        want
          ? `The library has no picture named “${name}”.`
          : 'Say which library picture it shows.',
      );
    return { src: videoRef(a.id), name: a.name || 'Picture' };
  }
  /** A picture picked for a layer (Part › Material layers): from the library,
      or from this computer (kept in the library first), then given to `then`
      as a layer shows it. */
  function chooseImage(anchor, then) {
    const list = libraryImages().slice(0, 30);
    const fail = (e) =>
      toast(e?.message || 'That picture couldn’t be added.', { bad: true });
    openMenu(
      anchor,
      [
        { v: 'file', label: 'From this computer…', icon: 'upload' },
        ...(list.length
          ? [
              { sep: true },
              { h: 'From your library' },
              ...list.map((a) => ({
                v: 'lib:' + a.id,
                label: a.name,
                icon: 'image',
              })),
            ]
          : []),
      ],
      (v) => {
        if (v.startsWith('lib:')) {
          const a = list.find((x) => x.id === v.slice(4));
          if (a) then({ src: videoRef(a.id), name: a.name || 'Picture' });
          return;
        }
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/webp';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          try {
            const kept = await setup.keepFile?.(file);
            if (!kept?.id)
              throw new Error(
                'That picture couldn’t be kept in your library. Try again.',
              );
            then({ src: videoRef(kept.id), name: file.name });
          } catch (e) {
            fail(e);
          }
        };
        input.click();
      },
    );
  }
  /** A picture for particles (Part › Particles › A picture): picked as a
      layer's is, its pixels read, given to `then` as particles keep it. */
  function choosePicture(anchor, then) {
    chooseImage(anchor, async ({ src, name }) => {
      try {
        then(await particlePicture(await fileSource(src), { name, src }));
      } catch (e) {
        toast(e?.message || 'That picture couldn’t be read.', { bad: true });
      }
    });
  }
  /** The library picture named `name` (the agent's), as particles keep it. */
  async function particlePictureNamed(name) {
    const { src, name: named } = imageNamed(name);
    return particlePicture(await fileSource(src), { name: named, src });
  }
  /** Add › Video's op: a thin screen sized to video `spec` (as tall as a
      new shape, or `o.height`), dark around it, showing it. */
  function screenOp(spec, o = {}) {
    const h = Number(o.height) > 0 ? Number(o.height) : shapeUnit();
    const w =
      Math.round(
        h * Math.min(4, Math.max(0.25, spec.w / Math.max(1, spec.h))) * 1000,
      ) / 1000;
    return {
      t: 'add',
      shape: 'box',
      name:
        o.name ||
        String(spec.name || 'Video')
          .replace(/\.\w+$/, '')
          .slice(0, 60) ||
        'Video',
      params: {
        width: w,
        height: h,
        depth: Math.round(h * 0.03 * 1000) / 1000,
        round: 0.03,
      },
      color: '#0b0b0d',
      video: spec,
      ...(o.p ? { p: o.p, base: true } : {}),
    };
  }
  /** Part `id`'s face (null: a new screen's, 16:10), as it shows. */
  function faceSize(id) {
    const o = id && byId(rootRef.current, id);
    if (!o) return { W: 16, H: 10 };
    o.updateWorldMatrix(true, true);
    const meshes = [];
    o.traverse(
      (x) => x.isMesh && x.geometry?.attributes?.position && meshes.push(x),
    );
    return (meshes.length && faceOf(o, meshes)) || { W: 16, H: 10 };
  }
  /** Web page `url` for part `id` (null: a new screen, 16:10), `w` wide
      and `scroll` down: read as a pasted link is (setup.webPage), drawn as
      it shows there (pageThumbs.js drawPage) and kept in the library, its
      picture. A page's settings (webKinds.js). */
  async function capturePage(
    id,
    url,
    { w = WEB_WIDTH, scroll = 0, onStep } = {},
  ) {
    const href = webUrl(url);
    if (!href) throw new Error('That isn’t a web address. Try https://….');
    if (!setup.webPage || !setup.keepFile)
      throw new Error('Web pages can’t be read here.');
    const face = faceSize(id);
    const h = webHeight(w, face.W, face.H);
    const web = await setup.webPage(href);
    onStep?.('Drawing the page…');
    // (A picture at most 1600 wide.)
    const k = Math.min(1, 1600 / w);
    let blob = await drawPage(web.html, {
      width: w,
      height: h,
      scale: k,
      ...(scroll ? { whole: true, most: scroll + h } : {}),
    });
    if (scroll) {
      const img = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = Math.round(h * k);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, -Math.round(scroll * k));
      img.close?.();
      blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
    }
    const name =
      String(web.title || new URL(web.url).hostname)
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .trim()
        .slice(0, 80) || 'Web page';
    const kept = await setup.keepFile(
      new File([blob], `${name}.jpg`, { type: 'image/jpeg' }),
    );
    if (!kept?.id)
      throw new Error(
        'Its picture couldn’t be kept in your library. Try again.',
      );
    return {
      url: web.url,
      title: web.title,
      w,
      h,
      scroll,
      frames: web.framed ?? null,
      picture: `facet:asset/${kept.id}`,
      at: new Date().toISOString(),
    };
  }
  /** What the agent hears of a page it showed. */
  const pageFact = (p) =>
    `A new screen shows ${p.title || p.url}: ${p.frames !== false ? 'live and clickable in its code' : `${new URL(p.url).hostname} doesn't let other sites show it, so its code shows its picture`}`;
  /** Add › Web page's op: a thin screen 16:10 (as tall as a new shape, or
      `o.height`), dark around it, showing page `p`. */
  function webScreenOp(p, o = {}) {
    const h = Number(o.height) > 0 ? Number(o.height) : shapeUnit();
    const w = Math.round(h * (p.w / Math.max(1, p.h)) * 1000) / 1000;
    return {
      t: 'add',
      shape: 'box',
      name: o.name || String(p.title || 'Web page').slice(0, 60) || 'Web page',
      params: {
        width: w,
        height: h,
        depth: Math.round(h * 0.03 * 1000) / 1000,
        round: 0.03,
      },
      color: '#0b0b0d',
      web: p,
      ...(o.p ? { p: o.p, base: true } : {}),
    };
  }
  async function addWebPage(url, at = null) {
    try {
      const p = await capturePage(null, url);
      return added(
        run([webScreenOp(p, at ? { p: at } : {})], 'Add web page', {
          select: true,
        }),
        at,
      );
    } catch (e) {
      toast(e?.message || 'That page couldn’t be read.', { bad: true });
      return null;
    }
  }
  /** Add › Shaders: a shape wearing a shader, at a new shape's size (a
      floor, fog or a beam sized to the scene). */
  function addShaderObject(kind, at = null) {
    return added(
      run(
        [
          {
            t: 'shaderObject',
            object: kind,
            unit: shapeUnit(),
            ...(at ? { p: at } : {}),
          },
        ],
        `Add ${SHADER_OBJECTS[kind].label.toLowerCase()}`,
        { select: true },
      ),
      at,
    );
  }
  /** Add › Particles: an emitter giving off preset `kind`, where it goes in
      this scene (dropped: there, unless it fills the scene). */
  function addParticles(kind, at = null) {
    return added(
      run(
        [
          {
            t: 'addParticles',
            preset: kind,
            unit: shapeUnit(),
            ...(at ? { p: at, dropped: true } : {}),
          },
        ],
        `Add ${PARTICLE_PRESETS[kind].label.toLowerCase()}`,
        { select: true },
      ),
      at,
    );
  }
  function addVideo(spec, at = null) {
    return added(
      run([screenOp(spec, at ? { p: at } : {})], 'Add video', { select: true }),
      at,
    );
  }
  function addSvg(svg, name, at = null) {
    const u = shapeUnit();
    return added(
      run(
        [
          {
            t: 'add',
            shape: 'svg',
            name: name || 'Drawing',
            params: { svg, width: u, depth: u * 0.08 },
            ...(at ? { p: at, base: true } : {}),
          },
        ],
        'Add drawing',
        { select: true },
      ),
      at,
    );
  }
  /** A library model (library3d.js, or Poly Haven's) at its real size. */
  async function addAsset(item, at = null) {
    try {
      const gltf = item.ph ? await loadPolyHaven(item.ph) : null;
      const got = gltf
        ? { root: gltf.scene, animations: gltf.animations || [] }
        : await loadScene(`/library/3d/${item.id}.glb`);
      const own = bindMotions(got.root, got.animations || []);
      if (!gltf) tidyLibrary(got.root);
      added(
        await modelFrom(
          {
            id: item.ph ? 'polyhaven:' + item.ph : 'library:' + item.id,
            url: item.ph ? null : `/library/3d/${item.id}.glb`,
          },
          {
            name: item.name,
            label: `Add ${item.name}`,
            ...(at ? { p: at } : {}),
          },
          [],
          null,
          { got, scale: unitsPerMetre(), motions: own },
        ),
        at,
      );
    } catch (e) {
      toast(e?.message || 'That model couldn’t be added.', { bad: true });
    }
  }
  /** The Add panel's tile dropped in the view: put where it lands. */
  async function dropAdd(drag, x, y) {
    const r = rootRef.current;
    const hit = view.current?.pointAt(x, y, r ? floorOf(r) : 0);
    const at = hit ? hit.toArray() : null;
    if (drag.type === 'shape' && SHAPE_KINDS[drag.id])
      return addShape(drag.id, at);
    if (drag.type === 'shaderObject' && Object.hasOwn(SHADER_OBJECTS, drag.id))
      return addShaderObject(drag.id, at);
    if (drag.type === 'particles' && Object.hasOwn(PARTICLE_PRESETS, drag.id))
      return addParticles(drag.id, at);
    if (drag.type === 'template')
      return addTemplate(
        TEMPLATES_3D.find((t) => t.id === drag.id),
        at,
      );
    if (drag.type === 'yours')
      return addFromLibrary(
        library.find((a) => a.id === drag.id),
        at,
      );
    if (drag.type === 'asset') {
      const item = String(drag.id).startsWith('ph:')
        ? (await polyHavenModels().catch(() => [])).find(
            (m) => m.id === drag.id,
          )
        : LIBRARY_3D.find((m) => m.id === drag.id);
      if (item) return addAsset(item, at);
    }
    return null;
  }
  const openAdd = () => {
    setLeft('add');
    setTimeout(() => addSearch.current?.focus(), 0);
  };
  /** A picture to make a model from, as a PNG Tripo takes: a file from
      this computer or one in the library, no larger than 2048 px. */
  async function pictureBlob(pic) {
    let blob = pic.file;
    if (!blob) {
      const url = (await setup.assetOf?.(pic.asset.id))?.url || pic.asset.url;
      if (!url) throw new Error('That picture couldn’t be opened.');
      blob = await (await fetch(url)).blob();
    }
    const img = await createImageBitmap(blob);
    for (const most of [2048, 1536, 1024]) {
      const k = Math.min(1, most / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const png = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      if (png && png.size <= RUN_PNG_MAX) return png;
    }
    throw new Error('That picture is too large to send.');
  }

  /* Runs on Tripo. */
  const runsRef = useRef(runs);
  runsRef.current = runs;
  const patchRun = (key, fields) =>
    setRuns((list) =>
      list.map((r) => (r.key === key ? { ...r, ...fields } : r)),
    );
  /** Starts run `spec` ({ kind, part, prompt, name, position, height,
      key }); `key` names it here (one is made when it isn't given). */
  async function startRun({ key = uid(), ...spec }) {
    toBase();
    const r = rootRef.current;
    // A remake rigs the new model; Tripo's motions too when asked, or when
    // there are none of its own to bring over.
    if (spec.kind === 'remake')
      spec = {
        ...spec,
        rigging:
          spec.rigging ||
          (spec.motions || !anims.current.length ? 'animate' : 'rig'),
      };
    const target = spec.part ? byId(r, spec.part) : r;
    const name =
      spec.name ||
      (spec.part && target
        ? displayName(target)
        : asset.name?.replace(/\.glb$/i, '') || 'Model');
    setRuns((list) => [...list, { ...spec, key, name, status: 'starting' }]);
    try {
      if (spec.part && !target)
        throw new Error('That part isn’t in the scene any more.');
      const id = crypto.randomUUID();
      // A remake starts with its turnaround; its Tripo run follows when
      // that's drawn (remakeOn).
      const kind = RUNS[spec.kind === 'remake' ? 'turnaround' : spec.kind];
      let input = null;
      let maskPath = null;
      let viewPaths = null;
      let close = false;
      // A motion run uses the rig Meshy has of this character, when it has
      // one; otherwise Meshy rigs the character's parts (not the props).
      const rig =
        kind.meshy && rigLiveOf(r.userData.fil)
          ? r.userData.fil.meshyRig
          : null;
      if (kind.meshy && !rig) {
        const glb = await exportGlb(characterCopy(r));
        input = await setup.send(
          new Blob([glb], { type: 'model/gltf-binary' }),
          'part.glb',
          id,
        );
      } else if (kind.meshy) {
        // (No file: Meshy has the rig.)
      } else if (kind.style) {
        // Drawn at rest from four sides, a repaint's head close up too;
        // kept to paint the result back on.
        const made = await view.current.atRest(async () => {
          const can = paintableOf(r);
          if (can.why && spec.kind === 'repaint') throw new Error(can.why);
          const baked = bakeModel(r);
          const views = layoutViews(
            baked,
            forwardOf(r),
            spec.kind === 'repaint' ? bodyPartsOf(r).head : null,
          );
          return {
            baked,
            views,
            maps: can.maps,
            ...(await sheetOf(baked, views)),
          };
        });
        sheets.current.set(key, made);
        close = made.views.some((v) => v.close);
        input = await setup.send(made.blob, 'part.png', id);
      } else if (kind.brush) {
        // The magic brush: the sheet as a repaint's, its area (what's
        // painted, or a part the agent named) marked on a second one, and
        // kept to paint the result back on that area alone.
        const painted = spec.part
          ? facesOf(target)
          : view.current.paintedFaces();
        if (!painted.length)
          throw new Error('Paint over the area to change first.');
        const made = await view.current.atRest(async () => {
          const can = paintableOf(r);
          const baked = bakeModel(r);
          if (!maskModel(baked, painted))
            throw new Error('Paint over the area to change first.');
          const textured = new Set(can.maps.flatMap((e) => [...e.meshes]));
          if (!painted.some((p) => textured.has(p.mesh)))
            throw new Error(
              can.why && !can.maps.length
                ? can.why.replace(
                    'its Style shows it in the style, or Remake makes it again in it',
                    'make the area a part and recolour it',
                  )
                : 'The area you painted is plain colour, with no texture to paint: make it a part and recolour it.',
            );
          const views = layoutViews(baked, forwardOf(r));
          const mask = await maskSheetOf(baked, views);
          return {
            baked,
            views,
            maps: can.maps,
            mask,
            ...(await sheetOf(baked, views)),
          };
        });
        sheets.current.set(key, made);
        input = await setup.send(made.blob, 'part.png', id);
        maskPath = await setup.send(made.mask, 'mask.png', id);
      } else if (spec.kind === 'picture') {
        input = await setup.send(
          await pictureBlob(spec.picture),
          'part.png',
          id,
        );
      } else if (kind.input === 'glb') {
        // An FBX takes the scene whole with its skeleton (Tripo's convert
        // leaves a sent file's motions out); an animal is rigged from its shape
        // alone; the rest, the part as it is.
        const glb =
          spec.kind === 'fbx'
            ? await view.current.atRest(() => exportGlb(r, anims.current))
            : await exportGlb(staticCopy(target));
        input = await setup.send(
          new Blob([glb], { type: 'model/gltf-binary' }),
          'part.glb',
          id,
        );
        // An upscale's look, from four sides: the views Tripo matches.
        if (kind.views) viewPaths = await sendViews(target, id);
      } else if (kind.input === 'png') {
        const png = await view.current.shot({
          width: 1024,
          height: 1024,
          type: 'image/png',
          only: target,
          background: '#ffffff',
        });
        input = await setup.send(png, 'part.png', id);
      }
      const payload = {
        kind: spec.kind === 'remake' ? 'turnaround' : spec.kind,
        id,
        assetId: current.id,
        name,
        ...(kind.prompt || (kind.words && spec.prompt?.trim())
          ? { prompt: spec.prompt.trim() }
          : {}),
        ...(kind.style ? { to: spec.to } : {}),
        ...(input ? { input } : {}),
        ...(close ? { head: true } : {}),
        ...(rig ? { rig } : {}),
        ...(spec.kind === 'animate' ? { actions: spec.actions } : {}),
        ...(spec.kind === 'motion' ? { seconds: spec.seconds } : {}),
        ...(maskPath ? { mask: maskPath } : {}),
        ...(viewPaths ? { views: viewPaths } : {}),
        ...(spec.kind === 'retopo'
          ? { quad: !!spec.quad, faces: spec.faces ?? null }
          : {}),
        ...(spec.kind === 'upscale'
          ? { quality: UPSCALES[spec.quality] ? spec.quality : 'hd' }
          : {}),
        ...(spec.kind === 'fbx'
          ? {
              quad: !!spec.quad,
              preset: FBX_PRESETS[spec.preset] ? spec.preset : 'blender',
            }
          : {}),
      };
      const q = await setup.run('quote', payload);
      const { job } = await setup.run('start', { ...payload, quote: q.token });
      if (['failed', 'nsfw', 'canceled'].includes(job?.status))
        throw new Error(
          job.error ||
            `${kind.style || kind.brush ? 'Nano Banana' : kind.meshy ? 'Meshy' : 'Tripo'} couldn’t start this.`,
        );
      patchRun(key, {
        status: 'running',
        job: id,
        rig: !!rig,
        ...(spec.kind === 'remake' ? { phase: 'turnaround' } : {}),
      });
    } catch (e) {
      // A rig Meshy let go: the next try rigs again, at its own price.
      if (
        /no longer has this character’s rig/.test(e?.message || '') &&
        r.userData.fil
      ) {
        r.userData.fil = { ...r.userData.fil, meshyRig: null };
        bump();
      }
      sheets.current.delete(key);
      patchRun(key, {
        status: 'failed',
        error: e?.message || 'This couldn’t start.',
      });
    }
    return key;
  }
  // Each run on its way, looked at until it's done; its model goes in.
  const runningIds = runs
    .filter((r) => r.status === 'running')
    .map((r) => r.key)
    .join(',');
  useEffect(() => {
    if (!runningIds) return;
    let live = true;
    const tick = async () => {
      for (const r of runsRef.current.filter((x) => x.status === 'running')) {
        try {
          const got = await setup.result(r.job);
          if (!live) return;
          const st = got.job?.status;
          if (['failed', 'nsfw', 'canceled', 'unknown'].includes(st)) {
            sheets.current.delete(r.key);
            patchRun(r.key, {
              status: 'failed',
              error:
                got.job.error ||
                `${RUNS[r.kind]?.style || RUNS[r.kind]?.brush ? 'Nano Banana' : RUNS[r.kind]?.meshy ? 'Meshy' : 'Tripo'} couldn’t make this.`,
            });
            continue;
          }
          if (st !== 'completed' || !got.asset) continue;
          // A remake's turnaround drawn: its Tripo run, from that picture.
          if (r.kind === 'remake' && r.phase === 'turnaround') {
            await remakeOn(r, got.asset);
            continue;
          }
          patchRun(r.key, { status: 'placing' });
          if (r.kind === 'remake') {
            const step = await remakeIn(r, got).catch((e) => ({
              error: e?.message,
            }));
            patchRun(
              r.key,
              step?.count
                ? { status: 'done', step: past.current.at(-1)?.id }
                : {
                    status: 'failed',
                    error:
                      step?.error ||
                      'The model came back but couldn’t be put in. It’s in your library.',
                  },
            );
            continue;
          }
          // An FBX: the file downloads (it's in the library too).
          if (RUNS[r.kind].file) {
            const ok = await fileOut(got.asset).catch(() => false);
            patchRun(
              r.key,
              ok
                ? { status: 'done' }
                : {
                    status: 'failed',
                    error:
                      'The FBX is in your library, but it couldn’t be downloaded here.',
                  },
            );
            continue;
          }
          if (r.kind === 'creature') {
            const step = await creatureIn(r, got).catch((e) => ({
              error: e?.message,
            }));
            patchRun(
              r.key,
              step?.count
                ? { status: 'done', step: past.current.at(-1)?.id }
                : {
                    status: 'failed',
                    error:
                      step?.error ||
                      'The rigged model came back but couldn’t be put in. It’s in your library.',
                  },
            );
            continue;
          }
          if (RUNS[r.kind].style || RUNS[r.kind].brush) {
            const step = await repaintIn(r, got).catch((e) => ({
              error: e?.message,
            }));
            patchRun(
              r.key,
              step?.count
                ? { status: 'done', step: past.current.at(-1)?.id }
                : {
                    status: 'failed',
                    error:
                      step?.error ||
                      'The repaint came back but couldn’t be painted on. Its picture is in your library.',
                  },
            );
            continue;
          }
          if (RUNS[r.kind].meshy) {
            const step = await motionsIn(r, got);
            patchRun(
              r.key,
              step?.count
                ? { status: 'done', step: past.current.at(-1)?.id }
                : {
                    status: 'failed',
                    error: 'The motions came back but couldn’t be put on.',
                  },
            );
            continue;
          }
          // A gear up's held thing: put in its hand (equip.js), as gear.
          if (r.kind === 'create' && r.hold) {
            const { step, notes, facts } = await makeSteps(
              [
                {
                  op: {
                    t: 'equip',
                    model: got.asset,
                    name: r.name,
                    kind: r.holdKind || 'weapon',
                    slot: `${r.hold}_hand`,
                  },
                },
              ],
              `Put ${r.name} in the ${r.hold} hand`,
            ).catch((e) => ({ notes: [e?.message] }));
            patchRun(
              r.key,
              step?.count
                ? { status: 'done', step: past.current.at(-1)?.id }
                : {
                    status: 'failed',
                    error:
                      notes?.[0] ||
                      'It came back but couldn’t be put in the hand. It’s in your library.',
                  },
            );
            if (step?.count)
              toast(facts?.[0] || `${r.name} is in the ${r.hold} hand`, {
                quiet: true,
              });
            continue;
          }
          const op =
            r.kind === 'create' || r.kind === 'picture'
              ? {
                  name: r.name,
                  p: r.position,
                  height: r.height,
                  match: true,
                  label: `Add ${r.name}`,
                }
              : r.part && byId(rootRef.current, r.part)
                ? {
                    into: r.part,
                    name: r.name,
                    label: `${RUNS[r.kind].label}: ${r.name}`,
                  }
                : r.part
                  ? { name: r.name, label: `${RUNS[r.kind].label}: ${r.name}` }
                  : {
                      whole: true,
                      name: r.name,
                      label: `${RUNS[r.kind].label}: ${r.name}`,
                    };
          const step = await modelFrom(got.asset, op).catch(() => null);
          patchRun(
            r.key,
            step?.count
              ? { status: 'done', step: past.current.at(-1)?.id }
              : {
                  status: 'failed',
                  error:
                    'The model came back but couldn’t be put in. It’s in your library.',
                },
          );
          if (step?.count)
            toast(`${op.label} is in the scene`, { quiet: true });
        } catch (e) {
          if (!live) return;
          if (e?.status === 404)
            patchRun(r.key, {
              status: 'failed',
              error: 'This run isn’t here any more.',
            });
        }
      }
    };
    const t = setInterval(tick, POLL);
    tick();
    return () => {
      live = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runningIds]);
  /** A remake's Tripo run, once its turnaround is drawn: priced as asked
      (the remake's one ask covered both), planned and modelled from it. */
  async function remakeOn(r, turnaround) {
    const id = crypto.randomUUID();
    try {
      const payload = {
        kind: 'remake',
        id,
        assetId: current.id,
        name: r.name,
        to: r.to,
        source: turnaround.id,
        rigging: r.rigging,
        ...(r.prompt?.trim() ? { prompt: r.prompt.trim() } : {}),
      };
      const q = await setup.run('quote', payload);
      const { job } = await setup.run('start', { ...payload, quote: q.token });
      if (['failed', 'nsfw', 'canceled'].includes(job?.status))
        throw new Error(job.error || 'Tripo couldn’t start this.');
      patchRun(r.key, {
        phase: 'model',
        job: id,
        sheet: { id: turnaround.id, name: turnaround.name },
      });
    } catch (e) {
      sheets.current.delete(r.key);
      patchRun(r.key, {
        status: 'failed',
        error: `${e?.message || 'Tripo couldn’t start this.'} Its turnaround is in your library.`,
      });
    }
  }
  /** A finished remake put in place of the character (props stay), with
      Tripo's motions, then its own motions brought onto the new skeleton
      by their bones' roles (the Timeline's retarget), and saved. */
  async function remakeIn(r, got) {
    const loaded = await loadScene(got.asset.url);
    const gear = r.to === GEAR_UP;
    const style = REPAINT_STYLES[r.to] || 'a style';
    const said0 = gear ? 'Geared up' : `Remade in ${style}`;
    // The character as it was, to take its motions from.
    const before = {
      root: cloneDeep(rootRef.current),
      clips: anims.current.filter((c) => c.tracks.length && c.duration > 0),
    };
    const g = new Group();
    for (const c of [...loaded.root.children]) g.add(c);
    g.traverse((o) => {
      if (o.userData) delete o.userData.fid;
    });
    const key = uid();
    models.current.set(key, g);
    models.current.set(key + ':clips', loaded.animations || []);
    // A gear up's picture is pinned as its concept, so every check after
    // sets the model beside what it was drawn as (concept.js).
    const pin =
      gear && r.sheet
        ? [
            {
              t: 'reference',
              ref: {
                src: videoRef(r.sheet.id),
                name: r.sheet.name || 'Geared up',
              },
            },
          ]
        : [];
    const step = run(
      [
        {
          t: 'model',
          key,
          character: true,
          name: r.name,
          fil: { meshyRig: null, meshyRigUntil: null },
        },
        ...pin,
      ],
      gear ? 'Gear up' : `Remake in ${style}`,
      { select: true },
    );
    if (!step?.count) return step;
    sheets.current.delete(r.key);
    const brought = [];
    const missed = [];
    const taken = new Set(anims.current.map((c) => c.name));
    // Brought onto a body of another build (a cape, a robe, longer legs),
    // a motion can sink into the floor or put a hand through the body: each
    // is fixed as its Fix does (overlaps.js)(a walk carried over can sink 3–4%
    // of the character's height).
    let body = null;
    try {
      body = bodyOf(rootRef.current);
    } catch {
      body = null;
    }
    let fixedN = 0;
    for (const c of before.clips) {
      let name = c.name;
      for (let n = 2; taken.has(name); n++) name = `${c.name} ${n}`;
      try {
        let clip = retargetClip(before.root, c, rootRef.current, name);
        if (body)
          try {
            const f = fixOverlaps(rootRef.current, clip, { body });
            if (f.fixed.length) ((clip = f.clip), fixedN++);
          } catch {
            // (Kept as brought over: its Fix in Motion is still there.)
          }
        brought.push(clip);
        taken.add(name);
      } catch {
        missed.push(c.name);
      }
    }
    if (brought.length) {
      const k2 = uid();
      models.current.set(k2, brought);
      run(
        [{ t: 'clips', key: k2 }],
        `Bring ${brought.length === 1 ? brought[0].name : `${brought.length} motions`} over`,
      );
    }
    const said = brought.length
      ? `, its ${brought.length === 1 ? 'motion' : `${brought.length} motions`} brought over${fixedN ? ` (${fixedN === brought.length ? (fixedN === 1 ? 'it' : 'each') : fixedN} fixed where ${fixedN === 1 ? 'it' : 'they'} sank or went through the body)` : ''}`
      : '';
    // A cape or a coat it wears now, made as part of it, swings from its
    // hips (springs.js clothOf), free: Tripo weights one to the legs it
    // hangs behind, so it would scissor with them in a walk.
    let swung = false;
    if (
      gear &&
      g.userData.fid &&
      /\b(capes?|cloaks?|mantles?|coats?|greatcoats?|tabards?)\b/i.test(
        r.prompt || '',
      )
    )
      try {
        swung =
          !!clothOf(rootRef.current, g) &&
          !!run([{ t: 'swing', id: g.userData.fid }], 'Cape swings')?.count;
      } catch {
        swung = false;
      }
    toast(
      `${said0}${said}${swung ? ', its cape swinging from the hips' : ''}${missed.length ? `; ${missed.join(', ')} couldn’t be` : ''}`,
      { quiet: !missed.length, bad: !!missed.length },
    );
    if (pin.length) loadConcept(pin[0].ref.src, pin[0].ref.name);
    // What it holds, made apart and put in its hands: priced in the gear
    // up's one ask, so they start without another.
    if (gear)
      for (const h of r.hold || [])
        startRun({
          kind: 'create',
          prompt: h.prompt,
          name: short(h.prompt, 40),
          hold: h.hand,
          holdKind: h.kind === 'shield' ? 'shield' : 'weapon',
        });
    if (anims.current.length) {
      setSide('motion');
      playClip(brought[0]?.name || anims.current[0].name);
    }
    save({ auto: true, note: said0 });
    return step;
  }
  /** A finished repaint's picture painted back onto the model's textures
      (repaint.js), as one step, then saved as a new version. */
  async function repaintIn(r, got) {
    const made = sheets.current.get(r.key);
    if (!made)
      throw new Error(
        'The editor was closed while it ran: its picture is in your library.',
      );
    const res = await fetch(got.asset.url);
    if (!res.ok)
      throw new Error(
        'The restyled picture couldn’t be read. It’s in your library.',
      );
    const picture = await createImageBitmap(await res.blob());
    let painted;
    try {
      ({ painted } = paintBack({ ...made, picture }));
    } finally {
      picture.close?.();
    }
    if (!painted.length)
      throw new Error('None of the restyled picture landed on its texture.');
    const key = uid();
    const ops = [];
    painted.forEach((p, n) => {
      models.current.set(`${key}:${n}`, {
        map: p.texture,
        from: p.map.source || p.map,
      });
      for (const mesh of p.meshes)
        if (
          mesh.userData?.fid &&
          byId(rootRef.current, mesh.userData.fid) === mesh
        )
          ops.push({ t: 'tex', id: mesh.userData.fid, key: `${key}:${n}` });
    });
    const style = REPAINT_STYLES[r.to] || 'a style';
    const brush = r.kind === 'brush';
    const said = short(String(r.prompt || '').trim(), 40);
    const step = run(ops, brush ? `Magic brush: ${said}` : `Repaint: ${style}`);
    if (step?.count) {
      sheets.current.delete(r.key);
      toast(
        brush
          ? `Painted ${said}: the rest, its shape, rig and motions are as they were`
          : `Repainted in ${style}: its shape, rig and motions are as they were`,
        { quiet: true },
      );
      // Its own version, named for what it is.
      save({
        auto: true,
        note: brush ? `Magic brush: ${said}` : `Repainted in ${style}`,
      });
      if (brush) view.current?.clearPaint();
    }
    return step;
  }
  /** Every face of part `o`'s meshes, as the viewport's painted faces are
      given ([{ mesh, faces }]): the magic brush on a whole part. */
  function facesOf(o) {
    const out = [];
    o?.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || !m.geometry?.attributes.position)
        return;
      const g = m.geometry;
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      out.push({ mesh: m, faces: Array.from({ length: n }, (_, i) => i) });
    });
    return out;
  }
  /** An upscale's four renders of `target` at rest (front, its left, back,
      its right, as Tripo names them), sent beside its file: their paths. */
  async function sendViews(target, id) {
    const shots = await view.current.atRest(async () => {
      const baked = bakeModel(target);
      const views = layoutViews(baked, forwardOf(rootRef.current));
      const { blob } = await sheetOf(baked, views);
      const sheet = await createImageBitmap(blob);
      try {
        return await Promise.all(
          UPSCALE_VIEWS.map(async (name) => {
            const v = views[VIEWS.indexOf(name)];
            const c = document.createElement('canvas');
            c.width = v.rect.w;
            c.height = v.rect.h;
            c.getContext('2d').drawImage(
              sheet,
              v.rect.x,
              v.rect.y,
              v.rect.w,
              v.rect.h,
              0,
              0,
              v.rect.w,
              v.rect.h,
            );
            return new Promise((ok) => c.toBlob(ok, 'image/png'));
          }),
        );
      } finally {
        sheet.close?.();
      }
    });
    return Promise.all(
      shots.map((b, i) => setup.send(b, `view-${UPSCALE_VIEWS[i]}.png`, id)),
    );
  }
  /** A finished FBX run's file, downloaded here as it's named. */
  async function fileOut(a) {
    if (!a?.url) return false;
    const res = await fetch(a.url);
    if (!res.ok) return false;
    const blob = await res.blob();
    download(blob, a.name || 'Model.fbx');
    toast(`Downloaded ${a.name || 'the FBX'} · ${mbOf(blob.size)}`, {
      quiet: true,
    });
    return true;
  }
  /** A rigged animal in place of the model (props stay), its walk playing. */
  async function creatureIn(r, got) {
    const loaded = await loadScene(got.asset.url);
    const clips = loaded.animations || [];
    const g = new Group();
    for (const c of [...loaded.root.children]) g.add(c);
    g.traverse((o) => {
      if (o.userData) delete o.userData.fid;
    });
    const key = uid();
    models.current.set(key, g);
    models.current.set(key + ':clips', clips);
    const step = run(
      [
        {
          t: 'model',
          key,
          character: true,
          name: r.name,
          fil: { meshyRig: null, meshyRigUntil: null },
        },
      ],
      `Rig ${r.name}`,
      { select: true },
    );
    if (step?.count) {
      const kind = got.job?.usage?.skeleton;
      // Its walk (a snake's or a fish's march) plays.
      const walk = clips.find((c) => /walk|march/i.test(c.name)) || clips[0];
      toast(
        `Rigged${kind ? ` as a ${kind}` : ''}${walk ? `, ${walk.name || 'its walk'} ready to play` : ''}`,
        { quiet: true },
      );
      if (walk) {
        setSide('motion');
        playClip(walk.name);
      }
      save({
        auto: true,
        note: `Rigged by Tripo${kind ? ` as a ${kind}` : ''}`,
      });
    }
    return step;
  }
  /** A finished motion run's clips put on the character: onto it as it is
      when Meshy reused its rig (same bones), else the newly rigged
      character in its place, the props kept, with its rig noted in the
      file. The first new clip plays. */
  async function motionsIn(r, got) {
    const loaded = await loadScene(got.asset.url);
    const clips = nameClips(
      loaded.animations,
      r.kind === 'animate' ? r.names : [wordsName(r.prompt)],
    );
    if (!clips.length) throw new Error('Meshy sent back no motion.');
    const key = uid();
    const label =
      r.kind === 'animate'
        ? `Add ${clips.length === 1 ? clips[0].name : `${clips.length} motions`}`
        : `Motion: ${clips[0].name}`;
    let step;
    if (r.rig && hasSkeleton(rootRef.current)) {
      models.current.set(key, clips);
      step = run([{ t: 'clips', key }], label);
    } else {
      const g = new Group();
      for (const c of [...loaded.root.children]) g.add(c);
      g.traverse((o) => {
        if (o.userData) delete o.userData.fid;
      });
      models.current.set(key, g);
      models.current.set(key + ':clips', clips);
      const usage = got.job?.usage || {};
      step = run(
        [
          {
            t: 'model',
            key,
            character: true,
            name: asset.name?.replace(/\.glb$/i, '') || 'Character',
            fil: {
              meshyRig: usage.meshyRig || null,
              meshyRigUntil: usage.meshyRigUntil || null,
            },
          },
        ],
        label,
        { select: true },
      );
    }
    if (step?.count) {
      setSide('motion');
      playClip(clips[0].name);
      toast(`${label} · ready to play`, { quiet: true });
    }
    return step;
  }
  const busyOn = (kind, part) =>
    runs.some(
      (r) =>
        r.kind === kind &&
        (r.part || null) === (part || null) &&
        ['starting', 'running', 'placing'].includes(r.status),
    );
  const whyNotRun = (kind, credits = RUNS[kind].credits) =>
    kind === 'remake'
      ? !setup.google || !setup.tripo
        ? 'Remaking isn’t available yet.'
        : setup.whyNot?.(credits) || null
      : RUNS[kind].style || RUNS[kind].brush
        ? !setup.google
          ? 'Repainting isn’t available yet.'
          : setup.whyNot?.(credits) || null
        : RUNS[kind].meshy
          ? !setup.meshy
            ? 'Animating with Meshy isn’t available yet.'
            : setup.whyNot?.(credits) || null
          : !setup.tripo
            ? 'Editing with Tripo isn’t available yet.'
            : setup.whyNot?.(credits) || null;
  const rigLive = rigLiveOf(rootRef.current?.userData.fil);
  const priceOf = (kind, actions = [], o = {}) =>
    kind === 'remake'
      ? o.to === GEAR_UP
        ? gearUpCredits(
            o.hold?.length || 0,
            o.motions || !anims.current.length ? 'animate' : 'rig',
          )
        : remakeCredits(o.motions || !anims.current.length ? 'animate' : 'rig')
      : runCredits(kind, {
          actions,
          rigged: rigLive,
          quad: !!o.quad,
          quality: o.quality,
        });

  /* Motion: the clip playing in the viewport (one at a time), and Play. */
  const clipNames = anims.current.map((c) => c.name);
  const roles = rolesOf(clipNames, rootRef.current?.userData.fil?.roles);
  function playClip(name) {
    clearTimeout(hoverClip.current?.wait);
    hoverClip.current = null;
    const low = String(name || '').toLowerCase();
    const clip =
      anims.current.find((c) => c.name === name) ||
      anims.current.find((c) => c.name.toLowerCase() === low) ||
      (low && anims.current.find((c) => c.name.toLowerCase().includes(low)));
    view.current?.playClip(clip || null);
    playingRef.current = clip ? clip.name : null;
    setPlaying(clip ? clip.name : null);
    setClipPaused(false);
    setClipTime(0);
  }
  /* A motion under the pointer in the Motion tab, played on the model
     after a moment, until the pointer leaves the list; then what was
     playing goes on where it was (or the pose it stood in). Nothing in it
     changes: it's only the view. */
  function previewClip(name) {
    const v = view.current;
    const h = hoverClip.current;
    clearTimeout(h?.wait);
    if (!name) {
      if (!h) return;
      // Unless the pointer goes on to another.
      h.wait = setTimeout(() => {
        if (hoverClip.current !== h) return;
        hoverClip.current = null;
        if (!h.shown) return;
        const was = h.was && anims.current.find((c) => c.name === h.was);
        v?.playClip(was || null);
        if (was) {
          v?.seekClip(h.time);
          if (h.paused) v?.pauseClip(true);
        }
      }, 120);
      return;
    }
    const clip = anims.current.find((c) => c.name === name);
    if (!v || !clip || locked || timeline || previewOn || playMode) return;
    const at =
      h ||
      (hoverClip.current = {
        was: playingRef.current,
        time: clipTime,
        paused: clipPaused,
        shown: false,
      });
    const show = () => {
      if (hoverClip.current !== at) return;
      v.playClip(clip);
      at.shown = true;
    };
    if (at.shown) show();
    else at.wait = setTimeout(show, 160);
  }
  // A clip undone away stops; one made again (its keys changed) plays on
  // from where it was.
  useEffect(() => {
    if (playing && !anims.current.some((c) => c.name === playing))
      playClip(null);
    const c = playing && anims.current.find((x) => x.name === playing);
    if (c && view.current?.clip && view.current.clip !== c)
      view.current.swapClip(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev]);

  /* The Timeline (Timeline.jsx): the clip playing, its keys; keying. */
  const [timeline, setTimeline] = useState(false);
  // What it shows: the whole scene's keys (SceneTimeline.jsx), or a motion's.
  const [tlScene, setTlScene] = useState(true);
  // Where the agent asked the Scene to be: { time, playing }.
  const [sceneAsk, setSceneAsk] = useState(null);
  // The camera the Scene's camera shows the view through (an id, or true).
  const [sceneShot, setSceneShot] = useState(null);
  const [keySel, setKeySel] = useState(null);
  const [speed, setSpeedState] = useState(1);
  const [looping, setLoopingState] = useState(true);
  const [follow, setFollow] = useState(true);
  const timelineRef = useRef(false);
  timelineRef.current = timeline;
  // Keying: the Timeline open on a keyed clip, so a bone or part changed
  // (dragged, posed, a preset) becomes a key at the playhead.
  const keying =
    timeline && !tlScene && playing && keyedOf(root, playing) ? playing : null;
  const keyingRef = useRef(null);
  const driverFor = useRef(null);
  keyingRef.current = keying;
  const openTimeline = (name, { play = false } = {}) => {
    setTimeline(true);
    setTlScene(!name);
    if (name && name !== playingRef.current) playClip(name);
    if (name) {
      view.current?.pauseClip(!play);
      setClipPaused(!play);
    }
  };
  const keyAt = () => Math.round((view.current?.clipTime || 0) * 100) / 100;
  /** A key on the clip open in the Timeline, at the playhead: `what` is
      { kind: bone|pose|part|camera|light, target }. */
  function keyNow(what) {
    const clip = keyingRef.current;
    if (!clip) return;
    const time = keyAt();
    if (what.kind === 'pose')
      return run(
        [{ t: 'keyPose', clip, time, do: [], bones: 'all' }],
        'Key pose',
      );
    if (what.kind === 'bone')
      return (
        boneSel &&
        run(
          [{ t: 'key', clip, kind: 'bone', target: boneSel, time }],
          `Key ${boneSel}`,
        )
      );
    if (what.kind === 'part')
      return (
        one &&
        run(
          [{ t: 'key', clip, kind: 'part', target: one.userData.fid, time }],
          `Key ${displayName(one)}`,
        )
      );
    if (what.kind === 'camera') {
      const v = view.current.getView();
      return run(
        [
          {
            t: 'key',
            clip,
            kind: 'camera',
            target: 'view',
            time,
            value: [...v.position, ...v.target],
          },
        ],
        'Key camera',
      );
    }
    if (what.kind === 'light')
      return run(
        [{ t: 'key', clip, kind: 'light', target: what.target, time }],
        'Key light',
      );
  }
  /** A change from the viewport (a gizmo let go, a hand dragged): keyed
      at the playhead while keying, else made. */
  function changed(op) {
    const clip = keyingRef.current;
    if (clip && op.t === 'pose') {
      const time = keyAt();
      const sk = skeletonOf(rootRef.current);
      const ops = Object.entries(op.bones).map(([name, q]) => ({
        t: 'key',
        clip,
        kind: 'bone',
        target: name,
        time,
        value: [...q, ...sk.byName.get(name).position.toArray()],
      }));
      return run(ops, op.label ? `Key: ${op.label.toLowerCase()}` : 'Key bone');
    }
    if (clip && op.t === 'place') {
      return run(
        [
          {
            t: 'key',
            clip,
            kind: 'part',
            target: op.id,
            time: keyAt(),
            value: [
              ...op.to.p.toArray(),
              ...op.to.q.toArray(),
              ...op.to.s.toArray(),
            ],
          },
        ],
        'Key part',
      );
    }
    // A part dragged while one of its states is edited: that state moves.
    const se = stateEditRef.current;
    if (se && op.t === 'place' && op.id === se.id) {
      const e = new Euler().setFromQuaternion(op.to.q);
      return run(
        [
          {
            t: 'stateSet',
            id: se.id,
            state: se.state,
            values: {
              p: op.to.p.toArray(),
              r: [e.x, e.y, e.z].map((v) => (v * 180) / Math.PI),
              s: op.to.s.toArray(),
            },
          },
        ],
        'Change state',
      );
    }
    return run(
      [op],
      op.t === 'place'
        ? placeLabel()
        : op.t === 'pivot'
          ? 'Move pivot'
          : op.label || (op.t === 'pose' ? 'Turn bone' : 'Change'),
    );
  }
  /** Pose ops from the Pose section: keyed at the playhead while keying. */
  const POSE_OPS = [
    'posePreset',
    'mirrorPose',
    'pose',
    'resetBone',
    'aim',
    'reach',
    'turnBone',
  ];
  function runPose(ops, label) {
    const clip = keyingRef.current;
    if (clip && ops.every((o) => POSE_OPS.includes(o.t)))
      return run(
        [{ t: 'keyPose', clip, time: keyAt(), do: ops }],
        `Key: ${label}`,
      );
    playClip(null);
    return run(ops, label);
  }
  // Lights and the camera play from the clip's keys beside it.
  useEffect(() => {
    const v = view.current;
    const r = rootRef.current;
    const data = playing && r ? keyedOf(r, playing) : null;
    const moves =
      data &&
      Object.values(data.tracks).some(
        (t) => t.kind === 'light' || t.kind === 'camera',
      );
    if (!moves) {
      v?.setDriver(null);
      driverFor.current = null;
      return;
    }
    const base = r.userData.fil?.look;
    // Only when the time moves (or another clip plays): a camera or light
    // changed by hand stays as it is to be keyed, as in Blender.
    const same = driverFor.current === `${playing}|${follow}`;
    driverFor.current = `${playing}|${follow}`;
    let last = same ? v.clipTime : NaN;
    v.setDriver((t) => {
      if (Math.abs(t - last) < 1e-4) return;
      last = t;
      const lit = lightsAt(data, t);
      if (Object.keys(lit).length) {
        const now = lookOf(r);
        v.setLook({
          ...now,
          lights: now.lights.map((l) =>
            lit[l.id] ? { ...l, ...lit[l.id] } : l,
          ),
        });
      }
      const cam = follow && cameraAt(data, t);
      if (cam) v.setView(cam);
    });
    return () => {
      v?.setDriver(null);
      v?.setLook(base);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, rev, follow]);
  useEffect(() => view.current?.setSpeed(speed), [speed]);
  useEffect(() => view.current?.setLooping(looping), [looping]);
  /** A library model (by asset id, or by name for the agent) loaded once:
      its scene and motions for retargeting under a key in `models`, or as
      a group to put in (`asGroup`). */
  // A track's name in the Timeline: a bone, a part, a light, the camera.
  const labelOf = useCallback(
    (kind, target) => {
      const r = rootRef.current;
      if (kind === 'camera') return 'Camera';
      if (kind === 'light') {
        const name =
          lookOf(r).lights.find((l) => l.id === target)?.name || target;
        return /light$/i.test(name) ? name : `${name} light`;
      }
      if (kind === 'part')
        return (r && byId(r, target) && displayName(byId(r, target))) || target;
      if (kind === 'node' && r) {
        let o = null;
        r.traverse(
          (x) => !o && (x.uuid === target || x.name === target) && (o = x),
        );
        return o && !o.isBone ? displayName(o) : target;
      }
      return target;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rev],
  );
  const libScenes = useRef(new Map());
  async function loadLibraryModel(idOrName, { asGroup = false } = {}) {
    const list = (setup.library || []).filter(
      (a) => a.kind === '3d' && !a.archived && a.id !== asset.id,
    );
    const plain = (n) =>
      String(n || '')
        .replace(/\.glb$/i, '')
        .trim()
        .toLowerCase();
    // (A model just made, given whole: the library may not list it yet.)
    const given =
      idOrName && typeof idOrName === 'object' && idOrName.url
        ? idOrName
        : null;
    const found =
      given ||
      list.find((x) => x.id === idOrName) ||
      list.find((x) => plain(x.name) === plain(idOrName)) ||
      list.find((x) => plain(x.name).includes(plain(idOrName)));
    // Else a template of that name (templates3d.js).
    const tpl =
      !found && templateNamed(String(idOrName || '').replace(/^template:/, ''));
    const a =
      found ||
      (tpl && {
        id: 'template:' + tpl.id,
        name: tpl.name,
        url: tpl.file,
        template: tpl,
      });
    if (!a) throw new Error(`There's no model or template ${idOrName}.`);
    const url = a.url || (await setup.assetOf?.(a.id))?.url;
    if (!url) throw new Error('That model couldn’t be opened.');
    const key = uid();
    if (asGroup) {
      const got = await loadScene(url);
      const g = new Group();
      for (const c of [...got.root.children]) g.add(c);
      g.traverse((o) => o.userData && delete o.userData.fid);
      models.current.set(key, g);
      return { key, a };
    }
    if (!libScenes.current.has(a.id))
      libScenes.current.set(a.id, await loadScene(url));
    const got = libScenes.current.get(a.id);
    models.current.set(key, { root: got.root, clips: got.animations });
    return key;
  }
  // Physics' areas, drawn in the view as faint see-through boxes.
  useEffect(() => {
    const r = rootRef.current;
    const ids = r
      ? Object.entries(physicsOf(r).bodies)
          .filter(([, b]) => b.body === 'area')
          .map(([id]) => id)
      : [];
    view.current?.setAreas(ids.map((id) => byId(r, id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, root]);
  /* States and Preview (interact.js). A state edited shows on its part,
     again after each change to it; Base comes back when it's let go. */
  useEffect(() => {
    stateShown.current?.();
    stateShown.current = null;
    const r = rootRef.current;
    if (!r || !stateEdit) return;
    if (
      !byId(r, stateEdit.id) ||
      !(statesOf(r)[stateEdit.id] || []).some((x) => x.id === stateEdit.state)
    ) {
      setStateEdit(null);
      return;
    }
    stateShown.current = showState(r, stateEdit.id, stateEdit.state);
    view.current?.refreshSelection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateEdit, rev]);
  // Another part picked (or none): the state edited is let go.
  useEffect(() => {
    if (stateEdit && one?.userData.fid !== stateEdit.id) setStateEdit(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [one]);
  /** Every part as it is in Base: Preview stopped, a state let go (before
      saving, exporting, the agent's changes). `saving`: a text played in
      its panel plays on (the save puts its letters aside, atRest). */
  function toBase({ saving = false } = {}) {
    stopPreview();
    sceneTl.current?.rest();
    // A text's letters played in its panel, as itself again.
    if (!saving) view.current?.texts?.stop();
    if (stateShown.current) {
      stateShown.current();
      stateShown.current = null;
    }
    if (stateEditRef.current) {
      stateEditRef.current = null;
      setStateEdit(null);
    }
  }
  /** A camera's view flown to over `seconds` (Preview's camera action). */
  function flyTo(camId, seconds = 1) {
    const c = findCamera(camerasOf(rootRef.current), camId);
    const v = view.current;
    if (!c || !v) return;
    const from = v.getView();
    const t0 = performance.now();
    const step = () => {
      if (!playerRef.current) return;
      const k =
        seconds > 0
          ? Math.min(1, (performance.now() - t0) / (seconds * 1000))
          : 1;
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      v.setView({
        position: from.position.map((x, i) => x + (c.position[i] - x) * e),
        target: from.target.map((x, i) => x + (c.target[i] - x) * e),
      });
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }
  /* The scroll story (Render › Scroll story): the scene's scroll
     interaction that moves the view, its cameras the stops in order and
     its rest how long the view holds at each; made with the first stop,
     taken away with the last. Its other actions (parts moving as the page
     scrolls) stay as they are. */
  function storyProps() {
    const r = rootRef.current;
    const e = r
      ? eventsOf(r).find(
          (x) => x.on === 'scroll' && x.actions.some((a) => a.do === 'camera'),
        )
      : null;
    const others = e ? e.actions.filter((a) => a.do !== 'camera') : [];
    return {
      story: e
        ? {
            stops: e.actions
              .filter((a) => a.do === 'camera')
              .map((a) => a.camera),
            rest: e.rest || 0,
          }
        : null,
      storyMost: ACTIONS_MOST - others.length,
      onStory: (stops, label) => {
        const actions = [
          ...stops.map((camera) => ({ do: 'camera', camera })),
          ...others,
        ];
        if (!e)
          return (
            stops.length &&
            run(
              [{ t: 'eventAdd', event: { on: 'scroll', rest: 0.4, actions } }],
              label,
            )
          );
        run(
          [
            actions.length
              ? { t: 'eventSet', id: e.id, set: { actions } }
              : { t: 'eventDel', id: e.id },
          ],
          label,
        );
      },
      onStoryRest: (v) =>
        e &&
        preview(
          { t: 'eventSet', id: e.id, set: { rest: v } },
          'Scroll story: hold',
        ),
      onTryStory: () => !previewOn && startPreview(),
    };
  }
  // Preview showed a scroll story through its cameras' lenses.
  const storied = useRef(false);
  function startPreview() {
    const r = rootRef.current;
    const v = view.current;
    if (!r || !v || playerRef.current || loading || viewing) return;
    settle();
    stopDrop();
    playClip(null);
    // Base first: what's played starts from the parts as they are.
    if (stateShown.current) {
      stateShown.current();
      stateShown.current = null;
    }
    setStateEdit(null);
    stateEditRef.current = null;
    viewBefore.current = v.getView();
    // Its timelines as its page plays them: those that play as it opens
    // from the start, the others when an interaction plays them.
    sceneTl.current?.rest();
    const timelines = createTimelines(r, {
      view: (s) => {
        const [vw, vh] = v.size;
        v.setFraming({
          ratio: vw / vh,
          angle: verticalAngle(s.lens, vw / vh),
          margin: 1,
        });
        v.setView(s);
      },
      look: (over) =>
        v.setLook(over ? lookAt(lookOf(r), over) : r.userData.fil?.look),
      motion: (list) => v.setMotion(list, anims.current),
      text: (list) => {
        for (const x of list || []) v.texts?.set(x.part, x.at, x.mode);
      },
      video: (list) => v.videos?.set(list),
      particles: (list) => v.particles?.set(list),
      size: modelSize,
    });
    // A scroll story opens as its page does: through the scene's first
    // camera (filScene), so the story's stops are the page's.
    const first = camerasOf(r)[0];
    const storyHome =
      first &&
      eventsOf(r).some(
        (e) => e.on === 'scroll' && e.actions.some((x) => x.do === 'camera'),
      )
        ? { position: first.position, target: first.target, lens: first.lens }
        : null;
    const storyView = (s) => {
      const [vw, vh] = v.size;
      v.setFraming({
        ratio: vw / vh,
        angle: verticalAngle(s.lens, vw / vh),
        margin: 1,
      });
      v.setView(s);
      storied.current = true;
    };
    if (storyHome) storyView(storyHome);
    // Its texts as its page has them: those that come in as it opens, from
    // their start; those that wait, hidden. Its videos too, with their sound.
    v.texts?.stop();
    v.texts?.start();
    v.videos?.sound(true);
    v.videos?.start();
    v.particles?.start();
    for (const t of timelinesOf(r))
      if (t.autoplay && timelines.has(t.id)) {
        timelines.get(t.id).at(0);
        timelines.get(t.id).play();
      }
    // Its sounds, heard from the view (Preview was pressed, so they may
    // play at once), and its texts showing its variables.
    const sounds = soundsOf(eventsOf(r)).length
      ? createSounds({
          resolve: fileSource,
          size: modelSize(),
          camera: () => v.camera,
          unlocked: true,
        })
      : null;
    sounds?.preload(soundsOf(eventsOf(r)));
    sounds?.mute(previewMuted);
    previewSounds.current = sounds;
    const lives = createLiveTexts(r);
    previewLives.current = lives;
    const player = createPlayer(r, {
      clip: (name, loop) => {
        const c =
          anims.current.find((x) => x.name === name) ||
          anims.current.find(
            (x) => x.name.toLowerCase() === String(name).toLowerCase(),
          );
        if (!c) return;
        v.playClip(c, { once: !loop });
      },
      timeline: (a) => timelineAction(timelines, a, r),
      text: (part, mode) => v.texts?.play(part, mode),
      video: (part, mode) => v.videos?.play(part, mode),
      particles: (part, mode) => v.particles?.play(part, mode),
      camera: (id, seconds) => flyTo(id, seconds),
      link: (url) => window.open(url, '_blank', 'noopener'),
      // A scroll's cameras: the view down their path from where its page
      // opens (a story's first camera), each seen through its lens.
      scrollCamera: (ids, k, rest) => {
        const cams = ids
          .map((id) => findCamera(camerasOf(r), id))
          .filter(Boolean);
        if (cams.length && (storyHome || viewBefore.current))
          storyView(viewAlong(storyHome || viewBefore.current, cams, k, rest));
      },
      // What it would tell the page, said in the bar for a moment.
      emit: (name) => {
        clearTimeout(toldTimer.current);
        setTold(name);
        toldTimer.current = setTimeout(() => setTold(null), 2600);
      },
      sound: (a) => sounds?.play(a, a.from ? byId(r, a.from) : null),
      silence: (a) => sounds?.stop(a.src || null),
      // Its variables, in its texts and its bar as they change.
      vars: (values) => {
        lives.set(values);
        setPreviewVars(Object.keys(values).length ? values : null);
      },
      // Physics' Push and Back to start.
      push: (part, dir, speed, e) =>
        physicsRef.current?.push(part, dir, speed, e?.part),
      restart: (part) => physicsRef.current?.restart(part),
    });
    playerRef.current = player;
    previewTl.current = timelines;
    setSelected([]);
    v.setPreview({
      pointer: (e) => player.pointer(e),
      wants: (o) => player.wants(o),
      grabs: (o) => player.grabs(o),
      dragging: () => player.dragging,
      wheel: (dy) => player.wheel(dy),
    });
    // Its physics, once Rapier is in (loaded the first time a scene with
    // physics plays): its player walked by the keys, the view following it.
    if (hasPhysics(r.userData.fil?.physics)) {
      const box = worldBox(r);
      const floor = box.min.y;
      import('./physicsPlay.js')
        .then(({ createPhysics, loadRapier }) =>
          loadRapier(() => import('@dimforge/rapier3d-compat')).then((R) => [
            createPhysics,
            R,
          ]),
        )
        .then(([createPhysics, R]) => {
          if (playerRef.current !== player) return;
          physicsRef.current = createPhysics(r, R, {
            floor,
            box,
            roles: rolesOf(
              anims.current.map((c) => c.name),
              r.userData.fil?.roles,
            ),
            durations: Object.fromEntries(
              anims.current.map((c) => [c.name, c.duration]),
            ),
            hooks: {
              collide: (part, other, speed) =>
                player.physics('collide', part, other, speed),
              area: (part) => player.physics('area', part),
            },
          });
        })
        .catch(() =>
          toast('Physics couldn’t be loaded here, so its parts stand still.', {
            bad: true,
          }),
        );
    }
    v.setTicker((dt) => {
      for (const t of timelines.values()) t.tick(dt);
      player.tick(dt);
      sounds?.tick();
      const ph = physicsRef.current;
      if (!ph) return;
      ph.tick(dt);
      const walk = ph.motions();
      if (walk) v.setMotion(walk, anims.current);
      const at = ph.follow(v.getView(), dt, v.size[0] / Math.max(1, v.size[1]));
      if (at) v.setView(at);
    });
    setPreviewOn(true);
  }
  function stopPreview() {
    const player = playerRef.current;
    const v = view.current;
    if (!player) return;
    playerRef.current = null;
    clearTimeout(toldTimer.current);
    setTold(null);
    v?.setTicker(null);
    v?.setPreview(null);
    // Its physics: every part it moved back where it was.
    if (physicsRef.current) {
      if (physicsRef.current.motions()) v?.setMotion(null, anims.current);
      physicsRef.current.stop();
      physicsRef.current = null;
    }
    v?.playClip(null);
    player.stop();
    previewSounds.current?.dispose();
    previewSounds.current = null;
    previewLives.current?.stop();
    previewLives.current = null;
    setPreviewVars(null);
    v?.texts?.stop();
    // Its videos silent again, playing as the editor shows them.
    v?.videos?.sound(false);
    v?.videos?.start();
    v?.particles?.start();
    if (storied.current && !throughRef.current) v?.setFraming(null);
    storied.current = false;
    if (previewTl.current) {
      const list = [...previewTl.current.values()];
      if (list.some((t) => t.moves) && !throughRef.current) v?.setFraming(null);
      for (const t of list) t.stop();
      previewTl.current = null;
    }
    if (viewBefore.current) v?.setView(viewBefore.current);
    setPreviewOn(false);
    bump();
  }
  const startPlay = () => {
    if (!playable(roles)) {
      setSide('motion');
      return;
    }
    settle();
    playClip(null);
    view.current?.pause(true);
    setPlayMode(true);
  };

  /* The agent (Model3dAgent.jsx): the canvas's chat, sent the scene as
     summarized here and the view, its replies made here. */
  /** The scene and view put where a message brings them: { folder,
      picked }. A check sends the whole model from a three-quarter angle
      too. */
  async function snapshot(check = 0, { motion = null, mark = null } = {}) {
    toBase();
    const r = rootRef.current;
    if (!r || !setup.send) throw new Error('The model isn’t open.');
    settle();
    stopDrop();
    const folder = crypto.randomUUID();
    const bones = [];
    r.traverse((o) => o.isBone && bones.push(o));
    // Its joints as it stands at rest, where code places and picks.
    const was = playingRef.current;
    if (was) view.current.playClip(null);
    const joints = bones.length ? jointsOf(r) : null;
    if (was)
      view.current.playClip(anims.current.find((c) => c.name === was) || null);
    // Where each motion goes through itself or the floor (the first twelve).
    const overlapsNow = [];
    if (bones.length)
      for (const c of anims.current.slice(0, 12))
        overlapsNow.push(await overlapsOf(c).catch(() => []));
    const { textureBytes, ...stats } = statsOf(r);
    const shapes = blendShapesOf(r);
    const scene = {
      ...summarize(r),
      animations: anims.current.map((c) => c.name).slice(0, 40),
      // People added to the scene with motions of their own (part_motion, walk).
      partMotions: partsWithOwnMotions(r),
      // Each motion's length; a keyed one's tracks and key times.
      motions: anims.current.slice(0, 40).map((c, i) => {
        const k = r.userData.fil?.keys?.[c.name];
        return {
          name: c.name,
          seconds: Math.round(c.duration * 100) / 100,
          ...(k
            ? {
                keyed: Object.values(k.tracks)
                  .slice(0, 60)
                  .map(
                    (tr) =>
                      `${tr.kind} ${tr.target}: ${tr.keys.map((x) => x.t).join(', ')}`,
                  ),
              }
            : {}),
          // Where it goes through itself or the floor, measured.
          ...(overlapsNow[i]?.length
            ? { overlaps: overlapsNow[i].map(overlapWords) }
            : {}),
        };
      }),
      library3d: (setup.library || [])
        .filter((a) => a.kind === '3d' && !a.archived && a.id !== asset.id)
        .slice(0, 40)
        .map((a) => a.name.replace(/\.glb$/i, '')),
      // Videos a part can show (set_video, add_video), by name.
      ...(libraryVideos().length
        ? {
            libraryVideos: libraryVideos()
              .slice(0, 30)
              .map((a) => a.name),
          }
        : {}),
      // Pictures a material layer can show (add_layer, set_layer), by name.
      ...(libraryImages().length
        ? {
            libraryImages: libraryImages()
              .slice(0, 30)
              .map((a) => a.name),
          }
        : {}),
      // Gear made for this character on the canvas (gearPlan.js): each
      // model in library3d, where it's worn, and whether it's on yet.
      ...(gearMade().length
        ? {
            gear3d: gearMade().map(({ assetId, model, ...g }) => ({
              model,
              ...g,
              on: gearOn(r).has(assetId),
            })),
          }
        : {}),
      // Templates to put in by name, as library models are.
      templates3d: TEMPLATES_3D.map((x) => x.name),
      ...(timeline && playing
        ? {
            timeline: { clip: playing, time: Math.round(clipTime * 100) / 100 },
          }
        : {}),
      rigged: hasSkeleton(r),
      ...(bones.length
        ? {
            bones: boneRoles(
              bones.map((b) => b.name),
              bones,
            ),
            joints,
          }
        : {}),
      // How it's lit and drawn (the Scene tab), and the view mode they see it in.
      look: lookBrief(lookOf(r)),
      view: viewMode,
      stats: {
        ...stats,
        textureMB: Math.round(textureBytes / 104857.6) / 10,
        for: budget,
        fit: budgetWords(stats, budget),
        ...(stats.drawCalls > 1 ? { merge: mergeFact(r, anims.current) } : {}),
      },
      // Its blend shapes and the poses kept in it, by name; the bone picked.
      ...(Object.keys(shapes).length
        ? {
            blendShapes: Object.fromEntries(
              Object.entries(shapes).slice(0, 120),
            ),
          }
        : {}),
      ...(r.userData.fil?.poses?.length
        ? { savedPoses: r.userData.fil.poses.map((p) => p.name) }
        : {}),
      ...(boneSel ? { pickedBone: boneSel } : {}),
      // Its cameras (shots.js), and the one they look through.
      ...(camerasOf(r).length ? { cameras: camerasOf(r) } : {}),
      // The scene timeline's keys (timeline.js), and where its playhead is.
      ...(Object.keys(timelineOf(r)?.tracks || {}).length
        ? {
            sceneTimeline: timelineWords(
              timelineOf(r),
              (pid) =>
                `${displayName(byId(r, pid) || { name: 'a deleted part' })} (${pid})`,
            ),
          }
        : {}),
      // Its other timelines (each played by an interaction, or as it opens).
      ...(timelinesOf(r).length > 1
        ? {
            sceneTimelines: timelinesOf(r)
              .slice(1)
              .map((t) =>
                timelineWords(
                  t,
                  (pid) =>
                    `${displayName(byId(r, pid) || { name: 'a deleted part' })} (${pid})`,
                ),
              ),
          }
        : {}),
      ...(sceneTl.current
        ? {
            sceneTimelineAt: Math.round(sceneTl.current.time * 100) / 100,
            sceneTimelineOpen: timelinesOf(r).find(
              (t) => t.id === sceneTl.current.timelineId,
            )?.name,
          }
        : {}),
      // What the parts do when hovered, clicked, keyed, scrolled (states.js).
      ...(eventsOf(r).length
        ? {
            interactions: eventsOf(r).map((ev) => ({
              id: ev.id,
              does: eventWords(
                ev,
                (pid) =>
                  `${displayName(byId(r, pid) || { name: 'a part' })} (${pid})`,
                (pid, sid) =>
                  sid === 'base'
                    ? 'Base'
                    : (statesOf(r)[pid] || []).find((x) => x.id === sid)
                        ?.name || sid,
                undefined,
                soundNames(eventsOf(r)),
              ),
            })),
          }
        : {}),
      // The scene's variables (logic.js), and the texts showing them ({score}).
      ...(varsOf(r).length
        ? {
            variables: varsOf(r).map((v) => {
              const shown = [];
              r.traverse(
                (o) =>
                  o.userData?.shape === 'text' &&
                  o.userData.fid &&
                  varsIn(paramsOf(o).text).includes(v.name) &&
                  shown.push(`${displayName(o)} (${o.userData.fid})`),
              );
              return { ...v, ...(shown.length ? { shownIn: shown } : {}) };
            }),
          }
        : {}),
      // Sounds a Play a sound action can play (its "file"), by name: this canvas's first.
      ...(librarySounds().length
        ? {
            librarySounds: [...new Set([...canvasSounds(), ...librarySounds()])]
              .slice(0, 30)
              .map((a) => a.name),
          }
        : {}),
      ...(throughRef.current ? { lookingThrough: throughRef.current } : {}),
      // Where they look from: sides as they see them (their left, a light
      // from behind) are worked out from it.
      viewer: viewerOf(view.current.getView()),
    };
    // The scene's objects and where each stands (what it rests on, floating
    // or sunk), and a character's head, hands and feet as it stands.
    try {
      const objects = objectsBrief(r);
      if (objects.length) scene.objects = objects;
      if (bones.length) {
        const body = bodyPartsOf(r);
        // With the main colours of each, from its texture.
        const colours = bodyColours(r);
        for (const [role, list] of Object.entries(colours))
          if (list.length)
            body[role] = { ...(body[role] || {}), colours: list };
        // And the middle of each eye, from its texture.
        const pupils = body.head && eyesOf(r, body.head);
        if (pupils)
          Object.assign(body.head, {
            pupils,
            ...lensesOf(r, body.head, pupils),
          });
        if (Object.keys(body).length) scene.body = body;
      }
    } catch {
      // Measured help, never in the way of a message.
    }
    // Its concept beside it from each side (Part › Concept), and where they
    // differ: in every message while one is pinned.
    let reviewed = null;
    if (conceptData.current && !motion)
      try {
        reviewed = await reviewConcept();
        if (reviewed)
          scene.reference = {
            name: conceptData.current.name,
            views: reviewed.views.map((v) => ({
              view: v.name,
              ...(v.alike != null
                ? { alike: v.alike }
                : { alike: 'by eye: no plain background' }),
              ...(v.words.length ? { differs: v.words } : {}),
            })),
          };
      } catch {
        reviewed = null;
      }
    // Every clip played (Motion › Review) after a new motion, or when the
    // agent asked: its picture, and what's wrong in each.
    let clipsSeen = null;
    if ((motion || clipsAsk.current) && anims.current.length)
      try {
        clipsSeen = await reviewClips();
        if (clipsSeen)
          scene.clipReview = clipsSeen.rows.map((x) => ({
            clip: x.name,
            ...(x.lines.length
              ? { wrong: x.lines }
              : { wrong: 'nothing found' }),
          }));
      } catch {
        clipsSeen = null;
      }
    clipsAsk.current = false;
    const sends = [
      setup.send(
        new Blob([JSON.stringify(scene)], { type: 'text/plain' }),
        'scene.json',
        folder,
      ),
    ];
    if (reviewed) sends.push(setup.send(reviewed.blob, 'review.jpg', folder));
    if (clipsSeen) sends.push(setup.send(clipsSeen.blob, 'clips.jpg', folder));
    // A new motion checked: three frames of it, whole, then back at rest.
    const clip = motion && anims.current.find((c) => c.name === motion);
    if (clip) {
      const v = view.current;
      v.playClip(clip);
      v.pauseClip(true);
      for (const [i, at] of CHECK_FRAMES.entries()) {
        v.seekClip(clip.duration * at);
        const frame = await v.shot({
          width: 768,
          type: 'image/jpeg',
          quality: 0.8,
          whole: true,
        });
        if (frame)
          sends.push(
            setup.send(
              frame,
              ['view.jpg', 'view2.jpg', 'view3.jpg'][i],
              folder,
            ),
          );
      }
      // Back to what was playing (the motion itself, as a reply plays it).
      playClip(playingRef.current);
      await Promise.all(sends);
      return { folder, picked: selected, motion };
    }
    // Its videos' first frames in first: a check saw a screen given a video
    // as black, and set it again.
    if (view.current.videos?.loaded) {
      await view.current.videos.loaded();
      // (Drawn on the next frames; a tab in the background draws none.)
      await Promise.race([
        new Promise((ok) =>
          requestAnimationFrame(() => requestAnimationFrame(ok)),
        ),
        new Promise((ok) => setTimeout(ok, 150)),
      ]);
    }
    // Its particles in full flow, those that go once too: else a check could
    // see none, and add them again. What waits for a click stays out, as its
    // facts say, unless the change was to that.
    view.current.particles?.show(
      check
        ? waitingInCheck(particlesOf(rootRef.current), checkIds.current)
        : [],
    );
    const shot = await view.current.shot({
      width: 1024,
      type: 'image/jpeg',
      quality: 0.82,
      boxes: true,
      ...(mark ? { pins: [mark] } : {}),
    });
    if (shot) sends.push(setup.send(shot, 'view.jpg', folder));
    if (check) {
      const whole = await view.current.shot({
        width: 896,
        type: 'image/jpeg',
        quality: 0.8,
        whole: true,
      });
      if (whole) sends.push(setup.send(whole, 'view2.jpg', folder));
      // Close up on what the change touched, from where they look.
      const near =
        closeUp.current &&
        (await view.current.shot({
          width: 896,
          type: 'image/jpeg',
          quality: 0.82,
          focus: closeUp.current,
          ruler: true,
        }));
      if (near) sends.push(setup.send(near, 'view3.jpg', folder));
    }
    // From the front and from the side with rulers, side by side, to read
    // heights, sides and depths off (one picture: a message has four).
    const flat = await frontAndSide(view.current);
    if (flat) sends.push(setup.send(flat, 'front.jpg', folder));
    view.current.particles?.start();
    await Promise.all(sends);
    return { folder, picked: selected };
  }
  /** A reply's 3D edit made here: its steps as one step to undo, the
      animation it plays. */
  async function makeEdit(e, m, prev, asked = '', pictures = []) {
    // Its previous change taken back first, while it's still the last step.
    if (e.undo && prev && past.current.at(-1)?.id === prev) undo();
    const words = String(m.text || e.summary || '')
      .replace(/\s+/g, ' ')
      .trim();
    const had = new Set(anims.current.map((c) => c.name));
    const tris = () => statsOf(rootRef.current).triangles;
    const trisBefore = tris();
    // Scene timeline keys with no timeline named go to the one open.
    const open = sceneTl.current?.timelineId;
    let steps =
      open && open !== MAIN
        ? (e.steps || []).map((st) =>
            st.op &&
            /^tl(Key|Del|Move|Ease|Cut|Set|Drop|Shift|Copy|Preset|Mark)$/.test(
              st.op.t,
            ) &&
            st.op.tl === undefined
              ? { ...st, op: { ...st.op, tl: open } }
              : st,
          )
        : e.steps;
    // What Add › Make with code asked for, kept on what's built for it.
    const madeFor = /^Make with code:\s*/i.test(asked || '')
      ? asked.replace(/^Make with code:\s*/i, '').trim()
      : '';
    if (madeFor)
      steps = (steps || []).map((st) =>
        st.code?.do === 'build' && !st.code.part
          ? { ...st, code: { ...st.code, ask: madeFor } }
          : st,
      );
    const partsBefore = new Set();
    rootRef.current?.traverse(
      (o) => o.userData?.fid && partsBefore.add(o.userData.fid),
    );
    // A concept pinned, changed or taken off goes in the same step (so a
    // check follows, with its review); it's read once the step is made.
    const concept1 = e.reference ? conceptStep(e.reference, pictures) : null;
    if (concept1?.op) steps = [...(steps || []), { op: concept1.op }];
    const got = steps?.length
      ? await makeSteps(
          steps,
          `Agent: ${short(e.summary || words || 'changes', 40)}`,
        )
      : { step: null, notes: [] };
    const clips = anims.current.map((c) => c.name).filter((n) => !had.has(n));
    const stepId = got.step ? past.current.at(-1)?.id : null;
    // How the editor shows it: a view mode, parts alone, the camera on one,
    // the skeleton, the budget Stats measures against.
    const v = typeof e.view === 'string' ? { mode: e.view } : e.view || {};
    if (VIEW_MODES[v.mode]) setViewMode(v.mode);
    // A side to look from, flat or in perspective (precise.js).
    if (SIDES[v.from] || typeof v.ortho === 'boolean')
      toView({
        side: SIDES[v.from] ? v.from : null,
        ortho: v.ortho,
        now: true,
      });
    if (v.isolate === 'none') setIsolate(false);
    else if (Array.isArray(v.isolate)) {
      const ids = v.isolate.filter((id) => byId(rootRef.current, id));
      if (ids.length) {
        setSelected(ids);
        setIsolate(true);
      }
    }
    if (v.focus)
      view.current?.frame(
        v.focus === 'all' ? null : byId(rootRef.current, v.focus),
      );
    else if (got.step && view.current) {
      // Something new past the view's edges (words over a model, a plant
      // beside it): all of it in view, as when it's added by hand.
      const cam = view.current.camera;
      cam.updateMatrixWorld();
      const out = (b) =>
        [b.min.x, b.max.x].some((x) =>
          [b.min.y, b.max.y].some((y) =>
            [b.min.z, b.max.z].some((z) => {
              const p = new Vector3(x, y, z).project(cam);
              return Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1;
            }),
          ),
        );
      const added = [...new Set(got.step.ids || [])]
        .filter((id) => !partsBefore.has(id))
        .map((id) => byId(rootRef.current, id))
        .filter(Boolean);
      if (added.some((o) => !worldBox(o).isEmpty() && out(worldBox(o))))
        view.current.frame(null);
    }
    if (typeof v.bones === 'boolean') setShowBones(v.bones);
    if (v.budget) setBudget(v.budget);
    // The Timeline as asked, else on the clip its keys or tools changed.
    const tl = e.timeline || {};
    const touched = [...(e.steps || [])]
      .reverse()
      .map(
        (st) =>
          st.op &&
          [
            'clipNew',
            'key',
            'keyPose',
            'keyDel',
            'keyMove',
            'keyEase',
            'clipLength',
            'clipKeys',
            'clipSpeed',
            'clipLoop',
            'clipInPlace',
          ].includes(st.op.t) &&
          (st.op.clip || st.op.name),
      )
      .find(Boolean);
    const made = anims.current.find((c) => !had.has(c.name));
    const clipTo = tl.clip
      ? anims.current.find(
          (c) => c.name.toLowerCase() === tl.clip.toLowerCase(),
        )?.name
      : touched || made?.name;
    // The Timeline's Scene as asked, or as its keys changed.
    const sceneKeyed = (e.steps || []).some((st) =>
      /^tl[A-Z]/.test(st.op?.t || ''),
    );
    if (tl.open === false) setTimeline(false);
    else if (tl.scene || (sceneKeyed && !tl.clip)) {
      setTimeline(true);
      setTlScene(true);
      playClip(null);
      // On the timeline it named or keyed last (one it added, by its name).
      const which =
        tl.timeline ||
        [...(e.steps || [])]
          .reverse()
          .map(
            (st) =>
              st.op &&
              (st.op.t === 'tlAdd'
                ? st.op.name
                : /^tl[A-Z]/.test(st.op.t)
                  ? st.op.tl
                  : null),
          )
          .find(Boolean);
      setSceneAsk({ time: tl.time, playing: tl.playing, timeline: which });
    } else if (clipTo && (tl.open || tl.clip || touched || made))
      openTimeline(clipTo, { play: !!tl.playing });
    if (typeof tl.time === 'number') {
      view.current?.seekClip(tl.time);
      setClipTime(tl.time);
    }
    if (typeof tl.playing === 'boolean') {
      view.current?.pauseClip(!tl.playing);
      setClipPaused(!tl.playing);
    }
    if (tl.speed) setSpeedState(tl.speed);
    // The agent may name a role ("walk") for the clip that plays it.
    if (e.play)
      playClip(
        rolesOf(
          anims.current.map((c) => c.name),
          rootRef.current?.userData.fil?.roles,
        )[e.play.toLowerCase()] || e.play,
      );
    // A file it was asked for, downloaded once the changes are in; a
    // change of detail says the count it came to.
    const facts = [...(got.facts || [])];
    // What it touched, measured (sizes, what each rests on, what's worn
    // beside the body), and framed for a close look when it checks.
    const r = rootRef.current;
    // A pose moves what's worn on the bones (a sword turned with the wrist):
    // measured too, or a turn that lays a blade along the forearm passes
    // unseen.
    const worn = [];
    if (got.step?.pose && r)
      r.traverse((o) => {
        if (!o.userData?.fid || o.isBone || !o.parent?.isBone) return;
        worn.push(o.userData.fid);
      });
    const ids = [...new Set([...(got.step?.ids || []), ...worn])].filter((id) =>
      byId(r, id),
    );
    checkIds.current = ids;
    if (got.step && r) {
      try {
        facts.push(
          ...changeFacts(r, ids, {
            pupils: () => eyesOf(r, bodyPartsOf(r).head),
          }),
        );
      } catch {
        // Measuring is a help to the check, never in its way.
      }
      const near = new Box3();
      for (const id of ids.slice(0, 40)) {
        const o = byId(r, id);
        // A change to the whole model (a look, a pose) frames nothing.
        if (o && o.parent && !o.isBone) near.union(worldBox(o));
      }
      for (const g of got.regions || [])
        near.union(
          new Box3(
            new Vector3(g[0], g[1], g[2]),
            new Vector3(g[3], g[4], g[5]),
          ),
        );
      const all = worldBox(r);
      // Close up only on what's well inside the whole: else the whole view says it.
      closeUp.current =
        !near.isEmpty() &&
        !all.isEmpty() &&
        near.getSize(new Vector3()).length() <
          all.getSize(new Vector3()).length() * 0.7
          ? near
          : null;
    } else closeUp.current = null;
    if (
      got.step &&
      e.steps.some((s) => s.op?.t === 'simplify' || s.op?.t === 'subdivide')
    )
      facts.push(
        `the model has ${tris().toLocaleString('en-US')} triangles now (it had ${trisBefore.toLocaleString('en-US')})`,
      );
    // Behind the canvas, what's for a person at their screen waits for them.
    if (behind && (e.export || e.code)) {
      facts.push(
        `the editor is closed, so ${[e.export && 'the export', e.code && 'the code'].filter(Boolean).join(' and ')} didn’t happen: ask for it again once they open it`,
      );
      e = { ...e, export: null, code: null };
    }
    // Every clip reviewed in the check after.
    if (e.reviewClips) {
      clipsAsk.current = true;
      facts.push(
        anims.current.length
          ? `the check shows every clip${anims.current.length > REVIEW_CLIPS_MOST ? ` (the first ${REVIEW_CLIPS_MOST})` : ''} at five moments, with what's wrong in each`
          : 'it has no clips to review',
      );
    }
    // A concept pinned (or off), its review in the check after.
    if (concept1)
      facts.push(concept1.src ? await conceptRead(concept1) : concept1.fact);
    // Is it ready to print: checked, marked on the model, said.
    if (e.printCheck) {
      setPrinting((p) => ({ ...p, reveal: p.reveal + 1 }));
      const out = await checkPrint(e.printCheck);
      setPrinting((p) => ({ ...p, reveal: p.reveal + 1 }));
      facts.push(
        out
          ? `the printing check at ${out.height} mm on ${out.printer}: ${printWords(out)}${out.ok ? '' : '; each is marked on the model in Part › Printing'}`
          : 'the printing check didn’t work',
      );
    }
    if (e.export) {
      const out = await doExport(e.export.preset, e.export.height, {
        merged: !!e.export.merged,
      });
      facts.push(
        out
          ? `downloaded ${out.filename} (${mbOf(out.bytes)})${out.vrm ? `: a VRM 1.0 avatar in a T-pose, ${out.vrm.height} m tall${out.vrm.scaled ? ' (made a person’s height)' : ''}, ${out.vrm.bones} humanoid bones, ${out.vrm.expressions.length ? `expressions ${out.vrm.expressions.join(', ')}` : 'no expressions (no blend shapes named as one)'}${out.vrm.swings?.length ? `, ${out.vrm.swings.join(', ')} swinging as VRM spring bones` : ''}` : ''}`
          : 'the export didn’t work',
      );
    }
    // Its code: added to a React app here, downloaded, or copied.
    if (e.code) {
      const c = e.code;
      if (c.site) {
        const list = setup.sites || [];
        const want = c.site.toLowerCase();
        const site =
          list.find((x) => x.name.toLowerCase() === want) ||
          list.find((x) => x.name.toLowerCase().includes(want));
        const out = site ? await codeToSite(site.id, c.part || null) : null;
        facts.push(
          !site
            ? `there’s no React app called ${c.site} on this canvas${list.length ? ` (there’s ${list.map((x) => x.name).join(', ')})` : ''}`
            : out?.updated
              ? `updated ${out.component} in ${out.site} as the scene is now${out.newModel ? `, with a new copy of its model (${out.file})` : ', its copy of the model as it was'}: wherever its pages show <${out.component} />, they show this`
              : out?.component
                ? `added ${out.component} to ${out.site}, with a copy of its model in the library for it (${out.file}): it’s a component they put on one of its pages as <${out.component} />`
                : 'it wasn’t added: it didn’t work',
        );
      } else if (c.download) {
        const out = await downloadCode(c.as, c.part || null);
        facts.push(
          out
            ? `downloaded ${out.filename} (${mbOf(out.bytes)})`
            : 'the code download didn’t work',
        );
      } else {
        if (c.as === 'full') c.as = 'prompt';
        const out = await copyCode(c.as, c.part || null);
        facts.push(
          out
            ? `copied the ${CODE_SAY[c.as]} (${out.chars.toLocaleString('en-US')} characters), and its model is ${out.model}, downloaded beside it${c.as === 'framer' ? `: in Framer they make a code file (Assets › Code › Create Code File), paste over its code, put the component on a page${out.model.startsWith('http') ? '' : ` and pick ${out.model} in its Model control`}` : ''}`
            : 'it wasn’t copied yet: the editor shows them a Copy button to press',
        );
      }
    }
    // A camera looked through ('' to stop), then renders onto the canvas.
    if (typeof e.through === 'string') {
      const c = e.through && findCamera(camerasOf(rootRef.current), e.through);
      lookThrough(c ? c.id : null);
    }
    for (const spec of (e.render || []).slice(0, 3)) {
      const out = await renderOut(spec);
      const edit =
        out && spec.to === 'edit'
          ? ` with a video edit of it beside it${out.shots > 1 ? `, cut into ${out.shots} shots at its camera cuts` : ''}`
          : '';
      facts.push(
        out
          ? `added ${out.name} to the canvas${edit} (${out.width} × ${out.height}, ${mbOf(out.bytes)}${out.width < out.wanted[0] ? `; it was asked for at ${out.wanted[0]} × ${out.wanted[1]} and made smaller to fit the plan’s files` : ''})`
          : `the ${spec.kind} render didn’t work`,
      );
    }
    // (Asked for a review or a check with nothing changed: a check still follows, to show it.)
    return {
      ...got,
      facts,
      stepId,
      clips,
      review: !!(e.reviewClips || e.printCheck),
    };
  }
  /** The model as Sonnet reads it for ideas of what to ask: its name, its
      parts and a picture of all of it (a base64 JPEG). */
  async function look() {
    toBase();
    const r = rootRef.current;
    if (!r || !view.current) throw new Error('The model isn’t open.');
    const more = {
      animations: anims.current.map((c) => c.name).slice(0, 40),
      rigged: hasSkeleton(r),
    };
    let scene = JSON.stringify({ ...summarize(r, { most: 80 }), ...more });
    if (scene.length > 60000)
      scene = JSON.stringify({ ...summarize(r, { most: 20 }), ...more });
    const shot = await view.current.shot({
      width: 768,
      type: 'image/jpeg',
      quality: 0.8,
      whole: true,
    });
    const image =
      shot &&
      (await new Promise((ok) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result).split(',')[1] || null);
        fr.onerror = () => ok(null);
        fr.readAsDataURL(shot);
      }));
    return {
      name: asset.name?.replace(/\.glb$/i, '') || 'Model',
      scene,
      image,
    };
  }
  const agent = useModel3dAgent({
    a: setup.agent || null,
    snapshot,
    look,
    make: makeEdit,
    toast,
    paused: !!viewing || !!loading,
    runOf: (key) => runs.find((r) => r.key === key),
  });
  // A request's replies and checks save once, when they're done.
  live.current.agentBusy =
    agent.sending ||
    agent.waiting ||
    [...agent.recs.values()].some((r) => r.making);
  // Its paid runs land here too: it stays till they have.
  const agentGoing =
    agent.working ||
    runs.some((r) => r.status !== 'done' && r.status !== 'failed');
  live.current.agentWorking = agentGoing;
  live.current.agentMade = agent.madeForSave;
  live.current.agentSaved = agent.madeSaved;
  useEffect(() => {
    const told = setup.agent?.onWork;
    told?.(agentGoing);
    return () => told?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentGoing]);
  // The request over and saved: the node says what came of it; behind the
  // canvas, the editor lets go of its model and its WebGL context.
  const runOver = agent.runOver && !agentGoing && !loading;
  const overRef = useRef(null);
  overRef.current = runOver ? agent.endRun : null;
  useEffect(() => {
    if (!runOver) return;
    let off = false;
    const t = setTimeout(async () => {
      let saved = await autosave.flush({ force: true });
      for (let i = 0; !saved && !off && i < 6; i++) {
        await new Promise((ok) => setTimeout(ok, 1500));
        saved = await autosave.flush({ force: true });
      }
      if (off) return;
      const out = await agent.endRun({
        file: currentRef.current?.id || null,
        saved: !!saved,
      });
      setupRef.current.agent?.ended?.(out);
    }, 900);
    return () => {
      off = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runOver]);
  // Put away with it just over: said now.
  useEffect(
    () => () => overRef.current?.({ file: currentRef.current?.id || null }),
    [],
  );
  // A model that can't open behind the canvas says so, rather than wait.
  useEffect(() => {
    if (!behind || !loading?.error) return;
    Promise.resolve(
      agent.endRun({ state: 'failed', error: loading.error }),
    ).then((out) => setupRef.current.agent?.ended?.(out));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [behind, loading?.error]);
  /** A run a reply proposed, started from its card: its key. */
  const offerRun = (o) => {
    if (o.key) return o.key;
    const key = uid();
    const { skipped, key: _k, ...spec } = o;
    startRun({ ...spec, key });
    return key;
  };
  const undoStep = (stepId) => {
    // Its step undone, with what came after it. (One on its way into a version
    // can't be yet.)
    for (
      let n = past.current.length;
      n && past.current.some((s) => s.id === stepId);
      n = past.current.length
    ) {
      undo();
      if (past.current.length === n) break;
    }
  };

  /* Versions: one opened shows instead of the scene until put back. */
  const working = useRef(null);
  async function viewVersion(v) {
    if (!v) return backToCurrent();
    try {
      const a = await setup.assetOf(v.assetId);
      if (!a?.url) throw new Error('That version couldn’t be opened.');
      const got = await loadScene(a.url);
      setTitle(got.root, asset.name?.replace(/\.glb$/i, ''));
      if (!working.current) working.current = rootRef.current;
      view.current.setModel(got.root);
      setViewing({
        row: v,
        root: got.root,
        animations: got.animations,
        url: a.url,
      });
      setSelected([]);
    } catch (e) {
      toast(e?.message || 'That version couldn’t be opened.', { bad: true });
    }
  }
  function backToCurrent() {
    if (working.current) view.current.setModel(working.current);
    working.current = null;
    setViewing(null);
  }
  async function restore() {
    const v = viewing;
    if (!v) return;
    setSaving(true);
    try {
      const out = await setup.save({
        asset: current,
        nodeId: nodeId.current,
        restore: v.row.assetId,
        note: `Restored from ${versionWhen(v.row.at)}`,
      });
      if (!out?.asset) throw new Error('That version couldn’t be restored.');
      // The version shown is the scene now, with a fresh history.
      rootRef.current = v.root;
      anims.current = motionsFromFile(v.root, v.animations);
      working.current = null;
      past.current = [];
      future.current = [];
      undoneSaved.current = [];
      savedAtRef.current = 0;
      setSavedAt(0);
      currentRef.current = out.asset;
      setCurrent(out.asset);
      setViewing(null);
      setHistRev((n) => n + 1);
      onSaved?.(out.asset, v.url);
      bump();
      toast(`Restored the version from ${versionWhen(v.row.at)}`, {
        quiet: true,
      });
    } catch (e) {
      toast(e?.message || 'That version couldn’t be restored.', { bad: true });
    } finally {
      setSaving(false);
    }
  }

  const loadHistory = useCallback(
    () => setup.history.load(current),
    [current?.id],
  );
  const moreHistory = useCallback((row) => setup.history.more(row), []);
  const triangles = useMemo(() => {
    let n = 0;
    shownRoot?.traverseVisible((o) => {
      if (o.isMesh)
        n +=
          ((o.geometry.index
            ? o.geometry.index.count
            : o.geometry.attributes.position.count) /
            3) *
          (o.isInstancedMesh ? o.count : 1);
    });
    return Math.round(n);
  }, [shownRoot, rev]);
  // What swings (springs.js) found again after any change, at rest.
  useEffect(() => {
    view.current?.swing?.reset();
    view.current?.partMotions?.reset();
  }, [root, rev]);
  const skinned = useMemo(() => {
    let s = false;
    root?.traverse((o) => (s ||= !!o.isSkinnedMesh));
    return s;
  }, [root, rev]);
  const library = (setup.library || []).filter(
    (a) => a.kind === '3d' && !a.archived && a.id !== asset.id,
  );
  const { openMenu } = useUI();
  /** The view bar's views: a side to look from, perspective or orthographic. */
  const viewsMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        ...Object.entries(SIDES).map(([s, x]) => ({
          v: s,
          label: x.label,
          kbd: x.key,
          on: viewSide.side === s,
        })),
        { sep: true },
        { v: 'persp', label: 'Perspective', on: !viewSide.ortho },
        { v: 'ortho', label: 'Orthographic', kbd: '5', on: viewSide.ortho },
      ],
      (v) =>
        v === 'persp' || v === 'ortho'
          ? toView({ ortho: v === 'ortho' })
          : toView({ side: v }),
    );

  /* Gear made for this character on the canvas (setup.gear: the 3D nodes
     a split made, server/gearPlan.js), put on its bones (equip.js). */
  const [gearShut, setGearShut] = useState(false);
  const [equipping, setEquipping] = useState(false);
  const gearOn = (r) => {
    const on = new Set();
    r?.traverse(
      (o) => o.userData?.gear?.asset && on.add(o.userData.gear.asset),
    );
    return on;
  };
  // Each piece made so far, by its model's name in the library.
  function gearMade() {
    return (setup.gear || []).flatMap((g) => {
      const a = g.assetId && library.find((x) => x.id === g.assetId);
      return a ? [{ ...g, model: a.name.replace(/\.glb$/i, '') }] : [];
    });
  }
  const gearLeft =
    skinned && !viewing
      ? gearMade().filter((g) => !gearOn(root).has(g.assetId))
      : [];
  const gearWaiting = (setup.gear || []).length - gearMade().length;
  async function equipGear(list = gearLeft) {
    if (!list.length || equipping) return;
    setEquipping(true);
    try {
      const steps = list.map((g) => ({
        op: {
          t: 'equip',
          model: g.assetId,
          name: g.name,
          kind: g.kind,
          slot: g.slot,
          size: g.size,
          grip: g.grip,
          aim: g.aim,
        },
      }));
      const { step, notes, facts } = await makeSteps(
        steps,
        list.length === 1 ? `Equip ${list[0].name}` : 'Equip gear',
      );
      if (notes.length) toast(notes[0], { bad: true });
      if (step?.count)
        toast(
          facts.length === 1
            ? facts[0]
            : `Equipped ${facts.length} pieces: ${list.map((g) => g.name).join(', ')}`,
          { quiet: true },
        );
    } finally {
      setEquipping(false);
    }
  }

  /* Each motion's overlaps (overlaps.js): where it goes through itself or
     the floor, measured with the model at rest, one motion at a time in
     the background while the Motion tab is open, and for the agent. Kept by
     clip for this version of the scene (`rev`). */
  const [overlaps, setOverlaps] = useState({});
  const checked = useRef(new Map());
  const bodyAt = useRef(null);
  const overlapsOf = useCallback(
    async (clip) => {
      const r = rootRef.current;
      const was = checked.current.get(clip);
      if (was?.rev === rev) return was.list;
      if (!r || !view.current) return [];
      const list = await view.current.atRest(() => {
        if (bodyAt.current?.rev !== rev || bodyAt.current.root !== r)
          bodyAt.current = { rev, root: r, body: bodyOf(r) };
        return clipOverlaps(r, clip, { body: bodyAt.current.body });
      });
      checked.current.set(clip, { rev, list });
      return list;
    },
    [rev],
  );
  useEffect(() => {
    if (side !== 'motion' || !skinned || viewing || loading) return;
    let stop = false;
    (async () => {
      const next = {};
      for (const c of anims.current.slice(0, 40)) {
        await new Promise((ok) => setTimeout(ok, 30));
        if (stop) return;
        next[c.name] = await overlapsOf(c);
      }
      if (!stop) setOverlaps(next);
    })();
    return () => {
      stop = true;
    };
  }, [side, rev, skinned, viewing, loading, overlapsOf]);

  /* Export: the model as a file for the web, a game engine, AR or a 3D
     printer (exports.js), made from the scene as it is now. */
  const [exporting, setExporting] = useState(null);
  async function doExport(preset, height, { merged = false } = {}) {
    toBase();
    const r = rootRef.current;
    if (!r || !EXPORTS[preset]) return null;
    settle();
    setExporting(preset);
    try {
      const { blob, filename, vrm } = await exportFor(preset, {
        root: r,
        animations: anims.current,
        name: asset.name || 'Model',
        height,
        merged,
        facing: facingOf(r),
        atRest: (fn) => view.current.atRest(fn),
      });
      download(blob, filename);
      toast(
        `Downloaded ${filename} · ${mbOf(blob.size)}${vrm?.scaled ? ` · ${vrm.height} m tall` : ''}`,
        { quiet: true },
      );
      return { filename, bytes: blob.size, ...(vrm ? { vrm } : {}) };
    } catch (e) {
      toast(e?.message || 'That export didn’t work. Try again.', { bad: true });
      return null;
    } finally {
      setExporting(null);
    }
  }
  /* The concept (concept.js, Part › Concept, the agent's reference): the
     picture it should look like, pinned in the file's extras, read once
     it's pinned. Its review (the model beside each of its views, from the
     same side) goes with every message to the agent and shows on Compare;
     the view's corner shows the concept from the side they look from. */
  const conceptData = useRef(null);
  const conceptFor = useRef(null);
  const [concept, setConcept] = useState(null);
  const reference = rootRef.current?.userData?.fil?.reference || null;
  const conceptLoad = useRef(null);
  /** The concept at `src` read (once at a time: a load under way is shared). */
  function loadConcept(src, name) {
    if (conceptLoad.current?.src === src) return conceptLoad.current.promise;
    const promise = readConceptNow(src, name);
    conceptLoad.current = { src, promise };
    promise.finally(
      () =>
        conceptLoad.current?.promise === promise &&
        (conceptLoad.current = null),
    );
    return promise;
  }
  async function readConceptNow(src, name) {
    conceptFor.current = src;
    conceptData.current = null;
    setConcept(
      (c) => (
        c?.review?.url && URL.revokeObjectURL(c.review.url),
        { src, name, loading: true, views: [], review: null }
      ),
    );
    try {
      const url = await fileSource(src);
      if (!url)
        throw new Error('The concept picture isn’t in the library any more.');
      const data = await readConcept(url);
      if (conceptFor.current !== src) return null;
      conceptData.current = { src, name, data, cuts: conceptCuts(data) };
      setConcept({
        src,
        name,
        loading: false,
        plain: data.plain,
        views: data.views.map((v) => v.side || v.name),
        review: null,
      });
      return data;
    } catch (e) {
      if (conceptFor.current !== src) return null;
      setConcept({
        src,
        name,
        loading: false,
        error: e?.message || 'The concept picture couldn’t be read.',
        views: [],
        review: null,
      });
      return null;
    }
  }
  useEffect(() => {
    const src = reference?.src || null;
    if (!src) {
      conceptFor.current = null;
      conceptData.current = null;
      setConcept(
        (c) => (c?.review?.url && URL.revokeObjectURL(c.review.url), null),
      );
    } else if (conceptFor.current !== src) loadConcept(src, reference.name);
    else if (concept && concept.name !== reference.name)
      setConcept((c) => c && { ...c, name: reference.name });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference?.src, reference?.name, root]);
  /** The model beside its concept now (reviewOf), at rest; shown in Part ›
      Concept too. Null with no concept or nothing drawn. */
  async function reviewConcept() {
    const c = conceptData.current;
    const r = rootRef.current;
    if (!c || !r || !view.current) return null;
    let body = false;
    r.traverse((o) => (body ||= !!o.isBone));
    const out = await view.current.atRest(() => reviewOf(r, c.data, { body }));
    if (!out || conceptData.current !== c) return out;
    c.cuts = conceptCuts(c.data);
    const url = URL.createObjectURL(out.blob);
    setConcept(
      (x) => (
        x?.review?.url && URL.revokeObjectURL(x.review.url),
        x && {
          ...x,
          views: c.data.views.map((v) => v.side || v.name),
          review: {
            url,
            lines: out.lines,
            views: out.views,
            at: revRef.current,
          },
        }
      ),
    );
    return out;
  }
  const [comparing, setComparing] = useState(false);
  async function compareConcept() {
    setComparing(true);
    try {
      if (!(await reviewConcept()))
        toast('Nothing on the model to compare yet.', { quiet: true });
    } catch (e) {
      toast(e?.message || 'The comparison didn’t work.', { bad: true });
    } finally {
      setComparing(false);
    }
  }
  /** A concept pinned from a picture (`src`, a library file's ref). */
  function pinConcept(src, name, corner) {
    run(
      [
        {
          t: 'reference',
          ref: { src, name, ...(corner === false ? { corner: false } : {}) },
        },
      ],
      'Pin concept',
    );
    return loadConcept(src, name);
  }
  /** The agent's reference op as a scene op: `picture` 'attached' (the
      first picture sent with the message: `pictures`, library ids), a
      library picture's name, or 'none'; `corner` shows or hides it in the
      view. { op, src, name } for a picture to read after, else { op, fact }
      or { fact } alone. */
  function conceptStep({ picture, corner }, pictures = []) {
    const was = rootRef.current?.userData.fil?.reference || null;
    if (picture === 'none')
      return was
        ? { op: { t: 'reference', ref: null }, fact: 'took the concept off' }
        : { fact: 'there was no concept to take off' };
    if (!picture) {
      if (!was) return { fact: 'there’s no concept to show: pin one first' };
      return {
        op: { t: 'reference', ref: { ...was, corner } },
        fact: `the concept ${corner ? 'shows' : 'no longer shows'} in the corner of their view`,
      };
    }
    let src, name;
    try {
      if (picture === 'attached') {
        const id = pictures[0];
        if (!id)
          return {
            fact: 'no picture came with their message, so no concept was pinned: ask them to attach it',
          };
        src = videoRef(id);
        name =
          (setup.library || []).find((x) => x.id === id)?.name || 'Concept';
      } else ({ src, name } = imageNamed(picture));
    } catch (err) {
      return { fact: err.message };
    }
    return {
      op: {
        t: 'reference',
        ref: { src, name, ...(corner === false ? { corner: false } : {}) },
      },
      src,
      name,
    };
  }
  /** A concept the agent pinned, read: what was found, for its check. */
  async function conceptRead({ src, name }) {
    const data =
      conceptData.current?.src === src
        ? conceptData.current.data
        : await loadConcept(src, name);
    if (!data) return `${name} couldn’t be read as a concept`;
    // (Which side a profile is, the model's outline says at the check.)
    const names = data.views.map((v) =>
      v.name === 'right' || v.name === 'left' ? 'a side' : VIEW_LABELS[v.name],
    );
    return `pinned ${name} as its concept: ${data.plain ? `${names.length === 1 ? 'one view' : `${names.length} views`} found (${names.join(', ')})` : 'it has no plain background, so it’s one view, compared by eye'}; every check now shows the model beside it`;
  }
  // The concept's view from the side they look from, in the view's corner.
  const [cornerSide, setCornerSide] = useState('front');
  const cornerOn =
    !!concept &&
    !concept.loading &&
    !concept.error &&
    reference?.corner !== false &&
    !previewOn &&
    !viewing;
  useEffect(() => {
    if (!cornerOn) return undefined;
    let forward = null;
    const tick = () => {
      const v = view.current?.getView?.();
      const r = rootRef.current;
      if (!v || !r) return;
      forward ||= forwardOf(r);
      const d = new Vector3(
        v.position[0] - v.target[0],
        0,
        v.position[2] - v.target[2],
      );
      if (d.lengthSq() < 1e-9) return;
      d.normalize();
      const left = new Vector3().crossVectors(new Vector3(0, 1, 0), forward);
      const f = d.dot(forward);
      setCornerSide(
        f > Math.SQRT1_2
          ? 'front'
          : f < -Math.SQRT1_2
            ? 'back'
            : d.dot(left) > 0
              ? 'left'
              : 'right',
      );
    };
    tick();
    const t = setInterval(tick, 300);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cornerOn, root, rev]);
  const cornerCut = (() => {
    const cuts = cornerOn ? conceptData.current?.cuts : null;
    if (!cuts) return null;
    const other = {
      left: 'right',
      right: 'left',
      back: 'front',
      front: 'back',
    }[cornerSide];
    if (cuts[cornerSide]) return { side: cornerSide, src: cuts[cornerSide] };
    // A side it doesn't have: the opposite side's, mirrored, for a profile.
    if ((cornerSide === 'left' || cornerSide === 'right') && cuts[other])
      return { side: cornerSide, src: cuts[other], flip: true };
    return cuts.front ? { side: 'front', src: cuts.front } : null;
  })();

  /* Every clip played and looked at (clipReview.js, Motion › Review, the
     agent's review_clips): each clip (the first six) held at five moments,
     drawn from one fixed camera three-quarters in front of it, framed on
     every moment of every clip so it never moves, the concept's front
     beside them; overlaps and stretch measured in each, and the frames
     near them outlined. The agent's check after a new motion, or after it
     asks, carries the picture (clips.jpg) and what's wrong. */
  const [clipsReview, setClipsReview] = useState(null);
  const [reviewingClips, setReviewingClips] = useState(false);
  const clipsAsk = useRef(false);
  async function reviewClips() {
    const r = rootRef.current;
    const v = view.current;
    if (!r || !v || !anims.current.length) return null;
    const clips = anims.current.slice(0, REVIEW_CLIPS_MOST);
    const was = playingRef.current;
    const up = new Vector3(0, 1, 0);
    const forward = forwardOf(r);
    const left = new Vector3().crossVectors(up, forward);
    const dir = forward
      .clone()
      .multiplyScalar(0.87)
      .addScaledVector(left, 0.5)
      .addScaledVector(up, 0.22)
      .toArray();
    let rigged = false;
    r.traverse((o) => (rigged ||= !!o.isBone));
    const edges = rigged ? await v.atRest(() => stretchEdges(r)) : [];
    // One box for every moment of every clip: its skeleton's reach, round
    // the model as it stands.
    const box = await v.atRest(() => worldBox(r).clone());
    const tall = box.getSize(new Vector3()).y || 1;
    const bones = [];
    r.traverse((o) => o.isBone && bones.push(o));
    const at = new Vector3();
    try {
      for (const clip of clips) {
        v.playClip(clip);
        v.pauseClip(true);
        for (const share of REVIEW_AT) {
          v.seekClip(clip.duration * share);
          r.updateMatrixWorld(true);
          for (const b of bones) box.expandByPoint(b.getWorldPosition(at));
        }
      }
      box.expandByScalar(tall * 0.06);
      const rows = [];
      for (const clip of clips) {
        const overlaps = (
          rigged ? await overlapsOf(clip).catch(() => []) : []
        ).slice(0, SAY_MOST);
        const stretch = edges.length
          ? await v.atRest(() => clipStretch(r, clip, { edges }))
          : [];
        v.playClip(clip);
        v.pauseClip(true);
        const frames = [];
        for (const share of REVIEW_AT) {
          const t = clip.duration * share;
          v.seekClip(t);
          const shot = await v.shot({
            width: 432,
            height: 432,
            type: 'image/jpeg',
            quality: 0.86,
            whole: true,
            box,
            dir,
            background: '#7d7d7b',
          });
          frames.push({
            t,
            img: shot ? await createImageBitmap(shot) : null,
            marked: frameMarked(t, clip.duration, { overlaps, stretch }),
          });
        }
        const lines = [
          ...overlaps.map(overlapWords),
          ...stretch.map(stretchWords),
        ];
        rows.push({
          name: clip.name,
          seconds: clip.duration,
          frames,
          issues: lines.length,
          lines,
        });
      }
      // The concept from the side the camera's on (its front), if there's one.
      let concept = null;
      const cut = conceptData.current?.cuts?.front;
      if (cut) {
        concept = new Image();
        concept.src = cut;
        await concept.decode().catch(() => (concept = null));
      }
      const blob = await clipSheet(rows, concept, { label: 'Concept · front' });
      const out = {
        blob,
        rows: rows.map(({ name, seconds, lines }) => ({
          name,
          seconds: Math.round(seconds * 100) / 100,
          lines,
        })),
        more: Math.max(0, anims.current.length - clips.length),
        concept: !!concept,
      };
      setClipsReview(
        (x) => (
          x?.url && URL.revokeObjectURL(x.url),
          { ...out, url: URL.createObjectURL(blob), at: revRef.current }
        ),
      );
      return out;
    } finally {
      playClip(was);
    }
  }
  async function reviewClipsNow() {
    setReviewingClips(true);
    try {
      if (!(await reviewClips()))
        toast('It has no clips to review.', { quiet: true });
    } catch (e) {
      toast(e?.message || 'The review didn’t work.', { bad: true });
    } finally {
      setReviewingClips(false);
    }
  }

  /* Printing (printCheck.js, Part › Printing): is it ready to print, at
     the height and on the printer picked? What it found is marked on the
     model while it's as it was checked; any change to it after makes the
     check old and takes its marks away. */
  const [printing, setPrinting] = useState({
    height: 100,
    printer: 'filament',
    busy: false,
    result: null,
    at: -1,
    of: null,
    shown: true,
    reveal: 0,
  });
  const revRef = useRef(rev);
  revRef.current = rev;
  const printFresh =
    !!printing.result && printing.at === rev && printing.of === root;
  async function checkPrint({
    height = printing.height,
    printer = printing.printer,
  } = {}) {
    const r = rootRef.current;
    if (!r || !view.current) return null;
    toBase();
    settle();
    setPrinting((p) => ({ ...p, height, printer, busy: true }));
    // (What settling changed, drawn first: the check is of the model after it.)
    await new Promise((ok) => setTimeout(ok, 0));
    const at = revRef.current;
    try {
      const partOf = (m) => {
        for (let o = m; o; o = o.parent)
          if (o.userData?.fid) return displayName(o);
        return m.name || '';
      };
      const input = await view.current.atRest(() =>
        printInput(r, { nameOf: partOf }),
      );
      const result = await printCheck(input, { height, printer });
      setPrinting((p) => ({ ...p, busy: false, result, at, of: r }));
      return result;
    } catch (e) {
      setPrinting((p) => ({ ...p, busy: false }));
      toast(e?.message || 'The check didn’t work. Try again.', { bad: true });
      return null;
    }
  }
  // Its marks, while it's fresh and they're wanted.
  useEffect(() => {
    const v = view.current;
    if (!v?.setPrintMarks) return;
    const r = printing.result;
    if (!printFresh || !printing.shown || r.ok)
      return void v.setPrintMarks(null);
    v.setPrintMarks(
      {
        holes: r.holes.lines,
        flipped: r.flipped.tris,
        thin: r.thin.tris,
        floating: r.floating.tris,
      },
      Object.fromEntries(
        Object.entries(PRINT_KINDS).map(([k, x]) => [k, x.color]),
      ),
    );
    return () => v.setPrintMarks(null);
  }, [printFresh, printing.result, printing.shown]);
  // The Export menu's Check it first: the whole model's Part tab, Printing open.
  const checkPrintFirst = () => {
    setSelected([]);
    setSide('part');
    setPrinting((p) => ({ ...p, reveal: p.reveal + 1 }));
    // (Again once it's found something, so what it found is in view.)
    checkPrint().then(() =>
      setPrinting((p) => ({ ...p, reveal: p.reveal + 1 })),
    );
  };
  const print = {
    ...printing,
    fresh: printFresh,
    exporting,
    setHeight: (height) => setPrinting((p) => ({ ...p, height })),
    setPrinter: (printer) => setPrinting((p) => ({ ...p, printer })),
    setShown: (shown) => setPrinting((p) => ({ ...p, shown })),
    run: () => checkPrint(),
    download: () => doExport('print', printing.height),
  };
  const EXPORT_ICONS = {
    glb: 'cube',
    web: 'globe',
    game: 'puzzle',
    ar: 'smartphone',
    obj: 'archive',
  };
  // For a game engine: as it is, or merged into one mesh in the file alone.
  const exportItem = (k) =>
    k === 'game'
      ? {
          label: EXPORTS.game.label,
          sub: EXPORTS.game.note,
          icon: EXPORT_ICONS.game,
          items: [
            { v: 'game', label: 'As it is', sub: 'Its parts as they are' },
            {
              v: 'game:merged',
              label: 'Merged into one',
              sub: 'One mesh and one material, textures in one atlas',
            },
          ],
        }
      : {
          v: k,
          label: EXPORTS[k].label,
          sub: EXPORTS[k].note,
          icon: EXPORT_ICONS[k],
        };
  /* Pictures and videos as downloads (renderOut, to: 'download'), from the
     view or the camera looked through: a still at 4K; a video once around
     it (still, with the motion playing, if one is); its interactions played
     in turn; its scene timeline, through its own camera if it keys one. The
     Render tab has the rest of the settings. */
  const VIDEO_KINDS = [
    ['mp4', 'MP4'],
    ['gif', 'GIF'],
    ['webm', 'WebM, see-through'],
  ];
  /** An FBX in quads (`fbx:<preset>:quad`), on Tripo: a run that
      downloads when it's made, its price on the menu's choice the
      confirmation. (A plain FBX is made here: doExport('fbx').) */
  const saveFbx = (v) => {
    const [, preset, quad] = v.split(':');
    const why = whyNotRun('fbx', priceOf('fbx', [], { quad: !!quad }));
    if (why) return toast(why, { bad: true });
    startRun({ kind: 'fbx', part: null, preset, quad: !!quad });
  };
  const saveRender = (v) => {
    const [, what, format] = v.split(':');
    const camera = throughRef.current || null;
    const playing = playingRef.current;
    if (what === 'still')
      return renderOut({
        kind: 'still',
        camera: camera || 'view',
        frame: 'view',
        size: 'uhd',
        background: format,
        to: 'download',
      });
    const base = {
      kind: 'video',
      format,
      size: format === 'gif' ? 'm' : 'hd',
      frame: 'view',
      background: format === 'webm' ? 'none' : 'look',
      to: 'download',
    };
    if (what === 'play')
      return renderOut({
        ...base,
        camera: camera || 'view',
        interactions: true,
      });
    if (what === 'timeline')
      return renderOut({ ...base, camera: 'timeline', timeline: true });
    return renderOut({
      ...base,
      camera: camera || (playing ? 'view' : 'turntable'),
      clip: playing || null,
    });
  };
  /** The look's key light (its first sun casting shadows, else its first
      sun, else a sun added) turned to where its photographed sky's sun is,
      in that sun's colour, with shadows, so they fall as the photo's do: a
      look patch, or null when the sky has no sun. */
  function sunPatch() {
    const sun = view.current?.skySun();
    if (!sun) return null;
    const look = lookOf(rootRef.current);
    const key =
      look.lights.find((l) => l.kind === 'sun' && l.shadow && l.on) ||
      look.lights.find((l) => l.kind === 'sun');
    // (Not quite on the horizon: its shadows would reach past the floor.)
    const fields = {
      around: sun.around,
      height: Math.max(6, sun.height),
      color: sun.color,
      shadow: true,
      on: true,
    };
    return {
      light: key
        ? { id: key.id, ...fields }
        : { add: 'sun', name: 'Sun', strength: 2.5, ...fields },
      ...(look.floor.shadow || look.backdrop.kind !== 'none'
        ? {}
        : { floor: { shadow: true } }),
    };
  }
  /** A photographed sky of one's own: an .hdr or .exr panorama read here,
      kept in the library as Radiance files (2048 wide at most, and a 1024
      one for phones when that's smaller), and shown. */
  async function keepSky(file) {
    if (!/\.(hdr|exr)$/i.test(file.name))
      return toast('Choose an .hdr or .exr panorama.', { bad: true });
    if (!setup.keepFile)
      return toast('Skies can’t be kept here.', { bad: true });
    setSkyBusy(true);
    try {
      const { skyFiles } = await import('./skyFile.js');
      const { big, small } = await skyFiles(file);
      const name =
        file.name.replace(/\.(hdr|exr)$/i, '').slice(0, 80) || 'My sky';
      const base = name.replace(/[^\w.-]+/g, '-').slice(0, 60) || 'sky';
      const a = await setup.keepFile(
        new File([big], `${base}.hdr`, { type: 'image/vnd.radiance' }),
        { raw: true },
      );
      if (!a?.id)
        throw new Error('The sky couldn’t be kept in the library. Try again.');
      const b =
        small &&
        (await setup.keepFile(
          new File([small], `${base}-1k.hdr`, { type: 'image/vnd.radiance' }),
          { raw: true },
        ));
      run(
        [
          {
            t: 'look',
            patch: {
              photo: {
                src: videoRef(a.id),
                ...(b?.id ? { small: videoRef(b.id) } : {}),
                name,
              },
            },
          },
        ],
        `Sky: ${name}`,
      );
    } catch (e) {
      toast(e?.message || 'That sky couldn’t be read.', { bad: true });
    } finally {
      setSkyBusy(false);
    }
  }
  /* Code (Export › Code, codeExport.js): the scene, or one part of it,
     as three.js code that plays it on any site with its look, cameras,
     motions and interactions, from the source of Fil's own runtime
     (filScene.js): copied (a prompt for any AI agent, one HTML page, one
     React component), downloaded as a project with its model, or added to
     a React app on the canvas with a copy of its model in the library. A
     copy's model downloads beside the code, once a version. */
  const codeModelSaved = useRef('');
  /** What its code is made of: { r, part, name, data, parts, sources }. */
  async function codeOf(partId) {
    toBase();
    settle();
    const r = rootRef.current;
    if (!r) throw new Error('The model isn’t open yet.');
    const part = partId ? byId(r, partId) : null;
    if (partId && !part)
      throw new Error('That part isn’t in the scene any more.');
    const inPart = part
      ? (id) => {
          for (let x = byId(r, id); x; x = x.parent)
            if (x === part) return true;
          return false;
        }
      : null;
    const data = sceneData(r.userData.fil || {}, inPart);
    const parts = Object.fromEntries(
      sceneFacts(data).parts.map((p) => [
        p.id,
        byId(r, p.id) ? displayName(byId(r, p.id)) : p.id,
      ]),
    );
    const { SOURCES, TYPES } = await import('./codeSources.js');
    return {
      r,
      part,
      data,
      parts,
      sources: SOURCES,
      types: TYPES,
      name: part
        ? displayName(part)
        : asset.name?.replace(/\.glb$/i, '') || 'Model',
    };
  }
  /** The library videos code `data` shows (its parts' videos), each once:
      { id, ext, name (its file's name beside the code) }. */
  function codeVideos(data) {
    const out = [];
    for (const v of Object.values(data.videos || {})) {
      const id = videoAsset(v.src);
      if (!id || out.some((x) => x.id === id)) continue;
      const a = (setup.library || []).find((x) => x.id === id);
      const ext = a?.mime_type === 'video/webm' ? 'webm' : 'mp4';
      let base = slugOf(String(v.name || '').replace(/\.\w+$/, '')) || 'video';
      while (out.some((x) => x.name === `${base}.${ext}`)) base += '-2';
      out.push({ id, ext, name: `${base}.${ext}`, dir: 'videos' });
    }
    // And a photographed sky of its own, at both its sizes.
    const ph = data.look?.sky === 'photo' ? data.look.photo : null;
    for (const [src, end] of [
      [ph?.src, ''],
      [ph?.small, '-1k'],
    ]) {
      const id = videoAsset(src);
      if (!id || out.some((x) => x.id === id)) continue;
      let base = (slugOf(ph.name) || 'sky') + end;
      while (out.some((x) => x.name === `${base}.hdr`)) base += '-2';
      out.push({ id, ext: 'hdr', name: `${base}.hdr`, dir: 'skies' });
    }
    // And each web page's picture.
    for (const p of Object.values(data.webs || {})) {
      const id = webPicture(p);
      if (!id || out.some((x) => x.id === id)) continue;
      let base = slugOf(p.title || new URL(p.url).hostname) || 'page';
      while (out.some((x) => x.name === `${base}.jpg`)) base += '-2';
      out.push({ id, ext: 'jpg', name: `${base}.jpg`, dir: 'pages' });
    }
    // And the pictures in its parts' material layers.
    for (const l of Object.values(data.matLayers || {}).flat()) {
      const id = videoAsset(l.src);
      if (!id || out.some((x) => x.id === id)) continue;
      const a = (setup.library || []).find((x) => x.id === id);
      const ext =
        a?.mime_type === 'image/png'
          ? 'png'
          : a?.mime_type === 'image/webp'
            ? 'webp'
            : 'jpg';
      let base =
        slugOf(String(l.name || '').replace(/\.\w+$/, '')) || 'picture';
      while (out.some((x) => x.name === `${base}.${ext}`)) base += '-2';
      out.push({ id, ext, name: `${base}.${ext}`, dir: 'pictures' });
    }
    // And the sounds its interactions play.
    const named = soundNames(data.events || []);
    for (const src of soundsOf(data.events || [])) {
      const id = soundAsset(src);
      if (!id || out.some((x) => x.id === id)) continue;
      const a = (setup.library || []).find((x) => x.id === id);
      const ext =
        {
          'audio/wav': 'wav',
          'audio/x-wav': 'wav',
          'audio/ogg': 'ogg',
          'audio/mp4': 'm4a',
          'audio/aac': 'aac',
          'audio/webm': 'webm',
        }[a?.mime_type] || 'mp3';
      let base = slugOf(named[src]) || 'sound';
      while (out.some((x) => x.name === `${base}.${ext}`)) base += '-2';
      out.push({
        id,
        ext,
        name: `${base}.${ext}`,
        dir: 'sounds',
        type: a?.mime_type || 'audio/mpeg',
      });
    }
    return out;
  }
  /** Code `data` with each video where `to(the video's own, the video)` puts it. */
  const videosAt = (data, list, to) => {
    let out = data.videos
      ? {
          ...data,
          videos: Object.fromEntries(
            Object.entries(data.videos).map(([pid, v]) => [
              pid,
              {
                ...v,
                src:
                  to(
                    list.find((x) => x.id === videoAsset(v.src)),
                    v,
                  ) || v.src,
              },
            ]),
          ),
        }
      : data;
    // (Web pages' pictures likewise.)
    if (out.webs)
      out = {
        ...out,
        webs: Object.fromEntries(
          Object.entries(out.webs).map(([pid, p]) => [
            pid,
            {
              ...p,
              picture:
                (p.picture &&
                  to(
                    list.find((x) => x.id === webPicture(p)),
                    p,
                  )) ||
                p.picture,
            },
          ]),
        ),
      };
    // (Material layers' pictures likewise.)
    if (out.matLayers)
      out = {
        ...out,
        matLayers: Object.fromEntries(
          Object.entries(out.matLayers).map(([pid, st]) => [
            pid,
            st.map((l) =>
              l.src && videoAsset(l.src)
                ? {
                    ...l,
                    src:
                      to(
                        list.find((x) => x.id === videoAsset(l.src)),
                        l,
                      ) || l.src,
                  }
                : l,
            ),
          ]),
        ),
      };
    // (A sky's files likewise.)
    const ph = out.look?.photo;
    const at = (src) =>
      (src &&
        videoAsset(src) &&
        to(
          list.find((x) => x.id === videoAsset(src)),
          ph,
        )) ||
      src;
    if (ph?.src)
      out = {
        ...out,
        look: {
          ...out.look,
          photo: {
            ...ph,
            src: at(ph.src),
            ...(ph.small ? { small: at(ph.small) } : {}),
          },
        },
      };
    // (Its sounds likewise.)
    if (soundsOf(out.events || []).length)
      out = {
        ...out,
        events: out.events.map((e) => ({
          ...e,
          actions: e.actions.map((a) =>
            (a.do === 'sound' || a.do === 'silence') && soundAsset(a.src)
              ? {
                  ...a,
                  src:
                    to(
                      list.find((x) => x.id === soundAsset(a.src)),
                      a,
                    ) || a.src,
                }
              : a,
          ),
          ...(e.else
            ? {
                else: e.else.map((a) =>
                  (a.do === 'sound' || a.do === 'silence') && soundAsset(a.src)
                    ? {
                        ...a,
                        src:
                          to(
                            list.find((x) => x.id === soundAsset(a.src)),
                            a,
                          ) || a.src,
                      }
                    : a,
                ),
              }
            : {}),
        })),
      };
    return out;
  };
  /** Library video `x`'s bytes (codeVideos'). */
  async function videoBytes(x) {
    const url = (await setup.assetOf?.(x.id))?.url;
    const res = url && (await fetch(url).catch(() => null));
    if (!res?.ok)
      throw new Error('A video it shows couldn’t be read. Try again.');
    return new Uint8Array(await res.arrayBuffer());
  }
  /** Its model downloaded for the code, unless it was already as it is
      (no change since, a save aside); whether it was now. */
  async function saveCodeModel(c, file) {
    const key = `${asset.id}:${c.part?.userData.fid || ''}:${top}`;
    if (codeModelSaved.current === key) return false;
    const { bytes } = await codeGlb(c.r, anims.current, {
      part: c.part,
      atRest: (fn) => view.current.atRest(fn),
    });
    download(new Blob([bytes], { type: 'model/gltf-binary' }), file);
    codeModelSaved.current = key;
    return true;
  }
  /** Copy prompt, Copy HTML or Copy React (`kind`), of the scene or part
      `partId`. The words are copied first, while the click still lets
      them be; the model downloads after. */
  async function copyCode(kind, partId = null) {
    try {
      const c = await codeOf(partId);
      const file = `${slugOf(c.name)}.glb`;
      // (Beside a page; in a project, its public folder; in Framer, picked
      // in the component's Model.)
      const src =
        kind === 'framer' ? '' : kind === 'html' ? `./${file}` : `/${file}`;
      const clips = clipsFor(c.r, anims.current, c.part).map((x) => x.name);
      // Its videos where its model is, beside it.
      const vids = codeVideos(c.data);
      const data = videosAt(
        c.data,
        vids,
        (x) => x && (kind === 'html' ? `./${x.name}` : `/${x.name}`),
      );
      const text =
        kind === 'prompt'
          ? promptText({
              name: c.name,
              data,
              sources: c.sources,
              types: c.types,
              model: { src, file },
              parts: c.parts,
              clips,
              part: c.part ? c.name : null,
            })
          : oneFile(kind, {
              name: c.name,
              src,
              file,
              data,
              sources: c.sources,
              clips,
            });
      if (!(await copyText(text))) {
        toast('It couldn’t be copied without a click.', {
          action: { label: 'Copy', run: () => copyCode(kind, partId) },
        });
        return null;
      }
      // Where it goes in Framer: a code file of its own.
      const framer =
        kind === 'framer'
          ? ' In Framer, Assets › Code › Create Code File, and paste over its code.'
          : '';
      const now = await saveCodeModel(c, file);
      // Its videos, downloaded beside it the first time.
      if (now)
        for (const x of vids)
          download(
            new Blob([await videoBytes(x)], {
              type:
                x.type ||
                (x.dir === 'pages'
                  ? 'image/jpeg'
                  : x.dir === 'skies'
                    ? 'application/octet-stream'
                    : `video/${x.ext}`),
            }),
            x.name,
          );
      const where =
        kind === 'prompt'
          ? 'give the agent both'
          : kind === 'framer'
            ? 'pick it in the component’s Model'
            : kind === 'react' || kind === 'r3f'
              ? `put ${file}${vids.length ? ' and the files beside it' : ''} in the app’s public folder`
              : `put ${file}${vids.length ? ' and the files beside it' : ''} beside the page`;
      toast(
        `${CODE_SAY[kind]} copied.${framer} ${now ? `Its model downloaded as ${file}` : `Its model is the ${file} you downloaded`}: ${where}.`,
        { quiet: true },
      );
      return { kind, chars: text.length, model: file };
    } catch (e) {
      toast(e?.message || 'The code couldn’t be made. Try again.', {
        bad: true,
      });
      return null;
    }
  }
  async function posterOf(part) {
    const lives = rootRef.current && createLiveTexts(rootRef.current);
    lives?.set(startValues(rootRef.current));
    try {
      const blob = await view.current.atRest(() =>
        view.current.shot({
          width: 1280,
          height: 720,
          type: 'image/webp',
          quality: 0.8,
          ...(part ? { only: part } : { whole: true }),
        }),
      );
      if (!blob) return null;
      return {
        blob,
        bytes: new Uint8Array(await blob.arrayBuffer()),
        ext: blob.type === 'image/webp' ? 'webp' : 'png',
      };
    } catch {
      return null;
    } finally {
      lives?.stop();
    }
  }
  /** The code as a project with its model, zipped: an HTML folder or a
      React app. */
  async function downloadCode(kind, partId = null) {
    setExporting('code');
    try {
      const c = await codeOf(partId);
      const { bytes, clips } = await codeGlb(c.r, anims.current, {
        part: c.part,
        atRest: (fn) => view.current.atRest(fn),
      });
      const poster = await posterOf(c.part);
      // Its videos in the project, beside the model.
      const vids = codeVideos(c.data);
      const videos = await Promise.all(
        vids.map(async (x) => ({
          file: `${x.dir}/${x.name}`,
          bytes: await videoBytes(x),
        })),
      );
      const data = videosAt(
        c.data,
        vids,
        (x) =>
          x &&
          (kind === 'react' ? `/${x.dir}/${x.name}` : `./${x.dir}/${x.name}`),
      );
      const files = projectFiles(kind, {
        name: c.name,
        data,
        sources: c.sources,
        types: c.types,
        glb: bytes,
        poster,
        videos,
        parts: c.parts,
        clips,
      });
      const { zipFiles } = await import('../designSystem.js');
      const blob = new Blob([zipFiles(files)], { type: 'application/zip' });
      const filename = `${slugOf(c.name)}-${kind === 'react' ? 'react' : 'html'}.zip`;
      download(blob, filename);
      toast(`Downloaded ${filename} · ${mbOf(blob.size)}`, { quiet: true });
      return { filename, bytes: blob.size };
    } catch (e) {
      toast(e?.message || 'The code couldn’t be made. Try again.', {
        bad: true,
      });
      return null;
    } finally {
      setExporting(null);
    }
  }
  /** The scene (or part `partId`) as a component in React app `id` on
      the canvas: its modules, three among its packages, and its model the
      app's own, a copy in the library named for it, which the app shows
      and downloads with its pictures. One the app has already is
      updated where it is (its component's name and files kept), its copy
      of the model kept too when the model is the same. */
  async function codeToSite(id, partId = null) {
    setExporting('code');
    try {
      const c = await codeOf(partId);
      const key = sceneKeyOf(c.part?.userData.fid);
      const site = (setup.sites || []).find((x) => x.id === id);
      const app = site?.name || 'React app';
      const place = sitePlace(site?.scenes, key, c.name);
      const C = place.component;
      const { bytes, clips } = await codeGlb(c.r, anims.current, {
        part: c.part,
        atRest: (fn) => view.current.atRest(fn),
      });
      const hash = await fingerprint(bytes);
      const had = site?.scenes?.[key];
      // Its copy as it is, unless the model changed (or went to the Trash).
      const same =
        had?.model &&
        had.hash === hash &&
        (setup.library || []).some((a) => a.id === had.model && !a.archived);
      let model = same ? had.model : null;
      let file = same
        ? had.file
        : `${c.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Model'} (${app.replace(/[\\/:*?"<>|]+/g, ' ').trim()}).glb`;
      // Its picture while it loads, kept with each copy of its model.
      let poster = same ? had.poster || null : null;
      if (!model) {
        const kept = await setup.keepFile(
          new File([bytes], file, { type: 'model/gltf-binary' }),
        );
        if (!kept?.id)
          throw new Error(
            'Its model couldn’t be kept in the library. Try again.',
          );
        model = kept.id;
        const shot = await posterOf(c.part);
        const pic =
          shot &&
          (await setup.keepFile(
            new File([shot.blob], file.replace(/\.glb$/, `.${shot.ext}`), {
              type: shot.blob.type,
            }),
          ));
        poster = pic?.id || null;
      }
      const files = siteFiles({
        name: c.name,
        src: `facet:asset/${model}`,
        file,
        poster: poster ? `facet:asset/${poster}` : null,
        data: c.data,
        sources: c.sources,
        parts: c.parts,
        clips,
        place,
      });
      const out = await setup.addToSite(id, {
        files,
        packages: { three: THREE_VERSION },
        note: `${place.updating ? 'Updated' : 'Added'} ${C}, a 3D scene`,
        scene: {
          key,
          record: {
            name: c.name,
            component: C,
            componentPath: place.componentPath,
            modulePath: place.modulePath,
            model,
            file,
            poster,
            hash,
            at: new Date().toISOString(),
          },
        },
      });
      if (!out) throw new Error('That app couldn’t be changed. Try again.');
      toast(
        place.updating
          ? `Updated ${C} in ${out.name}${same ? '' : ', with a new copy of its model'}.`
          : `Added ${C} to ${out.name}, its model in your library. Put <${C} /> on one of its pages.`,
        { quiet: true },
      );
      return {
        site: out.name,
        component: C,
        file,
        updated: place.updating,
        newModel: !same,
      };
    } catch (e) {
      toast(e?.message || 'The code couldn’t be added. Try again.', {
        bad: true,
      });
      return null;
    } finally {
      setExporting(null);
    }
  }
  /** Where the scene (or part `fid`) is kept in a React app's record. */
  const sceneKeyOf = (fid) =>
    `${setup.sceneKey || asset.id}${fid ? `:${fid}` : ''}`;
  /** Export › Code: one choice, its own list of the scene's copies,
      downloads and the React apps here it can go in (Update in one that has
      it), then the part picked's alone when one is. */
  function codeItem() {
    const r = rootRef.current;
    const one = sel.length === 1 && sel[0] !== r ? sel[0] : null;
    const pid = one?.userData.fid;
    const sites = setup.sites || [];
    const of = (k = '') => [
      {
        v: `code:prompt${k}`,
        label: 'Copy prompt',
        sub: 'For any AI agent, with every file in it',
        icon: 'sparkle',
      },
      {
        v: `code:html${k}`,
        label: 'Copy HTML',
        sub: 'One page, three.js from a CDN',
        icon: 'code',
      },
      {
        v: `code:react${k}`,
        label: 'Copy React',
        sub: 'One component file',
        icon: 'code-block',
      },
      {
        v: `code:r3f${k}`,
        label: 'Copy React Three Fiber',
        sub: 'A model for your own <Canvas>',
        icon: 'cube',
      },
      {
        v: `code:framer${k}`,
        label: 'Copy for Framer',
        sub: 'A code component, with its controls',
        icon: 'copy',
      },
      {
        v: `zip:html${k}`,
        label: 'Download HTML page',
        sub: 'Zipped with its model',
        icon: 'archive',
      },
      {
        v: `zip:react${k}`,
        label: 'Download React app',
        sub: 'Zipped with its model',
        icon: 'archive',
      },
      ...(!setup.addToSite || !setup.keepFile
        ? []
        : sites.length
          ? sites.map((x) => {
              const had = x.scenes?.[sceneKeyOf(k.slice(1))];
              return {
                v: `site:${x.id}${k}`,
                label: `${had ? 'Update in' : 'Add to'} ${x.name}`,
                sub: had
                  ? `Its ${had.component}, as this is now`
                  : 'As a component, in this React app',
                icon: 'globe',
              };
            })
          : [
              {
                v: 'site:',
                label: 'Add to a React app',
                sub: 'No React app on this canvas',
                icon: 'globe',
                disabled: true,
              },
            ]),
    ];
    return {
      label: 'Code',
      sub: 'Prompt, HTML or React, interactions too',
      icon: 'code',
      items: one
        ? [
            { h: 'The whole scene' },
            ...of(),
            { h: `${displayName(one)} alone` },
            ...of(`:${pid}`),
          ]
        : of(),
    };
  }
  const pickCode = (v) => {
    const [what, a, b] = v.split(':');
    if (what === 'code') return copyCode(a, b || null);
    if (what === 'zip') return downloadCode(a, b || null);
    if (what === 'site' && a) return codeToSite(a, b || null);
  };
  const exportMenu = (e) => {
    // The runtime's source and its page's state, ready for Code's choices.
    import('./codeSources.js').catch(() => {});
    return openMenu(
      e.currentTarget,
      [
        { h: 'Export' },
        codeItem(),
        ...Object.keys(EXPORT_ICONS).map(exportItem),
        {
          label: EXPORTS.print.label,
          sub: EXPORTS.print.note,
          icon: 'layers',
          items: [
            {
              v: 'print:check',
              label: 'Check it first',
              sub: 'Holes, faces facing in, thin walls, floating parts',
            },
            ...PRINT_HEIGHTS.map((h) => ({
              v: `print:${h}`,
              label: `${h / 10} cm tall`,
            })),
          ],
        },
        // A rigged character as an avatar (vrm.js), said why not when it can't be.
        {
          v: 'vrm',
          label: EXPORTS.vrm.label,
          sub:
            vrmRefusal(rootRef.current) ||
            'An avatar for VTuber apps and avatar worlds',
          icon: 'person',
          disabled: !!vrmRefusal(rootRef.current),
        },
        // FBX made here, free (fbx.js); in quads it's Tripo's, a paid run
        // with its price on the choice.
        {
          label: EXPORTS.fbx.label,
          sub: 'Skeleton and motions too',
          icon: 'download',
          items: [
            {
              v: 'fbx',
              label: 'For Blender, Maya, Unity or Unreal',
              sub: 'Its skeleton, every motion and its textures',
            },
            {
              v: 'fbx:blender:quad',
              label: 'Quads, for Blender',
              sub: `Remeshed by Tripo, without motions · ${money(priceOf('fbx', [], { quad: true }))}`,
              disabled: !!whyNotRun('fbx'),
            },
          ],
        },
        { h: 'Picture and video' },
        {
          label: 'Picture',
          sub: `${throughRef.current ? 'Through its camera' : 'From the view'}, 4K`,
          icon: 'image',
          items: [
            { v: 'r:still:look', label: 'JPEG' },
            { v: 'r:still:none', label: 'PNG, see-through' },
          ],
        },
        {
          label: 'Video',
          sub: throughRef.current
            ? 'Through its camera'
            : playingRef.current
              ? `Playing ${playingRef.current}`
              : 'Once around it',
          icon: 'video',
          items: VIDEO_KINDS.map(([k, l]) => ({ v: `r:video:${k}`, label: l })),
        },
        ...(eventsOf(rootRef.current).length ||
        Object.keys(statesOf(rootRef.current)).length
          ? [
              {
                label: 'Interactions',
                sub: 'Played in turn',
                icon: 'mouse',
                items: VIDEO_KINDS.map(([k, l]) => ({
                  v: `r:play:${k}`,
                  label: l,
                })),
              },
            ]
          : []),
        ...(hasKeys(timelineOf(rootRef.current))
          ? [
              {
                label: 'Scene timeline',
                sub: 'Through its camera cuts',
                icon: 'clapper',
                items: [...VIDEO_KINDS, ['png', 'PNG frames, a ZIP']].map(
                  ([k, l]) => ({ v: `r:timeline:${k}`, label: l }),
                ),
              },
            ]
          : []),
        { v: 'render', label: 'Render settings…', icon: 'camera' },
      ],
      (v) =>
        v === 'render'
          ? setSide('render')
          : /^(code|zip|site):/.test(v)
            ? pickCode(v)
            : v.startsWith('r:')
              ? saveRender(v)
              : v.startsWith('fbx:')
                ? saveFbx(v)
                : v === 'print:check'
                  ? checkPrintFirst()
                  : v.startsWith('print:')
                    ? doExport('print', Number(v.slice(6)))
                    : v === 'game:merged'
                      ? doExport('game', undefined, { merged: true })
                      : doExport(v),
    );
  };

  /* Cameras and renders (shots.js, render.js, RenderPanel.jsx): the
     model's cameras, one looked through (its frame over the view, the view
     moving it), and stills and videos made from them, or from the view,
     onto the canvas beside the model. */
  const cameras = camerasOf(root);
  const [camPick, setCamPick] = useState(null);
  const [through, setThrough] = useState(null);
  const throughRef = useRef(null);
  throughRef.current = through;
  const [frameRect, setFrameRect] = useState(null);
  const [previewing, setPreviewing] = useState(null);
  const previewRaf = useRef(0);
  const [rendering, setRendering] = useState(null);
  const stopRender = useRef(false);
  const modelSize = () => {
    const r = rootRef.current;
    const box = r && worldBox(r);
    return box && !box.isEmpty() ? box.getSize(new Vector3()).length() / 2 : 1;
  };
  // The cameras drawn; the one looked through framing the view.
  useEffect(() => {
    const v = view.current;
    if (!v || !root) return;
    const list = camerasOf(root);
    const cam = through && findCamera(list, through);
    if (through && !cam) {
      setThrough(null);
      return;
    }
    // The camera being seen through (or played) isn't drawn.
    v.setCameras(list, {
      picked: camPick,
      through:
        previewing ||
        through ||
        (typeof sceneShot === 'string' ? sceneShot : null),
    });
    // The Scene's camera frames the view as its keys say.
    if (previewing || (sceneShot && !through)) return;
    // Its depth of field, looking through it.
    v.setLens(cam ? cam.dof : null);
    if (cam) {
      const [vw, vh] = v.size;
      const ratio = ratioOf(cam.frame, vw / vh);
      v.setFraming({ ratio, angle: verticalAngle(cam.lens, ratio) });
      v.setView({ position: cam.position, target: cam.target });
    } else v.setFraming(null);
  }, [rev, through, camPick, root, previewing, sceneShot]);
  useEffect(() => () => cancelAnimationFrame(previewRaf.current), []);
  // Looking through one, the view let go of is where the camera goes.
  const viewEnded = useRef(null);
  viewEnded.current = (at) => {
    const id = throughRef.current;
    const cam = id && !previewing && findCamera(camerasOf(rootRef.current), id);
    if (!cam) return;
    const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-3);
    if (same(at.position, cam.position) && same(at.target, cam.target)) return;
    run(
      [{ t: 'camSet', id, set: { position: at.position, target: at.target } }],
      `Move ${cam.name}`,
    );
  };
  function lookThrough(id) {
    previewMove(null);
    // At once, for a render asked for in the same breath (the agent's).
    throughRef.current = id || null;
    setThrough(id || null);
    if (id) setCamPick(id);
  }
  function addCamera() {
    const v = view.current;
    if (!v || !rootRef.current) return;
    const at = v.getView();
    const cur =
      throughRef.current &&
      findCamera(camerasOf(rootRef.current), throughRef.current);
    const step = run(
      [
        {
          t: 'camAdd',
          cam: {
            position: at.position,
            target: at.target,
            lens: cur ? cur.lens : VIEW_LENS,
            frame: cur ? cur.frame : '16:9',
          },
        },
      ],
      'Add camera',
    );
    if (step?.cameras?.[0]) {
      setCamPick(step.cameras[0]);
      setSide('render');
    }
  }
  /** A camera's move played in the view, from where it starts (null stops it). */
  function previewMove(id) {
    cancelAnimationFrame(previewRaf.current);
    const v = view.current;
    const cam = id && v && findCamera(camerasOf(rootRef.current), id);
    if (!cam) {
      if (previewing && v && !throughRef.current) v.setFraming(null);
      setPreviewing(null);
      return;
    }
    const before = v.getView();
    const size = modelSize();
    const [vw, vh] = v.size;
    const ratio = ratioOf(cam.frame, vw / vh);
    const t0 = performance.now();
    v.setLens(cam.dof);
    setPreviewing(id);
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      const s = moveAt(cam, t, size);
      v.setFraming({ ratio, angle: verticalAngle(s.lens, ratio) });
      v.setView(s);
      if (t < cam.move.seconds) {
        previewRaf.current = requestAnimationFrame(tick);
        return;
      }
      setPreviewing(null);
      if (!throughRef.current) {
        v.setFraming(null);
        v.setView(before);
        v.setLens(null);
      }
    };
    tick();
  }
  /** What shows behind a see-through look: the stage's own ground (its
      gradient in .m3-stage), painted under a render that can't be
      see-through (a JPEG, an MP4) so it looks as the view does. */
  function backdropOf() {
    const stage = host.current?.closest('.m3-stage');
    if (!stage) return null;
    const probe = document.createElement('i');
    probe.style.cssText =
      'position:absolute;visibility:hidden;background:color-mix(in srgb, var(--fg) 7%, var(--surface-2));color:var(--bg)';
    stage.appendChild(probe);
    const cs = getComputedStyle(probe);
    const [inner, outer] = [cs.backgroundColor, cs.color].map(plainColor);
    probe.remove();
    return (ctx, w, h) => {
      ctx.save();
      ctx.translate(w * 0.5, h * 0.35);
      ctx.scale(w * 1.2, h * 0.9);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, inner);
      g.addColorStop(0.75, outer);
      g.addColorStop(1, outer);
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
  }
  /** The view as a camera: inside frame `frame`, what it shows (the camera
      looked through, if one is). */
  function viewCamera(frame = 'view') {
    const v = view.current;
    const cur =
      throughRef.current &&
      findCamera(camerasOf(rootRef.current), throughRef.current);
    if (cur) return cur;
    const [vw, vh] = v.size;
    const ratio = ratioOf(frame, vw / vh);
    const box = frameIn(vw, vh, ratio, 1);
    const angle =
      (2 *
        Math.atan(Math.tan((VIEW_FOV * Math.PI) / 360) * (box.h / vh)) *
        180) /
      Math.PI;
    const at = v.getView();
    return {
      id: null,
      name: 'view',
      position: at.position,
      target: at.target,
      lens: lensFor(angle, ratio),
      frame,
      move: normalMove(null),
    };
  }
  /** A still or a video (`spec`: kind still|video, camera an id or name,
      'view', 'turntable', 'keys' or 'timeline' (its scene timeline's
      camera), frame, size, background, clip, seconds, fps (24, 30, 60),
      format mp4|gif|webm (see-through)|png (its frames, downloaded as a
      ZIP), interactions: its interactions played in turn (steps: the ids
      of those to play, else all), timeline: its scene timeline played,
      to: 'download' to save it here, 'edit' onto the canvas with a video
      edit of it (cut at the timeline's camera cuts), else onto the
      canvas), made: { name, width, height, bytes, wanted: [w, h], shots }
      or null. */
  async function renderOut(spec) {
    toBase();
    const v = view.current;
    const r = rootRef.current;
    if (!v || !r || renderBusy.current) return null;
    const video = spec.kind === 'video';
    // Frames go in a ZIP, which a canvas doesn't show: downloaded.
    const frames = video && spec.format === 'png';
    const saving = spec.to === 'download' || frames;
    const editing =
      !saving && spec.to === 'edit' && video && !!setup.addRenderEdit;
    if (!saving && !setup.addRender) {
      toast('Renders go on a canvas: open the model from one to render it.', {
        bad: true,
      });
      return null;
    }
    settle();
    stopDrop();
    previewMove(null);
    // A scene timeline (timeline.js; `spec.timeline` true for its first,
    // else one's id or name), played as the video goes: its parts, look,
    // lights and motions, and its camera's cuts and moves.
    const tlId =
      spec.timeline === true
        ? MAIN
        : spec.timeline
          ? findTimeline(r, spec.timeline)
          : null;
    if (video && spec.timeline && !tlId) {
      toast(`There's no timeline ${spec.timeline}.`, { bad: true });
      return null;
    }
    const tl = video && tlId ? timelineOf(r, tlId) : null;
    const tlName =
      tlId && tlId !== MAIN
        ? timelinesOf(r).find((t) => t.id === tlId)?.name
        : null;
    if (spec.timeline && video && !hasKeys(tl)) {
      toast(`${tlName || 'The scene timeline'} has no keys to play yet.`, {
        bad: true,
      });
      return null;
    }
    const tlCam =
      !!tl &&
      spec.camera === 'timeline' &&
      Object.values(tl.tracks).some((tr) => tr.kind === 'camera');
    const named = ![
      'view',
      'turntable',
      'keys',
      'timeline',
      '',
      null,
      undefined,
    ].includes(spec.camera);
    const cam = named ? findCamera(camerasOf(r), spec.camera) : null;
    if (named && !cam) {
      toast(`There's no camera ${spec.camera}.`, { bad: true });
      return null;
    }
    // The timeline's camera: in its own frame, its keys saying where.
    const base =
      cam ||
      (tlCam
        ? { ...viewCamera(tl.frame), frame: tl.frame, dof: null }
        : viewCamera(
            spec.frame && spec.frame !== 'view' ? spec.frame : 'view',
          ));
    const [vw, vh] = v.size;
    const frame = cam ? cam.frame : base.frame;
    const ratio = ratioOf(frame, vw / vh);
    const sizes = !video
      ? STILL_SIZES
      : spec.format === 'gif'
        ? GIF_SIZES
        : VIDEO_SIZES;
    const long = (sizes[spec.size] || Object.values(sizes)[video ? 1 : 2]).long;
    const [W, H] = sizeOf(ratio, long);
    // Effects' pixels as large, against the frame, as the view shows them.
    const fx =
      W / Math.max(1, frameIn(vw, vh, ratio, throughRef.current ? 0.86 : 1).w);
    const low = String(spec.clip || '').toLowerCase();
    const clip =
      video && low
        ? anims.current.find((c) => c.name.toLowerCase() === low) || null
        : null;
    const move =
      spec.camera === 'turntable' && !tlCam
        ? normalMove({
            kind: 'orbit',
            amount: 360,
            seconds: spec.seconds || 6,
            ease: 'linear',
          })
        : base.move;
    const keyed = spec.camera === 'keys' && clip ? keyedOf(r, clip.name) : null;
    const size = modelSize();
    // Its interactions played in turn (sequence.js): the parts where they
    // are by each frame's time, and the motions and cameras they ask for.
    const steps =
      video && spec.interactions
        ? sequenceSteps(r).filter(
            (s) => !Array.isArray(spec.steps) || spec.steps.includes(s.id),
          )
        : null;
    let fly = null,
      cue = null,
      path = null,
      seqShot = null;
    const clipNamed = (name) =>
      anims.current.find((x) => x.name === name) ||
      anims.current.find(
        (x) => x.name.toLowerCase() === String(name).toLowerCase(),
      ) ||
      null;
    // Its texts' letters as they come in (a video only: a still shows them
    // in): those the interactions animate, from then.
    const textCues = new Map();
    const textsTo = (list) => {
      for (const x of list || []) v.texts?.set(x.part, x.at, x.mode);
    };
    // Its videos as each frame has them: what the interactions asked of
    // each by then, and where a timeline has those it keys.
    const videoCues = {};
    const videoTl = {};
    const videosTo = (list) => {
      for (const x of list || []) videoTl[x.part] = { cues: x.cues, t: x.t };
    };
    // Its particles too.
    const sprayCues = {};
    const sprayTl = {};
    const spraysTo = (list) => {
      for (const x of list || []) sprayTl[x.part] = { cues: x.cues, t: x.t };
    };
    // Its texts that show variables, with their values: their start, then
    // as its interactions change them (liveText.js).
    const lives = createLiveTexts(r);
    lives.set(startValues(r));
    const seq = steps
      ? createSequence(r, steps, {
          vars: (values) => lives.set(values),
          reset: () => {
            fly = null;
            seqShot = null;
            textCues.clear();
            for (const k of Object.keys(videoCues)) delete videoCues[k];
            for (const k of Object.keys(videoTl)) delete videoTl[k];
            for (const k of Object.keys(sprayCues)) delete sprayCues[k];
            for (const k of Object.keys(sprayTl)) delete sprayTl[k];
            if (!cue) return;
            cue = null;
            v.playClip(clip);
            if (clip) v.pauseClip(true);
          },
          clip: (name, loop, at) => {
            const c = clipNamed(name);
            if (!c) return;
            cue = { c, at, loop };
            v.playClip(c);
            v.pauseClip(true);
          },
          camera: (id, s, at) => {
            const c = findCamera(camerasOf(r), id);
            if (c) fly = { c, at, seconds: s || 0 };
          },
          scrollCamera: (ids, k, at, rest) => {
            const cams = ids
              .map((id) => findCamera(camerasOf(r), id))
              .filter(Boolean);
            path = cams.length ? { cams, k, rest } : null;
          },
          text: (part, mode, at) => textCues.set(part, { mode, at }),
          video: (part, mode, at) => (videoCues[part] ||= []).push([at, mode]),
          particles: (part, mode, at) =>
            (sprayCues[part] ||= []).push([at, mode]),
          // The timelines its interactions play: their camera, look, motions, texts and videos.
          timelines: {
            view: (s) => (seqShot = s),
            look: (over) => (tlLook = over && lookAt(lookOf(r), over)),
            motion: (list) => v.setMotion(list, anims.current),
            text: textsTo,
            video: videosTo,
            particles: spraysTo,
            size: () => size,
          },
        })
      : null;
    let tlShot = null,
      tlLook = null;
    const tlPlays = tl
      ? createTimeline(
          r,
          {
            view: (s) => (tlShot = s),
            look: (over) => (tlLook = over && lookAt(lookOf(r), over)),
            motion: (list) => v.setMotion(list, anims.current),
            text: textsTo,
            video: videosTo,
            particles: spraysTo,
            size: () => size,
          },
          tlId,
        )
      : null;
    const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
    const shotAt = (t) => {
      // Those that come in as the scene opens, from the start; then those
      // the interactions and the timeline play, over them.
      if (video) v.texts?.startAt(t);
      seq?.at(t);
      tlPlays?.at(t);
      if (video)
        for (const [part, c] of textCues) v.texts?.set(part, t - c.at, c.mode);
      const time = cue
        ? cue.loop
          ? (t - cue.at) % Math.max(cue.c.duration, 1e-3)
          : Math.min(t - cue.at, cue.c.duration)
        : clip
          ? t % Math.max(clip.duration, 1e-3)
          : null;
      const c = keyed && cameraAt(keyed, time ?? t);
      let s =
        tlCam && tlShot
          ? tlShot
          : seqShot ||
            (c ? { ...c, lens: base.lens } : moveAt(base, t, size, move));
      // A scroll's cameras: the view down their path.
      if (path) s = viewAlong(s, path.cams, path.k, path.rest);
      // A camera an interaction looks through, flown to as Preview does.
      if (fly) {
        const k = easeAt(
          'ease',
          fly.seconds > 0 ? (t - fly.at) / fly.seconds : 1,
        );
        s = {
          position: mix(s.position, fly.c.position, k),
          target: mix(s.target, fly.c.target, k),
          lens: s.lens + (fly.c.lens - s.lens) * k,
        };
      }
      return {
        position: s.position,
        target: s.target,
        angle: verticalAngle(s.lens, ratio),
        time,
        look: tlLook,
      };
    };
    const seconds = Math.min(
      VIDEO_MOST[spec.format] || 60,
      Math.max(
        0.5,
        spec.seconds ||
          (tlPlays
            ? tlPlays.length
            : seq
              ? seq.seconds
              : move.kind !== 'still'
                ? move.seconds
                : clip
                  ? clip.duration
                  : 4),
      ),
    );
    // Its physics in a video (made once the render starts).
    let phys = null;
    const fps =
      spec.format === 'gif'
        ? VIDEO_FPS.gif
        : FRAME_RATES.includes(spec.fps)
          ? spec.fps
          : VIDEO_FPS.mp4;
    const was = {
      playing: playingRef.current,
      time: v.clipTime,
      paused: clipPaused,
    };
    // A download is any size; a file on the canvas, the most one may be.
    const limit = saving ? Infinity : setup.fileMax || Infinity;
    const webm = video && spec.format === 'webm';
    const backdrop =
      spec.background !== 'none' &&
      !webm &&
      lookOf(r).background.kind === 'none'
        ? backdropOf()
        : null;
    stopRender.current = false;
    renderBusy.current = true;
    setRendering({ kind: spec.kind, p: 0 });
    // The camera's own depth of field (the view's: none of its own).
    v.setLens(base.dof || null);
    try {
      if (clip) {
        v.playClip(clip);
        v.pauseClip(true);
      }
      // Its physics: played from the start at its fixed step, so each frame
      // is where it would be then, the same every render (its player
      // stands: no one walks it).
      if (video && hasPhysics(r.userData.fil?.physics)) {
        try {
          const { createPhysics, loadRapier } =
            await import('./physicsPlay.js');
          phys = createPhysics(
            r,
            await loadRapier(() => import('@dimforge/rapier3d-compat')),
            { floor: worldBox(r).min.y },
          );
        } catch {
          toast(
            'Physics couldn’t be loaded here, so its parts stand still in this video.',
            { bad: true },
          );
        }
      }
      let out;
      if (!video)
        out = await renderStill(v, {
          width: W,
          height: H,
          fx,
          transparent: spec.background === 'none',
          backdrop,
          shot: shotAt(0),
          limit,
        });
      else {
        // Its videos seeked to each frame's time (the interactions and the timeline there first).
        const ready =
          v.videos?.parts.length || v.particles?.parts.length || phys
            ? async (t) => {
                seq?.at(t);
                tlPlays?.at(t);
                await v.videos?.at(t, { cues: videoCues, timeline: videoTl });
                v.particles?.at(t, { cues: sprayCues, timeline: sprayTl });
                // After what moves its animated parts, so they push as they go.
                phys?.at(t);
              }
            : null;
        const common = {
          width: W,
          height: H,
          fx,
          backdrop,
          seconds,
          fps,
          shotAt,
          ready,
          onProgress: (p) => setRendering((x) => x && { ...x, p }),
          stopped: () => stopRender.current,
        };
        if (spec.format === 'gif') {
          // A GIF larger than a file may be made smaller, twice at most.
          for (let [w, h, tries] = [W, H, 0]; ; tries++) {
            out = await renderGif(v, {
              ...common,
              width: w,
              height: h,
              fx: (fx * w) / W,
              transparent: spec.background === 'none',
            });
            if (out.blob.size <= limit || tries >= 2) break;
            [w, h] = [
              Math.round((w * 0.75) / 2) * 2,
              Math.round((h * 0.75) / 2) * 2,
            ];
          }
        } else if (frames)
          out = await renderFrames(v, {
            ...common,
            transparent: spec.background === 'none',
            backdrop: spec.background === 'none' ? null : backdrop,
            name: [
              asset.name?.replace(/\.glb$/i, '') || 'Model',
              tl ? tlName || 'Timeline' : '',
            ]
              .filter(Boolean)
              .join(' ')
              .replace(/[\\/:*?"<>|]+/g, '-'),
          });
        else if (webm) out = await renderWebm(v, common);
        else out = await renderMp4(v, { ...common, limit });
        if (out.blob.size > limit)
          throw new Error(
            `That ${spec.format === 'gif' ? 'GIF' : 'video'} is ${mbOf(out.blob.size)}, more than a file can be. Try it smaller or shorter${spec.format === 'gif' ? ', or as an MP4' : ', or download it'}.`,
          );
      }
      const model = asset.name?.replace(/\.glb$/i, '') || 'Model';
      // Named for where it's from: a camera, a turntable, the view, or (its
      // own camera keys) the clip alone.
      const from =
        spec.camera === 'turntable' && !tlCam
          ? 'Turntable'
          : keyed || tlCam
            ? ''
            : cam
              ? cam.name
              : 'View';
      const ext = !video
        ? spec.background === 'none'
          ? 'png'
          : 'jpg'
        : frames
          ? 'zip'
          : spec.format === 'gif'
            ? 'gif'
            : out.blob.type.includes('webm')
              ? 'webm'
              : 'mp4';
      const file = new File(
        [out.blob],
        `${[model, from, tl ? tlName || 'Timeline' : seq ? 'Interactions' : clip?.name, webm ? 'see-through' : '', frames ? `${out.count} frames` : ''].filter(Boolean).join(' · ')}.${ext}`.replace(
          /[\\/:*?"<>|]+/g,
          '-',
        ),
        { type: out.blob.type },
      );
      // Its shots (a cut each): where its video edit is cut, each clip named for its camera.
      const shots = tlCam
        ? timelineShots(tl, camerasOf(r)).filter((s) => s.at < seconds - 0.05)
        : [
            {
              at: 0,
              camera: cam?.id || null,
              name: from || clip?.name || 'View',
            },
          ];
      const done = {
        name: file.name,
        width: out.width,
        height: out.height,
        bytes: file.size,
        wanted: [W, H],
        shots: shots.length,
      };
      if (saving) {
        download(file, file.name);
        toast(
          `Downloaded ${file.name} · ${out.width} × ${out.height}, ${mbOf(file.size)}`,
          { quiet: true },
        );
        return done;
      }
      const how = cam
        ? `${cam.name}, ${cam.lens} mm${move.kind !== 'still' && video ? `, ${moveWords(move)}` : ''}`
        : tlCam
          ? `its timeline's camera (${shots.map((s) => s.name).join(', ')})`
          : spec.camera === 'turntable'
            ? 'once around it'
            : keyed
              ? 'its camera keys'
              : 'the view';
      const playing = tl
        ? `, playing its ${tlName ? `timeline ${tlName}` : 'scene timeline'}`
        : seq
          ? ', playing its interactions in turn'
          : clip
            ? `, playing ${clip.name}`
            : '';
      const note = `Rendered from ${model} in the 3D editor: ${how}${playing}, ${out.width} × ${out.height}${video ? `, ${Math.round(seconds * 10) / 10} s at ${fps} fps` : ''}${webm ? ', see-through' : ''}.`;
      const smaller = out.width < W ? ', made smaller to fit' : '';
      if (editing) {
        setup.addRenderEdit(file, {
          note,
          seconds,
          fps,
          ratio: frame,
          width: out.width,
          height: out.height,
          shots,
        });
        const cuts = shots.length - 1;
        toast(
          `Added ${file.name} and a video edit of it to the canvas${cuts ? `, cut at its ${cuts === 1 ? 'camera cut' : `${cuts} camera cuts`}` : ''} · ${out.width} × ${out.height}, ${mbOf(file.size)}${smaller}`,
          { quiet: true },
        );
        return done;
      }
      setup.addRender(file, { note });
      toast(
        `Added ${file.name} to the canvas · ${out.width} × ${out.height}, ${mbOf(file.size)}${smaller}`,
        { quiet: true },
      );
      return done;
    } catch (e) {
      if (e?.name !== 'AbortError')
        toast(e?.message || 'That render didn’t work. Try again.', {
          bad: true,
        });
      else toast('Render stopped.', { quiet: true });
      return null;
    } finally {
      // Every part an interaction or the timeline moved, back as it was,
      // and the open timeline over it again.
      seq?.stop();
      tlPlays?.stop();
      lives.stop();
      phys?.stop();
      v.texts?.stop();
      v.videos?.start();
      v.particles?.start();
      sceneTl.current?.show();
      renderBusy.current = false;
      setRendering(null);
      const looking =
        throughRef.current &&
        findCamera(camerasOf(rootRef.current), throughRef.current);
      v.setLens(looking ? looking.dof : null);
      if (clip || cue) {
        const c =
          was.playing && anims.current.find((x) => x.name === was.playing);
        v.playClip(c || null);
        if (c) {
          v.seekClip(was.time);
          v.pauseClip(was.paused);
        }
      }
    }
  }

  /* Detail: Simplify and Subdivide (detail.js) run a moment after the
     click, so the button shows it's working on a large mesh. */
  const [detailBusy, setDetailBusy] = useState(null);
  function changeDetail(op, label) {
    const r = rootRef.current;
    if (!r || detailBusy) return;
    const target = op.id === 'all' ? r : byId(r, op.id);
    const before = trisIn(target);
    setDetailBusy(op.t);
    setTimeout(() => {
      try {
        const step = run([op], label);
        if (step?.count)
          toast(
            `${label}: ${before.toLocaleString('en-US')} → ${trisIn(target).toLocaleString('en-US')} triangles`,
            { quiet: true },
          );
      } finally {
        setDetailBusy(null);
      }
    }, 30);
  }
  /* Stats' Fit for …: the whole model within its target's triangles and
     texture size (budget.js), as one step; resolves to what changed, in
     words, or null. */
  function fitFor(key) {
    if (!rootRef.current || detailBusy) return Promise.resolve(null);
    setDetailBusy('fit');
    return new Promise((done) =>
      setTimeout(() => {
        try {
          const step = run(
            [{ t: 'fit', for: key }],
            `Fit for ${BUDGETS[key].label}`,
          );
          done(step?.count ? step.facts[0] || null : null);
        } finally {
          setDetailBusy(null);
        }
      }, 30),
    );
  }
  const sub = loading?.error
    ? 'Couldn’t open'
    : loading
      ? `Opening… ${Math.round((loading.p || 0) * 100)}%`
      : viewing
        ? `Viewing ${versionWhen(viewing.row.at)}`
        : `${rows.length} part${rows.length === 1 ? '' : 's'} · ${triangles.toLocaleString('en-US')} triangles`;
  // Nothing changes while Preview plays (it puts every part back after).
  const locked = !!viewing || !!loading || previewOn;
  return (
    <div
      className={'scrim on lv-editor m3' + (behind ? ' is-behind' : '')}
      role="dialog"
      aria-modal="true"
      aria-label="Edit 3D model"
      hidden={!active && !behind}
      inert={behind || undefined}
    >
      <div className="lv-ed-bar">
        <span className="lv-lb-title">
          <b className="lv-ellipsis">
            {asset.name?.replace(/\.glb$/i, '') || 'Model'}
          </b>
          <small>{sub}</small>
        </span>
        <div className="seg" role="group" aria-label="Tool">
          {TOOLS.map(([id, label, key, icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tool === id}
              aria-label={label}
              data-tip={label}
              data-key={key}
              disabled={locked || (id === 'pose' && !rigged)}
              onClick={() => setTool(id)}
            >
              <Icon name={icon} />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Undo"
          data-tip="Undo"
          data-key="⌘Z"
          disabled={locked || !past.current.length}
          onClick={undo}
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Redo"
          data-tip="Redo"
          data-key="⇧⌘Z"
          disabled={locked || !future.current.length}
          onClick={redo}
        >
          <Icon name="redo" />
        </button>
        <span className="sp" />
        <button
          type="button"
          className="icon-btn"
          aria-label="Export"
          data-tip="Export"
          aria-haspopup="menu"
          disabled={!!loading || !!exporting || previewOn || !!rendering}
          onClick={exportMenu}
        >
          {exporting ? <span className="spin" /> : <Icon name="download" />}
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Version history"
          aria-pressed={showHist}
          data-tip="Version history"
          disabled={!!loading}
          onClick={() => {
            if (showHist && viewing) backToCurrent();
            setShowHist((o) => !o);
          }}
        >
          <Icon name="history" />
        </button>
        {/* (With live edits, a change is safe once it has its number.) */}
        {!loading && (
          <SaveState
            saving={saving}
            dirty={dirty}
            failed={autosave.failed}
            onRetry={() => autosave.flush({ force: true })}
          />
        )}
        {tabs}
        <button
          type="button"
          className="btn btn-sm m3-preview-open"
          aria-label="Preview"
          aria-pressed={previewOn}
          disabled={locked && !previewOn}
          data-tip="Preview"
          data-key="⇧P"
          onClick={() => (previewOn ? stopPreview() : startPreview())}
        >
          <Icon name="mouse" />
          <span>Preview</span>
        </button>
        <button
          type="button"
          className="btn btn-sm m3-play-open"
          disabled={locked || previewOn}
          data-tip={
            playable(roles)
              ? 'Walk the character around'
              : 'Add Idle and Walk to play'
          }
          data-key="P"
          onClick={startPlay}
        >
          <Icon name="play" />
          <span>Play</span>
        </button>
        {/* Its page of its own: a link, an embed, a React component, of the
            version saved last (autosave keeps that up to date). */}
        <button
          type="button"
          className="icon-btn lv-ed-close"
          aria-label="Close full screen"
          data-tip="Close"
          data-key="esc"
          onClick={close}
        >
          <Icon name="x" />
        </button>
      </div>
      <div className="m3-body">
        <aside
          className="m3-layers"
          aria-label={left === 'add' ? 'Add' : 'Layers'}
        >
          <div
            className="m3-tabs m3-ltabs"
            role="tablist"
            aria-label="Left panel"
          >
            <button
              type="button"
              role="tab"
              aria-selected={left === 'layers'}
              onClick={() => setLeft('layers')}
            >
              Layers
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={left === 'add'}
              data-tip="Add"
              data-key="⇧A"
              disabled={locked && left !== 'add'}
              onClick={openAdd}
            >
              <Icon name="plus" />
              Add
            </button>
          </div>
          {left === 'add' && (
            <AddPanel
              locked={locked}
              searchRef={addSearch}
              yours={onceEach(library)}
              pictures={{
                images: onceEach(
                  (setup.library || []).filter(
                    (a) =>
                      a.kind === 'image' &&
                      !a.archived &&
                      a.mime_type !== 'image/svg+xml',
                  ),
                ),
                svg: onceEach(
                  (setup.library || []).filter(
                    (a) =>
                      !a.archived &&
                      (a.mime_type === 'image/svg+xml' ||
                        /\.svg$/i.test(a.name || '')),
                  ),
                ),
                svgText: async (id) => {
                  const url = (await setup.assetOf?.(id))?.url;
                  if (!url) throw new Error('That SVG couldn’t be opened.');
                  return (await fetch(url)).text();
                },
              }}
              onShape={(k) => addShape(k)}
              onShaderObject={(k) => addShaderObject(k)}
              onParticles={(k) => addParticles(k)}
              onVideo={(anchor) =>
                chooseVideo(anchor, (spec) => addVideo(spec))
              }
              onWeb={setup.webPage ? (url) => addWebPage(url) : null}
              onSvg={(svg, name) => addSvg(svg, name)}
              onAsset={(m) => addAsset(m)}
              onYours={(a) => addFromLibrary(a)}
              onTemplate={(t) => addTemplate(t)}
              onCamera={addCamera}
              gen={{
                why: (k) => whyNotRun(k),
                busy: false,
                words: (prompt) =>
                  startRun({ kind: 'create', prompt, name: short(prompt, 40) }),
                // With code: the agent writes it as a generator with its
                // settings, kept on the part (Part › Code); its thread shows
                // it working.
                code:
                  setup.agent && !viewing
                    ? (words) => {
                        setSide('agent');
                        return agent.send(`Make with code: ${words}`);
                      }
                    : null,
                codeBusy: agent.sending,
                codePrice: agent.price,
                picture: (pic) =>
                  startRun({
                    kind: 'picture',
                    picture: pic,
                    name: short(
                      String(pic.name || 'Picture').replace(/\.\w+$/, ''),
                      40,
                    ),
                  }),
              }}
            />
          )}
          <div className="m3-rows" role="tree" hidden={left === 'add'}>
            {rows.map((r) => {
              const on = selected.includes(r.id);
              return (
                <div
                  key={r.id}
                  role="treeitem"
                  aria-selected={on}
                  className={
                    'm3-row' + (on ? ' on' : '') + (r.visible ? '' : ' off')
                  }
                  style={{ '--d': r.depth }}
                  onClick={(e) =>
                    !locked && pick(r.id, e.shiftKey || e.metaKey)
                  }
                  onDoubleClick={() => !locked && setRenaming(r.id)}
                >
                  <Icon
                    name={
                      r.scatter || r.emitter
                        ? 'sparkle'
                        : r.mesh
                          ? r.skinned
                            ? 'bone'
                            : 'cube'
                          : 'layers'
                    }
                  />
                  {renaming === r.id ? (
                    <input
                      className="m3-rename"
                      autoFocus
                      defaultValue={r.name}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={(e) => {
                        const name = e.currentTarget.value.trim();
                        setRenaming(null);
                        if (name && name !== r.name)
                          run([{ t: 'name', id: r.id, name }], 'Rename');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setRenaming(null);
                        }
                      }}
                    />
                  ) : (
                    <span className="lv-ellipsis">{r.name}</span>
                  )}
                  {r.scatter > 0 && (
                    <small className="m3-count">
                      ×{r.scatter.toLocaleString('en-US')}
                    </small>
                  )}
                  {/* Locked: the view's clicks and boxes pass it by; Layers still picks it. */}
                  <button
                    type="button"
                    className={'m3-eye m3-lock' + (r.locked ? ' on' : '')}
                    aria-label={
                      r.locked ? `Unlock ${r.name}` : `Lock ${r.name}`
                    }
                    aria-pressed={!!r.locked}
                    data-tip={r.locked ? 'Unlock' : 'Lock'}
                    disabled={locked}
                    onClick={(e) => {
                      e.stopPropagation();
                      run(
                        [{ t: 'lock', id: r.id, v: !r.locked }],
                        r.locked ? 'Unlock' : 'Lock',
                      );
                    }}
                  >
                    <Icon name={r.locked ? 'lock' : 'unlock'} />
                  </button>
                  <button
                    type="button"
                    className="m3-eye"
                    aria-label={r.visible ? `Hide ${r.name}` : `Show ${r.name}`}
                    data-tip={r.visible ? 'Hide' : 'Show'}
                    disabled={locked}
                    onClick={(e) => {
                      e.stopPropagation();
                      run(
                        [{ t: 'vis', id: r.id, v: !r.visible }],
                        r.visible ? 'Hide' : 'Show',
                      );
                    }}
                  >
                    <Icon name={r.visible ? 'eye' : 'eye-off'} />
                  </button>
                </div>
              );
            })}
            {rigged && !viewing && (
              <SkeletonRows
                root={root}
                rev={rev}
                picked={tool === 'pose' ? boneSel : null}
                onPick={(name) => {
                  setTool('pose');
                  setBoneSel(name);
                }}
              />
            )}
            {!viewing && cameras.length > 0 && (
              <CameraRows
                cameras={cameras}
                picked={camPick}
                through={through}
                locked={locked}
                onPick={(id) => {
                  setCamPick(id);
                  setSide('render');
                }}
                onLook={lookThrough}
                onRename={(id, name) =>
                  run([{ t: 'camSet', id, set: { name } }], 'Rename camera')
                }
              />
            )}
            {!loading && rows.length === 1 && (
              <p className="m3-hint">
                This model is one piece. Paint a part with the brush, or split
                it into parts with Tripo, to edit its parts on their own.
              </p>
            )}
          </div>
        </aside>
        <div className="m3-center">
          <div
            className="m3-stage"
            onDragOver={(e) => {
              if (locked || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }}
            onDrop={(e) => {
              const raw = e.dataTransfer.getData(DRAG_TYPE);
              if (!raw || locked) return;
              e.preventDefault();
              try {
                dropAdd(JSON.parse(raw), e.clientX, e.clientY);
              } catch {
                // (Not one of the Add panel's tiles.)
              }
            }}
          >
            <div className="m3-gl-host" ref={host} tabIndex={-1} />
            {cornerCut && !loading && (
              <figure className="m3-concept-corner" aria-label="Concept">
                <img
                  src={cornerCut.src}
                  alt=""
                  style={
                    cornerCut.flip ? { transform: 'scaleX(-1)' } : undefined
                  }
                />
                <figcaption>Concept · {VIEW_LABELS[cornerCut.side]}</figcaption>
              </figure>
            )}
            {frameRect && (through || previewing) && !viewing && (
              <div
                className="m3-frame"
                style={{
                  left: frameRect.x,
                  top: frameRect.y,
                  width: frameRect.w,
                  height: frameRect.h,
                }}
                aria-hidden="true"
              >
                <span>
                  {findCamera(cameras, previewing || through)?.name} ·{' '}
                  {findCamera(cameras, previewing || through)?.lens} mm
                </span>
              </div>
            )}
            {loading && (
              <div className="m3-load">
                {loading.error ? (
                  <p className="lv-ed-note">{loading.error}</p>
                ) : (
                  <>
                    <span className="spin" aria-label="Opening the model" />
                    <small>{Math.round((loading.p || 0) * 100)}%</small>
                  </>
                )}
              </div>
            )}
            {viewing && (
              <div className="m3-banner" role="status">
                <Icon name="history" />
                <span>
                  Viewing the version from <b>{versionWhen(viewing.row.at)}</b>
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={saving}
                  onClick={restore}
                >
                  {saving ? <span className="spin" /> : null}
                  Restore this version
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={backToCurrent}
                >
                  Back to current
                </button>
              </div>
            )}
            {gearLeft.length > 0 &&
              !gearShut &&
              !loading &&
              tool !== 'paint' &&
              tool !== 'edit' && (
                <div className="m3-gearbar" role="status">
                  <Icon name="cube" />
                  <span>
                    {gearLeft.length === 1 ? (
                      <>
                        <b>{gearLeft[0].name}</b> is made for this character
                      </>
                    ) : (
                      <>
                        <b>{gearLeft.length} pieces of gear</b> are made for
                        this character
                      </>
                    )}
                    {gearWaiting > 0 && ` · ${gearWaiting} still to make`}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={equipping || locked}
                    onClick={() => equipGear()}
                  >
                    {equipping ? <span className="spin" /> : null}
                    {gearLeft.length === 1 ? 'Equip it' : 'Equip gear'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setGearShut(true)}
                  >
                    Not now
                  </button>
                </div>
              )}
            {tool === 'edit' && !viewing && !loading && (
              // What the keys do while editing (E extrudes here, outside it E rotates).
              // Its room is the view's width, so the hints that matter least
              // step back to keep it one line (model3d.css).
              <div className="m3-editroom">
                <div className="m3-editbar" role="status">
                  {!editState ? (
                    <span>
                      {editWhy || 'Pick one part to edit its shape by hand'}
                    </span>
                  ) : editState.modal ? (
                    <>
                      <b>
                        {
                          {
                            extrude: 'Extrude',
                            inset: 'Inset',
                            bevel: 'Bevel',
                          }[editState.modal.kind]
                        }{' '}
                        {editState.modal.typed
                          ? `${editState.modal.typed}▏`
                          : (
                              Math.round(editState.modal.amount * 1000) / 1000
                            ).toFixed(3)}{' '}
                        m
                        {editState.modal.kind === 'bevel'
                          ? ` · ${editState.modal.segments} segment${editState.modal.segments === 1 ? '' : 's'}`
                          : ''}
                      </b>
                      {editState.modal.error ? (
                        <span className="m3-editbar-bad">
                          {editState.modal.error}
                        </span>
                      ) : (
                        <span>
                          {editState.modal.kind === 'extrude'
                            ? 'Move the mouse'
                            : 'Move away from the middle'}{' '}
                          or type a number
                          {editState.modal.kind === 'bevel'
                            ? ' · ↑ ↓ or scroll: segments'
                            : ''}{' '}
                          · <kbd>↵</kbd> or click keeps it · <kbd>Esc</kbd>{' '}
                          doesn’t
                        </span>
                      )}
                    </>
                  ) : (
                    [
                      ['1 2 3', 'Vertex, edge, face'],
                      ['E', 'Extrude'],
                      ['I', 'Inset'],
                      ['⌘B', 'Bevel'],
                      ['X', 'Delete'],
                      ['B', 'Box', 'pick'],
                      ['L', 'Linked', 'pick'],
                      ['A', 'All', 'pick'],
                      ['G R S', 'Move, turn, size'],
                      ['⌥Z', 'X-ray', 'more'],
                    ].map(([key, words, tier]) => (
                      <span key={key} className={tier && `m3-hint-${tier}`}>
                        <kbd>{key}</kbd> {words}
                      </span>
                    ))
                  )}
                </div>
              </div>
            )}
            {tool === 'paint' && !viewing && (
              <div className="m3-paintbar">
                <div className="m3-paintrow">
                  <span>
                    {paintedN
                      ? `${paintedN.toLocaleString('en-US')} faces painted`
                      : 'Paint over an area · Alt erases'}
                  </span>
                  <label
                    className="m3-brush"
                    data-tip="Brush size"
                    data-key="[ ]"
                  >
                    <span className="vh">Brush size</span>
                    <input
                      type="range"
                      min="0.005"
                      max="0.3"
                      step="0.005"
                      value={brush}
                      style={{ '--v': `${((brush - 0.005) / 0.295) * 100}%` }}
                      onChange={(e) => setBrush(+e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!paintedN}
                    onClick={() => view.current.clearPaint()}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!paintedN}
                    onClick={makePainted}
                  >
                    <Icon name="scissors" />
                    Make it a part
                  </button>
                </div>
                {/* The magic brush: the painted area redrawn as described. */}
                <span className="m3-brushrun">
                  <input
                    className="input"
                    aria-label="What the painted area becomes"
                    placeholder="Paint it as…"
                    maxLength={400}
                    value={brushWords}
                    disabled={!paintedN}
                    onChange={(e) => setBrushWords(e.target.value)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (
                        e.key === 'Enter' &&
                        paintedN &&
                        brushWords.trim() &&
                        !whyNotRun('brush') &&
                        !busyOn('brush', null)
                      )
                        startRun({
                          kind: 'brush',
                          part: null,
                          prompt: brushWords.trim(),
                        });
                    }}
                  />
                  <RunButton
                    kind="brush"
                    label="Paint it"
                    why={
                      !paintedN
                        ? 'Paint over an area first'
                        : whyNotRun('brush') ||
                          (!brushWords.trim()
                            ? 'Say what it becomes first'
                            : null)
                    }
                    busy={busyOn('brush', null)}
                    onRun={() =>
                      startRun({
                        kind: 'brush',
                        part: null,
                        prompt: brushWords.trim(),
                      })
                    }
                  />
                </span>
              </div>
            )}
            {!loading && (
              <div className="m3-viewbar" role="group" aria-label="View">
                <div className="seg" role="group" aria-label="View mode">
                  {VIEW_LIST.map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={viewMode === m}
                      aria-label={VIEW_MODES[m]}
                      data-tip={VIEW_MODES[m]}
                      data-key="Z"
                      onClick={() => setViewMode(m)}
                    >
                      <Icon name={MODE_ICONS[m]} />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Views"
                  aria-haspopup="menu"
                  aria-pressed={!!(viewSide.side || viewSide.ortho)}
                  data-tip="Views"
                  data-key="1 3 7"
                  disabled={!!viewing}
                  onClick={viewsMenu}
                >
                  <Icon name="cube" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Isolate"
                  aria-pressed={isolate && !!sel.length}
                  data-tip={
                    sel.length ? 'Isolate' : 'Isolate: pick a part first'
                  }
                  data-key="/"
                  disabled={!sel.length && !isolate}
                  onClick={() => setIsolate((on) => !on)}
                >
                  <Icon name="frame" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Timeline"
                  aria-pressed={timeline}
                  data-tip="Timeline"
                  disabled={locked}
                  onClick={() =>
                    timeline
                      ? setTimeline(false)
                      : openTimeline(playing || null)
                  }
                >
                  <Icon name="clapper" />
                </button>
                {rigged && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Bones"
                    aria-pressed={showBones || tool === 'pose'}
                    data-tip="Bones"
                    disabled={tool === 'pose'}
                    onClick={() => setShowBones((o) => !o)}
                  >
                    <Icon name="bone" />
                  </button>
                )}
              </div>
            )}
            {rendering && (
              <p className="m3-lean m3-render-chip" role="status">
                <span className="spin" />
                Rendering{' '}
                {rendering.kind === 'video'
                  ? `${Math.round((rendering.p || 0) * 100)}%`
                  : 'a still'}
              </p>
            )}
            {lean && !viewing && (
              <p className="m3-lean">
                Editing its lighter copy (up to 150k triangles); saved versions
                keep this detail.
              </p>
            )}
            {!loading && viewName(viewSide.side, viewSide.ortho) && (
              <p
                className={'m3-viewname' + (lean && !viewing ? ' under' : '')}
                aria-live="polite"
              >
                {viewName(viewSide.side, viewSide.ortho)}
              </p>
            )}
            {stateEdit && !previewOn && root && (
              <div className="m3-previewbar m3-statebadge" role="status">
                <span className="lv-ellipsis">
                  Editing{' '}
                  <b>
                    {displayName(
                      byId(root, stateEdit.id) || { name: 'a part' },
                    )}
                  </b>{' '}
                  in{' '}
                  <b>
                    {(statesOf(root)[stateEdit.id] || []).find(
                      (x) => x.id === stateEdit.state,
                    )?.name || 'a state'}
                  </b>
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  data-key="esc"
                  onClick={() => setStateEdit(null)}
                >
                  Back to Base
                </button>
              </div>
            )}
            {previewOn && (
              <div className="m3-previewbar" role="status">
                <b>Preview</b>
                {told ? (
                  <span className="lv-ellipsis m3-told">
                    Told the page <code>{told}</code>
                  </span>
                ) : (
                  <span className="lv-ellipsis">
                    {previewHints(root, (id) =>
                      displayName(byId(root, id) || { name: 'a part' }),
                    ).join(' · ') ||
                      (pageSignals(eventsOf(root)).hears.length
                        ? 'Say what the page would'
                        : hasPhysics(root?.userData.fil?.physics)
                          ? 'Physics plays'
                          : 'Nothing to try yet: add an interaction in Part')}
                  </span>
                )}
                {/* Its variables as they are now. */}
                {previewVars && (
                  <span className="m3-prevvars">
                    {Object.entries(previewVars)
                      .slice(0, 4)
                      .map(([k, x]) => (
                        <span key={k}>
                          {k} <b>{shownValue(x)}</b>
                        </span>
                      ))}
                  </span>
                )}
                {soundsOf(eventsOf(root)).length > 0 && (
                  <button
                    type="button"
                    className="fz-ib"
                    aria-label={previewMuted ? 'Unmute' : 'Mute'}
                    data-tip={previewMuted ? 'Unmute' : 'Mute'}
                    onClick={() => {
                      previewSounds.current?.mute(!previewMuted);
                      setPreviewMuted(!previewMuted);
                    }}
                  >
                    <Icon name={previewMuted ? 'volume-x' : 'volume'} />
                  </button>
                )}
                {/* What the page could say to it, said here. */}
                {pageSignals(eventsOf(root))
                  .hears.slice(0, 3)
                  .map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => playerRef.current?.trigger(n)}
                    >
                      Say {n}
                    </button>
                  ))}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    stopPreview();
                    startPreview();
                  }}
                >
                  Again
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  data-key="esc"
                  onClick={stopPreview}
                >
                  Done
                </button>
              </div>
            )}
            {runs.some((r) => r.status !== 'done') && (
              <ul className="m3-runs" aria-label="Runs">
                {runs
                  .filter((r) => r.status !== 'done')
                  .map((r) => (
                    <li key={r.key} className={'m3-runchip is-' + r.status}>
                      {r.status === 'failed' ? (
                        <Icon name="warn" />
                      ) : (
                        <span className="spin" />
                      )}
                      <span>
                        <b>
                          {RUNS[r.kind].label} · {r.name}
                        </b>
                        <small>
                          {r.status === 'failed' ? r.error : runWords(r)}
                        </small>
                      </span>
                      {r.status === 'failed' && (
                        <button
                          type="button"
                          className="fz-ib"
                          aria-label="Dismiss"
                          onClick={() =>
                            setRuns((l) => l.filter((x) => x.key !== r.key))
                          }
                        >
                          <Icon name="x" />
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            )}
          </div>
          {timeline && !viewing && tlScene && root && (
            <SceneTimeline
              root={root}
              rev={rev}
              view={view}
              locked={locked}
              picked={one && one !== root ? one : null}
              through={through}
              clips={anims.current}
              run={run}
              size={modelSize}
              onClip={(name) => openTimeline(name)}
              onClose={() => setTimeline(false)}
              onSelect={(fid) => setSelected([fid])}
              ask={sceneAsk}
              onShot={setSceneShot}
              onRender={(id) => {
                setShowHist(false);
                setSide('render');
                setRenderWant({ n: Date.now(), timeline: id || MAIN });
              }}
              api={sceneTl}
            />
          )}
          {timeline && !viewing && !tlScene && (
            <Timeline
              clips={anims.current}
              keyed={root?.userData.fil?.keys || {}}
              clip={playing}
              time={clipTime}
              paused={clipPaused}
              speed={speed}
              looping={looping}
              follow={follow}
              locked={locked}
              rigged={rigged}
              picked={{
                bone: tool === 'pose' ? boneSel : null,
                part: one
                  ? { fid: one.userData.fid, name: displayName(one) }
                  : null,
              }}
              lights={lookOf(root).lights}
              labelOf={labelOf}
              onPick={(name) => (name ? openTimeline(name) : playClip(null))}
              onPause={(on) => {
                view.current?.pauseClip(on);
                setClipPaused(on);
              }}
              onSeek={(t) => {
                view.current?.seekClip(t);
                setClipTime(t);
              }}
              onSpeed={setSpeedState}
              onLoop={setLoopingState}
              onFollow={setFollow}
              onKey={keyNow}
              run={run}
              onNew={() => {
                const had = new Set(anims.current.map((c) => c.name));
                const step = run(
                  [{ t: 'clipNew', name: 'Clip', seconds: 2 }],
                  'New keyed clip',
                );
                const made = anims.current.find((c) => !had.has(c.name));
                if (step?.count && made) openTimeline(made.name);
              }}
              onEditable={(name) =>
                run([{ t: 'clipKeys', name }], `Make ${name} editable`)
              }
              onClose={() => setTimeline(false)}
              onScene={() => {
                playClip(null);
                setTlScene(true);
              }}
              sel={keySel}
              setSel={setKeySel}
            />
          )}
        </div>
        <aside className="m3-side">
          {!sideOver && (
            <div className="m3-tabs" role="tablist" aria-label="Panel">
              {/* The agent first: it's where the editor opens. */}
              {[
                ...(setup.agent ? [['agent', 'Agent']] : []),
                ['part', 'Part'],
                ['scene', 'Scene'],
                ['motion', 'Motion'],
                ['render', 'Render'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={side === id}
                  onClick={() => setSide(id)}
                >
                  {label}
                  {id === 'agent' &&
                    side !== 'agent' &&
                    live.current.agentBusy && <span className="spin" />}
                </button>
              ))}
            </div>
          )}
          {!sideOver && side === 'part' && (
            <PartPanel
              key={one?.userData.fid || (sel.length ? 'many' : 'none')}
              interact={{
                stateEdit,
                onEdit: setStateEdit,
                rows,
                clips: anims.current.map((c) => c.name),
                cameras,
                onTry: startPreview,
                chooseSound,
                hear: hearSound,
              }}
              texts={() => view.current?.texts}
              videos={() => view.current?.videos}
              particles={() => view.current?.particles}
              chooseVideo={chooseVideo}
              chooseImage={chooseImage}
              choosePicture={choosePicture}
              eye={() => view.current?.camera?.position.clone()}
              select={(id) => setSelected([id])}
              capturePage={setup.webPage ? capturePage : null}
              onAsk={
                setup.agent
                  ? () => {
                      setSide('agent');
                      setTimeout(
                        () =>
                          document
                            .querySelector(
                              '.m3 textarea[aria-label="Ask the agent"]',
                            )
                            ?.focus(),
                        50,
                      );
                    }
                  : null
              }
              sel={sel}
              one={one}
              rev={rev}
              locked={locked}
              skinned={skinned}
              run={run}
              preview={preview}
              settle={settle}
              frame={() => view.current?.frame(one)}
              startRun={startRun}
              busyOn={busyOn}
              whyNotRun={whyNotRun}
              priceOf={priceOf}
              modelName={asset.name?.replace(/\.glb$/i, '') || 'Model'}
              changeDetail={changeDetail}
              detailBusy={detailBusy}
              root={root}
              drop={drop}
              dropping={dropping}
              print={viewing ? null : print}
              concept={
                viewing
                  ? null
                  : {
                      now: concept,
                      choose: (anchor) =>
                        chooseImage(anchor, ({ src, name }) =>
                          pinConcept(src, name, reference?.corner),
                        ),
                      compare: compareConcept,
                      comparing,
                      remove: () =>
                        run([{ t: 'reference', ref: null }], 'Remove concept'),
                      corner: reference?.corner !== false,
                      setCorner: (on) =>
                        reference &&
                        run(
                          [
                            {
                              t: 'reference',
                              ref: { ...reference, corner: on },
                            },
                          ],
                          on ? 'Show concept' : 'Hide concept',
                        ),
                      fresh: concept?.review?.at === rev,
                    }
              }
              stats={{
                root: shownRoot,
                animations: (viewing?.animations || anims.current).length,
                fileBytes: (viewing ? 0 : current?.size_bytes) || 0,
                budget,
                setBudget,
                fit: viewing
                  ? null
                  : { busy: detailBusy === 'fit', run: fitFor },
              }}
              merging={{ budget, anims: anims.current }}
              rebuild={{ busy: rebuilding, disabled: !!viewing, run: rebuild }}
              bend={{ busy: bending, run: bend }}
              pivoting={tool === 'pivot'}
              onPivotTool={() =>
                setTool((t) => (t === 'pivot' ? 'select' : 'pivot'))
              }
              edit={
                tool === 'edit'
                  ? {
                      state: editState,
                      notes: one && !editWhy ? editNotes(one, root) : [],
                      why:
                        editWhy ||
                        (sel.length > 1
                          ? 'Edit works on one part at a time: pick one.'
                          : ''),
                      edited: one?.userData.edited || 0,
                      last:
                        lastEdit && past.current.at(-1)?.id === lastEdit.stepId
                          ? lastEdit
                          : null,
                      act: editAct,
                      onAdjust: adjustEdit,
                      onDone: () => setTool('select'),
                    }
                  : null
              }
            />
          )}
          {!sideOver &&
            side === 'scene' &&
            shownRoot?.userData?.fil?.source && (
              <SourceSection
                source={shownRoot.userData.fil.source}
                busy={regrowing}
                disabled={!!viewing || locked || !setup.assetOf}
                onRegrow={regrow}
              />
            )}
          {!sideOver && side === 'scene' && (
            <ScenePanel
              look={lookOf(shownRoot)}
              locked={locked}
              patch={(p, label) => run([{ t: 'look', patch: p }], label)}
              preview={(p, label) => preview({ t: 'look', patch: p }, label)}
              settle={settle}
              skies={{
                onFile: viewing || !setup.keepFile ? null : keepSky,
                busy: skyBusy,
                loading: sky.loading,
                sun: sky.sun && !sky.loading,
                onSun: () => {
                  const p = sunPatch();
                  if (p) run([{ t: 'look', patch: p }], 'Light from its sun');
                },
              }}
              own={
                viewing || !setup.run
                  ? null
                  : {
                      credits: RUNS.repaint.credits,
                      why: whyNotRun('repaint'),
                      busy: busyOn('repaint', null),
                      check: () => paintableOf(rootRef.current).why,
                      onRepaint: (to, words) =>
                        startRun({
                          kind: 'repaint',
                          part: null,
                          to,
                          prompt: words,
                          name: asset.name?.replace(/\.glb$/i, '') || 'Model',
                        }),
                      // Remake: a new model in the style, rigged, its motions brought over.
                      remake: {
                        clips: anims.current.length,
                        credits: (motions) =>
                          remakeCredits(motions ? 'animate' : 'rig'),
                        why: whyNotRun('remake', remakeCredits()),
                        busy: busyOn('remake', null),
                      },
                      onRemake: (to, words, motions) =>
                        startRun({
                          kind: 'remake',
                          part: null,
                          to,
                          prompt: words,
                          motions,
                          name: asset.name?.replace(/\.glb$/i, '') || 'Model',
                        }),
                    }
              }
            />
          )}
          {!sideOver && side === 'motion' && (
            <MotionPanel
              top={
                <PosePanel
                  root={root}
                  rev={rev}
                  locked={locked}
                  bone={tool === 'pose' ? boneSel : null}
                  posing={tool === 'pose'}
                  onPoseTool={() =>
                    setTool((t) => (t === 'pose' ? 'select' : 'pose'))
                  }
                  run={runPose}
                  preview={preview}
                  settle={settle}
                />
              }
              clips={anims.current}
              roles={roles}
              playing={playing}
              time={clipTime}
              paused={clipPaused}
              locked={locked}
              rigged={skinned}
              rigLive={rigLive}
              onPlayClip={playClip}
              onPreview={previewClip}
              onPause={(on) => {
                view.current?.pauseClip(on);
                setClipPaused(on);
              }}
              onSeek={(t) => {
                view.current?.pauseClip(true);
                setClipPaused(true);
                view.current?.seekClip(t);
                setClipTime(t);
              }}
              onStop={() => playClip(null)}
              keyed={root?.userData.fil?.keys || {}}
              onClipTool={(op, label) => {
                const had = new Set(anims.current.map((c) => c.name));
                // Overlaps are measured from the character at rest: the
                // clip playing stops for the fix, and plays fixed after.
                const fix = op.t === 'clipFix' || op.t === 'motionFix';
                const was = fix ? playingRef.current : null;
                if (fix) playClip(null);
                const step = run([op], label);
                if (was) playClip(was);
                // A clip it made plays in the timeline.
                const made = anims.current.find((c) => !had.has(c.name));
                if (step?.count && made)
                  openTimeline(made.name, { play: true });
                else if (step?.count && op.t === 'clipKeys')
                  openTimeline(op.name);
                if (step?.facts?.length) toast(step.facts[0], { quiet: true });
              }}
              onTimeline={(name) => openTimeline(name)}
              onNewClip={() => {
                const had = new Set(anims.current.map((c) => c.name));
                const step = run(
                  [{ t: 'clipNew', name: 'Clip', seconds: 2 }],
                  'New keyed clip',
                );
                const made = anims.current.find((c) => !had.has(c.name));
                if (step?.count && made) openTimeline(made.name);
              }}
              models={(setup.library || []).filter(
                (a) => a.kind === '3d' && !a.archived && a.id !== asset.id,
              )}
              loadClips={async (id) => {
                const key = await loadLibraryModel(id);
                const got = models.current.get(key);
                if (!skeletonOf(got.root).list.length)
                  throw new Error(
                    'That model has no skeleton to take motion from.',
                  );
                return got.clips.map((c) => c.name);
              }}
              overlaps={overlaps}
              review={
                viewing
                  ? null
                  : {
                      now: clipsReview,
                      run: reviewClipsNow,
                      busy: reviewingClips,
                      fresh: clipsReview?.at === rev,
                    }
              }
              onRetarget={async (id, clipName) => {
                try {
                  const key = await loadLibraryModel(id);
                  const had = new Set(anims.current.map((c) => c.name));
                  const step = run(
                    [{ t: 'clipRetarget', key, clip: clipName }],
                    `Bring ${clipName}`,
                  );
                  const made = anims.current.find((c) => !had.has(c.name));
                  if (step?.count && made)
                    openTimeline(made.name, { play: true });
                } catch (e) {
                  toast(e?.message || 'That motion couldn’t be brought over.', {
                    bad: true,
                  });
                }
              }}
              onRole={(role, name) =>
                run(
                  [
                    {
                      t: 'fil',
                      set: {
                        roles: {
                          ...(rootRef.current.userData.fil?.roles || {}),
                          ...roles,
                          [role]: name,
                        },
                      },
                    },
                  ],
                  `Play uses ${name}`,
                )
              }
              onRename={(name, to) => {
                if (playing === name) playClip(null);
                run([{ t: 'clipname', name, to }], 'Rename motion');
              }}
              onDelete={(name) => {
                if (playing === name) playClip(null);
                run([{ t: 'clipdel', name }], 'Delete motion');
              }}
              onCodeMotions={codeMotions}
              startRun={startRun}
              busyOn={busyOn}
              whyNotRun={whyNotRun}
              priceOf={priceOf}
              RunButton={RunButton}
            />
          )}
          {!sideOver && side === 'render' && (
            <RenderPanel
              cameras={cameras}
              picked={camPick}
              through={through}
              locked={locked}
              busy={rendering}
              previewing={previewing}
              clips={anims.current}
              keyedCams={Object.entries(root?.userData.fil?.keys || {})
                .filter(([, k]) =>
                  Object.values(k.tracks).some((tr) => tr.kind === 'camera'),
                )
                .map(([name]) => name)}
              steps={
                root
                  ? sequenceSteps(root).map((st) => ({
                      ...st,
                      words: stepWords(root, st, (id) =>
                        byId(root, id) ? displayName(byId(root, id)) : 'A part',
                      ),
                    }))
                  : []
              }
              timelines={
                root
                  ? timelinesOf(root)
                      .filter(hasKeys)
                      .map((tl) => ({
                        id: tl.id,
                        name: tl.name,
                        camera: Object.values(tl.tracks).some(
                          (tr) => tr.kind === 'camera',
                        ),
                        length: tl.length,
                        frame: tl.frame,
                      }))
                  : []
              }
              canEdit={!!setup.addRenderEdit}
              want={renderWant}
              onPick={setCamPick}
              onLook={lookThrough}
              onAdd={addCamera}
              onSet={(id, set, label) => run([{ t: 'camSet', id, set }], label)}
              onPreviewSet={(id, set, label) =>
                preview({ t: 'camSet', id, set }, label)
              }
              settle={settle}
              onDelete={(id) => {
                if (through === id) lookThrough(null);
                run([{ t: 'camDel', id }], 'Delete camera');
              }}
              onToView={(id) => {
                const at = view.current?.getView();
                if (at)
                  run(
                    [
                      {
                        t: 'camSet',
                        id,
                        set: { position: at.position, target: at.target },
                      },
                    ],
                    'Move camera to the view',
                  );
              }}
              onPreview={previewMove}
              onRender={renderOut}
              onStop={() => (stopRender.current = true)}
              {...storyProps()}
            />
          )}
          {!sideOver && side === 'agent' && (
            <Boundary
              name="the 3D agent"
              fallback={(error) => (
                <PartTrouble what="The agent" error={error} />
              )}
            >
              <Model3dAgent
                agent={agent}
                a={setup.agent || null}
                picked={sel.map((o) => displayName(o))}
                onUnpick={() => setSelected([])}
                locked={locked}
                lockedWhy={
                  previewOn
                    ? 'Click Done to stop the preview and ask the agent.'
                    : null
                }
                canUndo={(stepId) =>
                  !!stepId && past.current.some((x) => x.id === stepId)
                }
                onUndo={undoStep}
                runOf={(key) => runs.find((r) => r.key === key)}
                offerRun={offerRun}
                priceOf={priceOf}
                whyNotRun={whyNotRun}
                RunButton={RunButton}
                runWords={runWords}
                RUNS={RUNS}
              />
            </Boundary>
          )}
          {showHist && (
            <div className="m3-hist">
              <DesignHistory
                load={loadHistory}
                more={moreHistory}
                current={current?.id}
                viewing={viewing?.row.assetId || null}
                // Changes not saved yet are saved first.
                onView={async (v) => {
                  if (
                    v &&
                    !viewing &&
                    dirty &&
                    !(await autosave.flush({ force: true }))
                  )
                    return toast(
                      'Your changes couldn’t be saved, so the version can’t be shown. Try again.',
                      { bad: true },
                    );
                  viewVersion(v);
                }}
                onClose={() => {
                  if (viewing) backToCurrent();
                  setShowHist(false);
                }}
                nameOf={setup.history.nameOf}
                refresh={histRev}
              />
            </div>
          )}
        </aside>
      </div>
      {playMode && (
        <PlayView
          source={rootRef.current}
          clips={anims.current}
          roles={rootRef.current.userData.fil?.roles}
          name={asset.name?.replace(/\.glb$/i, '') || 'Character'}
          fileSrc={fileSource}
          onExit={() => setPlayMode(false)}
        />
      )}
      {leave && (
        <div
          className="m3-ask"
          role="alertdialog"
          aria-modal="true"
          aria-label="Changes not saved"
        >
          <div className="m3-ask-b">
            <b>
              Your latest changes to{' '}
              {asset.name?.replace(/\.glb$/i, '') || 'this model'} aren’t saved
            </b>
            <p>Saving them didn’t work. Try again, or leave without them.</p>
            <div className="m3-ask-acts">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  autosave.drop();
                  setLeave(false);
                  past.current = [];
                  setSavedAt(0);
                  onDirty?.(false);
                  onClose();
                }}
              >
                Leave without them
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setLeave(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                autoFocus
                disabled={saving}
                onClick={async () => {
                  if (await leaving()) {
                    setLeave(false);
                    onClose();
                  }
                }}
              >
                {saving ? <span className="spin" /> : null}
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** What merging the whole model would do (merge.js), for the agent. */
function mergeFact(r, anims) {
  try {
    return mergeWords(mergePreview(r, 'all', { anims, name: displayName }));
  } catch {
    return undefined;
  }
}

/** Triangles drawn under `o` (Detail's counts). */
const trisIn = (o) => {
  let n = 0;
  o?.traverseVisible((x) => {
    if (x.isMesh)
      n +=
        ((x.geometry.index
          ? x.geometry.index.count
          : x.geometry.attributes.position.count) /
          3) *
        (x.isInstancedMesh ? x.count : 1);
  });
  return Math.round(n);
};
/** A computed CSS colour as rgb() a canvas takes ("color(srgb r g b)" too). */
function plainColor(c) {
  const m = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(c || '');
  return m
    ? `rgb(${m
        .slice(1, 4)
        .map((v) => Math.round(+v * 255))
        .join(', ')})`
    : c || '#111';
}
const mbOf = (b) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;

/** Detail: fewer triangles (Simplify, keeping a share of them) or more
    (Subdivide, smooth or flat), for part `id` or 'all'. Folded at first. */
function DetailSection({
  id,
  target,
  locked,
  changeDetail,
  detailBusy,
  skinned,
  children = null,
}) {
  const [keep, setKeep] = useState(50);
  const [smooth, setSmooth] = useState(true);
  const n = trisIn(target);
  if (!n) return null;
  return (
    <Section
      id="detail"
      title="Detail"
      summary={`${n.toLocaleString('en-US')} triangles`}
      open={false}
    >
      <p className="m3-note">
        {n.toLocaleString('en-US')} triangles.{' '}
        {skinned
          ? 'Its skin, motions and textures stay as they are.'
          : 'Its textures and colours stay as they are.'}
      </p>
      <Slide
        label="Keep"
        value={keep}
        min={5}
        max={95}
        step={5}
        unit="%"
        disabled={locked}
        onPreview={setKeep}
        onCommit={() => {}}
      />
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm"
          disabled={locked || !!detailBusy}
          onClick={() =>
            changeDetail({ t: 'simplify', id, keep: keep / 100 }, 'Simplify')
          }
        >
          {detailBusy === 'simplify' ? (
            <span className="spin" />
          ) : (
            <Icon name="minus" />
          )}
          Simplify to{' '}
          {Math.max(1, Math.round((n * keep) / 100)).toLocaleString('en-US')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={locked || !!detailBusy}
          onClick={() =>
            changeDetail(
              { t: 'subdivide', id, smooth },
              smooth ? 'Subdivide' : 'Subdivide flat',
            )
          }
        >
          {detailBusy === 'subdivide' ? (
            <span className="spin" />
          ) : (
            <Icon name="plus" />
          )}
          Subdivide
        </button>
      </div>
      <Toggle
        label="Smooth as it subdivides"
        on={smooth}
        disabled={locked}
        onFlip={setSmooth}
      />
      {children}
    </Section>
  );
}

/** Merge into one (merge.js): parts `ids` ('all': the whole model) joined
    into one mesh with one material over an atlas of their textures, so a
    game engine draws them once; the atlas's size from Stats' target until
    one is picked. What stays apart, and why, is said before it's done. */
function MergeBox({ ids, root, rev, locked, run, budget, anims }) {
  const { toast } = useUI();
  const [size, setSize] = useState(null);
  const [busy, setBusy] = useState(false);
  const key = ids === 'all' ? 'all' : ids.join(',');
  const plan = useMemo(() => {
    try {
      return root
        ? mergePreview(root, ids, { anims, name: displayName })
        : null;
    } catch {
      return null;
    }
    // (Again when the scene changes, or the parts picked do.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, rev, key]);
  if (!plan) return null;
  const atlas = size || atlasFor(budget);
  const merge = () => {
    setBusy(true);
    const was = plan.drawn;
    // A moment for the button to show it's working: the atlas takes one.
    setTimeout(() => {
      try {
        const step = run([{ t: 'merge', ids, size: atlas }], 'Merge into one', {
          select: true,
        });
        if (step?.count)
          toast(
            `Merged into one: ${was.toLocaleString('en-US')} → ${mergePreview(root, 'all', { anims, name: displayName }).drawn.toLocaleString('en-US')} draw calls`,
            { quiet: true },
          );
      } finally {
        setBusy(false);
      }
    }, 30);
  };
  return (
    <div className="m3-merge">
      {ids === 'all' && <h4 className="m3-sub">Merge into one</h4>}
      <Seg
        label="Atlas"
        value={String(atlas)}
        options={{ 1024: '1K', 2048: '2K', 4096: '4K' }}
        disabled={locked || !plan.merged}
        onPick={(v) => setSize(+v)}
      />
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm"
          disabled={locked || busy || !plan.merged}
          onClick={merge}
        >
          {busy ? <span className="spin" /> : <Icon name="mesh" />}
          Merge into one
        </button>
      </div>
      <p className="m3-note">{mergeWords(plan)}</p>
    </div>
  );
}

/** The skeleton in Layers, under the parts: a row for each bone, folded
    away until opened. Picking one poses it. */
function SkeletonRows({ root, rev, picked, onPick }) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => {
    const out = [];
    const walk = (o, depth) => {
      for (const c of o.children) {
        if (c.isBone) {
          out.push({ name: c.name, depth });
          walk(c, depth + 1);
        } else walk(c, depth);
      }
    };
    if (root) walk(root, 0);
    return out;
  }, [root, rev]);
  if (!rows.length) return null;
  return (
    <>
      <button
        type="button"
        className="m3-row m3-skel-h"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={open ? 'chev-d' : 'chev-r'} />
        <span>Skeleton</span>
        <small>{rows.length} bones</small>
      </button>
      {open &&
        rows.map((r) => (
          <div
            key={r.name}
            role="treeitem"
            aria-selected={picked === r.name}
            className={'m3-row m3-bone' + (picked === r.name ? ' on' : '')}
            style={{ '--d': Math.min(r.depth, 8) + 1 }}
            onClick={() => onPick(r.name)}
          >
            <Icon name="bone" />
            <span className="lv-ellipsis">{r.name}</span>
          </div>
        ))}
    </>
  );
}

/** The model's cameras in Layers (shots.js): a click picks one in Render,
    the eye looks through it, a double-click renames it. */
function CameraRows({
  cameras,
  picked,
  through,
  locked,
  onPick,
  onLook,
  onRename,
}) {
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState(null);
  return (
    <>
      <button
        type="button"
        className="m3-row m3-skel-h"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={open ? 'chev-d' : 'chev-r'} />
        <span>Cameras</span>
        <small>{cameras.length}</small>
      </button>
      {open &&
        cameras.map((c) => (
          <div
            key={c.id}
            role="treeitem"
            aria-selected={picked === c.id}
            className={'m3-row m3-cam' + (picked === c.id ? ' on' : '')}
            style={{ '--d': 1 }}
            onClick={() => !locked && onPick(c.id)}
            onDoubleClick={() => !locked && setRenaming(c.id)}
          >
            <Icon name="camera" />
            {renaming === c.id ? (
              <input
                className="m3-rename"
                autoFocus
                defaultValue={c.name}
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => {
                  const name = e.currentTarget.value.trim();
                  setRenaming(null);
                  if (name && name !== c.name) onRename(c.id, name);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setRenaming(null);
                  }
                }}
              />
            ) : (
              <span className="lv-ellipsis">{c.name}</span>
            )}
            <button
              type="button"
              className="m3-eye"
              aria-label={
                through === c.id
                  ? `Stop looking through ${c.name}`
                  : `Look through ${c.name}`
              }
              aria-pressed={through === c.id}
              data-tip={
                through === c.id ? 'Stop looking through' : 'Look through'
              }
              disabled={locked}
              onClick={(e) => {
                e.stopPropagation();
                onLook(through === c.id ? null : c.id);
              }}
            >
              <Icon name="scan-eye" />
            </button>
          </div>
        ))}
    </>
  );
}

const drawsAny = (o) => {
  let d = false;
  o.traverse((x) => (d ||= !!x.isMesh));
  return d;
};

/** Several parts made one (csg.js): joined, the others cut out of the
    first picked, or only where they overlap. */
function CombineSection({ sel, locked, run }) {
  const { toast } = useUI();
  const [busy, setBusy] = useState(null);
  const first = displayName(sel[0]);
  const combine = async (mode) => {
    setBusy(mode);
    try {
      await csgReady();
      // A moment for the button to show it's working on large parts.
      await new Promise((ok) => setTimeout(ok, 30));
      run(
        [{ t: 'combine', ids: sel.map((o) => o.userData.fid), mode }],
        COMBINE_MODES[mode],
        { select: true },
      );
    } catch (e) {
      toast(e?.message || 'Those parts couldn’t be combined.', { bad: true });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section id="combine" title="Combine" summary="Join, cut out, overlap">
      <div className="m3-acts">
        {Object.entries(COMBINE_MODES).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            className="btn btn-sm"
            disabled={locked || !!busy}
            onClick={() => combine(mode)}
          >
            {busy === mode && <span className="spin" />}
            {label}
          </button>
        ))}
      </div>
      <p className="m3-note">
        Into one part named {first}. Cut out takes the others out of {first},
        the part picked first.
      </p>
    </Section>
  );
}

/** The picked part: its place, its look, copies and a scatter of it, its
    detail and what Tripo can do to it, the ones used less folded away.
    Several picked: arranged together. Nothing picked: the whole model, what
    it's made of (Stats), its detail and Tripo's runs on all of it. */
function PartPanel({
  interact,
  onAsk,
  sel,
  one,
  rev,
  locked,
  skinned,
  run,
  preview,
  settle,
  frame,
  startRun,
  busyOn,
  whyNotRun,
  priceOf,
  modelName,
  changeDetail,
  detailBusy,
  root,
  drop,
  dropping,
  stats,
  print,
  concept,
  merging,
  texts,
  videos,
  particles,
  chooseVideo,
  eye,
  select,
  capturePage,
  rebuild,
  bend,
  pivoting,
  onPivotTool,
  chooseImage,
  choosePicture,
  edit,
}) {
  const tools = {
    skinned,
    locked,
    startRun,
    busyOn,
    whyNotRun,
    priceOf,
    RunButton,
  };
  const [makeWords, setMakeWords] = useState('');
  const [finish, setFinish] = useState(false);
  const [skinWords, setSkinWords] = useState('');
  const id = one?.userData.fid;
  const mesh = useMemo(() => {
    let m = null;
    one?.traverse((x) => (m ||= x.isMesh ? x : null));
    return m;
  }, [one]);
  const mat = mesh
    ? Array.isArray(mesh.material)
      ? mesh.material[0]
      : mesh.material
    : null;
  const scatter = one?.userData.scatter || null;
  // What a scatter can go over (the parts there are, but itself), and the
  // floor it covers when it isn't given (about three times what's there).
  const surfaces = useMemo(
    () =>
      root && one
        ? Object.fromEntries(
            layerRows(root)
              .filter((r) => r.id !== id && !r.scatter)
              .map((r) => [r.id, r.name]),
          )
        : {},
    [root, one, id],
  );
  const spread = useMemo(() => {
    if (!root || !one) return 1;
    const b = worldBox(root).getSize(new Vector3());
    return Math.round(Math.max(b.x, b.z, 0.2) * 3 * 100) / 100;
  }, [root, one]);
  // Worn on a rigged body, or near it: it can bend with the body (bind.js).
  const bends = !!one && bendsWithBody(one);
  const bendable = useMemo(
    () =>
      !!root &&
      !!one &&
      !bends &&
      !scatter &&
      !one.userData.emitter &&
      nearBody(root, one),
    [root, one, rev, bends, scatter],
  );
  // The bone it rides, by what it is (the chest), else its name.
  let rides = null;
  for (let x = one?.parent; x && !rides; x = x.parent) if (x.isBone) rides = x;
  if (rides) {
    const role = Object.entries(skeletonOf(root).roles).find(
      ([, b]) => b === rides,
    )?.[0];
    rides = role
      ? 'the ' + role.replace(/([A-Z])/g, ' $1').toLowerCase()
      : rides.name;
  }
  const xf = (axis, k, v) => {
    const now =
      k === 'p'
        ? one.position.toArray()
        : k === 's'
          ? one.scale.toArray()
          : [one.rotation.x, one.rotation.y, one.rotation.z].map(
              (r) => (r * 180) / Math.PI,
            );
    now[axis] = v;
    run(
      [{ t: 'xf', id, [k]: now }],
      k === 'p' ? 'Move' : k === 'r' ? 'Rotate' : 'Scale',
    );
  };
  const deg = (r) => (r * 180) / Math.PI;
  /** A button in a section's header: an icon, named by its tip. */
  const act = (label, icon, onClick, { key, disabled = locked } = {}) => (
    <button
      key={label}
      type="button"
      className="fz-ib"
      aria-label={label}
      data-tip={label}
      data-key={key}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
  // Editing a part's shape by hand: its points, edges and faces first.
  const editing = edit && <MeshEditSection {...edit} locked={locked} />;
  if (!sel.length)
    return (
      <div className="m3-panel">
        {editing}
        <Section title={modelName}>
          <p className="m3-note">
            Pick a part in the view or in Layers to edit it.
          </p>
        </Section>
        {concept && <ConceptSection concept={concept} locked={locked} />}
        {/* The scene's own interactions, on no part, and its variables. */}
        {root && (
          <InteractionsSection
            one={null}
            root={root}
            rows={interact.rows}
            clips={interact.clips}
            cameras={interact.cameras}
            run={run}
            locked={locked}
            onTry={interact.onTry}
            chooseSound={interact.chooseSound}
            hear={interact.hear}
          />
        )}
        {root && <VariablesSection root={root} run={run} locked={locked} />}
        <StatsSection root={root} rev={rev} locked={locked} {...stats} />
        {print && <PrintSection print={print} locked={locked} />}
        <DetailSection
          id="all"
          target={root}
          locked={locked}
          changeDetail={changeDetail}
          detailBusy={detailBusy}
          skinned={skinned}
        >
          <MergeBox
            ids="all"
            root={root}
            rev={rev}
            locked={locked}
            run={run}
            {...merging}
          />
        </DetailSection>
        <Section
          id="tripo-model"
          title="Remake with Tripo"
          summary="Retexture, split"
          open={false}
        >
          {skinned && (
            <p className="m3-note">
              It’s rigged: a model Tripo makes from it won’t be, so rig it again
              on the canvas after. To paint it in a style and keep its rig, use
              Repaint under Scene › Style.
            </p>
          )}
          <textarea
            className="m3-words"
            rows={2}
            placeholder="New surfaces, e.g. weathered bronze with green patina"
            value={skinWords}
            maxLength={1000}
            onChange={(e) => setSkinWords(e.target.value)}
          />
          <div className="m3-acts">
            <RunButton
              kind="texture"
              why={
                whyNotRun('texture') ||
                (!skinWords.trim()
                  ? 'Say what its surfaces should be first'
                  : null)
              }
              busy={busyOn('texture', null)}
              onRun={() =>
                startRun({
                  kind: 'texture',
                  part: null,
                  prompt: skinWords.trim(),
                })
              }
            />
            <RunButton
              kind="split"
              why={whyNotRun('split')}
              busy={busyOn('split', null)}
              onRun={() => startRun({ kind: 'split', part: null })}
            />
          </div>
        </Section>
        <RetopoSection part={null} {...tools} />
        <UpscaleSection part={null} {...tools} />
      </div>
    );
  if (!one) {
    const ids = sel.map((o) => o.userData.fid);
    return (
      <div className="m3-panel">
        {editing}
        <Section
          title={`${sel.length} parts`}
          actions={[
            act(
              'Group',
              'group',
              () => run([{ t: 'group', ids }], 'Group', { select: true }),
              { key: '⌘G' },
            ),
            act(
              'Hide',
              'eye-off',
              () =>
                run(
                  sel.map((o) => ({
                    t: 'vis',
                    id: o.userData.fid,
                    v: !o.visible,
                  })),
                  'Hide',
                ),
              { key: 'H' },
            ),
            act(
              'Delete',
              'trash',
              () =>
                run(
                  ids.map((x) => ({ t: 'del', id: x })),
                  'Delete',
                ),
              { key: '⌫' },
            ),
          ]}
        />
        <ArrangeSection
          ids={ids}
          locked={locked}
          run={run}
          drop={drop}
          dropping={dropping}
        />
        <CombineSection sel={sel} locked={locked} run={run} />
        <Section
          id="merge"
          title="Merge into one"
          summary="One mesh, one material"
        >
          <MergeBox
            ids={ids}
            root={root}
            rev={rev}
            locked={locked}
            run={run}
            {...merging}
          />
        </Section>
      </div>
    );
  }
  const color = mat?.color ? '#' + mat.color.getHexString() : '#ffffff';
  const glow = mat?.emissive ? '#' + mat.emissive.getHexString() : '#000000';
  const group = !one.isMesh && !scatter && one.children.length > 0;
  // Made by code, or a piece of what code made: built again from its code.
  let built = null;
  for (let o = one; o && o !== root && !built; o = o.parent)
    if (o.userData?.build && o.userData.fid) built = o;
  return (
    <div className="m3-panel">
      <Section
        title={<span className="lv-ellipsis">{displayName(one)}</span>}
        actions={[
          onAsk && act('Agent', 'sparkle', onAsk, { disabled: false }),
          act('Focus', 'crosshair', frame, { key: 'F', disabled: false }),
          act(
            'Duplicate',
            'dup',
            () => run([{ t: 'dup', id }], 'Duplicate', { select: true }),
            { key: '⌘D' },
          ),
          group &&
            act(
              'Ungroup',
              'layers',
              () => run([{ t: 'ungroup', id }], 'Ungroup'),
              { key: '⇧⌘G' },
            ),
          one.isMesh &&
            !one.isInstancedMesh &&
            act('Pieces', 'scissors', () =>
              run([{ t: 'loose', id }], 'Separate pieces', { select: true }),
            ),
          act('Delete', 'trash', () => run([{ t: 'del', id }], 'Delete'), {
            key: '⌫',
          }),
        ].filter(Boolean)}
      />
      {editing}
      {SHAPE_KINDS[one.userData.shape] && (
        <ShapeSection
          key={id}
          one={one}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
        />
      )}
      {skinned && !one.isBone && (
        <SwingSection key={'sw' + id} part={one} locked={locked} run={run} />
      )}
      {built && built === one && !one.isBone && (
        <RigPersonSection
          key={'rp' + id}
          part={one}
          locked={locked}
          run={run}
        />
      )}
      {built && (
        <BuildSection
          key={'b' + built.userData.fid}
          part={built}
          piece={built !== one}
          busy={rebuild.busy === built.userData.fid}
          disabled={locked || rebuild.disabled || !!rebuild.busy}
          onRegrow={(values, code) =>
            rebuild.run(built.userData.fid, values, code)
          }
        />
      )}
      {one.userData.shape === 'text' && one.isMesh && (
        <TextAnimSection
          key={'ta' + id}
          id={id}
          root={root}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
          texts={texts}
        />
      )}
      {one.userData.emitter && (
        <ParticleSection
          key={'pt' + id}
          id={id}
          one={one}
          root={root}
          rows={interact.rows}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
          particles={particles}
          choosePicture={choosePicture}
        />
      )}
      {!one.isBone && (
        <StatesSection
          one={one}
          root={root}
          stateEdit={interact.stateEdit}
          onEdit={interact.onEdit}
          run={run}
          locked={locked}
        />
      )}
      <Section title="Transform">
        {[
          ['Position', 'p', one.position.toArray(), 0.01],
          [
            'Rotation',
            'r',
            [one.rotation.x, one.rotation.y, one.rotation.z].map(deg),
            1,
          ],
          ['Scale', 's', one.scale.toArray(), 0.01],
        ].map(([label, k, v, step]) => (
          <div key={k} className="m3-vec">
            <span>{label}</span>
            {['X', 'Y', 'Z'].map((ax, i) => (
              <Num
                key={ax}
                label={ax}
                value={v[i]}
                step={step}
                disabled={locked}
                onCommit={(n) => xf(i, k, n)}
              />
            ))}
          </div>
        ))}
        {!one.isBone && (
          <PivotRow
            key={'pv' + id}
            one={one}
            id={id}
            root={root}
            locked={locked}
            run={run}
            pivoting={pivoting}
            onTool={onPivotTool}
          />
        )}
        <PlaceButtons
          ids={[id]}
          locked={locked}
          run={run}
          drop={drop}
          dropping={dropping}
        />
      </Section>
      {(bends || bendable) && (
        <Section title="On the body">
          <p className="m3-note">
            {bends
              ? 'It bends with the body as it moves.'
              : rides
                ? `It moves with ${rides} in one piece.`
                : 'It stays put as the body moves.'}
          </p>
          <div className="m3-acts">
            <button
              type="button"
              className="btn btn-sm"
              disabled={locked || bend.busy}
              onClick={() => bend.run(id, !bends)}
            >
              {bend.busy ? (
                <span className="spin" />
              ) : (
                <Icon name={bends ? 'pin' : 'spline'} />
              )}
              {bends ? 'Keep it stiff' : 'Bend with the body'}
            </button>
          </div>
        </Section>
      )}
      {scatter && (
        <ScatterSection
          key={id}
          id={id}
          set={scatter}
          parts={surfaces}
          spread={spread}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
        />
      )}
      {mat && (
        <Section
          id="material"
          title="Material"
          summary={mat.map ? 'Textured' : color}
        >
          <ColorWell
            label="Colour"
            value={color}
            disabled={locked}
            onPreview={(v) => preview({ t: 'mat', id, color: v })}
            onCommit={settle}
          >
            {mat.map && (
              <button
                type="button"
                className="fz-ib"
                data-tip="Remove texture"
                aria-label="Remove texture"
                disabled={locked}
                onClick={() =>
                  run([{ t: 'mat', id, map: false }], 'Remove texture')
                }
              >
                <Icon name="eraser" />
              </button>
            )}
          </ColorWell>
          <Slide
            label="Metal"
            value={mat.metalness}
            disabled={locked}
            onPreview={(v) => preview({ t: 'mat', id, metalness: v })}
            onCommit={settle}
          />
          <Slide
            label="Rough"
            value={mat.roughness}
            disabled={locked}
            onPreview={(v) => preview({ t: 'mat', id, roughness: v })}
            onCommit={settle}
          />
          <Slide
            label="Opacity"
            value={mat.opacity}
            disabled={locked}
            onPreview={(v) => preview({ t: 'mat', id, opacity: v })}
            onCommit={settle}
          />
          <ColorWell
            label="Glow"
            value={glow}
            disabled={locked}
            onPreview={(v) =>
              preview({
                t: 'mat',
                id,
                emissive: v,
                emissiveIntensity: Math.max(1, mat.emissiveIntensity || 1),
              })
            }
            onCommit={settle}
          />
          <div className="m3-finishes" role="group" aria-label="Finishes">
            {Object.entries(FINISHES).map(([k, x]) => (
              <button
                key={k}
                type="button"
                aria-label={x.label}
                data-tip={x.label}
                disabled={locked}
                onClick={() =>
                  run([{ t: 'mat', id, finish: k }], `Finish: ${x.label}`)
                }
              >
                <i style={{ background: finishSwatch(k) }} />
              </button>
            ))}
          </div>
          <button
            type="button"
            className="m3-more"
            aria-expanded={finish}
            onClick={() => setFinish((o) => !o)}
          >
            <Icon name={finish ? 'chev-d' : 'chev-r'} />
            Clearcoat, sheen, glass and more
          </button>
          {finish &&
            Object.entries(PHYSICAL).map(([k, x]) => (
              <Slide
                key={k}
                label={x.label}
                value={mat[k] ?? x.off}
                min={x.min}
                max={x.max}
                disabled={locked}
                onPreview={(v) => preview({ t: 'mat', id, [k]: v })}
                onCommit={settle}
              />
            ))}
          {finish && (mat.sheen || 0) > 0 && (
            <ColorWell
              label="Sheen tint"
              value={
                mat.sheenColor ? '#' + mat.sheenColor.getHexString() : '#ffffff'
              }
              disabled={locked}
              onPreview={(v) => preview({ t: 'mat', id, sheenColor: v })}
              onCommit={settle}
            />
          )}
        </Section>
      )}
      {mat && (
        <LayerSection
          key={'layers' + id}
          id={id}
          root={root}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
          choose={chooseImage}
        />
      )}
      {mat && capturePage && (
        <WebSection
          key={'web' + id}
          id={id}
          root={root}
          locked={locked}
          run={run}
          capture={capturePage}
          eye={eye}
          select={select}
        />
      )}
      {mat && (
        <VideoSection
          key={'vid' + id}
          id={id}
          root={root}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
          videos={videos}
          choose={chooseVideo}
          eye={eye}
          select={select}
        />
      )}
      {mat && (
        <ShaderSection
          id={id}
          root={root}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
        />
      )}
      {mat && (
        <ParticleSection
          key={'pt' + id}
          id={id}
          one={one}
          root={root}
          rows={interact.rows}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
          particles={particles}
          choosePicture={choosePicture}
        />
      )}
      {!one.isBone && !scatter && !one.userData.emitter && (
        <PhysicsSection
          key={'ph' + id}
          id={id}
          one={one}
          root={root}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
          onTry={interact.onTry}
        />
      )}
      {!one.isBone && (
        <InteractionsSection
          one={one}
          root={root}
          rows={interact.rows}
          clips={interact.clips}
          cameras={interact.cameras}
          run={run}
          locked={locked}
          onTry={interact.onTry}
          chooseSound={interact.chooseSound}
          hear={interact.hear}
        />
      )}
      {!one.isBone && (
        <VariablesSection root={root} run={run} locked={locked} />
      )}
      {!scatter && !one.userData.emitter && (
        <CopiesSection
          id={id}
          widthOf={() => worldBox(one).getSize(new Vector3()).x || 1}
          locked={locked}
          run={run}
        />
      )}
      {!scatter && !one.userData.emitter && (
        <ScatterSection
          key={'new' + id}
          id={id}
          parts={surfaces}
          spread={spread}
          locked={locked}
          run={run}
          preview={preview}
          settle={settle}
        />
      )}
      {!one.userData.emitter && (
        <DetailSection
          id={id}
          target={one}
          locked={locked}
          changeDetail={changeDetail}
          detailBusy={detailBusy}
          skinned={skinned}
        />
      )}
      {!scatter && !one.userData.emitter && (
        <Section
          id="tripo-part"
          title="Remake with Tripo"
          summary="Make again, retexture, split"
          open={false}
        >
          {one.isSkinnedMesh || one.parent?.isBone ? (
            <p className="m3-note">
              What Tripo makes goes in its place and follows the bone it moves
              with most.
            </p>
          ) : null}
          <textarea
            className="m3-words"
            rows={2}
            placeholder={`A new ${displayName(one).toLowerCase()}, e.g. a round wooden shield with an iron rim`}
            value={makeWords}
            maxLength={1000}
            onChange={(e) => setMakeWords(e.target.value)}
          />
          <div className="m3-acts">
            <RunButton
              kind="part"
              why={
                whyNotRun('part') ||
                (!makeWords.trim() ? 'Say what it should be first' : null)
              }
              busy={busyOn('part', id)}
              onRun={() =>
                startRun({ kind: 'part', part: id, prompt: makeWords.trim() })
              }
            />
            <RunButton
              kind="texture"
              why={
                whyNotRun('texture') ||
                (!makeWords.trim()
                  ? 'Say what its surface should be first'
                  : null)
              }
              busy={busyOn('texture', id)}
              onRun={() =>
                startRun({
                  kind: 'texture',
                  part: id,
                  prompt: makeWords.trim(),
                })
              }
            />
            <RunButton
              kind="split"
              why={whyNotRun('split')}
              busy={busyOn('split', id)}
              onRun={() => startRun({ kind: 'split', part: id })}
            />
          </div>
        </Section>
      )}
      {!scatter && !one.userData.emitter && (
        <RetopoSection part={id} {...tools} />
      )}
      {!scatter && !one.userData.emitter && (
        <UpscaleSection part={id} {...tools} />
      )}
    </div>
  );
}

/** Part › Rig as a person (rigBuild.js), for a person built in code: a
    skeleton with Mixamo's names fitted to it (its joints read off its box,
    or as the agent gave them) and every mesh in it skinned to it, so it
    poses and takes motions. Shown on a built part of three meshes or more
    with no skeleton yet. */
function RigPersonSection({ part, locked, run }) {
  let meshes = 0,
    rigged = false;
  part.traverse((o) => {
    if (o.isMesh) meshes++;
    rigged ||= !!o.isBone || !!o.isSkinnedMesh;
  });
  if (rigged || meshes < 3) return null;
  return (
    <Section
      id="m3-rig-person"
      title="Rig as a person"
      summary="Free"
      open={false}
    >
      <p className="m3-note">
        For a person built in code, standing and facing front: a skeleton is
        fitted to it and every piece skinned to it, so it poses, takes motions
        (Motion › Make by code) and exports as VRM. Rig it once its pieces are
        final: building it again takes the rig off.
      </p>
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm"
          disabled={locked}
          onClick={() =>
            run(
              [{ t: 'rigHumanoid', id: part.userData.fid }],
              'Rig as a person',
            )
          }
        >
          <Icon name="bone" />
          Rig as a person
        </button>
      </div>
    </Section>
  );
}

/** Part › Swing (springs.js): a worn piece (hair, a scarf, a cape) that
    swings as the character moves, with how stiff, slowed and heavy it is.
    Shown on a piece worn on a rigged character (on a bone, or bending with
    the body), and on a rigged person itself: its own cloth (a cape made
    with it as one model, springs.js clothOf) swings from its hips. */
function SwingSection({ part, locked, run }) {
  // (A character's cloth keeps its settings on its body mesh.)
  let holder = part.userData.springs ? part : null;
  if (!holder)
    part.traverse((o) => (holder ||= o.userData?.springs?.cloth ? o : null));
  const sp = holder?.userData.springs || null;
  // What's being dragged, set on letting go.
  const [draft, setDraft] = useState({});
  let worn = false;
  for (let x = part.parent; x; x = x.parent) worn ||= !!x.isBone;
  let skinnedHere = false,
    bones = false;
  part.traverse((o) => {
    skinnedHere ||= !!o.isSkinnedMesh;
    bones ||= !!o.isBone;
  });
  worn ||= skinnedHere && !!part.userData?.bends;
  // A rigged person itself (its legs and hips), not gear worn on it.
  let person = false;
  if (!worn && skinnedHere) {
    let gear = false;
    for (let x = part; x; x = x.parent)
      gear ||= !!(x.userData?.bends || x.userData?.gear || x.userData?.worn);
    if (!gear)
      part.traverse((o) => {
        if (person || !o.isSkinnedMesh || !o.skeleton) return;
        const roles = boneRoles(
          o.skeleton.bones.map((b) => b.name),
          o.skeleton.bones,
        );
        person = !!(
          roles.hips &&
          roles.leftThigh &&
          roles.rightThigh &&
          roles.leftShin &&
          roles.rightShin
        );
      });
  }
  const cloth = !!sp?.cloth || (!sp && person);
  if (!sp && !person && (!worn || bones)) return null;
  const on = !!sp && !sp.off;
  const slide = (k, label) => (
    <Slide
      label={label}
      value={draft[k] ?? sp[k]}
      disabled={locked}
      onPreview={(v) => setDraft((d) => ({ ...d, [k]: v }))}
      onCommit={() => {
        if (draft[k] != null && draft[k] !== sp[k])
          run([{ t: 'swing', id: part.userData.fid, [k]: draft[k] }], 'Swing');
        setDraft((d) => ({ ...d, [k]: undefined }));
      }}
    />
  );
  return (
    <Section
      id="m3-swing"
      title="Swing"
      summary={on ? 'Swings' : 'Off'}
      open={!!sp}
    >
      <p className="m3-note">
        {cloth
          ? 'A cape or a long coat made with the character, as one model: what hangs clear behind its legs swings from its hips as it moves, kept out of the legs; the rest stays as it’s rigged.'
          : 'Hair, a scarf or a cape that swings as the character moves: bones put down it from where it hangs, pulled back to its shape, slowed and pulled down, kept out of the head and body.'}
      </p>
      <Toggle
        label={cloth ? 'Its cloth swings' : 'Swings with motion'}
        on={on}
        disabled={locked}
        onFlip={(v) =>
          run(
            [{ t: 'swing', id: part.userData.fid, on: v }],
            v ? 'Swing on' : 'Swing off',
          )
        }
      />
      {on && (
        <>
          {slide('stiffness', 'Stiffness')}
          {slide('drag', 'Drag')}
          {slide('gravity', 'Gravity')}
        </>
      )}
    </Section>
  );
}
