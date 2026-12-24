import { assetLinks } from '../pageAssets.js';
import { isClearPicture } from './regen.js';

/* Which of a page's pictures are cutouts (transparent PNGs), read from
   their pixels, for the agent's planner (server/agentMedia.js), so a new
   picture for one of them is a cutout too. A library file never changes,
   so each is read once. */

const ADDRESS =
  /^facet:asset\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
// By file: true or false once read, null while it's being read.
const known = new Map();

/** `pictures` (pagePictures, appPictures) with `clear: true` on each
    library picture that's a cutout, after waiting at most `wait` ms for
    those not read yet (eight at a time); the rest are read meanwhile, for
    the next request. */
export async function withClear(pictures, workspaceId, wait = 1200) {
  const idOf = (p) =>
    (p.tag === 'img' && ADDRESS.exec(p.src || '')?.[1]) || null;
  const ids = [
    ...new Set(pictures.map(idOf).filter((id) => id && !known.has(id))),
  ].slice(0, 8);
  if (ids.length && workspaceId) {
    for (const id of ids) known.set(id, null);
    const reading = assetLinks(workspaceId, ids)
      .then((links) =>
        Promise.all(
          ids.map((id) =>
            Promise.resolve(
              links.get(id) && isClearPicture(links.get(id)),
            ).then((v) => known.set(id, !!v)),
          ),
        ),
      )
      .catch(() =>
        ids.forEach((id) => known.get(id) == null && known.delete(id)),
      );
    await Promise.race([reading, new Promise((r) => setTimeout(r, wait))]);
  }
  return pictures.map((p) => (known.get(idOf(p)) ? { ...p, clear: true } : p));
}
