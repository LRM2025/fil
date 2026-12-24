/* Check takes: what a person checks by ear once a row of takes is recorded,
   read from the edit and its captions, free and at once. It finds takes cut off
   mid-sentence by the next part, an old voice still playing at full level under
   the takes, cuts that pop because a take has moved lane, lines ahead of the
   screen, words Studio Sound took out (lostWords.js), and the camera blinking
   off in a gap between two of its takes. The sound check (soundCheck.js) is
   said here too, each take whose sound can't be read, has none or is silent,
   the stretches where nothing is heard, and a camera hidden or off the frame.
   Used by the inspector (TakeCheck.jsx), Export (ExportMenu.jsx) and agents
   (check_takes). */

import * as E from './edit.js';
import {
  fileEnd,
  fileSpan,
  rampKey,
  ramped,
  soundAt,
  timeAt,
} from './speedMap.js';
import { valueAt } from './keys.js';
import { duckOf, roleOf } from './mix.js';
import { normWord, scriptOf, wordMatch } from './prompter.js';
import { LINE_PAUSE, matchWords, saysOwnTake, wordsIn } from './rerecord.js';
import { heardClip } from './captions.js';
import { freezesIn, shortBy } from './takeFrames.js';
import { clipsNear } from './frame.js';
import { nothingHeard, quietSpans } from './quiet.js';
import { rollCut, rollMate } from './slipRoll.js';
import { cameraFindings, soundFindings } from './soundCheck.js';
import { soundOf } from './mix.js';
import { lostSaid } from './recNode.js';

// A cut this close, in seconds, is one cut between two takes.
const CUT_GAP = 0.2;
// The next word this soon after a clip's end, unsaid, is the same breath.
const SAME_BREATH = 0.6;
// A word running this far past a clip's edge is cut (s).
const INTO_WORD = 0.08;
// A clip let run on stops this long after a sentence's last word, and starts
// this long before its first (s).
const WORD_TAIL = 0.12,
  WORD_LEAD = 0.1;
// A take this far from the original's words is out of step (s), by at least
// this many of them.
const OFF_BY = 1,
  ENOUGH_WORDS = 5;
