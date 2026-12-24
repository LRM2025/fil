import * as E from './edit.js';
import { fileAt, fileEnd, timeAt } from './speedMap.js';

/* A video's chapters, as YouTube has them: named parts (a hook, a sponsor,
   a how-to, an outro) one after another from the start, each running to
   the next one's start, the last to the end. Kept on the edit as
   `chapters` ([{ id, name, at }] by start, the first always at 0:00:
   edit.js normChapters). The timeline's Chapters row names, adds and moves
   them (Timeline.jsx), the inspector lists them with a copy for a YouTube
   description (ChaptersPanel.jsx), and View shows them as the scrub bar's
   parts, the one playing named by the time (Stage.jsx). A chapter starts on a
   scene and follows it as the edit changes: a trim or a cut before it, the
   scene moved or split. */

const EPS = 1e-3;
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const clean = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, E.CHAPTER_NAME_MAX);
// YouTube shows chapters from a description with at least 3, each 10 s or
// longer, the first at 0:00.
export const YT_MIN = 3;
export const YT_LEN = 10;
/** Names to start from (the inspector's). */
export const CHAPTER_NAMES = [
  'Hook',
  'Intro',
  'Sponsor',
  'How-to',
  'Demo',
  'Recap',
  'Outro',
];
// The first chapter's name when one is added further in on an edit with
// none: the part before it.
const FIRST = 'Intro';

/** Chapter `c`'s name, or "Chapter 2" for one without. */
export const chapterName = (c) => c.name || `Chapter ${c.n}`;

/** Edit `edit`'s chapters as they play: [{ id, name, at, end, n }] (n from
    1), those starting before its end (the first always); [] for none. */
export function chaptersOf(edit) {
  const list = edit?.chapters;
  if (!list?.length) return [];
  const len = E.lengthOf(edit);
  const shown = list.filter((c, i) => i === 0 || c.at < len - EPS);
  return shown.map((c, i) => ({
    ...c,
    n: i + 1,
    end: i + 1 < shown.length ? shown[i + 1].at : Math.max(len, c.at),
  }));
}
/** The chapter of `list` (chaptersOf) playing at `t`. */
export function chapterAt(list, t) {
  for (let i = list.length - 1; i >= 0; i--)
    if (t >= list[i].at - EPS) return list[i];
  return list[0] || null;
}
/** Whether `sel` (the editor's picked ids) is a chapter: its id, or null. */
export const chapterOfSel = (sel) =>
  sel?.length === 1 && sel[0].startsWith('ch:') ? sel[0].slice(3) : null;

/* A chapter zoomed to on the timeline (double-clicked, or Z at the
   playhead): it fills the lanes' view, a little room spare either side. */
/** The timeline's zoom and scroll that show `a` to `b` seconds across a
    view `width` px wide (the lanes', after their names): { pps, left },
    left the scroll, with time 0 `pad` px into the lanes. `room` px (at
    most a twentieth of the view) stay spare either side; pps keeps within
    `min`–`max`, and a span too short to fill the view at `max` sits in
    its middle. One from the start shows from there (the lanes don't
    scroll before it), its end where it would land. */
export function spanView(
  a,
  b,
  width,
  { pad = 0, room = 48, min = 0, max = Infinity } = {},
) {
  const w = Math.max(1, width);
  const side = Math.min(room, w / 20);
  const span = Math.max(1e-6, b - a);
  const pps = clamp((w - 2 * side) / span, min, max);
  const left =
    span * pps < w - 2 * side - 0.5
      ? pad + ((a + b) / 2) * pps - w / 2
      : pad + a * pps - side;
  if (left >= 0) return { pps, left };
  return {
    pps: clamp((w - side - pad) / Math.max(1e-6, b), min, max),
    left: 0,
  };
}
/** The view `p` (0–1) of the way from `from` to `to` ({ pps, left },
    spanView's) when zooming to `a`–`b`: the span's ends glide straight
    from where they showed to where they land, so it grows (or shrinks)
    into place. */
export function spanAt(a, b, from, to, p, pad = 0) {
  if (p >= 1) return to;
  if (p <= 0) return from;
  if (b - a < 1e-6)
    return {
      pps: from.pps + (to.pps - from.pps) * p,
      left: from.left + (to.left - from.left) * p,
    };
  const at = (v, t) => pad + t * v.pps - v.left;
  const xa = at(from, a) + (at(to, a) - at(from, a)) * p,
    xb = at(from, b) + (at(to, b) - at(from, b)) * p;
  const pps = (xb - xa) / (b - a);
  return { pps, left: pad + a * pps - xa };
}

