import test from 'node:test';
import assert from 'node:assert/strict';

import { MARKS, markFit, marksOf } from '../../src/backend/video/clipMarks.js';
import { EYE_MODEL } from '../../src/backend/video/eyeCloud.js';
import { soundOf } from '../../src/backend/video/mix.js';
import { IC } from '../../src/data/icons.js';

const take = {
  id: 'c1',
  kind: 'video',
  track: 'v1',
  asset: 'take1',
  at: 0,
  dur: 20,
  rec: 'cam',
};
const madeBy = (models) => ({ model: (id) => models[id] || '' });

test('a clip with nothing done to it has no marks', () => {
  assert.deepEqual(marksOf(take), []);
  assert.deepEqual(
    marksOf({ ...take, cut: undefined, lipMatch: undefined, clean: undefined }),
    [],
  );
});

test('Studio Sound: on when its clean sound plays, working while it is made', () => {
  assert.deepEqual(marksOf({ ...take, clean: { job: 'j1', id: 'clean1' } }), [
    'sound',
  ]);
  assert.equal(
    soundOf({ ...take, clean: { job: 'j1', id: 'clean1' } }),
    'clean1',
  );
  assert.deepEqual(
    marksOf({ ...take, clean: { job: 'j1', id: 'clean1', off: true } }),
    [],
  );
  assert.deepEqual(marksOf({ ...take, clean: { job: 'j1' } }), ['sound~']);
  assert.deepEqual(
    marksOf({
      ...take,
      clean: { job: 'j1', err: 'Cleanvoice couldn’t clean it.' },
    }),
    [],
  );
  assert.deepEqual(
    marksOf({
      id: 'a1',
      kind: 'audio',
      asset: 'vo1',
      clean: { job: 'j2', id: 'clean2' },
    }),
    ['sound'],
  );
  assert.deepEqual(
    marksOf({ id: 'a1', kind: 'audio', asset: 'vo1', clean: { job: 'j2' } }),
    ['sound~'],
  );
});

test('eye contact: on when the clip plays the video it made, working while one is made of its take', () => {
  assert.deepEqual(
    marksOf({ ...take, asset: 'eyes1' }, madeBy({ eyes1: EYE_MODEL })),
    ['eyes'],
  );
  assert.deepEqual(marksOf(take, madeBy({ take1: 'webcam' })), []);
  assert.deepEqual(marksOf(take, { eyes: (id) => id === 'take1' }), ['eyes~']);
  assert.deepEqual(
    marksOf({ ...take, asset: 'other' }, { eyes: (id) => id === 'take1' }),
    [],
  );
  assert.deepEqual(
    marksOf(
      { id: 'a1', kind: 'audio', asset: 'eyes1' },
      madeBy({ eyes1: EYE_MODEL }),
    ),
    [],
  );
});

test('lips: matched while the clip plays the take that was measured', () => {
  assert.deepEqual(marksOf({ ...take, lipMatch: 'take1', sd: 0.12 }), ['lips']);
  assert.deepEqual(marksOf({ ...take, asset: 'take2', lipMatch: 'take1' }), []);
});

test('background blurred or removed', () => {
  assert.deepEqual(marksOf({ ...take, cut: 'blur' }), ['blur']);
  assert.deepEqual(marksOf({ ...take, cut: 'remove' }), ['remove']);
  assert.deepEqual(marksOf({ ...take, cut: '' }), []);
});

test('several at once, in the order the recorder ticks them', () => {
  const c = {
    ...take,
    asset: 'eyes1',
    clean: { job: 'j1', id: 'clean1' },
    lipMatch: 'eyes1',
    cut: 'blur',
  };
  assert.deepEqual(marksOf(c, madeBy({ eyes1: EYE_MODEL })), [
    'sound',
    'eyes',
    'lips',
    'blur',
  ]);
  assert.deepEqual(
    marksOf({ ...take, clean: { job: 'j1' } }, { eyes: () => true }),
    ['sound~', 'eyes~'],
  );
});

test('no marks on what has no file of its own: scenes, words, pictures, placeholders', () => {
  assert.deepEqual(
    marksOf({ ...take, html: 'scene.html', clean: { id: 'x' } }),
    [],
  );
  assert.deepEqual(
    marksOf({ id: 't', kind: 'text', text: 'Hi', clean: { id: 'x' } }),
    [],
  );
  assert.deepEqual(
    marksOf({ id: 'p', kind: 'image', asset: 'pic', cut: 'blur' }),
    [],
  );
  assert.deepEqual(
    marksOf({ id: 'r', kind: 'video', rec: 'cam', clean: { job: 'j' } }),
    [],
  );
  assert.deepEqual(marksOf(null), []);
});

test('every mark has an icon of the editor’s and a name of a word or two for its tip', () => {
  for (const [id, m] of Object.entries(MARKS)) {
    assert.ok(IC[m.icon], `${id}'s icon ${m.icon}`);
    assert.ok(m.tip.split(' ').length <= 2, `${id}'s tip "${m.tip}"`);
  }
});

test('icons where there is room beside the name, a dot where they would crowd it, then nothing', () => {
  assert.equal(markFit(400, 0, 'Camera · 30 Oct 14.06'), null);
  assert.equal(markFit(860, 3, 'Camera · 30 Oct 14.06'), 'icons');
  assert.equal(markFit(140, 3, 'Camera · 30 Oct 14.06'), 'icons');
  assert.equal(markFit(90, 3, 'Camera · 30 Oct 14.06'), 'dot');
  assert.equal(markFit(60, 1, 'Camera · 30 Oct 14.06'), 'dot');
  assert.equal(markFit(45, 1, 'Camera · 30 Oct 14.06'), null);
  assert.equal(markFit(90, 2, 'VO 01'), 'icons');
  assert.equal(markFit(90, 2, 'Camera · 30 Oct 14.06'), 'dot');
  const least = (n) =>
    [...Array(400).keys()].find(
      (w) => markFit(w, n, 'Camera · 30 Oct 14.06') === 'icons',
    );
  assert.ok(least(1) < least(2) && least(2) < least(4));
});
