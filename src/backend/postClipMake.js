import { CONVERT, SMALLER, clipTime, withMade } from './postClips.js';
import { PLATFORM_LABEL } from './posts.js';

/* Making a post's clips in the page (postClips.js says which): a Library
   video read from its link in ranges, so a 4 GB file is never loaded
   whole. A clip is copied as it is where it can be (nothing re-encoded:
   picture and sound packets from the key frame at or before its start,
   the index first, as ffmpeg -ss -t -c copy +faststart makes), else made
   again as H.264 in an MP4: at its own size and frame rate when only its
   kind is in the way (CONVERT: a WebM for X), at 1080p when it has to be
   smaller (SMALLER). */

const mbOf = () => import('mediabunny');
// Copied only as what every platform plays: H.264 picture, AAC sound.
const PLAYS = { video: ['avc'], audio: ['aac', null] };
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/** Part [`start`, `end`] seconds of the video at `url` as an MP4 File
    named `name`: `how` 'copy' copies its packets from the key frame at or
    before `start` (where it then really starts, `from`), so its picture
    opens on a whole frame with no edit list, as Threads asks; 'convert'
    (or a copy that can't be: a picture other than H.264, sound other than
    AAC) makes it again at its own size and frame rate, where this browser
    can and it stays under `most` bytes; 'smaller' (or a 'convert' that
    can't be) makes it again at 1080p. `progress(0–1)`, `stopped()` ends
    it. Resolves to { file, from, how }. */
