import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import {
  downloadHref,
  downloadClick,
  fmtRange,
  fmtRes,
  MakerMark,
  modelItems,
  settingsFor,
  unavailable,
} from './media.jsx';
import { keptFrame, modelFor, nearestRatio } from '../../server/models.js';

// The model Camera angle starts on: the one that moves the camera.
const ANGLE_MODEL = 'seedream-5-pro';
import { saveLastModels } from './lastModels.js';
import * as T from './imageTools.js';
import { titleOf } from './editPrompt.js';
import EffectsSection from './EffectsSection.jsx';
import {
  EFFECT_LOOKS,
  blurOf,
  cssOf,
  lookEffects,
  lookOf,
  reachOf,
} from './effects.js';
import { canPixels, fxPixels } from './fxRender.js';
import { RelightTool } from './RelightTool.jsx';
import { TextTool } from './TextTool.jsx';

/* The image editor's tools beside Inpaint (ImageEditor.jsx), each in the
   same frame as it: the bar, the rail of tools beside the stage, and the
   tool's panel below. Crop and Grid cut the picture in the browser and
   keep what they cut as new files (`onFiles`), and Effects keeps the
   picture with its effects the same way; Outpaint and Camera angle
   are runs, priced on their button, that start as new nodes (`onSubmit`).
   Layers is LayerEditor.jsx. The sums are in imageTools.js. */

/** The rail of tools down the editor's left side, with the `versions`
    strip under it once there are any (VersionStrip). */
export function ToolRail({
  tools,
  tool,
  onTool,
  tucked = false,
  versions = null,
}) {
  const box = useRef(null);
  const [fit, setFit] = useState('');
  // Down the side only: a rail running across has its own room.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() =>
      setFit(
        getComputedStyle(el.firstElementChild).flexDirection === 'column'
          ? T.railFit(el.clientHeight)
          : '',
      ),
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // Tucked while editing (ImageEditor.jsx): its icons alone, slid up into
  // the stage's top-left corner; each says its name on hover.
  return (
    <div
      ref={box}
      className={
        'lv-ed-railbox' +
        (tucked ? ' tucked' : '') +
        (fit && versions ? ' ' + fit : '')
      }
    >
      <nav className="lv-ed-rail" aria-label="Edit tools">
        {tools.map(([id, label, , icon, sub]) => (
          <button
            key={id}
            type="button"
            className="lv-ed-tool"
            aria-pressed={tool === id}
            aria-label={label}
            data-tip={tucked ? [label, sub].filter(Boolean).join(' · ') : sub}
            data-tip-side="right"
            onClick={() => onTool(id)}
          >
            <Icon name={icon} />
            <span className="lv-ed-tlabel">{label}</span>
          </button>
        ))}
      </nav>
      {versions}
    </div>
  );
}

/** How long since `at` (ms), as 0:07, counting each second. */
function Elapsed({ at }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - at) / 1000));
  return (
    <span className="lv-ed-vtime">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>
  );
}

/** The pictures made while the full view's been open, under the rail
    (imageTools.js editVersions): each picture edited, then what each run
    made from it, one being made with how long it's taken, one that failed
    marked. Clicking a picture edits it (`onPick`). */
