/* The icon picker (Design's Insert › Icon, and an icon's Swap in the
   inspector): a search over Lucide's outline icons and brands' logos
   (icons.js), the ones you used last first, as Figma's and Framer's icon
   pickers have them. The library loads when it first opens. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Popover } from './designFields.jsx';
import { POPULAR, iconList, searchIcons } from './icons.js';

const RECENT = 'fil.design.icons.recent';
const PAGE = 168;

let loaded = null;
/** The library as icons (iconList), loaded once. */
export const loadIcons = () =>
  (loaded ||= import('../../data/iconLibrary.js')
    .then(iconList)
    .catch((e) => ((loaded = null), Promise.reject(e))));

const readRecent = () => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) || '[]');
    return Array.isArray(v)
      ? v.filter((x) => typeof x === 'string').slice(0, 16)
      : [];
  } catch {
    return [];
  }
};
const keepRecent = (id) => {
  try {
    localStorage.setItem(
      RECENT,
      JSON.stringify(
        [id, ...readRecent().filter((x) => x !== id)].slice(0, 16),
      ),
    );
  } catch {
    // (Private windows: nothing kept.)
  }
};

/** An icon drawn as it goes on the page. */
export function IconGlyph({ icon, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={icon.brand ? 'currentColor' : 'none'}
      stroke={icon.brand ? 'none' : 'currentColor'}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  );
}

/** Picks an icon (`current`: the one there now, its data-fil-icon): calls
    onPick(icon) and closes. */
export function IconPicker({
  anchor,
  title = 'Icons',
  current = null,
  onPick,
  onClose,
}) {
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [brands, setBrands] = useState(() => /^brand:/.test(current || ''));
  const [limit, setLimit] = useState(PAGE);
  const recent = useMemo(readRecent, []);
  const grid = useRef(null);
  useEffect(() => {
    let on = true;
    loadIcons().then(
      (l) => on && setList(l),
      () => on && setFailed(true),
    );
    return () => {
      on = false;
    };
  }, []);
  const found = useMemo(
    () => (list ? searchIcons(list, q, { brands }) : []),
    [list, q, brands],
  );
  const recents = useMemo(
    () =>
      list && !q.trim()
        ? recent
            .map((id) => list.find((i) => i.id === id))
            .filter((i) => i && i.brand === brands)
        : [],
    [list, q, recent, brands],
  );
  // Before a search, the icons sites use most (logos are in that order already).
  const popular = useMemo(
    () =>
      list && !q.trim() && !brands
        ? POPULAR.map((n) => list.find((i) => i.id === 'lucide:' + n)).filter(
            Boolean,
          )
        : [],
    [list, q, brands],
  );
  useEffect(() => {
    setLimit(PAGE);
    if (grid.current) grid.current.scrollTop = 0;
  }, [q, brands]);
  const pick = (icon) => {
    keepRecent(icon.id);
    onPick(icon);
    onClose();
  };
  const tile = (i) => (
    <button
      key={i.id}
      type="button"
      className="dz-icon-i"
      aria-label={i.label}
      aria-pressed={i.id === current}
      data-tip={i.label}
      onClick={() => pick(i)}
    >
      <IconGlyph icon={i} />
    </button>
  );
  return (
    <Popover anchor={anchor} title={title} onClose={onClose} width={328}>
      <div className="dz-icons-top">
        <input
          className="fz-search"
          autoFocus
          placeholder={brands ? 'Search logos' : 'Search icons'}
          aria-label={brands ? 'Search logos' : 'Search icons'}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            // Enter takes the first match.
            if (e.key === 'Enter' && q.trim() && found[0]) pick(found[0]);
          }}
        />
        <div className="seg dz-icons-set" role="group" aria-label="Icon set">
          <button
            type="button"
            aria-pressed={!brands}
            onClick={() => setBrands(false)}
          >
            Icons
          </button>
          <button
            type="button"
            aria-pressed={brands}
            onClick={() => setBrands(true)}
          >
            Logos
          </button>
        </div>
      </div>
      <div
        ref={grid}
        className="dz-icons"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (
            el.scrollTop + el.clientHeight > el.scrollHeight - 160 &&
            limit < found.length
          )
            setLimit((n) => n + PAGE);
        }}
      >
        {recents.length > 0 && (
          <>
            <div className="fz-pop-sub">Recent</div>
            <div className="dz-icons-grid">{recents.map(tile)}</div>
          </>
        )}
        {popular.length > 0 && (
          <>
            <div className="fz-pop-sub">Popular</div>
            <div className="dz-icons-grid">{popular.map(tile)}</div>
          </>
        )}
        {list && (recents.length > 0 || popular.length > 0) && (
          <div className="fz-pop-sub">{brands ? 'All logos' : 'All icons'}</div>
        )}
        {list && (
          <div className="dz-icons-grid">{found.slice(0, limit).map(tile)}</div>
        )}
        {list && !found.length && (
          <p className="fz-varnote dz-icons-none">
            No {brands ? 'logos' : 'icons'} match “{q.trim()}”.
          </p>
        )}
        {failed && (
          <p className="fz-varnote dz-icons-none">
            The icons didn’t load. Close this and try again.
          </p>
        )}
      </div>
      <p className="fz-varnote dz-icons-note">
        {brands
          ? 'Logos from Simple Icons, in the colour of the text around them.'
          : 'Lucide’s icons, in the colour of the text around them.'}
      </p>
    </Popover>
  );
}
