import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../src/backend/decks.js';
import {
  applyDeckOps,
  cleanDeckOps,
  deckIds,
  MAX_OPS,
} from '../../src/backend/deckEdits.js';

const deck = () => D.newDeck('thread', { title: 'Launch' });

test('the agent’s ops are kept only when they name what’s on the deck, or what an op before them added', () => {
  const d = deck();
  const [s1, s2] = d.slides;
  const e1 = s1.els[0];
  const ids = deckIds(d);
  const ops = cleanDeckOps(
    [
      {
        op: 'set',
        el: e1.id,
        set: { text: 'New', id: 'stolen', type: 'shape', x: 10 },
      },
      { op: 'set', el: 'nope', set: { text: 'x' } },
      { op: 'add', slide: s2.id, el: { type: 'text', id: 'n1', text: 'Hi' } },
      { op: 'order', el: 'n1', to: 'back' },
      { op: 'order', el: 'n1', to: 'sideways' },
      {
        op: 'add_slide',
        after: s2.id,
        id: 'fresh',
        outline: { layout: 'stat', stat: '3×', caption: 'faster' },
      },
      { op: 'go', slide: 'fresh' },
      { op: 'remove_slide', slide: 'ghost' },
      { op: 'drop_table' },
      'nonsense',
      { op: 'deck', set: { theme: 'paper', secret: 1 } },
    ],
    ids,
  );
  assert.deepEqual(
    ops.map((o) => o.op),
    ['set', 'add', 'order', 'add_slide', 'go', 'deck'],
  );
  assert.deepEqual(ops[0].set, { text: 'New', x: 10 });
  assert.deepEqual(ops[5].set, { theme: 'paper' });
  assert.equal(
    cleanDeckOps(
      Array.from({ length: MAX_OPS + 20 }, () => ({ op: 'undo' })),
      ids,
    ).length,
    MAX_OPS,
  );
});

test('ops are made in order, as a deck keeps things: new ids where they clash, words, styles and slides', () => {
  const d = deck();
  const [s1, s2] = d.slides;
  const title = s1.els.find((e) => e.role === 'title');
  const taken = s2.els[0].id;
  const raw = [
    {
      op: 'set',
      el: title.id,
      set: { text: 'Ship it', style: { color: 'accent' }, x: 'far' },
    },
    {
      op: 'add',
      slide: s1.id,
      el: {
        type: 'shape',
        id: taken,
        shape: 'ellipse',
        x: 100,
        y: 100,
        w: 200,
        h: 200,
        fill: 'c1',
      },
    },
    {
      op: 'add_slide',
      after: '',
      id: 'intro',
      outline: {
        layout: 'statement',
        label: 'Why',
        title: 'One thread from idea to work',
      },
    },
    {
      op: 'add',
      slide: 'intro',
      el: {
        type: 'text',
        id: 'note1',
        text: 'Hello',
        x: 128,
        y: 900,
        w: 600,
        h: 80,
      },
    },
    { op: 'set', el: 'note1', set: { text: 'Hello there' } },
    {
      op: 'slide',
      slide: s2.id,
      set: { notes: 'Say why', bg: { color: 'card' } },
    },
    { op: 'move_slide', slide: s2.id, to: 0 },
  ];
  const ops = cleanDeckOps(raw, deckIds(d));
  const { deck: out, count, notes, go } = applyDeckOps(d, ops);
  assert.equal(count, 7);
  assert.deepEqual(notes, []);
  const t = out.slides
    .find((s) => s.id === s1.id)
    .els.find((e) => e.id === title.id);
  assert.equal(t.text, 'Ship it');
  assert.equal(t.style.color, 'accent');
  assert.equal(t.style.font, title.style.font);
  assert.equal(t.x, title.x);
  const circle = out.slides.find((s) => s.id === s1.id).els.at(-1);
  assert.equal(circle.shape, 'ellipse');
  assert.notEqual(circle.id, taken);
  assert.equal(out.slides[0].id, s2.id);
  assert.equal(out.slides[1].id, 'intro');
  assert.equal(out.slides[1].layout, 'statement');
  assert.ok(out.slides[1].els.some((e) => e.text === 'Hello there'));
  assert.equal(go, 'intro');
  const moved = out.slides[0];
  assert.equal(moved.notes, 'Say why');
  assert.equal(moved.bg.color, 'card');
  const all = out.slides.flatMap((s) => [s.id, ...s.els.map((e) => e.id)]);
  assert.equal(new Set(all).size, all.length);
  assert.equal(d.slides[0].els.find((e) => e.id === title.id).text, title.text);
});

