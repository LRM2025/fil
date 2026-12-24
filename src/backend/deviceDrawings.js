/* The frames a page's video can be shown in (motionVideo.js places them,
   deviceFrames.js draws them): a browser window, a laptop, a phone and a
   tablet, seen from the front. Drawn here from plain shapes, no brand's
   device, so they can be shared and changed freely. Each is in its own
   units: millimetres, but the browser's, which are its page's pixels. Pure. */

/** Each device family's finishes: { key: [name, light side, dark side] }. */
export const FINISHES = {
  phone: {
    graphite: ['Graphite', '#5a5c61', '#2b2c30'],
    silver: ['Silver', '#eceded', '#b9bbbf'],
    blue: ['Blue', '#6d86a8', '#34475f'],
    sand: ['Sand', '#e6d8c3', '#b39f84'],
  },
  laptop: {
    silver: ['Silver', '#e4e5e7', '#b4b6ba'],
    graphite: ['Graphite', '#6a6c71', '#3a3b3f'],
  },
  tablet: {
    graphite: ['Graphite', '#5a5c61', '#2b2c30'],
    silver: ['Silver', '#eceded', '#b9bbbf'],
  },
};

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const finish = (fam, fin) =>
  FINISHES[fam][fin] || Object.values(FINISHES[fam])[0];
const box = (x, y, w, h, r, fill) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
// A soft shadow of the device's own outline, `size` its shorter side.
const shadowOf = (uid, size, shape) => ({
  defs: `<filter id="soft${uid}" x="-30%" y="-30%" width="160%" height="170%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${(size * 0.035).toFixed(2)}"/></filter>`,
  shadow: `<g filter="url(#soft${uid})" transform="translate(0 ${(size * 0.022).toFixed(2)})" fill="#0a0b16" fill-opacity="0.42">${shape}</g>`,
});
const metal = (uid, [, a, b]) =>
  `<linearGradient id="metal${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

const BAR = 52;
function browser({ dark, address, uid, glass }) {
  const W = 1440,
    H = 900 + BAR,
    r = 14;
  const ink = dark ? '#f2f2f4' : '#1d1d20',
    ground = dark ? '#2a2b2f' : '#f4f4f6',
    field = glass
      ? dark
        ? 'rgba(255,255,255,0.12)'
        : 'rgba(255,255,255,0.55)'
      : dark
        ? '#1c1d20'
        : '#ffffff';
  const { defs, shadow } = shadowOf(
    uid,
    H,
    `<rect width="${W}" height="${H}" rx="${r}"/>`,
  );
  const dots = [0, 1, 2]
    .map(
      (i) =>
        `<circle cx="${26 + i * 20}" cy="${BAR / 2}" r="6" fill="${ink}" fill-opacity="0.2"/>`,
    )
    .join('');
  const lock = `<g transform="translate(${W / 2 - 236} ${BAR / 2 - 6})" fill="none" stroke="${ink}" stroke-opacity="0.5" stroke-width="1.4"><rect x="0.7" y="5" width="9" height="6.6" rx="1.6"/><path d="M2.6 5V3.4a2.6 2.6 0 0 1 5.2 0V5"/></g>`;
  const words = `<text x="${W / 2}" y="${BAR / 2 + 4.6}" text-anchor="middle" font-family="Inter, system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="13.5" fill="${ink}" fill-opacity="0.72">${esc(String(address || '').slice(0, 60))}</text>`;
  const bar = `${dots}<rect x="${W / 2 - 250}" y="${BAR / 2 - 15}" width="500" height="30" rx="9" fill="${field}"/>${lock}${words}`;
  const edge = `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${r - 0.5}" fill="none" stroke="${dark ? '#ffffff' : '#000000'}" stroke-opacity="${dark ? 0.14 : 0.1}"/>`;
  return {
    w: W,
    h: H,
    screen: {
      x: 0,
      y: BAR,
      w: W,
      h: H - BAR,
      r: 0,
      path: `<path d="M0 ${BAR}H${W}V${H - r}a${r} ${r} 0 0 1 ${-r} ${r}H${r}a${r} ${r} 0 0 1 ${-r} ${-r}Z"/>`,
    },
    defs,
    shadow,
    under: box(0, 0, W, H, r, ground) + (glass ? '' : bar),
    over:
      (glass
        ? bar
        : `<rect x="0" y="${BAR - 1}" width="${W}" height="1" fill="${ink}" fill-opacity="0.1"/>`) +
      edge,
    bar: { w: W, h: BAR, r },
  };
}

