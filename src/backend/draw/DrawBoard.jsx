/* A Drawing node's board (marks.js): its marks drawn, and, while it's
   open for drawing here (drawStore.js), every tool working on it, as in
   tldraw and FigJam: the pen and highlighter, the eraser, the laser, shapes,
   arrows that hold on to shapes, lines, text, sticky notes and stamps;
   picking, moving and resizing; words typed into shapes. */
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  boundsOf,
  unionBox,
  hitMark,
  marksIn,
  eraserTouches,
  moved,
  scaled,
  strokeData,
  closesUp,
  drawOrder,
  topZ,
  bottomZ,
  strokeLook,
  geoLook,
  arrowLook,
  arrowGeom,
  labelBox,
  canHold,
  styleFor,
  readMark,
  lineEnds,
  inBox,
  inPolygon,
  outlineOf,
  COLORS,
  FONT_SIZE,
  FONT_FAMILY,
  NOTE_W,
  STAMP_S,
  MAX_POINTS,
  MAX_MARKS,
  BOARD_H,
  BOARD_INSET,
  describeDrawing,
  dist,
} from './marks.js';
import { Icon } from '../ui.jsx';
import { useDraw, setDraw, drawState } from './drawStore.js';

/** What every board on the canvas draws with (WorkspaceCanvas.jsx): the
    marks (useMarks.js) and the zoom. */
export const DrawContext = createContext(null);

const uid = () => crypto.randomUUID();
const ROUND = (v) => Math.round(v * 10) / 10;
// How long the laser's trail shows.
const LASER_MS = 1100;

/* ---------- measuring words ---------- */
let meter = null;
/** The box `text` takes at `size` in `font`, `width` wide (or as wide as
    its longest line when null). */
export function measureText(text, { font, size, width = null }) {
  if (typeof document === 'undefined') return { w: 40, h: size * 1.3 };
  if (!meter) {
    meter = document.createElement('div');
    meter.setAttribute('aria-hidden', 'true');
    meter.style.cssText =
      'position:absolute;left:-99999px;top:0;visibility:hidden;line-height:1.3;word-break:break-word;overflow-wrap:anywhere;padding:0;';
    document.body.appendChild(meter);
  }
  meter.style.fontFamily = FONT_FAMILY[font];
  meter.style.fontSize = size + 'px';
  meter.style.width = width ? width + 'px' : 'auto';
  meter.style.whiteSpace = width ? 'pre-wrap' : 'pre';
  // A last empty line still takes its height.
  meter.textContent = (text || ' ') + (/\n$/.test(text || '') ? ' ' : '');
  // Up to the next whole pixel: offsetWidth rounds, and a box a fraction
  // narrow wraps the last letter while it's typed.
  const r = meter.getBoundingClientRect();
  return { w: Math.ceil(r.width), h: Math.ceil(r.height) };
}
const TEXT_PAD = 4;
/** A text mark's box for its words. */
function textBox(d) {
  const size = FONT_SIZE[d.size];
  if (d.auto) {
    const m = measureText(d.text, { font: d.font, size });
    return { w: Math.max(size, m.w) + TEXT_PAD * 2, h: m.h + TEXT_PAD * 2 };
  }
  const m = measureText(d.text, {
    font: d.font,
    size,
    width: Math.max(10, d.w - TEXT_PAD * 2),
  });
  return { w: d.w, h: Math.max(size * 1.3, m.h) + TEXT_PAD * 2 };
}
/** A sticky note's height for its words (it grows, never below square). */
function noteHeight(d) {
  const size = FONT_SIZE[d.size] * 0.75;
  const m = measureText(d.text, { font: d.font, size, width: d.w - 32 });
  return Math.max(d.w, m.h + 40);
}

/* ---------- drawing marks ---------- */
const looks = new WeakMap();
function lookOf(d, id) {
  let l = looks.get(d);
  if (!l) {
    l = d.t === 'geo' ? geoLook(d, id) : strokeLook(d);
    looks.set(d, l);
  }
  return l;
}
const col = (c) => `var(--dw-${c})`;
const semi = (c) => `var(--dw-${c}-semi)`;
const fillOf = (d, board) =>
  d.fill === 'semi'
    ? semi(d.color)
    : d.fill === 'solid'
      ? col(d.color)
      : d.fill === 'pattern'
        ? `url(#dw-h-${board}-${d.color})`
        : 'none';

