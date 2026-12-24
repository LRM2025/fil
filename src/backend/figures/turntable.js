/**
 * Turntable: a ceramic vase on a round platter that turns on a square plinth.
 * Moving across the platter pushes its near edge round; friction bleeds the
 * spin, and once it is slow a spring pulls it into the nearest detent, every
 * 45°. Eight dots ride the platter's edge, its home dot bright at rest; a
 * scribed index on the plinth is what they stop at, and a glaze drip on the
 * vase turns with them. The read-out is the platter's angle. The slider is the
 * coast: friction's time constant, in ms.
 *
 * The pattern: push the camera (the package's Turntable), the platter turning
 * instead of the camera. Friction, then the default spring into the detent; a
 * hit test on the platter's top plane and the vase's outline, which turning
 * never changes, so the platter spinning under a still pointer cannot flip it.
 */
const {
  Cam,
  circ,
  clamp,
  facing,
  fit,
  lerp,
  open,
  poly,
  prism,
  proj,
  rad,
  ringAt,
  rrect,
  seg,
  unproj,
  disposer,
  flatDot,
  mk,
  place,
  pointer,
  put,
  reducedMotion,
  register,
  solid,
} = HL;

const PH = 62,
  PR = 15,
  PB = 14,
  RP = 56,
  PT = 6,
  RD = 49,
  DET = 45,
  REST = 45,
  WMAX = 540;
const DRIP = 130; // where the glaze drip sits on the platter, in degrees: on the vase's front-left at rest
// The vase's profile, [z, r] from the foot to the lip; Catmull-Rom between the points. The
// bottom turns under steeply enough that its outline is one smooth curve, with no notch at the foot.
const PROF = [
  [0, 11],
  [1.2, 13.6],
  [4, 17.5],
  [10, 22],
  [20, 25.2],
  [32, 22.4],
  [42.5, 14.4],
  [49, 9],
  [55, 8.6],
  [59, 10.3],
  [61, 11.1],
];
const ZL = PT + 61,
  RL = 11.1;

