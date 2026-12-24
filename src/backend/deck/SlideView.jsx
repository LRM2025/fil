import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { loadModelViewer } from '../../modelViewer.js';
import { Icon } from '../ui.jsx';
import { assetLinks, knownLinks } from '../pageAssets.js';
import { everyWhileShown } from '../whileShown.js';
import { fetchPage, htmlOf } from './pageHtml.js';
import { fontStack, sceneFont } from '../../data/sceneFonts.js';
import { fontsReady, linkFonts } from '../fontLoader.js';
import * as D from '../decks.js';
import './deck.css';

/* A slide of a deck (decks.js) drawn as it shows: its ground (the theme's
   colour and decoration, or the slide's own colour or picture), then its
   elements in order on a 1920 × 1080 stage, scaled to the width it's
   given. The same drawing is the canvas tile, the slide list's
   thumbnails, the editor's stage, what's presented and what's exported. */

/** A colour as CSS: a token as the deck's variable, else itself. */
export const css = (c) =>
  !c ? 'transparent' : D.TOKENS.includes(c) ? `var(--dk-${c})` : c;
/** The CSS variables a deck's slides read: its colours and fonts. */
export function deckVars(deck) {
  const p = D.paletteOf(deck);
  const v = {};
  for (const t of D.TOKENS) v[`--dk-${t}`] = p[t];
  for (const r of D.FONT_ROLES) {
    const f = sceneFont(deck.fonts?.[r]);
    v[`--dk-font-${r}`] = f ? fontStack(f) : 'system-ui, sans-serif';
  }
  v['--dk-font-italic'] =
    deck.theme === 'dusk' ? "'Instrument Serif', Georgia, serif" : 'inherit';
  return v;
}
const familyCss = (font, deck) => {
  if (D.FONT_ROLES.includes(font || 'text'))
    return `var(--dk-font-${font || 'text'})`;
  const f = sceneFont(font);
  return f ? fontStack(f) : 'var(--dk-font-text)';
};

/* Fonts: each family loaded once, as every editor's (fontLoader.js). */
export function loadDeckFonts(deck) {
  linkFonts(D.fontsOf(deck).map((f) => f.name));
}
/** Every font a deck uses, ready to draw with (or after `ms`). */
export const deckFontsReady = (deck, ms = 4000) =>
  fontsReady(
    D.fontsOf(deck).map((f) => f.name),
    { weights: [300, 400, 500, 600, 700, 800], italic: true, ms },
  );

/* Pictures: library pictures (facet:asset/<id>) by signed links, as a
   page's. */
const ASSET = /^facet:asset\/([0-9a-f-]{36})$/i;
export const deckAssetIds = (deck) => [
  ...new Set(
    (deck?.slides || [])
      .flatMap((s) => [s.bg?.image, ...s.els.flatMap((e) => [e.src, e.url])])
      .map((src) => ASSET.exec(src || '')?.[1])
      .filter(Boolean),
  ),
];
/** A function from a picture's src to a link to show it by, and with
    `part` a library file's other links (deck/DeckEditor.jsx's videos,
    pages and 3D models: 'thumb' its picture, 'view' a model's light GLB,
    'url' the file), from `rowOf(id)`, the library's row for it. */
export function useDeckPics(deck, workspaceId, rowOf = null) {
  const ids = deckAssetIds(deck);
  const key = ids.join();
  const [pics, setPics] = useState(() =>
    workspaceId ? knownLinks(workspaceId, ids) : new Map(),
  );
  useEffect(() => {
    if (!key || !workspaceId) return;
    let on = true;
    const get = () =>
      assetLinks(workspaceId, key.split(',')).then(
        (m) =>
          on &&
          setPics((p) =>
            p.size === m.size && [...m].every(([id, url]) => p.get(id) === url)
              ? p
              : m,
          ),
        () => {},
      );
    get();
    // Links last an hour: new ones before they go, for a deck open longer
    // (a show), whose pages and pictures not yet fetched would stay blank.
    const stop = everyWhileShown(get, 10 * 60 * 1000);
    return () => {
      on = false;
      stop();
    };
  }, [key, workspaceId]);
  return useMemo(
    () => (src, part) => {
      if (!src) return null;
      const m = ASSET.exec(src);
      if (part) {
        const row = m && rowOf?.(m[1]);
        return (
          (part === 'view'
            ? row?.view || row?.url
            : part === 'url'
              ? row?.url || pics.get(m?.[1])
              : row?.thumb) || null
        );
      }
      return m ? pics.get(m[1]) || null : src;
    },
    [pics, rowOf],
  );
}

/* Videos, pages and 3D models on a slide: playing in the editor, as they
   can be used when presenting (`play`), and as their saved pictures where
   many slides show at once or a slide is drawn as a picture (`still`). */

// Pages' HTML by their library file, fetched once (pageHtml.js): one
// still on its way is waited for, never drawn as the page.
function usePageHtml(src, url) {
  const [got, setGot] = useState(() => ({ src, html: htmlOf(src) }));
  const html = got.src === src && got.html ? got.html : htmlOf(src);
  useEffect(() => {
    if (html || !src || !url) return;
    let on = true;
    fetchPage(src, url).then((t) => on && t && setGot({ src, html: t }));
    return () => {
      on = false;
    };
  }, [src, url, html]);
  return html;
}
/* A video on a slide: muted, playing by itself and looping unless the
   deck says not (decks.js `autoplay`, `loop`). One held (`wait`: it
   doesn't play by itself and its click hasn't come, decks.js buildSteps)
   shows its picture or first frame and starts once it's let go, and is
   never stopped again by being held (a slide going out stays as it was);
   one that doesn't loop stays on its last frame. Either changed in
   Format plays it again from the start, as it now plays. It keeps the
   link it started on: a newer one (useDeckPics signs links again before
   they run out) would load it again from the start; the newest is taken
   if the one it has fails. */
