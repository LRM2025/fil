import { serverSecret } from './secret.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { adminClient } from './jobs.js';

/* Files at Fil's own addresses, which stay good for as long as they say
   (Storage's own links last an hour):

   POST /f/sign  { paths, expiresIn, transform }  ->  { links: [{ path, signedUrl, error }] }
     For whoever may read the files: Storage's own policies decide, by
     signing them as the caller. Each link is /f/<token>, the token naming
     the file (and a thumbnail's size) until it expires, signed with a key
     only the server has.
   GET /f/<token>[?download=<name>]
     Redirects to a short-lived Storage link (one handing it over as an
     attachment named <name>, with download).
   GET /s/<workspace>/<folder>/<path>
     A site's file (folderHost.js, the page's <base>), from the site-files
     bucket.
   POST /d/sign  { ids }  ->  { links: [{ id, url }] }
     Links that download Drive files (src/backend/drive.js) the caller may
     read, as the assets table's own policies decide.
   GET /d/<file id>/<name>?k=<token>
     A Drive file, handed over by Storage as an attachment under its name:
     never shown on this origin, whatever it is (a page, an SVG, a script).

   /f/ redirects are cached by the browser for most of the hour. */

const TTL = 3600;
// The longest path /f/sign signs: Storage's own limit for a file's name.
export const PATH_MOST = 1024;
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

// The key links are signed with, made from the server's own secret.
const key = () =>
  createHmac('sha256', serverSecret()).update('fil-file-links').digest();
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const sign = (payload) =>
  b64(createHmac('sha256', key()).update(payload).digest()).slice(0, 27);

/** A transform as Storage takes it, from what a client asks: a thumbnail's
    width, height, resize and quality, or null. */
function cleanTransform(t) {
  if (!t || typeof t !== 'object') return null;
  const out = {};
  for (const k of ['width', 'height', 'quality'])
    if (Number.isInteger(t[k]) && t[k] > 0 && t[k] <= 4000) out[k] = t[k];
  if (['cover', 'contain', 'fill'].includes(t.resize)) out.resize = t.resize;
  return out.width || out.height ? out : null;
}

/** The studio's link to `path` until `exp` (seconds), shown as `t`. */
export function fileLink(origin, path, exp, t = null) {
  const payload = b64(
    JSON.stringify(t ? { p: path, e: exp, t } : { p: path, e: exp }),
  );
  return `${origin}/f/${payload}.${sign(payload)}`;
}
/** What a link names, if it's one of ours and still good (or expired at
    most `grace` seconds ago): { p, e, t }. */
