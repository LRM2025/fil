import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { pageLayers } from '../../src/backend/design/pageLayers.js';
import {
  framerHTML,
  figmaCopy,
  layerPictures,
  swapPictures,
} from '../../src/backend/design/layerCopy.js';
import { bridgeScript } from '../../src/backend/design/bridge.js';
import { STUDIO_FRAME } from '../../src/backend/design/reactFrame.js';

const BLOCK =
  /^(html|body|div|section|header|nav|footer|main|article|aside|h[1-6]|p|ul|ol|li|form|figure)$/;
const INHERIT = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'color',
  'line-height',
  'letter-spacing',
  'text-transform',
  'text-align',
  'white-space',
];
function measured(doc) {
  const styles = new Map();
  const style = (e) => {
    if (styles.has(e)) return styles.get(e);
    const up = e.parentElement ? style(e.parentElement) : null;
    const tag = e.localName;
    const s = {
      display: BLOCK.test(tag) ? 'block' : 'inline',
      visibility: 'visible',
      opacity: '1',
      position: 'static',
      'font-family': 'Inter, sans-serif',
      'font-size': '16px',
      'font-weight': '400',
      'font-style': 'normal',
      'line-height': 'normal',
      'letter-spacing': 'normal',
      'text-transform': 'none',
      'text-align': 'start',
      'white-space': 'normal',
      color: 'rgb(17, 17, 17)',
      'background-color': 'rgba(0, 0, 0, 0)',
      'background-image': 'none',
      'box-shadow': 'none',
      overflow: 'visible',
      'flex-direction': 'row',
      'justify-content': 'normal',
      'align-items': 'normal',
      'object-fit': 'fill',
    };
    if (up) for (const k of INHERIT) s[k] = up[k];
    if (/^h\d$/.test(tag)) s['font-weight'] = '700';
    for (const d of ['top', 'right', 'bottom', 'left'])
      Object.assign(s, {
        [`border-${d}-width`]: '0px',
        [`border-${d}-style`]: 'none',
        [`border-${d}-color`]: 'rgb(0, 0, 0)',
        [`padding-${d}`]: '0px',
      });
    for (const c of ['top-left', 'top-right', 'bottom-right', 'bottom-left'])
      s[`border-${c}-radius`] = '0px';
    for (const part of (e.getAttribute('data-s') || '').split(';')) {
      const at = part.indexOf(':');
      if (at > 0) s[part.slice(0, at).trim()] = part.slice(at + 1).trim();
    }
    if (s['border-radius'])
      for (const c of ['top-left', 'top-right', 'bottom-right', 'bottom-left'])
        s[`border-${c}-radius`] = s['border-radius'];
    if (s.border) {
      const [w, st, ...c] = s.border.split(' ');
      for (const d of ['top', 'right', 'bottom', 'left'])
        Object.assign(s, {
          [`border-${d}-width`]: w,
          [`border-${d}-style`]: st,
          [`border-${d}-color`]: c.join(' '),
        });
    }
    if (s.padding)
      for (const d of ['top', 'right', 'bottom', 'left'])
        s[`padding-${d}`] = s.padding;
    if (up && /flex|grid/.test(up.display) && /^inline/.test(s.display))
      s.display = 'block';
    const out = { ...s, getPropertyValue: (k) => s[k] ?? '' };
    styles.set(e, out);
    return out;
  };
  const box = (r) => {
    const [x, y, w, h] = r.split(' ').map(Number);
    return {
      left: x,
      top: y,
      width: w,
      height: h,
      right: x + w,
      bottom: y + h,
    };
  };
  const rect = (e) => {
    const r = e.getAttribute?.('data-r');
    if (!r)
      return e.parentElement ? rect(e.parentElement) : box('0 0 1440 900');
    return box(r);
  };
  const textRects = (n) => {
    const e = n.nodeType === 1 ? n : n.parentElement;
    const t = e.getAttribute('data-t');
    return t ? t.split('|').map(box) : [rect(e)];
  };
  const pseudo = (e, which) => {
    const k = which.replace('::', '');
    const t = e.getAttribute?.('data-' + k);
    if (t == null) return null;
    const p = {
      content: JSON.stringify(t),
      display: 'inline',
      position: 'static',
      color: e.getAttribute('data-' + k + '-color') || style(e).color,
    };
    return { ...p, getPropertyValue: (x) => p[x] ?? '' };
  };
  return { style, rect, textRects, pseudo, colour: (c) => c };
}
const page = (html) =>
  new DOMParser().parseFromString(
    /^<!doctype/i.test(html)
      ? html
      : `<!doctype html><html><head></head>${html}</html>`,
    'text/html',
  );
