/* Where a menu or a panel goes (ui.jsx's MenuLayer and PanelLayer): within
   the part of the page that can be seen. On a phone that's above the
   keyboard. iOS Safari makes room for its keyboard by shrinking only the
   visual viewport, never innerHeight, so a menu placed by innerHeight would run
   on under the keyboard with its last rows out of reach, as the canvas's + menu
   would, whose find field brings the keyboard up as it opens. Pure but for
   seenArea's reading of the window. */

/** The part of the page that can be seen, in the coordinates a
    `position: fixed` box is placed in: { top, left, bottom, right }. A
    phone's keyboard and a pinch zoom leave out the rest. */
export function seenArea(win = globalThis.window) {
  const W = win.innerWidth,
    H = win.innerHeight,
    v = win.visualViewport;
  if (!v || !(v.height > 0) || !(v.width > 0))
    return { top: 0, left: 0, bottom: H, right: W };
  const top = Math.max(0, v.offsetTop || 0),
    left = Math.max(0, v.offsetLeft || 0);
  return {
    top,
    left,
    bottom: Math.min(H, top + v.height),
    right: Math.min(W, left + v.width),
  };
}

/** An anchor's rect `r` as far as it can be seen in `seen`: one the keyboard
    covers counts as at the keyboard's edge, so what opens from it opens
    above the keyboard. */
const within = (r, seen) => ({
  top: Math.min(r.top, seen.bottom),
  bottom: Math.max(r.bottom, seen.top),
});

/** A menu `h` tall and `w` wide by anchor `r`, within `seen`: below the
    anchor when it fits, else above; a list too tall for either takes the
    roomier side and scrolls (`maxHeight`). `down` keeps the side it took
    before (finding narrows a menu in place). { down, top, left, maxHeight } */
export function placeMenu(r, { h, w, seen, down }) {
  const at = within(r, seen);
  const below = seen.bottom - 8 - (at.bottom + 6),
    above = at.top - 6 - (seen.top + 8);
  if (down == null) down = h <= below || (h > above && below >= above);
  const room = down ? below : above;
  const maxHeight = h > room ? Math.max(room, 120) : undefined;
  return {
    down,
    top: down
      ? at.bottom + 6
      : Math.max(seen.top + 8, at.top - 6 - Math.min(h, maxHeight ?? h)),
    left: Math.max(seen.left + 8, Math.min(r.left, seen.right - w - 8)),
    maxHeight,
  };
}

/** A panel `h` tall and `w` wide by anchor `r`, within `seen`: below it, or
    above where there's more room; as tall as the roomier side at most.
    { top, left, maxHeight } */
export function placePanel(r, { h, w, seen }) {
  const at = within(r, seen);
  const below = seen.bottom - 8 - (at.bottom + 6),
    above = at.top - 6 - (seen.top + 8);
  return {
    top:
      h <= below || below >= above
        ? at.bottom + 6
        : Math.max(seen.top + 8, at.top - 6 - Math.min(h, above)),
    left: Math.max(seen.left + 8, Math.min(r.left, seen.right - w - 8)),
    maxHeight: Math.max(below, above),
  };
}

/** A box's whole height, not the room it was cut to before (its inline
    max-height, put back as it was): its stylesheet's own limit still holds. */
export function fullHeight(el) {
  const cut = el.style.maxHeight;
  el.style.maxHeight = '';
  const h = el.offsetHeight;
  el.style.maxHeight = cut;
  return h;
}

/** Calls `moved` when the part of the page that can be seen changes (a
    keyboard coming up or going, a pinch zoom), and `closed` when the window
    changes width. A change of height alone (some browsers shrink the window
    for a keyboard) moves the menu rather than closing it, as it used to.
    Returns what stops listening. */
export function onSeenChange({ moved, closed }, win = globalThis.window) {
  const v = win.visualViewport;
  const wide = win.innerWidth;
  const resized = () => (win.innerWidth !== wide ? closed() : moved());
  win.addEventListener('resize', resized);
  v?.addEventListener('resize', moved);
  v?.addEventListener('scroll', moved);
  return () => {
    win.removeEventListener('resize', resized);
    v?.removeEventListener('resize', moved);
    v?.removeEventListener('scroll', moved);
  };
}
