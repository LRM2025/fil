/* Undo under a reply of Claude's that changed a canvas with Fil's tools
   (server/turnUndo.js), as the chat shows it (AgentTrail.jsx): whether it
   shows, what its question says and what it says once it's done. A turn's
   record is its reply's plan.agent.undo: { since, canvas, items, canvases?,
   undone? }. Shared by the studio and the server. */

// How long a turn can be undone.
export const TURN_UNDO_MS = 24 * 3600 * 1000;

/** What turn record `u` changed, counted: nodes changed (or removed, to
    bring back), nodes added, links added, canvases made. */
export function turnCounts(u) {
  const items = u?.items || [];
  return {
    changed: items.filter((i) => !i.made && !i.edge).length,
    added: items.filter((i) => i.made && !i.edge).length,
    links: items.filter((i) => i.edge).length,
    canvases: u?.canvases?.length || 0,
  };
}

/** Whether turn record `u` has anything to undo, and isn't undone. */
export const undoable = (u) =>
  !!(u?.items?.length || u?.canvases?.length) && !u.undone && !u.state;

/** Whether `me` may undo turn record `u` of a reply to `asker` at `at`: theirs
    (or `owner`), within TURN_UNDO_MS, once. */
export const mayUndoTurn = (u, asker, me, owner = false, at = Date.now()) =>
  undoable(u) &&
  (asker === me || owner) &&
  at - Date.parse(u.since) < TURN_UNDO_MS;

/** The question Undo asks first: { title, text, confirm }. */
export function undoAsk(u) {
  const n = turnCounts(u);
  const did = [
    n.changed &&
      `puts ${n.changed === 1 ? 'the node' : `the ${n.changed} nodes`} it changed back as ${n.changed === 1 ? 'it was' : 'they were'}`,
    n.added &&
      `moves ${n.added === 1 ? 'the node' : `the ${n.added} nodes`} it added to the Trash, with ${n.added === 1 ? 'its' : 'their'} links`,
    !n.added &&
      n.links &&
      `removes ${n.links === 1 ? 'the link' : `the ${n.links} links`} it added`,
    n.canvases &&
      `moves ${n.canvases === 1 ? 'the canvas' : 'the canvases'} it made to the Trash if nothing else is on ${n.canvases === 1 ? 'it' : 'them'}`,
  ].filter(Boolean);
  const list =
    did.length > 1
      ? `${did.slice(0, -1).join(', ')} and ${did.at(-1)}`
      : did[0] || 'puts back what it changed';
  return {
    title: 'Undo what Claude changed?',
    text: `This ${list}.${u?.items?.some((i) => i.ran) ? ' Runs it started keep going, and what they make stays.' : ''} Anything someone changed since stays as it is.`,
    confirm: 'Undo',
  };
}

// Why a node stayed as it was when its turn was undone.
export const KEPT_WHY = {
  changed: 'changed since',
  run: 'a run is on it',
  gone: 'no longer on the canvas',
  lost: 'its earlier version isn’t kept',
  trash: 'its canvas is in the Trash',
  access: 'you can’t edit its canvas',
};

/** What stayed as it was when a turn was undone (`d`: server/turnUndo.js
    undoTurn's answer), in a line, or ''. */
export function keptWords(d) {
  const kept = (d?.kept || []).map(
    (k) => `“${k.name}” (${KEPT_WHY[k.why] || 'changed since'})`,
  );
  return kept.length
    ? `Left as ${kept.length === 1 ? 'it is' : 'they are'}: ${kept.join(', ')}.`
    : '';
}
