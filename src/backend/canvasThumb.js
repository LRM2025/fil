import { IC } from '../data/icons.js';

/* A canvas's snapshot: its miniature (nodes where they sit, their results and
   the links between them) drawn once into one image, so Home and a project's
   page load a single picture per canvas instead of every node's. Editors'
   browsers draw it as the canvas changes and save it in the library beside
   the workspace's files, at <workspace>/canvases/<name>, where the name
   carries what the cards show without opening the canvas:
   <canvas id>.<fingerprint>.<node count>.<last edit, epoch seconds>.<ext>.
   The background is left transparent, so the card's own dot grid and theme
   show through. A canvas with a chosen thumbnail (canvases.thumb_node, set
   from a node's menu, as Figma's "Set as thumbnail") draws that node's result
   full-bleed instead, or that node alone if it has no picture. */

// World units of a node's header and of a generation node's prompt and
// controls, which miniatures draw as bars around its media.
export const HEAD = 40,
  FOOT = 96;
// Miniatures are 16:10 and show at least this much of the canvas, so a canvas
// with one node doesn't draw it card-sized.
const MIN_W = 1100,
  PAD = 50;
// Snapshot size, and how many of its pixels draw one CSS pixel of a card
// about 300 px wide.
const W = 800,
  H = 500,
  PX = W / 300;
// Bumped when the drawing changes, so every canvas is drawn again.
const VERSION = 1;
// A newer edit than the snapshot's, by this much, draws it again even if
// nothing it shows moved.
export const STALE = 10 * 60 * 1000;
// Pictures load this many at a time.
const LOADS = 6;

/** The visible part of a laid-out canvas, as a box of the given shape (16:10
    by default) in world units. */
export function frame(nodes, aspect = 1.6) {
  if (!nodes.length) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const n of nodes) {
    x0 = Math.min(x0, n.x);
    y0 = Math.min(y0, n.y);
    x1 = Math.max(x1, n.x + n.w);
    y1 = Math.max(y1, n.y + n.h);
  }
  let w = Math.max(MIN_W, x1 - x0 + PAD * 2),
    h = y1 - y0 + PAD * 2;
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  return { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h };
}

/** The picture a node shows in its miniature, if it has one. */
export function stillOf(asset) {
  if (!asset) return null;
  if (asset.kind === 'video') return asset.url || null;
  if (asset.kind === 'image') return asset.thumb || asset.url || null;
  if (asset.kind === '3d') return asset.thumb || null;
  return null;
}

/** A short fingerprint of everything a snapshot draws: when it changes, the
    snapshot is out of date. */
