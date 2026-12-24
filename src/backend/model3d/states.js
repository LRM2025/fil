/* States and interactions (pure: the server reads it to check the agent's;
   interact.js plays them). A part's states are other ways it can be: where
   it is, how it's turned and sized, its colour, how see-through, its glow
   and whether it shows. Base is the part as it is. Interactions say when it
   goes to one: on hover, on a click, while pressed, on a key, as the page
   scrolls, at the start, (follow) turning toward the cursor, or when the
   page it's on says so (page, by a name); and what happens then (a state,
   a motion, a camera, a link, one of its timelines played (timeline.js),
   a text's letters animated in or out (textKinds.js), a part's video
   played, paused or stopped (videoKinds.js), a part's particles started,
   stopped, paused or cleared (particleKinds.js), or telling the
   page, by a name: emit). The
   page and the scene share those names (signalName), so a site's code
   hears "open-checkout" and says "show-sale" (filScene.js). Physics adds
   its own (physicsKinds.js): when a part is hit (collide, by `with` or
   anything, at `speed` m/s or more) or the player walks into an area, a
   part or the player pushed (push) or put back where it started (restart).
   All of it lives in
   the file's extras (`fil.states`, `fil.events`), never in the GLB's
   meshes, so the model stays as it is everywhere else.

   fil.states: { <part id>: [{ id, name, p, r, s, color, opacity, glow,
   visible }] } (r in degrees, as Transform shows it; only what's set).
   fil.events: [{ id, part, on, key, name, toggle, hold, amount, rest, actions:
   [{ do, part, state, duration, delay, ease, repeat, name, loop, camera,
   url, timeline, mode, count }] }]: a timeline action plays (or reverses,
   pauses, stops) timeline `timeline` (its id) once, over and over (loop)
   or back and forth (yoyo), `count` times or forever, after `delay`; a
   text action plays text `part`'s animation in or out (`mode`); a video
   action plays, pauses or stops (`mode`) the video on `part`; a particles
   action starts, stops, pauses or clears (`mode`) those of `part`; a scroll's
   `rest` (0–0.9) is how much of the page each of its cameras holds the
   view (shots.js viewAlong). Variables, sounds, conditions (`if`,
   `join`, `else`) and dragging are logic.js's. */

import { curveFn, normalCurve } from './curves.js';
import {
  ifWords,
  logicAction,
  logicActionWords,
  logicEvent,
  logicWhenWords,
  soundNames,
} from './logic.js';
import {
  collideFields,
  physicsActionWords,
  physicsWhen,
  pushAction,
  restartAction,
} from './physicsKinds.js';

export const STATE_EASES = {
  linear: 'Linear',
  ease: 'Ease',
  in: 'Ease in',
  out: 'Ease out',
  back: 'Overshoot',
  spring: 'Spring',
};
export const EVENT_KINDS = {
  hover: 'Hover',
  click: 'Click',
  press: 'Press and hold',
  key: 'Key',
  scroll: 'Scroll',
  start: 'Start',
  follow: 'Follow the cursor',
  page: 'The page says',
  change: 'A variable changes',
  drag: 'Drag',
  collide: 'Collides with',
  area: 'Player enters an area',
};
export const ACTION_KINDS = {
  state: 'Go to a state',
  clip: 'Play a motion',
  timeline: 'Play a timeline',
  text: 'Animate text',
  video: 'Play a video',
  particles: 'Particles',
  camera: 'Look through a camera',
  link: 'Open a link',
  emit: 'Tell the page',
  reset: 'Everything back',
  sound: 'Play a sound',
  silence: 'Stop sounds',
  set: 'Set a variable',
  push: 'Push',
  restart: 'Back to start',
};
export const REPEATS = {
  once: 'Once',
  yoyo: 'Back and forth',
  loop: 'Over and over',
};
/** What a Play a timeline action does to it. */
export const TIMELINE_MODES = {
  play: 'Play',
  reverse: 'Reverse',
  pause: 'Pause',
  stop: 'Stop',
};
const COUNT_MOST = 100;
export const STATES_MOST = 8;
export const EVENTS_MOST = 40;
export const ACTIONS_MOST = 8;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi, d) =>
  finite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d;
const vec3 = (v, lo = -1e4, hi = 1e4) =>
  Array.isArray(v) && v.length === 3 && v.every((x) => finite(Number(x)))
    ? v.map((x) => Math.min(hi, Math.max(lo, Number(x))))
    : undefined;
const hex = (v) =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
    ? v.toLowerCase()
    : undefined;
const words = (v, n) =>
  typeof v === 'string' && v.trim()
    ? v.trim().replace(/\s+/g, ' ').slice(0, n)
    : undefined;
