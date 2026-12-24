import { parse } from '@babel/parser';

/* Where a React app's elements are written: a module's JSX elements in
   source order, numbered as the preview numbers them (each element it
   renders carries data-fil-src="<module>:<number>", see reactFrame.js),
   and the edits the Design tab makes to them, written into the code as a
   person would: text, a class, an inline style. Edits never add or remove
   elements, so the numbers stay put while a design is changed. */

const SKIP = new Set([
  'loc',
  'start',
  'end',
  'extra',
  'leadingComments',
  'trailingComments',
  'innerComments',
  'range',
]);

/** Every node under `node`, depth first, given to `fn`. */
function walk(node, fn) {
  if (!node || typeof node.type !== 'string') return;
  fn(node);
  for (const key of Object.keys(node)) {
    if (SKIP.has(key)) continue;
    const v = node[key];
    if (Array.isArray(v)) for (const x of v) walk(x, fn);
    else if (v && typeof v.type === 'string') walk(v, fn);
  }
}
const nameOf = (n) =>
  n.type === 'JSXIdentifier'
    ? n.name
    : n.type === 'JSXMemberExpression'
      ? `${nameOf(n.object)}.${nameOf(n.property)}`
      : n.type === 'JSXNamespacedName'
        ? `${n.namespace.name}:${n.name.name}`
        : '';

/** Module `path`'s JSX elements (its `code`), in source order: [{ start,
    end, name, host (a DOM element, not a component), open: { start, end,
    nameEnd }, selfClosing, attrs, children }]; null when it doesn't parse.
    attrs maps a name to { start, end, kind ('string', 'expr', 'none'),
    value (a string's), valueStart, valueEnd, expr (the expression node) };
    children are { kind ('text', 'expr', 'element'), start, end, value }. */
export function jsxElements(code, path = 'src/App.jsx') {
  let ast;
  try {
    ast = parse(code, {
      sourceType: 'module',
      plugins: ['jsx', ...(/\.tsx?$/.test(path) ? ['typescript'] : [])],
    });
  } catch {
    return null;
  }
  const found = [];
  walk(ast.program, (n) => n.type === 'JSXElement' && found.push(n));
  found.sort((a, b) => a.start - b.start);
  return found.map((n) => {
    const o = n.openingElement;
    const attrs = {};
    for (const a of o.attributes) {
      if (a.type !== 'JSXAttribute') continue;
      const v = a.value;
      attrs[nameOf(a.name)] = {
        start: a.start,
        end: a.end,
        kind: !v ? 'none' : v.type === 'StringLiteral' ? 'string' : 'expr',
        value: v?.type === 'StringLiteral' ? v.value : null,
        valueStart: v ? v.start : null,
        valueEnd: v ? v.end : null,
        expr: v?.type === 'JSXExpressionContainer' ? v.expression : null,
      };
    }
    const name = nameOf(o.name);
    return {
      start: n.start,
      end: n.end,
      name,
      host: o.name.type === 'JSXIdentifier' && /^[a-z]/.test(name),
      open: { start: o.start, end: o.end, nameEnd: o.name.end },
      selfClosing: !!o.selfClosing,
      // Props spread on it ({...props}) can set what it's given.
      spread: o.attributes.some((a) => a.type === 'JSXSpreadAttribute'),
      attrs,
      children: n.children.map((c) => ({
        kind:
          c.type === 'JSXText'
            ? 'text'
            : c.type === 'JSXElement' || c.type === 'JSXFragment'
              ? 'element'
              : 'expr',
        start: c.start,
        end: c.end,
        value:
          c.type === 'JSXText'
            ? c.value
            : c.type === 'JSXExpressionContainer' &&
                c.expression.type === 'StringLiteral'
              ? c.expression.value
              : null,
      })),
    };
  });
}

/** The text an element shows as written, when that's all it holds: one
    piece of text (or a string in braces), with the space around it. Null
    when its content is worked out (an expression) or holds elements. */
export function ownText(el) {
  const kids = el.children.filter(
    (c) => !(c.kind === 'text' && !c.value.trim()),
  );
  if (kids.length !== 1 || kids[0].value == null) return null;
  // (Spaces as JSX folds them; a non-breaking one is kept.)
  return kids[0].kind === 'text'
    ? kids[0].value.replace(/[ \t\r\n]+/g, ' ').replace(/^ | $/g, '')
    : kids[0].value;
}
// Text as JSX can hold it.
const jsxText = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;');