// Two voices at once: at least this much of their words together (s).
const TOGETHER = 0.4;
// Takes this near a part (s) may have said its lines.
const NEXT_TO = 3;
const ENDS = /[.!?…:;]["”’)\]]*$/;
const r2 = (n) => Math.round(n * 100) / 100;

const takesOf = (edit) =>
  edit.clips.filter(
    (c) => (c.rec === 'cam' || c.rec === 'mic') && !c.rr?.over && !c.lifted,
  );
const nameOf = (c) =>
  c.name ||
  (c.rec === 'mic' || c.kind === 'audio' ? 'A voice take' : 'A camera');
const clock = (s) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(t % 60).padStart(2, '0')}`;
};
const wordsOf = (track, c) => track?.words?.[c.asset] || [];
const quote = (w) => `“${String(w).replace(/[.,!?;:…]+$/, '')}”`;

/** The stretch of its file clip `c` plays. */
const windowOf = (c) => [c.in || 0, fileEnd(c)];
// Where on the timeline clip `c` plays file time `s` (at its speed as it
// goes: speedMap.js).
const tlOf = (c, s) => c.at + timeAt(c, s);
/** Whether another clip of `c`'s file plays file time `s` (a take cut into
    pieces carries on there). */
const playedElsewhere = (edit, c, s) =>
  edit.clips.some((o) => {
    if (o.id === c.id || o.asset !== c.asset) return false;
    const [a, b] = windowOf(o);
    return s >= a - 0.02 && s < b;
  });

// A sentence's last word from word `k` of `list` on, and its first back from it:
// words are together unless one ends the sentence or there's a pause.
const sentenceEnd = (list, k) => {
  let e = k;
  while (
    e + 1 < list.length &&
    !ENDS.test(String(list[e][0])) &&
    list[e + 1][1] - list[e][2] < SAME_BREATH + WORD_TAIL
  )
    e++;
  return e;
};
const sentenceStart = (list, k) => {
  let s = k;
  while (
    s > 0 &&
    !ENDS.test(String(list[s - 1][0])) &&
    list[s][1] - list[s - 1][2] < SAME_BREATH + WORD_TAIL
  )
    s--;
  return s;
};
const secs = (n) => `${Math.abs(n).toFixed(1)} s`;
/** What letting clip `c` run on to file time `end` would take: a fix, or why
    not (`why`). */
function runOn(edit, c, list, k) {
  const to = windowOf(c)[1];
  const e = sentenceEnd(list, k);
  const end = Math.min(list[e][2] + WORD_TAIL, list[e + 1]?.[1] ?? Infinity);
  if (E.isScene(c)) return {};
  // (Its words came from the file, but a file may stop in the middle of one.)
  if (c.len > 0 && list[k][2] > c.len + INTO_WORD)
    return { why: 'The recording stops there.' };
  const newEnd = c.len > 0 ? Math.min(end, c.len) : end;
  const dur = r3(timeAt(c, newEnd));
  if (dur <= c.dur + 1e-3) return { why: 'The recording stops there.' };
  const next =
    !E.isFree(edit, c.track, c.at, dur, new Set([c.id])) &&
    edit.clips
      .filter((o) => o.id !== c.id && o.track === c.track && o.at >= c.at)
      .sort((p, q) => p.at - q.at)[0];
  if (next)
    return { why: `${nameOf(next)} is right after it, so it can’t run on.` };
  return {
    fix: {
      kind: 'extend',
      clip: c.id,
      dur,
      label: `Extend it ${secs(timeAt(c, newEnd) - timeAt(c, to))}`,
    },
  };
}
/** What starting clip `c` sooner, from word `k` of `list`'s sentence, would take. */
function startSooner(edit, c, list, k) {
  if (E.isScene(c)) return {};
  const s = sentenceStart(list, k);
  const start = Math.max(0, list[s][1] - WORD_LEAD, list[s - 1]?.[2] ?? 0);
  const by = -timeAt(c, start);
  const at = r3(c.at - by);
  if (by <= 1e-3 || at < 0)
    return {
      why: 'It starts at the very start of the video, so it can’t start sooner.',
    };
  const dur = r3(c.dur + by);
  const before =
    !E.isFree(edit, c.track, at, dur, new Set([c.id])) &&
    edit.clips
      .filter((o) => o.id !== c.id && o.track === c.track && o.at < c.at)
      .sort((p, q) => q.at - p.at)[0];
  if (before)
    return {
      why: `${nameOf(before)} is right before it, so it can’t start sooner.`,
    };
  return {
    fix: {
      kind: 'extend',
      clip: c.id,
      at,
      in: r3(start),
      dur,
      label: `Extend it ${secs(by)}`,
    },
  };
}

function cutOff(edit, c, track, info) {
  const list = wordsOf(track, c);
  if (!list.length || !c.asset) return [];
  const [from, to] = windowOf(c);
  const out = [];
  const at = (s) => tlOf(c, s);
  const again = (f, how) => ({
    ...f,
    ...(how.fix ? { tries: [how.fix] } : {}),
    ...(how.why ? { why: how.why } : {}),
    again: true,
  });
  // (Captions' times can be half a second out: where its measured sound is
  // quiet right at the cut, no word is cut there.)
  const hushed = (s) => quietAt(edit, c, s, info);
  // Its end.
  const lastIn = list.findLastIndex((w) => w[1] < to - INTO_WORD);
  if (
    lastIn >= 0 &&
    !playedElsewhere(edit, c, list[lastIn + 1]?.[1] ?? Infinity)
  ) {
    const w = list[lastIn],
      next = list[lastIn + 1];
    if (w[2] > to + INTO_WORD) {
      if (!hushed(soundAt(c, c.dur)))
        out.push(
          again(
            {
              kind: 'cut',
              side: 'end',
              t: at(to),
              clip: c.id,
              text: `${nameOf(c)} is cut off in the middle of ${quote(w[0])}.`,
            },
            runOn(edit, c, list, lastIn),
          ),
        );
    } else if (next && next[1] - to < SAME_BREATH && !ENDS.test(String(w[0])))
      out.push(
        again(
          {
            kind: 'cut',
            side: 'end',
            t: at(to),
            clip: c.id,
            text: `${nameOf(c)} stops mid-sentence: ${quote(next[0])} is cut off after ${quote(w[0])}.`,
          },
          runOn(edit, c, list, lastIn + 1),
        ),
      );
  }
  // Its start.
  const first = list.findIndex((w) => w[2] > from + INTO_WORD);
  if (first >= 0 && list[first][1] < to) {
    const w = list[first],
      before = list[first - 1];
    if (w[1] < from - INTO_WORD && !playedElsewhere(edit, c, w[1])) {
      if (!hushed(soundAt(c, 0)))
        out.push(
          again(
            {
              kind: 'cut',
              side: 'start',
              t: c.at,
              clip: c.id,
              text: `${nameOf(c)} starts in the middle of ${quote(w[0])}.`,
            },
            startSooner(edit, c, list, first),
          ),
        );
    } else if (
      before &&
      from - before[2] < SAME_BREATH &&
      !ENDS.test(String(before[0])) &&
      !playedElsewhere(edit, c, before[1])
    )
      out.push(
        again(
          {
            kind: 'cut',
            side: 'start',
            t: c.at,
            clip: c.id,
            text: `${nameOf(c)} starts mid-sentence, without ${quote(before[0])}.`,
          },
          startSooner(edit, c, list, first - 1),
        ),
      );
  }
  return out;
}

/* Words clipped at a cut, by the sound: a take's sound still going at its
   cut (as its file was measured: quiet.js), for a moment, is a word's tail
   or its start cut off, which captions, up to half a second out, miss. (0.08 to
   0.27 s of a word is common.) Sound going on longer at a cut is the middle of
   a line, said by captions (cutOff). */
const CLIP_MOST = 0.4,
  // (Speech is held 0.03 s past its edges as it's measured: quiet.js HANG.)
  CLIP_LEAST = 0.04,
  // How far into the quiet a take's run on (s).
  CLIP_ROOM = 0.04;
// Clip `c`'s file's quiet record, or undefined.
const recOf = (c, info) => (info?.quietNow || info?.quiet)?.(c.asset);
/** Whether clip `c`'s sound is quiet at file time `s` (a moment either
    side), as its file was measured; false when it isn't known. */
function quietAt(edit, c, s, info) {
  const rec = recOf(c, info);
  if (rec === undefined || !heardClip(edit, c)) return false;
  if (rec === null || nothingHeard(rec)) return true;
  return quietSpans(rec).some(([a, b]) => a <= s - 0.05 && b >= s + 0.05);
}
function soundCuts(edit, c, info) {
  if (!c.asset || ramped(c) || !heardClip(edit, c)) return [];
  const rec = recOf(c, info);
  if (!rec || nothingHeard(rec)) return [];
  const spans = quietSpans(rec);
  const sp = E.speedOf(c);
  const out = [];
  const name = nameOf(c);
  // Its end: the sound going on past it, then quiet.
  const se = soundAt(c, c.dur);
  if (
    !playedElsewhere(edit, c, fileEnd(c) + 0.01) &&
    !spans.some(([a, b]) => a <= se + QUIET_TOL && b >= se - QUIET_TOL)
  ) {
    const q = spans.find(([a]) => a > se);
    const by = q ? q[0] - se : Infinity;
    if (by >= CLIP_LEAST && by <= CLIP_MOST) {
      const t = r3(E.endOf(c) + (Math.min(q[1], q[0] + CLIP_ROOM) - se) / sp);
      const roll = rollInto(
        edit,
        c,
        'end',
        E.endOf(c) + (q[0] - se) / sp,
        t,
        info,
      );
      out.push({
        kind: 'cut',
        side: 'end',
        t: E.endOf(c),
        clip: c.id,
        text: `${name} cuts off its last word: its sound runs ${by.toFixed(2)} s past the cut.`,
        tries: [
          {
            kind: 'trim',
            clip: c.id,
            side: 'end',
            t,
            label: `Extend it ${(t - E.endOf(c)).toFixed(2)} s`,
          },
          ...roll,
        ],
        again: true,
      });
    }
  }
  // Its start: the sound already going, quiet before.
  const ss = soundAt(c, 0);
  if (
    !playedElsewhere(edit, c, (c.in || 0) - 0.02) &&
    !spans.some(([a, b]) => a <= ss + QUIET_TOL && b >= ss - QUIET_TOL)
  ) {
    const q = spans.findLast(([, b]) => b < ss);
    const by = q ? ss - q[1] : Infinity;
    if (by >= CLIP_LEAST && by <= CLIP_MOST) {
      const t = r3(c.at - (ss - Math.max(q[0], q[1] - CLIP_ROOM)) / sp);
      const roll = rollInto(edit, c, 'start', c.at - (ss - q[1]) / sp, t, info);
      out.push({
        kind: 'cut',
        side: 'start',
        t: c.at,
        clip: c.id,
        text: `${name} cuts into its first word: its sound starts ${by.toFixed(2)} s before the cut.`,
        tries: [
          {
            kind: 'trim',
            clip: c.id,
            side: 'start',
            t,
            label: `Extend it ${(c.at - t).toFixed(2)} s`,
          },
          ...roll,
        ],
        again: true,
      });
    }
  }
  return out;
}
/** When take `c`'s word is clipped at its `side` and another take meets it
    there on its lane (so `c` can't simply run on): the cut between them moved
    to let the word in, as far as `want` (at least to `need`), only while the
    other take is quiet over what it gives up, as its sound was measured. A
    press `{ kind: 'roll', clip, with, by }` (slipRoll.js rollCut on `clip`,
    the take after the cut), or none. */
function rollInto(edit, c, side, need, want, info) {
  const meet = 1.5 / (edit.fps || 30);
  const o = edit.clips.find(
    (x) =>
      x.id !== c.id &&
      x.track === c.track &&
      x.rec &&
      x.asset &&
      Math.abs(side === 'end' ? x.at - E.endOf(c) : E.endOf(x) - c.at) < meet,
  );
  if (!o || ramped(o) || E.trackOf(edit, c.track)?.lock) return [];
  const [a, b] = side === 'end' ? [c, o] : [o, c];
  if (rollMate(edit, b.id)?.id !== a.id) return [];
  const cut = b.at;
  let t;
  if (side === 'end') {
    // The take after starts later: quiet from its start as far as `t`.
    const s = soundAt(o, 0);
    const q = quietFrom(edit, o, s, 1, info);
    if (q === undefined) return [];
    const most = o.at + (q - s) / E.speedOf(o) - 0.01;
    if (most < need - 1e-3) return [];
    t = Math.min(want, most);
  } else {
    // The take before ends sooner: quiet back from its end to `t`.
    const s = soundAt(o, o.dur);
    const q = quietFrom(edit, o, s, -1, info);
    if (q === undefined) return [];
    const least = E.endOf(o) - (s - q) / E.speedOf(o) + 0.01;
    if (least > need + 1e-3) return [];
    t = Math.max(want, least);
  }
  const by = r3(t - cut);
  if (Math.abs(by) < 0.01) return [];
  return [
    {
      kind: 'roll',
      clip: b.id,
      with: a.id,
      by,
      label: `Move the cut ${Math.abs(by).toFixed(2)} s ${by > 0 ? 'later' : 'earlier'}`,
    },
  ];
}
/** Each take's cuts: by captions (cutOff), and by its sound where they
    say nothing of that side (soundCuts). */
function cutsOf(edit, track, info) {
  const out = [];
  for (const c of takesOf(edit).filter((x) => x.asset)) {
    const said = cutOff(edit, c, track, info);
    const sides = new Set(said.map((f) => f.side));
    out.push(
      ...said,
      ...soundCuts(edit, c, info).filter((f) => !sides.has(f.side)),
    );
  }
  return out;
}

const heardAt = (c, t) => {
  if (c.keys?.vol?.length) return (valueAt(c, 'vol', t - c.at) ?? 1) > 0.05;
  return (c.vol ?? 1) > 0.05;
};
/** Timeline stretches [a, b] of what clip `c` says, by captions. */
function saidBy(c, track) {
  const [from, to] = windowOf(c);
  return wordsOf(track, c)
    .filter((w) => w[1] < to && w[2] > from)
    .map((w) => [tlOf(c, Math.max(w[1], from)), tlOf(c, Math.min(w[2], to))]);
}

/** Voices heard over each take that aren't that take: a stray one doubles
    it, because a take only silences what it records again. */
function twoVoices(edit, track, info) {
  const takes = takesOf(edit).filter((c) => c.asset && heardClip(edit, c));
  const ids = new Set(takes.map((c) => c.id));
  const out = [];
  const others = edit.clips.filter((c) => {
    if (
      !c.asset ||
      !heardClip(edit, c) ||
      (c.kind !== 'audio' && c.kind !== 'video')
    )
      return false;
    const role = roleOf(c, info);
    return role !== 'music' && role !== 'effect' && duckOf(c, role) == null;
  });
  const seen = new Set();
  for (const o of others) {
    const saysO = saidBy(o, track);
    // (With no captions only a recording is known to be someone speaking.)
    if (!saysO.length && !o.rec) continue;
    for (const c of takes) {
      if (
        c.id === o.id ||
        c.asset === o.asset ||
        E.endOf(c) <= o.at ||
        c.at >= E.endOf(o)
      )
        continue;
      // A screen and the camera made with it are one take.
      if (o.rec === 'screen' && Math.abs(o.at - c.at) < 0.05) continue;
      // Both are takes of one lane's row, one only just past the other: a cut.
      const lap = Math.min(E.endOf(c), E.endOf(o)) - Math.max(c.at, o.at);
      if (ids.has(o.id) && lap <= CUT_GAP) continue;
      const saysC = saidBy(c, track);
      let together = 0,
        a = Infinity,
        b = -Infinity;
      if (saysO.length && saysC.length) {
        for (const [p, q] of saysO)
          for (const [r, s] of saysC) {
            const x = Math.max(p, r),
              y = Math.min(q, s);
            if (y > x && heardAt(o, (x + y) / 2)) {
              together += y - x;
              a = Math.min(a, x);
              b = Math.max(b, y);
            }
          }
      } else {
        const x = Math.max(c.at, o.at),
          y = Math.min(E.endOf(c), E.endOf(o));
        if (heardAt(o, (x + y) / 2) && y - x > 1) {
          together = y - x;
          a = x;
          b = y;
        }
      }
      if (together < TOGETHER) continue;
      const key = `${o.id}:${c.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        kind: 'voices',
        t: a,
        to: b,
        clip: o.id,
        with: c.id,
        text: `${nameOf(o)} is still heard under ${nameOf(c)} from ${clock(a)} to ${clock(b)}: two voices at once.`,
        fix: {
          kind: 'quiet',
          clip: o.id,
          from: r2(Math.max(o.at, c.at)),
          to: r2(Math.min(E.endOf(o), E.endOf(c))),
          label: 'Turn it off here',
        },
      });
    }
  }
  return out;
}

