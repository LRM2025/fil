/* The page as the Design agent edits it (LiveEdit.jsx): each version of its
   live draft is shown in a frame of its own, and what changed between two
   of them is found here, so only those parts light up.

   Inside each frame, `liveTree` reads the page once it has come to rest:
   each element's key (its tag, id and classes), a hash of what it looks
   like itself (its own attributes, its own words and the computed styles
   an edit changes) and its box. `changedBoxes` lines two such trees up,
   children by key, and gives the boxes of the top-most parts that differ:
   a part whose own look changed, a part added, a part whose children were
   all changed, the part something was taken out of.

   liveTree runs inside the frame, stringified: nothing in it may use
   anything outside it. */

/** The page part of a draft (the file with its finished edits applied,
    before the progress trailer), or null while there's none to show:
    before the first draft, or while a reply writes the page whole again
    (its draft is the reply as it's written, with no trailer). */
export function draftDoc(text, { readTrailer, withoutTrailer }) {
  const s = String(text || '');
  return s && readTrailer(s) ? withoutTrailer(s) : null;
}

// Runs in the frame.
function liveTree(cfg) {
  const SKIP = /^(script|style|link|meta|template|noscript|title|base)$/i;
  const PROPS = [
    'color',
    'background-color',
    'background-image',
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
    'border-top-width',
    'border-bottom-width',
    'border-radius',
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'letter-spacing',
    'line-height',
    'text-transform',
    'text-decoration-line',
    'text-align',
    'box-shadow',
    'fill',
    'stroke',
    'opacity',
    'visibility',
    'display',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'margin-top',
    'margin-bottom',
    'gap',
    'flex-direction',
    'justify-content',
    'align-items',
    'grid-template-columns',
    'filter',
    'outline-color',
  ];
  const MAX = 5000;
  const hash = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++)
      h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  let count = 0,
    all = 0;
  const keyOf = (el) => {
    const cls = (el.getAttribute('class') || '').trim();
    return (
      el.localName +
      (el.id ? '#' + el.id : '') +
      (cls ? '.' + cls.split(/\s+/).sort().slice(0, 4).join('.') : '')
    );
  };
  function node(el) {
    if (++count > MAX) return null;
    const cs = getComputedStyle(el);
    let s = el.localName;
    // Its own attributes (a style attribute shows in its computed styles).
    for (const a of el.attributes)
      if (a.name !== 'style') s += '|' + a.name + '=' + a.value;
    let t = '';
    for (const c of el.childNodes) if (c.nodeType === 3) t += c.data;
    s += '|' + t.replace(/\s+/g, ' ').trim();
    for (const p of PROPS) s += '|' + cs.getPropertyValue(p);
    const r = el.getBoundingClientRect();
    const box = [
      Math.round(r.left + scrollX),
      Math.round(r.top + scrollY),
      Math.round(r.width),
      Math.round(r.height),
    ];
    const kids = [];
    for (const k of el.children) {
      if (SKIP.test(k.localName)) continue;
      const x = node(k);
      if (x) kids.push(x);
    }
    const h = hash(s);
    all = Math.imul(all ^ h ^ box[1] ^ (box[3] << 7), 16777619) >>> 0;
    return {
      k: keyOf(el),
      s: h,
      r: box,
      v: cs.display !== 'none' && cs.visibility !== 'hidden' ? 1 : 0,
      c: kids,
    };
  }
  const read = () => {
    count = 0;
    all = 2166136261;
    const tree = document.body ? node(document.body) : null;
    return { tree, all };
  };
  const post = (m) => {
    m.fil = cfg.token;
    try {
      parent.postMessage(m, '*');
    } catch (e) {
      /* the studio went away */
    }
  };
  // Once it's loaded and its fonts are in, read until two reads 200 ms
  // apart agree (pictures in, scripts' entrances done), 3 s at most.
  let last = null,
    tries = 0,
    sent = false;
  const sample = () => {
    if (sent) return;
    const got = read();
    tries++;
    if ((last != null && got.all === last) || tries > 15) {
      sent = true;
      post({ type: 'lvtree', tree: got.tree, sy: scrollY });
      return;
    }
    last = got.all;
    setTimeout(sample, 200);
  };
  const start = () => setTimeout(sample, 150);
  addEventListener('load', () => {
    const f = document.fonts && document.fonts.ready;
    if (f)
      Promise.race([f, new Promise((r) => setTimeout(r, 1500))]).then(
        start,
        start,
      );
    else start();
  });
  // A frame that never says it's loaded still shows.
  setTimeout(() => !sent && tries === 0 && start(), 5000);
  // In a frame of a set height, the studio scrolls it to what changed.
  addEventListener('message', (e) => {
    const m = e.data;
    if (
      e.source !== parent ||
      !m ||
      m.fil !== cfg.token ||
      m.type !== 'lvscroll'
    )
      return;
    (document.scrollingElement || document.documentElement).scrollTo(
      0,
      m.y || 0,
    );
  });
}

