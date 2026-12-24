/* The teleprompter (Prompter.jsx): a script read near the camera while a
   take records, following the voice that reads it (scribeLive.js: what's
   said, heard by ElevenLabs Scribe v2 Realtime as it's said, with a pass
   from server/prompter.js) or scrolling at a
   speed of its own. Shared by the studio and the server: the price, the
   script as lines of words (Markdown's headings, pictures and [directions]
   shown but not read), and where the reader has got to, matched from the
   words heard last. */

// What Scribe v2 Realtime costs an hour of sound (elevenlabs.io/pricing/api),
// about a cent for each minute and a half.
export const PROMPTER_USD_HOUR = 0.39;
export const PROMPTER_SECS = 90;
// A session follows for 15 minutes at most (its pass's life, Scribe's
// session limit); a longer take starts the next.
export const PROMPTER_BLOCK = 15 * 60;

// What can be set, and how far.
export const PROMPTER_SIZE = [18, 72];
export const PROMPTER_WIDTH = [360, 1100];
export const PROMPTER_WPM = [60, 240];
export const PROMPTER_DEFAULTS = {
  size: 34,
  width: 640,
  wpm: 140,
  mirror: false,
  eyes: true,
  follow: false,
  learn: false,
  endPause: false,
  script: '',
  doc: null,
  spot: null,
};
// Eye contact (on unless turned off): the script this narrow, read on its
// first line, under the camera. A gaze a little below the lens still reads
// as looking at you; one that sweeps across a wide line doesn't, so the
// eyes are kept to a few degrees of it.
export const PROMPTER_EYES = 380;
const clampTo = ([lo, hi], v, d) =>
  Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d;
/** Settings `v` (as kept in this browser) made sound. */
export function prompterPrefs(v = {}) {
  const d = PROMPTER_DEFAULTS;
  return {
    size: clampTo(PROMPTER_SIZE, v.size, d.size),
    width: clampTo(PROMPTER_WIDTH, v.width, d.width),
    wpm: clampTo(PROMPTER_WPM, v.wpm, d.wpm),
    mirror: !!v.mirror,
    eyes: v.eyes !== false,
    follow: !!v.follow,
    learn: !!v.learn,
    endPause: !!v.endPause,
    script: typeof v.script === 'string' ? v.script.slice(0, 60_000) : '',
    doc: typeof v.doc === 'string' && v.doc ? v.doc : null,
    spot: spotOf(v.spot),
  };
}

/* Where it's been moved to (Prompter.jsx): a spot, how far across and
   down the room it has to move in it ({ x, y }, 0 to 1 each: 0 the top or
   the left, 1 the bottom or the right), the room the page's window; so it
   stays put as the window changes size, and in it. None: where it opens,
   under the camera. */
const unit = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4;
const spotOf = (s) =>
  s && Number.isFinite(+s.x) && Number.isFinite(+s.y)
    ? { x: unit(+s.x), y: unit(+s.y) }
    : null;
/** Where a panel `w` × `h` goes at spot `s` in room `room` ({ x, y, width,
    height }), `gap` in from its edges: its { left, top }. */
export function spotPlace(s, w, h, room, gap = 12) {
  const free = (size, edge) => Math.max(0, size - edge - 2 * gap);
  return {
    left: Math.round(room.x + gap + s.x * free(room.width, w)),
    top: Math.round(room.y + gap + s.y * free(room.height, h)),
  };
}
/** The spot of a panel `w` × `h` with its top left at `left`, `top` in
    room `room`, `gap` in from its edges (spotPlace's other way). */
export function spotAt(left, top, w, h, room, gap = 12) {
  const of = (at, from, size, edge) => {
    const free = size - edge - 2 * gap;
    return free > 0 ? (at - from - gap) / free : 0;
  };
  return spotOf({
    x: of(left, room.x, room.width, w),
    y: of(top, room.y, room.height, h),
  });
}
/** Where a recorder's dialog goes beside the panel at `r` (its rect) in a
    window `W` × `H`: the side of the window with the most room left by
    it, and how far in from that side the panel reaches ({ side: 'top' |
    'bottom' | 'left' | 'right', size }). */
