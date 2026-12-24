import { parseDocument } from 'htmlparser2';
import { compile } from 'css-select';
import postcss from 'postcss';
import { pageOutline } from './pageOutline.js';
import { validPart } from './models.js';

/* A page too long to send whole (over PAGE_MAX: a page pasted from the web
   is often megabytes, KYMA's 2.4 MB), as a Design-tab agent edit reads it,
   the way an agent in a terminal reads only the parts of a file it needs:
   the page's outline, the part the request is about exactly as the file
   has it (the layer selected in Design, or the section the agent's plan
   picked), the same part as a Framer page draws it again for other screen
   sizes, the CSS rules that apply to it and to what's inside it, the
   variables and fonts it uses, and the end of the <head> to add a <style>
   before. Each of those is a slice of the file, its place kept as a
   region: the edit's FIND blocks match only inside them (code.js
   applyEdits), and the page around them stays exactly as it is. With no
   part, it's the page's outline, variables and the rules that set them,
   for a change to all of it (its colours, fonts or theme). */

// The most of the part (with its copies for other screen sizes) and of the
// rules sent: KYMA's largest section is 142 KB, its hero 42 KB with 42 KB
// of rules.
export const PART_MAX = 200 * 1024;
export const RULES_MAX = 100 * 1024;
const OUTLINE = { max: 12000, lineMax: 300 };
const VARS_MAX = 6000;
// Copies of a part a Framer page draws for other screen sizes, at most.
const COPIES_MOST = 8;

const isEl = (n) =>
  n.type === 'tag' || n.type === 'script' || n.type === 'style';
const kids = (n) => (n.children || []).filter(isEl);
const classes = (el) =>
  String(el.attribs?.class || '')
    .split(/\s+/)
    .filter(Boolean);
