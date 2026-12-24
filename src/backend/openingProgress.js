/* How far a canvas on its way has come, for its opening screen's bar
   (CanvasOpening in emptyArt.jsx). Workspace's createCanvas says so while
   it makes one (its row, then each of its items saved); time alone moves
   the bar too, so it never stands still. */

let told = { id: null, p: 0 };

/** How far canvas `id` was last said to have come: 0 if nothing was. */
export const progressOf = (id) => (id && told.id === id ? told.p : 0);

/** How far the bar goes by time alone, `ms` after it began: towards 90%,
    ever slower (half way at about 1.7 s). */
export const barByTime = (ms) => 0.9 * (1 - Math.exp(-Math.max(0, ms) / 2500));
