/* A Markdown document edited as rich text on the canvas (DocEditor.jsx), as
   in Pages or Keynote: its Markdown is drawn as the HTML the editor holds
   (docHtml), read the way the Preview reads it (mdBlocks.js), and what's
   typed goes back to Markdown through the reader pasted text uses
   (pasteText.js domMarkdown). What rich text can't show stays as it was
   written: pictures, links to nodes and tables sit in the editor whole and
   come back unchanged, and code keeps its language. A picture shows as it
   does in the Preview once its address has a link to show (`pic`), and as
   its words until then. A file's front matter
   (a skill's name and description) stays out of the editor and is put back
   when it's saved. A document's text past TEXT_BYTES is a file of its own
   (longDocs.js), up to DOC_BYTES. */

import { TEXT_BYTES } from './docs.js';
import { blocks, INLINE, picSize, safeHref } from './mdBlocks.js';
import { domMarkdown } from './pasteText.js';

export { TEXT_BYTES };
/** The most a file a Code node wrote (a skill, an article, plain text) holds
    when it's edited as text in the full view: what a design saves
    (server/studio.js DESIGN_MAX). */
export const FILE_BYTES = 2 * 1024 * 1024;

/** How many bytes `text` takes as UTF-8, as the canvas stores it. */
export const textBytes = (text) =>
  new TextEncoder().encode(String(text ?? '')).length;

/** `text` cut to at most `max` bytes, at a whole character. */
export function fitBytes(text, max = TEXT_BYTES) {
  const s = String(text ?? '');
  const bytes = new TextEncoder().encode(s);
  if (bytes.length <= max) return s;
  return new TextDecoder().decode(bytes.slice(0, max)).replace(/\uFFFD$/, '');
}

const FRONT = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
/** A document's front matter, with the blank lines after it, and the
    Markdown after that: { front, body }, `front` '' without any. */
