import {
  BRIEF_TAGS,
  KINDS,
  KIND_DEFAULT,
  OPPOSITES,
  PALETTES,
  POOLS,
  STEP_NAMES,
  TAGS,
  TASTE_STEPS,
} from '../data/taste.js';
import { fontNamed, fontStack } from '../data/fonts.js';

/* Fil's taste picker, the part both sides share: the words a brief's previews
   are set in (its own, or Sonnet's quick draft of the site:
   server/tasteDraft.js, cleaned here), what's offered at each step given the
   draft's suggestions and what was picked (src/data/taste.js tags), what the
   picks tell the page run (tasteText, read by server/code.js agentTexts), and
   what a picker may send. Pure: no page, no network. */

export { TASTE_STEPS, STEP_NAMES };
// The most a spec can be, as the run reads it.
export const MAX_TASTE = 3000;

const BY_ID = Object.fromEntries(
  TASTE_STEPS.map((s) => [s, new Map(POOLS[s].map((o) => [o.id, o]))]),
);
const DRAFT_ID = /^draft-[1-8]$/;
/** Step `step`'s option `v`: a library option's id, a drafted palette's id
    (draft-1…, from `draft`) or a palette kept on a node (an object); null
    when it's none of these. */
export function optionOf(step, v, draft = null) {
  if (v && typeof v === 'object')
    return step === 'colour' ? (v.colours ? v : paletteOption(v)) : null;
  if (step === 'colour' && DRAFT_ID.test(v || ''))
    return draft?.palettes?.find((p) => p.id === v) || null;
  return BY_ID[step]?.get(v) || null;
}

const clean = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** `s` cut to `n` characters at a word, with no ellipsis. */
const cut = (s, n) => {
  if (s.length <= n) return s;
  const at = s.lastIndexOf(' ', n);
  return s.slice(0, at > n * 0.6 ? at : n).replace(/[\s,;:–—-]+$/, '');
};
const stop = (s) => (/[.!?…]$/.test(s) ? s : s + '.');
// A sentence that lists a page's parts rather than saying what it is.
const LISTING =
  /^(sections?|pages?|include|including|with|it has|add|make|use)\b/i;

/** What a brief's previews say: its name as the headline (else its first
    words), what it is as the paragraph, the kind of site it is (for the
    navigation, buttons and rows) and a list from it (the first list in
    brackets with three or more parts), all from the brief's own words. */
