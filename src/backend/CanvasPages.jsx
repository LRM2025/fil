import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { PAGE_NAME_MAX } from './canvasPages.js';

/* A canvas's pages at the top of Layers, as Figma's (canvasPages.js): the
   one shown checked, a click to go to another, + to add one, a
   double-click to rename, a drag to put them in order, and a right-click
   (or ⋯) for Rename, Duplicate, Copy link and Delete. Folded, it names the
   page shown. */

const SHUT = 'fil.pagesShut';
const readShut = () => {
  try {
    return localStorage.getItem(SHUT) === '1';
  } catch {
    return false;
  }
};

export default function CanvasPages({
  pages,
  current,
  editable,
  renaming,
  onGo,
  onAdd,
  onRenameStart,
  onRename,
  onRenamed,
  onMenu,
  onMove,
}) {
  const [shut, setShut] = useState(readShut);
  const fold = () => {
    setShut(!shut);
    try {
      localStorage.setItem(SHUT, shut ? '0' : '1');
    } catch {
      /* Private windows can refuse storage: it opens unfolded next time. */
    }
  };
  // A drag putting a page in order: { id, y, moved, to, pointer } (`to`
  // its place).
  const [drag, setDrag] = useState(null);
  const listRef = useRef(null),
    // A drag just let go: the click it ends goes nowhere.
    dropped = useRef(false);
  const keyOf = (p) => p.id ?? 'home';
  // A page being renamed shows, even folded.
  useEffect(() => {
    if (renaming && shut) setShut(false);
  }, [renaming]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = pages.find((p) => p.id === current) || pages[0];
  /** The place among the rows the pointer at `y` is over. */
  const placeAt = (y) => {
    const rows = [...(listRef.current?.querySelectorAll('[data-page]') || [])];
    const i = rows.findIndex((r) => {
      const b = r.getBoundingClientRect();
      return y < b.top + b.height / 2;
    });
    return i < 0 ? rows.length : i;
  };
  const down = (e, p) => {
    if (
      e.button !== 0 ||
      !editable ||
      pages.length < 2 ||
      renaming === keyOf(p)
    )
      return;
    setDrag({
      id: p.id,
      y: e.clientY,
      moved: false,
      to: null,
      pointer: e.pointerId,
    });
  };
  const move = (e) => {
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientY - drag.y) < 4) return;
    // Captured once it moves, so a double-click still reaches its row.
    if (!drag.moved) e.currentTarget.setPointerCapture?.(drag.pointer);
    setDrag({ ...drag, moved: true, to: placeAt(e.clientY) });
  };
  const up = () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.moved || d.to == null) return;
    dropped.current = true;
    setTimeout(() => (dropped.current = false));
    const from = pages.findIndex((p) => p.id === d.id);
    // The place it lands, counted without it.
    const to = d.to > from ? d.to - 1 : d.to;
    if (to !== from) onMove(d.id, to);
  };
  return (
    <div className={'lv-cpages' + (shut ? ' shut' : '')}>
      <div className="ly-sec lv-cpages-h">
        <button
          type="button"
          className="lv-cpages-fold"
          aria-expanded={!shut}
          onClick={fold}
        >
          <Icon name={shut ? 'chev-r' : 'chev-d'} />
          Pages
          {shut && <span className="lv-cpages-now">{now.name}</span>}
        </button>
        {editable && (
          <button
            type="button"
            className="icon-btn"
            data-tip="Add page"
            aria-label="Add page"
            onClick={() => onAdd()}
          >
            <Icon name="plus" />
          </button>
        )}
      </div>
      {!shut && (
        <div
          ref={listRef}
          className={'lv-cpages-list' + (drag?.moved ? ' dragging' : '')}
          role="listbox"
          aria-label="Pages"
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
        >
          {pages.map((p, i) => {
            const on = p.id === now.id;
            const drop =
              drag?.moved && drag.to === i
                ? ' drop-above'
                : drag?.moved &&
                    drag.to === pages.length &&
                    i === pages.length - 1
                  ? ' drop-below'
                  : '';
            return renaming === keyOf(p) ? (
              <PageName
                key={keyOf(p)}
                name={p.name}
                done={(v) => (onRename(p.id, v), onRenamed())}
              />
            ) : (
              <div
                key={keyOf(p)}
                role="option"
                tabIndex={0}
                aria-selected={on}
                data-page={keyOf(p)}
                className={
                  'ly lv-cpage' +
                  (on ? ' on' : '') +
                  (drag?.moved && drag.id === p.id ? ' lifted' : '') +
                  drop
                }
                onPointerDown={(e) => down(e, p)}
                onClick={() => !dropped.current && !on && onGo(p.id)}
                onDoubleClick={() => editable && onRenameStart(keyOf(p))}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' && !on) onGo(p.id);
                  if (e.key === 'Enter' && on && editable)
                    onRenameStart(keyOf(p));
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onMenu(p.id, { x: e.clientX, y: e.clientY });
                }}
              >
                <span className="lv-cpage-tick">
                  {on && <Icon name="check" />}
                </span>
                <span className="t">{p.name}</span>
                <button
                  type="button"
                  className="lv-cpage-more"
                  aria-label={`${p.name} options`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onMenu(p.id, e.currentTarget);
                  }}
                >
                  <Icon name="dots" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** A page's name being typed: Enter or leaving keeps it, Esc puts it back. */
function PageName({ name, done }) {
  const ref = useRef(null);
  const left = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (v) => {
    if (left.current) return;
    left.current = true;
    done(v);
  };
  return (
    <div className="ly lv-cpage on lv-cpage-edit">
      <span className="lv-cpage-tick" />
      <input
        ref={ref}
        className="lv-cpage-input"
        defaultValue={name}
        maxLength={PAGE_NAME_MAX}
        aria-label="Page name"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') finish(e.currentTarget.value);
          if (e.key === 'Escape') finish(name);
        }}
        onBlur={(e) => finish(e.currentTarget.value)}
      />
    </div>
  );
}
