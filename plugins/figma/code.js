/* Fil for Figma: a page copied from Fil (Design › Export › Copy for Figma)
   as Figma layers. Its window (ui.html) takes the paste, reads the page's
   pictures and sends both here; this builds the page as one frame the
   page's size: boxes as frames (fills, pictures, gradients, borders,
   corners, shadows, blurs), rows and columns as auto layout where Fil
   measured them to sit exactly so, text with its fonts and styled runs,
   pictures as image fills, drawings as vectors. What Fil sends is the page
   as the browser drew it (src/backend/design/pageLayers.js), so it reads
   the same however the page was written. Its design system comes too: its
   variables, its text styles, and its components, each a main beside the
   page with the page's instances of it.

   Written for Figma's plugin sandbox, so in plain JavaScript. */

var FALLBACK = { family: 'Inter', style: 'Regular' };

/* ---------- reading CSS ---------- */
function num(v) {
  var n = parseFloat(v);
  return isFinite(n) ? n : 0;
}
// rgb()/rgba() (Fil sends every colour so) as Figma's { r, g, b } and an alpha.
function colour(c) {
  var m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)/.exec(String(c || ''));
  if (!m) return null;
  var a = m[4] == null ? 1 : m[5] ? +m[4] / 100 : +m[4];
  return { color: { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255 }, a: a };
}
function solid(c) {
  var x = colour(c);
  if (!x || x.a <= 0.001) return null;
  return { type: 'SOLID', color: x.color, opacity: Math.round(x.a * 1000) / 1000 };
}
// Splits a CSS list on its top-level commas (not those inside rgb()).
function splitTop(s, sep) {
  var out = [],
    depth = 0,
    cur = '';
  sep = sep || ',';
  for (var i = 0; i < s.length; i++) {
    var ch = s[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === sep && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
var SIDE_ANGLE = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270, 'to top right': 45, 'to right top': 45, 'to bottom right': 135, 'to right bottom': 135, 'to bottom left': 225, 'to left bottom': 225, 'to top left': 315, 'to left top': 315 };
// A gradient's stops: [{ position, color }], positions spread where unset.
function stopsOf(parts) {
  var stops = parts.map(function (p) {
    var m = /^(rgba?\([^)]*\))\s*([\d.]+%)?/.exec(p);
    if (!m) return null;
    var x = colour(m[1]);
    return { color: { r: x.color.r, g: x.color.g, b: x.color.b, a: x.a }, position: m[2] ? num(m[2]) / 100 : null };
  });
  stops = stops.filter(Boolean);
  if (stops.length < 2) return null;
  if (stops[0].position == null) stops[0].position = 0;
  if (stops[stops.length - 1].position == null) stops[stops.length - 1].position = 1;
  for (var i = 1; i < stops.length - 1; i++)
    if (stops[i].position == null) {
      var j = i;
      while (stops[j].position == null) j++;
      var from = stops[i - 1].position,
        to = stops[j].position;
      for (var k = i; k < j; k++) stops[k].position = from + ((to - from) * (k - i + 1)) / (j - i + 1);
    }
  return stops.map(function (s) {
    return { position: Math.max(0, Math.min(1, s.position)), color: s.color };
  });
}
/** A CSS gradient as a Figma paint, for a box `w` × `h`; null when it
    isn't one Figma draws. */
function gradient(css, w, h) {
  var m = /^(repeating-)?(linear|radial)-gradient\((.*)\)$/.exec(css.trim());
  if (!m || m[1]) return null;
  var parts = splitTop(m[3]);
  if (m[2] === 'radial') {
    if (!/^rgba?\(/.test(parts[0])) parts.shift();
    var rs = stopsOf(parts);
    return rs && { type: 'GRADIENT_RADIAL', gradientStops: rs, gradientTransform: [[1, 0, 0], [0, 1, 0]] };
  }
  var angle = 180;
  if (/^-?[\d.]+(deg|turn|rad)$/.test(parts[0])) {
    var a = parts.shift();
    angle = /turn$/.test(a) ? num(a) * 360 : /rad$/.test(a) ? (num(a) * 180) / Math.PI : num(a);
  } else if (/^to /.test(parts[0])) angle = SIDE_ANGLE[parts.shift()] || 180;
  var stops = stopsOf(parts);
  if (!stops) return null;
  // Along the angle across the box, as CSS draws it (its line as long as
  // the box's corners reach), in the box's own 0–1 space.
  var rad = (angle * Math.PI) / 180,
    dx = Math.sin(rad),
    dy = -Math.cos(rad);
  var len = Math.abs(w * dx) + Math.abs(h * dy) || 1;
  var ax = (w * dx) / len,
    by = (h * dy) / len;
  return {
    type: 'GRADIENT_LINEAR',
    gradientStops: stops,
    gradientTransform: [
      [ax, by, 0.5 - 0.5 * (ax + by)],
      [-by, ax, 0.5 - 0.5 * (ax - by)],
    ],
  };
}
// box-shadow, as Figma's drop and inner shadows.
function shadows(css) {
  if (!css || css === 'none') return [];
  return splitTop(css)
    .map(function (one) {
      var inset = /\binset\b/.test(one);
      var cm = /rgba?\([^)]*\)/.exec(one);
      var c = colour(cm ? cm[0] : 'rgba(0, 0, 0, 0.25)');
      var lens = (one.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px|\b0\b/g) || []).map(num);
      if (!c || c.a <= 0.001) return null;
      return {
        type: inset ? 'INNER_SHADOW' : 'DROP_SHADOW',
        color: { r: c.color.r, g: c.color.g, b: c.color.b, a: c.a },
        offset: { x: lens[0] || 0, y: lens[1] || 0 },
        radius: Math.max(0, lens[2] || 0),
        spread: lens[3] || 0,
        visible: true,
        blendMode: 'NORMAL',
      };
    })
    .filter(Boolean);
}
function blurOf(css) {
  var m = /blur\(\s*([\d.]+)px\s*\)/.exec(css || '');
  return m ? num(m[1]) : 0;
}
var BLEND = { multiply: 'MULTIPLY', screen: 'SCREEN', overlay: 'OVERLAY', darken: 'DARKEN', lighten: 'LIGHTEN', 'color-dodge': 'COLOR_DODGE', 'color-burn': 'COLOR_BURN', 'hard-light': 'HARD_LIGHT', 'soft-light': 'SOFT_LIGHT', difference: 'DIFFERENCE', exclusion: 'EXCLUSION', hue: 'HUE', saturation: 'SATURATION', color: 'COLOR', luminosity: 'LUMINOSITY' };

