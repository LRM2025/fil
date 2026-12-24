/* A canvas's History, the left panel's tab (CanvasHistory.jsx): what was done
   on it, newest first, read as a chat: "You created [Launch plan]", "Claude
   Code changed [Hook cover]". It comes from its items' versions
   (canvas_item_versions: who added a node, changed it, generated from it,
   brought a version back). Things a few minutes apart are one message, as in a
   chat, the same thing done to several nodes one clause naming them all. */

import { SHEET } from './canvasPages.js';
import { QUIET } from './nodeHistory.js';

/** The versions read at a time, newest first. */
export const PAGE = 80;
/** What a line needs from a version: never what the node held (a long
    document's text would come with it), only its kind and name. */
export const VERSION_COLS =
  'id,seq,item_id,kind,edited_by,edited_by_agent,changed,saved_at,restored_from,type:content->>type,name:content->>name,visibility:content->>visibility,home:content->>home';

// How a changed key reads in a line ("changed the prompt in").
const WORDS = {
  text: 'the text',
  body: 'the text',
  doc: 'the text',
  prompt: 'the prompt',
  note: 'the note',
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
  src: 'the source',
  url: 'the link',
  color: 'the colour',
  icon: 'the icon',
  pages: 'the pages',
  files: 'the files',
  slides: 'the slides',
  format: 'the format',
  medium: 'the kind',
  category: 'the category',
};
// A Prompt node's text is its prompt.
const word = (k, type) =>
  k === 'text' && type === 'note' ? 'the prompt' : WORDS[k] || null;
const list = (xs) =>
  xs.length <= 1
    ? xs.join('')
    : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

/**
 * What version `v` of an item says, as a line's words around the item's
 * chip: { pre, post }, or null when it says nothing worth a line (a node's
 * first version from before history was kept, a page moved in the list, a
 * save of nothing but bookkeeping). `type` is the item's content type now
 * (or the version's, once it's gone).
 */
export function wordsOf(v, type = v.type) {
  const sheet = type === SHEET;
  if (v.kind === 'start') return null;
  if (v.kind === 'create') {
    if (type === 'annotation') return { pre: 'annotated' };
    if (type === 'section') return { pre: 'added the section' };
    if (sheet) return { pre: 'added the page' };
    if (type === 'asset') return { pre: 'added' };
    return { pre: 'created' };
  }
  if (v.kind === 'run') return { pre: 'generated' };
  if (v.kind === 'restore') return { pre: 'restored an earlier version of' };
  // A document's size goes with its text.
  const ks = (v.changed || []).filter(
    (k) => !QUIET.has(k) && !(k === 'size' && v.changed.includes('text')),
  );
  if (!ks.length) return null;
  const only = ks.length === 1 && ks[0];
  if (only === 'name')
    return {
      pre: sheet
        ? 'renamed the page'
        : type === 'section'
          ? 'renamed the section'
          : 'renamed',
    };
  // A page's place in the list, or anything else about it, isn't news.
  if (sheet) return null;
  if (type === 'annotation') return { pre: 'edited a note on' };
  if (type === 'section') return { pre: 'changed the section' };
  if (only === 'visibility')
    return {
      pre: 'made',
      post: v.visibility === 'private' ? 'private' : 'public',
    };
  if (only === 'pick') return { pre: 'picked the version shown in' };
  if (only === 'assetId') return { pre: 'replaced the file in' };
  const named = [...new Set(ks.map((k) => word(k, type)).filter(Boolean))];
  if (
    named.length &&
    named.length <= 3 &&
    named.length === new Set(ks.map((k) => word(k, type) || k)).size
  )
    return { pre: `changed ${list(named)} in` };
  return { pre: 'edited' };
}

/**
 * The things done in versions `versions` (VERSION_COLS rows, any order), as
 * events: { id, at, who, agent, item, label, type, pre, post, quote?, ann? }.
 * `contentOf(id)` is an item's content now (undefined once it's gone): an
 * annotation's line names the node it's on and quotes what it says.
 */
