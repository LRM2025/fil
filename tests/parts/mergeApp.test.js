import test from 'node:test';
import assert from 'node:assert/strict';
import { mergedApp, dataChanges } from '../../src/backend/design/mergeApp.js';
import {
  modulesOf,
  withReactData,
  dataOf,
} from '../../src/backend/reactApp.js';

const app = (mods, data = null) =>
  withReactData(
    `<!doctype html><html><head><title>App</title></head><body><div id="root"></div>${Object.entries(
      mods,
    )
      .map(
        ([p, c]) =>
          `<script type="text/fil-module" data-fil-module="${p}">\n${c}\n</script>`,
      )
      .join('\n')}</body></html>`,
    data,
  );
const code = (t) =>
  Object.fromEntries(modulesOf(t).map((m) => [m.path, m.code]));
const hero = [
  'export default function Hero() {',
  '  return (',
  '    <section>',
  '      <h1>Rested</h1>',
  '      <p>Text</p>',
  '    </section>',
  '  );',
  '}',
].join('\n');

test('data changed on both sides in different places: both go in, nothing reported', () => {
  const data = {
    site: { name: 'Driftline', tagline: 'Sleep deeper.' },
    cta: 'Order',
    price: 299,
  };
  const base = app({ 'src/App.jsx': hero }, data);
  const mine = app(
    { 'src/App.jsx': hero.replace('Rested', 'Rested, they say') },
    { ...data, site: { ...data.site, tagline: 'Wake clearer.' } },
  );
  const next = app({ 'src/App.jsx': hero }, { ...data, price: 249 });
  const out = mergedApp(base, mine, next);
  assert.deepEqual(out.clash, []);
  assert.deepEqual(dataOf(out.text), {
    site: { name: 'Driftline', tagline: 'Wake clearer.' },
    cta: 'Order',
    price: 249,
  });
  assert.ok(code(out.text)['src/App.jsx'].includes('Rested, they say'));
  assert.equal(modulesOf(out.text).length, 1);
  assert.ok(!out.text.includes('\u0000'));
});

test('the same line of the data on both sides: theirs, and it says so', () => {
  const base = app({ 'src/App.jsx': hero }, { cta: 'Order' });
  const out = mergedApp(
    base,
    app({ 'src/App.jsx': hero }, { cta: 'Buy' }),
    app({ 'src/App.jsx': hero }, { cta: 'Get one' }),
  );
  assert.deepEqual(out.clash, ['settings']);
  assert.deepEqual(dataOf(out.text), { cta: 'Get one' });
});

test('modules added, taken out and changed beside a changed outside', () => {
  const base = app(
    { 'src/App.jsx': 'a', 'src/Hero.jsx': hero, 'src/Nav.jsx': 'n' },
    { x: 1, y: 2 },
  );
  const mine = app(
    {
      'src/App.jsx': 'a',
      'src/Hero.jsx': hero.replace('<p>Text</p>', '<p>Mine</p>'),
      'src/New.jsx': 'new',
    },
    { x: 5, y: 2 },
  );
  const next = app(
    { 'src/App.jsx': 'b', 'src/Hero.jsx': hero, 'src/Nav.jsx': 'n' },
    { x: 1, y: 7 },
  );
  const out = mergedApp(base, mine, next);
  assert.deepEqual(code(out.text), {
    'src/App.jsx': 'b',
    'src/Hero.jsx': hero.replace('<p>Text</p>', '<p>Mine</p>'),
    'src/New.jsx': 'new',
  });
  assert.deepEqual(dataOf(out.text), { x: 5, y: 7 });
  assert.deepEqual(out.clash, []);
});

test('a branch merged in: its lines stay where both changed the same ones, by module', () => {
  const base = app({ 'src/App.jsx': 'a', 'src/Hero.jsx': hero });
  const branch = app({
    'src/App.jsx': 'a',
    'src/Hero.jsx': hero.replace('Rested', 'Darker'),
  });
  const main = app({
    'src/App.jsx': 'b',
    'src/Hero.jsx': hero.replace('Rested', 'Lighter'),
  });
  const out = mergedApp(base, branch, main);
  assert.deepEqual(out.clash, ['src/Hero.jsx']);
  assert.ok(code(out.text)['src/Hero.jsx'].includes('Darker'));
  assert.equal(code(out.text)['src/App.jsx'], 'b');
});

test('what a branch changed in the data, as paths', () => {
  const was = app(
    {},
    {
      site: { tagline: 'A', name: 'N' },
      list: [{ t: 'one' }, { t: 'two' }],
      n: 3,
    },
  );
  const now = app(
    {},
    {
      site: { tagline: 'B', name: 'N' },
      list: [{ t: 'one' }, { t: 'zwei' }],
      n: 4,
      extra: 'new',
    },
  );
  assert.deepEqual(dataChanges(was, now), [
    'site.tagline',
    'list.1.t',
    'n',
    'extra',
  ]);
  assert.deepEqual(dataChanges(was, was), []);
  assert.deepEqual(dataChanges('<html></html>', '<html></html>'), []);
});
