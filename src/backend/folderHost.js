import {
  skipped,
  typeOf,
  fileRelative,
  FOLDER_MAX,
  MB,
} from './folderImport.js';

/* A dropped folder, read from the drop and kept (folderImport.js says what
   it makes). Its files go to the site-files bucket under <workspace>/<a new
   random id>/, at their paths, registered by name (site_folders) so Fil can
   list and delete it. A page reaches it at Fil's own /s/ address
   (server/files.js), which keeps what it serves away from Fil itself. */

export const SITE_BUCKET = 'site-files';
/** What was dropped, read at once, as a drop's items only last while its
    event does: [{ entry, file }], a folder's entry with isDirectory. */
export function dropEntries(dataTransfer) {
  return [...(dataTransfer?.items || [])]
    .filter((i) => i.kind === 'file')
    .map((i) => ({
      entry: i.webkitGetAsEntry?.() || null,
      file: i.getAsFile(),
    }));
}

/** Folder `entry`'s files: { name, files: [{ path, size, file }],
    partial }, paths inside it, without what's never uploaded
    (folderImport.js `skipped`), telling `onProgress(count)`. Its top
    folders are read first, and past FOLDER_MAX.read files it stops
    (`partial`). */
export async function readFolder(entry, onProgress) {
  const files = [];
  const queue = [[entry, '']];
  while (queue.length) {
    const [dir, prefix] = queue.shift();
    const reader = dir.createReader();
    for (;;) {
      // A folder's entries come in batches, until one is empty.
      const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
      if (!batch.length) break;
      for (const e of batch) {
        const path = prefix + e.name;
        if (skipped(e.isDirectory ? path + '/x' : path)) continue;
        if (e.isDirectory) queue.push([e, path + '/']);
        else {
          if (files.length >= FOLDER_MAX.read)
            return { name: entry.name, files, partial: true };
          const file = await new Promise((ok, no) => e.file(ok, no));
          files.push({ path, size: file.size, file });
          if (files.length % 250 === 0) onProgress?.(files.length);
        }
      }
    }
  }
  return { name: entry.name, files, partial: false };
}

/** A folder picked (an input's files, each with its webkitRelativePath),
    as readFolder reads a dropped one: { name, files, partial }, paths
    inside its top folder, without what's never uploaded. */
export function folderOfFiles(list) {
  const all = [...(list || [])];
  const name =
    String(all[0]?.webkitRelativePath || '').split('/')[0] || 'Folder';
  const files = [];
  for (const file of all) {
    const rel = String(file.webkitRelativePath || file.name);
    const path = rel.startsWith(name + '/') ? rel.slice(name.length + 1) : rel;
    if (!path || skipped(path)) continue;
    if (files.length >= FOLDER_MAX.read) return { name, files, partial: true };
    files.push({ path, size: file.size, file });
  }
  return { name, files, partial: false };
}

/** Uploads `files` ([{ path, file }], paths in the hosted folder; text
    files `rewrite`n first, to find each other there) to a new folder of
    `workspaceId`'s, a few at a time, telling `onProgress({ done, total,
    bytes, of })`. Resolves to { base, prefix, count, bytes, remove }: the
    folder's address (ending in "/"), its storage prefix, what's in it
    and a way to take its files away again. Undone if any file fails. */
export async function hostFiles(
  db,
  { workspaceId, name, files, names, onProgress },
) {
  const id = crypto.randomUUID();
  const prefix = `${workspaceId}/${id}/`;
  const of = files.reduce((n, f) => n + f.file.size, 0);
  roomFor(name, files.length, of);
  // Registered first: files only upload into a folder of the workspace's.
  const reg = await db.from('site_folders').insert({
    id,
    workspace_id: workspaceId,
    name: String(name || 'Site').slice(0, 120),
  });
  if (reg.error)
    throw new Error(
      /row-level|permission/i.test(reg.error.message || '')
        ? 'Only the workspace’s editors can add a site’s files.'
        : reg.error.message,
    );
  const { remove } = await upload(db, prefix, files, names, onProgress);
  return {
    base: `${location.origin}/s/${prefix}`,
    prefix,
    count: files.length,
    bytes: of,
    remove,
  };
}

/** `files` ([{ path, file }]) added to the hosted folder at `prefix`
    (hostFiles'), which holds `hosted` ({ count, bytes }) already: a file
    a site asked for that was left out, or the rest it chose to add.
    Held to a site's most files and bytes; undone if any file fails.
    Resolves to { count, bytes }, what the folder holds now. */
export async function hostMore(
  db,
  { prefix, name, files, names, hosted, onProgress },
) {
  const of = files.reduce((n, f) => n + f.file.size, 0);
  roomFor(name, hosted.count + files.length, hosted.bytes + of);
  await upload(db, prefix, files, names, onProgress);
  return { count: hosted.count + files.length, bytes: hosted.bytes + of };
}

/** Throws unless a site of `count` files and `bytes` fits. */
function roomFor(name, count, bytes) {
  if (count > FOLDER_MAX.files)
    throw new Error(
      `${name || 'That site'} uses over ${FOLDER_MAX.files.toLocaleString('en-US')} files: ${FOLDER_MAX.files.toLocaleString('en-US')} is the most a site can have.`,
    );
  if (bytes > FOLDER_MAX.bytes)
    throw new Error(
      `That folder’s files are ${Math.round(bytes / MB)} MB: ${FOLDER_MAX.bytes / MB} MB is the most a site can have.`,
    );
}

/** `files` uploaded under `prefix`, six at a time: { remove }. Any that
    went up are taken away again when one fails. */
async function upload(db, prefix, files, names, onProgress) {
  const store = db.storage.from(SITE_BUCKET);
  const of = files.reduce((n, f) => n + f.file.size, 0);
  const put = [];
  let done = 0,
    bytes = 0,
    next = 0,
    failure = null;
  onProgress?.({ done, total: files.length, bytes, of });
  const one = async (f) => {
    const type = typeOf(f.path);
    let body = f.file;
    // Its addresses on the site's root, made to reach the files kept.
    if (names && /\.(css|m?js|html?)$/i.test(f.path) && f.file.size < 4 * MB) {
      const text = await f.file.text();
      const out = fileRelative(f.path, text, names);
      if (out !== text) body = new Blob([out], { type });
    }
    for (let tries = 0; ; tries++) {
      // Never changed once there (a new folder each time): cached a year.
      const { error } = await store.upload(prefix + f.path, body, {
        contentType: type,
        cacheControl: '31536000',
        upsert: false,
      });
      if (!error) break;
      const why = error.message || '';
      if (/row-level|unauthorized|403/i.test(why))
        throw new Error('Only the workspace’s editors can add a site’s files.');
      if (tries >= 2 || /413|too large|exceeded/i.test(why))
        throw new Error(`${f.path} couldn’t be uploaded: ${why}`);
      await new Promise((r) => setTimeout(r, 800 * (tries + 1)));
    }
    put.push(prefix + f.path);
    done++;
    bytes += f.file.size;
    onProgress?.({ done, total: files.length, bytes, of });
  };
  const worker = async () => {
    while (!failure && next < files.length) {
      const f = files[next++];
      try {
        await one(f);
      } catch (e) {
        failure ||= e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, files.length) }, worker));
  // What did go up, taken away again.
  const remove = async () => {
    for (let i = 0; i < put.length; i += 1000)
      await store.remove(put.slice(i, i + 1000)).catch(() => {});
  };
  if (failure) {
    await remove();
    throw failure;
  }
  return { remove };
}