/** Cuts between cameras on different lanes: only a cut on one lane glides or
    dissolves (edit.js carriesOf). */
function popping(edit) {
  const cams = edit.clips
    .filter((c) => c.rec === 'cam' && !c.rr?.over && !c.mute && !c.lifted)
    .sort((p, q) => p.at - q.at);
  const out = [];
  for (let k = 1; k < cams.length; k++) {
    const a = cams[k - 1],
      b = cams[k];
    if (a.track === b.track || Math.abs(b.at - E.endOf(a)) > CUT_GAP) continue;
    // Beside a third on the first's lane it can't simply join it.
    const trimmed = Math.min(E.endOf(a), b.at);
    const lane = E.isFree(
      {
        ...edit,
        clips: edit.clips.map((c) =>
          c.id === a.id ? { ...c, dur: trimmed - c.at } : c,
        ),
      },
      a.track,
      b.at,
      b.dur,
      new Set([b.id]),
    );
    out.push({
      kind: 'pop',
      t: b.at,
      clip: b.id,
      text: `The cut at ${clock(b.at)} can’t glide: ${nameOf(b)} is on a lane of its own.`,
      ...(lane && !E.trackOf(edit, a.track)?.lock
        ? {
            fix: {
              kind: 'lane',
              from: a.id,
              clip: b.id,
              label: 'Move it back',
            },
          }
        : {}),
    });
  }
  return out;
}