function SlideVideo({ el, url, poster, fit, wait }) {
  const ref = useRef(null);
  const kept = useRef(null);
  const [, again] = useState(0);
  if (!kept.current || kept.current.src !== el.src || !kept.current.url)
    kept.current = { src: el.src, url };
  const src = kept.current.url;
  useEffect(() => {
    if (!wait) ref.current?.play?.()?.catch?.(() => {});
  }, [wait]);
  if (!src) return <div className="dk-media-ph" />;
  const fail = () => {
    if (!url || url === kept.current.url) return;
    kept.current = { src: el.src, url };
    again((n) => n + 1);
  };
  return (
    <video
      key={`${el.autoplay !== false}:${el.loop !== false}`}
      ref={ref}
      src={src}
      poster={poster || undefined}
      autoPlay={!wait}
      muted
      loop={el.loop !== false}
      playsInline
      // One waiting for its click is ready to start on it.
      preload={wait ? 'auto' : 'metadata'}
      onError={fail}
      style={{ objectFit: fit }}
    />
  );
}
const WHAT = {
  video: 'a video',
  page: 'a page',
  model: 'a 3D model',
  image: 'a picture',
};
const MADE = {
  image: 'a picture',
  video: 'a video',
  code: 'a page',
  '3d': 'a 3D model',
};
function Media({ el, pic, still, play, live, held }) {
  const thumb = pic?.(el.src, 'thumb');
  const fit = el.fit || 'cover';
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (el.type === 'model' && !still) loadModelViewer();
  }, [el.type, still]);
  const html = usePageHtml(
    el.type === 'page' && !still ? el.src : '',
    el.type === 'page' && !still ? pic?.(el.src, 'url') : null,
  );
  if (!el.src) return <div className={'dk-img-ph' + (live ? ' live' : '')} />;
  if (still)
    return thumb ? (
      <img
        src={thumb}
        alt={el.alt || ''}
        draggable="false"
        style={{ objectFit: el.type === 'video' ? fit : 'contain' }}
      />
    ) : (
      <div className="dk-media-ph" />
    );
  // Held unless a show says its click has come (`held` false).
  if (el.type === 'video')
    return (
      <SlideVideo
        el={el}
        url={pic?.(el.src)}
        poster={thumb}
        fit={fit}
        wait={el.autoplay === false && held !== false}
      />
    );
  if (el.type === 'page')
    return html ? (
      <iframe
        title={el.alt || 'Page'}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={html}
        tabIndex={play ? 0 : -1}
        style={{ pointerEvents: play ? 'auto' : 'none' }}
      />
    ) : thumb ? (
      <img src={thumb} alt="" draggable="false" />
    ) : (
      <div className="dk-media-ph" />
    );
  const view = pic?.(el.src, 'view');
  return view ? (
    <>
      {!ready && thumb && (
        <img className="dk-model-poster" src={thumb} alt="" draggable="false" />
      )}
      <model-viewer
        src={view}
        alt={el.alt || '3D model'}
        auto-rotate=""
        auto-rotate-delay="0"
        rotation-per-second="16deg"
        interaction-prompt="none"
        environment-image="neutral"
        shadow-intensity="1"
        {...(play
          ? { 'camera-controls': '' }
          : { 'disable-zoom': '', 'disable-pan': '' })}
        onLoad={() => setReady(true)}
        style={{ pointerEvents: play ? 'auto' : 'none' }}
      >
        <span slot="progress-bar" />
      </model-viewer>
    </>
  ) : thumb ? (
    <img src={thumb} alt="" draggable="false" />
  ) : (
    <div className="dk-media-ph" />
  );
}
/* Browsers: a web page live in its frame (decks.js browserGeom). In the
   editor it shows but takes no pointer, so it's picked and dragged like
   the rest; presented (`play`) it's used, and a click in it stays in it
   (Present.jsx). Where links open (`links`), its address bar opens its
   site as a link does, over the show. The frame is credentialless, so
   always signed out. A site that refuses other sites' frames (`framed`
   false) shows its picture, as thumbnails and exports (`still`) always
   do. */
const barAddress = (url) =>
  String(url || '')
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/$/, '');
// Another site's page: never this one's, which would reach the studio.
const otherSite = (url) => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && u.origin !== location.origin;
  } catch {
    return false;
  }
};
const partCss = (p) => ({
  left: p.x,
  top: p.y,
  width: p.w,
  height: p.h,
  borderRadius: p.r.map((v) => `${v}px`).join(' '),
});
function BrowserEl({ el, pic, still, play, live, links }) {
  const g = D.browserGeom(el);
  const s = g.screen;
  const filPage = ASSET.test(el.url || '');
  const web = /^https?:\/\//i.test(el.url || '') ? el.url : null;
  const html = usePageHtml(
    filPage && !still ? el.url : '',
    filPage && !still ? pic?.(el.url, 'url') : null,
  );
  const shot = filPage ? pic?.(el.url, 'thumb') : el.src ? pic?.(el.src) : null;
  const runs = !still && !!web && otherSite(web) && el.framed !== false;
  // The picture shows until the page has drawn over it.
  const [painted, setPainted] = useState('');
  const z = el.zoom || 1;
  const frameCss = {
    width: s.w / z,
    height: s.h / z,
    transform: z !== 1 ? `scale(${z})` : undefined,
    pointerEvents: play ? 'auto' : 'none',
  };
  const name = filPage ? el.alt || el.name || 'Page' : barAddress(web);
  const picture = shot ? (
    <img
      className={'dk-bw-shot' + (runs && painted === el.url ? ' off' : '')}
      src={shot}
      alt={el.alt || ''}
      draggable="false"
    />
  ) : null;
  let page;
  if (runs)
    page = (
      <>
        {picture}
        <iframe
          key={web}
          title={el.alt || name}
          src={web}
          credentialless
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          tabIndex={play ? 0 : -1}
          onLoad={() => setPainted(el.url)}
          style={frameCss}
        />
      </>
    );
  else if (filPage && html)
    page = (
      <iframe
        title={name}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={html}
        tabIndex={play ? 0 : -1}
        style={frameCss}
      />
    );
  else if (picture)
    page = (
      <>
        {picture}
        {links && web && <LinkOver href={web} />}
      </>
    );
  else
    page = (
      <div className={'dk-img-ph' + (live ? ' live' : '')}>
        {(live || name) && <Icon name="globe" />}
        {(live || name) && <span>{name || 'Add a web address'}</span>}
      </div>
    );
  // A page used while presenting gives the keys back once the pointer
  // leaves it, so → and the clicker step the slides again.
  const leave = (e) => {
    const a = document.activeElement;
    if (a && a !== document.body && e.currentTarget.contains(a)) a.blur();
  };
  return (
    <div
      className={
        'dk-bw ' +
        (el.mode === 'dark' ? 'dark' : 'light') +
        (el.shadow === false ? '' : ' shade') +
        (el.fill ? ' own' : '')
      }
      style={el.fill ? { '--bw-fill': css(el.fill) } : undefined}
      onPointerLeave={play ? leave : undefined}
    >
      {g.under.map((p, i) => (
        <div
          key={i}
          className={'dk-bw-' + p.kind + (p.shade ? ' sh' : '')}
          style={partCss(p)}
        />
      ))}
      {g.bar && (
        <div
          className="dk-bw-bar"
          style={{ ...partCss(g.bar), '--bar': `${g.bar.h}px` }}
        >
          <i />
          <i />
          <i />
          <span className="dk-bw-addr">
            {name}
            {links && web && <LinkOver href={web} />}
          </span>
        </div>
      )}
      <div
        className={'dk-bw-screen' + (s.shade ? ' sh' : '')}
        style={partCss(s)}
      >
        {page}
      </div>
      {g.over.map((p, i) => (
        <div key={i} className={'dk-bw-' + p.kind} style={partCss(p)} />
      ))}
    </div>
  );
}

