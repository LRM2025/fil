import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, menuOver } from './ui.jsx';

/** The menu for a "/" or "@" being typed in `field` (see mentions.js):
    `groups` of items under their headings, `active` the one Enter picks,
    `empty` what it says when there's nothing to list. It floats over the
    page under the field (or above it where there's more room; `up`, above
    it where it fits, as a chat's box wants), at the same size at any zoom,
    and keeps the field focused while it's clicked. */
export function MentionMenu({
  field,
  groups,
  active,
  empty,
  onPick,
  onHover,
  up = false,
}) {
  const ref = useRef(null);
  // Follows the field as it grows and as the canvas moves under it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !field) return;
    // The field's own window.
    const view = field.ownerDocument.defaultView || window;
    let frame;
    const place = () => {
      if (field.isConnected) {
        const r = field.getBoundingClientRect();
        const below = view.innerHeight - r.bottom - 14,
          above = r.top - 14;
        const h = Math.min(el.scrollHeight, 340);
        const down = up
          ? h > above && below > above
          : h <= below || below >= above;
        el.style.maxHeight =
          Math.max(120, Math.min(340, down ? below : above)) + 'px';
        el.style.top =
          (down ? r.bottom + 6 : Math.max(8, r.top - 6 - el.offsetHeight)) +
          'px';
        el.style.left =
          Math.max(8, Math.min(r.left, view.innerWidth - el.offsetWidth - 8)) +
          'px';
      }
      frame = view.requestAnimationFrame(place);
    };
    place();
    return () => view.cancelAnimationFrame(frame);
  }, [field, up]);
  // The active item stays in view as the arrow keys move through the list.
  useLayoutEffect(() => {
    ref.current
      ?.querySelector('button.on')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  let k = -1;
  return createPortal(
    <div
      ref={ref}
      className={'menu on lv-mention' + menuOver(field?.ownerDocument)}
      role="listbox"
      aria-label="Suggestions"
      style={{ top: -9999, left: -9999 }}
      // Rendered in the body, but React passes its events up to the node and
      // the canvas, which would read a press as one on the empty canvas
      // (blurring the field) or a scroll as a pan: they stop here. Clicking
      // an item leaves the caret in the field.
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      {groups.some((g) => g.items.length) ? (
        groups.map(
          (g) =>
            g.items.length > 0 && (
              <div key={g.h} role="group" aria-label={g.h}>
                <div className="mh">{g.h}</div>
                {g.items.map((it) => {
                  const i = ++k;
                  return (
                    <button
                      key={it.key}
                      type="button"
                      role="option"
                      aria-selected={i === active}
                      className={i === active ? 'on' : undefined}
                      onPointerMove={() => i !== active && onHover(i)}
                      onClick={() => onPick(it)}
                    >
                      {it.lead ? (
                        // Drawn by the list itself: a person's avatar, an emoji.
                        <span className="lv-mention-icon">{it.lead}</span>
                      ) : it.thumb ? (
                        <img
                          className="lv-mention-thumb"
                          src={it.thumb}
                          alt=""
                          draggable="false"
                        />
                      ) : (
                        <span className="lv-mention-icon">
                          <Icon
                            name={it.icon || 'book'}
                            style={it.color && { color: it.color }}
                          />
                        </span>
                      )}
                      <span className="mt">
                        <span className="lv-ellipsis">{it.label}</span>
                        {it.sub && (
                          <small className="lv-ellipsis">{it.sub}</small>
                        )}
                      </span>
                      {it.note && <span className="mk">{it.note}</span>}
                    </button>
                  );
                })}
              </div>
            ),
        )
      ) : (
        <p className="lv-mention-empty">{empty}</p>
      )}
    </div>,
    (field?.ownerDocument || document).body,
  );
}