/** Takes whose words run ahead of or behind what they record again. */
function outOfStep(edit, track) {
  const out = [];
  for (const c of takesOf(edit)) {
    if (!c.asset || !c.rr?.from?.length || c.rr.matched || saysOwnTake(c.rr))
      continue;
    const said = wordsOf(track, c);
    if (!said.length) continue;
    const [from, to] = windowOf(c);
    const sp = E.speedOf(c);
    // What its words line up with, kept while nothing about them changes.
    const sources = c.rr.from
      .map((x) => (typeof x === 'string' ? E.clipOf(edit, x) : x))
      .filter(Boolean);
    const key = [
      'step',
      c.asset,
      from,
      to,
      sp,
      rampKey(c),
      c.rr.a,
      c.rr.b,
      sources
        .map(
          (o) => `${o.asset} ${o.at} ${o.in} ${o.dur} ${o.speed} ${rampKey(o)}`,
        )
        .join(),
    ].join('|');
    const memo = memoOf(track);
    if (!memo.has(key)) {
      const orig = wordsIn(edit, track, c.rr.a, c.rr.b, c.rr.from);
      const mine = said.filter((w) => w[1] >= from && w[1] < to);
      const pairs =
        orig.length < ENOUGH_WORDS
          ? []
          : matchWords(
              mine.map((w) => normWord(String(w[0]))),
              orig.map((x) => normWord(x.w)),
            );
      // Each pair's take word (seconds into the clip) and the original's (on the timeline).
      memo.set(
        key,
        pairs.map(([i, j]) => [timeAt(c, mine[i][1]), orig[j].t]),
      );
    }
    const pairs = memo.get(key);
    if (pairs.length < ENOUGH_WORDS) continue;
    const offs = pairs.map(([m, o]) => c.at + m - o).sort((p, q) => p - q);
    const off = offs[Math.floor(offs.length / 2)];
    if (Math.abs(off) < OFF_BY) continue;
    // Sliding its file along inside the clip leaves everything else where it
    // is; if that can't be, the clip moves (its own lane free).
    const label = `Line it up, ${secs(off)} ${off > 0 ? 'earlier' : 'later'}`;
    // (As long as every word it plays still plays; a ramped one only moves:
    // its file slid under its curve would land each word differently.)
    const by = off * sp;
    const slips =
      !ramped(c) &&
      !said.some(
        (w) =>
          w[1] < to &&
          w[2] > from &&
          (w[1] < from + by - INTO_WORD || w[2] > to + by + INTO_WORD),
      );
    const tries = [
      ...(slips ? [{ kind: 'slip', clip: c.id, by: r3(by), label }] : []),
      { kind: 'move', clip: c.id, by: r3(-off), label },
    ];
    out.push({
      kind: 'step',
      t: c.at,
      clip: c.id,
      text: `${nameOf(c)} runs ${secs(off)} ${off < 0 ? 'ahead of' : 'behind'} the original’s words.`,
      tries,
      why: 'There’s no room to line it up.',
      again: true,
    });
  }
  return out;
}

/* Lines a take leaves out of what it was reading. A wrong "you missed a line"
   is worse than a miss, and real takes wander: ad libs, ums, a sentence said
   before the one above it, a word misheard by captions, a line put another
   way. So a line is left out only if all of this holds: the take follows its
   script on the whole; hardly any of the line's words are among those it
   matched in order; they aren't among its other words either, in any order
   (said elsewhere); and nothing much is said where it would be (said some
   other way). */
const LINE_WORDS = 4,
  LINE_CONTENT = 3;
// The take says this much of its script's words, or nothing can be told.
const FOLLOWS = 0.4;
// Of a line's content words: this share matched in order, this share among the
// take's other words, or this share among those of a take beside it (they've
// all their own words too), and it was said.
const IN_ORDER = 0.3,
  ELSEWHERE = 0.3,
  BESIDE = 0.6;
// Words said where it would be, as a share of it: said some other way.
const SAID_THERE = 0.4;
const ALIGN_MOST = 4e6;
const SMALL = new Set(
  'a an the and or but so of to in on at for with that this these those it its is are was were be been being i you we they he she my your our their me us as if then than from by not no do does did doing have has had will would can could should just about up out what which who how when where there here im ill ive id youre youll weve were thats lets dont really very also too like get got go going one 1'.split(
    ' ',
  ),
);
const FILLER = new Set([
  'um',
  'uh',
  'erm',
  'er',
  'hmm',
  'mm',
  'uhm',
  'ah',
  'eh',
]);
const content = (list) => list.filter((n) => !SMALL.has(n));

/** Script words `words` ([{ w, t?, e? }] in the order they're read, `end`: a
    line ends after it) as the lines checked: at each sentence's end and each
    pause of LINE_PAUSE. [{ text, n: [normWord…], a, b, whole }]; the first and
    last, when `open` says the script goes on past them, aren't `whole`. */
export function scriptLines(
  words,
  { openStart = false, openEnd = false } = {},
) {
  const out = [];
  let cur = null;
  words.forEach((x, i) => {
    const n = normWord(x.w);
    if (!n) return;
    const prev = words[i - 1];
    if (
      cur &&
      prev &&
      prev.e != null &&
      x.t != null &&
      x.t - prev.e >= LINE_PAUSE
    ) {
      out.push(cur);
      cur = null;
    }
    if (!cur) cur = { text: '', n: [], a: x.t ?? null, b: null, whole: true };
    cur.text += (cur.text ? ' ' : '') + x.w;
    cur.n.push(n);
    cur.b = x.e ?? null;
    if (x.end || ENDS.test(String(x.w))) {
      out.push(cur);
      cur = null;
    }
  });
  if (cur) {
    if (openEnd) cur.whole = false;
    out.push(cur);
  }
  if (openStart && out[0]) out[0].whole = false;
  return out;
}
/** Teleprompter script `text` as scriptLines reads it, its marks left out. */
export function linesOfText(text) {
  const { lines } = scriptOf(text);
  const words = lines.flatMap((l) => {
    const said = l.kind === 'p' ? l.parts.filter((p) => p.i >= 0) : [];
    return said.map((p, k) => ({ w: p.t, end: k === said.length - 1 }));
  });
  return scriptLines(words);
}

/** Of `lines` (scriptLines'), the runs the words `said` ([word…] as captions
    read them, in order) leave out: [[line, …]…], each with `after`, the index in
    `said` of the last word before it (-1 for none). `others`: words said by
    takes next to it, which may have said them. */
