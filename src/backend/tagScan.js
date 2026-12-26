/* A page's tags found in one pass over its text. The same tags as an
   expression like /<meta\b[^>]*>/gi finds, but that one starts again at
   every "<meta" it meets: on a page where one never closes, each start
   reads to the end of the page, and a page twice as long takes four times
   as long. `names` is an expression for the tags' names: 'title|meta'. */

const openers = new Map();
const opener = (names) => {
  if (!openers.has(names))
    openers.set(names, new RegExp(`<(?:${names})\\b`, 'gi'));
  return new RegExp(openers.get(names));
};

/** The tags `names` open in `s`, in order, each from its "<" to the first
    ">" after it: { index, end, text }. (One more "<a" before that ">" is
    part of the same tag.) */
export function* openTags(s, names) {
  const re = opener(names);
  for (let m; (m = re.exec(s)); ) {
    const end = s.indexOf('>', re.lastIndex) + 1;
    if (!end) return;
    yield { index: m.index, end, text: s.slice(m.index, end) };
    re.lastIndex = end;
  }
}

/** The first of openTags, or null. */
export const firstTag = (s, names) => openTags(s, names).next().value || null;

/** The elements `name` in `s`, in order, each from its tag to the first
    closing one after it: { index, end, open, inner, close }. */
export function* blocks(s, name) {
  const re = opener(name),
    shut = new RegExp(`</${name}\\s*>`, 'gi');
  for (let m; (m = re.exec(s)); ) {
    const from = s.indexOf('>', re.lastIndex) + 1;
    if (!from) return;
    shut.lastIndex = from;
    const c = shut.exec(s);
    // None after this one: none after any later one either.
    if (!c) return;
    yield {
      index: m.index,
      end: shut.lastIndex,
      open: s.slice(m.index, from),
      inner: s.slice(from, c.index),
      close: c[0],
    };
    re.lastIndex = shut.lastIndex;
  }
}
