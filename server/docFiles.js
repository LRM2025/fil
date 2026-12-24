/* A long document's file (src/backend/longDocs.js): past TEXT_BYTES a
   document's text is a file of its own, as a Code node's Markdown is. One
   added from the studio is uploaded as any file is; one edited there
   (`docSave`) or written by an agent (docTextFields), up to DOC_BYTES, is
   saved as a version (saveVersion) made from the file it had, so it shows
   once in the Library and keeps its earlier versions (version_chain).
   Every reader of a canvas (readCanvas) has the text read onto the
   documents it reads (a copy: what's written back is the row as it is
   now, read again), up to READ_BYTES of one longer than that (`partial`),
   so runs, reviews, chats and agents read it, each within its own limit.
   A read with `follow` reads the file's newest version, one saved
   since in the Library as any file is, as the canvas will once it's open
   (longDocs.js newestVersion). A file never changes once saved, so
   what's read is kept a while by its id; its versions are asked anew. */

import { fileTooBig } from '../src/data/fileSizes.js';
import { take, uuid } from './jobs.js';
import { isProseAsset } from './models.js';
import {
  DOC_BYTES,
  DOC_FILE_MIMES,
  READ_BYTES,
  bytesOf,
  docFields,
  docPreview,
  isLongDoc,
  isLongText,
  newestVersion,
  wordsOf,
} from '../src/backend/longDocs.js';

export const DOC_KINDS = Object.keys(DOC_FILE_MIMES);
const BUCKET = 'library';
// How many versions on from the file a node names are looked for.
const VERSION_DEPTH = 30;
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });

// Texts read lately, by file id, up to about 24 MB.
const KEEP_BYTES = 24 * 1024 * 1024;
const kept = new Map();
let keptBytes = 0;
function keep(id, read) {
  if (kept.has(id)) return;
  kept.set(id, read);
  keptBytes += read.text.length;
  for (const [k, v] of kept) {
    if (keptBytes <= KEEP_BYTES) break;
    kept.delete(k);
    keptBytes -= v.text.length;
  }
}

/** The first READ_BYTES of file `path` as text, through a link that
    reads part of it (a host that sends it whole is cut here). */