export function leftOut(lines, said, others = []) {
  const take = [];
  said.forEach((w, i) => {
    const n = normWord(w);
    if (n && !FILLER.has(n)) take.push({ n, i });
  });
  const script = lines.flatMap((l, k) => l.n.map((n) => ({ n, k })));
  // (An hour's take as one part is too much to line up here.)
  if (
    !take.length ||
    !script.length ||
    take.length * script.length > ALIGN_MOST
  )
    return [];
  const pairs = matchWords(
    take.map((x) => x.n),
    script.map((x) => x.n),
  );
  if (pairs.length / script.length < FOLLOWS) return [];
  const used = new Set(pairs.map(([i]) => i));
  const hits = lines.map(() => new Set());
  // Where in the take each script word went.
  const toTake = new Map(pairs.map(([i, j]) => [j, i]));
  for (const [, j] of pairs) hits[script[j].k].add(script[j].n);
  const rest = take.filter((_, i) => !used.has(i)).map((x) => x.n);
  const near = others.map(normWord).filter((n) => n && !FILLER.has(n));
  const found = (word, list) => list.some((h) => wordMatch(h, word) > 0);
  // The first script word of each line, for walking it.
  const firstOf = [];
  script.forEach((x, j) => {
    if (firstOf[x.k] == null) firstOf[x.k] = j;
  });
  const gone = lines.map((l, k) => {
    if (!l.whole || l.n.length < LINE_WORDS) return false;
    const c = [...new Set(content(l.n))];
    if (c.length < LINE_CONTENT) return false;
    if (c.filter((w) => hits[k].has(w)).length / c.length >= IN_ORDER)
      return false;
    // Among what else it said, or what a take beside it said.
    if (c.filter((w) => found(w, rest)).length / c.length >= ELSEWHERE)
      return false;
    if (
      near.length &&
      c.filter((w) => found(w, near)).length / c.length >= BESIDE
    )
      return false;
    return true;
  });
  // Nothing much said where they'd be: the take goes straight past them.
  const runs = [];
  for (let k = 0; k < lines.length; k++) {
    if (!gone[k]) continue;
    let e = k;
    while (e + 1 < lines.length && gone[e + 1]) e++;
    const run = lines.slice(k, e + 1);
    // The last word it matched before them, and the first after.
    let before = -1,
      after = take.length;
    for (let j = firstOf[k] - 1; j >= 0; j--)
      if (toTake.has(j)) {
        before = toTake.get(j);
        break;
      }
    for (let j = firstOf[e + 1] ?? script.length; j < script.length; j++)
      if (toTake.has(j)) {
        after = toTake.get(j);
        break;
      }
    const there = after - before - 1;
    const len = run.reduce((n, l) => n + l.n.length, 0);
    if (there / len < SAID_THERE)
      runs.push(
        Object.assign(run, { after: before >= 0 ? take[before].i : -1 }),
      );
    k = e;
  }
  return runs;
}

// What's found for each take's words, kept while its captions are the same: the
// check runs again with every change while it's open.
const memos = new WeakMap();
const memoOf = (track) => {
  if (!memos.has(track)) memos.set(track, new Map());
  return memos.get(track);
};
const short = (text, most = 64) => {
  const t = String(text).replace(/\s+/g, ' ').trim();
  return t.length <= most ? t : `${t.slice(0, most).replace(/\s+\S*$/, '')}…`;
};
/** Lines takes leave out of their scripts: what they record again (`rr`), or
    the teleprompter script of the recording they came from (`info.script(c)`).
    With no script known, nothing's said. */
function missedLines(edit, track, info) {
  const out = [];
  const seen = new Set();
  const takes = takesOf(edit).filter((c) => c.asset && heardClip(edit, c));
  for (const c of takes) {
    const said = wordsOf(track, c);
    if (!said.length) continue;
    const key = c.rr ? `${c.asset} ${c.rr.a} ${c.rr.b}` : c.asset;
    if (seen.has(key)) continue;
    seen.add(key);
    // What plays beside it: another take of about the same stretch or next to
    // it, and a line recorded again over it.
    const from = windowOf(c)[0];
    const a = c.rr?.a ?? c.at,
      b = c.rr?.b ?? E.endOf(c);
    const beside = takes.filter(
      (o) =>
        o.asset !== c.asset && o.at < b + NEXT_TO && E.endOf(o) > a - NEXT_TO,
    );
    const over = edit.clips.filter(
      (o) => o.rr?.over && o.at < b && E.endOf(o) > a,
    );
    const text = c.rr?.from?.length ? null : info?.script?.(c);
    if (!c.rr?.from?.length && !text) continue;
    const sourced =
      c.rr?.from
        ?.map((x) => (typeof x === 'string' ? E.clipOf(edit, x) : x))
        .filter(Boolean) || [];
    const key2 = [
      c.asset,
      a,
      b,
      rampKey(c),
      text ||
        sourced
          .map((o) => `${o.asset} ${o.at} ${o.in} ${o.speed} ${rampKey(o)}`)
          .join(),
      beside.map((o) => o.asset).join(),
      over.map((o) => `${o.at} ${o.dur}`).join(),
    ].join('|');
    const memo = memoOf(track);
    if (!memo.has(key2)) {
      let lines = null;
      if (text) lines = linesOfText(text);
      else {
        const words = wordsIn(edit, track, c.rr.a, c.rr.b, c.rr.from);
        // A part can start or end inside a sentence: that isn't a line of its own.
        const before = wordsIn(edit, track, c.rr.a - 6, c.rr.a, c.rr.from).at(
          -1,
        );
        lines = scriptLines(words, {
          openStart: !!before && !ENDS.test(before.w),
          openEnd: true,
        });
      }
      const kept = lines.filter(
        (l) =>
          l.a == null ||
          !over.some(
            (o) =>
              Math.min(E.endOf(o), l.b) - Math.max(o.at, l.a) > (l.b - l.a) / 2,
          ),
      );
      memo.set(
        key2,
        kept.length
          ? leftOut(
              kept,
              said.map((w) => w[0]),
              beside.flatMap((o) => wordsOf(track, o).map((w) => w[0])),
            )
          : [],
      );
    }
    for (const run of memo.get(key2)) {
      // Where the take goes past it.
      const w = run.after >= 0 ? said[run.after] : null;
      const t = w ? Math.min(E.endOf(c), Math.max(c.at, tlOf(c, w[2]))) : c.at;
      const first = run[0];
      const clip = piecesAt(edit, c, w ? w[2] : from) || c;
      out.push({
        kind: 'line',
        t: r2(t),
        clip: clip.id,
        text:
          run.length > 1
            ? `${nameOf(c)} leaves out ${run.length} lines, from ${quote(short(first.text))}.`
            : `${nameOf(c)} leaves out ${quote(short(first.text))}.`,
        ...(c.rr && first.a != null
          ? {
              fix: {
                kind: 'line',
                clip: c.id,
                at: first.a,
                label: 'Record this line',
              },
            }
          : { again: true }),
      });
    }
  }
  return out;
}
// The clip of a take cut in pieces that plays file time `s`.
const piecesAt = (edit, c, s) =>
  edit.clips.find(
    (o) =>
      o.asset === c.asset &&
      s >= windowOf(o)[0] - 0.02 &&
      s <= windowOf(o)[1] + 0.02,
  );

/** Freezes baked into camera takes and pictures that stop before their sound,
    in the part of them that's kept, as their files' indexes say
    (`info.frames(asset)`, once it's been read: takeFrames.js). Nothing can be
    done about either for free but to record it again. */
