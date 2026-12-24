import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon, useUI } from '../ui.jsx';
import { bytes } from '../../data/fileSizes.js';
import * as E from './edit.js';
import { drawFrame, textLayout } from './frame.js';
import {
  GROUPS,
  INSERTS,
  OWN_ACCEPT,
  itemOf,
  kitUrl,
  ownBroll,
  ownGraphics,
  ownTakes,
} from './inserts.js';
import { carrying } from './Timeline.jsx';
import { recItem } from './record.js';

/* The video editor's Insert tab (MediaPanel.jsx): everything that goes in
   an edit that isn't the canvas's own media (inserts.js), in sections as
   Figma's assets are, each a grid of previews two to a row. Words, shapes
   and transitions are drawn by the code that draws the video (frame.js),
   so what's picked is what plays; graphics and B-roll show themselves (a
   video plays while hovered). The canvas's own transparent-capable pictures (PNG, SVG, WebP, GIF: a logo)
   come first among the graphics, going over the video as they do, and
   the B-roll of theirs already in this edit first among the B-roll. A
   click adds one at the playhead (a transition goes on the cut nearest
   it), or it's dragged onto the timeline or the frame. Draw starts a pen
   on the frame. Graphics and B-roll start with Upload: this person's own
   files, picked or dropped there, go into the library and onto the canvas
   beside the edit, then over the video at the playhead (ops.upload).
   Scenes come first: Fil's own HTML motion design, each tile its picture,
   playing for real (the page itself, in a frame of its own) while
   hovered, going over the video as B-roll does. */

const F = E.frameOf('16:9');
const FAKE_BG = 'kit:1/art/ridges.jpg';
const FAKE_A = 'kit:1/art/lake.jpg',
  FAKE_B = 'kit:1/art/room.jpg';
// Words searched for that aren't in an insert's name.
const ALSO = {
  camera:
    'webcam record recording face selfie yourself bubble corner picture in picture',
  'talking-head':
    'camera webcam record recording face selfie yourself full frame presenter',
  voice:
    'voice voiceover narration microphone mic record recording audio sound',
  screen: 'screen recording record capture tab window desktop demo walkthrough',
  'screen-camera':
    'screen recording record capture tab window desktop demo walkthrough webcam camera loom',
  'blur-box': 'hide password email censor private',
  pixelate: 'hide password email censor mosaic private',
  solid: 'cover hide password redact rectangle',
  spotlight: 'focus dim highlight',
  highlight: 'marker',
  box: 'rectangle square outline frame',
  circle: 'ellipse oval',
  ring: 'circle scribble',
  scrawl: 'arrow scribble',
  underline: 'line',
  pen: 'draw pencil freehand scribble',
  subscribe: 'youtube button',
  subscribed: 'youtube button',
  like: 'thumbs button',
  bell: 'notification',
  link: 'description arrow',
  cursor: 'pointer mouse',
  thumbs: 'like emoji',
  fire: 'emoji hot',
  heart: 'emoji love',
  sparkles: 'emoji stars',
};

// Pictures previews draw from, loaded once.
const pics = new Map();
const picSubs = new Set();
function picOf(id) {
  let p = pics.get(id);
  if (!p) {
    p = { img: null };
    pics.set(id, p);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      p.img = img;
      picSubs.forEach((f) => f());
    };
    img.src = kitUrl(id);
  }
  return p.img;
}
const fontsIn = new Set();

/** A preview drawn by `paint(ctx, W, H, t)` on a canvas `w` wide (16:9),
    at time `still`, or played from `from` to `to` over and over while
    `live`. Drawn again once pictures and fonts arrive. */
const Pre = memo(function Pre({ paint, still, from, to, live, fonts }) {
  const ref = useRef(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const f = () => setTick((n) => n + 1);
    picSubs.add(f);
    for (const font of fonts || [])
      if (!fontsIn.has(font) && document.fonts?.load)
        document.fonts.load(font).then(
          () => {
            fontsIn.add(font);
            f();
          },
          () => {},
        );
    return () => picSubs.delete(f);
  }, [fonts]);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = (t) => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.max(2, Math.round((r.width || 120) * dpr)),
        H = Math.max(2, Math.round((r.height || 68) * dpr));
      if (cv.width !== W) cv.width = W;
      if (cv.height !== H) cv.height = H;
      paint(cv.getContext('2d'), W, H, t);
    };
    if (!live || to == null) {
      draw(still);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const span = to - from;
    const loop = (now) => {
      const k = ((now - t0) / 1000) % (span + 0.5);
      draw(from + Math.min(span, k));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paint, still, from, to, live, tick]);
  return <canvas ref={ref} className="ve-ins-cv" aria-hidden="true" />;
});

