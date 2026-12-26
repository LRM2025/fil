import {
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, useUI } from './ui.jsx';
import { frontMatter } from './docs.js';
import {
  docHtml,
  editedMarkdown,
  fillPics,
  joinDoc,
  picMd,
  picOf,
  pictureHtml,
  splitFront,
  textBytes,
  TEXT_BYTES,
} from './docEdit.js';
import { DOC_BYTES, sizeWords } from './longDocs.js';
import { MarkdownPics, useLibraryPics } from './markdown.jsx';
import { webPic } from './mdBlocks.js';
import { domMarkdown, looksMarkdown, richHtml } from './pasteText.js';
import { BLOCK_STYLES, slashMatches, styleOf } from './textBlocks.js';

/* A Markdown document edited in place, as text is in Pages, Notion or
   Craft: it reads as its Preview does. A bar over it (on the canvas) or a
   toolbar over what's selected (`bar` off, in the full view) formats it:
   bold, italic, strikethrough, code, three heading sizes, lists, a quote, a
   link, as do the usual keys (⌘B, ⌘I, ⌘E, ⌘⇧X, ⌘K, ⌘⌥0–3; ⌘Z undoes typing)
   and Markdown typed at a line's start ("# ", "- ", "1. ", "> ", "``` ",
   "--- "). "/" lists the blocks to turn the line into, and with `handles`
   each block has a handle beside it to add one below, turn it into another,
   duplicate, move or delete it. Escape, Done or clicking anywhere else
   saves it as Markdown (docEdit.js), as one step to undo, against the version
   it started from, so an edit made meanwhile in another tab or by an agent is
   never lost. A skill's front matter shows above it, as it is. A document holds
   up to DOC_BYTES, as a file a Code node wrote does (`max`), past TEXT_BYTES as
   a file of its own (longDocs.js); the bar counts them near the end. Plain text
   (`plain`) is edited as it reads, its own line breaks kept, with nothing to
   format. `handle` gets { finish, cmd }: whatever holds it saves it before it
   goes, and its inspector (`side`, which counts as part of it) formats through
   `cmd`; `onState` hears what the selection has, `onChange` the text as it's
   typed. `page` is the class its text reads in where it's shown. Its pictures
   show as in the Preview: from the library of `workspace` (else MarkdownPics's)
   and the web. A picture clicked is picked: `onState` hears it (`pic`),
   Backspace removes it and `cmd.picture` changes it (another address, its words
   or its size) or, with none picked, puts one in on a line of its own. */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const HEADINGS = ['h1', 'h2', 'h3'];
// Markdown typed at a line's start, and what it becomes.
const SHORTHAND = /^(#{1,3}|[-*]|1[.)]|>|```|---)[  ]$/;
// A web address typed without its scheme.
const withScheme = (url) =>
  /^[a-z][\w+.-]*:/i.test(url)
    ? url
    : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(url)
      ? 'https://' + url
      : url;
// What holds `max` bytes: a document on the canvas, or a file.
const limitWords = (max) => `it holds up to ${sizeWords(max)}`;
/** Grows a plain text box to its text, the page around it kept where it is. */
const fit = (el, scroller) => {
  const top = scroller?.scrollTop;
  el.style.height = '0px';
  el.style.height = el.scrollHeight + 'px';
  if (scroller) scroller.scrollTop = top;
};
const elOf = (node) => (node?.nodeType === 1 ? node : node?.parentElement);
// What the menus say a style is.
const STYLE_LABEL = Object.fromEntries(
  BLOCK_STYLES.map((s) => [s.id, s.label]),
);
// The hint an empty line shows in the full view.
const PLACEHOLDER = 'Type / for blocks';
// The blocks a point in a document is found by, as they read.
const POINT_BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,pre,td,th';
/** Where in a document as it reads (its Preview, `e.currentTarget`) `e`
    points, to put the caret there in another view of it: the block's text,
    which of the blocks with that text it is (or its place among them all)
    and how far into it. Null off its text. */
export function docPoint(e) {
  const root = e.currentTarget;
  const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  const block =
    r && root.contains(r.startContainer)
      ? elOf(r.startContainer)?.closest(POINT_BLOCKS)
      : null;
  if (!block || !root.contains(block)) return null;
  const blocks = [...root.querySelectorAll(POINT_BLOCKS)];
  const text = block.textContent;
  const before = document.createRange();
  before.setStart(block, 0);
  before.setEnd(r.startContainer, r.startOffset);
  return {
    text,
    nth: blocks.filter((b) => b.textContent === text).indexOf(block),
    index: blocks.indexOf(block),
    offset: before.toString().length,
  };
}
/** Which picture of a document as it reads (its Preview, `e.currentTarget`)
    `e` is on, by its place among them, to pick it in another view of it
    (`at.pic`); null off its pictures. */
export function docPic(e) {
  const p = e.target.closest?.('.md-pic, .md-img');
  return p
    ? [...e.currentTarget.querySelectorAll('.md-pic, .md-img')].indexOf(p)
    : null;
}
/** The caret at `point` (docPoint) in `root`, and its block; null when the
    block isn't there. */
function pointRange(root, { text, nth, index, offset }) {
  const blocks = [...root.querySelectorAll(POINT_BLOCKS)];
  const same = blocks.filter((b) => b.textContent === text);
  const block = same[nth] || same[0] || blocks[index];
  if (!block) return null;
  const r = document.createRange();
  const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let left = Math.min(offset, block.textContent.length);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    if (left <= node.length) {
      r.setStart(node, left);
      return { r, block };
    }
    left -= node.length;
  }
  r.selectNodeContents(block);
  r.collapse(false);
  return { r, block };
}

/** A menu or toolbar floating over the page, at `rect` (on screen): under it,
    or over it when there's no room (`above` puts it over first). On the
    canvas, nothing in it reaches the canvas (a press there would blur the
    text), and nothing takes the focus from the text but a field. */
function Pop({ rect, above = false, className = '', label, children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !rect) return;
    const w = el.offsetWidth,
      h = el.offsetHeight,
      gap = 6;
    const fitsBelow = rect.bottom + gap + h <= innerHeight - 8;
    const fitsAbove = rect.top - gap - h >= 8;
    const up = above ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove;
    const left = Math.min(Math.max(8, rect.left), innerWidth - w - 8);
    setPos({ left, top: up ? rect.top - gap - h : rect.bottom + gap });
  }, [rect?.left, rect?.top, rect?.bottom, above]);
  const stop = (e) => e.stopPropagation();
  return createPortal(
    <div
      ref={ref}
      className={'lv-mded-pop ' + className}
      data-mded-pop=""
      role={label ? 'dialog' : undefined}
      aria-label={label}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}
      onPointerDown={stop}
      onMouseDown={(e) => {
        e.stopPropagation();
        if (!e.target.closest('input,textarea')) e.preventDefault();
      }}
      onClick={stop}
      onDoubleClick={stop}
      onWheel={stop}
      onContextMenu={stop}
    >
      {children}
    </div>,
    document.body,
  );
}

