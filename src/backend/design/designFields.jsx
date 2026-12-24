import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, useUI } from '../ui.jsx';
import {
  parseLen,
  typedLen,
  stepLen,
  fmtNum,
  parseColor,
  fmtColor,
  toHex,
  rgbToHsv,
  hsvToRgb,
  rgbToHsl,
  fmtGradient,
} from './cssValues.js';
import { placeBy } from './floatPlace.js';

/* The Design tab inspector's controls, drawn after Figma's: compact fields
   with an icon or letter inside them, sections on one shared grid (two
   field columns and a narrow one for a toggle), icon toggles and segments,
   and a paint picker for colours, gradients and images. A value set on the
   layer (at this breakpoint) reads in full colour; one the page works out
   reads grey; a breakpoint's own change reads in the accent. */

const keep = (e) => e.stopPropagation();
/** Where a control sits on its section's grid. */
const COL = {
  a: '1',
  b: '2',
  c: '3',
  ab: '1 / 3',
  bc: '2 / 4',
  all: '1 / -1',
};
export const at = (col) => (col ? { gridColumn: COL[col] || col } : undefined);

/** A section: its title, actions on the right, and its rows on the grid.
    `onToggle` folds it; `open` false shows just the header. */
export function Section({
  title,
  actions,
  children,
  open = true,
  onToggle,
  onHover,
  tight,
}) {
  return (
    <section
      className={'fz-sec' + (tight ? ' tight' : '')}
      onPointerEnter={onHover && (() => onHover(true))}
      onPointerLeave={onHover && (() => onHover(false))}
    >
      <header className="fz-h">
        {onToggle ? (
          <button
            type="button"
            className="fz-t fz-fold"
            aria-expanded={open}
            onClick={onToggle}
          >
            {title}
            <Icon name={open ? 'chev-d' : 'chev-r'} />
          </button>
        ) : (
          <span className="fz-t">{title}</span>
        )}
        {actions && <span className="fz-acts">{actions}</span>}
      </header>
      {open && children && <div className="fz-b">{children}</div>}
    </section>
  );
}

/** A label that sits on the grid (a row's name, a note). */
export function Label({ children, col = 'all', tone }) {
  return (
    <span className={'fz-label' + (tone ? ' ' + tone : '')} style={at(col)}>
      {children}
    </span>
  );
}

// Numbers read short: 24px reads 24, 662.094px 662.1; other units stay.
const shortValue = (v, strip) => {
  if (v == null || v === '') return '';
  const s = String(v).trim();
  if (s === 'auto') return 'Auto';
  if (s === 'normal') return 'Auto';
  const len = parseLen(s);
  if (!len) return s;
  if (strip && (len.u === 'px' || len.u === '')) return fmtNum(len.n, 1);
  return fmtNum(len.n, 2) + len.u;
};

/** The variable a value is, when it's one variable whole: var(--x) or
    var(--x, 8px) is --x. */
export const wholeVar = (v) =>
  /^var\(\s*(--[\w-]+)\s*(?:,[^()]*)?\)$/.exec(String(v ?? '').trim())?.[1] ||
  null;
// What each kind of number field takes: radius, spacing, a font size.
const VAR_KINDS = {
  radius: /radius|round|corner/,
  space: /space|spacing|gap|gutter|pad|margin|inset|stack/,
  size: /(^--text-[\w-]+-size$)|font-size|^--(fs|size)-/,
};
/** The page's number variables a field of `kind` offers: its own kind
    first, then any other length. */
export function numberVars(vars, kind) {
  const len = (v) =>
    /^-?\d*\.?\d+(px|rem|em|%|vw|vh)?$/.test(String(v.value || '').trim()) ||
    /^(clamp|min|max|calc)\(/.test(String(v.value || '').trim());
  const re = VAR_KINDS[kind];
  const mine = vars.filter((v) => re?.test(v.name) && len(v));
  const list = mine.length
    ? mine
    : vars.filter(
        (v) => len(v) && !/^--text-[\w-]+-(line-height|weight)$/.test(v.name),
      );
  // Smallest first, as a scale reads.
  const px = (v) => parseLen(String(v.value).trim())?.n ?? Infinity;
  return [...list].sort((a, b) => px(a) - px(b));
}

/** What's typed in a field and not yet committed. `take()` reads and
    clears it at once, so Enter (commit, then the blur it causes) commits
    once, and Esc commits nothing. */
function useDraft() {
  const [text, setState] = useState(null);
  const live = useRef(null);
  const setText = (t) => {
    live.current = t;
    setState(t);
  };
  const take = () => {
    const t = live.current;
    if (t != null) setText(null);
    return t;
  };
  return [text, setText, take];
}

const shortBp = (v) => {
  const s = String(v ?? '').trim();
  const n = parseLen(s);
  return n && (n.u === 'px' || n.u === '')
    ? fmtNum(n.n, 1)
    : s.length > 24
      ? s.slice(0, 23) + '…'
      : s;
};
/** A field's changes at other breakpoints (Tablet, Phone): a dot each, in
    its corner, at every breakpoint. Clicked: what each is, to see it there
    or reset it (`onBp(id, 'go' | 'reset')`). */
export function BpDot({ bps, onBp, tip }) {
  const { openMenu } = useUI();
  if (!bps?.length || !onBp) return null;
  const says = bps
    .map((b) => `${b.label}: ${b.vals.map(([, v]) => shortBp(v)).join(', ')}`)
    .join(' · ');
  return (
    <button
      type="button"
      className="fz-bpdot"
      aria-label={`${tip || 'Value'} changes at ${says}`}
      data-tip={`${says} · click to see or reset`}
      tabIndex={-1}
      onPointerDown={keep}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(
          e.currentTarget,
          bps.flatMap((b, i) => [
            ...(i ? [{ sep: true }] : []),
            {
              h: `${b.label} · ${b.vals.map(([, v]) => shortBp(v)).join(', ')}`,
            },
            {
              label: `Show at ${b.label}`,
              v: 'go:' + b.id,
              icon: b.id === 'tablet' ? 'tablet' : 'smartphone',
            },
            { label: `Reset at ${b.label}`, v: 'reset:' + b.id, icon: 'undo' },
          ]),
          (v) => {
            const [act, id] = String(v).split(':');
            onBp(id, act);
          },
        );
      }}
    >
      {bps.map((b) => (
        <i key={b.id} className={'is-' + b.id} />
      ))}
    </button>
  );
}

