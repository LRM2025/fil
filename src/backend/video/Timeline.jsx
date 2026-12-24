import {
  Fragment,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { Icon, KCOL, useUI } from '../ui.jsx';
import * as E from './edit.js';
import { toRecord } from './record.js';
import ZoomStrip from './ZoomStrip.jsx';
import { isScreen } from './screenFx.js';
import {
  TRANSITIONS,
  TRANS_DUR,
  KEYABLE,
  keyTimes,
  valueAt,
  withKey,
  withoutKey,
} from './frame.js';
import { easeAt, moveKeys } from './keys.js';
import { inEnd, outStart } from './anims.js';
import { EasePop } from './EaseEditor.jsx';
import { gainPoints, volPoints } from './mix.js';
import { PEAK_RATE } from './media.js';
import { capOf } from './captions.js';
import { CaptionsRow, CAP_ROW_H } from './CaptionsPanel.jsx';
import { ChaptersRow, CH_ROW_H } from './ChaptersPanel.jsx';
import { scrollToShow, spanAt, spanView } from './chapterMarks.js';
import { leaveField } from './typing.js';
import { follow } from './follow.js';
import { splitRoom, splitsOf } from './splits.js';
import {
  SPEED_MAX,
  SPEED_MIN,
  fileAt,
  overrun,
  partOf,
  rampKey,
  ramped,
  speedAt,
} from './speedMap.js';
import TimeField from './TimeField.jsx';
import { canExpand, foldsOf, tieOf } from './sceneFold.js';
import { MARKS, markFit, marksOf } from './clipMarks.js';
import { eyesMaking, hearEyes } from './EyeContactSection.jsx';
import {
  fadeWidth,
  keyPlace,
  lanesAt,
  lanesNear,
  wheelStep,
  zoomAbout,
  ZOOM_STEP,
} from './wheelZoom.js';
import { MarkerFlags } from './MarkersRuler.jsx';
import { stillNow } from './freezeStill.js';
import { markerOfSel, colorOf } from './markers.js';
import {
  rollAt,
  rollRoom,
  rollCut,
  slipClip,
  slipRoom,
  whyNoSlip,
} from './slipRoll.js';
import { mattesOf, throughOf } from './trackMattes.js';
import {
  LANE_SIZES,
  SIZE_NAMES,
  foldName,
  foldPick,
  foldSlot,
  foldedIn,
  hearLanes,
  keepPlace,
  laneRows,
  laneSize,
  placeOf,
  setFolded,
  setLaneSize,
  storyLane,
  storyTop,
} from './laneView.js';

/* The video editor's timeline (VideoEditor.jsx): a lane for each kind
   (words, pictures, videos, sound; more of a kind when clips overlap),
   clips as bars to move, trim and cut, each showing its frames, picture,
   words or waveform; the ruler (with comments at their moments, `marks`)
   and playhead; the cuts between scenes,
   where transitions go; and over them all, the chapters (ChaptersPanel.jsx)
   and the captions (CaptionsPanel.jsx).
   A video's or a sound's volume is a line over its waves to drag, with its
   keyframes on it, and music shows where it goes quieter under voices
   (mix.js). Clips snap to each other, the playhead and the start; ⌘ and
   the wheel zoom about the pointer. What's marked In to Out (`io`) shows
   on the ruler, its ends dragged; a J or L cut (splits.js) shows at its
   cut, the sound crossing it drawn there, its end dragged. `zoomer`
   (a ref) gets zoomTo(a, b): a span (a chapter) eased in to fill the view;
   `revealer` (a ref) gets reveal(t): a time out of the view brought into it.
   An HTML scene has a twirl at its start: expanded into its layers, they
   show on lanes under its group's bar, over the scene; collapsed with
   changes to them, those lanes fold away and the group is one bar on the
   scene's lane (sceneFold.js). Markers (MarkersRuler.jsx) are flags on
   the ruler. With the Slip tool (Y) a clip dragged plays another part of
   its file where it is, its frames sliding under it; with Roll (T) the
   cut between two clips that touch is dragged, one longer as the other
   gets shorter (slipRoll.js); V goes back to Select. The lanes are Small,
   Medium or Large, and a run of lanes of one kind folds into one short row
   of thin bars, in this browser only (laneView.js); they open scrolled to
   the story. */

export const HEAD_W = 172;
/** What's being dragged in from the media panel ({ kind, dur }): a drag's
    data can't be read until it's dropped. */
export const carrying = { item: null, trans: null };
const RULER_H = 28;
const PAD = 14;
const ICON = {
  group: 'group',
  text: 'type',
  shape: 'square',
  image: 'image',
  video: 'film',
  audio: 'music',
};
const REC_ICON = { cam: 'webcam', screen: 'monitor', mic: 'mic' };
const COLOR = {
  group: 'var(--accent)',
  text: 'var(--fg-2)',
  shape: 'var(--c3)',
  image: KCOL.image,
  video: KCOL.video,
  audio: KCOL.audio,
};
// The timeline's tools: [id, name, icon, key].
const TOOLS = [
  ['select', 'Select', 'pointer', 'V'],
  ['slip', 'Slip', 'slip', 'Y'],
  ['roll', 'Roll', 'roll', 'T'],
];
// Pixels a second, zoomed out (an hour across a laptop's timeline) to in.
export const MIN_PPS = 0.3,
  MAX_PPS = 800;
// Ruler steps (seconds), the one used being the first at least LABEL_PX apart.
const STEPS = [
  1 / 30,
  1 / 15,
  0.1,
  0.2,
  0.5,
  1,
  2,
  5,
  10,
  15,
  30,
  60,
  120,
  300,
  600,
];
const LABEL_PX = 76;
const SNAP_PX = 8;
// How near a cut (px) the Roll tool takes it.
const ROLL_PX = 7;
// A press on a folded row picks a clip this near it in time (px).
const FOLD_SLACK_PX = 4;
// How long a zoom to a span (zoomTo) takes, in ms; a step that takes
// longer than SLOW_MS to draw (a long edit, a slow machine) jumps the rest.
const GLIDE_MS = 260,
  SLOW_MS = 50;
// How long the wheel's still before its zoom is the editor's.
const SETTLE_MS = 180;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
// No lanes soloed.
const NO_SOLO = [];
// A lane this tall or taller has its head's buttons under its name, not
// over it.
const TALL = 48;
// No time in view: a row scrolled far out of sight draws nothing.
const AWAY = { from: 0, to: -1 };
// The view at `left` and `width`: the same one if that's where it is (under a
// pixel off, a scroll the browser rounded), so nothing's drawn again for it.
const seenAt = (v, left, width) =>
  Math.abs(v.left - left) < 1 && v.width === width ? v : { left, width };
/** A time on the ruler: 0:05, 1:20, or 0:01.50 (hundredths, as the
    time under the frame reads; frames there had read 1.5 s as 0:01.15)
    close up. */
export function tickLabel(t, step) {
  const m = Math.floor(t / 60 + 1e-9),
    s = Math.floor((t % 60) + 1e-9);
  const base = `${m}:${String(s).padStart(2, '0')}`;
  if (step >= 1) return base;
  const cs = Math.round((t - Math.floor(t + 1e-9)) * 100);
  return cs ? `${base}.${String(Math.min(99, cs)).padStart(2, '0')}` : base;
}

export default function Timeline({
  edit,
  sel,
  ops,
  clock,
  playing,
  pps: keptPps,
  setPps: keepPps,
  snap,
  setSnap,
  autoKey,
  setAutoKey,
  store,
  nameOf,
  tick,
  height,
  onResize,
  cues = [],
  capCan,
  can = true,
  cutRange,
  cutBands,
  clipMenu,
  spaceMenu,
  mix,
  marks,
  io,
  loop,
  setLoop,
  zoomer,
  revealer,
  solo = NO_SOLO,
  tool = 'select',
  setTool,
  node,
  fitter,
  settler,
  onWidth,
}) {
  const { openMenu } = useUI();
  // The wheel's zoom while it goes on, drawn here alone, the editor's
  // (`keptPps`) set once it stops: the whole editor drawn again on each of
  // its steps cost a long edit's frames. Any other zoom ends it.
  const [wheelPps, setWheelPps] = useState(null);
  const pps = wheelPps ?? keptPps;
  // How much of what's out of view near it is drawn (`near`, `laneIn`):
  // none while the wheel zooms, then an eighth more each frame.
  const [wide, setWide] = useState(1);
  useEffect(() => {
    if (wheelPps != null || wide >= 1) return;
    const raf = requestAnimationFrame(() =>
      setWide((k) => Math.min(1, k + 0.125)),
    );
    return () => cancelAnimationFrame(raf);
  }, [wheelPps, wide]);
  const wheeling = useRef({
    log: 0,
    x: 0,
    raf: 0,
    held: null,
    settle: 0,
    sent: null,
  });
  const setPps = (v) => {
    clearTimeout(wheeling.current.settle);
    wheeling.current.settle = 0;
    setWheelPps(null);
    keepPps(v);
  };
  // The lanes' size, and the runs of them folded in this edit, in this
  // browser (laneView.js).
  const size = useSyncExternalStore(hearLanes, laneSize);
  const folded = useSyncExternalStore(hearLanes, () => foldedIn(node));
  const LH = LANE_SIZES[size];
  const scroller = useRef(null);
  const [view, setView] = useState({ left: 0, width: 800 });
  const [lanesIn, setLanesIn] = useState(() => lanesAt(null, 0, height));
  const [drag, setDrag] = useState(null); // { snapAt, marquee: {x0,y0,x1,y1}, drop: { t, lane, dur, kind } }
  const len = E.lengthOf(edit);
  const W = Math.max(
    view.width - HEAD_W,
    PAD * 2 + (len + Math.max(6, len * 0.3)) * pps,
  );
  const x = (t) => PAD + t * pps;
  const tAt = (clientX) => {
    const r = scroller.current.getBoundingClientRect();
    return Math.max(
      0,
      (clientX - r.left + scroller.current.scrollLeft - HEAD_W - PAD) / pps,
    );
  };
  const fps = edit.fps || 30;
  const selSet = useMemo(() => new Set(sel), [sel]);
  // A filmstrip's frames or a scene's newest as they're made: its clip's
  // face drawn again, a few times a second, nothing else.
  const [coming, setComing] = useState(0);
  useEffect(() => store.hearProgress(() => setComing((n) => n + 1)), [store]);
  // What's been done to each clip, marked by its name (clipMarks.js): its
  // file's model, and eye contact on its way, told by its runs.
  const eyesNow = useSyncExternalStore(hearEyes, eyesMaking);
  const markInfo = useMemo(() => {
    const making = new Set(eyesNow.split(' '));
    return {
      model: (id) => store.asset?.(id)?.model || '',
      eyes: (id) => making.has(id),
    };
  }, [eyesNow, store]);

  // The lanes, top to bottom (under the chapters' and captions' rows), and
  // where each starts.
  const capRow = !!capOf(edit)?.file;
  const chRow = !!edit.chapters?.length;
  // Scenes collapsed with changes to their layers (sceneFold.js): what's
  // not drawn, and each one's bar on its scene's lane.
  const folds = useMemo(() => foldsOf(edit, sel), [edit, sel]);
  const rows = useMemo(() => {
    let y =
      RULER_H +
      (edit.chapters?.length ? CH_ROW_H : 0) +
      (capOf(edit)?.file ? CAP_ROW_H : 0);
    // Lanes of recordings (a camera's), with their own mark.
    const recs = E.recLanes(edit);
    // Lanes holding only what's folded away aren't shown; those holding
    // only an expanded scene's layers are its, under its group's bar.
    const on = new Map();
    for (const c of edit.clips)
      on.get(c.track)?.push(c) ?? on.set(c.track, [c]);
    const layer = (c) => {
      const g = c.grp && E.groupOf(edit, c);
      return !!g && !g.shut && g.of !== c.id && !!tieOf(edit, g);
    };
    const shown = edit.tracks
      .map((t, ix) => [t, ix])
      .filter(([t]) => {
        const list = on.get(t.id) || [];
        return !(
          folds.hidden.size &&
          list.length &&
          !folds.bars.has(t.id) &&
          list.every((c) => folds.hidden.has(c.id))
        );
      });
    // (Named, and numbered "Text 2", among those shown.)
    const seen =
      shown.length < edit.tracks.length
        ? { ...edit, tracks: shown.map(([t]) => t) }
        : edit;
    const ixOf = new Map(shown.map(([t, ix]) => [t.id, ix]));
    // Each lane, or a run of them folded into one short row (`fold`, its
    // lanes; `ix` to `last` their places); a run's first lane, `run`, its
    // lanes' ids, to fold them from its head.
    return laneRows(seen, seen.tracks, folded).map(
      ({ tracks, fam, fold, run }) => {
        const t = tracks[0];
        const ix = ixOf.get(t.id);
        if (fold) {
          const r = {
            track: t,
            ix,
            last: ixOf.get(tracks.at(-1).id),
            y,
            h: LH.fold,
            name: foldName(fam, tracks.length),
            rec: recs.get(t.id) || null,
            fold: tracks,
          };
          y += r.h;
          return r;
        }
        const list = on.get(t.id) || [];
        const h = LH[t.kind];
        const r = {
          track: t,
          ix,
          y,
          h,
          name: E.laneName(seen, t),
          rec: recs.get(t.id) || null,
          inner: list.length > 0 && list.every(layer),
          run,
        };
        y += h;
        return r;
      },
    );
  }, [edit, folds, folded, LH]);
  // Each lane's row (a folded lane's: its run's).
  const rowOf = useMemo(
    () =>
      new Map(rows.flatMap((r) => (r.fold || [r.track]).map((t) => [t.id, r]))),
    [rows],
  );
  const bottom = rows.length ? rows.at(-1).y + rows.at(-1).h : RULER_H;
  const rowAt = (clientY) => {
    const r = scroller.current.getBoundingClientRect();
    const y = clientY - r.top + scroller.current.scrollTop;
    return rows.find((row) => y >= row.y && y < row.y + row.h) || null;
  };
  // The clip a press at `clientX`, `clientY` on a folded row picks: the
  // lane's under it, else the nearest lane's playing there (laneView.js
  // foldPick), as each lane's slot can be about a pixel.
  const foldAt = (clientX, clientY) => {
    const row = rowAt(clientY);
    if (!row?.fold) return null;
    const y =
      clientY -
      scroller.current.getBoundingClientRect().top +
      scroller.current.scrollTop -
      row.y;
    return foldPick(
      row.fold,
      row.h,
      y,
      tAt(clientX),
      FOLD_SLACK_PX / pps,
      (id) => onLane.get(id),
      folds.hidden,
    );
  };

  // The lanes scrolled to the story's (storyLane) and the sound under it,
  // rather than the empty lanes at the top; or, scrolled up or down by hand
  // in this tab before, to where they were (laneView.js placeOf). As it
  // opens (`open`), and on Fit, where a place by hand stays as it is.
  const toStory = (open) => {
    const el = scroller.current;
    const kept = placeOf(node);
    if (kept != null) {
      if (open) el.scrollTop = kept;
      return;
    }
    const row = rowOf.get(storyLane(edit));
    if (row) el.scrollTop = storyTop(row.y, bottom, el.clientHeight, RULER_H);
  };
  useLayoutEffect(() => toStory(true), []);
  // Fitted (VideoEditor's fitView): the zoom it's setting and the start
  // landing together; and with `story`, the lanes scrolled to it.
  if (fitter)
    fitter.current = (next, story) => {
      const el = scroller.current;
      if (!el) return;
      cancelAnimationFrame(glide.current);
      cancelAnimationFrame(landing.current);
      if (next === lastPps.current) {
        el.scrollLeft = 0;
        setView((v) => seenAt(v, 0, v.width));
      } else aim.current = { pps: next, left: 0 };
      if (story) toStory(false);
    };
  // Its width, for fitting the edit to it (VideoEditor's onWidth).
  const widthTo = useRef(onWidth);
  widthTo.current = onWidth;
  // Where the view is, for the filmstrips drawn only where they show.
  useLayoutEffect(() => {
    const el = scroller.current;
    let w = 0;
    const measure = () => {
      setView((v) => seenAt(v, el.scrollLeft, el.clientWidth));
      setLanesIn((b) => lanesAt(b, el.scrollTop, el.clientHeight));
      if (el.clientWidth !== w) widthTo.current?.((w = el.clientWidth));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  // Scrolled up or down by hand (the wheel, the scrollbar, a finger), not by
  // the timeline itself: that place is kept for this edit for the rest of
  // the tab's session (laneView.js keepPlace).
  useEffect(() => {
    const el = scroller.current;
    let hand = 0;
    let top = el.scrollTop;
    const wheel = (e) => {
      if (
        !(e.ctrlKey || e.metaKey || e.shiftKey) &&
        Math.abs(e.deltaY) > Math.abs(e.deltaX)
      )
        hand = performance.now() + 400;
    };
    // (A press on the scroller itself is on its scrollbar.)
    const press = (e) => e.target === el && (hand = Infinity);
    const finger = () => (hand = Infinity);
    const off = () => hand === Infinity && (hand = performance.now() + 1000);
    const scrolled = () => {
      if (el.scrollTop !== top && performance.now() < hand)
        keepPlace(node, el.scrollTop);
      top = seenTop.current = el.scrollTop;
    };
    el.addEventListener('wheel', wheel, { passive: true });
    el.addEventListener('pointerdown', press);
    el.addEventListener('touchstart', finger, { passive: true });
    window.addEventListener('pointerup', off);
    window.addEventListener('touchend', off);
    el.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('pointerdown', press);
      el.removeEventListener('touchstart', finger);
      window.removeEventListener('pointerup', off);
      window.removeEventListener('touchend', off);
      el.removeEventListener('scroll', scrolled);
    };
  }, [node]);
  // Lanes sized again or folded: the lane at the top of the view stays
  // there, rather than the view landing among others. (Where it was
  // scrolled to before, `seenTop`: smaller lanes have already pulled it up.)
  const lastRows = useRef(rows);
  const seenTop = useRef(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    const top = seenTop.current;
    const was = lastRows.current.find((r) => r.y + r.h > top + RULER_H);
    if (!was || !top) return;
    const now = rowOf.get(was.track.id);
    if (!now) return;
    el.scrollTop = seenTop.current = Math.max(
      0,
      now.y - RULER_H + ((top + RULER_H - was.y) / was.h) * now.h,
    );
    if (placeOf(node) != null) keepPlace(node, el.scrollTop);
  }, [size, folded]);
  useLayoutEffect(() => {
    lastRows.current = rows;
  });

  // ⌘ or ctrl and the wheel (or a pinch) zoom about the pointer: a frame's
  // events gathered and landed once, the zoom and the scroll together (the
  // effect below, drawn in that same frame). (wheelZoom.js) Here alone
  // (`wheelPps`) until it's still for SETTLE_MS.
  const zoomRef = useRef();
  zoomRef.current = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const el = scroller.current;
    const w = wheeling.current;
    w.log += wheelStep(e.deltaY, e.deltaMode, el.clientHeight);
    w.x = e.clientX;
    w.raf ||= requestAnimationFrame(() => {
      const px = clamp(
        w.x - el.getBoundingClientRect().left - HEAD_W,
        0,
        el.clientWidth - HEAD_W,
      );
      const was = lastPps.current;
      w.held = zoomAbout(w.held, { pps: was, left: el.scrollLeft, px }, w.log, {
        pad: PAD,
        min: MIN_PPS,
        max: MAX_PPS,
      });
      w.log = w.raf = 0;
      if (w.held.pps === was) return;
      const left = Math.max(0, w.held.left);
      aim.current = { pps: w.held.pps, left };
      flushSync(() => {
        setView((v) => seenAt(v, left, v.width));
        setWheelPps(w.held.pps);
        setWide(0);
      });
      clearTimeout(w.settle);
      w.settle = setTimeout(() => {
        w.settle = 0;
        w.sent = w.held.pps;
        keepPps(w.held.pps);
        setWheelPps(null);
      }, SETTLE_MS);
    });
  };
  // The wheel's zoom kept now, not once it's still (`settler`, a ref the
  // editor calls first when it zooms by a key or fits): what it does next
  // is from the zoom that's showing.
  if (settler)
    settler.current = () => {
      const w = wheeling.current;
      if (!w.settle) return;
      clearTimeout(w.settle);
      w.settle = 0;
      w.sent = w.held.pps;
      keepPps(w.held.pps);
      setWheelPps(null);
    };
  // Zoomed elsewhere while the wheel's zoom is held
  // here: that zoom, not the wheel's.
  useLayoutEffect(() => {
    const w = wheeling.current;
    if (keptPps === w.sent || !w.settle) return;
    clearTimeout(w.settle);
    w.settle = 0;
    setWheelPps(null);
  }, [keptPps]);
  useEffect(() => {
    const el = scroller.current;
    const w = wheeling.current;
    const wheel = (e) => zoomRef.current(e);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', wheel);
      cancelAnimationFrame(w.raf);
      w.log = w.raf = 0;
      // (Put away mid-wheel: its zoom kept all the same.)
      if (w.settle) keepPps(w.held.pps);
      clearTimeout(w.settle);
    };
  }, []);
  // Zoomed from elsewhere (the bar's buttons, keys): the playhead stays put.
  // Zoomed to a span (zoomTo) or by the wheel: the scroll it lands on at that
  // zoom.
  const lastPps = useRef(pps);
  const aim = useRef(null);
  const landing = useRef(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    const was = lastPps.current;
    lastPps.current = pps;
    const to = aim.current;
    aim.current = null;
    if (to?.pps === pps) {
      // (Held short while the lanes are still their old width, as with
      // reduced motion, where every change eases over a millisecond: again
      // on the next frames.)
      cancelAnimationFrame(landing.current);
      const land = (n) => {
        el.scrollLeft = to.left;
        if (n && Math.abs(el.scrollLeft - to.left) > 1)
          landing.current = requestAnimationFrame(() => land(n - 1));
      };
      land(3);
    } else if (was !== pps && !drag) {
      const t = clock.get();
      const px = PAD + t * was - el.scrollLeft;
      if (px >= 0 && px <= el.clientWidth - HEAD_W)
        el.scrollLeft = Math.max(0, PAD + t * pps - px);
    }
    // (What's drawn where the view has just gone, not where it was: no frame
    // with the lanes empty.)
    setView((v) => seenAt(v, el.scrollLeft, v.width));
  }, [pps]);
  // `a` to `b` seconds (a chapter double-clicked, Z) filling the view,
  // its ends gliding out to its edges (at once with reduced motion). The
  // wheel or a press on the lanes stops it where it is.
  const glide = useRef(0);
  const zoomTo = (a, b) => {
    const el = scroller.current;
    if (!el || !(b > a)) return;
    cancelAnimationFrame(glide.current);
    cancelAnimationFrame(landing.current);
    cancelAnimationFrame(wheeling.current.raf);
    wheeling.current.log = wheeling.current.raf = 0;
    const from = { pps, left: el.scrollLeft };
    const to = spanView(a, b, el.clientWidth - HEAD_W, {
      pad: PAD,
      min: MIN_PPS,
      max: MAX_PPS,
    });
    // (Each step's zoom and scroll land together: the effect above.)
    const go = (v) => {
      aim.current = v.pps === lastPps.current ? null : v;
      if (!aim.current) el.scrollLeft = v.left;
      setPps(v.pps);
    };
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // At that zoom already: only scrolled there.
    if (Math.abs(to.pps / from.pps - 1) < 1e-6)
      return el.scrollTo({
        left: to.left,
        behavior: still ? 'auto' : 'smooth',
      });
    if (still) return go(to);
    const t0 = performance.now();
    let last = 0;
    const step = (now) => {
      const k =
        last && now - last > SLOW_MS ? 1 : clamp((now - t0) / GLIDE_MS, 0, 1);
      last = now;
      go(spanAt(a, b, from, to, 1 - (1 - k) ** 3, PAD));
      if (k < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  };
  if (zoomer) zoomer.current = zoomTo;
  // `t` seconds in view: in the middle of it, if it's out of it. At once, as
  // the playhead jumps (gliding there, a long edit would draw every clip it
  // passes).
  const reveal = (t) => {
    const el = scroller.current;
    if (!el) return;
    cancelAnimationFrame(glide.current);
    cancelAnimationFrame(landing.current);
    el.scrollLeft = scrollToShow(
      t,
      pps,
      el.scrollLeft,
      el.clientWidth - HEAD_W,
      { pad: PAD },
    );
    setView((v) => seenAt(v, el.scrollLeft, v.width));
  };
  if (revealer) revealer.current = reveal;
  useEffect(() => {
    const el = scroller.current;
    const stop = () => {
      cancelAnimationFrame(glide.current);
      cancelAnimationFrame(landing.current);
    };
    el.addEventListener('wheel', stop, { passive: true });
    el.addEventListener('pointerdown', stop);
    return () => {
      stop();
      el.removeEventListener('wheel', stop);
      el.removeEventListener('pointerdown', stop);
    };
  }, []);

  // ` held (Final Cut's key): a scene drags alone, leaving what plays
  // during it where it is. Pressed or let go mid-drag, the drag redraws.
  const grave = useRef(false);
  const redrag = useRef(null);
  useEffect(() => {
    const key = (e) => {
      if (e.code !== 'Backquote' && e.key !== '`') return;
      const down = e.type === 'keydown';
      if (redrag.current) e.preventDefault();
      if (grave.current === down) return;
      grave.current = down;
      redrag.current?.();
    };
    const blur = () => (grave.current = false);
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
    };
  }, []);

  /* Pointer: clips move and trim; empty lanes select by marquee (a click
     there moves the playhead); the ruler scrubs. */
  // An In or Out on the ruler dragged (`side` 0 or 1), snapping as clips do.
  const dragMark = (e, side) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    follow(
      el,
      (ev) => {
        let t = tAt(ev.clientX);
        if (snap && !ev.metaKey)
          t = E.snapTo(t, E.snapTimes(edit, clock.get()), SNAP_PX / pps)[0];
        ops.mark(side, t);
      },
      () => {},
    );
  };
  const scrub = (e) => {
    if (e.button !== 0) return;
    leaveField();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    // Playing stops while it's held, so the playhead stays under the
    // pointer, and goes on from where it's let go.
    const resume = ops.hold();
    const to = (ev) => ops.seek(Math.round(tAt(ev.clientX) * fps) / fps);
    to(e);
    follow(el, to, resume);
  };

  // A lane's head dragged up or down: a line shows the place between lanes
  // it'd go to (kept to E.laneRoom: what's seen stays above the sound), and
  // letting go puts it there, drawn over every lane under it. Esc puts it
  // back.
  const [laneDrag, setLaneDrag] = useState(null); // { id, at, y }
  const onHeadDown = (e, row) => {
    // (A folded run's row isn't moved: unfolded, its lanes are.)
    if (e.button !== 0 || e.target.closest('button') || row.fold) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const id = row.track.id;
    const [lo, hi] = E.laneRoom(edit, id);
    // (Where lanes folded away would be: at the next one shown. Not among a
    // run folded into one row: above or under it.)
    const yOf = (p) => rows.find((r) => r.ix >= p)?.y ?? bottom;
    const inFold = (p) => rows.some((r) => r.fold && p > r.ix && p <= r.last);
    const y0 = e.clientY;
    let at = null;
    let off = false;
    const esc = (ev) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      off = true;
      if (el.hasPointerCapture(e.pointerId))
        el.releasePointerCapture(e.pointerId);
    };
    window.addEventListener('keydown', esc, true);
    follow(
      el,
      (ev) => {
        if (at == null && Math.abs(ev.clientY - y0) < 4) return;
        const r = scroller.current.getBoundingClientRect();
        const y = ev.clientY - r.top + scroller.current.scrollTop;
        // The nearest place it may go.
        at = lo;
        for (let p = lo + 1; p <= hi; p++)
          if (!inFold(p) && Math.abs(yOf(p) - y) < Math.abs(yOf(at) - y))
            at = p;
        setLaneDrag({ id, at, y: yOf(at) });
      },
      () => {
        window.removeEventListener('keydown', esc, true);
        setLaneDrag(null);
        if (!off && at != null) ops.moveLane(id, at);
      },
    );
  };

  const onLanesDown = (e) => {
    if (e.button !== 0) return;
    leaveField();
    const el = scroller.current;
    const clipEl = e.target.closest('[data-clip]');
    if (e.target.closest('[data-cut], .ve-head, .ve-ruler-row, button')) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX,
      y0 = e.clientY;
    const r = el.getBoundingClientRect();
    const at = (ev) => [
      ev.clientX - r.left + el.scrollLeft,
      ev.clientY - r.top + el.scrollTop,
    ];
    let moved = false;
    let d = null;
    // The Roll tool on a cut between two clips that touch: the cut dragged.
    if (tool === 'roll' && can) {
      const row = rowAt(y0);
      // (Not on a folded row: which lane's cut isn't seen.)
      const hit =
        row && !row.fold && rollAt(edit, row.track.id, tAt(x0), ROLL_PX / pps);
      if (hit) return rollDrag(e, hit);
    }
    if (clipEl) {
      const id = clipEl.dataset.clip;
      const c = E.clipOf(edit, id);
      const lane = E.trackOf(edit, c.track);
      const grip = e.target.closest('[data-grip]')?.dataset.grip;
      // A locked lane's clips aren't picked or moved.
      if (lane?.lock) return;
      // The Slip tool: another part of its file, the clip where it is.
      if (tool === 'slip' && can && !(e.shiftKey || e.metaKey || e.ctrlKey))
        return slipDrag(e, c);
      const add = e.shiftKey || e.metaKey || e.ctrlKey;
      const group = add ? sel : selSet.has(id) ? sel : [id];
      if (!selSet.has(id) && !add) ops.select([id]);
      if (add)
        ops.select(selSet.has(id) ? sel.filter((s) => s !== id) : [...sel, id]);
      // (A group's layers move with it.)
      const ids = E.withMembers(
        edit,
        add
          ? selSet.has(id)
            ? group.filter((s) => s !== id)
            : [...group, id]
          : group,
      ).filter((s) => !E.trackOf(edit, E.clipOf(edit, s)?.track)?.lock);
      d = {
        kind: grip ? 'trim' : 'move',
        id,
        grip,
        ids,
        base: edit,
        alt: e.altKey,
        t0: tAt(x0),
      };
    } else {
      const [mx, my] = at(e);
      // A clip's bar on a folded row: picked (⇧ or ⌘ adds it or takes it
      // off), and nothing moves there; dragged on, a marquee, as from
      // anywhere else on the lanes.
      const bar = e.target.closest('[data-fold]')
        ? foldAt(e.clientX, e.clientY)
        : null;
      if (bar) {
        const add = e.shiftKey || e.metaKey || e.ctrlKey;
        const keep = add
          ? selSet.has(bar)
            ? sel.filter((s) => s !== bar)
            : [...sel, bar]
          : [bar];
        ops.select(keep);
        d = { kind: 'marquee', mx, my, keep, bar };
      } else {
        // Below the ruler: a marquee, or a click that moves the playhead.
        d = { kind: 'marquee', mx, my, keep: e.shiftKey ? sel : [] };
        if (!e.shiftKey) ops.select([]);
      }
    }
    let last = null;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
      last = ev;
      if (!moved && d.kind === 'move' && d.alt) {
        // ⌥-drag: copies move, the clips stay.
        const src = d.ids.map((s) => E.clipOf(d.base, s));
        const i = src.findIndex((c) => c.id === d.id);
        const [b2, copies] = E.pasteClips(
          d.base,
          src,
          Math.min(...src.map((c) => c.at)),
        );
        d.base = b2;
        d.ids = copies;
        d.id = copies[i] ?? copies[0];
        // Each copy would go back to its clip's lane where there's room.
        d.home = Object.fromEntries(copies.map((id, k) => [id, src[k].track]));
        ops.select(copies);
      }
      moved = true;
      if (d.kind === 'marquee') {
        const [mx, my] = at(ev);
        const box = {
          x0: Math.min(d.mx, mx),
          x1: Math.max(d.mx, mx),
          y0: Math.min(d.my, my),
          y1: Math.max(d.my, my),
        };
        const t0 = (box.x0 - HEAD_W - PAD) / pps,
          t1 = (box.x1 - HEAD_W - PAD) / pps;
        const hit = edit.clips
          .filter((c) => {
            if (folds.hidden.has(c.id)) return false;
            const row = rowOf.get(c.track);
            if (!row || !(c.at < t1 && E.endOf(c) > t0)) return false;
            if (!row.fold)
              return (
                !row.track.lock && row.y < box.y1 && row.y + row.h > box.y0
              );
            // (On a folded row, its lane's slot of it.)
            const j = row.fold.findIndex((t) => t.id === c.track);
            const s = foldSlot(j, row.fold.length, row.h);
            return (
              !row.fold[j].lock &&
              row.y + s.top < box.y1 &&
              row.y + s.top + s.h > box.y0
            );
          })
          .map((c) => c.id);
        for (const [lane, list] of folds.bars) {
          const row = rows.find((ro) => ro.track.id === lane);
          if (row && row.y < box.y1 && row.y + row.h > box.y0)
            for (const { g } of list)
              if (g.at < t1 && E.endOf(g) > t0) hit.push(g.id);
        }
        ops.select([...new Set([...d.keep, ...hit])]);
        setDrag({ marquee: box });
        return;
      }
      const tol = SNAP_PX / pps;
      const skip = new Set(d.ids);
      const times =
        snap && !ev.metaKey ? E.snapTimes(d.base, clock.get(), skip) : [];
      if (d.kind === 'move') {
        let dt = tAt(ev.clientX) - d.t0;
        const moving = d.ids.map((s) => E.clipOf(d.base, s)).filter(Boolean);
        const lo = Math.min(...moving.map((c) => c.at)),
          hi = Math.max(...moving.map(E.endOf));
        dt = Math.max(dt, -lo);
        let snapAt = null;
        if (times.length) {
          const [a, sa] = E.snapTo(lo + dt, times, tol);
          const [b, sb] = E.snapTo(hi + dt, times, tol);
          if (
            sa != null &&
            (sb == null || Math.abs(a - (lo + dt)) <= Math.abs(b - (hi + dt)))
          ) {
            dt = a - lo;
            snapAt = sa;
          } else if (sb != null) {
            dt = b - hi;
            snapAt = sb;
          }
        }
        // Onto another lane of its kind: the grabbed clip's, and the rest
        // as far.
        const over = rowAt(ev.clientY);
        const grabbed = E.clipOf(d.base, d.id);
        const to = { ...d.home };
        // (Not onto a folded row: which of its lanes isn't seen.)
        if (over && !over.fold && grabbed && over.track.kind === grabbed.kind) {
          const same = (k) => d.base.tracks.filter((t) => t.kind === k);
          const shift =
            same(grabbed.kind).findIndex((t) => t.id === over.track.id) -
            same(grabbed.kind).findIndex((t) => t.id === grabbed.track);
          for (const c of moving) {
            // (A group dragged to another group lane: its layers stay on theirs.)
            if (grabbed.kind === 'group' && c.kind !== 'group') continue;
            const list = same(c.kind);
            const i = list.findIndex((t) => t.id === c.track);
            const j = clamp(i + shift, 0, list.length - 1);
            to[c.id] = list[j].id;
          }
        }
        // Scenes are magnetic: one from the story, or one dropped over
        // another, goes in at the nearest cut and the rest make room,
        // taking what plays during it along (but with ` held); onto a free
        // spot of another lane, it's an overlay where it's put.
        const free = (c) =>
          E.isFree(
            d.base,
            to[c.id] || c.track,
            c.at + dt,
            c.dur,
            new Set(d.ids),
          );
        const overlay =
          moving.some((c) => to[c.id] && to[c.id] !== c.track) &&
          moving.every(free);
        const story =
          !d.alt &&
          moving.every(E.isScene) &&
          !overlay &&
          (moving.some((c) => E.inStory(d.base, c)) ||
            E.landsOnScene(d.base, d.ids, dt, to));
        if (story) {
          const at = E.insertPoint(d.base, d.ids, lo + dt);
          const riders = grave.current ? [] : E.attachedTo(d.base, d.ids);
          ops.setDraft(E.insertScenes(d.base, d.ids, at, to, { riders }));
          setDrag({ snapAt: at, inserting: true });
          return;
        }
        ops.setDraft(E.moveClips(d.base, d.ids, dt, to));
        setDrag({ snapAt });
      } else {
        let t = tAt(ev.clientX);
        let snapAt = null;
        if (times.length) [t, snapAt] = E.snapTo(t, times, tol);
        ops.setDraft(E.trimStory(d.base, d.id, d.grip, t));
        setDrag({ snapAt, trim: d.id });
      }
    };
    if (d.kind === 'move') redrag.current = () => moved && last && move(last);
    follow(el, move, (ev) => {
      redrag.current = null;
      setDrag(null);
      if (d.kind === 'marquee') {
        if (!moved && !d.bar && ev.type === 'pointerup')
          ops.seek(Math.round(tAt(ev.clientX) * fps) / fps);
        return;
      }
      if (moved) ops.commitDraft();
      else if (d.kind !== 'trim' && !(ev.shiftKey || ev.metaKey || ev.ctrlKey))
        ops.select([d.id]);
    });
  };

  /* Slip (Y): the clip's file slides under it as it's dragged, its frames
     and waves with the pointer (dragged right, an earlier part plays), the
     stage showing the first and last frames it'll have (Stage.jsx
     SlipPeek); a frame at a time, snapping back to where it was and to the
     file's ends. Roll (T): the cut follows the pointer, snapping as clips
     do, the stage showing the frames either side of it. Each is one step
     to undo, Esc puts it back. */
  const [trimTag, setTrimTag] = useState(null); // { x, y, text } while slipping or rolling
  const held = (e, el, move, done) => {
    el.setPointerCapture(e.pointerId);
    let off = false;
    const esc = (ev) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      off = true;
      if (el.hasPointerCapture(e.pointerId))
        el.releasePointerCapture(e.pointerId);
    };
    window.addEventListener('keydown', esc, true);
    follow(el, move, () => {
      window.removeEventListener('keydown', esc, true);
      setTrimTag(null);
      setDrag(null);
      ops.peek?.(null);
      done(off);
    });
  };
  // A time `d` seconds as a trim's readout: +0:00.50, −0:01.00.
  const signed = (d) =>
    `${d > 0 ? '+' : d < 0 ? '−' : '±'}${E.timecode(Math.abs(Math.round(d * 1000) / 1000), fps)}`;
  const slipDrag = (e, c) => {
    const why = whyNoSlip(edit, c);
    if (!selSet.has(c.id)) ops.select([c.id]);
    if (why) return void ops.say?.(why);
    const el = scroller.current;
    const base = edit;
    const [lo, hi] = slipRoom(base, c);
    const x0 = e.clientX;
    const r = el.getBoundingClientRect();
    // (A pixel is this much of its file: at its speed where it's pressed,
    // speedMap.js.)
    const sp = speedAt(c, tAt(x0) - c.at);
    const row = rows.find((ro) => ro.track.id === c.track);
    const from = c.in || 0;
    let moved = false;
    held(
      e,
      el,
      (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 3) return;
        moved = true;
        // Dragged right, the file goes right: an earlier part shows.
        let by = E.onFrame(-((ev.clientX - x0) / pps) * sp, fps);
        // Back where it was, or the file's first or last frame there.
        if (snap && !ev.metaKey)
          by = E.snapTo(by, [0, lo, hi], (SNAP_PX / pps) * sp)[0];
        by = clamp(by, lo, hi);
        const next = slipClip(base, c.id, by);
        const n = E.clipOf(next, c.id);
        ops.setDraft(next);
        ops.peek?.({
          kind: 'slip',
          a: { c: n, time: E.sourceTime(n, n.at) },
          b: { c: n, time: E.sourceTime(n, E.endOf(n) - 1 / fps) },
        });
        setTrimTag({
          x: ev.clientX - r.left + el.scrollLeft,
          y: row?.y ?? RULER_H,
          text: signed((n.in || 0) - from),
        });
      },
      (off) => {
        if (moved && !off) ops.commitDraft();
        else if (moved) ops.setDraft(null);
      },
    );
  };
  const rollDrag = (e, { a, b }) => {
    e.preventDefault();
    const el = scroller.current;
    const base = edit;
    const [lo, hi] = rollRoom(base, a, b);
    if (lo === 0 && hi === 0)
      return void ops.say?.(
        E.trackOf(base, a.track)?.lock || E.trackOf(base, b.track)?.lock
          ? 'Its lane is locked: unlock it first.'
          : 'Neither clip has more to show there.',
      );
    ops.select([b.id]);
    const cut = b.at;
    const row = rows.find((ro) => ro.track.id === b.track);
    const skip = new Set([a.id, b.id]);
    const times = snap ? E.snapTimes(base, clock.get(), skip) : [];
    let moved = false;
    const x0 = e.clientX;
    held(
      e,
      el,
      (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 3) return;
        moved = true;
        let t = E.onFrame(tAt(ev.clientX), fps);
        let at = null;
        if (times.length && !ev.metaKey)
          [t, at] = E.snapTo(t, times, SNAP_PX / pps);
        const by = clamp(t - cut, lo, hi);
        const next = rollCut(base, b.id, by);
        ops.setDraft(next);
        const na = E.clipOf(next, a.id),
          nb = E.clipOf(next, b.id);
        ops.peek?.({
          kind: 'roll',
          a: { c: na, time: E.sourceTime(na, E.endOf(na) - 1 / fps) },
          b: { c: nb, time: E.sourceTime(nb, nb.at) },
        });
        setDrag({
          snapAt: nb.at,
          roll: true,
          snapped: at != null && Math.abs(at - nb.at) < 1e-3,
        });
        setTrimTag({
          x: HEAD_W + x(nb.at),
          y: row?.y ?? RULER_H,
          text: signed(nb.at - cut),
        });
      },
      (off) => {
        if (moved && !off) ops.commitDraft();
        else if (moved) ops.setDraft(null);
      },
    );
  };
  // The Roll tool over a cut it can roll: the roll cursor, the cut marked.
  const [rollHover, setRollHover] = useState(null); // { at, y, h }
  const onLanesMove = (e) => {
    if (tool !== 'roll' || !can || drag || e.buttons) {
      if (rollHover) setRollHover(null);
      return;
    }
    const row = rowAt(e.clientY);
    // (Not on a folded row, where a press doesn't roll either.)
    const hit =
      row &&
      !row.fold &&
      !row.track.lock &&
      rollAt(edit, row.track.id, tAt(e.clientX), ROLL_PX / pps);
    const next = hit ? { at: hit.at, y: row.y, h: row.h } : null;
    if (
      (next?.at ?? null) !== (rollHover?.at ?? null) ||
      next?.y !== rollHover?.y
    )
      setRollHover(next);
  };

  // A clip's menu (VideoEditor.jsx's, shared with the frame's); on a lane
  // where there's no clip, what can go in there (Record ›).
  const onClipMenu = (e) => {
    // (A clip's bar on a folded row: its menu too.)
    const bar = e.target.closest('[data-fold]')
      ? foldAt(e.clientX, e.clientY)
      : null;
    if (bar) {
      e.preventDefault();
      clipMenu(bar, { x: e.clientX, y: e.clientY });
      return;
    }
    const el = e.target.closest('[data-clip]');
    if (!el) {
      if (
        !spaceMenu ||
        !e.target.closest('.ve-lane') ||
        e.target.closest('.ve-head')
      )
        return;
      e.preventDefault();
      spaceMenu(tAt(e.clientX), { x: e.clientX, y: e.clientY });
      return;
    }
    e.preventDefault();
    clipMenu(el.dataset.clip, { x: e.clientX, y: e.clientY }, tAt(e.clientX));
  };

  /* Drops from the media panel. */
  const dropItem = (e) => {
    try {
      return JSON.parse(e.dataTransfer.getData('application/x-fil-clip'));
    } catch {
      return null;
    }
  };
  // A transition dragged in from the Insert tab: onto the cut nearest the
  // pointer (within reach), which is marked.
  const cutNear = (e) => {
    const t = tAt(e.clientX);
    const near = cuts.reduce(
      (best, c) =>
        !best || Math.abs(c.at - t) < Math.abs(best.at - t) ? c : best,
      null,
    );
    return near && Math.abs(near.at - t) * pps <= 60 ? near : null;
  };
  const onDragOver = (e) => {
    if (e.dataTransfer.types.includes('application/x-fil-trans')) {
      e.preventDefault();
      const near = cutNear(e);
      e.dataTransfer.dropEffect = near ? 'copy' : 'none';
      if ((drag?.cut ?? null) !== (near?.clip.id ?? null))
        setDrag(near ? { cut: near.clip.id } : null);
      return;
    }
    if (!e.dataTransfer.types.includes('application/x-fil-clip')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const kind = carrying.item?.kind;
    const over = rowAt(e.clientY);
    // (Over a folded row, whichever lane of its kind it goes to.)
    const lane =
      over && !over.fold && over.track.kind === kind ? over.track.id : null;
    let t = tAt(e.clientX);
    if (snap) t = E.snapTo(t, E.snapTimes(edit, clock.get()), SNAP_PX / pps)[0];
    const row =
      rows.find((r) => r.track.id === lane) ||
      rows.find((r) => !r.fold && r.track.kind === kind) ||
      rows.find((r) => r.track.kind === kind);
    // A kind with no lane yet (a shape) shows where its lane will be, at the top.
    setDrag({
      drop: {
        t,
        lane,
        kind,
        y: row?.y ?? rows[0]?.y ?? RULER_H,
        h: row?.h ?? LH[kind] ?? 40,
        dur: carrying.item?.dur || 3,
      },
    });
  };
  const onDrop = (e) => {
    const trans = e.dataTransfer.getData('application/x-fil-trans');
    if (trans) {
      e.preventDefault();
      const near = cutNear(e);
      setDrag(null);
      if (near) ops.transition(near.clip.id, trans);
      return;
    }
    const item = dropItem(e);
    const drop = drag?.drop;
    setDrag(null);
    if (!item || !drop) return;
    e.preventDefault();
    ops.addItem(item, drop.t, drop.lane);
  };

  // Ticks: labels at least LABEL_PX apart, small ticks between.
  const step = STEPS.find((s) => s * pps >= LABEL_PX) || 600;
  const minor =
    step /
    (step >= 1 && [1, 10, 60].includes(step)
      ? 5
      : step === 0.5 || step === 5 || step === 30
        ? 5
        : 4);
  const ticks = [];
  const tFrom = Math.max(0, (view.left - PAD) / pps - step),
    tTo = (view.left + view.width - HEAD_W) / pps + step;
  for (let t = Math.floor(tFrom / minor) * minor; t <= tTo; t += minor) {
    const big = Math.abs(t / step - Math.round(t / step)) < 1e-6;
    ticks.push(
      <i
        key={t.toFixed(4)}
        className={'ve-tick' + (big ? ' big' : '')}
        style={{ left: x(t) }}
      >
        {big && <small>{tickLabel(t, step)}</small>}
      </i>,
    );
  }

  const cuts = useMemo(() => E.cutsOf(edit), [edit]);
  const pickedMarker = markerOfSel(sel)
    ? edit.markers?.find((m) => m.id === markerOfSel(sel))
    : null;
  const splits = useMemo(() => splitsOf(edit), [edit]);
  // What's marked In to Out.
  const part = E.ioPart(io, len);
  const ioMenu = (anchor) =>
    openMenu(
      anchor,
      [
        { h: `In to Out · ${E.lengthLabel(part[1] - part[0])}` },
        ...(can
          ? [{ v: 'cut', label: 'Cut it out', icon: 'scissors', kbd: '⌫' }]
          : []),
        ...(setLoop
          ? [
              {
                v: 'loop',
                label: loop ? 'Stop looping' : 'Loop it',
                icon: 'loop',
                kbd: '⌘L',
              },
            ]
          : []),
        ...(io[0] != null
          ? [{ v: 'in', label: 'Go to In', icon: 'arrow-l', kbd: '⇧I' }]
          : []),
        ...(io[1] != null
          ? [{ v: 'out', label: 'Go to Out', icon: 'arrow-r', kbd: '⇧O' }]
          : []),
        { sep: true },
        { v: 'clear', label: 'Clear In and Out', icon: 'x', kbd: '⌥X' },
      ],
      (v) => {
        if (v === 'cut') ops.cutMarked();
        else if (v === 'loop') setLoop(!loop);
        else if (v === 'in') ops.seek(io[0]);
        else if (v === 'out') ops.seek(io[1]);
        else if (v === 'clear') ops.clearMarks();
      },
    );
  // A group picked: what's in it marked on its lanes (and in the groups in
  // it), as Figma shows a group's layers.
  const kin = useMemo(() => {
    const gs = sel.filter((id) => E.clipOf(edit, id)?.kind === 'group');
    return gs.length
      ? new Set(E.withMembers(edit, gs).filter((id) => !gs.includes(id)))
      : null;
  }, [edit, sel]);
  // A group in a group: the groups it's in, outermost first, by its name.
  const insideOf = (c) =>
    E.groupsOf(edit, c)
      .reverse()
      .map((g) => nameOf(g))
      .join(' › ');
  // Seen through a matte, or one (trackMattes.js): marked on both.
  const mattes = mattesOf(edit);
  // What's in view (seconds). Each clip gets the part of it in view as
  // numbers, and only a video's (its frames are drawn there): an object
  // new each time drew every clip again on each move of a drag.
  const visible = {
    from: (view.left - HEAD_W) / pps - 2,
    to: (view.left + view.width) / pps + 2,
  };
  // A clip's twirl: an HTML scene's (or an expanded one's group's), shut
  // or open, or opening.
  const twirlOf = (c) => {
    if (!can || !ops?.twirl) return null;
    if (c.kind === 'group') return tieOf(edit, c) ? 'open' : null;
    if (!canExpand(c)) return null;
    if (ops.opening === c.id) return 'opening';
    return tieOf(edit, c) ? 'open' : 'shut';
  };
  // Drawn: the clips and cuts within a view's width of it (and those
  // picked), so a long edit's thousands aren't made again on each move.
  // While the wheel zooms, those in view alone: each of its steps draws
  // again every clip that's drawn. Once it's still, the rest come back a
  // part a frame (`wide`), not all in one: the lanes near the view first,
  // then what's near in time, so a busy lane doesn't bring its all at once.
  const reach = Math.max(0, wide * 2 - 1) * (visible.to - visible.from);
  const near = (a, b) => a < visible.to + reach && b > visible.from - reach;
  // (Only on the lanes near where it's scrolled to: a tall edit's others are
  // out of sight, and each zoom's step laid them all out again.)
  const band = lanesNear(lanesIn, Math.min(1, wide * 2));
  const laneIn = (row) => row.y < band.to && row.y + row.h > band.from;
  // A run of lanes folded into one row, and back; the lanes' size and
  // every run folded or none, from the bar's menu and a lane head's
  // (laneView.js: this browser's, not the edit's).
  const fold = (ids) => setFolded(node, [...folded, ...ids]);
  const unfold = (ids) =>
    setFolded(
      node,
      folded.filter((id) => !ids.includes(id)),
    );
  const lanes = {
    items: () => {
      const runs = rows.flatMap((r) => r.run || []);
      const shut = rows.some((r) => r.fold);
      return [
        { h: 'Lane size' },
        ...Object.entries(SIZE_NAMES).map(([v, label]) => ({
          v: 'size:' + v,
          label,
          on: size === v,
        })),
        ...(runs.length || shut ? [{ sep: true }] : []),
        ...(runs.length
          ? [{ v: 'fold', label: 'Fold lanes of a kind', icon: 'chev-r' }]
          : []),
        ...(shut
          ? [{ v: 'unfold', label: 'Unfold every lane', icon: 'chev-d' }]
          : []),
      ];
    },
    pick: (v) => {
      if (v.startsWith('size:')) setLaneSize(v.slice(5));
      else if (v === 'fold') fold(rows.flatMap((r) => r.run || []));
      else if (v === 'unfold') setFolded(node, []);
    },
    fold,
    unfold,
  };
  // The clips of each lane, in the edit's order (rather than every clip
  // looked through for each of a long edit's lanes on each draw).
  const onLane = useMemo(() => {
    const m = new Map();
    for (const c of edit.clips) m.get(c.track)?.push(c) ?? m.set(c.track, [c]);
    return m;
  }, [edit]);
  // The strips of what's near in time on lanes out of sight, once it's still,
  // after those in sight: there for when they're scrolled to.
  useEffect(() => {
    const later = setTimeout(() => {
      for (const c of edit.clips)
        if (c.kind === 'video' && !toRecord(c) && near(c.at, c.at + c.dur))
          store.thumbsSoon(E.mediaOf(c));
    }, 500);
    return () => clearTimeout(later);
  });

  return (
    <div
      className={
        've-tl' +
        (autoKey ? ' is-autokey' : '') +
        (size === 's' ? ' is-small' : size === 'l' ? ' is-large' : '')
      }
      style={{ height }}
    >
      <div className="ve-tl-bar">
        <span className="ve-grab" onPointerDown={onResize} aria-hidden="true" />
        {setTool && can && (
          <>
            <span className="ve-tools" role="radiogroup" aria-label="Tool">
              {TOOLS.map(([id, label, icon, key]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={tool === id}
                  className={'icon-btn' + (tool === id ? ' on' : '')}
                  aria-label={label}
                  data-tip={label}
                  data-key={key}
                  onClick={() => setTool(id)}
                >
                  <Icon name={icon} />
                </button>
              ))}
            </span>
            <span className="ve-tl-sep" />
          </>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label="Split at playhead"
          data-tip="Split at playhead"
          data-key="S"
          onClick={() => ops.split()}
        >
          <Icon name="scissors" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Duplicate"
          data-tip="Duplicate"
          data-key="⌘D"
          disabled={!sel.length}
          onClick={() => ops.duplicate()}
        >
          <Icon name="dup" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Delete"
          data-tip="Delete"
          data-key="⌫"
          disabled={!sel.length}
          onClick={() => ops.remove(false)}
        >
          <Icon name="trash" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Add a marker at the playhead"
          data-tip="Add marker"
          data-key="M"
          disabled={!can}
          onClick={() => ops.addMarker()}
        >
          <Icon name="flag" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Add a chapter at the playhead"
          data-tip="Add chapter"
          data-key="⇧M"
          disabled={!can}
          onClick={() => ops.addChapter()}
        >
          <Icon name="bookmark" />
        </button>
        <span className="ve-tl-sep" />
        <button
          type="button"
          className={'icon-btn' + (snap ? ' on' : '')}
          aria-pressed={snap}
          aria-label="Snapping"
          data-tip={
            snap
              ? 'Snapping on: clips meet edges and the playhead (hold ⌘ to place freely)'
              : 'Snapping off'
          }
          data-key="N"
          onClick={() => setSnap(!snap)}
        >
          <Icon name="magnet" />
        </button>
        {setAutoKey && (
          <button
            type="button"
            className={'icon-btn ve-autokey' + (autoKey ? ' on' : '')}
            aria-pressed={!!autoKey}
            aria-label="Auto-keyframe"
            data-tip="Auto-keyframe"
            data-key="⇧K"
            onClick={() => setAutoKey(!autoKey)}
          >
            <Icon name="diamond" />
          </button>
        )}
        {part && (
          <button
            type="button"
            className="btn btn-sm btn-plain ve-io-chip"
            aria-label="In to Out"
            onClick={(e) => ioMenu(e.currentTarget)}
          >
            <i className="ve-io-mark" aria-hidden="true" />
            {E.lengthLabel(part[1] - part[0])}
            <Icon name="chev-d" />
          </button>
        )}
        <span className="sp" />
        <span className="ve-tl-len">
          {edit.clips.length
            ? `${edit.clips.length} ${edit.clips.length === 1 ? 'clip' : 'clips'} · ${E.timecode(len, fps)}`
            : 'Empty'}
        </span>
        <span className="ve-tl-sep" />
        <button
          type="button"
          className="icon-btn ve-lanes-btn"
          aria-label="Lane size"
          data-tip="Lane size"
          onClick={(e) => openMenu(e.currentTarget, lanes.items(), lanes.pick)}
        >
          <Icon name="pad-v" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Zoom out"
          data-tip="Zoom out"
          data-key="−"
          onClick={() => setPps(clamp(pps / ZOOM_STEP, MIN_PPS, MAX_PPS))}
        >
          <Icon name="zoom-out" />
        </button>
        <input
          type="range"
          className="ve-zoom"
          aria-label="Timeline zoom"
          min={0}
          max={100}
          step={0.1}
          value={(Math.log(pps / MIN_PPS) / Math.log(MAX_PPS / MIN_PPS)) * 100}
          style={{
            '--v': `${(Math.log(pps / MIN_PPS) / Math.log(MAX_PPS / MIN_PPS)) * 100}%`,
          }}
          onChange={(e) =>
            setPps(MIN_PPS * (MAX_PPS / MIN_PPS) ** (e.target.value / 100))
          }
        />
        <button
          type="button"
          className="icon-btn"
          aria-label="Zoom in"
          data-tip="Zoom in"
          data-key="+"
          onClick={() => setPps(clamp(pps * ZOOM_STEP, MIN_PPS, MAX_PPS))}
        >
          <Icon name="zoom-in" />
        </button>
        <button
          type="button"
          className="btn btn-sm btn-plain"
          data-tip="See the whole edit"
          data-key="⇧Z"
          onClick={() => ops.fit()}
        >
          Fit
        </button>
      </div>
      <div
        className={
          've-tl-scroll' +
          (drag && !drag.drop && !drag.cut && !drag.edge
            ? ' is-dragging'
            : '') +
          (drag?.inserting ? ' is-inserting' : '') +
          (laneDrag ? ' is-lane-moving' : '') +
          (can && tool !== 'select' ? ' is-' + tool : '') +
          (rollHover || drag?.roll ? ' is-roll-hit' : '') +
          (wheelPps != null ? ' is-zooming' : '')
        }
        ref={scroller}
        onPointerDown={onLanesDown}
        onPointerMove={onLanesMove}
        onPointerLeave={() => rollHover && setRollHover(null)}
        onContextMenu={onClipMenu}
        onDragEnter={(e) =>
          (e.dataTransfer.types.includes('application/x-fil-clip') ||
            e.dataTransfer.types.includes('application/x-fil-trans')) &&
          e.preventDefault()
        }
        onDragOver={onDragOver}
        onDragLeave={(e) =>
          !e.currentTarget.contains(e.relatedTarget) && setDrag(null)
        }
        onDrop={onDrop}
      >
        <div
          className="ve-tl-in"
          style={{ width: HEAD_W + W, height: bottom + 28 }}
        >
          <div className="ve-ruler-row">
            <div className="ve-corner">
              <Timecode clock={clock} fps={fps} len={len} seek={ops.seek} />
            </div>
            <div
              className="ve-ruler"
              style={{ width: W }}
              onPointerDown={scrub}
            >
              {ticks}
              {len > 0 && (
                <i
                  className="ve-endmark"
                  style={{ left: x(len) }}
                  data-tip="The end"
                />
              )}
              {/* In to Out: its ends dragged, its middle a menu. */}
              {part && (
                <span
                  className="ve-io"
                  style={{
                    left: x(part[0]),
                    width: Math.max(2, (part[1] - part[0]) * pps),
                  }}
                  onPointerDown={(e) => e.button === 2 && e.stopPropagation()}
                  onContextMenu={(e) => (
                    e.preventDefault(),
                    ioMenu({ x: e.clientX, y: e.clientY })
                  )}
                >
                  {io[0] != null && (
                    <i
                      className="ve-io-grip in"
                      data-tip="In"
                      data-key="I"
                      onPointerDown={(e) => dragMark(e, 0)}
                    />
                  )}
                  {io[1] != null && (
                    <i
                      className="ve-io-grip out"
                      data-tip="Out"
                      data-key="O"
                      onPointerDown={(e) => dragMark(e, 1)}
                    />
                  )}
                </span>
              )}
              {/* Markers (MarkersRuler.jsx). */}
              <MarkerFlags
                edit={edit}
                sel={sel}
                ops={ops}
                x={x}
                pps={pps}
                snap={snap}
                clock={clock}
                can={can}
                snapAt={(t) =>
                  setDrag(t == null ? null : { snapAt: t, edge: true })
                }
              />
              {/* What goes on the ruler at its moments (`marks`). */}
              {marks?.(x)}
            </div>
          </div>
          {chRow && (
            <ChaptersRow
              edit={edit}
              sel={sel}
              ops={ops}
              clock={clock}
              pps={pps}
              x={x}
              width={W}
              snap={snap}
              snapAt={(t) =>
                setDrag(t == null ? null : { snapAt: t, edge: true })
              }
              can={can}
            />
          )}
          {/* (Its captions only near the view, as the lanes' clips are: a
              long edit's hundreds were placed again on each zoom's step
              with the lanes scrolled to the story, far under them.) */}
          {capRow && (
            <CaptionsRow
              edit={edit}
              cues={cues}
              sel={sel}
              ops={ops}
              pps={pps}
              x={x}
              width={W}
              head={`Captions · ${cues.length}`}
              visible={
                laneIn({ y: RULER_H + (chRow ? CH_ROW_H : 0), h: CAP_ROW_H })
                  ? visible
                  : AWAY
              }
              can={capCan}
            />
          )}
          {rows.map((row) =>
            row.fold ? (
              <FoldRow
                key={'f' + row.track.id}
                row={row}
                lanes={lanes}
                width={W}
                on={laneIn(row) ? onLane : null}
                hidden={folds.hidden}
                near={near}
                selSet={selSet}
                x={x}
                pps={pps}
                pickAt={foldAt}
              />
            ) : (
              <div
                key={row.track.id}
                className={
                  've-row k-' +
                  row.track.kind +
                  (row.track.hide || row.track.mute ? ' is-off' : '') +
                  (row.track.kind === 'audio' &&
                  solo.length &&
                  !solo.includes(row.track.id)
                    ? ' is-hushed'
                    : '') +
                  (laneDrag?.id === row.track.id ? ' is-lifted' : '') +
                  (row.inner ? ' is-inner' : '') +
                  (row.h >= TALL ? ' is-tall' : '')
                }
                style={{ height: row.h }}
              >
                <LaneHead
                  row={row}
                  ops={ops}
                  onDown={onHeadDown}
                  soloed={solo.includes(row.track.id)}
                  lanes={lanes}
                />
                <div
                  className="ve-lane"
                  data-lane={row.track.id}
                  style={{ width: W }}
                >
                  {(onLane.get(row.track.id) || [])
                    .filter(
                      (c) =>
                        !folds.hidden.has(c.id) &&
                        ((laneIn(row) && near(c.at, c.at + c.dur)) ||
                          selSet.has(c.id)),
                    )
                    .map((c) => (
                      <Clip
                        key={c.id}
                        c={c}
                        on={selSet.has(c.id)}
                        left={x(c.at)}
                        width={c.dur * pps}
                        pps={pps}
                        h={row.h}
                        store={store}
                        name={nameOf(c)}
                        marks={marksOf(c, markInfo).join(' ')}
                        tick={c.kind === 'video' ? tick + coming : tick}
                        vis={
                          c.kind === 'video' ? Math.max(c.at, visible.from) : 0
                        }
                        visTo={
                          c.kind === 'video'
                            ? Math.min(c.at + c.dur, visible.to)
                            : 0
                        }
                        lane={row.track}
                        ops={ops}
                        mix={mix?.levels?.has(c.id) ? mix : null}
                        twirl={twirlOf(c)}
                        kin={!!kin?.has(c.id)}
                        inside={c.kind === 'group' && c.grp ? insideOf(c) : ''}
                        matte={
                          throughOf(c)
                            ? 'through'
                            : mattes.mattes.has(c.id)
                              ? 'matte'
                              : null
                        }
                      />
                    ))}
                  {/* A scene collapsed with changes to its layers: its group,
                    drawn as the scene. */}
                  {laneIn(row) &&
                    folds.bars
                      .get(row.track.id)
                      ?.map(({ g, s }) => (
                        <Clip
                          key={g.id}
                          c={g}
                          face={s}
                          on={selSet.has(g.id)}
                          left={x(g.at)}
                          width={g.dur * pps}
                          pps={pps}
                          h={row.h}
                          store={store}
                          name={nameOf(s)}
                          tick={tick + coming}
                          vis={Math.max(g.at, visible.from)}
                          visTo={Math.min(g.at + g.dur, visible.to)}
                          lane={row.track}
                          ops={ops}
                          twirl={
                            can && ops?.twirl
                              ? ops.opening === s.id
                                ? 'opening'
                                : 'shut'
                              : null
                          }
                        />
                      ))}
                </div>
              </div>
            ),
          )}
          {laneDrag && (
            <i
              className="ve-lane-drop"
              style={{ top: laneDrag.y }}
              aria-hidden="true"
            />
          )}
          {/* The cuts between scenes: a transition goes in each. */}
          {cuts.map((cut) => {
            const row = rowOf.get(cut.clip.track);
            if (!row || row.fold || !laneIn(row) || !near(cut.at, cut.at))
              return null;
            const tr = cut.clip.trans;
            const d = tr
              ? Math.min(tr.dur ?? TRANS_DUR, cut.clip.dur, cut.from.dur)
              : 0;
            const label = tr
              ? TRANSITIONS.find((x) => x[0] === tr.type)?.[1]
              : null;
            return (
              <button
                key={cut.clip.id}
                type="button"
                data-cut=""
                className={
                  've-cut' +
                  (tr ? ' set' : '') +
                  (selSet.has(cut.clip.id) ? ' on' : '') +
                  (drag?.cut === cut.clip.id ? ' is-drop' : '')
                }
                style={{
                  left: HEAD_W + x(cut.at),
                  top: row.y + 3,
                  '--w': `${Math.max(18, d * pps)}px`,
                }}
                aria-label={label ? `Transition: ${label}` : 'Add a transition'}
                data-tip={
                  label
                    ? `${label} · ${Math.round(d * 10) / 10} s`
                    : 'Add a transition'
                }
                onClick={(e) =>
                  openMenu(
                    e.currentTarget,
                    [
                      // Its sound first (the list of transitions is long): with
                      // the picture, or a J or L cut.
                      ...(can && (soundy(cut.clip) || soundy(cut.from))
                        ? [
                            { h: 'Sound' },
                            {
                              v: 'snd:',
                              label: 'With the picture',
                              on: !cut.clip.split,
                            },
                            {
                              v: 'snd:j',
                              label: 'J cut: starts early',
                              on: cut.clip.split > 0,
                            },
                            {
                              v: 'snd:l',
                              label: 'L cut: carries on',
                              on: cut.clip.split < 0,
                            },
                          ]
                        : []),
                      { h: 'Transition' },
                      { v: '', label: 'None (a cut)', on: !tr },
                      ...TRANSITIONS.map(([v, l]) => ({
                        v,
                        label: l,
                        on: tr?.type === v,
                      })),
                    ],
                    (v) =>
                      v.startsWith('snd:')
                        ? ops.splitCut(cut.clip.id, v.slice(4) || null)
                        : ops.transition(cut.clip.id, v),
                  )
                }
              >
                <Icon name="transition" />
              </button>
            );
          })}
          {/* J and L cuts: the sound crossing each cut, its end dragged. */}
          {splits.map(({ cut, at, s }) => {
            const row = rowOf.get(cut.clip.track);
            if (
              !row ||
              row.fold ||
              !near(Math.min(at, cut.at), Math.max(at, cut.at))
            )
              return null;
            return (
              <SplitBand
                key={cut.clip.id}
                cut={cut}
                s={s}
                top={row.y + row.h - 4 - SPLIT_H}
                x={(t) => HEAD_W + x(t)}
                pps={pps}
                tAt={tAt}
                fps={fps}
                store={store}
                tick={tick}
                ops={ops}
                can={can && !row.track.lock}
              />
            );
          })}
          {/* In to Out, across the lanes. */}
          {part && (
            <i
              className="ve-ioband"
              style={{
                left: HEAD_W + x(part[0]),
                width: Math.max(2, (part[1] - part[0]) * pps),
                top: RULER_H,
                height: bottom - RULER_H,
              }}
            />
          )}
          {/* What deleting the script's selected words cuts. */}
          {cutRange && (
            <i
              className="ve-cutband"
              style={{
                left: HEAD_W + x(cutRange[0]),
                width: Math.max(2, (cutRange[1] - cutRange[0]) * pps),
                top: RULER_H,
                height: bottom - RULER_H,
              }}
            />
          )}
          {/* What Tighten would cut (TightenPanel.jsx). */}
          {cutBands?.map(([a, b]) => (
            <i
              key={a}
              className="ve-cutband ve-tightband"
              style={{
                left: HEAD_W + x(a),
                width: Math.max(2, (b - a) * pps),
                top: RULER_H,
                height: bottom - RULER_H,
              }}
            />
          ))}
          {drag?.snapAt != null && (
            <i
              className={
                've-snapline' +
                (drag.inserting ? ' insert' : '') +
                (drag.roll ? ' roll' + (drag.snapped ? ' snapped' : '') : '')
              }
              style={{ left: HEAD_W + x(drag.snapAt), height: bottom }}
            />
          )}
          {/* The marker picked, down the lanes. */}
          {pickedMarker && (
            <i
              className={'ve-mk-line c-' + colorOf(pickedMarker)}
              style={{
                left: HEAD_W + x(pickedMarker.at),
                top: RULER_H,
                height: bottom - RULER_H,
              }}
            />
          )}
          {/* The Roll tool over a cut it can roll. */}
          {rollHover && !drag && (
            <i
              className="ve-roll-at"
              style={{
                left: HEAD_W + x(rollHover.at),
                top: rollHover.y + 2,
                height: rollHover.h - 4,
              }}
            />
          )}
          {trimTag && (
            <em
              className="ve-trim-tag"
              style={{ left: trimTag.x, top: trimTag.y }}
            >
              {trimTag.text}
            </em>
          )}
          {drag?.marquee && (
            <i
              className="ve-marquee"
              style={{
                left: drag.marquee.x0,
                top: drag.marquee.y0,
                width: drag.marquee.x1 - drag.marquee.x0,
                height: drag.marquee.y1 - drag.marquee.y0,
              }}
            />
          )}
          {drag?.drop && (
            <i
              className={'ve-dropghost k-' + drag.drop.kind}
              style={{
                left: HEAD_W + x(drag.drop.t),
                top: drag.drop.y + 4,
                height: drag.drop.h - 8,
                width: Math.max(12, drag.drop.dur * pps),
              }}
            />
          )}
          <Playhead
            clock={clock}
            x={(t) => HEAD_W + x(t)}
            height={bottom}
            scroller={scroller}
            playing={playing}
            view={view}
          />
        </div>
      </div>
    </div>
  );
}

function Timecode({ clock, fps, len, seek }) {
  const t = useSyncExternalStore(clock.sub, clock.get);
  return <TimeField t={t} fps={fps} len={len} seek={seek} className="ve-tc" />;
}

function Playhead({ clock, x, height, scroller, playing, view }) {
  // Where it is, on the screen's pixels: drawn again when it moves one, not
  // on every frame (zoomed out, it moves one in many).
  const dpr = window.devicePixelRatio || 1;
  const left = useSyncExternalStore(
    clock.sub,
    () => Math.round(x(clock.get()) * dpr) / dpr,
  );
  // Playing past the view: the view turns the page. Where the view is
  // comes from the timeline (read as it scrolls), not the scroller: read
  // here, it laid the page out again on every frame played.
  useEffect(() => {
    const el = scroller.current;
    if (!playing || !el) return;
    const right = view.left + view.width;
    if (left > right - 24 || left < view.left + HEAD_W)
      el.scrollLeft = Math.max(0, left - HEAD_W - 40);
  }, [left, playing, scroller, view]);
  // Moved, not placed: nothing is laid out again as it plays.
  return (
    <i
      className="ve-head-line"
      style={{ transform: `translateX(${left}px)`, height }}
    >
      <b />
    </i>
  );
}

function LaneHead({ row, ops, onDown, soloed = false, lanes }) {
  const { openMenu } = useUI();
  const t = row.track;
  // (A group draws nothing of its own to hide.)
  const seen = t.kind !== 'audio' && t.kind !== 'group';
  const heard = t.kind === 'video' || t.kind === 'audio';
  // Its name, the head double-clicked to rename it (cleared, it goes back
  // to its own).
  const [naming, setNaming] = useState(false);
  const rename = (el) => {
    setNaming(false);
    if (el.dataset.cancel) return;
    const name = E.laneLabel(el.value);
    if (name !== t.name && name !== row.name) ops.lane(t.id, { name });
  };
  // Right-clicked, or its ⋯ (Small lanes show only the buttons that are
  // on): what its buttons do, its name, folding its run, and the lanes'
  // size.
  const menu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(
      e.type === 'click' ? e.currentTarget : { x: e.clientX, y: e.clientY },
      [
        { h: row.name },
        ...(heard
          ? [
              {
                v: 'mute',
                label: t.mute ? 'Unmute' : 'Mute',
                icon: t.mute ? 'volume' : 'volume-x',
              },
            ]
          : []),
        ...(heard && ops.solo
          ? [{ v: 'solo', label: soloed ? 'Unsolo' : 'Solo', icon: 'volume' }]
          : []),
        ...(seen
          ? [
              {
                v: 'hide',
                label: t.hide ? 'Show' : 'Hide',
                icon: t.hide ? 'eye' : 'eye-off',
              },
            ]
          : []),
        {
          v: 'lock',
          label: t.lock ? 'Unlock' : 'Lock',
          icon: t.lock ? 'unlock' : 'lock',
        },
        { v: 'rename', label: 'Rename', icon: 'pencil' },
        ...(row.run
          ? [
              {
                v: 'fold',
                label: `Fold these ${row.run.length} lanes`,
                icon: 'chev-r',
              },
            ]
          : []),
        { sep: true },
        ...lanes.items(),
      ],
      (v) => {
        if (v === 'mute') ops.lane(t.id, { mute: !t.mute });
        else if (v === 'solo') ops.solo(t.id, false);
        else if (v === 'hide') ops.lane(t.id, { hide: !t.hide });
        else if (v === 'lock') ops.lane(t.id, { lock: !t.lock });
        else if (v === 'rename') setNaming(true);
        else if (v === 'fold') lanes.fold(row.run);
        else lanes.pick(v);
      },
    );
  };
  return (
    <div
      className="ve-head"
      onPointerDown={(e) => onDown(e, row)}
      onDoubleClick={(e) =>
        !e.target.closest('button, input') && setNaming(true)
      }
      onContextMenu={menu}
    >
      {/* The first of a run of lanes of its kind: folds them into one row. */}
      {row.run && (
        <button
          type="button"
          className="ve-fold-tw"
          aria-label={`Fold these ${row.run.length} lanes`}
          aria-expanded="true"
          data-tip="Fold"
          onClick={() => lanes.fold(row.run)}
        >
          <Icon name="chev-r" />
        </button>
      )}
      <span className="ve-head-ic" style={{ color: COLOR[t.kind] }}>
        <Icon name={row.rec ? REC_ICON[row.rec] : ICON[t.kind]} />
      </span>
      {naming ? (
        <input
          className="ve-head-name ve-head-input"
          defaultValue={row.name}
          maxLength={40}
          aria-label="Lane name"
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') e.currentTarget.dataset.cancel = '1';
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }}
          onBlur={(e) => rename(e.currentTarget)}
        />
      ) : (
        <span className="ve-head-name">{row.name}</span>
      )}
      <span className="ve-head-acts ve-lane-acts">
        {heard && (
          <button
            type="button"
            className={'ve-hb' + (t.mute ? ' set' : '')}
            aria-label={t.mute ? 'Unmute lane' : 'Mute lane'}
            data-tip={t.mute ? 'Unmute' : 'Mute'}
            onClick={() => ops.lane(t.id, { mute: !t.mute })}
          >
            <Icon name={t.mute ? 'volume-x' : 'volume'} />
          </button>
        )}
        {/* Heard alone (with any others soloed; ⌥: it alone), listening only. */}
        {heard && (
          <button
            type="button"
            className={'ve-hb ve-hb-solo' + (soloed ? ' set' : '')}
            aria-pressed={soloed}
            aria-label={soloed ? 'Unsolo lane' : 'Solo lane'}
            data-tip={soloed ? 'Unsolo' : 'Solo'}
            onClick={(e) => ops.solo?.(t.id, e.altKey)}
          >
            S
          </button>
        )}
        {seen && (
          <button
            type="button"
            className={'ve-hb' + (t.hide ? ' set' : '')}
            aria-label={t.hide ? 'Show lane' : 'Hide lane'}
            data-tip={t.hide ? 'Show' : 'Hide'}
            onClick={() => ops.lane(t.id, { hide: !t.hide })}
          >
            <Icon name={t.hide ? 'eye-off' : 'eye'} />
          </button>
        )}
        <button
          type="button"
          className={'ve-hb' + (t.lock ? ' set' : '')}
          aria-label={t.lock ? 'Unlock lane' : 'Lock lane'}
          data-tip={t.lock ? 'Unlock' : 'Lock'}
          onClick={() => ops.lane(t.id, { lock: !t.lock })}
        >
          <Icon name={t.lock ? 'lock' : 'unlock'} />
        </button>
        {/* (Small lanes: the rest of them.) */}
        <button
          type="button"
          className="ve-hb ve-hb-more"
          aria-label="Lane options"
          data-tip="More"
          onClick={menu}
        >
          <Icon name="dots" />
        </button>
      </span>
    </div>
  );
}

