/* What an HTML scene runs with in its frame (sceneRender.js), before its
   own scripts: a clock that stands still until the editor moves it, so
   every frame of a scene is drawn at exactly its time, however long the
   drawing takes. performance.now, Date.now, timers and animation frames
   all follow it, and every CSS animation, transition and Web Animation
   is held and set to it (each from the moment it first appears), as are
   an SVG's own animations and the videos in it (each frame waits for
   theirs; a library video's file is given it when it starts), so a
   scene made with keyframes, scripts or GSAP plays the same in the
   editor, in the export and in a picture of one moment.
   Math.random is seeded, so its scatter is the same each time it's
   drawn. Then each frame
   is drawn with modern-screenshot (`shot`, its source, given its own real
   timers) and sent back as a bitmap. */

// How far the clock moves at a time when it jumps (a still, a seek): a
// frame at 60 fps, so scripts that step with each animation frame keep up.
const STEP_MS = 1000 / 60;

/** A computed font-variation-settings value's width, weight and slant as
    the properties that set the same axes: { 'font-stretch', 'font-weight',
    'font-style' }, those it gives (none for 'normal'). Written into the
    scene's frame as it is (sceneRuntime), so it keeps to plain syntax. */
export function axesAs(fvs) {
  var out = {};
  if (!fvs || fvs === 'normal') return out;
  var re = /["']([a-zA-Z0-9]{4})["']\s+(-?[\d.]+)/g,
    m;
  while ((m = re.exec(fvs))) {
    var v = parseFloat(m[2]);
    if (!isFinite(v)) continue;
    if (m[1] === 'wdth' && v > 0) out['font-stretch'] = v + '%';
    else if (m[1] === 'wght' && v >= 1 && v <= 1000)
      out['font-weight'] = String(v);
    else if (m[1] === 'slnt' && v >= -90 && v <= 90)
      out['font-style'] = v ? 'oblique ' + -v + 'deg' : 'normal';
  }
  return out;
}

/** The size a video's frame `vw` × `vh` is drawn at in a box `w` × `h`
    with object-fit `fit`, for a drawing at `scale`: its own shape, as big
    as the box needs and no bigger than itself (its own size for none and
    scale-down, which show it at that size), { w, h }; null for one drawn
    as the box (fill, or no frame yet). Written into the scene's frame as
    it is (sceneRuntime), so it keeps to plain syntax. */
export function videoDrawn(vw, vh, w, h, fit, scale) {
  if (!(vw > 0 && vh > 0) || !fit || fit === 'fill') return null;
  var k =
    fit === 'none' || fit === 'scale-down'
      ? 1
      : Math.min(1, Math.max(w / vw, h / vh) * (scale || 1));
  return {
    w: Math.max(1, Math.round(vw * k)),
    h: Math.max(1, Math.round(vh * k)),
  };
}

/** A @font-face's unicode-range `value` as [[from, to], …] code points,
    null for none (all of them). Written into the scene's frame as it is
    (sceneRuntime), so it keeps to plain syntax. */
export function rangesOf(value) {
  var out = [],
    re = /u\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?/gi,
    m;
  while ((m = re.exec(value || ''))) {
    var a = parseInt(m[1].replace(/\?/g, '0'), 16),
      b = m[2] ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'f'), 16);
    if (isFinite(a) && isFinite(b)) out.push([a, b]);
  }
  return out.length ? out : null;
}

/** Whether `chars` (single UTF-16 units, as modern-screenshot keeps the
    characters of each font in use) has one in `ranges` (rangesOf): half
    of a character past U+FFFF counts for every range that reaches there.
    Written into the scene's frame as it is, so it keeps to plain syntax. */
export function holdsAny(ranges, chars) {
  if (!ranges) return true;
  var far = false;
  for (var i = 0; i < ranges.length; i++)
    if (ranges[i][1] >= 0x10000) far = true;
  var list = Array.from(chars);
  for (var k = 0; k < list.length; k++) {
    var c = String(list[k]).charCodeAt(0);
    if (c >= 0xd800 && c <= 0xdfff) {
      if (far) return true;
      continue;
    }
    for (var j = 0; j < ranges.length; j++)
      if (c >= ranges[j][0] && c <= ranges[j][1]) return true;
  }
  return false;
}

/** A @font-face's font-weight `value` as [from, to], or null. Written into
    the scene's frame as it is, so it keeps to plain syntax. */
export function weightsOf(value) {
  var parts = String(value || '')
    .trim()
    .split(/\s+/)
    .map(function (w) {
      return w === 'normal' ? 400 : w === 'bold' ? 700 : Number(w);
    });
  if (
    !parts.length ||
    parts.length > 2 ||
    parts.some(function (w) {
      return !(w >= 1 && w <= 1000);
    })
  )
    return null;
  return [parts[0], parts[parts.length - 1]];
}

/** The one weight range faces of one file at `weights` ([[from, to], …])
    can be written as, so the file is copied once, where none of the
    weights `used` (what the page's text asks for) falls between them
    unanswered (it would be drawn at a weight of its own, not the nearest
    one the page has); else null. Written into the scene's frame as it is,
    so it keeps to plain syntax. */
export function oneWeight(weights, used) {
  if (weights.length < 2) return null;
  var lo = Infinity,
    hi = -Infinity;
  for (var i = 0; i < weights.length; i++) {
    lo = Math.min(lo, weights[i][0]);
    hi = Math.max(hi, weights[i][1]);
  }
  var asked = Array.from(used || []);
  for (var k = 0; k < asked.length; k++) {
    var w = asked[k];
    if (!(w > lo && w < hi)) continue;
    var met = false;
    for (var j = 0; j < weights.length; j++)
      if (w >= weights[j][0] && w <= weights[j][1]) met = true;
    if (!met) return null;
  }
  return [lo, hi];
}

