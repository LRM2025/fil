/* What changed in a page since an earlier version of it, as a unified
   diff. The Design agent sends a page once, the version a conversation
   with it started from, and Claude keeps it in its cache; each message
   after that sends only this diff, which turns that version into the page
   as it is now (the agent's own edits and the person's in between). It's
   checked: applied to the earlier version it gives the page back byte for
   byte, or there's none and the page goes whole. */

// Lines of context around a change.
const CONTEXT = 3;
// Past these the page goes whole again: its earlier version plus what
// changed would be about as long, and harder to follow.
export const DELTA_SHARE = 0.3;
export const DELTA_HUNKS = 40;
// The most lines changed, and on a page, worked through.
const MOST_CHANGED = 1500;
const MAX_LINES = 30000;

/** The shortest edit script from `a` to `b` (lists of lines): each line
    kept ('='), removed ('-') or added ('+'), in order (Myers' diff, each
    round's frontier kept for the way back). Null past `most` changed
    lines. */
function diffLines(a, b, most) {
  const n = a.length,
    m = b.length;
  const max = Math.min(n + m, most);
  const off = max + 1;
  const v = new Int32Array(2 * max + 3).fill(-1);
  v[off + 1] = 0;
  const trace = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])
          ? v[off + k + 1]
          : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) (x++, y++);
      v[off + k] = x;
      if (x >= n && y >= m) return back(trace, a, b, n, m);
    }
  }
  return null;
}
function back(trace, a, b, x, y) {
  const ops = [];
  for (let d = trace.length - 1; d >= 0; d--) {
    const t = trace[d];
    const at = (k) => t[k + d + 1];
    const k = x - y;
    const prevK =
      k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = at(prevK),
      prevY = prevX - prevK;
    while (x > prevX && y > prevY) (ops.push(['=', a[--x]]), --y);
    if (d > 0) ops.push(x === prevX ? ['+', b[--y]] : ['-', a[--x]]);
  }
  return ops.reverse();
}

/** `before` (a page's text) with `hunks` applied: each { at, lines }, `at`
    the hunk's first line in `before` (from 0) and each line ' ' kept, '-'
    removed or '+' added. Null when one doesn't fit. */
export function applyDelta(before, hunks) {
  const a = String(before).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  for (const h of hunks) {
    if (h.at < i || h.at > a.length) return null;
    out.push(...a.slice(i, h.at));
    i = h.at;
    for (const l of h.lines) {
      const mark = l[0],
        text = l.slice(1);
      if (mark === '+') out.push(text);
      else if (a[i] !== text) return null;
      else (mark === ' ' && out.push(text), i++);
    }
  }
  return [...out, ...a.slice(i)].join('\n');
}

/** The diff that makes `after` from `before` (a page's text, then and
    now): its hunks ({ at, lines }, as applyDelta takes them). [] when
    nothing changed; null when it would be too many or too long
    (DELTA_HUNKS, DELTA_SHARE of the page) or wouldn't give `after` back
    exactly. */
export function pageDelta(before, after) {
  const a = String(before ?? '').replace(/\r\n?/g, '\n'),
    b = String(after ?? '').replace(/\r\n?/g, '\n');
  if (a === b) return [];
  const al = a.split('\n'),
    bl = b.split('\n');
  if (al.length > MAX_LINES || bl.length > MAX_LINES) return null;
  // What's the same at the top and the bottom isn't worked through.
  let top = 0;
  while (top < al.length && top < bl.length && al[top] === bl[top]) top++;
  let end = 0;
  while (
    end < al.length - top &&
    end < bl.length - top &&
    al[al.length - 1 - end] === bl[bl.length - 1 - end]
  )
    end++;
  const mid = diffLines(
    al.slice(top, al.length - end),
    bl.slice(top, bl.length - end),
    MOST_CHANGED,
  );
  if (!mid) return null;
  const ops = [
    ...al.slice(0, top).map((l) => ['=', l]),
    ...mid,
    ...al.slice(al.length - end).map((l) => ['=', l]),
  ];
  // Hunks: each run of changes with CONTEXT kept lines on either side,
  // runs that close joined.
  const ranges = [];
  for (let p = 0; p < ops.length; p++) {
    if (ops[p][0] === '=') continue;
    let q = p;
    while (q + 1 < ops.length && ops[q + 1][0] !== '=') q++;
    const from = Math.max(0, p - CONTEXT),
      to = Math.min(ops.length - 1, q + CONTEXT);
    const last = ranges.at(-1);
    if (last && from <= last[1] + 1) last[1] = to;
    else ranges.push([from, to]);
    p = q;
  }
  // Where each step is in `before`.
  const lineAt = [];
  let n = 0;
  for (const o of ops) (lineAt.push(n), o[0] !== '+' && n++);
  const hunks = ranges.map(([f, t]) => ({
    at: lineAt[f],
    lines: ops.slice(f, t + 1).map(([o, l]) => (o === '=' ? ' ' : o) + l),
  }));
  if (hunks.length > DELTA_HUNKS) return null;
  if (applyDelta(a, hunks) !== b) return null;
  const size = hunks.reduce(
    (n, x) => n + x.lines.reduce((s, l) => s + l.length + 1, 0),
    0,
  );
  return size > b.length * DELTA_SHARE ? null : hunks;
}

/** `hunks` as a unified diff, its line numbers those of the page before
    (from 1) and after. */
export function deltaText(hunks) {
  let shift = 0;
  return hunks
    .map((h) => {
      const old = h.lines.filter((l) => l[0] !== '+').length,
        now = h.lines.filter((l) => l[0] !== '-').length;
      const head = `@@ -${h.at + 1},${old} +${h.at + 1 + shift},${now} @@`;
      shift += now - old;
      return [head, ...h.lines].join('\n');
    })
    .join('\n');
}
