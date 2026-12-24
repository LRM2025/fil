import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { ToolFrame, useFit, useKeys } from '../ImageTools.jsx';
import EffectsSection, { Slide } from '../EffectsSection.jsx';
import { Section, IconBtn } from '../design/designFields.jsx';
import { madeName } from '../imageTools.js';
import { want, release } from './fileCache.js';
import EyeContactSection from './EyeContactSection.jsx';
import {
  drawLook,
  lookVideo,
  lookEffects,
  lookChanged,
  NO_LOOK,
  LOOK_LIGHT,
  LOOK_COLOUR,
} from './lookRender.js';
import './videoLook.css';

/* A video's Edit tab in the full view (ImageEditor.jsx FullView): a camera
   take, or any video, given its look after it's recorded. Eye contact is
   NVIDIA's, in the cloud, where the canvas offers it (`setup.eyes`,
   EyeContactSection.jsx): it makes a video of its own, beside this one.
   Light and Colour are the sliders a take most often needs (exposure,
   contrast, highlights, shadows, warmth, tint, saturation), and Effects
   has the rest (grain, sharpen, a vignette, blur…), as the video editor's
   clips and pictures have them (effects.js). It plays as it'll be made,
   with Before held for the take as it was; Save video makes it again in
   this browser (lookRender.js), free, as a new video beside this one
   (`setup.onFiles`, as the picture tools' files). `onShow` shows another
   video in the full view (the eye contact one, once it's made). It's
   Effects on the video's rail, beside Trim and Crop (VideoTools.jsx). */

const clock = (s) => {
  const r = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
};

