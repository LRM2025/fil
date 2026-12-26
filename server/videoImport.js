import { randomUUID } from 'node:crypto';
import { take, uuid, insertAsset } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { openLink, refusalFor, dispositionName } from './fetchLink.js';
import { lengthIn } from './realLength.js';
import { previewOf } from './linkPreview.js';
import {
  videoLink,
  fetchUrl,
  videoName,
  IMPORT_MAX,
  BY_FILE,
  trimMax,
} from '../src/backend/videoLinks.js';
import { uploadResumable } from '../src/backend/resumableUpload.js';

/* Videos brought in from a link by the server (src/backend/videoLinks.js):
   a Dropbox, Google Drive or plain video link. While it comes, its node is a file node without its file yet
   (as a recording node is before it's recorded), its `imp` saying where
   from and how far it's got; the studio action 'videoImport' looks at a
   link, starts bringing it in and stops it, and a background run streams
   the file into Storage a piece at a time (resumableUpload.js) as the
   service role, telling the node how far it's got, then gives the node its
   file. A run near a background run's 15 minutes hands the rest to
   a fresh run, which carries on from where Storage got to. */

const fail = (message, status = 400, extra) =>
  Object.assign(new Error(message), { status, ...(extra ? { extra } : {}) });
const VIDEO_TYPES =
  /^(video\/(mp4|quicktime|webm|x-m4v)|application\/octet-stream|binary\/octet-stream)$/;
// How often a run says how far it's got (and hears a Stop).
const TELL_MS = 3000;
// A run hands the rest to a fresh one past this (functions stop at 15 min).
const RUN_MS = 12.5 * 60 * 1000;

/** Canvas item `id` changed on its newest version (as the canvas's own
    saves do), `patch` a function of its content returning the new content,
    or null to leave it. The row after, or null when it's gone. */
