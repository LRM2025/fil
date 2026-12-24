/* The sound check, before an export and after it. A take's clean sound can fail
   to be read, in a tab open for days, say, and a video silent for minutes looks
   the same as any until it's heard (render.js stops on one, naming it).

   So before an export each take heard is looked at (can its sound be read,
   is anything said in the part of it kept?), the stretches where nothing
   at all is heard are said (a voice lane muted with no take over it), and
   a camera hidden or off the frame; the Export panel adds the files it
   can't have (fileFindings). After it, the made video's own sound is
   measured under each take (silentUnder). Free, from the edit and its
   files' measured sound (quiet.js), the same in the editor and on the
   server: Check takes and check_takes (takeCheck.js), Export
   (ExportMenu.jsx), the export queue (renderQueue.js), export_video and
   check_node. A finding is `{ kind, t, to?, clip, text, stop? }`, `stop`
   when the export can't be made until it's put right. */

import * as E from './edit.js';
import { heard, soundOf } from './mix.js';
import { soundAt } from './speedMap.js';
import { soundEdit } from './splits.js';
import { STEP, nothingHeard, quietSpans } from './quiet.js';
import { boxOf, shotsAt } from './frame.js';

// Nothing heard this long (s) is said where something there could be (a
// clip or its lane muted, a take that won't be heard), and this long where
// nothing could.
export const HUSH = 3;
const BARE = 8;
// A take's part kept this long (s) with nothing said in all of it is said.
const SAID_MIN = 5;
// After an export: under a take, quieter than this (dB) for this long (s)
// is silent, unless the take is quiet there itself (a pause it holds).
export const SILENT_DB = -60;
export const SILENT_RUN = 3;
// Silent stretches this close (s) are said as one.
const JOIN = 0.5;
/** What the sound check's findings are, in a few words (ExportMenu.jsx). */
export const SOUND_KINDS = {
  unheard: 'takes with no sound',
  silent: 'silent takes',
  hush: 'stretches with nothing heard',
  hidden: 'cameras hidden',
  off: 'cameras off the frame',
  gone: 'files gone from the library',
  file: 'files that couldn’t be downloaded',
  scene: 'HTML scenes to draw',
};

const r2 = (n) => Math.round(n * 100) / 100;
/** `s` seconds as 7:21 (or 1:07:21). */
export const clock = (s) => {
  const t = Math.max(0, Math.floor(s + 1e-6));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(t % 60).padStart(2, '0')}`;
};
const lasting = (s) => (s >= 60 ? clock(s) : `${Math.round(s)} s`);
const lower = (s) =>
  String(s || '').replace(/^[A-Z](?![A-Z])/, (x) => x.toLowerCase());
const andList = (xs) =>
  xs.length > 1
    ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`
    : xs[0] || '';

/** The recorded takes in `edit`: cameras and voices (as Check takes has them). */
export const takesOf = (edit) =>
  edit.clips.filter(
    (c) =>
      (c.rec === 'cam' || c.rec === 'mic') &&
      c.asset &&
      !c.rr?.over &&
      !c.lifted,
  );
const nameOf = (c) =>
  c.name ||
  (c.rec === 'mic'
    ? 'A voice take'
    : c.rec === 'cam'
      ? 'A camera take'
      : c.kind === 'audio'
        ? 'A sound'
        : 'A clip');
// Whether clip `c` plays its Studio Sound.
const studio = (c, has) => soundOf(c, has) !== c.asset;

// How much of file time `fa` to `fb` quiet record `rec` has quiet (0–1);
// past the file's end, nothing's heard.
function quietShare(rec, fa, fb) {
  if (!(fb > fa)) return 1;
  let n = Math.max(0, fb - Math.max(fa, rec.len || 0));
  for (const [a, b] of quietSpans(rec))
    n += Math.max(0, Math.min(b, fb, rec.len || b) - Math.max(a, fa));
  return Math.min(1, n / (fb - fa));
}

/** How clip `c` stands to be heard, by `info` (`has(id)`, `quiet(id)`: its
    quiet record, null with no sound, undefined till it's measured,
    `unread(id)`: why its sound couldn't be read): { id, state } with
    state 'unread', 'none', 'silent', 'said' or undefined (not measured). */
