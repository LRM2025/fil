import { createHash } from 'node:crypto';
import { take, allItems, uuid } from './jobs.js';
import { withAuthor, editedFor } from './itemAuthors.js';
import { QUIET, KEPT, restoreFields } from '../src/backend/nodeHistory.js';
import { jobsOf } from '../src/backend/nodeRuns.js';
import { undoable } from '../src/data/turnUndo.js';

/* A turn of Claude's with Fil's tools, rewound, as Claude Code rewinds what
   a prompt changed. Undo under a reply that changed a canvas puts every node it changed back
   as it was before the turn, takes the nodes it added off the canvas with
   their links, into the Trash as the canvas's own delete does, removes the
   links it added, brings back what it removed, and moves a canvas it made,
   once nothing else is on it, to the Trash. Runs it started aren't
   cancelled: the nodes they're on stay as they are, with what they make.
   Only what's as Claude left it goes back: a node someone changed since
   stays as it is, and the undo says which.

   What a turn writes is recorded as it writes it (turnRecorder, fed by the
   tools' writers in mcpTools.js through ctx.wrote): each item's content
   before its first change and after its last. The reply keeps what changed
   (plan.agent.undo): the keys a node's change touched with their earlier values, and a
   signature of each item as the turn left it, to know it's still so. The
   node's Version history folds an agent's edits a few minutes apart into
   one version (canvas_item_versions), so the version from
   before a turn isn't always kept there; a value too long to keep on the
   reply is brought back from the history instead, while the version saved
   just before the turn began still holds what the node held then. Each
   node put back is saved as a restore, so its history says so.

   chatAgent.js uses it (chatUndo), and chat.js (chatAgain). */

// Where a node sits and how big it is: put back only where nobody has
// moved it since.
const LAYOUT = new Set(['x', 'y', 'w', 'h', 'z']);
// Bookkeeping that isn't what a node holds: left as it is.
const SHARING = new Set(['visibility', 'visibilityAt']);
// What a turn's record keeps at most: its items, the characters of one
// item's earlier values (a node holds under 16 KB, so any one fits), and of
// all of them; past that, the Version history has them.
const ITEMS_MOST = 400;
const VALUE_MOST = 16384;
const VALUES_MOST = 96000;

/** `v` as JSON with every object's keys in order, so the same content reads
    the same however it was written (the database orders a jsonb's keys its
    own way). */
const stable = (v) =>
  v === undefined
    ? undefined
    : JSON.stringify(v, (_, x) =>
        x && typeof x === 'object' && !Array.isArray(x)
          ? Object.fromEntries(
              Object.keys(x)
                .sort()
                .map((k) => [k, x[k]]),
            )
          : x,
      );
const same = (a, b) => stable(a ?? null) === stable(b ?? null);

/** Node content `c`'s signature: what it holds (not where it is, nor its
    runs' bookkeeping, nor its sharing), to tell whether it's still as a
    turn left it. */
export function sigOf(c) {
  const held = {};
  for (const [k, v] of Object.entries(c || {}))
    if (!QUIET.has(k) && !SHARING.has(k) && v !== undefined) held[k] = v;
  return createHash('sha1').update(stable(held)).digest('hex').slice(0, 12);
}

/** What changed from content `before` to `after` that an undo puts back:
    `was`, the earlier values of keys that changed; `gone`, the keys that
    were added; `left`, where it was left for the keys of its place and
    size that changed. Its runs and sharing aren't put back (as a restore
    from the Version history keeps them: nodeHistory.js KEPT), nor the
    bookkeeping of its runs and checks. */
function diffOf(before = {}, after = {}) {
  const was = {};
  const gone = [];
  const left = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (KEPT.has(k) || SHARING.has(k) || (QUIET.has(k) && !LAYOUT.has(k)))
      continue;
    if (same(before[k], after[k])) continue;
    if (before[k] !== undefined) was[k] = before[k];
    else gone.push(k);
    if (LAYOUT.has(k)) left[k] = after[k] ?? null;
  }
  return {
    parts: {
      ...(Object.keys(was).length ? { was } : {}),
      ...(gone.length ? { gone } : {}),
      ...(Object.keys(left).length ? { left } : {}),
    },
    size: Object.keys(was).length + gone.length,
  };
}