export async function makeClip(
  url,
  {
    start = 0,
    end = null,
    how = 'copy',
    most = null,
    name = 'Clip.mp4',
    progress,
    stopped = () => false,
  },
) {
  const mb = await mbOf();
  const input = new mb.Input({
    source: new mb.UrlSource(url),
    formats: mb.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('This file has no video in it.');
    const sound = await input.getPrimaryAudioTrack();
    const len = await input.computeDuration();
    const e = Math.min(end ?? len, len);
    if (!(e > start)) throw new Error('The clip ends before it starts.');
    const copies =
      PLAYS.video.includes(track.codec) &&
      PLAYS.audio.includes(sound?.codec ?? null);
    const run = async (conv) => {
      if (!conv.isValid)
        throw new Error(
          copies
            ? 'This video can’t be clipped here.'
            : 'This browser can’t read this video to make an MP4 of it. Use Chrome, or put an MP4 in the post.',
        );
      conv.onProgress = (k) => {
        if (stopped()) conv.cancel();
        else progress?.(Math.min(0.99, k));
      };
      await conv.execute();
    };
    if (how === 'copy' && copies) {
      const key = await new mb.EncodedPacketSink(track).getKeyPacket(start, {
        metadataOnly: true,
      });
      const at = key ? Math.max(0, key.timestamp) : start;
      const whole = at <= 0.01 && e >= len - 0.05;
      const output = new mb.Output({
        format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
        target: new mb.BufferTarget(),
      });
      const conv = await mb.Conversion.init({
        input,
        output,
        ...(whole ? {} : { trim: { start: at, end: e } }),
        copy: { mode: 'forced' },
        showWarnings: false,
      });
      if (
        conv.isValid &&
        !conv.discardedTracks.some((d) => d.reason === 'cannot_copy')
      ) {
        await run(conv);
        return {
          file: new File([output.target.buffer], name, { type: 'video/mp4' }),
          from: Math.round(at * 1000) / 1000,
          how: 'copy',
        };
      }
    }
    const stats = await track.computePacketStats(120).catch(() => null);
    const fps = stats?.averagePacketRate || 30;
    const sized = (side) => {
      const k = Math.min(
        1,
        side / Math.max(track.displayWidth, track.displayHeight),
      );
      return {
        width: even(track.displayWidth * k),
        height: even(track.displayHeight * k),
      };
    };
    // Made again at its own size and frame rate (CONVERT) unless it has to
    // be smaller: asked to be, over `most`, or more than this browser makes.
    let shape = null;
    if (how !== 'smaller') {
      const s = sized(CONVERT.side);
      const bitrate = CONVERT.bitrate(s.width, s.height, fps);
      const fits =
        !(most > 0) ||
        ((bitrate * CONVERT.over + CONVERT.sound) / 8) * 1.03 * (e - start) <=
          most * 0.95;
      if (fits && (await mb.canEncodeVideo('avc', { ...s, bitrate })))
        shape = { ...s, bitrate, how: 'convert' };
    }
    // Smaller: 1920 on its long side at most, 30 frames a second at most.
    if (!shape) {
      const s = sized(SMALLER.side);
      if (!(await mb.canEncodeVideo('avc', { ...s, bitrate: SMALLER.bitrate })))
        throw new Error('This browser can’t make an H.264 video. Use Chrome.');
      shape = {
        ...s,
        bitrate: SMALLER.bitrate,
        how: 'smaller',
        ...(fps > 31 ? { frameRate: 30 } : {}),
      };
    }
    const { how: madeHow, ...video } = shape;
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    const conv = await mb.Conversion.init({
      input,
      output,
      trim: { start, end: e },
      video: {
        ...video,
        fit: 'fill',
        codec: 'avc',
        keyFrameInterval: 2,
        forceTranscode: true,
      },
      audio:
        sound?.codec === 'aac' ? {} : { codec: 'aac', bitrate: SMALLER.sound },
      showWarnings: false,
    });
    await run(conv);
    // Over what can be sent after all (an encoder past its bitrate): smaller.
    if (
      madeHow === 'convert' &&
      most > 0 &&
      output.target.buffer.byteLength > most
    )
      return makeClip(url, {
        start,
        end,
        how: 'smaller',
        most,
        name,
        progress,
        stopped,
      });
    return {
      file: new File([output.target.buffer], name, { type: 'video/mp4' }),
      from: start,
      how: madeHow,
    };
  } finally {
    input.dispose?.();
  }
}

/** A clip's file name: "Kimi 4K · Threads 0:00–5:00.mp4". */
export const clipName = (base, platform, c) =>
  `${String(base || 'Video')
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .slice(
      0,
      120,
    )} · ${PLATFORM_LABEL[platform] || platform} ${clipTime(c.start)}–${clipTime(c.end)}.mp4`;

/** Plan `plan`'s clips ({ platform, clips }) of post file `file`, made and
    added to the Library: the file knowing each (withMade). `urlOf(src)`:
    a Library video's link; `nameOf(src)`: what to call its clips;
    `upload(file, onProgress)`: the Library file it becomes; `say(text,
    share)` hears how far it's got. Throws what stopped it. */
export async function prepareClips(
  file,
  plan,
  { urlOf, nameOf, upload, say = () => {}, stopped = () => false },
) {
  let next = file;
  const list = plan.clips || [];
  for (const [k, c] of list.entries()) {
    const of = list.length > 1 ? ` (${k + 1} of ${list.length})` : '';
    const url = urlOf(c.src);
    if (!url) throw new Error('The video isn’t in the Library any more.');
    const label =
      c.how === 'convert'
        ? 'Making an MP4 copy'
        : c.whole && c.how !== 'smaller'
          ? 'Reading the video'
          : c.how === 'smaller'
            ? 'Making the clip smaller'
            : 'Copying the clip';
    say(`${label}${of}…`, 0);
    const made = await makeClip(url, {
      start: c.start,
      end: c.end,
      how: c.how,
      most: c.bytes || null,
      name: clipName(nameOf(c.src), plan.platform, c),
      progress: (p) => say(`${label}${of}… ${Math.round(p * 100)}%`, p * 0.6),
      stopped,
    });
    if (stopped()) throw new Error('Stopped.');
    say(`Uploading${of}…`, 0.6);
    const asset = await upload(made.file, (sent, total) =>
      say(
        `Uploading${of}… ${Math.round((100 * sent) / (total || made.file.size))}%`,
        0.6 + (0.4 * sent) / (total || made.file.size),
      ),
    );
    if (!asset?.id) throw new Error('The clip didn’t upload. Try again.');
    next = withMade(next, plan.platform, c.src, {
      src: `facet:asset/${asset.id}`,
      start: c.start,
      end: c.end ?? c.length,
      from: made.from,
      size: made.file.size,
      how: made.how,
    });
  }
  return next;
}
