import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Section, Select } from '../design/designFields.jsx';
import * as E from './edit.js';
import { drawFrame } from './frame.js';
import { MediaStore } from './media.js';
import { loadCursor } from './cursorTrack.js';
import { fitFor, pictureOf, renderEdit, tempFile } from './render.js';
import { LookPanel } from './CamLook.jsx';
import { lookOfClip, lookOn, lookPatch } from './camLook.js';
import { NO_LOOK } from './lookRender.js';
import { cutLoaded, onCutReady } from './cutout.js';
import ScreenLook from './ScreenLook.jsx';
import ZoomStrip, { packZooms, zoomPick } from './ZoomStrip.jsx';
import { zoomsOf } from './screenFx.js';
import { TakeControls, togglePlay } from './RecordKit.jsx';
import {
  TAKE_CAMS,
  TAKE_RATIOS,
  TAKE_RES,
  VOICE_LUFS,
  camOf,
  camShape,
  screenOf,
  takeFacts,
  withClean,
} from './recNode.js';
import { patchTake, withCamShape, withRatio } from './recTake.js';
import { recScrim } from './record.js';
import '../design/design.css';
import './video.css';
import './record.css';
import './recNode.css';

/* A screen recording's video, made on the canvas (recNode.js): its take
   played as the video will show it (drawn as the video editor's stage and
   export draw it, frame.js), its zooms on a strip under it (ZoomStrip.jsx:
   picked, dragged, a double-click adds one), and the video editor's own
   settings for a screen take beside it (ScreenLook.jsx: zooms following
   the cursor or held, the cursor's style, colour, size and smoothing,
   hidden while still, rings where it clicks, background, inset, corners,
   shadow, motion blur), with the frame's shape, its size and the camera's
   shape. Make video draws it into an MP4 here (render.js) and it becomes
   the node's file. */

const r1 = (n) => Math.round(n * 10) / 10;

/** `name`: the node's; `edit`: its take's (takeEdit's); `url(id)`: a
    library file's link; `cursors`: takes' cursors known here, by file;
    `res`: the size it was made at; `made`: it has a video already;
    `onChange(edit)` keeps a change; `onMake(file, edit, res, progress)`
    keeps the video made; `onRetake()`; `max`: the largest file kept; `onClose`.
    `clean`: its take's clean voice as the node has it now (a clip's `clean`,
    recNode.js landClean), heard in the video made; `cleaning`: it's on its way.
    `lookBacks`: what can go behind someone cut out of its camera
    (Recorder.jsx's). */