async function readHead(admin, path) {
  const { data } = await admin.storage.from(BUCKET).createSignedUrl(path, 600);
  if (!data?.signedUrl) return null;
  const r = await fetch(data.signedUrl, {
    headers: { Range: `bytes=0-${READ_BYTES - 1}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return null;
  const bytes = new Uint8Array(await r.arrayBuffer()).subarray(0, READ_BYTES);
  return new TextDecoder().decode(bytes).replace(/\uFFFD$/, '');
}

/** The texts of long documents' files `ids` in workspace `ws`: id →
    { text, partial }, the first READ_BYTES of one longer than that,
    leaving out any that can't be read. */
export async function readDocTexts(admin, ws, ids) {
  const out = new Map();
  const want = [...new Set(ids)].filter((id) => uuid(id) && !kept.has(id));
  for (const id of ids) if (kept.has(id)) out.set(id, kept.get(id));
  if (!want.length || !uuid(ws)) return out;
  const rows = [];
  for (let i = 0; i < want.length; i += 100)
    rows.push(
      ...take(
        await admin
          .from('assets')
          .select('id,storage_path,workspace_id,kind,size_bytes')
          .in('id', want.slice(i, i + 100))
          .eq('workspace_id', ws),
      ),
    );
  await Promise.all(
    rows
      .filter((a) => a.kind === 'code')
      .map(async (a) => {
        let read;
        if ((a.size_bytes || 0) > READ_BYTES) {
          const text = await readHead(admin, a.storage_path).catch(() => null);
          if (text == null) return;
          read = { text, partial: true };
        } else {
          const { data, error } = await admin.storage
            .from(BUCKET)
            .download(a.storage_path);
          if (error || !data) return;
          read = { text: await data.text(), partial: false };
        }
        keep(a.id, read);
        out.set(a.id, read);
      }),
  );
  return out;
}

/** The versions of files `ids` in workspace `ws`, of those, and so on
    (VERSION_DEPTH on at most): as longDocs.js fileVersions has them, file
    id → [{ id, at, size, gone }] made from it. */
export async function docVersionsOf(admin, ws, ids) {
  const out = new Map();
  let ask = [...new Set(ids)].filter(uuid);
  const seen = new Set(ask);
  for (
    let round = 0;
    ask.length && uuid(ws) && round < VERSION_DEPTH;
    round++
  ) {
    const runs = [];
    for (let i = 0; i < ask.length; i += 100)
      runs.push(
        ...take(
          await admin
            .from('generation_jobs')
            .select('id,source_asset,provider_request_id')
            .eq('workspace_id', ws)
            .in('source_asset', ask.slice(i, i + 100)),
        ),
      );
    // A new file made from another isn't a version of it.
    const made = runs.filter(
      (j) => !/^create:/.test(j.provider_request_id || ''),
    );
    const paths = made.map((j) => `${ws}/${j.id}/output-0`);
    const files = [];
    for (let i = 0; i < paths.length; i += 100)
      files.push(
        ...take(
          await admin
            .from('assets')
            .select('id,storage_path,kind,size_bytes,created_at,archived')
            .eq('workspace_id', ws)
            .in('storage_path', paths.slice(i, i + 100)),
        ),
      );
    const byRun = new Map(
      files
        .filter((a) => a.kind === 'code')
        .map((a) => [a.storage_path.split('/')[1], a]),
    );
    ask = [];
    for (const j of made) {
      const a = byRun.get(j.id);
      if (!a || seen.has(a.id)) continue;
      seen.add(a.id);
      ask.push(a.id);
      if (!out.has(j.source_asset)) out.set(j.source_asset, []);
      out.get(j.source_asset).push({
        id: a.id,
        at: a.created_at,
        size: a.size_bytes,
        ...(a.archived ? { gone: true } : {}),
      });
    }
  }
  return out;
}

/** Rows read from canvas_items in workspace `ws`, each long document's
    text read onto its content (`text`; its opening stays as `preview`;
    `partial` when it's only the first READ_BYTES). One whose file can't be
    read keeps its opening, marked `unread`. With `follow` (true, or a
    function that says so, asked only when there's a long document), one
    whose file has a newer version reads that, named as its `textId`. */
export async function readDocsOf(admin, ws, rows, { follow = false } = {}) {
  const long = rows.filter(
    (r) => !r.deleted && r.content?.type === 'doc' && isLongDoc(r.content),
  );
  if (!long.length) return rows;
  const may =
    typeof follow === 'function'
      ? await Promise.resolve(follow()).catch(() => false)
      : follow;
  const versions = may
    ? await docVersionsOf(
        admin,
        ws,
        long.map((r) => r.content.textId),
      ).catch(() => null)
    : null;
  const newest = new Map(
    versions
      ? long.map((r) => [r, newestVersion(r.content, (id) => versions.get(id))])
      : [],
  );
  const texts = await readDocTexts(
    admin,
    ws,
    long.map((r) => newest.get(r)?.id || r.content.textId),
  );
  // A newer version that can't be read: the file the node names.
  const missed = long.filter(
    (r) => newest.get(r) && !texts.has(newest.get(r).id),
  );
  if (missed.length)
    for (const [id, read] of await readDocTexts(
      admin,
      ws,
      missed.map((r) => r.content.textId),
    ))
      texts.set(id, read);
  for (const r of long) {
    const v = newest.get(r);
    const on = v && texts.has(v.id);
    const read = texts.get(on ? v.id : r.content.textId);
    if (!read) {
      r.content = { ...r.content, unread: true };
      continue;
    }
    const now = on
      ? {
          textId: v.id,
          size: v.size ?? bytesOf(read.text),
          ...(read.partial ? {} : { words: wordsOf(read.text) }),
        }
      : {};
    r.content = {
      ...r.content,
      ...now,
      preview: on ? docPreview(read.text) : r.content.text,
      text: read.text,
      ...(read.partial ? { partial: true } : {}),
    };
  }
  return rows;
}

/** Text `text` of document content `c` saved as its file in workspace
    `workspaceId` by `user`: a new version of the file it has (`c.textId`,
    read through `db`, the caller's own client in the studio) while that's
    still a document's file there, else a first one. `board` names the
    canvas it's saved on. Returns the file's row. */
export async function saveDocFile(
  admin,
  db,
  { workspaceId, user, board = null, from = null, name, kind, text },
) {
  if (!DOC_KINDS.includes(kind)) throw fail('Invalid document.');
  if (typeof text !== 'string' || !text.trim()) throw fail('Invalid document.');
  if (bytesOf(text) > DOC_BYTES)
    throw fail('Fil edits documents up to 2 MB. Shorten it to save.');
  const big = fileTooBig(
    String(name || 'This document').slice(0, 120),
    bytesOf(text),
  );
  if (big) throw fail(big);
  const was =
    uuid(from) &&
    take(
      await db
        .from('assets')
        .select(
          'id,kind,name,prompt,model,mime_type,storage_path,workspace_id,archived',
        )
        .eq('id', from)
        .maybeSingle(),
    );
  const own =
    was &&
    !was.archived &&
    was.workspace_id === workspaceId &&
    was.kind === 'code' &&
    isProseAsset(was);
  // Imported here: the studio imports this module.
  const { saveVersion } = await import('./studio.js');
  const label =
    String(name || 'Document')
      .trim()
      .slice(0, 120) || 'Document';
  const { asset } = await saveVersion(admin, {
    workspaceId,
    user,
    board,
    from: own ? was : null,
    prefix: own ? 'design' : 'create',
    model: own ? was.model || 'edit/design' : 'edit/create',
    prompt: own ? was.prompt || label : label,
    file: {
      text,
      name: label,
      mime: own ? was.mime_type : DOC_FILE_MIMES[kind],
    },
    failure: 'The document couldn’t be saved. Try again.',
  });
  if (!asset) throw fail('The document couldn’t be saved. Try again.', 500);
  keep(asset.id, { text, partial: false });
  return asset;
}

/** Document content `c`'s fields for `text`, as an agent writes it: in
    its item while it fits, else saved as its file first (saveDocFile).
    `name` and `kind` are the document's when `c` is new. */
export async function docTextFields(
  admin,
  db,
  { workspaceId, user, board = null, c = null, name, kind, text },
) {
  if (!isLongText(text)) return docFields(text, null, c);
  const asset = await saveDocFile(admin, db, {
    workspaceId,
    user,
    board,
    from: c?.textId,
    name: name ?? c?.name,
    kind,
    text,
  });
  return docFields(text, asset.id, c);
}