function laptop({ fin, uid }) {
  const LID = { x: 18, y: 0, w: 304, h: 199 };
  const f = finish('laptop', fin);
  const base = `<path d="M0 199H340V203a6 6 0 0 1 -6 6H6a6 6 0 0 1 -6 -6Z"/>`;
  const { defs, shadow } = shadowOf(
    uid,
    LID.h,
    `<rect x="${LID.x}" width="${LID.w}" height="${LID.h}" rx="9"/>${base}`,
  );
  return {
    w: 340,
    h: 209,
    screen: { x: LID.x + 6, y: 7, w: 292, h: 182.5, r: 4 },
    defs: defs + metal(uid, f),
    shadow,
    under: `${box(LID.x, 0, LID.w, LID.h, 9, `url(#metal${uid})`)}${box(LID.x + 1, 1, LID.w - 2, LID.h - 1, 8, '#08080a')}<g fill="url(#metal${uid})">${base}</g>`,
    over: `<circle cx="170" cy="3.8" r="0.9" fill="#26272c"/><path d="M0 199H340" stroke="#ffffff" stroke-opacity="0.35" stroke-width="0.5"/><path d="M146 199h48v1a3 3 0 0 1 -3 3h-42a3 3 0 0 1 -3 -3Z" fill="#000000" fill-opacity="0.16"/>`,
  };
}

// A phone or a tablet: a metal edge, a black band round its screen, its
// camera a dot at the top of it.
function slab({ fam, fin, uid, w, h, r, edge, band, camera }) {
  const f = finish(fam, fin);
  const { defs, shadow } = shadowOf(
    uid,
    Math.min(w, h),
    `<rect width="${w}" height="${h}" rx="${r}"/>`,
  );
  const inset = edge + band;
  return {
    w,
    h,
    screen: {
      x: inset,
      y: inset,
      w: w - 2 * inset,
      h: h - 2 * inset,
      r: r - inset,
    },
    defs: defs + metal(uid, f),
    shadow,
    under:
      box(0, 0, w, h, r, `url(#metal${uid})`) +
      box(edge, edge, w - 2 * edge, h - 2 * edge, r - edge, '#08080a'),
    over: `<circle cx="${camera.x}" cy="${camera.y}" r="${camera.r}" fill="#08080a"/><circle cx="${camera.x}" cy="${camera.y}" r="${camera.r * 0.42}" fill="#1d2230"/>`,
  };
}

/** Device drawing `kind` ('browser-light', 'browser-dark', 'laptop',
    'phone', 'tablet' or 'tablet-land') in finish `fin`, its ids ending in
    `uid`; a browser's says `address`, its bar see-through with `glass`:
    { w, h, screen ({ x, y, w, h, r, path }: where its page goes), defs,
    shadow, under and over (what's behind the page and in front of it), bar
    (a browser's) }. */
export function deviceParts(
  kind,
  { fin, address = '', uid = '', glass = false } = {},
) {
  if (kind === 'browser-light' || kind === 'browser-dark')
    return browser({ dark: kind === 'browser-dark', address, uid, glass });
  if (kind === 'laptop') return laptop({ fin, uid });
  if (kind === 'phone')
    return slab({
      fam: 'phone',
      fin,
      uid,
      w: 72,
      h: 150,
      r: 11.5,
      edge: 1.1,
      band: 1.6,
      camera: { x: 36, y: 7.4, r: 1.7 },
    });
  if (kind === 'tablet')
    return slab({
      fam: 'tablet',
      fin,
      uid,
      w: 215,
      h: 281,
      r: 12,
      edge: 1.2,
      band: 6.6,
      camera: { x: 107.5, y: 4.5, r: 1 },
    });
  if (kind === 'tablet-land')
    return slab({
      fam: 'tablet',
      fin,
      uid,
      w: 281,
      h: 215,
      r: 12,
      edge: 1.2,
      band: 6.6,
      camera: { x: 140.5, y: 4.5, r: 1 },
    });
  throw new Error(`No drawing of a “${kind}”.`);
}
