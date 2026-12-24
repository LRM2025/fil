/* A page's SVG drawn in Fil's own window (the icon beside Swap icon). A page
   is a model's or an import's, and markup put straight into this window would
   run with everything Fil can do: an <image> that fails to load runs its
   onerror. So what's drawn is rebuilt from a short list of shapes and of the
   attributes that draw them, and nothing else gets through. */

const SHAPES = Object.fromEntries(
  [
    'g',
    'path',
    'circle',
    'ellipse',
    'rect',
    'line',
    'polyline',
    'polygon',
    'defs',
    'linearGradient',
    'radialGradient',
    'stop',
    'clipPath',
    'mask',
  ].map((t) => [t.toLowerCase(), t]),
);
const PLAIN =
  'd points cx cy r rx ry x y x1 y1 x2 y2 fx fy width height transform fill stroke color opacity fill-opacity stroke-opacity stop-opacity stop-color stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset fill-rule clip-rule offset clip-path mask gradientUnits gradientTransform spreadMethod clipPathUnits maskUnits maskContentUnits pathLength vector-effect'.split(
    ' ',
  );
const DRAWS = Object.fromEntries(PLAIN.map((a) => [a.toLowerCase(), a]));
// Numbers, colours and names; url() only to a part of the same drawing.
const VALUE = /^(?:url\(#[\w-]{1,80}\)|(?!.*url)[\w\s#%.,()+*/-]*)$/i;
const MOST = 400;

/** `markup` (an <svg>'s insides) with only its shapes, for
    dangerouslySetInnerHTML. Its ids are its own (`prefix`). */
export function shapesOnly(markup, prefix = 'svg-') {
  // Read in a document of its own, where nothing loads or runs.
  const root = new DOMParser()
    .parseFromString(
      `<!doctype html><body><svg>${markup}</svg></body>`,
      'text/html',
    )
    .querySelector('svg');
  let left = MOST;
  const draw = (el) => {
    let out = '';
    for (const n of el.children) {
      const tag = SHAPES[n.localName.toLowerCase()];
      if (
        !tag ||
        n.namespaceURI !== 'http://www.w3.org/2000/svg' ||
        left-- <= 0
      )
        continue;
      let at = '';
      for (const a of n.attributes) {
        const name = DRAWS[a.name.toLowerCase()];
        const value = a.value.trim();
        if (a.name === 'id' && /^[\w-]{1,80}$/.test(value))
          at += ` id="${prefix}${value}"`;
        else if (name && VALUE.test(value))
          at += ` ${name}="${value.replace(/^url\(#/i, `url(#${prefix}`)}"`;
      }
      out += `<${tag}${at}>${draw(n)}</${tag}>`;
    }
    return out;
  };
  return root ? draw(root) : '';
}
