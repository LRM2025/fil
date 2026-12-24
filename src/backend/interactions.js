/* Interactions on a page's layers, as Framer's: what a click does, and
   layers that open over the page (overlays). Each is an attribute on its
   layer, as motion is (motion.js):

     data-fil-click="go; to: about.html"            a page of the site
     data-fil-click="go; to: #pricing"              a place on this page
     data-fil-click="go; to: https://x.com; tab: new"
     data-fil-click="open; overlay: sign-up"        an overlay, by its id
     data-fil-click="close"                         the overlay it's in
     data-fil-click="state; to: next"               its component's next state
     data-fil-click="state; to: Open; of: faq-2"    another one's (by its id;
                                                    "all <key>": every one)
     data-fil-click="close | go; to: #pricing"      one after the other
     data-fil-click="toggle"                        the <details> it's in
                                                    opens or closes (an
                                                    FAQ); "of: <id>" shows
                                                    or hides that layer
     data-fil-click="show; of: tab-2"               that layer shows, the
                                                    others beside it that a
                                                    click shows hide (tabs)
     data-fil-click="slide; of: reel; to: next"     a row that scrolls
                                                    sideways moves on a card
                                                    (a carousel; or prev)
     data-fil-click="zoom"                          its picture, full screen,
                                                    with the others beside
                                                    it that zoom (a lightbox)

     data-fil-overlay="center; backdrop: dim"       a layer that opens over
                                                    the page (center, top,
                                                    bottom, left or right)

   A component's states are its variants (designSystem.js): what each
   changes from the main, layer by layer, goes with the component's CSS
   (components.js statesCss) for what plays them to read. A click on a
   layer inside an open overlay that leads to a place on the page closes it.
   Tabs need no component: the trigger of the layer that shows in the file
   has the look a current tab has, and a click hands it to the one clicked
   (their style and class trade places).

   What plays them (interactionScript) is added wherever the page is shown
   or leaves Fil (withInteractions), never into the file. In the Design tab
   it runs still: overlays stay closed, but for the one being edited.
   Pure: the studio and the server share it. */

import { withFilters, withoutFilters, filtersGuide } from './siteFilters.js';

export const CLICK = 'data-fil-click';
export const OVERLAY = 'data-fil-overlay';
/** On a component on the page, the state a click switched it to. */
export const STATE = 'data-fil-state';

/** What a click can do, in the order the inspector offers them. */
export const ACTIONS = {
  go: {
    label: 'Go to',
    icon: 'link',
    hint: 'A page, a place on this page or another site',
  },
  open: {
    label: 'Open overlay',
    icon: 'frame',
    hint: 'A layer that opens over the page',
  },
  close: {
    label: 'Close overlay',
    icon: 'x',
    hint: 'The one it’s in, or another',
  },
  state: {
    label: 'Switch state',
    icon: 'component',
    hint: 'A component to another of its variants',
  },
  toggle: {
    label: 'Open or close',
    icon: 'chev-d',
    hint: 'An FAQ’s answer, or a layer to show and hide',
  },
  show: {
    label: 'Show one',
    icon: 'layers',
    hint: 'A tab’s panel, the others beside it hidden',
  },
  slide: {
    label: 'Slide',
    icon: 'slides',
    hint: 'A carousel to its next or previous card',
  },
  zoom: {
    label: 'Zoom picture',
    icon: 'expand',
    hint: 'Its picture, full screen',
  },
};
export const ACTION_KINDS = Object.keys(ACTIONS);

/** Where an overlay opens. */
export const SPOTS = [
  { v: 'center', label: 'Centre', tip: 'In the middle of the screen' },
  { v: 'top', label: 'Top', tip: 'Along the top, the screen’s width' },
  { v: 'bottom', label: 'Bottom', tip: 'Along the bottom, the screen’s width' },
  { v: 'left', label: 'Left', tip: 'Down the left side, the screen’s height' },
  {
    v: 'right',
    label: 'Right',
    tip: 'Down the right side, the screen’s height',
  },
  {
    v: 'anchor',
    label: 'By what opens it',
    tip: 'A popover, beside the layer clicked',
  },
];
/** What's behind an open overlay. */
export const BACKDROPS = [
  { v: 'dim', label: 'Dim', tip: 'The page darkened behind it' },
  { v: 'blur', label: 'Blur', tip: 'The page blurred behind it' },
  { v: 'none', label: 'None', tip: 'The page as it is' },
];
const SPOT_SET = new Set(SPOTS.map((s) => s.v));
const BACKDROP_SET = new Set(BACKDROPS.map((b) => b.v));
export const OVERLAY_DEFAULT = {
  at: 'center',
  backdrop: 'dim',
  outside: 'close',
};

// A value's ; and | (and %) written so they don't end it.
const quote = (v) =>
  String(v).replace(/%/g, '%25').replace(/;/g, '%3B').replace(/\|/g, '%7C');
const unquote = (v) =>
  String(v).replace(/%7C/gi, '|').replace(/%3B/gi, ';').replace(/%25/g, '%');

/** A click's actions: [{ do, to?, tab?, overlay?, of? }], those Fil knows. */
export function parseClick(value) {
  return String(value ?? '')
    .split('|')
    .map((part) => {
      const bits = part.split(';').map((s) => s.trim());
      const a = { do: (bits.shift() || '').toLowerCase() };
      for (const b of bits) {
        const i = b.indexOf(':');
        if (i > 0)
          a[b.slice(0, i).trim().toLowerCase()] = unquote(
            b.slice(i + 1).trim(),
          );
      }
      return a;
    })
    .filter((a) => ACTIONS[a.do]);
}

// Each action's settings, in the order they're written.
const KEYS = {
  go: ['to', 'tab'],
  open: ['overlay'],
  close: ['overlay'],
  state: ['to', 'of'],
  toggle: ['of'],
  show: ['of'],
  slide: ['of', 'to'],
  zoom: [],
};

/** Actions as the attribute's value; null for none. */
export function formatClick(list) {
  const out = (list || [])
    .filter((a) => ACTIONS[a?.do])
    .map((a) =>
      [
        a.do,
        ...KEYS[a.do]
          .filter((k) => a[k] != null && String(a[k]).trim() !== '')
          .map((k) => `${k}: ${quote(String(a[k]).trim())}`),
      ].join('; '),
    );
  return out.length ? out.join(' | ') : null;
}