/** What one turn writes to canvases, as it writes it. `wrote(e)` takes each
    write (mcpTools.js): `{ canvas, id, content, made: true }` for an item
    added, `{ canvas, id, before, content, deleted }` for one changed or
    removed, `{ canvasMade }` for a canvas made. `mark()` and `step(mark)`
    give what a step wrote since its mark: the nodes it made and changed.
    `kept(ran)` is the turn's record for its reply, or null when it wrote
    nothing (`ran`: the runs it started, by job id). */
export function turnRecorder(since = new Date().toISOString()) {
  const seen = new Map();
  const canvases = [];
  const log = [];
  let cut = false;
  return {
    since,
    wrote(e) {
      if (e?.canvasMade) {
        if (uuid(e.canvasMade) && !canvases.includes(e.canvasMade))
          canvases.push(e.canvasMade);
        return;
      }
      // (A canvas's log of what an agent did is the log's, not the turn's.)
      if (!e || !uuid(e.id) || e.content?.agentLog || e.before?.agentLog)
        return;
      let s = seen.get(e.id);
      if (!s) {
        if (seen.size >= ITEMS_MOST) {
          cut = true;
          return;
        }
        s = {
          id: e.id,
          canvas: e.canvas,
          made: !!e.made,
          before: e.made ? null : e.before || {},
          edge: (e.content || e.before)?.type === 'edge',
        };
        seen.set(e.id, s);
      }
      s.after = e.content;
      s.deleted = !!e.deleted;
      log.push({ id: e.id, made: !!e.made, edge: s.edge });
    },
    mark: () => log.length,
    step(from = 0) {
      const made = [];
      const changed = [];
      for (const e of log.slice(from)) {
        if (e.edge) continue;
        if (e.made) made.includes(e.id) || made.push(e.id);
        else if (!made.includes(e.id) && !changed.includes(e.id))
          changed.push(e.id);
      }
      return { made: made.slice(0, 12), changed: changed.slice(0, 12) };
    },
    kept(ran = []) {
      const runs = new Set(ran);
      const home = seen.values().next().value?.canvas || canvases[0] || null;
      const items = [];
      let room = VALUES_MOST;
      for (const s of seen.values()) {
        const on = s.canvas && s.canvas !== home ? { canvas: s.canvas } : {};
        // A run it started is on it: it stays, with what the run makes.
        const r = jobsOf(s.after).some((j) => runs.has(j)) ? { ran: true } : {};
        if (s.made) {
          if (!s.deleted)
            items.push({
              id: s.id,
              ...on,
              made: true,
              ...(s.edge ? { edge: true } : {}),
              ...r,
              sig: sigOf(s.after),
            });
          continue;
        }
        const d = diffOf(s.before, s.after);
        if (!s.deleted && !d.size) continue;
        const item = {
          id: s.id,
          ...on,
          ...(s.edge ? { edge: true } : {}),
          ...(s.deleted ? { removed: true } : {}),
          ...r,
          sig: sigOf(s.after),
        };
        const size = d.size ? JSON.stringify(d.parts).length : 0;
        if (size <= VALUE_MOST && size <= room) {
          room -= size;
          Object.assign(item, d.parts);
        } else item.big = sigOf(s.before);
        items.push(item);
      }
      if (!items.length && !canvases.length) return null;
      return {
        since,
        canvas: home,
        items,
        ...(canvases.length ? { canvases } : {}),
        ...(cut ? { cut: true } : {}),
      };
    },
  };
}

/** Turn record `u` with what record `more` adds (what came after it: its
    Run pressed): the items it has no record of yet. One undone already
    stays as it is. */
