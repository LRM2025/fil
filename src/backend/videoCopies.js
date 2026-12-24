import { useEffect, useRef, useState } from 'react';
import { supabase as db, uploadLarge } from './supabase.js';
import {
  VIDEO_SMALL,
  VIDEO_VIEW,
  VIDEO_COPYING,
  VIEW_RATE,
  wantsCopies,
  wantsView,
  copySize,
  copyRate,
  heavyVideo,
  copiesLeft,
} from '../../server/models.js';

/* A video's lighter copies, so the canvas loads a small one, the full view a
   better one and only a download the whole file: beside its file,
   <path>.small.mp4, which tiles play (at most SMALL px on its short side, no
   sound), and for a file much heavier than it needs to be <path>.view.mp4,
   which its full view plays (at most VIEW px, about VIEW_RATE at that, with its
   sound). Both H.264, so every browser plays them. A download is the file
   itself.

   A studio tab makes them, one video at a time, newest first, while the tab is
   in view, with Mediabunny: from the file itself when this browser just
   uploaded it (keepSource), with nothing fetched; else the file is read from
   its link once, onto this browser's own disk , and both are made from there. A
   copy is written to that disk as it's made, then uploaded a piece at a time.
   One browser at a time makes a video's copies: it leaves a note beside the
   file (<path>.copying) while it does, and a note older than STALE is taken for
   given up. A copy another tab made meanwhile is looked for first, so it's
   never made again. A video this browser can't read is left as it is. */

const SMALL = 480,
  VIEW = 1080;
// Bits a second at 854 × 480 for the small copy (at 1920 × 1080 the view
// copy's VIEW_RATE), scaled to each copy's own size (copyRate).
const SMALL_RATE = 900000;
// How long a note that someone's making copies holds.
const STALE = 3 * 3600 * 1000;
// How long a just-uploaded file is kept to make them from.
const KEEP = 3 * 3600 * 1000;
// Rest between one video and the next.
const PAUSE = 4000;

// Storage path → { blob, at }: files this browser just uploaded.
const sources = new Map();
/** Keeps video file `blob`, just uploaded to `path`, to make its copies
    from. */
export function keepSource(path, blob) {
  if (!path || !(blob instanceof Blob)) return;
  const at = Date.now();
  for (const [k, s] of sources) if (at - s.at > KEEP) sources.delete(k);
  sources.set(path, { blob, at });
}

/** Whether this browser can make copies: it encodes video and has a disk
    of its own for them. */
export const canCopy = () =>
  typeof VideoEncoder !== 'undefined' &&
  !!globalThis.navigator?.storage?.getDirectory &&
  'createWritable' in (globalThis.FileSystemFileHandle?.prototype || {}) &&
  !navigator.connection?.saveData;

// The note that this browser is making `path`'s copies: 'mine' when it
// left it, 'stale' when one older than STALE is taken for given up, false
// when another browser is at it.
async function claim(files, path) {
  const note = new Blob([JSON.stringify({ at: new Date().toISOString() })], {
    type: 'text/plain',
  });
  const { error } = await files.upload(path + VIDEO_COPYING, note, {
    contentType: 'text/plain',
  });
  if (!error) return 'mine';
  if (!/exists|duplicate/i.test(error.message || '')) return false;
  const { data } = await files.info(path + VIDEO_COPYING).catch(() => ({}));
  const at = Date.parse(
    data?.lastModified || data?.updatedAt || data?.createdAt || '',
  );
  return at && Date.now() - at > STALE ? 'stale' : false;
}

// The names beside `path` (its own folder's files that start as its name
// does): which of its copies are there.
async function beside(files, path) {
  const cut = path.lastIndexOf('/');
  const { data } = await files.list(path.slice(0, cut), {
    search: path.slice(cut + 1),
    limit: 100,
  });
  return new Set((data || []).map((o) => path.slice(0, cut + 1) + o.name));
}

// A file on this browser's own disk (the origin's private file system):
// { writable, file(), drop() }.
async function diskFile(name) {
  const dir = await navigator.storage.getDirectory();
  const handle = await dir.getFileHandle(name, { create: true });
  return {
    writable: await handle.createWritable(),
    file: () => handle.getFile(),
    drop: () => dir.removeEntry(name).catch(() => {}),
  };
}

// File `url` read onto the disk as `name`, all of it (counted as a
// download is): the file there, and its drop.
async function download(url, name) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error('The video couldn’t be read.');
  const disk = await diskFile(name);
  try {
    await res.body.pipeTo(disk.writable);
  } catch (e) {
    await disk.drop();
    throw e;
  }
  return { blob: await disk.file(), drop: disk.drop };
}

