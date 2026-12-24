import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import {
  ToolFrame,
  useFit,
  useKeys,
  useCropBox,
  CropBox,
} from '../ImageTools.jsx';
import { CROP_SHAPES, shapeLabel, madeName } from '../imageTools.js';
import { want, release } from './fileCache.js';
import { lookVideo, videoKind, copiesPart } from './lookRender.js';
import { trimOf, trimmed, trimClock, cropRect, cropped } from './videoTools.js';
import { trimMax } from '../videoLinks.js';
import './videoLook.css';
import './videoTools.css';

/* A video's Trim and Crop in its full view's Edit (ImageEditor.jsx
   FullView), beside Effects (VideoLook.jsx) on the same rail: the video
   plays on the stage as it is; Trim keeps the part between its bar's two
   ends, Crop the box drawn over it (as a picture's Crop, ImageTools.jsx
   useCropBox). Each is made again in this browser (lookRender.js), free,
   with its sound, as a new video beside this one (`setup.onFiles`); a
   plain trim of an MP4 or a QuickTime file is copied as it is instead,
   in moments and losing nothing, and a trim of a video brought in may be
   as large as it was (trimMost). The sums are in videoTools.js. */

const clock = (s) => {
  const r = Math.max(0, Math.floor(s || 0)),
    h = Math.floor(r / 3600),
    m = Math.floor((r % 3600) / 60),
    ss = String(r % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
const pct = (k) => `${Math.round((k || 0) * 100)}%`;
const saving = (busy) => `Saving the video · ${pct(busy.k)}. Keep this open.`;

/** The most a trim of `asset` may be: as large as it was when it was brought in
    (`setup.imports`), else the largest file kept. */
const trimMost = (asset, setup) =>
  asset.source && setup.imports ? trimMax(asset.size_bytes) : setup.fileMax;

/** Video `asset`'s file, once (kept for the tab, as the video editor keeps
    it): { file: { blob, url }, got (0–1 while it loads), failed }. */
function useVideoFile(asset) {
  const [file, setFile] = useState(null);
  const [got, setGot] = useState(0);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let on = true,
      url = null;
    const sub = () => on && setGot(f.got || 0);
    const f = want(asset.id, () => asset.url, { now: true, sub });
    f.promise
      .then(() => {
        if (!on) return;
        url = URL.createObjectURL(f.blob);
        setFile({ blob: f.blob, url });
      })
      .catch(
        (e) => on && setFailed(e?.message || 'This video couldn’t be loaded.'),
      );
    return () => {
      on = false;
      release(f, sub);
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset.id]);
  return { file, got, failed };
}

/** Video file `file`'s kind (lookRender.js videoKind) once it's loaded:
    whether its parts can be copied as they are. */
function useVideoKind(file) {
  const [kind, setKind] = useState(null);
  useEffect(() => {
    let on = true;
    setKind(null);
    if (file) videoKind(file.blob).then((k) => on && setKind(k));
    return () => void (on = false);
  }, [file]);
  return kind;
}

/** The `<video>` in `ref` as it plays: its size, length, time and whether
    it's playing; `toggle` plays or pauses it, `seek(t)` moves it. Hidden
    (`active` false): paused. */
function useVideoPlay(ref, file, active) {
  const [nat, setNat] = useState(null);
  const [len, setLen] = useState(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v || !file) return;
    let raf = 0;
    const meta = () => {
      setNat([v.videoWidth, v.videoHeight]);
      setLen(v.duration || 0);
    };
    const tick = () => {
      setT(v.currentTime);
      if (!v.paused) raf = requestAnimationFrame(tick);
    };
    const play = () => {
      setPlaying(true);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      setPlaying(false);
      setT(v.currentTime);
    };
    const moved = () => setT(v.currentTime);
    v.addEventListener('loadedmetadata', meta);
    v.addEventListener('play', play);
    v.addEventListener('pause', stop);
    v.addEventListener('ended', stop);
    v.addEventListener('seeked', moved);
    if (v.readyState >= 1) meta();
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener('loadedmetadata', meta);
      v.removeEventListener('play', play);
      v.removeEventListener('pause', stop);
      v.removeEventListener('ended', stop);
      v.removeEventListener('seeked', moved);
    };
  }, [file]);
  useEffect(() => {
    if (!active) ref.current?.pause();
  }, [active]);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };
  const seek = (to) => {
    const v = ref.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(len || 0, to));
    setT(v.currentTime);
  };
  return { nat, len, t, playing, toggle, seek };
}