export function hearing(c, info = {}) {
  const id = soundOf(c, info.has || (() => true));
  const why = info.unread?.(id);
  if (why) return { id, state: 'unread', why };
  const rec = info.quiet?.(id);
  if (rec === undefined) return { id, state: undefined };
  if (rec === null || rec.none) return { id, state: 'none' };
  return { id, state: nothingHeard(rec) ? 'silent' : 'said', rec };
}

/** What the sound check finds in `edit` (`info` as `hearing`'s): each take
    heard whose sound can't be read or has none (`stop`: render.js won't
    make it), one silent all through the part kept, and stretches where
    nothing is heard. `{ findings, unmeasured }`, `unmeasured` the takes
    whose sound isn't measured yet (not checked). */
export function soundFindings(edit, info = {}) {
  const has = info.has || (() => true);
  const out = [];
  const states = new Map();
  let unmeasured = 0;
  for (const c of takesOf(edit)) {
    if (!heard(edit, c)) continue;
    const h = hearing(c, { ...info, has });
    states.set(c.id, h);
    const span = `${clock(c.at)} to ${clock(E.endOf(c))}`;
    const name = nameOf(c);
    const base = { t: r2(c.at), to: r2(E.endOf(c)), clip: c.id };
    if (h.state === undefined) unmeasured++;
    else if (h.state === 'unread')
      out.push({
        ...base,
        kind: 'unheard',
        stop: true,
        text: `The ${studio(c, has) ? 'Studio Sound' : 'sound'} of “${name}” couldn’t be read (${lower(h.why)}), so it would be silent from ${span}. Try again, or mute it to export it without its sound.`,
      });
    else if (h.state === 'none')
      out.push({
        ...base,
        kind: 'unheard',
        stop: true,
        text: `“${name}” has no sound in ${studio(c, has) ? 'its Studio Sound file' : 'its file'}, so it would be silent from ${span}. Mute it to export it without its sound.`,
      });
    else if (h.state === 'silent')
      out.push({
        ...base,
        kind: 'silent',
        text: `The ${studio(c, has) ? 'Studio Sound' : 'sound'} of “${name}” is silent all through: nothing would be heard from ${span}.`,
      });
    else if (c.dur >= SAID_MIN) {
      const fa = soundAt(c, 0),
        fb = soundAt(c, c.dur);
      if (quietShare(h.rec, Math.min(fa, fb), Math.max(fa, fb)) >= 0.98)
        out.push({
          ...base,
          kind: 'silent',
          text: `Nothing is said in “${name}” from ${span}: its ${studio(c, has) ? 'Studio Sound' : 'sound'} is quiet all through the part kept.`,
        });
    }
  }
  out.push(...hushes(edit, states));
  return { findings: out.sort((p, q) => p.t - q.t), unmeasured };
}

// Why clip `c` (`h` how it stands, `hearing`'s) isn't heard, when it's one
// that would be: a sound or a take, muted, its lane muted, at volume 0, or
// its sound unread, missing or silent. Null for the rest (a B-roll video
// muted, a scene).
function whyUnheard(edit, c, h) {
  if (!(c.kind === 'video' || c.kind === 'audio') || !c.asset || c.html)
    return null;
  const name = `“${nameOf(c)}”`;
  if (h?.state === 'unread') return `the sound of ${name} couldn’t be read`;
  if (h?.state === 'none') return `${name} has no sound`;
  if (h?.state === 'silent') return `the sound of ${name} is silent`;
  if (!(c.kind === 'audio' || c.rec === 'cam' || c.rec === 'mic')) return null;
  const lane = E.trackOf(edit, c.track);
  if (lane?.mute) return `the ${E.laneName(edit, lane)} lane is muted`;
  if (c.mute) return `${name} is muted`;
  if (!heard(edit, c)) return `${name} is at volume 0`;
  return null;
}

