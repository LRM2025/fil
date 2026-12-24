import { fill, blurred } from './video/screenFx.js';
import { drawCursor } from './video/cursors.js';
import { deviceParts } from './deviceDrawings.js';
import { gradientOf } from './wallpapers.js';
import { NO_CANVAS_FILTER, filterCanvas, filterSteps } from './canvasFilter.js';
import {
  bareShadowOf,
  dimOf,
  dropOf,
  rgbaOf,
  styleScale,
  winOf,
} from './motionVideo.js';

/* A page's video in a frame (motionExport.js, MotionExport.jsx's preview):
   a background (a gradient, wallpapers.js; the video editor's screen look's
   own gradients and soft lights; a colour; the page itself blurred; or a
   picture or a video of the person's), each device from the front
   (deviceDrawings.js: what's behind its screen and what's in front of it,
   drawn once at the video's size from its vectors, so it's sharp at 4K),
   the page in its screen's own outline (a phone's status bar over its top
   in the page's colour), or with no device in the look's corners, hairline
   and shadow, and the cursor. Placed by motionVideo.js deviceLayout. */

const GROUND = { light: '#eceef2', dark: '#121317' };
const round = (ctx, b, r) => {
  ctx.beginPath();
  ctx.roundRect(
    b.x,
    b.y,
    b.w,
    b.h,
    Math.max(0, Math.min(r ?? b.r ?? 0, b.w / 2, b.h / 2)),
  );
};
const picture = (src, cors = false) =>
  new Promise((ok, no) => {
    const img = new Image();
    img.decoding = 'async';
    // (A library file is drawn on the video's canvas: asked for with CORS.)
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => ok(img);
    img.onerror = () => no(new Error('A picture for the frame didn’t load.'));
    img.src = src;
  });
// SVG `svg` drawn on a canvas its size (decoded once, drawn every frame).
async function rasterOf(svg, w, h) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = await picture(url);
    const c =
      typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(
            Math.max(1, Math.ceil(w)),
            Math.max(1, Math.ceil(h)),
          )
        : Object.assign(document.createElement('canvas'), {
            width: Math.ceil(w),
            height: Math.ceil(h),
          });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}
// A screen's outline (deviceDrawings.js `screen`): a path's own, or its
// rounded rectangle's.
function outlineOf(screen) {
  const d = /\sd="([^"]+)"/.exec(screen.path)?.[1];
  if (d) return { d };
  return { rect: [screen.x, screen.y, screen.w, screen.h, screen.r || 0] };
}

// A video of the person's for the background: muted, looping as the
// export's clock goes (backdropAt).
function footage(src) {
  return new Promise((ok, no) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadeddata = () => ok(v);
    v.onerror = () => no(new Error('The background video didn’t load.'));
    v.src = src;
  });
}

/** What a frame needs drawn ahead, for parts `parts` in look `look` (its
    devices' finishes `fins`, its background, its shadow; `media`, { url,
    kind: 'image' or 'video' }, when the background's 'media'), the browser
    saying `title`: { kits (each part's drawing, behind and in front of
    its screen, or null), media (the person's picture or video, or
    null) }. `scale`: the video's points to
    pixels (styleScale), for a drop shadow (`look.drop`, dropOf's) cast by
    each device's outline in place of its own. */