/** The script for a frame of the live edit: `cfg` is { token }. It posts
    { fil: token, type: 'lvtree', tree, sy } once the page is at rest. */
export function treeScript(cfg) {
  return `(${liveTree.toString()})(${JSON.stringify(cfg)});`.replace(
    /<\/(script)/gi,
    '<\\/$1',
  );
}

/** `html` with the tree script at the end of its head (after the fit
    script, which goes first). */
export function withTree(html, cfg) {
  const tag = '<script data-fil-live>' + treeScript(cfg) + '</script>';
  const s = String(html || '');
  const at = s.search(/<\/head>/i);
  if (at >= 0) return s.slice(0, at) + tag + s.slice(at);
  const body = /<body\b[^>]*>/i.exec(s);
  if (body) return s.slice(0, body.index) + tag + s.slice(body.index);
  return tag + s;
}

/** Which of `b`'s children are `a`'s, by key, in order (the longest run
    they share): [[i, j], …]. Long lists line up by place. */
function align(a, b) {
  const n = a.length,
    m = b.length;
  if (!n || !m) return [];
  if (n * m > 40000) {
    const out = [];
    for (let i = 0; i < Math.min(n, m); i++)
      if (a[i].k === b[i].k) out.push([i, i]);
    return out;
  }
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i][j] =
        a[i].k === b[j].k
          ? L[i + 1][j + 1] + 1
          : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i].k === b[j].k) {
      out.push([i, j]);
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return out;
}

/** The parts of tree `b` that aren't as they were in tree `a`, top-most
    first: [x, y, w, h] boxes in the page's pixels, at most `max`, only
    those that show. */
export function changedBoxes(a, b, { max = 40 } = {}) {
  if (!a || !b) return [];
  const out = [];
  // Whether `y` (as `x` was) changed as a whole; its changed parts go in
  // `list` otherwise.
  const walk = (x, y, list, root) => {
    if (x.s !== y.s) {
      list.push(y);
      return true;
    }
    const pairs = align(x.c, y.c);
    const kept = new Set(pairs.map((p) => p[1]));
    const sub = [];
    let whole = y.c.length > 1;
    for (const [i, j] of pairs)
      if (!walk(x.c[i], y.c[j], sub, false)) whole = false;
    for (let j = 0; j < y.c.length; j++) if (!kept.has(j)) sub.push(y.c[j]);
    const taken = x.c.length - pairs.length > y.c.length - pairs.length;
    // Every child changed, or one was taken out: the part itself.
    if (!root && ((whole && sub.length) || taken)) {
      list.push(y);
      return true;
    }
    list.push(...sub);
    return false;
  };
  walk(a, b, out, true);
  return out
    .filter((n) => n.v && n.r[2] > 0 && n.r[3] > 0)
    .slice(0, max)
    .map((n) => n.r);
}
