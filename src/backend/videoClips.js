/* Clips: a long video's best moments cut into vertical shorts (shared by
   the studio and the server). The read video's words become numbered lines in
   20-minute windows; a finder (Claude Opus) proposes moments as 1–5 line pieces
   with an optional cold-open hook; an editor tightens each to the word, held by
   guards (it never drops a "not", never chops a sentence, a hook is a short
   cold open); then they're judged head to head, each pair both ways round
   (server/videoClips.js), and ranked by Bradley–Terry. Each clip is framed from
   the reading's shots: a screen with its speaker in a small camera window
   stacked, the screen over the face; else on its one face, else the whole
   picture over a blurred copy of itself. ClipsNode.jsx shows them; Keep makes
   each a 9:16 video edit (video/clipsEdit.js). */

export const CLIPS_MODEL = 'fil/video-clips';
export const CLIPS_CLAUDE = 'claude-opus-5-5';
export const CLIPS_COUNTS = [5, 10, 15];
export const CLIPS_LENGTHS = {
  auto: { label: 'Auto', s: [25, 90] },
  short: { label: 'Under 30 s', s: [12, 30] },
  mid: { label: '30–60 s', s: [30, 60] },
  long: { label: '60–90 s', s: [60, 90] },
};
// Rounds of head-to-head judging (each pair both ways round).
export const JUDGE_ROUNDS = 3;
// What a run is doing (its node's `run.step`), as the node says it.
export const CLIPS_STEP = {
  queued: 'Starting',
  find: 'Finding moments',
  edit: 'Cutting each to the word',
  judge: 'Judging them head to head',
  frame: 'Framing them 9:16',
};
/** Where node `item`'s clips are kept in workspace `ws`. */
// A run's clips, by its job: a Clips node copied (or its canvas) shows them
// too.
export const clipsPath = (ws, job) => `${ws}/clips/${job}.json`;

/* ---------- what it costs ---------- */

/** The most finding `count` clips in `secs` of video costs in USD: a
    finder call a 20-minute window (Opus, thinking), an editor call a
    candidate (half as many again as asked for), and head-to-head judging
    (JUDGE_ROUNDS rounds, each pair twice). */
export function clipsUsd(secs, count) {
  const windows = Math.max(1, Math.ceil((Number(secs) || 0) / 1110));
  const candidates = Math.ceil(count * 1.5);
  const judged = JUDGE_ROUNDS * Math.ceil(candidates / 2) * 2;
  return windows * 0.125 + candidates * 0.043 + judged * 0.011;
}
/** The most a run costs, in cents, as it's held while it runs; its cost is what
    it came to. */
export const clipsCredits = (secs, count) =>
  Math.max(10, Math.ceil(clipsUsd(secs, count) * 100 - 1e-6));

/* ---------- words, lines and windows ---------- */

/** Words people say, from a reading's [[text, start, end, voice]] (marks
    like ">>" and tags like "[Music]" or "(laughs)" aren't): [{ text, start, end }]. */
export function spoken(words = []) {
  const out = [];
  for (const w of words) {
    let text = String(w[0] ?? '')
      .replace(/>>/g, '')
      .trim();
    if (!text || /^[[(].*[\])]$/.test(text) || !/[\p{L}\p{N}]/u.test(text))
      continue;
    out.push({
      text: text.replace(/\s+/g, ' '),
      start: Number(w[1]) || 0,
      end: Number(w[2] ?? w[1]) || 0,
    });
  }
  return out;
}

// A line ends at sentence punctuation, a pause this long, or this many words.
const LINE_PAUSE = 0.7,
  LINE_WORDS = 28;
