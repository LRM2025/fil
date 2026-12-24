/* Icons on pages in the Design tab: the icon library's (src/data/
   iconLibrary.js, Lucide's outline icons and brands' logos) as inline SVG
   that takes the colour of the text around it (currentColor), so a
   design system's colour styles it. An icon's root says which it is
   (data-fil-icon="lucide:heart", "brand:github"), so it can be swapped
   for another from the inspector and keep its size, colour and place.
   Pure. */

export const ICON = 'data-fil-icon';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
// "arrow-up-right" → "Arrow up right".
const labelOf = (name) => {
  const s = String(name).replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** The icons sites use most, shown first before a search (as Lucide's
    list is alphabetical). */
export const POPULAR =
  'arrow-right arrow-up-right check x plus minus chevron-right chevron-down menu search house user users mail phone message-circle send map-pin calendar clock bell heart star bookmark share-2 link external-link download upload settings lock shield-check zap sparkles leaf sun moon globe image camera play music shopping-cart shopping-bag credit-card gift truck package tag coffee info circle-question-mark circle-check quote'.split(
    ' ',
  );

/** The library (`lib`, iconLibrary.js) as icons: [{ id, name, label,
    body, brand, hex?, words }]. */
export function iconList(lib) {
  return [
    ...(lib?.OUTLINE || []).map(([name, body, words]) => ({
      id: 'lucide:' + name,
      name,
      label: labelOf(name),
      body,
      brand: false,
      words: words || '',
    })),
    ...(lib?.BRANDS || []).map(([slug, title, body, hex]) => ({
      id: 'brand:' + slug,
      name: slug,
      label: title,
      body,
      brand: true,
      hex,
      words: title.toLowerCase(),
    })),
  ];
}

/** Which library icon `value` (an icon's data-fil-icon) is: { set, name },
    or null. */
export function iconOf(value) {
  const m = /^(lucide|brand):([a-z0-9-]+)$/.exec(String(value || ''));
  return m ? { set: m[1], name: m[2], brand: m[1] === 'brand' } : null;
}

/** The attributes an icon's root has: a brand's logo is filled, an
    outline icon drawn with a round stroke `stroke` wide. */
export function iconAttrs(icon, { stroke = '2' } = {}) {
  return icon.brand
    ? {
        [ICON]: icon.id,
        viewBox: '0 0 24 24',
        fill: 'currentColor',
        stroke: null,
        'stroke-width': null,
        'stroke-linecap': null,
        'stroke-linejoin': null,
      }
    : {
        [ICON]: icon.id,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': stroke,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      };
}

/** Icon `icon` as a layer: `size` pixels square, named for what it is,
    hidden from screen readers (the words beside it say what it means). */
export function iconSvg(icon, { size = 24, stroke = '2' } = {}) {
  const a = Object.entries(iconAttrs(icon, { stroke }))
    .filter(([, v]) => v != null)
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join('');
  return `<svg data-name="${esc(icon.label)}"${a} width="${size}" height="${size}" aria-hidden="true" style="flex: none;">${icon.body}</svg>`;
}

/** The icons in `list` (iconList) that `query` finds, best first: a name
    that is it, then one that starts with it, has it, or a word for it
    that does; `brands` picks the brands' logos instead of the icons.
    With no query, all of them in order. */
export function searchIcons(list, query, { brands = false } = {}) {
  const pool = list.filter((i) => i.brand === brands);
  const q = String(query || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!q) return pool;
  const dashed = q.replace(/ /g, '-');
  const words = q.split(' ');
  const rank = (i) => {
    const n = i.name;
    const l = i.label.toLowerCase();
    if (n === dashed || l === q) return 0;
    if (n.startsWith(dashed) || l.startsWith(q)) return 1;
    if (n.includes(dashed) || l.includes(q)) return 2;
    const has = (w) => n.includes(w) || ` ${i.words} `.includes(` ${w}`);
    if (words.every(has)) return 3;
    return -1;
  };
  return pool
    .map((i) => [rank(i), i])
    .filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length)
    .map(([, i]) => i);
}

/** What an icon is called (its layer's name) for its data-fil-icon
    `value`, when that's known without the library: a Lucide icon's. */
export function iconLabel(value) {
  const w = iconOf(value);
  return w && !w.brand ? labelOf(w.name) : null;
}

/** Whether layer name `name` is the one an icon gets for itself (none, or
    its icon's), so a swap may name it for the new one. */
export function namedFor(value, name) {
  if (!name) return true;
  const w = iconOf(value);
  if (!w) return false;
  const plain = (s) =>
    String(s)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  return w.brand ? plain(name) === plain(w.name) : name === labelOf(w.name);
}
