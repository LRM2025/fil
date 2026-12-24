import { useEffect, useRef } from 'react';
import { BY_FILE, videoLink } from './videoLinks.js';
import { blobReader } from './resumableUpload.js';
import { audioLength } from './audioFiles.js';

/* Videos coming into the canvas (videoLinks.js). A node is a file node
   without its file yet while one comes, its `imp` saying where from and how
   far it's got (ImportDrop.jsx draws it); then it gets its file. Two ways
   in: the server fetches a Dropbox, Drive or plain video link
   (server/videoImport.js, telling the node itself), and a video file larger
   than an upload may be goes up from this tab a piece at a time. A YouTube
   or Vimeo link waits for its file to be uploaded. What this tab is
   bringing in stops when the tab goes; the node then says so
   (importState). */

// How often a node is told how far it's got, and kept fresh while it waits.
const TELL_MS = 2500;
const FRESH_MS = 20000;
const now = () => new Date().toISOString();

/** The ways in, for the canvas: `save(id, fields)` (the canvas's save),
    `nodeOf(id)` (a node's content now), `videoImport(op, payload)` (the
    server's), `importVideo(file, opts)` (Workspace.jsx: uploads it and has
    the server keep it), `toast`. Returns { begin, again, stop, upload, mine }. */
export function useVideoImports({
  save,
  nodeOf,
  videoImport,
  importVideo,
  toast,
}) {
  // What this tab is bringing in, by node: { stop }.
  const going = useRef(new Map());
  const deps = useRef();
  deps.current = { save, nodeOf, videoImport, importVideo, toast };

  /** Node `id`'s import changed by `patch`, and its other fields `more`. */
  const tell = (id, patch, more = {}) => {
    const c = deps.current.nodeOf(id);
    if (!c?.imp) return Promise.resolve(false);
    return deps.current.save(
      id,
      { ...more, imp: { ...c.imp, ...patch } },
      { quiet: true },
    );
  };
  /** Says how far node `id` has got at most every TELL_MS. */
  const teller = (id) => {
    let last = 0;
    return (patch) => {
      if (!going.current.has(id) || Date.now() - last < TELL_MS) return;
      last = Date.now();
      tell(id, { ...patch, at: now() });
    };
  };
  // While this tab brings something in, its nodes stay fresh between news.
  useEffect(() => {
    const t = setInterval(() => {
      for (const id of going.current.keys()) {
        const c = deps.current.nodeOf(id);
        if (c?.imp && Date.now() - Date.parse(c.imp.at || 0) > FRESH_MS)
          tell(id, { at: now() });
      }
    }, FRESH_MS / 2);
    return () => clearInterval(t);
  }, []);
  // A tab going away stops what it brings in.
  useEffect(() => () => going.current.forEach((g) => g.stop?.()), []);

  /** Keeps the file `asset` (a library row) on node `id`, its import done:
      in the same queue as what it said before, so nothing later undoes it. */
  const land = (id, asset, title) =>
    deps.current.save(id, {
      assetId: asset.id,
      name: String(title || asset.name || 'Video').slice(0, 60),
      imp: undefined,
    });
  const failed = (id, e) => {
    going.current.delete(id);
    return tell(id, {
      status: 'failed',
      err: String(e?.message || e || 'It couldn’t be brought in.').slice(
        0,
        300,
      ),
      at: now(),
    });
  };

  /** This tab uploads `file` (larger than an upload may be) into node `id`;
      `link`: the link it stands in for, kept as where it came from. */
  async function viaUpload(id, file, link = null) {
    const title =
      link?.title || file.name.replace(/\.(mp4|m4v|mov|webm)$/i, '');
    const say = teller(id);
    const stop = new AbortController();
    going.current.set(id, { stop: () => stop.abort() });
    await tell(id, {
      status: 'uploading',
      via: 'upload',
      got: 0,
      total: file.size,
      err: null,
      at: now(),
      ...(link ? {} : { title }),
    });
    try {
      const asset = await deps.current.importVideo(
        {
          name: file.name,
          size: file.size,
          type: file.type,
          read: blobReader(file),
          blob: file,
        },
        {
          source: link
            ? {
                from: 'file',
                url: link.url,
                ...(link.title ? { title: link.title } : {}),
              }
            : { from: 'file' },
          seconds: await audioLength(file),
          title,
          onProgress: (sent, total) =>
            say({ status: 'uploading', got: sent, total }),
          signal: stop.signal,
        },
      );
      going.current.delete(id);
      await land(id, asset, title);
    } catch (e) {
      if (stop.signal.aborted) return;
      await failed(id, e);
    }
  }

  /** The server brings link `v` into node `id`, telling the node itself. */
  async function viaServer(id, v) {
    try {
      const c = deps.current.nodeOf(id);
      await tell(id, { status: 'queued', via: 'server', err: null, at: now() });
      const look = await deps.current.videoImport('look', { url: v.url });
      if (look.byFile)
        return tell(id, {
          status: 'file',
          title: look.title || c?.imp?.title || '',
          by: look.by || '',
          thumb: look.thumb || c?.imp?.thumb || null,
          at: now(),
        });
      if (look.title)
        await tell(
          id,
          { title: look.title, total: look.size || 0 },
          { name: look.title.slice(0, 60) },
        );
      await deps.current.videoImport('start', { url: v.url, item: id });
    } catch (e) {
      await tell(id, { status: 'failed', err: e.message || '', at: now() });
    }
  }

  /** Starts bringing the video into node `id` (just placed, its `imp` set):
      the way its link (or `file`) comes in. */
  async function begin(id, { file = null } = {}) {
    const c = deps.current.nodeOf(id);
    if (!c?.imp) return;
    const v = c.imp.url ? videoLink(c.imp.url) : null;
    if (file)
      return viaUpload(
        id,
        file,
        v ? { url: v.url, title: c.imp.title || '' } : null,
      );
    if (!v) return;
    if (BY_FILE.includes(v.from))
      return tell(id, { status: 'file', at: now() });
    return viaServer(id, v);
  }

  return {
    begin,
    /** Tries node `id` again (after it failed or stopped). */
    again: (id) => {
      const c = deps.current.nodeOf(id);
      if (!c?.imp || going.current.has(id)) return;
      if (!c.imp.url)
        return deps.current.toast('Choose the file again to bring it in.', {
          quiet: true,
        });
      return begin(id);
    },
    /** Stops node `id`'s video coming in. */
    stop: (id) => {
      const c = deps.current.nodeOf(id);
      const g = going.current.get(id);
      going.current.delete(id);
      g?.stop?.();
      if (c?.imp?.via === 'server')
        deps.current.videoImport('stop', { item: id }).catch(() => {});
      return tell(id, { status: 'stopped', at: now() });
    },
    /** Uploads `file` into node `id` instead (a link that waits for its file). */
    upload: (id, file) => (going.current.has(id) ? null : begin(id, { file })),
    /** Whether this tab is bringing node `id`'s video in. */
    mine: (id) => going.current.has(id),
  };
}