export function roomBeside(r, W, H) {
  const sides = [
    { side: 'top', size: r.bottom, left: W * (H - r.bottom) },
    { side: 'bottom', size: H - r.top, left: W * r.top },
    { side: 'left', size: r.right, left: H * (W - r.right) },
    { side: 'right', size: W - r.left, left: H * r.left },
  ];
  const best = sides.reduce((a, b) => (b.left > a.left ? b : a));
  return { side: best.side, size: Math.max(0, Math.round(best.size)) };
}

/* Words, as said and as matched. */
const NUM = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  sixty: '60',
  seventy: '70',
  eighty: '80',
  ninety: '90',
  hundred: '100',
  first: '1st',
  second: '2nd',
  third: '3rd',
};
/** Word `w` as it's matched: lower case, no accents or marks, numbers as
    figures; '' when nothing in it is said (a dash). */
export function normWord(w) {
  const s = String(w || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return NUM[s] || s;
}
// How a word sounds, roughly: its consonants as said ("Fil", "Phil").
// (Kept: a take's words set against its script ask this a great many times.)
const sounds = new Map();
const sound = (n) => {
  let out = sounds.get(n);
  if (out != null) return out;
  out = n
    .replace(/ph/g, 'f')
    .replace(/ck|q/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1')
    .replace(/(?!^)[aeiouyhw]/g, '');
  if (sounds.size > 20000) sounds.clear();
  sounds.set(n, out);
  return out;
};
function near(a, b) {
  // At most one letter changed, added or left out (two in long words).
  const most = Math.max(a.length, b.length) >= 7 ? 2 : 1;
  if (Math.abs(a.length - b.length) > most) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      low = Math.min(low, cur[j]);
    }
    if (low > most) return false;
    prev = cur;
  }
  return prev[b.length] <= most;
}
/** How well heard word `h` matches script word `s` (both normWord's): 2
    the same, 1.5 sounding the same or (`last`: still being said) its
    start, 1 nearly, -1 not. */
export function wordMatch(h, s, last = false) {
  if (!h || !s) return -1;
  if (h === s) return 2;
  if (last && h.length >= 3 && s.startsWith(h)) return 1.5;
  if (
    h.length >= 2 &&
    s.length >= 2 &&
    sound(h) === sound(s) &&
    sound(h).length >= 1
  )
    return 1.5;
  if (h.length >= 4 && s.length >= 4 && near(h, s)) return 1;
  return -1;
}

/* The script. */
// Markdown's marks around words, links as their words, pictures and HTML
// left out.
function plain(line) {
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,!?;:]|$)/g, '$1$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1');
}
/** Script `text` (Markdown or plain) as the teleprompter shows it: lines
    ({ kind: 'p' to read, 'h' a heading, 'gap' a blank line; `parts`: [{ t
    shown, i: index of the word read (-1 when it isn't: a [direction])
    }]) and the words read in order ([{ n: normWord, line, part }]). */
