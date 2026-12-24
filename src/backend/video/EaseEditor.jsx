import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Field, Label, Select } from '../design/designFields.jsx';
import {
  CURVE_PRESETS,
  CURVE_OF,
  curveString,
  parseCurve,
} from '../model3d/curves.js';
import {
  SPRINGS,
  SPRING_LIMITS,
  easeFn,
  parseSpring,
  springLength,
  springString,
} from './eases.js';
import { KEY_EASES } from './keys.js';

/* How a keyframe eases to the next one (eases.js), as Figma Motion shows
   it: a named ease, a curve of one's own (its two handles to drag, presets
   to start from, its four numbers to type) or a spring (stiffness,
   damping and mass, Figma's four springs to start from). Drawn as it
   moves, with a dot that plays it. EaseEditor sits in the inspector's
   grid (VideoInspector.jsx); EasePop is the same over a keyframe on the
   timeline, opened by double-clicking it. */

const CURVE = 'curve',
  SPRING = 'spring';
// The drawing: times 0–1 across, heights LO–HI up (room for a spring's
// bounce past its mark, and a curve's wind up before it).
const W = 240,
  H = 150,
  PAD = 12,
  LO = -0.45,
  HI = 1.5;
const X = (x) => PAD + x * (W - 2 * PAD);
const Y = (y) => H - PAD - ((y - LO) / (HI - LO)) * (H - 2 * PAD);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** What kind of ease `e` is: a name, CURVE or SPRING. */
export const easeKind = (e) =>
  parseCurve(e) ? CURVE : parseSpring(e) ? SPRING : e || 'smooth';
/** Ease `e` in a word or two, for a menu or a tip. */
export function easeLabel(e) {
  const kind = easeKind(e);
  if (kind === CURVE)
    return (
      Object.values(CURVE_PRESETS).find((p) => curveString(p.c) === e)?.label ||
      'Custom curve'
    );
  if (kind === SPRING)
    return (
      (Object.values(SPRINGS).find((s) => springString(s.s) === e)?.label ||
        'Custom') + ' spring'
    );
  return KEY_EASES.find((k) => k[0] === kind)?.[1] || 'Mixed';
}
// Ease `e` as CSS plays it, for the dot: a curve as it is, anything else
// as the line through its points.
function cssEase(e) {
  if (parseCurve(e)) return e;
  const f = easeFn(e);
  const n = 48;
  return `linear(${Array.from({ length: n + 1 }, (_, i) => r2(e === 'hold' && i < n ? 0 : f(i / n)) || 0).join(', ')})`;
}

/** Ease `value` (or 'mixed') to pick, drag or type, keyframes `length`
    seconds apart; `onCommit(ease, o)` once a change is let go of (`o.merge`
    while a number's being scrubbed: one undo step). */
export function EaseEditor({ value, length, onCommit, disabled }) {
  const kind = value === 'mixed' ? null : easeKind(value);
  const pick = (v) => {
    if (v === CURVE)
      onCommit(curveString(CURVE_OF[kind] || CURVE_PRESETS.out.c));
    else if (v === SPRING) onCommit(springString(SPRINGS.quick.s));
    else onCommit(v);
  };
  return (
    <>
      <Select
        col="ab"
        tip="Ease"
        value={kind}
        ph="mixed"
        display={value === 'mixed' ? 'Mixed' : undefined}
        options={[
          ...KEY_EASES.map(([v, label]) => ({ v, label })),
          { sep: true },
          { v: CURVE, label: 'Custom curve' },
          { v: SPRING, label: 'Spring' },
        ]}
        onChange={pick}
      />
      {value !== 'mixed' && (
        <EaseGraph value={value} disabled={disabled} onCommit={onCommit} />
      )}
      {kind === CURVE && (
        <CurveRow value={value} onCommit={onCommit} disabled={disabled} />
      )}
      {kind === SPRING && (
        <SpringRow
          value={value}
          length={length}
          onCommit={onCommit}
          disabled={disabled}
        />
      )}
    </>
  );
}

