import { EASES, MOTION, MOTION_KINDS, REST, resolveMotion } from '../motion.js';
import { breakpointWidths } from './cssValues.js';

/* A page as a prompt that builds it again in another tool (Claude Code,
   Lovable, v0, Cursor): what describePage (pageDescribe.js) measured of it
   where it runs, written out as a brief anyone can follow. Its look first
   (colours, fonts, text styles, corners and shadows, by how much each is
   used and by the page's own variable names), then each section from top
   to bottom with its words as they're written, its pictures (each with a
   link), what sits side by side, and the motion on each layer; then its
   pictures' links, how it should change on smaller screens, the site's
   other pages and its content. Written from measurements, with no model,
   so it's instant, free and says exactly what the page has. Pure. */

// The longest prompt a Lovable link takes (docs.lovable.dev, Build with URL);
// a longer one empties the whole link. Pictures and pages it reads, at most.
export const LOVABLE_MAX = 50000;
const LOVABLE_REFS = 10;
// The longest prompt Copy prompt gives.
export const PROMPT_MAX = 60000;

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const quote = (s) => `“${String(s).replace(/[“”]/g, '"')}”`;
const cutTo = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** The pictures `desc` shows, by address, in the order they come. */
export function picturesIn(desc) {
  const out = [];
  const walk = (items) => {
    for (const x of items || []) {
      if ((x.k === 'img' || x.k === 'video') && x.src && !out.includes(x.src))
        out.push(x.src);
      if (x.k === 'video' && x.poster && !out.includes(x.poster))
        out.push(x.poster);
      if (x.look?.picture && !out.includes(x.look.picture))
        out.push(x.look.picture);
      walk(x.items);
      for (const p of x.parts || []) walk(p);
    }
  };
  for (const s of desc?.sections || []) {
    if (s.look?.picture && !out.includes(s.look.picture))
      out.push(s.look.picture);
    walk(s.items);
  }
  return out;
}

/* ---------- names for text styles ---------- */

function nameTypes(types) {
  const names = new Map();
  const roleOf = (t) =>
    Object.entries(t.roles).sort((a, b) => b[1] - a[1])[0]?.[0] || 'text';
  for (let l = 1; l <= 6; l++) {
    const best = types
      .filter((t) => t.roles['h' + l] && !names.has(t.k))
      .sort((a, b) => b.roles['h' + l] - a.roles['h' + l])[0];
    if (best) names.set(best.k, `Heading ${l}`);
  }
  const reading = (t) => (t.roles.text || 0) + (t.roles.link || 0);
  const body = types
    .filter((t) => !names.has(t.k) && reading(t))
    .sort((a, b) => reading(b) - reading(a))[0];
  if (body) names.set(body.k, 'Text');
  // The others by what they are and their size (and weight, past regular),
  // as "Text 18px", "Label 11px", "Heading 2, 48px".
  const taken = new Set(names.values());
  const WEIGHT = {
    500: 'medium',
    600: 'semibold',
    700: 'bold',
    800: 'extra bold',
    900: 'black',
  };
  for (const t of types) {
    if (names.has(t.k)) continue;
    const role = roleOf(t);
    const kind =
      role === 'button'
        ? 'Button text'
        : /^h\d$/.test(role)
          ? `Heading ${role[1]},`
          : (t.upper || t.ls >= 0.05) && t.size <= 15
            ? 'Label'
            : 'Text';
    const sized = `${kind} ${t.size}px`;
    const weighed = WEIGHT[t.weight] ? `${sized} ${WEIGHT[t.weight]}` : sized;
    // Told apart from a style of the same name by what differs: its colour,
    // else its line height.
    const like = types.find(
      (u) =>
        u !== t && names.has(u.k) && [sized, weighed].includes(names.get(u.k)),
    );
    const byColour = `${weighed}, ${t.color || 'no colour'}`;
    const byLine = `${weighed}, line height ${t.lh ?? 'normal'}`;
    const tries = [
      ...new Set([
        ...(kind === 'Button text' ? [kind] : []),
        ...(kind === 'Text' && t.size === body?.size ? [] : [sized]),
        weighed,
        ...(like && like.color === t.color
          ? [byLine, byColour]
          : [byColour, byLine]),
        `${byColour}, line height ${t.lh ?? 'normal'}`,
      ]),
    ];
    let n = tries.find((x) => !taken.has(x));
    for (let i = 2; !n; i++)
      if (!taken.has(`${tries.at(-1)} (${i})`)) n = `${tries.at(-1)} (${i})`;
    taken.add(n);
    names.set(t.k, n);
  }
  return names;
}