export function joinRecords(u, more) {
  if (!more) return u;
  if (!u) return more;
  if (!undoable(u)) return u;
  const had = new Set(u.items.map((i) => i.id));
  const added = more.items
    .filter((i) => !had.has(i.id))
    .map(({ canvas = more.canvas, ...i }) =>
      canvas === u.canvas ? i : { ...i, canvas },
    );
  const canvases = [
    ...new Set([...(u.canvases || []), ...(more.canvases || [])]),
  ];
  return {
    ...u,
    items: [...u.items, ...added],
    ...(canvases.length ? { canvases } : {}),
  };
}

/** Content `now` with what item `i` recorded put back: the earlier values,
    the added keys taken out, and its place and size only where it's still
    where the turn left it. */
function putBack(now, i) {
  const out = { ...now };
  const moved = (k) => LAYOUT.has(k) && !same(now[k], i.left?.[k]);
  for (const [k, v] of Object.entries(i.was || {})) if (!moved(k)) out[k] = v;
  for (const k of i.gone || []) if (!moved(k)) delete out[k];
  return out;
}

/** Row `row` as it was before the turn that began at `since`, from its
    Version history: the version saved just before then, while it holds
    what the node held when the turn first changed it (`sig`); else null. */
async function fromHistory(admin, row, sig, since) {
  const [v] = take(
    await admin
      .from('canvas_item_versions')
      .select('id,content')
      .eq('item_id', row.id)
      .lt('saved_at', since)
      .order('seq', { ascending: false })
      .limit(1),
  );
  if (!v || sigOf(v.content) !== sig) return null;
  return { ...row.content, ...restoreFields(row.content, v) };
}

const nameOf = (c) =>
  String(c?.name || c?.title || '').slice(0, 80) || 'A node';

/** Undoes turn record `u` as `user`, the person who asked, on canvases
    they may still edit.
    `runs`: nodes runs were started on from the reply since (its Run),
    which stay. Resolves to what it did: { back, removed, links, canvases,
    kept: [{ id, name, why }] }, why being 'changed' (someone changed it
    since), 'run' (a run is on it), 'gone' (it's off the canvas), 'lost'
    (what it was isn't kept any more), 'trash' or 'access' (its canvas is
    in the Trash, or theirs to change no more). */