export function scriptOf(text) {
  const lines = [];
  const words = [];
  let src = String(text || '').replace(/\r\n?/g, '\n');
  // Front matter (not read).
  src = src.replace(/^---\n[\s\S]*?\n---\n/, '');
  let fence = null;
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    // Fenced code (not read).
    const f = /^(```|~~~)/.exec(line);
    if (f || fence) {
      if (f && (!fence || f[1] === fence)) fence = fence ? null : f[1];
      continue;
    }
    if (!line || /^([-*_])(\s*\1){2,}$/.test(line)) {
      if (lines.length && lines[lines.length - 1].kind !== 'gap')
        lines.push({ kind: 'gap', parts: [] });
      continue;
    }
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      lines.push({ kind: 'h', parts: [{ t: plain(h[1]).trim(), i: -1 }] });
      continue;
    }
    // A list's marks and a quote's, then [directions] kept apart, unread.
    const body = plain(
      line
        .replace(/^(>\s*)+/, '')
        .replace(/^([-*+]|\d+[.)])\s+/, '')
        .replace(/^\|\s*|\s*\|$/g, '')
        .replace(/\s*\|\s*/g, ' '),
    );
    const parts = [];
    const L = lines.length;
    for (const seg of body.split(/(\[[^\]]*\])/)) {
      if (!seg) continue;
      if (/^\[[^\]]*\]$/.test(seg)) {
        parts.push({ t: seg, i: -1 });
        continue;
      }
      for (const t of seg.split(/\s+/)) {
        if (!t) continue;
        const n = normWord(t);
        if (n) words.push({ n, line: L, part: parts.length });
        parts.push({ t, i: n ? words.length - 1 : -1 });
      }
    }
    if (parts.length) lines.push({ kind: 'p', parts });
  }
  while (lines.length && lines[lines.length - 1].kind === 'gap') lines.pop();
  return { lines, words };
}

/* Parts: a script recorded a part at a time, split at its headings. */
// A part's words before the script's first heading.
export const FIRST_PART = 'Opening';
/** Script `text`'s parts, split at its headings: [{ i, t: its heading (the
    last before its words), text: its heading and what's under it }], when
    it has two or more with words to read; else []. A heading with nothing
    read under it (a title over the first part) goes with the next. */
export function partsOf(text) {
  const src = String(text || '').replace(/\r\n?/g, '\n');
  const parts = [];
  let cur = { t: '', lines: [] },
    fence = null;
  const said = (lines) => scriptOf(lines.join('\n')).words.length > 0;
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    const f = /^(```|~~~)/.exec(line);
    if (f || fence) {
      if (f && (!fence || f[1] === fence)) fence = fence ? null : f[1];
      cur.lines.push(raw);
      continue;
    }
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      if (said(cur.lines)) {
        parts.push(cur);
        cur = { t: '', lines: [] };
      }
      cur.t = plain(h[1]).trim() || cur.t;
    }
    cur.lines.push(raw);
  }
  if (said(cur.lines)) parts.push(cur);
  else if (parts.length) parts.at(-1).lines.push(...cur.lines);
  if (parts.length < 2) return [];
  // Each by a name of its own.
  const seen = new Map();
  return parts.map((p, i) => {
    const base = (p.t || FIRST_PART).slice(0, 80);
    const k = (seen.get(base) || 0) + 1;
    seen.set(base, k);
    return {
      i,
      t: k > 1 ? `${base} (${k})` : base,
      text: p.lines.join('\n').trim(),
    };
  });
}

/* Pauses, while it scrolls at a speed: a beat at each new paragraph, and
   a longer one at a heading (a new part) or a line that's only a
   [direction] to do, so the reader takes a breath and the next part is
   under the camera before its first word. */
export const PAUSE_PARA = 0.8;
export const PAUSE_DO = 1.4;
export const PAUSE_PART = 1.6;
/** How long the scroll holds before each word of script `script`
    (scriptOf's) is read, in seconds (0 where it doesn't). */
export function pausesOf(script) {
  const { words, lines } = script;
  const out = new Array(words.length).fill(0);
  for (let k = 1; k < words.length; k++) {
    let p = 0;
    for (let j = words[k - 1].line + 1; j < words[k].line; j++) {
      const l = lines[j];
      p = Math.max(
        p,
        l.kind === 'h'
          ? PAUSE_PART
          : l.kind === 'gap'
            ? PAUSE_PARA
            : l.parts.every((x) => x.i < 0)
              ? PAUSE_DO
              : 0,
      );
    }
    out[k] = p;
  }
  return out;
}

/* Where the reader is. */
/** The words of what was heard (any text), as normWord's. */
export const heardWords = (text) =>
  String(text || '')
    .split(/\s+/)
    .map(normWord)
    .filter(Boolean);
