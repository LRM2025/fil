import { designOps } from './ops.js';
import { setVarInCss, writtenVar } from './pageTokens.js';
import { parseSheet, designClass, breakpointsOf } from './cssValues.js';
import { bridgeScript } from './bridge.js';
import { fitScript, FIT_MIN, FIT_MAX } from './frameFit.js';
import { motionScript, MOTION } from '../motion.js';
import { shaderScript } from '../shaders.js';
import { interactionScript } from '../interactions.js';

/* The Design tab's copy of the file being designed: a page (HTML) or an SVG,
   parsed into an inert document where nothing runs. Every element gets a
   data-fil-id, so the studio, the layers panel and the live page in the
   frame all point at the same element. Changes go through ops.js, here and
   in the frame. Saving writes the file back without the ids.

   A Three.js scene's objects aren't in the file, they're made by its
   script, so changes to them are kept as overrides by object path (child
   indices from the scene) and saved as a small script that sets them once
   the scene first renders (sceneScript). */

const O = designOps();
export const ID = O.ID;
export const byId = (d, id) => O.byId(d.doc, id);
const SVGNS = 'http://www.w3.org/2000/svg';
const NOT_LAYERS =
  /^(script|style|link|meta|noscript|template|title|base|head|desc|metadata)$/i;

/** Opens `text` as `kind` ('html' or 'svg'). Throws when it can't be read.
    Every copy of one file numbers its elements the same. */
export function openDoc(text, kind) {
  let doc, root;
  if (kind === 'svg') {
    doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    root = doc.documentElement;
    if (root?.localName !== 'svg' || doc.querySelector('parsererror')) {
      // Not well-formed XML (an HTML entity, say): read it as a browser
      // shows it, and write that as XML.
      const h = new DOMParser().parseFromString(text, 'text/html');
      const svg = h.querySelector('svg');
      if (!svg) throw new Error('This SVG couldn’t be read.');
      doc = new DOMParser().parseFromString(
        new XMLSerializer().serializeToString(svg),
        'image/svg+xml',
      );
      root = doc.documentElement;
      if (root?.localName !== 'svg')
        throw new Error('This SVG couldn’t be read.');
    }
  } else {
    // The line after </html> would land in the body, one more each time
    // the file is opened and saved.
    doc = new DOMParser().parseFromString(
      String(text).replace(/(<\/html\s*>)\s+$/i, '$1'),
      'text/html',
    );
    root = doc.body;
  }
  let n = 0;
  const next = () => 'f' + (++n).toString(36);
  for (const el of [root, ...root.querySelectorAll('*')])
    el.setAttribute(ID, next());
  // The head too, so a font can be added to it, and <html>, where the
  // page's colour variables live.
  if (kind === 'html' && doc.head) doc.head.setAttribute(ID, next());
  if (kind === 'html') doc.documentElement.setAttribute(ID, next());
  // Its stylesheets and links, which design systems and fonts change (a
  // page's tokens block, a system's components), and its title and meta
  // tags, which its Page settings change (pageMeta.js) and its data may
  // fill in (a detail page's entry's).
  if (kind === 'html' && doc.head)
    for (const el of doc.head.querySelectorAll('style, link, title, meta'))
      el.setAttribute(ID, next());
  const d = {
    doc,
    root,
    kind,
    doctype:
      /^\s*(<!doctype[^>]*>)/i.exec(text)?.[1] ||
      (kind === 'html' ? '<!doctype html>' : ''),
    next,
    sheet: parseSheet(doc.querySelector('style[data-fil-design]')?.textContent),
    scene: readScene(doc),
    version: 0,
  };
  return d;
}

/** `html` (markup for `d`) with ids: new ones for every element when
    `fresh` (a paste or a duplicate), else only for elements without one
    (what typing in place added). */
export function stamp(d, html, fresh = true) {
  const t = document.createElement('template');
  let box;
  if (d.kind === 'svg') {
    t.innerHTML = '<svg>' + html + '</svg>';
    box = t.content.firstElementChild;
  } else {
    t.innerHTML = html;
    box = t.content;
  }
  for (const el of box.querySelectorAll('*'))
    if (fresh || !el.hasAttribute(ID)) el.setAttribute(ID, d.next());
  const out = d.kind === 'svg' ? box.innerHTML : t.innerHTML;
  // The XML copy has no &nbsp;.
  return d.kind === 'svg' ? out.replace(/&nbsp;/g, '&#160;') : out;
}
/** What typing into element `id` on the live page made (`html`, its new
    inner HTML there), as the file should hold it: elements the file has
    keep the file's own attributes, formatting typed with ⌘B, ⌘I or ⌘U
    stays, and anything the page's scripts added while running (letters
    split into spans for an animation, inline styles) is unwrapped to its
    text, so the save never bakes in what a script did. */
