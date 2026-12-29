import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claudeContent } from '../../server/code.js';
import { generationInput } from '../../server/higgsfield.js';

const PAGE =
  '<!doctype html><html><body><h1 data-fil-bind="site.name">Orbit</h1></body></html>';
const edit = {
  model: 'claude-sonnet-5-6',
  format: 'site',
  edit: true,
  prompt: 'Add a testimonials section after the features',
  images: [],
  codes: [{ name: 'Home', text: PAGE }],
  system:
    'Design system: Orbit\n\nTokens (use these variables instead of raw values):\n:root { --color-accent: #7c5cff; }',
  data: '{"site":{"name":"Orbit"},"testimonials":[{"slug":"ana","quote":"Calm launches."}]}',
  site: '- Home: index.html (this page)\n- Pricing: pricing.html\n- Post: posts/<slug>, a page for each entry of posts',
};

test('an edit of a site’s page reads its design system, data and pages first, kept for an hour, then the page', () => {
  const content = claudeContent(edit);
  assert.match(content[0].text, /^The design system this site's pages share/);
  assert.match(content[0].text, /Keep to the tokens it has/);
  assert.match(
    content[0].text,
    /You can change the design system itself, for every page of the site, when the request asks for it or changes what the whole site shares/,
  );
  assert.match(content[0].text, /--color-accent: #7c5cff/);
  assert.match(
    content[1].text,
    /^The site's data, its CMS, which its pages show/,
  );
  assert.match(
    content[1].text,
    /A bound value changed on this page is changed in the data too/,
  );
  assert.match(content[2].text, /^The pages of this site, each at its address/);
  assert.match(content[2].text, /Pricing: pricing\.html/);
  assert.deepEqual(content[2].cache_control, { type: 'ephemeral', ttl: '1h' });
  assert.match(content[3].text, /^Current page \(Home\):/);
  assert.deepEqual(content[3].cache_control, { type: 'ephemeral' });
  assert.equal(content.filter((b) => b.cache_control).length, 2);
  assert.equal(content.at(-1).text, edit.prompt);
});

test('a new page made with the site’s parts reads them as it always has', () => {
  const made = claudeContent({ ...edit, edit: false, site: undefined });
  assert.match(made[0].text, /^Current page/);
  assert.match(made[1].text, /copied as they are/);
  assert.match(made[2].text, /^The site's data, which this page shows/);
  assert.ok(made.every((b) => !b.cache_control));
});

test('an edit of a page with no site marks the page alone', () => {
  const plain = claudeContent({
    ...edit,
    format: 'website',
    system: undefined,
    data: undefined,
    site: undefined,
  });
  assert.match(plain[0].text, /^Current page/);
  assert.equal(plain.filter((b) => b.cache_control).length, 1);
});

test('the site’s pages go with a page run, and only one', () => {
  const run = (body) =>
    generationInput(
      {
        medium: 'code',
        model: 'claude-sonnet-5-6',
        prompt: 'Add a link to pricing',
        format: 'site',
        ...body,
      },
      { codes: [{ name: 'Home', text: PAGE }] },
    );
  assert.equal(run({ site: edit.site }).input.site, edit.site);
  assert.throws(() => run({ site: 'x'.repeat(2001) }), /pages are too many/);
  assert.throws(
    () =>
      generationInput({
        medium: 'image',
        model: 'nano-banana-2-1',
        prompt: 'A fox',
        site: 'x',
      }),
    /pages are too many/,
  );
});
