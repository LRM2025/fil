import { crc32 } from './crc32.js';

/* A Drive's folder downloaded as one ZIP, made in the browser, each file read
   through its own /d/ link (server/files.js). Files are stored as they are, not
   compressed (a Drive's are mostly ZIPs, pictures and PDFs already), and the
   folder's tree is kept under its name: "assets/logo.png" in assets.zip from
   the Drive's "demo/assets". */

// A stored ZIP without ZIP64 stays under 4 GB, and the browser holds it all
// until it's saved, so a folder is zipped up to this.
export const ZIP_MAX = 2 * 1024 ** 3;
// Files fetched at once.
const AT_ONCE = 3;

/** A file's name: the last part of its path (drive.js baseName, kept here
    so a page that only zips loads nothing else). */
const baseName = (path) =>
  String(path || '')
    .split('/')
    .pop();
/** An error worth showing as it is. */
const plain = (message) => Object.assign(new Error(message), { plain: true });

/** What a ZIP of `folder` (a path in the Drive, '' for all of it) holds of
    Drive entries `files`: each under it at its path from the folder's own
    name (`top`), in order, and the folders on the way. */
export function zipNames(files, folder, top = baseName(folder)) {
  const inside = folder
    ? files.filter((f) => f.path.startsWith(folder + '/'))
    : files;
  const order = (a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  const list = inside
    .map((f) => ({
      f,
      name:
        (top ? top + '/' : '') +
        (folder ? f.path.slice(folder.length + 1) : f.path),
    }))
    .sort((a, b) => order(a.name, b.name));
  const dirs = new Set();
  for (const { name } of list) {
    const parts = name.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++)
      dirs.add(parts.slice(0, i).join('/') + '/');
  }
  return { dirs: [...dirs].sort(order), files: list };
}

/** The DOS time and date of `d`, as a ZIP keeps them. */
const dos = (d) => ({
  time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
  date:
    (Math.max(0, d.getFullYear() - 1980) << 9) |
    ((d.getMonth() + 1) << 5) |
    d.getDate(),
});

/** A ZIP made an entry at a time: add(name, data, crc, when) with `data`
    a Blob (none for a folder, whose name ends in /), then blob(). */
export function zipWriter() {
  const enc = new TextEncoder();
  const parts = [],
    central = [];
  let offset = 0,
    count = 0;
  return {
    add(name, data = null, crc = 0, when = new Date()) {
      const n = enc.encode(name);
      const size = data ? data.size : 0;
      const dir = name.endsWith('/');
      const { time, date } = dos(when);
      if (offset + 30 + n.length + size > 0xffffffff - 0xffff)
        throw plain('That folder is too big to download as one ZIP.');
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, dir ? 20 : 10, true);
      local.setUint16(6, 0x0800, true); // names are UTF-8
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, size, true);
      local.setUint32(22, size, true);
      local.setUint16(26, n.length, true);
      parts.push(local.buffer, n, ...(data ? [data] : []));
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 0x0314, true); // made on Unix, so files keep a file's permissions
      cen.setUint16(6, dir ? 20 : 10, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint16(12, time, true);
      cen.setUint16(14, date, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, size, true);
      cen.setUint32(24, size, true);
      cen.setUint16(28, n.length, true);
      cen.setUint32(
        38,
        dir ? ((0o40755 << 16) | 0x10) >>> 0 : (0o100644 << 16) >>> 0,
        true,
      );
      cen.setUint32(42, offset, true);
      central.push(cen.buffer, n);
      offset += 30 + n.length + size;
      count++;
    },
    blob() {
      const size = central.reduce((s, p) => s + p.byteLength, 0);
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true);
      end.setUint16(8, count, true);
      end.setUint16(10, count, true);
      end.setUint32(12, size, true);
      end.setUint32(16, offset, true);
      return new Blob([...parts, ...central, end.buffer], {
        type: 'application/zip',
      });
    },
  };
}

