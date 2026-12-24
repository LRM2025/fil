import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYSTEM_MIME,
  isSystemText,
  tokensOf,
  componentsOf,
  componentKey,
  componentHash,
  typeOf,
  groupOf,
  cssToTokens,
  tokensToCss,
  mergeTokens,
  dtcgImport,
  dtcgExport,
  tokensStudioImport,
  readTokenFile,
  buildSystem,
  systemName,
  withTokens,
  withGuide,
  composeSystem,
  exportFiles,
  readSystemJson,
  zipFiles,
  unzipFiles,
  crc32,
  readSystemFile,
  systemFromPage,
  blankPage,
  fontLinks,
} from '../../src/backend/designSystem.js';

const TOKENS = [
  {
    name: '--color-ink',
    value: '#2a1d16',
    type: 'color',
    description: 'Text and dark surfaces',
  },
  { name: '--color-cream', value: '#f7efe4', type: 'color' },
  { name: '--font-heading', value: "'Fraunces', serif", type: 'fontFamily' },
  { name: '--text-h1-size', value: '72px', type: 'dimension' },
  { name: '--text-h1-weight', value: '600', type: 'fontWeight' },
  { name: '--radius-md', value: '12px', type: 'dimension' },
  {
    name: '--shadow-card',
    value: '0 8px 24px rgba(0, 0, 0, 0.12)',
    type: 'shadow',
  },
];
const BUTTON = {
  key: 'button',
  name: 'Button',
  markup:
    '<a class="fc-button" data-fil-component="button" href="#"><span data-fil-part="p1">Shop the beans</span></a>',
  css: '@scope (.fc-button) { :scope { padding: 14px 28px; border-radius: var(--radius-md); background: var(--color-ink); color: var(--color-cream); } }',
};
const CARD = {
  key: 'bean-card',
  name: 'Bean card',
  markup:
    '<div class="fc-bean-card" data-fil-component="bean-card"><div><div>Huila, Colombia</div></div><p>Notes of cherry</p></div>',
  css: '@scope (.fc-bean-card) { :scope { border-radius: var(--radius-md); box-shadow: var(--shadow-card); } }',
};

test('tokens are CSS variables, with their type and description after them', () => {
  const css = tokensToCss(TOKENS);
  assert.match(
    css,
    /--color-ink: #2a1d16; \/\* color · Text and dark surfaces \*\//,
  );
  assert.deepEqual(cssToTokens(css), TOKENS);
  assert.deepEqual(
    cssToTokens(`:root{--brand:#C65A2E;--gap: 16px;--display:'Fraunces', serif;--ease:200ms;}
      html { --line: 1.4; } .x { --not-me: 1px }`).map((t) => [
      t.name,
      t.value,
      t.type,
    ]),
    [
      ['--brand', '#C65A2E', 'color'],
      ['--gap', '16px', 'dimension'],
      ['--display', "'Fraunces', serif", 'fontFamily'],
      ['--ease', '200ms', 'duration'],
      ['--line', '1.4', 'number'],
    ],
  );
  assert.equal(typeOf('--surface', 'white'), 'color');
  assert.equal(typeOf('--elevation-2', '0 2px 4px rgba(0,0,0,.2)'), 'shadow');
  assert.equal(typeOf('--font-weight-bold', '700'), 'fontWeight');
  assert.equal(groupOf(TOKENS[0]), 'Colours');
  assert.equal(groupOf(TOKENS[3]), 'Typography');
  assert.equal(groupOf(TOKENS[5]), 'Radius');
  assert.equal(groupOf(TOKENS[6]), 'Effects');
  assert.deepEqual(
    mergeTokens(TOKENS.slice(0, 2), [
      { name: '--color-ink', value: '#000000' },
      { name: '--space-4', value: '16px', type: 'dimension' },
    ]).map((t) => t.value),
    ['#000000', '#f7efe4', '16px'],
  );
});

