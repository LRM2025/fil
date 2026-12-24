/**
 * Darkroom: four developing trays in a loose row, each a shallow basin with a
 * rim and a bath line inside, and a bordered print lying askew in each. The
 * tray under the pointer lifts its print out of the bath on a pair of tongs,
 * tilted up to drip; the other prints settle flat, staggered outwards from it
 * on the lift curve. At rest the tongs hold the first print half out, bright,
 * and two others float. The slider is the lift, in world units.
 *
 * The pattern: discrete items (Riffle's). Tweens, a stagger by distance, and a
 * hit test read on the rim plane against the trays' rest footprints and the
 * columns above them, which nothing moves, so a rising print cannot flip it.
 */
const {
  Cam,
  facing,
  fillet,
  fit,
  hull,
  lerp,
  open,
  poly,
  proj,
  rad,
  ringAt,
  rrect,
  run,
  unproj,
  tween,
  tset,
  tval,
  tdone,
  disposer,
  mk,
  pointer,
  register,
} = HL;

const N = 4,
  TW = 42,
  TD = 52,
  TH = 6.5,
  PITCH = 56,
  R = 6,
  WT = 2.2,
  FL = 1.4,
  BATH = 4.6;
const OFF = [3, -7, 5, -4]; // the loose row: each tray's y at rest
const PW = 25,
  PD = 34,
  PZ = 3.4,
  MG = 2.5; // the print: its size, the height it lies at, its border
const YAW = [-5, 6, -3, 7]; // how askew each print lies in its tray, in degrees
const UP = 52,
  LMAX = 22,
  STEP = 45; // the lifted print's tilt; LMAX, the highest lift on the slider
const REST = [
  [30, 6],
  [12, 0.6],
  [0, 0],
  [7, 0.3],
]; // [tilt, lift] of each print at rest: one held half out, two afloat
const SHEET = rrect(0, 0, PW, PD, 1.4, 3),
  FRAME = rrect(MG, MG, PW - MG, PD - MG, 0.8, 3);
// The tongs, in their own plane: across (s) and along (t). Two arms from a hinge at the top, their jaws
// at t = 0 biting the print's far edge: one outline, the notch between the arms included.
const TL = 24,
  BITE = 2.5,
  DIR = [0, -0.37, 0.93];
const TONGS = fillet(
  [
    [-4.4, 0],
    [-2.6, 0],
    [0, TL - 7],
    [2.6, 0],
    [4.4, 0],
    [1.1, TL],
    [-1.1, TL],
  ],
  [0.8, 0.6, 0.5, 0.6, 0.8, 0.9, 0.9],
);

/** A run of points ordered left to right on screen. */
const LR = (pts) =>
  pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse();

/** Tray i, which never moves: `far` is painted before its print, `near` after it; each entry is [d, class]. */
function tray(P, front, i) {
  const x0 = i * PITCH,
    y0 = OFF[i],
    x1 = x0 + TW,
    y1 = y0 + TD;
  const top = rrect(x0, y0, x1, y1, R, 6),
    foot = rrect(x0 + FL, y0 + FL, x1 - FL, y1 - FL, R - FL, 6);
  const lip = rrect(x0 + WT, y0 + WT, x1 - WT, y1 - WT, R - WT, 6);
  const bath = rrect(
    x0 + WT + 1.6,
    y0 + WT + 1.6,
    x1 - WT - 1.6,
    y1 - WT - 1.6,
    R - WT - 1.6,
    6,
  );
  const far = [
    [poly(hull(ringAt(P, foot, 0).concat(ringAt(P, top, TH)))), 'sil'],
    [poly(ringAt(P, lip, TH)), 'nf'],
    [
      open(
        ringAt(
          P,
          run(bath, (q) => !front(q)),
          BATH,
        ),
      ),
      'nf lo',
    ],
  ];
  const iF = LR(ringAt(P, run(lip, front), TH)),
    oT = LR(ringAt(P, run(top, front), TH));
  const oB = LR(ringAt(P, run(foot, front), 0));
  const near = [
    [poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), 'fo'],
    [open(oT), 'nf lo'],
    [open(iF), 'nf'],
    [open([oT[0], ...oB, oT[oT.length - 1]]), 'nf sil'],
  ];
  return { far, near };
}

/** Print i tilted th degrees about its near edge, lifted by z, and turned askew in its tray: a sample's world point. */
function world(i, th, z) {
  const cx = i * PITCH + TW / 2,
    cy = OFF[i] + TD / 2,
    s = Math.sin(rad(th)),
    c = Math.cos(rad(th));
  const ys = Math.sin(rad(YAW[i])),
    yc = Math.cos(rad(YAW[i]));
  return (q) => {
    const lx = q.u - PW / 2,
      ly = PD / 2 - (PD - q.v) * c;
    return [
      cx + lx * yc - ly * ys,
      cy + lx * ys + ly * yc,
      PZ + z + (PD - q.v) * s,
    ];
  };
}