/** `code` with element `el`'s own text (see ownText) set to `text`, kept
    where it was and with the space around it; null when it has none. */
export function withText(code, el, text) {
  if (ownText(el) == null) return null;
  const kid = el.children.find((c) => !(c.kind === 'text' && !c.value.trim()));
  if (kid.kind === 'expr')
    return (
      code.slice(0, kid.start) +
      `{${JSON.stringify(String(text))}}` +
      code.slice(kid.end)
    );
  const raw = code.slice(kid.start, kid.end);
  const lead = /^[ \t\r\n]*/.exec(raw)[0],
    trail = /[ \t\r\n]*$/.exec(raw)[0];
  return (
    code.slice(0, kid.start) +
    lead +
    jsxText(
      String(text)
        .replace(/[ \t\r\n]+/g, ' ')
        .replace(/^ | $/g, ''),
    ) +
    trail +
    code.slice(kid.end)
  );
}

/** The classes in element `el`'s className, when it's written out (a
    string, or a plain template or string in braces); null otherwise. */
export function classesOf(el) {
  const a = el.attrs.className || el.attrs.class;
  if (!a) return [];
  if (a.kind === 'string') return a.value.split(/\s+/).filter(Boolean);
  const e = a.expr;
  if (e?.type === 'StringLiteral') return e.value.split(/\s+/).filter(Boolean);
  if (e?.type === 'TemplateLiteral' && !e.expressions.length)
    return e.quasis[0].value.cooked.split(/\s+/).filter(Boolean);
  return null;
}
/** The classes a className its code works out always has: the whole words
    of a template's own text (`card ${tone} home__card` has card and
    home__card), not those a condition picks; [] when there are none. */
export function fixedClassesOf(el) {
  const a = el.attrs.className || el.attrs.class;
  const e = a?.expr;
  if (e?.type !== 'TemplateLiteral') return [];
  const out = [];
  e.quasis.forEach((q, i) => {
    const t = q.value.cooked ?? '';
    const words = t.split(/\s+/);
    // (A word against a ${} is part of one: btn-${size}.)
    if (i > 0 && !/^\s/.test(t)) words.shift();
    if (i < e.quasis.length - 1 && !/\s$/.test(t)) words.pop();
    out.push(...words.filter(Boolean));
  });
  return out;
}
/** `code` with class `cls` added to element `el`, written as its other
    classes are (a new className="…" when it has none); for a className
    its code works out, at the end of its template, or the expression made
    one (`${…} cls`); null when its props could set it after. */
export function withClass(code, el, cls) {
  const list = classesOf(el);
  if (list == null) {
    const a = el.attrs.className || el.attrs.class;
    const e = a?.expr;
    if (!e) return null;
    if (fixedClassesOf(el).includes(cls)) return code;
    if (e.type === 'TemplateLiteral') {
      const end = e.end - 1;
      const pad = /\s$/.test(code.slice(e.start, end)) ? '' : ' ';
      return code.slice(0, end) + pad + cls + code.slice(end);
    }
    return (
      code.slice(0, e.start) +
      '`${' +
      code.slice(e.start, e.end) +
      '} ' +
      cls +
      '`' +
      code.slice(e.end)
    );
  }
  if (list.includes(cls)) return code;
  const a = el.attrs.className || el.attrs.class;
  // A class it'd be given by its props would take the place of this one.
  if (!a && el.spread) return null;
  if (!a)
    return (
      code.slice(0, el.open.nameEnd) +
      ` className="${cls}"` +
      code.slice(el.open.nameEnd)
    );
  const next = [...list, cls].join(' ');
  if (a.kind === 'string') {
    const q = code[a.valueStart];
    return code.slice(0, a.valueStart) + q + next + q + code.slice(a.valueEnd);
  }
  return (
    code.slice(0, a.expr.start) + JSON.stringify(next) + code.slice(a.expr.end)
  );
}

// HTML's attribute names as JSX writes them, where they differ.
const JSX_ATTR = {
  class: 'className',
  for: 'htmlFor',
  srcset: 'srcSet',
  autoplay: 'autoPlay',
  playsinline: 'playsInline',
  crossorigin: 'crossOrigin',
  readonly: 'readOnly',
  tabindex: 'tabIndex',
  maxlength: 'maxLength',
};
const HTML_ATTR = Object.fromEntries(
  Object.entries(JSX_ATTR).map(([h, j]) => [j, h]),
);
/** Element `el`'s attributes as written, by their HTML names: [[name,
    value]] for each one written out (a string, a string in braces, or
    none: a boolean's ''); one worked out by code is left out. */
