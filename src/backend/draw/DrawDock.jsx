/* The tools along the canvas's foot while a drawing is open for drawing
   (drawStore.js), in place of the canvas's own: select, hand, pen,
   highlighter, eraser, laser, shapes, arrow, line, text, sticky note and
   stamps, Undo and Redo, Done; above them the style of what's picked or of
   what the tool makes next. */
import { Icon, useUI } from '../ui.jsx';
import { useDraw, setDraw, drawState } from './drawStore.js';
import {
  COLORS,
  COLOR_NAME,
  SIZES,
  SIZE_NAME,
  FILLS,
  DASHES,
  FONTS,
  FONT_FAMILY,
  ALIGNS,
  GEOS,
  GEO_NAME,
  STAMPS,
  HEADS,
  stylesShown,
} from './marks.js';

export const GEO_ICON = {
  rectangle: 'square',
  ellipse: 'ellipse',
  triangle: 'triangle',
  diamond: 'diamond',
  hexagon: 'hexagon',
  star: 'star',
  cloud: 'cloud',
  heart: 'heart',
  'arrow-right': 'block-arrow',
  bubble: 'bubble',
};
// The keys for each tool, as tldraw has them.
export const TOOL_KEYS = {
  select: 'V',
  draw: 'D',
  highlight: '⇧ D',
  eraser: 'E',
  laser: 'K',
  geo: 'R',
  arrow: 'A',
  line: 'L',
  text: 'T',
  note: 'N',
  stamp: 'S',
};
const TOOL_NAME = {
  select: 'Select',
  draw: 'Pen',
  highlight: 'Highlighter',
  eraser: 'Eraser',
  laser: 'Laser pointer',
  geo: 'Shapes',
  arrow: 'Arrow',
  line: 'Line',
  text: 'Text',
  note: 'Sticky note',
  stamp: 'Stamps',
};
const TOOL_ICON = {
  select: 'pointer',
  draw: 'pencil',
  highlight: 'highlighter',
  eraser: 'eraser',
  laser: 'laser',
  arrow: 'arrow-ne',
  line: 'line',
  text: 'type',
  note: 'sticky',
};
const FILL_NAME = {
  none: 'No fill',
  semi: 'Light fill',
  solid: 'Solid',
  pattern: 'Pattern',
};
const DASH_NAME = {
  draw: 'Hand-drawn',
  solid: 'Solid',
  dashed: 'Dashed',
  dotted: 'Dotted',
};
const FONT_NAME = { draw: 'Hand', sans: 'Sans', serif: 'Serif', mono: 'Mono' };
const ALIGN_ICON = { start: 'txt-l', middle: 'txt-c', end: 'txt-r' };
const ALIGN_NAME = { start: 'Left', middle: 'Centre', end: 'Right' };
const HEAD_NAME = {
  none: 'None',
  arrow: 'Arrow',
  triangle: 'Triangle',
  dot: 'Dot',
  bar: 'Bar',
};
const OPACITY = [1, 0.75, 0.5, 0.25];

/** The tools. `hand` is the canvas's own (it pans everything); `steps`
    is how many Undo and Redo hold; `onDone` closes the drawing. */
