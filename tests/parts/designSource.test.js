import test from 'node:test';
import assert from 'node:assert/strict';
import {
  jsxElements,
  ownText,
  withText,
  classesOf,
  withClass,
  inlineStyle,
  withStyle,
  styleChange,
} from '../../src/backend/design/jsxSource.js';
import {
  cssRules,
  findRule,
  setDecl,
  setDeclAt,
} from '../../src/backend/design/cssEdit.js';

const HERO = `import './Hero.css';
export default function Hero({ headline, features }) {
  return (
    <main className="hero">
      <h1 className="hero__title">{headline.map((w) => <span key={w} style={{display:'block'}}>{w}</span>)}</h1>
      <p>
        Cameras that watch   so you don't
      </p>
      <Badge label="new" />
      <a className={\`hero__cta\`} href="#/order">{'Order now'}</a>
      <ul>{features.map((f) => <li key={f.slug} className={f.on ? 'on' : ''}>{f.title}</li>)}</ul>
    </main>
  );
}`;

test('a module’s elements, numbered in source order', () => {
  const els = jsxElements(HERO, 'src/components/Hero.jsx');
  assert.deepEqual(
    els.map((e) => [e.name, e.host]),
    [
      ['main', true],
      ['h1', true],
      ['span', true],
      ['p', true],
      ['Badge', false],
      ['a', true],
      ['ul', true],
      ['li', true],
    ],
  );
  assert.equal(jsxElements('export default () => <div>', 'src/x.jsx'), null);
  assert.equal(
    jsxElements(
      'const f = (x: number): JSX.Element => <b>{x}</b>;',
      'src/x.tsx',
    ).length,
    1,
  );
});

test('text written in an element changes where it’s written', () => {
  const els = jsxElements(HERO);
  const p = els[3];
  assert.equal(ownText(p), "Cameras that watch so you don't");
  const out = withText(HERO, p, 'Watch <everything> {now} & more');
  assert.match(
    out,
    /<p>\n {8}Watch &lt;everything&gt; &#123;now&#125; &amp; more\n {6}<\/p>/,
  );
  assert.equal(ownText(jsxElements(out)[3]), 'Watch <everything> {now} & more');
  const a = els[5];
  assert.equal(ownText(a), 'Order now');
  assert.match(
    withText(HERO, a, 'Buy "it"'),
    /href="#\/order">\{"Buy \\"it\\""\}<\/a>/,
  );
  assert.equal(ownText(els[1]), null);
  assert.equal(withText(HERO, els[7], 'x'), null);
});

test('classes are added as they’re written', () => {
  const els = jsxElements(HERO);
  assert.deepEqual(classesOf(els[0]), ['hero']);
  assert.deepEqual(classesOf(els[5]), ['hero__cta']);
  assert.deepEqual(classesOf(els[3]), []);
  assert.equal(classesOf(els[7]), null);
  assert.match(
    withClass(HERO, els[3], 'hero__lede'),
    /<p className="hero__lede">/,
  );
  assert.match(withClass(HERO, els[0], 'dark'), /<main className="hero dark">/);
  assert.match(withClass(HERO, els[5], 'big'), /className=\{"hero__cta big"\}/);
  assert.match(
    withClass(HERO, els[7], 'x'),
    /className=\{`\$\{f\.on \? 'on' : ''\} x`\}/,
  );
});

test('inline styles change in their object', () => {
  const els = jsxElements(HERO);
  const span = els[2];
  assert.deepEqual(inlineStyle(span), { display: 'block' });
  assert.match(
    withStyle(HERO, span, 'display', 'inline-block'),
    /style=\{\{display:"inline-block"\}\}/,
  );
  assert.match(
    withStyle(HERO, span, 'font-size', '24px'),
    /style=\{\{display:'block', fontSize: "24px"\}\}/,
  );
  assert.match(
    withStyle(HERO, span, 'opacity', '0.5'),
    /fontSize|opacity: 0\.5/,
  );
  assert.match(withStyle(HERO, span, 'display', null), /style=\{\{\}\}/);
  assert.match(
    withStyle(HERO, els[3], 'color', 'var(--color-accent)'),
    /<p style=\{\{ color: "var\(--color-accent\)" \}\}>/,
  );
  assert.match(
    withStyle(HERO, els[3], '--gap', '4px'),
    /<p style=\{\{ "--gap": "4px" \}\}>/,
  );
});