/** What's being made for a thing (Generate), over it in the editor. */
function Making({ el }) {
  return (
    <div className="dk-making" aria-live="polite">
      <span className="spin" />
      <span>{`${el.making.model || 'It'} is making ${MADE[el.making.kind] || WHAT[el.type]}`}</span>
    </div>
  );
}

/* ---------- the ground ---------- */

/** The theme's decoration behind a slide, drawn in the deck's colours;
    `light`: the look's light side, where glows are kept softer. */
export function Deco({ kind, light = false }) {
  const id = useId().replace(/:/g, '');
  const W = D.DECK_W,
    H = D.DECK_H;
  if (!kind || kind === 'none') return null;
  const S = (c, o = 1) => ({ fill: c ? css(c) : 'none', fillOpacity: o });
  const L = (c, w = 2, o = 1) => ({
    stroke: css(c),
    strokeWidth: w,
    strokeOpacity: o,
    fill: 'none',
  });
  return (
    <svg
      className="dk-deco"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {kind === 'dusk' && (
        <>
          <defs>
            <linearGradient id={`${id}d`} x2="0.8" y2="1">
              <stop stopColor={css('c2')} stopOpacity="0.3" />
              <stop offset="0.5" stopColor={css('bg')} />
              <stop offset="1" stopColor={css('c1')} stopOpacity="0.35" />
            </linearGradient>
          </defs>
          <rect width={W} height={H} fill={`url(#${id}d)`} />
        </>
      )}
      {kind === 'dots' && (
        <>
          <defs>
            <pattern
              id={`${id}p`}
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="20" cy="20" r="1.7" style={S('line')} />
            </pattern>
            <radialGradient id={`${id}v`} cx="50%" cy="45%" r="75%">
              <stop
                offset="0.45"
                style={{ stopColor: css('bg'), stopOpacity: 0 }}
              />
              <stop
                offset="1"
                style={{ stopColor: css('bg'), stopOpacity: 0.95 }}
              />
            </radialGradient>
          </defs>
          <rect width={W} height={H} fill={`url(#${id}p)`} />
          <rect width={W} height={H} fill={`url(#${id}v)`} />
        </>
      )}
      {kind === 'grid' && (
        <>
          <defs>
            <pattern
              id={`${id}p`}
              width="120"
              height="120"
              patternUnits="userSpaceOnUse"
              x="0"
              y="0"
            >
              <path d="M120 0H0V120" style={L('line', 1.5)} />
            </pattern>
            <radialGradient id={`${id}v`} cx="50%" cy="50%" r="70%">
              <stop
                offset="0.3"
                style={{ stopColor: css('bg'), stopOpacity: 0 }}
              />
              <stop
                offset="1"
                style={{ stopColor: css('bg'), stopOpacity: 1 }}
              />
            </radialGradient>
            <radialGradient id={`${id}g`} cx="85%" cy="0%" r="60%">
              <stop
                offset="0"
                style={{ stopColor: css('accent'), stopOpacity: 0.16 }}
              />
              <stop
                offset="1"
                style={{ stopColor: css('accent'), stopOpacity: 0 }}
              />
            </radialGradient>
          </defs>
          <rect width={W} height={H} fill={`url(#${id}p)`} />
          <rect width={W} height={H} fill={`url(#${id}v)`} />
          <rect width={W} height={H} fill={`url(#${id}g)`} />
        </>
      )}
      {kind === 'rules' && (
        <g>
          {Array.from({ length: Math.floor(H / 54) }, (_, i) => (
            <line
              key={i}
              x1="0"
              x2={W}
              y1={54 * (i + 1)}
              y2={54 * (i + 1)}
              style={L('line', 1.5, 0.75)}
            />
          ))}
          <line x1="96" x2="96" y1="0" y2={H} style={L('line', 2)} />
          <line x1={W - 96} x2={W - 96} y1="0" y2={H} style={L('line', 2)} />
          {Array.from({ length: Math.floor(W / 48) }, (_, i) => (
            <line
              key={'t' + i}
              x1={48 * i}
              x2={48 * i}
              y1="0"
              y2={i % 5 ? 12 : 24}
              style={L('muted', 1.5, 0.6)}
            />
          ))}
        </g>
      )}
      {kind === 'horizon' && (
        <g>
          <line x1="0" x2={W} y1="960" y2="960" style={L('ink', 2.5)} />
          <line
            x1={W / 2 - 260}
            x2={W / 2 + 260}
            y1="988"
            y2="988"
            style={L('ink', 2, 0.75)}
          />
          <line
            x1={W / 2 - 170}
            x2={W / 2 + 170}
            y1="1012"
            y2="1012"
            style={L('ink', 2, 0.6)}
          />
          <line
            x1={W / 2 - 90}
            x2={W / 2 + 90}
            y1="1036"
            y2="1036"
            style={L('ink', 2, 0.45)}
          />
        </g>
      )}
      {kind === 'spot' && (
        <>
          <defs>
            <radialGradient
              id={`${id}s`}
              cx="50%"
              cy="-12%"
              r="85%"
              gradientTransform="translate(0.5 0) scale(1 1.25) translate(-0.5 0)"
            >
              <stop
                offset="0"
                style={{ stopColor: '#ffffff', stopOpacity: 0.17 }}
              />
              <stop
                offset="0.55"
                style={{ stopColor: '#ffffff', stopOpacity: 0.04 }}
              />
              <stop
                offset="1"
                style={{ stopColor: '#ffffff', stopOpacity: 0 }}
              />
            </radialGradient>
            <radialGradient id={`${id}f`} cx="50%" cy="50%" r="50%">
              <stop
                offset="0"
                style={{ stopColor: css('accent'), stopOpacity: 0.2 }}
              />
              <stop
                offset="1"
                style={{ stopColor: css('accent'), stopOpacity: 0 }}
              />
            </radialGradient>
          </defs>
          <rect width={W} height={H} fill={`url(#${id}s)`} />
          <ellipse
            cx={W / 2}
            cy={H + 30}
            rx="980"
            ry="190"
            fill={`url(#${id}f)`}
          />
        </>
      )}
      {kind === 'mesh' && (
        <>
          <defs>
            {[
              ['a', 'accent'],
              ['b', 'c1'],
              ['c', 'c2'],
            ].map(([k, c]) => (
              <radialGradient
                key={k}
                id={`${id}${k}`}
                cx="50%"
                cy="50%"
                r="50%"
              >
                <stop
                  offset="0"
                  style={{ stopColor: css(c), stopOpacity: light ? 0.34 : 0.5 }}
                />
                <stop
                  offset="0.55"
                  style={{
                    stopColor: css(c),
                    stopOpacity: light ? 0.12 : 0.18,
                  }}
                />
                <stop
                  offset="1"
                  style={{ stopColor: css(c), stopOpacity: 0 }}
                />
              </radialGradient>
            ))}
          </defs>
          <ellipse
            cx={W - 260}
            cy="80"
            rx="980"
            ry="760"
            fill={`url(#${id}a)`}
          />
          <ellipse
            cx="120"
            cy={H - 40}
            rx="900"
            ry="640"
            fill={`url(#${id}b)`}
          />
          <ellipse
            cx={W * 0.62}
            cy={H + 120}
            rx="760"
            ry="420"
            fill={`url(#${id}c)`}
          />
        </>
      )}
      {kind === 'glow' && (
        <>
          <defs>
            <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0"
                style={{ stopColor: css('bg'), stopOpacity: 1 }}
              />
              <stop
                offset="0.45"
                style={{
                  stopColor: css('c3'),
                  stopOpacity: light ? 0.1 : 0.22,
                }}
              />
              <stop
                offset="0.78"
                style={{ stopColor: css('c2'), stopOpacity: light ? 0.2 : 0.5 }}
              />
              <stop
                offset="1"
                style={{
                  stopColor: css('c1'),
                  stopOpacity: light ? 0.32 : 0.78,
                }}
              />
            </linearGradient>
            <radialGradient id={`${id}s`} cx="50%" cy="50%" r="50%">
              <stop
                offset="0"
                style={{
                  stopColor: css('accent'),
                  stopOpacity: light ? 0.4 : 0.75,
                }}
              />
              <stop
                offset="0.4"
                style={{
                  stopColor: css('c1'),
                  stopOpacity: light ? 0.22 : 0.4,
                }}
              />
              <stop
                offset="1"
                style={{ stopColor: css('c1'), stopOpacity: 0 }}
              />
            </radialGradient>
          </defs>
          <rect width={W} height={H} fill={`url(#${id}l)`} />
          <ellipse
            cx={W / 2}
            cy={H + 60}
            rx="760"
            ry="300"
            fill={`url(#${id}s)`}
          />
        </>
      )}
      {kind === 'blueprint' && (
        <>
          <defs>
            <pattern
              id={`${id}m`}
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <path d="M24 0H0V24" style={L('accent', 1, 0.08)} />
            </pattern>
            <pattern
              id={`${id}M`}
              width="120"
              height="120"
              patternUnits="userSpaceOnUse"
            >
              <path d="M120 0H0V120" style={L('accent', 1.5, 0.15)} />
            </pattern>
            <radialGradient id={`${id}v`} cx="58%" cy="50%" r="68%">
              <stop
                offset="0.25"
                style={{ stopColor: css('bg'), stopOpacity: 0 }}
              />
              <stop
                offset="1"
                style={{ stopColor: css('bg'), stopOpacity: 0.96 }}
              />
            </radialGradient>
          </defs>
          <rect width={W} height={H} fill={`url(#${id}m)`} />
          <rect width={W} height={H} fill={`url(#${id}M)`} />
          <rect width={W} height={H} fill={`url(#${id}v)`} />
          {/* Crop marks at the corners, a registration mark at the top right. */}
          <g style={L('accent', 2, 0.55)}>
            {[
              [48, 48, 1, 1],
              [W - 48, 48, -1, 1],
              [48, H - 48, 1, -1],
              [W - 48, H - 48, -1, -1],
            ].map(([x, y, dx, dy], i) => (
              <path key={i} d={`M${x} ${y + 36 * dy}V${y}H${x + 36 * dx}`} />
            ))}
            <circle cx={W - 112} cy="112" r="14" />
            <path d={`M${W - 136} 112H${W - 88}M${W - 112} 88V136`} />
          </g>
        </>
      )}
      {kind === 'frame' && (
        <g>
          <line x1="128" x2={W - 128} y1="64" y2="64" style={L('ink', 3)} />
          <rect
            x={W - 128 - 22}
            y="80"
            width="22"
            height="22"
            style={S('accent')}
          />
          <line
            x1="128"
            x2={W - 128}
            y1={H - 56}
            y2={H - 56}
            style={L('line', 2)}
          />
        </g>
      )}
      {kind === 'blocks' && (
        <g>
          <circle cx={W - 30} cy="20" r="190" style={S('accent')} />
          <rect
            x="-70"
            y={H - 170}
            width="250"
            height="250"
            rx="56"
            transform={`rotate(14 55 ${H - 45})`}
            style={S('c1')}
          />
          <circle cx={W - 168} cy={H - 112} r="34" style={S('c2')} />
          <rect
            x={W - 330}
            y="40"
            width="90"
            height="36"
            rx="18"
            style={S('c3')}
          />
        </g>
      )}
      {kind === 'shapes' && (
        <g>
          <circle cx={W - 150} cy="150" r="270" style={S('card')} />
          <circle cx="110" cy={H - 70} r="210" style={S('card', 0.85)} />
          <circle cx={W - 64} cy={H - 210} r="30" style={S('c1')} />
          <rect
            x="56"
            y="56"
            width="88"
            height="36"
            rx="18"
            style={S('c2', 0.9)}
          />
        </g>
      )}
    </svg>
  );
}

