import sharp from 'sharp';

/* A picture the Design tab's agent made for a spot on a page is saved at
   the size that spot needs: a model draws 2048 px or more, which a page
   showing it as a 56 px avatar would download whole (9 MB for
   three avatars, 16 MB for a layered hero). The
   planner says how large each one shows (agentMedia.js), and the studio
   asks for it to be saved at most this many pixels on its longer side once
   it's made: a JPEG when it's opaque, a WebP when it has see-through
   pixels (a cutout), only ever smaller. */
export const WEB_SIZES = { small: 512, medium: 1200, large: 2400 };
// Kept only when it saves at least this much of the file.
const WORTH = 0.8;

/** `body` (an image file's bytes) at most `max` px on its longer side, as
    { body, mime, width, height }; null when that isn't smaller enough to
    be worth it (or can't be read). */
export async function webPicture(body, max) {
  let meta;
  try {
    meta = await sharp(body).metadata();
  } catch {
    return null;
  }
  if (!meta.width || !meta.height || meta.pages > 1) return null;
  // See-through pixels, not just an alpha channel the model always writes.
  const clear = meta.hasAlpha && !(await sharp(body).stats()).isOpaque;
  const img = sharp(body)
    .rotate()
    .resize(max, max, { fit: 'inside', withoutEnlargement: true });
  const out = clear
    ? await img
        .webp({ quality: 76, alphaQuality: 85, effort: 5 })
        .toBuffer({ resolveWithObject: true })
    : await img
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 84, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
  if (out.data.length > body.length * WORTH) return null;
  return {
    body: out.data,
    mime: clear ? 'image/webp' : 'image/jpeg',
    width: out.info.width,
    height: out.info.height,
  };
}
