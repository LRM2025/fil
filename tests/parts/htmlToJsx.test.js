import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { jsxElements } from '../../src/backend/design/jsxSource.js';
import {
  htmlToJsx,
  sectionRules,
  splitDeclarations,
  styleToJsx,
} from '../../src/backend/design/htmlToJsx.js';
import {
  SECTION_KINDS,
  sectionLook,
} from '../../src/backend/design/sections.js';

const { document } = parseHTML('<!doctype html><html><body></body></html>');
const to = (html) => htmlToJsx(html, document);
const parses = (code) => {
  const els = jsxElements(
    `export default function A() {\n  return (\n${code}\n  );\n}\n`,
  );
  if (!els?.length) throw new Error(`doesn’t parse: ${code.slice(0, 300)}`);
  return els;
};

test('attributes read as JSX', () => {
  assert.equal(
    to('<div class="a b" tabindex="0"></div>'),
    '<div className="a b" tabIndex="0" />',
  );
  assert.equal(
    to('<label for="x">Hi</label>'),
    '<label htmlFor="x">Hi</label>',
  );
  assert.equal(
    to('<div data-fil-icon="lucide:x" aria-hidden="true"></div>'),
    '<div data-fil-icon="lucide:x" aria-hidden="true" />',
  );
  assert.equal(
    to('<path stroke-width="2" stroke-linecap="round" d="M0 0"></path>'),
    '<path strokeWidth="2" strokeLinecap="round" d="M0 0" />',
  );
  assert.equal(
    to('<video controls muted src="a.mp4"></video>'),
    '<video controls muted src="a.mp4" />',
  );
  assert.equal(
    to(`<a title='say "hi"'>x</a>`),
    '<a title={"say \\"hi\\""}>x</a>',
  );
});

test('a style attribute is an object', () => {
  assert.equal(
    styleToJsx('font-size: 16px; color: var(--x)'),
    "{{ fontSize: '16px', color: 'var(--x)' }}",
  );
  assert.equal(styleToJsx('--a: 1'), "{{ '--a': '1' }}");
  assert.equal(
    styleToJsx('-webkit-mask-image: none'),
    "{{ WebkitMaskImage: 'none' }}",
  );
  assert.equal(
    styleToJsx('font-family: "Inter", sans-serif'),
    `{{ fontFamily: '"Inter", sans-serif' }}`,
  );
  assert.equal(styleToJsx(''), null);
  assert.deepEqual(
    splitDeclarations('background: url(data:image/png;base64,AAA); color: red'),
    ['background: url(data:image/png;base64,AAA)', 'color: red'],
  );
});

test('void elements are closed, and text stays text', () => {
  assert.equal(to('<img src="a.png" alt="A">'), '<img src="a.png" alt="A" />');
  assert.equal(to('<hr>'), '<hr />');
  assert.equal(to('<p>a {b} c</p>'), '<p>{"a {b} c"}</p>');
  assert.equal(to('<p>a &lt; b</p>'), '<p>{"a < b"}</p>');
});

test('space between words and elements stays', () => {
  const j = to('<p>Hello <b>you</b> there</p>');
  assert.ok(j.includes("{' '}"), j);
  parses(j);
  const k = to('<div>\n  <p>A</p>\n  <p>B</p>\n</div>');
  assert.ok(!k.includes("{' '}"), k);
});

test('several elements go in a fragment', () => {
  const j = to('<p>A</p><p>B</p>');
  assert.ok(j.startsWith('<>') && j.endsWith('</>'), j);
  parses(j);
});

test('every ready-made section comes out as code that parses', () => {
  const ctx = {
    id: (stem) => stem,
    look: sectionLook(['color-accent', 'color-text', 'font-heading']),
    pics: [],
    forms: [],
  };
  let n = 0;
  for (const kind of SECTION_KINDS) {
    for (const l of kind.layouts) {
      const made = l.make(ctx);
      const html = typeof made === 'string' ? made : made.html;
      const code = to(html);
      assert.doesNotThrow(
        () => parses(code),
        `${l.key}: ${code.slice(0, 200)}`,
      );
      assert.ok(!/\sclass=/.test(code), l.key);
      assert.ok(!/\sstyle="/.test(code), l.key);
      n++;
    }
  }
  assert.ok(n >= 20, String(n));
});

test('a section\u2019s Tablet and Phone changes become rules on classes of its own', () => {
  const { html, rules } = sectionRules(
    {
      html: '<section class="%pad%" style="padding: 112px 48px"><div class="%grid% x"></div></section>',
      tablet: { pad: { 'padding-left': '32px' } },
      phone: { grid: { gap: '40px' }, none: { gap: '1px' } },
    },
    (m) => `pricing__${m}`,
  );
  assert.equal(
    html,
    '<section class="pricing__pad" style="padding: 112px 48px"><div class="pricing__grid x"></div></section>',
  );
  assert.deepEqual(rules, [
    {
      selector: '.pricing__pad',
      context: ['(max-width: 1199px)'],
      prop: 'padding-left',
      value: '32px !important',
    },
    {
      selector: '.pricing__grid',
      context: ['(max-width: 809px)'],
      prop: 'gap',
      value: '40px !important',
    },
  ]);
});

test('no ready-made section leaves a mark in its class', () => {
  const look = sectionLook([]);
  for (const kind of SECTION_KINDS)
    for (const layout of kind.layouts || []) {
      const made = layout.make({
        id: (s) => s,
        pages: [],
        brand: 'A',
        forms: [],
        lists: [],
        pics: [],
        look,
      });
      const { html, rules } = sectionRules(made, (m) => `s__${m}`);
      assert.ok(!/%[a-z]+%/.test(html), layout.key);
      for (const r of rules) assert.match(r.value, /!important$/);
      parses(to(html));
    }
});