const FORMAT = /^(b|strong|i|em|u|s|br|a|code|mark|sub|sup|small)$/i;
// What ⌘B, ⌘I or ⌘U leave inside text that's bold, italic or underlined
// already: a span set back to normal, kept with those properties alone.
const TYPED = [
  'font-weight',
  'font-style',
  'text-decoration-line',
  'text-decoration',
];
// Formatting left with nothing in it (a word bolded, then deleted) goes.
const empty = (el) =>
  el.localName !== 'br' && !el.textContent && !el.querySelector('br, img, svg');
export function cleanTyped(d, id, html) {
  const host = byId(d, id);
  const t = document.createElement('template');
  t.innerHTML = html;
  const out = document.createElement('template');
  // Everything is made in the template's own document, where nothing loads
  // or runs: made in Fil's, a page's picture or video that fails to load
  // would run its onerror with everything Fil can do.
  const inert = out.content.ownerDocument;
  // Each of the file's elements once, and only from inside the one typed
  // into: a copy a script made (same id) is unwrapped like anything else.
  const seen = new Set();
  const fill = (from, into) => {
    for (const n of [...from.childNodes]) {
      if (n.nodeType === 3) {
        into.append(n.data);
        continue;
      }
      if (n.nodeType !== 1) continue;
      const k = n.getAttribute(ID);
      const known = k && !seen.has(k) && byId(d, k);
      const own = known && host && host !== known && host.contains(known);
      if (own) seen.add(k);
      if (own && known.namespaceURI === SVGNS) {
        // An icon in the text, as the file has it.
        into.append(inert.importNode(known, true));
      } else if (own) {
        // The file's element, with the file's attributes.
        const el = inert.createElement(known.localName);
        for (const a of known.attributes) el.setAttribute(a.name, a.value);
        fill(n, el);
        into.append(el);
      } else if (FORMAT.test(n.localName)) {
        const el = inert.createElement(n.localName);
        if (n.localName === 'a' && n.getAttribute('href'))
          el.setAttribute('href', n.getAttribute('href'));
        fill(n, el);
        if (!empty(el)) into.append(el);
      } else if (
        n.localName === 'span' &&
        TYPED.some((p) => n.style?.getPropertyValue(p))
      ) {
        const el = inert.createElement('span');
        for (const p of TYPED) {
          const v = n.style.getPropertyValue(p);
          if (v) el.style.setProperty(p, v);
        }
        fill(n, el);
        if (!empty(el)) into.append(el);
      } else fill(n, into);
    }
  };
  fill(t.content, out.content);
  return out.innerHTML;
}

/** `html` without the ids, as it would be saved. */
export const unstamp = (html) =>
  String(html).replace(/\s+data-fil-id="[^"]*"/g, '');

/** Runs `ops` on `d`; returns what ran and the ops that undo them, last
    first. Three.js ops (t: 'three') change the scene overrides. */
export function run(d, ops) {
  const done = [],
    undo = [];
  let sheet = false;
  for (const op of ops) {
    // A variable set where a style declares it for the whole page
    // (pageTokens.js setVarInCss), on the text that style has now, so each
    // undoes alone. The frame gets the style's text.
    if (op.t === 'var') {
      const el = O.byId(d.doc, op.id);
      const css = el ? el.textContent : null;
      const next = css == null ? null : setVarInCss(css, op.name, op.v);
      if (next == null || next === css) continue;
      const html = { t: 'html', id: op.id, h: next };
      if (!O.apply(d.doc, html)) continue;
      done.push(html);
      undo.unshift({
        t: 'var',
        id: op.id,
        name: op.name,
        v: writtenVar(css, op.name),
      });
      continue;
    }
    if (op.t === 'head') {
      undo.unshift({ t: 'head', list: headExtras(d.doc) });
      setHeadExtras(d.doc, op.list);
      done.push(op);
      continue;
    }
    if (op.t === 'scene') {
      undo.unshift({ t: 'scene', scene: d.scene });
      d.scene = op.scene;
      done.push(op);
      continue;
    }
    const back = op.t === 'three' ? runThree(d, op) : O.apply(d.doc, op);
    if (!back) continue;
    done.push(op);
    undo.unshift(back);
    if (op.t === 'sheet') sheet = true;
  }
  if (sheet)
    d.sheet = parseSheet(
      d.doc.querySelector('style[data-fil-design]')?.textContent,
    );
  if (done.length) d.version++;
  return { done, undo };
}

