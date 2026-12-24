/* A stylesheet's rules, found and changed where they're written: the
   Design tab sets a declaration in the rule that styles an element, or
   adds that rule, keeping the sheet's own formatting (one rule a line, or
   a declaration a line). Rules inside @media, @supports, @container,
   @layer and @scope are found in their context; @keyframes and @font-face
   are left alone. */

const GROUPS = /^@(media|supports|container|layer|scope|document)\b/i;

/** The index just past the comment or string at `i`, or `i`. */
function skip(css, i) {
  if (css[i] === '/' && css[i + 1] === '*') {
    const n = css.indexOf('*/', i + 2);
    return n < 0 ? css.length : n + 2;
  }
  const q = css[i];
  if (q !== '"' && q !== "'") return i;
  for (let k = i + 1; k < css.length; k++) {
    if (css[k] === '\\') k++;
    else if (css[k] === q || css[k] === '\n') return k + 1;
  }
  return css.length;
}
/** The "}" closing the block whose "{" is at `open`. */
function closeOf(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    const past = skip(css, i);
    if (past !== i) {
      i = past - 1;
      continue;
    }
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return i;
  }
  return css.length;
}
/** The declarations between `from` and `to`: [{ prop, value, start, end }]
    (end past its ";"). Nested rules in the block are skipped. */
function declsIn(css, from, to) {
  const out = [];
  let start = from,
    depth = 0;
  for (let i = from; i <= to; i++) {
    const past = i < to ? skip(css, i) : i;
    if (past !== i) {
      i = past - 1;
      continue;
    }
    const c = css[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === '{' && depth === 0) {
      // A nested rule: past it.
      i = closeOf(css, i);
      start = i + 1;
      continue;
    }
    if (i === to || (c === ';' && depth === 0)) {
      const text = css.slice(start, i);
      const colon = text.indexOf(':');
      const lead = text.length - text.trimStart().length;
      if (colon > 0 && /^\s*-?[\w-]+\s*$/.test(text.slice(0, colon)))
        out.push({
          prop: text.slice(0, colon).trim().toLowerCase(),
          value: text
            .slice(colon + 1)
            .trim()
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .trim(),
          start: start + lead,
          end: i < to ? i + 1 : i,
        });
      start = i + 1;
    }
  }
  return out;
}
/** Every style rule in `css`, in order: [{ selector, context (the group
    rules around it, as written), start, open, close, decls }]. */
export function cssRules(css, from = 0, to = css.length, context = []) {
  const out = [];
  let start = from;
  for (let i = from; i < to; i++) {
    const past = skip(css, i);
    if (past !== i) {
      i = past - 1;
      continue;
    }
    const c = css[i];
    if (c === ';') start = i + 1;
    else if (c === '}') start = i + 1;
    else if (c === '{') {
      const close = closeOf(css, i);
      const prelude = css
        .slice(start, i)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .trim();
      if (GROUPS.test(prelude))
        out.push(...cssRules(css, i + 1, close, [...context, prelude]));
      else if (prelude && prelude[0] !== '@')
        out.push({
          selector: prelude,
          context,
          start:
            start +
            (css.slice(start, i).length -
              css.slice(start, i).trimStart().length),
          open: i,
          close,
          decls: declsIn(css, i + 1, close),
        });
      i = close;
      start = close + 1;
    }
  }
  return out;
}
/** A selector or a group rule's condition as two ways of writing it
    compare: spaces and quotes don't count. */