const MIN = `.nav{display:flex;gap:var(--space-3)}
.nav__link{font-size:13px;color:inherit}
@media(max-width:640px){.nav{flex-wrap:wrap}.nav__link{font-size:12px}}
@keyframes spin{from{transform:none}to{transform:rotate(1turn)}}`;
const PRETTY = `/* The hero */
.hero {
  display: flex;
  padding: 20px;
}

.hero h1,
.hero h2 {
  color: var(--color-heading); /* titles */
}
`;

test('rules are found where they’re written', () => {
  const rules = cssRules(MIN);
  assert.deepEqual(
    rules.map((r) => [r.selector, r.context.join('|')]),
    [
      ['.nav', ''],
      ['.nav__link', ''],
      ['.nav', '@media(max-width:640px)'],
      ['.nav__link', '@media(max-width:640px)'],
    ],
  );
  assert.deepEqual(
    rules[1].decls.map((d) => [d.prop, d.value]),
    [
      ['font-size', '13px'],
      ['color', 'inherit'],
    ],
  );
  assert.equal(
    findRule(MIN, '.nav__link', ['(max-width: 640px)']).decls[0].value,
    '12px',
  );
  assert.equal(
    findRule(PRETTY, '.hero h1, .hero h2').decls[0].value,
    'var(--color-heading)',
  );
});

test('a declaration is set in its rule, in the sheet’s own style', () => {
  assert.match(
    setDecl(MIN, { selector: '.nav__link' }, 'font-size', '15px'),
    /^\.nav__link\{font-size:15px;color:inherit\}$/m,
  );
  assert.match(
    setDecl(MIN, { selector: '.nav__link' }, 'letter-spacing', '0.02em'),
    /^\.nav__link\{font-size:13px;color:inherit;letter-spacing:0\.02em\}$/m,
  );
  assert.match(
    setDecl(
      MIN,
      { selector: '.nav__link', context: ['(max-width: 640px)'] },
      'font-size',
      '11px',
    ),
    /\.nav__link\{font-size:11px\}\}/,
  );
  assert.match(
    setDecl(MIN, { selector: '.nav__logo' }, 'color', 'red'),
    /\n\.nav__logo\{color:red\}\n$/,
  );
  const p1 = setDecl(PRETTY, { selector: '.hero' }, 'gap', '12px');
  assert.match(
    p1,
    /\.hero \{\n {2}display: flex;\n {2}padding: 20px;\n {2}gap: 12px;\n\}/,
  );
  const p2 = setDecl(PRETTY, { selector: '.hero h1,.hero h2' }, 'color', 'red');
  assert.match(p2, /color: red; \/\* titles \*\//);
  const s = setDecl(
    '.a {\n  padding-top: 4px;\n  color: red;\n  padding-left: 2px;\n}',
    { selector: '.a' },
    'padding',
    '8px 12px',
    { clear: ['padding-top', 'padding-left'] },
  );
  assert.equal(s, '.a {\n  color: red;\n  padding: 8px 12px;\n}');
  assert.equal(
    setDecl('.a{color:red;margin:0}', { selector: '.a' }, 'color', null),
    '.a{margin:0}',
  );
  assert.match(
    setDecl(PRETTY, { selector: '.card' }, 'color', 'red', {}),
    /\n\.card \{\n {2}color: red;\n\}\n$/,
  );
  assert.match(
    setDecl(
      PRETTY,
      { selector: '.hero', context: ['(max-width: 640px)'] },
      'padding',
      '8px',
    ),
    /@media \(max-width: 640px\) \{\n {2}\.hero \{\n {4}padding: 8px;\n {2}\}\n\}\n$/,
  );
});