const pruned = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
/** A name the scene and its page share, as code writes it ("Open
    checkout" → open-checkout), or '' for none. */
export const signalName = (v) =>
  typeof v === 'string'
    ? v
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40)
    : '';

/** A state's values, those that are right, the rest left out. */
export function stateValues(v = {}) {
  return pruned({
    p: vec3(v.p),
    r: vec3(v.r, -3600, 3600),
    s: vec3(v.s, -1000, 1000),
    color: hex(v.color),
    opacity: v.opacity === undefined ? undefined : clamp(v.opacity, 0, 1, 1),
    glow: hex(v.glow),
    visible: typeof v.visible === 'boolean' ? v.visible : undefined,
  });
}

/** A state as kept: its id, a name, its values. */
export const normalState = (s, id) => ({
  id,
  name: words(s?.name, 40) || 'State',
  ...stateValues(s),
});

/** The next free id among `list`'s (`prefix` + a number). */
export function nextId(list, prefix, start = 1) {
  let n = start;
  const taken = new Set(list.map((x) => x.id));
  while (taken.has(prefix + n)) n++;
  return prefix + n;
}

/** An action as kept, or null when it says nothing it can do. */
export function normalAction(a) {
  if (!a || !Object.hasOwn(ACTION_KINDS, a.do)) return null;
  if (a.do === 'state')
    return typeof a.state === 'string' && a.state
      ? pruned({
          do: 'state',
          part:
            typeof a.part === 'string' && a.part
              ? a.part.slice(0, 40)
              : undefined,
          state: a.state.slice(0, 40),
          duration: clamp(a.duration, 0, 10, 0.4),
          delay: clamp(a.delay, 0, 10, 0),
          ease: Object.hasOwn(STATE_EASES, a.ease)
            ? a.ease
            : normalCurve(a.ease) || 'ease',
          repeat: Object.hasOwn(REPEATS, a.repeat) ? a.repeat : 'once',
        })
      : null;
  if (a.do === 'clip')
    return words(a.name, 120)
      ? { do: 'clip', name: words(a.name, 120), loop: !!a.loop }
      : null;
  if (a.do === 'timeline') {
    if (!words(a.timeline, 40)) return null;
    const mode = Object.hasOwn(TIMELINE_MODES, a.mode) ? a.mode : 'play';
    const plays = mode === 'play' || mode === 'reverse';
    const repeat =
      plays && Object.hasOwn(REPEATS, a.repeat) ? a.repeat : 'once';
    return pruned({
      do: 'timeline',
      timeline: words(a.timeline, 40),
      mode,
      repeat: plays ? repeat : undefined,
      // How many times over (or there and back): none is forever.
      count:
        repeat !== 'once' && finite(Number(a.count)) && Number(a.count) >= 1
          ? Math.min(COUNT_MOST, Math.round(Number(a.count)))
          : undefined,
      delay:
        plays && clamp(a.delay, 0, 10, 0) > 0
          ? clamp(a.delay, 0, 10, 0)
          : undefined,
    });
  }
  if (a.do === 'text')
    return pruned({
      do: 'text',
      part:
        typeof a.part === 'string' && a.part ? a.part.slice(0, 40) : undefined,
      mode: a.mode === 'out' ? 'out' : 'in',
    });
  if (a.do === 'video')
    return pruned({
      do: 'video',
      part:
        typeof a.part === 'string' && a.part ? a.part.slice(0, 40) : undefined,
      mode: ['pause', 'stop'].includes(a.mode) ? a.mode : 'play',
    });
  if (a.do === 'particles')
    return pruned({
      do: 'particles',
      part:
        typeof a.part === 'string' && a.part ? a.part.slice(0, 40) : undefined,
      mode: ['stop', 'pause', 'clear'].includes(a.mode) ? a.mode : 'play',
    });
  if (a.do === 'camera')
    return words(a.camera, 40)
      ? {
          do: 'camera',
          camera: words(a.camera, 40),
          duration: clamp(a.duration, 0, 10, 1),
        }
      : null;
  if (a.do === 'link')
    return typeof a.url === 'string' &&
      /^https?:\/\/\S+$/i.test(a.url.trim()) &&
      a.url.length <= 500
      ? { do: 'link', url: a.url.trim() }
      : null;
  if (a.do === 'emit')
    return signalName(a.name) ? { do: 'emit', name: signalName(a.name) } : null;
  // Sounds and variables (logic.js).
  const logic = logicAction(a);
  if (logic !== undefined) return logic;
  if (a.do === 'push') return pushAction(a);
  if (a.do === 'restart') return restartAction(a);
  return { do: 'reset', duration: clamp(a.duration, 0, 10, 0.4) };
}