// A dark frame, lit a little from above (as caption looks are drawn on).
function backdrop(ctx, W, H) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#3a4150');
  g.addColorStop(1, '#14161b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const r = ctx.createRadialGradient(W * 0.75, 0, 0, W * 0.75, 0, W * 0.8);
  r.addColorStop(0, 'rgba(255, 214, 170, 0.18)');
  r.addColorStop(1, 'rgba(255, 214, 170, 0)');
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, W, H);
}
const mediaOf = (c) => {
  const img = picOf(c.asset);
  return img ? { img, w: img.naturalWidth, h: img.naturalHeight } : null;
};

let measurer = null;
const measure = () =>
  (measurer ||= document.createElement('canvas').getContext('2d'));

// Words in a look, as big as fit the preview, where the look puts them.
function textPaint(it) {
  const set = E.TEXT_STYLES[it.style]?.set || {};
  return (ctx, W, H, t) => {
    backdrop(ctx, W, H);
    let c = {
      id: 'w',
      track: 't1',
      kind: 'text',
      at: 0,
      dur: 3,
      ...set,
      text: it.text,
    };
    const L = textLayout(measure(), c, F);
    const k = Math.min((F.w * 0.86) / L.bw, (F.h * 0.42) / L.bh, 3.2);
    c = { ...c, size: (c.size || 96) * k };
    drawFrame(ctx, { ...E.newEdit(), bg: 'transparent', clips: [c] }, t, {
      W,
      H,
      media: () => null,
    });
  };
}
// A shape over a picture (so a blur has something to blur).
function shapePaint(it) {
  return (ctx, W, H, t) => {
    const set = { ...it.set };
    if (set.shape === 'pen')
      Object.assign(set, { w: 760, h: 380, pts: [PEN_SAMPLE] });
    // As big as fits the preview, its line a little bolder.
    const line = set.shape === 'line' || set.shape === 'arrow';
    const k = Math.min(
      (F.w * 0.62) / (set.w || 640),
      line ? 9 : (F.h * 0.62) / (set.h || 360),
    );
    if (set.sw) set.sw *= Math.min(k, 1.9);
    const edit = {
      ...E.newEdit(),
      tracks: [
        { id: 's1', kind: 'shape' },
        { id: 'i1', kind: 'image' },
      ],
      clips: [
        // The picture under it dimmed, so lines read on it.
        {
          id: 'bg',
          track: 'i1',
          kind: 'image',
          asset: FAKE_BG,
          at: 0,
          dur: 9,
          opacity: 0.62,
        },
        {
          id: 'sh',
          track: 's1',
          kind: 'shape',
          at: 0,
          dur: 9,
          ...set,
          w: (set.w || 640) * k,
          h: (set.h || 360) * k,
          anOut: undefined,
        },
      ],
    };
    drawFrame(ctx, edit, t, { W, H, media: mediaOf });
  };
}
const PEN_SAMPLE = [
  0.02, 0.62, 0.12, 0.4, 0.25, 0.3, 0.36, 0.5, 0.42, 0.75, 0.55, 0.82, 0.66,
  0.6, 0.72, 0.32, 0.84, 0.18, 0.98, 0.3,
];
// A placeholder to record into, where it goes, over a picture.
function recPaint(it) {
  const item = recItem(it.rec, F, it.shape, { withCam: it.withCam });
  const edit = {
    ...E.newEdit(),
    tracks: [
      { id: 'v8', kind: 'video' },
      { id: 'v9', kind: 'video' },
      { id: 'i1', kind: 'image' },
    ],
    clips: [
      {
        id: 'bg',
        track: 'i1',
        kind: 'image',
        asset: FAKE_A,
        at: 0,
        dur: 9,
        opacity: 0.85,
      },
      {
        id: 'rc',
        track: 'v9',
        kind: 'video',
        rec: it.rec,
        ar: 16 / 9,
        at: 0,
        dur: 9,
        ...item.set,
      },
      ...(item.cam
        ? [
            {
              id: 'rk',
              track: 'v8',
              kind: 'video',
              rec: 'cam',
              ar: 16 / 9,
              at: 0,
              dur: 9,
              ...item.cam.set,
            },
          ]
        : []),
    ],
  };
  return (ctx, W, H, t) =>
    drawFrame(ctx, edit, t, { W, H, media: mediaOf, marks: true });
}
// Two scenes and the transition between them.
function transPaint(type) {
  const edit = {
    ...E.newEdit(),
    clips: [
      { id: 'a', track: 'i1', kind: 'image', asset: FAKE_A, at: 0, dur: 2 },
      {
        id: 'b',
        track: 'i1',
        kind: 'image',
        asset: FAKE_B,
        at: 2,
        dur: 2,
        trans: { type, dur: 1 },
      },
    ],
  };
  return (ctx, W, H, t) => drawFrame(ctx, edit, t, { W, H, media: mediaOf });
}