const norm = (s) =>
  String(s || '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
const kb = (n) =>
  `${Math.max(1, Math.round(n / 1024)).toLocaleString('en')} KB`;
const safe = (message) => Object.assign(new Error(message), { safe: true });

function walk(n, fn) {
  for (const k of kids(n)) {
    fn(k);
    walk(k, fn);
  }
}
/** Element `el`'s place in the file: [start, end). An element the parser
    closed itself (a <p> left open) ends with its last child, not with the
    end tag of the element around it. */
function spanOf(text, el) {
  const start = el.startIndex;
  const end = el.endIndex + 1;
  if (
    new RegExp(`</${el.name}\\s*>$`, 'i').test(
      text.slice(Math.max(start, end - el.name.length - 16), end),
    )
  )
    return [start, end];
  const last = (el.children || []).at(-1);
  if (!last) return [start, text.indexOf('>', start) + 1];
  return [start, isEl(last) ? spanOf(text, last)[1] : last.endIndex + 1];
}
/** The indexes of `el`'s elements down from `top`. */
function pathFrom(top, el) {
  const path = [];
  for (let e = el; e && e !== top; e = e.parent)
    path.unshift(kids(e.parent).indexOf(e));
  return path;
}
const follow = (top, path) =>
  path.reduce((e, i) => (e ? kids(e)[i] : null), top);

/** Part `part` (validPart) in document `doc`: by its place, when what's
    there is what it names, else the element it names (nearest its place),
    or null. */
export function findPart(doc, part) {
  const html = kids(doc).find((n) => n.name === 'html') || doc;
  const same = (el) =>
    !!el &&
    el.name?.toLowerCase() === part.tag.toLowerCase() &&
    (part.id == null || el.attribs.id === part.id) &&
    (part.cls == null || norm(el.attribs.class) === norm(part.cls)) &&
    (part.name == null || el.attribs['data-framer-name'] === part.name);
  const there = follow(html, part.path);
  if (same(there)) return there;
  const all = [];
  walk(html, (n) => same(n) && all.push(n));
  const shared = (p) => {
    let k = 0;
    while (k < p.length && p[k] === part.path[k]) k++;
    return k;
  };
  return (
    all
      .map((n) => [n, shared(pathFrom(html, n))])
      .sort((a, b) => b[1] - a[1])[0]?.[0] || null
  );
}

/** The same part as a Framer page draws it again for other screen sizes:
    its layers are drawn once for each, side by side in .ssr-variant
    wrappers, each hidden at the others' widths (hidden-<breakpoint>). */
function copiesOf(el) {
  let targets = [el];
  for (let a = el; a?.parent && a.type !== 'root'; a = a.parent) {
    if (!classes(a).includes('ssr-variant') || !a.parent) continue;
    const sibs = kids(a.parent);
    const at = sibs.indexOf(a);
    const key = (n) =>
      classes(n)
        .filter((c) => c.startsWith('hidden-'))
        .sort()
        .join(' ');
    const variant = (n) => n && classes(n).includes('ssr-variant');
    // The run of wrappers around it, each hidden at a different set of
    // widths (the next run starts where one repeats).
    const group = [a];
    const seen = new Set([key(a)]);
    for (let i = at - 1; variant(sibs[i]) && !seen.has(key(sibs[i])); i--)
      (seen.add(key(sibs[i])), group.unshift(sibs[i]));
    for (let i = at + 1; variant(sibs[i]) && !seen.has(key(sibs[i])); i++)
      (seen.add(key(sibs[i])), group.push(sibs[i]));
    if (group.length < 2) continue;
    const next = [];
    for (const t of targets)
      for (const c of group) {
        if (c === a) {
          next.push(t);
          continue;
        }
        const there = follow(c, pathFrom(a, t));
        const like = (n) =>
          n?.name === t.name &&
          n.attribs['data-framer-name'] === t.attribs['data-framer-name'];
        if (like(there)) next.push(there);
        else {
          const found = [];
          walk(c, (n) => like(n) && found.push(n));
          if (found.length === 1) next.push(found[0]);
        }
      }
    targets = next.slice(0, COPIES_MOST + 1);
  }
  return targets
    .filter((t) => t !== el)
    .sort((x, y) => x.startIndex - y.startIndex);
}

/** Selector `s` as it can be matched against the file: without its
    pseudo-elements and the states a page is in only while it's used
    (hover, focus…), which the rule still applies to. */
const PSEUDO_ELEMENT =
  /::?(before|after|placeholder|selection|marker|first-line|first-letter|backdrop|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)\b(\([^)]*\))?/gi;
const STATE =
  /:(hover|focus|focus-visible|focus-within|active|visited|target|checked|disabled|enabled|placeholder-shown|autofill|link|any-link|default|indeterminate|invalid|valid|required|optional|read-only|read-write|in-range|out-of-range|playing|paused|fullscreen)\b/gi;
const bare = (s) =>
  s
    .replace(PSEUDO_ELEMENT, '')
    .replace(STATE, '')
    .trim()
    .replace(/[>+~]\s*$/, '')
    .trim();
/** The simple parts of selector `s`'s last compound (what an element it
    matches has itself): its classes, id and tag. */
function lastCompound(s) {
  let depth = 0,
    from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (!depth && /[\s>+~]/.test(c)) from = i + 1;
  }
  const last = s.slice(from).replace(/\([^)]*\)|\[[^\]]*\]/g, '');
  return {
    classes: [...last.matchAll(/\.([\w-]+)/g)].map((m) => m[1]),
    id: /#([\w-]+)/.exec(last)?.[1] || null,
    tag: /^([a-z][\w-]*)/i.exec(last)?.[1]?.toLowerCase() || null,
  };
}
/** The page's style sheets: each <style>'s CSS and where it starts. */
function sheetsOf(doc, text) {
  const out = [];
  walk(doc, (n) => {
    if (n.type !== 'style' || !n.children?.length) return;
    const at = n.children[0].startIndex;
    const css = text.slice(at, n.children.at(-1).endIndex + 1);
    try {
      out.push({ at, css, root: postcss.parse(css) });
    } catch {
      // A sheet that doesn't read as CSS is left out.
    }
  });
  return out;
}
/** The at-rules rule `r` sits in, outermost first: "@media (…)". */
const wrapsOf = (r) => {
  const out = [];
  for (let p = r.parent; p && p.type !== 'root'; p = p.parent)
    if (p.type === 'atrule') out.unshift(`@${p.name} ${p.params}`.trim());
  return out;
};
const inKeyframes = (r) => {
  for (let p = r.parent; p && p.type !== 'root'; p = p.parent)
    if (p.type === 'atrule' && /keyframes$/i.test(p.name)) return true;
  return false;
};