/* ---------- fonts ---------- */
var WEIGHTS = [
  [/thin|hairline/, 100],
  [/extra ?light|ultra ?light/, 200],
  [/semi ?bold|demi ?bold/, 600],
  [/extra ?bold|ultra ?bold/, 800],
  [/light/, 300],
  [/medium/, 500],
  [/bold/, 700],
  [/black|heavy/, 900],
];
function styleWeight(style) {
  var s = String(style).toLowerCase();
  for (var i = 0; i < WEIGHTS.length; i++) if (WEIGHTS[i][0].test(s)) return WEIGHTS[i][1];
  return 400;
}
var GENERIC = { 'sans-serif': 'Inter', 'system-ui': 'Inter', '-apple-system': 'Inter', blinkmacsystemfont: 'Inter', 'ui-sans-serif': 'Inter', serif: 'Source Serif 4', 'ui-serif': 'Source Serif 4', monospace: 'Roboto Mono', 'ui-monospace': 'Roboto Mono', cursive: 'Inter', fantasy: 'Inter' };
// The axes of a variable font, by what Figma says; null for a static one, or in
// a Figma from before them.
var AXES = {};
function axesOf(family) {
  if (AXES[family] !== undefined) return AXES[family];
  var axes = null;
  try {
    if (typeof figma !== 'undefined' && figma.getFontFamilyVariationAxes) axes = figma.getFontFamilyVariationAxes(family);
  } catch (e) {
    axes = null;
  }
  return (AXES[family] = axes || null);
}
// One font in Figma with every weight in it (Fraunces): the weight asked for,
// which no named style of it may be.
function atWeight(font, weight) {
  if (styleWeight(font.style) === weight) return font;
  var axes = axesOf(font.family);
  if (!axes || axes.indexOf('wght') < 0) return font;
  return { family: font.family, style: font.style, variationSettings: { wght: weight } };
}
// Anything Figma won't take of a variable font's settings: its nearest style.
function setFont(target, font) {
  try {
    target.fontName = font;
  } catch (e) {
    if (!font.variationSettings) throw e;
    target.fontName = { family: font.family, style: font.style };
  }
}
/** The Figma font nearest `family` (a CSS font-family list), `weight` and
    `italic`, among `fonts` (family, lower case → its styles). */