export function attrsOf(el) {
  const out = [];
  for (const [k, a] of Object.entries(el.attrs)) {
    const v =
      a.kind === 'string'
        ? a.value
        : a.kind === 'none'
          ? ''
          : a.expr?.type === 'StringLiteral'
            ? a.expr.value
            : null;
    if (v != null) out.push([HTML_ATTR[k] || k, v]);
  }
  return out;
}
/** `code` with attribute `name` (its HTML name) of element `el` set to
    `value` ('' for a boolean one), or taken out (null); null when it's
    worked out by code, or its props could set it after. */
export function withAttr(code, el, name, value) {
  const k = JSX_ATTR[name] || name;
  const a = el.attrs[k];
  if (value == null) {
    if (!a) return code;
    let from = a.start;
    while (from > 0 && /\s/.test(code[from - 1])) from--;
    return code.slice(0, from) + code.slice(a.end);
  }
  const written =
    value === '' && !/^(alt|href|src|placeholder|title|value)$/.test(name)
      ? k
      : `${k}=${/["\n]/.test(value) ? `{${JSON.stringify(String(value))}}` : `"${value}"`}`;
  if (!a)
    return el.spread
      ? null
      : code.slice(0, el.open.nameEnd) +
          ' ' +
          written +
          code.slice(el.open.nameEnd);
  if (a.kind === 'expr' && a.expr?.type !== 'StringLiteral') return null;
  return code.slice(0, a.start) + written + code.slice(a.end);
}

/* ---------- a component's props ---------- */

// A value as written, when it's one a field can show: a string, a number
// (or a negative one), true or false; else null.
function literalOf(e) {
  if (!e) return null;
  if (e.type === 'StringLiteral') return { kind: 'text', value: e.value };
  if (e.type === 'TemplateLiteral' && !e.expressions.length)
    return { kind: 'text', value: e.quasis[0].value.cooked };
  if (e.type === 'NumericLiteral') return { kind: 'number', value: e.value };
  if (
    e.type === 'UnaryExpression' &&
    e.operator === '-' &&
    e.argument.type === 'NumericLiteral'
  )
    return { kind: 'number', value: -e.argument.value };
  if (e.type === 'BooleanLiteral') return { kind: 'yes', value: e.value };
  return null;
}
const cut = (s, n = 200) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const keyOf = (k) =>
  k?.type === 'Identifier'
    ? k.name
    : k?.type === 'StringLiteral'
      ? k.value
      : null;
// An object written out ({ title: 'Hi', count: 3 }): its fields, each a
// value a field can show or its code; null when it isn't one (a spread or
// a computed key in it).
function objectOf(e, code) {
  if (e?.type !== 'ObjectExpression') return null;
  const fields = [];
  for (const p of e.properties) {
    const key =
      p.type === 'ObjectProperty' && !p.computed ? keyOf(p.key) : null;
    if (key == null) return null;
    const lit = literalOf(p.value);
    fields.push(
      lit
        ? { key, ...lit }
        : {
            key,
            kind: 'code',
            code: cut(
              code.slice(p.value.start, p.value.end).replace(/\s+/g, ' '),
              80,
            ),
          },
    );
  }
  return fields;
}
// A list of words or numbers written out (['a', 'b']); null otherwise.
const listOf = (e) =>
  e?.type === 'ArrayExpression' &&
  e.elements.every((x) => x && literalOf(x) && literalOf(x).kind !== 'yes')
    ? e.elements.map((x) => literalOf(x).value)
    : null;

/** The props element `el` (a component, where it's used) is given, in the
    order written: [{ name, kind ('text', 'number', 'yes' or 'code'), value
    (the text, number or true/false), code (what's written, for one worked
    out by code) }]. Its key and spreads ({...rest}) are left out. */
export function propsOf(el, code) {
  const out = [];
  for (const [name, a] of Object.entries(el.attrs)) {
    if (name === 'key') continue;
    if (a.kind === 'none') out.push({ name, kind: 'yes', value: true });
    else if (a.kind === 'string')
      out.push({ name, kind: 'text', value: a.value });
    else {
      const lit = literalOf(a.expr);
      const obj = !lit && objectOf(a.expr, code);
      const list = !lit && !obj && listOf(a.expr);
      out.push(
        lit
          ? { name, ...lit }
          : obj
            ? { name, kind: 'object', fields: obj }
            : list
              ? { name, kind: 'list', value: list }
              : {
                  name,
                  kind: 'code',
                  code: cut(
                    code
                      .slice(
                        a.expr?.start ?? a.valueStart,
                        a.expr?.end ?? a.valueEnd,
                      )
                      .replace(/\s+/g, ' '),
                  ),
                },
      );
    }
  }
  return out;
}

