import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, useUI } from '../ui.jsx';
import { PopBeside } from './designFields.jsx';
import { barPlace, placeBy } from './floatPlace.js';
import './floatBar.css';

/* The floating bar by a selection on a stage, as in Figma Make, shared by
   the editors that have one: a page's layers (FloatBar.jsx), a React
   app's elements (ReactFloatBar.jsx) and a slide's (deck/DeckFloatBar.jsx).
   Each draws its own fields in it; this is the bar, its popovers and the
   line that asks the agent. */

const keep = (e) => e.stopPropagation();

/** Whether the bar shows, in every editor (View › Options by the
    selection in the Fil menu, or Hide this bar in its ⋯): `[on, show]`. */
export function useFloatBarOn() {
  const read = () => {
    try {
      return localStorage.getItem('fil.design.floatBar') !== 'off';
    } catch {
      return true;
    }
  };
  const [on, setOn] = useState(read);
  // Changed in another editor open beside this one.
  useEffect(() => {
    const heard = () => setOn(read);
    addEventListener('fil-float-bar', heard);
    return () => removeEventListener('fil-float-bar', heard);
  }, []);
  const show = useCallback((v) => {
    setOn(v);
    try {
      localStorage.setItem('fil.design.floatBar', v ? 'on' : 'off');
    } catch {
      // (Private windows: as it is until the editor closes.)
    }
    dispatchEvent(new Event('fil-float-bar'));
  }, []);
  return [on, show];
}

/** The bar itself, for a page's layers (FloatBar.jsx), a React app's
    elements (ReactFloatBar.jsx) and a slide's (deck/DeckFloatBar.jsx):
    over the selection's `box` on a stage `stage` [w, h] (in stage pixels),
    placed by floatPlace.js, with one popover open at a time, the line that
    asks the agent (`onAsk`, given what's typed; `askTip` on its send) and
    the ⋯ menu (`menu`, `onMenu`). `tools({ pop, toggle,
    close, btn, sep })` draws the selection's options; a popover whose key
    `labels` names holds `sections(key)`. `open` (a popover's key) opens
    that popover by its button, as a key does, then `onOpened`. */
