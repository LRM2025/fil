/* Presenter view (PresenterView.jsx), as Keynote's presenter display: the
   audience sees only the slides (Present.jsx, full screen on another
   screen where the browser can place it), and the presenter a window of
   their own with the slide showing, what the next click brings, their
   notes, a timer and the controls. These are its sums, apart from the
   page so they can be checked. */
import * as D from '../decks.js';

/** How many of slide `s`'s build groups are in once `step` of them are and
    the ones that come in by themselves after them have too: a slide's
    builds run on their own (on its arrival, or after a click) until the
    next one that waits for a click. */
export function settledStep(s, step = 0) {
  const gs = s ? D.buildSteps(s) : [];
  let n = Math.max(0, Math.min(step, gs.length));
  while (n < gs.length && !gs[n].click) n++;
  return n;
}

/** The ids of slide `s`'s elements still to come in with `shown` build
    groups in. */
export function waitingEls(s, shown) {
  const out = new Set();
  (s ? D.buildSteps(s) : []).forEach((g, i) => {
    if (i >= shown)
      for (const it of g.items) if (it.kind !== 'play') out.add(it.el);
  });
  return out;
}

/** What the next click shows, at slide `i` of `slides` (the slides shown,
    D.shownSlides) with `step` build groups in: the next build on this
    slide ({ slide, at: i, step, build, builds }: build `build` of the
    slide's `builds` clicks), or the next slide as it arrives
    ({ slide, at: i + 1, step }), or null after the last. */
export function upNext(slides, i, step) {
  const s = slides[i];
  if (!s) return null;
  const gs = D.buildSteps(s);
  const now = settledStep(s, step);
  if (now < gs.length) {
    const clicks = gs.filter((g) => g.click).length;
    const build = gs.slice(0, now + 1).filter((g) => g.click).length;
    return {
      slide: s,
      at: i,
      step: settledStep(s, now + 1),
      build,
      builds: clicks,
    };
  }
  const n = slides[i + 1];
  return n ? { slide: n, at: i + 1, step: settledStep(n, 0) } : null;
}