export function versionEvents(versions, contentOf) {
  const out = [];
  for (const v of versions) {
    const c = contentOf(v.item_id);
    const live = c && !c._gone ? c : null;
    const type = live?.type ?? v.type ?? null;
    // An annotation gone is nothing to show: what it said went with it.
    if (type === 'annotation' && !live) continue;
    // Edges keep no versions; anything else the canvas doesn't draw has none
    // worth naming.
    if (type === 'edge') continue;
    // A canvas's first page, saved as its second is added: it was there.
    if (
      type === SHEET &&
      v.kind === 'create' &&
      (live?.home || String(v.home) === 'true')
    )
      continue;
    const w = wordsOf(v, type);
    if (!w) continue;
    const ev = {
      id: 'v:' + v.id,
      at: v.saved_at,
      who: v.edited_by || null,
      agent: !!v.edited_by_agent,
      item: v.item_id,
      label: (live?.name ?? v.name) || null,
      type,
      kind: v.kind === 'edit' && /^renamed/.test(w.pre) ? 'rename' : v.kind,
      pre: w.pre,
      post: w.post || '',
      gone: !live,
    };
    if (type === 'annotation') {
      ev.ann = v.item_id;
      ev.item = live.node || null;
      ev.quote = String(live.text || '').trim();
      // Not on a node: the line's own words say where.
      if (!ev.item)
        ev.pre = v.kind === 'create' ? 'added a note' : 'edited a note';
    }
    out.push(ev);
  }
  return out;
}

const newest = (a, b) =>
  a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1;

/**
 * What someone did in one stretch (`events`, in the order the message
 * tells them: newest first in History, as they were done in a chat) as the
 * clauses of one message: [{ id, at, pre, post, items, quote, thread, ann,
 * chat, gone }].
 * The same words for several items are one clause naming them all
 * (`items`: [{ id, label, gone, type }], each once, a node gone by its name
 * once); a comment, with its words, stands alone. A node they made reads
 * only as made, whatever else they did to it then: "created and generated"
 * when they ran it too.
 */
function clausesOf(events) {
  const made = new Map();
  for (const e of events)
    if (e.kind === 'create' && e.item && !e.quote) made.set(e.item, false);
  for (const e of events)
    if (e.kind === 'run' && made.has(e.item)) made.set(e.item, true);
  const out = [];
  for (const e of events) {
    const chip = { id: e.item, label: e.label, gone: e.gone, type: e.type };
    const clause = (pre) => ({
      id: e.id,
      at: e.at,
      pre,
      post: e.post,
      items: e.item || e.label ? [chip] : [],
      quote: e.quote || '',
      ann: e.ann || null,
      gone: e.gone,
    });
    if (e.quote || !e.item) {
      out.push(clause(e.pre));
      continue;
    }
    let pre = e.pre;
    if (made.has(e.item)) {
      if (e.kind !== 'create') continue;
      if (made.get(e.item)) pre += ' and generated';
    }
    const same = out.find(
      (c) => !c.quote && c.items.length && c.pre === pre && c.post === e.post,
    );
    if (!same) out.push(clause(pre));
    else if (
      !same.items.some(
        (x) =>
          x.id === e.item ||
          (e.gone && x.gone && x.label && x.label === e.label),
      )
    )
      same.items.push(chip);
  }
  return out;
}

/**
 * Events `events` as History shows them, newest first: by day (`dayOf(iso)`,
 * "Today"), then by person, someone's events less than `gap` apart one
 * message, as a chat's are: [{ day, groups: [{ id, who, agent, at, lines }] }],
 * `lines` its clauses (clausesOf).
 */
export function feedOf(events, dayOf, gap = 15 * 60e3) {
  const days = [];
  const runs = new Map();
  for (const e of [...events].sort(newest)) {
    const d = dayOf(e.at);
    let day = days.at(-1);
    if (!day || day.day !== d) days.push((day = { day: d, groups: [] }));
    let g = day.groups.at(-1);
    const run = g && runs.get(g);
    if (
      !g ||
      g.who !== e.who ||
      g.agent !== e.agent ||
      Date.parse(run.at(-1).at) - Date.parse(e.at) > gap
    ) {
      day.groups.push(
        (g = { id: e.id, who: e.who, agent: e.agent, at: e.at, lines: [] }),
      );
      runs.set(g, []);
    }
    runs.get(g).push(e);
  }
  for (const [g, run] of runs) g.lines = clausesOf(run);
  return days;
}