/** The rules of `sheets` that apply to `roots` or anything inside them,
    each { start, end, wraps, root } in the file (`root`: it applies to one
    of `roots` itself). */
function rulesFor(sheets, roots) {
  const els = [];
  for (const r of roots) {
    els.push(r);
    walk(r, (n) => els.push(n));
  }
  const has = { classes: new Set(), ids: new Set(), tags: new Set() };
  for (const e of els) {
    classes(e).forEach((c) => has.classes.add(c));
    if (e.attribs?.id) has.ids.add(e.attribs.id);
    has.tags.add(e.name.toLowerCase());
  }
  const rootSet = new Set(roots);
  const out = [];
  for (const { at, root } of sheets)
    root.walkRules((rule) => {
      if (inKeyframes(rule) || !rule.source?.start || !rule.source?.end) return;
      let hit = false,
        onRoot = false;
      for (const s of rule.selectors || []) {
        const sel = bare(s);
        if (!sel) continue;
        const last = lastCompound(sel);
        if (
          last.classes.some((c) => !has.classes.has(c)) ||
          (last.id && !has.ids.has(last.id)) ||
          (last.tag && last.tag !== '*' && !has.tags.has(last.tag))
        )
          continue;
        let test;
        try {
          test = compile(sel);
        } catch {
          try {
            test = compile(sel.replace(/:[\w-]+(\([^)]*\))?/g, '') || '*');
          } catch {
            continue;
          }
        }
        const matched = els.filter((e) => {
          try {
            return test(e);
          } catch {
            return false;
          }
        });
        if (!matched.length) continue;
        hit = true;
        if (matched.some((e) => rootSet.has(e))) onRoot = true;
        if (onRoot) break;
      }
      if (hit)
        out.push({
          start: at + rule.source.start.offset,
          end: at + rule.source.end.offset,
          wraps: wrapsOf(rule),
          root: onRoot,
        });
    });
  return out;
}
/** The page's CSS variables: name → { value, where }, set where the
    whole page shares it (body, :root) when it is, else the first rule
    that sets it. */
