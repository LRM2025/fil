import { mediabunny } from './media.js';

/* A freeze frame's one frame (freeze.js) for its clip on the timeline: the
   filmstrip has a frame a second or so, which can be another moment, so the
   frame itself is read from its file once (Mediabunny, as the filmstrip
   is) at the filmstrip's height, kept for the tab, and the timeline drawn
   again once it's here. A few dozen at most. */

const H = 128;
const MOST = 48;
const stills = new Map(); // `${file} ${time}` → { url } once made, { making } before

/** Frame `time` (seconds) of video file `id` as a picture's address, or
    null until it's read (it's read then, and `store.progressed()` once
    it's here). */
export function stillNow(store, id, time) {
  if (!id || !Number.isFinite(time)) return null;
  const key = `${id} ${time}`;
  const got = stills.get(key);
  if (got) {
    // (Newest last: the oldest go first.)
    stills.delete(key);
    stills.set(key, got);
    return got.url || null;
  }
  const rec = { making: true };
  stills.set(key, rec);
  read(store, id, time).then(
    (url) => {
      rec.url = url;
      rec.making = false;
      if (!url) stills.delete(key);
      else store.progressed?.();
      // The oldest let go of past MOST, but not one still being read (it'd
      // be read again for nothing) nor this one.
      for (const [k, old] of stills) {
        if (stills.size <= MOST) break;
        if (old.making || old === rec) continue;
        stills.delete(k);
        if (old.url) URL.revokeObjectURL(old.url);
      }
    },
    () => stills.delete(key),
  );
  return null;
}

async function read(store, id, time) {
  const blob = await (store.seekBlob ? store.seekBlob(id) : store.blob(id));
  const mb = await mediabunny();
  const input = new mb.Input({
    source: new mb.BlobSource(blob),
    formats: mb.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const w = await track.getDisplayWidth(),
      h = await track.getDisplayHeight();
    const sink = new mb.CanvasSink(track, {
      height: H,
      width: Math.max(2, Math.round((H * w) / Math.max(1, h))),
      fit: 'contain',
    });
    const wc = await sink.getCanvas(time);
    if (!wc) return null;
    const out = await (wc.canvas.convertToBlob
      ? wc.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
      : new Promise((done) => wc.canvas.toBlob(done, 'image/jpeg', 0.8)));
    return out ? URL.createObjectURL(out) : null;
  } finally {
    input.dispose?.();
  }
}
