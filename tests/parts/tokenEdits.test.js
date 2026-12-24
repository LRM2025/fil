import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import {
  addRename,
  buildSystem,
  cssToTokens,
  dtcgExport,
  dtcgImport,
  renamesOf,
  seedScales,
  systemFromPage,
  tokensOf,
  tokensToCss,
  withGuide,
  withRenames,
  withTokens,
} from '../../src/backend/designSystem.js';
import {
  addVarToCss,
  dropVarDecl,
  moveVars,
  moveVarsInHtml,
  renameVarDecl,
  setVarInCss,
  tokenMoves,
  typedVarName,
  uniqueVar,
  varUses,
} from '../../src/backend/design/pageTokens.js';
import { syncPage } from '../../src/backend/design/components.js';
import { pageInStep } from '../../src/backend/siteSync.js';

withDom();

const TOKENS = [
  {
    name: '--color-bg',
    value: '#f6f1ea',
    type: 'color',
    description: 'Page background',
  },
  { name: '--color-accent', value: '#b4532a', type: 'color' },
  { name: '--radius-md', value: '14px', type: 'dimension' },
];
const page = (tokens = TOKENS) =>
  withTokens(
    `<!doctype html><html><head><title>Home</title><style>body { background: var(--color-bg); } .btn { color: var(--color-accent); border-radius: var(--radius-md, 8px); }</style></head><body><a class="btn" style="border-color: var(--color-accent)">Go</a></body></html>`,
    tokens,
    { system: 'SYS' },
  );

test('a token’s uses: counted, renamed with their fallback kept, or replaced by its value', () => {
  const css =
    '.a { color: var(--color-accent); border: 1px solid var(--color-accent, red); background: var(--x, var(--color-accent)); }';
  assert.equal(varUses(css, '--color-accent'), 3);
  assert.equal(varUses(css, '--color-acc'), 0);
  assert.equal(
    moveVars(css, { '--color-accent': { to: '--color-brand' } }),
    '.a { color: var(--color-brand); border: 1px solid var(--color-brand, red); background: var(--x, var(--color-brand)); }',
  );
  assert.equal(
    moveVars(css, { '--color-accent': { value: '#b4532a' } }),
    '.a { color: #b4532a; border: 1px solid #b4532a; background: var(--x, #b4532a); }',
  );
  assert.equal(
    moveVars('a { b: var(--x, var(--y)); }', {
      '--x': { value: '1px' },
      '--y': { to: '--z' },
    }),
    'a { b: 1px; }',
  );
  assert.equal(
    moveVars('a { b: var(--color-accent-2); }', {
      '--color-accent': { value: 'red' },
    }),
    'a { b: var(--color-accent-2); }',
  );
});

test('a system’s renames are kept with it, chained and undone without loops', () => {
  let r = addRename(new Map(), '--color-accent', '--color-brand');
  r = addRename(r, '--color-brand', '--color-primary');
  assert.deepEqual(
    [...r],
    [
      ['--color-accent', '--color-primary'],
      ['--color-brand', '--color-primary'],
    ],
  );
  r = addRename(r, '--color-primary', '--color-accent');
  assert.deepEqual(
    [...r],
    [
      ['--color-brand', '--color-accent'],
      ['--color-primary', '--color-accent'],
    ],
  );
  const sys = buildSystem({ name: 'S', tokens: TOKENS });
  const with1 = withRenames(sys, r);
  assert.match(
    with1,
    /<meta name="fil-system" content="1">\n<meta name="fil-renamed" content="--color-brand=--color-accent --color-primary=--color-accent">/,
  );
  assert.deepEqual([...renamesOf(with1)], [...r]);
  assert.equal(withRenames(with1, new Map()), sys);
  assert.deepEqual([...renamesOf(withGuide(with1, TOKENS))], [...r]);
});

test('pages follow a token renamed or deleted in their system, on the server as in the Design tab', () => {
  const renamed = TOKENS.map((t) =>
    t.name === '--color-accent' ? { ...t, name: '--color-brand' } : t,
  );
  const sys = withRenames(
    buildSystem({ name: 'S', tokens: renamed }),
    new Map([['--color-accent', '--color-brand']]),
  );
  const after = syncPage(page(), sys, 'SYS');
  assert.match(
    after,
    /\.btn \{ color: var\(--color-brand\); border-radius: var\(--radius-md, 8px\); \}/,
  );
  assert.match(after, /style="border-color: var\(--color-brand\)"/);
  assert.ok(!/--color-accent/.test(after));
  const gone = buildSystem({
    name: 'S',
    tokens: TOKENS.filter((t) => t.name !== '--radius-md'),
  });
  const after2 = pageInStep(page(), { system: { text: gone, node: 'SYS' } });
  assert.match(after2, /border-radius: 14px;/);
  assert.ok(!/--radius-md/.test(after2));
  assert.equal(
    pageInStep(after2, { system: { text: gone, node: 'SYS' } }),
    after2,
  );
  const own = page().replace(
    '<style>body',
    '<style>:root { --radius-md: 4px; } body',
  );
  assert.match(syncPage(own, gone, 'SYS'), /var\(--radius-md, 8px\)/);
  assert.deepEqual(
    tokenMoves(TOKENS, renamed, new Map([['--color-accent', '--color-brand']])),
    { '--color-accent': { to: '--color-brand' } },
  );
  assert.deepEqual(tokenMoves(TOKENS, renamed, new Map()), {
    '--color-accent': { value: '#b4532a' },
  });
});

