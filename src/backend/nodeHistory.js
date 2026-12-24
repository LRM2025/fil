/* Who made and changed a canvas node, and its version history, as in Figma
   (NodeHistory.jsx). The database stamps each node with who added it
   (created_by) and who last changed what it holds (edited_by), your own saves
   as you and the server's (an agent, the chat) as an agent's, and keeps its
   versions in canvas_item_versions: your edits a few minutes apart as one, runs
   and restores on their own. Moving or resizing a node changes neither. */

/** "3:42 PM": when a version was saved. */
export const versionTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** "Oct 22, 3:42 PM": a version's name. */
export const versionWhen = (iso) =>
  `${new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${versionTime(iso)}`;

/** Content keys whose change isn't a change to the node (as
    private.item_quiet_keys): where it sits and how big it is, and the
    bookkeeping of its runs, checks and spending. A restore keeps them. */
export const QUIET = new Set([
  'x',
  'y',
  'w',
  'h',
  'z',
  'waitFor',
  'waitBy',
  'checkBy',
  'checkAsked',
  'checkResult',
  'checkJobs',
  'checked',
  'mending',
  'agentJob',
  'split',
  'started',
  'render',
  'wfFilled',
  'redoOf',
  'browse',
  'host',
  'png',
  'pngOf',
  'home',
  '_restore',
]);
/** What a restore keeps as it is now: every run made from the node (going
    back to a prompt doesn't take its later pictures away), whether it's public
    or private, an agent fixing its cameras (server/cameraFix.js: going back
    doesn't stop it), and a video edit's notes of whose value a save went over
    (video/clashes.js). */
export const KEPT = new Set([
  'jobs',
  'visibility',
  'type',
  'camFix',
  'clash',
  'live',
]);

/** The fields a save takes to bring back version `v` of a node holding
    `now`: what it held then, with what was added since cleared, its place, size
    and runs as they are; `_restore` names the version (the database takes it
    out and marks the new version a restore). */
export function restoreFields(now, v) {
  const then = v?.content || {};
  const out = {};
  for (const k of new Set([...Object.keys(now || {}), ...Object.keys(then)])) {
    if (QUIET.has(k) || KEPT.has(k)) continue;
    const was = k in then ? then[k] : null;
    if (JSON.stringify(was) !== JSON.stringify(now?.[k] ?? null)) out[k] = was;
  }
  out._restore = v.id;
  return out;
}

/** Whether version `v` holds what the node holds now (quiet keys and what
    a restore keeps aside): bringing it back would change nothing. */
export const sameAsNow = (now, v) =>
  Object.keys(restoreFields(now, v)).length === 1;

// How a changed key reads in a version's title.
const WORDS = {
  text: 'the text',
  body: 'the text',
  doc: 'the text',
  prompt: 'the prompt',
  note: 'the note',
  name: 'the name',
  title: 'the title',
  model: 'the model',
  settings: 'the settings',
  ar: 'the shape',
  aspect: 'the shape',
  cols: 'the columns',
  columns: 'the columns',
  cards: 'the cards',
  tasks: 'the tasks',
  events: 'the events',
  items: 'the items',
  rows: 'the rows',
  cells: 'the cells',
  timeline: 'the timeline',
  layers: 'the layers',
  assetId: 'the file',
  src: 'the source',
  url: 'the link',
  pick: 'the version shown',
  color: 'the colour',
  icon: 'the icon',
  pages: 'the pages',
  files: 'the files',
  slides: 'the slides',
  format: 'the format',
  medium: 'the kind',
};
// A Prompt node's text is its prompt.
const word = (k, c) =>
  k === 'text' && c?.type === 'note' ? 'the prompt' : WORDS[k] || null;
const list = (xs) =>
  xs.length <= 1
    ? xs.join('')
    : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

/** A version's title and its icon: what happened. `at` is how a time
    reads (for what a restore brought back), `versions` the node's
    versions (to find it). */
export function describe(v, { versions = [], at = versionWhen } = {}) {
  switch (v.kind) {
    case 'create':
      return { title: 'Added', icon: 'plus' };
    case 'start':
      return { title: 'Earlier version', icon: 'history' };
    case 'run':
      return { title: 'Generated', icon: 'spark' };
    case 'restore': {
      const from = versions.find((x) => x.id === v.restored_from);
      return {
        title: from
          ? `Restored the version from ${at(from.saved_at)}`
          : 'Restored a version',
        icon: 'history',
      };
    }
    default: {
      // A document's size goes with its text.
      // (And a video edit's notes on a save go with its timeline.)
      const ks = (v.changed || []).filter(
        (k) =>
          !QUIET.has(k) &&
          k !== 'clash' &&
          k !== 'live' &&
          !(k === 'size' && v.changed.includes('text')),
      );
      if (ks.length === 1 && ks[0] === 'name')
        return { title: 'Renamed', icon: 'pencil' };
      if (ks.length === 1 && ks[0] === 'visibility')
        return {
          title:
            v.content?.visibility === 'private'
              ? 'Made private'
              : 'Made public',
          icon: v.content?.visibility === 'private' ? 'lock' : 'globe',
        };
      if (ks.length === 1 && ks[0] === 'pick')
        return { title: 'Picked a version to show', icon: 'layers' };
      if (ks.length === 1 && ks[0] === 'assetId')
        return { title: 'Replaced the file', icon: 'image' };
      const named = [
        ...new Set(ks.map((k) => word(k, v.content)).filter(Boolean)),
      ];
      if (
        named.length &&
        named.length <= 3 &&
        named.length === new Set(ks.map((k) => word(k, v.content) || k)).size
      )
        return { title: 'Changed ' + list(named), icon: 'pencil' };
      return { title: 'Edited', icon: 'pencil' };
    }
  }
}

/** Who made a version or a stamp: { id, agent } of a person or an agent.
    `person(id)` gives { name, photo, color } for a user id. */
export function whoOf(id, agent, person) {
  if (!id)
    return {
      id: null,
      agent: !!agent,
      name: agent ? 'Fil agent' : 'Someone',
      photo: null,
      color: 'var(--t3)',
    };
  const p = person(id) || {};
  return {
    id,
    agent: !!agent,
    name: p.name || 'Someone',
    photo: p.photo || null,
    color: p.color,
    by: agent ? `${p.name || 'Someone'}’s agent` : p.name || 'Someone',
  };
}

/** What a node's own line says about who made it and who changed it, or
    null when nobody's known: { made: who, edited: who | null, at: when the
    newest of the two was }. */
export function stampOf(row, person) {
  if (!row) return null;
  const made =
    row.created_by || row.created_by_agent
      ? whoOf(row.created_by, row.created_by_agent, person)
      : null;
  const edited =
    row.edited_at && (row.edited_by || row.edited_by_agent)
      ? whoOf(row.edited_by, row.edited_by_agent, person)
      : null;
  if (!made && !edited) return null;
  return {
    made,
    edited,
    madeAt: row.created_at || null,
    editedAt: edited ? row.edited_at : null,
  };
}
