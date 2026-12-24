/* A long video edit's clips (src/backend/video/edit.js keptEdit): too many
   for its node, they're kept in a file of the workspace's
   (`<workspace>/edits/<name>.json`), named by what's in them, and the node
   names that file. The studio saves and reads them through here (its
   `videoEdit` requests), agents' edit_video saves them, and every reader
   of a canvas (readCanvas) has them read onto the nodes it reads, so what
   reads an edit there finds its clips on it. A name always holds the same
   clips: undo, a duplicated node or a copied canvas name a file that's
   still there. Files no node names, untouched for a month, are let go now
   and then. */

import { take, allItems, uuid } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import * as E from '../src/backend/video/edit.js';
import { normQuiet } from '../src/backend/video/quiet.js';

const BUCKET = 'library';
const pathOf = (ws, file) => `${ws}/edits/${file}.json`;
// Kept a month at least, whether or not a node names them (undo on a canvas
// left open, a node in the Trash).
const KEEP_MS = 30 * 24 * 3600 * 1000;
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });

/** The clips in file `file` of workspace `ws`, or null. */
export async function readClips(admin, ws, file) {
  if (!uuid(ws) || !E.CLIPS_FILE.test(file || '')) return null;
  const { data, error } = await admin.storage
    .from(BUCKET)
    .download(pathOf(ws, file));
  if (error || !data) return null;
  try {
    return E.normClips(JSON.parse(await data.text()));
  } catch {
    return null;
  }
}

/** Keeps clips `clips` (as packed) in workspace `ws`: their file's name. */
export async function writeClips(admin, ws, clips) {
  const list = E.normClips(clips);
  if (!list || list.length !== clips.length)
    throw fail('These clips can’t be kept.');
  const body = JSON.stringify(list);
  if (body.length > E.MAX_BYTES)
    throw fail(
      'That’s more than one video edit holds. Remove some clips first.',
    );
  const file = E.clipsName(list);
  take(
    await admin.storage
      .from(BUCKET)
      // As text: the library bucket doesn't take application/json.
      .upload(pathOf(ws, file), body, {
        contentType: 'text/plain',
        upsert: true,
      }),
  );
  // Now and then, the files no one needs.
  if (Math.random() < 0.05) await tidyClips(admin, ws).catch(() => {});
  return file;
}

/** Lets go of workspace `ws`'s clip files that no node names (in the Trash
    too) and that haven't changed for a month. */
export async function tidyClips(admin, ws, now = Date.now()) {
  const { data } = await admin.storage.from(BUCKET).list(`${ws}/edits`, {
    limit: 1000,
    sortBy: { column: 'updated_at', order: 'asc' },
  });
  const old = (data || []).filter((f) => {
    const at = Date.parse(f.updated_at || f.created_at || '');
    return /\.json$/.test(f.name) && Number.isFinite(at) && now - at > KEEP_MS;
  });
  if (!old.length) return 0;
  const rows = await allItems(() =>
    admin
      .from('canvas_items')
      .select('content')
      .eq('workspace_id', ws)
      .eq('content->>type', 'movie'),
  );
  // (What a node names: its clips' file, and what its undo would put back.)
  const named = new Set(
    rows
      .flatMap((r) => [
        r.content?.timeline?.file,
        ...(Array.isArray(r.content?.undo)
          ? r.content.undo.map((u) => u?.file)
          : []),
      ])
      .filter(Boolean),
  );
  const gone = old.filter((f) => !named.has(f.name.replace(/\.json$/, '')));
  if (gone.length)
    await admin.storage
      .from(BUCKET)
      .remove(gone.map((f) => `${ws}/edits/${f.name}`));
  return gone.length;
}

/* An agent's undo (edit_video's undo): the edit as its node kept it before
   an edit_video change, in a file of its own (`<workspace>/edits/u….json`,
   named by what's in it), the node naming the last few (`undo`). A long
   edit's clips stay in their own file, which is kept as long. */
export const UNDO_FILE = /^u[a-z0-9]{8,16}$/;
/** Keeps node content `timeline` (as a video edit's node keeps it) of
    workspace `ws` for an undo: its file's name. */
