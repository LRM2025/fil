import { useEffect, useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import { holdLive, setHeldPicture } from './liveBudget.js';
import { isLottieAsset, lottieFacts } from './lottieFile.js';
import { isRiveAsset, rivePlaying } from './riveFile.js';
import { isPageAsset } from './pageThumbs.js';
import { drivePicture } from './drive.js';
import { readOf as readLottieOf } from './LottieView.jsx';
import {
  BACKS,
  BLUR_MAX,
  CORNERS,
  DEVICES,
  DROP,
  DROP_MOST,
  HOLDS,
  INSET_MAX,
  LOOK,
  MOST_SECONDS,
  MOTION_SHAPES,
  PADDING_MAX,
  PAGE_SHAPES,
  PAUSES,
  PLAYS,
  RATES,
  RIVE_LENGTHS,
  SHORTS,
  SPACINGS,
  SPEEDS,
  SPEED_MAX,
  SPEED_MIN,
  bytesFor,
  clock,
  deviceLayout,
  dropOf,
  familiesOf,
  frameSize,
  marginOf,
  ratioOf,
  videoName,
  FORMATS,
  GIF_RATES,
  GIF_SHORTS,
  LENGTHS,
  TOUR_MOST,
  WINDOW_BACK,
  WIN_ZOOM,
  DIM,
  dimOf,
  tourFit,
  tourPlan,
  winOf,
} from './motionVideo.js';
import { pageFor } from './previewLinks.js';
import { FINISHES } from './deviceDrawings.js';
import {
  GRADIENTS,
  GRADIENT_WALLPAPERS,
  presetCss,
  presetOf,
} from './wallpapers.js';
import './motionExport.css';

/* Export video, in a file's full view (ImageEditor.jsx FullView): a Lottie
   or Rive animation, or a page, made into a video in the browser
   (motionExport.js), at the resolution, shape and frames a second picked,
   to download, to keep on the canvas beside its node, or to open in the
   video editor. A page is recorded as it's scrolled, at the speed picked,
   from its top to its bottom or stopping at each section, holding still a
   moment at its top and its bottom, in a frame (a browser, a laptop, a
   phone, a tablet, a desktop display, or a desktop and a phone side by
   side) on a background (a wallpaper, a gradient, a colour, or a picture or
   video of the person's), with spacing, corners, hairline, shadow and
   background blur, a preview showing how it'll look; a pointer can go to what
   can be clicked in each pause, hover it and click it. An animation plays so
   many times (a Rive state machine, so long), on white, black or nothing (a
   see-through WebM). Any of them can be a GIF instead, which loops by itself
   (for a README or Dribbble). A page can also go round (scrolled back up at the
   end), push in a little on its headings and cards as they arrive, and visit
   more pages of its site, the pointer clicking the link from one to the next.
   While it's made, the button shows how far it's got and stops it. The panel
   puts first what's picked most: its shape and format beside its title, small;
   a page's background, then its frame (the browser's light or dark beside the
   frame's name; its spacing; a drop shadow set as Figma sets one), then how it
   moves, each a tab; the resolution, the frame rate and its buttons stay at its
   foot while the rest scrolls. */

/** What file `a` is made into a video as: 'lottie', 'rive' or 'page' (a
    Code node's page, or an HTML file kept in a Drive), or null when it
    can't be. */
export const exportKind = (a) =>
  !a
    ? null
    : isLottieAsset(a)
      ? 'lottie'
      : isRiveAsset(a)
        ? 'rive'
        : isPageAsset(a) && a.url
          ? 'page'
          : drivePicture(a) === 'page' && a.storage_path
            ? 'page'
            : null;

const mb = (n) =>
  n >= 1e6
    ? `${Math.round(n / 1e5) / 10} MB`
    : `${Math.max(1, Math.round(n / 1e3))} KB`;
// What was picked last, for each kind, this visit.
const last = new Map();
export const PAGE_FIRST = {
  shape: '16:9',
  short: 1080,
  fps: 30,
  format: 'mp4',
  gifShort: 480,
  gifFps: 15,
  speed: 300,
  hold: 1,
  device: 'browser',
  theme: 'light',
  glass: false,
  seconds: 0,
  back: 'window',
  win: { ...WINDOW_BACK, dim: { ...WINDOW_BACK.dim } },
  dim: { ...DIM },
  media: null,
  fins: {},
  ...LOOK,
  drop: { ...DROP },
  address: '',
  sections: true,
  pause: 1.5,
  cursor: true,
  clicks: true,
  zoom: false,
  loop: false,
  loopSet: false,
  tour: [],
};
// The page panel's tab, as left this visit.
let lastTab = 'background';
const FAMILY_NAMES = { phone: 'Phone', laptop: 'Laptop', tablet: 'Tablet' };
// The families whose finish can be picked (a display in one finish has none).
const pickable = (device) =>
  familiesOf(device).filter((f) => Object.keys(FINISHES[f] || {}).length > 1);
// A device family's finish as picked, else its first.
const finOf = (o, fam) =>
  FINISHES[fam][o.fins?.[fam]] ? o.fins[fam] : Object.keys(FINISHES[fam])[0];
const firstPick = (kind) =>
  last.get(kind) ||
  (kind === 'page'
    ? { ...PAGE_FIRST }
    : {
        shape: 'own',
        short: 1080,
        fps: 60,
        format: 'mp4',
        gifShort: 480,
        gifFps: 15,
        plays: 1,
        seconds: 5,
        back: 'white',
        animation: null,
        artboard: null,
        choice: null,
      });
// Its size (short side) and frames a second as picked: a GIF's own.
const sized = (o) =>
  o.format === 'gif'
    ? { short: o.gifShort || 480, fps: o.gifFps || 15 }
    : { short: o.short, fps: o.fps };
// What each page is at each window it's laid out at, this visit.
const pageFactsKept = new Map();

// A download made in memory (no file picked to write into).
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** The pages of the site page `asset` is one of, from the Design tab's
    list of the canvas's pages (`pages`: { list, keyOf }, WorkspaceCanvas
    designPages): { key (its own), pages ([{ key, name, slug, path, home,
    asset }], the home page first, then as on the canvas) }, or null for a
    page on its own. */
export function siteOfPage(pages, asset) {
  const key = pages?.keyOf?.(asset);
  const list = pages?.list || [];
  const me = key && list.find((p) => p.key === key);
  if (!me || me.kind !== 'page') return null;
  const site = list.filter((p) => p.kind === 'page' && p.site === me.site);
  if (site.length < 2) return null;
  return {
    key,
    pages: site.map((p) => ({
      key: p.key,
      name: p.name,
      slug: p.slug ?? null,
      path: p.path || null,
      home: !!p.home,
      asset: p.asset || null,
    })),
  };
}

/** The full view's Export video for file `asset`, when it can be one.
    `keep(file, ratio, { editor })`: saves the video to the canvas beside
    its node (with `editor`, opens it in the video editor too), resolving
    to whether it did, when the person can; `fileMax`: the largest file kept;
    `backs`, the person's pictures and videos a page's background can be: {
    files (this canvas's, newest first), pick(props) (the library's picker) };
    `site`: siteOfPage's, for a page's tour. */