const RECENT = 'fil.ve.ins.closed';
const loadClosed = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(RECENT)) || []);
  } catch {
    return new Set();
  }
};

const insertItem = (it, frame) =>
  it.own ? { ...it.own, set: { ...it.own.set } } : itemOf(it, { frame });

/* Uploads on their way, by group ({ i, n, file, name, kind, src, sent,
   total }), kept here so a tile shows its own when the tab's opened again. */
const ups = new Map();
const upSubs = new Set();
const tellUps = () => upSubs.forEach((f) => f());
// What each Upload is for.
const UP_WHAT = { graphics: 'Your logo', broll: 'Your footage' };
const UP_WRONG = {
  graphics: 'Graphics are PNG, SVG, WebP or GIF pictures.',
  broll: 'B-roll is an MP4, WebM or MOV video, or a PNG, JPEG or WebP picture.',
};
// Searched for, an Upload shows.
const UP_WORDS = {
  graphics: 'upload yours own mine logo file picture png svg',
  broll: 'upload yours own mine footage video picture file cutaway',
};
/** Files `files` up through Upload `g` (ops.upload): its tile shows each
    as it goes. */
async function send(upload, g, files, toast) {
  if (ups.has(g)) return;
  const ok = files.filter((f) => ownTakes(g, f.type));
  if (!ok.length) return toast(UP_WRONG[g], { quiet: true });
  const show = ({ i, n, file, sent, total }) => {
    const was = ups.get(g);
    const same = was?.file === file;
    if (was && !same) URL.revokeObjectURL(was.src);
    const src = same ? was.src : URL.createObjectURL(file);
    ups.set(g, {
      i,
      n,
      file,
      name: file.name,
      kind: file.type.startsWith('video/') ? 'video' : 'image',
      src,
      sent,
      total,
    });
    tellUps();
  };
  try {
    await upload.send(ok, g, show);
  } finally {
    const was = ups.get(g);
    if (was) URL.revokeObjectURL(was.src);
    ups.delete(g);
    tellUps();
  }
}

