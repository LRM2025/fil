import { parseColor, toHex } from './design/cssValues.js';
import { describePalette, planColors, mirrorPalette } from './vectorColors.js';
import { svgViewBox, SVG_MAX } from './svg.js';
import { useSyncExternalStore } from 'react';

const routeKey = 'fil.editRoute';

// Only an explicit API choice enables paid tools in the Mac sidebar.
export function readEditRoute() {
  return localStorage.getItem(routeKey) === 'api' ? 'api' : 'subscription';
}

export function setEditRoute(value) {
  if (value !== 'subscription' && value !== 'api') return;
  localStorage.setItem(routeKey, value);
  window.dispatchEvent(new Event('fil:route'));
}

export function onEditRoute(update) {
  const other = (e) => {
    if (e.key === routeKey || e.key === null) update();
  };
  window.addEventListener('fil:route', update);
  window.addEventListener('storage', other);
  return () => {
    window.removeEventListener('fil:route', update);
    window.removeEventListener('storage', other);
  };
}

export function useEditRoute() {
  const route = useSyncExternalStore(onEditRoute, readEditRoute);
  return [
    !!window.webkit?.messageHandlers?.filChat && route === 'subscription',
    setEditRoute,
  ];
}

const shapes = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'line',
  'text',
  'tspan',
]);
const groups = new Set(['svg', 'g', 'a']);
const languages = () => window.filMacLanguage === 'de';
function unsupported() {
  throw Error(
    languages()
      ? 'Diese SVG hat komplexe Stile. Öffne „Design“, um die Ebenen zu bearbeiten.'
      : 'This SVG uses complex styles. Open Design to edit its layers.',
  );
}

function paint(node, name, fallback) {
  for (let n = node; n; n = n.parentElement) {
    const value = n.style?.getPropertyValue(name) || n.getAttribute(name);
    if (value && value !== 'inherit') return value.trim();
  }
  return fallback;
}

function readColor(value, ctx) {
  if (
    !CSS.supports('color', value) ||
    /var\(|currentColor|inherit|initial|unset/i.test(value)
  )
    unsupported();
  ctx.fillStyle = '#010203';
  ctx.fillStyle = value;
  const normalized = ctx.fillStyle;
  ctx.fillStyle = '#040506';
  ctx.fillStyle = value;
  if (ctx.fillStyle !== normalized) unsupported();
  const color = parseColor(normalized);
  if (!color) unsupported();
  return color;
}

function geometry(node) {
  const n = (key) => {
    const v = node.getAttribute(key) || '0';
    if (!/^[+-]?(?:\d*\.)?\d+(?:e[-+]?\d+)?(?:px)?$/i.test(v)) unsupported();
    return parseFloat(v);
  };
  const path = new Path2D();
  switch (node.localName) {
    case 'path':
      return new Path2D(node.getAttribute('d') || '');
    case 'rect': {
      const rx = n('rx'),
        ry = n('ry');
      path.roundRect(n('x'), n('y'), n('width'), n('height'), {
        x: node.hasAttribute('rx') ? rx : ry,
        y: node.hasAttribute('ry') ? ry : rx,
      });
      break;
    }
    case 'circle':
      path.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2);
      break;
    case 'ellipse':
      path.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, Math.PI * 2);
      break;
    case 'line':
      path.moveTo(n('x1'), n('y1'));
      path.lineTo(n('x2'), n('y2'));
      break;
    case 'polygon':
    case 'polyline':
      for (let i = 0; i < node.points.numberOfItems; i++) {
        const { x, y } = node.points.getItem(i);
        if (i) path.lineTo(x, y);
        else path.moveTo(x, y);
      }
      if (node.localName === 'polygon') path.closePath();
      break;
    default:
      unsupported();
  }
  return path;
}