export default function ScreenTake({
  name,
  edit: first,
  url,
  res: firstRes = 1080,
  made,
  max,
  clean = null,
  cleaning = false,
  lookBacks,
  onChange,
  onMake,
  onRetake,
  onClose,
}) {
  const [edit, setEdit] = useState(first);
  const editRef = useRef(edit);
  editRef.current = edit;
  const [res, setRes] = useState(firstRes);
  // 'load' (its files coming), 'ready', 'making', 'failed' (to load).
  const [phase, setPhase] = useState('load');
  const [got, setGot] = useState(0);
  const [why, setWhy] = useState('');
  const [pct, setPct] = useState(null);
  const [what, setWhat] = useState('');
  const [src, setSrc] = useState({});
  const changed = useRef(false);
  const stopped = useRef(false);
  const gone = useRef(false);
  const vid = useRef(null);
  const camV = useRef(null);
  const cv = useRef(null);
  const stripBox = useRef(null);
  const [stripW, setStripW] = useState(0);
  const s = screenOf(edit);
  const cam = camOf(edit);
  const F = E.frameOf(edit.ratio);
  const len = E.lengthOf(edit);

  // Its files, as the editor has them (fileCache.js: a take just recorded
  // is here already); fetched once, kept for Make video.
  const storeRef = useRef(null);
  // (Links as they are now: a clean voice lands after this opens.)
  const urlNow = useRef(url);
  urlNow.current = url;
  const ids = [s?.asset, cam?.asset].filter(Boolean);
  useEffect(() => {
    gone.current = false;
    stopped.current = false;
    // (This one's, let go when it's closed: its links with it.)
    let off = false;
    const store = (storeRef.current = new MediaStore({
      url: (id) => urlNow.current(id),
      onChange: () => !off && setGot(progressOf()),
    }));
    const progressOf = () =>
      ids.length
        ? ids.reduce(
            (sum, id) =>
              sum +
              (store.status(id)?.state === 'ready'
                ? 1
                : store.status(id)?.got || 0),
            0,
          ) / ids.length
        : 1;
    (async () => {
      try {
        const links = await Promise.all(ids.map((id) => store.href(id, true)));
        // Its cursor, so zooms follow it and Fil draws it.
        if (s?.asset) await loadCursor(store, s.asset).catch(() => null);
        if (off) return;
        setSrc(Object.fromEntries(ids.map((id, i) => [id, links[i]])));
        setPhase('ready');
      } catch (e) {
        if (off) return;
        setWhy(e?.message || 'The take couldn’t be read.');
        setPhase('failed');
      }
    })();
    return () => {
      off = true;
      gone.current = true;
      stopped.current = true;
      zoomPick.set(null);
      store.dispose();
    };
  }, []);

  // A change: shown at once, kept on the node (from Close and Make video).
  const change = (fn) => {
    const next = typeof fn === 'function' ? fn(editRef.current) : fn;
    if (next === editRef.current) return;
    changed.current = true;
    editRef.current = next;
    setEdit(next);
  };
  const close = () => {
    if (phase === 'making') return;
    if (changed.current) onChange(editRef.current);
    onClose();
  };

  // The time, for the settings (ScreenLook) and the strip.
  const clock = useMemo(() => {
    const subs = new Set();
    let t = 0;
    return {
      get: () => t,
      sub: (f) => (subs.add(f), () => subs.delete(f)),
      set(v) {
        if (Math.abs(v - t) < 1e-4) return;
        t = v;
        subs.forEach((f) => f());
      },
    };
  }, []);
  const seek = (tl) => {
    const v = vid.current;
    const c = screenOf(editRef.current);
    if (!v || !c) return;
    v.currentTime = Math.max(
      0,
      Math.min((c.len || len) - 0.01, (c.in || 0) + (tl - c.at) * E.speedOf(c)),
    );
  };
  const ops = useMemo(
    () => ({
      patch: (id, patch) => change((e) => patchTake(e, id, patch)),
      select: () => {},
      seek,
    }),
    [],
  );

  // Drawn as the video will be: each frame when it moves, is resized, or
  // is changed (zooms, the look), the camera in step.
  const drawn = useRef(null);
  // The camera's look (camLook.js), kept on its clip: its controls over the
  // take, Before showing it as it came.
  const [lookOpen, setLookOpen] = useState(false);
  const [lookBefore, setLookBefore] = useState(false);
  const before = useRef(false);
  before.current = lookBefore;
  const [cutting, setCutting] = useState(cutLoaded);
  useEffect(
    () =>
      onCutReady(() => {
        setCutting(true);
        drawn.current = null;
      }),
    [],
  );
  // Its backdrop's picture, once it's here.
  const pictures = useRef(new Map());
  const backId = cam?.cutBg?.asset || '';
  useEffect(() => {
    if (
      !backId ||
      phase === 'load' ||
      phase === 'failed' ||
      pictures.current.has(backId)
    )
      return;
    pictureOf(storeRef.current, backId).then(
      (p) => {
        pictures.current.set(backId, p);
        drawn.current = null;
      },
      () => {},
    );
  }, [backId, phase]);
  useEffect(() => {
    if (phase !== 'ready' && phase !== 'making') return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const v = vid.current,
        c = cv.current;
      if (!v || !c || v.readyState < 2 || !v.videoWidth) return;
      const box = c.parentElement.getBoundingClientRect();
      const kept = editRef.current;
      const camNow = before.current ? camOf(kept) : null;
      const e = camNow
        ? patchTake(kept, camNow.id, lookPatch(camNow, NO_LOOK))
        : kept;
      const Fr = E.frameOf(e.ratio);
      // As big as fits its box, in the frame's shape.
      const k = Math.min(box.width / Fr.w, box.height / Fr.h);
      const cssW = Math.max(1, Math.floor(Fr.w * k)),
        cssH = Math.max(1, Math.floor(Fr.h * k));
      const W = Math.round(cssW * devicePixelRatio),
        H = Math.round(cssH * devicePixelRatio);
      const sc = screenOf(e);
      const tl = sc
        ? sc.at + (v.currentTime - (sc.in || 0)) / E.speedOf(sc)
        : v.currentTime;
      clock.set(tl);
      const cm = camV.current;
      if (cm && !v.paused && Math.abs(cm.currentTime - v.currentTime) > 0.25)
        cm.currentTime = v.currentTime;
      // Again only when something's changed (a few more frames at first,
      // while pictures and the camera's first frame come in).
      const was = drawn.current;
      if (
        was &&
        was.tl === tl &&
        was.W === W &&
        was.H === H &&
        was.e === kept &&
        was.before === !!camNow &&
        was.cam === cm?.readyState &&
        was.fresh <= 0
      )
        return;
      drawn.current = {
        tl,
        W,
        H,
        e: kept,
        before: !!camNow,
        cam: cm?.readyState,
        fresh:
          was && was.tl === tl && was.e === kept && was.before === !!camNow
            ? was.fresh - 1
            : 20,
      };
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
        c.style.width = cssW + 'px';
        c.style.height = cssH + 'px';
      }
      const ctx = c.getContext('2d');
      drawFrame(ctx, e, Math.min(tl, E.lengthOf(e) - 1e-3), {
        W,
        H,
        media: Object.assign(
          (clip) => {
            const el = clip.rec === 'cam' ? cm : v;
            return el && el.readyState >= 2 && el.videoWidth
              ? { img: el, w: el.videoWidth, h: el.videoHeight }
              : null;
          },
          {
            picture: (id) => pictures.current.get(id) || null,
            quick: () => !v.paused,
          },
        ),
      });
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [phase]);
  // The camera played with the take.
  useEffect(() => {
    const v = vid.current,
      c = camV.current;
    if (!v || !c) return;
    const play = () => {
      c.currentTime = v.currentTime;
      c.play().catch(() => {});
    };
    const pause = () => c.pause();
    const sync = () => (c.currentTime = v.currentTime);
    v.addEventListener('play', play);
    v.addEventListener('pause', pause);
    v.addEventListener('seeked', sync);
    return () => {
      v.removeEventListener('play', play);
      v.removeEventListener('pause', pause);
      v.removeEventListener('seeked', sync);
    };
  }, [src]);

  // The strip's width, for its zooms.
  useEffect(() => {
    const el = stripBox.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStripW(el.clientWidth));
    ro.observe(el);
    setStripW(el.clientWidth);
    return () => ro.disconnect();
  }, [phase]);

  const make = async () => {
    if (phase !== 'ready') return;
    // With its clean voice, landed since this opened.
    const e = withClean(editRef.current, clean);
    vid.current?.pause();
    stopped.current = false;
    setPhase('making');
    setPct(0);
    setWhat('Starting');
    setWhy('');
    let file = null;
    try {
      const fps = e.fps || 30;
      const fit =
        max > 0
          ? fitFor(e.ratio, E.lengthOf(e), fps, max, res)
          : { short: res };
      file = await tempFile();
      const blob = await renderEdit(e, {
        store: storeRef.current,
        short: fit.short,
        bitrate: fit.bitrate,
        audio: fit.audio,
        // A clean voice made as loud as it was cleaned to, its peaks held
        // under -1 dBFS (as an export's; loudness.js).
        loud: clean?.id && !clean.off ? VOICE_LUFS : null,
        file,
        front: false,
        stopped: () => stopped.current,
        onProgress: (p, w) => {
          if (gone.current) return;
          setPct(p * 0.85);
          setWhat(w === 'Making frames' ? 'Making the video' : w);
        },
      });
      if (max > 0 && blob.size > max)
        throw new Error(
          'It came out bigger than a file can be. Make it at a smaller size.',
        );
      const out = new File(
        [blob],
        `${String(name || 'Screen recording')
          .replace(/[\\/:*?"<>|]+/g, ' ')
          .slice(0, 80)}.mp4`,
        { type: 'video/mp4' },
      );
      setWhat('Saving');
      await onMake(
        out,
        e,
        res,
        (p) => !gone.current && setPct(0.85 + 0.15 * p),
      );
      changed.current = false;
      if (!gone.current) onClose();
    } catch (err) {
      if (gone.current) return;
      setPhase('ready');
      setPct(null);
      setWhy(
        err?.name === 'AbortError'
          ? 'Stopped. Nothing was changed.'
          : err?.message || 'The video couldn’t be made.',
      );
    } finally {
      file?.drop?.();
    }
  };

  // Its keys: Space plays, Delete deletes the zoom picked, ⌘↵ makes the
  // video, Esc lets go of a zoom, then closes.
  const keys = useRef();
  keys.current = (e) => {
    if (
      e.target.closest?.('input, textarea, select') ||
      document.querySelector('.menu.on')
    )
      return;
    const k = e.key;
    let done = true;
    const pick = zoomPick.get();
    if (k === 'Escape') {
      if (phase === 'making') stopped.current = true;
      else if (pick) zoomPick.set(null);
      else close();
    } else if (k === ' ' && phase === 'ready') togglePlay(vid.current);
    else if (
      (k === 'Delete' || k === 'Backspace') &&
      pick &&
      s &&
      pick.clip === s.id &&
      phase === 'ready'
    ) {
      change((ed) =>
        patchTake(ed, s.id, {
          zooms: packZooms(
            zoomsOf(screenOf(ed)).filter((_, i) => i !== pick.i),
          ),
        }),
      );
      zoomPick.set(null);
    } else if (k === 'Enter' && (e.metaKey || e.ctrlKey) && phase === 'ready')
      make();
    else done = false;
    if (done) e.preventDefault();
    if (done || !(e.metaKey || e.ctrlKey)) e.stopPropagation();
  };
  useEffect(() => {
    const on = (e) => keys.current(e);
    document.addEventListener('keydown', on, true);
    return () => document.removeEventListener('keydown', on, true);
  }, []);

  const busy = phase === 'making';
  const camNow = camShape(edit);
  const lookNow = useMemo(() => (cam ? lookOfClip(cam) : NO_LOOK), [cam]);
  const ar = F.w / F.h;
  return (
    <div
      className={recScrim('rn-take-scrim')}
      role="presentation"
      onPointerDown={(e) => e.target === e.currentTarget && !busy && close()}
    >
      <div
        className="rn-take dz"
        role="dialog"
        aria-modal="true"
        aria-label="Screen recording"
      >
        <header className="ve-rec-h">
          <Icon name="monitor" />
          <b>Screen recording</b>
          <span className="ve-rec-for lv-ellipsis">
            {name || 'Screen recording'} · {takeFacts(edit)}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close"
            data-tip={busy ? 'Making the video…' : 'Close'}
            data-key="Esc"
            disabled={busy}
            onClick={close}
          >
            <Icon name="x" />
          </button>
        </header>
        <div className="rn-take-main">
          <div className="rn-take-left">
            <div className="rn-take-stage" style={{ '--ar': ar }}>
              {src[s?.asset] && (
                <video
                  ref={vid}
                  className="ve-rec-take-src"
                  src={src[s.asset]}
                  playsInline
                  aria-hidden="true"
                />
              )}
              {cam && src[cam.asset] && (
                <video
                  ref={camV}
                  className="ve-rec-take-src"
                  src={src[cam.asset]}
                  muted
                  playsInline
                  aria-hidden="true"
                />
              )}
              <canvas
                ref={cv}
                className="rn-take-cv"
                role="img"
                aria-label="Your recording, as the video will show it"
                onClick={() => !busy && togglePlay(vid.current)}
              />
              {phase === 'load' && (
                <span className="ve-rec-wait">
                  <span className="spin" />
                  {got > 0 && got < 1
                    ? `Getting your take… ${Math.floor(got * 100)}%`
                    : 'Getting your take…'}
                </span>
              )}
              {phase === 'failed' && (
                <span className="ve-rec-wait is-bad">
                  <Icon name="warn" />
                  {why}
                </span>
              )}
              {cam && camNow !== 'off' && (
                <LookPanel
                  look={lookNow}
                  onLook={(next) =>
                    change((e) =>
                      patchTake(e, camOf(e).id, lookPatch(camOf(e), next)),
                    )
                  }
                  onBefore={setLookBefore}
                  onClose={() => setLookOpen(false)}
                  open={lookOpen && !busy}
                  cutting={cutting}
                  pictures={lookBacks?.pictures}
                  onFile={lookBacks?.upload}
                  source={() => camV.current}
                  mirror={false}
                  size={Math.max(F.w, F.h)}
                />
              )}
            </div>
            <div className="rn-take-tl">
              {phase !== 'load' && phase !== 'failed' && (
                <TakeControls
                  video={vid}
                  len={len}
                  key={src[s?.asset] || 'none'}
                />
              )}
              <div className="rn-take-zrow">
                <span className="rn-take-strip-h">
                  <Icon name="zoom-in" />
                  Zooms
                </span>
                <div
                  className="rn-take-strip"
                  ref={stripBox}
                  aria-label="Zooms"
                  // A press on the strip (not on a zoom) goes there.
                  onPointerDown={(e) => {
                    if (busy || e.button !== 0 || e.target.closest('.ve-zm'))
                      return;
                    const r = e.currentTarget.getBoundingClientRect();
                    seek(((e.clientX - r.left) / Math.max(1, r.width)) * len);
                  }}
                >
                  {s && stripW > 0 && (
                    <ZoomStrip
                      c={s}
                      pps={stripW / Math.max(0.5, s.dur)}
                      width={stripW}
                      ops={ops}
                      locked={busy}
                    />
                  )}
                  <PlayHead clock={clock} len={len} />
                </div>
              </div>
              <p className="rn-take-hint">
                Double-click the strip to zoom in there; drag a zoom to move it,
                its ends to change how long it is.
              </p>
            </div>
          </div>
          <aside
            className="dz-right ve-insp rn-take-insp"
            aria-label="Settings"
          >
            <Section title="Video">
              <Select
                col="all"
                tip="Shape"
                icon="frame"
                value={edit.ratio}
                options={TAKE_RATIOS.map(([v, label]) => ({
                  v,
                  label: `${label} · ${v}`,
                }))}
                onChange={(v) => change((e) => withRatio(e, v))}
                dim={busy}
              />
              <Select
                col="all"
                tip="Size"
                icon="expand"
                value={res}
                options={TAKE_RES.map(([v, label]) => ({
                  v,
                  label: `${label} · ${E.sizeAt(edit.ratio, v).w} × ${E.sizeAt(edit.ratio, v).h}`,
                }))}
                onChange={(v) => setRes(+v)}
                dim={busy}
              />
              {cam && (
                <div
                  className="fz-seg rn-take-cams"
                  role="group"
                  aria-label="Camera"
                  style={{ gridColumn: '1 / -1' }}
                >
                  {TAKE_CAMS.map(([v, label, tip]) => (
                    <button
                      key={v}
                      type="button"
                      className={camNow === v ? 'on' : undefined}
                      aria-pressed={camNow === v}
                      data-tip={tip}
                      disabled={busy}
                      onClick={() => change((e) => withCamShape(e, v))}
                    >
                      {v === 'off' ? 'No camera' : label}
                    </button>
                  ))}
                </div>
              )}
              {cam && camNow !== 'off' && (
                <button
                  type="button"
                  className={
                    'btn btn-sm rn-take-look' + (lookOpen ? ' on' : '')
                  }
                  style={{ gridColumn: '1 / -1' }}
                  aria-expanded={lookOpen}
                  disabled={busy}
                  onClick={() => setLookOpen(!lookOpen)}
                >
                  <Icon name="sliders" />
                  Camera look{lookOn(lookNow) ? ' · on' : ''}
                </button>
              )}
            </Section>
            {s && (
              <ScreenLook
                key={s.id}
                c={s}
                ops={ops}
                clock={clock}
                strip="the Zooms strip under the video"
                store={storeRef.current}
              />
            )}
          </aside>
        </div>
        <div className="ve-rec-bar rn-take-bar">
          {busy ? (
            <>
              <span className="ve-rec-took">
                <b>
                  {what || 'Making the video'}
                  {pct != null ? ` · ${Math.floor(pct * 100)}%` : ''}
                </b>
                <small>Keep this tab open until it’s done.</small>
              </span>
              <span
                className="rn-take-prog"
                style={{ '--p': pct || 0 }}
                aria-hidden="true"
              />
              <span className="sp" />
              <button
                type="button"
                className="btn btn-sm"
                data-key="Esc"
                onClick={() => (stopped.current = true)}
              >
                <Icon name="stop" />
                Stop
              </button>
            </>
          ) : (
            <>
              <span className="ve-rec-took">
                <b>Take · {E.lengthLabel(r1(len))}</b>
                <small>
                  {why ||
                    (cleaning
                      ? 'Cleanvoice is cleaning its voice: a video made once it’s done has the clean voice.'
                      : `${made ? 'Changed? Make the video again: the node takes the new one.' : 'Make video turns it into a video node, with these settings.'}${clean?.id && !clean.off ? ' With its clean voice.' : ''}`)}
                </small>
              </span>
              <span className="sp" />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => (
                  changed.current && onChange(editRef.current),
                  onRetake()
                )}
              >
                <Icon name="rotate-cw" />
                Record again
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary ve-rec-use"
                disabled={phase !== 'ready'}
                data-key="⌘↵"
                onClick={make}
              >
                <Icon name="film" />
                {made ? 'Make video again' : 'Make video'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Where the take is, over the strip. */
function PlayHead({ clock, len }) {
  const ref = useRef(null);
  useEffect(() => {
    const move = () =>
      ref.current?.style.setProperty(
        '--x',
        String(Math.min(1, clock.get() / Math.max(0.01, len))),
      );
    move();
    return clock.sub(move);
  }, [clock, len]);
  return <i ref={ref} className="rn-take-head" aria-hidden="true" />;
}