export default function InsertTab({ ops, pen, library = [], edit, upload }) {
  const { toast } = useUI();
  const [q, setQ] = useState('');
  const [, setUpTick] = useState(0);
  const fileRef = useRef(null),
    pickFor = useRef('graphics');
  useEffect(() => {
    let raf = 0;
    const f = () =>
      (raf ||= requestAnimationFrame(
        () => ((raf = 0), setUpTick((n) => n + 1)),
      ));
    upSubs.add(f);
    return () => {
      upSubs.delete(f);
      cancelAnimationFrame(raf);
    };
  }, []);
  const pick = (g) => {
    const el = fileRef.current;
    if (!el) return;
    pickFor.current = g;
    el.accept = OWN_ACCEPT[g];
    el.value = '';
    el.click();
  };
  const [closed, setClosed] = useState(loadClosed);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    try {
      localStorage.setItem(RECENT, JSON.stringify([...closed]));
    } catch {
      /* private window */
    }
  }, [closed]);
  const want = q.trim().toLowerCase();
  const own = useMemo(() => ownGraphics(library), [library]);
  const broll = useMemo(() => ownBroll(edit, library), [edit, library]);
  const groups = useMemo(
    () =>
      GROUPS.map(([g, label]) => ({
        g,
        label,
        // Upload first in graphics and B-roll (while this person can add).
        up: !!upload && !!UP_WORDS[g] && (!want || UP_WORDS[g].includes(want)),
        list: [
          ...(g === 'graphics' ? own : g === 'broll' ? broll : []),
          ...INSERTS,
        ].filter(
          (it) =>
            it.group === g &&
            !it.hidden &&
            (!want ||
              `${it.label} ${label} ${ALSO[it.id] || ''} ${it.also || ''} ${it.own ? 'yours own mine' : ''}`
                .toLowerCase()
                .includes(want)),
        ),
      })).filter((x) => x.list.length || x.up),
    [want, own, broll, upload],
  );
  const toggle = (g) =>
    setClosed((s) => {
      const n = new Set(s);
      n.has(g) ? n.delete(g) : n.add(g);
      return n;
    });
  const add = (it) => {
    if (it.trans) return ops.transitionAt(it.trans);
    // A recording: its placeholder at the playhead and its recorder at once.
    if (it.way && ops.recordWay) return ops.recordWay(it.way);
    if (it.pen)
      return ops.setPen(pen ? null : { stroke: it.set.stroke, sw: it.set.sw });
    ops.insert(insertItem(it, E.frameOf(edit?.ratio)));
  };
  const start = (e, it) => {
    if (it.trans) {
      carrying.trans = it.trans;
      e.dataTransfer.setData('application/x-fil-trans', it.trans);
    } else {
      const item = insertItem(it, E.frameOf(edit?.ratio));
      carrying.item = {
        kind: item.kind,
        dur: it.dur || it.len || (item.kind === 'image' ? E.IMAGE_DUR : 3),
      };
      e.dataTransfer.setData('application/x-fil-clip', JSON.stringify(item));
    }
    e.dataTransfer.effectAllowed = 'copy';
  };
  const end = () => {
    carrying.item = null;
    carrying.trans = null;
  };
  return (
    <div className="dz-left-in ve-ins">
      <div className="ve-ins-search">
        <Icon name="search" />
        <input
          type="search"
          value={q}
          placeholder="Search inserts"
          aria-label="Search inserts"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              if (q) setQ('');
              else e.currentTarget.blur();
            }
          }}
        />
      </div>
      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files || [])];
          e.target.value = '';
          if (files.length && upload)
            send(upload, pickFor.current, files, toast);
        }}
      />
      <div className="dz-left-b ve-ins-b">
        {groups.map(({ g, label, list, up }) => {
          const open = want || !closed.has(g);
          return (
            <section key={g} className="ve-ins-sec">
              <button
                type="button"
                className="ve-ins-h"
                aria-expanded={!!open}
                onClick={() => !want && toggle(g)}
              >
                <Icon name={open ? 'chev-d' : 'chev-r'} />
                <b>{label}</b>
                <span>{list.length}</span>
              </button>
              {open && (
                <div className="ve-ins-grid">
                  {up && (
                    <UploadTile
                      g={g}
                      up={ups.get(g)}
                      max={upload.max}
                      onPick={() => pick(g)}
                      onFiles={(files) => send(upload, g, files, toast)}
                    />
                  )}
                  {list.map((it, i) => [
                    // Scenes by family, each named where it starts (when
                    // there's more than one).
                    it.family &&
                      it.family !== list[i - 1]?.family &&
                      list.some((x) => x.family && x.family !== it.family) && (
                        <span key={`fam-${it.family}`} className="ve-ins-fam">
                          {it.family}
                        </span>
                      ),
                    <Tile
                      key={it.id}
                      it={it}
                      live={hover === it.id}
                      on={it.pen && !!pen}
                      onHover={(on) =>
                        setHover((h) => (on ? it.id : h === it.id ? null : h))
                      }
                      onAdd={() => add(it)}
                      onDrag={(e) => start(e, it)}
                      onDragEnd={end}
                    />,
                  ])}
                </div>
              )}
            </section>
          );
        })}
        {!groups.length && (
          <p className="ve-none">
            Nothing called “{q.trim()}”. Try box, blur, arrow or subscribe.
          </p>
        )}
      </div>
    </div>
  );
}

// The placeholder's words.
const REC_FONTS = ['600 30px "Inter"', '500 24px "Inter"'];
// Graphics drawn smaller in their tiles, to sit with the rest.
const TILE_SIZE = { cursor: 0.62 };

