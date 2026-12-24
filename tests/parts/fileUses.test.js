import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasesIn, mentionsOf, usesOf } from '../../src/backend/fileUses.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';
const index = () => {
  const items = {
    c1: [
      { id: 'n1', content: { type: 'asset', assetId: A } },
      {
        id: 'n2',
        content: {
          type: 'video-edit',
          edit: { clips: [{ src: A }, { src: B }] },
        },
      },
    ],
    c2: [{ id: 'n3', content: { type: 'post', media: [`/f/${B}`] } }],
    c3: [{ id: 'n4', content: { type: 'gen', jobs: [RUN] } }],
  };
  return {
    items,
    files: new Map([[A, [{ canvas: 'c1', node: 'n1' }]]]),
    runs: new Map([[RUN, [{ canvas: 'c3', node: 'n4' }]]]),
  };
};

test('a file is used by the nodes showing it and the nodes naming it, once each', () => {
  const uses = usesOf(index(), { id: A, storage_path: 'w/x/a.png' });
  assert.deepEqual(uses, [
    { canvas: 'c1', node: 'n1' },
    { canvas: 'c1', node: 'n2' },
  ]);
  assert.deepEqual(canvasesIn(uses), ['c1']);
});

test('a file only named inside nodes (an edit’s clip, a post’s media) is used there', () => {
  const uses = usesOf(index(), { id: B, storage_path: 'w/x/b.mp4' });
  assert.deepEqual(canvasesIn(uses), ['c1', 'c2']);
});

test('a run’s output is on its node; what the run prepared along the way is not', () => {
  const i = index();
  assert.deepEqual(usesOf(i, { id: 'z', storage_path: `w/${RUN}/out.png` }), [
    { canvas: 'c3', node: 'n4' },
  ]);
  assert.deepEqual(
    usesOf(i, { id: 'z', storage_path: `w/${RUN}/prepared-0` }),
    [],
  );
});

test('a file nothing names is used nowhere, and canvases are searched once a read', () => {
  const i = index();
  assert.deepEqual(
    usesOf(i, {
      id: '44444444-4444-4444-8444-444444444444',
      storage_path: 'w/x/c.png',
    }),
    [],
  );
  assert.equal(mentionsOf(i.items), mentionsOf(i.items));
  assert.equal(mentionsOf(undefined).size, 0);
});