export function BarFrame({
  box,
  stage,
  name,
  onAsk,
  askTip = 'Send to the agent',
  menu,
  onMenu,
  onHover,
  tools,
  sections,
  labels,
  open = null,
  onOpened,
}) {
  const { openMenu } = useUI();
  const ref = useRef(null);
  const [size, setSize] = useState(null);
  // The popover open from the bar ({ k, at }), and the line to the agent.
  const [pop, setPop] = useState(null);
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState('');
  // Gone from under the pointer (sent to the agent, a new selection): the
  // page lights up under it again.
  const hoverRef = useRef(onHover);
  hoverRef.current = onHover;
  useEffect(() => () => hoverRef.current?.(false), []);
  // Its size, measured before it's first drawn (so it's never drawn out
  // of place) and as it changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setSize((s) =>
        s && s[0] === el.offsetWidth && s[1] === el.offsetHeight
          ? s
          : [el.offsetWidth, el.offsetHeight],
      );
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Over the layer when there's room, else under it, else at the stage's
  // top over it (a layer taller than the view); its popovers open on the
  // side away from it.
  const place = barPlace(box, stage, size || [0, 0]);
  // Where the bar, the selection and the stage are in the window, for
  // its popovers.
  const near = () => {
    const bar = ref.current?.getBoundingClientRect() || {
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    };
    const st = ref.current?.offsetParent?.getBoundingClientRect();
    if (!st) return { bar, away: place.away };
    const sel = {
      left: st.left + box.left,
      right: st.left + box.left + box.width,
      top: st.top + box.top,
      bottom: st.top + box.top + box.height,
    };
    return {
      bar,
      away: place.away,
      sel,
      area: { left: st.left, right: st.right },
    };
  };
  // One popover at a time: its button again closes it. (A colour's or a
  // font's closes itself on the press, before the button's click: that
  // click doesn't open it again.)
  const shut = useRef(null);
  const toggle = (k) => (e) => {
    const at = e.currentTarget.getBoundingClientRect();
    const just =
      shut.current?.k === k && performance.now() - shut.current.t < 400;
    shut.current = null;
    if (!just) setPop((p) => (p?.k === k ? null : { k, at }));
  };
  const close = useCallback(() => {
    setPop((p) => {
      if (p) shut.current = { k: p.k, t: performance.now() };
      return null;
    });
  }, []);
  useEffect(() => {
    if (!open) return;
    const b = ref.current?.querySelector(`[data-pop="${open}"]`);
    if (b) {
      setAsking(false);
      setPop({ k: open, at: b.getBoundingClientRect() });
    }
    onOpened?.();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const ask = () => {
    const p = text.trim();
    if (!p) return;
    onAsk(p);
    setText('');
    setAsking(false);
  };
  const btn = (k, icon, tip) => (
    <button
      type="button"
      className={'fz-ib dz-fb-ib' + (pop?.k === k ? ' on' : '')}
      aria-label={tip}
      aria-expanded={pop?.k === k}
      data-tip={tip}
      data-pop={k}
      onClick={toggle(k)}
    >
      <Icon name={icon} />
    </button>
  );
  const sep = <span className="dz-fb-sep" aria-hidden="true" />;

  return (
    <PopBeside.Provider value={near}>
      <div
        ref={ref}
        className={'dz-fbar' + (asking ? ' is-asking' : '')}
        style={{
          left: place.left,
          top: place.top,
          visibility: size ? undefined : 'hidden',
        }}
        role="toolbar"
        aria-label={`${name || 'Layer'} options`}
        // The stage's own presses (select, drag, marquee) and hover stay
        // under the bar.
        onPointerDown={keep}
        onPointerMove={keep}
        onPointerEnter={() => onHover?.(true)}
        onPointerLeave={() => onHover?.(false)}
        onDoubleClick={keep}
        onContextMenu={keep}
      >
        {asking ? (
          <>
            <Icon name="spark" className="i dz-fb-spark" />
            <input
              className="dz-fb-ask"
              autoFocus
              value={text}
              placeholder={`Ask about ${name || 'this layer'}, or what should change`}
              aria-label="Ask the agent about this layer"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  ask();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setAsking(false);
                }
              }}
            />
            <button
              type="button"
              className="dz-fb-send"
              aria-label="Send to the agent"
              data-tip={askTip}
              disabled={!text.trim()}
              onClick={ask}
            >
              <Icon name="arrow-u" />
            </button>
            <button
              type="button"
              className="fz-ib dz-fb-ib"
              aria-label="Back to the options"
              data-tip="Back to the options"
              onClick={() => setAsking(false)}
            >
              <Icon name="x" />
            </button>
          </>
        ) : (
          <>
            {tools({ pop, toggle, close, btn, sep })}
            {onAsk && (
              <>
                {sep}
                <button
                  type="button"
                  className="btn btn-sm btn-plain dz-fb-btn dz-fb-askbtn"
                  data-tip="Ask the agent about this layer, or for a change to it"
                  onClick={() => {
                    setPop(null);
                    setAsking(true);
                  }}
                >
                  <Icon name="spark" />
                  Ask
                </button>
              </>
            )}
            {menu && (
              <button
                type="button"
                className="fz-ib dz-fb-ib"
                aria-label="More"
                data-tip="More"
                onClick={(e) => openMenu(e.currentTarget, menu(), onMenu)}
              >
                <Icon name="dots" />
              </button>
            )}
          </>
        )}
      </div>
      {pop && labels[pop.k] && (
        <BarPop
          key={pop.k}
          anchor={pop.at}
          by={near}
          label={labels[pop.k]}
          onClose={close}
        >
          {sections(pop.k)}
        </BarPop>
      )}
    </PopBeside.Provider>
  );
}

/** A popover of the bar, holding sections of the inspector: by the bar,
    clear of the selection. Esc or a press outside it and the bar closes
    it; a popover opened from it (a colour, a font) closes first, and opens
    beside it. */
function BarPop({ anchor, by, label, onClose, children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const place = () => {
      const at = placeBy(by(), anchor, el.offsetWidth, el.offsetHeight);
      setPos((p) => (p && p.left === at.left && p.top === at.top ? p : at));
    };
    place();
    // Kept on screen as what's in it grows (a section opened).
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
    // `by` reads the bar where it is now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);
  useEffect(() => {
    const down = (e) => {
      if (
        ref.current?.contains(e.target) ||
        e.target.closest?.('.fz-pop, .menu, .dz-fbar, .modal')
      )
        return;
      onClose();
    };
    const key = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.menu.on')) return;
      if (
        [...document.querySelectorAll('.fz-pop')].some((p) => p !== ref.current)
      )
        return;
      // A field in it takes the first Esc (back to what it was).
      if (
        ref.current?.contains(e.target) &&
        e.target.closest?.('.fz-field input, .fz-hexin')
      )
        return;
      // Taken: the full view behind doesn't close too.
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [onClose]);
  return createPortal(
    <div
      ref={ref}
      className="fz-pop dz-fbpop"
      style={pos || { left: -9999, top: 0 }}
      role="dialog"
      aria-label={label}
      // (Portaled, its events still reach the stage through React.)
      onPointerDown={keep}
      onPointerMove={keep}
      onDoubleClick={keep}
      onContextMenu={keep}
      onKeyDown={keep}
    >
      <PopBeside.Provider
        value={() => ({ beside: ref.current?.getBoundingClientRect() })}
      >
        {children}
      </PopBeside.Provider>
    </div>,
    document.body,
  );
}
