import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Icon, useUI } from './ui.jsx';
import { docText, docWholeReady, onDocText } from './docTexts.js';
import { TEXT_BYTES, bytesOf, isLongDoc } from './longDocs.js';
import {
  MIN_COL,
  MIN_ROW,
  TABLE_COLORS,
  cellRuns,
  colCells,
  duplicateCol,
  duplicateRow,
  followCell,
  insertCol,
  insertRow,
  layoutOf,
  moveCol,
  moveRow,
  pasteGrid,
  rawOffset,
  readGrid,
  readHtmlGrid,
  readTable,
  removeCol,
  removeRow,
  rowCells,
  setAlign,
  setCell,
  setFill,
  sortRows,
  tableCsv,
  tableSize,
  tableTsv,
  writeTable,
} from './table.js';
import './table.css';

/* A table node on the canvas (table.js), as FigJam's: click a cell to
   type in it (Tab to the next, a new row after the last), drag a
   column's right border or a row's bottom border to size it, the dots
   between rows and columns to add one there, and a row's or column's
   grip for what else it can do. Each change is saved to its latest table
   as one step to undo (WorkspaceCanvas `tableEdit`); typing a moment after
   it stops, a long table's (longDocs.js) as the cell is left, since each
   save is a new version of its file. */

// The colours as their menu shows them (table.css draws the cells).
const HEX = {
  gray: '#8e8e93',
  red: '#ff453a',
  orange: '#ff9f0a',
  yellow: '#ffd60a',
  green: '#30d158',
  teal: '#40c8e0',
  blue: '#0a84ff',
  purple: '#bf5af2',
  pink: '#ff375f',
};
const NAMES = {
  gray: 'Grey',
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  teal: 'Teal',
  blue: 'Blue',
  purple: 'Purple',
  pink: 'Pink',
};
/** The Colour submenu, `now` ticked (null for none, false for several). */
const colourItems = (now) => [
  {
    v: 'fill:',
    label: 'None',
    icon: <i className="lv-tb-sw none" />,
    on: now === null,
  },
  ...TABLE_COLORS.map((c) => ({
    v: 'fill:' + c,
    label: NAMES[c],
    icon: <i className="lv-tb-sw" style={{ background: HEX[c] }} />,
    on: now === c,
  })),
];
/** The one colour all of `cells` share (null for none), else false. */
const sharedFill = (L, cells) => {
  const set = new Set(cells.map(([r, c]) => L.fills[`${r}:${c}`] || ''));
  return set.size === 1 ? [...set][0] || null : false;
};

const parseHtml = (html) => new DOMParser().parseFromString(html, 'text/html');

/** How many letters into element `el`'s words the point `x`, `y` is, or
    null when it's not on them. */
function caretAt(el, x, y) {
  const p = document.caretPositionFromPoint?.(x, y);
  const r = p
    ? { node: p.offsetNode, offset: p.offset }
    : document.caretRangeFromPoint
      ? (({ startContainer: node, startOffset: offset } = {}) =>
          node && { node, offset })(document.caretRangeFromPoint(x, y) || {})
      : null;
  if (!r || !el.contains(r.node)) return null;
  // The words from its start to there.
  const range = document.createRange();
  range.setStart(el, 0);
  range.setEnd(r.node, r.offset);
  return range.toString().length;
}

/** A cell's words as they read: **bold**, *italic*, `code` and ~~struck~~
    shown, their marks not. */
function CellText({ text }) {
  return cellRuns(text).map((r, i) => (
    <span
      key={i}
      className={
        r.b ? 'b' : r.i ? 'i' : r.code ? 'code' : r.s ? 's' : undefined
      }
    >
      {r.text}
    </span>
  ));
}

const sizes =
  typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content');

/** Typing in a cell: `value` with the caret `at`, `save(text)` a moment
    after typing stops (only as it's left, `late`), `move(way)` to the
    next, previous, upper or lower cell, `done()` as Escape leaves it, and
    `paste(grid)` for cells copied from a spreadsheet. */