const read = (html) => {
  const doc = page(html);
  return pageLayers(doc, { ...measured(doc), width: 1440 });
};
const find = (n, test) => {
  if (test(n)) return n;
  for (const k of n.kids || []) {
    const f = find(k, test);
    if (f) return f;
  }
  return null;
};

const PAGE = `<!doctype html><html><head><title>Lumen</title><style>h1{}</style><script>1</script></head>
<body data-r="0 0 1440 1400" data-s="background-color: rgb(250, 247, 242)">
<header data-r="0 0 1440 80" data-s="display: flex; justify-content: space-between; align-items: center; padding-left: 40px; padding-right: 40px">
  <b data-r="40 25 80 30" data-t="40 30 60 20" data-s="display: block; font-weight: 700">Lumen</b>
  <nav aria-label="Main menu" data-r="600 25 160 30" data-s="display: flex; column-gap: 40px">
    <a href="https://lumen.example/menu" data-r="600 25 60 30">Menu</a>
    <a href="https://lumen.example/about" data-r="700 25 60 30">About</a>
  </nav>
  <a href="#book" class="book-button" data-r="1260 16 140 48" data-t="1290 30 80 20" data-s="display: inline-block; background-color: rgb(194, 65, 12); color: rgb(255, 255, 255); padding: 14px; border-radius: 999px">Book a table</a>
</header>
<section class="hero" data-r="0 80 1440 700" data-s="background-color: rgb(28, 26, 23); background-image: url(&quot;https://fil.test/f/hero&quot;); background-size: cover">
  <div data-r="120 200 600 160">
    <h1 data-r="120 200 600 160" data-t="120 200 400 80|120 280 300 80" data-s="font-family: Fraunces, serif; font-size: 72px; color: rgb(250, 247, 242); line-height: 80px">Coffee,<br>slowly.</h1>
  </div>
  <p data-r="120 380 600 60" data-t="120 380 520 30|120 410 200 30" data-s="font-size: 18px">Small-batch roasts, <strong data-s="font-weight: 700">a short menu</strong> and <a href="https://lumen.example/table">a long table</a>.</p>
  <img src="https://fil.test/f/barista" alt="Barista pouring" data-r="760 120 560 640" data-s="object-fit: cover; border-radius: 24px">
  <svg viewBox="0 0 24 24" data-r="120 700 24 24" data-s="color: rgb(194, 65, 12)"><path d="M0 0h24v24H0z" fill="currentColor"/></svg>
  <div class="ghost" data-r="0 0 0 0" data-s="display: none">Hidden</div>
  <div data-r="300 300 10 10" data-s="opacity: 0">Faded out</div>
  <div class="empty" data-r="400 400 100 100"></div>
</section>
<section class="cards" data-r="0 780 1440 600" data-s="display: block; padding-top: 80px; padding-left: 120px; padding-right: 120px">
  <article data-r="120 860 1200 200" data-s="background-color: rgb(255, 255, 255); border: 1px solid rgb(230, 225, 215); box-shadow: rgba(0, 0, 0, 0.08) 0px 10px 30px 0px; padding: 20px">
    <h3 data-r="141 881 300 30">Espresso</h3>
  </article>
  <article data-r="120 1084 1200 200" data-s="background-color: rgb(255, 255, 255)">
    <h3 data-r="140 1104 300 30">Flat white</h3>
  </article>
  Loose words
</section>
</body></html>`;

