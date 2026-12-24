/* Two sets of changes to one deck put together: what the Slides editor
   changed since the version it's on (`base`), on top of a version saved
   from it elsewhere meanwhile (an agent's write_file, the deck Agent, another
   tab). Slides and their elements go by id, and each field on its own, so one
   side's new slide and the other's moved picture both stay. Where both changed
   the same field, the editor's (`ours`) is kept, as Design's mergeDoc.js keeps
   this copy's. */

// A value's JSON, once per object: decks are never changed in place.
const seen = new WeakMap();
const json = (v) => {
  if (!v || typeof v !== 'object') return JSON.stringify(v);
  let s = seen.get(v);
  if (s == null) seen.set(v, (s = JSON.stringify(v)));
  return s;
};
const same = (a, b) => a === b || json(a) === json(b);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** One value as it was (`b`) and as each side has it (`t` theirs, `o`
    ours): the side that changed it, objects field by field, and ours where
    both changed it (counted in `n`). */
function pick(b, t, o, n) {
  if (same(o, b)) return t;
  if (same(t, b) || same(t, o)) return o;
  if (isObj(b) && isObj(t) && isObj(o)) return fields(b, t, o, n);
  // A list as long on every side (a table's rows and cells, a chart's
  // numbers): place by place, so each side's cell stays, unless anything in
  // it changed on both sides (a column added there, a cell typed here),
  // when ours is kept whole rather than one side's cell under the other's
  // column.
  if (
    Array.isArray(b) &&
    Array.isArray(t) &&
    Array.isArray(o) &&
    b.length === t.length &&
    b.length === o.length
  ) {
    const m = { clashes: 0 };
    const out = b.map((x, i) => pick(x, t[i], o[i], m));
    if (!m.clashes) return out;
  }
  n.clashes++;
  return o;
}
/** An object's fields put together, in theirs' order (so a deck that comes
    out as theirs reads the same), `lists` merging the fields that hold
    things with ids. */
function fields(b = {}, t = {}, o = {}, n, lists = null) {
  const out = {};
  for (const k of new Set([
    ...Object.keys(t),
    ...Object.keys(o),
    ...Object.keys(b),
  ])) {
    const v = lists?.[k]
      ? lists[k](b[k] || [], t[k] || [], o[k] || [])
      : pick(b[k], t[k], o[k], n);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
/** Whether `side` has the things it shares with `b` in another order. */
function moved(b, side) {
  const was = new Set(b);
  const kept = new Set(side.filter((id) => was.has(id)));
  return (
    b.filter((id) => kept.has(id)).join('\n') !==
    side.filter((id) => kept.has(id)).join('\n')
  );
}
/** The order of a list of things with ids: the side that reordered it
    (ours if both did), with the other's new ones each after the one before
    it there. */
function order(b, t, o) {
  const lead = moved(b, o) ? o : t;
  const other = lead === o ? t : o;
  const out = [...lead];
  const at = new Set(out);
  other.forEach((id, i) => {
    if (at.has(id)) return;
    let j = i - 1;
    while (j >= 0 && !at.has(other[j])) j--;
    out.splice(j < 0 ? 0 : out.indexOf(other[j]) + 1, 0, id);
    at.add(id);
  });
  return out;
}
/** Lists of things with ids (slides, a slide's elements) put together:
    `item` merges one both sides have. A thing one side took out goes,
    unless the other changed it meanwhile: nothing done on either side is
    lost. */
function byIds(b, t, o, item, n) {
  const B = new Map(b.map((x) => [x.id, x]));
  const T = new Map(t.map((x) => [x.id, x]));
  const O = new Map(o.map((x) => [x.id, x]));
  const kept = new Map();
  for (const id of new Set([...T.keys(), ...O.keys()])) {
    const bx = B.get(id);
    const tx = T.get(id);
    const ox = O.get(id);
    let v;
    if (!bx) v = tx && ox ? pick(undefined, tx, ox, n) : tx || ox;
    else if (!tx) v = same(ox, bx) ? null : ox;
    else if (!ox) v = same(tx, bx) ? null : tx;
    else v = item(bx, tx, ox);
    if (v) kept.set(id, v);
  }
  const ids = (l) => l.map((x) => x.id);
  return order(ids(b), ids(t), ids(o))
    .filter((id) => kept.has(id))
    .map((id) => kept.get(id));
}

/** Deck `ours` (the editor's, from `base`) on top of `theirs` (saved from
    `base` elsewhere): { deck, clashes } (how many fields both changed,
    ours kept). Slide by slide, so a long deck with an edit or two is
    quick to go through (an undo step at a time, as useDeck.js does). */
export function mergeDeck(base, theirs, ours) {
  const n = { clashes: 0 };
  if (!base || !theirs || ours === base)
    return { deck: theirs || ours, clashes: 0 };
  if (theirs === base || theirs === ours) return { deck: ours, clashes: 0 };
  const els = (b, t, o) => byIds(b, t, o, (x, y, z) => pick(x, y, z, n), n);
  const slide = (b, t, o) =>
    same(o, b) ? t : same(t, b) || same(t, o) ? o : fields(b, t, o, n, { els });
  const deck = fields(base, theirs, ours, n, {
    slides: (b, t, o) => byIds(b, t, o, slide, n),
  });
  return { deck, clashes: n.clashes };
}