/** An overlay's settings: { at, backdrop, outside }. */
export function parseOverlay(value) {
  const bits = String(value ?? '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  const o = { ...OVERLAY_DEFAULT };
  if (bits[0] && !bits[0].includes(':') && SPOT_SET.has(bits[0].toLowerCase()))
    o.at = bits.shift().toLowerCase();
  for (const b of bits) {
    const i = b.indexOf(':');
    if (i < 0) continue;
    const k = b.slice(0, i).trim().toLowerCase(),
      v = b
        .slice(i + 1)
        .trim()
        .toLowerCase();
    if (k === 'backdrop' && BACKDROP_SET.has(v)) o.backdrop = v;
    if (k === 'outside' && (v === 'close' || v === 'stay')) o.outside = v;
  }
  return o;
}
/** Overlay settings as the attribute's value: only what isn't the default
    after where it opens. */
export function formatOverlay(o = {}) {
  const at = SPOT_SET.has(o.at) ? o.at : 'center';
  const out = [at];
  if (BACKDROP_SET.has(o.backdrop) && o.backdrop !== 'dim')
    out.push(`backdrop: ${o.backdrop}`);
  if (o.outside === 'stay') out.push('outside: stay');
  return out.join('; ');
}

/* ---------- a component's states, for what plays them ---------- */

/** The table of a component's states that rides in its CSS, as a custom
    property on its instances: { k: key, n: [variant names], s: [[path,
    property, [value in the main, in each variant]]] }, a value null where
    the layer has none (a property it drops), `path` its child indexes from
    the instance ("0.2"). `[hidden]` stands for the hidden attribute (1 or
    0). Encoded so it's one CSS string no page can break out of. */
export function statesRule(key, table) {
  if (!table?.s?.length || !/^[\w-]+$/.test(key)) return '';
  return `/*fil:states*/\n.fc-${key} { --fil-states: "${encodeURIComponent(JSON.stringify({ k: key, ...table }))}"; }`;
}

/* ---------- what plays them ---------- */

// Runs in the page: nothing here may use anything outside it. `still`: the
// Design tab's copy, where clicks select and only the overlay being
// edited shows (filClick.show).
function interactionRuntime(still) {
  const w = window,
    d = document;
  if (w.filClick) return;
  const CLICK = 'data-fil-click',
    OVERLAY = 'data-fil-overlay',
    STATE = 'data-fil-state';
  const root = d.documentElement;
  const unquote = (v) =>
    String(v).replace(/%7C/gi, '|').replace(/%3B/gi, ';').replace(/%25/g, '%');
  const actionsOf = (v) =>
    String(v || '')
      .split('|')
      .map((part) => {
        const bits = part.split(';').map((s) => s.trim());
        const a = { do: (bits.shift() || '').toLowerCase() };
        bits.forEach((b) => {
          const i = b.indexOf(':');
          if (i > 0)
            a[b.slice(0, i).trim().toLowerCase()] = unquote(
              b.slice(i + 1).trim(),
            );
        });
        return a;
      })
      .filter((a) => a.do);
  const settingsOf = (el) => {
    const bits = String(el.getAttribute(OVERLAY) || '')
      .split(';')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const o = { at: 'center', backdrop: 'dim', outside: 'close' };
    if (bits[0] && /^(center|top|bottom|left|right|anchor)$/.test(bits[0]))
      o.at = bits.shift();
    bits.forEach((b) => {
      const m = /^(backdrop|outside)\s*:\s*(\w+)$/.exec(b);
      if (m) o[m[1]] = m[2];
    });
    return o;
  };
  // Rules of our own, in no element: the page's own reads of its styles
  // (and the Design tab's) never see them.
  const sheet = (() => {
    try {
      const s = new CSSStyleSheet();
      d.adoptedStyleSheets = d.adoptedStyleSheets.concat([s]);
      return (css) => s.replaceSync(css);
    } catch (e) {
      const el = d.createElement('style');
      el.setAttribute('data-fil-interactions', '');
      (d.head || root).appendChild(el);
      return (css) => {
        el.textContent = css;
      };
    }
  })();
  const byFil = (id) =>
    id
      ? d.querySelector(
          '[data-fil-id="' + String(id).replace(/["\\]/g, '') + '"]',
        )
      : null;
  // Hidden is hidden, whatever display a layer has (a tab's panel laid
  // out as a stack); an FAQ's question shows no marker, and its icon turns
  // as it opens (data-fil-turn: degrees).
  const BASE =
    '[hidden]:not([hidden="until-found"]){display:none!important}' +
    'details>summary[' +
    CLICK +
    ']{list-style:none}details>summary[' +
    CLICK +
    ']::-webkit-details-marker{display:none}' +
    'details>summary [data-fil-turn]{transition:rotate .26s cubic-bezier(0.22, 1, 0.36, 1)}' +
    ['45', '90', '180', '-90']
      .map(
        (n) =>
          'details[open]>summary [data-fil-turn="' +
          n +
          '"]{rotate:' +
          n +
          'deg}',
      )
      .join('');
  // The layers a click shows or hides, by id (tabs' panels).
  const shownByClick = () => {
    const ids = {};
    [].forEach.call(d.querySelectorAll('[' + CLICK + ']'), (x) =>
      actionsOf(x.getAttribute(CLICK)).forEach((a) => {
        if ((a.do === 'show' || a.do === 'toggle') && a.of) ids[a.of] = 1;
      }),
    );
    return ids;
  };

  // A countdown ticks to its time; before and after follows its slider.
  if (!still) {
    const tick = () => {
      [].forEach.call(d.querySelectorAll('[data-fil-countdown]'), (x) => {
        const s =
          Math.max(
            0,
            Math.floor(
              (Date.parse(x.getAttribute('data-fil-countdown')) - Date.now()) /
                1000,
            ),
          ) || 0;
        const put = (k, v, two) => {
          const n = x.querySelector('[data-fil-cd="' + k + '"]');
          if (n) n.textContent = two ? String(v).padStart(2, '0') : String(v);
        };
        put('d', Math.floor(s / 86400));
        put('h', Math.floor(s / 3600) % 24, true);
        put('m', Math.floor(s / 60) % 60, true);
        put('s', s % 60, true);
      });
    };
    const startTick = () => {
      if (!d.querySelector('[data-fil-countdown]')) return;
      tick();
      setInterval(tick, 1000);
    };
    if (d.readyState === 'loading')
      d.addEventListener('DOMContentLoaded', startTick);
    else startTick();
    d.addEventListener('input', (e) => {
      const box =
        e.target && e.target.closest && e.target.closest('[data-fil-compare]');
      if (box) box.style.setProperty('--at', e.target.value + '%');
    });
  }

  // A YouTube video in a page with no origin of its own (Fil's previews,
  // sandboxed) can't play there: its poster stands in, opening it on YouTube.
  // On its own, the page plays it.
  const YT = /^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/;
  const posters = () =>
    [].forEach.call(
      d.querySelectorAll('iframe[data-fil-embed="youtube"]'),
      (f) => {
        const m = YT.exec(f.getAttribute('src') || '');
        if (!m || f.__filPoster === m[1]) return;
        f.__filPoster = m[1];
        f.setAttribute(
          'srcdoc',
          '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#000}a{position:absolute;inset:0;display:grid;place-items:center;background:#000 center/cover url(https://i.ytimg.com/vi/' +
            m[1] +
            '/hqdefault.jpg)}b{display:grid;place-items:center;width:68px;height:48px;border-radius:14px;background:#ff0033}</style><a href="https://www.youtube.com/watch?v=' +
            m[1] +
            '" target="_blank" rel="noopener" aria-label="Watch on YouTube"><b><svg width="22" height="22" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></b></a>',
        );
      },
    );
  if (still || w.origin === 'null') {
    const watchEmbeds = () => {
      posters();
      try {
        new MutationObserver(posters).observe(root, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['src', 'data-fil-embed'],
        });
      } catch (e) {}
    };
    if (d.readyState === 'loading')
      d.addEventListener('DOMContentLoaded', watchEmbeds);
    else watchEmbeds();
  }

  /* States: a component's variants, from the table its CSS carries. */
  const tables = {};
  function tableOf(r) {
    const k = r.getAttribute('data-fil-component');
    if (!k) return null;
    if (k in tables) return tables[k];
    let t = null;
    try {
      const raw = getComputedStyle(r)
        .getPropertyValue('--fil-states')
        .trim()
        .replace(/^["']|["']$/g, '');
      const v = raw ? JSON.parse(decodeURIComponent(raw)) : null;
      // (Inherited from a component it's inside: not its own.)
      if (v && v.k === k && Array.isArray(v.n) && Array.isArray(v.s)) t = v;
    } catch (e) {}
    return (tables[k] = t);
  }
  const at = (r, path) => {
    let x = r;
    String(path)
      .split('.')
      .filter((s) => s !== '')
      .forEach((i) => {
        x = x && x.children[+i];
      });
    return x || null;
  };
  if (still) {
    // The Design tab: overlays closed, the one being edited open where the
    // first screen of the page is, the page dimmed around it.
    let shown = null,
      queued = 0;
    const hide =
      BASE +
      '[' +
      OVERLAY +
      ']:not([data-fil-id="' +
      '%"]){display:none!important}';
    // What the selection is in that the page keeps closed, open while it's
    // edited: a closed <details> (an FAQ's answer), a hidden layer a click
    // shows (a tab's panel, its sibling shown hidden meanwhile), a card
    // out of view in a row that scrolls sideways (scrolled to).
    let undo = [];
    const reveal = (fil) => {
      undo.forEach((f) => f());
      undo = [];
      const el = fil && byFil(fil);
      if (!el) return;
      const ids = shownByClick();
      for (let x = el; x && x !== d.body && x !== root; x = x.parentElement) {
        const t = x;
        if (t.localName === 'details' && !t.open) {
          t.open = true;
          undo.push(() => (t.open = false));
        }
        if (t.hidden) {
          t.hidden = false;
          undo.push(() => (t.hidden = true));
          if (t.id && ids[t.id] && t.parentElement)
            [].forEach.call(t.parentElement.children, (y) => {
              if (y === t || !y.id || !ids[y.id] || y.hidden) return;
              y.hidden = true;
              undo.push(() => (y.hidden = false));
            });
        }
        const p = t.parentElement;
        if (
          p &&
          p.scrollWidth > p.clientWidth + 1 &&
          /auto|scroll/.test(getComputedStyle(p).overflowX)
        ) {
          const r = t.getBoundingClientRect(),
            pr = p.getBoundingClientRect();
          if (r.left < pr.left - 1 || r.right > pr.right + 1)
            p.scrollLeft += r.left - pr.left;
        }
      }
    };
    const lay = () => {
      queued = 0;
      const el = shown && byFil(shown);
      const id = shown && String(shown).replace(/["\\]/g, '');
      if (!el) return sheet(hide.replace('%', id || ''));
      const o = settingsOf(el);
      const vh = w.innerHeight,
        vw = root.clientWidth;
      const sel = '[data-fil-id="' + id + '"]';
      const base =
        sel +
        '{position:fixed!important;z-index:2147483001!important;margin:0!important;box-sizing:border-box;overflow:auto;max-height:' +
        vh +
        'px;' +
        (o.backdrop === 'none'
          ? ''
          : 'outline:200vmax solid rgba(0,0,0,' +
            (o.backdrop === 'blur' ? '0.3' : '0.45') +
            ')!important;outline-offset:0!important;');
      const at = {
        center:
          'left:0!important;top:0!important;right:auto!important;bottom:auto!important;max-width:' +
          (vw - 32) +
          'px;',
        top: 'left:0!important;right:0!important;top:0!important;bottom:auto!important;width:auto!important;',
        bottom:
          'left:0!important;right:0!important;top:0!important;bottom:auto!important;width:auto!important;',
        left:
          'left:0!important;right:auto!important;top:0!important;bottom:auto!important;height:' +
          vh +
          'px!important;',
        right:
          'right:0!important;left:auto!important;top:0!important;bottom:auto!important;height:' +
          vh +
          'px!important;',
        anchor:
          'left:0!important;top:0!important;right:auto!important;bottom:auto!important;max-width:' +
          (vw - 32) +
          'px;',
      }[o.at];
      sheet(hide.replace('%', id) + base + at + '}');
      // Then where it goes, by its size.
      const r = el.getBoundingClientRect();
      let place = '';
      if (o.at === 'center' || o.at === 'anchor')
        place =
          'left:' +
          Math.max(16, Math.round((vw - r.width) / 2)) +
          'px!important;top:' +
          Math.max(16, Math.round((vh - r.height) / 2)) +
          'px!important;';
      if (o.at === 'bottom')
        place =
          'top:' + Math.max(0, Math.round(vh - r.height)) + 'px!important;';
      if (place) sheet(hide.replace('%', id) + base + at + place + '}');
    };
    const soon = () => {
      if (!queued) queued = requestAnimationFrame(lay);
    };
    sheet(hide.replace('%', ''));
    const watch = () => {
      try {
        new MutationObserver(() => shown && soon()).observe(root, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      } catch (e) {}
    };
    if (d.readyState === 'loading')
      d.addEventListener('DOMContentLoaded', watch);
    else watch();
    w.addEventListener('resize', () => shown && soon());
    // The state a click switches to, on the page while that click is being
    // edited; `ids` null puts everything back.
    let stateUndo = [];
    const showState = (ids, want) => {
      stateUndo.forEach((f) => f());
      stateUndo = [];
      (ids || []).forEach((fil) => {
        const r = byFil(fil);
        const t = r && tableOf(r);
        if (!t) return;
        const name = String(want || 'next')
          .trim()
          .toLowerCase();
        // (Next, from how the page opens: its first variant.)
        const i =
          name === 'next'
            ? 1
            : t.n.findIndex((n) => n.toLowerCase() === name) + 1;
        if (i < 1) return;
        t.s.forEach((row) => {
          const x = at(r, row[0]),
            p = row[1],
            v = row[2][i];
          if (!x || !x.style) return;
          if (p === '[hidden]') {
            const had = x.hasAttribute('hidden');
            if (v === 1) x.setAttribute('hidden', '');
            else x.removeAttribute('hidden');
            stateUndo.push(() =>
              had ? x.setAttribute('hidden', '') : x.removeAttribute('hidden'),
            );
            return;
          }
          const was = x.style.getPropertyValue(p),
            pri = x.style.getPropertyPriority(p);
          if (v == null) x.style.removeProperty(p);
          else x.style.setProperty(p, v);
          stateUndo.push(() =>
            was ? x.style.setProperty(p, was, pri) : x.style.removeProperty(p),
          );
        });
      });
    };
    w.filClick = {
      show(id, sel) {
        shown = id || null;
        reveal(sel || null);
        lay();
      },
      state: showState,
    };
    return;
  }

  const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const calm = () => {
    try {
      return w.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  };
  sheet(
    BASE +
      '[' +
      OVERLAY +
      ']:not(.fil-open){display:none!important}' +
      '[' +
      CLICK +
      ']{cursor:pointer}' +
      '.fil-open[' +
      OVERLAY +
      ']{position:fixed!important;margin:0!important;box-sizing:border-box;overflow:auto;max-height:100vh;max-height:100dvh}' +
      '.fil-open.fil-at-center{top:50%!important;left:50%!important;right:auto!important;bottom:auto!important;translate:-50% -50%!important;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px)}' +
      '.fil-open.fil-at-anchor{position:fixed!important;right:auto!important;bottom:auto!important;max-width:calc(100vw - 16px)}' +
      '.fil-open.fil-at-top{top:0!important;left:0!important;right:0!important;bottom:auto!important;width:auto!important}' +
      '.fil-open.fil-at-bottom{bottom:0!important;left:0!important;right:0!important;top:auto!important;width:auto!important}' +
      '.fil-open.fil-at-left{top:0!important;bottom:0!important;left:0!important;right:auto!important;height:auto!important;max-width:100vw}' +
      '.fil-open.fil-at-right{top:0!important;bottom:0!important;right:0!important;left:auto!important;height:auto!important;max-width:100vw}' +
      '.fil-backdrop{position:fixed;inset:0;background:rgba(0,0,0,0.5)}' +
      '.fil-backdrop.fil-blur{background:rgba(0,0,0,0.25);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}' +
      '.fil-backdrop.fil-clear{background:transparent}' +
      // A picture zoomed (a lightbox): the whole screen, on near black.
      '.fil-backdrop.fil-dark{background:rgba(0,0,0,0.88)}' +
      '.fil-open.fil-zoom{top:0!important;left:0!important;right:0!important;bottom:0!important;translate:none!important;width:100vw;height:100vh;height:100dvh;max-width:none!important;max-height:none!important;display:flex!important;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:64px 80px;background:transparent;outline:0;overflow:hidden}' +
      '.fil-zoom img{display:block;max-width:100%;max-height:calc(100% - 40px);min-height:0;object-fit:contain;border-radius:6px}' +
      '.fil-zoom p{margin:0;max-width:60ch;color:#fff;font:14px/1.45 system-ui,sans-serif;opacity:0.78;text-align:center}' +
      '.fil-zoom button{position:absolute;display:grid;place-items:center;width:44px;height:44px;margin:0;padding:0;border:0;border-radius:999px;background:rgba(255,255,255,0.14);color:#fff;cursor:pointer}' +
      '.fil-zoom button:hover{background:rgba(255,255,255,0.24)}' +
      '.fil-zoom .fil-x{top:16px;right:16px}.fil-zoom .fil-prev{left:16px;top:50%;translate:0 -50%}.fil-zoom .fil-next{right:16px;top:50%;translate:0 -50%}' +
      '@media (max-width:640px){.fil-open.fil-zoom{padding:64px 12px}.fil-zoom .fil-prev,.fil-zoom .fil-next{top:auto;bottom:16px;translate:none}}',
  );

  /* Overlays: open ones in order, the last on top. */
  const open = [];
  const FROM = {
    top: '0 -100%',
    bottom: '0 100%',
    left: '-100% 0',
    right: '100% 0',
  };
  const FOCUSABLE =
    'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
  let scrollWas = null;
  const settle = () => {
    if (open.length) root.setAttribute('data-fil-overlay-open', '');
    else root.removeAttribute('data-fil-overlay-open');
    const lock = open.some((x) => x.bd && x.o.backdrop !== 'none');
    if (lock && scrollWas == null) {
      scrollWas = root.style.overflow;
      root.style.overflow = 'hidden';
    } else if (!lock && scrollWas != null) {
      root.style.overflow = scrollWas;
      scrollWas = null;
    }
  };
  // A popover, below what opened it (above when there's no room), kept on
  // the screen.
  function placeBy(ov, trigger) {
    const gap = 8;
    const vw = w.innerWidth;
    const vh = w.innerHeight;
    const t = trigger
      ? trigger.getBoundingClientRect()
      : { left: vw / 2, right: vw / 2, top: vh / 2, bottom: vh / 2, width: 0 };
    const r = ov.getBoundingClientRect();
    let left = t.left + t.width / 2 - r.width / 2;
    left = Math.max(gap, Math.min(vw - r.width - gap, left));
    let top = t.bottom + gap;
    if (top + r.height > vh - gap && t.top - gap - r.height >= gap)
      top = t.top - gap - r.height;
    ov.style.setProperty('left', Math.round(left) + 'px', 'important');
    ov.style.setProperty('top', Math.round(top) + 'px', 'important');
  }
  function show(ov, trigger) {
    if (open.some((x) => x.ov === ov)) return;
    const o = settingsOf(ov);
    const z = 2147483000 + open.length * 2;
    let bd = null;
    if (o.backdrop !== 'none' || o.outside !== 'stay') {
      bd = d.createElement('div');
      bd.className =
        'fil-backdrop' +
        (o.backdrop === 'blur'
          ? ' fil-blur'
          : o.backdrop === 'none'
            ? ' fil-clear'
            : ov.classList.contains('fil-zoom')
              ? ' fil-dark'
              : '');
      bd.style.zIndex = z;
      bd.addEventListener('click', () => {
        if (o.outside !== 'stay') hideOv(ov);
      });
      d.body.appendChild(bd);
    }
    ov.classList.add('fil-open', 'fil-at-' + o.at);
    ov.style.setProperty('z-index', String(z + 1), 'important');
    if (o.at === 'anchor') placeBy(ov, trigger);
    if (!ov.hasAttribute('role')) ov.setAttribute('role', 'dialog');
    if (bd && o.backdrop !== 'none') ov.setAttribute('aria-modal', 'true');
    if (!ov.hasAttribute('tabindex')) ov.setAttribute('tabindex', '-1');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    open.push({ ov, bd, o, trigger, back: d.activeElement });
    settle();
    const first = ov.querySelector(FOCUSABLE);
    try {
      (first || ov).focus({ preventScroll: true });
    } catch (e) {}
    if (!calm() && ov.animate) {
      const t = { duration: 320, easing: EASE };
      if (o.at === 'center' || o.at === 'anchor')
        ov.animate(
          [
            { opacity: 0, scale: '0.96' },
            { opacity: 1, scale: '1' },
          ],
          t,
        );
      else ov.animate([{ translate: FROM[o.at] }, { translate: '0 0' }], t);
      if (bd)
        bd.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 240,
          easing: 'ease-out',
        });
    }
  }
  function hideOv(ov) {
    const i = open.findIndex((x) => x.ov === ov);
    if (i < 0) return;
    const x = open.splice(i, 1)[0];
    const done = () => {
      // Opened again meanwhile: it stays.
      if (open.some((y) => y.ov === ov)) return;
      // One made for the moment (a zoomed picture) goes.
      if (ov.__filTemp) return void ov.remove();
      ov.classList.remove('fil-open', 'fil-at-' + x.o.at);
      ov.style.removeProperty('z-index');
      ov.style.removeProperty('left');
      ov.style.removeProperty('top');
      if (ov.getAttribute('role') === 'dialog') ov.removeAttribute('role');
      ov.removeAttribute('aria-modal');
    };
    if (x.bd) x.bd.remove();
    if (x.trigger) x.trigger.setAttribute('aria-expanded', 'false');
    settle();
    if (
      x.back &&
      x.back.focus &&
      d.contains(x.back) &&
      ov.contains(d.activeElement)
    )
      try {
        x.back.focus({ preventScroll: true });
      } catch (e) {}
    if (!calm() && ov.animate) {
      const t = { duration: 200, easing: 'ease-in' };
      const a =
        x.o.at === 'center'
          ? ov.animate(
              [
                { opacity: 1, scale: '1' },
                { opacity: 0, scale: '0.97' },
              ],
              t,
            )
          : ov.animate([{ translate: '0 0' }, { translate: FROM[x.o.at] }], t);
      a.onfinish = done;
    } else done();
  }
  const closeAll = () =>
    open
      .slice()
      .reverse()
      .forEach((x) => hideOv(x.ov));
  const top = () => (open.length ? open[open.length - 1] : null);

  // What each layer had before a state changed it, to go back to.
  const was = new WeakMap();
  const camel = (p) => p.replace(/-([a-z])/g, (m, c) => c.toUpperCase());
  function setState(r, want) {
    const t = tableOf(r);
    const names = [''].concat(t ? t.n : []);
    const now = (r.getAttribute(STATE) || '').toLowerCase();
    let i = names.findIndex((n) => n.toLowerCase() === now);
    if (i < 0) i = 0;
    const w0 = String(want || 'next').trim();
    if (/^next$/i.test(w0)) i = (i + 1) % names.length;
    else if (/^default$/i.test(w0)) i = 0;
    else {
      const j = names.findIndex(
        (n) => n && n.toLowerCase() === w0.toLowerCase(),
      );
      if (j < 0) return;
      i = j;
    }
    if (names[i]) r.setAttribute(STATE, names[i]);
    else r.removeAttribute(STATE);
    if (!t) return;
    const moves = [];
    t.s.forEach((row) => {
      const x = at(r, row[0]),
        p = row[1],
        vals = row[2];
      if (!x || !x.style) return;
      let mine = was.get(x);
      if (!mine) was.set(x, (mine = {}));
      const hiddenAttr = p === '[hidden]';
      if (!(p in mine))
        mine[p] = hiddenAttr
          ? x.hasAttribute('hidden')
          : [x.style.getPropertyValue(p), x.style.getPropertyPriority(p)];
      const before =
        hiddenAttr || p === 'display'
          ? null
          : getComputedStyle(x).getPropertyValue(p);
      const shownBefore = x.getClientRects().length > 0;
      if (hiddenAttr) {
        const on = i === 0 ? mine[p] : vals[i] === 1;
        if (on) x.setAttribute('hidden', '');
        else x.removeAttribute('hidden');
      } else if (i === 0) {
        if (mine[p][0]) x.style.setProperty(p, mine[p][0], mine[p][1]);
        else x.style.removeProperty(p);
      } else if (vals[i] == null) x.style.removeProperty(p);
      else x.style.setProperty(p, vals[i]);
      moves.push({ x, p, before, shownBefore });
    });
    if (calm()) return;
    // Eased from how it looked to how it looks now.
    moves.forEach((m) => {
      if (!m.x.animate) return;
      if (m.before == null) {
        if (!m.shownBefore && m.x.getClientRects().length)
          m.x.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 220,
            easing: 'ease-out',
          });
        return;
      }
      const after = getComputedStyle(m.x).getPropertyValue(m.p);
      if (after === m.before) return;
      const a = {},
        b = {};
      a[camel(m.p)] = m.before;
      b[camel(m.p)] = after;
      try {
        m.x.animate([a, b], { duration: 260, easing: EASE });
      } catch (e) {}
    });
  }

  /* Go to: a place on this page, or as a link would. */
  function go(to, tab) {
    const h = String(to || '').trim();
    if (!h) return;
    if (h.charAt(0) === '#') {
      closeAll();
      let id = h.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch (e) {}
      const x = id && (d.getElementById(id) || d.getElementsByName(id)[0]);
      if (x)
        x.scrollIntoView({
          behavior: calm() ? 'auto' : 'smooth',
          block: 'start',
        });
      else if (!id || id === 'top')
        w.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
      return;
    }
    // Through a link of its own, so a preview's guard (previewLinks.js)
    // and the browser treat it as one.
    const a = d.createElement('a');
    a.setAttribute('href', h);
    if (tab === 'new') {
      a.target = '_blank';
      a.rel = 'noopener';
    }
    a.style.display = 'none';
    d.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* Open or close: a <details> (an FAQ's answer) eased to its new height,
     or a layer shown and hidden. */
  function setOpen(det, on) {
    const sum = det.querySelector(':scope > summary');
    if (det.__filMove) det.__filMove.cancel();
    if (calm() || !det.animate || !sum) return void (det.open = on);
    // From its height now to its height after, open meanwhile.
    const from = det.offsetHeight;
    det.open = on;
    const to = det.offsetHeight;
    det.open = true;
    const was = det.style.overflow;
    det.style.overflow = 'clip';
    const a = det.animate([{ height: from + 'px' }, { height: to + 'px' }], {
      duration: 300,
      easing: EASE,
    });
    det.__filMove = a;
    const end = () => {
      if (det.__filMove !== a) return;
      det.__filMove = null;
      det.style.overflow = was;
      det.open = on;
    };
    a.onfinish = end;
    a.oncancel = end;
  }
  function toggle(el, of) {
    const t = of ? d.getElementById(of) : null;
    if (t && t.localName !== 'details') {
      const on = t.hidden;
      t.hidden = !on;
      el.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (on && !calm() && t.animate)
        t.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 220,
          easing: 'ease-out',
        });
      return;
    }
    const det = t || el.closest('details');
    if (det) setOpen(det, !det.open);
  }

  /* Show one: a layer a click shows (a tab's panel), the others beside it
     that a click shows hidden. The trigger of the one that showed has the
     look a current tab has: the clicked one takes it, in trade. */
  const targetOf = (x, kind) => {
    const a = actionsOf(x.getAttribute(CLICK)).find(
      (y) => y.do === kind && y.of,
    );
    return a ? a.of : null;
  };
  function showOne(el, of) {
    const t = of && d.getElementById(of);
    if (!t || !t.parentElement) return;
    const ids = shownByClick();
    const sibs = [].filter.call(
      t.parentElement.children,
      (x) => x !== t && x.id && ids[x.id],
    );
    const was = sibs.find((x) => !x.hidden);
    const group = [].filter.call(d.querySelectorAll('[' + CLICK + ']'), (x) => {
      const o = targetOf(x, 'show');
      return o && (o === t.id || sibs.some((y) => y.id === o));
    });
    const cur = was && group.find((g) => targetOf(g, 'show') === was.id);
    if (cur && cur !== el && group.indexOf(el) >= 0)
      ['style', 'class'].forEach((n) => {
        const a = cur.getAttribute(n),
          b = el.getAttribute(n);
        if (b == null) cur.removeAttribute(n);
        else cur.setAttribute(n, b);
        if (a == null) el.removeAttribute(n);
        else el.setAttribute(n, a);
      });
    group.forEach((g) => {
      if (g.getAttribute('role') === 'tab')
        g.setAttribute(
          'aria-selected',
          targetOf(g, 'show') === t.id ? 'true' : 'false',
        );
    });
    sibs.forEach((x) => (x.hidden = true));
    const fresh = t.hidden;
    t.hidden = false;
    if (fresh && !calm() && t.animate)
      t.animate(
        [
          { opacity: 0, translate: '0 6px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 260, easing: EASE },
      );
  }

  /* Slide: a row that scrolls sideways (a carousel) on by a card, round
     to its start from its end. */
  function slide(el, of, to) {
    const s = of && d.getElementById(of);
    if (!s) return;
    const kids = [].filter.call(s.children, (x) => x.getClientRects().length);
    const step =
      kids.length > 1
        ? Math.abs(kids[1].offsetLeft - kids[0].offsetLeft) || s.clientWidth
        : s.clientWidth;
    const max = s.scrollWidth - s.clientWidth;
    const back = /^prev/i.test(String(to || ''));
    let x = s.scrollLeft + (back ? -step : step);
    if (!back && s.scrollLeft >= max - 2) x = 0;
    if (back && s.scrollLeft <= 2) x = max;
    s.scrollTo({ left: x, behavior: calm() ? 'auto' : 'smooth' });
  }

  /* Zoom: the layer's picture over the whole screen, with arrows through
     the others around it that zoom too (a gallery). */
  const zooms = (x) =>
    actionsOf(x.getAttribute(CLICK)).some((a) => a.do === 'zoom');
  const picOf = (x) => (x.localName === 'img' ? x : x.querySelector('img'));
  const ICON = (p) =>
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    p +
    '</svg>';
  function zoom(el) {
    if (!picOf(el)) return;
    let list = [el];
    for (
      let g = el.parentElement;
      g && g !== d.documentElement;
      g = g.parentElement
    ) {
      const z = [].filter.call(
        g.querySelectorAll('[' + CLICK + ']'),
        (x) => zooms(x) && picOf(x),
      );
      if (z.length > 1) {
        list = z;
        break;
      }
    }
    let i = Math.max(0, list.indexOf(el));
    const v = d.createElement('div');
    v.setAttribute(OVERLAY, 'center');
    v.className = 'fil-zoom';
    v.setAttribute('aria-label', 'Picture');
    v.__filTemp = true;
    const big = d.createElement('img');
    const cap = d.createElement('p');
    const btn = (cls, label, path, fn) => {
      const b = d.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.setAttribute('aria-label', label);
      b.innerHTML = ICON(path);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
      v.appendChild(b);
    };
    const set = (k) => {
      i = (k + list.length) % list.length;
      const p = picOf(list[i]);
      // A picture's sizes (srcset): the one for the whole screen.
      if (p.srcset) {
        big.sizes = '100vw';
        big.srcset = p.srcset;
        big.src = p.src;
      } else {
        big.removeAttribute('srcset');
        big.src = p.currentSrc || p.src;
      }
      big.alt = p.alt || '';
      cap.textContent = p.alt || '';
      cap.hidden = !p.alt;
    };
    btn('fil-x', 'Close', '<path d="M18 6 6 18M6 6l12 12"/>', () => hideOv(v));
    v.appendChild(big);
    v.appendChild(cap);
    if (list.length > 1) {
      btn('fil-prev', 'Previous picture', '<path d="m15 18-6-6 6-6"/>', () =>
        set(i - 1),
      );
      btn('fil-next', 'Next picture', '<path d="m9 18 6-6-6-6"/>', () =>
        set(i + 1),
      );
      v.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          set(i + (e.key === 'ArrowLeft' ? -1 : 1));
        }
      });
    }
    // Around the picture is outside it.
    v.addEventListener('click', (e) => {
      if (e.target === v) hideOv(v);
    });
    set(i);
    d.body.appendChild(v);
    show(v, el);
  }

  function run(a, el) {
    if (a.do === 'go') return go(a.to, a.tab);
    if (a.do === 'toggle') return toggle(el, a.of);
    if (a.do === 'show') return showOne(el, a.of);
    if (a.do === 'slide') return slide(el, a.of, a.to);
    if (a.do === 'zoom') return zoom(el);
    if (a.do === 'open') {
      const ov = a.overlay && d.getElementById(a.overlay);
      if (!ov || !ov.hasAttribute(OVERLAY)) return;
      // Its trigger again, from outside it: it closes.
      if (open.some((x) => x.ov === ov))
        return void (!ov.contains(el) && hideOv(ov));
      return show(ov, el);
    }
    if (a.do === 'close') {
      const ov = a.overlay
        ? d.getElementById(a.overlay)
        : el.closest('.fil-open[' + OVERLAY + ']') || (top() && top().ov);
      if (ov) hideOv(ov);
      return;
    }
    if (a.do === 'state') {
      const of = String(a.of || 'this').trim();
      let list = [];
      if (of === 'this') {
        const r = el.closest('[data-fil-component]');
        if (r) list = [r];
      } else if (/^all\s+/i.test(of)) {
        const k = of.replace(/^all\s+/i, '');
        list = [].slice
          .call(d.querySelectorAll('[data-fil-component]'))
          .filter((x) => x.getAttribute('data-fil-component') === k);
      } else {
        const r = d.getElementById(of);
        if (r)
          list = [
            r.closest('[data-fil-component]') === r ||
            r.hasAttribute('data-fil-component')
              ? r
              : r.closest('[data-fil-component]') || r,
          ];
      }
      list.forEach((r) => setState(r, a.to));
    }
  }

  // A click can differ at Tablet and Phone, by the site's own widths; what a
  // size doesn't say, the size above it does.
  const widths = () => {
    const m = d.querySelector('meta[name="fil:breakpoints"]');
    const c = (m && m.getAttribute('content')) || '';
    const at = (k, fb) => {
      const x = new RegExp(k + '\\s+(\\d+)').exec(c);
      return x ? +x[1] : fb;
    };
    return { tablet: at('tablet', 1199), phone: at('phone', 809) };
  };
  const clickAt = (el) => {
    const n = w.innerWidth;
    const s = widths();
    if (n <= s.phone && el.hasAttribute(CLICK + '-phone'))
      return el.getAttribute(CLICK + '-phone');
    if (n <= s.tablet && el.hasAttribute(CLICK + '-tablet'))
      return el.getAttribute(CLICK + '-tablet');
    return el.getAttribute(CLICK);
  };
  // A layer that can be dragged: free, or along one axis, inside its parent.
  let held = null;
  d.addEventListener('pointerdown', (e) => {
    const el =
      e.target && e.target.closest && e.target.closest('[data-fil-drag]');
    if (!el || e.button) return;
    const r = el.getBoundingClientRect();
    const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform || '');
    const v = m ? m[1].split(',').map(parseFloat) : [1, 0, 0, 1, 0, 0];
    held = {
      el,
      x: e.clientX,
      y: e.clientY,
      tx: v[4] || 0,
      ty: v[5] || 0,
      r,
      p: el.parentElement ? el.parentElement.getBoundingClientRect() : null,
      how: el.getAttribute('data-fil-drag') || 'free',
    };
    try {
      el.setPointerCapture(e.pointerId);
    } catch (err) {}
    el.style.touchAction = 'none';
    el.style.cursor = 'grabbing';
    e.preventDefault();
  });
  d.addEventListener('pointermove', (e) => {
    if (!held) return;
    let dx = held.how === 'y' ? 0 : e.clientX - held.x;
    let dy = held.how === 'x' ? 0 : e.clientY - held.y;
    if (held.p) {
      dx = Math.max(
        held.p.left - held.r.left,
        Math.min(held.p.right - held.r.right, dx),
      );
      dy = Math.max(
        held.p.top - held.r.top,
        Math.min(held.p.bottom - held.r.bottom, dy),
      );
    }
    held.el.style.transform =
      'translate(' + (held.tx + dx) + 'px, ' + (held.ty + dy) + 'px)';
  });
  const letGo = () => {
    if (!held) return;
    held.el.style.cursor = '';
    held = null;
  };
  d.addEventListener('pointerup', letGo);
  d.addEventListener('pointercancel', letGo);
  d.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    // A link inside an open overlay to a place on this page: the overlay
    // closes as it goes.
    if (open.length) {
      const l = t.closest('a[href]');
      if (
        l &&
        /^#/.test(l.getAttribute('href') || '') &&
        l.closest('.fil-open[' + OVERLAY + ']')
      )
        closeAll();
    }
    const el = t.closest(
      '[' + CLICK + '],[' + CLICK + '-tablet],[' + CLICK + '-phone]',
    );
    if (!el || e.button) return;
    const list = actionsOf(clickAt(el));
    if (!list.length) return;
    e.preventDefault();
    list.forEach((a) => {
      try {
        run(a, el);
      } catch (err) {}
    });
  });
  // Esc closes the overlay on top; focus stays in a dimmed one.
  d.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !open.length) return;
      e.preventDefault();
      e.stopPropagation();
      hideOv(top().ov);
    },
    true,
  );
  d.addEventListener('focusin', (e) => {
    const x = top();
    if (!x || !x.bd || x.o.backdrop === 'none' || x.ov.contains(e.target))
      return;
    const first = x.ov.querySelector(FOCUSABLE);
    try {
      (first || x.ov).focus({ preventScroll: true });
    } catch (err) {}
  });
  // Layers that act on a click are reached and pressed from the keyboard
  // too, as buttons are.
  const NATIVE =
    /^(a|button|input|select|textarea|summary|details|label|option)$/i;
  const setup = (el) => {
    if (NATIVE.test(el.localName) || el.hasAttribute('tabindex')) return;
    el.setAttribute('tabindex', '0');
    if (!el.hasAttribute('role'))
      el.setAttribute(
        'role',
        /^go\b/i.test(el.getAttribute(CLICK) || '') ? 'link' : 'button',
      );
  };
  const scan = (top) => {
    if (top.hasAttribute && top.hasAttribute(CLICK)) setup(top);
    if (top.querySelectorAll)
      [].forEach.call(top.querySelectorAll('[' + CLICK + ']'), setup);
  };
  d.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target;
    if (
      !el ||
      !el.hasAttribute ||
      !el.hasAttribute(CLICK) ||
      NATIVE.test(el.localName)
    )
      return;
    e.preventDefault();
    el.click();
  });
  function start() {
    try {
      scan(d);
      new MutationObserver((ms) =>
        ms.forEach((m) =>
          [].forEach.call(m.addedNodes, (x) => x.nodeType === 1 && scan(x)),
        ),
      ).observe(root, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start);
  else start();
  w.filClick = {
    open: (id) => {
      const ov = d.getElementById(id);
      if (ov && ov.hasAttribute(OVERLAY)) show(ov, null);
    },
    close: (id) => (id ? hideOv(d.getElementById(id)) : closeAll()),
    state: (id, to) => {
      const r = d.getElementById(id);
      if (r) setState(r, to);
    },
  };
}

/** The script that plays a page's interactions; `still` for the Design
    tab's frame. */
export function interactionScript({ still = false } = {}) {
  return `<script data-fil-interactions${still ? ' data-still' : ''}>(${interactionRuntime.toString()})(${still});</script>`;
}

const RUNTIME_RE =
  /<script\b[^>]*\bdata-fil-interactions\b[^>]*>[\s\S]*?<\/script>\s*/gi;
const ATTR_RE =
  /\sdata-fil-(click|click-tablet|click-phone|overlay|embed|countdown|drag)\s*=|\sdata-fil-compare[\s=>]/i;
const OVERLAY_RE = /\sdata-fil-overlay\s*=/i;
const HIDDEN_RE = /<[a-z][^>]*\shidden(?=[\s=>/])/i;
const VIDEO_RE = /\sdata-fil-embed\s*=\s*["']?youtube/i;

/** `html` without the interactions script (or the filters', which is
    added with it: siteFilters.js). */
export const withoutInteractions = (html) =>
  withoutFilters(String(html ?? '').replace(RUNTIME_RE, ''));

/** `html` as it's shown or leaves Fil: with today's interactions script
    first in its head when a layer has any, and without one when none has.
    `still` for a picture of it (a tile, a stage's preview): its overlays
    closed (and the panels a click shows that are hidden), a YouTube
    video its poster, clicks left alone; `always` too for one that takes changes in place, where an
    overlay may come later. A list's filters (siteFilters.js) play with
    them, but for `still`. */
export function withInteractions(html, { still = false, always = false } = {}) {
  // Its filters play where it does, never in a picture of it.
  const s = still
    ? withoutInteractions(html)
    : withFilters(withoutInteractions(html));
  if (
    !always &&
    !(still
      ? OVERLAY_RE.test(s) ||
        VIDEO_RE.test(s) ||
        (ATTR_RE.test(s) && HIDDEN_RE.test(s))
      : ATTR_RE.test(s))
  )
    return s;
  const tag = interactionScript({ still });
  const at = /<head\b[^>]*>/i.exec(s);
  if (at)
    return (
      s.slice(0, at.index + at[0].length) +
      tag +
      s.slice(at.index + at[0].length)
    );
  const doc = /<html\b[^>]*>/i.exec(s);
  if (doc)
    return (
      s.slice(0, doc.index + doc[0].length) +
      '<head>' +
      tag +
      '</head>' +
      s.slice(doc.index + doc[0].length)
    );
  return tag + s;
}

/** For the agent: how a page acts on clicks. */
export function interactionsGuide() {
  return `Interactions: make layers act on a click with Fil's attributes, which the studio's Design tab edits and which play in its previews and on the site itself (Fil adds what runs them; never write scripts for these). data-fil-click holds an action, then settings after semicolons: "go; to: about.html" (a page of the site, as its links name it), "go; to: #pricing" (a place on this page), "go; to: https://example.com; tab: new"; "open; overlay: <id>" opens an overlay, "close" closes the one it's in; "state; to: next" switches the component it's in to its next variant (or "to: <variant name>", "of: <an instance's id>"). Several run in order with | between them: "close | go; to: #faq". An overlay is a layer with data-fil-overlay="center" (or top, bottom, left, right; then "; backdrop: blur" or "; backdrop: none"), and an id its buttons name: it stays hidden until opened, then shows over the page with the page dimmed behind it, closing with Esc or a click outside. Put overlays (a sign-up form, a menu for phones, a video) at the end of the body, give each a close button with data-fil-click="close", and use real links (<a href>) for plain navigation.

Ready-made pieces, made the way the Design tab's Insert makes them (plain layers you style as the page's own, the piece's outer layer marked data-fil-block="faq", "tabs", "carousel", "gallery" or "ticker"):
- An FAQ: <details> items, each a <summary data-fil-click="toggle"> holding its question in a <span> and an icon with data-fil-turn="45" (a plus that turns into a cross as it opens), then its answer; the first may be open. Its answers open and close eased.
- Tabs: a row of <button role="tab" data-fil-click="show; of: tab-2"> above their panels (role="tabpanel", each its id, all but the first hidden). Style the first tab as the current one and the others as the rest: a click shows its panel, hides the others beside it and hands the current look to the tab clicked.
- A carousel: a row that scrolls sideways (display: flex; overflow-x: auto; scroll-snap-type: x mandatory) with an id, its cards scroll-snap-align: start, and two buttons, data-fil-click="slide; of: <the row's id>; to: prev" and "…; to: next".
- A gallery whose pictures open full screen: data-fil-click="zoom" on each <img>; Fil adds the viewer, with arrows through the others around it.
- A menu for phones: the bar's links hidden on phones (@media (max-width: 809px)), a menu button shown only there with data-fil-click="open; overlay: menu", and an overlay (id="menu", data-fil-overlay="right") holding the same links and a close button.
${filtersGuide()}
- A click that differs by size: data-fil-click-tablet and data-fil-click-phone beside data-fil-click, the same value; "" does nothing at that size.
- A popover: data-fil-overlay="anchor; backdrop: none", opened by a click; it shows beside what was clicked.
- A layer people can drag: data-fil-drag="free", "x" or "y", kept inside its parent.
- A ticker of logos or words: an overflow: hidden strip around a row (display: flex; gap; width: max-content) with data-fil-loop="ticker" holding one set of its items; Fil repeats them to fill it.
- Embeds, each an <iframe> marked with what it is: a video, data-fil-embed="youtube" with src="https://www.youtube-nocookie.com/embed/<the video's id>" (or https://player.vimeo.com/video/<id>), aspect-ratio: 16 / 9; a map, data-fil-embed="map" with src="https://www.google.com/maps?q=<the place, URL-encoded>&output=embed"; a booking page, data-fil-embed="calendly" with src="https://calendly.com/<their link>?embed_type=Inline"; a widget's own code, data-fil-embed="html" with it in srcdoc. Give each a title. Never load a video player's or map's own script for these.`;
}
