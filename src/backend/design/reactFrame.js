/* What the Design tab adds to a React app's preview, ahead of the app (it
   isn't in the app's file): the studio moves the app between its pages,
   and hears what its links lead to, so the ones that lead nowhere can be
   pointed out. In design mode it numbers each element the app renders by
   where it's written (data-fil-src="src/App.jsx:3", the module's 4th JSX
   element, as jsxSource.js counts them), outlines and selects them, says
   which rule styles each property of the one selected, and shows the
   studio's changes at once, before the app runs again. Runs in the
   frame, so it's written self-contained. */

import { pageLayers } from './pageLayers.js';
import { pageOutline } from './agentOutline.js';

// The properties the Design tab shows and changes, longhands as the
// browser keeps them: those the page editor's inspector reads
// (DesignInspector's COMPUTED), and the custom properties it keeps a fill
// or an effect turned off in (--fd-off-…).
export const DESIGN_PROPS = [
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'overflow',
  'overflow-x',
  'aspect-ratio',
  'box-sizing',
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'justify-items',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'align-self',
  'justify-self',
  'grid-column',
  'grid-row',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'color',
  'text-align',
  'text-decoration-line',
  'text-transform',
  'font-style',
  'white-space',
  'text-wrap',
  'text-shadow',
  'font-variant-numeric',
  'font-variant-caps',
  'font-variant-ligatures',
  'font-feature-settings',
  'text-box-trim',
  'text-box-edge',
  'background-clip',
  'background-color',
  'background-image',
  'background-size',
  'background-repeat',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-top-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'opacity',
  'box-shadow',
  'filter',
  'backdrop-filter',
  'mix-blend-mode',
  'cursor',
  'rotate',
  'object-fit',
  'object-position',
  'visibility',
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'gap',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'background-position',
  'object-position',
  'transform',
  '--fd-off-backdrop-filter',
  '--fd-off-background-color',
  '--fd-off-background-image',
  '--fd-off-border-style',
  '--fd-off-box-shadow',
  '--fd-off-color',
  '--fd-off-filter',
  '--fd-off-text-shadow',
];

/** The app's layers as React has them: its components, by their names,
    and the elements they render, by where each is written (data-fil-src)
    and which of the elements written there it is, nested as they are; at
    most `max` of them, or null before it has rendered. Read from React's
    own fibers, which every element it renders carries. A component's
    `file` is the module its first element is written in. Runs in the
    frame, so it's self-contained . */
