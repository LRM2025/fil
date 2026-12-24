import test from 'node:test';
import assert from 'node:assert/strict';
import {
  layerNames,
  layerOfNote,
  reviewFixPrompt,
  scoreWord,
} from '../../src/backend/design/pageReview.js';
import { resolveReview } from '../../server/agentPlan.js';

const tree = {
  id: 'r',
  name: 'Page',
  kids: [
    {
      id: 'a',
      name: 'Hero',
      kids: [
        { id: 'b', name: 'Tea card', kids: [] },
        { id: 'c', name: 'Tea card', kids: [] },
        { id: 'd', name: '', kids: [] },
      ],
    },
  ],
};

test('layers go by name, each once, and a note finds its layer', () => {
  assert.deepEqual(layerNames(tree), ['Hero', 'Tea card']);
  assert.equal(layerOfNote(tree, 'tea card '), 'b');
  assert.equal(layerOfNote(tree, 'Nope'), null);
  assert.equal(layerOfNote(tree, ''), null);
});

test('a review keeps to a whole score and to layers the page has', () => {
  const r = resolveReview(
    {
      score: 7.6,
      summary: ' Good ',
      notes: [
        { layer: 'hero', where: 'Phone', note: 'Too tight', fix: 'More room' },
        { layer: 'Invented', where: 'Tablet', note: 'Odd', fix: 'x' },
        { layer: 'Hero', where: 'Both', note: '', fix: 'dropped' },
      ],
    },
    ['Hero'],
  );
  assert.equal(r.score, 8);
  assert.equal(r.summary, 'Good');
  assert.deepEqual(
    r.notes.map((n) => [n.layer, n.where, n.note]),
    [
      ['hero', 'Phone', 'Too tight'],
      ['', 'Both', 'Odd'],
    ],
  );
  assert.equal(resolveReview({ score: 40 }).score, 10);
  assert.deepEqual(resolveReview(null), { score: 0, summary: '', notes: [] });
  assert.equal(
    resolveReview({ notes: Array.from({ length: 20 }, () => ({ note: 'x' })) })
      .notes.length,
    8,
  );
});

test('the fix asks for what’s ticked, and nothing else', () => {
  const notes = [
    { layer: 'Hero', note: 'Tight', fix: 'Add room' },
    { layer: '', note: 'Flat', fix: 'Add contrast' },
    { layer: 'Foot', note: 'Small' },
  ];
  const all = reviewFixPrompt(notes);
  assert.match(all, /these changes/);
  assert.match(all, /1\. On “Hero”: Add room/);
  assert.match(all, /2\. Add contrast/);
  assert.match(all, /3\. On “Foot”: Small/);
  assert.match(all, /change nothing else/);
  const one = reviewFixPrompt(notes, [0, 2]);
  assert.match(one, /this change/);
  assert.doesNotMatch(one, /Hero/);
});

test('a score says what it means', () => {
  assert.equal(scoreWord(9), 'Excellent');
  assert.equal(scoreWord(8), 'Polished');
  assert.equal(scoreWord(4), 'Needs work');
});

test('an app’s notes can only name what’s one of its kind', async () => {
  const { appLayerNames, layerOfNote } =
    await import('../../src/backend/design/pageReview.js');
  const tree = {
    kids: [
      {
        id: 'c:Hero',
        name: 'Hero',
        comp: true,
        kids: [
          {
            id: 'src/Hero.jsx:0#0',
            name: 'hero',
            kids: [
              { id: 'src/Hero.jsx:1#0', name: 'Rested, they say', kids: [] },
              { id: 'src/Hero.jsx:2#0', name: 'Frame', kids: [] },
              { id: 'src/Hero.jsx:3#0', name: 'Frame', kids: [] },
            ],
          },
        ],
      },
      { id: 'c:Card', name: 'Card', comp: true, kids: [] },
      { id: 'c:Card2', name: 'Card', comp: true, kids: [] },
    ],
  };
  assert.deepEqual(appLayerNames(tree), ['Hero', 'hero', 'Rested, they say']);
  assert.equal(layerOfNote(tree, 'hero'), 'c:Hero');
  assert.deepEqual(appLayerNames(null), []);
});

test('a fix says which page of an app it’s about', async () => {
  const { reviewFixPrompt } =
    await import('../../src/backend/design/pageReview.js');
  const notes = [
    { layer: 'Hero', note: 'Too quiet', fix: 'Make the heading bigger' },
  ];
  assert.match(
    reviewFixPrompt(notes),
    /from a review of this page, and change nothing else/,
  );
  assert.match(
    reviewFixPrompt(notes, [], 'the Pricing page (#/pricing) of this app'),
    /from a review of the Pricing page \(#\/pricing\) of this app, and change nothing else/,
  );
});
