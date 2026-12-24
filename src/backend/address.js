/* The address bar as the studio's screens move it. Opening a screen over
   another (the video editor over its canvas) is a step that Back closes;
   moving within one (the next file, another tab) changes the address in
   place. The Router (App.jsx) hears ADDRESS, as it hears hashchange. */

export const ADDRESS = 'fil:address';

/** Shows `hash` in the address bar: as a new step when `push`, remembering
    where it was opened from, else in place of the address shown. */
export function setAddress(hash, { push = false } = {}) {
  if (location.hash === hash) return;
  if (push) history.pushState({ filFrom: location.hash }, '', hash);
  else history.replaceState(history.state, '', hash);
  dispatchEvent(new Event(ADDRESS));
}

/** Leaves the screen shown for `hash`: a step back when it was opened from
    there in this tab (so Forward opens it again), else `hash` in its place
    (a link opened in a new tab). */
export function leaveFor(hash) {
  if (history.state?.filFrom === hash) history.back();
  else setAddress(hash);
}

/** The tab's title for a screen: its names, most particular first, then
    Fil's ("Launch post · Elorian · Fil", as the legal pages have theirs). */
export function tabTitle(...parts) {
  const named = parts.map((p) => String(p || '').trim()).filter(Boolean);
  return [...named, 'Fil'].join(' · ');
}