const typeSpec = (t) =>
  [
    `${t.family || 'the system font'} ${t.weight}`,
    `${t.size}px`,
    t.lh && `line height ${t.lh}`,
    t.ls && `letter spacing ${t.ls}em`,
    t.upper && 'uppercase',
    t.italic && 'italic',
    t.color,
  ]
    .filter(Boolean)
    .join(', ');

/* ---------- motion ---------- */

const EASE = Object.fromEntries(EASES.map((e) => [e.v, e.label.toLowerCase()]));
const VERB = {
  appear: 'appears',
  scroll: 'moves on scroll',
  hover: 'on hover',
  press: 'on press',
  loop: 'loops',
  words: 'its words',
};

/** What a layer's motion `value` of `kind` does, in words, with its numbers. */
export function motionWords(kind, value) {
  const k = MOTION[kind];
  const r = resolveMotion(kind, value);
  const label = r.preset ? k.presets[r.preset].label : 'Custom';
  const moved = [];
  if (r.opacity !== REST.opacity) moved.push(`opacity ${r.opacity}`);
  if (r.x)
    moved.push(`${Math.abs(r.x)}px to the ${r.x < 0 ? 'left' : 'right'}`);
  if (r.y) moved.push(`${Math.abs(r.y)}px ${r.y < 0 ? 'higher' : 'lower'}`);
  if (r.scale !== REST.scale) moved.push(`scale ${r.scale}`);
  if (r.rotate) moved.push(`turned ${r.rotate}°`);
  if (r.blur) moved.push(`blurred ${r.blur}px`);
  const at = moved.join(', ') || 'as it is';
  const ease = EASE[r.ease] || r.ease;
  const head = `${label} (${k.label.toLowerCase()})`;
  if (kind === 'appear')
    return `${head}: starts at ${at} and moves into place over ${r.duration} s, ${ease}${r.delay ? `, after ${r.delay} s` : ''}${r.stagger ? `, its children one after another ${r.stagger} s apart` : ''}, ${r.trigger === 'load' ? 'as the page opens' : 'as it scrolls into view'}${r.repeat === 'yes' ? ', each time' : ', once'}.`;
  if (kind === 'scroll')
    return r.mode === 'speed'
      ? `${head}: moves at ${round(1 - (r.speed || 0))}× the speed of the scroll (parallax).`
      : r.mode === 'across'
        ? `${head}: goes from ${at} to the opposite as the page scrolls past it.`
        : `${head}: goes from ${at} to as it is while it scrolls into view.`;
  if (kind === 'words') {
    const piece = r.by === 'letters' ? 'letter' : 'word';
    if (r.by === 'lines')
      return `${head}: each line of the text rises from behind a mask over ${r.duration} s, ${r.stagger} s after the one before, as it comes into view.`;
    if (r.by === 'type')
      return `${head}: its letters appear one at a time, ${r.stagger} s apart, with a caret, as it comes into view.`;
    if (r.by === 'scramble')
      return `${head}: random letters settle into its words from the start to the end of the text over ${r.duration} s, as it comes into view.`;
    if (r.by === 'count')
      return `${head}: the numbers in the text count up from 0 over ${r.duration} s, as it comes into view.`;
    if (r.by === 'read')
      return `${head}: its words go from opacity ${r.opacity} to full, one after another, as the page scrolls past.`;
    return `${head}: each ${piece} starts at ${at} and moves into place over ${r.duration} s, ${ease}, ${r.stagger} s after the one before, as it comes into view.`;
  }
  if (kind === 'hover')
    return `${head}: goes to ${at} over ${r.duration} s, ${ease}, while the pointer is over it.`;
  if (kind === 'press')
    return `${head}: goes to ${at} over ${r.duration} s while it's pressed.`;
  return `${head}: ${r.mode === 'cycle' ? `goes round (${at})` : r.mode === 'mirror' ? `swings between ${at} and the opposite` : `goes to ${at} and back`} every ${r.duration} s, ${ease}, over and over.`;
}

