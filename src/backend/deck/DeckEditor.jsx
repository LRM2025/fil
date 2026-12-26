import { showUrl } from '../svg.js';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { Icon, useUI } from '../ui.jsx';
import { money } from '../../data/money.js';
import * as D from '../decks.js';
import {
  SlideView,
  SlideThumb,
  useDeckPics,
  textCss,
  boxCss,
} from './SlideView.jsx';
import { Present } from './Present.jsx';
import {
  PresenterView,
  closePresenterWindow,
  openPresenterWindow,
  useTwoScreens,
} from './PresenterView.jsx';
import {
  attachPresenter,
  closeShow,
  openShow,
  presenterHere,
  rescueSlides,
  swapShow,
} from './show.js';
import {
  presenterBox,
  presenterPrefs,
  presenterScreens,
  roomSeesShare,
  savePresenterPrefs,
  twoScreens,
} from './presenter.js';
import { Inspector, FRAME_MENU } from './Inspector.jsx';
import { CellEditor } from './CellEditor.jsx';
import { TemplateGallery } from './TemplateGallery.jsx';
import { ImagePicker } from '../design/ImagePicker.jsx';
import { useFloatBarOn } from '../design/BarFrame.jsx';
import DeckFloatBar from './DeckFloatBar.jsx';
import DeckAgent, { useDeckAgent } from './DeckAgent.jsx';
import { applyDeckOps } from '../deckEdits.js';
import GeneratePop from './GeneratePop.jsx';
import { makeBox, MAKE_NOUN } from './deckMake.js';
import { MissingFonts } from '../design/FontPicker.jsx';
import { useMissingFonts } from '../localFonts.js';
import { downloadFonts, isWorkspaceFont } from '../workspaceFonts.js';
import { templateSlides } from '../deckTemplates.js';
import '../design/design.css';

/* A deck in its full view, edited as in Figma Slides and Keynote: the
   slides down the left (dragged to reorder, right-clicked for more) or
   all of them in a grid (G), the slide on the stage (things picked,
   dragged with guides, resized, turned, text typed in place; the tools
   under it draw new ones, and add tables, charts, pictures and browsers
   (a web page live on the slide); a table's
   cells are typed in where they stand), presenter notes under it, and the
   inspector on
   the right: Format, Animate (the slide's transition, each thing's build)
   and Agent (on the slide shown, or the whole deck). Templates adds a template's slides. Present plays it, or with
   presenter view (notes, the next slide and a timer in a window of their
   own); Export
   makes a PowerPoint (which Keynote opens) or a PDF. Every change is one
   undo step and saves by itself. */

const STAGE_PAD = 36;
// Room under the slide for the tools.
const TOOLS_H = 52;
const SNAP = 7; // px on screen
const NUDGE = 1;
let clip = null; // elements copied, between slides and decks

const isMac =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

/* The tools under the stage, as Figma's: one picked draws its kind with a
   drag (or a click, at its own size), then Move comes back. */
const TOOLS = [
  { v: 'select', icon: 'pointer', tip: 'Move', key: 'V' },
  { v: 'text', icon: 'type', tip: 'Text', key: 'T' },
  { v: 'rect', icon: 'square', tip: 'Rectangle', key: 'R' },
  { v: 'ellipse', icon: 'circle', tip: 'Ellipse', key: 'O' },
  { v: 'line', icon: 'line', tip: 'Line', key: 'L' },
  { v: 'arrow', icon: 'arrow-r', tip: 'Arrow', key: '⇧L' },
];
// What each kind of shape starts as, at its own size.
const SHAPE_KINDS = {
  rect: { shape: 'rect', w: 480, h: 320, fill: 'accent' },
  round: {
    shape: 'rect',
    w: 480,
    h: 320,
    fill: 'card',
    stroke: 'line',
    sw: 2,
    radius: 32,
  },
  ellipse: { shape: 'ellipse', w: 360, h: 360, fill: 'accent' },
  triangle: { shape: 'triangle', w: 360, h: 320, fill: 'accent' },
  half: { shape: 'half', w: 640, h: 320, fill: 'accent' },
  line: { shape: 'line', w: 600, h: 24, stroke: 'ink', sw: 4, fill: null },
  arrow: { shape: 'arrow', w: 600, h: 48, stroke: 'ink', sw: 4, fill: null },
  dots: { shape: 'dots', w: 800, h: 20, fill: 'ink', rows: 1, cols: 24 },
  rules: {
    shape: 'rules',
    w: 800,
    h: 120,
    stroke: 'line',
    sw: 2,
    rows: 4,
    fill: null,
  },
};
const TOOL_KEYS = {
  v: 'select',
  t: 'text',
  r: 'rect',
  o: 'ellipse',
  l: 'line',
};

/* ---------- text in place ---------- */

const escHtml = (s) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
/** A text element's words as its editor's HTML: a block a line. */
function textHtml(text) {
  return String(text ?? '')
    .split('\n')
    .map((line) => {
      const runs = D.parseRuns(line);
      const inner = runs
        .map((r) => {
          let h = escHtml(r.t);
          if (r.a) h = `<span class="a">${h}</span>`;
          if (r.i) h = `<i>${h}</i>`;
          if (r.b) h = `<b>${h}</b>`;
          return h;
        })
        .join('');
      return `<div>${inner || '<br>'}</div>`;
    })
    .join('');
}
const weightOf = (n) => {
  const w = n.style?.fontWeight;
  if (!w) return null;
  return w === 'bold' || +w >= 600
    ? true
    : w === 'normal' || +w < 600
      ? false
      : null;
};
/** The text an editor holds, marked as decks.js reads it. */
export function editorText(root) {
  const lines = [];
  let cur = null;
  const newLine = () => {
    cur = [];
    lines.push(cur);
  };
  const walk = (n, st) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) {
        const t = c.data.replace(/[​\n\r]/g, '');
        if (!cur) newLine();
        if (t) cur.push({ t, ...st });
      } else if (c.nodeType === 1) {
        const tag = c.tagName;
        if (tag === 'BR') {
          if (!cur) newLine();
          cur = null;
          continue;
        }
        const s = { ...st };
        if (tag === 'B' || tag === 'STRONG') s.b = true;
        const w = weightOf(c);
        if (w != null) s.b = w;
        if (tag === 'I' || tag === 'EM' || c.style?.fontStyle === 'italic')
          s.i = true;
        if (c.style?.fontStyle === 'normal') s.i = false;
        if (c.classList?.contains('a')) s.a = true;
        if (tag === 'DIV' || tag === 'P' || tag === 'LI') {
          cur = null;
          newLine();
          walk(c, s);
          cur = null;
        } else walk(c, s);
      }
    }
  };
  walk(root, { b: false, i: false, a: false });
  if (!lines.length) return '';
  return lines.map((l) => D.runsText(l)).join('\n');
}
/** Wraps the selection in `root` in the accent, or takes it out of it. */
function toggleAccent(root) {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) return;
  const r = s.getRangeAt(0);
  if (!root.contains(r.commonAncestorContainer)) return;
  const inA = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest('.a');
  const a = inA(r.startContainer);
  if (a && a === inA(r.endContainer) && root.contains(a)) {
    a.replaceWith(...a.childNodes);
    return;
  }
  const span = document.createElement('span');
  span.className = 'a';
  span.append(r.extractContents());
  for (const x of span.querySelectorAll('.a')) x.replaceWith(...x.childNodes);
  r.insertNode(span);
  s.removeAllRanges();
  const nr = document.createRange();
  nr.selectNodeContents(span);
  s.addRange(nr);
}

/** Text element `el` being typed in, in place, as it shows. `caret`: a
    point to put the caret at (a double-click), else all of it selected.
    `onDone(text, height)`, text null when let go unchanged. */
