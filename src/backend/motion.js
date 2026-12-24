import { breakpointsOf } from './design/cssValues.js';
import { hasShader, shaderGuide, shaderScript } from './shaders.js';

/* Motion on a page's layers, as Framer's effects: a layer can appear (as it
   comes into view, or as the page loads), move as the page scrolls past it,
   answer the pointer (hover and press) and loop. Each is an attribute on
   the layer, holding a preset and what's changed from it:

     data-fil-appear="slide-up; delay: 0.2"
     data-fil-scroll="parallax; speed: 0.4"
     data-fil-hover="lift"   data-fil-press="push"   data-fil-loop="float"
     data-fil-words="letters; stagger: 0.02"

   Text moves by its words or letters (data-fil-words): those are only cut
   up while they play and put back after, so a file never holds them, a
   heading keeps its kerning and what reads the page reads a sentence.

   A scroll effect can also be keyframes (Framer's scroll transforms): what
   the layer is at points of its pass, from 0 (coming in at the bottom) to
   100 (leaving at the top), each value eased between them:

     data-fil-scroll="keys; keys: 0: opacity 0, y 60 | 50: opacity 1, y 0 | 100: y -40"

   And each can be its own at Tablet and Phone, or off there:
   data-fil-appear-phone="fade", data-fil-loop-tablet="none" (a Phone
   layer takes Tablet's when it has none of its own; BREAKPOINT_WIDTHS).

   A file keeps only those attributes. What plays them (motionScript) is
   added wherever the page is shown or leaves Fil (withMotion): Play, the View
   tab and downloads, never into the file, so pages stay small and the agent
   reads only the attributes. In the Design tab it runs still: nothing hides or
   moves until a preview asks. */

export const MOTION_KINDS = [
  'appear',
  'scroll',
  'hover',
  'press',
  'loop',
  'words',
];

// What a layer can move by: its offset (x, y px), scale, rotation
// (degrees), opacity (0–1) and blur (px). These leave it as it is.
export const STATE = ['opacity', 'x', 'y', 'scale', 'rotate', 'blur'];
export const REST = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 };
// Values that are numbers; the others (ease, trigger, repeat, mode, keys)
// words.
const NUMBERS = new Set([...STATE, 'duration', 'delay', 'stagger', 'speed']);

/** A number in some text, counted up: `raw` ("$1,250.50" is its "1,250.50")
    at `share` (0–1) of its value, written the same way, with its own
    separators and decimals. Passed into what plays it, so it runs in the
    page too. */
export function countText(raw, share) {
  const seps = String(raw).match(/[.,]/g) || [];
  const last = seps.at(-1);
  // A lone separator with three digits after it groups thousands; any other
  // last one starts the decimals.
  const tail = last
    ? String(raw).length - String(raw).lastIndexOf(last) - 1
    : 0;
  const decimal =
    last &&
    !(seps.length === 1 && tail === 3) &&
    !(seps.length > 1 && seps.every((x) => x === last))
      ? last
      : null;
  const dec = decimal ? tail : 0;
  const whole = decimal
    ? String(raw).slice(0, String(raw).lastIndexOf(decimal))
    : String(raw);
  const group = (whole.match(/[.,]/) || [null])[0];
  const value = parseFloat(
    whole.replace(/[.,]/g, '') + (dec ? '.' + String(raw).slice(-dec) : ''),
  );
  if (!Number.isFinite(value)) return String(raw);
  const v = (value * share).toFixed(dec);
  const [i, f] = v.split('.');
  return (
    (group ? i.replace(/\B(?=(\d{3})+$)/g, group) : i) + (f ? decimal + f : '')
  );
}

/** A scroll effect's keyframes from its `keys` ("0: opacity 0, y 60 | 50:
    opacity 1"): [{ at (0–1), v: { opacity: 0, y: 60 } }] in order; a value
    that isn't one of STATE's, or isn't a number, is left out. */
export function parseKeys(raw) {
  const out = [];
  for (const part of String(raw || '').split('|')) {
    const m = /^\s*(-?[\d.]+)\s*%?\s*:(.*)$/.exec(part);
    if (!m) continue;
    const at = Math.min(100, Math.max(0, parseFloat(m[1])));
    if (!Number.isFinite(at)) continue;
    const v = {};
    for (const pair of m[2].split(',')) {
      const [k, n] = pair.trim().split(/\s+/);
      const x = parseFloat(n);
      if (STATE.includes(String(k).toLowerCase()) && Number.isFinite(x))
        v[k.toLowerCase()] = x;
    }
    out.push({ at: at / 100, v });
  }
  return out.sort((a, b) => a.at - b.at);
}
/** Keyframes (parseKeys's) as `keys` says them. */
export const formatKeys = (list) =>
  list
    .map(
      (k) =>
        `${fmt(k.at * 100)}: ${STATE.filter((f) => k.v[f] != null)
          .map((f) => `${f} ${fmt(k.v[f])}`)
          .join(', ')}`,
    )
    .join(' | ');
/** Where a layer is at `p` (0–1) of its pass, by `keys` (parseKeys's):
    each value keyed somewhere, eased (smoothly) between the keys either
    side of it; before its first key it starts from the layer as it is
    (REST) at 0, and after its last it holds. */
export function atKeys(keys, p) {
  const o = {};
  for (const f of STATE) {
    const has = keys.filter((k) => k.v[f] != null);
    if (!has.length) continue;
    if (has[0].at > 0) has.unshift({ at: 0, v: { [f]: REST[f] } });
    let i = has.findIndex((k) => k.at >= p);
    if (i < 0) o[f] = has.at(-1).v[f];
    else if (i === 0) o[f] = has[0].v[f];
    else {
      const a = has[i - 1],
        b = has[i];
      const t = b.at === a.at ? 1 : (p - a.at) / (b.at - a.at);
      const e = t * t * (3 - 2 * t);
      o[f] = a.v[f] + (b.v[f] - a.v[f]) * e;
    }
  }
  return o;
}

export const EASES = [
  { v: 'smooth', label: 'Smooth' },
  { v: 'spring', label: 'Spring' },
  { v: 'in-out', label: 'Ease in and out' },
  { v: 'linear', label: 'Linear' },
];

/* Each kind: its attribute, its timing and the presets it starts from.
   A preset's `mode` says how its values play: an appear starts from them;
   a scroll effect starts from them as the layer comes in ('in'), moves
   from them to their opposite as it passes ('across'), or lags the scroll
   by `speed` ('speed'); a loop goes to them and back ('alternate'), from
   their opposite to them ('mirror'), or round ('cycle'), or its children
   run past in a line, round and round ('ticker': a marquee of logos or
   words, the layer's children repeated to fill its frame, `duration` one
   round, leftwards, rightwards with x above 0); hover and press go to
   them. */
