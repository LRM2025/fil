import { take, allItems, uuid, missingColumn } from './jobs.js';
import { unpackEdit } from '../src/backend/video/edit.js';
import { readEditClips } from './videoEdits.js';
import { readDocsOf } from './docFiles.js';
import {
  readMark,
  describeDrawing,
  drawingKey,
  boardOf,
} from '../src/backend/draw/marks.js';
import * as G from './canvasGraph.js';
import { sniffRange, HEAD } from './mediaFiles.js';
import { ratesFor } from './rates.js';

/* A canvas as the server reads it, with the service role: its items as a
   graph (server/canvasGraph.js) and its library, the runs its nodes made
   and the files they show. Callers check access first: agents through
   their key (server/mcpTools.js), chats in server/chat.js. */

export const ASSET_COLUMNS =
  'id,workspace_id,project_id,name,kind,storage_path,mime_type,size_bytes,prompt,model,created_at,archived';
export const JOB_COLUMNS =
  'id,workspace_id,status,error,model,medium,prompt,credits,created_at,updated_at,provider_request_id,created_by,payment_source';

const timed = (a) => a && (a.kind === 'audio' || a.kind === 'video');

/** Adds audio and video files' lengths (`duration_ms`) to library rows, in
    place, and returns them. A file without one is measured as it's read
    (measure). */
export async function withLengths(admin, rows) {
  const ids = rows
    .filter((a) => timed(a) && !('duration_ms' in a))
    .map((a) => a.id);
  const got = new Map();
  let kept = true;
  for (let i = 0; i < ids.length; i += 100) {
    const r = await admin
      .from('assets')
      .select('id,duration_ms')
      .in('id', ids.slice(i, i + 100));
    if (r.error) {
      if (!missingColumn(r.error)) throw r.error;
      kept = false;
      break;
    }
    for (const x of r.data) got.set(x.id, x.duration_ms);
  }
  for (const a of rows)
    if (timed(a) && !('duration_ms' in a))
      a.duration_ms = got.get(a.id) ?? null;
  if (kept && ids.length) await measure(admin, rows);
  return rows;
}

// Files that couldn't be measured in this instance, so they aren't read
// again on every call, and those being measured now.
const tried = new Set(),
  busy = new Set();
const MEASURE = 4;
// What's read of each: enough for a WAV's, MP3's or FLAC's header (an
// MP4's index and an Ogg stream's end are read where they are).
const MEASURE_HEAD = 64 * 1024;
/** Measures up to MEASURE sounds and videos that have no length, from a
    few byte ranges of the stored file, and keeps it, within 2.5 s: a large
    canvas fills in over a few reads. Best effort. */
async function measure(admin, rows) {
  const todo = rows
    .filter(
      (a) =>
        timed(a) &&
        a.duration_ms == null &&
        !a.archived &&
        !tried.has(a.id) &&
        !busy.has(a.id),
    )
    .slice(0, MEASURE);
  if (!todo.length) return;
  const work = Promise.all(
    todo.map(async (a) => {
      busy.add(a.id);
      try {
        const first = MEASURE_HEAD;
        const s = await storedRanges(admin, a.storage_path, { first });
        const m = s?.total && (await sniffRange(s.read, s.total, { first }));
        if (!m?.duration) return tried.add(a.id);
        const ms = Math.round(m.duration * 1000);
        const r = await admin
          .from('assets')
          .update({ duration_ms: ms })
          .eq('id', a.id)
          .is('duration_ms', null);
        if (!r.error) a.duration_ms = ms;
      } catch (e) {
        // A slow answer is tried again; one that can't be read isn't.
        if (e?.name !== 'TimeoutError' && e?.name !== 'AbortError')
          tried.add(a.id);
      } finally {
        busy.delete(a.id);
      }
    }),
  );
  let timer;
  await Promise.race([work, new Promise((r) => (timer = setTimeout(r, 2500)))]);
  clearTimeout(timer);
}

/** A stored file read in byte ranges through a signed link: `read(start,
    end)` and its size (`total`), or null when nothing is stored there. Its
    start is read at once (that answer gives the size) and kept. */