export function frameLayers(doc, max) {
  var root = doc.getElementById('root') || doc.body;
  var any =
    root && (root.querySelector('[data-fil-src]') || root.firstElementChild);
  var f = null;
  if (any)
    for (var k in any)
      if (k.indexOf('__reactFiber$') === 0) {
        f = any[k];
        break;
      }
  if (!f) return null;
  while (f.return) f = f.return;
  var count = 0,
    names = {},
    seen = {};
  var TAGS = {
    div: 'Frame',
    section: 'Section',
    header: 'Header',
    footer: 'Footer',
    nav: 'Nav',
    main: 'Main',
    article: 'Article',
    aside: 'Aside',
    form: 'Form',
    ul: 'List',
    ol: 'List',
    li: 'Item',
    img: 'Image',
    picture: 'Picture',
    video: 'Video',
    canvas: 'Canvas',
    iframe: 'Embed',
    button: 'Button',
    a: 'Link',
    input: 'Input',
    textarea: 'Text area',
    select: 'Select',
    label: 'Label',
    hr: 'Divider',
    table: 'Table',
    figure: 'Figure',
    svg: 'SVG',
  };
  var INLINE = /^(b|i|em|strong|span|a|code|small|br|sup|sub|mark|abbr|s|u)$/;
  function words(el) {
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function snip(s) {
    s = String(s || '')
      .replace(/\s+/g, ' ')
      .trim();
    return s.length > 32 ? s.slice(0, 31) + '…' : s;
  }
  // Words with nothing but words in them (a heading, a link, a button).
  function texty(el) {
    for (var n = el.firstElementChild; n; n = n.nextElementSibling)
      if (!INLINE.test(n.localName)) return false;
    return !!words(el);
  }
  function label(el) {
    var tag = el.localName;
    if (tag === 'img') return snip(el.getAttribute('alt')) || 'Image';
    if (tag !== 'svg' && texty(el)) return snip(words(el));
    var cls = (el.getAttribute('class') || '').trim().split(/\s+/)[0];
    return cls || el.id || TAGS[tag] || tag;
  }
  function kind(el) {
    var tag = el.localName;
    if (tag === 'img' || tag === 'picture') return 'image';
    if (tag === 'video') return 'video';
    if (tag === 'canvas') return 'canvas';
    if (tag === 'svg') return 'svg';
    if (tag === 'a') return texty(el) ? 'link' : 'frame';
    if (tag === 'button') return 'button';
    if (/^(input|textarea|select)$/.test(tag)) return 'input';
    if (texty(el)) return 'text';
    if (/^(ul|ol|table)$/.test(tag)) return 'list';
    return 'frame';
  }
  // A component's name: a function's or class's own, through memo and
  // forwardRef; none for React's own (fragments, providers), nor for a
  // library's minified ones.
  function nameOf(t) {
    var n = '';
    if (typeof t === 'function') n = t.displayName || t.name || '';
    else if (t && typeof t === 'object')
      n =
        t.displayName ||
        (t.render && (t.render.displayName || t.render.name)) ||
        (t.type && nameOf(t.type)) ||
        '';
    return /^[A-Z][\w$.]*$/.test(n) ? n : '';
  }
  // A component's props as it has them: the plain ones (words, numbers,
  // yes or no), and an object's or a list's plain values one level in, for
  // the inspector to show what each is.
  function plainOf(v) {
    if (typeof v === 'string') return v.slice(0, 160);
    if (typeof v === 'boolean' || (typeof v === 'number' && isFinite(v)))
      return v;
    return undefined;
  }
  function propsOf(p) {
    var out = {},
      n = 0;
    if (!p || typeof p !== 'object') return out;
    for (var k in p) {
      if (
        n >= 24 ||
        k === 'children' ||
        k === 'key' ||
        k === 'ref' ||
        !Object.prototype.hasOwnProperty.call(p, k)
      )
        continue;
      var v = p[k],
        got = plainOf(v);
      if (got === undefined && Array.isArray(v))
        got = v
          .slice(0, 20)
          .map(plainOf)
          .filter((x) => x !== undefined);
      else if (
        got === undefined &&
        v &&
        typeof v === 'object' &&
        !v.$$typeof &&
        Object.getPrototypeOf(v) === Object.prototype
      ) {
        got = {};
        var m = 0;
        for (var f in v)
          if (
            m < 16 &&
            Object.prototype.hasOwnProperty.call(v, f) &&
            plainOf(v[f]) !== undefined
          ) {
            got[f] = plainOf(v[f]);
            m++;
          }
      }
      if (got === undefined) continue;
      out[k] = got;
      n++;
    }
    return out;
  }
  function walk(fb, out, comp) {
    for (var c = fb; c && count < max; c = c.sibling) {
      var t = c.type,
        node = null;
      if (typeof t === 'string') {
        var el = c.stateNode,
          src = el && el.getAttribute && el.getAttribute('data-fil-src');
        if (src) {
          var i = seen[src] || 0;
          seen[src] = i + 1;
          node = {
            id: src + '#' + i,
            src: src,
            idx: i,
            tag: el.localName,
            name: label(el),
            kind: kind(el),
            kids: [],
          };
          if (comp && !comp.file)
            comp.file = src.slice(0, src.lastIndexOf(':'));
        }
      } else {
        var n = nameOf(t);
        // (memo around its own function: once.)
        if (
          n &&
          !(comp && comp.name === n && !comp.kids.length && out === comp.kids)
        ) {
          names[n] = (names[n] || 0) + 1;
          node = {
            id: 'c:' + n + ':' + names[n],
            name: n,
            comp: true,
            file: null,
            props: propsOf(c.memoizedProps),
            kids: [],
          };
        }
      }
      if (node) {
        count++;
        out.push(node);
      }
      if (c.child)
        walk(c.child, node ? node.kids : out, node && node.comp ? node : comp);
    }
  }
  var out = [];
  walk(f.child, out, null);
  return out;
}

function studioFrame(PROPS, layersOf, pageLayers, pageOutline) {
  // Each element the app renders numbered by where it's written: a Babel
  // plugin the runtime adds to its own (reactApp.js). Elements are counted
  // in source order, components too, so the studio's count matches.
  window.__filPlugins = [
    function (api) {
      var t = api.types;
      return {
        visitor: {
          Program: function (path, state) {
            var starts = [];
            path.traverse({
              JSXElement: function (p) {
                if (p.node.start != null) starts.push(p.node.start);
              },
            });
            starts.sort(function (a, b) {
              return a - b;
            });
            state.filAt = {};
            for (var i = 0; i < starts.length; i++) state.filAt[starts[i]] = i;
          },
          JSXElement: function (path, state) {
            var o = path.node.openingElement;
            var k = state.filAt && state.filAt[path.node.start];
            if (
              k == null ||
              o.name.type !== 'JSXIdentifier' ||
              !/^[a-z]/.test(o.name.name)
            )
              return;
            for (var i = 0; i < o.attributes.length; i++)
              if (
                o.attributes[i].name &&
                o.attributes[i].name.name === 'data-fil-src'
              )
                return;
            o.attributes.push(
              t.jsxAttribute(
                t.jsxIdentifier('data-fil-src'),
                t.stringLiteral(
                  String(state.file.opts.filename).replace(/^\/+/, '') +
                    ':' +
                    k,
                ),
              ),
            );
          },
        },
      };
    },
  ];

  addEventListener('message', function (e) {
    var d = e.data;
    if (
      e.source === parent &&
      d &&
      typeof d.filGo === 'string' &&
      location.hash !== d.filGo
    )
      location.hash = d.filGo;
  });
  // Each in-page link once: where it goes, what it says, and, for a place
  // on the page (#features), whether the page has it.
  var timer = 0;
  function links() {
    var out = [],
      seen = {};
    [].forEach.call(document.querySelectorAll('a[href^="#"]'), function (a) {
      var href = a.getAttribute('href');
      if (seen[href] || href === '#' || href === '#top') return;
      seen[href] = 1;
      var route = /^#[/!]/.test(href);
      var id = route ? '' : href.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch (e) {}
      out.push({
        href: href,
        text: (a.textContent || a.getAttribute('aria-label') || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60),
        route: route,
        nav: !!a.closest('nav,header'),
        found: route
          ? null
          : !!(
              document.getElementById(id) || document.getElementsByName(id)[0]
            ),
      });
    });
    parent.postMessage(
      {
        filReact: 'links',
        links: out,
        hash: location.hash,
        pictures: pictures(),
      },
      '*',
    );
  }
  // Each picture it shows, for the agent: its src as the app gives it (an
  // address, or a picture's link), its alt, where it's written, its size,
  // the heading of the part it's in, and whether it sits free over what's
  // behind it (a cutout's place) rather than filling its box.
  function pictures() {
    var out = [];
    [].forEach.call(document.querySelectorAll('img, video'), function (el) {
      if (out.length >= 40) return;
      var cs = getComputedStyle(el);
      if (cs.display === 'none') return;
      var r = el.getBoundingClientRect();
      var box = el.offsetParent || el.parentElement;
      var b = box && box.getBoundingClientRect();
      var fills = b && r.width >= b.width * 0.9 && r.height >= b.height * 0.9;
      var over =
        b &&
        (r.left < b.left - 1 ||
          r.right > b.right + 1 ||
          r.top < b.top - 1 ||
          r.bottom > b.bottom + 1);
      var part = el.closest('section,article,header,footer,li,[class*="card"]');
      var head = part && part.querySelector('h1,h2,h3,h4');
      var source = el.querySelector && el.querySelector('source');
      var src =
        el.getAttribute('src') || (source && source.getAttribute('src')) || '';
      // A data link as what it is: the studio's stand-in for an empty spot
      // (and which spot), or a picture of the app's own.
      if (/^data:/i.test(src))
        src =
          src.indexOf('%23d6d1c8') > 0
            ? 'data:slot' +
              (src.indexOf('#') > 0 ? src.slice(src.indexOf('#')) : '')
            : 'data:';
      out.push({
        tag: el.localName === 'video' ? 'video' : 'img',
        src: src.slice(0, 2000),
        alt: (
          el.getAttribute('alt') ||
          el.getAttribute('aria-label') ||
          ''
        ).slice(0, 300),
        at: el.getAttribute('data-fil-src') || '',
        cls: (el.getAttribute('class') || '').slice(0, 80),
        w: Math.round(r.width),
        h: Math.round(r.height),
        free:
          !!b &&
          !fills &&
          (cs.position === 'absolute' ||
            cs.position === 'fixed' ||
            !!over ||
            cs.objectFit === 'contain'),
        heading: head
          ? head.textContent.replace(/\s+/g, ' ').trim().slice(0, 160)
          : '',
      });
    });
    return out;
  }
  function soon() {
    clearTimeout(timer);
    timer = setTimeout(links, 400);
  }
  addEventListener('DOMContentLoaded', function () {
    new MutationObserver(soon).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'id', 'src', 'alt'],
    });
    soon();
  });
  addEventListener('hashchange', soon);

  /* ---------- design mode ---------- */
  var on = false,
    tint = '#7b6cff',
    sel = null,
    selIdx = 0,
    hov = null,
    layer = null,
    raf = 0,
    editing = null,
    // Where the element selected is, as last told to the studio.
    told = '',
    // On the studio's canvas (ReactCanvas.jsx): the studio draws the
    // outlines (where they are, `boxes`, as last told), the wheel and the
    // space bar move the canvas, and an element hovered in Layers is
    // outlined as the pointer's is.
    canvas = false,
    boxes = '',
    outHov = null,
    // The elements a review's notes are pinned to ({ id, src, idx }), whose
    // boxes are said as they move (`pinsAt`).
    pins = [],
    pinsTold = '',
    // The layers, sent as the app changes while the studio wants them.
    wantLayers = false,
    layersTimer = 0;
  var each = function (list, fn) {
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  };
  function all(src) {
    return src
      ? document.querySelectorAll(
          '[data-fil-src="' + String(src).replace(/["\\]/g, '') + '"]',
        )
      : [];
  }
  function own(n) {
    while (n && n.nodeType === 1) {
      if (n.hasAttribute('data-fil-src')) return n;
      n = n.parentNode;
    }
    return null;
  }
  // A note's element: where it's written (and which, a list repeating it).
  function pinned(p) {
    var list = p.src ? all(p.src) : [];
    return list[p.idx || 0] || (list.length === 1 ? list[0] : null);
  }
  function box(r, css) {
    var d = document.createElement('div');
    d.style.cssText =
      'position:fixed;box-sizing:border-box;left:' +
      r.left +
      'px;top:' +
      r.top +
      'px;width:' +
      r.width +
      'px;height:' +
      r.height +
      'px;' +
      css;
    layer.appendChild(d);
    return d;
  }
  // Where the element selected is in the view (its options bar goes by
  // it, in the studio), said when it changes.
  function tell(r) {
    var at = r
      ? [
          Math.round(r.left),
          Math.round(r.top),
          Math.round(r.width),
          Math.round(r.height),
        ]
      : null;
    var k = at ? sel + ' ' + selIdx + ' ' + at.join() : '';
    if (k === told) return;
    told = k;
    parent.postMessage(
      { filDesign: 'box', src: sel, idx: selIdx, box: at },
      '*',
    );
  }
  // On the canvas: where the outlines go, in the frame's pixels, for the
  // studio to draw over it.
  function drawOut() {
    if (layer) layer.textContent = '';
    var px = function (r) {
      return [
        Math.round(r.left),
        Math.round(r.top),
        Math.round(r.width),
        Math.round(r.height),
      ];
    };
    var h = outHov && outHov.isConnected ? outHov : hov,
      hv = null,
      list = [],
      shown = null;
    if (on && h && h.isConnected && h.getAttribute('data-fil-src') !== sel)
      hv = px(h.getBoundingClientRect());
    if (on && sel)
      each(all(sel), function (el, i) {
        var r = el.getBoundingClientRect();
        if (!r.width && !r.height) return;
        if (i === selIdx) shown = r;
        list.push(px(r).concat(i === selIdx ? 1 : 0));
      });
    var dl =
      drag && drag.live && drag.drop ? drag.drop.line.map(Math.round) : null;
    var s = JSON.stringify([hv, list, sel, selIdx, dl]);
    if (s !== boxes) {
      boxes = s;
      parent.postMessage(
        {
          filDesign: 'boxes',
          hov: hv,
          sel: list,
          src: sel,
          idx: selIdx,
          drop: dl,
        },
        '*',
      );
    }
    tell(shown);
    var at = {};
    each(pins, function (p) {
      var el = pinned(p),
        r = el && el.getBoundingClientRect();
      at[p.id] = r && (r.width || r.height) ? px(r) : null;
    });
    var ps = JSON.stringify(at);
    if (ps !== pinsTold) {
      pinsTold = ps;
      parent.postMessage({ filDesign: 'pinsAt', at: at }, '*');
    }
  }
  function draw() {
    raf = 0;
    if (canvas) return drawOut();
    if (!layer) {
      layer = document.createElement('div');
      layer.setAttribute('data-fil-layer', '');
      layer.style.cssText =
        'position:fixed;inset:0;pointer-events:none;z-index:2147483646';
      document.documentElement.appendChild(layer);
    }
    layer.textContent = '';
    var shown = null;
    if (!on || !sel) {
      if (on && hov && hov.isConnected)
        box(hov.getBoundingClientRect(), 'outline:1px solid ' + tint + ';');
      return tell(null);
    }
    if (hov && hov.isConnected && hov.getAttribute('data-fil-src') !== sel)
      box(hov.getBoundingClientRect(), 'outline:1px solid ' + tint + ';');
    each(all(sel), function (el, i) {
      var r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      if (i !== selIdx)
        return box(r, 'outline:1px dashed ' + tint + ';opacity:.8;');
      shown = r;
      box(r, 'outline:1.5px solid ' + tint + ';');
      var tag = box(
        { left: r.left, top: Math.max(0, r.top - 20), width: 0, height: 0 },
        '',
      );
      tag.textContent = Math.round(r.width) + ' × ' + Math.round(r.height);
      tag.style.cssText +=
        'width:auto;height:auto;padding:2px 6px;border-radius:4px;font:600 10px/14px system-ui,sans-serif;color:#fff;background:' +
        tint +
        ';white-space:nowrap;';
    });
    tell(shown);
  }
  function redraw() {
    if (!raf) raf = requestAnimationFrame(draw);
  }
  addEventListener('scroll', redraw, true);
  addEventListener('resize', redraw);
  addEventListener('DOMContentLoaded', function () {
    new MutationObserver(function () {
      if (on) redraw();
      layersSoon();
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
  });
  var shownPop = null;
  var shownPanel = null;
  // A click on `tab` that reaches the app, as Design holds the rest.
  function press(tab) {
    var was = on;
    on = false;
    tab.click();
    on = was;
  }
  // Hidden `panel` shown, by the tab that shows it, as a click there would so
  // the tab says so too, or else as it is; and what puts it back.
  function showPanel(panel) {
    var tab =
      panel.id &&
      document.querySelector(
        '[role="tab"][aria-controls="' + panel.id.replace(/["\\]/g, '') + '"]',
      );
    if (tab) {
      var was = tab.parentNode.querySelector(
        '[role="tab"][aria-selected="true"]',
      );
      press(tab);
      return function () {
        if (was) press(was);
      };
    }
    panel.hidden = false;
    return function () {
      panel.hidden = true;
    };
  }
  function sendLayers() {
    layersTimer = 0;
    var tree = null;
    try {
      tree = layersOf(document, 1500);
    } catch (e) {}
    parent.postMessage({ filDesign: 'layers', tree: tree }, '*');
  }
  function layersSoon() {
    if (wantLayers && !layersTimer) layersTimer = setTimeout(sendLayers, 300);
  }
  // On the canvas the frame is as tall as its page, so nothing in it
  // scrolls: the wheel (and a pinch, a zoom) moves the canvas.
  addEventListener(
    'wheel',
    function (e) {
      if (!canvas) return;
      e.preventDefault();
      var k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 800 : 1;
      parent.postMessage(
        {
          filDesign: 'wheel',
          x: e.clientX,
          y: e.clientY,
          dx: e.deltaX * k,
          dy: e.deltaY * k,
          zoom: e.ctrlKey || e.metaKey,
        },
        '*',
      );
    },
    { passive: false, capture: true },
  );
  addEventListener(
    'keyup',
    function (e) {
      if (canvas && e.key === ' ')
        parent.postMessage({ filDesign: 'space', on: false }, '*');
    },
    true,
  );
  addEventListener('blur', function () {
    if (canvas) parent.postMessage({ filDesign: 'space', on: false }, '*');
  });

  // Specificity, as [ids, classes, types], of one complex selector.
  function spec(s) {
    s = String(s)
      .replace(/:where\([^)]*\)/g, '')
      .replace(/:(is|not|has)\(([^)]*)\)/g, ' $2');
    var ids = (s.match(/#[\w-]+/g) || []).length;
    var cls = (s.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g) || []).length;
    var types =
      (
        s
          .replace(/\[[^\]]*\]|\.[\w-]+|#[\w-]+|:[\w-]+(\([^)]*\))?/g, ' ')
          .match(/(^|[\s>+~])[a-z][\w-]*/gi) || []
      ).length + (s.match(/::[\w-]+/g) || []).length;
    return [ids, cls, types];
  }
  function cmp(a, b) {
    for (var i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  }
  function parts(list) {
    var out = [],
      depth = 0,
      start = 0;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === ',' && !depth) {
        out.push(list.slice(start, i).trim());
        start = i + 1;
      }
    }
    out.push(list.slice(start).trim());
    return out;
  }
  // The rules that apply to `el`, in the order they cascade.
  function rules(el) {
    var out = [],
      order = 0;
    function visit(list, context, module) {
      each(list, function (r) {
        if (r.type === 1) {
          order++;
          var best = null;
          each(parts(r.selectorText), function (one) {
            // A state the element is in because it's being clicked (hover,
            // focus) isn't how it looks.
            if (/:(hover|active|focus(-within|-visible)?)(?![\w-])/.test(one))
              return;
            try {
              if (el.matches(one)) {
                var sp = spec(one);
                if (!best || cmp(sp, best.spec) > 0)
                  best = { sel: one, spec: sp };
              }
            } catch (e) {}
          });
          if (best)
            out.push({
              rule: r,
              matched: best.sel,
              spec: best.spec,
              order: order,
              context: context,
              module: module,
            });
        } else if (r.type === 4) {
          if (matchMedia(r.media.mediaText).matches)
            visit(r.cssRules, context.concat([r.media.mediaText]), module);
        } else if (r.type === 12) {
          if (CSS.supports(r.conditionText))
            visit(
              r.cssRules,
              context.concat(['@supports ' + r.conditionText]),
              module,
            );
        } else if (r.cssRules && r.type !== 7)
          visit(r.cssRules, context, module);
      });
    }
    each(document.styleSheets, function (sh) {
      var node = sh.ownerNode;
      var module =
        node && node.getAttribute
          ? node.getAttribute('data-fil-module') ||
            (node.hasAttribute('data-fil-tokens') ? ':tokens' : null)
          : null;
      try {
        visit(sh.cssRules, [], module);
      } catch (e) {}
    });
    return out;
  }
  // Shorthands read in a scratch style: the longhands a value gives one
  // (those it doesn't leave initial).
  var scratch = document.createElement('div').style;
  function gives(name, value) {
    scratch.cssText = '';
    scratch.setProperty(name, value);
    var out = [];
    each(scratch, function (p) {
      if (scratch.getPropertyValue(p) !== 'initial') out.push(p);
    });
    return scratch.length ? out : null;
  }
  // The declarations in a style's text, as [name, value].
  function decls(css) {
    var out = [],
      depth = 0,
      q = '',
      start = 0;
    css += ';';
    for (var i = 0; i < css.length; i++) {
      var c = css[i];
      if (q) {
        if (c === '\\') i++;
        else if (c === q) q = '';
      } else if (c === '"' || c === "'") q = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ';' && !depth) {
        var d = css.slice(start, i),
          at = d.indexOf(':');
        if (at > 0)
          out.push([
            d.slice(0, at).trim().toLowerCase(),
            d.slice(at + 1).trim(),
          ]);
        start = i + 1;
      }
    }
    return out;
  }
  // What style `st` (the element's own, or a rule's) gives longhand `p`,
  // or null. A shorthand holding var() (background: var(--card)) gives
  // its longhands no value the browser can say until it's worked out, so
  // it's read here: `via` it, the longhands it `sets` once worked out, and
  // its value (the var() when that's all it gives this, else the value).
  function declared(st, p, cs) {
    var v = st.getPropertyValue(p);
    if (v) return { value: v };
    if ([].indexOf.call(st, p) < 0) return null;
    var out = { value: cs.getPropertyValue(p), via: '', sets: null };
    each(decls(st.cssText), function (d) {
      if (d[0] === p || d[1].indexOf('var(') < 0) return;
      scratch.cssText = '';
      scratch.setProperty(d[0], 'inherit');
      if (scratch.getPropertyValue(p) !== 'inherit') return;
      var real = d[1].replace(
        /var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g,
        function (m, name, fallback) {
          return cs.getPropertyValue(name).trim() || (fallback || '').trim();
        },
      );
      out.via = d[0];
      out.value = cs.getPropertyValue(p);
      out.sets = real.indexOf('var(') < 0 ? gives(d[0], real) : null;
      if (out.sets)
        out.value =
          /^var\([^()]*\)$/.test(d[1]) &&
          out.sets.length === 1 &&
          out.sets[0] === p
            ? d[1]
            : out.sets.indexOf(p) >= 0
              ? scratch.getPropertyValue(p)
              : out.value;
      if (out.sets && out.sets.indexOf(p) >= 0)
        out.bind = bindOf(d[0], d[1], p, cs);
    });
    return out;
  }
  // The variable a shorthand gives longhand `p` its value from, if one
  // does (border: 1px solid var(--line) gives the colours --line's): each
  // var() swapped for a colour or a length of its own, `p` taking it.
  function bindOf(name, text, p, cs) {
    var names = [],
      m,
      re = /var\(\s*(--[\w-]+)/g,
      hit = null;
    while ((m = re.exec(text))) if (names.indexOf(m[1]) < 0) names.push(m[1]);
    each(names, function (n) {
      var v = cs.getPropertyValue(n).trim(),
        probe = CSS.supports('color', v)
          ? 'rgb(1, 2, 3)'
          : CSS.supports('width', v)
            ? '1234.5px'
            : null;
      if (hit || !probe) return;
      scratch.cssText = '';
      scratch.setProperty(
        name,
        text.replace(
          /var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g,
          function (all, k, fallback) {
            return k === n
              ? probe
              : cs.getPropertyValue(k).trim() || (fallback || '').trim();
          },
        ),
      );
      if (scratch.getPropertyValue(p) === probe) hit = n;
    });
    return hit;
  }
  function behindOf(e) {
    // What's under it on the page, top first (a11y.js): the colours, or null
    // when a picture or a gradient is there and no one colour can be said.
    var r = e.getBoundingClientRect();
    var at = document.elementsFromPoint
      ? document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      : [];
    var list = at.indexOf(e) >= 0 ? at.slice(at.indexOf(e)) : [];
    if (!list.length) for (var n = e; n; n = n.parentElement) list.push(n);
    var out = [];
    for (var i = 0; i < list.length; i++) {
      if (
        i &&
        /^(img|video|canvas|picture|svg|iframe|embed|object)$/i.test(
          list[i].localName,
        )
      )
        return null;
      var s = getComputedStyle(list[i]);
      if (s.backgroundClip === 'text') continue;
      if (s.backgroundImage !== 'none') return null;
      var m = /rgba?\(([^)]+)\)/.exec(s.backgroundColor);
      var parts = m ? m[1].split(/[\s,/]+/).filter(Boolean) : [];
      var a = parts.length > 3 ? parseFloat(parts[3]) : 1;
      if (!m || !(a > 0)) continue;
      out.push(s.backgroundColor);
      if (a >= 1) break;
    }
    return out.slice(0, 8);
  }
  function describe(el, count) {
    var cs = getComputedStyle(el),
      list = rules(el),
      styles = {},
      from = {},
      counts = {};
    each(PROPS, function (p) {
      styles[p] = cs.getPropertyValue(p);
      var own = declared(el.style, p, cs);
      if (own)
        return (from[p] =
          own.via != null
            ? {
                inline: true,
                value: own.value,
                via: own.via,
                sets: own.sets,
                bind: own.bind || null,
              }
            : { inline: true, value: own.value });
      var win = null;
      each(list, function (x) {
        var d = declared(x.rule.style, p, cs),
          v = d && d.value;
        if (!v) return;
        var imp = x.rule.style.getPropertyPriority(p) === 'important';
        if (
          !win ||
          imp > win.imp ||
          (imp === win.imp &&
            (cmp(x.spec, win.spec) > 0 ||
              (!cmp(x.spec, win.spec) && x.order > win.order)))
        )
          win = {
            imp: imp,
            spec: x.spec,
            order: x.order,
            module: x.module,
            selector: x.rule.selectorText,
            matched: x.matched,
            context: x.context,
            value: v,
            bind: d.bind || null,
          };
      });
      if (win) {
        from[p] = win;
        if (!(win.selector in counts))
          try {
            counts[win.selector] = document.querySelectorAll(
              win.selector,
            ).length;
          } catch (e) {}
      }
    });
    // How many elements each of its classes is on.
    each((el.getAttribute('class') || '').split(/\s+/), function (c) {
      if (c) counts['.' + c] = document.getElementsByClassName(c).length;
    });
    var chain = [],
      n = el.parentElement;
    while (n && chain.length < 8) {
      if (n.hasAttribute('data-fil-src'))
        chain.push({
          src: n.getAttribute('data-fil-src'),
          tag: n.tagName.toLowerCase(),
          cls: (n.getAttribute('class') || '').trim().split(/\s+/)[0] || '',
        });
      n = n.parentElement;
    }
    var r = el.getBoundingClientRect(),
      fonts = [];
    // The app's fonts, for the font picker.
    if (document.fonts)
      document.fonts.forEach(function (f) {
        var n = f.family.replace(/^["']|["']$/g, '');
        if (fonts.indexOf(n) < 0 && fonts.length < 40) fonts.push(n);
      });
    // Where it is, in its parent and in what an absolute element is placed
    // from (its nearest positioned ancestor's padding box, else the page),
    // and how its parent lays it out: what the inspector's position,
    // alignment and sizing read, as the page editor's bridge says them.
    var box4 = function (b) {
      return [b.left, b.top, b.width, b.height];
    };
    var par = el.parentElement,
      pcs = par ? getComputedStyle(par) : null;
    var cb = par;
    while (
      cb &&
      cb !== document.body &&
      getComputedStyle(cb).position === 'static'
    )
      cb = cb.parentElement;
    var origin = [
      0,
      0,
      innerWidth,
      (document.scrollingElement || document.documentElement).scrollHeight,
    ];
    if (cb && cb !== document.body) {
      var cr = cb.getBoundingClientRect(),
        cc = getComputedStyle(cb);
      origin = [
        cr.left + (parseFloat(cc.borderLeftWidth) || 0),
        cr.top + (parseFloat(cc.borderTopWidth) || 0),
        cb.clientWidth,
        cb.clientHeight,
      ];
    }
    return {
      src: el.getAttribute('data-fil-src'),
      idx: selIdx,
      count: count,
      tag: el.tagName.toLowerCase(),
      cls: (el.getAttribute('class') || '').trim(),
      // (A picture, a video or a field holds no text.)
      text:
        el.children.length ||
        /^(img|video|audio|picture|iframe|canvas|input|textarea|select|br|hr|embed|object)$/.test(
          el.localName,
        )
          ? null
          : el.textContent || '',
      w: Math.round(r.width),
      h: Math.round(r.height),
      styles: styles,
      from: from,
      counts: counts,
      parents: chain,
      svg: el instanceof SVGElement,
      fonts: fonts,
      rect: box4(r),
      prect: par ? box4(par.getBoundingClientRect()) : null,
      origin: origin,
      parent: pcs
        ? {
            display: pcs.display,
            dir: pcs.flexDirection,
            align: pcs.alignItems,
            justify: pcs.justifyContent,
            wrap: pcs.flexWrap,
          }
        : null,
      natural:
        el.localName === 'img' ? [el.naturalWidth, el.naturalHeight] : null,
      behind: behindOf(el),
      shown:
        el.localName === 'img'
          ? el.currentSrc || el.getAttribute('src') || ''
          : '',
    };
  }
  var sending = 0;
  function send() {
    cancelAnimationFrame(sending);
    sending = requestAnimationFrame(function () {
      if (!sel) return;
      var list = all(sel),
        el = list[selIdx] || list[0];
      parent.postMessage(
        el
          ? { filDesign: 'selected', info: describe(el, list.length) }
          : { filDesign: 'gone', src: sel },
        '*',
      );
      redraw();
    });
  }
  function pick(el) {
    sel = el.getAttribute('data-fil-src');
    selIdx = Math.max(0, [].indexOf.call(all(sel), el));
    send();
  }
  // In design mode the app's own clicks wait: a click selects.
  function hold(e) {
    if (!on || (editing && editing.contains(e.target))) return;
    e.preventDefault();
    e.stopPropagation();
  }
  [
    'pointerdown',
    'mousedown',
    'pointerup',
    'mouseup',
    'submit',
    'auxclick',
  ].forEach(function (k) {
    addEventListener(k, hold, true);
  });
  addEventListener(
    'click',
    function (e) {
      if (!on || (editing && editing.contains(e.target))) return;
      hold(e);
      if (dragged) return;
      var el = own(e.target);
      if (el) pick(el);
    },
    true,
  );
  addEventListener(
    'mousemove',
    function (e) {
      if (!on) return;
      var el = own(e.target);
      if (el !== hov) {
        hov = el;
        redraw();
      }
    },
    true,
  );
  document.addEventListener('mouseleave', function () {
    hov = null;
    redraw();
  });
  // Double-click text to type it in place; the studio writes it.
  addEventListener(
    'dblclick',
    function (e) {
      if (!on) return;
      hold(e);
      var el = own(e.target);
      if (!el || el.children.length || !(el.textContent || '').trim()) return;
      pick(el);
      var was = el.textContent;
      editing = el;
      parent.postMessage({ filDesign: 'typing', on: true }, '*');
      el.setAttribute('contenteditable', 'plaintext-only');
      el.focus();
      var range = document.createRange();
      range.selectNodeContents(el);
      var s = getSelection();
      s.removeAllRanges();
      s.addRange(range);
      function done(keep) {
        el.removeEventListener('blur', blur);
        el.removeEventListener('keydown', key);
        el.removeAttribute('contenteditable');
        editing = null;
        parent.postMessage({ filDesign: 'typing', on: false }, '*');
        var now = el.textContent;
        if (!keep) el.textContent = was;
        else if (now !== was)
          parent.postMessage(
            {
              filDesign: 'typed',
              src: el.getAttribute('data-fil-src'),
              idx: Math.max(
                0,
                [].indexOf.call(all(el.getAttribute('data-fil-src')), el),
              ),
              text: now,
              was: was,
            },
            '*',
          );
      }
      function blur() {
        done(true);
      }
      function key(ev) {
        ev.stopPropagation();
        if (ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault();
          el.blur();
        } else if (ev.key === 'Escape') {
          // Done, as in the page editor and Figma: what's typed stays.
          ev.preventDefault();
          el.blur();
        }
      }
      el.addEventListener('blur', blur);
      el.addEventListener('keydown', key);
    },
    true,
  );
  // The studio's keys work with the preview focused.
  addEventListener(
    'keydown',
    function (e) {
      // A drag on its way: Esc puts it back, and nothing else happens.
      if (drag) {
        if (e.key === 'Escape') {
          e.preventDefault();
          endDrag(false);
        }
        return;
      }
      if (!on || editing) return;
      var k = e.key.toLowerCase();
      var field =
        /^(input|textarea|select)$/i.test(e.target.localName || '') ||
        e.target.isContentEditable;
      // The space bar held pans the canvas.
      if (canvas && e.key === ' ' && !field) {
        e.preventDefault();
        if (!e.repeat)
          parent.postMessage({ filDesign: 'space', on: true }, '*');
        return;
      }
      // And its zoom keys: ⌘+, ⌘−, ⌘0, ⇧1, ⇧2.
      var zoom =
        canvas &&
        (((e.metaKey || e.ctrlKey) && /^[=+\-0]$/.test(e.key)) ||
          (e.shiftKey && !field && /^Digit[12]$/.test(e.code || '')));
      // And what changes the selection's place: ⌫, ⌘D, the arrows, ⌘[ ⌘].
      var shape =
        canvas &&
        !field &&
        !e.altKey &&
        ((!(e.metaKey || e.ctrlKey) &&
          !e.shiftKey &&
          /^(Backspace|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(
            e.key,
          )) ||
          ((e.metaKey || e.ctrlKey) &&
            (k === 'd' || e.key === '[' || e.key === ']')));
      // And ⇧T, the motion timeline.
      var dock =
        canvas &&
        !field &&
        e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        k === 't';
      // And ?, the list of keys.
      var help = canvas && !field && !e.metaKey && !e.ctrlKey && e.key === '?';
      if (
        e.key === 'Escape' ||
        ((e.metaKey || e.ctrlKey) && (k === 'z' || k === 's')) ||
        zoom ||
        shape ||
        dock ||
        help
      ) {
        e.preventDefault();
        parent.postMessage(
          {
            filDesign: 'key',
            key: e.key,
            code: e.code || '',
            meta: e.metaKey || e.ctrlKey,
            shift: e.shiftKey,
          },
          '*',
        );
      }
    },
    true,
  );
  // On the canvas the selection dragged goes before or after an element
  // beside it: a line says where, and the studio writes it into the code
  // (`drop`). A click that ends a drag selects nothing.
  var drag = null,
    dragged = false;
  function dropAt(x, y) {
    var el = drag.el,
      box = el.parentElement,
      src = el.getAttribute('data-fil-src');
    if (!box) return null;
    var kids = [].filter.call(box.children, function (c) {
      return c.hasAttribute('data-fil-src');
    });
    var best = null,
      bd = Infinity;
    each(kids, function (c) {
      if (c === el || c.getAttribute('data-fil-src') === src) return;
      var r = c.getBoundingClientRect();
      var dx = Math.max(r.left - x, 0, x - r.right),
        dy = Math.max(r.top - y, 0, y - r.bottom);
      if (dx * dx + dy * dy < bd) {
        bd = dx * dx + dy * dy;
        best = { c: c, r: r };
      }
    });
    if (!best) return null;
    var cs = getComputedStyle(box),
      r = best.r;
    var across =
      ((/flex/.test(cs.display) && !/column/.test(cs.flexDirection)) ||
        /grid/.test(cs.display)) &&
      y >= r.top &&
      y <= r.bottom;
    var before = across ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
    // Where it is already: nowhere to go.
    var i = kids.indexOf(el),
      j = kids.indexOf(best.c);
    if ((before && j === i + 1) || (!before && j === i - 1)) return null;
    return {
      to: best.c,
      where: before ? 'before' : 'after',
      line: across
        ? [before ? r.left - 1 : r.right - 1, r.top, 2, r.height]
        : [r.left, before ? r.top - 1 : r.bottom - 1, r.width, 2],
    };
  }
  function endDrag(send) {
    var d = drag;
    drag = null;
    document.documentElement.style.cursor = on ? 'default' : '';
    if (!d || !d.live) return;
    dragged = true;
    setTimeout(function () {
      dragged = false;
    }, 0);
    if (send && d.drop) {
      var to = d.drop.to.getAttribute('data-fil-src');
      parent.postMessage(
        {
          filDesign: 'drop',
          src: sel,
          idx: selIdx,
          to: to,
          toIdx: Math.max(0, [].indexOf.call(all(to), d.drop.to)),
          where: d.drop.where,
        },
        '*',
      );
    }
    redraw();
  }
  /* Something dragged onto the canvas from the studio (from Insert or
     Assets, or a file from the computer), at (x, y): the picture or video
     under it of `tags`, which it would take the place of, or else the places
     it could go, nearest first, each with the line that shows it. The
     studio takes the first its code allows (an element a list repeats, or a
     component's own outermost one, can't have one beside it). A place
     beside an element a component renders says which component it is where
     it's used: its name, and which of that name it is there. */
  var HOLDS_NOT =
    /^(img|input|br|hr|meta|link|area|base|col|embed|source|track|wbr|textarea|select|video|audio|iframe|canvas|picture|object|svg|p|h[1-6]|a|span|button|label|em|strong|b|i|u|s|small|code|pre|cite|q|sub|sup|mark|abbr|time|figcaption|caption|option|legend)$/i;
  function across(e) {
    var cs = getComputedStyle(e);
    if (/flex/.test(cs.display)) return /^row/.test(cs.flexDirection);
    if (/grid/.test(cs.display)) return true;
    var k = [].filter.call(e.children, function (c) {
      return c.hasAttribute('data-fil-src');
    })[0];
    return !!k && /^inline/.test(getComputedStyle(k).display);
  }
  function rectOf(e) {
    var r = e.getBoundingClientRect();
    return [
      Math.round(r.left),
      Math.round(r.top),
      Math.round(r.width),
      Math.round(r.height),
    ];
  }
  function lineBy(e, flow, before) {
    var r = e.getBoundingClientRect();
    return (
      flow
        ? [before ? r.left - 1 : r.right - 1, r.top, 2, r.height]
        : [r.left, before ? r.top - 1 : r.bottom - 1, r.width, 2]
    ).map(Math.round);
  }
  function fiberOf(el) {
    for (var k in el) if (k.indexOf('__reactFiber$') === 0) return el[k];
    return null;
  }
  function compName(t) {
    var n = '';
    if (typeof t === 'function') n = t.displayName || t.name || '';
    else if (t && typeof t === 'object')
      n =
        t.displayName ||
        (t.render && (t.render.displayName || t.render.name)) ||
        (t.type && compName(t.type)) ||
        '';
    return /^[A-Z][\w$.]*$/.test(n) ? n : '';
  }
  // The component `el` is rendered by as element `up` holds it (the one
  // nearest `up`), and which of that name it is among those `up` holds; null
  // when `el` is written in `up`'s own code, or it can't be told.
  function usedIn(el, up) {
    var comp = null,
      x = fiberOf(el);
    for (x = x && x.return; x && x.stateNode !== up; x = x.return)
      if (compName(x.type)) comp = x;
    if (!x || !comp) return null;
    var name = compName(comp.type),
      n = 0,
      at = -1;
    (function walk(c) {
      for (; c; c = c.sibling) {
        if (c === comp || c === comp.alternate) at = n;
        if (compName(c.type) === name) n++;
        // (Through fragments and providers, not into another component or
        // element: what `up` holds itself.)
        else if (typeof c.type !== 'string' && !compName(c.type)) walk(c.child);
      }
    })(x.child);
    return at < 0 ? null : { name: name, n: at };
  }
  function spotOf(e, where, line, host) {
    var src = e.getAttribute('data-fil-src'),
      up = where === 'inside' ? null : own(e.parentNode);
    var upSrc = up && up.getAttribute('data-fil-src');
    var comp =
      upSrc &&
      upSrc.slice(0, upSrc.lastIndexOf(':')) !==
        src.slice(0, src.lastIndexOf(':'))
        ? usedIn(e, up)
        : null;
    return {
      src: src,
      idx: Math.max(0, [].indexOf.call(all(src), e)),
      where: where,
      line: line,
      host: host ? rectOf(host) : null,
      up: upSrc || null,
      comp: comp,
    };
  }
  function overOf(el) {
    return {
      spots: [],
      over: {
        src: el.getAttribute('data-fil-src'),
        idx: Math.max(
          0,
          [].indexOf.call(all(el.getAttribute('data-fil-src')), el),
        ),
        rect: rectOf(el),
      },
    };
  }
  function dropSpots(x, y, tags, edge) {
    var stack = document.elementsFromPoint(x, y),
      el = own(stack[0]);
    if (!el) return { spots: [], over: null };
    if (tags.indexOf(el.localName) >= 0) return overOf(el);
    // A picture inside what's hit, under its overlay (a hero's gradient,
    // drawn by its ::after): that picture.
    for (
      var i = 1;
      i < stack.length && tags.length && el.contains(stack[i]);
      i++
    )
      if (
        tags.indexOf(stack[i].localName) >= 0 &&
        stack[i].hasAttribute('data-fil-src')
      )
        return overOf(stack[i]);
    var spots = [];
    var r = el.getBoundingClientRect();
    // Well inside a box: between what it holds, or at its end.
    if (
      !HOLDS_NOT.test(el.localName) &&
      x > r.left + edge &&
      x < r.right - edge &&
      y > r.top + edge &&
      y < r.bottom - edge
    ) {
      var kids = [].filter.call(el.children, function (c) {
        var b = c.getBoundingClientRect();
        return c.hasAttribute('data-fil-src') && (b.width || b.height);
      });
      var flow = across(el),
        next = null;
      for (var i = 0; i < kids.length && !next; i++) {
        var kr = kids[i].getBoundingClientRect();
        if (
          flow
            ? y < kr.top || (y <= kr.bottom && x < kr.left + kr.width / 2)
            : y < kr.top + kr.height / 2
        )
          next = kids[i];
      }
      var last = kids[kids.length - 1];
      if (next)
        spots.push(spotOf(next, 'before', lineBy(next, flow, true), el));
      else if (last)
        spots.push(spotOf(last, 'after', lineBy(last, flow, false), el));
      spots.push(
        spotOf(
          el,
          'inside',
          last
            ? lineBy(last, flow, false)
            : [
                Math.round(r.left + 4),
                Math.round(r.top + 4),
                Math.max(Math.round(r.width - 8), 0),
                2,
              ],
          el,
        ),
      );
    }
    // Beside it, and beside each box it's in, nearest first.
    for (var e = el, n = 0; e && n < 40; e = own(e.parentNode), n++) {
      var p = e.parentElement;
      if (!p) break;
      var er = e.getBoundingClientRect(),
        pf = across(p);
      var after = pf ? x > er.left + er.width / 2 : y > er.top + er.height / 2;
      spots.push(
        spotOf(e, after ? 'after' : 'before', lineBy(e, pf, !after), p),
      );
    }
    return { spots: spots, over: null };
  }
  // A file from the computer dragged over the canvas: the studio covers the
  // frames to take it, as they'd keep it from the studio (or open it).
  ['dragenter', 'dragover', 'drop'].forEach(function (type) {
    addEventListener(
      type,
      function (e) {
        var types = (e.dataTransfer && e.dataTransfer.types) || [];
        if (!on || !canvas || [].indexOf.call(types, 'Files') < 0) return;
        e.preventDefault();
        if (type !== 'drop')
          parent.postMessage({ filDesign: 'dragFiles' }, '*');
        // Let go here before the studio covered the frame: the files go to
        // it, with where they were let go.
        else
          parent.postMessage(
            {
              filDesign: 'dropFiles',
              files: [].slice.call(e.dataTransfer.files || [], 0, 20),
              x: e.clientX,
              y: e.clientY,
            },
            '*',
          );
      },
      true,
    );
  });
  // Back to designing on the stage: the timeline lets go.
  addEventListener(
    'pointerdown',
    function () {
      if (on && canvas) parent.postMessage({ filDesign: 'stageDown' }, '*');
    },
    true,
  );
  addEventListener(
    'pointerdown',
    function (e) {
      if (!on || !canvas || editing || e.button !== 0 || !sel) return;
      var el = own(e.target);
      if (
        !el ||
        el.getAttribute('data-fil-src') !== sel ||
        [].indexOf.call(all(sel), el) !== selIdx
      )
        return;
      drag = {
        el: el,
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        live: false,
        drop: null,
      };
    },
    true,
  );
  addEventListener(
    'pointermove',
    function (e) {
      if (!drag) return;
      if (!drag.live) {
        if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 6)
          return;
        drag.live = true;
        document.documentElement.style.cursor = 'grabbing';
        try {
          drag.el.setPointerCapture(drag.id);
        } catch (err) {}
      }
      drag.drop = dropAt(e.clientX, e.clientY);
      redraw();
    },
    true,
  );
  addEventListener(
    'pointerup',
    function () {
      if (drag) endDrag(true);
    },
    true,
  );
  addEventListener(
    'pointercancel',
    function () {
      if (drag) endDrag(false);
    },
    true,
  );
  addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== parent || !d || !d.filDesign) return;
    if (d.filDesign === 'mode') {
      on = !!d.on;
      canvas = on && d.canvas === true;
      if (d.tint) tint = d.tint;
      if (!on) hov = null;
      document.documentElement.style.cursor = on ? 'default' : '';
      redraw();
    } else if (d.filDesign === 'pins') {
      pins = (Array.isArray(d.list) ? d.list : []).slice(0, 300);
      pinsTold = '-';
      redraw();
    } else if (d.filDesign === 'hover') {
      outHov = d.src ? all(d.src)[d.idx || 0] || null : null;
      redraw();
    } else if (d.filDesign === 'motion') {
      // A layer's motion played once (motion.js, run still here).
      var played = all(d.src)[d.idx || 0];
      if (played && window.filMotion) window.filMotion.preview(played, d.kind);
    } else if (d.filDesign === 'motionSeek') {
      // The timeline's moment.
      if (window.filMotion)
        (d.items || []).forEach(function (it) {
          [].forEach.call(all(it.id), function (x) {
            window.filMotion.seek(x, it.kind, d.at);
          });
        });
    } else if (d.filDesign === 'motionRest') {
      if (window.filMotion) window.filMotion.release();
    } else if (d.filDesign === 'layers') {
      wantLayers = d.on === true;
      clearTimeout(layersTimer);
      layersTimer = 0;
      if (wantLayers) sendLayers();
    } else if (d.filDesign === 'select') {
      sel = d.src || null;
      selIdx = d.idx || 0;
      // An overlay a click opens (its popover), open while it's selected.
      var chosen = sel ? all(sel)[selIdx] || all(sel)[0] : null;
      var pop = chosen && chosen.closest ? chosen.closest('[popover]') : null;
      try {
        if (shownPop && shownPop !== pop) shownPop.hidePopover();
        if (pop && !pop.matches(':popover-open')) pop.showPopover();
      } catch (err) {
        /* closed already */
      }
      shownPop = pop;
      // A panel a click shows (a switch's other prices), shown while it's
      // selected.
      var panel = chosen && chosen.closest ? chosen.closest('[hidden]') : null;
      if (shownPanel && shownPanel.el !== panel) {
        shownPanel.back();
        shownPanel = null;
      }
      if (panel) shownPanel = { el: panel, back: showPanel(panel) };
      if (sel) send();
      else redraw();
    } else if (d.filDesign === 'sheet') {
      var st = document.querySelector(
        'style[data-fil-module="' +
          String(d.module).replace(/["\\]/g, '') +
          '"]',
      );
      if (!st) {
        st = document.createElement('style');
        st.setAttribute('data-fil-module', d.module);
        document.head.appendChild(st);
      }
      st.textContent = d.css;
      send();
    } else if (d.filDesign === 'inline') {
      each(all(d.src), function (el) {
        if (d.value) el.style.setProperty(d.prop, d.value);
        else el.style.removeProperty(d.prop);
      });
      send();
    } else if (d.filDesign === 'class') {
      each(all(d.src), function (el) {
        if (d.add) el.classList.add(d.add);
        // (Taken off again by undo.)
        if (d.remove) el.classList.remove(d.remove);
      });
      send();
    } else if (d.filDesign === 'text') {
      each(all(d.src), function (el) {
        if (!el.children.length) el.textContent = d.text;
      });
      send();
    } else if (d.filDesign === 'pageLayers') {
      // The app as it shows, as layers for Figma and Framer (pageLayers.js).
      var got = null,
        why = '';
      try {
        got = pageLayers(document, { title: d.title || document.title });
      } catch (err) {
        why = String((err && err.message) || err);
      }
      parent.postMessage(
        { filDesign: 'pageLayers', seq: d.seq, layers: got, error: why },
        '*',
      );
    } else if (d.filDesign === 'pageRead') {
      // The page as it reads, and its layers, for a review of it.
      var read = { filDesign: 'pageRead', seq: d.seq, outline: '', tree: null };
      try {
        read.outline = pageOutline(document);
        read.tree = layersOf(document, 1500);
      } catch (err) {
        read.error = String((err && err.message) || err);
      }
      parent.postMessage(read, '*');
    } else if (d.filDesign === 'dropAt') {
      var got2 = { spots: [], over: null };
      try {
        got2 = dropSpots(
          +d.x || 0,
          +d.y || 0,
          Array.isArray(d.replace) ? d.replace : [],
          +d.edge || 8,
        );
      } catch (err) {
        /* nowhere, then */
      }
      parent.postMessage(
        { filDesign: 'dropAt', seq: d.seq, spots: got2.spots, over: got2.over },
        '*',
      );
    } else if (d.filDesign === 'rectOf') {
      // Where an element is on the page, for a picture of it.
      var it = all(d.src)[d.idx || 0] || null,
        at = it && it.getBoundingClientRect();
      parent.postMessage(
        {
          filDesign: 'rectOf',
          seq: d.seq,
          rect:
            at && (at.width || at.height)
              ? [at.left + scrollX, at.top + scrollY, at.width, at.height]
              : null,
        },
        '*',
      );
    }
  });
}

/** The studio's script for a React app's preview, first in its head. */
export const STUDIO_FRAME = `<script data-fil-studio>(${studioFrame.toString()})(${JSON.stringify(DESIGN_PROPS)}, ${frameLayers.toString()}, ${pageLayers.toString()}, ${pageOutline.toString()});</script>`;

/** Specificity, as [ids, classes, types], of one complex selector (the
    frame works it out the same way). */
export function specificity(s) {
  s = String(s)
    .replace(/:where\([^)]*\)/g, '')
    .replace(/:(is|not|has)\(([^)]*)\)/g, ' $2');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const cls = (s.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g) || []).length;
  const types =
    (
      s
        .replace(/\[[^\]]*\]|\.[\w-]+|#[\w-]+|:[\w-]+(\([^)]*\))?/g, ' ')
        .match(/(^|[\s>+~])[a-z][\w-]*/gi) || []
    ).length + (s.match(/::[\w-]+/g) || []).length;
  return [ids, cls, types];
}
export const cmpSpec = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The links in `links` (as the frame reports them) that lead nowhere: a
    place the page doesn't have, or a route none of `pages` (appPages) is
    at, a page's :name or * standing for any part. Routes can't be checked
    in an app without a pages list. */