/** `code` with prop `name` of component element `el` set to `value`, written
    as a person would (title="Hi", count={3}, wide, wide={false}), or taken
    out (null); a new one goes last, after any spread, so it wins. Null when
    it's worked out by code (or the name isn't one a prop can have). */
export function withProp(code, el, name, value) {
  if (!/^[A-Za-z_$][\w$-]*$/.test(name)) return null;
  const a = el.attrs[name];
  if (value == null) {
    if (!a) return code;
    let from = a.start;
    while (from > 0 && /\s/.test(code[from - 1])) from--;
    return code.slice(0, from) + code.slice(a.end);
  }
  const written =
    value === true
      ? name
      : Array.isArray(value)
        ? `${name}={${JSON.stringify(value.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : String(v))))}}`
        : typeof value === 'number' || typeof value === 'boolean'
          ? `${name}={${Number.isFinite(value) || typeof value === 'boolean' ? String(value) : 0}}`
          : `${name}=${/["\n]/.test(value) ? `{${JSON.stringify(String(value))}}` : `"${value}"`}`;
  if (a) {
    if (
      a.kind === 'expr' &&
      !literalOf(a.expr) &&
      !(Array.isArray(value) && listOf(a.expr))
    )
      return null;
    return code.slice(0, a.start) + written + code.slice(a.end);
  }
  // Before its > (or />), after the last attribute.
  let at = el.open.end - (el.selfClosing ? 2 : 1);
  while (at > el.open.nameEnd && /\s/.test(code[at - 1])) at--;
  return code.slice(0, at) + ' ' + written + code.slice(at);
}

/** `code` with field `key` of object prop `name` ({ title: 'Hi' }) set to
    `value` (a word, a number, true or false), in place, or added at its
    end; null when the prop isn't an object written out, or that field is
    worked out by code. */
export function withPropField(code, el, name, key, value) {
  const e = el.attrs[name]?.expr;
  if (!objectOf(e, code) || value == null) return null;
  const lit =
    typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : JSON.stringify(String(value));
  const p = e.properties.find((x) => keyOf(x.key) === key);
  if (p) {
    if (!literalOf(p.value)) return null;
    return code.slice(0, p.value.start) + lit + code.slice(p.value.end);
  }
  const k = /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
  const last = e.properties.at(-1);
  if (!last)
    return code.slice(0, e.start) + `{ ${k}: ${lit} }` + code.slice(e.end);
  return code.slice(0, last.end) + `, ${k}: ${lit}` + code.slice(last.end);
}

/** The props component `name` declares in `code` (its module), as its
    function's first parameter takes them: [{ name, def ({ kind, value } or
    { kind: 'code', code }, its default) }] from ({ title, count = 3 }), or
    the props.x it reads from (props); `rest` when it takes the others too
    ({ ...rest }). Null when it isn't defined there as a function. */
