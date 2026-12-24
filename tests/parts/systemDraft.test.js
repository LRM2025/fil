import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import { buildSystem, withTokens } from '../../src/backend/designSystem.js';
import { draftLook, withLook } from '../../src/backend/design/systemDraft.js';
import { syncPage } from '../../src/backend/design/components.js';

withDom();

const INTER =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap';
const SERIF =
  'https://fonts.googleapis.com/css2?family=Fraunces:wght@400;700&display=swap';
const TOKENS = [
  { name: '--color-ink', value: '#2a1d16', type: 'color' },
  { name: '--color-accent', value: '#b4532a', type: 'color' },
  { name: '--font-heading', value: '"Inter", sans-serif', type: 'fontFamily' },
  { name: '--radius-md', value: '8px', type: 'dimension' },
];
const BTN = {
  key: 'button',
  name: 'Button',
  markup:
    '<a class="fc-button" data-fil-component="button" href="#"><span data-fil-part="p1">Go</span></a>',
  css: '.fc-button { color: var(--color-accent); }',
};
const CARD = {
  key: 'card',
  name: 'Card',
  markup:
    '<div class="fc-card" data-fil-component="card"><h3 data-fil-part="p1">Title</h3></div>',
  css: '.fc-card { padding: 20px; }',
};
const SAVED = buildSystem({
  name: 'Lumen system',
  tokens: TOKENS,
  components: [BTN, CARD],
  fonts: [INTER],
});
const edit = ({
  tokens = TOKENS,
  components = [BTN, CARD],
  fonts = [INTER],
} = {}) => buildSystem({ name: 'Lumen system', tokens, components, fonts });

test('a draft shows the tokens it changed or added, and nothing else', () => {
  const draft = edit({
    tokens: [
      ...TOKENS.map((t) =>
        t.name === '--color-accent'
          ? { ...t, value: '#ff0000' }
          : t.name === '--font-heading'
            ? { ...t, value: '"Fraunces", serif' }
            : t,
      ),
      { name: '--space-xl', value: '64px', type: 'dimension' },
    ],
    fonts: [INTER, SERIF],
  });
  const look = draftLook(SAVED, draft);
  assert.equal(look.tokens, 3);
  assert.equal(look.components, 0);
  assert.match(look.css, /^:root \{/);
  assert.match(look.css, /--color-accent: #ff0000;/);
  assert.match(look.css, /--font-heading: "Fraunces", serif;/);
  assert.match(look.css, /--space-xl: 64px;/);
  assert.ok(!/--color-ink|--radius-md/.test(look.css));
  assert.deepEqual(look.fonts, [INTER, SERIF]);
});

test('a draft back as it was saved, or with nothing a page shows, is no draft', () => {
  assert.equal(draftLook(SAVED, SAVED), null);
  assert.equal(draftLook(SAVED, null), null);
  assert.equal(draftLook(SAVED, edit()), null);
  assert.equal(
    draftLook(
      SAVED,
      edit({ tokens: TOKENS.map((t) => ({ ...t, description: 'Changed' })) }),
    ),
    null,
  );
  assert.equal(draftLook(SAVED, edit({ fonts: [INTER, SERIF] })), null);
});

test('a component’s CSS changed in the draft shows on its instances', () => {
  const draft = edit({
    components: [
      {
        ...BTN,
        css: '.fc-button { color: white; background: var(--color-accent); }',
      },
      CARD,
      {
        key: 'tag',
        name: 'Tag',
        markup: '<i data-fil-component="tag"></i>',
        css: '.fc-tag { color: red; }',
      },
    ],
  });
  const look = draftLook(SAVED, draft);
  assert.equal(look.components, 1);
  assert.equal(look.tokens, 0);
  assert.equal(
    look.css,
    '.fc-button { color: white; background: var(--color-accent); }',
  );
  assert.ok(!/fc-tag|fc-card/.test(look.css));
});

test('a page without a tokens block takes only the components’ CSS', () => {
  const draft = edit({
    tokens: TOKENS.map((t) =>
      t.name === '--color-ink' ? { ...t, value: '#000' } : t,
    ),
    components: [{ ...BTN, css: '.fc-button { color: blue; }' }, CARD],
  });
  assert.equal(
    draftLook(SAVED, draft, { tokens: false }).css,
    '.fc-button { color: blue; }',
  );
  assert.equal(
    draftLook(
      SAVED,
      edit({ tokens: TOKENS.map((t) => ({ ...t, value: t.value + ' ' })) }),
      { tokens: false },
    ),
    null,
  );
});

test('an app runs with the draft right after its tokens block, its file untouched', () => {
  const app = `<!doctype html><html><head><title>Lumen</title><link rel="stylesheet" href="${INTER.replace(/&/g, '&amp;')}">
<style data-fil-tokens data-system="SYS">:root { --color-accent: #b4532a; }</style>
<style data-fil-module="src/index.css">h1 { color: var(--color-accent); }</style>
</head><body><div id="root"></div></body></html>`;
  const look = {
    css: ':root {\n  --color-accent: #ff0000;\n}',
    fonts: [INTER, SERIF],
  };
  const out = withLook(app, look);
  assert.ok(
    out.indexOf('data-fil-look>\n:root') > out.indexOf('data-fil-tokens'),
  );
  assert.ok(
    out.indexOf('data-fil-look>\n:root') < out.indexOf('data-fil-module'),
  );
  assert.equal((out.match(/family=Inter/g) || []).length, 1);
  assert.match(
    out,
    /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Fraunces:wght@400;700&amp;display=swap" data-fil-look>/,
  );
  assert.equal(withLook(app, null), app);
  assert.equal(withLook('', look), '');
  assert.match(
    withLook('<html><head><title>x</title></head><body></body></html>', look),
    /<title>x<\/title><link[^>]*Inter[^>]*>\n<link[^>]*Fraunces[^>]*>\n<style data-fil-look>[\s\S]*<\/style>\n<\/head>/,
  );
  assert.ok(
    !/<\/style><script>/i.test(
      withLook(app, { css: 'a{}</style><script>alert(1)</script>', fonts: [] }),
    ),
  );
  assert.ok(
    !/evil/.test(
      withLook(app, { css: 'a{}', fonts: ['https://evil.example/x.css'] }),
    ),
  );
});

test('saving the system brings the fonts it loads into its pages', () => {
  const page = withTokens(
    `<!doctype html><html><head><title>Home</title><link rel="stylesheet" href="${INTER.replace(/&/g, '&amp;')}"></head><body><h1>Hi</h1></body></html>`,
    TOKENS,
    { system: 'SYS' },
  );
  const sys = edit({
    tokens: TOKENS.map((t) =>
      t.name === '--font-heading' ? { ...t, value: '"Fraunces", serif' } : t,
    ),
    fonts: [INTER, SERIF],
  });
  const after = syncPage(page, sys, 'SYS');
  assert.match(after, /--font-heading: "Fraunces", serif;/);
  assert.equal((after.match(/family=Inter/g) || []).length, 1);
  assert.equal((after.match(/family=Fraunces/g) || []).length, 1);
  assert.ok(
    after.indexOf('family=Fraunces') < after.indexOf('data-fil-tokens'),
  );
  assert.equal(syncPage(after, sys, 'SYS'), after);
  const other = withTokens(page, TOKENS, { system: 'OTHER' });
  assert.equal(syncPage(other, sys, 'SYS'), other);
});