/** A number or length with an icon or letter inside it. Type a value
    ("24", "50%", "auto", "24+8"), step it with ↑ ↓ (⇧ for 10), or drag the
    icon sideways. `display` shows a word instead of the number when it's
    not being typed in (Hug, Fill); `menu` adds a chevron with choices;
    right-click resets it when `onReset` is given. Layers whose values
    differ (`mixed`) step each from its own value through `stepEach`, and
    don't step at all without it. A `numeric` one keeps its value when
    what's typed isn't a number. */
export function Field({
  prefix,
  icon,
  value,
  ph,
  onChange,
  unit = 'px',
  step = 1,
  min,
  max,
  mixed,
  tip,
  suffix,
  col,
  display,
  tone,
  menu,
  onMenu,
  disabled,
  parse,
  numeric,
  strip = true,
  onReset,
  stepEach,
  vars,
  varKind,
  bound,
  over,
  onOver,
  bps,
  onBp,
  resetTip,
}) {
  const { openMenu } = useUI();
  const [text, setText, take] = useDraft();
  const [focus, setFocus] = useState(false);
  const ref = useRef(null);
  // The number a word (Hug, Auto) turns into while it's being typed in:
  // leaving it as it was changes nothing.
  const seed = useRef(null);
  const typed = useRef(false);
  const has = value != null && value !== '' && !mixed;
  // A number variable it's set to (var(--radius-md)), here or by the page.
  const own = !mixed && wholeVar(value);
  const varName = own || (!has && !mixed ? bound : null);
  const list = vars && varKind ? numberVars(vars, varKind) : null;
  // A text style's own part (--text-h1-size) reads as its value: the
  // style, named above, says where it's from.
  const varVal = varName
    ? String(vars?.find((v) => v.name === varName)?.value || '').trim()
    : '';
  const varNow = parseLen(varVal) ? varVal : ph || '';
  const pillText =
    varName &&
    /^--text-[\w-]+-(size|line-height|letter-spacing|weight)$/.test(varName) &&
    varNow
      ? shortValue(varNow, strip)
      : varName?.replace(/^--/, '');
  const pickVar = (at) =>
    openMenu(
      at,
      [
        { h: 'Variables' },
        ...list.map((v) => ({
          label: v.name.replace(/^--/, ''),
          sub: v.value,
          v: v.name,
          icon: 'variable',
          on: v.name === varName,
        })),
        ...(varName
          ? [
              { sep: true },
              { label: 'Detach variable', v: ':detach', icon: 'unlink' },
            ]
          : []),
      ],
      (n) => (n === ':detach' ? detach() : onChange(`var(${n})`)),
    );
  // Its value now, as this layer's own.
  const detach = () => {
    const now = vars?.find((v) => v.name === varName)?.value || ph || '';
    onChange(parseLen(now) ? now : '');
  };
  const shown =
    text ??
    (display && !focus ? display : mixed ? '' : shortValue(value, strip));
  const clampN = (s) => {
    const len = parseLen(s);
    if (!len) return s;
    let n = len.n;
    if (min != null) n = Math.max(min, n);
    if (max != null) n = Math.min(max, n);
    return fmtNum(n, 3) + len.u;
  };
  const set = (v, o) => onChange(v === '' ? '' : clampN(v), o);
  const commit = () => {
    const t = take();
    const was = seed.current;
    seed.current = null;
    if (t == null || t === was) return;
    const v = parse ? parse(t) : typedLen(t, unit);
    if (numeric && v !== '' && !Number.isFinite(parseFloat(v))) return;
    if (v !== (value ?? '')) set(v);
  };
  const base = () => {
    const b = has ? value : ph;
    return parseLen(b) ? b : '0';
  };
  const stepBy = (by) => {
    if (mixed) return stepEach?.(by, { merge: 'step', min, max });
    const next = stepLen(base(), by, unit);
    if (next) set(next, { merge: 'step' });
  };
  // Dragging the icon scrubs the value, a step per two pixels.
  const scrub = (e) => {
    if (disabled || e.button !== 0 || (mixed && !stepEach)) return;
    const b = parseLen(base());
    if (!b) return;
    e.preventDefault();
    const x0 = e.clientX;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let moved = false;
    let done = 0;
    const move = (ev) => {
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 2) return;
      moved = true;
      const by = Math.round(dx / 2) * step * (ev.shiftKey ? 10 : 1);
      if (mixed) {
        if (by !== done) stepEach(by - done, { merge: 'scrub', min, max });
        done = by;
        return;
      }
      const n = b.n + by;
      set(fmtNum(n, 3) + (b.u || (n && unit !== '' ? unit : '')), {
        merge: 'scrub',
      });
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (!moved) ref.current?.focus();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  return (
    <label
      className={
        'fz-field' +
        (disabled ? ' off' : '') +
        (has || (display && tone) ? ' ' + (tone || 'set') : '') +
        (menu ? ' has-menu' : '') +
        (list ? ' has-var' : '') +
        (varName && !focus && text == null ? ' has-pill' : '') +
        (over ? ' is-over' : '')
      }
      style={at(col)}
      data-tip={over ? `${tip} · changed on this instance` : tip}
      onContextMenu={
        (onReset && has) || (over && onOver)
          ? (e) => {
              e.preventDefault();
              openMenu(
                { x: e.clientX, y: e.clientY },
                [
                  ...(over && onOver
                    ? [
                        {
                          label: 'Reset to main component',
                          v: 'over',
                          icon: 'component',
                        },
                      ]
                    : []),
                  ...(onReset && has
                    ? [{ label: 'Reset', v: 'reset', icon: 'undo' }]
                    : []),
                ],
                (v) => (v === 'over' ? onOver() : onReset()),
              );
            }
          : undefined
      }
    >
      {over && onOver && (
        <button
          type="button"
          className="fz-ov"
          aria-label={`${tip}: changed on this instance. Reset to main component`}
          data-tip="Changed on this instance · click to reset to the main component"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onOver();
          }}
        />
      )}
      <BpDot bps={bps} onBp={onBp} tip={tip} />
      {(prefix != null || icon) && (
        <span
          className="fz-pre"
          onPointerDown={varName ? undefined : scrub}
          aria-hidden="true"
        >
          {icon ? <Icon name={icon} /> : prefix}
        </span>
      )}
      {varName && !focus && text == null && (
        <button
          type="button"
          className={'fz-varpill fz-numvar' + (own ? '' : ' is-page')}
          data-tip={`${varName}${own ? '' : ' · set by the page'} · ${vars?.find((v) => v.name === varName)?.value || ph || ''}${list ? ' · click to change' : ''}`}
          onClick={(e) => {
            e.preventDefault();
            if (list) pickVar(e.currentTarget.getBoundingClientRect());
            else ref.current?.focus();
          }}
        >
          <Icon name="variable" />
          <span>{pillText}</span>
        </button>
      )}
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        spellCheck={false}
        aria-label={tip}
        disabled={disabled}
        value={shown}
        placeholder={mixed ? 'Mixed' : shortValue(ph, strip)}
        onChange={(e) => {
          typed.current = true;
          setText(e.target.value);
        }}
        onFocus={(e) => {
          setFocus(true);
          typed.current = false;
          if (display) {
            seed.current = shortValue(has ? value : ph, strip);
            setText(seed.current);
          }
          // After the click that focused it; not over what's being typed.
          requestAnimationFrame(() => !typed.current && e.target.select());
        }}
        onBlur={() => {
          setFocus(false);
          commit();
        }}
        onKeyDown={(e) => {
          keep(e);
          if (e.key === 'Enter') {
            commit();
            e.target.blur();
          } else if (e.key === 'Escape') {
            setText(null);
            e.target.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setText(null);
            stepBy(
              (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1),
            );
          }
        }}
      />
      {suffix && <span className="fz-suf">{suffix}</span>}
      {tone === 'bp' && has && onReset && !disabled && (
        <button
          type="button"
          className="fz-reset"
          aria-label={`${tip}: ${resetTip || 'reset this breakpoint’s change'}`}
          data-tip={
            resetTip ? `Reset: ${resetTip}` : 'Reset this breakpoint’s change'
          }
          tabIndex={-1}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onReset();
          }}
        >
          <Icon name="undo" />
        </button>
      )}
      {list && (
        <button
          type="button"
          className="fz-varbtn"
          aria-label={`${tip}: apply a variable`}
          data-tip={
            list.length
              ? 'Apply variable'
              : 'No variables of this kind yet: add one in Assets'
          }
          tabIndex={-1}
          onClick={(e) => {
            e.preventDefault();
            if (list.length) pickVar(e.currentTarget.getBoundingClientRect());
          }}
        >
          <Icon name="variable" />
        </button>
      )}
      {menu && (
        <button
          type="button"
          className="fz-chev"
          aria-label={`${tip} options`}
          tabIndex={-1}
          onClick={(e) => {
            e.preventDefault();
            openMenu(e.currentTarget, menu, onMenu);
          }}
        >
          <Icon name="chev-d" />
        </button>
      )}
    </label>
  );
}

