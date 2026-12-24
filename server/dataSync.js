import { fetchLink, linkUrl } from './fetchLink.js';
import { take, uuid } from './jobs.js';
import * as G from './canvasGraph.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { readCanvas } from './canvasRead.js';
import { saveFile, keepInStep, fileProblem } from './mcpTools.js';
import {
  readData,
  writeData,
  dataKind,
  isDataAsset,
} from '../src/backend/siteData.js';
import {
  sourceOf,
  sourceName,
  readSource,
  syncCollection,
  syncSummary,
  sourcesOf,
  withSource,
  SOURCE_MAX,
  SHEET_PRIVATE,
  EVERY,
} from '../src/backend/dataSources.js';

/* A list of a site's data kept in step with a link (src/backend/
   dataSources.js: a Google Sheet, a CSV or a JSON file), on the server:
   the link read through fetchLink (public hosts only, every redirect
   checked again, 3 MB and 10 seconds at most), its rows brought into the
   list, and a new version of the data saved only when something changed,
   its pages brought up to it as a person's save does (mcpTools.js
   saveFile, keepInStep).

   The studio asks (POST /api/studio, action "dataSource"):
   read     { url, path }            the link's rows, for the mapping and
                                     the preview of the first import
   status   {}                       each list's sync: how often, the last
                                     good one, the last failure
   sync     { collection, sure }     Sync now (`sure`: even when most of a
                                     long list would go)
   schedule { collection, every }    every 'hour', 'day', or null (only
                                     Sync now); `forget` takes its row away

   The automatic syncs live in public.site_data_syncs (a row a list, the
   service role alone); runDataSyncs runs the ones whose time has come, as
   the person who turned them on. A source that's empty, broken, too big or
   a web page is refused and never changes the data: the failure is kept
   beside the last good sync. Without that table Sync now works, and the
   automatic sync says it waits. */

const TABLE = 'site_data_syncs';
const TIMEOUT = 10000;
const COLUMNS =
  'canvas_id,node_id,collection,workspace_id,user_id,every,due_at,last_ok_at,last_tried_at,last_error,fails';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
const refuse = (message, status = 400, extra = {}) =>
  Object.assign(new Error(message), { plain: true, status, extra });
// A list that isn't linked any more (or isn't there): its row goes.
const gone = (message) => Object.assign(refuse(message, 409), { gone: true });
const missingTable = (e) =>
  ['42P01', 'PGRST205'].includes(e?.code) ||
  /relation .* does not exist|could not find the table/i.test(e?.message || '');
const iso = (ms) => new Date(ms).toISOString();
const collectionOf = (v) =>
  typeof v === 'string' && v.length <= 100 && /^[^$\s]/.test(v) ? v : null;

/** The rows link `src` ({ url, kind, path }) holds now (readSource's),
    read on the server. A private address is refused before anything is
    asked (and at each redirect, by fetchLink). Throws a plain message. */
export async function readLink(src, { read = fetchLink, path } = {}) {
  const s = sourceOf(src.url);
  try {
    linkUrl(s.read);
  } catch (e) {
    throw refuse(e.message);
  }
  let got;
  try {
    got = await read(s.read, { max: SOURCE_MAX, timeout: TIMEOUT });
  } catch (e) {
    const m = e?.safe ? e.message : 'That link couldn’t be reached.';
    if (/ is over /.test(m))
      throw refuse(
        `That file is over ${SOURCE_MAX / 1048576} MB, more than Fil keeps in step.`,
      );
    // A sheet that isn't shared asks for a sign-in.
    if (s.kind === 'sheet' && /sign-in|\((401|403)\)/.test(m))
      throw refuse(SHEET_PRIVATE);
    throw refuse(m);
  }
  let text;
  try {
    text = new TextDecoder(got.charset || 'utf-8').decode(got.body);
  } catch {
    text = new TextDecoder('utf-8').decode(got.body);
  }
  return readSource(text, {
    kind: s.kind,
    type: got.type || '',
    path: path !== undefined ? path : src.path,
  });
}