export function ExportVideo({
  asset,
  keep = null,
  fileMax = 0,
  backs = null,
  site = null,
}) {
  const kind = exportKind(asset);
  const { openPanel, closePanel, toast } = useUI();
  const [busy, setBusy] = useState(null); // { pct, what }
  const btn = useRef(null);
  const [picking, setPicking] = useState(false);
  const stop = useRef(false);

  const run = async (how, o, made) => {
    const gif = o.format === 'gif';
    const clear = kind !== 'page' && o.back === 'clear';
    const ext = gif ? 'gif' : clear ? 'webm' : 'mp4';
    const type = gif ? 'image/gif' : clear ? 'video/webm' : 'video/mp4';
    const named = videoName(asset.name || asset.prompt, ext);
    // Where it goes, asked first (from the click): a file the person picks,
    // where the browser can ask.
    let handle = null;
    if (how === 'download' && typeof window.showSaveFilePicker === 'function') {
      try {
        handle = await window.showSaveFilePicker({
          suggestedName: named,
          types: [
            {
              description: gif ? 'GIF' : clear ? 'WebM video' : 'MP4 video',
              accept: { [type]: ['.' + ext] },
            },
          ],
        });
      } catch (e) {
        if (e?.name === 'AbortError') return;
        handle = null;
      }
    }
    closePanel?.();
    stop.current = false;
    setBusy({
      pct: 0,
      what: kind === 'page' ? 'Loading the page' : 'Starting',
    });
    // A page: every live page, model and video still meanwhile, the full
    // view's page too, which shows what's recorded instead (liveBudget.js).
    const release = kind === 'page' ? holdLive() : null;
    try {
      const X = await import('./motionExport.js');
      const { w, h } = made.size;
      const common = {
        w,
        h,
        fps: o.fps,
        gif,
        handle,
        stopped: () => stop.current,
      };
      const back = BACKS.find((b) => b[0] === o.back)?.[2] ?? '#ffffff';
      let blob = null,
        whole = true;
      if (kind === 'lottie') {
        blob = await X.lottieVideo(asset, {
          ...common,
          animation: o.animation,
          plays: o.plays,
          back,
          onProgress: (p) => setBusy({ pct: p, what: 'Drawing frames' }),
        });
      } else if (kind === 'rive') {
        blob = await X.riveVideo(asset, {
          ...common,
          artboard: made.artboard,
          plays: made.choice,
          seconds: made.seconds,
          back,
          onProgress: (p) => setBusy({ pct: p, what: 'Drawing frames' }),
        });
      } else {
        const html = await X.pageHtml(asset);
        // A tour: the site's other pages picked, each opened by its links.
        const tour = [];
        for (const p of made.tour || []) {
          setBusy({ pct: 0, what: `Loading “${p.name}”` });
          tour.push({
            html: await X.pageHtml(p.asset),
            name: p.name,
            slug: p.slug,
            is: X.opens(made.site, made.site.indexOf(p)),
          });
        }
        const me = made.site?.find((p) => p.key === made.self);
        let length = 0;
        const got = await X.pageVideo(html, {
          W: w,
          H: h,
          fps: o.fps,
          gif,
          zoom: o.zoom,
          loop: o.loop,
          self: me
            ? { slug: me.slug, is: X.opens(made.site, made.site.indexOf(me)) }
            : null,
          tour,
          handle,
          stopped: () => stop.current,
          look: made.look,
          lay: made.lay,
          speed: o.speed,
          seconds: o.seconds || 0,
          sections: o.sections,
          pause: o.pause,
          hold: [o.hold, o.hold],
          cursor: o.cursor,
          clicks: o.cursor && o.clicks,
          address: o.address.trim(),
          name: asset.name || '',
          onPlan: (plan) => (length = plan.length),
          onFrame: (g, i) =>
            i % 5 === 0 &&
            createImageBitmap(g.canvas).then(setHeldPicture, () => {}),
          onProgress: (p) =>
            setBusy({
              pct: p,
              what: `Recording ${clock(p * length)} of ${clock(length)}`,
            }),
        });
        blob = got.blob;
        whole = got.whole;
      }
      release?.();
      const size = blob ? blob.size : (await handle.getFile()).size;
      if (how === 'download') {
        if (blob) saveBlob(blob, named);
        toast(`${handle ? 'Saved' : 'Downloaded'} ${named} · ${mb(size)}`, {
          quiet: true,
        });
      } else {
        if (fileMax && size > fileMax)
          throw new Error(
            `This video is ${mb(size)}, larger than the ${mb(fileMax)} a file can be. Download it instead, or pick a lower resolution.`,
          );
        setBusy({
          pct: 1,
          what:
            how === 'editor'
              ? 'Opening the video editor'
              : 'Saving to the canvas',
        });
        if (
          (await keep(
            new File([blob], named, { type: blob.type || type }),
            h / w,
            { editor: how === 'editor' && !gif },
          )) &&
          how !== 'editor'
        )
          toast('Saved to the canvas, beside it.', { quiet: true });
      }
      if (!whole)
        toast(
          'A font or picture on the page didn’t load in time, so it’s drawn without it.',
          { quiet: true },
        );
    } catch (e) {
      if (e?.name !== 'AbortError')
        toast(e?.message || 'The video couldn’t be made.', { bad: true });
    } finally {
      release?.();
      setBusy(null);
    }
  };

  if (busy)
    return (
      <span
        className="mx-busy"
        style={{ '--p': `${Math.round(busy.pct * 100)}%` }}
      >
        <span className="mx-busy-bar" />
        <span className="mx-busy-text">
          {busy.what} · {Math.round(busy.pct * 100)}%
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Stop"
          data-tip="Stop"
          onClick={() => (stop.current = true)}
        >
          <Icon name="stop" />
        </button>
      </span>
    );
  // (While one's made it shows, whichever file is shown, so it can be stopped.)
  if (!kind) return null;
  // A page's background from the whole library: its picker opens under the
  // button (not in the panel, whose rows its buttons would take after), and
  // the panel opens again with what was picked.
  const own = backs && {
    files: backs.files || [],
    more: backs.pick ? () => (closePanel?.(), setPicking(true)) : null,
  };
  const open = (anchor) =>
    openPanel(
      anchor,
      () =>
        kind === 'page' ? (
          <PagePanel
            asset={asset}
            site={site}
            canKeep={!!keep}
            run={run}
            own={own}
          />
        ) : (
          <MotionPanel asset={asset} kind={kind} canKeep={!!keep} run={run} />
        ),
      {
        label: 'Export video',
        className: 'mx-panel' + (kind === 'page' ? ' mx-panel-page' : ''),
      },
    );
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="btn btn-sm mx-open"
        onClick={(e) => open(e.currentTarget)}
      >
        <Icon name="film" />
        Export video
      </button>
      {picking &&
        btn.current &&
        backs?.pick?.({
          anchor: btn.current,
          rect: btn.current.getBoundingClientRect(),
          onPick: (src, a) => {
            setPicking(false);
            if (a)
              last.set('page', {
                ...firstPick('page'),
                back: 'media',
                media: mediaOf(a),
              });
            setTimeout(() => btn.current && open(btn.current), 0);
          },
          onClose: () => setPicking(false),
        })}
    </>
  );
}

/** A row of choices: `items` [value, label, tip?], `value` the one picked. */
/** A row of pictures to pick from (wallpapers, the person's own), three
    showing, the rest a scroll away (and its arrows): the picked one
    scrolled into view as it opens. */
