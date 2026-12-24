/* Paths in the Design tab as points to edit (DesignEditor.jsx: the pen,
   Edit points, combining shapes): an SVG path's `d`, or a shape's
   attributes, as subpaths of nodes, each node a point with the handles
   that curve the line into and out of it, as Figma's vector networks show
   them. Every command reads in (arcs and quadratic curves become cubic
   ones), and a path written back is absolute M, L, C and Z. Pure. */

/** Subpaths: [{ nodes: [{ p: [x, y], i: [x, y] | null (the handle in),
    o: [x, y] | null (the handle out) }], closed }]. */

const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };

/** Path data `d` as its commands: [{ c (as written: M or m…), a: [numbers] }],
    as far as it reads (as a browser draws it, up to the first mistake). */
export function parsePath(d) {
  const s = String(d || '');
  const n = s.length;
  let i = 0;
  const skip = () => {
    while (i < n && /[\s,]/.test(s[i])) i++;
  };
  const num = () => {
    skip();
    const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(
      s.slice(i, i + 40),
    );
    if (!m) return null;
    i += m[0].length;
    return +m[0];
  };
  // (An arc's flags may be written with nothing between them: a1 1 0 011 1.)
  const flag = () => {
    skip();
    if (s[i] === '0' || s[i] === '1') return +s[i++];
    return null;
  };
  const out = [];
  let cmd = null;
  for (let guard = 0; guard < 100000; guard++) {
    skip();
    if (i >= n) break;
    if (/[a-zA-Z]/.test(s[i])) {
      cmd = s[i++];
      if (cmd === 'z' || cmd === 'Z') {
        out.push({ c: 'Z', a: [] });
        continue;
      }
    }
    const k = cmd && ARGS[cmd.toUpperCase()];
    if (!k) break;
    const a = [];
    for (let j = 0; j < k; j++) {
      const v =
        cmd.toUpperCase() === 'A' && (j === 3 || j === 4) ? flag() : num();
      if (v == null) return out;
      a.push(v);
    }
    out.push({ c: cmd, a });
    // More pairs after a move are lines.
    if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
  }
  return out;
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const near = (a, b) =>
  Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

/** An elliptical arc from `p0` as cubic curves: [[c1, c2, p]…] (the SVG
    spec's endpoint-to-centre conversion, a curve per quarter turn). */
export function arcCurves(p0, rx, ry, deg, large, sweep, p) {
  if (near(p0, p)) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return [[p0, p, p]];
  const phi = (deg * Math.PI) / 180;
  const cos = Math.cos(phi),
    sin = Math.sin(phi);
  const dx = (p0[0] - p[0]) / 2,
    dy = (p0[1] - p[1]) / 2;
  const x1 = cos * dx + sin * dy,
    y1 = -sin * dx + cos * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let k = Math.sqrt(Math.max(0, num / den));
  if (!!large === !!sweep) k = -k;
  const cx1 = (k * rx * y1) / ry,
    cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (p0[0] + p[0]) / 2,
    cy = sin * cx1 + cos * cy1 + (p0[1] + p[1]) / 2;
  const ang = (ux, uy, vx, vy) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang(
    (x1 - cx1) / rx,
    (y1 - cy1) / ry,
    (-x1 - cx1) / rx,
    (-y1 - cy1) / ry,
  );
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const step = dt / segs;
  const h = (4 / 3) * Math.tan(step / 4);
  const at = (t) => [
    cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
    cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos,
  ];
  const dAt = (t) => [
    -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin,
    -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos,
  ];
  const out = [];
  for (let s = 0; s < segs; s++) {
    const a = t1 + s * step,
      b = a + step;
    const pa = at(a),
      pb = s === segs - 1 ? p : at(b);
    const da = dAt(a),
      db = dAt(b);
    out.push([
      [pa[0] + h * da[0], pa[1] + h * da[1]],
      [pb[0] - h * db[0], pb[1] - h * db[1]],
      pb,
    ]);
  }
  return out;
}

/** Path data `d` as subpaths of nodes. */
export function pathNodes(d) {
  const subs = [];
  let sub = null,
    cur = [0, 0],
    start = [0, 0],
    lastC = null,
    lastQ = null;
  const begin = (p) => {
    sub = { nodes: [{ p, i: null, o: null }], closed: false };
    subs.push(sub);
    start = p;
  };
  // A drawing command after Z starts again where that subpath began.
  const open = () => {
    if (!sub || sub.closed) begin(start);
  };
  const lineTo = (p) => {
    open();
    sub.nodes.push({ p, i: null, o: null });
  };
  const curveTo = (c1, c2, p) => {
    open();
    sub.nodes.at(-1).o = c1;
    sub.nodes.push({ p, i: c2, o: null });
  };
  for (const { c, a } of parsePath(d)) {
    const C = c.toUpperCase();
    const rel = c !== C;
    const pt = (x, y) => (rel ? add(cur, [x, y]) : [x, y]);
    let nextC = null,
      nextQ = null;
    if (C === 'M') {
      cur = pt(a[0], a[1]);
      begin(cur);
    } else if (C === 'L') lineTo((cur = pt(a[0], a[1])));
    else if (C === 'H') lineTo((cur = [rel ? cur[0] + a[0] : a[0], cur[1]]));
    else if (C === 'V') lineTo((cur = [cur[0], rel ? cur[1] + a[0] : a[0]]));
    else if (C === 'C') {
      const c1 = pt(a[0], a[1]),
        c2 = pt(a[2], a[3]),
        p = pt(a[4], a[5]);
      curveTo(c1, c2, p);
      cur = p;
      nextC = c2;
    } else if (C === 'S') {
      const c1 = lastC ? [2 * cur[0] - lastC[0], 2 * cur[1] - lastC[1]] : cur;
      const c2 = pt(a[0], a[1]),
        p = pt(a[2], a[3]);
      curveTo(c1, c2, p);
      cur = p;
      nextC = c2;
    } else if (C === 'Q' || C === 'T') {
      const q =
        C === 'Q'
          ? pt(a[0], a[1])
          : lastQ
            ? [2 * cur[0] - lastQ[0], 2 * cur[1] - lastQ[1]]
            : cur;
      const p = C === 'Q' ? pt(a[2], a[3]) : pt(a[0], a[1]);
      curveTo(lerp(cur, q, 2 / 3), lerp(p, q, 2 / 3), p);
      cur = p;
      nextQ = q;
    } else if (C === 'A') {
      const p = pt(a[5], a[6]);
      // (One that ends where it starts draws nothing.)
      for (const [c1, c2, q] of arcCurves(cur, a[0], a[1], a[2], a[3], a[4], p))
        curveTo(c1, c2, q);
      cur = p;
    } else if (C === 'Z' && sub) {
      sub.closed = true;
      // The point it ends on is the one it began on: one node.
      const nodes = sub.nodes;
      if (nodes.length > 1 && near(nodes.at(-1).p, nodes[0].p)) {
        nodes[0].i = nodes.at(-1).i;
        nodes.pop();
      }
      cur = start;
    }
    lastC = nextC;
    lastQ = nextQ;
  }
  return subs.filter((s) => s.nodes.length > 1 || s.closed);
}

// A circle's quarter as a cubic curve: its handles this far along.
const K = 0.5522847498;

/** A shape (`tag`, `num(name)` its attributes as numbers, `attr(name)` as
    written) as subpaths, or null for one that isn't drawn by points. */
export function shapeNodes(tag, num, attr = () => null) {
  const t = String(tag).toLowerCase();
  if (t === 'path') return pathNodes(attr('d'));
  if (t === 'line')
    return [
      {
        nodes: [
          { p: [num('x1'), num('y1')], i: null, o: null },
          { p: [num('x2'), num('y2')], i: null, o: null },
        ],
        closed: false,
      },
    ];
  if (t === 'polyline' || t === 'polygon') {
    const v = String(attr('points') || '')
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter(Number.isFinite);
    const nodes = [];
    for (let k = 0; k + 1 < v.length; k += 2)
      nodes.push({ p: [v[k], v[k + 1]], i: null, o: null });
    return nodes.length > 1 ? [{ nodes, closed: t === 'polygon' }] : null;
  }
  if (t === 'circle' || t === 'ellipse') {
    const cx = num('cx'),
      cy = num('cy');
    const rx = t === 'circle' ? num('r') : num('rx') || num('ry'),
      ry = t === 'circle' ? num('r') : num('ry') || num('rx');
    if (!(rx > 0 && ry > 0)) return null;
    const kx = K * rx,
      ky = K * ry;
    return [
      {
        nodes: [
          { p: [cx, cy - ry], i: [cx - kx, cy - ry], o: [cx + kx, cy - ry] },
          { p: [cx + rx, cy], i: [cx + rx, cy - ky], o: [cx + rx, cy + ky] },
          { p: [cx, cy + ry], i: [cx + kx, cy + ry], o: [cx - kx, cy + ry] },
          { p: [cx - rx, cy], i: [cx - rx, cy + ky], o: [cx - rx, cy - ky] },
        ],
        closed: true,
      },
    ];
  }
  if (t === 'rect') {
    const x = num('x'),
      y = num('y'),
      w = num('width'),
      h = num('height');
    if (!(w > 0 && h > 0)) return null;
    const rxA = attr('rx'),
      ryA = attr('ry');
    let rx = Math.max(0, rxA != null ? num('rx') : ryA != null ? num('ry') : 0);
    let ry = Math.max(0, ryA != null ? num('ry') : rxA != null ? num('rx') : 0);
    rx = Math.min(rx, w / 2);
    ry = Math.min(ry, h / 2);
    if (!rx || !ry)
      return [
        {
          nodes: [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
          ].map((p) => ({ p, i: null, o: null })),
          closed: true,
        },
      ];
    const kx = K * rx,
      ky = K * ry;
    return [
      {
        nodes: [
          { p: [x + rx, y], i: [x + rx - kx, y], o: null },
          { p: [x + w - rx, y], i: null, o: [x + w - rx + kx, y] },
          { p: [x + w, y + ry], i: [x + w, y + ry - ky], o: null },
          { p: [x + w, y + h - ry], i: null, o: [x + w, y + h - ry + ky] },
          { p: [x + w - rx, y + h], i: [x + w - rx + kx, y + h], o: null },
          { p: [x + rx, y + h], i: null, o: [x + rx - kx, y + h] },
          { p: [x, y + h - ry], i: [x, y + h - ry + ky], o: null },
          { p: [x, y + ry], i: null, o: [x, y + ry - ky] },
        ],
        closed: true,
      },
    ];
  }
  return null;
}

// Numbers as a path writes them: to the hundredth, no trailing zeros.
const f = (n) => {
  const v = Math.round(n * 100) / 100;
  return String(Object.is(v, -0) ? 0 : v);
};
const xy = (p) => `${f(p[0])} ${f(p[1])}`;

/** Subpaths as path data: absolute M, L, C and Z. */
export function nodesPath(subs) {
  const seg = (a, b) =>
    a.o || b.i
      ? `C${xy(a.o || a.p)} ${xy(b.i || b.p)} ${xy(b.p)}`
      : `L${xy(b.p)}`;
  return subs
    .filter((s) => s.nodes.length)
    .map((s) => {
      const n = s.nodes;
      let d = `M${xy(n[0].p)}`;
      for (let k = 1; k < n.length; k++) d += seg(n[k - 1], n[k]);
      if (s.closed) {
        if (n.length > 1 && (n.at(-1).o || n[0].i)) d += seg(n.at(-1), n[0]);
        d += 'Z';
      }
      return d;
    })
    .join('');
}

/** Subpaths with every point (and handle) mapped by `fn`. */
export function mapNodes(subs, fn) {
  return subs.map((s) => ({
    closed: s.closed,
    nodes: s.nodes.map((n) => ({
      p: fn(n.p),
      i: n.i && fn(n.i),
      o: n.o && fn(n.o),
    })),
  }));
}

/** Point `p` by affine matrix `m` ([a, b, c, d, e, f], as SVG has them). */
export const apply = (m, p) => [
  m[0] * p[0] + m[2] * p[1] + m[4],
  m[1] * p[0] + m[3] * p[1] + m[5],
];

/** The box around subpaths' points and handles: [x, y, w, h]. */
export function nodesBox(subs) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const s of subs)
    for (const n of s.nodes)
      for (const q of [n.p, n.i, n.o])
        if (q) {
          x0 = Math.min(x0, q[0]);
          y0 = Math.min(y0, q[1]);
          x1 = Math.max(x1, q[0]);
          y1 = Math.max(y1, q[1]);
        }
  return Number.isFinite(x0) ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, 0, 0];
}