/** A list of styles (and inserts) to pick from, the way Notion lists them. */
function StyleList({ items, current, active, onPick, onHover }) {
  return (
    <div className="lv-mded-list" role="listbox">
      {items.map((s, i) => (
        <button
          key={s.id}
          type="button"
          role="option"
          aria-selected={i === active}
          className={
            'lv-mded-opt' +
            (i === active ? ' on' : '') +
            (s.id === current ? ' cur' : '')
          }
          onMouseEnter={() => onHover?.(i)}
          onClick={() => onPick(s)}
        >
          <span className="lv-mded-opt-ic">
            {/^h[1-3]$/.test(s.id) ? (
              <b>{'H' + s.id[1]}</b>
            ) : (
              <Icon name={s.icon} />
            )}
          </span>
          <span className="lv-mded-opt-t">{s.label}</span>
          {s.id === current ? (
            <Icon name="check" />
          ) : s.hint ? (
            <kbd>{s.hint}</kbd>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export default function DocEditor({
  text,
  version,
  at,
  save,
  onDone,
  max = DOC_BYTES,
  plain = false,
  handle,
  className = '',
  page = 'lv-doc lv-doc-md',
  bar = true,
  handles = false,
  side,
  onState,
  onChange,
  workspace,
}) {
  const ui = useUI();
  // What a picture's address shows from: a library picture's signed link
  // or a web picture's own address; null shows its words.
  const canvasWs = useContext(MarkdownPics);
  const pics = useLibraryPics(plain ? null : text, workspace ?? canvasWs);
  // Links to the pictures put in since it opened, by address.
  const added = useRef(new Map());
  const pic = useRef(null);
  pic.current = (src) =>
    added.current.get(src) || pics?.get(src) || (webPic(src) ? src : null);
  // The picture clicked: its element, words, address, size and link.
  const [picked, setPicked] = useState(null);
  const box = useRef(null),
    scroller = useRef(null),
    wrap = useRef(null);
  // What it started from: front matter, its Markdown as the editor reads
  // it (to tell whether anything changed) and the version saved against.
  const start = useRef(null);
  const bytesRef = useRef(textBytes(text));
  const [bytes, setBytes] = useState(bytesRef.current);
  const [state, setState] = useState({});
  const [linking, setLinking] = useState(null);
  // 'saving', 'conflict' (saved elsewhere first) or 'long'.
  const [status, setStatus] = useState(null);
  const range = useRef(null),
    pending = useRef(''),
    done = useRef(false);
  // The selection last made in the text, for what the inspector does.
  const lastRange = useRef(null);
  // "/" typed: where, what follows it, the item picked and where to show.
  const [slash, setSlash] = useState(null);
  // What's selected, for the toolbar over it (`bar` off), and whether its
  // style list is open.
  const [selRect, setSelRect] = useState(null);
  const [turning, setTurning] = useState(false);
  const pressing = useRef(false);
  // The block the pointer is beside, and the one whose menu is open.
  const [hover, setHover] = useState(null);
  const [blockMenu, setBlockMenu] = useState(null);
  const { meta } = plain ? {} : frontMatter(text);

  /** Down where it was read. Where its view started (`at.top`, its top on
      screen) when the bar now sits above it: the text stays where it was
      once there's room above it to scroll away, else it moves down under
      the bar. Returns how far it moved. */
  const scrollTo = () => {
    const s = scroller.current,
      was = at?.scroll || 0;
    if (at?.top == null) {
      s.scrollTop = was;
      return 0;
    }
    const dy = s.getBoundingClientRect().top - at.top;
    s.scrollTop = was + (was > 0 ? dy : 0);
    return dy - (s.scrollTop - was);
  };
  // Drawn once: from then on the browser holds what's typed, and its undo.
  useLayoutEffect(() => {
    const el = box.current;
    if (plain) {
      // As it reads, the caret where it was double-clicked (`at.offset`,
      // in its text), else at the end.
      start.current = {
        front: '',
        md: el.value,
        base: { text: text || '', version },
        was: text || '',
      };
      fit(el);
      scrollTo();
      el.focus({ preventScroll: true });
      const i =
        at?.offset != null
          ? Math.min(at.offset, el.value.length)
          : el.value.length;
      el.setSelectionRange(i, i);
      return;
    }
    const { front, body } = splitFront(text);
    el.innerHTML = docHtml(body, pic.current);
    start.current = {
      front,
      md: editedMarkdown(el),
      base: { text: text || '', version },
      was: text || '',
    };
    const dy = scrollTo();
    el.focus({ preventScroll: true });
    document.execCommand('defaultParagraphSeparator', false, 'p');
    // The caret where it was double-clicked, here or in another view of
    // it (`at.point`, its block a third of the way down), else at the end.
    const sel = document.getSelection();
    let r =
      at?.x != null ? document.caretRangeFromPoint?.(at.x, at.y + dy) : null;
    const found = at?.point && pointRange(el, at.point);
    if (found) {
      r = found.r;
      const s = scroller.current;
      s.scrollTop = Math.max(
        0,
        found.block.getBoundingClientRect().top -
          s.getBoundingClientRect().top +
          s.scrollTop -
          s.clientHeight / 3,
      );
    }
    if (!r || !el.contains(r.startContainer)) {
      // An empty one's in its line, which shows the hint.
      const line = blank(el) && el.firstElementChild;
      r = document.createRange();
      r.selectNodeContents(line || el);
      r.collapse(!!line);
    }
    sel.removeAllRanges();
    sel.addRange(r);
    // A picture double-clicked where it was read is picked here.
    const shot =
      at?.pic != null &&
      el.querySelectorAll('.md-pic-in, .md-raw.md-img')[at.pic];
    if (shot) {
      const after = document.createRange();
      after.setStartAfter(shot);
      sel.removeAllRanges();
      sel.addRange(after);
      shot.scrollIntoView({ block: 'nearest' });
      pickPic(shot);
    }
    // Where undo goes back to.
    history.current.at = snap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** What it holds as it stands: Markdown, or the text as typed. */
  const edited = () =>
    plain ? box.current.value : editedMarkdown(box.current);
  /** The document's whole text as it stands. */
  const current = () =>
    plain
      ? edited()
      : joinDoc(start.current.front, edited(), start.current.was);
  // The text as it's typed, a moment after it settles.
  const changed = useRef(0);
  const tell = () => {
    if (!onChange) return;
    clearTimeout(changed.current);
    changed.current = setTimeout(
      () => box.current && start.current && onChange(current()),
      250,
    );
  };
  useEffect(() => () => clearTimeout(changed.current), []);
  const measure = () => {
    // A long file far from its limit counts its words, rather than turning
    // back into Markdown at every key.
    const rough =
      max > TEXT_BYTES && !plain ? textBytes(box.current.textContent) : null;
    const b = rough != null && rough < max * 0.5 ? rough : textBytes(current());
    bytesRef.current = b;
    setBytes(b);
    if (status === 'long' && b <= max) setStatus(null);
    tell();
    return b;
  };
  // The empty line the caret is on shows how to add a block; with the bar
  // (on the canvas), only an empty document's.
  const hinted = useRef(null);
  const blank = (el) => !el.textContent && !el.querySelector('img,hr,.md-raw');
  const hint = (el) => {
    if (plain) return;
    const line =
      el && el !== box.current && blank(el) && (!bar || blank(box.current))
        ? el
        : null;
    if (hinted.current === line) return;
    hinted.current?.removeAttribute('data-ph');
    line?.setAttribute('data-ph', PLACEHOLDER);
    hinted.current = line;
  };
  // Which formats the selection has, for the bar, the toolbar and the
  // inspector; and the toolbar over it, once the pointer lets go.
  const look = () => {
    if (plain) return;
    const sel = document.getSelection();
    if (
      !box.current ||
      !sel?.rangeCount ||
      !box.current.contains(sel.anchorNode)
    )
      return;
    lastRange.current = sel.getRangeAt(0).cloneRange();
    const at = elOf(sel.anchorNode);
    setState({
      // A heading is bold by its style, not marked so.
      bold:
        document.queryCommandState('bold') && !at?.closest('h1,h2,h3,h4,h5,h6'),
      italic: document.queryCommandState('italic'),
      strike: document.queryCommandState('strikeThrough'),
      code: !!at?.closest('code') && !at.closest('pre'),
      ul: document.queryCommandState('insertUnorderedList'),
      ol: document.queryCommandState('insertOrderedList'),
      block: String(
        document.queryCommandValue('formatBlock') || '',
      ).toLowerCase(),
      quote: !!at?.closest('blockquote'),
      link: !!at?.closest('a'),
    });
    const line = at?.closest('p,h1,h2,h3,li,blockquote,pre,div');
    hint(sel.isCollapsed && line && box.current.contains(line) ? line : null);
    if (!bar) {
      if (sel.isCollapsed || pressing.current) {
        setSelRect(null);
        setTurning(false);
      } else {
        const r = sel.getRangeAt(0).getBoundingClientRect();
        setSelRect(
          r.width || r.height
            ? { left: r.left, top: r.top, bottom: r.bottom, right: r.right }
            : null,
        );
      }
    }
    if (slash) follow();
  };
  useEffect(() => {
    document.addEventListener('selectionchange', look);
    return () => document.removeEventListener('selectionchange', look);
  });
  useEffect(() => {
    onState?.(
      picked
        ? {
            ...state,
            pic: {
              alt: picked.alt,
              src: picked.src,
              w: picked.w,
              h: picked.h,
              url: picked.url,
            },
          }
        : state,
    );
  }, [state, picked, onState]);
  // Why something didn't go in, once while it's being tried.
  const warned = useRef(0);
  const tooLong = () => {
    if (Date.now() - warned.current < 4000) return;
    warned.current = Date.now();
    ui?.toast(`That doesn’t fit: ${limitWords(max)}.`, { bad: true });
  };
  // Typing stops at the limit; deleting never does.
  useEffect(() => {
    const el = box.current;
    const full = (e) => {
      if (/^insert/.test(e.inputType) && bytesRef.current >= max) {
        e.preventDefault();
        tooLong();
      }
    };
    el.addEventListener('beforeinput', full);
    return () => el.removeEventListener('beforeinput', full);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Undo and redo are the editor's own: a snapshot of the text and the
     selection once typing settles and around everything done to it from
     a menu, so moving, duplicating or deleting a block undoes as typing
     does (the browser's own undo can't follow those). Plain text keeps
     its box's undo. */
  const history = useRef({ undo: [], redo: [], at: null });
  const typed = useRef(0);
  const pathOf = (node, offset) => {
    const path = [];
    for (let n = node; n && n !== box.current; n = n.parentNode) {
      if (!n.parentNode) return null;
      path.unshift([...n.parentNode.childNodes].indexOf(n));
    }
    return { path, offset };
  };
  const nodeAt = (p) => {
    let n = box.current;
    for (const i of p?.path || []) {
      n = n?.childNodes[i];
      if (!n) return null;
    }
    return (
      n && {
        n,
        offset: Math.min(
          p.offset,
          n.nodeType === 3 ? n.length : n.childNodes.length,
        ),
      }
    );
  };
  // The text as it stands, less the empty line's hint, the picture picked
  // and the empty styles the browser leaves on what it kept whole.
  // (Taken off a copy, not out of its markup: words in the document that look
  // like one of these would take a piece of the next tag with them, and what
  // was in its quotes is markup once undo puts it back.)
  const html = () => {
    const copy = box.current.cloneNode(true);
    for (const el of copy.querySelectorAll(
      '[data-ph], [data-sel], [style=""]',
    )) {
      el.removeAttribute('data-ph');
      if (el.getAttribute('data-sel') === '') el.removeAttribute('data-sel');
      if (el.getAttribute('style') === '') el.removeAttribute('style');
    }
    return copy.innerHTML;
  };
  const snap = () => {
    const sel = document.getSelection();
    const inText = sel?.rangeCount && box.current.contains(sel.anchorNode);
    return {
      html: html(),
      anchor: inText ? pathOf(sel.anchorNode, sel.anchorOffset) : null,
      focus: inText ? pathOf(sel.focusNode, sel.focusOffset) : null,
    };
  };
  /** What's changed since the last snapshot becomes a step to undo. */
  const commit = () => {
    clearTimeout(typed.current);
    if (plain || !box.current) return;
    const h = history.current;
    if (!h.at) h.at = snap();
    const now = snap();
    if (now.html === h.at.html) {
      h.at = now;
      return;
    }
    h.undo.push(h.at);
    // A long file keeps fewer steps.
    const most = now.html.length > 200000 ? 30 : 200;
    if (h.undo.length > most) h.undo.splice(0, h.undo.length - most);
    h.redo = [];
    h.at = now;
  };
  const later = () => {
    clearTimeout(typed.current);
    typed.current = setTimeout(commit, 600);
  };
  useEffect(() => () => clearTimeout(typed.current), []);
  // Pictures whose links came after it opened, drawn where their words
  // were: not a step to undo.
  useEffect(() => {
    if (plain || !pics || !box.current) return;
    const h = history.current;
    const was = html();
    fillPics(box.current, pic.current);
    if (h.at?.html === was) h.at = { ...h.at, html: html() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pics]);
  const travel = (back) => {
    if (plain) return;
    commit();
    const h = history.current;
    const from = back ? h.undo : h.redo;
    if (!from.length) return;
    (back ? h.redo : h.undo).push(h.at);
    const to = from.pop();
    hinted.current = null;
    pickPic(null);
    box.current.innerHTML = to.html;
    // Its pictures drawn as they are now.
    fillPics(box.current, pic.current);
    h.at = { ...to, html: html() };
    box.current.focus({ preventScroll: true });
    const a = nodeAt(to.anchor),
      f = nodeAt(to.focus) || a;
    if (a) {
      const sel = document.getSelection();
      sel.setBaseAndExtent(a.n, a.offset, f.n, f.offset);
      elOf(f.n)?.scrollIntoView?.({ block: 'nearest' });
    }
    setSlash(null);
    setBlockMenu(null);
    setHover(null);
    measure();
    look();
  };
  // Undo from the Edit menu or a right click is the editor's too.
  useEffect(() => {
    if (plain) return;
    const el = box.current;
    const own = (e) => {
      if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
        e.preventDefault();
        travel(e.inputType === 'historyUndo');
      }
    };
    el.addEventListener('beforeinput', own);
    return () => el.removeEventListener('beforeinput', own);
  });
  /** `fn` done to the text as one step to undo (a command inside another
      is part of its step). */
  const depth = useRef(0);
  const step = (fn) => {
    if (depth.current++ === 0) commit();
    try {
      return fn();
    } finally {
      if (--depth.current === 0) commit();
    }
  };

  /** The text focused, with the selection last made in it when another
      part of the page (the inspector) has the focus now. */
  const focusText = () => {
    const el = box.current;
    if (!el) return;
    const sel = document.getSelection();
    const inText = sel?.rangeCount && el.contains(sel.anchorNode);
    el.focus({ preventScroll: true });
    if (
      !inText &&
      lastRange.current &&
      el.contains(lastRange.current.startContainer)
    ) {
      sel.removeAllRanges();
      sel.addRange(lastRange.current);
    }
  };
  const run = (cmd, arg = null) => {
    focusText();
    step(() => document.execCommand(cmd, false, arg));
    measure();
    look();
  };
  const block = (tag) => run('formatBlock', state.block === tag ? 'p' : tag);
  // A quote: the paragraphs selected go in one, or come out of it.
  const quote = () =>
    step(() => {
      focusText();
      const sel = document.getSelection();
      const q = elOf(sel?.anchorNode)?.closest('blockquote');
      if (!q || !box.current.contains(q))
        return run('formatBlock', 'blockquote');
      const kids = [...q.childNodes];
      if (
        kids.some(
          (k) =>
            k.nodeType === 1 && /^(P|DIV|UL|OL|H[1-6]|PRE)$/.test(k.nodeName),
        )
      )
        q.replaceWith(...kids);
      else {
        const p = document.createElement('p');
        p.append(...kids);
        q.replaceWith(p);
      }
      measure();
      look();
    });
  /** The selection's block turned into `kind` (BLOCK_STYLES): out of a
      list or quote it's in first, as Notion's Turn into does. */
  const turnInto = (kind) =>
    step(() => {
      focusText();
      const is = () => ({
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList'),
        quote: !!elOf(document.getSelection()?.anchorNode)?.closest(
          'blockquote',
        ),
        block: String(
          document.queryCommandValue('formatBlock') || '',
        ).toLowerCase(),
      });
      let s = is();
      if (s.ul && kind !== 'ul') document.execCommand('insertUnorderedList');
      if (s.ol && kind !== 'ol') document.execCommand('insertOrderedList');
      s = is();
      if (s.quote && kind !== 'quote') quote();
      s = is();
      // A heading or code becomes text before it's a list or a quote, or the
      // browser puts the list inside the heading.
      if (/^(ul|ol|quote)$/.test(kind) && /^(h[1-6]|pre)$/.test(s.block)) {
        document.execCommand('formatBlock', false, 'p');
        s = is();
      }
      if (kind === 'ul' && !s.ul) document.execCommand('insertUnorderedList');
      else if (kind === 'ol' && !s.ol)
        document.execCommand('insertOrderedList');
      else if (kind === 'quote' && !s.quote)
        document.execCommand('formatBlock', false, 'blockquote');
      else if (kind === 'code' && s.block !== 'pre')
        document.execCommand('formatBlock', false, 'pre');
      else if (/^h[1-3]$|^p$/.test(kind) && s.block !== kind)
        document.execCommand('formatBlock', false, kind);
      measure();
      look();
    });
  /** Bold, italic, strikethrough or code on what's selected, or off it. */
  const mark = (kind) =>
    step(() => {
      if (kind !== 'code')
        return run(
          { bold: 'bold', italic: 'italic', strike: 'strikeThrough' }[kind],
        );
      focusText();
      const sel = document.getSelection();
      const code = elOf(sel?.anchorNode)?.closest('code');
      if (code && !code.closest('pre') && box.current.contains(code)) {
        // Out of code: its words, as they are.
        const r = document.createRange();
        r.selectNode(code);
        sel.removeAllRanges();
        sel.addRange(r);
        document.execCommand('insertHTML', false, esc(code.textContent));
      } else if (sel && !sel.isCollapsed)
        document.execCommand(
          'insertHTML',
          false,
          `<code>${esc(sel.toString())}</code>`,
        );
      measure();
      look();
    });
  const divider = () =>
    step(() => {
      focusText();
      document.execCommand('insertHorizontalRule');
      // Something to type in after it.
      const hr =
        elOf(document.getSelection()?.anchorNode)?.closest('hr') ||
        [...box.current.querySelectorAll('hr')].find(
          (h) => !h.nextElementSibling,
        );
      if (hr && !hr.nextElementSibling) document.execCommand('insertParagraph');
      measure();
      look();
    });
  /** Picture `el` (a kept picture in the text) picked, or none. */
  const pickPic = (el) => {
    box.current
      ?.querySelectorAll('[data-sel]')
      .forEach((x) => x !== el && x.removeAttribute('data-sel'));
    if (!el) return setPicked(null);
    el.setAttribute('data-sel', '');
    setPicked({
      el,
      ...picOf(el.getAttribute('data-md')),
      url: el.querySelector('img')?.getAttribute('src') || null,
    });
  };
  /** The picture picked changed (`next`: another `src`, shown from `url`,
      its words `alt`, its size `w` and `h`), or with none picked a new one
      put in on a line of its own where the caret is; one step to undo. */
  const picture = (next) => {
    const cur = picked?.el?.isConnected ? picked : null;
    const p = {
      alt: '',
      w: null,
      h: null,
      ...(cur && { alt: cur.alt, src: cur.src, w: cur.w, h: cur.h }),
      ...next,
    };
    if (!p.src) return;
    if (next.url) added.current.set(p.src, next.url);
    const md = picMd(p);
    if (!cur && bytesRef.current + textBytes(md) + 2 > max) return tooLong();
    const tmp = document.createElement('span');
    tmp.innerHTML = pictureHtml(md, pic.current(p.src));
    const el = tmp.firstChild;
    focusText();
    step(() => {
      if (cur) cur.el.replaceWith(el);
      else {
        const sel = document.getSelection();
        let line =
          sel?.rangeCount && box.current.contains(sel.anchorNode)
            ? elOf(sel.anchorNode)
            : null;
        while (line && line.parentElement !== box.current)
          line = line.parentElement;
        if (
          line?.matches('p') &&
          !line.textContent.trim() &&
          !line.querySelector('img,hr,.md-raw')
        ) {
          line.removeAttribute('data-ph');
          line.replaceChildren(el);
        } else {
          const p = document.createElement('p');
          p.append(el);
          if (line) line.after(p);
          else box.current.append(p);
        }
      }
      pickPic(el);
      measure();
    });
  };
  /** The picture picked taken out, and its line when nothing else is on it. */
  const removePicture = () => {
    const el = picked?.el?.isConnected ? picked.el : null;
    if (!el) return;
    step(() => {
      const line = el.parentElement;
      el.remove();
      if (
        line &&
        line !== box.current &&
        !line.textContent.trim() &&
        !line.querySelector('img,hr,.md-raw')
      ) {
        if (box.current.children.length > 1) line.remove();
        else line.innerHTML = '<br>';
      }
      pickPic(null);
      measure();
    });
    focusText();
  };
  const clear = () =>
    step(() => {
      focusText();
      document.execCommand('removeFormat');
      document.execCommand('unlink');
      measure();
      look();
    });
  // A link: the selection kept while its address is typed.
  const startLink = () => {
    focusText();
    const sel = document.getSelection();
    range.current =
      sel?.rangeCount && box.current?.contains(sel.anchorNode)
        ? sel.getRangeAt(0).cloneRange()
        : null;
    const a = elOf(sel?.anchorNode)?.closest('a');
    const r = range.current?.getBoundingClientRect();
    setLinking({
      href: a?.getAttribute('href') || 'https://',
      rect: r && { left: r.left, top: r.top, bottom: r.bottom },
    });
    setSelRect(null);
  };
  const applyLink = (href) =>
    step(() => {
      setLinking(null);
      box.current?.focus({ preventScroll: true });
      const sel = document.getSelection();
      if (range.current) {
        sel.removeAllRanges();
        sel.addRange(range.current);
      }
      const url = withScheme(String(href || '').trim());
      if (!url || url === 'https://') return run('unlink');
      // Only links a reader can open: the web and email.
      if (!/^(https?:|mailto:)/i.test(url))
        return ui?.toast('Links go to a web address or an email.', {
          bad: true,
        });
      if (sel.isCollapsed)
        run('insertHTML', `<a href="${esc(url)}">${esc(url)}</a>`);
      else run('createLink', url);
    });
  /** "# ", "- ", "1. ", "> ", "``` " or "--- " typed at a paragraph's
      start: a heading, a list, a quote, code or a divider, as in Notion. */
  const shorthand = () =>
    step(() => {
      const sel = document.getSelection();
      const node = sel?.anchorNode;
      if (!sel?.isCollapsed || node?.nodeType !== 3) return;
      const p = node.parentElement?.closest('p,div');
      if (
        !p ||
        p === box.current ||
        !box.current.contains(p) ||
        node.parentElement.closest('li,pre,h1,h2,h3,h4,h5,h6')
      )
        return;
      const r = document.createRange();
      r.setStart(p, 0);
      r.setEnd(node, sel.anchorOffset);
      const m = SHORTHAND.exec(r.toString());
      if (!m) return;
      sel.removeAllRanges();
      sel.addRange(r);
      document.execCommand('delete');
      const mark = m[1];
      if (mark === '```') document.execCommand('formatBlock', false, 'pre');
      else if (mark === '---') divider();
      else if (mark[0] === '#')
        document.execCommand('formatBlock', false, 'h' + mark.length);
      else if (mark === '>')
        document.execCommand('formatBlock', false, 'blockquote');
      else
        document.execCommand(
          /\d/.test(mark) ? 'insertOrderedList' : 'insertUnorderedList',
        );
    });

  /* "/": typed at a line's start or after a space, it lists the blocks;
     what's typed after it narrows them, ↑ ↓ pick, ↩ or Tab takes one,
     Escape or a space with nothing left closes it. */
  const caretRect = () => {
    const sel = document.getSelection();
    if (!sel?.rangeCount) return null;
    const r = sel.getRangeAt(0);
    let b = r.getBoundingClientRect();
    if (!b.height) b = elOf(r.startContainer)?.getBoundingClientRect() || b;
    return { left: b.left, top: b.top, bottom: b.bottom };
  };
  const openSlash = () => {
    const sel = document.getSelection();
    const node = sel?.anchorNode;
    if (
      !sel?.isCollapsed ||
      node?.nodeType !== 3 ||
      elOf(node).closest('pre,code')
    )
      return;
    const i = sel.anchorOffset - 1;
    if (node.data[i] !== '/' || (i > 0 && !/\s/.test(node.data[i - 1]))) return;
    setSlash({ node, offset: i, query: '', active: 0, rect: caretRect() });
  };
  /** The "/" menu kept with what's typed after the slash, or closed. */
  function follow() {
    setSlash((s) => {
      if (!s) return s;
      const sel = document.getSelection();
      if (
        !sel?.isCollapsed ||
        sel.anchorNode !== s.node ||
        sel.anchorOffset <= s.offset ||
        s.node.data[s.offset] !== '/'
      )
        return null;
      const query = s.node.data.slice(s.offset + 1, sel.anchorOffset);
      const items = slashMatches(query);
      if (!items.length && (/\s/.test(query) || query.length > 12)) return null;
      return {
        ...s,
        query,
        active: Math.min(s.active, Math.max(0, items.length - 1)),
      };
    });
  }
  const slashItems = slash ? slashMatches(slash.query) : [];
  const pickSlash = (item) =>
    step(() => {
      const s = slash;
      setSlash(null);
      if (!s || !item) return;
      focusText();
      const sel = document.getSelection();
      const r = document.createRange();
      r.setStart(s.node, s.offset);
      r.setEnd(s.node, Math.min(s.node.length, s.offset + 1 + s.query.length));
      sel.removeAllRanges();
      sel.addRange(r);
      document.execCommand('delete');
      if (item.id === 'hr') divider();
      else turnInto(item.id);
    });

  /* A block's handle (`handles`): beside the block the pointer is next to,
     "+" adds a line under it and lists the blocks; the grip opens what can
     be done to it. Blocks are the text's own top-level ones. */
  const topBlock = (node) => {
    let el = elOf(node);
    while (el && el.parentElement !== box.current) el = el.parentElement;
    return el && box.current?.contains(el) ? el : null;
  };
  const besides = (e) => {
    if (!handles || blockMenu || !box.current) return;
    const b = box.current.getBoundingClientRect();
    const hit = document.elementFromPoint(
      Math.max(b.left + 4, Math.min(e.clientX, b.right - 4)),
      e.clientY,
    );
    const el = hit && box.current.contains(hit) ? topBlock(hit) : null;
    if (!el) return;
    const lh = Math.min(
      el.offsetHeight,
      parseFloat(getComputedStyle(el).lineHeight) || 24,
    );
    if (hover?.el !== el) setHover({ el, top: el.offsetTop + lh / 2 });
  };
  const caretIn = (el, end = false) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(!end);
    const sel = document.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  };
  /** What the handle's menu does to block `el`: a line added under it
      (with "/" to pick what it is), a style, or it duplicated, moved or
      deleted, each one step to undo. */
  const blockAct = (act, el) => {
    setBlockMenu(null);
    setHover(null);
    if (!el || !box.current.contains(el)) return;
    box.current.focus({ preventScroll: true });
    if (BLOCK_STYLES.some((s) => s.id === act)) {
      if (el.matches('hr,.md-raw')) return;
      caretIn(el);
      return turnInto(act);
    }
    step(() => {
      if (act === 'add') {
        const p = document.createElement('p');
        p.append(document.createElement('br'));
        el.after(p);
        caretIn(p);
        // "/" typed there, as if by hand, lists the blocks.
        document.execCommand('insertText', false, '/');
        openSlash();
      } else if (act === 'duplicate') {
        const copy = el.cloneNode(true);
        copy.removeAttribute('data-ph');
        el.after(copy);
        caretIn(copy, true);
      } else if (act === 'up' && el.previousElementSibling) {
        el.previousElementSibling.before(el);
        caretIn(el, true);
      } else if (act === 'down' && el.nextElementSibling) {
        el.nextElementSibling.after(el);
        caretIn(el, true);
      } else if (act === 'delete') {
        const next = el.nextElementSibling || el.previousElementSibling;
        el.remove();
        if (!box.current.firstElementChild)
          box.current.innerHTML = '<p><br></p>';
        const to =
          next && box.current.contains(next)
            ? next
            : box.current.firstElementChild;
        if (!to.matches('hr,.md-raw')) caretIn(to);
      }
    });
    hinted.current = null;
    measure();
    look();
  };

  /** Saves what changed and closes; nothing changed, it just closes.
      Resolves to whether it closed: it stays open over a conflict, when
      it's too long or when the save failed (`save` throws why, or returns
      null having said so). A save under way is the one awaited. */
  const saving = useRef(null);
  function finish() {
    if (saving.current) return saving.current;
    if (done.current || !start.current || !box.current)
      return Promise.resolve(done.current);
    hint(null);
    const md = edited();
    if (md === start.current.md) {
      done.current = true;
      onDone();
      return Promise.resolve(true);
    }
    const full = current();
    if (textBytes(full) > max) {
      setStatus('long');
      return Promise.resolve(false);
    }
    done.current = true;
    pending.current = full;
    setStatus('saving');
    saving.current = (async () => {
      let ok;
      try {
        ok = await save(full, start.current.base);
      } catch (e) {
        ui?.toast(e?.message || 'That couldn’t be saved. Try again.', {
          bad: true,
        });
        ok = null;
      }
      saving.current = null;
      if (ok) {
        onDone();
        return true;
      }
      done.current = false;
      setStatus(ok === false ? 'conflict' : null);
      box.current?.focus({ preventScroll: true });
      return false;
    })();
    return saving.current;
  }
  useImperativeHandle(handle, () => ({
    finish,
    cmd: {
      turnInto,
      mark,
      divider,
      clear,
      link: startLink,
      focus: focusText,
      picture,
      removePicture,
    },
  }));
  /** Whether `el` is part of the editor: its text, its menus, its inspector. */
  const inside = (el) =>
    !!el &&
    (wrap.current?.contains(el) ||
      side?.current?.contains(el) ||
      !!el.closest?.('[data-mded-pop]'));
  // Leaving it for anything outside saves it. Leaving the window doesn't:
  // the text keeps its focus for when the window comes back.
  const leave = () =>
    setTimeout(() => {
      if (inside(document.activeElement)) return;
      setSlash(null);
      finish();
    });

  const btn = (key, icon, tip, on, act, text) => (
    <button
      key={key}
      type="button"
      className={'lv-mded-b' + (on ? ' on' : '')}
      aria-label={tip}
      aria-pressed={!!on}
      data-tip={tip}
      onClick={act}
    >
      {icon ? <Icon name={icon} /> : text}
    </button>
  );
  const near = bytes >= max * 0.8;
  const linkForm = linking && (
    <form
      className="lv-mded-link"
      onSubmit={(e) => {
        e.preventDefault();
        applyLink(e.currentTarget.elements.href.value);
      }}
    >
      <input
        name="href"
        className="input"
        autoFocus
        defaultValue={linking.href}
        aria-label="Link address"
        spellCheck={false}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setLinking(null);
            box.current?.focus({ preventScroll: true });
          }
        }}
      />
      <button type="submit" className="btn btn-sm">
        Link
      </button>
      {state.link && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => applyLink('')}
        >
          Remove
        </button>
      )}
    </form>
  );
  const style = styleOf(state);
  return (
    <div
      className={
        'lv-mded' +
        (plain ? ' lv-mded-plain' : '') +
        (bar ? '' : ' lv-mded-nobar') +
        (className ? ' ' + className : '')
      }
      ref={wrap}
      onBlur={leave}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (linking) {
            setLinking(null);
            box.current?.focus({ preventScroll: true });
          } else if (blockMenu || turning) {
            setBlockMenu(null);
            setTurning(false);
          } else finish();
        }
      }}
    >
      {bar && (
        <div
          className="lv-mded-bar"
          role="toolbar"
          aria-label="Format"
          // The selection stays in the text.
          onMouseDown={(e) => e.target.closest('input') || e.preventDefault()}
        >
          {plain ? (
            // Nothing to format in plain text.
            <span className="lv-mded-kind">Plain text</span>
          ) : (
            <>
              {btn('b', 'bold', 'Bold · ⌘B', state.bold, () => run('bold'))}
              {btn('i', 'italic', 'Italic · ⌘I', state.italic, () =>
                run('italic'),
              )}
              {btn('s', 'strike', 'Strikethrough · ⌘⇧X', state.strike, () =>
                run('strikeThrough'),
              )}
              <span className="lv-mded-sep" />
              {HEADINGS.map((h, i) =>
                btn(
                  h,
                  null,
                  ['Title', 'Heading', 'Subheading'][i],
                  state.block === h,
                  () => block(h),
                  `H${i + 1}`,
                ),
              )}
              <span className="lv-mded-sep" />
              {btn('ul', 'list', 'Bulleted list', state.ul, () =>
                run('insertUnorderedList'),
              )}
              {btn('ol', 'list-ol', 'Numbered list', state.ol, () =>
                run('insertOrderedList'),
              )}
              {btn('q', 'quote', 'Quote', state.quote, quote)}
              {btn(
                'a',
                'link',
                'Link · ⌘K',
                state.link || !!linking,
                startLink,
              )}
            </>
          )}
          <span className="lv-mded-gap" />
          {(near || status === 'long') && (
            <span
              className={'lv-mded-n' + (bytes > max * 0.97 ? ' full' : '')}
              data-tip="Size"
            >
              {sizeWords(bytes)} of {sizeWords(max)}
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm lv-mded-done"
            disabled={status === 'saving'}
            onClick={finish}
          >
            Done
          </button>
        </div>
      )}
      {bar && linkForm}
      <div
        className={page + ' lv-mded-doc'}
        ref={scroller}
        onMouseMove={handles ? besides : undefined}
        onMouseLeave={handles ? () => blockMenu || setHover(null) : undefined}
        onScroll={() => {
          if (selRect || slash) look();
        }}
      >
        {meta && (
          // A skill's name and description, as they are.
          <div
            className="md lv-mded-front"
            data-tip="Front matter stays as it is"
          >
            <dl className="md-front" aria-label="Front matter">
              {meta.map(([k, v], i) => (
                <div key={i}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {plain ? (
          <textarea
            ref={box}
            className="lv-plain lv-mded-in"
            defaultValue={text || ''}
            placeholder="Start writing"
            readOnly={status === 'saving'}
            aria-label="Text"
            spellCheck
            onInput={(e) => {
              fit(e.currentTarget, scroller.current);
              const b = measure();
              // Past the limit (a drop): taken back.
              if (b > max && /^insert/.test(e.nativeEvent.inputType || '')) {
                document.execCommand('undo');
                measure();
                tooLong();
              }
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                finish();
              }
            }}
          />
        ) : (
          <div
            ref={box}
            className="md lv-mded-in"
            contentEditable={status !== 'saving'}
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Document"
            spellCheck
            onInput={(e) => {
              const { inputType, data } = e.nativeEvent;
              later();
              if (inputType === 'insertText' && data === ' ') shorthand();
              if (inputType === 'insertText' && data === '/') openSlash();
              else if (slash) follow();
              const b = measure();
              // Past the limit (a drop): taken back.
              if (b > max && /^insert/.test(inputType || '')) {
                document.execCommand('undo');
                measure();
                tooLong();
              }
            }}
            onKeyUp={look}
            onMouseDown={(e) => {
              // A field of the inspector's (a picture's name) has its say first.
              if (side?.current?.contains(document.activeElement))
                document.activeElement.blur();
              // A picture clicked is picked, the caret just after it.
              const p = e.target.closest?.('.md-pic-in, .md-raw.md-img');
              if (p && box.current.contains(p)) {
                e.preventDefault();
                box.current.focus({ preventScroll: true });
                const r = document.createRange();
                r.setStartAfter(p);
                const sel = document.getSelection();
                sel.removeAllRanges();
                sel.addRange(r);
                pickPic(p);
                setSelRect(null);
                return;
              }
              if (picked) pickPic(null);
              pressing.current = true;
              setSelRect(null);
              setBlockMenu(null);
            }}
            onMouseUp={() => {
              pressing.current = false;
              look();
            }}
            onKeyDown={(e) => {
              const mod = e.metaKey || e.ctrlKey;
              const key = e.key.toLowerCase();
              // A picture picked: Backspace or Delete takes it out; other
              // keys go on after it.
              if (
                picked &&
                !mod &&
                !['Shift', 'Alt', 'Meta', 'Control', 'Escape'].includes(e.key)
              ) {
                if (
                  picked.el.isConnected &&
                  (e.key === 'Backspace' || e.key === 'Delete')
                ) {
                  e.preventDefault();
                  removePicture();
                  return;
                }
                pickPic(null);
              }
              // ⌘Z, ⌘⇧Z and ⌘Y: the editor's own undo and redo.
              if (
                mod &&
                !e.altKey &&
                (key === 'z' || (key === 'y' && !e.shiftKey))
              ) {
                e.preventDefault();
                e.stopPropagation();
                travel(key === 'z' && !e.shiftKey);
                return;
              }
              if (slash && slashItems.length) {
                // The "/" menu has the arrows, ↩ and Tab while it's open.
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const n = slashItems.length;
                  setSlash(
                    (s) =>
                      s && {
                        ...s,
                        active:
                          (s.active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n,
                      },
                  );
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  pickSlash(slashItems[slash.active]);
                  return;
                }
              }
              if (slash && e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setSlash(null);
                return;
              }
              // ⌘K is a link here, not the command menu.
              if (mod && key === 'k') {
                e.preventDefault();
                e.stopPropagation();
                startLink();
              } else if (mod && e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                finish();
              } else if (mod && !e.shiftKey && !e.altKey && key === 'e') {
                e.preventDefault();
                mark('code');
              } else if (mod && e.shiftKey && key === 'x') {
                e.preventDefault();
                mark('strike');
              } else if (mod && e.altKey && /^Digit[0-3]$/.test(e.code)) {
                // ⌘⌥0 text, ⌘⌥1–3 Title, Heading, Subheading.
                e.preventDefault();
                turnInto(e.code === 'Digit0' ? 'p' : 'h' + e.code.slice(-1));
              } else if (e.key === 'Tab') {
                // In a list, Tab and ⇧Tab move an item in and out.
                const sel = document.getSelection();
                if (elOf(sel?.anchorNode)?.closest('li')) {
                  e.preventDefault();
                  run(e.shiftKey ? 'outdent' : 'indent');
                }
              }
            }}
            onPaste={(e) => {
              // Pasted text keeps its structure (rich text, or Markdown typed
              // as text) and nothing else.
              e.preventDefault();
              const html = e.clipboardData.getData('text/html');
              const words = e.clipboardData
                .getData('text/plain')
                .replace(/\r/g, '');
              // A picture or a link to a node copied from a document comes
              // back as it was written.
              const kept = /\bdata-md=/.test(html);
              const md =
                (html &&
                  (richHtml(html) || kept) &&
                  domMarkdown(
                    new DOMParser().parseFromString(html, 'text/html').body,
                  )) ||
                words;
              if (!md) return;
              if (bytesRef.current + textBytes(md) > max) return tooLong();
              step(() => {
                if (!kept && !md.includes('\n') && !looksMarkdown(md))
                  document.execCommand('insertText', false, md);
                else
                  document.execCommand(
                    'insertHTML',
                    false,
                    docHtml(md, pic.current),
                  );
              });
              measure();
            }}
          />
        )}
        {handles && hover && !plain && (
          // Beside the block the pointer's next to; it keeps the focus in
          // the text.
          <div
            className="lv-mded-handle"
            style={{ top: hover.top }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <button
              type="button"
              aria-label="Add a block below"
              data-tip="Add a block below"
              onClick={() => blockAct('add', hover.el)}
            >
              <Icon name="plus" />
            </button>
            <button
              type="button"
              aria-label="Block options"
              data-tip="Turn into, duplicate, move or delete"
              aria-expanded={!!blockMenu}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setBlockMenu(
                  blockMenu
                    ? null
                    : {
                        el: hover.el,
                        rect: { left: r.left, top: r.top, bottom: r.bottom },
                      },
                );
              }}
            >
              <Icon name="grip" />
            </button>
          </div>
        )}
      </div>
      {status === 'long' && (
        <div className="lv-conflict">
          <span>It’s over {sizeWords(max)}. Shorten it to save.</span>
        </div>
      )}
      {status === 'conflict' && (
        <div className="lv-conflict">
          <span>This was changed elsewhere. Your text is kept.</span>
          <button
            type="button"
            onClick={async () => {
              setStatus('saving');
              done.current = true;
              if (await save(pending.current, null)) onDone();
              else {
                done.current = false;
                setStatus('conflict');
              }
            }}
          >
            Keep mine
          </button>
          <button
            type="button"
            onClick={() => {
              done.current = true;
              onDone();
            }}
          >
            Use theirs
          </button>
        </div>
      )}
      {slash && slashItems.length > 0 && (
        <Pop rect={slash.rect} className="lv-mded-slash" label="Blocks">
          <div className="lv-mded-pop-h">
            {slash.query ? `Blocks for “${slash.query}”` : 'Blocks'}
          </div>
          <StyleList
            items={slashItems}
            active={slash.active}
            onHover={(i) => setSlash((s) => s && { ...s, active: i })}
            onPick={pickSlash}
          />
        </Pop>
      )}
      {!bar && selRect && !linking && !slash && (
        <Pop rect={selRect} above className="lv-mded-sel" label="Format">
          <div className="lv-mded-sel-row" role="toolbar" aria-label="Format">
            <button
              type="button"
              className="lv-mded-turn"
              aria-expanded={turning}
              onClick={() => setTurning((t) => !t)}
            >
              {STYLE_LABEL[style]}
              <Icon name="chev-d" />
            </button>
            <span className="lv-mded-sep" />
            {btn('b', 'bold', 'Bold · ⌘B', state.bold, () => mark('bold'))}
            {btn('i', 'italic', 'Italic · ⌘I', state.italic, () =>
              mark('italic'),
            )}
            {btn('s', 'strike', 'Strikethrough · ⌘⇧X', state.strike, () =>
              mark('strike'),
            )}
            {btn('c', 'code', 'Code · ⌘E', state.code, () => mark('code'))}
            <span className="lv-mded-sep" />
            {btn('a', 'link', 'Link · ⌘K', state.link, startLink)}
          </div>
          {turning && (
            <StyleList
              items={BLOCK_STYLES}
              current={style}
              onPick={(s) => {
                setTurning(false);
                turnInto(s.id);
              }}
            />
          )}
        </Pop>
      )}
      {!bar && linking && (
        <Pop
          rect={linking.rect || caretRect()}
          className="lv-mded-linkpop"
          label="Link"
        >
          {linkForm}
        </Pop>
      )}
      {blockMenu && (
        <Pop rect={blockMenu.rect} className="lv-mded-blockmenu" label="Block">
          <div className="lv-mded-pop-h">Turn into</div>
          <StyleList
            items={BLOCK_STYLES}
            current={blockStyle(blockMenu.el)}
            onPick={(s) => blockAct(s.id, blockMenu.el)}
          />
          <div className="lv-mded-pop-sep" />
          <div className="lv-mded-list">
            {[
              ['duplicate', 'dup', 'Duplicate'],
              [
                'up',
                'arrow-u',
                'Move up',
                !blockMenu.el.previousElementSibling,
              ],
              [
                'down',
                'arrow-d',
                'Move down',
                !blockMenu.el.nextElementSibling,
              ],
              ['delete', 'trash', 'Delete'],
            ].map(([id, icon, label, off]) => (
              <button
                key={id}
                type="button"
                className="lv-mded-opt"
                disabled={off}
                onClick={() => blockAct(id, blockMenu.el)}
              >
                <span className="lv-mded-opt-ic">
                  <Icon name={icon} />
                </span>
                <span className="lv-mded-opt-t">{label}</span>
              </button>
            ))}
          </div>
        </Pop>
      )}
    </div>
  );
}

/** The style a top-level block is (BLOCK_STYLES). */
function blockStyle(el) {
  const tag = el?.nodeName;
  if (tag === 'UL') return 'ul';
  if (tag === 'OL') return 'ol';
  if (tag === 'PRE') return 'code';
  if (tag === 'BLOCKQUOTE') return 'quote';
  if (/^H[1-3]$/.test(tag || '')) return tag.toLowerCase();
  return 'p';
}