test('a slide written again keeps its place, id and notes; the deck’s theme lays every slide out again', () => {
  const d = deck();
  const s = d.slides[2];
  const ops = cleanDeckOps(
    [
      {
        op: 'outline',
        slide: s.id,
        outline: {
          layout: 'bullets',
          title: 'Three reasons',
          body: ['Faster', 'Cheaper', 'Calmer'],
        },
      },
      {
        op: 'deck',
        set: {
          theme: 'paper',
          title: 'Orbit launch',
          fonts: { display: 'Fraunces', text: 'sans-serif' },
          numbers: true,
        },
      },
      { op: 'remove_slide', slide: d.slides[1].id },
    ],
    deckIds(d),
  );
  const { deck: out, notes } = applyDeckOps(d, ops);
  assert.deepEqual(notes, []);
  assert.equal(out.slides.length, d.slides.length - 1);
  const again = out.slides.find((x) => x.id === s.id);
  assert.equal(again.layout, 'bullets');
  assert.equal(again.notes, s.notes);
  assert.ok(again.els.some((e) => /Faster/.test(e.text || '')));
  assert.equal(out.theme, 'paper');
  assert.equal(out.title, 'Orbit launch');
  assert.equal(out.numbers, true);
  assert.equal(out.fonts.display, 'Fraunces');
  assert.equal(out.fonts.text, D.themeLook('paper').fonts.text);
});

test('a deck keeps one slide, and a thing that’s gone is said so', () => {
  const d = { ...deck(), slides: [deck().slides[0]] };
  const e = d.slides[0].els[0];
  const ops = cleanDeckOps(
    [
      { op: 'remove', el: e.id },
      { op: 'set', el: e.id, set: { text: 'x' } },
      { op: 'remove_slide', slide: d.slides[0].id },
    ],
    deckIds(d),
  );
  const { deck: out, count, notes } = applyDeckOps(d, ops);
  assert.equal(count, 1);
  assert.equal(out.slides.length, 1);
  assert.equal(notes.length, 2);
});

test('the agent adds a browser and shows it another page, whose picture is taken again', () => {
  const d = deck();
  const s = d.slides[0];
  const ops = cleanDeckOps(
    [
      {
        op: 'add',
        slide: s.id,
        el: {
          id: 'site',
          type: 'browser',
          url: 'https://example.com',
          frame: 'phone',
          mode: 'dark',
          shadow: false,
          zoom: 0.8,
          x: 760,
          y: 130,
          w: 400,
          h: 820,
        },
      },
      { op: 'set', el: 'site', set: { frame: 'tablet', w: 740, h: 980 } },
    ],
    deckIds(d),
  );
  assert.deepEqual(
    Object.keys(ops[0].el).sort(),
    [
      'frame',
      'h',
      'id',
      'mode',
      'shadow',
      'type',
      'url',
      'w',
      'x',
      'y',
      'zoom',
    ].sort(),
  );
  let r = applyDeckOps(d, ops);
  const b = r.deck.slides[0].els.find((e) => e.id === 'site');
  assert.equal(b.type, 'browser');
  assert.equal(b.frame, 'tablet');
  assert.equal(b.mode, 'dark');
  assert.equal(b.zoom, 0.8);
  const shot = D.editEls(r.deck, s.id, ['site'], (e) => ({
    ...e,
    src: 'facet:asset/00000000-0000-4000-8000-000000000001',
    framed: false,
  }));
  r = applyDeckOps(
    shot,
    cleanDeckOps([{ op: 'set', el: 'site', set: { zoom: 1 } }], deckIds(shot)),
  );
  assert.equal(
    r.deck.slides[0].els.find((e) => e.id === 'site').src,
    'facet:asset/00000000-0000-4000-8000-000000000001',
  );
  r = applyDeckOps(
    shot,
    cleanDeckOps(
      [{ op: 'set', el: 'site', set: { url: 'https://example.org' } }],
      deckIds(shot),
    ),
  );
  const moved = r.deck.slides[0].els.find((e) => e.id === 'site');
  assert.equal(moved.url, 'https://example.org/');
  assert.equal(moved.src, undefined);
  assert.equal(moved.framed, undefined);
});