/** Design sheet `css` with `set`, [[part, class, property, value or null]…].
    They come from someone else's editor too (live edits): only a sheet's
    own parts, design classes and properties, never a name every object has
    ("__proto__", "constructor"), which would change them all. */
function withRules(css, set) {
  const model = parseSheet(css);
  for (const row of Array.isArray(set) ? set : []) {
    if (!Array.isArray(row)) continue;
    const [part, cls, p, v] = row;
    if (
      !Object.hasOwn(model, part) ||
      !/^fd-[a-z0-9]+$/.test(cls) ||
      typeof p !== 'string' ||
      !/^-{0,2}[a-z][\w-]*$/i.test(p)
    )
      continue;
    const rule = (model[part][cls] ||= {});
    if (v == null) delete rule[p];
    else rule[p] = v;
    if (!Object.keys(rule).length) delete model[part][cls];
  }
  return buildSheet(model);
}
const isSceneScript = (el) =>
  el.localName === 'script' &&
  (el.hasAttribute('data-fil-scene') ||
    el.hasAttribute('data-fil-scene-apply'));
/** What a head holds that has no id (its scripts, say), as markup. */
export const headExtras = (doc) =>
  doc.head
    ? [...doc.head.children]
        .filter((e) => !e.hasAttribute(ID) && !isSceneScript(e))
        .map((e) => e.outerHTML)
    : [];
/** Sets what a head holds that has no id to `list`. */
export function setHeadExtras(doc, list) {
  if (!doc.head) return;
  for (const e of [...doc.head.children])
    if (!e.hasAttribute(ID) && !isSceneScript(e)) e.remove();
  const box = doc.createElement('template');
  box.innerHTML = list.join('');
  for (const e of [...(box.content?.children || box.children)])
    doc.head.appendChild(doc.importNode ? doc.importNode(e, true) : e);
}

/* ---------- Three.js overrides ---------- */

