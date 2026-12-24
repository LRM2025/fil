/**
 * Board: a low board holding five node tiles in a loose row, each wired to
 * the next by a cable from its port: a prompt, an image, a clip, a model and
 * a page, told apart by what is set into their tops. The tile under the
 * pointer rises and its neighbours ease apart, staggered outwards from it on
 * the lift curve. The slider is the gap the neighbours open.
 *
 * The pattern: discrete items (Riffle's). Tweens, a stagger by distance, and
 * a hit test on the tiles' rest centres along the screen's x, which lifting
 * never changes, so a tile rising under the pointer cannot flip the choice.
 */
const {
  Cam,
  clamp,
  facing,
  fit,
  open,
  poly,
  proj,
  rings,
  prism,
  ringAt,
  rrect,
  circ,
  seg,
  tween,
  tset,
  tval,
  tdone,
  disposer,
  mk,
  solid,
  put,
  flatDot,
  place,
  pointer,
  register,
} = HL;

const N = 5,
  TW = 36,
  TD = 32,
  TH = 7,
  PITCH = 50,
  R = 7,
  B = 1.5,
  LIFT = 15,
  STEP = 45;
const OFF = [6, -8, 4, -6, 2]; // the loose row: each tile's y at rest
const KIND = ['prompt', 'image', 'clip', 'model', 'page'];
const X0 = -18,
  X1 = (N - 1) * PITCH + TW + 18,
  Y0 = -24,
  Y1 = TD + 24,
  BH = 5;
const FALL = [0, 1, 0.6, 0.34, 0.22]; // how far a neighbour moves, by distance from the tile chosen

