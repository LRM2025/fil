import { money } from '../../data/money.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Boundary, Icon, PartTrouble, useUI } from '../ui.jsx';
import { FilMenu } from '../design/FilMenu.jsx';
import { EditorTitle } from '../design/DesignPages.jsx';
import * as E from './edit.js';
import {
  fontNamesOf,
  fontsOf,
  fromGroup,
  keyAt,
  keyableFor,
  placeOf,
  setKeyed,
  valueAt,
  withKey,
  withoutKey,
  TRANS_DUR,
  TRANSITIONS,
} from './frame.js';
import { setCropAt, toggleCropKey } from './keys.js';
import { moveKeys, withEase } from './keys.js';
import { drawnPoints, withDrawn } from './paths.js';
import { SPLIT_DUR, cutInto, splitRoom, withSplit } from './splits.js';
import { RAMPS, ramped } from './speedMap.js';
import { useFonts } from '../fontLoader.js';
import { useMissingFonts } from '../localFonts.js';
import { MissingFonts } from '../design/FontPicker.jsx';
import TranslateNote from './TranslateNote.jsx';
import { MediaStore } from './media.js';
import { covers, isMatteId, matteRange } from './matteCloud.js';
import { Player } from './player.js';
import { editFrame, pictureOf } from './render.js';
import { frameWord } from './frames.js';
import { fileOf } from '../ImageTools.jsx';
import Timeline, { HEAD_W, MIN_PPS, MAX_PPS } from './Timeline.jsx';
import Stage, { boxesOf, restOf } from './Stage.jsx';
import VideoInspector from './VideoInspector.jsx';
import MediaPanel from './MediaPanel.jsx';
import { INSERTS, INSERT_BY_ID, itemOf, ownItem, isKit } from './inserts.js';
import { keepHere } from './fileCache.js';
import { Keeper } from './keeper.js';
import {
  ClashNotes,
  SAY_MS,
  clashWords,
  isRecent,
  lostHere,
  noteMine,
  receiptOf,
  underSteps,
  withMine,
} from './clashes.js';
import { SHAPE_LABEL, penBox, penStrokes, simplify } from './shapes.js';
import { copyName, reshapeEdit, withScenesFit } from './reshape.js';
import ExportMenu from './ExportMenu.jsx';
import Recorder from './Recorder.jsx';
import AgentTab, { useVideoAgent } from './AgentTab.jsx';
import {
  withTakes,
  withCapture,
  isRec,
  REC_LABEL,
  recItem,
  recOfWay,
  camLayoutOf,
} from './record.js';
import {
  LIFT_GROW,
  camBack,
  keepLifts,
  liftPieces,
  liftable,
  rawOf,
  setFill,
  setLift,
  withLift,
  withoutLift,
} from './lift.js';
import { cameraInClip, guessBox } from './liftFind.js';
import { lookRead, withLook } from './camLook.js';
import { useLostWords } from './LostWords.jsx';
import { lostSaid, withLost } from './lostWords.js';
import {
  addParts,
  againItem,
  gathered,
  keepingLines,
  keptTakes,
  laneCameras,
  laneOf,
  linesOf,
  linesOver,
  matchPlan,
  nextToRecord,
  originalPictures,
  partClips,
  partsFor,
  pickUp,
  pickUpLane,
  piecesOf,
  recutLane,
  reparts,
  restOfPart,
  speaks,
  stretchOf,
  takeInTime,
  takeLines,
  takesOf,
  timedScript,
  unread,
  withLine,
  withPieces,
  withRr,
  wordsIn,
  PART_CHOICES,
  PART_DEFAULT,
} from './rerecord.js';
import { ReadWords, pointAt, wayRows, waysFor } from './RecordAgain.jsx';
import MicRecorder from './MicRecorder.jsx';
import { TimedScript, usePrompterPrefs } from './Prompter.jsx';
import { readableTimes, scriptOf, wordTexts } from './prompter.js';
import { screenPatch } from './screenFx.js';
import { keepCursor } from './cursorTrack.js';
import { zoomPick } from './ZoomStrip.jsx';
import * as C from './captions.js';
import {
  CaptionsButton,
  CaptionInspector,
  capSelected,
  cueOfSel,
  downloadCaptions,
} from './CaptionsPanel.jsx';
import * as CH from './chapterMarks.js';
import { ChapterInspector } from './ChaptersPanel.jsx';
import * as MK from './markers.js';
import { MarkerInspector } from './MarkersRuler.jsx';
import { freezeAt, whyNoFreeze } from './freeze.js';
import { slipOrTrim } from './slipRoll.js';
import { TightenButton } from './TightenPanel.jsx';
import * as T from './tighten.js';
import { TIGHTEN_OPS } from './ops.js';
import {
  canMove,
  copyMotion,
  motionParts,
  motionWords,
  pasteMotionOn,
} from './motionCopy.js';
import { MATTES, laneAbove } from './trackMattes.js';
import { NO_SOUND, quietSpans } from './quiet.js';
import { mixInfo, mixPlan } from './mix.js';
import { LOUD_DEFAULT } from './loudness.js';
import { canFull, fullNow, leaveFull, onFull } from './fullScreen.js';
import { sceneDuration } from './scene.js';
import {
  canExpand,
  changed as changedFold,
  collapse as collapseFold,
  shut as shutFold,
  tieOf,
  unfold as unfoldScene,
} from './sceneFold.js';
import { typingIn } from './typing.js';
import { follow } from './follow.js';
import '../design/design.css';
import { speechOf, trimTakes } from './camTakes.js';
import { cleanCredits, clipOpts } from './recNode.js';
import { eyesOver, fixEyes } from './EyeContactSection.jsx';
import { fixCameras, swappedTake } from './cameraFixes.js';
import { eyeCredits } from './eyeCloud.js';
import { workspaceFace } from '../workspaceFonts.js';
import {
  SIZE_NAMES,
  foldable,
  foldedIn,
  laneSize,
  setFolded,
  setLaneSize,
} from './laneView.js';
import './video.css';

/* The video editor: a canvas's videos, pictures, sounds and words made
   into one video, on a timeline (Timeline.jsx) under the frame as it
   plays (Stage.jsx), the canvas's media on the left (MediaPanel.jsx), the
   picked clip's settings on the right (VideoInspector.jsx). The edit is
   kept on its canvas node (`host.save`) as it changes, and exported as an
   MP4 to download or keep on the canvas (ExportMenu.jsx). Its captions
   (captions.js, CaptionsPanel.jsx) are made by the server from what's
   said, their words kept in a file of their own (saved before the node
   names it). Laid out as the Design tab, after Figma. */

