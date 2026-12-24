import { useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import { Section, IconBtn, ColorRow, Label } from './design/designFields.jsx';
import {
  EFFECT_BY_ID,
  FX_GROUPS,
  effectsFor,
  newEffect,
  normEffect,
} from './effects.js';
import './design/design.css';
import './effects.css';

/* A layer's Effects in an inspector (effects.js): + adds one (by group), each
   is a row with its icon (drag it to change the order), its name (click the
   row for its settings, where it can be made another effect too), an eye to
   hide it and − to take it off. The video
   editor's clips, the Layers editor's layers and the Edit tab's Effects
   tool all use it. `list` the effects, `onChange(next, o)` (next
   undefined for none; o.merge while a slider's dragged, one undo step),
   `kind` what the layer is (words and shapes take the layer's own),
   `size` its long side in its pixels (new shadows are made to it). */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
// The range a slider shows for a length (typing goes past it).
const SLIDE = { x: [-200, 200], y: [-200, 200], b: [0, 200] };

export default function EffectsSection({
  list = [],
  onChange,
  kind = 'image',
  size = 1920,
  title = 'Effects',
  hint,
}) {
  const { openMenu } = useUI();
  // Rows showing their settings, by index; a new one opens.
  const [open, setOpen] = useState(() => new Set());
  const [drag, setDrag] = useState(null);
  const rows = useRef([]);
  const moved = useRef(false);
  const can = effectsFor(kind);
  const put = (next, o) => onChange(next.length ? next : undefined, o);
  const add = (id) => {
    const e = newEffect(id, { size });
    if (!e) return;
    setOpen(new Set([...open, list.length]));
    put([...list, e]);
  };
  const remove = (i) => {
    setOpen(
      new Set([...open].filter((n) => n !== i).map((n) => (n > i ? n - 1 : n))),
    );
    put(list.filter((_, j) => j !== i));
  };
  const change = (i, patch, o) =>
    put(
      list.map((e, j) => (j === i ? { ...e, ...patch } : e)),
      o,
    );
  // Its settings shown, or folded.
  const flip = (i) => {
    const next = new Set(open);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setOpen(next);
  };
  const move = (from, to) => {
    if (from === to || to < 0 || to >= list.length) return;
    const next = list.slice();
    const [e] = next.splice(from, 1);
    next.splice(to, 0, e);
    // Its settings stay open (or shut) as it moves.
    const was = (n) =>
      n === from
        ? to
        : from < to
          ? n > from && n <= to
            ? n - 1
            : n
          : n >= to && n < from
            ? n + 1
            : n;
    setOpen(new Set([...open].map(was)));
    put(next);
  };
  const menuOf = (on) => {
    const item = (d) => ({
      label: d.label,
      v: d.id,
      icon: d.icon,
      on: d.id === on,
    });
    // Words and shapes take a few: one list. Pictures and videos: by group.
    if (can.length < 8) return can.map(item);
    return FX_GROUPS.map(([g, label]) => {
      const of = can.filter((d) => d.group === g);
      if (of.length < 2) return of.length ? item(of[0]) : null;
      return { label, icon: of[0].icon, items: of.map(item) };
    }).filter(Boolean);
  };
  // A row dragged by its icon: where it would go, by the rows' middles.
  const down = (e, i) => {
    if (e.button !== 0 || list.length < 2) return;
    const y0 = e.clientY;
    moved.current = false;
    const go = (ev) => {
      if (!moved.current && Math.abs(ev.clientY - y0) < 4) return;
      moved.current = true;
      const mids = rows.current
        .slice(0, list.length)
        .map((el) => (el ? el.getBoundingClientRect() : null));
      let to = 0;
      mids.forEach((r, j) => {
        if (r && ev.clientY > r.top + r.height / 2) to = j + (j >= i ? 0 : 1);
      });
      setDrag({ from: i, to: clamp(to, 0, list.length - 1) });
    };
    const up = () => {
      window.removeEventListener('pointermove', go);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDrag((d) => {
        if (d) queueMicrotask(() => move(d.from, d.to));
        return null;
      });
    };
    window.addEventListener('pointermove', go);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  return (
    <Section
      title={title}
      actions={
        <IconBtn
          icon="plus"
          tip="Add an effect"
          onClick={(ev) => openMenu(ev.currentTarget, menuOf(null), add)}
        />
      }
    >
      {list.map((e, i) => {
        const def = EFFECT_BY_ID[e.t];
        if (!def) return null;
        const n = normEffect(e);
        const shown = open.has(i);
        return (
          <div
            key={i}
            ref={(el) => (rows.current[i] = el)}
            className={
              'fz-effect fx-row' +
              (e.off ? ' off' : '') +
              (drag?.from === i ? ' fx-dragging' : '') +
              (drag && drag.to === i && drag.from !== i
                ? drag.to > drag.from
                  ? ' fx-drop-after'
                  : ' fx-drop-before'
                : '')
            }
            style={{ gridColumn: '1 / -1' }}
          >
            <div className="fz-field fz-eff">
              <button
                type="button"
                className="fz-eff-set"
                aria-label={
                  list.length > 1
                    ? `Move ${def.label}`
                    : `${def.label} settings`
                }
                data-tip={list.length > 1 ? 'Drag to reorder' : 'Settings'}
                onPointerDown={(ev) => down(ev, i)}
                onClick={() => {
                  if (moved.current) return void (moved.current = false);
                  flip(i);
                }}
                onKeyDown={(ev) => {
                  // ⌥↑ and ⌥↓ move it up or down the list.
                  if (
                    !ev.altKey ||
                    (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')
                  )
                    return;
                  ev.preventDefault();
                  ev.stopPropagation();
                  move(i, i + (ev.key === 'ArrowUp' ? -1 : 1));
                }}
              >
                <Icon name={def.icon} />
              </button>
              <button
                type="button"
                className="fz-eff-kind"
                aria-label={`${def.label} settings`}
                aria-expanded={shown}
                onClick={() => flip(i)}
              >
                <span className="lv-ellipsis">{def.label}</span>
                {!shown && <small className="fx-val">{summary(n)}</small>}
                <Icon name={shown ? 'chev-d' : 'chev-r'} />
              </button>
              <button
                type="button"
                className="fz-eye"
                aria-label={e.off ? 'Show effect' : 'Hide effect'}
                data-tip={e.off ? 'Show effect' : 'Hide effect'}
                aria-pressed={!!e.off}
                onClick={() => change(i, { off: e.off ? undefined : true })}
              >
                <Icon name={e.off ? 'eye-off' : 'eye'} />
              </button>
            </div>
            <IconBtn
              icon="minus"
              tip="Remove effect"
              onClick={() => remove(i)}
            />
            {shown && (
              <div className="fx-set">
                <button
                  type="button"
                  className="fx-type"
                  aria-haspopup="menu"
                  onClick={(ev) =>
                    openMenu(ev.currentTarget, menuOf(e.t), (id) => {
                      if (id === e.t) return;
                      const x = newEffect(id, { size });
                      if (x)
                        put(
                          list.map((y, j) =>
                            j === i ? (e.off ? { ...x, off: true } : x) : y,
                          ),
                        );
                    })
                  }
                >
                  <span>Effect</span>
                  <b className="lv-ellipsis">{def.label}</b>
                  <Icon name="chev-d" />
                </button>
                {def.params.map((p) =>
                  p.colour ? (
                    <ColorRow
                      key={p.k}
                      value={n[p.k]}
                      tip={`${def.label} colour`}
                      onChange={(c, o) =>
                        c &&
                        change(
                          i,
                          { [p.k]: c },
                          { merge: o?.merge && `fx-${i}-${p.k}` },
                        )
                      }
                    />
                  ) : (
                    <Slide
                      key={p.k}
                      label={p.label}
                      value={n[p.k]}
                      min={SLIDE[p.k]?.[0] ?? p.min}
                      max={
                        p.len
                          ? Math.min(p.max, SLIDE[p.k]?.[1] ?? p.max)
                          : p.max
                      }
                      lo={p.min}
                      hi={p.max}
                      unit={p.unit}
                      def={p.def}
                      onChange={(v, o) =>
                        change(
                          i,
                          { [p.k]: v },
                          { merge: o?.merge && `fx-${i}-${p.k}` },
                        )
                      }
                    />
                  ),
                )}
              </div>
            )}
          </div>
        );
      })}
      {!list.length && (
        <Label tone="fx-hint">
          {hint ||
            (can.length < 8
              ? 'Blur, a drop shadow, a glow or an outline.'
              : kind === 'picture'
                ? 'Exposure, contrast, colour, grain, blur, a vignette and more.'
                : 'Exposure, contrast, colour, grain, blur, a vignette, a drop shadow and more.')}
        </Label>
      )}
    </Section>
  );
}

// An effect's main setting, short, beside its name while its settings are
// folded: "+20", "35%", "8px".
function summary(e) {
  const def = EFFECT_BY_ID[e.t];
  const p = def.params.find((x) => !x.colour && x.k !== 'x');
  if (!p) return '';
  const v = Math.round(e[p.k]);
  if (p.k === 'y') return '';
  return `${p.min < 0 && v > 0 ? '+' : ''}${v}${p.unit === '°' ? '°' : p.unit === '%' ? '%' : ''}`;
}

/** A setting on a slider, with its value to type in (from `lo` to `hi`,
    past the slider's `min` and `max`); a double-click on its name puts it
    back to `def`. */
export function Slide({
  label,
  value,
  min,
  max,
  lo = min,
  hi = max,
  step = 1,
  unit = '',
  def,
  onChange,
}) {
  const [text, setText] = useState(null);
  const commit = () => {
    if (text == null) return;
    const n = parseFloat(text);
    setText(null);
    if (Number.isFinite(n)) onChange(clamp(n, lo, hi));
  };
  const shown = clamp(value, min, max);
  return (
    <div className="lv-lx-slide lv-lx-wide fx-slide">
      <span
        onDoubleClick={def != null ? () => onChange(def) : undefined}
        data-tip={
          def != null && value !== def ? 'Double-click to reset' : undefined
        }
      >
        {label}
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={shown}
        style={{ '--v': `${((shown - min) / (max - min)) * 100}%` }}
        onChange={(e) => onChange(+e.target.value, { merge: true })}
      />
      <label className="lv-lx-num">
        <input
          type="text"
          inputMode="decimal"
          aria-label={`${label} value`}
          value={text ?? String(Math.round(value))}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            else if (e.key === 'Escape') {
              setText(null);
              requestAnimationFrame(() => e.target.blur());
            }
          }}
        />
        {unit && <small>{unit}</small>}
      </label>
    </div>
  );
}