/** What a tool says while its video loads, or why it can't. */
function Loading({ failed, got }) {
  return failed ? (
    <p className="lv-ed-note">{failed}</p>
  ) : (
    <span className="lv-vl-load">
      <span className="spin" aria-hidden="true" />
      {got > 0 && got < 1
        ? `Loading the video · ${pct(got)}`
        : 'Loading the video'}
    </span>
  );
}

/** The video made again by `make` (lookVideo's options), no larger than
    `most` bytes, kept beside `asset` as `tool`'s: { busy ({ k, copy, up }
    as it goes: `copy` while a part is copied as it is, `up` while it's
    saved), save (`copy`: it's expected to be), stop }. */
function useMake(asset, setup, file, tool, most = setup.fileMax) {
  const [busy, setBusy] = useState(null);
  const stop = useRef(false);
  const shown = useRef(0);
  useEffect(() => () => void (stop.current = true), []);
  async function save(opts, ratio, copy = false) {
    if (busy || !file) return;
    stop.current = false;
    shown.current = 0;
    setBusy({ k: 0, copy });
    try {
      const out = await lookVideo(file.blob, {
        ...opts,
        name: madeName(asset, tool, 'mp4'),
        most,
        // Told as it moves a whole percent (a copy hears of every frame).
        progress: (k, how) => {
          const at = Math.floor(k * 100);
          if (at !== shown.current)
            setBusy({ k: ((shown.current = at), k), copy: how === 'copy' });
        },
        stopped: () => stop.current,
      });
      if (stop.current) return setBusy(null);
      // Then its upload, which can't be stopped (a long trim's takes a while).
      const up = (sent, total) =>
        total > 0 && setBusy({ k: Math.min(0.99, sent / total), up: true });
      if (
        !(await setup.onFiles([out], asset, {
          tool,
          ratios: ratio ? [ratio] : [],
          onProgress: up,
        }))
      )
        setBusy(null);
    } catch (e) {
      if (!stop.current)
        setup.toast?.(e?.message || 'This video couldn’t be made.', {
          bad: true,
        });
      setBusy(null);
    }
  }
  return { busy, save, stop: () => (stop.current = true) };
}

/** Play or pause, as the video editor's. */
function PlayButton({ playing, disabled, onClick }) {
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={playing ? 'Pause' : 'Play'}
      data-tip={playing ? 'Pause' : 'Play'}
      data-key="space"
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={playing ? 'pause' : 'play'} />
    </button>
  );
}

/** Trim: the part of the video between its bar's two ends, dragged, set at
    the playhead with I and O, or moved a tenth of a second (a second with
    Shift) by the arrow keys on an end. It plays inside the part. */
