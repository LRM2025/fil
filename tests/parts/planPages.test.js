import test from 'node:test';
import assert from 'node:assert/strict';
import { planPages, names } from '../../src/backend/planPages.js';

const glass = { id: 'g', kind: 'code', name: 'Glass carousel · 8/10' };
const posters = { id: 'p', kind: 'code', name: 'Drifting posters · 8/10' };
const letter = { id: 'l', kind: 'code', name: 'Letter construction · 8/10' };
const photo = { id: 'i', kind: 'image', name: 'Device photo' };
const scene = (name, prompt, more = {}) => ({
  kind: 'code',
  format: 'motion',
  name,
  prompt,
  ...more,
});
const opts = {
  isPage: (n) => n.kind === 'code',
  most: (pn) => (pn.kind === 'code' ? 2 : 0),
};

test('each planned page reads the style its prompt names', () => {
  const plan = {
    options: [
      {
        nodes: [
          scene(
            'Intro',
            'A five-second HTML motion design scene in the style of the Letter construction: an A assembles from guides.',
          ),
          scene(
            'Hook',
            'In the style of “Drifting posters · 8/10”, device mock-ups drift in depth.',
          ),
          scene(
            'Feature',
            'Glass carousel style: a frosted capsule slides phone frames past, then letter construction draws the logo.',
          ),
          scene('Outro', 'Angle’s logo on white, calm and still.'),
          {
            kind: 'image',
            name: 'Poster',
            prompt: 'A poster in the drifting posters look.',
          },
        ],
      },
    ],
  };
  const out = planPages(plan, [glass, posters, letter, photo], opts);
  assert.deepEqual(out.shared, ['i']);
  assert.deepEqual(out.own[0], [['l'], ['p'], ['g', 'l'], ['g', 'p'], []]);
});

test('pages that fit go through the Prompt node, as before', () => {
  const plan = {
    options: [
      { nodes: [scene('Intro', 'In the style of Letter construction.')] },
    ],
  };
  assert.equal(planPages(plan, [glass, letter, photo], opts), null);
  assert.equal(planPages(plan, [photo], opts), null);
  assert.equal(
    planPages(
      { options: [{ nodes: [{ kind: 'image', prompt: 'x' }] }] },
      [glass, posters, letter],
      opts,
    ),
    null,
  );
});

test('a prompt naming a page loosely reads the page sharing its words', () => {
  const plan = {
    options: [
      {
        nodes: [
          scene(
            'Hook',
            'A glass macro scene: a frosted capsule slides device frames past.',
          ),
        ],
      },
    ],
  };
  assert.deepEqual(planPages(plan, [glass, posters, letter], opts).own[0][0], [
    'g',
  ]);
});

test('an edit reads the page it changes first, then what it names', () => {
  const plan = {
    options: [
      {
        nodes: [
          scene(
            'Intro',
            'Keep it, but take the colours of Glass carousel and the type of Drifting posters.',
            { editOf: 'l' },
          ),
        ],
      },
    ],
  };
  assert.deepEqual(planPages(plan, [glass, posters, letter], opts).own[0][0], [
    'l',
    'g',
  ]);
});

test('names match the name as listed or its first part, in any case', () => {
  assert.ok(names('in the style of LETTER CONSTRUCTION', letter));
  assert.ok(names('as “Letter construction · 8/10” does', letter));
  assert.ok(!names('a letter, constructed', letter));
  assert.ok(!names('anything', { id: 'x', name: 'A' }));
});
