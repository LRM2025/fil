import { typeOf } from './folderImport.js';

/* A Drive: a node on the canvas that holds files to keep together, any file
   or folder.

   Its content is { type: 'drive', name, x, y, w, files: [{ id, path, size }] }:
   each file is a library file of kind 'file' (`id`), kept as its bytes
   (stored as application/octet-stream, so storage never shows it as a page
   or a picture), at `path` in the Drive (folders keep their tree: "kit/
   assets/logo.png"), `size` bytes. It's downloaded at /d/<id>/<name>
   (server/files.js). The DriveNode.jsx body lists them. */

// The node's width on the canvas, and its list's height before it scrolls.
export const DRIVE_W = 420;
export const DRIVE_MIN_W = 320;
export const DRIVE_LIST_H = 360;
// How the files are stored: as bytes, whatever they are.
export const DRIVE_MIME = 'application/octet-stream';
// A canvas item's content is at most 16 KB (canvas_items' check); the list
// keeps to this, leaving room for the node's place, name and settings.
export const DRIVE_BYTES = 15000;
// A path in the Drive, at most.
const PATH_MAX = 400;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether content `c` is a Drive's. */
export const isDrive = (c) => c?.type === 'drive';

/** Path `p` as the Drive keeps it: forward slashes, no empty, "." or ".."
    parts, no control characters, at most PATH_MAX characters; '' when
    nothing is left. */
export function cleanPath(p) {
  const parts = String(p || '')
    .replace(/\\/g, '/')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .split('/')
    .map((x) => x.trim())
    .filter((x) => x && x !== '.' && x !== '..');
  const name = parts.pop() || '';
  if (!name) return '';
  let dirs = parts.join('/');
  // A long path keeps its file's name, losing folders from the top.
  while (dirs && dirs.length + name.length + 1 > PATH_MAX)
    dirs = dirs.split('/').slice(1).join('/');
  return (dirs ? dirs + '/' : '') + name.slice(-PATH_MAX);
}

/** The files a Drive's content `c` lists, each with an id and a path. */
export const driveFiles = (c) =>
  (Array.isArray(c?.files) ? c.files : []).filter(
    (f) => f && UUID.test(f.id || '') && typeof f.path === 'string' && f.path,
  );

/** A file's name: the last part of its path. */
export const baseName = (path) =>
  String(path || '')
    .split('/')
    .pop();
/** The folder a path is in ('' at the top). */
export const folderOf = (path) =>
  String(path || '')
    .split('/')
    .slice(0, -1)
    .join('/');

/** `path` made free among `taken` (a Set of paths): "deck.pdf", then
    "deck 2.pdf", "deck 3.pdf" … */
export function freePath(taken, path) {
  if (!taken.has(path)) return path;
  const dir = folderOf(path),
    name = baseName(path);
  const m = /^(.*?)(\.[^./]{1,12})?$/.exec(name);
  for (let i = 2; ; i++) {
    const next = (dir ? dir + '/' : '') + `${m[1]} ${i}${m[2] || ''}`;
    if (!taken.has(next)) return next;
  }
}

/** The bytes a Drive's file list takes in its content. */
export const listBytes = (files) =>
  new TextEncoder().encode(JSON.stringify(files)).length;

/** How many more files at `paths` the Drive listing `files` holds (its
    content stays within DRIVE_BYTES), in order. */
export function roomFor(files, paths) {
  let bytes = listBytes(files);
  let n = 0;
  for (const p of paths) {
    // An entry as it will be saved: { id, path, size }, with a comma.
    bytes +=
      listBytes([
        { id: '00000000-0000-0000-0000-000000000000', path: p, size: 1e10 },
      ]) - 1;
    if (bytes > DRIVE_BYTES) break;
    n++;
  }
  return n;
}

/** The kind of file at `path` as the Drive shows it: a word (ZIP, PDF,
    HTML …) and an icon. */
