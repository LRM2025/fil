/* Markdown's structure, as Fil reads it: the blocks of a document and the
   inline marks in them. markdown.jsx draws them as React elements; a
   document edited as rich text on the canvas (docEdit.js) draws them as the
   HTML its editor holds, so both read Markdown the same way. Covers
   headings, paragraphs, emphasis, code, lists (nested and task), quotes,
   rules and tables. */

const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>/;
const DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const startsBlock = (line) =>
  FENCE.test(line) ||
  HEADING.test(line) ||
  RULE.test(line) ||
  QUOTE.test(line) ||
  LIST.test(line);

const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());

function list(lines, i) {
  const first = lines[i].match(LIST);
  const base = first[1].length;
  const ordered = /\d/.test(first[2]);
  const items = [];
  while (i < lines.length) {
    const line = lines[i];
    const m = line.match(LIST);
    if (m && m[1].length === base && /\d/.test(m[2]) === ordered) {
      let text = m[3],
        check = null;
      const task = text.match(/^\[([ xX])\]\s+(.*)$/);
      if (task) {
        check = task[1] !== ' ';
        text = task[2];
      }
      items.push({ text, check, pad: base + m[2].length + 1, sub: [] });
      i++;
      continue;
    }
    const item = items[items.length - 1];
    if (!line.trim()) {
      // A blank line ends the list unless more of it follows.
      const next = lines[i + 1] || '';
      const lead = next.search(/\S/);
      if (next.trim() && (lead > base || (LIST.test(next) && lead === base))) {
        item.sub.push('');
        i++;
        continue;
      }
      break;
    }
    const lead = line.search(/\S/);
    if (lead > base) {
      item.sub.push(line.slice(Math.min(lead, item.pad)));
      i++;
      continue;
    }
    // A lazy continuation of the item's first line.
    if (!m && !startsBlock(line) && !item.sub.length) {
      item.text += '\n' + line.trim();
      i++;
      continue;
    }
    break;
  }
  return [
    {
      t: 'list',
      ordered,
      start: ordered ? parseInt(first[2], 10) : 1,
      items: items.map((x) => ({ ...x, sub: blocks(x.sub.join('\n')) })),
    },
    i,
  ];
}

/** Block structure of a Markdown string. */
export function blocks(src) {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    let m = line.match(FENCE);
    if (m) {
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(m[1])) {
        body.push(lines[i]);
        i++;
      }
      i++;
      out.push({ t: 'code', lang: m[2], text: body.join('\n') });
      continue;
    }
    if ((m = line.match(HEADING))) {
      out.push({ t: 'h', level: m[1].length, text: m[2] });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push({ t: 'hr' });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const body = [];
      while (i < lines.length && QUOTE.test(lines[i]))
        body.push(lines[i++].replace(/^\s{0,3}>\s?/, ''));
      out.push({ t: 'quote', children: blocks(body.join('\n')) });
      continue;
    }
    if (line.includes('|') && DIVIDER.test(lines[i + 1] || '')) {
      const head = cells(line);
      const from = i;
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim())
        rows.push(cells(lines[i++]));
      // Its lines as written too, which an editor keeps unchanged.
      out.push({
        t: 'table',
        head,
        rows,
        raw: lines.slice(from, i).join('\n'),
      });
      continue;
    }
    if (LIST.test(line)) {
      const [node, next] = list(lines, i);
      out.push(node);
      i = next;
      continue;
    }
    const body = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
      body.push(lines[i].trim());
      i++;
    }
    out.push({ t: 'p', text: body.join('\n') });
  }
  return out;
}

/** Markdown `src` with its `n`th task (a list item's [ ] or [x], counted
    as blocks reads them, quotes too, never in code) ticked or not
    (`checked`; left out: the other way). */
export function toggleTask(src, n, checked) {
  const TASK =
    /^((?:\s{0,3}>\s?)*\s*(?:[-*+]|\d{1,9}[.)])\s+)\[([ xX])\](?=\s)/;
  let fence = null;
  let i = -1;
  return String(src ?? '')
    .split('\n')
    .map((line) => {
      const f = line.replace(/^(\s{0,3}>\s?)*/, '').match(FENCE);
      if (f) {
        if (!fence) fence = f[1][0];
        else if (f[1][0] === fence) fence = null;
        return line;
      }
      const m = !fence && line.match(TASK);
      if (!m || ++i !== n) return line;
      const on = checked ?? m[2] === ' ';
      return `${m[1]}[${on ? 'x' : ' '}]${line.slice(m[0].length)}`;
    })
    .join('\n');
}

export const INLINE = [
  ['code', /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/],
  ['img', /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/],
  [
    'link',
    /\[((?:[^[\]]|\[[^\]]*\])+)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/,
  ],
  ['auto', /<((?:https?:\/\/|mailto:)[^>\s]+)>/],
  ['strong', /(\*\*|__)(?=\S)([\s\S]*?\S)\1/],
  ['em', /(?<![\w*])(\*|_)(?=[^\s*_])([\s\S]*?[^\s\\])\1(?![\w*])/],
  ['del', /~~(?=\S)([\s\S]*?\S)~~/],
  ['br', /(?: {2,}|\\)\n/],
];
/** Whether a link goes somewhere a reader can open: the web or email. */
export const safeHref = (href) => /^(https?:|mailto:)/i.test(href);
/** Whether a picture's address shows as it is: one on the web. */
export const webPic = (src) => /^https:\/\/[^\s"'<>]+$/i.test(src);
/** A picture's words and the size they give it, as Obsidian writes it:
    `![Logo|48](…)` 48 pixels wide, `![Logo|120x40](…)` 120 by 40. */
export function picSize(alt = '') {
  const m = /^(.*?)\s*\|\s*(\d{1,4})(?:\s*x\s*(\d{1,4}))?\s*$/.exec(alt);
  return m
    ? { alt: m[1], w: Number(m[2]) || null, h: Number(m[3]) || null }
    : { alt, w: null, h: null };
}