function fontFor(fonts, family, weight, italic) {
  var names = splitTop(String(family || '')).map(function (f) {
    return f.replace(/^['"]|['"]$/g, '').trim();
  });
  names.push('Inter');
  for (var i = 0; i < names.length; i++) {
    var name = GENERIC[names[i].toLowerCase()] || names[i];
    var styles = fonts[name.toLowerCase()];
    if (!styles || !styles.length) continue;
    var best = null,
      score = Infinity;
    for (var j = 0; j < styles.length; j++) {
      var st = styles[j].style;
      var sc = Math.abs(styleWeight(st) - weight) + (/italic|oblique/i.test(st) !== italic ? 1000 : 0) + (/condensed|expanded|narrow|wide|display|text|caption/i.test(st) ? 50 : 0);
      if (sc < score) {
        score = sc;
        best = styles[j];
      }
    }
    if (best) return atWeight({ family: best.family, style: best.style }, weight);
  }
  return FALLBACK;
}
function fontOf(fonts, css) {
  return fontFor(fonts, css['font-family'], num(css['font-weight']) || 400, /italic|oblique/.test(css['font-style'] || ''));
}

/* ---------- building ---------- */
function looksDrawn(s) {
  if (solid(s['background-color'])) return true;
  if (s['background-image'] && s['background-image'] !== 'none') return true;
  if (shadows(s['box-shadow']).length) return true;
  return ['top', 'right', 'bottom', 'left'].some(function (d) {
    return num(s['border-' + d + '-width']) > 0 && !/none|hidden/.test(s['border-' + d + '-style'] || 'none');
  });
}
// A corner, at most half the box's shorter side, as CSS draws a pill.
function radius(v, w, h) {
  if (!v) return 0;
  var r = /%$/.test(v) ? (num(v) / 100) * Math.min(w, h) : num(v);
  return Math.min(r, Math.min(w, h) / 2);
}

function Builder(images, fonts, onLayer) {
  this.images = images || {};
  this.fonts = fonts;
  this.onLayer = onLayer || function () {};
  this.hashes = {};
  this.made = 0;
  this.missing = 0;
  // A component's instances, those inside another first.
  this.comps = [];
}
Builder.prototype.image = function (src) {
  if (!src) return null;
  if (this.hashes[src] !== undefined) return this.hashes[src];
  var bytes = this.images[src];
  var hash = null;
  if (bytes)
    try {
      hash = figma.createImage(bytes).hash;
    } catch (e) {
      hash = null;
    }
  if (!hash) this.missing++;
  this.hashes[src] = hash;
  return hash;
};
// A box's fills, from the back: its colour, then its pictures and
// gradients (CSS lists the top one first).
Builder.prototype.fills = function (n, s) {
  var out = [];
  var c = solid(s['background-color']);
  if (c) out.push(c);
  var layers = s['background-image'] && s['background-image'] !== 'none' ? splitTop(s['background-image']).reverse() : [];
  for (var i = 0; i < layers.length; i++) {
    var l = layers[i];
    var u = /^url\(\s*(['"]?)(.*?)\1\s*\)$/.exec(l);
    if (u) {
      var hash = this.image(u[2]);
      if (hash) out.push({ type: 'IMAGE', imageHash: hash, scaleMode: /contain/.test(s['background-size'] || '') ? 'FIT' : 'FILL' });
    } else {
      var g = gradient(l, n.w, n.h);
      if (g) out.push(g);
    }
  }
  return out;
};
// Borders, corners, shadows, blurs, see-through and blending.
Builder.prototype.look = function (node, n, s) {
  var sides = ['top', 'right', 'bottom', 'left'];
  var widths = sides.map(function (d) {
    return /none|hidden/.test(s['border-' + d + '-style'] || 'none') ? 0 : num(s['border-' + d + '-width']);
  });
  var first = widths.findIndex(function (w) {
    return w > 0;
  });
  if (first >= 0 && 'strokes' in node) {
    var paint = solid(s['border-' + sides[first] + '-color']);
    if (paint) {
      node.strokes = [paint];
      node.strokeAlign = 'INSIDE';
      if (
        widths.every(function (w) {
          return w === widths[0];
        })
      )
        node.strokeWeight = widths[0];
      else if ('strokeTopWeight' in node) {
        node.strokeTopWeight = widths[0];
        node.strokeRightWeight = widths[1];
        node.strokeBottomWeight = widths[2];
        node.strokeLeftWeight = widths[3];
      } else node.strokeWeight = Math.max.apply(null, widths);
      var style = s['border-' + sides[first] + '-style'];
      if (style === 'dashed') node.dashPattern = [widths[first] * 3, widths[first] * 2];
      else if (style === 'dotted') node.dashPattern = [widths[first], widths[first]];
    }
  }
  if ('topLeftRadius' in node) {
    node.topLeftRadius = radius(s['border-top-left-radius'], n.w, n.h);
    node.topRightRadius = radius(s['border-top-right-radius'], n.w, n.h);
    node.bottomRightRadius = radius(s['border-bottom-right-radius'], n.w, n.h);
    node.bottomLeftRadius = radius(s['border-bottom-left-radius'], n.w, n.h);
  }
  var effects = shadows(s['box-shadow']);
  var blur = blurOf(s.filter);
  if (blur) effects.push({ type: 'LAYER_BLUR', radius: blur, visible: true });
  var back = blurOf(s['backdrop-filter']);
  if (back) effects.push({ type: 'BACKGROUND_BLUR', radius: back, visible: true });
  if (effects.length) node.effects = effects;
  if (s.opacity != null && s.opacity !== '' && num(s.opacity) < 1) node.opacity = num(s.opacity);
  if (BLEND[s['mix-blend-mode']]) node.blendMode = BLEND[s['mix-blend-mode']];
};
// A child at its place in its parent: a box by its box, text by where its
// words were put (on the page).
Builder.prototype.place = function (node, n, parent) {
  if (n.k === 'text') {
    node.x = node.x - parent.x;
    node.y = node.y - parent.y;
  } else {
    node.x = n.x - parent.x;
    node.y = n.y - parent.y;
  }
};
Builder.prototype.frame = function (n) {
  var f = figma.createFrame();
  f.name = n.name || 'Frame';
  f.resize(Math.max(n.w, 0.01), Math.max(n.h, 0.01));
  var s = n.s || {};
  f.fills = this.fills(n, s);
  f.clipsContent = /hidden|clip/.test(s.overflow || '');
  this.look(f, n, s);
  var st = n.stack;
  if (st) {
    f.layoutMode = st.dir === 'row' ? 'HORIZONTAL' : 'VERTICAL';
    f.primaryAxisSizingMode = 'FIXED';
    f.counterAxisSizingMode = 'FIXED';
    f.itemSpacing = st.main === 'SPACE_BETWEEN' ? 0 : st.gap;
    f.paddingTop = st.pad[0];
    f.paddingRight = st.pad[1];
    f.paddingBottom = st.pad[2];
    f.paddingLeft = st.pad[3];
    f.primaryAxisAlignItems = st.main;
    f.counterAxisAlignItems = st.cross;
    f.resize(Math.max(n.w, 0.01), Math.max(n.h, 0.01));
  }
  var kids = n.kids || [];
  for (var i = 0; i < kids.length; i++) {
    var c = this.layer(kids[i], !!st);
    if (!c) continue;
    f.appendChild(c);
    if (st) {
      if (st.stretch && st.stretch[i]) c.layoutAlign = 'STRETCH';
    } else this.place(c, kids[i], n);
  }
  return f;
};
Builder.prototype.text = function (n) {
  var s = n.s || {};
  var t = figma.createText();
  setFont(t, fontOf(this.fonts, s));
  t.characters = n.t;
  t.fontSize = Math.max(1, num(s['font-size']) || 16);
  t.lineHeight = !s['line-height'] || s['line-height'] === 'normal' ? { unit: 'AUTO' } : { unit: 'PIXELS', value: num(s['line-height']) };
  t.letterSpacing = { unit: 'PIXELS', value: s['letter-spacing'] === 'normal' ? 0 : num(s['letter-spacing']) };
  // Words painted by a gradient behind them (background-clip: text).
  var fill = solid(s.color);
  if (s['-webkit-text-fill-color'] === 'rgba(0, 0, 0, 0)' && /gradient/.test(s['background-image'] || '')) {
    var g = gradient(splitTop(s['background-image'])[0], n.w, n.h);
    if (g) fill = g;
  } else if (s['-webkit-text-fill-color'] && solid(s['-webkit-text-fill-color'])) fill = solid(s['-webkit-text-fill-color']);
  t.fills = fill ? [fill] : [];
  var align = s['text-align'] || 'left';
  t.textAlignHorizontal = /center/.test(align) ? 'CENTER' : /right|end/.test(align) ? 'RIGHT' : /justify/.test(align) ? 'JUSTIFIED' : 'LEFT';
  var tt = s['text-transform'] || 'none';
  if (tt === 'uppercase') t.textCase = 'UPPER';
  else if (tt === 'lowercase') t.textCase = 'LOWER';
  else if (tt === 'capitalize') t.textCase = 'TITLE';
  var deco = s['text-decoration-line'] || '';
  if (/underline/.test(deco)) t.textDecoration = 'UNDERLINE';
  else if (/line-through/.test(deco)) t.textDecoration = 'STRIKETHROUGH';
  // Its styled parts: bold, italic, colours, links.
  if (n.runs) {
    var at = 0;
    for (var i = 0; i < n.runs.length; i++) {
      var r = n.runs[i],
        end = at + r.t.length;
      if (end > at) {
        var rs = r.s || {};
        if (rs['font-family'] || rs['font-weight'] || rs['font-style']) {
          var part = fontFor(this.fonts, rs['font-family'] || s['font-family'], num(rs['font-weight'] || s['font-weight']) || 400, /italic|oblique/.test(rs['font-style'] || s['font-style'] || ''));
          try {
            t.setRangeFontName(at, end, part);
          } catch (e) {
            t.setRangeFontName(at, end, { family: part.family, style: part.style });
          }
        }
        if (rs['font-size']) t.setRangeFontSize(at, end, Math.max(1, num(rs['font-size'])));
        if (rs.color && solid(rs.color)) t.setRangeFills(at, end, [solid(rs.color)]);
        if (rs['text-decoration-line']) t.setRangeTextDecoration(at, end, /underline/.test(rs['text-decoration-line']) ? 'UNDERLINE' : /line-through/.test(rs['text-decoration-line']) ? 'STRIKETHROUGH' : 'NONE');
        if (rs['letter-spacing']) t.setRangeLetterSpacing(at, end, { unit: 'PIXELS', value: rs['letter-spacing'] === 'normal' ? 0 : num(rs['letter-spacing']) });
        if (r.href && /^https?:/.test(r.href)) t.setRangeHyperlink(at, end, { type: 'URL', value: r.href });
      }
      at = end;
    }
  }
  return t;
};
// Text in its box: where the browser put its words, at its size, placed
// on the page (its parent takes its own place off). A box with a look of
// its own (a button), padding, or a box wider than its words in a row or a
// column (so auto layout keeps its size) is a frame holding the words.
Builder.prototype.words = function (n, inStack) {
  var s = n.s || {};
  var pad = n.pad || [0, 0, 0, 0];
  var content = { x: n.x + pad[3], y: n.y + pad[0], w: Math.max(1, n.w - pad[1] - pad[3]), h: Math.max(1, n.h - pad[0] - pad[2]) };
  var t = this.text(n);
  t.name = n.name || n.t.slice(0, 40);
  var tb = n.tb || content;
  if (n.field) {
    // A field's words, down its middle (a text area's from the top).
    t.resize(content.w, content.h);
    t.textAutoResize = 'NONE';
    t.textAlignVertical = n.one ? 'CENTER' : 'TOP';
    t.x = content.x;
    t.y = content.y;
  } else if (n.one) {
    // One line: as wide as its words, where the browser drew them.
    t.textAutoResize = 'WIDTH_AND_HEIGHT';
    var k = t.textAlignHorizontal === 'CENTER' ? 0.5 : t.textAlignHorizontal === 'RIGHT' ? 1 : 0;
    t.x = tb.x + (tb.w - t.width) * k;
    t.y = tb.y + (tb.h - t.height) / 2;
  } else if (tb.h < content.h - 2) {
    // Fewer lines than its box is tall: placed in it as the browser did.
    t.resize(content.w, content.h);
    t.textAutoResize = 'NONE';
    var mid = tb.y + tb.h / 2 - (content.y + content.h / 2);
    t.textAlignVertical = Math.abs(mid) < 2 ? 'CENTER' : tb.y + tb.h > content.y + content.h - 2 ? 'BOTTOM' : 'TOP';
    t.x = content.x;
    t.y = content.y;
  } else {
    t.resize(content.w, Math.max(1, content.h));
    t.textAutoResize = 'HEIGHT';
    t.x = content.x;
    t.y = content.y;
  }
  var padded = pad.some(function (p) {
    return p > 0.5;
  });
  // (Wider, that is: a line's box is taller than its words' on purpose.)
  var roomy = inStack && n.one && n.w - tb.w > 2;
  if (!looksDrawn(s) && !n.field && !padded && !roomy) {
    this.look(t, n, { opacity: s.opacity, 'mix-blend-mode': s['mix-blend-mode'], filter: s.filter });
    return t;
  }
  var f = figma.createFrame();
  f.name = n.name || 'Text';
  f.resize(Math.max(n.w, 0.01), Math.max(n.h, 0.01));
  f.fills = this.fills(n, s);
  f.clipsContent = /hidden|clip/.test(s.overflow || '');
  this.look(f, n, s);
  f.appendChild(t);
  t.x = t.x - n.x;
  t.y = t.y - n.y;
  f.x = n.x;
  f.y = n.y;
  return f;
};
Builder.prototype.layer = function (n, inStack) {
  this.made++;
  this.onLayer(this.made);
  var node;
  try {
    if (n.k === 'frame') node = this.frame(n);
    else if (n.k === 'text') node = this.words(n, inStack);
    else if (n.k === 'image') node = this.picture(n);
    else if (n.k === 'svg') node = this.drawing(n);
  } catch (err) {
    node = null;
  }
  if (node && n.comp && node.type === 'FRAME') this.comps.push({ node: node, key: n.comp, name: n.name });
  return node || null;
};
Builder.prototype.picture = function (n) {
  var r = figma.createRectangle();
  r.name = n.name || 'Picture';
  r.resize(Math.max(n.w, 0.01), Math.max(n.h, 0.01));
  var s = n.s || {};
  var hash = this.image(n.src);
  r.fills = hash ? [{ type: 'IMAGE', imageHash: hash, scaleMode: /contain|scale-down/.test(n.fit || '') ? 'FIT' : 'FILL' }] : [{ type: 'SOLID', color: { r: 0.87, g: 0.87, b: 0.87 } }];
  if (!hash) r.name = (n.name || 'Picture') + ' (couldn’t be read)';
  this.look(r, n, s);
  return r;
};
Builder.prototype.drawing = function (n) {
  var v;
  try {
    v = figma.createNodeFromSvg(n.svg);
  } catch (err) {
    v = figma.createRectangle();
    v.fills = [];
  }
  v.name = n.name || 'Drawing';
  if (Math.abs(v.width - n.w) > 0.5 || Math.abs(v.height - n.h) > 0.5) v.resize(Math.max(n.w, 0.01), Math.max(n.h, 0.01));
  var s = n.s || {};
  if (s.opacity != null && s.opacity !== '' && num(s.opacity) < 1) v.opacity = num(s.opacity);
  return v;
};

/** The fonts a page uses: every family, weight and style its text asks
    for, as Figma fonts to load. */
function fontsUsed(page, fonts) {
  var seen = {},
    out = [];
  // (A weight of a variable font needs the whole family loaded.)
  var add = function (f) {
    var load = f.variationSettings ? { family: f.family } : f;
    var k = load.family + '|' + (load.style || '');
    if (!seen[k]) {
      seen[k] = true;
      out.push(load);
    }
  };
  add(FALLBACK);
  (page.textStyles || []).forEach(function (one) {
    add(fontOf(fonts, one.s || {}));
  });
  (function walk(n) {
    if (n.k === 'text') {
      var s = n.s || {};
      add(fontOf(fonts, s));
      (n.runs || []).forEach(function (r) {
        var rs = r.s || {};
        if (rs['font-family'] || rs['font-weight'] || rs['font-style']) add(fontFor(fonts, rs['font-family'] || s['font-family'], num(rs['font-weight'] || s['font-weight']) || 400, /italic|oblique/.test(rs['font-style'] || s['font-style'] || '')));
      });
    }
    (n.kids || []).forEach(walk);
  })(page.root);
  return out;
}

/** Builds `page` (pageLayers') on the current page, its pictures' bytes
    in `images` (address → bytes). Says how far it's got (`progress(n,
    total)`). The page's frame, selected and in view. */
/* ---------- the system: variables ---------- */
function hexColour(v) {
  var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v || '').trim());
  if (!m) return colour(v);
  var h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  return { color: { r: parseInt(h.slice(0, 2), 16) / 255, g: parseInt(h.slice(2, 4), 16) / 255, b: parseInt(h.slice(4, 6), 16) / 255 }, a: 1 };
}
var colourKey = function (c) {
  return [c.r, c.g, c.b]
    .map(function (x) {
      return Math.round(x * 255);
    })
    .join(',');
};
// The page's variables as a collection of Figma's: colours and sizes, by
// their names, with slashes for groups. Nothing here stops the page coming in.
function makeVariables(page) {
  var made = { colours: {}, count: 0 };
  var tokens = page.tokens || [];
  if (!tokens.length || !figma.variables || !figma.variables.createVariableCollection) return made;
  var coll = figma.variables.createVariableCollection('Fil: ' + (page.title || 'page'));
  var mode = coll.modes && coll.modes[0] ? coll.modes[0].modeId : coll.defaultModeId;
  tokens.forEach(function (t) {
    var name = String(t.name || '').replace(/^--/, '').replace(/-/g, '/');
    if (!name) return;
    try {
      if (t.type === 'color') {
        var c = hexColour(t.value);
        if (!c) return;
        var cv = figma.variables.createVariable(name, coll, 'COLOR');
        cv.setValueForMode(mode, { r: c.color.r, g: c.color.g, b: c.color.b, a: c.a });
        if (!made.colours[colourKey(c.color)]) made.colours[colourKey(c.color)] = cv;
        made.count++;
      } else if (t.type === 'dimension' && /^-?[\d.]+px$/.test(String(t.value).trim())) {
        var nv = figma.variables.createVariable(name, coll, 'FLOAT');
        nv.setValueForMode(mode, parseFloat(t.value));
        made.count++;
      }
    } catch (e) {
      /* a name Figma won't take: the rest still come */
    }
  });
  return made;
}
// A solid fill whose colour is a variable's is bound to it.
function bindFills(node, made) {
  if (!figma.variables.setBoundVariableForPaint) return;
  (function walk(n) {
    if (Array.isArray(n.fills)) {
      var changed = false;
      var fills = n.fills.map(function (p) {
        var v = p && p.type === 'SOLID' && made.colours[colourKey(p.color)];
        if (!v) return p;
        changed = true;
        return figma.variables.setBoundVariableForPaint(p, 'color', v);
      });
      if (changed)
        try {
          n.fills = fills;
        } catch (e) {
          /* mixed text fills stay as they are */
        }
    }
    (n.children || []).forEach(walk);
  })(node);
}

/* ---------- the system: text styles ---------- */
var two = function (n) {
  return Math.round(n * 100) / 100;
};
function lineOf(s) {
  return !s['line-height'] || s['line-height'] === 'normal' ? { unit: 'AUTO' } : { unit: 'PIXELS', value: num(s['line-height']) };
}
function spacingOf(s) {
  return { unit: 'PIXELS', value: s['letter-spacing'] === 'normal' ? 0 : num(s['letter-spacing']) };
}
// What makes two pieces of text the same style. (A variable font reads back with
// every axis it has, and its style's name can follow its weight, so it's by weight.)
function fontKey(font) {
  if (!axesOf(font.family)) return font.family + '/' + font.style;
  var set = font.variationSettings && font.variationSettings.wght;
  return [font.family, set != null ? Math.round(set) : styleWeight(font.style), /italic|oblique/i.test(font.style || '')].join('/');
}
function styleKey(font, size, line, spacing) {
  return [fontKey(font), two(size), line.unit === 'AUTO' ? 'auto' : two(line.value), two(spacing.value)].join('|');
}
// The page's text styles as Figma's ("Fil/Display"), with any there already
// that look the same used again. Nothing here stops the page coming in.
async function makeTextStyles(page, fonts) {
  var made = { byLook: {}, count: 0 };
  var list = page.textStyles || [];
  if (!list.length || !figma.createTextStyle) return made;
  var have = figma.getLocalTextStylesAsync ? await figma.getLocalTextStylesAsync() : [];
  for (var i = 0; i < list.length; i++) {
    var s = list[i].s || {};
    var font = fontOf(fonts, s);
    var size = Math.max(1, num(s['font-size']) || 16);
    var key = styleKey(font, size, lineOf(s), spacingOf(s));
    if (made.byLook[key]) continue;
    var words = String(list[i].name).replace(/-/g, ' ');
    var name = 'Fil/' + words.charAt(0).toUpperCase() + words.slice(1);
    var style = have.filter(function (h) {
      return h.name === name && styleKey(h.fontName, h.fontSize, h.lineHeight, h.letterSpacing) === key;
    })[0];
    try {
      if (!style) {
        style = figma.createTextStyle();
        style.name = name;
        setFont(style, font);
        style.fontSize = size;
        style.lineHeight = lineOf(s);
        style.letterSpacing = spacingOf(s);
      }
      made.byLook[key] = style;
      made.count++;
    } catch (e) {
      /* a style Figma won't take: the rest still come */
    }
  }
  return made;
}
// Text that looks like a style has it. (Text with styled parts doesn't.)
async function bindTextStyles(node, made) {
  var texts = [];
  (function walk(n) {
    if (n.type === 'TEXT') texts.push(n);
    (n.children || []).forEach(walk);
  })(node);
  for (var i = 0; i < texts.length; i++) {
    var t = texts[i];
    if (typeof t.fontName !== 'object' || typeof t.fontSize !== 'number' || typeof t.lineHeight !== 'object' || typeof t.letterSpacing !== 'object') continue;
    var style = made.byLook[styleKey(t.fontName, t.fontSize, t.lineHeight, t.letterSpacing)];
    if (!style) continue;
    try {
      await t.setTextStyleIdAsync(style.id);
    } catch (e) {
      /* it keeps its look */
    }
  }
}

/* ---------- the system: components ---------- */
function sameShape(a, b) {
  if (a.type !== b.type && !(a.type === 'COMPONENT' && b.type === 'FRAME') && !(a.type === 'INSTANCE' && b.type === 'FRAME')) return false;
  var ak = a.children || [],
    bk = b.children || [];
  if (ak.length !== bk.length) return false;
  for (var i = 0; i < ak.length; i++) if (!sameShape(ak[i], bk[i])) return false;
  return true;
}
// An instance's layer as the page drew this one: its words, fills, size and
// place. It throws where the page can't be matched.
function override(to, from, top) {
  if ('characters' in from && to.characters !== from.characters) {
    if (typeof from.fontName !== 'object') throw new Error('Mixed text');
    to.characters = from.characters;
  }
  if ('fontName' in from && typeof from.fontName === 'object' && JSON.stringify(to.fontName) !== JSON.stringify(from.fontName)) to.fontName = from.fontName;
  if ('fontSize' in from && typeof from.fontSize === 'number' && to.fontSize !== from.fontSize) to.fontSize = from.fontSize;
  if (!top && (Math.abs(to.width - from.width) > 0.5 || Math.abs(to.height - from.height) > 0.5)) to.resize(Math.max(from.width, 0.01), Math.max(from.height, 0.01));
  if (typeof from.fills !== 'symbol' && JSON.stringify(to.fills) !== JSON.stringify(from.fills)) to.fills = from.fills;
  if (!top && (Math.abs(to.x - from.x) > 0.5 || Math.abs(to.y - from.y) > 0.5)) {
    to.x = from.x;
    to.y = from.y;
    if (Math.abs(to.x - from.x) > 1 || Math.abs(to.y - from.y) > 1) throw new Error('It can’t move there');
  }
  var kids = from.children || [];
  for (var i = 0; i < kids.length; i++) override(to.children[i], kids[i], false);
}
function named(key) {
  var words = String(key).replace(/[-_]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
// Each component a main beside the page, and what the page drew of it an
// instance: its own words and pictures, in the same place. One that can't look
// the same stays a frame, since the page matters more.
function makeComponents(comps, root) {
  var mains = {},
    count = 0,
    y = 0;
  comps.forEach(function (c) {
    var node = c.node;
    var parent = node.parent;
    if (!parent || !parent.insertChild) return;
    var inst = null;
    try {
      var main = mains[c.key];
      if (!main) {
        var copy = node.clone();
        figma.currentPage.appendChild(copy);
        copy.x = root.x + root.width + 200;
        copy.y = root.y + y;
        main = figma.createComponentFromNode(copy);
        main.name = named(c.key);
        mains[c.key] = main;
        y += main.height + 80;
      }
      if (!sameShape(main, node)) return;
      inst = main.createInstance();
      parent.insertChild(parent.children.indexOf(node), inst);
      inst.resize(Math.max(node.width, 0.01), Math.max(node.height, 0.01));
      inst.x = node.x;
      inst.y = node.y;
      if ('layoutAlign' in node) inst.layoutAlign = node.layoutAlign;
      inst.name = named(c.key);
      override(inst, node, true);
      node.remove();
      count++;
    } catch (e) {
      if (inst) inst.remove();
    }
  });
  return count;
}

async function build(page, images, progress) {
  if (!page || !page.root) throw new Error('That isn’t a page copied from Fil.');
  var list = await figma.listAvailableFontsAsync();
  var fonts = {};
  for (var i = 0; i < list.length; i++) {
    var f = list[i].fontName;
    var k = f.family.toLowerCase();
    (fonts[k] = fonts[k] || []).push(f);
  }
  var used = fontsUsed(page, fonts);
  await Promise.all(
    used.map(function (f) {
      return figma.loadFontAsync(f).catch(function () {});
    }),
  );
  var total = page.layers || 1;
  var b = new Builder(images, fonts, function (n) {
    if (progress && n % 40 === 0) progress(n, total);
  });
  var root = b.frame(page.root);
  root.name = page.title || 'Page';
  root.clipsContent = true;
  var c = figma.viewport.center;
  root.x = Math.round(c.x - page.root.w / 2);
  root.y = Math.round(c.y - Math.min(page.root.h, 900) / 2);
  figma.currentPage.appendChild(root);
  // The page's variables, with the fills that are theirs bound to them.
  try {
    var vars = makeVariables(page);
    if (vars.count) bindFills(root, vars);
  } catch (e) {
    /* the page is in; its variables are extra */
  }
  // Its text styles and components, on what's bound already, so instances
  // have it from their mains.
  var styles = { count: 0 };
  var components = 0;
  try {
    styles = await makeTextStyles(page, fonts);
    if (styles.count) await bindTextStyles(root, styles);
    components = makeComponents(b.comps, root);
  } catch (e) {
    /* the page is in; these are extra */
  }
  figma.currentPage.selection = [root];
  figma.viewport.scrollAndZoomIntoView([root]);
  return { node: root, layers: b.made, missing: b.missing, textStyles: styles.count, components: components };
}

if (typeof figma !== 'undefined' && figma.showUI && typeof __html__ !== 'undefined') {
  figma.showUI(__html__, { width: 340, height: 312, themeColors: true });
  figma.ui.onmessage = function (m) {
    if (!m) return;
    if (m.type === 'close') return figma.closePlugin();
    if (m.type !== 'build') return;
    build(m.page, m.images, function (n, of) {
      figma.ui.postMessage({ type: 'progress', n: n, of: of });
    }).then(
      function (r) {
        figma.ui.postMessage({ type: 'done', name: r.node.name, layers: r.layers, missing: r.missing });
        figma.notify('Added ' + r.node.name + ' from Fil');
      },
      function (err) {
        figma.ui.postMessage({ type: 'error', message: String((err && err.message) || err) });
      },
    );
  };
}

if (typeof module !== 'undefined') module.exports = { build: build, gradient: gradient, shadows: shadows, fontFor: fontFor, colour: colour, splitTop: splitTop };