export function VersionStrip({ list, current, onPick }) {
  const strip = useRef(null);
  // When they don't all fit, the one being made, or else the one showing, stays in view.
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const keep = () =>
      (
        el.querySelector('[data-state="gen"]') ||
        el.querySelector('[aria-current="true"]')
      )?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    keep();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(keep);
    watch.observe(el);
    return () => watch.disconnect();
  }, [current, list.length]);
  return (
    <div
      ref={strip}
      className="lv-ed-versions"
      role="list"
      aria-label="Versions"
    >
      {list.map((v) => (
        <button
          key={v.key}
          type="button"
          role="listitem"
          className="lv-ed-version"
          data-state={v.state}
          aria-current={v.asset && v.asset.id === current ? 'true' : undefined}
          aria-label={
            v.state === 'gen'
              ? `${v.label}, being made`
              : v.state === 'failed'
                ? `${v.label}, didn’t work`
                : v.label
          }
          data-tip={v.label}
          data-tip-side="right"
          disabled={!v.asset}
          onClick={() => v.asset && onPick(v.asset)}
        >
          <span className="lv-ed-vthumb">
            {v.asset ? (
              <img
                src={v.asset.thumb || v.asset.url}
                alt=""
                draggable="false"
              />
            ) : v.state === 'gen' ? (
              <span className="spin" aria-hidden="true" />
            ) : (
              <Icon name="warn" />
            )}
          </span>
          {v.state === 'gen' ? (
            <Elapsed at={v.at} />
          ) : (
            <span className="lv-ed-vlabel">
              {v.state === 'failed'
                ? 'Failed'
                : v.label.replace(/^New angle/, 'Angle')}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** A tool's frame: the bar (the image's title, what the tool says about
    it, the view's tabs, Download and Close), the rail beside the stage,
    and the tool's panel. */
export function ToolFrame({
  asset,
  label,
  sub,
  controls,
  tabs,
  onClose,
  rail,
  left,
  side,
  active,
  stage,
  panel,
  download,
  children,
}) {
  return (
    <div
      className="scrim on lv-editor"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      hidden={!active}
    >
      <div className="lv-ed-bar">
        <span className="lv-lb-title">
          <b className="lv-ellipsis">{titleOf(asset)}</b>
          <small>{sub}</small>
        </span>
        {controls}
        <span className="sp" />
        {tabs}
        {download ? (
          <button
            type="button"
            className="btn btn-sm lv-ed-download"
            aria-label="Download"
            onClick={download.onClick}
            disabled={download.busy}
            data-tip={download.tip}
          >
            <Icon name="download" />
            {download.busy ? 'Preparing…' : 'Download'}
          </button>
        ) : (
          asset.url && (
            <a
              className="btn btn-sm lv-ed-download"
              aria-label="Download"
              href={downloadHref(asset)}
              onClick={downloadClick(asset)}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="download" />
              Download
            </a>
          )
        )}
        <button
          type="button"
          className="icon-btn lv-ed-close"
          aria-label="Close full screen"
          data-tip="Close"
          data-key="esc"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </div>
      <div className="lv-ed-body">
        {rail}
        {left}
        <div className="lv-ed-stage" ref={stage}>
          {children}
        </div>
        {side}
      </div>
      {panel}
    </div>
  );
}

/** Keys while the tool is showing: `fn` hears each, and Esc closes the
    view unless a menu is open (which Esc closes instead). */
export function useKeys(active, onClose, fn) {
  const ref = useRef();
  ref.current = (e) => {
    if (e.key === 'Escape') {
      if (document.querySelector('.menu.on')) return;
      e.preventDefault();
      e.stopPropagation();
      return onClose();
    }
    fn?.(e);
  };
  useEffect(() => {
    if (!active) return;
    const key = (e) => ref.current(e);
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [active]);
}

/** A `box` ([w, h], in image pixels) as large as the stage allows, at most
    twice its size: [width, height] on screen. */
export function useFit(stage, box, max = 2) {
  const [fitted, setFitted] = useState(null);
  const w = box?.[0],
    h = box?.[1];
  useLayoutEffect(() => {
    if (!w || !h) return;
    const el = stage.current;
    const fit = () => {
      if (!el.clientWidth) return;
      const k = Math.min(el.clientWidth / w, el.clientHeight / h, max);
      setFitted([Math.floor(w * k), Math.floor(h * k)]);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h, max]);
  return fitted;
}

/** The picture, readable by a canvas. */
export async function loadImage(src) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
}
/** Whether a canvas has see-through pixels, from a small copy of it. */
export function seeThrough(canvas) {
  const s = document.createElement('canvas');
  s.width = Math.min(160, canvas.width);
  s.height = Math.min(160, canvas.height);
  const ctx = s.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, s.width, s.height);
  const { data } = ctx.getImageData(0, 0, s.width, s.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}
/** A canvas as a file no larger than `limit` bytes, named from `asset`
    and `what`: a JPEG, or a PNG where `alpha` (it has see-through pixels),
    a little lighter each time (a WebP for a see-through one) and else
    smaller, until it fits. */
export async function fileOf(
  canvas,
  asset,
  what,
  limit = Infinity,
  alpha = seeThrough(canvas),
) {
  for (let tries = 0; tries < 5; tries++) {
    const blob = (type, q) =>
      new Promise((done) => canvas.toBlob(done, type, q));
    if (alpha) {
      const png = await blob('image/png');
      if (png && png.size <= limit)
        return new File([png], T.madeName(asset, what, 'png'), {
          type: 'image/png',
        });
    }
    for (const q of [0.95, 0.88, 0.8]) {
      const b = await blob(alpha ? 'image/webp' : 'image/jpeg', q);
      // A browser without WebP gives a PNG instead, too large already.
      if (b && b.size <= limit && b.type !== 'image/png')
        return new File([b], T.madeName(asset, what, alpha ? 'webp' : 'jpg'), {
          type: b.type,
        });
    }
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(canvas.width * 0.8));
    small.height = Math.max(1, Math.round(canvas.height * 0.8));
    small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
    canvas = small;
  }
  throw new Error('This picture is too large to keep.');
}
/** Part `box` of a loaded image, on a canvas of its own. */
function cut(img, box) {
  const c = document.createElement('canvas');
  c.width = box.w;
  c.height = box.h;
  c.getContext('2d').drawImage(
    img,
    box.x,
    box.y,
    box.w,
    box.h,
    0,
    0,
    box.w,
    box.h,
  );
  return c;
}
const pct = (v) => `${v * 100}%`;

/** The model chip and the option chips beside Generate, as Inpaint has
    them: `keys` are the options offered ('ar' with Original first). */
const OPTIONS = [
  ['ar', 'Aspect ratio'],
  ['res', 'Resolution'],
  ['quality', 'Quality'],
  ['n', 'Images'],
];
export function RunChips({
  models,
  model,
  onModel,
  picked,
  onPick,
  settings,
  near,
  capabilities,
  keys,
  heading = 'Make with',
}) {
  const { openMenu } = useUI();
  const original = picked.ar === 'original';
  return (
    <>
      <button
        type="button"
        className="chip lv-ed-model"
        aria-haspopup="menu"
        data-tip="Model"
        onClick={(e) =>
          openMenu(
            e.currentTarget,
            [{ h: heading }, ...modelItems(models, model.id, capabilities)],
            onModel,
          )
        }
      >
        <MakerMark endpoint={model.endpoint} />
        {model.name}
        <Icon name="chev-d" className="i chev" />
      </button>
      {OPTIONS.filter(([k]) => keys.includes(k) && model[k]?.length > 1).map(
        ([k, label]) => (
          <button
            key={k}
            type="button"
            className="chip"
            aria-haspopup="menu"
            data-tip={label}
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                [
                  { h: label },
                  ...(k === 'ar'
                    ? [
                        {
                          v: 'original',
                          label: 'Original',
                          sub: near
                            ? `The image’s own shape · ${near}`
                            : 'The image’s own shape',
                          on: original,
                        },
                      ]
                    : []),
                  ...model[k].map((v) => ({
                    v,
                    label:
                      k === 'n'
                        ? `${v} ${v === 1 ? 'image' : 'images'}`
                        : k === 'ar'
                          ? v
                          : fmtRes(v),
                    on:
                      k === 'ar'
                        ? !original && settings.ar === v
                        : settings[k] === v,
                  })),
                ],
                (v) => onPick({ ...picked, [k]: v }),
              )
            }
          >
            {k === 'ar'
              ? original
                ? 'Original'
                : settings.ar
              : k === 'n'
                ? `×${settings.n}`
                : fmtRes(settings[k])}
          </button>
        ),
      )}
    </>
  );
}
/** Whether an `onSubmit` left the full view open to follow the run it
    started (FullView), rather than closing it: the run is then shown there,
    and the tool can be used again once it's made. */
export const followed = (started) => !!started && typeof started === 'object';

/** Generate, with what it costs; Making… while the run it started (`waiting`)
    is being made. */
export function GoButton({
  busy,
  waiting = false,
  disabled,
  cost,
  least,
  label = 'Generate',
}) {
  return (
    <button
      type="submit"
      className="btn btn-sm btn-primary"
      disabled={busy || waiting || disabled}
    >
      {waiting ? 'Making…' : busy ? 'Starting…' : label}
      {cost != null && (
        <span className="node-cost lv-price">{fmtRange(least, cost)}</span>
      )}
    </button>
  );
}
/** A model the run picks from `models`, starting on `first`; picking one
    makes it the one image runs start on next, unless the tool can only use
    some models (`remember` false: Outpaint's, a part on transparency's). */
export function useModel(models, first, remember = true) {
  const [id, setId] = useState(first?.id);
  const model = models.find((m) => m.id === id) || first || models[0];
  return [
    model,
    (next) => {
      setId(next);
      if (remember && !modelFor('image', next).cutout)
        saveLastModels({ image: next });
    },
  ];
}
/** The picture on the stage, measured once it loads. */
function Picture({ asset, onSize, onFail, ...rest }) {
  return (
    <img
      src={asset.url}
      alt={asset.prompt || asset.name}
      draggable="false"
      onLoad={(e) => onSize([e.target.naturalWidth, e.target.naturalHeight])}
      onError={onFail}
      {...rest}
    />
  );
}

/* ---------- Crop ---------- */

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** Crop's box over a frame `nat` pixels big (a picture, or a video's
    frame: video/VideoTools.jsx): its shape (CROP_SHAPES, picked by `pick`),
    the box in those pixels (`box`, `whole` its whole pixels, `changed`
    once it cuts anything), and the pointer `handlers` for element `frame`
    that drag a corner, an edge or the whole box, or draw a new one; none
    while `busy`. */
export function useCropBox(nat, frame, busy, follow = null) {
  const drag = useRef(null);
  const [shape, setShape] = useState('free');
  const [box, setBox] = useState(null);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (nat) setBox({ x: 0, y: 0, w: nat[0], h: nat[1] });
  }, [nat]);
  const ratio = T.ratioOf(shape, nat);
  const whole = box && nat ? T.wholeBox(box, nat) : null;
  const changed = !!(
    whole &&
    nat &&
    (whole.x || whole.y || whole.w !== nat[0] || whole.h !== nat[1])
  );
  const pick = (s) => {
    setShape(s);
    if (!nat) return;
    const r = T.ratioOf(s, nat);
    setBox((b) => (r ? T.cropFit(nat, r, b.x + b.w / 2, b.y + b.h / 2) : b));
  };
  const reset = () => {
    setShape('free');
    setBox({ x: 0, y: 0, w: nat[0], h: nat[1] });
  };
  const at = (e) => {
    const r = frame.current.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * nat[0],
      ((e.clientY - r.top) / r.height) * nat[1],
    ];
  };
  const perPx = () => nat[0] / frame.current.getBoundingClientRect().width;
  function down(e) {
    if (e.button !== 0 || !box || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const handle = e.target.closest('[data-h]')?.dataset.h || 'new';
    drag.current = { handle, from: at(e), box };
    setMoving(true);
  }
  function move(e) {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    if (d.handle === 'new') {
      // A box drawn afresh, from where the press began.
      const [x0, y0] = d.from;
      const x1 = Math.min(nat[0], Math.max(0, p[0])),
        y1 = Math.min(nat[1], Math.max(0, p[1]));
      let w = Math.abs(x1 - x0),
        h = Math.abs(y1 - y0);
      if (w < 4 * perPx() && h < 4 * perPx()) return;
      if (ratio) {
        const roomW = x1 >= x0 ? nat[0] - x0 : x0,
          roomH = y1 >= y0 ? nat[1] - y0 : y0;
        if (w / Math.max(h, 1e-6) > ratio) h = w / ratio;
        else w = h * ratio;
        if (w > roomW) ((w = roomW), (h = w / ratio));
        if (h > roomH) ((h = roomH), (w = h * ratio));
      }
      return setBox({
        x: x1 >= x0 ? x0 : x0 - w,
        y: y1 >= y0 ? y0 : y0 - h,
        w,
        h,
      });
    }
    setBox(
      T.cropDrag(
        d.box,
        d.handle,
        p[0] - d.from[0],
        p[1] - d.from[1],
        nat,
        ratio,
        16 * perPx(),
      ),
    );
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    setMoving(false);
    // A click outside the box leaves it as it was.
    if (d?.handle === 'new') setBox((b) => (b.w < 8 || b.h < 8 ? d.box : b));
  }
  return {
    shape,
    pick,
    box,
    whole,
    changed,
    reset,
    moving,
    handlers: {
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: up,
      onPointerCancel: up,
    },
  };
}

/** Crop's box (useCropBox's) drawn over a `nat` frame: its thirds, and a
    handle at each corner and edge. */
export function CropBox({ nat, box, moving }) {
  if (!nat || !box) return null;
  return (
    <div
      className={'lv-crop-box' + (moving ? ' lv-moving' : '')}
      data-h="move"
      style={{
        left: pct(box.x / nat[0]),
        top: pct(box.y / nat[1]),
        width: pct(box.w / nat[0]),
        height: pct(box.h / nat[1]),
      }}
    >
      <i className="lv-crop-thirds" aria-hidden="true" />
      {HANDLES.map((h) => (
        <span key={h} data-h={h} className={'lv-crop-h lv-crop-' + h} />
      ))}
    </div>
  );
}

export function CropTool({ asset, setup, active, rail, tabs, onClose }) {
  const stage = useRef(),
    frame = useRef();
  const [nat, setNat] = useState(null);
  const [failed, setFailed] = useState(false);
  const fitted = useFit(stage, nat);
  const [busy, setBusy] = useState(false);
  const crop = useCropBox(nat, frame, busy, active ? 'crop' : null);
  const { shape, whole, changed } = crop;
  async function save() {
    if (!changed || busy) return;
    setBusy(true);
    try {
      const img = await loadImage(asset.url);
      const file = await fileOf(cut(img, whole), asset, 'crop', setup.fileMax);
      if (
        !(await setup.onFiles([file], asset, {
          tool: 'crop',
          ratios: [whole.h / whole.w],
        }))
      )
        setBusy(false);
    } catch (e) {
      setup.toast?.(e?.message || 'This picture couldn’t be cropped.', {
        bad: true,
      });
      setBusy(false);
    }
  }
  useKeys(active, onClose, (e) => {
    // Enter on a control presses it.
    if (e.target.closest?.('input,textarea,select,button,a,[role=slider]'))
      return;
    if (e.key === 'Enter') {
      e.preventDefault();
      save();
    }
  });
  return (
    <ToolFrame
      asset={asset}
      label="Crop image"
      sub={whole ? `Crop to ${whole.w} × ${whole.h}` : 'Crop'}
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      panel={
        <div className="lv-ed-compose lv-tool-panel">
          <div className="seg lv-ed-shapes" role="group" aria-label="Shape">
            {T.CROP_SHAPES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={shape === s}
                onClick={() => crop.pick(s)}
              >
                {T.shapeLabel(s)}
              </button>
            ))}
          </div>
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {changed
                ? `${whole.w} × ${whole.h}. Saved as a new image beside this one; cropping is free.`
                : 'Drag a corner or an edge, or draw a new box. Cropping is free.'}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-plain"
              disabled={!changed || busy}
              onClick={crop.reset}
            >
              Reset
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!changed || busy}
              onClick={save}
            >
              <Icon name="crop" />
              {busy ? 'Cropping…' : 'Crop'}
            </button>
          </div>
        </div>
      }
    >
      {failed ? (
        <p className="lv-ed-note">This image couldn’t be loaded.</p>
      ) : (
        !fitted && <span className="spin" aria-label="Loading the image" />
      )}
      <div
        className="lv-ed-canvas"
        hidden={!fitted}
        style={fitted ? { width: fitted[0], height: fitted[1] } : undefined}
      >
        <div ref={frame} className="lv-ed-frame lv-crop" {...crop.handlers}>
          <Picture
            asset={asset}
            onSize={setNat}
            onFail={() => setFailed(true)}
          />
          <CropBox nat={nat} box={crop.box} moving={crop.moving} />
        </div>
      </div>
    </ToolFrame>
  );
}

/* ---------- Effects ---------- */

/** Picture `img` drawn on canvas `cv`, `w` × `h`, with effects `list`
    (effects.js): its pixels' on the graphics card (fxRender.js), then its
    blur, an opaque picture's edges carried out under it (`opaque`) so they
    don't fade. */
function drawEffects(cv, img, list, w, h, opaque) {
  const iw = img.naturalWidth || img.width,
    ih = img.naturalHeight || img.height;
  const pix = fxPixels(img, list, { w, h, k: w / iw });
  const src = pix
    ? [pix.img, pix.sx, pix.sy, pix.sw, pix.sh]
    : [img, 0, 0, iw, ih];
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, w, h);
  const css = cssOf(list, { k: w / iw, pixels: !!pix || canPixels() });
  // Safari's canvas has no filter (setting one does nothing).
  if (!('filter' in g)) {
    g.drawImage(...src, 0, 0, w, h);
    T.blurCanvas(cv, blurOf(list) * (w / iw));
    return;
  }
  if (css) {
    g.filter = css;
    if (opaque) {
      const pad = Math.ceil(reachOf(list) * (w / iw)) + 2;
      g.drawImage(...src, -pad, -pad, w + pad * 2, h + pad * 2);
    }
  }
  g.drawImage(...src, 0, 0, w, h);
  g.filter = 'none';
}
/** Whether picture `img` has see-through pixels. */
function clearIn(img) {
  const c = document.createElement('canvas');
  c.width = Math.min(160, img.naturalWidth);
  c.height = Math.min(160, img.naturalHeight);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return seeThrough(c);
}