const TIP = {
  record: 'Record at the playhead',
  scenes:
    'Add over the video at the playhead, as B-roll, or drag onto the timeline. Change its words, colours, light or dark and fonts in the inspector.',
  text: 'Add at the playhead, or drag onto the timeline',
  graphics:
    'Add over the video at the playhead, or drag onto the frame or the timeline',
  broll: 'Add over the video at the playhead, or drag onto the timeline',
  shapes: 'Add at the playhead, or drag onto the frame or the timeline',
  transitions: 'Add to the cut nearest the playhead, or drag onto a cut',
};

const Tile = memo(function Tile({
  it,
  live,
  on,
  onHover,
  onAdd,
  onDrag,
  onDragEnd,
}) {
  // A video of yours without a poster (yet) shows its first frame.
  const [noPoster, setNoPoster] = useState(false);
  const paint = useMemo(
    () =>
      it.group === 'text'
        ? textPaint(it)
        : it.group === 'shapes'
          ? shapePaint(it)
          : it.trans
            ? transPaint(it.trans)
            : it.rec && it.rec !== 'mic'
              ? recPaint(it)
              : null,
    [it],
  );
  const fonts = useMemo(
    () =>
      it.group === 'text'
        ? [
            `${E.TEXT_STYLES[it.style]?.set.weight || 400} 48px "${E.TEXT_STYLES[it.style]?.set.font || 'Inter'}"`,
          ]
        : null,
    [it],
  );
  const anim = it.set?.anInDur ?? (it.group === 'text' ? 0.5 : 0);
  let pre;
  if (it.group === 'text')
    pre = (
      <Pre
        paint={paint}
        still={1.4}
        from={0}
        to={1.6}
        live={live}
        fonts={fonts}
      />
    );
  else if (it.group === 'shapes')
    pre = (
      <Pre
        paint={paint}
        still={2}
        from={0}
        to={Math.max(0.8, anim + 0.8)}
        live={live && anim > 0}
      />
    );
  else if (it.trans)
    pre = <Pre paint={paint} still={1.86} from={1.1} to={2.9} live={live} />;
  else if (it.rec === 'mic')
    pre = (
      <span className="ve-ins-gfx ve-ins-voice" aria-hidden="true">
        <Icon name="mic" />
      </span>
    );
  else if (it.rec)
    pre = (
      <>
        <Pre paint={paint} still={1} fonts={REC_FONTS} />
      </>
    );
  else if (it.group === 'graphics')
    pre = (
      <span
        className="ve-ins-gfx"
        style={TILE_SIZE[it.id] ? { '--s': TILE_SIZE[it.id] } : undefined}
      >
        <img
          src={it.own ? it.src : kitUrl(it.file)}
          alt=""
          draggable="false"
          loading="lazy"
          decoding="async"
        />
      </span>
    );
  else if (it.group === 'broll')
    pre = (
      <>
        {it.own && (!it.src || noPoster) ? (
          <video
            className="ve-ins-cover"
            src={it.url}
            muted
            preload="metadata"
            playsInline
          />
        ) : (
          <img
            className="ve-ins-cover"
            src={it.own ? it.src : kitUrl(it.thumb)}
            alt=""
            draggable="false"
            loading="lazy"
            decoding="async"
            onError={
              it.own && it.kind === 'video'
                ? () => setNoPoster(true)
                : undefined
            }
          />
        )}
        {it.kind === 'video' && live && (
          <video
            className="ve-ins-cover"
            src={it.own ? it.url : kitUrl(it.file)}
            muted
            autoPlay
            loop
            playsInline
          />
        )}
        {it.kind === 'video' && (
          <em className="ve-ins-len">
            <Icon name="play" />
            {it.len > 0 && E.lengthLabel(it.len)}
          </em>
        )}
      </>
    );
  else if (it.group === 'scenes')
    pre = (
      <>
        <img
          className="ve-ins-cover"
          src={kitUrl(it.thumb)}
          alt=""
          draggable="false"
          loading="lazy"
          decoding="async"
        />
        {/* The scene itself while hovered: its page, sandboxed, at the
            tile's size (scenes size everything to their stage). */}
        {live && (
          <iframe
            className="ve-ins-cover ve-ins-scene"
            src={kitUrl(it.file)}
            sandbox="allow-scripts"
            title={it.label}
            tabIndex={-1}
            aria-hidden="true"
          />
        )}
        <em className="ve-ins-len">
          <Icon name="play" />
          {E.lengthLabel(it.len)}
        </em>
      </>
    );
  return (
    <div
      className={'ve-ins-tile g-' + it.group + (on ? ' on' : '')}
      role="button"
      tabIndex={0}
      aria-pressed={it.pen ? !!on : undefined}
      draggable={!it.pen}
      onDragStart={onDrag}
      onDragEnd={onDragEnd}
      onClick={onAdd}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onAdd();
        }
      }}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      data-tip={
        it.pen
          ? on
            ? 'Stop drawing'
            : 'Draw on the frame with the pen'
          : TIP[it.group]
      }
    >
      <span className="ve-ins-pre">
        {pre}
        {it.pen && on && <i className="ve-ins-on">Drawing</i>}
      </span>
      <span className="ve-ins-name">
        <span className="lv-ellipsis">{it.label}</span>
        {it.own && <small>Yours</small>}
      </span>
    </div>
  );
});