export function DrawDock({ hand, onHand, steps, onDone, narrow }) {
  const s = useDraw();
  const { openMenu } = useUI();
  const api = s.api?.current;
  const picked = api?.selection() || [];
  const types = picked.length
    ? [...new Set(picked.map((m) => m.d.t))]
    : ['select', 'eraser', 'laser'].includes(s.tool)
      ? []
      : [s.tool];
  const shown = stylesShown(types);
  // A new line has no heads: they're set on lines already drawn.
  if (!picked.length && s.tool === 'line') shown.heads = false;
  // What the strip shows: the picked marks' style when they share it, else
  // the next mark's.
  const val = (k) => {
    if (!picked.length)
      return k === 'start' || k === 'end' ? s.heads[k] : s.style[k];
    const vs = [
      ...new Set(picked.map((m) => m.d[k]).filter((v) => v !== undefined)),
    ];
    return vs.length === 1 ? vs[0] : null;
  };
  const set = (k, v) => {
    if (k === 'start' || k === 'end')
      setDraw((st) => ({ heads: { ...st.heads, [k]: v } }));
    else setDraw((st) => ({ style: { ...st.style, [k]: v } }));
    api?.applyStyle(k, v);
  };
  const tool = (t, extra) => {
    if (hand) onHand(false);
    setDraw({
      tool: t,
      editing: null,
      ...(t !== 'select' ? { sel: [] } : {}),
      ...extra,
    });
  };
  const btn = (t, icon = TOOL_ICON[t], label = TOOL_NAME[t]) => (
    <button
      key={t}
      type="button"
      aria-pressed={!hand && s.tool === t}
      data-tip={label}
      data-key={TOOL_KEYS[t]}
      aria-label={label + ' tool'}
      onClick={() => tool(t)}
    >
      <Icon name={icon} />
    </button>
  );
  const shapeMenu = (anchor) =>
    openMenu(
      anchor,
      GEOS.map((g) => ({
        v: g,
        label: GEO_NAME[g],
        icon: GEO_ICON[g],
        kbd: g === 'rectangle' ? 'R' : g === 'ellipse' ? 'O' : undefined,
        on: s.tool === 'geo' && s.geo === g,
      })),
      (g) => tool('geo', { geo: g }),
    );
  const stampMenu = (anchor) =>
    openMenu(
      anchor,
      STAMPS.map((e) => ({
        v: e,
        label: e,
        icon: <span className="dw-emoji">{e}</span>,
        on: s.stamp === e,
      })),
      (e) => tool('stamp', { stamp: e }),
    );
  const pick = (anchor, k, list, names, icon) =>
    openMenu(
      anchor,
      list.map((v) => ({
        v,
        label: names[v],
        icon: icon ? icon(v) : undefined,
        on: val(k) === v,
      })),
      (v) => set(k, v),
    );
  const strip = shown.color && (
    <div className="dw-style" role="toolbar" aria-label="Style">
      <div className="dw-colors" role="radiogroup" aria-label="Colour">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={val('color') === c}
            aria-label={COLOR_NAME[c]}
            data-tip={COLOR_NAME[c]}
            className={'dw-sw dw-sw-' + c}
            style={{ '--sw': `var(--dw-${c})` }}
            onClick={() => set('color', c)}
          />
        ))}
      </div>
      <span className="cv-sep" />
      <div className="dw-seg" role="radiogroup" aria-label="Size">
        {SIZES.map((z) => (
          <button
            key={z}
            type="button"
            role="radio"
            aria-checked={val('size') === z}
            aria-label={SIZE_NAME[z]}
            data-tip={SIZE_NAME[z]}
            onClick={() => set('size', z)}
          >
            {z.toUpperCase()}
          </button>
        ))}
      </div>
      {shown.fill && (
        <button
          type="button"
          className="dw-pick"
          data-tip="Fill"
          aria-label="Fill"
          onClick={(e) =>
            pick(e.currentTarget, 'fill', FILLS, FILL_NAME, (v) => 'fill-' + v)
          }
        >
          <Icon name={'fill-' + (val('fill') || 'none')} />
        </button>
      )}
      {shown.dash && (
        <button
          type="button"
          className="dw-pick"
          data-tip="Line"
          aria-label="Line style"
          onClick={(e) =>
            pick(e.currentTarget, 'dash', DASHES, DASH_NAME, (v) => 'dash-' + v)
          }
        >
          <Icon name={'dash-' + (val('dash') || 'draw')} />
        </button>
      )}
      {shown.heads && (
        <>
          <button
            type="button"
            className="dw-pick dw-flip"
            data-tip="Start"
            aria-label="Start of the line"
            onClick={(e) =>
              pick(e.currentTarget, 'start', HEADS, HEAD_NAME, (v) => (
                <Icon name={'head-' + v} className="i dw-flip" />
              ))
            }
          >
            <Icon name={'head-' + (val('start') || 'none')} />
          </button>
          <button
            type="button"
            className="dw-pick"
            data-tip="End"
            aria-label="End of the line"
            onClick={(e) =>
              pick(e.currentTarget, 'end', HEADS, HEAD_NAME, (v) => 'head-' + v)
            }
          >
            <Icon name={'head-' + (val('end') || 'none')} />
          </button>
        </>
      )}
      {shown.font && (
        <button
          type="button"
          className="dw-pick dw-font"
          data-tip="Font"
          aria-label="Font"
          style={{ fontFamily: FONT_FAMILY[val('font') || 'draw'] }}
          onClick={(e) =>
            pick(e.currentTarget, 'font', FONTS, FONT_NAME, (v) => (
              <span className="dw-aa" style={{ fontFamily: FONT_FAMILY[v] }}>
                Aa
              </span>
            ))
          }
        >
          Aa
        </button>
      )}
      {shown.align && (
        <button
          type="button"
          className="dw-pick"
          data-tip="Align"
          aria-label="Align"
          onClick={(e) =>
            pick(
              e.currentTarget,
              'align',
              ALIGNS,
              ALIGN_NAME,
              (v) => ALIGN_ICON[v],
            )
          }
        >
          <Icon name={ALIGN_ICON[val('align') || 'middle']} />
        </button>
      )}
      {shown.op && (
        <button
          type="button"
          className="dw-pick dw-op"
          data-tip="Opacity"
          aria-label="Opacity"
          onClick={(e) =>
            pick(
              e.currentTarget,
              'op',
              OPACITY,
              Object.fromEntries(
                OPACITY.map((o) => [o, Math.round(o * 100) + '%']),
              ),
              (v) => <span className="dw-opdot" style={{ opacity: v }} />,
            )
          }
        >
          {Math.round((val('op') ?? 1) * 100)}%
        </button>
      )}
      {picked.length > 0 && (
        <>
          <span className="cv-sep" />
          <button
            type="button"
            className="dw-pick"
            data-tip="Bring to front"
            data-key="]"
            aria-label="Bring to front"
            onClick={() => api?.order(true)}
          >
            <Icon name="front" />
          </button>
          <button
            type="button"
            className="dw-pick"
            data-tip="Send to back"
            data-key="["
            aria-label="Send to back"
            onClick={() => api?.order(false)}
          >
            <Icon name="back" />
          </button>
          <button
            type="button"
            className="dw-pick"
            data-tip="Duplicate"
            data-key="⌘ D"
            aria-label="Duplicate"
            onClick={() => api?.duplicate()}
          >
            <Icon name="dup" />
          </button>
          <button
            type="button"
            className="dw-pick"
            data-tip="Delete"
            data-key="⌫"
            aria-label="Delete"
            onClick={() => api?.remove()}
          >
            <Icon name="trash" />
          </button>
        </>
      )}
    </div>
  );
  const more = (anchor) =>
    openMenu(
      anchor,
      [
        { v: 'all', label: 'Select all', kbd: '⌘ A', icon: 'box-select' },
        { sep: 1 },
        { v: 'png', label: 'Download as PNG', icon: 'download' },
        { v: 'svg', label: 'Download as SVG', icon: 'download' },
      ],
      (v) => {
        if (v === 'all') {
          tool('select');
          api?.selectAll();
        } else api?.download(v);
      },
    );
  return (
    <div className={'dw-dock' + (narrow ? ' narrow' : '')}>
      {strip}
      <div className="cv-bar dw-bar" role="toolbar" aria-label="Drawing tools">
        {btn('select')}
        <button
          type="button"
          aria-pressed={hand}
          data-tip="Hand"
          data-key="H"
          aria-label="Hand tool"
          onClick={() => onHand(!hand)}
        >
          <Icon name="hand" />
        </button>
        <span className="cv-sep" />
        {btn('draw')}
        {btn('highlight')}
        {btn('eraser')}
        {btn('laser')}
        <span className="cv-sep" />
        <button
          type="button"
          className="dw-menu-btn"
          aria-pressed={!hand && s.tool === 'geo'}
          data-tip={GEO_NAME[s.geo]}
          data-key={s.geo === 'ellipse' ? 'O' : 'R'}
          aria-label="Shape tool"
          onClick={(e) =>
            s.tool === 'geo' && !hand ? shapeMenu(e.currentTarget) : tool('geo')
          }
          onContextMenu={(e) => {
            e.preventDefault();
            shapeMenu(e.currentTarget);
          }}
        >
          <Icon name={GEO_ICON[s.geo]} />
          <span
            className="dw-more"
            aria-hidden="true"
            onClick={(e) => (
              e.stopPropagation(),
              shapeMenu(e.currentTarget.parentElement)
            )}
          />
        </button>
        {btn('arrow')}
        {btn('line')}
        {btn('text')}
        {btn('note')}
        <button
          type="button"
          className="dw-menu-btn"
          aria-pressed={!hand && s.tool === 'stamp'}
          data-tip="Stamps"
          data-key="S"
          aria-label="Stamp tool"
          onClick={(e) =>
            s.tool === 'stamp' && !hand
              ? stampMenu(e.currentTarget)
              : tool('stamp')
          }
        >
          <span className="dw-emoji">{s.stamp}</span>
          <span
            className="dw-more"
            aria-hidden="true"
            onClick={(e) => (
              e.stopPropagation(),
              stampMenu(e.currentTarget.parentElement)
            )}
          />
        </button>
        <span className="cv-sep" />
        <button
          type="button"
          data-tip="Undo"
          data-key="⌘ Z"
          aria-label="Undo"
          disabled={!steps.undo}
          onClick={() => api?.undo(true)}
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          data-tip="Redo"
          data-key="⇧ ⌘ Z"
          aria-label="Redo"
          disabled={!steps.redo}
          onClick={() => api?.undo(false)}
        >
          <Icon name="redo" />
        </button>
        <button
          type="button"
          data-tip="More"
          aria-label="More drawing actions"
          onClick={(e) => more(e.currentTarget)}
        >
          <Icon name="dots" />
        </button>
        <span className="cv-sep" />
        <button
          type="button"
          className="dw-done"
          data-tip="Back to the canvas"
          data-key="Esc"
          onClick={onDone}
        >
          Done
        </button>
      </div>
    </div>
  );
}