/** Dense [z, r] samples along PROF, and the slope dr/dz at each. */
function lathe() {
  const out = [],
    n = PROF.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = PROF[Math.max(0, i - 1)],
      p1 = PROF[i],
      p2 = PROF[i + 1],
      p3 = PROF[Math.min(n - 1, i + 2)];
    for (let k = 0; k < 10; k++) {
      const t = k / 10,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        [0, 1].map(
          (j) =>
            0.5 *
            (2 * p1[j] +
              (p2[j] - p0[j]) * t +
              (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
              (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3),
        ),
      );
    }
  }
  out.push(PROF[n - 1]);
  // a few passes of [1 2 1] even out the curvature where knots of unequal spacing meet
  for (let pass = 0; pass < 6; pass++)
    for (let i = out.length - 2; i > 0; i--)
      out[i] = [0, 1].map(
        (j) => (out[i - 1][j] + 2 * out[i][j] + out[i + 1][j]) / 4,
      );
  return out.map(([z, r], i) => {
    const a = out[Math.max(0, i - 1)],
      b = out[Math.min(out.length - 1, i + 1)];
    return { z: z + PT, r, dr: (b[1] - a[1]) / (b[0] - a[0] || 1) };
  });
}

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let coast = value;

  const C = Cam(45, 0.5, 1.66);
  fit(
    C,
    [
      [-PH, -PH, -PB],
      [PH, PH, -PB],
      [PH, -PH, -PB],
      [-PH, PH, -PB],
      [-RL * 0.71, -RL * 0.71, ZL],
    ],
    200,
    166,
  );
  const P = proj(C),
    front = facing(C);

  // The vase is a lathe solid, so turning never changes its outline: the union of its rings, measured once.
  const L = lathe(),
    ax = P(0, 0, 0)[0];
  const ell = L.map((q) => ({
    c: P(0, 0, q.z)[1],
    a: q.r * C.S,
    b: q.r * C.S * C.k,
  }));
  const yTop = Math.min(...ell.map((e) => e.c - e.b)),
    yBot = Math.max(...ell.map((e) => e.c + e.b));
  const width = (y) =>
    ell.reduce((w, e) => {
      const q = (y - e.c) / e.b;
      return q * q < 1 ? Math.max(w, e.a * Math.sqrt(1 - q * q)) : w;
    }, 0);
  const side = [];
  for (let i = 0; i <= 160; i++) {
    const y = yTop + ((yBot - yTop) * (1 - Math.cos((Math.PI * i) / 160))) / 2;
    side.push([y, width(y)]);
  }

  const g = mk('g', {}, svg);
  // back to front: the plinth, the index scribed on it, the platter, its dots, then the vase standing on it
  // the plinth's corners are large on screen, so its rings take fourteen steps round each
  const pOut = rrect(-PH, -PH, PH, PH, PR, 14),
    pIn = rrect(-PH + 2, -PH + 2, PH - 2, PH - 2, PR - 2, 14);
  put(solid(g), prism(P, front, pOut, pIn, -PB, 0));
  const c45 = Math.SQRT1_2;
  mk(
    'path',
    {
      class: 'nf',
      d: seg(
        P(c45 * (RP + 5), c45 * (RP + 5), 0),
        P(c45 * (RP + 15), c45 * (RP + 15), 0),
      ),
    },
    g,
  );
  const platter = solid(g);
  put(platter, prism(P, front, circ(RP, 120), circ(RP - 2.2, 120), 0, PT));
  const dots = [];
  for (let k = 0; k < 360 / DET; k++)
    dots.push(flatDot(g, C, 1.7, k ? 'dot m' : 'dot'));
  const vase = mk('g', {}, g);
  mk(
    'path',
    {
      class: 'sil',
      d: poly([
        ...side.map(([y, w]) => [ax + w, y]),
        ...side
          .slice()
          .reverse()
          .map(([y, w]) => [ax - w, y]),
      ]),
    },
    vase,
  );
  mk(
    'path',
    { class: 'nf lo', d: poly(ringAt(P, circ(RL - 2, 64), ZL)) },
    vase,
  );
  const drip = mk('path', { class: 'nf' }, vase),
    bead = mk('circle', { r: 1.25, class: 'dot m' }, vase);
  const run_ = L.filter((q) => q.z > PT + 24 && q.z < PT + 41).reverse(); // the drip, from the shoulder down

  // The platter: a, its angle in degrees (a push to the right raises it); w, its speed; and whether it coasts, settles or rests.
  const spin = { a: REST, w: 0, mode: 'rest', tgt: REST };
  let over = false,
    lit = false,
    lastX = null,
    lastT = 0,
    lastMove = -1e9,
    raw = REST,
    said = '',
    drawnA = NaN;

  /** Seen from the camera: the surface's normal against the direction to it. */
  const seen = (phi, dr) =>
    Math.cos(phi - rad(45)) * Math.sqrt(1 - C.k * C.k) - dr * C.k > 0.05;

  function draw() {
    if (spin.a === drawnA) return;
    drawnA = spin.a;
    dots.forEach((el, k) => {
      const f = rad(45 + k * DET - spin.a);
      place(el, P(RD * Math.cos(f), RD * Math.sin(f), PT));
    });
    const f = rad(DRIP - spin.a),
      vis = run_.filter((q) => seen(f, q.dr));
    const pts = vis.map((q) =>
      P((q.r + 0.1) * Math.cos(f), (q.r + 0.1) * Math.sin(f), q.z),
    );
    drip.setAttribute('d', pts.length > 1 ? open(pts) : '');
    const end = vis.length && vis[vis.length - 1] === run_[run_.length - 1];
    bead.setAttribute('r', end ? 1.25 : 0);
    if (end) place(bead, pts[pts.length - 1]);
  }

  /** Coast under friction; once slow, the default spring (k 100, c 18) into the nearest detent. 240Hz substeps. */
  function stepSpin(dt, now) {
    if (spin.mode === 'rest') return false;
    const n = Math.max(1, Math.ceil(dt * 240)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      if (spin.mode === 'coast') {
        spin.w *= Math.exp((-h * 1000) / coast);
        spin.a += spin.w * h;
        if (Math.abs(spin.w) < 40 && now - lastMove > 90) {
          spin.mode = 'settle';
          spin.tgt = DET * Math.round((spin.a + spin.w * 0.2) / DET);
        }
      } else {
        spin.w += (-100 * (spin.a - spin.tgt) - 18 * spin.w) * h;
        spin.a += spin.w * h;
      }
    }
    if (
      spin.mode === 'settle' &&
      Math.abs(spin.a - spin.tgt) < 0.02 &&
      Math.abs(spin.w) < 0.3
    ) {
      spin.a = ((spin.tgt % 360) + 360) % 360;
      spin.w = 0;
      spin.mode = 'rest';
    }
    return spin.mode !== 'rest';
  }

  /** One bright place: the platter's rim while it is handled, its home dot otherwise. */
  function light() {
    if (over === lit) return;
    lit = over;
    platter.sil.classList.toggle('hi', over);
    dots[0].setAttribute('class', over ? 'dot m' : 'dot');
  }

  const B = register(stage, (dt, now) => {
    const m = stepSpin(dt, now);
    draw();
    const deg = ((Math.round(spin.a) % 360) + 360) % 360;
    const say =
      over || spin.mode !== 'rest'
        ? String(deg).padStart(3, '0') + '°'
        : 'rest';
    if (say !== said) read.textContent = said = say;
    return m;
  });
  bag.add(B.unregister);

  // Hit test (rule 01): the platter's top plane, and the vase's outline; turning moves neither.
  function hit([sx, sy]) {
    const q = unproj(C, sx, sy, PT);
    if (Math.hypot(q[0], q[1]) <= RP + 3) return true;
    return sy >= yTop && sy <= yBot && Math.abs(sx - ax) <= width(sy);
  }

  function leave() {
    over = false;
    lastX = null;
    light();
    B.wake();
  }

  bag.add(
    pointer(stage, {
      move: (p) => {
        if (!hit(p)) return leave();
        const now = performance.now();
        if (!over) raw = spin.a;
        over = true;
        if (lastX !== null) {
          // the near edge follows the pointer: a push of dx turns it dx over the platter's radius on screen
          const dx = p[0] - lastX,
            dA = (dx / (RP * C.S)) * (180 / Math.PI);
          if (reducedMotion()) {
            raw += dA;
            spin.a = DET * Math.round(raw / DET);
            spin.mode = 'rest';
          } else {
            spin.w = clamp(
              lerp(spin.w, dA / Math.max(0.008, (now - lastT) / 1000), 0.35),
              -WMAX,
              WMAX,
            );
            spin.mode = 'coast';
          }
          if (Math.abs(dx) > 0.5) lastMove = now;
        }
        lastX = p[0];
        lastT = now;
        light();
        B.wake();
      },
      leave,
    }),
  );
  draw();
  read.textContent = said = 'rest';
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      coast = v;
      B.wake();
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: 'turntable',
  means:
    'A vase on a turntable: push across it to spin it; friction slows it and a detent catches it every 45°.',
  rules: [1, 5, 7, 9],
  range: [200, 650, 1500],
  mount,
});