export async function keepUndo(admin, ws, timeline) {
  if (!uuid(ws)) throw fail('No workspace to keep it in.');
  const body = JSON.stringify(timeline ?? null);
  if (body.length > E.MAX_BYTES) throw fail('Too big to keep for an undo.');
  const name = 'u' + E.clipsName([timeline ?? null]).slice(1);
  take(
    await admin.storage.from(BUCKET).upload(pathOf(ws, name), body, {
      contentType: 'text/plain',
      upsert: true,
    }),
  );
  return name;
}
/** Node content kept for an undo in file `name` of workspace `ws` (null for
    an edit that had none), or undefined when it can't be read. */
export async function readUndo(admin, ws, name) {
  if (!uuid(ws) || !UNDO_FILE.test(name || '')) return undefined;
  const { data, error } = await admin.storage
    .from(BUCKET)
    .download(pathOf(ws, name));
  if (error || !data) return undefined;
  try {
    return JSON.parse(await data.text());
  } catch {
    return undefined;
  }
}

/** Edit content `timeline` (as a node keeps it) of workspace `ws` with its
    clips on it, read from their file when they're in one: `{ timeline,
    missing }` (missing: the file couldn't be read). */
export async function withClipsOf(admin, ws, timeline) {
  const file = E.clipsFileOf(timeline);
  if (!file) return { timeline, missing: false };
  const clips = await readClips(admin, ws, file);
  if (!clips) return { timeline, missing: true };
  return { timeline: { ...timeline, clips }, missing: false };
}

/** Rows of workspace `ws` as read from canvas_items, each video edit's
    clips read onto its content (a copy: what's written back is the row as
    it is now, read again). */
export async function readEditClips(admin, ws, rows) {
  await Promise.all(
    rows.map(async (r) => {
      if (
        r.deleted ||
        r.content?.type !== 'movie' ||
        !E.clipsFileOf(r.content.timeline)
      )
        return;
      const { timeline, missing } = await withClipsOf(
        admin,
        ws,
        r.content.timeline,
      );
      if (!missing) r.content = { ...r.content, timeline };
    }),
  );
  return rows;
}

/** Edit `edit` as its node keeps it in workspace `ws`: its clips saved in
    their own file first when they don't fit on the node. */
export async function keepEdit(admin, ws, edit) {
  const kept = E.keptEdit(E.packEdit(edit));
  if (kept.file) {
    const file = await writeClips(admin, ws, kept.clips);
    if (file !== kept.file) return { ...kept.timeline, file };
  }
  return kept.timeline;
}

/* Where a file's sound is quiet (src/backend/video/quiet.js): measured by
   the editor as it reads the file's waveform, kept here by file
   (`<workspace>/quiet/<asset>.json`) for agents removing pauses
   (edit_video's pauses command), which can't decode sound here. The same
   file always measures the same, so a record is written once. */
const quietPath = (ws, asset) => `${ws}/quiet/${asset}.json`;
// Most files a save sends at once.
export const QUIET_FILES = 40;
/** The quiet records of files `assets` kept for workspace `ws`: asset →
    record, or null for a file with no sound (those not kept left out). */
export async function readQuiet(admin, ws, assets) {
  const out = {};
  if (!uuid(ws)) return out;
  await Promise.all(
    [...new Set(assets)].filter(uuid).map(async (id) => {
      const { data, error } = await admin.storage
        .from(BUCKET)
        .download(quietPath(ws, id));
      if (error || !data) return;
      try {
        const rec = normQuiet(JSON.parse(await data.text()));
        if (rec) out[id] = rec.none ? null : rec;
      } catch {
        // Not readable: measured again when the edit's next open.
      }
    }),
  );
  return out;
}
/** Keeps quiet records `files` (asset → record) for workspace `ws`, each a
    file of the workspace's: how many were kept. */