export function EffectsTool({ asset, setup, active, rail, tabs, onClose }) {
  const stage = useRef(),
    view = useRef(),
    hist = useRef({ past: [], future: [], merge: null, at: 0 });
  const [img, setImg] = useState(null);
  const [failed, setFailed] = useState(false);
  const [list, setList] = useState([]);
  const [before, setBefore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const nat = img ? [img.naturalWidth, img.naturalHeight] : null;
  const fitted = useFit(stage, nat);
  const [opaque, setOpaque] = useState(true);
  useEffect(() => {
    let on = true;
    loadImage(asset.url)
      .then((i) => {
        if (!on) return;
        setImg(i);
        setOpaque(!clearIn(i));
      })
      .catch(() => on && setFailed(true));
    return () => {
      on = false;
    };
  }, [asset.url]);
  // Drawn as large as it shows (no larger than the picture).
  useLayoutEffect(() => {
    if (!img || !fitted || !view.current) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.min(nat[0], Math.round(fitted[0] * dpr)));
    drawEffects(
      view.current,
      img,
      before ? [] : list,
      w,
      Math.max(1, Math.round((w * nat[1]) / nat[0])),
      opaque,
    );
  }, [img, fitted?.[0], fitted?.[1], list, before, opaque]);
  // Each change one step to undo (a slider's drag one step).
  const change = (next, o) => {
    const h = hist.current;
    const now = Date.now();
    if (!(o?.merge && h.merge === o.merge && now - h.at < 1500))
      h.past = [...h.past.slice(-59), list];
    h.future = [];
    h.merge = o?.merge || null;
    h.at = now;
    setList(next || []);
  };
  const step = (back) => {
    const h = hist.current;
    const from = back ? h.past : h.future;
    if (!from.length) return;
    (back ? h.future : h.past).push(list);
    h.merge = null;
    setList(from.pop());
  };
  const changed = list.some((e) => !e.off);
  // The picture at its own size, with its effects.
  const whole = () => {
    const cv = document.createElement('canvas');
    drawEffects(cv, img, list, nat[0], nat[1], opaque);
    return cv;
  };
  async function save() {
    if (!changed || busy || !img) return;
    setBusy(true);
    try {
      const file = await fileOf(whole(), asset, 'effects', setup.fileMax);
      if (
        !(await setup.onFiles([file], asset, {
          tool: 'effects',
          ratios: [nat[1] / nat[0]],
        }))
      )
        setBusy(false);
    } catch (e) {
      setup.toast?.(e?.message || 'This picture couldn’t be kept.', {
        bad: true,
      });
      setBusy(false);
    }
  }
  async function download() {
    if (!img || downloading) return;
    setDownloading(true);
    try {
      const cv = whole();
      const png = !opaque;
      const blob = await new Promise((done) =>
        cv.toBlob(done, png ? 'image/png' : 'image/jpeg', 0.95),
      );
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = T.madeName(asset, 'effects', png ? 'png' : 'jpg');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (e) {
      setup.toast?.(e?.message || 'The picture couldn’t be made.', {
        bad: true,
      });
    } finally {
      setDownloading(false);
    }
  }
  useKeys(active, onClose, (e) => {
    if (e.target.closest?.('input,textarea,select,[contenteditable="true"]'))
      return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      step(!e.shiftKey);
    } else if (
      e.key === 'Enter' &&
      !e.target.closest?.('button,a,[role=slider]')
    ) {
      e.preventDefault();
      save();
    }
  });
  const shown = list.filter((e) => !e.off).length;
  const look = lookOf(list);
  return (
    <ToolFrame
      asset={asset}
      label="Effects"
      sub={shown ? `${shown} ${shown === 1 ? 'effect' : 'effects'}` : 'Effects'}
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      download={
        changed
          ? {
              onClick: download,
              busy: downloading,
              tip: 'Download it with the effects',
            }
          : undefined
      }
      side={
        <aside className="dz-right lv-lx-insp lv-fx-insp" aria-label="Effects">
          <div className="lv-lx-ibody">
            <EffectsSection
              list={list}
              kind="picture"
              size={nat ? Math.max(...nat) : 1920}
              onChange={change}
            />
          </div>
        </aside>
      }
      panel={
        <div className="lv-ed-compose lv-tool-panel">
          <div className="lv-ed-row">
            <div className="seg lv-ed-shapes" role="group" aria-label="Looks">
              {EFFECT_LOOKS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={look === id}
                  disabled={!nat || busy}
                  onClick={() =>
                    change(look === id ? [] : lookEffects(id, Math.max(...nat)))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {changed
                ? 'Saved as a new image beside this one, at its full size; effects are free.'
                : 'Add effects: light, colour, grain, blur and more. Effects are free.'}
            </span>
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
              disabled={!list.length || busy}
              onClick={() => change([])}
            >
              Reset
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!changed || busy}
              onClick={save}
            >
              <Icon name="sliders" />
              {busy ? 'Saving…' : 'Save image'}
            </button>
          </div>
        </div>
      }
    >
      {failed ? (
        <p className="lv-ed-note">This image couldn’t be loaded.</p>
      ) : (
        !fitted && <span className="spin" aria-label="Loading the image" />
      )}
      <div
        className="lv-ed-canvas"
        hidden={!fitted}
        style={fitted ? { width: fitted[0], height: fitted[1] } : undefined}
      >
        <div className="lv-ed-frame lv-fx-frame">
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

/* ---------- Grid ---------- */

const MAX_SPLIT = 8;
/** `n` equal parts inside `trim`. */
const evenSide = (trim, n) => ({
  n,
  trim,
  cuts: T.evenCuts(trim[1] - trim[0], n).map(([a, b]) => [
    a + trim[0],
    b + trim[0],
  ]),
});
/** The grid in the picture at `src` (`nat` in size), read from a copy at
    most 2048 px a side; null when none is found or it can't be read. */
async function findGrid(src, nat) {
  try {
    const img = await loadImage(src);
    const k = Math.min(1, 2048 / Math.max(...nat));
    const w = Math.max(1, Math.round(nat[0] * k)),
      h = Math.max(1, Math.round(nat[1] * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    return T.detectGrid(ctx.getImageData(0, 0, w, h).data, w, h, nat);
  } catch {
    return null;
  }
}

export function GridTool({ asset, setup, active, rail, tabs, onClose }) {
  const stage = useRef(),
    frame = useRef(),
    drag = useRef(null);
  const [nat, setNat] = useState(null);
  const [failed, setFailed] = useState(false);
  const fitted = useFit(stage, nat);
  const [cols, setCols] = useState(null);
  const [rows, setRows] = useState(null);
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!nat) return;
    let on = true;
    setCols(evenSide([0, nat[0]], 2));
    setRows(evenSide([0, nat[1]], 2));
    findGrid(asset.url, nat).then((g) => {
      if (!on || !g) return;
      setFound(g);
      setCols(g.cols);
      setRows(g.rows);
    });
    return () => {
      on = false;
    };
  }, [nat, asset.url]);
  const count = cols && rows ? cols.n * rows.n : 0;
  const tiles = count
    ? T.tilesOf(
        T.partsOf(cols.cuts, cols.trim),
        T.partsOf(rows.cuts, rows.trim),
        nat,
      )
    : [];
  const step = (axis, by) => {
    const cur = axis === 'x' ? cols : rows,
      set = axis === 'x' ? setCols : setRows;
    const n = Math.min(MAX_SPLIT, Math.max(1, cur.n + by));
    const seen = found?.[axis === 'x' ? 'cols' : 'rows'];
    set(seen?.n === n ? seen : evenSide(cur.trim, n));
  };
  const at = (e) => {
    const r = frame.current.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * nat[0],
      ((e.clientY - r.top) / r.height) * nat[1],
    ];
  };
  function down(e) {
    const line = e.target.closest('[data-cut]');
    if (e.button !== 0 || !line || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [axis, i] = line.dataset.cut.split(':');
    drag.current = { axis, i: +i };
  }
  function move(e) {
    const d = drag.current;
    if (!d) return;
    const side = d.axis === 'x' ? cols : rows,
      set = d.axis === 'x' ? setCols : setRows;
    const p = at(e)[d.axis === 'x' ? 0 : 1];
    const [a, b] = side.cuts[d.i];
    const half = (b - a) / 2,
      min = Math.max(...nat) * 0.02;
    const lo = (d.i ? side.cuts[d.i - 1][1] : side.trim[0]) + min + half,
      hi =
        (d.i < side.cuts.length - 1 ? side.cuts[d.i + 1][0] : side.trim[1]) -
        min -
        half;
    const mid = Math.min(hi, Math.max(lo, p));
    set({
      ...side,
      cuts: side.cuts.map((c, j) => (j === d.i ? [mid - half, mid + half] : c)),
    });
  }
  const up = () => (drag.current = null);
  async function split() {
    if (count < 2 || busy) return;
    setBusy(true);
    try {
      const img = await loadImage(asset.url);
      // One kind of file for them all: PNGs where the picture is see-through.
      const whole = document.createElement('canvas');
      whole.width = img.naturalWidth;
      whole.height = img.naturalHeight;
      whole.getContext('2d').drawImage(img, 0, 0);
      const alpha = seeThrough(whole);
      const files = [];
      for (const [i, t] of tiles.entries())
        files.push(
          await fileOf(
            cut(img, t),
            asset,
            `${i + 1} of ${tiles.length}`,
            setup.fileMax,
            alpha,
          ),
        );
      if (
        !(await setup.onFiles(files, asset, {
          tool: 'grid',
          cols: cols.n,
          rows: rows.n,
          ratios: tiles.map((t) => t.h / t.w),
        }))
      )
        setBusy(false);
    } catch (e) {
      setup.toast?.(e?.message || 'This picture couldn’t be split.', {
        bad: true,
      });
      setBusy(false);
    }
  }
  useKeys(active, onClose, (e) => {
    // Enter on a control presses it.
    if (e.target.closest?.('input,textarea,select,button,a,[role=slider]'))
      return;
    if (e.key === 'Enter') {
      e.preventDefault();
      split();
    }
  });
  const stepper = (axis, label) => {
    const n = (axis === 'x' ? cols : rows)?.n || 1;
    return (
      <span className="lv-ed-step" role="group" aria-label={label}>
        <span>{label}</span>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Fewer ${label.toLowerCase()}`}
          disabled={n <= 1}
          onClick={() => step(axis, -1)}
        >
          <Icon name="minus" />
        </button>
        <output aria-live="polite">{n}</output>
        <button
          type="button"
          className="icon-btn"
          aria-label={`More ${label.toLowerCase()}`}
          disabled={n >= MAX_SPLIT}
          onClick={() => step(axis, 1)}
        >
          <Icon name="plus" />
        </button>
      </span>
    );
  };
  const size =
    tiles[0] && tiles.every((t) => t.w === tiles[0].w && t.h === tiles[0].h)
      ? `, each ${tiles[0].w} × ${tiles[0].h}`
      : '';
  return (
    <ToolFrame
      asset={asset}
      label="Split into grid"
      sub={
        found
          ? `Found a ${found.cols.n} × ${found.rows.n} grid`
          : 'Split into a grid'
      }
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      panel={
        <div className="lv-ed-compose lv-tool-panel">
          <div className="lv-ed-row">
            {stepper('x', 'Columns')}
            {stepper('y', 'Rows')}
            {found && (
              <button
                type="button"
                className="chip"
                aria-pressed={
                  cols?.n === found.cols.n &&
                  rows?.n === found.rows.n &&
                  cols?.cuts === found.cols.cuts &&
                  rows?.cuts === found.rows.cuts
                }
                data-tip="The grid found in the picture, its gutters and border left out"
                onClick={() => {
                  setCols(found.cols);
                  setRows(found.rows);
                }}
              >
                <Icon name="scan-eye" />
                As found
              </button>
            )}
          </div>
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {count < 2
                ? 'Add columns or rows to split it.'
                : `${count} images${size}, beside this one. Drag a line to move it; splitting is free.`}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={count < 2 || busy}
              onClick={split}
            >
              <Icon name="grid4" />
              {busy
                ? 'Splitting…'
                : count < 2
                  ? 'Split'
                  : `Split into ${count}`}
            </button>
          </div>
        </div>
      }
    >
      {failed ? (
        <p className="lv-ed-note">This image couldn’t be loaded.</p>
      ) : (
        !fitted && <span className="spin" aria-label="Loading the image" />
      )}
      <div
        className="lv-ed-canvas"
        hidden={!fitted}
        style={fitted ? { width: fitted[0], height: fitted[1] } : undefined}
      >
        <div
          ref={frame}
          className="lv-ed-frame lv-grid"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <Picture
            asset={asset}
            onSize={setNat}
            onFail={() => setFailed(true)}
          />
          {nat && cols && rows && (
            <>
              {/* What's left out (a border, gutters) is dimmed. */}
              <svg
                className="lv-grid-off"
                viewBox={`0 0 ${nat[0]} ${nat[1]}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d={
                    `M0 0H${nat[0]}V${nat[1]}H0Z` +
                    tiles
                      .map((t) => `M${t.x} ${t.y}h${t.w}v${t.h}h${-t.w}Z`)
                      .join('')
                  }
                />
              </svg>
              {tiles.map((t, i) => (
                <span
                  key={i}
                  className="lv-grid-tile"
                  style={{
                    left: pct(t.x / nat[0]),
                    top: pct(t.y / nat[1]),
                    width: pct(t.w / nat[0]),
                    height: pct(t.h / nat[1]),
                  }}
                >
                  <b>{i + 1}</b>
                </span>
              ))}
              {cols.cuts.map(([a, b], i) => (
                <span
                  key={'x' + i}
                  className="lv-grid-cut lv-grid-x"
                  data-cut={`x:${i}`}
                  style={{ left: pct((a + b) / 2 / nat[0]) }}
                />
              ))}
              {rows.cuts.map(([a, b], i) => (
                <span
                  key={'y' + i}
                  className="lv-grid-cut lv-grid-y"
                  data-cut={`y:${i}`}
                  style={{ top: pct((a + b) / 2 / nat[1]) }}
                />
              ))}
            </>
          )}
        </div>
      </div>
    </ToolFrame>
  );
}

/* ---------- Outpaint ---------- */

export function OutpaintTool({
  asset,
  setup,
  active,
  rail,
  tabs,
  onClose,
  run = null,
}) {
  const stage = useRef(),
    frame = useRef(),
    drag = useRef(null);
  const [nat, setNat] = useState(null);
  const [failed, setFailed] = useState(false);
  const [shape, setShape] = useState('original');
  const [zoom, setZoom] = useState(1.5);
  const [place, setPlace] = useState([0.5, 0.5]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const models = setup.models.filter((m) => m.masks);
  const [model, setModel] = useModel(
    models,
    setup.initialModel?.masks ? setup.initialModel : models[0],
    false,
  );
  const [picked, setPicked] = useState({ n: 1 });
  const box = nat ? T.outFrame(nat, T.ratioOf(shape, nat), zoom) : null;
  const fitted = useFit(stage, box);
  const pad = nat ? T.padOf(nat, box, place) : null;
  const empty = !pad || pad.every((p) => p < 0.01);
  // GPT Image draws frames up to 3:1.
  const thin = !!box && Math.max(box[0] / box[1], box[1] / box[0]) > 3;
  const near = box && model.ar ? nearestRatio(model.ar, box[0], box[1]) : null;
  const settings = settingsFor(model, { ...picked, ar: near || undefined });
  const cost = setup.costOf(model, settings);
  const why = setup.whyNot(model, cost);
  const [x, y] = nat ? T.placeIn(nat, box, place) : [0, 0];
  // The run it started, while it's made (FullView).
  const waiting = run?.status === 'gen';
  function down(e) {
    if (e.button !== 0 || !nat || busy || waiting) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, place };
  }
  function move(e) {
    const d = drag.current;
    if (!d) return;
    // Screen pixels to shares of the free space, snapping to the edges
    // and the middle.
    const k = box[0] / frame.current.getBoundingClientRect().width;
    const snap = (v) => [0, 0.5, 1].find((s) => Math.abs(v - s) < 0.03) ?? v;
    const share = (dp, free, from) =>
      free > 0.5
        ? snap(Math.min(1, Math.max(0, from + (dp * k) / free)))
        : from;
    setPlace([
      share(e.clientX - d.x, box[0] - nat[0], d.place[0]),
      share(e.clientY - d.y, box[1] - nat[1], d.place[1]),
    ]);
  }
  const up = () => (drag.current = null);
  async function generate() {
    if (empty || thin || busy || waiting || why) return;
    setBusy(true);
    try {
      const ok = await setup.onSubmit({
        prompt: T.outpaintPrompt(text),
        pad,
        model,
        settings,
        fit: true,
        original: false,
        asset,
        name: 'Outpaint',
        tool: 'outpaint',
        maxCents: cost,
      });
      if (!ok || followed(ok)) setBusy(false);
    } catch {
      setBusy(false);
    }
  }
  useKeys(active, onClose);
  // The frame it comes back as: the picture at its own size, in the new space.
  const kept = nat && pad ? keptFrame(nat[0], nat[1], pad) : null;
  const frameSize = kept ? `${kept.W} × ${kept.H}` : '';
  return (
    <ToolFrame
      asset={asset}
      label="Outpaint image"
      sub={empty ? 'Pick a shape or zoom out' : `Fill out to ${frameSize}`}
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      panel={
        <form
          className="lv-ed-compose lv-tool-panel"
          onSubmit={(e) => {
            e.preventDefault();
            generate();
          }}
        >
          <div className="lv-ed-row">
            <div className="seg lv-ed-shapes" role="group" aria-label="Shape">
              {T.OUT_SHAPES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={shape === s}
                  onClick={() => setShape(s)}
                >
                  {T.shapeLabel(s)}
                </button>
              ))}
            </div>
            <label
              className="lv-ed-zoom"
              data-tip="How much new space there is around it"
            >
              <span>Zoom out</span>
              <input
                type="range"
                min={1}
                max={2.5}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(+e.target.value)}
              />
              <output>{zoom.toFixed(2).replace(/0$/, '')}×</output>
            </label>
          </div>
          <label className="vh" htmlFor="outPrompt">
            What fills the new space
          </label>
          <textarea
            id="outPrompt"
            rows={1}
            value={text}
            placeholder="What should fill the new space? (optional)"
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = e.target.scrollHeight + 'px';
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                generate();
              }
            }}
          />
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {why ||
                (run?.status === 'failed'
                  ? run.error
                  : empty
                    ? 'Nothing to fill yet: pick another shape, or zoom out.'
                    : thin
                      ? 'That frame is too long and thin: pick a shape within 3:1.'
                      : `${frameSize}. Your picture stays exactly as it is: drag it to place it, and ${model.name} fills the rest.`)}
            </span>
            <RunChips
              models={models}
              model={model}
              onModel={setModel}
              picked={picked}
              onPick={setPicked}
              settings={settings}
              capabilities={setup.capabilities}
              keys={['res', 'quality', 'n']}
              heading="Fill with"
            />
            <GoButton
              busy={busy}
              waiting={waiting}
              disabled={empty || thin || !!why}
              cost={cost}
              least={setup.leastOf?.(model, settings)}
            />
          </div>
        </form>
      }
    >
      {failed ? (
        <p className="lv-ed-note">This image couldn’t be loaded.</p>
      ) : (
        !fitted && <span className="spin" aria-label="Loading the image" />
      )}
      <div
        className="lv-ed-canvas"
        hidden={!fitted}
        style={fitted ? { width: fitted[0], height: fitted[1] } : undefined}
      >
        <div
          ref={frame}
          className="lv-out-frame"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <Picture
            asset={asset}
            onSize={setNat}
            onFail={() => setFailed(true)}
            className="lv-out-pic"
            style={
              nat
                ? {
                    left: pct(x / box[0]),
                    top: pct(y / box[1]),
                    width: pct(nat[0] / box[0]),
                    height: pct(nat[1] / box[1]),
                  }
                : undefined
            }
          />
        </div>
      </div>
    </ToolFrame>
  );
}

