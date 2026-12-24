import { useCallback, useEffect, useRef, useState } from 'react';

/* Panes the user can resize: the border between two of them is a handle to
   drag (or to move with the arrow keys once focused), and a double-click
   puts the pane back to the layout's own width. Widths are kept on this
   device, per layout, and reach the CSS as variables (--pane-<name>), so
   the stylesheet decides what they size and how they give way in a narrow
   window. The Design tab's React editor uses them; any other grid of panes
   can. */

const KEY = 'fx.panes.';
const stored = (key) => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY + key));
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};

/** The widths the user gave the panes of the layout `key`, { name: px }
    (a pane not in it has the layout's own). Put `style` and `box` on the
    element whose CSS uses --pane-<name>. */
export function usePanes(key) {
  const box = useRef(null);
  const [widths, setWidths] = useState(() => stored(key));
  const now = useRef(widths);
  const style = {};
  for (const [name, px] of Object.entries(widths))
    if (Number.isFinite(px)) style[`--pane-${name}`] = px + 'px';
  /** A width while it's dragged: straight onto the element, no render. */
  const move = useCallback((name, px) => {
    box.current?.style.setProperty(`--pane-${name}`, Math.round(px) + 'px');
  }, []);
  /** A width to keep, or null for the layout's own. */
  const set = useCallback(
    (name, px) => {
      const next = { ...now.current };
      if (px == null) delete next[name];
      else next[name] = Math.round(px);
      now.current = next;
      setWidths(next);
      try {
        localStorage.setItem(KEY + key, JSON.stringify(next));
      } catch {
        /* Storage can be unavailable in private windows. */
      }
    },
    [key],
  );
  return { box, style, widths, move, set };
}

const width = (ref) => ref?.current?.getBoundingClientRect().width || 0;

/** The handle on the border after the pane `pane` (or before it, with
    side="right"), sizing it between `min` and `max`. `room` lists the
    panes that give way, as [ref, their min]: it grows only as far as they
    can shrink. */
export default function PaneHandle({
  panes,
  name,
  pane,
  room = [],
  min = 0,
  max = Infinity,
  side = 'left',
  label,
}) {
  const dir = side === 'right' ? -1 : 1;
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [at, setAt] = useState({ now: 0, hi: 0 });
  const roomRef = useRef(room);
  roomRef.current = room;

  /** The pane's width now, and the most it can have. */
  const measure = useCallback(() => {
    const now = width(pane);
    const spare = roomRef.current.reduce(
      (sum, [ref, least]) =>
        sum + (ref?.current ? Math.max(0, width(ref) - least) : 0),
      0,
    );
    return { now, hi: Math.max(min, Math.min(max, now + spare)) };
  }, [pane, min, max]);
  const gauge = useCallback(() => {
    const m = measure();
    setAt({ now: Math.round(m.now), hi: Math.round(m.hi) });
    return m;
  }, [measure]);
  useEffect(() => {
    const el = pane?.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => gauge());
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, [pane, gauge]);

  const clamp = (px, hi) => Math.round(Math.min(hi, Math.max(min, px)));
  const end = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(false);
    document.documentElement.classList.remove('dz-splitting');
    // A click without a drag keeps the width as it was.
    if (d.moved) panes.set(name, d.px);
  };
  useEffect(
    () => () => document.documentElement.classList.remove('dz-splitting'),
    [],
  );

  return (
    <div
      className={'dz-split' + (dragging ? ' is-on' : '')}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={Math.max(min, at.hi)}
      aria-valuenow={Math.min(Math.max(min, at.hi), Math.max(min, at.now))}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const { now, hi } = gauge();
        drag.current = { x: e.clientX, now, hi, px: now, moved: false };
        setDragging(true);
        // Frames under the pointer would take its moves: none meanwhile.
        document.documentElement.classList.add('dz-splitting');
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || (!d.moved && Math.abs(e.clientX - d.x) < 2)) return;
        d.moved = true;
        d.px = clamp(d.now + (e.clientX - d.x) * dir, d.hi);
        panes.move(name, d.px);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={() => panes.set(name, null)}
      onFocus={gauge}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 48 : 12;
        const { now, hi } = measure();
        let px;
        if (e.key === 'ArrowLeft') px = now - step * dir;
        else if (e.key === 'ArrowRight') px = now + step * dir;
        else if (e.key === 'Home') px = dir > 0 ? min : hi;
        else if (e.key === 'End') px = dir > 0 ? hi : min;
        else return;
        // The keys are the border's, not the canvas's behind the editor.
        e.preventDefault();
        e.stopPropagation();
        panes.set(name, clamp(px, hi));
      }}
    />
  );
}
