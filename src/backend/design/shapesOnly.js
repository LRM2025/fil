/* A page's SVG drawn in Fil's own window (the icon beside Swap icon). A page
   is a model's or an import's, and markup put straight
   into this window would run with everything Fil can do: an <image> that
   fails to load runs its onerror. So what's drawn is written anew from a
   short list of shapes and of the attributes that draw them, and nothing
   else gets through. */

const listed = (words) =>
  new Map(words.split(' ').map((w) => [w.toLowerCase(), w]));
const SHAPES = listed(
  'g path circle ellipse rect line polyline polygon text tspan symbol use defs linearGradient radialGradient stop clipPath mask',
);
// What an icon's own style may say too, as the attribute of that name.
const STYLES = listed(
  'fill stroke color opacity fill-opacity stroke-opacity stop-opacity stop-color stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset fill-rule clip-rule clip-path mask vector-effect display visibility font-size font-weight font-style letter-spacing text-anchor dominant-baseline',
);
const DRAWS = new Map([
  ...STYLES,
  ...listed(
    'd points cx cy r rx ry x y dx dy x1 y1 x2 y2 fx fy width height viewBox preserveAspectRatio transform offset gradientUnits gradientTransform spreadMethod clipPathUnits maskUnits maskContentUnits pathLength',
  ),
]);
// Numbers, colours and names; url() only to a part of the same drawing.
const VALUE = /^(?:url\(#[\w-]{1,80}\)|(?![\s\S]*url)[\w\s#%.,()+*/-]*)$/i;
const NAME = /^[\w-]{1,80}$/;
const SVG = 'http://www.w3.org/2000/svg';
const MOST = 400;
const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** `markup` (an <svg>'s insides) with only its shapes, for
    dangerouslySetInnerHTML. Its ids are its own (`prefix`). */
export function shapesOnly(markup, prefix = 'svg-') {
  // Read in a document of its own, where nothing loads or runs.
  const root = new DOMParser()
    .parseFromString(
      `<!doctype html><html><body><svg>${markup}</svg></body></html>`,
      'text/html',
    )
    .querySelector('svg');
  if (!root) return '';
  // The part a <use> draws again: one in this drawing that draws no other
  // in turn, so a few can't multiply into millions.
  const again = (n) => {
    const id = /^#([\w-]{1,80})$/.exec(
      (n.getAttribute('href') || n.getAttribute('xlink:href') || '').trim(),
    )?.[1];
    const part = id && root.querySelector(`[id="${id}"]`);
    return part && part.localName !== 'use' && !part.querySelector('use')
      ? id
      : null;
  };
  let left = MOST;
  const draw = (el) => {
    let out = '';
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && /^(text|tspan)$/i.test(el.localName))
        out += esc(n.data);
      if (n.nodeType !== 1) continue;
      const tag = SHAPES.get(n.localName.toLowerCase());
      if (!tag || n.namespaceURI !== SVG || left-- <= 0) continue;
      const at = new Map();
      const set = (name, value) =>
        name &&
        VALUE.test(value) &&
        at.set(name, value.replace(/^url\(#/i, `url(#${prefix}`));
      for (const a of n.attributes) {
        if (a.name === 'id')
          NAME.test(a.value) && at.set('id', prefix + a.value);
        else set(DRAWS.get(a.name.toLowerCase()), a.value.trim());
      }
      // Its style wins over its attributes, as on the page.
      for (const rule of (n.getAttribute('style') || '').split(';')) {
        const i = rule.indexOf(':');
        if (i > 0)
          set(
            STYLES.get(rule.slice(0, i).trim().toLowerCase()),
            rule.slice(i + 1).trim(),
          );
      }
      if (tag === 'use') {
        const id = again(n);
        if (!id) continue;
        at.set('href', `#${prefix}${id}`);
      }
      out += `<${tag}${[...at].map(([k, v]) => ` ${k}="${v}"`).join('')}>${draw(n)}</${tag}>`;
    }
    return out;
  };
  return draw(root);
}