/** Keys while a drawing is open for drawing: true when one was used. */
export function drawKey(e, { onHand, onDone }) {
  const s = drawState();
  const api = s.api?.current;
  if (!api) return false;
  if (e.target.closest?.('input,textarea,select,[contenteditable]'))
    return false;
  const k = e.key.toLowerCase(),
    mod = e.metaKey || e.ctrlKey;
  const tool = (t, extra) => {
    onHand(false);
    setDraw({
      tool: t,
      editing: null,
      ...(t !== 'select' ? { sel: [] } : {}),
      ...extra,
    });
  };
  if (mod) {
    if (k === 'z') api.undo(!e.shiftKey);
    else if (k === 'y') api.undo(false);
    else if (k === 'a') {
      tool('select');
      api.selectAll();
    } else if (k === 'd') api.duplicate();
    else if (k === 'c') return api.copy(false);
    else if (k === 'x') return api.copy(true);
    else if (k === 'v') return api.paste();
    else return false;
    return true;
  }
  if (e.altKey) return false;
  if (k === 'escape') {
    if (s.sel.length) setDraw({ sel: [] });
    else if (s.tool !== 'select') tool('select');
    else onDone();
    return true;
  }
  if (k === 'backspace' || k === 'delete') {
    api.remove();
    return true;
  }
  if (k === 'enter' && s.sel.length === 1) {
    api.edit();
    return true;
  }
  // Arrows nudge what's picked, never the drawing's node.
  if (k.startsWith('arrow')) {
    const st = e.shiftKey ? 10 : 1;
    if (s.sel.length)
      api.nudge(
        { arrowleft: -st, arrowright: st }[k] || 0,
        { arrowup: -st, arrowdown: st }[k] || 0,
      );
    return true;
  }
  if (k === '[' || k === ']') {
    api.order(k === ']');
    return true;
  }
  const map = {
    v: 'select',
    d: e.shiftKey ? 'highlight' : 'draw',
    p: 'draw',
    e: 'eraser',
    k: 'laser',
    a: 'arrow',
    l: 'line',
    t: 'text',
    n: 'note',
    s: 'stamp',
  };
  if (k === 'h') {
    onHand(true);
    return true;
  }
  if (k === 'r') return (tool('geo', { geo: 'rectangle' }), true);
  if (k === 'o') return (tool('geo', { geo: 'ellipse' }), true);
  if (map[k] && (!e.shiftKey || k === 'd')) {
    tool(map[k]);
    return true;
  }
  return false;
}