const MAX_UNDO = 100;
// What View's keys do (play, shuttle, jump 5 seconds, go to either end or
// the next cut, comment), and the ⌘K commands it keeps (and going to each
// chapter).
const VIEW_KEYS = [
  ' ',
  'j',
  'k',
  'l',
  'arrowleft',
  'arrowright',
  'arrowup',
  'arrowdown',
  'home',
  'end',
  'c',
  'f',
];
const VIEW_CMDS = [
  've:play',
  've:full',
  've:frame',
  've:start',
  've:end',
  've:goto',
  've:loop',
  've:export',
  've:export:webm',
  've:export:gif',
  've:export:lottie',
  've:close',
  've:chapters:copy',
  've:shuttle:-1',
  've:shuttle:1',
  've:jump:1',
  've:jump:-1',
];
const NO_SEL = [];
// Keys that are only modifiers, pressed on their own.
const MOD_KEYS = ['Meta', 'Control', 'Shift', 'Alt'];
// Fil's ⌘ keys (by their places: ⌥ changes what they type), pressed
// again once full screen has ended (⌘K's menu, settings, undo and redo,
// the clipboard, Duplicate, Group, Split, zoom, Loop).
const AFTER_FULL = [
  'KeyK',
  'Comma',
  'KeyZ',
  'KeyY',
  'KeyD',
  'KeyG',
  'KeyA',
  'KeyC',
  'KeyX',
  'KeyV',
  'KeyB',
  'KeyL',
  'Equal',
  'Minus',
];
// ⌘K's inserts (inserts.js), by group.
const INSERT_WORD = {
  record: 'recording',
  scenes: 'scene',
  graphics: 'graphic',
  broll: 'B-roll',
  shapes: 'shape',
};
// What each speed ramp made in one go does (speedMap.js RAMPS), under its
// name in the clip's menu.
const RAMP_SUB = {
  ramp: 'Twice as fast and back',
  up: 'Up to twice as fast',
  down: 'Down from twice as fast',
};
const INSERT_SUB = {
  record: 'Camera, webcam, record yourself',
  scenes: 'Scene, motion design, HTML',
  graphics: 'Graphic, overlay, PNG, subscribe, like',
  broll: 'B-roll, stock, footage, cutaway',
  shapes: 'Shape, box, arrow, blur, hide, password, draw',
};
const INSERT_ICON = {
  record: 'webcam',
  scenes: 'wand',
  graphics: 'star',
  broll: 'film',
  shapes: 'square',
};
// What a run for a clip makes (its canvas node's kind, or Generate's).
const RUN_WORD = {
  image: 'picture',
  video: 'video',
  code: 'motion design',
  motion: 'motion design',
};
const REC_ICON = { cam: 'webcam', screen: 'monitor', mic: 'mic' };
const SAVE_MS = 700;
// A failed save, tried again.
const RETRY_MS = 10000;
// How long who just changed the edit is said for.
const CHANGED_MS = 4000;
// How long ago `iso` was, in words: "just now", "4 min ago", "2 hours ago".
function sinceWords(iso, now = Date.now()) {
  const s = (now - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s) || s < 50) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  const h = Math.round(s / 3600);
  if (s < 86400) return h === 1 ? 'an hour ago' : `${h} hours ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The editor behind the recorder, kept as it is while `on`: the same
// elements, so React leaves them alone (with a long edit, drawing them again
// takes the teleprompter's and the camera's frames).
function Hold({ on, children }) {
  const kept = useRef(children);
  if (!on) kept.current = children;
  return kept.current;
}
// A take's sound against its lips, when it's asked for (lipSync.js), or
// null where it can't tell.
const lipsOf = (blob) =>
  import('./lipSync.js').then((L) => L.lipSync(blob)).catch(() => null);
// Sync `sd` (seconds) said: how its sound plays.
const syncSaid = (sd) =>
  Math.abs(sd) < 0.005
    ? 'as it was recorded'
    : `${Math.round(Math.abs(sd) * 1000)} ms ${sd > 0 ? 'later' : 'earlier'}`;
// The teleprompter's script for clip `c` recorded again (rerecord.js): its
// stretch's words as they were said, timed from its start but lit no faster
// than they read (prompter.js readableTimes: `lag`, how much later than said
// its last word lights), and its name.
function timedOf(edit, c) {
  const rr = c?.rr;
  if (!rr) return null;
  const s = timedScript(
    wordsIn(edit, C.trackFor(edit), rr.a, rr.b, rr.from),
    rr.a,
  );
  if (!s) return null;
  // (`orig`: when the original said each word, for Keep this part.)
  const { times, lag } = readableTimes(s.times, wordTexts(scriptOf(s.text)));
  return {
    ...s,
    times,
    lag,
    orig: s.times,
    name: rr.name || '',
    part: rr.part || null,
  };
}
// Fil's voice models: their sounds are speech.
const VOICE = /(^|\/)tts(\/|$)|-tts\b/;
// Files whose quiet this tab has kept for agents (the `quiet` effect).
const QUIET_SENT = new Set();
// The motion last copied in this tab (motionCopy.js): a clip's animations
// and keyframes, never its file, pasted on clips of any edit opened here.
let motionHeld = null;
// Clips, captions (`cap`, `cap:<id>`), chapters (`ch:<id>`) and markers
// (`mk:<id>`), still there in edit `e`.
const stillIn = (e, id) =>
  id === 'cap'
    ? !!C.capOf(e)
    : id.startsWith('cap:')
      ? !!C.capOf(e)
      : id.startsWith('ch:')
        ? !!e.chapters?.some((c) => c.id === id.slice(3))
        : id.startsWith('mk:')
          ? !!e.markers?.some((m) => m.id === id.slice(3))
          : !!E.clipOf(e, id);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
/** Video file `file`'s length in seconds, or 0 when it can't be told. */
const lengthOfFile = (file) =>
  new Promise((done) => {
    const v = document.createElement('video');
    const href = URL.createObjectURL(file);
    let over = false;
    const end = (len) => {
      if (over) return;
      over = true;
      URL.revokeObjectURL(href);
      v.removeAttribute('src');
      done(len > 0 && Number.isFinite(len) ? len : 0);
    };
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => end(v.duration);
    v.onerror = () => end(0);
    setTimeout(() => end(0), 8000);
    v.src = href;
  });
const load = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v ?? d;
  } catch {
    return d;
  }
};
const keep = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private window */
  }
};

/** The playhead's time, for the parts that follow it frame by frame. */
function makeClock() {
  let t = 0;
  const subs = new Set();
  return {
    get: () => t,
    set(v) {
      if (v === t) return;
      t = v;
      subs.forEach((f) => f());
    },
    sub(f) {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

/** `host`: what the canvas gives it (WorkspaceCanvas.jsx's videoHost):
    `url(assetId)`, `asset(id)`, `library` (the canvas's media: { kind,
    asset, node, name }), `save(packed)`, `rename(name)`, `keep(blob,
    name)` (an export onto the canvas), `upload(file, onProgress)` (a
    file of this person's onto the canvas, as a clip takes it), `fileMax`,
    `reveal(nodeId)`,
    `toast`, `captions` (server/captions.js: can, quote, start, status,
    load, save), `clips` (server/videoEdits.js: a long edit's clips, load
    and save), `pickMedia` (a scene's file from the library), `make` (new
    pictures, videos and motion design for scenes, run on the canvas), `making` (those
    runs, followed here into their clips) and `placed(node)` (a run in its
    clip). `initial`: the edit as kept. `ask` 'captions' opens the
    Captions panel once it's up (`onAsked`); a pauses or fillers command
    (ops.js, the chat's) opens Tighten with its cuts listed; { op: 'ends',
    files } (a camera recording's takes made a video, camTakes.js) trims
    those takes' quiet starts and ends once they're measured, then opens
    Captions. `quiet(files)`
    keeps where its files' sound is quiet, as measured here, for agents
    (server/videoEdits.js). `view` shows it as a file's full view does
    (played, with its comments beside it), Edit the editor; `onView(on)`
    switches. */
export default function VideoEditor({
  name,
  initial,
  remote,
  remoteVersion = null,
  commands,
  host,
  onClose,
  active = true,
  ask,
  onAsked,
  closeAsk = 0,
  view = false,
  onView,
}) {
  const { toast, openMenu, openPanel } = useUI();
  // The frame showing, being kept as a picture.
  const [framing, setFraming] = useState(false);
  const hostRef = useRef(host);
  hostRef.current = host;
  const [edit, setEdit] = useState(() => initial || E.newEdit());
  const editRef = useRef(edit);
  const [draft, setDraft] = useState(null);
  const draftRef = useRef(null);
  // The edit a drag began on (its draft is made from it), and the draft as the
  // drag made it, when what's shown has changes from elsewhere on it.
  const draftBase = useRef(null);
  const draftRaw = useRef(null);
  const shown = draft || edit;
  // A camera burned into a clip being lifted out (LiftCamera.jsx): { id,
  // finding } while it's looked for, then { id, box, shape, r, grow, lines,
  // spans, found }, or `adjust` for one lifted already.
  const [lifting, setLifting] = useState(null);
  const liftRef = useRef(null);
  liftRef.current = lifting;
  const [sel, setSel] = useState([]);
  // The scene being opened as layers (sceneLayers.js), while it's read.
  const [opening, setOpening] = useState(null);
  const selRef = useRef(sel);
  selRef.current = sel;
  const hist = useRef({
    past: [],
    future: [],
    merge: null,
    at: 0,
    mate: new WeakMap(),
    came: 0,
  });
  const [, setHistTick] = useState(0);
  const [clock] = useState(makeClock);
  const [tick, setTick] = useState(0);
  // Check takes kept open while clips are picked and let go (TakeCheck.jsx),
  // and how many times Export has asked for it to be shown.
  const [takesOpen, setTakesOpen] = useState(false);
  const [takesShown, setTakesShown] = useState(0);
  const recOpen = useRef(false);
  const [playing, setPlaying] = useState(false);
  // How fast it plays (J and L shuttle it: 2, 4, 8 times, or backwards).
  const [rate, setRate] = useState(1);
  // In and Out (I, O): the part loop plays, ⌫ cuts out, Export can make.
  const [io, setIo] = useState(null);
  const ioRef = useRef(null);
  ioRef.current = io;
  const [pps, setPps] = useState(() => load('fil.ve.pps', 60));
  const [snap, setSnap] = useState(() => load('fil.ve.snap', true));
  // The timeline's tool: select, slip (Y) or roll (T); V back to select.
  const [tool, setTool] = useState('select');
  // The frames a slip or a roll under way will have, on the stage (SlipPeek.jsx).
  const [peek, setPeek] = useState(null);
  const [loop, setLoop] = useState(false);
  // Lanes heard alone (their S): listening only, not in the edit, its export or
  // another tab's editor.
  const [solo, setSolo] = useState([]);
  // F: the stage full screen or back (Stage.jsx).
  const fullRef = useRef(null);
  // Auto-keyframing (⇧K): a change at the playhead sets a keyframe there,
  // the clip's first ones too (keys.js setKeyed).
  const [autoKey, setAutoKey] = useState(false);
  const autoRef = useRef(false);
  autoRef.current = autoKey;
  const [tlH, setTlH] = useState(() => load('fil.ve.tlh', 300));
  const [saveState, setSaveState] = useState('saved');
  const textRef = useRef(null);
  const clip = useRef([]);
  // (Read by ⌘K's list as the editor draws.)
  const [copied, setCopied] = useState(() => motionHeld);

  // Files arriving re-render what shows them, once the editor is up (a
  // file can arrive before its first render is kept).
  const up = useRef(false);
  // Finer edges' masks are read by a link the server signs (server/
  // matte.js), asked for when each is fetched.
  const matteLinks = useRef(new Map());
  const matteLink = (id) => {
    const [asset, file] = id.slice(6).split('/');
    const had = matteLinks.current.get(id);
    if (had && had.expires - Date.now() > 10 * 60 * 1000) return had.url;
    const link = hostRef.current.matte?.link;
    if (!link) return null;
    return link(asset, file).then((r) => {
      matteLinks.current.set(id, r);
      return r.url;
    });
  };
  const [store] = useState(
    () =>
      new MediaStore({
        url: (id) => (isMatteId(id) ? matteLink(id) : hostRef.current.url(id)),
        asset: (id) => hostRef.current.asset?.(id),
        // A file this tab doesn't list (made after it opened), by a link
        // signed for it now (freshLink.js).
        link: (id) => hostRef.current.link?.(id) ?? null,
        // (Not while the recorder's open: once it closes, recClosed.)
        onChange: () => up.current && !recOpen.current && setTick((n) => n + 1),
      }),
  );
  useEffect(() => {
    up.current = true;
    setTick((n) => n + 1);
    return () => (up.current = false);
  }, []);
  const [player] = useState(
    () =>
      new Player({
        store,
        onTime: (t) => clock.set(t),
        onState: (p) => setPlaying(p),
        onRate: (r) => setRate(r),
      }),
  );
  useEffect(() => keep('fil.ve.pps', pps), [pps]);
  useEffect(() => keep('fil.ve.snap', snap), [snap]);
  useEffect(() => keep('fil.ve.tlh', tlH), [tlH]);
  useEffect(() => {
    player.loop = loop;
  }, [loop, player]);
  useEffect(() => {
    player.range = io;
  }, [io, player]);
  // The lanes soloed that are still there, heard alone.
  const soloed = useMemo(
    () =>
      solo.filter((id) =>
        shown.tracks.some((tr) => tr.id === id && E.HEARD.includes(tr.kind)),
      ),
    [solo, shown.tracks],
  );
  useEffect(() => player.setSolo(soloed), [soloed.join(), player]);
  // (A camera's box being set again: the recording as it is in its file.)
  useEffect(
    () => player.setEdit(lifting?.adjust ? rawOf(shown, lifting.id) : shown),
    [shown, player, lifting?.adjust, lifting?.id],
  );
  useEffect(() => () => {}, []);
  // How its sounds play together (mix.js): what each is heard as, and where
  // music goes quieter under voices, as the timeline and inspector show it.
  const mix = useMemo(
    () => mixPlan(shown, mixInfo(store, shown)),
    [shown, tick, store],
  );
  // A picture, poster or frame that's just arrived, shown (playing, each
  // frame is drawn anyway).
  useEffect(() => {
    if (!player.playing) player.draw();
  }, [tick, player]);
  // A scene's newest frame as it's drawn, likewise.
  useEffect(
    () => store.hearProgress(() => !player.playing && player.draw()),
    [store, player],
  );
  // Filmstrips wait for what's playing.
  useEffect(() => {
    store.holdFilms = () => player.playing;
    return () => (store.holdFilms = null);
  }, [store, player]);
  // Its words' fonts, loaded (fontLoader.js), each weight it uses, and the
  // frame drawn again once they are: a canvas doesn't redraw itself when a
  // font arrives.
  // Fonts it sets words in that this computer doesn't have.
  const missingFonts = useMissingFonts([
    ...fontNamesOf(shown),
    ...shown.clips.flatMap((c) =>
      c.html && typeof c.html === 'object' ? Object.values(c.html.f || {}) : [],
    ),
  ]);
  const fontsIn = useFonts(fontNamesOf(shown));
  const fontLoads = fontsOf(shown).join('|');
  useEffect(() => {
    if (!fontsIn || !document.fonts) return;
    let on = true;
    Promise.all(
      fontLoads.split('|').map((f) => document.fonts.load(f).catch(() => {})),
    ).then(() => on && !player.playing && player.draw());
    return () => {
      on = false;
    };
  }, [fontsIn, fontLoads, player]);
  // Let go of the files and players once it's really closed (StrictMode's
  // trial unmount in development comes straight back).
  const ending = useRef(0);
  useEffect(() => {
    clearTimeout(ending.current);
    return () => {
      ending.current = setTimeout(() => {
        player.destroy();
        store.dispose();
      }, 0);
    };
  }, [player, store]);

  /* Changes, undo and redo. */
  // When this person last changed each clip (clashes.js noteMine).
  const mineAt = useRef(new Map());
  // An edit kept that's no one's change and no step (the step it came after
  // stepped to this).
  const keepNoStep = (next) => {
    const h = hist.current;
    const m = h.mate.get(h.past.at(-1));
    if (m?.to === editRef.current) m.to = next;
    editRef.current = next;
    setEdit(next);
  };
  // `add` made to every step, and the edit each stepped to.
  const addToSteps = (h, add) => {
    const each = (e) => {
      const out = add(e);
      const m = h.mate.get(e);
      if (m) h.mate.set(out, { ...m, to: add(m.to) });
      return out;
    };
    h.past = h.past.map(each);
    h.future = h.future.map(each);
  };
  // `theirs`: a change from another tab or an agent coming in, which isn't a
  // step here, and leaves what can be redone. (Each step knows the edit it
  // stepped to and how many of those had come in, `mate`: with more in since,
  // only what it changed goes when it's taken back.) `merge`: one step with the
  // change before it of the same `merge`, made within 1.5 s (a drag); `hold`,
  // however long since (a take's changes, its file read between them).
  const change = useCallback((fn, { merge, theirs, hold } = {}) => {
    const cur = editRef.current;
    // Chapters start on their scenes still (chapterMarks.js), and
    // captions' places stay on theirs (captions.js).
    const want = typeof fn === 'function' ? fn(cur) : fn;
    // (Groups span their layers again: edit.js fitGroups. A camera lifted out
    // of a recording stays in step with it: lift.js keepLifts.)
    const next =
      want &&
      E.fitGroups(
        C.followPlaces(
          cur,
          MK.followMarkers(
            cur,
            CH.followChapters(cur, theirs ? want : keepLifts(cur, want)),
          ),
        ),
      );
    if (!next || next === cur) return;
    const h = hist.current;
    const now = Date.now();
    if (theirs) {
      h.merge = null;
      h.came += 1;
    } else {
      if (!(merge && h.merge === merge && (hold || now - h.at < 1500))) {
        h.past.push(cur);
        if (h.past.length > MAX_UNDO) h.past.shift();
      }
      if (h.past.length) h.mate.set(h.past.at(-1), { to: next, came: h.came });
      h.future = [];
      h.merge = merge || null;
      h.at = now;
      noteMine(mineAt.current, cur, next, now);
    }
    editRef.current = next;
    setEdit(next);
    setHistTick((n) => n + 1);
    const aside = E.putAside(cur, next);
    if (aside.length) sayAside(aside, next);
  }, []);
  const step = (back) => {
    const h = hist.current;
    const from = back ? h.past : h.future,
      to = back ? h.future : h.past;
    if (!from.length) return;
    const cur = editRef.current;
    const want = from.pop();
    // Other changes have come in since: only this step goes.
    const m = h.mate.get(want);
    let next = want;
    if (m && m.came !== h.came) {
      const over = E.stepOver(m.to, want, cur);
      next = over.edit;
      if (over.kept)
        toast('That was changed elsewhere since, so it stays.', {
          quiet: true,
        });
    }
    to.push(cur);
    h.mate.set(cur, { to: next, came: h.came });
    h.merge = null;
    // Captions' words back as they were: saved again, as the server keeps
    // only a node's newest few files (the node would name one let go).
    const f = C.capOf(next)?.file;
    if (f && f !== C.capOf(editRef.current)?.file) stored.current.delete(f);
    noteMine(mineAt.current, editRef.current, next);
    editRef.current = next;
    setEdit(next);
    setSel((s) => s.filter((id) => stillIn(next, id)));
    setHistTick((n) => n + 1);
  };
  // A clip's file's size, where the clip doesn't say.
  const clipDims = (c) =>
    c.kind === 'image'
      ? store.imageNow(c.asset)
      : store.metaNow(E.mediaOf(c), 'video');
  /** Edit `e` in shape `ratio`. */
  const inShape = (e, ratio) => reshapeEdit(e, ratio, { dims: clipDims }).edit;
  // A new edit beside this one on the canvas, opened: this one stays as it is,
  // saved first (opening the copy lets go of what's still to be saved here).
  const copyInShape = async (e, ratio) => {
    if (!hostRef.current.copyEdit)
      return toast('Only people who can edit this canvas can make a copy.', {
        quiet: true,
      });
    if (!(await flush()))
      return toast(
        'This video couldn’t be saved, so no copy was made. Try again in a moment.',
        { bad: true },
      );
    hostRef.current.copyEdit(e, copyName(name, ratio));
  };
  // A toast's Undo for the change just made: only while it's still the
  // last step (it had taken back whatever was done after it instead).
  const undoLast = () => {
    const mark = hist.current.past.at(-1);
    return {
      label: 'Undo',
      run: () =>
        mark && hist.current.past.at(-1) === mark
          ? step(true)
          : toast(
              'The video has changed since, so that isn’t undone on its own. ⌘Z steps back.',
              { quiet: true },
            ),
    };
  };
  /* Captions made where there were none (paid for, as a run on the canvas)
     aren't a step to undo: the edit and every step before and after it
     without captions get them, each keeping a look picked there. */
  // Studio Sound's clean sound for run `job` (or why it failed: `err`),
  // put on every clip that asked for it: not an undo step (undone, it'd be
  // made again for nothing), so in every state undo and redo go to.
  const landClean = useCallback((job, got) => {
    const add = (e) =>
      e.clips.some((c) => c.clean?.job === job && !c.clean.id)
        ? {
            ...e,
            clips: e.clips.map((c) =>
              c.clean?.job === job && !c.clean.id
                ? { ...c, clean: { ...c.clean, ...got } }
                : c,
            ),
          }
        : e;
    const h = hist.current;
    addToSteps(h, add);
    const next = add(editRef.current);
    if (next === editRef.current) return;
    editRef.current = next;
    setEdit(next);
    setHistTick((n) => n + 1);
  }, []);
  const keepMade = useCallback((made) => {
    const add = (e) =>
      C.capOf(e)?.file ? e : { ...e, cap: { ...(C.capOf(e) || {}), ...made } };
    const h = hist.current;
    addToSteps(h, add);
    const next = add(editRef.current);
    editRef.current = next;
    setEdit(next);
    setHistTick((n) => n + 1);
  }, []);
  // Studio Sound's runs on their way (server/cleanVoice.js), followed until
  // each clean sound is in the library, then played by its clips.
  const cleaning = [
    ...new Set(
      edit.clips
        .filter((c) => c.clean?.job && !c.clean.id && !c.clean.err)
        .map((c) => c.clean.job),
    ),
  ].join(',');
  useEffect(() => {
    const clean = hostRef.current.clean;
    if (!cleaning || !clean) return;
    let gone = false,
      timer = 0;
    const look = async () => {
      for (const job of cleaning.split(',')) {
        const st = await clean.status(job).catch(() => null);
        if (gone) return;
        const c = editRef.current.clips.find((x) => x.clean?.job === job);
        if (st?.status === 'completed' && st.asset) {
          landClean(job, { id: st.asset });
          if (c) toast(`Studio Sound is on ${nameOf(c)}.`, { quiet: true });
        } else if (st?.status === 'failed') {
          landClean(job, {
            err: String(st.error || 'Cleanvoice couldn’t clean it.').slice(
              0,
              200,
            ),
          });
          toast(
            `Studio Sound didn’t work on ${c ? nameOf(c) : 'the sound'}, so`,
            { bad: true },
          );
        }
      }
      if (!gone) timer = setTimeout(look, 5000);
    };
    timer = setTimeout(look, 1500);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [cleaning, landClean]);

  // What each clean sound lost of its recording (lostWords.js), checked once
  // each while the edit is open: not an undo step, as Studio Sound isn't.
  const landLost = useCallback(({ asset, clean, name }, got) => {
    const add = (e) => withLost(e, asset, clean, got);
    const h = hist.current;
    addToSteps(h, add);
    const next = add(editRef.current);
    if (next === editRef.current) return;
    editRef.current = next;
    setEdit(next);
    setHistTick((n) => n + 1);
    // (The node of that recording, heard on the canvas too.)
    hostRef.current.lostLanded?.(asset, clean, got);
    if (got.back.length)
      toast(
        `Studio Sound took out ${got.back.map(lostSaid).join(', ')} in ${name || 'a take'}. ${got.back.length === 1 ? 'It plays' : 'They play'} from your recording.`,
        { quiet: true },
      );
  }, []);
  useLostWords(
    edit,
    store,
    host.editable !== false,
    () => player.playing,
    landLost,
  );

  // Finer edges for run `job` (their mask's `file`, or why it failed:
  // `err`), put on every clip that asked for them: not an undo step (paid
  // for, as Studio Sound is), so in every state undo and redo go to.
  const landMatte = useCallback((job, got) => {
    const add = (e) =>
      e.clips.some((c) => c.matte?.job === job && !c.matte.file)
        ? {
            ...e,
            clips: e.clips.map((c) =>
              c.matte?.job === job && !c.matte.file
                ? { ...c, matte: { ...c.matte, ...got } }
                : c,
            ),
          }
        : e;
    const h = hist.current;
    addToSteps(h, add);
    const next = add(editRef.current);
    if (next === editRef.current) return;
    editRef.current = next;
    setEdit(next);
    setHistTick((n) => n + 1);
  }, []);
  // Finer edges on their way (server/matte.js), followed until each mask
  // is made, then drawn by its clips.
  const matting = [
    ...new Set(
      edit.clips
        .filter((c) => c.matte?.job && !c.matte.file && !c.matte.err)
        .map((c) => c.matte.job),
    ),
  ].join(',');
  useEffect(() => {
    const m = hostRef.current.matte;
    if (!matting || !m) return;
    let gone = false,
      timer = 0;
    const look = async () => {
      for (const job of matting.split(',')) {
        const st = await m.status(job).catch(() => null);
        if (gone) return;
        const c = editRef.current.clips.find((x) => x.matte?.job === job);
        if (st?.status === 'completed' && st.file) {
          landMatte(job, { file: st.file });
          if (c) toast(`Finer edges are on ${nameOf(c)}.`, { quiet: true });
        } else if (st?.status === 'failed') {
          landMatte(job, {
            err: String(st.error || 'VEED couldn’t cut it out.').slice(0, 200),
          });
          toast(`Finer edges didn’t work on ${c ? nameOf(c) : 'the clip'}.`, {
            bad: true,
          });
        }
      }
      if (!gone) timer = setTimeout(look, 4000);
    };
    timer = setTimeout(look, 2000);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [matting, landMatte]);

  // Every file the edit uses, on its way, the ones nearest the playhead
  // first (on screen they come before even those: player.js).
  useEffect(() => {
    const t = clock.get();
    const away = (c) => (c.at > t ? c.at - t : Math.max(0, t - c.at - c.dur));
    const near = edit.clips
      .filter((c) => c.asset)
      .sort((a, b) => away(a) - away(b));
    store.noteScenes(edit);
    store.rank([...new Set(near.map(E.mediaOf))]);
  }, [edit, store, clock]);
  // What's learned once files load: each video's length, and a new edit's
  // shape from its first scene.
  useEffect(() => {
    const e = editRef.current;
    const lens = {};
    for (const c of e.clips)
      // A scene's length is its own (scene.js), not its drawing's.
      if ((c.kind === 'video' || c.kind === 'audio') && c.asset && !c.html) {
        const m = store.metaNow(c.asset, c.kind);
        if (m?.len > 0) lens[c.asset] = m.len;
      }
    let next = E.withLengths(e, lens);
    // An HTML scene's own length, once drawn (the clip holds its last
    // frame past it).
    const sceneLens = {};
    for (const c of e.clips)
      if (c.html) {
        const m = store.metaNow(E.mediaOf(c), 'video');
        if (m?.len > 0 && Math.abs((c.len || 0) - m.len) > 0.05)
          sceneLens[c.id] = Math.round(m.len * 1000) / 1000;
      }
    if (Object.keys(sceneLens).length)
      next = {
        ...next,
        clips: next.clips.map((c) =>
          sceneLens[c.id] ? { ...c, len: sceneLens[c.id] } : c,
        ),
      };
    if (next.auto) {
      const first = next.clips
        .filter((c) => c.kind === 'video' || c.kind === 'image')
        .sort((a, b) => a.at - b.at)[0];
      const m =
        first &&
        (first.kind === 'image'
          ? store.imageNow(first.asset)
          : store.metaNow(E.mediaOf(first), 'video'));
      // A scene takes the edit's shape (it's drawn at it).
      if (!first || first.html) next = { ...next, auto: undefined };
      else if (m?.w && m?.h)
        next = { ...next, ratio: E.closestRatio(m.w, m.h), auto: undefined };
    }
    if (next !== e) {
      // Not a change to the edit: kept, but not an undo step.
      keepNoStep(next);
    }
  }, [tick, store]);

  /* Captions' words: read when the edit names a file this tab hasn't, and
     saved before the node names a new one. */
  const stored = useRef(
    new Set(C.capOf(initial)?.file ? [C.capOf(initial).file] : []),
  );
  const capFile = C.capOf(edit)?.file;
  // A file that couldn't be read after a few tries: said, with Try again
  // (it had said "Loading the captions…" for good).
  const [capLost, setCapLost] = useState(null);
  const [capTry, setCapTry] = useState(0);
  useEffect(() => {
    if (!capFile || C.getTrack(capFile) || !hostRef.current.captions) return;
    let gone = false;
    setCapLost(null);
    (async () => {
      for (let k = 0; k < 4 && !gone; k++) {
        try {
          const { track } = await hostRef.current.captions.load(capFile);
          C.putTrack(capFile, C.normTrack(track));
          stored.current.add(capFile);
          if (!gone) setTick((n) => n + 1);
          return;
        } catch {
          // Just made: its file may be a moment behind the node.
          if (k < 3) await sleep(1200 * (k + 1));
        }
      }
      if (!gone) setCapLost(capFile);
    })();
    return () => (gone = true);
  }, [capFile, capTry]);
  const uploadTrack = useCallback(async () => {
    const f = C.capOf(editRef.current)?.file;
    if (!f || stored.current.has(f) || !hostRef.current.captions) return true;
    const track = C.getTrack(f);
    if (!track) return true;
    const { file } = await hostRef.current.captions.save(track);
    stored.current.add(file);
    if (file !== f) {
      // Named as the server names it, without an undo step.
      C.putTrack(file, track);
      const cur = editRef.current;
      if (C.capOf(cur)?.file === f) {
        keepNoStep({ ...cur, cap: { ...cur.cap, file } });
      }
    }
    return true;
  }, []);

  /* A long edit's clips (edit.js keptEdit): in their own file, saved
     before the node names it, and read when the node names one this tab
     hasn't. */
  const storedClips = useRef(new Set());
  const keepClips = useCallback(async (kept) => {
    E.putClips(kept.file, kept.clips);
    if (storedClips.current.has(kept.file)) return kept.timeline;
    if (!hostRef.current.clips)
      throw new Error('This video edit can’t be kept.');
    const { file } = await hostRef.current.clips.save(kept.clips);
    storedClips.current.add(file);
    if (file === kept.file) return kept.timeline;
    // Named as the server names it.
    E.putClips(file, kept.clips);
    return { ...kept.timeline, file };
  }, []);

  /* Kept on the node as it changes, a save at a time (keeper.js). */
  const [keeper] = useState(() => new Keeper(E.packEdit(edit), remoteVersion));
  // How many saves in a row have failed: each is tried again.
  const [fails, setFails] = useState(0);
  // A clips file named by the node that couldn't be read, and how many rounds
  // of tries that's been ({ file, n }); those rounds, asked for by a save.
  const unreadable = useRef(null);
  const remoteFileRef = useRef(null);
  const [clipsTry, setClipsTry] = useState(0);
  // What this tab's next save went over, for whoever made it (clashes.js).
  const clashOut = useRef(null);
  // Saves what `read` gives on the node, and says how it went. `stamp`: with live
  // edits, the numbers that holds.
  const saveNode = useCallback(
    async (read = () => E.packEdit(editRef.current), stamp = null) => {
      let r;
      for (let tries = 0; tries < 5; tries++) {
        // What's on the node can't be read, try after try: what's here is kept.
        // (With live edits it's what's numbered, in the log either way: nothing to rescue.)
        if (
          !stamp &&
          keeper.behind &&
          unreadable.current?.n >= 3 &&
          unreadable.current.file === remoteFileRef.current
        )
          keeper.letGo();
        r = await keeper.save(
          async () => {
            try {
              await uploadTrack();
            } catch {
              return false;
            }
            return read();
          },
          async (packed, from) => {
            if (
              new TextEncoder().encode(JSON.stringify(packed)).length >
              E.MAX_BYTES
            )
              return 'big';
            setSaveState('saving');
            const kept = E.keptEdit(packed);
            let timeline = kept.timeline;
            // (Changes where it can't be edited aren't kept.)
            if (kept.file && hostRef.current.editable !== false)
              try {
                timeline = await keepClips(kept);
              } catch {
                return false;
              }
            const saved = await hostRef.current.save(
              timeline,
              packed.clips,
              from,
              clashOut.current,
              stamp?.(),
            );
            if (saved !== false && saved !== 'moved') clashOut.current = null;
            return saved;
          },
        );
        if (r !== 'moved') break;
        // Another tab or an agent saved first, and nothing was written: saved again on top of
        // theirs once it's here (taken in below).
        for (let k = 0; k < 60 && keeper.behind; k++) await sleep(50);
        if (keeper.behind) break;
      }
      if (r === 'moved') {
        // Its clips are still on their way (or tried again).
        setSaveState('moved');
        setFails((n) => n + 1);
        setClipsTry((n) => n + 1);
      } else if (r === 'big') setSaveState('big');
      else if (r === true) {
        setSaveState('saved');
        setFails(0);
      } else {
        setSaveState('failed');
        setFails((n) => n + 1);
      }
      return r === true;
    },
    [keeper, uploadTrack, keepClips],
  );
  const flush = useCallback(() => saveNode(), [saveNode]);
  useEffect(() => {
    if (draft) return;
    const id = setTimeout(flush, SAVE_MS);
    return () => clearTimeout(id);
  }, [edit, draft, flush]);
  // A save that failed is tried again every little while, as it says, so
  // changes made then are kept once it can be.
  useEffect(() => {
    if ((saveState !== 'failed' && saveState !== 'moved') || draft) return;
    const id = setTimeout(flush, RETRY_MS);
    return () => clearTimeout(id);
  }, [saveState, fails, draft, flush]);
  // Leaving the page with changes that aren't kept yet asks first.
  useEffect(() => {
    const ask = (e) => {
      if (hostRef.current.editable === false) return;
      if (!keeper.saving && keeper.holds(E.packEdit(editRef.current))) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [keeper]);
  // Who just changed it, and what, said under its name and shown on the
  // clips for a moment (peerMarks).
  const [changedBy, setChangedBy] = useState(null);
  const whoWords = (who) => (who.agent ? who.by || who.name : 'Another tab');
  const sayWho = useCallback((was, now, by) => {
    const who = by
      ? hostRef.current.personOf?.(by)
      : hostRef.current.editedBy?.();
    if (!who) return;
    const { ids, gone } = E.clipsChanged(was, now);
    const n = ids.length + gone;
    // (What came in was what's here already.)
    if (!n && E.keptKey(was) === E.keptKey(now)) return;
    setChangedBy({
      ids,
      color: who.color,
      text: `${whoWords(who)} changed ${n ? (n === 1 ? '1 clip' : `${n} clips`) : 'the edit'}`,
    });
  }, []);
  useEffect(() => {
    if (!changedBy) return;
    const id = setTimeout(() => setChangedBy(null), CHANGED_MS);
    return () => clearTimeout(id);
  }, [changedBy]);
  // Changed elsewhere (an agent, the chat, another tab):
  // taken in with what's changed here since (ours where both changed the
  // same thing), once a drag's let go, and once its clips are here when
  // they're in a file.
  const remoteFile = E.clipsFileOf(remote);
  remoteFileRef.current = remoteFile;
  const [clipsIn, setClipsIn] = useState(0);
  const clipsReading = useRef(null);
  useEffect(() => {
    if (
      !remoteFile ||
      E.getClips(remoteFile) ||
      !hostRef.current.clips ||
      clipsReading.current === remoteFile
    )
      return;
    clipsReading.current = remoteFile;
    const gone = () => remoteFileRef.current !== remoteFile;
    (async () => {
      for (let k = 0; k < 4 && !gone(); k++) {
        try {
          await E.fetchClips(remoteFile, hostRef.current.clips.load);
          clipsReading.current = null;
          if (!gone()) setClipsIn((n) => n + 1);
          return;
        } catch {
          // Just named: its file may be a moment behind the node.
          await sleep(1200 * (k + 1));
        }
      }
      clipsReading.current = null;
      unreadable.current = {
        file: remoteFile,
        n:
          unreadable.current?.file === remoteFile
            ? unreadable.current.n + 1
            : 1,
      };
    })();
  }, [remoteFile, clipsTry]);
  useEffect(() => {
    if (!remote) return;
    if (draft) return;
    const theirs = E.unpackEdit(remote);
    if (!theirs) return;
    // Its clips' file was saved by whoever named it.
    if (remoteFile) storedClips.current.add(remoteFile);
    const packed = E.packEdit(theirs);
    const here = E.packEdit(editRef.current);
    const took = keeper.takeIn(packed, here, remoteVersion);
    const receipts = remoteVersion == null ? null : hostRef.current.clashes?.();
    if (!took) return void lostHere(receipts, null, clashSeen.current);
    // (A save of this tab's, shown before it's landed, is this person's.)
    const mine = remoteVersion == null || hostRef.current.fromMe?.() !== false;
    if (remoteVersion != null) sayWho(here, took);
    // Someone's value went under this person's: they're told by this tab's next
    // save, and taking back this person's own change brings theirs back.
    if (keeper.lost.length && !mine) {
      const lost = keeper.lost;
      underSteps(hist.current, lost);
      const receipt = receiptOf(lost, hostRef.current.savedBy?.());
      if (receipt) clashOut.current = [...(clashOut.current || []), receipt];
    }
    // This person's went under someone's.
    const gone = lostHere(
      receipts,
      hostRef.current.me,
      clashSeen.current,
      here,
      took,
      (path) => isRecent(mineAt.current, path),
    );
    if (gone.length && !mine && hostRef.current.editable !== false)
      clashNotes.add(
        hostRef.current.editedBy?.() || {
          id: null,
          agent: true,
          name: 'An agent',
        },
        gone,
      );
    // Its captions' file was saved by whoever named it.
    const made = C.capOf(theirs);
    if (made?.file) stored.current.add(made.file);
    let next = took === packed ? theirs : E.unpackEdit(took);
    // Captions made elsewhere, where this had none, as when made here (not
    // a step to undo).
    if (made?.file && !C.capOf(editRef.current)?.file) {
      keepMade(made);
      if (!C.capOf(next)?.file)
        next = { ...next, cap: C.capOf(editRef.current) };
    }
    // The rest kept (saved, when it's not just theirs); a step to undo only
    // if it was this person, or an agent for them.
    if (E.keptKey(E.packEdit(next)) !== E.keptKey(E.packEdit(editRef.current)))
      change(next, { theirs: !mine });
  }, [
    remote,
    remoteVersion,
    remoteFile,
    clipsIn,
    draft,
    keeper,
    change,
    keepMade,
    sayWho,
  ]);

  // An agent's change for this person (edit_video, server/mcpTools.js
  // undoKept), taken back with one press, opened since or not: while it's
  // what the node holds and nothing's changed here since. A step here, so ⌘Z
  // brings the change back.
  const keptUndo = host.readUndo ? host.agentUndo?.() : null;
  const agentChange = useMemo(() => {
    if (!Array.isArray(keptUndo) || !keptUndo.length || !remote) return null;
    const sig = E.editSig(remote);
    const u = keptUndo.find((x) => x?.now === sig);
    return u && u.by === host.me && u.file ? u : null;
  }, [keptUndo, remote, host.me]);
  const agentFresh = useMemo(
    () => !!agentChange && !keeper.saving && keeper.holds(E.packEdit(edit)),
    [agentChange, edit, keeper],
  );
  const [undoingAgent, setUndoingAgent] = useState(false);
  const undoAgent = async () => {
    const u = agentChange;
    if (!u || undoingAgent || !host.readUndo) return;
    setUndoingAgent(true);
    try {
      const was = await host.readUndo(u.file);
      const back = was
        ? E.unpackEdit(was, E.clipsFileOf(was) ? was.clips : undefined)
        : E.newEdit();
      if (!back) throw new Error('How it was can’t be read any more.');
      change(back);
      toast(
        `Put back as it was before ${u.who || 'the agent'}’s change. ⌘Z brings it back.`,
        { quiet: true },
      );
    } catch (e) {
      toast(e?.message || 'That change couldn’t be undone.');
    } finally {
      setUndoingAgent(false);
    }
  };

  // What of this person's someone's save just went over, said once, with a way
  // to put it back (clashes.js). Each thing on the node is looked at once, and
  // what was there when it opened is old news.
  const clipNameRef = useRef(null);
  const clashSeen = useRef(null);
  if (!clashSeen.current)
    clashSeen.current = new Set((host.clashes?.() || []).map((r) => r?.id));
  const [clashNotes] = useState(
    () =>
      new ClashNotes({
        busy: () => !!draftRef.current,
        say: (who, items) => {
          const name = (id) => {
            // (One taken out goes by the copy of it that was theirs.)
            const c =
              E.clipOf(editRef.current, id) ||
              items.find((x) => x.path.length === 2 && x.path[1] === id)?.mine;
            if (!c) return null;
            const label = clipNameRef.current(c);
            // (Words go by what they say.)
            return c.kind === 'text'
              ? `“${label.length > 28 ? label.slice(0, 27).trimEnd() + '…' : label}”`
              : label;
          };
          const label = whoWords(who);
          toast(clashWords(label, items, name), {
            quiet: true,
            ms: SAY_MS,
            action: {
              label: 'Use mine',
              run: () => {
                const cur = editRef.current;
                const next = withMine(cur, items);
                if (E.keptKey(E.packEdit(next)) === E.keptKey(E.packEdit(cur)))
                  return toast('That’s not there any more.', { quiet: true });
                change(next);
              },
            },
          });
        },
      }),
  );
  useEffect(() => () => clashNotes.end(), [clashNotes]);

  /* The left panel's tab: Captions when something's said in the edit (it
     has captions, or a voiceover made in Fil), else Media. */
  const [leftTab, setLeftTab] = useState(() =>
    C.capOf(initial)?.file ||
    C.soundsOf(initial || E.newEdit()).some((s) =>
      VOICE.test(hostRef.current.asset?.(s.asset)?.model || ''),
    )
      ? 'captions'
      : 'media',
  );
  // What deleting the script's selected words would cut, on the timeline.
  const [cutRange, setCutRange] = useState(null);
  // What Tighten would cut, on the timeline while it's open; what it's
  // asked to open with ({ n, op, … }).
  const [cutBands, setCutBands] = useState(null);
  const [tightAsk, setTightAsk] = useState(null);
  // The pen, while drawing on the frame ({ stroke, sw }: Insert's Draw).
  const [pen, setPen] = useState(null);
  const penRef = useRef(null);
  // The path pen: the clip a line drawn on the frame is a path for.
  const [pathPen, setPathPen] = useState(null);
  const pathPenRef = useRef(null);
  // (Put down when the clip it's for is let go of.)
  useEffect(() => {
    if (
      pathPenRef.current &&
      !(sel.length === 1 && sel[0] === pathPenRef.current)
    ) {
      pathPenRef.current = null;
      setPathPen(null);
    }
  }, [sel]);
  // The recorder, open for a placeholder (record.js): its clip's id.
  const [recFor, setRecFor] = useState(null);
  recOpen.current = !!recFor;
  // What the files did while the recorder was open, once it closes.
  useEffect(() => {
    if (!recFor) setTick((n) => n + 1);
  }, [recFor]);
  // A clip to record again waiting for its words to be read (rerecord.js):
  // { way, ids, files }, recorded once they're in.
  const [rrWait, setRrWait] = useState(null);
  // The teleprompter's settings: shown for a clip recorded again.
  const [promptNow, setPrompt] = usePrompterPrefs();
  // A take matched to its original's timing once its words are read
  // (rerecord.js matchPlan): { id, asset }; and whether a take recorded
  // again is matched (asked for in its recorder, its price on Use).
  const [matchWait, setMatchWait] = useState(null);
  // A take's words being read to check its lines against the script
  // (rerecord.js takeLines): { id, asset }, said once they're in.
  const [lineWait, setLineWait] = useState(null);
  // Studio Sound on a take recorded again as it goes in (Cleanvoice, its
  // price on Use), kept in this browser; off to start with.
  const [studioOn, setStudioOn] = useState(
    () => load('fil.ve.studio', false) === true,
  );
  useEffect(() => keep('fil.ve.studio', studioOn), [studioOn]);
  // Match the timing, ticked in a recorder: off each time one opens, kept
  // while it's open (its parts' takes alike).
  const [matchOn, setMatchOn] = useState(false);
  // Every camera being fixed at once (ops.fixCameras): how it's going, or
  // what didn't work once it's over; and stopping it.
  const [camFix, setCamFix] = useState(null);
  const camRun = useRef(null);
  useEffect(
    () => () => void (camRun.current && (camRun.current.stop = true)),
    [],
  );
  useEffect(() => {
    if (!recFor) setMatchOn(false);
  }, [recFor]);
  // Eye contact on a camera take as it goes in (NVIDIA's), ticked in its
  // recorder: off each time one opens, kept while it's open.
  const [eyesOn, setEyesOn] = useState(false);
  const [lipsOn, setLipsOn] = useState(false);
  useEffect(() => {
    if (!recFor) setEyesOn(false);
  }, [recFor]);
  // Takes waiting to be matched while captions are being made (one run at
  // a time): [{ id, promised }].
  const [matchQueue, setMatchQueue] = useState([]);
  // How long the parts of a long stretch recorded again are ('auto' by
  // chapter and scene, seconds, 0 for one part), kept in this browser (as
  // `parts`: a 30 kept as `partSecs`, the old default, is Auto now).
  const [partSecs, setPartSecs] = useState(() =>
    load('fil.ve.parts', PART_DEFAULT),
  );
  useEffect(() => keep('fil.ve.parts', partSecs), [partSecs]);
  const partSecsRef = useRef(partSecs);
  partSecsRef.current = partSecs;
  // Stepped aside while the recorder records this tab.
  const [away, setAway] = useState(false);

  /* Captions being made: their run followed until they're on the node. */
  // { job, at }: shown from the click, `job` once the run has started.
  const [capRun, setCapRun] = useState(null);
  const capRunRef = useRef(null);
  capRunRef.current = capRun;
  const capStarting = useRef(false);
  const capDone = useCallback(
    (file, words, hide) => {
      stored.current.add(file);
      // Made only to find filler words in (Tighten): shown if they were.
      const was = C.capOf(editRef.current);
      const made = {
        on: hide ? !!(was?.file && was.on) : true,
        file,
        ...(words ? { n: words } : {}),
      };
      const had = C.capOf(editRef.current)?.file;
      // Made again over captions there were: a step, back to those.
      if (!had) keepMade(made);
      else if (had !== file)
        change((e) => ({ ...e, cap: { ...(C.capOf(e) || {}), ...made } }));
    },
    [change, keepMade],
  );
  // Where finished captions are, from their toast's Show: nothing moves
  // under someone in the middle of something else.
  const showCaptions = useCallback(() => {
    setSel(['cap']);
    setLeftTab('captions');
    // In a narrow window, the left panel's sheet (one sheet at a time).
    setSheet(false);
    setLeftSheet(true);
  }, []);
  useEffect(() => {
    if (!capRun?.job) return;
    let gone = false;
    (async () => {
      while (!gone) {
        await sleep(2000);
        if (gone) return;
        let st;
        try {
          st = await hostRef.current.captions.status(capRun.job);
        } catch {
          continue;
        }
        if (['queued', 'in_progress'].includes(st.status)) continue;
        setCapRun(null);
        // Read for a clip recorded again (rerecord.js): recorded once its
        // words are here (rrWait).
        if (st.status === 'completed' && st.file && capRun.why === 'rr') {
          capDone(st.file, st.words, true);
          toast('Its words are read. Opening the recorder…', { quiet: true });
        } else if (
          st.status === 'completed' &&
          st.file &&
          (capRun.why === 'match' || capRun.why === 'lines')
        ) {
          // (Matched once its words are here, matchWait; its lines said,
          // lineWait.)
          capDone(st.file, st.words, true);
        } else if (
          st.status === 'completed' &&
          st.file &&
          capRun.why === 'clip'
        ) {
          // Made from a clip's menu: shown, their look in the inspector.
          capDone(st.file, st.words);
          showCaptions();
          toast(
            st.error
              ? `Captions made. ${st.error}`
              : 'Captions made: pick their look in the inspector.',
            { quiet: !st.error },
          );
        } else if (st.status === 'completed' && st.file && capRun.hide) {
          capDone(st.file, st.words, true);
          toast(
            st.error
              ? `Transcribed. ${st.error}`
              : 'Transcribed: the filler words are listed in Tighten.',
            {
              quiet: !st.error,
              action: {
                label: 'Show',
                run: () => setTightAsk({ n: Date.now(), op: 'fillers' }),
              },
            },
          );
        } else if (st.status === 'completed' && st.file) {
          capDone(st.file, st.words);
          toast(
            st.error
              ? `Captions made. ${st.error}`
              : 'Captions made: they show on the video and the timeline.',
            { quiet: !st.error, action: { label: 'Show', run: showCaptions } },
          );
        } else {
          if (capRun.why === 'rr') setRrWait(null);
          if (capRun.why === 'match') setMatchWait(null);
          if (capRun.why === 'lines') setLineWait(null);
          toast(
            st.error
              ? `Captions failed: ${st.error}`
              : 'Captions couldn’t be made.',
            { bad: true },
          );
        }
        return;
      }
    })();
    return () => (gone = true);
  }, [capRun, capDone, showCaptions, toast]);
  // Closed once what's here is kept; a save that fails keeps it open,
  // saying so, unless it's closed anyway.
  // The frame showing, kept as a picture beside the edit, as the export draws it.
  const saveFrame = async () => {
    if (framing || !hostRef.current.keepFrame) return;
    player.pause();
    setFraming(true);
    try {
      const t = clock.get();
      const canvas = await editFrame(editRef.current, t, { store });
      const file = await fileOf(
        canvas,
        { name },
        `frame ${frameWord(t)}`,
        hostRef.current.fileMax,
      );
      if (await hostRef.current.keepFrame(file, canvas.height / canvas.width))
        toast('Saved the frame as a picture beside this video edit.', {
          quiet: true,
        });
    } catch (e) {
      toast(e?.message || 'That frame couldn’t be saved.', { bad: true });
    } finally {
      setFraming(false);
    }
  };
  const close = async () => {
    player.pause();
    if ((await flush()) || hostRef.current.editable === false) {
      // An export going keeps the files it needs (media.js hold).
      if (store.held)
        toast('The export carries on, and finishes on its own.', {
          quiet: true,
        });
      return onClose();
    }
    const big = E.editBytes(editRef.current) > E.MAX_BYTES;
    toast(
      big
        ? 'This edit is too long to keep. Remove some clips to save it.'
        : 'Your last changes couldn’t be saved yet. Fil keeps trying.',
      {
        bad: true,
        action: { label: 'Close anyway', run: onClose },
      },
    );
  };
  // Closed as by its ✕ when the address leaves it (Back), saving first.
  const asked = useRef(closeAsk);
  useEffect(() => {
    if (closeAsk === asked.current) return;
    asked.current = closeAsk;
    close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeAsk]);

  /* What the panels do. */
  const seek = useCallback((t) => player.seek(t), [player]);
  const select = useCallback((ids) => setSel(ids), []);
  // Edit `e` with clip `id`'s `props` (what keyframes can change, keys.js):
  // a keyframe at the playhead when the clip has keyframes for it, or with
  // auto-keyframing on and the playhead over the clip, its first ones.
  const keyedProps = (e, id, props) => {
    let c = E.clipOf(e, id);
    if (!c) return e;
    const t = clock.get();
    const lt = clamp(t - c.at, 0, c.dur);
    const auto = autoRef.current && t >= c.at - 1e-6 && t <= E.endOf(c) + 1e-6;
    const can = keyableFor(c);
    for (const [p, v] of Object.entries(props))
      c =
        v === undefined
          ? { ...c, [p]: undefined }
          : setKeyed(c, p, lt, v, auto && can.includes(p));
    // A picture's or a video's corners: in a rounded box (frame.js), or
    // square again.
    if (
      'rad' in props &&
      c.kind !== 'shape' &&
      c.kind !== 'group' &&
      c.mask !== 'circle'
    ) {
      const round = !!c.keys?.rad?.length || c.rad > 0;
      c = {
        ...c,
        mask: round ? 'round' : undefined,
        rad: round ? c.rad : undefined,
      };
    }
    return { ...e, clips: e.clips.map((x) => (x.id === id ? c : x)) };
  };
  const ops = useMemo(
    () => ({
      change,
      select,
      seek,
      // A scrub: playing stops while it's held; what it returns goes on
      // playing from where it's let go (unless that's the end).
      hold: () => {
        const was = player.playing;
        // (Shuttling backwards stops too.)
        if (was || player.back) player.pause();
        return () => was && player.t < player.length - 0.05 && player.play();
      },
      setDraft: (e) => {
        if (!e) draftBase.current = null;
        else if (!draftRef.current) draftBase.current = editRef.current;
        // (The chapters and captions' places follow their scenes as it's
        // dragged.)
        if (e)
          e = E.fitGroups(
            C.followPlaces(
              draftBase.current,
              MK.followMarkers(
                draftBase.current,
                CH.followChapters(
                  draftBase.current,
                  keepLifts(draftBase.current, e),
                ),
              ),
            ),
          );
        draftRaw.current = e;
        draftRef.current = e;
        setDraft(e);
      },
      // Let go: what the drag did, on top of the edit as it is now (a reply
      // or captions that came meanwhile kept; the drag's where both changed
      // the same thing).
      commitDraft: () => {
        const d = draftRaw.current || draftRef.current,
          base = draftBase.current,
          cur = editRef.current;
        draftRef.current = null;
        draftRaw.current = null;
        draftBase.current = null;
        setDraft(null);
        if (!d) return;
        change(E.tidyLanes(E.rebase(d, base, cur)));
      },
      patch: (id, patch, o) => change((e) => E.patchClip(e, id, patch), o),
      // A drag that changes clip `id` (its volume line on the timeline):
      // shown as it goes, one undo step when it's let go (commitDraft).
      patchDraft: (id, patch) => {
        const base = draftRef.current ? draftBase.current : editRef.current;
        ops.setDraft(E.patchClip(base, id, patch));
      },
      patchMany: (ids, patch) =>
        change((e) => ids.reduce((x, id) => E.patchClip(x, id, patch), e)),
      // Clip `id`'s motion copied (motionCopy.js): its animations and
      // keyframes, held to paste on others (⌥⌘C).
      copyMotion: (
        id = selRef.current.length === 1 ? selRef.current[0] : null,
      ) => {
        const c = id && E.clipOf(editRef.current, id);
        if (!c)
          return toast('Pick one clip to copy its motion.', { quiet: true });
        const m = copyMotion(c);
        if (!m)
          return toast(
            canMove(c)
              ? 'It has no animations or keyframes to copy.'
              : 'Sounds have no motion to copy.',
            { quiet: true },
          );
        motionHeld = m;
        setCopied(m);
        toast(`Copied its motion: ${motionWords(m)}.`, { quiet: true });
      },
      // The motion copied pasted on clips `ids` (those that move, on
      // lanes not locked), all of it or `part` ('anims', 'keys'): one
      // step to undo (⌥⌘V).
      pasteMotion: (ids = selRef.current, part = 'all') => {
        const m = motionHeld;
        if (hostRef.current.editable === false) return;
        if (!m)
          return toast(
            'Copy a clip’s motion first: right-click it, Copy motion.',
            { quiet: true },
          );
        const e = editRef.current;
        const on = ids.filter(
          (id) =>
            canMove(E.clipOf(e, id)) &&
            !E.trackOf(e, E.clipOf(e, id).track)?.lock,
        );
        if (!on.length)
          return toast('Pick the clips to paste the motion on.', {
            quiet: true,
          });
        const r = pasteMotionOn(e, on, m, part);
        change(r.edit);
        const what =
          { anims: 'animations', keys: 'keyframes' }[part] || 'motion';
        const left = r.left.length
          ? ` Left out what ${r.ids.length > 1 ? 'they' : 'it'} can’t have: ${r.left.join(', ')}.`
          : '';
        toast(
          `Pasted the ${what}${r.ids.length > 1 ? ` on ${r.ids.length} clips` : ''}.${left}`,
          { quiet: true, action: undoLast() },
        );
      },
      // What keyframes can change (keys.js): a keyframe at the playhead
      // when the clip has keyframes for it, or with auto-keyframing on
      // and the playhead over the clip, its first ones.
      setProps: (id, props, o) => change((e) => keyedProps(e, id, props), o),
      // Several clips' at once (a drag of several on the frame): [[id, props]].
      setPropsMany: (list, o) =>
        change(
          (e) => list.reduce((x, [id, props]) => keyedProps(x, id, props), e),
          o,
        ),
      // What part of its picture it shows, at the playhead as keyedProps does.
      setCrop: (id, k, o) =>
        change((e) => {
          const c = E.clipOf(e, id);
          if (!c) return e;
          const t = clock.get();
          const next = setCropAt(
            c,
            clamp(t - c.at, 0, c.dur),
            k,
            autoRef.current && t >= c.at - 1e-6 && t <= E.endOf(c) + 1e-6,
          );
          return { ...e, clips: e.clips.map((x) => (x.id === id ? next : x)) };
        }, o),
      toggleKey: (id, p) =>
        change((e) => {
          const c = E.clipOf(e, id);
          const lt = clamp(clock.get() - c.at, 0, c.dur);
          if (p === 'crop')
            return {
              ...e,
              clips: e.clips.map((x) =>
                x.id === id ? toggleCropKey(c, lt) : x,
              ),
            };
          const v = valueAt(c, p, lt);
          if (!keyAt(c, p, lt) && v == null) return e;
          const next = keyAt(c, p, lt)
            ? withoutKey(c, p, lt)
            : withKey(c, p, lt, v);
          return { ...e, clips: e.clips.map((x) => (x.id === id ? next : x)) };
        }),
      // How clip `id`'s keyframes at `lt` (seconds into it) ease to the next.
      easeKeys: (id, lt, ease, o) =>
        change(
          (e) =>
            E.patchClip(e, id, {
              keys: withEase(E.clipOf(e, id), lt, ease).keys,
            }),
          o,
        ),
      // Its keyframes at `from` moved to `to` (a drag on the timeline: one
      // undo step with `o.merge`).
      moveKeys: (id, from, to, o) =>
        change(
          (e) =>
            E.patchClip(e, id, {
              keys: moveKeys(E.clipOf(e, id), from, to).keys,
            }),
          o,
        ),
      // (`o.merge`: a drag on the field's name is one undo step.)
      retime: (id, times, o) => change((e) => E.retime(e, id, times), o),
      // A speed ramp made in one go on clips `ids` (speedMap.js RAMPS; null:
      // one speed again), as edit_video's speed_ramp: one undo step.
      ramp: (ids, kind) =>
        change((e) => ids.reduce((x, id) => E.setRamp(x, id, kind), e)),
      retimeMany: (ids, dur, o) =>
        change((e) => {
          // Each to `dur`, the last first, the story kept together.
          let next = e;
          const list = ids
            .map((id) => E.clipOf(e, id))
            .filter(Boolean)
            .sort((a, b) => b.at - a.at);
          for (const c of list)
            next = E.trimStory(
              next,
              c.id,
              'end',
              E.clipOf(next, c.id).at + dur,
            );
          return next;
        }, o),
      transition: (id, type) => {
        change((e) =>
          E.patchClip(e, id, {
            trans: type
              ? { type, dur: E.clipOf(e, id)?.trans?.dur ?? TRANS_DUR }
              : undefined,
          }),
        );
        setSel([id]);
      },
      transitionMany: (ids, type) =>
        change((e) =>
          ids.reduce(
            (x, id) =>
              E.patchClip(x, id, {
                trans: type
                  ? { type, dur: E.clipOf(x, id)?.trans?.dur ?? TRANS_DUR }
                  : undefined,
              }),
            e,
          ),
        ),
      lane: (id, patch) => {
        change((e) => E.patchTrack(e, id, patch));
        // Locked: its clips let go of, so S, ⌫ and the inspector don't
        // change them.
        if (patch.lock)
          setSel((s) =>
            s.filter((cid) => E.clipOf(editRef.current, cid)?.track !== id),
          );
      },
      // A lane dragged up or down (Timeline), to place `at` between lanes.
      moveLane: (id, at) => change((e) => E.moveLane(e, id, at)),
      // A lane heard alone, along with any others soloed (`only`: it alone,
      // or, already so, none); again, not.
      solo: (id, only) =>
        setSolo((s) =>
          only
            ? s.length === 1 && s[0] === id
              ? []
              : [id]
            : s.includes(id)
              ? s.filter((x) => x !== id)
              : [...s, id],
        ),
      unsolo: () => setSolo([]),
      // How loud its export is made (loudness.js), as Export sets it.
      loudness: (v) =>
        change((e) => ({ ...e, loud: v === LOUD_DEFAULT ? undefined : v })),
      split: () => {
        const t = clock.get();
        // A chapter picked: a new one from the playhead.
        if (CH.chapterOfSel(selRef.current)) return ops.addChapter(t);
        // A marker picked: what's under the playhead, as with nothing picked.
        if (MK.markerOfSel(selRef.current)) {
          setSel([]);
          selRef.current = [];
        }
        // A caption picked: split at the word at the playhead.
        const cid = cueOfSel(selRef.current);
        if (cid) {
          const cue = C.cuesNow(editRef.current).find((c) => c.id === cid);
          const k = cue ? cue.words.findLastIndex((w) => t >= w.t0 - 0.02) : -1;
          if (!(k > 0))
            return toast(
              'Move the playhead to a word in the caption to split it there.',
              { quiet: true },
            );
          return ops.capTrack((tr) => C.splitCue(tr, cue, k));
        }
        // (Not one on a locked lane.)
        const ids = selRef.current.filter((id) =>
          E.pickable(editRef.current).includes(id),
        );
        if (selRef.current.length && !ids.length)
          return toast('Its lane is locked: unlock it to split it.', {
            quiet: true,
          });
        const [next, made] = E.splitClips(editRef.current, ids, t);
        if (!made.length)
          return toast(
            selRef.current.length
              ? 'Move the playhead over the clip to split it there.'
              : 'Nothing under the playhead to split.',
            { quiet: true },
          );
        change(next);
        if (selRef.current.length) setSel(made);
      },
      // Delete closes up the story where a scene was cut out, the scene
      // taking what plays during it (its voiceover) unless `alone` (⌥);
      // ⇧ closes every gap.
      remove: (ripple, alone) => {
        // Nothing picked, a part marked In to Out: that part cut out.
        if (!selRef.current.length) return ioRef.current && ops.cutMarked();
        const chapter = CH.chapterOfSel(selRef.current);
        if (chapter) return ops.removeChapter(chapter);
        const marker = MK.markerOfSel(selRef.current);
        if (marker) return ops.removeMarker(marker);
        const cid = cueOfSel(selRef.current);
        if (cid) {
          const cue = C.cuesNow(editRef.current).find((c) => c.id === cid);
          if (cue) ops.capTrack((tr) => C.removeCue(tr, cue));
          setSel(['cap']);
          return;
        }
        if (capSelected(selRef.current)) return;
        const e = editRef.current;
        const ids = selRef.current;
        const went = alone ? [] : E.attachedTo(e, ids);
        // Lines recorded again: their takes heard under them again.
        const lines = ids.filter((id) => E.clipOf(e, id)?.rr?.over);
        change(
          E.tidyLanes(
            keepingLines(e, lines, (x) =>
              E.removeClips(x, ids, {
                ripple: ripple ? true : 'scenes',
                attached: !alone,
              }),
            ),
          ),
        );
        setSel([]);
        if (went.length)
          sayWent(
            ids.map((id) => E.clipOf(e, id)).filter(E.isScene),
            went.map((id) => E.clipOf(e, id)),
          );
      },
      duplicate: () => {
        if (
          !selRef.current.length ||
          capSelected(selRef.current) ||
          CH.chapterOfSel(selRef.current) ||
          MK.markerOfSel(selRef.current)
        )
          return;
        const e = editRef.current;
        const src = selRef.current.map((id) => E.clipOf(e, id)).filter(Boolean);
        let [next, ids] = E.duplicateClips(e, selRef.current);
        // Scenes go in straight after, the rest making room.
        if (src.every(E.isScene))
          next = E.tidyLanes(
            E.insertScenes(
              next,
              ids,
              Math.max(...src.map(E.endOf)),
              E.homesOf(ids, src),
              { fresh: true },
            ),
          );
        change(next);
        setSel(ids);
      },
      addItem: (item, at, lane) => {
        // On one of the edit's frames (24, 25, 30 or 60 a second).
        const t = E.onFrame(at, editRef.current.fps || 30);
        let [next, id] = E.addItemAt(editRef.current, item, t, lane);
        // Dropped over a scene, a scene goes in at the nearest cut.
        if (
          lane &&
          E.isScene(E.clipOf(next, id)) &&
          E.landsOnScene(next, [id], 0, { [id]: lane })
        )
          next = E.tidyLanes(
            E.insertScenes(next, [id], t, { [id]: lane }, { fresh: true }),
          );
        change(next);
        setSel([id]);
      },
      addAtPlayhead: (item) => {
        const t = clock.get();
        let [next, id] = E.addItemAt(editRef.current, item, t, null);
        // A scene over another goes in at the nearest cut.
        // On its kind's first lane: over a scene there, it goes in at the
        // nearest cut.
        const home = {
          [id]: next.tracks.filter((x) => x.kind === item.kind).at(-1)?.id,
        };
        if (
          E.isScene(E.clipOf(next, id)) &&
          (E.sceneAt(editRef.current, t) || E.landsOnScene(next, [id], 0, home))
        )
          next = E.tidyLanes(
            E.insertScenes(next, [id], t, home, { fresh: true }),
          );
        change(next);
        setSel([id]);
      },
      // The Insert tab's (inserts.js): at the playhead or `at`, on `lane` or
      // the one it goes on (B-roll, scenes and graphics over what's showing), and
      // at `x`, `y` on the frame when dropped there.
      insert: (item, { at, lane, x, y } = {}) => {
        if (!item) return;
        const fps = editRef.current.fps || 30;
        const t =
          at != null ? Math.round(at * fps) / fps : E.frameIn(clock.get(), fps);
        let [next, id] = E.addItemAt(editRef.current, item, t, lane || null);
        if (x != null && y != null)
          next = E.patchClip(next, id, { x: Math.round(x), y: Math.round(y) });
        change(next);
        setSel([id]);
      },
      // Files picked or dropped on the Insert tab's Upload (`g`: 'graphics'
      // or 'broll'): each into the library and onto the canvas beside this
      // edit (host.upload), then over the video from where the playhead
      // was, one after another, `progress({ i, n, file, sent, total })`
      // hearing each go. A file that doesn't go up is skipped (the canvas says
      // why: too big a file, the disk full).
      upload: async (files, g, progress) => {
        const fps = editRef.current.fps || 30;
        const from = E.frameIn(clock.get(), fps);
        let t = from;
        const ids = [];
        let last = null;
        for (const [i, file] of files.entries()) {
          const up = hostRef.current.upload;
          if (!up) break;
          const tell = (sent, total) =>
            progress?.({ i, n: files.length, file, sent, total });
          tell(0, file.size);
          const len = file.type.startsWith('video/')
            ? await lengthOfFile(file)
            : 0;
          const got = await up(file, (p) => tell(p.sent, p.total));
          const item = got && ownItem({ ...got, len: got.len || len }, g);
          if (!item) continue;
          // Its bytes are here: kept, so the editor doesn't download them
          // (an SVG plays as its PNG, which the library makes).
          if (!/svg/.test(file.type)) await keepHere(item.asset, file);
          // Its link comes with the library's next load.
          for (let k = 0; k < 40 && !hostRef.current.url(item.asset); k++)
            await sleep(50);
          const [next, id] = E.addItemAt(editRef.current, item, t, null);
          change(next);
          ids.push(id);
          setSel(ids.slice());
          t = E.endOf(E.clipOf(next, id));
          last = item;
        }
        if (!last) return ids;
        const many = ids.length > 1;
        const how =
          g === 'graphics'
            ? many
              ? 'go over the video one after another'
              : 'is over the video'
            : many
              ? 'play as B-roll one after another'
              : 'plays as B-roll';
        const off =
          !many && g === 'broll' && last.kind === 'video'
            ? ', its sound off'
            : '';
        toast(
          `${many ? `${ids.length} files` : last.name} ${how} from ${E.timecode(from, fps)}${off}. ${many ? 'They’re' : 'It’s'} on the canvas too, beside this edit.`,
          { quiet: true },
        );
        return ids;
      },
      // The recorder, for placeholder (or take) `id` (record.js). One
      // recorded again shows its words in the teleprompter (rerecord.js).
      record: (id) => {
        let c = E.clipOf(editRef.current, id);
        if (!isRec(c)) return;
        if (!hostRef.current.upload)
          return toast(
            'Only people who can edit this canvas can record into it.',
            { quiet: true },
          );
        player.pause();
        // A take matched in pieces: one clip again, to record into.
        if (c.rr?.matched && piecesOf(editRef.current, c).length > 1)
          change((e) => keepingLines(e, [id], (x) => gathered(x, id)));
        // What's said at a camera or voice, as it's placed now: its script and
        // timing (rerecord.js pickUp); its lane's cameras too.
        change((e) => pickUpLane(e, id, C.trackFor(e), nameOf));
        c = E.clipOf(editRef.current, id);
        setSel([id]);
        if (c.rr || laneCameras(editRef.current, id).some((x) => x.rr))
          setPrompt({ on: true });
        setRecFor(id);
      },
      // The recorder moved on to the lane's camera `id` (the camera staying
      // open): what's said under it now its script. A take in it stays as
      // it is until another's recorded.
      recordOn: (id) => {
        change((e) => pickUp(e, id, C.trackFor(e), nameOf));
        setSel([id]);
        setRecFor(id);
      },
      // Record › `way` (record.js RECORD_WAYS): a new placeholder at `at`
      // (the playhead) and its recorder at once; or, for clips `ids`, the
      // stretch they take up (or the part marked In to Out in it) recorded
      // again, its words as they were said in the teleprompter, read first
      // when they aren't yet (priced, asked at `point`).
      recordWay: (way, { ids, at, point } = {}) => {
        if (!hostRef.current.upload)
          return toast(
            'Only people who can edit this canvas can record into it.',
            { quiet: true },
          );
        const e = editRef.current;
        const F = E.frameOf(e.ratio);
        const rec = recOfWay(way);
        let item, t;
        if (ids?.length) {
          const st = stretchOf(e, ids, ioRef.current);
          if (!st) return;
          const track = C.trackFor(e);
          const files = unread(e, track, st.a, st.b, st.from);
          if (files.length)
            return ops.readFirst({ way, ids, files, st, point });
          const words = wordsIn(e, track, st.a, st.b, st.from);
          const first = E.clipOf(e, st.from[0]);
          const name = first ? nameOf(first) : 'the clip';
          // Long: a part at a time, picked up at the first part still to
          // record when its parts are there already (a session left off).
          const had = partsFor(e, rec, st);
          if (had) {
            const on = had.find((x) => !x.asset) || had[0];
            const n = had.filter((x) => x.asset).length;
            ops.record(on.id, way);
            if (n)
              toast(
                n === had.length
                  ? `All ${n} parts are recorded. Pick one to record it again.`
                  : `Picking up at part ${on.rr.part[0]} of ${had.length}: ${n} recorded so far.`,
                { quiet: true },
              );
            return on.id;
          }
          const [withParts, firstId] = addParts(
            e,
            rec,
            st,
            words,
            name,
            partSecsRef.current,
          );
          if (firstId) {
            change(E.tidyLanes(withParts));
            ops.record(firstId, way);
            return firstId;
          }
          item = againItem(rec, st, words, F);
          item.name = `${REC_LABEL[rec]} · ${name}`.slice(0, 60);
          item.rr.name = name.slice(0, 60);
          t = st.a;
        } else {
          item = recItem(rec, F);
          const fps = e.fps || 30;
          t =
            at != null
              ? Math.round(at * fps) / fps
              : E.frameIn(clock.get(), fps);
        }
        const [next, id] = E.addItemAt(e, item, t, null);
        // (Over what's said: its words to say, rerecord.js pickUp.)
        change(
          E.tidyLanes(
            ids?.length ? next : pickUp(next, id, C.trackFor(next), nameOf),
          ),
        );
        ops.record(id, way);
        return id;
      },
      // Placeholder `id` kept to its own script (`own`), or reading what's
      // said under it again (rerecord.js pickUp).
      ownScript: (id, own) => {
        const c = E.clipOf(editRef.current, id);
        if (!c || c.rr?.takes?.length) return;
        if (own)
          change((e) =>
            E.patchClip(e, id, {
              own: true,
              rr: c.rr?.auto ? undefined : c.rr,
              ...(c.rr?.auto &&
              !c.asset &&
              c.name?.startsWith(`${REC_LABEL[c.rec]} · `)
                ? { name: REC_LABEL[c.rec] }
                : {}),
            }),
          );
        else
          change((e) =>
            pickUp(
              E.patchClip(e, id, { own: undefined }),
              id,
              C.trackFor(e),
              nameOf,
            ),
          );
      },
      // Captions for clip `id`'s sound: made first when it has none (priced
      // at `point`, then shown with their look in the inspector), else
      // their look in the inspector.
      captionClip: (id, point) => {
        const c = E.clipOf(editRef.current, id);
        if (!c?.asset) return;
        const track = C.trackFor(editRef.current);
        if (C.capOf(editRef.current)?.file && track?.words?.[c.asset])
          return showCaptions();
        const cap = hostRef.current.captions;
        if (!cap?.can)
          return toast('Captions aren’t available here.', { quiet: true });
        openPanel(
          pointAt(
            point || { x: innerWidth / 2 - 140, y: innerHeight / 2 - 120 },
          ),
          (close) => (
            <ReadWords
              name={nameOf(c)}
              secs={c.len || c.dur}
              close={close}
              quote={() => ops.capQuote([c.asset])}
              title="Make its captions"
              label="Make captions"
              lead={`${nameOf(c)} has no captions yet. They’re made from what’s said in it, timed to each word, then their look opens in the inspector.`}
              go={async (q) => {
                const ok = await ops.capStart([c.asset], q, undefined, {
                  why: 'clip',
                });
                if (ok === 'busy')
                  toast(
                    'Captions are being made for this video. Try again once they’re in.',
                    { quiet: true },
                  );
              }}
            />
          ),
          { label: 'Make its captions', className: 've-export-panel' },
        );
      },
      // The parts of the stretch placeholder `id` records again (its group's,
      // or it alone) made again `every` seconds long (0: one part), the way
      // its first looks kept; its recorder on the first. Once some are
      // recorded, just the ones that aren't (rerecord.js reparts), its
      // recorder on the one where it was, or the next.
      resplit: (id, every) => {
        const e = editRef.current;
        const c = E.clipOf(e, id);
        if (!c?.rr) return;
        setPartSecs(every);
        const group = c.rr.group
          ? e.clips.filter((x) => x.rr?.group === c.rr.group)
          : [c];
        const look = Object.fromEntries(
          [
            'fit',
            'mask',
            'rad',
            'scale',
            'x',
            'y',
            'crop',
            'box',
            'fill',
            'split',
            'ar',
          ].map((k) => [k, group[0][k]]),
        );
        if (group.some((x) => x.asset || x.rr.takes?.length)) {
          const [next, made] = c.rr.group
            ? reparts(e, c.rr.group, every, C.trackFor(e), look)
            : [e, []];
          if (!made.length)
            return toast(
              'Every part is recorded, so there’s none to cut again.',
              { quiet: true },
            );
          const on =
            made
              .map((x) => E.clipOf(next, x))
              .find((x) => x.rr.b > c.rr.a + 0.05) || E.clipOf(next, made[0]);
          const all = partClips(next, c.rr.group);
          change(E.tidyLanes(next));
          setSel([on.id]);
          setRecFor(on.id);
          toast(
            `${made.length === 1 ? 'The part' : `The ${made.length} parts`} not recorded yet ${made.length === 1 ? 'is' : 'are'} cut again; the ${all.length - made.length} recorded stay as they are.`,
            { quiet: true, action: undoLast() },
          );
          return;
        }
        const a = Math.min(...group.map((x) => x.rr.a)),
          b = Math.max(...group.map((x) => x.rr.b));
        const st = { a, b, from: c.rr.from };
        const drop = new Set(group.map((x) => x.id));
        const rest = { ...e, clips: e.clips.filter((x) => !drop.has(x.id)) };
        const words = wordsIn(rest, C.trackFor(rest), a, b, st.from);
        let [next, firstId] = addParts(
          rest,
          c.rec,
          st,
          words,
          c.rr.name || nameOf(c),
          every,
          look,
        );
        if (!firstId && every)
          toast(
            every === 'sentence'
              ? 'It’s one sentence, so it stays one part.'
              : every === 'line'
                ? 'It’s one line, so it stays one part.'
                : 'It’s short, so it stays one part.',
            { quiet: true },
          );
        if (!firstId) {
          const item = againItem(c.rec, st, words, E.frameOf(e.ratio));
          item.name = `${REC_LABEL[c.rec]} · ${c.rr.name || ''}`.slice(0, 60);
          item.rr.name = c.rr.name;
          [next, firstId] = E.addItemAt(rest, item, a, null);
          next = E.patchClip(next, firstId, look);
        }
        change(E.tidyLanes(next));
        setSel([firstId]);
        setRecFor(firstId);
      },
      // The cameras on clip `id`'s lane still to record cut again by Auto
      // (rerecord.js recutLane): at each chapter, each voice and where a
      // long one pauses, each moment looking as it did; the recorder on
      // the one now where `id` starts.
      recutLane: (id) => {
        const e = editRef.current;
        const c = E.clipOf(e, id);
        if (!c) return;
        const track = C.trackFor(e);
        const [cut, n] = recutLane(pickUpLane(e, id, track, nameOf), id, track);
        setPartSecs('auto');
        if (!n.cut && !n.joined)
          return toast(
            n.open
              ? 'Its cameras already start at each chapter, scene and pause.'
              : 'Every camera on this lane is recorded, so there’s none to cut again.',
            { quiet: true },
          );
        const on =
          cut.clips.find(
            (x) =>
              x.rec === 'cam' &&
              laneOf(x) === laneOf(c) &&
              x.at <= c.at + 1e-3 &&
              E.endOf(x) > c.at + 1e-3,
          ) || c;
        const next = pickUpLane(cut, on.id, track, nameOf);
        const left = laneCameras(next, on.id).filter((x) => !x.asset).length;
        change(E.tidyLanes(next));
        setSel([on.id]);
        setRecFor(on.id);
        toast(
          `Cut again at each chapter, scene and pause: ${left} camera${left === 1 ? '' : 's'} to record, each looking as it did. The recorded ones stay as they are.`,
          { quiet: true, action: undoLast() },
        );
      },
      // Take `asset` (one of clip `id`'s takes, rerecord.js takesOf)
      // starred: put in its place on time again (takeIn), and matched
      // when the clip was or the take was the last time it was in: free
      // with its words read, else asked with its price at `point`.
      useTake: async (id, asset, { point } = {}) => {
        let c = E.clipOf(editRef.current, id);
        const t = takesOf(c).find((x) => x.asset === asset);
        if (!t || t.on) return;
        const all = piecesOf(editRef.current, c);
        const matched = all.some((x) => x.rr?.matched);
        // (One step to undo.)
        const merge = 'star-' + id;
        if (all.length > 1)
          change((e) => keepingLines(e, [id], (x) => gathered(x, id)), {
            merge,
          });
        c = E.clipOf(editRef.current, id);
        await ops.takeIn(
          id,
          {
            kind: c.kind === 'audio' ? 'audio' : 'video',
            asset,
            len: t.len,
            name: t.name,
            node: t.node,
            clean: t.clean,
          },
          { whole: true, keep: true, merge },
        );
        const label = `Take ${t.k}${c.rr.part ? ` of part ${c.rr.part[0]}` : c.rr.line ? ` of line ${c.rr.line}` : ''}`;
        if ((matched || t.m) && C.trackFor(editRef.current)?.words?.[asset])
          return ops.matchNow(id, { lead: `${label} is in, matched:`, merge });
        if (matched) return ops.matchTime(id, { point });
        toast(`${label} is in, on time.`, { quiet: true, action: undoLast() });
      },
      // Take clip `id`'s words read (priced, asked at `point`) to check
      // them against the script: the lines it missed, or said very
      // differently, marked in the inspector (rerecord.js takeLines).
      readLines: async (id, { point = null } = {}) => {
        const c = E.clipOf(editRef.current, id);
        if (!c?.rr || !c.asset) return;
        const cap = hostRef.current.captions;
        if (!cap?.can)
          return toast(
            'Checking the lines needs captions, which aren’t available here.',
            { quiet: true },
          );
        let q;
        try {
          q = await ops.capQuote([c.asset]);
        } catch (err) {
          return toast(err?.message || 'Its words can’t be read right now.', {
            bad: true,
          });
        }
        const go = async (quote) => {
          const ok = await ops.capStart([c.asset], quote, undefined, {
            hide: true,
            why: 'lines',
          });
          if (ok === true) setLineWait({ id, asset: c.asset });
          else if (ok === 'busy')
            toast(
              'Captions are being made for this video. Try again once they’re in.',
              { quiet: true },
            );
        };
        openPanel(
          pointAt(
            point || { x: innerWidth / 2 - 140, y: innerHeight / 2 - 120 },
          ),
          (close) => (
            <ReadWords
              name="Your take"
              secs={c.len || c.dur}
              close={close}
              quote={() => Promise.resolve(q)}
              go={go}
              title="Check the lines"
              label="Check the lines"
              lead="Your take’s words are read and set against the script. Lines you missed, or said very differently, are marked, each to record again by itself. Matching the timing is free after."
            />
          ),
          { label: 'Check the lines', className: 've-export-panel' },
        );
      },
      // Line `k` of take clip `id` recorded again by itself (rerecord.js
      // withLine): a placeholder over the line, just over the take, and
      // its recorder, the way the take in the clip was recorded. The take
      // is matched first (free, its words read), so the line lands where
      // it's said. A line recorded again already: recorded into again.
      recordLine: (id, k) => {
        if (!hostRef.current.upload)
          return toast(
            'Only people who can edit this canvas can record into it.',
            { quiet: true },
          );
        const e = editRef.current;
        const c = E.clipOf(e, id);
        if (!c?.rr) return;
        const head = piecesOf(e, c)[0] || c;
        const way = waysFor(c.rec)[0];
        const had = linesOver(e, head.id).get(k);
        if (had) return ops.record(had.id, way);
        if (c.rr.over) return ops.record(head.id, way);
        const track = C.trackFor(e);
        if (
          !head.rr.matched &&
          track?.words?.[head.asset] &&
          ops.matchNow(head.id, { quiet: true })
        )
          toast(
            'Your take is matched to the original’s timing first, so the line lands where it’s said.',
            { quiet: true },
          );
        const [next, lid] = withLine(editRef.current, head.id, k, track);
        if (!lid) return;
        change(E.tidyLanes(next));
        ops.record(lid, way);
        return lid;
      },
      // A clip to record again whose words aren't read yet (`files`): read
      // first, its price on the button asked at `point`, then recorded.
      readFirst: ({ way, ids, files, st, point }) => {
        const cap = hostRef.current.captions;
        const first = E.clipOf(editRef.current, ids[0]);
        const name = first ? nameOf(first) : 'This clip';
        if (!cap?.can)
          return toast(
            `${name}’s words aren’t read yet, and captions aren’t available here, so it can’t be timed.`,
            { quiet: true },
          );
        const secs = editRef.current.clips
          .filter((c) => files.includes(c.asset))
          .reduce((n, c) => n + (c.len || c.dur), 0);
        openPanel(
          pointAt(
            point || { x: innerWidth / 2 - 140, y: innerHeight / 2 - 120 },
          ),
          (close) => (
            <ReadWords
              name={name}
              secs={secs || st.b - st.a}
              close={close}
              quote={() => ops.capQuote(files)}
              go={async (q) => {
                const ok = await ops.capStart(files, q, undefined, {
                  hide: true,
                  why: 'rr',
                });
                if (ok === true) setRrWait({ way, ids, files });
                else if (ok === 'busy')
                  toast(
                    'Captions are being made for this video. Try again once they’re in.',
                    { quiet: true },
                  );
              }}
            />
          ),
          { label: 'Read its words first', className: 've-export-panel' },
        );
      },
      // A take (Recorder.jsx: { file, w, h, len, name }) into clip `id`:
      // into the library and onto the canvas beside this edit (host.upload),
      // then in the clip's place (record.js withTakes), as long as the clip
      // or, `whole`, as the take; a screen's camera (`cam`: { take, into })
      // with it. `progress(share)` hears them go up. Of a long stretch's
      // parts or a lane's cameras, it goes on to the next still to record,
      // and closes once this was the last. `stay`: Go to next part unticked,
      // or a part's take kept as it pauses in the teleprompter's Learn, its
      // recorder staying on the part for another (said in the recorder, not
      // here). `said`:
      // where its speech is, heard in the recorder; `fit`: the part of it
      // to put in and where in its part, as fitted on review (seconds of
      // its file; rerecord.js placeInTime); `room`: kept whole past its
      // part, what comes after moving later.
      take: async (
        id,
        take,
        {
          whole,
          progress,
          cam,
          match,
          clean,
          eyes,
          lips,
          trim,
          stay,
          quiet,
          said,
          fit,
          room,
          rest,
        } = {},
      ) => {
        const up = hostRef.current.upload;
        if (!up) throw new Error('This canvas can’t take files from you.');
        const list = [take, ...(cam?.take ? [cam.take] : [])];
        // Measured against its lips as it goes up (ticked on review).
        const lipsRead = lips ? lipsOf(take.file) : null;
        const got = [];
        progress?.(0);
        for (const [i, t] of list.entries()) {
          const g = await up(
            t.file,
            (p) =>
              p.total > 0 && progress?.((i + p.sent / p.total) / list.length),
          );
          if (!g?.asset)
            throw new Error('The take couldn’t be saved. Try again.');
          // Its bytes are here: kept, so the editor doesn't download them,
          // and its cursor (a screen's) known.
          await keepHere(g.asset, t.file);
          if (t.cursor) keepCursor(g.asset, t.cursor);
          got.push({
            ...g,
            kind: 'video',
            name: t.name,
            len: t.len || g.len,
            w: t.w,
            h: t.h,
            fx: t.fx,
            look: t.look,
          });
        }
        progress?.(1);
        for (
          let k = 0;
          k < 40 && got.some((g) => !hostRef.current.url(g.asset));
          k++
        )
          await sleep(50);
        const was = E.clipOf(editRef.current, id);
        if (!was)
          throw new Error(
            'Its clip isn’t in this video any more. The take is on the canvas.',
          );
        // A take matched in pieces, moved back to from along its parts: one
        // clip again, to record into, one step to undo with the take. (This
        // take's own step, held however long its file takes to be read: on
        // a busy Mac that was 7 s, and the take came off without the rest.)
        const merge = 'take-' + id + '-' + Date.now();
        if (was.rr && piecesOf(editRef.current, was).length > 1)
          change((e) => keepingLines(e, [id], (x) => gathered(x, id)), {
            merge,
            hold: true,
          });
        // Keep this part: the rest of its part after what's kept, a
        // placeholder of its own looking as it did there, next to record.
        let restId = null;
        if (rest && was.rr)
          change(
            (e) => {
              const [next, r] = restOfPart(e, id, rest, C.trackFor(e));
              restId = r;
              return next;
            },
            { merge, hold: true },
          );
        const sync = lipsRead && (await lipsRead);
        await ops.takeIn(id, got[0], {
          whole,
          cam: got[1] ? { item: got[1], into: cam.into } : null,
          keep: !!was.rr,
          trim: !!trim,
          quiet: !!quiet,
          said,
          fit,
          room: !!room,
          lips: sync?.sure ? sync.sd : undefined,
          merge,
          hold: true,
        });
        // A part at a time, or a lane's cameras one after another: on to the
        // next without a take, or closed once this was the last. (Another
        // take of one recorded already, with none left: it stays there.)
        let allDone = 0;
        if (!stay) {
          const row = was.rr?.group
            ? partClips(editRef.current, was.rr.group)
            : laneCameras(editRef.current, id);
          // (The rest of a part kept that's in no row, a voice's or a
          // camera's put in over what's said: next all the same.)
          const next =
            nextToRecord(row, id) ||
            (restId && E.clipOf(editRef.current, restId)) ||
            null;
          if (next) ops.recordOn(next.id);
          else if (row.length > 1 && !was.asset) {
            allDone = row.length;
            setRecFor(null);
          }
        }
        const allSaid = allDone ? `All ${allDone} parts are recorded. ` : '';
        // Studio Sound as it goes in (asked for in the recorder, its price
        // on Use).
        if ((was.rr || was.rec === 'cam') && clean)
          ops.cleanTake(id, { promised: cleanCredits(got[0].len || 0) });
        // (And what came of measuring its lips.)
        const lipsSaid = !lipsRead
          ? ''
          : !sync?.sure
            ? ' Its lips couldn’t be measured clearly, so its sound stays as recorded.'
            : ` Its sound plays ${syncSaid(sync.sd)}, to match your lips.`;
        // Its eyes turned to the lens (ticked, at the price on Use take),
        // the video made put in its clip once it's done.
        if (eyes) ops.eyesTake(id, { promised: eyeCredits(got[0].len || 0) });
        // Matched to the original's timing (ticked, at the price on Use
        // take): its words read first.
        if (allDone && was.rr && match) toast(allSaid.trim(), { quiet: true });
        if (was.rr && match)
          return ops.matchTime(id, {
            promised: C.captionCredits(got[0].len || 0),
          });
        if (stay) return;
        const left = restId && E.clipOf(editRef.current, restId);
        if (left)
          return toast(
            `Your take is in up to where you kept it. The ${E.lengthLabel(Math.round(left.dur * 10) / 10)} left is next to record, looking as it did.`,
            { quiet: true, action: undoLast() },
          );
        // (And that its eyes are being turned to the lens.)
        const eyesSaid = eyes ? ' NVIDIA is turning its eyes to the lens.' : '';
        toast(
          allSaid +
            (was.rr?.line
              ? `Line ${was.rr.line} is in where it’s said, your take quiet under it. It’s on the canvas too.`
              : was.rr
                ? `Your take is in, on time with ${was.rr.name || 'the clip'}, its sound off under it. It’s on the canvas too.`
                : `Your take is in ${was.name || 'the clip'}. It’s on the canvas too, beside this edit.`) +
            lipsSaid +
            eyesSaid,
          { quiet: true, action: undoLast() },
        );
      },
      // Take clip `id` (recording its `rr` again) matched to the original's
      // timing: its words read as captions are (priced: started at once
      // within `promised` cents, the price its button showed, else
      // asked at `point`), then each phrase put where the original's
      // started (matchNow). Free when its words are read already.
      matchTime: async (id, { promised = null, point = null } = {}) => {
        const c = E.clipOf(editRef.current, id);
        if (!c?.rr || !c.asset) return;
        if (C.trackFor(editRef.current)?.words?.[c.asset])
          return ops.matchNow(id);
        const cap = hostRef.current.captions;
        if (!cap?.can)
          return toast(
            'Matching the timing needs captions, which aren’t available here.',
            { quiet: true },
          );
        const go = async (q) => {
          const ok = await ops.capStart([c.asset], q, undefined, {
            hide: true,
            why: 'match',
          });
          if (ok === true) {
            setMatchWait({ id, asset: c.asset });
            toast('Your take is in. Reading its words to match the timing…', {
              quiet: true,
            });
          } else if (ok === 'busy') {
            // Another part's words being read: this one next.
            setMatchQueue((list) => [
              ...list.filter((x) => x.id !== id),
              { id, promised: q?.credits ?? promised },
            ]);
          }
        };
        let q;
        try {
          q = await ops.capQuote([c.asset]);
        } catch (err) {
          return toast(err?.message || 'Its words can’t be read right now.', {
            bad: true,
          });
        }
        if (promised != null && q.credits <= promised) return go(q);
        openPanel(
          pointAt(
            point || { x: innerWidth / 2 - 140, y: innerHeight / 2 - 120 },
          ),
          (close) => (
            <ReadWords
              name="Your take"
              secs={c.len || c.dur}
              close={close}
              quote={() => Promise.resolve(q)}
              go={go}
              title="Match the timing"
              label="Match the timing"
              lead="Your take’s words are read, then each sentence goes where the original’s started. Only the pauses between them change."
            />
          ),
          { label: 'Match the timing', className: 've-export-panel' },
        );
      },
      // Studio Sound on take clip `id`'s file (Cleanvoice, server/
      // cleanVoice.js, the picture kept in step: recNode.js clipOpts),
      // started within `promised` cents, the price its button showed;
      // else said, to start from its inspector.
      cleanTake: async (id, { promised = null } = {}) => {
        const c = E.clipOf(editRef.current, id);
        const cl = hostRef.current.clean;
        if (!c?.asset || !cl?.can) return;
        const opts = clipOpts();
        try {
          const q = await cl.quote(c.asset, opts);
          if (q.done) return;
          if (promised != null && q.credits > promised)
            return toast(
              `Studio Sound would cost ${money(q.credits)} for this take: start it from its inspector.`,
              { quiet: true },
            );
          const out = await cl.start(c.asset, opts, q.token);
          const done = out.done
            ? { job: out.done.job, id: out.done.asset, opts }
            : { job: out.job, opts };
          change((e) => ({
            ...e,
            clips: e.clips.map((x) =>
              x.asset === c.asset ? { ...x, clean: done } : x,
            ),
          }));
        } catch (err) {
          toast(err?.message || 'Studio Sound couldn’t start.', { bad: true });
        }
      },
      // Eye contact on take clip `id`'s file (NVIDIA's: EyeContactSection.jsx
      // fixEyes), started within `promised` cents, the price Use take showed.
      // How it goes shows in the take's Eye contact section; the video made
      // goes in its clip (swapTake), wherever the take is by then, and the take
      // stays as it is when it can't be made (said).
      eyesTake: async (id, { promised = null } = {}) => {
        const c = E.clipOf(editRef.current, id);
        const h = hostRef.current;
        const eyes = h.editable !== false ? h.eyes : null;
        if (!c?.asset || !eyes) return;
        const was = c.asset;
        const into = (a) => {
          const e = editRef.current;
          const x =
            E.clipOf(e, id)?.asset === was
              ? E.clipOf(e, id)
              : e.clips.find((y) => y.asset === was && y.rec === c.rec);
          if (x) ops.swapTake(x.id, a);
        };
        try {
          await fixEyes(
            { name: c.name, ...(h.asset?.(was) || {}), id: was },
            eyes,
            {
              promised,
              onShow: into,
              onFail: (why) =>
                toast(`Eye contact on ${nameOf(c)}: ${why}`, { bad: true }),
            },
          );
        } catch (err) {
          toast(err?.message || 'Eye contact couldn’t start.', { bad: true });
        }
      },
      // Every camera take in `sound` given Studio Sound and in `eyes` eye
      // contact (CamerasSection.jsx, whose button with their price was the
      // confirmation), each within what it was priced at; what's on its way
      // when it stops, or this closes, finishes and no more start. Why any
      // couldn't be made stays in the section, not a toast each.
      fixCameras: async ({ sound = [], eyes = [] }) => {
        if (camRun.current) return;
        const run = (camRun.current = { stop: false });
        const opts = clipOpts();
        const clipFor = (t) =>
          E.clipOf(editRef.current, t.clip) ||
          editRef.current.clips.find((x) => x.asset === t.asset);
        setCamFix({
          total: sound.length + eyes.length,
          done: 0,
          failed: [],
          eyes: eyes.length > 0,
        });
        const out = await fixCameras(
          { sound, eyes },
          {
            clean: async (t) => {
              const cl = hostRef.current.clean;
              const c = clipFor(t);
              if (!c?.asset || !cl?.can)
                throw new Error('Studio Sound isn’t available here.');
              const on = (clean) =>
                change((e) => ({
                  ...e,
                  clips: e.clips.map((x) =>
                    x.asset === c.asset ? { ...x, clean } : x,
                  ),
                }));
              if (c.clean?.id && c.clean.off)
                return on({ ...c.clean, off: undefined });
              const q = await cl.quote(c.asset, opts);
              if (!q.done && t.credits != null && q.credits > t.credits)
                throw new Error(
                  `Studio Sound would cost ${money(q.credits)} for this take: start it from its inspector.`,
                );
              const got = await cl.start(c.asset, opts, q.token);
              on(
                got.done
                  ? { job: got.done.job, id: got.done.asset, opts }
                  : { job: got.job, opts },
              );
            },
            fix: async (t) => {
              const h = hostRef.current;
              const c = clipFor(t);
              if (!c?.asset || !h.eyes)
                throw new Error('Eye contact isn’t available here.');
              const was = c.asset;
              let why = '',
                put = false;
              await fixEyes(
                { name: c.name, ...(h.asset?.(was) || {}), id: was },
                h.eyes,
                {
                  promised: t.credits ?? null,
                  onShow: (a) => {
                    put = true;
                    const x = clipFor(t);
                    if (x) ops.swapTake(x.id, a, { quiet: true });
                  },
                  onFail: (w) => (why = w),
                },
              );
              await eyesOver(was);
              if (!put)
                throw new Error(
                  why ||
                    'The eye contact video couldn’t be opened. It’s in your library.',
                );
            },
            stopped: () => run.stop,
            told: (now) => setCamFix((x) => x && { ...x, ...now }),
          },
        );
        camRun.current = null;
        setCamFix(
          out.failed.length ? { over: true, failed: out.failed } : null,
        );
      },
      stopCameras: () => {
        if (!camRun.current) return;
        camRun.current.stop = true;
        setCamFix((x) => x && { ...x, stopping: true });
      },
      // A take matched in pieces put back in one clip, as it was said
      // (rerecord.js gathered): Match the timing undone.
      unmatch: (id) => {
        const c = E.clipOf(editRef.current, id);
        if (!c || piecesOf(editRef.current, c).length < 2) return;
        // (Its take no longer matched when it's starred again.)
        const takes = takesOf(c).map(({ on, m, ...t }) =>
          on || !m ? t : { ...t, m },
        );
        change((e) =>
          E.tidyLanes(
            keepingLines(e, [id], (x) =>
              withRr(gathered(x, id), id, (rr) => ({ ...rr, takes })),
            ),
          ),
        );
        setSel([id]);
        toast('Your take is back in one piece, as you said it.', {
          quiet: true,
          action: undoLast(),
        });
      },
      // How take clip `id` looks (its shape, size, box: record.js
      // camLayout's fields), the same in each of its pieces.
      lookTake: (id, patch) => {
        const c = E.clipOf(editRef.current, id);
        if (!c) return;
        const ids = new Set(piecesOf(editRef.current, c).map((x) => x.id));
        change((e) => ({
          ...e,
          clips: e.clips.map((x) => (ids.has(x.id) ? { ...x, ...patch } : x)),
        }));
      },
      // How clips `ids` look (`fn(clip)`: the fields for each, record.js
      // camLayout's), in one step, a matched take in each of its pieces.
      lookMany: (ids, fn) => {
        const e = editRef.current;
        const by = new Map();
        for (const id of ids) {
          const c = E.clipOf(e, id);
          if (!c) continue;
          const patch = fn(c);
          for (const x of piecesOf(e, c)) by.set(x.id, patch);
        }
        if (by.size)
          change((x) => ({
            ...x,
            clips: x.clips.map((c) =>
              by.has(c.id) ? { ...c, ...by.get(c.id) } : c,
            ),
          }));
      },
      // Take clip `id`'s file swapped for video `a` made from it with the
      // same timing (its eyes redrawn, EyeContactSection.jsx), in each of
      // its pieces, everything else kept; its words (captions) with it.
      swapTake: (id, a, { back = false, quiet = false } = {}) => {
        const c = E.clipOf(editRef.current, id);
        if (!c?.asset || !a?.id || a.id === c.asset) return;
        change((e) => {
          const { edit: next, track } = swappedTake(
            e,
            c.asset,
            c.rec,
            { id: a.id, name: a.name || c.name },
            C.trackFor(e),
          );
          if (track) C.keepTrack(track);
          return next;
        });
        if (!quiet)
          toast(
            back
              ? 'Your take is back with your own eyes. Its eye contact video stays in your library, free to use again.'
              : 'Your take’s eyes look into the lens now: the new video is in the clip, and on the canvas.',
            { quiet: true, action: undoLast() },
          );
      },
      // Take clip `id` back to the take its eye contact video was made from.
      eyesOff: async (id) => {
        const c = E.clipOf(editRef.current, id);
        const eyes = hostRef.current.eyes;
        if (!c?.asset || !eyes) return;
        try {
          const { from } = await eyes.run('source', { fileId: c.asset });
          if (from) return ops.swapTake(id, from, { back: true });
          toast(
            'The take this was made from couldn’t be found. It’s still in your library if you kept it.',
            { bad: true },
          );
        } catch (err) {
          toast(
            err?.message || 'The take this was made from couldn’t be found.',
            { bad: true },
          );
        }
      },
      // Take clip `id` in pieces, each phrase where the original's started
      // (rerecord.js matchPlan, withPieces): one step, said with how close
      // it landed (after `lead`) and how many lines weren't said as
      // written (takeLines), unless `quiet`. Whether it was matched.
      matchNow: (id, { quiet = false, lead = 'Matched:', merge } = {}) => {
        const e = editRef.current;
        const c = E.clipOf(e, id);
        const track = C.trackFor(e);
        if (!c?.rr || !track?.words?.[c.asset]) return false;
        // (Matching cuts it in pieces at one speed: speedMap.js.)
        if (ramped(c)) {
          if (!quiet)
            toast(
              'Its speed ramps, so its timing can’t be matched. Set it to one speed first.',
              { quiet: true },
            );
          return false;
        }
        const original = wordsIn(e, track, c.rr.a, c.rr.b, c.rr.from);
        // (Its words where they're heard: later by its sound offset.)
        const shift = (c.sd || 0) * E.speedOf(c);
        const plan = matchPlan(
          original,
          shift
            ? track.words[c.asset].map(([w, a, b, m]) => [
                w,
                a + shift,
                b + shift,
                m,
              ])
            : track.words[c.asset],
          { start: c.at - (c.in || 0) / E.speedOf(c), len: c.len },
        );
        if (!plan) {
          if (!quiet)
            toast(
              'Your take’s words didn’t match the original’s, so it stays as it went in.',
              { quiet: true },
            );
          return false;
        }
        // (Its take goes in matched when it's starred again.)
        const takes = takesOf(c).map(({ on, ...t }) =>
          t.asset === c.asset ? { ...t, m: 1 } : t,
        );
        change(
          (x) =>
            E.tidyLanes(
              keepingLines(x, [id], (y) =>
                withRr(withPieces(y, id, plan.pieces)[0], id, (rr) => ({
                  ...rr,
                  takes,
                })),
              ),
            ),
          { merge },
        );
        setSel([id]);
        if (quiet) return true;
        const off =
          takeLines(
            editRef.current,
            track,
            E.clipOf(editRef.current, id),
          )?.filter((l) => l.how).length || 0;
        const lines = off
          ? ` ${off === 1 ? '1 line wasn’t' : `${off} lines weren’t`} said as written: they’re marked in Takes.`
          : '';
        toast(
          `${plan.of ? `${lead} ${plan.landed} of ${plan.of} sentences start within 0.1 s of the original.` : `${lead.replace(/:$/, '')} to the original’s timing.`}${lines}`,
          { quiet: true, action: undoLast() },
        );
        return true;
      },
      // Every clip of each take measured (`got`: file → lipSync.js's
      // result), where it's sure, set to play its sound to match its lips
      // (Sound › Sync), in one step; said, unless `quiet`. Those it isn't
      // sure of stay as they are.
      matchLips: (got, { quiet = false } = {}) => {
        const sure = new Map([...got].filter(([, r]) => r?.sure));
        const e0 = editRef.current;
        const moved = e0.clips.filter(
          (c) => c.kind === 'video' && sure.has(c.asset),
        );
        if (moved.length) {
          change((e) =>
            e.clips.reduce(
              (x, c) =>
                c.kind === 'video' && sure.has(c.asset)
                  ? E.patchClip(x, c.id, {
                      sd: sure.get(c.asset).sd || undefined,
                      lipMatch: c.asset,
                    })
                  : x,
              e,
            ),
          );
        }
        if (quiet) return;
        const n = got.size;
        if (!sure.size) {
          const r = [...got.values()][0];
          return toast(
            n > 1
              ? 'None of these takes could be matched to their lips, so they stay as they are.'
              : r?.short
                ? `This take is too short to measure its lips reliably (it takes ${r.least} s or more), so its Sync stays as it is.`
                : r
                  ? 'There’s no one place where this take’s lips and voice line up, so its Sync stays as it is.'
                  : 'This take has no face, or too little speech, to match its lips, so its Sync stays as it is.',
            { quiet: true },
          );
        }
        const clips = moved.length > 1 ? ` (${moved.length} clips)` : '';
        if (n === 1) {
          const r = [...sure.values()][0];
          const was = moved[0].sd || 0;
          return toast(
            Math.abs(r.sd - was) < 0.005
              ? `Its sound already matched its lips${clips}.`
              : `Matched to its lips: its sound plays ${syncSaid(r.sd)}${clips}.`,
            { quiet: true, action: undoLast() },
          );
        }
        const rest =
          n - sure.size
            ? ` ${n - sure.size === 1 ? 'One stays' : `${n - sure.size} stay`} as ${n - sure.size === 1 ? 'it is' : 'they are'}: no clear match.`
            : '';
        toast(
          `Matched ${sure.size} of ${n} takes to their lips${clips}.${rest}`,
          { quiet: true, action: undoLast() },
        );
      },
      // Clips `ids`' takes' sound as they were recorded again, every clip
      // of each: Match the lips undone.
      lipsOff: (ids) => {
        const e0 = editRef.current;
        const files = new Set(
          ids.map((id) => E.clipOf(e0, id)?.asset).filter(Boolean),
        );
        change((e) =>
          e.clips.reduce(
            (x, c) =>
              c.lipMatch && files.has(c.asset)
                ? E.patchClip(x, c.id, { sd: undefined, lipMatch: undefined })
                : x,
            e,
          ),
        );
        toast('Its sound plays as it was recorded.', {
          quiet: true,
          action: undoLast(),
        });
      },
      // Clips `ids`' takes (each file once) measured against their lips
      // (lipSync.js), then matched (matchLips). `progress(0–1)`.
      lipSync: async (ids, progress) => {
        const e0 = editRef.current;
        const clips = ids
          .map((id) => E.clipOf(e0, id))
          .filter((c) => c?.kind === 'video' && c.asset && !c.html);
        const files = [...new Set(clips.map((c) => c.asset))];
        const { lipSync } = await import('./lipSync.js');
        const got = new Map();
        for (const [i, f] of files.entries()) {
          try {
            got.set(
              f,
              await lipSync(await store.seekBlob(f), {
                progress: (p) => progress?.((i + p) / files.length),
              }),
            );
          } catch {
            got.set(f, null);
          }
        }
        ops.matchLips(got);
        return got;
      },
      // Take `item` (its file in the library, as a canvas file goes in) in
      // placeholder `id`'s place (record.js withTakes); recorded again
      // (rerecord.js), in time: its first word where the original's was
      // (speech found in its sound), the original's sound off under it.
      takeIn: async (
        id,
        item,
        {
          whole,
          cam,
          keep = false,
          trim = false,
          quiet = false,
          said: heard = null,
          fit = null,
          room = false,
          lips,
          merge,
          hold,
        } = {},
      ) => {
        // (Kept with the clip's other takes, `keep`, to star one: rerecord.js
        // keptTakes. A line recorded again: its take quiet under it,
        // keepingLines.)
        const was = E.clipOf(editRef.current, id);
        if (!was) return false;
        let said = null,
          gaps = [];
        if (was.rr && item.len > 0) {
          try {
            const q = await store.quietOf(item.asset);
            said = speechOf(q, item.len);
            gaps = quietSpans(q);
          } catch {
            said = null;
          }
          // (Heard in the recorder: as it heard it.)
          if (heard) said = heard;
        }
        change(
          (e0) =>
            keepingLines(e0, [id], (e) => {
              const before = E.clipOf(e, id);
              let next = withTakes(e, id, item, E.frameOf(e.ratio), {
                whole: whole || !!was.rr,
                cam,
              });
              // A camera's sound offset (its picture arrives late): as measured
              // when that's ticked (`lips`), else its own, or the one last set on
              // a camera take (Sound › Sync), and its sound placed with it.
              const sd =
                lips ??
                was.sd ??
                (was.rec === 'cam' ? load('fil.ve.camSync2', 0) || 0 : 0);
              if (sd || lips != null)
                next = E.patchClip(next, id, {
                  sd: sd || undefined,
                  lipMatch: lips != null ? item.asset : undefined,
                });
              const shift = sd * E.speedOf(was);
              next = takeInTime(
                next,
                id,
                said && said.map((x) => x + shift),
                item.len,
                {
                  trim,
                  quiet,
                  room,
                  words: C.trackFor(e)?.words,
                  mix: mixInfo(store, next, { measure: false }),
                  fit: fit && {
                    ...fit,
                    from: fit.from + shift,
                    to: fit.to + shift,
                  },
                  gaps: gaps.map(([a, b]) => [a + shift, b + shift]),
                },
              );
              if (keep && before?.rr)
                next = withRr(next, id, (rr) => ({
                  ...rr,
                  takes: keptTakes(before, item),
                }));
              // (A new take isn't matched till it's matched.)
              if (before?.rr?.matched)
                next = withRr(next, id, ({ matched, ...rr }) => rr);
              return E.tidyLanes(next);
            }),
          { merge, hold },
        );
        setSel([id]);
        return true;
      },
      // What the Agent tab's capture took (CaptureCard.jsx), at the playhead
      // over what plays, as the Insert tab's recording goes in: a screen
      // take (`take`, as the recorder's) as a screen recording clip as long
      // as the take, shown cropped to its region (`crop`), or a screenshot
      // (`file`) as a picture showing all of itself for 4 s. Each goes into
      // the library and onto the canvas beside this edit as a take does,
      // and the clip keeps the reply it was for (`message`).
      capture: async ({ kind, take, file, crop, name, message }) => {
        const up = hostRef.current.upload;
        if (!up)
          throw new Error(
            'Only people who can edit this canvas can capture into it.',
          );
        player.pause();
        const shot = kind === 'screenshot';
        const f = shot ? file : take.file;
        const g = await up(f);
        if (!g?.asset)
          throw new Error(
            shot
              ? 'The screenshot couldn’t be saved. Try again.'
              : 'The recording couldn’t be saved. Try again.',
          );
        await keepHere(g.asset, f);
        if (!shot && take.cursor) keepCursor(g.asset, take.cursor);
        for (let k = 0; k < 40 && !hostRef.current.url(g.asset); k++)
          await sleep(50);
        const e = editRef.current;
        const t = E.frameIn(clock.get(), e.fps || 30);
        const [next, id] = withCapture(e, t, g, shot ? null : take, {
          crop,
          name,
          message,
        });
        change(E.tidyLanes(next));
        setSel([id]);
        toast(
          `${name || (shot ? 'Your screenshot' : 'Your recording')} is in the video at ${E.timecode(t, e.fps)}. It’s on the canvas too, beside this edit.`,
          { quiet: true, action: undoLast() },
        );
        return id;
      },
      // A transition on the cut nearest `at` (the playhead).
      transitionAt: (type, at) => {
        const t = at ?? clock.get();
        const cut = E.cutsOf(editRef.current).reduce(
          (best, x) =>
            !best || Math.abs(x.at - t) < Math.abs(best.at - t) ? x : best,
          null,
        );
        if (!cut)
          return toast(
            'A transition goes between two scenes: put two videos or pictures end to end first.',
            { quiet: true },
          );
        ops.transition(cut.clip.id, type);
        toast(
          `${TRANSITIONS.find((x) => x[0] === type)?.[1] || 'Transition'} at ${E.timecode(cut.at, editRef.current.fps)}`,
          { quiet: true },
        );
      },
      // The pen (Insert's Draw): each stroke drawn on the frame (`pts`, frame
      // pixels) goes in the drawing picked under the playhead, else a new one.
      setPen: (p) => {
        penRef.current = p;
        setPen(p);
        if (p) setPathPen(null);
      },
      // The path pen (Stage.jsx): a line drawn on the frame for clip `id`.
      setPathPen: (id) => {
        pathPenRef.current = id;
        setPathPen(id);
        if (id) {
          player.pause();
          penRef.current = null;
          setPen(null);
        }
      },
      // Clip `id`'s path from the playhead (or, near its end, its start) to
      // its end along `pts` (its middle's offsets, frame pixels), as few
      // points as follow it within `tol`, at an even speed (paths.js).
      drawPath: (id, pts, tol) => {
        pathPenRef.current = null;
        setPathPen(null);
        const c = E.clipOf(editRef.current, id);
        if (!c || pts.length < 2) return;
        let t0 = clamp(clock.get() - c.at, 0, c.dur);
        if (c.dur - t0 < 0.3) t0 = 0;
        const drawn = drawnPoints(pts, t0, c.dur, tol);
        if (drawn.length < 2) return;
        change((e) =>
          E.patchClip(e, id, {
            keys: withDrawn(E.clipOf(e, id), drawn, (u) => [
              valueAt(c, 'x', u),
              valueAt(c, 'y', u),
            ]).keys,
          }),
        );
        toast(
          `It follows the line you drew${t0 > 0 ? ` from ${E.timecode(c.at + t0, editRef.current.fps)}` : ''}: drag its points, or double-click one to round or sharpen it.`,
          { quiet: true, action: undoLast() },
        );
      },
      // Clips `ids` (what's picked: groups go in whole) in a group, about
      // the middle of their boxes as they show at the playhead. It goes in
      // the group they're all in (one taken out of another on the way kept
      // where it's drawn), its middle in that group's own frame.
      group: (ids = selRef.current) => {
        const e = editRef.current;
        const { list, home } = E.groupable(e, ids);
        if (!list.length)
          return toast(
            'Pick pictures, videos, words, shapes or groups to group them.',
            { quiet: true },
          );
        const t = clock.get();
        const F = E.frameOf(e.ratio);
        let mid = [0, 0];
        const boxes = [
          ...boxesOf(
            e,
            list.map((c) => c.id),
            t,
            player,
            store,
          ).values(),
        ];
        if (boxes.length) {
          let x0 = Infinity,
            y0 = Infinity,
            x1 = -Infinity,
            y1 = -Infinity;
          for (const b of boxes) {
            // (Its corners where they're drawn, turned and all.)
            const a = ((b.rot || 0) * Math.PI) / 180;
            for (const [u, v] of [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ]) {
              const x =
                  b.cx +
                  ((u * b.w) / 2) * Math.cos(a) -
                  ((v * b.h) / 2) * Math.sin(a),
                y =
                  b.cy +
                  ((u * b.w) / 2) * Math.sin(a) +
                  ((v * b.h) / 2) * Math.cos(a);
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
              y0 = Math.min(y0, y);
              y1 = Math.max(y1, y);
            }
          }
          const gr = home && placeOf(e, home.id, t);
          const [mx, my] = gr
            ? fromGroup(gr, (x0 + x1) / 2, (y0 + y1) / 2)
            : [(x0 + x1) / 2, (y0 + y1) / 2];
          mid = [mx - F.w / 2, my - F.h / 2];
        }
        const spot = (c) => restOf(e, [c.id], t, player, store).get(c.id)?.spot;
        const [next, gid] = E.groupClips(
          e,
          list.map((c) => c.id),
          mid,
          spot,
        );
        if (!gid) return;
        change(next);
        setSel([gid]);
      },
      // Clips `ids` seen through what's on the lane above each
      // (trackMattes.js): `v` its matte ('shape', 'brightness'), '' for
      // none, 'inv' to turn its inverting over (one step).
      setMatte: (ids, v) => {
        const e = editRef.current;
        const list = ids
          .map((id) => E.clipOf(e, id))
          .filter((c) => c && c.kind !== 'audio');
        if (!list.length) return;
        const set = new Set(list.map((c) => c.id));
        const inv = v === 'inv' ? !list.every((c) => c.tmInv) : null;
        change((x) => ({
          ...x,
          clips: x.clips.map((c) => {
            if (!set.has(c.id)) return c;
            if (v === 'inv')
              return { ...c, tm: c.tm || 'shape', tmInv: inv || undefined };
            if (v) return { ...c, tm: v };
            const { tm: _m, tmInv: _i, ...rest } = c;
            return rest;
          }),
        }));
        if (v && v !== 'inv' && list.some((c) => !laneAbove(e, c)))
          toast(
            'Nothing plays on the lane above it, so there’s nothing to see it through: put words, a shape or a picture on the lane just above.',
            { quiet: true },
          );
      },
      // Figma's Enter and ⇧Enter: what's in the groups picked, or the
      // groups what's picked is in. Whether there was any.
      enterGroup: (up) => {
        const e = editRef.current;
        const picked = selRef.current
          .map((id) => E.clipOf(e, id))
          .filter(Boolean);
        const next = up
          ? [...new Set(picked.map((c) => E.groupOf(e, c)?.id).filter(Boolean))]
          : picked.flatMap((c) =>
              c.kind === 'group' ? E.membersOf(e, c.id).map((x) => x.id) : [],
            );
        if (next.length) setSel(next);
        return next.length > 0;
      },
      // Groups `ids` (or the groups of the layers picked) undone a level:
      // their layers kept where they're drawn, in the group it was in.
      ungroup: (ids = selRef.current) => {
        const e = editRef.current;
        const gids = [
          ...new Set(
            ids
              .map((id) => E.clipOf(e, id))
              .map((c) => (c?.kind === 'group' ? c.id : c?.grp))
              .filter(Boolean),
          ),
        ];
        if (!gids.length) return;
        const layers = gids.flatMap((g) => E.membersOf(e, g).map((c) => c.id));
        const rest = restOf(e, layers, clock.get(), player, store);
        change(E.ungroupClips(e, gids, (c) => rest.get(c.id)?.spot));
        setSel(layers);
      },
      penStroke: (pts) => {
        const p = penRef.current;
        if (!p || pts.length < 2) return;
        const e = editRef.current;
        const F = E.frameOf(e.ratio);
        const t = clock.get();
        const cur =
          selRef.current.length === 1 ? E.clipOf(e, selRef.current[0]) : null;
        const into =
          cur?.kind === 'shape' &&
          cur.shape === 'pen' &&
          t >= cur.at - 1e-3 &&
          t < E.endOf(cur) &&
          !cur.rot &&
          (cur.scale ?? 1) === 1 &&
          !cur.keys &&
          cur.stroke === p.stroke &&
          cur.sw === p.sw
            ? cur
            : null;
        const strokes = into
          ? penStrokes(into).map((s) =>
              s.map(([u, v]) => [
                F.w / 2 + (into.x || 0) + (u - 0.5) * into.w,
                F.h / 2 + (into.y || 0) + (v - 0.5) * into.h,
              ]),
            )
          : [];
        // Kept whole, without the points it can do without.
        strokes.push(simplify(pts));
        const { x, y, ...set } = penBox(strokes, F);
        const at = { x, y };
        if (into)
          return change((ed) => E.patchClip(ed, into.id, { ...set, ...at }));
        let [next, id] = E.addItemAt(
          e,
          {
            kind: 'shape',
            name: 'Drawing',
            set: {
              shape: 'pen',
              stroke: p.stroke,
              sw: p.sw,
              anIn: 'draw',
              anInDur: 0.6,
              ...set,
            },
          },
          t,
          null,
        );
        next = E.patchClip(next, id, at);
        change(next);
        setSel([id]);
      },
      // The whole edit laid out for the new shape (reshape.js), one step to
      // undo; or left as it is, with a copy in that shape to go on in.
      setRatio: (ratio) => {
        const cur = editRef.current;
        const next = inShape(cur, ratio);
        if (next === cur) return;
        change(next);
        const mark = hist.current.past.at(-1);
        toast(
          `Now ${ratio}${next.reshaped?.said ? `: ${next.reshaped.said}` : ''}.`,
          {
            quiet: true,
            action: {
              label: `Keep ${cur.ratio} too`,
              run: () => {
                if (hist.current.past.at(-1) !== mark)
                  return toast(
                    'The video has changed since. Press ⌘Z to step back, or make a copy from the shape menu.',
                    { quiet: true },
                  );
                step(true);
                copyInShape(next, ratio);
              },
            },
          },
        );
      },
      shapeCopy: (ratio) => {
        const cur = editRef.current;
        if (cur.ratio !== ratio) copyInShape(inShape(cur, ratio), ratio);
      },
      clipDims,
      // Scenes that don't fill the frame, all at once (`back`: what's behind
      // those fit; left out, what each has).
      scenesFit: (mode, back, o) =>
        change((e) => withScenesFit(e, mode, back, { dims: clipDims }), o),
      // A scene showing another file (`item`, as addItems takes), keeping
      // its place, length and look (edit.js replaceMedia).
      replace: (id, item) => {
        change((e) => E.tidyLanes(E.replaceMedia(e, id, item)));
        setSel([id]);
      },
      // Every clip showing file `asset` shows `item`'s instead, each from
      // where it played the old one (edit.js replaceEverywhere).
      replaceAll: (asset, item) =>
        change((e) => E.tidyLanes(E.replaceEverywhere(e, asset, item))),
      // Captions: their settings, their words (a new track, kept by name;
      // undo names the old one), priced, made, downloaded.
      // (A look picked before captions are made is kept for them.)
      capSet: (fn, o) =>
        change((e) => ({ ...e, cap: fn(C.capOf(e) || { on: true }) }), o),
      capTrack: (fn, o) =>
        change((e) => {
          const cap = C.capOf(e);
          const track = C.trackFor(e);
          if (!cap || !track) return e;
          const next = C.normTrack(fn(track));
          if (!next) return e;
          const file = C.keepTrack(next);
          return file === cap.file
            ? e
            : { ...e, cap: { ...cap, file, n: C.wordCount(next) } };
        }, o),
      capQuote: async (only, service) => {
        await flush();
        return hostRef.current.captions.quote(only, service);
      },
      // Captions made (paid for): one run at a time, shown as being made
      // from the click, so a second click starts nothing. True once it's
      // started, 'busy' when one was already, false when it couldn't.
      // `hide`: words to find filler words in (Tighten), not shown.
      capStart: async (
        only,
        quote,
        service,
        { hide = false, why = null } = {},
      ) => {
        if (capStarting.current || capRunRef.current) return 'busy';
        capStarting.current = true;
        setCapRun({ job: null, at: Date.now(), hide, why });
        try {
          await flush();
          const out = await hostRef.current.captions.start(
            only,
            quote.token,
            service,
            hide,
          );
          // (The server's answer when a run for this edit was on its way: that one.)
          if (out.again)
            toast('Captions are being made for this video already.', {
              quiet: true,
            });
          setCapRun((r) => ({
            job: out.job,
            at: r?.at || Date.now(),
            hide,
            why,
          }));
          return true;
        } catch (e) {
          setCapRun(null);
          toast(e.message || 'Captions couldn’t start.', { bad: true });
          return false;
        } finally {
          capStarting.current = false;
        }
      },
      download: (kind) => {
        const cues = C.cuesNow(editRef.current);
        if (!cues.length)
          return toast('There are no captions to save yet.', { quiet: true });
        toast(`Downloaded ${downloadCaptions(cues, kind, name)}`, {
          quiet: true,
        });
      },
      openCaptions: () =>
        requestAnimationFrame(() =>
          document.querySelector('.ve .ve-cap-btn')?.click(),
        ),
      // Chapters (chapterMarks.js): one added at the playhead (or `t`),
      // picked, its name to type; renamed or moved; taken out (its part
      // joining the one before); copied as lines for a YouTube description.
      addChapter: (t = clock.get(), name) => {
        if (hostRef.current.editable === false) return;
        const cur = editRef.current;
        const [next, id] = CH.addChapter(
          cur,
          E.onFrame(t, cur.fps || 30),
          name,
        );
        if (next !== cur) change(next);
        setSel(['ch:' + id]);
        if (next !== cur && !name) ops.focusText();
      },
      setChapter: (id, patch, o) =>
        change((e) => CH.setChapter(e, id, patch), o),
      removeChapter: (id) => {
        const c = CH.chaptersOf(editRef.current).find((x) => x.id === id);
        if (!c) return;
        change((e) => CH.removeChapter(e, id));
        setSel([]);
        toast(
          `Deleted ${CH.chapterName(c)}${c.n > 1 ? ': its part is in the chapter before now' : ''}.`,
          { quiet: true, action: undoLast() },
        );
      },
      copyChapters: async () => {
        const text = CH.youtubeText(editRef.current);
        if (!text)
          return toast('There are no chapters to copy yet.', { quiet: true });
        try {
          await navigator.clipboard.writeText(text);
          const note = CH.youtubeNote(editRef.current);
          toast(
            note
              ? `Copied. ${note}`
              : 'Copied for the description: paste it there on YouTube.',
            { quiet: !note },
          );
        } catch {
          toast(
            'The chapters couldn’t be copied. Select them in the inspector instead.',
            { bad: true },
          );
        }
      },
      // Chapter `id` (else the one at the playhead: Z) filling the
      // timeline's view; one named (double-clicked on its row or in the
      // inspector's list) picked too, the playhead at its start. Whether
      // there was one.
      zoomChapter: (id) => {
        const list = CH.chaptersOf(editRef.current);
        const c = id
          ? list.find((x) => x.id === id)
          : CH.chapterAt(list, clock.get());
        if (!c) return false;
        if (id) {
          setSel(['ch:' + c.id]);
          seek(c.at);
        }
        tlZoom.current?.(c.at, c.end);
        return true;
      },
      // Markers (markers.js): one added at the playhead (or `t`), picked;
      // its note, colour or time changed; taken out; made a chapter; the
      // playhead to the next one (`dir` 1) or the one before (-1).
      addMarker: (t = clock.get(), o = {}) => {
        if (hostRef.current.editable === false) return;
        const cur = editRef.current;
        const [next, id] = MK.addMarker(cur, E.onFrame(t, cur.fps || 30), o);
        if (!id) return toast(MK.FULL, { quiet: true });
        if (next !== cur) change(next);
        setSel(['mk:' + id]);
      },
      setMarker: (id, patch, o) => {
        const cur = editRef.current;
        const next = MK.setMarker(cur, id, patch);
        // (A longer note with no room for it on the edit's node.)
        if (
          next === cur &&
          patch.name !== undefined &&
          String(patch.name).replace(/\s+/g, ' ').trim() !==
            (cur.markers?.find((m) => m.id === id)?.name || '')
        )
          return toast(MK.FULL, { quiet: true });
        change(next, o);
      },
      removeMarker: (id) => {
        const m = MK.markersOf(editRef.current).find((x) => x.id === id);
        if (!m) return;
        change((e) => MK.removeMarker(e, id));
        setSel((s) => s.filter((x) => x !== 'mk:' + id));
        toast(`Deleted ${MK.markerName(m)}.`, {
          quiet: true,
          action: undoLast(),
        });
      },
      markerToChapter: (id) => {
        const [next, ch] = MK.markerToChapter(editRef.current, id);
        if (!ch)
          return toast(
            'It can’t be a chapter there: it’s past the end, or right by another chapter’s start.',
            { quiet: true },
          );
        change(next);
        setSel(['ch:' + ch]);
      },
      jumpMarker: (dir) => {
        const m = MK.markerNear(editRef.current, clock.get(), dir);
        if (!m)
          return toast(
            editRef.current.markers?.length
              ? `No marker ${dir > 0 ? 'after' : 'before'} the playhead.`
              : 'No markers yet: M adds one at the playhead.',
            { quiet: true },
          );
        player.pause();
        seek(m.at);
        tlReveal.current?.(m.at);
      },
      /* A freeze frame (freeze.js) of video `id` (else the one picked, else
         the top one under the playhead) at `t` (the playhead): its frame
         held for 2 s, then it carries on. One step to undo; the freeze
         frame picked. */
      freeze: (id, t = clock.get()) => {
        const e = editRef.current;
        const at = E.frameIn(t, e.fps || 30);
        const over = (c) =>
          c?.kind === 'video' && at >= c.at - 1e-3 && at <= E.endOf(c) + 1e-3;
        let c = id ? E.clipOf(e, id) : null;
        if (!c) {
          const picked = selRef.current.map((x) => E.clipOf(e, x)).filter(over);
          const lanes = e.tracks.map((x) => x.id);
          const under = e.clips
            .filter(
              (x) =>
                over(x) &&
                x.at <= at &&
                at < E.endOf(x) &&
                !E.trackOf(e, x.track)?.hide,
            )
            .sort((a, b) => lanes.indexOf(a.track) - lanes.indexOf(b.track));
          c = picked[0] || under[0] || null;
        }
        if (!c)
          return toast('Move the playhead over a video to freeze it there.', {
            quiet: true,
          });
        const r = freezeAt(e, c.id, at);
        if (r.why) return toast(r.why, { quiet: true });
        change(r.edit);
        setSel([r.id]);
      },
      // Clip `id`'s file slipped (slipRoll.js): `by` seconds, or to start at
      // `from` in it (the inspector's From). A From its file hasn't the room
      // to slip to (it plays all of it) trims it there, as before.
      slip: (id, { by, from } = {}, o) =>
        change((e) => slipOrTrim(e, id, { by, from }), o),
      setTool: (t) => setTool(t),
      peek: (p) => setPeek(p),
      say: (text) => toast(text, { quiet: true }),
      /* In and Out (I and O): `side` 0 or 1 at `t` (null lets go of it).
         An In after the Out (or an Out before the In) lets go of the
         other. */
      mark: (side, t) => {
        const fps = editRef.current.fps || 30;
        const len = E.lengthOf(editRef.current);
        setIo((r) => {
          const next = [...(r || [null, null])];
          next[side] = t == null ? null : clamp(E.onFrame(t, fps), 0, len);
          if (next[0] != null && next[1] != null && next[1] - next[0] < 1 / fps)
            next[1 - side] = null;
          return next[0] == null && next[1] == null ? null : next;
        });
      },
      clearMarks: () => setIo(null),
      // The part marked, cut out of every lane, the rest moving up (as
      // the script's words are): Premiere's Extract.
      cutMarked: () => {
        const e = editRef.current;
        const part = E.ioPart(ioRef.current, E.lengthOf(e));
        if (!part) return;
        change(E.tidyLanes(E.cutSpan(e, part[0], part[1])));
        setIo(null);
        setSel([]);
        seek(part[0]);
        toast(`Cut ${E.lengthLabel(part[1] - part[0])} out of the video.`, {
          quiet: true,
          action: undoLast(),
        });
      },
      // The picked clips (or the scene showing) trimmed to the playhead:
      // 'start' cuts what comes before it, 'end' what comes after.
      trimTo: (side) => {
        const e = editRef.current;
        const t = E.onFrame(clock.get(), e.fps || 30);
        const ids = selRef.current.filter((id) => E.clipOf(e, id));
        const [next, to] = E.trimAt(e, ids, t, side);
        if (to == null)
          return toast(
            ids.length
              ? 'Move the playhead over the clip to trim it there.'
              : 'Nothing under the playhead to trim.',
            { quiet: true },
          );
        change(next);
        if (Math.abs(to - t) > 1e-3) seek(to);
      },
      // The picked clips a frame later or earlier (`n` frames): a scene in
      // the story slides along it, the scenes either side giving way.
      nudge: (n) => {
        const e = editRef.current;
        const dt = n / (e.fps || 30);
        const ids = selRef.current.filter((id) => {
          const c = E.clipOf(e, id);
          return c && !E.trackOf(e, c.track)?.lock;
        });
        if (!ids.length) return;
        const story = ids.filter((id) => {
          const c = E.clipOf(e, id);
          return E.isScene(c) && E.inStory(e, c) && !c.grp;
        });
        const rest = ids.filter((id) => !story.includes(id));
        let next = rest.length ? E.moveClips(e, rest, dt) : e;
        for (const id of story) next = E.slideScene(next, id, dt);
        if (next === e)
          return toast(
            story.length
              ? 'It can’t slide that way: the scene next to it has no more to show.'
              : 'It can’t go any earlier.',
            { quiet: true },
          );
        change(next, { merge: 'nudge' });
      },
      // The playhead to the cut before or after it (`all`: any clip's
      // start or end).
      jump: (dir, all) => {
        const e = editRef.current;
        const t = clock.get();
        const tol = 0.5 / (e.fps || 30);
        const pts = E.editPoints(e, all);
        const to =
          dir > 0
            ? pts.find((x) => x > t + tol)
            : pts.findLast((x) => x < t - tol);
        if (to != null) seek(to);
      },
      /* A J cut ('j': the sound of scene `id` starts before its picture),
         an L cut ('l': the sound before carries on over it) or a straight
         one (null), at the cut into it (splits.js). */
      splitCut: (id, kind) => {
        const e = editRef.current;
        const cut = cutInto(e, id);
        if (!cut) return;
        const room = splitRoom(cut);
        const s =
          kind === 'j'
            ? Math.min(SPLIT_DUR, room.j)
            : kind === 'l'
              ? -Math.min(SPLIT_DUR, room.l)
              : 0;
        if (kind && !s) {
          const why =
            kind === 'j'
              ? cut.clip.kind === 'video' && !cut.clip.html
                ? `${nameOf(cut.clip)} starts at the beginning of its file, so there’s no sound before it to bring in early. Trim its start a little first.`
                : `${nameOf(cut.clip)} has no sound of its own to bring in early.`
              : cut.from.kind === 'video' && !cut.from.html
                ? `${nameOf(cut.from)} ends at the end of its file, so there’s no more of its sound to carry on.`
                : `${nameOf(cut.from)} has no sound of its own to carry on.`;
          return toast(why, { quiet: true });
        }
        change((x) => withSplit(x, id, s));
      },
      setSplit: (id, s, o) => change((x) => withSplit(x, id, s), o),
      /* Video or picture `id` drawn as a screen recording (`on`: on a
         background, zooms; screenFx.js), or as any video again. */
      // A camera burned into clip `id` lifted out (lift.js): looked for in its
      // frames, then shown as a box on the stage to set, and Lift it.
      liftFind: async (id) => {
        const c = E.clipOf(editRef.current, id);
        if (!c || !liftable(c) || liftRef.current?.id === id) return;
        player.pause();
        select([id]);
        const t = clock.get();
        if (!(t >= c.at && t < E.endOf(c)))
          ops.seek(c.at + Math.min(c.dur / 2, 1));
        setLifting({ id, finding: true });
        let got = null;
        try {
          got = await cameraInClip(store, c);
        } catch (err) {
          got = err?.name === 'AbortError' ? null : { failed: true };
        }
        if (liftRef.current?.id !== id || !liftRef.current.finding) return;
        const d = clipDims(c);
        const ar = d?.w > 0 && d?.h > 0 ? d.w / d.h : c.ar > 0 ? c.ar : 16 / 9;
        const real = got && !got.failed ? got : null;
        setLifting({
          id,
          box: real?.box || guessBox(ar),
          shape: real?.shape || (real ? 'round' : 'circle'),
          r: real?.r ?? 0.12,
          grow: Math.max(LIFT_GROW, real?.shadow || 0),
          lines: !!real?.lines,
          spans: real?.spans || null,
          found: !!real,
          failed: !!got?.failed,
        });
        // Where it shows, to see it on the frame.
        if (real?.spans?.length) {
          const x = E.clipOf(editRef.current, id);
          const [a, b] = real.spans[0];
          ops.seek(x.at + ((a + b) / 2 - (x.in || 0)) / E.speedOf(x));
        }
      },
      liftDraft: (patch) => setLifting((l) => (l ? { ...l, ...patch } : l)),
      liftCancel: () => setLifting(null),
      liftGo: () => {
        const l = liftRef.current;
        if (!l?.box) return;
        const o = { dims: clipDims, t: clock.get() };
        if (l.adjust) {
          change((e) =>
            liftPieces(e, l.id).reduce(
              (x, id) =>
                setLift(x, id, { box: l.box, shape: l.shape, r: l.r }, o),
              e,
            ),
          );
          setLifting(null);
          return;
        }
        const got = withLift(editRef.current, l.id, l, {
          ...o,
          spans: l.spans,
        });
        setLifting(null);
        if (!got.cams.length)
          return toast(
            'That box can’t be lifted out: make it a little bigger.',
            { quiet: true },
          );
        change(E.tidyLanes(got.edit));
        select([got.cams[0]]);
        toast(
          `The camera is its own clip now${got.cams.length > 1 ? ` in ${got.cams.length} parts` : ''}: move it, reshape it or record over it.`,
          { quiet: true, action: undoLast() },
        );
      },
      // Lifted already: its box again, what fills it, or as it was.
      liftAdjust: (id) => {
        const c = E.clipOf(editRef.current, id);
        if (!c?.lift) return;
        player.pause();
        select([id]);
        const t = clock.get();
        if (!(t >= c.at && t < E.endOf(c)))
          ops.seek(c.at + Math.min(c.dur / 2, 1));
        setLifting({ id, adjust: true, ...c.lift, found: true });
      },
      liftPut: (id, patch, o) =>
        change(
          (e) =>
            liftPieces(e, id).reduce(
              (x, k) =>
                setLift(x, k, patch, { dims: clipDims, t: clock.get() }),
              e,
            ),
          o,
        ),
      liftFill: (id, fill) =>
        change((e) =>
          liftPieces(e, id).reduce((x, k) => setFill(x, k, fill), e),
        ),
      liftBack: (id) => {
        const c = E.clipOf(editRef.current, id);
        change((e) => E.tidyLanes(withoutLift(e, id)));
        setLifting(null);
        if (c?.lifted) select([]);
        toast('The camera is back in the picture.', {
          quiet: true,
          action: undoLast(),
        });
      },
      camBack: (id) =>
        change((e) => camBack(e, id, { dims: clipDims, t: clock.get() })),
      screenLook: (id, on) => {
        const c = E.clipOf(editRef.current, id);
        if (!c) return;
        change((x) => E.patchClip(x, id, screenPatch(c, on)));
        if (on) select([id]);
      },
      // An HTML scene's words, pictures, boxes and lines as clips of their
      // own, moving as they did; the rest stays in the scene, grouped
      // with them and tied to it, so it collapses back (sceneLayers.js,
      // sceneFold.js). One step to undo.
      opening,
      openLayers: async (id) => {
        const c = E.clipOf(editRef.current, id);
        if (!c?.html || !c.asset) return;
        setOpening(id);
        try {
          const { sceneAsLayers, withLayers } =
            await import('./sceneLayers.js');
          const got = await sceneAsLayers(store, editRef.current, c, {
            faces: (n) => workspaceFace(n)?.faces,
          });
          if (!E.clipOf(editRef.current, id)) return;
          if (!got.layers.length) {
            toast(
              'Nothing in this scene can be split into layers, so it stays one clip.',
              { quiet: true },
            );
            return;
          }
          const res = withLayers(editRef.current, id, got);
          change(() => res.edit);
          if (res.group) select([res.group]);
          const left = got.kept
            ? ` ${got.kept} part${got.kept === 1 ? '' : 's'} stay${got.kept === 1 ? 's' : ''} in the scene.`
            : '';
          toast(
            `Expanded into ${res.ids.length} layer${res.ids.length === 1 ? '' : 's'}.${left}`,
            { quiet: true, action: undoLast() },
          );
        } catch (err) {
          toast(
            `This scene couldn’t be expanded into layers. ${err?.message || ''}`.trim(),
            { bad: true },
          );
        } finally {
          setOpening(null);
        }
      },
      // Its twirl (Timeline.jsx): a scene expanded into its layers, or
      // collapsed back into the one clip. Collapsed with nothing changed,
      // its layers go; with changes, they're kept, folded into its bar.
      twirl: (id) => {
        const e = editRef.current;
        const c = E.clipOf(e, id);
        const g = tieOf(e, c);
        if (!g) {
          if (canExpand(c) && !opening) ops.openLayers(id);
          return;
        }
        if (g.shut) {
          change((x) => shutFold(x, g.id, false));
          return;
        }
        const res = collapseFold(e, g.id);
        change(() => res.edit);
        setSel((s) =>
          s.some((x) => x === g.id || E.clipOf(e, x)?.grp === g.id)
            ? [res.kept ? g.id : g.of]
            : s,
        );
        if (res.kept)
          toast('Collapsed, with your changes to its layers kept.', {
            quiet: true,
            action: {
              label: 'Drop changes',
              run: () => {
                if (!tieOf(editRef.current, E.clipOf(editRef.current, g.id)))
                  return;
                change((x) => unfoldScene(x, g.id));
                setSel((s) => s.map((x) => (x === g.id ? g.of : x)));
              },
            },
          });
      },
      // Words deleted from the script: that time out of the video, every
      // lane, the rest moving up (one step to undo).
      cutWords: ([t0, t1], text) => {
        change((e) => E.tidyLanes(E.cutSpan(e, t0, t1)));
        setSel([]);
        const said = text.length > 48 ? text.slice(0, 46) + '…' : text;
        toast(`Cut ${Math.round((t1 - t0) * 10) / 10} s: “${said}”`, {
          quiet: true,
          action: undoLast(),
        });
      },
      setCutRange: (r) => setCutRange(r ? [r[0], r[1]] : null),
      // Tighten's cuts (tighten.js): out of every lane, one step to undo.
      tighten: (cuts, what, saved) => {
        change((e) => T.applyCuts(e, cuts));
        setSel([]);
        const n = cuts.length;
        toast(
          `Removed ${n} ${what}${n === 1 ? '' : 's'}: ${(Math.round(saved * 10) / 10).toFixed(1)} s shorter.`,
          { quiet: true, action: undoLast() },
        );
      },
      // What Tighten would cut, on the timeline while it's open.
      setCutBands: (list) => setCutBands(list?.length ? list : null),
      // Heard from `t` (a cut to check).
      hear: (t) => {
        player.seek(t);
        player.play();
      },
      // Tighten opened, as `want` asks (a pauses or fillers command).
      openTighten: (want = {}) => setTightAsk({ ...want, n: Date.now() }),
      reveal: (node) => {
        flush();
        hostRef.current.reveal?.(node);
      },
      focusText: () => requestAnimationFrame(() => textRef.current?.focus()),
      fit: () => fitView(),
      // Onto Fil's new build (Stage, when a part of the old one is gone),
      // once the edit is kept: it opens again where it was.
      reload: async () => {
        if (await flush()) window.location.reload();
        else
          toast(
            'This edit isn’t saved yet, so Fil didn’t reload. Try again in a moment.',
            { bad: true },
          );
      },
    }),
    [change, select, seek, clock, flush, toast, name, opening],
  );
  // Asked to remove pauses or filler words (the chat): Tighten opens with
  // the cuts listed.
  useEffect(() => {
    if (!TIGHTEN_OPS.includes(ask?.op)) return;
    const id = setTimeout(() => {
      ops.openTighten(ask);
      onAsked?.();
    }, 400);
    return () => clearTimeout(id);
  }, [ask]);
  // Where its files' sound is quiet, once measured here (as their
  // waveforms are read), kept for agents removing pauses: each file once a
  // tab.
  useEffect(() => {
    const save = hostRef.current.quiet;
    if (!save || hostRef.current.editable === false) return;
    const files = {};
    // (And each take's Studio Sound heard, for check_takes' sound check.)
    const clean = edit.clips
      .filter((c) => C.heardClip(edit, c) && c.clean?.id && !c.clean.off)
      .map((c) => c.clean.id);
    for (const asset of new Set([
      ...C.soundsOf(edit).map((x) => x.asset),
      ...clean,
    ])) {
      if (QUIET_SENT.has(asset) || !/^[0-9a-f-]{36}$/i.test(asset)) continue;
      const q = store.quietIf(asset);
      if (q === undefined) continue;
      files[asset] = q || NO_SOUND;
      if (Object.keys(files).length >= 20) break;
    }
    const ids = Object.keys(files);
    if (!ids.length) return;
    ids.forEach((id) => QUIET_SENT.add(id));
    let sent = false;
    const id = setTimeout(() => {
      sent = true;
      save(files).catch(() => ids.forEach((x) => QUIET_SENT.delete(x)));
    }, 1500);
    return () => {
      clearTimeout(id);
      if (!sent) ids.forEach((x) => QUIET_SENT.delete(x));
    };
  }, [edit, tick, store]);
  // Asked to trim takes (a camera recording's, made a video on the canvas):
  // each one's quiet start and end, once measured here, as one step; then
  // Captions, with its price.
  useEffect(() => {
    if (ask?.op !== 'ends') return undefined;
    let off = false;
    (async () => {
      const files = [...new Set(ask.files || [])];
      const quiet = {};
      await Promise.all(
        files.map(async (f) => (quiet[f] = await store.quietOf(f))),
      );
      if (off) return;
      const { edit: next, cut } = trimTakes(editRef.current, quiet, files);
      if (cut > 0) {
        change(next);
        toast(`Trimmed ${cut} s of quiet from the takes’ starts and ends.`, {
          quiet: true,
          action: undoLast(),
        });
      }
      ops.openCaptions();
      onAsked?.();
    })();
    return () => {
      off = true;
    };
  }, [ask]);
  // Asked to make captions (the chat): the panel opens with its price.
  useEffect(() => {
    if (ask !== 'captions') return;
    const id = setTimeout(() => {
      ops.openCaptions();
      onAsked?.();
    }, 400);
    return () => clearTimeout(id);
  }, [ask]);
  // The right panel: the inspector or the agent (AgentTab.jsx), which is
  // held here so its replies are made while the inspector shows; on a
  // narrow screen, over the frame when asked for (`sheet`).
  const [rightTab, setRightTab] = useState(() =>
    load('fil.ve.rtab', 'inspector'),
  );
  const othersHere = useRef(0);
  othersHere.current = 0;
  const agent = useVideoAgent({
    host,
    editRef,
    hist,
    selRef,
    clock,
    change,
    step,
    flush,
    ops,
    toast,
    shown: rightTab === 'agent',
    show: () => (setRightTab('agent'), setSheet(true)),
  });
  useEffect(() => () => {}, []);
  useEffect(() => keep('fil.ve.rtab', rightTab), [rightTab]);
  const [sheet, setSheet] = useState(false);
  // In a narrow window the left panel (Media, Insert, Captions) opens over
  // the frame too, from the bar's Media button: one panel at a time.
  const [leftSheet, setLeftSheet] = useState(false);
  const asking = agent.on && rightTab === 'agent';
  // In View, the comments beside the edit, unless they're put away.
  const [side, setSide] = useState(() => load('fil.ve.side', true));
  useEffect(() => keep('fil.ve.side', side), [side]);
  const tlReveal = useRef(null);
  // Another clip picked: the camera's box being set is let go.
  useEffect(() => {
    if (lifting && !(sel.length === 1 && sel[0] === lifting.id))
      setLifting(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);
  // In View nothing's picked to change, nor drawn.
  useEffect(() => {
    if (!view) return;
    setSel([]);
    ops.setPen(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  // To the editor, on the comment open there.
  const toEdit = () => {
    // (In a narrow window, the tab over the frame only with one open.)
    setSheet(false);
    onView?.(false);
  };
  // View | Edit, where a file's full view has its own (ImageEditor.jsx).
  const modes = onView && (
    <div className="seg lv-fv-tabs" role="tablist" aria-label="Mode">
      <button
        type="button"
        role="tab"
        aria-selected={view}
        aria-pressed={view}
        onClick={() => onView(true)}
      >
        <Icon name="eye" />
        View
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={!view}
        aria-pressed={!view}
        onClick={toEdit}
      >
        <Icon name="clapper" />
        Edit
      </button>
    </div>
  );
  // The captions as they show now (once their words are here).
  const cues = useMemo(() => C.cuesNow(shown), [shown, tick]);

  // The whole edit in view, from its start, and the lanes scrolled to the
  // story (`story`, Timeline.jsx). Fitted to the timeline's width as it
  // reports it (onTlWidth): opened in View it isn't there (fitted to a
  // guess of 900 px, a 3:00 edit showed 0 to 5:00 in Edit), so it's fitted
  // once it is, and again as the window's resized, until the person zooms
  // (`zoom`).
  const tlRef = useRef(null);
  // A span of it filling the view (Timeline.jsx zoomTo).
  const tlZoom = useRef(null);
  const tlFit = useRef(null);
  // (A ⌘-wheel's zoom still held in the timeline, kept first: Timeline.jsx
  // settler.)
  const tlSettle = useRef(null);
  const tlWidth = useRef(0);
  const fitted = useRef(true);
  const fitView = (story = true) => {
    tlSettle.current?.();
    fitted.current = true;
    if (!tlWidth.current) return;
    // An empty edit shows its first half minute.
    const len = Math.max(8, E.lengthOf(editRef.current) || 30);
    const next = clamp((tlWidth.current - HEAD_W - 40) / len, MIN_PPS, MAX_PPS);
    tlFit.current?.(next, story);
    setPps(next);
  };
  const onTlWidth = (w) => {
    tlWidth.current = w;
    if (fitted.current) fitView(false);
  };
  const zoom = (v) => {
    tlSettle.current?.();
    fitted.current = false;
    setPps(v);
  };

  /* Keys. */
  const keys = useRef();
  // K held: J and L step a frame (Premiere's and Final Cut's).
  const kDown = useRef(false);
  keys.current = (e) => {
    if (!active) return;
    // The recorder's own keys (Recorder.jsx).
    if (document.querySelector('.ve-rec')) return;
    // Full screen, Esc only comes back from it (where the browser leaves
    // it to the page). A ⌘ key comes back from it first: nothing but the
    // picture shows there, so ⌘K's menu, a toast or an undo would happen
    // out of sight. Fil's own are pressed again once it's back (⌘K's box
    // only takes the keys then); the browser's go on as they are.
    let full = !!fullNow()?.closest?.('.ve-mid');
    if (full && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      leaveFull();
      return;
    }
    if (full && (e.metaKey || e.ctrlKey) && !MOD_KEYS.includes(e.key)) {
      if (AFTER_FULL.includes(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        const again = new KeyboardEvent('keydown', {
          key: e.key,
          code: e.code,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          bubbles: true,
          cancelable: true,
        });
        const off = onFull(() => {
          off();
          clearTimeout(late);
          if (!fullNow())
            (document.activeElement || document.body).dispatchEvent(again);
        });
        const late = setTimeout(off, 1500);
        leaveFull();
        return;
      }
      leaveFull();
      full = false;
    }
    // A camera's box being set (LiftCamera.jsx): Esc lets it go, ↵ takes it.
    if (
      liftRef.current &&
      e.key === 'Escape' &&
      !document.querySelector('.menu.on, .fz-pop, .lv-picker')
    ) {
      e.preventDefault();
      e.stopPropagation();
      setLifting(null);
      return;
    }
    if (
      liftRef.current?.box &&
      e.key === 'Enter' &&
      !e.target.closest?.('input, textarea, button, select, [contenteditable]')
    ) {
      e.preventDefault();
      e.stopPropagation();
      ops.liftGo();
      return;
    }
    // A screen take's zoom picked (ZoomStrip.jsx): Delete deletes it, Esc
    // lets go of it.
    const zp = zoomPick.get();
    if (
      zp &&
      selRef.current.length === 1 &&
      selRef.current[0] === zp.clip &&
      !typingIn(e.target) &&
      !(e.metaKey || e.ctrlKey)
    ) {
      const c = E.clipOf(editRef.current, zp.clip);
      if ((e.key === 'Backspace' || e.key === 'Delete') && c?.zooms?.[zp.i]) {
        e.preventDefault();
        e.stopPropagation();
        change((ed) =>
          E.patchClip(ed, zp.clip, {
            zooms: c.zooms.filter((_, k) => k !== zp.i).length
              ? c.zooms.filter((_, k) => k !== zp.i)
              : undefined,
          }),
        );
        zoomPick.set(null);
        return;
      }
      if (
        e.key === 'Escape' &&
        !document.querySelector('.menu.on, .fz-pop, .lv-picker')
      ) {
        e.preventDefault();
        e.stopPropagation();
        zoomPick.set(null);
        return;
      }
    }
    // The script's own keys (CaptionsTab.jsx): cutting its selected words,
    // letting go of them, growing them a word.
    if (
      e.target.closest?.('.ve-script') &&
      (['Backspace', 'Delete', 'Escape'].includes(e.key) ||
        (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')))
    )
      return;
    // Only a text field is typing: the zoom slider, a checkbox or a button
    // leaves the shortcuts (Space, S, Delete, ⌘Z, the arrows) on.
    const typing = typingIn(e.target);
    if (e.key === 'Escape') {
      if (document.querySelector('.menu.on, .fz-pop, .lv-picker')) return;
      // A field's own Esc goes first (it drops what was typed, where
      // blurring here would have kept it); one that has none is let go of.
      if (typing) {
        const el = e.target;
        return void setTimeout(
          () => document.activeElement === el && el.blur(),
        );
      }
      // Esc never closes the editor (the ✕ does): it puts the pen down,
      // lets go of a comment being written or open, or lets go of the
      // clips.
      if (penRef.current) return void ops.setPen(null);
      if (pathPenRef.current) return void ops.setPathPen(null);
      // View closes, as a file's full view does.
      if (view) return void close();
      // Slip or Roll back to Select.
      if (tool !== 'select') return void setTool('select');
      setSel([]);
      return;
    }
    if (typing) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const fps = editRef.current.fps || 30;
    // View plays, steps and comments; changes are Edit's. Full screen, it
    // only plays and steps.
    if (
      (view || full) &&
      (mod || !VIEW_KEYS.includes(k) || (full && k === 'c'))
    )
      return;
    let done = true;
    if (mod && k === 'z') step(!e.shiftKey);
    else if (mod && k === 'y') step(false);
    else if (mod && k === 'd') ops.duplicate();
    else if (mod && k === 'g') e.shiftKey ? ops.ungroup() : ops.group();
    else if (mod && k === 'a') setSel(E.pickable(editRef.current));
    // A clip's motion copied, or pasted on those picked (by the keys'
    // places: ⌥ changes what they type).
    else if (mod && e.altKey && (e.code === 'KeyC' || e.code === 'KeyV'))
      e.code === 'KeyC' ? ops.copyMotion() : ops.pasteMotion();
    else if (mod && (k === 'c' || k === 'x')) {
      // A cut scene takes what plays during it along, as Delete does.
      const cut =
        k === 'x' && !capSelected(selRef.current)
          ? E.attachedTo(editRef.current, selRef.current)
          : [];
      // (A group's layers with it.)
      clip.current = E.withMembers(editRef.current, [...selRef.current, ...cut])
        .map((id) => E.clipOf(editRef.current, id))
        .filter(Boolean);
      if (k === 'x') ops.remove(false);
      else if (clip.current.length)
        toast(
          `Copied ${clip.current.length === 1 ? 'a clip' : clip.current.length + ' clips'}`,
          { quiet: true },
        );
    } else if (mod && k === 'v') {
      if (!clip.current.length) return;
      let [next, ids] = E.pasteClips(
        editRef.current,
        clip.current,
        clock.get(),
      );
      const home = Object.fromEntries(
        ids.map((id, i) => [id, clip.current[i].track]),
      );
      // Scenes go in at a cut, with what plays during them where it was.
      const scenes = ids.filter((_, i) => E.isScene(clip.current[i]));
      const riders = ids.filter((_, i) => !E.isScene(clip.current[i]));
      const carried = new Set(
        E.attachedTo(
          { ...editRef.current, clips: clip.current },
          clip.current.filter(E.isScene).map((c) => c.id),
        ),
      );
      const along =
        riders.length &&
        clip.current.every((c) => E.isScene(c) || carried.has(c.id));
      if (
        scenes.length &&
        (!riders.length || along) &&
        E.landsOnScene(next, scenes, 0, home)
      )
        next = E.tidyLanes(
          E.insertScenes(next, scenes, clock.get(), home, {
            fresh: true,
            riders,
          }),
        );
      change(next);
      setSel(ids);
    } else if (mod && k === 'b') ops.split();
    else if (mod && (k === '=' || k === '+'))
      zoom((p) => clamp(p * 1.5, MIN_PPS, MAX_PPS));
    else if (mod && k === '-') zoom((p) => clamp(p / 1.5, MIN_PPS, MAX_PPS));
    else if (mod && k === 'l') setLoop((v) => !v);
    else if (
      e.ctrlKey &&
      !e.metaKey &&
      (e.code === 'Semicolon' || e.code === 'Quote')
    )
      ops.jumpMarker(e.code === 'Quote' ? 1 : -1);
    else if (mod) done = false;
    // In and Out (by the key's place: ⌥ changes what it types): I and O
    // mark them at the playhead, ⌥ lets go of them, ⇧ goes to them.
    else if ((e.code === 'KeyI' || e.code === 'KeyO') && !view) {
      const side = e.code === 'KeyI' ? 0 : 1;
      if (e.altKey) ops.mark(side, null);
      else if (e.shiftKey) {
        const at = ioRef.current?.[side];
        if (at != null) seek(at);
      } else ops.mark(side, clock.get());
    } else if (e.code === 'KeyX' && e.altKey && !view) ops.clearMarks();
    // Trimmed to the playhead: Q and W (Premiere), ⌥[ and ⌥] (Final Cut).
    else if (
      (e.code === 'KeyQ' || e.code === 'KeyW') &&
      !e.altKey &&
      !e.shiftKey &&
      !view
    )
      ops.trimTo(e.code === 'KeyQ' ? 'start' : 'end');
    else if (
      (e.code === 'BracketLeft' || e.code === 'BracketRight') &&
      e.altKey &&
      !view
    )
      ops.trimTo(e.code === 'BracketLeft' ? 'start' : 'end');
    // A frame later or earlier (⇧ ten): Final Cut's nudge.
    else if ((e.code === 'Comma' || e.code === 'Period') && !e.altKey && !view)
      ops.nudge((e.code === 'Comma' ? -1 : 1) * (e.shiftKey ? 10 : 1));
    else if (k === 'k' && e.shiftKey && !view) setAutoKey((v) => !v);
    // J, K and L: backwards, stop, forwards, faster each press; with K
    // held, a frame back or on.
    else if (k === 'k') {
      kDown.current = true;
      player.pause();
    } else if ((k === 'j' || k === 'l') && !e.shiftKey && !e.altKey) {
      const dir = k === 'j' ? -1 : 1;
      if (kDown.current) {
        player.pause();
        seek(E.onFrame(clock.get() + dir / fps, fps));
      } else if (!e.repeat) player.shuttle(dir);
    } else if (k === ' ') player.toggle();
    else if (k === 's') ops.split();
    else if (k === 'm' && !e.shiftKey && !e.altKey) ops.addMarker();
    else if (k === 'm' && e.shiftKey && !e.altKey) ops.addChapter();
    // The next marker and the one before (Final Cut's, with ⌃ or without).
    else if (
      (e.code === 'Semicolon' || e.code === 'Quote') &&
      !e.altKey &&
      !e.shiftKey
    )
      ops.jumpMarker(e.code === 'Quote' ? 1 : -1);
    // A freeze frame at the playhead (Final Cut's ⌥F).
    else if (e.code === 'KeyF' && e.altKey && !e.shiftKey && !view)
      ops.freeze();
    // The timeline's tools: Slip (Y), Roll (T), Select (V), as Premiere
    // and Final Cut have them (N is snapping).
    else if (k === 'y' && !e.shiftKey && !e.altKey) setTool('slip');
    else if (k === 't' && !e.shiftKey && !e.altKey) setTool('roll');
    else if (k === 'v' && !e.shiftKey && !e.altKey) setTool('select');
    else if (k === 'backspace' || k === 'delete')
      ops.remove(e.shiftKey, e.altKey);
    else if (k === 'arrowleft' || k === 'arrowright') {
      const dir = k === 'arrowleft' ? -1 : 1;
      // View and full screen watch: 5 seconds back or on (⇧ 10), playing
      // on if it was. The editor steps a frame (⇧ a second) and stops.
      if (view || full) seek(clock.get() + dir * (e.shiftKey ? 10 : 5));
      else {
        player.pause();
        const by = (e.shiftKey ? 1 : 1 / fps) * dir;
        seek(Math.round((clock.get() + by) * fps) / fps);
      }
    } else if (k === 'arrowup' || k === 'arrowdown')
      ops.jump(k === 'arrowup' ? -1 : 1, e.shiftKey);
    else if (k === 'home') seek(0);
    else if (k === 'end') seek(E.lengthOf(editRef.current));
    else if (k === 'f' && !e.shiftKey && !e.altKey && fullRef.current)
      fullRef.current();
    else if (k === 'n') setSnap((v) => !v);
    // Into a group picked, or out to the group it's in (a button's own
    // Enter is its).
    else if (
      k === 'enter' &&
      !e.altKey &&
      !e.target.closest?.('button, a, [role=button]')
    )
      done = ops.enterGroup(e.shiftKey);
    else if (k === '=' || k === '+')
      zoom((p) => clamp(p * 1.5, MIN_PPS, MAX_PPS));
    else if (k === '-') zoom((p) => clamp(p / 1.5, MIN_PPS, MAX_PPS));
    else if (k === 'z' && e.shiftKey) fitView();
    else if (k === 'z') done = ops.zoomChapter();
    else done = false;
    if (done) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  useEffect(() => {
    const on = (e) => keys.current(e);
    const up = (e) => e.key?.toLowerCase() === 'k' && (kDown.current = false);
    const away = () => (kDown.current = false);
    document.addEventListener('keydown', on, true);
    document.addEventListener('keyup', up, true);
    window.addEventListener('blur', away);
    return () => {
      document.removeEventListener('keydown', on, true);
      document.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', away);
    };
  }, []);

  // The timeline's height, dragged from its top edge.
  const resize = (e) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture?.(e.pointerId);
    const y0 = e.clientY,
      h0 = tlH;
    // (Let go outside the window, it stops: follow.js.)
    follow(
      el,
      (ev) =>
        setTlH(
          clamp(
            h0 - (ev.clientY - y0),
            180,
            Math.max(220, window.innerHeight - 320),
          ),
        ),
      () => {},
    );
  };

  const nameOf = useCallback((c) => {
    if (c.kind === 'text') return c.text || 'Words';
    // A shape without a name of its own: what it is.
    if (c.kind === 'shape' && !c.name) return SHAPE_LABEL[c.shape] || 'Shape';
    const lib = hostRef.current.library?.find((it) => it.asset.id === c.asset);
    return (
      c.name || lib?.name || hostRef.current.asset?.(c.asset)?.name || 'Clip'
    );
  }, []);
  clipNameRef.current = nameOf;
  /* A trim, a scene taken out or a shorter file moved what follows up into
     something (a voiceover longer than its scene now is), which went to a
     lane of its own (edit.js rippleFrom): said, as both play at once. */
  const sayAside = (list, e) => {
    const { clip: c, by } = list[0];
    const names = list.map((x) => nameOf(x.clip));
    const msg =
      list.length > 1
        ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} now overlap what moved up, so they moved to lanes of their own.`
        : `${nameOf(c)} now overlaps ${nameOf(by)}, so it moved to ${E.laneName(e, E.trackOf(e, c.track))}: both ${E.HEARD.includes(c.kind) ? 'play' : 'show'} at once.`;
    toast(msg, {
      quiet: true,
      action: {
        label: 'Select',
        run: () => setSel(list.map((x) => x.clip.id)),
      },
    });
  };
  /* Scenes deleted with what played during them (edit.js attachedTo):
     said, with Undo, as Delete took more than was picked. */
  const sayWent = (scenes, went) => {
    const and = (l) =>
      l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0];
    const what =
      scenes.length > 3 ? `${scenes.length} scenes` : and(scenes.map(nameOf));
    const msg =
      went.length > 3
        ? `Deleted ${what} with ${went.length} clips that played during ${scenes.length > 1 ? 'them' : 'it'}.`
        : `Deleted ${what} with ${and(went.map(nameOf))}, which played during ${scenes.length > 1 ? 'them' : 'it'}.`;
    toast(msg, { quiet: true, action: undoLast() });
  };

  /* A scene's file: another from the library, or a new picture or video
     made for it on the canvas (ClipMedia.jsx), which goes in its place
     once it's made, as a step to undo. Runs being started (before the
     canvas has their node), and those already followed. */
  const [starting, setStarting] = useState({});
  const [makeAsk, setMakeAsk] = useState(null);
  const followed = useRef(new Set());
  const making = host.making || [];
  const runsOf = (id) => making.filter((m) => m.clip === id);
  // Its runs (those of `only`, when given) no longer go in once something
  // else does.
  const letGo = (id, only) => {
    for (const m of hostRef.current.making || [])
      if (
        m.clip === id &&
        m.mine &&
        !followed.current.has(m.node) &&
        (!only || only.has(m.node))
      ) {
        followed.current.add(m.node);
        hostRef.current.placed?.(m.node);
      }
  };
  const ranSig = making
    .map((m) => `${m.node}:${m.clip}:${m.status}:${m.asset?.id || ''}`)
    .join('|');
  useEffect(() => {
    // Not while a clip is dragged (its drop would put the old one back),
    // nor for a run another tab follows, nor where it can't be edited.
    if (draftRef.current || hostRef.current.editable === false) return;
    for (const m of hostRef.current.making || []) {
      if (!m.mine || followed.current.has(m.node)) continue;
      const word = RUN_WORD[m.kind] || 'picture';
      if (
        ['failed', 'canceled', 'cancelled', 'nsfw', 'unknown'].includes(
          m.status,
        )
      ) {
        followed.current.add(m.node);
        hostRef.current.placed?.(m.node);
        const c = E.clipOf(editRef.current, m.clip);
        const what = `The new ${word}${c ? ` for ${nameOf(c)}` : ''}`;
        toast(
          m.status === 'nsfw'
            ? `${what} was held back by the model’s safety check.`
            : `${what} couldn’t be made${m.error ? `: ${m.error.replace(/\.$/, '')}` : ''}.`,
          { bad: true },
        );
        continue;
      }
      if (!m.asset) continue;
      followed.current.add(m.node);
      hostRef.current.placed?.(m.node);
      const c = E.clipOf(editRef.current, m.clip);
      if (!c || !(c.kind === 'video' || c.kind === 'image')) {
        toast(
          `The new ${word} is on the canvas: its clip isn’t in this video any more.`,
          { quiet: true },
        );
        continue;
      }
      // A phone's take of a clip recorded again (rerecord.js): on time,
      // the original's sound off under it.
      if (c.rr && m.asset.kind === 'video') {
        // (Kept with the clip's takes, to star one; a matched take put back
        // in one clip first. Said once it's in, so its Undo is that change.)
        if (piecesOf(editRef.current, c).length > 1)
          change((e) => keepingLines(e, [c.id], (x) => gathered(x, c.id)));
        ops
          .takeIn(
            c.id,
            {
              kind: 'video',
              asset: m.asset.id,
              ...m.take,
              node: m.node,
              name: m.name || nameOf(c),
              len:
                m.asset.duration_ms > 0
                  ? m.asset.duration_ms / 1000
                  : undefined,
              phone: true,
              ...(m.look ? { look: lookRead(m.look) } : {}),
            },
            { keep: true },
          )
          .then(
            (ok) =>
              ok &&
              toast(
                `Your phone’s take is in, on time with ${c.rr.name || nameOf(c)}.`,
                { quiet: true, action: undoLast() },
              ),
          );
        continue;
      }
      // A stand-in from Fil's kit takes the new one's name.
      const name =
        isKit(c.asset) && m.name
          ? m.name.replace(/ · (picture|video|motion)$/, '')
          : nameOf(c);
      const said = () =>
        toast(`The new ${word} is in ${name}.`, {
          quiet: true,
          action: undoLast(),
        });
      if (m.kind !== 'code') {
        const item = {
          kind: m.asset.kind,
          asset: m.asset.id,
          node: m.node,
          name,
          len: m.asset.duration_ms > 0 ? m.asset.duration_ms / 1000 : undefined,
        };
        // (A phone's take in a camera's place: its look on the clip, one step to undo.)
        if (m.look && c.rec === 'cam') {
          change((e) =>
            withLook(
              E.tidyLanes(E.replaceMedia(e, c.id, item)),
              [c.id],
              lookRead(m.look),
            ),
          );
          setSel([c.id]);
        } else ops.replace(c.id, item);
        said();
        continue;
      }
      // Motion design: its page plays as a scene, as long as it says (the
      // clip keeping its own length).
      const page = m.asset;
      store
        .blob(page.id)
        .then((b) => b.text())
        .then(sceneDuration, () => c.dur)
        .then((len) => {
          if (!E.clipOf(editRef.current, c.id)) return;
          ops.replace(c.id, {
            kind: 'video',
            html: {},
            asset: page.id,
            node: m.node,
            name,
            len,
          });
          said();
        });
    }
  }, [ranSig, draft]);
  // What can go behind someone cut out (cutout.js): the canvas's pictures, or
  // a new one, into the library and onto the canvas as any file is.
  const backPictures = (host.library || [])
    .filter((it) => it.kind === 'image')
    .map((it) => ({
      id: it.asset.id,
      name: it.name,
      thumb: it.asset.thumb || it.asset.url,
    }));
  const backFile = async (file) => {
    const g = await hostRef.current.upload?.(file);
    if (!g?.asset) throw new Error('The picture couldn’t be added. Try again.');
    await keepHere(g.asset, file);
    return {
      asset: g.asset,
      name: String(file.name || '')
        .replace(/\.[^.]+$/, '')
        .slice(0, 60),
    };
  };
  const recBacks = {
    pictures: backPictures,
    picture: (id) => pictureOf(store, id),
    upload: hostRef.current?.upload ? backFile : null,
  };
  const media = {
    backs: recBacks,
    // Its files (media.js), read for a screen recording's changes.
    store,
    // An HTML scene's words and colours, once its page is read.
    sceneInfo: (c) => store.sceneInfoNow(c.asset),
    // A picture for one of a scene's slots (SceneSection.jsx), from the
    // library beside the inspector, and how a picked one shows there.
    pickPicture:
      host.pickMedia && host.editable !== false
        ? (label, el, done) =>
            host.pickMedia({
              kind: 'image',
              kinds: ['image'],
              label,
              anchor: el,
              bare: true,
              done,
            })
        : null,
    picture: (id) => {
      const a = host.asset?.(id) || null;
      const thumb = a?.thumb || a?.url || store.hrefNow(id);
      if (!thumb) store.blob(id).catch(() => {});
      return { name: a?.name || null, thumb };
    },
    // Its file, as the inspector shows it: its library row, a small
    // picture and its size, once read.
    file: (c) => {
      const a = host.asset?.(c.asset) || null;
      const m =
        c.kind === 'image'
          ? store.imageNow(c.asset)
          : store.metaNow(c.asset, 'video');
      return {
        asset: a,
        thumb:
          a?.thumb ||
          (c.kind === 'image' ? a?.url || store.hrefNow(c.asset) : null),
        w: m?.w || 0,
        h: m?.h || 0,
        len: m?.len || 0,
      };
    },
    // How many clips show clip `c`'s file (Replace in all of them).
    showing: (c) =>
      c.asset ? E.clipsShowing(editRef.current, c.asset).length : 0,
    pick:
      host.pickMedia && host.editable !== false
        ? (c, el, { all = false } = {}) =>
            host.pickMedia({
              kind: c.kind,
              label: nameOf(c),
              anchor: el,
              done: (item) => {
                const was = E.clipOf(editRef.current, c.id);
                if (!was) return;
                letGo(c.id);
                if (all) {
                  const n = E.clipsShowing(editRef.current, was.asset).length;
                  ops.replaceAll(was.asset, item);
                  toast(
                    `${n} clips show ${item.name || 'the file you picked'} now, each from where it played the old one${item.kind === 'video' ? ' where the new one is long enough' : ''}.`,
                    { quiet: true, action: undoLast() },
                  );
                  return;
                }
                ops.replace(c.id, item);
                // A video shorter than the clip shortens it (edit.js replaceMedia).
                // (Ramped: as far as its ramp takes it into the new file, speedMap.js.)
                const short =
                  item.kind === 'video' &&
                  item.len > 0 &&
                  (ramped(was) && !item.html
                    ? E.maxDurOf({
                        ...was,
                        kind: 'video',
                        in: 0,
                        len: item.len,
                      })
                    : item.len / E.speedOf(was)) <
                    was.dur - 0.05;
                toast(
                  `${nameOf(was)} shows ${item.name || 'the file you picked'} now${short ? `, ${E.lengthLabel(item.len)} long: the video is shorter than the clip was, so what follows moved up` : ''}.`,
                  { quiet: true, action: undoLast() },
                );
              },
            })
        : null,
    make: host.make
      ? {
          ...host.make,
          frame: E.frameOf(shown.ratio),
          shape: shown.ratio || '16:9',
          // Started (its price on the button was the confirmation): an
          // earlier run for the clip no longer goes in. Its job, or null
          // when it wasn't started; `quiet` when the agent's thread shows it.
          run: async (o) => {
            const id = o.clip.id;
            const earlier = new Set(runsOf(id).map((m) => m.node));
            setStarting((s) => ({
              ...s,
              [id]: { kind: o.kind, model: o.model.name },
            }));
            try {
              const job = await hostRef.current.make.run({
                ...o,
                clip: id,
                near: o.clip.node || null,
              });
              letGo(id, earlier);
              if (!o.quiet)
                toast(
                  `Making ${o.kind === 'motion' ? '' : 'a '}${RUN_WORD[o.kind] || 'picture'} for ${nameOf(o.clip)}. It shows on the canvas and goes in when it’s done.`,
                  { quiet: true },
                );
              return job || null;
            } catch (e) {
              if (!/canceled before spending/i.test(e?.message || ''))
                toast(e?.message || 'It couldn’t be started.', { bad: true });
              return null;
            } finally {
              setStarting(({ [id]: _, ...rest }) => rest);
            }
          },
        }
      : null,
    // Studio Sound on a clip's file (ClipClean.jsx): priced, started (its
    // button with the price was the confirmation), then on every clip of
    // that file; its clean sound or the file's own.
    clean: host.clean
      ? {
          can: !!host.clean.can,
          quote: (c, opts) => hostRef.current.clean.quote(c.asset, opts),
          start: async (c, opts, quote) => {
            const out = await hostRef.current.clean.start(c.asset, opts, quote);
            const clean = out.done
              ? { job: out.done.job, id: out.done.asset, opts }
              : { job: out.job, opts };
            change((e) => ({
              ...e,
              clips: e.clips.map((x) =>
                x.asset === c.asset ? { ...x, clean } : x,
              ),
            }));
            if (!out.done)
              toast(
                `Cleanvoice is cleaning up ${nameOf(c)}. It takes about a minute; it plays here once it’s done.`,
                { quiet: true },
              );
            return out;
          },
          use: (c, on) =>
            change((e) => ({
              ...e,
              clips: e.clips.map((x) =>
                x.asset === c.asset && x.clean?.id
                  ? { ...x, clean: { ...x.clean, off: on ? undefined : true } }
                  : x,
              ),
            })),
          putBack: (c, on) =>
            change((e) => ({
              ...e,
              clips: e.clips.map((x) =>
                x.asset === c.asset && x.clean?.id
                  ? {
                      ...x,
                      clean: { ...x.clean, noBack: on ? undefined : true },
                    }
                  : x,
              ),
            })),
        }
      : null,
    // Finer edges on a person cut out (ClipMatte.jsx, server/matte.js):
    // priced, the stretch the clip plays made here and sent, started (its
    // button with the price was the confirmation), then on every clip of
    // that file within the stretch.
    matte: host.matte
      ? {
          can: !!host.matte.can,
          quote: (c) => hostRef.current.matte.quote(c.id),
          start: async (c, quote, { onStep } = {}) => {
            const put = (m) =>
              change((e) => ({
                ...e,
                clips: e.clips.map((x) =>
                  x.id === c.id || (x.kind === 'video' && covers(m, x))
                    ? { ...x, matte: m }
                    : x,
                ),
              }));
            const [from, to] = matteRange(c);
            // Made before: that mask, free.
            if (quote.done) {
              put({
                job: quote.done.job,
                asset: c.asset,
                from: quote.done.from,
                to: quote.done.to,
                file: quote.done.file,
              });
              return { done: true };
            }
            hostRef.current.matte.check?.();
            onStep?.('making', 0);
            const { matteStretch } = await import('./matteStretch.js');
            const made = await matteStretch(
              await store.blob(c.asset),
              from,
              to,
              { onProgress: (p) => onStep?.('making', p) },
            );
            onStep?.('sending', 0);
            const upload = await hostRef.current.matte.upload(
              c.asset,
              made.blob,
              { onProgress: (n, of) => onStep?.('sending', of ? n / of : 0) },
            );
            onStep?.('starting', 0);
            const out = await hostRef.current.matte.start(
              c.id,
              quote.token,
              upload,
              made.frames,
            );
            const m = {
              job: out.job,
              asset: c.asset,
              from: out.from ?? from,
              to: out.to ?? to,
              ...(out.done ? { file: out.done.file } : {}),
            };
            put(m);
            if (!out.done)
              toast(
                `VEED is cutting out ${nameOf(c)}. It takes about a minute; finer edges show here once they’re made.`,
                { quiet: true },
              );
            return out;
          },
        }
      : null,
    // Its run, while it's made: the newest.
    // (A phone's take on its way isn't a run: rerecord.js.)
    making: (c) =>
      starting[c.id] ||
      runsOf(c.id)
        .filter((m) => !followed.current.has(m.node) && m.kind !== 'asset')
        .at(-1) ||
      null,
    reveal: (node) => ops.reveal(node),
    // Generate's popover asked for from the clip's menu (`kind`: what it
    // opens on), until it's opened.
    ask: makeAsk,
    asked: () => setMakeAsk(null),
    // Every camera at once (CamerasSection.jsx).
    cameras: {
      run: camFix,
      start: ops.fixCameras,
      stop: ops.stopCameras,
      agent: host.camFix || null,
    },
    // What to look at in the takes (TakeCheck.jsx): its moment, and a fix.
    takes: {
      store,
      can: host.editable !== false,
      change,
      open: takesOpen,
      setOpen: setTakesOpen,
      // The teleprompter script take `c` read from, if it's known.
      script: (c) => hostRef.current.scriptOfClip?.(c) || '',
      playing: () => player.playing,
      record: (id) => ops.record(id),
      // The line of take `id` said at `at` on the timeline (rerecord.js linesOf).
      recordLine: (id, at) => {
        const e = editRef.current;
        const c = E.clipOf(e, id);
        if (!c?.rr) return;
        const l = linesOf(
          wordsIn(e, C.trackFor(e), c.rr.a, c.rr.b, c.rr.from),
        ).find((x) => at >= x.a - 0.01 && at <= x.b + 0.01);
        if (l) ops.recordLine(id, l.k);
        else ops.record(id);
      },
      go: (t) => {
        player.pause();
        player.seek(t);
        tlReveal.current?.(t);
      },
      // From Export: open, in the inspector with nothing picked, in view,
      // the playhead at its first finding.
      shown: takesShown,
      show: (t) => {
        setSel([]);
        setRightTab('inspector');
        setSheet(true);
        setSide(true);
        setTakesOpen(true);
        setTakesShown((n) => n + 1);
        if (t != null) {
          player.pause();
          player.seek(t);
          tlReveal.current?.(t);
        }
      },
    },
    // A camera take's eye contact (EyeContactSection.jsx, the canvas's:
    // NVIDIA's), and a library file as it's listed.
    eyes: host.eyes && host.editable !== false ? host.eyes : null,
    assetOf: (id) => host.asset?.(id) || { id },
    // A take's file to play in the inspector (its takes, VideoInspector.jsx
    // TakesSection): its library link, or its bytes kept here.
    urlOf: (id) => host.url?.(id) || store.hrefNow(id),
  };

  // Its words read for a clip recorded again (rrWait): recorded now, as
  // asked.
  useEffect(() => {
    if (!rrWait || capRun) return;
    const track = C.trackFor(edit);
    if (!track || rrWait.files.some((f) => !track.words?.[f])) return;
    setRrWait(null);
    ops.recordWay(rrWait.way, { ids: rrWait.ids });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rrWait, capRun, capFile, tick]);
  // Takes queued for matching (another part's words were being read):
  // the next, once nothing's being read.
  useEffect(() => {
    if (capRun || matchWait || !matchQueue.length) return;
    const [next, ...rest] = matchQueue;
    setMatchQueue(rest);
    ops.matchTime(next.id, { promised: next.promised });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchQueue, capRun, matchWait]);
  // Its take's words read (matchWait): matched now.
  useEffect(() => {
    if (!matchWait || capRun) return;
    if (!C.trackFor(edit)?.words?.[matchWait.asset]) return;
    setMatchWait(null);
    ops.matchNow(matchWait.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchWait, capRun, capFile, tick]);
  // Its take's words read to check its lines (lineWait): how many were
  // said as written, the take picked so its inspector marks the rest.
  useEffect(() => {
    if (!lineWait || capRun) return;
    const track = C.trackFor(edit);
    if (!track?.words?.[lineWait.asset]) return;
    setLineWait(null);
    const c = E.clipOf(editRef.current, lineWait.id);
    const lines = c && takeLines(editRef.current, track, c);
    if (!lines?.length) return;
    const off = lines.filter((l) => l.how).length;
    setSel([c.id]);
    toast(
      off
        ? `${lines.length - off} of ${lines.length} lines said as written. The others are marked in Takes, each to record again by itself.`
        : lines.length === 1
          ? 'Its line was said as written.'
          : `All ${lines.length} lines were said as written.`,
      { quiet: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineWait, capRun, capFile, tick]);
  // The teleprompter's script for the clip being recorded again, timed as
  // its words were said (TimedScript).
  const recRead = recFor ? E.clipOf(edit, recFor)?.rr : null;
  const recTimed = useMemo(
    () =>
      recFor
        ? timedOf(editRef.current, E.clipOf(editRef.current, recFor))
        : null,
    [recFor, recRead, capFile, tick],
  );
  // Its captions came after the recorder opened: what's said there its
  // script and their timing now.
  const recTrack = !!(recFor && C.trackFor(edit));
  useEffect(() => {
    if (!recTrack) return;
    const e = editRef.current;
    const next = pickUpLane(e, recFor, C.trackFor(e), nameOf);
    if (next === e) return;
    change(next);
    if (E.clipOf(next, recFor)?.rr) setPrompt({ on: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recTrack]);
  // Matching a take recorded again to the original's timing, ticked in its
  // recorder: its price on Use take.
  const recMatch =
    recFor && E.clipOf(edit, recFor)?.rr && host.captions?.can
      ? {
          on: matchOn,
          set: (v) => setMatchOn(!!v),
          credits: (secs) => C.captionCredits(secs),
        }
      : null;
  // Studio Sound as a take recorded again goes in, asked in its recorder.
  const recVoice =
    recFor &&
    (E.clipOf(edit, recFor)?.rr || E.clipOf(edit, recFor)?.rec === 'cam') &&
    host.clean?.can
      ? {
          on: studioOn,
          set: (v) => setStudioOn(!!v),
          label: 'Studio Sound',
          opts: clipOpts(),
        }
      : null;
  // Eye contact on a camera take as it goes in, asked in its recorder
  // where it's available (the Eye contact section's: NVIDIA's).
  const recEyes =
    recFor &&
    E.clipOf(edit, recFor)?.rec === 'cam' &&
    host.eyes &&
    host.editable !== false
      ? {
          on: eyesOn,
          set: (v) => setEyesOn(!!v),
          credits: (secs) => eyeCredits(secs),
        }
      : null;
  // Its sound matched to its lips as it goes in, asked in its recorder.
  const recLips =
    recFor && E.clipOf(edit, recFor)?.rec === 'cam'
      ? { on: lipsOn, set: (v) => setLipsOn(!!v) }
      : null;
  // A take recorded again is counted in by the edit's sound before its
  // stretch (Recorder.jsx): played from `from` to `to`, the playhead back
  // where it was after; `at()` where the sound is (null till it plays).
  const recCountIn = (from, to) => {
    const was = player.now();
    const loops = player.loop;
    player.pause();
    player.loop = false;
    player.seek(from);
    player.play();
    let over = false;
    return {
      at: () => (!over && player.playing ? player.now() : null),
      // (The playhead put back a moment on: not in the way of the take
      // starting.)
      stop: () => {
        if (over) return;
        over = true;
        player.pause();
        setTimeout(() => {
          player.loop = loops;
          player.seek(was);
        });
      },
    };
  };
  // And what it says again, when that's a video: its picture in the
  // recorder's corner, in step (each piece of it, a take cut in pieces).
  const recOrigPics =
    recFor && E.clipOf(edit, recFor)?.rr
      ? originalPictures(edit, E.clipOf(edit, recFor).rr)
      : [];
  const recOriginal = recOrigPics.length
    ? { list: recOrigPics, url: (id) => store.href(id, true) }
    : null;
  // A long stretch recorded again a part at a time (RecordAgain.jsx
  // PartsBar): its parts and their takes, how long parts are, and the
  // part being recorded. None for a short one with no takes to choose,
  // unless the teleprompter's Learn is on (to say it a sentence at a time).
  const recClip = recFor ? E.clipOf(edit, recFor) : null;
  // What Auto would change on the lane of cameras being recorded
  // (rerecord.js recutLane): nothing, and it's cut by Auto already.
  const recLane = useMemo(
    () =>
      recFor && laneCameras(edit, recFor).length
        ? recutLane(edit, recFor, C.trackFor(edit))[1]
        : null,
    [edit, recFor],
  );
  const recParts = (() => {
    const c = recClip;
    // The cameras on its lane, one after another, in the same bar: each
    // with its name and when it plays. (A long one can still be cut in
    // parts of its own.)
    const row = c ? laneCameras(edit, c.id) : [];
    if (row.length) {
      const long =
        !c.asset && !c.rr?.takes?.length && c.rr && c.rr.b - c.rr.a >= 20;
      // Auto cuts the lane's cameras still to record again (recLane: Auto
      // already when that changes nothing); a long one can be cut by itself.
      return {
        lane: laneOf(c),
        list: row.map((x, i) => ({
          id: x.id,
          k: i + 1,
          n: row.length,
          name: x.rr?.name || nameOf(x),
          from: x.rr?.a ?? x.at,
          to: x.rr?.b ?? E.endOf(x),
          on: x.id === recFor,
          done: !!x.asset,
          takes: takesOf(x).map((t) => ({ ...t, used: t.on })),
        })),
        every: recLane?.open && !recLane.cut && !recLane.joined ? 'auto' : 0,
        choices: long ? PART_CHOICES : ['auto', 0],
        canSplit: true,
        setEvery: (v) =>
          v === 'auto'
            ? ops.recutLane(recFor)
            : v && long
              ? ops.resplit(recFor, v)
              : null,
        go: (id) => ops.recordOn(id),
        use: (id, asset) => ops.useTake(id, asset),
      };
    }
    if (!c?.rr) return null;
    const list = c.rr.group ? partClips(edit, c.rr.group) : [c];
    if (
      !list.length ||
      (!c.rr.group &&
        c.rr.b - c.rr.a < (promptNow.on && promptNow.learn ? 5 : 20) &&
        !(c.rr.takes?.length > 1))
    )
      return null;
    const a0 = list[0].rr.a;
    return {
      list: list.map((x) => ({
        id: x.id,
        k: x.rr.part?.[0] || 1,
        n: x.rr.part?.[1] || 1,
        from: x.rr.a - a0,
        to: x.rr.b - a0,
        on: x.id === recFor,
        done: (x.rr.takes || []).length > 0,
        takes: (x.rr.takes || []).map((t) => ({
          ...t,
          used: t.asset === x.asset,
        })),
      })),
      every: c.rr.group ? partSecs : 0,
      canSplit: list.some((x) => !x.asset && !x.rr.takes?.length),
      setEvery: (v) => ops.resplit(recFor, v),
      go: (id) => setRecFor(id),
      use: (id, asset) => ops.useTake(id, asset),
    };
  })();

  /* What a right-click on a lane where there's no clip offers: recording
     there, at `t`, the canvas's four ways (record.js RECORD_WAYS). */
  const spaceMenu = (t, at) => {
    if (host.editable === false || !host.upload) return;
    openMenu(
      at,
      [
        { h: `Record at ${E.timecode(t, editRef.current.fps)}` },
        ...wayRows('rec:'),
      ],
      (v) => ops.recordWay(String(v).slice(4), { at: t }),
    );
  };

  /* A clip's menu, right-clicked on the timeline or on the frame, at
     `at` ({ x, y }): the clip is picked first (with what's picked, when
     it's one of them). */
  const clipMenu = (id, at, tAt = null) => {
    const e = editRef.current;
    const c = E.clipOf(e, id);
    // (On a locked lane it's not picked, nor split or deleted from here.)
    if (!c || E.trackOf(e, c.track)?.lock) return;
    const picked = selRef.current.includes(id) ? selRef.current : [id];
    if (picked !== selRef.current) select(picked);
    const t = clock.get();
    const can = host.editable !== false;
    const motion =
      can && c.kind === 'image' && picked.length === 1 && !!media.make?.motion;
    // J and L cuts at the cuts into and out of a scene (splits.js): its
    // sound in early, or its sound carried on over the next.
    const into =
      can && picked.length === 1 && E.isScene(c) ? cutInto(e, c.id) : null;
    const out =
      can && picked.length === 1 && E.isScene(c)
        ? E.cutsOf(e).find((x) => x.from.id === c.id) || null
        : null;
    // Recorded again (rerecord.js): the picked clips with sound.
    const againIds =
      can && host.upload
        ? picked.filter(
            (pid) =>
              speaks(E.clipOf(e, pid)) &&
              !E.clipOf(e, pid).rec &&
              !E.isFreeze(E.clipOf(e, pid)),
          )
        : [];
    // Motion (motionCopy.js): copied from this clip, pasted on those
    // picked that move, all of it or, when it has both, one part.
    const held =
      can &&
      motionHeld &&
      picked.filter(
        (pid) =>
          canMove(E.clipOf(e, pid)) &&
          !E.trackOf(e, E.clipOf(e, pid).track)?.lock,
      ).length;
    const parts = motionParts(motionHeld);
    // (A scene expanded into its layers, sceneFold.js: its group.)
    const tie = tieOf(e, c);
    // A freeze frame (freeze.js): at the playhead when it's over the clip,
    // else where it was right-clicked.
    const inClip = (x) =>
      x != null && x >= c.at - 1e-3 && x <= E.endOf(c) + 1e-3;
    const freezeT = inClip(t) ? t : inClip(tAt) ? tAt : null;
    const freeze =
      can && picked.length === 1 && c.kind === 'video' && !whyNoFreeze(c);
    // Speed ramps made in one go (speedMap.js), on those picked that can.
    const rampIds = can
      ? picked.filter(
          (pid) =>
            keyableFor(E.clipOf(e, pid)).includes('speed') &&
            !E.trackOf(e, E.clipOf(e, pid).track)?.lock,
        )
      : [];
    openMenu(
      at,
      [
        {
          v: 'split',
          label: 'Split at playhead',
          icon: 'scissors',
          kbd: 'S',
          disabled: !(t > c.at && t < E.endOf(c)),
        },
        { v: 'dup', label: 'Duplicate', icon: 'dup', kbd: '⌘D' },
        ...(can && c.kind !== 'audio'
          ? [
              {
                v: 'group',
                label: picked.length > 1 ? 'Group' : 'Group on its own',
                icon: 'group',
                kbd: '⌘G',
              },
            ]
          : []),
        ...(can && (c.kind === 'group' || c.grp)
          ? [{ v: 'ungroup', label: 'Ungroup', icon: 'unlink', kbd: '⇧⌘G' }]
          : []),
        // Seen through what's on the lane above (trackMattes.js).
        ...(can && c.kind !== 'audio'
          ? [
              {
                label: 'Matte',
                icon: 'layer-mask',
                items: [
                  { v: 'matte:', label: 'None', on: !c.tm },
                  ...MATTES.map(([m, label]) => ({
                    v: 'matte:' + m,
                    label,
                    on: c.tm === m,
                  })),
                  ...(c.tm
                    ? [
                        { sep: true },
                        { v: 'matte:inv', label: 'Inverted', on: !!c.tmInv },
                      ]
                    : []),
                ],
              },
            ]
          : []),
        { sep: true },
        ...(canMove(c)
          ? [
              {
                v: 'copymotion',
                label: 'Copy motion',
                icon: 'copy',
                kbd: '⌥⌘C',
                disabled: !copyMotion(c),
              },
            ]
          : []),
        ...(held
          ? [
              {
                v: 'paste:all',
                label:
                  held > 1 ? `Paste motion on ${held} clips` : 'Paste motion',
                icon: 'paste',
                kbd: '⌥⌘V',
                ...(parts.anims && parts.keys
                  ? {
                      items: [
                        { v: 'paste:anims', label: 'Animations only' },
                        { v: 'paste:keys', label: 'Keyframes only' },
                      ],
                    }
                  : {}),
              },
            ]
          : []),
        ...(canMove(c) || held ? [{ sep: true }] : []),
        // Recording (record.js): a placeholder or a take, into itself, the
        // way it can; a clip with sound, again, any of the three, its words
        // in the teleprompter as they were said (rerecord.js).
        ...(can && isRec(c) && picked.length === 1
          ? [
              {
                label: c.asset ? 'Record again' : 'Record',
                sub: c.rr ? 'Its words, in time' : undefined,
                icon: REC_ICON[c.rec],
                items: wayRows('rec:', waysFor(c.rec)),
              },
            ]
          : []),
        ...(againIds.length
          ? [
              {
                label: 'Record it again',
                sub:
                  againIds.length > 1
                    ? `${againIds.length} clips, their words in time`
                    : 'Its words, in time',
                icon: 'webcam',
                items: wayRows('again:'),
              },
            ]
          : []),
        ...(motion
          ? [{ v: 'motion', label: 'Turn into motion design…', icon: 'wand' }]
          : []),
        ...(c.node
          ? [{ v: 'reveal', label: 'Show on canvas', icon: 'canvas' }]
          : []),
        ...(freeze
          ? [
              {
                v: 'freeze',
                label: 'Freeze frame',
                icon: 'freeze',
                kbd: '⌥F',
                disabled: freezeT == null,
              },
            ]
          : []),
        ...(can && E.isScene(c) && picked.length === 1
          ? [{ v: 'chapter', label: 'Start a chapter here', icon: 'bookmark' }]
          : []),
        ...(into
          ? [
              into.clip.split > 0
                ? {
                    v: 'nosplit-in',
                    label: 'Straight cut into it',
                    icon: 'transition',
                  }
                : {
                    v: 'jcut',
                    label: 'J cut: its sound starts early',
                    icon: 'transition',
                  },
            ]
          : []),
        ...(out
          ? [
              out.clip.split < 0
                ? {
                    v: 'nosplit-out',
                    label: 'Straight cut out of it',
                    icon: 'transition',
                  }
                : {
                    v: 'lcut',
                    label: 'L cut: its sound carries on',
                    icon: 'transition',
                  },
            ]
          : []),
        ...(rampIds.length
          ? [
              {
                label: 'Speed',
                icon: 'gauge',
                items: [
                  ...RAMPS.map(([v, label]) => ({
                    v: 'ramp:' + v,
                    label,
                    sub: RAMP_SUB[v],
                  })),
                  ...(rampIds.some((pid) => ramped(E.clipOf(e, pid)))
                    ? [{ sep: true }, { v: 'ramp:', label: 'One speed' }]
                    : []),
                ],
              },
            ]
          : []),
        ...(c.kind === 'audio' || c.kind === 'video'
          ? [
              {
                v: 'captions',
                label:
                  C.capOf(e)?.file && C.trackFor(e)?.words?.[c.asset]
                    ? 'Captions…'
                    : 'Make captions…',
                icon: 'captions',
              },
            ]
          : []),
        ...(can &&
        picked.length === 1 &&
        (c.kind === 'video' || c.kind === 'image') &&
        c.asset &&
        !c.html &&
        !c.rec
          ? [
              {
                v: 'screen',
                label: c.scr ? 'Draw it plain' : 'Screen recording look',
                icon: 'monitor',
              },
            ]
          : []),
        // A camera burned into it, as its own clip (lift.js).
        ...(can &&
        picked.length === 1 &&
        liftable(c) &&
        !c.lift &&
        !E.isFreeze(c)
          ? [{ v: 'lift', label: 'Lift the camera out', icon: 'webcam' }]
          : []),
        // An HTML scene expanded into its layers or collapsed back (its
        // twirl), and one whose layers were changed back to the scene.
        ...(can && picked.length === 1 && (canExpand(c) || tie)
          ? [
              {
                v: 'layers',
                label:
                  tie && !tie.shut ? 'Collapse layers' : 'Expand into layers',
                icon: 'layers',
                disabled: !!opening,
              },
            ]
          : []),
        ...(can && picked.length === 1 && tie && changedFold(e, tie)
          ? [{ v: 'unfold', label: 'Drop layer changes', icon: 'undo' }]
          : []),
        {
          v: 'ripple',
          label: 'Delete and close gap',
          icon: 'ripple',
          kbd: '⇧⌫',
        },
        ...(E.isScene(c) && E.attachedTo(e, picked).length
          ? [
              {
                v: 'alone',
                label: 'Delete scene only',
                icon: 'trash',
                kbd: '⌥⌫',
              },
            ]
          : []),
        { v: 'del', label: 'Delete', icon: 'trash', kbd: '⌫', danger: true },
      ],
      (v) => {
        if (v === 'split') ops.split();
        else if (v === 'dup') ops.duplicate();
        else if (v === 'group') ops.group(picked);
        else if (v === 'ungroup') ops.ungroup(picked);
        else if (String(v).startsWith('matte:'))
          ops.setMatte(picked, String(v).slice(6));
        else if (v === 'del') ops.remove(false);
        else if (v === 'ripple') ops.remove(true);
        else if (v === 'alone') ops.remove(false, true);
        else if (v === 'reveal') ops.reveal(c.node);
        else if (v === 'copymotion') ops.copyMotion(id);
        else if (String(v).startsWith('paste:'))
          ops.pasteMotion(picked, String(v).slice(6));
        else if (v === 'captions') ops.captionClip(c.id, at);
        else if (v === 'record') ops.record(id);
        else if (String(v).startsWith('rec:'))
          ops.record(id, String(v).slice(4));
        else if (String(v).startsWith('again:'))
          ops.recordWay(String(v).slice(6), { ids: againIds, point: at });
        else if (v === 'chapter') ops.addChapter(c.at);
        else if (v === 'freeze') ops.freeze(c.id, freezeT);
        else if (v === 'jcut') ops.splitCut(c.id, 'j');
        else if (v === 'lcut') ops.splitCut(out.clip.id, 'l');
        else if (v === 'nosplit-in') ops.splitCut(c.id, null);
        else if (v === 'nosplit-out') ops.splitCut(out.clip.id, null);
        else if (v === 'screen') ops.screenLook(c.id, !c.scr);
        else if (String(v).startsWith('ramp:'))
          ops.ramp(rampIds, String(v).slice(5) || null);
        else if (v === 'lift') ops.liftFind(c.id);
        else if (v === 'layers') ops.twirl(c.id);
        else if (v === 'unfold') {
          change((x) => unfoldScene(x, tie.id));
          select([tie.of]);
        }
        // Generate, on Motion, beside the inspector (the clip's Media).
        else if (v === 'motion') setMakeAsk({ id, kind: 'motion' });
      },
    );
  };

  // Lanes heard alone, by name (listening only), for ⌘K.
  const soloCmds = useMemo(
    () => [
      ...(soloed.length
        ? [
            {
              l: 'Clear solo',
              sub: 'Unsolo, hear every lane again',
              i: 'volume',
              cmd: 've:unsolo',
            },
          ]
        : []),
      ...edit.tracks
        .filter((tr) => E.HEARD.includes(tr.kind))
        .map((tr) => ({
          l: `${soloed.includes(tr.id) ? 'Unsolo' : 'Solo'} ${E.laneName(edit, tr)}`,
          sub: 'Lane, hear it alone, listen, mute the others',
          i: 'volume',
          cmd: 've:solo:' + tr.id,
        })),
    ],
    [edit.tracks, edit.clips, soloed],
  );
  // ⌘K's commands while the editor is open (Workspace.jsx CommandMenu,
  // through the canvas): read when ⌘K opens, so they're as they are now;
  // in View, those that don't change it, and Edit.
  if (commands)
    commands.current = {
      list: (view
        ? (list) => [
            ...list.filter(
              (c) => VIEW_CMDS.includes(c.cmd) || c.cmd.startsWith('ve:goch:'),
            ),
            ...(onView
              ? [
                  {
                    g: 'Video editor',
                    l: 'Edit this video',
                    i: 'clapper',
                    cmd: 've:edit',
                  },
                ]
              : []),
          ]
        : (list) => list)([
        ...[
          {
            l: playing ? 'Pause' : 'Play',
            i: playing ? 'pause' : 'play',
            k: ['Space'],
            cmd: 've:play',
          },
          {
            l: 'Go to the start',
            i: 'skip-back',
            k: ['Home'],
            cmd: 've:start',
          },
          { l: 'Go to the end', i: 'skip-fwd', k: ['End'], cmd: 've:end' },
          {
            l: 'Go to a time…',
            sub: 'Timecode, jump, seek',
            i: 'clock',
            cmd: 've:goto',
          },
          // (Full screen, ⌘K comes back from it before its menu opens.)
          ...(canFull() && E.lengthOf(edit) > 0
            ? [
                {
                  l: 'Play full screen',
                  sub: 'Fullscreen, present, watch, F',
                  i: 'maximize',
                  k: ['F'],
                  cmd: 've:full',
                },
              ]
            : []),
          {
            l: 'Split at the playhead',
            i: 'scissors',
            k: ['S'],
            cmd: 've:split',
          },
          ...(host.keepFrame
            ? [
                {
                  l: 'Save frame as picture',
                  sub: 'Screenshot, still, thumbnail',
                  i: 'camera',
                  cmd: 've:frame',
                },
              ]
            : []),
          {
            l: 'Play backwards',
            sub: 'Shuttle, rewind, reverse, J',
            i: 'skip-back',
            k: ['J'],
            cmd: 've:shuttle:-1',
          },
          {
            l: 'Play faster',
            sub: 'Shuttle, fast forward, 2×, 4×, 8×, L',
            i: 'skip-fwd',
            k: ['L'],
            cmd: 've:shuttle:1',
          },
          {
            l: 'Go to the next cut',
            sub: 'Edit point, jump',
            i: 'chev-r',
            k: ['↓'],
            cmd: 've:jump:1',
          },
          {
            l: 'Go to the cut before',
            sub: 'Edit point, jump',
            i: 'chev-l',
            k: ['↑'],
            cmd: 've:jump:-1',
          },
          ...(hostRef.current.editable !== false
            ? [
                {
                  l: 'Mark In at the playhead',
                  sub: 'In point, range, part',
                  i: 'bookmark',
                  k: ['I'],
                  cmd: 've:mark:0',
                },
                {
                  l: 'Mark Out at the playhead',
                  sub: 'Out point, range, part',
                  i: 'bookmark',
                  k: ['O'],
                  cmd: 've:mark:1',
                },
                ...(io
                  ? [
                      {
                        l: 'Cut out the part marked In to Out',
                        sub: 'Extract, remove range, delete',
                        i: 'scissors',
                        k: ['⌫'],
                        cmd: 've:cutmarked',
                      },
                      {
                        l: 'Clear In and Out',
                        i: 'x',
                        k: ['⌥', 'X'],
                        cmd: 've:clearmarks',
                      },
                    ]
                  : []),
                {
                  l: 'Trim the start to the playhead',
                  sub: 'Ripple trim, Q',
                  i: 'scissors',
                  k: ['Q'],
                  cmd: 've:trimto:start',
                },
                {
                  l: 'Trim the end to the playhead',
                  sub: 'Ripple trim, W',
                  i: 'scissors',
                  k: ['W'],
                  cmd: 've:trimto:end',
                },
              ]
            : []),
          ...(sel.length
            ? [
                {
                  l:
                    sel.length === 1
                      ? 'Delete the selected clip'
                      : `Delete ${sel.length} selected clips`,
                  i: 'trash',
                  k: ['⌫'],
                  cmd: 've:delete',
                },
                {
                  l: 'Delete and close the gap',
                  i: 'ripple',
                  k: ['⇧', '⌫'],
                  cmd: 've:ripple',
                },
                ...(E.attachedTo(edit, sel).length
                  ? [
                      {
                        l:
                          sel.filter((id) =>
                            E.isScene(E.clipOf(edit, id) || {}),
                          ).length > 1
                            ? 'Delete only the scenes'
                            : 'Delete only the scene',
                        sub: 'Keeps what plays during it',
                        i: 'trash',
                        k: ['⌥', '⌫'],
                        cmd: 've:alone',
                      },
                    ]
                  : []),
                {
                  l:
                    sel.length === 1
                      ? 'Duplicate the selected clip'
                      : `Duplicate ${sel.length} selected clips`,
                  i: 'dup',
                  k: ['⌘', 'D'],
                  cmd: 've:dup',
                },
                ...(hostRef.current.editable !== false &&
                sel.some(
                  (id) =>
                    E.clipOf(edit, id) &&
                    keyableFor(E.clipOf(edit, id)).includes('speed'),
                )
                  ? [
                      ...RAMPS.map(([v, label]) => ({
                        l: label,
                        sub: `Speed, retime, ${RAMP_SUB[v].toLowerCase()}, slow motion, fast`,
                        i: 'gauge',
                        cmd: 've:ramp:' + v,
                      })),
                      ...(sel.some(
                        (id) =>
                          E.clipOf(edit, id) && ramped(E.clipOf(edit, id)),
                      )
                        ? [
                            {
                              l: 'One speed again',
                              sub: 'Speed ramp off, steady, retime',
                              i: 'gauge',
                              cmd: 've:ramp:',
                            },
                          ]
                        : []),
                    ]
                  : []),
                // Groups (a group in a group too) and mattes (trackMattes.js).
                ...(hostRef.current.editable !== false &&
                sel.some(
                  (id) =>
                    E.clipOf(edit, id) && E.clipOf(edit, id).kind !== 'audio',
                )
                  ? [
                      {
                        l:
                          sel.length === 1
                            ? 'Group the selected clip'
                            : `Group ${sel.length} selected clips`,
                        sub: 'Layers, nest, a group in a group',
                        i: 'group',
                        k: ['⌘', 'G'],
                        cmd: 've:group',
                      },
                      ...(sel.some(
                        (id) =>
                          E.clipOf(edit, id)?.kind === 'group' ||
                          E.clipOf(edit, id)?.grp,
                      )
                        ? [
                            {
                              l: 'Ungroup',
                              sub: 'A level, layers',
                              i: 'unlink',
                              k: ['⇧', '⌘', 'G'],
                              cmd: 've:ungroup',
                            },
                          ]
                        : []),
                      ...[...MATTES, ['', 'None']].map(([v, label]) => ({
                        l: `Matte: ${label}`,
                        sub: 'Track matte, seen through the lane above, inside words, mask',
                        i: 'layer-mask',
                        cmd: 've:matte:' + v,
                      })),
                      {
                        l: 'Invert the matte',
                        sub: 'Track matte, inverted, outside',
                        i: 'layer-mask',
                        cmd: 've:matte:inv',
                      },
                    ]
                  : []),
                ...(sel.length === 1 && copyMotion(E.clipOf(edit, sel[0]))
                  ? [
                      {
                        l: 'Copy motion',
                        sub: 'Animations, keyframes, copy properties',
                        i: 'copy',
                        k: ['⌥', '⌘', 'C'],
                        cmd: 've:motion:copy',
                      },
                    ]
                  : []),
                ...(copied &&
                hostRef.current.editable !== false &&
                sel.some((id) => canMove(E.clipOf(edit, id)))
                  ? [
                      {
                        l: 'Paste motion',
                        sub: 'Animations, keyframes, paste properties, paste attributes',
                        i: 'paste',
                        k: ['⌥', '⌘', 'V'],
                        cmd: 've:motion:all',
                      },
                      ...(motionParts(copied).anims && motionParts(copied).keys
                        ? [
                            {
                              l: 'Paste animations only',
                              sub: 'Motion, ins, outs, loops',
                              i: 'paste',
                              cmd: 've:motion:anims',
                            },
                            {
                              l: 'Paste keyframes only',
                              sub: 'Motion, keys',
                              i: 'paste',
                              cmd: 've:motion:keys',
                            },
                          ]
                        : []),
                    ]
                  : []),
              ]
            : []),
          { l: 'Select all clips', i: 'layers', k: ['⌘', 'A'], cmd: 've:all' },
          { l: 'Undo', i: 'undo', k: ['⌘', 'Z'], cmd: 've:undo' },
          { l: 'Redo', i: 'redo', k: ['⇧', '⌘', 'Z'], cmd: 've:redo' },
          ...Object.entries(E.TEXT_STYLES).map(([key, st]) => ({
            l: `Add words: ${st.label}`,
            sub: 'Text, title, caption, lower third',
            i: 'type',
            cmd: 've:text:' + key,
          })),
          ...INSERTS.filter((it) => !it.trans && it.group !== 'text').map(
            (it) => ({
              l: `Insert ${INSERT_WORD[it.group]}: ${it.label}`,
              sub: INSERT_SUB[it.group],
              i: INSERT_ICON[it.group],
              cmd: 've:ins:' + it.id,
            }),
          ),
          ...TRANSITIONS.map(([v, label]) => ({
            l: `${label} between every scene`,
            sub: 'Transition, all cuts',
            i: 'transition',
            cmd: 've:trans:' + v,
          })),
          {
            l: 'Cuts between every scene',
            sub: 'Transition, none, remove',
            i: 'transition',
            cmd: 've:trans:',
          },
          ...E.RATIOS.map(([v, label]) => ({
            l: `Shape: ${v} ${label}`,
            sub: 'Aspect ratio, frame, size',
            i: 'frame',
            cmd: 've:shape:' + v,
          })),
          ...E.RATIOS.filter(([v]) => v !== edit.ratio).map(([v, label]) => ({
            l: `Make a copy in ${v} ${label}`,
            sub: 'Aspect ratio, duplicate, keep both',
            i: 'frame',
            cmd: 've:shapecopy:' + v,
          })),
          ...(hostRef.current.captions
            ? [
                {
                  l: C.capOf(edit)?.file ? 'Captions…' : 'Make captions…',
                  sub: 'Subtitles, transcribe, speech to text, voiceover, priced',
                  i: 'captions',
                  cmd: 've:cap:open',
                },
                ...(C.capOf(edit)?.file
                  ? [
                      {
                        l: C.capOf(edit).on ? 'Hide captions' : 'Show captions',
                        sub: 'Captions on or off, subtitles',
                        i: C.capOf(edit).on ? 'eye-off' : 'eye',
                        cmd: 've:cap:toggle',
                      },
                      {
                        l: 'Edit captions',
                        sub: 'Caption words, timing, look',
                        i: 'type',
                        cmd: 've:cap:edit',
                      },
                      ...Object.entries(C.CAP_PRESETS).map(([key, p]) => ({
                        l: `Caption look: ${p.label}`,
                        sub: 'Captions, subtitles, style',
                        i: 'captions',
                        cmd: 've:cap:look:' + key,
                      })),
                      {
                        l: 'Download captions (SRT)',
                        sub: 'Subtitles file, YouTube',
                        i: 'download',
                        cmd: 've:cap:srt',
                      },
                      {
                        l: 'Download captions (WebVTT)',
                        sub: 'Subtitles file, VTT',
                        i: 'download',
                        cmd: 've:cap:vtt',
                      },
                    ]
                  : []),
              ]
            : []),
          ...(hostRef.current.editable !== false
            ? [
                {
                  l: 'Remove pauses…',
                  sub: 'Tighten, silences, dead air, gaps, jump cuts',
                  i: 'scissors',
                  cmd: 've:tight:pauses',
                },
                {
                  l: 'Remove filler words…',
                  sub: 'Tighten, um, uh, like, you know, stutters, repeats',
                  i: 'scissors',
                  cmd: 've:tight:fillers',
                },
              ]
            : []),
          ...(hostRef.current.editable !== false
            ? [
                {
                  l: 'Add a marker at the playhead',
                  sub: 'Marker, note, flag, to-do, comment for yourself',
                  i: 'flag',
                  k: ['M'],
                  cmd: 've:marker',
                },
                {
                  l: 'Freeze frame at the playhead',
                  sub: 'Hold, still, frame hold, pause the picture',
                  i: 'freeze',
                  k: ['⌥', 'F'],
                  cmd: 've:freeze',
                },
                {
                  l: tool === 'slip' ? 'Back to the Select tool' : 'Slip tool',
                  sub: 'Slip, change which part of the clip plays, Y',
                  i: 'slip',
                  k: ['Y'],
                  cmd: tool === 'slip' ? 've:tool:select' : 've:tool:slip',
                },
                {
                  l: tool === 'roll' ? 'Back to the Select tool' : 'Roll tool',
                  sub: 'Roll edit, move a cut between two clips, T',
                  i: 'roll',
                  k: ['T'],
                  cmd: tool === 'roll' ? 've:tool:select' : 've:tool:roll',
                },
                {
                  l: 'Add a chapter at the playhead',
                  sub: 'Chapters, sections, YouTube, hook, sponsor, how-to, outro',
                  i: 'bookmark',
                  k: ['⇧', 'M'],
                  cmd: 've:chapter',
                },
              ]
            : []),
          ...(edit.markers?.length
            ? [
                {
                  l: 'Go to the next marker',
                  sub: 'Marker, jump',
                  i: 'flag',
                  k: ["'"],
                  cmd: 've:mknext:1',
                },
                {
                  l: 'Go to the marker before',
                  sub: 'Marker, jump',
                  i: 'flag',
                  k: [';'],
                  cmd: 've:mknext:-1',
                },
                ...MK.markersOf(edit).map((m) => ({
                  l: `Go to marker: ${MK.markerName(m)}`,
                  sub: `Go to marker…, ${E.timecode(m.at, edit.fps || 30)}`,
                  i: 'flag',
                  cmd: 've:gomk:' + m.id,
                })),
              ]
            : []),
          ...(edit.chapters?.length
            ? [
                {
                  l: 'Copy chapters for YouTube',
                  sub: 'Chapters, description, timestamps',
                  i: 'copy',
                  cmd: 've:chapters:copy',
                },
                {
                  l: 'Zoom to the chapter at the playhead',
                  sub: 'Chapters, timeline, focus, fill the view',
                  i: 'zoom-in',
                  k: ['Z'],
                  cmd: 've:zoomch',
                },
                ...CH.chaptersOf(edit).map((c) => ({
                  l: `Go to ${CH.chapterName(c)}`,
                  sub: `Chapter ${c.n}, ${CH.youtubeTime(c.at)}`,
                  i: 'bookmark',
                  cmd: 've:goch:' + c.id,
                })),
              ]
            : []),
          { l: 'See the whole edit', i: 'fit', k: ['⇧', 'Z'], cmd: 've:fit' },
          // The lanes' size and folds, in this browser (laneView.js).
          ...Object.entries(SIZE_NAMES)
            .filter(([v]) => v !== laneSize())
            .map(([v, label]) => ({
              l: `Lanes: ${label}`,
              sub: 'Lane size, track height, compact, taller',
              i: 'pad-v',
              cmd: 've:lanes:' + v,
            })),
          ...(foldable(edit).length
            ? [
                {
                  l: 'Fold lanes of a kind',
                  sub: 'Collapse cameras, B-roll, text, sound lanes',
                  i: 'chev-r',
                  cmd: 've:fold',
                },
              ]
            : []),
          ...(foldedIn(host.node).length
            ? [
                {
                  l: 'Unfold every lane',
                  sub: 'Expand folded lanes',
                  i: 'chev-d',
                  cmd: 've:unfold',
                },
              ]
            : []),
          {
            l: snap ? 'Turn snapping off' : 'Turn snapping on',
            i: 'magnet',
            k: ['N'],
            cmd: 've:snap',
          },
          ...(hostRef.current.editable !== false
            ? [
                {
                  l: autoKey
                    ? 'Turn auto-keyframing off'
                    : 'Turn auto-keyframing on',
                  sub: 'Keyframes, animate, record changes',
                  i: 'diamond',
                  k: ['⇧', 'K'],
                  cmd: 've:autokey',
                },
              ]
            : []),
          {
            l: loop ? 'Stop looping' : io ? 'Loop In to Out' : 'Loop playback',
            i: 'loop',
            k: ['⌘', 'L'],
            cmd: 've:loop',
          },
          ...soloCmds,
          {
            l: 'Export…',
            sub: 'MP4, download, save to canvas, render',
            i: 'download',
            cmd: 've:export',
          },
          {
            l: 'Export as a WebM…',
            sub: 'VP9, see-through, website video',
            i: 'download',
            cmd: 've:export:webm',
          },
          {
            l: 'Export as a GIF…',
            sub: 'Animated GIF, loops, no sound',
            i: 'download',
            cmd: 've:export:gif',
          },
          {
            l: 'Export as a Lottie…',
            sub: 'Lottie JSON, animation for apps and websites',
            i: 'download',
            cmd: 've:export:lottie',
          },
          { l: 'Close the video editor', i: 'x', cmd: 've:close' },
        ].map((c) => ({ g: 'Video editor', ...c })),
      ]),
      run: (key) => {
        const [, what, arg, more] = key.split(':');
        if (what === 'cap') {
          if (arg === 'open') ops.openCaptions();
          else if (arg === 'toggle') ops.capSet((c) => ({ ...c, on: !c.on }));
          else if (arg === 'edit') setSel(['cap']);
          else if (arg === 'look')
            ops.capSet((c) => ({ ...C.withPreset(c, more), on: true }));
          else if (arg === 'srt' || arg === 'vtt') ops.download(arg);
          return;
        }
        if (what === 'tight') return ops.openTighten({ op: arg });
        if (what === 'chapter') return ops.addChapter();
        if (what === 'marker') return ops.addMarker();
        if (what === 'freeze') return ops.freeze();
        if (what === 'tool') return setTool(arg);
        if (what === 'mknext') return ops.jumpMarker(+arg);
        if (what === 'gomk') {
          const m = editRef.current.markers?.find((x) => x.id === arg);
          if (!m) return;
          seek(m.at);
          tlReveal.current?.(m.at);
          return setSel(['mk:' + m.id]);
        }
        if (what === 'chapters') return ops.copyChapters();
        if (what === 'zoomch') return ops.zoomChapter();
        if (what === 'goch') {
          const c = editRef.current.chapters?.find((x) => x.id === arg);
          return c && seek(c.at);
        }
        if (what === 'edit') return toEdit();
        if (what === 'lanes') return setLaneSize(arg);
        if (what === 'fold')
          return setFolded(host.node, [
            ...foldedIn(host.node),
            ...foldable(editRef.current),
          ]);
        if (what === 'unfold') return setFolded(host.node, []);
        if (what === 'shuttle') return player.shuttle(+arg);
        if (what === 'full') return fullRef.current?.();
        if (what === 'solo') return ops.solo(arg);
        if (what === 'unsolo') return ops.unsolo();
        if (what === 'jump') return ops.jump(+arg, false);
        if (what === 'mark') return ops.mark(+arg, clock.get());
        if (what === 'clearmarks') return ops.clearMarks();
        if (what === 'cutmarked') return ops.cutMarked();
        if (what === 'trimto') return ops.trimTo(arg);
        if (what === 'motion')
          return arg === 'copy'
            ? ops.copyMotion()
            : ops.pasteMotion(selRef.current, arg);
        if (what === 'ramp')
          return ops.ramp(
            selRef.current.filter(
              (id) =>
                E.clipOf(editRef.current, id) &&
                keyableFor(E.clipOf(editRef.current, id)).includes('speed'),
            ),
            arg || null,
          );
        if (what === 'play') player.toggle();
        else if (what === 'start') seek(0);
        else if (what === 'end') seek(E.lengthOf(editRef.current));
        // The time under the picture, opened to type one.
        else if (what === 'goto')
          requestAnimationFrame(() =>
            document.querySelector('.ve-time .ve-tfield')?.click(),
          );
        else if (what === 'split') ops.split();
        else if (what === 'frame') saveFrame();
        else if (what === 'delete') ops.remove(false);
        else if (what === 'ripple') ops.remove(true);
        else if (what === 'alone') ops.remove(false, true);
        else if (what === 'dup') ops.duplicate();
        else if (what === 'group') ops.group();
        else if (what === 'ungroup') ops.ungroup();
        else if (what === 'matte') ops.setMatte(selRef.current, arg);
        else if (what === 'all') setSel(E.pickable(editRef.current));
        else if (what === 'undo') step(true);
        else if (what === 'redo') step(false);
        else if (what === 'text')
          ops.addAtPlayhead({
            kind: 'text',
            text: E.TEXT_STYLES[arg]?.sample || 'Title',
            style: arg,
          });
        else if (what === 'ins') {
          const it = INSERT_BY_ID[arg];
          if (it?.pen) ops.setPen({ stroke: it.set.stroke, sw: it.set.sw });
          else if (it)
            ops.insert(itemOf(it, { frame: E.frameOf(editRef.current.ratio) }));
        } else if (what === 'trans')
          ops.transitionMany(
            E.cutsOf(editRef.current).map((c) => c.clip.id),
            arg || null,
          );
        // (A shape has a colon of its own.)
        else if (what === 'shape') ops.setRatio(`${arg}:${more}`);
        else if (what === 'shapecopy') ops.shapeCopy(`${arg}:${more}`);
        else if (what === 'fit') fitView();
        else if (what === 'snap') setSnap((v) => !v);
        else if (what === 'autokey') setAutoKey((v) => !v);
        else if (what === 'loop') setLoop((v) => !v);
        else if (what === 'export')
          requestAnimationFrame(() => {
            document.querySelector('.ve .ve-export')?.click();
            // With its format picked (the Export menu's own buttons).
            const label = { webm: 'WebM', gif: 'GIF', lottie: 'Lottie' }[arg];
            if (label)
              requestAnimationFrame(() =>
                [...document.querySelectorAll('.ve-exp-format button')]
                  .find((b) => b.textContent === label)
                  ?.click(),
              );
          });
        else if (what === 'close') close();
      },
    };
  useEffect(() => () => commands && (commands.current = null), [commands]);

  const h = hist.current;
  const bytes = saveState === 'big' ? E.editBytes(edit) : 0;
  if (view) {
    // The story's scenes (not what plays over them), as its node says.
    const scenes = edit.clips.filter(
      (c) => (c.kind === 'video' || c.kind === 'image') && !c.ov,
    ).length;
    const len = E.lengthOf(edit);
    return (
      <div
        className="scrim on lv-lightbox dz ve ve-view"
        role="dialog"
        aria-modal="true"
        aria-label={name || 'Video edit'}
        hidden={!active || away}
      >
        <div className="lv-lb-bar">
          <span className="lv-lb-title">
            <b className="lv-ellipsis">{name || 'Video edit'}</b>
            <small>
              Video edit ·{' '}
              {scenes
                ? `${scenes} ${scenes === 1 ? 'scene' : 'scenes'}`
                : `${edit.clips.length} ${edit.clips.length === 1 ? 'clip' : 'clips'}`}{' '}
              · {E.lengthLabel(len)}
              {edit.chapters?.length > 1
                ? ` · ${CH.chaptersOf(edit).length} chapters`
                : ''}{' '}
              · {edit.ratio}
            </small>
          </span>
          {modes}
          <ExportMenu
            edit={edit}
            store={store}
            host={host}
            name={name}
            player={player}
            takes={media.takes}
            part={E.ioPart(io, E.lengthOf(edit))}
            setLoud={(v) =>
              ops.change((e) => ({
                ...e,
                loud: v === LOUD_DEFAULT ? undefined : v,
              }))
            }
          />
          <button
            type="button"
            className="icon-btn"
            aria-label="Close full view"
            data-tip="Close"
            data-key="esc"
            onClick={close}
          >
            <Icon name="x" />
          </button>
        </div>
        <div className="lv-lb-body">
          <div className="lv-lb-media ve-view-media">
            <Stage
              view
              edit={shown}
              player={player}
              saveFrame={host.keepFrame ? saveFrame : null}
              framing={framing}
              sel={NO_SEL}
              ops={ops}
              clock={clock}
              playing={playing}
              rate={rate}
              store={store}
              tick={tick}
              loop={loop}
              setLoop={setLoop}
              cues={cues}
              nameOf={nameOf}
              over={null}
              marks={null}
              solo={soloed.length}
              fullRef={fullRef}
            />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div
      className="scrim on lv-editor dz ve"
      role="dialog"
      aria-modal="true"
      aria-label="Video editor"
      hidden={!active || away}
    >
      <Hold on={!!recFor}>
        <div className="lv-ed-bar dz-bar">
          <FilMenu
            onClose={close}
            menus={() => [
              {
                label: 'Edit',
                items: [
                  {
                    v: 'undo',
                    label: 'Undo',
                    kbd: '⌘Z',
                    disabled: !h.past.length,
                  },
                  {
                    v: 'redo',
                    label: 'Redo',
                    kbd: '⇧⌘Z',
                    disabled: !h.future.length,
                  },
                  { sep: true },
                  { v: 'split', label: 'Split at playhead', kbd: 'S' },
                  {
                    v: 'dup',
                    label: 'Duplicate',
                    kbd: '⌘D',
                    disabled: !sel.length,
                  },
                  { v: 'all', label: 'Select all', kbd: '⌘A' },
                  ...(host.editable !== false
                    ? [
                        { sep: true },
                        { v: 'pauses', label: 'Remove pauses…' },
                        { v: 'fillers', label: 'Remove filler words…' },
                      ]
                    : []),
                ],
                run: (v) =>
                  v === 'undo'
                    ? step(true)
                    : v === 'redo'
                      ? step(false)
                      : v === 'split'
                        ? ops.split()
                        : v === 'dup'
                          ? ops.duplicate()
                          : v === 'pauses' || v === 'fillers'
                            ? ops.openTighten({ op: v })
                            : setSel(E.pickable(editRef.current)),
              },
            ]}
          />
          <EditorTitle
            name={name || 'Video edit'}
            onRename={host.rename}
            sub={
              saveState === 'big'
                ? `Too long to keep (${Math.round(bytes / 100) / 10} of ${E.MAX_BYTES / 1000} KB): remove some clips`
                : saveState === 'failed'
                  ? 'Couldn’t save · will try again'
                  : changedBy
                    ? changedBy.text
                    : saveState === 'saving' || saveState === 'moved'
                      ? 'Saving…'
                      : host.newer
                        ? 'Video editor · to look at'
                        : 'Video editor · saves as you go'
            }
          />
          <button
            type="button"
            className="icon-btn"
            aria-label="Undo"
            data-tip="Undo"
            data-key="⌘Z"
            disabled={!h.past.length}
            onClick={() => step(true)}
          >
            <Icon name="undo" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Redo"
            data-tip="Redo"
            data-key="⇧⌘Z"
            disabled={!h.future.length}
            onClick={() => step(false)}
          >
            <Icon name="redo" />
          </button>
          <span className="sp" />
          {agentFresh && (
            <span className="ve-newer ve-agent-undo">
              {agentChange.who || 'An agent'} changed this{' '}
              {sinceWords(agentChange.at)}
              <button
                type="button"
                className="btn btn-sm"
                disabled={undoingAgent}
                onClick={undoAgent}
              >
                Undo
              </button>
            </span>
          )}
          {host.newer && (
            <span className="ve-newer">
              Changed in a newer version of Fil
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => window.location.reload()}
              >
                Reload
              </button>
            </span>
          )}
          <button
            type="button"
            className={'btn btn-sm ve-left-btn' + (leftSheet ? ' on' : '')}
            aria-pressed={leftSheet}
            aria-label="Media, Insert and Captions"
            onClick={() => {
              setSheet(false);
              setLeftSheet((v) => !v);
            }}
          >
            <Icon name="image" />
            <span className="ve-btn-label">Media</span>
          </button>
          {agent.on && (
            <button
              type="button"
              className={'btn btn-sm ve-agent-btn' + (sheet ? ' on' : '')}
              aria-pressed={sheet}
              aria-label="Agent"
              onClick={() => {
                setRightTab('agent');
                setLeftSheet(false);
                setSheet((v) => !v);
              }}
            >
              <Icon name="wand" />
              <span className="ve-btn-label">Agent</span>
            </button>
          )}
          {modes}
          {host.editable !== false && (
            <TightenButton
              edit={shown}
              store={store}
              ops={ops}
              host={host}
              capRun={capRun}
              ask={tightAsk}
            />
          )}
          {(host.captions || C.capOf(edit)?.file) && (
            <CaptionsButton
              edit={shown}
              run={capRun}
              ops={ops}
              can={!!host.captions?.can}
              store={store}
            />
          )}
          <ExportMenu
            edit={edit}
            store={store}
            host={host}
            name={name}
            player={player}
            takes={media.takes}
            part={E.ioPart(io, E.lengthOf(edit))}
            setLoud={(v) =>
              ops.change((e) => ({
                ...e,
                loud: v === LOUD_DEFAULT ? undefined : v,
              }))
            }
          />
          <button
            type="button"
            className="icon-btn lv-ed-close"
            aria-label="Close"
            data-tip="Close"
            onClick={close}
          >
            <Icon name="x" />
          </button>
        </div>
        <div
          className={
            've-body' +
            (sheet ? ' has-sheet' : '') +
            (leftSheet ? ' has-left' : '')
          }
          style={{ '--tl-h': `${tlH}px` }}
        >
          <MediaPanel
            library={host.library || []}
            edit={shown}
            ops={ops}
            tab={leftTab}
            setTab={setLeftTab}
            captions={{
              cues,
              clock,
              playing,
              run: capRun,
              can: host.editable !== false,
              canMake: !!host.captions?.can,
              nameOf,
              lost: !!capFile && capLost === capFile && !C.getTrack(capFile),
              retry: () => setCapTry((n) => n + 1),
              store,
            }}
            pen={pen}
            upload={
              host.upload ? { send: ops.upload, max: host.fileMax } : null
            }
            onClose={() => setLeftSheet(false)}
          />
          <Stage
            edit={shown}
            player={player}
            saveFrame={host.keepFrame ? saveFrame : null}
            framing={framing}
            sel={sel}
            ops={ops}
            clock={clock}
            playing={playing}
            rate={rate}
            store={store}
            tick={tick}
            loop={loop}
            setLoop={setLoop}
            cues={cues}
            pen={pen}
            pathPen={
              pathPen && sel.length === 1 && sel[0] === pathPen ? pathPen : null
            }
            nameOf={nameOf}
            clipMenu={clipMenu}
            autoKey={autoKey && host.editable !== false}
            over={null}
            lifting={lifting}
            solo={soloed.length}
            setLoud={host.editable !== false ? ops.loudness : null}
            fullRef={fullRef}
            peek={peek}
          />
          <aside
            className={'dz-right ve-insp' + (asking ? ' is-agent' : '')}
            aria-label={asking ? 'Agent' : 'Inspector'}
          >
            {agent.on && (
              <div
                className="dz-tabs dz-rtabs ve-rtabs"
                role="tablist"
                aria-label="Panel"
              >
                {[
                  ['inspector', 'Inspector'],
                  ...(agent.on ? [['agent', 'Agent']] : []),
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={rightTab === id}
                    onClick={() => setRightTab(id)}
                  >
                    {label}
                    {id === 'agent' && agent.waiting && (
                      <span className="spin" />
                    )}
                  </button>
                ))}
                <button
                  type="button"
                  className="icon-btn ve-sheet-x"
                  aria-label="Close the panel"
                  onClick={() => setSheet(false)}
                >
                  <Icon name="x" />
                </button>
              </div>
            )}
            {!asking && (
              <TranslateNote
                told={host.translated}
                onSeen={host.seenTranslated}
              />
            )}
            {!asking && (
              <MissingFonts
                names={missingFonts}
                onReplace={
                  host.editable
                    ? (from, to) =>
                        ops.change((e) => E.replaceFont(e, from, to))
                    : undefined
                }
              />
            )}
            {asking ? (
              // The agent failing to draw leaves the editor working.
              <Boundary
                name="the video agent"
                fallback={(error) => (
                  <PartTrouble what="The agent" error={error} />
                )}
              >
                <AgentTab
                  agent={agent}
                  host={host}
                  edit={edit}
                  hist={h}
                  step={step}
                  sel={sel}
                  clock={clock}
                  nameOf={nameOf}
                  onPick={select}
                  media={media}
                />
              </Boundary>
            ) : MK.markerOfSel(sel) && stillIn(shown, sel[0]) ? (
              <MarkerInspector
                edit={shown}
                id={MK.markerOfSel(sel)}
                ops={ops}
                clock={clock}
                can={host.editable !== false}
                textRef={textRef}
              />
            ) : CH.chapterOfSel(sel) && stillIn(shown, sel[0]) ? (
              <ChapterInspector
                edit={shown}
                id={CH.chapterOfSel(sel)}
                ops={ops}
                clock={clock}
                can={host.editable !== false}
                textRef={textRef}
              />
            ) : capSelected(sel) && C.capOf(shown) ? (
              <CaptionInspector
                edit={shown}
                sel={sel}
                cues={cues}
                ops={ops}
                clock={clock}
                can={!!host.editable}
                textRef={textRef}
              />
            ) : (
              <VideoInspector
                edit={shown}
                sel={sel}
                ops={ops}
                clock={clock}
                nameOf={nameOf}
                textRef={textRef}
                cues={cues}
                capRun={capRun}
                media={media}
                mix={mix}
                autoKey={autoKey}
                pathPen={pathPen}
                lifting={lifting}
              />
            )}
          </aside>
          <div className="ve-tl-wrap" ref={tlRef}>
            <Timeline
              edit={shown}
              sel={sel}
              ops={ops}
              clock={clock}
              playing={playing}
              pps={pps}
              setPps={zoom}
              snap={snap}
              setSnap={setSnap}
              autoKey={autoKey && host.editable !== false}
              setAutoKey={host.editable !== false ? setAutoKey : null}
              store={store}
              nameOf={nameOf}
              tick={tick}
              height={tlH}
              onResize={resize}
              cues={cues}
              capCan={!!host.editable}
              can={host.editable !== false}
              cutRange={cutRange}
              cutBands={cutBands}
              clipMenu={clipMenu}
              spaceMenu={spaceMenu}
              mix={mix}
              io={io}
              loop={loop}
              setLoop={setLoop}
              zoomer={tlZoom}
              revealer={tlReveal}
              solo={soloed}
              marks={null}
              tool={tool}
              setTool={host.editable !== false ? setTool : null}
              node={host.node}
              fitter={tlFit}
              settler={tlSettle}
              onWidth={onTlWidth}
            />
          </div>
        </div>
      </Hold>
      {recFor && E.clipOf(edit, recFor) && (
        <TimedScript.Provider value={recTimed}>
          {E.clipOf(edit, recFor).rec === 'mic' ? (
            <MicRecorder
              key={recClip.rr?.group || recFor}
              inEdit
              parts={recParts}
              voice={recVoice}
              canClean={!!recVoice}
              name={
                (E.clipOf(edit, recFor).rr?.name ||
                  nameOf(E.clipOf(edit, recFor))) +
                (recClip.rr?.line ? ` · line ${recClip.rr.line}` : '')
              }
              max={host.fileMax}
              match={recMatch}
              clip={recClip}
              mix={mix}
              countIn={recCountIn}
              onTake={(file, o) =>
                ops.take(
                  recFor,
                  { file, len: o.len, name: file.name },
                  {
                    whole: true,
                    progress: o.progress,
                    match: o.match,
                    clean: !!o.clean,
                    trim: !!o.trim,
                    stay: !!o.stay,
                    quiet: !!o.quiet,
                    said: o.said,
                    fit: o.fit,
                    room: o.room,
                    rest: o.rest,
                  },
                )
              }
              onClose={() => setRecFor(null)}
            />
          ) : (
            <Recorder
              key={
                recClip.rr?.group ||
                (recParts?.lane ? `lane-${recParts.lane}` : recFor)
              }
              parts={recParts}
              voice={recVoice}
              clip={E.clipOf(edit, recFor)}
              edit={edit}
              mix={mix}
              max={host.fileMax}
              onShape={(v) =>
                ops.patch(
                  recFor,
                  camLayoutOf(
                    E.clipOf(editRef.current, recFor),
                    v,
                    E.frameOf(edit.ratio),
                  ),
                )
              }
              match={recMatch}
              eyes={recEyes}
              lips={recLips}
              countIn={recCountIn}
              original={recOriginal}
              onTake={(take, o) => ops.take(recFor, take, o)}
              onLookAll={(ids, look) => change((e) => withLook(e, ids, look))}
              lookBacks={recBacks}
              onAway={setAway}
              onClose={() => (setRecFor(null), setAway(false))}
            />
          )}
        </TimedScript.Provider>
      )}
    </div>
  );
}
