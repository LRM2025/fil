import { useLayoutEffect, useRef, useState } from 'react';
import { CURVE_Y, curveFrom, curveString } from './curves.js';
import { PROPS, typeOf, valueAt } from './timeline.js';

/* The scene timeline's graph (SceneTimeline.jsx, Graph): one property's
   values over time, a line for each of its numbers (x, y and z, or one),
   zoomed and scrolled with the lanes. Its keys sit on the lines: dragged
   sideways they move in time with the others picked (snapping as in the
   lanes), up or down they change that number. Each key picked shows the
   two handles of its ease to the next key (a curve, curves.js), drawn on
   the number that changes most; dragged, they shape the ease all its
   numbers share. Its height fits what it shows. */

const PAD = 16;
const AXES = ['x', 'y', 'z'];
const near = (a, b) => Math.abs(a - b) < 1e-3;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r3 = (v) => Math.round(v * 1000) / 1000;
/** A round step for about `n` lines over `range`. */
function niceStep(range, n = 4) {
  const raw = range / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) || raw;
}

export default function TimelineGraph({
  tl,
  row,
  from,
  span,
  ticks,
  locked,
  isOn,
  shownAt,
  press,
  shifter,
  dragFrom,
  put,
}) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    const ro = new ResizeObserver(() =>
      setSize({ w: el.clientWidth, h: el.clientHeight }),
    );
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  // A value or ease dragged, shown before it's let go: { t, v } or { t, e }.
  const [over, setOver] = useState(null);
  // The values' range, held while a key is dragged so it doesn't jump.
  const held = useRef(null);
  const tr = row ? tl?.tracks[row] : null;
  if (!tr) {
    return (
      <div className="m3-tg" ref={box}>
        <p className="m3-tl-empty">
          Key a part’s place, turn, size or opacity, a light, or the look to see
          its curve here.
        </p>
      </div>
    );
  }
  const many = typeOf(tr.prop) === 'v3';
  const chans = many ? [0, 1, 2] : [null];
  const at = (v, c) => (c === null ? v : v[c]);
  // Its keys as shown: moved by a drag, a value or ease being dragged.
  const keys = tr.keys
    .map((k) => {
      const o = over && near(over.t, k.t) ? over : null;
      return {
        ...k,
        t: shownAt(row, k.t),
        v: o?.v ?? k.v,
        e: o?.e ?? k.e,
        was: k.t,
      };
    })
    .sort((a, b) => a.t - b.t);
  const track = { ...tr, keys };
  const { w, h } = size;
  const n = Math.max(40, Math.min(320, Math.round(w / 3)));
  const samples = [];
  for (let i = 0; i <= n; i++) {
    const t = from + (i / n) * span;
    samples.push([t, valueAt(track, t)]);
  }
  // The handles of the eases out of the keys picked: on the number that
  // changes most between the key and the next.
  const handles = [];
  keys.forEach((a, i) => {
    const b = keys[i + 1];
    if (!b || !isOn(row, a.was) || a.e === 'step') return;
    const c = many
      ? [0, 1, 2].reduce(
          (m, j) =>
            Math.abs(b.v[j] - a.v[j]) > Math.abs(b.v[m] - a.v[m]) ? j : m,
          0,
        )
      : null;
    const dv = at(b.v, c) - at(a.v, c);
    if (Math.abs(dv) < 1e-9) return;
    const curve = curveFrom(a.e);
    const dt = b.t - a.t;
    const v0 = at(a.v, c);
    handles.push({
      a,
      b,
      c,
      dv,
      dt,
      curve,
      h1: [a.t + curve[0] * dt, v0 + curve[1] * dv],
      h2: [a.t + curve[2] * dt, v0 + curve[3] * dv],
    });
  });
  // The range shown: every line, key and handle, with room; while a key
  // is dragged it only grows, so the graph doesn't jump under the pointer.
  let [lo, hi] = [Infinity, -Infinity];
  const see = (v) => {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  };
  for (const [, v] of samples) for (const c of chans) see(at(v, c));
  for (const k of keys) for (const c of chans) see(at(k.v, c));
  for (const hd of handles) [hd.h1[1], hd.h2[1]].forEach(see);
  const m = hi - lo < 1e-6 ? Math.max(1, Math.abs(lo) * 0.5) : (hi - lo) * 0.12;
  [lo, hi] = [lo - m, hi + m];
  if (held.current)
    [lo, hi] = [Math.min(lo, held.current[0]), Math.max(hi, held.current[1])];
  const X = (t) => ((t - from) / span) * w;
  const Y = (v) => PAD + ((hi - v) / (hi - lo)) * Math.max(1, h - 2 * PAD);
  const vAt = (py) => hi - ((py - PAD) / Math.max(1, h - 2 * PAD)) * (hi - lo);
  const step = niceStep(hi - lo);
  const lines = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
    lines.push(r3(v));

  for (const hd of handles)
    [hd.p1, hd.p2] = [hd.h1, hd.h2].map(([t, v]) => [X(t), Y(v)]);
  const ref = (k) => ({
    kind: tr.kind,
    target: tr.target,
    prop: tr.prop,
    time: k.was,
  });

  /** A key's dot pressed: picked; dragged sideways it moves (with the
      others picked), up or down it changes number `c`. */
  const grabKey = (e, k, c) => {
    e.stopPropagation();
    if (e.button !== 0 || locked) return;
    e.preventDefault();
    const p = press(e, [{ id: row, t: k.was }]);
    if (!p) return;
    const sh = shifter(p.keys);
    const range = [lo, hi];
    const y0 = Y(at(k.v, c));
    let mode = null;
    let v = k.v;
    dragFrom(
      e,
      (ev, dx, dy) => {
        mode ||= Math.abs(dx) > Math.abs(dy) ? 'time' : 'value';
        if (mode === 'time') return sh.to(dx, ev);
        held.current = range;
        const n = r3(vAt(y0 + dy));
        v = c === null ? n : k.v.map((x, j) => (j === c ? n : x));
        setOver({ t: k.was, v });
      },
      (moved) => {
        held.current = null;
        setOver(null);
        if (!moved) return p.click?.();
        if (mode === 'time') sh.end();
        else
          put(
            [{ t: 'tlKey', ...ref(k), value: v }],
            `${PROPS[tr.kind][tr.prop]} key`,
          );
      },
    );
  };
  /** An ease's handle dragged: its curve, shared by all the numbers. */
  const grabHandle = (e, hd, which) => {
    e.stopPropagation();
    if (e.button !== 0 || locked) return;
    e.preventDefault();
    const r = box.current.getBoundingClientRect();
    held.current = [lo, hi];
    let curve = hd.curve;
    dragFrom(
      e,
      (ev) => {
        const t = from + ((ev.clientX - r.left) / Math.max(1, w)) * span;
        const fx = clamp((t - hd.a.t) / hd.dt, 0, 1);
        const fy = clamp(
          (vAt(ev.clientY - r.top) - at(hd.a.v, hd.c)) / hd.dv,
          ...CURVE_Y,
        );
        curve =
          which === 1
            ? [fx, fy, curve[2], curve[3]]
            : [curve[0], curve[1], fx, fy];
        setOver({ t: hd.a.was, e: curveString(curve) });
      },
      (moved) => {
        held.current = null;
        setOver(null);
        if (moved)
          put(
            [{ t: 'tlEase', ...ref(hd.a), ease: curveString(curve) }],
            'Ease key',
          );
      },
    );
  };

  return (
    <div className="m3-tg" ref={box}>
      {w > 0 && h > 0 && (
        <svg
          width={w}
          height={h}
          aria-label={`${PROPS[tr.kind][tr.prop]} over time`}
        >
          {ticks.map((t) => (
            <line
              key={'t' + t}
              className="m3-tg-grid"
              x1={X(t)}
              x2={X(t)}
              y1={0}
              y2={h}
            />
          ))}
          {lines.map((v) => (
            <g key={'v' + v}>
              <line className="m3-tg-grid" x1={0} x2={w} y1={Y(v)} y2={Y(v)} />
              <text className="m3-tg-label" x={4} y={Y(v) - 3}>
                {v}
              </text>
            </g>
          ))}
          {chans.map((c) => (
            <path
              key={'l' + c}
              className={'m3-tg-line' + (c === null ? '' : ' is-' + AXES[c])}
              d={samples
                .map(
                  ([t, v], i) =>
                    `${i ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(at(v, c)).toFixed(1)}`,
                )
                .join('')}
            />
          ))}
          {handles.map((hd) => (
            <g key={'h' + hd.a.was} className="m3-tg-handles">
              <line
                x1={X(hd.a.t)}
                y1={Y(at(hd.a.v, hd.c))}
                x2={hd.p1[0]}
                y2={hd.p1[1]}
              />
              <line
                x1={X(hd.b.t)}
                y1={Y(at(hd.b.v, hd.c))}
                x2={hd.p2[0]}
                y2={hd.p2[1]}
              />
              <circle
                role="presentation"
                cx={hd.p1[0]}
                cy={hd.p1[1]}
                r={4}
                onPointerDown={(e) => grabHandle(e, hd, 1)}
              />
              <circle
                role="presentation"
                cx={hd.p2[0]}
                cy={hd.p2[1]}
                r={4}
                onPointerDown={(e) => grabHandle(e, hd, 2)}
              />
            </g>
          ))}
          {keys.map((k) =>
            chans.map((c) => (
              <rect
                key={k.was + ':' + c}
                role="presentation"
                data-id={row}
                data-t={k.was}
                className={
                  'm3-tg-key' +
                  (c === null ? '' : ' is-' + AXES[c]) +
                  (isOn(row, k.was) ? ' on' : '')
                }
                x={X(k.t) - 4.5}
                y={Y(at(k.v, c)) - 4.5}
                width={9}
                height={9}
                rx={1.5}
                transform={`rotate(45 ${X(k.t)} ${Y(at(k.v, c))})`}
                onPointerDown={(e) => grabKey(e, k, c)}
              />
            )),
          )}
        </svg>
      )}
      {many && (
        <span className="m3-tg-legend" aria-hidden="true">
          {AXES.map((a) => (
            <b key={a} className={'is-' + a}>
              {a.toUpperCase()}
            </b>
          ))}
        </span>
      )}
    </div>
  );
}