/* A run of lanes folded into one short row (laneView.js): its head
   unfolds it; each lane's clips are thin bars in a slot of their own, top
   to bottom as the lanes were. A bar is picked with a click (a locked
   lane's aren't) and right-clicked for its clip's menu; nothing's moved
   or trimmed here, and a drag draws a marquee, as on any lane. `on`: each
   lane's clips, while it's in reach of the view. */
function FoldRow({
  row,
  lanes,
  width,
  on,
  hidden,
  near,
  selSet,
  x,
  pps,
  pickAt,
}) {
  const { openMenu } = useUI();
  // The bar a press here would pick, lit as the pointer moves over it.
  const [hot, setHot] = useState(null);
  const n = row.fold.length;
  const ids = row.fold.map((t) => t.id);
  const menu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(
      { x: e.clientX, y: e.clientY },
      [
        { h: row.name },
        { v: 'open', label: 'Unfold', icon: 'chev-d' },
        { sep: true },
        ...lanes.items(),
      ],
      (v) => (v === 'open' ? lanes.unfold(ids) : lanes.pick(v)),
    );
  };
  return (
    <div
      className={'ve-row is-fold k-' + row.track.kind}
      style={{ height: row.h }}
    >
      <div className="ve-head" onContextMenu={menu}>
        <button
          type="button"
          className="ve-fold-tw"
          aria-label={`Unfold ${n} lanes`}
          aria-expanded="false"
          data-tip="Unfold"
          onClick={() => lanes.unfold(ids)}
        >
          <Icon name="chev-r" />
        </button>
        <span className="ve-head-ic" style={{ color: COLOR[row.track.kind] }}>
          <Icon name={row.rec ? REC_ICON[row.rec] : ICON[row.track.kind]} />
        </span>
        <span className="ve-head-name">{row.name}</span>
      </div>
      <div
        className="ve-lane"
        data-fold={row.track.id}
        style={{ width }}
        onPointerMove={(e) => {
          const id = e.buttons ? null : pickAt(e.clientX, e.clientY);
          if (id !== hot) setHot(id);
        }}
        onPointerLeave={() => hot && setHot(null)}
      >
        {on &&
          row.fold.map((t, j) => {
            const s = foldSlot(j, n, row.h);
            return (on.get(t.id) || [])
              .filter((c) => !hidden.has(c.id) && near(c.at, c.at + c.dur))
              .map((c) => (
                <i
                  key={c.id}
                  className={
                    've-fold-bar k-' +
                    c.kind +
                    (selSet.has(c.id) ? ' on' : '') +
                    (c.id === hot ? ' hot' : '') +
                    (t.lock ? ' is-locked' : '') +
                    (t.hide || t.mute ? ' is-off' : '')
                  }
                  data-fclip={t.lock ? undefined : c.id}
                  style={{
                    left: x(c.at),
                    width: Math.max(2, c.dur * pps),
                    top: s.top,
                    height: s.h,
                    '--bar': `${s.bar}px`,
                  }}
                />
              ));
          })}
      </div>
    </div>
  );
}