test('code that works a style or class out stays as it is', () => {
  const code = `export default function Bar({ pct, ...props }) {
  return <div className="bar"><i style={{ width: \`\${pct}%\`, opacity: 1 }} /><b {...props}>Bold&nbsp;text</b></div>;
}`;
  const els = jsxElements(code);
  assert.equal(withStyle(code, els[1], 'width', '120px'), null);
  assert.match(withStyle(code, els[1], 'opacity', '0.5'), /opacity: 0\.5/);
  assert.equal(els[2].spread, true);
  assert.equal(withClass(code, els[2], 'b2'), null);
  assert.equal(withStyle(code, els[2], 'color', 'red'), null);
  assert.equal(ownText(els[2]), 'Bold\u00a0text');
});

test('an !important is kept', () => {
  assert.equal(
    setDecl('.a{color:red !important}', { selector: '.a' }, 'color', 'blue'),
    '.a{color:blue !important}',
  );
});

test('a shorthand in a style that gives a property its value is rewritten, or written after', () => {
  const LONG = {
    background: ['background-image', 'background-color'],
    border: [
      'border-top-width',
      'border-top-style',
      'border-top-color',
      'border-right-color',
      'border-bottom-color',
      'border-left-color',
    ],
    'border-color': [
      'border-top-color',
      'border-right-color',
      'border-bottom-color',
      'border-left-color',
    ],
  };
  const covers = (s, p) => s === p || !!LONG[s]?.includes(p);
  const colour = (v) => /^(#\w+|rgb\(.*\)|currentcolor|red|blue)$/.test(v);
  const gives = (s, v) => {
    if (s === 'background-color') return colour(v) ? { [s]: v } : null;
    if (s === 'background')
      return colour(v)
        ? { 'background-color': v }
        : /url|gradient/.test(v)
          ? { 'background-image': v }
          : null;
    if (s === 'border-color')
      return colour(v) ? Object.fromEntries(LONG[s].map((p) => [p, v])) : null;
    if (s === 'border')
      return {
        'border-top-width': '1px',
        'border-top-style': 'solid',
        'border-top-color': 'red',
      };
    return { [s]: v };
  };
  const CARD = `export default function Card() {
  return <article style={{ background: 'var(--card)', borderRadius: 14, padding: 18 }}><h3>Lantern</h3></article>;
}`;
  const path = 'src/components/Card.jsx';
  const had = { via: 'background', sets: ['background-color'] };
  const fill = styleChange(CARD, path, 0, 'background-color', '#fde68a', {
    covers,
    gives,
    had,
  });
  assert.match(
    fill.code,
    /style=\{\{ background: "#fde68a", borderRadius: 14, padding: 18 \}\}/,
  );
  assert.deepEqual(fill.fwd, [
    ['background-color', null],
    ['background', '#fde68a'],
    ['border-radius', '14px'],
    ['padding', '18px'],
  ]);
  assert.deepEqual(fill.back, [
    ['background-color', null],
    ['background', 'var(--card)'],
    ['border-radius', '14px'],
    ['padding', '18px'],
  ]);
  assert.match(
    styleChange(CARD, path, 0, 'background-color', 'var(--accent)', {
      covers,
      gives,
      had,
    }).code,
    /background: "var\(--accent\)", borderRadius/,
  );
  const none = styleChange(CARD, path, 0, 'background-color', null, {
    covers,
    gives,
    had,
  });
  assert.match(none.code, /style=\{\{ borderRadius: 14, padding: 18 \}\}/);
  assert.deepEqual(none.back.slice(0, 2), [
    ['background-color', null],
    ['background', 'var(--card)'],
  ]);
  const after = styleChange(CARD, path, 0, 'background-color', '#fde68a', {
    covers,
    gives,
  });
  assert.match(
    after.code,
    /style=\{\{ background: 'var\(--card\)', borderRadius: 14, padding: 18, backgroundColor: "#fde68a" \}\}/,
  );
  assert.deepEqual(after.fwd, [
    ['background', 'var(--card)'],
    ['border-radius', '14px'],
    ['padding', '18px'],
    ['background-color', '#fde68a'],
  ]);
  assert.deepEqual(after.back[0], ['background-color', null]);
  const again = styleChange(
    after.code,
    path,
    0,
    'background-color',
    '#ffffff',
    { covers, gives },
  );
  assert.match(again.code, /backgroundColor: "#ffffff" \}\}/);
  assert.deepEqual(again.back, [['background-color', '#fde68a']]);
  const plain = `const A = () => <div style={{ color: 'red', background: '#fff' }} />;`;
  assert.match(
    styleChange(plain, 'src/A.jsx', 0, 'background-color', '#000', {
      covers,
      gives,
    }).code,
    /style=\{\{ color: 'red', background: "#000" \}\}/,
  );
  const bordered = `const B = () => <div style={{ border: '1px solid var(--line)', borderRadius: 8 }} />;`;
  const clear = LONG['border-color'];
  const b = styleChange(bordered, 'src/B.jsx', 0, 'border-color', 'blue', {
    clear,
    covers,
    gives,
    had: { via: 'border', sets: LONG.border },
  });
  assert.match(
    b.code,
    /style=\{\{ border: '1px solid var\(--line\)', borderRadius: 8, borderColor: "blue" \}\}/,
  );
  assert.deepEqual(b.back, [
    ['border-color', null],
    ...clear.map((p) => [p, null]),
    ['border', '1px solid var(--line)'],
    ['border-radius', '8px'],
  ]);
  const plainSize = `const C = () => <h1 style={{ fontSize: 44, paddingTop: 4, color: 'red' }}>Hi</h1>;`;
  const size = styleChange(plainSize, 'src/C.jsx', 0, 'font-size', '56px', {
    covers,
    gives,
  });
  assert.match(
    size.code,
    /style=\{\{ fontSize: "56px", paddingTop: 4, color: 'red' \}\}/,
  );
  assert.deepEqual(size.back, [
    ['font-size', '44px'],
    ['padding-top', '4px'],
    ['color', 'red'],
  ]);
  const pad = styleChange(plainSize, 'src/C.jsx', 0, 'padding', '8px', {
    clear: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
    covers,
    gives,
  });
  assert.match(
    pad.code,
    /style=\{\{ fontSize: 44, color: 'red', padding: "8px" \}\}/,
  );
  assert.deepEqual(pad.back.at(-2), ['padding-top', '4px']);
  assert.equal(
    styleChange(
      `const D = (p) => <i style={p.s} />;`,
      'src/D.jsx',
      0,
      'color',
      'red',
      { covers, gives },
    ),
    null,
  );
});

