/* Small pictures for the empty screens and the prompt suggestions, drawn
   here as SVG: no photos to load, nothing fetched. Each is a scene in a
   few flat shapes with soft light, filling whatever box shows it. */

const svg = (w, h, defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>`;
const sky = (id, ...stops) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const side = (id, a, b) =>
  `<linearGradient id="${id}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

const ART = {
  vase: () =>
    svg(
      400,
      300,
      sky('w', '#efe4d6', '#e2d2bf') +
        side('v', '#8fa39b', '#54706a') +
        side('t', '#c9ae8f', '#b2946f'),
      `<path d="M0 0h400v210H0z" fill="url(#w)"/><path d="M0 210h400v90H0z" fill="url(#t)"/>
       <path d="M250 0 400 120V0z" fill="#fff8ec" opacity=".5"/><path d="M40 210 210 40l30 0L90 210z" fill="#fff8ec" opacity=".45"/>
       <ellipse cx="215" cy="246" rx="86" ry="12" fill="#6f5639" opacity=".35"/>
       <path d="M184 92h32c2 26 34 48 34 90 0 38-22 62-50 62s-50-24-50-62c0-42 32-64 34-90z" fill="url(#v)"/>
       <ellipse cx="200" cy="92" rx="16" ry="4" fill="#3f5650"/>
       <path d="M198 92C196 60 180 44 164 26M202 92c2-34 14-48 36-60" stroke="#6b7a4c" stroke-width="3" fill="none"/>
       <path d="M164 26c-14 2-22 12-20 24 14 0 22-10 20-24zM238 32c14-2 24 6 26 18-14 4-24-4-26-18zM182 50c-12 6-14 16-10 26 12-4 16-14 10-26zM216 56c12 2 18 12 16 22-12 0-18-10-16-22z" fill="#7d8f57"/>`,
    ),
  pool: () =>
    svg(
      400,
      240,
      sky('s', '#8ec7d8', '#dff0ee') +
        sky('p', '#59b7bf', '#2f8c9c') +
        side('h', '#f7f1e6', '#e3d6c3'),
      `<path d="M0 0h400v130H0z" fill="url(#s)"/><path d="M0 122c60-22 110-20 170-8s150 10 230-10v40H0z" fill="#7ea38f"/>
       <path d="M150 62h220v78H150z" fill="url(#h)"/><path d="M140 54h240v10H140z" fill="#cdbca3"/><path d="M170 78h70v62h-70zM252 78h44v62h-44zM308 78h44v62h-44z" fill="#48616b"/>
       <path d="M0 140h400v100H0z" fill="#e9dcc6"/><path d="M40 158h330l30 60v22H0v-22z" fill="url(#p)"/>
       <path d="M60 178h70M170 190h90M290 176h60M40 206h80M230 214h110" stroke="#c9eef0" stroke-width="3" stroke-linecap="round" opacity=".65"/>
       <path d="M66 140V74" stroke="#7b6246" stroke-width="5"/><path d="M66 76c-24-14-40-8-48 8 20-4 34-2 48-8zm0 0c-10-24-2-38 12-46 2 18 0 32-12 46zm0 0c22-16 40-10 48 6-20-2-34 0-48-6z" fill="#4e7a55"/>`,
    ),
  villa: () =>
    svg(
      400,
      240,
      sky('s', '#f2c79b', '#f9e6cf') + side('a', '#fffaf1', '#ead9c2'),
      `<path d="M0 0h400v170H0z" fill="url(#s)"/><circle cx="312" cy="58" r="24" fill="#fff3da"/>
       <path d="M0 150c70-40 130-44 190-22s140 10 210-18v60H0z" fill="#c99b73"/>
       <path d="M96 96h132v84H96z" fill="url(#a)"/><path d="M176 70h118v110H176z" fill="#f6ead8"/><path d="M88 90h148v8H88zM168 64h134v8H168z" fill="#b08a62"/>
       <path d="M112 116h40v64h-40zM196 90h34v44h-34zM244 90h34v44h-34zM196 146h82v34h-82z" fill="#5c5a55"/><path d="M196 146h82v8h-82z" fill="#f3b562" opacity=".7"/>
       <path d="M0 180h400v60H0z" fill="#b9895f"/><path d="M330 180c-4-44 2-74 10-92 10 20 16 50 12 92zM56 180c-3-30 1-52 7-64 7 14 11 34 8 64z" fill="#5f7450"/>`,
    ),
  dunes: () =>
    svg(
      400,
      240,
      sky('s', '#f0b27a', '#fbe3c0') +
        side('a', '#e8a766', '#b96f3f') +
        side('b', '#f1bd80', '#c98450'),
      `<path d="M0 0h400v240H0z" fill="url(#s)"/><circle cx="96" cy="72" r="26" fill="#fff0d2"/>
       <path d="M0 142c70-34 130-30 190-4s140 18 210-26v128H0z" fill="#dd9a62"/>
       <path d="M0 190c90-60 150-70 214-30 40 26 110 30 186-14v94H0z" fill="url(#b)"/><path d="M214 160c-40 20-60 44-64 80h250v-94c-76 44-146 40-186 14z" fill="url(#a)"/>`,
    ),
  lake: () =>
    svg(
      400,
      240,
      sky('s', '#c9dbe4', '#f3e9dd') + sky('l', '#a9c4cf', '#5f8897'),
      `<path d="M0 0h400v140H0z" fill="url(#s)"/><path d="M0 128 78 50l52 52 46-64 78 82 50-44 96 60v12H0z" fill="#8199a6"/>
       <path d="M78 50 54 74l18 6 12-10 14 8 6-6zM176 38l-20 28 16 8 12-10 16 10 6-6z" fill="#f4f1ec"/>
       <path d="M0 134h400v106H0z" fill="url(#l)"/><path d="M0 134 78 196l52-44 46 56 78-68 50 36 96-42z" fill="#4f7383" opacity=".35"/>
       <path d="M30 172h84M160 190h120M300 168h70M80 214h140" stroke="#e5eef0" stroke-width="2.5" stroke-linecap="round" opacity=".6"/>
       <path d="M0 138c10-26 16-38 22-50 8 14 12 26 18 40 6-16 10-26 16-36 8 14 14 30 18 46zM340 138c6-18 10-28 16-40 6 12 10 22 14 34 6-14 10-24 14-32 8 12 12 24 16 38z" fill="#3d5a50"/>`,
    ),
  ridges: () =>
    svg(
      400,
      240,
      sky('s', '#e9b58b', '#f7dfc4'),
      `<path d="M0 0h400v240H0z" fill="url(#s)"/><circle cx="270" cy="76" r="30" fill="#fff1d8"/>
       <path d="M0 118c50-28 84-34 120-14s70-18 110-14 90 40 170 0v150H0z" fill="#c39c86"/><path d="M0 150c60-34 100-16 150-4s90-32 140-20 74 22 110 2v112H0z" fill="#92796f"/>
       <path d="M0 184c70-30 120-20 170 0s120-30 230-8v64H0z" fill="#5f5551"/><path d="M0 214c90-20 160-6 220 4s120-14 180-10v32H0z" fill="#3a3635"/>`,
    ),
  tree: () =>
    svg(
      400,
      300,
      sky('s', '#dce6d6', '#f5f0df'),
      `<path d="M0 0h400v300H0z" fill="url(#s)"/><path d="M0 236c90-34 280-34 400 0v64H0z" fill="#a9b78a"/><ellipse cx="206" cy="246" rx="92" ry="10" fill="#5f6d47" opacity=".4"/>
       <path d="M194 246c4-40 2-66-18-94l10-4 14 24 2-52h10l2 60 24-34 8 6c-26 36-32 58-26 94z" fill="#6e5740"/>
       <circle cx="156" cy="118" r="46" fill="#5f8155"/><circle cx="212" cy="82" r="56" fill="#6f9160"/><circle cx="262" cy="124" r="44" fill="#557649"/><circle cx="196" cy="66" r="22" fill="#8bab74"/><circle cx="146" cy="104" r="16" fill="#7a9a68"/>`,
    ),
  petals: () => {
    const flower = (x, y, r, c, d) =>
      `<g transform="translate(${x} ${y}) rotate(${d})">${[0, 72, 144, 216, 288].map((a) => `<ellipse cy="${-r}" rx="${r * 0.62}" ry="${r}" fill="${c}" transform="rotate(${a})"/>`).join('')}<circle r="${r * 0.42}" fill="#f2c063"/></g>`;
    return svg(
      400,
      300,
      sky('s', '#31473f', '#5d7564'),
      `<path d="M0 0h400v300H0z" fill="url(#s)"/><path d="M96 300c0-70 10-110 24-150M236 300c4-90-4-140-14-190M320 300c0-50 4-70 8-90" stroke="#89a07a" stroke-width="4" fill="none"/>${flower(120, 138, 34, '#f3dcd0', 10)}${flower(222, 98, 44, '#f7efe4', -14)}${flower(330, 196, 30, '#e8b9a4', 30)}${flower(60, 226, 22, '#f7efe4', 40)}`,
    );
  },
};

const made = new Map();
/** Picture `name` as an address an <img> shows, or ''. */
export function art(name) {
  if (!ART[name]) return '';
  if (!made.has(name))
    made.set(
      name,
      'data:image/svg+xml,' +
        encodeURIComponent(ART[name]().replace(/\s*\n\s*/g, '')),
    );
  return made.get(name);
}
