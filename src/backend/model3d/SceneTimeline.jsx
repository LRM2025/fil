import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon, useUI } from '../ui.jsx';
import { Num } from './controls.jsx';
import { curveFrom, curveString, isCurve } from './curves.js';
import { CurvePop } from './CurveEditor.jsx';
import { lookOf } from './look.js';
import { byId, displayName, idStart } from './scene.js';
import {
  camerasOf,
  findCamera,
  FRAMES,
  ratioOf,
  verticalAngle,
  VIEW_LENS,
} from './shots.js';
import {
  createTimeline,
  findTimeline,
  hasKeys,
  lookAt,
  MAIN,
  nextTimelineId,
  PROPS,
  timelineOf,
  timelinesOf,
  trackId,
  typeOf,
  valueAt,
} from './timeline.js';
import { shownValue, timelineKeyOps } from './timelineKeys.js';
import { TEXT_STYLES, textAnimLength, textsOf } from './textKinds.js';
import { VIDEO_MODES, videosOf } from './videoKinds.js';
import { PARTICLE_MODES, particlesOf } from './particleKinds.js';
import { PRESETS } from './timelinePresets.js';
import TimelineGraph from './TimelineGraph.jsx';

/* The Timeline's Scene (timeline.js, as Spline's timeline): the whole
   scene's keys under the view, a row for each part keyed (its position,
   rotation, scale, colour, opacity, glow and whether it shows), the
   camera (cut to the scene's cameras, or moved between views), each
   light and the look; played, scrubbed and looped here as its page will
   play it. While it's open every change to a part (dragged, typed in the
   Part tab, recoloured, hidden) and to the lights and look in the Scene
   tab is a key at the playhead (keyOps), and every other change is made
   to the scene as it is without the timeline (atBase), so what's saved
   is the scene itself and the timeline over it. A scene has several
   timelines (its first plays as it opens; the others when an interaction
   plays them): the menu at the left shows one, adds one, and Settings
   renames, copies or deletes it. The character's motions are blocks on a
   row of their own, each a motion playing from its time (Key › Motion),
   dragged to move, its end dragged to play longer; so are a text's
   animations, in or out (Key › Text), as long as each takes.

   Editing many keys: a click picks one (⇧ or ⌘ adds), a box dragged over
   empty lanes picks those inside, a part's summary key picks its keys
   there; dragged, they move together, snapping to keys, markers and the
   playhead (⌘ places freely); the bar over the ruler stretches them.
   ⌘C copies them, ⌘V pastes them at the playhead (onto the part picked,
   when they're one part's). ⌘ and the wheel zoom about the pointer; the
   wheel sideways scrolls. Markers (M) name times on the ruler. Graph
   draws a property's values over time (TimelineGraph.jsx); Presets put a
   whole movement on the part picked (timelinePresets.js). */

const EASE_LABELS = {
  inout: 'Ease in-out',
  in: 'Ease in',
  out: 'Ease out',
  linear: 'Linear',
  step: 'Hold',
  custom: 'Custom curve…',
};
const PART_ICON = {
  position: 'move3d',
  rotation: 'rotate3d',
  scale: 'crop',
  color: 'palette',
  opacity: 'droplet',
  glow: 'sparkle',
  visible: 'eye',
};
const LIGHT_PROPS = Object.keys(PROPS.light);
const fmt = (t) => `${(Number.isFinite(t) ? t : 0).toFixed(2)} s`;
const MOTION_ROW = trackId('motion', 'scene', 'clip');
// Keys copied (⌘C), kept while the page is open: pasted at the playhead
// of any timeline, onto the part picked when they're one part's.
let copied = null;
/** Parts copied since (ModelEditor.jsx): ⌘V pastes those, not the keys. */
export const forgetCopiedKeys = () => {
  copied = null;
};
// How near (pixels) a dragged key snaps; ruler steps, the first with its
// labels this far apart.
const SNAP_PX = 7;
const STEPS = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
const LABEL_PX = 44;
const SNAP_PREF = 'fil.sceneTimeline.snap';
const near = (a, b) => Math.abs(a - b) < 1e-3;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const graphable = (prop) => typeOf(prop) === 'v3' || typeOf(prop) === 'n';
/** Keys `a` and `b` ([{ id, t }]) together, each once. */
const merged = (a, b) =>
  b.reduce(
    (out, p) =>
      out.some((q) => q.id === p.id && near(q.t, p.t)) ? out : [...out, p],
    a,
  );
/** Of times `targets`, the one nearest any of `times` within `tol`:
    [how far to it, it], else null. */
function snapOf(times, targets, tol) {
  let best = null;
  for (const c of times)
    for (const s of targets)
      if (
        Math.abs(s - c) <= tol &&
        (!best || Math.abs(s - c) < Math.abs(best[0]))
      )
        best = [s - c, s];
  return best;
}
const readSnap = () => {
  try {
    return localStorage.getItem(SNAP_PREF) !== '0';
  } catch {
    return true;
  }
};
/** The character's name: the top part holding its skin, else "Motion". */
function characterOf(root) {
  let skin = null;
  root?.traverse((o) => (skin ||= o.isSkinnedMesh ? o : null));
  let top = null;
  for (let o = skin; o && o !== root; o = o.parent)
    if (o.userData?.fid) top = o;
  return top ? displayName(top) : 'Motion';
}