export const MOTION = {
  appear: {
    label: 'Appear',
    icon: 'sparkle',
    attr: 'data-fil-appear',
    hint: 'As it comes into view',
    fields: STATE,
    timing: {
      duration: 0.6,
      delay: 0,
      ease: 'smooth',
      trigger: 'view',
      stagger: 0,
      repeat: 'no',
    },
    first: 'slide-up',
    presets: {
      fade: { label: 'Fade in', opacity: 0 },
      'slide-up': { label: 'Slide up', opacity: 0, y: 40 },
      'slide-down': { label: 'Slide down', opacity: 0, y: -40 },
      'from-left': { label: 'From the left', opacity: 0, x: -40 },
      'from-right': { label: 'From the right', opacity: 0, x: 40 },
      'scale-up': { label: 'Scale up', opacity: 0, scale: 0.9 },
      'scale-down': { label: 'Scale down', opacity: 0, scale: 1.1 },
      blur: { label: 'Blur in', opacity: 0, blur: 12 },
      tilt: { label: 'Tilt in', opacity: 0, y: 24, rotate: -4 },
    },
  },
  scroll: {
    label: 'Scroll',
    icon: 'mouse',
    attr: 'data-fil-scroll',
    hint: 'As the page scrolls past it',
    fields: STATE,
    timing: { mode: 'in', speed: 0 },
    first: 'parallax',
    presets: {
      parallax: { label: 'Parallax', mode: 'speed', speed: 0.3 },
      fade: { label: 'Fade in', mode: 'in', opacity: 0 },
      'slide-up': { label: 'Slide up', mode: 'in', opacity: 0, y: 80 },
      'scale-up': { label: 'Scale up', mode: 'in', scale: 0.8 },
      blur: { label: 'Unblur', mode: 'in', opacity: 0.4, blur: 16 },
      drift: { label: 'Drift sideways', mode: 'across', x: 120 },
      turn: { label: 'Turn', mode: 'across', rotate: 12 },
      keys: {
        label: 'Keyframes',
        mode: 'keys',
        keys: '0: opacity 0, y 60 | 40: opacity 1, y 0 | 100: y -40',
      },
    },
  },
  hover: {
    label: 'Hover',
    icon: 'pointer',
    attr: 'data-fil-hover',
    hint: 'When the pointer is over it',
    fields: ['opacity', 'x', 'y', 'scale', 'rotate'],
    timing: { duration: 0.25, ease: 'smooth' },
    first: 'lift',
    presets: {
      lift: { label: 'Lift', y: -6 },
      grow: { label: 'Grow', scale: 1.05 },
      shrink: { label: 'Shrink', scale: 0.96 },
      tilt: { label: 'Tilt', rotate: -2, scale: 1.02 },
      dim: { label: 'Dim', opacity: 0.75 },
      nudge: { label: 'Nudge', x: 4 },
    },
  },
  press: {
    label: 'Press',
    icon: 'tap',
    attr: 'data-fil-press',
    hint: 'While it’s clicked or tapped',
    fields: ['opacity', 'x', 'y', 'scale', 'rotate'],
    timing: { duration: 0.12, ease: 'smooth' },
    first: 'push',
    presets: {
      push: { label: 'Push', scale: 0.96 },
      sink: { label: 'Sink', y: 2 },
      grow: { label: 'Grow', scale: 1.04 },
      dim: { label: 'Dim', opacity: 0.7 },
    },
  },
  loop: {
    label: 'Loop',
    icon: 'loop',
    attr: 'data-fil-loop',
    hint: 'Over and over',
    fields: ['opacity', 'x', 'y', 'scale', 'rotate'],
    timing: { duration: 3, delay: 0, ease: 'in-out', mode: 'alternate' },
    first: 'float',
    presets: {
      float: { label: 'Float', y: -10 },
      pulse: { label: 'Pulse', scale: 1.06, duration: 1.6 },
      spin: {
        label: 'Spin',
        mode: 'cycle',
        rotate: 360,
        duration: 8,
        ease: 'linear',
      },
      wiggle: { label: 'Wiggle', mode: 'mirror', rotate: 4, duration: 0.8 },
      sway: { label: 'Sway', mode: 'mirror', x: 8 },
      breathe: { label: 'Breathe', opacity: 0.45, duration: 2 },
      ticker: { label: 'Ticker', mode: 'ticker', duration: 24, ease: 'linear' },
    },
  },
  // A text's own words: `by` says what moves. Each word or letter starts from
  // these values, `stagger` after the one before; lines rise out of a mask
  // together; the rest play as they say.
  words: {
    label: 'Text',
    icon: 'type',
    attr: 'data-fil-words',
    hint: 'Its words or letters, one by one',
    fields: STATE,
    timing: {
      duration: 0.6,
      delay: 0,
      ease: 'smooth',
      trigger: 'view',
      stagger: 0.05,
      repeat: 'no',
      by: 'words',
    },
    first: 'words',
    presets: {
      words: { label: 'Word by word', by: 'words', opacity: 0, y: 14 },
      letters: {
        label: 'Letter by letter',
        by: 'letters',
        opacity: 0,
        y: 8,
        duration: 0.45,
        stagger: 0.018,
      },
      lines: { label: 'Lines rise', by: 'lines', duration: 0.9, stagger: 0.1 },
      blur: {
        label: 'Words unblur',
        by: 'words',
        opacity: 0,
        blur: 10,
        duration: 0.8,
      },
      type: { label: 'Typewriter', by: 'type', stagger: 0.035 },
      scramble: { label: 'Scramble', by: 'scramble', duration: 1.1 },
      count: { label: 'Count up', by: 'count', duration: 1.6 },
      read: { label: 'Light up on scroll', by: 'read', opacity: 0.2 },
    },
  },
};

// The widths a layer's motion can be its own at (the Design tab's
// breakpoints, cssValues.js): at most this wide, unless the page says its
// own (its fil:breakpoints meta tag).
export const BREAKPOINT_WIDTHS = { tablet: 1199, phone: 809 };
/** Kind `kind`'s attribute, at breakpoint `bp` ('base', 'tablet',
    'phone'): data-fil-appear, data-fil-appear-phone. */
export const motionAttr = (kind, bp = 'base') =>
  MOTION[kind].attr + (bp && bp !== 'base' ? '-' + bp : '');
/** What a layer's kind of motion is at `bp`, from `get` (an attribute's
    name → its value or null): { value, own } — its own there, else the
    nearest wider one's ('none' is off), and whether it's its own. */
export function motionAt(get, kind, bp = 'base') {
  const order =
    bp === 'phone'
      ? ['phone', 'tablet', 'base']
      : bp === 'tablet'
        ? ['tablet', 'base']
        : ['base'];
  for (const b of order) {
    const v = get(motionAttr(kind, b));
    if (v != null) return { value: v, own: b === bp, at: b };
  }
  return { value: null, own: false, at: null };
}
// An attribute in a tag, not the words in a page.
const ATTR_RE =
  /<[a-z][^>]*\sdata-fil-(appear|scroll|hover|press|loop|words)(?:-tablet|-phone)?(?=[\s=/>])/i;

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const fmt = (n) => String(Math.round(n * 1000) / 1000);

/** `value` (an attribute's) as { preset, own }: the preset it names (null
    for none or one this kind doesn't have) and the values it sets itself. */
export function parseMotion(kind, value) {
  const k = MOTION[kind];
  let preset = null;
  const own = {};
  for (const raw of String(value ?? '').split(';')) {
    const part = raw.trim();
    if (!part) continue;
    const at = part.indexOf(':');
    if (at < 0) {
      if (!preset) preset = part.toLowerCase();
      continue;
    }
    const key = part.slice(0, at).trim().toLowerCase();
    const v = part.slice(at + 1).trim();
    if (NUMBERS.has(key)) {
      const n = num(v);
      if (n != null) own[key] = n;
    } else if (key && v) own[key] = v.toLowerCase();
  }
  // Left blank, it's the kind's first preset; "none" is nothing.
  if (!preset && !Object.keys(own).length) preset = k.first;
  return { preset: preset && k?.presets[preset] ? preset : null, own };
}

/** Everything `value` plays with: its timing, mode and each of STATE. */
export function resolveMotion(kind, value) {
  const k = MOTION[kind];
  const { preset, own } = parseMotion(kind, value);
  const { label, ...p } = (preset && k.presets[preset]) || {};
  void label;
  const out = { preset, ...k.timing, ...p, ...own };
  for (const f of STATE) if (out[f] == null) out[f] = REST[f];
  return out;
}