/** An interaction as kept, or null. `part`: the part it's on (null: the
    scene, for start and scroll). */
export function normalEvent(e, id) {
  if (!e || !Object.hasOwn(EVENT_KINDS, e.on)) return null;
  const part =
    typeof e.part === 'string' && e.part ? e.part.slice(0, 40) : null;
  // Pointer events happen on a part.
  if (
    ['hover', 'click', 'press', 'follow', 'drag', 'collide', 'area'].includes(
      e.on,
    ) &&
    !part
  )
    return null;
  const actions = (Array.isArray(e.actions) ? e.actions : [])
    .map(normalAction)
    .filter(Boolean)
    .slice(0, ACTIONS_MOST);
  // Its conditions, a change's variable, a drag's way (logic.js); with
  // conditions, what it does when they don't hold.
  const logic = logicEvent(e);
  if (!logic) return null;
  const otherwise =
    logic.if && Array.isArray(e.else)
      ? e.else.map(normalAction).filter(Boolean).slice(0, ACTIONS_MOST)
      : [];
  // (A drag moves its part: what it does as it's let go may be nothing.)
  if (
    !actions.length &&
    !otherwise.length &&
    e.on !== 'follow' &&
    e.on !== 'drag'
  )
    return null;
  return pruned({
    id,
    part: part || undefined,
    on: e.on,
    key: e.on === 'key' ? words(e.key, 20) || 'Space' : undefined,
    name: e.on === 'page' ? signalName(e.name) || 'go' : undefined,
    toggle: ['click', 'key'].includes(e.on) && e.toggle ? true : undefined,
    hold: e.on === 'key' && e.hold ? true : undefined,
    amount: e.on === 'follow' ? clamp(e.amount, 1, 90, 25) : undefined,
    rest:
      e.on === 'scroll' && clamp(e.rest, 0, 0.9, 0) > 0
        ? Math.round(clamp(e.rest, 0, 0.9, 0) * 100) / 100
        : undefined,
    ...logic,
    ...(e.on === 'collide' ? collideFields(e) : {}),
    actions: e.on === 'follow' ? [] : actions,
    else: otherwise.length ? otherwise : undefined,
  });
}

/** Model `root`'s states: { part id: [state] }. */
export const statesOf = (root) => root?.userData?.fil?.states || {};
/** Model `root`'s interactions. */
export const eventsOf = (root) => root?.userData?.fil?.events || [];
/** Part `id`'s state `ref` (its id or its name, any case). */
export function stateOf(root, id, ref) {
  const list = statesOf(root)[id] || [];
  const want = String(ref || '')
    .trim()
    .toLowerCase();
  return (
    list.find((s) => s.id === ref) ||
    list.find((s) => s.name.toLowerCase() === want) ||
    null
  );
}

/** How far along an eased change is at `t` (0–1). */
export function easeAt(name, t) {
  const x = Math.min(1, Math.max(0, t));
  // A curve of one's own (curves.js).
  const own = curveFn(name);
  if (own) return own(x);
  switch (name) {
    case 'linear':
      return x;
    case 'in':
      return x * x * x;
    case 'out':
      return 1 - (1 - x) ** 3;
    case 'back': {
      // Past it a little, then back.
      const c = 1.70158;
      return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
    }
    case 'spring':
      // A damped bounce that settles at 1.
      return x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(x * 4.5 * Math.PI);
    default:
      return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  }
}

/** What a state changes from Base, in words ("up 0.1, 1.2× bigger,
    #ff6b4a"), for the agent's brief and its checks. `base`: the part's
    own values (p, r, s). */
export function stateWords(s, base) {
  const out = [];
  const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
  if (s.p && base?.p) {
    const d = s.p.map((v, i) => v - base.p[i]);
    const axes = [
      ['right', 'left'],
      ['up', 'down'],
      ['forward', 'back'],
    ];
    d.forEach(
      (v, i) =>
        !near(v, 0) &&
        out.push(
          `${v > 0 ? axes[i][0] : axes[i][1]} ${Math.round(Math.abs(v) * 1000) / 1000}`,
        ),
    );
  }
  if (s.r && base?.r)
    s.r.forEach(
      (v, i) =>
        !near(v, base.r[i], 0.05) &&
        out.push(
          `turned ${Math.round((v - base.r[i]) * 10) / 10}° about ${'xyz'[i]}`,
        ),
    );
  if (s.s && base?.s) {
    const k = s.s.map((v, i) => v / (base.s[i] || 1));
    if (k.every((x) => near(x, k[0])) && !near(k[0], 1))
      out.push(`${Math.round(k[0] * 100) / 100}× the size`);
    else if (!k.every((x) => near(x, 1)))
      out.push(`sized ${k.map((x) => Math.round(x * 100) / 100).join('×')}`);
  }
  if (s.color) out.push(`colour ${s.color}`);
  if (s.opacity !== undefined) out.push(`opacity ${s.opacity}`);
  if (s.glow) out.push(`glow ${s.glow}`);
  if (s.visible === false) out.push('hidden');
  if (s.visible === true) out.push('shown');
  return out.join(', ') || 'the same as Base';
}