function frozen(edit, info) {
  if (!info?.frames) return [];
  const byFile = new Map();
  const out = [];
  const shown = new Set();
  for (const c of takesOf(edit)) {
    if (c.rec !== 'cam' || !c.asset || E.trackOf(edit, c.track)?.hide) continue;
    const f = info.frames(c.asset);
    if (!f) continue;
    const [from, to] = windowOf(c);
    // Its picture ending, where the clip plays on past that.
    const by = shortBy(f);
    if (by && to > f.picture + 0.05 && !shown.has(c.asset)) {
      shown.add(c.asset);
      out.push({
        kind: 'short',
        t: Math.max(c.at, tlOf(c, f.picture)),
        clip: c.id,
        text: `${nameOf(c)}’s picture stops ${secs(by)} before its sound.`,
        again: true,
      });
    }
    for (const [s, d] of freezesIn(f, from, to)) {
      const t = c.at + Math.max(0, timeAt(c, s));
      const was = byFile.get(c.asset);
      if (!was) byFile.set(c.asset, { c, t, most: d, n: 1 });
      else {
        was.n++;
        was.most = Math.max(was.most, d);
        if (t < was.t) Object.assign(was, { c, t });
      }
    }
  }
  for (const { c, t, most, n } of byFile.values())
    out.push({
      kind: 'freeze',
      t,
      clip: c.id,
      text:
        n > 1
          ? `${nameOf(c)}’s picture freezes ${n} times, for up to ${secs(most)}.`
          : `${nameOf(c)}’s picture freezes for ${secs(most)}.`,
      again: true,
    });
  return out;
}

function lost(edit) {
  const seen = new Set();
  const out = [];
  // (A recording node's take goes in as a clip with no `rec`, Studio Sound on.)
  for (const c of edit.clips) {
    const k = c.clean;
    if (!k?.back?.length || k.off || seen.has(c.asset)) continue;
    seen.add(c.asset);
    const [from, to] = windowOf(c);
    const said = k.back.filter(([p, q]) => q > from && p < to);
    if (!said.length) continue;
    const words = said.map(lostSaid).join(', ');
    out.push({
      kind: 'lost',
      t: tlOf(c, Math.max(said[0][0], from)),
      clip: c.id,
      text: k.noBack
        ? `Studio Sound took out ${words} in ${nameOf(c)}, and you’ve left ${said.length === 1 ? 'it' : 'them'} out.`
        : `Studio Sound took out ${words} in ${nameOf(c)}. ${said.length === 1 ? 'It plays' : 'They play'} from your recording; have a listen.`,
    });
  }
  return out;
}

/* The camera blinking off: a gap this short (s) between two camera takes is
   the camera going blank for a moment, not a cut away from it. (0.13 s and 0.63
   s have both happened.) */
const BLINK = 1;
// Quiet in a file's measured sound (quiet.js) as far as this (s).
const QUIET_TOL = 0.02;
/** How far clip `c`'s sound stays quiet in its file from file time `s`, on
    (`dir` 1) or back (-1), as its file's sound was measured (quiet.js): `s`
    if it isn't quiet there, ±Infinity if nothing of it is heard, undefined
    while it isn't measured. */
function quietFrom(edit, c, s, dir, info) {
  const most = dir > 0 ? Infinity : -Infinity;
  if (!heardClip(edit, c)) return most;
  const rec = (info?.quietNow || info?.quiet)?.(c.asset);
  if (rec === undefined) return undefined;
  if (rec === null || nothingHeard(rec)) return most;
  let far = s;
  for (const [a, b] of quietSpans(rec))
    if (a <= s + QUIET_TOL && b >= s - QUIET_TOL)
      far = dir > 0 ? Math.max(far, b) : Math.min(far, a);
  return far;
}
/** The files whose measured sound the check reads: each heard take's (a
    word clipped at a cut: soundCuts) and those beside a camera's blink (can
    it be closed: blinks). For the inspector to measure while it's open. */
export function soundFiles(edit, has) {
  const takes = takesOf(edit).filter(
    (c) => c.asset && !ramped(c) && heardClip(edit, c),
  );
  // (And the sound each take is heard from, its Studio Sound's: the sound
  // check's, soundCheck.js.)
  const heard = takesOf(edit)
    .filter((c) => c.asset && heardClip(edit, c))
    .map((c) => soundOf(c, has));
  return [
    ...new Set([
      ...[...takes, ...gapsOf(edit).flatMap(({ A, B }) => [A, B])]
        .filter((c) => heardClip(edit, c))
        .map((c) => c.asset),
      ...heard,
    ]),
  ];
}
// Where the cameras show (frame.js: on lanes shown, held through their
// transitions), and the short gaps between: `{ A, B, a, b }`, `A` the take
// before the gap (`a` to `b`), `B` the one after. Kept for each edit (the
// inspector draws again with the playhead).
const gapsKept = new WeakMap();
function gapsOf(edit) {
  if (!gapsKept.has(edit)) gapsKept.set(edit, findGaps(edit));
  return gapsKept.get(edit);
}
function findGaps(edit) {
  if (edit.clips.filter((c) => c.rec === 'cam').length < 2) return [];
  const all = clipsNear(edit, 0, E.lengthOf(edit));
  const cams = all
    .filter((n) => n.c.rec === 'cam' && n.c.kind === 'video')
    .sort((p, q) => p.from - q.from);
  const half = 0.5 / (edit.fps || 30);
  const lane = new Map(edit.tracks.map((t, i) => [t.id, i]));
  const out = [];
  let last = null;
  for (const n of cams) {
    if (last && n.from - last.to > half && n.from - last.to <= BLINK + 1e-6) {
      const A = last.c,
        B = n.c,
        a = last.to,
        b = n.from;
      // Both recorded (one still to record is left out of an export), each
      // a take of its own, not faded out and in on purpose.
      const ok =
        A.asset &&
        B.asset &&
        !A.lifted &&
        !B.lifted &&
        !A.rr?.over &&
        !B.rr?.over &&
        !(A.fadeOut > 0) &&
        !(B.fadeIn > 0);
      // Nor hidden under something filling the frame on a lane above both.
      const top = Math.min(lane.get(A.track) ?? 0, lane.get(B.track) ?? 0);
      const under = all.some(
        ({ c, from, to }) =>
          c.rec !== 'cam' &&
          (c.kind === 'video' || c.kind === 'image') &&
          E.isScene(c) &&
          !c.html &&
          (lane.get(c.track) ?? Infinity) < top &&
          from <= a + half &&
          to >= b - half,
      );
      if (ok && !under) out.push({ A, B, a, b });
    }
    if (!last || n.to > last.to) last = n;
  }
  return out;
}
/** Short gaps between camera takes, each with what closes it: the take
    before run on into it, the one after started sooner, or both, only into
    its own silence (as its sound was measured, never by captions) and as far
    as its file goes. */