/** A clip on its lane: its frames, picture, words or waveform, its
    name, grips to trim it, how it fades and where its keyframes are; in a
    group picked (`kin`), a group in groups (`inside`, their names), seen
    through a matte or one (`matte`: 'through' | 'matte'). */
const Clip = memo(function Clip({
  c,
  face,
  on,
  left,
  width,
  pps,
  h,
  store,
  name,
  marks,
  tick,
  vis,
  visTo,
  lane,
  ops,
  mix,
  twirl,
  kin,
  inside,
  matte,
}) {
  // How long its animations take to bring it in and take it out (anims.js).
  const fadeIn = c.kind === 'audio' ? c.fadeIn : inEnd(c) || c.fadeIn;
  const fadeOut = c.kind === 'audio' ? c.fadeOut : outStart(c) || c.fadeOut;
  const sp = E.speedOf(c);
  const group = c.kind === 'group';
  // (A scene collapsed with changes to its layers is its group, drawn as
  // the scene: `face`, its frames over the group's time.)
  const look = face ? { ...face, at: c.at, dur: c.dur } : c;
  return (
    <div
      className={
        've-clip k-' +
        look.kind +
        (toRecord(c) ? ' is-rec' : '') +
        (on ? ' on' : '') +
        (lane.lock ? ' is-locked' : '') +
        (width < 40 ? ' is-thin' : '') +
        (c.grp || face ? ' in-group' : '') +
        (c.mute && soundy(c) ? ' is-muted' : '') +
        (twirl ? ' has-twirl' : '') +
        (kin ? ' is-kin' : '') +
        (matte ? ' is-' + matte : '')
      }
      data-clip={c.id}
      style={{ left, width: Math.max(3, width) }}
    >
      <ClipFace
        c={look}
        width={width}
        pps={pps}
        h={h}
        store={store}
        tick={tick}
        vis={vis}
        visTo={visTo}
      />
      {/* A screen recording's zooms (ZoomStrip.jsx). */}
      {isScreen(c) && ops && (
        <ZoomStrip
          c={c}
          pps={pps}
          width={width}
          ops={ops}
          locked={!!lane.lock}
        />
      )}
      <span className="ve-clip-name">
        {/* Its twirl: expanded into its layers, or collapsed back. */}
        {twirl && (
          <button
            type="button"
            className={'ve-twirl is-' + twirl}
            aria-label={
              twirl === 'open' ? 'Collapse layers' : 'Expand into layers'
            }
            aria-expanded={twirl === 'open'}
            data-tip={twirl === 'open' ? 'Collapse' : 'Expand'}
            disabled={twirl === 'opening' || !!lane.lock}
            onClick={() => ops.twirl(c.id)}
          >
            {twirl === 'opening' ? (
              <span className="spin" />
            ) : (
              <Icon name="chev-r" />
            )}
          </button>
        )}
        {(group || c.grp || face) && <Icon name="group" />}
        {/* A freeze frame (freeze.js). */}
        {E.isFreeze(c) && <Icon name="freeze" />}
        {/* Muted (a clip recorded again is, under its take). */}
        {c.mute && soundy(c) && <Icon name="volume-x" />}
        {/* Seen through what's above it, or what's seen through (trackMattes.js). */}
        {matte && (
          <i
            className="ve-clip-matte"
            data-tip={matte === 'through' ? 'Matted' : 'Matte'}
          >
            <Icon name="layer-mask" />
          </i>
        )}
        {/* (A group in groups: theirs, outermost first.) */}
        {inside && <span className="ve-clip-in">{inside} ›</span>}
        <span className="ve-clip-txt">
          {c.kind === 'text' ? c.text || 'Text' : name}
        </span>
        {marks && <ClipMarks marks={marks} width={width} name={name} />}
        {ramped(c) ? (
          <em>{rampWords(c)}</em>
        ) : (
          sp !== 1 && <em>{Math.round(sp * 100) / 100}×</em>
        )}
      </span>
      {fadeIn > 0 && (
        <i className="ve-fade in" style={{ width: fadeWidth(fadeIn, c.dur) }} />
      )}
      {fadeOut > 0 && (
        <i
          className="ve-fade out"
          style={{ width: fadeWidth(fadeOut, c.dur) }}
        />
      )}
      {c.keys && c.kind !== 'audio' && (
        <ClipKeys c={c} pps={pps} ops={ops} locked={!!lane.lock} />
      )}
      {ops &&
        soundy(c) &&
        (c.kind === 'audio' ||
          on ||
          c.keys?.vol?.length ||
          (c.vol ?? 1) !== 1 ||
          mix) &&
        width >= 24 && (
          <VolLine c={c} pps={pps} ops={ops} mix={mix} locked={!!lane.lock} />
        )}
      {/* Past its file's end (a ramp that plays more of it than there is):
          its last frame held, hatched. */}
      {ramped(c) && overrun(c) > 0 && (
        <i
          className="ve-over"
          style={{ width: Math.min(width, overrun(c) * pps) }}
        />
      )}
      {ops && ramped(c) && width >= 24 && (
        <SpeedLine c={c} pps={pps} ops={ops} locked={!!lane.lock} />
      )}
      {/* (A group spans its layers: trimmed, they are.) */}
      {!lane.lock && !group && (
        <>
          <i className="ve-grip s" data-grip="start" />
          <i className="ve-grip e" data-grip="end" />
        </>
      )}
    </div>
  );
});

