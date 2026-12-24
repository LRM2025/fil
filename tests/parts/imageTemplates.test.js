import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IMAGE_TEMPLATES,
  templateOf,
  templateFor,
  missingFor,
} from '../../src/backend/imageTemplates.js';
import { resolveReview } from '../../server/review.js';
import { modelsFor } from '../../server/models.js';

test('every template is a skill', () => {
  assert.deepEqual(
    IMAGE_TEMPLATES.map((t) => t.name),
    [
      'YouTube cover',
      'Character sheet',
      'Web design',
      'Logo design',
      'Illustration',
      'Headshot',
    ],
  );
  for (const t of IMAGE_TEMPLATES)
    assert.match(t.skill, /^---\nname: [a-z-]+\ndescription: .+\n---\n/, t.id);
  assert.equal(templateOf('none'), null);
  assert.equal(templateOf('youtube').ar, '16:9');
});

test('a prompt that names a template picks it', () => {
  const pick = (p) => templateFor(p)?.id || null;
  assert.equal(pick('Create YouTube cover.'), 'youtube');
  assert.equal(pick('Create a YouTube cover for this image.'), 'youtube');
  assert.equal(pick('a youtube thumbnail about cooking'), 'youtube');
  assert.equal(pick('Character sheet of a fox knight'), 'character');
  assert.equal(pick('Landing page design for a CRM'), 'web');
  assert.equal(pick('Design a logo for Ember'), 'logo');
  assert.equal(pick('logo ideas for a bakery'), 'logo');
  assert.equal(pick('A LinkedIn headshot from my photo'), 'headshot');
  assert.equal(pick('A poster with our logo on it'), null);
  assert.equal(pick('An isometric illustration of a desk'), null);
  assert.equal(pick('A photo of a mountain lake'), null);
});

test('only a required photo stops a template from asking', () => {
  assert.deepEqual(missingFor(templateOf('headshot'), 0), ['Photo']);
  assert.deepEqual(missingFor(templateOf('headshot'), 1), []);
  assert.deepEqual(missingFor(templateOf('youtube'), 0), []);
  assert.deepEqual(missingFor(null, 0), []);
});

test('a template’s review always asks, may make a portrait first, and writes no skill', () => {
  const image = modelsFor('image').find((m) => m.images > 0);
  const raw = {
    verdict: 'go',
    summary: 'Three covers.',
    question: 'Which cover should I make?',
    options: [
      {
        label: '“I Built an AI Studio”',
        detail: 'The build story.',
        prompt: 'YouTube thumbnail, 16:9 …',
        ar: null,
        dur: null,
        model: null,
        prepare: {
          name: 'Portrait',
          prompt: 'A clean portrait of the person in the reference.',
          ar: '3:4',
          model: null,
        },
        sections: [],
      },
    ],
  };
  const opts = {
    kind: 'image',
    model: image,
    models: [image],
    prepModels: [image],
    refs: 1,
  };
  const r = resolveReview(raw, { ...opts, template: true });
  assert.equal(r.verdict, 'improve');
  assert.equal(r.options[0].prepare.name, 'Portrait');
  assert.equal('skill' in r, false);
  const plain = resolveReview(raw, opts);
  assert.equal(plain.verdict, 'go');
});