/** The attribute for `preset` with `own` values: only those that differ
    from the preset's, in a set order. */
export function formatMotion(kind, preset, own = {}) {
  const k = MOTION[kind];
  const base = {
    ...k.timing,
    ...REST,
    ...((preset && k.presets[preset]) || {}),
  };
  const keys = [
    ...STATE,
    'speed',
    'duration',
    'delay',
    'ease',
    'trigger',
    'stagger',
    'repeat',
    'mode',
    'keys',
    'by',
  ];
  const parts = preset && k.presets[preset] ? [preset] : [];
  for (const key of keys) {
    const v = own[key];
    if (v == null || v === '') continue;
    if (
      NUMBERS.has(key)
        ? num(v) === num(base[key])
        : String(v) === String(base[key])
    )
      continue;
    parts.push(`${key}: ${NUMBERS.has(key) ? fmt(num(v)) : v}`);
  }
  return parts.join('; ') || 'none';
}

/** What `value` is called: its preset's name, else "Custom". */
export function motionLabel(kind, value) {
  const { preset, own } = parseMotion(kind, value);
  if (!preset) return 'Custom';
  const name = MOTION[kind].presets[preset].label;
  const changed = Object.keys(own).some(
    (x) => STATE.includes(x) || x === 'speed' || x === 'keys',
  );
  return changed ? `${name}, changed` : name;
}

/* ---------- what plays it ---------- */

// The presets as the runtime reads them: values only.
const TABLE = Object.fromEntries(
  MOTION_KINDS.map((kind) => {
    const k = MOTION[kind];
    const presets = Object.fromEntries(
      Object.entries(k.presets).map(
        ([n, { label, ...v }]) => (void label, [n, v]),
      ),
    );
    return [kind, { attr: k.attr, timing: k.timing, first: k.first, presets }];
  }),
);

