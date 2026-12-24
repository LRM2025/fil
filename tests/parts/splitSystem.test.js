import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitSystemPrompt,
  SYSTEM_FIRST,
} from '../../src/backend/splitSystem.js';
import { inSystem, DESIGN_SYSTEM_SYSTEM } from '../../server/code.js';
import { splitCodes } from '../../server/jobs.js';
import { tokensOf } from '../../src/backend/designSystem.js';
import { MAX_PARTS } from '../../server/review.js';

const SYSTEM = `<!doctype html><html><head><meta name="fil-system" content="1"><title>Northpeak</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sora:wght@600&amp;family=DM+Sans&amp;display=swap">
<style data-fil-tokens>:root {
  --color-bg: #0b1f3a; /* color */
  --color-accent: #14b8a6; /* color */
  --font-heading: 'Sora', sans-serif; /* fontFamily */
  --radius-md: 12px; /* dimension */
}</style></head><body><h1>Northpeak</h1></body></html>`;
const COMPONENT = `<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter&display=swap">
<style data-fil-tokens>:root {
  --color-bg: #0a1e39; /* color */
  --color-accent: #2dd4bf; /* color */
  --font-heading: 'Sora', sans-serif; /* fontFamily */
  --radius-md: 14px; /* dimension */
}</style><style>.hero{background:var(--color-bg);border-radius:var(--radius-md);color:var(--color-accent)}</style></head><body><section class="hero"><h1>Grow</h1></section></body></html>`;

test('the design system a split is built on names its sections and carries what they share', () => {
  assert.equal(SYSTEM_FIRST, true);
  const shared =
    'Make this one HTML component of a set, rebranded. Brand: Northpeak Studio. Palette: navy #0b1f3a, teal #14b8a6. Typefaces: Sora and DM Sans.';
  const p = splitSystemPrompt(['Navigation', ' Hero ', '', 'Pricing'], shared);
  assert.match(p, /one for each of its sections: Navigation, Hero, Pricing\./);
  assert.match(p, /made apart from the others, on this design system/);
  assert.match(p, /take from it the brand/);
  assert.ok(p.endsWith(shared));
  const names = Array.from(
    { length: MAX_PARTS },
    (_, i) => `Section ${i + 1} name`,
  );
  assert.ok(splitSystemPrompt(names, 'x'.repeat(2200)).length <= 4000);
  assert.match(
    DESIGN_SYSTEM_SYSTEM,
    /When the prompt gives it a new brand, keep the page's scales and parts/,
  );
});

test('a component made on a design system is kept to its tokens and fonts, whatever the model wrote', async () => {
  const [kept] = await inSystem([{ text: COMPONENT }], SYSTEM, {
    format: 'component',
  });
  const byName = Object.fromEntries(
    tokensOf(kept.text).map((t) => [t.name, t.value]),
  );
  assert.equal(byName['--color-bg'], '#0b1f3a');
  assert.equal(byName['--color-accent'], '#14b8a6');
  assert.equal(byName['--radius-md'], '12px');
  assert.match(kept.text, /family=Sora:wght@600/);
  assert.match(kept.text, /\.hero\{background:var\(--color-bg\)/);
  assert.match(kept.text, /<h1>Grow<\/h1>/);
  const same = [{ text: COMPONENT }];
  assert.equal(
    await inSystem(same, SYSTEM, { format: 'component', edit: true }),
    same,
  );
  assert.equal(await inSystem(same, SYSTEM, { format: 'website' }), same);
  assert.equal(await inSystem(same, null, { format: 'component' }), same);
  const data = [{ text: '{"site":{}}', mime: 'application/json' }];
  assert.deepEqual(await inSystem(data, SYSTEM, { format: 'component' }), data);
  const withMain = SYSTEM.replace(
    '<h1>Northpeak</h1>',
    '<div data-fil-main="stat" data-fil-name="Stat"><div class="fc-stat" data-fil-component="stat"><b data-fil-part="p1">12+</b></div></div>',
  );
  const shaped = COMPONENT.replace(
    '<h1>Grow</h1>',
    '<div class="fc-stat wide" data-fil-component="stat"><b data-fil-part="p1">8 years</b><small>Scaling leaders</small></div>',
  );
  const [own] = await inSystem([{ text: shaped }], withMain, {
    format: 'component',
  });
  assert.match(
    own.text,
    /<div class="fc-stat wide" data-fil-component="stat"><b data-fil-part="p1">8 years<\/b><small>Scaling leaders<\/small><\/div>/,
  );
  assert.equal(
    tokensOf(own.text).find((t) => t.name === '--radius-md').value,
    '12px',
  );
  const [again] = await inSystem([kept], SYSTEM, { format: 'component' });
  assert.equal(again.text, kept.text);
});

test('a run fed by a design system reads it composed, and keeps it whole for what it makes', () => {
  const out = splitCodes(
    {
      codes: [
        {
          name: 'GrowthLab.html',
          mime: 'text/html',
          text: '<!doctype html><html><body><h1>GrowthLab</h1></body></html>',
          rebuild: true,
        },
        {
          name: 'Design system',
          mime: 'application/vnd.fil.system+html',
          text: SYSTEM,
        },
      ],
    },
    'component',
  );
  assert.deepEqual(
    out.codes.map((c) => c.name),
    ['GrowthLab.html'],
  );
  assert.equal(out.codes[0].rebuild, true);
  assert.match(out.system, /Tokens \(use these variables/);
  assert.equal(out.systemText, SYSTEM);
});
