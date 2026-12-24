import { lottieFacts } from './lottieFile.js';
import { riveDefault } from './riveFile.js';
import { lottiePlayer, readOf as readLottieOf } from './LottieView.jsx';
import { riveRuntime, readOf as readRiveOf } from './RiveView.jsx';

/* A Lottie or Rive animation's picture, for agents (server/mcpTools.js
   look) and anywhere a file's still is shown: four moments of it in one
   JPEG, two across and two down, on white. A Lottie's are a quarter of its
   length apart (an eighth, three eighths, five and seven eighths in, so
   none is the empty first frame); a Rive file's are what its first state
   machine (else its first animation) shows 0.15, 0.8, 1.45 and 2.1 s after
   it starts. pageThumbs.js draws it once, in a tab in view, and saves it
   beside the file (<path>.jpg, as a Drive file's picture is). */

// Each moment's longer side, and the space between them.
const CELL = 480,
  GAP = 8;
export const RIVE_MOMENTS = [0.15, 0.8, 1.45, 2.1];

const fit = (w, h) => {
  const k = Math.min(1, CELL / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
};
function sheetOf(cw, ch) {
  const c = document.createElement('canvas');
  c.width = cw * 2 + GAP;
  c.height = ch * 2 + GAP;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  return {
    c,
    g,
    at: (i) => [(i % 2) * (cw + GAP), Math.floor(i / 2) * (ch + GAP)],
  };
}
const jpeg = (c) =>
  new Promise((ok, bad) =>
    c.toBlob(
      (b) => (b ? ok(b) : bad(new Error('The picture couldn’t be made.'))),
      'image/jpeg',
      0.85,
    ),
  );
// Out of sight, but laid out (Rive sizes its drawing to it).
function offstage(w, h) {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;left:-20000px;top:0;width:${w}px;height:${h}px;overflow:hidden;pointer-events:none`;
  document.body.append(el);
  return el;
}

/** Lottie file `asset`'s four moments, as a JPEG. */
export async function lottieSheet(asset) {
  const parsed = await readLottieOf(asset);
  const json = (
    parsed.animations.find((a) => a.id === parsed.active) ||
    parsed.animations[0]
  ).json;
  const f = lottieFacts(json);
  const [cw, ch] = fit(f.w, f.h);
  const lottie = await lottiePlayer();
  const host = offstage(cw, ch);
  let anim = null;
  try {
    anim = lottie.loadAnimation({
      container: host,
      renderer: 'svg',
      loop: false,
      autoplay: false,
      animationData: structuredClone(json),
      rendererSettings: { preserveAspectRatio: 'xMidYMid meet' },
    });
    const { c, g, at } = sheetOf(cw, ch);
    for (let i = 0; i < 4; i++) {
      anim.goToAndStop(
        Math.min(f.frames - 1, Math.round((f.frames * (2 * i + 1)) / 8)),
        true,
      );
      const svg = host.querySelector('svg')?.cloneNode(true);
      if (!svg) throw new Error('The animation didn’t draw.');
      svg.setAttribute('width', cw);
      svg.setAttribute('height', ch);
      svg.removeAttribute('style');
      const img = new Image();
      img.src =
        'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await img.decode();
      g.drawImage(img, ...at(i), cw, ch);
    }
    return await jpeg(c);
  } finally {
    anim?.destroy();
    host.remove();
  }
}

/** Rive file `asset`'s four moments, as a JPEG: drawn as it plays, in a
    tab in view (its frames run only there). */
export async function riveSheet(asset) {
  const bytes = await readRiveOf(asset);
  const R = await riveRuntime();
  // Sized once its artboard's shape is known.
  const host = offstage(CELL, CELL);
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block';
  host.append(canvas);
  let r = null;
  try {
    await new Promise((ok, bad) => {
      r = new R.Rive({
        buffer: bytes.slice().buffer,
        canvas,
        autoplay: false,
        layout: new R.Layout({
          fit: R.Fit.Contain,
          alignment: R.Alignment.Center,
        }),
        shouldDisableRiveListeners: true,
        onLoad: () => ok(),
        onLoadError: () => bad(new Error('That Rive file can’t be played.')),
      });
      setTimeout(
        () => bad(new Error('The Rive file took too long to load.')),
        15000,
      );
    });
    const board =
      (r.contents?.artboards || []).find((b) => b.name === r.activeArtboard) ||
      r.contents?.artboards?.[0];
    const plays = riveDefault(board);
    if (plays?.kind === 'machine')
      r.reset({
        artboard: board.name,
        stateMachines: [plays.name],
        autoplay: false,
      });
    const [cw, ch] = fit(r.artboardWidth || CELL, r.artboardHeight || CELL);
    host.style.width = `${cw}px`;
    host.style.height = `${ch}px`;
    r.resizeDrawingSurfaceToCanvas(1);
    const { c, g, at } = sheetOf(cw, ch);
    const start = performance.now();
    r.play();
    for (let i = 0; i < RIVE_MOMENTS.length; i++) {
      const wait = start + RIVE_MOMENTS[i] * 1000 - performance.now();
      if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
      // The frame drawn by then.
      await new Promise((ok) => requestAnimationFrame(() => ok()));
      g.drawImage(canvas, ...at(i), cw, ch);
    }
    return await jpeg(c);
  } finally {
    try {
      r?.cleanup();
    } catch {
      // Already let go.
    }
    host.remove();
  }
}