/** Free text in a field (a link, a name). */
export function TextField({
  value,
  ph,
  onChange,
  icon,
  tip,
  col = 'ab',
  mono,
  area,
  rows = 3,
}) {
  const [text, setText, take] = useDraft();
  const commit = () => {
    const t = take();
    if (t != null && t !== (value ?? '')) onChange(t);
  };
  const props = {
    value: text ?? value ?? '',
    placeholder: ph || '',
    spellCheck: false,
    'aria-label': tip,
    onChange: (e) => setText(e.target.value),
    onBlur: commit,
    onKeyDown: (e) => {
      keep(e);
      if (e.key === 'Escape') {
        setText(null);
        e.target.blur();
      } else if (e.key === 'Enter' && (!area || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        commit();
        e.target.blur();
      }
    },
  };
  if (area)
    return (
      <textarea
        className={'fz-area' + (mono ? ' mono' : '')}
        rows={rows}
        style={at(col)}
        {...props}
      />
    );
  return (
    <label
      className={'fz-field text' + (value ? ' set' : '')}
      style={at(col)}
      data-tip={tip}
    >
      {icon && (
        <span className="fz-pre" aria-hidden="true">
          <Icon name={icon} />
        </span>
      )}
      <input type="text" className={mono ? 'mono' : undefined} {...props} />
    </label>
  );
}

/** An icon button on the grid: a toggle when `on` is given. */
export function IconBtn({ icon, tip, on, onClick, col, disabled, label }) {
  return (
    <button
      type="button"
      className={'fz-ib' + (on ? ' on' : '')}
      style={at(col)}
      aria-pressed={on == null ? undefined : !!on}
      aria-label={tip}
      data-tip={tip}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
      {label}
    </button>
  );
}

/** Segmented choices, each an icon or a short word. The page's value shows
    as a lighter press when nothing is set. */
export function Seg({ value, ph, options, onChange, col = 'ab', label }) {
  return (
    <div className="fz-seg" role="group" aria-label={label} style={at(col)}>
      {options.map((o) => {
        const on = value === o.v;
        const soft = value == null && ph === o.v;
        return (
          <button
            key={o.v}
            type="button"
            className={on ? 'on' : soft ? 'soft' : undefined}
            aria-pressed={on}
            aria-label={o.tip}
            data-tip={o.tip}
            onClick={() => onChange(on && o.off !== undefined ? o.off : o.v)}
          >
            {o.icon ? <Icon name={o.icon} /> : o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A choice from a menu, shown in a field. */
export function Select({
  value,
  ph,
  options,
  onChange,
  col = 'ab',
  icon,
  tip,
  display,
  font,
  className = '',
  dim,
}) {
  const { openMenu } = useUI();
  const list = options.map((o) =>
    typeof o === 'string' ? { v: o, label: o } : o,
  );
  const cur = list.find((o) => o.v === value);
  const phLabel = list.find((o) => o.v === ph)?.label ?? ph;
  return (
    <button
      type="button"
      className={
        'fz-field fz-select' +
        ((cur || display) && !dim ? ' set' : '') +
        (className ? ' ' + className : '')
      }
      style={at(col)}
      aria-label={tip}
      data-tip={tip}
      onClick={(e) =>
        openMenu(
          e.currentTarget,
          list.map((o) =>
            o.sep
              ? { sep: true }
              : o.h
                ? { h: o.h }
                : {
                    label: o.label,
                    v: o.v,
                    on: o.v === (value ?? ph),
                    icon: o.icon,
                    sub: o.sub,
                    kbd: o.kbd,
                  },
          ),
          (v) => onChange(v),
        )
      }
    >
      {icon && (
        <span className="fz-pre" aria-hidden="true">
          {typeof icon === 'string' ? <Icon name={icon} /> : icon}
        </span>
      )}
      <span className="fz-sel" style={font ? { fontFamily: font } : undefined}>
        {display ?? (cur ? cur.label : phLabel || '—')}
      </span>
      <Icon name="chev-d" className="i fz-sel-i" />
    </button>
  );
}

/** A checkbox with its label. */
export function Check({ on, onChange, label, col = 'all', tip }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={!!on}
      className={'fz-check' + (on ? ' on' : '')}
      style={at(col)}
      data-tip={tip}
      onClick={() => onChange(!on)}
    >
      <span className="fz-box">{on && <Icon name="check" />}</span>
      {label}
    </button>
  );
}

/* ---------- popovers ---------- */

/** Where popovers open: beside the inspector (null), or by the floating
    bar on the stage (FloatBar.jsx), as this says: `{ bar, away, sel,
    area }` for one opened from the bar (its rect, 'up' or 'down', the side
    away from the selection, the selection's rect and the stage's),
    `{ beside }` for one opened from a popover of the bar (that popover's
    rect). */
export const PopBeside = createContext(null);

/** A panel beside the inspector, anchored to `anchor` (a rect): Esc or a
    press outside closes it. */
export function Popover({
  anchor,
  title,
  onClose,
  children,
  width = 252,
  actions,
  className = '',
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const beside = useContext(PopBeside);
  useLayoutEffect(() => {
    const el = ref.current;
    const place = () => {
      const w = el.offsetWidth,
        h = el.offsetHeight;
      // Opened from the floating bar, or a popover of it: by them.
      const by = beside?.();
      if (by) {
        const at = placeBy(by, anchor, w, h);
        return setPos((p) =>
          p && p.left === at.left && p.top === at.top ? p : at,
        );
      }
      const top = Math.max(8, Math.min(anchor.top - 12, innerHeight - h - 8));
      // Beside the inspector, never over it (as in Figma).
      const panel = document
        .querySelector('.dz:not([hidden]) .dz-right')
        ?.getBoundingClientRect();
      const edge =
        panel && panel.left <= anchor.left ? panel.left : anchor.left;
      let left = edge - w - 8;
      if (left < 8) left = Math.min(innerWidth - w - 8, anchor.right + 10);
      setPos((p) =>
        p && p.left === left && p.top === top ? p : { left, top },
      );
    };
    place();
    // Kept on screen as what's in it grows (a list that loads).
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [anchor]);
  useEffect(() => {
    const down = (e) => {
      if (ref.current?.contains(e.target)) return;
      if (e.target.closest?.('.menu')) return;
      onClose();
    };
    const key = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.menu.on')) return;
      // A field in it takes the first Esc (back to what it was); the next
      // one closes the popover.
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
      className={`fz-pop ${className}`.trim()}
      style={{ width, ...(pos || { left: -9999, top: 0 }) }}
      role="dialog"
      aria-label={title}
      onPointerDown={keep}
      onKeyDown={keep}
    >
      {title && (
        <header className="fz-pop-h">
          <b>{title}</b>
          {actions}
          <button
            type="button"
            className="fz-ib"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </header>
      )}
      <div className="fz-pop-b">{children}</div>
    </div>,
    document.body,
  );
}

/* ---------- colour ---------- */

// Names the browser knows (rebeccapurple, tomato…), read through a canvas.
let ctx2d = null;
export function resolveColor(v) {
  const direct = parseColor(v);
  if (direct) return direct;
  const s = String(v ?? '').trim();
  if (!s || /^var\(|gradient\(|url\(/i.test(s)) return null;
  try {
    ctx2d ||= document.createElement('canvas').getContext('2d');
    ctx2d.fillStyle = '#010203';
    ctx2d.fillStyle = s;
    const out = ctx2d.fillStyle;
    if (out === '#010203' && s.toLowerCase() !== '#010203') return null;
    return parseColor(out);
  } catch {
    return null;
  }
}
/** A colour, resolving the page's own variables. */
export const colorOf = (v, vars = []) => {
  const name = /var\(\s*(--[\w-]+)/.exec(String(v || ''))?.[1];
  return resolveColor(name ? vars.find((x) => x.name === name)?.value : v);
};

/** Saturation and value, hue, and opacity: the picker's colour body. */
function ColorPicker({ color, onChange, vars = [], current }) {
  const [hsv, setHsv] = useState(() => ({
    ...rgbToHsv(color || { r: 0, g: 0, b: 0 }),
    a: color?.a ?? 1,
  }));
  // Another stop or swatch picked from outside: follow it.
  const was = useRef(color && fmtColor(color));
  useEffect(() => {
    const now = color && fmtColor(color);
    if (
      now &&
      now !== was.current &&
      now !== fmtColor({ ...hsvToRgb(hsv), a: hsv.a })
    ) {
      setHsv({ ...rgbToHsv(color), a: color.a ?? 1 });
    }
    was.current = now;
    // Only a new colour from outside moves the picker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color && fmtColor(color)]);
  const emit = (next, o = { merge: 'pick' }) => {
    setHsv(next);
    onChange(fmtColor({ ...hsvToRgb(next), a: next.a }), o);
  };
  const drag = (e, fn) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    const place = (ev) =>
      fn(
        Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)),
        Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)),
      );
    place(e);
    const move = (ev) => place(ev);
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
  const rgb = hsvToRgb(hsv);
  // A slider's thumb stays inside its rounded track.
  const track = (x) => `calc(6px + (100% - 12px) * ${x})`;
  const { openMenu } = useUI();
  // The code's form (Hex, RGB, HSL or CSS), kept for next time.
  const [model, setModel] = useState(() => {
    try {
      return localStorage.getItem('fil.design.colorModel') || 'Hex';
    } catch {
      return 'Hex';
    }
  });
  const pickModel = (m) => {
    setModel(m);
    try {
      localStorage.setItem('fil.design.colorModel', m);
    } catch {
      /* private window */
    }
  };
  const [code, setCode, takeCode] = useDraft();
  const codeOf = () => {
    if (model === 'RGB') return `${rgb.r}, ${rgb.g}, ${rgb.b}`;
    if (model === 'HSL') {
      const h = rgbToHsl(rgb);
      return `${Math.round(h.h)}, ${Math.round(h.s)}%, ${Math.round(h.l)}%`;
    }
    if (model === 'CSS') return fmtColor({ ...rgb, a: hsv.a });
    return toHex(rgb);
  };
  const commitCode = () => {
    const t = takeCode()?.trim();
    if (!t) return;
    // A page colour, as the swatches below set it.
    const name = /^var\(\s*(--[\w-]+)\s*\)$/.exec(t)?.[1];
    if (name) {
      const v = resolveColor(vars.find((x) => x.name === name)?.value);
      if (!v) return;
      setHsv({ ...rgbToHsv(v), a: v.a });
      return onChange(`var(${name})`);
    }
    const c =
      model === 'RGB'
        ? parseColor(`rgb(${t})`)
        : model === 'HSL'
          ? parseColor(`hsl(${t})`)
          : model === 'CSS'
            ? resolveColor(t)
            : /^#?[0-9a-f]{3,8}$/i.test(t) &&
              parseColor('#' + t.replace(/^#/, ''));
    if (!c) return;
    const k = (n) => Math.min(255, Math.max(0, Math.round(n)));
    const rgb = { r: k(c.r), g: k(c.g), b: k(c.b) };
    emit(
      {
        ...rgbToHsv(rgb),
        a: Math.min(1, Math.max(0, model === 'CSS' || c.a < 1 ? c.a : hsv.a)),
      },
      {},
    );
  };
  // Picking a colour from anywhere on screen, where the browser can.
  const dropper = typeof window !== 'undefined' && 'EyeDropper' in window;
  const pickFromScreen = async () => {
    try {
      const r = await new window.EyeDropper().open();
      const c = parseColor(r.sRGBHex);
      if (c) emit({ ...rgbToHsv(c), a: hsv.a }, {});
    } catch {
      /* cancelled */
    }
  };
  const colours = vars
    .map((x) => ({ ...x, c: resolveColor(x.value) }))
    .filter((x) => x.c);
  return (
    <div className="fz-picker">
      <div
        className="fz-sv"
        style={{ '--hue': fmtColor(hsvToRgb({ h: hsv.h, s: 1, v: 1 })) }}
        onPointerDown={(e) =>
          drag(e, (x, y) => emit({ ...hsv, s: x, v: 1 - y }))
        }
      >
        <span
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            background: fmtColor(rgb),
          }}
        />
      </div>
      <div
        className="fz-hue"
        onPointerDown={(e) => drag(e, (x) => emit({ ...hsv, h: x * 360 }))}
      >
        <span style={{ left: track(hsv.h / 360) }} />
      </div>
      <div
        className="fz-alpha"
        style={{ '--c': fmtColor({ ...rgb, a: 1 }) }}
        onPointerDown={(e) =>
          drag(e, (x) => emit({ ...hsv, a: Math.round(x * 100) / 100 }))
        }
      >
        <span style={{ left: track(hsv.a) }} />
      </div>
      <div className={'fz-hexrow' + (dropper ? ' has-dropper' : '')}>
        {dropper && (
          <IconBtn
            icon="pipette"
            tip="Pick a colour from the screen"
            onClick={pickFromScreen}
          />
        )}
        <button
          type="button"
          className="fz-mode"
          data-tip="Colour code: Hex, RGB, HSL or CSS"
          onClick={(e) =>
            openMenu(
              e.currentTarget,
              ['Hex', 'RGB', 'HSL', 'CSS'].map((m) => ({
                label: m,
                v: m,
                on: m === model,
              })),
              pickModel,
            )
          }
        >
          {model}
          <Icon name="chev-d" />
        </button>
        <input
          className="fz-hexin"
          aria-label={`Colour (${model})`}
          spellCheck={false}
          value={code ?? codeOf()}
          onChange={(e) => setCode(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commitCode}
          onKeyDown={(e) => {
            keep(e);
            if (e.key === 'Enter') e.target.blur();
            if (e.key === 'Escape') {
              setCode(null);
              e.target.blur();
            }
          }}
        />
        <Field
          tip="Opacity"
          value={String(Math.round(hsv.a * 100))}
          unit=""
          min={0}
          max={100}
          suffix="%"
          onChange={(v) =>
            emit({
              ...hsv,
              a: Math.min(100, Math.max(0, parseFloat(v) || 0)) / 100,
            })
          }
        />
      </div>
      {colours.length > 0 && (
        <>
          <div className="fz-pop-sub">Page colours</div>
          <div className="fz-vars">
            {colours.map((x) => (
              <button
                key={x.name}
                type="button"
                className={'fz-var' + (x.name === current ? ' on' : '')}
                style={{ '--c': fmtColor(x.c) }}
                data-tip={x.name}
                aria-label={x.name}
                onClick={() => {
                  setHsv({ ...rgbToHsv(x.c), a: x.c.a });
                  onChange(`var(${x.name})`);
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- paint: a fill or a stroke ---------- */

/* A paint is { type: 'solid', color } | { type: 'linear' | 'radial', angle,
   stops: [{ color, pos }] } | { type: 'image', src, url, fit }. `url` is
   what the page shows for `src` (a library image's signed link). */

/** The swatch's background for a paint. */
export function paintCss(p, vars) {
  if (!p) return 'transparent';
  if (p.type === 'solid') {
    const c = colorOf(p.color, vars);
    return c ? fmtColor(c) : 'transparent';
  }
  if (p.type === 'image')
    return p.url
      ? `center / cover no-repeat url("${p.url}")`
      : 'var(--surface-3)';
  return fmtGradient({
    ...p,
    stops: p.stops.map((s) => ({
      ...s,
      color: fmtColor(colorOf(s.color, vars) || { r: 0, g: 0, b: 0, a: 1 }),
    })),
  });
}
const TYPE_LABEL = { linear: 'Linear', radial: 'Radial', image: 'Image' };

/** A paint row: its swatch (opening the picker), its value and opacity,
    and a remove button in the narrow column. A colour set from a variable
    shows the variable. A colour picked for it is this row's own, unless
    the variable is being edited (`onVar`): from the start with
    `varFirst` (the page's colours), else after Edit variable. */
export function PaintRow({
  paint,
  onChange,
  onRemove,
  kinds = ['solid'],
  vars,
  library,
  tip = 'Fill',
  tone,
  placeholder,
  open: openAt,
  onOpen,
  name,
  mixed,
  off,
  onToggle,
  onVar,
  varFirst,
  over,
  onOver,
  menu,
  bps,
  onBp,
}) {
  const [own, setOwn] = useState(null);
  // A section can hold the popover itself (`open`/`onOpen`) so it survives
  // the row changing kind.
  const open = onOpen ? openAt : own;
  const setOpen = onOpen || setOwn;
  const [hex, setHex, takeHex] = useDraft();
  const c = paint?.type === 'solid' ? colorOf(paint.color, vars) : null;
  const varName =
    paint?.type === 'solid'
      ? /var\(\s*(--[\w-]+)/.exec(paint.color)?.[1]
      : null;
  const commitHex = () => {
    const t = takeHex()?.trim();
    if (t == null) return;
    if (/^--[\w-]+$/.test(t))
      return onChange({ type: 'solid', color: `var(${t})` });
    const col = resolveColor(/^[0-9a-f]{3,8}$/i.test(t) ? '#' + t : t);
    if (col)
      onChange({
        type: 'solid',
        color: fmtColor({ ...col, a: col.a < 1 ? col.a : (c?.a ?? 1) }),
      });
  };
  return (
    <>
      <div
        className={
          'fz-field fz-paint' +
          (placeholder ? '' : ' ' + (tone || 'set')) +
          (name ? ' named' : '') +
          (off ? ' is-off' : '') +
          (over ? ' is-over' : '')
        }
        style={at('ab')}
        onContextMenu={
          menu
            ? (e) => {
                e.preventDefault();
                menu({ x: e.clientX, y: e.clientY });
              }
            : undefined
        }
      >
        {over && onOver && (
          <button
            type="button"
            className="fz-ov"
            aria-label={`${tip}: changed on this instance. Reset to main component`}
            data-tip="Changed on this instance · click to reset to the main component"
            onClick={onOver}
          />
        )}
        <BpDot bps={bps} onBp={onBp} tip={tip} />
        <button
          type="button"
          className="fz-swatch"
          aria-label={`Edit ${tip.toLowerCase()}`}
          style={{ '--p': mixed ? 'var(--surface-3)' : paintCss(paint, vars) }}
          onClick={(e) =>
            setOpen(
              e.currentTarget.closest('.fz-paint').getBoundingClientRect(),
            )
          }
        />
        {name && (
          <button
            type="button"
            className="fz-pname"
            title={name}
            onClick={(e) =>
              setOpen(
                e.currentTarget.closest('.fz-paint').getBoundingClientRect(),
              )
            }
          >
            {name}
          </button>
        )}
        {paint?.type === 'solid' && !mixed && varName ? (
          <button
            type="button"
            className="fz-varpill"
            data-tip={`${varName} · ${c ? '#' + toHex(c) : paint.color}${onVar && varFirst ? ' · a change here changes it everywhere' : ''}`}
            onClick={(e) =>
              setOpen(
                e.currentTarget.closest('.fz-paint').getBoundingClientRect(),
              )
            }
          >
            <Icon name="variable" />
            <span>{varName.replace(/^--/, '')}</span>
          </button>
        ) : paint?.type === 'solid' && !mixed ? (
          <>
            <input
              className="fz-hex"
              aria-label={tip}
              spellCheck={false}
              value={hex ?? (varName || (c ? toHex(c) : paint.color))}
              onChange={(e) => setHex(e.target.value)}
              onFocus={(e) => e.target.select()}
              onBlur={commitHex}
              onKeyDown={(e) => {
                keep(e);
                if (e.key === 'Enter') e.target.blur();
                if (e.key === 'Escape') {
                  setHex(null);
                  e.target.blur();
                }
              }}
            />
            {!varName && c && !name && (
              <span className="fz-alpha-in">
                <Field
                  tip={`${tip} opacity`}
                  tone={placeholder ? 'fz-dim' : tone}
                  value={String(Math.round(c.a * 100))}
                  unit=""
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(v, o) =>
                    onChange(
                      {
                        type: 'solid',
                        color: fmtColor({
                          ...c,
                          a:
                            Math.min(100, Math.max(0, parseFloat(v) || 0)) /
                            100,
                        }),
                      },
                      o,
                    )
                  }
                />
              </span>
            )}
          </>
        ) : (
          <button
            type="button"
            className="fz-ptype"
            onClick={(e) =>
              setOpen(
                e.currentTarget.closest('.fz-paint').getBoundingClientRect(),
              )
            }
          >
            {mixed ? 'Mixed' : TYPE_LABEL[paint?.type] || 'Custom'}
            {paint?.type === 'image' && (
              <small>
                {paint.fit === 'contain'
                  ? 'Fit'
                  : paint.fit === 'tile'
                    ? 'Tile'
                    : 'Fill'}
              </small>
            )}
          </button>
        )}
        {onToggle && (
          <button
            type="button"
            className="fz-eye"
            aria-label={`${off ? 'Show' : 'Hide'} ${tip.toLowerCase()}`}
            data-tip={`${off ? 'Show' : 'Hide'} ${tip.toLowerCase()}`}
            aria-pressed={!!off}
            onClick={onToggle}
          >
            <Icon name={off ? 'eye-off' : 'eye'} />
          </button>
        )}
      </div>
      {onRemove && (
        <IconBtn
          icon="minus"
          tip={`Remove ${tip.toLowerCase()}`}
          col="c"
          onClick={onRemove}
        />
      )}
      {!onRemove && menu && (
        <IconBtn
          icon="dots"
          tip={`${name || tip} options`}
          col="c"
          onClick={(e) => menu(e.currentTarget.getBoundingClientRect())}
        />
      )}
      {open && (
        <PaintPopover
          anchor={open}
          paint={paint}
          kinds={kinds}
          vars={vars}
          library={library}
          title={tip}
          onChange={onChange}
          onVar={onVar}
          varFirst={varFirst}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

const DEFAULT_STOPS = (color = '#D9D9D9') => [
  { color, pos: 0 },
  {
    color: fmtColor({
      ...(resolveColor(color) || { r: 217, g: 217, b: 217 }),
      a: 0,
    }),
    pos: 100,
  },
];

/** Figma's paint picker: Solid, Linear, Radial and Image, as `kinds` allow. */
export function PaintPopover({
  anchor,
  paint,
  kinds,
  vars = [],
  library = [],
  title,
  onChange,
  onClose,
  onVar,
  varFirst,
}) {
  // Whether the picker edits the variable itself (everywhere it's used)
  // rather than this layer's colour.
  const [editVar, setEditVar] = useState(!!varFirst);
  // The chosen gradient stop, by where it sits: the page hands the stops
  // back sorted, so a list index would point at another one.
  const [stopAt, setStopAt] = useState(0);
  const stopsNow = paint?.stops || [];
  const stop = stopsNow.reduce(
    (best, s, i) =>
      Math.abs(s.pos - stopAt) < Math.abs(stopsNow[best].pos - stopAt)
        ? i
        : best,
    0,
  );
  const setStop = (i, pos) => setStopAt(pos ?? stopsNow[i]?.pos ?? 0);
  const type = paint?.type || 'solid';
  const solid = paint?.type === 'solid' ? colorOf(paint.color, vars) : null;
  const toType = (t) => {
    if (t === type) return;
    const base =
      paint?.type === 'solid'
        ? paint.color
        : paint?.stops?.[0]?.color || '#D9D9D9';
    if (t === 'solid')
      onChange({
        type: 'solid',
        color: fmtColor(
          colorOf(base, vars) || { r: 217, g: 217, b: 217, a: 1 },
        ),
      });
    else if (t === 'image')
      onChange({ type: 'image', src: '', url: '', fit: 'cover' });
    else
      onChange({
        type: t,
        angle: paint?.angle ?? 180,
        stops: paint?.stops?.length ? paint.stops : DEFAULT_STOPS(base),
      });
    setStopAt(0);
  };
  const tabs = kinds.length > 1 && (
    <div className="fz-tabs" role="tablist">
      {kinds.map((k) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={type === k}
          className={type === k ? 'on' : undefined}
          onClick={() => toType(k)}
        >
          {k === 'solid' ? 'Solid' : TYPE_LABEL[k]}
        </button>
      ))}
    </div>
  );
  // A colour from a variable: a colour picked is this layer's own (as in
  // Figma), Edit variable changes the variable everywhere instead, a
  // swatch picks another variable, and Detach keeps the colour as the
  // layer's own.
  const bound =
    type === 'solid'
      ? /^var\(\s*(--[\w-]+)/.exec(paint?.color || '')?.[1]
      : null;
  const editing = !!(bound && onVar && editVar);
  return (
    <Popover anchor={anchor} title={title} onClose={onClose} width={276}>
      {tabs}
      {bound && (
        <div className="fz-varbar">
          <Icon name="variable" />
          <span>
            <b>{bound.replace(/^--/, '')}</b>
            <small>
              {editing
                ? 'Changing it everywhere it’s used'
                : 'A colour picked is this layer’s own'}
            </small>
          </span>
          {onVar && !varFirst && (
            <button
              type="button"
              className={'btn btn-sm' + (editing ? ' on' : ' btn-plain')}
              aria-pressed={editing}
              data-tip={
                editing
                  ? 'Back to this layer’s colour'
                  : 'Change the variable, and every place that uses it'
              }
              onClick={() => setEditVar(!editing)}
            >
              {editing ? 'Editing' : 'Edit variable'}
            </button>
          )}
          {solid && (
            <button
              type="button"
              className="fz-ib"
              aria-label="Detach variable"
              data-tip="Detach: this colour, not the variable"
              onClick={() =>
                onChange({ type: 'solid', color: fmtColor(solid) })
              }
            >
              <Icon name="unlink" />
            </button>
          )}
        </div>
      )}
      {type === 'solid' && (
        <ColorPicker
          color={solid}
          vars={vars}
          current={bound}
          onChange={(color, o) =>
            editing && !/^var\(/.test(color)
              ? onVar(bound, color, o)
              : onChange({ type: 'solid', color }, o)
          }
        />
      )}
      {(type === 'linear' || type === 'radial') && paint?.stops && (
        <GradientEditor
          paint={paint}
          vars={vars}
          stop={stop}
          setStop={setStop}
          onChange={onChange}
        />
      )}
      {type === 'image' && (
        <ImagePaint paint={paint} library={library} onChange={onChange} />
      )}
    </Popover>
  );
}

/** A stop's colour in its list row: swatch, code and opacity. */
function StopColor({ color, onChange }) {
  const [hex, setHex, take] = useDraft();
  const c = color || { r: 0, g: 0, b: 0, a: 1 };
  const commit = () => {
    const t = take()?.trim();
    if (!t) return;
    const n = /^#?[0-9a-f]{3,8}$/i.test(t)
      ? parseColor('#' + t.replace(/^#/, ''))
      : resolveColor(t);
    if (n) onChange(fmtColor({ ...n, a: n.a < 1 ? n.a : c.a }));
  };
  return (
    <div className="fz-field fz-paint set fz-stopc">
      <span className="fz-swatch" style={{ '--p': fmtColor(c) }} />
      <input
        className="fz-hex"
        aria-label="Stop colour"
        spellCheck={false}
        value={hex ?? toHex(c)}
        onChange={(e) => setHex(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          keep(e);
          if (e.key === 'Enter') e.target.blur();
          if (e.key === 'Escape') {
            setHex(null);
            e.target.blur();
          }
        }}
      />
      <span className="fz-alpha-in">
        <Field
          tip="Stop opacity"
          value={String(Math.round(c.a * 100))}
          unit=""
          min={0}
          max={100}
          suffix="%"
          onChange={(v, o) =>
            onChange(
              fmtColor({
                ...c,
                a: Math.min(100, Math.max(0, parseFloat(v) || 0)) / 100,
              }),
              o,
            )
          }
        />
      </span>
    </div>
  );
}

function GradientEditor({ paint, vars, stop, setStop, onChange }) {
  const bar = useRef(null);
  const stops = paint.stops;
  const cur = stops[stop];
  const put = (i, patch, o) =>
    onChange(
      {
        ...paint,
        stops: stops.map((s, j) => (j === i ? { ...s, ...patch } : s)),
      },
      o,
    );
  const css = (s) =>
    fmtColor(colorOf(s.color, vars) || { r: 0, g: 0, b: 0, a: 1 });
  // Dragging a stop moves it; pressing the bar adds one there.
  const grab = (e, i) => {
    e.preventDefault();
    e.stopPropagation();
    setStop(i);
    const r = bar.current.getBoundingClientRect();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const pos = Math.round(
        Math.min(100, Math.max(0, ((ev.clientX - r.left) / r.width) * 100)),
      );
      put(i, { pos }, { merge: 'stop' });
      setStop(i, pos);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
  const add = (e) => {
    const r = bar.current.getBoundingClientRect();
    const pos = Math.round(((e.clientX - r.left) / r.width) * 100);
    const next = [...stops, { color: cur?.color || '#000000', pos }];
    onChange({ ...paint, stops: next });
    setStop(next.length - 1, pos);
  };
  const order = stops.map((s, i) => [s, i]).sort((a, b) => a[0].pos - b[0].pos);
  // + puts a stop halfway between the chosen one and the next.
  const addMid = () => {
    const at = order.findIndex(([, i]) => i === stop);
    const a = order[at] || order[0],
      b = order[at + 1] || order[at - 1] || a;
    const pos = Math.round((a[0].pos + b[0].pos) / 2);
    onChange({ ...paint, stops: [...stops, { color: a[0].color, pos }] });
    setStop(stops.length, pos);
  };
  const remove = (i) => {
    const rest = stops.filter((_, j) => j !== i);
    onChange({ ...paint, stops: rest });
    setStop(0, Math.min(...rest.map((x) => x.pos)));
  };
  return (
    <div className="fz-grad">
      <div className="fz-gbar-wrap">
        <div
          ref={bar}
          className="fz-gbar"
          style={{
            '--g': `linear-gradient(90deg, ${stops
              .slice()
              .sort((a, b) => a.pos - b.pos)
              .map((s) => `${css(s)} ${s.pos}%`)
              .join(', ')})`,
          }}
          onPointerDown={add}
          data-tip="Click to add a stop"
        />
        {stops.map((s, i) => (
          <button
            key={i}
            type="button"
            className={'fz-stop' + (i === stop ? ' on' : '')}
            style={{ left: `${s.pos}%`, '--c': css(s) }}
            aria-label={`Stop ${i + 1}`}
            onPointerDown={(e) => grab(e, i)}
          />
        ))}
      </div>
      {paint.type === 'linear' && (
        <div className="fz-grid3">
          <Field
            icon="angle"
            tip="Angle"
            value={fmtNum(paint.angle ?? 180)}
            unit=""
            suffix="°"
            onChange={(v, o) =>
              onChange({ ...paint, angle: parseFloat(v) || 0 }, o)
            }
          />
        </div>
      )}
      <div className="fz-stops-h">
        <span>Stops</span>
        <IconBtn icon="plus" tip="Add a stop" onClick={addMid} />
      </div>
      <div className="fz-stops">
        {order.map(([s, i]) => (
          <div
            key={i}
            className={'fz-stoprow' + (i === stop ? ' on' : '')}
            onPointerDown={() => setStop(i)}
          >
            <Field
              tip="Stop position"
              value={fmtNum(s.pos)}
              unit=""
              suffix="%"
              min={0}
              max={100}
              onChange={(v, o) => {
                const pos = Math.min(100, Math.max(0, parseFloat(v) || 0));
                put(i, { pos }, { ...o, merge: o?.merge && 'pos' + i });
                if (i === stop) setStop(i, pos);
              }}
            />
            <StopColor
              color={colorOf(s.color, vars)}
              onChange={(color, o) => put(i, { color }, o)}
            />
            <IconBtn
              icon="minus"
              tip="Remove stop"
              disabled={stops.length <= 2}
              onClick={() => remove(i)}
            />
          </div>
        ))}
      </div>
      {cur && (
        <ColorPicker
          color={colorOf(cur.color, vars)}
          vars={vars}
          onChange={(color, o) => put(stop, { color }, o)}
        />
      )}
    </div>
  );
}

function ImagePaint({ paint, library, onChange }) {
  const [link, setLink] = useState('');
  const images = library
    .filter((a) => a.kind === 'image' && !a.archived && (a.thumb || a.url))
    .slice(0, 60);
  const choose = (src, url) => onChange({ ...paint, type: 'image', src, url });
  return (
    <div className="fz-imgpaint">
      <div
        className="fz-preview"
        style={{
          '--p': paint?.url
            ? `center / ${paint.fit === 'contain' ? 'contain' : 'cover'} no-repeat url("${paint.url}")`
            : 'var(--surface-2)',
        }}
      >
        {!paint?.url && <span>Pick an image</span>}
      </div>
      <Seg
        col="all"
        label="Fit"
        value={paint?.fit || 'cover'}
        options={[
          { v: 'cover', label: 'Fill', tip: 'Fill: crop to cover' },
          { v: 'contain', label: 'Fit', tip: 'Fit: show it whole' },
          { v: 'tile', label: 'Tile', tip: 'Tile: repeat it' },
        ]}
        onChange={(fit) => onChange({ ...paint, fit })}
      />
      {images.length > 0 && (
        <div className="fz-lib">
          {images.map((a) => (
            <button
              key={a.id}
              type="button"
              data-tip={a.name}
              onClick={() =>
                choose(`facet:asset/${a.id}`, a.thumb || a.png || a.url)
              }
            >
              <img
                src={a.thumb || a.png || a.url}
                alt={a.name}
                loading="lazy"
              />
            </button>
          ))}
        </div>
      )}
      <form
        className="fz-linkrow"
        onSubmit={(e) => {
          e.preventDefault();
          if (/^https:\/\//.test(link.trim())) choose(link.trim(), link.trim());
        }}
      >
        <input
          className="fz-field-in"
          placeholder="https://… image link"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={keep}
        />
        <button
          type="submit"
          className="btn btn-sm"
          disabled={!/^https:\/\//.test(link.trim())}
        >
          Use
        </button>
      </form>
    </div>
  );
}

/** A plain colour row (for Three.js materials and lights, a React app's
    styles). Unset, it shows `now`, what the colour is (inherited, say),
    dimmed, and its picker starts there. */
export function ColorRow({
  value,
  now,
  onChange,
  tip = 'Colour',
  vars,
  onRemove,
}) {
  const shown = value || now || '';
  return (
    <PaintRow
      paint={shown ? { type: 'solid', color: shown } : null}
      placeholder={!value}
      kinds={['solid']}
      vars={vars}
      tip={tip}
      onChange={(p, o) => onChange(p?.color || '', o)}
      onRemove={onRemove}
    />
  );
}