/** Timeline action `a` in words ("plays Open back and forth 3 times after
    0.5 s"), its timeline named by `timelineName(id)`. */
export function timelineActionWords(a, timelineName = (id) => id) {
  const which = timelineName(a.timeline);
  if (a.mode === 'pause') return `pauses ${which}`;
  if (a.mode === 'stop') return `stops ${which} at its start`;
  const times = a.count
    ? ` ${a.count} time${a.count === 1 ? '' : 's'}`
    : a.repeat !== 'once'
      ? ' forever'
      : '';
  return `plays ${which}${a.mode === 'reverse' ? ' backward' : ''}${a.repeat && a.repeat !== 'once' ? `, ${REPEATS[a.repeat].toLowerCase()}${times}` : ''}${a.delay ? ` after ${a.delay} s` : ''}`;
}

/** Interaction `e` in words ("Hover on p3: p3 to Raised, 0.3 s, ease"). */
export function eventWords(
  e,
  nameOf = (id) => id,
  stateName = (part, s) => s,
  timelineName = (id) => id,
  sounds = {},
) {
  const when =
    logicWhenWords(e) ||
    (e.on === 'key'
      ? `key ${e.key}${e.toggle ? ' (again goes back)' : ''}${e.hold ? ' (while held)' : ''}`
      : e.on === 'page'
        ? `the page says ${e.name}`
        : e.on === 'click' && e.toggle
          ? 'click (again goes back)'
          : e.on === 'scroll' && e.rest
            ? `scroll (holding at each camera for ${Math.round(e.rest * 100)}% of its part of the page)`
            : e.on === 'collide' || e.on === 'area'
              ? physicsWhen(e, nameOf)
              : EVENT_KINDS[e.on].toLowerCase());
  const where = e.part && e.on !== 'change' ? ` on ${nameOf(e.part)}` : '';
  if (e.on === 'follow')
    return `${nameOf(e.part)} turns toward the cursor, up to ${e.amount}°`;
  const names = { ...soundNames([e]), ...sounds };
  const did = (list) =>
    list.map(
      (a) =>
        logicActionWords(a, nameOf, names) ??
        (a.do === 'state'
          ? `${nameOf(a.part || e.part)} to ${stateName(a.part || e.part, a.state)}, ${a.duration} s ${a.ease}${a.delay ? ` after ${a.delay} s` : ''}${a.repeat !== 'once' ? `, ${REPEATS[a.repeat].toLowerCase()}` : ''}`
          : a.do === 'clip'
            ? `plays ${a.name}${a.loop ? ' (looping)' : ''}`
            : a.do === 'timeline'
              ? timelineActionWords(a, timelineName)
              : a.do === 'text'
                ? `animates ${nameOf(a.part || e.part)}'s text ${a.mode}`
                : a.do === 'video'
                  ? `${{ play: 'plays', pause: 'pauses', stop: 'stops' }[a.mode]} ${nameOf(a.part || e.part)}'s video`
                  : a.do === 'particles'
                    ? `${{ play: 'starts', stop: 'stops', pause: 'pauses', clear: 'clears' }[a.mode]} ${nameOf(a.part || e.part)}'s particles`
                    : a.do === 'camera'
                      ? `looks through ${a.camera}`
                      : a.do === 'link'
                        ? `opens ${a.url}`
                        : a.do === 'emit'
                          ? `tells the page ${a.name}`
                          : a.do === 'push' || a.do === 'restart'
                            ? physicsActionWords(a, nameOf, e.part)
                            : 'everything back to Base'),
    );
  const then = e.actions.length ? did(e.actions).join('; ') : 'nothing';
  return `${when}${where}${ifWords(e)}: ${then}${e.else?.length ? `; otherwise: ${did(e.else).join('; ')}` : ''}`;
}

/** The names a scene's interactions share with its page: those it tells
    the page (`tells`) and those it waits to hear (`hears`). */
export function pageSignals(events = []) {
  const tells = new Set();
  const hears = new Set();
  for (const e of events) {
    if (e.on === 'page' && e.name) hears.add(e.name);
    for (const a of [...(e.actions || []), ...(e.else || [])])
      if (a.do === 'emit' && a.name) tells.add(a.name);
  }
  return { tells: [...tells], hears: [...hears] };
}