/* ---------- the prompt ---------- */

/** `desc` (describePage's) as a prompt, at most `max` characters, shorter
    on long pages. `pictures`: each picture's address on the page → a link
    another tool can read (null when there's none), working until `until`
    (a time) when it's one of `ending` (addresses on the page whose links
    end; else those whose link isn't the address itself). `site`: { pages: [{ name, slug,
    home, here, detail }], data: [{ name, data }] }, for a page of a site.
    Returns { text, pictures (how many), shortened }. */
export function pagePrompt(
  desc,
  {
    pictures = new Map(),
    until = null,
    ending = null,
    site = null,
    max = PROMPT_MAX,
  } = {},
) {
  let out = null;
  for (let level = 0; level < 4; level++) {
    out = write(desc, { pictures, until, ending, site, level });
    if (out.text.length <= max) return { ...out, shortened: level > 0 };
  }
  return { ...out, text: cutTo(out.text, max), shortened: true };
}

function write(desc, { pictures, until, ending, site, level }) {
  const LIMIT = [600, 300, 160, 100][level];
  const DETAIL = [24, 8, 4, 3][level];
  const DATA = [12000, 4000, 1500, 0][level];
  const words = (t) => quote(cutTo(t, LIMIT));
  const types = desc.types || [];
  const typeBy = new Map(types.map((t) => [t.k, t]));
  const names = nameTypes(types);
  const colourVar = new Map();
  for (const v of desc.vars || [])
    if (v.c && !colourVar.has(v.c)) colourVar.set(v.c, v.name);
  const L = [];
  const add = (s = '') => L.push(s);

  // Pictures by number, in the order they come.
  // (One without an address, drawn into the page, is known by its entry.)
  const pics = [];
  const picOf = new Map();
  const pic = (src, alt, entry) => {
    const key = src || entry;
    let p = picOf.get(key);
    if (!p) {
      pics.push(
        (p = {
          n: pics.length + 1,
          src,
          alt,
          url: src ? (pictures.get(src) ?? null) : null,
        }),
      );
      picOf.set(key, p);
    }
    if (!p.alt && alt) p.alt = alt;
    return `Picture ${p.n}`;
  };
  const moves = new Map();
  const motion = (m) => {
    if (!m) return '';
    const parts = [];
    for (const kind of MOTION_KINDS) {
      if (m[kind] == null) continue;
      const r = resolveMotion(kind, m[kind]);
      const label = r.preset ? MOTION[kind].presets[r.preset].label : 'Custom';
      moves.set(`${kind}|${m[kind]}`, [kind, m[kind]]);
      parts.push(
        `${VERB[kind]}: ${label}${kind === 'appear' && r.delay ? `, ${r.delay} s later` : ''}`,
      );
    }
    return parts.length ? ` · ${parts.join(' · ')}` : '';
  };
  const typeName = (y, fallback) => (y && names.get(y)) || fallback;
  // A link to another page of the site, by that page's address (pages link
  // to each other's files, index.html and about.html, in Fil).
  const pathOf = (p) => (p.home ? '/' : `/${p.slug || ''}`);
  const toPage = new Map(
    (site?.pages || []).filter((p) => p.href).map((p) => [p.href, pathOf(p)]),
  );
  const arrow = (href) => (href ? ` → ${toPage.get(href) || href}` : '');
  const lookWords = (look) => {
    if (!look) return '';
    return [
      look.fill &&
        `${look.fill}${colourVar.has(look.fill) ? ` (${colourVar.get(look.fill)})` : ''}`,
      look.gradient && `a gradient: ${look.gradient}`,
      look.picture && `${pic(look.picture)} behind it`,
      look.border && `${look.border} border`,
      look.lines && `a line of ${look.lines}`,
      look.radius && `${look.radius} corners`,
      look.shadow && `shadow ${look.shadow}`,
      look.backdrop && `frosted (backdrop ${look.backdrop})`,
    ]
      .filter(Boolean)
      .join(', ');
  };
  const buttonWords = (x) => {
    const l = x.look || {};
    const kind =
      l.fill || l.gradient
        ? `filled ${l.fill || 'with a gradient'}`
        : l.border
          ? `outlined, ${l.border}`
          : 'plain';
    const t = typeBy.get(x.y);
    return [
      kind,
      t?.color && `${t.color} text`,
      l.radius && `${l.radius} corners`,
      x.pad && `${x.pad} padding`,
      l.shadow && 'a shadow',
    ]
      .filter(Boolean)
      .join(', ');
  };
  const picWords = (x) => {
    const name = pic(x.src, x.alt, x);
    return `${name}${x.alt ? ` ${quote(x.alt)}` : ''}, ${x.w} × ${x.h}${x.fit === 'cover' ? ', fills its box (cropped)' : x.fit === 'contain' ? ', fits inside its box' : ''}${x.radius ? `, ${x.radius} corners` : ''}${x.bg ? ', as the box’s background' : ''}`;
  };
  // One line for an entry that's a single thing, or null for one with parts.
  const lineOf = (x) => {
    const m = motion(x.m);
    switch (x.k) {
      case 'h': {
        const n = typeName(x.y, `Heading ${x.l}`);
        return `${n.startsWith('Heading') ? n : `Heading ${x.l} (${n})`}: ${words(x.t)}${m}`;
      }
      case 't': {
        const links = x.links
          ?.filter((a) => a.href)
          .map((a) => `${quote(a.t)}${arrow(a.href)}`);
        return `${typeName(x.y, 'Text')}: ${words(x.t)}${links?.length ? ` (links: ${links.join(', ')})` : ''}${m}`;
      }
      case 'a':
        return `Link ${quote(x.t)}${arrow(x.href)}${names.has(x.y) && names.get(x.y) !== 'Text' ? ` (${names.get(x.y)})` : ''}${m}`;
      case 'btn':
        return `Button ${quote(x.t || 'icon')}${arrow(x.href)} (${buttonWords(x)})${m}`;
      case 'img':
        return `${picWords(x)}${m}`;
      case 'video':
        return `Video${x.src ? ` (${pic(x.src)})` : ''}, ${x.w} × ${x.h}${x.auto ? ', plays by itself' : ''}${x.loop ? ', loops' : ''}${x.poster ? `, ${pic(x.poster)} before it plays` : ''}${m}`;
      case 'svg':
        return x.w <= 64 && x.h <= 64
          ? `Icon${x.label ? ` ${quote(x.label)}` : ''}, ${x.w} × ${x.h}${x.color ? `, ${x.color}` : ''}${m}`
          : `Drawing${x.label ? ` ${quote(x.label)}` : ''} (SVG), ${x.w} × ${x.h}${m}`;
      case 'canvas':
        return `Live drawing, ${x.w} × ${x.h} (a canvas drawn by code: make one like it)${m}`;
      case 'embed':
        return `Embedded page ${x.src}, ${x.w} × ${x.h}${m}`;
      case 'field':
        return `Field ${quote(x.label || x.ph || x.value || x.type)} (${x.type})${x.ph ? `, placeholder ${quote(x.ph)}` : ''}${x.options?.length ? `, options ${x.options.map(quote).join(', ')}` : ''}${m}`;
      case 'list': {
        const items = x.items
          .slice(0, DETAIL * 2)
          .map((t) => quote(cutTo(t, LIMIT / 2)));
        return `${x.ordered ? 'Numbered list' : 'List'}: ${items.join(' · ')}${x.items.length > items.length || x.more ? ` and ${x.items.length - items.length + (x.more || 0)} more` : ''}${m}`;
      }
      case 'line':
        return `A divider line${x.color ? `, ${x.color}` : ''}`;
      case 'shape':
        return `Shape, ${x.w} × ${x.h} (${lookWords(x.look)})${m}`;
      default:
        return null;
    }
  };
  const ONE_LINE = new Set([
    'h',
    't',
    'a',
    'btn',
    'img',
    'video',
    'svg',
    'canvas',
    'embed',
    'field',
    'list',
    'line',
    'shape',
  ]);
  const simple = (items) =>
    items.length <= 6 && items.every((x) => ONE_LINE.has(x.k));
  const emit = (items, depth) => {
    const pad = '  '.repeat(depth) + '- ';
    for (let i = 0; i < items.length; i++) {
      const x = items[i];
      const line = lineOf(x);
      if (line != null) {
        // The same thing again and again (bars of a drawn chart, dots):
        // once, with how many.
        let n = 1;
        while (
          i + n < items.length &&
          ['shape', 'svg', 'line'].includes(x.k) &&
          lineOf(items[i + n]) === line
        )
          n++;
        i += n - 1;
        L.push(pad + (n > 1 ? `${n} times, one after another: ${line}` : line));
        continue;
      }
      if (x.k === 'box') {
        const what =
          x.tag === 'form'
            ? 'Form'
            : x.tag === 'a'
              ? `Box linked${arrow(x.href)}`
              : 'Box';
        const look = lookWords(x.look);
        L.push(
          `${pad}${what}${x.name ? ` ${quote(x.name)}` : ''}${look ? ` (${look})` : ''}${motion(x.m)}:`,
        );
        emit(x.items, depth + 1);
        continue;
      }
      if (x.k !== 'cols') continue;
      const parts = x.parts;
      const allOne = parts.every(
        (p) => p.length === 1 && (p[0].k === 'a' || p[0].k === 'btn'),
      );
      if (allOne) {
        const links = parts.map((p) => p[0]);
        const kind = links.every((a) => a.k === 'btn')
          ? 'Buttons'
          : links.every((a) => a.k === 'a')
            ? 'Links'
            : 'Links and buttons';
        L.push(
          `${pad}${kind} side by side, ${x.spread ? 'spread across' : `${x.gap}px apart`}: ${links.map((a) => `${quote(a.t)}${arrow(a.href)}${a.k === 'btn' ? ` (button: ${buttonWords(a)})` : ''}`).join(' · ')}`,
        );
        continue;
      }
      const grid = `${x.cols} columns${x.rows > 1 ? ` and ${x.rows} rows` : ''}, ${x.spread && x.rows === 1 ? 'spread across the row' : `${x.gap}px apart`}`;
      if (x.same) {
        const box =
          parts[0].length === 1 && parts[0][0].k === 'box' ? parts[0][0] : null;
        const noun = box ? 'cards' : 'items';
        const look = box ? lookWords(box.look) : '';
        L.push(
          `${pad}${parts.length + (x.more || 0)} ${noun} in ${grid}${look ? `, each ${look}` : ''}${box ? motion(box.m) : ''}:`,
        );
        parts.slice(0, DETAIL).forEach((p, i) => {
          const inner = box ? p[0].items : p;
          if (simple(inner))
            L.push(
              `${'  '.repeat(depth + 1)}- ${noun === 'cards' ? 'Card' : 'Item'} ${i + 1}: ${inner.map(lineOf).join(' · ')}`,
            );
          else {
            L.push(
              `${'  '.repeat(depth + 1)}- ${noun === 'cards' ? 'Card' : 'Item'} ${i + 1}:`,
            );
            emit(inner, depth + 2);
          }
        });
        const left = parts.length - DETAIL + (x.more || 0);
        if (left > 0)
          L.push(
            `${'  '.repeat(depth + 1)}- and ${plural(left, noun === 'cards' ? 'more card' : 'more item')} like these`,
          );
        continue;
      }
      L.push(
        `${pad}${grid}${x.widths?.length ? ` (${x.widths.map((w) => `${w}px`).join(', ')} wide)` : ''}:`,
      );
      parts.forEach((p, i) => {
        L.push(`${'  '.repeat(depth + 1)}- Column ${i + 1}:`);
        emit(p, depth + 2);
      });
    }
  };

  /* The brief. */
  add(
    'Build this web page exactly as it’s described below: the same words, colours, fonts, sizes, layout and motion. Use the words as they’re written here, and don’t add or leave out sections.',
  );
  add();
  if (desc.title) add(`Page: ${desc.title}`);
  if (desc.about) add(`About: ${desc.about}`);
  if (desc.lang) add(`Language: ${desc.lang}`);
  add(
    `Measured at ${desc.width}px wide; the whole page is ${desc.height}px tall.`,
  );

  /* Its look. */
  add();
  add('## Look');
  add();
  add('Colours (most used first):');
  const uses = (c) =>
    [c.bg > 0 && 'backgrounds', c.text > 0 && 'text', c.line > 0 && 'borders']
      .filter(Boolean)
      .join(', ');
  const colours = (desc.colours || []).filter(
    (c) => c.bg >= 400 || c.text >= 2 || c.line >= 1,
  );
  if (!colours.some((c) => c.c === desc.bg))
    add(
      `- ${desc.bg}${colourVar.has(desc.bg) ? ` (${colourVar.get(desc.bg)})` : ''}: the page’s background`,
    );
  for (const c of colours.slice(0, 12))
    add(
      `- ${c.c}${colourVar.has(c.c) ? ` (${colourVar.get(c.c)})` : ''}: ${c.c === desc.bg ? 'the page’s background' : uses(c)}`,
    );
  const named = (desc.vars || []).filter((v) => v.c || v.font || v.v);
  if (named.length && level < 2) {
    add();
    add(
      'Its variables, to keep as CSS variables (or theme tokens) under these names:',
    );
    for (const v of named.slice(0, 40))
      add(`- ${v.name}: ${v.c || v.font || v.v}`);
  }
  // Fonts, by how much text each sets.
  const fonts = new Map();
  for (const t of types) {
    if (!t.family) continue;
    const f = fonts.get(t.family) || { n: 0, w: new Set() };
    f.n += t.n;
    f.w.add(t.weight);
    fonts.set(t.family, f);
  }
  if (fonts.size) {
    add();
    add('Fonts:');
    const google = new Set((desc.google || []).map((f) => f.toLowerCase()));
    const own = new Set((desc.faces || []).map((f) => f.toLowerCase()));
    for (const [family, f] of [...fonts].sort((a, b) => b[1].n - a[1].n)) {
      const from = google.has(family.toLowerCase())
        ? ' (Google Fonts)'
        : own.has(family.toLowerCase())
          ? ' (a font file of its own: use the same font, or the closest Google Font)'
          : /^(system-ui|-apple-system|ui-|sans-serif|serif|monospace|blinkmacsystemfont|helvetica|arial|georgia|times)/i.test(
                family,
              )
            ? ' (the system font)'
            : '';
      add(
        `- ${family}${from}: weights ${[...f.w].sort((a, b) => a - b).join(', ')}`,
      );
    }
  }
  const listed = types.filter(
    (t) =>
      names.has(t.k) && (t.n >= 3 || /^(Heading|Button)/.test(names.get(t.k))),
  );
  const order = (n) => (n.startsWith('Heading') ? +n.match(/\d/)[0] : 10);
  if (listed.length) {
    add();
    add('Text styles:');
    for (const t of listed
      .sort(
        (a, b) =>
          order(names.get(a.k)) - order(names.get(b.k)) || b.size - a.size,
      )
      .slice(0, 14))
      add(`- ${names.get(t.k)}: ${typeSpec(t)}`);
  }
  const shapes = [];
  if (desc.radii?.length)
    shapes.push(
      `- Corners: ${desc.radii.map((r) => `${r.v} (${plural(r.n, 'layer')})`).join(', ')}`,
    );
  if (desc.shadows?.length)
    shapes.push(
      `- Shadows: ${desc.shadows.map((r) => `${r.v} (${plural(r.n, 'layer')})`).join('; ')}`,
    );
  if (desc.blurs?.length)
    shapes.push(
      `- Frosted glass: backdrop ${desc.blurs.map((r) => r.v).join(', ')}`,
    );
  if (desc.widths?.length)
    shapes.push(
      `- The content runs ${desc.widths[0].v}px wide at most, centred.`,
    );
  if (desc.pads?.length)
    shapes.push(
      `- Sections have ${desc.pads[0].v}px of space at the top${
        desc.pads.length > 1
          ? ` (some ${desc.pads
              .slice(1)
              .map((p) => `${p.v}px`)
              .join(', ')})`
          : ''
      }.`,
    );
  if (shapes.length) {
    add();
    add('Shapes and space:');
    shapes.forEach((s) => add(s));
  }

  /* Its sections. */
  add();
  add('## Sections, from top to bottom');
  const TAGS = {
    header: 'Header',
    nav: 'Navigation',
    footer: 'Footer',
    aside: 'Side panel',
    form: 'Form',
  };
  (desc.sections || []).forEach((s, i) => {
    const title = s.name
      ? quote(s.name)
      : TAGS[s.tag] ||
        (s.heading ? `Section ${quote(s.heading)}` : `Section ${i + 1}`);
    const look = lookWords(s.look);
    const tall = `${s.h}px tall${s.h >= 860 && s.h <= 940 ? ' (the height of the screen)' : ''}`;
    const stuck =
      s.stuck === 'sticky'
        ? ', stays at the top as the page scrolls'
        : s.stuck === 'fixed'
          ? ', fixed in place over the page'
          : '';
    add();
    add(
      `${i + 1}. ${title}: ${tall}${s.w && desc.width && s.w < desc.width - 40 ? `, ${s.w}px wide` : ''}${look ? `, ${look}` : ''}${stuck}${motion(s.m)}`,
    );
    emit(s.items, 0);
  });

  /* Its pictures. */
  if (pics.length) {
    add();
    add('## Pictures');
    add();
    const ends =
      until &&
      pics.some((p) => p.url && (ending ? ending.has(p.src) : p.url !== p.src));
    if (ends)
      add(
        `Download each picture into the project and use it from there: these links stop working ${new Date(until).toUTCString().replace(/:\d\d GMT$/, ' UTC')}.`,
      );
    // Those with no link, a run at a time: written into the page itself, or
    // not shared.
    for (let i = 0; i < pics.length; i++) {
      const p = pics[i];
      if (p.url) {
        add(`- Picture ${p.n}${p.alt ? ` ${quote(p.alt)}` : ''}: ${p.url}`);
        continue;
      }
      let j = i;
      while (
        j + 1 < pics.length &&
        !pics[j + 1].url &&
        !pics[j + 1].src === !p.src
      )
        j++;
      const which =
        j > i ? `Pictures ${p.n} to ${pics[j].n}` : `Picture ${p.n}`;
      add(
        `- ${which}: ${p.src ? 'not shared, so use pictures like them' : 'written into the page itself, with no address: make pictures like them'}${j === i && p.alt ? ` (${quote(p.alt)})` : ''}`,
      );
      i = j;
    }
  }

  /* Its motion. */
  if (moves.size) {
    add();
    add('## Motion');
    add();
    for (const [kind, value] of moves.values())
      add(`- ${motionWords(kind, value)}`);
    add(
      '- With reduced motion asked for, leave out appear, scroll and loop motion (keep hover and press).',
    );
  }

  /* What its own code does. */
  if (desc.notes?.length || desc.libs?.length) {
    add();
    add('## What its own code does');
    add();
    if (desc.libs?.length) add(`- It uses ${desc.libs.join(', ')}.`);
    for (const n of desc.notes.slice(0, [12, 8, 4, 2][level])) add(`- ${n}`);
  }

  /* Smaller screens. */
  add();
  add('## Smaller screens');
  add();
  const h1 = types.find((t) => names.get(t.k) === 'Heading 1');
  add(`This is the page at ${desc.width}px wide. Make it responsive:`);
  const bw = breakpointWidths();
  add(
    `- Tablets (${bw.phone + 1} to ${bw.tablet}px wide): the same sections, with columns of three or more going to two, and less space around them.`,
  );
  add(
    `- Phones (up to ${bw.phone}px wide): columns stack in the order they’re in, cards go one across, the navigation folds into a menu button, side margins about 20px${h1 ? `, and Heading 1 comes down to about ${Math.round(h1.size * 0.6)}px` : ''}.`,
  );
  if (bw.large)
    add(
      `- Large screens (${bw.large}px wide and up, @media (min-width: ${bw.large}px)): the same layout, its content kept no wider than it reads well, with more space around it.`,
    );
  if (bw.small)
    add(
      `- Small phones (up to ${bw.small}px wide, @media (max-width: ${bw.small}px)): as on phones, with headings a little smaller and side margins about 16px.`,
    );

  /* The site. */
  const pages = site?.pages || [];
  if (pages.length > 1) {
    add();
    add('## The site');
    add();
    const here = pages.find((p) => p.here);
    const path = pathOf;
    add(
      `${here ? `This page is ${quote(here.name)} (${path(here)}). ` : ''}The site has these pages, each at its own address:`,
    );
    for (const p of pages) {
      const detail =
        p.detail &&
        (typeof p.detail === 'string'
          ? p.detail
          : p.detail.collection || p.detail.name || '');
      add(
        `- ${p.name}: ${detail ? `/${p.slug || detail}/<entry> (a page for each entry of ${quote(detail)})` : path(p)}${p.here ? ' (this page)' : ''}`,
      );
    }
    add(
      'Pages link to each other at those addresses, and share the navigation and footer.',
    );
  }
  const data = site?.data || [];
  if (data.length && DATA) {
    add();
    add('## Content');
    add();
    add(
      'The words and lists the page shows come from this data. Keep it as data the page reads (a JSON file), apart from the layout, so it’s easy to change:',
    );
    let room = DATA;
    for (const d of data) {
      if (room <= 0) break;
      const text = JSON.stringify(d.data, null, 1) || '';
      add();
      add(`${d.name}:`);
      add('```json');
      add(text.length > room ? `${text.slice(0, room)}\n… (cut short)` : text);
      add('```');
      room -= text.length;
    }
  }
  return {
    text:
      L.join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim() + '\n',
    pictures: pics.length,
  };
}

/** A link that opens Lovable with `prompt` written in its box (the person
    sends it), and up to ten references: `images` (pictures of the page,
    JPEG, PNG or WebP, by addresses ending in their type) and `pages` (live
    pages Lovable reads for their layout, words and look). Lovable reads
    only addresses on the open web. */
export function lovableLink(prompt, { images = [], pages = [] } = {}) {
  const typed = (u) => {
    try {
      const url = new URL(u);
      return (
        /^https?:$/.test(url.protocol) &&
        /\.(jpe?g|png|webp)$/i.test(url.pathname)
      );
    } catch {
      return false;
    }
  };
  const web = (u) => /^https:\/\//.test(u);
  const refs = [
    ...images.filter(typed).map((u) => ['images', u]),
    ...pages.filter(web).map((u) => ['html', u]),
  ].slice(0, LOVABLE_REFS);
  return `https://lovable.dev/#${[['prompt', cutTo(String(prompt || ''), LOVABLE_MAX)], ...refs].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