/** Subpaths as polygons, curves cut into short straight lines (about
    `step` long): [{ pts: [[x, y]…], closed }]. */
export function flatten(subs, step = 2) {
  const cubic = (p0, c1, c2, p3, out) => {
    const len =
      Math.hypot(c1[0] - p0[0], c1[1] - p0[1]) +
      Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) +
      Math.hypot(p3[0] - c2[0], p3[1] - c2[1]);
    const n = Math.max(2, Math.min(96, Math.ceil(len / step)));
    for (let k = 1; k <= n; k++) {
      const t = k / n,
        u = 1 - t;
      out.push([
        u * u * u * p0[0] +
          3 * u * u * t * c1[0] +
          3 * u * t * t * c2[0] +
          t * t * t * p3[0],
        u * u * u * p0[1] +
          3 * u * u * t * c1[1] +
          3 * u * t * t * c2[1] +
          t * t * t * p3[1],
      ]);
    }
  };
  return subs.map((s) => {
    const n = s.nodes;
    const pts = [n[0].p];
    const seg = (a, b) =>
      a.o || b.i ? cubic(a.p, a.o || a.p, b.i || b.p, b.p, pts) : pts.push(b.p);
    for (let k = 1; k < n.length; k++) seg(n[k - 1], n[k]);
    if (s.closed && n.length > 1 && (n.at(-1).o || n[0].i)) {
      seg(n.at(-1), n[0]);
      pts.pop();
    }
    return { pts, closed: s.closed };
  });
}
