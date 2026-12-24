/* Claude Code's "/" and "@" in a prompt: "/" picks a template or skill and
   "@" a file, from a menu under the field that filters as you type
   (MentionMenu). The canvas says what each lists and what picking it does
   (mentionsFor and mention in WorkspaceCanvas). */

/** The "/" or "@" being typed just before `caret` in `text`, or null: its
    trigger, the words typed after it and where it starts. It opens a line
    or follows a space, so a link's slashes or an email's @ don't count. */
export function mentionAt(text, caret) {
  const m = /(?:^|\s)([/@])([^\s/@]{0,40})$/.exec(
    String(text || '').slice(0, caret),
  );
  return m
    ? { trigger: m[1], query: m[2], start: caret - m[2].length - 1 }
    : null;
}

/** Normalised for matching, so "/landing-p" finds "Landing page". */
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[\s_.-]+/g, '');

/** How well `query` matches any of `words`: 0 when one starts with it (or
    nothing is typed), 1 when one contains it, -1 when none does. */
export function matchRank(query, ...words) {
  const q = norm(query);
  if (!q) return 0;
  const w = words.map(norm);
  return w.some((x) => x.startsWith(q))
    ? 0
    : w.some((x) => x.includes(q))
      ? 1
      : -1;
}

/** `items` that match `query` (each matched on `words(item)`), the ones
    starting with it first, at most `max`. */
export function matching(items, query, words, max = 8) {
  return items
    .map((it, i) => ({ it, i, r: matchRank(query, ...words(it)) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, max)
    .map((x) => x.it);
}

/** The word "@name" puts in a prompt for a file called `name`. */
export const mentionName = (name) =>
  String(name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

/** `text` with each "@Name" of a file in `files` ({ name, note }) followed
    by its note, such as which attached image it is: "@Logo (attached image
    2)". Names match regardless of case, the longest first, so "@Image 12"
    isn't read as "@Image 1". */
export function noteMentions(text, files) {
  const list = files
    .filter((f) => f.name && f.note)
    .sort((a, b) => b.name.length - a.name.length);
  if (!list.length || !text.includes('@')) return text;
  const lower = text.toLowerCase();
  let out = '',
    i = 0;
  for (;;) {
    const at = text.indexOf('@', i);
    if (at < 0) break;
    out += text.slice(i, at);
    const f =
      (at === 0 || /\s/.test(text[at - 1])) &&
      list.find(
        (x) =>
          lower.startsWith(x.name.toLowerCase(), at + 1) &&
          !/[\p{L}\p{N}]/u.test(text[at + 1 + x.name.length] || ''),
      );
    if (f) {
      const end = at + 1 + f.name.length;
      out += `${text.slice(at, end)} (${f.note})`;
      i = end;
    } else {
      out += '@';
      i = at + 1;
    }
  }
  return out + text.slice(i);
}

/** Where the first [bracket] of a template's prompt is, to type over it, or
    null without one. */
export function firstBracket(prompt) {
  const a = prompt.indexOf('[');
  const b = a < 0 ? -1 : prompt.indexOf(']', a);
  return b > a ? [a, b + 1] : null;
}
