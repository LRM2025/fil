/* Remove pauses and Remove filler words: the video editor's Tighten
   (TightenPanel.jsx) and ops.js's `pauses` and `fillers` commands. Each is
   a list of cuts taken out of every lane at once (edit.js cutSpan), so
   what's seen and what's heard stay together, made as one step.

   Pauses are measured from the decoded sound (each file's quiet record,
   quiet.js), never from gaps between captions: a pause longer than `over`
   is shortened to `keep`, half of it left after the speech before and
   half before the speech after. Filler words are found in the words file
   (captions.js), which is transcribed first when there's none: um and uh
   always, like and you know where they're set off ("it was, like, huge"),
   stutters ("I- I") and words said twice ("the the"), each language's
   own. With several voices (people on lanes of their own, a voiceover over a
   screen recording), a cut goes only where every voice is quiet, or every voice
   is saying a filler. Music and sound effects aren't voices. */

import * as E from './edit.js';
import { heardClip } from './captions.js';
import { isKit } from './inserts.js';
import { quietSpans } from './quiet.js';
import { fileEnd, timeAt } from './speedMap.js';

export const PAUSE = { over: 0.8, keep: 0.3 };
/** What a pause's settings may be (seconds). */
export const PAUSE_RANGE = { over: [0.3, 5], keep: [0, 2] };
/** A pause this long where a video plays is left unless asked for: on a
    screen recording, something may be happening in it. */
export const LONG_PAUSE = 5;
export const FILLER_KINDS = ['filler', 'phrase', 'stutter', 'repeat'];
const EPS = 1e-3;
// Shortest cut worth making (seconds).
const LEAST = 0.06;
// A filler's tiny fade either side when its cut isn't in quiet (no click).
const SEAM_FADE = 0.012;
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/* Voices. */
// Sounds that aren't someone speaking: music and sound effects made in Fil.
const NOT_SPEECH = /(^|\/)(music|sound)(\/|_|$)|lyria|suno|udio|stable-audio/i;
/** Whether a file made by model `model` isn't speech (music, a sound effect). */
export const notSpeech = (model) => NOT_SPEECH.test(model || '');
/** The clips of edit `edit` heard as voices: heard (not muted), not Fil's
    kit sounds, not what `skip(asset)` says isn't speech. */
export const voiceClips = (edit, skip = () => false) =>
  edit.clips.filter(
    (c) => heardClip(edit, c) && !isKit(c.asset) && !skip(c.asset),
  );