/** The tongs' outline, gripping at world point g. */
const tongs = (P, g) =>
  poly(
    TONGS.map(([s, t]) =>
      P(g[0] + s, g[1] + DIR[1] * (t - BITE), g[2] + DIR[2] * (t - BITE)),
    ),
  );

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let lift = value;

  // Fitted to the trays with every print at its highest lift, tongs and all, so nothing leaves the frame.
  const grip = (i, th, z) => world(i, th, z)({ u: PW / 2, v: 0 });
  const C = Cam(45, 0.5, 1.5),
    box = [];
  let ZTOP = 0;
  for (let i = 0; i < N; i++) {
    const x0 = i * PITCH,
      y0 = OFF[i],
      g = grip(i, UP, LMAX),
      t = [g[0], g[1] + DIR[1] * (TL - BITE), g[2] + DIR[2] * (TL - BITE)];
    box.push(
      [x0, y0, 0],
      [x0 + TW, y0, 0],
      [x0, y0 + TD, 0],
      [x0 + TW, y0 + TD, 0],
      ...SHEET.map(world(i, UP, LMAX)),
      t,
    );
    ZTOP = Math.max(ZTOP, t[2]);
  }
  fit(C, box, 200, 166);
  const P = proj(C),
    front = facing(C);

  const g = mk('g', {}, svg),
    prints = [];
  // Back to front: the trays run along x, so each one is nearer than the last.
  for (let i = 0; i < N; i++) {
    const paths = tray(P, front, i);
    for (const [d, cls] of paths.far) mk('path', { d, class: cls }, g);
    const sheet = mk('path', { class: i === 0 ? 'sil hi' : 'sil' }, g),
      frame = mk('path', { class: 'nf lo' }, g);
    for (const [d, cls] of paths.near) mk('path', { d, class: cls }, g);
    prints.push({
      sheet,
      frame,
      a: tween(REST[i][0]),
      z: tween(REST[i][1]),
      drawn: '',
    });
  }
  // One pair of tongs, painted last. It holds print `to`, and when that changes it travels on its own
  // tween from where it was let go (`from`, a world point) to the new print's grip, wherever that is.
  const hold = {
    el: mk('path', { class: 'nf sil' }, g),
    to: 0,
    from: null,
    p: tween(1),
    at: null,
    drawn: '',
  };

  const B = register(stage, (_dt, now) => {
    let moving = !tdone(hold.p, now);
    prints.forEach((p, i) => {
      const th = tval(p.a, now),
        z = tval(p.z, now);
      if (!tdone(p.a, now) || !tdone(p.z, now)) moving = true;
      if (i === hold.to) {
        const q = grip(i, th, z),
          t = tval(hold.p, now);
        hold.at = hold.from ? q.map((v, k) => lerp(hold.from[k], v, t)) : q;
      }
      const key = th.toFixed(2) + ',' + z.toFixed(2);
      if (key === p.drawn) return;
      p.drawn = key;
      const wp = world(i, th, z),
        on = (s) => P(...wp(s));
      p.sheet.setAttribute('d', poly(SHEET.map(on)));
      p.frame.setAttribute('d', poly(FRAME.map(on)));
    });
    const key = hold.at.map((v) => v.toFixed(2)).join(',');
    if (key !== hold.drawn) {
      hold.drawn = key;
      hold.el.setAttribute('d', tongs(P, hold.at));
    }
    return moving;
  });
  bag.add(B.unregister);

  // Hit test (rule 01), on the rim plane, against the trays' REST footprints: the tray the pointer is
  // over, or else the nearest one below it on screen, within the column a lifted print can fill.
  // u = x − y is the screen's x; w = x + y runs down the screen. Nothing here reads a moving value.
  const a0 = P(0, 0, TH),
    a1 = P(1, 1, TH),
    per = (a1[1] - a0[1]) / 2;
  const COL = (a0[1] - P(0, 0, ZTOP)[1]) / per,
    WALL = (P(0, 0, 0)[1] - a0[1]) / per;
  function hit([sx, sy]) {
    const [wx, wy] = unproj(C, sx, sy, TH),
      u = wx - wy,
      w = wx + wy;
    let best = -1,
      bd = Infinity;
    for (let i = 0; i < N; i++) {
      const x0 = i * PITCH,
        y0 = OFF[i],
        x1 = x0 + TW,
        y1 = y0 + TD;
      const lo = Math.max(2 * x0 - u, 2 * y0 + u),
        hi = Math.min(2 * x1 - u, 2 * y1 + u);
      if (lo > hi || w > hi + WALL) continue;
      const d = Math.max(0, lo - w);
      if (d <= COL && d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  let act = -1;
  /** Lifts print a (-1 puts them all back to rest). The stagger spreads out from the tray chosen, or the one let go. */
  function setActive(a, again) {
    if (a === act && !again) return;
    const now = performance.now(),
      from = a >= 0 ? a : act;
    act = a;
    prints.forEach((p, i) => {
      const [th, z] = a < 0 ? REST[i] : i === a ? [UP, lift] : [0, 0];
      const delay = from < 0 ? 0 : Math.abs(i - from) * STEP;
      tset(p.a, th, now, delay);
      tset(p.z, z, now, delay);
      p.sheet.classList.toggle('hi', a < 0 ? i === 0 : i === a);
    });
    const h = Math.max(a, 0);
    if (h !== hold.to) {
      hold.from = hold.at;
      hold.to = h;
      hold.p = tween(0);
      tset(hold.p, 1, now, 0);
    }
    read.textContent =
      a < 0 ? 'rest' : 'print ' + String(a + 1).padStart(2, '0');
    B.wake();
  }

  read.textContent = 'rest';
  bag.add(
    pointer(stage, {
      move: (p) => setActive(hit(p)),
      leave: () => setActive(-1),
    }),
  );
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      lift = v;
      if (act >= 0) setActive(act, true);
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: 'darkroom',
  means:
    'Four developing trays: the one under the pointer lifts its print out of the bath on tongs, and the others settle in turn.',
  rules: [1, 2, 5, 8],
  range: [8, 15, 22],
  mount,
});
