/* Reading a video (shared by the studio and the server): what's said, by
   whom and with what sounds (ElevenLabs Scribe, by voice), what's seen
   (Google Gemini over its picture: its shots, the people in them, the
   screen), and from both, what it is, what it's about, its topics and the
   tools that fit it (Claude). server/videoRead.js runs it in the
   background; the whole reading is kept by file (READ_PATH), its summary
   on the node that asked (`c.read`), which VideoReading.jsx shows. */

export const READ_MODEL = 'fil/video-read';
// What the summary's model is; Gemini reads the picture.
export const READ_CLAUDE = 'claude-sonnet-5-5';
export const READ_GEMINI = 'gemini-3.8-flash';
// Gemini takes files up to 2 GB: a larger video is read by what's said.
export const LOOK_MAX = 2 * 1024 ** 3;
// Gemini watches this much of a video in one ask (its context holds about
// four hours at half a frame a second, with the sound): a longer one is
// watched in even stretches of at most this, all at once (lookSpans), and
// what it saw in each is joined (joinLooks).
export const LOOK_SPAN = 2 * 3600;
// The longest video read: 5 hours.
export const READ_MAX_S = 5 * 3600;

/** Where file `asset`'s reading is kept in workspace `ws`. */
export const readPath = (ws, asset) => `${ws}/reads/${asset}.json`;

/** What reading `secs` of video costs at most, in USD: Scribe's $0.22 an
    hour, Gemini's picture at half a frame a second and its sound (about
    $0.30 an hour), and Claude's summary (a few cents, more for a long
    one). A run holds this and is charged what it came to. */
export function readUsd(secs) {
  const h = Math.max(60, Number(secs) || 0) / 3600;
  return h * 0.22 + h * 0.3 + 0.03 + h * 0.04;
}
/** The most reading `secs` costs, in cents, as it's held while it runs (a
    minute at least). */
export const readCredits = (secs) =>
  Math.max(3, Math.ceil(readUsd(secs) * 100 * 1.1 - 1e-6));

export const KINDS = {
  podcast: 'Podcast',
  interview: 'Interview',
  talking: 'Talking head',
  presentation: 'Presentation',
  screen: 'Screen recording',
  tutorial: 'Tutorial',
  vlog: 'Vlog',
  event: 'Event',
  gameplay: 'Gameplay',
  music: 'Music video',
  film: 'Film',
  other: 'Video',
};
export const KIND_IDS = Object.keys(KINDS);
// The tools a reading may suggest: `ready` ones open now (in the video
// editor); the rest are on their way (the Video tools plan).
export const TOOLS = {
  clips: { label: 'Clips', ready: true },
  captions: { label: 'Captions', ready: true },
  reframe: { label: 'Reframe', ready: true },
  tighten: { label: 'Tighten', ready: true },
  clean: { label: 'Clean sound', ready: true },
  translate: { label: 'Translate', ready: true },
};
export const TOOL_IDS = Object.keys(TOOLS);