// The ease drawn from start to end, its handles to drag when it's a curve.
function EaseGraph({ value, onCommit, disabled }) {
  const curve = parseCurve(value);
  const [c, setC] = useState(curve);
  const [drag, setDrag] = useState(0);
  const svg = useRef(null);
  const live = useRef(c);
  live.current = c;
  useEffect(() => {
    if (!drag) setC(parseCurve(value));
    // Only a new value from outside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const shown = c ? curveString(c) : value;
  const f = easeFn(shown);
  let path;
  if (c)
    path = `M${X(0)} ${Y(0)} C${X(c[0])} ${Y(c[1])} ${X(c[2])} ${Y(c[3])} ${X(1)} ${Y(1)}`;
  else if (value === 'hold') path = `M${X(0)} ${Y(0)} H${X(1)} V${Y(1)}`;
  else
    path =
      'M' +
      Array.from(
        { length: 97 },
        (_, i) => `${r2(X(i / 96))} ${r2(Y(clamp(f(i / 96), LO, HI)))}`,
      ).join(' L');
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
  const commit = (next) => {
    const s = curveString(next);
    if (s !== value) onCommit(s);
  };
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
  return (
    <div className={'ve-ease' + (disabled ? ' off' : '')}>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className="ve-ease-box"
        aria-label={`Ease: ${easeLabel(shown)}`}
      >
        <rect
          className="ve-ease-unit"
          x={X(0)}
          y={Y(1)}
          width={X(1) - X(0)}
          height={Y(0) - Y(1)}
          rx="3"
        />
        <line
          className="ve-ease-diag"
          x1={X(0)}
          y1={Y(0)}
          x2={X(1)}
          y2={Y(1)}
        />
        {c && (
          <>
            <line
              className="ve-ease-arm"
              x1={X(0)}
              y1={Y(0)}
              x2={X(c[0])}
              y2={Y(c[1])}
            />
            <line
              className="ve-ease-arm"
              x1={X(1)}
              y1={Y(1)}
              x2={X(c[2])}
              y2={Y(c[3])}
            />
          </>
        )}
        <path className="ve-ease-line" d={path} />
        <circle className="ve-ease-end" cx={X(0)} cy={Y(0)} r="3" />
        <circle className="ve-ease-end" cx={X(1)} cy={Y(1)} r="3" />
        {c &&
          [1, 2].map((i) => (
            <g
              key={i}
              className={'ve-ease-h' + (drag === i ? ' on' : '')}
              {...handle(i)}
            >
              <circle
                className="ve-ease-hit"
                cx={X(c[i * 2 - 2])}
                cy={Y(c[i * 2 - 1])}
                r="13"
              />
              <circle
                className="ve-ease-dot"
                cx={X(c[i * 2 - 2])}
                cy={Y(c[i * 2 - 1])}
                r="5.5"
              />
            </g>
          ))}
      </svg>
      {/* The ease played: a dot crossing and back. */}
      <div className="ve-ease-run" aria-hidden="true">
        <i key={shown} style={{ animationTimingFunction: cssEase(shown) }} />
      </div>
    </div>
  );
}

// A curve's presets and its four numbers.
function CurveRow({ value, onCommit, disabled }) {
  const c = parseCurve(value);
  const [text, setText] = useState(null);
  const typed = () => {
    const next = parseCurve(`cubic-bezier(${text})`);
    setText(null);
    if (next && curveString(next) !== value) onCommit(curveString(next));
  };
  return (
    <>
      <div className="ve-ease-chips" role="group" aria-label="Curves">
        {Object.entries(CURVE_PRESETS).map(([k, p]) => (
          <button
            key={k}
            type="button"
            className="ve-ease-chip"
            aria-pressed={curveString(p.c) === value}
            disabled={disabled}
            onClick={() => onCommit(curveString(p.c))}
          >
            {p.label}
          </button>
        ))}
      </div>
      <input
        className="input ve-ease-nums"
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
    </>
  );
}

// A spring's presets, its three numbers, and how long it takes on its own.
function SpringRow({ value, length, onCommit, disabled }) {
  const s = parseSpring(value);
  const set = (i, v, o) => {
    const n = num(v);
    if (n == null) return;
    const next = s.slice();
    next[i] = clamp(n, ...SPRING_LIMITS[i]);
    onCommit(springString(next), o);
  };
  const own = springLength(s);
  return (
    <>
      <div className="ve-ease-chips" role="group" aria-label="Springs">
        {Object.entries(SPRINGS).map(([k, p]) => (
          <button
            key={k}
            type="button"
            className="ve-ease-chip"
            aria-pressed={springString(p.s) === value}
            disabled={disabled}
            onClick={() => onCommit(springString(p.s))}
          >
            {p.label}
          </button>
        ))}
      </div>
      <Field
        prefix="Stiffness"
        tip="Stiffness"
        unit=""
        col="ab"
        min={1}
        max={1000}
        value={String(s[0])}
        onChange={(v, o) => set(0, v, { merge: o?.merge && 'spring-k' })}
      />
      <Field
        prefix="Damping"
        tip="Damping"
        unit=""
        col="a"
        min={1}
        max={100}
        value={String(s[1])}
        onChange={(v, o) => set(1, v, { merge: o?.merge && 'spring-c' })}
      />
      <Field
        prefix="Mass"
        tip="Mass"
        unit=""
        col="b"
        min={0.1}
        max={10}
        step={0.1}
        value={String(s[2])}
        onChange={(v, o) => set(2, v, { merge: o?.merge && 'spring-m' })}
      />
      <Label tone="ve-hint">
        On its own it settles in {r2(own)} s
        {length > 0
          ? `; here it’s fitted to the ${r2(length)} s to the next keyframe.`
          : '.'}
      </Label>
    </>
  );
}

/** The ease editor over `anchor` (a keyframe on the timeline); closes on a
    click outside it (or in a menu it opened) or Esc. */
export function EasePop({ anchor, value, length, onCommit, onClose }) {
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
      a.top - p.height - 10 > 8
        ? a.top - p.height - 10
        : Math.min(a.bottom + 10, window.innerHeight - p.height - 8);
    setPos({ left, top });
  }, [anchor, value]);
  useEffect(() => {
    const out = (e) =>
      !ref.current?.contains(e.target) &&
      !e.target.closest?.('.menu') &&
      onClose();
    // Esc closes this, not the editor under it.
    const key = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.menu.on')) return;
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
  }, [onClose]);
  return createPortal(
    <div
      ref={ref}
      className="ve-easepop"
      role="dialog"
      aria-label="Ease to the next keyframe"
      style={pos || { left: -9999, top: -9999 }}
    >
      <div className="fz-b">
        <Label tone="ve-sub">Ease to the next keyframe</Label>
        <EaseEditor value={value} length={length} onCommit={onCommit} />
      </div>
    </div>,
    document.body,
  );
}