test('a page reads as layers: boxes, text, pictures and drawings, from the back', () => {
  const L = read(PAGE);
  assert.equal(L.v, 1);
  assert.equal(L.title, 'Lumen');
  assert.deepEqual([L.width, L.height], [1440, 1400]);
  assert.equal(L.root.s['background-color'], 'rgb(250, 247, 242)');
  assert.deepEqual(
    L.root.kids.map((k) => [k.k, k.name]),
    [
      ['frame', 'Header'],
      ['frame', 'Hero'],
      ['frame', 'Cards'],
    ],
  );
  const header = L.root.kids[0];
  assert.equal(find(header, (n) => n.t === 'Lumen').k, 'text');
  const nav = find(header, (n) => n.name === 'Main menu');
  assert.deepEqual(
    nav.kids.map((k) => [k.k, k.t, k.runs?.[0]?.href]),
    [
      ['text', 'Menu', 'https://lumen.example/menu'],
      ['text', 'About', 'https://lumen.example/about'],
    ],
  );
  const book = find(header, (n) => n.t === 'Book a table');
  assert.equal(book.k, 'text');
  assert.equal(book.s['background-color'], 'rgb(194, 65, 12)');
  assert.deepEqual(book.pad, [14, 14, 14, 14]);
  assert.deepEqual(book.tb, { x: 1290, y: 30, w: 80, h: 20 });
  assert.equal(book.auto, undefined, 'a filled box keeps its width');
  const h1 = find(L.root, (n) => n.tag === 'h1');
  assert.equal(h1.t, 'Coffee,\nslowly.');
  assert.equal(h1.one, undefined);
  const p = find(L.root, (n) => n.tag === 'p');
  assert.equal(p.t, 'Small-batch roasts, a short menu and a long table.');
  assert.deepEqual(
    p.runs.map((r) => [r.t, r.s['font-weight'] || null, r.href || null]),
    [
      ['Small-batch roasts, ', null, null],
      ['a short menu', '700', null],
      [' and ', null, null],
      ['a long table', null, 'https://lumen.example/table'],
      ['.', null, null],
    ],
  );
  assert.equal(
    find(L.root, (n) => n.k === 'frame' && n.x === 120 && n.y === 200),
    null,
  );
  const img = find(L.root, (n) => n.k === 'image');
  assert.deepEqual(
    [img.src, img.alt, img.fit, img.name, img.s['border-top-left-radius']],
    [
      'https://fil.test/f/barista',
      'Barista pouring',
      'cover',
      'Barista pouring',
      '24px',
    ],
  );
  const hero = L.root.kids[1];
  assert.equal(hero.bg, 'https://fil.test/f/hero');
  const svg = find(L.root, (n) => n.k === 'svg');
  assert.match(svg.svg, /fill="rgb\(194, 65, 12\)"/, 'currentColor as drawn');
  assert.match(svg.svg, /width="24"/);
  assert.equal(svg.viewBox, '0 0 24 24');
  assert.equal(
    find(L.root, (n) => /Hidden|Faded/.test(n.t || '')),
    null,
  );
  assert.equal(
    find(L.root, (n) => n.name === 'Empty'),
    null,
  );
  assert.equal(find(L.root, (n) => n.t === 'Loose words').tag, '#text');
  assert.equal(
    find(L.root, (n) => /^(script|style)$/.test(n.tag)),
    null,
  );
  assert.equal(L.partial, false);
});