/** A slide's ground: its colour, its picture (dimmed) and the theme's
    decoration. */
export function Ground({ deck, slide, pic }) {
  const t = D.themeOf(deck);
  const bg = slide.bg || {};
  const img = bg.image ? pic?.(bg.image) : null;
  return (
    <div
      className="dk-ground"
      style={{ background: bg.color ? css(bg.color) : 'var(--dk-bg)' }}
    >
      {img && (
        <img className="dk-ground-img" src={img} alt="" draggable="false" />
      )}
      {img && bg.dim ? (
        <div className="dk-ground-dim" style={{ opacity: bg.dim }} />
      ) : null}
      {slide.deco !== false && !img && (
        <Deco kind={t.deco} light={deck.mode === 'light'} />
      )}
    </div>
  );
}

/* ---------- elements ---------- */

/** A line's runs as spans; by word, each word its own (built in turn). */
function Runs({ line, words, base = 0 }) {
  const runs = D.parseRuns(line);
  if (!runs.length) return '​';
  let k = base;
  return runs.map((r, i) => {
    const cls = (r.b ? ' b' : '') + (r.i ? ' i' : '') + (r.a ? ' a' : '');
    if (!words)
      return (
        <span key={i} className={'dk-run' + cls}>
          {r.t}
        </span>
      );
    return r.t.split(/(\s+)/).map((w, j) =>
      !w ? null : /^\s+$/.test(w) ? (
        <span key={i + '.' + j} className={'dk-run' + cls}>
          {w}
        </span>
      ) : (
        <span
          key={i + '.' + j}
          className={'dk-run dk-word' + cls}
          data-part={k++}
        >
          {w}
        </span>
      ),
    );
  });
}

