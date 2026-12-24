/* Timers that ask the server again while the studio is open. A tab that
   isn't showing skips them, and asks once when it shows again if one came
   due meanwhile: every open tab polling on its own would keep the server
   busy. */

/** Whether this tab isn't showing (never, outside a browser). */
export const hidden = () => typeof document !== 'undefined' && document.hidden;

/** Calls `fn` every `ms` while this tab is showing; a call that came due
    while it was hidden runs once when it shows. Returns a function that
    stops it. */
export function everyWhileShown(fn, ms) {
  let missed = false;
  const tick = () => {
    if (hidden()) missed = true;
    else fn();
  };
  const shown = () => {
    if (hidden() || !missed) return;
    missed = false;
    fn();
  };
  const t = setInterval(tick, ms);
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', shown);
  return () => {
    clearInterval(t);
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', shown);
  };
}