/** Words as numbered lines: [{ id, first, last, start, end, text }]. */
export function linesOf(words) {
  const lines = [];
  let first = 0;
  const close = (last) => {
    if (last < first) return;
    lines.push({
      id: lines.length,
      first,
      last,
      start: words[first].start,
      end: words[last].end,
      text: words
        .slice(first, last + 1)
        .map((w) => w.text)
        .join(' '),
    });
    first = last + 1;
  };
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1];
    if (
      words[i].start - prev.end >= LINE_PAUSE ||
      /[.!?]$/.test(prev.text) ||
      i - first >= LINE_WORDS
    )
      close(i - 1);
  }
  if (words.length) close(words.length - 1);
  return lines;
}

/** Windows of about `length` seconds over `lines` overlapping by
    `overlap`, as [first line, last line]; a short tail joins the last. */
export function windowsOf(
  lines,
  { length = 1200, overlap = 90, startAfter = 0 } = {},
) {
  if (!lines.length) return [];
  let start = Math.max(
    0,
    lines.findIndex((l) => l.start >= startAfter),
  );
  const out = [];
  while (start < lines.length) {
    const origin = lines[start].start;
    let end = start;
    while (end + 1 < lines.length && lines[end + 1].end - origin <= length)
      end++;
    if (
      end + 1 < lines.length &&
      lines.at(-1).end - lines[end].end < length * 0.25
    )
      end = lines.length - 1;
    out.push([start, end]);
    if (end >= lines.length - 1) break;
    let back = end;
    while (back > start && lines[end].end - lines[back].start < overlap) back--;
    start = Math.max(start + 1, back);
  }
  return out;
}

/** How many moments the finder looks for in a window of `span` seconds of
    a `secs`-second video, for `count` clips: the window's share of what a
    run judges (half as many again as asked for), never more than the
    stretch holds at the shortest `length` asked for. */
export function windowWant(count, span, secs, length = 'auto') {
  const share = Math.min(1, span / Math.max(span, Number(secs) || 0));
  const fits = Math.max(1, Math.floor(span / CLIPS_LENGTHS[length].s[0]));
  return Math.max(
    1,
    Math.min(fits, Math.ceil(Math.ceil(count * 1.5) * share - 1e-9)),
  );
}