/** The script for a scene's frame, `shot` modern-screenshot's source. */
export function sceneRuntime(shot) {
  const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1');
  return `<style data-fil-scene>*,*::before,*::after{animation-play-state:paused!important}</style><script data-fil-scene>(() => {
  const W = window;
  const real = { st: W.setTimeout.bind(W), ct: W.clearTimeout.bind(W), si: W.setInterval.bind(W), ci: W.clearInterval.bind(W), raf: W.requestAnimationFrame.bind(W), caf: W.cancelAnimationFrame.bind(W) };
  W.__filReal = real;
  let now = 0, seq = 0;
  const D0 = Date.now();
  const timers = new Map();
  let frames = new Map();
  performance.now = () => now;
  Date.now = () => D0 + Math.round(now);
  W.setTimeout = (fn, ms, ...args) => { const id = ++seq; timers.set(id, { due: now + Math.max(0, +ms || 0), fn, args }); return id; };
  W.setInterval = (fn, ms, ...args) => { const id = ++seq; const every = Math.max(4, +ms || 0); timers.set(id, { due: now + every, fn, args, every }); return id; };
  W.clearTimeout = W.clearInterval = (id) => { timers.delete(id); };
  W.requestAnimationFrame = (cb) => { const id = ++seq; frames.set(id, cb); return id; };
  W.cancelAnimationFrame = (id) => { frames.delete(id); };
  // The same numbers on every load (mulberry32).
  let rs = 0x2f6b4c1d;
  Math.random = () => { rs = (rs + 0x6d2b79f5) | 0; let x = Math.imul(rs ^ (rs >>> 15), 1 | rs); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  // Videos and sounds play on the clock: play and pause note when, and
  // each frame seeks them there (hold).
  const media = new WeakMap();
  const MP = HTMLMediaElement.prototype, realPause = MP.pause;
  const posOf = (v, m) => m.on ? m.from + ((now - m.at) / 1000) * (v.playbackRate || 1) : m.from;
  MP.play = function () { const m = media.get(this); if (!m || !m.on) media.set(this, { on: true, at: now, from: m ? m.from : this.currentTime || 0 }); return Promise.resolve(); };
  MP.pause = function () { const m = media.get(this); if (m && m.on) media.set(this, { on: false, from: posOf(this, m) }); return realPause.call(this); };
  let seeks = [];
  // Library videos and sounds (facet:asset/<id>), given as files when it
  // starts (this frame can't reach the editor's links): each played from
  // a link of its own, those made by a script later too (hold).
  const ASSET = /^facet:asset\\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/;
  let owned = null;
  const swap = (el) => {
    if (!owned) return;
    const linkOf = (src) => { const m = src && ASSET.exec(src); return m && owned[m[1]]; };
    const own = linkOf(el.getAttribute('src'));
    if (own) return el.setAttribute('src', own);
    let moved = false;
    for (const s of el.querySelectorAll('source')) { const l = linkOf(s.getAttribute('src')); if (l) { s.setAttribute('src', l); moved = true; } }
    if (moved) el.load();
  };
  const ownMedia = (files) => {
    owned = {};
    for (const id in files) owned[id] = URL.createObjectURL(files[id]);
    for (const el of document.querySelectorAll('video, audio')) swap(el);
  };
  const call = (fn, args) => { try { if (typeof fn === 'function') fn(...args); } catch (e) { console.error(e); } };
  // Animations made by script stand still from the start, as CSS ones do.
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) { const a = animate.apply(this, args); try { a.pause(); } catch (e) {} return a; };
  // Each animation keeps time from when it first played: where it was
  // when first seen (0, or where a script set it), that long ago.
  const seen = new WeakMap();
  let follows = false;
  const hold = () => {
    for (const a of document.getAnimations()) {
      // A page being scrolled (follow): one that follows the scroll
      // (animation-timeline: scroll() or view()) plays as it's scrolled,
      // not on the clock.
      if (follows && a.timeline && W.DocumentTimeline && !(a.timeline instanceof W.DocumentTimeline)) { try { if (a.playState === 'paused') a.play(); } catch (e) {} continue; }
      if (!seen.has(a)) seen.set(a, now - (Number(a.currentTime) || 0));
      try { if (a.playState !== 'paused') a.pause(); a.currentTime = Math.max(0, now - seen.get(a)); } catch (e) {}
    }
    // An SVG's own animations (<animate>), on its timeline.
    for (const svg of document.querySelectorAll('svg')) {
      if (svg.ownerSVGElement) continue;
      try { svg.pauseAnimations(); svg.setCurrentTime(now / 1000); } catch (e) {}
    }
    // Each video where the clock has it, from when it started playing
    // (autoplay: when it's first seen), looping or held at its end.
    for (const v of document.querySelectorAll('video, audio')) {
      swap(v);
      try { realPause.call(v); } catch (e) {}
      let m = media.get(v);
      if (!m && v.autoplay) media.set(v, (m = { on: true, at: now, from: 0 }));
      if (!m) continue;
      let pos = posOf(v, m);
      const d = v.duration;
      if (d > 0 && isFinite(d)) pos = v.loop ? pos % d : Math.min(pos, Math.max(0, d - 0.001));
      if (Math.abs((v.currentTime || 0) - pos) > 0.0005) {
        seeks.push(new Promise((r) => { v.addEventListener('seeked', r, { once: true }); real.st(r, 3000); }));
        try { v.currentTime = pos; } catch (e) {}
      }
    }
  };
  const tick = (to) => {
    for (let guard = 0; guard < 5000; guard++) {
      let next = null;
      for (const [id, t] of timers) if (t.due <= to && (!next || t.due < next[1].due)) next = [id, t];
      if (!next) break;
      const [id, t] = next;
      now = Math.max(now, t.due);
      if (t.every) t.due += t.every; else timers.delete(id);
      call(t.fn, t.args || []);
    }
    now = to;
    const cbs = [...frames.values()];
    frames = new Map();
    for (const cb of cbs) call(cb, [now]);
  };
  /** Moves the clock to \`ms\`, a frame at a time, and holds every animation there. */
  const step = (ms) => {
    const to = Math.max(now, ms);
    while (now + ${STEP_MS} < to - 0.01) tick(now + ${STEP_MS});
    tick(to);
    hold();
  };
  /** Once every video moved by the last step has its frame. */
  const settled = () => { const p = Promise.all(seeks); seeks = []; return p; };
  W.__filScene = { step, settled, ownMedia, hold, follow: () => { follows = true; }, get now() { return now; } };
})();</script><script data-fil-scene>(function (setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame, cancelAnimationFrame) {
${safe(shot)}
}).call(window, window.__filReal.st, window.__filReal.ct, window.__filReal.si, window.__filReal.ci, window.__filReal.raf, window.__filReal.caf);</script><script data-fil-scene>(() => {
  const real = window.__filReal;
  let ctx = null, size = null;
  const say = (m, transfer) => parent.postMessage(Object.assign({ fil: 'scene' }, m), '*', transfer || []);
  const wait = (ms) => new Promise((r) => real.st(r, ms));
  // Pictures in it, loaded (or given up on) before the first frame:
  // whether every one is there.
  const pictures = () => Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); real.st(r, 8000); })))).then(() => [...document.images].every((img) => img.naturalWidth > 0));
  // Its videos with a frame to show (or given up on).
  const videos = () => Promise.all([...document.querySelectorAll('video')].map((v) => (v.readyState >= 2 ? null : new Promise((r) => { v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); real.st(r, 8000); }))));
  const ground = () => [document.body, document.documentElement].map((el) => el && getComputedStyle(el).backgroundColor).find((c) => c && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(c));
  // The words on the stage now, as they're seen: each text's box (where
  // it's drawn, clipped by what clips it) and its size (its font size times
  // the scale it's drawn at; in an SVG, its line's height over 1.2), for a
  // check of a few frames.
  const words = () => {
    const out = [];
    const tree = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    for (let n = tree.nextNode(); n && out.length < 80; n = tree.nextNode()) {
      const text = n.nodeValue.replace(/\\s+/g, ' ').trim();
      const el = n.parentElement;
      if (!text || !el || /^(SCRIPT|STYLE|TITLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) continue;
      let shown = 1, clip = null;
      for (let p = el; p && shown >= 0.3; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.display === 'none' || s.visibility === 'hidden') shown = 0;
        else shown *= parseFloat(s.opacity) || 0;
        if (p !== el && (s.overflow !== 'visible' || s.overflowX !== 'visible' || s.overflowY !== 'visible') && p !== document.body && p !== document.documentElement) {
          const r = p.getBoundingClientRect();
          clip = clip ? [Math.max(clip[0], r.left), Math.max(clip[1], r.top), Math.min(clip[2], r.right), Math.min(clip[3], r.bottom)] : [r.left, r.top, r.right, r.bottom];
        }
      }
      if (shown < 0.3) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
      if (!lines.length) continue;
      let box = [Math.min(...lines.map((r) => r.left)), Math.min(...lines.map((r) => r.top)), Math.max(...lines.map((r) => r.right)), Math.max(...lines.map((r) => r.bottom))];
      const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
      if (clip) {
        const seen = [Math.max(box[0], clip[0]), Math.max(box[1], clip[1]), Math.min(box[2], clip[2]), Math.min(box[3], clip[3])];
        // Masked away, or most of it: not on the stage yet.
        if (area(seen) < 0.3 * area(box)) continue;
        box = seen;
      }
      const heights = lines.map((r) => r.height).sort((a, b) => a - b);
      const drawn = el.offsetHeight > 0 ? el.getBoundingClientRect().height / el.offsetHeight : 0;
      const font = parseFloat(getComputedStyle(el).fontSize) || 0;
      out.push({ text: text.slice(0, 60), size: drawn && font ? font * drawn : heights[heights.length >> 1] / 1.2, box: box.map((v) => Math.round(v * 10) / 10), at: el.closest('[id]')?.id || (typeof el.className === 'string' ? el.className : el.className?.baseVal) || el.tagName.toLowerCase() });
    }
    return out;
  };
  // The drawing ignores font-variation-settings, so a variable font's
  // width, weight and slant set that way (animated or not) draw at its
  // defaults. For the moment of each drawing they're also set as
  // font-stretch, font-weight and font-style, which it draws (and which
  // the page shows the same), then put back: it returns the undo.
  const axesAs = ${axesAs.toString()};
  const axes = () => {
    const undo = [];
    for (const el of document.querySelectorAll('*')) {
      const set = axesAs(getComputedStyle(el).fontVariationSettings);
      for (const k in set) {
        undo.push([el, k, el.style.getPropertyValue(k), el.style.getPropertyPriority(k)]);
        el.style.setProperty(k, set[k], 'important');
      }
    }
    return () => undo.reverse().forEach(([el, k, v, p]) => (v ? el.style.setProperty(k, v, p) : el.style.removeProperty(k)));
  };
  // The drawing draws a video's frame stretched to its box (its
  // offsetWidth and offsetHeight), so for the moment of each drawing a
  // video fitted any other way reads as its frame's own shape, and its
  // object-fit and object-position, which the drawing keeps, fit it in
  // its box as the page does: it returns the undo.
  const videoDrawn = ${videoDrawn.toString()};
  const fitted = () => {
    const undo = [];
    for (const v of document.querySelectorAll('video')) {
      const at = videoDrawn(v.videoWidth, v.videoHeight, v.offsetWidth, v.offsetHeight, getComputedStyle(v).objectFit, size.scale);
      if (!at) continue;
      Object.defineProperty(v, 'offsetWidth', { configurable: true, get: () => at.w });
      Object.defineProperty(v, 'offsetHeight', { configurable: true, get: () => at.h });
      undo.push(v);
    }
    return () => undo.forEach((v) => { delete v.offsetWidth; delete v.offsetHeight; });
  };
  // The drawing copies the page, and in the copy an SVG's own animations
  // start again from nothing, so each animated value is drawn where it
  // is: written into its attribute (or its style) for the moment of the
  // drawing, its <animate> set aside, then all put back: it returns the
  // undo.
  const smil = () => {
    const undo = [];
    const camel = (n) => n.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const val = (x) => (x == null ? null : typeof x === 'object' ? ('valueAsString' in x ? x.valueAsString : 'value' in x ? String(x.value) : x.numberOfItems != null ? Array.from({ length: x.numberOfItems }, (_, i) => { const it = x.getItem(i); return it && 'valueAsString' in it ? it.valueAsString : String(it?.value ?? it); }).join(' ') : null) : String(x));
    const valueOf = (t, name) => {
      if (name === 'baseFrequency' && t.baseFrequencyX) return t.baseFrequencyX.animVal + ' ' + t.baseFrequencyY.animVal;
      if (name === 'stdDeviation' && t.stdDeviationX) return t.stdDeviationX.animVal + ' ' + t.stdDeviationY.animVal;
      if (name === 'transform' && t.transform) {
        let m = new DOMMatrix();
        const list = t.transform.animVal;
        for (let i = 0; i < list.numberOfItems; i++) m = m.multiply(DOMMatrix.fromMatrix(list.getItem(i).matrix));
        return 'matrix(' + [m.a, m.b, m.c, m.d, m.e, m.f].join(' ') + ')';
      }
      const a = t[camel(name)];
      if (a && typeof a === 'object' && 'animVal' in a) return val(a.animVal);
      return null;
    };
    for (const an of document.querySelectorAll('animate, animateTransform, set')) {
      const t = an.targetElement || (an.getAttribute('href') || an.getAttribute('xlink:href') ? document.querySelector(an.getAttribute('href') || an.getAttribute('xlink:href')) : an.parentElement);
      const name = an.localName === 'animateTransform' ? 'transform' : an.getAttribute('attributeName');
      if (!t || !name) continue;
      const v = valueOf(t, name);
      if (v != null) {
        undo.push([t, name, t.getAttribute(name)]);
        t.setAttribute(name, v);
      } else {
        const css = getComputedStyle(t).getPropertyValue(name);
        if (!css) continue;
        undo.push([t, 'style:' + name, t.style.getPropertyValue(name), t.style.getPropertyPriority(name)]);
        t.style.setProperty(name, css, 'important');
      }
    }
    const away = [...document.querySelectorAll('animate, animateTransform, animateMotion, set')].map((an) => [an, an.parentNode, an.nextSibling]);
    for (const [an] of away) an.remove();
    return () => {
      for (const [an, parent, next] of away.reverse()) parent.insertBefore(an, next && next.parentNode === parent ? next : null);
      for (const [t, k, was, pri] of undo.reverse()) {
        if (k.startsWith('style:')) was ? t.style.setProperty(k.slice(6), was, pri) : t.style.removeProperty(k.slice(6));
        else was == null ? t.removeAttribute(k) : t.setAttribute(k, was);
      }
      window.__filScene.step(window.__filScene.now);
    };
  };
  // A page recorded as it scrolls (motionExport.js; 'start' with scroll):
  // what scrolls (the window, or the box a page scrolls in), how far it
  // goes, and where it's been asked to be, which may be between pixels.
  let pane = null, scrolled = null, fraction = 0;
  const top = () => document.scrollingElement || document.documentElement;
  const paneOf = () => {
    if (top().scrollHeight - innerHeight > 2) return null;
    let best = null, most = 2;
    for (const el of document.querySelectorAll('body *')) {
      if (el.clientHeight < innerHeight * 0.5 || el.scrollHeight - el.clientHeight <= most) continue;
      const oy = getComputedStyle(el).overflowY;
      if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') continue;
      most = el.scrollHeight - el.clientHeight;
      best = el;
    }
    return best;
  };
  const farthest = () => Math.max(0, pane ? pane.scrollHeight - pane.clientHeight : top().scrollHeight - innerHeight);
  // To \`y\`, at once, its listeners told; then a real frame, by which
  // what watches what's in view (IntersectionObserver) has heard.
  const scrollTo_ = async (y) => {
    const to = Math.max(0, Math.min(farthest(), y));
    if (pane) pane.scrollTop = to;
    else window.scrollTo({ top: to, left: 0, behavior: 'instant' });
    const at = pane ? pane.scrollTop : top().scrollTop;
    // (Not at its very top: moving the body there takes its fixed layers
    // with it, as nothing's scrolled for them to be marked.)
    fraction = !pane && top() === document.documentElement && at > 0 ? to - at : 0;
    (pane || document).dispatchEvent(new Event('scroll', { bubbles: !pane }));
    await new Promise((r) => { real.raf(() => real.st(r, 0)); real.st(r, 150); });
  };
  // A layer whose fixed place is the window, as opposed to inside a
  // layer with a transform, filter or containment.
  const ownWindow = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.transform !== 'none' || s.filter !== 'none' || s.perspective !== 'none' || (s.backdropFilter && s.backdropFilter !== 'none') || /paint|layout|strict|content/.test(s.contain || '') || /transform|filter|perspective/.test(s.willChange || '')) return false;
    }
    return true;
  };
  // The drawing copies the page unscrolled and moves its body up by the
  // scroll, so for the moment of each drawing the layers pinned in place
  // are marked with where they show: a fixed one (moved with the body
  // once the body holds it) moved back by its margins, a sticky one
  // stuck where it is (relative, by how far it's stuck). The copy reads
  // the marks (onCloneEachNode); it returns the undo.
  const pinned = () => {
    const marked = [];
    const body = document.body;
    if (!body) return () => {};
    const bs = getComputedStyle(body);
    const br = body.getBoundingClientRect();
    const moved = !pane && top() === document.documentElement && top().scrollTop !== 0 && bs.transform === 'none';
    const dx = moved ? -(br.left + (parseFloat(bs.borderLeftWidth) || 0)) : 0;
    const dy = moved ? -(br.top + (parseFloat(bs.borderTopWidth) || 0)) : 0;
    const sticky = [];
    for (const el of body.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.position === 'sticky' || cs.position === '-webkit-sticky') sticky.push(el);
      else if (cs.position === 'fixed' && (dx || dy) && ownWindow(el)) {
        el.setAttribute('data-fil-at', 'm ' + ((parseFloat(cs.marginTop) || 0) + dy) + ' ' + ((parseFloat(cs.marginLeft) || 0) + dx));
        marked.push(el);
      }
    }
    for (const el of sticky) {
      const now = el.getBoundingClientRect();
      const was = el.style.getPropertyValue('position'), pri = el.style.getPropertyPriority('position');
      el.style.setProperty('position', 'static', 'important');
      const flow = el.getBoundingClientRect();
      if (was) el.style.setProperty('position', was, pri);
      else el.style.removeProperty('position');
      const t = now.top - flow.top, l = now.left - flow.left;
      if (Math.abs(t) < 0.25 && Math.abs(l) < 0.25) continue;
      el.setAttribute('data-fil-at', 's ' + t + ' ' + l);
      marked.push(el);
    }
    return () => marked.forEach((el) => el.removeAttribute('data-fil-at'));
  };
  // What a page's frame copies, cut to what's seen (a page being
  // scrolled; a scene is copied as before). What's a screen or more above
  // the window can't be seen, so each block wholly up there is copied as
  // an empty box its own size, so nothing after it moves: one whose
  // insides can't reach past it (it starts a layout of its own, or has an
  // edge at its top and its bottom, so its margins don't run into theirs;
  // nothing in it is pinned to the window or placed outside it; nothing
  // overflows it near the window; it defines nothing drawn elsewhere, an
  // SVG's gradients or filters), and none on a page that numbers things
  // with CSS counters. A canvas is copied at the size it's drawn (often
  // half its own), as a JPEG where nothing shows through it: its own copy,
  // a PNG at its full size, took longer than all the rest of a frame. The
  // weights each font is asked for are noted (faces). It returns the undo.
  let hollows = new WeakSet(), counted = null, spare = null, shadows = [];
  const weights = new Map(), typed = new Set();
  const DEFS = 'linearGradient, radialGradient, pattern, filter, clipPath, mask, marker, symbol';
  const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const countsWith = () => {
    if (document.querySelector('[style*="counter-"]')) return true;
    for (const sh of document.styleSheets) { try { for (const r of sh.cssRules) if (/counter-(increment|set)\\s*:/.test(r.cssText)) return true; } catch (e) { return true; } }
    return false;
  };
  const canvasCopy = (cv) => {
    if (!(cv.width > 0 && cv.height > 0)) return 'data:,';
    const r = cv.getBoundingClientRect();
    if (r.bottom < -innerHeight * 0.5 || r.top > innerHeight * 1.5) return NOTHING;
    const k = Math.min(1, Math.max((cv.clientWidth * size.scale) / cv.width, (cv.clientHeight * size.scale) / cv.height) || 1);
    const w = Math.max(1, Math.round(cv.width * k)), h = Math.max(1, Math.round(cv.height * k));
    spare = spare || document.createElement('canvas');
    spare.width = w;
    spare.height = h;
    const g = spare.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(cv, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    let solid = true;
    for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) { solid = false; break; }
    return spare.toDataURL(solid ? 'image/jpeg' : 'image/png', 0.92);
  };
  const trim = () => {
    hollows = new WeakSet();
    const body = document.body;
    if (!body) return () => {};
    const all = body.querySelectorAll('*');
    // Kept whole: what holds a layer pinned to the window, or one placed
    // outside it.
    const keep = new Set();
    shadows = [];
    for (const el of [document.documentElement, body, ...all]) {
      if (el.shadowRoot) shadows.push(el.shadowRoot);
      const cs = getComputedStyle(el);
      const fw = parseFloat(cs.fontWeight);
      for (const f of cs.fontFamily.split(',')) {
        const name = f.trim().replace(/["']/g, '').toLowerCase();
        if (!weights.has(name)) weights.set(name, new Set());
        weights.get(name).add(fw);
      }
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      const stop = cs.position === 'absolute' ? el.offsetParent : null;
      for (let a = el.parentElement; a && a !== stop && a !== body; a = a.parentElement) keep.add(a);
    }
    const undo = [];
    for (const cv of document.querySelectorAll('canvas')) {
      Object.defineProperty(cv, 'toDataURL', { configurable: true, value: () => canvasCopy(cv) });
      undo.push(() => delete cv.toDataURL);
    }
    const off = pane ? pane.scrollTop : top().scrollTop;
    if (off < innerHeight || (counted === null ? (counted = countsWith()) : counted)) return () => undo.forEach((u) => u());
    const line = (pane ? pane.getBoundingClientRect().top : 0) - innerHeight;
    const px = (v) => parseFloat(v) || 0;
    const empties = (el, r) => {
      if (keep.has(el) || r.width < 1 || r.height < 1 || /^(CANVAS|VIDEO|IMG|IFRAME)$/.test(el.tagName)) return false;
      const s = getComputedStyle(el);
      if (s.position === 'fixed' || s.position === 'sticky' || s.float !== 'none' || !/^(block|flow-root|flex|grid|list-item)$/.test(s.display)) return false;
      const own = (s.display !== 'block' && s.display !== 'list-item') || s.position === 'absolute' || /^(hidden|auto|scroll)$/.test(s.overflowY) || /^(hidden|auto|scroll)$/.test(s.overflowX) || /paint|layout|strict|content/.test(s.contain || '');
      if (!own && !(px(s.paddingTop) + px(s.borderTopWidth) > 0 && px(s.paddingBottom) + px(s.borderBottomWidth) > 0)) return false;
      if (s.overflowY === 'visible' && el.scrollHeight > el.clientHeight + 1 && r.top + el.clientTop + el.scrollHeight > line) return false;
      if (el.querySelector(DEFS)) return false;
      const bb = s.boxSizing === 'border-box';
      const w = px(s.width) + (bb ? 0 : px(s.paddingLeft) + px(s.paddingRight) + px(s.borderLeftWidth) + px(s.borderRightWidth));
      const h = px(s.height) + (bb ? 0 : px(s.paddingTop) + px(s.paddingBottom) + px(s.borderTopWidth) + px(s.borderBottomWidth));
      el.setAttribute('data-fil-empty', w + ' ' + h);
      hollows.add(el);
      undo.push(() => el.removeAttribute('data-fil-empty'));
      return true;
    };
    // (Not a grid's items, sized by what's in them, nor what flows in
    // columns, or in a box that isn't one.)
    const walk = (el) => {
      const ps = getComputedStyle(el);
      const can = !/grid|contents|^inline$/.test(ps.display) && ps.columnCount === 'auto' && ps.columnWidth === 'auto';
      for (const c of el.children) {
        if (!(c instanceof HTMLElement)) continue;
        const r = c.getBoundingClientRect();
        if (r.bottom > line) { if (r.top < line) walk(c); continue; }
        if (!can || !empties(c, r)) walk(c);
      }
    };
    walk(body);
    return () => undo.forEach((u) => u());
  };
  // The properties a page's frame copies of each element: modern-
  // screenshot reads all the browser has (570 in Chrome) for every one,
  // which is most of a frame's time, though a page sets few. Those its
  // style sheets (their rules and keyframes), its inline styles and its
  // scripts' animations set are read, with what lays out and draws every
  // page; one whose style sheets can't all be read is read whole, as
  // before. Found again when its style sheets change; never fewer.
  const CORE = 'display position top right bottom left float clear z-index box-sizing width height min-width min-height max-width max-height margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left overflow-x overflow-y visibility opacity transform color background-color font-family font-size font-weight font-style line-height text-align white-space color-scheme direction writing-mode';
  let named = null, sheetsAt = '';
  const from = (rules, into) => {
    for (const r of rules) {
      if (r.style && !(r.constructor && r.constructor.name === 'CSSFontFaceRule')) for (let i = 0; i < r.style.length; i++) { const p = r.style.item(i); if (!p.startsWith('--')) into.add(p); }
      if (r.cssRules) from(r.cssRules, into);
      if (r.styleSheet) from(r.styleSheet.cssRules, into);
    }
  };
  const props = () => {
    const sheets = [...document.styleSheets, ...(document.adoptedStyleSheets || [])];
    // (And those of the shadow roots in it, and theirs.)
    for (let k = 0; k < shadows.length && k < 400; k++) {
      const r = shadows[k];
      sheets.push(...r.styleSheets, ...(r.adoptedStyleSheets || []));
      for (const el of r.querySelectorAll('*')) if (el.shadowRoot && !shadows.includes(el.shadowRoot)) shadows.push(el.shadowRoot);
    }
    let at = String(sheets.length);
    try { for (const sh of sheets) at += ',' + sh.cssRules.length; } catch (e) { return null; }
    if (at !== sheetsAt || !named) {
      const into = new Set(named || CORE.split(' '));
      try { for (const sh of sheets) from(sh.cssRules, into); } catch (e) { return null; }
      named = into;
      sheetsAt = at;
    }
    let more = false;
    for (const el of [document, ...shadows].flatMap((r) => [...r.querySelectorAll('[style]')])) for (let i = 0; i < el.style.length; i++) { const p = el.style.item(i); if (!p.startsWith('--') && !named.has(p)) { named.add(p); more = true; } }
    for (const a of document.getAnimations()) {
      let frames = [];
      try { frames = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : []; } catch (e) {}
      for (const f of frames) for (const k in f) if (!/^(offset|computedOffset|easing|composite)$/.test(k)) { const p = k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()); if (!p.startsWith('--') && !named.has(p)) { named.add(p); more = true; } }
    }
    if (more || !named.list) named.list = [...named];
    return named.list;
  };
  // A page's fonts, as each frame needs them: modern-screenshot copies
  // every face of each font a page uses into every frame, each weight its
  // own copy of the same file, and each subset whatever's on the page (a
  // Google font, a megabyte a frame, more for the drawing to read than all
  // the rest). Each frame keeps the faces with a character on it (or
  // typed in it), a file's weights in one face where the weights the page
  // asks for allow (oneWeight), each read once.
  const rangesOf = ${rangesOf.toString()};
  const holdsAny = ${holdsAny.toString()};
  const weightsOf = ${weightsOf.toString()};
  const oneWeight = ${oneWeight.toString()};
  const read = new Map();
  const faceOf = (text) => {
    if (read.has(text)) return read.get(text);
    let f = null;
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      const rule = sheet.cssRules[0];
      if (sheet.cssRules.length === 1 && rule && rule.constructor.name === 'CSSFontFaceRule') {
        const st = rule.style;
        let key = '';
        for (let i = 0; i < st.length; i++) { const p = st.item(i); if (p !== 'font-weight') key += p + ':' + st.getPropertyValue(p) + ';'; }
        f = { text, rule, key, family: st.getPropertyValue('font-family').trim().replace(/["']/g, '').toLowerCase(), weight: weightsOf(st.getPropertyValue('font-weight')), ranges: rangesOf(st.getPropertyValue('unicode-range')), merged: new Map() };
      }
    } catch (e) {}
    read.set(text, f);
    return f;
  };
  const faces = (svg) => {
    const st = svg.querySelector('style');
    if (!st || !ctx) return;
    const groups = new Map();
    for (const n of [...st.childNodes]) {
      if (n.nodeType !== 3 || !n.data.trimStart().startsWith('@font-face')) continue;
      const f = faceOf(n.data);
      if (!f) continue;
      n.remove();
      const chars = ctx.fontFamilies.get(f.family);
      if (chars && !holdsAny(f.ranges, chars) && !holdsAny(f.ranges, typed)) continue;
      if (!groups.has(f.key)) groups.set(f.key, []);
      groups.get(f.key).push(f);
    }
    for (const list of groups.values()) {
      const one = weights.has(list[0].family) && list.every((f) => f.weight) ? oneWeight(list.map((f) => f.weight), weights.get(list[0].family)) : null;
      if (!one) { for (const f of list) st.appendChild(document.createTextNode(f.text)); continue; }
      const k = one[0] + ' ' + one[1];
      if (!list[0].merged.has(k)) {
        list[0].rule.style.setProperty('font-weight', k);
        list[0].merged.set(k, list[0].rule.cssText + '\\n');
      }
      st.appendChild(document.createTextNode(list[0].merged.get(k)));
    }
  };
  const scrolling = {
    features: { restoreScrollPosition: true },
    // What's well below the window isn't copied (it can't move what's
    // above it), nor what's in an empty box (trim), so a long page draws
    // about as fast anywhere.
    filter: (node) => {
      if (hollows.has(node.parentNode)) return false;
      if (node.nodeType !== 1 || !scrolled) return true;
      const r = node.getBoundingClientRect();
      return !(r.height > 0 && r.top > innerHeight * 1.5);
    },
    onCreateForeignObjectSvg: (svg) => faces(svg),
    onCloneEachNode: (c) => {
      if (c.nodeType !== 1) return;
      const empty = c.getAttribute('data-fil-empty');
      if (empty) {
        const [w, h] = empty.split(' ');
        const set = (p, v) => c.style.setProperty(p, v, 'important');
        set('box-sizing', 'border-box'); set('width', w + 'px'); set('height', h + 'px'); set('min-width', '0'); set('min-height', '0'); set('max-width', 'none'); set('max-height', 'none'); set('flex', 'none');
        c.removeAttribute('data-fil-empty');
      }
      // (What's typed in a field, for its font: faces.)
      if (c.tagName === 'INPUT' || c.tagName === 'TEXTAREA') for (const ch of (c.getAttribute('value') || '') + (c.getAttribute('placeholder') || '')) typed.add(ch);
      const at = c.getAttribute('data-fil-at');
      if (at) {
        const [k, a, b] = at.split(' ');
        const set = (p, v) => c.style.setProperty(p, v, 'important');
        if (k === 'm') { set('margin-top', a + 'px'); set('margin-left', b + 'px'); }
        else { set('position', 'relative'); set('top', a + 'px'); set('left', b + 'px'); set('bottom', 'auto'); set('right', 'auto'); }
        c.removeAttribute('data-fil-at');
      }
      // (Between pixels: the rest of the way, as the scroll is whole ones.)
      if (fraction && c.tagName === 'BODY') { const m = new DOMMatrix(c.style.transform || 'none'); m.f -= fraction; c.style.transform = m.toString(); }
    },
  };
  // Where its sections start ([{ i, y }], i its place among the page's
  // blocks, the same in any layout of it, for a phone's video to stop
  // where a desktop's does), and what's pinned over its top (a sticky bar).
  const sectionsOf = () => {
    const box = pane ? pane.getBoundingClientRect() : { top: 0 };
    const off = pane ? pane.scrollTop : top().scrollTop;
    const seen = new Set(), out = [];
    let i = -1;
    for (const el of document.querySelectorAll('section, header, footer, article, main > *, body > *, [id]')) {
      if (seen.has(el)) continue;
      seen.add(el);
      i++;
      if (out.length >= 300) break;
      const r = el.getBoundingClientRect();
      if (r.height < 80 || r.width < innerWidth * 0.5) continue;
      const pos = getComputedStyle(el).position;
      if (pos === 'fixed' || pos === 'sticky') continue;
      out.push({ i, y: Math.round(r.top - box.top + off) });
    }
    return out;
  };
  // What a video can push in on as it arrives ([{ k, x, y, w, h }] from
  // the page's top): its headings (h) and its cards (c: a box with a
  // ground, an edge or a shadow of its own, one of a row of its size).
  const marksOf = () => {
    const box = pane ? pane.getBoundingClientRect() : { top: 0, left: 0 };
    const off = pane ? pane.scrollTop : top().scrollTop;
    const vw = innerWidth, vh = innerHeight, out = [], cards = new Set();
    const put = (el, k, r) => out.push({ k, x: Math.round(r.left - box.left), y: Math.round(r.top - box.top + off), w: Math.round(r.width), h: Math.round(r.height) });
    const shown = (cs) => cs.visibility !== 'hidden' && cs.position !== 'fixed' && cs.position !== 'sticky';
    for (const el of document.querySelectorAll('h1, h2, h3')) {
      if (out.length >= 120) break;
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 12 || !shown(getComputedStyle(el))) continue;
      put(el, 'h', r);
    }
    for (const el of document.querySelectorAll('body *')) {
      if (out.length >= 240) break;
      const r = el.getBoundingClientRect();
      if (r.width < vw * 0.14 || r.width > vw * 0.62 || r.height < 80 || r.height > vh * 0.8) continue;
      let inCard = false;
      for (let p = el.parentElement; p && !inCard; p = p.parentElement) inCard = cards.has(p);
      if (inCard) continue;
      const cs = getComputedStyle(el);
      const ground = !/rgba\\(0, 0, 0, 0\\)|transparent/.test(cs.backgroundColor);
      const edge = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none';
      const shade = cs.boxShadow !== 'none';
      if (!(shade || edge || (ground && parseFloat(cs.borderTopLeftRadius) >= 4)) || !shown(cs)) continue;
      const row = [...(el.parentElement ? el.parentElement.children : [])].some((s) => { if (s === el) return false; const q = s.getBoundingClientRect(); return Math.abs(q.width - r.width) < r.width * 0.15 && Math.abs(q.top - r.top) < 40; });
      if (!row) continue;
      cards.add(el);
      put(el, 'c', r);
    }
    return out;
  };
  // Its links to its site's other pages ([{ href, x, y, w, h, pinned }],
  // where they show from the page's top; pinned: in a bar that stays).
  const linksOf = () => {
    const box = pane ? pane.getBoundingClientRect() : { top: 0, left: 0 };
    const off = pane ? pane.scrollTop : top().scrollTop;
    const out = [];
    for (const a of document.querySelectorAll('a[href]')) {
      if (out.length >= 150) break;
      const href = a.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || /^[a-z][a-z0-9+.-]*:|^\\/\\//i.test(href)) continue;
      const r = a.getBoundingClientRect();
      if (r.width < 6 || r.height < 6) continue;
      let pinned = false;
      for (let p = a; p && p !== document.body && !pinned; p = p.parentElement) pinned = /fixed|sticky/.test(getComputedStyle(p).position);
      out.push({ href, x: Math.round(r.left - box.left), y: Math.round(r.top - box.top + (pinned ? 0 : off)), w: Math.round(r.width), h: Math.round(r.height), pinned });
    }
    return out;
  };
  const underOf = () => {
    let most = 0;
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
      const r = el.getBoundingClientRect();
      if (r.top > 2 || r.height <= 0 || r.height > innerHeight * 0.3 || r.width < innerWidth * 0.5) continue;
      most = Math.max(most, r.bottom);
    }
    return Math.round(most);
  };
  // A pointer, as someone recording it moves one (motionExport.js): in
  // each pause it goes to something to click in view (a button first),
  // hovers it (its :hover and :active rules copied onto marks, as a page's
  // script can't make them hold) and, with clicks, clicks it (never
  // leaving the page). Seeded, so each drawing of it is the same.
  let cur = null, hoverables = [];
  const CLICKABLE = 'button, [role=button], [role=tab], summary, input[type=submit], input[type=button], [aria-expanded]';
  const TARGETS = 'a[href], ' + CLICKABLE + ', [data-fil-hover], [onclick]';
  let rs = 0x51a7c0de;
  const rnd = () => { rs = (rs + 0x6d2b79f5) | 0; let x = Math.imul(rs ^ (rs >>> 15), 1 | rs); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const hoverSheet = () => {
    const css = [], bases = new Set();
    const swap = (sel) => sel.replace(/:hover/g, '[data-fil-rec-hover]').replace(/:active/g, '[data-fil-rec-active]');
    const walk = (rules, wrap) => {
      for (const r of rules) {
        if (r.selectorText) {
          if (!/:hover|:active/.test(r.selectorText)) continue;
          css.push(wrap(swap(r.selectorText) + '{' + r.style.cssText + '}'));
          for (const part of r.selectorText.split(',')) {
            const at = part.indexOf(':hover');
            const base = at > 0 ? part.slice(0, at).trim() : '';
            if (base && !/[\\s>+~]$/.test(base)) bases.add(base);
          }
        } else if (r.cssRules) {
          const cond = r.conditionText || (r.media && r.media.mediaText) || '';
          // (A mouse's own: (hover: hover) and (pointer: fine) hold.)
          const head = r.type === 4 && /hover|pointer/.test(cond) ? null : r.cssText.slice(0, r.cssText.indexOf('{'));
          walk(r.cssRules, (x) => wrap(head ? head + '{' + x + '}' : x));
        }
      }
    };
    for (const sh of document.styleSheets) { try { walk(sh.cssRules, (x) => x); } catch (e) {} }
    const st = document.createElement('style');
    st.setAttribute('data-fil-scene', '');
    st.textContent = css.join('\\n');
    (document.head || document.documentElement).appendChild(st);
    hoverables = [...bases].slice(0, 60);
  };
  const fire = (el, type) => {
    const P = /^pointer/.test(type) && window.PointerEvent ? PointerEvent : MouseEvent;
    try { el.dispatchEvent(new P(type, { bubbles: !/enter|leave/.test(type), cancelable: true, composed: true, view: window, clientX: cur.pos.x, clientY: cur.pos.y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: /down/.test(type) ? 1 : 0 })); } catch (e) {}
  };
  const unhover = () => {
    const el = cur.hovered;
    if (!el) return;
    cur.hovered = null;
    for (const n of document.querySelectorAll('[data-fil-rec-hover], [data-fil-rec-active]')) { n.removeAttribute('data-fil-rec-hover'); n.removeAttribute('data-fil-rec-active'); }
    for (const t of ['pointerout', 'pointerleave', 'mouseout', 'mouseleave']) fire(el, t);
  };
  const hover = (el) => {
    unhover();
    cur.hovered = el;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) n.setAttribute('data-fil-rec-hover', '');
    for (const t of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove']) fire(el, t);
  };
  // (In \`area\` of the window, { x, y, w, h }, when a push-in shows only that.)
  const pick = (area) => {
    const vw = innerWidth, vh = innerHeight;
    const A = area || { x: 0, y: 0, w: vw, h: vh };
    const list = new Set(document.querySelectorAll(TARGETS));
    for (const sel of hoverables) { try { for (const el of document.querySelectorAll(sel)) list.add(el); } catch (e) {} }
    let best = null, score = -Infinity;
    for (const el of list) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 14 || r.width > vw * 0.9 || r.height > vh * 0.7) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx < A.x + A.w * 0.06 || cx > A.x + A.w * 0.94 || cy < A.y + A.h * 0.14 || cy > A.y + A.h * 0.86) continue;
      const hit = document.elementFromPoint(cx, cy);
      if (!hit || (hit !== el && !el.contains(hit))) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.3) continue;
      const button = el.matches(CLICKABLE) || (el.matches('a[href]') && r.height < 90 && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(cs.backgroundColor));
      const s = (button ? 3 : 1) + (el.matches('[data-fil-hover]') ? 1 : 0) - Math.abs(cy - (A.y + A.h * 0.5)) / vh - (cur.used.has(el) ? 3 : 0) + rnd() * 0.6;
      if (s > score) { score = s; best = el; }
    }
    return best;
  };
  // A link to the next page of a tour (\`hrefs\`) in view: its bar's at the
  // top first, as someone goes to the nav.
  const linkTo = (hrefs) => {
    const vw = innerWidth, vh = innerHeight;
    let best = null, score = -Infinity;
    for (const a of document.querySelectorAll('a[href]')) {
      if (!hrefs.includes(a.getAttribute('href'))) continue;
      const r = a.getBoundingClientRect();
      if (r.width < 6 || r.height < 6) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx < 4 || cx > vw - 4 || cy < 4 || cy > vh - 4) continue;
      const hit = document.elementFromPoint(cx, cy);
      if (!hit || (hit !== a && !a.contains(hit))) continue;
      const s = (cy < vh * 0.2 ? 2 : 0) - cy / vh;
      if (s > score) { score = s; best = a; }
    }
    return best;
  };
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  // Where plan \`p\` has the pointer at \`t\`: going to its target, in an arc.
  const along = (p, t) => {
    if (t <= p.t0) return { x: p.from.x, y: p.from.y };
    if (t >= p.arrive) return { x: p.to.x, y: p.to.y };
    const u = ease((t - p.t0) / (p.arrive - p.t0));
    const dx = p.to.x - p.from.x, dy = p.to.y - p.from.y;
    const arc = Math.sin(Math.PI * u) * 0.08;
    return { x: p.from.x + dx * u - dy * arc, y: p.from.y + dy * u + dx * arc };
  };
  // Where the pointer is as pause \`k\` ends: where the last plan with a
  // target up to it left it (cut short where the pause was), else where it
  // started.
  const endOf = (k) => {
    for (let j = Math.min(k, cur.still.length - 1); j >= 0; j--) { const p = cur.plans[j]; if (p && p.target) return along(p, cur.still[j][1]); }
    return { x: cur.from.x, y: cur.from.y };
  };
  // Pause \`k\`'s plan, made with the clock at its start: what it goes to
  // (the last pause of a page in a tour: its link to the next page,
  // clicked, its going there held back as the next page is drawn), from
  // where the pause before left it, when it arrives and when it clicks.
  const planOf = (k) => {
    const [a, b] = cur.still[k];
    const go = cur.go && k === cur.still.length - 1;
    const el = go ? linkTo(cur.go) : b - a >= 0.9 ? pick(cur.views[k]) : null;
    if (!el) return { target: null };
    cur.used.add(el);
    const r = el.getBoundingClientRect();
    const to = { x: r.left + r.width * (0.42 + rnd() * 0.16), y: r.top + r.height * (0.5 + rnd() * 0.12) };
    const from = endOf(k - 1);
    const t0 = a + Math.min(0.25, (b - a) * 0.15);
    const arrive = t0 + Math.max(0.45, Math.min(0.95, 0.3 + Math.hypot(to.x - from.x, to.y - from.y) / 1600));
    const safe = el.matches(CLICKABLE) && !(el.form && (el.getAttribute('type') || 'submit') === 'submit');
    return { target: el, from, to, t0, arrive, click: go ? (b - arrive > 0.3 ? arrive + 0.22 : null) : cur.clicks && safe && b - arrive > 0.8 ? arrive + 0.3 : null };
  };
  // Where the pointer is at \`t\`, from the plans alone: in a pause, its
  // plan's; between them, where the last left it; going round (a loop's
  // end), back to where it started as the page goes up.
  const posAt = (t) => {
    const k = cur.still.findIndex(([a, b]) => t >= a && t < b);
    const p = k >= 0 ? cur.plans[k] : null;
    if (p && p.target) return along(p, t);
    let last = -1;
    for (let j = 0; j < cur.still.length; j++) if (cur.still[j][0] <= t) last = j;
    const rest = endOf(last);
    if (k >= 0 || !cur.home || t < cur.home[0]) return rest;
    const u = ease(Math.min(1, (t - cur.home[0]) / Math.max(0.01, cur.home[1] - cur.home[0])));
    return { x: rest.x + (cur.start.x - rest.x) * u, y: rest.y + (cur.start.y - rest.y) * u };
  };
  // What the pointer does up to \`t\`, each at its own moment, the clock
  // moved there first (it only goes forward): a pause's plan made as it
  // starts, its target hovered as it arrives, pressed and let go, and left
  // as the pause ends. So the pointer doesn't depend on which frames are
  // asked for, and what it sets off starts at the same moment each time.
  const moments = async (t) => {
    while (cur.queue.length && cur.queue[0].at <= t) {
      const m = cur.queue.shift();
      window.__filScene.step(m.at * 1000);
      cur.pos = posAt(m.at);
      if (m.kind === 'plan') {
        await window.__filScene.settled();
        const p = (cur.plans[m.k] = planOf(m.k));
        if (!p.target) continue;
        const b = cur.still[m.k][1];
        if (p.arrive < b) cur.queue.push({ at: p.arrive, kind: 'hover', k: m.k });
        if (p.click != null) cur.queue.push({ at: p.click, kind: 'down', k: m.k }, { at: p.click + 0.12, kind: 'up', k: m.k });
        cur.queue.push({ at: b, kind: 'leave', k: m.k });
        cur.queue.sort((x, y) => x.at - y.at);
        continue;
      }
      const el = cur.plans[m.k].target;
      if (m.kind === 'hover') { cur.pos = { ...cur.plans[m.k].to }; hover(el); }
      else if (m.kind === 'down') { el.setAttribute('data-fil-rec-active', ''); fire(el, 'pointerdown'); fire(el, 'mousedown'); }
      else if (m.kind === 'up') { el.removeAttribute('data-fil-rec-active'); fire(el, 'pointerup'); fire(el, 'mouseup'); fire(el, 'click'); }
      else unhover();
      // (What it set off, started now.)
      window.__filScene.hold();
    }
  };
  // Where the pointer is at \`t\`: { x, y, shape, press, ring }.
  const cursorAt = (t) => {
    if (!cur) return null;
    cur.pos = posAt(t);
    const k = cur.still.findIndex(([a, b]) => t >= a && t < b);
    const p = k >= 0 ? cur.plans[k] : null;
    let press = 0, ring = null;
    if (p && p.target && p.click != null) {
      if (t >= p.click && t < p.click + 0.12) press = 1;
      if (t >= p.click) ring = t - p.click;
    }
    const hit = document.elementFromPoint(cur.pos.x, cur.pos.y);
    const shape = hit && getComputedStyle(hit).cursor === 'pointer' ? 'pointer' : 'arrow';
    return { x: Math.round(cur.pos.x * 100) / 100, y: Math.round(cur.pos.y * 100) / 100, shape, press, ring };
  };
  // A page recorded as it's scrolled: started, given its pointer, and
  // moved to each moment.
  window.__filPage = {
    // Loaded as a scene starts (its fonts, pictures and videos in, at its
    // start), its pictures further down loaded now, not as they come into
    // view, a moment for what it builds once loaded (a React app); then
    // scrolled as a browser scrolls it (a hidden overflow would stop its
    // sticky layers sticking), with no scroll bar, at once (not smoothly)
    // and to anywhere (no snapping). What it is: { height (how far it
    // scrolls), sections, under, ground, title, whole }.
    async start(d) {
      if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
      if (d.media) window.__filScene.ownMedia(d.media);
      for (const img of document.images) if (img.loading === 'lazy') img.loading = 'eager';
      if (d.settle) await wait(Math.min(5000, d.settle));
      const fonts = document.fonts ? await Promise.race([document.fonts.ready.then(() => true), wait(8000).then(() => false)]) : true;
      dispatchEvent(new Event('resize'));
      await wait(30);
      const seen = await pictures();
      await videos();
      window.__filScene.step(0);
      await window.__filScene.settled();
      const root = document.documentElement;
      const css = document.createElement('style');
      css.setAttribute('data-fil-scene', '');
      css.textContent = 'html{scrollbar-width:none!important;scroll-behavior:auto!important}html::-webkit-scrollbar{display:none!important}html,body{scroll-snap-type:none!important}';
      (document.head || root).appendChild(css);
      pane = paneOf();
      if (pane) { pane.style.setProperty('scroll-behavior', 'auto', 'important'); pane.style.setProperty('scroll-snap-type', 'none', 'important'); pane.style.setProperty('scrollbar-width', 'none', 'important'); }
      scrolled = true;
      window.__filScene.follow();
      return { height: farthest(), sections: sectionsOf(), under: underOf(), marks: marksOf(), links: linksOf(), ground: ground() || '#ffffff', title: (document.title || '').trim().slice(0, 120), whole: fonts && seen };
    },
    // Its pointer: \`still\` ([[from, to]] seconds the page doesn't move),
    // \`clicks\` whether it clicks too. Nothing it clicks leaves the page.
    // \`from\`: where it starts (where it clicked on the page before, in a
    // tour); \`go\`: the hrefs its last pause clicks, to the next page;
    // \`views\`: the part of the window each pause shows (a push-in), by
    // pause; \`home\`: [from, to] seconds it goes back to where it started.
    cursor(d) {
      const start = { x: innerWidth * 0.64, y: innerHeight * 0.6 };
      const from = d.from ? { x: d.from.x, y: d.from.y } : { ...start };
      const still = d.still || [];
      cur = { still, clicks: !!d.clicks, from, pos: { ...from }, start, go: Array.isArray(d.go) && d.go.length ? d.go : null, views: d.views || [], home: d.home || null, plans: [], used: new Set(), hovered: null, queue: still.map(([a], k) => ({ at: a, kind: 'plan', k })).sort((x, y) => x.at - y.at) };
      hoverSheet();
      document.addEventListener('click', (e) => { const a = e.target && e.target.closest && e.target.closest('a[href]'); if (a) e.preventDefault(); }, true);
      document.addEventListener('submit', (e) => e.preventDefault(), true);
    },
    // At \`t\` seconds, scrolled to \`y\`: the pointer then (null without one).
    async at(t, y) {
      if (typeof y === 'number') await scrollTo_(y);
      if (cur) await moments(t);
      window.__filScene.step(t * 1000);
      const pointer = cursorAt(t);
      // (What the pointer started, held to the clock too.)
      if (cur) window.__filScene.hold();
      await window.__filScene.settled();
      return pointer;
    },
  };
  addEventListener('message', async (e) => {
    const d = e.data;
    if (!d || d.fil !== 'scene') return;
    try {
      if (d.op === 'start' && d.scroll) {
        const info = await window.__filPage.start(d);
        if (d.measure) return say({ id: d.id, op: 'ready', ...info });
        size = { w: d.w, h: d.h, scale: d.scale || 1 };
        // On its own ground (white, as a browser shows a page with none).
        ctx = await modernScreenshot.createContext(document.documentElement, { width: d.w, height: d.h, scale: size.scale, backgroundColor: d.alpha ? null : info.ground, timeout: 8000, ...(d.props ? { includeStyleProperties: d.props } : {}), ...scrolling });
        if (!ctx.sandbox || !ctx.sandbox.contentWindow) ctx.sandbox = { contentWindow: null, remove() {} };
        say({ id: d.id, op: 'ready', dur: 0, ...info });
      } else if (d.op === 'cursor') {
        window.__filPage.cursor(d);
        say({ id: d.id, op: 'cursor' });
      } else if (d.op === 'start') {
        if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
        if (d.media) window.__filScene.ownMedia(d.media);
        // (Fonts or pictures given up on: drawn without them, and said,
        // so the drawing isn't kept.)
        const fonts = document.fonts ? await Promise.race([document.fonts.ready.then(() => true), wait(8000).then(() => false)]) : true;
        // Laid out again in its fonts: a scene that measures on resize
        // measures them, not the fallback it loaded with.
        dispatchEvent(new Event('resize'));
        await wait(30);
        const seen = await pictures();
        await videos();
        window.__filScene.step(0);
        await window.__filScene.settled();
        const root = document.documentElement;
        root.style.setProperty('overflow', 'hidden', 'important');
        size = { w: d.w, h: d.h, scale: d.scale || 1 };
        // See-through (alpha): what it doesn't paint stays clear; else on
        // its own ground, or black.
        ctx = await modernScreenshot.createContext(root, { width: d.w, height: d.h, scale: size.scale, backgroundColor: d.alpha ? null : ground() || '#000000', timeout: 8000, ...(d.props ? { includeStyleProperties: d.props } : {}) });
        // Its frame for telling default styles apart can't be made in this
        // sandbox: they're given ('defaults', from sceneRender.js).
        if (!ctx.sandbox || !ctx.sandbox.contentWindow) ctx.sandbox = { contentWindow: null, remove() {} };
        const meta = document.querySelector('meta[name="fil:duration"]');
        say({ id: d.id, op: 'ready', dur: meta ? parseFloat(meta.content) || 0 : 0, whole: fonts && seen });
      } else if (d.op === 'keys') {
        // Each kind of element in it, and its ::before and ::after, named as
        // modern-screenshot names their default styles (sceneRender.js
        // defaultsFor works them out, where a frame of its own can be made).
        const out = {};
        for (const el of document.querySelectorAll('*')) {
          const tag = el.nodeName.toLowerCase();
          const svg = typeof el.className == 'object' && tag !== 'svg';
          const attrs = svg ? ['stroke', 'fill'].map((g) => [g, el.getAttribute(g)]).filter((a) => a[1] !== null) : [];
          for (const pseudo of [null, '::before', '::after']) {
            const key = [svg && 'svg', tag, attrs.map((g, i) => g + '=' + i).join(','), pseudo].filter(Boolean).join(':');
            if (!out[key]) out[key] = { tag, svg, attrs, pseudo };
          }
        }
        say({ id: d.id, op: 'keys', keys: out });
      } else if (d.op === 'defaults') {
        // Given them, each frame writes only the styles that aren't a
        // browser's own (without, every one of each element's), the same
        // picture in about half the time.
        for (const k in d.defaults) ctx.defaultComputedStyles.set(k, new Map(d.defaults[k]));
        say({ id: d.id, op: 'defaults' });
      } else if (d.op === 'frame') {
        // A page being scrolled: there at this moment, its pointer moved.
        let pointer = null;
        if (scrolled) pointer = await window.__filPage.at(d.t, d.y);
        else window.__filScene.step(d.t * 1000);
        await window.__filScene.settled();
        const undo = axes();
        const back = smil();
        const unfit = fitted();
        const unpin = scrolled ? pinned() : () => {};
        const untrim = scrolled ? trim() : () => {};
        if (scrolled) ctx.includeStyleProperties = props() || undefined;
        let canvas;
        try {
          canvas = await modernScreenshot.domToCanvas(ctx);
        } finally {
          unfit();
          back();
          undo();
          unpin();
          untrim();
        }
        const bmp = await createImageBitmap(canvas);
        say({ id: d.id, op: 'frame', t: d.t, bmp, ...(pointer ? { pointer } : {}), ...(d.words ? { words: words() } : {}) }, [bmp]);
      }
    } catch (err) {
      say({ id: d.id, op: 'error', error: String((err && err.message) || err) });
    }
  });
  say({ op: 'loaded' });
})();</script>`;
}

