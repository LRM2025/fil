/**
 * Sections: a web page taken apart into its sections, footer, grid, hero and
 * nav, each a thin plate standing on the same footprint, one stacked on the
 * next, so together they are one page. The pointer's x spreads the stack
 * through a spring on the gap; its height picks a section, which takes the
 * bright edge, and its name goes to the read-out. At rest the stack is a
 * little apart and the hero is bright. The slider is the widest gap.
 *
 * The pattern: scrub and pick (the package's Exploded). The pick reads the
 * pointer's height on the page's face plane against the bands of the target
 * gap, never the gap on screen, so a plate moving cannot flip the choice.
 * Dashed drops carry the page's two side edges across each gap; each is
 * painted before the plate above it.
 */
const {
  Cam,
  clamp,
  fillet,
  fit,
  open,
  poly,
  proj,
  rrect,
  seg,
  spring,
  stepS,
  disposer,
  mk,
  pointer,
  register,
} = HL;

const W = 230,
  T = 4,
  R = 4,
  REST = 0.5; // page width, plate thickness, corner radius, the gap's share at rest
const SEC = [
  // bottom to top
  { name: 'footer', h: 18 },
  { name: 'grid', h: 36 },
  { name: 'hero', h: 48 },
  { name: 'nav', h: 14 },
];
const H = SEC.reduce((s, q) => s + q.h, 0);
const BASE = SEC.map((_, i) => SEC.slice(0, i).reduce((s, q) => s + q.h, 0));

/** What is set into section k's face, in (u along the page, v up the plate): { mid, lo }, each a list of [points, closed]. */
function marks(k) {
  const box = (u0, v0, u1, v1, r) => [
    rrect(u0, v0, u1, v1, r, 3).map((q) => [q.u, q.v]),
    true,
  ];
  const line = (u0, u1, v) => [
    [
      [u0, v],
      [u1, v],
    ],
    false,
  ];
  const mid = [],
    lo = [];
  if (k === 0) {
    // footer: four columns of short lines, a heading over each
    for (let c = 0; c < 4; c++) {
      const u = 16 + 56 * c;
      mid.push(line(u, u + 24, 13));
      lo.push(line(u, u + 18, 9), line(u, u + 12, 5));
    }
  } else if (k === 1) {
    // grid: three cards, each a picture and a caption
    for (let c = 0; c < 3; c++) {
      const u = 14 + 70 * c;
      mid.push(box(u, 5, u + 62, 31, 3));
      lo.push(box(u + 5, 16, u + 57, 26, 2), line(u + 5, u + 34, 10.5));
    }
  } else if (k === 2) {
    // hero: a big title in two bars, a line under it, and an image window
    mid.push(
      box(16, 29, 106, 38, 3),
      box(16, 18, 82, 26, 3),
      box(124, 7, 214, 41, 4),
    );
    lo.push(line(16, 64, 11), box(129, 12, 209, 36, 2));
  } else {
    // nav: a brand, a row of short links, and a pill
    mid.push(
      line(14, 34, 7),
      line(120, 134, 7),
      line(142, 156, 7),
      line(164, 174, 7),
      box(186, 3.5, 216, 10.5, 3.5),
    );
  }
  return { mid, lo };
}