// Stretches of `edit` where nothing is heard (`states`: each take's, which
// is left out where it won't be), with what's there that could be.
function hushes(edit, states) {
  const len = E.lengthOf(edit);
  // (A video with no sound to it, words and pictures, is silent on purpose.)
  if (
    !(len > 0) ||
    !edit.clips.some(
      (c) =>
        c.asset && (c.kind === 'audio' || c.rec === 'cam' || c.rec === 'mic'),
    )
  )
    return [];
  const ears = soundEdit(edit);
  const on = [];
  for (const c of ears.clips) {
    if (!heard(ears, c)) continue;
    const st = states.get(c.id)?.state;
    if (st === 'unread' || st === 'none' || st === 'silent') continue;
    on.push([Math.max(0, c.at), Math.min(len, E.endOf(c))]);
  }
  on.sort((p, q) => p[0] - q[0]);
  const gaps = [];
  let at = 0;
  for (const [a, b] of on) {
    if (a > at) gaps.push([at, a]);
    at = Math.max(at, b);
  }
  if (len > at) gaps.push([at, len]);
  const out = [];
  for (const [a, b] of gaps) {
    if (b - a < HUSH - 1e-6) continue;
    const why = [];
    let clip = null,
      other = false,
      covered = 0;
    for (const c of edit.clips) {
      if (c.at >= b - 1e-3 || E.endOf(c) <= a + 1e-3) continue;
      const h = states.get(c.id);
      const w = whyUnheard(edit, c, h);
      if (!w) continue;
      clip ||= c.id;
      if (!why.includes(w)) why.push(w);
      // (A take already said to be silent, over all of it, says it.)
      if (['unread', 'none', 'silent'].includes(h?.state))
        covered += Math.min(b, E.endOf(c)) - Math.max(a, c.at);
      else other = true;
    }
    if (!why.length && b - a < BARE) continue;
    if (why.length && !other && covered >= (b - a) * 0.95) continue;
    const said =
      why.length > 3 ? [...why.slice(0, 2), `${why.length - 2} more`] : why;
    out.push({
      kind: 'hush',
      t: r2(a),
      to: r2(b),
      clip,
      text: `Nothing is heard from ${clock(a)} to ${clock(b)} (${lasting(b - a)})${said.length ? `: ${andList(said)}` : ''}.`,
    });
  }
  return out;
}

// Whether shot `s` (frame.js shotsAt's) is off frame `F`: less than a
// hundredth of it on it.
function offFrame(s, F) {
  let b;
  try {
    b = boxOf(s, F, { dims: () => null, measure: null });
  } catch {
    return false;
  }
  const a = (Math.abs(b.rot || 0) * Math.PI) / 180;
  const hw = (Math.abs(b.w * Math.cos(a)) + Math.abs(b.h * Math.sin(a))) / 2,
    hh = (Math.abs(b.w * Math.sin(a)) + Math.abs(b.h * Math.cos(a))) / 2;
  if (!(hw >= 0.5 && hh >= 0.5)) return true;
  const ox = Math.min(b.cx + hw, F.w) - Math.max(b.cx - hw, 0),
    oy = Math.min(b.cy + hh, F.h) - Math.max(b.cy - hh, 0);
  return !(ox > 0 && oy > 0) || ox * oy < 0.01 * 4 * hw * hh;
}

/** Camera takes in `edit` that won't be seen, on a lane shown: hidden (its
    opacity 0 all through) or off the frame, as frame.js places it near its
    start, middle and end. */
export function cameraFindings(edit) {
  const F = E.frameOf(edit.ratio);
  const out = [];
  for (const c of takesOf(edit)) {
    if (c.rec !== 'cam' || c.kind !== 'video' || !(c.dur > 0)) continue;
    const lane = E.trackOf(edit, c.track);
    if (!lane || lane.hide) continue;
    let shots;
    try {
      shots = [0.05, 0.5, 0.95]
        .map((k) =>
          shotsAt(edit, c.at + k * c.dur).find((s) => s.clip.id === c.id),
        )
        .filter(Boolean);
    } catch {
      continue;
    }
    if (!shots.length) continue;
    const base = { t: r2(c.at), to: r2(E.endOf(c)), clip: c.id };
    const span = `${clock(c.at)} to ${clock(E.endOf(c))}`;
    const op = (s) => (Number.isFinite(s.pose?.op) ? s.pose.op : 1);
    if (shots.every((s) => op(s) <= 0.01))
      out.push({
        ...base,
        kind: 'hidden',
        text: `“${nameOf(c)}” can’t be seen from ${span}: its opacity is 0.`,
      });
    else if (shots.every((s) => offFrame(s, F)))
      out.push({
        ...base,
        kind: 'off',
        text: `“${nameOf(c)}” is off the frame from ${span}, so it can’t be seen.`,
      });
  }
  return out;
}

