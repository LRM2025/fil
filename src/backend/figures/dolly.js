/**
 * Dolly: a film camera (body, two reels, lens) on a column on a wheeled cart,
 * on a curved track of two rails and sleepers that arcs round a figure on a
 * low plinth. The pointer's x slides the cart along the rails on a spring,
 * between two end stops, and the head pans so the lens stays on the figure.
 * At rest the cart is parked a little way into the move, its lens glass bright.
 * The read-out is the time into the move. The slider is the move's length, in
 * seconds: the stops spread apart to match.
 *
 * The pattern: a continuous scrub (Exploded's). One spring for where the cart
 * is; the hit test reads only the pointer's screen x, which nothing drawn can
 * move, and the stops clamp the reach.
 */
const {
  Cam,
  clamp,
  facing,
  fillet,
  fit,
  hull,
  open,
  poly,
  prism,
  proj,
  rad,
  ringAt,
  rrect,
  circ,
  run,
  spring,
  stepS,
  disposer,
  mk,
  solid,
  put,
  pointer,
  register,
} = HL;

const S = 2.0,
  R = 68,
  GA = 8,
  RW = 1.1,
  END = 68,
  DEG = 15,
  T0 = 0.1;
const PZ = 11,
  CZ = 25,
  CH = 10,
  LZ = CZ + CH / 2,
  TOP = CZ + CH;

/** The outward unit vector at angle p (degrees): 0 points straight away from the viewer, + turns to the screen's right. */
const out = (p) => {
  const c = Math.cos(rad(p)),
    s = Math.sin(rad(p));
  return [(s - c) / Math.SQRT2, (-s - c) / Math.SQRT2];
};
const on = (p, r) => out(p).map((n) => n * r);