function readScene(doc) {
  try {
    const s = doc.querySelector('script[data-fil-scene]');
    const data = s ? JSON.parse(s.textContent) : {};
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}
/** A Three.js change: `op` sets property `p` of the object at `path` to
    `v`; `was` is what it showed before, for undo. `drop` removes the
    override instead (undoing a first change). */
function runThree(d, op) {
  const cur = d.scene[op.path] || {};
  const had = Object.prototype.hasOwnProperty.call(cur, op.p);
  const back = {
    t: 'three',
    path: op.path,
    p: op.p,
    v: had ? cur[op.p] : op.was,
    type: op.type,
    drop: !had,
  };
  const next = { ...cur };
  if (op.drop) delete next[op.p];
  else next[op.p] = op.v;
  if (op.type && !next._t) next._t = op.type;
  if (Object.keys(next).filter((k) => k !== '_t').length)
    d.scene = { ...d.scene, [op.path]: next };
  else {
    const { [op.path]: _, ...rest } = d.scene;
    d.scene = rest;
  }
  return back;
}
const hasScene = (d) => Object.keys(d.scene).length > 0;

/* What sets a saved scene's overrides as it first renders. Three announces
   each renderer it makes on __THREE_DEVTOOLS__; this wraps the renderer's
   render to apply the overrides to the scene it draws, retrying for a few
   seconds for objects added late. Self-contained: it's saved as text. */
function sceneApplier() {
  var data;
  try {
    data = JSON.parse(
      document.querySelector('script[data-fil-scene]').textContent,
    );
  } catch (e) {
    return;
  }
  var dt =
    window.__THREE_DEVTOOLS__ ||
    (window.__THREE_DEVTOOLS__ = new EventTarget());
  var left = {};
  for (var k in data) left[k] = 1;
  var frames = 0;
  function at(scene, path) {
    var o = scene;
    if (path === '') return o;
    var parts = String(path).split('.');
    for (var i = 0; i < parts.length && o; i++) o = o.children[+parts[i]];
    return o || null;
  }
  function set(o, prop, v) {
    var p = prop.split('.'),
      head = p[0],
      key = p[1];
    if (head === 'position' || head === 'scale') o[head][key] = +v;
    else if (head === 'rotation') o.rotation[key] = (+v * Math.PI) / 180;
    else if (head === 'material') {
      var list = Array.isArray(o.material) ? o.material : [o.material];
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (!m) continue;
        if (m[key] && m[key].isColor) m[key].set(v);
        else m[key] = typeof m[key] === 'boolean' ? !!v : +v;
        m.needsUpdate = true;
      }
    } else if (head === 'light') {
      if (o[key] && o[key].isColor) o[key].set(v);
      else if (key === 'angle') o.angle = (+v * Math.PI) / 180;
      else o[key] = +v;
    } else if (head === 'camera') {
      o[key] = +v;
      if (o.updateProjectionMatrix) o.updateProjectionMatrix();
    } else if (head === 'scene' && key === 'background') {
      if (!v) o.background = null;
      else if (o.background && o.background.isColor) o.background.set(v);
      else {
        // A scene without a background colour gets one, made with the
        // scene's own copy of Three's Color.
        var C = null;
        o.traverse(function (x) {
          var c = (x.material && x.material.color) || x.color;
          if (!C && c && c.isColor) C = c.constructor;
        });
        if (C) o.background = new C(v);
      }
    } else if (head === 'name') o.name = String(v);
    else o[head] = !!v;
  }
  function apply(scene) {
    for (var path in left) {
      var o = at(scene, path),
        v = data[path];
      if (!o || (v._t && o.type !== v._t)) continue;
      for (var prop in v) if (prop !== '_t') set(o, prop, v[prop]);
      delete left[path];
    }
  }
  dt.addEventListener('observe', function (e) {
    var r = e.detail;
    if (!r || !r.isWebGLRenderer) return;
    var render = r.render;
    r.render = function (scene) {
      if (scene && scene.isScene && frames < 300) {
        frames++;
        apply(scene);
      }
      return render.apply(this, arguments);
    };
  });
}
/** The scripts that keep a scene's overrides, for the start of the head. */
function sceneScripts(doc, scene) {
  const data = doc.createElement('script');
  data.setAttribute('type', 'application/json');
  data.setAttribute('data-fil-scene', '');
  data.textContent = JSON.stringify(scene).replace(/</g, '\\u003c');
  const run = doc.createElement('script');
  run.setAttribute('data-fil-scene-apply', '');
  run.textContent = `(${sceneApplier.toString()})();`;
  return [data, run];
}
function writeScene(doc, scene) {
  doc
    .querySelectorAll('script[data-fil-scene],script[data-fil-scene-apply]')
    .forEach((s) => s.remove());
  if (!Object.keys(scene).length || !doc.head) return;
  const [data, run] = sceneScripts(doc, scene);
  doc.head.prepend(data, run);
}

/* ---------- reading ---------- */

const TEXT_TAGS =
  /^(p|h[1-6]|span|a|button|label|li|blockquote|cite|em|strong|small|figcaption|td|th|dt|dd|q|code|pre|b|i|u|s|mark|time|option|legend|caption|summary|text|tspan)$/i;
const INLINE =
  /^(a|abbr|b|br|cite|code|em|i|img|kbd|mark|q|s|small|span|strong|sub|sup|time|u|wbr|svg)$/i;
/** Whether an element is text to type into: a text tag, or one whose
    children are only text and inline elements. */
