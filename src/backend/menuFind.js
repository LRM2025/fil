/* A menu's rows that match what's typed in its find field (ui.jsx,
   openMenu's `find`). Every word typed is in the row's name or line. A
   row with a submenu stays itself when its own name matches; otherwise its
   items that match come up into the menu under its name, so a template or a
   Record way is picked without opening anything. Headings and separators
   go while finding; a group's heading is its row's name. */

const fold = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase();

/** The words of `q`, folded; none for an empty find. */
export const findWords = (q) => fold(q).split(/\s+/).filter(Boolean);

const has = (words, ...text) => {
  const hay = text.map(fold).join(' ');
  return words.every((w) => hay.includes(w));
};
const text = (s) => (typeof s === 'string' ? s : '');

/** `items` (openMenu's rows) narrowed to `q`: the same list when `q` is
    empty. */
export function menuFind(items, q) {
  const words = findWords(q);
  if (!words.length) return items;
  const loose = [],
    groups = [];
  for (const it of items) {
    if (!it || it.sep || it.h) continue;
    const name = text(it.label),
      line = text(it.sub);
    if (!it.items) {
      if (has(words, name, line)) loose.push(it);
      continue;
    }
    if (has(words, name)) {
      loose.push(it);
      continue;
    }
    const kids = it.items.filter(
      (k) =>
        k && !k.sep && !k.h && has(words, text(k.label), text(k.sub), name),
    );
    if (kids.length)
      groups.push([
        { h: name },
        ...kids.map((k) =>
          it.disabled && !k.disabled ? { ...k, disabled: true } : k,
        ),
      ]);
    else if (has(words, name, line)) loose.push(it);
  }
  return [...loose, ...groups.flat()];
}