export function VideoTrim({ asset, setup, active, rail, tabs, onClose }) {
  const stage = useRef(),
    video = useRef(),
    bar = useRef(),
    drag = useRef(null);
  const { file, got, failed } = useVideoFile(asset);
  const { nat, len, t, playing, toggle, seek } = useVideoPlay(
    video,
    file,
    active,
  );
  const fitted = useFit(stage, nat);
  const [part, setPart] = useState(null);
  const [s, e] = part || [0, len];
  const changed = trimmed(len, [s, e]);
  const most = trimMost(asset, setup);
  const { busy, save, stop } = useMake(asset, setup, file, 'trim', most);
  const kind = useVideoKind(file);
  // Copied as it is (quick, and nothing lost) rather than made again.
  const quick =
    changed &&
    !!kind &&
    copiesPart({ ...kind, bytes: file.blob.size, part: [s, e], most });
  const set = (a, b) => setPart(trimOf(len, a, b));
  // Playing stays inside the part: from its start when outside it, and
  // stopping at its end.
  useEffect(() => {
    const v = video.current;
    if (v && playing && (t >= e - 0.02 || t < s - 0.05)) {
      if (t >= e - 0.02) {
        v.pause();
        seek(e);
      } else seek(s);
    }
  }, [t, playing]);
  const play = () => {
    if (!playing && (t >= e - 0.05 || t < s)) seek(s);
    toggle();
  };
  const timeAt = (ev) => {
    const r = bar.current.getBoundingClientRect();
    return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * len;
  };
  function down(ev) {
    if (ev.button !== 0 || !len || busy) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const end = ev.target.closest('[data-end]')?.dataset.end || 'head';
    drag.current = end;
    if (end === 'head') seek(timeAt(ev));
  }
  function move(ev) {
    const d = drag.current;
    if (!d) return;
    const at = timeAt(ev);
    if (d === 'head') seek(at);
    else if (d === 's')
      (set(Math.min(at, e - 0.5), e), seek(Math.min(at, e - 0.5)));
    else (set(s, Math.max(at, s + 0.5)), seek(Math.max(at, s + 0.5)));
  }
  const up = () => (drag.current = null);
  const nudge = (end, by) =>
    end === 's'
      ? set(Math.min(s + by, e - 0.5), e)
      : set(s, Math.max(e + by, s + 0.5));
  useKeys(active, onClose, (ev) => {
    if (
      ev.target.closest?.('input,textarea,select,[contenteditable="true"]') ||
      busy
    )
      return;
    const k = ev.key.toLowerCase();
    if (ev.key === ' ' && !ev.target.closest?.('button,a')) {
      ev.preventDefault();
      play();
    } else if (k === 'i' && !ev.metaKey && !ev.ctrlKey) {
      ev.preventDefault();
      set(Math.min(t, e - 0.5), e);
    } else if (k === 'o' && !ev.metaKey && !ev.ctrlKey) {
      ev.preventDefault();
      set(s, Math.max(t, s + 0.5));
    } else if (ev.key === 'Enter' && !ev.target.closest?.('button,a')) {
      ev.preventDefault();
      if (changed) save({ trim: [s, e] }, nat && nat[1] / nat[0], quick);
    }
  });
  const at = (x) => `${len ? (x / len) * 100 : 0}%`;
  const end = (id, x, label) => (
    <span
      className="lv-vt-end"
      data-end={id}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(len * 10) / 10}
      aria-valuenow={Math.round(x * 10) / 10}
      aria-valuetext={trimClock(x)}
      data-tip={`${label} · ${trimClock(x)}`}
      style={{ left: at(x) }}
      onKeyDown={(ev) => {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        ev.preventDefault();
        ev.stopPropagation();
        nudge(id, (ev.key === 'ArrowLeft' ? -1 : 1) * (ev.shiftKey ? 1 : 0.1));
      }}
    />
  );
  return (
    <ToolFrame
      asset={asset}
      label="Trim video"
      sub={changed ? `${trimClock(s)} to ${trimClock(e)}` : 'Trim'}
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      panel={
        <div className="lv-ed-compose lv-tool-panel lv-vl-panel">
          <div className="lv-ed-row lv-vl-play">
            <PlayButton
              playing={playing}
              disabled={!file || !!busy}
              onClick={play}
            />
            <span className="lv-vl-time">
              {clock(t)} / {clock(len)}
            </span>
            <div
              ref={bar}
              className={'lv-vt-bar' + (busy ? ' is-busy' : '')}
              aria-label="The part kept"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
            >
              <i
                className="lv-vt-kept"
                style={{ left: at(s), width: at(e - s) }}
              />
              <i className="lv-vt-head" style={{ left: at(t) }} />
              {len > 0 && end('s', s, 'Start')}
              {len > 0 && end('e', e, 'End')}
            </div>
          </div>
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {busy
                ? busy.up
                  ? saving(busy)
                  : busy.copy
                    ? `Copying the part · ${pct(busy.k)}. Keep this open.`
                    : `Making the video · ${pct(busy.k)}. Keep this open; it’s made on this computer.`
                : changed
                  ? `Keeps ${trimClock(s)} to ${trimClock(e)}, ${trimClock(e - s)} long.${quick ? ' Copied as it is, so it’s quick and loses nothing.' : ''} Saved as a new video beside this one, with its sound. Free.`
                  : 'Drag the ends of the bar, or press I and O at the playhead. Trimming is free.'}
            </span>
            {busy ? (
              !busy.up && (
                <button
                  type="button"
                  className="btn btn-sm btn-plain"
                  onClick={stop}
                >
                  Stop
                </button>
              )
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-plain"
                disabled={!changed}
                onClick={() => setPart(null)}
              >
                Reset
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!changed || !!busy}
              onClick={() =>
                save({ trim: [s, e] }, nat && nat[1] / nat[0], quick)
              }
            >
              <Icon name="scissors" />
              {busy
                ? `${busy.up ? 'Saving' : 'Trimming'} · ${pct(busy.k)}`
                : 'Trim'}
            </button>
          </div>
        </div>
      }
    >
      {!fitted && <Loading failed={failed} got={got} />}
      <div
        className="lv-ed-canvas"
        hidden={!fitted}
        style={fitted ? { width: fitted[0], height: fitted[1] } : undefined}
      >
        <div className="lv-ed-frame lv-vt-frame" onClick={play}>
          {file && (
            <video
              ref={video}
              className="lv-vt-video"
              src={file.url}
              playsInline
              preload="auto"
              aria-label={asset.prompt || asset.name}
            />
          )}
        </div>
      </div>
    </ToolFrame>
  );
}