function TextEditor({ el, deck, caret, onDone, cmd, onReady, onTyped }) {
  const ref = useRef(null);
  const done = useRef(false);
  // What it opened with: a version saved elsewhere meanwhile changes `el`,
  // and letting go untouched mustn't put the old words back.
  const opened = useRef(el.text);
  const [draft, setDraft] = useState(el.text);
  const s = D.fittedTextStyle({ ...el, text: draft }, deck);
  useLayoutEffect(() => {
    const n = ref.current;
    n.innerHTML = textHtml(el.text);
    const start = editorText(n);
    opened.current = start;
    n.focus({ preventScroll: true });
    const sel = getSelection();
    let r = null;
    if (caret && document.caretRangeFromPoint)
      r = document.caretRangeFromPoint(caret.x, caret.y);
    if (!r || !n.contains(r.startContainer)) {
      r = document.createRange();
      r.selectNodeContents(n);
    }
    sel.removeAllRanges();
    sel.addRange(r);
    cmd.current = {
      bold: () => document.execCommand('bold'),
      italic: () => document.execCommand('italic'),
      accent: () => toggleAccent(n),
    };
    // The inspector's Selected words show as soon as typing starts.
    onReady?.();
    return () => {
      cmd.current = null;
      // Put away without letting go first (another slide picked, the full
      // view closed): what was typed is kept all the same.
      if (!done.current && editorText(n) !== start) last.current(n);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = (n = ref.current) => {
    if (done.current) return;
    done.current = true;
    const text = editorText(n);
    // Designed boxes reserve their space; free text can grow as before.
    const h = el.style?.fit
      ? el.h
      : n.parentElement
        ? n.parentElement.scrollHeight
        : el.h;
    onDone(
      text === opened.current || text === el.text ? null : text,
      Math.ceil(h),
    );
  };
  const last = useRef(finish);
  last.current = finish;
  return (
    <div
      className={'dk-te-box v-' + s.valign}
      style={{
        ...boxCss(el),
        height: el.style?.fit ? el.h : 'auto',
        minHeight: el.h,
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        ref={ref}
        className={'dk-te' + (s.list ? ' li-' + s.list : '')}
        contentEditable
        suppressContentEditableWarning
        spellCheck
        role="textbox"
        aria-multiline="true"
        aria-label="Text"
        style={textCss(s, deck)}
        onInput={(e) => {
          if (el.style?.fit) setDraft(editorText(e.currentTarget));
          onTyped?.(editorText(e.currentTarget));
        }}
        onBlur={() => finish()}
        onKeyDown={(e) => {
          const mod = e.metaKey || e.ctrlKey;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            ref.current.blur();
          } else if (mod && e.key.toLowerCase() === 'b') {
            e.preventDefault();
            document.execCommand('bold');
          } else if (mod && e.key.toLowerCase() === 'i') {
            e.preventDefault();
            document.execCommand('italic');
          } else if (mod && e.shiftKey && e.key.toLowerCase() === 'h') {
            e.preventDefault();
            toggleAccent(ref.current);
          }
          e.stopPropagation();
        }}
        onPaste={(e) => {
          e.preventDefault();
          const t = e.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, t.replace(/\r\n?/g, '\n'));
        }}
      />
    </div>
  );
}

/* ---------- geometry ---------- */

const NO_ROWS = [];
// What a picked element is called (the floating bar's label).
const EL_NAMES = {
  text: 'Text',
  shape: 'Shape',
  image: 'Picture',
  table: 'Table',
  chart: 'Chart',
  video: 'Video',
  page: 'Page',
  model: '3D model',
  browser: 'Browser',
};
const HANDLES = [
  ['nw', -1, -1],
  ['n', 0, -1],
  ['ne', 1, -1],
  ['e', 1, 0],
  ['se', 1, 1],
  ['s', 0, 1],
  ['sw', -1, 1],
  ['w', -1, 0],
];
const rot = (x, y, deg) => {
  const r = (deg * Math.PI) / 180;
  return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
};
const boundsOf = (els) => {
  if (!els.length) return null;
  const x = Math.min(...els.map((e) => e.x)),
    y = Math.min(...els.map((e) => e.y));
  return {
    x,
    y,
    w: Math.max(...els.map((e) => e.x + e.w)) - x,
    h: Math.max(...els.map((e) => e.y + e.h)) - y,
  };
};
/** The nearest guide within `t` for box `b` among `xs`/`ys`: the move
    that snaps it, and the lines to show. */
function snapBox(b, xs, ys, t) {
  let best = { dx: 0, dy: 0, gx: null, gy: null };
  let mx = t,
    my = t;
  for (const bx of [b.x, b.x + b.w / 2, b.x + b.w])
    for (const x of xs)
      if (Math.abs(x - bx) < mx) {
        mx = Math.abs(x - bx);
        best = { ...best, dx: x - bx, gx: x };
      }
  for (const by of [b.y, b.y + b.h / 2, b.y + b.h])
    for (const y of ys)
      if (Math.abs(y - by) < my) {
        my = Math.abs(y - by);
        best = { ...best, dy: y - by, gy: y };
      }
  return best;
}

/* ---------- the editor ---------- */

export default function DeckEditor({ asset, doc, bridge }) {
  const { deck, set } = doc;
  const editable = !!bridge?.save;
  const { toast, openMenu, closeMenu, openPanel, closePanel } = useUI();
  // The library's rows, for a video's, page's or 3D model's links.
  const lib = bridge?.library?.() || NO_ROWS;
  const rowOf = useMemo(() => {
    const by = new Map(lib.map((a) => [a.id, a]));
    return (id) => by.get(id) || null;
  }, [lib]);
  const signed = useDeckPics(deck, asset.workspace_id, rowOf);
  // Pictures just added show from the file itself until their links come.
  const [fresh, setFresh] = useState(() => new Map());
  const pic = useCallback(
    (src, part) => (part ? signed(src, part) : fresh.get(src) || signed(src)),
    [fresh, signed],
  );
  const [curId, setCurId] = useState(() => deck.slides[0]?.id || null);
  const slide =
    deck.slides.find((s) => s.id === curId) || deck.slides[0] || null;
  const index = slide ? deck.slides.indexOf(slide) : -1;
  const [sel, setSel] = useState([]);
  // Text being typed in: { id, caret }, or a table's cell, { id, cell: [row, column] }.
  const [editing, setEditing] = useState(null);
  // The table cell typed in last, which the inspector's rows and columns
  // are added round: { id, r, c }.
  const [cellAt, setCellAt] = useState(null);
  // The canvas's chat, asked from here (DeckAgent.jsx), when the deck is on
  // a canvas: its tab is where the editor opens.
  const ag = bridge?.agent?.(asset) || null;
  const [tab, setTab] = useState(() => (ag ? 'agent' : 'format'));
  const [playing, setPlaying] = useState(null);
  // A show's places (show.js openShow), and presenter view, while it's
  // on: the screens the browser gave ({ screen, you }: the slides' and the
  // presenter's), its window, where the show is, whether Swap screens has
  // turned them round, and whether it's over the slides in this window
  // (the bar's Presenter, on one screen).
  const [audience, setAudience] = useState(null);
  const [pwin, setPwin] = useState(null);
  const [showAt, setShowAt] = useState(null);
  const showCtl = useRef(null);
  const showRef = useRef(null);
  const [swapped, setSwapped] = useState(false);
  const [pvHere, setPvHere] = useState(false);
  // Whether leaving full screen keeps the show on: once it's been in Fil's
  // window by choice (In window, or started there), Esc in full screen
  // goes back to the window instead of ending it.
  const [stay, setStay] = useState(false);
  const two = useTwoScreens(playing != null);
  // A screen or window the presenter shares into the room's view, from
  // presenter view ({ stream, shown, label, whole }), and whether they're
  // out of presenter view (in the app they're showing), when a whole
  // screen shows the room.
  const [share, setShare] = useState(null);
  const [pvAway, setPvAway] = useState(false);
  const [preview, setPreview] = useState(null);
  const [ghost, setGhost] = useState(null);
  const [guides, setGuides] = useState(null);
  const [hover, setHover] = useState(null);
  const [marquee, setMarquee] = useState(null);
  const [notesOpen, setNotesOpen] = useState(true);
  // Single slide or grid view, as Figma Slides' toggle.
  const [view, setView] = useState('slide');
  const [tool, setTool] = useState('select');
  const [drawing, setDrawing] = useState(null);
  const [gallery, setGallery] = useState(false);
  // The picture picker, open: { into } (choosePicture).
  const [picker, setPicker] = useState(null);
  // Generate, open: { at, el } (generateFor).
  const [gen, setGen] = useState(null);
  // What the canvas can make for a slide (WorkspaceCanvas.jsx deckMakers).
  const makers = editable ? bridge?.make?.() || null : null;
  // Options by the selection on the stage, as in Design (View › Options by
  // the selection, or the bar's own ⋯).
  const [fbarOn, showFbar] = useFloatBarOn();
  // ⌘K: the link of what's picked, on the floating bar, else in Format.
  const [linkAsk, setLinkAsk] = useState(false);
  const [linkFocus, setLinkFocus] = useState(false);
  // Slides picked in the grid, the current one among them.
  const [picked, setPicked] = useState([]);
  const gridRef = useRef(null);
  const [gridW, setGridW] = useState(0);
  const area = useRef('stage');
  const boxRef = useRef(null);
  const stageRef = useRef(null);
  const listRef = useRef(null);
  const textCmd = useRef(null);
  const [, cmdReady] = useState(0);
  const fileIn = useRef(null);
  const live = useRef({});
  const [box, setBox] = useState({ w: 0, h: 0 });

  // The slide shown, with a drag in progress drawn on it.
  const shown = ghost && slide && ghost.id === slide.id ? ghost : slide;
  const selected = shown ? shown.els.filter((e) => sel.includes(e.id)) : [];
  live.current = {
    deck,
    slide,
    sel,
    editing,
    index,
    shown,
    view,
    picked,
    tool,
    gridW,
    gallery,
    picker,
    cellAt,
  };

  // A slide gone (undone, deleted elsewhere): the nearest one.
  useEffect(() => {
    if (!slide && deck.slides.length) setCurId(deck.slides[0].id);
    else if (slide && slide.id !== curId) setCurId(slide.id);
  }, [slide, curId, deck.slides]);
  // What's picked keeps to what's on the slide (following, it may be on its way).
  useEffect(() => {
    if (!slide) return;
    const ids = new Set(slide.els.map((e) => e.id));
    if (sel.some((id) => !ids.has(id)))
      setSel((s) => s.filter((id) => ids.has(id)));
    if (editing && !ids.has(editing.id)) setEditing(null);
  }, [slide]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const fit = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const under = editable ? TOOLS_H : 0;
  const width = Math.max(
    160,
    Math.floor(
      Math.min(
        box.w - STAGE_PAD * 2,
        ((box.h - STAGE_PAD * 2 - under) * D.DECK_W) / D.DECK_H,
      ),
    ),
  );
  const k = width / D.DECK_W;
  // Where the slide sits in the stage's box, for the floating bar.
  const [stageAt, setStageAt] = useState(null);
  useLayoutEffect(() => {
    const st = stageRef.current?.getBoundingClientRect();
    const b = boxRef.current?.getBoundingClientRect();
    const at = st && b ? { x: st.left - b.left, y: st.top - b.top } : null;
    setStageAt((was) =>
      (was && at && was.x === at.x && was.y === at.y) || was === at ? was : at,
    );
  });

  /* ---------- changes ---------- */

  const change = useCallback(
    (fn, note, group) =>
      set((d) => D.editSlide(d, live.current.slide.id, fn), note, group),
    [set],
  );
  // Fonts the deck uses that this computer doesn't have.
  const missingFonts = useMissingFonts(D.fontsOf(deck).map((f) => f.name));
  const patchEls = useCallback(
    (ids, fn, note, group) => {
      const sid = live.current.slide?.id;
      if (!sid) return;
      set(
        (d) =>
          D.editEls(d, sid, ids, (e) =>
            typeof fn === 'function' ? fn(e) : { ...e, ...fn },
          ),
        note,
        group,
      );
    },
    [set],
  );
  const goSlide = (id) => {
    setCurId(id);
    setSel([]);
    setEditing(null);
  };

  /* ---------- the agent ---------- */

  // Each agent change's deck as it made it, by its step: its Undo is
  // offered while nothing has changed since.
  const agentSteps = useRef(new Map());
  /** The deck as it is now and pictures of its slides (the one shown, or
      slide `at`, or `slides` a check is about) in a new folder a message
      brings (server/deckChat.js): { folder, slide, slides, picked, scope },
      `slides` the ones pictured, `scope` what the request is about (the
      Agent tab's, unless given). The deck goes as compact JSON: the server
      reads it as it reads any, and a long deck is half the bytes. */
  async function snapshot(
    check = 0,
    { slides = [], at = null, scope = null } = {},
  ) {
    const { slide: shownNow, sel: S, agentWhole: whole } = live.current;
    const d = doc.now?.() || live.current.deck;
    if (!ag?.put || !d) throw new Error('The slides aren’t open.');
    const s = (at && d.slides.find((x) => x.id === at)) || shownNow;
    const folder = crypto.randomUUID();
    const ids = (
      check ? slides.filter((id) => d.slides.some((x) => x.id === id)) : [s?.id]
    )
      .filter(Boolean)
      .slice(0, 3);
    const sends = [
      ag.put(
        new Blob([JSON.stringify(d)], { type: 'text/plain' }),
        'deck.json',
        folder,
      ),
    ];
    const { slideCanvas } = await import('./exportDeck.js');
    for (const [i, id] of ids.entries()) {
      const c = await slideCanvas(
        d,
        d.slides.find((x) => x.id === id),
        pic,
        { scale: 0.5 },
      ).catch(() => null);
      const blob =
        c && (await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82)));
      if (blob)
        sends.push(
          ag.put(blob, ['slide.jpg', 'slide2.jpg', 'slide3.jpg'][i], folder),
        );
    }
    await Promise.all(sends);
    return {
      folder,
      slide: ids[0] || s?.id || null,
      slides: ids,
      picked: check || s !== shownNow ? [] : S,
      scope: scope || (whole ? 'deck' : 'slide'),
    };
  }
  /** The deck as Sonnet reads it for ideas: its words, design and the
      slide shown (a base64 JPEG). */
  async function look() {
    const { deck: d, slide: s, index: i } = live.current;
    const { slideCanvas } = await import('./exportDeck.js');
    const c = s
      ? await slideCanvas(d, s, pic, { scale: 0.4 }).catch(() => null)
      : null;
    const image = c ? c.toDataURL('image/jpeg', 0.8).split(',')[1] : null;
    return {
      name: d.title,
      outline: D.deckOutline(d).slice(0, 40000),
      theme: D.themeOf(d).name,
      slide: i + 1,
      ...(image ? { image } : {}),
    };
  }
  /** A reply's changes made, as one step to undo; its previous change
      taken back first when it asks. */
  function makeAgentEdit(e, m, prevStep) {
    if (e.undo && prevStep && agentSteps.current.get(prevStep) === doc.now())
      doc.undo();
    let made = { count: 0, notes: [], go: null };
    let before = new Map();
    const words = String(e.summary || m.text || 'changes')
      .replace(/\s+/g, ' ')
      .trim();
    set(
      (cur) => {
        before = new Map(cur.slides.map((x) => [x.id, x]));
        made = applyDeckOps(cur, e.ops);
        return made.count ? made.deck : cur;
      },
      `Agent: ${words.length > 60 ? words.slice(0, 59) + '…' : words}`,
    );
    if (!made.count) return { count: 0, notes: made.notes };
    const step = crypto.randomUUID();
    agentSteps.current.set(step, made.deck);
    if (made.go) goSlide(made.go);
    // The slides it changed or added, for a check.
    const touched = made.deck.slides
      .filter((x) => before.get(x.id) !== x)
      .map((x) => x.id);
    return { count: made.count, notes: made.notes, step, touched };
  }
  const agent = useDeckAgent({
    a: ag,
    snapshot,
    look,
    make: makeAgentEdit,
    toast,
    paused: !editable,
  });
  // What the agent's asked about: the slide shown (what's picked there),
  // or the whole deck, as the chip over its box says.
  const [agentWhole, setAgentWhole] = useState(false);
  live.current.agentWhole = agentWhole;

  const addEl = (e, note = 'Added to a slide') => {
    const taken = D.idsOf(deck);
    const el = D.readEl({ ...e, id: D.newId('e', taken) });
    change((s) => ({ ...s, els: [...s.els, el] }), note);
    setSel([el.id]);
    area.current = 'stage';
    return el;
  };
  const addSlide = (layout, after = index) => {
    const taken = D.idsOf(deck);
    const s = D.makeSlide(deck, layout, null, taken);
    set(
      (d) => ({
        ...d,
        slides: [
          ...d.slides.slice(0, after + 1),
          s,
          ...d.slides.slice(after + 1),
        ],
      }),
      'Added a slide',
    );
    goSlide(s.id);
    area.current = 'list';
  };
  const dupSlide = (id = slide?.id) => {
    const [s, i] = D.slideAt(deck, id);
    if (!s) return;
    // As in Keynote, the copy's things keep their ids, so Magic Move
    // carries them from one to the next.
    const taken = D.idsOf(deck);
    const c = D.copySlide(s, taken, true);
    set(
      (d) => ({
        ...d,
        slides: [...d.slides.slice(0, i + 1), c, ...d.slides.slice(i + 1)],
      }),
      'Duplicated a slide',
    );
    goSlide(c.id);
  };
  const delSlide = (id = slide?.id) => {
    const [s, i] = D.slideAt(deck, id);
    if (!s) return;
    if (deck.slides.length === 1)
      return toast('A deck keeps at least one slide.', { quiet: true });
    set(
      (d) => ({ ...d, slides: d.slides.filter((x) => x.id !== id) }),
      'Deleted a slide',
    );
    const next = deck.slides[i + 1] || deck.slides[i - 1];
    goSlide(next.id);
  };
  /** Slides `ids` deleted at once (the grid's picked), one kept at least. */
  const delSlides = (ids) => {
    if (ids.length <= 1) return delSlide(ids[0]);
    if (ids.length >= deck.slides.length)
      return toast('A deck keeps at least one slide.', { quiet: true });
    const first = deck.slides.findIndex((x) => ids.includes(x.id));
    const rest = deck.slides.filter((x) => !ids.includes(x.id));
    set(
      (d) => ({ ...d, slides: d.slides.filter((x) => !ids.includes(x.id)) }),
      `Deleted ${ids.length} slides`,
    );
    const next = rest[Math.min(first, rest.length - 1)];
    goSlide(next.id);
    setPicked([next.id]);
  };
  /** Slides `ids` duplicated, each copy after the last of them. */
  const dupSlides = (ids) => {
    if (ids.length <= 1) return dupSlide(ids[0]);
    const taken = D.idsOf(deck);
    const copies = deck.slides
      .filter((x) => ids.includes(x.id))
      .map((x) => D.copySlide(x, taken, true));
    const last = Math.max(...ids.map((id) => D.slideAt(deck, id)[1]));
    set(
      (d) => ({
        ...d,
        slides: [
          ...d.slides.slice(0, last + 1),
          ...copies,
          ...d.slides.slice(last + 1),
        ],
      }),
      `Duplicated ${ids.length} slides`,
    );
    goSlide(copies[0].id);
    setPicked(copies.map((c) => c.id));
  };
  /** Slides `ids` moved together to before the slide at `to`. */
  const moveSlides = (ids, to) => {
    const moving = deck.slides.filter((x) => ids.includes(x.id));
    if (!moving.length) return;
    const before = deck.slides
      .slice(0, to)
      .filter((x) => !ids.includes(x.id)).length;
    const list = deck.slides.filter((x) => !ids.includes(x.id));
    list.splice(before, 0, ...moving);
    if (list.every((x, i) => x === deck.slides[i])) return;
    set(
      (d) => ({
        ...d,
        slides: list.map((x) => d.slides.find((y) => y.id === x.id) || x),
      }),
      moving.length > 1 ? `Moved ${moving.length} slides` : 'Moved a slide',
    );
  };
  /** Template `template`'s slides (or its slide at `at`) after this one, in
      the deck's theme. */
  const addFromTemplate = ({ template, slide: at }) => {
    const taken = D.idsOf(deck);
    let slides = templateSlides(template, deck, taken);
    if (at != null) slides = slides.slice(at, at + 1);
    if (!slides.length) return;
    set(
      (d) => ({
        ...d,
        slides: [
          ...d.slides.slice(0, index + 1),
          ...slides,
          ...d.slides.slice(index + 1),
        ],
      }),
      slides.length > 1 ? `Added ${slides.length} slides` : 'Added a slide',
    );
    setGallery(false);
    goSlide(slides[0].id);
    setPicked(slides.map((x) => x.id));
    toast(
      slides.length > 1 ? `Added ${slides.length} slides` : 'Added a slide',
      { quiet: true },
    );
  };
  const moveSlide = (id, to) => {
    const [s, i] = D.slideAt(deck, id);
    if (!s || to === i || to === i + 1) return;
    set((d) => {
      const list = d.slides.filter((x) => x.id !== id);
      list.splice(to > i ? to - 1 : to, 0, s);
      return { ...d, slides: list };
    }, 'Moved a slide');
  };
  const removeSel = () => {
    if (!sel.length) return;
    const ids = sel;
    change(
      (s) => ({ ...s, els: s.els.filter((e) => !ids.includes(e.id)) }),
      ids.length > 1 ? `Deleted ${ids.length} things` : 'Deleted from a slide',
    );
    setSel([]);
  };
  const dupSel = (dx = 24, dy = 24) => {
    if (!selected.length) return;
    const taken = D.idsOf(deck);
    const copies = selected.map((e) => ({
      ...structuredClone(e),
      id: D.newId('e', taken),
      x: e.x + dx,
      y: e.y + dy,
    }));
    change((s) => ({ ...s, els: [...s.els, ...copies] }), 'Duplicated');
    setSel(copies.map((e) => e.id));
  };
  const copySel = (cut = false) => {
    if (!selected.length) return false;
    clip = structuredClone(selected);
    if (cut) removeSel();
    return true;
  };
  const paste = () => {
    if (!clip?.length || !slide) return false;
    const taken = D.idsOf(deck);
    const onSlide = new Set(slide.els.map((e) => e.id));
    // On the slide it came from, a step aside; elsewhere, where it was.
    const off = clip.some((e) => onSlide.has(e.id)) ? 24 : 0;
    const copies = clip.map((e) => ({
      ...structuredClone(e),
      id: D.newId('e', taken),
      x: e.x + off,
      y: e.y + off,
    }));
    change((s) => ({ ...s, els: [...s.els, ...copies] }), 'Pasted');
    setSel(copies.map((e) => e.id));
    return true;
  };
  const order = (how) => {
    if (!sel.length) return;
    change((s) => {
      const picked = s.els.filter((e) => sel.includes(e.id));
      const rest = s.els.filter((e) => !sel.includes(e.id));
      if (how === 'front') return { ...s, els: [...rest, ...picked] };
      if (how === 'back') return { ...s, els: [...picked, ...rest] };
      const els = [...s.els];
      const ids = how === 'forward' ? [...sel].reverse() : sel;
      for (const id of ids) {
        const i = els.findIndex((e) => e.id === id);
        const j = how === 'forward' ? i + 1 : i - 1;
        if (j < 0 || j >= els.length || sel.includes(els[j].id)) continue;
        [els[i], els[j]] = [els[j], els[i]];
      }
      return { ...s, els };
    }, 'Changed the order');
  };
  const alignSel = (how) => {
    if (!selected.length) return;
    // One thing lines up with the slide; several with each other.
    const b =
      selected.length > 1
        ? boundsOf(selected)
        : { x: 0, y: 0, w: D.DECK_W, h: D.DECK_H };
    const to = (e) =>
      ({
        left: { x: b.x },
        center: { x: Math.round(b.x + (b.w - e.w) / 2) },
        right: { x: b.x + b.w - e.w },
        top: { y: b.y },
        middle: { y: Math.round(b.y + (b.h - e.h) / 2) },
        bottom: { y: b.y + b.h - e.h },
      })[how];
    patchEls(sel, (e) => ({ ...e, ...to(e) }), 'Aligned');
  };

  /* ---------- pictures ---------- */

  const upload = async (files, into = null) => {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    if (!list.length) return;
    if (!bridge?.upload)
      return toast('Pictures can’t be added here.', { bad: true });
    toast(
      list.length > 1
        ? `Adding ${list.length} pictures…`
        : 'Adding the picture…',
      { quiet: true },
    );
    let added = [];
    try {
      added = (await bridge.upload(list)) || [];
    } catch {
      return toast('That picture couldn’t be added.', { bad: true });
    }
    const srcs = added.map((a, i) => {
      const src = `facet:asset/${a.id}`;
      showUrl(list[i]).then((url) => setFresh((m) => new Map(m).set(src, url)));
      return src;
    });
    if (!srcs.length) return;
    placePictures(srcs, into, list);
  };
  const placePictures = async (srcs, into, files = [], links = []) => {
    // The slide's own background (Format › Background › Picture).
    if (into === '#bg')
      return change(
        (s) => ({ ...s, bg: { ...s.bg, image: srcs[0] } }),
        'Set a background picture',
      );
    if (into) return patchEls([into], { src: srcs[0] }, 'Replaced a picture');
    // Each picture at its own shape, as big as fits a little inside the
    // slide.
    const shapes = await Promise.all(
      srcs.map(
        (src, i) =>
          new Promise((ok) => {
            const img = new Image();
            img.onload = () => ok(img.naturalWidth / img.naturalHeight || 1.5);
            img.onerror = () => ok(1.5);
            img.src = files[i]
              ? URL.createObjectURL(files[i])
              : links[i] || pic(src) || '';
          }),
      ),
    );
    const taken = D.idsOf(deck);
    const els = srcs.map((src, i) => {
      const r = shapes[i];
      let w = 1100,
        h = w / r;
      if (h > 760) ((h = 760), (w = h * r));
      return D.readEl({
        id: D.newId('e', taken),
        type: 'image',
        src,
        x: (D.DECK_W - w) / 2 + i * 40,
        y: (D.DECK_H - h) / 2 + i * 40,
        w,
        h,
        fit: 'cover',
      });
    });
    change(
      (s) => ({ ...s, els: [...s.els, ...els] }),
      els.length > 1 ? 'Added pictures' : 'Added a picture',
    );
    setSel(els.map((e) => e.id));
  };
  /** A picture for the slide, as Design picks one: from the library, the
      computer (into the library) or a link, in the picker
      (design/ImagePicker.jsx). `into` an element's id to replace its
      picture, '#bg' the slide's background, else a new one. */
  const choosePicture = (_anchor, into = null) => setPicker({ into });
  const pickedPicture = (src, a) => {
    const into = picker?.into || null;
    setPicker(null);
    const link = a ? a.url || a.png || a.thumb : src;
    if (a && link) setFresh((m) => new Map(m).set(src, link));
    placePictures([src], into, [], [link]);
  };
  // A picture from the computer, into the library first.
  const uploadPicked = bridge?.upload
    ? async (file) => {
        const [a] = (await bridge.upload([file])) || [];
        if (a?.id) {
          const url = await showUrl(file);
          setFresh((m) => new Map(m).set(`facet:asset/${a.id}`, url));
        }
        return a;
      }
    : null;

  /* ---------- browsers ---------- */

  // A browser's page read once its address is set, as the canvas reads a
  // Browser node's (bridge.site): whether its site refuses other sites'
  // frames, then a picture of it at its screen's size, for thumbnails and
  // exports. Each address once a session, or again by Take a new picture.
  const sited = useRef(new Set());
  const readSite = (el, sid, again = false) => {
    const url = el.url;
    const key = el.id + ' ' + url;
    if (
      !bridge?.site ||
      !/^https?:/i.test(url || '') ||
      (!again && sited.current.has(key))
    )
      return;
    sited.current.add(key);
    const mark = (fields, note) =>
      set(
        (x) =>
          D.editEls(x, sid, [el.id], (o) =>
            o.url === url ? D.readEl({ ...o, ...fields }) : o,
          ),
        note,
      );
    const s = D.browserGeom(el).screen;
    const z = el.zoom || 1;
    if (again) toast('Taking a new picture of the page…', { quiet: true });
    bridge
      .site(url, {
        width: s.w / z,
        height: s.h / z,
        onFramed: (framed) => {
          if (framed === false && el.framed !== false)
            mark({ framed: false }, 'Showed the site as its picture');
          else if (framed === true && el.framed === false)
            mark({ framed: undefined }, 'Showed the site live');
        },
      })
      .then(
        (got) => {
          if (got?.src) {
            if (got.url) setFresh((m) => new Map(m).set(got.src, got.url));
            mark({ src: got.src }, 'Took a picture of the page');
          } else if (again)
            toast('That page couldn’t be pictured. It still shows live.', {
              bad: true,
            });
        },
        () =>
          again &&
          toast('That page couldn’t be pictured. It still shows live.', {
            bad: true,
          }),
      );
  };
  // Browsers on the slide shown with an address and no picture yet.
  useEffect(() => {
    if (!editable || !slide) return;
    for (const e of slide.els)
      if (e.type === 'browser' && !e.src && /^https?:/i.test(e.url || ''))
        readSite(e, slide.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, slide]);

  /* ---------- generating ---------- */

  /** Generate (GeneratePop.jsx), by `anchor`, for thing `id` (or a new one). */
  const generateFor = (anchor, id = null) => {
    const el = id ? live.current.slide?.els.find((e) => e.id === id) : null;
    setGen({ at: anchor?.getBoundingClientRect?.() || anchor, el: el || null });
  };
  /** A run started for the slide shown: the thing it's for marked as being
      made (a new one placed, in the kind's shape), its result put there
      once it's done (below). */
  async function startMake({ kind, model, prompt, fromPicture, ref, into }) {
    const sid = live.current.slide?.id;
    const target = into && live.current.slide?.els.find((e) => e.id === into);
    const box = target
      ? { x: target.x, y: target.y, w: target.w, h: target.h }
      : makeBox(kind);
    let job = null;
    try {
      job = await makers.run({
        asset,
        kind,
        model,
        prompt,
        ref,
        fromPicture,
        w: box.w,
        h: box.h,
        name: prompt.split(/\s+/).slice(0, 6).join(' ') || MAKE_NOUN[kind],
      });
    } catch (e) {
      if (e?.message) toast(e.message, { bad: true });
      return;
    }
    if (!job || !sid) return;
    const making = { job, kind, model: model.name };
    if (target)
      set(
        (d) => D.editEls(d, sid, [target.id], (e) => ({ ...e, making })),
        `Making a ${MAKE_NOUN[kind]}`,
      );
    else {
      const taken = D.idsOf(live.current.deck);
      const el = D.readEl({
        id: D.newId('e', taken),
        type: D.MAKE_EL[kind],
        ...box,
        src: '',
        alt: prompt.slice(0, 300),
        making,
      });
      set(
        (d) => D.editSlide(d, sid, (s) => ({ ...s, els: [...s.els, el] })),
        `Making a ${MAKE_NOUN[kind]}`,
      );
      setSel([el.id]);
    }
  }
  // Runs being made for things on the slides: each one's result goes in
  // as it's done, as the thing it makes (a picture becomes a video); a run
  // that fails leaves things as they were, a new one taken away.
  const makingAny = deck.slides.some((s) => s.els.some((e) => e.making));
  useEffect(() => {
    if (!makingAny || !editable) return;
    const tick = () => {
      const m = bridge?.make?.();
      const d = doc.now?.() || live.current.deck;
      if (!m || !d) return;
      for (const s of d.slides)
        for (const e of s.els) {
          if (!e.making) continue;
          const st = m.status(e.making.job, e.making.kind);
          const noun = MAKE_NOUN[e.making.kind];
          if (st.asset) {
            const src = `facet:asset/${st.asset.id}`;
            if (st.asset.url)
              setFresh((f) => new Map(f).set(src, st.asset.url));
            set(
              (x) =>
                D.editEls(x, s.id, [e.id], (o) =>
                  D.readEl({
                    ...o,
                    type: D.MAKE_EL[o.making?.kind] || o.type,
                    src,
                    making: null,
                  }),
                ),
              `Made a ${noun}`,
            );
          } else if (
            ['failed', 'canceled', 'cancelled', 'nsfw', 'unknown'].includes(
              st.status,
            )
          ) {
            toast(
              st.status === 'nsfw'
                ? `That ${noun} was blocked by the model’s safety check.`
                : st.error || `The ${noun} couldn’t be made.`,
              { bad: true },
            );
            set(
              (x) =>
                D.editEls(x, s.id, [e.id], (o) =>
                  o.src ? D.readEl({ ...o, making: null }) : null,
                ),
              `Couldn’t make a ${noun}`,
            );
          }
        }
    };
    tick();
    const t = setInterval(tick, 1500);
    return () => clearInterval(t);
    // `bridge.make` reads the canvas as it is each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [makingAny, editable]);

  /* ---------- inserting ---------- */

  const t = D.themeOf(deck);
  /** A text box at slide point (x, y), `w` wide (a click: its own width),
      ready to type in. */
  const addText = (x = D.DECK_W / 2, y = D.DECK_H / 2, w = null) => {
    const st = { ...D.textStyleFor(t, 'body'), size: 56 };
    const bw = w || 800,
      bh = Math.round(st.size * st.lh) + 8;
    const el = addEl(
      {
        type: 'text',
        x: Math.round(w ? x : x - bw / 2),
        y: Math.round(w ? y : y - bh / 2),
        w: Math.round(bw),
        h: bh,
        text: 'Text',
        style: { ...st, align: w ? 'left' : 'center' },
      },
      'Added text',
    );
    setEditing({ id: el.id, caret: null });
  };
  // More shapes than the tools show.
  const SHAPE_MENU = [
    { v: 'round', label: 'Rounded rectangle', icon: 'btn-shape' },
    { v: 'triangle', label: 'Triangle', icon: 'triangle' },
    { v: 'half', label: 'Half circle', icon: 'sun' },
    { sep: true },
    { v: 'dots', label: 'Row of dots', icon: 'dots' },
    { v: 'rules', label: 'Ruled lines', icon: 'menu' },
  ];
  /** A shape of kind `kind` in box `b` (slide pixels), else at its own size
      in the middle (or centred on `at`). */
  const addShape = (kind, b = null, at = null) => {
    const S = SHAPE_KINDS[kind];
    if (!S) return;
    const box = b || {
      x: (at ? at[0] : D.DECK_W / 2) - S.w / 2,
      y: (at ? at[1] : D.DECK_H / 2) - S.h / 2,
      w: S.w,
      h: S.h,
    };
    addEl({ type: 'shape', ...S, ...box }, 'Added a shape');
  };
  /** A table of three columns and four rows (its header one of them) in
      the middle of the slide. */
  const addTable = () => {
    const w = 1200,
      h = 4 * 88;
    const el = addEl(
      {
        type: 'table',
        x: (D.DECK_W - w) / 2,
        y: (D.DECK_H - h) / 2,
        w,
        h,
        cells: [
          ['', 'Column', 'Column'],
          ['Row', '', ''],
          ['Row', '', ''],
          ['Row', '', ''],
        ],
        style: { size: 30 },
      },
      'Added a table',
    );
    setCellAt({ id: el.id, r: 0, c: 1 });
  };
  // Charts: their kinds, each started with a few numbers to change.
  const CHART_MENU = [
    { v: 'bar', label: 'Bar chart', icon: 'chart' },
    { v: 'line', label: 'Line chart', icon: 'chart-line' },
    { v: 'donut', label: 'Donut chart', icon: 'chart-donut' },
  ];
  const addChart = (kind) => {
    const donut = kind === 'donut';
    const w = donut ? 1100 : 1300,
      h = 600;
    const el = addEl(
      {
        type: 'chart',
        kind,
        x: (D.DECK_W - w) / 2,
        y: (D.DECK_H - h) / 2,
        w,
        h,
        labels: donut ? ['First', 'Second', 'Third'] : ['Q1', 'Q2', 'Q3', 'Q4'],
        series: [
          {
            name: donut ? '' : 'This year',
            values: donut ? [55, 30, 15] : [12, 19, 26, 34],
          },
        ],
        ...(donut ? { suffix: '%' } : {}),
        style: { size: 28 },
      },
      'Added a chart',
    );
    setTab('format');
    return el;
  };
  /** A browser in frame `frame`, in the middle of the slide, its address
      to type first. */
  const addBrowser = (frame = 'browser') => {
    const [w, h] = D.FRAME_SIZES[frame] || D.FRAME_SIZES.browser;
    const el = addEl(
      {
        type: 'browser',
        frame,
        url: '',
        x: Math.round((D.DECK_W - w) / 2),
        y: Math.round((D.DECK_H - h) / 2),
        w,
        h,
      },
      'Added a browser',
    );
    setTab('format');
    setTimeout(
      () =>
        document
          .querySelector('.dk-insp input[aria-label="Web address"]')
          ?.focus(),
      60,
    );
    return el;
  };
  const layoutPicker = (anchor, after = index) =>
    openPanel(
      anchor,
      () => (
        <div className="dk-layouts">
          <div className="dk-layouts-h">
            <b>New slide</b>
            <button
              type="button"
              className="dk-link"
              onClick={() => {
                closePanel();
                setGallery(true);
              }}
            >
              <Icon name="slides" />
              From a template…
            </button>
          </div>
          <div className="dk-layouts-grid">
            {D.LAYOUTS.map((l) => (
              <LayoutTile
                key={l.id}
                deck={deck}
                layout={l}
                onPick={() => {
                  closePanel();
                  addSlide(l.id, after);
                }}
              />
            ))}
          </div>
        </div>
      ),
      { label: 'New slide', className: 'dk-panel' },
    );

  /* ---------- export ---------- */

  const [exporting, setExporting] = useState(null);
  const exportAs = async (kind) => {
    if (exporting) return;
    await doc.flush?.();
    setExporting(kind);
    try {
      const X = await import('./exportDeck.js');
      const name = await (kind === 'pdf'
        ? X.exportPdf(deck, pic)
        : X.exportPptx(deck, pic, { keynote: kind === 'keynote' }));
      // PowerPoint and Keynote draw the words in the deck's fonts when
      // they're installed: free from Google Fonts (a font from this
      // computer is installed here already).
      const fonts = [
        ...new Set(
          D.fontsOf(deck)
            .filter((f) => f.css)
            .map((f) => f.name),
        ),
      ];
      // The workspace's own (workspaceFonts.js): its files, to install.
      const ours = [
        ...new Set(
          D.fontsOf(deck)
            .filter((f) => f.local && isWorkspaceFont(f.name))
            .map((f) => f.name),
        ),
      ];
      const uses = [...fonts, ...ours];
      toast(
        kind === 'pdf'
          ? `Saved ${name}`
          : `Saved ${name}${kind === 'keynote' ? ': open it in Keynote' : ''}.${uses.length ? ` It uses ${uses.join(', ')}.` : ''}`,
        {
          ...(kind !== 'pdf' && fonts.length
            ? {
                action: {
                  label: 'Get the fonts',
                  run: () =>
                    window.open(
                      `https://fonts.google.com/share?selection.family=${fonts.map((f) => encodeURIComponent(f).replace(/%20/g, '+')).join('|')}`,
                      '_blank',
                      'noopener',
                    ),
                },
              }
            : {}),
        },
      );
      if (kind !== 'pdf' && ours.length)
        toast(
          `${ours.join(', ')} ${ours.length === 1 ? 'is' : 'are'} this workspace’s own: install ${ours.length === 1 ? 'it' : 'them'} to see ${ours.length === 1 ? 'it' : 'them'} in ${kind === 'keynote' ? 'Keynote' : 'PowerPoint'}.`,
          {
            action: {
              label: 'Download fonts',
              run: () =>
                downloadFonts(ours, `${deck.title || 'Slides'} fonts`).catch(
                  () =>
                    toast('The fonts couldn’t be downloaded. Try again.', {
                      bad: true,
                    }),
                ),
            },
          },
        );
    } catch (e) {
      console.error(e);
      toast(
        e?.plain ? e.message : 'The slides couldn’t be exported. Try again.',
        { bad: true },
      );
    }
    setExporting(null);
  };
  const exportMenu = (anchor) =>
    openMenu(
      anchor,
      [
        {
          v: 'pptx',
          label: 'PowerPoint',
          sub: 'A .pptx with its transitions and builds',
          icon: 'download',
        },
        {
          v: 'keynote',
          label: 'Keynote',
          sub: 'A .pptx Keynote opens as a Keynote deck',
          icon: 'download',
        },
        {
          v: 'pdf',
          label: 'PDF',
          sub: 'A page for each slide',
          icon: 'download',
        },
      ],
      exportAs,
    );

  /* ---------- keys ---------- */

  useEffect(() => {
    const key = (e) => {
      if (playing != null || live.current.gallery || live.current.picker)
        return;
      const { editing: ed, sel: S, index: I, deck: dk } = live.current;
      if (ed) return; // the text editor's own
      // Esc shuts a menu or panel that's open (Shape, Export, New slide…),
      // not the full view behind it.
      if (e.key === 'Escape' && document.querySelector('.menu.on')) {
        closeMenu();
        closePanel();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // ⌘K: the link of what's picked, on the floating bar, else in Format
      // (or in either, open already); a browser's, its address. With
      // nothing picked, Fil's command menu.
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'k' &&
        editable &&
        S.length &&
        live.current.view !== 'grid'
      ) {
        e.preventDefault();
        e.stopPropagation();
        const sites = (dk.slides[I]?.els || [])
          .filter((x) => S.includes(x.id))
          .every((x) => false);
        const field = (where) =>
          document.querySelector(
            `${where} input[aria-label="${sites ? 'Web address' : 'Link'}"]`,
          );
        const open = field('.dz-fbpop') || (!fbarBox && field('.dk-insp-b'));
        if (open) {
          open.focus();
          open.select();
        } else if (fbarBox) {
          setLinkAsk(true);
          if (sites) setTimeout(() => field('.dz-fbpop')?.select(), 80);
        } else {
          setTab('format');
          if (sites) setTimeout(() => field('.dk-insp')?.select(), 80);
          else setLinkFocus(true);
        }
        return;
      }
      // A popover (the floating bar's, a colour's, a font's) takes its own.
      if (document.querySelector('.fz-pop')) return;
      const tgt = e.target;
      const field = tgt.closest?.(
        'input,textarea,select,[contenteditable="true"]',
      );
      if (field) return;
      // Only keys meant for the editor: not a menu's or a dialog's.
      if (
        tgt.closest?.('.menu, .pop, [role="dialog"]:not(.lv-lightbox)') &&
        !tgt.closest('.dk-ed')
      )
        return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key;
      const lower = k.toLowerCase();
      let done = true;
      const grid = live.current.view === 'grid';
      const P = live.current.picked;
      if (mod && lower === 'z') e.shiftKey ? doc.redo() : doc.undo();
      else if (mod && lower === 'y') doc.redo();
      else if (!mod && !e.altKey && lower === 'g' && !e.shiftKey)
        setView((v) => (v === 'grid' ? 'slide' : 'grid'));
      else if (
        !editable &&
        !(k === 'Escape' || k.startsWith('Arrow') || (mod && k === 'Enter'))
      )
        done = false;
      else if (grid) {
        // The grid's keys: on the slides picked.
        if (mod && lower === 'd')
          dupSlides(P.length ? P : [live.current.slide?.id]);
        else if (mod && lower === 'a') setPicked(dk.slides.map((x) => x.id));
        else if (mod && k === 'Enter')
          e.altKey
            ? presentWithView(live.current.slide)
            : present(live.current.slide);
        else if (k === 'Backspace' || k === 'Delete')
          delSlides(P.length ? P : [live.current.slide?.id]);
        else if (k === 'Enter') setView('slide');
        else if (k === 'Escape') setView('slide');
        else if (k.startsWith('Arrow')) {
          const cols = Math.max(
            1,
            Math.round(
              (gridRef.current?.clientWidth || 1) /
                (live.current.gridW + 20 || 1),
            ),
          );
          const by = {
            ArrowLeft: -1,
            ArrowRight: 1,
            ArrowUp: -cols,
            ArrowDown: cols,
          }[k];
          const to =
            dk.slides[Math.max(0, Math.min(dk.slides.length - 1, I + by))];
          if (to) {
            goSlide(to.id);
            setPicked([to.id]);
          }
        } else done = false;
      } else if (
        !mod &&
        !e.altKey &&
        TOOL_KEYS[lower] &&
        !(e.shiftKey && lower !== 'l')
      )
        setTool(lower === 'l' && e.shiftKey ? 'arrow' : TOOL_KEYS[lower]);
      else if (mod && lower === 'd')
        area.current === 'list' || !S.length ? dupSlide() : dupSel();
      else if (mod && lower === 'c') done = copySel();
      else if (mod && lower === 'x') done = copySel(true);
      else if (mod && lower === 'v') done = paste();
      else if (mod && lower === 'a')
        setSel(live.current.shown.els.map((x) => x.id));
      else if (mod && k === 'Enter')
        e.altKey
          ? presentWithView(live.current.slide)
          : present(live.current.slide);
      // By the key itself: with ⇧ held, ] and [ type } and {.
      else if (mod && (e.code === 'BracketRight' || k === ']'))
        order(e.shiftKey ? 'front' : 'forward');
      else if (mod && (e.code === 'BracketLeft' || k === '['))
        order(e.shiftKey ? 'back' : 'backward');
      else if (mod) done = false;
      else if (k === 'Escape') {
        if (live.current.tool !== 'select') setTool('select');
        else if (S.length) setSel([]);
        else done = false;
      } else if (k === 'Backspace' || k === 'Delete') {
        if (S.length && area.current === 'stage') removeSel();
        else if (area.current === 'list') delSlide();
        else done = false;
      } else if (k === 'Enter') {
        const one =
          S.length === 1 && live.current.shown.els.find((x) => x.id === S[0]);
        if (one?.type === 'text') setEditing({ id: one.id, caret: null });
        else if (one?.type === 'table' && editable) {
          const at =
            live.current.cellAt?.id === one.id
              ? live.current.cellAt
              : { r: 0, c: 0 };
          editCell(one, [
            Math.min(at.r, one.cells.length - 1),
            Math.min(at.c, one.cells[0].length - 1),
          ]);
        } else if (area.current === 'list')
          addSlide(
            live.current.slide?.layout === 'title'
              ? 'bullets'
              : live.current.slide?.layout || 'bullets',
          );
        else done = false;
      } else if (k === 'Tab' && live.current.shown?.els.length) {
        const els = live.current.shown.els;
        const at = els.findIndex((x) => x.id === S[S.length - 1]);
        const next =
          els[(at + (e.shiftKey ? -1 : 1) + els.length) % els.length];
        setSel([next.id]);
      } else if (k.startsWith('Arrow')) {
        const dx = { ArrowLeft: -1, ArrowRight: 1 }[k] || 0,
          dy = { ArrowUp: -1, ArrowDown: 1 }[k] || 0;
        if (S.length && area.current === 'stage' && editable) {
          const n = e.shiftKey ? 10 : NUDGE;
          patchEls(
            S,
            (x) => ({ ...x, x: x.x + dx * n, y: x.y + dy * n }),
            'Moved',
            'nudge',
          );
        } else {
          const to = dk.slides[I + (dx || dy)];
          if (to) goSlide(to.id);
        }
      } else done = false;
      if (done) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // Before the full view's own keys (← → step through versions, Esc
    // closes): the editor's come first.
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  // Pictures pasted or dropped come in.
  useEffect(() => {
    if (!editable) return;
    const onPaste = (e) => {
      if (
        live.current.editing ||
        e.target.closest?.('input,textarea,[contenteditable="true"]')
      )
        return;
      const files = [...(e.clipboardData?.files || [])].filter((f) =>
        f.type.startsWith('image/'),
      );
      if (files.length) {
        e.preventDefault();
        upload(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  /* ---------- the stage ---------- */

  const toSlide = (e) => {
    const r = stageRef.current.getBoundingClientRect();
    return [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
  };
  const startDrag = (e, kind, handle = null) => {
    const sl = live.current.shown;
    if (!sl) return;
    const [x0, y0] = toSlide(e);
    const ids = live.current.sel;
    const orig = new Map(
      sl.els.filter((x) => ids.includes(x.id)).map((x) => [x.id, { ...x }]),
    );
    if (!orig.size) return;
    const others = sl.els.filter((x) => !ids.includes(x.id));
    const xs = [
      0,
      D.DECK_W / 2,
      D.DECK_W,
      128,
      D.DECK_W - 128,
      ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w]),
    ];
    const ys = [
      0,
      D.DECK_H / 2,
      D.DECK_H,
      112,
      D.DECK_H - 112,
      ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h]),
    ];
    const b0 = boundsOf([...orig.values()]);
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    let moved = false;
    let last = null;
    // Only what the drag changes goes on the slide, as it is by then: text
    // typed in as it began (saved as the editor let go) is newer than `sl`.
    const keys =
      kind === 'move'
        ? ['x', 'y']
        : kind === 'rotate'
          ? ['rot']
          : ['x', 'y', 'w', 'h'];
    let sized = false;
    const placed = (d) =>
      D.placeEls(
        d,
        sl.id,
        last.filter((x) => orig.has(x.id)),
        sized ? [...keys, 'size'] : keys,
      );
    const move = (ev) => {
      const [x, y] = toSlide(ev);
      let dx = x - x0,
        dy = y - y0;
      if (!moved && Math.hypot(dx * k, dy * k) < 3) return;
      moved = true;
      if (kind === 'move') {
        // Shift keeps to one axis.
        if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        const snap =
          ev.metaKey || ev.ctrlKey
            ? { dx: 0, dy: 0 }
            : snapBox({ ...b0, x: b0.x + dx, y: b0.y + dy }, xs, ys, SNAP / k);
        dx += snap.dx;
        dy += snap.dy;
        setGuides({ x: snap.gx, y: snap.gy });
        last = sl.els.map((el) =>
          orig.has(el.id)
            ? {
                ...el,
                x: Math.round(orig.get(el.id).x + dx),
                y: Math.round(orig.get(el.id).y + dy),
              }
            : el,
        );
      } else if (kind === 'resize') {
        const [, hx, hy] = HANDLES.find((h) => h[0] === handle);
        if (orig.size === 1) {
          const o = [...orig.values()][0];
          const [lx, ly] = rot(dx, dy, -(o.rot || 0));
          const from = ev.altKey;
          let w = o.w + hx * lx * (from ? 2 : 1),
            h = o.h + hy * ly * (from ? 2 : 1);
          if (!hx) w = o.w;
          if (!hy) h = o.h;
          // Pictures keep their shape unless Shift; the rest only with it.
          const keep = (o.type === 'image') !== ev.shiftKey && hx && hy;
          if (keep) {
            const s = Math.max(w / o.w, h / o.h);
            w = o.w * s;
            h = o.h * s;
          }
          w = Math.max(8, w);
          h = Math.max(8, h);
          let cx, cy;
          if (from) [cx, cy] = [o.x + o.w / 2, o.y + o.h / 2];
          else {
            const [ax, ay] = rot((-hx * o.w) / 2, (-hy * o.h) / 2, o.rot || 0);
            const wx = o.x + o.w / 2 + ax,
              wy = o.y + o.h / 2 + ay;
            const [bx, by] = rot((-hx * w) / 2, (-hy * h) / 2, o.rot || 0);
            [cx, cy] = [wx - bx, wy - by];
          }
          // Text set larger with the box when Shift scales it.
          const scaleText = o.type === 'text' && ev.shiftKey && hx && hy;
          sized = !!scaleText;
          last = sl.els.map((el) =>
            el.id === o.id
              ? {
                  ...el,
                  x: Math.round(cx - w / 2),
                  y: Math.round(cy - h / 2),
                  w: Math.round(w),
                  h: Math.round(h),
                  ...(scaleText
                    ? {
                        style: {
                          ...el.style,
                          size: Math.max(
                            6,
                            Math.round(D.textStyle(o.style).size * (w / o.w)),
                          ),
                        },
                      }
                    : {}),
                }
              : el,
          );
        } else {
          // Several: the group's box scales, each inside it.
          let w = b0.w + hx * dx,
            h = b0.h + hy * dy;
          if (!hx) w = b0.w;
          if (!hy) h = b0.h;
          w = Math.max(8, w);
          h = Math.max(8, h);
          const nx = hx < 0 ? b0.x + b0.w - w : b0.x,
            ny = hy < 0 ? b0.y + b0.h - h : b0.y;
          const sx = w / b0.w,
            sy = h / b0.h;
          last = sl.els.map((el) => {
            const o = orig.get(el.id);
            if (!o) return el;
            return {
              ...el,
              x: Math.round(nx + (o.x - b0.x) * sx),
              y: Math.round(ny + (o.y - b0.y) * sy),
              w: Math.round(o.w * sx),
              h: Math.round(o.h * sy),
            };
          });
        }
      } else if (kind === 'rotate') {
        const o = [...orig.values()][0];
        const cx = o.x + o.w / 2,
          cy = o.y + o.h / 2;
        let deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;
        if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
        deg = Math.round(((deg + 540) % 360) - 180);
        last = sl.els.map((el) =>
          el.id === o.id ? { ...el, rot: deg || undefined } : el,
        );
      }
      if (last)
        setGhost(
          placed(live.current.deck).slides.find((x) => x.id === sl.id) || {
            ...sl,
            els: last,
          },
        );
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      setGuides(null);
      if (moved && last)
        set(
          placed,
          kind === 'move' ? 'Moved' : kind === 'rotate' ? 'Turned' : 'Resized',
        );
      setGhost(null);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };
  /** A drag on the stage with a tool: the new thing's box drawn as it
      goes (Shift keeps a square, or a line to 15° steps), made on letting
      go; a click makes one at its own size there. */
  const startDraw = (e) => {
    const kind = tool;
    const [x0, y0] = toSlide(e);
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    let box = null;
    const lineish = kind === 'line' || kind === 'arrow';
    const move = (ev) => {
      let [x, y] = toSlide(ev);
      if (Math.hypot((x - x0) * k, (y - y0) * k) < 4)
        return setDrawing((box = null));
      if (ev.shiftKey && !lineish) {
        const m = Math.max(Math.abs(x - x0), Math.abs(y - y0));
        x = x0 + Math.sign(x - x0 || 1) * m;
        y = y0 + Math.sign(y - y0 || 1) * m;
      }
      if (lineish) {
        let a = Math.atan2(y - y0, x - x0);
        if (ev.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
        const len = Math.hypot(x - x0, y - y0);
        box = {
          x0,
          y0,
          x1: x0 + Math.cos(a) * len,
          y1: y0 + Math.sin(a) * len,
          line: true,
        };
      } else
        box = {
          x: Math.min(x, x0),
          y: Math.min(y, y0),
          w: Math.abs(x - x0),
          h: Math.abs(y - y0),
        };
      setDrawing(box);
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      setDrawing(null);
      setTool('select');
      const b = box;
      if (kind === 'text')
        return b ? addText(b.x, b.y, Math.max(120, b.w)) : addText(x0, y0);
      if (!b) return addShape(kind, null, [x0, y0]);
      if (b.line) {
        const len = Math.max(8, Math.hypot(b.x1 - b.x0, b.y1 - b.y0));
        const h = SHAPE_KINDS[kind].h;
        const deg = Math.round(
          (Math.atan2(b.y1 - b.y0, b.x1 - b.x0) * 180) / Math.PI,
        );
        const cx = (b.x0 + b.x1) / 2,
          cy = (b.y0 + b.y1) / 2;
        return addShape(kind, {
          x: Math.round(cx - len / 2),
          y: Math.round(cy - h / 2),
          w: Math.round(len),
          h,
          ...(deg ? { rot: deg } : {}),
        });
      }
      addShape(kind, {
        x: Math.round(b.x),
        y: Math.round(b.y),
        w: Math.max(8, Math.round(b.w)),
        h: Math.max(8, Math.round(b.h)),
      });
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };
  const onStageDown = (e) => {
    if (e.button !== 0) return;
    area.current = 'stage';
    if (e.target.closest('.dk-te-box')) return;
    if (editing) {
      document.activeElement?.blur?.();
    }
    if (tool !== 'select' && editable && !e.target.closest('[data-h]')) {
      e.stopPropagation();
      setSel([]);
      return startDraw(e);
    }
    const h = e.target.closest('[data-h]');
    if (h && editable) {
      e.stopPropagation();
      return startDrag(
        e,
        h.dataset.h === 'rot' ? 'rotate' : 'resize',
        h.dataset.h,
      );
    }
    const node = e.target.closest('[data-el]');
    const id = node?.dataset.el;
    if (!id) {
      if (!e.shiftKey) setSel([]);
      if (!editable) return;
      // A marquee from an empty spot picks what it touches.
      const [x0, y0] = toSlide(e);
      const target = e.currentTarget;
      target.setPointerCapture?.(e.pointerId);
      const base = e.shiftKey ? live.current.sel : [];
      const move = (ev) => {
        const [x, y] = toSlide(ev);
        const r = {
          x: Math.min(x, x0),
          y: Math.min(y, y0),
          w: Math.abs(x - x0),
          h: Math.abs(y - y0),
        };
        if (r.w * k < 3 && r.h * k < 3) return;
        setMarquee(r);
        const hit = live.current.shown.els
          .filter(
            (el) =>
              el.x < r.x + r.w &&
              el.x + el.w > r.x &&
              el.y < r.y + r.h &&
              el.y + el.h > r.y,
          )
          .map((el) => el.id);
        setSel([...new Set([...base, ...hit])]);
      };
      const up = () => {
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', up);
        setMarquee(null);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', up);
      return;
    }
    let next = sel;
    if (e.shiftKey || e.metaKey)
      next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
    else if (!sel.includes(id)) next = [id];
    setSel(next);
    live.current.sel = next;
    if (
      editable &&
      next.includes(id) &&
      !shown.els.find((x) => x.id === id)?.locked
    )
      startDrag(e, 'move');
  };
  // What's under a point on the stage: a drag's pointer capture sends the
  // clicks after it to the slide itself, so it's looked up by place.
  const elAt = (x, y) =>
    document
      .elementsFromPoint(x, y)
      .find((n) => n.dataset?.el && stageRef.current?.contains(n))?.dataset
      .el || null;
  const onStageDouble = (e) => {
    if (!editable) return;
    const id =
      e.target.closest('[data-el]')?.dataset.el || elAt(e.clientX, e.clientY);
    const el = id && shown.els.find((x) => x.id === id);
    if (!el) return;
    if (el.type === 'text') {
      setSel([el.id]);
      setEditing({ id: el.id, caret: { x: e.clientX, y: e.clientY } });
    } else if (el.type === 'image')
      choosePicture({ x: e.clientX, y: e.clientY }, el.id);
    else if (el.type === 'table') {
      const at = document
        .elementsFromPoint(e.clientX, e.clientY)
        .find((n) => n.dataset?.cell && stageRef.current?.contains(n))
        ?.dataset.cell;
      setSel([el.id]);
      editCell(el, at ? at.split(',').map(Number) : [0, 0]);
    } else if (el.type === 'chart') {
      // Its numbers, in the inspector.
      setSel([el.id]);
      setTab('format');
      requestAnimationFrame(() =>
        document.querySelector('.dk-insp .dk-dg input')?.focus(),
      );
    } else if (el.type === 'browser') {
      // Its address, in the inspector.
      setSel([el.id]);
      setTab('format');
      requestAnimationFrame(() =>
        document
          .querySelector('.dk-insp input[aria-label="Web address"]')
          ?.select(),
      );
    }
  };
  /** Cell `cell` ([row, column]) of table `el` typed in. */
  const editCell = (el, cell) => {
    setEditing({ id: el.id, cell });
    setCellAt({ id: el.id, r: cell[0], c: cell[1] });
  };
  // A cell let go of: its words kept, on the table's own slide, and on to
  // the next cell (or a new row) when Tab or Return asked for it.
  const finishCell = (el, cell, text, next) => {
    if (text != null || next === 'row')
      set(
        (d) =>
          D.editEl(d, el.id, (e) => {
            const x = text != null ? D.setCell(e, cell[0], cell[1], text) : e;
            return next === 'row' ? D.tableEdit(x, 'row+', x.cells.length) : x;
          }),
        next === 'row' ? 'Added a row' : 'Edited a cell',
      );
    const to = next === 'row' ? [el.cells.length, 0] : next;
    if (to) editCell(el, to);
    else setEditing((ed) => (ed?.id === el.id && ed.cell ? null : ed));
  };
  const finishText = (el, text, height) => {
    setEditing(null);
    const patch = {};
    if (text != null) patch.text = text;
    if (height > el.h + 2) patch.h = height;
    // On its own slide, which may not be the one picked by now.
    if (Object.keys(patch).length)
      set(
        (d) => D.editEl(d, el.id, (e) => ({ ...e, ...patch })),
        'Edited text',
      );
  };

  /* ---------- the slide list ---------- */

  const [dragSlide, setDragSlide] = useState(null);
  const onThumbDown = (e, s) => {
    if (e.button !== 0) return;
    area.current = 'list';
    // What's being typed is saved before its slide goes.
    if (editing) document.activeElement?.blur?.();
    goSlide(s.id);
    if (!editable) return;
    const y0 = e.clientY;
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    let on = false;
    const where = (y) => {
      const items = [...listRef.current.querySelectorAll('.dk-th')];
      let at = items.length;
      for (let i = 0; i < items.length; i++) {
        const r = items[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) {
          at = i;
          break;
        }
      }
      return at;
    };
    const move = (ev) => {
      if (!on && Math.abs(ev.clientY - y0) < 5) return;
      on = true;
      setDragSlide({ id: s.id, to: where(ev.clientY) });
      // Near the list's ends it scrolls.
      const r = listRef.current.getBoundingClientRect();
      if (ev.clientY < r.top + 40) listRef.current.scrollTop -= 12;
      else if (ev.clientY > r.bottom - 40) listRef.current.scrollTop += 12;
    };
    const up = (ev) => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      if (on) moveSlide(s.id, where(ev.clientY));
      setDragSlide(null);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };
  /* ---------- the grid ---------- */

  // As wide as fits columns of at least 232 px.
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el || view !== 'grid') return;
    const fit = () => {
      const w = el.clientWidth - 48;
      const cols = Math.max(1, Math.floor((w + 20) / (232 + 20)));
      setGridW(Math.floor((w - 20 * (cols - 1)) / cols));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  useEffect(() => {
    if (view === 'grid') {
      setPicked((p) =>
        p.length && p.includes(curId) ? p : curId ? [curId] : [],
      );
      setTool('select');
      setSel([]);
      setEditing(null);
    }
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (view === 'grid')
      gridRef.current
        ?.querySelector('.dk-gth.cur')
        ?.scrollIntoView({ block: 'nearest' });
  }, [curId, view]);
  const [gridDrag, setGridDrag] = useState(null);
  /** A slide in the grid pressed: picked (⇧ a run, ⌘ one more), and
      dragged, with the others picked, to a new place. */
  const onGridDown = (e, s) => {
    if (e.button !== 0) return;
    area.current = 'list';
    let next;
    if (e.shiftKey) {
      const a = deck.slides.findIndex((x) => x.id === curId),
        b = deck.slides.indexOf(s);
      next = deck.slides
        .slice(Math.min(a, b), Math.max(a, b) + 1)
        .map((x) => x.id);
    } else if (e.metaKey || e.ctrlKey)
      next = picked.includes(s.id)
        ? picked.filter((x) => x !== s.id)
        : [...picked, s.id];
    else next = picked.includes(s.id) ? picked : [s.id];
    setPicked(next);
    setCurId(s.id);
    if (!editable || e.shiftKey || e.metaKey || e.ctrlKey) return;
    const ids = next.includes(s.id) ? next : [s.id];
    const x0 = e.clientX,
      y0 = e.clientY;
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    let on = false;
    // Before the slide under the pointer, or after it past its middle (the
    // mark then drawn after that slide, not at the next row's start).
    const where = (x, y) => {
      const cells = [...gridRef.current.querySelectorAll('.dk-gcell')];
      let best = { at: cells.length, after: true, d: Infinity };
      cells.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
        const d = dy * 4 + dx;
        const after = x > r.left + r.width / 2;
        if (d < best.d) best = { at: after ? i + 1 : i, after, d };
      });
      return best;
    };
    const move = (ev) => {
      if (!on && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      on = true;
      const w = where(ev.clientX, ev.clientY);
      setGridDrag({ ids, to: w.at, after: w.after });
      const r = gridRef.current.getBoundingClientRect();
      if (ev.clientY < r.top + 48) gridRef.current.scrollTop -= 14;
      else if (ev.clientY > r.bottom - 48) gridRef.current.scrollTop += 14;
    };
    const up = (ev) => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      if (on) moveSlides(ids, where(ev.clientX, ev.clientY).at);
      setGridDrag(null);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  const slideMenu = (e, s) => {
    e.preventDefault();
    const many =
      view === 'grid' && picked.includes(s.id) && picked.length > 1
        ? picked
        : null;
    if (!many) {
      goSlide(s.id);
      if (view === 'grid') setPicked([s.id]);
    }
    area.current = 'list';
    const at = { x: e.clientX, y: e.clientY };
    const [, i] = D.slideAt(deck, s.id);
    if (many && editable)
      return openMenu(
        at,
        [
          {
            v: 'dup',
            label: `Duplicate ${many.length} slides`,
            icon: 'dup',
            kbd: `${MOD}D`,
          },
          { v: 'skip', label: 'Skip when presenting', icon: 'eye-off' },
          { v: 'show', label: 'Don’t skip', icon: 'eye' },
          { sep: true },
          {
            v: 'del',
            label: `Delete ${many.length} slides`,
            icon: 'trash',
            kbd: '⌫',
            disabled: many.length >= deck.slides.length,
          },
        ],
        (v) => {
          if (v === 'dup') dupSlides(many);
          else if (v === 'del') delSlides(many);
          else
            set(
              (d) => ({
                ...d,
                slides: d.slides.map((x) =>
                  many.includes(x.id)
                    ? { ...x, skip: v === 'skip' || undefined }
                    : x,
                ),
              }),
              v === 'skip'
                ? `Skipped ${many.length} slides`
                : `Showed ${many.length} slides`,
            );
        },
      );
    openMenu(
      at,
      [
        {
          v: 'play',
          label: 'Play from this slide',
          icon: 'play',
          kbd: `${MOD}↩`,
        },
        ...(editable
          ? [
              { sep: true },
              { v: 'new', label: 'New slide', icon: 'plus', kbd: '↩' },
              { v: 'dup', label: 'Duplicate', icon: 'dup', kbd: `${MOD}D` },
              {
                v: 'skip',
                label: s.skip ? 'Don’t skip' : 'Skip when presenting',
                icon: s.skip ? 'eye' : 'eye-off',
              },
              { sep: true },
              {
                v: 'del',
                label: 'Delete',
                icon: 'trash',
                kbd: '⌫',
                disabled: deck.slides.length === 1,
              },
            ]
          : []),
      ],
      (v) => {
        if (v === 'play') playFrom(s);
        else if (v === 'new') layoutPicker(at, i);
        else if (v === 'dup') dupSlide(s.id);
        else if (v === 'skip')
          set(
            (d) =>
              D.editSlide(d, s.id, (x) => ({
                ...x,
                skip: !x.skip || undefined,
              })),
            s.skip ? 'Showed a slide' : 'Skipped a slide',
          );
        else if (v === 'del') delSlide(s.id);
      },
    );
  };
  // The slide picked stays in view in the list.
  useEffect(() => {
    listRef.current
      ?.querySelector('.dk-th.on')
      ?.scrollIntoView({ block: 'nearest' });
  }, [curId]);

  /* ---------- render ---------- */

  const thumbW = useNarrow() ? 104 : 168;
  const one = selected.length === 1 ? selected[0] : null;
  const frameOf = (e, extra = '') => (
    <div
      key={'f' + e.id}
      className={'dk-selbox' + extra}
      style={{
        left: e.x,
        top: e.y,
        width: e.w,
        height: e.h,
        transform: e.rot ? `rotate(${e.rot}deg)` : undefined,
        '--k': k,
      }}
    >
      {extra === ' one' &&
        editable &&
        !editing &&
        HANDLES.filter(([, hx, hy]) =>
          e.type === 'shape' && ['line', 'arrow'].includes(e.shape)
            ? !hy
            : true,
        ).map(([h, hx, hy]) => (
          <span
            key={h}
            className={'dk-h h-' + h}
            data-h={h}
            style={{ left: `${(hx + 1) * 50}%`, top: `${(hy + 1) * 50}%` }}
          />
        ))}
      {extra === ' one' &&
        editable &&
        !editing &&
        e.type !== 'table' &&
        e.type !== 'chart' && (
          <span className="dk-h dk-rot" data-h="rot" data-tip="Turn" />
        )}
    </div>
  );
  const groupBox = selected.length > 1 ? boundsOf(selected) : null;
  /** Where the floating bar goes: by what's picked, in the stage's box,
      while nothing else has the stage (typing in place, a drag, drawing,
      the preview). */
  const fbarBox = (() => {
    if (
      !fbarOn ||
      !editable ||
      !selected.length ||
      !stageAt ||
      !box.w ||
      editing ||
      ghost ||
      drawing ||
      marquee ||
      preview ||
      tool !== 'select'
    )
      return null;
    const b = one || groupBox;
    return {
      left: stageAt.x + b.x * k,
      top: stageAt.y + b.y * k,
      width: b.w * k,
      height: b.h * k,
    };
  })();
  const editEl = editing && shown?.els.find((x) => x.id === editing.id);

  // A show from slide `s`, full screen here (asked on this click), or in
  // Fil's window where that was picked last; `view`: presenter view over
  // the slides.
  const playFrom = (s = slide, { view = false } = {}) => {
    closeShow(showRef.current);
    const sh = openShow(document);
    showRef.current = sh;
    const inWin = presenterPrefs().windowed;
    if (!inWin) sh.main.requestFullscreen?.()?.catch?.(() => {});
    if (view) presenterHere(sh, true);
    setSwapped(false);
    setPvHere(view);
    setStay(inWin);
    setAudience(null);
    setPlaying(Math.max(0, D.shownSlides(deck).indexOf(s)));
  };
  // Present from slide `s`: with presenter view while a second screen is
  // connected (as Keynote does, unless turned off under Present), else
  // full screen here.
  const present = (s = slide) =>
    presenterPrefs().auto && twoScreens() ? presentWithView(s) : playFrom(s);
  // Presenter view from slide `s`: on one display, over the slides in
  // Fil's window (the bar's Audience | Presenter switches); else the
  // slides full screen on the other screen where the browser can place
  // them (asked first, so its window can open after on the same click),
  // and the presenter's window on this one; Swap screens under Present
  // turns them round.
  const blocked = () =>
    toast(
      'The browser kept presenter view’s window from opening. Allow pop-ups for Fil, then try again.',
      { bad: true },
    );
  const presentWithView = async (s = slide) => {
    if (twoScreens() === false) return playFrom(s, { view: true });
    const start = Math.max(0, D.shownSlides(deck).indexOf(s));
    const sc = await presenterScreens(window, { swap: presenterPrefs().swap });
    closeShow(showRef.current);
    const sh = openShow(document);
    showRef.current = sh;
    if (sc)
      sh.main.requestFullscreen?.({ screen: sc.audience })?.catch?.(() => {});
    const w = openPresenterWindow(presenterBox(sc?.presenter || window.screen));
    if (w) attachPresenter(sh, w);
    setSwapped(false);
    setPvHere(false);
    setStay(false);
    setAudience({ screen: sc?.audience || null, you: sc?.presenter || null });
    setPlaying(start);
    setPwin(w);
    if (!w) blocked();
  };
  // The bar's switch: presenter view over the slides in this window (one
  // screen), or the slides again.
  const viewHere = (v) => {
    const on = v === 'presenter';
    if (presenterHere(showRef.current, on)) setPvHere(on);
  };
  // Push to second display, from the bar or presenter view here: the
  // slides full screen on it, and presenter view in a window of its own
  // on this screen, as it was if it was over the slides.
  const pushSlides = async () => {
    const sh = showRef.current;
    if (!sh) return;
    const asked = performance.now();
    const sc = await presenterScreens(window);
    if (!sc)
      return toast(
        'Fil couldn’t reach your second display. Allow Fil to manage windows on all your screens (the site settings in the address bar), then push again.',
        { bad: true },
      );
    // Allowed just now: the browser's yes took longer than a click lasts.
    if (performance.now() - asked > 4000)
      return toast('Allowed. Click Push to second display again.');
    // Leaving full screen here no longer ends the show.
    flushSync(() => setAudience({ screen: sc.audience, you: sc.presenter }));
    const full = sh.main.requestFullscreen?.({ screen: sc.audience });
    const w = openPresenterWindow(presenterBox(sc.presenter));
    if (w) attachPresenter(sh, w);
    else {
      presenterHere(sh, false);
      blocked();
    }
    setPvHere(false);
    setSwapped(false);
    setPwin(w);
    full?.catch?.(() =>
      toast(
        'The browser kept the slides from filling the second display. Click them there and press F.',
        { bad: true },
      ),
    );
  };
  // Presenter view out of the slides' window into one of its own on this
  // screen, the slides staying in Fil's: to share only the slides in a
  // call.
  const viewApart = () => {
    const sh = showRef.current;
    if (!sh) return;
    const w = openPresenterWindow(presenterBox(window.screen));
    if (!w) return blocked();
    setAudience({ screen: null, you: null });
    attachPresenter(sh, w);
    setPvHere(false);
    setSwapped(false);
    setPwin(w);
  };
  // Full screen, or in Fil's window (`on`), from either view's bar in
  // Fil's window: `host` (the show's there) fills the screen or leaves
  // it, and the pick is kept for the next show.
  const inWindow = (on, host = showRef.current?.main) => {
    savePresenterPrefs({ windowed: on });
    const d = host?.ownerDocument;
    if (!d) return;
    if (!on) {
      if (!d.fullscreenElement) host.requestFullscreen?.()?.catch?.(() => {});
      return;
    }
    // Before it leaves, or leaving would end the show.
    flushSync(() => setStay(true));
    if (d.fullscreenElement) d.exitFullscreen?.().catch(() => {});
  };
  const reopenPresenter = () => {
    const w = openPresenterWindow(presenterBox(audience?.you || window.screen));
    if (w && showRef.current) attachPresenter(showRef.current, w);
    setPwin(w);
    if (!w) blocked();
  };
  // Swap screens in presenter view, on a click in its window: the slides
  // go there, presenter view comes here, each window staying on its screen.
  const swapScreens = () => {
    if (swapShow(showRef.current)) setSwapped((x) => !x);
  };
  const slidesWindowed = () => {
    const d = showRef.current?.slides.parentNode?.ownerDocument;
    if (d?.fullscreenElement) d.exitFullscreen?.().catch(() => {});
  };
  // The slides full screen again, from presenter view's window: a browser
  // allows it only on a click in the slides' own, so this may say no.
  const slidesFull = async () => {
    const h = showRef.current?.slides.parentNode;
    if (!h) return false;
    if (h.ownerDocument.fullscreenElement) return true;
    const on = swapped ? audience?.you : audience?.screen;
    try {
      await h.requestFullscreen(on ? { screen: on } : undefined);
      return true;
    } catch {
      return false;
    }
  };
  // Share screen, on a click in presenter view's window (its browser
  // asks which screen, window or tab, with that click).
  const pvWin = pvHere || swapped ? window : pwin;
  const stopShare = () => {
    setShare((x) => {
      x?.stream.getTracks().forEach((t) => t.stop());
      return null;
    });
  };
  // The browser's own picker. Gives the words for what stopped it, for
  // presenter view to show (never a note on the room's screen).
  const shareScreen = async () => {
    const md = pvWin?.navigator?.mediaDevices;
    if (typeof md?.getDisplayMedia !== 'function')
      return 'This browser can’t share a screen. Chrome and Edge can.';
    const asked = performance.now();
    let stream;
    try {
      stream = await md.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: false,
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'include',
        monitorTypeSurfaces: 'include',
      });
    } catch (e) {
      // Closing the picker without choosing isn't a problem; a no before
      // any picker showed is.
      if (
        e?.name === 'AbortError' ||
        (e?.name === 'NotAllowedError' && performance.now() - asked > 600)
      )
        return null;
      return e?.name === 'NotAllowedError'
        ? 'The browser didn’t let Fil share your screen. Allow screen sharing for this site, and on a Mac allow your browser in System Settings › Privacy & Security › Screen & System Audio Recording.'
        : 'Fil couldn’t share your screen.';
    }
    const [track] = stream.getVideoTracks();
    // Stopped from the browser's own bar, or the window shared closed.
    track?.addEventListener('ended', () =>
      setShare((x) => (x?.stream === stream ? null : x)),
    );
    stopShare();
    setShare({
      stream,
      shown: true,
      label: track?.label || '',
      whole: track?.getSettings?.().displaySurface === 'monitor',
      win: pvWin,
    });
    return null;
  };
  const endShow = () => {
    setPlaying(null);
    setAudience(null);
    setShowAt(null);
  };
  // A whole screen goes to the room only while the presenter is away from
  // presenter view: a moment after it loses focus (what's captured has
  // moved on from it by then), not to the slides' own window, and back to
  // the slide the moment it's in front again.
  useEffect(() => {
    setPvAway(false);
    if (!share?.whole || !pvWin) return undefined;
    const slidesDoc = () => showRef.current?.slides.parentNode?.ownerDocument;
    let t = 0;
    const back = () => {
      clearTimeout(t);
      setPvAway(false);
    };
    const away = () => {
      clearTimeout(t);
      t = setTimeout(
        () => setPvAway(!pvWin.document.hasFocus() && !slidesDoc()?.hasFocus()),
        400,
      );
    };
    if (!pvWin.document.hasFocus()) away();
    pvWin.addEventListener('focus', back);
    pvWin.addEventListener('blur', away);
    return () => {
      clearTimeout(t);
      pvWin.removeEventListener('focus', back);
      pvWin.removeEventListener('blur', away);
    };
  }, [share?.stream, share?.whole, pvWin]); // eslint-disable-line react-hooks/exhaustive-deps
  // The share ends with the show, and with the window it was asked in
  // (presenter view's own, shut). It stays through Audience | Presenter:
  // on one screen, Audience shows it in this window.
  useEffect(() => {
    if (playing == null || share?.win?.closed) stopShare();
  }, [playing, pwin]); // eslint-disable-line react-hooks/exhaustive-deps
  // The presenter's window: shut by hand (the show goes on, its slides
  // back in Fil's window, and Presenter view under the slides opens it
  // again), shut with the show, and with the page or the editor.
  useEffect(() => {
    if (!pwin) return;
    const gone = () => {
      rescueSlides(showRef.current);
      setSwapped(false);
      setPwin((w) => (w === pwin ? null : w));
    };
    const shut = () => closePresenterWindow(pwin);
    pwin.addEventListener('pagehide', gone);
    window.addEventListener('pagehide', shut);
    return () => {
      pwin.removeEventListener('pagehide', gone);
      window.removeEventListener('pagehide', shut);
    };
  }, [pwin]);
  useEffect(() => {
    if (audience || !pwin) return;
    closePresenterWindow(pwin);
    setPwin(null);
  }, [audience, pwin]);
  // The show's places go with it.
  useEffect(() => {
    if (playing != null || !showRef.current) return;
    closeShow(showRef.current);
    showRef.current = null;
    setSwapped(false);
    setPvHere(false);
  }, [playing]);
  const pwinNow = useRef(null);
  pwinNow.current = pwin;
  useEffect(
    () => () => {
      closePresenterWindow(pwinNow.current);
      closeShow(showRef.current);
    },
    [],
  );
  // Present's options: where to start, presenter view, and with two
  // screens whether Present starts it by itself and which screen gets the
  // slides (the toggles keep the menu open).
  const playItems = () => {
    const p = presenterPrefs(),
      two = twoScreens();
    return [
      { v: 'start', label: 'From the beginning', icon: 'play' },
      { v: 'here', label: 'From this slide', icon: 'play-o', kbd: `${MOD}↩` },
      { sep: true },
      {
        v: 'presenter',
        label: 'Presenter view',
        sub: two
          ? p.swap
            ? 'Slides on this screen, your notes on the other'
            : 'Slides on the other screen, your notes here'
          : 'Notes, the next slide and a timer',
        icon: 'monitor',
        kbd: `⌥${MOD}↩`,
      },
      {
        v: 'windowed',
        label: 'Play in a window',
        sub: 'Inside Fil’s window, not full screen',
        icon: 'app-window',
        on: p.windowed,
        keep: true,
      },
      ...(two == null
        ? []
        : [
            { sep: true },
            { h: 'Two screens' },
            {
              v: 'auto',
              label: 'Presenter view by itself',
              sub: 'Present starts it while a second screen is connected',
              icon: 'screen-share',
              on: p.auto,
              keep: true,
            },
            {
              v: 'swap',
              label: 'Swap screens',
              sub: p.swap
                ? 'Slides on this screen, notes on the other'
                : 'Slides on the other screen, notes on this one',
              icon: 'swap',
              on: p.swap,
              keep: true,
            },
          ]),
    ];
  };
  const playMenu = (anchor) =>
    openMenu(anchor, playItems(), (v) => {
      if (v === 'auto' || v === 'swap' || v === 'windowed') {
        savePresenterPrefs({ [v]: !presenterPrefs()[v] });
        return playItems();
      }
      if (v === 'start') present(D.shownSlides(deck)[0]);
      else if (v === 'presenter') presentWithView();
      else present();
    });
  const grid = view === 'grid';

  return (
    <div
      className={
        'dk-ed' +
        (editable ? '' : ' ro') +
        (grid ? ' gridview' : '') +
        (tool !== 'select' ? ' drawing t-' + tool : '')
      }
    >
      <header className="dk-bar">
        <div className="dk-bar-g">
          <div className="dk-views" role="group" aria-label="View">
            <button
              type="button"
              className={'dk-tb icon' + (!grid ? ' on' : '')}
              aria-pressed={!grid}
              aria-label="Single slide"
              data-tip="Single slide"
              data-key="G"
              onClick={() => setView('slide')}
            >
              <Icon name="square" />
            </button>
            <button
              type="button"
              className={'dk-tb icon' + (grid ? ' on' : '')}
              aria-pressed={grid}
              aria-label="Grid"
              data-tip="Grid"
              data-key="G"
              onClick={() => setView('grid')}
            >
              <Icon name="grid" />
            </button>
          </div>
          {editable && (
            <>
              <span className="dk-sep" />
              <button
                type="button"
                className="dk-tb"
                onClick={(e) => layoutPicker(e.currentTarget)}
                data-tip="New slide"
              >
                <Icon name="plus" />
                <span>Slide</span>
              </button>
              <button
                type="button"
                className="dk-tb"
                onClick={() => setGallery(true)}
                data-tip="Templates"
              >
                <Icon name="slides" />
                <span>Templates</span>
              </button>
              <span className="dk-sep" />
              <button
                type="button"
                className="dk-tb icon"
                aria-label="Undo"
                data-tip="Undo"
                data-key={`${MOD}Z`}
                disabled={!doc.can.undo}
                onClick={doc.undo}
              >
                <Icon name="undo" />
              </button>
              <button
                type="button"
                className="dk-tb icon"
                aria-label="Redo"
                data-tip="Redo"
                data-key={`⇧${MOD}Z`}
                disabled={!doc.can.redo}
                onClick={doc.redo}
              >
                <Icon name="redo" />
              </button>
              <span className="dk-save" aria-live="polite">
                {doc.saving ? 'Saving…' : ''}
              </span>
            </>
          )}
        </div>
        <div className="dk-bar-g">
          <span className="dk-count">
            {index + 1} / {deck.slides.length}
          </span>
          <button
            type="button"
            className="dk-tb"
            disabled={!!exporting}
            onClick={(e) => exportMenu(e.currentTarget)}
          >
            {exporting ? <span className="spin" /> : <Icon name="download" />}
            <span>{exporting ? 'Exporting…' : 'Export'}</span>
          </button>
          <div className="dk-play">
            <button
              type="button"
              className="dk-tb go"
              data-key={`${MOD}↩`}
              data-tip="Present"
              onClick={() => present()}
            >
              <Icon name="play" />
              <span>Present</span>
            </button>
            <button
              type="button"
              className="dk-tb go more"
              aria-label="Present options"
              data-tip="Present options"
              onClick={(e) => playMenu(e.currentTarget)}
            >
              <Icon name="chev-d" />
            </button>
          </div>
        </div>
      </header>

      {!grid && (
        <nav
          className="dk-list"
          ref={listRef}
          aria-label="Slides"
          onPointerDown={() => (area.current = 'list')}
        >
          {deck.slides.map((s, i) => (
            <div
              key={s.id}
              className={
                'dk-th-row' +
                (dragSlide?.to === i ? ' drop-before' : '') +
                (dragSlide?.to === deck.slides.length &&
                i === deck.slides.length - 1
                  ? ' drop-after'
                  : '')
              }
            >
              <span className="dk-th-n">{i + 1}</span>
              <button
                type="button"
                className={
                  'dk-th' +
                  (s.id === slide?.id ? ' on' : '') +
                  (s.skip ? ' skip' : '') +
                  (dragSlide?.id === s.id ? ' lifting' : '')
                }
                aria-label={`Slide ${i + 1}`}
                aria-current={s.id === slide?.id}
                onPointerDown={(e) => onThumbDown(e, s)}
                onContextMenu={(e) => slideMenu(e, s)}
              >
                <SlideThumb
                  deck={deck}
                  slide={s.id === shown?.id ? shown : s}
                  width={thumbW}
                  pic={pic}
                  number={D.slideNumber(deck, s)}
                />
                {s.skip && (
                  <span className="dk-th-skip">
                    <Icon name="eye-off" />
                  </span>
                )}
              </button>
            </div>
          ))}
          {editable && (
            <button
              type="button"
              className="dk-th-add"
              onClick={(e) =>
                layoutPicker(e.currentTarget, deck.slides.length - 1)
              }
            >
              <Icon name="plus" />
              New slide
            </button>
          )}
        </nav>
      )}

      {grid ? (
        <main
          className="dk-gridmain"
          ref={gridRef}
          aria-label="Slides"
          onPointerDown={(e) => e.target === e.currentTarget && setPicked([])}
        >
          <div
            className="dk-grid"
            style={{ '--gw': gridW + 'px' }}
            onPointerDown={(e) => e.target === e.currentTarget && setPicked([])}
          >
            {gridW > 0 &&
              deck.slides.map((s, i) => (
                <div
                  key={s.id}
                  className={
                    'dk-gcell' +
                    (gridDrag && !gridDrag.after && gridDrag.to === i
                      ? ' drop-before'
                      : '') +
                    (gridDrag?.after && gridDrag.to === i + 1
                      ? ' drop-after'
                      : '')
                  }
                >
                  <button
                    type="button"
                    className={
                      'dk-gth' +
                      (picked.includes(s.id) ? ' on' : '') +
                      (s.id === slide?.id ? ' cur' : '') +
                      (s.skip ? ' skip' : '') +
                      (gridDrag?.ids.includes(s.id) ? ' lifting' : '')
                    }
                    aria-label={`Slide ${i + 1}`}
                    aria-pressed={picked.includes(s.id)}
                    onPointerDown={(e) => onGridDown(e, s)}
                    onDoubleClick={() => {
                      goSlide(s.id);
                      setView('slide');
                    }}
                    onContextMenu={(e) => slideMenu(e, s)}
                  >
                    <SlideThumb
                      deck={deck}
                      slide={s}
                      width={gridW}
                      pic={pic}
                      number={D.slideNumber(deck, s)}
                    />
                    {s.skip && (
                      <span className="dk-th-skip">
                        <Icon name="eye-off" />
                      </span>
                    )}
                  </button>
                  <span className="dk-gnum">
                    {i + 1}
                    {s.skip ? <small>Skipped</small> : null}
                  </span>
                </div>
              ))}
            {editable && gridW > 0 && (
              <button
                type="button"
                className="dk-gadd"
                style={{ height: (gridW * D.DECK_H) / D.DECK_W }}
                onClick={(e) =>
                  layoutPicker(e.currentTarget, deck.slides.length - 1)
                }
              >
                <Icon name="plus" />
                New slide
              </button>
            )}
          </div>
        </main>
      ) : (
        <main className="dk-main">
          <div
            ref={boxRef}
            className={'dk-stagebox' + (editable ? ' tools' : '')}
            onDoubleClick={onStageDouble}
            onPointerMove={(e) => {
              const id = e.buttons
                ? hover
                : tool !== 'select'
                  ? null
                  : e.target.closest?.('[data-el]')?.dataset.el || null;
              if (id !== hover) setHover(id);
            }}
            onPointerLeave={() => setHover(null)}
            onPointerDown={(e) => {
              // Outside the slide: nothing picked.
              if (e.target === e.currentTarget) {
                area.current = 'stage';
                setSel([]);
                if (editing) document.activeElement?.blur?.();
              }
            }}
            onDragOver={(e) =>
              editable &&
              e.dataTransfer.types.includes('Files') &&
              e.preventDefault()
            }
            onDrop={(e) => {
              if (!editable) return;
              const files = [...e.dataTransfer.files].filter((f) =>
                f.type.startsWith('image/'),
              );
              if (!files.length) return;
              e.preventDefault();
              const id = e.target.closest?.('[data-el]')?.dataset.el;
              const el =
                id && shown.els.find((x) => x.id === id && x.type === 'image');
              upload(files, el ? el.id : null);
            }}
          >
            {shown && box.w > 0 && (
              <SlideView
                deck={deck}
                slide={shown}
                width={width}
                pic={pic}
                live
                number={D.slideNumber(deck, slide)}
                editing={editing?.id}
                editCell={editing?.cell || null}
                className="dk-stage"
                stageRef={stageRef}
                onPointerDown={onStageDown}
                style={{ visibility: preview ? 'hidden' : undefined }}
              >
                {hover &&
                  !sel.includes(hover) &&
                  !ghost &&
                  (() => {
                    const h = shown.els.find((x) => x.id === hover);
                    return h ? (
                      <div
                        className="dk-hoverbox"
                        style={{
                          left: h.x,
                          top: h.y,
                          width: h.w,
                          height: h.h,
                          transform: h.rot ? `rotate(${h.rot}deg)` : undefined,
                          '--k': k,
                        }}
                      />
                    ) : null;
                  })()}
                {selected.map((e) => frameOf(e, one ? ' one' : ''))}
                {/* What opens a page when it's clicked as the deck is presented. */}
                {shown.els
                  .filter((e) => e.link && e.id !== editing?.id)
                  .map((e) => {
                    const b = D.linkBox(e);
                    // Inside its top right corner; beside a small thing.
                    const small = b.w * k < 72 || b.h * k < 48;
                    // (Its left, at the slide's right edge, which cuts off what's past it.)
                    const before = small && b.x + b.w + 32 / k > D.DECK_W;
                    return (
                      <span
                        key={'link:' + e.id}
                        className={
                          'dk-linkmark' +
                          (small ? ' out' : '') +
                          (before ? ' before' : '')
                        }
                        style={{
                          left: before ? b.x : b.x + b.w,
                          top: small ? b.y + b.h / 2 : b.y,
                          '--k': k,
                        }}
                        aria-hidden="true"
                      >
                        <Icon name="link" />
                      </span>
                    );
                  })}
                {groupBox && (
                  <div
                    className="dk-groupbox"
                    style={{
                      left: groupBox.x,
                      top: groupBox.y,
                      width: groupBox.w,
                      height: groupBox.h,
                      '--k': k,
                    }}
                  >
                    {editable &&
                      HANDLES.map(([h, hx, hy]) => (
                        <span
                          key={h}
                          className={'dk-h h-' + h}
                          data-h={h}
                          style={{
                            left: `${(hx + 1) * 50}%`,
                            top: `${(hy + 1) * 50}%`,
                          }}
                        />
                      ))}
                  </div>
                )}
                {guides?.x != null && (
                  <div
                    className="dk-guide v"
                    style={{ left: guides.x, '--k': k }}
                  />
                )}
                {guides?.y != null && (
                  <div
                    className="dk-guide h"
                    style={{ top: guides.y, '--k': k }}
                  />
                )}
                {marquee && (
                  <div
                    className="dk-marquee"
                    style={{
                      left: marquee.x,
                      top: marquee.y,
                      width: marquee.w,
                      height: marquee.h,
                      '--k': k,
                    }}
                  />
                )}
                {drawing && !drawing.line && (
                  <div
                    className={
                      'dk-drawbox' + (tool === 'ellipse' ? ' round' : '')
                    }
                    style={{
                      left: drawing.x,
                      top: drawing.y,
                      width: drawing.w,
                      height: drawing.h,
                      '--k': k,
                    }}
                  />
                )}
                {drawing?.line && (
                  <svg
                    className="dk-drawline"
                    width={D.DECK_W}
                    height={D.DECK_H}
                    style={{ '--k': k }}
                  >
                    <line
                      x1={drawing.x0}
                      y1={drawing.y0}
                      x2={drawing.x1}
                      y2={drawing.y1}
                    />
                  </svg>
                )}
                {editEl?.type === 'text' && (
                  <TextEditor
                    key={editEl.id}
                    el={editEl}
                    deck={deck}
                    caret={editing.caret}
                    cmd={textCmd}
                    onReady={() => cmdReady((n) => n + 1)}
                    onDone={(text, h) => finishText(editEl, text, h)}
                  />
                )}
                {editEl?.type === 'table' && editing.cell && (
                  <CellEditor
                    key={editEl.id + ':' + editing.cell.join()}
                    el={editEl}
                    deck={deck}
                    cell={editing.cell}
                    k={k}
                    onDone={(text, next) =>
                      finishCell(editEl, editing.cell, text, next)
                    }
                  />
                )}
              </SlideView>
            )}
            {preview && (
              <Present
                key={preview.key}
                deck={deck}
                start={preview.start}
                pic={pic}
                preview
                onClose={() => setPreview(null)}
              />
            )}
            {/* The size of what's picked, while Format (where it's resized) is open. */}
            {one &&
              !editing &&
              !ghost &&
              !preview &&
              editable &&
              tab === 'format' && (
                <SizeTag el={one} k={k} stageRef={stageRef} boxRef={boxRef} />
              )}
            {fbarBox && (
              <DeckFloatBar
                // A new selection starts with its popovers closed.
                key={sel.join()}
                box={fbarBox}
                stage={[box.w, box.h]}
                name={
                  one
                    ? EL_NAMES[one.type] || 'Layer'
                    : `${selected.length} things`
                }
                deck={deck}
                els={selected}
                patch={(fn, note, group) => patchEls(sel, fn, note, group)}
                choosePicture={choosePicture}
                generate={makers ? generateFor : null}
                order={order}
                align={alignSel}
                remove={removeSel}
                duplicate={() => dupSel()}
                cell={cellAt && one && one.id === cellAt.id ? cellAt : null}
                editCell={(el, at) => editCell(el, at)}
                openLink={linkAsk}
                onOpened={() => setLinkAsk(false)}
                retake={
                  bridge?.site
                    ? (el) => readSite(el, live.current.slide.id, true)
                    : null
                }
                onHover={(on) => on && setHover(null)}
                // Ask: the agent, about what's picked.
                onAsk={
                  ag && !ag.why
                    ? (words) => {
                        setTab('agent');
                        agent.send(words);
                      }
                    : null
                }
                askTip={
                  agent.price
                    ? `Send to the agent · up to ${money(agent.price)} a reply`
                    : 'Send to the agent'
                }
                menu={() => [
                  { v: 'dup', label: 'Duplicate', icon: 'dup', kbd: '⌘D' },
                  { v: 'front', label: 'Bring to front', icon: 'front' },
                  { v: 'back', label: 'Send to back', icon: 'back' },
                  { v: 'del', label: 'Delete', icon: 'trash', kbd: '⌫' },
                  { sep: true },
                  ...(tab !== 'format'
                    ? [{ v: 'fb:inspect', label: 'Show in Format' }]
                    : []),
                  { v: 'fb:hide', label: 'Hide this bar' },
                ]}
                onMenu={(v) => {
                  if (v === 'dup') dupSel();
                  else if (v === 'front' || v === 'back') order(v);
                  else if (v === 'del') removeSel();
                  else if (v === 'fb:inspect') setTab('format');
                  else if (v === 'fb:hide') {
                    showFbar(false);
                    toast(
                      'Options by the selection are off. Turn them on again in View, in the Fil menu.',
                      { quiet: true },
                    );
                  }
                }}
              />
            )}
            {editable && !preview && (
              <div
                className="dk-tools"
                role="toolbar"
                aria-label="Tools"
                onPointerDown={(e) => e.stopPropagation()}
              >
                {TOOLS.map((x) => (
                  <button
                    key={x.v}
                    type="button"
                    className={'dk-tool' + (tool === x.v ? ' on' : '')}
                    aria-pressed={tool === x.v}
                    aria-label={x.tip}
                    data-tip={x.tip}
                    data-key={x.key}
                    onClick={() => setTool(x.v)}
                  >
                    <Icon name={x.icon} />
                  </button>
                ))}
                <button
                  type="button"
                  className={
                    'dk-tool' +
                    (SHAPE_MENU.some((m) => m.v === tool) ? ' on' : '')
                  }
                  aria-label="More shapes"
                  data-tip="More shapes"
                  onClick={(e) =>
                    openMenu(e.currentTarget, SHAPE_MENU, (v) => setTool(v))
                  }
                >
                  <Icon name="shapes" />
                </button>
                <span className="dk-tools-sep" />
                <button
                  type="button"
                  className="dk-tool"
                  aria-label="Picture"
                  data-tip="Picture"
                  onClick={(e) => choosePicture(e.currentTarget)}
                >
                  <Icon name="image" />
                </button>
                <button
                  type="button"
                  className="dk-tool"
                  aria-label="Table"
                  data-tip="Table"
                  onClick={addTable}
                >
                  <Icon name="table" />
                </button>
                <button
                  type="button"
                  className="dk-tool"
                  aria-label="Chart"
                  data-tip="Chart"
                  onClick={(e) =>
                    openMenu(e.currentTarget, CHART_MENU, addChart)
                  }
                >
                  <Icon name="chart" />
                </button>
                <button
                  type="button"
                  className="dk-tool"
                  aria-label="Browser"
                  data-tip="Browser"
                  onClick={(e) =>
                    openMenu(e.currentTarget, FRAME_MENU, addBrowser)
                  }
                >
                  <Icon name="globe" />
                </button>
              </div>
            )}
          </div>
          <div className={'dk-notes' + (notesOpen ? '' : ' shut')}>
            <button
              type="button"
              className="dk-notes-h"
              aria-expanded={notesOpen}
              onClick={() => setNotesOpen((o) => !o)}
            >
              <Icon name={notesOpen ? 'chev-d' : 'chev-r'} />
              Presenter notes
            </button>
            {notesOpen && slide && (
              <NotesField
                key={slide.id}
                value={slide.notes || ''}
                readOnly={!editable}
                onChange={(v) =>
                  set(
                    (d) =>
                      D.editSlide(d, slide.id, (s) => ({ ...s, notes: v })),
                    'Edited notes',
                    'notes:' + slide.id,
                  )
                }
              />
            )}
          </div>
        </main>
      )}

      <aside className="dk-insp" aria-label="Inspector">
        <div className="dk-tabs" role="tablist">
          {[
            ['format', 'Format'],
            ['animate', 'Animate'],
            ...(ag ? [['agent', 'Agent']] : []),
          ].map(([v, l]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={tab === v}
              className={tab === v ? 'on' : ''}
              onClick={() => setTab(v)}
            >
              {l}
            </button>
          ))}
        </div>
        {tab === 'agent' && ag ? (
          <DeckAgent
            agent={agent}
            a={ag}
            picked={selected.map((e) =>
              e.type === 'text'
                ? D.plainText(e.text).trim().slice(0, 40) || 'Text'
                : EL_NAMES[e.type] || 'Layer',
            )}
            onUnpick={() => setSel([])}
            on={{ slide: index + 1, whole: agentWhole }}
            onWhole={setAgentWhole}
            locked={!editable}
            canUndo={(step) => !!step && agentSteps.current.get(step) === deck}
            onUndo={(step) =>
              agentSteps.current.get(step) === deck && doc.undo()
            }
          />
        ) : (
          <div className="dk-insp-b">
            <MissingFonts
              names={missingFonts}
              onReplace={
                editable
                  ? (from, to) =>
                      set(
                        (d) => D.replaceFont(d, from, to),
                        `Replaced ${from} with ${to}`,
                      )
                  : undefined
              }
            />
            {slide && (
              <Inspector
                tab={tab}
                deck={deck}
                slide={shown}
                index={index}
                selected={selected}
                editable={editable}
                editing={!!editing}
                textCmd={textCmd}
                set={set}
                change={change}
                patchEls={patchEls}
                order={order}
                align={alignSel}
                remove={removeSel}
                duplicate={() => dupSel()}
                choosePicture={choosePicture}
                generate={makers ? generateFor : null}
                pic={pic}
                select={setSel}
                cell={
                  cellAt && sel.length === 1 && sel[0] === cellAt.id
                    ? cellAt
                    : null
                }
                editCell={(el, at) => editCell(el, at)}
                linkFocus={linkFocus}
                onLinkFocused={() => setLinkFocus(false)}
                retake={
                  bridge?.site ? (el) => readSite(el, slide.id, true) : null
                }
                preview={(start) => {
                  setView('slide');
                  setPreview({ key: Date.now(), start });
                }}
              />
            )}
          </div>
        )}
      </aside>

      <input
        ref={fileIn}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const into = e.target.dataset.into || null;
          upload(e.target.files, into);
          e.target.value = '';
        }}
      />
      {gallery && (
        <TemplateGallery
          deck={deck}
          onUse={addFromTemplate}
          onClose={() => setGallery(false)}
        />
      )}
      {gen && makers && (
        <GeneratePop
          anchor={gen.at}
          el={gen.el}
          makers={makers}
          onMake={startMake}
          onClose={() => setGen(null)}
        />
      )}
      {picker && (
        <ImagePicker
          library={bridge?.library?.() || []}
          onUpload={uploadPicked}
          onPick={pickedPicture}
          onClose={() => setPicker(null)}
        />
      )}
      {playing != null && (
        <Present
          deck={deck}
          start={playing}
          pic={pic}
          onAt={(n) => {
            const s = D.shownSlides(deck)[n];
            if (s) goSlide(s.id);
          }}
          onClose={endShow}
          audience={!!audience || pvHere}
          screen={audience?.screen || null}
          ctl={showCtl}
          onState={setShowAt}
          onPresenter={audience && !pwin ? reopenPresenter : null}
          box={showRef.current?.slides || null}
          win={swapped && pwin ? pwin : window}
          onView={showRef.current && !audience ? viewHere : null}
          onWindow={showRef.current && !audience ? inWindow : null}
          stay={stay}
          two={two}
          onPush={showRef.current && !audience ? pushSlides : null}
          quiet={pvHere}
          share={share?.stream || null}
          shareOn={roomSeesShare(share, pvAway)}
          onShareHide={() => setShare((x) => x && { ...x, shown: false })}
          shareShown={!!share?.shown}
          onShareShow={(on) => setShare((x) => x && { ...x, shown: on })}
          workspaceId={asset?.workspace_id || null}
        />
      )}
      {(pwin || pvHere) &&
        showAt &&
        playing != null &&
        showRef.current?.view && (
          <PresenterView
            win={pvHere || swapped ? window : pwin}
            box={showRef.current.view}
            deck={deck}
            pic={pic}
            at={showAt}
            ctl={showCtl}
            onEnd={endShow}
            screens={
              audience?.screen || audience?.you
                ? {
                    slides: swapped ? audience.you : audience.screen,
                    you: swapped ? audience.screen : audience.you,
                  }
                : null
            }
            onSwap={swapScreens}
            onSlidesWindow={slidesWindowed}
            onSlidesFull={slidesFull}
            here={pvHere}
            onAudience={() => viewHere('audience')}
            onWindow={pvHere ? inWindow : null}
            onApart={pvHere ? viewApart : null}
            two={two}
            onPush={pushSlides}
            share={share}
            shareSeen={roomSeesShare(share, pvAway)}
            onShare={shareScreen}
            onShareShow={(on) => setShare((x) => x && { ...x, shown: on })}
            onShareStop={stopShare}
            room={swapped && pwin ? pwin : window}
          />
        )}
    </div>
  );
}

/** Whether the window is narrow enough for the small slide list. */
function useNarrow(q = '(max-width: 1100px)') {
  const [on, setOn] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return on;
}

/** A layout in the New slide picker: a slide in it, in the deck's theme. */
function LayoutTile({ deck, layout, onPick }) {
  const s = useMemo(
    () => D.makeSlide(deck, layout.id, null, new Set()),
    [deck.theme, deck.look, deck.mode, deck.fonts, layout.id],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button type="button" className="dk-lt" onClick={onPick}>
      <SlideView deck={deck} slide={s} width={132} still />
      <span>{layout.name}</span>
    </button>
  );
}

/** A box's size and place, under it while it's picked. */
function SizeTag({ el, k, stageRef, boxRef }) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const s = stageRef.current?.getBoundingClientRect();
    const b = boxRef.current?.getBoundingClientRect();
    if (!s || !b) return;
    setPos({
      left: s.left - b.left + (el.x + el.w / 2) * k,
      top: s.top - b.top + (el.y + el.h) * k + 10,
    });
  }, [el, k, stageRef, boxRef]);
  if (!pos || el.rot) return null;
  return (
    <span className="dk-size" style={pos}>
      {Math.round(el.w)} × {Math.round(el.h)}
    </span>
  );
}

/** A slide's presenter notes, saved as they're typed (one undo step a
    run of typing). */
function NotesField({ value, onChange, readOnly }) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  return (
    <textarea
      className="dk-notes-ta"
      value={text}
      readOnly={readOnly}
      placeholder={
        readOnly
          ? 'No notes'
          : 'Notes for this slide, shown while presenting (S)'
      }
      spellCheck
      onFocus={() => (typing.current = true)}
      onBlur={() => {
        typing.current = false;
        if (text !== value) onChange(text);
      }}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value);
      }}
      onKeyDown={(e) => e.stopPropagation()}
    />
  );
}