export function isText(el) {
  if (!el || el.namespaceURI === SVGNS) return el?.localName === 'text';
  if (
    /^(img|input|textarea|select|video|audio|iframe|canvas|svg|hr|br)$/i.test(
      el.localName,
    )
  )
    return false;
  const kids = [...el.children];
  if (TEXT_TAGS.test(el.localName))
    return kids.every((k) => INLINE.test(k.localName));
  const words = [...el.childNodes].some(
    (n) => n.nodeType === 3 && n.data.trim(),
  );
  return words && kids.every((k) => INLINE.test(k.localName));
}
const TAG_NAMES = {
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
  audio: 'Audio',
  canvas: 'Canvas',
  iframe: 'Embed',
  button: 'Button',
  a: 'Link',
  input: 'Input',
  textarea: 'Text area',
  select: 'Select',
  label: 'Label',
  hr: 'Divider',
  br: 'Line break',
  table: 'Table',
  figure: 'Figure',
  svg: 'SVG',
  g: 'Group',
  path: 'Path',
  rect: 'Rectangle',
  circle: 'Ellipse',
  ellipse: 'Ellipse',
  line: 'Line',
  polyline: 'Polyline',
  polygon: 'Polygon',
  text: 'Text',
  image: 'Image',
  use: 'Instance',
  defs: 'Definitions',
  lineargradient: 'Linear gradient',
  radialgradient: 'Radial gradient',
  clippath: 'Clip path',
  mask: 'Mask',
  filter: 'Filter',
  pattern: 'Pattern',
  symbol: 'Symbol',
  body: 'Page',
};
/** An element's text as it reads: a line break is a space. */
export function textOf(el) {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) out += n.data;
    else if (n.nodeType === 1) out += n.localName === 'br' ? ' ' : textOf(n);
  }
  return out;
}
const snip = (s, n = 32) => {
  const t = String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
/** A layer's name: its data-name, else what it says, its class or id, else
    what it is. */
export function nameOf(el) {
  // A main's cell in its system is its component (not "Card card"), and
  // its roots the variants they are.
  if (el.hasAttribute?.('data-fil-main'))
    return el.getAttribute('data-fil-name') || el.getAttribute('data-fil-main');
  if (
    el.hasAttribute?.('data-fil-label') &&
    el.parentElement?.hasAttribute('data-fil-main')
  )
    return `Label · ${el.textContent.trim()}`;
  if (
    el.parentElement?.hasAttribute?.('data-fil-main') &&
    el.hasAttribute('data-fil-component') &&
    !el.getAttribute('data-name')
  ) {
    const v = el.getAttribute('data-fil-variant');
    if (v) return v;
    if (el.parentElement.querySelector(':scope > [data-fil-variant]'))
      return 'Default';
  }
  const named = el.getAttribute('data-name');
  if (named) return named;
  const tag = el.localName.toLowerCase();
  if (el === el.ownerDocument.body) return 'Page';
  if (el.namespaceURI === SVGNS) {
    if (tag === 'svg' && !el.parentElement) return 'SVG';
    // An icon from the icon library, by its icon (icons.js): "Arrow right".
    const icon =
      tag === 'svg' &&
      /^lucide:([a-z0-9-]+)$/.exec(el.getAttribute('data-fil-icon') || '')?.[1];
    if (icon)
      return (icon.charAt(0).toUpperCase() + icon.slice(1)).replace(/-/g, ' ');
    if (tag === 'text') return snip(textOf(el)) || 'Text';
    return el.getAttribute('id') || TAG_NAMES[tag] || tag;
  }
  if (tag === 'img') return snip(el.getAttribute('alt'), 28) || 'Image';
  // An instance (or main) is named for its component.
  const comp = el.getAttribute('data-fil-component');
  if (comp) return (comp[0].toUpperCase() + comp.slice(1)).replace(/-/g, ' ');
  if (isText(el) && el.textContent.trim()) return snip(textOf(el));
  // A layer of a page pasted from Framer, by the name it has there.
  const framer = el.getAttribute('data-framer-name');
  if (framer) return snip(framer);
  // Not the Design tab's own classes (breakpoints, components).
  const cls = (el.getAttribute('class') || '')
    .split(/\s+/)
    .find((c) => c && !/^(fd|fc|fcd)-/.test(c));
  if (cls) return cls;
  if (el.id) return el.id;
  return TAG_NAMES[tag] || tag;
}
/** What a layer is, for its icon. */
export function kindOf(el) {
  const tag = el.localName.toLowerCase();
  if (el.namespaceURI === SVGNS) {
    if (tag === 'g' || tag === 'svg' || tag === 'a') return 'group';
    if (tag === 'text') return 'text';
    if (tag === 'image') return 'image';
    if (/gradient|pattern|filter|clippath|mask|defs|symbol/.test(tag))
      return 'defs';
    return 'shape';
  }
  if (tag === 'img' || tag === 'picture') return 'image';
  if (tag === 'video') return 'video';
  if (tag === 'canvas') return 'canvas';
  if (tag === 'svg') return 'svg';
  if (tag === 'a') return isText(el) ? 'link' : 'frame';
  if (tag === 'button') return 'button';
  if (/^(input|textarea|select)$/.test(tag)) return 'input';
  if (isText(el)) return 'text';
  if (/^(ul|ol|table)$/.test(tag)) return 'list';
  return 'frame';
}
export const hiddenEl = (el) =>
  el.style?.display === 'none' ||
  el.hasAttribute('hidden') ||
  el.getAttribute('display') === 'none' ||
  el.getAttribute('visibility') === 'hidden';

// A layer's motion (motion.js), at any size (data-fil-appear, and its
// -tablet and -phone): the kinds it has, for Layers' mark, or null.
const MOTION_ATTRS = Object.entries(MOTION).map(([k, m]) => [k, m.attr]);
export const movesOf = (el) => {
  const names = [...(el.attributes || [])].map((a) => a.name);
  const kinds = MOTION_ATTRS.filter(([, a]) =>
    names.some((n) => n === a || n.startsWith(a + '-')),
  ).map(([k]) => k);
  return kinds.length ? kinds : null;
};

/** The layers tree: { id, name, kind, hidden, kids }. */
export function layersOf(d) {
  const walk = (el) => ({
    id: el.getAttribute(ID),
    name: nameOf(el),
    kind: kindOf(el),
    tag: el.localName,
    hidden: hiddenEl(el),
    overlay: el.hasAttribute?.('data-fil-overlay') || false,
    moves: movesOf(el),
    // A component's main (in its system) or an instance of it.
    comp: el.hasAttribute('data-fil-component')
      ? el.closest('[data-fil-main]')
        ? 'main'
        : 'instance'
      : null,
    // A list repeated for the site's data, a layer showing data, and an
    // entry after a list's first (its copy).
    data: el.hasAttribute('data-fil-each')
      ? 'list'
      : [...el.attributes].some((a) => a.name.startsWith('data-fil-bind'))
        ? 'bound'
        : null,
    copy:
      !!el.parentElement?.hasAttribute('data-fil-each') &&
      el !== el.parentElement.firstElementChild,
    kids: [...el.children]
      .filter((c) => c.hasAttribute(ID) && !NOT_LAYERS.test(c.localName))
      .map(walk),
  });
  return walk(d.root);
}
/** Ids from `id` up to the root, nearest first. */
export function ancestry(d, id) {
  const out = [];
  for (let el = byId(d, id); el; el = el.parentElement) {
    const k = el.getAttribute(ID);
    if (!k) break;
    out.push(k);
    if (el === d.root) break;
  }
  return out;
}
export const parentId = (d, id) =>
  byId(d, id)?.parentElement?.getAttribute(ID) || null;
/** The element's inline styles, by property. */
export function inlineOf(el) {
  const out = {};
  if (!el?.style) return out;
  for (let i = 0; i < el.style.length; i++) {
    const p = el.style[i];
    out[p] = el.style.getPropertyValue(p);
  }
  return out;
}
/** What the inspector reads of element `id` from the file. */
export function infoOf(d, id) {
  const el = byId(d, id);
  if (!el) return null;
  const cls = el.getAttribute('class') || '';
  return {
    id,
    el,
    tag: el.localName,
    svg: el.namespaceURI === SVGNS,
    root: el === d.root,
    name: nameOf(el),
    named: el.getAttribute('data-name'),
    kind: kindOf(el),
    text: isText(el),
    attrs: [...el.attributes]
      .filter((a) => a.name !== ID)
      .map((a) => [a.name, a.value]),
    inline: inlineOf(el),
    dclass: designClass(cls),
    hidden: hiddenEl(el),
    overlay: el.hasAttribute?.('data-fil-overlay') || false,
    parent: parentId(d, id),
  };
}

/* ---------- writing ---------- */

/** The file as it will be saved. */
export function serialize(d) {
  const doc = d.doc.cloneNode(true);
  for (const el of doc.querySelectorAll('[' + ID + ']')) el.removeAttribute(ID);
  if (d.kind === 'svg') {
    const root = doc.documentElement;
    root.removeAttribute(ID);
    const xml = new XMLSerializer().serializeToString(root);
    // Elements added in the tab carry the namespace their root declares.
    return xml.replace(
      /(<(?!svg[\s>])[\w:-]+[^>]*?)\s+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g,
      '$1',
    );
  }
  writeScene(doc, d.scene);
  // What plays its motion is added where it's shown (motion.js), never kept.
  for (const el of doc.querySelectorAll('script[data-fil-motion]')) el.remove();
  // And what plays its interactions (interactions.js).
  for (const el of doc.querySelectorAll('script[data-fil-interactions]'))
    el.remove();
  return d.doctype + '\n' + doc.documentElement.outerHTML + '\n';
}

/** The page the frame shows: the file with its ids, the bridge first in its
    head and any scene overrides. `cfg` goes to the bridge. */
export function liveHtml(d, cfg) {
  // On a site's stage the frame is as tall as its page, its viewport units
  // frozen at the breakpoint's height (frameFit.js): never in the file.
  const fit =
    cfg?.fit && d.kind !== 'svg'
      ? '<script data-fil-fit>' +
        fitScript({
          token: cfg.token,
          vh: cfg.fit.vh,
          min: FIT_MIN,
          max: FIT_MAX,
        }) +
        '</script>'
      : '';
  // Motion here only plays when the inspector previews it (motion.js);
  // overlays show only while one is being edited (interactions.js).
  const widths =
    d.kind === 'html'
      ? breakpointsOf(
          d.doc
            .querySelector('meta[name="fil:breakpoints"]')
            ?.getAttribute('content') || '',
        )
      : null;
  const bridge =
    '<script data-fil-bridge>' +
    bridgeScript(cfg) +
    '</script>' +
    fit +
    (d.kind === 'html'
      ? shaderScript({ still: true }) +
        motionScript({ still: true, widths }) +
        interactionScript({ still: true })
      : '');
  if (d.kind === 'svg') {
    const svg = new XMLSerializer().serializeToString(d.doc.documentElement);
    return (
      '<!doctype html><html><head><meta charset="utf-8">' +
      bridge +
      '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}body>svg{display:block;width:100%;height:100%}</style></head><body>' +
      svg +
      '</body></html>'
    );
  }
  const doc = d.doc.cloneNode(true);
  if (hasScene(d)) writeScene(doc, d.scene);
  const html = doc.documentElement.outerHTML;
  // First in the head, before any of the page's scripts.
  const at = /<head[^>]*>/i.exec(html);
  return (
    '<!doctype html>' +
    (at
      ? html.slice(0, at.index + at[0].length) +
        bridge +
        html.slice(at.index + at[0].length)
      : bridge + html)
  );
}

/** The page as the previews of it on a site's stage show it: the file
    with its ids (so the studio's changes reach them in place, as they reach
    its frame), without the bridge. */
export function previewHtml(d) {
  const doc = d.doc.cloneNode(true);
  if (hasScene(d)) writeScene(doc, d.scene);
  return '<!doctype html>' + doc.documentElement.outerHTML;
}

/** The SVG's own size, from its width and height or its viewBox. */
export function svgSize(d) {
  const r = d.root;
  const vb = (r.getAttribute('viewBox') || '')
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const num = (v) => {
    const n = parseFloat(v);
    return /^[\d.]+(px)?$/.test(String(v || '').trim()) && n > 0 ? n : 0;
  };
  let w = num(r.getAttribute('width')),
    h = num(r.getAttribute('height'));
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
    if (!w && !h) [w, h] = [vb[2], vb[3]];
    else if (!h) h = (w * vb[3]) / vb[2];
    else if (!w) w = (h * vb[2]) / vb[3];
  }
  return [w || 800, h || 600];
}

/** Where Three.js comes from in the page, so the bridge can load the same
    copy to pick objects: the import map's "three", or a script's link. */
export function threeSpec(text) {
  if (/"three"\s*:/.test(text) && /type=["']?importmap/i.test(text))
    return 'three';
  return (
    /https:\/\/[^'"\s]+\/three(?:@[\w.-]+)?\/build\/three\.module(?:\.min)?\.js/.exec(
      text,
    )?.[0] || null
  );
}
/** Whether a page draws a Three.js scene. */
export const usesThree = (text) =>
  /from\s+['"]three['"]|three(\.module)?(\.min)?\.js|new\s+THREE\./.test(text);
