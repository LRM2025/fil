import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { useLive } from './liveBudget.js';
import { driveReadLink } from './driveApi.js';
import { lottieFacts, readLottie } from './lottieFile.js';
import './lottie.css';

/* A Lottie animation (lottieFile.js) playing: on its canvas node round and
   round while it's in view (liveBudget.js lets so many play at once; the
   rest hold a frame), and full size with its controls: play and pause, a
   frame to scrub to, its length, which of a dotLottie's animations, and
   what's behind it. Read once a session, through a link of its own, so
   showing it is never one of its downloads (driveApi.js). */

// lottie-web's light build: SVG only, and no expressions, so a file's code
// never runs here.
let player = null;
export const lottiePlayer = () =>
  (player ||= import('lottie-web/build/player/lottie_light.js').then(
    (m) => m.default || m,
  ));

// Files read this session, by their id: { animations, active }.
const reads = new Map();
const READS = 40;
/** Lottie `parsed` (readLottie's) kept for file `id`, so its node shows it
    at once (an upload just made). */
export function keepLottie(id, parsed) {
  if (id && parsed) remember(id, Promise.resolve(parsed));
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
      return readLottie(bytes, asset.mime_type);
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

const secs = (s) =>
  s >= 60
    ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
    : `${s.toFixed(1)} s`;

/** Lottie file `asset` playing. `full`: its full view, with controls,
    always running; else a tile, playing while it's let (useLive).
    `onShape(width / height)` hears its shape once it's read. */
export function LottieView({ asset, full = false, onShape }) {
  const [parsed, setParsed] = useState(() => null);
  const [failed, setFailed] = useState('');
  const [pick, setPick] = useState(null);
  const box = useRef(null);
  const anim = useRef(null);
  const [live, liveRef] = useLive('lottie', !full, true);
  const [on, setOn] = useState(() => !still());
  const [frame, setFrame] = useState(0);
  const [back, setBack] = useState('none');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed('');
    readOf(asset).then(
      (p) => alive && setParsed(p),
      (e) => alive && setFailed(e?.message || 'That animation didn’t load.'),
    );
    return () => {
      alive = false;
    };
    // A file's bytes never change under its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id]);

  const shown =
    parsed &&
    (parsed.animations.find((a) => a.id === (pick || parsed.active)) ||
      parsed.animations[0]);
  const facts = shown ? lottieFacts(shown.json) : null;

  // Its shape is its first animation's, as its tile shows it.
  useEffect(() => {
    if (facts?.ratio && !pick) onShape?.(facts.ratio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facts?.ratio, pick]);

  // The animation made, once read; made again for another of its animations.
  useEffect(() => {
    const el = box.current;
    if (!shown || !el) return;
    let alive = true;
    setReady(false);
    lottiePlayer().then(
      (lottie) => {
        if (!alive) return;
        try {
          const a = lottie.loadAnimation({
            container: el,
            renderer: 'svg',
            loop: true,
            autoplay: false,
            // lottie-web changes what it's given; each player has its own.
            animationData: structuredClone(shown.json),
            rendererSettings: {
              preserveAspectRatio: 'xMidYMid meet',
              progressiveLoad: false,
            },
          });
          anim.current = a;
          const at =
            still() || !full
              ? Math.round(lottieFacts(shown.json).frames / 2)
              : 0;
          a.goToAndStop(at, true);
          setFrame(at);
          if (full)
            a.addEventListener('enterFrame', () => setFrame(a.currentFrame));
          setReady(true);
        } catch {
          setFailed('That animation can’t be played here.');
        }
      },
      () => alive && setFailed('The player didn’t load. Try again shortly.'),
    );
    return () => {
      alive = false;
      anim.current?.destroy();
      anim.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, full]);

  // Playing while it's let (a tile) and not paused.
  const playing = ready && on && (full || live);
  useEffect(() => {
    const a = anim.current;
    if (!a || !ready) return;
    if (playing) a.play();
    else a.pause();
  }, [playing, ready]);

  const ratio = facts?.ratio || 1;
  if (failed)
    return (
      <span
        className="lv-lottie lv-lottie-failed"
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
        className={'lv-lottie' + (ready ? '' : ' lv-tile-wait')}
        style={{ aspectRatio: ratio }}
        data-lottie={asset.id}
      >
        <span className="lv-lottie-stage" ref={box} />
      </span>
    );
  const toggle = () => {
    const a = anim.current;
    if (!a) return;
    setOn((v) => !v);
  };
  const scrub = (e) => {
    const a = anim.current;
    if (!a) return;
    const f = Number(e.target.value);
    setOn(false);
    a.goToAndStop(f, true);
    setFrame(f);
  };
  return (
    <div
      className={`lv-lottie-full lv-lottie-back-${back}`}
      data-lottie={asset.id}
    >
      <div className="lv-lottie-fit">
        <span
          className={'lv-lottie' + (ready ? '' : ' lv-tile-wait')}
          style={{ aspectRatio: ratio, '--r': ratio }}
        >
          <span className="lv-lottie-stage" ref={box} />
        </span>
      </div>
      {facts && (
        <div
          className="lv-lottie-bar"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="icon-btn"
            aria-label={playing ? 'Pause' : 'Play'}
            data-tip={playing ? 'Pause' : 'Play'}
            onClick={toggle}
            disabled={!ready}
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <input
            type="range"
            className="lv-lottie-scrub"
            min={0}
            max={Math.max(0, facts.frames - 1)}
            step={1}
            value={Math.min(Math.round(frame), Math.max(0, facts.frames - 1))}
            style={{
              '--v': `${Math.min(100, (Math.max(0, frame) / Math.max(1, facts.frames - 1)) * 100)}%`,
            }}
            onChange={scrub}
            aria-label="Frame"
            disabled={!ready}
          />
          <span className="lv-lottie-t mono">
            {secs(Math.max(0, frame) / facts.fr)} / {secs(facts.seconds)}
          </span>
          <span className="lv-lottie-facts mono">
            {facts.w} × {facts.h} · {Math.round(facts.fr * 100) / 100} fps
          </span>
          {parsed.animations.length > 1 && (
            <select
              className="input lv-lottie-pick"
              value={shown.id}
              onChange={(e) => setPick(e.target.value)}
              aria-label="Animation"
            >
              {parsed.animations.map((a) => (
                <option key={a.id} value={a.id}>
                  {lottieFacts(a.json).name || a.id}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn btn-sm lv-lottie-backbtn"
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