// Runs in the page: nothing here may use anything outside it. `T` is the
// presets (TABLE); `still`, the Design tab's copy, which only previews;
// `countOf`, countText; `B`, the breakpoints' widths.
function motionRuntime(T, still, countOf, B) {
  const w = window,
    d = document;
  if (w.filMotion) return;
  const KINDS = ['appear', 'scroll', 'hover', 'press', 'loop', 'words'];
  const STATE = ['opacity', 'x', 'y', 'scale', 'rotate', 'blur'];
  const REST = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 };
  const NUM = {
    opacity: 1,
    x: 1,
    y: 1,
    scale: 1,
    rotate: 1,
    blur: 1,
    duration: 1,
    delay: 1,
    stagger: 1,
    speed: 1,
  };
  const EASE = {
    smooth: 'cubic-bezier(0.22, 1, 0.36, 1)',
    'in-out': 'cubic-bezier(0.65, 0, 0.35, 1)',
    linear: 'linear',
    spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  };
  // A real spring where the browser draws linear() curves.
  try {
    if (w.CSS && CSS.supports('transition-timing-function', 'linear(0, 1)')) {
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48,
          z = 0.6,
          f = 9,
          fd = f * Math.sqrt(1 - z * z);
        pts.push(
          +(
            1 -
            Math.exp(-z * f * t) *
              (Math.cos(fd * t) + ((z * f) / fd) * Math.sin(fd * t))
          ).toFixed(3),
        );
      }
      pts[48] = 1;
      EASE.spring = 'linear(' + pts.join(', ') + ')';
    }
  } catch {
    /* the cubic stands in */
  }
  const ease = (s) => EASE[s.ease] || EASE.smooth;
  function parse(kind, v) {
    const k = T[kind];
    let name = null;
    const own = {};
    String(v == null ? '' : v)
      .split(';')
      .forEach((raw) => {
        const part = raw.trim();
        if (!part) return;
        const at = part.indexOf(':');
        if (at < 0) {
          if (!name) name = part.toLowerCase();
          return;
        }
        const key = part.slice(0, at).trim().toLowerCase(),
          val = part.slice(at + 1).trim();
        if (NUM[key]) {
          const n = parseFloat(val);
          if (isFinite(n)) own[key] = n;
        } else if (key && val) own[key] = val.toLowerCase();
      });
    if (!name && !Object.keys(own).length) name = k.first;
    const s = Object.assign({}, k.timing, (name && k.presets[name]) || {}, own);
    STATE.forEach((f) => {
      if (s[f] == null) s[f] = REST[f];
    });
    s.repeat = s.repeat === 'yes' || s.repeat === 'true';
    if (s.mode === 'keys') s.keys = keysOf(s.keys);
    return s;
  }
  // As motion.js parseKeys and atKeys.
  function keysOf(raw) {
    const out = [];
    String(raw || '')
      .split('|')
      .forEach((part) => {
        const m = /^\s*(-?[\d.]+)\s*%?\s*:(.*)$/.exec(part);
        if (!m) return;
        const at = Math.min(100, Math.max(0, parseFloat(m[1])));
        if (!isFinite(at)) return;
        const v = {};
        m[2].split(',').forEach((pair) => {
          const kv = pair.trim().split(/\s+/),
            x = parseFloat(kv[1]),
            key = String(kv[0]).toLowerCase();
          if (STATE.indexOf(key) >= 0 && isFinite(x)) v[key] = x;
        });
        out.push({ at: at / 100, v });
      });
    return out.sort((a, b) => a.at - b.at);
  }
  function atKeys(keys, p) {
    const o = {};
    STATE.forEach((f) => {
      const has = keys.filter((k) => k.v[f] != null);
      if (!has.length) return;
      if (has[0].at > 0) has.unshift({ at: 0, v: { [f]: REST[f] } });
      let i = -1;
      for (let j = 0; j < has.length; j++)
        if (has[j].at >= p) {
          i = j;
          break;
        }
      if (i < 0) o[f] = has[has.length - 1].v[f];
      else if (i === 0) o[f] = has[0].v[f];
      else {
        const a = has[i - 1],
          b = has[i];
        const t = b.at === a.at ? 1 : (p - a.at) / (b.at - a.at);
        o[f] = a.v[f] + (b.v[f] - a.v[f]) * t * t * (3 - 2 * t);
      }
    });
    return o;
  }
  // A layer's kind of motion where it's shown: its own at this width (a
  // Phone layer takes Tablet's when it has none), else its base one; null
  // for none or off ('none').
  function valueAt(el, kind) {
    const a = T[kind].attr,
      wide = w.innerWidth || d.documentElement.clientWidth || 1440;
    const order =
      wide <= B.phone
        ? [a + '-phone', a + '-tablet', a]
        : wide <= B.tablet
          ? [a + '-tablet', a]
          : [a];
    for (let i = 0; i < order.length; i++) {
      const v = el.getAttribute(order[i]);
      if (v != null) return v.trim().toLowerCase() === 'none' ? null : v;
    }
    return null;
  }
  const moved = (s) =>
    s.mode === 'keys'
      ? STATE.filter((f) => s.keys.some((k) => k.v[f] != null))
      : STATE.filter((f) => s[f] !== REST[f]);
  // A state as CSS: only the properties `fields` touch, so the layer's own
  // others stay its own.
  function css(s, fields) {
    const o = {};
    fields.forEach((f) => {
      if (f === 'x' || f === 'y')
        o.translate = (s.x || 0) + 'px ' + (s.y || 0) + 'px';
      else if (f === 'scale') o.scale = String(s.scale);
      else if (f === 'rotate') o.rotate = s.rotate + 'deg';
      else if (f === 'opacity') o.opacity = String(s.opacity);
      else if (f === 'blur') o.filter = 'blur(' + s.blur + 'px)';
    });
    return o;
  }
  const decl = (o) =>
    Object.keys(o)
      .map((p) => p + ': ' + o[p] + ';')
      .join(' ');
  const flip = (s) =>
    Object.assign({}, s, {
      x: -s.x,
      y: -s.y,
      rotate: -s.rotate,
      scale: 2 - s.scale,
    });
  // A layer's opacity as it is: one waiting to appear (0 for now) is whole.
  const rest = (el) => parseFloat(getComputedStyle(el).opacity) || 1;
  const kids = (el, s) => (s.stagger > 0 ? [].slice.call(el.children) : [el]);
  const ours = (el) =>
    el.getAnimations
      ? el.getAnimations().filter((a) => /^fil-/.test(a.id || ''))
      : [];

  /* Appear: from its values to the layer as it is. */
  function appear(el, s) {
    const from = css(s, moved(s));
    from.offset = 0;
    kids(el, s).forEach((t, i) => {
      ours(t).forEach((a) => a.cancel());
      const a = t.animate([from], {
        duration: s.duration * 1000,
        delay: (s.delay + i * s.stagger) * 1000,
        easing: ease(s),
        fill: 'backwards',
      });
      a.id = 'fil-appear';
    });
  }

  /* Scroll: where the layer is as it passes, 0 coming in at the bottom, 1
     leaving at the top. */
  function scrolled(s, p, vh, h, rest) {
    const o = {};
    if (s.mode === 'speed') {
      o.y = (p - 0.5) * s.speed * (vh + h);
      return o;
    }
    if (s.mode === 'keys') return atKeys(s.keys, p);
    let left;
    if (s.mode === 'across') left = 1 - 2 * p;
    else {
      const q = Math.min(1, p / 0.5);
      left = Math.pow(1 - q, 3);
    }
    moved(s).forEach((f) => {
      const r = f === 'opacity' ? rest : REST[f];
      o[f] = r + (s[f] - r) * left;
    });
    return o;
  }
  function place(it, p, vh, h) {
    const st = scrolled(it.s, p, vh, h, it.rest);
    const full = Object.assign({}, REST, { opacity: it.rest }, st);
    const o = css(full, it.s.mode === 'speed' ? ['y'] : moved(it.s));
    for (const k in o) it.el.style.setProperty(k, o[k]);
    it.dy = full.y || 0;
  }
  function clear(el) {
    ['translate', 'scale', 'rotate', 'opacity', 'filter'].forEach((p) =>
      el.style.removeProperty(p),
    );
  }

  /* Loop: CSS animations, added to how the layer is (and to its hover), so
     they don't take its place. */
  function loopKeys(s) {
    const a = s.mode === 'mirror' ? flip(s) : REST;
    const fields = moved(s);
    const moves = fields.filter((f) => f !== 'opacity');
    return { a, fields, moves, fades: fields.indexOf('opacity') >= 0 };
  }

  /* Text: its words or letters each a piece of their own while they play.
     A piece is an inline-block, so it can move; the spaces between stay as
     they are, so the lines break where they did. Screen readers get the
     sentence, from a copy they alone can see. */
  const texts = new WeakMap();
  const chars = (t) =>
    w.Intl && Intl.Segmenter
      ? Array.from(
          new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t),
          (x) => x.segment,
        )
      : Array.from(t);
  function textNodes(el) {
    const out = [],
      walk = d.createTreeWalker(el, 4);
    while (walk.nextNode()) {
      const n = walk.currentNode;
      if (
        n.data.trim() &&
        !n.parentElement.closest('svg,script,style,[data-fil-sr]')
      )
        out.push(n);
    }
    return out;
  }
  function piece(text) {
    const s = d.createElement('span');
    s.setAttribute('data-fil-piece', '');
    s.style.display = 'inline-block';
    if (text != null) s.textContent = text;
    return s;
  }
  // `how`: 'words', 'letters' or 'lines' (each word in a mask of its own).
  function split(el, how) {
    const pieces = [],
      undo = [];
    // (Read before it's cut up: its inline elements don't add spaces.)
    const sentence = el.textContent.replace(/\s+/g, ' ').trim();
    textNodes(el).forEach((n) => {
      const made = [],
        at = n.parentNode;
      n.data.split(/(\s+)/).forEach((tok) => {
        if (!tok) return;
        if (!tok.trim()) {
          const space = d.createTextNode(tok);
          at.insertBefore(space, n);
          return made.push(space);
        }
        const word = piece(how === 'letters' ? null : tok);
        word.setAttribute('aria-hidden', 'true');
        if (how === 'letters') {
          word.style.whiteSpace = 'nowrap';
          chars(tok).forEach((c) => {
            const l = piece(c);
            l.style.whiteSpace = 'pre';
            word.appendChild(l);
            pieces.push(l);
          });
        } else if (how === 'lines') {
          const inner = piece(tok);
          word.textContent = '';
          // (A mask that doesn't change the line's height or baseline.)
          word.style.clipPath = 'inset(-0.14em -0.2em -0.14em -0.2em)';
          word.appendChild(inner);
          pieces.push(inner);
        } else pieces.push(word);
        at.insertBefore(word, n);
        made.push(word);
      });
      at.removeChild(n);
      undo.push({ n, made });
    });
    const sr = d.createElement('span');
    sr.setAttribute('data-fil-sr', '');
    sr.style.cssText =
      'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;';
    sr.textContent = sentence;
    el.insertBefore(sr, el.firstChild);
    return {
      pieces,
      back() {
        undo.forEach((u) => {
          const first = u.made[0];
          if (first && first.parentNode)
            first.parentNode.insertBefore(u.n, first);
          u.made.forEach((m) => m.parentNode && m.parentNode.removeChild(m));
        });
        if (sr.parentNode) sr.parentNode.removeChild(sr);
      },
    };
  }
  /* A layer React keeps (a React app's): its nodes are React's, and cut up
     they'd break the moment React draws them again. Its words play in a
     copy laid over it (data-fil-over), React's own nodes hidden under it
     and left as they are, then the copy goes. A change React makes
     meanwhile ends the copy, so what shows is never old. Null where one
     box can't cover it (an inline text over more than one line). */
  const reacts = (el) => Object.keys(el).some((k) => /^__react/.test(k));
  const FLOW = [
    'flexDirection',
    'flexWrap',
    'alignItems',
    'alignContent',
    'justifyContent',
    'justifyItems',
    'rowGap',
    'columnGap',
    'gridTemplateColumns',
    'gridTemplateRows',
    'gridAutoFlow',
  ];
  const PAINT = [
    'backgroundImage',
    'backgroundColor',
    'backgroundSize',
    'backgroundPosition',
    'backgroundRepeat',
    'backgroundClip',
    'webkitBackgroundClip',
  ];
  function overlay(el, onChange) {
    const cs = getComputedStyle(el);
    if (cs.display === 'inline' && el.getClientRects().length > 1) return null;
    const box = d.createElement('span');
    box.setAttribute('data-fil-over', '');
    const st = box.style;
    st.position = 'absolute';
    st.inset = '0';
    st.margin = '0';
    st.boxSizing = 'border-box';
    st.padding =
      cs.paddingTop +
      ' ' +
      cs.paddingRight +
      ' ' +
      cs.paddingBottom +
      ' ' +
      cs.paddingLeft;
    st.visibility = 'visible';
    st.pointerEvents = 'none';
    st.display = /flex|grid/.test(cs.display)
      ? cs.display.replace('inline-', '')
      : 'block';
    if (st.display !== 'block') FLOW.forEach((p) => (st[p] = cs[p]));
    st.textDecoration = cs.textDecoration;
    // Words filled with a gradient keep it.
    if (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text')
      PAINT.forEach((p) => (st[p] = cs[p]));
    [].forEach.call(el.childNodes, (n) => box.appendChild(n.cloneNode(true)));
    // (Where the Design tab finds a layer's code stays on React's own.)
    [].forEach.call(box.querySelectorAll('[data-fil-src]'), (x) =>
      x.removeAttribute('data-fil-src'),
    );
    const was = {
      visibility: el.style.visibility,
      position: el.style.position,
    };
    if (cs.position === 'static') el.style.position = 'relative';
    el.style.visibility = 'hidden';
    el.appendChild(box);
    const watch = w.MutationObserver
      ? new MutationObserver(
          (ms) =>
            ms.some(
              (m) =>
                !box.contains(m.target) &&
                ![].includes.call(m.addedNodes, box) &&
                ![].includes.call(m.removedNodes, box),
            ) && onChange(),
        )
      : null;
    if (watch)
      watch.observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    return {
      box,
      back() {
        if (watch) watch.disconnect();
        if (box.parentNode) box.parentNode.removeChild(box);
        el.style.visibility = was.visibility;
        el.style.position = was.position;
      },
    };
  }
  function stopText(el) {
    const run = texts.get(el);
    if (!run) return;
    texts.delete(el);
    clearTimeout(run.timer);
    if (run.raf) cancelAnimationFrame(run.raf);
    (run.anims || []).forEach((a) => a.cancel());
    if (run.undo) run.undo();
    if (run.over) run.over.back();
  }
  // Over `seconds` from now, `each(0–1)` every frame, then `end`.
  function frames(run, seconds, each, end) {
    const t0 = performance.now();
    const step = (now) => {
      const p =
        seconds > 0
          ? Math.max(0, Math.min(1, (now - t0) / (seconds * 1000)))
          : 1;
      each(p);
      if (p < 1) run.raf = requestAnimationFrame(step);
      else end();
    };
    run.raf = requestAnimationFrame(step);
  }
  const GLYPHS =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'.split('');
  // The letters that fit a letter's place, or they'd run into their
  // neighbours: about its own width in its own font.
  let measure = null;
  const fitting = {};
  function glyphsFor(p, width) {
    const font = getComputedStyle(p).font;
    const key = font + '|' + Math.round(width);
    if (fitting[key]) return fitting[key];
    if (!measure) measure = d.createElement('canvas').getContext('2d');
    let list = [];
    if (measure && font) {
      measure.font = font;
      list = GLYPHS.filter((c) => {
        const m = measure.measureText(c).width;
        return m <= width * 1.04 && m >= width * 0.5;
      });
    }
    return (fitting[key] = list.length ? list : [p.textContent]);
  }
  function playText(el, s) {
    stopText(el);
    const run = { anims: [] };
    // What's cut up: the layer's own nodes, or React's layer's copy.
    let at = el;
    if (reacts(el)) {
      run.over = overlay(el, () => stopText(el));
      if (!run.over) return;
      at = run.over.box;
    }
    texts.set(el, run);
    const done = () => stopText(el);
    if (s.by === 'count') {
      const NUMBER = /\d[\d.,]*\d|\d/g;
      const nums = textNodes(at)
        .filter((n) => n.data.search(NUMBER) >= 0)
        .map((n) => ({ n, was: n.data }));
      if (!nums.length) return done();
      // Its width held, so what's beside it stays put as the digits grow.
      const style = el.style,
        minW = style.minWidth,
        tab = style.fontVariantNumeric;
      if (getComputedStyle(el).display !== 'inline')
        style.minWidth = el.getBoundingClientRect().width + 'px';
      style.fontVariantNumeric = 'tabular-nums';
      run.undo = () => {
        nums.forEach((x) => (x.n.data = x.was));
        style.minWidth = minW;
        style.fontVariantNumeric = tab;
      };
      const put = (p) =>
        nums.forEach(
          (x) =>
            (x.n.data = x.was.replace(NUMBER, (raw) =>
              countOf(raw, 1 - Math.pow(1 - p, 3)),
            )),
        );
      put(0);
      run.at = put;
      run.timer = setTimeout(
        () => frames(run, s.duration, put, done),
        s.delay * 1000,
      );
      return;
    }
    const how =
      s.by === 'lines'
        ? 'lines'
        : s.by === 'words' || s.by === 'read'
          ? 'words'
          : 'letters';
    const cut = split(at, how);
    run.undo = cut.back;
    const ps = cut.pieces;
    if (!ps.length) return done();
    if (s.by === 'read') {
      run.pieces = ps;
      return run;
    }
    if (s.by === 'scramble') {
      const n = ps.length;
      const real = ps.map((p) => p.textContent);
      // Each letter's width held, so nothing shifts as its glyph changes.
      const widths = ps.map((p) => p.getBoundingClientRect().width);
      ps.forEach((p, i) => {
        p.style.width = widths[i] + 'px';
        p.style.textAlign = 'center';
      });
      const options = ps.map((p, i) => glyphsFor(p, widths[i]));
      const settle = ps.map((_, i) => 0.25 + (0.75 * i) / n);
      let last = 0;
      const put = (t) => {
        const now = performance.now();
        const fresh = now - last > 55;
        if (fresh) last = now;
        ps.forEach((p, i) => {
          if (t >= settle[i]) p.textContent = real[i];
          else if (fresh && real[i].trim())
            p.textContent =
              options[i][Math.floor(Math.random() * options[i].length)];
        });
      };
      put(0);
      run.at = put;
      run.timer = setTimeout(
        () => frames(run, s.duration, put, done),
        s.delay * 1000,
      );
      return;
    }
    if (s.by === 'type') {
      ps.forEach((p, i) => {
        const t = (s.delay + i * s.stagger) * 1000;
        // Unseen until its turn; the caret on it for that turn.
        if (t > 0)
          run.anims.push(p.animate({ opacity: [0, 0] }, { duration: t }));
        const caret = '0.07em 0 0 currentColor';
        run.anims.push(
          p.animate(
            { boxShadow: [caret, caret] },
            { delay: t, duration: s.stagger * 1000 },
          ),
        );
      });
      run.timer = setTimeout(
        done,
        (s.delay + ps.length * s.stagger) * 1000 + 80,
      );
      return;
    }
    let lasts = 0;
    if (s.by === 'lines') {
      // A line's words rise together.
      const tops = [];
      ps.forEach((p) => {
        const top = Math.round(p.parentNode.getBoundingClientRect().top);
        let i = tops.findIndex((x) => Math.abs(x - top) < 3);
        if (i < 0) i = tops.push(top) - 1;
        const a = p.animate([{ translate: '0 125%' }, { translate: '0 0' }], {
          duration: s.duration * 1000,
          delay: (s.delay + i * s.stagger) * 1000,
          easing: ease(s),
          fill: 'backwards',
        });
        run.anims.push(a);
        lasts = Math.max(lasts, i);
      });
    } else {
      const from = css(s, moved(s));
      from.offset = 0;
      ps.forEach((p, i) => {
        run.anims.push(
          p.animate([from], {
            duration: s.duration * 1000,
            delay: (s.delay + i * s.stagger) * 1000,
            easing: ease(s),
            fill: 'backwards',
          }),
        );
      });
      lasts = ps.length - 1;
    }
    run.timer = setTimeout(
      done,
      (s.delay + lasts * s.stagger + s.duration) * 1000 + 60,
    );
  }
  // Light up on scroll: its words come up one after another across `p`.
  function readAt(run, s, p) {
    const n = run.pieces.length,
      over = 6;
    run.pieces.forEach((x, i) => {
      const q = Math.max(0, Math.min(1, (p * (n + over) - i) / over));
      x.style.opacity = String(s.opacity + (1 - s.opacity) * q);
    });
  }

  /* ---------- the Design tab's previews ---------- */
  // A loop going round `times` times; its animations.
  function looping(el, s, times) {
    const made = [];
    const add = (keys, o) => {
      const a = el.animate(keys, o);
      a.id = 'fil-loop';
      made.push(a);
    };
    if (s.mode === 'ticker') {
      // A card's width along, and back: its copies are only there as the page
      // plays.
      const kids = [].filter.call(
        el.children,
        (c) => c.getClientRects().length,
      );
      const step =
        kids.length > 1
          ? Math.abs(kids[1].offsetLeft - kids[0].offsetLeft)
          : el.offsetWidth / 4;
      const by = (s.x > 0 ? 1 : -1) * step;
      add([{ translate: '0 0' }, { translate: by + 'px 0' }], {
        duration: Math.max(
          1200,
          ((s.duration * 1000) / Math.max(1, kids.length)) * 1.5,
        ),
        easing: 'linear',
        iterations: times,
        direction: 'alternate',
        composite: 'add',
      });
      return made;
    }
    const k = loopKeys(s);
    const o = {
      duration: s.duration * 1000,
      delay: s.delay * 1000,
      easing: ease(s),
      iterations: times,
      direction: s.mode === 'cycle' ? 'normal' : 'alternate',
    };
    if (k.moves.length)
      add(
        [css(k.a, k.moves), css(s, k.moves)],
        Object.assign({ composite: 'add' }, o),
      );
    if (k.fades)
      add([{ opacity: String(rest(el)) }, { opacity: String(s.opacity) }], o);
    return made;
  }
  const playing = new Map();
  // Layers the timeline has at a moment: by layer, by kind, what puts it there.
  const held = new Map();
  function stop(el) {
    held.delete(el);
    stopText(el);
    ours(el).forEach((a) => a.cancel());
    [].slice
      .call(el.children || [])
      .forEach((c) => ours(c).forEach((a) => a.cancel()));
    const run = playing.get(el);
    if (run) {
      cancelAnimationFrame(run);
      playing.delete(el);
      clear(el);
    }
  }
  function preview(el, kind) {
    if (!el || !el.getAttribute || !T[kind]) return;
    stop(el);
    const v = valueAt(el, kind);
    if (v == null) return;
    const s = parse(kind, v);
    if (kind === 'appear') return appear(el, s);
    if (kind === 'words') {
      playText(el, s);
      const run = texts.get(el);
      // Scrolled past, in a moment.
      if (run && run.pieces)
        frames(
          run,
          2.4,
          (p) => readAt(run, s, p),
          () => stopText(el),
        );
      return;
    }
    if (kind === 'hover' || kind === 'press') {
      const to = css(s, moved(s));
      const a = el.animate(
        [
          Object.assign({ offset: 0.3 }, to),
          Object.assign({ offset: 0.7 }, to),
        ],
        {
          duration: Math.max(900, s.duration * 4000),
          easing: 'ease-in-out',
        },
      );
      a.id = 'fil-' + kind;
      return;
    }
    if (kind === 'loop') return void looping(el, s, 2);
    if (kind === 'scroll') {
      const it = { el, s, rest: rest(el), dy: 0 };
      const vh = w.innerHeight || 800,
        h = el.offsetHeight || 100,
        t0 = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - t0) / 2400);
        place(it, p, vh, h);
        if (p < 1) playing.set(el, requestAnimationFrame(step));
        else {
          playing.delete(el);
          setTimeout(() => clear(el), 400);
        }
      };
      playing.set(el, requestAnimationFrame(step));
    }
  }
  /* ---------- the Design tab's timeline: a layer held at a moment ---------- */
  const hold = (a) => {
    a.pause();
    return a;
  };
  // What puts `el`'s motion of `kind` at a moment: milliseconds in, or for
  // what follows the scroll, how far through its pass (0–1).
  function holder(el, kind, s) {
    if (kind === 'appear') {
      const from = css(s, moved(s));
      from.offset = 0;
      const made = kids(el, s).map((t, i) => {
        const a = hold(
          t.animate([from], {
            duration: s.duration * 1000,
            delay: (s.delay + i * s.stagger) * 1000,
            easing: ease(s),
            fill: 'backwards',
          }),
        );
        a.id = 'fil-appear';
        return a;
      });
      return (ms) => made.forEach((a) => (a.currentTime = ms));
    }
    if (kind === 'words') {
      playText(el, s);
      const run = texts.get(el);
      if (!run) return null;
      clearTimeout(run.timer);
      if (run.pieces) return (p) => readAt(run, s, p);
      run.anims.forEach(hold);
      const span = Math.max(1, s.duration * 1000);
      return (ms) => {
        run.anims.forEach((a) => (a.currentTime = ms));
        if (run.at)
          run.at(Math.max(0, Math.min(1, (ms - s.delay * 1000) / span)));
      };
    }
    if (kind === 'hover' || kind === 'press') {
      const a = hold(
        el.animate([css(s, moved(s))], {
          duration: Math.max(1, s.duration * 1000),
          easing: ease(s),
          fill: 'forwards',
        }),
      );
      a.id = 'fil-' + kind;
      return (ms) => (a.currentTime = ms);
    }
    if (kind === 'loop') {
      const made = looping(el, s, Infinity).map(hold);
      return (ms) => made.forEach((a) => (a.currentTime = ms));
    }
    if (kind === 'scroll') {
      const was = rest(el),
        vh = w.innerHeight || 800,
        h = el.offsetHeight || 100;
      const a = hold(
        el.animate([{ offset: 1 }], { duration: 1, fill: 'forwards' }),
      );
      a.id = 'fil-scroll';
      a.currentTime = 1;
      return (p) => {
        const full = Object.assign(
          {},
          REST,
          { opacity: was },
          scrolled(s, p, vh, h, was),
        );
        a.effect.setKeyframes([
          Object.assign(
            { offset: 1 },
            css(full, s.mode === 'speed' ? ['y'] : moved(s)),
          ),
        ]);
      };
    }
    return null;
  }
  function seek(el, kind, at) {
    if (!el || !el.getAttribute || !T[kind]) return;
    let h = held.get(el);
    if (!h) held.set(el, (h = {}));
    if (!(kind in h)) {
      const v = valueAt(el, kind);
      h[kind] = v == null ? null : holder(el, kind, parse(kind, v));
    }
    if (h[kind]) h[kind](at);
  }
  // Every layer held, back as it is.
  function release() {
    Array.from(held.keys()).forEach((el) => stop(el));
  }
  w.filMotion = { preview, stop, parse, seek, release };
  if (still) return;

  /* ---------- the page as visitors see it ---------- */
  const reduce = !!(
    w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const root = d.documentElement;
  const A = T.appear.attr;
  let sheet = null;
  const rules = [];
  const rule = (r) => {
    rules.push(r);
    if (!sheet) {
      sheet = d.createElement('style');
      sheet.setAttribute('data-fil-motion-css', '');
      (d.head || root).appendChild(sheet);
    }
    sheet.textContent = rules.join('\n');
  };
  // Layers that appear wait, unseen, from the start: this runs in the
  // head, before the page is drawn. Children one by one wait as children.
  // Once the page is read, each waits as its value where it's shown says
  // (data-fil-wait: itself, its children one by one, or not at all when
  // it's off there or only its own at another width).
  if (!reduce) {
    root.classList.add('fil-motion');
    const not = ':not([data-fil-on]):not([data-fil-wait])';
    rule(
      '.fil-motion [' +
        A +
        ']:not([' +
        A +
        '*="stagger"])' +
        not +
        ', .fil-motion [' +
        A +
        '*="stagger"]' +
        not +
        ' > *, .fil-motion [data-fil-wait="1"]:not([data-fil-on]), .fil-motion [data-fil-wait="kids"]:not([data-fil-on]) > * { opacity: 0 !important; }',
    );
    // Text waits the same way, on an attribute of its own (a layer can both
    // appear and have its words move).
    rule(
      '.fil-motion [' +
        T.words.attr +
        ']:not([data-fil-words-on]):not([data-fil-words-wait]), .fil-motion [data-fil-words-wait="1"]:not([data-fil-words-on]) { opacity: 0 !important; }',
    );
  }
  let n = 0;
  const key = (el) => {
    if (!el.hasAttribute('data-fil-m'))
      el.setAttribute('data-fil-m', String(++n));
    return '[data-fil-m="' + el.getAttribute('data-fil-m') + '"]';
  };
  const show = (el, s) => {
    appear(el, s);
    el.setAttribute('data-fil-on', '');
  };
  const io = w.IntersectionObserver
    ? new IntersectionObserver(
        (es) =>
          es.forEach((e) => {
            const el = e.target;
            if (!e.isIntersecting || el.hasAttribute('data-fil-on')) return;
            show(el, el.__filAppear);
            if (!el.__filAppear.repeat) io.unobserve(el);
          }),
        { rootMargin: '0px 0px -8% 0px' },
      )
    : null;
  // Every time it comes into view: unseen again once it's left.
  const gone = w.IntersectionObserver
    ? new IntersectionObserver((es) =>
        es.forEach((e) => {
          if (e.isIntersecting || !e.target.hasAttribute('data-fil-on')) return;
          ours(e.target).forEach((a) => a.cancel());
          e.target.removeAttribute('data-fil-on');
        }),
      )
    : null;
  const showWords = (el, s) => {
    playText(el, s);
    el.setAttribute('data-fil-words-on', '');
  };
  const ioWords = w.IntersectionObserver
    ? new IntersectionObserver(
        (es) =>
          es.forEach((e) => {
            const el = e.target;
            if (!e.isIntersecting || el.hasAttribute('data-fil-words-on'))
              return;
            showWords(el, el.__filWords);
            if (!el.__filWords.repeat) ioWords.unobserve(el);
          }),
        { rootMargin: '0px 0px -8% 0px' },
      )
    : null;
  const goneWords = w.IntersectionObserver
    ? new IntersectionObserver((es) =>
        es.forEach((e) => {
          if (e.isIntersecting || !e.target.hasAttribute('data-fil-words-on'))
            return;
          stopText(e.target);
          e.target.removeAttribute('data-fil-words-on');
        }),
      )
    : null;
  const reads = [];
  const scrolls = [];
  let frame = 0;
  const tick = () => {
    frame = 0;
    const vh = w.innerHeight || root.clientHeight;
    // Lit from when its top is low in the window until its foot is halfway.
    reads.forEach((it) => {
      const r = it.el.getBoundingClientRect();
      const from = vh * 0.88,
        to = vh * 0.5 - r.height;
      readAt(
        it.run,
        it.s,
        Math.max(0, Math.min(1, (from - r.top) / Math.max(1, from - to))),
      );
    });
    scrolls.forEach((it) => {
      const r = it.el.getBoundingClientRect(),
        h = it.el.offsetHeight || r.height;
      // Where it is without its own move.
      const top = r.top + r.height / 2 - it.dy - h / 2;
      place(it, Math.min(1, Math.max(0, (vh - top) / (vh + h))), vh, h);
    });
  };
  const soon = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };
  // Hover and press ease in and out: their properties join the layer's own
  // transitions.
  function eases(el, s) {
    const cs = getComputedStyle(el);
    const list = (v) =>
      String(v || '')
        .split(',')
        .map((x) => x.trim());
    const props = list(cs.transitionProperty),
      durs = list(cs.transitionDuration),
      fns = cs.transitionTimingFunction.match(
        /(cubic-bezier|steps|linear)\([^)]*\)|[\w-]+/g,
      ) || ['ease'],
      dels = list(cs.transitionDelay);
    const had = props
      .map((p, i) => ({
        p,
        t: durs[i % durs.length],
        f: fns[i % fns.length],
        dl: dels[i % dels.length],
      }))
      .filter((x) => x.p !== 'none' && parseFloat(x.t) > 0);
    if (had.some((x) => x.p === 'all')) return;
    const mine = ['translate', 'scale', 'rotate', 'opacity', 'filter'].filter(
      (p) => !had.some((x) => x.p === p),
    );
    el.style.transition = had
      .map((x) => x.p + ' ' + x.t + ' ' + x.f + ' ' + x.dl)
      .concat(mine.map((p) => p + ' ' + s.duration + 's ' + ease(s)))
      .join(', ');
  }
  function setup(el, kind) {
    const flag = '__fil' + kind;
    if (el[flag]) return;
    el[flag] = 1;
    const v = valueAt(el, kind);
    if (v == null) {
      if (kind === 'appear') el.setAttribute('data-fil-wait', 'no');
      if (kind === 'words') el.setAttribute('data-fil-words-wait', 'no');
      return;
    }
    const s = parse(kind, v);
    if (kind === 'words') {
      el.setAttribute('data-fil-words-wait', '1');
      el.__filWords = s;
      if (reduce) return;
      if (s.by === 'read') {
        showWords(el, s);
        const run = texts.get(el);
        if (run && run.pieces) {
          reads.push({ el, s, run });
          soon();
        }
        return;
      }
      if (s.trigger === 'load' || !ioWords) return showWords(el, s);
      ioWords.observe(el);
      if (s.repeat && goneWords) goneWords.observe(el);
    } else if (kind === 'appear') {
      el.setAttribute('data-fil-wait', s.stagger > 0 ? 'kids' : '1');
      el.__filAppear = s;
      if (reduce) return;
      if (s.trigger === 'load' || !io) return show(el, s);
      io.observe(el);
      if (s.repeat && gone) gone.observe(el);
    } else if (kind === 'scroll') {
      if (reduce) return;
      scrolls.push({ el, s, rest: rest(el), dy: 0 });
      soon();
    } else if (kind === 'hover' || kind === 'press') {
      const sel = key(el),
        to = decl(css(s, moved(s)));
      if (kind === 'hover')
        rule('@media (hover: hover) { ' + sel + ':hover { ' + to + ' } }');
      else
        rule(
          sel +
            ':active { ' +
            to +
            ' transition-duration: ' +
            s.duration +
            's !important; }',
        );
      eases(
        el,
        el.hasAttribute(T.hover.attr)
          ? parse('hover', el.getAttribute(T.hover.attr))
          : s,
      );
    } else if (kind === 'loop' && s.mode === 'ticker') {
      if (!reduce) ticker(el, s);
    } else if (kind === 'loop') {
      if (reduce) return;
      const sel = key(el),
        k = loopKeys(s),
        id = sel.replace(/\D/g, ''),
        timing =
          s.duration +
          's ' +
          ease(s) +
          ' ' +
          s.delay +
          's infinite ' +
          (s.mode === 'cycle' ? 'normal' : 'alternate');
      const names = [],
        how = [];
      if (k.moves.length) {
        rule(
          '@keyframes fil-loop-' +
            id +
            ' { from { ' +
            decl(css(k.a, k.moves)) +
            ' } to { ' +
            decl(css(s, k.moves)) +
            ' } }',
        );
        names.push('fil-loop-' + id + ' ' + timing);
        how.push('add');
      }
      if (k.fades) {
        rule(
          '@keyframes fil-fade-' +
            id +
            ' { from { opacity: ' +
            rest(el) +
            '; } to { opacity: ' +
            s.opacity +
            '; } }',
        );
        names.push('fil-fade-' + id + ' ' + timing);
        how.push('replace');
      }
      rule(
        sel +
          ' { animation: ' +
          names.join(', ') +
          '; animation-composition: ' +
          how.join(', ') +
          '; }',
      );
    }
  }
  /* Ticker: the layer's children in a line, repeated until two frames' worth
     are there (copies hidden from readers and from what reads the page),
     moving one set's length each round. Made again when the frame's width
     changes. */
  function ticker(el, s) {
    const sel = key(el),
      id = sel.replace(/\D/g, '');
    const own = [].filter.call(
      el.children,
      (c) => !c.hasAttribute('data-fil-copy'),
    );
    if (!own.length) return;
    let style = null,
      width = -1;
    const make = () => {
      const box = el.parentElement || root;
      const w0 = box.clientWidth;
      if (w0 === width) return;
      width = w0;
      [].forEach.call(el.querySelectorAll(':scope > [data-fil-copy]'), (c) =>
        c.remove(),
      );
      // One set's length: from its first to the first of the next.
      const copy = () =>
        own.forEach((c) => {
          const x = c.cloneNode(true);
          x.setAttribute('data-fil-copy', '');
          x.setAttribute('aria-hidden', 'true');
          [x].concat([].slice.call(x.querySelectorAll('*'))).forEach((y) => {
            ['id', 'data-fil-id', 'data-fil-m'].forEach((a) =>
              y.removeAttribute(a),
            );
            if (
              y.matches &&
              y.matches('a,button,input,select,textarea,[tabindex]')
            )
              y.setAttribute('tabindex', '-1');
          });
          el.appendChild(x);
        });
      copy();
      const first = el.querySelector(':scope > [data-fil-copy]');
      const len = first ? first.offsetLeft - own[0].offsetLeft : 0;
      if (!(len > 0)) return;
      for (let n = 2; n * len < w0 + len && n < 40; n++) copy();
      if (!style) {
        style = d.createElement('style');
        style.setAttribute('data-fil-motion-css', '');
        (d.head || root).appendChild(style);
      }
      style.textContent =
        '@keyframes fil-tick-' +
        id +
        ' { from { translate: 0 0; } to { translate: ' +
        -len +
        'px 0; } }\n' +
        sel +
        ' { width: max-content; flex-wrap: nowrap; animation: fil-tick-' +
        id +
        ' ' +
        s.duration +
        's linear ' +
        s.delay +
        's infinite ' +
        (s.x > 0 ? 'reverse' : 'normal') +
        '; }';
    };
    make();
    let t = 0;
    w.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(make, 150);
    });
    w.addEventListener('load', () => {
      width = -1;
      make();
    });
  }
  function scan(top) {
    KINDS.forEach((kind) => {
      const a = T[kind].attr,
        all = [a, a + '-tablet', a + '-phone'];
      const has = (el) => all.some((x) => el.hasAttribute(x));
      if (top.hasAttribute && has(top)) setup(top, kind);
      if (top.querySelectorAll)
        [].forEach.call(
          top.querySelectorAll(all.map((x) => '[' + x + ']').join(',')),
          (el) => setup(el, kind),
        );
    });
  }
  function start() {
    try {
      scan(d);
      // Layers a script adds later (a React app's, a list's).
      new MutationObserver((ms) =>
        ms.forEach((m) =>
          [].forEach.call(
            m.addedNodes,
            (x) =>
              x.nodeType === 1 &&
              !x.hasAttribute('data-fil-piece') &&
              !x.hasAttribute('data-fil-sr') &&
              !x.hasAttribute('data-fil-over') &&
              scan(x),
          ),
        ),
      ).observe(d.documentElement, {
        childList: true,
        subtree: true,
      });
      d.addEventListener('scroll', soon, { passive: true, capture: true });
      w.addEventListener('resize', soon);
      w.addEventListener('load', soon);
      // Press shows on touch screens too.
      d.addEventListener('touchstart', () => {}, { passive: true });
    } catch {
      // Something went wrong: everything shows, still.
      root.classList.remove('fil-motion');
    }
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start);
  else start();
}

