import { packPicture } from './particleKinds.js';

/* A picture for particles (Part › Particles › From A picture, the agent's
   "picture"): its pixels read here, at most SIDE across, and packed
   (particleKinds.js packPicture), so the scene keeps its points, not the
   file, and plays them anywhere. */

const SIDE = 200;

/** Picture `src` (`url` its address), named `name`, as particles keep it:
    { name, src, aspect, points }. Throws when it can't be read or shows
    nothing. */
export async function particlePicture(
  url,
  { name = 'Picture', src = '' } = {},
) {
  if (!url) throw new Error('That picture can’t be read.');
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  const w0 = img.naturalWidth || img.width;
  const h0 = img.naturalHeight || img.height;
  if (!w0 || !h0) throw new Error('That picture has no size.');
  const k = Math.min(1, SIDE / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k));
  const h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const packed = packPicture(g.getImageData(0, 0, w, h).data, w, h);
  if (!packed)
    throw new Error('Nothing shows in that picture to make particles from.');
  return {
    name: String(name || 'Picture').slice(0, 120),
    ...(src ? { src } : {}),
    ...packed,
  };
}
