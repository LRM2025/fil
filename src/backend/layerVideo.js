import { muxMp4 } from './mp4Mux.js';

/* The Layers timeline's video (LayerTimeline.jsx): each frame drawn on a
   canvas and made into an MP4 here, in the browser. The browser's H.264
   encoder (WebCodecs) does it faster than it plays; a browser without one
   records the frames as they play (an MP4 where it can, else a WebM). */

const even = (n) => Math.max(2, Math.round(n / 2) * 2);
/** The video's size for a `w` × `h` composition: at most `max` pixels a
    side, never larger than it is, each side even (as H.264 needs). */
export function videoSize(w, h, max = 1920) {
  const s = Math.min(1, max / Math.max(w, h));
  return [even(w * s), even(h * s)];
}

/** Bits a second for a clear `w` × `h` video at `fps`. */
export const bitrateOf = (w, h, fps) =>
  Math.round(Math.min(16e6, Math.max(2e6, w * h * fps * 0.1)));
const SIDES = [1920, 1440, 1080, 720, 540];
/** The largest size and the bitrate that keep a `length`-second video of a
    `w` × `h` composition within `limit` bytes, still clear (bits to a
    pixel); a little is kept back for the encoder's swings. */
export function videoFit(w, h, length, fps, limit) {
  const budget = Math.floor((limit * 8 * 0.8) / Math.max(length, 0.5));
  for (const max of SIDES) {
    const [W, H] = videoSize(w, h, max);
    if (budget / (W * H * fps) >= 0.06 || max === SIDES.at(-1))
      return { max, bitrate: Math.min(budget, bitrateOf(W, H, fps)) };
  }
}

// High, then Main, then Baseline profile, at levels from 5.2 down.
const CODECS = [
  'avc1.640034',
  'avc1.640033',
  'avc1.640032',
  'avc1.640028',
  'avc1.4d0034',
  'avc1.4d0028',
  'avc1.42e034',
  'avc1.42e01f',
];
async function encoderConfig(
  width,
  height,
  fps,
  bitrate = bitrateOf(width, height, fps),
) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined')
    return null;
  for (const codec of CODECS) {
    const config = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      avc: { format: 'avc' },
    };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported)
        return config;
    } catch {
      /* the next one */
    }
  }
  return null;
}
const abort = () => new DOMException('The video was stopped.', 'AbortError');
const breathe = () => new Promise((done) => setTimeout(done, 0));

/** A video `length` seconds long of a `w` × `h` composition, `fps` frames
    a second: `draw(ctx, t, s)` draws the composition `t` seconds in, in
    its own pixels (`s` video pixels to each), on a black ground. Says how far it's got (`onProgress`,
    0–1) and stops when `stopped()` says so; `bitrate` (bits a second) when
    it must be small. A Blob (MP4, or WebM where a browser can only record
    that). */
export async function renderVideo({
  w,
  h,
  length,
  fps = 30,
  max = 1920,
  bitrate,
  draw,
  ready = null,
  onProgress,
  stopped = () => false,
}) {
  const [W, H] = videoSize(w, h, max);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const frames = Math.max(1, Math.round(length * fps) + 1);
  // (`ready(t)`, when given, is waited for before frame t is drawn: a 3D
  // scene's videos seeked there.)
  const paint = async (i) => {
    if (ready) await ready(Math.min(length, i / fps));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.scale(W / w, H / h);
    draw(ctx, Math.min(length, i / fps), W / w);
  };
  const config = await encoderConfig(W, H, fps, bitrate);
  if (config)
    return encode(canvas, paint, frames, fps, config, onProgress, stopped);
  return record(canvas, paint, frames, fps, bitrate, onProgress, stopped);
}

async function encode(canvas, paint, frames, fps, config, onProgress, stopped) {
  const samples = [];
  let description = null,
    failed = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d && !description)
        description = ArrayBuffer.isView(d)
          ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice()
          : new Uint8Array(d).slice();
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  try {
    encoder.configure(config);
    for (let i = 0; i < frames; i++) {
      if (stopped()) throw abort();
      if (failed) throw failed;
      await paint(i);
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1e6) / fps),
        duration: Math.round(1e6 / fps),
      });
      // A keyframe every two seconds, so it can be scrubbed.
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 4)
        await new Promise((done) => setTimeout(done, 5));
      onProgress?.((i + 1) / frames);
      if (i % 3 === 2) await breathe();
    }
    await encoder.flush();
    if (failed) throw failed;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  const bytes = muxMp4({
    width: canvas.width,
    height: canvas.height,
    fps,
    description,
    samples,
  });
  return new Blob([bytes], { type: 'video/mp4' });
}

async function record(
  canvas,
  paint,
  frames,
  fps,
  bitrate = 8e6,
  onProgress,
  stopped,
) {
  const type = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm',
  ].find(
    (t) =>
      typeof MediaRecorder !== 'undefined' &&
      MediaRecorder.isTypeSupported?.(t),
  );
  if (!type || !canvas.captureStream)
    throw new Error('This browser can’t make videos. Try Chrome or Safari.');
  await paint(0);
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, {
    mimeType: type,
    videoBitsPerSecond: Math.min(8e6, bitrate),
  });
  const parts = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const ended = new Promise((done) => (rec.onstop = done));
  rec.start();
  // As it plays: a frame each tick, at the time it's got to.
  const t0 = performance.now();
  try {
    for (;;) {
      if (stopped()) throw abort();
      const i = Math.min(
        frames - 1,
        Math.floor(((performance.now() - t0) / 1000) * fps),
      );
      await paint(i);
      onProgress?.((i + 1) / frames);
      if (i >= frames - 1) break;
      await new Promise((done) => setTimeout(done, 1000 / fps / 2));
    }
    // The last frame held a moment, so it's recorded.
    await new Promise((done) => setTimeout(done, 200));
  } finally {
    rec.stop();
    await ended;
    stream.getTracks().forEach((t) => t.stop());
  }
  return new Blob(parts, { type: type.split(';')[0] });
}