test('W3C Design Tokens read and write back the same', () => {
  const dtcg = dtcgExport(TOKENS);
  assert.deepEqual(dtcg.color.ink, {
    $value: '#2a1d16',
    $type: 'color',
    $description: 'Text and dark surfaces',
  });
  assert.equal(dtcg.text.h1.size.$value, '72px');
  const back = dtcgImport(dtcg);
  assert.deepEqual(back.skipped, []);
  assert.deepEqual(
    back.tokens.map((t) => [t.name, t.value, t.type]),
    TOKENS.map((t) => [t.name, t.value, t.type]),
  );
  const r = dtcgImport({
    color: {
      $type: 'color',
      brand: {
        500: { $value: '#0a66ff' },
        primary: { $value: '{color.brand.500}' },
      },
      soft: {
        $value: {
          colorSpace: 'srgb',
          components: [1, 0.5, 0],
          alpha: 1,
          hex: '#ff8000',
        },
      },
    },
    space: { md: { $type: 'dimension', $value: { value: 16, unit: 'px' } } },
    shadow: {
      card: {
        $type: 'shadow',
        $value: {
          color: '#0000001f',
          offsetX: '0px',
          offsetY: '8px',
          blur: '24px',
          spread: '0px',
        },
      },
    },
    type: {
      h1: {
        $type: 'typography',
        $value: {
          fontFamily: ['Fraunces', 'serif'],
          fontSize: '72px',
          fontWeight: 600,
          lineHeight: 1.02,
        },
      },
    },
    weird: { $type: 'gradient', $value: { stops: [] } },
  });
  assert.deepEqual(
    r.tokens.map((t) => [t.name, t.value, t.type]),
    [
      ['--color-brand-500', '#0a66ff', 'color'],
      ['--color-brand-primary', 'var(--color-brand-500)', 'color'],
      ['--color-soft', '#ff8000', 'color'],
      ['--space-md', '16px', 'dimension'],
      ['--shadow-card', '0px 8px 24px 0px #0000001f', 'shadow'],
      ['--text-h1-family', 'Fraunces, serif', 'fontFamily'],
      ['--text-h1-size', '72px', 'dimension'],
      ['--text-h1-weight', '600', 'fontWeight'],
      ['--text-h1-line-height', '1.02', 'number'],
    ],
  );
  assert.deepEqual(r.skipped, ['weird']);
});

test('Tokens Studio files read too, their sets flattened', () => {
  const r = tokensStudioImport({
    global: {
      colors: {
        primary: { value: '#C65A2E', type: 'color', description: 'Ember' },
      },
      radii: { md: { value: '12', type: 'borderRadius' } },
      shadow: {
        card: {
          value: {
            x: 0,
            y: 8,
            blur: 24,
            spread: 0,
            color: '#0000001f',
            type: 'dropShadow',
          },
          type: 'boxShadow',
        },
      },
    },
    light: { colors: { bg: { value: '#fff8ef', type: 'color' } } },
    $themes: [],
  });
  assert.deepEqual(
    r.tokens.map((t) => [t.name, t.value, t.type]),
    [
      ['--colors-primary', '#C65A2E', 'color'],
      ['--colors-bg', '#fff8ef', 'color'],
      ['--radii-md', '12px', 'dimension'],
      ['--shadow-card', '0px 8px 24px 0px #0000001f', 'shadow'],
    ],
  );
  assert.equal(r.tokens[0].description, 'Ember');
  assert.equal(
    readTokenFile('tokens.json', JSON.stringify({ a: { $value: '#fff' } }))
      .kind,
    'Design Tokens (DTCG)',
  );
  assert.equal(
    readTokenFile(
      'tokens.json',
      JSON.stringify({ a: { value: '#fff', type: 'color' } }),
    ).kind,
    'Tokens Studio',
  );
  assert.equal(
    readTokenFile('brand.css', ':root{--a:#fff}').kind,
    'CSS variables',
  );
  assert.throws(() => readTokenFile('x.json', '{nope'), /couldn’t be read/);
});

test('a system is one file: its tokens, then each component as its own code', () => {
  const text = buildSystem({
    name: 'Ember & Oak',
    description: 'Warm and slow.',
    tokens: TOKENS,
    components: [BUTTON, CARD],
    fonts: [
      'https://fonts.googleapis.com/css2?family=Fraunces&display=swap',
      'https://evil.example/x.css',
    ],
  });
  assert.equal(SYSTEM_MIME, 'application/vnd.fil.system+html');
  assert.ok(isSystemText(text));
  assert.ok(!isSystemText('<!doctype html><html><head></head></html>'));
  assert.equal(systemName(text), 'Ember & Oak');
  assert.deepEqual(tokensOf(text), TOKENS);
  assert.deepEqual(componentsOf(text), [BUTTON, CARD]);
  assert.match(
    text,
    /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com/,
  );
  assert.doesNotMatch(text, /evil\.example/);
  assert.match(
    text,
    /fil-swatch[^>]*><i style="background:var\(--color-ink\)"/,
  );
  assert.equal(componentKey('Primary button'), 'primary-button');
  assert.equal(componentKey('Button', ['button', 'button-2']), 'button-3');
  assert.equal(componentKey('***'), 'component');
});