export function deadLinks(links, pages, routePath) {
  const at = pages?.map((p) => {
    const parts = routePath(p.path).split('/');
    return (route) => {
      const want = routePath(route).split('/');
      for (let i = 0; i < parts.length; i++) {
        if (parts[i] === '*') return true;
        if (want[i] == null || (parts[i][0] !== ':' && parts[i] !== want[i]))
          return false;
      }
      return want.length === parts.length;
    };
  });
  // A place the page doesn't have that's one of its pages (#about, #/about)
  // leads there: the preview takes it there.
  return (links || []).filter((l) =>
    l.route
      ? !!at && !at.some((m) => m(l.href))
      : l.found === false &&
        !(
          at &&
          routePath(l.href.slice(1)) !== '/' &&
          at.some((m) => m(l.href.slice(1)))
        ),
  );
}
/** A message's links as the frame should have sent them: anything else a
    page posts is dropped, and every text is kept short. */
export const cleanLinks = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((l) => l && typeof l.href === 'string' && l.href.startsWith('#'))
    .slice(0, 200)
    .map((l) => ({
      href: l.href.slice(0, 200),
      text: typeof l.text === 'string' ? l.text.slice(0, 60) : '',
      route: l.route === true,
      nav: l.nav === true,
      found: typeof l.found === 'boolean' ? l.found : null,
    }));
