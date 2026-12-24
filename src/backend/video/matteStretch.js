import { mediabunny } from './media.js';
import { MATTE_FPS, MATTE_SIDE } from './matteCloud.js';

/* The stretch of a file sent for finer edges (matteCloud.js), made here in
   the editor with Mediabunny: what the clip plays and no more, at most
   MATTE_FPS frames a second and MATTE_SIDE pixels on its long side, no
   sound, an H.264 MP4 under the library's 100 MB. */

// The library takes files up to 100 MB: a stretch is made at a bit rate
// that keeps it under this, and no higher than RATE_MAX.
const BYTES_MAX = 90 * 1024 * 1024;
const RATE_MAX = 6e6,
  RATE_MIN = 1e6;
const even = (n) => Math.max(2, 2 * Math.round(n / 2));

/** Video `blob`'s stretch from `from` to `to` (seconds in it), made to be
    sent: { blob, frames }. */
export async function matteStretch(
  blob,
  from,
  to,
  { onProgress, signal } = {},
) {
  const mb = await mediabunny();
  const input = new mb.Input({
    source: new mb.BlobSource(blob),
    formats: mb.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('This video has no picture to cut out.');
    const w = await track.getDisplayWidth(),
      h = await track.getDisplayHeight();
    const k = Math.min(1, MATTE_SIDE / Math.max(w, h));
    // Its frames a second, as it plays (a phone's may vary).
    const rate =
      (await track.computePacketStats(150).catch(() => null))
        ?.averagePacketRate || MATTE_FPS;
    const fps = Math.min(MATTE_FPS, rate);
    const seconds = Math.max(0.05, to - from);
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    const conv = await mb.Conversion.init({
      input,
      output,
      trim: { start: from, end: to },
      video: {
        width: even(w * k),
        height: even(h * k),
        fit: 'fill',
        codec: 'avc',
        bitrate: Math.round(
          Math.min(RATE_MAX, Math.max(RATE_MIN, (BYTES_MAX * 8) / seconds)),
        ),
        ...(rate > MATTE_FPS + 0.5 ? { frameRate: MATTE_FPS } : {}),
        forceTranscode: true,
      },
      audio: { discard: true },
    });
    if (!conv.isValid)
      throw new Error('This video can’t be read here, so it can’t be sent.');
    if (onProgress) conv.onProgress = (p) => onProgress(p);
    const stop = () => conv.cancel();
    signal?.addEventListener('abort', stop);
    try {
      await conv.execute();
    } finally {
      signal?.removeEventListener('abort', stop);
    }
    return {
      blob: new Blob([output.target.buffer], { type: 'video/mp4' }),
      frames: Math.max(1, Math.round(seconds * fps)),
    };
  } finally {
    input.dispose?.();
  }
}
