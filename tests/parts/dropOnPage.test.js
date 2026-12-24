import test from 'node:test';
import assert from 'node:assert/strict';
import {
  replacesFor,
  dropFilesOf,
  holdsFiles,
  DROP_MOST,
} from '../../src/backend/design/dropOnPage.js';

test('one picture replaces a picture and one video a video; several only add', () => {
  assert.deepEqual(replacesFor(['image/png']), ['img']);
  assert.deepEqual(replacesFor(['video/mp4']), ['video']);
  assert.deepEqual(replacesFor(['application/pdf']), []);
  assert.deepEqual(replacesFor(['image/png', 'image/jpeg']), []);
  assert.deepEqual(replacesFor([]), []);
});

test('only pictures and videos go on a page, ten at most', () => {
  const f = (type, name = 'x') => ({ type, name });
  const mixed = dropFilesOf([
    f('image/png'),
    f('application/pdf'),
    f('video/mp4'),
    f(''),
  ]);
  assert.deepEqual(
    mixed.files.map((x) => x.type),
    ['image/png', 'video/mp4'],
  );
  assert.equal(mixed.left, 2);
  const many = dropFilesOf(
    Array.from({ length: DROP_MOST + 3 }, () => f('image/png')),
  );
  assert.equal(many.files.length, DROP_MOST);
  assert.equal(many.left, 3);
  assert.deepEqual(dropFilesOf(null), { files: [], left: 0 });
});

test('a drag holds files only when the browser says so', () => {
  assert.equal(holdsFiles({ types: ['Files'] }), true);
  assert.equal(holdsFiles({ types: ['text/plain'] }), false);
  assert.equal(holdsFiles(null), false);
});
