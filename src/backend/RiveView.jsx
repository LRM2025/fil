import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { useLive } from './liveBudget.js';
import { driveReadLink } from './driveApi.js';
import {
  isRiveBytes,
  riveChoices,
  riveDefault,
  rivePlays,
} from './riveFile.js';
// Rive's runtime is WebAssembly; served by Fil itself.
import riveWasm from '@rive-app/canvas/rive.wasm?url';
import riveWasmOld from '@rive-app/canvas/rive_fallback.wasm?url';
import './rive.css';

/* A Rive animation (riveFile.js) playing: on its canvas node while it's in
   view (liveBudget.js lets so many play at once; the rest hold a frame),
   what plays being its first state machine, as Rive's editor plays it, or
   its first animation. Full size it takes the pointer (a state machine's
   hovers and clicks work) and has its controls: play and pause, which
   artboard, which state machine or animation, its size, and what's behind
   it. Read once a session, through a link of its own, so showing it is
   never one of its downloads (driveApi.js), as a Lottie's (LottieView.jsx). */

let runtime = null;
export const riveRuntime = () =>
  (runtime ||= import('@rive-app/canvas').then((m) => {
    const R = m.Rive ? m : m.default;
    R.RuntimeLoader.setWasmUrl(riveWasm);
    R.RuntimeLoader.setWasmFallbackUrl(riveWasmOld);
    return R;
  }));

// Files read this session, by their id: their bytes.
const reads = new Map();
const READS = 30;
/** Rive file `bytes` kept for file `id`, so its node shows it at once (an
    upload just made). */
export function keepRive(id, bytes) {
  if (id && bytes) remember(id, Promise.resolve(bytes));
}
function remember(id, p) {
  reads.delete(id);
  reads.set(id, p);
  for (const k of reads.keys()) {
    if (reads.size <= READS) break;
    reads.delete(k);
  }
}
export function readOf(asset) {
  let p = reads.get(asset.id);
  if (!p) {
    p = (async () => {
      // Its own link: its /f/ one counts each read as a download.
      const url = await driveReadLink(asset).catch(() => asset.url);
      if (!url) throw new Error('That animation can’t be read right now.');
      const r = await fetch(url);
      if (!r.ok) throw new Error('That animation didn’t load.');
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (!isRiveBytes(bytes))
        throw new Error('That file isn’t a Rive animation.');
      return bytes;
    })();
    p.catch(() => reads.delete(asset.id));
    remember(asset.id, p);
  }
  return p;
}

const still = () =>
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;
const BACKS = ['none', 'light', 'dark'];
const BACK_LABEL = { none: 'Transparent', light: 'Light', dark: 'Dark' };
/** Pixels per CSS pixel for `canvas`: the screen's, and the canvas's zoom
    when it's drawn larger than its layout (up to twice). */
const sharpness = (canvas) => {
  const shown = canvas.getBoundingClientRect().width;
  const laid = canvas.offsetWidth || shown || 1;
  return (
    (globalThis.devicePixelRatio || 1) * Math.min(2, Math.max(1, shown / laid))
  );
};

/** Rive file `asset` playing. `full`: its full view, taking the pointer, with
    controls, always running; else a tile, playing while it's let
    (useLive). `onShape(width / height)` hears its shape once it's read. */
