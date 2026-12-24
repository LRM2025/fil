import { useEffect, useState } from 'react';
import { supabase as db, signPaths } from './supabase.js';
import { pageShows, rasterPath } from '../../server/models.js';
import { SLOT_FILL } from './pictureSlot.js';
import { withMotion } from './motion.js';
import { withInteractions } from './interactions.js';

/* Pages show library images by address: a generated page writes
   facet:asset/<id> wherever an image goes (see HTML_SYSTEM in
   server/code.js), and the studio swaps in a signed link to that file when it
   shows the page. Storage stays private and the saved page never holds a link
   that expires. Only images, videos and 3D models (a React app's scene,
   model3d/codeExport.js) and a scene's own photographed sky (an HDR, of
   kind 'file': server/models.js pageShows) in the page's own workspace
   resolve, so a page copied elsewhere can't reach files there. */

const ADDRESS =
  /facet:asset\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/g;
// A spot the page left for a picture (see server/pageImages.js) shows as a
// plain stand-in until one is generated or picked for it.
const SLOT = /facet:slot/g;
export { SLOT_FILL };
const TTL = 3600;
// Links are reused until ten minutes before they expire.
const FRESH = (TTL - 600) * 1000;
// Signed links by workspace and file: { url, at }, or null for one that
// can't be shown.
const links = new Map();

/** The library files `html` shows by address. */
export const pageAssetIds = (html = '') => [
  ...new Set([...html.matchAll(ADDRESS)].map((m) => m[1])),
];

/** Signs any of `ids` in `workspaceId` not already fresh. */
async function sign(workspaceId, ids) {
  const now = Date.now();
  const todo = ids.filter((id) => {
    const l = links.get(workspaceId + '/' + id);
    return l === undefined || (l && now - l.at > FRESH);
  });
  if (!todo.length || !db) return;
  const { data: found, error } = await db
    .from('assets')
    .select('id,kind,storage_path,mime_type')
    .eq('workspace_id', workspaceId)
    .eq('archived', false)
    .in('kind', ['image', 'video', '3d', 'file'])
    .in('id', todo);
  if (error) return;
  // (Of the files, only skies.)
  const rows = found.filter(pageShows);
  const signed = rows.length
    ? // An SVG shows in a page as its PNG.
      await signPaths(
        rows.map((r) => rasterPath(r)),
        TTL,
      ).catch(() => [])
    : [];
  for (const id of todo) {
    const k = rows.findIndex((r) => r.id === id);
    links.set(
      workspaceId + '/' + id,
      k >= 0 && signed[k]?.signedUrl
        ? { url: signed[k].signedUrl, at: now, type: rows[k].mime_type }
        : null,
    );
  }
}

/** Signed links for library images, videos, 3D models and skies `ids` in
    `workspaceId`, by id; files that can't be shown are left out. */
export async function assetLinks(workspaceId, ids) {
  await sign(workspaceId, ids);
  return new Map(
    ids
      .map((id) => [id, links.get(workspaceId + '/' + id)?.url])
      .filter(([, url]) => url),
  );
}

/** Library file `id`'s type in `workspaceId` as its row says, once it's
    signed: what a sky's file is, served as bytes. */
export const assetType = (workspaceId, id) =>
  links.get(workspaceId + '/' + id)?.type || null;

const EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
/** Links to library images and videos `ids` in `workspaceId` that work
    for `ttl` seconds (a day at most: server/files.js), by id, for a prompt
    another tool reads them from. Each ends in its file's type
    (/f/<token>/picture-1a2b3c4d.png): such tools tell a picture by its
    address. Files that can't be shown are left out. */