test('a new rule goes before the rules for narrower widths', () => {
  const sheet = `.a {\n  color: red;\n}\n@media (max-width: 809px) {\n  .a {\n    color: blue;\n  }\n}\n`;
  const base = setDeclAt(
    sheet,
    { selector: '.b', context: [] },
    'color',
    'green',
  );
  assert.equal(
    base,
    `.a {\n  color: red;\n}\n.b {\n  color: green;\n}\n@media (max-width: 809px) {\n  .a {\n    color: blue;\n  }\n}\n`,
  );
  const tab = setDeclAt(
    sheet,
    { selector: '.a', context: ['(max-width: 1199px)'] },
    'font-size',
    '56px',
  );
  assert.ok(tab.indexOf('max-width: 1199px') < tab.indexOf('max-width: 809px'));
  assert.equal(
    cssRules(tab).find((r) => r.context.length && /1199/.test(r.context[0]))
      .decls[0].value,
    '56px',
  );
  const ph = setDeclAt(
    sheet,
    { selector: '.a', context: ['(max-width: 809px)'] },
    'opacity',
    '0.5',
  );
  assert.equal(
    ph,
    setDecl(
      sheet,
      { selector: '.a', context: ['(max-width: 809px)'] },
      'opacity',
      '0.5',
    ),
  );
  assert.match(ph, /color: blue;\n {4}opacity: 0\.5;/);
  assert.equal(
    setDeclAt(sheet, { selector: '.a', context: [] }, 'color', 'pink'),
    setDecl(sheet, { selector: '.a', context: [] }, 'color', 'pink'),
  );
  assert.equal(
    setDeclAt(
      '.a { color: red; }',
      { selector: '.b', context: [] },
      'color',
      'green',
    ),
    '.a { color: red; }\n.b { color: green; }\n',
  );
});
