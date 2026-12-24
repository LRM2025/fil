import { fxPixels, canPixels } from '../fxRender.js';
import { cssOf, reachOf } from '../effects.js';
import {
  NO_CANVAS_FILTER,
  filterCanvas,
  filterSteps,
} from '../canvasFilter.js';
import { CUT_BLUR, cutLayer, cutLoad, cutLoaded } from './cutout.js';

/* A video made again with its look (VideoLook.jsx), or a part of it
   (Trim) or a box of it (Crop, video/VideoTools.jsx): every frame read
   from its file with Mediabunny, its effects drawn (drawLook), then
   encoded at the size it was (or its box's), near the rate it was, its
   sound copied as it is (a cleaned voice stays cleaned). A plain trim of
   an MP4 or a QuickTime file is copied instead (copyPart): no frame made
   again, so a long part is kept in moments, as sharp as it was (and
   turned as it was). All in this browser, so it's free. */

const AUDIO_BITS = 192e3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A video's look: its Light and Colour sliders (`adj`, by effect id,
    −100 to 100), then its other effects. */
export const NO_LOOK = { adj: {}, fx: [] };
export const LOOK_LIGHT = [
  ['exposure', 'Exposure'],
  ['brightness', 'Brightness'],
  ['contrast', 'Contrast'],
  ['highlights', 'Highlights'],
  ['shadows', 'Shadows'],
];
export const LOOK_COLOUR = [
  ['warmth', 'Warmth'],
  ['tint', 'Tint'],
  ['saturation', 'Saturation'],
  ['vibrance', 'Vibrance'],
];
/** The effects look `look` draws: its light and colour, then the rest. */
export const lookEffects = (look) => [
  ...[...LOOK_LIGHT, ...LOOK_COLOUR]
    .filter(([t]) => look?.adj?.[t])
    .map(([t]) => ({ t, v: look.adj[t] })),
  ...(look?.fx || []),
];
/** Whether look `look` changes the video at all. */
export const lookChanged = (look) => lookEffects(look).some((e) => !e.off);

/** A frame's size: a video, its frame, a picture or a canvas. */
const frameSize = (src) => [
  src?.videoWidth || src?.displayWidth || src?.naturalWidth || src?.width || 0,
  src?.videoHeight ||
    src?.displayHeight ||
    src?.naturalHeight ||
    src?.height ||
    0,
];

/** Frame `src` with effects `fx` drawn on canvas `cv`, `w` × `h`: pixels on
    the graphics card (fxRender.js), blur with CSS (edges carried out under
    it, as a video's are opaque). `k`: pixels made to each of its lengths'
    (a frame's, on the timeline; its own by default); `seed`: a new grain
    each frame. */
export function drawLook(cv, src, fx, w, h, { k = 0, seed = 0 } = {}) {
  const [W, H] = frameSize(src);
  if (!(W > 0 && H > 0)) return;
  k ||= w / W;
  const pix = fx?.length ? fxPixels(src, fx, { w, h, k, seed }) : null;
  const from = pix
    ? [pix.img, pix.sx, pix.sy, pix.sw, pix.sh]
    : [src, 0, 0, W, H];
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
  const g = cv.getContext('2d');
  const css = fx?.length ? cssOf(fx, { k, pixels: !!pix || canPixels() }) : '';
  // A canvas with no filter (Safari's): made by hand, a blur's edges carried on.
  if (css && NO_CANVAS_FILTER) {
    g.drawImage(...from, 0, 0, w, h);
    filterCanvas(cv, filterSteps(css));
    return;
  }
  if (css) {
    g.filter = css;
    const pad = Math.ceil(reachOf(fx) * k) + 2;
    g.drawImage(...from, -pad, -pad, w + pad * 2, h + pad * 2);
  }
  g.drawImage(...from, 0, 0, w, h);
  g.filter = 'none';
}

/** The rate a `bytes`-long video `len` seconds long is made again at:
    a little over its own (each encode loses a little), within what a file
    `out` seconds long may be (`most` bytes, null for no limit; `out` is
    the part kept, the whole by default); 0 when it can't fit. */
export function lookRate(bytes, len, most, out = len) {
  if (!(len > 0) || !(out > 0)) return 0;
  let rate = clamp(((bytes * 8) / len) * 1.1, 3e6, 16e6);
  if (most) rate = Math.min(rate, (most * 0.92 * 8) / out - AUDIO_BITS);
  return rate >= 4e5 ? Math.round(rate) : 0;
}

