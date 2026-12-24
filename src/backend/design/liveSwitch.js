/* The switch for live edits in this browser, on until told otherwise: `?live=on`
   or `?live=off` in the address, before its # or after a canvas link's, heard
   when the app starts, whatever screen that is. A link with it after the # is
   otherwise not a link the app can read (canvasLinks.js). */
const ASKED = /[?&]live=(on|off)(?=&|$)/;

/** What address `search` and `hash` ask for: 'on', 'off' or null. */
export function liveAskOf(search = '', hash = '') {
  return (hash.match(ASKED) || search.match(ASKED) || [])[1] || null;
}

/** `hash` without its ask, and what's left of its query still a query. */
export function hashWithoutAsk(hash = '') {
  return hash
    .replace(ASKED, (m) => (m[0] === '?' ? '?' : ''))
    .replace(/\?&/, '?')
    .replace(/\?$/, '');
}

/** Hears the ask in the address and keeps it for this browser. */
export function rememberLiveAsk(win = window) {
  try {
    const { search, hash, pathname } = win.location;
    const asked = liveAskOf(search, hash);
    if (!asked) return;
    win.localStorage.setItem('fil.live', asked);
    const clean = hashWithoutAsk(hash);
    if (clean !== hash)
      win.history.replaceState(
        win.history.state,
        '',
        pathname + search + clean,
      );
  } catch {
    // Private windows: it stays as it was.
  }
}