function Words({
  d,
  box,
  size,
  valign = 'middle',
  editing,
  onText,
  onDone,
  align,
}) {
  const ta = useRef(null);
  useEffect(() => {
    if (!editing || !ta.current) return;
    const el = ta.current;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  const style = {
    fontFamily: FONT_FAMILY[d.font],
    fontSize: size,
    textAlign:
      align ||
      (d.align === 'start' ? 'left' : d.align === 'end' ? 'right' : 'center'),
    justifyContent: valign === 'top' ? 'flex-start' : 'center',
  };
  return (
    <foreignObject
      x={box.x}
      y={box.y}
      width={Math.max(1, box.w)}
      height={Math.max(1, box.h)}
      className="dw-fo"
    >
      <div
        className={
          'dw-words' +
          (d.t === 'text' ? ' dw-plain' + (d.auto ? ' dw-auto' : '') : '') +
          (d.t === 'arrow' || d.t === 'line' ? ' dw-label' : '')
        }
        style={style}
      >
        {editing ? (
          <textarea
            ref={ta}
            className="dw-ta"
            aria-label="Words"
            value={d.text}
            rows={1}
            spellCheck={false}
            style={{
              fontFamily: style.fontFamily,
              fontSize: size,
              textAlign: style.textAlign,
            }}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (
                e.key === 'Escape' ||
                (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
              ) {
                e.preventDefault();
                onDone();
              }
            }}
            onBlur={onDone}
            onPointerDown={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="dw-wtext">{d.text}</span>
        )}
      </div>
    </foreignObject>
  );
}

/** One mark. `all` (marks by id) only for arrows, whose ends follow what
    they hold on to. */
const Mark = memo(function Mark({
  id,
  d,
  board,
  all,
  ghost,
  dx = 0,
  dy = 0,
  editing,
  onText,
  onDone,
}) {
  const op = (ghost ? 0.35 : 1) * d.op;
  const shift = dx || dy ? `translate(${dx},${dy})` : undefined;
  if (d.t === 'draw' || d.t === 'highlight') {
    const l = lookOf(d, id);
    return (
      <g opacity={op < 1 ? op : undefined} transform={shift} data-mark={id}>
        {l.area && <path d={l.area} style={{ fill: fillOf(d, board) }} />}
        {l.fill ? (
          <path d={l.fill} style={{ fill: col(d.color) }} />
        ) : (
          <path
            d={l.stroke}
            className={l.marker ? 'dw-marker' : undefined}
            style={{ stroke: col(d.color) }}
            fill="none"
            strokeWidth={l.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={l.dash}
          />
        )}
      </g>
    );
  }
  if (d.t === 'geo') {
    const l = lookOf(d, id);
    return (
      <g
        transform={`translate(${d.x + dx},${d.y + dy})`}
        opacity={op < 1 ? op : undefined}
        data-mark={id}
      >
        {d.fill !== 'none' && (
          <path d={l.area} style={{ fill: fillOf(d, board) }} />
        )}
        {l.ink ? (
          <path d={l.ink} style={{ fill: col(d.color) }} />
        ) : (
          <path
            d={l.stroke}
            fill="none"
            style={{ stroke: col(d.color) }}
            strokeWidth={l.width}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={l.dash}
          />
        )}
        {(d.text || editing) && (
          <g style={{ color: col(d.color) }}>
            <Words
              d={d}
              box={labelBox(d)}
              size={FONT_SIZE[d.size]}
              editing={editing}
              onText={onText}
              onDone={onDone}
            />
          </g>
        )}
      </g>
    );
  }
  if (d.t === 'arrow' || d.t === 'line') {
    const l = arrowLook(d, all, id);
    const size = FONT_SIZE[d.size] * 0.75;
    const lw = Math.max(80, Math.min(320, (d.text.length + 2) * size * 0.6));
    return (
      <g
        opacity={op < 1 ? op : undefined}
        transform={shift}
        data-mark={id}
        style={{ color: col(d.color) }}
      >
        {l.ink ? (
          <path d={l.ink} fill="currentColor" />
        ) : (
          <path
            d={l.stroke}
            fill="none"
            stroke="currentColor"
            strokeWidth={l.width}
            strokeLinecap="round"
            strokeDasharray={l.dash}
          />
        )}
        {l.heads.map((h, i) =>
          h.fill ? (
            <path key={i} d={h.fill} fill="currentColor" />
          ) : (
            <path
              key={i}
              d={h.stroke}
              fill="none"
              stroke="currentColor"
              strokeWidth={l.width}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ),
        )}
        {(d.text || editing) && (
          <Words
            d={{ ...d, align: 'middle' }}
            box={{
              x: l.mid[0] - lw / 2,
              y: l.mid[1] - size * 0.9,
              w: lw,
              h: size * 1.8,
            }}
            size={size}
            editing={editing}
            onText={onText}
            onDone={onDone}
            align="center"
          />
        )}
      </g>
    );
  }
  if (d.t === 'note')
    return (
      <g
        transform={`translate(${d.x + dx},${d.y + dy})`}
        opacity={op < 1 ? op : undefined}
        data-mark={id}
      >
        <rect
          className="dw-note"
          width={d.w}
          height={d.h}
          rx="3"
          style={{ fill: `var(--dw-${d.color}-note)` }}
        />
        <Words
          d={d}
          box={{ x: 16, y: 16, w: d.w - 32, h: d.h - 32 }}
          size={FONT_SIZE[d.size] * 0.75}
          editing={editing}
          onText={onText}
          onDone={onDone}
        />
      </g>
    );
  if (d.t === 'text')
    return (
      <g
        transform={`translate(${d.x + dx},${d.y + dy})`}
        opacity={op < 1 ? op : undefined}
        data-mark={id}
        style={{ color: col(d.color) }}
      >
        <Words
          d={d}
          box={{ x: 0, y: 0, w: d.w, h: d.h }}
          size={FONT_SIZE[d.size]}
          valign="top"
          editing={editing}
          onText={onText}
          onDone={onDone}
        />
      </g>
    );
  if (d.t === 'stamp')
    return (
      <text
        x={d.x + dx}
        y={d.y + dy}
        fontSize={d.s * 0.82}
        textAnchor="middle"
        dominantBaseline="central"
        opacity={op < 1 ? op : undefined}
        data-mark={id}
        className="dw-stamp"
      >
        {d.e}
      </text>
    );
  return null;
});

/* ---------- the board ---------- */

/** The hand-drawn font (tldraw's), fetched once the first board shows. */
let fontAsked = false;
function askFont() {
  if (fontAsked || typeof document === 'undefined') return;
  fontAsked = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href =
    'https://fonts.googleapis.com/css2?family=Shantell+Sans:wght@400;600&display=swap';
  document.head.appendChild(l);
}
/** A board's size: the node's width less its frame, and its own height. */
export const boardSize = (n) => ({
  w: Math.max(1, n.w - BOARD_INSET * 2),
  h: n.bh ?? n.c.h ?? BOARD_H,
});

export function DrawBoard({ n, active }) {
  const ctx = useContext(DrawContext);
  const ref = useRef(null);
  const board = n.c.board;
  const { w, h } = boardSize(n);
  useEffect(askFont, []);
  const editable = !!ctx?.editable;
  const marks = ctx ? ctx.marksOf(board) : EMPTY;
  const k = ctx?.k || 1;
  const store = useDraw();
  const on = active && editable;
  const tool = on ? store.tool : 'select';
  const sel = on ? store.sel : EMPTY;
  const editing = on ? store.editing : null;

  // Local gestures: a stroke or shape being made, picked marks moving…
  const [draft, setDraft] = useState(null);
  const [drag, setDrag] = useState(null);
  const [erasing, setErasing] = useState(() => new Set());
  const [marquee, setMarquee] = useState(null);
  const [laser, setLaser] = useState([]);
  const [hover, setHover] = useState(null);
  const gesture = useRef(null);
  const [, setFrame] = useState(0);

  const byId = useMemo(() => new Map(marks.map((m) => [m.id, m])), [marks]);
  // Marks' data by id, with what's moving here where it's moving to: what
  // arrows follow.
  const all = useMemo(() => {
    const m = new Map(marks.map((x) => [x.id, x.d]));
    if (drag?.kind === 'move')
      for (const id of drag.ids)
        m.has(id) && m.set(id, moved(m.get(id), drag.dx, drag.dy));
    if (drag?.kind === 'scale') for (const [id, d] of drag.data) m.set(id, d);
    if (drag?.kind === 'line') m.set(drag.id, drag.d);
    return m;
  }, [marks, drag]);
  const ordered = useMemo(() => drawOrder(marks), [marks]);

  /* ---------- changing marks ---------- */
  const change = (list2, opts) => ctx?.change(board, list2, opts);
  const nextZ = () => topZ(marks) + 1;
  const pick = (ids) => setDraw({ sel: ids });
  /** Whether `n` more marks would pass the most a drawing keeps: said
      before anything is made, rather than refused when it's saved. */
  const full = (n = 1) => {
    if (marks.length + n <= MAX_MARKS) return false;
    ctx?.toast?.('This drawing is full. Start another drawing for more.');
    return true;
  };
  /** Takes marks `ids` away; arrows holding on to them let go where they
      were (the eraser's as well as Delete's). */
  const removeMarks = (ids) => {
    const gone = new Set(ids);
    const loose = marks
      .filter(
        (m) =>
          (m.d.sb && gone.has(m.d.sb.id)) || (m.d.eb && gone.has(m.d.eb.id)),
      )
      .filter((m) => !gone.has(m.id))
      .map((m) => ({ id: m.id, data: letGo(m.d, all, gone) }));
    change([...ids.map((id) => ({ id, gone: true })), ...loose]);
  };

  // The open drawing's actions, for the dock and keys.
  const api = useRef({});
  api.current = {
    selection: () => sel.map((id) => byId.get(id)).filter(Boolean),
    applyStyle(key, value) {
      const picked = sel.map((id) => byId.get(id)).filter(Boolean);
      if (!picked.length) return;
      change(
        picked.map((m) => {
          let d = { ...m.d, [key]: value };
          if (key === 'start' || key === 'end')
            d = m.d.t === 'arrow' || m.d.t === 'line' ? d : m.d;
          if (d.t === 'text') Object.assign(d, textBox(d));
          if (d.t === 'note') d.h = noteHeight(d);
          return { id: m.id, data: d };
        }),
        { key: 'style:' + key },
      );
    },
    remove() {
      if (!sel.length) return;
      removeMarks(sel);
      pick([]);
    },
    duplicate(offset = 16) {
      const picked = sel.map((id) => byId.get(id)).filter(Boolean);
      if (!picked.length || full(picked.length)) return;
      const ids = new Map(picked.map((m) => [m.id, uid()]));
      let z = nextZ();
      const out = picked.map((m) => ({
        id: ids.get(m.id),
        z: z++,
        data: rebind(moved(m.d, offset, offset), ids),
      }));
      change(out);
      pick(out.map((m) => m.id));
    },
    copy(cut = false) {
      const picked = sel.map((id) => byId.get(id)).filter(Boolean);
      if (!picked.length) return false;
      clip = {
        marks: picked.map((m) => ({ id: m.id, z: m.z, d: m.d })),
        at: Date.now(),
      };
      if (cut) api.current.remove();
      return true;
    },
    paste() {
      if (!clip?.marks.length) return false;
      if (full(clip.marks.length)) return true;
      const box = unionBox(clip.marks.map((m) => boundsOf(m.d)));
      // Into view: at the same place if it's on this board, else the middle.
      const dx =
          box.x + box.w > 0 && box.x < w && box.y < h && box.y + box.h > 0
            ? 24
            : w / 2 - box.x - box.w / 2,
        dy =
          box.x + box.w > 0 && box.x < w && box.y < h && box.y + box.h > 0
            ? 24
            : h / 2 - box.y - box.h / 2;
      const ids = new Map(clip.marks.map((m) => [m.id, uid()]));
      let z = nextZ();
      const out = clip.marks.map((m) => ({
        id: ids.get(m.id),
        z: z++,
        data: rebind(moved(m.d, dx, dy), ids),
      }));
      change(out);
      pick(out.map((m) => m.id));
      return true;
    },
    order(front) {
      const picked = sel
        .map((id) => byId.get(id))
        .filter(Boolean)
        .sort((a, b) => a.z - b.z);
      if (!picked.length) return;
      let z = front ? nextZ() : bottomZ(marks) - picked.length;
      change(picked.map((m) => ({ id: m.id, z: z++ })));
    },
    nudge(dx, dy) {
      const picked = sel.map((id) => byId.get(id)).filter(Boolean);
      if (!picked.length) return;
      change(
        picked.map((m) => ({ id: m.id, data: moved(m.d, dx, dy) })),
        { key: 'nudge' },
      );
    },
    selectAll() {
      pick(marks.map((m) => m.id));
    },
    edit(id) {
      const m = byId.get(id || sel[0]);
      if (m && ['geo', 'text', 'note', 'arrow', 'line'].includes(m.d.t))
        setDraw({ editing: m.id, sel: [m.id] });
    },
    undo: (back) => {
      const r = ctx?.travel(board, back);
      if (r) {
        pick(r.ids.filter((id) => byId.has(id) || true));
        if (r.theirs)
          ctx.toast?.(
            'Part of this has changed since, so that part stays as it is now.',
          );
      }
    },
    download: (kind) => ctx?.download?.(n, marks, kind),
  };
  useEffect(() => {
    if (active) setDraw({ api });
  }, [active]);
  // What's picked and no longer there drops out of the selection.
  useEffect(() => {
    if (!on || !sel.length) return;
    const left = sel.filter((id) => byId.has(id));
    if (left.length !== sel.length) pick(left);
    if (editing && !byId.has(editing) && !(draft?.id === editing))
      setDraw({ editing: null });
  });

  /* ---------- pointer ---------- */
  const at = (e) => {
    const r = ref.current.getBoundingClientRect();
    const s = r.width / w || 1;
    return [(e.clientX - r.left) / s, (e.clientY - r.top) / s];
  };
  const tol = 6 / k;
  const topAt = (x, y, skip) => {
    for (let i = ordered.length - 1; i >= 0; i--) {
      const m = ordered[i];
      if (skip?.has(m.id)) continue;
      if (hitMark(m.d, x, y, tol, all)) return m;
    }
    return null;
  };
  // The topmost shape with (x, y) inside its outline: an empty, unfilled
  // one picks up only from its edge, but a double-click inside it still
  // types its words, as in tldraw.
  const shapeAround = (x, y) => {
    for (let i = ordered.length - 1; i >= 0; i--) {
      const m = ordered[i];
      if (m.d.t === 'geo' && inPolygon(outlineOf(m.d), x, y)) return m;
    }
    return null;
  };
  const holdAt = (x, y, skip) => {
    for (let i = ordered.length - 1; i >= 0; i--) {
      const m = ordered[i];
      if (skip?.has(m.id) || !canHold(m.d)) continue;
      const b = boundsOf(m.d);
      if (inBox(b, x, y, 2 / k))
        return {
          m,
          nx: Math.min(1, Math.max(0, (x - b.x) / (b.w || 1))),
          ny: Math.min(1, Math.max(0, (y - b.y) / (b.h || 1))),
        };
    }
    return null;
  };
  const style = store.style;

  function endGesture() {
    const g = gesture.current;
    gesture.current = null;
    if (g?.pointer != null) ref.current?.releasePointerCapture?.(g.pointer);
    return g;
  }

  function onPointerDown(e) {
    if (!on || e.button === 2) return;
    if (ctx?.panning || e.button === 1) return;
    e.stopPropagation();
    e.preventDefault();
    // Typing somewhere: done typing first.
    if (editing) {
      setDraw({ editing: null });
      if (tool === 'select') return;
    }
    const [x, y] = at(e);
    ref.current.setPointerCapture(e.pointerId);
    const base = {
      pointer: e.pointerId,
      sx: x,
      sy: y,
      moved: false,
      shift: e.shiftKey,
      alt: e.altKey,
    };
    if (tool === 'draw' || tool === 'highlight') {
      if (full()) return;
      const pen = e.pointerType === 'pen';
      const p = [x, y, pen ? e.pressure || 0.5 : 0.5];
      gesture.current = {
        ...base,
        kind: 'stroke',
        id: uid(),
        pts: [p],
        pen,
        t: tool,
      };
      setDraft(draftStroke(gesture.current));
      return;
    }
    if (tool === 'eraser') {
      gesture.current = {
        ...base,
        kind: 'erase',
        last: [x, y],
        trail: [[x, y]],
        hit: new Set(),
      };
      eraseAlong(x, y, x, y);
      return;
    }
    if (tool === 'laser') {
      gesture.current = { ...base, kind: 'laser' };
      addLaser(x, y);
      return;
    }
    if (
      tool === 'geo' ||
      tool === 'note' ||
      tool === 'text' ||
      tool === 'stamp'
    ) {
      if (full()) return;
      gesture.current = { ...base, kind: 'make', t: tool };
      return;
    }
    if (tool === 'arrow' || tool === 'line') {
      if (full()) return;
      const hold = holdAt(x, y);
      gesture.current = {
        ...base,
        kind: 'line',
        id: uid(),
        sb: hold ? { id: hold.m.id, nx: hold.nx, ny: hold.ny } : null,
      };
      return;
    }
    // Select: a handle, a picked mark, a mark, or the empty board.
    const handle = e.target.closest?.('[data-dwh]')?.dataset.dwh;
    if (handle && sel.length) {
      const picked = sel.map((id) => byId.get(id)).filter(Boolean);
      if (handle === 'a0' || handle === 'a1' || handle === 'bend') {
        const m = picked[0];
        gesture.current = { ...base, kind: 'handle', handle, m };
        return;
      }
      const box = unionBox(picked.map((m) => boundsOf(m.d, all)));
      gesture.current = { ...base, kind: 'scale', handle, box, picked };
      return;
    }
    const hit = topAt(x, y);
    if (hit) {
      let ids = sel;
      if (e.shiftKey)
        ids = sel.includes(hit.id)
          ? sel.filter((i) => i !== hit.id)
          : [...sel, hit.id];
      else if (!sel.includes(hit.id)) ids = [hit.id];
      pick(ids);
      gesture.current = {
        ...base,
        kind: 'move',
        ids: ids.includes(hit.id) ? ids : [],
        hit: hit.id,
        was: sel,
      };
      return;
    }
    // Inside the picked marks' box (between them): they move.
    if (sel.length > 1) {
      const box = unionBox(
        sel
          .map((id) => byId.get(id))
          .filter(Boolean)
          .map((m) => boundsOf(m.d, all)),
      );
      if (box && inBox(box, x, y)) {
        gesture.current = {
          ...base,
          kind: 'move',
          ids: sel,
          hit: null,
          was: sel,
        };
        return;
      }
    }
    gesture.current = { ...base, kind: 'marquee', base: e.shiftKey ? sel : [] };
    if (!e.shiftKey) pick([]);
  }

  function onPointerMove(e) {
    const g = gesture.current;
    if (!on) return;
    const [x, y] = at(e);
    if (!g) {
      if (tool === 'select' && e.buttons === 0) {
        const hit = topAt(x, y);
        setHover(hit?.id || null);
      } else if ((tool === 'arrow' || tool === 'line') && e.buttons === 0)
        setHover(holdAt(x, y)?.m.id || null);
      return;
    }
    // A release we never heard: the gesture ends here.
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return onPointerUp(e);
    if (
      !g.moved &&
      dist(g.sx, g.sy, x, y) * k < 3 &&
      g.kind !== 'stroke' &&
      g.kind !== 'laser' &&
      g.kind !== 'erase'
    )
      return;
    g.moved = true;
    if (g.kind === 'stroke') {
      const evs = e.getCoalescedEvents?.() || [e];
      for (const ev of evs.length ? evs : [e]) {
        const [px, py] = at(ev);
        const last = g.pts[g.pts.length - 1];
        if (dist(last[0], last[1], px, py) * k < 1.2) continue;
        g.pts.push([px, py, g.pen ? ev.pressure || 0.5 : 0.5]);
      }
      // A very long stroke: ended, and carried on as the next one.
      if (g.pts.length >= MAX_POINTS) {
        const tail = g.pts[g.pts.length - 1];
        finishStroke(g);
        gesture.current = { ...g, id: uid(), pts: [tail] };
      }
      const d = draftStroke(gesture.current);
      setDraft(d);
      return;
    }
    if (g.kind === 'erase') {
      eraseAlong(g.last[0], g.last[1], x, y);
      g.last = [x, y];
      g.trail = [...g.trail.slice(-24), [x, y]];
      setFrame((f) => f + 1);
      return;
    }
    if (g.kind === 'laser') return addLaser(x, y);
    if (g.kind === 'move') {
      if (!g.ids.length) return;
      let dx = x - g.sx,
        dy = y - g.sy;
      // ⇧ keeps it level or upright.
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      const d = {
        kind: 'move',
        ids: g.ids,
        dx: ROUND(dx),
        dy: ROUND(dy),
        copy: g.alt,
      };
      setDrag(d);
      return;
    }
    if (g.kind === 'scale') {
      const box = resizeBox(
        g.box,
        g.handle,
        x - g.sx,
        y - g.sy,
        e.shiftKey ||
          g.picked.some((m) => m.d.t === 'stamp' || m.d.t === 'note'),
      );
      const data = new Map(
        g.picked.map((m) => [m.id, fitWords(scaled(m.d, g.box, box))]),
      );
      setDrag({ kind: 'scale', data, box });
      return;
    }
    if (g.kind === 'handle') {
      const d = dragHandle(g, x, y);
      setDrag({ kind: 'line', id: g.m.id, d });
      return;
    }
    if (g.kind === 'marquee') {
      const r = {
        x: Math.min(g.sx, x),
        y: Math.min(g.sy, y),
        w: Math.abs(x - g.sx),
        h: Math.abs(y - g.sy),
      };
      setMarquee(r);
      const hit = marksIn(ordered, r, all).map((m) => m.id);
      pick([...new Set([...g.base, ...hit])]);
      return;
    }
    if (g.kind === 'make') {
      const d = draftShape(g, x, y, e.shiftKey, e.altKey);
      setDraft(d);
      return;
    }
    if (g.kind === 'line') {
      const hold = holdAt(x, y, new Set([g.sb?.id].filter(Boolean)));
      g.eb = hold ? { id: hold.m.id, nx: hold.nx, ny: hold.ny } : null;
      let ex = x,
        ey = y;
      // ⇧ keeps it to 15° steps.
      if (e.shiftKey && !hold) {
        const a =
          Math.round(Math.atan2(y - g.sy, x - g.sx) / (Math.PI / 12)) *
          (Math.PI / 12);
        const l = dist(g.sx, g.sy, x, y);
        ex = g.sx + Math.cos(a) * l;
        ey = g.sy + Math.sin(a) * l;
      }
      const d = lineDraft(g, ex, ey);
      setDraft({ id: g.id, d });
      setHover(hold?.m.id || null);
    }
  }

  function onPointerUp(e) {
    const g = endGesture();
    if (!g) return;
    const [x, y] = at(e);
    if (g.kind === 'stroke') {
      finishStroke(g);
      setDraft(null);
      return;
    }
    if (g.kind === 'erase') {
      if (g.hit.size) removeMarks([...g.hit]);
      setErasing(new Set());
      return;
    }
    if (g.kind === 'laser') return;
    if (g.kind === 'move') {
      setDrag(null);
      if (!g.moved) {
        // A click on one of several picked marks picks it alone.
        if (g.hit && !g.shift && g.was.includes(g.hit) && g.was.length > 1)
          pick([g.hit]);
        return;
      }
      let dx = ROUND(x - g.sx),
        dy = ROUND(y - g.sy);
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      const picked = g.ids.map((id) => byId.get(id)).filter(Boolean);
      if (g.alt) {
        // ⌥ drag: copies, left where they were dropped.
        if (full(picked.length)) return;
        const ids = new Map(picked.map((m) => [m.id, uid()]));
        let z = nextZ();
        const out = picked.map((m) => ({
          id: ids.get(m.id),
          z: z++,
          data: rebind(moved(m.d, dx, dy), ids),
        }));
        change(out);
        pick(out.map((m) => m.id));
      } else
        change(picked.map((m) => ({ id: m.id, data: moved(m.d, dx, dy) })));
      return;
    }
    if (g.kind === 'scale') {
      const d = drag;
      setDrag(null);
      if (g.moved && d?.data)
        change([...d.data].map(([id, data]) => ({ id, data })));
      return;
    }
    if (g.kind === 'handle') {
      const d = drag?.d;
      setDrag(null);
      if (g.moved && d) change([{ id: g.m.id, data: d }]);
      return;
    }
    if (g.kind === 'marquee') {
      setMarquee(null);
      return;
    }
    if (g.kind === 'make') {
      const made = g.moved
        ? draftShape(g, x, y, e.shiftKey, e.altKey)
        : clickShape(g, x, y);
      setDraft(null);
      if (!made) return;
      change([{ id: made.id, z: nextZ(), data: made.d }]);
      if (g.t === 'stamp') return;
      setDraw({
        sel: [made.id],
        tool: 'select',
        editing: g.t === 'geo' ? null : made.id,
      });
      return;
    }
    if (g.kind === 'line') {
      setDraft(null);
      setHover(null);
      if (!g.moved) return;
      const d = draft?.d || lineDraft(g, x, y);
      change([{ id: g.id, z: nextZ(), data: d }]);
      setDraw({ sel: [g.id], tool: 'select' });
    }
  }

  function onDoubleClick(e) {
    if (!on || tool !== 'select') return;
    e.stopPropagation();
    const [x, y] = at(e);
    const hit = topAt(x, y) || shapeAround(x, y);
    if (hit && ['geo', 'text', 'note', 'arrow', 'line'].includes(hit.d.t))
      return api.current.edit(hit.id);
    if (hit) return;
    // On the empty board: words there.
    if (full()) return;
    const made = clickShape({ t: 'text' }, x, y);
    change([{ id: made.id, z: nextZ(), data: made.d }]);
    setDraw({ sel: [made.id], editing: made.id });
  }

  /* ---------- tools ---------- */
  function draftStroke(g) {
    const pts = g.pts;
    const base = { t: g.t, ...styleFor(g.t, style), x: 0, y: 0, done: false };
    const data = {
      ...base,
      pts: pts.flatMap((p) => [ROUND(p[0]), ROUND(p[1])]),
      ...(g.pen ? { pr: pts.map((p) => Math.round(p[2] * 100) / 100) } : {}),
    };
    return { id: g.id, d: readMark(data) };
  }
  function finishStroke(g) {
    if (!g.pts.length) return;
    const closed = g.t === 'draw' && closesUp(g.pts, style.size);
    const data = {
      t: g.t,
      ...styleFor(g.t, style),
      ...strokeData(g.pts, { pressure: g.pen }),
      ...(closed ? { closed: true } : {}),
    };
    change([{ id: g.id, z: nextZ(), data }]);
  }
  function eraseAlong(ax, ay, bx, by) {
    const g = gesture.current;
    const r = 4 / k;
    let added = false;
    for (const m of ordered) {
      if (g.hit.has(m.id)) continue;
      if (eraserTouches(m.d, ax, ay, bx, by, r, all)) {
        g.hit.add(m.id);
        added = true;
      }
    }
    if (added) setErasing(new Set(g.hit));
  }
  function addLaser(x, y) {
    const t = performance.now();
    setLaser((l) =>
      [...l.filter((p) => t - p[2] < LASER_MS), [ROUND(x), ROUND(y), t]].slice(
        -160,
      ),
    );
  }
  // The laser's trail fades: drawn again while any of it shows.
  useEffect(() => {
    if (!laser.length) return;
    const id = setTimeout(
      () =>
        setLaser((l) => l.filter((p) => performance.now() - p[2] < LASER_MS)),
      60,
    );
    return () => clearTimeout(id);
  }, [laser]);

  function draftShape(g, x, y, square, centered) {
    let x0 = g.sx,
      y0 = g.sy,
      dx = x - g.sx,
      dy = y - g.sy;
    if (square) {
      const s = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx || 1) * s;
      dy = Math.sign(dy || 1) * s;
    }
    if (centered) {
      x0 -= dx;
      y0 -= dy;
      dx *= 2;
      dy *= 2;
    }
    const box = {
      x: ROUND(Math.min(x0, x0 + dx)),
      y: ROUND(Math.min(y0, y0 + dy)),
      w: ROUND(Math.max(8, Math.abs(dx))),
      h: ROUND(Math.max(8, Math.abs(dy))),
    };
    const id = g.id || (g.id = uid());
    if (g.t === 'geo')
      return {
        id,
        d: readMark({
          t: 'geo',
          geo: store.geo,
          ...box,
          text: '',
          ...styleFor('geo', style),
        }),
      };
    if (g.t === 'note')
      return {
        id,
        d: readMark({
          t: 'note',
          ...box,
          h: Math.max(box.h, box.w),
          text: '',
          ...styleFor('note', style),
          color: noteColor(style.color),
        }),
      };
    if (g.t === 'text')
      return {
        id,
        d: readMark({
          t: 'text',
          ...box,
          h: FONT_SIZE[style.size] * 1.3 + TEXT_PAD * 2,
          text: '',
          auto: false,
          ...styleFor('text', style),
        }),
      };
    if (g.t === 'stamp')
      return {
        id,
        d: readMark({
          t: 'stamp',
          x: g.sx,
          y: g.sy,
          s: ROUND(Math.max(24, Math.hypot(dx, dy) * 2)),
          e: store.stamp,
        }),
      };
    return null;
  }
  function clickShape(g, x, y) {
    const id = uid();
    if (g.t === 'geo') {
      const [gw, gh] =
        store.geo === 'arrow-right'
          ? [180, 100]
          : store.geo === 'bubble'
            ? [200, 140]
            : [
                160,
                160 *
                  (['rectangle', 'cloud', 'hexagon'].includes(store.geo)
                    ? 0.7
                    : 1),
              ];
      return {
        id,
        d: readMark({
          t: 'geo',
          geo: store.geo,
          x: ROUND(x - gw / 2),
          y: ROUND(y - gh / 2),
          w: gw,
          h: ROUND(gh),
          text: '',
          ...styleFor('geo', style),
        }),
      };
    }
    if (g.t === 'note')
      return {
        id,
        d: readMark({
          t: 'note',
          x: ROUND(x - NOTE_W / 2),
          y: ROUND(y - NOTE_W / 2),
          w: NOTE_W,
          h: NOTE_W,
          text: '',
          ...styleFor('note', style),
          color: noteColor(style.color),
        }),
      };
    if (g.t === 'text') {
      const size = FONT_SIZE[style.size];
      return {
        id,
        d: readMark({
          t: 'text',
          x: ROUND(x - TEXT_PAD),
          y: ROUND(y - size * 0.65 - TEXT_PAD),
          w: size + TEXT_PAD * 2,
          h: size * 1.3 + TEXT_PAD * 2,
          text: '',
          auto: true,
          ...styleFor('text', style),
        }),
      };
    }
    if (g.t === 'stamp')
      return {
        id,
        d: readMark({
          t: 'stamp',
          x: ROUND(x),
          y: ROUND(y),
          s: STAMP_S,
          e: store.stamp,
        }),
      };
    return null;
  }
  function lineDraft(g, x, y) {
    return readMark({
      t: tool === 'line' ? 'line' : 'arrow',
      x: ROUND(g.sx),
      y: ROUND(g.sy),
      pts: [0, 0, ROUND(x - g.sx), ROUND(y - g.sy)],
      bend: 0,
      start: tool === 'line' ? 'none' : store.heads.start,
      end: tool === 'line' ? 'none' : store.heads.end,
      ...(g.sb ? { sb: g.sb } : {}),
      ...(g.eb ? { eb: g.eb } : {}),
      text: '',
      ...styleFor('arrow', style),
    });
  }
  function dragHandle(g, x, y) {
    const d = g.m.d;
    if (g.handle === 'bend') {
      const { a, b } = arrowGeom(d, all);
      const mx = (a[0] + b[0]) / 2,
        my = (a[1] + b[1]) / 2;
      const nx = (a[1] - b[1]) / (dist(a[0], a[1], b[0], b[1]) || 1),
        ny = (b[0] - a[0]) / (dist(a[0], a[1], b[0], b[1]) || 1);
      let bend = (x - mx) * -nx + (y - my) * -ny;
      if (Math.abs(bend) < 6 / k) bend = 0;
      return { ...d, bend: ROUND(bend) };
    }
    const end = g.handle === 'a0' ? 'sb' : 'eb';
    const other = g.handle === 'a0' ? d.eb?.id : d.sb?.id;
    const hold = holdAt(x, y, new Set([g.m.id, other].filter(Boolean)));
    const [[x0, y0], [x1, y1]] = lineEnds(d);
    const out = { ...d };
    if (hold) out[end] = { id: hold.m.id, nx: hold.nx, ny: hold.ny };
    else delete out[end];
    // The free end goes where it's dropped; the line's origin is its start.
    const s = g.handle === 'a0' ? [x, y] : [x0, y0],
      t = g.handle === 'a1' ? [x, y] : [x1, y1];
    out.x = ROUND(s[0]);
    out.y = ROUND(s[1]);
    out.pts = [0, 0, ROUND(t[0] - s[0]), ROUND(t[1] - s[1])];
    setHover(hold?.m.id || null);
    return out;
  }

  /* ---------- words ---------- */
  const onText = useCallback(
    (id, text) => {
      const m = byId.get(id);
      if (!m) return;
      let d = { ...m.d, text };
      if (d.t === 'text') Object.assign(d, textBox(d));
      if (d.t === 'note') d.h = noteHeight(d);
      change([{ id, data: d }], { key: 'text:' + id });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [byId, board],
  );
  const onDone = useCallback(() => {
    const id = drawState().editing;
    setDraw({ editing: null });
    const m = id && byId.get(id);
    // Text with no words goes.
    if (m?.d.t === 'text' && !m.d.text.trim()) {
      ctx?.change(board, [{ id, gone: true }], { record: false });
      setDraw({ sel: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId, board]);

  /* ---------- drawing it ---------- */
  const ghost = drag?.kind === 'move' && !drag.copy ? new Set(drag.ids) : null;
  const scaling = drag?.kind === 'scale' ? drag.data : null;
  const picked = sel.map((id) => byId.get(id)).filter(Boolean);
  const pickedBox = picked.length
    ? unionBox(
        picked.map((m) =>
          boundsOf(
            scaling?.get(m.id) ||
              (drag?.kind === 'line' && drag.id === m.id ? drag.d : m.d),
            all,
          ),
        ),
      )
    : null;
  const shiftBox =
    pickedBox && drag?.kind === 'move' && !drag.copy
      ? { ...pickedBox, x: pickedBox.x + drag.dx, y: pickedBox.y + drag.dy }
      : pickedBox;
  const oneLine =
    picked.length === 1 &&
    (picked[0].d.t === 'arrow' || picked[0].d.t === 'line')
      ? picked[0]
      : null;
  const hs = 8 / k;
  const now = performance.now();

  return (
    <div
      ref={ref}
      className={
        'dw-board' +
        (on ? ' on dw-t-' + tool : '') +
        (ctx?.panning && on ? ' panning' : '')
      }
      data-draw-board={n.id}
      style={{ height: h, '--dwk': k }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onLostPointerCapture={(e) =>
        gesture.current &&
        gesture.current.pointer === e.pointerId &&
        onPointerUp(e)
      }
      onPointerLeave={() => setHover(null)}
      onDoubleClick={onDoubleClick}
    >
      <svg
        className="dw-svg"
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        aria-label={`${n.name}: ${marks.length} ${marks.length === 1 ? 'mark' : 'marks'}`}
        role="img"
      >
        <defs>
          {COLORS.map((c) => (
            <pattern
              key={c}
              id={`dw-h-${board}-${c}`}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="8" height="8" style={{ fill: semi(c) }} />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="8"
                style={{ stroke: col(c) }}
                strokeWidth="2.2"
                opacity=".55"
              />
            </pattern>
          ))}
        </defs>
        {ordered.map((m) => {
          const d =
            scaling?.get(m.id) ||
            (drag?.kind === 'line' && drag.id === m.id ? drag.d : m.d);
          const isLine = d.t === 'arrow' || d.t === 'line';
          const shift = ghost?.has(m.id) && !isLine;
          return (
            <Mark
              key={m.id}
              id={m.id}
              d={shift ? m.d : d}
              board={board}
              all={isLine ? all : undefined}
              ghost={erasing.has(m.id)}
              dx={shift ? drag.dx : 0}
              dy={shift ? drag.dy : 0}
              editing={editing === m.id}
              onText={editing === m.id ? (t) => onText(m.id, t) : undefined}
              onDone={editing === m.id ? onDone : undefined}
            />
          );
        })}
        {/* ⌥ drag: the copies where they'll land. */}
        {drag?.kind === 'move' &&
          drag.copy &&
          drag.ids
            .map((id) => byId.get(id))
            .filter(Boolean)
            .map((m) => (
              <Mark
                key={'c' + m.id}
                id={m.id}
                d={m.d}
                board={board}
                dx={drag.dx}
                dy={drag.dy}
                ghost
              />
            ))}
        {draft?.d && (
          <Mark
            key={draft.id}
            id={draft.id}
            d={draft.d}
            board={board}
            all={all}
          />
        )}
        {hover && !sel.includes(hover) && byId.get(hover) && (
          <rect
            className="dw-hover"
            {...boxAttrs(boundsOf(byId.get(hover).d, all), 3 / k)}
            strokeWidth={1.5 / k}
          />
        )}
        {erasing.size > 0 && gesture.current?.trail && (
          <polyline
            className="dw-erase-trail"
            points={gesture.current.trail.map((p) => p.join(',')).join(' ')}
            strokeWidth={10 / k}
          />
        )}
        {laser.length > 0 && (
          <Laser pts={laser.map((p) => [p[0], p[1], now - p[2]])} k={k} />
        )}
        {marquee && (
          <rect
            className="dw-marquee"
            {...boxAttrs(marquee, 0)}
            strokeWidth={1 / k}
          />
        )}
        {on && shiftBox && !editing && (
          <g className="dw-sel">
            {oneLine ? (
              <LineHandles
                m={oneLine}
                d={drag?.kind === 'line' ? drag.d : oneLine.d}
                all={all}
                k={k}
              />
            ) : (
              <>
                <rect
                  {...boxAttrs(shiftBox, 4 / k)}
                  fill="none"
                  strokeWidth={1.25 / k}
                />
                {!drag &&
                  HANDLES.map(([hd, fx, fy]) => (
                    <rect
                      key={hd}
                      data-dwh={hd}
                      className={'dw-h dw-h-' + hd}
                      x={
                        shiftBox.x - 4 / k + fx * (shiftBox.w + 8 / k) - hs / 2
                      }
                      y={
                        shiftBox.y - 4 / k + fy * (shiftBox.h + 8 / k) - hs / 2
                      }
                      width={hs}
                      height={hs}
                      rx={1.5 / k}
                      strokeWidth={1.25 / k}
                    />
                  ))}
              </>
            )}
          </g>
        )}
      </svg>
    </div>
  );
}
const EMPTY = [];
// Copied marks, between drawings too.
let clip = null;

const HANDLES = [
  ['nw', 0, 0],
  ['n', 0.5, 0],
  ['ne', 1, 0],
  ['e', 1, 0.5],
  ['se', 1, 1],
  ['s', 0.5, 1],
  ['sw', 0, 1],
  ['w', 0, 0.5],
];
const boxAttrs = (b, pad) => ({
  x: b.x - pad,
  y: b.y - pad,
  width: Math.max(0, b.w + pad * 2),
  height: Math.max(0, b.h + pad * 2),
});
const noteColor = (c) => (c === 'black' ? 'yellow' : c);
/** The box `box` resized by dragging handle `hd` by (dx, dy); `keep`
    keeps its shape. */
function resizeBox(box, hd, dx, dy, keep) {
  let { x, y, w, h } = box;
  if (hd.includes('w')) ((x += dx), (w -= dx));
  if (hd.includes('e')) w += dx;
  if (hd.includes('n')) ((y += dy), (h -= dy));
  if (hd.includes('s')) h += dy;
  if (keep && box.w && box.h) {
    const r = box.w / box.h;
    if (hd === 'n' || hd === 's') {
      const nw = h * r;
      x = box.x + (box.w - nw) / 2;
      w = nw;
    } else if (hd === 'e' || hd === 'w') {
      const nh = w / r;
      y = box.y + (box.h - nh) / 2;
      h = nh;
    } else {
      const s = Math.max(Math.abs(w) / box.w, Math.abs(h) / box.h);
      const nw = box.w * s * Math.sign(w || 1),
        nh = box.h * s * Math.sign(h || 1);
      if (hd.includes('w')) x = box.x + box.w - nw;
      if (hd.includes('n')) y = box.y + box.h - nh;
      w = nw;
      h = nh;
    }
  }
  return {
    x,
    y,
    w: Math.abs(w) < 2 ? 2 * Math.sign(w || 1) : w,
    h: Math.abs(h) < 2 ? 2 * Math.sign(h || 1) : h,
  };
}
/** A resized mark with words: text keeps its words' height, a note its
    words'. */
function fitWords(d) {
  if (d.t === 'text') return { ...d, h: textBox({ ...d, auto: false }).h };
  if (d.t === 'note') return { ...d, h: Math.max(d.h, noteHeight(d)) };
  return d;
}
/** Copied marks' arrows hold on to the copies of what they held. */
function rebind(d, ids) {
  const out = { ...d };
  for (const k of ['sb', 'eb']) {
    if (!out[k]) continue;
    if (ids.has(out[k].id)) out[k] = { ...out[k], id: ids.get(out[k].id) };
  }
  return out;
}
/** An arrow whose shape is going lets go of it where its end was. */
function letGo(d, all, gone) {
  const { a, b } = arrowGeom(d, all);
  const out = { ...d };
  const s = d.sb && gone.has(d.sb.id) ? a : lineEnds(d)[0];
  const t = d.eb && gone.has(d.eb.id) ? b : lineEnds(d)[1];
  if (d.sb && gone.has(d.sb.id)) delete out.sb;
  if (d.eb && gone.has(d.eb.id)) delete out.eb;
  out.x = ROUND(s[0]);
  out.y = ROUND(s[1]);
  out.pts = [0, 0, ROUND(t[0] - s[0]), ROUND(t[1] - s[1])];
  return out;
}

function LineHandles({ d, all, k }) {
  const { a, b, c } = arrowGeom(d, all);
  const mid = c || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const r = 5 / k;
  return (
    <>
      {[
        ['a0', a],
        ['a1', b],
        ['bend', mid],
      ].map(([hd, p]) => (
        <circle
          key={hd}
          data-dwh={hd}
          className={'dw-h dw-h-' + hd}
          cx={p[0]}
          cy={p[1]}
          r={hd === 'bend' ? r * 0.85 : r}
          strokeWidth={1.25 / k}
        />
      ))}
    </>
  );
}

/** A laser trail: thick and bright at the pointer, fading behind it. */
function Laser({ pts, k }) {
  const live = pts.filter((p) => p[2] < LASER_MS);
  if (!live.length) return null;
  const segs = [];
  for (let i = 1; i < live.length; i++) {
    const age = live[i][2] / LASER_MS;
    segs.push(
      <line
        key={i}
        x1={live[i - 1][0]}
        y1={live[i - 1][1]}
        x2={live[i][0]}
        y2={live[i][1]}
        strokeWidth={(7 * (1 - age) + 1.5) / k}
        opacity={1 - age}
      />,
    );
  }
  const head = live[live.length - 1];
  return (
    <g className="dw-laser">
      {segs}
      <circle cx={head[0]} cy={head[1]} r={4.5 / k} />
    </g>
  );
}

/** A drawing's marks as a small picture, for places that show a node
    without its board (the full view's strip, the minimap). */
export const DrawingThumb = memo(function DrawingThumb({ marks, w, h, board }) {
  const ordered = drawOrder(marks);
  const all = new Map(marks.map((m) => [m.id, m.d]));
  return (
    <svg
      className="dw-svg dw-thumb"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
    >
      {ordered.map((m) => (
        <Mark
          key={m.id}
          id={m.id}
          d={m.d}
          board={board}
          all={m.d.t === 'arrow' || m.d.t === 'line' ? all : undefined}
        />
      ))}
    </svg>
  );
});

/** A Drawing node's foot: how much is on it, and Draw (or Done while it's
    open here). */
export function DrawFoot({ n, active, editable, onDraw }) {
  const ctx = useContext(DrawContext);
  const marks = ctx ? ctx.marksOf(n.c.board) : EMPTY;
  return (
    <footer className="node-f dw-foot">
      <span className="node-hint lv-ellipsis">
        {marks.length
          ? `${marks.length.toLocaleString()} ${marks.length === 1 ? 'mark' : 'marks'}`
          : editable
            ? 'Empty: double-click to draw'
            : 'Nothing drawn yet'}
      </span>
      {editable && (
        <button
          type="button"
          className={'btn btn-sm dw-go' + (active ? ' btn-primary' : '')}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onDraw(!active)}
        >
          <Icon name={active ? 'check' : 'pencil'} />
          {active ? 'Done' : 'Draw'}
        </button>
      )}
    </footer>
  );
}

/** A drawing in the inspector: a picture of it, Draw, its words and what's
    on it, and downloads. */
export function DrawFacts({ n, editable, onDraw }) {
  const ctx = useContext(DrawContext);
  const marks = ctx ? ctx.marksOf(n.c.board) : EMPTY;
  const { w, h } = boardSize(n);
  const { count, words } = useMemo(() => describeDrawing(marks), [marks]);
  const parts = Object.entries(count)
    .sort((a, b) => b[1] - a[1])
    .map(([k, c]) => `${c} ${k}${c === 1 || k === 'text' ? '' : 's'}`);
  return (
    <>
      <div className="dw-insp-pic" style={{ aspectRatio: `${w} / ${h}` }}>
        <DrawingThumb marks={marks} w={w} h={h} board={n.c.board} />
      </div>
      {editable && (
        <button type="button" className="btn btn-primary" onClick={onDraw}>
          <Icon name="pencil" />
          Draw
        </button>
      )}
      <dl className="kv">
        <dt>Marks</dt>
        <dd>{marks.length.toLocaleString()}</dd>
        <dt>Board</dt>
        <dd>
          {Math.round(w)} × {Math.round(h)}
        </dd>
      </dl>
      {parts.length > 0 && <p className="ps-p">{parts.join(', ')}</p>}
      {words.length > 0 && (
        <p className="ps-p dw-insp-words">{words.slice(0, 12).join(' · ')}</p>
      )}
      <div className="ps-links">
        <button
          type="button"
          className="ps-link"
          onClick={() => ctx?.download?.(n, marks, 'png')}
        >
          <Icon name="download" />
          PNG
        </button>
        <button
          type="button"
          className="ps-link"
          onClick={() => ctx?.download?.(n, marks, 'svg')}
        >
          <Icon name="download" />
          SVG
        </button>
      </div>
    </>
  );
}