export default function SceneTimeline({
  root,
  rev,
  view,
  locked,
  picked,
  through,
  clips,
  run,
  size,
  onClip,
  onClose,
  onSelect,
  onShot,
  onRender,
  ask,
  api,
}) {
  const { openMenu } = useUI();
  const lanes = useRef(null);
  // The timeline shown: its first, or one picked in the menu.
  const [tlId, setTlId] = useState(MAIN);
  const all = useMemo(() => timelinesOf(root), [root, rev]);
  const shownId = all.some((t) => t.id === tlId) ? tlId : MAIN;
  const tl = useMemo(() => timelineOf(root, shownId), [root, rev, shownId]);
  const [renaming, setRenaming] = useState(false);
  // Every change goes to the timeline shown.
  const put = (ops, label) =>
    run(
      ops.map((o) => ({ ...o, tl: shownId })),
      label,
    );
  const clipsRef = useRef(clips);
  clipsRef.current = clips;
  const length = tl?.length || 4;
  const loop = tl?.loop !== false;
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [follow, setFollow] = useState(true);
  // The keys picked ([{ id: a track's, t }]), and how a drag shows them:
  // { keys, by, scale, pivot } moved and stretched, { blk, len } a block's
  // end, { mark, to } a marker; with snapAt, the time it snapped to.
  const [sel, setSel] = useState([]);
  const [drag, setDrag] = useState(null);
  const [box, setBox] = useState(null);
  const [folded, setFolded] = useState(() => new Set());
  const [curveAt, setCurveAt] = useState(null);
  const closeCurve = useCallback(() => setCurveAt(null), []);
  // Zoomed in: the seconds shown ({ from, span }), else all of it.
  const [win, setWin] = useState(null);
  const [snap, setSnapState] = useState(readSnap);
  const setSnap = (on) => {
    setSnapState(on);
    try {
      localStorage.setItem(SNAP_PREF, on ? '1' : '0');
    } catch {
      /* Not kept: on again next time. */
    }
  };
  const [graph, setGraph] = useState(false);
  const [graphRow, setGraphRow] = useState(null);
  const [naming, setNaming] = useState(null);
  const [laneW, setLaneW] = useState(0);

  /* The player: made again as the scene changes, put back as it closes. */
  const player = useRef(null);
  const timeRef = useRef(0);
  const followRef = useRef(follow);
  followRef.current = follow;
  const tlRef = useRef(tl);
  tlRef.current = tl;
  // The camera follows the timeline only when the time moves (or its keys
  // change), so a view orbited to be keyed stays where it is meanwhile.
  const camAt = useRef(NaN);
  const framed = useRef(false);
  const alive = useRef(true);
  // Saving (the scene at base, atRest): nothing goes over it till it's done.
  const resting = useRef(false);
  // The camera the view is seen through (its id, or true for a view of the
  // timeline's own), for the editor not to draw it nor frame over it.
  const shotRef = useRef(null);
  const onShotRef = useRef(onShot);
  onShotRef.current = onShot;
  const shotIs = (v) => {
    if (shotRef.current === v) return;
    shotRef.current = v;
    onShotRef.current?.(v);
  };
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const unframe = useCallback(() => {
    if (framed.current && !through) view.current?.setFraming(null);
    framed.current = false;
    shotIs(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, through]);
  const make = useCallback(() => {
    player.current?.stop();
    player.current = null;
    if (!root || !alive.current || resting.current) return null;
    const p = createTimeline(
      root,
      {
        view: (s) => {
          const v = view.current;
          if (
            !followRef.current ||
            !v ||
            Math.abs(p.time - camAt.current) < 1e-4
          )
            return;
          camAt.current = p.time;
          // The camera keyed last by now, if it's one of the scene's.
          const keys =
            tlRef.current?.tracks[trackId('camera', 'view', 'shot')]?.keys ||
            [];
          const k =
            [...keys].reverse().find((x) => x.t <= p.time + 1e-6) || keys[0];
          shotIs(k?.v.camera || true);
          const [vw, vh] = v.size;
          const ratio = ratioOf(tlRef.current?.frame || '16:9', vw / vh);
          v.setFraming({ ratio, angle: verticalAngle(s.lens, ratio) });
          framed.current = true;
          v.setView(s);
        },
        look: (over) =>
          view.current?.setLook(
            over ? lookAt(lookOf(root), over) : root.userData.fil?.look,
          ),
        motion: (list) => view.current?.setMotion(list, clipsRef.current),
        // Its texts' animations as far in as the playhead; put back as it stops.
        text: (list) => {
          const texts = view.current?.texts;
          if (!list)
            for (const tr of Object.values(tlRef.current?.tracks || {}))
              tr.kind === 'text' && texts?.stop(tr.target);
          for (const x of list || []) texts?.set(x.part, x.at, x.mode);
        },
        // Its videos where the playhead has them; as the editor plays them once it stops.
        video: (list) => {
          const videos = view.current?.videos;
          videos?.set(list);
          if (!list) videos?.start();
        },
        // Its particles where the playhead has them; as the editor runs them once it stops.
        particles: (list) => view.current?.particles?.set(list),
        end: () => setPlaying(false),
        size: () => sizeRef.current?.() || 1,
      },
      shownId,
    );
    player.current = p;
    p.at(Math.min(timeRef.current, p.length));
    return p;
  }, [root, view, shownId]);
  // The look (and lights) put on again after the editor's own look effect.
  const relook = useRef(0);
  const again = useCallback(() => {
    cancelAnimationFrame(relook.current);
    relook.current = requestAnimationFrame(() =>
      player.current?.at(timeRef.current),
    );
  }, []);
  const camKeys =
    JSON.stringify(
      tl?.tracks[trackId('camera', 'view', 'shot')]?.keys || null,
    ) + (tl?.frame || '');
  const camWas = useRef(camKeys);
  useEffect(() => {
    if (camWas.current !== camKeys) camAt.current = NaN;
    camWas.current = camKeys;
    // (A handle being dragged moves the part as it shows: made again once
    // it's let go, or the part goes back under the drag and no key is made.)
    if (view.current?.dragging) return;
    make();
    again();
  }, [make, again, rev, camKeys]);
  useEffect(() => {
    alive.current = true;
    const v = view.current;
    // Saved, exported, pictured: the scene as it is, the timeline back after.
    v?.setRest(() => {
      if (resting.current) return null;
      resting.current = true;
      player.current?.stop();
      player.current = null;
      return () => {
        resting.current = false;
        make();
        again();
      };
    });
    return () => {
      alive.current = false;
      cancelAnimationFrame(relook.current);
      v?.setRest(null);
      player.current?.stop();
      player.current = null;
    };
  }, [view, make, again]);
  useEffect(() => () => unframe(), [unframe]);
  useEffect(() => {
    if (follow) {
      camAt.current = NaN;
      player.current?.at(timeRef.current);
    } else unframe();
  }, [follow, unframe]);
  const ensure = () => player.current || make();
  const seek = (t) => {
    const p = ensure();
    timeRef.current = Math.min(length, Math.max(0, t));
    // (While a save holds the scene, it's shown at this time after.)
    p?.seek(timeRef.current);
    setTime(timeRef.current);
  };
  // Playing: a frame at a time, as its page plays it.
  useEffect(() => {
    if (!playing) return;
    const p = ensure();
    if (!p?.keyed) {
      setPlaying(false);
      return;
    }
    p.setLoop(loop);
    p.play();
    let last = performance.now();
    let raf = 0;
    const step = (now) => {
      const q = player.current || ensure();
      if (q) {
        if (!q.playing) q.play();
        q.tick(Math.min(0.1, (now - last) / 1000));
        timeRef.current = q.time;
        setTime(q.time);
      }
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      player.current?.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, loop, rev]);

  // Where the agent asked it to be.
  useEffect(() => {
    if (!ask) return;
    if (ask.timeline) {
      const id = findTimeline(root, ask.timeline);
      if (id) setTlId(id);
    }
    if (typeof ask.time === 'number') seek(ask.time);
    if (typeof ask.playing === 'boolean') setPlaying(ask.playing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  /* Keys at the playhead. */
  const keyAt = () => Math.round(timeRef.current * 100) / 100;
  const pickedFid = picked?.userData?.fid || null;
  const keyPart = (props) => {
    if (!pickedFid) return;
    const t = keyAt();
    put(
      props.map((prop) => ({
        t: 'tlKey',
        kind: 'part',
        target: pickedFid,
        prop,
        time: t,
        value: shownValue(root, tl, 'part', pickedFid, prop, t),
      })),
      `Key ${displayName(picked)}`,
    );
  };
  const keyMany = (kind, target, props, label) => {
    const t = keyAt();
    put(
      props.map((prop) => ({
        t: 'tlKey',
        kind,
        target,
        prop,
        time: t,
        value: shownValue(root, tl, kind, target, prop, t),
      })),
      label,
    );
  };
  const cameras = root ? camerasOf(root) : [];
  /** The camera as the view has it now: where it is, where it looks and its lens. */
  const viewShot = () => {
    const v = view.current.getView();
    const looking = through && findCamera(cameras, through);
    const camTrack = tl?.tracks[trackId('camera', 'view', 'shot')];
    const lens = looking
      ? looking.lens
      : follow && camTrack
        ? valueAt(camTrack, timeRef.current, {
            cameras,
            size: sizeRef.current?.() || 1,
          })?.lens || VIEW_LENS
        : VIEW_LENS;
    return { position: v.position, target: v.target, lens };
  };
  const keyCamera = (value, cut) => {
    camAt.current = NaN;
    put(
      [
        {
          t: 'tlKey',
          kind: 'camera',
          time: keyAt(),
          value,
          ...(cut ? { cut: true } : {}),
        },
      ],
      cut ? 'Cut the camera' : 'Key camera',
    );
  };
  /** Motion `name` playing from the playhead, as long as it is. */
  const keyMotion = (name) =>
    put(
      [{ t: 'tlKey', kind: 'motion', time: keyAt(), value: { clip: name } }],
      `Play ${name}`,
    );
  const anims = root ? textsOf(root) : {};
  /** Text `id`'s letters animating in (or out) from the playhead. */
  const keyText = (id, mode) =>
    put(
      [
        {
          t: 'tlKey',
          kind: 'text',
          target: id,
          time: keyAt(),
          value: { mode },
        },
      ],
      mode === 'out' ? 'Animate text out' : 'Animate text in',
    );
  const animated = Object.keys(anims)
    .map((id) => [id, root && byId(root, id)])
    .filter(([, o]) => o);
  const shows = root ? videosOf(root) : {};
  /** Part `id`'s video played, paused or stopped at the playhead. */
  const keyVideo = (id, mode) =>
    put(
      [
        {
          t: 'tlKey',
          kind: 'video',
          target: id,
          time: keyAt(),
          value: { mode },
        },
      ],
      `${VIDEO_MODES[mode]} video`,
    );
  /** Part `id`'s particles started, stopped, paused or cleared at the playhead. */
  const keyParticles = (id, mode) =>
    put(
      [
        {
          t: 'tlKey',
          kind: 'particles',
          target: id,
          time: keyAt(),
          value: { mode },
        },
      ],
      `${PARTICLE_MODES[mode]} particles`,
    );
  const sprays = (root ? Object.keys(particlesOf(root)) : [])
    .map((id) => [id, byId(root, id)])
    .filter(([, o]) => o);
  const screens = Object.keys(shows)
    .map((id) => [id, root && byId(root, id)])
    .filter(([, o]) => o);
  const keyMenu = (e) => {
    const lights = root ? lookOf(root).lights : [];
    openMenu(
      e.currentTarget,
      [
        { h: `Key at ${fmt(time)}` },
        ...(picked
          ? [
              {
                v: 'xf',
                label: `${displayName(picked)}: place, turn and size`,
                icon: 'cube',
              },
              {
                label: `${displayName(picked)}: one thing`,
                icon: 'diamond',
                items: Object.entries(PROPS.part).map(([k, label]) => ({
                  v: 'part:' + k,
                  label,
                  icon: PART_ICON[k],
                })),
              },
            ]
          : [{ label: 'Pick a part to key it', disabled: true, icon: 'cube' }]),
        { sep: true },
        { v: 'cam:view', label: 'Camera, as you see it', icon: 'camera' },
        ...(cameras.length
          ? [
              {
                label: 'Cut to a camera',
                icon: 'scissors',
                items: cameras.map((c) => ({
                  v: 'cut:' + c.id,
                  label: c.name,
                })),
              },
              {
                label: 'Move to a camera',
                icon: 'camera',
                items: cameras.map((c) => ({ v: 'to:' + c.id, label: c.name })),
              },
            ]
          : []),
        ...(clips.length
          ? [
              {
                label: 'Motion',
                icon: 'user',
                items: clips.map((c) => ({
                  v: 'motion:' + c.name,
                  label: c.name,
                  sub: `${Math.round(c.duration * 10) / 10} s`,
                })),
              },
            ]
          : []),
        ...(animated.length
          ? [
              {
                label: 'Text',
                icon: 'type',
                items: animated.flatMap(([id, o]) => [
                  {
                    v: `text:in:${id}`,
                    label: `${displayName(o)} in`,
                    sub: TEXT_STYLES[anims[id].style].label,
                  },
                  { v: `text:out:${id}`, label: `${displayName(o)} out` },
                ]),
              },
            ]
          : []),
        ...(screens.length
          ? [
              {
                label: 'Video',
                icon: 'video',
                items: screens.flatMap(([id, o]) =>
                  Object.entries(VIDEO_MODES).map(([m, l]) => ({
                    v: `video:${m}:${id}`,
                    label: `${displayName(o)}: ${l.toLowerCase()}`,
                    ...(m === 'play' ? { sub: shows[id].name } : {}),
                  })),
                ),
              },
            ]
          : []),
        ...(sprays.length
          ? [
              {
                label: 'Particles',
                icon: 'sparkle',
                items: sprays.flatMap(([id, o]) =>
                  Object.entries(PARTICLE_MODES).map(([m, l]) => ({
                    v: `particles:${m}:${id}`,
                    label: `${displayName(o)}: ${l.toLowerCase()}`,
                  })),
                ),
              },
            ]
          : []),
        ...(lights.length
          ? [
              {
                label: 'Light',
                icon: 'sun',
                items: lights.map((l) => ({
                  v: 'light:' + l.id,
                  label: l.name,
                })),
              },
            ]
          : []),
        {
          label: 'Look',
          icon: 'contrast',
          items: Object.entries(PROPS.look).map(([k, label]) => ({
            v: 'look:' + k,
            label,
          })),
        },
      ],
      (v) => {
        if (v === 'xf') return keyPart(['position', 'rotation', 'scale']);
        const [kind, id] = [
          v.slice(0, v.indexOf(':')),
          v.slice(v.indexOf(':') + 1),
        ];
        if (kind === 'part') return keyPart([id]);
        if (kind === 'cam') return keyCamera(viewShot());
        if (kind === 'cut' || kind === 'to')
          return keyCamera({ camera: id }, kind === 'cut');
        if (kind === 'light')
          return keyMany(
            'light',
            id,
            LIGHT_PROPS,
            `Key ${lights.find((l) => l.id === id)?.name || 'light'}`,
          );
        if (kind === 'look')
          return keyMany(
            'look',
            'scene',
            [id],
            `Key ${PROPS.look[id].toLowerCase()}`,
          );
        if (kind === 'motion') return keyMotion(id);
        if (kind === 'text')
          return keyText(
            id.slice(id.indexOf(':') + 1),
            id.slice(0, id.indexOf(':')),
          );
        if (kind === 'video')
          return keyVideo(
            id.slice(id.indexOf(':') + 1),
            id.slice(0, id.indexOf(':')),
          );
        if (kind === 'particles')
          return keyParticles(
            id.slice(id.indexOf(':') + 1),
            id.slice(0, id.indexOf(':')),
          );
      },
    );
  };
  /** A new timeline (a copy of the one shown, with `copy`), shown. */
  const addTimeline = (copy) => {
    const id = nextTimelineId(root, idStart());
    const step = run(
      [{ t: 'tlAdd', id, ...(copy ? { copy: shownId } : {}) }],
      copy ? 'Duplicate timeline' : 'New timeline',
    );
    if (step?.count) {
      setPlaying(false);
      setSel([]);
      setWin(null);
      setTlId(id);
    }
  };
  const many = all.length;
  const settingsMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { v: 'rename', label: 'Rename…', icon: 'pencil' },
        { v: 'copy', label: 'Duplicate', icon: 'copy', disabled: many >= 12 },
        {
          v: 'delete',
          label: 'Delete timeline',
          icon: 'trash',
          danger: true,
          disabled: shownId === MAIN,
        },
        { sep: true },
        {
          v: 'autoplay',
          label: 'Plays as the scene opens',
          icon: 'play',
          on: shownId === MAIN ? tl?.autoplay !== false : !!tl?.autoplay,
        },
        {
          label: 'Camera frame',
          icon: 'frame',
          items: Object.entries(FRAMES).map(([k, f]) => ({
            v: 'frame:' + k,
            label: f.label,
            on: (tl?.frame || '16:9') === k,
          })),
        },
        { sep: true },
        { v: 'stretch:2', label: 'Twice as long, keys and all', icon: 'clock' },
        {
          v: 'stretch:0.5',
          label: 'Half as long, keys and all',
          icon: 'clock',
        },
        { sep: true },
        {
          v: 'clear',
          label: 'Take every key off',
          icon: 'trash',
          danger: true,
          disabled: !tl || !Object.keys(tl.tracks).length,
        },
      ],
      (v) => {
        if (v === 'rename') return setRenaming(true);
        if (v === 'copy') return addTimeline(true);
        if (v === 'delete') {
          const step = run([{ t: 'tlRemove', tl: shownId }], 'Delete timeline');
          if (step?.count) setTlId(MAIN);
          return;
        }
        // (A timeline not keyed yet plays as it opens only once it's its first.)
        const auto = shownId === MAIN ? tl?.autoplay !== false : !!tl?.autoplay;
        if (v === 'autoplay')
          return put(
            [{ t: 'tlSet', set: { autoplay: !auto } }],
            auto ? 'Wait to play' : 'Play as it opens',
          );
        if (v.startsWith('frame:')) {
          camAt.current = NaN;
          return put(
            [{ t: 'tlSet', set: { frame: v.slice(6) } }],
            'Camera frame',
          );
        }
        if (v.startsWith('stretch:'))
          return put(
            [
              {
                t: 'tlSet',
                set: { length: length * +v.slice(8), stretch: true },
              },
            ],
            'Timeline length',
          );
        if (v === 'clear')
          put([{ t: 'tlDrop', all: true }], 'Take every key off');
      },
    );

  /* Rows: the camera, the look, each light and each part keyed, and the
     part picked (to key). */
  const groups = useMemo(() => {
    if (!root) return [];
    const lights = lookOf(root).lights;
    const list = new Map();
    const group = (kind, target) => {
      const k = `${kind}:${target}`;
      if (!list.has(k)) {
        const o = kind === 'part' ? byId(root, target) : null;
        if (kind === 'part' && !o) return null;
        const light =
          kind === 'light' ? lights.find((l) => l.id === target) : null;
        if (kind === 'light' && !light) return null;
        if (
          (kind === 'text' || kind === 'video' || kind === 'particles') &&
          !byId(root, target)
        )
          return null;
        list.set(k, {
          key: k,
          kind,
          target,
          label:
            kind === 'camera'
              ? 'Camera'
              : kind === 'motion'
                ? characterOf(root)
                : kind === 'look'
                  ? 'Look'
                  : kind === 'light'
                    ? light.name
                    : displayName(o || byId(root, target)),
          rows: [],
        });
      }
      return list.get(k);
    };
    for (const [id, tr] of Object.entries(tl?.tracks || {}))
      group(tr.kind, tr.target)?.rows.push({
        id,
        ...tr,
        label: PROPS[tr.kind][tr.prop],
      });
    if (pickedFid) group('part', pickedFid);
    // A text's row, for its animation, keyed or not, while it's picked.
    if (pickedFid && textsOf(root)[pickedFid]) group('text', pickedFid);
    // A video's row, for its play, pause and stop, keyed or not, while its part's picked.
    if (pickedFid && videosOf(root)[pickedFid]) group('video', pickedFid);
    // And its particles' row, as they start and stop.
    if (pickedFid && particlesOf(root)[pickedFid])
      group('particles', pickedFid);
    // A character's row, for its motions, keyed or not.
    if (clips.length) group('motion', 'scene');
    const rank = {
      camera: 0,
      motion: 1,
      text: 2,
      video: 3,
      particles: 3,
      look: 4,
      light: 5,
      part: 6,
    };
    const order = (r) => Object.keys(PROPS[r.kind]).indexOf(r.prop);
    for (const g of list.values()) g.rows.sort((a, b) => order(a) - order(b));
    return [...list.values()].sort(
      (a, b) =>
        rank[a.kind] - rank[b.kind] ||
        (a.kind === 'light'
          ? lights.findIndex((l) => l.id === a.target) -
            lights.findIndex((l) => l.id === b.target)
          : 0) ||
        a.label.localeCompare(b.label),
    );
  }, [root, tl, pickedFid, rev, clips.length]);

  /* Time across: all of it, or the seconds zoomed to. */
  const span = win ? Math.min(win.span, length) : length;
  const from = win ? clamp(win.from, 0, Math.max(0, length - span)) : 0;
  const x = (t) => `${((t - from) / span) * 100}%`;
  const fracAt = (cx) => {
    const r = lanes.current.getBoundingClientRect();
    return clamp((cx - r.left) / Math.max(1, r.width), 0, 1);
  };
  const tAt = (e) => r2(clamp(from + fracAt(e.clientX) * span, 0, length));
  useLayoutEffect(() => {
    const el = lanes.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setLaneW(el.getBoundingClientRect().width),
    );
    ro.observe(el);
    setLaneW(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);
  /** Zoomed to `s` seconds across, time `t` staying `f` of the way across. */
  const zoomTo = (s, t, f) => {
    const next = clamp(s, Math.min(length, 0.2), length);
    if (next >= length - 1e-6) return setWin(null);
    setWin({ span: next, from: clamp(t - f * next, 0, length - next) });
  };
  /** Zoomed `k` times as much, about the playhead (or the middle). */
  const zoomBy = (k) => {
    const t = timeRef.current;
    const shows = t >= from && t <= from + span;
    zoomTo(
      span * k,
      shows ? t : from + span / 2,
      shows ? (t - from) / span : 0.5,
    );
  };
  // ⌘ or ctrl and the wheel (or a pinch) zoom about the pointer; the wheel
  // sideways (or ⇧ and the wheel) scrolls a timeline zoomed in.
  const wheelRef = useRef();
  wheelRef.current = (e) => {
    if (!lanes.current) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const f = fracAt(e.clientX);
      zoomTo(span * Math.exp(e.deltaY * 0.01), from + f * span, f);
      return;
    }
    if (!win) return;
    const dx = e.shiftKey
      ? e.deltaY || e.deltaX
      : Math.abs(e.deltaX) > Math.abs(e.deltaY)
        ? e.deltaX
        : 0;
    if (!dx) return;
    e.preventDefault();
    const w = lanes.current.getBoundingClientRect().width || 1;
    setWin({ span, from: clamp(from + (dx / w) * span, 0, length - span) });
  };
  const winEl = useRef(null);
  useEffect(() => {
    const el = winEl.current;
    const on = (e) => wheelRef.current(e);
    el?.addEventListener('wheel', on, { passive: false });
    return () => el?.removeEventListener('wheel', on);
  }, []);
  /** Pointer moves from press `e` (once it's gone a few pixels) and its
      release: move(ev, dx, dy), up(moved). */
  const dragFrom = (e, move, up) => {
    const x0 = e.clientX;
    const y0 = e.clientY;
    let moved = false;
    const mv = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
      moved = true;
      move(ev, ev.clientX - x0, ev.clientY - y0);
    };
    const done = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', done);
      up(moved);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', done);
  };
  // The bar over a timeline zoomed in, dragged to scroll it.
  const panBar = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const f0 = from;
    const w = lanes.current.getBoundingClientRect().width || 1;
    dragFrom(
      e,
      (ev, dx) =>
        setWin({ span, from: clamp(f0 + (dx / w) * length, 0, length - span) }),
      () => {},
    );
  };
  const scrub = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setPlaying(false);
    seek(tAt(e));
    const move = (ev) => seek(tAt(ev));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* The keys picked, each found on its track ({ id, tr, k }). */
  const resolve = (picks) =>
    picks
      .map((p) => {
        const tr = tl?.tracks[p.id];
        const k = tr?.keys.find((x) => near(x.t, p.t));
        return k ? { id: p.id, tr, k } : null;
      })
      .filter(Boolean);
  const selKeys = resolve(sel);
  const lost = selKeys.length !== sel.length;
  useEffect(() => {
    if (lost)
      setSel((s) =>
        s.filter((p) => tl?.tracks[p.id]?.keys.some((k) => near(k.t, p.t))),
      );
  }, [lost, tl]);
  const selSig = sel.map((p) => p.id + '@' + p.t).join(',');
  useEffect(() => setCurveAt(null), [selSig]);
  const isOn = (id, t) => sel.some((p) => p.id === id && near(p.t, t));
  const refOf = ({ tr, k }) => ({
    kind: tr.kind,
    target: tr.target,
    prop: tr.prop,
    time: k.t,
  });
  const one = selKeys.length === 1 ? selKeys[0] : null;
  const block = one?.tr.prop === 'clip' ? one : null;
  // A text's animation block: in or out.
  const textBlk = one?.tr.prop === 'play' ? one : null;
  // A video's key: play, pause or stop.
  const vidKey = one?.tr.prop === 'video' ? one : null;
  // A particles key: start, stop, pause or clear.
  const sprayKey = one?.tr.prop === 'particles' ? one : null;
  const eased = selKeys.filter(
    (s) =>
      s.tr.prop !== 'clip' &&
      s.tr.prop !== 'play' &&
      s.tr.prop !== 'video' &&
      s.tr.prop !== 'particles',
  );
  const ease =
    eased.length && eased.every((s) => s.k.e === eased[0].k.e)
      ? eased[0].k.e
      : null;
  const groupPicks = (g, t) =>
    g
      ? g.rows.flatMap((r) =>
          r.keys.filter((k) => near(k.t, t)).map((k) => ({ id: r.id, t: k.t })),
        )
      : [];
  /** Where key `t` of track `id` shows while a drag moves it. */
  const shownAt = (id, t) =>
    drag?.keys?.some((p) => p.id === id && near(p.t, t))
      ? Math.max(0, drag.pivot + (t - drag.pivot) * drag.scale + drag.by)
      : t;

  /* Snapping: to the ends, the playhead, markers and other keys (and
     motions' ends), unless it's off or ⌘ is held. */
  const snapTargets = (skip = []) => {
    const out = [
      0,
      length,
      timeRef.current,
      ...(tl?.markers || []).map((m) => m.t),
    ];
    for (const [id, tr] of Object.entries(tl?.tracks || {}))
      for (const k of tr.keys)
        if (!skip.some((p) => p.id === id && near(p.t, k.t))) {
          out.push(k.t);
          if (tr.prop === 'clip' || tr.prop === 'play') out.push(k.t + k.v.len);
        }
    return out;
  };
  const snapping = (ev) => snap && !(ev.metaKey || ev.ctrlKey);
  const tol = () => (SNAP_PX / Math.max(1, laneW)) * span;
  /** Keys `keys` dragged sideways: to(dx, ev) shows them moved (snapped),
      end() moves them (false when they didn't move). */
  const shifter = (keys) => {
    const w = Math.max(1, laneW);
    const s0 = span;
    const lo = Math.min(...keys.map((p) => p.t));
    const ends = resolve(keys).flatMap((s) =>
      s.tr.prop === 'clip' || s.tr.prop === 'play' ? [s.k.t + s.k.v.len] : [],
    );
    const targets = snapTargets(keys);
    let by = 0;
    return {
      to(dx, ev) {
        by = (dx / w) * s0;
        let at = null;
        const hit =
          snapping(ev) &&
          snapOf(
            [...keys.map((p) => p.t + by), ...ends.map((t) => t + by)],
            targets,
            (SNAP_PX / w) * s0,
          );
        if (hit) [by, at] = [by + hit[0], hit[1]];
        else by = r2(by);
        by = Math.max(by, -lo);
        setDrag({ keys, by, scale: 1, pivot: 0, snapAt: at });
      },
      end() {
        setDrag(null);
        if (Math.abs(by) < 1e-3) return false;
        const list = resolve(keys);
        put(
          [{ t: 'tlShift', keys: list.map(refOf), by }],
          list.length > 1
            ? 'Move keys'
            : list[0]?.tr.prop === 'clip'
              ? 'Move motion'
              : list[0]?.tr.prop === 'play'
                ? 'Move text animation'
                : list[0]?.tr.prop === 'video'
                  ? 'Move video key'
                  : list[0]?.tr.prop === 'particles'
                    ? 'Move particles key'
                    : 'Move key',
        );
        setSel(keys.map((p) => ({ id: p.id, t: r4(p.t + by) })));
        return true;
      },
    };
  };
  /** Keys `picks` pressed: picked (⇧ or ⌘ adds them, or takes them off),
      with what a drag from here moves and what a click does; null when
      they were taken off. */
  const press = (e, picks) => {
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    const all = picks.every((p) => isOn(p.id, p.t));
    if (add) {
      const next = all
        ? sel.filter((p) => !picks.some((q) => q.id === p.id && near(q.t, p.t)))
        : merged(sel, picks);
      setSel(next);
      return all ? null : { keys: next, click: null };
    }
    if (!all) setSel(picks);
    return {
      keys: all ? sel : picks,
      click: () => {
        setSel(picks);
        setPlaying(false);
        seek(picks[0].t);
      },
    };
  };
  /** Keys pressed in the lanes: picked, then dragged together. */
  const grab = (e, picks) => {
    e.stopPropagation();
    if (e.button !== 0 || locked || !picks.length) return;
    const p = press(e, picks);
    if (!p) return;
    const sh = shifter(p.keys);
    dragFrom(
      e,
      (ev, dx) => sh.to(dx, ev),
      (moved) => (moved ? sh.end() : p.click?.()),
    );
  };
  /** A block's end dragged: it plays longer or shorter. */
  const stretch = (e, row, k) => {
    e.stopPropagation();
    if (e.button !== 0 || locked) return;
    setSel([{ id: row.id, t: k.t }]);
    const targets = snapTargets([{ id: row.id, t: k.t }]).filter(
      (t) => t > k.t,
    );
    let len = k.v.len;
    dragFrom(
      e,
      (ev) => {
        let end = from + fracAt(ev.clientX) * span;
        let at = null;
        const hit = snapping(ev) && snapOf([end], targets, tol());
        if (hit) [end, at] = [end + hit[0], hit[1]];
        len = Math.max(0.2, at === null ? r2(end - k.t) : r4(end - k.t));
        setDrag({ blk: { id: row.id, t: k.t }, len, snapAt: at });
      },
      (moved) => {
        setDrag(null);
        if (moved && Math.abs(len - k.v.len) > 1e-3)
          put(
            [{ t: 'tlKey', kind: 'motion', time: k.t, value: { ...k.v, len } }],
            'Motion length',
          );
      },
    );
  };
  // The keys picked, from the first to the last: stretched from either end.
  const selTimes = selKeys.map((s) => s.k.t);
  const selLo = selTimes.length ? Math.min(...selTimes) : 0;
  const selHi = selTimes.length ? Math.max(...selTimes) : 0;
  const stretchSel = (e, side) => {
    e.stopPropagation();
    if (e.button !== 0 || locked) return;
    e.preventDefault();
    const keys = sel;
    const [lo, hi] = [selLo, selHi];
    const pivot = side === 'end' ? lo : hi;
    const targets = snapTargets(keys);
    let scale = 1;
    dragFrom(
      e,
      (ev) => {
        let t = from + fracAt(ev.clientX) * span;
        let at = null;
        const hit = snapping(ev) && snapOf([t], targets, tol());
        if (hit) [t, at] = [t + hit[0], hit[1]];
        else t = r2(t);
        t = side === 'end' ? Math.max(t, lo + 0.05) : clamp(t, 0, hi - 0.05);
        scale = side === 'end' ? (t - lo) / (hi - lo) : (hi - t) / (hi - lo);
        setDrag({ keys, by: 0, scale, pivot, snapAt: at });
      },
      (moved) => {
        setDrag(null);
        if (!moved || Math.abs(scale - 1) < 1e-3) return;
        put(
          [{ t: 'tlShift', keys: resolve(keys).map(refOf), scale, pivot }],
          'Stretch keys',
        );
        setSel(
          keys.map((p) => ({ id: p.id, t: r4(pivot + (p.t - pivot) * scale) })),
        );
      },
    );
  };

  /* The keys picked, changed: eased, deleted, nudged; a block's motion,
     length or speed. */
  const onKeys = (list, op, label) =>
    list.length > 0 &&
    put(
      list.map((s) => ({ ...op, ...refOf(s) })),
      label,
    );
  const easeKeys = (e) =>
    onKeys(
      eased,
      { t: 'tlEase', ease: e },
      eased.length > 1 ? 'Ease keys' : 'Ease key',
    );
  const delKeys = (list = selKeys) =>
    onKeys(
      list,
      { t: 'tlDel' },
      list.length > 1
        ? 'Delete keys'
        : list[0]?.tr.prop === 'clip'
          ? 'Delete motion'
          : list[0]?.tr.prop === 'play'
            ? 'Delete text animation'
            : list[0]?.tr.prop === 'video'
              ? 'Delete video key'
              : list[0]?.tr.prop === 'particles'
                ? 'Delete particles key'
                : 'Delete key',
    );
  const setBlock = (patch, label) =>
    block &&
    put(
      [
        {
          t: 'tlKey',
          kind: 'motion',
          time: block.k.t,
          value: { ...block.k.v, ...patch },
        },
      ],
      label,
    );
  const nudge = (d) => {
    if (!selKeys.length || locked) return;
    const by = Math.max(d, -selLo);
    if (Math.abs(by) < 1e-6) return;
    put([{ t: 'tlShift', keys: selKeys.map(refOf), by }], 'Nudge keys');
    setSel(selKeys.map((s) => ({ id: s.id, t: r4(s.k.t + by) })));
  };
  const selectAll = () =>
    setSel(
      Object.entries(tl?.tracks || {}).flatMap(([id, tr]) =>
        tr.keys.map((k) => ({ id, t: k.t })),
      ),
    );
  /** Keys `list` copied, their times from the first's. */
  const copyKeys = (list = selKeys) => {
    if (!list.length) return false;
    const lo = Math.min(...list.map((s) => s.k.t));
    copied = list.map((s) => ({
      kind: s.tr.kind,
      target: s.tr.target,
      prop: s.tr.prop,
      dt: r4(s.k.t - lo),
      v: s.k.v,
      e: s.k.e,
      ...(s.k.cut ? { cut: true } : {}),
    }));
    return true;
  };
  const pasteKeys = () => {
    if (!copied?.length || locked) return;
    const at = keyAt();
    // One part's keys go onto the part picked.
    const parts = new Set(
      copied.map((k) => (k.kind === 'part' ? k.target : '')),
    );
    const onto =
      parts.size === 1 && !parts.has('') && pickedFid ? pickedFid : null;
    const ops = copied.map((k) => ({
      t: 'tlKey',
      kind: k.kind,
      target: onto || k.target,
      prop: k.prop,
      time: r4(at + k.dt),
      value: k.v,
      ease: k.e,
      ...(k.cut ? { cut: true } : {}),
    }));
    put(ops, ops.length > 1 ? 'Paste keys' : 'Paste key');
    setSel(
      ops.map((o) => ({ id: trackId(o.kind, o.target, o.prop), t: o.time })),
    );
  };

  /* Markers: added at the playhead (and named), dragged, renamed, deleted. */
  const markers = tl?.markers || [];
  const addMarker = () => {
    const t = keyAt();
    if (locked || markers.some((m) => near(m.t, t))) return;
    const step = put([{ t: 'tlMark', do: 'add', time: t }], 'Add marker');
    if (step?.count) setNaming(t);
  };
  const grabMark = (e, m) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    e.preventDefault();
    if (locked) return seek(m.t);
    const targets = snapTargets([]).filter((t) => !near(t, m.t));
    let to = m.t;
    dragFrom(
      e,
      (ev) => {
        to = from + fracAt(ev.clientX) * span;
        let at = null;
        const hit = snapping(ev) && snapOf([to], targets, tol());
        if (hit) [to, at] = [to + hit[0], hit[1]];
        to = clamp(at === null ? r2(to) : r4(to), 0, length);
        setDrag({ mark: m.t, to, snapAt: at });
      },
      (moved) => {
        setDrag(null);
        if (moved && !near(to, m.t))
          put([{ t: 'tlMark', do: 'move', time: m.t, to }], 'Move marker');
        else if (!moved) {
          setPlaying(false);
          seek(m.t);
        }
      },
    );
  };
  const markMenu = (e, m) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(
      { x: e.clientX, y: e.clientY },
      [
        { h: m.name },
        { v: 'name', label: 'Rename…', icon: 'pencil', disabled: locked },
        {
          v: 'del',
          label: 'Delete marker',
          icon: 'trash',
          danger: true,
          disabled: locked,
        },
      ],
      (v) =>
        v === 'name'
          ? setNaming(m.t)
          : put([{ t: 'tlMark', do: 'del', time: m.t }], 'Delete marker'),
    );
  };

  /* A box dragged over the lanes picks the keys inside (⇧ or ⌘ adds them);
     a click there moves the playhead. */
  const keysIn = (b) => {
    let out = [];
    for (const el of lanes.current.querySelectorAll('[data-t]')) {
      const r = el.getBoundingClientRect();
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const across = el.classList.contains('m3-tl-blk')
        ? r.right >= b.left && r.left <= b.right
        : cx >= b.left && cx <= b.right;
      if (!across || cy < b.top || cy > b.bottom) continue;
      const t = +el.dataset.t;
      out = merged(
        out,
        el.dataset.id
          ? [{ id: el.dataset.id, t }]
          : groupPicks(
              groups.find((g) => g.key === el.dataset.g),
              t,
            ),
      );
    }
    return out;
  };
  const down = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = lanes.current.getBoundingClientRect();
    const keep = e.shiftKey || e.metaKey || e.ctrlKey ? sel : [];
    const at = tAt(e);
    dragFrom(
      e,
      (ev) => {
        const b = {
          left: Math.min(e.clientX, ev.clientX),
          right: Math.max(e.clientX, ev.clientX),
          top: Math.min(e.clientY, ev.clientY),
          bottom: Math.max(e.clientY, ev.clientY),
        };
        setBox({
          x: b.left - r.left,
          y: b.top - r.top,
          w: b.right - b.left,
          h: b.bottom - b.top,
        });
        setSel(merged(keep, keysIn(b)));
      },
      (moved) => {
        setBox(null);
        if (moved) return;
        if (!keep.length) setSel([]);
        setPlaying(false);
        seek(at);
      },
    );
  };
  // Right-click: the keys there (or picked) copied, cut, deleted; keys
  // pasted; all picked; a marker added.
  const laneMenu = (e) => {
    e.preventDefault();
    const el = e.target.closest('[data-t]');
    let list = selKeys;
    if (el) {
      const t = +el.dataset.t;
      const picks = el.dataset.id
        ? [{ id: el.dataset.id, t }]
        : groupPicks(
            groups.find((g) => g.key === el.dataset.g),
            t,
          );
      if (!picks.every((p) => isOn(p.id, p.t))) {
        setSel(picks);
        list = resolve(picks);
      }
    }
    const n = list.length;
    openMenu(
      { x: e.clientX, y: e.clientY },
      [
        {
          v: 'copy',
          label: n > 1 ? `Copy ${n} keys` : 'Copy',
          icon: 'copy',
          kbd: '⌘C',
          disabled: !n,
        },
        {
          v: 'cut',
          label: 'Cut',
          icon: 'scissors',
          kbd: '⌘X',
          disabled: !n || locked,
        },
        {
          v: 'paste',
          label: 'Paste at the playhead',
          icon: 'paste',
          kbd: '⌘V',
          disabled: !copied?.length || locked,
        },
        {
          v: 'del',
          label: 'Delete',
          icon: 'trash',
          kbd: '⌫',
          danger: true,
          disabled: !n || locked,
        },
        { sep: true },
        {
          v: 'all',
          label: 'Select all keys',
          icon: 'box-select',
          kbd: '⌘A',
          disabled: !hasKeys(tl),
        },
        {
          v: 'mark',
          label: 'Add marker',
          icon: 'bookmark',
          kbd: 'M',
          disabled: locked,
        },
      ],
      (v) => {
        if (v === 'copy') copyKeys(list);
        else if (v === 'cut') copyKeys(list) && delKeys(list);
        else if (v === 'paste') pasteKeys();
        else if (v === 'del') delKeys(list);
        else if (v === 'all') selectAll();
        else if (v === 'mark') addMarker();
      },
    );
  };
  /** Presets (timelinePresets.js) for the part picked, from the playhead;
      their keys picked after. */
  const presetMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: picked ? `${displayName(picked)} from ${fmt(time)}` : 'Presets' },
        ...(picked
          ? Object.entries(PRESETS).map(([k, p]) => ({
              v: k,
              label: p.label,
              icon: p.icon,
              sub: `${p.length} s`,
            }))
          : [
              {
                label: 'Pick a part to animate it',
                icon: 'cube',
                disabled: true,
              },
            ]),
      ],
      (v) => {
        const t0 = keyAt();
        const step = put(
          [{ t: 'tlPreset', target: pickedFid, preset: v, time: t0 }],
          PRESETS[v].label,
        );
        if (!step?.count) return;
        const now = timelineOf(root, shownId);
        const end = t0 + PRESETS[v].length;
        setSel(
          Object.entries(now?.tracks || {}).flatMap(([id, tr]) =>
            tr.kind === 'part' && tr.target === pickedFid
              ? tr.keys
                  .filter((k) => k.t >= t0 - 1e-3 && k.t <= end + 1e-3)
                  .map((k) => ({ id, t: k.t }))
              : [],
          ),
        );
      },
    );
  // The property the graph shows: one picked in it, else a key picked's,
  // else the part picked's, else the first it can draw.
  const gRow = (() => {
    const ok = (id) =>
      !!id && !!tl?.tracks[id] && graphable(tl.tracks[id].prop);
    if (ok(graphRow)) return graphRow;
    const s = selKeys.find((p) => graphable(p.tr.prop));
    if (s) return s.id;
    const ids = Object.keys(tl?.tracks || {});
    return (
      ids.find(
        (id) =>
          ok(id) &&
          tl.tracks[id].kind === 'part' &&
          tl.tracks[id].target === pickedFid,
      ) ||
      ids.find(ok) ||
      null
    );
  })();

  // What the editor asks of it: keys for its changes, its ops at base,
  // its keys (Space, Delete, K, M, N, arrows, zoom, ⌘C, ⌘X, ⌘V, ⌘A).
  useEffect(() => {
    if (!api) return;
    api.current = {
      get time() {
        return timeRef.current;
      },
      /** The timeline shown (its id): the agent's keys go there too. */
      timelineId: shownId,
      keyOps: (ops) =>
        timelineKeyOps(
          root,
          ops,
          Math.round(timeRef.current * 100) / 100,
          shownId,
        ),
      atBase(fn) {
        player.current?.stop();
        player.current = null;
        try {
          return fn();
        } finally {
          make();
          again();
        }
      },
      // The scene as it is, for the agent, a render or an export: it
      // stops playing, and shows the timeline again once the scene changes
      // or the playhead moves.
      rest() {
        setPlaying(false);
        player.current?.stop();
        player.current = null;
      },
      // Over the scene again where the playhead is (a render made).
      show() {
        make();
        again();
      },
      onKey(e) {
        const k = e.key.toLowerCase();
        if (e.metaKey || e.ctrlKey) {
          if (e.altKey || e.shiftKey) return false;
          if (k === 'c' && selKeys.length) copyKeys();
          else if (k === 'x' && selKeys.length && !locked)
            copyKeys() && delKeys();
          else if (k === 'v' && copied?.length && !locked) pasteKeys();
          else if (k === 'a' && hasKeys(tl)) selectAll();
          else return false;
          return true;
        }
        if (e.altKey) return false;
        if (e.key === ' ') setPlaying((p) => !p);
        else if (
          (e.key === 'Delete' || e.key === 'Backspace') &&
          selKeys.length &&
          !locked
        )
          delKeys();
        else if (k === 'k' && pickedFid)
          keyPart(['position', 'rotation', 'scale']);
        else if (k === 'm' && !e.shiftKey) addMarker();
        else if (k === 'n' && !e.shiftKey) setSnap(!snap);
        else if (
          (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
          selKeys.length &&
          !locked
        )
          nudge((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.1 : 0.01));
        else if (e.key === '=' || e.key === '+') zoomBy(1 / 1.5);
        else if (e.key === '-') zoomBy(1.5);
        else return false;
        return true;
      },
      /** The keys picked let go (Esc): whether there were any. */
      unselect() {
        if (!sel.length) return false;
        setSel([]);
        return true;
      },
    };
    return () => {
      api.current = null;
    };
  });

  // Ruler steps as far apart as its labels need, zoomed or not.
  const ticks = useMemo(() => {
    const step =
      STEPS.find((s) => (s / span) * Math.max(1, laneW) >= LABEL_PX) || 60;
    const out = [];
    for (
      let t = Math.ceil(from / step - 1e-6) * step;
      t <= from + span + 1e-6;
      t += step
    )
      out.push(Math.round(t * 100) / 100);
    return out;
  }, [from, span, laneW]);
  const camName = (k) =>
    k.v.camera ? findCamera(cameras, k.v.camera)?.name || k.v.camera : 'View';
  const keyButton = (row, k) => (
    <button
      key={k.t}
      type="button"
      data-id={row.id}
      data-t={k.t}
      className={
        'm3-tl-k' +
        (isOn(row.id, k.t) ? ' on' : '') +
        ' is-' +
        (isCurve(k.e) ? 'curve' : k.e) +
        (k.cut ? ' is-cut' : '')
      }
      style={{ left: x(shownAt(row.id, k.t)) }}
      aria-label={`${row.label} key at ${fmt(k.t)}${row.prop === 'shot' ? `: ${k.cut ? 'cut to' : ''} ${camName(k)}` : ''}`}
      onPointerDown={(e) => grab(e, [{ id: row.id, t: k.t }])}
    />
  );
  const hasCamera = !!tl?.tracks[trackId('camera', 'view', 'shot')];
  const empty = !groups.length;

  return (
    <div
      className={'m3-tl m3-stl' + (graph ? ' is-graph' : '')}
      aria-label="Timeline"
    >
      <div className="m3-tl-bar">
        {renaming ? (
          <input
            className="input m3-tl-clip"
            aria-label="Timeline name"
            defaultValue={all.find((t) => t.id === shownId)?.name}
            maxLength={40}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => {
              const name = e.currentTarget.value.trim();
              setRenaming(false);
              if (name && name !== all.find((t) => t.id === shownId)?.name)
                run([{ t: 'tlName', tl: shownId, name }], 'Rename timeline');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.value = '';
                e.currentTarget.blur();
              }
            }}
          />
        ) : (
          <select
            className="input m3-tl-clip"
            aria-label="What the timeline shows"
            value={'tl:' + shownId}
            disabled={locked}
            onChange={(e) => {
              const v = e.target.value;
              if (v === '@new') return addTimeline(false);
              if (v.startsWith('tl:')) {
                setPlaying(false);
                setSel([]);
                setWin(null);
                return setTlId(v.slice(3));
              }
              onClip(v);
            }}
          >
            <optgroup label="Timelines">
              {all.map((t) => (
                <option key={t.id} value={'tl:' + t.id}>
                  {t.name}
                </option>
              ))}
              {many < 12 && <option value="@new">New timeline</option>}
            </optgroup>
            {clips.length > 0 && (
              <optgroup label="Motions">
                {clips.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label={playing ? 'Pause' : 'Play'}
          data-tip={playing ? 'Pause' : 'Play'}
          data-key="Space"
          disabled={!tl || !Object.keys(tl.tracks).length}
          onClick={() => setPlaying((p) => !p)}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <span className="m3-tl-time">
          {fmt(time)}
          <small> / </small>
        </span>
        <span className="m3-tl-len" aria-label="Timeline length in seconds">
          <Num
            label=""
            value={length}
            step={0.5}
            disabled={locked}
            onCommit={(n) =>
              n > 0 &&
              put([{ t: 'tlSet', set: { length: n } }], 'Timeline length')
            }
          />
          <small>s</small>
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Loop"
          aria-pressed={loop}
          data-tip={loop ? 'Loops' : 'Plays once'}
          disabled={locked}
          onClick={() =>
            put(
              [{ t: 'tlSet', set: { loop: !loop } }],
              loop ? 'Play once' : 'Loop',
            )
          }
        >
          <Icon name="loop" />
        </button>
        {hasCamera && (
          <button
            type="button"
            className="icon-btn"
            aria-label="The view follows the timeline's camera"
            aria-pressed={follow}
            data-tip="Camera"
            onClick={() => setFollow((f) => !f)}
          >
            <Icon name="camera" />
          </button>
        )}
        <div className="m3-tl-end">
          {block && (
            <>
              <select
                className="input m3-tl-ease m3-tl-motion"
                aria-label="Motion"
                value={block.k.v.clip}
                disabled={locked}
                onChange={(e) =>
                  setBlock({ clip: e.target.value }, 'Change motion')
                }
              >
                {!clips.some((c) => c.name === block.k.v.clip) && (
                  <option value={block.k.v.clip}>{block.k.v.clip}</option>
                )}
                {clips.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <span
                className="m3-tl-num"
                aria-label="How long it plays, in seconds"
              >
                <Num
                  label="s"
                  value={block.k.v.len}
                  step={0.5}
                  disabled={locked}
                  onCommit={(n) =>
                    n > 0 && setBlock({ len: n }, 'Motion length')
                  }
                />
              </span>
              <span className="m3-tl-num" aria-label="How fast it plays">
                <Num
                  label="×"
                  value={block.k.v.speed}
                  step={0.25}
                  disabled={locked}
                  onCommit={(n) =>
                    n > 0 && setBlock({ speed: n }, 'Motion speed')
                  }
                />
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Delete motion"
                data-tip="Delete"
                data-key="⌫"
                disabled={locked}
                onClick={() => delKeys()}
              >
                <Icon name="trash" />
              </button>
            </>
          )}
          {textBlk && (
            <>
              <select
                className="input m3-tl-ease"
                aria-label="In or out"
                value={textBlk.k.v.mode}
                disabled={locked}
                onChange={(e) =>
                  put(
                    [
                      {
                        t: 'tlKey',
                        kind: 'text',
                        target: textBlk.tr.target,
                        time: textBlk.k.t,
                        value: { mode: e.target.value },
                      },
                    ],
                    e.target.value === 'out'
                      ? 'Animate text out'
                      : 'Animate text in',
                  )
                }
              >
                <option value="in">Letters in</option>
                <option value="out">Letters out</option>
              </select>
              <button
                type="button"
                className="icon-btn"
                aria-label="Delete text animation"
                data-tip="Delete"
                data-key="⌫"
                disabled={locked}
                onClick={() => delKeys()}
              >
                <Icon name="trash" />
              </button>
            </>
          )}
          {vidKey && (
            <>
              <select
                className="input m3-tl-ease"
                aria-label="What the video does"
                value={vidKey.k.v.mode}
                disabled={locked}
                onChange={(e) =>
                  put(
                    [
                      {
                        t: 'tlKey',
                        kind: 'video',
                        target: vidKey.tr.target,
                        time: vidKey.k.t,
                        value: { mode: e.target.value },
                      },
                    ],
                    `${VIDEO_MODES[e.target.value]} video`,
                  )
                }
              >
                {Object.entries(VIDEO_MODES).map(([m, l]) => (
                  <option key={m} value={m}>
                    {l}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="icon-btn"
                aria-label="Delete video key"
                data-tip="Delete"
                data-key="⌫"
                disabled={locked}
                onClick={() => delKeys()}
              >
                <Icon name="trash" />
              </button>
            </>
          )}
          {sprayKey && (
            <>
              <select
                className="input m3-tl-ease"
                aria-label="What the particles do"
                value={sprayKey.k.v.mode}
                disabled={locked}
                onChange={(e) =>
                  put(
                    [
                      {
                        t: 'tlKey',
                        kind: 'particles',
                        target: sprayKey.tr.target,
                        time: sprayKey.k.t,
                        value: { mode: e.target.value },
                      },
                    ],
                    `${PARTICLE_MODES[e.target.value]} particles`,
                  )
                }
              >
                {Object.entries(PARTICLE_MODES).map(([m, l]) => (
                  <option key={m} value={m}>
                    {l}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="icon-btn"
                aria-label="Delete particles key"
                data-tip="Delete"
                data-key="⌫"
                disabled={locked}
                onClick={() => delKeys()}
              >
                <Icon name="trash" />
              </button>
            </>
          )}
          {!block && !textBlk && !vidKey && !sprayKey && selKeys.length > 0 && (
            <>
              {selKeys.length > 1 && (
                <span className="m3-tl-count">
                  {selKeys.length} {eased.length ? 'keys' : 'motions'}
                </span>
              )}
              {graph &&
                one &&
                graphable(one.tr.prop) &&
                (Array.isArray(one.k.v) ? one.k.v : [one.k.v]).map(
                  (v, i, arr) => (
                    <span
                      key={i}
                      className="m3-tl-num"
                      aria-label={`${one.tr.prop === 'rotation' ? 'Turn' : PROPS[one.tr.kind][one.tr.prop]}${arr.length > 1 ? ` ${'XYZ'[i]}` : ''}`}
                    >
                      <Num
                        label={arr.length > 1 ? 'XYZ'[i] : ''}
                        value={v}
                        step={one.tr.prop === 'rotation' ? 5 : 0.1}
                        disabled={locked}
                        onCommit={(n) =>
                          put(
                            [
                              {
                                t: 'tlKey',
                                ...refOf(one),
                                value:
                                  arr.length > 1
                                    ? arr.map((w, j) => (j === i ? n : w))
                                    : n,
                              },
                            ],
                            'Key value',
                          )
                        }
                      />
                    </span>
                  ),
                )}
              {eased.length > 0 && (
                <select
                  className="input m3-tl-ease"
                  aria-label="Easing"
                  value={ease === null ? '' : isCurve(ease) ? 'custom' : ease}
                  disabled={locked}
                  onChange={(e) => {
                    const v = e.target.value;
                    const custom = v === 'custom';
                    if (custom) setCurveAt(e.currentTarget);
                    if (custom && ease && isCurve(ease)) return;
                    easeKeys(
                      custom ? curveString(curveFrom(ease ?? eased[0].k.e)) : v,
                    );
                  }}
                >
                  {ease === null && (
                    <option value="" disabled>
                      Mixed
                    </option>
                  )}
                  {Object.entries(EASE_LABELS).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              )}
              {ease && isCurve(ease) && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Edit curve"
                  data-tip="Edit curve"
                  aria-expanded={!!curveAt}
                  disabled={locked}
                  onClick={(e) => setCurveAt(curveAt ? null : e.currentTarget)}
                >
                  <Icon name="spline" />
                </button>
              )}
              {curveAt && ease && isCurve(ease) && (
                <CurvePop
                  anchor={curveAt}
                  value={ease}
                  onCommit={easeKeys}
                  onClose={closeCurve}
                />
              )}
              {one?.tr.prop === 'shot' && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Cut to it"
                  aria-pressed={!!one.k.cut}
                  data-tip={one.k.cut ? 'Cuts to it' : 'Moves to it'}
                  disabled={locked}
                  onClick={() =>
                    onKeys(
                      [one],
                      { t: 'tlCut', cut: !one.k.cut },
                      one.k.cut ? 'Move to it' : 'Cut to it',
                    )
                  }
                >
                  <Icon name="scissors" />
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label={selKeys.length > 1 ? 'Delete them' : 'Delete key'}
                data-tip="Delete"
                data-key="⌫"
                disabled={locked}
                onClick={() => delKeys()}
              >
                <Icon name="trash" />
              </button>
            </>
          )}
          <div className="m3-tl-key">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              aria-label={
                picked ? `Key ${displayName(picked)}` : 'Key the camera'
              }
              data-tip={
                picked
                  ? 'Key its place, turn and size'
                  : 'Key the camera as you see it'
              }
              data-key="K"
              disabled={locked}
              onClick={() =>
                picked
                  ? keyPart(['position', 'rotation', 'scale'])
                  : keyCamera(viewShot())
              }
            >
              <Icon name="diamond" />
              Key
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              aria-label="Key something else"
              aria-haspopup="menu"
              disabled={locked}
              onClick={keyMenu}
            >
              <Icon name="chev-d" />
            </button>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Presets"
            aria-haspopup="menu"
            data-tip="Presets"
            disabled={locked}
            onClick={presetMenu}
          >
            <Icon name="wand" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Render the timeline"
            data-tip="Render a video"
            disabled={locked || !hasKeys(tl)}
            onClick={() => onRender?.(shownId)}
          >
            <Icon name="video" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Timeline settings"
            aria-haspopup="menu"
            data-tip="Settings"
            disabled={locked}
            onClick={settingsMenu}
          >
            <Icon name="settings" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close the timeline"
            data-tip="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </div>
      </div>
      <div
        className={'m3-tl-body' + (graph ? ' is-graph' : '')}
        style={{ '--ruler': markers.length ? '34px' : '22px' }}
      >
        <div className="m3-tl-names">
          <div className="m3-tl-ruler-pad m3-tl-tools">
            <button
              type="button"
              className="icon-btn"
              aria-label="Snapping"
              aria-pressed={snap}
              data-tip="Snapping"
              data-key="N"
              onClick={() => setSnap(!snap)}
            >
              <Icon name="magnet" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Graph"
              aria-pressed={graph}
              data-tip="Graph"
              onClick={() => setGraph((g) => !g)}
            >
              <Icon name="chart-line" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Add marker"
              data-tip="Add marker"
              data-key="M"
              disabled={locked}
              onClick={addMarker}
            >
              <Icon name="bookmark" />
            </button>
            <span className="sp" />
            <button
              type="button"
              className="icon-btn"
              aria-label="Zoom out"
              data-tip="Zoom out"
              data-key="−"
              disabled={!win}
              onClick={() => zoomBy(1.5)}
            >
              <Icon name="zoom-out" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Zoom in"
              data-tip="Zoom in"
              data-key="+"
              disabled={span <= Math.min(length, 0.2) + 1e-6}
              onClick={() => zoomBy(1 / 1.5)}
            >
              <Icon name="zoom-in" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Fit"
              data-tip="Fit"
              disabled={!win}
              onClick={() => setWin(null)}
            >
              <Icon name="fit" />
            </button>
          </div>
          {groups.map((g) => {
            const open =
              !folded.has(g.key) &&
              g.kind !== 'camera' &&
              g.kind !== 'motion' &&
              g.kind !== 'text' &&
              g.kind !== 'video' &&
              g.kind !== 'particles';
            return (
              <div
                key={g.key}
                role="group"
                aria-label={
                  g.kind === 'text'
                    ? `${g.label} text animation`
                    : g.kind === 'video'
                      ? `${g.label} video`
                      : g.kind === 'particles'
                        ? `${g.label} particles`
                        : g.label
                }
              >
                <div
                  className={
                    'm3-tl-name is-group' +
                    ((g.kind === 'part' ||
                      g.kind === 'text' ||
                      g.kind === 'video' ||
                      g.kind === 'particles') &&
                    g.target === pickedFid
                      ? ' on'
                      : '')
                  }
                >
                  {g.kind !== 'camera' &&
                  g.kind !== 'motion' &&
                  g.kind !== 'text' &&
                  g.kind !== 'video' &&
                  g.kind !== 'particles' &&
                  g.rows.length > 0 ? (
                    <button
                      type="button"
                      className="m3-tl-fold"
                      aria-label={
                        open ? `Fold ${g.label}` : `Unfold ${g.label}`
                      }
                      aria-expanded={open}
                      onClick={() =>
                        setFolded((s) =>
                          s.has(g.key)
                            ? new Set([...s].filter((k) => k !== g.key))
                            : new Set([...s, g.key]),
                        )
                      }
                    >
                      <Icon name={open ? 'chev-d' : 'chev-r'} />
                    </button>
                  ) : (
                    <Icon
                      name={
                        g.kind === 'camera'
                          ? 'camera'
                          : g.kind === 'motion'
                            ? 'user'
                            : g.kind === 'text'
                              ? 'type'
                              : g.kind === 'video'
                                ? 'video'
                                : g.kind === 'particles'
                                  ? 'sparkle'
                                  : g.kind === 'light'
                                    ? 'sun'
                                    : g.kind === 'look'
                                      ? 'contrast'
                                      : 'cube'
                      }
                    />
                  )}
                  {g.kind === 'part' ||
                  g.kind === 'text' ||
                  g.kind === 'video' ||
                  g.kind === 'particles' ? (
                    <button
                      type="button"
                      className="m3-tl-pick lv-ellipsis"
                      onClick={() => onSelect(g.target)}
                    >
                      {g.label}
                    </button>
                  ) : (
                    <span className="lv-ellipsis">{g.label}</span>
                  )}
                </div>
                {open &&
                  g.rows.map((r) => {
                    const icon = (
                      <Icon
                        name={
                          g.kind === 'part'
                            ? PART_ICON[r.prop]
                            : g.kind === 'light'
                              ? 'sun'
                              : 'contrast'
                        }
                      />
                    );
                    // In the graph, a property that can be drawn is picked to show.
                    return graph ? (
                      <button
                        key={r.id}
                        type="button"
                        className={
                          'm3-tl-name is-prop' + (gRow === r.id ? ' on' : '')
                        }
                        aria-pressed={gRow === r.id}
                        disabled={!graphable(r.prop)}
                        onClick={() => setGraphRow(r.id)}
                      >
                        {icon}
                        <span className="lv-ellipsis">{r.label}</span>
                      </button>
                    ) : (
                      <div key={r.id} className="m3-tl-name is-prop">
                        {icon}
                        <span className="lv-ellipsis">{r.label}</span>
                      </div>
                    );
                  })}
              </div>
            );
          })}
        </div>
        <div className="m3-tl-win" ref={winEl}>
          <div
            className="m3-tl-lanes"
            ref={lanes}
            onPointerDown={down}
            onContextMenu={laneMenu}
          >
            <div className="m3-tl-ruler" onPointerDown={scrub}>
              {ticks.map((t) => (
                <span key={t} style={{ left: x(t) }}>
                  {t}
                </span>
              ))}
              {win && (
                <i
                  className="m3-tl-scroll"
                  style={{
                    left: `${(from / length) * 100}%`,
                    width: `${(span / length) * 100}%`,
                  }}
                  onPointerDown={panBar}
                />
              )}
              {/* The keys picked, first to last: its ends stretch them. */}
              {selKeys.length > 1 &&
                selHi - selLo > 1e-3 &&
                (() => {
                  const at = selKeys.map((s) => shownAt(s.id, s.k.t));
                  const [lo, hi] = [Math.min(...at), Math.max(...at)];
                  return (
                    <i
                      className="m3-tl-span"
                      style={{
                        left: x(lo),
                        width: `calc(${x(hi)} - ${x(lo)})`,
                      }}
                    >
                      <b
                        className="is-start"
                        role="presentation"
                        onPointerDown={(e) => stretchSel(e, 'start')}
                      />
                      <b
                        className="is-end"
                        role="presentation"
                        onPointerDown={(e) => stretchSel(e, 'end')}
                      />
                    </i>
                  );
                })()}
              {markers.map((m) => (
                <button
                  key={m.t}
                  type="button"
                  className="m3-tl-mark"
                  style={{
                    left: x(
                      drag?.mark !== undefined && near(drag.mark, m.t)
                        ? drag.to
                        : m.t,
                    ),
                  }}
                  aria-label={`Marker ${m.name} at ${fmt(m.t)}`}
                  onPointerDown={(e) => grabMark(e, m)}
                  onDoubleClick={() => !locked && setNaming(m.t)}
                  onContextMenu={(e) => markMenu(e, m)}
                >
                  <span>{m.name}</span>
                </button>
              ))}
              {naming !== null && markers.some((m) => near(m.t, naming)) && (
                <input
                  className="input m3-tl-mark-name"
                  aria-label="Marker name"
                  style={{ left: x(naming) }}
                  defaultValue={markers.find((m) => near(m.t, naming)).name}
                  maxLength={40}
                  autoFocus
                  onPointerDown={(e) => e.stopPropagation()}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    const m = markers.find((q) => near(q.t, naming));
                    setNaming(null);
                    if (m && name && name !== m.name)
                      put(
                        [{ t: 'tlMark', do: 'name', time: m.t, name }],
                        'Rename marker',
                      );
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      e.currentTarget.value = '';
                      e.currentTarget.blur();
                    }
                  }}
                />
              )}
            </div>
            {graph ? (
              <TimelineGraph
                tl={tl}
                row={gRow}
                from={from}
                span={span}
                ticks={ticks}
                locked={locked}
                isOn={isOn}
                shownAt={shownAt}
                press={press}
                shifter={shifter}
                dragFrom={dragFrom}
                put={put}
              />
            ) : (
              groups.map((g) => {
                const open = !folded.has(g.key) && g.kind !== 'camera';
                if (g.kind === 'motion') {
                  const row = g.rows[0];
                  return (
                    <div key={g.key} className="m3-tl-lane is-group is-motion">
                      {/* Each motion from its time for as long as it plays. */}
                      {row?.keys.map((k) => {
                        const t = shownAt(row.id, k.t);
                        const moving = drag?.keys?.some(
                          (p) => p.id === row.id && near(p.t, k.t),
                        );
                        const len =
                          drag?.blk &&
                          drag.blk.id === row.id &&
                          near(drag.blk.t, k.t)
                            ? drag.len
                            : moving
                              ? k.v.len * drag.scale
                              : k.v.len;
                        return (
                          <span
                            key={'m' + k.t}
                            role="button"
                            tabIndex={-1}
                            data-id={row.id}
                            data-t={k.t}
                            className={
                              'm3-tl-blk' + (isOn(row.id, k.t) ? ' on' : '')
                            }
                            style={{
                              left: x(t),
                              width: `calc(${x(t + len)} - ${x(t)})`,
                            }}
                            aria-label={`${k.v.clip} at ${fmt(k.t)} for ${len} s`}
                            onPointerDown={(e) =>
                              grab(e, [{ id: row.id, t: k.t }])
                            }
                          >
                            <span className="lv-ellipsis">
                              {k.v.clip}
                              {k.v.speed !== 1 ? ` · ${k.v.speed}×` : ''}
                            </span>
                            <i
                              className="m3-tl-blk-end"
                              aria-hidden="true"
                              onPointerDown={(e) => stretch(e, row, k)}
                            />
                          </span>
                        );
                      })}
                      {!row && (
                        <span className="m3-tl-hint">
                          Key › Motion plays one of {g.label}’s motions from the
                          playhead.
                        </span>
                      )}
                    </div>
                  );
                }
                if (g.kind === 'text') {
                  const row = g.rows[0];
                  const anim = anims[g.target];
                  return (
                    <div
                      key={g.key}
                      className="m3-tl-lane is-group is-motion is-text"
                    >
                      {/* Each animation from its time for as long as it takes. */}
                      {row?.keys.map((k) => {
                        const t = shownAt(row.id, k.t);
                        const len = anim
                          ? Math.max(0.1, textAnimLength(anim))
                          : k.v.len;
                        const what = `${anim ? TEXT_STYLES[anim.style].label : 'Text'} ${k.v.mode}`;
                        return (
                          <span
                            key={'x' + k.t}
                            role="button"
                            tabIndex={-1}
                            data-id={row.id}
                            data-t={k.t}
                            className={
                              'm3-tl-blk' +
                              (isOn(row.id, k.t) ? ' on' : '') +
                              (k.v.mode === 'out' ? ' is-out' : '')
                            }
                            style={{
                              left: x(t),
                              width: `calc(${x(t + len)} - ${x(t)})`,
                            }}
                            aria-label={`${what} at ${fmt(k.t)} for ${Math.round(len * 100) / 100} s`}
                            onPointerDown={(e) =>
                              grab(e, [{ id: row.id, t: k.t }])
                            }
                          >
                            <span className="lv-ellipsis">{what}</span>
                          </span>
                        );
                      })}
                      {!row && (
                        <span className="m3-tl-hint">
                          Key › Text plays {g.label}’s letters in or out from
                          the playhead.
                        </span>
                      )}
                    </div>
                  );
                }
                if (g.kind === 'video') {
                  const row = g.rows[0];
                  const vid = shows[g.target];
                  return (
                    <div
                      key={g.key}
                      className="m3-tl-lane is-group is-motion is-video"
                    >
                      {/* Each play from its key to the next (or its end, once); a pause or a stop where it is. */}
                      {row?.keys.map((k, i) => {
                        const t = shownAt(row.id, k.t);
                        const next = row.keys[i + 1];
                        const until = Math.min(
                          next ? shownAt(row.id, next.t) : length,
                          vid && !vid.loop && vid.duration
                            ? t + vid.duration
                            : Infinity,
                          length,
                        );
                        const plays = k.v.mode === 'play';
                        return (
                          <span
                            key={'v' + k.t}
                            role="button"
                            tabIndex={-1}
                            data-id={row.id}
                            data-t={k.t}
                            className={
                              'm3-tl-blk' +
                              (isOn(row.id, k.t) ? ' on' : '') +
                              (plays ? '' : ' is-mark')
                            }
                            style={
                              plays
                                ? {
                                    left: x(t),
                                    width: `calc(${x(Math.max(until, t + 0.05))} - ${x(t)})`,
                                  }
                                : { left: x(t) }
                            }
                            aria-label={`${VIDEO_MODES[k.v.mode]} at ${fmt(k.t)}`}
                            onPointerDown={(e) =>
                              grab(e, [{ id: row.id, t: k.t }])
                            }
                          >
                            <span className="lv-ellipsis">
                              {plays
                                ? `${VIDEO_MODES.play}${vid ? ` · ${vid.name}` : ''}`
                                : VIDEO_MODES[k.v.mode]}
                            </span>
                          </span>
                        );
                      })}
                      {!row && (
                        <span className="m3-tl-hint">
                          Key › Video plays, pauses or stops {g.label}’s video
                          at the playhead.
                        </span>
                      )}
                    </div>
                  );
                }
                if (g.kind === 'particles') {
                  const row = g.rows[0];
                  return (
                    <div
                      key={g.key}
                      className="m3-tl-lane is-group is-motion is-video"
                    >
                      {/* Each start up to the next key (or its end); a stop, a pause or a clear where it is. */}
                      {row?.keys.map((k, i) => {
                        const t = shownAt(row.id, k.t);
                        const next = row.keys[i + 1];
                        const until = Math.min(
                          next ? shownAt(row.id, next.t) : length,
                          length,
                        );
                        const plays = k.v.mode === 'play';
                        return (
                          <span
                            key={'p' + k.t}
                            role="button"
                            tabIndex={-1}
                            data-id={row.id}
                            data-t={k.t}
                            className={
                              'm3-tl-blk' +
                              (isOn(row.id, k.t) ? ' on' : '') +
                              (plays ? '' : ' is-mark')
                            }
                            style={
                              plays
                                ? {
                                    left: x(t),
                                    width: `calc(${x(Math.max(until, t + 0.05))} - ${x(t)})`,
                                  }
                                : { left: x(t) }
                            }
                            aria-label={`${PARTICLE_MODES[k.v.mode]} at ${fmt(k.t)}`}
                            onPointerDown={(e) =>
                              grab(e, [{ id: row.id, t: k.t }])
                            }
                          >
                            <span className="lv-ellipsis">
                              {PARTICLE_MODES[k.v.mode]}
                            </span>
                          </span>
                        );
                      })}
                      {!row && (
                        <span className="m3-tl-hint">
                          Key › Particles starts, stops, pauses or clears{' '}
                          {g.label}’s particles at the playhead.
                        </span>
                      )}
                    </div>
                  );
                }
                if (g.kind === 'camera') {
                  const row = g.rows[0];
                  return (
                    <div key={g.key} className="m3-tl-lane is-group is-camera">
                      {row?.keys.map((k, i) => {
                        const next = row.keys[i + 1];
                        const t = shownAt(row.id, k.t);
                        return (
                          <span key={'c' + k.t}>
                            {/* Each shot from its key to the next, named for its camera. */}
                            <i
                              className={
                                'm3-tl-shot' + (k.v.camera ? '' : ' is-view')
                              }
                              style={{
                                left: x(t),
                                width: `calc(${x(next ? shownAt(row.id, next.t) : length)} - ${x(t)})`,
                              }}
                            >
                              {camName(k)}
                            </i>
                            {keyButton(row, k)}
                          </span>
                        );
                      })}
                    </div>
                  );
                }
                // The group's row: a key wherever any of its own are, pressed
                // to pick (and drag) them all.
                const sums = new Map();
                for (const r of g.rows)
                  for (const k of r.keys) {
                    const at = r4(shownAt(r.id, k.t));
                    sums.set(at, [
                      ...(sums.get(at) || []),
                      { id: r.id, t: k.t },
                    ]);
                  }
                return (
                  <div key={g.key}>
                    <div className="m3-tl-lane is-group">
                      {[...sums].map(([at, picks]) => (
                        <i
                          key={at}
                          role="presentation"
                          data-g={g.key}
                          data-t={picks[0].t}
                          className={
                            'm3-tl-sum' +
                            (picks.every((p) => isOn(p.id, p.t)) ? ' on' : '')
                          }
                          style={{ left: x(at) }}
                          onPointerDown={(e) => grab(e, picks)}
                        />
                      ))}
                      {!g.rows.length && (
                        <span className="m3-tl-hint">
                          Move, turn, size or recolour it: each change is a key
                          at the playhead.
                        </span>
                      )}
                    </div>
                    {open &&
                      g.rows.map((r) => (
                        <div key={r.id} className="m3-tl-lane">
                          {r.keys.map((k) => keyButton(r, k))}
                        </div>
                      ))}
                  </div>
                );
              })
            )}
            {empty && !graph && (
              <p className="m3-tl-empty">
                Pick a part and move, turn, size or recolour it: each change is
                a key at the playhead. The arrow beside Key keys the camera,
                cuts to a camera, plays a motion, or keys a light or the look.
                Presets animate the part picked in one go.
              </p>
            )}
            {markers.map((m) => (
              <i
                key={'ml' + m.t}
                className="m3-tl-markline"
                style={{
                  left: x(
                    drag?.mark !== undefined && near(drag.mark, m.t)
                      ? drag.to
                      : m.t,
                  ),
                }}
              />
            ))}
            {drag?.snapAt != null && (
              <i className="m3-tl-snapline" style={{ left: x(drag.snapAt) }} />
            )}
            {box && (
              <i
                className="m3-tl-box"
                style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
              />
            )}
            <div className="m3-tl-head" style={{ left: x(time) }} />
          </div>
        </div>
      </div>
    </div>
  );
}
