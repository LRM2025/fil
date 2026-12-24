import { takeName } from './video/record.js';
import { keepable, recType } from './video/RecordKit.jsx';
import { SCREEN_LOOK } from './video/screenFx.js';

/* Taking what the agent's capture asked for (agentCapture.js), once the
   person pressed Start on its card (CaptureCard.jsx): what they pick in
   the browser's picker, a picture of it or a recording as it plays. A take
   comes back as the recorder's do ({ file, w, h, len, name, cursor, fx }),
   for the canvas to keep as a screen recording node. */

/** Whether this browser can capture a screen at all (not on a phone). */
export const canCapture = () => !!navigator.mediaDevices?.getDisplayMedia;

/** A frame of `stream` drawn whole on a canvas: { canvas, w, h }. */
export async function frameOf(stream) {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.srcObject = stream;
  try {
    await new Promise((done, fail) => {
      const t = setTimeout(
        () => fail(new Error('The screen didn’t show. Try again.')),
        8000,
      );
      const go = () => {
        clearTimeout(t);
        done();
      };
      // A frame that's been drawn, not the first blank one.
      if (v.requestVideoFrameCallback)
        v.requestVideoFrameCallback(() => setTimeout(go, 120));
      else
        v.addEventListener('loadeddata', () => setTimeout(go, 250), {
          once: true,
        });
      v.play().catch(() => {});
    });
    const w = v.videoWidth,
      h = v.videoHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(v, 0, 0, w, h);
    return { canvas, w, h };
  } finally {
    v.srcObject = null;
  }
}

/** What the browser's picker offers first for capture `c`: this tab for
    Fil's own, a window for an app's, else a whole screen. Resolves to its
    stream, or throws when the person cancels. */
export function pickedStream(c) {
  const surface =
    c.target === 'fil' ? 'browser' : c.target === 'app' ? 'window' : 'monitor';
  return navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: surface, frameRate: 30 },
    audio: false,
    preferCurrentTab: c.target === 'fil',
    selfBrowserSurface: c.target === 'fil' ? 'include' : 'exclude',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'include',
  });
}

/** Canvas `canvas` (or region `crop` of it, frame.js cropOf's shares) as a
    PNG file named `name`. */
export async function stillFile({ canvas, w, h }, name, crop = null) {
  let out = canvas;
  if (crop) {
    const [x0, y0, x1, y1] = crop;
    out = document.createElement('canvas');
    out.width = Math.max(1, Math.round((x1 - x0) * w));
    out.height = Math.max(1, Math.round((y1 - y0) * h));
    out
      .getContext('2d')
      .drawImage(
        canvas,
        x0 * w,
        y0 * h,
        out.width,
        out.height,
        0,
        0,
        out.width,
        out.height,
      );
  }
  const blob = await new Promise((done) => out.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The screenshot couldn’t be made.');
  return new File(
    [blob],
    `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Screenshot'}.png`,
    { type: 'image/png' },
  );
}

// A screen take, made ready to keep, with the recorder's look.
async function asTake(blob, fallback) {
  const name = takeName('screen');
  const t = await keepable(blob, name, fallback, { cursor: null });
  return { ...t, name, cursor: null, fx: { ...SCREEN_LOOK, zooms: [] } };
}

/** Records `stream` (from the browser's picker) as it plays: its size, the
    end (`ended`, when the browser's own Stop sharing is pressed) and
    `finish()`, its take. */
export function recordStream(stream) {
  const track = stream.getVideoTracks()[0];
  const { width: w = 1920, height: h = 1080 } = track.getSettings();
  const type = recType(true) || recType();
  const rec = new MediaRecorder(new MediaStream([track]), {
    ...(type ? { mimeType: type } : {}),
    videoBitsPerSecond: Math.round(
      Math.max(2_500_000, Math.min(12_000_000, w * h * 30 * 0.08)),
    ),
  });
  const parts = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  let stopped;
  const ended = new Promise((r) => (stopped = r));
  track.addEventListener('ended', () => stopped());
  const t0 = performance.now();
  rec.start(1000);
  const finish = () =>
    new Promise((done, fail) => {
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(parts, {
          type: rec.mimeType || type || 'video/webm',
        });
        if (!blob.size) return fail(new Error('Nothing was recorded.'));
        asTake(blob, { w, h, len: (performance.now() - t0) / 1000 }).then(
          done,
          fail,
        );
      };
      if (rec.state !== 'inactive') rec.stop();
      else rec.onstop();
    });
  return { ended, finish };
}