/** The timeline's scroll that shows `t` seconds, at `pps` px a second, in a
    view `width` px wide (the lanes', after their names) now scrolled to
    `left`, with time 0 `pad` px into the lanes: where it is if `t` shows
    `edge` px or more from either side, else with `t` in the middle (the
    lanes don't scroll before the start). */
export function scrollToShow(t, pps, left, width, { pad = 0, edge = 24 } = {}) {
  const at = pad + t * pps;
  if (at - left >= edge && at - left <= width - edge) return left;
  return Math.max(0, at - width / 2);
}

/** Edit `edit` with a chapter starting at `t`, named `name`: the one
    playing there in two. On an edit with none, a first one from the start
    too (unless `t` is the start). The edit, and the new chapter's id (or
    the one starting there already, with the edit as it was). */
export function addChapter(edit, t, name = '') {
  const list = edit.chapters || [];
  const len = E.lengthOf(edit);
  const at = r3(clamp(t, 0, Math.max(0, len - E.CHAPTER_GAP)));
  const near = list.find((c) => Math.abs(c.at - at) < E.CHAPTER_GAP - EPS);
  if (near) return [edit, near.id];
  const taken = new Set(list.map((c) => c.id));
  const id = E.shortId(taken, 4);
  taken.add(id);
  const next = [...list, { id, name: clean(name), at }];
  if (!list.length && at >= E.CHAPTER_GAP)
    next.push({ id: E.shortId(taken, 4), name: FIRST, at: 0 });
  return [{ ...edit, chapters: E.normChapters(next) }, id];
}
/** Edit `edit` with chapter `id` named `name`, or starting at `at`
    instead (not the first, which starts at 0:00; not within CHAPTER_GAP
    of another, nor past the end). */
export function setChapter(edit, id, { name, at } = {}) {
  const list = edit.chapters || [];
  const i = list.findIndex((c) => c.id === id);
  if (i < 0) return edit;
  const c = { ...list[i] };
  if (name !== undefined) c.name = clean(name);
  if (at !== undefined && i > 0) {
    const len = E.lengthOf(edit);
    const to = r3(
      clamp(at, E.CHAPTER_GAP, Math.max(E.CHAPTER_GAP, len - E.CHAPTER_GAP)),
    );
    if (
      !list.some(
        (o) => o.id !== id && Math.abs(o.at - to) < E.CHAPTER_GAP - EPS,
      )
    )
      c.at = to;
  }
  if (c.name === list[i].name && c.at === list[i].at) return edit;
  return {
    ...edit,
    chapters: E.normChapters(list.map((x, k) => (k === i ? c : x))),
  };
}
/** Where chapter `id` may start, dragged (its start between the ones
    either side of it): [lo, hi] seconds, or null for the first. */
export function chapterRoom(edit, id) {
  const list = edit.chapters || [];
  const i = list.findIndex((c) => c.id === id);
  if (i < 1) return null;
  const hi =
    i + 1 < list.length
      ? list[i + 1].at
      : Math.max(E.lengthOf(edit), list[i].at + E.CHAPTER_GAP);
  return [
    list[i - 1].at + E.CHAPTER_GAP,
    Math.max(list[i - 1].at + E.CHAPTER_GAP, hi - E.CHAPTER_GAP),
  ];
}
/** Edit `edit` without chapter `id`: its part joins the one before (the
    first's the next, which then starts at 0:00). */
export function removeChapter(edit, id) {
  const list = edit.chapters || [];
  const rest = list.filter((c) => c.id !== id);
  if (rest.length === list.length) return edit;
  return withChapters(edit, rest);
}
/** Edit `edit` with chapters `list` ([{ at, name, id? }]) instead of its
    own (none: without). */
export function withChapters(edit, list) {
  const chapters = E.normChapters(list);
  const next = { ...edit, chapters };
  if (!chapters.length) delete next.chapters;
  return next;
}

/* YouTube's chapters, read from a video's description: a line each, its
   start then its name. */