export default function VideoLook({
  asset,
  setup,
  active,
  rail,
  tabs,
  onClose,
  onShow,
}) {
  const stage = useRef(),
    view = useRef(),
    video = useRef(),
    scrub = useRef(),
    now = useRef(),
    hist = useRef({ past: [], future: [], merge: null, at: 0 }),
    stop = useRef(false);
  const [file, setFile] = useState(null);
  const [got, setGot] = useState(0);
  const [failed, setFailed] = useState('');
  const [nat, setNat] = useState(null);
  const [len, setLen] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [look, setLook] = useState(NO_LOOK);
  const [before, setBefore] = useState(false);
  // Making the video: { k } as it goes.
  const [busy, setBusy] = useState(null);
  const fitted = useFit(stage, nat);

  // The file, once (kept for the tab, as the video editor keeps it).
  useEffect(() => {
    let on = true,
      url = null;
    const f = want(asset.id, () => asset.url, {
      now: true,
      sub: () => on && setGot(f.got || 0),
    });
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
      stop.current = true;
      release(f);
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset.id]);

  const fx = useMemo(() => lookEffects(look), [look]);
  const changed = lookChanged(look);

  // Each frame as it'll be made (the take as it was while Before's held),
  // as large as it shows (no larger than the video).
  const drawn = useRef(null);
  drawn.current = { fx: before ? [] : fx, fitted };
  const draw = (t) => {
    const v = video.current,
      cv = view.current,
      d = drawn.current;
    if (!v || !cv || !d.fitted || v.readyState < 2 || !v.videoWidth) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(
      1,
      Math.min(v.videoWidth, Math.round(d.fitted[0] * dpr)),
    );
    const h = Math.max(1, Math.round((w * v.videoHeight) / v.videoWidth));
    drawLook(cv, v, d.fx, w, h);
    if (scrub.current) {
      scrub.current.value = t;
      scrub.current.style.setProperty('--v', `${len ? (t / len) * 100 : 0}%`);
    }
    if (now.current) now.current.textContent = clock(t);
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    const v = video.current;
    if (!v || !file) return;
    let on = true,
      id = 0;
    const tick = (_, meta) => {
      if (!on) return;
      drawRef.current(meta.mediaTime);
      id = v.requestVideoFrameCallback(tick);
    };
    if (v.requestVideoFrameCallback) id = v.requestVideoFrameCallback(tick);
    const still = () => drawRef.current(v.currentTime);
    const meta = () => {
      setNat([v.videoWidth, v.videoHeight]);
      setLen(v.duration || 0);
    };
    v.addEventListener('loadedmetadata', meta);
    v.addEventListener('loadeddata', still);
    v.addEventListener('seeked', still);
    return () => {
      on = false;
      v.cancelVideoFrameCallback?.(id);
      v.removeEventListener('loadedmetadata', meta);
      v.removeEventListener('loadeddata', still);
      v.removeEventListener('seeked', still);
    };
  }, [file]);
  // A change shows at once, playing or not.
  useEffect(() => {
    if (video.current) draw(video.current.currentTime);
  });
  // Hidden (View, or closed): quiet.
  useEffect(() => {
    if (!active) video.current?.pause();
  }, [active]);

  // Each change one step to undo (a slider's drag one step).
  const change = (next, o) => {
    const h = hist.current;
    const t = Date.now();
    if (!(o?.merge && h.merge === o.merge && t - h.at < 1500))
      h.past = [...h.past.slice(-59), look];
    h.future = [];
    h.merge = o?.merge || null;
    h.at = t;
    setLook(next);
  };
  const step = (back) => {
    const h = hist.current;
    const from = back ? h.past : h.future;
    if (!from.length) return;
    (back ? h.future : h.past).push(look);
    h.merge = null;
    setLook(from.pop());
  };
  const setAdj = (t, v, o) =>
    change(
      { ...look, adj: { ...look.adj, [t]: v } },
      { merge: o?.merge && `adj-${t}` },
    );

  async function save() {
    if (!changed || busy || !file) return;
    stop.current = false;
    video.current?.pause();
    setBusy({ k: 0 });
    try {
      const name = madeName(asset, 'look', 'mp4');
      const out = await lookVideo(file.blob, {
        fx,
        name,
        most: setup.fileMax,
        progress: (k) => setBusy({ k }),
        stopped: () => stop.current,
      });
      if (stop.current) return;
      if (
        !(await setup.onFiles([out], asset, {
          tool: 'look',
          ratios: nat ? [nat[1] / nat[0]] : [],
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
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };
  useKeys(active, onClose, (e) => {
    if (e.target.closest?.('input,textarea,select,[contenteditable="true"]'))
      return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      step(!e.shiftKey);
    } else if (e.key === ' ' && !e.target.closest?.('button,a,[role=slider]')) {
      e.preventDefault();
      toggle();
    } else if (
      e.key === 'Enter' &&
      !e.target.closest?.('button,a,[role=slider]')
    ) {
      e.preventDefault();
      save();
    }
  });

  const sliders = (list) =>
    list.map(([t, label]) => (
      <Slide
        key={t}
        label={label}
        value={look.adj[t] || 0}
        min={-100}
        max={100}
        def={0}
        onChange={(v, o) => setAdj(t, v, o)}
      />
    ));
  const anyAdj = (list) => list.some(([t]) => look.adj[t]);
  const resetAdj = (list) => {
    const adj = { ...look.adj };
    for (const [t] of list) delete adj[t];
    change({ ...look, adj });
  };
  const shown = fx.filter((e) => !e.off).length;
  const sub = shown
    ? `${shown} ${shown === 1 ? 'effect' : 'effects'}`
    : setup.eyes
      ? 'Eye contact, light and colour'
      : 'Light and colour';
  const pct = (k) => `${Math.round((k || 0) * 100)}%`;
  return (
    <ToolFrame
      asset={asset}
      label="Edit video"
      sub={sub}
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      side={
        <aside
          className="dz-right lv-lx-insp lv-fx-insp lv-vl-insp"
          aria-label="Look"
          aria-disabled={!!busy}
        >
          <div className="lv-lx-ibody">
            {setup.eyes && (
              <EyeContactSection
                asset={asset}
                eyes={setup.eyes}
                onShow={onShow}
              />
            )}
            <Section
              title="Light"
              actions={
                anyAdj(LOOK_LIGHT) && (
                  <IconBtn
                    icon="undo"
                    tip="Reset"
                    onClick={() => resetAdj(LOOK_LIGHT)}
                  />
                )
              }
            >
              {sliders(LOOK_LIGHT)}
            </Section>
            <Section
              title="Colour"
              actions={
                anyAdj(LOOK_COLOUR) && (
                  <IconBtn
                    icon="undo"
                    tip="Reset"
                    onClick={() => resetAdj(LOOK_COLOUR)}
                  />
                )
              }
            >
              {sliders(LOOK_COLOUR)}
            </Section>
            <EffectsSection
              list={look.fx}
              kind="look"
              size={nat ? Math.max(...nat) : 1920}
              hint="Grain, sharpen, a vignette, blur and more."
              onChange={(next, o) => change({ ...look, fx: next || [] }, o)}
            />
          </div>
        </aside>
      }
      panel={
        <div className="lv-ed-compose lv-tool-panel lv-vl-panel">
          <div className="lv-ed-row lv-vl-play">
            <button
              type="button"
              className="icon-btn"
              aria-label={playing ? 'Pause' : 'Play'}
              data-tip={playing ? 'Pause' : 'Play'}
              data-key="space"
              disabled={!file || !!busy}
              onClick={toggle}
            >
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
            <span className="lv-vl-time">
              <span ref={now}>0:00</span> / {clock(len)}
            </span>
            <input
              ref={scrub}
              type="range"
              className="lv-vl-scrub"
              aria-label="Time"
              min={0}
              max={len || 1}
              step={0.01}
              defaultValue={0}
              disabled={!file || !!busy}
              onChange={(e) => {
                const v = video.current;
                if (v) v.currentTime = +e.target.value;
              }}
            />
          </div>
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {busy
                ? `Making the video · ${pct(busy.k)}. Keep this open; it’s made on this computer.`
                : changed
                  ? 'Saved as a new video beside this one, at its full size and with its sound. Free.'
                  : 'Change its light and colour, or add effects. Free.'}
            </span>
            {busy ? (
              <button
                type="button"
                className="btn btn-sm btn-plain"
                onClick={() => (stop.current = true)}
              >
                Stop
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-plain"
                  disabled={!changed}
                  aria-pressed={before}
                  data-tip="Hold to see the original"
                  onPointerDown={() => setBefore(true)}
                  onPointerUp={() => setBefore(false)}
                  onPointerLeave={() => setBefore(false)}
                  onBlur={() => setBefore(false)}
                >
                  Before
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-plain"
                  disabled={!changed}
                  onClick={() => change(NO_LOOK)}
                >
                  Reset
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!changed || !!busy}
              onClick={save}
            >
              <Icon name="sliders" />
              {busy ? `Saving · ${pct(busy.k)}` : 'Save video'}
            </button>
          </div>
        </div>
      }
    >
      {failed ? (
        <p className="lv-ed-note">{failed}</p>
      ) : (
        !fitted && (
          <span className="lv-vl-load">
            <span className="spin" aria-hidden="true" />
            {got > 0 && got < 1
              ? `Loading the video · ${pct(got)}`
              : 'Loading the video'}
          </span>
        )
      )}
      {file && (
        <video
          ref={video}
          className="lv-vl-src"
          src={file.url}
          playsInline
          preload="auto"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        />
      )}
      <div
        className="lv-ed-canvas"
        hidden={!fitted}
        style={fitted ? { width: fitted[0], height: fitted[1] } : undefined}
      >
        <div className="lv-ed-frame lv-fx-frame lv-vl-frame" onClick={toggle}>
          <canvas
            ref={view}
            aria-label={asset.prompt || asset.name}
            role="img"
          />
        </div>
      </div>
    </ToolFrame>
  );
}