const str = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');
/** The pictures the frame says the app shows (pictures above), checked: a
    page's own code could post anything. */
export const cleanPictures = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((p) => p && typeof p === 'object')
    .slice(0, 40)
    .map((p) => ({
      tag: p.tag === 'video' ? 'video' : 'img',
      src: str(p.src, 2000),
      alt: str(p.alt, 300),
      at: /^[\w./-]+:\d+$/.test(str(p.at, 300)) ? str(p.at, 300) : '',
      cls: str(p.cls, 80),
      w: Number.isFinite(p.w) && p.w > 0 ? Math.round(p.w) : 0,
      h: Number.isFinite(p.h) && p.h > 0 ? Math.round(p.h) : 0,
      free: p.free === true,
      heading: str(p.heading, 160),
    }));
const strMap = (o, fn) =>
  o && typeof o === 'object' && !Array.isArray(o)
    ? Object.fromEntries(
        Object.entries(o)
          .slice(0, 200)
          .map(([k, v]) => [str(k, 300), fn(v)]),
      )
    : {};

export function cleanInfo(i) {
  if (!i || typeof i !== 'object' || typeof i.src !== 'string') return null;
  const spec = (v) =>
    Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number')
      ? v
      : null;
  return {
    src: str(i.src, 300),
    idx: Number.isInteger(i.idx) && i.idx >= 0 ? i.idx : 0,
    count: Number.isInteger(i.count) ? i.count : 1,
    tag: str(i.tag, 40),
    cls: str(i.cls, 300),
    text: typeof i.text === 'string' ? i.text.slice(0, 2000) : null,
    w: Number(i.w) || 0,
    h: Number(i.h) || 0,
    svg: i.svg === true,
    styles: strMap(i.styles, (v) => str(v, 400)),
    counts: strMap(i.counts, (v) => (Number.isInteger(v) ? v : 0)),
    from: strMap(i.from, (f) => {
      if (!f || typeof f !== 'object') return null;
      // (The variable a shorthand gives it from.)
      const bind =
        typeof f.bind === 'string' && /^--[\w-]{1,80}$/.test(f.bind)
          ? { bind: f.bind }
          : {};
      return f.inline === true
        ? {
            inline: true,
            value: str(f.value, 400),
            ...(typeof f.via === 'string'
              ? {
                  via: str(f.via, 80),
                  sets: Array.isArray(f.sets)
                    ? f.sets
                        .filter((s) => typeof s === 'string')
                        .slice(0, 40)
                        .map((s) => s.slice(0, 80))
                    : null,
                }
              : {}),
            ...bind,
          }
        : {
            module: f.module == null ? null : str(f.module, 300),
            selector: str(f.selector, 400),
            matched: str(f.matched, 400),
            context: Array.isArray(f.context)
              ? f.context.slice(0, 4).map((c) => str(c, 200))
              : [],
            spec: spec(f.spec),
            imp: f.imp === true,
            value: str(f.value, 400),
            ...bind,
          };
    }),
    parents: (Array.isArray(i.parents) ? i.parents : [])
      .filter((p) => p && typeof p.src === 'string')
      .slice(0, 8)
      .map((p) => ({
        src: str(p.src, 300),
        tag: str(p.tag, 40),
        cls: str(p.cls, 120),
      })),
    fonts: (Array.isArray(i.fonts) ? i.fonts : [])
      .filter((f) => typeof f === 'string' && f)
      .slice(0, 40)
      .map((f) => f.slice(0, 100)),
    rect: box(i.rect),
    prect: box(i.prect),
    origin: box(i.origin),
    parent:
      i.parent && typeof i.parent === 'object'
        ? {
            display: str(i.parent.display, 40),
            dir: str(i.parent.dir, 40),
            align: str(i.parent.align, 40),
            justify: str(i.parent.justify, 40),
            wrap: str(i.parent.wrap, 40),
          }
        : null,
    behind: Array.isArray(i.behind)
      ? i.behind.slice(0, 8).map((c) => str(c, 80))
      : null,
    natural:
      Array.isArray(i.natural) &&
      i.natural.length === 2 &&
      i.natural.every((n) => Number.isFinite(n) && n >= 0)
        ? i.natural
        : null,
    // (A picture's address as it shows: a link or a picture's data.)
    shown: /^(https?:|blob:|data:image\/)/.test(str(i.shown, 4000))
      ? str(i.shown, 4000)
      : '',
    place:
      typeof i.place === 'string' &&
      /^(\d{1,5}(\.\d{1,5}){0,63})?$/.test(i.place)
        ? i.place
        : null,
  };
}
// A box as the frame says it: [left, top, width, height], numbers.
const box = (b) =>
  Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) ? b : null;