function Strip({ label, shown, children }) {
  const ref = useRef(null);
  const [ends, setEnds] = useState([true, true]);
  const look = () => {
    const el = ref.current;
    if (el)
      setEnds([
        el.scrollLeft < 2,
        el.scrollLeft + el.clientWidth > el.scrollWidth - 2,
      ]);
  };
  useEffect(() => {
    const el = ref.current;
    const on = el?.querySelector('[aria-pressed="true"]');
    if (on)
      el.scrollLeft = Math.max(
        0,
        on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2,
      );
    look();
  }, []);
  const go = (way) =>
    ref.current?.scrollBy({
      left: way * ref.current.clientWidth,
      behavior: 'smooth',
    });
  return (
    <div className="mx-row">
      <div className="mx-strip-head">
        <span className="mx-k">
          {label}
          <span className="mx-v">{shown}</span>
        </span>
        {!(ends[0] && ends[1]) && (
          <span className="mx-strip-go">
            <button
              type="button"
              className="mx-arrow"
              aria-label="Previous"
              data-tip="Previous"
              disabled={ends[0]}
              onClick={() => go(-1)}
            >
              <Icon name="chev-l" />
            </button>
            <button
              type="button"
              className="mx-arrow"
              aria-label="Next"
              data-tip="Next"
              disabled={ends[1]}
              onClick={() => go(1)}
            >
              <Icon name="chev-r" />
            </button>
          </span>
        )}
      </div>
      <div
        ref={ref}
        className="mx-walls"
        role="group"
        aria-label={label}
        onScroll={look}
      >
        {children}
      </div>
    </div>
  );
}
function Seg({ label, items, value, onPick, cols, note, hideLabel = false }) {
  return (
    <div className="mx-row">
      {!hideLabel && (
        <span className="mx-k">
          {label}
          {note && <span className="mx-v">{note}</span>}
        </span>
      )}
      <div
        className="seg mx-seg"
        role="group"
        aria-label={label}
        style={{ '--n': cols || items.length }}
      >
        {items.map(([v, l, tip]) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={value === v}
            data-tip={tip || undefined}
            onClick={() => onPick(v)}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
/** A slider and its words, its value shown as `shown`. */
function Slider({ label, value, min = 0, max, step = 1, shown, onChange }) {
  return (
    <div className="mx-row">
      <span className="mx-k">
        {label}
        <span className="mx-v">{shown ?? Math.round(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--v': `${((value - min) / (max - min)) * 100}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
    </div>
  );
}
// A picture or video of the person's as a page's background.
const mediaOf = (a) => ({
  id: a.id,
  url: a.url,
  kind: a.kind === 'video' ? 'video' : 'image',
  name: a.name || '',
});

/** A switch and its words. */
function Toggle({ label, on, onChange, hint }) {
  return (
    <label className="mx-toggle">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
      />
    </label>
  );
}

/** Shape `id`'s icon: a box its shape ('own': a dashed one). */
function RatioIcon({ id }) {
  const r = ratioOf(id);
  const w = r ? (r >= 1 ? 18 : 18 * r) : 17,
    h = r ? (r >= 1 ? 18 / r : 18) : 13;
  return (
    <svg
      className="i mx-ratio"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      aria-hidden="true"
    >
      <rect
        x={(24 - w) / 2}
        y={(24 - h) / 2}
        width={w}
        height={h}
        rx="2.2"
        strokeDasharray={r ? undefined : '2.4 2'}
      />
    </svg>
  );
}
// Each frame's icon: [icon, a phone beside it?, turned on its side?].
const DEVICE_ICONS = {
  none: ['square'],
  browser: ['app-window'],
  laptop: ['laptop'],
  phone: ['smartphone'],
  tablet: ['tablet'],
  'tablet-land': ['tablet', false, true],
  both: ['app-window', true],
  'laptop-phone': ['laptop', true],
};
function DeviceIcon({ id }) {
  const [name, phone, side] = DEVICE_ICONS[id] || ['square'];
  return (
    <span
      className={
        'mx-ic' + (phone ? ' mx-ic-two' : '') + (side ? ' mx-ic-side' : '')
      }
      aria-hidden="true"
    >
      <Icon name={name} />
      {phone && <Icon name="smartphone" className="i mx-ic-sub" />}
    </span>
  );
}

/** A small dropdown in the panel: `items` [{ v, label, icon?, hint? }],
    `value` the one picked. Its list opens over the panel (fixed, so the
    panel's scrolling never cuts it off), below it where there's room, else
    above, at least `wide` wide, lined up on its right edge with `end`. */
function Pick({
  label,
  value,
  items,
  onPick,
  wide = 0,
  end = false,
  full = false,
  showLabel = true,
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(null);
  const btn = useRef(null);
  const list = useRef(null);
  const cur = items.find((i) => i.v === value) || items[0];
  const place = () => {
    const r = btn.current.getBoundingClientRect();
    const want = items.length * 32 + 12;
    const below = innerHeight - r.bottom - 12,
      above = r.top - 12;
    const down = want <= below || below >= above;
    const w = Math.max(r.width, wide);
    const left = Math.max(
      8,
      Math.min(end ? r.right - w : r.left, innerWidth - w - 8),
    );
    setAt({
      left,
      width: w,
      maxHeight: Math.max(120, down ? below : above),
      ...(down ? { top: r.bottom + 4 } : { bottom: innerHeight - r.top + 4 }),
    });
  };
  useEffect(() => {
    if (!open) return;
    const down = (e) =>
      !list.current?.contains(e.target) &&
      !btn.current?.contains(e.target) &&
      setOpen(false);
    const away = (e) => !list.current?.contains(e.target) && setOpen(false);
    // Esc closes only the list: taken at the window, before the full view
    // and the panel hear it (both listen on the document).
    const esc = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setOpen(false);
      btn.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', esc, true);
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', away);
    (
      list.current?.querySelector('[aria-selected="true"]') ||
      list.current?.querySelector('button')
    )?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', esc, true);
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', away);
    };
  }, [open]);
  const shut = () => {
    setOpen(false);
    btn.current?.focus({ preventScroll: true });
  };
  const keys = (e) => {
    const all = [...(list.current?.querySelectorAll('button') || [])];
    const k = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      all[
        (k + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length
      ]?.focus();
    } else if (e.key === 'Tab') setOpen(false);
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={'mx-dd' + (full ? ' mx-dd-full' : '')}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${cur?.label}`}
        data-tip={full ? undefined : label}
        onClick={() => {
          if (!open) place();
          setOpen(!open);
        }}
        onKeyDown={(e) => {
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open) {
            e.preventDefault();
            place();
            setOpen(true);
          }
        }}
      >
        {cur?.icon}
        {showLabel && <span className="mx-dd-l">{cur?.label}</span>}
        <Icon name="chev-d" className="i mx-dd-chev" />
      </button>
      {open && at && (
        <div
          ref={list}
          className="mx-list"
          role="listbox"
          aria-label={label}
          style={at}
          onKeyDown={keys}
        >
          {items.map((i) => (
            <button
              key={String(i.v)}
              type="button"
              role="option"
              aria-selected={i.v === value}
              className={i.v === value ? 'on' : undefined}
              onClick={() => {
                onPick(i.v);
                shut();
              }}
            >
              {i.icon}
              <span className="mx-list-l">{i.label}</span>
              {i.hint && <span className="mk">{i.hint}</span>}
              {i.v === value ? (
                <Icon name="check" className="i ck" />
              ) : (
                <span className="mx-list-ck" />
              )}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** A number as Figma's fields take one: typed, stepped with ↑ ↓ (⇧ for
    10), or dragged sideways on its name. */
function Num({ k, name, value, min, max, unit = '', onChange }) {
  const [text, setText] = useState(null);
  const fit = (v) => Math.max(min, Math.min(max, Math.round(v)));
  const commit = () => {
    if (text != null && text.trim() !== '' && Number.isFinite(Number(text)))
      onChange(fit(Number(text)));
    setText(null);
  };
  const scrub = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const x0 = e.clientX,
      v0 = value;
    el.setPointerCapture?.(e.pointerId);
    const move = (m) =>
      onChange(
        fit(v0 + Math.round((m.clientX - x0) / 2) * (m.shiftKey ? 10 : 1)),
      );
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  return (
    <label className="mx-num">
      <span className="mx-num-k" onPointerDown={scrub} data-tip={name}>
        {k}
      </span>
      <input
        inputMode="numeric"
        value={text ?? String(value)}
        aria-label={name}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setText(null);
            onChange(
              fit(
                value + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1),
              ),
            );
          }
        }}
      />
      {unit && <span className="mx-num-u">{unit}</span>}
    </label>
  );
}

/** A colour over the background and how much of it (Dim), beside its
    blur: its swatch, and a slider for its opacity. */
function DimField({ dim, onChange }) {
  const d = dimOf(dim);
  return (
    <div className="mx-row">
      <span className="mx-k">
        Dim<span className="mx-v">{d.opacity}%</span>
      </span>
      <div className="mx-dim">
        <label
          className="mx-fx-sw"
          data-tip="Colour"
          style={{ '--c': d.color, '--a': d.opacity / 100 }}
        >
          <input
            type="color"
            value={d.color}
            aria-label="Dim colour"
            onChange={(e) => onChange({ ...d, color: e.target.value })}
          />
        </label>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={d.opacity}
          style={{ '--v': `${d.opacity}%` }}
          aria-label="Dim"
          onChange={(e) => onChange({ ...d, opacity: Number(e.target.value) })}
        />
      </div>
    </div>
  );
}

/** A drop shadow set as Figma's Effects panel sets one: on or off, its
    position, blur and spread, its colour and how much of it. */
function DropFields({ drop, onChange }) {
  const d = dropOf(drop) || { ...DROP };
  const set = (patch) => onChange({ ...d, ...patch });
  const [hex, setHex] = useState(null);
  return (
    <div className="mx-group mx-fx">
      <div className="mx-head-row">
        <b className="mx-sub">Shadow</b>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={d.on}
          aria-label="Shadow"
          onClick={() => set({ on: !d.on })}
        />
      </div>
      {d.on && (
        <>
          <div className="mx-fx-grid">
            <Num
              k="X"
              name="X"
              value={d.x}
              min={-DROP_MOST.x}
              max={DROP_MOST.x}
              onChange={(v) => set({ x: v })}
            />
            <Num
              k="Y"
              name="Y"
              value={d.y}
              min={-DROP_MOST.y}
              max={DROP_MOST.y}
              onChange={(v) => set({ y: v })}
            />
            <Num
              k={<Icon name="blur" />}
              name="Blur"
              value={d.blur}
              min={0}
              max={DROP_MOST.blur}
              onChange={(v) => set({ blur: v })}
            />
            <Num
              k={<Icon name="expand" />}
              name="Spread"
              value={d.spread}
              min={-DROP_MOST.spread}
              max={DROP_MOST.spread}
              onChange={(v) => set({ spread: v })}
            />
          </div>
          <div className="mx-fx-color">
            <label
              className="mx-fx-sw"
              data-tip="Colour"
              style={{ '--c': d.color, '--a': d.opacity / 100 }}
            >
              <input
                type="color"
                value={d.color}
                aria-label="Shadow colour"
                onChange={(e) => set({ color: e.target.value })}
              />
            </label>
            <input
              className="mx-fx-hex"
              value={hex ?? d.color.slice(1).toUpperCase()}
              maxLength={7}
              spellCheck={false}
              aria-label="Shadow colour, hex"
              onFocus={(e) => e.target.select()}
              onChange={(e) => setHex(e.target.value)}
              onBlur={() => {
                const v = String(hex ?? '')
                  .replace(/^#/, '')
                  .trim();
                const full = /^[0-9a-f]{3}$/i.test(v)
                  ? v.replace(/./g, (c) => c + c)
                  : v;
                if (/^[0-9a-f]{6}$/i.test(full))
                  set({ color: `#${full.toLowerCase()}` });
                setHex(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
            <Num
              k=""
              name="Opacity"
              value={d.opacity}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => set({ opacity: v })}
            />
          </div>
        </>
      )}
    </div>
  );
}

/** The panel's foot, which stays while the rest scrolls: its resolution and
    frame rate, what it'll be, any trouble, and its buttons. */
function Foot({
  o,
  set,
  gif,
  size,
  sum,
  rates = RATES,
  length = false,
  trouble,
  children,
}) {
  return (
    <div className="mx-foot">
      <div className="mx-foot-row">
        {gif ? (
          <Pick
            label="Resolution"
            value={o.gifShort}
            items={GIF_SHORTS.map(([v, l]) => ({ v, label: l }))}
            onPick={(v) => set({ gifShort: v })}
            wide={120}
          />
        ) : (
          <Pick
            label="Resolution"
            value={o.short}
            items={SHORTS.map(([v, l]) => ({
              v,
              label: l,
              hint: size
                ? `${frameSize(size.w / size.h, v).w} × ${frameSize(size.w / size.h, v).h}`
                : null,
            }))}
            onPick={(v) => set({ short: v })}
            wide={170}
          />
        )}
        {gif ? (
          <Pick
            label="Frame rate"
            value={o.gifFps}
            items={GIF_RATES.map((v) => ({ v, label: `${v} fps` }))}
            onPick={(v) => set({ gifFps: v })}
            wide={110}
          />
        ) : (
          <Pick
            label="Frame rate"
            value={o.fps}
            items={rates.map((v) => ({ v, label: `${v} fps` }))}
            onPick={(v) => set({ fps: v })}
            wide={110}
          />
        )}
        {/* A page's length: as its speed has it, or picked (its speed found to fit). */}
        {length && (
          <Pick
            label="Length"
            value={o.seconds || 0}
            items={LENGTHS.map(([v, l, hint]) => ({ v, label: l, hint }))}
            onPick={(v) => set({ seconds: v })}
            wide={170}
          />
        )}
        <span className="mx-sum">{sum}</span>
      </div>
      {trouble}
      {children}
    </div>
  );
}
const FORMAT_ITEMS = FORMATS.map(([v, l]) => ({
  v,
  label: l,
  icon: <Icon name={v === 'gif' ? 'loop' : 'film'} />,
}));
const shapeItems = (list) =>
  list.map((s) => ({
    v: s.id,
    label: s.label,
    hint: s.tip || null,
    icon: <RatioIcon id={s.id} />,
  }));

/** The panel's buttons: Download, Save to canvas, Open in video editor
    (a video's: a GIF is a picture). */
function Go({ ready, clear, gif = false, canKeep, go }) {
  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        disabled={!ready}
        onClick={() => go('download')}
      >
        <Icon name="download" />
        Download {gif ? 'GIF' : clear ? 'WebM' : 'MP4'}
      </button>
      {canKeep && (
        <div className={'mx-two' + (gif ? ' mx-one' : '')}>
          <button
            type="button"
            className="btn"
            disabled={!ready}
            onClick={() => go('canvas')}
          >
            <Icon name="canvas" />
            Save to canvas
          </button>
          {!gif && (
            <button
              type="button"
              className="btn"
              disabled={!ready}
              aria-label="Open in the video editor"
              onClick={() => go('editor')}
            >
              <Icon name="film" />
              Video editor
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** What pages `assets` are, each laid out at window `lay` (pageFacts'),
    measured a moment after they're asked for, one after another, and kept
    for this visit: [facts or null] by page, and why one didn't load. */
function useFacts(assets, lay) {
  const keys = assets.map((a) => `${a.id}:${lay.w}x${lay.h}`);
  const sig = keys.join(' ');
  const [, heard] = useState(0);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let on = true;
    setFailed('');
    const todo = assets.filter((a, k) => !pageFactsKept.has(keys[k]));
    if (!todo.length) return;
    const t = setTimeout(async () => {
      let now = null;
      try {
        const X = await import('./motionExport.js');
        for (const a of todo) {
          const key = `${a.id}:${lay.w}x${lay.h}`;
          if (!on) return;
          if (pageFactsKept.has(key)) continue;
          now = a;
          pageFactsKept.set(key, await X.pageFacts(await X.pageHtml(a), lay));
          if (on) heard((n) => n + 1);
        }
      } catch (e) {
        if (on)
          setFailed(
            now && now !== assets[0]
              ? `“${now.name || 'A page'}” didn’t load.`
              : e?.message || 'The page didn’t load.',
          );
      }
    }, 350);
    return () => {
      on = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return { facts: keys.map((k) => pageFactsKept.get(k) || null), failed };
}

// A page's frame as picked, drawn small with the page's picture
// (deviceFrames.js, loaded with the panel). Hovered, it's drawn again large
// beside the panel (as large as the room to its left allows), to see the
// frame's details.
function Preview({ asset, size, look, lay, address, title, ground }) {
  const ref = useRef(null);
  const bigRef = useRef(null);
  const [kit, setKit] = useState(null);
  const [pic, setPic] = useState(null);
  const [big, setBig] = useState(null); // { left, top, width, height } while hovered
  useEffect(() => {
    let on = true;
    import('./deviceFrames.js').then(
      (m) => on && setKit(m),
      () => {},
    );
    return () => {
      on = false;
    };
  }, []);
  useEffect(() => {
    if (!asset.thumb) return;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => setPic(img);
    img.src = asset.thumb;
  }, [asset.thumb]);
  const fins = JSON.stringify(look.fins || {});
  const drop = JSON.stringify(look.drop || null);
  const win = JSON.stringify(look.win || null);
  const dim = JSON.stringify(look.dim || null);
  // Canvas `c` drawn `cw` × `ch` CSS pixels, at the screen's own pixels;
  // resolves once drawn, unless `stale()`.
  const paint = (c, cw, ch, stale) => {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const W = Math.round(cw * dpr),
      H = Math.round(ch * dpr);
    const parts = deviceLayout({
      device: look.device,
      W,
      H,
      margin: look.margin,
      lay,
      corners: look.corners,
    });
    return kit
      .prepareFrames(parts, look, {
        title: address || title,
        scale: Math.min(W, H) / 1080,
      })
      .then(
        (prepared) => {
          if (stale()) return;
          c.width = W;
          c.height = H;
          c.style.width = `${Math.round(cw)}px`;
          c.style.height = `${Math.round(ch)}px`;
          kit.drawFrame(c.getContext('2d'), {
            W,
            H,
            parts,
            look,
            bmps: parts.map(() => pic),
            grounds: parts.map(() => ground),
            prepared,
          });
        },
        () => {},
      );
  };
  const deps = [
    kit,
    pic,
    size.w,
    size.h,
    look.device,
    look.back,
    look.theme,
    look.glass,
    look.margin,
    look.shadow,
    look.corners,
    look.stroke,
    look.blur,
    look.media?.url,
    fins,
    drop,
    win,
    dim,
    lay.w,
    lay.h,
    address,
    title,
    ground,
  ];
  useEffect(() => {
    const c = ref.current;
    if (!kit || !c) return;
    let on = true;
    // As wide as the panel has room for (less its padding), at most 180 tall.
    const box = Math.max(120, (c.parentElement.clientWidth || 312) - 16);
    const k = Math.min(box / size.w, 180 / size.h);
    paint(c, size.w * k, size.h * k, () => !on);
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    const c = bigRef.current;
    if (!kit || !c || !big) return;
    let on = true;
    paint(c, big.width, big.height, () => !on);
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, big?.width, big?.height]);
  // Where the large one goes: left of the panel, as large as fits there (at
  // most 1280 wide), level with the small one where it can be.
  const show = () => {
    const c = ref.current;
    const panel = c?.closest('.menu') || c?.parentElement;
    if (!c || !panel) return;
    const pr = panel.getBoundingClientRect(),
      cr = c.getBoundingClientRect();
    const room = pr.left - 40;
    if (room < 360) return;
    const ratio = size.w / size.h;
    let width = Math.min(room, 1280),
      height = width / ratio;
    if (height > innerHeight - 48) {
      height = innerHeight - 48;
      width = height * ratio;
    }
    setBig({
      left: Math.round(pr.left - 16 - width),
      top: Math.round(
        Math.max(
          24,
          Math.min(
            innerHeight - 24 - height,
            cr.top + cr.height / 2 - height / 2,
          ),
        ),
      ),
      width: Math.round(width),
      height: Math.round(height),
    });
  };
  return (
    <div
      className="mx-preview"
      onPointerEnter={show}
      onPointerLeave={() => setBig(null)}
    >
      <canvas ref={ref} aria-label="How it’ll look" />
      {big && (
        <div className="mx-zoom" style={big} aria-hidden="true">
          <canvas ref={bigRef} />
        </div>
      )}
    </div>
  );
}

function PagePanel({ asset, site = null, canKeep, run, own = null }) {
  const [o, setO] = useState(() => firstPick('page'));
  const set = (patch) =>
    setO((was) => {
      const now = { ...was, ...patch };
      last.set('page', now);
      return now;
    });
  // The backgrounds, from the video editor's screen look (loaded with the panel).
  const [backs, setBacks] = useState(null);
  useEffect(() => {
    let on = true;
    import('./video/screenFx.js').then(
      (m) =>
        on &&
        setBacks({
          list: m.BACKGROUNDS.filter(([id]) => id !== 'none'),
          css: m.backgroundCss,
        }),
      () => {},
    );
    return () => {
      on = false;
    };
  }, []);
  const shape = PAGE_SHAPES.find((s) => s.id === o.shape) || PAGE_SHAPES[0];
  const gif = o.format === 'gif';
  const { short, fps } = sized(o);
  const size = frameSize(ratioOf(shape.id), short);
  // The room round the frame is its padding and inset.
  const padding = o.padding ?? LOOK.padding,
    inset = o.inset ?? LOOK.inset;
  const margin = marginOf(padding, inset);
  const media =
    o.back === 'media' && o.media?.url
      ? { url: o.media.url, kind: o.media.kind }
      : null;
  const win = winOf(o.win);
  const setWin = (p) => set({ win: { ...win, ...p } });
  const look = {
    device: o.device,
    back: o.back === 'media' && !media ? 'none' : o.back,
    media,
    win,
    dim: dimOf(o.dim),
    theme: o.theme,
    glass: !!o.glass,
    margin,
    shadow: o.shadow ?? LOOK.shadow,
    corners: o.corners ?? LOOK.corners,
    stroke: o.stroke ?? LOOK.stroke,
    blur: o.blur ?? 0,
    drop: dropOf(o.drop) || { ...DROP },
    fins: Object.fromEntries(familiesOf(o.device).map((f) => [f, finOf(o, f)])),
  };
  const parts = deviceLayout({
    device: o.device,
    W: size.w,
    H: size.h,
    margin,
    lay: shape.lay,
    corners: look.corners,
  });
  const spacing =
    SPACINGS.find(([, , p, i]) => p === padding && i === inset)?.[0] ?? null;
  const lay = parts[0].lay;
  // The site's other pages it visits after this one, in the site's order.
  const others = (site?.pages || []).filter(
    (p) => p.key !== site.key && p.asset?.url,
  );
  const tour = others
    .filter((p) => (o.tour || []).includes(p.key))
    .slice(0, TOUR_MOST);
  // What each page is at the window it's laid out in: how far it scrolls,
  // its sections, its links (measured a moment after it's picked).
  const measured = useFacts([asset, ...tour.map((p) => p.asset)], lay);
  const facts = measured.facts[0];
  const failed = measured.failed;
  const visits = [site?.pages.find((p) => p.key === site.key) || null, ...tour];
  const pagesOf = measured.facts.every(Boolean)
    ? measured.facts.map((f, k) => {
        const next = visits[(k + 1) % visits.length];
        return {
          facts: f,
          to:
            visits.length > 1 && next
              ? (f.links || []).filter(
                  (l) => pageFor(l.href, site.pages) === next,
                )
              : [],
        };
      })
    : null;
  const planned = {
    sections: o.sections,
    speed: o.speed,
    pause: o.pause,
    hold: [o.hold, o.hold],
    view: lay.h,
    cursor: o.cursor,
    loop: o.loop,
  };
  // A length picked: its speed (and, where it must, its pauses) found to fit.
  const fit =
    pagesOf && o.seconds > 0 ? tourFit(pagesOf, planned, o.seconds) : null;
  const plan = fit ? fit.plan : pagesOf ? tourPlan(pagesOf, planned) : null;
  const seconds = plan?.length ?? null;
  const long = seconds > MOST_SECONDS;
  const ready = seconds != null && !failed && !long;
  const est = ready && !gif ? bytesFor(size.w, size.h, fps, seconds) : 0;
  const browser = o.device === 'browser' || o.device === 'both';
  const go = (how) =>
    ready &&
    run(
      how,
      { ...o, short, fps },
      {
        size,
        look,
        lay: shape.lay,
        site: site?.pages || null,
        self: site?.key || null,
        tour,
      },
    );
  // (Its top and bottom aren't stops; a page too short to scroll has one.)
  const stops = plan ? Math.max(0, plan.segs[0].plan.stops.length - 2) : 0;
  // Picking a GIF has it go round, unless going round was picked already.
  const pickFormat = (v) =>
    set({ format: v, ...(o.loopSet ? {} : { loop: v === 'gif' }) });
  const [tab, setTab] = useState(lastTab);
  const pickTab = (t) => {
    lastTab = t;
    setTab(t);
  };
  const tabs = [
    ['background', 'Background'],
    ['frame', 'Frame'],
    ['motion', others.length ? 'Motion and pages' : 'Motion'],
  ];
  const wall = presetOf(o.back);
  const sum =
    seconds != null
      ? `${clock(seconds)} · ${gif ? `GIF${o.loop ? ', loops' : ''}` : est ? `about ${mb(est)}` : 'MP4'}`
      : failed
        ? '–'
        : 'Measuring…';
  return (
    <div className="mx-b mx-b-page">
      <div className="mx-head">
        <b className="mx-h">Export video</b>
        <Pick
          label="Shape"
          value={o.shape}
          items={shapeItems(PAGE_SHAPES)}
          onPick={(v) => set({ shape: v })}
          wide={190}
          end
        />
        <Pick
          label="Format"
          value={o.format || 'mp4'}
          items={FORMAT_ITEMS}
          onPick={pickFormat}
          wide={130}
          end
        />
      </div>
      <div className="mx-top">
        <Preview
          asset={asset}
          size={size}
          look={look}
          lay={shape.lay}
          address={o.address.trim()}
          title={facts?.title || asset.name || ''}
          ground={facts?.ground || '#ffffff'}
        />
        <div className="tabs mx-tabs" role="tablist" aria-label="Export video">
          {tabs.map(([id, l]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => pickTab(id)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div
        className="mx-body"
        role="tabpanel"
        aria-label={tabs.find(([id]) => id === tab)?.[1]}
      >
        {tab === 'background' && (
          <>
            <div className="mx-row">
              <span className="mx-k">
                Window
                <span className="mx-v">
                  {o.back === 'window' ? 'The page itself' : ''}
                </span>
              </span>
              <div className="mx-window">
                <button
                  type="button"
                  className="mx-wall"
                  aria-pressed={o.back === 'window'}
                  onClick={() => set({ back: 'window' })}
                >
                  <span className="mx-wall-pic mx-win-pic">
                    {asset.thumb && (
                      <span
                        className="mx-win-blur"
                        style={{ backgroundImage: `url("${asset.thumb}")` }}
                      />
                    )}
                    <span
                      className="mx-win-frame"
                      style={
                        asset.thumb
                          ? { backgroundImage: `url("${asset.thumb}")` }
                          : undefined
                      }
                    />
                  </span>
                  <span className="mx-wall-name">Window</span>
                </button>
                <p className="mx-note">
                  The page behind its own frame, blurred, moving as it scrolls
                  and plays.
                </p>
              </div>
            </div>
            {o.back === 'window' && (
              <>
                <div className="mx-pair">
                  <Slider
                    label="Blur"
                    value={win.blur}
                    max={BLUR_MAX}
                    step={0.1}
                    shown={`${Math.round((win.blur / BLUR_MAX) * 100)}%`}
                    onChange={(v) => setWin({ blur: v })}
                  />
                  <DimField
                    dim={win.dim}
                    onChange={(d) => setWin({ dim: d })}
                  />
                </div>
                <Seg
                  label="Size"
                  items={[
                    ['fill', 'Fill', 'It covers the video'],
                    ['fit', 'Fit', 'All of it shows, dark round it'],
                  ]}
                  value={win.fit}
                  onPick={(v) => setWin({ fit: v })}
                />
                <Slider
                  label="Zoom"
                  value={win.zoom}
                  min={WIN_ZOOM[0]}
                  max={WIN_ZOOM[1]}
                  shown={`${Math.round(win.zoom)}%`}
                  onChange={(v) => setWin({ zoom: v })}
                />
                <div className="mx-pair">
                  <Slider
                    label="X"
                    value={win.x}
                    min={-100}
                    max={100}
                    shown={`${Math.round(win.x)}%`}
                    onChange={(v) => setWin({ x: v })}
                  />
                  <Slider
                    label="Y"
                    value={win.y}
                    min={-100}
                    max={100}
                    shown={`${Math.round(win.y)}%`}
                    onChange={(v) => setWin({ y: v })}
                  />
                </div>
              </>
            )}
            <Strip label="Wallpaper" shown={wall?.name || ''}>
              {GRADIENT_WALLPAPERS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className="mx-wall"
                  aria-pressed={o.back === w.id}
                  onClick={() => set({ back: w.id })}
                >
                  <span
                    className="mx-wall-pic"
                    style={{ background: presetCss(w.id) }}
                  />
                  <span className="mx-wall-name">{w.name}</span>
                </button>
              ))}
            </Strip>
            {own && (own.files.length > 0 || own.more) && (
              <Strip
                label="Your pictures and videos"
                shown={o.back === 'media' ? o.media?.name || '' : ''}
              >
                {own.files.slice(0, 24).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="mx-wall"
                    aria-pressed={o.back === 'media' && o.media?.id === a.id}
                    onClick={() => set({ back: 'media', media: mediaOf(a) })}
                  >
                    <span
                      className="mx-wall-pic mx-wall-own"
                      style={
                        a.thumb || a.kind !== 'video'
                          ? { backgroundImage: `url("${a.thumb || a.url}")` }
                          : undefined
                      }
                    >
                      {a.kind === 'video' && !a.thumb && (
                        <video
                          src={`${a.small || a.url}#t=0.1`}
                          muted
                          playsInline
                          preload="auto"
                        />
                      )}
                      {a.kind === 'video' && <Icon name="film" />}
                    </span>
                    <span className="mx-wall-name">
                      {a.name || (a.kind === 'video' ? 'Video' : 'Picture')}
                    </span>
                  </button>
                ))}
                {own.more && (
                  <button type="button" className="mx-wall" onClick={own.more}>
                    <span className="mx-wall-pic mx-wall-more">
                      <Icon name="search" />
                    </span>
                    <span className="mx-wall-name">Library…</span>
                  </button>
                )}
              </Strip>
            )}
            <div className="mx-row">
              <span className="mx-k">Gradients and colours</span>
              <div className="mx-swatches" role="group" aria-label="Background">
                <button
                  type="button"
                  className="mx-sw mx-sw-none"
                  aria-pressed={o.back === 'none'}
                  data-tip="Plain"
                  onClick={() => set({ back: 'none' })}
                />
                {GRADIENTS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className="mx-sw"
                    aria-pressed={o.back === g.id}
                    data-tip={g.name}
                    style={{ background: presetCss(g.id) }}
                    onClick={() => set({ back: g.id })}
                  />
                ))}
                {(backs?.list || [])
                  .filter(([id]) => id !== 'blur')
                  .map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={'mx-sw' + (id === 'blur' ? ' mx-sw-blur' : '')}
                      aria-pressed={o.back === id}
                      data-tip={label}
                      style={
                        id === 'blur'
                          ? undefined
                          : { background: backs.css(id) }
                      }
                      onClick={() => set({ back: id })}
                    />
                  ))}
                <label
                  className={
                    'mx-sw mx-sw-pick' + (/^#/.test(o.back) ? ' on' : '')
                  }
                  data-tip="Colour"
                  style={/^#/.test(o.back) ? { background: o.back } : undefined}
                >
                  <input
                    type="color"
                    value={/^#/.test(o.back) ? o.back : '#e9e4dc'}
                    onChange={(e) => set({ back: e.target.value })}
                    aria-label="Colour"
                  />
                </label>
              </div>
            </div>
            {media && (
              <div className="mx-pair">
                <Slider
                  label="Background blur"
                  value={look.blur}
                  max={BLUR_MAX}
                  shown={`${Math.round((look.blur / BLUR_MAX) * 100)}%`}
                  onChange={(v) => set({ blur: v })}
                />
                <DimField dim={look.dim} onChange={(d) => set({ dim: d })} />
              </div>
            )}
          </>
        )}
        {tab === 'frame' && (
          <>
            <div className="mx-row">
              <div className="mx-head-row">
                <b className="mx-sub">Frame</b>
                {browser && (
                  <div
                    className="seg mx-mini"
                    role="group"
                    aria-label="Browser"
                  >
                    <button
                      type="button"
                      aria-pressed={o.theme !== 'dark'}
                      aria-label="Light"
                      data-tip="Light"
                      onClick={() => set({ theme: 'light' })}
                    >
                      <Icon name="sun" />
                    </button>
                    <button
                      type="button"
                      aria-pressed={o.theme === 'dark'}
                      aria-label="Dark"
                      data-tip="Dark"
                      onClick={() => set({ theme: 'dark' })}
                    >
                      <Icon name="moon" />
                    </button>
                  </div>
                )}
              </div>
              <Pick
                label="Frame"
                full
                value={o.device}
                items={DEVICES.map(([v, l]) => ({
                  v,
                  label: l,
                  icon: <DeviceIcon id={v} />,
                }))}
                onPick={(v) =>
                  set({
                    device: v,
                    ...(v !== 'none' && margin === 0
                      ? { padding: LOOK.padding, inset: LOOK.inset }
                      : {}),
                  })
                }
              />
            </div>
            {browser && (
              <Seg
                label="Browser"
                items={[
                  [false, 'Solid'],
                  [
                    true,
                    'Glass',
                    'Liquid Glass: the page shows through its bar',
                  ],
                ]}
                value={!!o.glass}
                onPick={(v) => set({ glass: v })}
              />
            )}
            {pickable(o.device).map((fam) => (
              <div className="mx-row" key={fam}>
                <span className="mx-k">
                  {FAMILY_NAMES[fam]}
                  <span className="mx-v">
                    {FINISHES[fam][finOf(o, fam)]?.[0]}
                  </span>
                </span>
                <div
                  className="mx-swatches"
                  role="group"
                  aria-label={FAMILY_NAMES[fam]}
                >
                  {Object.entries(FINISHES[fam]).map(
                    ([key, [name, c1, c2]]) => (
                      <button
                        key={key}
                        type="button"
                        className="mx-sw"
                        aria-pressed={finOf(o, fam) === key}
                        data-tip={name}
                        style={{
                          background: `linear-gradient(135deg, ${c1} 0 55%, ${c2})`,
                        }}
                        onClick={() =>
                          set({ fins: { ...(o.fins || {}), [fam]: key } })
                        }
                      />
                    ),
                  )}
                </div>
              </div>
            ))}
            {browser && (
              <label className="mx-row">
                <span className="mx-k">Address</span>
                <input
                  className="input mx-pick"
                  value={o.address}
                  maxLength={80}
                  placeholder={facts?.title || asset.name || 'yoursite.com'}
                  onChange={(e) => set({ address: e.target.value })}
                />
              </label>
            )}
            <div className="mx-group">
              <b className="mx-sub">Spacing</b>
              {/* Layout presets, and Padding and Inset. */}
              <Seg
                label="Spacing"
                hideLabel
                items={SPACINGS.map(([id, l]) => [id, l])}
                value={spacing}
                onPick={(id) => {
                  const [, , p, i] = SPACINGS.find((x) => x[0] === id);
                  set({
                    padding: p,
                    inset: i,
                    corners: id === 'full' ? 0 : LOOK.corners,
                  });
                }}
              />
              <div className="mx-pair">
                <Slider
                  label="Padding"
                  value={padding}
                  max={PADDING_MAX}
                  onChange={(v) => set({ padding: v })}
                />
                <Slider
                  label="Inset"
                  value={inset}
                  max={INSET_MAX}
                  onChange={(v) => set({ inset: v })}
                />
              </div>
              {o.device === 'none' && margin > 0 && (
                <Seg
                  label="Corners"
                  items={CORNERS.map((v) => [v, String(v)])}
                  value={look.corners}
                  onPick={(v) => set({ corners: v })}
                />
              )}
              {o.device === 'none' && margin > 0 && (
                <Slider
                  label="Stroke"
                  value={Math.round(look.stroke * 100)}
                  max={100}
                  shown={`${Math.round(look.stroke * 100)}%`}
                  onChange={(v) => set({ stroke: v / 100 })}
                />
              )}
            </div>
            <DropFields drop={o.drop} onChange={(d) => set({ drop: d })} />
          </>
        )}
        {tab === 'motion' && (
          <>
            {fit ? (
              <div className="mx-row">
                <span className="mx-k">
                  Scroll speed
                  <span className="mx-v">{fit.speed} px a second</span>
                </span>
                <p className="mx-note">
                  Set so it runs {clock(o.seconds)}, the length picked below
                  {fit.pause > o.pause + 0.05
                    ? ', with longer pauses'
                    : fit.pause < o.pause - 0.05
                      ? ', with shorter pauses'
                      : ''}
                  . Pick Auto there to set the speed yourself.
                </p>
              </div>
            ) : (
              <div className="mx-row">
                <span className="mx-k">
                  Scroll speed
                  <span className="mx-v">{o.speed} px a second</span>
                </span>
                <div
                  className="seg mx-seg"
                  role="group"
                  aria-label="Scroll speed"
                  style={{ '--n': SPEEDS.length }}
                >
                  {SPEEDS.map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={o.speed === v}
                      onClick={() => set({ speed: v })}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  className="mx-speed"
                  min={SPEED_MIN}
                  max={1500}
                  step={10}
                  value={Math.min(1500, o.speed)}
                  style={{
                    '--v': `${((Math.min(1500, o.speed) - SPEED_MIN) / (1500 - SPEED_MIN)) * 100}%`,
                  }}
                  onChange={(e) =>
                    set({
                      speed: Math.max(
                        SPEED_MIN,
                        Math.min(SPEED_MAX, Number(e.target.value)),
                      ),
                    })
                  }
                  aria-label="Scroll speed"
                />
              </div>
            )}
            <Toggle
              label="Stop at each section"
              hint={
                o.sections && facts
                  ? stops
                    ? `${stops} stop${stops === 1 ? '' : 's'} on this page`
                    : 'This page has no sections to stop at'
                  : null
              }
              on={o.sections}
              onChange={(v) => set({ sections: v })}
            />
            {o.sections && (
              <Seg
                label="Pause at each"
                items={PAUSES}
                value={o.pause}
                onPick={(v) => set({ pause: v })}
              />
            )}
            <Seg
              label="Pause at the top and bottom"
              items={HOLDS}
              value={o.hold}
              onPick={(v) => set({ hold: v })}
            />
            <Toggle
              label="Zoom in on what arrives"
              hint="Gentle push-ins on headings and cards"
              on={!!o.zoom}
              onChange={(v) => set({ zoom: v })}
            />
            <Toggle
              label="Loop"
              hint={
                tour.length
                  ? 'Ends back on the first page, so it goes round'
                  : 'Scrolls back up at the end, so it goes round'
              }
              on={!!o.loop}
              onChange={(v) => set({ loop: v, loopSet: true })}
            />
            <div className="mx-group">
              <b className="mx-sub">Pointer</b>
              <Toggle
                label="Show a pointer"
                hint="It goes to a button or a card in each pause and hovers it"
                on={o.cursor}
                onChange={(v) => set({ cursor: v })}
              />
              {o.cursor && (
                <Toggle
                  label="Click"
                  hint="Tabs, toggles and menus; never a link away"
                  on={o.clicks}
                  onChange={(v) => set({ clicks: v })}
                />
              )}
            </div>
            {others.length > 0 && (
              <div className="mx-group">
                <b className="mx-sub">Pages</b>
                <div className="mx-row">
                  <span className="mx-k">
                    Then visit
                    <span className="mx-v">
                      {tour.length
                        ? `${tour.length + 1} pages`
                        : 'This page only'}
                    </span>
                  </span>
                  <div
                    className="seg mx-seg"
                    role="group"
                    aria-label="Then visit"
                    style={{ '--n': Math.min(3, others.length) }}
                  >
                    {others.map((p) => {
                      const on = tour.includes(p);
                      return (
                        <button
                          key={p.key}
                          type="button"
                          aria-pressed={on}
                          disabled={!on && tour.length >= TOUR_MOST}
                          onClick={() =>
                            set({
                              tour: on
                                ? tour.filter((x) => x !== p).map((x) => x.key)
                                : [...tour.map((x) => x.key), p.key],
                            })
                          }
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {tour.length > 0 && (
                  <p className="mx-note">
                    {o.cursor
                      ? 'In the site’s order. The pointer clicks the link to each, in the nav or the footer.'
                      : 'In the site’s order, one fading into the next.'}
                  </p>
                )}
              </div>
            )}
            <p className="mx-note">
              {
                'Recorded as it scrolls, so what appears and moves on scroll plays too. Made in your browser: keep this tab open until it’s done.'
              }
            </p>
          </>
        )}
      </div>
      <Foot
        o={o}
        set={set}
        gif={gif}
        size={size}
        sum={sum}
        length
        trouble={
          <>
            {failed && (
              <p className="mx-note mx-bad">
                <Icon name="warn" />
                {failed}
              </p>
            )}
            {long && (
              <p className="mx-note mx-bad">
                That’s longer than {MOST_SECONDS / 60} minutes. Scroll faster.
              </p>
            )}
          </>
        }
      >
        <Go ready={ready} clear={false} gif={gif} canKeep={canKeep} go={go} />
      </Foot>
    </div>
  );
}

function MotionPanel({ asset, kind, canKeep, run }) {
  // A Rive file starts on what its full view plays (its artboard and what
  // plays on it), whatever was picked for another.
  const [o, setO] = useState(() => {
    const now = kind === 'rive' ? rivePlaying(asset.id) : null;
    return now
      ? { ...firstPick(kind), artboard: now.artboard, choice: now.choice }
      : firstPick(kind);
  });
  const set = (patch) =>
    setO((was) => {
      const now = { ...was, ...patch };
      last.set(kind, now);
      return now;
    });
  // What it is: a Lottie's animations, a Rive file's artboards, how far a
  // page scrolls at this shape.
  const [facts, setFacts] = useState(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let on = true;
    if (kind === 'lottie')
      readLottieOf(asset).then(
        (p) =>
          on &&
          setFacts({
            animations: p.animations.map((a) => ({
              id: a.id,
              ...lottieFacts(a.json),
            })),
            active: p.active,
          }),
        (e) => on && setFailed(e?.message || 'That animation didn’t load.'),
      );
    else if (kind === 'rive')
      import('./motionExport.js')
        .then((X) => X.riveContents(asset))
        .then(
          (boards) => on && setFacts({ boards }),
          (e) => on && setFailed(e?.message || 'That Rive file didn’t load.'),
        );
    return () => {
      on = false;
    };
    // A file's bytes never change under its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id, kind]);

  // What it's made of, as picked: its size, length and what plays.
  const gif = o.format === 'gif';
  const { short, fps } = sized(o);
  let made = null;
  if (kind === 'lottie' && facts) {
    const a =
      facts.animations.find((x) => x.id === (o.animation || facts.active)) ||
      facts.animations[0];
    made = {
      size: frameSize(o.shape === 'own' ? a.ratio : ratioOf(o.shape), short),
      seconds: a.seconds * o.plays,
      own: a,
    };
  } else if (kind === 'rive' && facts) {
    const board =
      facts.boards.find((b) => b.name === o.artboard) || facts.boards[0];
    const choice =
      board?.choices.find(
        (c) => c.kind === o.choice?.kind && c.name === o.choice?.name,
      ) ||
      board?.choices[0] ||
      null;
    // An animation plays so many times; a state machine runs so long.
    const once =
      choice?.kind === 'animation' && choice.seconds > 0 ? choice.seconds : 0;
    const ratio = o.shape === 'own' ? board?.ratio || null : ratioOf(o.shape);
    made = {
      size: frameSize(ratio || 1, short),
      seconds: once ? once * o.plays : o.seconds,
      artboard: board?.name || null,
      choice,
      once,
      board,
    };
  }
  const long = made?.seconds > MOST_SECONDS;
  const clear = o.back === 'clear';
  const ready = !!made && made.seconds != null && !failed && !long;
  const est =
    ready && !gif ? bytesFor(made.size.w, made.size.h, fps, made.seconds) : 0;
  const go = (how) => ready && run(how, { ...o, short, fps }, made);

  const sum =
    made?.seconds != null
      ? `${clock(made.seconds)} · ${gif ? `GIF${clear ? ', see-through' : ''}` : clear ? 'WebM, see-through' : est ? `about ${mb(est)}` : 'MP4'}`
      : failed
        ? '–'
        : 'Measuring…';
  return (
    <div className="mx-b">
      <div className="mx-head">
        <b className="mx-h">Export video</b>
        <Pick
          label="Shape"
          value={o.shape}
          items={shapeItems(MOTION_SHAPES)}
          onPick={(v) => set({ shape: v })}
          wide={180}
          end
        />
        <Pick
          label="Format"
          value={o.format || 'mp4'}
          items={FORMAT_ITEMS}
          onPick={(v) => set({ format: v })}
          wide={130}
          end
        />
      </div>
      <div className="mx-body">
        {kind === 'lottie' && facts?.animations.length > 1 && (
          <label className="mx-row">
            <span className="mx-k">Animation</span>
            <select
              className="input mx-pick"
              value={o.animation || facts.active}
              onChange={(e) => set({ animation: e.target.value })}
            >
              {facts.animations.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name || a.id}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === 'rive' && made?.board && (
          <>
            {facts.boards.length > 1 && (
              <label className="mx-row">
                <span className="mx-k">Artboard</span>
                <select
                  className="input mx-pick"
                  value={made.artboard}
                  onChange={(e) =>
                    set({ artboard: e.target.value, choice: null })
                  }
                >
                  {facts.boards.map((b) => (
                    <option key={b.name} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {made.board.choices.length > 1 && (
              <label className="mx-row">
                <span className="mx-k">Plays</span>
                <select
                  className="input mx-pick"
                  value={
                    made.choice ? `${made.choice.kind}:${made.choice.name}` : ''
                  }
                  onChange={(e) => {
                    const c = made.board.choices.find(
                      (x) => `${x.kind}:${x.name}` === e.target.value,
                    );
                    if (c) set({ choice: { kind: c.kind, name: c.name } });
                  }}
                >
                  {made.board.choices.map((c) => (
                    <option
                      key={`${c.kind}:${c.name}`}
                      value={`${c.kind}:${c.name}`}
                    >
                      {c.kind === 'machine'
                        ? `${c.name} · state machine`
                        : `${c.name} · animation`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        {kind === 'lottie' && (
          <Seg
            label="Plays"
            items={PLAYS.map((v) => [v, `${v}×`])}
            value={o.plays}
            onPick={(v) => set({ plays: v })}
          />
        )}
        {kind === 'rive' &&
          made &&
          (made.once ? (
            <Seg
              label="Plays"
              items={PLAYS.map((v) => [v, `${v}×`])}
              value={o.plays}
              onPick={(v) => set({ plays: v })}
            />
          ) : (
            <Seg
              label="Length"
              items={RIVE_LENGTHS.map((v) => [v, `${v} s`])}
              value={o.seconds}
              onPick={(v) => set({ seconds: v })}
            />
          ))}
        <Seg
          label="Background"
          items={BACKS.map(([v, l]) => [
            v,
            l,
            v === 'clear' ? 'See-through' : '',
          ])}
          value={o.back}
          onPick={(v) => set({ back: v })}
        />
        <p className="mx-note">
          {gif
            ? 'A GIF loops by itself, wherever a picture shows: a README, Dribbble, a doc.'
            : clear
              ? 'See-through where nothing’s drawn: a WebM, for sites, apps and video editors.'
              : 'Drawn frame by frame from the animation, sharp at any size. Made in your browser: nothing is spent.'}
        </p>
      </div>
      <Foot
        o={o}
        set={set}
        gif={gif}
        size={made?.size || null}
        sum={sum}
        trouble={
          <>
            {failed && (
              <p className="mx-note mx-bad">
                <Icon name="warn" />
                {failed}
              </p>
            )}
            {long && (
              <p className="mx-note mx-bad">
                That’s longer than {MOST_SECONDS / 60} minutes. Pick a shorter
                length.
              </p>
            )}
          </>
        }
      >
        <Go ready={ready} clear={clear} gif={gif} canKeep={canKeep} go={go} />
      </Foot>
    </div>
  );
}