// Hosts whose stylesheets can be read across origins (they answer CORS):
// fonts and libraries a scene may load. Read with crossorigin, their
// @font-face rules can be drawn; without it, a fallback font is.
const CORS_CSS =
  /^https:\/\/(fonts\.googleapis\.com|fonts\.bunny\.net|api\.fontshare\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com)\//i;
/** `html` with its stylesheets from those hosts read with crossorigin. */
export function withCorsFonts(html) {
  return String(html).replace(/<link\b[^>]*>/gi, (tag) => {
    const href = /\shref=["']([^"']+)["']/i.exec(tag)?.[1];
    if (
      !href ||
      !CORS_CSS.test(href) ||
      /\scrossorigin\b/i.test(tag) ||
      !/rel=["']?stylesheet/i.test(tag)
    )
      return tag;
    return tag.replace(/^<link\b/i, '<link crossorigin="anonymous"');
  });
}

/** `html` with the scene's script `script` first: in its head, else after
    its doctype, else before it; its font stylesheets readable. */
export function withSceneRuntime(html, script) {
  html = withCorsFonts(html);
  if (/<head[^>]*>/i.test(html))
    return html.replace(/<head[^>]*>/i, (m) => m + script);
  if (/^\s*<!doctype[^>]*>/i.test(html))
    return html.replace(/^\s*<!doctype[^>]*>/i, (m) => m + script);
  return script + html;
}