// Input `input`'s video made into a copy on the disk as `name`: `small`
// (no sound, SMALL px) or the view one (VIEW px, its sound as it is where
// it can be).
async function convert(mb, input, track, name, small) {
  const { w, h } = copySize(
    track.displayWidth,
    track.displayHeight,
    small ? SMALL : VIEW,
  );
  const bitrate = small
    ? copyRate(w, h, SMALL_RATE, 854 * 480)
    : copyRate(w, h, VIEW_RATE, 1920 * 1080);
  const disk = await diskFile(name);
  try {
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: false }),
      target: new mb.StreamTarget(
        new WritableStream({
          write: (c) =>
            disk.writable.write({
              type: 'write',
              position: c.position,
              data: c.data,
            }),
          close: () => disk.writable.close(),
          abort: () => disk.writable.abort(),
        }),
        { chunked: true },
      ),
    });
    const conv = await mb.Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: {
        width: w,
        height: h,
        fit: 'contain',
        codec: 'avc',
        bitrate,
        forceTranscode: true,
      },
      audio: small ? { discard: true } : undefined,
    });
    if (!conv.isValid) throw new Error('This video can’t be copied here.');
    await conv.execute();
    return { blob: await disk.file(), drop: disk.drop };
  } catch (e) {
    await disk.drop();
    throw e;
  }
}

// Copy `blob` uploaded to `path`, a piece at a time. One there already
// (another browser's) is as good.
async function put(path, blob) {
  try {
    await uploadLarge('library', path, {
      size: blob.size,
      type: 'video/mp4',
      read: async (o, n) =>
        new Uint8Array(await blob.slice(o, o + n).arrayBuffer()),
    });
  } catch (e) {
    if (!/exists|duplicate|409/i.test(`${e.message || ''} ${e.status || ''}`))
      throw e;
  }
}

/** Makes video `asset`'s missing copies (its `small` and `view` links
    signed to null: not there) and uploads them. Resolves to whether any
    is there now that its links don't show: made here, or by another tab
    since they were signed. */
export async function makeCopies(asset) {
  const path = asset.storage_path;
  const files = db.storage.from('library');
  // Not heard: made as before, from what its links say.
  const there = await beside(files, path).catch(() => new Set());
  const { found, small, view } = copiesLeft(asset, there);
  if (!small && !view) return found;
  const mine = await claim(files, path);
  if (!mine) return found;
  const mb = await import('mediabunny');
  const temp = [],
    inputs = [];
  const open = (source) => {
    const input = new mb.Input({ source, formats: mb.ALL_FORMATS });
    inputs.push(input);
    return input;
  };
  try {
    let blob = sources.get(path)?.blob;
    // Looked at first (its start and index), so a video this browser
    // can't read isn't fetched whole.
    const look = open(
      blob ? new mb.BlobSource(blob) : new mb.UrlSource(asset.url),
    );
    const track = await look.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode()))
      throw new Error('This browser can’t read this video.');
    const secs = await look.computeDuration();
    const make = [];
    if (small) make.push(['small', path + VIDEO_SMALL]);
    if (
      view &&
      heavyVideo(
        asset.size_bytes,
        secs,
        track.displayWidth,
        track.displayHeight,
      )
    )
      make.push(['view', path + VIDEO_VIEW]);
    if (!make.length) return found;
    if (!blob) {
      // Read once, onto the disk, and made from there.
      const got = await download(asset.url, `fil-copy-${asset.id}`);
      temp.push(got);
      blob = got.blob;
    }
    for (const [kind, to] of make) {
      const input = open(new mb.BlobSource(blob));
      const copy = await convert(
        mb,
        input,
        await input.getPrimaryVideoTrack(),
        `fil-copy-${asset.id}-${kind}`,
        kind === 'small',
      );
      temp.push(copy);
      await put(to, copy.blob);
      await copy.drop();
    }
    sources.delete(path);
    return true;
  } finally {
    for (const input of inputs) input.dispose();
    for (const t of temp) await t.drop();
    files.remove([path + VIDEO_COPYING]).catch(() => {});
  }
}

/** Makes the copies `assets`' large videos don't have yet (wantsCopies),
    one at a time, newest first, while the tab is in view; `onSaved(asset)`
    hears of each. Only where the library can be added to (`can`). One that
    fails isn't tried again until the next visit. */
export function useVideoCopies(assets, { can, onSaved }) {
  const tried = useRef(new Set());
  const busy = useRef(false);
  const [turn, setTurn] = useState(0);
  const saved = useRef(onSaved);
  saved.current = onSaved;
  useEffect(() => {
    if (!can || busy.current || !canCopy()) return;
    const next = assets
      .filter(
        (a) =>
          wantsCopies(a) &&
          a.url &&
          !a.archived &&
          (a.small === null || (wantsView(a) && a.view === null)) &&
          !tried.current.has(a.id),
      )
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
    if (!next) return;
    if (document.visibilityState !== 'visible') {
      const back = () => setTurn((t) => t + 1);
      document.addEventListener('visibilitychange', back, { once: true });
      return () => document.removeEventListener('visibilitychange', back);
    }
    busy.current = true;
    tried.current.add(next.id);
    makeCopies(next)
      .then((ok) => ok && saved.current?.(next))
      .catch(() => {})
      .finally(() => {
        busy.current = false;
        setTimeout(() => setTurn((t) => t + 1), PAUSE);
      });
  }, [assets, can, turn]);
}
