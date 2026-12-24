/* Poly Haven's models (polyhaven.com), live from its public API: 521
   photoreal models, CC0, free for any use, commercial too (its API terms
   ask that the editor says where they come from, which Add › Library does
   under Realistic; once a model is in someone's scene it's theirs, CC0,
   with no credit owed). Each loads at 1K textures, its files named by the
   API's `include` list: the glTF names them by paths that aren't where
   they're served. */
import { LoadingManager } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { skyOf } from './skies.js';

const API = 'https://api.polyhaven.com';
// Heavier than this, a model would slow the editor more than it's worth.
const POLY_MOST = 250_000;

let listing = null;
/** Poly Haven's models, most downloaded first: { id ('ph:<its id>'), ph,
    name, kind (its first category, lower case), category, tags, polycount,
    height (metres), thumb }. Loaded once. */
export function polyHavenModels() {
  listing ||= fetch(`${API}/assets?t=models`)
    .then((r) => {
      if (!r.ok)
        throw new Error('Poly Haven didn’t answer. Try again in a moment.');
      return r.json();
    })
    .then((all) =>
      Object.entries(all)
        .filter(([, a]) => (a.polycount || 0) <= POLY_MOST)
        .sort((a, b) => (b[1].download_count || 0) - (a[1].download_count || 0))
        .map(([id, a]) => ({
          id: 'ph:' + id,
          ph: id,
          name: a.name || id,
          kind: String(a.category || a.categories?.[0] || 'other')
            .split('/')[0]
            .toLowerCase(),
          category: a.category || '',
          // Its tags, categories and what it's made of (wood, metal…).
          tags: [
            ...(a.tags || []),
            ...(a.categories || []),
            ...Object.values(a.attributes || {}).flat(),
          ].map((t) => String(t).toLowerCase()),
          polycount: a.polycount || 0,
          // Its size in millimetres, z up as Blender has it.
          height: Array.isArray(a.dimensions) ? a.dimensions[2] / 1000 : null,
          thumb: `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=192&height=192&format=webp`,
        })),
    )
    .catch((e) => {
      listing = null;
      throw e;
    });
  return listing;
}

/** Poly Haven model `ph` loaded (a glTF scene and its motions), its
    textures at 1K. */
export async function loadPolyHaven(ph) {
  const res = await fetch(`${API}/files/${encodeURIComponent(ph)}`);
  if (!res.ok) throw new Error('That Poly Haven model couldn’t be found.');
  const files = await res.json();
  const g = files.gltf?.['1k']?.gltf || files.gltf?.['2k']?.gltf;
  if (!g?.url) throw new Error('That Poly Haven model has no glTF to load.');
  const include = Object.entries(g.include || {});
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    const clean = decodeURIComponent(url.split('?')[0]);
    const hit = include.find(
      ([rel]) =>
        clean.endsWith('/' + rel) || clean.endsWith('/' + rel.split('/').pop()),
    );
    return hit ? hit[1].url : url;
  });
  return new GLTFLoader(manager).loadAsync(g.url);
}

let skies = null;
/** Poly Haven's HDRIs (photographed skies, Scene › Lighting › Sky), most
    downloaded first, as skies.js skyOf has them. Loaded once. */
export function polyHavenSkies() {
  skies ||= fetch(`${API}/assets?t=hdris`)
    .then((r) => {
      if (!r.ok)
        throw new Error('Poly Haven didn’t answer. Try again in a moment.');
      return r.json();
    })
    .then((all) =>
      Object.entries(all)
        .map(([id, a]) => skyOf(id, a))
        .sort((a, b) => b.downloads - a.downloads),
    )
    .catch((e) => {
      skies = null;
      throw e;
    });
  return skies;
}
