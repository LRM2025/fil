import { useEffect, useId, useRef } from 'react';
import {
  GOLD,
  draw,
  geometryOf,
  glowOf,
  grainOf,
  paintThreads,
  smokeOf,
  strandsOf,
} from './filLoadingScene.js';

/* What shows while Fil opens (App.jsx): threads (fil is French for thread),
   drawn on a 2D canvas so they're there before the studio's code arrives. Cords
   of three plies twist round each other, with loose strands between them,
   fanning out from the Fil mark to the window's edges, a few out of focus
   nearer the eye. The mark is the light: it's there at once, the threads grow
   in to it from the edges, glints run in along them, and every few seconds a
   pull runs in from both edges and lights the mark as it arrives (the splash's
   own pull). Smoke and embers drift behind. One frame, held still, for reduced
   motion. The drawing is in filLoadingScene.js; styles: workspace.css .fs-*. */

/** A polygon's path with its corners rounded by `r`. */
function rounded(points, r) {
  const n = points.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const [px, py] = points[(i + n - 1) % n],
      [x, y] = points[i],
      [nx, ny] = points[(i + 1) % n];
    const toward = (ax, ay) => {
      const l = Math.hypot(ax - x, ay - y);
      return [x + ((ax - x) / l) * r, y + ((ay - y) / l) * r];
    };
    const [ax, ay] = toward(px, py),
      [bx, by] = toward(nx, ny);
    d += `${i ? 'L' : 'M'}${ax.toFixed(2)} ${ay.toFixed(2)}Q${x} ${y} ${bx.toFixed(2)} ${by.toFixed(2)}`;
  }
  return d + 'Z';
}
const OUTLINE = rounded(
  [
    [32, 4],
    [60, 20],
    [60, 52],
    [32, 68],
    [4, 52],
    [4, 20],
  ],
  5,
);

export default function FilLoading({ label = 'Opening Fil' }) {
  const ref = useRef(null);
  const grainRef = useRef(null);
  const markRef = useRef(null);
  const gleamRef = useRef(null);
  // Its own ids: React keeps a replaced loader in the page, hidden, and a
  // gradient found there wouldn't paint.
  const id = 'fs' + useId().replace(/[^\w-]/g, '');
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = innerWidth < 640;
    const scene = {
      strands: strandsOf(small ? 18 : 21, small ? 10 : 13, small ? 6 : 11),
      still,
      glow: glowOf(GOLD),
      ember: glowOf([255, 138, 61], [255, 170, 100]),
      smoke: smokeOf(),
      layer: document.createElement('canvas'),
      wave: document.createElement('canvas'),
      dpr: 1,
      geo: null,
      R: 38,
    };
    const lctx = scene.layer.getContext('2d');
    if (grainRef.current)
      grainRef.current.style.backgroundImage = `url(${grainOf()})`;
    let w = 0,
      h = 0,
      frame = 0;
    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingQuality = 'high';
      scene.R = (markRef.current?.clientWidth || 80) / 2;
      scene.layer.width = canvas.width;
      scene.layer.height = canvas.height;
      scene.dpr = dpr;
      scene.wave.width = Math.ceil(w * 0.54 * 0.3 * dpr);
      scene.wave.height = canvas.height;
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene.geo = geometryOf(w, h, scene.R);
      paintThreads(lctx, w, h, scene, scene.geo);
    };
    size();
    // Its clock runs with the frames drawn, never more than a twentieth of
    // a second at a step, so the opening plays out whole even when loading
    // the studio keeps the page busy for a moment.
    let t = 0,
      last = performance.now(),
      drawn = -Infinity;
    const tick = (now) => {
      t += Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      // Not drawn while hidden (React keeps a replaced one, hidden) or while
      // the window has no size, and no more than about sixty times a
      // second, however fast the screen.
      if (scene.geo && canvas.offsetParent !== null && now - drawn >= 15) {
        drawn = now;
        const { breath, flare, local } = draw(ctx, w, h, t, scene);
        // The mark breathes with the threads, swells as a pull arrives,
        // and a gleam crosses it.
        const k = 1 + 0.012 * breath + 0.04 * flare;
        if (markRef.current)
          markRef.current.style.transform = `scale(${k.toFixed(4)})`;
        const across = local < 0 ? 0 : Math.min(1, local / 0.8);
        if (gleamRef.current)
          gleamRef.current.style.backgroundPosition = `${(90 - 80 * (1 - (1 - across) ** 2)).toFixed(1)}% 0`;
      }
      if (!still) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // Held still, it draws only when asked, so a new size (or the first, if
    // it opened with none) is drawn again.
    const resize = () => {
      size();
      if (!still) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', resize);
    };
  }, []);
  return (
    <div className="fs-loading" role="status" aria-live="polite">
      <canvas ref={ref} className="fs-threads" aria-hidden="true" />
      <div ref={grainRef} className="fs-grain" aria-hidden="true" />
      {/* The cube rendered once to a picture (CUBE_FRAG); until it's in, the
          same cube drawn. */}
      <span ref={markRef} className="fs-mark" aria-hidden="true">
        <svg viewBox="0 0 64 72">
          <defs>
            <linearGradient id={`${id}-top`} x1="0.5" y1="0" x2="0.5" y2="1">
              <stop offset="0" stopColor="#f7c27a" />
              <stop offset="1" stopColor="#e6a458" />
            </linearGradient>
            <linearGradient id={`${id}-left`} x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0" stopColor="#e8829f" />
              <stop offset="1" stopColor="#cf6588" />
            </linearGradient>
            <linearGradient id={`${id}-right`} x1="1" y1="0" x2="0.7" y2="1">
              <stop offset="0" stopColor="#78a8dc" />
              <stop offset="1" stopColor="#5288c6" />
            </linearGradient>
            <clipPath id={`${id}-cube`}>
              <path d={OUTLINE} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${id}-cube)`}>
            <path d="M32 4 60 20 32 36 4 20z" fill={`url(#${id}-top)`} />
            <path d="M4 20 32 36v32L4 52z" fill={`url(#${id}-left)`} />
            <path d="M60 20 32 36v32l28-16z" fill={`url(#${id}-right)`} />
            <path
              d="M5 20.6 32 36 59 20.6M32 37v30"
              fill="none"
              stroke="#fff"
              strokeOpacity="0.5"
              strokeWidth="1.2"
            />
          </g>
        </svg>
        <img
          src="/fil-cube.webp"
          alt=""
          draggable="false"
          ref={(img) =>
            img?.complete &&
            img.naturalWidth &&
            img.parentNode.classList.add('fs-ready')
          }
          onLoad={(e) => e.currentTarget.parentNode.classList.add('fs-ready')}
        />
        <span ref={gleamRef} className="fs-gleam" />
      </span>
      <span className="vh">{label}…</span>
    </div>
  );
}
