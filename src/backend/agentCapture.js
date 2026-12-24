/* What Fil's agent captures of the person's screen (the canvas chat's
   capture, server/chat.js): a recording or a screenshot of Fil's own
   window, a whole screen, another app's window, or a region of a screen
   the person drags. The chat shows it as a card (CaptureCard.jsx), and
   nothing is recorded until the person presses Start there: that's their
   yes, every time (approvals.js counts it as outward), and the browser's
   own picker asks which. A region is dragged over a picture of the screen.
   A recording lands on the canvas as a screen recording node
   (video/recNode.js), a region as the whole screen shown cropped to it
   (screenFx.js); a screenshot as a picture. */

export const CAPTURE_KINDS = ['record', 'screenshot'];
export const CAPTURE_TARGETS = ['fil', 'screen', 'app', 'region'];
// The longest a recording the agent asks for runs by itself, in seconds
// (without one it runs until it's stopped).
export const CAPTURE_MOST_S = 600;
export const CAPTURE_LEAST_S = 3;
// The smallest region, as a share of the screen across and down.
export const REGION_LEAST = 0.04;

const clip = (t, n) =>
  String(t ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/* What Claude is told (server/chat.js BRIEF and Fields). The field is a
   JSON string, as actions are, which keeps the reply's schema small. */
export const CAPTURE_RULES = `- Screen capture: you can record the person's screen or take a screenshot of it through Fil, with capture: Fil's own window (target "fil"), a whole screen ("screen"), another app's window by its name ("app", with app its name: "Safari", "Figma"), or a region of a screen they drag ("region"). The chat shows it as a card, and nothing is recorded until they press Start there and pick it in the browser's picker. A recording lands on the canvas as a screen recording node (they make its video there, zoomed in where it was clicked), a screenshot as a picture. A recording runs for seconds when you give them, else until they stop it. Say in your reply what the card records, never that it's recorded.`;
export const CAPTURE_FIELD = `- capture: a recording or a screenshot of the screen (see Screen capture), as JSON: {"kind":"record","target":"fil","app":"","seconds":30,"name":"Fil demo"}; kind "record" or "screenshot", seconds 3 to 600 or 0 for until they stop it, name what it's called on the canvas. "" for none. It goes with make true or false.`;

/** A reply's capture as the chat keeps it, or null for none: { kind,
    target, app? (the app or window to record, by name), seconds? (a
    recording's length; none: until it's stopped), name (what it's called
    on the canvas) }. `raw`: the reply's field, its JSON or the object. */
export function captureOfReply(raw) {
  if (typeof raw === 'string') {
    try {
      raw = raw.trim() ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || !CAPTURE_KINDS.includes(raw.kind))
    return null;
  const app = clip(raw.app, 60);
  const target = CAPTURE_TARGETS.includes(raw.target) ? raw.target : 'fil';
  const out = { kind: raw.kind, target };
  // An app's window without the app's name: the person picks one.
  if (target === 'app' && app) out.app = app;
  if (raw.kind === 'record') {
    const s = Math.round(Number(raw.seconds) || 0);
    if (s > 0)
      out.seconds = Math.max(CAPTURE_LEAST_S, Math.min(CAPTURE_MOST_S, s));
  }
  const name = clip(raw.name, 60);
  if (name) out.name = name;
  return out;
}

/** `secs` as "30 s", "2 min" or "1 min 30 s". */
export function lengthText(secs) {
  const s = Math.round(secs);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60),
    r = s % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}

/** What capture `c` is of, in words: "Fil’s window", "the screen", "the
    Safari window", "a window", "a region of the screen". */
export function targetText(c) {
  if (c.target === 'fil') return 'Fil’s window';
  if (c.target === 'screen') return 'the screen';
  if (c.target === 'region') return 'a region of the screen';
  return c.app ? `the ${c.app} window` : 'a window';
}

/** The card's title for capture `c`: "Record Fil’s window for 30 s",
    "Screenshot of the screen". */
export function captureTitle(c) {
  const what = targetText(c);
  if (c.kind === 'screenshot') return `Screenshot of ${what}`;
  const how = c.seconds ? ` for ${lengthText(c.seconds)}` : '';
  return `Record ${what}${how}`;
}

/** How a recording of `c` ends, said under its title. */
export function captureEnds(c) {
  if (c.kind === 'screenshot')
    return c.target === 'region' ? 'You drag the area to keep.' : '';
  return c.seconds
    ? `Stops after ${lengthText(c.seconds)}, or when you stop it.`
    : 'Records until you stop it.';
}

/** The past line a reply's capture adds to what Claude reads of it. */
export function capturePast(c, done) {
  if (!c) return '';
  return `\n\n[Capture proposed: ${captureTitle(c)}${done ? ', done: it’s on the canvas' : ', not started'}]`;
}

/** Region `r` ({ x, y, w, h } in pixels of a `W` × `H` picture) as a
    clip's crop (frame.js cropOf: [x0, y0, x1, y1], shares), or null when
    it's too small to keep. */
export function regionCrop(r, W, H) {
  if (!r || !(W > 0) || !(H > 0)) return null;
  const c = (v) => Math.max(0, Math.min(1, v));
  const x0 = c(Math.min(r.x, r.x + r.w) / W),
    y0 = c(Math.min(r.y, r.y + r.h) / H),
    x1 = c(Math.max(r.x, r.x + r.w) / W),
    y1 = c(Math.max(r.y, r.y + r.h) / H);
  if (x1 - x0 < REGION_LEAST || y1 - y0 < REGION_LEAST) return null;
  const r4 = (v) => Math.round(v * 10000) / 10000;
  return [r4(x0), r4(y0), r4(x1), r4(y1)];
}