export function textCss(s, deck) {
  return {
    fontFamily: familyCss(s.font, deck),
    fontSize: s.size,
    fontWeight: s.weight,
    color: css(s.color),
    textAlign: s.align,
    lineHeight: s.lh,
    letterSpacing: s.ls ? `${s.ls}em` : undefined,
    textTransform: s.upper ? 'uppercase' : undefined,
    fontStyle: s.italic ? 'italic' : undefined,
    // Headlines break into even lines; other words avoid a lone last word.
    textWrap: s.font === 'display' ? 'balance' : 'pretty',
  };
}

/** A text element's lines, as shown (and as its editor starts). */
export function TextBody({ el, deck, by = el.build?.by }) {
  const s = D.fittedTextStyle(el, deck);
  const lines = String(el.text ?? '').split('\n');
  let words = 0;
  return lines.map((line, i) => {
    const base = words;
    if (by === 'word') words += line.split(/\s+/).filter(Boolean).length;
    const lead =
      i === 0 && s.dot ? (
        <i className="dk-dot" style={{ background: css(s.dot) }} />
      ) : null;
    const marker =
      s.list && line.trim()
        ? s.list === 'number'
          ? `${lines.slice(0, i + 1).filter((l) => l.trim()).length}.`
          : s.list === 'dash'
            ? '–'
            : '•'
        : null;
    const body = <Runs line={line} words={by === 'word'} base={base} />;
    return (
      <div
        key={i}
        className={'dk-ln' + (marker ? ' li' : '')}
        data-part={by === 'line' ? i : undefined}
      >
        {marker && (
          <span
            className="dk-mk"
            style={{ color: s.list === 'number' ? css('accent') : undefined }}
          >
            {marker}
          </span>
        )}
        {s.plate ? (
          <span className="dk-plate" style={{ background: css(s.plate) }}>
            {lead}
            {body}
          </span>
        ) : (
          <>
            {lead}
            {body}
          </>
        )}
      </div>
    );
  });
}

/** A shape as SVG in its own box. */
export function ShapeSvg({ el }) {
  const { w, h } = el;
  const fill = el.fill ? css(el.fill) : 'none';
  const stroke = el.stroke ? css(el.stroke) : 'none';
  const sw = el.sw || 0;
  const common = {
    style: {
      fill,
      stroke: el.stroke ? stroke : undefined,
      strokeWidth: el.stroke ? sw : undefined,
    },
  };
  let body = null;
  const inset = el.stroke ? sw / 2 : 0;
  switch (el.shape) {
    case 'ellipse':
      body = (
        <ellipse
          cx={w / 2}
          cy={h / 2}
          rx={Math.max(0, w / 2 - inset)}
          ry={Math.max(0, h / 2 - inset)}
          {...common}
        />
      );
      break;
    case 'triangle':
      body = (
        <polygon
          points={`${w / 2},${inset} ${w - inset},${h - inset} ${inset},${h - inset}`}
          {...common}
        />
      );
      break;
    // Solar Linear by 480 Design, CC BY 4.0. Paths from Iconify.
    case 'solar-arrow-right':
    case 'solar-arrow-right-up':
      body = (
        <svg width={w} height={h} viewBox="0 0 24 24">
          <path
            fill="none"
            stroke={css(el.fill || 'ink')}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
            d={
              el.shape === 'solar-arrow-right'
                ? 'M4 12H20M14 18L20 12L14 6'
                : 'M6 18L18 6M18 15V6H9'
            }
          />
        </svg>
      );
      break;
    case 'arch':
      body = (
        <path
          d={`M0 ${h} V${w / 2} A${w / 2} ${w / 2} 0 0 1 ${w} ${w / 2} V${h} H${w * 0.68} V${w / 2} A${w * 0.18} ${w * 0.18} 0 0 0 ${w * 0.32} ${w / 2} V${h} Z`}
          {...common}
        />
      );
      break;
    case 'half':
      body = (
        <path
          d={`M${inset} ${h} A${w / 2 - inset} ${h - inset} 0 0 1 ${w - inset} ${h} Z`}
          {...common}
        />
      );
      break;
    case 'line':
    case 'arrow': {
      const lw = el.sw || 3;
      const col = css(el.stroke || el.fill || 'ink');
      const head = el.shape === 'arrow' ? Math.max(14, lw * 4) : 0;
      body = (
        <g
          style={{
            stroke: col,
            strokeWidth: lw,
            fill: 'none',
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          }}
        >
          <line
            x1={lw / 2}
            y1={h / 2}
            x2={w - (head ? lw : lw / 2)}
            y2={h / 2}
          />
          {head > 0 && (
            <path
              d={`M${w - head} ${h / 2 - head * 0.6} L${w - lw / 2} ${h / 2} L${w - head} ${h / 2 + head * 0.6}`}
            />
          )}
        </g>
      );
      break;
    }
    case 'dots': {
      const rows = el.rows || 1,
        cols = el.cols || 16;
      const cw = w / cols,
        ch = h / rows;
      const r = Math.max(1, Math.min(cw, ch) * 0.32);
      body = (
        <g style={{ fill }}>
          {Array.from({ length: rows * cols }, (_, k) => (
            <circle
              key={k}
              cx={cw * ((k % cols) + 0.5)}
              cy={ch * (Math.floor(k / cols) + 0.5)}
              r={r}
            />
          ))}
        </g>
      );
      break;
    }
    case 'ticks': {
      // A ruler: a fine tick every so often across its width.
      const n = el.cols || 80;
      const lw = el.sw || 2;
      body = (
        <g
          style={{
            stroke: css(el.stroke || el.fill || 'line'),
            strokeWidth: lw,
          }}
        >
          {Array.from({ length: n + 1 }, (_, k) => {
            const x = lw / 2 + ((w - lw) * k) / n;
            return <line key={k} x1={x} x2={x} y1="0" y2={h} />;
          })}
        </g>
      );
      break;
    }
    case 'rules': {
      const rows = el.rows || 4;
      const lw = el.sw || 2;
      body = (
        <g
          style={{
            stroke: css(el.stroke || el.fill || 'line'),
            strokeWidth: lw,
          }}
        >
          {Array.from({ length: rows }, (_, k) => {
            const y = rows === 1 ? h / 2 : lw / 2 + ((h - lw) * k) / (rows - 1);
            return <line key={k} x1="0" x2={w} y1={y} y2={y} />;
          })}
        </g>
      );
      break;
    }
    default:
      body = (
        <rect
          x={inset}
          y={inset}
          width={Math.max(0, w - 2 * inset)}
          height={Math.max(0, h - 2 * inset)}
          rx={Math.min(el.radius || 0, w / 2, h / 2)}
          {...common}
        />
      );
  }
  return (
    <svg
      className="dk-svg"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      overflow="visible"
    >
      {body}
    </svg>
  );
}