/** A rounded rectangle laid along the unit axis a (u along a, v across it), centred on c: [ring, crease ring]. */
function box(c, a, u0, v0, u1, v1, r, k) {
  const tf = (q) => ({
    u: c[0] + q.u * a[0] - q.v * a[1],
    v: c[1] + q.u * a[1] + q.v * a[0],
    nu: q.nu * a[0] - q.nv * a[1],
    nv: q.nu * a[1] + q.nv * a[0],
  });
  return [
    rrect(u0, v0, u1, v1, r, 4).map(tf),
    rrect(u0 + k, v0 + k, u1 - k, v1 - k, r - k, 4).map(tf),
  ];
}
const disc = (r, c, n = 28) =>
  circ(r, n).map((q) => ({ ...q, u: q.u + c[0], v: q.v + c[1] }));

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let L = value,
    over = null;

  // Fitted to the whole track, the camera at both ends of the longest move, and the figure.
  const C = Cam(45, 0.5, S),
    ext = [
      [7, 7, 0],
      [0, 0, 29],
    ];
  for (const p of [-END, -45, -25, 0, 25, 45, END])
    ext.push([...on(p, R + 12), 0], [...on(p, R - 12), 0]);
  for (const p of [-53, -25, 0, 25, 53]) ext.push([...on(p, R + 12), TOP + 10]);
  fit(C, ext, 200, 166);
  const P = proj(C),
    front = facing(C);

  // The direction toward the viewer, read off the projection: what it flattens to a point.
  const o = P(0, 0, 0),
    J = [P(1, 0, 0), P(0, 1, 0), P(0, 0, 1)].map((q) => [
      q[0] - o[0],
      q[1] - o[1],
    ]);
  const V0 = [
    J[1][0] * J[2][1] - J[2][0] * J[1][1],
    J[2][0] * J[0][1] - J[0][0] * J[2][1],
    J[0][0] * J[1][1] - J[1][0] * J[0][1],
  ];
  const V = V0[2] < 0 ? V0.map((n) => -n) : V0;
  const faces = (n) => n[0] * V[0] + n[1] * V[1] + n[2] * V[2] > 0;

  /** A level cylinder from c along the unit axis a: its silhouette, and the crease round the end facing the viewer. */
  function tube(c, a, r, len, k) {
    const b = [-a[1], a[0]],
      fwd = faces([a[0], a[1], 0]);
    const ring = (t, rr) =>
      Array.from({ length: 24 }, (_, i) => {
        const th = (i / 24) * 2 * Math.PI,
          cb = Math.cos(th),
          sz = Math.sin(th);
        return {
          p: P(
            c[0] + a[0] * t + b[0] * cb * rr,
            c[1] + a[1] * t + b[1] * cb * rr,
            c[2] + sz * rr,
          ),
          n: [b[0] * cb, b[1] * cb, sz],
        };
      });
    const rim = run(ring(fwd ? len : 0, r - k), (q) => faces(q.n));
    return {
      sil: poly(
        hull(
          ring(0, r)
            .concat(ring(len, r))
            .map((q) => q.p),
        ),
      ),
      crease: open(rim.map((q) => q.p)),
    };
  }

  const g = mk('g', {}, svg);
  // Sleepers from the middle (farthest) outwards, so the nearer ones paint later.
  const sl = [];
  for (let p = -66; p <= 66; p += 11) sl.push(p);
  sl.sort((a, b) => Math.abs(a) - Math.abs(b));
  for (const p of sl) {
    const [ring, inner] = box(
      on(p, R),
      out(p + 90),
      -2.6,
      -12,
      2.6,
      12,
      1.6,
      0.7,
    );
    put(solid(g), prism(P, front, ring, inner, 0, 2));
  }
  // The rails, the far one first: each its top and inner face as one band, with the edge between them.
  const arc = (r, z) => {
    const a = [];
    for (let p = -END; p <= END; p += 2) a.push(P(...on(p, r), z));
    return a;
  };
  for (const rr of [R + GA, R - GA]) {
    const top = arc(rr + RW, 4),
      foot = arc(rr + RW, 2),
      low = arc(rr - RW, 2).reverse(),
      n = top.length;
    const pts = [foot[0], ...top, foot[n - 1], ...low],
      ends = [0, 1, n, n + 1, n + 2, 2 * n + 1]; // the six corners of its two ends
    put(solid(g), {
      sil: poly(
        fillet(
          pts,
          pts.map((_, i) => (ends.includes(i) ? 1.4 : 0)),
        ),
      ),
      crease: open(arc(rr - RW, 4)),
    });
  }

  // The cart and its camera, back to front: wheels under the platform, the column, the body, then the lens toward the viewer.
  const cart = mk('g', {}, g);
  const wheels = [0, 1, 2, 3].map(() => solid(cart));
  const plat = solid(cart),
    col = solid(cart),
    body = solid(cart),
    reels = [solid(cart), solid(cart)];
  const barrel = solid(cart),
    hood = solid(cart);
  const glass = mk('path', { class: 'nf hi' }, hood.g); // the lens glass: the rest mark, where the eye starts

  // The end stops sit nearer the viewer than the cart wherever they could touch it, so they paint after it.
  const stops = [solid(g), solid(g)];
  // The figure on its plinth, nearest of all.
  put(solid(g), prism(P, front, disc(10, [0, 0]), disc(8.8, [0, 0]), 0, 5));
  put(solid(g), {
    sil: poly(
      hull(
        ringAt(P, disc(2.6, [0, 0], 16), 5).concat(
          ringAt(P, disc(4.4, [0, 0], 16), 21),
        ),
      ),
    ),
    crease: open(ringAt(P, run(disc(3.4, [0, 0], 16), front), 21)),
  });
  const hc = P(0, 0, 25.2);
  mk(
    'path',
    {
      d: poly(
        Array.from({ length: 20 }, (_, i) => [
          hc[0] + 3.1 * S * Math.cos((i * Math.PI) / 10),
          hc[1] + 3.1 * S * Math.sin((i * Math.PI) / 10),
        ]),
      ),
      class: 'sil',
    },
    g,
  );

  function drawCart(p) {
    const c = on(p, R),
      t = out(p + 90),
      a = out(p + 180);
    const at = (u, v) => [
      c[0] + u * t[0] - v * t[1],
      c[1] + u * t[1] + v * t[0],
    ];
    [
      [-9, -GA],
      [9, -GA],
      [-9, GA],
      [9, GA],
    ].forEach(([u, v], i) => {
      const w = at(u, v);
      put(
        wheels[i],
        tube([w[0] - a[0] * 0.8, w[1] - a[1] * 0.8, 7.6], a, 3.6, 1.6, 0.7),
      );
    });
    put(
      plat,
      prism(P, front, ...box(c, t, -13, -11, 13, 11, 4, 1.4), PZ, PZ + 4),
    );
    put(col, prism(P, front, disc(2.8, c, 16), disc(2, c, 16), PZ + 4, CZ));
    put(
      body,
      prism(P, front, ...box(c, a, -13, -5.5, 4.5, 5.5, 2.8, 1.2), CZ, TOP),
    );
    // the film magazine: two reels standing in line with the lens, the rear one larger
    const b = [-a[1], a[0]];
    [
      [-7, 5.2],
      [1.4, 4],
    ].forEach(([u, r], i) =>
      put(
        reels[i],
        tube(
          [
            c[0] + a[0] * u - b[0] * 1.4,
            c[1] + a[1] * u - b[1] * 1.4,
            TOP + r - 0.6,
          ],
          b,
          r,
          2.8,
          0.8,
        ),
      ),
    );
    put(
      barrel,
      tube([c[0] + a[0] * 4.5, c[1] + a[1] * 4.5, LZ], a, 3.9, 7.5, 0.9),
    );
    put(hood, tube([c[0] + a[0] * 12, c[1] + a[1] * 12, LZ], a, 5.4, 3, 1));
    const f = [c[0] + a[0] * 15, c[1] + a[1] * 15];
    glass.setAttribute(
      'd',
      poly(
        Array.from({ length: 20 }, (_, i) => {
          const th = (i * Math.PI) / 10;
          return P(
            f[0] + b[0] * Math.cos(th) * 2.6,
            f[1] + b[1] * Math.cos(th) * 2.6,
            LZ + Math.sin(th) * 2.6,
          );
        }),
      ),
    );
  }

  function drawStops() {
    const h = (L * DEG) / 2 + 12.8;
    [-h, h].forEach((p, i) =>
      put(
        stops[i],
        prism(
          P,
          front,
          ...box(on(p, R), out(p + 90), -2, -10.5, 2, 10.5, 1.6, 0.7),
          4,
          7.5,
        ),
      ),
    );
  }

  const sp = spring(-(L * DEG) / 2 + T0 * L * DEG);
  let drawn = NaN;
  const B = register(stage, (dt) => {
    const m = stepS(sp, dt),
      h = (L * DEG) / 2,
      p = clamp(sp.x, -h, h);
    if (p !== drawn) {
      drawn = p;
      drawCart(p);
    }
    return m;
  });
  bag.add(B.unregister);

  // Hit test (rule 01): only the pointer's screen x, turned into an angle on the track. Nothing drawn moves it.
  const xc = P(0, 0, 0)[0],
    xr = P(...on(90, R), 0)[0] - xc;
  function aim() {
    const A = L * DEG,
      h = A / 2;
    if (over === null) {
      sp.t = -h + T0 * A;
      read.textContent = 'rest';
    } else {
      sp.t = clamp(
        (Math.asin(clamp((over - xc) / xr, -1, 1)) * 180) / Math.PI,
        -h,
        h,
      );
      read.textContent =
        '0:' + String(Math.round((sp.t + h) / DEG)).padStart(2, '0');
    }
    for (const s of [body, ...reels, barrel, hood])
      s.sil.classList.toggle('hi', over !== null);
    B.wake();
  }

  drawStops();
  aim();
  bag.add(
    pointer(stage, {
      move: (q) => {
        over = q[0];
        aim();
      },
      leave: () => {
        over = null;
        aim();
      },
    }),
  );
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      L = v;
      drawStops();
      drawn = NaN;
      aim();
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: 'dolly',
  means:
    'A camera on a curved dolly track: the pointer slides it along the move, and the lens turns to keep the figure in frame.',
  rules: [1, 3, 5, 8],
  range: [3, 5, 7],
  mount,
});