test('rows and columns become auto layout only where it places them exactly', () => {
  const L = read(PAGE);
  const header = L.root.kids[0];
  assert.deepEqual(header.stack && { ...header.stack, stretch: undefined }, {
    dir: 'row',
    gap: 0,
    pad: [0, 40, 0, 40],
    main: 'SPACE_BETWEEN',
    cross: 'CENTER',
    stretch: undefined,
  });
  const nav = find(header, (n) => n.name === 'Main menu');
  assert.deepEqual(
    [nav.stack.dir, nav.stack.gap, nav.stack.main, nav.stack.cross],
    ['row', 40, 'MIN', 'MIN'],
  );
  const cards = L.root.kids[2];
  assert.equal(
    cards.stack,
    undefined,
    'loose words beside them: placed as they are',
  );
  const two = read(PAGE.replace('  Loose words\n', ''));
  const st = two.root.kids[2].stack;
  assert.deepEqual(
    [st.dir, st.gap, st.main, st.cross, st.stretch],
    ['column', 24, 'MIN', 'MIN', [true, true]],
  );
  assert.deepEqual(st.pad, [80, 120, 0, 120]);
  const [card, other] = two.root.kids[2].kids;
  assert.deepEqual(
    [card.stack.pad, card.stack.stretch],
    [[21, 21, 21, 21], [false]],
  );
  assert.equal(other.stack, undefined);
  assert.equal(L.root.kids[1].stack, undefined);
  const off = read(
    `<body data-r="0 0 1440 900"><div data-r="0 0 400 100" data-s="display: flex"><p data-r="200 0 100 20">B</p><p data-r="0 0 100 20">A</p></div></body>`,
  );
  assert.equal(off.root.kids[0].stack, undefined);
});

test('an instance says which component it is, and text styles are measured with nothing left behind', () => {
  const doc = page(
    '<body><article data-fil-component="tea-card" data-r="0 0 300 200" data-s="background-color: rgb(1, 2, 3)"><h3 data-r="20 20 200 30">Chamomile</h3><p data-r="20 60 200 30">Soft</p></article><a data-fil-component="button" data-r="0 300 100 40" href="#" data-s="background-color: rgb(1, 2, 3)">Shop</a></body>',
  );
  const L = pageLayers(doc, {
    ...measured(doc),
    width: 1440,
    textStyles: ['display'],
  });
  const [card, button] = L.root.kids;
  assert.equal(card.comp, 'tea-card');
  assert.equal(button.comp, 'button');
  assert.ok(!card.kids[0].comp);
  assert.equal(L.textStyles[0].name, 'display');
  assert.ok(L.textStyles[0].s['font-size']);
  assert.equal(doc.querySelector('[data-fil-layer]'), null);
  assert.equal(
    pageLayers(doc, { ...measured(doc), width: 1440 }).textStyles,
    undefined,
  );
});

test('words a stylesheet adds before or after an element are in its text', () => {
  const L = read(
    `<body data-r="0 0 1440 900"><p data-r="0 0 200 30" data-t="20 5 40 20" data-before="$" data-after=" a cup" data-after-color="rgb(120, 120, 120)">14</p><p data-r="0 40 200 30" data-before="">Plain</p></body>`,
  );
  const [price, plain] = L.root.kids;
  assert.equal(price.t, '$14 a cup');
  assert.deepEqual(
    price.runs.map((r) => [r.t, r.s.color || null]),
    [
      ['$14', null],
      [' a cup', 'rgb(120, 120, 120)'],
    ],
  );
  assert.equal(
    price.tb,
    undefined,
    'where its words are isn’t measured with them in',
  );
  assert.equal(plain.t, 'Plain');
});

test('a page with more layers than a copy holds says so', () => {
  const many = `<body data-r="0 0 1440 9000">${Array.from({ length: 30 }, (_, i) => `<div data-r="0 ${i * 40} 100 30" data-s="background-color: rgb(1, 2, 3)"></div>`).join('')}</body>`;
  const doc = page(many);
  const L = pageLayers(doc, { ...measured(doc), most: 10 });
  assert.equal(L.partial, true);
  assert.equal(L.layers, 10);
  assert.equal(L.root.kids.length, 10);
});