/* ---------- Camera angle ---------- */

const clampTilt = (v) => Math.min(80, Math.max(-45, v));
const by5 = (v) => Math.round(v / 5) * 5;
const ZOOM_IDS = ['wide', 'same', 'close'];
const zoomWord = (zoom) =>
  zoom === 'wide' ? 'Further' : zoom === 'close' ? 'Closer' : 'Same';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const rad = (deg) => (deg * Math.PI) / 180;
const pts = (list) =>
  list.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
/** The outline round points `list` ([x, y]): one shape, not overlapping
    ones. */
function hull(list) {
  const p = list
    .map((q) => [q[0], q[1]])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (arr) => {
    const out = [];
    for (const q of arr) {
      while (
        out.length >= 2 &&
        cross(out[out.length - 2], out[out.length - 1], q) <= 0
      )
        out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.slice().reverse())];
}

/** View `target` ({ az, el, dist }), eased there over a moment as it
    changes, or at once while it's dragged (or motion is reduced); a turn
    goes the short way round. */
function useEased(target, live) {
  const [cur, setCur] = useState(target);
  const at = useRef(target);
  useEffect(() => {
    const reduce =
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (live || reduce) {
      at.current = target;
      setCur(target);
      return;
    }
    const from = at.current,
      t0 = performance.now();
    const turn = T.wrapTurn(target.az - from.az);
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 420),
        e = 1 - (1 - k) ** 3;
      const v = {
        az: from.az + turn * e,
        el: from.el + (target.el - from.el) * e,
        dist: from.dist + (target.dist - from.dist) * e,
      };
      at.current = k < 1 ? v : target;
      setCur(at.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target.az, target.el, target.dist, live]);
  return cur;
}

/** Number `to`, followed a moment behind as it changes (at once when
    motion is reduced). */