// The heard words matched at once, and how far around the reader's place
// they're looked for first.
const TAIL = 10;
const BACK = 24;
const AHEAD = 70;
/** The best match of heard words `H` in `W` (scriptOf's words) between
    `lo` and `hi`, nearest `at`: { score, end } (`end`: the index of the
    last script word matched), or null. A local alignment: words said that
    aren't in the script (ad libs) and script words skipped cost a point. */
function align(H, W, lo, hi, at) {
  const m = H.length;
  const n = hi - lo;
  if (!m || n <= 0) return null;
  let prev = new Float32Array(n + 1);
  let best = null;
  for (let i = 1; i <= m; i++) {
    const cur = new Float32Array(n + 1);
    for (let j = 1; j <= n; j++) {
      const s = wordMatch(H[i - 1], W[lo + j - 1].n, i === m);
      const v = Math.max(0, prev[j - 1] + s, prev[j] - 1, cur[j - 1] - 1);
      cur[j] = v;
      // Ending on a word matched; the latest heard counts a little more,
      // and so does being near where the reader was.
      if (v > 0 && s > 0) {
        const k = lo + j - 1;
        const rank = v + (i === m ? 0.5 : 0) - 0.02 * Math.abs(k + 1 - at);
        if (!best || rank > best.rank) best = { score: v, end: k, rank, i };
      }
    }
    prev = cur;
  }
  return best;
}
/** Where the reader is in script `script` (scriptOf's) having just said
    `heard` (the latest words heard, any text), when the next word to read
    was `at`: the next word to read now (`at` when it can't be told). A
    small slip back (a word said again) stays put; a bigger jump, back to
    read a line again or on past one skipped, needs more words matched. */
export function followTo(script, heard, at) {
  const W = script.words;
  const H = heardWords(heard).slice(-TAIL);
  if (!H.length || !W.length) return at;
  const lo = Math.max(0, Math.floor(at) - BACK);
  const hi = Math.min(W.length, Math.floor(at) + AHEAD);
  let got = align(H, W, lo, hi, at);
  // Only the first word or two heard: the next ones in the script.
  const few = H.length <= 2;
  if (got && got.score < (few ? 2 : 3.5)) got = null;
  // Not near: anywhere in the script, on more words.
  if (!got && H.length >= 4) {
    const far = align(H, W, 0, W.length, at);
    if (far && far.score >= 7) got = far;
  }
  if (!got) return at;
  const next = got.end + 1;
  if (next < at - 2 && got.score < 6) return at;
  if (next > at + 30 && got.score < 6) return at;
  return Math.min(W.length, next);
}

/* In time: a script timed as it was said (a video editor's clip recorded
   again, rerecord.js timedScript). */
// Each word lights this much before it was said (seconds).
export const EARLY = 0.12;
/** Where the reader is, In time, `secs` into a take of a script timed by
    `times` (rerecord.js timedScript's): the next word to read, with how far it is on
    to it (the scroll moves smoothly), each word lit EARLY before it was
    said. */
export function timedAt(times, secs) {
  const n = times.length;
  if (!n) return 0;
  const s = secs + EARLY;
  // The words started by now: binary search.
  let lo = 0,
    hi = n;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (times[m] <= s) lo = m + 1;
    else hi = m;
  }
  if (lo === 0 || lo >= n) return lo;
  const span = times[lo] - times[lo - 1];
  return (
    lo +
    (span > 0 ? Math.min(0.99, Math.max(0, (s - times[lo - 1]) / span)) : 0)
  );
}

// A gap this long to the next word (seconds, from the word before's start,
// or from the take's) is counted down, to wait for it.
export const WAIT_SHOWN = 2.5;
/** Whole seconds left to wait, In time, `secs` into a take of a script timed
    by `times`, when the next word is that far off; else 0. */
