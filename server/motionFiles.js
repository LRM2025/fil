/* Lottie and Rive animations from agents: a file sent to upload_file's
   address, one add_file fetches from a link, or one sent straight to
   storage, known by its bytes as the studio knows one dropped on a canvas
   (src/backend/lottieFile.js, riveFile.js), and kept the same way: as it
   came, stored as bytes, a library file of kind 'file' typed as a Lottie
   JSON, a dotLottie or a Rive file. The canvas plays it on a Lottie or Rive
   node. A JSON file that isn't a Lottie (data, design tokens) is never
   taken for one: it has to read as one (its layers, size, frame rate and
   frames). */

import {
  LOTTIE_MIME,
  DOTLOTTIE_MIME,
  isLottieAsset,
  lottieText,
  lottieFacts,
  readDotLottie,
} from '../src/backend/lottieFile.js';
import {
  RIVE_MIME,
  isRiveAsset,
  isRiveBytes,
  riveVersion,
} from '../src/backend/riveFile.js';

export { LOTTIE_MIME, DOTLOTTIE_MIME, RIVE_MIME };

/** Whether library file `a` is a Lottie or Rive animation. */
export const isMotionAsset = (a) => isLottieAsset(a) || isRiveAsset(a);

/** What library file `a` is in words, for agents: "Lottie animation",
    "Rive animation", or its kind. */
export const motionWord = (a) =>
  isLottieAsset(a)
    ? 'Lottie animation'
    : isRiveAsset(a)
      ? 'Rive animation'
      : a?.kind || 'file';

/** Its format, by its row's type: "Lottie", "dotLottie", "Rive" or ''. */
export const motionFormat = (a) =>
  a?.kind !== 'file'
    ? ''
    : a.mime_type === LOTTIE_MIME
      ? 'Lottie JSON'
      : a.mime_type === DOTLOTTIE_MIME
        ? 'dotLottie'
        : a.mime_type === RIVE_MIME
          ? 'Rive'
          : '';

const isZip = (b) =>
  b.length > 4 &&
  b[0] === 0x50 &&
  b[1] === 0x4b &&
  b[2] === 0x03 &&
  b[3] === 0x04;
const bytesOf = (body) =>
  body instanceof Uint8Array ? body : new Uint8Array(body);
// Where a JSON file's text starts, past a byte order mark and spaces.
const opens = (b) => {
  let i = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  while (
    i < b.length &&
    (b[i] === 0x20 || b[i] === 0x0a || b[i] === 0x0d || b[i] === 0x09)
  )
    i++;
  return b[i];
};

/** A Lottie's facts as an agent reads them. */
function factsOf(j, format, more = {}) {
  const f = lottieFacts(j);
  return {
    format,
    width: f.w,
    height: f.h,
    frame_rate: Math.round(f.fr * 100) / 100,
    frames: f.frames,
    duration_seconds: Math.round(f.seconds * 1000) / 1000,
    ...(f.name ? { title: f.name } : {}),
    ...more,
  };
}

/** File `body` (named `name`) as a Lottie or Rive animation:
    { mime, ext, facts } (facts as an agent reads them: format, size,
    frame rate, length, a dotLottie's animations, a Rive file's format
    version), or null when it's neither. A .lottie that can't be read
    throws, saying why. */
export async function sniffMotion(body, name = '') {
  const b = bytesOf(body);
  if (isRiveBytes(b)) {
    const v = riveVersion(b);
    return {
      mime: RIVE_MIME,
      ext: 'riv',
      facts: {
        format: 'Rive',
        ...(v ? { rive_version: `${v.major}.${v.minor}` } : {}),
      },
    };
  }
  if (isZip(b)) {
    if (!/\.lottie$/i.test(name)) {
      // A zip named otherwise is a dotLottie only if it holds animations.
      const peek = Buffer.from(b.buffer, b.byteOffset, b.length).toString(
        'latin1',
      );
      if (!/(^|\0|\/)(animations|a)\/[^\0]{1,200}\.json/.test(peek))
        return null;
    }
    let got;
    try {
      got = await readDotLottie(b);
    } catch (e) {
      if (!/\.lottie$/i.test(name)) return null;
      throw e;
    }
    const first =
      got.animations.find((a) => a.id === got.active) || got.animations[0];
    return {
      mime: DOTLOTTIE_MIME,
      ext: 'lottie',
      facts: factsOf(first.json, 'dotLottie', {
        animations: got.animations.map((a) => a.id),
        plays_first: first.id,
      }),
    };
  }
  if (opens(b) !== 0x7b) return null;
  const j = lottieText(new TextDecoder().decode(b));
  return j
    ? { mime: LOTTIE_MIME, ext: 'json', facts: factsOf(j, 'Lottie JSON') }
    : null;
}

/** A Lottie or Rive animation sent straight to storage, known by its start
    `head` (the whole of it isn't read: a function never moves a large file)
    and its name: { mime, ext, facts } or null. A Lottie JSON is one named
    .json whose start names its frame rate, first and last frames and size,
    as Lottie writes them first. */
export function sniffMotionHead(head, name = '') {
  const b = bytesOf(head);
  if (isRiveBytes(b)) {
    const v = riveVersion(b);
    return {
      mime: RIVE_MIME,
      ext: 'riv',
      facts: {
        format: 'Rive',
        ...(v ? { rive_version: `${v.major}.${v.minor}` } : {}),
      },
    };
  }
  if (isZip(b))
    return /\.lottie$/i.test(name)
      ? { mime: DOTLOTTIE_MIME, ext: 'lottie', facts: { format: 'dotLottie' } }
      : null;
  if (!/\.json$/i.test(name) || opens(b) !== 0x7b) return null;
  const t = new TextDecoder().decode(b);
  const num = (k) => {
    const m = new RegExp(`"${k}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`).exec(t);
    return m ? Number(m[1]) : null;
  };
  const [fr, ip, op, w, h] = ['fr', 'ip', 'op', 'w', 'h'].map(num);
  if (
    !(fr > 0 && op > ip && w > 0 && h > 0) ||
    !/"layers"\s*:|"assets"\s*:/.test(t)
  )
    return null;
  return {
    mime: LOTTIE_MIME,
    ext: 'json',
    facts: factsOf({ w, h, fr, ip, op }, 'Lottie JSON'),
  };
}
