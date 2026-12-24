import { isReactText, modulesOf, dataOf } from '../src/backend/reactApp.js';

/* What a React app edit gets wrong that a careful coding agent catches by
   reading its own diff: icons from two sets, styles in style attributes,
   icon names or links typed into components rather than the data, a
   blockquote or figure keeping the browser's margins, a property set twice
   in one rule. Found in what the edit added or changed (never in parts it
   left alone), and given back to the agent to fix once (writePage in
   server/code.js). */

// Icon sets that are brand logos, not interface icons.
const LOGO_SETS = new Set([
  'simple-icons',
  'logos',
  'skill-icons',
  'devicon',
  'devicon-plain',
  'cib',
]);
const ICON_RE =
  /(?:\bicon\s*=\s*\{?\s*["']|"icon"\s*:\s*")([a-z0-9]+(?:-[a-z0-9]+)*):([a-z0-9]+(?:-[a-z0-9]+)*)["']/g;
const count = (s, re) => (String(s).match(re) || []).length;

/** The CSS rules in `css` as [selector, body], comments left out. */
const rulesOf = (css) =>
  [
    ...String(css)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .matchAll(/([^{}@]+)\{([^{}]*)\}/g),
  ].map((m) => [m[1].trim(), m[2]]);

// A JSX tag, opening or closing, its attributes allowing {…} one brace deep.
const TAG_RE =
  /<(\/?)([a-zA-Z][\w.]*)((?:\s+[^\s=>/{}]+(?:=(?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\}))?)*)\s*(\/?)>/g;
/** The HTML elements a component's JSX writes with a className: each
    one's tag, its classes and the classes of the elements around it. */
function classedElements(code) {
  const out = [],
    stack = [];
  for (const [, close, tag, attrs, self] of String(code).matchAll(TAG_RE)) {
    if (!/^[a-z]/.test(tag)) continue;
    if (close) {
      const i = stack.map((e) => e.tag).lastIndexOf(tag);
      if (i >= 0) stack.length = i;
      continue;
    }
    const classes = (/\bclassName=["']([^"']+)["']/.exec(attrs)?.[1] || '')
      .split(/\s+/)
      .filter(Boolean);
    if (classes.length)
      out.push({
        tag,
        classes,
        around: new Set(stack.flatMap((e) => e.classes)),
      });
    if (!self) stack.push({ tag, classes });
  }
  return out;
}

/** Findings, each a sentence for the agent, for `after` as an edit of
    `before` (both an app's text); [] when there's nothing to fix. */
export function appFindings(before, after) {
  if (!isReactText(before) || !isReactText(after)) return [];
  const was = new Map(modulesOf(before).map((m) => [m.path, m.code]));
  const mods = modulesOf(after);
  const changed = mods.filter((m) => was.get(m.path) !== m.code);
  if (!changed.length) return [];
  const out = [];

  // One set for the interface (brand logos apart), across the whole app,
  // when the edit added or changed icons.
  const named = (t) =>
    [...JSON.stringify(dataOf(t) || {}).matchAll(ICON_RE)]
      .map((m) => m[1] + ':' + m[2])
      .join(' ');
  const touched =
    changed.some((m) => new RegExp(ICON_RE.source).test(m.code)) ||
    named(after) !== named(before);
  const sets = new Map();
  if (touched)
    for (const [, set, name] of String(after).matchAll(ICON_RE))
      if (!LOGO_SETS.has(set))
        sets.set(set, [...(sets.get(set) || []), `${set}:${name}`]);
  if (sets.size > 1) {
    const [main] = [...sets].sort((a, b) => b[1].length - a[1].length)[0];
    const odd = [...sets].filter(([s]) => s !== main).flatMap(([, n]) => n);
    out.push(
      `The interface icons mix sets: ${[...new Set(odd)].join(', ')} ${odd.length > 1 ? 'are' : 'is'} not from ${main}, which the rest use. Use the closest ${main} icon instead.`,
    );
  }

  for (const m of changed.filter((x) => !x.style)) {
    // Styles in style attributes the edit added.
    const added =
      count(m.code, /\bstyle=\{\{/g) -
      count(was.get(m.path) || '', /\bstyle=\{\{/g);
    if (added > 0)
      out.push(
        `${m.path} sets styles in style attributes: move them into a class in its CSS.`,
      );
    // Content the data should hold: a list of icon names, or links to
    // other sites, typed into a component.
    const iconNames = [
      ...m.code.matchAll(
        /['"]([a-z0-9]+(?:-[a-z0-9]+)*):[a-z0-9]+(?:-[a-z0-9]+)*['"]/g,
      ),
    ].filter(
      (x) => !/icon=\s*$/.test(m.code.slice(Math.max(0, x.index - 6), x.index)),
    );
    if (iconNames.length >= 2)
      out.push(
        `${m.path} holds its entries' icon names in its code: give each entry its icon in the data (an "icon" field) and read it from there.`,
      );
    const links =
      count(m.code, /\bhref=["']https?:\/\//g) -
      count(was.get(m.path) || '', /\bhref=["']https?:\/\//g);
    if (links > 0)
      out.push(
        `${m.path} types links to other sites into its code: put them in the data (with their labels and icons) and read them from there.`,
      );
    // A component reading the data itself, where the others take props.
    if (
      /^src\/components\//.test(m.path) &&
      /from\s+['"]\.\.?\/(?:\.\.\/)*data\.json['"]/.test(m.code) &&
      !/from\s+['"][^'"]*data\.json['"]/.test(was.get(m.path) || '')
    )
      out.push(
        `${m.path} imports the data itself: take what it shows as props from App, as the page's other components do.`,
      );
    // A blockquote or figure keeping the browser's margins.
    for (const [, tag, cls] of m.code.matchAll(
      /<(blockquote|figure)\b[^>]*\bclassName=["']([\w-]+)/g,
    )) {
      const own = mods
        .filter((x) => x.style)
        .flatMap((x) => rulesOf(x.code))
        .filter(([sel]) =>
          sel
            .split(',')
            .some(
              (s) => new RegExp(`\\.${cls}(?![\\w-])`).test(s) && !/:/.test(s),
            ),
        );
      if (!own.some(([, body]) => /(^|;)\s*margin\s*:/.test(body)))
        out.push(
          `The <${tag} className="${cls}"> in ${m.path} keeps the browser's margin, which indents it from what's around it: set margin: 0 (or the spacing it needs) in its CSS.`,
        );
    }
  }

  // A class's look that a more specific rule takes over (`.card p` setting
  // the colour `.card__num` gives its <p>), so it never shows; found where
  // the edit changed the element or either rule.
  const VISIBLE = [
    'color',
    'background',
    'background-color',
    'font-size',
    'font-family',
    'font-weight',
    'letter-spacing',
    'line-height',
    'text-transform',
  ];
  const propsOf = (body) =>
    body
      .split(';')
      .map((d) => d.split(':')[0].trim().toLowerCase())
      .filter(Boolean);
  const rules = mods
    .filter((x) => x.style)
    .flatMap((x) =>
      rulesOf(x.code).flatMap(([sel, body]) =>
        sel.split(',').map((s) => ({
          path: x.path,
          sel: s.trim(),
          props: propsOf(body),
          changed: was.get(x.path) !== x.code,
        })),
      ),
    );
  for (const m of mods.filter((x) => !x.style)) {
    const edited = was.get(m.path) !== m.code;
    for (const { tag, classes, around } of classedElements(m.code))
      for (const cls of classes)
        for (const r of rules) {
          const anc = new RegExp(`^\\.([\\w-]+)\\s+${tag}$`).exec(r.sel)?.[1];
          if (!anc || !around.has(anc)) continue;
          const own = rules.filter(
            (o) => o.sel === '.' + cls && (edited || o.changed || r.changed),
          );
          const lost = VISIBLE.filter(
            (p) =>
              r.props.includes(p) &&
              own.some((o) => o.props.includes(p)) &&
              !rules.some(
                (x) =>
                  x.props.includes(p) &&
                  new RegExp(`\\.[\\w-]+[^,]*\\.${cls}$`).test(x.sel),
              ),
          );
          if (lost.length)
            out.push(
              `In ${own[0].path}, .${cls} sets ${lost.join(', ')}, but ${r.sel} (in ${r.path}) sets ${lost.length > 1 ? 'them' : 'it'} too and is more specific, so the <${tag} className="${cls}"> in ${m.path} never shows ${lost.length > 1 ? 'them' : 'it'}: write that rule as .${anc} .${cls}.`,
            );
        }
  }

  // A property set twice in one rule, a glow clipped into a disc, or grid
  // columns a wide picture can push past the screen.
  for (const m of changed.filter((x) => x.style))
    for (const [sel, body] of rulesOf(m.code)) {
      const cols = /grid-template-columns\s*:\s*([^;]+)/.exec(body)?.[1] || '';
      if (
        /(^|[\s(,])1fr\b/.test(cols.replace(/minmax\([^)]*\)/g, '')) &&
        !(was.get(m.path) || '').includes(body.trim())
      )
        out.push(
          `In ${m.path}, ${sel} has a 1fr grid column, which a wide picture or long word can push past the screen: use minmax(0, 1fr).`,
        );
      if (
        /radial-gradient\(/.test(body) &&
        /border-radius\s*:\s*50%/.test(body) &&
        !/closest-side/.test(body)
      )
        out.push(
          `In ${m.path}, ${sel} is a radial gradient in a box rounded to a circle, which clips it to a hard-edged disc: use radial-gradient(closest-side, …) and drop the border-radius.`,
        );
      // A layer set wider than its column, faded at its top and bottom
      // only: on wide screens its sides stop inside the hero, cut straight.
      const mask = /(?:^|;)\s*mask-image\s*:\s*([^;]+)/.exec(body)?.[1] || '';
      const wider =
        /(?:^|;)\s*width\s*:\s*(?:1[1-9]\d|[2-9]\d\d)%/.test(body) ||
        /(?:^|;)\s*left\s*:\s*-\d/.test(body);
      if (
        wider &&
        (mask.match(/linear-gradient\(/g) || []).length === 1 &&
        !/to (?:left|right)|\b(?:90|270)deg/.test(mask)
      )
        out.push(
          `In ${m.path}, ${sel} fades only its top and bottom, but it's wider than its column, so on wide screens its sides stop inside the hero as straight cuts: fade its sides too (a second, horizontal linear-gradient in mask-image, with mask-composite: intersect).`,
        );
      const props = body
        .split(';')
        .map((d) => d.split(':')[0].trim().toLowerCase())
        .filter(Boolean);
      const twice = [
        ...new Set(props.filter((p, i) => props.indexOf(p) !== i)),
      ];
      if (twice.length)
        out.push(
          `In ${m.path}, ${sel} sets ${twice.join(', ')} twice: keep the one it needs.`,
        );
    }

  return [...new Set(out)].slice(0, 8);
}
