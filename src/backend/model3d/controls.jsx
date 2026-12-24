import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';

/* The 3D editor's fields (ModelEditor.jsx's Part tab, ScenePanel.jsx's
   Scene tab): sections that fold, numbers, sliders and colours that show
   a change as it's made and keep it as one step once let go, choices and
   switches. */

/** Whether section `id` is open, as it was last left (else `open`). */
function useFold(id, open) {
  const key = id ? `fil.3d.fold.${id}` : null;
  const [on, setOn] = useState(() => {
    try {
      const v = key && localStorage.getItem(key);
      return v === '1' ? true : v === '0' ? false : open;
    } catch {
      return open;
    }
  });
  const flip = () =>
    setOn((was) => {
      try {
        if (key) localStorage.setItem(key, was ? '0' : '1');
      } catch {
        // (Kept for this visit only.)
      }
      return !was;
    });
  return [on, flip, setOn];
}
/** A section of a panel: its title, buttons on the right (`actions`) and
    what's in it. With `id` it folds (`open` at first, then as left), and
    folded it says in a few words what it holds (`summary`). Each new
    `reveal` (a count) opens it and brings it into view, as something
    elsewhere asks for it (the Export menu's Check it first). */
export function Section({
  id,
  title,
  summary,
  actions,
  open = true,
  reveal = 0,
  className = '',
  children,
}) {
  const [on, flip, setOn] = useFold(id, open);
  const shown = !id || on;
  const box = useRef(null);
  useEffect(() => {
    if (!reveal) return;
    setOn(true);
    requestAnimationFrame(() =>
      box.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }),
    );
  }, [reveal]);
  return (
    <section
      ref={box}
      className={
        'm3-sec' +
        (className ? ' ' + className : '') +
        (shown ? '' : ' is-folded')
      }
    >
      <header className="m3-sec-h">
        {id ? (
          <button
            type="button"
            className="m3-fold"
            aria-expanded={on}
            onClick={flip}
          >
            <h3>{title}</h3>
            {!on && summary ? <small>{summary}</small> : null}
            <Icon name={on ? 'chev-d' : 'chev-r'} />
          </button>
        ) : (
          <h3>{title}</h3>
        )}
        {actions && shown ? (
          <span className="m3-sec-acts">{actions}</span>
        ) : null}
      </header>
      {shown && children}
    </section>
  );
}

/** A number field that commits on Enter or blur; `unit` follows the
    number (3 kg). */
export function Num({
  label,
  value,
  step = 0.01,
  onCommit,
  disabled,
  unit = '',
}) {
  const [draft, setDraft] = useState(null);
  const shown =
    draft ??
    (Number.isFinite(value) ? String(Math.round(value * 1000) / 1000) : '');
  const commit = () => {
    if (draft == null) return;
    const n = Number(draft);
    setDraft(null);
    if (Number.isFinite(n) && n !== value) onCommit(n);
  };
  return (
    <label className={'m3-num' + (unit ? ' has-unit' : '')}>
      {label ? <span>{label}</span> : null}
      {unit ? <i>{unit}</i> : null}
      <input
        type="text"
        inputMode="decimal"
        value={shown}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(null);
            e.currentTarget.blur();
            e.stopPropagation();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const n =
              (Number(shown) || 0) +
              (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
            setDraft(null);
            onCommit(Math.round(n * 1000) / 1000);
          }
        }}
      />
    </label>
  );
}

/** A slider (0–1 unless given) that previews as it moves and commits once
    let go; `unit` follows the number shown (°). */
export function Slide({
  label,
  value,
  onPreview,
  onCommit,
  disabled,
  min = 0,
  max = 1,
  step = 0.01,
  unit = '',
}) {
  const ok = Number.isFinite(value);
  const at = ok ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const digits = step >= 1 ? 0 : 2;
  return (
    <label className="m3-slide">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={ok ? value : min}
        style={{ '--v': `${at * 100}%` }}
        disabled={disabled}
        onChange={(e) => onPreview(+e.target.value)}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
      />
      <b>{ok ? value.toFixed(digits) + unit : '—'}</b>
    </label>
  );
}

/** A colour well that previews as it moves and commits once the picker
    closes (the native change event: React's onChange fires on each move). */
export function ColorWell({
  label,
  value,
  onPreview,
  onCommit,
  disabled,
  children,
}) {
  const ref = useRef(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  useEffect(() => {
    const el = ref.current;
    const on = () => commit.current();
    el.addEventListener('change', on);
    return () => el.removeEventListener('change', on);
  }, []);
  return (
    <label className="m3-color">
      <span>{label}</span>
      <input
        ref={ref}
        type="color"
        value={value}
        disabled={disabled}
        onChange={(e) => onPreview(e.target.value)}
      />
      <code>{value}</code>
      {children}
    </label>
  );
}

/** A choice from `options` ({ value: label }). */
export function Pick({ label, value, options, onPick, disabled }) {
  return (
    <label className="m3-pick">
      <span>{label}</span>
      <select
        className="input"
        value={value}
        disabled={disabled}
        onChange={(e) => onPick(e.target.value)}
      >
        {Object.entries(options).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
/** A row of buttons, one pressed: `options` { value: label }. */
export function Seg({ label, value, options, onPick, disabled }) {
  return (
    <div className="m3-pick">
      <span>{label}</span>
      <div className="seg m3-seg" role="group" aria-label={label}>
        {Object.entries(options).map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            disabled={disabled}
            onClick={() => onPick(v)}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
/** An on/off switch with its label. */
export function Toggle({ label, on, onFlip, disabled }) {
  return (
    <div className="m3-toggle">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={!!on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onFlip(!on)}
      />
    </div>
  );
}
