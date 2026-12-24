/* Combining shapes in the Design tab, as Figma's boolean operations do:
   Union, Subtract (the shapes above cut out of the bottom one), Intersect
   and Exclude, with Clipper (src/vendor/clipper, loaded only when shapes
   are combined). Shapes come in as polygons (pathData.js flatten) in one
   coordinate space, the bottom one first; what comes back is path data,
   holes going the other way round, so it fills right with either fill
   rule. Pure but for loadClipper. */

/** Clipper from its source text (clipper.js, a CommonJS module), with no
    globals of the page's set, and its alert (for shapes it can't take) a
    thrown error, so the editor says so in its own words. */
export function clipperFrom(src) {
  const module = { exports: {} };
  const thrown = (message) => {
    throw new Error(String(message));
  };
  new Function('module', 'exports', 'document', 'window', 'alert', src)(
    module,
    module.exports,
    undefined,
    undefined,
    thrown,
  );
  return module.exports;
}

let lib = null;
/** Clipper, loaded once. */
export async function loadClipper() {
  if (!lib) {
    const { default: src } =
      await import('../../vendor/clipper/clipper.js?raw');
    lib = clipperFrom(src);
  }
  return lib;
}

export const BOOLEANS = [
  ['union', 'Union'],
  ['subtract', 'Subtract'],
  ['intersect', 'Intersect'],
  ['exclude', 'Exclude'],
];

// Clipper works in whole numbers: points this many times finer.
const SCALE = 1000;

/** Shapes (`shapes`: [{ polys: [[[x, y]…]…], evenOdd }], the bottom one
    first) combined by `op` ('union', 'subtract', 'intersect' or
    'exclude'): polygons, [[[x, y]…]…], none when nothing's left. */
export function combine(C, op, shapes) {
  const ints = (polys) =>
    polys
      .filter((p) => p.length > 2)
      .map((p) =>
        p.map(([x, y]) => ({
          X: Math.round(x * SCALE),
          Y: Math.round(y * SCALE),
        })),
      );
  const run = (
    type,
    a,
    b,
    fa = C.PolyFillType.pftNonZero,
    fb = C.PolyFillType.pftNonZero,
  ) => {
    const c = new C.Clipper();
    c.AddPaths(a, C.PolyType.ptSubject, true);
    if (b) c.AddPaths(b, C.PolyType.ptClip, true);
    const out = new C.Paths();
    c.Execute(type, out, fa, fb);
    return out;
  };
  const T = C.ClipType;
  // Each shape as it fills (its own holes, by its own fill rule).
  const own = shapes.map((s) =>
    run(
      T.ctUnion,
      ints(s.polys),
      null,
      s.evenOdd ? C.PolyFillType.pftEvenOdd : C.PolyFillType.pftNonZero,
    ),
  );
  const type = {
    union: T.ctUnion,
    subtract: T.ctDifference,
    intersect: T.ctIntersection,
    exclude: T.ctXor,
  }[op];
  if (type == null || !own.length) return [];
  let acc = own[0];
  // Subtract cuts every shape above out of the bottom one; the others go
  // one shape at a time.
  if (op === 'subtract') acc = run(type, acc, own.slice(1).flat());
  else for (const next of own.slice(1)) acc = run(type, acc, next);
  const clean = C.Clipper.CleanPolygons(acc, SCALE * 0.02);
  return clean
    .filter((p) => p.length > 2)
    .map((p) => p.map((q) => [q.X / SCALE, q.Y / SCALE]));
}

const f = (n) => {
  const v = Math.round(n * 100) / 100;
  return String(Object.is(v, -0) ? 0 : v);
};
/** Polygons as path data, each closed. */
export const polysPath = (polys) =>
  polys
    .map((p) => `M${p.map((q) => `${f(q[0])} ${f(q[1])}`).join('L')}Z`)
    .join('');