/** Upload, first in graphics (`g`) and B-roll: picks files (`onPick`) or
    takes them dropped on it (`onFiles`), then shows the one going up (`up`)
    with how far it's got. `max`: the largest file kept. */
const UploadTile = memo(function UploadTile({ g, up, max, onPick, onFiles }) {
  const [over, setOver] = useState(false);
  const busy = !!up;
  const pct =
    up && up.sent != null && up.total > 0
      ? Math.min(100, Math.floor((up.sent / up.total) * 100))
      : null;
  const adding = pct === 100;
  const go = () => !busy && onPick();
  return (
    <div
      className={
        've-ins-tile ve-ins-up' + (over ? ' over' : '') + (busy ? ' busy' : '')
      }
      role="button"
      tabIndex={0}
      aria-disabled={busy || undefined}
      aria-label={
        busy
          ? `Uploading ${up.name}`
          : g === 'graphics'
            ? 'Upload a graphic'
            : 'Upload B-roll'
      }
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          go();
        }
      }}
      onDragOver={(e) => {
        if (busy || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={(e) =>
        !e.currentTarget.contains(e.relatedTarget) && setOver(false)
      }
      onDrop={(e) => {
        setOver(false);
        if (busy || !e.dataTransfer.files?.length) return;
        e.preventDefault();
        e.stopPropagation();
        onFiles([...e.dataTransfer.files]);
      }}
      data-tip={
        busy
          ? null
          : `${g === 'graphics' ? 'A PNG, SVG, WebP or GIF of yours (a logo), over the video' : 'Videos or pictures of yours, over the video'} at the playhead${max ? `, up to ${bytes(max)} each` : ''}. Or drop files here`
      }
    >
      <span className="ve-ins-pre">
        {busy ? (
          <>
            {up.kind === 'video' ? (
              <video
                className="ve-ins-cover"
                src={up.src}
                muted
                preload="metadata"
                playsInline
              />
            ) : g === 'graphics' ? (
              <span className="ve-ins-gfx">
                <img src={up.src} alt="" draggable="false" />
              </span>
            ) : (
              <img
                className="ve-ins-cover"
                src={up.src}
                alt=""
                draggable="false"
              />
            )}
            <span className="ve-ins-up-veil" />
            <b className="ve-ins-up-pct">
              {adding ? 'Adding…' : pct != null ? `${pct}%` : 'Uploading…'}
            </b>
            <span
              className={'ve-ins-up-bar' + (pct == null ? ' wait' : '')}
              role="progressbar"
              aria-label={`Uploading ${up.name}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct ?? undefined}
            >
              <i style={pct != null ? { width: `${pct}%` } : undefined} />
            </span>
          </>
        ) : (
          <span className="ve-ins-up-in">
            <span className="ve-ins-up-ic">
              <Icon name="upload" />
            </span>
            <span>{over ? 'Drop to add' : UP_WHAT[g]}</span>
            {max && !over && <small>Up to {bytes(max)}</small>}
          </span>
        )}
      </span>
      <span className="ve-ins-name">
        <span className="lv-ellipsis">{busy ? up.name : 'Upload'}</span>
        {busy && (
          <small>
            {up.n > 1 ? `${up.i + 1} of ${up.n}` : bytes(up.file.size)}
          </small>
        )}
      </span>
    </div>
  );
});