/** Collection `collection` of data node `nodeId` on `canvas` synced with
    its link, as `user`.
    Returns { changed, added, updated, removed, same, moved, skipped,
    unused, at } and, when it changed, { asset, pages }; { ask } instead when most of a long list would go and
    it isn't `sure` (refused when `auto`). Throws a plain message (`gone`
    when the list isn't linked any more). */
export async function syncNode(
  admin,
  {
    canvas,
    nodeId,
    collection,
    user,
    read = fetchLink,
    sure = false,
    auto = false,
    now = Date.now(),
  },
) {
  const { g, lib } = await readCanvas(admin, canvas);
  const n = g.byId.get(nodeId);
  const f = n && G.infoOf(n, lib).file;
  if (!f || !isDataAsset(f))
    throw gone('That data isn’t on this canvas any more.');
  if ((dataKind(f.mime_type) || 'json') !== 'json')
    throw gone('Only JSON data is kept in step with a link.');
  const text = await take(
    await admin.storage.from('library').download(f.storage_path),
  ).text();
  let data;
  try {
    data = readData(text, 'json', f.name);
  } catch (e) {
    throw refuse(e?.plain ? e.message : 'This data can’t be read.');
  }
  const src = sourcesOf(data)[collection];
  if (!src) throw gone('That list isn’t kept in step with a link any more.');
  const table = await readLink(src, { read });
  const out = syncCollection(data, collection, table, src);
  const counts = {
    at: iso(now),
    added: out.added.length,
    updated: out.updated.length,
    removed: out.removed.length,
    same: out.same,
    moved: out.moved,
    skipped: out.skipped,
    unused: out.unused,
    names: {
      added: out.added.slice(0, 5),
      updated: out.updated.slice(0, 5),
      removed: out.removed.slice(0, 5),
    },
  };
  // A source that lost most of a long list is more likely broken than
  // emptied on purpose: asked first, never done by itself.
  if (out.drastic && !sure) {
    const of = data.collections.find((c) => c.key === collection).items.length;
    if (auto)
      throw refuse(
        `The source lost most of its rows (${out.removed.length} of ${of} entries would go), so nothing was changed. Sync now to bring it in.`,
      );
    return {
      ask: { removed: out.removed.length, of, names: out.removed.slice(0, 5) },
      ...counts,
      changed: false,
    };
  }
  if (!out.changed) return { changed: false, ...counts };
  const next = withSource(out.data, collection, {
    ...src,
    map: { ...src.map, ...out.map },
    syncedAt: iso(now),
  });
  const nextText = writeData(next);
  const why = fileProblem('data', nextText, f);
  if (why) throw refuse(why);
  const ctx = { admin, user };
  const where = {
    id: canvas.id,
    workspace_id: canvas.workspace_id,
    name: canvas.name,
  };
  const saved = await saveFile(ctx, where, n, f, nextText, {
    note: `Synced from ${sourceName(src)}: ${syncSummary(out)}`,
  });
  const pages = await keepInStep(ctx, where, g, lib, n, nextText);
  return { changed: true, asset: saved.asset.id, pages, ...counts };
}

/* ---------- each list's sync, kept ---------- */

/** List `k` ({ canvas, node, collection, workspace })'s row changed by
    `patch` (made when there's none): false without the table. */
async function keep(admin, k, patch) {
  const at = { ...patch, updated_at: new Date().toISOString() };
  try {
    const rows = take(
      await admin
        .from(TABLE)
        .update(at)
        .eq('canvas_id', k.canvas)
        .eq('node_id', k.node)
        .eq('collection', k.collection)
        .select('canvas_id'),
    );
    if (!rows?.length) {
      const { error } = await admin.from(TABLE).insert({
        canvas_id: k.canvas,
        node_id: k.node,
        collection: k.collection,
        workspace_id: k.workspace,
        ...at,
      });
      // (Made by another request a moment ago: it has its own.)
      if (error && error.code !== '23505') throw error;
    }
    return true;
  } catch (e) {
    if (missingTable(e)) return false;
    throw e;
  }
}
/** Node `k`'s lists' rows: { [collection]: row }, or null without
    the table. */