const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/** The script that plays a page's motion; `still` for the Design tab's
    frame, where it only previews. */
export function motionScript({ still = false, widths = null } = {}) {
  const w = widths
    ? { tablet: widths.tablet, phone: widths.phone }
    : BREAKPOINT_WIDTHS;
  return `<script data-fil-motion${still ? ' data-still' : ''}>(${motionRuntime.toString()})(${json(TABLE)}, ${still}, ${countText.toString()}, ${json(w)});</script>`;
}

const RUNTIME_RE =
  /<script\b[^>]*\bdata-fil-motion\b[^>]*>[\s\S]*?<\/script>\s*/gi;

/** `html` without the motion script. */
export const withoutMotion = (html) =>
  String(html ?? '').replace(RUNTIME_RE, '');

/** `html` as it's shown or leaves Fil: with today's motion script first in
    its head when a layer has motion, and without one when none has. */
export function withMotion(html) {
  const s = withoutMotion(html);
  const moves = ATTR_RE.test(s),
    shades = hasShader(s);
  if (!moves && !shades) return s;
  const script =
    (shades ? shaderScript() : '') +
    (moves ? motionScript({ widths: breakpointsOf(s) }) : '');
  const at = /<head\b[^>]*>/i.exec(s);
  if (at)
    return (
      s.slice(0, at.index + at[0].length) +
      script +
      s.slice(at.index + at[0].length)
    );
  const doc = /<html\b[^>]*>/i.exec(s);
  if (doc)
    return (
      s.slice(0, doc.index + doc[0].length) +
      '<head>' +
      script +
      '</head>' +
      s.slice(doc.index + doc[0].length)
    );
  return script + s;
}

