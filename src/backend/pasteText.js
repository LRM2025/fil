/* What text pasted on the canvas becomes. Markdown goes into a Markdown
   document: typed Markdown, rich text copied from an app such as Granola,
   Notion or Google Docs (converted from its HTML), or a Granola notes link
   (its notes, from the page's data). Plain text goes into a Prompt node. */

// A Prompt holds what a generation can take; longer text is a document.
export const PROMPT_TEXT_MAX = 4000;

/** Whether `text` is written in Markdown: a heading, code fence, quote,
    table or front matter, a list of two or more items, or two kinds of
    inline mark (bold, links, inline code). */
export function looksMarkdown(text = '') {
  const t = String(text).replace(/\r/g, '');
  if (!t.trim()) return false;
  if (
    [
      /^#{1,6}[ \t]+\S/m,
      /^ {0,3}(```|~~~)/m,
      /^ {0,3}>[ \t]?\S/m,
      /^\|.+\|[ \t]*\n\|?[ \t]*:?-{3,}/m,
      /^---[ \t]*\n[\s\S]*?\n---[ \t]*(\n|$)/,
    ].some((r) => r.test(t))
  )
    return true;
  if ((t.match(/^[ \t]*(?:[-*+]|\d{1,3}[.)])[ \t]+\S/gm) || []).length >= 2)
    return true;
  return (
    [
      /\*\*[^*\n]+\*\*/,
      /__[^_\n]+__/,
      /\[[^\]\n]+\]\([^)\s]+\)/,
      /`[^`\n]+`/,
    ].filter((r) => r.test(t)).length >= 2
  );
}

/** A file name for pasted text: its first heading or line, without marks. */
export function pastedName(text, ext = 'md') {
  const line =
    /^#{1,6}[ \t]+(.+)$/m.exec(text)?.[1] ||
    String(text)
      .split('\n')
      .find((l) => l.trim()) ||
    '';
  const name = line
    .replace(/[*_`#>[\]()]|^\s*(?:[-+]|\d+[.)])\s+/g, '')
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return `${name || 'Pasted notes'}.${ext}`;
}

/** Whether clipboard HTML has structure worth keeping as Markdown. */
export const richHtml = (html) =>
  /<(h[1-6]|li|blockquote|pre|table)[\s>]/i.test(html || '');

// Elements that start a block of their own; the rest run inline.
const BLOCK = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'BODY',
  'DETAILS',
  'DIV',
  'DL',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'UL',
]);
const SKIP = new Set([
  'SCRIPT',
  'STYLE',
  'TEMPLATE',
  'NOSCRIPT',
  'META',
  'LINK',
  'TITLE',
  'HEAD',
  'SVG',
]);
const textOf = (n) =>
  n.nodeType === 3
    ? n.textContent || ''
    : [...(n.childNodes || [])].map(textOf).join('');
const hasBlock = (n) =>
  [...(n.childNodes || [])].some(
    (c) => c.nodeType === 1 && (BLOCK.has(c.nodeName) || hasBlock(c)),
  );
const attr = (n, k) => n.getAttribute?.(k) ?? null;
// Google Docs wraps a whole copy in <b style="font-weight:normal">.
const notBold = (n) =>
  /font-weight\s*:\s*(normal|[1-5]00)\b/i.test(attr(n, 'style') || '');

/** Inline Markdown for a node's children: text, bold, italic, code, links
    and line breaks. */
function inline(n) {
  let out = '';
  for (const c of n.childNodes || []) {
    if (c.nodeType === 3) {
      out += (c.textContent || '').replace(/\s+/g, ' ');
      continue;
    }
    if (c.nodeType !== 1 || SKIP.has(c.nodeName)) continue;
    // What a Fil document kept whole (a picture, a link to a node), copied
    // from its editor: as it was written.
    if (
      c.nodeName === 'SPAN' &&
      /\bmd-raw\b/.test(attr(c, 'class') || '') &&
      attr(c, 'data-md')
    ) {
      out += attr(c, 'data-md');
      continue;
    }
    const inner = inline(c);
    const wrap = (mark) => {
      const t = inner.trim();
      if (!t) return inner;
      // Marks hug the words; the spaces around them stay outside.
      const lead = /^\s/.test(inner) ? ' ' : '',
        tail = /\s$/.test(inner) ? ' ' : '';
      return `${lead}${mark}${t}${mark}${tail}`;
    };
    switch (c.nodeName) {
      case 'BR':
        out += '\n';
        break;
      case 'STRONG':
      case 'B':
        out += notBold(c) ? inner : wrap('**');
        break;
      case 'EM':
      case 'I':
        out += wrap('*');
        break;
      case 'S':
      case 'DEL':
        out += wrap('~~');
        break;
      case 'CODE':
        out += textOf(c) ? '`' + textOf(c) + '`' : '';
        break;
      case 'A': {
        const href = attr(c, 'href');
        out +=
          href && /^(https?:|mailto:)/i.test(href) && inner.trim()
            ? `[${inner.trim()}](${href})`
            : inner;
        break;
      }
      case 'IMG': {
        const src = attr(c, 'src');
        out +=
          src && /^https?:/i.test(src)
            ? `![${(attr(c, 'alt') || '').trim()}](${src})`
            : '';
        break;
      }
      default:
        out += inner;
    }
  }
  return out;
}
const lines = (t) => t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');

/** The Markdown blocks inside `n`: each { md, list } (a list comes out
    already indented by `indent`). Inline runs between blocks are
    paragraphs. */
function blocks(n, indent = '') {
  const out = [];
  let run = '';
  const flush = () => {
    const t = lines(run).trim();
    if (t) out.push({ md: t });
    run = '';
  };
  for (const c of n.childNodes || []) {
    if (c.nodeType === 3) {
      run += (c.textContent || '').replace(/\s+/g, ' ');
      continue;
    }
    if (c.nodeType !== 1 || SKIP.has(c.nodeName)) continue;
    if (c.nodeName === 'BR') {
      run += '\n';
      continue;
    }
    if (BLOCK.has(c.nodeName)) {
      flush();
      out.push(...block(c, indent));
    } else if (hasBlock(c)) {
      flush();
      out.push(...blocks(c, indent));
    } else run += inline({ childNodes: [c] });
  }
  flush();
  return out;
}

function block(c, indent) {
  const tag = c.nodeName;
  if (/^H[1-6]$/.test(tag)) {
    const t = inline(c).replace(/\s+/g, ' ').trim();
    return t ? [{ md: `${'#'.repeat(Number(tag[1]))} ${t}` }] : [];
  }
  if (tag === 'P') {
    if (hasBlock(c)) return blocks(c, indent);
    const t = lines(inline(c)).trim();
    return t ? [{ md: t }] : [];
  }
  if (tag === 'UL' || tag === 'OL') {
    const md = list(c, indent);
    return md ? [{ md, list: true }] : [];
  }
  if (tag === 'BLOCKQUOTE') {
    const md = join(blocks(c));
    return md
      ? [
          {
            md: md
              .split('\n')
              .map((l) => (l ? `> ${l}` : '>'))
              .join('\n'),
          },
        ]
      : [];
  }
  if (tag === 'PRE') {
    const t = textOf(c).replace(/\n$/, '');
    return t ? [{ md: '```\n' + t + '\n```' }] : [];
  }
  if (tag === 'HR') return [{ md: '---' }];
  if (tag === 'TABLE') {
    const md = table(c);
    return md ? [{ md }] : [];
  }
  return blocks(c, indent);
}

/** A list, each item marked and indented; nested lists sit under their
    item, indented to its text. */
function list(el, indent) {
  let k = Number(attr(el, 'start')) || 1;
  const out = [];
  for (const li of el.childNodes || []) {
    if (li.nodeName !== 'LI') continue;
    const mark = el.nodeName === 'OL' ? `${k++}. ` : '- ';
    const inner = indent + ' '.repeat(mark.length);
    const parts = blocks(li, inner);
    const pad = (t) => t.split('\n').join('\n' + inner);
    const first = parts[0] && !parts[0].list ? parts.shift().md : '';
    out.push(indent + mark + pad(first));
    for (const p of parts) out.push(p.list ? p.md : inner + pad(p.md));
  }
  return out.join('\n');
}

function table(t) {
  const rows = [];
  const walk = (n) => {
    for (const c of n.childNodes || []) {
      if (c.nodeName === 'TR')
        rows.push(
          [...(c.childNodes || [])]
            .filter((x) => x.nodeName === 'TD' || x.nodeName === 'TH')
            .map((x) =>
              inline(x).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'),
            ),
        );
      else if (c.nodeType === 1) walk(c);
    }
  };
  walk(t);
  if (!rows.length) return '';
  const cols = Math.max(...rows.map((r) => r.length));
  const row = (r) =>
    `| ${Array.from({ length: cols }, (_, i) => r[i] || '').join(' | ')} |`;
  return [
    row(rows[0]),
    row(Array(cols).fill('---')),
    ...rows.slice(1).map(row),
  ].join('\n');
}

const join = (parts) =>
  parts
    .map((p, i) =>
      // Consecutive lists stay apart; a list after a paragraph joins it.
      i && p.list && parts[i - 1].list ? '\n' + p.md : p.md,
    )
    .join('\n\n');

/** Markdown for a document node (a DOMParser body, or a tree shaped like
    one): headings, paragraphs, nested lists, quotes, code, tables, rules,
    links, bold and italic. */
export const domMarkdown = (root) => join(blocks(root)).trim();

// ProseMirror (Granola's editor) as elements domMarkdown reads.
const el = (nodeName, childNodes = [], attrs = {}) => ({
  nodeType: 1,
  nodeName,
  childNodes,
  getAttribute: (k) => attrs[k] ?? null,
});
const MARK_TAG = {
  bold: 'STRONG',
  strong: 'STRONG',
  italic: 'EM',
  em: 'EM',
  code: 'CODE',
  strike: 'S',
  link: 'A',
};
const PROSE_TAG = {
  paragraph: 'P',
  bulletList: 'UL',
  orderedList: 'OL',
  listItem: 'LI',
  taskList: 'UL',
  taskItem: 'LI',
  blockquote: 'BLOCKQUOTE',
  codeBlock: 'PRE',
  horizontalRule: 'HR',
  hardBreak: 'BR',
  table: 'TABLE',
  tableRow: 'TR',
  tableHeader: 'TH',
  tableCell: 'TD',
};
/** A ProseMirror JSON node as a tree of elements. */
export function proseDom(n) {
  if (!n || typeof n !== 'object') return { nodeType: 3, textContent: '' };
  if (n.type === 'text') {
    let node = { nodeType: 3, textContent: String(n.text || '') };
    for (const m of n.marks || []) {
      const tag = MARK_TAG[m.type];
      if (tag) node = el(tag, [node], { href: m.attrs?.href });
    }
    return node;
  }
  const kids = (n.content || []).map(proseDom);
  if (n.type === 'heading')
    return el(`H${Math.min(6, Math.max(1, n.attrs?.level || 1))}`, kids);
  const tag = PROSE_TAG[n.type];
  return el(tag || 'DIV', kids, {
    start: n.attrs?.start ?? n.attrs?.order,
  });
}

/** The JSON object that starts at `at` in `s`, or null. */
function objectAt(s, at) {
  let depth = 0,
    quoted = false;
  for (let i = at; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '\\') i++;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && !--depth) {
      try {
        return JSON.parse(s.slice(at, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** The notes on a Granola share page (notes.granola.ai), as { title,
    markdown }, or null when it has none. Granola draws them in the
    browser from data in the page (Next.js's flight payload), where they
    sit as a ProseMirror document. */
export function granolaNotes(html) {
  const flight = [
    ...String(html).matchAll(
      /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g,
    ),
  ]
    .map((m) => {
      try {
        return JSON.parse(`"${m[1]}"`);
      } catch {
        return '';
      }
    })
    .join('');
  const at = flight.indexOf('"documentPanel"');
  if (at < 0) return null;
  const found = objectAt(flight, flight.indexOf('{', at));
  const doc = found?.panel?.content;
  if (doc?.type !== 'doc') return null;
  const markdown = domMarkdown(proseDom(doc));
  if (!markdown) return null;
  return {
    title: String(
      found.document?.title || found.panel?.title || 'Granola notes',
    ).slice(0, 120),
    markdown,
  };
}

/** What pasted clipboard text becomes: { markdown, name } for Markdown
    (rich text with structure, or Markdown typed as text), { doc, name } for
    plain text too long for a Prompt, { text } for a Prompt, or null.
    `parse` turns HTML into a document (DOMParser in the browser). */
export function pastedText(html, text, parse) {
  if (html && richHtml(html) && parse) {
    const md = domMarkdown(parse(html).body || {});
    if (md && (looksMarkdown(md) || md.includes('\n')))
      return { markdown: md, name: pastedName(md) };
  }
  const t = String(text || '')
    .replace(/\r/g, '')
    .trim();
  if (!t) return null;
  if (looksMarkdown(t)) return { markdown: t, name: pastedName(t) };
  if (t.length > PROMPT_TEXT_MAX) return { doc: t, name: pastedName(t, 'txt') };
  return { text: t };
}
