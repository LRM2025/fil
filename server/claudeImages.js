import sharp from 'sharp';

/* Pictures as Claude takes them: the bytes, inside the request, since a link
   to a file here opens only on this computer. Claude shrinks a picture past
   FIT_SIDE px on its longer side to that itself, and turns away one over its
   limits with the whole request, so a larger one goes as a copy that size,
   which reads the same to it and is quicker to send. */
export const MAX_BYTES = 5 * 1024 * 1024;
// Claude's high-resolution vision reads at most this on the longer side.
export const FIT_SIDE = 2576;
// A picture up to this size goes as it is.
const AS_IS = 1.5 * 1024 * 1024;
// The most read of one picture: the library's largest file.
const MOST = 100 * 1024 * 1024;
const TAKES = ['jpeg', 'png', 'webp', 'gif'];

const unread = (message) =>
  Object.assign(new Error(message), { status: 400, safe: true });

/** `body` as a copy Claude takes: at most FIT_SIDE px on its longer side,
    a WebP when it has an alpha channel (a cutout stays clear), else a
    JPEG, under MAX_BYTES. */
export async function fitted(body) {
  const { hasAlpha } = await sharp(body).metadata();
  for (const quality of [88, 72, 56]) {
    const img = sharp(body)
      .rotate()
      .resize(FIT_SIDE, FIT_SIDE, { fit: 'inside', withoutEnlargement: true });
    const data = hasAlpha
      ? await img.webp({ quality, alphaQuality: 90 }).toBuffer()
      : await img.jpeg({ quality }).toBuffer();
    if (data.length <= MAX_BYTES)
      return { data, mime: hasAlpha ? 'image/webp' : 'image/jpeg' };
  }
  throw new Error('Too large to send.');
}

/** The `source` of an image block for the picture `body`. */
export async function claudeSource(body) {
  try {
    const { format, width, height } = await sharp(body).metadata();
    const { data, mime } =
      TAKES.includes(format) &&
      Math.max(width, height) <= FIT_SIDE &&
      body.length <= AS_IS
        ? { data: body, mime: `image/${format}` }
        : await fitted(body);
    return { type: 'base64', media_type: mime, data: data.toString('base64') };
  } catch {
    throw unread(
      'A picture given to Claude couldn’t be read. Use another one.',
    );
  }
}

/** The image block for the picture at `url`: a link to a file here, or a
    picture made for the run (a pasted page's, server/pastedPages.js), which
    comes as data. */
export async function claudeImage(url) {
  const data = /^data:image\/[\w+.-]+;base64,/.exec(url);
  if (data)
    return {
      type: 'image',
      source: await claudeSource(
        Buffer.from(url.slice(data[0].length), 'base64'),
      ),
    };
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  const body =
    response?.ok && Number(response.headers.get('content-length')) <= MOST
      ? Buffer.from(await response.arrayBuffer())
      : null;
  if (!body?.length)
    throw unread(
      'A picture given to Claude couldn’t be read. Use another one.',
    );
  return { type: 'image', source: await claudeSource(body) };
}

/** Claude message `content` with each picture named by a link as the
    picture itself (claudeImage). */
export function fitImages(content) {
  return Promise.all(
    content.map((b) =>
      b?.type === 'image' && b.source?.type === 'url'
        ? claudeImage(b.source.url)
        : b,
    ),
  );
}
