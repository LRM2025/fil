import { useEffect, useState } from 'react';
import { Icon } from '../ui.jsx';
import { mediabunny } from './media.js';
import { withCursor } from './cursorTrack.js';

/* What the recorders share (Recorder.jsx, the camera's; ScreenRecorder.jsx,
   the screen's): the devices picked last (kept in this browser), the kind
   of file MediaRecorder makes, why a device couldn't be opened, a take put
   in good order before it's kept, the microphone's level, what's said
   when something's in the way, and a take's player. */

const KEEP = 'fil.ve.rec';
export const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEEP)) || {};
  } catch {
    return {};
  }
};
export const save = (v) => {
  try {
    localStorage.setItem(KEEP, JSON.stringify(v));
  } catch {
    /* private window */
  }
};
// What MediaRecorder makes: an MP4 where the browser can (Chrome 126+,
// Safari), else a WebM.
const TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.4d0028,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
// A screen can change size as it's recorded (a window resized, another
// tab shared): avc3 carries its settings with each key frame.
const SCREEN_TYPES = [
  'video/mp4;codecs=avc3.640028,mp4a.40.2',
  'video/mp4;codecs=avc3,mp4a.40.2',
  ...TYPES,
];
export const recType = (screen) =>
  (screen ? SCREEN_TYPES : TYPES).find((t) =>
    window.MediaRecorder?.isTypeSupported?.(t),
  ) || '';
export const COUNT = 3;
// A take recorded again is counted in by this much of what plays before it
// (Recorder.jsx, MicRecorder.jsx).
export const LEAD_IN = 2;
export const NO_MIC = 'off';
export { access, trouble } from './mediaAccess.js';

export const clock = (s) => {
  const r = Math.max(0, Math.floor(s));
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
};

/** Take `blob` (what MediaRecorder made) as a file to keep, named `name`:
    remuxed so its length is known and it seeks quickly, with its size and
    length; as it was when it can't be. */
