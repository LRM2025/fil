import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../src/backend/decks.js';
import { mergeDeck } from '../../src/backend/deck/mergeDeck.js';

const base = () => D.readDeck(D.writeDeck(D.newDeck('paper')));
const reread = (d) => D.readDeck(D.writeDeck(d));
const slideOf = (d, id) => d.slides.find((s) => s.id === id);
const elOf = (d, sid, eid) => slideOf(d, sid).els.find((e) => e.id === eid);
const withEl = (d, sid, eid, patch) =>
  D.editSlide(d, sid, (s) => ({
    ...s,
    els: s.els.map((e) => (e.id === eid ? { ...e, ...patch } : e)),
  }));
const added = (d, after, id) => {
  const i = d.slides.findIndex((s) => s.id === after);
  const s = { ...structuredClone(d.slides[0]), id, notes: 'Added ' + id };
  s.els = s.els.map((e, k) => ({ ...e, id: `${id}-e${k}` }));
  return {
    ...d,
    slides: [...d.slides.slice(0, i + 1), s, ...d.slides.slice(i + 1)],
  };
};

test("a slide written elsewhere stays when the editor's own change is saved", () => {
  const b = base();
  const [s9] = b.slides.slice(3);
  const el = s9.els[0];
  const theirs = reread(added(b, s9.id, 'd18-before'));
  const ours = withEl(b, s9.id, el.id, { x: el.x + 50 });
  const { deck, clashes } = mergeDeck(b, theirs, ours);
  assert.equal(clashes, 0);
  assert.equal(deck.slides.length, b.slides.length + 1);
  assert.deepEqual(
    deck.slides.map((s) => s.id),
    theirs.slides.map((s) => s.id),
  );
  assert.equal(elOf(deck, s9.id, el.id).x, el.x + 50);
  assert.equal(slideOf(deck, 'd18-before').notes, 'Added d18-before');
  assert.equal(D.writeDeck(D.readDeck(D.writeDeck(deck))), D.writeDeck(deck));
});

test('nothing changed here: theirs, as it is', () => {
  const b = base();
  const theirs = reread(added(b, b.slides[0].id, 'x1'));
  assert.equal(mergeDeck(b, theirs, b).deck, theirs);
  const ours = withEl(b, b.slides[1].id, b.slides[1].els[0].id, { x: 5 });
  assert.equal(mergeDeck(b, b, ours).deck, ours);
  assert.equal(
    D.writeDeck(mergeDeck(b, theirs, reread(b)).deck),
    D.writeDeck(theirs),
  );
});

test('one element changed on both sides, different fields: both kept', () => {
  const b = base();
  const s = b.slides[1];
  const e = s.els.find((x) => x.type === 'text');
  const theirs = reread(withEl(b, s.id, e.id, { text: 'Their words' }));
  const ours = withEl(b, s.id, e.id, { x: e.x + 40, y: e.y + 10 });
  const { deck, clashes } = mergeDeck(b, theirs, ours);
  assert.equal(clashes, 0);
  const got = elOf(deck, s.id, e.id);
  assert.equal(got.text, 'Their words');
  assert.equal(got.x, e.x + 40);
  assert.equal(got.y, e.y + 10);
});

test('the same field changed on both sides: ours kept, and counted', () => {
  const b = base();
  const s = b.slides[2];
  const theirs = reread(
    D.editSlide(b, s.id, (x) => ({ ...x, notes: 'Theirs' })),
  );
  const ours = D.editSlide(b, s.id, (x) => ({ ...x, notes: 'Ours' }));
  const { deck, clashes } = mergeDeck(b, theirs, ours);
  assert.equal(clashes, 1);
  assert.equal(slideOf(deck, s.id).notes, 'Ours');
});

test('taken out on one side goes, unless the other changed it meanwhile', () => {
  const b = base();
  const [a, c] = [b.slides[1], b.slides[2]];
  let ours = { ...b, slides: b.slides.filter((s) => s.id !== a.id) };
  let theirs = reread(added(b, b.slides[4].id, 'n1'));
  let { deck } = mergeDeck(b, theirs, ours);
  assert.ok(!slideOf(deck, a.id));
  assert.ok(slideOf(deck, 'n1'));
  theirs = reread({ ...b, slides: b.slides.filter((s) => s.id !== c.id) });
  ours = D.editSlide(b, c.id, (s) => ({ ...s, notes: 'Still wanted' }));
  ({ deck } = mergeDeck(b, theirs, ours));
  assert.equal(slideOf(deck, c.id).notes, 'Still wanted');
  assert.deepEqual(
    deck.slides.map((s) => s.id),
    b.slides.map((s) => s.id),
  );
  const e = b.slides[3].els[0];
  theirs = reread(
    D.editSlide(b, b.slides[3].id, (s) => ({
      ...s,
      els: s.els.filter((x) => x.id !== e.id),
    })),
  );
  ours = withEl(b, b.slides[3].id, e.id, { x: e.x + 1 });
  ({ deck } = mergeDeck(b, theirs, ours));
  assert.equal(elOf(deck, b.slides[3].id, e.id).x, e.x + 1);
});