test('Framer gets its own HTML: a wrapper with the page, layers placed on the page', () => {
  const L = read(PAGE);
  const html = framerHTML({ ...L, url: 'https://lumen.example/' });
  assert.match(
    html,
    /^<div data-framer-html-import-extension='\{&quot;|^<div data-framer-html-import-extension='\{"/,
  );
  const meta = JSON.parse(
    /data-framer-html-import-extension='([^']*)'/
      .exec(html)[1]
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&'),
  );
  assert.deepEqual(meta, {
    width: 1440,
    height: 1400,
    url: 'https://lumen.example/',
  });
  const doc = page(html);
  const top = doc.querySelector('[data-framer-html-import-extension] > div');
  assert.match(
    top.getAttribute('style'),
    /^top: 0px; left: 0px; width: 1440px; height: 1400px/,
  );
  assert.match(
    top.getAttribute('style'),
    /background-color: rgb\(250, 247, 242\)/,
  );
  const book = [...doc.querySelectorAll('p')].find(
    (p) => p.textContent === 'Book a table',
  );
  assert.match(
    book.getAttribute('style'),
    /^top: 30px; left: 1274px; width: 112px; height: 20px/,
  );
  assert.match(book.getAttribute('style'), /font-size: 16px; .*padding: 14px/);
  const h1 = doc.querySelector('h1');
  assert.equal(h1.innerHTML, 'Coffee,<br>slowly.');
  assert.match(h1.getAttribute('style'), /font-family: Fraunces, serif/);
  assert.match(doc.querySelector('b').getAttribute('style'), /width: auto/);
  const img = doc.querySelector('img');
  assert.equal(img.getAttribute('src'), 'https://fil.test/f/barista');
  assert.match(img.getAttribute('style'), /object-fit: cover/);
  assert.match(img.getAttribute('style'), /border-radius: 24px/);
  assert.equal(
    doc.querySelector('section.hero, section[src]').getAttribute('src'),
    'https://fil.test/f/hero',
  );
  const svg = doc.querySelector('svg');
  assert.deepEqual(
    ['viewBox', 'width', 'height', 'xmlns'].map((a) => svg.getAttribute(a)),
    ['0 0 24 24', '24', '24', 'http://www.w3.org/2000/svg'],
  );
  const card = doc.querySelector('article');
  assert.match(
    card.getAttribute('style'),
    /box-shadow: rgba\(0, 0, 0, 0\.08\) 0px 10px 30px 0px/,
  );
  assert.match(
    card.getAttribute('style'),
    /border-top: 1px solid rgb\(230, 225, 215\)/,
  );
  const q = framerHTML(
    read(
      `<body data-r="0 0 100 100"><p data-r="0 0 100 20" data-s="font-family: 'Inter', sans-serif">It's <b>"fine"</b> & <i>done</i></p></body>`,
    ),
  );
  assert.match(q, /font-family: &#39;Inter&#39;, sans-serif/);
  assert.match(q, />It's "fine" &amp; done</);
});

test('Figma gets the layers as JSON; pictures are listed and swapped for lasting links', () => {
  const L = read(PAGE);
  const o = JSON.parse(figmaCopy(L));
  assert.equal(o.fil, 'layers');
  assert.equal(o.root.kids.length, 3);
  assert.deepEqual(layerPictures(L).sort(), [
    'https://fil.test/f/barista',
    'https://fil.test/f/hero',
  ]);
  const swapped = swapPictures(L, (u) => u + '?day');
  assert.deepEqual(layerPictures(swapped).sort(), [
    'https://fil.test/f/barista?day',
    'https://fil.test/f/hero?day',
  ]);
  assert.equal(
    swapped.root.kids[1].s['background-image'],
    'url("https://fil.test/f/hero?day")',
  );
  assert.deepEqual(layerPictures(L).sort(), [
    'https://fil.test/f/barista',
    'https://fil.test/f/hero',
  ]);
});

test('the Design tab frame and a React app frame can both read layers', () => {
  const b = bridgeScript({ token: 't' });
  assert.match(b, /function pageLayers\(doc/);
  assert.match(b, /m\.type === 'layers'/);
  assert.match(STUDIO_FRAME, /function pageLayers\(doc/);
  assert.match(STUDIO_FRAME, /d\.filDesign === 'pageLayers'/);
  const fn = new Function(`return (${pageLayers.toString()})`)();
  const doc = new DOMParser().parseFromString(PAGE, 'text/html');
  assert.equal(fn(doc, measured(doc)).root.kids.length, 3);
});