export async function prepareFrames(
  parts,
  look,
  { title = '', scale = 1 } = {},
) {
  const drop = dropOf(look.drop);
  const m = look.back === 'media' && look.media?.url ? look.media : null;
  const [kits, media] = await Promise.all([
    Promise.all(
      parts.map(async (p, i) => {
        if (p.kind === 'none') return null;
        const dark = look.theme === 'dark';
        const type =
          p.fam === 'browser'
            ? dark
              ? 'browser-dark'
              : 'browser-light'
            : p.kit;
        const fin =
          p.fam === 'browser' ? (dark ? 'dark' : 'light') : look.fins?.[p.fam];
        const d = deviceParts(type, {
          fin,
          address: title,
          uid: `k${i}`,
          glass: p.fam === 'browser' && !!look.glass,
        });
        // A device's units per point of the video.
        const unit = scale / (p.k || 1);
        const reach = drop?.on
          ? (Math.max(Math.abs(drop.x), Math.abs(drop.y)) +
              drop.blur +
              Math.max(0, drop.spread)) *
            unit
          : 0;
        const pad = Math.max(0.2 * Math.max(d.w, d.h), reach);
        const W = (d.w + 2 * pad) * p.k,
          H = (d.h + 2 * pad) * p.k;
        const cast = drop
          ? drop.on && drop.opacity > 0
            ? dropFilter(`dsh${i}`, drop, unit)
            : ''
          : '';
        const doc = (body) =>
          `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${-pad} ${-pad} ${d.w + 2 * pad} ${d.h + 2 * pad}"><defs>${d.defs}${cast}</defs>${body}</svg>`;
        const shadow = drop
          ? cast
            ? `<g filter="url(#dsh${i})">${d.under}</g>`
            : ''
          : look.shadow > 0
            ? `<g opacity="${Math.min(1, look.shadow * 2).toFixed(3)}">${d.shadow}</g>`
            : '';
        const [under, over] = await Promise.all([
          rasterOf(doc(shadow + d.under), W, H),
          d.over ? rasterOf(doc(d.over), W, H) : null,
        ]);
        return {
          under,
          over,
          pad,
          outline: outlineOf(d.screen),
          glass: p.fam === 'browser' && look.glass ? d.bar : null,
        };
      }),
    ),
    m ? (m.kind === 'video' ? footage(m.url) : picture(m.url, true)) : null,
  ]);
  return { kits, media, blurs: new Map() };
}

/** The person's background video at `t` seconds of the export (looping),
    ready to draw: before each frame's drawFrame. */
export async function backdropAt(prepared, t) {
  const v = prepared?.media;
  if (!(v instanceof HTMLVideoElement) || !(v.duration > 0)) return;
  const at = t % v.duration;
  if (Math.abs(v.currentTime - at) < 1e-3 && v.readyState >= 2) return;
  await new Promise((ok) => {
    const done = () => {
      v.removeEventListener('seeked', done);
      clearTimeout(late);
      ok();
    };
    const late = setTimeout(done, 1500);
    v.addEventListener('seeked', done);
    v.currentTime = at;
  });
}

// Picture `img` covering `W` × `H` from its middle.
function cover(ctx, img, W, H, x = 0, y = 0, w = W, h = H) {
  const iw = img.videoWidth || img.naturalWidth || img.width,
    ih = img.videoHeight || img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const k = Math.max(w / iw, h / ih);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    img,
    x + (w - iw * k) / 2,
    y + (h - ih * k) / 2,
    iw * k,
    ih * k,
  );
}
// Picture `img` covering `W` × `H`, blurred `r` video pixels (a Gaussian's
// radius): made small, where the blur's a few pixels, blurred past its edges
// (so they don't fade in), and drawn back up.
function coverBlurred(ctx, img, W, H, r) {
  const f = Math.max(1, r / 4);
  const pad = Math.ceil(3 * (r / f));
  const w = Math.max(2, Math.round(W / f)),
    h = Math.max(2, Math.round(H / f));
  const c = Object.assign(document.createElement('canvas'), {
    width: w + 2 * pad,
    height: h + 2 * pad,
  });
  const g = c.getContext('2d');
  const blur = `blur(${(r / f).toFixed(2)}px)`;
  if (!NO_CANVAS_FILTER) g.filter = blur;
  cover(g, img, w, h, 0, 0, w + 2 * pad, h + 2 * pad);
  g.filter = 'none';
  if (NO_CANVAS_FILTER) filterCanvas(c, filterSteps(blur));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, pad, pad, w, h, 0, 0, W, H);
}