export function declaredProps(code, name, path = 'src/App.jsx') {
  let ast;
  try {
    ast = parse(code, {
      sourceType: 'module',
      plugins: ['jsx', ...(/\.tsx?$/.test(path) ? ['typescript'] : [])],
    });
  } catch {
    return null;
  }
  const isFn = (n) =>
    n &&
    (n.type === 'FunctionDeclaration' ||
      n.type === 'FunctionExpression' ||
      n.type === 'ArrowFunctionExpression');
  // memo(…) and forwardRef(…) hold the function.
  const unwrap = (n) =>
    isFn(n)
      ? n
      : n?.type === 'CallExpression' && n.arguments.length
        ? unwrap(n.arguments[0])
        : null;
  let fn = null;
  walk(ast.program, (n) => {
    if (fn) return;
    if (n.type === 'FunctionDeclaration' && n.id?.name === name) fn = n;
    else if (
      n.type === 'VariableDeclarator' &&
      n.id?.type === 'Identifier' &&
      n.id.name === name
    )
      fn = unwrap(n.init);
  });
  if (!fn) return null;
  let p = fn.params[0];
  if (!p) return { props: [], rest: false };
  if (p.type === 'AssignmentPattern') p = p.left;
  // (null or undefined is no default.)
  const defOf = (v) =>
    !v ||
    v.type === 'NullLiteral' ||
    (v.type === 'Identifier' && v.name === 'undefined')
      ? null
      : literalOf(v) || {
          kind: 'code',
          code: cut(code.slice(v.start, v.end).replace(/\s+/g, ' ')),
        };
  if (p.type === 'ObjectPattern') {
    const props = [];
    let rest = false;
    for (const x of p.properties) {
      if (x.type === 'RestElement') rest = true;
      else if (x.type === 'ObjectProperty') {
        const k =
          x.key.type === 'Identifier'
            ? x.key.name
            : x.key.type === 'StringLiteral'
              ? x.key.value
              : null;
        if (k)
          props.push({
            name: k,
            def:
              x.value?.type === 'AssignmentPattern'
                ? defOf(x.value.right)
                : null,
          });
      }
    }
    return { props, rest };
  }
  if (p.type === 'Identifier') {
    const seen = new Set();
    const props = [];
    walk(fn.body, (n) => {
      if (
        n.type === 'MemberExpression' &&
        !n.computed &&
        n.object.type === 'Identifier' &&
        n.object.name === p.name &&
        n.property.type === 'Identifier' &&
        !seen.has(n.property.name)
      ) {
        seen.add(n.property.name);
        props.push({ name: n.property.name, def: null });
      }
    });
    return { props, rest: false };
  }
  return { props: [], rest: false };
}

// CSS property names as React's style object has them, and back.
const camel = (p) =>
  p.startsWith('--') ? p : p.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const cssName = (k) =>
  k.startsWith('--')
    ? k
    : k
        .replace(/^ms(?=[A-Z])/, '-ms')
        .replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const keyName = (k) =>
  k.type === 'Identifier'
    ? k.name
    : k.type === 'StringLiteral'
      ? k.value
      : null;

/** The CSS properties an element's style={{…}} sets, as written (only
    plain values); null when its style is worked out. */
export function inlineStyle(el) {
  const a = el.attrs.style;
  if (!a) return {};
  if (a.expr?.type !== 'ObjectExpression') return null;
  const out = {};
  for (const p of a.expr.properties) {
    if (p.type !== 'ObjectProperty' || p.computed) continue;
    const k = keyName(p.key);
    const v = p.value;
    if (k && (v.type === 'StringLiteral' || v.type === 'NumericLiteral'))
      out[k] = v.value;
  }
  return out;
}
// The properties React sets a number in without a unit (px).
const UNITLESS = new Set([
  'animation-iteration-count',
  'aspect-ratio',
  'column-count',
  'columns',
  'flex',
  'flex-grow',
  'flex-shrink',
  'font-weight',
  'grid-area',
  'grid-column',
  'grid-column-end',
  'grid-column-start',
  'grid-row',
  'grid-row-end',
  'grid-row-start',
  'line-clamp',
  'line-height',
  'opacity',
  'order',
  'orphans',
  'scale',
  'tab-size',
  'widows',
  'z-index',
  'zoom',
  'fill-opacity',
  'flood-opacity',
  'stop-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-miterlimit',
  'stroke-opacity',
  'stroke-width',
]);
/** The value an element's style={{…}} (`style`, as inlineStyle has it)
    gives CSS property `prop`, as React sets it on the element; null when
    it gives none. */
export function styleValue(style, prop) {
  const v = style?.[camel(prop)];
  if (v == null || v === '') return null;
  if (typeof v === 'number')
    return v !== 0 && !UNITLESS.has(prop) && !prop.startsWith('--')
      ? `${v}px`
      : String(v);
  return String(v).trim();
}
/** `code` with CSS property `prop` (as CSS names it) set to `value` in
    element `el`'s style={{…}} (null or '' takes it out), the attribute
    added when it has none; null when its style is worked out. */