export const sameSelector = (a, b) => norm(a) === norm(b);
const norm = (s) =>
  String(s || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([>+~,(){}:])\s*/g, '$1')
    .replace(/(["'])([^"']*)\1/g, '$2')
    .trim();
// A context as the frame reports it ("(max-width: 820px)") and as it's
// written ("@media (max-width:820px)") compare alike.
const normContext = (list) =>
  (list || []).map((c) => norm(String(c).replace(/^@media\s*/i, ''))).join('|');

/** The last rule `selector` (in `context`, the group rules around it)
    that `css` has, or null. */
export function findRule(css, selector, context = []) {
  const want = normContext(context);
  return (
    cssRules(css)
      .filter(
        (r) =>
          sameSelector(r.selector, selector) && normContext(r.context) === want,
      )
      .at(-1) || null
  );
}
// Whether a sheet is written one rule a line ({a:b;c:d}), and whether
// with spaces ({ a: b; }).
const compact = (css) => {
  const rules = cssRules(css);
  if (!rules.length) return false;
  return (
    rules.filter((r) => !css.slice(r.open, r.close).includes('\n')).length >
    rules.length / 2
  );
};
const spacedSheet = (css) =>
  /\{ [\w-]+: /.test(css) || /[\w-]+: [^;{}]+;/.test(css);

/** `css` with `prop: value` in rule `selector` (in `context`): its
    declaration changed, or added at the end of the rule, or the rule
    added (at the end, or of its group rule). `clear` takes the longhands
    a shorthand replaces out of the rule; null `value` takes it out. */
export function setDecl(
  css,
  { selector, context = [] },
  prop,
  value,
  { clear = [] } = {},
) {
  const s = String(css ?? '');
  const p = prop.toLowerCase();
  const rule = findRule(s, selector, context);
  const tight = compact(s);
  const has = value != null && value !== '';
  if (!rule) {
    if (!has) return s;
    const body = tight
      ? spacedSheet(s)
        ? `${selector} { ${p}: ${value}; }`
        : `${selector}{${p}:${value}}`
      : `${selector} {\n  ${p}: ${value};\n}`;
    if (!context.length)
      return s.replace(/\s*$/, '') + (s.trim() ? '\n' : '') + body + '\n';
    // Inside its group rule, when the sheet has it; else in a new one.
    const group = cssRules(s).find(
      (r) => normContext(r.context) === normContext(context),
    );
    if (group) {
      const end = closeOf(s, s.lastIndexOf('{', group.start));
      return (
        s.slice(0, end) +
        (tight ? body : `\n${body.replace(/^/gm, '  ')}\n`) +
        s.slice(end)
      );
    }
    let wrapped = body;
    for (const c of [...context].reverse())
      wrapped = tight
        ? `${/^@/.test(c) ? c : '@media ' + c}{${wrapped}}`
        : `${/^@/.test(c) ? c : '@media ' + c} {\n${wrapped.replace(/^/gm, '  ')}\n}`;
    return s.replace(/\s*$/, '') + (s.trim() ? '\n' : '') + wrapped + '\n';
  }
  // Edits from the end of the rule back, so earlier positions hold.
  const edits = [];
  const own = rule.decls.filter((d) => d.prop === p);
  const last = own.at(-1);
  for (const d of rule.decls)
    if (clear.includes(d.prop) || (d.prop === p && (d !== last || !has))) {
      // With its line, when it's on one of its own.
      const before = s.lastIndexOf('\n', d.start - 1);
      const after = /^[ \t]*/.exec(s.slice(d.end))[0].length;
      const alone =
        before >= rule.open &&
        !s.slice(before + 1, d.start).trim() &&
        /^[ \t]*(\n|$)/.test(s.slice(d.end));
      edits.push(
        alone
          ? { start: before, end: d.end + after, text: '' }
          : {
              start: d.start,
              end: d.end + (s[d.end] === ' ' ? 1 : 0),
              text: '',
            },
      );
    }
  if (last && has) {
    const colon = s.indexOf(':', last.start);
    const v0 = colon + 1 + /^\s*/.exec(s.slice(colon + 1))[0].length;
    const raw = s.slice(v0, last.end);
    const v1 = v0 + raw.replace(/;$/, '').replace(/\s*$/, '').length;
    // An !important it had, it keeps.
    const imp =
      /!\s*important\s*$/i.test(s.slice(v0, v1)) &&
      !/!\s*important/i.test(value)
        ? ' !important'
        : '';
    edits.push({ start: v0, end: v1, text: value + imp });
  } else if (has) {
    const body = s.slice(rule.open + 1, rule.close);
    if (body.includes('\n')) {
      const indent = /\n([ \t]*)\S/.exec(body)?.[1] ?? '  ';
      const end = rule.open + 1 + body.replace(/\s*$/, '').length;
      const semi = body.trim() && !body.trim().endsWith(';') ? ';' : '';
      edits.push({
        start: end,
        end,
        text: `${semi}\n${indent}${p}: ${value};`,
      });
    } else {
      const spaced = /:\s/.test(body);
      const end = rule.open + 1 + body.replace(/\s*$/, '').length;
      const semi = body.trim() && !body.trim().endsWith(';') ? ';' : '';
      edits.push({
        start: end,
        end,
        text: `${semi}${spaced && body.trim() ? ' ' : ''}${p}:${spaced ? ' ' : ''}${value}${spaced ? ';' : ''}`,
      });
    }
  }
  let out = s;
  for (const e of edits.sort((a, b) => b.start - a.start))
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

/** setDecl, for a sheet with rules for narrower widths (max-width group
    rules): a new rule goes before those for narrower widths than its
    own, so they still win there (a rule for every width before them all,
    one up to 1199px before one up to 809px). */
export function setDeclAt(css, t, prop, value, o = {}) {
  const s = String(css ?? '');
  const out = setDecl(s, t, prop, value, o);
  const context = t.context || [];
  if (value == null || value === '' || findRule(s, t.selector, context))
    return out;
  // (A group rule for its width it has already: it's added in there.)
  if (
    context.length &&
    cssRules(s).some((r) => normContext(r.context) === normContext(context))
  )
    return out;
  const kept = s.replace(/\s*$/, '');
  if (!out.startsWith(kept)) return out;
  const max =
    Number(/max-width:\s*(\d+(?:\.\d+)?)px/.exec(context.join(' '))?.[1]) ||
    Infinity;
  const re = /@media[^{]*?max-width:\s*(\d+(?:\.\d+)?)px[^{]*\{/g;
  let m,
    at = -1;
  while ((m = re.exec(kept)))
    if (Number(m[1]) < max) {
      at = m.index;
      break;
    }
  if (at < 0) return out;
  const line = s.lastIndexOf('\n', at) + 1;
  return (
    s.slice(0, line) + out.slice(kept.length).trim() + '\n' + s.slice(line)
  );
}