/* What's been done to a clip (clipMarks.js: `marks`, its ids), each a
   small icon in its name's colour named by its tip, one on its way
   pulsing; where they'd crowd its name, a dot for them all. */
function ClipMarks({ marks, width, name }) {
  const list = marks.split(' ').map((m) => ({
    ...MARKS[m.replace('~', '')],
    id: m.replace('~', ''),
    busy: m.endsWith('~'),
  }));
  const fit = markFit(width, list.length, name);
  if (!fit) return null;
  if (fit === 'dot')
    return (
      <i
        className={'ve-clip-dot' + (list.some((m) => m.busy) ? ' is-busy' : '')}
        data-tip={list.map((m) => m.tip).join(', ')}
      />
    );
  return (
    <span className="ve-clip-marks">
      {list.map((m) => (
        <i
          key={m.id}
          className={m.busy ? 'is-busy' : undefined}
          data-tip={m.tip}
        >
          <Icon name={m.icon} />
        </i>
      ))}
    </span>
  );
}

/* A J or L cut (splits.js) over the bottom of its lane, where the clips'
   sound shows: from the picture's cut to the sound's, the sound crossing it
   drawn there (the scene after's from before its picture, or the one
   before's past its end). Its outer end is dragged: across the cut a J
   becomes an L, and let go at the cut it's a straight cut again. */