/* Stretches of time, [a, b] each. */
function union(list) {
  const s = list.filter(([a, b]) => b > a + EPS).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of s) {
    const last = out.at(-1);
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
// Joined stretches `cover` without joined stretches `holes`.
function minus(cover, holes) {
  const out = [];
  let j = 0;
  for (const [a0, b] of cover) {
    let a = a0;
    while (j < holes.length && holes[j][1] <= a) j++;
    for (let k = j; k < holes.length && holes[k][0] < b; k++) {
      if (holes[k][0] > a) out.push([a, holes[k][0]]);
      a = Math.max(a, holes[k][1]);
    }
    if (a < b - EPS) out.push([a, b]);
  }
  return out;
}
const overlaps = (list, a, b) =>
  list.some(([x, y]) => x < b - EPS && y > a + EPS);

// Clip `c`'s file times and timeline times, each way (at its speed as
// it goes: speedMap.js).
function timesOf(c) {
  return { f0: c.in || 0, f1: fileEnd(c), tl: (f) => c.at + timeAt(c, f) };
}
// Where clip `c` is heard saying something, on the timeline, from its
// file's quiet record `rec` (past the file's end it says nothing).
function loudOf(c, rec) {
  const { f0, f1, tl } = timesOf(c);
  const quiet = [];
  for (const [a, b] of quietSpans(rec)) {
    if (b <= f0) continue;
    if (a >= f1) break;
    quiet.push([tl(Math.max(a, f0)), tl(Math.min(b, f1))]);
  }
  if (rec.len < f1) quiet.push([tl(Math.max(rec.len, f0)), tl(f1)]);
  return minus([[c.at, E.endOf(c)]], union(quiet));
}
// Cut `a`–`b` moved in to whole frames, or null when too little is left.
function onFrames(a, b, fps) {
  const s = Math.ceil(a * fps - 1e-6) / fps,
    e = Math.floor(b * fps + 1e-6) / fps;
  return e - s >= Math.max(LEAST, 1 / fps) - EPS ? [r3(s), r3(e)] : null;
}

/* Pauses. */
/** The pauses of edit `edit` to shorten, from its files' quiet records
    `quiet` (asset → record; null: a file with no sound): `{ cuts, missing,
    voices }`. Each cut `{ kind: 'pause', at, end, len, long? }` (`len` the
    pause's whole length, `long` one over LONG_PAUSE where a video plays);
    `missing` the files heard that aren't measured yet; `voices` how many
    clips were listened to. `over`, `keep`: the pause settings; `skip`:
    files that aren't speech. */
export function pausesIn(
  edit,
  quiet,
  { over = PAUSE.over, keep = PAUSE.keep, skip } = {},
) {
  over = clamp(over, ...PAUSE_RANGE.over);
  keep = clamp(Math.min(keep, over - 0.1), ...PAUSE_RANGE.keep);
  const voices = voiceClips(edit, skip);
  const missing = [
    ...new Set(
      voices.filter((c) => quiet?.[c.asset] === undefined).map((c) => c.asset),
    ),
  ];
  const heard = voices.filter((c) => quiet?.[c.asset]);
  const cover = union(heard.map((c) => [c.at, E.endOf(c)]));
  const speech = union(heard.flatMap((c) => loudOf(c, quiet[c.asset])));
  const fps = edit.fps || 30;
  const shown = edit.clips.filter(
    (c) => c.kind === 'video' && !c.html && !E.trackOf(edit, c.track)?.hide,
  );
  const cuts = [];
  for (const [ca, cb] of cover) {
    // Speech within this stretch of voices: none, and it's no pause (a
    // screen recording with nothing said is left as it is).
    const said = speech.filter(([a, b]) => a < cb - EPS && b > ca + EPS);
    if (!said.length) continue;
    for (const [a, b] of minus([[ca, cb]], said)) {
      const len = b - a;
      if (len <= over + EPS) continue;
      const before = a > ca + EPS,
        after = b < cb - EPS;
      // Half the pause kept either side of a pause between words; all of it
      // before the first words, or after the last.
      const s = before ? a + (after ? keep / 2 : keep) : a,
        e = after ? b - (before ? keep / 2 : keep) : b;
      const span = onFrames(s, e, fps);
      if (!span) continue;
      const long =
        len > LONG_PAUSE &&
        shown.some((c) => c.at < b - EPS && E.endOf(c) > a + EPS);
      cuts.push({
        kind: 'pause',
        at: span[0],
        end: span[1],
        len: r3(len),
        ...(long ? { long: true } : {}),
      });
    }
  }
  return { cuts, missing, voices: heard.length };
}

/* Filler words, each language's. `say`: always fillers (as written,
   stretched: "ummm"); `set`: fillers only where they're set off by commas
   or pauses ("it was, like, huge", "you know?"); `twice`: words that are
   fine said twice ("that that", "no no"). */
export const FILLERS = {
  en: {
    say: /^(u+m+|u+h+m*|e+r+m*|a+h+|h+m+|m{2,})$/,
    set: ['like', 'you know', 'i mean'],
    twice: [
      'that',
      'had',
      'is',
      'very',
      'really',
      'no',
      'yes',
      'yeah',
      'so',
      'bye',
      'ha',
      'haha',
      'go',
      'now',
      'well',
      'okay',
      'ok',
      'more',
      'much',
      'many',
      'far',
      'long',
      'over',
      'again',
      'too',
    ],
  },
  es: {
    say: /^(e+h+m*|e+m+|u+m+|a+h+|m{2,})$/,
    set: ['o sea', 'este', 'pues', 'bueno', 'sabes'],
    twice: ['no', 'sí', 'si', 'muy', 'que', 'ya', 'más', 'bien', 'poco', 'ok'],
  },
  fr: {
    say: /^(e+u+h+|h+e+u+|h+u+m+|b+a+h+|e+u+m+|m{2,})$/,
    set: [
      'genre',
      'tu vois',
      'tu sais',
      'du coup',
      'en fait',
      'bon',
      'voilà',
      'quoi',
    ],
    twice: [
      'non',
      'oui',
      'très',
      'nous',
      'vous',
      'que',
      'si',
      'bien',
      'plus',
      'ok',
    ],
  },
  de: {
    say: /^(ä+h+m*|ö+h+m*|h+m+|e+h+m+|m{2,})$/,
    set: ['also', 'halt', 'sozusagen', 'quasi', 'irgendwie', 'weißt du'],
    twice: ['die', 'der', 'das', 'sehr', 'ja', 'nein', 'so', 'gut', 'ok'],
  },
  it: {
    say: /^(e+h+m*|u+h*m+|m+h+|m{2,})$/,
    set: ['cioè', 'tipo', 'allora', 'insomma', 'diciamo', 'praticamente'],
    twice: ['no', 'sì', 'si', 'molto', 'che', 'piano', 'così', 'ok'],
  },
  pt: {
    say: /^(h+u+m+|a+h+n+|h+ã+|é{2,}|e+h+|u+h+|m{2,})$/,
    set: ['tipo', 'então', 'né', 'sabe', 'assim'],
    twice: ['não', 'sim', 'muito', 'que', 'mais', 'bem', 'ok'],
  },
  nl: {
    say: /^(e+h+m*|u+h+m*|e+u+h+|h+m+|m{2,})$/,
    set: ['nou', 'zeg maar', 'weet je', 'dus', 'eigenlijk'],
    twice: ['die', 'dat', 'heel', 'nee', 'ja', 'zo', 'ok'],
  },
  ja: {
    say: /^(え+ー*と?|え+ー*っと|あ+の+ー+|う+ー*ん|ん+ー+|あ+ー+)$/,
    set: ['あの', 'その', 'まあ', 'なんか'],
    twice: [],
    cjk: true,
  },
  zh: {
    say: /^(嗯+|呃+|额+|唔+)$/,
    set: ['那个', '就是', '然后', '这个'],
    twice: [],
    cjk: true,
  },
  ko: {
    say: /^(음+|어+|엄+|으+음*)$/,
    set: ['그', '저기', '막', '뭐', '이제'],
    twice: [],
    cjk: true,
  },
};
// Said in any language.
const ANY = /^(u+m+|u+h+|u+h+m+|e+r+m+|h+m{2,}|e+h+m+|e+u+h+|ä+h+m*|ö+h+m*)$/;
// Common words, to tell a transcript's language.
const COMMON = {
  en: 'the and is to of it you that i a in this we for be have not with on',
  es: 'el la que de y es en un los por con no una lo se las del',
  fr: 'le la les de et est je que un une pas ce il on des du',
  de: 'der die das und ist ich nicht ein zu es mit sie wir auf den',
  it: 'il la che di e è un non per sono una mi gli ho ma',
  pt: 'o a que de e é um não uma para com eu os se do da',
  nl: 'de het een en is ik niet dat van je we die op te',
};
const COMMON_SETS = Object.fromEntries(
  Object.entries(COMMON).map(([k, v]) => [k, new Set(v.split(' '))]),
);

/** A word as compared: lower case, without the marks around it. */
export const bare = (text) =>
  String(text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
const TAIL = /["”’)\]»]*$/;
const endsSentence = (t) =>
  /[.!?…。！？]/.test(String(t).replace(TAIL, '').slice(-1));
const endsClause = (t) =>
  /[,，、;；:：—–]/.test(String(t).replace(TAIL, '').slice(-1));
const cutOff = (t) => /[\p{L}\p{N}]-$/u.test(String(t).replace(TAIL, ''));

/** The language of words `words` ([text, start, end], a file's), from its
    script and its commonest words: a key of FILLERS (English when it can't
    tell). */
export function langOf(words) {
  const some = words.slice(0, 600).map((w) => String(w[0]));
  const all = some.join('');
  const count = (re) => (all.match(re) || []).length;
  const kana = count(/[぀-ヿ]/g),
    hangul = count(/[가-힯]/g),
    han = count(/[一-鿿]/g);
  if (hangul > 3 && hangul >= han) return 'ko';
  if (kana > 3) return 'ja';
  if (han > 3) return 'zh';
  let best = 'en',
    top = 0;
  for (const [k, set] of Object.entries(COMMON_SETS)) {
    let n = 0;
    for (const w of some) if (set.has(bare(w))) n++;
    if (n > top) ((top = n), (best = k));
  }
  return best;
}

/** The filler words in words `words` ([text, start, end], a file's, in
    order), in language `lang`: `[{ i, j, kind }]`, words i to j - 1 (from
    0), each kind one of FILLER_KINDS. */
export function fillerMarks(words, lang = langOf(words)) {
  const L = FILLERS[lang] || FILLERS.en;
  const n = words.length;
  const b = words.map((w) => bare(w[0]));
  const taken = new Uint8Array(n);
  const out = [];
  const mark = (i, j, kind) => {
    taken.fill(1, i, j);
    out.push({ i, j, kind });
  };
  const gap = (k) =>
    k > 0 && k < n ? words[k][1] - words[k - 1][2] : Infinity;
  // Set off before word i and after word j - 1: by a sentence's start or
  // end, a comma, or a pause.
  const offBefore = (i) =>
    i === 0 ||
    endsSentence(words[i - 1][0]) ||
    endsClause(words[i - 1][0]) ||
    gap(i) >= 0.25;
  const offAfter = (j) =>
    j >= n ||
    endsClause(words[j - 1][0]) ||
    endsSentence(words[j - 1][0]) ||
    gap(j) >= 0.25;
  const phrases = L.set.map((p) => p.split(' '));
  for (let i = 0; i < n; i++) {
    if (!b[i]) continue;
    if (L.say.test(b[i]) || ANY.test(b[i])) {
      mark(i, i + 1, 'filler');
      continue;
    }
    const p = phrases.find((ws) => ws.every((w, k) => b[i + k] === w));
    if (p && offBefore(i) && offAfter(i + p.length)) {
      mark(i, i + p.length, 'phrase');
      i += p.length - 1;
    }
  }
  // A word broken off ("th- the", "we go- we went").
  for (let i = 0; i < n - 1; i++)
    if (!taken[i] && b[i] && cutOff(words[i][0])) mark(i, i + 1, 'stutter');
  // Said twice: the first time goes ("the the", "I think I think").
  const twice = new Set(L.twice);
  for (let i = 0; i < n; i++) {
    for (const m of [3, 2, 1]) {
      if (L.cjk && m === 1) continue;
      if (i + 2 * m > n) continue;
      let same = true;
      for (let k = 0; k < m && same; k++)
        same =
          !!b[i + k] &&
          b[i + k] === b[i + m + k] &&
          !taken[i + k] &&
          !taken[i + m + k];
      if (!same) continue;
      if (endsSentence(words[i + m - 1][0]) || gap(i + m) > 1) continue;
      if (m === 1 && (twice.has(b[i]) || /^\d+$/.test(b[i]))) continue;
      mark(i, i + m, 'repeat');
      break;
    }
  }
  return out.sort((x, y) => x.i - y.i);
}

// A point to cut at in the gap from `x0` to `x1` (file times) beside a
// filler word, `before` it or after it: the middle of the gap, but no
// further from the word than REACH (a long pause is Remove pauses'), and
// in the longest quiet stretch there when the file's measured. [t, in
// quiet].
const REACH = 0.25;
function cutPoint(x0, x1, rec, before) {
  const mid = (x0 + x1) / 2;
  const a = before ? Math.max(mid, x1 - REACH) : x0,
    b = before ? x1 : Math.min(mid, x0 + REACH);
  if (b - a > 0.02 && rec) {
    let best = null;
    for (const [qa, qb] of quietSpans(rec)) {
      if (qb <= a) continue;
      if (qa >= b) break;
      const s = Math.max(qa, a),
        e = Math.min(qb, b);
      if (e - s > 0.02 && (!best || e - s > best[1] - best[0])) best = [s, e];
    }
    if (best) return [(best[0] + best[1]) / 2, true];
  }
  return [before ? a : b, false];
}
const words4 = (words, from, to) =>
  words
    .slice(Math.max(0, from), Math.max(0, to))
    .map((w) => w[0])
    .join(' ');

/** The filler words of edit `edit` to cut (each with a little of the gap
    either side, from mid-gap or at most REACH away, so what's left flows),
    from its words `track` (captions.js) and its files' quiet records
    `quiet` where measured:
    `{ cuts, missing, blocked, voices, files }`. Each cut `{ kind, at, end,
    text, before, after, clip, lane, seam? }` (what's said around it;
    `seam` when either end isn't in quiet); `missing` the files heard
    without words yet, of the `files` heard; `blocked` fillers left because
    another voice says something then. `only`: the kinds to find; `skip`: files that aren't
    speech. */
export function fillersIn(
  edit,
  track,
  quiet = {},
  { only = FILLER_KINDS, skip } = {},
) {
  const voices = voiceClips(edit, skip).filter(
    (c) => quiet?.[c.asset] !== null,
  );
  const missing = [
    ...new Set(
      voices.filter((c) => !track?.words?.[c.asset]).map((c) => c.asset),
    ),
  ];
  const fps = edit.fps || 30;
  const marks = new Map();
  const marksOf = (asset) => {
    if (!marks.has(asset)) {
      const ws = track.words[asset];
      marks.set(asset, fillerMarks(ws, langOf(ws)));
    }
    return marks.get(asset);
  };
  const found = [];
  for (const c of voices) {
    const W = track?.words?.[c.asset];
    if (!W?.length) continue;
    const rec = quiet?.[c.asset] || null;
    const { f0, f1, tl } = timesOf(c);
    const inside = (k) =>
      k >= 0 &&
      k < W.length &&
      (W[k][1] + W[k][2]) / 2 >= f0 - EPS &&
      (W[k][1] + W[k][2]) / 2 <= f1 + EPS;
    for (const m of marksOf(c.asset)) {
      if (!only.includes(m.kind)) continue;
      let ok = true;
      for (let k = m.i; k < m.j && ok; k++) ok = inside(k);
      if (!ok) continue;
      const first = W[m.i],
        last = W[m.j - 1];
      const prevEnd = inside(m.i - 1)
        ? Math.min(W[m.i - 1][2], first[1])
        : Math.max(f0, first[1] - 0.4);
      const nextStart = inside(m.j)
        ? Math.max(W[m.j][1], last[2])
        : Math.min(f1, last[2] + 0.4);
      const [a, qa] = cutPoint(prevEnd, first[1], rec, true),
        [b, qb] = cutPoint(last[2], nextStart, rec, false);
      const at = clamp(tl(a), c.at, E.endOf(c)),
        end = clamp(tl(b), c.at, E.endOf(c));
      if (!(end - at > LEAST)) continue;
      // What's said around it in this clip, a few words of its sentence.
      let lo = m.i,
        hi = m.j;
      while (
        lo > 0 &&
        inside(lo - 1) &&
        m.i - lo < 3 &&
        !endsSentence(W[lo - 1][0])
      )
        lo--;
      while (
        hi < W.length &&
        inside(hi) &&
        hi - m.j < 3 &&
        !endsSentence(W[hi - 1][0])
      )
        hi++;
      found.push({
        kind: m.kind,
        at,
        end,
        text: words4(W, m.i, m.j),
        before: words4(W, lo, m.i),
        after: words4(W, m.j, hi),
        clip: c.id,
        lane: c.track,
        asset: c.asset,
        seam: !(qa && qb),
      });
    }
  }
  // Several voices: a cut only where every other voice is quiet, or saying
  // a filler too. What each other voice says then, as its file tells
  // (measured: where it's loud; else: its words that aren't fillers).
  const said = new Map();
  const saidBy = (o) => {
    if (said.has(o.id)) return said.get(o.id);
    const rec = quiet?.[o.asset];
    let out;
    if (rec) out = loudOf(o, rec);
    else if (track?.words?.[o.asset]) {
      const W = track.words[o.asset];
      const filler = new Set(
        marksOf(o.asset).flatMap((m) =>
          Array.from({ length: m.j - m.i }, (_, k) => m.i + k),
        ),
      );
      const { f0, f1, tl } = timesOf(o);
      out = W.map((w, k) => [w, k])
        .filter(([w, k]) => !filler.has(k) && w[2] > f0 && w[1] < f1)
        .map(([w]) => [tl(Math.max(w[1], f0)), tl(Math.min(w[2], f1))]);
    } else out = null;
    said.set(o.id, out);
    return out;
  };
  const fillersOf = (lane) =>
    union(found.filter((f) => f.lane === lane).map((f) => [f.at, f.end]));
  let blocked = 0;
  const kept = [];
  for (const f of found) {
    const others = voices.filter(
      (o) =>
        o.track !== f.lane && o.at < f.end - EPS && E.endOf(o) > f.at + EPS,
    );
    const clear = others.every((o) => {
      const s = saidBy(o);
      if (!s) return false;
      return !overlaps(
        minus(union(s), fillersOf(o.track)),
        f.at + 0.01,
        f.end - 0.01,
      );
    });
    if (clear) kept.push(f);
    else blocked++;
  }
  // Fillers one after another ("um, uh") are one cut.
  const cuts = [];
  for (const f of kept.sort((x, y) => x.at - y.at)) {
    const last = cuts.at(-1);
    if (last && f.at <= last.end + EPS) {
      last.end = Math.max(last.end, f.end);
      last.text += ' ' + f.text;
      last.after = f.after;
      last.seam = last.seam || f.seam;
      if (last.kind !== f.kind) last.kind = 'filler';
      continue;
    }
    cuts.push({ ...f });
  }
  const out = [];
  for (const c of cuts) {
    const span = onFrames(c.at, c.end, fps);
    if (!span) continue;
    const { asset, ...rest } = c;
    out.push({ ...rest, at: span[0], end: span[1] });
  }
  return {
    cuts: out,
    missing,
    blocked,
    voices: voices.length,
    files: new Set(voices.map((c) => c.asset)).size,
  };
}

/* Making them. */
/** Edit `edit` with cuts `cuts` ({ at, end, seam? }) taken out of every
    lane but locked ones, the latest first so the others' times hold: one
    change. A filler's cut that isn't in quiet fades the sound a moment
    either side, so it doesn't click. */
export function applyCuts(edit, cuts) {
  const spans = union(cuts.map((c) => [c.at, c.end]));
  const seams = cuts.filter((c) => c.seam);
  let e = edit;
  for (const [a, b] of spans.reverse()) {
    e = E.cutSpan(e, a, b);
    if (!seams.some((c) => c.at < b - EPS && c.end > a + EPS)) continue;
    // The two pieces either side of the cut, faded where they meet.
    const at = (c, t) => Math.abs(c - t) < 2 * EPS;
    const left = e.clips.filter((c) => heardClip(e, c) && at(E.endOf(c), a));
    for (const l of left) {
      const r = e.clips.find(
        (c) => c.track === l.track && c.asset === l.asset && at(c.at, a),
      );
      if (!r) continue;
      e = E.patchClip(e, l.id, {
        fadeOut: Math.max(l.fadeOut || 0, SEAM_FADE),
      });
      e = E.patchClip(e, r.id, { fadeIn: Math.max(r.fadeIn || 0, SEAM_FADE) });
    }
  }
  return E.tidyLanes(e);
}
/** How much shorter cuts `cuts` make an edit (seconds). */
export const savedBy = (cuts) =>
  r3(union(cuts.map((c) => [c.at, c.end])).reduce((n, [a, b]) => n + b - a, 0));

/** "1:04.2". */
export function stampOf(t) {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}
/** Cut `c` in a line ("0:12.4 · 1.6 s pause, 1.0 s cut"; "0:20.1 · “um” in
    “so we can, um, just”"). */
export function cutLine(c) {
  const cut = r3(c.end - c.at);
  if (c.kind === 'pause')
    return `${stampOf(c.at)} · ${c.len.toFixed(1)} s pause, ${cut.toFixed(1)} s cut${c.long ? ' (long, with video playing)' : ''}`;
  const ctx = [
    c.before && '…' + c.before,
    c.text.toUpperCase(),
    c.after && c.after + '…',
  ]
    .filter(Boolean)
    .join(' ');
  return `${stampOf(c.at)} · “${c.text}” (${c.kind}) in “${ctx}”, ${cut.toFixed(1)} s cut`;
}
