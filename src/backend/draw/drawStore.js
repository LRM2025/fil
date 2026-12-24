/* What's being drawn here, shared by the board being drawn on
   (DrawBoard.jsx) and the tools along the canvas's foot (DrawDock.jsx):
   which drawing is open for drawing, the tool, its style, what's picked.
   One canvas shows at a time, so one store. The tool and style are
   remembered in this browser. */
import { useSyncExternalStore } from 'react';
import {
  DEFAULT_STYLE,
  STYLE_KEYS,
  COLORS,
  SIZES,
  FILLS,
  DASHES,
  FONTS,
  ALIGNS,
  GEOS,
  STAMPS,
  HEADS,
} from './marks.js';

const PREFS = 'fil.draw';
function readPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) || '{}');
    const style = { ...DEFAULT_STYLE };
    const ok = {
      color: COLORS,
      size: SIZES,
      fill: FILLS,
      dash: DASHES,
      font: FONTS,
      align: ALIGNS,
    };
    for (const k of STYLE_KEYS)
      if (ok[k]?.includes(p.style?.[k])) style[k] = p.style[k];
    if (Number.isFinite(p.style?.op))
      style.op = Math.min(1, Math.max(0.1, p.style.op));
    return {
      style,
      geo: GEOS.includes(p.geo) ? p.geo : 'rectangle',
      stamp: STAMPS.includes(p.stamp) ? p.stamp : STAMPS[0],
      heads: {
        start: HEADS.includes(p.heads?.start) ? p.heads.start : 'none',
        end: HEADS.includes(p.heads?.end) ? p.heads.end : 'arrow',
      },
    };
  } catch {
    return {
      style: { ...DEFAULT_STYLE },
      geo: 'rectangle',
      stamp: STAMPS[0],
      heads: { start: 'none', end: 'arrow' },
    };
  }
}

let state = {
  // The Drawing node open for drawing here, or null.
  active: null,
  tool: 'select',
  sel: [],
  // A mark whose words are being typed.
  editing: null,
  // The open drawing's own actions (undo, styles on what's picked…).
  api: null,
  ...readPrefs(),
};
const listeners = new Set();
export const drawState = () => state;
export function setDraw(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...next };
  if ('style' in next || 'geo' in next || 'stamp' in next || 'heads' in next)
    try {
      localStorage.setItem(
        PREFS,
        JSON.stringify({
          style: state.style,
          geo: state.geo,
          stamp: state.stamp,
          heads: state.heads,
        }),
      );
    } catch {
      /* private mode */
    }
  for (const l of listeners) l();
}
const subscribe = (l) => (listeners.add(l), () => listeners.delete(l));
/** The store as it stands, or the part `pick` takes from it. */
export function useDraw(pick = (s) => s) {
  return useSyncExternalStore(
    subscribe,
    () => pick(state),
    () => pick(state),
  );
}

/** Opens drawing node `id` for drawing with `tool`, or closes it (null). */
export function openDrawing(id, tool) {
  if (!id) return setDraw({ active: null, sel: [], editing: null, api: null });
  setDraw({
    active: id,
    sel: [],
    editing: null,
    tool: tool || (state.active === id ? state.tool : 'select'),
  });
}
