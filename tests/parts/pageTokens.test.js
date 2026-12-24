import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeVariables,
  setVarInCss,
  varSpot,
  writtenVar,
  rulesOf,
  declsOf,
  pageTokensOf,
} from '../../src/backend/design/pageTokens.js';

const PAGE = `:root { --beige: #EFE9DF; --char:#2B2B2D }
@media (prefers-color-scheme: dark) { :root { --beige: #111 } }
body { background: #efe9df; color: #2b2b2d; font-family: 'Jost', sans-serif }
h1, .hero-title { color: #1a3c34; font-family: "Cormorant Garamond", serif; }
.btn { background: #E9B949; color: white; border: 1px solid rgba(43,43,45,.2); box-shadow: 0 2px 8px rgba(0,0,0,.25) }
.card { background: url("data:image/svg+xml,%23fff") , linear-gradient(#ff0000, #00ff00); content: "#abc" }
a:hover { color: #E9B949 /* brand */ }
code { font-family: ui-monospace, monospace }
`;

test('a variable changes where the page declares it, not in a dark mode or a local rule', () => {
  const out = setVarInCss(PAGE, '--beige', '#ffffff');
  assert.match(out, /:root \{ --beige: #ffffff; --char:#2B2B2D \}/);
  assert.match(out, /:root \{ --beige: #111 \}/);
  assert.equal(setVarInCss('.card { --beige: red }', '--beige', 'blue'), null);
  assert.equal(
    setVarInCss(':root{--a:1} @layer x{:root{--a:2}}', '--a', '3'),
    ':root{--a:1} @layer x{:root{--a:3}}',
  );
  assert.equal(setVarInCss(':root{--A:1}', '--a', '3'), null);
  assert.equal(setVarInCss(':root{--a:1}', '--a', 'red;} body{x:y'), null);
  assert.equal(
    setVarInCss('html { --a: 1 !important }', '--a', '2'),
    'html { --a: 2 !important }',
  );
  assert.equal(
    writtenVar(
      ':root{--text-h1-family: var(--font-heading)}',
      '--text-h1-family',
    ),
    'var(--font-heading)',
  );
  assert.equal(varSpot(':root{}', '--a'), null);
});

test('reading CSS skips comments and strings with braces in them', () => {
  const css =
    '/* a { b } */ .x { content: "}"; color: red } @font-face { font-family: X } @media (min-width: 1px) { .y { color: blue } }';
  const rules = rulesOf(css);
  assert.deepEqual(
    rules.map((r) => r.sel),
    ['.x', '.y'],
  );
  assert.deepEqual(rules[1].wrap, ['@media (min-width: 1px)']);
  assert.deepEqual(
    declsOf(css, rules[0].start, rules[0].end).map((d) => [
      d.prop,
      css.slice(d.start, d.end),
    ]),
    [
      ['content', '"}"'],
      ['color', 'red'],
    ],
  );
  assert.deepEqual(
    pageTokensOf([':root{--a: #fff}', 'html{--a: #000; --b: 4px}']).map((t) => [
      t.name,
      t.value,
    ]),
    [
      ['--a', '#000'],
      ['--b', '4px'],
    ],
  );
});

test('Make variables names colours and fonts by their role and uses the page’s own', () => {
  const r = makeVariables(
    [
      { key: 's', css: PAGE },
      { key: 'p1', css: 'color: #e9b949; padding: 4px', sel: 'p' },
    ],
    pageTokensOf([PAGE]),
  );
  const by = Object.fromEntries(r.tokens.map((t) => [t.name, t.value]));
  assert.match(
    r.css.s,
    /body \{ background: var\(--beige\); color: var\(--char\); font-family: var\(--font-body\) \}/,
  );
  assert.equal(by['--color-heading'], '#1a3c34');
  assert.equal(by['--color-accent'], '#e9b949');
  assert.equal(by['--color-white'], '#ffffff');
  assert.equal(by['--font-body'], "'Jost', sans-serif");
  assert.equal(by['--font-heading'], '"Cormorant Garamond", serif');
  assert.equal(by['--font-mono'], 'ui-monospace, monospace');
  assert.match(
    r.css.s,
    /h1, \.hero-title \{ color: var\(--color-heading\); font-family: var\(--font-heading\); \}/,
  );
  assert.match(
    r.css.s,
    /a:hover \{ color: var\(--color-accent\) \/\* brand \*\/ \}/,
  );
  assert.match(
    r.css.s,
    /1px solid color-mix\(in srgb, var\(--char\) 20%, transparent\)/,
  );
  assert.match(r.css.s, /rgba\(0,0,0,\.25\)/);
  assert.match(r.css.s, /url\("data:image\/svg\+xml,%23fff"\)/);
  assert.match(r.css.s, /content: "#abc"/);
  assert.match(r.css.s, /:root \{ --beige: #EFE9DF; --char:#2B2B2D \}/);
  assert.match(r.css.s, /--beige: #111/);
  assert.equal(r.css.p1, 'color: var(--color-accent); padding: 4px');
  for (const t of r.tokens)
    assert.ok(
      Object.values(r.css).some((c) => c.includes(`var(${t.name})`)),
      t.name,
    );
  const again = makeVariables(
    [{ key: 's', css: r.css.s }],
    [...pageTokensOf([PAGE]), ...r.tokens],
  );
  assert.equal(again.count, 0);
  const taken = makeVariables(
    [{ key: 's', css: 'h1 { color: #123456 } h2 { color: #654321 }' }],
    [{ name: '--color-heading', value: '#000', type: 'color' }],
  );
  assert.ok(taken.tokens.every((t) => t.name !== '--color-heading'));
});
