/* A take recorded again, checked on review (Recorder.jsx, TakeTrim.jsx):
   its words heard as it recorded (Check words: Scribe v2 Realtime through
   the teleprompter's sessions, server/prompter.js kind 'takes', verbatim
   and timed), and what's marked over its sound: fillers, words said twice,
   a line started over, and long pauses (those from its sound, free). Keep
   this part keeps a take up to a point: how far into its part's script it
   got there, to the end of a sentence where it can. */

import { normWord } from './prompter.js';
import { quietOf, quietSpans } from './quiet.js';
import { matchWords } from './rerecord.js';
import { fillerMarks } from './tighten.js';

const r2 = (n) => Math.round(n * 100) / 100;
// Quiet this long between words is a pause worth marking (seconds).
export const MARK_PAUSE = 1.5;
// A line started over: this many words said again, within this many words
// of where they were first said.
const AGAIN_RUN = 3,
  AGAIN_WITHIN = 30;
// Words that say little alone: a run said again needs two more than these.
const SMALL = new Set(
  'a an the and or but so of to in on at for with that this it its is are was were be i you we they my your our me as if then from by not no do just about up what how when there here its im ill ive dont lets thats'.split(
    ' ',
  ),
);
const ENDS = /[.!?…]["'’”)\]]*$/;

/** Words heard as a take recorded (scribeLive.js onCommit's, each `{ text,
    start, end }` from its socket's first sound), `by` seconds on into the
    take: [text, start, end], as captions keep words. */
export const shiftWords = (words, by = 0) =>
  (words || [])
    .filter((w) => String(w?.text || '').trim())
    .map((w) => [
      String(w.text).trim(),
      r2(Math.max(0, (+w.start || 0) + by)),
      r2(Math.max(0, (+w.end || +w.start || 0) + by)),
    ]);

/** The long pauses in a take's sound (`levels`, dB every STEP: takeTrim.js
    hearTake's) between its first word and its last (`said`): [{ kind:
    'pause', a, b }]. */
export function pausesIn(levels, said, least = MARK_PAUSE) {
  if (!levels?.length || !said) return [];
  return quietSpans(quietOf(levels))
    .filter(
      ([a, b]) => a > said[0] + 0.05 && b < said[1] - 0.05 && b - a >= least,
    )
    .map(([a, b]) => ({ kind: 'pause', a: r2(a), b: r2(b), text: '' }));
}

/** Where a take's words `words` ([text, start, end]) start a line over: a
    run of AGAIN_RUN words or more said again soon after (not one the
    script `script` says twice itself, its words as normWord's), [{ kind:
    'again', a, b, text }] from the first time to where it's said again.
    Words said twice in a row are fillerMarks' (repeat). */
export function againIn(words, script = []) {
  const b = words.map((w) => normWord(w[0]));
  const n = b.length;
  const twiceInScript = (run) => {
    let seen = 0;
    for (let i = 0; i + run.length <= script.length && seen < 2; i++)
      if (run.every((x, k) => script[i + k] === x)) seen++;
    return seen > 1;
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!b[i]) continue;
    for (let j = i + 1; j < Math.min(n, i + AGAIN_WITHIN); j++) {
      let k = 0;
      while (i + k < j && j + k < n && b[i + k] && b[i + k] === b[j + k]) k++;
      if (k < AGAIN_RUN || (j === i + k && k <= 3)) continue;
      const run = b.slice(i, i + k);
      if (run.filter((x) => !SMALL.has(x)).length < 2 || twiceInScript(run))
        continue;
      out.push({
        kind: 'again',
        a: words[i][1],
        b: words[j][1],
        text: words
          .slice(i, j)
          .map((w) => w[0])
          .join(' '),
      });
      i = j - 1;
      break;
    }
  }
  return out;
}

/** What's marked over a take on review, in order: fillers, stutters and
    words said twice (tighten.js fillerMarks), lines started over (againIn)
    and long pauses (pausesIn). `words` [text, start, end] or null (not
    checked); `levels`, `said`: its sound; `script`: its part's words
    (normWord's). [{ kind: 'filler' | 'stutter' | 'repeat' | 'again' |
    'pause', a, b, text }]. */
export function takeMarks({
  words = null,
  levels = null,
  said = null,
  script = [],
} = {}) {
  const out = pausesIn(levels, said);
  if (words?.length) {
    for (const m of fillerMarks(words)) {
      const kind = m.kind === 'phrase' ? 'filler' : m.kind;
      out.push({
        kind,
        a: words[m.i][1],
        b: words[m.j - 1][2],
        text: words
          .slice(m.i, m.j)
          .map((w) => w[0])
          .join(' '),
      });
    }
    out.push(...againIn(words, script));
  }
  return out.sort((x, y) => x.a - y.a);
}

/** How far into its part's script (`script`: its words, normWord's, in
    order) a take whose words are `words` ([text, start, end]) gets before
    `to` (seconds into it): `{ last, end }`, the last script word said (-1
    for none) and where it ends in the take; to the end of a sentence
    where one ends among the last `back` script words said (`texts`: the
    script's words as written, to see where sentences end), so what's kept
    and what's said next meet between sentences. Null when nothing's
    matched. */
export function reachIn(words, script, to, { texts = [], back = 25 } = {}) {
  const kept = words
    .map((w, i) => ({ w, i, n: normWord(w[0]) }))
    .filter((x) => x.n && x.w[1] < to - 0.05);
  if (!kept.length || !script.length) return null;
  const pairs = matchWords(
    kept.map((x) => x.n),
    script,
  );
  if (!pairs.length) return null;
  // Script word → the take word that said it (the last time, said over).
  const saidAt = new Map();
  for (const [i, j] of pairs) saidAt.set(j, kept[i].w);
  let last = Math.max(...pairs.map((p) => p[1]));
  if (
    texts.length &&
    last < script.length - 1 &&
    !ENDS.test(String(texts[last] || ''))
  ) {
    for (let j = last - 1; j >= Math.max(0, last - back); j--) {
      if (ENDS.test(String(texts[j] || '')) && saidAt.has(j)) {
        last = j;
        break;
      }
    }
  }
  const at = saidAt.get(last);
  return { last, end: at ? r2(Math.min(to, at[2])) : r2(to) };
}

/** A take's marks said in a line: how many of each, the first one's time. */
export function marksLine(
  marks,
  clock = (s) =>
    `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
) {
  const of = (k) => marks.filter((m) => m.kind === k);
  const fillers = [...of('filler'), ...of('stutter'), ...of('repeat')];
  const again = of('again'),
    pauses = of('pause');
  return [
    again.length &&
      (again.length === 1
        ? `Said again at ${clock(again[0].a)}`
        : `Said again ${again.length} times`),
    fillers.length &&
      `${fillers.length} ${fillers.length === 1 ? 'filler' : 'fillers'}`,
    pauses.length &&
      (pauses.length === 1
        ? `${(pauses[0].b - pauses[0].a).toFixed(1)} s pause at ${clock(pauses[0].a)}`
        : `${pauses.length} long pauses`),
  ]
    .filter(Boolean)
    .join(' · ');
}