export function splitFront(text) {
  const t = String(text ?? '');
  const m = t.match(FRONT);
  if (!m) return { front: '', body: t };
  const gap = /^(?:[ \t]*\r?\n)*/.exec(t.slice(m[0].length))[0];
  const front = m[0] + gap;
  return {
    front: /\n$/.test(front) ? front : front + '\n',
    body: t.slice(front.length).replace(/^[ \t]*\r?\n/, ''),
  };
}

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
// Inline marks as plain words, for a kept link's label.
const plain = (s) => String(s).replace(/[*_`~]+/g, '');
/** What the editor keeps whole: shown as `label`, kept as `md`. */
const kept = (md, label, cls) =>
  `<span class="md-raw ${cls}" contenteditable="false" data-md="${esc(md)}">${esc(label)}</span>`;

/** Picture `md` (its words `alt`, address `src`) kept whole: drawn from
    `url` when there's one to show, else as its words. */
function picHtml(md, alt, src, url) {
  const { alt: words, w, h } = picSize(alt);
  if (!url) return kept(md, words || 'Image', 'md-img');
  const size = w ? ` style="width: ${w}px;${h ? ` height: ${h}px;` : ''}"` : '';
  return `<span class="md-raw md-pic-in" contenteditable="false" data-md="${esc(md)}"><img class="md-pic${w ? ' md-pic-sized' : ''}" src="${esc(url)}" alt="${esc(words)}"${size} draggable="false" referrerpolicy="no-referrer"></span>`;
}

const IMG = INLINE.find(([t]) => t === 'img')[1];
/** A picture's Markdown read back: { alt, src, w, h }, or null. */
export function picOf(md) {
  const m = IMG.exec(String(md || ''));
  return m && m.index === 0 ? { ...picSize(m[1]), src: m[2] } : null;
}
/** A picture as Markdown: its words, the size it's given and its address. */
export const picMd = ({ alt = '', src, w = null, h = null }) =>
  `![${String(alt)
    .replace(/[[\]|\s]+/g, ' ')
    .trim()}${w ? `|${w}${h ? `x${h}` : ''}` : ''}](${src})`;
/** Picture `md` kept whole as the editor holds it, drawn from `url`. */
export function pictureHtml(md, url) {
  const p = picOf(md);
  return p ? picHtml(md, md.slice(2, md.indexOf('](')), p.src, url) : '';
}

/** The pictures in editor `root` still shown as their words that `pic`
    (address → link, or null) now has links for, drawn. */
export function fillPics(root, pic) {
  for (const el of root.querySelectorAll('.md-raw.md-img[data-md]')) {
    const md = el.getAttribute('data-md');
    const m = IMG.exec(md);
    const url = m && pic(m[2]);
    if (!url) continue;
    const tmp = el.ownerDocument.createElement('span');
    tmp.innerHTML = picHtml(md, m[1], m[2], url);
    el.replaceWith(tmp.firstChild);
  }
}

/** Inline Markdown as the editor's HTML, as the Preview draws it: a line
    break inside a paragraph reads as a space there, so here too. */
function inlineHtml(text, pic) {
  let out = '',
    rest = String(text);
  while (rest) {
    let best = null;
    for (const [type, re] of INLINE) {
      const m = re.exec(rest);
      if (m && (!best || m.index < best.m.index)) best = { type, m };
    }
    const words = (s) => esc(s.replace(/\n/g, ' '));
    if (!best) {
      out += words(rest);
      break;
    }
    const { type, m } = best;
    if (m.index) out += words(rest.slice(0, m.index));
    if (type === 'code') out += `<code>${esc(m[2])}</code>`;
    else if (type === 'img') out += picHtml(m[0], m[1], m[2], pic?.(m[2]));
    else if (type === 'link')
      // A web link is edited like any; a link to a node is kept whole.
      out += safeHref(m[2])
        ? `<a href="${esc(m[2])}">${inlineHtml(m[1], pic)}</a>`
        : kept(m[0], plain(m[1]), 'md-link');
    else if (type === 'auto') out += kept(m[0], m[1], 'md-link');
    else if (type === 'strong')
      out += `<strong>${inlineHtml(m[2], pic)}</strong>`;
    else if (type === 'em') out += `<em>${inlineHtml(m[2], pic)}</em>`;
    else if (type === 'del') out += `<s>${inlineHtml(m[1], pic)}</s>`;
    else out += '<br>';
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}

function tableHtml(b, pic) {
  const row = (cells, tag) =>
    `<tr>${b.head.map((_, j) => `<${tag}>${inlineHtml(cells[j] || '', pic)}</${tag}>`).join('')}</tr>`;
  return `<table><thead>${row(b.head, 'th')}</thead><tbody>${b.rows.map((r) => row(r, 'td')).join('')}</tbody></table>`;
}

function blockHtml(b, pic) {
  const sub = (x) => blockHtml(x, pic);
  switch (b.t) {
    case 'h':
      return `<h${b.level}>${inlineHtml(b.text, pic)}</h${b.level}>`;
    case 'p':
      return `<p>${inlineHtml(b.text, pic)}</p>`;
    case 'code':
      return `<pre${b.lang ? ` data-lang="${esc(b.lang)}"` : ''}><code>${esc(b.text)}</code></pre>`;
    case 'hr':
      return '<hr>';
    case 'quote':
      return `<blockquote>${b.children.map(sub).join('')}</blockquote>`;
    case 'table':
      // Kept as written: its alignment and any marks in its cells.
      return `<div class="md-table md-raw" contenteditable="false" data-md="${esc(b.raw)}">${tableHtml(b, pic)}</div>`;
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      const start = b.ordered && b.start !== 1 ? ` start="${b.start}"` : '';
      const items = b.items.map(
        (x) =>
          `<li>${x.check == null ? '' : x.check ? '[x] ' : '[ ] '}${inlineHtml(x.text, pic)}${x.sub.map(sub).join('')}</li>`,
      );
      return `<${tag}${start}>${items.join('')}</${tag}>`;
    }
  }
  return '';
}

/** Markdown (without front matter) as the HTML its editor holds; an empty
    document is one empty paragraph to type in. `pic(address)` is the link
    a picture shows from, or null to show its words. */
export function docHtml(md, pic = null) {
  return (
    blocks(String(md ?? ''))
      .map((b) => blockHtml(b, pic))
      .join('') || '<p><br></p>'
  );
}

const BLOCK = 'p,div,h1,h2,h3,h4,h5,h6,li,blockquote,pre,ul,ol,table,hr';
const isBlock = (n) =>
  n?.nodeType === 1 &&
  /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|UL|OL|TABLE|HR)$/.test(n.nodeName);
// The neighbour of `n` that isn't empty text, before or after it.
const beside = (n, back) => {
  let x = back ? n.previousSibling : n.nextSibling;
  while (x && x.nodeType === 3 && !x.textContent.trim())
    x = back ? x.previousSibling : x.nextSibling;
  return x;
};
/** Code's text as typed: line breaks an editor adds as <br> or as lines of
    their own count as new lines. */
function codeText(n) {
  let out = '';
  for (const c of n.childNodes) {
    if (c.nodeType === 3) out += c.textContent;
    else if (c.nodeName === 'BR') out += '\n';
    else if (c.nodeType === 1)
      out +=
        (isBlock(c) && out && !out.endsWith('\n') ? '\n' : '') + codeText(c);
  }
  return out;
}

/** The Markdown an edited document holds (`root`, the editor's element):
    headings, paragraphs, bold, italic, strikethrough, code, nested lists,
    quotes, rules and links, with what it kept whole as it was. A line
    break typed in a paragraph (⇧↩) stays one in the Preview. */
export function editedMarkdown(root) {
  const box = root.cloneNode(true);
  // Text an editor left in pieces reads as one (spaces between them once).
  box.normalize();
  const doc = box.ownerDocument;
  const raws = [];
  const token = (md) => `\uE000${raws.push(md) - 1}\uE001`;
  const para = (md) => {
    const p = doc.createElement('p');
    p.append(doc.createTextNode(token(md)));
    return p;
  };
  // What it kept whole, as written; a table on a line of its own.
  for (const el of [...box.querySelectorAll('[data-md]')]) {
    const md = el.getAttribute('data-md') || '';
    el.replaceWith(
      el.nodeName === 'DIV' ? para(md) : doc.createTextNode(token(md)),
    );
  }
  // Code, with its language, exactly as typed.
  for (const pre of [...box.querySelectorAll('pre')]) {
    const lang = (pre.getAttribute('data-lang') || '').replace(
      /[^\w+#.-]/g,
      '',
    );
    pre.replaceWith(
      para('```' + lang + '\n' + codeText(pre).replace(/\n$/, '') + '\n```'),
    );
  }
  // A browser's struck-through text.
  for (const el of [...box.querySelectorAll('strike')]) {
    const s = doc.createElement('s');
    s.append(...el.childNodes);
    el.replaceWith(s);
  }
  // A list indented in a browser sits beside its items: it goes in the
  // item above it.
  for (const l of [
    ...box.querySelectorAll('ul > ul, ul > ol, ol > ul, ol > ol'),
  ]) {
    const prev = beside(l, true);
    if (prev?.nodeName === 'LI') prev.append(l);
    else {
      const li = doc.createElement('li');
      l.replaceWith(li);
      li.append(l);
    }
  }
  // Items left empty go.
  for (const li of [...box.querySelectorAll('li')])
    if (
      !li.textContent.replace(/\u00a0/g, ' ').trim() &&
      !li.querySelector('ul,ol')
    )
      li.remove();
  // Line breaks: one at a block's start or end, or beside another block,
  // is only an editor's placeholder. One in a paragraph or quote stays a
  // line break (Markdown's "\" at a line's end); in a list item it starts
  // a new paragraph in it, and in a heading it's a space.
  // From the last, so a run of them at a block's end all go.
  for (const br of [...box.querySelectorAll('br')].reverse()) {
    const prev = beside(br, true),
      next = beside(br, false);
    if (!prev || !next || isBlock(prev) || isBlock(next)) {
      br.remove();
      continue;
    }
    const home = br.parentElement?.closest(BLOCK);
    if (!home || /^(P|DIV|BLOCKQUOTE)$/.test(home.nodeName))
      br.before(doc.createTextNode(token('\\')));
  }
  const md = domMarkdown(box);
  // Back in place; a kept block's lines follow its first line's indent.
  return md.replace(/\uE000(\d+)\uE001/g, (m, i, at, s) => {
    const raw = raws[Number(i)] ?? '';
    if (!raw.includes('\n')) return raw;
    const lead = s.slice(s.lastIndexOf('\n', at - 1) + 1, at);
    const pad = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)*$/.test(lead)
      ? lead.replace(/(?:[-*+]|\d+[.)])(?=\s)/g, (x) => ' '.repeat(x.length))
      : '';
    return raw.replace(/\n/g, '\n' + pad);
  });
}

/** A document's whole text after its editor's Markdown `md`: its front
    matter first, and the line end it ended with. */
export function joinDoc(front, md, was = '') {
  const body = String(md ?? '').replace(/\s+$/, '');
  return front + body + (body && /\n$/.test(was) ? '\n' : '');
}