/* ---------- tables and charts ---------- */

// A table cell's sides: its words this far in, but for its rows' names
// (the first column), which line up with the slide's left margin.
export const CELL_PAD = 24;
export const cellPad = (e, c) =>
  c === 0 && e.first !== false && !e.stripe ? 0 : CELL_PAD;
/** A cell's words, as CSS. */
export const cellCss = (e, r, c, deck) => {
  const cs = D.cellStyle(e, r, c);
  return {
    fontFamily: familyCss(cs.font, deck),
    fontSize: cs.size,
    fontWeight: cs.weight,
    color: css(cs.color),
    textAlign: cs.align,
  };
};

/** A table: its rows' bands, the card under the column it argues for, the
    rules between its rows and its cells (`cell`, [row, column], being
    typed in: left for its editor to draw). */
export function TableView({ el, deck, cell }) {
  const g = D.tableGeom(el);
  const t = D.themeOf(deck);
  const start = el.head !== false ? 1 : 0;
  const rule = (k, y, color, h = 2) => (
    <div
      key={k}
      className="dk-tbl-rule"
      style={{ top: y - h / 2, height: h, background: css(color) }}
    />
  );
  return (
    <div className="dk-tbl">
      {el.mark != null && (
        <div
          className="dk-tbl-mark"
          style={{
            left: g.xs[el.mark],
            width: g.ws[el.mark],
            borderRadius: t.radius ? Math.min(t.radius, 24) : 0,
          }}
        />
      )}
      {el.stripe &&
        g.ys.map((y, i) =>
          i >= start && (i - start) % 2 === 1 ? (
            <div
              key={'b' + i}
              className="dk-tbl-band"
              style={{ top: y, height: g.hs[i] }}
            />
          ) : null,
        )}
      {el.lines && start === 1 && g.rows > 1 && rule('h', g.ys[1], 'ink')}
      {el.lines &&
        g.ys.map((y, i) => (i > start ? rule('r' + i, y, el.lines) : null))}
      {el.cells.map((row, r) =>
        row.map((v, c) => (
          <div
            key={r + ':' + c}
            className="dk-tbl-cell"
            data-cell={`${r},${c}`}
            style={{
              left: g.xs[c],
              top: g.ys[r],
              width: g.ws[c],
              height: g.hs[r],
              paddingLeft: cellPad(el, c),
              paddingRight: CELL_PAD,
              visibility:
                cell && cell[0] === r && cell[1] === c ? 'hidden' : undefined,
              ...cellCss(el, r, c, deck),
            }}
          >
            {String(v)
              .split('\n')
              .map((ln, i) => (
                <div key={i} className="dk-ln">
                  <Runs line={ln} />
                </div>
              ))}
          </div>
        )),
      )}
    </div>
  );
}

/** `n` colours for a chart's series or slices in `deck`'s look: its
    accent and marks, then ink and muted, each once (a look whose marks
    repeat its accent gives fewer), then lighter ones of those. */
export function chartColors(deck, n) {
  const p = D.paletteOf(deck);
  const seen = new Set();
  const base = D.CHART_COLORS.filter((t) => {
    const v = String(p[t] || '').toLowerCase();
    if (!v || seen.has(v) || v === String(p.bg).toLowerCase()) return false;
    seen.add(v);
    return true;
  }).map(css);
  const out = [];
  for (let i = 0; out.length < n; i++)
    out.push(
      i < base.length
        ? base[i]
        : `color-mix(in srgb, ${base[i % base.length]} 50%, ${css('bg')})`,
    );
  return out;
}

// About how wide `text` is at `size` px, to make room for it before it's drawn.
const textW = (text, size) => String(text).length * size * 0.56;

/** A chart: bars, lines or a donut, with its legend, value labels, grid
    and labels, in the deck's colours and text font. */
