/* HTML as JSX, for what's made as HTML (Insert's sections and icons) going
   into a React app's code: className and htmlFor, camelCase attributes, a
   style attribute as an object, void elements closed, and text JSX can hold.
   `data-` and `aria-` attributes stay as they are. */

const VOID =
  /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;
const RENAME = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  maxlength: 'maxLength',
  minlength: 'minLength',
  srcset: 'srcSet',
  autoplay: 'autoPlay',
  playsinline: 'playsInline',
  crossorigin: 'crossOrigin',
  readonly: 'readOnly',
  contenteditable: 'contentEditable',
  autocomplete: 'autoComplete',
  enctype: 'encType',
  novalidate: 'noValidate',
  datetime: 'dateTime',
  allowfullscreen: 'allowFullScreen',
  frameborder: 'frameBorder',
  referrerpolicy: 'referrerPolicy',
};
// What's on by being there.
const BOOLEAN =
  /^(controls|muted|loop|autoplay|playsinline|open|disabled|checked|required|selected|hidden|multiple|readonly|novalidate|allowfullscreen|default|async|defer)$/i;
const QUOTE = /["\\]/;

const camel = (n) => n.replace(/[-:]([a-z])/g, (_, c) => c.toUpperCase());
function attrName(n) {
  if (/^(data|aria)-/.test(n)) return n;
  const low = n.toLowerCase();
  if (RENAME[low]) return RENAME[low];
  return /[-:]/.test(n) ? camel(n) : n;
}

/** A style attribute's declarations: semicolons in url() and quotes don't
    end one. */
export function splitDeclarations(css) {
  const out = [];
  let cur = '',
    depth = 0,
    quote = null;
  for (const c of String(css)) {
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && depth <= 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const stringOf = (s) =>
  /'/.test(s) && !/"/.test(s)
    ? `"${s.replace(/\\/g, '\\\\')}"`
    : `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** A style attribute as JSX's: `{{ fontSize: '16px', '--x': 'y' }}`. */
export function styleToJsx(css) {
  const parts = splitDeclarations(css)
    .map((d) => {
      const at = d.indexOf(':');
      if (at < 0) return null;
      const p = d.slice(0, at).trim();
      const v = d.slice(at + 1).trim();
      // (-webkit-mask reads WebkitMask.)
      const key = p.startsWith('--')
        ? stringOf(p)
        : camel(
            p.replace(
              /^-(webkit|moz|ms)-/,
              (_, m) => `${m[0].toUpperCase()}${m.slice(1)}-`,
            ),
          ).replace(/^([a-z]+)-/, '$1');
      return `${key}: ${stringOf(v)}`;
    })
    .filter(Boolean);
  return parts.length ? `{{ ${parts.join(', ')} }}` : null;
}

function attrsOf(el) {
  const out = [];
  for (const { name, value } of [...el.attributes]) {
    const n = attrName(name);
    if (name === 'style') {
      const s = styleToJsx(value);
      if (s) out.push(`style=${s}`);
    } else if (value === '' && (BOOLEAN.test(name) || /^data-/.test(name))) {
      out.push(/^data-/.test(name) ? `${n}=""` : n);
    } else if (QUOTE.test(value) || /[{}]/.test(value))
      out.push(`${n}={${JSON.stringify(value)}}`);
    else out.push(`${n}="${value}"`);
  }
  return out;
}

// Text as JSX holds it: its own characters written so they stay text.
const textJsx = (t) => (/[{}<>]/.test(t) ? `{${JSON.stringify(t)}}` : t);

function childrenOf(el, pad) {
  const lines = [];
  // (Text runs a parser left in pieces read as one.)
  el.normalize?.();
  const kids = [...el.childNodes].reduce((list, n) => {
    if (n.nodeType === 3 && list.at(-1)?.nodeType === 3)
      list[list.length - 1] = { nodeType: 3, data: list.at(-1).data + n.data };
    else list.push(n);
    return list;
  }, []);
  kids.forEach((n, i) => {
    if (n.nodeType === 3) {
      const raw = n.data;
      const t = raw.replace(/\s+/g, ' ');
      const trimmed = t.trim();
      // Space with a line break in it is the file's, not the page's.
      if (!trimmed) {
        if (/\n/.test(raw) || i === 0 || i === kids.length - 1) return;
        lines.push(`${pad}{' '}`);
        return;
      }
      // Space that sits between this and an element is the page's.
      if (t.startsWith(' ') && i > 0) lines.push(`${pad}{' '}`);
      lines.push(pad + textJsx(trimmed));
      if (t.endsWith(' ') && i < kids.length - 1) lines.push(`${pad}{' '}`);
    } else if (n.nodeType === 1) lines.push(elementJsx(n, pad));
  });
  return lines;
}

function elementJsx(el, pad) {
  const tag = el.localName;
  const open = [tag, ...attrsOf(el)].join(' ');
  if (VOID.test(tag) || !el.childNodes.length) return `${pad}<${open} />`;
  const kids = childrenOf(el, pad + '  ');
  if (!kids.length) return `${pad}<${open} />`;
  // A short text stays on its line.
  if (
    kids.length === 1 &&
    el.children.length === 0 &&
    open.length + kids[0].length < 90
  )
    return `${pad}<${open}>${kids[0].trim()}</${tag}>`;
  return `${pad}<${open}>\n${kids.join('\n')}\n${pad}</${tag}>`;
}

/** A section as its `make` gives it ({ html, tablet?, phone? }, those changes
    on layers marked class="%name%") as an app's code holds it: { html, rules },
    each mark a class from `name(mark)`, and each change a rule for its width
    in the app's stylesheet. They're !important, as a layer's inline style
    would win over them. */
export function sectionRules(
  made,
  name,
  widths = { tablet: 1199, phone: 809 },
) {
  const names = {};
  const html = String(made?.html ?? made ?? '').replace(
    /%([a-z]+)%/g,
    (_, n) => (names[n] ||= name(n)),
  );
  const rules = [];
  for (const part of ['tablet', 'phone'])
    for (const [n, decls] of Object.entries(made?.[part] || {}))
      if (names[n])
        for (const [prop, value] of Object.entries(decls))
          rules.push({
            selector: `.${names[n]}`,
            context: [`(max-width: ${widths[part]}px)`],
            prop,
            value: `${value} !important`,
          });
  return { html, rules };
}

/** `html` (one element, or several, which a fragment holds) as JSX. `doc`
    is what parses it: the page's document, or a stand-in in tests. */
export function htmlToJsx(html, doc = document) {
  // (Parsed in a document of its own: in the page's, a picture's or video's
  // src would start loading, and a library file's facet:asset/ address is
  // no address the browser knows.)
  const owner =
    doc === globalThis.document && doc.implementation?.createHTMLDocument
      ? doc.implementation.createHTMLDocument('')
      : doc;
  const box = owner.createElement('div');
  box.innerHTML = String(html).trim();
  const els = [...box.children];
  if (!els.length) return '';
  if (els.length === 1) return elementJsx(els[0], '');
  return `<>\n${els.map((e) => elementJsx(e, '  ')).join('\n')}\n</>`;
}
