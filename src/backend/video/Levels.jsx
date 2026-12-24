import { memo, useEffect, useRef } from 'react';
import { useUI } from '../ui.jsx';
import { LOUDNESS, LOUD_DEFAULT } from './loudness.js';
import {
  AMBER,
  FLOOR,
  RED,
  along,
  levelsOf,
  lufsText,
  settle,
} from './levels.js';

/* The level meters beside the play controls (Stage.jsx): two thin bars,
   the left and right sides, grey until near the top (amber from AMBER,
   red from RED), each with its peak held a moment; a red end on a side
   that reached full scale, until the bars are clicked; and the last three
   seconds' loudness, all as it's heard. Drawn each frame on a canvas
   while it plays and while the bars fall back after, nothing at all the
   rest of the time.
   The loudness clicked says what an export does with it (loudness.js:
   −14 LUFS unless it's set otherwise), and sets it (`setLoud`). */

const W = 72,
  H = 10,
  BAR = 3,
  GAP = 2,
  // How strongly the bars' track shows.
  TRACK = 0.14;
// Stopped, what was played but not yet heard still shows, this long at
// most (ms).
const TAIL_MS = 600;

function Levels({ player, playing, loud, setLoud }) {
  const { openMenu } = useUI();
  const cv = useRef(null);
  const num = useRef(null);
  const raf = useRef(0);
  const meter = levelsOf(player);
  // The colours, read from the page once a run (they follow the theme).
  const ink = useRef(null);
  const paint = () => {
    const c = cv.current;
    if (!c) return;
    // (Whole pixels: at a pixel ratio like 1.25 the canvas would be made
    // anew each frame.)
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(W * dpr),
      ph = Math.round(H * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
    const g = c.getContext('2d');
    g.setTransform(pw / W, 0, 0, ph / H, 0, 0);
    g.clearRect(0, 0, W, H);
    const s = meter.seen;
    const col = ink.current || (ink.current = inksOf(c));
    // (The last few pixels are the full-scale mark's.)
    const span = W - 4;
    const x = (db) => Math.round(along(db) * span * 2) / 2;
    const xa = x(AMBER),
      xr = x(RED);
    for (let i = 0; i < 2; i++) {
      const y = (H - BAR * 2 - GAP) / 2 + i * (BAR + GAP);
      g.globalAlpha = TRACK;
      g.fillStyle = col.track;
      g.fillRect(0, y, span, BAR);
      g.globalAlpha = 1;
      const b = x(s.bar[i]);
      if (b > 0) {
        g.fillStyle = col.fg;
        g.fillRect(0, y, Math.min(b, xa), BAR);
        if (b > xa) {
          g.fillStyle = col.warn;
          g.fillRect(xa, y, Math.min(b, xr) - xa, BAR);
        }
        if (b > xr) {
          g.fillStyle = col.bad;
          g.fillRect(xr, y, b - xr, BAR);
        }
      }
      const hx = x(s.hold[i]);
      if (s.hold[i] > FLOOR) {
        g.fillStyle =
          s.hold[i] >= RED ? col.bad : s.hold[i] >= AMBER ? col.warn : col.peak;
        g.fillRect(Math.max(0, Math.min(span - 1.5, hx - 1.5)), y, 1.5, BAR);
      }
      g.globalAlpha = s.over[i] ? 1 : TRACK;
      g.fillStyle = s.over[i] ? col.bad : col.track;
      g.fillRect(span + 1, y, 3, BAR);
      g.globalAlpha = 1;
    }
    const txt = lufsText(s.lufs);
    if (num.current && num.current.textContent !== txt)
      num.current.textContent = txt;
  };
  // Playing: measured and drawn each frame; stopped, drawn on until the
  // bars are down, then nothing.
  useEffect(() => {
    let last = performance.now();
    const from = last;
    ink.current = null;
    if (playing) meter.start();
    else meter.stop();
    const tick = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const got = meter.take();
      for (let i = 0; i < 2; i++) if (got.over[i]) meter.seen.over[i] = true;
      meter.seen.lufs = got.lufs;
      const more =
        settle(meter.seen, got.peak, dt, now / 1000) ||
        (meter.due.length > 0 && now - from < TAIL_MS);
      paint();
      raf.current = playing || more ? requestAnimationFrame(tick) : 0;
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, meter]);
  useEffect(() => () => meter.stop(), [meter]);
  // The full-scale mark, cleared.
  const clear = () => {
    meter.seen.over = [false, false];
    paint();
  };
  const target = loud === 'off' ? null : (loud ?? LOUD_DEFAULT);
  const ask = (e) =>
    openMenu(
      e.currentTarget,
      [
        {
          h:
            target == null
              ? 'Export leaves it as mixed'
              : `Export makes it ${String(target).replace('-', '−')} LUFS`,
        },
        ...LOUDNESS.map(([v, label, where]) => ({
          v,
          label,
          sub: where,
          on: v === (loud ?? LOUD_DEFAULT),
          disabled: !setLoud,
        })),
      ],
      (v) => setLoud?.(v),
    );
  return (
    <span className="ve-levels" data-tip="Levels">
      <canvas
        ref={cv}
        className="ve-levels-bars"
        style={{ width: W, height: H }}
        onClick={clear}
        aria-hidden="true"
      />
      <button
        type="button"
        className="ve-lufs"
        aria-haspopup="menu"
        aria-label="Loudness"
        onClick={ask}
      >
        <span ref={num}>–</span> LUFS
      </button>
    </span>
  );
}
export default memo(Levels);

// The meter's colours from the page's theme: its quieter text (the bars),
// its text (their track, faint), amber and red.
function inksOf(el) {
  const cs = getComputedStyle(el);
  const v = (name, or) => cs.getPropertyValue(name).trim() || or;
  const fg = v('--fg-3', '#8a8e96');
  return {
    fg,
    peak: v('--fg-2', fg),
    track: v('--fg', '#fff'),
    warn: v('--warn', '#eebf5e'),
    bad: v('--bad', '#ef7a6a'),
  };
}