export function ChartSvg({ el, deck }) {
  const { w, h } = el;
  const fs = el.style?.size ?? 28;
  const ink = css(el.style?.color || 'ink');
  const sub = css('muted');
  const colours = chartColors(
    deck,
    el.kind === 'donut' ? el.labels.length : el.series.length,
  );
  const colour = (i) => colours[i];
  const font = {
    fontFamily: familyCss(el.style?.font || 'text', deck),
    fontSize: fs,
  };
  const legend = (items, x, y, gap = fs * 1.4) => {
    let at = x;
    return items.map((it, i) => {
      const g = (
        <g key={'l' + i} transform={`translate(${at} ${y})`}>
          <circle
            cx={fs * 0.32}
            cy={-fs * 0.34}
            r={fs * 0.32}
            style={{ fill: it.color }}
          />
          <text x={fs * 0.9} style={{ fill: ink }}>
            {it.name}
          </text>
        </g>
      );
      at += fs * 0.9 + textW(it.name, fs) + gap;
      return g;
    });
  };
  if (el.kind === 'donut') {
    const vals = (el.series[0]?.values || []).map((v) => Math.max(0, v));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const share = (v) => `${Math.round((v / total) * 100)}%`;
    const rows = el.labels.map((l, i) => ({
      name: l,
      color: colour(i),
      v: vals[i],
    }));
    // The donut and its legend side by side, together in the middle.
    const lw = el.legend
      ? Math.min(
          w * 0.5,
          Math.max(
            ...rows.map(
              (r) =>
                textW(r.name, fs) + (el.values ? textW('100%', fs) + fs : 0),
            ),
          ) +
            fs * 1.6,
        )
      : 0;
    const gap = lw ? fs * 2.5 : 0;
    const R = Math.max(10, Math.min(h, w - lw - gap) / 2 - 2);
    const r0 = R * 0.62;
    const left = (w - (2 * R + gap + lw)) / 2;
    const cx = left + R,
      cy = h / 2;
    const lx = left + 2 * R + gap;
    const p = (a, rr) => [cx + rr * Math.sin(a), cy - rr * Math.cos(a)];
    let a = 0;
    const big = vals.indexOf(Math.max(...vals));
    return (
      <svg
        className="dk-svg dk-chartsvg"
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        overflow="visible"
        style={font}
      >
        {vals.map((v, i) => {
          if (!v) return null;
          const a0 = a,
            a1 = a + Math.min(Math.PI * 2 - 1e-4, (v / total) * Math.PI * 2);
          a += (v / total) * Math.PI * 2;
          const L = a1 - a0 > Math.PI ? 1 : 0;
          const [x0, y0] = p(a0, R),
            [x1, y1] = p(a1, R),
            [x2, y2] = p(a1, r0),
            [x3, y3] = p(a0, r0);
          return (
            <path
              key={i}
              d={`M${x0} ${y0}A${R} ${R} 0 ${L} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${L} 0 ${x3} ${y3}Z`}
              style={{
                fill: colour(i),
                stroke: css('bg'),
                strokeWidth: Math.max(2, fs * 0.12),
                strokeLinejoin: 'round',
              }}
            />
          );
        })}
        {el.values && big >= 0 && vals[big] > 0 && (
          <>
            <text
              x={cx}
              y={cy + fs * 0.35}
              textAnchor="middle"
              style={{ fill: ink, fontSize: fs * 2.2, fontWeight: 600 }}
            >
              {share(vals[big])}
            </text>
            <text
              x={cx}
              y={cy + fs * 1.9}
              textAnchor="middle"
              style={{ fill: sub }}
            >
              {el.labels[big]}
            </text>
          </>
        )}
        {el.legend &&
          rows.map((r, i) => {
            const y =
              cy -
              ((rows.length - 1) * fs * 1.7) / 2 +
              i * fs * 1.7 +
              fs * 0.35;
            const x = lx;
            return (
              <g key={'l' + i}>
                <circle
                  cx={x + fs * 0.32}
                  cy={y - fs * 0.34}
                  r={fs * 0.32}
                  style={{ fill: r.color }}
                />
                <text x={x + fs * 0.9} y={y} style={{ fill: ink }}>
                  {r.name}
                </text>
                {el.values && (
                  <text
                    x={lx + lw}
                    y={y}
                    textAnchor="end"
                    style={{ fill: sub }}
                  >
                    {share(r.v)}
                  </text>
                )}
              </g>
            );
          })}
      </svg>
    );
  }
  const all = el.series.flatMap((x) => x.values);
  const sc = D.chartScale(all.length ? all : [0]);
  const ticks = [];
  for (let v = sc.lo; v <= sc.hi + sc.step / 2; v += sc.step)
    ticks.push(Math.round(v * 1e6) / 1e6);
  const tw = el.grid
    ? Math.max(...ticks.map((v) => textW(D.chartNum(el, v), fs * 0.82))) +
      fs * 0.7
    : 0;
  const lh = el.legend ? fs * 2 : 0;
  const x0 = tw,
    x1 = w;
  const y0 = lh + (el.values ? fs * 1.5 : fs * 0.6),
    y1 = h - fs * 1.9;
  const Y = (v) => y1 - ((v - sc.lo) / (sc.hi - sc.lo || 1)) * (y1 - y0);
  const n = Math.max(1, el.labels.length);
  const gw = (x1 - x0) / n;
  const k = el.series.length;
  const bw = (gw * 0.64) / k;
  const tag = (v) => D.chartNum(el, v);
  return (
    <svg
      className="dk-svg dk-chartsvg"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      overflow="visible"
      style={font}
    >
      {el.legend &&
        legend(
          el.series.map((x, i) => ({
            name: x.name || `Series ${i + 1}`,
            color: colour(i),
          })),
          0,
          fs,
        )}
      {el.grid &&
        ticks.map((v) => (
          <g key={'t' + v}>
            <line
              x1={x0}
              x2={x1}
              y1={Y(v)}
              y2={Y(v)}
              style={{ stroke: css('line'), strokeWidth: 2 }}
            />
            <text
              x={x0 - fs * 0.5}
              y={Y(v) + fs * 0.3}
              textAnchor="end"
              style={{ fill: sub, fontSize: fs * 0.82 }}
            >
              {tag(v)}
            </text>
          </g>
        ))}
      <line
        x1={x0}
        x2={x1}
        y1={Y(0)}
        y2={Y(0)}
        style={{ stroke: sub, strokeWidth: 2 }}
      />
      {el.kind === 'bar' &&
        el.series.map((x, s) =>
          x.values.map((v, i) => {
            const bx = x0 + i * gw + gw * 0.18 + s * bw;
            const top = Y(Math.max(v, 0)),
              bot = Y(Math.min(v, 0));
            return (
              <g key={s + ':' + i}>
                <rect
                  x={bx + bw * 0.04}
                  y={top}
                  width={bw * 0.92}
                  height={Math.max(0, bot - top)}
                  rx={Math.min(6, bw * 0.1)}
                  style={{ fill: colour(s) }}
                />
                {el.values && (
                  <text
                    x={bx + bw / 2}
                    y={v < 0 ? bot + fs * 1.1 : top - fs * 0.45}
                    textAnchor="middle"
                    style={{
                      fill: ink,
                      fontSize: fs * (k > 2 ? 0.72 : 0.86),
                      fontWeight: 600,
                    }}
                  >
                    {tag(v)}
                  </text>
                )}
              </g>
            );
          }),
        )}
      {el.kind === 'line' &&
        el.series.map((x, s) => {
          const pts = x.values.map((v, i) => [x0 + (i + 0.5) * gw, Y(v)]);
          return (
            <g key={'s' + s}>
              <polyline
                points={pts.map((q) => q.join(',')).join(' ')}
                style={{
                  fill: 'none',
                  stroke: colour(s),
                  strokeWidth: Math.max(4, fs * 0.22),
                  strokeLinejoin: 'round',
                  strokeLinecap: 'round',
                }}
              />
              {pts.map(([px, py], i) => (
                <g key={i}>
                  <circle
                    cx={px}
                    cy={py}
                    r={Math.max(5, fs * 0.32)}
                    style={{
                      fill: colour(s),
                      stroke: css('bg'),
                      strokeWidth: Math.max(3, fs * 0.12),
                    }}
                  />
                  {el.values && (
                    <text
                      x={px}
                      y={py - fs * 0.75}
                      textAnchor="middle"
                      style={{
                        fill: ink,
                        fontSize: fs * 0.82,
                        fontWeight: 600,
                      }}
                    >
                      {tag(x.values[i])}
                    </text>
                  )}
                </g>
              ))}
            </g>
          );
        })}
      {el.labels.map((l, i) => (
        <text
          key={'x' + i}
          x={x0 + (i + 0.5) * gw}
          y={h - fs * 0.45}
          textAnchor="middle"
          style={{ fill: sub }}
        >
          {l}
        </text>
      ))}
    </svg>
  );
}