/** For the agent: how a page moves, from the presets themselves. */
export function motionGuide() {
  const list = (kind) => Object.keys(MOTION[kind].presets).join(', ');
  return `Motion: make a page move with Fil's motion attributes, which the studio's Design tab edits and which play in its previews and on the site itself (Fil adds what runs them): data-fil-appear (as the layer comes into view), data-fil-scroll (as the page scrolls past it), data-fil-hover, data-fil-press, data-fil-loop and data-fil-words (on a text, its words or letters moving one by one). Each holds a preset, then any changes after semicolons: data-fil-appear="slide-up; delay: 0.1", or data-fil-appear="fade; stagger: 0.08" on a grid or list so its children come in one by one. Presets: appear ${list('appear')}; scroll ${list('scroll')} (parallax takes speed: 0.3); hover ${list('hover')}; press ${list('press')}; loop ${list('loop')}; words ${list('words')} (words and letters take stagger: 0.03; read lights its words up as the page scrolls; count counts the numbers in the text up). Changes: x, y and blur in pixels, scale, rotate in degrees, opacity from 0 to 1, duration and delay in seconds, ease (${EASES.map((e) => e.v).join(', ')}); appear also takes trigger: load (as the page opens) and repeat: yes. A scroll effect can be keyframes instead, what the layer is at points of its pass from 0 (coming in at the bottom) to 100 (leaving at the top): data-fil-scroll="keys; keys: 0: opacity 0, y 60 | 40: opacity 1, y 0 | 100: y -40". Any of them can be its own at Tablet or Phone, or off there: data-fil-appear-phone="fade", data-fil-loop-phone="none" (Phone takes Tablet's when it has none). Use them for reveals, hover lifts and gentle loops rather than writing scripts for these, and keep motion purposeful: an appear on each section's content, hover and press on things you can click, loops only on small accents, data-fil-words on a headline or a key number, not on every paragraph. ${shaderGuide()}`;
}
