import { backgroundOf, figureMask, figuresOf, viewNames } from './concept.js';

/* A turnaround checked before a 3D run is paid for: measured, exactly, on its
   pixels (RGBA), for the review before a 3D run (server/review.js) and the
   planner that crops its views for Tripo (server/plan3d.js). Judging the
   picture by eye misses sheets whose two profiles face the same way and views
   drawn mirrored, and a bad sheet wastes 62 to 165 cents. What it measures: the
   views (concept.js finds them), which way each profile faces (by its feet:
   toes reach past the leg toward the front), views at different sizes or not
   standing on one line, a view cut off at the picture's edge, views joined (a
   ground line, a shadow, touching figures), a shadow under the feet, and arms
   held against the body. */

const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const SIDES = {
  right: 'right side',
  left: 'left side',
  front: 'front',
  back: 'back',
};

/** How wide figure `f` reaches in rows y0..y1 (its leftmost to rightmost). */
function reach(mask, w, f, y0, y1) {
  let lo = Infinity,
    hi = -Infinity;
  for (
    let y = Math.max(f.y0, Math.floor(y0));
    y < Math.min(f.y1, Math.ceil(y1));
    y++
  )
    for (let x = f.x0; x < f.x1; x++)
      if (mask[y * w + x]) {
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
  return hi < lo ? 0 : hi - lo + 1;
}
/** The share of rows y0..y1 of figure `f` that are one piece across (no
    gap of background `gap` pixels wide between two parts of it). */
function onePiece(mask, w, f, y0, y1, gap) {
  let rows = 0,
    one = 0;
  for (
    let y = Math.max(f.y0, Math.floor(y0));
    y < Math.min(f.y1, Math.ceil(y1));
    y++
  ) {
    let runs = 0,
      inRun = false,
      empty = gap;
    for (let x = f.x0; x < f.x1; x++) {
      if (mask[y * w + x]) {
        if (!inRun && empty >= gap) runs++;
        inRun = true;
        empty = 0;
      } else {
        inRun = false;
        empty++;
      }
    }
    if (!runs) continue;
    rows++;
    if (runs === 1) one++;
  }
  return rows ? one / rows : 0;
}

/** How far figure `f` reaches either side, in rows y0..y1: [lo, hi]. */
function span(mask, w, f, y0, y1) {
  let lo = Infinity,
    hi = -Infinity;
  for (
    let y = Math.max(f.y0, Math.floor(y0));
    y < Math.min(f.y1, Math.ceil(y1));
    y++
  )
    for (let x = f.x0; x < f.x1; x++)
      if (mask[y * w + x]) {
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
  return hi < lo ? null : [lo, hi];
}
/** Which way a figure in profile faces, by its feet: the toes reach
    further in front of the ankles than the heels reach behind them.
    'right' (toward the picture's right edge), 'left', or null when it
    can't be told (a front or back view, feet hidden by a robe). */
export function facingOf(mask, w, f) {
  const H = f.y1 - f.y0;
  const feet = span(mask, w, f, f.y1 - H * 0.045, f.y1);
  const ankles = span(mask, w, f, f.y0 + H * 0.84, f.y0 + H * 0.9);
  if (!feet || !ankles) return null;
  const mid = (ankles[0] + ankles[1]) / 2;
  const d = (feet[1] - mid - (mid - feet[0])) / H;
  return Math.abs(d) < 0.03 ? null : d > 0 ? 'right' : 'left';
}

/** The sheet as a 3D run would get it: { plain, views: [{ name, box,
    faces }], problems (each a sentence, worth fixing before spending),
    facts (what's measured, in words) }. */
export function sheetCheck(px, w, h, { character = true } = {}) {
  const bg = backgroundOf(px, w, h);
  if (!bg)
    return {
      plain: false,
      views: [],
      problems: [],
      facts: ['it has no plain background, so its views can’t be measured'],
    };
  const mask = figureMask(px, w, h, bg);
  const figs = figuresOf(mask, w, h);
  const problems = [];
  const facts = [];
  if (!figs.length)
    return {
      plain: true,
      views: [],
      problems: ['nothing stands out from its background'],
      facts,
    };
  const names = viewNames(figs.length);
  const views = figs
    .slice(0, 4)
    .map((box, i) => ({ name: names[i], box, faces: facingOf(mask, w, box) }));
  const nth = (i) => `the ${ORDER[i] || `#${i + 1}`} figure from the left`;
  const label = (v, i) => `${nth(i)} (${SIDES[v.name]})`;
  facts.push(
    `${figs.length === 1 ? 'one figure' : `${figs.length} figures side by side`}${figs.length > 1 ? `, read as ${views.map((v) => SIDES[v.name]).join(', ')}` : ''}`,
  );
  if (figs.length > 4)
    problems.push(
      `it has ${figs.length} figures: a turnaround has three or four views of one subject`,
    );
  // Joined: one figure as wide as most of a wide picture.
  const wide = figs.find((f) => f.x1 - f.x0 > w * 0.75 && w > h * 1.3);
  if (wide)
    problems.push(
      'its views seem joined into one (a ground line, a shadow or figures touching): they need clear space between them',
    );
  // Profiles: which way each faces, and two facing the same way.
  const sides = views.filter((v) => v.name === 'right' || v.name === 'left');
  for (const v of sides) {
    const i = views.indexOf(v);
    facts.push(
      v.faces
        ? `${label(v, i)} faces the ${v.faces} edge, by its feet`
        : `${label(v, i)}: which way it faces can't be told from its feet`,
    );
  }
  if (sides.length === 2 && sides[0].faces && sides[0].faces === sides[1].faces)
    problems.push(
      `both side views face the ${sides[0].faces} edge: one of them should face the other way, or Tripo gets the same side twice`,
    );
  // Sizes and the line they stand on (views of one subject at one scale).
  if (figs.length > 1 && !wide) {
    const tall = figs.map((f) => f.y1 - f.y0);
    const most = Math.max(...tall);
    figs.forEach((f, i) => {
      const k = (f.y1 - f.y0) / most;
      if (k < 0.94 && i < 4)
        problems.push(
          `${label(views[i], i)} is ${Math.round((1 - k) * 100)}% shorter than the tallest: the views should be one size`,
        );
    });
    const feet = figs.map((f) => f.y1);
    if (Math.max(...feet) - Math.min(...feet) > h * 0.03)
      problems.push(
        'the views don’t stand on one line (their feet are at different heights)',
      );
  }
  // Cut off at the picture's edge.
  views.forEach((v, i) => {
    const f = v.box;
    const cut = [
      f.y0 <= 1 && 'top',
      f.y1 >= h - 1 && 'bottom',
      f.x0 <= 1 && 'left',
      f.x1 >= w - 1 && 'right',
    ].filter(Boolean);
    if (cut.length)
      problems.push(
        `${label(v, i)} is cut off at the ${cut.join(' and ')} edge`,
      );
  });
  if (character) {
    // A shadow or the ground under the feet: far wider than the legs.
    views.forEach((v, i) => {
      const f = v.box;
      const H = f.y1 - f.y0;
      const floor = reach(mask, w, f, f.y1 - H * 0.015, f.y1);
      const shins = reach(mask, w, f, f.y0 + H * 0.86, f.y0 + H * 0.9);
      if (shins && floor > shins * 1.6 && floor > H * 0.25)
        problems.push(
          `${label(v, i)} has a shadow or ground under its feet: Tripo may model it as a floor`,
        );
    });
    // Arms held against the body, from the front (unless they're held out).
    const front = views.find((v) => v.name === 'front');
    if (front) {
      const f = front.box;
      const H = f.y1 - f.y0;
      const out = reach(mask, w, f, f.y0 + H * 0.15, f.y0 + H * 0.35) > H * 0.7;
      if (
        !out &&
        onePiece(
          mask,
          w,
          f,
          f.y0 + H * 0.3,
          f.y0 + H * 0.5,
          Math.max(2, Math.round(H * 0.006)),
        ) > 0.8
      )
        problems.push(
          'the front view’s arms touch its body: a rig may fuse them to it, and the arms can’t be posed apart cleanly',
        );
    }
  }
  return {
    plain: true,
    views: views.map(({ name, box, faces }) => ({
      name,
      box,
      ...(faces ? { faces } : {}),
    })),
    problems,
    facts,
  };
}

/** The check in words, for a review or a planner: what's measured, then
    what to fix. */
export function sheetWords(c) {
  const lines = [...c.facts];
  if (c.problems.length)
    lines.push(`to fix before modelling: ${c.problems.join('; ')}`);
  else if (c.views.length > 1)
    lines.push(
      'nothing measured is wrong: views apart, one size, on one line, nothing cut off',
    );
  return lines.join('. ') + '.';
}