function useTrailing(to) {
  const [cur, setCur] = useState(to);
  const at = useRef(to);
  useEffect(() => {
    const reduce =
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      at.current = to;
      setCur(to);
      return;
    }
    let raf,
      last = performance.now();
    const step = (t) => {
      const k = 1 - Math.exp(-(t - last) / 160);
      last = t;
      at.current =
        Math.abs(to - at.current) < 0.02
          ? to
          : at.current + (to - at.current) * k;
      setCur(at.current);
      if (at.current !== to) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return cur;
}

/** A 3D path through scene points `list` (each [x, y, z]), on screen by
    `scr`, in two parts: its near half and its far half (behind the
    picture). */
function split(list, scr) {
  const out = { front: '', back: '' };
  let side = null;
  list.forEach((p, i) => {
    const [x, y, z] = scr(p);
    const s = z >= 0 ? 'front' : 'back';
    const at = `${x.toFixed(1)} ${y.toFixed(1)}`;
    if (s !== side) {
      // Each part starts where the last ended, so they meet.
      if (side && i) {
        const [px, py] = scr(list[i - 1]);
        out[s] += `M${px.toFixed(1)} ${py.toFixed(1)}L${at}`;
      } else out[s] += `M${at}`;
      side = s;
    } else out[s] += `L${at}`;
  });
  return out;
}

/** The camera on the stage: a body with its lens toward the picture
    (`angle`, degrees on screen), upright whichever way it looks. */
function CameraBody({ x, y, angle, k, side = 1, on, ghost, over }) {
  const flip = Math.abs(angle) > 90;
  return (
    <g
      className={
        'lv-cam-body' +
        (on ? ' on' : '') +
        (ghost ? ' lv-ghost' : '') +
        (over && !on ? ' lv-over' : '')
      }
      data-grab={ghost ? undefined : 'body'}
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)}) scale(${(k * side).toFixed(3)} ${(flip ? -k : k).toFixed(3)})`}
    >
      <circle className="lv-cam-hit" r="30" />
      <path
        className="lv-cam-lens"
        d="M14 -8.5 H21 L28 -13 V13 L21 8.5 H14 Z"
        fill="url(#lvCamBody)"
      />
      <rect
        className="lv-cam-box"
        x="-21"
        y="-14"
        width="36"
        height="28"
        rx="7"
        fill="url(#lvCamBody)"
      />
      <rect
        className="lv-cam-top"
        x="-16"
        y="-19"
        width="12"
        height="5"
        rx="2"
      />
      <circle className="lv-cam-ring2" cx="-3" cy="0" r="7.5" />
      <circle className="lv-cam-dot" cx="-3" cy="0" r="3.2" />
    </g>
  );
}

/** Camera angle's stage: the picture standing in a small 3D scene, facing
    us, and the camera that will take the new shot going round it on a
    ring on the floor and up and down an amber arc (Low, Eye level, High,
    Top-down). The picture stays nearly put as the camera goes round
    (Camera view shows it turned): the view swings just a little away
    from the camera's side, and rises a little as the camera rises. Drag the
    camera, its spot on the ring or its arc and it follows the pointer;
    drag anywhere else and it goes round and up; scroll for nearer or
    further. Lines show the part of the picture it takes in. The arrow
    keys move it too. */
/* Where the stage is seen from: in front of the picture, a little above,
   rising a little as the camera rises (so at Eye level and Low the camera
   is clear below the picture, and at Top-down clear above it). */
const viewPitch = (el) => 32 + 0.2 * el;
/* ...and swung a degree away from the camera's side as it goes round
   (most at Left and Right, none at Front and Back), just for life. */
const VIEW_SWING = 1;
const viewYaw = (az) => VIEW_SWING * Math.sin(rad(az));
const ARC_MARKS = T.HEIGHT_VIEWS.map(([name, deg]) => [deg, name]);
/** The stage's measures at `size` ([w, h]) for a picture `ratio` wide. */
function stageFit([sw, sh], ratio) {
  const R = Math.max(50, Math.min(sw * 0.35, sh * 0.47));
  const Hc = Math.min(R * 0.72, R / 1.75 / ratio);
  return {
    R,
    Hc,
    Wc: Hc * ratio,
    cx: sw * 0.46,
    cy: sh * 0.5,
    P: Math.max(sw, sh) * 1.7,
  };
}
function CameraStage({ asset, ratio, view, onView }) {
  const ref = useRef(null);
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const fit = () =>
      el.clientWidth && setSize([el.clientWidth, el.clientHeight]);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const drag = useRef(null);
  const [dragging, setDragging] = useState('');
  const target = { az: view.az, el: view.el, dist: T.CAM_DIST[view.zoom] || 1 };
  const v = useEased(target, !!dragging && dragging !== 'dist');
  // Seen from in front, the view swinging a little after the camera and
  // rising a little with it.
  const swing = useTrailing(viewYaw(v.az));
  const fit = size && stageFit(size, ratio);
  const seenFrom = { yaw: swing, pitch: viewPitch(v.el) };
  const facing = 1;
  const label = [
    T.camLabel(view.az),
    T.tiltLabel(view.el),
    view.zoom === 'same' ? null : zoomWord(view.zoom),
  ]
    .filter(Boolean)
    .join(' · ');
  const viewRef = useRef(view);
  viewRef.current = view;

  let scene = null,
    geo = null;
  if (fit) {
    const [sw, sh] = size;
    const { R, Hc, Wc, cx, cy, P } = fit;
    const scr = (p) => {
      const [x, y, z] = T.sceneToScreen(p, P, seenFrom);
      return [cx + x, cy + y, z];
    };
    const floorY = Hc / 2;
    const d = R * v.dist;
    const phi = rad(-v.az);
    // (The arc stops at the floor; lower than that, the camera sits on it.)
    const floorDeg =
      (-Math.asin(Math.min(1, (floorY - 32 * Math.min(1, R / 230)) / d)) *
        180) /
      Math.PI;
    const steps = (from, to, by) =>
      Array.from(
        { length: Math.round((to - from) / by) + 1 },
        (_, i) => from + i * by,
      );
    const line = (list) =>
      list
        .map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
        .join('');
    // The camera's track: the ring on the floor round the picture
    // (around) and the arc it rides up and down (height).
    const onRing = (t) => [d * Math.sin(rad(t)), floorY, d * Math.cos(rad(t))];
    const onArc = (deg, r = d) => [
      r * Math.cos(rad(deg)) * Math.sin(phi),
      -r * Math.sin(rad(deg)),
      r * Math.cos(rad(deg)) * Math.cos(phi),
    ];
    const ring = split(
      steps(-180, 180, 4).map((t) => onRing(t)),
      scr,
    );
    const arcDegs = [
      floorDeg,
      ...steps(Math.ceil(floorDeg / 2.5) * 2.5, 80, 2.5),
    ];
    const arc = split(
      arcDegs.map((deg) => onArc(deg)),
      scr,
    );
    const arcAt = arcDegs.map((deg) => scr(onArc(deg)));
    const nearArc = (q, r) =>
      arcAt.some((a) => Math.hypot(a[0] - q[0], a[1] - q[1]) < r);
    const marks = ARC_MARKS.map(([deg, name]) => {
      const at = Math.max(deg, floorDeg);
      const a = scr(onArc(at, d * 0.97)),
        b = scr(onArc(at, d * 1.05)),
        t = scr(onArc(at, d * 1.2)),
        far = scr(onArc(at, d * 1.36));
      return { deg, name, a, b, t, far, on: Math.abs(v.el - deg) < 2.5 };
    });
    // The compass on the camera's ring: ticks, and names just outside it.
    const ticks = steps(-180, 165, 15)
      .map((t) => {
        const size = t % 90 === 0 ? 0.06 : t % 45 === 0 ? 0.04 : 0.02;
        const a = onRing(t),
          b = onRing(t);
        const grow = (p, f) => [p[0] * f, p[1], p[2] * f];
        return {
          t,
          front: scr(a)[2] >= 0,
          a: scr(grow(a, 1 - size)),
          b: scr(grow(b, 1 + size)),
          mid: scr(a),
        };
      })
      .filter((t) => !nearArc(t.mid, 12));
    const fr = d * 1.12;
    const onFloor = (t, r = fr) => [
      r * Math.sin(rad(t)),
      floorY,
      r * Math.cos(rad(t)),
    ];
    const cam3 = T.camPos(v.el < floorDeg ? { ...v, el: floorDeg } : v, R);
    const cam = scr(cam3);
    // Its size: nearer is bigger, and a small stage has a smaller camera.
    const k =
      Math.max(0.8, Math.min(1.3, P / (P - cam[2]))) * Math.min(1, R / 230);
    const center = scr([0, 0, 0]);

    const ahead = cam3[2] * facing >= 0;
    const names = [
      [0, 'Front'],
      [90, 'Right'],
      [180, 'Back'],
      [-90, 'Left'],
    ].map(([t, name]) => {
      const rr = view.zoom === 'same' ? d : Math.max(d, R * T.CAM_DIST.same);
      const ring1 = [rr * Math.sin(rad(t)), floorY, rr * Math.cos(rad(t))];
      const out = (f) => [ring1[0] * f, ring1[1], ring1[2] * f];
      return {
        name,
        at: scr(out(1.16)),
        far: scr(out(1.32)),
        front: scr(ring1)[2] >= 0,
        on: T.turnApart(t, -v.az) < 23,
      };
    });
    // Straight down from the camera to its shadow on the floor, and out
    // from there to its place on the ring.
    const foot = scr([cam3[0], floorY, cam3[2]]),
      spot = scr(onRing(-v.az));
    const wasR = R * T.CAM_DIST.same;
    // Turned toward or away from us, it shows shorter.
    const toward =
      Math.hypot(center[0] - cam[0], center[1] - cam[1]) /
      (Math.hypot(center[0] - cam[0], center[1] - cam[1], center[2] - cam[2]) ||
        1);
    const veiled =
      !ahead &&
      Math.abs(cam[0] - cx) < Wc * 0.62 &&
      Math.abs(cam[1] - cy) < Hc * 0.6;
    // The part of the picture it takes in, on the picture's own plane.
    const fs = T.FRAME_SCALE[view.zoom] || 1;
    const quad = (s) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => scr([(i * Wc * s) / 2, (j * Hc * s) / 2, 0]));
    const frame = quad(fs),
      cardQuad = quad(1);
    const look =
      (Math.atan2(center[1] - cam[1], center[0] - cam[0]) * 180) / Math.PI;
    const stops = ZOOM_IDS.map((id) => ({
      id,
      at: scr(T.camPos({ az: v.az, el: v.el, dist: T.CAM_DIST[id] }, R)),
    }));
    // Names placed clear of the camera, its knob, the picture, the camera
    // view and each other: where they belong or a little further out, or
    // not at all. The height the camera's at goes first.
    const cr = 34 * k;
    // While it's dragged, its readout shows just above it.
    const readW = label.length * 3.3 + 10,
      read = [
        Math.max(readW + 10, Math.min(sw - readW - 10, cam[0])),
        Math.max(20, cam[1] - cr - 14),
      ];
    const xs = cardQuad.map((q) => q[0]),
      ys = cardQuad.map((q) => q[1]);
    const vw = sw <= 640 ? 120 : Math.min(240, Math.max(150, sw * 0.2)),
      vm = sw <= 640 ? 10 : 20;
    const taken = [
      ...arcAt
        .filter((_, i) => i % 2 === 0)
        .map((a) => [a[0] - 5, a[1] - 5, a[0] + 5, a[1] + 5]),
      ...steps(-180, 172, 8)
        .map((t) => scr(onRing(t)))
        .map((a) => [a[0] - 3, a[1] - 3, a[0] + 3, a[1] + 3]),
      [cam[0] - cr, cam[1] - cr, cam[0] + cr, cam[1] + cr],
      [spot[0] - 16, spot[1] - 14, spot[0] + 16, spot[1] + 14],
      [
        Math.min(...xs) - 4,
        Math.min(...ys) - 4,
        Math.max(...xs) + 4,
        Math.max(...ys) + 4,
      ],
      [
        sw - vm - vw - 8,
        0,
        sw,
        vm + vw / Math.min(1.6, Math.max(0.75, ratio)) + 80,
      ],
      ...(dragging
        ? [
            [
              read[0] - readW - 4,
              read[1] - 15,
              read[0] + readW + 4,
              read[1] + 15,
            ],
          ]
        : []),
    ];
    const fits = (p, text) => {
      const w = text.length * 3.4 + 6;
      const box = [p[0] - w, p[1] - 9, p[0] + w, p[1] + 9];
      if (box[0] < 12 || box[1] < 12 || box[2] > sw - 12 || box[3] > sh - 12)
        return false;
      return (
        !taken.some(
          (b) =>
            box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1],
        ) && (taken.push(box), true)
      );
    };
    // (The heights it isn't at stay by their marks, so they keep their
    // order up the arc and never pass for the camera's.)
    const place = (list, near, far, text) => {
      for (const item of list) {
        if (fits(item[near], item[text])) continue;
        if (far && fits(item[far], item[text])) item[near] = item[far];
        else item.hidden = true;
      }
    };
    place(
      marks.filter((m) => m.on),
      't',
      'far',
      'name',
    );
    // (Else level with the camera, on its far side from the picture.)
    for (const m of marks) {
      if (!m.on || !m.hidden) continue;
      const away = cam[0] >= center[0] ? 1 : -1,
        beside = [cam[0] + away * (cr + m.name.length * 3.4 + 10), cam[1]];
      if (fits(beside, m.name)) [m.t, m.hidden] = [beside, false];
    }
    place(names, 'at', 'far', 'name');
    place(
      marks.filter((m) => !m.on),
      't',
      null,
      'name',
    );
    const nameText = (front) =>
      names
        .filter((n) => n.front === front && !n.hidden)
        .map((n) => (
          <text
            key={n.name}
            className={'lv-cam-name' + (n.on ? ' on' : '')}
            x={n.at[0]}
            y={n.at[1]}
            dy="0.35em"
          >
            {n.name}
          </text>
        ));
    const card = { left: cx - Wc / 2, top: cy - Hc / 2, width: Wc, height: Hc };
    geo = {
      stops,
      center,
      read,
      cam,
      camAt: (az, el) =>
        scr(T.camPos({ az, el: Math.max(el, floorDeg), dist: v.dist }, R)),
      ringAt: (az) => scr(onRing(-az)),
    };
    // (Its fill fades over the picture; its edges run on to the frame.)
    const cone = (
      <g className={'lv-cam-cone' + (view.zoom === 'wide' ? ' wide' : '')}>
        <g mask="url(#lvCamVeil)">
          {frame.map((p, i) => (
            <polygon key={i} points={pts([cam, p, frame[(i + 1) % 4]])} />
          ))}
        </g>
        {frame.map((p, i) => (
          <line key={'l' + i} x1={cam[0]} y1={cam[1]} x2={p[0]} y2={p[1]} />
        ))}
        <polygon className="lv-cam-frame" points={pts(frame)} />
      </g>
    );
    // Over the picture, the camera lets it show through.
    const inside = (p, q) => {
      let hit = false;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++)
        if (
          q[i][1] > p[1] !== q[j][1] > p[1] &&
          p[0] <
            ((q[j][0] - q[i][0]) * (p[1] - q[i][1])) / (q[j][1] - q[i][1]) +
              q[i][0]
        )
          hit = !hit;
      return hit;
    };
    const overPicture = ahead && inside(cam, cardQuad);
    const body = (
      <CameraBody
        x={cam[0]}
        y={cam[1]}
        angle={look}
        k={k}
        side={Math.max(0.45, toward)}
        on={dragging === 'cam'}
        over={overPicture}
      />
    );
    const track = (front) => (
      <g
        className={front ? undefined : 'lv-cam-behind'}
        mask={front ? 'url(#lvCamVeil)' : undefined}
      >
        <path className="lv-cam-ring" d={front ? ring.front : ring.back} />
        {ticks
          .filter((t) => t.front === front)
          .map((t) => (
            <line
              key={t.t}
              className={'lv-cam-tick' + (t.t % 90 === 0 ? ' big' : '')}
              x1={t.a[0]}
              y1={t.a[1]}
              x2={t.b[0]}
              y2={t.b[1]}
            />
          ))}
        <path
          className="lv-cam-grab"
          data-grab="az"
          d={front ? ring.front : ring.back}
        />
        <path
          className="lv-cam-arc-halo"
          d={front ? arc.front : arc.back}
          mask="url(#lvCamOff)"
        />
        <path className="lv-cam-arc" d={front ? arc.front : arc.back} />
        <path
          className="lv-cam-grab"
          data-grab="el"
          d={front ? arc.front : arc.back}
        />
        {ahead === front && (
          <g className={'lv-cam-spot' + (v.el > 5 ? ' up' : '')} data-grab="az">
            <circle
              className="lv-cam-halo"
              cx={spot[0]}
              cy={spot[1]}
              r={9 * Math.max(0.8, k)}
            />
            <circle cx={spot[0]} cy={spot[1]} r={5 * Math.max(0.8, k)} />
          </g>
        )}
      </g>
    );
    scene = (
      <>
        <svg className="lv-cam-svg" width={sw} height={sh} aria-hidden="true">
          <defs>
            <radialGradient id="lvCamFloor">
              <stop offset="0" stopColor="currentColor" stopOpacity="0.12" />
              <stop offset="0.75" stopColor="currentColor" stopOpacity="0.05" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="lvCamShadow">
              <stop offset="0" stopColor="#000" stopOpacity="0.5" />
              <stop offset="1" stopColor="#000" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="lvCamBody" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0"
                stopColor="color-mix(in srgb, var(--accent) 62%, #fff)"
              />
              <stop offset="1" stopColor="var(--accent)" />
            </linearGradient>
            {/* Lines over the picture are faint there. */}
            <mask
              id="lvCamVeil"
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={sw}
              height={sh}
            >
              <rect width={sw} height={sh} fill="#fff" />
              <polygon points={pts(cardQuad)} fill="#4d4d4d" />
            </mask>
            <mask
              id="lvCamOff"
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={sw}
              height={sh}
            >
              <rect width={sw} height={sh} fill="#fff" />
              <polygon points={pts(cardQuad)} fill="#000" />
            </mask>
          </defs>
          <path
            className="lv-cam-floor"
            d={
              line(steps(-180, 180, 6).map((t) => scr(onFloor(t, fr * 1.08)))) +
              'Z'
            }
            fill="url(#lvCamFloor)"
          />
          <path
            className="lv-cam-contact"
            d={
              line(
                steps(-180, 180, 10).map((t) =>
                  scr([
                    Math.sin(rad(t)) * Wc * 0.62,
                    floorY,
                    Math.cos(rad(t)) * Wc * 0.3,
                  ]),
                ),
              ) + 'Z'
            }
            fill="url(#lvCamShadow)"
          />
          {view.zoom !== 'same' && (
            <path
              className="lv-cam-was"
              d={
                line(
                  steps(-180, 180, 4).map((t) =>
                    scr([
                      wasR * Math.sin(rad(t)),
                      floorY,
                      wasR * Math.cos(rad(t)),
                    ]),
                  ),
                ) + 'Z'
              }
            />
          )}
          {v.el > 5 && d * Math.cos(rad(v.el)) > Wc * 0.6 && (
            <>
              <ellipse
                className="lv-cam-shadow"
                cx={foot[0]}
                cy={foot[1]}
                rx={6 * k}
                ry={2.4 * k}
              />
              <line
                className="lv-cam-drop"
                x1={cam[0]}
                y1={cam[1]}
                x2={foot[0]}
                y2={foot[1]}
              />
            </>
          )}
          {nameText(false)}
          {track(false)}
          {!ahead && (
            <>
              {cone}
              {body}
            </>
          )}
        </svg>
        <div
          className="lv-cam-3d"
          style={{
            perspective: `${P}px`,
            perspectiveOrigin: `${cx}px ${cy}px`,
          }}
        >
          <div
            className={'lv-cam-card' + (veiled ? ' lv-veiled' : '')}
            style={{
              ...card,
              transform: `rotateX(${(-seenFrom.pitch).toFixed(2)}deg) rotateY(${(-seenFrom.yaw).toFixed(2)}deg)`,
            }}
          >
            <img
              className="lv-cam-face"
              src={asset.url}
              alt=""
              draggable="false"
            />
            {/* Its back, which the model will make up. */}
            <span className="lv-cam-backface">
              <img src={asset.url} alt="" draggable="false" />
            </span>
          </div>
        </div>
        <svg className="lv-cam-svg" width={sw} height={sh} aria-hidden="true">
          {track(true)}
          {marks.map((m) => (
            <g key={m.deg} className={'lv-cam-mark' + (m.on ? ' on' : '')}>
              <line x1={m.a[0]} y1={m.a[1]} x2={m.b[0]} y2={m.b[1]} />
              {!m.hidden && (
                <text x={m.t[0]} y={m.t[1]} dy="0.35em">
                  {m.name}
                </text>
              )}
            </g>
          ))}
          {ahead ? (
            <>
              {cone}
              {body}
            </>
          ) : (
            // Behind the picture: its outline seen through it.
            <CameraBody
              x={cam[0]}
              y={cam[1]}
              angle={look}
              k={k}
              side={Math.max(0.45, toward)}
              ghost
            />
          )}
          {nameText(true)}
          {dragging && (
            <g
              className="lv-cam-read"
              transform={`translate(${geo.read[0].toFixed(1)} ${geo.read[1].toFixed(1)})`}
            >
              <rect
                x={-(label.length * 3.3 + 10)}
                y="-11"
                width={label.length * 6.6 + 20}
                height="22"
                rx="11"
              />
              <text dy="0.35em">{label}</text>
            </g>
          )}
        </svg>
      </>
    );
  }

  // Scrolling steps nearer or further.
  const wheel = useRef(0);
  useEffect(() => {
    const el = ref.current;
    const on = (e) => {
      e.preventDefault();
      wheel.current += e.deltaY;
      if (Math.abs(wheel.current) < 60) return;
      const cur = viewRef.current;
      const i = ZOOM_IDS.indexOf(cur.zoom) + (wheel.current < 0 ? 1 : -1);
      wheel.current = 0;
      if (i >= 0 && i < ZOOM_IDS.length) onView({ ...cur, zoom: ZOOM_IDS[i] });
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);
  function moveTo(e) {
    const g = drag.current;
    if (!g || !geo) return;
    const r = ref.current.getBoundingClientRect();
    const pt = [e.clientX - r.left, e.clientY - r.top];
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    let next;
    if (g.mode === 'dist') {
      // Along the camera's line: the stop nearest where the pointer falls
      // on it.
      const u = [
        geo.stops[0].at[0] - geo.center[0],
        geo.stops[0].at[1] - geo.center[1],
      ];
      const ul = Math.hypot(...u) || 1;
      const along =
        ((pt[0] - geo.center[0]) * u[0] + (pt[1] - geo.center[1]) * u[1]) / ul;
      const off = (s) =>
        Math.abs(
          Math.hypot(s.at[0] - geo.center[0], s.at[1] - geo.center[1]) - along,
        );
      next = { zoom: geo.stops.reduce((b, s) => (off(s) < off(b) ? s : b)).id };
    } else if (g.held) {
      // Held: the camera (or its spot on the ring, or its place on the
      // arc) goes where the pointer is, the nearest way from where it was.
      const want =
        g.mode === 'body' ? [pt[0] - g.off[0], pt[1] - g.off[1]] : pt;
      const azs =
        g.mode === 'el'
          ? [view.az]
          : Array.from({ length: 72 }, (_, i) => -175 + i * 5);
      const els =
        g.mode === 'az'
          ? [view.el]
          : Array.from({ length: 26 }, (_, i) => -45 + i * 5);
      let best = null;
      for (const az of azs)
        for (const el of els) {
          const at = g.mode === 'az' ? geo.ringAt(az) : geo.camAt(az, el);
          const cost =
            Math.hypot(at[0] - want[0], at[1] - want[1]) +
            0.15 * (T.turnApart(az, view.az) + Math.abs(el - view.el));
          if (!best || cost < best.cost) best = { az, el, cost };
        }
      next = { az: T.wrapTurn(best.az), el: best.el };
    } else {
      // Anywhere else: right takes the camera round to the right, up takes
      // it up.
      next = {
        az: T.wrapTurn(by5(g.from.az - dx * 0.4)),
        el: clampTilt(by5(g.from.el - dy * 0.35)),
      };
    }
    if (Object.entries(next).some(([key, val]) => view[key] !== val))
      onView({ ...view, ...next });
  }
  return (
    <div
      ref={ref}
      className={'lv-cam-scene' + (dragging ? ' lv-dragging' : '')}
      data-drag={dragging || undefined}
      tabIndex={0}
      role="group"
      aria-label={`Camera: ${label}. Drag the camera round the picture and up or down, scroll to go nearer or further, or use the arrow keys.`}
      onPointerDown={(e) => {
        if (e.button !== 0 || !geo || e.target.closest('.lv-cam-view')) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        const mode = e.target.closest('[data-grab]')?.dataset.grab || 'cam';
        const r = ref.current.getBoundingClientRect();
        drag.current = {
          mode,
          x: e.clientX,
          y: e.clientY,
          from: view,
          held: mode === 'body' || mode === 'az' || mode === 'el',
          off: [
            e.clientX - r.left - geo.cam[0],
            e.clientY - r.top - geo.cam[1],
          ],
        };
        setDragging(mode);
        if (mode === 'dist') moveTo(e);
      }}
      onPointerMove={moveTo}
      onPointerUp={() => {
        drag.current = null;
        setDragging('');
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDragging('');
      }}
      onKeyDown={(e) => {
        const by = {
          ArrowLeft: [15, 0],
          ArrowRight: [-15, 0],
          ArrowUp: [0, 15],
          ArrowDown: [0, -15],
        }[e.key];
        if (!by) return;
        e.preventDefault();
        onView({
          ...view,
          az: T.wrapTurn(view.az + by[0]),
          el: clampTilt(view.el + by[1]),
        });
      }}
    >
      {scene}
      {size && (
        <CameraView asset={asset} ratio={ratio} v={v} zoom={view.zoom} />
      )}
    </div>
  );
}

/** What the camera sees: the picture turned as the new shot will be; from
    behind, its back, which the model will make up. */
function CameraView({ asset, ratio, v, zoom }) {
  const az = T.wrapTurn(Math.round(v.az));
  const back = Math.abs(az) > 90;
  const side = !back && Math.abs(az) >= 60;
  return (
    <figure className="lv-cam-view">
      <figcaption>
        <Icon name="camera" />
        Camera view
      </figcaption>
      <div
        className="lv-cam-view-in"
        style={{ aspectRatio: Math.min(1.6, Math.max(0.75, ratio)) }}
      >
        <div
          className={'lv-cam-view-card' + (back ? ' lv-back' : '')}
          style={{
            aspectRatio: ratio,
            transform: `scale(0.8) rotateX(${-T.tiltShown(v.el)}deg) rotateY(${T.turnShown(az)}deg)`,
            '--crop': (T.FRAME_SCALE.same / (T.FRAME_SCALE[zoom] || 1)).toFixed(
              3,
            ),
          }}
        >
          <img src={asset.url} alt="" draggable="false" />
        </div>
      </div>
      {(back || side) && (
        <p className="lv-cam-note">
          <Icon name="spark" />
          {back
            ? 'Its back is unseen: the model invents it'
            : 'The model invents the side it can’t see'}
        </p>
      )}
    </figure>
  );
}

/* The tiles' pictures: the stage in small, the picture standing in it and
   the camera looking at it: round its ring seen from in front and a little
   above (Around: Front at the bottom, Back at the top, behind the
   picture), up and down its arc seen from the side (Height), and nearer
   or further with how much it takes in (Distance). */
const MINI_AROUND = { yaw: 0, pitch: 46 };
// How much of the picture's height each distance takes in, and how far
// the lens is from the picture.
const MINI_DIST = { wide: [1.4, 25], same: [1, 12], close: [0.6, 4] };
let miniId = 0;
const fx = (n) => n.toFixed(1);
/** The small camera at `at`, looking at `toward`, `scale` big. */
function MiniCamera({ at, toward, scale = 1, ghost = false }) {
  const look =
    (Math.atan2(toward[1] - at[1], toward[0] - at[0]) * 180) / Math.PI;
  const flip = Math.abs(look) > 90 ? -1 : 1;
  return (
    <g
      className={'lv-mi-cam' + (ghost ? ' ghost' : '')}
      transform={`translate(${fx(at[0])} ${fx(at[1])}) rotate(${fx(look)}) scale(${scale.toFixed(2)} ${(scale * flip).toFixed(2)})`}
    >
      <path d="M3.6 -2.2 L7.6 -3.8 L7.6 3.8 L3.6 2.2 Z" />
      <rect x="-4.4" y="-3.9" width="8.4" height="7.8" rx="1.9" />
      {!ghost && <circle className="lv-mi-lens" cx="-0.6" cy="0" r="1.5" />}
    </g>
  );
}
/** Where the lens of a camera at `at` looking at `toward` is. */
const lensOf = (at, toward, scale = 1) => {
  const l = Math.hypot(toward[0] - at[0], toward[1] - at[1]) || 1;
  return [
    at[0] + ((toward[0] - at[0]) / l) * 7.6 * scale,
    at[1] + ((toward[1] - at[1]) / l) * 7.6 * scale,
  ];
};
function MiniScene({ asset, ratio, az = 0, el = 0, zoom = 'same', track }) {
  const [id] = useState(() => 'lvMini' + ++miniId);
  const Wc0 = (h) => Math.max(7, Math.min(13, h * Math.min(ratio, 0.75)));
  // The picture: drawn in `quad` (its corners from top left, clockwise),
  // its image laid over the box from `tl`, `tr` and `bl`.
  const picture = (quad, w, h, back) => {
    const [tl, tr, , bl] = quad;
    const matrix = [
      (tr[0] - tl[0]) / w,
      (tr[1] - tl[1]) / w,
      (bl[0] - tl[0]) / h,
      (bl[1] - tl[1]) / h,
      tl[0],
      tl[1],
    ]
      .map((n) => n.toFixed(3))
      .join(' ');
    return (
      <>
        <defs>
          <clipPath id={id}>
            <polygon points={pts(quad)} />
          </clipPath>
        </defs>
        <polygon
          className={'lv-mi-card' + (back ? ' lv-back' : '')}
          points={pts(quad)}
        />
        <g clipPath={`url(#${id})`}>
          {back ? (
            <path
              className="lv-mi-hatch"
              transform={`matrix(${matrix})`}
              d={Array.from(
                { length: 4 },
                (_, i) =>
                  `M${-h + 2 + i * 5.5} ${h} L${-h + 2 + i * 5.5 + h} 0`,
              ).join('')}
            />
          ) : (
            <image
              href={asset.url}
              width={w}
              height={h}
              preserveAspectRatio="xMidYMid slice"
              transform={`matrix(${matrix})`}
            />
          )}
        </g>
        <polygon className="lv-mi-edge" points={pts(quad)} />
      </>
    );
  };
  const cone = (lens, frame, outline = false) => (
    <g className={'lv-mi-view' + (outline ? ' outline' : '')}>
      <polygon points={pts(hull([lens, ...frame]))} />
    </g>
  );

  if (track === 'az') {
    const [cx, cy, r] = [28, 22.5, 18.5],
      P = 400;
    const pr = (p) => {
      const [x, y, z] = T.sceneToScreen(p, P, MINI_AROUND);
      return [cx + x, cy + y, z];
    };
    const Hc = 14,
      Wc = Wc0(Hc);
    const quad = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([i, j]) => pr([(i * Wc) / 2, (j * Hc) / 2, 0]));
    const ring = split(
      Array.from({ length: 46 }, (_, i) => -180 + i * 8).map((t) => [
        r * Math.sin(rad(t)),
        0,
        r * Math.cos(rad(t)),
      ]),
      pr,
    );
    const cam3 = T.camPos({ az, el: 0, dist: 1 }, r),
      mid = pr([0, 0, 0]);
    let cam = pr(cam3);
    // (Clear of the picture: Front just below it, Back just above.)
    const box = [
      Math.min(...quad.map((q) => q[0])),
      Math.min(...quad.map((q) => q[1])),
      Math.max(...quad.map((q) => q[0])),
      Math.max(...quad.map((q) => q[1])),
    ];
    const out = [cam[0] - mid[0], cam[1] - mid[1]],
      ol = Math.hypot(...out) || 1;
    const behind = cam3[2] < 0;
    for (let i = 0; i < 12; i++) {
      const tip = lensOf(cam, mid);
      if (
        !(
          tip[0] > box[0] - 1.5 &&
          tip[0] < box[2] + 1.5 &&
          tip[1] > box[1] - 1.5 &&
          tip[1] < box[3] + 1.5
        )
      )
        break;
      cam = [cam[0] + out[0] / ol, cam[1] + out[1] / ol];
    }
    const lens = lensOf(cam, mid);
    // (Behind the picture, its cone runs to the picture's back.)
    const camera = (
      <>
        {cone(lens, behind ? [quad[0], quad[1]] : quad)}
        <MiniCamera at={cam} toward={mid} />
      </>
    );
    // (Where Front is, on every ring.)
    const fr = pr([0, 0, r]);
    return (
      <svg className="lv-cam-icon" viewBox="0 0 56 46" aria-hidden="true">
        <path className="lv-mi-track az back" d={ring.back} />
        {behind && camera}
        {picture(quad, Wc, Hc, Math.abs(az) > 90)}
        <path className="lv-mi-track az" d={ring.front} />
        <line
          className="lv-mi-front"
          x1={fx(fr[0])}
          x2={fx(fr[0])}
          y1={fx(fr[1] - 2)}
          y2={fx(fr[1] + 2)}
        />
        {!behind && camera}
      </svg>
    );
  }

  // Height and Distance are seen from the side: the picture turned a
  // little away, the camera to its left.
  const side = (cx, cy, Hc) => {
    const w = Wc0(Hc) * 0.8,
      far = 0.88;
    return [
      [cx - w / 2, cy - Hc / 2],
      [cx + w / 2, cy - (Hc / 2) * far],
      [cx + w / 2, cy + (Hc / 2) * far],
      [cx - w / 2, cy + Hc / 2],
    ];
  };
  const scaled = (quad, s) => {
    const c = quad.reduce((a, q) => [a[0] + q[0] / 4, a[1] + q[1] / 4], [0, 0]);
    return quad.map((q) => [
      c[0] + (q[0] - c[0]) * s,
      c[1] + (q[1] - c[1]) * s,
    ]);
  };

  if (track === 'el') {
    const [cx, cy, Hc, r] = [34, 26.5, 21, 19];
    const ground = cy + Hc / 2;
    const quad = side(cx, cy, Hc),
      mid = [cx, cy];
    // (Low sits on the ground, looking up; Top-down right over the
    // picture.)
    const low = (-Math.asin((ground - 4.5 - cy) / r) * 180) / Math.PI;
    const shown = el < 0 ? low : el >= 70 ? 90 : el > 0 ? Math.max(el, 56) : 0;
    const at = (e) => [cx - r * Math.cos(rad(e)), cy - r * Math.sin(rad(e))];
    const arc = (from, to) =>
      Array.from(
        { length: Math.max(2, Math.round((to - from) / 3) + 1) },
        (_, i) =>
          at(
            from + ((to - from) * i) / Math.max(1, Math.round((to - from) / 3)),
          ),
      )
        .map((p, i) => `${i ? 'L' : 'M'}${fx(p[0])} ${fx(p[1])}`)
        .join('');
    const cam = at(shown),
      lens = lensOf(cam, mid);
    return (
      <svg className="lv-cam-icon" viewBox="0 0 56 46" aria-hidden="true">
        <line
          className="lv-mi-ground"
          x1="5"
          x2="52"
          y1={fx(ground)}
          y2={fx(ground)}
        />
        <path className="lv-mi-track el faint" d={arc(low, 90)} />
        <path
          className="lv-mi-track el lit"
          d={arc(Math.max(low, shown - 14), Math.min(90, shown + 14))}
        />
        {picture(quad, Wc0(Hc), Hc, false)}
        {/* (Top-down sees the picture's top edge.) */}
        {shown >= 90 ? (
          <>
            {cone(lens, [quad[0], quad[1]])}
            <line
              className="lv-mi-hit"
              x1={fx(quad[0][0])}
              y1={fx(quad[0][1])}
              x2={fx(quad[1][0])}
              y2={fx(quad[1][1])}
            />
          </>
        ) : (
          cone(lens, scaled(quad, 0.6))
        )}
        <MiniCamera at={cam} toward={mid} />
      </svg>
    );
  }

  // Distance: the picture the same size; the camera nearer or further,
  // and the frame it takes in. A ghost camera marks where Same is.
  const [cx, cy, Hc] = [46, 23, 17];
  const quad = side(cx, cy, Hc),
    mid = [cx, cy];
  const [s, gap] = MINI_DIST[zoom] || MINI_DIST.same;
  const camAt = (g) => [quad[0][0] - g - 7.6, cy];
  const cam = camAt(gap),
    lens = lensOf(cam, mid),
    frame = scaled(quad, s);
  const was = camAt(MINI_DIST.same[1]),
    ay = cy + Hc / 2 + 5.5,
    dir = Math.sign(cam[0] - was[0]);
  return (
    <svg className="lv-cam-icon" viewBox="0 0 56 46" aria-hidden="true">
      <line
        className="lv-mi-ground"
        x1="5"
        x2="52"
        y1={fx(cy + Hc / 2)}
        y2={fx(cy + Hc / 2)}
      />
      {picture(quad, Wc0(Hc), Hc, false)}
      {cone(lens, frame, zoom === 'wide')}
      {zoom !== 'same' && (
        <polygon className="lv-mi-frame" points={pts(frame)} />
      )}
      {zoom !== 'same' && (
        <path
          className="lv-mi-move"
          d={`M${fx(was[0])} ${fx(ay)} H${fx(cam[0] - dir * 2)} m${-dir * 2.5} -2.2 l${dir * 2.5} 2.2 l${-dir * 2.5} 2.2`}
        />
      )}
      <MiniCamera at={cam} toward={mid} />
    </svg>
  );
}
/** A view around the subject as a tile: the camera there on its ring. */
function AroundTile({ asset, ratio, label, az, on, near, onPick }) {
  return (
    <button
      type="button"
      className={'lv-cam-tile' + (near ? ' near' : '')}
      aria-pressed={on}
      onClick={onPick}
    >
      <MiniScene asset={asset} ratio={ratio} az={az} track="az" />
      <span className="lv-cam-label">{label}</span>
    </button>
  );
}
/** A height as a tile: the camera there on its arc, in front. */
function HeightTile({ asset, ratio, label, el, on, near, onPick }) {
  return (
    <button
      type="button"
      className={'lv-cam-tile' + (near ? ' near' : '')}
      aria-pressed={on}
      onClick={onPick}
    >
      <MiniScene asset={asset} ratio={ratio} el={el} track="el" />
      <span className="lv-cam-label">{label}</span>
    </button>
  );
}
/** A distance as a tile: the camera nearer or further, and the part of
    the picture it takes in. */
