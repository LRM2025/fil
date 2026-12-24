import { viteProject } from './reactApp.js';
import { zipFiles } from './designSystem.js';
import { assetLinks, assetType, SLOT_FILL } from './pageAssets.js';

/* Downloads of what the studio makes as code, with the library pictures
   (and a React app's 3D models and skies) they show copied in beside them. */

const ADDRESS =
  /facet:asset\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/g;
// A picture's file type as its link serves it: an SVG as its PNG.
const EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'png',
  'video/mp4': 'mp4',
  'model/gltf-binary': 'glb',
  'image/vnd.radiance': 'hdr',
};
export const pictureExt = (mime) => EXT[mime] || 'png';

/** `files` ({path: text}) with each library picture's address swapped for
    its copy in `dir` (linked as `prefix` + id.ext), its bytes added there,
    named by the type its link serves (an SVG shows as its PNG). Pictures
    that won't load keep their address. */
export async function withPictures(
  files,
  { workspaceId, mimeOf = () => null, dir = 'images', prefix = 'images/' },
) {
  const ids = new Set();
  for (const body of Object.values(files))
    if (typeof body === 'string')
      for (const m of body.matchAll(ADDRESS)) ids.add(m[1]);
  const got = new Map();
  if (ids.size && workspaceId) {
    const links = await assetLinks(workspaceId, [...ids]);
    await Promise.all(
      [...ids].map(async (id) => {
        const url = links.get(id);
        if (!url) return;
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const type = (res.headers.get('content-type') || '')
            .split(';')[0]
            .trim();
          const ext =
            EXT[type] && type !== 'image/svg+xml'
              ? EXT[type]
              : type === 'image/svg+xml'
                ? 'svg'
                : pictureExt(mimeOf(id) || assetType(workspaceId, id));
          got.set(id, { ext, bytes: new Uint8Array(await res.arrayBuffer()) });
        } catch {
          /* a picture that won't load stays as its address */
        }
      }),
    );
  }
  const out = {};
  for (const [path, body] of Object.entries(files))
    out[path] =
      typeof body === 'string'
        ? body
            .replace(ADDRESS, (m, id) =>
              got.has(id) ? `${prefix}${id}.${got.get(id).ext}` : m,
            )
            .replace(/facet:slot/g, SLOT_FILL)
        : body;
  for (const [id, p] of got) out[`${dir}/${id}.${p.ext}`] = p.bytes;
  return out;
}

/** Saves `files` as `name`.zip. */
export function saveZip(files, name) {
  const url = URL.createObjectURL(
    new Blob([zipFiles(files)], { type: 'application/zip' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.zip`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** React app `text` (named `title`) downloaded as its Vite project, its
    pictures in public/images. Returns the zip's name. */
export async function downloadApp(text, { title, workspaceId, mimeOf }) {
  const files = await withPictures(viteProject(text, { name: title }), {
    workspaceId,
    mimeOf,
    dir: 'public/images',
    prefix: '/images/',
  });
  const name =
    String(title || 'app')
      .replace(/[^\w -]+/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'app';
  saveZip(files, name);
  return name;
}
