import { useLayoutEffect, useRef } from 'react';
import * as E from './edit.js';
import * as C from './captions.js';

/* Caption looks as a grid of previews (captions.js CAP_PRESETS), each a
   sample caption drawn by the same code that draws them on the video
   (drawCue), its second word being said, so a look is picked by how it
   looks: in the Captions tab, the Captions panel and the inspector. */

const SAMPLE = 'Say it out loud';
const FAKE = '00000000-0000-4000-8000-00000000c0de';
const F = E.frameOf('16:9');

// The sample caption in look `S`, and a moment its second word is said.
function sampleOf(S) {
  let t = 0.2;
  const words = SAMPLE.split(' ').map((w) => {
    const out = [w, t, t + 0.3];
    t += 0.36;
    return out;
  });
  const edit = {
    ...E.newEdit(),
    clips: [
      {
        id: 'look',
        track: 'a1',
        kind: 'audio',
        asset: FAKE,
        at: 0,
        dur: 3,
        len: 3,
      },
    ],
  };
  const cue = C.cuesOf(edit, { v: 1, words: { [FAKE]: words }, src: {} }, S)[0];
  return { cue, t: words[1][1] + 0.12 };
}
const loaded = new Set();

/** Look `S` drawn on a canvas `w` × `h` (CSS pixels): a dark frame with the
    sample caption across its middle, as big as fits. */
export function LookPreview({ S, w = 120, h = 68 }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let gone = false;
    const draw = () => {
      if (gone) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const ctx = cv.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // A frame: dark, lit a little from above.
      const g = ctx.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, '#3a4150');
      g.addColorStop(1, '#14161b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cv.width, cv.height);
      const r = ctx.createRadialGradient(
        cv.width * 0.75,
        0,
        0,
        cv.width * 0.75,
        0,
        cv.width * 0.8,
      );
      r.addColorStop(0, 'rgba(255, 214, 170, 0.18)');
      r.addColorStop(1, 'rgba(255, 214, 170, 0)');
      ctx.fillStyle = r;
      ctx.fillRect(0, 0, cv.width, cv.height);
      // The caption in the middle, scaled to fill most of the frame.
      const look = { ...S, pos: 'c', y: 0 };
      const { cue, t } = sampleOf(look);
      if (!cue) return;
      const L = C.cueLayout(ctx, cue, look, F);
      const bw = L.w + L.pad[1] * 2 + look.outline * 2,
        bh = L.h + L.pad[0] * 2 + look.outline * 2;
      const k = Math.min((w * 0.84) / bw, (h * 0.6) / bh) * dpr;
      ctx.setTransform(
        k,
        0,
        0,
        k,
        cv.width / 2 - (k * F.w) / 2,
        cv.height / 2 - (k * F.h) / 2,
      );
      C.drawCue(ctx, cue, look, F, t);
    };
    draw();
    // Drawn again once its font is here.
    const font = `${S.weight} 48px "${S.font}"`;
    if (!loaded.has(font) && document.fonts?.load)
      document.fonts.load(font).then(
        () => {
          loaded.add(font);
          draw();
        },
        () => {},
      );
    return () => (gone = true);
  }, [S, w, h]);
  return (
    <canvas
      ref={ref}
      className="ve-look-pre"
      style={{ width: w, height: h }}
      aria-hidden="true"
    />
  );
}

/** Every look as a preview to pick: `cap` the captions' settings (the one
    they're in is marked, "edited" when changed since), `onPick(key)`;
    `details` adds each look's line. */
export function LookGrid({ cap, onPick, details, w = 120 }) {
  const cur = C.CAP_PRESETS[cap?.preset] ? cap.preset : 'clean';
  const looks = Object.entries(C.CAP_PRESETS);
  return (
    <div
      className={'ve-looks' + (details ? ' ve-looks-lg' : '')}
      role="listbox"
      aria-label="Caption looks"
    >
      {looks.map(([key, p]) => {
        const on = key === cur;
        return (
          <button
            key={key}
            type="button"
            role="option"
            aria-selected={on}
            className={'ve-look' + (on ? ' on' : '')}
            data-tip={details ? undefined : p.about}
            onClick={() => onPick(key)}
          >
            <LookPreview S={styleFor(key)} w={w} h={Math.round(w * 0.5625)} />
            <span className="ve-look-name">
              {p.label}
              {on && cap?.style && <em>edited</em>}
            </span>
            {details && <small>{p.about}</small>}
          </button>
        );
      })}
    </div>
  );
}
// Each look's style, worked out once.
const styles = new Map();
const styleFor = (key) => {
  if (!styles.has(key)) styles.set(key, C.styleOf({ preset: key }));
  return styles.get(key);
};