export function waitAt(times, secs) {
  const i = Math.floor(timedAt(times, secs));
  if (i >= times.length) return 0;
  const left = times[i] - secs;
  return left > 0 && times[i] - (i ? times[i - 1] : 0) >= WAIT_SHOWN
    ? Math.ceil(left)
    : 0;
}

/* In time, as it can be read: a voice (an AI one above all) rushes some
   words, a number or a name in a blink, and lit as it said them the
   teleprompter runs away from the reader. Each word lights no sooner after
   the one before than that one takes to say at a pace you can keep, a
   little after the original where it rushed, back on time at its next
   pause, so the take still fits. */
// Syllables a second words light at, at most…
export const PACE_SYL = 4;
// …or this much faster than the part's own pace, when it's said quicker.
export const PACE_OVER = 1.15;
// A gap from one word's start to the next this long has a pause in it: it
// says nothing of the part's pace.
const PACE_GAP = 1;
const DIGIT_SYL = [2, 1, 1, 1, 1, 1, 1, 2, 1, 1];
/** About how many syllables word `w` (as written) takes to say: its vowel
    sounds, a letter each for initials (MCP), numbers as they're read (5.5:
    five point five), at least 1. */
export function syllables(w) {
  const s = String(w || '');
  let n = 0;
  for (const part of s.split(/[-–—/]+/)) {
    const digits = part.replace(/[^0-9]/g, '');
    if (digits) {
      // Short ones digit by digit; longer, about as many as they've digits
      // and a bit (2026: twenty twenty-six).
      n +=
        digits.length <= 2
          ? [...digits].reduce((k, d) => k + DIGIT_SYL[d], 0)
          : Math.round(digits.length * 1.3);
      n +=
        (part.match(/\d[.,]\d/g) || []).filter((x) => x.includes('.')).length +
        (part.includes('%') ? 2 : 0) +
        (part.includes('$') ? 2 : 0);
    }
    const letters = part.replace(/[^A-Za-z]/g, '');
    if (!letters) continue;
    // Initials: a letter each (W three).
    if (
      letters.length <= 5 &&
      letters === letters.toUpperCase() &&
      (letters.length > 1 || digits)
    ) {
      n += [...letters].reduce((k, c) => k + (c === 'W' ? 3 : 1), 0);
      continue;
    }
    const low = letters.toLowerCase();
    let v = (low.match(/[aeiouy]+/g) || []).length;
    if (v > 1 && /[^aeiouy]e$/.test(low) && !/[^aeiouy]le$/.test(low)) v--;
    else if (v > 1 && /[^aeiouytd]ed$/.test(low)) v--;
    else if (v > 1 && /[^aeiouysxzhgc]es$/.test(low)) v--;
    n += Math.max(1, v);
  }
  return Math.max(1, n);
}
/** Script times `times` (when each word was said, timedScript's) for its
    words `texts` (as written), lit no faster than they can be read: each
    no sooner after the one before than that one's syllables take at
    PACE_SYL a second (or PACE_OVER the part's own pace, its words' middle
    one, if that's quicker),
    never before it was said. { times, lag }: `lag`, how much later than
    said its last word lights. */
export function readableTimes(times, texts) {
  const n = times.length;
  if (n < 2) return { times: [...times], lag: 0 };
  const syl = Array.from({ length: n }, (_, i) => syllables(texts[i]));
  // The part's own pace: its words' middle one (a rush doesn't move it).
  const paces = [];
  for (let i = 0; i < n - 1; i++) {
    const d = times[i + 1] - times[i];
    if (d > 0 && d < PACE_GAP) paces.push(syl[i] / d);
  }
  paces.sort((x, y) => x - y);
  const own = paces.length >= 5 ? paces[paces.length >> 1] : 0;
  const rate = Math.max(PACE_SYL, own * PACE_OVER);
  const out = [times[0]];
  for (let i = 1; i < n; i++)
    out.push(
      Math.round(Math.max(times[i], out[i - 1] + syl[i - 1] / rate) * 1000) /
        1000,
    );
  return {
    times: out,
    lag: Math.round((out[n - 1] - times[n - 1]) * 1000) / 1000,
  };
}
/** The words of script `script` (scriptOf's) as written, for
    readableTimes. */