const SPLIT_H = 14;
function SplitBand({ cut, s, top, x, pps, tAt, fps, store, tick, ops, can }) {
  const { openMenu } = useUI();
  const j = s > 0;
  const w = Math.abs(s) * pps;
  const src = j ? cut.clip : cut.from;
  // (The part of its file there, at its speed as it goes: speedMap.js.)
  const sound = useMemo(
    () => (j ? partOf(src, -s, s) : partOf(src, src.dur, -s)),
    [src, s, j],
  );
  const drag = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const room = splitRoom(cut);
    follow(
      el,
      (ev) => {
        let v = clamp(
          E.onFrame(cut.at - tAt(ev.clientX), fps),
          -room.l,
          room.j,
        );
        // Near the cut: a straight one.
        if (Math.abs(v) * pps < 6) v = 0;
        ops.patchDraft(cut.clip.id, { split: v || undefined });
      },
      () => ops.commitDraft(),
    );
  };
  return (
    <span
      className={'ve-split ' + (j ? 'j' : 'l')}
      style={{
        left: x(j ? cut.at - s : cut.at),
        width: Math.max(2, w),
        top,
        height: SPLIT_H,
      }}
    >
      {w >= 4 && <Wave c={sound} width={w} store={store} tick={tick} small />}
      <b className="ve-split-tag">{j ? 'J' : 'L'}</b>
      {can && (
        <i
          className="ve-split-grip"
          data-cut=""
          data-tip={j ? 'J cut' : 'L cut'}
          onPointerDown={drag}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openMenu(
              { x: e.clientX, y: e.clientY },
              [
                { v: 'none', label: 'Straight cut', icon: 'transition' },
                {
                  v: 'flip',
                  label: j ? 'Make it an L cut' : 'Make it a J cut',
                  icon: 'transition',
                },
              ],
              (v) =>
                ops.splitCut(
                  cut.clip.id,
                  v === 'flip' ? (j ? 'l' : 'j') : null,
                ),
            );
          }}
        />
      )}
    </span>
  );
}