// A canvas kept for the Window background's blur, made again only when its
// size changes: one for each canvas drawn on. (One shared by all tainted
// the export: the panel's preview draws the page's picture, a link of
// another site's read without CORS, and a canvas it's drawn on stays
// unreadable for good, so the export's frames, drawn from that one, became
// "tainted" and no video could be made of them.)
const winPads = new WeakMap();
// The Window background: page picture `bmp` behind its frame, covering `W` ×
// `H` (`fit` 'fill') or all showing on dark (`fit` 'fit'), `zoom` % of that,
// moved `x` % of the width and `y` % of the height, blurred `r` video pixels:
// drawn small, blurred there, and back up (each frame, as the page plays), past
// its edges so the blur doesn't fade them in.
function windowBack(ctx, bmp, W, H, win, r) {
  ctx.fillStyle = '#0c0c0e';
  ctx.fillRect(0, 0, W, H);
  const iw = bmp?.naturalWidth || bmp?.width || 0,
    ih = bmp?.naturalHeight || bmp?.height || 0;
  if (!iw || !ih) return;
  const base =
    win.fit === 'fit' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih);
  const k = (base * win.zoom) / 100;
  const dw = iw * k,
    dh = ih * k;
  const dx = (W - dw) / 2 + (win.x / 100) * W,
    dy = (H - dh) / 2 + (win.y / 100) * H;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (r < 0.5) return ctx.drawImage(bmp, dx, dy, dw, dh);
  const f = Math.max(1, r / 4);
  const pad = Math.ceil(3 * (r / f));
  const w = Math.max(2, Math.round(W / f)),
    h = Math.max(2, Math.round(H / f));
  let winPad = winPads.get(ctx.canvas);
  if (!winPad || winPad.width !== w + 2 * pad || winPad.height !== h + 2 * pad)
    winPads.set(
      ctx.canvas,
      (winPad = Object.assign(document.createElement('canvas'), {
        width: w + 2 * pad,
        height: h + 2 * pad,
      })),
    );
  const g = winPad.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.filter = 'none';
  g.fillStyle = '#0c0c0e';
  g.fillRect(0, 0, winPad.width, winPad.height);
  const blur = `blur(${(r / f).toFixed(2)}px)`;
  if (!NO_CANVAS_FILTER) g.filter = blur;
  g.imageSmoothingEnabled = true;
  // (Covering, it reaches past the video's edges by the blur's own pad.)
  const over = win.fit === 'fill' ? (2 * pad * f) / Math.min(dw, dh) : 0;
  const ow = dw * (1 + over),
    oh = dh * (1 + over);
  g.drawImage(
    bmp,
    pad + (dx - (ow - dw) / 2) / f,
    pad + (dy - (oh - dh) / 2) / f,
    ow / f,
    oh / f,
  );
  g.filter = 'none';
  if (NO_CANVAS_FILTER) filterCanvas(winPad, filterSteps(blur));
  ctx.drawImage(winPad, pad, pad, w, h, 0, 0, W, H);
}

// Dim `d` ({ color, opacity }) over the whole background.
function dimOver(ctx, W, H, d) {
  if (!d || !(d.opacity > 0)) return;
  ctx.fillStyle = rgbaOf(d.color, d.opacity);
  ctx.fillRect(0, 0, W, H);
}

/** What's behind the frames, `W` × `H`: background `back` ('media': the
    person's picture or video, `media`; a gradient, wallpapers.js; a screen
    look background's id; a '#hex' colour; 'blur': page picture `bmp`
    blurred over it; 'window': page picture `bmp` as `win` has it,
    windowBack; or 'none': plain, a little darker than the theme's
    ground). The person's picture or video is blurred `blur` points (`blurs`:
    what's made once, kept) and dimmed `dim` ({ color, opacity }); the Window,
    by its own (`win`). */
