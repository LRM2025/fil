import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui.jsx';

/** A recorder's Setup: its button, what's set said under it (`summary`),
    and what it sets (`children`) in a panel over the button, closed by Esc
    or a press outside (the recorder doesn't hear those keys while it's
    open: Recorder.jsx looks for .ve-rec-pop). */
export default function RecSetup({ summary, disabled, children }) {
  const [at, setAt] = useState(null);
  const btn = useRef(null);
  useEffect(() => {
    if (disabled) setAt(null);
  }, [disabled]);
  return (
    <span className="ve-rec-setup">
      <button
        ref={btn}
        type="button"
        className={'btn btn-sm' + (at ? ' on' : '')}
        aria-expanded={!!at}
        disabled={disabled}
        onClick={() => setAt(at ? null : btn.current.getBoundingClientRect())}
      >
        <Icon name="sliders" />
        Setup
      </button>
      {summary && <small className="ve-rec-sum">{summary}</small>}
      {at && (
        <RecPop at={at} title="Setup" onClose={() => setAt(null)}>
          {children}
        </RecPop>
      )}
    </span>
  );
}

/** A tick in a recorder's Setup. */
export function Tick({ on, set, label }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      className={'fz-check' + (on ? ' on' : '')}
      onClick={() => set(!on)}
    >
      <span className="fz-box">{on && <Icon name="check" />}</span>
      {label}
    </button>
  );
}

/** A recorder's panel (`title`, what's in it: `children`) over a button
    (its rect `at`), its right edge on the button's, closed by Esc or a
    press outside it and outside `own` (its button's box, which toggles
    it): Setup's, and a take's More (RecordAgain.jsx). A press on the dim
    around the recorder closes just this, not the recorder (and a take on
    review with it). The recorder doesn't hear its keys while it's open
    (Recorder.jsx looks for .ve-rec-pop). */
export function RecPop({
  at,
  title,
  own = '.ve-rec-setup',
  onClose,
  children,
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const w = el.offsetWidth,
      h = el.offsetHeight;
    // Over the button, its right edge on the button's.
    setPos({
      left: Math.max(8, Math.min(innerWidth - w - 8, at.right - w)),
      top: Math.max(8, at.top - h - 8),
    });
  }, [at]);
  useEffect(() => {
    const down = (e) => {
      if (
        ref.current?.contains(e.target) ||
        e.target.closest?.('.menu') ||
        e.target.closest?.(own)
      )
        return;
      if (e.target.classList?.contains('ve-rec-scrim')) e.stopPropagation();
      onClose();
    };
    const key = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.menu.on')) return;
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
  }, [onClose, own]);
  return createPortal(
    <div
      ref={ref}
      className="ve-rec-pop"
      role="dialog"
      aria-label={title}
      style={pos || { left: -9999, top: 0 }}
    >
      <b className="ve-rec-pop-h">{title}</b>
      {children}
    </div>,
    document.body,
  );
}