// A clip with a sound of its own to set the volume of (not a freeze frame).
const soundy = (c) =>
  (c.kind === 'audio' || (c.kind === 'video' && !c.html && !E.isFreeze(c))) &&
  !!c.asset &&
  !toRecord(c);
const r3 = (n) => Math.round(n * 1000) / 1000;
// The line's height for a volume (0–200%: 100% half way up), as a share of
// the clip's from its top.
const yOf = (v) => 0.1 + (1 - clamp(v, 0, 2) / 2) * 0.8;

/* A clip's keyframes (keys.js) as diamonds along it, at their times (a key
   past an edge, kept by a split or trim for the motion up to it, isn't
   shown): click one to go to it (the inspector shows how it eases), drag
   it to move it (every keyframe at that time), double-click it for its
   ease to the next one. */
const KEY_BOX = 15;
function ClipKeys({ c, pps, ops, locked }) {
  const [pop, setPop] = useState(null); // { el, t } while its ease is open
  // The last press, to tell a double-click (the clip holds the pointer
  // during a press, so the page's dblclick goes to the clip).
  const last = useRef(null);
  const times = keyTimes(c, KEYABLE);
  const onDown = (e, t) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    leaveField();
    ops.select([c.id]);
    ops.seek(c.at + t);
    const again =
      last.current &&
      last.current.t === t &&
      e.timeStamp - last.current.at < 400;
    last.current = again ? null : { t, at: e.timeStamp };
    if (again) return open(e.currentTarget, t);
    if (locked || !ops.patchDraft) return;
    // The clip holds the pointer: the diamond moves (and is drawn again)
    // as it's dragged.
    const el = e.currentTarget.closest('.ve-clip');
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    let moved = false;
    follow(
      el,
      (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 3) return;
        moved = true;
        const to =
          Math.round(clamp(t + (ev.clientX - x0) / pps, 0, c.dur) * 100) / 100;
        ops.patchDraft(c.id, { keys: moveKeys(c, t, to).keys });
        ops.seek(c.at + to);
      },
      () => moved && ops.commitDraft(),
    );
  };
  const open = (el, t) => !locked && easeAt(c, t) && setPop({ el, t });
  const next = pop ? times.find((t) => t > pop.t + 1e-3) : null;
  return (
    <>
      {times.map((t) => {
        // Its box kept inside the clip (one at an end would be half cut
        // off), the diamond at its time, both as shares of the clip
        // (wheelZoom.js keyPlace): a zoom's step sets neither again. (The
        // diamond is drawn after its box, lit as it's pointed at.)
        const at = keyPlace(t, c.dur, KEY_BOX);
        return (
          <Fragment key={t}>
            <i
              className={
                've-key' + (pop && Math.abs(pop.t - t) < 1e-3 ? ' on' : '')
              }
              style={{ left: at.box }}
              data-tip="Keyframe"
              onPointerDown={(e) => onDown(e, t)}
            />
            <b className="ve-key-dot" style={{ left: at.dot }} />
          </Fragment>
        );
      })}
      {pop && easeAt(c, pop.t) && (
        <EasePop
          anchor={pop.el}
          value={easeAt(c, pop.t)}
          length={next != null ? next - pop.t : 0}
          onCommit={(ease, o) => ops.easeKeys(c.id, pop.t, ease, o)}
          onClose={() => setPop(null)}
        />
      )}
    </>
  );
}