// Render one opaque hit color per paint operation. Read only the original mask.
// A mark selects the topmost fill or stroke, never every occurrence of its color.
function regionMap(root, entries) {
  const box = svgViewBox(new XMLSerializer().serializeToString(root));
  if (!box || root.querySelector('svg,linearGradient,radialGradient'))
    unsupported();
  const [x, y, w, h] = box;
  const layer = document.createElement('canvas'),
    size = 768;
  layer.width = layer.height = size;
  const ctx = layer.getContext('2d', { willReadFrequently: true });
  ctx.scale(size / w, size / h);
  ctx.translate(-x, -y);
  entries.forEach(({ node, attr }, i) => {
    const chain = [];
    for (let n = node; n; n = n.parentElement) chain.unshift(n);
    ctx.save();
    for (const n of chain) {
      if (
        n.style.transform ||
        n.hasAttribute('clip-path') ||
        n.hasAttribute('mask')
      )
        unsupported();
      const transforms = n.transform?.baseVal;
      for (let k = 0; k < transforms?.numberOfItems; k++) {
        const { a, b, c, d, e, f } = transforms.getItem(k).matrix;
        ctx.transform(a, b, c, d, e, f);
      }
    }
    const path = geometry(node);
    // A check byte prevents most antialiased boundary pixels from looking like other IDs.
    ctx.fillStyle = ctx.strokeStyle =
      'rgb(' +
      [(i + 1) >> 8, (i + 1) & 255, ((i + 1) * 137) & 255].join(',') +
      ')';
    if (attr === 'stroke') {
      const width = paint(node, 'stroke-width', '1');
      if (
        !/^([0-9.]+)(px)?$/.test(width) ||
        paint(node, 'stroke-dasharray', 'none') !== 'none' ||
        paint(node, 'vector-effect', 'none') !== 'none'
      )
        unsupported();
      ctx.lineWidth = parseFloat(width);
      ctx.lineCap = paint(node, 'stroke-linecap', 'butt');
      ctx.lineJoin = paint(node, 'stroke-linejoin', 'miter');
      ctx.stroke(path);
    } else
      ctx.fill(
        path,
        paint(node, 'fill-rule', 'nonzero') === 'evenodd'
          ? 'evenodd'
          : 'nonzero',
      );
    ctx.restore();
  });
  const pixels = ctx.getImageData(0, 0, size, size).data;
  const ids = new Uint16Array(size * size);
  const items = new Map();
  let left = size,
    right = 0,
    top = size,
    bottom = 0;
  for (let i = 0; i < ids.length; i++) {
    const p = i * 4,
      code = pixels[p] * 256 + pixels[p + 1];
    if (
      pixels[p + 3] !== 255 ||
      !code ||
      code > entries.length ||
      ((code * 137) & 255) !== pixels[p + 2]
    )
      continue;
    ids[i] = code;
    const px = i % size,
      py = Math.floor(i / size);
    let r = items.get(code);
    if (!r) {
      r = {
        code,
        color: entries[code - 1].color,
        x: px,
        y: py,
        endX: px,
        endY: py,
        count: 0,
      };
      items.set(code, r);
    }
    r.count++;
    r.x = Math.min(r.x, px);
    r.y = Math.min(r.y, py);
    r.endX = Math.max(r.endX, px);
    r.endY = Math.max(r.endY, py);
    left = Math.min(left, px);
    right = Math.max(right, px);
    top = Math.min(top, py);
    bottom = Math.max(bottom, py);
  }

  function selected(mask) {
    if (!mask?.width || !mask.height) unsupported();
    ctx.resetTransform();
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(mask, 0, 0, size, size);
    const marks = ctx.getImageData(0, 0, size, size).data,
      counts = new Map();
    for (let i = 0; i < ids.length; i++)
      if (ids[i] && marks[4 * i + 3] > 100)
        counts.set(ids[i], (counts.get(ids[i]) || 0) + 1);
    const min = Math.max(2, ...counts.values()) * 0.05;
    return new Set(
      [...counts]
        .filter(([id, n]) => n >= min || n >= items.get(id).count * 0.8)
        .map(([id]) => id),
    );
  }

  function mirror(selected, vertical) {
    return mirrorPalette(
      { ids, items, entries, size, top, bottom, left, right },
      selected,
      vertical,
    );
  }
  function render(selected, outline = false) {
    const out = document.createElement('canvas');
    out.width = out.height = size;
    const c = out.getContext('2d'),
      im = c.createImageData(size, size);
    for (let i = 0; i < ids.length; i++) {
      const code = ids[i];
      if (!code || !selected.has(code)) continue;
      const edge =
        outline &&
        (ids[i - 3] !== code ||
          ids[i + 3] !== code ||
          ids[i - size * 3] !== code ||
          ids[i + size * 3] !== code);
      const p = 4 * i;
      // Alternating contrast keeps the selected edge legible on light
      // backgrounds, dark artwork and shapes of the same original color.
      const tone =
        Math.floor(((i % size) + Math.floor(i / size)) / 8) % 2 ? 250 : 18;
      im.data[p] = edge ? tone : 53;
      im.data[p + 1] = edge ? tone : 158;
      im.data[p + 2] = edge ? tone : 255;
      im.data[p + 3] = outline ? (edge ? 255 : 24) : 255;
    }
    c.putImageData(im, 0, 0);
    return out;
  }

  return {
    size,
    items,
    selected,
    mirror,
    render,
    at(x, y) {
      if (x >= 0 && x < 1 && y >= 0 && y < 1)
        return items.get(
          ids[Math.floor(y * size) * size + Math.floor(x * size)],
        );
    },
  };
}