/** What is set into tile k's top, in its own u (along x) and v (along y): [points, closed] pairs. */
function marks(k) {
  const screen = (i) => [
    rrect(5, 5, TW - 5, TD - i, 2.5, 3).map((q) => [q.u, q.v]),
    true,
  ];
  if (k === 0)
    return [8, 14, 20].map((v, i) => [
      [
        [6, v],
        [i === 2 ? TW - 14 : TW - 6, v],
      ],
      false,
    ]);
  if (k === 1) return [screen(5)];
  if (k === 2)
    return [
      screen(11),
      ...[10, 18, 26].map((u) => [
        [
          [u - 1.5, TD - 7],
          [u + 1.5, TD - 7],
        ],
        false,
      ]),
    ];
  if (k === 3)
    return [[circ(10, 20).map((q) => [TW / 2 + q.u, TD / 2 + q.v]), true]];
  return [
    screen(5),
    [
      [
        [8, 10],
        [TW - 8, 10],
      ],
      false,
    ],
  ];
}

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let gap = value;

  // Fitted to the board with the end tiles pushed out and one tile up, so nothing leaves the frame.
  const C = Cam(45, 0.5, 1.3);
  fit(
    C,
    [
      [X0, Y0, -BH],
      [X1, Y1, -BH],
      [X1, Y0, 0],
      [X0, Y1, 0],
      [X0, Y0, TH + LIFT],
      [X1, Y1, TH + LIFT],
    ],
    200,
    166,
  );
  const P = proj(C),
    front = facing(C);

  const g = mk('g', {}, svg);
  const [bOut, bIn] = rings(X0, Y0, X1, Y1, 12, 2);
  put(solid(g), prism(P, front, bOut, bIn, -BH, 0));

  // cables lie on the board under the tiles, which cover their ends
  const cables = [];
  for (let i = 0; i < N - 1; i++)
    cables.push(mk('path', { class: 'nf lo' }, g));

  const tiles = [];
  for (let i = 0; i < N; i++) {
    const s = solid(g);
    const top = mk('path', { class: 'nf lo' }, s.g);
    // the out port; the first tile's is the rest mark, where the eye starts
    const port =
      i < N - 1 ? flatDot(s.g, C, 1.7, i === 0 ? 'dot' : 'dot off') : null;
    tiles.push({ s, top, port, x: tween(0), z: tween(0), drawn: null });
  }

  const at = (i, t) => ({ x: i * PITCH + t.dx, y: OFF[i], z: t.dz });
  const outPort = (q) => [q.x + TW, q.y + TD / 2, q.z + TH / 2];
  const inPort = (q) => [q.x, q.y + TD / 2, q.z + TH / 2];

  function drawTile(i, q) {
    const t = tiles[i],
      [ring, inner] = rings(q.x, q.y, q.x + TW, q.y + TD, R, B);
    put(t.s, prism(P, front, ring, inner, q.z, q.z + TH));
    const w = (u, v) => P(q.x + u, q.y + v, q.z + TH);
    t.top.setAttribute(
      'd',
      marks(i)
        .map(([pts, closed]) =>
          (closed ? poly : open)(pts.map(([u, v]) => w(u, v))),
        )
        .join(''),
    );
    if (t.port) place(t.port, P(...outPort(q)));
  }

  /** A cable from tile i's port to tile i + 1's, sagging onto the board between them. */
  function drawCable(i, a, b) {
    const A = outPort(a),
      Bp = inPort(b),
      pts = [];
    for (let k = 0; k <= 12; k++) {
      const s = k / 12,
        sag = Math.sin(Math.PI * s);
      pts.push(
        P(
          A[0] + (Bp[0] - A[0]) * s,
          A[1] + (Bp[1] - A[1]) * s,
          (A[2] + (Bp[2] - A[2]) * s) * (1 - sag) + 0.4 * sag,
        ),
      );
    }
    cables[i].setAttribute('d', open(pts));
  }

  const B2 = register(stage, (_dt, now) => {
    let moving = false,
      changed = false;
    const poses = tiles.map((t, i) => {
      const q = at(i, { dx: tval(t.x, now), dz: tval(t.z, now) });
      if (!tdone(t.x, now) || !tdone(t.z, now)) moving = true;
      const key = q.x.toFixed(2) + ',' + q.z.toFixed(2);
      if (key !== t.drawn) {
        t.drawn = key;
        drawTile(i, q);
        changed = true;
      }
      return q;
    });
    if (changed)
      for (let i = 0; i < N - 1; i++) drawCable(i, poses[i], poses[i + 1]);
    return moving;
  });
  bag.add(B2.unregister);

  // Hit test (rule 01): the tile whose rest centre is nearest the pointer's screen x, inside the board's
  // screen band. Lifting moves a tile only up the screen, so its x never leaves the pointer.
  const centres = tiles.map(
    (_, i) => P(i * PITCH + TW / 2, OFF[i] + TD / 2, TH)[0],
  );
  const corners = [
    [X0, Y0, -BH],
    [X1, Y0, 0],
    [X1, Y1, -BH],
    [X0, Y1, 0],
    [X0, Y0, TH + LIFT],
    [X1, Y1, TH + LIFT],
  ].map((p) => P(...p));
  const minX = Math.min(...corners.map((p) => p[0])),
    maxX = Math.max(...corners.map((p) => p[0]));
  const minY = Math.min(...corners.map((p) => p[1])),
    maxY = Math.max(...corners.map((p) => p[1]));
  function hit([x, y]) {
    if (x < minX || x > maxX || y < minY || y > maxY) return -1;
    let best = 0;
    centres.forEach((c, i) => {
      if (Math.abs(c - x) < Math.abs(centres[best] - x)) best = i;
    });
    return best;
  }

  let act = -1;
  function setActive(a) {
    if (a === act) return;
    const now = performance.now(),
      from = a >= 0 ? a : act;
    act = a;
    tiles.forEach((t, i) => {
      const d = Math.abs(i - (a < 0 ? from : a));
      const shift =
        a < 0 || i === a
          ? 0
          : Math.sign(i - a) * gap * FALL[clamp(d, 0, N - 1)];
      tset(t.x, shift, now, Math.abs(i - from) * STEP);
      tset(t.z, i === a ? LIFT : 0, now, Math.abs(i - from) * STEP);
      t.s.sil.classList.toggle('hi', i === a);
      if (t.port)
        t.port.setAttribute(
          'class',
          'dot ' + (i === a || (a < 0 && i === 0) ? '' : 'off'),
        );
    });
    read.textContent = a < 0 ? 'rest' : KIND[a];
    B2.wake();
  }

  bag.add(
    pointer(stage, {
      move: (p) => setActive(hit(p)),
      leave: () => setActive(-1),
    }),
  );
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      gap = v;
      if (act >= 0) {
        const a = act;
        act = -1;
        setActive(a);
      }
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: 'board',
  means:
    'Five node tiles wired in a row on a board: the one under the pointer rises, and its neighbours ease apart in turn.',
  rules: [1, 2, 4, 8],
  range: [6, 11, 16],
  mount,
});