export function fileKind(path) {
  const ext = (/\.([\w]+)$/.exec(String(path).toLowerCase())?.[1] || '').slice(
    0,
    8,
  );
  const type = typeOf(path);
  const icon = /^(zip|rar|7z|tar|gz|tgz|bz2|xz)$/.test(ext)
    ? 'archive'
    : ext === 'pdf'
      ? 'book'
      : type.startsWith('image/')
        ? 'image'
        : type.startsWith('video/')
          ? 'film'
          : type.startsWith('audio/')
            ? 'music'
            : /^(glb|gltf|obj|fbx|usdz|stl)$/.test(ext)
              ? 'cube'
              : /^(html?|css|js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|swift|java|kt|c|cc|cpp|h|sh|php|vue|svelte)$/.test(
                    ext,
                  )
                ? 'code'
                : /^(json|csv|tsv|xml|yaml|yml|sql|xlsx?|numbers)$/.test(ext)
                  ? 'database'
                  : /^(woff2?|ttf|otf|eot)$/.test(ext)
                    ? 'type'
                    : 'file';
  return { label: ext ? ext.toUpperCase() : 'File', icon };
}

// A Drive file's picture for its tile (pageThumbs.js), beside it. Named as a
// video's poster is (VIDEO_POSTER), so deleting the file forever
// (delete_files) takes it too.
export const DRIVE_PICTURE = '.jpg';
// A picture means reading the file whole, so not past this size. A video only
// reads its start.
export const PICTURE_MOST = 25 * 1024 * 1024;

/** What a Drive's file `a` shows on its tile, by its name: 'video', 'pdf',
    'page' or 'image'; null for one that only ever shows its icon (a ZIP, a
    deck, a sound, one too large to read for a picture). */
export function drivePicture(a) {
  if (a?.kind !== 'file') return null;
  const type = typeOf(a.name || '');
  if (type.startsWith('video/')) return 'video';
  if (a.size_bytes > PICTURE_MOST) return null;
  return type === 'application/pdf'
    ? 'pdf'
    : type === 'text/html'
      ? 'page'
      : type.startsWith('image/')
        ? 'image'
        : null;
}

/** Whether library file `a` opens full size: all but a Drive's that show
    only their icon, which download. */
export const opensFull = (a) => a?.kind !== 'file' || !!drivePicture(a);

/** The content type a Drive file's row says it is (the file itself is
    stored as bytes): the browser's word for it, else its name's. */
export const driveType = (file) =>
  file?.type && file.type.length < 120 ? file.type : typeOf(file?.name || '');

/** The rows a Drive shows for `files`: folders first, then files, each
    sorted by name as Finder does, a folder's insides under it unless it's
    in `closed` (paths). Each row: { folder: true, path, name, depth, count,
    size } or { file, path, name, depth }. */
export function driveRows(files, closed = new Set()) {
  const root = { dirs: new Map(), files: [] };
  for (const f of files) {
    const parts = f.path.split('/');
    let at = root;
    for (const d of parts.slice(0, -1)) {
      if (!at.dirs.has(d)) at.dirs.set(d, { dirs: new Map(), files: [] });
      at = at.dirs.get(d);
    }
    at.files.push(f);
  }
  const order = (a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  const total = (d) => {
    let count = d.files.length,
      size = d.files.reduce((s, f) => s + (Number(f.size) || 0), 0);
    for (const x of d.dirs.values()) {
      const t = total(x);
      count += t.count;
      size += t.size;
    }
    return { count, size };
  };
  const rows = [];
  const walk = (d, prefix, depth) => {
    for (const name of [...d.dirs.keys()].sort(order)) {
      const path = prefix + name;
      rows.push({
        folder: true,
        path,
        name,
        depth,
        ...total(d.dirs.get(name)),
      });
      if (!closed.has(path)) walk(d.dirs.get(name), path + '/', depth + 1);
    }
    for (const f of d.files
      .slice()
      .sort((a, b) => order(baseName(a.path), baseName(b.path))))
      rows.push({ file: f, path: f.path, name: baseName(f.path), depth });
  };
  walk(root, '', 0);
  return rows;
}

/** How many files and bytes `files` hold. */
export const driveTotal = (files) => ({
  count: files.length,
  size: files.reduce((s, f) => s + (Number(f.size) || 0), 0),
});

/** Files dropped or picked, as the Drive adds them: [{ file, path }], paths
    under `into` (a folder in the Drive, or ''), from `items` ({ file, path }
    from a folder read, or Files at their names). */
export const drivePaths = (items, into = '') =>
  items
    .map((x) =>
      x instanceof Blob ? { file: x, path: x.webkitRelativePath || x.name } : x,
    )
    .map(({ file, path }) => ({
      file,
      path: cleanPath((into ? into + '/' : '') + (path || file?.name || '')),
    }))
    .filter((x) => x.path);
