/* What runs in an HTML scene's frame to open it as layers (sceneLayers.js):
   at each moment asked for, on the scene's own clock (sceneRuntime.js),
   every element that can be drawn as one of the editor's own layers, as
   it is then: its words and their look, a library picture, a box's fill,
   line, corners and shadow, an SVG line's points or an SVG circle's or
   box's; where it sits on the frame, how it's sized and turned, its
   opacity and blur. What can't be split (a canvas, a video, 3D, a blend,
   a mask, a picture from elsewhere, an element drawn with ::before) is
   named so it stays in the scene. It's written as a function so it can be
   sent into the frame as it is: everything it uses is inside it. */
export function sceneSampler() {
  const real = window.__filReal;
  const say = (m) =>
    parent.postMessage(Object.assign({ fil: 'layers' }, m), '*');
  const wait = (ms) => new Promise((r) => real.st(r, ms));
  const SKIP =
    /^(SCRIPT|STYLE|LINK|META|TITLE|NOSCRIPT|TEMPLATE|HEAD|BR|DEFS|FILTER|LINEARGRADIENT|RADIALGRADIENT|CLIPPATH|MASK|PATTERN|SYMBOL|MARKER|STOP|DESC|ANIMATE|ANIMATETRANSFORM|ANIMATEMOTION|SET)$/;
  const WHOLE = /^(CANVAS|VIDEO|IFRAME|OBJECT|EMBED|AUDIO|FOREIGNOBJECT)$/;
  const SVG_SHAPES = /^(PATH|LINE|POLYLINE|POLYGON|CIRCLE|ELLIPSE|RECT)$/;
  const tag = (el) => el.tagName.toUpperCase();
  const px = (v) => parseFloat(v) || 0;
  const r2 = (n) => Math.round(n * 100) / 100;
  // An element's place among its parent's, from <body> down: "0.3.1".
  const pathOf = (el) => {
    const p = [];
    for (let x = el; x && x !== document.body; x = x.parentElement) {
      if (!x.parentElement) return null;
      p.unshift(Array.prototype.indexOf.call(x.parentElement.children, x));
    }
    return p.join('.');
  };
  // A colour in another space (color(srgb …), as color-mix() gives, or
  // oklch()): as rgba(), as the browser paints it.
  let probe = null;
  const painted = new Map();
  const asRgba = (c) => {
    if (!painted.has(c)) {
      probe ||= new OffscreenCanvas(1, 1).getContext('2d', {
        willReadFrequently: true,
      });
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = 'rgba(0, 0, 0, 0)';
      probe.fillStyle = c;
      probe.fillRect(0, 0, 1, 1);
      const d = probe.getImageData(0, 0, 1, 1).data;
      painted.set(c, `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${d[3] / 255})`);
    }
    return painted.get(c);
  };
  const SPACES = /^(color|oklch|oklab|lch|lab|hsla?|hwb)\(/;
  const colour = (c) => {
    if (SPACES.test(c || '')) c = asRgba(c);
    const m =
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(
        c || '',
      );
    if (!m) return null;
    let a =
      m[4] == null
        ? 1
        : m[4].endsWith('%')
          ? parseFloat(m[4]) / 100
          : parseFloat(m[4]);
    const h = (n) =>
      Math.round(Math.min(255, Math.max(0, +n)))
        .toString(16)
        .padStart(2, '0');
    return {
      hex: '#' + h(m[1]) + h(m[2]) + h(m[3]) + (a < 1 ? h(a * 255) : ''),
      a,
    };
  };
  // A box-shadow's or text-shadow's one shadow: { x, y, b, c, o }; null
  // for none; or why a layer can't have it ('inset', 'shadows': more than
  // one, or one spread out).
  const shadowOf = (s) => {
    if (!s || s === 'none') return null;
    const all = s.split(/,(?![^(]*\))/);
    if (all.some((x) => /inset/.test(x))) return 'inset';
    if (all.length > 1) return 'shadows';
    const c = colour(/rgba?\([^)]*\)/.exec(all[0])?.[0]);
    const n = (
      all[0].replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g) || []
    ).map(px);
    if (!c || n.length < 2) return null;
    if (n[3]) return 'shadows';
    return {
      x: n[0],
      y: n[1],
      b: n[2] || 0,
      c: c.hex.slice(0, 7),
      o: Math.round(c.a * 100),
    };
  };
  // A list split at its commas, not those in brackets.
  const splitTop = (v) => {
    const out = [];
    let depth = 0,
      from = 0;
    for (let i = 0; i < v.length; i++) {
      if (v[i] === '(') depth++;
      else if (v[i] === ')') depth--;
      else if (v[i] === ',' && !depth) {
        out.push(v.slice(from, i).trim());
        from = i + 1;
      }
    }
    out.push(v.slice(from).trim());
    return out;
  };
  // Colours [r, g, b, a] (0–255, a 0–1) a share `t` of the way from `a` to
  // `b`, premultiplied as CSS mixes them; and as #rrggbb(aa).
  const rgbaOf = (c) => {
    const m =
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(
        c || '',
      );
    return m
      ? [
          +m[1],
          +m[2],
          +m[3],
          m[4] == null
            ? 1
            : m[4].endsWith('%')
              ? parseFloat(m[4]) / 100
              : +m[4],
        ]
      : null;
  };
  const mixRgba = (a, b, t) => {
    const al = a[3] + (b[3] - a[3]) * t;
    if (al <= 0) return [0, 0, 0, 0];
    return [0, 1, 2]
      .map((i) => (a[i] * a[3] + (b[i] * b[3] - a[i] * a[3]) * t) / al)
      .concat(al);
  };
  const hexRgba = (v) => {
    const h = (n) =>
      Math.round(Math.min(255, Math.max(0, n)))
        .toString(16)
        .padStart(2, '0');
    return '#' + h(v[0]) + h(v[1]) + h(v[2]) + (v[3] < 1 ? h(v[3] * 255) : '');
  };
  // A gradient's colour stops along a ray `len` pixels long: [[0–1, rgba],
  // …], each where CSS puts it (spread evenly where none's said, never
  // before the one before), or null (a hint, or what it can't read).
  const stopsOf = (list, len) => {
    const out = [];
    for (const t of list) {
      const m = /^(rgba?\([^)]*\))\s*(.*)$/.exec(t);
      const c = m && rgbaOf(m[1]);
      if (!c) return null;
      const ps = m[2] ? m[2].split(/\s+/) : [];
      if (!ps.length) out.push([null, c]);
      for (const p of ps) {
        const v = p.endsWith('%')
          ? parseFloat(p) / 100
          : p.endsWith('px')
            ? parseFloat(p) / (len || 1)
            : NaN;
        if (!Number.isFinite(v)) return null;
        out.push([v, c]);
      }
    }
    if (out.length < 2) return null;
    if (out[0][0] == null) out[0][0] = 0;
    if (out.at(-1)[0] == null) out.at(-1)[0] = 1;
    for (let i = 1; i < out.length; i++) {
      if (out[i][0] == null) {
        let j = i;
        while (out[j][0] == null) j++;
        for (let k = i; k < j; k++)
          out[k][0] =
            out[i - 1][0] +
            ((out[j][0] - out[i - 1][0]) * (k - i + 1)) / (j - i + 1);
      }
      out[i][0] = Math.max(out[i][0], out[i - 1][0]);
    }
    return out;
  };
  // Stops as a shaded shape keeps them, from 0 to 1: its first and last
  // colours (`fill`, `fill2`) and those between (`stops`), mixed where its
  // box cuts a stop off.
  const shadeOf = (st) => {
    const at = (t) => {
      if (t <= st[0][0]) return st[0][1];
      for (let i = 1; i < st.length; i++)
        if (t <= st[i][0])
          return st[i][0] - st[i - 1][0] < 1e-9
            ? st[i][1]
            : mixRgba(
                st[i - 1][1],
                st[i][1],
                (t - st[i - 1][0]) / (st[i][0] - st[i - 1][0]),
              );
      return st.at(-1)[1];
    };
    const mid = st
      .filter(([p]) => p > 0 && p < 1)
      .map(([p, c]) => [Math.round(p * 10000) / 10000, hexRgba(c)]);
    return { fill: hexRgba(at(0)), fill2: hexRgba(at(1)), stops: mid };
  };
  // A box's background image `img` (one or more gradients over its whole
  // box) as shaded shapes from the lowest up: a Gradient (along any angle)
  // or a Glow (from any middle, round or oval), or null.
  const shadesOf = (img, size, w, h) => {
    const layers = splitTop(img);
    const sizes = splitTop(size || 'auto');
    if (
      layers.length > 4 ||
      sizes.some((z) => !/^(auto( auto)?|100% 100%)$/.test(z))
    )
      return null;
    const out = [];
    for (const g of layers.reverse()) {
      const m = /^(linear|radial)-gradient\((.*)\)$/.exec(g.trim());
      if (!m) return null;
      const args = splitTop(m[2]);
      const head = /^rgba?\(/.test(args[0]) ? '' : args.shift();
      if (m[1] === 'linear') {
        let a = 180;
        const side = /^to (.+)$/.exec(head);
        if (side) {
          const k = (Math.atan2(h, w) * 180) / Math.PI;
          const ways = side[1].split(/\s+/).sort().join(' ');
          a = {
            top: 0,
            right: 90,
            bottom: 180,
            left: 270,
            'right top': k,
            'bottom right': 180 - k,
            'bottom left': 180 + k,
            'left top': 360 - k,
          }[ways];
          if (a == null) return null;
        } else if (head) {
          const v = /^(-?[\d.]+)(deg|turn|rad|grad)$/.exec(head);
          if (!v) return null;
          a =
            +v[1] * { deg: 1, turn: 360, rad: 180 / Math.PI, grad: 0.9 }[v[2]];
        }
        const r = (a * Math.PI) / 180;
        const st = stopsOf(
          args,
          Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r)),
        );
        if (!st) return null;
        out.push({
          shape: 'grad',
          ang: Math.round((((a % 360) + 360) % 360) * 100) / 100,
          ...shadeOf(st),
        });
      } else {
        // Its shape and size, then where its middle is.
        const [sz, pos] =
          head.includes(' at ') || head.startsWith('at ')
            ? head.split(/\s*\bat\b\s*/)
            : [head, ''];
        const toks = sz.split(/\s+/).filter(Boolean);
        let circle = toks.includes('circle');
        const lens = toks.filter((t) => /px$|%$/.test(t));
        const word =
          toks.find((t) => /^(closest|farthest)-(side|corner)$/.test(t)) ||
          'farthest-corner';
        if (lens.length === 1 && !toks.includes('ellipse')) circle = true;
        const ps = pos ? pos.split(/\s+/) : ['center', 'center'];
        if (ps.length === 1) ps.push('center');
        if (/^(top|bottom)$/.test(ps[0]) || /^(left|right)$/.test(ps[1]))
          ps.reverse();
        const along = (t, n) =>
          ({ left: 0, top: 0, center: n / 2, right: n, bottom: n })[t] ??
          (t.endsWith('%')
            ? (parseFloat(t) / 100) * n
            : t.endsWith('px')
              ? parseFloat(t)
              : NaN);
        const cx = along(ps[0], w),
          cy = along(ps[1], h);
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
        let rx, ry;
        if (lens.length) {
          rx = lens[0].endsWith('%')
            ? (parseFloat(lens[0]) / 100) * w
            : parseFloat(lens[0]);
          ry = lens[1]
            ? lens[1].endsWith('%')
              ? (parseFloat(lens[1]) / 100) * h
              : parseFloat(lens[1])
            : rx;
        } else {
          const near = word.startsWith('closest');
          const pick = (a, b) => (near ? Math.min(a, b) : Math.max(a, b));
          const sx = pick(cx, w - cx),
            sy = pick(cy, h - cy);
          const r = near ? Math.min(sx, sy) : Math.max(sx, sy);
          if (word.endsWith('side')) [rx, ry] = circle ? [r, r] : [sx, sy];
          else if (circle) rx = ry = Math.hypot(sx, sy);
          else [rx, ry] = [sx * Math.SQRT2, sy * Math.SQRT2];
        }
        if (!(rx > 0.5 && ry > 0.5)) return null;
        const st = stopsOf(args, rx);
        if (!st) return null;
        const r4 = (n) => Math.round(n * 10000) / 10000;
        out.push({
          shape: 'glow',
          gc: [r4(cx / w), r4(cy / h)],
          gr: [r4(rx / w), r4(ry / h)],
          ...shadeOf(st),
        });
      }
    }
    return out;
  };
  // An element's own filter (CSS's): its blur, its opacity, its shadows
  // (drop-shadow), its colour changes in order, or null where there's one
  // it can't read.
  const COLOUR_OPS =
    /^(brightness|contrast|saturate|grayscale|sepia|invert|hue-rotate)$/;
  const filterOf = (f) => {
    const out = { blur: 0, op: 1, shadows: [], ops: [] };
    const re = /([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/g;
    let m,
      read = 0;
    const amount = (v) =>
      v.trim().endsWith('%') ? parseFloat(v) / 100 : parseFloat(v);
    while ((m = re.exec(f))) {
      read += m[0].replace(/\s/g, '').length;
      const [, name, arg] = m;
      if (name === 'blur') out.blur += px(arg);
      else if (name === 'opacity') out.op *= amount(arg);
      else if (name === 'drop-shadow') {
        const c = colour(/rgba?\([^)]*\)/.exec(arg)?.[0]);
        const n = (
          arg.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g) || []
        ).map(px);
        if (!c || n.length < 2) return null;
        out.shadows.push({
          x: n[0],
          y: n[1],
          b: n[2] || 0,
          c: c.hex.slice(0, 7),
          o: Math.round(c.a * 100),
        });
      } else if (COLOUR_OPS.test(name)) {
        const a = /^(-?[\d.]+)(deg|turn|rad)$/.exec(arg.trim());
        out.ops.push([
          name,
          name === 'hue-rotate'
            ? a
              ? +a[1] * { deg: 1, turn: 360, rad: 180 / Math.PI }[a[2]]
              : 0
            : amount(arg),
        ]);
      } else return null;
    }
    return read === f.replace(/\s/g, '').length ? out : null;
  };
  // Colour `hex` (#rrggbb, with its alpha) through colour changes `ops`
  // (filterOf's), as CSS's filter makes it: each one's matrix, kept
  // within 0–1.
  const MIX = (k, a, b, c, d, e, f, g, h, i) => [
    a + k[0],
    b + k[1],
    c + k[2],
    d + k[3],
    e + k[4],
    f + k[5],
    g + k[6],
    h + k[7],
    i + k[8],
  ];
  const matrixOf = (n, v) => {
    if (n === 'saturate')
      return MIX(
        [
          0.787 * v,
          -0.715 * v,
          -0.072 * v,
          -0.213 * v,
          0.285 * v,
          -0.072 * v,
          -0.213 * v,
          -0.715 * v,
          0.928 * v,
        ],
        0.213,
        0.715,
        0.072,
        0.213,
        0.715,
        0.072,
        0.213,
        0.715,
        0.072,
      );
    if (n === 'grayscale') {
      const k = 1 - Math.min(1, v);
      return MIX(
        [
          0.7874 * k,
          -0.7152 * k,
          -0.0722 * k,
          -0.2126 * k,
          0.2848 * k,
          -0.0722 * k,
          -0.2126 * k,
          -0.7152 * k,
          0.9278 * k,
        ],
        0.2126,
        0.7152,
        0.0722,
        0.2126,
        0.7152,
        0.0722,
        0.2126,
        0.7152,
        0.0722,
      );
    }
    if (n === 'sepia') {
      const k = 1 - Math.min(1, v);
      return MIX(
        [
          0.607 * k,
          -0.769 * k,
          -0.189 * k,
          -0.349 * k,
          0.314 * k,
          -0.168 * k,
          -0.272 * k,
          -0.534 * k,
          0.869 * k,
        ],
        0.393,
        0.769,
        0.189,
        0.349,
        0.686,
        0.168,
        0.272,
        0.534,
        0.131,
      );
    }
    const a = (v * Math.PI) / 180,
      cs = Math.cos(a),
      sn = Math.sin(a);
    return [
      0.213 + cs * 0.787 - sn * 0.213,
      0.715 - cs * 0.715 - sn * 0.715,
      0.072 - cs * 0.072 + sn * 0.928,
      0.213 - cs * 0.213 + sn * 0.143,
      0.715 + cs * 0.285 + sn * 0.14,
      0.072 - cs * 0.072 - sn * 0.283,
      0.213 - cs * 0.213 - sn * 0.787,
      0.715 - cs * 0.715 + sn * 0.715,
      0.072 + cs * 0.928 + sn * 0.072,
    ];
  };
  const recolour = (hex, ops) => {
    if (!ops?.length || typeof hex !== 'string' || !/^#[0-9a-f]{6}/i.test(hex))
      return hex;
    let c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    for (const [n, v] of ops) {
      if (n === 'brightness') c = c.map((x) => x * v);
      else if (n === 'contrast') c = c.map((x) => (x - 0.5) * v + 0.5);
      else if (n === 'invert')
        c = c.map((x) => x + Math.min(1, v) * (1 - 2 * x));
      else {
        const M = matrixOf(n, v);
        c = [0, 3, 6].map(
          (r) => M[r] * c[0] + M[r + 1] * c[1] + M[r + 2] * c[2],
        );
      }
      c = c.map((x) => Math.min(1, Math.max(0, x)));
    }
    return (
      '#' +
      c
        .map((x) =>
          Math.round(x * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('') +
      hex.slice(7)
    );
  };
  // What a picture's colour changes are as Fil's effects (effects.js).
  const FX_OF = {
    brightness: ['brightness', (v) => (v - 1) * 100],
    contrast: ['contrast', (v) => (v - 1) * 100],
    saturate: ['saturation', (v) => (v - 1) * 100],
    'hue-rotate': ['hue', (v) => v],
    grayscale: ['mono', (v) => v * 100],
    sepia: ['sepia', (v) => v * 100],
    invert: ['invert', (v) => v * 100],
  };
  // Look `l` as its element's own filter `own` has it: its colours changed
  // (a picture's as effects), its shadows effects (a soft one all round a
  // Glow).
  const dressed = (l, own) => {
    if (!own || (!own.ops.length && !own.shadows.length)) return l;
    const fx = own.shadows.map((x) =>
      x.x || x.y
        ? { t: 'drop_shadow', ...x }
        : { t: 'glow', c: x.c, b: x.b, o: x.o },
    );
    if (l.kind === 'image')
      return {
        ...l,
        fx: [
          ...own.ops.map(([n, v]) => ({
            t: FX_OF[n][0],
            v: Math.round(FX_OF[n][1](v) * 10) / 10,
          })),
          ...fx,
        ],
      };
    const rc = (h) => recolour(h, own.ops);
    const sh = (x) => x && typeof x === 'object' && { ...x, c: rc(x.c) };
    const out = {
      ...l,
      ...(fx.length ? { fx: fx.map((e) => ({ ...e, c: rc(e.c) })) } : {}),
    };
    if (l.fill) out.fill = rc(l.fill);
    if (l.stroke) out.stroke = rc(l.stroke);
    if (l.box) {
      out.box = {
        ...l.box,
        ...(l.box.fill ? { fill: rc(l.box.fill) } : {}),
        ...(l.box.stroke ? { stroke: rc(l.box.stroke) } : {}),
        ...(l.box.shadow ? { shadow: sh(l.box.shadow) } : {}),
      };
      if (l.box.shades)
        out.box.shades = l.box.shades.map((g) => ({
          ...g,
          fill: rc(g.fill),
          fill2: rc(g.fill2),
          stops: g.stops.map(([p, c]) => [p, rc(c)]),
        }));
    }
    if (l.text)
      out.text = {
        ...l.text,
        color: rc(l.text.color),
        ...(l.text.shadow ? { shadow: sh(l.text.shadow) } : {}),
      };
    return out;
  };
  // Where an element is seen from: its opacity, blur and turn and size
  // from it up to the page (2D transforms only), and whether anything up
  // there draws it in a way a layer can't (3D, a blend, a mask, a filter
  // past blur), and the box any parent clips it to.
  const placeOf = (el) => {
    let op = 1,
      blur = 0,
      m = new DOMMatrix(),
      clip = null,
      bad = null,
      own = null,
      three = null,
      inset = null;
    for (
      let x = el;
      x && x.nodeType === 1 && x !== document.documentElement;
      x = x.parentElement
    ) {
      const s = getComputedStyle(x);
      if (s.display === 'none') return null;
      op *= parseFloat(s.opacity);
      if (s.filter && s.filter !== 'none') {
        // (Its own, read whole; one above it, only a blur.)
        const f = filterOf(s.filter.trim());
        if (f && (x === el || (!f.shadows.length && !f.ops.length))) {
          blur += f.blur;
          op *= f.op;
          if (x === el) own = f;
        } else bad ||= 'filter';
      }
      if (s.transform && s.transform !== 'none') {
        const t = new DOMMatrix(s.transform);
        // (One turned in 3D, it or one it's in, can be a tilt, tiltOf();
        // 3D in 3D can't.)
        if (!t.is2D) {
          if (three) bad ||= '3d';
          else three = x;
        }
        m = t.multiply(m);
      }
      if (
        (s.mixBlendMode && s.mixBlendMode !== 'normal') ||
        (s.maskImage && s.maskImage !== 'none') ||
        (s.webkitMaskImage && s.webkitMaskImage !== 'none')
      )
        bad ||= 'blend';
      // (Its own clip-path, a box cut in from its edges, can be a wipe; one
      // it's in, a box it's seen through, as a parent's overflow is.)
      const into = (b) =>
        (clip = clip
          ? [
              Math.max(clip[0], b[0]),
              Math.max(clip[1], b[1]),
              Math.min(clip[2], b[2]),
              Math.min(clip[3], b[3]),
            ]
          : b);
      if (s.clipPath && s.clipPath !== 'none') {
        const ins = insetOf(s.clipPath, x);
        if (ins && x === el) inset = ins;
        else if (ins && !x.closest('svg')) {
          const r = x.getBoundingClientRect();
          const kx = x.offsetWidth ? r.width / x.offsetWidth : 1,
            ky = x.offsetHeight ? r.height / x.offsetHeight : 1;
          into([
            r.left + ins[3] * kx,
            r.top + ins[0] * ky,
            r.right - ins[1] * kx,
            r.bottom - ins[2] * ky,
          ]);
        } else bad ||= 'blend';
      }
      if (
        x !== el &&
        (s.overflow !== 'visible' ||
          s.overflowX !== 'visible' ||
          s.overflowY !== 'visible') &&
        x !== document.body
      ) {
        const r = x.getBoundingClientRect();
        into([r.left, r.top, r.right, r.bottom]);
      }
    }
    const k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 0;
    // (`str`: how much more it's sized across than down, a bar grown with
    // scaleX, a word squashed as it lands; one turned in 3D is a tilt.)
    return {
      op,
      blur,
      s: k,
      rot: (Math.atan2(m.b, m.a) * 180) / Math.PI,
      skew: Math.abs(m.a * m.c + m.b * m.d) > 1e-3 * (k * k || 1),
      str: Math.hypot(m.a, m.b) / (Math.hypot(m.c, m.d) || 1),
      clip,
      bad,
      own,
      three,
      inset,
      visible: getComputedStyle(el).visibility !== 'hidden',
    };
  };
  // A clip-path inset(): how far in from its top, right, bottom and left
  // (pixels of its box; a calc() of a share and pixels too), or null for
  // another kind. (Its rounded corners are left out: its edges are what
  // cut it, as a parent's overflow's are.)
  const insetOf = (cp, el) => {
    const m = /^inset\((.*)\)$/.exec(cp.trim());
    if (!m) return null;
    const v = m[1].split(/\s+round\s+/)[0].match(/calc\([^)]*\)|\S+/g) || [];
    if (!v.length || v.length > 4) return null;
    const [t, r = t, b = t, l = r] = v;
    const w = el.offsetWidth || 0,
      h = el.offsetHeight || 0;
    const len = (x, n) => {
      const c = /^calc\((.*)\)$/.exec(x);
      if (!c) return x.endsWith('%') ? (parseFloat(x) / 100) * n : px(x);
      let out = 0;
      for (const [, sign, num, unit] of c[1]
        .replace(/\s+/g, '')
        .matchAll(/([+-]?)(\d*\.?\d+(?:e[+-]?\d+)?)(px|%)/g))
        out +=
          (sign === '-' ? -1 : 1) * (unit === '%' ? (+num / 100) * n : +num);
      return out;
    };
    const out = [len(t, h), len(r, w), len(b, h), len(l, w)];
    return out.every(Number.isFinite) ? out : null;
  };
  // An element turned in 3D as Fil tilts a clip (tilt.js), or one flat in
  // one that is (`three`): where its box's corners are seen (four points
  // pinned to them), read back as a turn in 3D (rotateY · rotateX ·
  // rotate), seen from the camera `three` is seen from (its parent's
  // perspective and perspective-origin, or its own perspective()), a size
  // and a place on the frame; for a point (`u`, `v` pixels from its box's
  // middle) too, where its words are. Null when it can't be one.
  const tiltOf = (el, s, w, h, three) => {
    const ps = getComputedStyle(three.parentElement);
    const mine = new DOMMatrix(getComputedStyle(three).transform);
    let d, O;
    const own = Math.hypot(mine.m14, mine.m24, mine.m34);
    if (own > 1e-9) {
      // Its own perspective(), from where its middle is laid out.
      d = 1 / own;
      const held = [
        three.style.getPropertyValue('transform'),
        three.style.getPropertyPriority('transform'),
      ];
      three.style.setProperty('transform', 'none', 'important');
      const r = three.getBoundingClientRect();
      held[0]
        ? three.style.setProperty('transform', held[0], held[1])
        : three.style.removeProperty('transform');
      O = [r.left + r.width / 2, r.top + r.height / 2];
    } else if (ps.perspective && ps.perspective !== 'none') {
      // Its parent's, from its parent's perspective-origin (a parent not
      // moved itself).
      for (
        let x = three.parentElement;
        x && x !== document.documentElement;
        x = x.parentElement
      )
        if (getComputedStyle(x).transform !== 'none') return null;
      d = px(ps.perspective);
      const r = three.parentElement.getBoundingClientRect();
      const o = ps.perspectiveOrigin.split(' ').map(px);
      O = [r.left + o[0], r.top + (o[1] ?? r.height / 2)];
    } else {
      d = 20000;
      O = [innerWidth / 2, innerHeight / 2];
    }
    if (!(d > 1)) return null;
    // Its corners, as seen (pinned to it: it holds them while they're
    // read, as one laid out where it is).
    const bl = px(s.borderLeftWidth),
      bt = px(s.borderTopWidth);
    const was =
      s.position === 'static'
        ? [
            el.style.getPropertyValue('position'),
            el.style.getPropertyPriority('position'),
          ]
        : null;
    if (was) el.style.setProperty('position', 'relative', 'important');
    const seen = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ].map(([x, y]) => {
      const p = document.createElement('i');
      p.style.cssText = `position:absolute;left:${x - bl}px;top:${y - bt}px;width:0;height:0;margin:0;padding:0;border:0;transform:none`;
      el.appendChild(p);
      const r = p.getBoundingClientRect();
      p.remove();
      return [r.left, r.top];
    });
    if (was)
      was[0]
        ? el.style.setProperty('position', was[0], was[1])
        : el.style.removeProperty('position');
    const flat = [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ];
    // The homography from its box to where it's seen (four points, eight
    // unknowns).
    const A = [],
      bv = [];
    flat.forEach(([u, v], i) => {
      const [x, y] = seen[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
      bv.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
      bv.push(y);
    });
    for (let c = 0; c < 8; c++) {
      let piv = c;
      for (let r = c + 1; r < 8; r++)
        if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (Math.abs(A[piv][c]) < 1e-12) return null;
      [A[c], A[piv]] = [A[piv], A[c]];
      [bv[c], bv[piv]] = [bv[piv], bv[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        bv[r] -= f * bv[c];
      }
    }
    const hm = bv.map((v, i) => v / A[i][i]).concat(1);
    // Taken back through its camera: its turn's first two columns and
    // where its middle is, up to its size (columns of K⁻¹H, the camera's
    // depth axis towards the page as CSS's z comes out of it).
    const col = (j) => [
      (hm[j] - O[0] * hm[6 + j]) / d,
      (hm[3 + j] - O[1] * hm[6 + j]) / d,
      hm[6 + j],
    ];
    const [b1, b2, b3] = [0, 1, 2].map(col);
    const n = (v) => Math.hypot(...v);
    let lam = 2 / (n(b1) + n(b2));
    if (b3[2] * lam < 0) lam = -lam;
    const unit = (v) => v.map((x) => x / n(v));
    const r1 = unit(b1.map((x) => x * lam)),
      r2x = b2.map((x) => x * lam);
    const dot = r1[0] * r2x[0] + r1[1] * r2x[1] + r1[2] * r2x[2];
    const r2 = unit(r2x.map((x, i) => x - dot * r1[i]));
    const t = b3.map((x) => x * lam);
    // In CSS's space: its columns, z out of the page.
    const c1 = [r1[0], r1[1], -r1[2]],
      c2 = [r2[0], r2[1], -r2[2]];
    const c3 = [
      c1[1] * c2[2] - c1[2] * c2[1],
      c1[2] * c2[0] - c1[0] * c2[2],
      c1[0] * c2[1] - c1[1] * c2[0],
    ];
    const deg = (r) => (r * 180) / Math.PI;
    const rx = deg(Math.asin(Math.max(-1, Math.min(1, -c3[1])))),
      ry = deg(Math.atan2(c3[0], c3[2])),
      rot = deg(Math.atan2(c1[1], c2[1]));
    if (Math.abs(rx) > 80 || Math.abs(ry) > 80) return null;
    // A point `u`, `v` from its middle, on the screen's plane: where it is
    // and how big things are there.
    const at = (u, v) => {
      const q = [0, 1, 2].map((i) => t[i] + r1[i] * u + r2[i] * v);
      const k = d / q[2];
      return [O[0] + q[0] * k, O[1] + q[1] * k, k];
    };
    // Kept only if Fil's tilt (tilt.js) lands its corners where they're
    // seen.
    const c = at(0, 0);
    const a = (rx * Math.PI) / 180,
      b = (ry * Math.PI) / 180,
      z = (rot * Math.PI) / 180;
    const [ex, ey] = [O[0] - c[0], O[1] - c[1]];
    const sa = Math.sin(a),
      ca = Math.cos(a),
      sb = Math.sin(b),
      cb = Math.cos(b);
    const miss = Math.max(
      ...flat.map(([u, v], i) => {
        const fx = c[2] * (u * Math.cos(z) - v * Math.sin(z)),
          fy = c[2] * (u * Math.sin(z) + v * Math.cos(z));
        const W = sb * fx - sa * cb * fy + d;
        const X =
            ((d * cb + ex * sb) * fx + (d * sa * sb - ex * sa * cb) * fy) / W,
          Y = (ey * sb * fx + (d * ca - ey * sa * cb) * fy) / W;
        return Math.hypot(c[0] + X - seen[i][0], c[1] + Y - seen[i][1]);
      }),
    );
    if (miss > 0.75) return null;
    return {
      rx,
      ry,
      rot,
      d,
      eye: [O[0] - innerWidth / 2, O[1] - innerHeight / 2],
      at,
    };
  };
  const centre = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  // Is box `r` cut by clip `c` (a parent's overflow)?
  const cut = (r, c) =>
    !!c &&
    (r.left < c[0] - 1 ||
      r.top < c[1] - 1 ||
      r.right > c[2] + 1 ||
      r.bottom > c[3] + 1);

  // A text element's own lines (as wrapped, its transforms set aside to
  // measure them) and its words' box about the element's middle, once for
  // its words in their font and spacing (`key`): they don't change as it
  // moves.
  const textLay = new WeakMap();
  const lay = (el, raw, key) => {
    const held = [];
    for (let x = el; x && x.nodeType === 1; x = x.parentElement) {
      held.push([
        x,
        x.style.getPropertyValue('transform'),
        x.style.getPropertyPriority('transform'),
      ]);
      x.style.setProperty('transform', 'none', 'important');
    }
    try {
      const er = el.getBoundingClientRect();
      const words = [];
      for (const n of el.childNodes) {
        if (n.nodeType !== 3) continue;
        const re = /\S+/g;
        let m;
        while ((m = re.exec(n.nodeValue))) {
          const rg = document.createRange();
          rg.setStart(n, m.index);
          rg.setEnd(n, m.index + m[0].length);
          const r = rg.getBoundingClientRect();
          if (r.width > 0 || r.height > 0) words.push({ w: m[0], r });
        }
      }
      if (!words.length) return null;
      const lines = [];
      for (const w of words) {
        const last = lines.at(-1);
        if (last && Math.abs(w.r.top - last.top) < w.r.height * 0.5)
          last.words.push(w);
        else lines.push({ top: w.r.top, words: [w] });
      }
      const x0 = Math.min(...words.map((w) => w.r.left)),
        x1 = Math.max(...words.map((w) => w.r.right)),
        y0 = Math.min(...words.map((w) => w.r.top)),
        y1 = Math.max(...words.map((w) => w.r.bottom));
      return {
        lines: lines.map((l) => l.words.map((w) => w.w).join(' ')),
        // The words' middle from the element's (untransformed).
        dx: (x0 + x1) / 2 - (er.left + er.width / 2),
        dy: (y0 + y1) / 2 - (er.top + er.height / 2),
        // From one line to the next.
        lh:
          lines.length > 1
            ? (lines.at(-1).top - lines[0].top) / (lines.length - 1)
            : y1 - y0,
        w: x1 - x0,
        // The element's own size (it grows as words are typed into it).
        ew: er.width,
        eh: er.height,
        key,
      };
    } finally {
      for (const [x, v, p] of held.reverse())
        v
          ? x.style.setProperty('transform', v, p)
          : x.style.removeProperty('transform');
    }
  };
  // How far below its words' middle the page puts a line's baseline, in
  // `font` at line height `lh`: measured in a box of its own, outside the
  // page's elements and their transforms.
  const bases = new Map();
  const cssBase = (font, lh) => {
    const key = font + '|' + lh;
    if (bases.has(key)) return bases.get(key);
    const box = document.createElement('div');
    box.style.cssText =
      'position:absolute;left:-10000px;top:0;white-space:nowrap;transform:none;letter-spacing:0';
    box.style.font = font;
    box.style.lineHeight = lh;
    box.textContent = 'Hg';
    const probe = document.createElement('span');
    probe.style.cssText =
      'display:inline-block;width:0;height:0;vertical-align:baseline';
    box.appendChild(probe);
    document.documentElement.appendChild(box);
    const rg = document.createRange();
    rg.selectNodeContents(box.firstChild);
    const r = rg.getBoundingClientRect();
    const v = probe.getBoundingClientRect().top - (r.top + r.bottom) / 2;
    box.remove();
    bases.set(key, v);
    return v;
  };
  // How far below a line's middle the canvas puts its baseline, drawing
  // words from their 'middle' as Fil does (frame.js).
  let measure = null;
  const canvasBase = (font) => {
    measure ||= new OffscreenCanvas(8, 8).getContext('2d');
    measure.font = font;
    measure.textBaseline = 'middle';
    return -(measure.measureText('Hg').alphabeticBaseline || 0);
  };
  // How wide a space is in `font`, letters `ls` apart: what's between two
  // words side by side.
  const spaceOf = (font, ls) => {
    measure ||= new OffscreenCanvas(8, 8).getContext('2d');
    measure.font = font;
    if ('letterSpacing' in measure) measure.letterSpacing = `${ls}px`;
    const w = measure.measureText(' ').width;
    if ('letterSpacing' in measure) measure.letterSpacing = '0px';
    return w;
  };

  // Element `el` as a layer at this moment: { path, kinds…, place } or a
  // reason it stays in the scene.
  const looks = [];
  const take = (el, order) => {
    const T = tag(el);
    const p = placeOf(el);
    const path = pathOf(el);
    if (!p || path == null) return;
    const r = el.getBoundingClientRect();
    // Cut by what it's seen through (a box that's all of it, where it's
    // seen, is `win`: sceneLayers.js reads moves from behind an edge; not
    // one that holds the whole frame, whose edges cut it as the frame's
    // do); and that box whether it cuts it or not (`via`: one that moves
    // with it).
    const framed =
      p.clip &&
      p.clip[0] <= 0.5 &&
      p.clip[1] <= 0.5 &&
      p.clip[2] >= innerWidth - 0.5 &&
      p.clip[3] >= innerHeight - 0.5;
    const win = p.clip && !framed && cut(r, p.clip) ? p.clip : null;
    // (Its box on the frame, as much as is seen: what stays in the scene
    // mustn't be drawn over by a layer of something drawn before it.)
    const seen = win
      ? [
          Math.max(r.left, win[0]),
          Math.max(r.top, win[1]),
          Math.min(r.right, win[2]),
          Math.min(r.bottom, win[3]),
        ]
      : [r.left, r.top, r.right, r.bottom];
    const bb = seen[2] > seen[0] && seen[3] > seen[1] ? seen.map(r2) : null;
    const base = {
      path,
      order,
      bb,
      x: centre(r)[0],
      y: centre(r)[1],
      s: p.s,
      rot: p.rot,
      op: p.visible ? p.op : 0,
      blur: p.blur * (p.s || 1),
      ...(!p.three && Math.abs(p.str - 1) > 1e-3
        ? { str: Math.round(p.str * 1e4) / 1e4 }
        : {}),
      ...(p.inset ? { inset: p.inset } : {}),
      ...(win
        ? {
            win: win.map(r2),
            rect: [r2(r.left), r2(r.top), r2(r.right), r2(r.bottom)],
          }
        : {}),
      ...(p.clip ? { via: p.clip.map(r2) } : {}),
    };
    const keep = (why) =>
      looks.push({ path, order, keep: why, bb, op: p.visible ? p.op : 0 });
    const put = (l) => looks.push(dressed(l, p.own));
    if (p.bad) return keep(p.bad);
    const s = getComputedStyle(el);
    // Turned in 3D: tilted, its own camera with it.
    let tl = null;
    if (p.three) {
      tl =
        el instanceof SVGElement
          ? null
          : tiltOf(el, s, el.offsetWidth, el.offsetHeight, p.three);
      if (!tl) return keep('3d');
      const c = tl.at(0, 0);
      Object.assign(base, {
        x: c[0],
        y: c[1],
        s: c[2],
        rot: tl.rot,
        rx: tl.rx,
        ry: tl.ry,
        persp: tl.d,
        eye: tl.eye,
        blur: p.blur * c[2],
      });
    } else if (p.skew) return keep('skew');
    // SVG: lines and filled circles, ellipses and boxes.
    if (el instanceof SVGElement) {
      // (An <svg>, a group or a link draws nothing itself: what's in it does.)
      if (/^(SVG|G|A)$/.test(T)) return;
      if (!SVG_SHAPES.test(T)) return keep('svg');
      // (A line can't be filled, whatever its fill says.)
      const fill = s.fill && s.fill !== 'none' && T !== 'LINE' ? s.fill : null,
        stroke = s.stroke && s.stroke !== 'none' ? s.stroke : null;
      if ((fill && /url\(/.test(fill)) || (stroke && /url\(/.test(stroke)))
        return keep('paint');
      // Where its own units are on the frame: its parent's, then its own
      // transform (an attribute's or CSS's, about its origin).
      const up = el.parentElement?.getScreenCTM?.();
      if (!up) return keep('svg');
      let ctm = DOMMatrix.fromMatrix(up);
      if (s.transform && s.transform !== 'none') {
        const o = (s.transformOrigin || '0 0').split(' ').map(px);
        ctm = ctm
          .translate(o[0] || 0, o[1] || 0)
          .multiply(new DOMMatrix(s.transform))
          .translate(-(o[0] || 0), -(o[1] || 0));
      }
      const k = Math.sqrt(Math.abs(ctm.a * ctm.d - ctm.b * ctm.c)) || 1;
      // (Worked out here: an SVGPoint's own matrixTransform takes only an
      // SVGMatrix in some browsers.)
      const on = (x, y) => ({
        x: ctm.a * x + ctm.c * y + ctm.e,
        y: ctm.b * x + ctm.d * y + ctm.f,
      });
      const fo = parseFloat(s.fillOpacity),
        so = parseFloat(s.strokeOpacity);
      const withA = (c, a) => {
        const v = colour(c);
        if (!v) return null;
        const al = v.a * (isFinite(a) ? a : 1);
        return (
          v.hex.slice(0, 7) +
          (al < 1
            ? Math.round(al * 255)
                .toString(16)
                .padStart(2, '0')
            : '')
        );
      };
      const sw = px(s.strokeWidth) * k;
      if (fill && /^(CIRCLE|ELLIPSE|RECT)$/.test(T)) {
        const b = el.getBBox();
        const c = on(b.x + b.width / 2, b.y + b.height / 2);
        // (Its size in the page's units, and how its transforms size it.)
        return put({
          ...base,
          x: c.x,
          y: c.y,
          kind: 'shape',
          shape: T === 'RECT' ? 'rect' : 'ellipse',
          w: b.width,
          h: b.height,
          fill: withA(fill, fo),
          ...(stroke
            ? { stroke: withA(stroke, so), sw: px(s.strokeWidth) }
            : {}),
          rad: T === 'RECT' ? px(s.rx) : 0,
          rot: (Math.atan2(ctm.b, ctm.a) * 180) / Math.PI,
          s: k,
        });
      }
      if (!stroke || fill) return keep('svg-fill');
      const len = el.getTotalLength?.() || 0;
      if (!(len > 0)) return keep('svg');
      // A dash as long as the line, drawn on by its offset; else dashes
      // (one dash and one gap, over and over: a dash of none, a dot), how
      // far along they start. (Its own units: of a length it says it has,
      // its pathLength, then the frame's.)
      const unit =
        el.getAttribute('pathLength') > 0
          ? len / +el.getAttribute('pathLength')
          : 1;
      let dash =
        s.strokeDasharray && s.strokeDasharray !== 'none'
          ? s.strokeDasharray.split(/[ ,]+/).map((v) => px(v) * unit)
          : [];
      if (dash.every((v) => !(v > 0))) dash = [];
      const offset = px(s.strokeDashoffset) * unit;
      let drawn = 1,
        dashes = null;
      if (dash.length) {
        if (dash[0] >= len * 0.95)
          drawn = Math.max(0, Math.min(1, 1 - offset / dash[0]));
        else {
          const pat = dash.length % 2 ? [...dash, ...dash] : dash;
          if (pat.length !== 2) return keep('dash');
          dashes = [pat[0] * k, pat[1] * k, offset * k];
        }
      }
      const n = Math.max(8, Math.min(400, Math.round(len / 4)));
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const p = el.getPointAtLength((len * i) / n);
        const q = on(p.x, p.y);
        pts.push([r2(q.x), r2(q.y)]);
      }
      // (A colour it can't read stays in the scene.)
      if (!withA(stroke, so)) return keep('paint');
      return put({
        ...base,
        kind: 'line',
        pts,
        stroke: withA(stroke, so),
        sw,
        drawn,
        ...(dashes ? { dash: dashes } : {}),
        ...(s.strokeLinecap !== 'round' ? { cap: s.strokeLinecap } : {}),
        s: 1,
        rot: 0,
      });
    }
    // A picture from the library.
    if (T === 'IMG') {
      const id = el.getAttribute('data-fil-asset');
      if (!id || !el.naturalWidth) return keep('picture');
      const fit = s.objectFit;
      if (fit && fit !== 'fill' && fit !== 'cover' && fit !== 'contain')
        return keep('fit');
      const sh = shadowOf(s.boxShadow);
      if (typeof sh === 'string') return keep(sh);
      // (An SVG keeps its own shape in a box of another, whatever its fit:
      // it's drawn whole in it.)
      const svg = /^data:image\/svg|\.svg(\?|#|$)/i.test(
        el.currentSrc || el.src || '',
      );
      return put({
        ...base,
        kind: 'image',
        asset: id,
        w: el.offsetWidth,
        h: el.offsetHeight,
        iw: el.naturalWidth,
        ih: el.naturalHeight,
        fit: svg && (!fit || fit === 'fill') ? 'contain' : fit || 'fill',
        rad: px(s.borderTopLeftRadius),
        ...(sh ? { shadow: sh } : {}),
      });
    }
    // An HTML element: its box, and its words when they're all it holds.
    const pseudo = ['::before', '::after'].some(
      (w) => !/^(none|normal)$/.test(getComputedStyle(el, w).content),
    );
    if (pseudo) return keep('pseudo');
    if (s.backdropFilter && s.backdropFilter !== 'none')
      return keep('backdrop');
    const out = { ...base };
    let has = false;
    // Its box: a fill (a colour, or a gradient top to bottom), a line all
    // round, corners, a shadow.
    const bg = colour(s.backgroundColor);
    const img =
      s.backgroundImage && s.backgroundImage !== 'none'
        ? s.backgroundImage
        : null;
    const bw = px(s.borderTopWidth);
    const lines = ['Top', 'Right', 'Bottom', 'Left'];
    const same = lines.every(
      (d) =>
        px(s['border' + d + 'Width']) === bw &&
        s['border' + d + 'Color'] === s.borderTopColor &&
        s['border' + d + 'Style'] === s.borderTopStyle,
    );
    const lineC =
      bw > 0 && s.borderTopStyle !== 'none' ? colour(s.borderTopColor) : null;
    const sh = shadowOf(s.boxShadow);
    if (img || (bg && bg.a > 0) || (lineC && lineC.a > 0) || sh) {
      let shades = null;
      if (img) {
        shades = shadesOf(
          img,
          s.backgroundSize,
          el.offsetWidth,
          el.offsetHeight,
        );
        if (!shades) return keep('background');
        // (A shadow under a see-through gradient is drawn where the box is,
        // not where its colour is.)
        if (
          sh &&
          !(bg && bg.a > 0.99) &&
          shades.some((g) =>
            [g.fill, g.fill2, ...g.stops.map((x) => x[1])].some(
              (c) => c.length > 7,
            ),
          )
        )
          return keep('shadow');
      }
      if (!same && bw > 0) return keep('border');
      if (typeof sh === 'string') return keep(sh);
      if (
        s.borderTopLeftRadius.includes('%') ||
        s.borderTopLeftRadius.includes(' ')
      )
        return keep('corners');
      out.box = {
        w: el.offsetWidth,
        h: el.offsetHeight,
        ...(bg && bg.a > 0 ? { fill: bg.hex } : {}),
        ...(shades ? { shades } : {}),
        ...(lineC && lineC.a > 0 ? { stroke: lineC.hex, sw: bw } : {}),
        rad: px(s.borderTopLeftRadius),
        ...(sh ? { shadow: sh } : {}),
      };
      has = true;
    }
    // Its words: its own text (and line breaks), beside elements with none
    // of their own (an icon by a label).
    const kids = [...el.children].filter((c) => tag(c) !== 'BR');
    const own = [...el.childNodes].some(
      (n) => n.nodeType === 3 && n.nodeValue.trim(),
    );
    if (own && kids.every((k) => !k.textContent.trim())) {
      if (
        /text/.test(s.webkitBackgroundClip || s.backgroundClip || '') ||
        px(s.webkitTextStrokeWidth) > 0 ||
        (s.writingMode && !/horizontal/.test(s.writingMode))
      )
        return keep('text-look');
      const raw = el.textContent.replace(/\s+/g, ' ').trim();
      const key = [raw, s.font, s.letterSpacing, s.wordSpacing].join('|');
      let L = textLay.get(el);
      if (!L || L.key !== key) textLay.set(el, (L = lay(el, raw, key)));
      if (L) {
        const size = px(s.fontSize);
        const family = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
        const font = `${s.fontStyle} ${s.fontWeight} ${size}px ${s.fontFamily}`;
        const c = colour(s.color);
        const tsh = shadowOf(s.textShadow);
        out.text = {
          text: L.lines.join('\n'),
          raw,
          font: family,
          size,
          // (As the page has it: a variable font's 560 too.)
          weight: Math.round(px(s.fontWeight)) || 400,
          italic: /italic|oblique/.test(s.fontStyle),
          upper: s.textTransform === 'uppercase',
          color: c ? c.hex : '#ffffff',
          ls: s.letterSpacing === 'normal' ? 0 : px(s.letterSpacing),
          sp: spaceOf(
            font,
            s.letterSpacing === 'normal' ? 0 : px(s.letterSpacing),
          ),
          lh: L.lh / (size || 1),
          align: /center/.test(s.textAlign)
            ? 'center'
            : /right|end/.test(s.textAlign)
              ? 'right'
              : 'left',
          w: L.w,
          ew: L.ew,
          eh: L.eh,
          dx: L.dx,
          // (Moved so its baseline lands where the page's does.)
          dy: L.dy + (cssBase(font, s.lineHeight) - canvasBase(font)),
          ...(tsh && typeof tsh === 'object' ? { shadow: tsh } : {}),
        };
        // (Tilted: where its words' middle is, and how big they are there.)
        if (tl) out.text.at = tl.at(out.text.dx, out.text.dy);
        // (Beside elements of its own: hidden from the scene by its box and
        // its words, not as a whole.)
        if (kids.length) out.text.kids = true;
        has = true;
      }
    } else if (own) return keep('mixed');
    if (has) put(out);
  };
  // Wrappers as big as the frame (a stage, a camera), from the top down to
  // the first that's moved, each with its own move on the frame about its
  // origin, [a, b, c, d, e, f] (sceneLayers.js reads a camera off them).
  const fulls = () => {
    const out = {};
    const area = innerWidth * innerHeight;
    const look = (el, depth) => {
      for (const x of el.children) {
        if (
          x instanceof SVGElement ||
          SKIP.test(tag(x)) ||
          WHOLE.test(tag(x)) ||
          x.offsetWidth * x.offsetHeight < area * 0.9
        )
          continue;
        const s = getComputedStyle(x);
        const path = pathOf(x);
        if (!s.transform || s.transform === 'none') {
          out[path] = [1, 0, 0, 1, 0, 0];
          if (depth < 4) look(x, depth + 1);
          continue;
        }
        const t = new DOMMatrix(s.transform);
        if (!t.is2D) continue;
        const o = s.transformOrigin.split(' ').map(px);
        // (Where its box is laid out, its move set aside.)
        const was = [
          x.style.getPropertyValue('transform'),
          x.style.getPropertyPriority('transform'),
        ];
        x.style.setProperty('transform', 'none', 'important');
        const r = x.getBoundingClientRect();
        was[0]
          ? x.style.setProperty('transform', was[0], was[1])
          : x.style.removeProperty('transform');
        const cx = r.left + (o[0] || 0),
          cy = r.top + (o[1] || 0);
        const m = new DOMMatrix()
          .translate(cx, cy)
          .multiply(t)
          .translate(-cx, -cy);
        out[path] = [m.a, m.b, m.c, m.d, m.e, m.f];
      }
    };
    look(document.body, 0);
    return out;
  };
  const walk = (el, n) => {
    for (const kid of el.children) {
      const T = tag(kid);
      if (SKIP.test(T)) continue;
      if (WHOLE.test(T)) {
        const r = kid.getBoundingClientRect();
        looks.push({
          path: pathOf(kid),
          order: n.i++,
          keep: T.toLowerCase(),
          bb: [r2(r.left), r2(r.top), r2(r.right), r2(r.bottom)],
        });
        continue;
      }
      take(kid, n.i++);
      // (An <svg>'s own box isn't drawn; its shapes are.)
      walk(kid, n);
    }
  };

  addEventListener('message', async (e) => {
    const d = e.data;
    if (!d || d.fil !== 'layers') return;
    try {
      if (document.readyState !== 'complete')
        await new Promise((r) => addEventListener('load', r, { once: true }));
      // Its library videos, as files (this frame can't reach the editor's
      // links), as when it's drawn.
      if (d.media) window.__filScene.ownMedia(d.media);
      if (document.fonts)
        await Promise.race([document.fonts.ready, wait(8000)]);
      dispatchEvent(new Event('resize'));
      await wait(30);
      await Promise.all(
        [...document.images].map((img) =>
          img.complete
            ? null
            : new Promise((r) => {
                img.addEventListener('load', r, { once: true });
                img.addEventListener('error', r, { once: true });
                real.st(r, 8000);
              }),
        ),
      );
      // From the scene's start, so its animations keep time from there
      // whatever moment is read first.
      window.__filScene.step(0);
      await window.__filScene.settled?.();
      const frames = [];
      for (const t of d.times) {
        window.__filScene.step(t * 1000);
        await window.__filScene.settled?.();
        looks.length = 0;
        walk(document.body, { i: 0 });
        frames.push({ t, looks: looks.slice(), fulls: fulls() });
      }
      say({ id: d.id, op: 'sampled', frames });
    } catch (err) {
      say({
        id: d.id,
        op: 'error',
        error: String((err && err.message) || err),
      });
    }
  });
  say({ op: 'loaded' });
}
