/* The library model that best answers words (the agent's add_asset, "a
   wooden chair"): by its id or name, else by the words its name, tags and
   kind share with them (pure, so it's tested on its own). */

const words = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w));
const STOP = new Set([
  'a',
  'an',
  'the',
  'of',
  'with',
  'and',
  'on',
  'in',
  'for',
  'some',
  'small',
  'big',
  'large',
  'little',
  'model',
  'one',
]);
// "chairs" finds "chair", "benches" "bench", "wooden" "wood".
const stem = (w) =>
  w
    .replace(/^(wood|gold|wool)en$/, '$1')
    .replace(/(ches|shes|xes|ses)$/, (m) => m.slice(0, -2))
    .replace(/ies$/, 'y')
    .replace(/s$/, '');

/** How well `item` ({ id, name, tags, kind }) answers `query`: 0 when not
    at all. */
export function assetScore(query, item) {
  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (!q) return 0;
  if (
    q === String(item.id).toLowerCase() ||
    q === String(item.name).toLowerCase()
  )
    return 100;
  const said = words(q);
  const want = said.map(stem);
  if (!want.length) return 0;
  const raw = words(item.name);
  const name = raw.map(stem);
  const tags = (item.tags || []).flatMap(words).map(stem);
  const kind = words(item.kind).map(stem);
  let score = 0;
  let named = false;
  want.forEach((w, i) => {
    const at = name.indexOf(w);
    if (at >= 0) {
      named = true;
      // "Wooden barrels" when they asked for a barrel: a set of them.
      score += raw[at] !== w && raw[at] !== said[i] && said[i] === w ? 1.5 : 3;
    } else if (tags.includes(w)) score += 2;
    else if (kind.includes(w)) score += 1;
    else if (name.some((n) => n.startsWith(w) || w.startsWith(n))) score += 1;
  });
  // All of it said, and nothing else in its name: the closer match.
  if (want.every((w) => name.includes(w) || tags.includes(w))) score += 2;
  score -= name.filter((n) => !want.includes(n)).length * 0.1;
  // Nothing it's called by: only its tags say so (a cannon's barrel).
  return named ? score : score - 1.5;
}

/** The best of `list` for `query`, or null when nothing shares a word. */
export function bestAsset(query, list) {
  let best = null;
  let top = 0;
  for (const item of list) {
    const s = assetScore(query, item);
    if (s > top) {
      top = s;
      best = item;
    }
  }
  return top >= 2 ? best : null;
}