test('new slides on both sides each go after the slide before them', () => {
  const b = base();
  const theirs = reread(added(b, b.slides[1].id, 't1'));
  const ours = added(b, b.slides[4].id, 'o1');
  const ids = mergeDeck(b, theirs, ours).deck.slides.map((s) => s.id);
  assert.equal(ids.length, b.slides.length + 2);
  assert.equal(ids[ids.indexOf(b.slides[1].id) + 1], 't1');
  assert.equal(ids[ids.indexOf(b.slides[4].id) + 1], 'o1');
});

test('slides moved here keep their new order, with a slide added elsewhere', () => {
  const b = base();
  const ids0 = b.slides.map((s) => s.id);
  const ours = { ...b, slides: [b.slides.at(-1), ...b.slides.slice(0, -1)] };
  const theirs = reread(added(b, ids0[2], 't1'));
  const ids = mergeDeck(b, theirs, ours).deck.slides.map((s) => s.id);
  assert.equal(ids[0], ids0.at(-1));
  assert.equal(ids[ids.indexOf(ids0[2]) + 1], 't1');
  assert.equal(ids.length, ids0.length + 1);
  const moved = reread({ ...b, slides: [...b.slides].reverse() });
  const edit = D.editSlide(b, ids0[0], (s) => ({ ...s, notes: 'Mine' }));
  const out = mergeDeck(b, moved, edit).deck;
  assert.deepEqual(
    out.slides.map((s) => s.id),
    [...ids0].reverse(),
  );
  assert.equal(slideOf(out, ids0[0]).notes, 'Mine');
});

test('the deck’s own settings: each side’s change kept', () => {
  const b = base();
  const theirs = reread({ ...b, title: 'Their title' });
  const ours = { ...b, numbers: true, fonts: { ...b.fonts, body: 'Inter' } };
  const { deck } = mergeDeck(b, theirs, ours);
  assert.equal(deck.title, 'Their title');
  assert.equal(deck.numbers, true);
  assert.equal(deck.fonts.body, 'Inter');
  assert.equal(deck.theme, b.theme);
});

test('an undo step brought on top of theirs keeps what they did', () => {
  const b = base();
  const theirs = reread(added(b, b.slides[0].id, 'kept'));
  const step = mergeDeck(b, theirs, b).deck;
  assert.ok(slideOf(step, 'kept'));
  assert.equal(step.slides.length, b.slides.length + 1);
});

test('a table changed on both sides keeps each side’s cells', () => {
  const b = base();
  const s = b.slides[1];
  const table = {
    id: 'tb1',
    type: 'table',
    x: 100,
    y: 100,
    w: 800,
    h: 300,
    cells: [
      ['A', 'B'],
      ['1', '2'],
      ['3', '4'],
    ],
    head: true,
  };
  const withTable = reread(
    D.editSlide(b, s.id, (x) => ({ ...x, els: [...x.els, table] })),
  );
  const cellsOf = (d) => elOf(d, s.id, 'tb1').cells;
  const edit = (d, r, c, v) =>
    withEl(d, s.id, 'tb1', {
      cells: cellsOf(d).map((row, i) =>
        row.map((x, j) => (i === r && j === c ? v : x)),
      ),
    });
  const theirs = reread(edit(withTable, 1, 0, 'Theirs'));
  const ours = edit(withTable, 2, 1, 'Ours');
  const { deck, clashes } = mergeDeck(withTable, theirs, ours);
  assert.equal(clashes, 0);
  assert.deepEqual(cellsOf(deck), [
    ['A', 'B'],
    ['Theirs', '2'],
    ['3', 'Ours'],
  ]);
  const longer = withEl(withTable, s.id, 'tb1', {
    cells: [...cellsOf(withTable), ['5', '6']],
  });
  assert.equal(cellsOf(mergeDeck(withTable, theirs, longer).deck).length, 4);
  const wide = reread(
    withEl(withTable, s.id, 'tb1', {
      cells: cellsOf(withTable).map((row, i) => [
        row[0],
        i ? 'x' + i : 'New',
        row[1],
      ]),
    }),
  );
  const typed = edit(withTable, 2, 1, '40');
  const got = mergeDeck(withTable, wide, typed);
  assert.equal(got.clashes, 1);
  assert.deepEqual(cellsOf(got.deck), [
    ['A', 'B'],
    ['1', '2'],
    ['3', '40'],
  ]);
  const swapped = reread(
    withEl(withTable, s.id, 'tb1', {
      cells: [
        cellsOf(withTable)[0],
        cellsOf(withTable)[2],
        cellsOf(withTable)[1],
      ],
    }),
  );
  const typed2 = edit(withTable, 2, 0, '30');
  assert.deepEqual(cellsOf(mergeDeck(withTable, swapped, typed2).deck), [
    ['A', 'B'],
    ['1', '2'],
    ['30', '4'],
  ]);
});