export function drawBackdrop(
  ctx,
  back,
  W,
  H,
  {
    theme = 'light',
    bmp = null,
    media = null,
    blur = 0,
    blurs = null,
    win = null,
    dim = null,
  } = {},
) {
  if (back === 'window') {
    const w = winOf(win);
    windowBack(ctx, bmp, W, H, w, w.blur * styleScale(W, H));
    return dimOver(ctx, W, H, w.dim);
  }
  if (back === 'blur' && bmp)
    return blurred(ctx, W, H, { img: bmp, w: bmp.width, h: bmp.height });
  const pic = back === 'media' ? media : null;
  if (pic) {
    const r = Math.max(0, blur) * styleScale(W, H);
    if (r < 0.5) cover(ctx, pic, W, H);
    // A still one's blur made once; a video's each frame.
    else if (pic instanceof HTMLVideoElement || !blurs)
      coverBlurred(ctx, pic, W, H, r);
    else {
      const key = `${W}x${H}:${r.toFixed(2)}`;
      if (!blurs.has(key)) {
        const c = Object.assign(document.createElement('canvas'), {
          width: W,
          height: H,
        });
        coverBlurred(c.getContext('2d'), pic, W, H, r);
        blurs.set(key, c);
      }
      ctx.drawImage(blurs.get(key), 0, 0);
    }
    return dimOver(ctx, W, H, dimOf(dim));
  }
  const g = gradientOf(back);
  if (g) {
    // Top left to bottom right.
    const lg = ctx.createLinearGradient(0, 0, W, H);
    g.forEach((c, i) =>
      lg.addColorStop(g.length > 1 ? i / (g.length - 1) : 0, c),
    );
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  if (!back || back === 'none' || back === 'blur' || back === 'media') {
    ctx.fillStyle = GROUND[theme] || GROUND.light;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  fill(ctx, back, W, H);
}

// A glass browser's toolbar (Liquid Glass), `bar` ({ w, h, r } in the
// window's units) at the window's top: what's under it is the page, so it's
// the page's top mirrored up into it (where it meets the page, the same
// colours), blurred and brighter, under a light or `dark` tint, and a little
// of it carried down over the page's top edge. The kit's buttons go on it
// after. Drawn each frame, so it changes as the page scrolls under it.
function glassBar(
  ctx,
  part,
  bmp,
  bar,
  { dark = false, ground = '#ffffff' } = {},
) {
  const k = part.k,
    x = part.at.x,
    y = part.at.y;
  const bw = bar.w * k,
    bh = bar.h * k,
    r = bar.r * k;
  const sw = bmp ? bmp.naturalWidth || bmp.width : 0,
    sh0 = bmp ? bmp.naturalHeight || bmp.height : 0;
  // The page as wide as the window: how many of its pixels make the bar's
  // height (and a little more, for the blur to draw from).
  const per = sw ? sw / bw : 1;
  const blur = Math.max(2, bh * 0.42);
  const reach = bh + 2 * blur;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, [r, r, 0, 0]);
  ctx.clip();
  ctx.fillStyle = ground;
  ctx.fillRect(x, y, bw, bh);
  if (sw && sh0) {
    const sh = Math.min(sh0, reach * per);
    ctx.save();
    // (Mirrored at the bar's foot: the page's first rows meet it.)
    ctx.translate(x, y + bh);
    ctx.scale(1, -1);
    if (!NO_CANVAS_FILTER)
      ctx.filter = `blur(${blur.toFixed(1)}px) saturate(1.7) brightness(${dark ? 0.9 : 1.08})`;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bmp, 0, 0, sw, sh, -blur, 0, bw + 2 * blur, sh / per);
    ctx.restore();
    if (NO_CANVAS_FILTER) {
      // (No canvas filter here, Safari: made small and drawn back up.)
      const cw = 64,
        ch = Math.max(4, Math.round((cw * bh) / bw));
      const c = Object.assign(document.createElement('canvas'), {
        width: cw,
        height: ch,
      });
      c.getContext('2d').drawImage(ctx.canvas, x, y, bw, bh, 0, 0, cw, ch);
      ctx.drawImage(c, 0, 0, cw, ch, x, y, bw, bh);
    }
  }
  ctx.fillStyle = dark ? 'rgba(30, 30, 33, 0.56)' : 'rgba(250, 250, 252, 0.6)';
  ctx.fillRect(x, y, bw, bh);
  // Its foot: a hairline, lighter on glass than on a solid bar.
  ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
  ctx.fillRect(x, y + bh - Math.max(1, k * 0.2), bw, Math.max(1, k * 0.2));
  ctx.restore();
  // The page's top edge under it, softened as Safari's does.
  const g = ctx.createLinearGradient(0, y + bh, 0, y + bh + bh * 0.45);
  g.addColorStop(
    0,
    dark ? 'rgba(30, 30, 33, 0.22)' : 'rgba(250, 250, 252, 0.3)',
  );
  g.addColorStop(1, dark ? 'rgba(30, 30, 33, 0)' : 'rgba(250, 250, 252, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y + bh, bw, bh * 0.45);
}

/** Page picture `bmp` in part `part`'s screen (deviceLayout's), clipped to
    its outline (`kit`, prepareFrames'; a page with no frame, its rounded
    box), the band at its top in its colour (a phone's status bar in the
    page's own, `ground`). A picture of another shape (a preview's) covers
    the screen from its top. `view`: the part of the page's window shown
    (a push-in: { x, y, w, h } in its pixels), else all of it. `over`:
    another page's picture faded over it ({ bmp, a }: one page going into
    the next). */
export function drawPage(
  ctx,
  part,
  bmp,
  { ground = '#ffffff', kit = null, view = null, over = null } = {},
) {
  ctx.save();
  if (part.kind === 'none' || !kit) {
    round(ctx, part.body || part.screen);
    ctx.clip();
  } else {
    // The screen's own outline, in the device's units.
    const base = ctx.getTransform();
    ctx.translate(part.at.x, part.at.y);
    ctx.scale(part.k, part.k);
    const o = kit.outline;
    let path;
    if (o.d) path = new Path2D(o.d);
    else {
      path = new Path2D();
      path.roundRect(...o.rect.slice(0, 4), o.rect[4]);
    }
    ctx.clip(path);
    ctx.setTransform(base);
    const g = part.glass;
    ctx.fillStyle =
      part.statusColor === 'ground' ? ground : part.statusColor || ground;
    ctx.fillRect(g.x - 1, g.y - 1, g.w + 2, g.h + 2);
  }
  const { x, y, w, h } = part.screen;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const put = (pic, v) => {
    const bw = pic.naturalWidth || pic.width,
      bh = pic.naturalHeight || pic.height;
    if (bw && bh && Math.abs(bw / bh - w / h) > 0.02) {
      const k = Math.max(w / bw, h / bh);
      ctx.drawImage(pic, (bw - w / k) / 2, 0, w / k, h / k, x, y, w, h);
    } else if (v && part.lay?.w) {
      // (Drawn sharper than the screen, so a push-in stays sharp.)
      const q = bw / part.lay.w;
      ctx.drawImage(pic, v.x * q, v.y * q, v.w * q, v.h * q, x, y, w, h);
    } else ctx.drawImage(pic, x, y, w, h);
  };
  if (bmp) put(bmp, view);
  else {
    ctx.fillStyle = ground;
    ctx.fillRect(x, y, w, h);
  }
  if (over?.bmp && over.a > 0) {
    ctx.globalAlpha = Math.min(1, over.a);
    put(over.bmp, null);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// Drop shadow `d` (dropOf's) as an SVG filter on what casts it, in a
// device's units (`unit` of them a point): its outline grown or shrunk by
// the spread, blurred (Figma's blur is twice the Gaussian's deviation),
// moved and coloured.
function dropFilter(id, d, unit) {
  const f = (v) => (v * unit).toFixed(3);
  const s = d.spread * unit;
  const grow =
    Math.abs(s) > 0.001
      ? `<feMorphology in="SourceAlpha" operator="${s > 0 ? 'dilate' : 'erode'}" radius="${Math.abs(s).toFixed(3)}" result="g"/>`
      : '';
  return `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%" color-interpolation-filters="sRGB">${grow}<feGaussianBlur in="${grow ? 'g' : 'SourceAlpha'}" stdDeviation="${f(d.blur / 2)}"/><feOffset dx="${f(d.x)}" dy="${f(d.y)}" result="o"/><feFlood flood-color="${d.color}" flood-opacity="${(d.opacity / 100).toFixed(3)}"/><feComposite in2="o" operator="in"/></filter>`;
}
// A page with no frame: drop shadow `d` (dropOf's) under its box, cast by
// the box drawn far off the canvas so only its shadow lands (the box
// itself, grown by the spread, would show round the page).
function dropShadow(ctx, part, d, scale) {
  if (!d.on || !(d.opacity > 0)) return;
  const far = 4 * Math.max(ctx.canvas.width, ctx.canvas.height) + 1000;
  const g = d.spread * scale;
  const b = part.body;
  ctx.save();
  ctx.shadowColor = rgbaOf(d.color, d.opacity);
  ctx.shadowBlur = d.blur * scale;
  ctx.shadowOffsetX = d.x * scale + far;
  ctx.shadowOffsetY = d.y * scale;
  ctx.fillStyle = '#000';
  round(
    ctx,
    {
      x: b.x - g - far,
      y: b.y - g,
      w: Math.max(1, b.w + 2 * g),
      h: Math.max(1, b.h + 2 * g),
    },
    Math.max(0, (b.r || 0) + g),
  );
  ctx.fill();
  ctx.restore();
}
// A page with no frame on a background: the shadow under its box, cast as a
// recording's (motionVideo.js bareShadowOf; a canvas's shadowBlur is twice the
// Gaussian's radius).
function bareShadow(ctx, part, shadow, scale) {
  if (!(shadow > 0)) return;
  const sh = bareShadowOf(shadow, scale);
  ctx.save();
  ctx.shadowColor = sh.color;
  ctx.shadowBlur = 2 * sh.blur;
  ctx.shadowOffsetY = sh.y;
  ctx.fillStyle = '#000';
  round(ctx, part.body);
  ctx.fill();
  ctx.restore();
}
// Its hairline: 1 point of white at `opacity`, drawn on its outline and clipped
// to it (so half of it shows, inside).
function bareStroke(ctx, part, opacity, scale) {
  if (!(opacity > 0)) return;
  ctx.save();
  round(ctx, part.body);
  ctx.clip();
  round(ctx, part.body);
  ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, opacity).toFixed(3)})`;
  ctx.lineWidth = Math.max(1, scale);
  ctx.stroke();
  ctx.restore();
}

/** The cursor over part `part`'s page at its point (`c`: { x, y, shape
    ('arrow' or 'pointer'), press (0–1), ring (seconds since a click, or
    null) }, in page pixels), as big as a Mac's beside the page; where a
    push-in (`view`, drawPage's) has moved its point to. */
export function drawPointer(ctx, part, c, view = null) {
  if (!c) return;
  const s = part.s;
  const z = view && part.lay?.w ? part.lay.w / view.w : 1;
  const x = part.screen.x + (view ? (c.x - view.x) * z : c.x) * s,
    y = part.screen.y + (view ? (c.y - view.y) * z : c.y) * s;
  if (c.ring != null && c.ring < 0.5) {
    const k = c.ring / 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, (8 + 22 * k) * s, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.9 * (1 - k)).toFixed(3)})`;
    ctx.lineWidth = 3 * s;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 6 * s;
    ctx.stroke();
    ctx.restore();
  }
  drawCursor(
    ctx,
    c.shape === 'pointer' ? 'pointer' : 'arrow',
    x,
    y,
    s * 1.15,
    1,
    { style: 'mac', press: c.press || 0 },
  );
}