export async function keepable(blob, name, fallback, { cursor } = {}) {
  const webm = /webm/.test(blob.type);
  const type = webm ? 'video/webm' : 'video/mp4';
  const ext = webm ? 'webm' : 'mp4';
  try {
    const mb = await mediabunny();
    const input = new mb.Input({
      source: new mb.BlobSource(blob),
      formats: mb.ALL_FORMATS,
    });
    const output = new mb.Output({
      format: webm
        ? new mb.WebMOutputFormat()
        : new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    const conv = await mb.Conversion.init({ input, output });
    if (!conv.isValid) throw new Error('It can’t be remuxed.');
    await conv.execute();
    const buf = output.target.buffer;
    const back = new mb.Input({
      source: new mb.BufferSource(buf),
      formats: mb.ALL_FORMATS,
    });
    const v = await back.getPrimaryVideoTrack();
    const len = await back.computeDuration();
    // A screen's cursor goes inside its MP4 (cursorTrack.js).
    const body = cursor && !webm ? await withCursor(buf, cursor, type) : buf;
    return {
      file: new File([body], `${name}.${ext}`, { type }),
      w: v?.displayWidth || fallback.w,
      h: v?.displayHeight || fallback.h,
      len: len > 0 ? len : fallback.len,
    };
  } catch {
    return { file: new File([blob], `${name}.${ext}`, { type }), ...fallback };
  }
}

/** The devices there are, named (once a camera or microphone's allowed):
    { cams, mics }, each [{ v: deviceId, label }]. */
export async function devices() {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    const named = (k, word) =>
      all
        .filter((d) => d.kind === k && d.deviceId)
        .map((d, i) => ({
          v: d.deviceId,
          label: (d.label || `${word} ${i + 1}`).replace(
            /\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i,
            '',
          ),
        }));
    return {
      cams: named('videoinput', 'Camera'),
      mics: named('audioinput', 'Microphone'),
    };
  } catch {
    return { cams: [], mics: [] };
  }
}

/** A microphone menu's choices: the microphones listed (else the Mac's or
    browser's own, until they're listed), then No sound, so there's always a
    way back to one. */
export const micChoices = (mics) => [
  ...(mics.length ? mics : [{ v: '', label: 'Microphone' }]),
  { sep: true },
  { v: NO_MIC, label: 'No sound' },
];

/** A microphone's level read from stream `s` (an analyser, or null). */
export function levelOf(s) {
  if (!s?.getAudioTracks().length) return null;
  try {
    const ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    ctx.createMediaStreamSource(s).connect(an);
    return { ctx, an, buf: new Float32Array(an.fftSize) };
  } catch {
    return null;
  }
}
/** Draws level `ref.current` (levelOf's) into meter element `meter` as it
    goes (not through React), until `stop()`. */
export function drawLevel(ref, meter) {
  let raf = 0;
  const loop = () => {
    const a = ref.current;
    const el = meter.current;
    if (a && el) {
      a.an.getFloatTimeDomainData(a.buf);
      let peak = 0;
      for (let i = 0; i < a.buf.length; i++)
        peak = Math.max(peak, Math.abs(a.buf[i]));
      const db = 20 * Math.log10(Math.max(peak, 1e-4));
      el.style.setProperty(
        '--lv',
        Math.max(0, Math.min(1, (db + 54) / 54)).toFixed(3),
      );
    } else el?.style.setProperty('--lv', '0');
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}

/** What's in the way of the camera (`phase`), and what to do; `more`:
    the screen's own (ScreenRecorder.jsx). */
export function Said({ phase, why, onAsk, onAgain, more }) {
  const say = {
    start: null,
    ask: {
      icon: 'webcam',
      title: 'Allow your camera',
      text: `Fil asks your browser to use your camera and microphone for this take. Nothing is recorded until you press record.`,
      act: ['Allow camera and microphone', onAsk],
    },
    denied: {
      icon: 'lock',
      title: 'The camera is blocked',
      text: 'This site isn’t allowed to use your camera. Click the camera or settings icon in the address bar, allow Camera and Microphone, then try again.',
      act: ['Try again', onAgain],
    },
    system: {
      icon: 'lock',
      title: 'macOS is blocking the camera',
      text: 'Your browser isn’t allowed to use the camera. Open System Settings › Privacy & Security › Camera, turn on your browser, restart it, then try again.',
      act: ['Try again', onAgain],
    },
    none: {
      icon: 'webcam',
      title: 'No camera found',
      text: 'Plug in a camera, or turn one on, then try again.',
      act: ['Try again', onAgain],
    },
    busy: {
      icon: 'webcam',
      title: 'The camera is in use',
      text: 'Another app or tab is using the camera. Close it there, then try again.',
      act: ['Try again', onAgain],
    },
    lost: {
      icon: 'webcam',
      title: 'The camera stopped',
      text: 'It was unplugged or disconnected. Plug it back in or pick another, then try again.',
      act: ['Try again', onAgain],
    },
    unsupported: {
      icon: 'warn',
      title: 'This browser can’t record',
      text: 'Recording needs a camera and MediaRecorder: try Chrome, Edge or Safari.',
      act: null,
    },
    error: {
      icon: 'warn',
      title: 'The camera couldn’t start',
      text: why || 'Something went wrong opening it.',
      act: ['Try again', onAgain],
    },
    ...more,
  }[phase];
  if (!say) return null;
  return (
    <div className={'ve-rec-said p-' + phase}>
      <span className="ve-rec-said-ic">
        <Icon name={say.icon} />
      </span>
      <b>{say.title}</b>
      <p>{say.text}</p>
      {say.act && (
        <span className="ve-rec-said-acts">
          <button
            type="button"
            className={'btn btn-sm' + (phase === 'ask' ? ' btn-primary' : '')}
            onClick={say.act[1]}
          >
            {say.act[0]}
          </button>
        </span>
      )}
    </div>
  );
}

/** Plays or pauses a take's <video> (from the start again once it's ended). */
export function togglePlay(v) {
  if (!v) return;
  if (v.paused || v.ended) {
    if (v.ended) v.currentTime = 0;
    v.play().catch(() => {});
  } else v.pause();
}

/** A take's player, drawn as the editor's (Stage.jsx's transport): play,
    the time and where it is. `video`: the <video>'s ref; `len`: its length
    where the file doesn't say (a WebM's, until it's been played through). */
export function TakeControls({ video, len = 0 }) {
  const [at, setAt] = useState({ t: 0, d: len, on: false });
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let raf = 0;
    const read = () =>
      setAt({
        t: v.currentTime || 0,
        d: Number.isFinite(v.duration) && v.duration > 0 ? v.duration : len,
        on: !v.paused && !v.ended,
      });
    // Smoothly while it plays; timeupdate comes only four times a second.
    const tick = () => {
      read();
      raf = !v.paused && !v.ended ? requestAnimationFrame(tick) : 0;
    };
    const go = () => {
      cancelAnimationFrame(raf);
      tick();
    };
    const evs = [
      'play',
      'pause',
      'ended',
      'seeked',
      'timeupdate',
      'loadedmetadata',
      'durationchange',
    ];
    evs.forEach((e) => v.addEventListener(e, go));
    go();
    return () => {
      cancelAnimationFrame(raf);
      evs.forEach((e) => v.removeEventListener(e, go));
    };
  }, [video, len]);
  const { t, d, on } = at;
  return (
    <div className="ve-transport ve-rec-player">
      <button
        type="button"
        className="ve-play"
        aria-label={on ? 'Pause' : 'Play'}
        data-tip={on ? 'Pause' : 'Play'}
        data-key="Space"
        onClick={() => togglePlay(video.current)}
      >
        <Icon name={on ? 'pause' : 'play'} />
      </button>
      <span className="ve-time">
        <b>{clock(t)}</b>
        <span> / {clock(d)}</span>
      </span>
      <input
        type="range"
        aria-label="Where the take is"
        min={0}
        max={d || 1}
        step={0.01}
        value={Math.min(t, d || 1)}
        style={{ '--v': `${d ? Math.min(100, (t / d) * 100) : 0}%` }}
        onChange={(e) => {
          const v = video.current;
          if (v) v.currentTime = +e.target.value;
        }}
      />
    </div>
  );
}