/** `ms` as the presenter's timer shows it: 0:00, 4:05, 1:02:03. */
export function clockOf(ms) {
  const t = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(t / 3600),
    m = Math.floor((t % 3600) / 60),
    s = t % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** The screens presenter view uses, where the browser can tell (Chrome
    and Edge's Window Management, asked once): `here`, the screen this
    window is on, and `other`, the biggest of the rest (a projector, a TV).
    The slides go on `audience`, the other screen, and the presenter's
    window on `presenter`, this one; `swap` turns them round. Null with one
    screen, in a browser that can't tell, or when it wasn't allowed. `w`:
    the window. */
export async function presenterScreens(
  w = globalThis.window,
  { swap = false } = {},
) {
  if (!w?.screen?.isExtended || typeof w.getScreenDetails !== 'function')
    return null;
  try {
    const p = await w.navigator?.permissions
      ?.query({ name: 'window-management' })
      .catch(() => null);
    if (p?.state === 'denied') return null;
    const d = await w.getScreenDetails();
    const here = d?.currentScreen;
    const others = (d?.screens || []).filter((s) => s !== here);
    if (!here || !others.length) return null;
    const other = others.reduce((a, b) =>
      b.width * b.height > a.width * a.height ? b : a,
    );
    return swap
      ? { here, other, audience: here, presenter: other }
      : { here, other, audience: other, presenter: here };
  } catch {
    return null;
  }
}

/** Whether a second screen is connected, where the browser says (Chrome
    and Edge): true, false, or null when it can't tell. */
export function twoScreens(w = globalThis.window) {
  const x = w?.screen?.isExtended;
  return typeof x === 'boolean' ? x : null;
}

/** Whether the room sees what the presenter shares (`share`: { shown,
    whole }) rather than the slide: while it's shown, and for a whole
    screen only while the presenter is `away` from presenter view (in the
    app they're showing), so the room never sees the notes. */
export function roomSeesShare(share, away) {
  return !!share?.shown && (!share.whole || !!away);
}

/** Where point `p` ({ x, y } from its top left) on the room's live
    picture (roomLive.js) falls in the slides' window: the picture drawn
    `box` ({ w, h }) fitted whole, from a video `video` ({ w, h }) of a
    window whose page is `room` ({ w, h }, CSS px). A window's picture may
    have a bar above its page (the browser's, out of full screen): what it
    has more than the page, down. { x, y } in the page, or null off it. */
export function roomPoint(p, box, video, room) {
  if (
    !p ||
    !box?.w ||
    !box?.h ||
    !video?.w ||
    !video?.h ||
    !room?.w ||
    !room?.h
  )
    return null;
  const k = Math.min(box.w / video.w, box.h / video.h);
  const vx = (p.x - (box.w - video.w * k) / 2) / k,
    vy = (p.y - (box.h - video.h * k) / 2) / k;
  const s = video.w / room.w;
  const bar = Math.max(0, video.h - room.h * s);
  const x = vx / s,
    y = (vy - bar) / s;
  return x < 0 || y < 0 || x > room.w || y > room.h ? null : { x, y };
}

/** A screen's name as the presenter reads it: the browser's own label
    (Window Management's), else what kind of screen it is. */
export function screenName(s) {
  const l = typeof s?.label === 'string' ? s.label.trim() : '';
  if (l) return l;
  if (s?.isInternal === true) return 'Built-in display';
  if (s?.isInternal === false) return 'External display';
  return 'Other screen';
}

/* Presenter view's layouts, as Keynote's presenter display can be set:
   `notes`, the notes big beside the slide showing and the next one (the
   first one people see); `prompt`, the notes as big as a teleprompter
   with the slides small at the side; `slide`, the slide showing big with
   the notes in a column. Each keeps its own notes size. */
export const LAYOUTS = ['notes', 'prompt', 'slide'];
export const NOTES_SIZE = { notes: 38, prompt: 48, slide: 20 };
export const NOTES_MIN = 14,
  NOTES_MAX = 72;
const PREFS_KEY = 'fil.presenter';
const OLD_SIZE_KEY = 'fil.presenterNotes';
const clampSize = (n, d) =>
  Number.isFinite(+n) && +n > 0
    ? Math.max(NOTES_MIN, Math.min(NOTES_MAX, Math.round(+n)))
    : d;

/** Presenter view's settings, kept in this browser (`store`, its
    localStorage): the layout, each layout's notes size, `auto` (Present
    goes to presenter view by itself while a second screen is connected),
    `swap` (the slides on this screen, the notes on the other) and
    `windowed` (a show in Fil's own window plays in it, not full screen:
    the last pick of Full screen or In window in either view's bar). */
export function presenterPrefs(store = globalThis.localStorage) {
  let p = {},
    old = null;
  try {
    p = JSON.parse(store?.getItem(PREFS_KEY) || '{}') || {};
    old = store?.getItem(OLD_SIZE_KEY);
  } catch {
    /* a private window, or not JSON */
  }
  const sizes = {};
  for (const l of LAYOUTS)
    sizes[l] = clampSize(
      p.sizes?.[l],
      l === 'slide' && old ? clampSize(old, NOTES_SIZE.slide) : NOTES_SIZE[l],
    );
  return {
    layout: LAYOUTS.includes(p.layout) ? p.layout : 'notes',
    sizes,
    auto: p.auto !== false,
    swap: p.swap === true,
    windowed: p.windowed === true,
  };
}

/** Saves `patch` over presenter view's settings, and returns them. */
export function savePresenterPrefs(patch, store = globalThis.localStorage) {
  const now = presenterPrefs(store);
  const next = {
    ...now,
    ...patch,
    sizes: { ...now.sizes, ...(patch?.sizes || {}) },
  };
  try {
    store?.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* a private window */
  }
  return presenterPrefs(store);
}

/** Where presenter view's parts go in a window `w` × `h`, for `layout`:
    the slide showing (`now`) and the next one (`next`), each { w, h },
    and the notes column's width. The bar above takes `head`, the
    controls below `foot`; `pad` is the window's side margin. */
export function presenterGeometry(
  layout,
  w,
  h,
  { head = 76, foot = 138, pad = 32, gap = 48, ratio = 9 / 16 } = {},
) {
  const W = Math.max(320, w - pad * 2),
    mainH = Math.max(160, h - head - foot);
  const fitH = (sw, hTaken) =>
    Math.floor(Math.min(sw, Math.max(80, hTaken) / ratio));
  if (layout === 'prompt') {
    const side = Math.round(Math.max(180, Math.min(340, W * 0.2)));
    // Two slides and their labels down the side.
    const sw = fitH(side, (mainH - 76) / 2);
    const s = { w: sw, h: Math.round(sw * ratio) };
    return { now: s, next: s, side, notes: W - side - gap };
  }
  if (layout === 'slide') {
    const side = Math.round(Math.max(260, Math.min(460, W * 0.3)));
    const nowW = Math.floor(
      Math.max(200, Math.min(W - side - gap, (mainH - 28) / ratio)),
    );
    const nextW = Math.min(side, Math.floor((mainH * 0.42) / ratio));
    return {
      now: { w: nowW, h: Math.round(nowW * ratio) },
      next: { w: nextW, h: Math.round(nextW * ratio) },
      side,
      notes: side,
    };
  }
  // Notes big: the slides in a column on the left, the notes the rest.
  const col = Math.round(Math.max(260, Math.min(720, W * 0.4)));
  // The slide showing, then the next at 64% of it, with two labels and a gap.
  const nowW = fitH(col, (mainH - 82) / 1.64);
  const nextW = Math.round(nowW * 0.64);
  return {
    now: { w: nowW, h: Math.round(nowW * ratio) },
    next: { w: nextW, h: Math.round(nextW * ratio) },
    side: nowW,
    notes: W - nowW - gap,
  };
}

/** Where the presenter's window opens on screen `s` ({ availLeft,
    availTop, availWidth, availHeight }, a window's `screen`): most of it,
    in its middle, at most 1440 × 900. */
export function presenterBox(s) {
  const aw = s?.availWidth || s?.width || 1440,
    ah = s?.availHeight || s?.height || 900;
  const width = Math.round(Math.min(1440, aw * 0.9)),
    height = Math.round(Math.min(900, ah * 0.9));
  return {
    width,
    height,
    left: Math.round((s?.availLeft || 0) + (aw - width) / 2),
    top: Math.round((s?.availTop || 0) + (ah - height) / 2),
  };
}