export const wordTexts = (script) =>
  script.words.map((w) => script.lines[w.line]?.parts[w.part]?.t || w.n);

/* Learn (Prompter.jsx): a line at a time, learned before a take and said
   to the camera, its words gone while it records but for a cue. */
// Learning, it's as wide as this with eye contact on (under the camera,
// but a line's words on a few rows); a take's cue is PROMPTER_EYES wide.
export const LEARN_WIDTH = 560;
// Read through once this much faster than it's said.
export const LEARN_SPEED = 1.5;
// Pause at the line's end: this long after its last word's heard (and
// nothing more), the take pauses (seconds).
export const END_HOLD = 0.7;
// A line of more words than this is learned a few sentences at a time.
export const LEARN_WORDS = 36;
const ENDS = /[.!?…]["'’”)\]]*$/;
/** What's learned at a time in script `script` (scriptOf's): each line
    to read, a long one (over LEARN_WORDS) a few sentences at a time, with
    a line of [directions] before it, and the heading it's under; or, `whole`
    (a part of a clip recorded again), all of it at once: [{ head, lines:
    [[parts]], from, to }] (`from`, `to`: its first and last word read). */
export function learnUnits(script, whole = false) {
  const words = (l) => l.filter((x) => x.i >= 0);
  if (whole) {
    const lines = script.lines
      .filter((l) => l.kind === 'p')
      .map((l) => l.parts);
    const head = script.lines.find((l) => l.kind === 'h')?.parts[0].t || null;
    return script.words.length
      ? [{ head, lines, from: 0, to: script.words.length - 1 }]
      : [];
  }
  const units = [];
  let head = null,
    before = [];
  for (const l of script.lines) {
    if (l.kind === 'h') head = l.parts[0].t;
    if (l.kind !== 'p') continue;
    if (!words(l.parts).length) {
      before.push(l.parts);
      continue;
    }
    const chunks = [];
    if (words(l.parts).length <= LEARN_WORDS) chunks.push(l.parts);
    else {
      let chunk = [],
        n = 0;
      for (const x of l.parts) {
        chunk.push(x);
        if (x.i < 0) continue;
        n++;
        if (n >= 12 && ENDS.test(x.t)) {
          chunks.push(chunk);
          chunk = [];
          n = 0;
        }
      }
      if (chunk.length)
        words(chunk).length ? chunks.push(chunk) : chunks.at(-1).push(...chunk);
    }
    for (const c of chunks) {
      const w = words(c);
      units.push({ head, lines: [...before, c], from: w[0].i, to: w.at(-1).i });
      before = [];
    }
  }
  return units;
}
/** Reading `unit` through, `secs` in, LEARN_SPEED times as fast as it's
    said: the word being read (its index in the script), from `times` (a
    timed script's, rerecord.js timedScript) or else at `wpm`; past its
    last word, -1. */
export function throughAt(
  unit,
  secs,
  { times = null, wpm = PROMPTER_DEFAULTS.wpm } = {},
) {
  const n = unit.to - unit.from + 1;
  let k;
  if (times?.length > unit.to) {
    const t0 = times[unit.from];
    k =
      Math.floor(
        timedAt(
          times
            .slice(unit.from, unit.to + 1)
            .map((t) => (t - t0) / LEARN_SPEED),
          secs,
        ),
      ) - 1;
    // (Its last word, read for as long as the one before it took.)
    if (k === n - 1 && secs > (times[unit.to] - t0) / LEARN_SPEED + 0.6) k = n;
  } else k = Math.floor((secs * wpm * LEARN_SPEED) / 60);
  return k >= 0 && k < n ? unit.from + k : -1;
}