/** What the export can't have, or must make first, in `edit` (what it shows
    or plays), by `info`: `has(id)` (in the library, reachable here),
    `failed(id)` (why it couldn't be downloaded) and `drawn(c)` (an HTML
    scene's drawing made). A video or a sound that can't be had is `stop`
    (render.js fails on it); a picture draws nothing; scenes are drawn
    first. */
export function fileFindings(edit, info = {}) {
  const out = [];
  const seen = new Set();
  const scenes = [];
  for (const c of edit.clips) {
    if (!c.asset) continue;
    const lane = E.trackOf(edit, c.track);
    if (!lane || !(heard(edit, c) || (c.kind !== 'audio' && !lane.hide)))
      continue;
    if (c.html) {
      if (info.drawn && !info.drawn(c)) scenes.push(c);
      continue;
    }
    if (
      seen.has(c.asset) ||
      !(c.kind === 'video' || c.kind === 'audio' || c.kind === 'image')
    )
      continue;
    seen.add(c.asset);
    const pic = c.kind === 'image';
    const name = nameOf(c);
    const base = {
      t: r2(c.at),
      to: r2(E.endOf(c)),
      clip: c.id,
      ...(pic ? {} : { stop: true }),
    };
    const gone = !!info.has && !info.has(c.asset);
    const why = gone ? null : info.failed?.(c.asset);
    if (gone)
      out.push({
        ...base,
        kind: 'gone',
        text: pic
          ? `“${name}” isn’t in the library any more, so nothing is drawn for it at ${clock(c.at)}.`
          : `“${name}” isn’t in the library any more, so it can’t be exported: put it back, or take it out of the edit (at ${clock(c.at)}).`,
      });
    else if (why)
      out.push({
        ...base,
        kind: 'file',
        text: pic
          ? `“${name}” couldn’t be downloaded (${lower(why).replace(/\.$/, '')}), so nothing is drawn for it.`
          : `“${name}” couldn’t be downloaded (${lower(why).replace(/\.$/, '')}): Try again before exporting.`,
      });
  }
  if (scenes.length) {
    const c = scenes.sort((p, q) => p.at - q.at)[0];
    const n = new Set(scenes.map(E.mediaOf)).size;
    out.push({
      kind: 'scene',
      t: r2(c.at),
      clip: c.id,
      note: true,
      text: `${n === 1 ? 'An HTML scene isn’t' : `${n} HTML scenes aren’t`} drawn yet: the export draws ${n === 1 ? 'it' : 'them'} first, which can take a few minutes.`,
    });
  }
  return out.sort((p, q) => p.t - q.t);
}

/** Where a video made of `edit` is silent under a take that should be heard
    there, by its sound's loudness `levels` (dB every `step` s from its start,
    render.js madeHeard; null: it has no sound): [{ from, to, clip, name }],
    each SILENT_RUN s or longer quieter than SILENT_DB, unless the take's own
    sound (`info.quiet`'s record of it, `info.has` as `hearing`'s) is quiet
    there too. A take not measured is said wherever it's silent. */
