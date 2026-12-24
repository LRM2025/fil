import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import {
  mkdir,
  open,
  rename,
  rm,
  stat,
  copyFile,
  appendFile,
  readFile,
  writeFile,
  readdir,
} from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import sharp from 'sharp';
import { asRole } from './database.js';
import { json, readBody } from './reply.js';
import { readToken, signToken } from './tokens.js';

/* Stored files: Supabase Storage's API over a folder on this computer. A
   file's name lives only in the database (storage.objects, whose access
   rules say who may read or write it); on disk it goes by its row's id, so
   no name can reach outside the folder. */

const MOST = 2 * 1024 * 1024 * 1024;
const NAME_MOST = 1024;
const HOUR = 3600;
const DAY = 24 * HOUR;
const missing = () =>
  json(
    { statusCode: '404', error: 'not_found', message: 'Object not found' },
    400,
  );
const refused = (message, statusCode = '400', status = 400) =>
  json({ statusCode, error: message, message }, status);
const goodName = (n) =>
  typeof n === 'string' &&
  n.length > 0 &&
  n.length <= NAME_MOST &&
  !n.startsWith('/') &&
  !/(^|\/)\.\.?(\/|$)|[\u0000-\u001f]/.test(n);
const splitPath = (path) => {
  const i = path.indexOf('/');
  return i > 0 ? [path.slice(0, i), path.slice(i + 1)] : [path, ''];
};
// Every file opened by its address is in a sandbox with an origin of its own,
// whatever its type says, so a stored page can't act as Fil. (A picture or a
// video in a page isn't changed by it.)
const open_ = {
  'access-control-allow-origin': '*',
  'x-content-type-options': 'nosniff',
  'cross-origin-resource-policy': 'cross-origin',
  'content-security-policy': 'sandbox allow-scripts allow-forms allow-popups',
};