function variablesOf(sheets) {
  const out = new Map();
  for (const { root } of sheets)
    root.walkDecls(/^--/, (d) => {
      if (d.parent?.type !== 'rule') return;
      const shared = GLOBAL.test(d.parent.selector.trim());
      if (out.has(d.prop) && (out.get(d.prop).shared || !shared)) return;
      out.set(d.prop, {
        value: d.value.replace(/\s+/g, ' ').slice(0, 160),
        where: [
          ...wrapsOf(d.parent),
          d.parent.selector.replace(/\s+/g, ' ').slice(0, 80),
        ].join(' › '),
        shared,
      });
    });
  return out;
}
/** The font families the page loads (@font-face, Google Fonts links). */
function fontsOf(sheets, doc) {
  const out = new Set();
  for (const { root } of sheets)
    root.walkAtRules(/^font-face$/i, (a) =>
      a.walkDecls(/^font-family$/i, (d) =>
        out.add(d.value.replace(/^["']|["']$/g, '').trim()),
      ),
    );
  walk(doc, (n) => {
    const href = n.name === 'link' ? n.attribs.href || '' : '';
    if (/fonts\.googleapis\.com/.test(href))
      for (const m of href.matchAll(/family=([^&:;]+)/g))
        out.add(decodeURIComponent(m[1]).replace(/\+/g, ' '));
  });
  return [...out].filter(Boolean).slice(0, 30);
}
// The selectors whose rules set what all of a page shares.
const GLOBAL =
  /^(html|body|:root|\*|html\s*,\s*body|body\s*,\s*html|:root\s*,\s*body)$/i;

/** Page `text` (too long to send whole) as an edit of part `part`
    (validPart; null for all of it) reads it: { text, regions, bytes,
    label }. `text` is what the model reads; `regions` ({ start, end,
    group }: 'part' for the part and its copies, 'rule', 'head') are where
    in the file its edits may match. Throws, saying why, when the part
    isn't in the page or is too big to send. */
export function pageExcerpt(
  text,
  part,
  { name = 'the page', mime = 'text/html' } = {},
) {
  const doc = parseDocument(text, {
    withStartIndices: true,
    withEndIndices: true,
  });
  const sheets = sheetsOf(doc, text);
  const regions = [];
  const blocks = [];
  const slice = ([start, end], group) => {
    regions.push({ start, end, group });
    return text.slice(start, end);
  };
  let label = 'all of it';
  let used = '';
  let rules = [];
  let skipped = 0;
  if (part != null) {
    if (!validPart(part))
      throw safe(
        'The selected part isn’t one the agent can read. Select it again.',
      );
    const el = findPart(doc, part);
    if (!el)
      throw safe('The selected part isn’t in the saved page. Select it again.');
    const span = spanOf(text, el);
    if (span[1] - span[0] > PART_MAX)
      throw safe(
        `The selected part is too big to edit at once (${kb(span[1] - span[0])} of the page, ${kb(PART_MAX)} at most). Select a smaller part inside it.`,
      );
    label = [
      el.name,
      el.attribs['data-framer-name'] || el.attribs.id || classes(el)[0],
    ]
      .filter(Boolean)
      .join(' · ');
    const own = slice(span, 'part');
    used += own;
    blocks.push(
      `The selected part (${label}), as the file has it:\n<part>\n${own}\n</part>`,
    );
    // Its copies for other screen sizes, while they fit.
    let room = PART_MAX - own.length;
    const copies = [];
    let left = 0;
    for (const c of copiesOf(el)) {
      const s = spanOf(text, c);
      if (s[1] - s[0] > room) {
        // Not shown, but changed with the part all the same.
        regions.push({ start: s[0], end: s[1], group: 'part' });
        left++;
        continue;
      }
      room -= s[1] - s[0];
      copies.push(c);
      const t = slice(s, 'part');
      used += t;
      blocks.push(`<copy n="${copies.length}">\n${t}\n</copy>`);
    }
    if (copies.length || left)
      blocks.splice(
        blocks.length - copies.length,
        0,
        `The same part, drawn again for the page's other screen sizes (each shown only at its own widths)${copies.length ? '' : ', too big to show here'}. An edit whose FIND is in the selected part changes these copies too, wherever the same text is in them: where a copy differs, give it an edit of its own${left && copies.length ? `. ${left} more ${left === 1 ? 'copy is' : 'copies are'} too big to show here` : ''}.`,
      );
    // The rules that apply to it, those on the part itself first, in the
    // file's order, while they fit.
    const all = rulesFor(sheets, [el, ...copies]);
    let size = 0;
    const take = new Set();
    for (const r of [
      ...all.filter((x) => x.root),
      ...all.filter((x) => !x.root),
    ]) {
      if (size + (r.end - r.start) > RULES_MAX) continue;
      size += r.end - r.start;
      take.add(r);
    }
    rules = all.filter((r) => take.has(r));
    skipped = all.length - rules.length;
  } else {
    // All of it: the rules setting what the whole page shares.
    let size = 0;
    for (const { at, root } of sheets)
      root.walkRules((rule) => {
        if (
          inKeyframes(rule) ||
          !GLOBAL.test(rule.selector.trim()) ||
          !rule.source?.end
        )
          return;
        const r = {
          start: at + rule.source.start.offset,
          end: at + rule.source.end.offset,
          wraps: wrapsOf(rule),
        };
        if (size + (r.end - r.start) > RULES_MAX / 2) return void skipped++;
        size += r.end - r.start;
        rules.push(r);
      });
  }
  if (rules.length) {
    const shown = rules.map((r) => {
      const t = slice([r.start, r.end], 'rule');
      used += t;
      return `<rule${r.wraps.length ? ` in="${r.wraps.join(' › ').replace(/"/g, "'")}"` : ''}>\n${t}\n</rule>`;
    });
    blocks.push(
      `${part != null ? 'The CSS rules that apply to it and to what’s inside it' : 'The CSS rules that set what the whole page shares'}, each as the file has it, in the file’s order. A rule inside an at-rule (@media, @supports) says which in its "in", which isn’t part of the rule's text:\n${shown.join('\n')}${skipped ? `\n${skipped} more ${skipped === 1 ? 'rule applies' : 'rules apply'} ${part != null ? 'to parts deeper inside it' : 'here'}, not shown: add rules of your own rather than guess at them.` : ''}`,
    );
  }
  // The variables it uses (all of them, for the whole page), and where
  // each is set, to read.
  const vars = variablesOf(sheets);
  const names =
    part != null
      ? [...new Set([...used.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]))]
      : [...vars].filter(([, v]) => v.shared).map(([n]) => n);
  const lines = [];
  let room = VARS_MAX;
  for (const n of names) {
    const v = vars.get(n);
    // (Not those it sets itself, in what's shown.)
    if (!v || used.includes(`${n}:`)) continue;
    const line = `${n}: ${v.value} (set in ${v.where})`;
    if ((room -= line.length + 1) < 0) break;
    lines.push(line);
  }
  const fonts = fontsOf(sheets, doc);
  // Where a <style> of its own goes: the end of the head, when the page
  // has one end.
  const heads = [...text.matchAll(/<\/head\s*>/gi)];
  const head =
    heads.length === 1
      ? slice([heads[0].index, heads[0].index + heads[0][0].length], 'head')
      : '';
  const intro = `The current page (${name}) is ${kb(Buffer.byteLength(text))}, too long to send whole, so you get the part of it this request is about, exactly as the file has it, and what you need around it. Your edits apply to the whole file, and each FIND is copied exactly from what's shown in <part>, <copy>, <rule> or <anchor> below: those are the only places in the file it can match, and everything else stays as it is. Reply with edits only, never the whole document, which you don't have.`;
  const outline = pageOutline(text, { mime, ...OUTLINE });
  const out = [
    intro,
    part == null
      ? 'No part of it is selected, so the request is about all of it: make it through the variables and rules below, or with a <style> of your own at the end of the head that overrides what it needs to. A change to one part’s words, pictures or layout needs that part: say so in your Summary, and that they can select it in Layers and ask again, rather than guess at markup you can’t see.'
      : '',
    outline
      ? `What the whole page holds, in order (its outline, to read, not to edit):\n<outline>\n${outline}\n</outline>`
      : '',
    fonts.length ? `Fonts it loads: ${fonts.join(', ')}.` : '',
    lines.length
      ? `${part != null ? 'The CSS variables it uses' : 'The page’s CSS variables'}, with their values and where each is set (to read; set one again in a rule of your own to change it here):\n${lines.join('\n')}`
      : '',
    ...blocks,
    head
      ? `To add CSS, add a <style> at the end of the head: FIND this line and put your <style>…</style> before it.\n<anchor>\n${head}\n</anchor>`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return { text: out, regions, bytes: Buffer.byteLength(out), label };
}
