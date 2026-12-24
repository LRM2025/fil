import * as E from './edit.js';
import { fileAt, ramped, timeAt } from './speedMap.js';
import { heardClip } from './captions.js';
import { mixPlan } from './mix.js';
import { normWord, scriptOf, wordMatch } from './prompter.js';

import { camWith, recItem, REC_LABEL } from './record.js';
import { POSE_KEYS, valueAt } from './keys.js';
import { hasBends } from './paths.js';
import { cleanCredits } from './recNode.js';

/* Recording a stretch of a video edit again : right-click a clip with speech,
   Record it again › (the canvas's ways), and its own words, as its captions
   have them, become the teleprompter's script, timed as they were said. The
   take is a placeholder (record.js) over the stretch, `rr` on it, and goes in
   at the stretch in time: its first word on the original's first word, the
   original's sound off over it. */

// A line of the script at each pause this long, a paragraph at this long
// (seconds).
export const LINE_PAUSE = 0.7;
export const PARA_PAUSE = 1.6;
// Kept before a take's first word when it goes in, and after its last
// (seconds), as camTakes.js trims.
export const LEAD = 0.25;
export const TAIL = 0.45;
/** How far a take may run into the clip beside it and stay on its lane. */
export const LANE_SLACK = 0.05;
// The original's sound fades out and back in over this long (seconds).
export const FADE = 0.2;

const r3 = (n) => Math.round(n * 1000) / 1000;

/** The stretch clips `ids` of `edit` take up, from their earliest start to
    their latest end, or the part marked In to Out (`io`, [in, out]) where
    it's within them: { a, b, from: ids } (seconds), or null. */
export function stretchOf(edit, ids, io = null) {
  const cs = ids.map((id) => E.clipOf(edit, id)).filter(Boolean);
  if (!cs.length) return null;
  let a = Math.min(...cs.map((c) => c.at)),
    b = Math.max(...cs.map(E.endOf));
  if (io && io[1] - io[0] >= E.MIN_DUR && io[0] < b && io[1] > a) {
    a = Math.max(a, io[0]);
    b = Math.min(b, io[1]);
  }
  return b - a >= E.MIN_DUR
    ? { a: r3(a), b: r3(b), from: cs.map((c) => c.id) }
    : null;
}

/** Whether clip `c` has sound to record again: a video or a sound with a
    file, not a placeholder. */
export const speaks = (c) =>
  !!c && (c.kind === 'video' || c.kind === 'audio') && !!c.asset && !c.html;

/** The clips of `edit` heard from `a` to `b` that aren't `skip` (ids). */
export const heardIn = (edit, a, b, skip = new Set()) =>
  edit.clips.filter(
    (c) =>
      !skip.has(c.id) &&
      speaks(c) &&
      heardClip(edit, c) &&
      c.at < b - 1e-3 &&
      E.endOf(c) > a + 1e-3,
  );

/** Clips `from` (ids) of `edit` with sound from `a` to `b`, heard or not
    (one recorded again is muted under its take, and read again for its
    next). An entry that isn't an id is a take as it was in a clip (takeWas),
    kept to say again once another's in its place. */
const spokenIn = (edit, from, a, b) =>
  from
    .map((x) => (typeof x === 'string' ? E.clipOf(edit, x) : x))
    .filter((c) => speaks(c) && c.at < b - 1e-3 && E.endOf(c) > a + 1e-3);

/** The words said by clips `from` (ids) of `edit` from `a` to `b`
    (timeline seconds), as caption track `track` (captions.js) has them for
    their files: [{ w, t, e }] in the order said, `t` and `e` on the
    timeline. */
export function wordsIn(edit, track, a, b, from) {
  const out = [];
  if (!track?.words) return out;
  for (const c of spokenIn(edit, from, a, b)) {
    const list = track.words[c.asset];
    if (!list?.length) continue;
    const from = Math.max(a, c.at),
      to = Math.min(b, E.endOf(c));
    // (At its speed as it goes: speedMap.js.)
    for (const [w, s, e] of list) {
      const t = c.at + timeAt(c, s);
      if (t < from - 1e-3 || t >= to - 1e-3) continue;
      out.push({
        w: String(w),
        t: r3(t),
        e: r3(Math.min(to, c.at + timeAt(c, e))),
      });
    }
  }
  return out.sort((x, y) => x.t - y.t);
}

/** The files clips `from` (ids) of `edit` play from `a` to `b` whose words
    track `track` doesn't have yet: their asset ids. */
export function unread(edit, track, a, b, from) {
  const ids = new Set();
  for (const c of spokenIn(edit, from, a, b))
    if (!track?.words?.[c.asset]) ids.add(c.asset);
  return [...ids];
}