export function storageApi(db, home) {
  const fileAt = (id) => home.at('files', id.slice(0, 2), id);
  const uploadAt = (id) => home.at('uploads', id);
  const uploads = new Map(); // resumable uploads under way

  /** The row of `bucket`/`name` as `who` may see it, or null. */
  const rowOf = (who, bucket, name) =>
    asRole(
      db,
      who,
      async (tx) =>
        (
          await tx.query(
            'select id, name, bucket_id, metadata, created_at, updated_at from storage.objects where bucket_id = $1 and name = $2',
            [bucket, name],
          )
        ).rows[0] || null,
    );

  /** Puts the file at `temp` in place as `bucket`/`name`. The row is written
      as `who`, so the access rules decide. */
  async function place(
    who,
    bucket,
    name,
    temp,
    { type, upsert = false, size },
  ) {
    if (!goodName(name))
      return refused(
        'Invalid key: ' + String(name).slice(0, 100),
        'InvalidKey',
      );
    const meta = JSON.stringify({
      size,
      mimetype: type || 'application/octet-stream',
      cacheControl: 'max-age=3600',
    });
    let old = null;
    let id;
    try {
      id = await asRole(db, who, async (tx) => {
        const had = (
          await tx.query(
            'select id from storage.objects where bucket_id = $1 and name = $2',
            [bucket, name],
          )
        ).rows[0];
        if (had && !upsert)
          throw Object.assign(new Error('The resource already exists'), {
            code: '23505',
          });
        if (had) {
          // A new id, so whoever is reading the old bytes finishes with them.
          old = had.id;
          await tx.query('delete from storage.objects where id = $1', [had.id]);
        }
        const next = randomUUID();
        await tx.query(
          'insert into storage.objects(id, bucket_id, name, owner, owner_id, metadata) values($1, $2, $3, $4, $5, $6)',
          [
            next,
            bucket,
            name,
            who === 'service' ? null : who,
            who === 'service' ? null : who,
            meta,
          ],
        );
        await mkdir(dirname(fileAt(next)), { recursive: true, mode: 0o700 });
        await rename(temp, fileAt(next));
        return next;
      });
    } catch (e) {
      await rm(temp, { force: true });
      if (e.code === '23505')
        return refused('The resource already exists', '409');
      if (e.code === '42501')
        return refused('new row violates row-level security policy', '403');
      if (e.code === '23503') return refused('Bucket not found', '404');
      throw e;
    }
    if (old) await rm(fileAt(old), { force: true });
    return json({ Id: id, Key: `${bucket}/${name}` });
  }

  /** Writes a request's body to a file of its own: { temp, size }, or null
      when it's too large. */
  async function spool(request) {
    const temp = uploadAt(randomUUID());
    let size = 0;
    const out = createWriteStream(temp, { mode: 0o600 });
    try {
      await pipeline(
        request.body ? Readable.fromWeb(request.body) : Readable.from([]),
        async function* (source) {
          for await (const part of source) {
            size += part.length;
            if (size > MOST)
              throw Object.assign(new Error('Too large'), { tooLarge: true });
            yield part;
          }
        },
        out,
      );
    } catch (e) {
      await rm(temp, { force: true });
      if (e.tooLarge) return null;
      throw e;
    }
    return { temp, size };
  }

  /** The file inside a multipart form, as a browser sends one: its fields
      come first and the file last. { temp, size, type } or null. */
  async function fileInForm(spooled, contentType) {
    const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
    const mark =
      boundary && Buffer.from('--' + (boundary[1] || boundary[2]).trim());
    if (!mark) return null;
    const handle = await open(spooled.temp, 'r');
    try {
      const head = Buffer.alloc(Math.min(spooled.size, 64 * 1024));
      await handle.read(head, 0, head.length, 0);
      let at = head.indexOf(mark);
      while (at >= 0) {
        const end = head.indexOf('\r\n\r\n', at);
        if (end < 0) return null;
        const headers = head.toString('utf8', at + mark.length, end);
        const from = end + 4;
        if (/filename=/i.test(headers)) {
          const tail = Buffer.alloc(Math.min(spooled.size, mark.length + 16));
          await handle.read(tail, 0, tail.length, spooled.size - tail.length);
          const close = tail.lastIndexOf(
            Buffer.concat([Buffer.from('\r\n'), mark, Buffer.from('--')]),
          );
          if (close < 0) return null;
          const to = spooled.size - tail.length + close;
          const temp = uploadAt(randomUUID());
          if (to > from)
            await pipeline(
              createReadStream(spooled.temp, { start: from, end: to - 1 }),
              createWriteStream(temp, { mode: 0o600 }),
            );
          else await writeFile(temp, '', { mode: 0o600 });
          return {
            temp,
            size: to - from,
            type: /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1].trim(),
          };
        }
        at = head.indexOf(mark, from);
      }
      return null;
    } finally {
      await handle.close();
      await rm(spooled.temp, { force: true });
    }
  }

  async function receive(request, who, bucket, name, upsert) {
    if (Number(request.headers.get('content-length')) > MOST)
      return refused(
        'The object exceeded the maximum allowed size',
        '413',
        413,
      );
    const contentType = request.headers.get('content-type') || '';
    const spooled = await spool(request);
    if (!spooled)
      return refused(
        'The object exceeded the maximum allowed size',
        '413',
        413,
      );
    const file = /^multipart\/form-data/i.test(contentType)
      ? await fileInForm(spooled, contentType)
      : { ...spooled, type: contentType };
    if (!file) return refused('No file in the request');
    return place(who, bucket, name, file.temp, {
      type: file.type,
      size: file.size,
      upsert,
    });
  }

  /** A stored picture at another size, made once and kept. */
  async function thumb(row, t) {
    const key = createHash('sha256')
      .update(row.id + JSON.stringify(t))
      .digest('hex');
    const at = home.at('thumbs', key);
    const had = await readFile(at).catch(() => null);
    if (had) return had;
    const made = await sharp(fileAt(row.id), {
      animated: /gif|webp/.test(row.metadata.mimetype),
      limitInputPixels: 268402689,
    })
      .rotate()
      .resize({
        width: t.width,
        height: t.height,
        fit: t.resize || 'cover',
        withoutEnlargement: true,
      })
      .webp({ quality: t.quality || 80 })
      .toBuffer();
    await writeFile(at, made, { mode: 0o600 });
    return made;
  }

  async function send(
    request,
    row,
    { transform = null, download = null, cache = 'private, max-age=3600' } = {},
  ) {
    const type = row.metadata?.mimetype || 'application/octet-stream';
    const headers = {
      ...open_,
      'cache-control': cache,
      etag: `"${row.id}"`,
      'last-modified': new Date(row.updated_at).toUTCString(),
    };
    if (download != null)
      headers['content-disposition'] =
        `attachment; filename*=UTF-8''${encodeURIComponent(download || row.name.split('/').pop())}`;
    if (transform && /^image\/(?!svg)/.test(type)) {
      const made = await thumb(row, transform).catch(() => null);
      if (made)
        return new Response(request.method === 'HEAD' ? null : made, {
          headers: {
            ...headers,
            etag: `"${row.id}-${made.length}"`,
            'content-type': 'image/webp',
            'content-length': String(made.length),
          },
        });
    }
    const path = fileAt(row.id);
    const size = (await stat(path).catch(() => null))?.size;
    if (size == null) return missing();
    headers['content-type'] = type;
    headers['accept-ranges'] = 'bytes';
    if (request.headers.get('if-none-match') === headers.etag)
      return new Response(null, { status: 304, headers });
    let from = 0;
    let to = size - 1;
    let status = 200;
    const range = /^bytes=(\d*)-(\d*)$/.exec(
      request.headers.get('range') || '',
    );
    if (range && (range[1] || range[2])) {
      from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      if (range[1] && range[2]) to = Math.min(to, Number(range[2]));
      if (from > to || from >= size)
        return new Response(null, {
          status: 416,
          headers: { ...headers, 'content-range': `bytes */${size}` },
        });
      status = 206;
      headers['content-range'] = `bytes ${from}-${to}/${size}`;
    }
    headers['content-length'] = String(Math.max(0, to - from + 1));
    if (request.method === 'HEAD' || !size)
      return new Response(null, { status, headers });
    return new Response(
      Readable.toWeb(createReadStream(path, { start: from, end: to })),
      { status, headers },
    );
  }

  const cleanTransform = (t) => {
    if (!t || typeof t !== 'object') return null;
    const out = {};
    for (const k of ['width', 'height', 'quality'])
      if (Number(t[k]) > 0 && Number(t[k]) <= 4000)
        out[k] = Math.round(Number(t[k]));
    if (['cover', 'contain', 'fill'].includes(t.resize))
      out.resize = t.resize === 'contain' ? 'inside' : t.resize;
    return out.width || out.height ? out : null;
  };
  const linkTo = (row, seconds, transform) => {
    const token = signToken(
      'file',
      {
        url: `${row.bucket_id}/${row.name}`,
        ...(transform ? { t: transform } : {}),
      },
      Math.min(Math.max(Number(seconds) || HOUR, 1), 7 * DAY),
    );
    return `/object/sign/${encodeURI(`${row.bucket_id}/${row.name}`).replace(/[?#]/g, encodeURIComponent)}?token=${token}`;
  };

  /** Uploads of large files in pieces (the tus protocol). */
  async function resumable(request, url, who) {
    const id = url.pathname.split('/').pop();
    const base = { 'tus-resumable': '1.0.0' };
    if (request.method === 'POST') {
      const size = Number(request.headers.get('upload-length'));
      if (!Number.isInteger(size) || size < 0 || size > MOST)
        return refused(
          'The object exceeded the maximum allowed size',
          '413',
          413,
        );
      const meta = Object.fromEntries(
        (request.headers.get('upload-metadata') || '').split(',').map((p) => {
          const [k, v] = p.trim().split(' ');
          return [k, Buffer.from(v || '', 'base64').toString('utf8')];
        }),
      );
      if (!goodName(meta.objectName))
        return refused('Invalid key', 'InvalidKey');
      const next = randomUUID();
      await writeFile(uploadAt(next), '', { mode: 0o600 });
      uploads.set(next, {
        who,
        size,
        at: 0,
        bucket: meta.bucketName,
        name: meta.objectName,
        type: meta.contentType,
        upsert: request.headers.get('x-upsert') === 'true',
      });
      return new Response(null, {
        status: 201,
        headers: {
          ...base,
          location: `${url.origin}/storage/v1/upload/resumable/${next}`,
        },
      });
    }
    const u = uploads.get(id);
    if (!u || u.who !== who) return missing();
    if (request.method === 'HEAD')
      return new Response(null, {
        status: 200,
        headers: {
          ...base,
          'upload-offset': String(u.at),
          'upload-length': String(u.size),
          'cache-control': 'no-store',
        },
      });
    if (request.method === 'DELETE') {
      uploads.delete(id);
      await rm(uploadAt(id), { force: true });
      return new Response(null, { status: 204, headers: base });
    }
    if (request.method !== 'PATCH')
      return refused('Method not allowed', '405', 405);
    if (u.busy || Number(request.headers.get('upload-offset')) !== u.at)
      return refused('Upload offset does not match', '409', 409);
    u.busy = true;
    try {
      const part = await readBody(
        request,
        Math.min(u.size - u.at, 64 * 1024 * 1024),
      );
      if (!part) return refused('Too large', '413', 413);
      await appendFile(uploadAt(id), part);
      u.at += part.length;
    } finally {
      u.busy = false;
    }
    if (u.at === u.size) {
      uploads.delete(id);
      const done = await place(who, u.bucket, u.name, uploadAt(id), u);
      if (!done.ok) return done;
    }
    return new Response(null, {
      status: 204,
      headers: { ...base, 'upload-offset': String(u.at) },
    });
  }

  /** A request under /storage/v1/, as `who`. */
  async function storage(request, url, who) {
    const at = url.pathname.slice('/storage/v1/'.length);
    const method = request.method;
    if (at === 'upload/resumable' || at.startsWith('upload/resumable/'))
      return who === 'anon'
        ? refused('Unauthorized', '403', 403)
        : resumable(request, url, who);
    if (!at.startsWith('object/') && !at.startsWith('render/image/'))
      return refused('Not found', '404', 404);
    let path;
    try {
      path = decodeURIComponent(at.replace(/^object\/|^render\/image\//, ''));
    } catch {
      return refused('Invalid key');
    }
    const body = async () => {
      const raw = await readBody(request, 1024 * 1024);
      return raw?.length ? JSON.parse(raw.toString('utf8')) : {};
    };
    const read = method === 'GET' || method === 'HEAD';

    // Links anyone holding them may open.
    if (read && path.startsWith('sign/')) {
      const [bucket, name] = splitPath(path.slice(5));
      const claims = readToken('file', url.searchParams.get('token'));
      if (!claims || claims.url !== `${bucket}/${name}`)
        return refused('The link has expired or isn’t right', 'InvalidJWT');
      const row = await rowOf('service', bucket, name);
      return row
        ? send(request, row, {
            transform: claims.t,
            download: url.searchParams.get('download'),
          })
        : missing();
    }
    if (read && path.startsWith('public/')) {
      const [bucket, name] = splitPath(path.slice(7));
      // Of all the buckets, only people's own pictures and a page's files
      // are open to whoever has the address.
      const row =
        ['avatars', 'site-files'].includes(bucket) &&
        (await rowOf('service', bucket, name));
      return row
        ? send(request, row, {
            transform: cleanTransform(Object.fromEntries(url.searchParams)),
            download: url.searchParams.get('download'),
          })
        : missing();
    }
    if (method === 'PUT' && path.startsWith('upload/sign/')) {
      const [bucket, name] = splitPath(path.slice(12));
      const claims = readToken('upload', url.searchParams.get('token'));
      if (!claims || claims.url !== `${bucket}/${name}`)
        return refused('The link has expired or isn’t right', 'InvalidJWT');
      return receive(
        request,
        claims.who || 'service',
        bucket,
        name,
        !!claims.upsert,
      );
    }

    if (method === 'POST' && path.startsWith('upload/sign/')) {
      const [bucket, name] = splitPath(path.slice(12));
      if (who === 'anon' || !goodName(name))
        return refused('Unauthorized', '403', 403);
      const token = signToken(
        'upload',
        {
          url: `${bucket}/${name}`,
          who,
          upsert: request.headers.get('x-upsert') === 'true',
        },
        2 * HOUR,
      );
      return json({
        url: `/object/upload/sign/${encodeURI(`${bucket}/${name}`).replace(/[?#]/g, encodeURIComponent)}?token=${token}`,
        token,
      });
    }
    if (method === 'POST' && path.startsWith('sign/')) {
      const [bucket, name] = splitPath(path.slice(5));
      const b = await body();
      const t = cleanTransform(b.transform);
      if (Array.isArray(b.paths)) {
        const names = b.paths
          .filter((p) => typeof p === 'string')
          .slice(0, 1000);
        const rows = await asRole(
          db,
          who,
          async (tx) =>
            (
              await tx.query(
                'select id, name, bucket_id from storage.objects where bucket_id = $1 and name = any($2::text[])',
                [bucket, names],
              )
            ).rows,
        );
        const by = new Map(rows.map((r) => [r.name, r]));
        return json(
          b.paths.map((p) =>
            by.has(p)
              ? {
                  path: p,
                  signedURL: linkTo(by.get(p), b.expiresIn, t),
                  error: null,
                }
              : {
                  path: p,
                  signedURL: null,
                  error:
                    'Either the object does not exist or you do not have access to it',
                },
          ),
        );
      }
      const row = await rowOf(who, bucket, name);
      return row ? json({ signedURL: linkTo(row, b.expiresIn, t) }) : missing();
    }
    if (method === 'POST' && path.startsWith('list/')) {
      const bucket = path.slice(5);
      const b = await body();
      const prefix = b.prefix ? String(b.prefix).replace(/\/+$/, '') + '/' : '';
      const rows = await asRole(
        db,
        who,
        async (tx) =>
          (
            await tx.query(
              "select id, name, metadata, created_at, updated_at from storage.objects where bucket_id = $1 and left(name, length($2)) = $2 and ($3 = '' or position($3 in name) > 0) order by name",
              [bucket, prefix, String(b.search || '')],
            )
          ).rows,
      );
      const out = new Map();
      for (const r of rows) {
        const rest = r.name.slice(prefix.length);
        const cut = rest.indexOf('/');
        const name = cut < 0 ? rest : rest.slice(0, cut);
        if (!out.has(name))
          out.set(
            name,
            cut < 0
              ? { ...r, name, last_accessed_at: r.updated_at }
              : {
                  name,
                  id: null,
                  metadata: null,
                  created_at: null,
                  updated_at: null,
                  last_accessed_at: null,
                },
          );
      }
      let list = [...out.values()];
      const by = b.sortBy?.column;
      if (['created_at', 'updated_at'].includes(by))
        list.sort((x, y) => new Date(x[by] || 0) - new Date(y[by] || 0));
      if (b.sortBy?.order === 'desc') list.reverse();
      return json(
        list.slice(
          Number(b.offset) || 0,
          (Number(b.offset) || 0) + Math.min(Number(b.limit) || 100, 1000),
        ),
      );
    }
    if (method === 'POST' && (path === 'copy' || path === 'move')) {
      const b = await body();
      const to = b.destinationBucket || b.bucketId;
      const row = await rowOf(who, b.bucketId, b.sourceKey);
      if (!row) return missing();
      const temp = uploadAt(randomUUID());
      await copyFile(fileAt(row.id), temp);
      const done = await place(who, to, b.destinationKey, temp, {
        type: row.metadata.mimetype,
        size: row.metadata.size,
        upsert: request.headers.get('x-upsert') === 'true',
      });
      if (done.ok && path === 'move')
        await remove(who, b.bucketId, [b.sourceKey]);
      return done;
    }
    if (method === 'DELETE') {
      const [bucket, name] = splitPath(path);
      const names = name
        ? [name]
        : ((await body()).prefixes || []).filter((p) => typeof p === 'string');
      return json(await remove(who, bucket, names));
    }
    if (method === 'GET' && path.startsWith('info/')) {
      const [bucket, name] = splitPath(
        path.slice(5).replace(/^(authenticated|public)\//, ''),
      );
      const row = await rowOf(who, bucket, name);
      return row
        ? json({
            id: row.id,
            name: row.name,
            bucket_id: bucket,
            size: row.metadata.size,
            content_type: row.metadata.mimetype,
            created_at: row.created_at,
            last_modified: row.updated_at,
            metadata: row.metadata,
          })
        : missing();
    }
    if (read) {
      const [bucket, name] = splitPath(path.replace(/^authenticated\//, ''));
      const row = await rowOf(who, bucket, name);
      return row
        ? send(request, row, {
            transform: cleanTransform(Object.fromEntries(url.searchParams)),
            cache: 'no-store',
          })
        : missing();
    }
    if (method === 'POST' || method === 'PUT') {
      const [bucket, name] = splitPath(path);
      if (who === 'anon') return refused('Unauthorized', '403', 403);
      return receive(
        request,
        who,
        bucket,
        name,
        method === 'PUT' || request.headers.get('x-upsert') === 'true',
      );
    }
    return refused('Method not allowed', '405', 405);
  }

  async function remove(who, bucket, names) {
    const rows = await asRole(
      db,
      who,
      async (tx) =>
        (
          await tx.query(
            'delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning id, name, bucket_id',
            [bucket, names],
          )
        ).rows,
    );
    await Promise.all(rows.map((r) => rm(fileAt(r.id), { force: true })));
    return rows;
  }

  // What a stopped upload left behind.
  void readdir(home.at('uploads')).then(
    (left) => Promise.all(left.map((f) => rm(uploadAt(f), { force: true }))),
    () => {},
  );

  return async (request, url, who) => {
    try {
      return await storage(request, url, who);
    } catch (e) {
      if (e instanceof SyntaxError) return refused('Invalid request');
      if (e.code === '42501')
        return refused(
          'new row violates row-level security policy',
          '403',
          403,
        );
      console.error('Storage request failed:', e.message);
      return refused('Storage failed', '500', 500);
    }
  };
}