export function vectorEdit(source, mask, marked) {
  if (source.length > SVG_MAX || /<!DOCTYPE/i.test(source)) unsupported();
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml'),
    root = doc.documentElement;
  if (
    root.localName !== 'svg' ||
    root.namespaceURI !== 'http://www.w3.org/2000/svg' ||
    doc.querySelector('parsererror,style,script,foreignObject')
  )
    unsupported();
  const ctx = document.createElement('canvas').getContext('2d');
  const entries = [],
    stops = new Set();
  function add(node, attr, value) {
    if (value === 'none') return;
    if (/^url\(/.test(value)) {
      const id = value.match(/^url\(["']?#([^"')]+)["']?\)$/)?.[1];
      const gradient = id && doc.getElementById(id);
      if (
        marked ||
        !['linearGradient', 'radialGradient'].includes(gradient?.localName) ||
        !gradient.children.length
      )
        unsupported();
      for (const stop of gradient.children) {
        if (stop.localName !== 'stop') unsupported();
        if (!stops.has(stop)) {
          stops.add(stop);
          add(stop, 'stop-color', paint(stop, 'stop-color', 'black'));
        }
      }
      return;
    }
    const c = readColor(value, ctx);
    if (c.a > 0)
      entries.push({ node, attr, color: '#' + toHex(c), alpha: c.a });
  }
  for (const node of [root, ...root.querySelectorAll('*')]) {
    if (node.closest('defs,title,desc,metadata')) continue;
    if ([...node.attributes].some((a) => /^on/i.test(a.name))) unsupported();
    if (groups.has(node.localName)) {
      if (marked && node !== root && node.localName === 'svg') unsupported();
      continue;
    }
    if (!shapes.has(node.localName)) unsupported();
    if (
      node.closest('[display="none"],[visibility="hidden"]') ||
      paint(node, 'display', '') === 'none' ||
      paint(node, 'visibility', '') === 'hidden' ||
      Number(paint(node, 'opacity', '1')) === 0
    )
      continue;
    for (const attr of ['fill', 'stroke']) {
      if (attr === 'fill' && node.localName === 'line') continue;
      if (
        attr === 'stroke' &&
        parseFloat(paint(node, 'stroke-width', '1')) === 0
      )
        continue;
      if (Number(paint(node, attr + '-opacity', '1')) === 0) continue;
      let value = paint(node, attr, attr === 'fill' ? 'black' : 'none');
      if (value.toLowerCase() === 'currentcolor')
        value = paint(node, 'color', 'black');
      add(node, attr, value);
    }
    if (entries.length > 10000) unsupported();
  }
  let map;
  const regions = () => (map ??= regionMap(root, entries));
  const selected = marked ? regions().selected(mask) : null;
  const mirrors = {};
  if (selected?.size) {
    for (const axis of ['horizontal', 'vertical']) {
      const pairs = regions().mirror(selected, axis === 'vertical');
      if (pairs) mirrors[axis] = pairs;
    }
  }
  const palette = Object.fromEntries(
    entries.flatMap(({ color }, i) =>
      !selected || selected.has(i + 1) ? [[i, color]] : [],
    ),
  );
  if (!Object.keys(palette).length)
    throw Error(
      languages()
        ? 'Markiere eine farbige Fläche.'
        : 'Mark a painted shape first.',
    );
  const colors = describePalette(palette);
  if (Object.values(colors).flat().length > 512) unsupported();
  return {
    palette,
    colors,
    regions,
    mirrorAxes: Object.keys(mirrors),
    finish(plan) {
      let changes;
      if (plan?.mirror !== undefined) {
        if (
          typeof plan.mirror !== 'string' ||
          Object.keys(plan).length !== 1 ||
          !Object.hasOwn(mirrors, plan.mirror)
        )
          throw Error(
            languages()
              ? 'Keine eindeutige Gegenform. Wähle eine Zielfarbe.'
              : 'No clear match on the other side. Choose a target color.',
          );
        changes = Object.fromEntries(
          Object.entries(mirrors[plan.mirror]).filter(
            ([id, v]) => palette[id] !== v,
          ),
        );
        if (!Object.keys(changes).length)
          throw Error(
            languages()
              ? 'Die Farben stimmen bereits überein.'
              : 'These colors already match.',
          );
      } else changes = planColors(palette, plan, languages());
      const pairs = [
        ...new Set(
          Object.entries(changes).map(
            ([id, v]) => palette[id] + ' → ' + v.toUpperCase(),
          ),
        ),
      ].slice(0, 5);
      return {
        text: this.apply(changes),
        count: Object.keys(changes).length,
        pairs,
      };
    },
    apply(changes) {
      const edits = Object.entries(changes);
      if (
        !edits.length ||
        edits.some(
          ([id, v]) =>
            !Object.hasOwn(palette, id) ||
            typeof v !== 'string' ||
            !/^#[0-9a-f]{6}$/i.test(v),
        )
      )
        throw Error('Invalid color change.');
      let n = 0;
      for (const [id, v] of edits) {
        if (palette[id] === v.toUpperCase()) continue;
        const { node, attr, alpha } = entries[id];
        const value =
          alpha === 1
            ? v
            : v +
              Math.round(255 * alpha)
                .toString(16)
                .padStart(2, '0');
        if (node.style.getPropertyValue(attr))
          node.style.setProperty(
            attr,
            value,
            node.style.getPropertyPriority(attr),
          );
        else node.setAttribute(attr, value);
        n++;
      }
      if (!n) throw Error('No colors changed.');
      return new XMLSerializer().serializeToString(root);
    },
  };
}
