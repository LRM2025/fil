import { keptPhoto } from './pictureDecoders.js';

/* A photo the browser couldn't draw, made into one the library keeps: a
   HEIC in Chrome, which draws none, or a TIFF with no picture inside it to
   show (src/backend/photoFile.js photoOnServer). The browser puts it in the
   workspace's library as bytes, in a folder of its own, as `source`; this
   reads it, draws it again (pictureDecoders.js keptPhoto), keeps that beside
   it as `kept.jpg` or `kept.png`, and takes the source away. All of it as the
   caller (`store`, the library bucket on their session), so Storage's own
   policies decide as they do for any upload: who reads the folder, who adds
   to it, the workspace's room. The browser takes the picture back, removes
   it, and adds it as it does any. */

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SOURCE = new RegExp(`^(${ID}/${ID})/source$`);

// The most a source can be: a 48 MP HEIC is about 10 MB, a TIFF of one
// with no compression about 150 MB, which the library bucket (100 MB)
// refuses anyway.
export const PHOTO_SOURCE_MAX = 64 * 1024 * 1024;

const answer = (status, error) => ({ status, error });

/** Source `path` (`<workspace>/<folder>/source`) in `store` made a JPEG or
    PNG beside it: { path, type, width, height }, or { status, error }. */
export async function keepPhoto(store, path) {
  const folder = typeof path === 'string' ? SOURCE.exec(path)?.[1] : null;
  if (!folder) return answer(400, 'Invalid photo.');
  try {
    const got = await store.download(path);
    if (got.error || !got.data)
      return answer(404, 'That photo wasn’t found. Add it again.');
    if (got.data.size > PHOTO_SOURCE_MAX)
      return answer(
        413,
        'That photo is too large to open. Save it as a JPEG and add that.',
      );
    const kept = await keptPhoto(
      Buffer.from(await got.data.arrayBuffer()),
    ).catch(() => null);
    if (!kept)
      return answer(
        422,
        'That photo couldn’t be read. Save it as a JPEG or PNG and add that.',
      );
    const at = `${folder}/kept.${kept.type === 'image/png' ? 'png' : 'jpg'}`;
    const put = await store.upload(at, kept.body, {
      contentType: kept.type,
      upsert: false,
    });
    if (put.error)
      return answer(
        /row-level|policy|quota|room/i.test(put.error.message || '')
          ? 403
          : 502,
        'That photo couldn’t be kept. Free up some space or try again.',
      );
    return {
      path: at,
      type: kept.type,
      width: kept.width,
      height: kept.height,
    };
  } finally {
    await Promise.resolve(store.remove([path])).catch(() => {});
  }
}