function DistTile({ asset, ratio, id, label, on, onPick }) {
  return (
    <button
      type="button"
      className="lv-cam-tile"
      aria-pressed={on}
      onClick={onPick}
    >
      <MiniScene asset={asset} ratio={ratio} zoom={id} track="dist" />
      <span className="lv-cam-label">{label}</span>
    </button>
  );
}

export function AngleTool({
  asset,
  setup,
  active,
  rail,
  tabs,
  onClose,
  run = null,
}) {
  const stage = useRef();
  const [nat, setNat] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    loadImage(asset.url)
      .then((img) => on && setNat([img.naturalWidth, img.naturalHeight]))
      .catch(() => on && setFailed(true));
    return () => {
      on = false;
    };
  }, [asset.url]);
  const [view, setView] = useState({ az: 0, el: 0, zoom: 'same' });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // Seedream 5.0 Pro really moves the camera; the other image models hand
  // back the picture as it was. Another model picked here stays here.
  const angleModel = setup.models.find(
    (m) => m.id === ANGLE_MODEL && !unavailable(m, setup.capabilities),
  );
  const [model, setModel] = useModel(
    setup.models,
    angleModel || setup.initialModel,
    false,
  );
  const [picked, setPicked] = useState({ ar: 'original' });
  const near = nat && model.ar ? nearestRatio(model.ar, nat[0], nat[1]) : null;
  const original = picked.ar === 'original';
  const settings = settingsFor(model, {
    ...picked,
    ar: original ? near || undefined : picked.ar,
  });
  const cost = setup.costOf(model, settings);
  const why = setup.whyNot(model, cost);
  const same = T.sameView(view) && !text.trim();
  const shrink = original
    ? T.shrinkWords(
        T.editShrinks(nat, {
          res: settings.res,
          openai: model.provider === 'openai',
        }),
      )
    : '';
  // The run it started, while it's made (FullView).
  const waiting = run?.status === 'gen';
  async function generate() {
    if (same || busy || waiting || why) return;
    setBusy(true);
    try {
      const ok = await setup.onSubmit({
        prompt: T.anglePrompt(view, text),
        model,
        settings,
        fit: model.provider === 'openai' ? original : undefined,
        original,
        asset,
        name: 'New angle',
        tool: 'angle',
        maxCents: cost,
      });
      if (!ok || followed(ok)) setBusy(false);
    } catch {
      setBusy(false);
    }
  }
  useKeys(active, onClose);
  const { az, el, zoom } = view;
  const set = (patch) => setView((v) => ({ ...v, ...patch }));
  const ratio = nat ? nat[0] / nat[1] : 1;
  const seen = T.viewName(-az, el);
  const hint =
    why ||
    (run?.status === 'failed'
      ? run.error
      : shrink && same
        ? `Drag the camera round the picture, or pick a view. ${shrink}`
        : same
          ? 'Drag the camera round the picture, or pick a view.'
          : `${el >= 70 ? `Straight down from overhead${az === 0 ? '' : Math.abs(az) >= 180 ? ', from behind' : `, turned to the ${-az > 0 ? 'right' : 'left'}${Math.abs(az) > 90 ? ' and behind' : ''}`}` : `${cap(seen.around.replace(/^the (left|right) side, in profile$/, 'from the $1, in profile'))}, ${seen.height}`}${zoom === 'wide' ? ', from further away' : zoom === 'close' ? ', closer' : ''}.`);
  return (
    <ToolFrame
      asset={asset}
      label="Change camera angle"
      sub="Camera angle"
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      panel={
        <form
          className="lv-ed-compose lv-tool-panel lv-cam-panel"
          onSubmit={(e) => {
            e.preventDefault();
            generate();
          }}
        >
          <div className="lv-cam-pick">
            <div className="lv-cam-group" role="group" aria-label="Around">
              <span className="lv-cam-h">
                Around
                <output className="az">
                  {T.AROUND_VIEWS.find((p) => p[1] === az)?.[0] ||
                    T.camLabel(az)}
                </output>
              </span>
              <div className="lv-cam-tiles">
                {T.AROUND_VIEWS.map(([label, a]) => (
                  <AroundTile
                    key={label}
                    asset={asset}
                    ratio={ratio}
                    label={label}
                    az={a}
                    on={az === a}
                    near={az !== a && T.turnApart(az, a) <= 15}
                    onPick={() => set({ az: a })}
                  />
                ))}
              </div>
            </div>
            <div className="lv-cam-group" role="group" aria-label="Height">
              <span className="lv-cam-h">
                Height
                <output className="el">
                  {T.HEIGHT_VIEWS.find((p) => p[1] === el)?.[0] ||
                    T.tiltLabel(el)}
                </output>
              </span>
              <div className="lv-cam-tiles">
                {T.HEIGHT_VIEWS.map(([label, e]) => (
                  <HeightTile
                    key={label}
                    asset={asset}
                    ratio={ratio}
                    label={label}
                    el={e}
                    on={el === e}
                    near={el !== e && Math.abs(el - e) <= 15}
                    onPick={() => set({ el: e })}
                  />
                ))}
              </div>
            </div>
            <div className="lv-cam-group" role="group" aria-label="Distance">
              <span className="lv-cam-h">
                Distance<output>{zoomWord(zoom)}</output>
              </span>
              <div className="lv-cam-tiles">
                {T.ZOOMS.map(([id, label]) => (
                  <DistTile
                    key={id}
                    asset={asset}
                    ratio={ratio}
                    id={id}
                    label={label}
                    on={zoom === id}
                    onPick={() => set({ zoom: id })}
                  />
                ))}
              </div>
            </div>
          </div>
          <label className="vh" htmlFor="anglePrompt">
            Anything else to change
          </label>
          <textarea
            id="anglePrompt"
            className="lv-cam-ask"
            rows={1}
            value={text}
            placeholder="Anything else to change (optional)"
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = e.target.scrollHeight + 'px';
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                generate();
              }
            }}
          />
          <div className="lv-ed-row lv-cam-foot">
            {/* One line, however long: the panel never changes height. */}
            <span
              className="lv-ed-hint lv-cam-hint"
              data-tip={hint.length > 60 ? hint : undefined}
            >
              {hint}
            </span>
            {!T.sameView(view) && (
              <button
                type="button"
                className="btn btn-sm btn-plain"
                onClick={() => setView({ az: 0, el: 0, zoom: 'same' })}
                data-tip="Back to the picture as it is"
              >
                Reset
              </button>
            )}
            <RunChips
              models={setup.models}
              model={model}
              onModel={setModel}
              picked={picked}
              onPick={setPicked}
              settings={settings}
              near={near}
              capabilities={setup.capabilities}
              keys={['ar', 'res', 'quality', 'n']}
            />
            <GoButton
              busy={busy}
              waiting={waiting}
              disabled={same || !!why}
              cost={cost}
              least={setup.leastOf?.(model, settings)}
            />
          </div>
        </form>
      }
    >
      {failed ? (
        <p className="lv-ed-note">This image couldn’t be loaded.</p>
      ) : nat ? (
        <CameraStage asset={asset} ratio={ratio} view={view} onView={setView} />
      ) : (
        <span className="spin" aria-label="Loading the image" />
      )}
    </ToolFrame>
  );
}

/** Each tool's screen, by id (Inpaint is ImageEditor's own, Layers is
    LayerEditor.jsx). */
export const TOOL_VIEWS = {
  outpaint: OutpaintTool,
  crop: CropTool,
  effects: EffectsTool,
  angle: AngleTool,
  relight: RelightTool,
  text: TextTool,
  grid: GridTool,
};