/** Where an element stands on the stage, as CSS. */
export const boxCss = (e) => ({
  left: e.x,
  top: e.y,
  width: e.w,
  height: e.h,
  transform: e.rot ? `rotate(${e.rot}deg)` : undefined,
  opacity: e.opacity != null && e.opacity < 1 ? e.opacity : undefined,
});

/** Over a linked thing while it's presented: its address, opened in a
    new browser tab by the click itself (so a browser lets it, and a popup
    window's click opens it too). */
function LinkOver({ href }) {
  let host = href;
  try {
    host = new URL(href).host;
  } catch {
    // (A link as decks.js keeps it is always an address.)
  }
  return (
    <a
      className="dk-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open ${host}`}
      draggable="false"
      tabIndex={-1}
    />
  );
}

export const El = memo(function El({
  el,
  deck,
  pic,
  hidden,
  held,
  editing,
  live,
  cell,
  still,
  play,
  links = play,
}) {
  const cls =
    'dk-el dk-' +
    el.type +
    (hidden ? ' dk-hide' : '') +
    (editing ? ' dk-editing' : '') +
    (el.link && links ? ' dk-linked' : '');
  const go = el.link && links ? <LinkOver href={el.link} /> : null;
  if (el.type === 'table')
    return (
      <div className={cls} data-el={el.id} style={boxCss(el)}>
        <TableView el={el} deck={deck} cell={editing ? cell : null} />
        {go}
      </div>
    );
  if (el.type === 'chart')
    return (
      <div className={cls} data-el={el.id} style={boxCss(el)}>
        <ChartSvg el={el} deck={deck} />
        {go}
      </div>
    );
  if (el.type === 'text') {
    const s = D.fittedTextStyle(el, deck);
    return (
      <div className={cls} data-el={el.id} style={boxCss(el)}>
        <div className={'dk-tx v-' + s.valign} style={textCss(s, deck)}>
          {!editing && <TextBody el={el} deck={deck} />}
        </div>
        {go}
      </div>
    );
  }
  if (el.type === 'shape')
    return (
      <div className={cls} data-el={el.id} style={boxCss(el)}>
        <ShapeSvg el={el} />
        {go}
      </div>
    );
  if (el.type === 'browser')
    return (
      <div className={cls} data-el={el.id} style={boxCss(el)}>
        <BrowserEl
          el={el}
          pic={pic}
          still={still}
          play={play}
          live={live}
          links={links}
        />
      </div>
    );
  if (el.type === 'video' || el.type === 'page' || el.type === 'model')
    return (
      <div
        className={cls}
        data-el={el.id}
        style={{ ...boxCss(el), borderRadius: el.radius || undefined }}
      >
        <Media
          el={el}
          pic={pic}
          still={still}
          play={play}
          live={live}
          held={held}
        />
        {el.making && live && <Making el={el} />}
        {go}
      </div>
    );
  const url = pic?.(el.src);
  return (
    <div
      className={cls + (el.making && live ? ' is-making' : '')}
      data-el={el.id}
      style={{ ...boxCss(el), borderRadius: el.radius || undefined }}
    >
      {el.making && live && <Making el={el} />}
      {url ? (
        <img
          src={url}
          alt={el.alt || ''}
          draggable="false"
          style={{
            objectFit: el.fit || 'cover',
            filter: el.grayscale ? 'grayscale(1)' : undefined,
          }}
        />
      ) : (
        <div
          className={'dk-img-ph' + (live ? ' live' : '')}
          style={el.radius ? { borderRadius: el.radius } : undefined}
        >
          {live && (
            <>
              <Icon name="image" />
              <span>Add a picture</span>
            </>
          )}
        </div>
      )}
      {go}
    </div>
  );
});

/** Slide `slide` of `deck` at `width` px wide. `hidden`: ids of elements
    not built in yet; `held`: ids of videos waiting for their click
    (decks.js heldVideos; without it, every video that doesn't play by
    itself waits, as in the editor); `editing`: the text being typed in (its editor goes
    on top); `live`: in the editor, where an empty picture says so;
    `play`: presented, its pages and 3D models taking the pointer, and its
    links (`links`, a presenter view's slide too) opened by a click; `still`:
    videos, pages and models as their pictures (thumbnails, exports);
    `children`: drawn over the slide, in its own pixels (handles). */
export function SlideView({
  deck,
  slide,
  width,
  pic,
  hidden,
  held,
  editing,
  editCell = null,
  live = false,
  play = false,
  links = play,
  still = false,
  number = null,
  className = '',
  children,
  stageRef,
  onPointerDown,
  style,
}) {
  const k = width / D.DECK_W;
  const vars = useMemo(
    () => deckVars(deck),
    [deck.look, deck.mode, deck.fonts],
  );
  useEffect(() => loadDeckFonts(deck), [deck.fonts, deck.slides]);
  if (!slide) return null;
  return (
    <div
      className={'dk-frame ' + className}
      style={{ width, height: (width * D.DECK_H) / D.DECK_W, ...style }}
    >
      <div
        className="dk-slide"
        ref={stageRef}
        data-slide={slide.id}
        style={{ ...vars, transform: `scale(${k})` }}
        onPointerDown={onPointerDown}
      >
        <Ground deck={deck} slide={slide} pic={pic} />
        {slide.els.map((e) => (
          <El
            key={e.id}
            el={e}
            deck={deck}
            pic={pic}
            hidden={hidden?.has(e.id)}
            held={held ? held.has(e.id) : undefined}
            editing={editing === e.id}
            live={live}
            play={play}
            links={links}
            still={still}
            cell={editing === e.id ? editCell : null}
          />
        ))}
        {number != null && (
          <div className="dk-num">
            <El el={D.numberEl(number)} deck={deck} />
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** A slide at a fixed size, as a picture (a thumbnail). */
export const SlideThumb = memo(function SlideThumb({
  deck,
  slide,
  width,
  pic,
  number = null,
}) {
  return (
    <SlideView
      deck={deck}
      slide={slide}
      width={width}
      pic={pic}
      number={number}
      className="dk-thumb"
      still
    />
  );
});