export async function writeQuiet(admin, ws, files) {
  const list = Object.entries(files || {})
    .filter(([id]) => uuid(id))
    .slice(0, QUIET_FILES);
  if (!list.length) return 0;
  const mine = new Set(
    take(
      await admin
        .from('assets')
        .select('id')
        .eq('workspace_id', ws)
        .in(
          'id',
          list.map(([id]) => id),
        ),
    ).map((r) => r.id),
  );
  let n = 0;
  for (const [id, raw] of list) {
    const rec = normQuiet(raw);
    if (!rec || !mine.has(id)) continue;
    take(
      await admin.storage
        .from(BUCKET)
        .upload(quietPath(ws, id), JSON.stringify(rec), {
          contentType: 'text/plain',
          upsert: true,
        }),
    );
    n++;
  }
  return n;
}

/* The studio's requests (`action: 'videoEdit'`). */
/** Answers the studio's request `body` for a video edit's clips (`op`:
    load, the file video edit `nodeId` names; save, `clips` kept, their
    file's name; quiet, where its files' sound is quiet as the editor
    measured it, `files` kept; undo, the edit as an agent's change found
    it, to put back) for `user`. */
export async function videoEditRequest(admin, scoped, user, body) {
  const ws = body.workspaceId;
  if (!uuid(ws) || !uuid(body.canvasId))
    throw fail('Invalid video edit request.');
  const access = await accessIn(scoped, admin, user, ws);
  if (!access.role) throw fail('You don’t have access to this canvas.', 403);
  if (body.op === 'load') {
    // Only a file a video edit on this canvas names now.
    if (!uuid(body.nodeId) || !E.CLIPS_FILE.test(body.file || ''))
      throw fail('Invalid video edit request.');
    const row = take(
      await admin
        .from('canvas_items')
        .select('content,deleted,workspace_id')
        .eq('id', body.nodeId)
        .eq('canvas_id', body.canvasId)
        .maybeSingle(),
    );
    if (!row || row.workspace_id !== ws || row.content?.type !== 'movie')
      throw fail('That video edit isn’t on this canvas any more.', 404);
    if (row.content.timeline?.file !== body.file)
      throw fail('That video edit has changed. Open it again.', 409);
    const clips = await readClips(admin, ws, body.file);
    if (!clips) throw fail('This video edit’s clips couldn’t be found.', 404);
    return { clips };
  }
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  if (body.op === 'undo') {
    // An agent's change put back in the video editor: the edit as it was
    // before it (keepUndo), only while the node names that undo, it's this
    // person's agent's, and nothing has changed the edit since.
    if (!uuid(body.nodeId) || !UNDO_FILE.test(body.file || ''))
      throw fail('Invalid video edit request.');
    const row = take(
      await admin
        .from('canvas_items')
        .select('content,deleted,workspace_id')
        .eq('id', body.nodeId)
        .eq('canvas_id', body.canvasId)
        .maybeSingle(),
    );
    if (
      !row ||
      row.deleted ||
      row.workspace_id !== ws ||
      row.content?.type !== 'movie'
    )
      throw fail('That video edit isn’t on this canvas any more.', 404);
    const u = (Array.isArray(row.content.undo) ? row.content.undo : []).find(
      (x) => x?.file === body.file,
    );
    if (!u || u.by !== user.id)
      throw fail('That change can’t be undone from here.', 404);
    if (u.now !== E.editSig(row.content.timeline))
      throw fail(
        'It’s been changed since. ⌘Z undoes the changes made here.',
        409,
      );
    const was = await readUndo(admin, ws, body.file);
    if (was === undefined)
      throw fail('How it was can’t be read any more.', 404);
    if (!was) return { timeline: null };
    const { timeline, missing } = await withClipsOf(admin, ws, was);
    if (missing)
      throw fail('Its clips as they were can’t be read any more.', 404);
    return { timeline };
  }
  if (body.op === 'save') {
    if (!Array.isArray(body.clips)) throw fail('Invalid video edit request.');
    return { file: await writeClips(admin, ws, body.clips) };
  }
  if (body.op === 'quiet') {
    if (
      !body.files ||
      typeof body.files !== 'object' ||
      Array.isArray(body.files)
    )
      throw fail('Invalid video edit request.');
    return { kept: await writeQuiet(admin, ws, body.files) };
  }
  throw fail('Invalid video edit request.');
}