test('a system’s own uses move without a DOM, quotes in inline styles kept whole', () => {
  const html = `<style data-fil-tokens>:root { --font-x: "Inter", sans-serif; }</style><style data-fil-css="card">.fc-card { font-family: var(--font-x); }</style><div style="font-family: var(--font-x)">a</div>`;
  const out = moveVarsInHtml(html, {
    '--font-x': { value: '"Inter", sans-serif' },
  });
  assert.match(out, /\.fc-card \{ font-family: "Inter", sans-serif; \}/);
  assert.match(out, /<div style="font-family: &quot;Inter&quot;, sans-serif">/);
  assert.match(out, /:root \{ --font-x: "Inter", sans-serif; \}/);
});

test('a page’s own variables added, renamed and deleted where it declares them', () => {
  const css =
    ':root {\n  --a: 1px; /* dimension */\n  --b: red;\n}\n@media (max-width: 600px) { :root { --a: 2px; } }\n.x { width: var(--a); }';
  const added = addVarToCss(css, '--c', '#fff');
  assert.match(added, /--b: red;\n  --c: #fff;\n\}/);
  assert.equal(
    addVarToCss('.x { a: b; }', '--c', '#fff'),
    ':root {\n  --c: #fff;\n}\n.x { a: b; }',
  );
  assert.equal(addVarToCss(css, '--c', 'red; } body { x'), null);
  const renamed = renameVarDecl(css, '--a', '--size');
  assert.match(renamed, /--size: 1px; \/\* dimension \*\//);
  assert.match(renamed, /:root \{ --size: 2px; \}/);
  const dropped = dropVarDecl(css, '--a');
  assert.equal(dropped.split('\n')[1], '  --b: red;');
  assert.ok(!/--a: 1px/.test(dropped));
  assert.equal(setVarInCss(dropped, '--a', '3px'), null);
});

test('a name typed for a token is made one, in its group', () => {
  assert.equal(typedVarName('Highlight', '--color'), '--color-highlight');
  assert.equal(typedVarName('color-highlight', '--color'), '--color-highlight');
  assert.equal(typedVarName('--brand 2', '--color'), '--color-brand-2');
  assert.equal(typedVarName('  ', '--color'), null);
  assert.equal(typedVarName('xl', '--space'), '--space-xl');
  assert.equal(
    uniqueVar('--color-new', ['--color-new', '--color-new-2']),
    '--color-new-3',
  );
});

test('a token’s dark value is written for dark screens and data-theme="dark", and read back', () => {
  const tokens = [
    { name: '--color-bg', value: '#ffffff', type: 'color', dark: '#111111' },
    { name: '--color-text', value: '#111111', type: 'color' },
  ];
  const css = tokensToCss(tokens);
  assert.match(
    css,
    /@media \(prefers-color-scheme: dark\) \{\n  :root:not\(\[data-theme="light"\]\) \{\n    --color-bg: #111111;\n  \}\n\}/,
  );
  assert.match(
    css,
    /:root\[data-theme="dark"\] \{\n  --color-bg: #111111;\n\}/,
  );
  assert.deepEqual(cssToTokens(css), [
    { name: '--color-bg', value: '#ffffff', type: 'color', dark: '#111111' },
    { name: '--color-text', value: '#111111', type: 'color' },
  ]);
  const sys = buildSystem({ name: 'S', tokens });
  assert.equal(tokensOf(sys)[0].dark, '#111111');
  const edited = setVarInCss(css, '--color-bg', '#fafafa');
  assert.equal(cssToTokens(edited)[0].value, '#fafafa');
  assert.equal(cssToTokens(edited)[0].dark, '#111111');
  assert.equal(
    tokensToCss([{ ...tokens[0], dark: 'red } body {' }]).includes(
      'prefers-color-scheme',
    ),
    false,
  );
  const json = dtcgExport(tokens);
  assert.deepEqual(json.color.bg.$extensions, {
    'fil.modes': { dark: '#111111' },
  });
  assert.equal(dtcgImport(json).tokens[0].dark, '#111111');
});

test('a system made from a page has text styles, and spacing and radius scales', () => {
  const made = systemFromPage(
    '<style>:root { --color-ink: #111; --font-heading: Georgia, serif; --font-body: system-ui, sans-serif; --radius-md: 14px; }</style>',
  );
  const names = made.tokens.map((t) => t.name);
  for (const n of [
    '--text-h1-size',
    '--text-h1-weight',
    '--text-h1-line-height',
    '--text-h1-letter-spacing',
    '--text-body-family',
    '--text-small-size',
    '--space-4',
    '--space-16',
    '--radius-sm',
    '--radius-lg',
    '--radius-pill',
  ])
    assert.ok(names.includes(n), n);
  const by = Object.fromEntries(made.tokens.map((t) => [t.name, t.value]));
  assert.equal(by['--text-h1-family'], 'var(--font-heading)');
  assert.equal(by['--text-body-family'], 'var(--font-body)');
  assert.equal(by['--radius-md'], '14px');
  assert.equal(by['--radius-sm'], '7px');
  const had = seedScales([
    { name: '--space-sm', value: '6px' },
    { name: '--text-h1-size', value: '40px' },
    { name: '--radius-sm', value: '2px' },
    { name: '--radius-lg', value: '9px' },
  ]);
  assert.ok(
    !had.some(
      (t) =>
        /^--space-\d/.test(t.name) ||
        t.name === '--text-h2-size' ||
        t.name === '--radius-md',
    ),
  );
});
