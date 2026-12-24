import test from 'node:test';
import assert from 'node:assert/strict';
import {
  systemLook,
  cssToTokens,
  paletteShown,
  rgbOf,
} from '../../src/backend/designSystem.js';

const look = (css) => systemLook(cssToTokens(`:root{${css}}`));

test('a system card reads the parts its tokens play', () => {
  const l = look(`
    --color-bg:#e9eef2; --color-text:#1b2030; --color-heading:#161a29; --color-muted:#5c6575;
    --color-accent:#dd2cae; --color-on-accent:#fff;
    --font-heading:'Inter Tight', sans-serif; --font-body:"Inter", sans-serif;
    --text-display-family:var(--font-heading); --text-display-weight:700; --text-display-letter-spacing:-0.04em;
    --text-body-family:var(--font-body); --text-body-weight:400; --text-body-size:16px;
    --radius-sm:6px;`);
  assert.deepEqual(l.role, {
    bg: '--color-bg',
    heading: '--color-heading',
    text: '--color-text',
    muted: '--color-muted',
    accent: '--color-accent',
  });
  assert.deepEqual(
    l.fonts.map((f) => [f.name, f.role, f.weight]),
    [
      ['Inter Tight', 'Headings', '700'],
      ['Inter', 'Body', '400'],
    ],
  );
  assert.equal(l.headingSpacing, '-0.04em');
  assert.equal(l.colours.length, 6);
  assert.equal(l.styles, 2);
  assert.equal(l.radius, 6);
});

test('one family for both shows once; generic names read as words', () => {
  const l = look(
    `--font-heading: var(--font-body); --font-body: system-ui, sans-serif; --color-ink:#111;`,
  );
  assert.deepEqual(
    l.fonts.map((f) => [f.name, f.role]),
    [['System UI', 'Headings and body']],
  );
  assert.equal(l.role.heading, '--color-ink');
  assert.equal(l.role.bg, null);
});

test('a pill radius rounds the colours no more than 10px; none is 6px', () => {
  assert.equal(look(`--radius-sm:999px;`).radius, 10);
  assert.equal(look(`--radius-md:var(--r); --r:4px;`).radius, 4);
  assert.equal(look(`--color-bg:#fff;`).radius, 6);
});

test('fonts whose variables loop aren’t named', () => {
  const l = look(
    `--font-heading: var(--font-body); --font-body: var(--font-heading); --font-mono: 'IBM Plex Mono';`,
  );
  assert.deepEqual(l.fonts, []);
});

test('the colours read as a palette: accent first, greys light to dark, then hues; not the page colour', () => {
  const l = look(
    `--color-bg:#f3f4f5; --color-text:#111; --color-plum:#6d4b8f; --color-accent:hsl(330, 70%, 50%); --color-white:#fff; --color-sea:rgb(47, 111, 115); --color-mid:#888;`,
  );
  assert.deepEqual(
    l.palette.map((c) => c.name),
    [
      '--color-accent',
      '--color-white',
      '--color-mid',
      '--color-text',
      '--color-sea',
      '--color-plum',
    ],
  );
  assert.equal(l.dark, false);
  assert.equal(look(`--color-bg:#0f1115;`).dark, true);
});

test('past the room, close greys fold into +N and every hue stays', () => {
  const greys = [
    '#ffffff',
    '#fafafa',
    '#f5f5f5',
    '#888888',
    '#222222',
    '#202020',
    '#1e1e1e',
    '#000000',
  ];
  const hues = ['#e8b04a', '#2f6f73', '#6d4b8f', '#c4566a'];
  const l = look(
    [
      ...greys.map((v, i) => `--color-g${i}:${v};`),
      ...hues.map((v, i) => `--color-h${i}:${v};`),
    ].join(''),
  );
  const { shown, rest } = paletteShown(l.palette, 10);
  assert.equal(shown.length, 9);
  assert.equal(rest.length, 3);
  for (const h of ['--color-h0', '--color-h1', '--color-h2', '--color-h3'])
    assert.ok(
      shown.some((c) => c.name === h),
      h,
    );
  assert.ok(
    shown.some((c) => c.name === '--color-g0') &&
      shown.some((c) => c.name === '--color-g7'),
  );
  assert.deepEqual(paletteShown(l.palette, 12).rest, []);
});

test('a ladder spreads over the scale, largest first', () => {
  const st = (n, size) => `--text-${n}-size:${size}; --text-${n}-weight:500;`;
  const l = look(
    st('display', 'clamp(48px, 8vw, 96px)') +
      st('h1', '3rem') +
      st('h2', '32px') +
      st('h3', '24px') +
      st('body', '16px') +
      st('small', '14px') +
      st('label', '12px'),
  );
  assert.deepEqual(
    l.ladder.map((t) => [t.style, t.px]),
    [
      ['display', 96],
      ['h2', 32],
      ['body', 16],
      ['label', 12],
    ],
  );
  assert.deepEqual(rgbOf('#abc'), [170, 187, 204]);
  assert.equal(rgbOf('oklch(70% 0.1 200)'), null);
});

test('one colour under two names shows once, named by both', () => {
  const l = look(
    `--color-surface:#fff; --color-on-accent:#FFFFFF; --color-ink:#111; --color-veil:#ffffff80;`,
  );
  assert.deepEqual(
    l.palette.map((c) => c.same),
    [
      ['--color-surface', '--color-on-accent'],
      ['--color-veil'],
      ['--color-ink'],
    ],
  );
});

test('fallbacks, rem, system font names, its own weights and named colours', () => {
  const l =
    look(`--font-heading: var(--font-display, var(--font-body)); --font-body: -apple-system, BlinkMacSystemFont, sans-serif;
    --radius-sm: 0.5rem; --brand: #e8b04a; --color-accent: var(--brand); --color-bg: #fff;`);
  assert.deepEqual(
    l.fonts.map((f) => [f.name, f.role, f.weight]),
    [['System UI', 'Headings and body', null]],
  );
  assert.equal(l.radius, 8);
  assert.equal(l.role.accent, '--color-accent');
  assert.equal(l.palette[0].name, '--color-accent');
});
