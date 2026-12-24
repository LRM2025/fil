import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../src/backend/decks.js';
import { MODELS } from '../../server/models.js';
import { regenCost } from '../../src/backend/design/regen.js';
import {
  makeBox,
  makeCost,
  makeRun,
  CODE_FORMAT,
} from '../../src/backend/deck/deckMake.js';
import { pptxOf } from '../../src/backend/deck/pptx.js';

const FILE = 'facet:asset/00000000-0000-4000-8000-000000000001';
const JOB = '00000000-0000-4000-8000-000000000002';
const model = (kind, f = () => true) =>
  MODELS[kind].find((m) => !m.post && f(m));

test('a slide holds videos, pages and 3D models from the library, and what’s being made for it', () => {
  for (const type of ['video', 'page', 'model']) {
    const e = D.readEl({
      id: 'm',
      type,
      src: FILE,
      x: 10,
      y: 20,
      w: 300,
      h: 200,
      fit: 'contain',
      grayscale: true,
    });
    assert.equal(e.type, type);
    assert.equal(e.src, FILE);
    assert.equal(e.fit, type === 'video' ? 'contain' : undefined);
    assert.equal(e.grayscale, undefined);
    assert.equal(D.readEl({ type, src: 'https://x.test/a.mp4' }).src, '');
  }
  const making = D.readEl({
    type: 'image',
    src: '',
    making: { job: JOB, kind: 'video', model: 'Kling 3', extra: 1 },
  }).making;
  assert.deepEqual(making, { job: JOB, kind: 'video', model: 'Kling 3' });
  assert.equal(
    D.readEl({ type: 'image', making: { job: 'nope', kind: 'video' } }).making,
    undefined,
  );
  assert.equal(
    D.readEl({ type: 'image', making: { job: JOB, kind: 'audio' } }).making,
    undefined,
  );
  assert.equal(
    D.readEl({ type: 'text', text: 'x', making: { job: JOB, kind: 'image' } })
      .making,
    undefined,
  );
  const was = D.readEl({
    id: 'p1',
    type: 'image',
    src: 'https://x.test/a.png',
    x: 5,
    y: 6,
    w: 70,
    h: 80,
    radius: 12,
    making: { job: JOB, kind: 'video', model: 'Kling' },
  });
  const made = D.readEl({
    ...was,
    type: D.MAKE_EL.video,
    src: FILE,
    making: null,
  });
  assert.deepEqual(
    [made.id, made.type, made.x, made.w, made.radius, made.src, made.making],
    ['p1', 'video', 5, 70, 12, FILE, undefined],
  );
});

test('each kind is run as the canvas runs it, priced as the server quotes', () => {
  const box = { w: 1100, h: 619 };
  const pic = model('image');
  assert.equal(
    makeCost('image', pic, { ...box, prompt: 'A desk' }),
    regenCost(pic, { ...box, prompt: 'A desk' }),
  );
  const vid = model('video', (m) => (m.images ?? 0) > 0);
  const run = makeRun('video', vid, {
    ...box,
    ref: JOB,
    fromPicture: true,
    prompt: 'Push in',
  });
  assert.deepEqual(run.references, [JOB]);
  assert.equal(run.medium, 'video');
  assert.match(run.prompt, /first frame/);
  assert.deepEqual(
    makeRun('video', vid, { ...box, ref: JOB, fromPicture: false, prompt: 'x' })
      .references,
    [],
  );
  assert.ok(makeCost('video', vid, { ...box, prompt: 'x' }) > 0);
  const code = MODELS.code.find((m) => m.id === 'claude-sonnet-5-5');
  const page = makeRun('code', code, {
    ...box,
    ref: JOB,
    fromPicture: true,
    prompt: 'Keys bouncing',
  });
  assert.equal(page.format, CODE_FORMAT);
  assert.equal(page.fresh, true);
  assert.deepEqual(page.references, []);
  assert.match(page.prompt, /1100 × 619/);
  const tripo = model('3d', (m) => m.provider === 'tripo');
  assert.equal(
    makeRun('3d', tripo, { prompt: 'A keyboard' }).planned,
    undefined,
  );
  const fromPic = makeRun('3d', tripo, {
    ref: JOB,
    fromPicture: true,
    prompt: 'A keyboard',
  });
  assert.equal(fromPic.planned, true);
  assert.ok(
    makeCost('3d', tripo, { ref: JOB, fromPicture: true, prompt: 'x' }) >
      makeCost('3d', tripo, { prompt: 'x' }),
  );
  for (const kind of ['image', 'video', 'code', '3d']) {
    const b = makeBox(kind);
    assert.ok(
      b.x >= 0 && b.y >= 0 && b.x + b.w <= D.DECK_W && b.y + b.h <= D.DECK_H,
      kind,
    );
  }
  assert.equal(makeBox('3d').w, makeBox('3d').h);
});

test('PowerPoint shows a video, page or 3D model as its saved picture', async () => {
  const deck = D.newDeck('thread', { sample: false });
  deck.slides[0].els.push(
    D.readEl({ id: 'v', type: 'video', src: FILE, x: 0, y: 0, w: 400, h: 300 }),
    D.readEl({ id: 'g', type: 'page', src: '', x: 0, y: 0, w: 400, h: 300 }),
  );
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const asked = [];
  const bytes = await pptxOf(deck, {
    ground: async () => null,
    picture: async (src, part) => (
      asked.push([src, part]),
      { bytes: png, ext: 'png', size: [800, 450] }
    ),
    drawn: async (_s, el) => ({
      bytes: png,
      ext: 'png',
      box: { x: el.x, y: el.y, w: el.w, h: el.h },
    }),
  });
  assert.deepEqual(asked, [[FILE, 'thumb']]);
  assert.ok(
    new TextDecoder('latin1').decode(bytes).includes('ppt/media/image1.png'),
  );
});