/** One frame of the video: the backdrop, each part's device behind its
    screen, its page (`bmps` by part, in order), what's in front of it, and
    the cursor on the first. `prepared`: prepareFrames'. `views`: by part,
    the part of its page's window a push-in shows (drawPage's), or null;
    `fade`: { bmps (by part), a }, other pictures faded over the pages
    (one page going into the next). */
export function drawFrame(
  ctx,
  {
    W,
    H,
    parts,
    look,
    bmps,
    grounds = [],
    pointer = null,
    prepared = { kits: [] },
    views = [],
    fade = null,
  },
) {
  const scale = styleScale(W, H);
  drawBackdrop(ctx, look.back, W, H, {
    theme: look.theme,
    bmp: bmps[0],
    media: prepared.media,
    blur: look.blur || 0,
    blurs: prepared.blurs,
    win: look.win,
    dim: look.dim,
  });
  parts.forEach((part, i) => {
    const kit = prepared.kits[i];
    const o = {
      ground: grounds[i] || '#ffffff',
      view: views[i] || null,
      over: fade?.bmps?.[i] ? { bmp: fade.bmps[i], a: fade.a } : null,
    };
    if (part.kind === 'none') {
      const drop = look.margin > 0 && dropOf(look.drop);
      if (drop) dropShadow(ctx, part, drop, scale);
      else if (look.margin > 0) bareShadow(ctx, part, look.shadow, scale);
      drawPage(ctx, part, bmps[i], o);
      if (look.margin > 0) bareStroke(ctx, part, look.stroke ?? 0, scale);
      return;
    }
    if (kit)
      ctx.drawImage(
        kit.under,
        part.at.x - kit.pad * part.k,
        part.at.y - kit.pad * part.k,
      );
    drawPage(ctx, part, bmps[i], { ...o, kit });
    if (kit?.glass)
      glassBar(ctx, part, bmps[i], kit.glass, {
        dark: look.theme === 'dark',
        ground: o.ground,
      });
    if (kit?.over)
      ctx.drawImage(
        kit.over,
        part.at.x - kit.pad * part.k,
        part.at.y - kit.pad * part.k,
      );
  });
  if (pointer) drawPointer(ctx, parts[0], pointer, views[0] || null);
}