export function readLink(token, grace = 0) {
  const m = /^([\w-]+)\.([\w-]{27})$/.exec(String(token || ''));
  if (!m) return null;
  const want = Buffer.from(sign(m[1])),
    got = Buffer.from(m[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const x = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    if (
      typeof x.p !== 'string' ||
      !Number.isInteger(x.e) ||
      x.e + grace < Date.now() / 1000
    )
      return null;
    return x;
  } catch {
    return null;
  }
}

/* Drive files' links: the file's id and its name, and a token naming it until
   it expires, signed apart from /f/'s so neither passes for the other. */
const signDrive = (payload) => sign('drive.' + payload);
/** A token for Drive file `id` until `exp` (seconds). */
export function driveToken(id, exp) {
  const payload = b64(JSON.stringify({ a: id, e: exp }));
  return `${payload}.${signDrive(payload)}`;
}
/** The Drive file a token names, if it's ours and still good, or null. */
export function readDriveToken(token) {
  const m = /^([\w-]+)\.([\w-]{27})$/.exec(String(token || ''));
  if (!m) return null;
  const want = Buffer.from(signDrive(m[1])),
    got = Buffer.from(m[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const x = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return typeof x.a === 'string' &&
      Number.isInteger(x.e) &&
      x.e >= Date.now() / 1000
      ? x.a
      : null;
  } catch {
    return null;
  }
}
/** Drive file `a`'s address on `origin`, good until `exp` (seconds). */
export const driveLink = (origin, a, exp) =>
  `${origin}/d/${a.id}/${encodeURIComponent(a.name || 'file')}?k=${driveToken(a.id, exp)}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// How long a download link lasts.
const DRIVE_TTL = 600;

// Storage links by file and transform, reused until 10 minutes before they
// expire, so a busy file isn't signed on every view. A Drive file's, or a
// library file's Download (`download`, its name), hands it over as an
// attachment.
const signed = new Map();
async function storageLink(admin, path, t, download = null) {
  return (await storageLinkAged(admin, path, t, download))?.url || null;
}
// The same: { url, left (seconds it has left) }, or null.
async function storageLinkAged(admin, path, t, download = null) {
  const k =
    path +
    '|' +
    (t ? JSON.stringify(t) : '') +
    (download ? '|' + download : '');
  const left = (hit) => TTL - Math.ceil((Date.now() - hit.at) / 1000);
  const hit = signed.get(k);
  if (hit && Date.now() - hit.at < (TTL - 600) * 1000)
    return { url: hit.url, left: left(hit) };
  const { data, error } = await admin.storage
    .from('library')
    .createSignedUrl(
      path,
      TTL,
      t ? { transform: t } : download ? { download } : undefined,
    );
  if (error || !data?.signedUrl) return null;
  if (signed.size > 5000) signed.clear();
  const made = { url: data.signedUrl, at: Date.now() };
  signed.set(k, made);
  return { url: made.url, left: left(made) };
}
/** The name a download asks to be saved as (?download=), without control
    characters or slashes, 200 characters at most; null for none. */
const downloadAs = (name) =>
  (typeof name === 'string' &&
    name
      .replace(/[\u0000-\u001f\u007f/\\]/g, '')
      .trim()
      .slice(0, 200)) ||
  null;
// How long the browser keeps a redirect to a Storage link with `left`
// seconds left: until 5 minutes before it expires, 50 minutes at most.
const keepFor = (left) =>
  `private, max-age=${Math.max(0, Math.min(3000, left - 300))}`;

export async function handleFiles(request, { origin } = {}) {
  const url = new URL(request.url);
  const base = origin || url.origin;
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers: cors });
  const admin = adminClient();

  if (url.pathname === '/f/sign') {
    if (request.method !== 'POST')
      return json({ error: 'Method not allowed' }, 405);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid request.' }, 400);
    }
    // One answer for every path asked, in the order asked: callers match
    // them up by place. A path that can't be a file's gets an answer with no
    // link instead of none.
    const asked = Array.isArray(body?.paths) ? body.paths : [];
    if (!asked.length || asked.length > 1000)
      return json({ error: 'Invalid request.' }, 400);
    const ok = (p) =>
      typeof p === 'string' && p.length > 0 && p.length <= PATH_MOST;
    const paths = asked.filter(ok);
    const ttl = Math.min(
      Math.max(Number(body.expiresIn) || TTL, 30),
      24 * 3600,
    );
    const t = cleanTransform(body.transform);
    // Storage's policies decide who may read each file: signing it as the
    // caller is that check.
    const token = request.headers
      .get('authorization')
      ?.match(/^Bearer (.+)$/)?.[1];
    const as = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY,
      {
        ...(token
          ? { global: { headers: { Authorization: `Bearer ${token}` } } }
          : {}),
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    let signed = [];
    if (paths.length) {
      const { data, error } = await as.storage
        .from('library')
        .createSignedUrls(paths, 60);
      if (error)
        return json(
          { error: error.message || 'Those files can’t be read.' },
          400,
        );
      signed = data || [];
    }
    // Storage's answers by the path each names (by place, as asked, where
    // one names none).
    const by = new Map();
    signed.forEach((r, i) => {
      const p = typeof r?.path === 'string' ? r.path : paths[i];
      if (p != null && !by.has(p)) by.set(p, r);
    });
    const exp = Math.floor(Date.now() / 1000) + ttl;
    return json({
      links: asked.map((p) => {
        const r = ok(p) ? by.get(p) : null;
        return {
          path: typeof p === 'string' ? p : null,
          signedUrl: r?.signedUrl ? fileLink(base, p, exp, t) : null,
          error: r?.signedUrl
            ? null
            : ok(p)
              ? r?.error || 'Not found'
              : 'Not a file’s path',
        };
      }),
    });
  }

  const head = { ...cors, 'Cache-Control': 'private, max-age=3000' };
  if (url.pathname.startsWith('/f/')) {
    const link = readLink(url.pathname.slice(3).split('/')[0]);
    if (!link)
      return new Response('This link has expired.', {
        status: 403,
        headers: { ...cors, 'Cache-Control': 'no-store' },
      });
    // ?download=<name> (downloadHref, media.jsx): the whole file, handed
    // over as an attachment by that name, so a Download saves it where it
    // was clicked instead of playing it in a tab of its own.
    const named = link.t ? null : downloadAs(url.searchParams.get('download'));
    const to = await storageLinkAged(admin, link.p, link.t, named);
    if (!to)
      return new Response('Not found', {
        status: 404,
        headers: { ...cors, 'Cache-Control': 'no-store' },
      });
    return new Response(null, {
      status: 302,
      headers: { ...head, 'Cache-Control': keepFor(to.left), Location: to.url },
    });
  }

  if (url.pathname === '/d/sign') {
    if (request.method !== 'POST')
      return json({ error: 'Method not allowed' }, 405);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid request.' }, 400);
    }
    const ids = [
      ...new Set(
        Array.isArray(body?.ids)
          ? body.ids.filter((x) => typeof x === 'string' && UUID.test(x))
          : [],
      ),
    ];
    const token = request.headers
      .get('authorization')
      ?.match(/^Bearer (.+)$/)?.[1];
    if (!ids.length || ids.length > 500)
      return json({ error: 'Invalid request.' }, 400);
    if (!token) return json({ error: 'Sign in to download this.' }, 401);
    // Read as the caller: the assets table's policies say which they may.
    const as = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY,
      {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    const { data, error } = await as
      .from('assets')
      .select('id,name,kind,archived')
      .in('id', ids);
    if (error) return json({ error: 'Those files can’t be read.' }, 400);
    const exp = Math.floor(Date.now() / 1000) + DRIVE_TTL;
    const ok = new Map(
      (data || [])
        .filter((a) => a.kind === 'file' && !a.archived)
        .map((a) => [a.id, a]),
    );
    return json({
      links: ids.map((id) => ({
        id,
        url: ok.has(id) ? driveLink(base, ok.get(id), exp) : null,
      })),
    });
  }

  if (url.pathname.startsWith('/d/')) {
    const plain = (text, status) =>
      new Response(text, {
        status,
        headers: {
          ...cors,
          'Cache-Control': 'no-store',
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    if (!['GET', 'HEAD'].includes(request.method))
      return plain('Method not allowed', 405);
    const id = url.pathname.slice(3).split('/')[0];
    const gone =
      'This file isn’t here: it was deleted, or the link isn’t right.';
    if (!UUID.test(id)) return plain(gone, 404);
    if (readDriveToken(url.searchParams.get('k')) !== id)
      return plain(
        'This link has expired. Download the file from its Drive in Fil.',
        403,
      );
    const { data: a, error } = await admin
      .from('assets')
      .select('id,name,kind,storage_path,archived')
      .eq('id', id)
      .maybeSingle();
    if (error)
      return plain(
        'This file can’t be reached right now. Try again shortly.',
        503,
      );
    if (!a || a.kind !== 'file' || a.archived) return plain(gone, 404);
    const to = await storageLink(admin, a.storage_path, null, a.name || 'file');
    if (!to) return plain(gone, 404);
    return new Response(null, {
      status: 302,
      headers: { ...cors, 'Cache-Control': 'no-store', Location: to },
    });
  }

  if (url.pathname.startsWith('/s/')) {
    // <workspace>/<folder>/<path>, as it was uploaded.
    let name;
    try {
      name = decodeURIComponent(url.pathname.slice(3));
    } catch {
      return new Response('Not found', { status: 404, headers: cors });
    }
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/./.test(name) || name.includes('..'))
      return new Response('Not found', { status: 404, headers: cors });
    const to = admin.storage.from('site-files').getPublicUrl(name)
      .data.publicUrl;
    return new Response(null, {
      status: 302,
      headers: { ...head, Location: to },
    });
  }
  return new Response('Not found', { status: 404, headers: cors });
}