export async function storedRanges(admin, path, { first = HEAD } = {}) {
  const { data } = await admin.storage
    .from('library')
    .createSignedUrl(path, 600);
  const url = data?.signedUrl;
  if (!url) return null;
  let total = 0;
  const fetchRange = async (a, e) => {
    const r = await fetch(url, {
      headers: { Range: `bytes=${a}-${e}` },
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 416) return Buffer.alloc(0);
    if (!r.ok) throw new Error(`storage answered ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    // A host that ignores ranges sends the whole file.
    if (r.status === 200) {
      total = buf.length;
      return buf.subarray(a, e + 1);
    }
    total =
      Number(/\/(\d+)$/.exec(r.headers.get('content-range') || '')?.[1]) ||
      total;
    return buf;
  };
  const head = await fetchRange(0, first - 1);
  const read = (a, e) =>
    e < head.length
      ? Promise.resolve(head.subarray(a, e + 1))
      : fetchRange(a, e);
  return { total, read };
}
/** `list` in parts of `size`. */
const parts = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );
/** The runs graph `g`'s nodes made in `workspaceId`, their outputs, and the
    library files its nodes show: { jobs, assets, outputs, rates } (by id,
    and outputs by job id; `rates` the day's exchange rates when one of its
    calculators changes money, else null). */
export async function readLibrary(admin, workspaceId, g) {
  const jobIds = G.canvasJobs(g).filter(uuid);
  const jobs = new Map(),
    assets = new Map();
  // Each kind of read asks for all its parts at once.
  const [jobParts, outParts, rates] = await Promise.all([
    Promise.all(
      parts(jobIds, 80).map(async (part) =>
        take(
          await admin
            .from('generation_jobs')
            .select(JOB_COLUMNS)
            .in('id', part)
            .eq('workspace_id', workspaceId),
        ),
      ),
    ),
    Promise.all(
      parts(jobIds, 30).map(async (part) =>
        take(
          await admin
            .from('assets')
            .select(ASSET_COLUMNS)
            .eq('workspace_id', workspaceId)
            .or(
              part
                .map((j) => `storage_path.like.${workspaceId}/${j}/*`)
                .join(','),
            ),
        ),
      ),
    ),
    ratesFor(g.nodes),
  ]);
  for (const j of jobParts.flat()) jobs.set(j.id, j);
  const outRows = outParts.flat();
  for (const a of outRows) assets.set(a.id, a);
  const ids = [
    ...new Set(
      g.nodes.flatMap((n) => [
        n.c.assetId,
        n.c.pageId,
        n.c.pdfId,
        // A drawing's picture, as it was last sent.
        n.c.png,
        n.c.pick,
        n.c.marked,
        // A video edit's export and the files its clips play.
        n.c.out,
        ...(n.kind === 'movie'
          ? (unpackEdit(n.c.timeline)?.clips || []).map((c) => c.asset)
          : []),
        // A Drive's files.
        ...(n.kind === 'drive' && Array.isArray(n.c.files)
          ? n.c.files.map((f) => f?.id)
          : []),
      ]),
    ),
  ].filter((id) => uuid(id) && !assets.has(id));
  const idParts = await Promise.all(
    parts(ids, 100).map(async (part) =>
      take(
        await admin
          .from('assets')
          .select(ASSET_COLUMNS)
          .in('id', part)
          .eq('workspace_id', workspaceId),
      ),
    ),
  );
  for (const a of idParts.flat()) assets.set(a.id, a);
  await withLengths(admin, [...assets.values()]);
  return { jobs, assets, outputs: G.outputsByJob(outRows), rates };
}

/** Each drawing's marks summed up on its row (`drawing`: { total, count,
    words }), for agents. */
/** Drawing `board`'s marks on canvas `canvasId`, as marks.js reads them:
    [{ id, z, d }]. */
export async function readBoard(admin, canvasId, board) {
  const list = [];
  for (let from = 0; ; from += 1000) {
    const data = take(
      await admin
        .from('canvas_marks')
        .select('id,z,data')
        .eq('canvas_id', canvasId)
        .eq('board', board)
        .is('deleted_at', null)
        .order('id')
        .range(from, from + 999),
    );
    for (const m of data) {
      const d = readMark(m.data);
      if (d) list.push({ id: m.id, z: m.z, d });
    }
    if (data.length < 1000) break;
  }
  return list;
}
export async function readDrawings(admin, canvasId, rows) {
  const draws = rows.filter(
    (r) => r.content?.type === 'draw' && r.content.board,
  );
  if (!draws.length) return;
  const by = new Map();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from('canvas_marks')
      .select('id,board,z,data')
      .eq('canvas_id', canvasId)
      .is('deleted_at', null)
      .order('id')
      .range(from, from + 999);
    if (error || !data) return;
    for (const m of data) {
      const d = readMark(m.data);
      if (!d) continue;
      if (!by.has(m.board)) by.set(m.board, []);
      by.get(m.board).push({ id: m.id, z: m.z, d });
    }
    if (data.length < 1000) break;
  }
  for (const r of draws) {
    const list = by.get(r.content.board) || [];
    const { count, words } = describeDrawing(list);
    const { w, h } = boardOf(r.content);
    // `key` says whether the picture its node keeps is what it shows
    // (canvasGraph.js drawingFile).
    r.drawing = {
      total: list.length,
      count,
      words: words.slice(0, 40),
      key: drawingKey(list, w, h),
    };
  }
}

/** Canvas `canvas`'s items as a graph, with the library they show. With
    `follow` (docFiles.js readDocsOf), each long document reads its file's
    newest version. */
export async function readCanvas(admin, canvas, { follow = false } = {}) {
  const rows = await allItems(() =>
    admin
      .from('canvas_items')
      .select('id,content,version,deleted')
      .eq('canvas_id', canvas.id)
      .eq('deleted', false),
  );
  // A long video edit's clips, and a long document's text, from their own
  // files.
  await Promise.all([
    readEditClips(admin, canvas.workspace_id, rows),
    readDocsOf(admin, canvas.workspace_id, rows, { follow }),
  ]);
  await readDrawings(admin, canvas.id, rows);
  const g = G.graphOf(rows);
  return { g, lib: await readLibrary(admin, canvas.workspace_id, g) };
}
