import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { money } from '../data/money.js';

/* Meshy Animate's motions: several hundred, so they're searched and
   browsed by category rather than listed in a menu. The list loads when
   it's first needed (src/data/meshyMotions.js). */
let loaded = null,
  loading = null;
/** The motion library once loaded: { MOTIONS, PREVIEW, byId }. It loads
    when `need`s it. */
export function useMeshyMotions(need = true) {
  const [data, setData] = useState(loaded);
  useEffect(() => {
    if (loaded || !need) return;
    let live = true;
    loading ||= import('../data/meshyMotions.js').then(
      (m) =>
        (loaded = { ...m, byId: new Map(m.MOTIONS.map((r) => [r[0], r])) }),
    );
    loading.then((d) => live && setData(d)).catch(() => {});
    return () => {
      live = false;
    };
  }, [need]);
  return data || loaded;
}
/** "Idle, Casual Walk" for two motions or fewer, else "4 motions". */
export function actionsText(ids, lib) {
  const names = ids.map((id) => lib?.byId.get(id)?.[1]);
  return ids.length <= 2 && names.every(Boolean)
    ? names.join(', ')
    : `${ids.length} motion${ids.length === 1 ? '' : 's'}`;
}

const ALL = 'All';
const CATEGORIES = [ALL, 'Walk & run', 'Daily', 'Body', 'Fighting', 'Dance'];

/** Chooses up to `max` motions, at least one. `initial` holds action IDs,
    or `value` when the host keeps the list (and shows it, `chips` false);
    `onChange` gets each new list; `each` is what one motion costs. */
