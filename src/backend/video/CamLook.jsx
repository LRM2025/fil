import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { canPixels, fxPixels } from '../fxRender.js';
import {
  CUT_BLUR,
  CUTS,
  cutBack,
  cutLayer,
  liveMask,
  onCutReady,
} from './cutout.js';
import { LOOK_COLOUR, LOOK_LIGHT, NO_LOOK, drawLook } from './lookRender.js';
import { EFFECT_BY_ID, newEffect } from '../effects.js';
import {
  FILTERS,
  SHADERS,
  keptLooks,
  lookBack,
  lookFor,
  lookList,
  lookNear,
  lookOn,
  lookSolid,
  ownLook,
  pickOf,
  sameLook,
  withPick,
  withPickSet,
} from './camLook.js';

/* The camera's look in the recorder (camLook.js): the picture drawn with its
   effects and what's behind you over the camera's <video> as it plays
   (useLookCanvas), and the controls that show when you hover it (LookPanel).
   With no look set nothing is drawn at all and the <video> shows as it always
   did. None of this is in the way of what's recorded, which comes from the
   camera's stream. */

// How often a drawn picture may miss the camera's frames before it's drawn
// smaller: of each LATE_OF frames, LATE_MOST missed.
const LATE_OF = 30,
  LATE_MOST = 9;
// The sizes it steps down through, shares of what it would be.
const SIZES = [1, 0.5, 0.25];
const STUCK_MS = 1200;
// Watched during a take, it needn't be sharper than this: room to spare for
// what's being recorded.
const TAKE_SIDE = 1280;
// Someone cut out is drawn no larger than this, and their mask made again
// every so many frames between (about 10 ms each), a take's less often.
const CUT_SIDE = 1280,
  CUT_TAKE_SIDE = 960,
  MASK_EVERY = 2,
  MASK_TAKE_EVERY = 3;

/** How a camera looks and what's remembered of it: `can` whether it can have a
    look; `clip` the clip it goes on (none yet, null) in `edit`; `start` a look
    to start from (a canvas node's); `camera` its name; `kept` this browser's
    remembered picks; `backs.picture(id)` a backdrop's picture; `solid` nothing's
    under it (camLook.js lookSolid). What a clip or `start` has comes first, else
    what this camera last had here. */
export function useCamLook({
  can,
  edit,
  clip,
  start = null,
  camera,
  kept,
  backs,
  solid = false,
}) {
  const [looks, setLooks] = useState(() => kept?.looks || {});
  const [picked, setPicked] = useState(
    () => (can && (start || lookNear(edit, clip))) || NO_LOOK,
  );
  const [before, setBefore] = useState(false);
  const cameraWas = useRef(null);
  useEffect(() => {
    if (!can || !camera || cameraWas.current === camera) return;
    const first = cameraWas.current == null;
    cameraWas.current = camera;
    if (!first || !(start || lookNear(edit, clip)))
      setPicked(lookFor(looks, camera));
  }, [camera]);
  // Along its parts: one with a look of its own shows it, as it'd be kept.
  useEffect(() => {
    const own = can && ownLook(clip);
    if (own) setPicked((l) => (sameLook(l, own) ? l : own));
  }, [clip?.id]);
  const look = useMemo(
    () => (solid ? lookSolid(picked) : picked),
    [picked, solid],
  );
  const setLook = (next) => {
    setPicked(next);
    if (camera) setLooks((l) => keptLooks(l, camera, next));
  };
  const effects = useMemo(() => lookList(look), [look]);
  const behind = useMemo(() => lookBack(look), [look]);
  // Its backdrop's picture, once it's here.
  const backId = behind.cutBg?.asset || '';
  const [picture, setPicture] = useState(null);
  useEffect(() => {
    let on = true;
    setPicture(null);
    // (Remembered from another canvas, it may not be in reach here: then
    // nothing of its own's behind you, not a picture that won't export.)
    if (backId)
      backs?.picture?.(backId).then(
        (p) => on && setPicture(p),
        () =>
          on &&
          setPicked((l) =>
            l.cutBg?.asset === backId ? { ...l, cutBg: undefined } : l,
          ),
      );
    return () => {
      on = false;
    };
  }, [backId]);
  return { look, setLook, looks, before, setBefore, effects, behind, picture };
}