/* A sound's volume as a line over its waves: drag it up or down (all its
   keyframes with it), ⌥-click it for a keyframe there, drag a keyframe's
   dot, double-click one to take it off. Music under voices shows, dashed,
   how quiet it goes while they speak. */
function VolLine({ c, pps, ops, mix, locked }) {
  const [tag, setTag] = useState(null); // { x, y, v } while dragging
  // (Worked out when it changes: a whole film's mix has hundreds of points.)
  const line = useMemo(
    () =>
      volPoints(c)
        .map(([t, v]) => `${r3(t)},${r3(yOf(v) * 100)}`)
        .join(' '),
    [c],
  );
  const ducked = useMemo(
    () =>
      mix
        ? gainPoints({ ...c, fadeIn: 0, fadeOut: 0 }, mix)
            .map(([t, v]) => `${r3(t - c.at)},${r3(yOf(v) * 100)}`)
            .join(' ')
        : null,
    [c, mix],
  );
  const keys = useMemo(
    () =>
      (c.keys?.vol || [])
        .map((k, i) => [k, i])
        .filter(([[t]]) => t >= -1e-3 && t <= c.dur + 1e-3),
    [c],
  );
  const boxOf = (el) => el.closest('.ve-clip').getBoundingClientRect();
  const pct = (v) => `${Math.round(v * 100)}%`;
  // A drag from the pointer at `e`: `move(dt, dv, ev)` as it goes (seconds
  // along, volume up), one undo step once it's let go.
  const drag = (e, move) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const r = boxOf(el);
    const x0 = e.clientX,
      y0 = e.clientY;
    follow(
      el,
      (ev) =>
        move(
          (ev.clientX - x0) / pps,
          (-(ev.clientY - y0) / (r.height * 0.8)) * 2,
          ev,
          r,
        ),
      () => {
        ops.commitDraft();
        setTag(null);
      },
    );
  };
  const onLine = (e) => {
    if (e.button !== 0 || locked) return;
    e.stopPropagation();
    e.preventDefault();
    leaveField();
    ops.select([c.id]);
    const r = boxOf(e.currentTarget);
    const t = clamp((e.clientX - r.left) / pps, 0, c.dur);
    // ⌥-click: a keyframe there, at the volume there.
    if (e.altKey) {
      const k = withKey(c, 'vol', r3(t), r3(valueAt(c, 'vol', t)));
      ops.patch(c.id, { keys: k.keys });
      return;
    }
    const list = c.keys?.vol;
    drag(e, (dt, dv, ev, box) => {
      const patch = list?.length
        ? {
            keys: {
              ...c.keys,
              vol: list.map(([kt, kv, ...rest]) => [
                kt,
                r3(clamp(kv + dv, 0, 2)),
                ...rest,
              ]),
            },
          }
        : { vol: r3(clamp((c.vol ?? 1) + dv, 0, 2)) };
      ops.patchDraft(c.id, patch);
      const v = list?.length
        ? clamp(valueAt(c, 'vol', t) + dv, 0, 2)
        : patch.vol;
      setTag({ x: ev.clientX - box.left, y: yOf(v) * box.height, v });
    });
  };
  const onKey = (e, i) => {
    if (e.button !== 0 || locked) return;
    e.stopPropagation();
    e.preventDefault();
    leaveField();
    ops.select([c.id]);
    const list = c.keys.vol;
    const [t0, v0] = list[i];
    const lo = i > 0 ? list[i - 1][0] + 0.01 : 0,
      hi = i < list.length - 1 ? list[i + 1][0] - 0.01 : c.dur;
    drag(e, (dt, dv, ev, box) => {
      const t = r3(clamp(t0 + dt, lo, Math.max(lo, hi))),
        v = r3(clamp(v0 + dv, 0, 2));
      ops.patchDraft(c.id, {
        keys: {
          ...c.keys,
          vol: list.map((k, j) => (j === i ? [t, v, ...k.slice(2)] : k)),
        },
      });
      setTag({ x: t * pps, y: yOf(v) * box.height, v });
    });
  };
  const offKey = (e, t) => {
    e.stopPropagation();
    if (locked) return;
    const k = withoutKey(c, 'vol', t);
    ops.patch(c.id, { keys: k.keys, vol: k.vol });
  };
  return (
    <span className="ve-vol" data-vol="">
      <svg
        viewBox={`0 0 ${Math.max(0.001, c.dur)} 100`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {ducked && (
          <polyline
            className="ve-vol-duck"
            points={ducked}
            vectorEffect="non-scaling-stroke"
          />
        )}
        <polyline
          className="ve-vol-line"
          points={line}
          vectorEffect="non-scaling-stroke"
        />
        {!locked && (
          <polyline
            className="ve-vol-hit"
            points={line}
            vectorEffect="non-scaling-stroke"
            onPointerDown={onLine}
          />
        )}
      </svg>
      {keys.map(([[t, v], i]) => (
        <i
          key={i}
          className="ve-vol-key"
          style={{ left: t * pps, top: `${yOf(v) * 100}%` }}
          onPointerDown={(e) => onKey(e, i)}
          onDoubleClick={(e) => offKey(e, t)}
        />
      ))}
      {tag && (
        <em className="ve-vol-tag" style={{ left: tag.x, top: tag.y }}>
          {pct(tag.v)}
        </em>
      )}
    </span>
  );
}