/** Response `r`'s body as a Blob with its CRC-32, `onBytes(n)` told as
    each piece arrives. */
async function readBody(r, onBytes) {
  const chunks = [];
  let crc = 0;
  if (!r.body) {
    const b = new Uint8Array(await r.arrayBuffer());
    onBytes?.(b.length);
    return { blob: new Blob([b]), crc: crc32(b) };
  }
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    crc = crc32(value, crc);
    chunks.push(value);
    onBytes?.(value.length);
  }
  return { blob: new Blob(chunks), crc };
}

/** Folder `folder` of Drive entries `files` as a ZIP named for it (`top`):
    each file fetched from its link in `links` (a Map of id to a /d/ link),
    a few at a time, dated `dateOf(entry)` (a date, or nothing for now).
    `onProgress({ got, total, done, count })` hears the bytes as they come;
    `signal` stops it. Files with no link (in the Trash, or not this
    person's to download) are left out. Resolves to { blob, zipped, skipped }
    (skipped: their paths). */
export async function zipFolder(
  files,
  folder,
  {
    links,
    top,
    dateOf = () => null,
    onProgress,
    signal,
    fetch: get = globalThis.fetch,
  } = {},
) {
  const { dirs, files: list } = zipNames(files, folder, top);
  const want = list.filter((x) => links.get(x.f.id));
  const skipped = list.filter((x) => !links.get(x.f.id)).map((x) => x.f.path);
  const total = want.reduce((s, x) => s + (Number(x.f.size) || 0), 0);
  if (total > ZIP_MAX)
    throw plain(
      `That folder is too big to download as one ZIP (2 GB at most). Download its files one at a time.`,
    );
  let got = 0,
    done = 0;
  const tell = () => onProgress?.({ got, total, done, count: want.length });
  tell();
  const read = new Array(want.length);
  // One file going wrong, or Stop, stops them all: nothing more is fetched
  // (and counted) for a ZIP that won't be made.
  const stop = new AbortController();
  const onStop = () => stop.abort(signal.reason);
  if (signal?.aborted) onStop();
  signal?.addEventListener('abort', onStop, { once: true });
  let next = 0;
  const work = async () => {
    while (next < want.length) {
      const i = next++;
      const { f } = want[i];
      if (stop.signal.aborted)
        throw stop.signal.reason || new DOMException('Stopped', 'AbortError');
      const r = await get(links.get(f.id), {
        signal: stop.signal,
        cache: 'no-store',
      });
      // Refused, or a picture in the file's place.
      if (r.status === 429 || /\/bandwidth-limit\.svg$/.test(r.url || ''))
        throw plain(
          'This workspace has used its bandwidth for the month, so the folder can’t be downloaded.',
        );
      if (r.status === 403 || r.status === 404) {
        skipped.push(f.path);
        read[i] = null;
        done++;
        tell();
        continue;
      }
      if (!r.ok)
        throw plain(
          `${baseName(f.path)} couldn’t be downloaded. Try again shortly.`,
        );
      read[i] = await readBody(r, (n) => {
        got += n;
        tell();
      });
      done++;
      tell();
    }
  };
  try {
    await Promise.all(
      Array.from({ length: Math.min(AT_ONCE, want.length) }, work),
    );
  } catch (e) {
    stop.abort(e);
    throw e;
  } finally {
    signal?.removeEventListener('abort', onStop);
  }
  const zip = zipWriter();
  const now = new Date();
  const kept = want
    .map((x, i) => ({ ...x, body: read[i] }))
    .filter((x) => x.body);
  // A folder is listed only when something in it is.
  for (const d of dirs)
    if (kept.some((x) => x.name.startsWith(d))) zip.add(d, null, 0, now);
  for (const x of kept) {
    const d = new Date(dateOf(x.f) || now);
    zip.add(x.name, x.body.blob, x.body.crc, isNaN(d) ? now : d);
  }
  return { blob: zip.blob(), zipped: kept.length, skipped };
}

/** Saves `blob` as `name` (the browser's own download). */
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