export async function patchImport(admin, id, patch) {
  for (let i = 0; i < 4; i++) {
    const row = take(
      await admin
        .from('canvas_items')
        .select('id,content,version,deleted')
        .eq('id', id)
        .maybeSingle(),
    );
    if (!row || row.deleted) return null;
    const content = patch(row.content);
    if (!content) return row;
    const done = take(
      await admin
        .from('canvas_items')
        .update({
          content,
          version: row.version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('version', row.version)
        .select('id,content,version'),
    );
    if (done.length) return done[0];
  }
  return null;
}

/** Whether node content `c` is a video still coming in. */
const coming = (c) =>
  c?.type === 'asset' && !!c.imp && typeof c.imp === 'object';
/** `c` with its import changed by `patch` (an object). */
const withImp = (c, patch) => ({ ...c, imp: { ...c.imp, ...patch } });

/** The node `id` on canvas `canvasId` of workspace `ws` that a video is
    coming into. */
async function importNode(admin, ws, canvasId, id) {
  if (!uuid(id)) throw fail('Invalid import request.');
  const row = take(
    await admin
      .from('canvas_items')
      .select('id,content,version,deleted')
      .eq('id', id)
      .eq('canvas_id', canvasId)
      .eq('workspace_id', ws)
      .maybeSingle(),
  );
  if (!row || row.deleted || !coming(row.content))
    throw fail('That video isn’t coming in on this canvas.', 404);
  return row;
}

/** What the file at `href` is, from its first byte: { size, type, name,
    url }. Throws what to tell the person when it isn't a video Fil can
    bring in. `from`: the link's kind, for what to say. */
export async function probeVideo(href, from, { open = openLink } = {}) {
  const res = await open(href, {
    range: 'bytes=0-0',
    signal: AbortSignal.timeout(10000),
  });
  res.destroy?.();
  const h = res.headers || {};
  if (res.statusCode !== 200 && res.statusCode !== 206)
    throw fail(
      refusalFor(res.statusCode, h, new URL(res.url || href).hostname),
    );
  const type = String(h['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (/^text\/html/.test(type))
    throw fail(
      from === 'drive'
        ? 'That Drive video isn’t shared with anyone who has the link. Share it that way in Drive, then paste the link again.'
        : from === 'dropbox'
          ? 'That Dropbox link needs a sign-in. Share it as a link anyone can open, then paste it again.'
          : 'That link opens a web page, not a video file.',
    );
  const range = /\/(\d+)\s*$/.exec(String(h['content-range'] || ''));
  const size = range
    ? Number(range[1])
    : res.statusCode === 200
      ? Number(h['content-length']) || 0
      : 0;
  const name =
    dispositionName(h['content-disposition'] || '') ||
    decodeURIComponent(
      new URL(res.url || href).pathname.split('/').pop() || '',
    );
  if (!VIDEO_TYPES.test(type) && !/\.(mp4|m4v|mov|webm)$/i.test(name))
    throw fail(
      'That link isn’t a video file Fil can bring in (MP4, MOV or WebM).',
    );
  if (!size)
    throw fail(
      'That link doesn’t say how large its video is, so it can’t be brought in. Download it and drop it in instead.',
    );
  if (size > IMPORT_MAX)
    throw fail(
      'That video is over 5 GB. Trim or compress it, then bring it in.',
    );
  return { size, type, name, url: res.url || href };
}

/** A video file's MIME type as the library keeps it. */
const mimeOf = (type, name) =>
  /quicktime|\.mov$/i.test(type + ' ' + name)
    ? 'video/quicktime'
    : /webm/i.test(type + ' ' + name)
      ? 'video/webm'
      : 'video/mp4';

/** Whether `user` may bring a video into workspace `ws`: its editors. */
async function importer(scoped, admin, user, ws, canvasId) {
  const access = await accessIn(scoped, admin, user, ws);
  if (!access.role) throw fail('You don’t have access to this canvas.', 403);
  if (!canEdit(access.role))
    throw fail('Only editors of this workspace can bring videos in.', 403);
  return access;
}

const clip = (t, n) =>
  String(t || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/** A stored file's size and type (Storage's own, never the browser's). */
async function objectFacts(admin, path) {
  const files = admin.storage.from('library');
  if (typeof files.info === 'function') {
    const { data } = await files.info(path).catch(() => ({}));
    if (data)
      return {
        size: Number(data.size ?? data.metadata?.size) || 0,
        type: String(
          data.contentType ??
            data.content_type ??
            data.metadata?.mimetype ??
            '',
        ),
      };
  }
  const at = path.lastIndexOf('/');
  const { data } = await files.list(path.slice(0, at), {
    search: path.slice(at + 1),
  });
  const f = (data || []).find((x) => x.name === path.slice(at + 1));
  return f
    ? {
        size: Number(f.metadata?.size) || 0,
        type: String(f.metadata?.mimetype || ''),
      }
    : null;
}
/** Where a video came from, as an asset keeps it (at most 4 KB). */
const sourceOf = (s = {}) => {
  const from = [
    'youtube',
    'vimeo',
    'dropbox',
    'drive',
    'link',
    'file',
  ].includes(s.from)
    ? s.from
    : 'file';
  const url =
    typeof s.url === 'string' && /^https:\/\//.test(s.url) && s.url.length < 600
      ? s.url
      : null;
  return {
    from,
    ...(url ? { url } : {}),
    ...(s.title ? { title: clip(s.title, 200) } : {}),
    ...(s.by ? { by: clip(s.by, 120) } : {}),
    ...(typeof s.id === 'string' && /^[\w-]{1,40}$/.test(s.id)
      ? { id: s.id }
      : {}),
  };
};

/** Video `id` of workspace `ws` that was brought in (it has a `source`),
    a trim being made of it: its row, or a refusal. */
async function trimmedFrom(admin, ws, id) {
  const a = uuid(id)
    ? take(
        await admin
          .from('assets')
          .select('id,kind,size_bytes,source')
          .eq('id', id)
          .eq('workspace_id', ws)
          .maybeSingle(),
      )
    : null;
  if (!a || a.kind !== 'video' || !a.source)
    throw fail(
      'Only a trim of a video brought in can be kept this large.',
      409,
    );
  return a;
}

const NEEDS_FILE =
  'YouTube and Vimeo videos can’t be brought in by link. Download the video, then drop its file on the canvas.';
/** The studio's 'videoImport' action, for editors of the workspace:
    - look: what link `url` is, whether the server brings it in ({ from,
      byFile (it can't: YouTube, Vimeo), size, title }); start: the server
      brings it into node `item`: { job }; stop (`item`).
    - keep: a video this tab uploaded, at `path`, kept as a library video
      with `source` and `seconds`, node `item` given it: { asset }. With
      `of`, a trim of video `of`, which was brought in: up to trimMax of
      its size, kept with its source. */
export async function videoImportRequest(
  admin,
  scoped,
  user,
  body,
  { startCode, fetch: get = fetch, open = openLink } = {},
) {
  const ws = body.workspaceId;
  const canvasId = body.canvasId ?? null;
  if (!uuid(ws) || (canvasId !== null && !uuid(canvasId)))
    throw fail('Invalid import request.');
  await importer(scoped, admin, user, ws, canvasId);
  if (body.op === 'keep') {
    const path = String(body.path || '');
    const parts = path.split('/');
    if (
      parts.length !== 3 ||
      parts[0] !== ws ||
      !uuid(parts[1]) ||
      !/^[\w.-]{1,200}$/.test(parts[2])
    )
      throw fail('Invalid import request.');
    // One already in the library isn't an upload waiting to be kept:
    // refusing it below would delete it.
    if (
      take(
        await admin
          .from('assets')
          .select('id')
          .eq('storage_path', path)
          .limit(1),
      )?.length
    )
      throw fail('That file is already in the library.', 409);
    const facts = await objectFacts(admin, path);
    if (!facts?.size)
      throw fail('The video didn’t finish uploading. Try again.', 409);
    const drop = async (why, status = 409) => {
      await admin.storage.from('library').remove([path]);
      throw fail(why, status);
    };
    if (facts.size > IMPORT_MAX)
      await drop(
        'That video is over 5 GB. Trim or compress it, then bring it in.',
      );
    if (facts.type && !/^video\/|^application\/octet-stream$/.test(facts.type))
      await drop('That file isn’t a video Fil can bring in.');
    const of = body.of
      ? await trimmedFrom(admin, ws, body.of).catch((e) => drop(e.message))
      : null;
    if (of && facts.size > trimMax(of.size_bytes))
      await drop('That trim is larger than the video it came from.');
    const seconds = Number(body.seconds);
    const name = videoName(body.name || parts[2]).slice(0, 200);
    const type = /quicktime|\.mov$/i.test(facts.type + ' ' + name)
      ? 'video/quicktime'
      : /webm/i.test(facts.type + ' ' + name)
        ? 'video/webm'
        : 'video/mp4';
    // (What the page says only when the file doesn't, to show it: a price
    // never goes by that, realLength.js withRealLengths.)
    const duration =
      (await lengthOf(admin, path, facts.size, get).catch(() => null)) ||
      (seconds > 0 && seconds <= 86400 ? Math.round(seconds * 1000) : null);
    const added = await insertAsset(
      admin,
      {
        workspace_id: ws,
        project_id: null,
        name,
        kind: 'video',
        storage_path: path,
        mime_type: type,
        size_bytes: facts.size,
        created_by: user.id,
        source: of
          ? { ...sourceOf(of.source), of: of.id }
          : sourceOf(body.source),
        ...(duration ? { duration_ms: duration } : {}),
      },
      { select: '*' },
    );
    if (added.error)
      await drop('The video came in but couldn’t be kept. Try again.', 500);
    if (canvasId && uuid(body.item))
      await patchImport(admin, body.item, (c) => {
        if (!coming(c)) return null;
        const { imp, ...rest } = c;
        return {
          ...rest,
          assetId: added.data.id,
          name: String(body.title || name).slice(0, 60),
        };
      }).catch(() => null);
    return { asset: added.data };
  }
  if (!canvasId) throw fail('Invalid import request.');
  if (body.op === 'stop') {
    await importNode(admin, ws, canvasId, body.item);
    await patchImport(admin, body.item, (c) =>
      coming(c) && !['failed', 'stopped'].includes(c.imp.status)
        ? withImp(c, { status: 'stopped', at: new Date().toISOString() })
        : null,
    );
    return { stopped: true };
  }
  if (body.op !== 'look' && body.op !== 'start')
    throw fail('Invalid import request.');
  const v = videoLink(body.url);
  if (!v) throw fail('That isn’t a video link Fil can bring in.');
  // What the server can't fetch.
  const byFile = BY_FILE.includes(v.from);
  if (body.op === 'look' && byFile) {
    // Its title, channel and still, as its site's oEmbed has them.
    const p = await previewOf(v.url).catch(() => null);
    return {
      from: v.from,
      url: v.url,
      byFile: true,
      title: p?.title || '',
      by: p?.text || '',
      thumb: p?.image || null,
    };
  }
  if (byFile) throw fail(NEEDS_FILE, 409);
  // Its size, from the file itself.
  const got = await probeVideo(fetchUrl(v), v.from, { open });
  const title = got.name.replace(/\.(mp4|m4v|mov|webm)$/i, '');
  if (body.op === 'look')
    return { from: v.from, url: v.url, size: got.size, title };
  const row = await importNode(admin, ws, canvasId, body.item);
  const imp = row.content.imp;
  if (imp.url && imp.url !== v.url)
    throw fail('That import is for another link.');
  if (
    ['getting', 'queued'].includes(imp.status) &&
    imp.via === 'server' &&
    Date.now() - Date.parse(imp.at || 0) < 60e3
  )
    return { job: imp.job, going: true };
  const job = randomUUID();
  const now = new Date().toISOString();
  await patchImport(admin, row.id, (c) =>
    coming(c)
      ? withImp(c, {
          url: v.url,
          from: v.from,
          status: 'queued',
          via: 'server',
          job,
          total: got.size,
          at: now,
          got: 0,
          err: null,
        })
      : null,
  );
  try {
    await startCode({
      videoImport: { item: row.id, canvas: canvasId, ws, user: user.id, job },
    });
  } catch {
    await patchImport(admin, row.id, (c) =>
      coming(c) && c.imp.job === job
        ? withImp(c, { status: 'failed', err: 'It couldn’t start. Try again.' })
        : null,
    );
    throw fail('It couldn’t start. Try again.', 503);
  }
  return { job };
}

/** Reads stream `res` in order, from byte `start` on, as uploadResumable
    asks for it: the piece asked again after a dropped upload comes back as
    it was. */
export function streamReader(res, start = 0) {
  const it = res[Symbol.asyncIterator]();
  let pos = start,
    parts = [],
    held = 0,
    last = { at: -1, bytes: null };
  return async (offset, length) => {
    if (offset === last.at && last.bytes.length === length) return last.bytes;
    if (offset !== pos)
      throw new Error('The upload asked for bytes it already had.');
    while (held < length) {
      const { value, done } = await it.next();
      if (done) break;
      parts.push(value);
      held += value.length;
    }
    if (held < length)
      throw new Error('The link ended before the whole video came.');
    const all = parts.length === 1 ? parts[0] : Buffer.concat(parts, held);
    const bytes = all.subarray(0, length);
    const rest = all.subarray(length);
    parts = rest.length ? [rest] : [];
    held = rest.length;
    pos += length;
    last = { at: offset, bytes };
    return bytes;
  };
}

const service = () => ({
  authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
  apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
});
const storageUrl = () =>
  `${String(process.env.SUPABASE_URL).replace(/\/$/, '')}/storage/v1`;

/** How long stored video `path` (`size` bytes) runs, in ms, by what it holds
    (realLength.js: reading a video is priced by it); null when it can't be
    told. */
export async function lengthOf(admin, path, size, get) {
  const { data } = await admin.storage
    .from('library')
    .createSignedUrl(path, 600);
  if (!data?.signedUrl) return null;
  const read = async (a, b) => {
    const res = await get(data.signedUrl, {
      headers: { Range: `bytes=${a}-${b}` },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error('Storage didn’t answer.');
    return Buffer.from(await res.arrayBuffer());
  };
  const got = await lengthIn({ read, total: size }, { sound: true }).catch(
    () => null,
  );
  return got?.seconds ? Math.round(got.seconds * 1000) : null;
}

/** A background run bringing in import node `item`'s video (see the top). */
export async function runVideoImport(
  admin,
  payload,
  { again, fetch: get = fetch, open = openLink, now = Date.now } = {},
) {
  const { item, canvas, ws, user, job } = payload;
  const t0 = now();
  const row = take(
    await admin
      .from('canvas_items')
      .select('id,content,deleted,canvas_id,workspace_id')
      .eq('id', item)
      .maybeSingle(),
  );
  const c = row?.content;
  if (
    !row ||
    row.deleted ||
    row.canvas_id !== canvas ||
    row.workspace_id !== ws ||
    !coming(c) ||
    c.imp.job !== job ||
    !['queued', 'getting'].includes(c.imp.status)
  )
    return;
  const v = videoLink(c.imp.url);
  const ours = (x) => coming(x) && x.imp.job === job;
  const failed = async (err) => {
    await patchImport(admin, item, (x) =>
      ours(x)
        ? withImp(x, { status: 'failed', err, at: new Date().toISOString() })
        : null,
    );
  };
  const stop = new AbortController();
  let tus = payload.resume?.tus || null;
  let got = 0;
  try {
    if (!v || BY_FILE.includes(v.from)) throw fail(NEEDS_FILE);
    // Where its bytes come from, and what they are.
    const href = fetchUrl(v),
      title = c.imp.title || '';
    const meta = payload.resume?.size
      ? payload.resume
      : await probeVideo(href, v.from, { open });
    const size = meta.size;
    const name = videoName(
      title || meta.name,
      v.from === 'drive' ? 'Drive video' : 'video',
    );
    const type = mimeOf(meta.type || '', meta.name || name);
    const path =
      payload.resume?.path ||
      `${ws}/${randomUUID()}/${name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    // Carrying on: from where Storage has it.
    let from = 0;
    if (tus) {
      const res = await get(tus, {
        method: 'HEAD',
        headers: { 'Tus-Resumable': '1.0.0', ...service() },
      });
      if (!res.ok) throw fail('The upload from before is gone. Try again.');
      from = Number(res.headers.get('upload-offset')) || 0;
    }
    const src = await open(href, {
      signal: stop.signal,
      ...(from ? { range: `bytes=${from}-` } : {}),
    });
    if (src.statusCode !== (from ? 206 : 200)) {
      src.destroy?.();
      throw fail(
        refusalFor(
          src.statusCode,
          src.headers || {},
          new URL(src.url || href).hostname,
        ),
      );
    }
    let told = 0,
      handed = false;
    const tell = async () => {
      const left = await patchImport(admin, item, (x) =>
        ours(x) && x.imp.status !== 'stopped'
          ? withImp(x, {
              status: 'getting',
              got,
              total: size,
              title: x.imp.title || title,
              at: new Date().toISOString(),
            })
          : null,
      );
      if (!left || !ours(left.content) || left.content.imp.status === 'stopped')
        stop.abort(new Error('stopped'));
    };
    const upload = uploadResumable({
      storageUrl: storageUrl(),
      bucket: 'library',
      path,
      size,
      type,
      read: streamReader(src, from),
      headers: async () => service(),
      onStart: (at) => (tus = at),
      onProgress: (sent) => {
        got = sent;
        if (now() - told > TELL_MS) {
          told = now();
          tell().catch(() => {});
        }
        // It's had its time: the rest goes to a fresh run.
        if (again && now() - t0 > RUN_MS && sent < size && tus) {
          handed = true;
          stop.abort(new Error('later'));
        }
      },
      signal: stop.signal,
      resume: tus || undefined,
      fetch: get,
    });
    try {
      await upload;
    } catch (e) {
      src.destroy?.();
      if (handed) {
        await patchImport(admin, item, (x) =>
          ours(x)
            ? withImp(x, {
                status: 'getting',
                got,
                total: size,
                at: new Date().toISOString(),
              })
            : null,
        );
        await again({
          videoImport: {
            item,
            canvas,
            ws,
            user,
            job,
            resume: { tus, path, size, type, name },
          },
        });
        return;
      }
      if (stop.signal.aborted) return;
      throw e.status
        ? fail(
            e.status === 413
              ? 'That video is larger than Storage takes. Raise the upload limit, or trim it first.'
              : 'Storage didn’t take the video. Try again.',
          )
        : e;
    }
    const duration = await lengthOf(admin, path, size, get).catch(() => null);
    const source = {
      from: v.from,
      url: v.url,
      ...(title ? { title: title.slice(0, 200) } : {}),
    };
    const added = await insertAsset(
      admin,
      {
        workspace_id: ws,
        project_id: null,
        name: name.slice(0, 200),
        kind: 'video',
        storage_path: path,
        mime_type: type,
        size_bytes: size,
        created_by: user,
        source,
        ...(duration ? { duration_ms: duration } : {}),
      },
      { select: 'id,name' },
    );
    if (added.error) {
      await admin.storage.from('library').remove([path]);
      throw fail(
        /size_bytes|source/.test(added.error.message || '')
          ? 'Bringing in large videos needs the latest database update.'
          : 'The video came in but couldn’t be kept. Try again.',
      );
    }
    await patchImport(admin, item, (x) => {
      if (!ours(x)) return null;
      const { imp, ...rest } = x;
      return {
        ...rest,
        assetId: added.data.id,
        name: (added.data.name || 'Video').slice(0, 60),
      };
    });
  } catch (e) {
    if (stop.signal.aborted && !e.status) return;
    await failed(
      e.safe || e.status ? e.message : 'It couldn’t be brought in. Try again.',
    ).catch(() => {});
  }
}
