/* Web pages on parts (pure: the server checks the agent's with it;
   webPlay.js shows them). A part can show a live web page, a laptop's or a
   phone's screen with a site on it: a picture of the page in the editor
   and in renders (drawn as the page shows at its width, kept in the
   library), and in the scene's code the page itself,
   live and clickable, in a frame placed on the part, where its site lets
   other sites show it (`frames`; else its picture shows there too).

   fil.webs: { <part id>: { url, title, w, h, scroll, live, frames,
   picture, at } }: the page's address and title; the window it's shown
   in (w × h CSS pixels: w its width, h as tall as the part's face makes
   it); how far down it's scrolled; whether it's live on its page (else
   its picture, there too); whether its site lets it be framed (null:
   not known); its picture (facet:asset/<id>, or where it is beside the
   code) and when that was drawn. */

/** The widths a page is shown at, as a device shows it. */
export const WEB_WIDTHS = {
  1440: 'Laptop',
  1280: 'Desktop',
  834: 'Tablet',
  390: 'Phone',
};
export const WEB_WIDTH = 1280;
// Live pages are heavy (a browser in each): this many a scene.
export const WEBS_MOST = 4;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi, d) => (finite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** Address `v` as a page's: http or https, a host, no spaces; else null. */
export function webUrl(v) {
  const s = String(v ?? '').trim();
  if (!s || s.length > 2000 || /\s/.test(s)) return null;
  try {
    const u = new URL(/^[a-z][\w+.-]*:/i.test(s) ? s : `https://${s}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.')
      ? u.href
      : null;
  } catch {
    return null;
  }
}
/** Picture `v` as kept: a library file, a web address, or one beside the code. */
function pictureOf(v) {
  const s = String(v ?? '').trim();
  const m = /^facet:asset\/(.+)$/.exec(s);
  if (m) return UUID.test(m[1]) ? `facet:asset/${m[1].toLowerCase()}` : null;
  if (!s || s.length > 2000 || /[\s"'<>]/.test(s)) return null;
  if (/^(https?:\/\/|blob:)/i.test(s)) return s;
  return /^[a-z][\w+.-]*:/i.test(s) ? null : s;
}

/** A part's web page as kept (null when it isn't one), from what's given
    over what it had (`was`). */
export function normalWeb(raw, was = null) {
  if (!raw || typeof raw !== 'object') return null;
  const pick = (k) => (Object.hasOwn(raw, k) ? raw[k] : was?.[k]);
  const url = webUrl(pick('url'));
  if (!url) return null;
  const frames = pick('frames');
  return {
    url,
    title: String(pick('title') || new URL(url).hostname)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120),
    w: Math.round(clamp(pick('w'), 320, 2560, WEB_WIDTH)),
    h: Math.round(clamp(pick('h'), 240, 4000, 800)),
    scroll: Math.round(clamp(pick('scroll'), 0, 20000, 0)),
    live: pick('live') === undefined ? true : !!pick('live'),
    frames: typeof frames === 'boolean' ? frames : null,
    picture: pictureOf(pick('picture')),
    at:
      typeof pick('at') === 'string' && !Number.isNaN(Date.parse(pick('at')))
        ? new Date(pick('at')).toISOString()
        : null,
  };
}

/** Model `root`'s web pages ({ part id: page }), those right. */
export const websOf = (root) => normalWebs(root?.userData?.fil?.webs);
/** Every part's web page a file keeps (fil.webs), those right. */
export function normalWebs(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [id, v] of Object.entries(raw)) {
    const n = normalWeb(v);
    if (n && Object.keys(out).length < WEBS_MOST) out[id] = n;
  }
  return out;
}
/** The library file a page's picture is (its id), or null. */
export const webPicture = (w) =>
  /^facet:asset\/(.+)$/.exec(w?.picture || '')?.[1] || null;
/** How tall page `w` wide shows on a face `W` × `H`. */
export const webHeight = (w, W, H) =>
  Math.round(Math.min(4000, Math.max(240, (w * H) / Math.max(1e-6, W))));
/** Whether page `p` plays live in the scene's code (its site lets it). */
export const showsLive = (p) => !!p?.live && p.frames !== false;

/** Page `p` in words, for the agent and the Part panel. */
export function webWords(p) {
  if (!p) return 'none';
  const host = new URL(p.url).hostname.replace(/^www\./, '');
  return `${p.title ? `${p.title} (${host})` : host} at ${p.w} × ${p.h} px${p.scroll ? `, scrolled ${p.scroll} px` : ''}; ${
    !p.live
      ? 'its picture everywhere'
      : p.frames === false
        ? `its picture everywhere: ${host} doesn't let other sites show it`
        : 'live and clickable in its code, its picture in the editor and renders'
  }${p.picture ? '' : ' (no picture yet)'}`;
}

/** What the agent is told web pages are (server/model3dChat.js). */
export function webRules() {
  return `url: any https page (a site of theirs by the address it's hosted at); width ${Object.entries(
    WEB_WIDTHS,
  )
    .map(([w, l]) => `${w} (${l})`)
    .join(
      '|',
    )} CSS px (its height follows the part's face); scroll 0–20000 px down the page; live false shows its picture in its code too. The editor draws a picture of the page; its code shows the page live and clickable, unless its site refuses frames (then its picture); up to ${WEBS_MOST} a scene`;
}
