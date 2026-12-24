import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FONTS,
  FONT_NAMES,
  FALLBACK,
  SYSTEM_FONTS,
  fontCalled,
  fontNamed,
  fontStack,
  fontsHref,
} from '../../src/data/fonts.js';
import { SCENE_FONTS, sceneFont } from '../../src/data/sceneFonts.js';
import * as D from '../../src/backend/decks.js';
import * as E from '../../src/backend/video/edit.js';
import { cleanCustom } from '../../src/backend/video/scene.js';
import {
  fontName,
  fontOf,
  replaceFont as replaceLayerFont,
} from '../../src/backend/imageTools.js';
import { linkFonts } from '../../src/backend/fontLoader.js';

test('one font list: every name once, a kind with fallbacks, a Google Fonts address and headline settings', () => {
  assert.ok(FONTS.length >= 40);
  assert.equal(
    new Set(FONT_NAMES.map((n) => n.toLowerCase())).size,
    FONT_NAMES.length,
  );
  for (const f of FONTS) {
    assert.ok(FALLBACK[f.kind], f.name);
    assert.match(f.css, /^[A-Z][\w+]*(:[\w,.@;]+)?$/, f.name);
    assert.equal(f.css.split(':')[0], f.name.replace(/ /g, '+'));
    assert.ok(f.weight >= 100 && f.weight <= 900, f.name);
    assert.match(f.track, /^-?\d+(\.\d+)?em$/, f.name);
  }
  assert.equal(fontNamed(' "eb garamond" ').name, 'EB Garamond');
  assert.equal(fontNamed('Comic Sans'), null);
  assert.equal(
    fontStack(fontNamed('Bebas Neue')),
    `'Bebas Neue', ${FALLBACK.display}`,
  );
  assert.equal(
    fontsHref([fontNamed('Inter'), fontNamed('Instrument Serif')]),
    'https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,100..900;1,100..900&family=Instrument+Serif:ital@0;1&display=swap',
  );
  for (const f of SYSTEM_FONTS) assert.equal(fontNamed(f.name), null);
});

test('Slides, scenes and the video editor all pick from it', () => {
  assert.equal(SCENE_FONTS, FONTS);
  assert.equal(sceneFont, fontCalled);
  assert.deepEqual(D.FONT_NAMES, FONT_NAMES);
  assert.equal(E.FONTS, FONT_NAMES);
  const deck = D.readDeck({
    fonts: { display: 'EB Garamond', text: 'Figtree', mono: 'Space Mono' },
    slides: [
      {
        els: [
          {
            type: 'text',
            text: ['Hi'],
            x: 0,
            y: 0,
            w: 400,
            h: 100,
            style: { font: 'Unbounded' },
          },
        ],
      },
    ],
  });
  assert.deepEqual(deck.fonts, {
    display: 'EB Garamond',
    text: 'Figtree',
    mono: 'Space Mono',
  });
  assert.equal(deck.slides[0].els[0].style.font, 'Unbounded');
  assert.equal(D.fontName('display', deck), 'EB Garamond');
  assert.deepEqual(
    D.fontsOf(deck)
      .map((f) => f.name)
      .sort(),
    ['EB Garamond', 'Figtree', 'Space Mono', 'Unbounded'],
  );
  assert.deepEqual(
    cleanCustom({
      f: {
        '--font-display': 'unbounded',
        '--font-text': "x'; } body { color: red",
        '--font-mono': 'Avenir Next',
      },
    }).f,
    { '--font-display': 'Unbounded', '--font-mono': 'Avenir Next' },
  );
});

test('pictures’ text layers: the four looks of before are their fonts, any font on the list by name', () => {
  assert.equal(fontName('sans'), 'Inter');
  assert.equal(fontName('serif'), 'Playfair Display');
  assert.equal(fontName('display'), 'Bebas Neue');
  assert.equal(fontName('mono'), 'JetBrains Mono');
  assert.equal(fontName('Caveat'), 'Caveat');
  assert.equal(fontName(undefined), 'Inter');
  assert.equal(fontName('Avenir Next'), 'Avenir Next');
  assert.equal(fontName('a"b'), 'Inter');
  assert.equal(fontOf('serif'), fontStack(fontNamed('Playfair Display')));
});

function fakeDoc(hrefs = []) {
  const links = hrefs.map((href) => ({
    rel: 'stylesheet',
    getAttribute: () => href,
    sheet: {},
  }));
  const head = {
    querySelectorAll: () => links,
    appendChild: (l) => links.push(l),
  };
  const doc = {
    head,
    links,
    createElement: () => {
      const l = { dataset: {}, sheet: null, getAttribute: (k) => l[k], on: {} };
      l.addEventListener = (k, fn) => (l.on[k] = fn);
      return l;
    },
  };
  return doc;
}