export function briefWords(prompt) {
  const text = clean(prompt);
  // The kind its words name first.
  const kind =
    KINDS.map((k) => ({ k, at: text.search(k.re) }))
      .filter((x) => x.at >= 0)
      .sort((a, b) => a.at - b.at)[0]?.k || KIND_DEFAULT;
  const named =
    /\b(?:for|of|called|named)\s+(?:the\s+)?([A-Z0-9][^,;:!?()—–]{0,46}?)(?=\s*(?:,|\.(?=\s|$)|;|:|!|\?|\(|—|–|\s-\s|$))/.exec(
      text,
    );
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  let headline = named ? clean(named[1]) : '';
  let paragraph = '';
  if (named) {
    const rest = text.slice(named.index + named[0].length);
    const what = /^\s*,\s*([^.!?]+(?:\.(?!\s|$)[^.!?]*)*)/.exec(rest);
    if (what) paragraph = clean(what[1]);
  }
  if (!headline) {
    const first = (sentences[0] || '').replace(
      /^(?:please\s+)?(?:make|create|build|design|write)\s+(?:me\s+)?(?:an?|the)\s+/i,
      '',
    );
    headline = cut(cap(clean(first.replace(/[.!?]$/, ''))), 48);
  }
  if (paragraph.length < 12) {
    const other = sentences.find(
      (s, i) =>
        (named ? !s.includes(named[1]) : i > 0) &&
        !LISTING.test(s) &&
        s.length >= 24,
    );
    if (other) paragraph = other.replace(/[.!?]$/, '');
  }
  paragraph = paragraph ? stop(cut(cap(paragraph), 170)) : '';
  // (Not a bracket that says how, such as "(each with the client…)".)
  const list = [...text.matchAll(/\(([^()]{12,280})\)/g)]
    .map((m) => m[1])
    .find(
      (l) =>
        !/^(each|with|e\.g|for|which|who|incl|such as|like)\b/i.test(l) &&
        l.split(',').length >= 3,
    );
  const parts = list
    ? list
        .split(/,\s*|\s+and\s+/)
        .map((p) => cut(cap(clean(p)), 38))
        .filter((p) => p.length > 2)
    : [];
  return {
    headline: headline || 'Your site',
    // The name it gives, for the navigation (null when it gives none).
    brand: named ? headline : null,
    paragraph,
    kind: kind.kind,
    nav: kind.nav,
    cta: kind.cta,
    cta2: kind.cta2,
    rows: kind.rows,
    items: parts.length >= 3 ? parts.slice(0, 5) : kind.rows.map((r) => r[0]),
  };
}

const add = (into, tags, k = 1) => {
  for (const [t, w] of Object.entries(tags)) into[t] = (into[t] || 0) + w * k;
  return into;
};
/** What a brief's words lean towards, as tags (src/data/taste.js BRIEF_TAGS). */
export function briefTags(prompt) {
  const text = clean(prompt);
  const out = {};
  for (const [re, tag] of BRIEF_TAGS)
    if (re.test(text)) out[tag] = (out[tag] || 0) + 1.5;
  return out;
}
/** What the picks `picks` ({ type, colour, layout, motion }) and the brief
    lean towards, as tags: the draft's reading of the brief when there is
    one, else its words'. */
export function profileOf(picks = {}, prompt = '', draft = null) {
  const p = draft?.lean?.length
    ? Object.fromEntries(draft.lean.map((t) => [t, 1.5]))
    : briefTags(prompt);
  for (const s of TASTE_STEPS) {
    const o = picks[s] && optionOf(s, picks[s], draft);
    if (o) add(p, o.tags || {});
  }
  return p;
}
/** The picks made before step `step`. */
export function picksBefore(picks = {}, step) {
  const at = TASTE_STEPS.indexOf(step);
  return Object.fromEntries(
    TASTE_STEPS.slice(0, at < 0 ? TASTE_STEPS.length : at)
      .filter((s) => picks[s])
      .map((s) => [s, picks[s]]),
  );
}
/** How well option `o` goes with `profile`: what they share, less what
    pulls the other way (OPPOSITES). */
export function scoreOf(o, profile) {
  let s = 0;
  for (const [t, w] of Object.entries(o.tags || {})) s += (profile[t] || 0) * w;
  for (const [a, b] of OPPOSITES)
    s -=
      0.8 *
      ((profile[a] || 0) * (o.tags?.[b] || 0) +
        (profile[b] || 0) * (o.tags?.[a] || 0));
  return s;
}
const fontKind = (name) => fontNamed(name)?.kind || 'sans';
const lead = (o) =>
  Object.entries(o.tags || {}).reduce(
    (best, x) => (x[1] > best[1] ? x : best),
    ['', -Infinity],
  )[0];
// How much a draft's ranking counts: its first suggestion more than a
// strong match on the brief's tags, each after it less, so with nothing
// picked its order leads, and picks re-rank it as they add up.
const RANK_BONUS = (rank) => (rank < 0 ? 0 : Math.max(1, 7 - rank * 1.1));

/** Step `step`'s choices and the draft's suggestions for it ({ id, why }
    in its order): the drafted palettes first among the colours. */
function poolOf(step, draft) {
  const said =
    step === 'colour'
      ? (draft?.palettes || []).map((p) => ({ id: p.id, why: p.why }))
      : draft?.[{ type: 'type', layout: 'layouts', motion: 'motions' }[step]] ||
        [];
  // (Fil's own palettes too, but none that looks like one drafted.)
  const drafted = draft?.palettes || [];
  const pool =
    step === 'colour'
      ? [
          ...drafted,
          ...PALETTES.filter(
            (p) => !drafted.some((d) => alike(d.colours, p.colours)),
          ),
        ]
      : POOLS[step];
  return { pool, said };
}
const near = (a, b) => {
  const [x, y] = [rgb(a), rgb(b)];
  // Weighted RGB distance ("redmean"), about 0–765.
  const r = (x[0] + y[0]) / 2;
  return Math.sqrt(
    (2 + r / 256) * (x[0] - y[0]) ** 2 +
      4 * (x[1] - y[1]) ** 2 +
      (2 + (255 - r) / 256) * (x[2] - y[2]) ** 2,
  );
};
/** Whether two palettes read as the same one beside each other: the same
    page (the accent alone doesn't tell two creams apart), or a close page
    and accent. */
export const alike = (a, b) =>
  near(a.bg, b.bg) < 30 ||
  (near(a.bg, b.bg) < 40 && near(a.accent, b.accent) < 90);
/** A colour's hue in degrees, and whether it has one (not a grey). */
const hueOf = (h) => {
  const [r, g, b] = rgb(h).map((x) => x / 255);
  const hi = Math.max(r, g, b),
    d = hi - Math.min(r, g, b);
  if (d < 0.08) return null;
  const x =
    hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (x * 60 + 360) % 360;
};
/** Whether two palettes in one set would read as one: a close page and a
    close accent of the same hue (two creams with a rust and a green
    button are two; a moss and a glaze blue are two). */
const twin = (a, b) => {
  if (near(a.bg, b.bg) >= 40 || near(a.accent, b.accent) >= 120) return false;
  const [x, y] = [hueOf(a.accent), hueOf(b.accent)];
  return (
    x == null ||
    y == null ||
    Math.min(Math.abs(x - y), 360 - Math.abs(x - y)) < 40
  );
};

/** Step `step`'s options in the order they're offered for `profile` and
    the draft's suggestions (its order first when nothing was `picked`
    before this step), in sets of `count`: each set the best
    `count - 1` not shown yet, then one from another direction (the best
    whose strongest tag none of them leads with), so a set is never all one
    idea. Each carries the draft's reason for it (`why`) when it gave one. */
export function offerOrder(
  step,
  profile,
  count = 4,
  draft = null,
  picked = true,
) {
  const { pool, said } = poolOf(step, draft);
  const rank = new Map(said.map((x, i) => [x.id, i]));
  const why = new Map(said.map((x) => [x.id, x.why]));
  // (Nothing picked before this step: the draft's order leads outright.)
  const bonus = (id) =>
    !rank.has(id)
      ? 0
      : picked
        ? RANK_BONUS(rank.get(id))
        : 1000 - rank.get(id) * 100;
  const ranked = pool
    .map((o, i) => ({
      o: why.get(o.id) && !o.why ? { ...o, why: why.get(o.id) } : o,
      i,
      s: scoreOf(o, profile) + bonus(o.id),
    }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.o);
  const left = [...ranked];
  const sets = [];
  // (Type: one face of each kind in a set, a serif, a sans, a display face
  // or a mono, so the four differ at a glance and More brings the next of
  // each; colour: no two palettes that look alike.)
  const kind = (o) => (step === 'type' ? fontKind(o.head) : null);
  const most = () => 1;
  // (No more than two pages of nearly one colour, either.)
  const clash = (o, set) =>
    (step === 'colour' &&
      (set.some((x) => twin(x.colours, o.colours)) ||
        set.filter((x) => near(x.colours.bg, o.colours.bg) < 30).length >=
          2)) ||
    (kind(o) && set.filter((x) => kind(x) === kind(o)).length >= most(kind(o)));
  const take = (n) => {
    const set = [];
    for (let i = 0; i < left.length && set.length < n; ) {
      if (clash(left[i], set) && left.length - i > n - set.length) i++;
      else set.push(left.splice(i, 1)[0]);
    }
    return set;
  };
  while (left.length) {
    const set = take(Math.min(count - 1, left.length));
    if (left.length) {
      const leads = new Set(set.map(lead));
      const room = (o) => !clash(o, set);
      // (A palette made for the brand before one of Fil's: the other
      // direction among the drafted ones, else any drafted one that isn't
      // a twin, and only then Fil's.)
      const own = (o) => step === 'colour' && /^draft-/.test(o.id);
      const ours = left.some(own)
        ? [
            (o) => own(o) && !leads.has(lead(o)) && room(o),
            (o) => own(o) && room(o),
            (o) => own(o) && !set.some((x) => twin(x.colours, o.colours)),
          ]
        : [];
      const k =
        [
          ...ours,
          (o) => !leads.has(lead(o)) && room(o),
          (o) => !leads.has(lead(o)),
          (o) => room(o),
        ]
          .map((f) => left.findIndex(f))
          .find((i) => i >= 0) ?? 0;
      set.push(left.splice(k, 1)[0]);
    }
    sets.push(set);
  }
  return sets;
}
/** What's offered at step `step` given the picks before it, the brief and
    its draft: set `page` (wrapping round), and how many sets there are. */
export function offersFor(
  step,
  picks = {},
  prompt = '',
  { page = 0, count = 4, draft = null } = {},
) {
  const before = picksBefore(picks, step);
  const sets = offerOrder(
    step,
    profileOf(before, prompt, draft),
    count,
    draft,
    Object.keys(before).length > 0,
  );
  return {
    list: sets[((page % sets.length) + sets.length) % sets.length],
    sets: sets.length,
  };
}

/** A pick for step `step` Fil makes ("Surprise me"): one of the three best
    matches, by `rand` (0–1). */
export function surprise(
  step,
  picks,
  prompt,
  rand = Math.random,
  draft = null,
) {
  const before = picksBefore(picks, step);
  const best = offerOrder(
    step,
    profileOf(before, prompt, draft),
    4,
    draft,
    Object.keys(before).length > 0,
  )[0].slice(0, 3);
  return best[Math.min(best.length - 1, Math.floor(rand() * best.length))].id;
}

/* ---------- colours ---------- */

const HEX = /^#[0-9a-f]{6}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES = [
  'bg',
  'surface',
  'text',
  'muted',
  'accent',
  'onAccent',
  'border',
];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = ([r, g, b]) => {
  const c = (x) =>
    (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
/** The drawn art's colours (`var(--art-bg)`, `--art-1` to `--art-5`) in
    palette `p`, as CSS custom properties: its accent and the accent faded,
    then the darkest ink, a middle tone and the lightest, which stay dark,
    middle and light on a dark palette too (soil stays soil). */
export function artVars(p) {
  const mix = (a, b, k) => `color-mix(in oklab, ${a} ${k}%, ${b})`;
  const dark = lum(rgb(p.bg)) < lum(rgb(p.text));
  return dark
    ? {
        '--art-bg': mix(p.accent, p.surface, 18),
        '--art-1': p.accent,
        '--art-2': mix(p.accent, p.surface, 42),
        '--art-3': mix(p.bg, '#000', 55),
        '--art-4': mix(p.text, p.bg, 34),
        '--art-5': mix(p.text, '#fff', 80),
      }
    : {
        '--art-bg': mix(p.accent, p.surface, 13),
        '--art-1': p.accent,
        '--art-2': mix(p.accent, p.surface, 30),
        '--art-3': p.text,
        '--art-4': mix(p.text, p.surface, 42),
        '--art-5': mix(p.surface, '#fff', 72),
      };
}
/** The contrast between colours `a` and `b` (#rrggbb), 1 to 21. */
export function contrastOf(a, b) {
  const [hi, lo] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** `fg` taken towards black or white (whichever reads on `bg`), as little as
    it takes to reach `need`. */
function readable(fg, bg, need) {
  if (contrastOf(fg, bg) >= need) return fg;
  const to =
    contrastOf('#000000', bg) >= contrastOf('#ffffff', bg)
      ? [0, 0, 0]
      : [255, 255, 255];
  const from = rgb(fg);
  for (let t = 0.04; t < 1; t += 0.04) {
    const c =
      '#' +
      from
        .map((x, i) =>
          Math.round(x + (to[i] - x) * t)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
    if (contrastOf(c, bg) >= need + 0.02) return c;
  }
  return to[0] ? '#ffffff' : '#000000';
}
const short = (h) =>
  /^#[0-9a-f]{3}$/i.test(h || '')
    ? '#' + [...h.slice(1)].map((x) => x + x).join('')
    : h;
/** Palette `p` ({ bg, surface, text, muted, accent, onAccent, border }) made
    to read: text 7:1 on the page, muted 4.5:1 on page and cards, the accent
    3:1 on the page and what's on it 4.5:1, each moved as little as that
    takes; null when a colour isn't #rrggbb. */
export function fixPalette(p) {
  if (!p || typeof p !== 'object') return null;
  const c = Object.fromEntries(
    ROLES.map((k) => [k, String(short(p[k]) || '').toLowerCase()]),
  );
  if (!ROLES.every((k) => HEX.test(c[k]))) return null;
  c.text = readable(c.text, c.bg, 7);
  c.muted = readable(readable(c.muted, c.surface, 4.5), c.bg, 4.5);
  c.accent = readable(c.accent, c.bg, 3);
  c.onAccent = readable(c.onAccent, c.accent, 4.5);
  return { ...c, heading: c.text };
}
/** Whether `p` is a palette a node may keep: its roles as #rrggbb, reading
    as fixPalette makes them. */
export function goodPalette(p) {
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    typeof p.name !== 'string' ||
    p.name.length > 40
  )
    return false;
  if (!ROLES.every((k) => typeof p[k] === 'string' && HEX.test(p[k])))
    return false;
  return (
    contrastOf(p.text, p.bg) >= 6.9 &&
    contrastOf(p.muted, p.bg) >= 4.4 &&
    contrastOf(p.muted, p.surface) >= 4.4 &&
    contrastOf(p.onAccent, p.accent) >= 4.4 &&
    contrastOf(p.accent, p.bg) >= 2.9
  );
}
/** Palette `p` (kept on a node, or a draft's) as a colour option. */
function paletteOption(p, extra = {}) {
  const colours = Object.fromEntries(ROLES.map((k) => [k, p[k]]));
  colours.heading = p.text;
  return {
    id: 'custom',
    name: p.name || 'Your palette',
    colours,
    dark: lum(rgb(p.bg)) < 0.18,
    tags: {},
    custom: true,
    ...extra,
  };
}

/* ---------- Sonnet's draft ---------- */

const arr = (v) => (Array.isArray(v) ? v : []);
const s = (v, n) => cut(clean(typeof v === 'string' ? v : ''), n);
/** Sonnet's draft of a site before it's made (server/tasteDraft.js), as the
    picker uses it, from its two parts as they come: `words`, the hero's
    words and what follows it, what the brand leans towards and its ranking
    of the type pairings; `looks`, palettes it made (fixed to read) and its
    ranking of the layouts and motions. Each ranking is library ids with a
    reason (`why`). Null when the words have no headline. */
export function cleanDraft(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const headline = s(raw.headline, 80).replace(/\.$/, '');
  if (!headline) return null;
  return {
    brand: s(raw.brand, 40),
    headline,
    subhead: s(raw.subhead, 220),
    cta: s(raw.cta, 24),
    cta2: s(raw.cta2, 32),
    nav: arr(raw.nav)
      .map((x) => s(x, 18))
      .filter(Boolean)
      .slice(0, 4),
    items: arr(raw.items)
      .map((i) => ({
        title: s(i?.title, 42),
        line: s(i?.line, 70),
        meta: s(i?.meta, 18),
      }))
      .filter((i) => i.title)
      .slice(0, 4),
    proof: s(raw.proof, 120),
    lean: [...new Set(arr(raw.lean).filter((t) => TAGS.includes(t)))].slice(
      0,
      6,
    ),
    type: rankedOf(raw.type, 'type'),
  };
}
const rankedOf = (list, step) => {
  const seen = new Set();
  return arr(list)
    .filter((x) => BY_ID[step].has(x?.id) && !seen.has(x.id) && seen.add(x.id))
    .map((x) => ({ id: x.id, why: s(x.why, 90) }))
    .slice(0, 8);
};
/** The draft's looks part (see cleanDraft): { palettes, layouts, motions }. */
export function cleanLooks(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const palettes = arr(raw.palettes)
    .map((p) => ({ p, c: fixPalette(p) }))
    .filter((x) => x.c)
    .slice(0, 6)
    .map(({ p, c }, i) =>
      paletteOption(
        { ...c, name: s(p.name, 24) || `Palette ${i + 1}` },
        {
          id: `draft-${i + 1}`,
          why: s(p.why, 90),
          tags: Object.fromEntries(
            [...new Set(arr(p.lean).filter((t) => TAGS.includes(t)))]
              .slice(0, 5)
              .map((t) => [t, 1]),
          ),
        },
      ),
    );
  return {
    palettes,
    layouts: rankedOf(raw.layouts, 'layout'),
    motions: rankedOf(raw.motions, 'motion'),
  };
}
/** The words a picker sets its choices in: the brief's own (briefWords),
    with the draft's in their place once it has come. */
export function draftWords(prompt, draft = null) {
  const w = briefWords(prompt);
  if (!draft) return w;
  if (!draft.headline) return w;
  const items = draft.items?.length >= 3 ? draft.items : null;
  return {
    ...w,
    brand: draft.brand || w.brand,
    headline: draft.headline,
    paragraph: draft.subhead || w.paragraph,
    cta: draft.cta || w.cta,
    cta2: draft.cta2 || w.cta2,
    nav: draft.nav?.length >= 3 ? draft.nav.slice(0, 3) : w.nav,
    items: items ? items.map((i) => i.title) : w.items,
    rows: items ? items.map((i) => [i.title, i.line, i.meta]) : w.rows,
    proof: draft.proof || '',
    drafted: true,
  };
}

/* The drawn hero art: SVG Sonnet draws for the brief, kept to shapes,
   lines and gradients in the palette's art colours (var(--art-*)), rebuilt
   from what's allowed so nothing else gets through. */
const ART_TAGS = Object.fromEntries(
  [
    'svg',
    'g',
    'path',
    'circle',
    'ellipse',
    'rect',
    'line',
    'polyline',
    'polygon',
    'defs',
    'linearGradient',
    'radialGradient',
    'stop',
    'clipPath',
  ].map((t) => [t.toLowerCase(), t]),
);
const NUM = /^[\d\s.,+eE%-]{1,400}$/;
const PAINT =
  /^(none|currentColor|transparent|#[0-9a-f]{3,8}|var\(--art-(?:bg|[1-5])\)|url\(#[\w-]{1,40}\))$/i;
const TRANSFORM =
  /^(?:\s*(?:matrix|translate|scale|rotate|skewX|skewY)\([\d\s.,+eE-]{1,120}\)\s*,?)+$/;
const ART_ATTRS = {
  viewbox: [NUM, 'viewBox'],
  d: [/^[MmLlHhVvCcSsQqTtAaZz\d\s.,+eE-]{1,6000}$/],
  points: [NUM],
  ...Object.fromEntries(
    [
      'cx',
      'cy',
      'r',
      'rx',
      'ry',
      'x',
      'y',
      'x1',
      'y1',
      'x2',
      'y2',
      'width',
      'height',
      'stroke-width',
      'stroke-miterlimit',
      'stroke-dasharray',
      'opacity',
      'fill-opacity',
      'stroke-opacity',
      'offset',
      'stop-opacity',
      'fx',
      'fy',
    ].map((a) => [a, [NUM]]),
  ),
  transform: [TRANSFORM],
  gradienttransform: [TRANSFORM, 'gradientTransform'],
  fill: [PAINT],
  stroke: [PAINT],
  'stop-color': [PAINT],
  'clip-path': [/^url\(#[\w-]{1,40}\)$/],
  id: [/^[\w-]{1,40}$/],
  'stroke-linecap': [/^(butt|round|square)$/],
  'stroke-linejoin': [/^(miter|round|bevel)$/],
  'fill-rule': [/^(nonzero|evenodd)$/],
  'clip-rule': [/^(nonzero|evenodd)$/],
  gradientunits: [/^(userSpaceOnUse|objectBoundingBox)$/, 'gradientUnits'],
  spreadmethod: [/^(pad|reflect|repeat)$/, 'spreadMethod'],
};
export const MAX_ART = 12000;
/** SVG `svg` with only what the art may hold, as one <svg> sized to cover
    its frame (null when nothing's left of it). */
export function cleanArt(svg) {
  const src = String(svg || '').slice(0, 40000);
  const out = [];
  let depth = 0;
  for (const m of src.matchAll(
    /<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*(\/?)>/g,
  )) {
    const tag = ART_TAGS[m[2].toLowerCase()];
    if (!tag) continue;
    if (m[1]) {
      if (depth > 0) {
        out.push(`</${tag}>`);
        depth -= tag === 'svg' ? 0 : 0;
      }
      continue;
    }
    if (!out.length && tag !== 'svg') return null;
    const attrs = [];
    for (const a of m[3].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const name = a[1].toLowerCase();
      const value = (a[2] ?? a[3] ?? '').trim();
      const rule = ART_ATTRS[name];
      if (rule && rule[0].test(value))
        attrs.push(`${rule[1] || name}="${value}"`);
    }
    if (tag === 'svg') {
      if (out.length) continue;
      const vb =
        attrs.find((x) => x.startsWith('viewBox=')) || 'viewBox="0 0 800 1000"';
      out.push(
        `<svg xmlns="http://www.w3.org/2000/svg" ${vb} preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">`,
      );
      depth = 1;
      continue;
    }
    out.push(
      `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}${m[4] ? ' /' : ''}>`,
    );
  }
  if (!out.length) return null;
  if (!out.at(-1).startsWith('</svg')) out.push('</svg>');
  const art = out.join('');
  return art.length <= MAX_ART &&
    /<(path|circle|ellipse|rect|polygon|polyline|line)\b/.test(art)
    ? art
    : null;
}

/* ---------- what a run and a node keep ---------- */

export const MAX_HEADLINE = 90;
export const MAX_SUBHEAD = 220;
const goodWords = (w) =>
  w &&
  typeof w === 'object' &&
  !Array.isArray(w) &&
  typeof w.headline === 'string' &&
  w.headline.length <= MAX_HEADLINE &&
  (w.subhead == null ||
    (typeof w.subhead === 'string' && w.subhead.length <= MAX_SUBHEAD)) &&
  Object.keys(w).every((k) => k === 'headline' || k === 'subhead');
/** Whether `t` is picks a run can take: an object of one to four steps,
    each a known option's id (or, for colour, a palette that reads), and
    the hero's words they saw, if drafted. */
export function validTaste(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return false;
  const keys = Object.keys(t);
  const steps = keys.filter((k) => k !== 'words' && k !== 'picture');
  return (
    steps.length > 0 &&
    steps.every(
      (k) =>
        TASTE_STEPS.includes(k) &&
        ((typeof t[k] === 'string' && !!BY_ID[k].get(t[k])) ||
          (k === 'colour' && goodPalette(t[k]))),
    ) &&
    (t.words == null || goodWords(t.words)) &&
    (t.picture == null || UUID.test(t.picture))
  );
}
/** A node's taste (`c.taste`), or a picker's picks with their draft, as a
    run's: its known picks (a drafted palette as its colours), and the
    words; null when nothing was picked. */
export function tasteIds(t, draft = null) {
  if (!t || typeof t !== 'object') return null;
  const out = {};
  for (const step of TASTE_STEPS) {
    const v = t[step];
    if (typeof v === 'string' && BY_ID[step].get(v)) out[step] = v;
    else if (step === 'colour') {
      const o =
        typeof v === 'string'
          ? optionOf('colour', v, draft)
          : v && typeof v === 'object'
            ? v
            : null;
      const flat = o?.colours
        ? {
            name: o.name,
            ...Object.fromEntries(ROLES.map((k) => [k, o.colours[k]])),
          }
        : o;
      if (goodPalette(flat)) out.colour = flat;
    }
  }
  if (!Object.keys(out).length) return null;
  const words =
    t.words &&
    goodWords({
      headline: s(t.words.headline, MAX_HEADLINE),
      ...(t.words.subhead ? { subhead: s(t.words.subhead, MAX_SUBHEAD) } : {}),
    });
  if (words)
    out.words = {
      headline: s(t.words.headline, MAX_HEADLINE),
      ...(t.words.subhead ? { subhead: s(t.words.subhead, MAX_SUBHEAD) } : {}),
    };
  // The hero's photograph drawn with the draft (an asset of the workspace's),
  // which the run is given as a reference.
  if (typeof t.picture === 'string' && UUID.test(t.picture))
    out.picture = t.picture.toLowerCase();
  return out;
}
/** Whether a site's node still asks for its look before its first run:
    nothing picked or skipped yet. */
export const tasteAsks = (c) => !c?.taste || typeof c.taste !== 'object';
/** The picks' names, in order: "Editorial · Sand · Split · Gentle". */
export const tasteLabel = (t, draft = null) =>
  TASTE_STEPS.map((step) => t?.[step] && optionOf(step, t[step], draft)?.name)
    .filter(Boolean)
    .join(' · ');

const stackOf = (name) => {
  const f = fontNamed(name);
  return f ? fontStack(f) : `'${name}', sans-serif`;
};
const corners = (r) =>
  r >= 999
    ? 'pill-shaped buttons and fields, 18 px corners on cards'
    : r === 0
      ? 'square corners everywhere'
      : `${r} px corners on buttons and fields, ${Math.min(28, r * 2)} px on cards`;

/** What picks `t` tell the page run, as the model reads it (agentTexts):
    the type as fonts and settings, the palette as the design system's
    colour tokens, the hero's layout, the motion stance and the hero's
    words they saw. Empty when nothing was picked. */
export function tasteText(t) {
  const ids = tasteIds(t);
  if (!ids) return '';
  const lines = [];
  const ty = ids.type && optionOf('type', ids.type);
  if (ty)
    lines.push(
      `- Type (${ty.name}): ${ty.spec}. Headings in ${ty.head}, weight ${ty.weight}, letter-spacing ${ty.track}, line height ${ty.lh}, ${ty.upper ? 'in capitals' : 'in sentence case'}; body text in ${ty.body} at 400, 17 to 18 px, line height 1.6. Tokens: --font-heading: ${stackOf(ty.head)}; --font-body: ${stackOf(ty.body)}; load ${ty.head === ty.body ? 'it' : 'both'} from Google Fonts with the weights used, and no other families. ${cap(corners(ty.radius))}.`,
    );
  const pa = ids.colour && optionOf('colour', ids.colour);
  if (pa) {
    const c = pa.colours;
    lines.push(
      `- Colour (${pa.name}): a ${pa.dark ? 'dark' : 'light'} page in exactly these tokens: --color-bg ${c.bg}, --color-surface ${c.surface}, --color-text ${c.text}, --color-heading ${c.heading}, --color-muted ${c.muted}, --color-accent ${c.accent}, --color-on-accent ${c.onAccent}, --color-border ${c.border}. Anything else is a tint of these (color-mix), never a new hue.`,
    );
  }
  const la = ids.layout && optionOf('layout', ids.layout);
  if (la) lines.push(`- Layout (${la.name}): ${la.spec}.`);
  const mo = ids.motion && optionOf('motion', ids.motion);
  if (mo) lines.push(`- Motion (${mo.name}): ${mo.spec}.`);
  if (ids.picture)
    lines.push(
      `- Hero picture: facet:asset/${ids.picture}, the photograph they saw in every choice. Make it the hero's main picture (an <img>, cropped to fit with object-fit: cover; its subject is whole in the middle) and don't make another for that place.`,
    );
  if (ids.words)
    lines.push(
      `- Words: the hero they saw read “${ids.words.headline}”${ids.words.subhead ? `, then “${ids.words.subhead}”` : ''}. Start the hero from these words, keeping their meaning, unless the request gives its own.`,
    );
  return `The look the person picked for this site before it was made, in Fil's taste picker: one design decision at a time, each chosen from choices drawn for them. Build the site in it: it settles the ${[ty && 'type', pa && 'colours', la && 'hero layout', mo && 'motion'].filter(Boolean).join(', ')}, even where the request describes a look of its own (the person chose these after seeing them), and the request settles everything else: the content, sections and voice.\n${lines.join('\n')}`.slice(
    0,
    MAX_TASTE,
  );
}
