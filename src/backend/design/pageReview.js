/* Review this page in the Design tab: a look at a whole page by a demanding
   designer, for free, that changes nothing. What comes back is a score and
   notes on its layers (server/agentPlan.js); these are the page's side of it:
   the names sent, each note's layer, and the edit its Fix asks for. */

const NAMES_MOST = 120;
const NAME_LONG = 80;

/** The names of a page's layers (designDoc.js layersOf), each once, for the
    notes to say which they're about. */
export function layerNames(tree, most = NAMES_MOST) {
  const out = new Set();
  const walk = (n, top) => {
    if (!top && n.name) out.add(n.name.slice(0, NAME_LONG));
    for (const k of n.kids || []) walk(k);
  };
  if (tree) walk(tree, true);
  return [...out].slice(0, most);
}

/** A React app's layer names for the notes: those of one element or one
    component only. Its boxes are mostly called Frame and its cards repeat,
    and a note on one of those would be pinned to the wrong one. */
export function appLayerNames(tree, most = NAMES_MOST) {
  const seen = new Map();
  const walk = (n, top) => {
    if (!top && n.name) {
      const name = n.name.slice(0, NAME_LONG);
      const key = (n.comp ? 'c:' : 'e:') + name.toLowerCase();
      seen.set(key, { name, n: (seen.get(key)?.n || 0) + 1 });
    }
    for (const k of n.kids || []) walk(k);
  };
  if (tree) walk(tree, true);
  return [
    ...new Set([...seen.values()].filter((x) => x.n === 1).map((x) => x.name)),
  ].slice(0, most);
}

/** The id of the layer a note names, the first of that name. */
export function layerOfNote(tree, name) {
  const want = String(name || '')
    .trim()
    .toLowerCase();
  if (!want || !tree) return null;
  let found = null;
  const walk = (n, top) => {
    if (found) return;
    if (!top && n.name && n.name.slice(0, NAME_LONG).toLowerCase() === want)
      found = n.id;
    for (const k of n.kids || []) walk(k);
  };
  walk(tree, true);
  return found;
}

/** The agent's message for the notes not left out (`skip`: their indexes),
    from a review of `page`. */
export function reviewFixPrompt(notes, skip = [], page = 'this page') {
  const on = (notes || []).filter((_, i) => !skip.includes(i));
  const rows = on.map(
    (n, i) =>
      `${i + 1}. ${n.layer ? `On “${n.layer}”: ` : ''}${n.fix || n.note}`,
  );
  return `Make ${on.length === 1 ? 'this change' : 'these changes'} from a review of ${page}, and change nothing else:\n\n${rows.join('\n')}`;
}

/** A score's word, for how the card reads. */
export const scoreWord = (score) =>
  score >= 9
    ? 'Excellent'
    : score >= 8
      ? 'Polished'
      : score >= 7
        ? 'Good, with a flaw or two'
        : score >= 5
          ? 'Rough edges'
          : 'Needs work';
