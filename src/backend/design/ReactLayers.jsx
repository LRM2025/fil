import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { KIND_ICON } from './DesignInspector.jsx';
import { openAtFirst } from './reactLayers.js';

/* A React app's layers, on the Design tab's left as a page's are
   (DesignLayers.jsx): the page shown in the frame being edited, its
   components, each holding the elements it renders, as React has them
   (reactLayers.js). A row selects its layer on the canvas (a component its
   first element); a double-click opens its code; dragging a row moves its
   layer before, after or into another (onMove), written into the code;
   right-click has its menu (onMenu). */

// Layers another can be dragged into: boxes, not text, pictures or a
// component's own (whose children are its code's).
const HOLDS = (n) =>
  !n.comp && !n.page && (n.kind === 'frame' || n.kind === 'list');

export default function ReactLayers({
  tree,
  page,
  sel,
  onSelect,
  onHover,
  onOpen,
  onMove,
  onMenu,
}) {
  const root = useMemo(
    () => ({ id: 'root', name: page, page: true, kids: tree || [] }),
    [tree, page],
  );
  const [open, setOpen] = useState(() => new Set(['root']));
  const [drag, setDrag] = useState(null);
  // A drag just let go: the click that ends it selects nothing.
  const dropped = useRef(false);
  const rows = useRef(new Map());
  const list = useRef(null);
  // The page's parts open the first time its layers come.
  const first = useRef(true);
  useEffect(() => {
    if (!first.current || !tree?.length) return;
    first.current = false;
    setOpen(openAtFirst(tree));
  }, [tree]);
  const parents = useMemo(() => {
    const up = new Map();
    const walk = (n, p) => {
      up.set(n.id, p);
      for (const k of n.kids) walk(k, n.id);
    };
    walk(root, null);
    return up;
  }, [root]);
  // The way to the selection open, so it's in view.
  useEffect(() => {
    if (!sel || !parents.has(sel)) return;
    setOpen((o) => {
      let next = o;
      for (let p = parents.get(sel); p; p = parents.get(p))
        if (!next.has(p)) {
          if (next === o) next = new Set(o);
          next.add(p);
        }
      return next;
    });
  }, [sel, parents]);
  useLayoutEffect(() => {
    rows.current.get(sel)?.scrollIntoView({ block: 'nearest' });
  }, [sel, open]);

  if (tree == null)
    return (
      <span
        className="spin dz-spin dz-rx-layers-wait"
        aria-label="Reading the layers"
      />
    );
  const flat = [];
  const walk = (n, depth) => {
    flat.push({ n, depth });
    if (open.has(n.id)) for (const k of n.kids) walk(k, depth + 1);
  };
  walk(root, 0);
  const toggle = (id) =>
    setOpen((o) => {
      const next = new Set(o);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const under = (id, top) => {
    for (let p = id; p; p = parents.get(p)) if (p === top) return true;
    return false;
  };
  // A row dragged: before, after or into the row under the pointer.
  const start = (e, n) => {
    if (e.button !== 0 || n.page || !onMove) return;
    const y0 = e.clientY;
    let moved = false,
      target = null;
    const move = (ev) => {
      if (!moved && Math.abs(ev.clientY - y0) < 4) return;
      moved = true;
      target = null;
      for (const { n: m, depth } of flat) {
        const el = rows.current.get(m.id);
        if (!el || m.page) continue;
        const r = el.getBoundingClientRect();
        if (ev.clientY < r.top || ev.clientY > r.bottom) continue;
        if (under(m.id, n.id)) break;
        const k = (ev.clientY - r.top) / r.height;
        const can = HOLDS(m);
        target = {
          id: m.id,
          node: m,
          depth,
          r,
          where:
            k < (can ? 0.3 : 0.5)
              ? 'before'
              : can && k < 0.7
                ? 'inside'
                : 'after',
        };
        break;
      }
      setDrag({ id: n.id, target });
    };
    const up = (ev) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      setDrag(null);
      dropped.current = moved;
      if (ev.type !== 'pointercancel' && moved && target)
        onMove(n, target.node, target.where);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  };
  const lr = list.current?.getBoundingClientRect();
  return (
    <div
      className="dz-layers dz-rx-layers"
      ref={list}
      role="tree"
      aria-label="Layers"
      onPointerLeave={() => onHover(null)}
    >
      {flat.map(({ n, depth }) => {
        const on = sel === n.id;
        const shut = !open.has(n.id);
        return (
          <div
            key={n.id}
            ref={(el) =>
              el ? rows.current.set(n.id, el) : rows.current.delete(n.id)
            }
            role="treeitem"
            aria-selected={on}
            aria-expanded={n.kids.length ? !shut : undefined}
            className={
              'ly dz-ly' +
              (on ? ' on' : '') +
              (drag?.target?.id === n.id && drag.target.where === 'inside'
                ? ' drop-in'
                : '')
            }
            style={{ paddingLeft: 4 + depth * 14 }}
            onPointerEnter={() => onHover(n.page ? null : n)}
            onPointerDown={(e) => start(e, n)}
            onClick={() => {
              if (dropped.current) return void (dropped.current = false);
              onSelect(n.page ? null : n);
            }}
            onDoubleClick={() => !n.page && onOpen(n)}
            onContextMenu={(e) => {
              if (n.page || !onMenu) return;
              e.preventDefault();
              onMenu(n, { x: e.clientX, y: e.clientY });
            }}
          >
            <button
              type="button"
              className={'dz-tw' + (n.kids.length ? '' : ' none')}
              aria-label={shut ? 'Expand' : 'Collapse'}
              tabIndex={-1}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                toggle(n.id);
              }}
            >
              <Icon name={shut ? 'chev-r' : 'chev-d'} />
            </button>
            <span className={'dz-ly-ic' + (n.comp ? ' comp' : '')}>
              <Icon
                name={
                  n.page
                    ? 'file'
                    : n.comp
                      ? 'component'
                      : KIND_ICON[n.kind] || 'frame'
                }
              />
            </span>
            <span className={'t' + (n.comp ? ' comp' : '')}>{n.name}</span>
          </div>
        );
      })}
      {!tree.length && (
        <p className="dz-rx-layers-none">Nothing on this page yet.</p>
      )}
      {drag?.target && drag.target.where !== 'inside' && lr && (
        <span
          className="dz-ly-line"
          style={{
            top:
              (drag.target.where === 'before'
                ? drag.target.r.top
                : drag.target.r.bottom) -
              lr.top +
              list.current.scrollTop -
              1,
            left: 4 + drag.target.depth * 14 + 18,
          }}
        />
      )}
    </div>
  );
}
