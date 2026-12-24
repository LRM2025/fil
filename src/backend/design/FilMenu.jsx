import { createContext, useContext, useMemo, useRef } from 'react';
import { BrandMark, Icon, useUI, useThemePicker } from '../ui.jsx';
import { MODES } from '../../data/themes.js';

/* The Fil menu, first in a Design editor's bar, as Figma's main menu: back
   to where the file was opened from first (its canvas, the Sites page, the
   Library…), then the other ways back, the command menu, the editor's own
   menus (File, Edit, View, Object) as submenus, and Help and account. */

export const CANVAS = { key: 'canvas', label: 'canvas', icon: 'canvas' };
export const SITES = { key: 'sites', label: 'Sites', icon: 'globe' };

/** Where a full view was opened from ({ key, label, icon }) and
    `leave(key)`, where to go once it has closed; whatever opens one
    provides it (useExit). */
export const DesignExit = createContext(null);

/** For a full view's opener: the DesignExit value for `from` (a stable
    object), and `closed()`, to call once the view has closed, which goes on
    to the Sites page when that's where the menu was asked to go. */
export function useExit(from) {
  const to = useRef(null);
  const value = useMemo(
    () => ({ from, leave: (k) => (to.current = k) }),
    [from],
  );
  const closed = () => {
    const k = to.current;
    to.current = null;
    if (k === 'sites') location.hash = 'sites';
  };
  return [value, closed];
}

/** One of the studio's own (Workspace.jsx): 'cmdk'. */
const studio = (v) =>
  window.dispatchEvent(new CustomEvent('fil:menu', { detail: v }));

/** The menu's button: Fil's mark. `onClose` closes the editor as its ✕ did
    (asking first when a save failed); `site` offers the Sites page too (a
    site's pages, data or app); `menus()` gives the editor's own at the
    moment it opens, [{ label, items, run(v) }], items as openMenu's with
    string `v`s. `guide` opens Get started with Design again (a page's
    editor, DesignGuide.jsx), from Help and account. */
export function FilMenu({ onClose, site = false, menus, guide = null }) {
  const { openMenu } = useUI();
  const openTheme = useThemePicker();
  const exit = useContext(DesignExit);
  const from = exit?.from || CANVAS;
  // Where it came from first; a site's files also to the Sites page, and
  // from there to their canvas too.
  const ways = [
    from,
    ...(site && from.key !== SITES.key ? [SITES] : []),
    ...(from.key === SITES.key ? [CANVAS] : []),
  ];
  const open = (e) => {
    const own = (menus?.() || []).filter((m) =>
      m.items.some((it) => it.v != null),
    );
    const button = e.currentTarget;
    const mode =
      MODES.find(
        (m) =>
          m.id === (document.documentElement.dataset.themeMode || 'system'),
      ) || MODES[0];
    openMenu(
      button,
      [
        ...ways.map((w) => ({
          v: 'to:' + w.key,
          label: `Back to ${w.label}`,
          icon: w.icon,
        })),
        { sep: 1 },
        {
          v: 'cmdk',
          label: 'Search or run a command',
          icon: 'search',
          kbd: '⌘K',
        },
        { sep: 1 },
        ...own.map((m, i) => ({
          label: m.label,
          items: m.items.map((it) =>
            it.v == null ? it : { ...it, v: `${i}:${it.v}` },
          ),
        })),
        ...(own.length ? [{ sep: 1 }] : []),
        {
          label: 'Help and theme',
          items: [
            ...(guide
              ? [
                  {
                    v: 'guide',
                    label: 'Get started with Design',
                    icon: 'list-checks',
                  },
                ]
              : []),
            { v: 'theme', label: `${mode.name} theme`, icon: mode.icon },
          ],
        },
      ],
      (v) => {
        if (v.startsWith('to:')) {
          exit?.leave(v.slice(3));
          return onClose();
        }
        const m = /^(\d+):(.*)$/.exec(v);
        if (m) return own[+m[1]].run(m[2]);
        if (v === 'guide') return guide?.();
        if (v === 'theme') return openTheme(button);
        studio(v);
      },
    );
  };
  return (
    <button
      type="button"
      className="btn btn-sm btn-plain dz-home"
      aria-label="Main menu"
      aria-haspopup="menu"
      data-tip={`Back to ${from.label}, and more`}
      onClick={open}
    >
      <BrandMark />
      <Icon name="chev-d" />
    </button>
  );
}