export function silentUnder(edit, levels, info = {}, step = STEP) {
  const has = info.has || (() => true);
  const n = levels?.length || 0;
  const len = E.lengthOf(edit);
  const out = [];
  for (const c of takesOf(edit)) {
    if (!heard(edit, c)) continue;
    const a = Math.max(0, c.at),
      b = Math.min(len, E.endOf(c));
    if (!(b > a)) continue;
    const rec = info.quiet?.(soundOf(c, has));
    let run = null;
    const flush = (end) => {
      if (
        run != null &&
        end - run >= SILENT_RUN - 1e-6 &&
        !pauseThere(c, rec, run, end)
      )
        out.push({ from: r2(run), to: r2(end), clip: c.id, name: nameOf(c) });
      run = null;
    };
    for (let k = Math.max(0, Math.floor(a / step)); k * step < b - 1e-9; k++) {
      const v = k < n ? levels[k] : -100;
      if (v < SILENT_DB) {
        if (run == null) run = Math.max(a, k * step);
      } else flush(k * step);
    }
    flush(b);
  }
  return out.sort((p, q) => p.from - q.from);
}
/** `silentUnder` for the other sounds heard in `edit` (music beds, voiceovers,
    effects, a video's own sound; not takes, which silentUnder has): where a
    video made of it is silent (`levels`) under one whose file has sound
    there (`info.quiet`'s record of it, measured first: one not measured, or
    with no sound, as a generated video often has, isn't said), past its
    fades, unless its file is quiet there too. One turned down to nothing
    by its keyframes somewhere isn't looked at. [{ from, to, clip, name }]. */
export function silentUnderSounds(edit, levels, info = {}, step = STEP) {
  const has = info.has || (() => true);
  const n = levels?.length || 0;
  const len = E.lengthOf(edit);
  const takes = new Set(takesOf(edit).map((c) => c.id));
  const out = [];
  for (const c of edit.clips) {
    if (
      takes.has(c.id) ||
      !heard(edit, c) ||
      (c.vol ?? 1) < 0.05 ||
      c.keys?.vol?.some(([, v]) => v < 0.05)
    )
      continue;
    const rec = info.quiet?.(soundOf(c, has));
    if (!rec || rec.none || nothingHeard(rec)) continue;
    const a = Math.max(0, c.at + (c.fadeIn || 0)),
      b = Math.min(len, E.endOf(c) - (c.fadeOut || 0));
    if (!(b - a >= SILENT_RUN)) continue;
    let run = null;
    const flush = (end) => {
      if (
        run != null &&
        end - run >= SILENT_RUN - 1e-6 &&
        !pauseThere(c, rec, run, end)
      )
        out.push({ from: r2(run), to: r2(end), clip: c.id, name: nameOf(c) });
      run = null;
    };
    for (let k = Math.max(0, Math.floor(a / step)); k * step < b - 1e-9; k++) {
      const v = k < n ? levels[k] : -100;
      if (v < SILENT_DB) {
        if (run == null) run = Math.max(a, k * step);
      } else flush(k * step);
    }
    flush(b);
  }
  return out.sort((p, q) => p.from - q.from);
}
// Whether take `c`'s own sound (quiet record `rec`) is quiet from `from` to
// `to` on the timeline too: a pause it holds, not sound left out.
function pauseThere(c, rec, from, to) {
  if (!rec || rec.none || nothingHeard(rec)) return false;
  const fa = soundAt(c, from - c.at),
    fb = soundAt(c, to - c.at);
  return quietShare(rec, Math.min(fa, fb), Math.max(fa, fb)) >= 0.9;
}

/** `silentUnder`'s stretches said in a line: those that meet joined, each
    with the takes in it ("7:21–8:52 (“Camera · 12 Nov 15.02”), …"), the
    first `most`. */
export function silentSaid(list, most = 8) {
  const runs = [];
  for (const x of [...list].sort((p, q) => p.from - q.from)) {
    const last = runs.at(-1);
    if (last && x.from <= last.to + JOIN) {
      last.to = Math.max(last.to, x.to);
      if (!last.names.includes(x.name)) last.names.push(x.name);
    } else runs.push({ from: x.from, to: x.to, names: [x.name] });
  }
  const said = runs
    .slice(0, most)
    .map(
      (r) =>
        `${clock(r.from)}–${clock(r.to)} (${r.names.length > 2 ? `“${r.names[0]}” and ${r.names.length - 1} more` : r.names.map((x) => `“${x}”`).join(', ')})`,
    );
  if (runs.length > most) said.push(`${runs.length - most} more`);
  return said.join(', ');
}
/** How long `silentUnder`'s stretches run in all (s), overlaps once. */
export function silentLength(list) {
  let n = 0,
    end = -Infinity;
  for (const x of [...list].sort((p, q) => p.from - q.from)) {
    const a = Math.max(x.from, end);
    if (x.to > a) n += x.to - a;
    end = Math.max(end, x.to);
  }
  return r2(n);
}
