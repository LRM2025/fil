import * as E from './edit.js';
import { fileEnd, timeAt } from './speedMap.js';
import { partsOf } from './prompter.js';

/* A camera recording's takes (recNode.js `rec.of: 'camera'`): its node, and any
   takes beside it, each saying what it is in `rec`: `from` the recording's
   node, `part` the script's section it read ({ i, t, n }: its place, its name
   and how many the script has, prompter.js partsOf), `k` its take of that
   section, and `best` the one picked of them. Shared by the server (naming and
   placing a take) and the canvas (the takes by section, and a video of them,
   WorkspaceCanvas.jsx): the best take of each section in the script's order,
   else its last, its quiet start and end trimmed once the video editor has
   measured them (quiet.js). */

/** The section a take's `rec` is of, by name ('' for none). */
export const partKey = (rec) => rec?.part?.t || '';

const isCam = (c) =>
  (c?.type === 'asset' || c?.type == null) && c?.rec?.of === 'camera';
/** The recording node `id` is part of (its own id, or the one its takes
    come from), among canvas items `items` ({ id, c }). */
export function recordingOf(items, id) {
  const n = items.find((x) => x.id === id);
  const from = n?.c?.rec?.from;
  return from && items.some((x) => x.id === from && isCam(x.c)) ? from : id;
}
/** Recording `root`'s takes among `items` ({ id, c }): its node (once it
    has a video) and every take from it. */
export const takesIn = (items, root) =>
  items.filter(
    (x) =>
      isCam(x.c) && x.c.assetId && (x.id === root || x.c.rec.from === root),
  );

/** Recording `root`'s takes by section, in the script's order (takes of
    no section first): [{ key, part, takes, best }], each section's takes
    in order and `best` the one picked, else its last. */
export function takeGroups(items, root) {
  const groups = new Map();
  for (const x of takesIn(items, root)) {
    const key = partKey(x.c.rec);
    if (!groups.has(key))
      groups.set(key, { key, part: key ? x.c.rec.part : null, takes: [] });
    groups.get(key).takes.push(x);
  }
  const order = (x) => Number(x.c.rec.k) || (x.id === root ? 1 : 1e6);
  const out = [...groups.values()].sort(
    (a, b) => (a.part ? a.part.i + 1 : 0) - (b.part ? b.part.i + 1 : 0),
  );
  for (const g of out) {
    g.takes.sort(
      (a, b) =>
        order(a) - order(b) || (Number(a.c.x) || 0) - (Number(b.c.x) || 0),
    );
    g.best = g.takes.find((x) => x.c.rec.best) || g.takes.at(-1);
  }
  return out;
}
/** The takes a video is made of, in order: each section's best (else its
    last). Takes of no section go in only when picked, once there are
    sections; on their own, their best. */
export function pickTakes(groups) {
  const parts = groups.some((g) => g.part);
  return groups
    .filter((g) => g.part || !parts || g.takes.some((x) => x.c.rec.best))
    .map((g) =>
      g.part || !parts ? g.best : g.takes.find((x) => x.c.rec.best),
    );
}

/** The script take `c` (a camera recording node's content) read from, as far as
    it's known: its recording's teleprompter script (`rootOf(id)`: a node's
    content, for the node its takes come from; `docOf(id)`: a document's words),
    just its section's words when it read one. '' when none is. */
export function scriptOfTake(c, rootOf, docOf) {
  const rec = c?.rec;
  if (!rec) return '';
  const own = Object.hasOwn(rec, 'script')
    ? rec.script
    : rootOf(rec.from)?.rec?.script;
  const text = own?.doc ? docOf(own.doc) : own?.text;
  if (!text) return '';
  if (!rec.part) return text;
  return partsOf(text).find((p) => p.t === rec.part.t)?.text || '';
}

/* The quiet at a take's start and end. */
// Kept before the first word and after the last (seconds), and what's
// left alone: quiet ends shorter than this aren't trimmed.
export const TRIM = { lead: 0.25, tail: 0.45, least: 0.4 };
/** Where quiet record `q` (quiet.js) says speech starts and ends in a file
    `len` seconds long: [start, end], or null when nothing's said. */
export function speechOf(q, len = q?.len || 0) {
  if (!q || q.none || !(len > 0)) return null;
  const spans = [];
  for (let i = 0; i + 1 < (q.q?.length || 0); i += 2)
    spans.push([q.q[i], q.q[i + 1]]);
  let a = 0,
    b = len;
  const first = spans[0],
    last = spans.at(-1);
  if (first && first[0] <= 0.05) a = first[1];
  if (last && last[1] >= len - 0.05) b = last[0];
  return b - a > 0.2 ? [a, b] : null;
}
/** Edit `edit` with its takes' (`files`, asset ids) quiet start and end
    trimmed, as quiet records `quiet` (asset → record) say, the story kept
    together: { edit, cut } (`cut` the seconds trimmed in all). */
export function trimTakes(
  edit,
  quiet,
  files,
  { lead = TRIM.lead, tail = TRIM.tail, least = TRIM.least } = {},
) {
  const want = new Set(files);
  let next = edit,
    cut = 0;
  const ids = edit.clips
    .filter((c) => c.kind === 'video' && want.has(c.asset) && !c.ov)
    .sort((a, b) => a.at - b.at)
    .map((c) => c.id);
  for (const id of ids) {
    let c = E.clipOf(next, id);
    const q = quiet[c?.asset];
    const len = q?.len;
    const said = c && speechOf(q, len);
    if (!said) continue;
    const from = c.in || 0;
    // Its start: later into its file, up to just before the first word (at
    // its speed as it goes: speedMap.js).
    const start = Math.max(0, said[0] - lead);
    if (start - from >= least) {
      const before = E.endOf(c) - c.at;
      next = E.trimStory(next, id, 'start', c.at + timeAt(c, start));
      c = E.clipOf(next, id);
      cut += before - (E.endOf(c) - c.at);
    }
    // Its end: just after the last word.
    const end = Math.min(len, said[1] + tail);
    const shownEnd = fileEnd(c);
    if (shownEnd - end >= least) {
      const before = E.endOf(c) - c.at;
      next = E.trimStory(next, id, 'end', c.at + timeAt(c, end));
      c = E.clipOf(next, id);
      cut += before - (E.endOf(c) - c.at);
    }
  }
  return { edit: next, cut: Math.round(cut * 10) / 10 };
}