export async function lastingLinks(workspaceId, ids, ttl = 24 * 3600) {
  if (!ids.length || !db) return new Map();
  const { data: rows, error } = await db
    .from('assets')
    .select('id,kind,storage_path,mime_type')
    .eq('workspace_id', workspaceId)
    .eq('archived', false)
    .in('kind', ['image', 'video'])
    .in('id', ids);
  if (error || !rows?.length) return new Map();
  const signed = await signPaths(
    rows.map((r) => rasterPath(r)),
    ttl,
  ).catch(() => []);
  return new Map(
    rows
      .map((r, i) => {
        const got = signed[i]?.signedUrl;
        if (!got) return [r.id, null];
        const url =
          typeof window === 'undefined'
            ? got
            : new URL(got, window.location.origin).href;
        // An SVG shows as its PNG.
        const ext = /svg/.test(r.mime_type || '')
          ? 'png'
          : EXT[r.mime_type] || (r.kind === 'video' ? 'mp4' : 'png');
        return [
          r.id,
          /\/f\/[^/?#]+$/.test(url)
            ? `${url}/${r.kind === 'video' ? 'video' : 'picture'}-${r.id.slice(0, 8)}.${ext}`
            : url,
        ];
      })
      .filter(([, url]) => url),
  );
}

/** The signed links already at hand for `ids` in `workspaceId`, by id,
    without waiting: what was shown a moment ago shows again at once. */
export function knownLinks(workspaceId, ids) {
  const now = Date.now();
  return new Map(
    ids
      .map((id) => [id, links.get(workspaceId + '/' + id)])
      .filter(([, l]) => l && now - l.at <= FRESH)
      .map(([id, l]) => [id, l.url]),
  );
}

/** `html` with each address it has a link for swapped in. */
function swap(html, workspaceId) {
  return html
    .replace(ADDRESS, (m, id) => links.get(workspaceId + '/' + id)?.url || m)
    .replace(SLOT, SLOT_FILL);
}

/** Text (a page's, a stylesheet's) with the addresses it has links for
    swapped in, as usePageLinks shows a page. */
export const withLinks = (text, workspaceId) =>
  text && workspaceId ? swap(text, workspaceId) : text;

/** `html` as shown: its addresses swapped for signed links. While links are
    being signed, `ready` is false and the addresses known so far are
    swapped, so a streaming draft keeps showing what it has. */
export function usePageLinks(html, workspaceId) {
  const ids = html ? pageAssetIds(html) : [];
  const key = workspaceId + ':' + ids.join(',');
  const known = (id) => links.get(workspaceId + '/' + id) !== undefined;
  const [done, setDone] = useState('');
  useEffect(() => {
    if (!workspaceId || !ids.length) return;
    let on = true;
    sign(workspaceId, ids).finally(() => on && setDone(key));
    return () => {
      on = false;
    };
    // `key` stands for `ids`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!html || !ids.length || !workspaceId)
    return { html: html && html.replace(SLOT, SLOT_FILL), ready: true };
  return {
    html: swap(html, workspaceId),
    ready: done === key || ids.every(known),
  };
}

/** Downloads page `asset` as a standalone .html file, with the images it
    shows embedded, so it works away from the studio. */
export async function downloadPage(asset, text = null) {
  // `text`: the page as it is (an editor's), rather than its file.
  let html = text ?? (await (await fetch(asset.url)).text());
  const ids = pageAssetIds(html);
  if (ids.length) {
    await sign(asset.workspace_id, ids);
    const inline = new Map();
    await Promise.all(
      ids.map(async (id) => {
        const url = links.get(asset.workspace_id + '/' + id)?.url;
        if (!url) return;
        try {
          const blob = await (await fetch(url)).blob();
          inline.set(
            id,
            await new Promise((done, fail) => {
              const r = new FileReader();
              r.onload = () => done(r.result);
              r.onerror = fail;
              r.readAsDataURL(blob);
            }),
          );
        } catch {
          /* A file that won't load stays as its address. */
        }
      }),
    );
    html = html.replace(ADDRESS, (m, id) => inline.get(id) || m);
  }
  html = withInteractions(withMotion(html.replace(SLOT, SLOT_FILL)));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download =
    (asset.name
      .replace(/[^\w\- ]+/g, '')
      .trim()
      .slice(0, 60) || 'page') + '.html';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