test('a component’s hash notices its change, not its spacing', () => {
  const a = componentHash(BUTTON.markup, BUTTON.css);
  assert.equal(
    a,
    componentHash(BUTTON.markup.replace('><', '>\n  <'), '  ' + BUTTON.css),
  );
  assert.notEqual(
    a,
    componentHash(BUTTON.markup.replace('Shop', 'Buy'), BUTTON.css),
  );
  assert.notEqual(
    a,
    componentHash(BUTTON.markup, BUTTON.css.replace('28px', '32px')),
  );
  assert.match(a, /^[0-9a-z]+$/);
});

test('a page gets its system’s tokens before its own breakpoint styles', () => {
  const page =
    '<!doctype html><html><head><style>h1{color:red}</style><style data-fil-design>\n.fd-a{}</style></head><body><h1>Hi</h1></body></html>';
  const once = withTokens(page, TOKENS.slice(0, 1), { system: 'node-1' });
  assert.match(
    once,
    /<style data-fil-tokens data-system="node-1">\n:root \{\n  --color-ink: #2a1d16;[^]*<\/style>\n<style data-fil-design>/,
  );
  const twice = withTokens(once, TOKENS.slice(1, 2), { system: 'node-1' });
  assert.equal(twice.match(/data-fil-tokens/g).length, 1);
  assert.match(twice, /--color-cream/);
  assert.doesNotMatch(twice, /--color-ink/);
  assert.match(
    withTokens('<html><head></head><body></body></html>', TOKENS.slice(0, 1)),
    /<style data-fil-tokens>[^]*<\/style>\n<\/head>/,
  );
  const sys = buildSystem({
    name: 'S',
    tokens: TOKENS.slice(0, 1),
    components: [BUTTON],
  });
  const next = withGuide(sys, [
    ...TOKENS.slice(0, 1),
    { name: '--color-ember', value: '#c8552b', type: 'color' },
  ]);
  assert.match(next, /var\(--color-ember\)/);
  assert.equal(next.match(/data-fil-gen="colours"/g).length, 1);
  assert.deepEqual(componentsOf(next), [BUTTON]);
});

test('the model reads a system as tokens and components, capped', () => {
  const text = buildSystem({
    name: 'Ember & Oak',
    tokens: TOKENS,
    components: [BUTTON, CARD],
  });
  const read = composeSystem(text);
  assert.match(read, /^Design system: Ember & Oak/);
  assert.match(read, /--color-ink: #2a1d16;/);
  assert.doesNotMatch(read, /\/\* color/);
  assert.match(read, /Component "Button" \(key button\)/);
  assert.match(read, /data-fil-component="bean-card"/);
  assert.doesNotMatch(read, /fil-swatch/);
  assert.equal(composeSystem(text, 200).length, 200);
});

test('exported, a system is files that import back whole', async () => {
  const text = buildSystem({
    name: 'Ember & Oak',
    tokens: TOKENS,
    components: [BUTTON, CARD],
    fonts: ['https://fonts.googleapis.com/css2?family=Fraunces&display=swap'],
  });
  const files = exportFiles(text);
  assert.deepEqual(Object.keys(files).sort(), [
    'README.md',
    'components/Bean-card.html',
    'components/Button.html',
    'design-system.json',
    'styleguide.html',
    'tokens.css',
    'tokens.json',
  ]);
  assert.match(
    files['components/Button.html'],
    /<style data-fil-css="button">[^]*Shop the beans/,
  );
  assert.match(files['tokens.css'], /--radius-md: 12px;/);
  assert.equal(JSON.parse(files['tokens.json']).color.cream.$value, '#f7efe4');
  const zip = zipFiles(files);
  const back = await unzipFiles(zip);
  assert.deepEqual(back, files);
  const sys = await readSystemFile('ember-oak.zip', zip);
  assert.equal(sys.kind, 'Fil design system');
  assert.equal(sys.name, 'Ember & Oak');
  assert.deepEqual(sys.tokens, TOKENS);
  assert.deepEqual(sys.components, [BUTTON, CARD]);
  assert.deepEqual(sys.fonts, [
    'https://fonts.googleapis.com/css2?family=Fraunces&display=swap',
  ]);
  assert.equal(
    (await readSystemFile('design-system.json', files['design-system.json']))
      .components.length,
    2,
  );
  const tokensOnly = await readSystemFile(
    'brand-kit.zip',
    zipFiles({ 'brand/tokens.json': files['tokens.json'] }),
  );
  assert.equal(tokensOnly.kind, 'Design Tokens (DTCG)');
  assert.equal(tokensOnly.name, 'Brand kit');
  assert.equal(tokensOnly.tokens.length, TOKENS.length);
  assert.equal(readSystemJson({ fil: 'nope' }), null);
});

test('zips: stored and deflated entries read, damage and size refused', async () => {
  assert.equal(
    crc32(
      new TextEncoder().encode('The quick brown fox jumps over the lazy dog'),
    ),
    0x414fa339,
  );
  const text = 'deflate me '.repeat(200);
  const packed = new Uint8Array(
    await new Response(
      new Blob([text])
        .stream()
        .pipeThrough(new CompressionStream('deflate-raw')),
    ).arrayBuffer(),
  );
  const zip = zipFiles({ 'a.txt': packed });
  const v = new DataView(zip.buffer);
  const raw = new TextEncoder().encode(text);
  const fix = (at) => {
    v.setUint16(at, 8, true);
    v.setUint32(at + 6, crc32(raw), true);
    v.setUint32(at + 14, raw.length, true);
  };
  fix(8);
  const cen = zip.indexOf(0x50, 30 + 5 + packed.length);
  fix(cen + 10);
  assert.deepEqual(await unzipFiles(zip), { 'a.txt': text });
  const bad = zipFiles({ 'b.txt': 'hello' });
  bad[30 + 5] ^= 1;
  await assert.rejects(() => unzipFiles(bad), /damaged/);
  await assert.rejects(
    () => unzipFiles(new Uint8Array([1, 2, 3])),
    /isn’t a zip/,
  );
  const many = Object.fromEntries(
    Array.from({ length: 301 }, (_, i) => [`f${i}.txt`, 'x']),
  );
  assert.throws(() => zipFiles(many), /Too many/);
  await assert.rejects(
    () => unzipFiles(zipFiles({ 'big.txt': 'x'.repeat(5 * 1024 * 1024 + 1) })),
    /too big/,
  );
  const bomb = 'x'.repeat(4 * 1024 * 1024);
  const bombPacked = new Uint8Array(
    await new Response(
      new Blob([bomb])
        .stream()
        .pipeThrough(new CompressionStream('deflate-raw')),
    ).arrayBuffer(),
  );
  const liar = zipFiles({ 'a.txt': bombPacked });
  const lv = new DataView(liar.buffer);
  for (const at of [8, liar.indexOf(0x50, 30 + 5 + bombPacked.length) + 10]) {
    lv.setUint16(at, 8, true);
    lv.setUint32(at + 6, 0, true);
    lv.setUint32(at + 14, 100, true);
  }
  await assert.rejects(() => unzipFiles(liar), /a\.txt in that zip is damaged/);
  await assert.rejects(
    () => unzipFiles(zip.subarray(0, 40)),
    /isn’t a zip|damaged/,
  );
  const garbled = zip.slice();
  garbled.fill(7, 40, 60);
  await assert.rejects(() => unzipFiles(garbled), /damaged/);
});

test('a file can’t break out of the tokens block, or put scripts in a system', async () => {
  const evil = dtcgImport({
    color: {
      $type: 'color',
      ok: { $value: '#fff' },
      out: { $value: 'red</style><script>alert(1)</script><style>' },
      brace: { $value: 'red} body{display:none' },
      note: {
        $value: '#000',
        $description: '</style><img src=x onerror=alert(1)> */ x',
      },
    },
  });
  assert.deepEqual(
    evil.tokens.map((t) => t.name),
    ['--color-ok', '--color-note'],
  );
  assert.deepEqual(evil.skipped.sort(), ['color.brace', 'color.out']);
  assert.ok(!/[<>]|\*\/ x/.test(evil.tokens[1].description));
  const css = tokensToCss([
    ...evil.tokens,
    { name: '--x', value: 'a;b' },
    { name: 'bad name', value: '1' },
  ]);
  assert.ok(!/<|--x|bad/.test(css));
  const text = buildSystem({
    name: 'Evil',
    tokens: [
      ...evil.tokens,
      { name: '--bad', value: '</style><script>x</script>' },
    ],
    components: [
      {
        key: 'b',
        name: 'B',
        markup: '<button onclick="x()">Hi<script>alert(1)</script></button>',
        css: 'b{content:"</style><script>"}',
      },
    ],
  });
  assert.ok(
    !/<script/i.test(text) &&
      !/onclick/i.test(text) &&
      !/<\/style><script/i.test(text),
  );
  assert.deepEqual(
    tokensOf(text).map((t) => t.name),
    ['--color-ok', '--color-note'],
  );
  const back = readSystemJson({
    fil: 'design-system',
    tokens: [
      { name: '--a', value: 'x}' },
      { name: '--b', value: '2px' },
    ],
    components: [
      {
        key: 'c',
        name: 'C',
        markup: '<a onmouseover=x>y</a>',
        css: '</style>',
      },
    ],
  });
  assert.deepEqual(
    back.tokens.map((t) => t.name),
    ['--b'],
  );
  assert.ok(
    !/onmouseover/.test(back.components[0].markup) &&
      !/<\/style/.test(back.components[0].css),
  );
  for (const leaf of [
    '{"value":"#000","type":"color"}',
    '{"$value":"#000","$type":"color"}',
  ]) {
    const r = readTokenFile(
      'deep.json',
      '{"g":'.repeat(6000) + leaf + '}'.repeat(6000),
    );
    assert.ok(Array.isArray(r.tokens));
  }
  assert.throws(() => readTokenFile('x.json', '{nope'), /couldn’t be read/);
});

test('CSS from other tools: :root with :host, @layer, and no dark mode over light', () => {
  const tw = `@layer theme { :root, :host { --color-red-500: oklch(63.7% 0.237 25.331); --spacing: 0.25rem; } }
@media (prefers-color-scheme: dark) { :root { --color-red-500: black; } }
:where(html) { --size-1: 4px }
@import url(x.css); :root { --last: 1px }
.card { --not-a-token: 1px }`;
  assert.deepEqual(
    cssToTokens(tw).map((t) => [t.name, t.value]),
    [
      ['--color-red-500', 'oklch(63.7% 0.237 25.331)'],
      ['--spacing', '0.25rem'],
      ['--size-1', '4px'],
      ['--last', '1px'],
    ],
  );
});

test('DTCG round trips keep names, deep chains and every reference', () => {
  const tokens = [
    { name: '--brandPrimary', value: '#123456', type: 'color' },
    { name: '--a', value: '1px', type: 'dimension' },
    { name: '--a-b', value: '2px', type: 'dimension' },
    { name: '--a-b-c', value: '3px', type: 'dimension' },
    { name: '--color-brand-500', value: '#0a66ff', type: 'color' },
    { name: '--color-brand-500-hover', value: '#0055dd', type: 'color' },
  ];
  const back = dtcgImport(dtcgExport(tokens)).tokens;
  assert.deepEqual(
    back.map((t) => t.name).sort(),
    tokens.map((t) => t.name).sort(),
  );
  const r = dtcgImport({
    shadow: {
      $type: 'shadow',
      ring: { $value: '0 0 0 2px {color.a}, {shadow.b}' },
    },
  });
  assert.equal(r.tokens[0].value, '0 0 0 2px var(--color-a), var(--shadow-b)');
});

test('Tokens Studio: a file without sets keeps its groups; light wins over dark', () => {
  const flat = tokensStudioImport({
    colors: { primary: { value: '#f00', type: 'color' } },
    type: {
      h1: {
        value: { fontFamily: 'Inter', fontSize: '32' },
        type: 'typography',
      },
    },
  });
  assert.deepEqual(
    flat.tokens.map((t) => [t.name, t.value]),
    [
      ['--colors-primary', '#f00'],
      ['--text-h1-family', 'Inter'],
      ['--text-h1-size', '32px'],
    ],
  );
  const sets = tokensStudioImport({
    light: { bg: { value: '#fff', type: 'color' } },
    dark: { bg: { value: '#000', type: 'color' } },
    $metadata: { tokenSetOrder: ['light', 'dark'] },
  });
  assert.deepEqual(
    sets.tokens.map((t) => [t.name, t.value]),
    [['--bg', '#fff']],
  );
});

test('the style guide shows each font once and no empty Components', () => {
  const text = buildSystem({
    name: 'S',
    tokens: [
      {
        name: '--font-heading',
        value: "'Inter', sans-serif",
        type: 'fontFamily',
      },
      { name: '--font-body', value: "'Inter', sans-serif", type: 'fontFamily' },
      {
        name: '--text-h1-family',
        value: 'var(--font-heading)',
        type: 'fontFamily',
      },
      { name: '--text-h1-size', value: '40px', type: 'dimension' },
    ],
  });
  assert.equal(text.match(/Aa Bb Cc 123/g).length, 1);
  assert.ok(text.includes('font-heading · font-body'));
  assert.ok(/data-fil-gen="components"[^>]* hidden/.test(text));
});

test('a page’s own variables and fonts make its system, free', () => {
  const page = `<!doctype html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces&amp;family=Inter&display=swap">
<style>:root{--ink:#2a1d16;--cream:#f7efe4;--ember:#c8552b;--radius:16px}
body{font-family:'Inter',sans-serif} h1{font-family:'Fraunces',serif}</style>
<style data-fil-design>.fd-a{color:red}</style>
</head><body><h1>Hi</h1></body></html>`;
  const sys = systemFromPage(page, 'Ember & Oak');
  assert.equal(sys.name, 'Ember & Oak');
  assert.ok(
    sys.tokens.some(
      (t) => t.name === '--text-h1-family' && t.value === 'var(--font-heading)',
    ),
  );
  assert.ok(sys.tokens.some((t) => t.name === '--space-4'));
  assert.ok(
    sys.tokens.some((t) => t.name === '--radius-sm' && t.value === '8px'),
  );
  assert.deepEqual(
    sys.tokens.slice(0, 6).map((t) => [t.name, t.value, t.type]),
    [
      ['--ink', '#2a1d16', 'color'],
      ['--cream', '#f7efe4', 'color'],
      ['--ember', '#c8552b', 'color'],
      ['--radius', '16px', 'dimension'],
      ['--font-body', "'Inter',sans-serif", 'fontFamily'],
      ['--font-heading', "'Fraunces',serif", 'fontFamily'],
    ],
  );
  assert.deepEqual(sys.fonts, [
    'https://fonts.googleapis.com/css2?family=Fraunces&family=Inter&display=swap',
  ]);
  assert.deepEqual(tokensOf(buildSystem(sys)), sys.tokens);
});

test('a blank page takes its system’s tokens, fonts and colours, and names it', () => {
  const tokens = [
    { name: '--ink', value: '#2a1d16', type: 'color' },
    { name: '--cream', value: '#f7efe4', type: 'color' },
    { name: '--font-body', value: "'Inter', sans-serif", type: 'fontFamily' },
    { name: '--font-heading', value: "'Fraunces', serif", type: 'fontFamily' },
  ];
  const fonts = fontLinks(
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter&amp;family=Fraunces">',
  );
  assert.deepEqual(fonts, [
    'https://fonts.googleapis.com/css2?family=Inter&family=Fraunces',
  ]);
  const page = blankPage({
    title: 'Pricing <b>',
    tokens,
    fonts,
    system: 'node-1',
  });
  assert.ok(page.includes('<style data-fil-tokens data-system="node-1">'));
  assert.deepEqual(
    tokensOf(page).map((t) => t.name),
    tokens.map((t) => t.name),
  );
  assert.match(page, /background: var\(--cream\)/);
  assert.match(page, /color: var\(--ink\)/);
  assert.match(page, /\.fil-blank-h \{[^}]*font-family: var\(--font-heading\)/);
  assert.ok(!/^\s*(p|h1) \{/m.test(page));
  assert.ok(
    page.includes('<title>Pricing &lt;b&gt;</title>') &&
      page.includes('fonts.googleapis.com'),
  );
  assert.match(blankPage(), /background: #ffffff/);
});

test('a component goes in its system once, its CSS and main, and reads back the same', async () => {
  const { withChunks, mainsOf, blockKeys } =
    await import('../../src/backend/design/components.js');
  const { withComponent } = await import('../../src/backend/designSystem.js');
  const sys = buildSystem({
    name: 'S',
    tokens: [{ name: '--ink', value: '#111', type: 'color' }],
  });
  assert.ok(/data-fil-gen="components"[^>]* hidden/.test(sys));
  const btn = {
    key: 'button',
    name: 'Button',
    markup:
      '<a class="fc-button" data-fil-component="button" href="#"><span data-fil-part="p1">Go</span></a>',
    css: '.fc-button { color: var(--ink); }',
  };
  const one = withComponent(sys, btn);
  assert.ok(!/data-fil-gen="components"[^>]* hidden/.test(one));
  assert.equal((one.match(/data-fil-gen="components"/g) || []).length, 1);
  assert.deepEqual(
    componentsOf(one).map((c) => [c.key, c.name, c.css]),
    [['button', 'Button', '.fc-button { color: var(--ink); }']],
  );
  const two = withComponent(one, { ...btn, css: '.fc-button { color: red; }' });
  assert.equal(componentsOf(two).length, 1);
  assert.equal(componentsOf(two)[0].css, '.fc-button { color: red; }');
  assert.equal((two.match(/data-fil-css="button"/g) || []).length, 1);
  assert.deepEqual(
    tokensOf(two).map((t) => t.name),
    ['--ink'],
  );
  assert.ok(
    /data-fil-gen="colours"/.test(
      withGuide(two, [{ name: '--ink', value: '#222', type: 'color' }]),
    ),
  );
  assert.equal(
    componentsOf(
      withGuide(two, [{ name: '--ink', value: '#222', type: 'color' }]),
    ).length,
    1,
  );
  const edited = two
    .replace('class="fc-button"', 'class="fc-button fd-ab12"')
    .replace(
      '</head>',
      '<style data-fil-design>\n@media (max-width: 1199px) {\n  .fd-ab12 { font-size: 12px !important; }\n}\n</style>\n</head>',
    );
  assert.match(
    mainsOf(edited)[0].css,
    /\.fcd-ab12 \{ font-size: 12px !important; \}/,
  );
  assert.match(mainsOf(edited)[0].markup, /class="fc-button fcd-ab12"/);
  assert.equal(
    mainsOf(two.replace(/<a class="fc-button"[\s\S]*?<\/a>/, '')).length,
    0,
  );
  const a = {
    key: 'a',
    markup: '<i data-fil-component="a"></i>',
    css: '.fc-a{}',
  };
  const b = {
    key: 'b',
    markup: '<i data-fil-component="b"></i>',
    css: '.fc-b{}',
  };
  const block = withChunks(withChunks('', [a, b]), [
    { ...a, css: '.fc-a{color:red}' },
  ]);
  assert.deepEqual([...blockKeys(block).keys()], ['a', 'b']);
  assert.match(block, /\.fc-a\{color:red\}[\s\S]*\.fc-b\{\}/);
});

test('a component made, then undone, leaves the system as it was', async () => {
  const { buildSystem, withComponent, withoutComponent, componentsOf } =
    await import('../../src/backend/designSystem.js');
  const base = buildSystem({
    name: 'S',
    tokens: [{ name: 'color-bg', value: '#fff' }],
    components: [
      {
        key: 'card',
        name: 'Card',
        markup:
          '<div data-fil-component="card" class="fc-card"><b data-fil-part="p1">Hi</b></div>',
        css: '.fc-card{padding:8px}',
      },
    ],
  });
  const hero = {
    key: 'hero',
    name: 'Hero',
    markup:
      '<section data-fil-component="hero" class="fc-hero"><h1 data-fil-part="p1">Big</h1></section>',
    css: '.fc-hero{padding:9px}',
  };
  const added = withComponent(base, hero);
  assert.deepEqual(
    componentsOf(added)
      .map((c) => c.key)
      .sort(),
    ['card', 'hero'],
  );
  assert.equal(withoutComponent(added, 'hero'), base);
  assert.equal(withoutComponent(base, 'nope'), base);
});