async function rowsOf(admin, k) {
  try {
    const rows = take(
      await admin
        .from(TABLE)
        .select(COLUMNS)
        .eq('canvas_id', k.canvas)
        .eq('node_id', k.node),
    );
    return Object.fromEntries((rows || []).map((r) => [r.collection, r]));
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}
// A row as the studio shows it.
const shown = (r) => ({
  every: r.every || null,
  dueAt: r.due_at || null,
  lastOk: r.last_ok_at || null,
  lastTried: r.last_tried_at || null,
  error: r.last_error || null,
  fails: r.fails || 0,
});

/** The studio's request (see the top): a Response. `read` is fetchLink
    (a stand-in in tests). */
export async function handleDataSource(
  body,
  { admin, scoped = admin, user, read = fetchLink, now = Date.now() },
) {
  try {
    if (!uuid(body.workspaceId) || !uuid(body.canvasId) || !uuid(body.node))
      throw refuse('Invalid data.');
    const op = body.op;
    if (!['read', 'status', 'sync', 'schedule'].includes(op))
      throw refuse('Unknown action.');
    const edit = op !== 'status';
    const access = await accessIn(scoped, admin, user, body.workspaceId);
    if (!access.role)
      throw refuse('You don’t have access to this canvas.', 403);
    if (edit && !canEdit(access.role))
      throw refuse(
        'Editor access is required to keep data in step with a link.',
        403,
      );
    const canvas = take(
      await admin
        .from('canvases')
        .select('id,workspace_id,name,deleted_at')
        .eq('id', body.canvasId)
        .maybeSingle(),
    );
    if (!canvas || canvas.workspace_id !== body.workspaceId)
      throw refuse('That canvas isn’t here any more.', 404);
    if (edit && canvas.deleted_at)
      throw refuse('This canvas is in the Trash. Restore it first.');
    const k = {
      canvas: canvas.id,
      node: body.node,
      workspace: canvas.workspace_id,
    };

    // A link's rows, for the mapping and the preview: nothing is kept.
    if (op === 'read') {
      const s = sourceOf(body.url);
      const table = await readLink(
        { url: s.url, kind: s.kind },
        { read, path: typeof body.path === 'string' ? body.path : null },
      );
      return json({
        source: {
          url: s.url,
          kind: table.kind === 'json' ? 'json' : s.kind || 'csv',
          ...(table.path != null ? { path: table.path } : {}),
        },
        ...table,
      });
    }
    if (op === 'status') {
      const rows = await rowsOf(admin, k);
      if (!rows) return json({ syncs: {}, pending: true });
      return json({
        syncs: Object.fromEntries(
          Object.entries(rows).map(([c, r]) => [c, shown(r)]),
        ),
      });
    }
    const collection = collectionOf(body.collection);
    if (!collection) throw refuse('Choose a list.');
    const key = { ...k, collection };

    if (op === 'schedule') {
      const every = body.every == null ? null : body.every;
      if (every !== null && !EVERY[every])
        throw refuse('Sync every hour, every day, or only when you ask.');
      if (body.forget === true) {
        try {
          take(
            await admin
              .from(TABLE)
              .delete()
              .eq('canvas_id', k.canvas)
              .eq('node_id', k.node)
              .eq('collection', collection),
          );
        } catch (e) {
          if (!missingTable(e)) throw e;
        }
        return json({ sync: null });
      }
      // The automatic syncs save as whoever turned them on.
      const ok = await keep(admin, key, {
        every,
        due_at: every ? iso(now + EVERY[every]) : null,
        ...(every ? { user_id: user.id } : {}),
      });
      if (!ok) return json({ sync: null, pending: true });
      const rows = await rowsOf(admin, k);
      return json({
        sync: rows?.[collection] ? shown(rows[collection]) : null,
      });
    }

    // Sync now, as the caller.
    const had = (await rowsOf(admin, k))?.[collection] || null;
    try {
      const out = await syncNode(admin, {
        canvas,
        nodeId: body.node,
        collection,
        user,
        read,
        sure: body.sure === true,
        now,
      });
      if (!out.ask)
        await keep(admin, key, {
          last_ok_at: out.at,
          last_tried_at: out.at,
          last_error: null,
          fails: 0,
        });
      const rows = await rowsOf(admin, k);
      return json({
        ...out,
        sync: rows?.[collection] ? shown(rows[collection]) : null,
        ...(rows ? {} : { pending: true }),
      });
    } catch (e) {
      if (!e.plain) throw e;
      if (e.gone) return json({ error: e.message, gone: true }, 409);
      await keep(admin, key, {
        last_tried_at: iso(now),
        last_error: e.message.slice(0, 500),
        fails: (had?.fails || 0) + 1,
      });
      return json({ error: e.message, lastOk: had?.last_ok_at || null }, 422);
    }
  } catch (e) {
    if (e?.plain)
      return json({ error: e.message, ...e.extra }, e.status || 400);
    console.error('Data sync failed', body?.op, e?.message || e);
    return json({ error: 'That didn’t work. Try again.' }, 500);
  }
}

/** The lists whose automatic sync's time has come, synced: at most
    `limit`, each taken first (its next time written) so no other run
    takes it too. Returns { due, synced, changed, failed } ({ pending } without the
    table). */
export async function runDataSyncs(
  admin,
  { read = fetchLink, limit = 2, now = Date.now() } = {},
) {
  let rows;
  try {
    rows =
      take(
        await admin
          .from(TABLE)
          .select(COLUMNS)
          .lte('due_at', iso(now))
          .order('due_at', { ascending: true })
          .limit(limit),
      ) || [];
  } catch (e) {
    if (missingTable(e))
      return { due: 0, synced: 0, changed: 0, failed: 0, pending: true };
    throw e;
  }
  let synced = 0,
    changed = 0,
    failed = 0;
  for (const r of rows) {
    const key = {
      canvas: r.canvas_id,
      node: r.node_id,
      collection: r.collection,
      workspace: r.workspace_id,
    };
    const pk = (q) =>
      q
        .eq('canvas_id', r.canvas_id)
        .eq('node_id', r.node_id)
        .eq('collection', r.collection);
    // Taken: a run that took it first leaves none to take.
    const { data: got, error } = await pk(
      admin.from(TABLE).update({
        due_at: iso(now + (EVERY[r.every] || EVERY.day)),
        last_tried_at: iso(now),
      }),
    )
      .eq('due_at', r.due_at)
      .select('canvas_id');
    if (error || !got?.length) continue;
    try {
      const canvas = take(
        await admin
          .from('canvases')
          .select('id,workspace_id,name,deleted_at')
          .eq('id', r.canvas_id)
          .maybeSingle(),
      );
      // In the Trash it waits; gone, its row goes with it.
      if (!canvas) throw gone('That canvas isn’t here any more.');
      if (canvas.deleted_at) continue;
      const access = uuid(r.user_id)
        ? await accessIn(admin, admin, { id: r.user_id }, canvas.workspace_id)
        : { role: null };
      if (!canEdit(access.role)) {
        await keep(admin, key, {
          every: null,
          due_at: null,
          last_error:
            'The automatic sync stopped: whoever turned it on can’t edit this canvas any more. Turn it on again.',
        });
        failed++;
        continue;
      }
      const out = await syncNode(admin, {
        canvas,
        nodeId: r.node_id,
        collection: r.collection,
        user: { id: r.user_id },
        read,
        auto: true,
        now,
      });
      synced++;
      if (out.changed) changed++;
      await keep(admin, key, {
        last_ok_at: iso(now),
        last_error: null,
        fails: 0,
      });
    } catch (e) {
      if (e?.gone) {
        await pk(admin.from(TABLE).delete());
        continue;
      }
      failed++;
      if (!e?.plain)
        console.warn('A data sync failed', r.canvas_id, r.node_id, e?.message);
      await keep(admin, key, {
        last_error: (e?.plain
          ? e.message
          : 'The sync didn’t work. It’s tried again at the next one.'
        ).slice(0, 500),
        fails: (r.fails || 0) + 1,
      });
    }
  }
  return { due: rows.length, synced, changed, failed };
}