/** `secs` as m:ss, or h:mm:ss past an hour. */
export function stamp(secs) {
  const s = Math.max(0, Math.floor(Number(secs) || 0));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${m}:${String(r).padStart(2, '0')}`;
}

/** Each voice's share of what's said, most first: [{ id, secs, share }]
    from words [[text, start, end, voice]]. */
export function voicesOf(words = []) {
  const by = new Map();
  let all = 0;
  for (const [, a, b, v] of words) {
    const d = Math.max(0, (b ?? a) - a);
    if (v == null) continue;
    by.set(v, (by.get(v) || 0) + d);
    all += d;
  }
  return [...by]
    .map(([id, secs]) => ({
      id: String(id),
      secs: Math.round(secs),
      share: all ? Math.round((secs / all) * 100) / 100 : 0,
    }))
    .sort((a, b) => b.secs - a.secs);
}

/** Words as lines for reading: a new line when the voice changes, after a
    pause of `gap` seconds, or past `most` words: [{ at, voice, text }]. */
export function linesOf(words = [], { gap = 1.2, most = 60 } = {}) {
  const out = [];
  let cur = null;
  for (const [text, a, b, v] of words) {
    const t = String(text || '').trim();
    if (!t) continue;
    const voice = v == null ? null : String(v);
    if (!cur || cur.voice !== voice || a - cur.end > gap || cur.n >= most) {
      cur = { at: a, end: b ?? a, voice, text: t, n: 1 };
      out.push(cur);
    } else {
      cur.text += (/^[,.!?;:%)\]]/.test(t) ? '' : ' ') + t;
      cur.end = b ?? a;
      cur.n++;
    }
  }
  return out.map(({ at, voice, text }) => ({ at, voice, text }));
}

/** Lines as the transcript Claude reads: "[12:04] speaker_1: …". */
export const transcriptText = (lines) =>
  lines
    .map(
      (l) =>
        `[${stamp(l.at)}] ${l.voice != null ? `speaker_${l.voice.replace(/^speaker_/, '')}` : 'voice'}: ${l.text}`,
    )
    .join('\n');

const clip = (t, n) =>
  String(t ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
/** A reading's summary, as its node keeps it (small: a node holds 16 KB):
    what it is, about, people, speakers named with their share, topics,
    shots, sounds and the tools that fit. */
export function summaryOf({
  secs,
  voices = [],
  look = null,
  sum = {},
  events = [],
}) {
  const names = new Map(
    (sum.speakers || []).map((s) => [String(s.id).replace(/^speaker_/, ''), s]),
  );
  return {
    kind: KIND_IDS.includes(sum.kind)
      ? sum.kind
      : KIND_IDS.includes(look?.kind)
        ? look.kind
        : 'other',
    title: clip(sum.title, 80),
    about: clip(sum.about, 300),
    secs: Math.round(secs || 0),
    people: Math.max(0, Math.min(99, Number(look?.people) || 0)),
    speakers: voices.slice(0, 6).map((v) => {
      const s = names.get(v.id.replace(/^speaker_/, ''));
      return {
        id: v.id,
        ...(s?.name ? { name: clip(s.name, 40) } : {}),
        ...(s?.role ? { role: clip(s.role, 30) } : {}),
        share: v.share,
      };
    }),
    topics: (sum.topics || []).slice(0, 10).map((t) => ({
      at: Math.max(0, Math.round(Number(t.at) || 0)),
      title: clip(t.title, 60),
    })),
    shots: look
      ? {
          n: Math.max(0, Number(look.cuts) || (look.shots || []).length),
          seen: clip(look.seen, 140),
        }
      : null,
    sounds: [...new Set(events.map((e) => e[0]))]
      .slice(0, 5)
      .map((e) => clip(e, 24)),
    moments: Math.max(0, Math.min(99, Math.round(Number(sum.moments) || 0))),
    tools: (sum.tools || [])
      .filter((t) => TOOL_IDS.includes(t.id))
      .slice(0, 4)
      .map((t) => ({ id: t.id, why: clip(t.why, 90) })),
    lang: clip(sum.lang, 24),
  };
}

/** The line a reading's node says while it runs, by its step. */
export const READ_STEP = {
  queued: 'Starting',
  words: 'Listening and watching',
  sum: 'Writing what it’s about',
};

// A read its node hasn't heard from in this long has stopped (a run tells
// it at least every quarter hour): it shows as failed, to start again.
export const READ_QUIET_MS = 20 * 60e3;
/** Node content `c`'s read as it stands: one gone quiet past READ_QUIET_MS
    has failed, and what it held is let go (the studio's sweep). */
export function readOf(c, now = Date.now()) {
  const r = c?.read;
  if (
    !r ||
    !['queued', 'reading'].includes(r.status) ||
    now - Date.parse(r.at || 0) <= READ_QUIET_MS
  )
    return r;
  return { ...r, status: 'failed', err: 'It stopped before it finished.' };
}

/** The stretches [from, to], in seconds, Gemini watches `secs` of video
    in: the whole, or even stretches of at most LOOK_SPAN. */
export function lookSpans(secs) {
  const s = Math.max(0, Number(secs) || 0);
  const n = Math.max(1, Math.ceil(s / LOOK_SPAN));
  return Array.from({ length: n }, (_, i) => [
    Math.round((s * i) / n),
    i === n - 1 ? Math.ceil(s) : Math.round((s * (i + 1)) / n),
  ]);
}
/** What Gemini saw in a video's stretches (`spans`, lookSpans'), as one
    look: `looks` has each stretch's (null or false where it wasn't
    watched), its shots on the video's own clock, in order; null when none
    was watched. */
export function joinLooks(looks = [], spans = []) {
  const got = spans
    .map((span, i) => looks[i] && { look: looks[i], span })
    .filter(Boolean);
  if (!got.length) return null;
  if (spans.length === 1) return got[0].look;
  const shots = got.flatMap(({ look, span: [from, to] }) => {
    const all = (look.shots || []).filter(
      (s) => Number.isFinite(s?.start) && Number.isFinite(s?.end),
    );
    // Times counted from the stretch's own start move on to the video's.
    const own =
      from > 0 &&
      all.length > 0 &&
      all.every((s) => s.end <= to - from + 5) &&
      all.some((s) => s.start < from - 5);
    return all
      .map((s) =>
        own ? { ...s, start: s.start + from, end: s.end + from } : s,
      )
      .map((s) => ({
        ...s,
        start: Math.max(from, s.start),
        end: Math.min(to, s.end),
      }))
      .filter((s) => s.end > s.start);
  });
  // The kind it's longest.
  const kinds = new Map();
  for (const { look, span } of got)
    kinds.set(look.kind, (kinds.get(look.kind) || 0) + span[1] - span[0]);
  return {
    kind: [...kinds].sort((a, b) => b[1] - a[1])[0][0],
    people: Math.max(...got.map((g) => Number(g.look.people) || 0)),
    layout: got[0].look.layout,
    seen: got[0].look.seen,
    cuts: got.reduce((n, g) => n + (Number(g.look.cuts) || 0), 0),
    shots,
  };
}