/** Draws video `video.current` with effects `fx` and background `back`
    (camLook.js lookBack) on canvas `canvas.current`, every frame it shows, as
    large as it's shown (no larger than the video). `k(w, W, H)`: pixels made
    to each of its lengths; `picture`: the backdrop's picture ({ img, w, h });
    `mirror`: shown mirrored; `cover`: it fills its box, cut to its shape, rather
    than showing whole. Nothing runs while there's nothing to draw. Where the
    graphics card can't keep up with the camera it's drawn smaller, and during
    a take (`guard`), if even that misses frames, not at all: then the <video>
    under it shows the camera as it comes. A picture on screen isn't
    worth a smooth take. Gives { gaveUp, cutting } (`cutting`: someone's being
    cut out; false till the first mask's made). */
export function useLookCanvas(
  canvas,
  video,
  fx,
  {
    k = null,
    at = null,
    guard = false,
    back = null,
    picture = null,
    mirror = false,
    cover = false,
  } = {},
) {
  const now = useRef(null);
  const seed = useRef(0);
  const step = useRef(0);
  const mask = useRef(null);
  const masked = useRef(0);
  // How large it shows, kept (measured each frame, it'd have the page work out
  // its styles each frame: the microphone's level changes them).
  const shownBox = useRef(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [cutting, setCutting] = useState(false);
  const cut = back?.cut || null;
  now.current = { fx, k, guard, back, picture, mirror, cover };
  // `fresh`: a new frame, so maybe a new mask (a still one always has one).
  const draw = useCallback(
    (fresh = false) => {
      const v = video.current,
        cv = canvas.current,
        d = now.current;
      const cutNow = d.back?.cut;
      if (
        !v ||
        !cv ||
        v.readyState < 2 ||
        !v.videoWidth ||
        (!d.fx.length && !cutNow)
      )
        return;
      const box = (shownBox.current ||=
        cv.parentElement?.getBoundingClientRect());
      if (!box?.width) return;
      const shown =
        (d.cover ? Math.max : Math.min)(
          box.width / v.videoWidth,
          box.height / v.videoHeight,
        ) * (window.devicePixelRatio || 1);
      const most = cutNow
        ? d.guard
          ? CUT_TAKE_SIDE
          : CUT_SIDE
        : d.guard
          ? TAKE_SIDE
          : Infinity;
      const w = Math.max(
        2,
        Math.round(
          Math.min(v.videoWidth, v.videoWidth * shown, most) *
            SIZES[step.current],
        ),
      );
      const h = Math.max(2, Math.round((w * v.videoHeight) / v.videoWidth));
      const lengths = d.k?.(w, v.videoWidth, v.videoHeight) || w / v.videoWidth;
      seed.current = (seed.current + 1) % 997;
      if (cutNow) {
        // (Drawn smaller to keep up: its masks less often too.)
        if (
          !mask.current ||
          !fresh ||
          masked.current++ %
            ((d.guard ? MASK_TAKE_EVERY : MASK_EVERY) * (step.current + 1)) ===
            0
        ) {
          mask.current = liveMask(v, w, h);
          if (mask.current) setCutting(true);
        }
        const m = mask.current;
        if (m) {
          // Its look first, as the timeline does (frame.js).
          const pix = d.fx.length
            ? fxPixels(v, d.fx, { w, h, k: lengths, seed: seed.current })
            : null;
          const got = cutLayer(
            { cut: cutNow, cutBg: d.back.cutBg },
            w,
            h,
            (g, W, H) =>
              pix
                ? g.drawImage(
                    pix.img,
                    pix.sx,
                    pix.sy,
                    pix.sw,
                    pix.sh,
                    0,
                    0,
                    W,
                    H,
                  )
                : g.drawImage(v, 0, 0, W, H),
            {
              blur: (d.back.cutBlur ?? CUT_BLUR) * lengths,
              mask: (g, W, H) => g.drawImage(m, 0, 0, W, H),
              picture: d.picture,
              flip: d.mirror,
            },
          );
          if (got) {
            if (cv.width !== w) cv.width = w;
            if (cv.height !== h) cv.height = h;
            const g = cv.getContext('2d');
            g.clearRect(0, 0, w, h);
            g.drawImage(got, 0, 0, w, h);
            return;
          }
        }
      }
      if (d.fx.length)
        drawLook(cv, v, d.fx, w, h, { k: lengths, seed: seed.current });
      else if (cv.width && cv.height) {
        // (Waiting for the segmenter, with no look: the camera shows through.)
        cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
      }
    },
    [canvas, video],
  );
  const drawing = (fx.length > 0 || !!cut) && !gaveUp;
  useEffect(() => {
    const on = canvas.current?.parentElement;
    if (!on || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(() => {
      shownBox.current = null;
      if (now.current.fx.length || now.current.back?.cut) draw();
    });
    watch.observe(on);
    return () => watch.disconnect();
  }, [canvas, draw, at]);
  useEffect(() => {
    const v = video.current;
    if (!drawing || !v) return undefined;
    // (Not the last frame of what it was drawing before.)
    canvas.current
      ?.getContext('2d')
      ?.clearRect(0, 0, canvas.current.width, canvas.current.height);
    let id = 0,
      live = true,
      seen = 0,
      was = 0,
      late = 0,
      clean = 0,
      last = performance.now();
    const tick = (_, meta) => {
      if (!live) return;
      draw(true);
      last = performance.now();
      // Frames the camera gave that this was too slow for.
      const n = meta?.presentedFrames || 0;
      if (was && n - was > 1) late++;
      was = n;
      if (++seen >= LATE_OF) {
        if (late >= LATE_MOST) {
          if (step.current < SIZES.length - 1) step.current++;
          else if (now.current.guard) {
            setGaveUp(true);
            return;
          }
          clean = 0;
          // (A busy moment passed: as sharp as it can be again.)
        } else if (!late && step.current > 0 && ++clean >= 3) {
          step.current--;
          clean = 0;
        }
        seen = late = 0;
      }
      id = v.requestVideoFrameCallback(tick);
    };
    if (v.requestVideoFrameCallback) id = v.requestVideoFrameCallback(tick);
    // (A browser that can't say when a video has a new frame: by the screen's.)
    const byScreen = () => {
      if (!live) return;
      draw(true);
      last = performance.now();
      requestAnimationFrame(byScreen);
    };
    if (!v.requestVideoFrameCallback) byScreen();
    // (A take where nothing's come for a while has choked on it.)
    const stuck = setInterval(() => {
      if (
        now.current.guard &&
        !document.hidden &&
        performance.now() - last > STUCK_MS
      )
        setGaveUp(true);
    }, 400);
    // (A paused take: only when it's moved.)
    const still = () => draw();
    v.addEventListener('loadeddata', still);
    v.addEventListener('seeked', still);
    draw();
    return () => {
      live = false;
      clearInterval(stuck);
      v.cancelVideoFrameCallback?.(id);
      v.removeEventListener('loadeddata', still);
      v.removeEventListener('seeked', still);
    };
  }, [drawing, draw, canvas, video, at]);
  // A change shows at once, playing or not.
  useEffect(() => {
    if (drawing) draw();
  }, [drawing, draw, fx, back?.cut, back?.cutBlur, back?.cutBg, picture]);
  // Nobody to cut out, till there's a mask again.
  useEffect(() => {
    if (cut) return;
    mask.current = null;
    setCutting(false);
  }, [cut]);
  // The segmenter came: it's asked again.
  useEffect(() => onCutReady(() => draw()), [draw]);
  // The take over, it's tried again.
  useEffect(() => {
    if (!guard) setGaveUp(false);
  }, [guard]);
  return { gaveUp, cutting };
}

/* A panel that shows while the pointer's over `view` and moving: a moment
   after it comes in, so crossing the picture on the way to Record doesn't
   flash it; gone a moment after it leaves or rests, so it isn't over the
   picture while you look at yourself. Its button keeps it open (a touch
   screen has no hover; so does Tab). `near`: `view` is only the camera, with
   other things round it, so leaving the panel is leaving (not resting). */
const SHOW_MS = 120,
  LEAVE_MS = 260,
  REST_MS = 2600;
export function useLookHover(can, { near = false } = {}) {
  const [hover, setHover] = useState(false);
  const [held, setHeld] = useState(false);
  const timer = useRef(0);
  const over = useRef(false);
  const drag = useRef(false);
  const after = (fn, ms) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // (Not able to, say recording: gone, and not back unasked after.)
  useEffect(() => {
    if (can) return;
    clearTimeout(timer.current);
    over.current = false;
    drag.current = false;
    setHover(false);
  }, [can]);
  const rest = () =>
    after(() => !over.current && !drag.current && setHover(false), REST_MS);
  const view = {
    onPointerMove: (e) => {
      if (!can || e.pointerType === 'touch') return;
      if (hover) rest();
      else after(() => (setHover(true), rest()), SHOW_MS);
    },
    onPointerLeave: () => {
      if (over.current || drag.current) return;
      after(() => setHover(false), hover ? LEAVE_MS : 0);
    },
  };
  const panel = {
    onPointerEnter: () => {
      over.current = true;
      clearTimeout(timer.current);
    },
    onPointerLeave: () => {
      over.current = false;
      if (near)
        after(
          () => !over.current && !drag.current && setHover(false),
          LEAVE_MS,
        );
      else rest();
    },
    // (A slider held past its edge is still in hand.)
    onPointerDown: () => {
      drag.current = true;
      clearTimeout(timer.current);
      window.addEventListener(
        'pointerup',
        () => {
          drag.current = false;
          rest();
        },
        { once: true },
      );
    },
  };
  return { open: can && (hover || held), hover, held, setHeld, view, panel };
}

/** A slider, 0 in its middle: double-click its name or value for 0. */
function LookSlider({ id, label, value, onChange }) {
  const v = Math.max(-100, Math.min(100, value || 0));
  const from = v < 0 ? 50 + v / 2 : 50,
    to = v > 0 ? 50 + v / 2 : 50;
  return (
    <div
      className={'ve-look-row' + (v ? ' on' : '')}
      data-look={id}
      onDoubleClick={(e) => !e.target.matches('input') && v && onChange(0)}
    >
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        min={-100}
        max={100}
        step={1}
        value={v}
        style={{ '--a': `${from}%`, '--b': `${to}%` }}
        onChange={(e) => onChange(+e.target.value)}
        onDoubleClick={() => v && onChange(0)}
      />
      <output>{v > 0 ? `+${v}` : v}</output>
    </div>
  );
}

/** Colours and gradients to put behind someone cut out: [name, cutBg]. */
export const BACKS = [
  ['Charcoal', { c: '#17191e' }],
  ['Slate', { c: '#39404b' }],
  ['Paper', { c: '#efece6' }],
  ['Sand', { c: '#d9c7ae' }],
  ['Sage', { c: '#8fa58f' }],
  ['Dusk', { c: '#2a2140', c2: '#d9786b' }],
  ['Ocean', { c: '#0e2a47', c2: '#2f7f8f' }],
  ['Studio', { c: '#3a3d44', c2: '#111317' }],
];
const sameBack = (a, b) =>
  JSON.stringify(cutBack(a) || null) === JSON.stringify(cutBack(b) || null);
const backPaint = (b) => (b.c2 ? `linear-gradient(${b.c}, ${b.c2})` : b.c);

/** What's behind someone cut out, to pick: nothing of its own (the lanes under
    it), a colour or gradient, a picture from `pictures` ([{ id, name, thumb }])
    or a new one (`onFile(file)` resolves to its cutBg). `value`: its cutBg;
    `onChange(cutBg)`. `solid`: nothing's under it, so no choosing that. */
export function BackPicks({
  value,
  onChange,
  pictures = [],
  onFile,
  solid = false,
}) {
  const pick = useRef(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const put = async (file) => {
    if (!file || busy) return;
    setBusy(true);
    setWhy('');
    try {
      onChange(await onFile(file));
    } catch (e) {
      setWhy(e?.message || 'The picture couldn’t be added.');
    } finally {
      setBusy(false);
    }
  };
  const seenPick = pictures.some((p) => p.id === value?.asset);
  return (
    <>
      <div className="ve-look-backs" role="group" aria-label="Behind you">
        {!solid && (
          <button
            type="button"
            className={'ve-look-back is-none' + (!cutBack(value) ? ' on' : '')}
            aria-label="What’s under it"
            aria-pressed={!cutBack(value)}
            data-tip="What’s under it"
            onClick={() => onChange(undefined)}
          />
        )}
        {BACKS.map(([name, b]) => (
          <button
            key={name}
            type="button"
            className={'ve-look-back' + (sameBack(value, b) ? ' on' : '')}
            aria-label={name}
            aria-pressed={sameBack(value, b)}
            data-tip={name}
            style={{ background: backPaint(b) }}
            onClick={() => onChange(b)}
          />
        ))}
        {!seenPick && value?.asset && (
          <button
            type="button"
            className="ve-look-back on"
            aria-label={value.name || 'Your picture'}
            aria-pressed="true"
            data-tip={value.name || 'Your picture'}
          />
        )}
        {pictures.slice(0, 11).map((p) => (
          <button
            key={p.id}
            type="button"
            className={'ve-look-back' + (value?.asset === p.id ? ' on' : '')}
            aria-label={p.name || 'Picture'}
            aria-pressed={value?.asset === p.id}
            data-tip={p.name || 'Picture'}
            onClick={() =>
              onChange({ asset: p.id, ...(p.name ? { name: p.name } : {}) })
            }
          >
            {p.thumb && <img src={p.thumb} alt="" draggable="false" />}
          </button>
        ))}
        {onFile && (
          <button
            type="button"
            className="ve-look-back is-add"
            aria-label="Add a picture"
            data-tip="Add a picture"
            disabled={busy}
            onClick={() => pick.current?.click()}
          >
            {busy ? (
              <span className="spin" aria-hidden="true" />
            ) : (
              <Icon name="plus" />
            )}
          </button>
        )}
      </div>
      {why && <p className="ve-look-note is-warn">{why}</p>}
      {onFile && (
        <input
          ref={pick}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            put(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      )}
    </>
  );
}

/** Keep, Blur or Remove, and how. */
function LookBackground({
  look,
  onLook,
  cutting,
  pictures,
  onFile,
  solid,
  baked,
}) {
  const b = lookBack(look);
  const set = (patch) => onLook({ ...look, ...patch });
  const blur = b.cutBlur ?? CUT_BLUR;
  const blurShare = ((blur - 4) / (120 - 4)) * 100;
  return (
    <div className="ve-look-sec">
      <div className="ve-look-seg" role="group" aria-label="Background">
        {[['', 'Keep'], ...CUTS].map(([v, label]) => (
          <button
            key={v}
            type="button"
            className={(b.cut || '') === v ? 'on' : undefined}
            aria-pressed={(b.cut || '') === v}
            onClick={() => set({ cut: v || undefined })}
          >
            {label}
          </button>
        ))}
      </div>
      {b.cut === 'blur' && (
        <div className="ve-look-row on" data-look="cutBlur">
          <span>Amount</span>
          <input
            type="range"
            aria-label="Amount"
            min={4}
            max={120}
            step={1}
            value={blur}
            style={{ '--a': '0%', '--b': `${blurShare}%` }}
            onChange={(e) => set({ cutBlur: +e.target.value })}
          />
          <output>{Math.round(blur)}</output>
        </div>
      )}
      {b.cut === 'remove' && (
        <BackPicks
          value={b.cutBg}
          onChange={(cutBg) => set({ cutBg })}
          pictures={pictures}
          onFile={onFile}
          solid={solid}
        />
      )}
      {b.cut && !cutting ? (
        <p className="ve-look-note ve-look-wait">
          <span className="spin" aria-hidden="true" />
          Getting it ready
        </p>
      ) : (
        <p className="ve-look-note">
          {baked
            ? 'Free, on this computer. It goes into the video when you use the take; the take as shot stays in your library.'
            : b.cut === 'remove' && !b.cutBg
              ? 'What’s under the camera shows round you. Free, on this computer.'
              : 'Free, on this computer. You can change it later, and it stays out of your recording.'}
        </p>
      )}
    </div>
  );
}

// Each tile shows the camera through its effect, this big, this often.
const TILE_W = 120,
  TILE_H = 68,
  TILE_MS = 280;
/** Tiles of the camera through each of `list` (effects.js): none, then each.
    `value`: the picked effect's id; `onPick(id)`. `source()`: the <video>
    showing; `mirror`: shown mirrored. They're
    drawn only while `live`. */
function LookTiles({ label, list, value, onPick, source, mirror, live, size }) {
  const box = useRef(null);
  useEffect(() => {
    if (!live) return undefined;
    const snap = document.createElement('canvas');
    snap.width = TILE_W;
    snap.height = TILE_H;
    const g = snap.getContext('2d');
    const made = list.map((d) => newEffect(d.id, { size }));
    let n = 0;
    const draw = () => {
      const v = source?.();
      if (!v || v.readyState < 2 || !v.videoWidth) return;
      // Its middle, as a tile's shape cuts it.
      const k = Math.max(TILE_W / v.videoWidth, TILE_H / v.videoHeight);
      g.drawImage(
        v,
        (TILE_W - v.videoWidth * k) / 2,
        (TILE_H - v.videoHeight * k) / 2,
        v.videoWidth * k,
        v.videoHeight * k,
      );
      n = (n + 1) % 997;
      for (const c of box.current?.querySelectorAll('canvas') || []) {
        const e = made[+c.dataset.i];
        const out = c.getContext('2d');
        if (!e) {
          out.drawImage(snap, 0, 0);
          continue;
        }
        // (Its dots and lines larger than to scale, or a tile shows only grey.)
        const got = fxPixels(snap, [e], {
          w: TILE_W,
          h: TILE_H,
          k: 0.3,
          seed: n,
        });
        if (got)
          out.drawImage(
            got.img,
            got.sx,
            got.sy,
            got.sw,
            got.sh,
            0,
            0,
            TILE_W,
            TILE_H,
          );
      }
    };
    draw();
    const t = setInterval(draw, TILE_MS);
    return () => clearInterval(t);
  }, [live, list, size, source]);
  const tile = (id, name, i) => (
    <button
      key={id || 'none'}
      type="button"
      className={'ve-look-tile' + (value === id ? ' on' : '')}
      aria-pressed={value === id}
      onClick={() => onPick(id)}
    >
      <canvas
        data-i={i}
        width={TILE_W}
        height={TILE_H}
        className={mirror ? 'is-mirror' : undefined}
        aria-hidden="true"
      />
      <span>{name}</span>
    </button>
  );
  return (
    <div className="ve-look-tiles" role="group" aria-label={label} ref={box}>
      {tile(null, 'None', -1)}
      {list.map((d, i) => tile(d.id, d.label, i))}
    </div>
  );
}
/** A setting of the picked filter or shader: from its left. */
function PickSlider({ param, value, onChange }) {
  const share = ((value - param.min) / (param.max - param.min)) * 100;
  return (
    <div className="ve-look-row on" data-look={param.k}>
      <span>{param.label}</span>
      <input
        type="range"
        aria-label={param.label}
        min={param.min}
        max={param.max}
        step={1}
        value={value}
        style={{ '--a': '0%', '--b': `${share}%` }}
        onChange={(e) => onChange(+e.target.value)}
      />
      <output>{Math.round(value)}</output>
    </div>
  );
}
/** A filter and a shader to pick, and their settings. */
function LookPicks({ look, onLook, source, mirror, live, size }) {
  const section = (group, label, list) => {
    const on = pickOf(look, group);
    const def = on && EFFECT_BY_ID[on.t];
    return (
      <div className="ve-look-sec">
        <b className="ve-look-sub">{label}</b>
        <LookTiles
          label={label}
          list={list}
          value={on?.t || null}
          onPick={(id) => onLook(withPick(look, group, id, { size }))}
          source={source}
          mirror={mirror}
          live={live}
          size={size}
        />
        {def?.params.map((p) => (
          <PickSlider
            key={p.k}
            param={p}
            value={on[p.k] ?? p.def}
            onChange={(v) => onLook(withPickSet(look, group, { [p.k]: v }))}
          />
        ))}
      </div>
    );
  };
  return (
    <>
      {section('filter', 'Filters', FILTERS)}
      {section('shader', 'Shaders', SHADERS)}
    </>
  );
}

/** What's shown over the camera to change how it looks. `look`, `onLook(next)`;
    `onBefore(held)`: the camera as it comes while Before's held; `takes`: how
    many takes its lane has when any look different, `onAll()` gives them all
    this one; `onClose`: when it's held open, closes it. `cutting`, `pictures`,
    `onFile`: LookBackground's. `source`, `mirror`, `size`: LookPicks' (the
    <video> showing, whether it's mirrored, the frame's long side). `solid`:
    nothing's under the camera; `baked`: it goes into a video when the take's
    used, there being no clip to keep it on (a canvas node's). */
export function LookPanel({
  look,
  onLook,
  onBefore,
  takes = 0,
  onAll,
  onClose,
  open,
  panel,
  cutting,
  pictures,
  onFile,
  source,
  mirror,
  size = 1920,
  solid = false,
  baked = false,
}) {
  const [tab, setTab] = useState(look.cut ? 'back' : 'image');
  // What Reset took away, to put back until something else changes.
  const [undo, setUndo] = useState(null);
  const changed = lookOn(look);
  const change = (next) => {
    setUndo(null);
    onLook(next);
  };
  const set = (t, v) => {
    const adj = { ...look.adj };
    if (v) adj[t] = v;
    else delete adj[t];
    change({ ...look, adj });
  };
  const rows = (list) =>
    list.map(([t, label]) => (
      <LookSlider
        key={t}
        id={t}
        label={label}
        value={look.adj?.[t]}
        onChange={(v) => set(t, v)}
      />
    ));
  return (
    <div
      className={'ve-look' + (open ? ' on' : '')}
      role="group"
      aria-label="Camera look"
      {...panel}
    >
      <div className="ve-look-h">
        <div className="ve-look-tabs" role="tablist" aria-label="Camera look">
          {[
            ['image', 'Image'],
            ['back', 'Background'],
            ['picks', 'Filters'],
          ].map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={tab === v}
              onClick={() => setTab(v)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="sp" />
        {onClose && (
          <button
            type="button"
            className="ve-look-btn is-x"
            aria-label="Close"
            data-tip="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        )}
      </div>
      <div className="ve-look-body">
        {tab === 'image' ? (
          <>
            {!canPixels() && (
              <p className="ve-look-note">
                This browser can’t draw all of these as you record, so it may
                look a little different on the timeline.
              </p>
            )}
            <div className="ve-look-sec">{rows(LOOK_LIGHT)}</div>
            <div className="ve-look-sec">{rows(LOOK_COLOUR)}</div>
            <p className="ve-look-note">
              {baked
                ? 'It goes into the video when you use the take. The take as shot stays in your library.'
                : 'Kept on the clip, so you can change it later. Your recording stays as shot.'}
            </p>
          </>
        ) : tab === 'back' ? (
          <LookBackground
            look={look}
            onLook={change}
            cutting={cutting}
            pictures={pictures}
            onFile={onFile}
            solid={solid}
            baked={baked}
          />
        ) : (
          <LookPicks
            look={look}
            onLook={change}
            source={source}
            mirror={mirror}
            live={open}
            size={size}
          />
        )}
      </div>
      <div className="ve-look-foot">
        <button
          type="button"
          className="ve-look-btn"
          disabled={!changed}
          onPointerDown={() => onBefore(true)}
          onPointerUp={() => onBefore(false)}
          onPointerLeave={() => onBefore(false)}
          onBlur={() => onBefore(false)}
        >
          Before
        </button>
        {undo ? (
          <button
            type="button"
            className="ve-look-btn"
            onClick={() => {
              onLook(undo);
              setUndo(null);
            }}
          >
            Undo
          </button>
        ) : (
          <button
            type="button"
            className="ve-look-btn"
            disabled={!changed}
            onClick={() => {
              setUndo(look);
              onBefore(false);
              onLook(NO_LOOK);
            }}
          >
            Reset
          </button>
        )}
        <span className="sp" />
        {takes > 0 && (
          <button type="button" className="ve-look-btn is-all" onClick={onAll}>
            {takes === 1 ? 'Use on the take' : `Use on all ${takes}`}
          </button>
        )}
      </div>
    </div>
  );
}
