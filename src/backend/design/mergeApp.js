import { modulesOf, withModule, dataOf } from '../reactApp.js';

/* A newer version of a React app, saved elsewhere (another tab, an agent),
   brought into the copy open here a module at a time. A module changed on only
   one side takes that side's. One changed on both takes each side's lines, when
   they changed different lines; when they changed the same ones, the change
   made here, the later one, stays, and the module is named in `clash` (theirs
   stays in the version history). What's outside the modules (packages, the
   app's data) goes the same way, line by line, and is `settings` in `clash`
   when both changed the same lines of it. A branch merged into the app
   (ReactEditor's mergeBranch) is `mine` here, so the branch's lines are the
   ones that stay. */

const mapOf = (text) => new Map(modulesOf(text).map((m) => [m.path, m.code]));
const shellOf = (text, map) => {
  let s = text;
  for (const path of map.keys()) s = withModule(s, path, null);
  return s.replace(/\s+/g, ' ').trim();
};
// The file with each module's code a mark of its path, so what's outside the
// modules merges line by line, the modules staying where they're written.
const MARK = '\u0000';
const marked = (text, map) => {
  let s = text;
  for (const path of map.keys()) s = withModule(s, path, MARK + path);
  return s;
};

/** Which lines of `b` are the same in `a` (in order): a Map of b's line to
    a's; null when the two are too long to compare. */
function sameLines(a, b) {
  if (a.length * b.length > 4e6) return null;
  const w = b.length + 1;
  const t = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      t[i * w + j] =
        a[i] === b[j]
          ? t[(i + 1) * w + j + 1] + 1
          : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out = new Map();
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) out.set(i++, j++);
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
    else j++;
  }
  return out;
}
/** What `a` did to base lines `o` (`same`: sameLines): the lines it kept,
    and what it put in before each base line (or at the end, `o.length`). */
function editsOf(o, a, same) {
  const ins = new Map();
  let prev = -1;
  for (const [x, y] of same) {
    if (y > prev + 1) ins.set(x, a.slice(prev + 1, y).join('\n'));
    prev = y;
  }
  if (a.length > prev + 1) ins.set(o.length, a.slice(prev + 1).join('\n'));
  return { keep: new Set(same.keys()), ins };
}
/** A module changed on both sides, line by line: each side's changed lines,
    where they changed different ones; null when both changed the same place
    differently. */
export function mergeLines(base, mine, next) {
  const o = base.split('\n'),
    a = mine.split('\n'),
    b = next.split('\n');
  const ma = sameLines(o, a),
    mb = sameLines(o, b);
  if (!ma || !mb) return null;
  const A = editsOf(o, a, ma),
    B = editsOf(o, b, mb);
  const out = [];
  for (let g = 0; g <= o.length; g++) {
    const ia = A.ins.get(g),
      ib = B.ins.get(g);
    if (ia != null && ib != null && ia !== ib) return null;
    if (ia != null || ib != null) out.push(ia ?? ib);
    if (g < o.length && A.keep.has(g) && B.keep.has(g)) out.push(o[g]);
  }
  return out.join('\n');
}

/** `mine` with what `next` changed from `base`: { text, clash (module paths) }. */
export function mergedApp(base, mine, next) {
  if (mine === base || mine === next) return { text: next, clash: [] };
  if (next === base) return { text: mine, clash: [] };
  const b = mapOf(base),
    m = mapOf(mine),
    n = mapOf(next);
  const sb = shellOf(base, b),
    sm = shellOf(mine, m),
    sn = shellOf(next, n);
  const clash = [];
  // The outside from whichever changed it; when both did, each side's lines,
  // or theirs when both changed the same ones.
  let out = sm !== sb && sn === sb ? mine : next;
  if (sm !== sb && sn !== sb && sm !== sn) {
    const lines = mergeLines(marked(base, b), marked(mine, m), marked(next, n));
    if (lines != null) out = lines;
    else clash.push('settings');
  }
  const at = mapOf(out);
  for (const path of new Set([...b.keys(), ...m.keys(), ...n.keys()])) {
    const vb = b.get(path),
      vm = m.get(path),
      vn = n.get(path);
    let want;
    if (vm === vb) want = vn;
    else if (vn === vb || vm === vn) want = vm;
    else {
      // Both changed it: line by line where they changed different lines.
      const lines =
        vb != null && vm != null && vn != null ? mergeLines(vb, vm, vn) : null;
      want = lines ?? vm;
      if (lines == null) clash.push(path);
    }
    if (want !== at.get(path)) out = withModule(out, path, want ?? null);
  }
  return { text: out, clash };
}

/** Where app `text`'s data differs from app `was`'s, as the dot paths of its
    words and numbers (site.intro, features.0.title): what a branch changed
    in it, to go on into the data files the app is built from. */
export function dataChanges(was, text) {
  const out = [];
  const walk = (a, b, path) => {
    if (out.length >= 200) return;
    if (typeof b === 'string' || typeof b === 'number') {
      if (a !== b && path) out.push(path);
    } else if (b && typeof b === 'object')
      for (const k of Object.keys(b))
        walk(a?.[k], b[k], path ? `${path}.${k}` : k);
  };
  walk(dataOf(was) || {}, dataOf(text) || {}, '');
  return out;
}