// A word as the teleprompter reads it: nothing in it Markdown would take
// for a mark (a [direction], a heading, a list's number, emphasis).
const plainWord = (w) =>
  String(w)
    .replace(/[[\]<>`*_~\\|#]/g, '')
    .replace(/^(\d+)[.)]$/, '$1')
    .trim();

/** A teleprompter script of `words` (wordsIn's), said from `a`: a line at
    each pause of LINE_PAUSE or more, a blank line between paragraphs at
    PARA_PAUSE: { text, times } (`times`: when each word the teleprompter
    reads was said, seconds from `a`, as prompter.js scriptOf counts them),
    or null when nothing's said. */
export function timedScript(words, a = 0) {
  const kept = words
    .map((x) => ({ ...x, w: plainWord(x.w) }))
    .filter((x) => x.w && normWord(x.w));
  if (!kept.length) return null;
  let text = '';
  for (let i = 0; i < kept.length; i++) {
    const x = kept[i];
    if (i > 0) {
      const gap = x.t - kept[i - 1].e;
      text += gap >= PARA_PAUSE ? '\n\n' : gap >= LINE_PAUSE ? '\n' : ' ';
    }
    text += x.w;
  }
  // Each word read matched to the word it came from, in order (a word the
  // script reads as two, or none, keeps the times in step).
  const read = scriptOf(text).words;
  const times = [];
  let j = 0;
  for (const r of read) {
    let k = j;
    while (k < kept.length && normWord(kept[k].w) !== r.n) k++;
    if (k < kept.length) j = k;
    times.push(
      r3(Math.max(0, (kept[Math.min(j, kept.length - 1)].t || 0) - a)),
    );
    if (k < kept.length) j = k + 1;
  }
  return { text, times };
}

/** Take clip `c` as it is now, for its words to be said again once another
    take's in its place (an entry of `rr.from`). */
const takeWas = (c) => ({
  kind: c.kind,
  asset: c.asset,
  at: c.at,
  dur: c.dur,
  in: c.in || 0,
  ...(c.speed ? { speed: c.speed } : {}),
  ...(ramped(c) ? { keys: { speed: c.keys.speed } } : {}),
});

/** Whether `rr` says a clip's own earlier take again: nothing else is
    recorded again, so what's under it stays as it was. */
export const saysOwnTake = (rr) =>
  !!rr?.from?.length && rr.from.every((x) => typeof x !== 'string');

/** The pictures of what `rr` (a clip recorded again, in `edit`) says
    again, shown in the recorder's corner as it plays (Recorder.jsx): each
    video of `rr.from` (a clip's, or a take as it was) that plays during its
    stretch, { asset, at, dur, in, speed }, in the order they play (a take
    cut in pieces is several, a part of a long stretch only its own), []
    when it's a voice. */
export function originalPictures(edit, rr) {
  const out = [];
  for (const f of rr?.from || []) {
    const c = typeof f === 'string' ? E.clipOf(edit, f) : f;
    if (c?.kind !== 'video' || !c.asset || c.html || E.isSceneId(c.asset))
      continue;
    if (
      Number.isFinite(rr.a) &&
      Number.isFinite(rr.b) &&
      (c.at >= rr.b - 1e-3 || c.at + c.dur <= rr.a + 1e-3)
    )
      continue;
    out.push({
      asset: c.asset,
      at: c.at,
      dur: c.dur,
      in: c.in || 0,
      speed: c.speed || 1,
      ...(ramped(c) ? { keys: { speed: c.keys.speed } } : {}),
    });
  }
  return out.sort((x, y) => x.at - y.at);
}
/** Which of `list` (originalPictures') shows at timeline time `t`: the one
    playing, else the last before it (held on its last frame), else the
    first (on its first). */
export const pictureAt = (list, t) =>
  list.findLast((o) => o.at <= t + 1e-6) || list[0] || null;
/** Where picture `o` is at timeline time `t`: seconds into its file (at
    its speed as it goes: speedMap.js), held at its first and last frames. */
export const originalAt = (o, t) =>
  fileAt(o, Math.max(0, Math.min(o.dur, t - o.at)));

/** What's said at clip `c` of `edit` (a camera or a voice still to record,
    put in by Insert or the playhead's Record, or a camera with a take), as
    its captions (`track`) have it: the stretch it takes up and where the
    words come from, { a, b, from }, to say again as Record it again does;
    null where nothing captioned is said. From its own take when that's read
    (`mine`), else the clips heard there whose words are read, else those
    gone quiet there (a take before it turned them off: they still say it).
    `uncaptioned`: the files heard there, its take's too, whose words aren't
    read yet. */
export function saidUnder(edit, c, track) {
  const a = c.at,
    b = E.endOf(c);
  const skip = new Set([c.id]);
  const heard = heardIn(edit, a, b, skip);
  const says = (from) =>
    from.length > 0 && wordsIn(edit, track, a, b, from).length > 0;
  const read = (list) =>
    list.filter((x) => track?.words?.[x.asset]).map((x) => x.id);
  const uncaptioned = [
    ...new Set([
      ...(c.asset && !c.lifted && !track?.words?.[c.asset] ? [c.asset] : []),
      ...heard.filter((x) => !track?.words?.[x.asset]).map((x) => x.asset),
    ]),
  ];
  // (A camera lifted out of a recording has no sound of its own: what it says
  // is under it, as a placeholder's is.)
  const mine = c.asset && !c.lifted ? [takeWas(c)] : [];
  if (says(mine))
    return { a: r3(a), b: r3(b), from: mine, mine: true, uncaptioned };
  const from = read(heard);
  if (says(from)) return { a: r3(a), b: r3(b), from, uncaptioned };
  const quiet = read(
    edit.clips.filter(
      (x) =>
        !skip.has(x.id) &&
        !heard.includes(x) &&
        speaks(x) &&
        x.at < b - 1e-3 &&
        E.endOf(x) > a + 1e-3,
    ),
  );
  if (says(quiet)) return { a: r3(a), b: r3(b), from: quiet, uncaptioned };
  return uncaptioned.length ? { uncaptioned } : null;
}

/** Whether clip `c` reads what's said at it (pickUp): a camera or a voice
    still to record, or a camera with a take, until another take's in it;
    not one recording a stretch again by hand, nor one kept to its own
    script (`own`). */
export const picksUp = (c) =>
  !!c &&
  (c.rec === 'cam' || c.rec === 'mic') &&
  (!c.asset || c.rec === 'cam') &&
  !c.own &&
  !c.rr?.takes?.length &&
  (!c.rr || c.rr.auto);

/** Edit `edit` with clip `id` reading what's said at it now (saidUnder),
    as Record it again's clips do: its `rr` (`auto`, so it follows the
    clip until a take's recorded into it) and, a placeholder still named as
    made, named for the first clip said there (`nameOf`); what it read
    before let go when nothing captioned is said there now. Its captions
    still on their way, what it reads stays. */
export function pickUp(edit, id, track, nameOf = (x) => x.name || '') {
  const c = E.clipOf(edit, id);
  if (!picksUp(c) || (!track && edit.cap?.file)) return edit;
  const st = saidUnder(edit, c, track);
  if (!st?.from) {
    if (!c.rr) return edit;
    return E.patchClip(edit, id, {
      rr: undefined,
      ...(!c.asset && c.name?.startsWith(`${REC_LABEL[c.rec]} · `)
        ? { name: REC_LABEL[c.rec] }
        : {}),
    });
  }
  const words = wordsIn(edit, track, st.a, st.b, st.from);
  const name = String(
    nameOf(st.mine ? c : E.clipOf(edit, st.from[0])) || '',
  ).slice(0, 60);
  const rr = {
    a: st.a,
    b: st.b,
    from: st.from.slice(0, 40),
    w0: r3(words[0].t - st.a),
    w1: r3(words.at(-1).e - st.a),
    name,
    auto: true,
  };
  const same =
    c.rr &&
    ['a', 'b', 'w0', 'w1', 'name'].every((k) => c.rr[k] === rr[k]) &&
    c.rr.from.join() === rr.from.join();
  if (same) return edit;
  const named =
    !c.asset &&
    (!c.name ||
      c.name === REC_LABEL[c.rec] ||
      c.name.startsWith(`${REC_LABEL[c.rec]} · `));
  return E.patchClip(edit, id, {
    rr,
    ...(named ? { name: `${REC_LABEL[c.rec]} · ${name}`.slice(0, 60) } : {}),
  });
}

/** A placeholder recording stretch `st` ({ a, b, from }) again as `rec`
    ('cam', 'screen', 'mic'), the words said there `words` (wordsIn's), on
    frame `F`, a camera shown as `shape`: the item edit.js addItemAt takes,
    as long as the stretch, its `rr` saying what it records again and when
    the original's first word starts and its last ends (seconds into it). */
export function againItem(rec, st, words, F, shape = 'round') {
  const item = recItem(rec, F, shape);
  const first = words[0],
    last = words.at(-1);
  item.dur = r3(st.b - st.a);
  item.rr = {
    a: st.a,
    b: st.b,
    from: st.from.slice(0, 40),
    ...(first ? { w0: r3(first.t - st.a), w1: r3(last.e - st.a) } : {}),
  };
  return item;
}

/** Edit `edit` with take clip `id` (a placeholder with `rr`, its take in)
    moved and trimmed so the take's first word, `said[0]` seconds into its
    file (speech found in it, camTakes.js speechOf), lands where the
    original's did, kept LEAD before it and TAIL after its last word
    (`said[1]`), within its file's `len`. With `trim` (a take much longer
    than its stretch), it ends instead at the pause in its file (`gaps`,
    quiet.js quietSpans) nearest where the original's words end, as far
    after its first word as the original's last word is after its first.
    `quiet`: the quiet before its first word and after its last kept, all
    of its file in, its first word still where the original's was. `fit`
    ({ from, to, lead }, takeTrim.js keptOf's, seconds of its file): just
    that part in, `lead` into its stretch, as fitted on review. Its lane
    changes only when the clip no longer fits there. */
export function placeInTime(
  edit,
  id,
  said,
  len,
  { trim = false, gaps = [], quiet = false, fit = null } = {},
) {
  const c = E.clipOf(edit, id);
  if (fit) said = said || [fit.from, fit.to];
  if (!c?.rr || !said) return edit;
  const sp = E.speedOf(c);
  const { a, w0 = 0 } = c.rr;
  // From LEAD before its first word, or from the start of the file when
  // it starts sooner than that: then later on the timeline.
  const from = fit
    ? Math.max(0, fit.from)
    : quiet
      ? 0
      : Math.max(0, said[0] - LEAD);
  const at = fit ? a + (fit.lead || 0) / sp : a + w0 - (said[0] - from) / sp;
  let to = fit
    ? Math.min(len || Infinity, fit.to)
    : quiet
      ? len || said[1] + TAIL
      : Math.min(len || Infinity, said[1] + TAIL);
  if (trim && !fit && c.rr.w1 > w0) {
    const want = said[0] + (c.rr.w1 - w0) * sp;
    let best = null;
    for (const [gs, ge] of gaps) {
      const mid = (gs + ge) / 2;
      if (
        ge - gs < 0.25 ||
        gs < said[0] + 0.5 ||
        mid < want - 2 ||
        mid > want + 4
      )
        continue;
      if (best == null || Math.abs(mid - want) < Math.abs(best - want))
        best = mid;
    }
    to = Math.min(to, best ?? want + TAIL);
  }
  // A line recorded again (`rr.slot`, withLine): kept within its slot.
  let start = at;
  const slot = c.rr.slot;
  if (slot) {
    if (start < slot[0]) start = slot[0];
    to = Math.min(to, from + (start - at) * sp + (slot[1] - start) * sp);
  }
  const dur = Math.max(E.MIN_DUR, (to - from - (start - at) * sp) / sp);
  const next = onItsLane(edit, {
    ...c,
    at: r3(Math.max(0, start)),
    in: r3(from + (start - at) * sp),
    dur: r3(dur),
  });
  // Its moves stay with what's seen then, wherever the take starts.
  if (c.keys) next.keys = E.keysInPlace(c, next.at);
  let e = { ...edit, clips: edit.clips.map((x) => (x.id === id ? next : x)) };
  if (!E.isFree(e, next.track, next.at, next.dur, new Set([id]))) {
    const others = { ...e, clips: e.clips.filter((x) => x.id !== id) };
    const [withLane, lane] = laneElse(others, next, next.at, next.dur);
    e = {
      ...withLane,
      clips: [
        ...withLane.clips,
        { ...next, track: lane, rr: { ...next.rr, lane: laneOf(next) } },
      ],
    };
  }
  return e;
}

/** Take clip `x` trimmed back to a clip next to it on its lane that it only
    just runs into (LANE_SLACK): cuts glide and dissolve on one lane, so
    leaving it for those milliseconds would cost both cuts their move. */
function onItsLane(edit, x) {
  const sp = E.speedOf(x);
  let { at, in: from, dur } = x;
  for (const c of edit.clips) {
    if (c.track !== x.track || c.id === x.id) continue;
    const over = r3(at + dur - c.at),
      under = r3(E.endOf(c) - at);
    if (c.at > at && over > 0 && over <= LANE_SLACK) dur = r3(dur - over);
    else if (c.at < at && under > 0 && under <= LANE_SLACK) {
      at = r3(at + under);
      from = r3(from + under * sp);
      dur = r3(dur - under);
    }
  }
  return dur >= E.MIN_DUR ? { ...x, at, in: from, dur } : x;
}

/** A lane for take clip `x` from `at` for `dur` when its own is taken
    there: a line recorded again (`rr.over`) just over its take's
    (laneAbove), else one of its kind (edit.js). [edit, the lane's id]. */
function laneElse(edit, x, at, dur) {
  const over =
    x.rr?.over && x.kind !== 'audio' ? E.clipOf(edit, x.rr.over) : null;
  if (over) return laneAbove(edit, over.track, x.rec, at, dur);
  return x.kind === 'audio'
    ? E.laneFor(edit, 'audio', at, dur)
    : E.recLane(edit, x.rec, at, dur);
}

/** A lane just over lane `track` for a recording of `rec` from `at` for
    `dur` (but clips `skip`), so it's seen over what's there: the one
    above when it's free there and holds only `rec`'s (or nothing), else a
    new one put there. [edit, the lane's id]. */
export function laneAbove(edit, track, rec, at, dur, skip = new Set()) {
  const i = edit.tracks.findIndex((t) => t.id === track);
  const up = i > 0 ? edit.tracks[i - 1] : null;
  const lanes = E.recLanes(edit);
  const empty = (t) =>
    !edit.clips.some((c) => c.track === t.id && !skip.has(c.id));
  if (
    up &&
    up.kind === 'video' &&
    !up.lock &&
    (lanes.get(up.id) === rec || empty(up)) &&
    E.isFree(edit, up.id, at, dur, skip)
  )
    return [edit, up.id];
  const id =
    'v' +
    E.shortId(
      new Set([
        ...edit.tracks.map((t) => t.id),
        ...edit.clips.map((c) => c.id),
      ]),
      4,
    );
  const tracks = edit.tracks.slice();
  tracks.splice(Math.max(0, i), 0, { id, kind: 'video' });
  return [{ ...edit, tracks }, id];
}

/** Edit `edit` with what's heard from `a` to `b` turned off, but clips
    `skip` (ids: the take) and what plays quieter under voices (mix.js, as
    the inspector's Quieter under voices shows: a film's own sound at its
    level, music), which goes down while the take speaks: a clip wholly in
    it muted, one partly in it brought down to nothing over it with volume
    keyframes, fading FADE either side. `info`: what's known of its files
    (mixInfo). The ids changed with it. */
export function quietUnder(edit, a, b, skip = new Set(), info = {}) {
  const changed = [];
  const { levels } = mixPlan(edit, info);
  const clips = edit.clips.map((c) => {
    // (Not a recording, but one with its camera lifted out, which is recorded
    // over: it's what says the words.)
    if (
      skip.has(c.id) ||
      (c.rec && !c.lift) ||
      levels.has(c.id) ||
      !heardIn(edit, a, b, skip).includes(c)
    )
      return c;
    changed.push(c.id);
    if (c.at >= a - 0.05 && E.endOf(c) <= b + 0.05) return { ...c, mute: true };
    const la = Math.max(0, a - c.at),
      lb = Math.min(c.dur, b - c.at);
    const v = (t) => r3(valueAt(c, 'vol', t) ?? c.vol ?? 1);
    const keep = (c.keys?.vol || []).filter(
      ([t]) => t < la - FADE - 1e-3 || t > lb + FADE + 1e-3,
    );
    const pts = [];
    if (la > 0)
      pts.push([r3(Math.max(0, la - FADE)), v(Math.max(0, la - FADE))]);
    pts.push([r3(la), 0], [r3(lb), 0]);
    if (lb < c.dur)
      pts.push([r3(Math.min(c.dur, lb + FADE)), v(Math.min(c.dur, lb + FADE))]);
    const vol = [...keep, ...pts].sort((x, y) => x[0] - y[0]);
    return { ...c, keys: { ...(c.keys || {}), vol } };
  });
  return [{ ...edit, clips }, changed];
}

/** Whether everything take clip `c` records again stays heard under it,
    each quieter under voices in mix plan `mix` (quietUnder), for what its
    hints say. */
export const keptUnder = (c, mix) =>
  !!c?.rr?.from?.length && c.rr.from.every((id) => mix?.levels?.has(id));

// The slowest a scene is slowed to fill room it has no more file for (the
// inspector's slowest speed).
const ROOM_SPEED = 0.25;
/** Edit `edit` with `delta` more seconds at `t`, where a take (clips `skip`)
    kept whole runs on past its part: what starts there or later moves later
    (edit.js rippleFrom), parts' stretches with it. Sound with words
    (`words`, a caption track's, by file), or a recording, is cut at `t` so
    what's said after stays with what's seen then (a part reading that clip
    reads its second half). Scenes across `t` or ending there run on, so the
    room isn't black, slowed if their files have no more, and sounds without
    words as far as their files go; layers over them stay as they are. */
export function roomAt(edit, t, delta, { skip = new Set(), words = {} } = {}) {
  const EPS = 1e-3;
  const open = (c) => !skip.has(c.id) && !E.trackOf(edit, c.track)?.lock;
  const said = edit.clips
    .filter(
      (c) =>
        open(c) &&
        speaks(c) &&
        (c.rec || words[c.asset]) &&
        c.at < t - EPS &&
        E.endOf(c) > t + EPS,
    )
    .map((c) => c.id);
  const [cut, made] = said.length ? E.splitClips(edit, said, t) : [edit, []];
  // Each second half's first (they lie side by side, splitClips').
  const halves = new Map(
    made.map((r) => [
      cut.clips[cut.clips.findIndex((c) => c.id === r) - 1].id,
      r,
    ]),
  );
  const before = new Map(cut.clips.map((c) => [c.id, c.dur]));
  const moved = E.rippleFrom(cut, t, delta, skip, E.seenEnd(cut));
  const clips = moved.clips.map((c) => {
    let x = c;
    // Runs on (rippleFrom's already has, what ran to the scenes' end).
    const across =
      (E.isScene(c) || c.kind === 'audio') &&
      open(c) &&
      c.at < t - EPS &&
      before.get(c.id) === c.dur &&
      !halves.has(c.id) &&
      E.endOf(c) > t + EPS;
    const scene =
      E.isScene(c) &&
      open(c) &&
      c.at < t - EPS &&
      Math.abs(E.endOf(c) - t) <= EPS;
    if (across || scene) {
      const want = r3(c.dur + delta),
        most = E.maxDurOf(c);
      if (want <= most) x = { ...c, dur: want };
      // (A ramped one isn't slowed: its keyframes are its speed. speedMap.js.)
      else if (E.isScene(c) && c.kind === 'video' && !ramped(c)) {
        const speed = Math.max(ROOM_SPEED, r3(E.speedOf(c) * (most / want)));
        x = {
          ...c,
          speed,
          dur: r3(Math.min(want, ((c.len || 0) - (c.in || 0)) / speed)),
        };
      } else x = { ...c, dur: r3(most) };
    }
    if (!x.rr) return x;
    const rr = { ...x.rr };
    if (rr.a >= t - EPS) {
      rr.a = r3(rr.a + delta);
      rr.b = r3(rr.b + delta);
      if (rr.slot) rr.slot = rr.slot.map((s) => r3(s + delta));
      if (rr.from)
        rr.from = rr.from.map((f) =>
          typeof f === 'string' ? f : { ...f, at: r3(f.at + delta) },
        );
    } else if (rr.b > t + EPS) rr.b = r3(rr.b + delta);
    // Reading what's cut: its second half from here on.
    if (rr.from && halves.size) {
      const later = rr.a >= t + delta - EPS;
      rr.from = rr.from.flatMap((f) =>
        !halves.has(f) ? [f] : later ? [halves.get(f)] : [f, halves.get(f)],
      );
    }
    return { ...x, rr };
  });
  return { ...moved, clips };
}

/** Edit `edit` with `by` seconds of the room roomAt made at `t` for a take
    taken back, a shorter take in its place (`room`, its `rr.room`: { by, was },
    how much was made and by clip what ran on to fill it and at what speed): what
    starts there or later moves earlier again, and what ran on stops sooner. */
export function roomBack(edit, t, by, room, { skip = new Set() } = {}) {
  const EPS = 1e-3;
  const shorter = {
    ...edit,
    clips: edit.clips.map((c) => {
      const r = room.was?.[c.id];
      if (!r || skip.has(c.id) || E.trackOf(edit, c.track)?.lock) return c;
      const give = Math.min(by, r.d);
      const x = { ...c, dur: r3(Math.max(E.MIN_DUR, c.dur - give)) };
      // Slowed to fill it: its own speed again, once all of that's back.
      if (r.s !== undefined && give >= r.d - EPS) {
        x.speed = r.s ?? undefined;
        x.dur = r3(Math.min(r.d0, E.maxDurOf(x)));
      } else if (r.s !== undefined)
        x.speed = r3((E.speedOf(c) * c.dur) / x.dur);
      return x;
    }),
  };
  // (The end's clips are in `was` already: none of them twice.)
  const moved = E.rippleFrom(shorter, t, -by, skip, 0);
  return {
    ...moved,
    clips: moved.clips.map((x) => {
      if (!x.rr || skip.has(x.id)) return x;
      const rr = { ...x.rr };
      if (rr.a >= t - EPS) {
        rr.a = r3(rr.a - by);
        rr.b = r3(rr.b - by);
        if (rr.slot) rr.slot = rr.slot.map((s) => r3(s - by));
        if (rr.from)
          rr.from = rr.from.map((f) =>
            typeof f === 'string' ? f : { ...f, at: r3(f.at - by) },
          );
      } else if (rr.b > t + EPS) rr.b = r3(rr.b - by);
      return { ...x, rr };
    }),
  };
}
// What roomAt ran on from `before` to `after`, kept for roomBack: by clip,
// how much more it plays (`d`), and, slowed, its length (`d0`) and speed (`s`).
function ranOn(before, after, was = {}) {
  const out = { ...was };
  for (const c of after.clips) {
    const o = E.clipOf(before, c.id);
    if (!o || !(c.dur > o.dur + 1e-3)) continue;
    const seen = out[c.id];
    out[c.id] = { ...seen, d: r3((seen?.d || 0) + c.dur - o.dur) };
    if (E.speedOf(c) !== E.speedOf(o) && !seen?.d0)
      Object.assign(out[c.id], { d0: o.dur, s: o.speed ?? null });
  }
  return out;
}

/** Edit `edit` with take clip `id` (recording its `rr` again, its take
    in) in time (placeInTime: `said` where speech is in its file, `len`
    long), the camera a screen was recorded with (record.js camWith) kept
    with it, and what was heard under it turned off (quietUnder, `mix` what's
    known of its files). `room`: kept whole past its part, what comes after
    moves later (roomAt, `words` its words by file). A part grown that way and
    a shorter take now in it gives back what it no longer fills (roomBack). */
export function takeInTime(edit, id, said, len, o = {}) {
  const c = E.clipOf(edit, id);
  if (!c?.rr) return edit;
  const cam = camWith(edit, c);
  const skip = new Set([id, ...(cam ? [cam.id] : [])]);
  let base = edit,
    b = c.rr.b;
  if (o.room || c.rr.room?.by > 0) {
    const placed = E.clipOf(placeInTime(edit, id, said, len, o), id);
    const delta = placed ? r3(E.endOf(placed) - c.rr.b) : 0;
    const had = c.rr.room;
    let room = had;
    if (o.room && delta > 0.05) {
      base = roomAt(edit, c.rr.b, delta, { skip, words: o.words });
      b = r3(c.rr.b + delta);
      room = {
        by: r3((had?.by || 0) + delta),
        was: ranOn(edit, base, had?.was),
      };
    } else if (had && delta < -0.05) {
      const by = Math.min(had.by, r3(-delta));
      base = roomBack(edit, c.rr.b, by, had, { skip });
      b = r3(c.rr.b - by);
      const left = r3(had.by - by);
      room =
        left > 0
          ? {
              by: left,
              was: Object.fromEntries(
                Object.entries(had.was || {}).flatMap(([k, r]) =>
                  r.d > by ? [[k, { ...r, d: r3(r.d - by) }]] : [],
                ),
              ),
            }
          : undefined;
    }
    if (base !== edit)
      base = {
        ...base,
        clips: base.clips.map((x) =>
          x.id === id ? { ...x, rr: { ...x.rr, b, room } } : x,
        ),
      };
  }
  let e = placeInTime(base, id, said, len, o);
  const now = E.clipOf(e, id);
  if (cam && now)
    e = E.patchClip(e, cam.id, { at: now.at, in: now.in, dur: now.dur });
  return saysOwnTake(c.rr) ? e : quietWhereSaid(e, c.rr, b, skip, o);
}

/** Edit `edit` with what's heard under a take recording `rr` again up to `b`
    turned off (quietUnder), but over its long pauses (LONG_PAUSE), as the
    original's words `o.words` have them: what plays there stays heard. */
function quietWhereSaid(edit, rr, b, skip, o) {
  const said = o.words
    ? wordsIn(edit, { words: o.words }, rr.a, b, rr.from)
    : [];
  const spans = [];
  let from = rr.a;
  for (let k = 1; k < said.length; k++) {
    if (said[k].t - said[k - 1].e < LONG_PAUSE) continue;
    spans.push([from, r3(said[k - 1].e + LATE_ROOM)]);
    from = r3(said[k].t - LEAD);
  }
  return [...spans, [from, b]].reduce(
    (e, [p, q]) => quietUnder(e, p, q, skip, o.mix)[0],
    edit,
  );
}

/* Matching the timing: a take's words, read as captions are, matched to
   the original's, and the take cut into its phrases, each starting where
   the original's phrase did. Speech plays as it was said (an export
   changes pitch with speed, render.js); only the pauses between phrases
   change. A pause that's too long is sped up (to FASTEST at most), or
   cut short past that; one that's too short is slowed (to SLOWEST at
   most), and past that the take runs on late until a later pause catches
   it up. */

// A new phrase at a pause this long in the take (seconds).
export const PHRASE_GAP = 0.3;
// A pause sped up this far at most before it's cut instead, and slowed
// this far at most.
export const FASTEST = 1.6;
export const SLOWEST = 0.6;
// Kept before a phrase's first word and after its last, at most (seconds).
export const EDGE = [0.08, 0.14];
// A phrase starting within this of the original's has landed (seconds).
export const LANDED = 0.1;

/** Word lists `A` and `B` (normWord's) matched in order: pairs [i, j] of
    words that match (prompter.js wordMatch). A global alignment: a word
    in one but not the other costs a little, a wrong word more. */
export function matchWords(A, B) {
  const n = A.length,
    m = B.length;
  if (!n || !m) return [];
  const GAP = -0.6;
  const W = m + 1;
  // How each cell was reached: 1 a match or mismatch, 2 a word of A
  // skipped, 3 one of B.
  const from = new Uint8Array((n + 1) * W);
  let prev = new Float32Array(W),
    cur = new Float32Array(W);
  for (let j = 1; j <= m; j++) {
    prev[j] = j * GAP;
    from[j] = 3;
  }
  for (let i = 1; i <= n; i++) {
    cur[0] = i * GAP;
    from[i * W] = 2;
    for (let j = 1; j <= m; j++) {
      const s = wordMatch(A[i - 1], B[j - 1]);
      const d = prev[j - 1] + (s > 0 ? s : -1),
        u = prev[j] + GAP,
        l = cur[j - 1] + GAP;
      if (d >= u && d >= l) {
        cur[j] = d;
        from[i * W + j] = 1;
      } else if (u >= l) {
        cur[j] = u;
        from[i * W + j] = 2;
      } else {
        cur[j] = l;
        from[i * W + j] = 3;
      }
    }
    [prev, cur] = [cur, prev];
  }
  const pairs = [];
  for (let i = n, j = m; i > 0 && j > 0; ) {
    const f = from[i * W + j];
    if (f === 1) {
      if (wordMatch(A[i - 1], B[j - 1]) > 0) pairs.push([i - 1, j - 1]);
      i--;
      j--;
    } else if (f === 2) i--;
    else j--;
  }
  return pairs.reverse();
}

/** The phrases of take words `T` ([[word, start, end]], its file's
    seconds): runs of words with no pause of PHRASE_GAP or more between
    them, [{ i, j, s, e }] (`i`, `j` its first and last word). */
export function phrasesOf(T) {
  const out = [];
  for (let k = 0; k < T.length; k++) {
    const last = out.at(-1);
    if (last && T[k][1] - T[k - 1][2] < PHRASE_GAP) {
      last.j = k;
      last.e = T[k][2];
    } else out.push({ i: k, j: k, s: T[k][1], e: T[k][2] });
  }
  return out;
}

/** How take words `T` ([[word, start, end]], its file's seconds) go in
    time with the original's `O` ([{ w, t, e }], timeline seconds): the
    take's pieces [{ from, to, at, speed }] (its file's seconds, where
    each starts on the timeline, 1 for speech), and of its phrases with a
    word matched, how many start within LANDED of the original's: {
    pieces, landed, of }; null when no word matches. `start`: where the
    take's file starts on the timeline now (for phrases before any
    match); `len`: its file's length. */
export function matchPlan(O, T, { start = 0, len = Infinity } = {}) {
  // (Only words said within its file.)
  T = T.filter((x) => x[1] < len - 0.05).map((x) =>
    x[2] > len ? [x[0], x[1], len] : x,
  );
  const pairs = matchWords(
    T.map((x) => normWord(x[0])),
    O.map((o) => normWord(o.w)),
  );
  if (!pairs.length) return null;
  const mate = new Map(pairs);
  const ph = phrasesOf(T);
  for (const [q, p] of ph.entries()) {
    let k = p.i;
    while (k <= p.j && !mate.has(k)) k++;
    // Where its first word goes: as far before the original's matched word
    // as it's said before its own.
    p.target = k <= p.j ? O[mate.get(k)].t - (T[k][1] - p.s) : null;
    const before = q ? p.s - ph[q - 1].e : Infinity,
      after = q < ph.length - 1 ? ph[q + 1].s - p.e : Infinity;
    p.from = Math.max(0, p.s - (q ? Math.min(EDGE[0], before / 2) : LEAD));
    p.to = Math.min(
      len,
      p.e + (q < ph.length - 1 ? Math.min(EDGE[1], after / 2) : TAIL),
    );
  }
  const pieces = [];
  const put = (from, to, at, speed) => {
    if (!(to - from > 0.04)) return;
    const last = pieces.at(-1);
    // Speech and a pause cut short run on in one piece.
    if (
      last &&
      speed === 1 &&
      last.speed === 1 &&
      Math.abs(last.to - from) < 1e-3
    )
      last.to = r3(to);
    else
      pieces.push({
        from: r3(from),
        to: r3(to),
        at: r3(at),
        speed: Math.round(speed * 1000) / 1000,
      });
  };
  const first = ph[0];
  let t =
    first.target != null
      ? first.target - (first.s - first.from)
      : start + first.from;
  let landed = 0,
    of = 0;
  for (const [q, p] of ph.entries()) {
    if (p.target != null) {
      of++;
      if (Math.abs(t + (p.s - p.from) - p.target) <= LANDED) landed++;
    }
    put(p.from, p.to, t, 1);
    t += p.to - p.from;
    const next = ph[q + 1];
    if (!next) break;
    const gap = next.from - p.to;
    if (gap <= 0.005) continue;
    const want =
      (next.target != null ? next.target - (next.s - next.from) : t + gap) - t;
    // Running late: the pause goes, and the next phrase starts at once.
    if (want <= 0.02) continue;
    const sp = gap / want;
    if (Math.abs(sp - 1) < 0.03) {
      put(p.to, next.from, t, 1);
      t += gap;
    } else if (sp > FASTEST) {
      // Cut short: its start kept, the rest of the pause left out.
      put(p.to, p.to + want, t, 1);
      t += want;
    } else {
      const s = Math.max(SLOWEST, sp);
      put(p.to, next.from, t, s);
      t += gap / s;
    }
  }
  return { pieces, landed, of };
}

/** The clips of `edit` that are take clip `c`'s pieces, its own among
    them: clips of its file recording the same stretch again. One with no
    `rr` isn't in pieces: clips cut from one take stay separate clips. */
export function piecesOf(edit, c) {
  if (!c?.asset || !c.rec || !c.rr) return c ? [c] : [];
  return edit.clips
    .filter(
      (x) =>
        x.rec === c.rec &&
        x.asset === c.asset &&
        x.rr &&
        x.rr.a === c.rr.a &&
        x.rr.b === c.rr.b,
    )
    .sort((x, y) => x.at - y.at);
}

/** The pieces of the camera a screen was recorded with (camWith), cut as
    its screen was: it has no `rr` of its own, so all of its file's clips. */
const camPiecesOf = (edit, cam) =>
  cam.rr
    ? piecesOf(edit, cam)
    : edit.clips
        .filter((x) => x.rec === cam.rec && x.asset === cam.asset)
        .sort((x, y) => x.at - y.at);

/** Edit `edit` with take clip `id` (recording its `rr` again; with the
    camera a screen was recorded with) as `pieces` (matchPlan's): a clip
    each on its lane, looking as it did, the first coming in as it did,
    the last going out as it did, a hair of fade on the sound at the cuts
    between; on a lane of their own when they no longer fit. Each keeps
    `rr`, marked matched. Returns the edit and the first piece's id. */
export function withPieces(edit, id, pieces) {
  const c = E.clipOf(edit, id);
  if (!c?.rr || !pieces?.length) return [edit, id];
  // A line recorded again: its pieces within its slot.
  if (c.rr.slot) pieces = inSlot(pieces, c.rr.slot);
  const cam = camWith(edit, c);
  const taken = new Set(edit.clips.map((x) => x.id));
  const fresh = () => {
    const s = E.shortId(taken);
    taken.add(s);
    return s;
  };
  const cut = (x, keepId) =>
    pieces.map((p, k) => {
      const firstOne = k === 0,
        lastOne = k === pieces.length - 1;
      const y = {
        ...x,
        id: firstOne ? keepId : fresh(),
        at: p.at,
        in: p.from,
        dur: r3((p.to - p.from) / p.speed),
        fadeIn: firstOne ? x.fadeIn : 0.02,
        fadeOut: lastOne ? x.fadeOut : 0.02,
      };
      if (x.rr) y.rr = { ...x.rr, matched: true };
      if (p.speed === 1) delete y.speed;
      else y.speed = p.speed;
      // Its moves where they are on the timeline, not again from each piece.
      if (x.keys) {
        const keys = E.keysInPlace(x, p.at, y.dur);
        if (keys) y.keys = keys;
        else delete y.keys;
      }
      if (!firstOne) for (const f of ['anIn', 'anInDur', 'trans']) delete y[f];
      if (!lastOne) for (const f of ['anOut', 'anOutDur']) delete y[f];
      for (const f of ['fadeIn', 'fadeOut']) if (!y[f]) delete y[f];
      return y;
    });
  const mine = [...cut(c, c.id), ...(cam ? cut(cam, cam.id) : [])];
  const gone = new Set([c.id, ...(cam ? [cam.id] : [])]);
  let e = {
    ...edit,
    clips: [...edit.clips.filter((x) => !gone.has(x.id)), ...mine],
  };
  // Still on their lanes, unless something else is in the way there.
  const ids = new Set(mine.map((x) => x.id));
  for (const x of [c, ...(cam ? [cam] : [])]) {
    const own = mine.filter((y) => y.track === x.track);
    if (own.every((y) => E.isFree(e, y.track, y.at, y.dur, ids))) continue;
    const at = Math.min(...own.map((y) => y.at)),
      end = Math.max(...own.map(E.endOf));
    const others = { ...e, clips: e.clips.filter((y) => !ids.has(y.id)) };
    const [withLane, lane] = laneElse(others, x, at, end - at);
    e = {
      ...withLane,
      clips: [
        ...withLane.clips,
        ...e.clips
          .filter((y) => ids.has(y.id))
          .map((y) =>
            y.track === x.track
              ? {
                  ...y,
                  track: lane,
                  ...(y.rr ? { rr: { ...y.rr, lane: laneOf(y) } } : {}),
                }
              : y,
          ),
      ],
    };
  }
  return [e, id];
}

/** Pieces `pieces` (matchPlan's) cut to slot `[p, q]` (timeline seconds):
    those outside it left out, those across its edges trimmed to them
    (all of them as they were when none is left). */
export function inSlot(pieces, [p, q]) {
  const out = [];
  for (const x of pieces) {
    let { from, to, at } = x;
    const end = at + (to - from) / x.speed;
    if (end <= p + 0.04 || at >= q - 0.04) continue;
    if (at < p) {
      from += (p - at) * x.speed;
      at = p;
    }
    if (end > q) to -= (end - q) * x.speed;
    if (to - from > 0.04)
      out.push({ ...x, from: r3(from), to: r3(to), at: r3(at) });
  }
  return out.length ? out : pieces;
}

// Pieces `list`'s keyframes as one clip's from the first's start: each where
// it is on the timeline, once (a piece keeps the nearest past each edge).
function joinedKeys(list) {
  const out = {};
  for (const c of list)
    for (const [p, keys] of Object.entries(c.keys || {}))
      for (const [t, ...rest] of keys) {
        const at = r3(t + c.at - list[0].at);
        out[p] ||= [];
        if (!out[p].some(([o]) => Math.abs(o - at) < 0.003))
          out[p].push([at, ...rest]);
      }
  for (const keys of Object.values(out)) keys.sort((x, y) => x[0] - y[0]);
  return Object.keys(out).length ? out : null;
}

/** Edit `edit` with take clip `id`'s pieces (piecesOf; a screen's camera's
    too) one clip again, over them all, from where the first starts in its
    file, as long as they run: `id` still, to record into again. */
export function gathered(edit, id) {
  const c = E.clipOf(edit, id);
  const all = piecesOf(edit, c);
  if (all.length < 2) return edit;
  const one = (list) => {
    const first = list[0],
      last = list.at(-1);
    const x = {
      ...first,
      id: list.includes(c) ? c.id : first.id,
      dur: r3(E.endOf(last) - first.at),
      anOut: last.anOut,
      anOutDur: last.anOutDur,
      fadeOut: last.fadeOut,
    };
    if (first.rr) {
      x.rr = { ...first.rr };
      delete x.rr.matched;
    }
    delete x.speed;
    for (const f of ['anOut', 'anOutDur', 'fadeOut'])
      if (x[f] == null) delete x[f];
    const keys = joinedKeys(list);
    if (keys) x.keys = keys;
    return x;
  };
  const cam = camWith(edit, all[0]);
  const cams = cam ? camPiecesOf(edit, cam) : [];
  const drop = new Set([...all, ...cams].map((x) => x.id));
  const pieces = new Set(all.map((x) => x.id));
  // (The lines recorded again over any of them, over it now.)
  const rest = edit.clips
    .filter((x) => !drop.has(x.id))
    .map((x) =>
      pieces.has(x.rr?.over) && x.rr.over !== id
        ? { ...x, rr: { ...x.rr, over: id } }
        : x,
    );
  return {
    ...edit,
    clips: [...rest, one(all), ...(cams.length > 1 ? [one(cams)] : cams)],
  };
}

/* Parts: a long stretch recorded a part at a time, about PART_SECS each
   (or as set), each part a placeholder of its own over its stretch, its
   own takes kept to choose from (`rr.takes`), all of them one `rr.group`
   numbered `rr.part` [k, n]. */
export const PART_SECS = 30;
/** How long parts can be: Auto (by chapter and scene, autoParts), a
    sentence each, a line each (to each pause the teleprompter starts a new
    line at), or about so many seconds (0 for one part, the whole stretch). */
export const PART_CHOICES = [
  'auto',
  'sentence',
  'line',
  5,
  10,
  15,
  20,
  30,
  45,
  60,
  0,
];
// What parts are cut by until another's picked (the editor keeps the pick).
export const PART_DEFAULT = 'auto';
/** Auto: a part runs at most about this long (seconds)… */
export const AUTO_MAX = 30;
/** …and a scene said in less than this goes with one beside it in its
    chapter. */
export const AUTO_MIN = 6;
/** A part a sentence or a line long has at least this many words, said
    in this long at least (seconds): a shorter one ("First, skills.") is
    said with the next. */
export const UNIT_MIN = {
  sentence: { words: 3, secs: 1 },
  line: { words: 2, secs: 0.8 },
};
// A sentence's end: where a part ends best.
const ENDS = /[.!?…]["'’”)\]]*$/;
/** A pause this long (seconds) is something to watch, not a breath: no part
    holds one, so nobody reads straight through it or starts a part early,
    and what plays there stays heard. */
export const LONG_PAUSE = 3;
// What a part keeps after its last word before one, for a take running late.
const LATE_ROOM = 2;

/** Stretch `a` to `b` (timeline seconds) cut into parts about `every`
    seconds long at the pauses between words `words` (wordsIn's), or a
    part for each sentence or line (`every` 'sentence' or 'line'). Each
    long pause (LONG_PAUSE) is left out between two parts, the one after
    starting LEAD before its first word, the one before ending LATE_ROOM
    after its last. `every` 0: one part, all of it; 'auto': by chapter and
    scene (autoParts, told where they start by `edges`, autoEdges'). */
export function partsOf(words, a, b, every = PART_SECS, edges = null) {
  if (every === 'auto') return autoParts(words, a, b, edges);
  if (every !== 'sentence' && every !== 'line' && !(every > 0))
    return [{ a: r3(a), b: r3(b) }];
  return byPauses(words, a, b, (w, x, y) => partsBetween(w, x, y, every));
}
// Stretch `a` to `b` cut at each long pause in it (partsOf), what's
// between cut by `cut(words, a, b)`.
function byPauses(words, a, b, cut) {
  const out = [];
  let from = a,
    first = 0;
  for (let k = 1; k < words.length; k++) {
    if (words[k].t - words[k - 1].e < LONG_PAUSE) continue;
    out.push(...cut(words.slice(first, k), from, words[k - 1].e + LATE_ROOM));
    from = words[k].t - LEAD;
    first = k;
  }
  return [...out, ...cut(words.slice(first), from, b)];
}

/** Where stretch `a` to `b` of `edit` changes, for Auto (autoParts), as
    clips `from` (rr.from's) say it: where each chapter starts, where
    another voice starts (a file said there that isn't the one said before
    it: one voiceover a scene, while a take cut in many clips is one), and
    where the picture cuts to another scene. Timeline seconds, inside it. */
export function autoEdges(edit, a, b, from = []) {
  const inside = (t) => t > a + 1e-3 && t < b - 1e-3;
  const chapters = (edit.chapters || []).map((c) => c.at).filter(inside);
  const voices = [];
  let was = null;
  for (const c of spokenIn(edit, from, a, b).sort((x, y) => x.at - y.at)) {
    if (was !== null && c.asset !== was && inside(c.at)) voices.push(r3(c.at));
    was = c.asset;
  }
  const scenes = edit.clips
    .filter((c) => E.isScene(c) && !c.rec && inside(c.at))
    .map((c) => c.at);
  return { chapters, voices, scenes };
}

/** Stretch `a` to `b` in parts by what's said there (`words`, wordsIn's),
    Auto: a part starts at each chapter and each new voice (`edges`,
    autoEdges'), cut between the words either side; a scene said in less
    than AUTO_MIN goes with the shorter one beside it in its chapter; long
    pauses are left out as partsOf leaves them; and what's still longer
    than AUTO_MAX is cut where it says least mid-thought (autoCut). */
export function autoParts(words, a, b, edges = null) {
  const chapters = edges?.chapters || [];
  const marks = [...new Set([...chapters, ...(edges?.voices || [])])].sort(
    (x, y) => x - y,
  );
  const secs = [];
  let from = a;
  for (const m of marks) {
    const at = cutNear(words, m);
    if (at <= from + 0.5 || at >= b - 0.5) continue;
    secs.push({
      a: from,
      b: at,
      ch: chapters.some((t) => Math.abs(t - m) < 1e-3),
    });
    from = at;
  }
  secs.push({ a: from, b, ch: false });
  // (`ch`: a chapter starts after it, so nothing's said with the next.)
  for (let i = 0; i < secs.length; ) {
    const s = secs[i];
    const len = (x) => x.b - x.a;
    const before = i > 0 && !secs[i - 1].ch ? secs[i - 1] : null;
    const after = i < secs.length - 1 && !s.ch ? secs[i + 1] : null;
    const by = [before, after]
      .filter((x) => x && len(x) + len(s) <= AUTO_MAX * 1.1)
      .sort((x, y) => len(x) - len(y))[0];
    if (len(s) >= AUTO_MIN || !by) {
      i++;
      continue;
    }
    if (by === before) secs.splice(i - 1, 2, { a: before.a, b: s.b, ch: s.ch });
    else secs.splice(i, 2, { a: s.a, b: after.b, ch: after.ch });
    i = Math.max(0, i - 1);
  }
  const scenes = edges?.scenes || [];
  return secs.flatMap((s) =>
    byPauses(
      words.filter((w) => w.t >= s.a - 1e-3 && w.t < s.b - 1e-3),
      s.a,
      s.b,
      (w, x, y) => autoCut(w, x, y, scenes),
    ),
  );
}
// Where to cut for a change at `m`: at it when it's in the pause between
// two words (a new voice starts there), else half way through that pause;
// no more than a second before the next word either way.
function cutNear(words, m) {
  const k = words.findIndex((w) => w.t >= m - 0.05);
  if (k <= 0) return r3(m);
  const prev = words[k - 1],
    next = words[k];
  return r3(
    Math.max(
      m >= prev.e && m <= next.t ? m : (prev.e + next.t) / 2,
      next.t - 1,
    ),
  );
}
/** Stretch `a` to `b` with no long pause in it, Auto (autoParts): one
    part when it's AUTO_MAX or so (a tenth more); else as few parts as it
    needs, about as long as each other, each cut where it pauses best: a
    new paragraph, then a new line, then a sentence's end, a cut in the
    picture there (`scenes`) counting more, and only mid-sentence where no
    sentence ends in reach (the longest pause, a comma's first). Lengths
    are of what's said: the quiet before its first word and after its last
    don't count. */
export function autoCut(words, a, b, scenes = []) {
  const s0 = words.length ? Math.max(a, words[0].t) : a,
    s1 = words.length ? Math.min(b, words.at(-1).e) : b;
  const len = s1 - s0,
    most = AUTO_MAX * 1.1;
  if (len <= most) return [{ a: r3(a), b: r3(b) }];
  const n = Math.ceil(len / AUTO_MAX),
    aim = len / n;
  // Where it can cut: between words, and what cutting there costs.
  const at = [a],
    cost = [0];
  for (let k = 1; k < words.length; k++) {
    const prev = words[k - 1],
      next = words[k];
    const gap = next.t - prev.e;
    const end = ENDS.test(prev.w);
    let q = end
      ? gap >= PARA_PAUSE
        ? 6
        : gap >= LINE_PAUSE
          ? 4.5
          : 3
      : (/[,;:—–]["'’”)\]]*$/.test(prev.w) ? 1 : 0) +
        Math.min(Math.max(gap, 0), 1);
    if (scenes.some((t) => t >= prev.e - 0.35 && t <= next.t + 0.35)) q += 2;
    const x = (prev.e + next.t) / 2;
    if (x <= a + 1 || x >= b - 1) continue;
    at.push(x);
    cost.push(10 - q);
  }
  at.push(b);
  // What a part `L` long costs: past the most, a lot for each second over;
  // under 8 s, some; and a little for being far from the others' length.
  const lenCost = (L) =>
    (L > most ? 20 + (L - most) * 3 : 0) +
    (L < 8 ? (8 - L) * 1.5 : 0) +
    0.004 * (L - aim) ** 2;
  const said = (x, y) => Math.min(y, s1) - Math.max(x, s0);
  const best = new Array(at.length).fill(Infinity),
    back = new Array(at.length).fill(-1);
  best[0] = 0;
  for (let j = 1; j < at.length; j++)
    for (let i = j - 1; i >= 0 && at[j] - at[i] <= AUTO_MAX * 3; i--) {
      const v =
        best[i] +
        lenCost(said(at[i], at[j])) +
        (j < at.length - 1 ? cost[j] : 0);
      if (v < best[j]) [best[j], back[j]] = [v, i];
    }
  // (Nowhere to cut, or none in reach: even parts.)
  if (at.length < 3 || back.at(-1) < 0)
    return Array.from({ length: n }, (_, i) => ({
      a: r3(a + aim * i),
      b: r3(i === n - 1 ? b : a + aim * (i + 1)),
    }));
  const edges = [];
  for (let j = at.length - 1; j > 0; j = back[j]) edges.unshift(at[j]);
  edges.unshift(a);
  return edges.slice(0, -1).map((x, i) => ({ a: r3(x), b: r3(edges[i + 1]) }));
}

/** Stretch `a` to `b`, with no long pause in it, in parts (partsOf): each
    cut at the longest pause near where it's due, a sentence's end counting
    triple, never closer than 60% of `every` to the cut before nor leaving
    less than 40% of it after; with no pause there, where it's due. One part
    when it's short (under a quarter more than `every`). */
function partsBetween(words, a, b, every) {
  if (every === 'sentence' || every === 'line')
    return unitsOf(words, a, b, every);
  if (b - a <= every * 1.25) return [{ a: r3(a), b: r3(b) }];
  const cuts = [];
  let from = a;
  while (b - from > every * 1.25) {
    const due = from + every;
    const lo = from + every * 0.6,
      hi = Math.min(from + every * 1.4, b - every * 0.4);
    let best = null;
    for (let k = 1; k < words.length; k++) {
      const end = words[k - 1].e,
        next = words[k].t;
      const mid = (end + next) / 2;
      if (mid <= lo || mid >= hi) continue;
      const score =
        (next - end) * (ENDS.test(words[k - 1].w) ? 3 : 1) -
        Math.abs(mid - due) * 0.02;
      if (!best || score > best.score) best = { at: mid, score };
    }
    // (No pause there: where it's due, or half way when what's left is
    // under two parts, so the last isn't a sliver.)
    const at = best ? best.at : b - from < every * 2 ? (from + b) / 2 : due;
    cuts.push(r3(at));
    from = at;
  }
  const edges = [a, ...cuts, b];
  return edges.slice(0, -1).map((x, i) => ({ a: r3(x), b: r3(edges[i + 1]) }));
}
/** Stretch `a` to `b` cut between words `words` into a part for each
    sentence (`by` 'sentence': after a word ending one) or line ('line': at
    each pause of LINE_PAUSE or more), each cut half way through the pause;
    one shorter than UNIT_MIN said with the next, the last with the one
    before. */
function unitsOf(words, a, b, by) {
  const said = words.filter((x) => x.t >= a - 1e-3 && x.t < b);
  const min = UNIT_MIN[by];
  const short = (i, k) =>
    k - i < min.words || said[k - 1].e - said[i].t < min.secs;
  const cuts = [];
  let i = 0;
  for (let k = 1; k < said.length; k++) {
    const end = said[k - 1].e,
      next = said[k].t;
    if (
      !(by === 'sentence' ? ENDS.test(said[k - 1].w) : next - end >= LINE_PAUSE)
    )
      continue;
    const at = (end + next) / 2;
    if (short(i, k) || at >= b) continue;
    cuts.push(r3(at));
    i = k;
  }
  if (cuts.length && short(i, said.length)) cuts.pop();
  const edges = [a, ...cuts, b];
  return edges.slice(0, -1).map((x, i) => ({ a: r3(x), b: r3(edges[i + 1]) }));
}

/** The parts of group `group` in `edit`, one clip each (a matched part's
    first piece), in order. */
export function partClips(edit, group) {
  const by = new Map();
  for (const c of edit.clips) {
    if (c.rr?.group !== group || !c.rr.part) continue;
    const was = by.get(c.rr.part[0]);
    if (!was || c.at < was.at) by.set(c.rr.part[0], c);
  }
  return [...by.values()].sort((x, y) => x.rr.part[0] - y.rr.part[0]);
}

/** The lane clip `c` is one of the cameras of: its own, or the one it was
    on before its take no longer fit there (`rr.lane`, placeInTime). */
export const laneOf = (c) => c.rr?.lane || c.track;

/** Clip `id` and the other cameras put in by themselves on its lane, to
    record one after another as a long stretch's parts are: one clip each
    (a matched take's first piece), in the order they play. Not a stretch's
    parts (`rr.group`, partClips), nor a line recorded by itself (`rr.over`).
    Fewer than two: nothing to go between, []. */
export function laneCameras(edit, id) {
  const on = (c) => c?.rec === 'cam' && !c.rr?.group && !c.rr?.over;
  const c = E.clipOf(edit, id);
  if (!on(c)) return [];
  // (A take is placed by its words, so it counts from its stretch.)
  const from = (x) => (x.asset && x.rr ? x.rr.a : x.at);
  const seen = new Set();
  const row = edit.clips
    .filter((x) => on(x) && laneOf(x) === laneOf(c))
    .sort((x, y) => from(x) - from(y) || x.at - y.at)
    .filter((x) => {
      if (!x.asset || !x.rr) return true;
      const key = [x.asset, x.rr.a, x.rr.b].join();
      return !seen.has(key) && seen.add(key);
    });
  return row.length > 1 ? row : [];
}

/** Edit `edit` with clip `id` and the other cameras still to record on its
    lane (laneCameras) reading what's said under them (pickUp), to go on to.
    One with a take reads it when it's gone on to (ops.recordOn). */
export function pickUpLane(edit, id, track, nameOf) {
  return [
    id,
    ...laneCameras(edit, id)
      .filter((x) => !x.asset)
      .map((x) => x.id),
  ].reduce((e, k) => pickUp(e, k, track, nameOf), edit);
}

/** The next of `list` (clips, in order) still to record after `id`, else
    the first still to record before it; or null. */
export function nextToRecord(list, id) {
  const i = list.findIndex((x) => x.id === id);
  return (
    [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))].find(
      (x) => !x.asset,
    ) || null
  );
}

/** The parts of the group in `edit` recording stretch `st` ({ a, b,
    from }) again as `rec` a part at a time (partClips), the most recorded
    when there are more; or null. Recording that stretch again picks up
    there, rather than starting over. */
export function partsFor(edit, rec, st) {
  const key = (from) => [...(from || [])].sort().join();
  const from = key(st.from);
  let best = null;
  for (const group of new Set(
    edit.clips
      .filter(
        (c) =>
          c.rec === rec && c.rr?.group && c.rr.part && key(c.rr.from) === from,
      )
      .map((c) => c.rr.group),
  )) {
    const parts = partClips(edit, group);
    const a = Math.min(...parts.map((p) => p.rr.a)),
      b = Math.max(...parts.map((p) => p.rr.b));
    if (Math.abs(a - st.a) > 0.05 || Math.abs(b - st.b) > 0.05) continue;
    const n = parts.filter((p) => p.asset).length;
    if (!best || n > best.n) best = { parts, n };
  }
  return best?.parts || null;
}

/** Edit `edit` with stretch `st` ({ a, b, from }) recorded again as `rec`
    a part at a time: its parts about `every` seconds long (partsOf, cut
    between words `words`), each a placeholder over its part (againItem),
    one group, `name` the original's, looking as `look` says (a camera's
    fields) or as a new camera does. [edit, the first part's id]; [edit,
    null] when it's one part. */
export function addParts(edit, rec, st, words, name, every, look = null) {
  const parts = partsOf(
    words,
    st.a,
    st.b,
    every,
    every === 'auto' ? autoEdges(edit, st.a, st.b, st.from) : null,
  );
  if (parts.length < 2) return [edit, null];
  const F = E.frameOf(edit.ratio);
  const group =
    'p' +
    E.shortId(new Set(edit.clips.map((c) => c.rr?.group).filter(Boolean)), 6);
  let e = edit,
    first = null;
  for (const [i, p] of parts.entries()) {
    const item = againItem(
      rec,
      { a: p.a, b: p.b, from: st.from },
      words.filter((w) => w.t >= p.a - 1e-3 && w.t < p.b - 1e-3),
      F,
    );
    item.name =
      `${REC_LABEL[rec] || 'Camera'} · ${name} · ${i + 1}/${parts.length}`.slice(
        0,
        60,
      );
    Object.assign(item.rr, {
      name: String(name).slice(0, 60),
      part: [i + 1, parts.length],
      group,
    });
    let id;
    [e, id] = E.addItemAt(e, item, p.a, null);
    if (look) e = E.patchClip(e, id, look);
    first ||= id;
  }
  return [e, first];
}

/** Edit `edit` with group `group`'s parts (partClips) that aren't
    recorded yet (no take in them, none kept) cut again about `every`
    seconds long (partsOf, between the words said there on `track`), each
    run of them between recorded parts on its own; the recorded ones kept
    as they are, and every part numbered again in order, its name too.
    Looking as `look` says. [edit, the new parts' ids, in order]. */
export function reparts(edit, group, every, track, look = null) {
  const parts = partClips(edit, group);
  const done = (p) => !!p.asset || p.rr.takes?.length > 0;
  if (!parts.some((p) => !done(p))) return [edit, []];
  const { rec } = parts[0];
  const { name = '', from } = parts[0].rr;
  // The runs of parts not recorded, each a stretch to cut again.
  const runs = [];
  let run = null;
  for (const p of parts) {
    if (done(p)) run = null;
    else if (run) run.b = p.rr.b;
    else runs.push((run = { a: p.rr.a, b: p.rr.b }));
  }
  const gone = new Set(parts.filter((p) => !done(p)).map((p) => p.rr.part[0]));
  let e = {
    ...edit,
    clips: edit.clips.filter(
      (c) => !(c.rr?.group === group && c.rr.part && gone.has(c.rr.part[0])),
    ),
  };
  const F = E.frameOf(e.ratio);
  const made = [];
  for (const r of runs) {
    const words = wordsIn(e, track, r.a, r.b, from);
    for (const p of partsOf(
      words,
      r.a,
      r.b,
      every,
      every === 'auto' ? autoEdges(e, r.a, r.b, from) : null,
    )) {
      const item = againItem(
        rec,
        { a: p.a, b: p.b, from },
        words.filter((w) => w.t >= p.a - 1e-3 && w.t < p.b - 1e-3),
        F,
      );
      item.name = `${REC_LABEL[rec] || 'Camera'} · ${name} · 0/0`.slice(0, 60);
      Object.assign(item.rr, {
        name: String(name).slice(0, 60),
        part: [0, 0],
        group,
      });
      let id;
      [e, id] = E.addItemAt(e, item, p.a, null);
      if (look) e = E.patchClip(e, id, look);
      made.push(id);
    }
  }
  // Numbered again in order: a recorded part's pieces all alike.
  const order = [
    ...parts.filter(done).map((p) => ({ a: p.rr.a, k: p.rr.part[0] })),
    ...made.map((id) => ({ a: E.clipOf(e, id).rr.a, id })),
  ].sort((x, y) => x.a - y.a);
  const n = order.length;
  const byId = new Map(),
    byK = new Map();
  order.forEach((x, i) => (x.id ? byId.set(x.id, i + 1) : byK.set(x.k, i + 1)));
  e = {
    ...e,
    clips: e.clips.map((c) => {
      if (c.rr?.group !== group || !c.rr.part) return c;
      const k = byId.get(c.id) ?? byK.get(c.rr.part[0]);
      if (!k) return c;
      return {
        ...c,
        name:
          typeof c.name === 'string'
            ? c.name.replace(/ · \d+\/\d+$/, ` · ${k}/${n}`)
            : c.name,
        rr: { ...c.rr, part: [k, n] },
      };
    }),
  };
  return [e, made];
}

/* A lane's cameras cut again by Auto (recutLane): the ones still to
   record, cut where Auto would cut what's said under them, each keeping
   the look it had at every moment, so where the camera sits, how big and
   when it hides stay as they were. */
// What two cameras made one may differ in: when they play, how they come
// and go, what they say, and their pose (kept as keyframes).
const OWN = new Set([
  'id',
  'at',
  'dur',
  'keys',
  'name',
  'rr',
  'anIn',
  'anOut',
  'fadeIn',
  'fadeOut',
  'trans',
  'split',
  'hard',
  ...POSE_KEYS,
]);
// The old cut held this long (seconds) before it (keyframes closer merge).
const HELD = 0.03;

/** Cameras `L` and `R` (`R` starting where `L` ends on a lane) as one
    camera that looks as both did: each pose (POSE_KEYS) by keyframes, as
    it was in each, changing at the old cut as it did there; coming in as
    `L` did and going out as `R` does. Null when it can't be: other looks
    that differ (box, crop, shape, fit…), keyframes past a pose (a curved
    path, a size, a crop), a way in or out at the cut, or a pose that
    changes there and glides (not `hard`). */
export function mergeCams(L, R) {
  const plain = (c) =>
    !hasBends(c) &&
    Object.keys(c.keys || {}).every((p) => POSE_KEYS.includes(p));
  if (
    !plain(L) ||
    !plain(R) ||
    L.anOut ||
    L.fadeOut ||
    R.anIn ||
    R.fadeIn ||
    R.trans
  )
    return null;
  const rest = (c) =>
    JSON.stringify(
      Object.keys(c)
        .filter((k) => !OWN.has(k) && c[k] !== undefined)
        .sort()
        .map((k) => [k, c[k]]),
    );
  if (rest(L) !== rest(R)) return null;
  const b = L.dur;
  if (!R.hard && POSE_KEYS.some((p) => valueAt(L, p, b) !== valueAt(R, p, 0)))
    return null;
  const keys = {};
  for (const p of POSE_KEYS) {
    const kl = L.keys?.[p]?.length ? L.keys[p] : null,
      kr = R.keys?.[p]?.length ? R.keys[p] : null;
    if (!kl && !kr && valueAt(L, p, 0) === valueAt(R, p, 0)) continue;
    const left = (kl || [[0, valueAt(L, p, 0)]]).filter(
      ([t]) => t < b - HELD - 1e-3,
    );
    if (!left.length) left.push([0, valueAt(L, p, 0)]);
    // From the cut, as `R` went from its start: its ease there, or held.
    const ease =
      kr && kr[0][0] <= 1e-3 ? kr.findLast(([t]) => t <= 1e-3)[2] : 'hold';
    const right = (kr || [])
      .filter(([t]) => t > 1e-3)
      .map(([t, ...k]) => [r3(t + b), ...k]);
    keys[p] = [
      ...left,
      [r3(b - HELD), valueAt(L, p, b - HELD), 'hold'],
      [r3(b), valueAt(R, p, 0), ...(ease ? [ease] : [])],
      ...right,
    ];
  }
  const out = {
    ...L,
    dur: r3(R.at + R.dur - L.at),
    keys: Object.keys(keys).length ? { ...L.keys, ...keys } : L.keys,
  };
  for (const k of ['anOut', 'fadeOut']) {
    if (R[k] !== undefined) out[k] = R[k];
    else delete out[k];
  }
  if (!out.keys) delete out.keys;
  return out;
}

/** Edit `edit` with the cameras on clip `id`'s lane (laneCameras) still to
    record (no take, reading what's said under them: picksUp) cut again by
    Auto, each run of them between recorded ones on its own: split where
    Auto cuts what's said under them (partsOf, autoEdges; a cut within a
    second of one there already, no word between, stays where that one
    is), and two made one (mergeCams) where Auto doesn't cut, unless they
    look different in a way keyframes can't keep, when that cut stays.
    [edit, { cut, joined, open }]: cuts made, cameras made one with the one
    before, and how many could be cut again. What each now reads is picked
    up after (pickUpLane). */
export function recutLane(edit, id, track) {
  const open = (c) => !c.asset && picksUp(c);
  const runs = [];
  let run = null;
  for (const c of laneCameras(edit, id)) {
    if (!open(c)) run = null;
    else if (run && Math.abs(c.at - E.endOf(run.at(-1))) < 0.05) run.push(c);
    else runs.push((run = [c]));
  }
  let e = edit,
    cut = 0,
    joined = 0;
  const near = (x, y) => Math.abs(x - y) < 2e-3;
  for (const r of runs) {
    const A = r[0].at,
      B = E.endOf(r.at(-1));
    const from = [
      ...new Set(
        r.flatMap((c) =>
          (c.rr?.from || []).filter((x) => typeof x === 'string'),
        ),
      ),
    ];
    const words = from.length ? wordsIn(e, track, A, B, from) : [];
    if (!words.length) continue;
    const old = r.slice(1).map((c) => c.at);
    const between = (x, y) =>
      words.some((w) => w.t > Math.min(x, y) && w.t < Math.max(x, y));
    const want = partsOf(words, A, B, 'auto', autoEdges(e, A, B, from))
      .slice(1)
      .map(
        (p) =>
          old.find((o) => Math.abs(o - p.a) <= 1 && !between(o, p.a)) ?? p.a,
      );
    const ids = new Set(r.map((c) => c.id));
    for (const t of want) {
      if (old.some((o) => near(o, t))) continue;
      const c = e.clips.find(
        (x) => ids.has(x.id) && x.at < t - 0.1 && E.endOf(x) > t + 0.1,
      );
      if (!c) continue;
      const [next, made] = E.splitClips(e, [c.id], t);
      e = next;
      for (const x of made) ids.add(x);
      cut++;
    }
    for (const o of old) {
      if (want.some((t) => near(t, o))) continue;
      const L = e.clips.find((x) => ids.has(x.id) && near(E.endOf(x), o));
      const R = e.clips.find((x) => ids.has(x.id) && near(x.at, o));
      const m = L && R && mergeCams(L, R);
      if (!m) continue;
      e = {
        ...e,
        clips: e.clips
          .filter((x) => x.id !== R.id)
          .map((x) => (x.id === L.id ? m : x)),
      };
      ids.delete(R.id);
      joined++;
    }
  }
  return [e, { cut, joined, open: runs.reduce((n, r) => n + r.length, 0) }];
}

/* Keep this part (Recorder.jsx): a take kept up to a point in its part,
   and the rest of the part a placeholder of its own to record next. */
// What a take brings to its clip, none of it the rest's (record.js withTake).
const TAKE_KEYS = [
  'asset',
  'node',
  'len',
  'in',
  'clean',
  'eyes',
  'sd',
  'speed',
];
/** Edit `edit` with placeholder `id` (recording its `rr` again) keeping
    only the start of its stretch, and the rest of it a placeholder of its
    own to record next: split from it, so it looks as it did there (its
    layout, its keyframes), reading the words of `track` not said yet. The
    first of them starts at `first` (timeline seconds), or else it's the
    first not over by `end`, where the take kept ends on the timeline; the
    rest starts no sooner than that end, its first word put after it. One
    of a stretch's parts (`rr.group`): a part of them, all numbered again
    in order. [edit, the rest's id], or [edit, null] when there's nothing
    left to say or nothing kept before it. */
export function restOfPart(edit, id, { first = null, end = null }, track) {
  const c = E.clipOf(edit, id);
  if (!c?.rr) return [edit, null];
  const { rr } = c;
  const words = wordsIn(edit, track, rr.a, rr.b, rr.from);
  const k =
    first != null
      ? words.findIndex((w) => w.t >= first - 0.05)
      : end != null
        ? words.findIndex((w) => w.e > end + 0.05)
        : -1;
  if (k <= 0) return [edit, null];
  // Half way through the pause before its first word, at most LEAD before it.
  const a = r3(
    Math.max(rr.a, (words[k - 1].e + words[k].t) / 2, words[k].t - LEAD),
  );
  const at = r3(Math.max(a, end ?? a));
  const [split, made] = E.splitClips(edit, [id], at);
  const restId = made.find((x) => E.clipOf(split, x)?.rec === c.rec);
  if (!restId) return [edit, null];
  const said = words.slice(k);
  const restRr = {
    a,
    b: rr.b,
    from: rr.from,
    w0: r3(Math.max(said[0].t, at + LEAD) - a),
    w1: r3(said.at(-1).e - a),
    name: rr.name,
    ...(rr.group
      ? { group: rr.group, part: [rr.part[0] + 0.5, rr.part[1]] }
      : {}),
    ...(rr.lane ? { lane: rr.lane } : {}),
  };
  const label = REC_LABEL[c.rec] || 'Camera';
  let e = {
    ...split,
    clips: split.clips.map((x) => {
      if (x.id === restId) {
        const blank = Object.fromEntries(
          Object.entries(x).filter(([key]) => !TAKE_KEYS.includes(key)),
        );
        // (A part's name ends in its number, given it below.)
        return {
          ...blank,
          rr: restRr,
          name:
            `${label} · ${rr.name || 'the clip'}${rr.group ? '' : ' · the rest'}`.slice(
              0,
              rr.group ? 52 : 60,
            ) + (rr.group ? ' · 0/0' : ''),
        };
      }
      return x.id === id
        ? { ...x, rr: { ...x.rr, b: a, w1: r3(words[k - 1].e - rr.a) } }
        : x;
    }),
  };
  if (rr.group) {
    // Numbered again in order, the rest straight after the part it's from.
    const order = [
      ...new Set(
        e.clips
          .filter((x) => x.rr?.group === rr.group && x.rr.part)
          .map((x) => x.rr.part[0]),
      ),
    ].sort((p, q) => p - q);
    const n = order.length;
    e = {
      ...e,
      clips: e.clips.map((x) => {
        if (x.rr?.group !== rr.group || !x.rr.part) return x;
        const kk = order.indexOf(x.rr.part[0]) + 1;
        return {
          ...x,
          name:
            typeof x.name === 'string'
              ? x.name.replace(/ · \d+\/\d+$/, ` · ${kk}/${n}`)
              : x.name,
          rr: { ...x.rr, part: [kk, n] },
        };
      }),
    };
  }
  return [e, restId];
}

/** What Use take costs for a take of `took` seconds (RecordAgain.jsx
    TakeAdds, ticked on review): matching's price (`match`: { on, credits(secs)
    }, in cents), Studio Sound's (`clean`: { on }) and eye contact's (`eyes`: {
    on, credits(secs) }) when they're on, together when more than one is. */
export const takeCredits = (took, { match, clean, eyes } = {}) =>
  (match?.on ? match.credits(took) : 0) +
  (clean?.on ? cleanCredits(took) : 0) +
  (eyes?.on ? eyes.credits(took) : 0);

/* Takes (`rr.takes`): every take of a clip recorded again, numbered as they
   came (`k`). The one in the clip is starred; starring another puts it in
   its place, on time, matched when the clip was (VideoEditor.jsx
   useTake). */
// A clip keeps this many takes, the one in it always among them.
export const TAKES_KEPT = 12;

/** Clip `c`'s takes, oldest first: [{ asset, len, name, node, k,
    on }], `on` the one in the clip; its file listed too when it went in
    before takes were kept. */
export function takesOf(c) {
  if (!c?.rr) return [];
  let k = 0;
  const out = (c.rr.takes || [])
    .filter((t) => t?.asset)
    .map((t) => {
      k = t.k > k ? t.k : k + 1;
      return { ...t, k, on: t.asset === c.asset };
    });
  // (A camera lifted out of a recording isn't a take.)
  if (c.asset && !c.lifted && !out.some((t) => t.on))
    out.push({
      asset: c.asset,
      ...(c.len > 0 ? { len: Math.round(c.len * 10) / 10 } : {}),
      name: String(c.name || '').slice(0, 60),
      ...(c.node ? { node: c.node } : {}),
      k: k + 1,
      on: true,
    });
  return out;
}

/** Clip `c`'s takes (`rr.takes`) with take `t` ({ asset, len, name,
    node }) kept, numbered after the last, the one in the clip after
    (`inClip`, `t`'s by default) never let go when there are more than
    TAKES_KEPT. */
export function keptTakes(c, t, inClip = t.asset) {
  // (A take that goes keeps its Studio Sound, for when it's starred again.)
  const list = takesOf(c).map(({ on, ...x }) =>
    on && c.clean?.id ? { ...x, clean: c.clean } : x,
  );
  if (!list.some((x) => x.asset === t.asset))
    list.push({
      asset: t.asset,
      ...(t.len > 0 ? { len: Math.round(t.len * 10) / 10 } : {}),
      name: String(t.name || '').slice(0, 60),
      ...(t.node ? { node: t.node } : {}),
      k: Math.max(0, ...list.map((x) => x.k)) + 1,
    });
  while (list.length > TAKES_KEPT)
    list.splice(
      Math.max(
        0,
        list.findIndex((x) => x.asset !== inClip),
      ),
      1,
    );
  return list;
}

/** Edit `edit` with take clip `id`'s `rr` made `fn(rr)` in each of its
    pieces (piecesOf). */
export function withRr(edit, id, fn) {
  const c = E.clipOf(edit, id);
  if (!c?.rr) return edit;
  const ids = new Set(piecesOf(edit, c).map((x) => x.id));
  return {
    ...edit,
    clips: edit.clips.map((x) =>
      ids.has(x.id) && x.rr ? { ...x, rr: fn(x.rr) } : x,
    ),
  };
}

/* Missed lines: a take's words, read as captions are, set against the
   script it was read from (the original's words, a line at each pause of
   LINE_PAUSE, as timedScript lays them out), each line that wasn't said,
   or was said very differently, marked. Any line can be recorded again
   by itself (withLine): a placeholder over it on a lane just over the
   take's, in its slot, the take's sound off under its take
   (keepingLines). */
// A line with less than this share of its words said wasn't said; less
// than this, it was said very differently.
export const LINE_MISSED = 0.25;
export const LINE_DIFFERENT = 0.6;
// A line's slot starts this long before its first word at most, and ends
// this long after its last, half way into the pauses either side.
export const LINE_LEAD = 0.6;
export const LINE_TAIL = 0.8;

/** The lines of words `words` (wordsIn's) as the teleprompter shows them
    (timedScript): [{ k, a, b, text, words }], `k` from 1, `a` when its
    first word starts and `b` when its last ends (timeline seconds). */
export function linesOf(words) {
  const kept = words
    .map((x) => ({ ...x, w: plainWord(x.w) }))
    .filter((x) => x.w && normWord(x.w));
  const out = [];
  for (const [i, x] of kept.entries()) {
    const last = out.at(-1);
    if (last && x.t - kept[i - 1].e < LINE_PAUSE) {
      last.words.push(x);
      last.b = x.e;
    } else out.push({ k: out.length + 1, a: x.t, b: x.e, words: [x] });
  }
  return out.map((l) => ({
    ...l,
    a: r3(l.a),
    b: r3(l.b),
    text: l.words.map((x) => x.w).join(' '),
  }));
}

/** Lines `lines` (linesOf's) as a take said them, its words `said`
    ([[word, start, end]], as captions read them) matched to theirs in
    order (matchWords): each with `hit`, how many of its words were said,
    and `how`: 'missed' (hardly any), 'different' (said very
    differently) or null. */
export function linesSaid(lines, said) {
  const S = (said || []).map((x) => normWord(x[0])).filter(Boolean);
  const O = lines.flatMap((l) =>
    l.words.map((w) => ({ n: normWord(w.w), k: l.k })),
  );
  const hits = new Map();
  for (const [, j] of matchWords(
    S,
    O.map((o) => o.n),
  ))
    hits.set(O[j].k, (hits.get(O[j].k) || 0) + 1);
  return lines.map((l) => {
    const hit = hits.get(l.k) || 0;
    const share = hit / l.words.length;
    return {
      ...l,
      hit,
      how:
        share < LINE_MISSED
          ? 'missed'
          : share < LINE_DIFFERENT
            ? 'different'
            : null,
    };
  });
}

/** Take clip `c`'s lines (linesOf the original's words over its
    stretch), each as its take said them (linesSaid), once its take's
    words are read (captions track `track`); else null. */
export function takeLines(edit, track, c) {
  if (!c?.rr || !c.asset || !track?.words?.[c.asset]) return null;
  return linesSaid(
    linesOf(wordsIn(edit, track, c.rr.a, c.rr.b, c.rr.from)),
    track.words[c.asset],
  );
}

/** Line `i` of `lines` (linesOf's) recorded again: where its take may go,
    [from, to] on the timeline, from LINE_LEAD before its first word (or
    half way into the pause before it) to LINE_TAIL after its last (or
    half way into the pause after), so the lines either side keep their
    ends. */
export function lineSlot(lines, i) {
  const L = lines[i],
    prev = lines[i - 1],
    next = lines[i + 1];
  const p = L.a - Math.min(LINE_LEAD, prev ? (L.a - prev.b) / 2 : LINE_LEAD);
  const q = L.b + Math.min(LINE_TAIL, next ? (next.a - L.b) / 2 : LINE_TAIL);
  return [r3(Math.max(0, p)), r3(q)];
}

/** The lines recorded again over take clip `id` (any of its pieces):
    their clips by line number (each line's first piece). */
export function linesOver(edit, id) {
  const c = E.clipOf(edit, id);
  const by = new Map();
  if (!c) return by;
  const ids = new Set(piecesOf(edit, c).map((x) => x.id));
  for (const x of edit.clips) {
    if (!x.rr?.over || !ids.has(x.rr.over) || !x.rr.line) continue;
    const was = by.get(x.rr.line);
    if (!was || x.at < was.at) by.set(x.rr.line, x);
  }
  return by;
}

// How a take looks, carried to a line recorded again over it.
const LOOK = [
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
  'sd',
];

/** Edit `edit` with line `k` of take clip `id` (linesOf the original's
    words over its stretch, captions track `track`) to record again: a
    placeholder over the line (againItem), looking as the take does, on a
    lane just over the take's (laneAbove), `rr.over` the take, `rr.line`
    the line's number and `rr.slot` where its take goes (lineSlot).
    [edit, its id], or [edit, null] when there's no such line. */
export function withLine(edit, id, k, track) {
  const c = E.clipOf(edit, id);
  if (!c?.rr) return [edit, null];
  const lines = linesOf(wordsIn(edit, track, c.rr.a, c.rr.b, c.rr.from));
  const i = lines.findIndex((l) => l.k === k);
  if (i < 0) return [edit, null];
  const L = lines[i];
  const slot = lineSlot(lines, i);
  const item = againItem(
    c.rec,
    { a: L.a, b: L.b, from: c.rr.from },
    L.words,
    E.frameOf(edit.ratio),
  );
  const name = c.rr.name || 'the clip';
  item.name = `${REC_LABEL[c.rec] || 'Camera'} · ${name} · line ${k}`.slice(
    0,
    60,
  );
  Object.assign(item.rr, {
    name: String(name).slice(0, 60),
    over: c.id,
    line: k,
    slot,
  });
  let [e, lid] = E.addItemAt(edit, item, L.a, null);
  const look = Object.fromEntries(
    LOOK.filter((f) => c[f] != null).map((f) => [f, c[f]]),
  );
  if (c.kind !== 'audio') {
    const [withLane, lane] = laneAbove(
      e,
      c.track,
      c.rec,
      slot[0],
      slot[1] - slot[0],
      new Set([lid]),
    );
    e = withLane;
    look.track = lane;
  }
  return [E.patchClip(e, lid, look), lid];
}

/** The slots of the lines recorded again over take clip `id` that have a
    take: [[from, to]], in order. */
export function hushesOf(edit, id) {
  const out = [];
  for (const x of linesOver(edit, id).values())
    if (x.asset && x.rr.slot) out.push(x.rr.slot);
  return out.sort((a, b) => a[0] - b[0]);
}

/** Clip `c`'s volume keyframes quiet over slots `add` ([[a, b]], timeline
    seconds), fading FADE either side, after those over slots `clear` are
    let go (made as `add` were, before). */
function hushClip(c, clear, add) {
  const near = (t, [a, b]) =>
    t >= a - c.at - FADE - 1e-3 && t <= b - c.at + FADE + 1e-3;
  const left = (c.keys?.vol || []).filter(
    ([t]) => !clear.some((s) => near(t, s)),
  );
  const was = { ...c, keys: { ...(c.keys || {}), vol: left } };
  const v = (t) => r3(valueAt(was, 'vol', t) ?? c.vol ?? 1);
  // Slots near each other quiet as one.
  const spans = [];
  for (const [a, b] of add.slice().sort((x, y) => x[0] - y[0])) {
    const last = spans.at(-1);
    if (last && a <= last[1] + 2 * FADE) last[1] = Math.max(last[1], b);
    else spans.push([a, b]);
  }
  let vol = left;
  const pts = [];
  for (const [a, b] of spans) {
    const la = a - c.at,
      lb = b - c.at;
    if (lb <= 0 || la >= c.dur) continue;
    vol = vol.filter(([t]) => !near(t, [a, b]));
    if (la > 0)
      pts.push([r3(Math.max(0, la - FADE)), v(Math.max(0, la - FADE))]);
    pts.push([r3(Math.max(0, la)), 0], [r3(Math.min(c.dur, lb)), 0]);
    if (lb < c.dur)
      pts.push([r3(Math.min(c.dur, lb + FADE)), v(Math.min(c.dur, lb + FADE))]);
  }
  vol = [...vol, ...pts].sort((x, y) => x[0] - y[0]);
  const keys = { ...(c.keys || {}) };
  if (vol.length) keys.vol = vol;
  else delete keys.vol;
  const out = { ...c, keys };
  if (!Object.keys(keys).length) delete out.keys;
  return out;
}

/** Edit `edit` with take clip `id`'s pieces (a screen's camera's too)
    quiet over slots `add` after letting go of their quiet over `clear`
    (hushClip). */
export function hushed(edit, id, clear, add) {
  const c = E.clipOf(edit, id);
  if (!c || (!clear.length && !add.length)) return edit;
  const cam = camWith(edit, c);
  const ids = new Set(
    [...piecesOf(edit, c), ...(cam ? camPiecesOf(edit, cam) : [])].map(
      (x) => x.id,
    ),
  );
  return {
    ...edit,
    clips: edit.clips.map((x) => (ids.has(x.id) ? hushClip(x, clear, add) : x)),
  };
}

/** Edit `edit` changed by `fn` (a new take in clips `ids`, matched, put
    back in one, a line's take in, a line deleted) with each take's sound
    still off under the lines recorded again over it: let go first, on
    its pieces as they were, and made again after on its pieces as they
    are. `ids`: the takes (or lines: their takes). */
export function keepingLines(edit, ids, fn) {
  const takes = [
    ...new Set(
      ids
        .map((id) => E.clipOf(edit, id))
        .map((c) => c?.rr?.over || c?.id)
        .filter(Boolean),
    ),
  ];
  let e = edit;
  for (const t of takes) e = hushed(e, t, hushesOf(edit, t), []);
  e = fn(e);
  for (const t of takes) e = hushed(e, t, [], hushesOf(e, t));
  return e;
}
