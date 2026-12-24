import * as E from './edit.js';
import * as CH from './chapterMarks.js';

/* Markers: notes on moments of a video edit for whoever edits it (fix the
   colour here, the music hits here, a retake to drop in), as Premiere's
   and Final Cut's markers are. Each is a small flag on the timeline's
   ruler in one of a few colours, with a short note, kept on the edit as
   `markers` ([{ id, at, name?, color? }] by time: edit.js normMarkers).
   Unlike chapters (chapterMarks.js), which name the video's parts for
   YouTube and View, markers are never in the video, its export or its
   description; one can be made a chapter. M adds one at the playhead, ;
   and ' go to the one before and after, and a marker follows the moment
   it's on as the edit changes, as a chapter does. */

const EPS = 1e-3;
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const clean = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, E.MARKER_NAME_MAX);
// Two markers this close are one (half a frame at 60 a second).
const SAME = 0.008;
/** Each colour's name, as menus and agents say it. */
export const MARKER_COLOR_NAMES = {
  yellow: 'Yellow',
  red: 'Red',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
};
/** Marker `m`'s colour (its own, else the first). */
export const colorOf = (m) =>
  E.MARKER_COLORS.includes(m?.color) ? m.color : E.MARKER_COLORS[0];

/** Edit `edit`'s markers, by time, each numbered from 1 (`n`). */
export const markersOf = (edit) =>
  (edit?.markers || []).map((m, i) => ({ ...m, n: i + 1 }));
/** What a marker is called: its note, else "Marker 2". */
export const markerName = (m) => m.name || `Marker ${m.n ?? ''}`.trim();
/** Whether `sel` (the editor's picked ids) is a marker: its id, or null. */
export const markerOfSel = (sel) =>
  sel?.length === 1 && sel[0]?.startsWith('mk:') ? sel[0].slice(3) : null;

/** Whether markers `list` fit on an edit's node (edit.js MARKERS_MAX,
    MARKER_BYTES): a canvas item holds 16 KB, and every save of one that
    didn't would fail. */
export const markersFit = (list) =>
  list.length <= E.MARKERS_MAX && E.markerBytes(list) <= E.MARKER_BYTES - 2;
/** What's said when there's no room for another marker or a longer note. */
export const FULL = `There’s no room for more markers: a video keeps up to ${E.MARKERS_MAX}, their notes about ${E.MARKER_BYTES.toLocaleString('en-US')} characters in all. Delete some, or shorten their notes.`;

/** Edit `edit` with a marker at `t` (`name` its note, `color` one of
    MARKER_COLORS): the edit, and the new marker's id; one there already
    (within half a frame): the edit as it was, and its id; no room for
    another (markersFit): the edit as it was, and null. */
export function addMarker(edit, t, { name = '', color } = {}) {
  const list = edit.markers || [];
  const at = r3(clamp(t, 0, E.MAX_LEN));
  const near = list.find((m) => Math.abs(m.at - at) < SAME);
  if (near) return [edit, near.id];
  const id = E.shortId(new Set(list.map((m) => m.id)), 4);
  const m = {
    id,
    at,
    ...(clean(name) ? { name: clean(name) } : {}),
    ...(color && color !== E.MARKER_COLORS[0] && E.MARKER_COLORS.includes(color)
      ? { color }
      : {}),
  };
  if (!markersFit([...list, m])) return [edit, null];
  return [{ ...edit, markers: E.normMarkers([...list, m]) }, id];
}
/** Edit `edit` with marker `id` at `at`, its note `name` or its colour
    `color` instead. */
export function setMarker(edit, id, { at, name, color } = {}) {
  const list = edit.markers || [];
  const i = list.findIndex((m) => m.id === id);
  if (i < 0) return edit;
  const m = { ...list[i] };
  if (name !== undefined) {
    if (clean(name)) m.name = clean(name);
    else delete m.name;
  }
  if (color !== undefined) {
    if (
      color &&
      color !== E.MARKER_COLORS[0] &&
      E.MARKER_COLORS.includes(color)
    )
      m.color = color;
    else delete m.color;
  }
  if (at !== undefined && Number.isFinite(+at))
    m.at = r3(clamp(+at, 0, E.MAX_LEN));
  if (
    m.name === list[i].name &&
    m.color === list[i].color &&
    m.at === list[i].at
  )
    return edit;
  const next = list.map((x, k) => (k === i ? m : x));
  // (A longer note that doesn't fit isn't kept: markersFit.)
  if (!markersFit(next)) return edit;
  return { ...edit, markers: E.normMarkers(next) };
}
/** Edit `edit` without marker `id`. */
export function removeMarker(edit, id) {
  const list = edit.markers || [];
  const rest = list.filter((m) => m.id !== id);
  if (rest.length === list.length) return edit;
  return withMarkers(edit, rest);
}
/** Edit `edit` with markers `list` instead of its own (none: without). */
export function withMarkers(edit, list) {
  const markers = E.normMarkers(list);
  const next = { ...edit, markers };
  if (!markers.length) delete next.markers;
  return next;
}
/** Edit `edit` with marker `id` made a chapter (chapterMarks.js) where it
    is, its note the chapter's name, and the marker gone: the edit and the
    chapter's id (null when it couldn't be: one starts there already,
    within half a second, or it's past the end). */
export function markerToChapter(edit, id) {
  const m = (edit.markers || []).find((x) => x.id === id);
  if (!m) return [edit, null];
  const len = E.lengthOf(edit);
  if (m.at > Math.max(0, len - E.CHAPTER_GAP) + EPS) return [edit, null];
  const [next, ch] = CH.addChapter(edit, m.at, m.name || '');
  if (next === edit) {
    // One there already: named from the marker when it has no name.
    const there = edit.chapters?.find((c) => c.id === ch);
    if (!there || Math.abs(there.at - m.at) > E.CHAPTER_GAP)
      return [edit, null];
    const named =
      !there.name && m.name ? CH.setChapter(edit, ch, { name: m.name }) : edit;
    return [removeMarker(named, id), ch];
  }
  return [removeMarker(next, id), ch];
}

/** The marker after the playhead `t` (`dir` 1) or before it (-1), or null. */
export function markerNear(edit, t, dir) {
  const list = edit.markers || [];
  const tol = 0.5 / (edit.fps || 30);
  return (
    (dir > 0
      ? list.find((m) => m.at > t + tol)
      : list.findLast((m) => m.at < t - tol)) || null
  );
}

/** Edit `next`, made from `prev`, with each marker on the same moment it
    was on (chapterMarks.js whereNow): moved as its scene was by a trim or a
    cut before it, the scene moved or split. One whose scene was taken out
    goes where what came after it starts. Markers added or moved by the
    change stay where they are. */
export function followMarkers(prev, next) {
  const list = next?.markers;
  if (
    !list?.length ||
    !prev?.markers?.length ||
    prev === next ||
    prev.clips === next.clips
  )
    return next;
  const was = new Map(prev.markers.map((m) => [m.id, m]));
  let moved = false;
  const out = list.map((m) => {
    const p = was.get(m.id);
    if (!p || Math.abs(p.at - m.at) > EPS) return m;
    const now = CH.whereNow(prev, next, p.at);
    if (!now || Math.abs(now.at - m.at) < EPS) return m;
    moved = true;
    return { ...m, at: r3(Math.max(0, now.at)) };
  });
  return moved ? { ...next, markers: E.normMarkers(out) } : next;
}