// A ramped clip's speeds, slowest to fastest within it ("1–2×").
function rampWords(c) {
  const vs = [
    speedAt(c, 0),
    speedAt(c, c.dur),
    ...c.keys.speed
      .filter(([t]) => t > 0 && t < c.dur)
      .map(([t]) => speedAt(c, t)),
  ];
  const f = (v) => String(Math.round(v * 100) / 100);
  const lo = Math.min(...vs),
    hi = Math.max(...vs);
  return hi - lo < 0.01 ? `${f(lo)}×` : `${f(lo)}–${f(hi)}×`;
}
// The speed line's height for a speed, as a share of the clip's from its
// top: 1× half way, 4× near the top and ¼× near the bottom, each doubling
// as far as the last.
const LOG_LO = Math.log2(SPEED_MIN),
  LOG_HI = Math.log2(SPEED_MAX);
const speedY = (v) =>
  0.1 +
  (1 -
    (Math.log2(clamp(v, SPEED_MIN, SPEED_MAX)) - LOG_LO) / (LOG_HI - LOG_LO)) *
    0.8;
const r2 = (n) => Math.round(n * 100) / 100;
// A speed dragged near one of these (a few pixels on a lane) is that one.
const SPEED_STOPS = [0.25, 0.5, 1, 1.5, 2, 3, 4];
const stopNear = (v) =>
  SPEED_STOPS.find((s) => Math.abs(Math.log2(v / s)) < 0.08) ?? v;

/* A speed ramp (speedMap.js) as a line along its clip, faster higher, its
   keyframes as dots on it: drag one up or down for its speed, along to
   move it, double-click one to take it off, ⌥-click the line for a
   keyframe there. The clip stays as long, the part of its file it plays
   following. */
function SpeedLine({ c, pps, ops, locked }) {
  const [tag, setTag] = useState(null); // { x, y, v } while dragging
  const line = useMemo(() => {
    const n = Math.max(2, Math.min(400, Math.ceil(c.dur * 30)));
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = (c.dur * i) / n;
      return `${r3(t)},${r3(speedY(speedAt(c, t)) * 100)}`;
    }).join(' ');
  }, [c]);
  const keys = useMemo(
    () =>
      (c.keys?.speed || [])
        .map((k, i) => [k, i])
        .filter(([[t]]) => t >= -1e-3 && t <= c.dur + 1e-3),
    [c],
  );
  const boxOf = (el) => el.closest('.ve-clip').getBoundingClientRect();
  const onLine = (e) => {
    if (e.button !== 0 || locked || !e.altKey) return;
    e.stopPropagation();
    e.preventDefault();
    leaveField();
    ops.select([c.id]);
    const r = boxOf(e.currentTarget);
    const t = r3(clamp((e.clientX - r.left) / pps, 0, c.dur));
    ops.patch(c.id, { keys: withKey(c, 'speed', t, r2(speedAt(c, t))).keys });
  };
  const onKey = (e, i) => {
    if (e.button !== 0 || locked) return;
    e.stopPropagation();
    e.preventDefault();
    leaveField();
    ops.select([c.id]);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const r = boxOf(el);
    const list = c.keys.speed;
    const [t0, v0] = list[i];
    const lo = i > 0 ? list[i - 1][0] + 0.01 : 0,
      hi = i < list.length - 1 ? list[i + 1][0] - 0.01 : c.dur;
    const x0 = e.clientX,
      y0 = e.clientY;
    follow(
      el,
      (ev) => {
        const t = r3(clamp(t0 + (ev.clientX - x0) / pps, lo, Math.max(lo, hi)));
        // Up or down a doubling for each quarter of the line's height.
        const v = r2(
          stopNear(
            clamp(
              v0 *
                2 **
                  ((-(ev.clientY - y0) / (r.height * 0.8)) * (LOG_HI - LOG_LO)),
              SPEED_MIN,
              SPEED_MAX,
            ),
          ),
        );
        ops.patchDraft(c.id, {
          keys: {
            ...c.keys,
            speed: list.map((k, j) => (j === i ? [t, v, ...k.slice(2)] : k)),
          },
        });
        setTag({ x: t * pps, y: speedY(v) * r.height, v });
      },
      () => {
        ops.commitDraft();
        setTag(null);
      },
    );
  };
  const offKey = (e, t) => {
    e.stopPropagation();
    if (locked) return;
    const k = withoutKey(c, 'speed', t);
    ops.patch(c.id, {
      keys: k.keys,
      speed: k.speed === 1 ? undefined : k.speed,
    });
  };
  return (
    <span className="ve-speed" data-speed="">
      <svg
        viewBox={`0 0 ${Math.max(0.001, c.dur)} 100`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polyline
          className="ve-speed-line"
          points={line}
          vectorEffect="non-scaling-stroke"
        />
        {!locked && (
          <polyline
            className="ve-speed-hit"
            points={line}
            vectorEffect="non-scaling-stroke"
            onPointerDown={onLine}
          />
        )}
      </svg>
      {keys.map(([[t], i]) => (
        <i
          key={i}
          className="ve-speed-key"
          style={{ left: t * pps, top: `${speedY(speedAt(c, t)) * 100}%` }}
          onPointerDown={(e) => onKey(e, i)}
          onDoubleClick={(e) => offKey(e, t)}
        />
      ))}
      {/* (Under the dot near the clip's top, where it would be cut off.) */}
      {tag && (
        <em
          className={'ve-vol-tag' + (tag.y < 24 ? ' is-below' : '')}
          style={{ left: tag.x, top: tag.y }}
        >
          {tag.v}×
        </em>
      )}
    </span>
  );
}

// What a clip shows inside: a video's frames along it (only where it's in
// view), a picture repeated, a sound's waveform, or nothing (words).
function ClipFace({ c, width, pps, h, store, tick, vis, visTo }) {
  // A placeholder still to be recorded (record.js).
  if (toRecord(c))
    return (
      <span className="ve-rec-face">
        <Icon name={REC_ICON[c.rec]} />
        {width > 120 && <em>To record</em>}
      </span>
    );
  if (c.kind === 'video') {
    // An HTML scene's frames as it's drawn (media.js).
    const id = E.mediaOf(c);
    const th = store.thumbsNow(id);
    const fh = h - 2;
    const tw = Math.max(24, Math.round(fh * (th.ar || 16 / 9)));
    const n = Math.min(400, Math.ceil(width / tw));
    const from = Math.max(0, Math.floor(((vis - c.at) * pps) / tw)),
      to = Math.min(n, Math.ceil(((visTo - c.at) * pps) / tw));
    // Until its frames are made, its poster.
    const poster = !th.list.length && store.posterUrl(id);
    // A freeze frame: its one frame, read from its file (freezeStill.js),
    // the filmstrip's frame before it until then.
    const still = E.isFreeze(c) ? stillNow(store, id, c.freeze) : null;
    const tiles = [];
    for (let i = from; i < to; i++) {
      const time = E.sourceTime(c, c.at + (i * tw + tw / 2) / pps);
      const k = Math.min(
        th.list.length - 1,
        Math.max(0, (E.isFreeze(c) ? Math.floor : Math.round)(time / th.step)),
      );
      const url = still || th.list[k]?.url;
      tiles.push(
        url || poster ? (
          <img
            key={i}
            src={url || poster}
            className={url ? undefined : 'ph'}
            alt=""
            draggable="false"
            style={{ left: i * tw, width: tw }}
          />
        ) : (
          <i
            key={i}
            className="ve-strip-ph"
            style={{ left: i * tw, width: tw }}
          />
        ),
      );
    }
    return (
      <span className="ve-strip">
        {tiles}
        {!c.html && !E.isFreeze(c) && (
          <Wave c={c} width={width} store={store} tick={tick} small />
        )}
      </span>
    );
  }
  if (c.kind === 'image') {
    // Until its file is here, its thumbnail.
    const href =
      (store.imageNow(c.asset) && store.hrefNow(c.asset)) ||
      store.posterUrl(c.asset);
    return (
      <span
        className="ve-pic"
        style={
          href
            ? { backgroundImage: `url("${href}")`, backgroundSize: `auto 100%` }
            : undefined
        }
      />
    );
  }
  if (c.kind === 'audio')
    return <Wave c={c} width={width} store={store} tick={tick} />;
  return null;
}

// A sound's loudness over the part of its file the clip plays.
function Wave({ c, width, store, tick, small }) {
  const peaks = store.peaksNow(c.asset);
  const d = useMemo(() => {
    if (!peaks || width < 4) return null;
    const n = Math.max(2, Math.min(1200, Math.round(width / 2.5)));
    const sp = E.speedOf(c);
    const from = (c.in || 0) * PEAK_RATE,
      span = c.dur * sp * PEAK_RATE;
    // Where in its file each step along it is (ramped: at its speed as it
    // goes, speedMap.js).
    const ramp = ramped(c);
    const at = (k) =>
      ramp ? fileAt(c, (k / n) * c.dur) * PEAK_RATE : from + (k / n) * span;
    const vol = Math.min(1.4, c.vol ?? 1);
    const top = [],
      bot = [];
    for (let i = 0; i < n; i++) {
      const a = Math.floor(at(i)),
        b = Math.max(a + 1, Math.floor(at(i + 1)));
      let m = 0;
      for (let j = a; j < b && j < peaks.length; j++) m = Math.max(m, peaks[j]);
      const v = Math.max(0.02, Math.min(1, m * vol)) * 48;
      top.push(`${i},${(50 - v).toFixed(1)}`);
      bot.push(`${i},${(50 + v).toFixed(1)}`);
    }
    return {
      n,
      path: `M0,50 L${top.join(' L')} L${n - 1},50 L${bot.reverse().join(' L')} Z`,
    };
    // (`tick`: as its peaks are read; once they're all here, they're still.)
  }, [
    peaks,
    width,
    c.in,
    c.dur,
    c.speed,
    rampKey(c),
    c.vol,
    store.peaksDone(c.asset) || tick,
  ]);
  if (!d) return small ? null : <span className="ve-wave-ph" />;
  return (
    <svg
      className={'ve-wave' + (small ? ' small' : '')}
      viewBox={`0 0 ${d.n - 1} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={d.path} />
    </svg>
  );
}
