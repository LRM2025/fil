import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_FRAME,
  deadLinks,
  cleanLinks,
  cleanInfo,
  specificity,
  cmpSpec,
} from '../../src/backend/design/reactFrame.js';
import { routePath } from '../../src/backend/reactApp.js';

test('the studio’s preview script is JavaScript as written', () => {
  const code = /<script data-fil-studio>([\s\S]*)<\/script>$/.exec(
    STUDIO_FRAME,
  )[1];
  assert.doesNotThrow(() => new Function(code));
  assert.ok(!/<\/script/i.test(code));
});

test('specificity counts as the browser does', () => {
  assert.deepEqual(specificity('.a'), [0, 1, 0]);
  assert.deepEqual(specificity('.side-cards h2'), [0, 1, 1]);
  assert.deepEqual(specificity('#x .y:hover'), [1, 2, 0]);
  assert.deepEqual(specificity('a::before'), [0, 0, 2]);
  assert.deepEqual(specificity(':where(.x) .y'), [0, 1, 0]);
  assert.deepEqual(specificity('.nav[aria-current="page"]'), [0, 2, 0]);
  assert.ok(
    cmpSpec(specificity('.page .home__h1'), specificity('.page h1')) > 0,
  );
});

test('links lead nowhere only when nothing is there', () => {
  const pages = [{ path: '/' }, { path: '/posts/:slug' }, { path: '/docs/*' }];
  const links = cleanLinks([
    { href: '#/', text: 'Home', route: true },
    { href: '#/posts/first', text: 'First', route: true },
    { href: '#/docs/a/b', text: 'Docs', route: true },
    { href: '#/cart', text: 'Cart', route: true },
    { href: '#pricing', text: 'Pricing', found: false },
    { href: '#team', text: 'Team', found: true },
  ]);
  assert.deepEqual(
    deadLinks(links, pages, routePath).map((l) => l.href),
    ['#/cart', '#pricing'],
  );
  assert.deepEqual(
    deadLinks(links, null, routePath).map((l) => l.href),
    ['#pricing'],
  );
});

test('what a page posts is checked before it’s used', () => {
  assert.deepEqual(
    cleanLinks([
      null,
      { href: 5 },
      { href: 'x' },
      { href: '#a', text: { evil: 1 }, route: 'yes', found: 'no' },
    ]),
    [{ href: '#a', text: '', route: false, nav: false, found: null }],
  );
  assert.equal(cleanLinks('nope').length, 0);
  assert.equal(cleanInfo(null), null);
  assert.equal(cleanInfo({ src: 3 }), null);
  const i = cleanInfo({
    src: 'src/App.jsx:2',
    idx: -1,
    styles: { color: 7, width: '10px' },
    from: {
      color: {
        module: 'src/index.css',
        selector: '.a',
        matched: '.a',
        context: ['x', 9],
        spec: [0, 1, 'x'],
        imp: 'true',
      },
      width: { inline: true, value: '10px' },
    },
    parents: [{ src: 'src/App.jsx:1', tag: 'main' }, { tag: 'nope' }],
    text: 4,
  });
  assert.equal(i.idx, 0);
  assert.equal(i.text, null);
  assert.deepEqual(i.styles, { color: '', width: '10px' });
  assert.deepEqual(i.from.color, {
    module: 'src/index.css',
    selector: '.a',
    matched: '.a',
    context: ['x', ''],
    spec: null,
    imp: false,
    value: '',
  });
  assert.deepEqual(i.from.width, { inline: true, value: '10px' });
  assert.equal(i.parents.length, 1);
  const v = cleanInfo({
    src: 'src/A.jsx:0',
    from: {
      'background-color': {
        inline: true,
        value: 'var(--card)',
        via: 'background',
        sets: ['background-color', 5],
      },
      color: { inline: true, value: 'red', via: '', sets: 'x' },
    },
  });
  assert.deepEqual(v.from['background-color'], {
    inline: true,
    value: 'var(--card)',
    via: 'background',
    sets: ['background-color'],
  });
  assert.deepEqual(v.from.color, {
    inline: true,
    value: 'red',
    via: '',
    sets: null,
  });
});

test('a link to a place that’s one of the app’s pages isn’t dead', () => {
  const pages = [{ path: '/' }, { path: '/about' }];
  const links = cleanLinks([
    { href: '#about', text: 'About', found: false },
    { href: '#how', text: 'How', found: false },
  ]);
  assert.deepEqual(
    deadLinks(links, pages, routePath).map((l) => l.href),
    ['#how'],
  );
});

test('a page’s outline runs inside an app’s frame, on nothing but itself', async () => {
  const { pageOutline } =
    await import('../../src/backend/design/agentOutline.js');
  const { DOMParser } = await import('linkedom');
  assert.match(STUDIO_FRAME, /filDesign === 'pageRead'/);
  const alone = new Function(`return (${pageOutline.toString()})`)();
  const doc = new DOMParser().parseFromString(
    '<!doctype html><html><head><title>Tea</title></head><body><div id="root"><section data-name="Hero"><h1>Slow mornings</h1><a href="#/teas">Teas</a></section><div hidden><h2>Not shown</h2></div></div></body></html>',
    'text/html',
  );
  const out = alone(doc);
  assert.match(out, /H1: Slow mornings/);
  assert.match(out, /Link: Teas/);
  assert.ok(!/Not shown/.test(out));
});
