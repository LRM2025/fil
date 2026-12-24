import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CURVE_PRESETS,
  curveFrom,
  curveString,
  isCurve,
  parseCurve,
} from './curves.js';

/* Eases of one's own (curves.js). EasePick: a named ease or a custom
   curve, with the curve editor under it while it's a curve (a state's
   change, a camera's move). CurvePop: the same editor over the control
   that opened it (a timeline key). The editor draws the curve from start
   to end with its two handles to drag (a handle's height may go past the
   ends, for a bounce past and back), a dot that moves as it eases,
   presets to start from, and its four numbers to type. */

const CUSTOM = 'custom';
// The drawing: times 0–1 across, heights LO–HI up.
const W = 240,
  H = 156,
  PAD = 14,
  LO = -0.35,
  HI = 1.35;
const X = (x) => PAD + x * (W - 2 * PAD);
const Y = (y) => H - PAD - ((y - LO) / (HI - LO)) * (H - 2 * PAD);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r2 = (v) => Math.round(v * 100) / 100;

/** A named ease from `options` ({ value: label }) or a custom curve. */
export function EasePick({ label, value, options, onPick, disabled }) {
  const custom = isCurve(value);
  return (
    <>
      <label className="m3-pick">
        <span>{label}</span>
        <select
          className="input"
          value={custom ? CUSTOM : value}
          disabled={disabled}
          onChange={(e) =>
            onPick(
              e.target.value === CUSTOM
                ? curveString(curveFrom(value))
                : e.target.value,
            )
          }
        >
          {Object.entries(options).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
          <option value={CUSTOM}>Custom curve</option>
        </select>
      </label>
      {custom && (
        <CurveEditor value={value} disabled={disabled} onCommit={onPick} />
      )}
    </>
  );
}

/** Curve `value` to drag, pick or type; `onCommit(curve string)` once a
    change is let go of. */
export function CurveEditor({ value, onCommit, disabled }) {
  const [c, setC] = useState(() => curveFrom(value));
  const [drag, setDrag] = useState(0);
  const [text, setText] = useState(null);
  const svg = useRef(null);
  const live = useRef(c);
  live.current = c;
  useEffect(() => {
    if (!drag) setC(curveFrom(value));
    // Only a new value from outside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const commit = (next) => {
    const s = curveString(next);
    if (s !== value) onCommit(s);
  };
  const at = (e) => {
    const r = svg.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * H;
    return [
      clamp((px - PAD) / (W - 2 * PAD), 0, 1),
      clamp(LO + ((H - PAD - py) / (H - 2 * PAD)) * (HI - LO), LO, HI),
    ];
  };
  const move = (i, [x, y]) =>
    setC((p) =>
      i === 1 ? [r2(x), r2(y), p[2], p[3]] : [p[0], p[1], r2(x), r2(y)],
    );
  const handle = (i) => ({
    tabIndex: disabled ? -1 : 0,
    role: 'slider',
    'aria-label': i === 1 ? 'Start handle' : 'End handle',
    'aria-valuetext': `${c[i * 2 - 2]}, ${c[i * 2 - 1]}`,
    onPointerDown: (e) => {
      if (disabled || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag(i);
    },
    onPointerMove: (e) => drag === i && move(i, at(e)),
    onPointerUp: () => {
      if (drag !== i) return;
      setDrag(0);
      commit(live.current);
    },
    onPointerCancel: () => setDrag(0),
    // Arrows nudge it (Shift: ten times as far), let go to keep it.
    onKeyDown: (e) => {
      const d = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, 1],
        ArrowDown: [0, -1],
      }[e.key];
      if (!d || disabled) return;
      e.preventDefault();
      e.stopPropagation();
      const k = e.shiftKey ? 0.1 : 0.01;
      move(i, [
        clamp(c[i * 2 - 2] + d[0] * k, 0, 1),
        clamp(c[i * 2 - 1] + d[1] * k, LO, HI),
      ]);
    },
    onKeyUp: (e) => e.key.startsWith('Arrow') && commit(live.current),
  });
  const [x1, y1, x2, y2] = c;
  const path = `M${X(0)} ${Y(0)} C${X(x1)} ${Y(y1)} ${X(x2)} ${Y(y2)} ${X(1)} ${Y(1)}`;
  const typed = () => {
    const next = parseCurve(`cubic-bezier(${text})`);
    setText(null);
    if (next) {
      setC(next);
      commit(next);
    }
  };
  const css = `cubic-bezier(${c.join(', ')})`;
  return (
    <div className={'m3-curve' + (disabled ? ' off' : '')}>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className="m3-curve-box"
        aria-label="Easing curve"
      >
        <rect
          className="m3-curve-unit"
          x={X(0)}
          y={Y(1)}
          width={X(1) - X(0)}
          height={Y(0) - Y(1)}
          rx="3"
        />
        <line
          className="m3-curve-diag"
          x1={X(0)}
          y1={Y(0)}
          x2={X(1)}
          y2={Y(1)}
        />
        <line
          className="m3-curve-arm"
          x1={X(0)}
          y1={Y(0)}
          x2={X(x1)}
          y2={Y(y1)}
        />
        <line
          className="m3-curve-arm"
          x1={X(1)}
          y1={Y(1)}
          x2={X(x2)}
          y2={Y(y2)}
        />
        <path className="m3-curve-line" d={path} />
        <circle className="m3-curve-end" cx={X(0)} cy={Y(0)} r="3" />
        <circle className="m3-curve-end" cx={X(1)} cy={Y(1)} r="3" />
        {[1, 2].map((i) => (
          <g
            key={i}
            className={'m3-curve-h' + (drag === i ? ' on' : '')}
            {...handle(i)}
          >
            <circle
              className="m3-curve-hit"
              cx={X(c[i * 2 - 2])}
              cy={Y(c[i * 2 - 1])}
              r="13"
            />
            <circle
              className="m3-curve-dot"
              cx={X(c[i * 2 - 2])}
              cy={Y(c[i * 2 - 1])}
              r="5.5"
            />
          </g>
        ))}
      </svg>
      {/* The ease played: a dot crossing and back. */}
      <div className="m3-curve-run" aria-hidden="true">
        <i style={{ animationTimingFunction: css }} />
      </div>
      <div className="m3-curve-presets" role="group" aria-label="Curves">
        {Object.entries(CURVE_PRESETS).map(([k, p]) => (
          <button
            key={k}
            type="button"
            className="m3-chip"
            aria-pressed={p.c.every((v, i) => v === c[i])}
            disabled={disabled}
            onClick={() => (setC(p.c), commit(p.c))}
          >
            {p.label}
          </button>
        ))}
      </div>
      <input
        className="input m3-curve-nums"
        aria-label="Curve numbers"
        spellCheck="false"
        disabled={disabled}
        value={text ?? c.join(', ')}
        onChange={(e) => setText(e.target.value)}
        onBlur={typed}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.preventDefault();
            setText(null);
          }
        }}
      />
    </div>
  );
}

/** The curve editor over `anchor` (an element), for ease `value`; closes
    on a click outside it or Esc. */
export function CurvePop({ anchor, value, onCommit, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const a = anchor?.getBoundingClientRect();
    const p = ref.current?.getBoundingClientRect();
    if (!a || !p) return;
    const left = clamp(
      a.left + a.width / 2 - p.width / 2,
      8,
      window.innerWidth - p.width - 8,
    );
    const top =
      a.top - p.height - 8 > 8
        ? a.top - p.height - 8
        : Math.min(a.bottom + 8, window.innerHeight - p.height - 8);
    setPos({ left, top });
  }, [anchor]);
  useEffect(() => {
    const out = (e) =>
      !ref.current?.contains(e.target) &&
      !anchor?.contains(e.target) &&
      onClose();
    // Esc closes this, not the editor under it.
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('pointerdown', out, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', out, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [anchor, onClose]);
  return createPortal(
    <div
      ref={ref}
      className="m3-curvepop"
      role="dialog"
      aria-label="Easing curve"
      style={pos || { left: -9999, top: -9999 }}
    >
      <CurveEditor value={value} onCommit={onCommit} />
    </div>,
    document.body,
  );
}