export function RiveView({ asset, full = false, onShape }) {
  const [bytes, setBytes] = useState(null);
  const [failed, setFailed] = useState('');
  // Picked in its full view: { artboard, choice: { kind, name } }.
  const [pick, setPick] = useState(null);
  const [info, setInfo] = useState(null);
  const canvas = useRef(null);
  const rive = useRef(null);
  const [live, liveRef] = useLive('rive', !full, true);
  const [on, setOn] = useState(() => !still());
  const [back, setBack] = useState('none');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed('');
    readOf(asset).then(
      (b) => alive && setBytes(b),
      (e) => alive && setFailed(e?.message || 'That animation didn’t load.'),
    );
    return () => {
      alive = false;
    };
    // A file's bytes never change under its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id]);

  // Made once read; made again for another artboard, state machine or
  // animation.
  useEffect(() => {
    const el = canvas.current;
    if (!bytes || !el) return;
    let alive = true,
      r = null,
      ro = null;
    setReady(false);
    riveRuntime().then(
      (R) => {
        if (!alive) return;
        let loaded = false;
        const params = {
          buffer: bytes.slice().buffer,
          canvas: el,
          autoplay: false,
          layout: new R.Layout({
            fit: R.Fit.Contain,
            alignment: R.Alignment.Center,
          }),
          // On a tile the pointer is the canvas's (moving, picking); full
          // size, a state machine hears it.
          shouldDisableRiveListeners: !full,
          onLoad: () => {
            if (!alive || loaded) return;
            loaded = true;
            const boards = r.contents?.artboards || [];
            const at = pick?.artboard || r.activeArtboard;
            const board = boards.find((b) => b.name === at) || boards[0];
            const plays = pick?.choice || riveDefault(board);
            // Its state machine, as Rive's editor plays it, where it has one.
            if (!pick && plays?.kind === 'machine')
              r.reset({
                artboard: board?.name,
                stateMachines: [plays.name],
                autoplay: false,
              });
            r.resizeDrawingSurfaceToCanvas(sharpness(el));
            const w = r.artboardWidth || r.bounds.maxX - r.bounds.minX,
              h = r.artboardHeight || r.bounds.maxY - r.bounds.minY;
            setInfo({
              boards: boards.map((b) => ({
                name: b.name,
                choices: riveChoices(b),
              })),
              artboard: board?.name || '',
              plays,
              w: Math.round(w),
              h: Math.round(h),
            });
            setReady(true);
            ro = new ResizeObserver(() =>
              r?.resizeDrawingSurfaceToCanvas(sharpness(el)),
            );
            ro.observe(el);
          },
          onLoadError: () =>
            alive &&
            setFailed(
              'That Rive file can’t be played here. Export it again from Rive (Export › For runtime).',
            ),
        };
        if (pick) {
          params.artboard = pick.artboard;
          if (pick.choice?.kind === 'machine')
            params.stateMachines = [pick.choice.name];
          else if (pick.choice) params.animations = [pick.choice.name];
        }
        try {
          r = new R.Rive(params);
          rive.current = r;
        } catch {
          setFailed('That Rive file can’t be played here.');
        }
      },
      () => alive && setFailed('The player didn’t load. Try again shortly.'),
    );
    return () => {
      alive = false;
      ro?.disconnect();
      try {
        r?.cleanup();
      } catch {
        // Already let go.
      }
      if (rive.current === r) rive.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes, full, pick]);

  useEffect(() => {
    if (info?.w && info?.h && !pick) onShape?.(info.w / info.h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.w, info?.h, pick]);
  // Full size, what it plays is what its Export video starts on.
  useEffect(() => {
    if (full && info)
      rivePlays(asset.id, {
        artboard: info.artboard,
        choice: info.plays
          ? { kind: info.plays.kind, name: info.plays.name }
          : null,
      });
  }, [full, info, asset.id]);

  // Playing while it's let (a tile) and not paused.
  const playing = ready && on && (full || live);
  useEffect(() => {
    const r = rive.current;
    if (!r || !ready) return;
    if (playing) {
      r.resizeDrawingSurfaceToCanvas(sharpness(canvas.current));
      r.play();
    } else r.pause();
  }, [playing, ready]);

  const ratio = info?.w && info?.h ? info.w / info.h : 1;
  if (failed)
    return (
      <span
        className="lv-rive lv-rive-failed"
        style={{ aspectRatio: full ? undefined : ratio }}
        ref={liveRef}
      >
        <Icon name="warn" />
        <span>{failed}</span>
      </span>
    );
  if (!full)
    return (
      <span
        ref={liveRef}
        className={'lv-rive' + (ready ? '' : ' lv-tile-wait')}
        style={{ aspectRatio: ratio }}
        data-rive={asset.id}
      >
        <canvas ref={canvas} />
      </span>
    );
  const board = info?.boards.find((b) => b.name === info.artboard);
  const key = (c) => `${c.kind}:${c.name}`;
  return (
    <div className={`lv-rive-full lv-rive-back-${back}`} data-rive={asset.id}>
      <div className="lv-rive-fit">
        <span
          className={'lv-rive lv-rive-live' + (ready ? '' : ' lv-tile-wait')}
          style={{ aspectRatio: ratio, '--r': ratio }}
        >
          <canvas ref={canvas} />
        </span>
      </div>
      {info && (
        <div
          className="lv-rive-bar"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="icon-btn"
            aria-label={playing ? 'Pause' : 'Play'}
            data-tip={playing ? 'Pause' : 'Play'}
            onClick={() => setOn((v) => !v)}
            disabled={!ready}
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          {info.boards.length > 1 && (
            <select
              className="input lv-rive-pick"
              value={info.artboard}
              aria-label="Artboard"
              onChange={(e) => {
                const b = info.boards.find((x) => x.name === e.target.value);
                setPick({
                  artboard: e.target.value,
                  choice: b?.choices[0] || null,
                });
              }}
            >
              {info.boards.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          {board?.choices.length > 0 && (
            <select
              className="input lv-rive-pick"
              value={info.plays ? key(info.plays) : ''}
              aria-label="Plays"
              onChange={(e) => {
                const c = board.choices.find((x) => key(x) === e.target.value);
                if (c) setPick({ artboard: info.artboard, choice: c });
              }}
            >
              {board.choices.map((c) => (
                <option key={key(c)} value={key(c)}>
                  {c.kind === 'machine'
                    ? `${c.name} · state machine`
                    : `${c.name} · animation`}
                </option>
              ))}
            </select>
          )}
          <span className="lv-rive-facts mono">
            {info.w} × {info.h}
          </span>
          <button
            type="button"
            className="btn btn-sm lv-rive-backbtn"
            data-tip="Background"
            onClick={() =>
              setBack((b) => BACKS[(BACKS.indexOf(b) + 1) % BACKS.length])
            }
          >
            <Icon name="contrast" />
            {BACK_LABEL[back]}
          </button>
        </div>
      )}
    </div>
  );
}