test('fonts are linked once a family, a link already there counts, but not a picker’s few letters', async () => {
  const doc = fakeDoc([
    'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=Inter+Tight:wght@500..700&display=swap',
    'https://fonts.googleapis.com/css2?family=Fraunces&family=Lora&text=Aa&display=swap',
  ]);
  const done = linkFonts(
    ['Inter', 'Fraunces', 'Inter Tight', 'Not A Font', 'fraunces'],
    doc,
  );
  assert.equal(doc.links.length, 3);
  const added = doc.links[2];
  assert.equal(added.dataset.filFont, 'Fraunces');
  assert.equal(added.href, fontsHref([fontNamed('Fraunces')]));
  assert.equal(
    added.crossOrigin,
    'anonymous',
    'exports can embed the new font stylesheet',
  );
  assert.equal(
    doc.links[0].crossOrigin,
    'anonymous',
    'exports can also read a pre-existing font stylesheet',
  );
  added.on.load();
  await done;
  await linkFonts(['Fraunces', 'Inter'], doc);
  assert.equal(doc.links.length, 3);
  const other = fakeDoc([
    'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@500..700&display=swap',
  ]);
  linkFonts(['Inter'], other);
  assert.equal(other.links.length, 2);
});

test('a font on someone’s computer is kept by its name, its kind guessed, and never asked of Google Fonts', () => {
  assert.deepEqual(fontCalled(' "Avenir  Next" '), {
    name: 'Avenir Next',
    kind: 'sans',
    local: true,
    weight: 600,
    track: '-0.04em',
  });
  assert.equal(fontCalled('Hoefler Text').kind, 'serif');
  assert.equal(fontCalled('Courier New').kind, 'mono');
  assert.equal(fontCalled('Snell Roundhand').kind, 'hand');
  assert.equal(fontCalled('Inter').local, undefined);
  for (const bad of [
    '',
    'sans-serif',
    'ui-rounded',
    'inherit',
    "Comic'; }",
    'a{b}',
    '.SF NS',
    'url(x)',
  ])
    assert.equal(fontCalled(bad), null, bad);
  assert.equal(
    fontsHref([fontNamed('Inter'), fontCalled('Avenir Next')]),
    fontsHref([fontNamed('Inter')]),
  );
  assert.equal(
    fontStack(fontCalled('Hoefler Text')),
    `'Hoefler Text', ${FALLBACK.serif}`,
  );
  const deck = D.readDeck({
    fonts: { display: 'Avenir Next', text: 'Inter', mono: 'Geist Mono' },
    slides: [
      {
        els: [
          {
            type: 'text',
            text: ['Hi'],
            x: 0,
            y: 0,
            w: 400,
            h: 100,
            style: { font: 'Hoefler Text' },
          },
        ],
      },
    ],
  });
  assert.equal(deck.fonts.display, 'Avenir Next');
  assert.equal(deck.slides[0].els[0].style.font, 'Hoefler Text');
  assert.deepEqual(
    D.fontsOf(deck)
      .filter((f) => f.css)
      .map((f) => f.name),
    ['Inter', 'Geist Mono'],
  );
});

test('Replace sets a missing font’s replacement wherever it’s used', () => {
  const deck = D.readDeck({
    fonts: { display: 'Avenir Next', text: 'Avenir Next', mono: 'Geist Mono' },
    slides: [
      {
        els: [
          {
            type: 'text',
            text: ['A'],
            x: 0,
            y: 0,
            w: 400,
            h: 100,
            style: { font: 'Avenir Next' },
          },
          {
            type: 'text',
            text: ['B'],
            x: 0,
            y: 200,
            w: 400,
            h: 100,
            style: { font: 'display' },
          },
          {
            type: 'table',
            cells: [
              ['a', 'b'],
              ['1', '2'],
            ],
            x: 0,
            y: 400,
            w: 400,
            h: 200,
            style: { font: 'Avenir Next' },
          },
        ],
      },
    ],
  });
  const d = D.replaceFont(deck, 'Avenir Next', 'Figtree');
  assert.deepEqual(d.fonts, {
    display: 'Figtree',
    text: 'Figtree',
    mono: 'Geist Mono',
  });
  assert.deepEqual(
    d.slides[0].els.map((e) => e.style.font),
    ['Figtree', 'display', 'Figtree'],
  );
  const edit = {
    clips: [
      { id: 'a', kind: 'text', font: 'Avenir Next' },
      { id: 'b', kind: 'text' },
      {
        id: 'c',
        kind: 'video',
        html: {
          f: { '--font-display': 'Avenir Next', '--font-text': 'Inter' },
        },
      },
    ],
    cap: { on: true, style: { font: 'Avenir Next', size: 60 } },
  };
  const e = E.replaceFont(edit, 'Avenir Next', 'Anton');
  assert.deepEqual(
    e.clips.map((c) => c.font ?? null),
    ['Anton', null, null],
  );
  assert.deepEqual(e.clips[2].html.f, {
    '--font-display': 'Anton',
    '--font-text': 'Inter',
  });
  assert.deepEqual(e.cap.style, { font: 'Anton', size: 60 });
  assert.equal(E.replaceFont({ clips: [] }, 'X', 'Y').cap, undefined);
  const comp = {
    items: [
      { id: 1, type: 'text', font: 'Avenir Next' },
      { id: 2, type: 'text', font: 'serif' },
      { id: 3, type: 'image' },
    ],
  };
  assert.deepEqual(
    replaceLayerFont(comp, 'Avenir Next', 'Caveat').items.map((it) => it.font),
    ['Caveat', 'serif', undefined],
  );
  assert.deepEqual(
    replaceLayerFont(comp, 'Playfair Display', 'Lora').items.map(
      (it) => it.font,
    ),
    ['Avenir Next', 'Lora', undefined],
  );
});