/** `secs` as m:ss, or h:mm:ss past an hour. */
export function clock(secs) {
  const s = Math.max(0, Math.floor(Number(secs) || 0));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${m}:${String(r).padStart(2, '0')}`;
}
/** `L812 [41:07] text` rows for the finder. */
export const numberedLines = (lines, [a, b]) =>
  lines
    .slice(a, b + 1)
    .map((l) => `L${l.id} [${clock(l.start)}] ${l.text}`)
    .join('\n');
/** `[41:07] w4821:word w4822:word` rows for the editor, covering `spans`
    with `pad` seconds either side. */
export function numberedWords(words, lines, spans, pad = 12) {
  if (!spans.length) return '';
  const first = Math.min(...spans.map((s) => s.first)),
    last = Math.max(...spans.map((s) => s.last));
  const from = words[first].start - pad,
    to = words[last].end + pad;
  return lines
    .filter((l) => l.end >= from && l.start <= to)
    .map((l) => {
      const tokens = [];
      for (let i = l.first; i <= l.last; i++)
        tokens.push(`w${i}:${words[i].text}`);
      return `[${clock(l.start)}] ${tokens.join(' ')}`;
    })
    .join('\n');
}

/** Word spans covering line ranges [[a, b]] (clamped to `window` when given). */
export function spansOfLines(ranges, lines, window = null) {
  return ranges
    .map(([a, b]) => {
      let lo = Math.min(a, b),
        hi = Math.max(a, b);
      if (window) {
        lo = Math.max(lo, window[0]);
        hi = Math.min(Math.max(hi, window[0]), window[1]);
      }
      return lines[lo] && lines[hi]
        ? { first: lines[lo].first, last: lines[hi].last }
        : null;
    })
    .filter(Boolean);
}
/** Spans sorted, clamped, overlapping and touching ones joined. */
export function normalized(spans, n) {
  const out = [];
  for (const s of spans
    .filter((s) => n > 0 && Number.isFinite(s.first) && Number.isFinite(s.last))
    .map((s) => ({
      first: Math.min(Math.max(0, Math.min(s.first, s.last)), n - 1),
      last: Math.min(Math.max(0, Math.max(s.first, s.last)), n - 1),
    }))
    .sort((a, b) => a.first - b.first)) {
    const prev = out.at(-1);
    if (prev && s.first <= prev.last + 1)
      prev.last = Math.max(prev.last, s.last);
    else out.push({ ...s });
  }
  return out;
}
export const secondsOf = (spans, words) =>
  spans.reduce(
    (t, s) => t + Math.max(0, words[s.last].end - words[s.first].start),
    0,
  );
export const textOf = (spans, words) =>
  spans
    .flatMap((s) => words.slice(s.first, s.last + 1).map((w) => w.text))
    .join(' ');

/** Where span `s` plays in the source, padded into the pauses around it so
    no word is clipped: [start, end]. */
export function sourceRange(s, words, lead = 0.08, tail = 0.16) {
  const a = words[s.first],
    b = words[s.last];
  let start = a.start - lead;
  if (s.first > 0)
    start = Math.max(start, (words[s.first - 1].end + a.start) / 2);
  let end = b.end + tail;
  if (s.last + 1 < words.length)
    end = Math.min(end, (b.end + words[s.last + 1].start) / 2);
  return [Math.max(0, Math.min(start, a.start)), Math.max(end, b.end)];
}

/** Candidates without the ones whose window overlaps a better one's by
    more than half the shorter (the finder's windows overlap). */
export function dedupe(cands, words) {
  const span = (c) => [
    words[c.planned[0].first].start,
    words[c.planned.at(-1).last].end,
  ];
  const kept = [];
  for (const c of [...cands].sort(
    (a, b) => (b.scores?.overall || 0) - (a.scores?.overall || 0),
  )) {
    const [a0, a1] = span(c);
    const dup = kept.some((k) => {
      const [b0, b1] = span(k);
      const overlap = Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
      return overlap > 0.5 * Math.max(0.1, Math.min(a1 - a0, b1 - b0));
    });
    if (!dup) kept.push(c);
  }
  return kept;
}

/* ---------- the editor's guards ---------- */

const token = (t) =>
  String(t)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}']/gu, '');
const FILLER = new Set([
  'um',
  'uh',
  'uhm',
  'erm',
  'er',
  'ah',
  'hmm',
  'mm',
  'like',
  'so',
  'basically',
  'actually',
  'literally',
  'right',
  'okay',
  'ok',
  'yeah',
  'well',
]);
const PHRASES = new Set(['you know', 'i mean', 'kind of', 'sort of']);
const NEGATIONS = new Set([
  'not',
  'never',
  'no',
  'nor',
  "don't",
  "doesn't",
  "didn't",
  "can't",
  'cannot',
  "won't",
  "wouldn't",
  "shouldn't",
  "isn't",
  "aren't",
  "wasn't",
  "weren't",
  "haven't",
  "hasn't",
  "hadn't",
  'nothing',
  'nobody',
  'none',
]);
/** Puts back what the editor shouldn't have cut: one or two words that
    aren't filler or a stutter (a cut that small only chops the sentence),
    and a short gap with a "not" or "never" in it (dropping it can flip
    what was said). Asides, filler and false starts stay cut. */
export function guardedGaps(spans, words) {
  if (spans.length < 2) return spans;
  const out = [{ ...spans[0] }];
  for (const s of spans.slice(1)) {
    const prev = out.at(-1);
    const gap = [];
    for (let i = prev.last + 1; i < s.first; i++)
      gap.push(token(words[i].text));
    const near = new Set([
      token(words[prev.last].text),
      token(words[s.first].text),
    ]);
    const removable =
      gap.every((t) => FILLER.has(t) || near.has(t)) ||
      PHRASES.has(gap.join(' '));
    const flips = gap.length <= 4 && gap.some((t) => NEGATIONS.has(t));
    if (gap.length && ((gap.length <= 2 && !removable) || flips))
      prev.last = s.last;
    else out.push({ ...s });
  }
  return out;
}

/** Candidate `c` with the editor's `reply` ({ hook, keep, title,
    hook_text, emphasis }, word spans as { first, last }) taken where it
    stays near the plan: within 15 s of it, at least 5 s long, a hook at
    most 12 s; else the plan stands. */
export function applyEdit(c, reply, words) {
  if (!reply) return c;
  const from = words[c.planned[0].first].start - 15,
    to = words[c.planned.at(-1).last].end + 15;
  const inside = (s) =>
    words[s.first] &&
    words[s.last] &&
    words[s.first].start >= from &&
    words[s.last].end <= to;
  const keep = guardedGaps(
    normalized((reply.keep || []).filter(inside), words.length),
    words,
  );
  if (secondsOf(keep, words) < 5) return c;
  let hook = normalized((reply.hook || []).filter(inside), words.length);
  if (secondsOf(hook, words) > 12) hook = [];
  return {
    ...c,
    keep,
    hook,
    title: String(reply.title || '').trim() || c.title,
    hookText: String(reply.hook_text || '').trim() || c.hookText,
    emphasis: (reply.emphasis || []).filter((i) =>
      keep.some((s) => s.first <= i && i <= s.last),
    ),
  };
}
/** The spans a clip plays, in order: its hook, then what it keeps. */
export const playedOf = (c) => [
  ...(c.hook || []),
  ...(c.keep?.length ? c.keep : c.planned),
];

/* ---------- head to head ---------- */

/** One round's pairs: by strength now, each against the nearest it hasn't
    met (Swiss), one sitting out when there's an odd number. */
export function swissPairs(ids, strength, met) {
  const left = [...ids].sort((a, b) => (strength[b] || 0) - (strength[a] || 0));
  const pairs = [];
  while (left.length > 1) {
    const a = left.shift();
    let k = left.findIndex(
      (b) => !met.has(`${a}|${b}`) && !met.has(`${b}|${a}`),
    );
    if (k < 0) k = 0;
    const [b] = left.splice(k, 1);
    pairs.push([a, b]);
  }
  return pairs;
}
/** Each clip's Bradley–Terry strength from `games` ([winner, loser, w]:
    w 1 a win, 0.5 a tie), by the MM iteration, with a little prior so one
    that never lost stays finite. */
export function bradleyTerry(ids, games, rounds = 200) {
  const p = Object.fromEntries(ids.map((id) => [id, 1]));
  const wins = Object.fromEntries(ids.map((id) => [id, 0.1]));
  const met = new Map();
  const add = (a, b, n) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    met.set(k, (met.get(k) || 0) + n);
  };
  for (const [w, l, s] of games) {
    wins[w] += s;
    wins[l] += 1 - s;
    add(w, l, 1);
  }
  for (let r = 0; r < rounds; r++) {
    const next = {};
    for (const i of ids) {
      let den = 0.2 / (p[i] + 1);
      for (const [k, n] of met) {
        const [a, b] = k.split('|');
        if (a === i) den += n / (p[i] + p[b]);
        else if (b === i) den += n / (p[i] + p[a]);
      }
      next[i] = wins[i] / den;
    }
    const sum = Object.values(next).reduce((x, y) => x + y, 0) || 1;
    for (const i of ids) p[i] = (next[i] * ids.length) / sum;
  }
  return p;
}

/* ---------- framing and timing ---------- */

const PLACE = { left: 0.27, center: 0.5, right: 0.73 };
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
/** A box from the reading as Gemini draws one ([ymin, xmin, ymax, xmax],
    0–1000) as [x0, y0, x1, y1] shares of the picture; null for none. */
export function boxOf(b) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite))
    return null;
  const [y0, x0, y1, x1] = b.map((n) => clamp(n / 1000, 0, 1));
  return x1 - x0 >= 0.03 && y1 - y0 >= 0.03 ? [x0, y0, x1, y1] : null;
}
// A camera window at most this wide (or, with none drawn, a face at most
// this wide) is a bubble beside a screen, so the two are stacked.
const BUBBLE = 0.45,
  SMALL_FACE = 0.2;
// A face small in its window is closed in on until it's about this much
// of the width shown, at most twice as close.
const HEAD = 0.42;
/** Screen shot `s` with its one face in a small camera window, stacked
    (stackWith); null when it isn't, or the reading doesn't say where they
    are . */
function stackOf(s) {
  const head = boxOf(s.faces[0].box);
  const area = boxOf(s.screen_box);
  if (!head || !area) return null;
  const fw = head[2] - head[0],
    fh = head[3] - head[1];
  const x = (head[0] + head[2]) / 2,
    y = (head[1] + head[3]) / 2;
  const cam = boxOf(s.camera_box);
  // Its window, when one's drawn round it; else some room round the face.
  const win =
    cam && cam[0] <= x && x <= cam[2] && cam[1] <= y && y <= cam[3]
      ? cam
      : fw <= SMALL_FACE && [
          clamp(head[0] - fw * 0.7, 0, 1),
          clamp(head[1] - fh * 0.5, 0, 1),
          clamp(head[2] + fw * 0.7, 0, 1),
          clamp(head[3] + fh * 0.8, 0, 1),
        ];
  const k = win && stackWith(area, win, head);
  return k && { ...k, area, win: win.map(r3), head };
}
/** A screen (`area`) and a face (`head`) in camera window `win` stacked:
    the screen's box (clear of the window's `edge`, when it sits on one side
    of it), the box the face is shown from (its window, closed in on a small
    face) and the face's middle ({ screen, face, x, y }, shares of the
    picture); null when the window's too wide for a bubble or the screen
    too narrow. */
function stackWith(area, win, head, edge = win) {
  if (win[2] - win[0] > BUBBLE) return null;
  let screen = area;
  // The screen without the window over its side.
  if (
    edge[2] > screen[0] &&
    edge[0] < screen[2] &&
    edge[3] > screen[1] &&
    edge[1] < screen[3]
  ) {
    const [l, r] =
      (edge[0] + edge[2]) / 2 < (screen[0] + screen[2]) / 2
        ? [edge[2], screen[2]]
        : [screen[0], edge[0]];
    if (r - l >= (screen[2] - screen[0]) / 2)
      screen = [l, screen[1], r, screen[3]];
  }
  if (screen[2] - screen[0] < 0.25) return null;
  const x = (head[0] + head[2]) / 2,
    y = (head[1] + head[3]) / 2;
  const z = clamp((head[2] - head[0]) / HEAD / (win[2] - win[0]), 0.5, 1);
  const w = (win[2] - win[0]) * z,
    h = (win[3] - win[1]) * z;
  const x0 = clamp(x - w / 2, win[0], win[2] - w),
    y0 = clamp(y - h * 0.45, win[1], win[3] - h);
  return {
    screen: screen.map(r3),
    face: [x0, y0, x0 + w, y0 + h].map(r3),
    x: r3(x),
    y: r3(y),
  };
}
/** Stacked piece `p` framed from what's found in the video's frames
    (clipsBubble.js): the camera bubble (`win` and `edge`, bubbleIn's)
    instead of the reading's window, when it can be stacked, and its screen
    no bigger than `screen` (screenIn's, clear of the desktop round it). */
export function restack(p, { win, edge, screen }) {
  if (p.fit !== 'stack') return p;
  const k = win && p.area && p.head && stackWith(p.area, win, p.head, edge);
  const q = k ? { ...p, ...k, win: win.map(r3) } : p;
  if (!screen) return q;
  const s = q.screen.map((n, i) =>
    r3((i < 2 ? Math.max : Math.min)(n, screen[i])),
  );
  return s[2] - s[0] >= 0.25 && s[3] - s[1] >= 0.25 ? { ...q, screen: s } : q;
}

/** How the stretch of the reading's shots playing at `t` is framed:
    { fit: 'stack', screen, face, x, y, area, win, head }, a screen with its
    one face in a small camera window, the screen over the face
    (video/clipsEdit.js stackIn; `area`, `win` and `head` are the reading's
    screen, window and face, for restack); { fit: 'crop', x, head } on its
    one face (x 0–1 across the picture; `head` the reading's box round it,
    where it drew one, for where to look for it in the frames); else
    { fit: 'fit' }: the whole picture over a blurred copy of itself. */
export function frameAt(shots = [], t) {
  const s =
    shots.find((x) => x.start <= t && t < x.end) ||
    shots.reduce(
      (best, x) =>
        !best ||
        Math.abs((x.start + x.end) / 2 - t) <
          Math.abs((best.start + best.end) / 2 - t)
          ? x
          : best,
      null,
    );
  const faces = s?.faces || [];
  if (s?.screen && faces.length === 1) {
    const k = stackOf(s);
    if (k) return { fit: 'stack', ...k };
  }
  // Where its face's middle is (`cx`, in readings since Clips), else roughly.
  const cx = typeof faces[0]?.cx === 'number' ? faces[0].cx : NaN;
  if (s && !s.screen && faces.length === 1) {
    const head = boxOf(faces[0].box);
    return {
      fit: 'crop',
      x:
        Number.isFinite(cx) && cx >= 0 && cx <= 1
          ? Math.round(Math.min(0.95, Math.max(0.05, cx)) * 1000) / 1000
          : (PLACE[faces[0].x] ?? 0.5),
      ...(head ? { head: head.map(r3) } : {}),
    };
  }
  return { fit: 'fit' };
}
// Whether framings `a` and `b` look the same: stacked ones within a few
// hundredths, so a box the reading drew a little differently doesn't cut.
function sameFrame(a, b) {
  if (a.fit !== b.fit) return false;
  if (a.fit !== 'stack') return a.x === b.x;
  const near = (p, q) => p.every((n, i) => Math.abs(n - q[i]) <= 0.03);
  return (
    near(a.screen, b.screen) &&
    near(a.face, b.face) &&
    near([a.x, a.y], [b.x, b.y])
  );
}

// Pieces `s` to `e` seconds of the source, played from `at`, onto `pieces`:
// split where the reading's shots change framing, one piece while the
// framing stays the same.
function framedFrom(pieces, s, e, at, shots) {
  const cuts = shots
    .map((x) => x.start)
    .filter((x) => x > s + 0.25 && x < e - 0.25)
    .sort((a, b) => a - b)
    .filter((x, i, a) => !i || x - a[i - 1] >= 0.25);
  const edges = [s, ...cuts, e];
  for (let k = 0; k < edges.length - 1; k++) {
    const f = frameAt(shots, (edges[k] + edges[k + 1]) / 2);
    const prev = pieces.at(-1);
    if (k && prev && sameFrame(prev, f))
      prev.e = Math.round(edges[k + 1] * 1000) / 1000;
    else
      pieces.push({
        s: Math.round(edges[k] * 1000) / 1000,
        e: Math.round(edges[k + 1] * 1000) / 1000,
        at: Math.round((at + edges[k] - s) * 1000) / 1000,
        ...f,
      });
  }
}

/** A whole video (Reframe), `secs` long, laid out as a clip is: its pieces
    from start to end, framed as its reading's shots are, and what's said
    (`words`, spoken's) at their times ([text, t0, t1, 0]). */
export function reframeOf(words, shots = [], secs) {
  const end = Math.max(Number(secs) || 0, words.at(-1)?.end || 0);
  const pieces = [];
  if (end > 0) framedFrom(pieces, 0, Math.round(end * 1000) / 1000, 0, shots);
  return {
    id: 'reframe',
    pieces,
    words: words.map((w) => [
      w.text,
      r3(w.start),
      r3(Math.max(w.start + 0.02, w.end)),
      0,
    ]),
    secs: Math.round(end * 1000) / 1000,
  };
}

/** Clip `c` laid out in time: its pieces of the source in play order,
    split where the reading's shots change framing ({ s, e, at, ...frameAt }),
    its words on its own clock ([text, t0, t1, emphasis]), and its length. */
export function layoutOf(c, words, shots = []) {
  const pieces = [],
    out = [];
  let at = 0;
  const emph = new Set(c.emphasis || []);
  for (const span of playedOf(c)) {
    const [s, e] = sourceRange(span, words);
    const firstPiece = pieces.length;
    framedFrom(pieces, s, e, at, shots);
    at += e - s;
    for (let i = span.first; i <= span.last; i++) {
      const w = words[i];
      const p =
        pieces.slice(firstPiece).findLast((x) => x.s <= w.start + 0.001) ||
        pieces[firstPiece];
      const t0 = p.at + Math.max(0, w.start - p.s),
        t1 = p.at + Math.min(p.e - p.s, Math.max(0, w.end - p.s));
      out.push([
        w.text,
        Math.round(t0 * 1000) / 1000,
        Math.round(Math.max(t0 + 0.02, t1) * 1000) / 1000,
        emph.has(i) ? 1 : 0,
      ]);
    }
  }
  return {
    pieces,
    words: out.sort((a, b) => a[1] - b[1]),
    secs: Math.round(at * 1000) / 1000,
  };
}

/** Clip `c` with each stacked piece cut where what's found in its frames
    changes (`spans`, by piece: [{ s, e, win, edge, screen }] in source
    seconds, clipsBubble.js bubbleSpans; `win` and `screen` null where none
    was found) and framed from it. */
export function bubbleSplit(c, spans = []) {
  const pieces = [];
  c.pieces.forEach((p, k) => {
    if (p.fit !== 'stack' || !spans[k]?.length) return pieces.push(p);
    for (const sp of spans[k]) {
      const s = Math.max(p.s, sp.s),
        e = Math.min(p.e, sp.e);
      if (e - s < 0.04) continue;
      const q = {
        ...(sp.win || sp.screen ? restack(p, sp) : p),
        s: r3(s),
        e: r3(e),
        at: r3(p.at + (s - p.s)),
      };
      const prev = pieces.at(-1);
      // Running on from the one before in the same framing: one piece,
      // its screen what both show (a desktop's strip is a few hundredths).
      if (
        prev &&
        Math.abs(prev.e - q.s) < 0.002 &&
        Math.abs(prev.at + prev.e - prev.s - q.at) < 0.002 &&
        sameFrame(prev, q)
      ) {
        prev.e = q.e;
        if (prev.fit === 'stack')
          prev.screen = prev.screen.map((n, i) =>
            (i < 2 ? Math.max : Math.min)(n, q.screen[i]),
          );
      } else pieces.push(q);
    }
  });
  return { ...c, pieces };
}

/** Captions of at most `most` words and about `chars` characters, broken
    after sentence ends and pauses: [{ t0, t1, words: [[text, t0, t1, emph]] }]. */
export function captionsOf(words, { most = 3, chars = 16 } = {}) {
  const out = [];
  let cur = [];
  for (const w of words) {
    const prev = cur.at(-1);
    if (prev) {
      const len = cur.reduce((n, x) => n + x[0].length + 1, 0) + w[0].length;
      if (
        cur.length >= most ||
        len > chars ||
        w[1] - prev[2] > 0.45 ||
        /[.!?,;:]$/.test(prev[0])
      ) {
        out.push({ t0: cur[0][1], t1: prev[2], words: cur });
        cur = [];
      }
    }
    cur.push(w);
  }
  if (cur.length) out.push({ t0: cur[0][1], t1: cur.at(-1)[2], words: cur });
  return out;
}