export function withStyle(code, el, prop, value) {
  const key = camel(prop);
  const lit =
    /^-?\d+(\.\d+)?$/.test(String(value)) && !/^--/.test(prop)
      ? String(value)
      : JSON.stringify(String(value ?? ''));
  const keyText = /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
  const a = el.attrs.style;
  if (!a) {
    if (value == null || value === '') return code;
    if (el.spread) return null;
    return (
      code.slice(0, el.open.nameEnd) +
      ` style={{ ${keyText}: ${lit} }}` +
      code.slice(el.open.nameEnd)
    );
  }
  const obj = a.expr;
  if (obj?.type !== 'ObjectExpression') return null;
  const at = obj.properties.findIndex(
    (p) => p.type === 'ObjectProperty' && !p.computed && keyName(p.key) === key,
  );
  if (at >= 0) {
    const p = obj.properties[at];
    // A value worked out by the code stays the code's.
    if (!['StringLiteral', 'NumericLiteral'].includes(p.value.type))
      return null;
    if (value != null && value !== '')
      return code.slice(0, p.value.start) + lit + code.slice(p.value.end);
    // Out, with the comma that went with it.
    const next = obj.properties[at + 1],
      prev = obj.properties[at - 1];
    const from = next ? p.start : prev ? prev.end : p.start;
    const to = next ? next.start : p.end;
    return code.slice(0, from) + code.slice(to);
  }
  if (value == null || value === '') return code;
  const last = obj.properties.at(-1);
  if (!last)
    return (
      code.slice(0, obj.start + 1) +
      ` ${keyText}: ${lit} ` +
      code.slice(obj.end - 1)
    );
  return (
    code.slice(0, last.end) + `, ${keyText}: ${lit}` + code.slice(last.end)
  );
}

/** A change to CSS property `prop` (to `value`; null takes it out) in the
    style={{…}} of the `k`th element of module `path` (its `code`), the
    longhands it takes the place of in `clear`: { code, fwd, back }, the
    properties set in the preview to show it and to take it back, in order
    ([prop, value], a null value removing one). Null when its style is
    worked out by the code.
    A shorthand written before that gives it its value (background:
    'var(--card)' for background-color), as `covers(shorthand, longhand)`
    says, is rewritten when it gives nothing else (`had`, what the
    preview says it sets now, for one holding var()) and means the same
    with the new value (`gives(property, value)`: { longhand: value } for
    those a value doesn't leave initial, null when it isn't one); else the
    property is written after it, where it wins. */
export function styleChange(
  code,
  path,
  k,
  prop,
  value,
  { clear = [], covers, gives, had } = {},
) {
  const at = (c) => jsxElements(c, path)?.[k] || null;
  const e0 = code != null && at(code);
  const was = e0 && inlineStyle(e0);
  if (!was) return null;
  const own = clear.length ? clear : [prop];
  const keys = Object.keys(was).map(cssName);
  let via = null;
  for (let i = keys.length - 1; i >= 0 && covers; i--) {
    if (keys[i] === prop || clear.includes(keys[i])) break;
    if (covers(keys[i], own[0])) {
      via = keys[i];
      break;
    }
  }
  const has = value != null && value !== '';
  let replace = false;
  if (via && gives) {
    const v0 = styleValue(was, via);
    const now = /var\(/.test(v0)
      ? had?.via === via
        ? had.sets
        : null
      : Object.keys(gives(via, v0) || {});
    // (A variable read as a colour, what a fill's would be.)
    const test =
      has &&
      String(value).replace(
        /var\([^()]*(\([^()]*\)[^()]*)*\)/g,
        'currentcolor',
      );
    const same = (a, b) =>
      !!a &&
      !!b &&
      JSON.stringify(Object.entries(a).sort()) ===
        JSON.stringify(Object.entries(b).sort());
    replace =
      !!now?.length &&
      now.every((p) => own.includes(p)) &&
      (!has || same(gives(via, test), gives(prop, test)));
  }
  let out = code;
  // What it takes the place of out; with a shorthand before, the property
  // too, to be written after it (or in it).
  for (const p of via ? [...clear, prop] : clear) {
    const e = at(out);
    out = e && withStyle(out, e, p, null);
    if (out == null) return null;
  }
  const e = at(out);
  out = e && withStyle(out, e, replace ? via : prop, value);
  if (out == null) return null;
  // The preview steps its style from the first property touched, on as
  // written: taken out what isn't written there, then each set again in
  // order, so a shorthand comes back before what's written after it.
  const touched = [...new Set([prop, ...clear, ...(via ? [via] : [])])];
  const replay = (style) => {
    const names = Object.keys(style).map(cssName);
    const from = names.findIndex((n) => touched.includes(n));
    return [
      ...touched
        .filter((p) => styleValue(style, p) == null)
        .map((p) => [p, null]),
      ...(from < 0
        ? []
        : names.slice(from).map((n) => [n, styleValue(style, n)])),
    ];
  };
  const after = inlineStyle(at(out)) || {};
  return { code: out, fwd: replay(after), back: replay(was) };
}