/** The pictures a trim can copy as they are, into the MP4 it's kept as
    (H.264 and HEVC: what plays wherever its file played). */
const COPY_CODECS = ['avc', 'hevc'];

/** Whether part `part` ([start, end] seconds) of a `bytes`-long video `len`
    seconds long is copied as it is rather than made again: its file an MP4
    or a QuickTime one (`box`), its picture `codec` one COPY_CODECS has, and
    its share of the file within what a file may be (`most` bytes, null for
    no limit; past it, it's made again smaller). */
export function copiesPart({ box, codec, bytes, len, part, most = null }) {
  if (!box || !COPY_CODECS.includes(codec) || !(len > 0) || !part) return false;
  return !most || (bytes * (part[1] - part[0])) / len <= most * 0.92;
}

/** Video file `blob`'s kind, for copiesPart: { box, codec, len }; null
    when it can't be read here. */
export async function videoKind(blob) {
  const mb = await import('mediabunny');
  const input = new mb.Input({
    source: new mb.BlobSource(blob),
    formats: mb.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    return {
      box: await boxOf(mb, input),
      codec: track.codec,
      len: await input.computeDuration(),
    };
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}

// Past this, a copy is written out as it's made, as the pieces of a file
// (which the browser can keep on its disk), its index at its end, rather
// than held whole in memory with its index first: a long part of an
// hour-long video brought in is gigabytes, and the page has a turn
// between its pieces, where copying a long part whole holds it for as
// long as it takes (two hours of a talk: 15 s).
const HELD = 64 * 1024 ** 2;

/** A target (mediabunny's StreamTarget, written `chunk` bytes at a time)
    that keeps what's written as the pieces of a file: { target,
    file(name) }. All of it comes in order but the box sizes written back
    near its start once the rest is in, which go into its first piece, kept
    as bytes for that. Each piece waits for the page to have a turn. */
export function pieces(mb, chunk = 1024 ** 2) {
  const parts = [];
  let first = null,
    end = 0;
  const writable = new WritableStream({
    write({ data, position }) {
      if (position === end) {
        parts.push(first ? new Blob([data]) : (first = data));
        end += data.byteLength;
      } else if (first && position + data.byteLength <= first.byteLength)
        first.set(data, position);
      else throw new Error('This part couldn’t be copied.');
      return new Promise((done) => setTimeout(done, 0));
    },
  });
  return {
    target: new mb.StreamTarget(writable, { chunked: true, chunkSize: chunk }),
    file: (name) => new File(parts, name, { type: 'video/mp4' }),
  };
}

/** Whether `input` is an MP4 or a QuickTime file. */
const boxOf = async (mb, input) =>
  [mb.MP4, mb.QTFF].includes(await input.getFormat());

/** Part `[start, end]` of `input` (its picture `track`), its frames and
    sound copied as they are, as an MP4 File named `name`: from the key
    frame before its start (the frames it's drawn from), its file told to
    open on the start's own frame (an edit list), so it starts where it was
    cut. One expected past `held` bytes is written out as it's made
    (pieces). Null when it can't be: another kind of file or picture
    (copiesPart), a track that would have to be made again, or larger than
    `most` bytes. */
async function copyPart(
  mb,
  input,
  track,
  { trim, bytes, len, most, name, held = HELD, progress, stopped },
) {
  const kind = {
    box: await boxOf(mb, input),
    codec: track.codec,
    bytes,
    len,
    part: trim,
    most,
  };
  if (!copiesPart(kind)) return null;
  // From the start of the frame its start falls in, so its picture and its
  // sound open together on a whole frame.
  const at = await new mb.EncodedPacketSink(track).getPacket(trim[0], {
    metadataOnly: true,
  });
  const start =
    at && at.timestamp < trim[1] ? Math.max(0, at.timestamp) : trim[0];
  const big = (bytes * (trim[1] - trim[0])) / len > held ? pieces(mb) : null;
  const output = new mb.Output({
    format: new mb.Mp4OutputFormat({ fastStart: big ? false : 'in-memory' }),
    target: big ? big.target : new mb.BufferTarget(),
  });
  const conv = await mb.Conversion.init({
    input,
    output,
    trim: { start, end: trim[1] },
    copy: { mode: 'forced' },
    showWarnings: false,
  });
  if (
    !conv.isValid ||
    conv.discardedTracks.some((d) => d.reason === 'cannot_copy')
  )
    return null;
  conv.onProgress = (k) => {
    if (stopped()) conv.cancel();
    else progress?.(Math.min(0.99, k), 'copy');
  };
  await conv.execute();
  const out = big
    ? big.file(name)
    : new File([output.target.buffer], name, { type: 'video/mp4' });
  return most && out.size > most ? null : out;
}

/** Video file `blob` with effects `fx`, as an MP4 File named `name`, no
    larger than `most` bytes: only its part `trim` ([start, end] seconds)
    when given, and only its box `crop` ({ left, top, width, height } in its
    pixels, even sizes: videoTools.js cropRect). `back`: what's behind the
    person in it ({ cut, cutBlur, cutBg }, cutout.js; `picture` its backdrop's
    picture), as the export draws it, the segmenter's every frame, so slower.
    `progress(0–1, how)` hears how far it's got (`how` 'copy' while a part is
    copied, copyPart); `stopped()` ends it; `held`: copyPart's. */
export async function lookVideo(
  blob,
  {
    fx = [],
    back = null,
    picture = null,
    name,
    most = null,
    progress,
    stopped = () => false,
    trim = null,
    crop = null,
    held,
  },
) {
  const cut = back?.cut || null;
  if (cut) {
    await cutLoad();
    if (!cutLoaded())
      throw new Error('What’s behind you couldn’t be changed here.');
  }
  const mb = await import('mediabunny');
  const input = new mb.Input({
    source: new mb.BlobSource(blob),
    formats: mb.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('This video can’t be read here.');
    const len = await input.computeDuration();
    // Copied, nothing is decoded: it plays wherever its file did.
    if (trim && !crop && !fx.length && !cut) {
      const copy = await copyPart(mb, input, track, {
        trim,
        bytes: blob.size,
        len,
        most,
        name,
        held,
        progress,
        stopped,
      });
      if (copy) {
        progress?.(1, 'copy');
        return copy;
      }
    }
    if (!(await track.canDecode()))
      throw new Error('This video can’t be read here.');
    const W = crop ? crop.width : await track.getDisplayWidth(),
      H = crop ? crop.height : await track.getDisplayHeight();
    const rate = lookRate(blob.size, len, most, trim ? trim[1] - trim[0] : len);
    if (!rate)
      throw new Error(
        `This video is too long to keep: a file can be ${Math.round(most / 1e6)} MB at most.`,
      );
    const codec = await mb.getFirstEncodableVideoCodec(
      ['avc', 'hevc', 'vp9', 'av1'],
      { width: W, height: H, bitrate: rate },
    );
    if (!codec) throw new Error('This browser can’t make videos. Try Chrome.');
    const cv =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(W, H)
        : Object.assign(document.createElement('canvas'), {
            width: W,
            height: H,
          });
    let seed = 0;
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    const conv = await mb.Conversion.init({
      input,
      output,
      ...(trim ? { trim: { start: trim[0], end: trim[1] } } : {}),
      video: {
        codec,
        quality: new mb.Quality({ bitrate: rate }),
        keyFrameInterval: 2,
        forceTranscode: true,
        ...(crop ? { crop } : {}),
        // Each frame drawn with its effects (after it's cropped), then what's
        // behind the person; with none, as it is.
        ...(fx.length || cut
          ? {
              process: (sample) => {
                const frame = sample.toVideoFrame();
                try {
                  seed = (seed + 1) % 997;
                  if (fx.length) drawLook(cv, frame, fx, W, H, { seed });
                  if (!cut) return cv;
                  const got = cutLayer(
                    { cut, cutBg: back.cutBg },
                    W,
                    H,
                    (g, w, h) =>
                      g.drawImage(fx.length ? cv : frame, 0, 0, w, h),
                    {
                      blur: back.cutBlur ?? CUT_BLUR,
                      picture,
                      plain: fx.length
                        ? (g, w, h) => g.drawImage(frame, 0, 0, w, h)
                        : undefined,
                    },
                  );
                  if (!got)
                    throw new Error(
                      'What’s behind you couldn’t be changed here.',
                    );
                  return got;
                } finally {
                  frame.close();
                }
              },
              processedWidth: W,
              processedHeight: H,
            }
          : {}),
      },
    });
    if (!conv.isValid) throw new Error('This video can’t be made again here.');
    conv.onProgress = (k) => {
      if (stopped()) conv.cancel();
      else progress?.(Math.min(0.99, k));
    };
    await conv.execute();
    progress?.(1);
    return new File([output.target.buffer], name, { type: 'video/mp4' });
  } finally {
    input.dispose?.();
  }
}