function CellEditor({
  value,
  at,
  late,
  save,
  preview,
  move,
  done,
  paste,
  align,
}) {
  const ref = useRef(null);
  const [v, setV] = useState(value);
  const saved = useRef(value),
    timer = useRef(0);
  const live = useRef(null);
  live.current = { v, save };
  const flush = () => {
    clearTimeout(timer.current);
    const { v: now, save: put } = live.current;
    if (now === saved.current) return;
    saved.current = now;
    put(now);
  };
  const fit = () => {
    const el = ref.current;
    if (!el || sizes) return;
    el.style.height = '0px';
    el.style.height = el.scrollHeight + 'px';
  };
  useLayoutEffect(() => {
    const el = ref.current;
    el.focus({ preventScroll: true });
    const p = Math.min(at ?? el.value.length, el.value.length);
    el.setSelectionRange(p, p);
    fit();
    // Saved as it's left, whichever way.
    return flush;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(fit, [v]);
  const change = (next) => {
    setV(next);
    preview(next);
    clearTimeout(timer.current);
    if (!late) timer.current = setTimeout(flush, 900);
  };
  // **Bold** or *italic* around what's picked (or the marks to type in).
  const wrap = (mark) => {
    const el = ref.current,
      a = el.selectionStart,
      b = el.selectionEnd;
    const inner = v.slice(a, b);
    const on =
      inner.startsWith(mark) &&
      inner.endsWith(mark) &&
      inner.length >= mark.length * 2;
    const next =
      v.slice(0, a) +
      (on ? inner.slice(mark.length, -mark.length) : mark + inner + mark) +
      v.slice(b);
    change(next);
    requestAnimationFrame(() => {
      const d = on ? -mark.length : mark.length;
      el.setSelectionRange(a + (on ? 0 : d), b + (on ? 2 * d : d));
    });
  };
  const onKeyDown = (e) => {
    const el = e.currentTarget;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Tab') {
      e.preventDefault();
      flush();
      move(e.shiftKey ? 'prev' : 'next');
    } else if (e.key === 'Escape' || (e.key === 'Enter' && mod)) {
      e.preventDefault();
      flush();
      done();
    } else if (
      e.key === 'ArrowUp' &&
      !e.shiftKey &&
      !mod &&
      !e.altKey &&
      el.selectionStart === el.selectionEnd &&
      !v.slice(0, el.selectionStart).includes('\n')
    ) {
      e.preventDefault();
      flush();
      move('up');
    } else if (
      e.key === 'ArrowDown' &&
      !e.shiftKey &&
      !mod &&
      !e.altKey &&
      el.selectionStart === el.selectionEnd &&
      !v.slice(el.selectionEnd).includes('\n')
    ) {
      e.preventDefault();
      flush();
      move('down');
    } else if (mod && !e.shiftKey && (e.key === 'b' || e.key === 'i')) {
      e.preventDefault();
      wrap(e.key === 'b' ? '**' : '*');
    }
  };
  const onPaste = (e) => {
    const cd = e.clipboardData;
    const grid =
      readHtmlGrid(cd?.getData('text/html'), parseHtml) ||
      readGrid(cd?.getData('text/plain'));
    if (!grid || (grid.length < 2 && grid[0].length < 2)) return;
    e.preventDefault();
    flush();
    paste(grid);
  };
  return (
    <textarea
      ref={ref}
      className="lv-tb-ta"
      value={v}
      rows={1}
      spellCheck
      aria-label="Cell"
      style={align ? { textAlign: align } : undefined}
      onChange={(e) => change(e.target.value)}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onBlur={() => {
        flush();
        done();
      }}
    />
  );
}

/** Table node `n` on the canvas: its cells to type in and its rows and
    columns to size, add, move, colour and remove, where `editable`.
    `autoFocus`: typing in its first cell as it's made. */
export function TableTile({ n, editable, act, autoFocus = false }) {
  const { openMenu } = useUI();
  const root = useRef(null),
    grid = useRef(null);
  // A long table's whole text, once it's been read.
  const [, heard] = useReducer((x) => x + 1, 0);
  useEffect(() => onDocText(heard), []);
  const long = isLongDoc(n.c);
  const own = docWholeReady(n.c) ? docText(n.c) : null;
  const ui = useUI();
  // The cell typed in ({ r, c, at, k }), and the row or column picked for
  // its menu ({ row } or { col }). Each time typing starts in a cell is
  // `k`: where that cell is now (`at`, as rows move around it) and what's
  // been typed in it.
  const [edit, setEdit] = useState(null);
  const seq = useRef(0),
    places = useRef(new Map()),
    drafts = useRef(new Map()),
    lost = useRef(new Set());
  const begin = (e) => {
    const k = ++seq.current;
    places.current.set(k, { r: e.r, c: e.c });
    return { ...e, k };
  };
  const [pick, setPick] = useState(null);
  const [hover, setHover] = useState(null);
  // While something's typed here, the table as it was until a new version of
  // a long one is read (its cell keeps what's typed in it).
  const shown = useRef(null);
  const text = own ?? (edit ? shown.current : null);
  shown.current = text;
  const t = useMemo(() => (text == null ? null : readTable(text)), [text]);
  const L = t ? layoutOf(n.c, t) : null;
  // The cell typed in, followed as rows and columns around it are added,
  // moved or taken away meanwhile (followCell): what's typed goes into it
  // wherever it's gone, and, its row gone, nowhere.
  const [seen, setSeen] = useState(t);
  if (t !== seen) {
    setSeen(t);
    if (edit && seen && t) {
      const to = followCell(seen, t, edit.r, edit.c);
      if (!to) {
        places.current.delete(edit.k);
        setEdit(null);
      } else if (to.r !== edit.r || to.c !== edit.c) {
        places.current.set(edit.k, to);
        setEdit({ ...edit, ...to, at: null });
      }
    }
  }
  // Each row's top and height in the table, as drawn.
  const [rowsAt, setRowsAt] = useState([]);
  const measure = () => {
    const el = grid.current;
    if (!el) return;
    const next = [...el.rows].map((tr) => [tr.offsetTop, tr.offsetHeight]);
    setRowsAt((cur) =>
      cur.length === next.length &&
      cur.every((x, i) => x[0] === next[i][0] && x[1] === next[i][1])
        ? cur
        : next,
    );
  };
  useLayoutEffect(measure);
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [!!t]);
  // A pick lets go when the pointer goes down anywhere else, and hears its
  // keys while it's there.
  const pickKey = useRef(null);
  useEffect(() => {
    if (!pick) return;
    const away = (e) =>
      !e.target.closest?.('.menu') &&
      !root.current?.contains(e.target) &&
      setPick(null);
    const key = (e) => pickKey.current?.(e);
    document.addEventListener('pointerdown', away, true);
    // (Before an open menu hears Escape and closes.)
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [pick]);
  // Not typing when it can't be changed any more; typing in its first cell
  // as it's made, or as Enter picks it on the canvas.
  useEffect(() => {
    if (!editable) setEdit(null);
  }, [editable]);
  useEffect(() => {
    if (autoFocus && editable) setEdit((cur) => cur || begin({ r: 0, c: 0 }));
  }, [autoFocus, editable]);
  if (!t) return <div className="lv-tb lv-tb-wait" aria-busy="true" />;

  const rows = t.cells.length,
    cols = t.cells[0].length;
  const sum = L.cols.reduce((a, b) => a + b, 0);
  // Where each column's right border is, as a share of the table.
  const edges = L.cols
    .reduce((acc, w) => [...acc, (acc.at(-1) || 0) + w], [])
    .map((x) => (x / sum) * 100);

  const change = (fn, key = null, from = null) =>
    act('tableEdit', n.id, fn, key, from);
  const typeIn = (r, c, v) =>
    change(
      (t2, L2) => ({ t: setCell(t2, r, c, v), L: L2 }),
      `table:${n.id}:${r}:${c}`,
    );
  // What's typed in typing `k`, into its cell wherever that is now.
  const typeAt = (k, v) => {
    const p = places.current.get(k);
    if (p) return typeIn(p.r, p.c, v);
    if (!lost.current.has(k))
      ui.toast('Someone deleted the row you were typing in.', { quiet: true });
    lost.current.add(k);
  };
  const moveFrom = (r, c, way) => {
    if (way === 'next') {
      if (c + 1 < cols) return setEdit(begin({ r, c: c + 1 }));
      if (r + 1 >= rows) change((t2, L2) => insertRow(t2, L2, t2.cells.length));
      return setEdit(begin({ r: r + 1, c: 0 }));
    }
    if (way === 'prev') {
      if (c > 0) return setEdit(begin({ r, c: c - 1 }));
      if (r > 0) return setEdit(begin({ r: r - 1, c: cols - 1 }));
      return;
    }
    if (way === 'up' && r > 0) setEdit(begin({ r: r - 1, c, at: 0 }));
    if (way === 'down' && r + 1 < rows) setEdit(begin({ r: r + 1, c, at: 0 }));
  };
  /** The canvas's zoom where the table is drawn. */
  const zoom = () => {
    const el = root.current;
    return el && el.offsetWidth
      ? el.getBoundingClientRect().width / el.offsetWidth
      : 1;
  };

  /* ---------- sizing ---------- */

  // A column's right border, or a row's bottom one, dragged: the table as
  // wide (or as tall) as it comes out, shown as it moves, saved as it's let
  // go, one step to undo.
  const startSize = (e, kind, i) => {
    if (!editable || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const k = zoom(),
      from = n.c,
      x0 = e.clientX,
      y0 = e.clientY;
    // As drawn now: the columns at the node's width.
    const scale = root.current.offsetWidth / sum;
    const cols0 = L.cols.map((w) => w * scale);
    const h0 = rowsAt[i]?.[1] || MIN_ROW;
    let out = null;
    const onMove = (ev) => {
      if (kind === 'col') {
        const w = Math.max(
          MIN_COL,
          Math.round(cols0[i] + (ev.clientX - x0) / k),
        );
        const next = cols0.map((x, j) => Math.round(j === i ? w : x));
        out = { cols: next, w: next.reduce((a, b) => a + b, 0) };
      } else {
        const rowH = L.rowH.map((x, j) =>
          j === i
            ? Math.max(MIN_ROW, Math.round(h0 + (ev.clientY - y0) / k))
            : x,
        );
        out = { rowH };
      }
      act('tableStage', n.id, out);
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      if (!out) return;
      const got = out;
      change(
        (t2, L2) => ({
          t: t2,
          L: { ...L2, ...(got.cols ? { cols: got.cols } : { rowH: got.rowH }) },
        }),
        null,
        from,
      );
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  };
  // Double-clicked, a row's border lets it be as tall as its words.
  const fitRow = (i) =>
    editable &&
    L.rowH[i] &&
    change((t2, L2) => ({
      t: t2,
      L: { ...L2, rowH: L2.rowH.map((x, j) => (j === i ? 0 : x)) },
    }));

  /* ---------- menus ---------- */

  const run = (fn) => {
    setPick(null);
    change(fn);
  };
  const colMenu = (c, anchor) => {
    setPick({ col: c });
    root.current?.focus({ preventScroll: true });
    openMenu(
      anchor,
      [
        {
          v: 'left',
          label: 'Insert column left',
          icon: 'arrow-l',
          disabled: !editable,
        },
        {
          v: 'right',
          label: 'Insert column right',
          icon: 'arrow-r',
          disabled: !editable,
        },
        { sep: 1 },
        {
          v: 'asc',
          label: 'Sort A → Z',
          icon: 'arrow-d',
          disabled: !editable || rows < 2,
        },
        {
          v: 'desc',
          label: 'Sort Z → A',
          icon: 'arrow-u',
          disabled: !editable || rows < 2,
        },
        {
          label: 'Align',
          icon:
            t.align[c] === 'center'
              ? 'txt-c'
              : t.align[c] === 'right'
                ? 'txt-r'
                : 'txt-l',
          disabled: !editable,
          items: [
            {
              v: 'align:',
              label: 'Left',
              icon: 'txt-l',
              on: !t.align[c] || t.align[c] === 'left',
            },
            {
              v: 'align:center',
              label: 'Centre',
              icon: 'txt-c',
              on: t.align[c] === 'center',
            },
            {
              v: 'align:right',
              label: 'Right',
              icon: 'txt-r',
              on: t.align[c] === 'right',
            },
          ],
        },
        {
          label: 'Colour',
          icon: 'droplet',
          disabled: !editable,
          items: colourItems(sharedFill(L, colCells(t, c))),
        },
        { sep: 1 },
        {
          v: 'moveL',
          label: 'Move left',
          icon: 'chev-l',
          disabled: !editable || c === 0,
        },
        {
          v: 'moveR',
          label: 'Move right',
          icon: 'chev-r',
          disabled: !editable || c === cols - 1,
        },
        {
          v: 'dup',
          label: 'Duplicate column',
          icon: 'dup',
          disabled: !editable,
        },
        {
          v: 'del',
          label: 'Delete column',
          icon: 'trash',
          danger: true,
          disabled: !editable || cols < 2,
        },
      ],
      (v) => {
        const [what, how] = String(v).split(':');
        if (what === 'left' || what === 'right')
          return run((t2, L2) =>
            insertCol(t2, L2, c + (what === 'right' ? 1 : 0)),
          );
        if (what === 'asc' || what === 'desc')
          return run((t2, L2) => sortRows(t2, L2, c, what === 'desc'));
        if (what === 'align')
          return run((t2, L2) => ({ t: setAlign(t2, c, how), L: L2 }));
        if (what === 'fill')
          return run((t2, L2) => ({
            t: t2,
            L: setFill(L2, colCells(t2, c), how || null),
          }));
        if (what === 'moveL' || what === 'moveR')
          return run((t2, L2) =>
            moveCol(t2, L2, c, c + (what === 'moveR' ? 1 : -1)),
          );
        if (what === 'dup') return run((t2, L2) => duplicateCol(t2, L2, c));
        if (what === 'del') return run((t2, L2) => removeCol(t2, L2, c));
      },
    );
  };
  const rowMenu = (r, anchor) => {
    setPick({ row: r });
    root.current?.focus({ preventScroll: true });
    openMenu(
      anchor,
      [
        {
          v: 'above',
          label: 'Insert row above',
          icon: 'arrow-u',
          disabled: !editable,
        },
        {
          v: 'below',
          label: 'Insert row below',
          icon: 'arrow-d',
          disabled: !editable,
        },
        { sep: 1 },
        ...(r === 0
          ? [
              {
                v: 'head',
                label: 'Header row',
                icon: 'heading',
                on: L.head,
                disabled: !editable,
              },
            ]
          : []),
        {
          label: 'Colour',
          icon: 'droplet',
          disabled: !editable,
          items: colourItems(sharedFill(L, rowCells(t, r))),
        },
        ...(L.rowH[r]
          ? [
              {
                v: 'fit',
                label: 'Fit to its words',
                icon: 'fit',
                disabled: !editable,
              },
            ]
          : []),
        { sep: 1 },
        {
          v: 'up',
          label: 'Move up',
          icon: 'chev-u',
          disabled: !editable || r === 0,
        },
        {
          v: 'down',
          label: 'Move down',
          icon: 'chev-d',
          disabled: !editable || r === rows - 1,
        },
        { v: 'dup', label: 'Duplicate row', icon: 'dup', disabled: !editable },
        {
          v: 'del',
          label: 'Delete row',
          icon: 'trash',
          danger: true,
          disabled: !editable || rows < 2,
        },
      ],
      (v) => {
        const [what, how] = String(v).split(':');
        if (what === 'above' || what === 'below')
          return run((t2, L2) =>
            insertRow(t2, L2, r + (what === 'below' ? 1 : 0)),
          );
        if (what === 'head')
          return run((t2, L2) => ({ t: t2, L: { ...L2, head: !L2.head } }));
        if (what === 'fill')
          return run((t2, L2) => ({
            t: t2,
            L: setFill(L2, rowCells(t2, r), how || null),
          }));
        if (what === 'fit') return fitRow(r);
        if (what === 'up' || what === 'down')
          return run((t2, L2) =>
            moveRow(t2, L2, r, r + (what === 'down' ? 1 : -1)),
          );
        if (what === 'dup') return run((t2, L2) => duplicateRow(t2, L2, r));
        if (what === 'del') return run((t2, L2) => removeRow(t2, L2, r));
      },
    );
  };
  // A cell right-clicked: its colour, and its row's and column's changes.
  const cellMenu = (e, r, c) => {
    e.stopPropagation();
    // In the words being typed: the browser's own menu (spelling, Paste).
    if (e.target.closest('textarea')) return;
    e.preventDefault();
    if (!editable) return;
    openMenu(
      { x: e.clientX, y: e.clientY },
      [
        {
          label: 'Colour',
          icon: 'droplet',
          items: colourItems(L.fills[`${r}:${c}`] || null),
        },
        {
          v: 'clear',
          label: 'Clear cell',
          icon: 'x',
          disabled: !t.cells[r][c],
        },
        { sep: 1 },
        { v: 'above', label: 'Insert row above', icon: 'arrow-u' },
        { v: 'below', label: 'Insert row below', icon: 'arrow-d' },
        { v: 'left', label: 'Insert column left', icon: 'arrow-l' },
        { v: 'right', label: 'Insert column right', icon: 'arrow-r' },
        { sep: 1 },
        {
          v: 'delRow',
          label: 'Delete row',
          icon: 'trash',
          danger: true,
          disabled: rows < 2,
        },
        {
          v: 'delCol',
          label: 'Delete column',
          icon: 'trash',
          danger: true,
          disabled: cols < 2,
        },
      ],
      (v) => {
        const [what, how] = String(v).split(':');
        if (what === 'fill')
          return run((t2, L2) => ({
            t: t2,
            L: setFill(L2, [[r, c]], how || null),
          }));
        if (what === 'clear')
          return run((t2, L2) => ({ t: setCell(t2, r, c, ''), L: L2 }));
        if (what === 'above' || what === 'below')
          return run((t2, L2) =>
            insertRow(t2, L2, r + (what === 'below' ? 1 : 0)),
          );
        if (what === 'left' || what === 'right')
          return run((t2, L2) =>
            insertCol(t2, L2, c + (what === 'right' ? 1 : 0)),
          );
        if (what === 'delRow') return run((t2, L2) => removeRow(t2, L2, r));
        if (what === 'delCol') return run((t2, L2) => removeCol(t2, L2, c));
      },
    );
  };
  // A row or column picked: Delete takes it away, Enter types in its first
  // cell, Escape lets it go (wherever the focus is: the canvas leaves these
  // keys to a table with a pick). An open menu takes Escape first.
  pickKey.current = (e) => {
    if (!pick || e.defaultPrevented || document.querySelector('.menu.on'))
      return;
    if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      if (pick.row != null && rows > 1)
        run((t2, L2) => removeRow(t2, L2, pick.row));
      if (pick.col != null && cols > 1)
        run((t2, L2) => removeCol(t2, L2, pick.col));
    } else if (e.key === 'Enter' && editable) {
      e.preventDefault();
      setEdit(begin({ r: pick.row ?? 0, c: pick.col ?? 0 }));
      setPick(null);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setPick(null);
      root.current?.blur();
    }
  };

  const onClickCell = (e, r, c) => {
    if (!editable || e.button !== 0 || e.target.closest('textarea')) return;
    const words = e.currentTarget.querySelector('.lv-tb-words');
    const shown = words && caretAt(words, e.clientX, e.clientY);
    setPick(null);
    setEdit(
      begin({
        r,
        c,
        at: shown == null ? null : rawOffset(t.cells[r][c], shown),
      }),
    );
  };
  const late = long || bytesOf(text) > TEXT_BYTES * 0.9;
  const head = L.head;
  const picked = (r, c) => (pick?.row === r || pick?.col === c ? ' on' : '');
  const showRow = pick?.row ?? hover?.r,
    showCol = pick?.col ?? hover?.c;
  return (
    <div
      ref={root}
      className={'lv-tb' + (editable ? ' can' : '') + (head ? ' head' : '')}
      tabIndex={-1}
      data-picking={pick ? '' : undefined}
      onPointerMove={(e) => {
        const td = e.target.closest?.('td[data-r]');
        if (!td) return;
        const r = +td.dataset.r,
          c = +td.dataset.c;
        if (hover?.r !== r || hover?.c !== c) setHover({ r, c });
      }}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <table
        ref={grid}
        className="lv-tb-grid"
        style={L.h ? { height: L.h } : undefined}
      >
        <colgroup>
          {L.cols.map((w, i) => (
            <col key={i} style={{ width: `${(w / sum) * 100}%` }} />
          ))}
        </colgroup>
        <tbody>
          {t.cells.map((row, r) => (
            <tr
              key={r}
              className={r === 0 && head ? 'lv-tb-h' : undefined}
              style={L.rowH[r] ? { height: L.rowH[r] } : undefined}
            >
              {row.map((v, c) => {
                const typing = edit?.r === r && edit?.c === c;
                return (
                  <td
                    key={c}
                    data-r={r}
                    data-c={c}
                    data-fill={L.fills[`${r}:${c}`] || undefined}
                    className={(typing ? 'typing' : '') + picked(r, c)}
                    style={t.align[c] ? { textAlign: t.align[c] } : undefined}
                    onClick={(e) => onClickCell(e, r, c)}
                    onContextMenu={(e) => cellMenu(e, r, c)}
                  >
                    {typing ? (
                      <CellEditor
                        key={edit.k}
                        value={drafts.current.get(edit.k) ?? v}
                        at={edit.at}
                        late={late}
                        align={t.align[c]}
                        save={(
                          (k) => (next) =>
                            typeAt(k, next)
                        )(edit.k)}
                        preview={(next) => {
                          drafts.current.set(edit.k, next);
                          // (What's typed may suggest another kind of node for it.)
                          const all =
                            !long && writeTable(setCell(t, r, c, next));
                          if (all && all.length <= 2000)
                            act('previewText', n.id, 'text', all);
                        }}
                        move={(way) => moveFrom(r, c, way)}
                        done={() =>
                          setEdit((cur) =>
                            cur?.r === r && cur?.c === c ? null : cur,
                          )
                        }
                        paste={(cells) => {
                          change((t2, L2) => pasteGrid(t2, L2, r, c, cells));
                          setEdit(null);
                        }}
                      />
                    ) : (
                      <div className="lv-tb-words">
                        <CellText text={v} />
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {editable && (
        <div className="lv-tb-ui">
          {/* A column's right border and a row's bottom one, to size it. */}
          {edges.map((x, i) => (
            <span
              key={'cz' + i}
              className="lv-tb-cz"
              data-select=""
              style={{ left: `${x}%` }}
              title="Column width"
              onPointerDown={(e) => startSize(e, 'col', i)}
            />
          ))}
          {rowsAt.map(([top, h], i) => (
            <span
              key={'rz' + i}
              className="lv-tb-rz"
              data-select=""
              style={{ top: top + h }}
              title="Row height"
              onPointerDown={(e) => startSize(e, 'row', i)}
              onDoubleClick={() => fitRow(i)}
            />
          ))}
          {/* A grip above the column and beside the row the pointer's on. */}
          {showCol != null && showCol < cols && (
            <button
              type="button"
              className={
                'lv-tb-grip col' + (pick?.col === showCol ? ' on' : '')
              }
              style={{
                left: `${showCol ? edges[showCol - 1] : 0}%`,
                width: `${edges[showCol] - (showCol ? edges[showCol - 1] : 0)}%`,
              }}
              aria-label="Column options"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => colMenu(showCol, e.currentTarget)}
            >
              <i />
            </button>
          )}
          {showRow != null && rowsAt[showRow] && (
            <button
              type="button"
              className={
                'lv-tb-grip row' + (pick?.row === showRow ? ' on' : '')
              }
              style={{ top: rowsAt[showRow][0], height: rowsAt[showRow][1] }}
              aria-label="Row options"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => rowMenu(showRow, e.currentTarget)}
            >
              <i />
            </button>
          )}
          {/* Between columns and rows, and after the last: one added there. */}
          {[0, ...edges].map((x, i) => (
            <button
              key={'ac' + i}
              type="button"
              className="lv-tb-add col"
              style={{ left: `${x}%` }}
              aria-label={i === cols ? 'Add a column' : 'Insert a column'}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => run((t2, L2) => insertCol(t2, L2, i))}
            >
              <Icon name="plus" />
            </button>
          ))}
          {[[0, 0], ...rowsAt].map(([top, h], i) => (
            <button
              key={'ar' + i}
              type="button"
              className="lv-tb-add row"
              style={{ top: top + h }}
              aria-label={i === rows ? 'Add a row' : 'Insert a row'}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => run((t2, L2) => insertRow(t2, L2, i))}
            >
              <Icon name="plus" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Table node `n` in the inspector (in its `Sec`): its size, whether its
    first row is a header, and copies of it for a spreadsheet, as CSV or
    as Markdown. */
export function TableFacts({ n, editable, act, Sec }) {
  const ui = useUI();
  const [, heard] = useReducer((x) => x + 1, 0);
  useEffect(() => onDocText(heard), []);
  const text = docWholeReady(n.c) ? docText(n.c) : null;
  const t = useMemo(() => (text == null ? null : readTable(text)), [text]);
  const head = n.c.head !== false;
  const copy = (words, said) =>
    navigator.clipboard?.writeText(words).then(
      () => ui.toast(said, { quiet: true }),
      () => ui.toast('Couldn’t copy it here.', { bad: true }),
    );
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([tableCsv(t)], { type: 'text/csv' }));
    a.download = `${
      String(n.name || 'Table')
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .trim() || 'Table'
    }.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <Sec title="Table" aside={t ? tableSize(t, head) : ''}>
      <div className="ps-row lv-tb-head-row">
        <span>Header row</span>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={head}
          aria-label="Header row"
          disabled={!editable || !t}
          onClick={() =>
            act('tableEdit', n.id, (t2, L2) => ({
              t: t2,
              L: { ...L2, head: !L2.head },
            }))
          }
        />
      </div>
      <div className="ps-row lv-tb-copies">
        <button
          type="button"
          className="btn"
          disabled={!t}
          onClick={() => copy(tableTsv(t), 'Copied for a spreadsheet')}
        >
          <Icon name="copy" />
          Copy for a spreadsheet
        </button>
        <button
          type="button"
          className="btn"
          disabled={!t}
          onClick={() => copy(writeTable(t), 'Copied as Markdown')}
        >
          <Icon name="hash" />
          Copy as Markdown
        </button>
        <button type="button" className="btn" disabled={!t} onClick={download}>
          <Icon name="download" />
          Download CSV
        </button>
      </div>
      <p className="ps-sub">
        Connected nodes read it as a Markdown table. Paste cells from a
        spreadsheet into any cell to fill it.
      </p>
    </Sec>
  );
}

/** Table node `n`'s footer: `chip` (who sees it), its size, and a row or
    a column added at its end. */
export function TableFoot({ n, editable, act, chip }) {
  const [, heard] = useReducer((x) => x + 1, 0);
  useEffect(() => onDocText(heard), []);
  const text = docWholeReady(n.c) ? docText(n.c) : null;
  const size = useMemo(
    () => (text == null ? '' : tableSize(readTable(text), n.c.head !== false)),
    [text, n.c.head],
  );
  const add = (fn) => act('tableEdit', n.id, fn);
  return (
    <footer className="node-f lv-tb-f">
      {chip}
      <span className="node-hint lv-ellipsis">{size}</span>
      {editable && text != null && (
        <span className="lv-tb-adds">
          <button
            type="button"
            className="btn btn-sm"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => add((t, L) => insertRow(t, L, t.cells.length))}
          >
            <Icon name="plus" />
            Row
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => add((t, L) => insertCol(t, L, t.cells[0].length))}
          >
            <Icon name="plus" />
            Column
          </button>
        </span>
      )}
    </footer>
  );
}