export function MotionPicker({
  initial,
  value,
  max,
  each,
  onChange,
  chips = true,
}) {
  const lib = useMeshyMotions();
  const [own, setOwn] = useState(value || initial);
  const list = value || own;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState(ALL);
  const [shown, setShown] = useState(list[list.length - 1]);
  const [active, setActive] = useState(-1);
  // The categories' edges with more past them, faded ('fade-l fade-r').
  const [fade, setFade] = useState('');
  const listRef = useRef(null),
    hoverTimer = useRef(0);
  const edges = useCallback((el) => {
    if (!el) return;
    const left = el.scrollLeft > 1,
      right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setFade((left ? 'fade-l ' : '') + (right ? 'fade-r' : ''));
  }, []);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  // The rows to show, in groups: a search looks through every category.
  const rows = useMemo(() => {
    if (!lib) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return lib.MOTIONS.filter(
      ([, name, c, group]) =>
        (words.length || cat === ALL || c === cat) &&
        words.every((w) => `${name} ${group} ${c}`.toLowerCase().includes(w)),
    ).sort(
      (a, b) =>
        CATEGORIES.indexOf(a[2]) - CATEGORIES.indexOf(b[2]) ||
        groupOrder(lib, a) - groupOrder(lib, b),
    );
  }, [lib, q, cat]);
  useEffect(() => setActive(-1), [q, cat]);
  useEffect(() => {
    listRef.current
      ?.querySelector('[data-active]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  const toggle = (id) => {
    setShown(id);
    const next = list.includes(id)
      ? list.length > 1
        ? list.filter((x) => x !== id)
        : list
      : list.length < max
        ? [...list, id]
        : list;
    if (next === list) return;
    setOwn(next);
    onChange(next);
  };
  const preview = (id) => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setShown(id), 90);
  };
  const cur = lib?.byId.get(shown);
  const full = list.length >= max;
  let lastGroup = null;
  return (
    <div className="lv-mp">
      <div className="lv-mp-top">
        <div className="lv-mp-prev">
          {cur ? (
            <img
              key={cur[4]}
              src={`${lib.PREVIEW}${cur[4]}.gif`}
              alt=""
              onLoad={(e) => e.currentTarget.classList.add('on')}
            />
          ) : (
            <Icon name="steps" />
          )}
        </div>
        <div className="lv-mp-about">
          <b>{cur ? cur[1] : 'Motions'}</b>
          <small>
            {cur ? `${cur[3]} · ${cur[2]}` : 'Loading Meshy’s library'}
          </small>
          {cur && (
            <button
              type="button"
              className={'lv-mp-add' + (list.includes(shown) ? ' on' : '')}
              disabled={list.includes(shown) ? list.length === 1 : full}
              onClick={() => toggle(shown)}
            >
              <Icon name={list.includes(shown) ? 'check' : 'plus'} />
              {list.includes(shown) ? 'Added' : 'Add'}
            </button>
          )}
        </div>
      </div>
      <div className="lv-mp-head">
        <span>
          {list.length} of {max}
        </span>
        <span className="lv-price">{money(each)} each</span>
      </div>
      {chips && (
        <div className="lv-mp-chosen">
          {list.map((id) => (
            <span
              key={id}
              className={'lv-mp-pick' + (id === shown ? ' on' : '')}
            >
              <button type="button" onClick={() => setShown(id)}>
                {lib?.byId.get(id)?.[1] || `Motion ${id}`}
              </button>
              {list.length > 1 && (
                <button
                  type="button"
                  className="lv-mp-x"
                  aria-label={`Remove ${lib?.byId.get(id)?.[1] || 'motion'}`}
                  onClick={() => toggle(id)}
                >
                  <Icon name="x" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <label className="lv-mp-search">
        <Icon name="search" />
        <input
          autoFocus
          value={q}
          placeholder={
            lib ? `Search ${lib.MOTIONS.length} motions` : 'Search motions'
          }
          aria-label="Search motions"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const i = Math.max(
                0,
                Math.min(
                  rows.length - 1,
                  active + (e.key === 'ArrowDown' ? 1 : -1),
                ),
              );
              setActive(i);
              if (rows[i]) setShown(rows[i][0]);
            } else if (e.key === 'Enter' && rows[active]) {
              e.preventDefault();
              toggle(rows[active][0]);
            }
          }}
        />
      </label>
      {!q && (
        <div
          ref={edges}
          className={'lv-mp-cats ' + fade}
          role="tablist"
          onScroll={(e) => edges(e.currentTarget)}
        >
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={c === cat}
              className={c === cat ? 'on' : ''}
              onClick={(e) => {
                setCat(c);
                e.currentTarget.scrollIntoView({
                  block: 'nearest',
                  inline: 'nearest',
                });
              }}
            >
              {c}
            </button>
          ))}
        </div>
      )}
      <div
        ref={listRef}
        className="lv-mp-list"
        role="listbox"
        aria-multiselectable="true"
        aria-label="Motions"
      >
        {!lib && <p className="lv-mp-none">Loading motions…</p>}
        {lib && !rows.length && (
          <p className="lv-mp-none">No motion matches “{q}”.</p>
        )}
        {rows.map((r, i) => {
          const [id, name, c, group] = r;
          const on = list.includes(id);
          const head = q || cat === ALL ? `${c} · ${group}` : group;
          const showHead = head !== lastGroup;
          lastGroup = head;
          return [
            showHead && (
              <div key={'h' + head} className="mh">
                {head}
              </div>
            ),
            <button
              key={id}
              type="button"
              role="option"
              aria-selected={on}
              className={on ? 'on' : ''}
              data-active={i === active || undefined}
              // Still previews when the list is full.
              aria-disabled={(!on && full) || undefined}
              onPointerEnter={(e) => e.pointerType !== 'touch' && preview(id)}
              onFocus={() => setShown(id)}
              onClick={() => toggle(id)}
            >
              <span className="mt">{name}</span>
              {on && <Icon name="check" className="i ck" />}
            </button>,
          ];
        })}
      </div>
    </div>
  );
}

// Groups keep the order Meshy lists them in, within their category.
const groupRank = new WeakMap();
function groupOrder(lib, row) {
  let rank = groupRank.get(lib);
  if (!rank) {
    rank = new Map();
    for (const r of lib.MOTIONS)
      if (!rank.has(r[2] + r[3])) rank.set(r[2] + r[3], rank.size);
    groupRank.set(lib, rank);
  }
  return rank.get(row[2] + row[3]);
}