/** Crop: the box drawn over the video (as a picture's Crop), in a shape or
    free; it plays, or scrubs to a moment, to frame it. */
export function VideoCrop({ asset, setup, active, rail, tabs, onClose }) {
  const stage = useRef(),
    video = useRef(),
    frame = useRef();
  const { file, got, failed } = useVideoFile(asset);
  const { nat, len, t, playing, toggle, seek } = useVideoPlay(
    video,
    file,
    active,
  );
  const fitted = useFit(stage, nat);
  const { busy, save, stop } = useMake(asset, setup, file, 'crop');
  const crop = useCropBox(nat, frame, !!busy);
  const rect = crop.whole && nat ? cropRect(crop.whole, nat) : null;
  const changed = !!rect && cropped(rect, nat);
  const go = () => changed && save({ crop: rect }, rect.height / rect.width);
  useKeys(active, onClose, (ev) => {
    if (
      ev.target.closest?.('input,textarea,select,button,a,[role=slider]') ||
      busy
    )
      return;
    if (ev.key === ' ') {
      ev.preventDefault();
      toggle();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      go();
    }
  });
  return (
    <ToolFrame
      asset={asset}
      label="Crop video"
      sub={rect ? `Crop to ${rect.width} × ${rect.height}` : 'Crop'}
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      panel={
        <div className="lv-ed-compose lv-tool-panel lv-vl-panel">
          <div className="seg lv-ed-shapes" role="group" aria-label="Shape">
            {CROP_SHAPES.map((sh) => (
              <button
                key={sh}
                type="button"
                aria-pressed={crop.shape === sh}
                disabled={!!busy}
                onClick={() => crop.pick(sh)}
              >
                {shapeLabel(sh)}
              </button>
            ))}
          </div>
          <div className="lv-ed-row lv-vl-play">
            <PlayButton
              playing={playing}
              disabled={!file || !!busy}
              onClick={toggle}
            />
            <span className="lv-vl-time">
              {clock(t)} / {clock(len)}
            </span>
            <input
              type="range"
              className="lv-vl-scrub"
              aria-label="Time"
              min={0}
              max={len || 1}
              step={0.01}
              value={t}
              style={{ '--v': `${len ? (t / len) * 100 : 0}%` }}
              disabled={!file || !!busy}
              onChange={(ev) => seek(+ev.target.value)}
            />
          </div>
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {busy
                ? busy.up
                  ? saving(busy)
                  : `Making the video · ${pct(busy.k)}. Keep this open; it’s made on this computer.`
                : changed
                  ? `${rect.width} × ${rect.height}. Saved as a new video beside this one, with its sound. Free.`
                  : 'Drag a corner or an edge, or draw a new box. Cropping is free.'}
            </span>
            {busy ? (
              !busy.up && (
                <button
                  type="button"
                  className="btn btn-sm btn-plain"
                  onClick={stop}
                >
                  Stop
                </button>
              )
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-plain"
                disabled={!changed}
                onClick={crop.reset}
              >
                Reset
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!changed || !!busy}
              onClick={go}
            >
              <Icon name="crop" />
              {busy
                ? `${busy.up ? 'Saving' : 'Cropping'} · ${pct(busy.k)}`
                : 'Crop'}
            </button>
          </div>
        </div>
      }
    >
      {!fitted && <Loading failed={failed} got={got} />}
      <div
        className="lv-ed-canvas"
        hidden={!fitted}
        style={fitted ? { width: fitted[0], height: fitted[1] } : undefined}
      >
        <div
          ref={frame}
          className="lv-ed-frame lv-crop lv-vt-frame"
          {...crop.handlers}
        >
          {file && (
            <video
              ref={video}
              className="lv-vt-video"
              src={file.url}
              playsInline
              preload="auto"
              aria-label={asset.prompt || asset.name}
            />
          )}
          <CropBox nat={nat} box={crop.box} moving={crop.moving} />
        </div>
      </div>
    </ToolFrame>
  );
}