export async function undoTurn(admin, { u, user, runs = [] }) {
  const items = u?.items || [];
  const ran = new Set(runs);
  const at = () => new Date().toISOString();
  const on = (i) => i.canvas || u.canvas;
  const out = { back: 0, removed: 0, links: 0, canvases: 0, kept: [] };
  const boards = [
    ...new Set([...items.map(on), ...(u?.canvases || [])]),
  ].filter(uuid);
  if (!boards.length) return out;
  const canvases = new Map(
    take(
      await admin
        .from('canvases')
        .select('id,workspace_id,deleted_at')
        .in('id', boards),
    ).map((c) => [c.id, c]),
  );
  const spaces = [
    ...new Set([...canvases.values()].map((c) => c.workspace_id)),
  ];
  const roles = new Map(
    take(
      await admin
        .from('memberships')
        .select('workspace_id,role')
        .eq('user_id', user.id)
        .in('workspace_id', spaces),
    ).map((m) => [m.workspace_id, m.role]),
  );
  /** Why canvas `id` can't be changed by them now, or ''. */
  const barred = (id) => {
    const c = canvases.get(id);
    if (!c) return 'gone';
    if (c.deleted_at) return 'trash';
    return ['owner', 'editor'].includes(roles.get(c.workspace_id))
      ? ''
      : 'access';
  };
  const rows = new Map();
  const ids = items.map((i) => i.id);
  for (let k = 0; k < ids.length; k += 200)
    for (const r of take(
      await admin
        .from('canvas_items')
        .select('id,canvas_id,content,deleted,version')
        .in('id', ids.slice(k, k + 200)),
    ))
      rows.set(r.id, r);
  const keep = (i, why, row) => {
    if (!i.edge) out.kept.push({ id: i.id, name: nameOf(row?.content), why });
  };
  /** Row `row` saved with `content`, deleted or not, on the version it
    was read at: whether it was (it changed meanwhile, else). */
  const save = async (row, content, deleted) =>
    take(
      await withAuthor((named) =>
        admin
          .from('canvas_items')
          .update({
            content: deleted ? content : { _restore: 'undo', ...content },
            deleted,
            version: row.version + 1,
            updated_at: at(),
            ...(deleted ? {} : editedFor(user.id, named)),
          })
          .eq('id', row.id)
          .eq('version', row.version)
          .select('id'),
      ),
    ).length > 0;

  // The links it added, then the nodes it added, with any link to them, as
  // the canvas's delete takes them: to the Trash, their files with them.
  const madeNodes = [];
  for (const i of items.filter((x) => x.made)) {
    const row = rows.get(i.id);
    if (!row || row.deleted) continue;
    const why = barred(row.canvas_id);
    if (why) {
      keep(i, why, row);
      continue;
    }
    if (i.edge) {
      if (await save(row, row.content, true)) out.links++;
      continue;
    }
    if (i.ran || ran.has(i.id)) keep(i, 'run', row);
    else if (sigOf(row.content) !== i.sig) keep(i, 'changed', row);
    else madeNodes.push(row);
  }
  const byCanvas = new Map();
  for (const row of madeNodes)
    byCanvas.set(row.canvas_id, [...(byCanvas.get(row.canvas_id) || []), row]);
  for (const [canvas, list] of byCanvas) {
    const going = new Set(list.map((r) => r.id));
    const links = await allItems(() =>
      admin
        .from('canvas_items')
        .select('id,content,version')
        .eq('canvas_id', canvas)
        .eq('deleted', false)
        .eq('content->>type', 'edge'),
    );
    for (const l of links)
      if (
        (going.has(l.content?.from) || going.has(l.content?.to)) &&
        (await save(l, l.content, true))
      )
        out.links++;
    for (const row of list) {
      if (await save(row, row.content, true)) out.removed++;
      else keep({ id: row.id }, 'changed', row);
    }
  }

  // What it changed, put back, and what it removed, brought back: nodes
  // before the links between them.
  for (const i of items
    .filter((x) => !x.made)
    .sort((a, b) => !!a.edge - !!b.edge)) {
    const row = rows.get(i.id);
    if (!row) {
      keep(i, 'gone', null);
      continue;
    }
    const why = barred(row.canvas_id);
    if (why) {
      keep(i, why, row);
      continue;
    }
    if (i.removed) {
      // (Brought back from the Trash since: as it is.)
      if (!row.deleted) continue;
    } else if (row.deleted) {
      keep(i, 'gone', row);
      continue;
    } else if (i.ran || ran.has(i.id)) {
      keep(i, 'run', row);
      continue;
    }
    if (sigOf(row.content) !== i.sig) {
      keep(i, 'changed', row);
      continue;
    }
    const content = i.big
      ? await fromHistory(admin, row, i.big, u.since)
      : putBack(row.content, i);
    if (!content) keep(i, 'lost', row);
    else if (await save(row, content, false)) {
      if (i.edge) out.links++;
      else out.back++;
    } else keep(i, 'changed', row);
  }

  // A canvas it made, to the Trash, once nothing's left on it but its log.
  for (const id of u?.canvases || []) {
    if (barred(id)) continue;
    const left = await allItems(() =>
      admin
        .from('canvas_items')
        .select('id,content')
        .eq('canvas_id', id)
        .eq('deleted', false),
    );
    if (left.some((r) => !r.content?.agentLog)) continue;
    const { error } = await admin.rpc('trash_canvas', {
      board: id,
      u: user.id,
      trash: true,
    });
    if (!error) out.canvases++;
  }
  return out;
}