/** Each plate's [z0, z1] at gap g: the stack opens about its middle, so it stays centred. */
const layout = (g) =>
  SEC.map((q, i) => {
    const z0 = BASE[i] + (i - 1.5) * g;
    return [z0, z0 + q.h];
  });

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let MAX = value,
    act = -1,
    lastP = null,
    drawn = NaN;
  const e = spring(REST, { eps: 0.002 });

  // Fitted to the widest gap the slider allows, fully spread, so nothing leaves the frame.
  const C = Cam(45, 0.5, 1.08),
    G = 16,
    box = [];
  for (const x of [0, W])
    for (const y of [0, T])
      for (const z of [-1.5 * G, H + 1.5 * G]) box.push([x, y, z]);
  fit(C, box, 200, 166);
  const P = proj(C);

  // Bottom to top, so a plate covers the one under it; each gap's drops go in before the plate above them.
  const g = mk('g', {}, svg);
  const plates = SEC.map((q, i) => {
    const guide = i > 0 ? mk('path', { class: 'nf dash' }, g) : null;
    const grp = mk('g', {}, g);
    const back = mk('path', { class: 'lo' }, grp),
      face = mk('path', { class: 'sil' }, grp);
    const mid = mk('path', { class: 'nf' }, grp),
      lo = mk('path', { class: 'nf lo' }, grp);
    const shape = fillet(
      [
        [0, 0],
        [W, 0],
        [W, q.h],
        [0, q.h],
      ],
      [R, R, R, R],
    );
    return { guide, back, face, mid, lo, shape, m: marks(i) };
  });

  function draw(gap) {
    const L = layout(gap);
    plates.forEach((p, i) => {
      const z0 = L[i][0],
        w = (u, v) => P(u, T, z0 + v);
      p.back.setAttribute('d', poly(p.shape.map(([u, v]) => P(u, 0, z0 + v))));
      p.face.setAttribute('d', poly(p.shape.map(([u, v]) => w(u, v))));
      const path = (list) =>
        list
          .map(([pts, closed]) =>
            (closed ? poly : open)(pts.map(([u, v]) => w(u, v))),
          )
          .join('');
      p.mid.setAttribute('d', path(p.m.mid));
      p.lo.setAttribute('d', path(p.m.lo));
      if (p.guide) {
        const za = L[i - 1][1] - R,
          zb = z0 + R;
        p.guide.setAttribute(
          'd',
          seg(P(0, T, za), P(0, T, zb)) + seg(P(W, T, za), P(W, T, zb)),
        );
      }
    });
  }

  const B = register(stage, (dt) => {
    const moving = stepS(e, dt),
      gap = MAX * e.x;
    if (gap !== drawn) {
      drawn = gap;
      draw(gap);
    }
    return moving;
  });
  bag.add(B.unregister);

  // Hit test (rule 01): the pointer's height on the face plane, its x held within the page, read
  // against the bands of the TARGET gap. The nearest band wins, so the gaps between plates split evenly.
  const o = P(0, T, 0),
    ex = P(1, T, 0),
    ez = P(0, T, 1);
  const ux = [ex[0] - o[0], ex[1] - o[1]],
    uz = [ez[0] - o[0], ez[1] - o[1]];
  const det = ux[0] * uz[1] - ux[1] * uz[0];
  function pick(p) {
    if (!p) return -1;
    const qx = p[0] - o[0],
      qy = p[1] - o[1];
    const x = clamp((qx * uz[1] - qy * uz[0]) / det, 0, W);
    const rx = qx - x * ux[0],
      ry = qy - x * ux[1];
    const z = (rx * uz[0] + ry * uz[1]) / (uz[0] * uz[0] + uz[1] * uz[1]);
    const L = layout(MAX * e.t);
    let best = 0,
      bd = Infinity;
    L.forEach(([z0, z1], i) => {
      const d = Math.max(z0 - z, 0, z - z1);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  function setAct(a) {
    if (a === act) return;
    act = a;
    plates.forEach((p, i) =>
      p.face.classList.toggle('hi', a < 0 ? i === 2 : i === a),
    );
    read.textContent = a < 0 ? 'rest' : SEC[a].name;
    B.wake();
  }
  plates[2].face.classList.add('hi'); // the rest mark: the hero's edge, where the eye starts
  read.textContent = 'rest';

  bag.add(
    pointer(stage, {
      move: (p) => {
        lastP = p;
        e.t = REST + (1 - REST) * clamp((p[0] - 60) / 280, 0, 1);
        setAct(pick(p));
        B.wake();
      },
      leave: () => {
        lastP = null;
        e.t = REST;
        setAct(-1);
        B.wake();
      },
    }),
  );
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => {
      MAX = v;
      drawn = NaN;
      if (lastP) setAct(pick(lastP));
      B.wake();
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: 'sections',
  means:
    "A web page as a stack of its sections: the pointer's x spreads the plates apart, and its height picks one.",
  rules: [1, 4, 5, 8],
  range: [6, 11, 16],
  mount,
});