function blinks(edit, info) {
  const out = [];
  for (const { A, B, a, b } of gapsOf(edit)) {
    const g = b - a;
    const who =
      A.name && B.name
        ? A.name === B.name
          ? `two pieces of ${A.name}`
          : `${A.name} and ${B.name}`
        : 'two takes';
    const f = {
      kind: 'blink',
      t: r2(a),
      to: r2(b),
      clip: A.id,
      with: B.id,
      text: `The camera blinks off for ${g.toFixed(2)} s between ${who}.`,
    };
    // (A ramped take's file doesn't run on evenly: closed by hand.)
    if (ramped(A) || ramped(B)) {
      out.push({
        ...f,
        why: 'Its speed changes there, so drag a take’s edge over it.',
      });
      continue;
    }
    // How far the take before can run on, and the one after start sooner:
    // by its file, its lane and its sound.
    const spA = E.speedOf(A),
      spB = E.speedOf(B);
    const sA = soundAt(A, A.dur),
      sB = soundAt(B, 0);
    const qA = quietFrom(edit, A, sA, 1, info),
      qB = quietFrom(edit, B, sB, -1, info);
    const fileA =
      A.len > 0 ? E.endOf(A) + (A.len - fileEnd(A)) / spA : Infinity;
    const fileB = B.at - (B.in || 0) / spB;
    const lockA = E.trackOf(edit, A.track)?.lock,
      lockB = E.trackOf(edit, B.track)?.lock;
    const soundA = qA === undefined ? a : E.endOf(A) + (qA - sA) / spA,
      soundB = qB === undefined ? b : B.at - (sB - qB) / spB;
    const toA = lockA ? a : Math.min(b, fileA, soundA, E.roomOf(edit, A.id)[1]);
    const toB = lockB ? b : Math.max(a, fileB, soundB, E.roomOf(edit, B.id)[0]);
    const tries = [];
    if (toA >= b - 1e-3)
      tries.push({
        kind: 'close',
        clip: A.id,
        with: B.id,
        end: r3(b),
        label: 'Extend the take before',
      });
    if (toB <= a + 1e-3)
      tries.push({
        kind: 'close',
        clip: A.id,
        with: B.id,
        start: r3(a),
        label: 'Extend the take after',
      });
    if (!tries.length && toA >= toB - 1e-3) {
      const m = r3((Math.max(a, toB) + Math.min(b, toA)) / 2);
      tries.push({
        kind: 'close',
        clip: A.id,
        with: B.id,
        end: m,
        start: m,
        label: 'Extend both takes',
      });
    }
    // (While a sound's being measured nothing's said: the press comes.)
    const waiting = qA === undefined || qB === undefined;
    const said = soundA < Math.min(fileA, b) && soundB > Math.max(fileB, a);
    const why = waiting
      ? null
      : lockA && lockB
        ? 'Its lanes are locked.'
        : said
          ? 'Neither take is quiet all the way across it, so running one on would add words: drag one over it, or record the line again.'
          : 'Neither take has more of its recording there to run on.';
    out.push({ ...f, tries, ...(why && !tries.length ? { why } : {}) });
  }
  return out;
}

const findAll = (edit, track, info) => [
  ...cutsOf(edit, track, info),
  ...twoVoices(edit, track, info),
  ...popping(edit),
  ...outOfStep(edit, track),
  ...missedLines(edit, track, info),
  ...frozen(edit, info),
  ...lost(edit),
  ...blinks(edit, info),
];
// A finding, wherever what it's about has moved to since.
const keyOf = (f) =>
  `${f.kind}:${f.clip}:${f.side || f.with || (f.kind === 'line' ? f.text : '')}`;
/** Finding `f`'s key: the same while what it's about is (edit_video's fix). */
export const findingKey = (f) => keyOf(f);
/** Whether finding `f` has a press that can be made for the person: not
    recording again, which only they can do. */
export const pressable = (f) =>
  !!f.fix && f.fix.kind !== 'again' && f.fix.kind !== 'line';
// Presses tried at most in a check (it runs again with every change while it's
// open): past these, a finding has no press.
const TRIES_MOST = 40;
const NEAR = 15,
  NEAR_MOST = 300;
/** Each of `found`'s presses tried on the whole edit: a press is offered only
    if its finding goes and nothing new comes of it. One that can't be says why,
    with Record it again. */
function settle(found, edit, track, info) {
  const had = new Set(found.map(keyOf));
  let left = TRIES_MOST;
  const safe = (f, fix) => {
    if (fix.kind === 'again' || fix.kind === 'line') return true;
    if (left-- <= 0) return false;
    const next = fixFinding(edit, fix);
    if (next === edit) return false;
    // (What's around it: a press reaches no further.)
    const c = E.clipOf(next, fix.clip);
    const long = !c || c.dur > NEAR_MOST;
    const a = (long ? f.t : Math.min(f.t, c.at)) - NEAR,
      b =
        (long ? f.t + (fix.to ? fix.to - f.t : 0) : Math.max(f.t, E.endOf(c))) +
        NEAR;
    const after = findAll(
      { ...next, clips: next.clips.filter((o) => o.at < b && E.endOf(o) > a) },
      track,
      info,
    );
    // (A gap closed between cameras on two lanes is a cut that can't glide,
    // said on its own with its own press.)
    return !after.some(
      (x) =>
        keyOf(x) === keyOf(f) ||
        (!had.has(keyOf(x)) && !(fix.kind === 'close' && x.kind === 'pop')),
    );
  };
  return found.map(({ tries = [], why, again, fix, ...f }) => {
    const good = [...(fix ? [fix] : []), ...tries].find((x) => safe(f, x));
    if (good) return { ...f, fix: good };
    const said =
      tries.length && !why
        ? 'That would get in the way of what’s around it.'
        : why;
    return {
      ...f,
      ...(said ? { text: `${f.text} ${said}` } : {}),
      ...(again
        ? { fix: { kind: 'again', clip: f.clip, label: 'Record it again' } }
        : {}),
    };
  });
}

/** What to look at in `edit`'s recorded takes, by captions `track`, `info`
    being mix.js mixInfo's (and `script(c)`: the teleprompter script take `c`
    read from, if known; `frames(asset)`: what its file's index says, once read):
    `{ takes, toRecord, noWords, findings }`, each
    finding `{ kind, t, clip, text, fix? }`, in time order. With them, the
    sound check's (soundCheck.js: `info.unread(id)` why a file's sound
    couldn't be read, `info.has(id)` whether it can be here; `stop` on one
    the export won't make) and `soundUnmeasured`, the takes whose sound isn't
    measured yet. (Not in what a press is tried against: a press never
    changes them, and a part of the edit looks silent around it.) */
export function checkTakes(edit, track, info = {}) {
  const all = takesOf(edit);
  const made = all.filter((c) => c.asset);
  const noWords = new Set(
    made.filter((c) => !wordsOf(track, c).length).map((c) => c.asset),
  ).size;
  const others = new Set(
    edit.clips
      .filter((c) => c.clean?.back?.length && !c.rec)
      .map((c) => c.asset),
  ).size;
  const sound = soundFindings(edit, info);
  const findings = [
    ...settle(findAll(edit, track, info), edit, track, info),
    ...sound.findings,
    ...cameraFindings(edit),
  ].sort((p, q) => p.t - q.t);
  return {
    takes: made.length + others,
    toRecord: all.length - made.length,
    noWords,
    findings,
    soundUnmeasured: sound.unmeasured,
  };
}