const pad = (n) => String(n).padStart(2, '0');
/** Seconds `s` as YouTube writes a chapter's start: 0:00, 12:05, 1:02:09. */
export function youtubeTime(s) {
  const t = Math.floor(Math.max(0, s) + EPS);
  const h = Math.floor(t / 3600),
    m = Math.floor((t % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(t % 60)}` : `${m}:${pad(t % 60)}`;
}
/** Edit `edit`'s chapters as lines for its YouTube description. */
export const youtubeText = (edit) =>
  chaptersOf(edit)
    .map((c) => `${youtubeTime(c.at)} ${chapterName(c)}`)
    .join('\n');
/** What would keep YouTube from showing edit `edit`'s chapters, in a
    sentence, or '' when nothing would. */
export function youtubeNote(edit) {
  const list = chaptersOf(edit);
  if (!list.length) return '';
  if (list.length < YT_MIN)
    return `YouTube shows chapters once there are at least ${YT_MIN}.`;
  const short = list.filter((c) => c.end - c.at < YT_LEN - EPS);
  if (!short.length) return '';
  const names = short.slice(0, 3).map((c) => `“${chapterName(c)}”`);
  const which =
    short.length > 3
      ? `${short.length} chapters are`
      : `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are` : `${names[0]} is`}`;
  return `YouTube needs each chapter to last ${YT_LEN} seconds or more: ${which} shorter.`;
}

/** Edit `next`, made from `prev`, with each chapter that starts on a scene
    (or a sound) starting on it still: moved as the scene was (a trim or a
    cut before it, the scene moved), at the same moment of its file (in the
    right part of a split). One whose scene was taken out starts where what
    came after it does now. Chapters added or moved by the change, and the
    first, stay where they are. */
export function followChapters(prev, next) {
  const list = next?.chapters;
  if (
    !list?.length ||
    !prev?.chapters?.length ||
    prev === next ||
    prev.clips === next.clips
  )
    return next;
  const was = new Map(prev.chapters.map((c) => [c.id, c]));
  let moved = false;
  const out = list.map((c, i) => {
    const p = was.get(c.id);
    if (i === 0 || !p || Math.abs(p.at - c.at) > EPS) return c;
    const now = whereNow(prev, next, p.at);
    if (!now) return c;
    if (Math.abs(now.at - c.at) < EPS)
      return now.lost ? { ...c, lost: true } : c;
    moved = true;
    return { ...c, at: r3(Math.max(0, now.at)), lost: now.lost };
  });
  if (!moved) return next;
  // Two that now start together (all of one's part taken out): the one
  // whose scene went goes.
  const sorted = out
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.at - b.c.at || a.i - b.i);
  const kept = [];
  for (const { c } of sorted) {
    const last = kept.at(-1);
    if (last && c.at - last.at < E.CHAPTER_GAP - EPS) {
      if (c.lost || !last.lost || kept.length === 1) continue;
      kept[kept.length - 1] = c;
      continue;
    }
    kept.push(c);
  }
  return { ...next, chapters: E.normChapters(kept.map(({ lost, ...c }) => c)) };
}
/** Where moment `t` of edit `prev` is in `next`: { at, lost } (lost: what
    was there was taken out), or null when nothing played there. (Captions'
    places follow their scenes this way too: captions.js followPlaces.) */
export function whereNow(prev, next, t) {
  const under = prev.clips.filter(
    (c) => t >= c.at - EPS && t < E.endOf(c) - EPS,
  );
  const s =
    under.find(E.isScene) ||
    under.find((c) => c.kind === 'video' || c.kind === 'audio') ||
    under[0];
  if (!s) return null;
  const off = t - s.at;
  const n = E.clipOf(next, s.id);
  // Where it was when its clip kept its place and length (another part of
  // its file slipped in: slipRoll.js), and at its start when it was at it
  // (a cut rolled earlier into its file).
  if (
    n &&
    ((Math.abs(n.at - s.at) < EPS && Math.abs(n.dur - s.dur) < EPS) ||
      off < EPS)
  )
    return { at: n.at + Math.min(off, n.dur) };
  const timed = (s.kind === 'video' || s.kind === 'audio') && !!s.asset;
  // (The same moment of its file, at its speed as it goes: speedMap.js.)
  const src = fileAt(s, off);
  if (timed) {
    // In the clip, or in a part split off it.
    const had = new Set(prev.clips.map((c) => c.id));
    const parts = next.clips.filter(
      (c) =>
        c.id === s.id ||
        (!had.has(c.id) && c.asset === s.asset && c.kind === s.kind),
    );
    for (const c of parts) {
      const a = c.in || 0;
      if (src >= a - EPS && src < fileEnd(c) - EPS)
        return { at: c.at + timeAt(c, src) };
    }
  }
  // A moment cut out of a video: where the cut is now (measured from where
  // its file starts now: a roll or a trim took it off its start, or its
  // end). A picture: as far into it.
  if (n && timed && !E.isFreeze(s))
    return { at: n.at + clamp(timeAt(n, src), 0, n.dur) };
  if (n) return { at: n.at + clamp(off, 0, n.dur) };
  // Taken out: where the first clip after it that's still there starts.
  const after = prev.clips
    .filter((c) => c.at >= t - EPS && c.id !== s.id)
    .sort(
      (a, b) => a.at - b.at || (E.isScene(b) ? 1 : 0) - (E.isScene(a) ? 1 : 0),
    );
  for (const c of after) {
    const m = E.clipOf(next, c.id);
    if (m) return { at: m.at, lost: true };
  }
  return null;
}