export function fingerprint(board) {
  const text = JSON.stringify([
    VERSION,
    board.nodes.map((n) => [
      n.id,
      n.kind,
      n.shown,
      Math.round(n.x),
      Math.round(n.y),
      Math.round(n.w),
      Math.round(n.h),
      n.asset?.id || '',
      Boolean(stillOf(n.asset)),
    ]),
    board.links.map((l) => [l.from, l.to]),
    // Only a chosen thumbnail adds to it, so other snapshots stay current.
    ...(board.focus ? [board.focus] : []),
  ]);
  // FNV-1a, 32 bits.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

export const snapshotName = (canvasId, sig, nodes, edited, ext) =>
  `${canvasId}.${sig}.${nodes}.${Math.floor(new Date(edited).getTime() / 1000)}.${ext}`;

const NAME =
  /^([0-9a-z][0-9a-z-]{0,63})\.([0-9a-z]{1,13})\.(\d{1,5})\.(\d{1,12})\.(webp|png)$/;
/** A snapshot file's canvas, fingerprint, node count and last edit. */
export function parseSnapshot(name) {
  const m = NAME.exec(name);
  if (!m) return null;
  return {
    canvas: m[1],
    sig: m[2],
    nodes: Number(m[3]),
    edited: new Date(Number(m[4]) * 1000).toISOString(),
  };
}

/** Each canvas's newest snapshot from a listing of the folder, and the older
    ones left over (each person removes their own as they save a newer one). */
export function pickSnapshots(files) {
  const newest = new Map(),
    older = [];
  const sorted = files
    .map((f) => ({ ...f, info: parseSnapshot(f.name) }))
    .filter((f) => f.info)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  for (const f of sorted) {
    if (newest.has(f.info.canvas)) older.push(f.name);
    else newest.set(f.info.canvas, { name: f.name, ...f.info });
  }
  return { newest, older };
}

// A card says its snapshot's picture wouldn't load (Snap, CanvasCards.jsx),
// with the file's name; Workspace.jsx lists the folder again.
export const SNAP_BROKEN = 'fil:snap-broken';
// A file that has failed this many times stays off its card, which shows its
// live miniature instead of asking for new links for good.
const SNAP_TRIES = 2;

/** Each canvas's newest snapshot (pickSnapshots) with its link, `linkOf` a
    file's name, for those with a link that hasn't failed too often. `fails`
    counts failures by file name. */
export function linkedSnaps(newest, linkOf, fails) {
  return new Map(
    [...newest]
      .map(([id, x]) => {
        const link = linkOf(x.name);
        return [id, { ...x, url: link?.url, at: link?.at }];
      })
      .filter(([, x]) => x.url && (fails.get(x.name) || 0) < SNAP_TRIES),
  );
}

/** Whether `files` (pickSnapshots) hold this drawing of a canvas already:
    the same fingerprint, node count and last edit, whoever saved it. */
export function hasSnapshot(files, canvasId, sig, nodes, edited) {
  const stem = snapshotName(canvasId, sig, nodes, edited, '');
  return [files.newest.get(canvasId)?.name, ...files.older].some((n) =>
    n?.startsWith(stem),
  );
}

/** Whether a canvas's snapshot needs drawing again. */
export const outdated = (saved, sig, edited) =>
  !saved ||
  saved.sig !== sig ||
  new Date(edited).getTime() - new Date(saved.edited).getTime() > STALE;

/** Canvases most recently edited first, as the sidebar and the command menu
    list them: by their snapshot's last edit (`snaps`, canvas id → newest
    snapshot), else by when they were made, newest first. */
export function byLastEdit(canvases, snaps) {
  const time = (iso) => Date.parse(iso || '') || 0;
  const at = (c) => time(snaps?.get(c.id)?.edited || c.created_at);
  return canvases
    .slice()
    .sort((a, b) => at(b) - at(a) || time(b.created_at) - time(a.created_at));
}

/* ---------- drawing (in the browser) ---------- */

function picture(src) {
  return new Promise((done, fail) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => done(img);
    img.onerror = () => fail(new Error('A picture on the canvas didn’t load.'));
    img.src = src;
  });
}
/** Picture `src` for a box `w` × `h`: decoded away from the page and made
    about the size it's drawn. A big board's snapshot draws hundreds, each a
    few pixels; decoded at their own size on the page as it was saved, they
    held the canvas still for seconds. A kind the browser can't decode that
    way (an SVG) loads as a picture. */
async function pictureFor(src, w, h) {
  if (typeof createImageBitmap !== 'function') return picture(src);
  const res = await fetch(src, { mode: 'cors', credentials: 'omit' }).catch(
    () => null,
  );
  if (!res?.ok) throw new Error('A picture on the canvas didn’t load.');
  const blob = await res.blob();
  return createImageBitmap(blob, {
    // Wide enough to fill the box whichever way it's cropped.
    resizeWidth: Math.max(1, Math.ceil(2 * Math.max(w, h))),
    resizeQuality: 'high',
  }).catch(() => picture(src));
}
/** What a node's miniature shows of `asset`, loaded for a box `w` × `h`: a
    video's poster (its first frame, pageThumbs.js), so the video itself
    isn't streamed each time the snapshot is drawn, else the frame read from
    the video; a picture. */