/** Edit `edit` with finding fix `f` done (`again` and `line` are the recorder's:
    TakeCheck.jsx). */
export function fixFinding(edit, f) {
  const c = E.clipOf(edit, f.clip);
  if (!c) return edit;
  if (f.kind === 'lane') {
    const a = E.clipOf(edit, f.from);
    if (!a) return edit;
    const end = E.endOf(a);
    let e = edit;
    if (end > c.at)
      e = E.patchClip(e, a.id, { dur: Math.max(E.MIN_DUR, r3(c.at - a.at)) });
    if (!E.isFree(e, a.track, c.at, c.dur, new Set([c.id]))) return edit;
    return E.tidyLanes(E.patchClip(e, c.id, { track: a.track }));
  }
  if (f.kind === 'quiet') {
    // Wholly under it: off. Partly: down to nothing there, fading either side.
    if (c.at >= f.from - 0.05 && E.endOf(c) <= f.to + 0.05)
      return E.patchClip(edit, c.id, { mute: true });
    const FADE = 0.15;
    const la = Math.max(0, f.from - c.at),
      lb = Math.min(c.dur, f.to - c.at);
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
    return E.patchClip(edit, c.id, {
      keys: {
        ...(c.keys || {}),
        vol: [...keep, ...pts].sort((x, y) => x[0] - y[0]),
      },
    });
  }
  if (f.kind === 'slip') {
    // Its file slid along inside the clip, as far as the file goes.
    const from = r3((c.in || 0) + f.by);
    if (from < 0 || !(c.len > 0) || from + fileSpan(c) > c.len + 1e-3)
      return edit;
    return E.patchClip(edit, c.id, { in: from });
  }
  if (f.kind === 'move') {
    const at = r3(c.at + f.by);
    if (
      at < 0 ||
      E.isScene(c) ||
      E.trackOf(edit, c.track)?.lock ||
      !E.isFree(edit, c.track, at, c.dur, new Set([c.id]))
    )
      return edit;
    return E.patchClip(edit, c.id, { at });
  }
  if (f.kind === 'trim') {
    // A word's tail or start let back in: its edge moved to `t`, its
    // keyframes kept in place.
    if (E.trackOf(edit, c.track)?.lock) return edit;
    const e = E.trimClip(edit, c.id, f.side, f.t);
    const n = E.clipOf(e, c.id);
    return Math.abs((f.side === 'end' ? E.endOf(n) : n.at) - f.t) > 2e-3
      ? edit
      : e;
  }
  if (f.kind === 'roll') {
    // A word let in by moving the cut between two takes (`with` before it,
    // `clip` after), only as far as asked.
    if (rollMate(edit, c.id)?.id !== f.with) return edit;
    const e = rollCut(edit, c.id, f.by);
    return Math.abs(E.clipOf(e, c.id).at - (c.at + f.by)) > 2e-3 ? edit : e;
  }
  if (f.kind === 'close') {
    // A camera's blink closed: the take before run on to `end`, the one
    // after (`with`) started at `start` sooner, its keyframes kept in place.
    const b = E.clipOf(edit, f.with);
    let e = edit;
    if (f.end != null) {
      if (E.trackOf(edit, c.track)?.lock) return edit;
      e = E.trimClip(e, c.id, 'end', f.end);
      if (Math.abs(E.endOf(E.clipOf(e, c.id)) - f.end) > 2e-3) return edit;
    }
    if (f.start != null) {
      if (!b || E.trackOf(edit, b.track)?.lock) return edit;
      e = E.trimClip(e, b.id, 'start', f.start);
      if (Math.abs(E.clipOf(e, b.id).at - f.start) > 2e-3) return edit;
    }
    return e;
  }
  if (f.kind === 'extend') {
    if (E.trackOf(edit, c.track)?.lock) return edit;
    // (Started sooner, a ramp stays where it was on the timeline, so its file
    // plays as it did: speedMap.js.)
    const keys =
      f.at != null && ramped(c)
        ? {
            keys: {
              ...c.keys,
              speed: c.keys.speed.map(([t, ...rest]) => [
                r3(t + c.at - f.at),
                ...rest,
              ]),
            },
          }
        : {};
    return E.patchClip(edit, c.id, {
      dur: f.dur,
      ...(f.at != null ? { at: f.at, in: f.in } : {}),
      ...keys,
    });
  }
  return edit;
}
const r3 = (n) => Math.round(n * 1000) / 1000;

/** `checkTakes`' result in lines, for agents. `edit`, when it's been checked with
    no `frames`: says what that leaves out. */
export function takesReport(
  { takes, toRecord, noWords, findings, soundUnmeasured = 0 },
  edit = null,
) {
  const lines = [
    `${takes} ${takes === 1 ? 'take' : 'takes'} checked: ${findings.length ? `${findings.length} to look at` : 'nothing to look at'}.`,
  ];
  const stops = findings.filter((f) => f.stop).length;
  if (stops)
    lines.push(
      `${stops} of them ${stops === 1 ? 'stops' : 'stop'} an export: a take that would be silent, its sound unread or missing (export_video fails on it, naming it).`,
    );
  if (soundUnmeasured)
    lines.push(
      `The sound of ${soundUnmeasured} ${soundUnmeasured === 1 ? 'take hasn’t' : 'takes hasn’t'} been measured yet, so ${soundUnmeasured === 1 ? 'it isn’t' : 'they aren’t'} checked for silence here: it’s measured while the edit is open in Fil (its Takes section or Export).`,
    );
  if (toRecord)
    lines.push(
      `${toRecord} ${toRecord === 1 ? 'camera or voice is' : 'cameras or voices are'} still to record.`,
    );
  if (noWords)
    lines.push(
      `${noWords} ${noWords === 1 ? 'recording has' : 'recordings have'} no captions, so ${noWords === 1 ? 'its' : 'their'} words can’t be checked: edit_video with op "captions" reads them.`,
    );
  if (edit?.clips.some((c) => c.rec === 'cam' && c.asset))
    lines.push(
      'Not checked here: freezes in a camera take’s picture, and a picture that stops before its sound, which are read from its file. The Takes section of the video editor’s inspector in Fil checks them.',
    );
  // (Its press, as edit_video's fix makes it; recording again is the person's.)
  const press = (f) =>
    !f.fix
      ? ''
      : pressable(f)
        ? ` One press: ${f.fix.label} (edit_video {op:"fix", clip:"${f.clip}", kind:"${f.kind}"${f.side ? `, side:"${f.side}"` : ''}}).`
        : ` Only recording it again fixes it (${f.fix.label}, in Fil).`;
  for (const f of findings)
    lines.push(`- ${clock(f.t)} · clip ${f.clip}: ${f.text}${press(f)}`);
  if (findings.some(pressable))
    lines.push(
      'edit_video {op:"fix", all:true} makes every press there is, checking again after each.',
    );
  return lines.join('\n');
}
