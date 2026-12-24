/* What the text editor (DocEditor.jsx) and its inspector (TextInspector.jsx)
   offer, as in Notion or Craft: the styles a block can be turned into, the
   "/" menu that inserts them, a document's outline and its counts, and how
   a page reads here (its font, text size and width), which is the viewer's
   own and never goes into the file. */

import { blocks } from './mdBlocks.js';
import { splitFront } from './docEdit.js';

/** What a block can be, in the order the menus list them, with the
    Markdown that makes it typed at a line's start. */
export const BLOCK_STYLES = [
  {
    id: 'p',
    label: 'Text',
    icon: 'pilcrow',
    hint: '',
    keys: 'text body paragraph plain normal',
  },
  {
    id: 'h1',
    label: 'Title',
    icon: 'heading',
    hint: '#',
    keys: 'title heading1 h1 large',
  },
  {
    id: 'h2',
    label: 'Heading',
    icon: 'heading',
    hint: '##',
    keys: 'heading heading2 h2 medium',
  },
  {
    id: 'h3',
    label: 'Subheading',
    icon: 'heading',
    hint: '###',
    keys: 'subheading heading3 h3 small',
  },
  {
    id: 'ul',
    label: 'Bulleted list',
    icon: 'list',
    hint: '-',
    keys: 'bulleted list ul unordered bullets',
  },
  {
    id: 'ol',
    label: 'Numbered list',
    icon: 'list-ol',
    hint: '1.',
    keys: 'numbered list ol ordered numbers',
  },
  {
    id: 'quote',
    label: 'Quote',
    icon: 'quote',
    hint: '>',
    keys: 'quote blockquote citation',
  },
  {
    id: 'code',
    label: 'Code',
    icon: 'code',
    hint: '```',
    keys: 'code block pre snippet',
  },
];
/** What "/" inserts besides the styles. */
export const BLOCK_INSERTS = [
  {
    id: 'hr',
    label: 'Divider',
    icon: 'minus',
    hint: '---',
    keys: 'divider rule line hr separator',
  },
];

/** The "/" menu's items for what's typed after the slash: those whose name
    starts with it first, then those with a word that does. */
export function slashMatches(query) {
  const q = String(query || '')
    .trim()
    .toLowerCase();
  const all = [...BLOCK_STYLES, ...BLOCK_INSERTS];
  if (!q) return all;
  const named = all.filter((i) => i.label.toLowerCase().startsWith(q));
  const worded = all.filter(
    (i) =>
      !named.includes(i) &&
      (i.label
        .toLowerCase()
        .split(' ')
        .some((w) => w.startsWith(q)) ||
        i.keys.split(' ').some((k) => k.startsWith(q))),
  );
  return [...named, ...worded];
}

/** The style id of a selection's block, from the editor's state
    ({ block, ul, ol, quote }). */
export function styleOf(state = {}) {
  if (state.ul) return 'ul';
  if (state.ol) return 'ol';
  if (state.block === 'pre') return 'code';
  if (/^h[1-3]$/.test(state.block || '')) return state.block;
  if (state.quote) return 'quote';
  return 'p';
}

// Inline Markdown as the words it shows.
const words = (s) =>
  String(s)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<(https?:[^>]+)>/g, '$1')
    .replace(/[*_~`]+/g, '')
    .replace(/\\(.)/g, '$1')
    .trim();

/** The headings of Markdown `text` down to subheadings, in order:
    [{ level, text }]. */
export function outlineOf(text) {
  const out = [];
  const walk = (list) => {
    for (const b of list) {
      if (b.t === 'h' && b.level <= 3)
        out.push({ level: b.level, text: words(b.text) || 'Untitled' });
      else if (b.t === 'quote') walk(b.children);
    }
  };
  walk(blocks(splitFront(text).body));
  return out;
}

/** The words `text` holds (its Markdown read as what it shows when
    `markdown`), its characters, lines and minutes to read at 230 words a
    minute. */
export function textStats(text, markdown = true) {
  const raw = String(text ?? '');
  const shown = markdown
    ? splitFront(raw)
        .body.replace(/^```[^\n]*$/gm, '')
        .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
        .replace(/^\s*([-*_]\s*){3,}$/gm, '')
        .replace(/\|/g, ' ')
        .split('\n')
        .map(words)
        .join('\n')
    : raw;
  const count = (shown.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  return {
    words: count,
    characters: shown.replace(/\n/g, '').length,
    lines: raw ? raw.split('\n').length : 0,
    minutes: count ? Math.max(1, Math.round(count / 230)) : 0,
  };
}

/** How a page reads here: its font, smaller text, the full width. */
export const PAGE_FONTS = [
  { id: 'default', label: 'Default' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
];
export const PAGE_DEFAULT = { font: 'default', small: false, wide: false };
const PAGE_KEY = 'fil.textPage';
/** The viewer's page settings, or the defaults where they can't be read. */
export function readPage() {
  try {
    const v = JSON.parse(localStorage.getItem(PAGE_KEY) || 'null');
    return {
      font: PAGE_FONTS.some((f) => f.id === v?.font)
        ? v.font
        : PAGE_DEFAULT.font,
      small: v?.small === true,
      wide: v?.wide === true,
    };
  } catch {
    return { ...PAGE_DEFAULT };
  }
}
export function savePage(page) {
  try {
    localStorage.setItem(PAGE_KEY, JSON.stringify(page));
  } catch {
    // Kept for this visit only.
  }
}
/** The classes a page's box takes for `page`. */
export const pageClass = (page) =>
  (page.font !== 'default' ? ` lv-pg-${page.font}` : '') +
  (page.small ? ' lv-pg-small' : '') +
  (page.wide ? ' lv-pg-wide' : '');