function stillPicture(asset, w, h) {
  const src = stillOf(asset);
  if (!src) return null;
  if (asset.kind !== 'video') return pictureFor(src, w, h);
  return asset.thumb
    ? pictureFor(asset.thumb, w, h).catch(() => frameOf(src))
    : frameOf(src);
}
/** A video's first frame. */
function frameOf(src) {
  return new Promise((done, fail) => {
    const v = document.createElement('video');
    const give = (e) => {
      clearTimeout(timer);
      if (e) fail(e);
      else done(v);
    };
    const timer = setTimeout(
      () => give(new Error('A video on the canvas didn’t load.')),
      10000,
    );
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadeddata = () => (v.currentTime = 0.1);
    v.onseeked = () => give();
    v.onerror = () => give(new Error('A video on the canvas didn’t load.'));
    v.src = src.split('#')[0];
  });
}
const icon = (name, color) =>
  IC[name]
    ? picture(
        'data:image/svg+xml,' +
          encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${IC[name]}</svg>`,
          ),
      ).catch(() => null)
    : null;

function cover(ctx, img, x, y, w, h, contain) {
  const iw = img.videoWidth || img.naturalWidth || img.width,
    ih = img.videoHeight || img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const k = (contain ? Math.min : Math.max)(w / iw, h / ih);
  const dw = iw * k,
    dh = ih * k;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/** Runs `fn` over `list`, `n` at a time, the results in order. */
async function inTurn(list, n, fn) {
  const out = new Array(list.length);
  let next = 0;
  const lane = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, lane));
  return out;
}

/** Where node `n`'s picture goes in a snapshot drawn at scale `s` (pixels
    per world unit): its media's box under the header, in pixels. */
const mediaBox = (n, s) => ({
  w: n.w * s * 0.9,
  h: n.h * s - HEAD * s - (n.gen ? FOOT : 12) * s,
});

/** The node a canvas's thumbnail shows (see layout in CanvasCards.jsx), if
    one is chosen and still on the canvas. */
export const focusOf = (board) =>
  (board.focus && board.nodes.find((n) => n.id === board.focus)) || null;

/** Draws a laid-out canvas (see layout in CanvasCards.jsx) as one image, its
    background transparent, or its chosen node's result filling the image.
    Rejects if a picture in it can't be read, so a snapshot never misses one. */
export async function drawSnapshot(board) {
  const pick = focusOf(board);
  if (pick && stillOf(pick.asset)) {
    const still = await stillPicture(pick.asset, W, H);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    // A model's render is transparent, so it sits whole on the dot grid.
    cover(canvas.getContext('2d'), still, 0, 0, W, H, pick.asset.kind === '3d');
    return blobOf(canvas);
  }
  // A chosen node without a picture is drawn by itself.
  if (pick) board = { nodes: [pick], links: [] };
  const canvas = document.createElement('canvas');
  const f = frame(board.nodes);
  canvas.width = f ? W : 16;
  canvas.height = f ? H : 10;
  if (f) {
    const ctx = canvas.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    const colors = new Map();
    const color = (v) => {
      if (!colors.has(v)) {
        const name = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
        colors.set(v, (name ? css.getPropertyValue(name).trim() : v) || '#888');
      }
      return colors.get(v);
    };
    const s = W / f.w;
    // An icon once per kind and colour, and only where it's big enough to
    // see.
    const icons = new Map();
    const iconOf = (n) => {
      const k = n.icon + ' ' + n.color;
      if (!icons.has(k)) icons.set(k, icon(n.icon, color(n.color)));
      return icons.get(k);
    };
    const [stills, marks] = await Promise.all([
      inTurn(board.nodes, LOADS, (n) => {
        if (n.kind === 'text' || n.kind === 'doc') return null;
        const box = mediaBox(n, s);
        return stillPicture(n.asset, box.w, box.h);
      }),
      Promise.all(
        board.nodes.map((n) =>
          mediaBox(n, s).w * 0.4 >= 2 ? iconOf(n) : null,
        ),
      ),
    ]);
    const X = (x) => (x - f.x) * s,
      Y = (y) => (y - f.y) * s;
    const byId = new Map(board.nodes.map((n) => [n.id, n]));
    // Links, behind the nodes.
    ctx.lineWidth = 1.25 * PX;
    ctx.globalAlpha = 0.7;
    for (const l of board.links) {
      const a = byId.get(l.from),
        b = byId.get(l.to);
      if (!a || !b) continue;
      const x1 = a.x + a.w,
        y1 = a.y + a.h / 2,
        x2 = b.x,
        y2 = b.y + b.h / 2,
        dx = Math.max(60, Math.abs(x2 - x1) / 2);
      ctx.strokeStyle = color(a.color);
      ctx.beginPath();
      ctx.moveTo(X(x1), Y(y1));
      ctx.bezierCurveTo(X(x1 + dx), Y(y1), X(x2 - dx), Y(y2), X(x2), Y(y2));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    board.nodes.forEach((n, i) => {
      const x = X(n.x),
        y = Y(n.y),
        w = n.w * s,
        h = n.h * s,
        head = HEAD * s;
      const r = Math.min(3 * PX, w / 8, h / 8);
      // The card: lighter than either theme's canvas, outlined, with a soft
      // shadow, like the live miniature's nodes.
      ctx.save();
      // (Not on a card a few pixels wide, where it can't be seen: a blur
      // for each of a big board's hundreds of cards took a good part of a
      // second.)
      if (w >= 24) {
        ctx.shadowColor = 'rgba(0,0,0,0.22)';
        ctx.shadowBlur = 3 * PX;
        ctx.shadowOffsetY = PX;
      }
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.strokeStyle = 'rgba(128,128,128,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.clip();
      // The header's dot, in the medium's colour.
      ctx.fillStyle = color(n.color);
      ctx.beginPath();
      ctx.arc(x + w * 0.06, y + head / 2, Math.min(1.5 * PX, head / 3), 0, 7);
      ctx.fill();
      const bar = (bx, by, bw) => {
        ctx.fillStyle = 'rgba(128,128,128,0.45)';
        ctx.fillRect(bx, by, bw, 2 * PX);
      };
      if (n.kind === 'text' || n.kind === 'doc') {
        const inner = w * 0.86,
          top = y + head + w * 0.04;
        [1, 0.82, 0.56].forEach((k, j) =>
          bar(x + w * 0.07, top + j * 7 * PX, inner * k),
        );
      } else {
        const foot = (n.gen ? FOOT : 12) * s;
        const mx = x + w * 0.05,
          mw = w * 0.9,
          mh = h - head - foot;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(mx, y + head, mw, mh, Math.min(2 * PX, mw / 8));
        ctx.clip();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = color(n.color);
        ctx.fillRect(mx, y + head, mw, mh);
        ctx.globalAlpha = 1;
        if (stills[i])
          cover(ctx, stills[i], mx, y + head, mw, mh, n.asset.kind === '3d');
        else if (marks[i]) {
          const size = Math.min(mw * 0.4, 14 * PX);
          ctx.globalAlpha = 0.55;
          ctx.drawImage(
            marks[i],
            mx + (mw - size) / 2,
            y + head + (mh - size) / 2,
            size,
            size,
          );
          ctx.globalAlpha = 1;
        }
        ctx.restore();
        if (n.gen) bar(x + w * 0.07, y + h - foot + w * 0.07, w * 0.86 * 0.56);
      }
      ctx.restore();
    });
  }
  return blobOf(canvas);
}

async function blobOf(canvas) {
  const blob = await new Promise((done) =>
    canvas.toBlob(done, 'image/webp', 0.82),
  );
  if (!blob) throw new Error('The snapshot couldn’t be drawn.');
  return blob;
}
