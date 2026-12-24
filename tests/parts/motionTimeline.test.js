import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import {
  barOf,
  edgesOf,
  handlesOf,
  motionRows,
  movedKey,
  retimed,
  rowWith,
  rowsOfLayers,
  rulerMarks,
  rulerSeconds,
  snapped,
} from '../../src/backend/design/motionTimeline.js';
import {
  motionScript,
  parseMotion,
  resolveMotion,
} from '../../src/backend/motion.js';

const page = (body) =>
  parseHTML(`<!doctype html><html><body>${body}</body></html>`).document.body;

test('a layer has a row for each kind of its motion, in its group', () => {
  const root = page(`
    <h1 data-fil-id="a" data-fil-appear="slide-up; trigger: load; delay: 0.2">Hello</h1>
    <div data-fil-id="b" data-fil-appear="fade" data-fil-hover="lift">x</div>
    <div data-fil-id="c" data-fil-loop="float"></div>
    <div data-fil-id="d" data-fil-scroll="parallax"></div>
    <div data-fil-id="e"></div>`);
  const { time, scroll } = motionRows(root);
  assert.deepEqual(
    time.map((r) => [r.id, r.kind, r.group]),
    [
      ['a', 'appear', 'load'],
      ['b', 'appear', 'view'],
      ['b', 'hover', 'pointer'],
      ['c', 'loop', 'loop'],
    ],
  );
  assert.deepEqual(
    scroll.map((r) => [r.id, r.kind]),
    [['d', 'scroll']],
  );
  assert.equal(time[0].bar.start, 0.2);
});

test('a width has its own motion, and one off there has no row', () => {
  const root = page(
    '<div data-fil-id="a" data-fil-appear="fade" data-fil-appear-phone="none"></div><div data-fil-id="b" data-fil-appear="fade" data-fil-appear-tablet="slide-up; delay: 1"></div>',
  );
  assert.equal(motionRows(root).time.length, 2);
  const phone = motionRows(root, 'phone').time;
  assert.deepEqual(
    phone.map((r) => r.id),
    ['b'],
  );
  assert.equal(phone[0].bar.start, 1);
});

test('a bar spans its delay, its move and its stagger', () => {
  const s = (kind, v) => resolveMotion(kind, v);
  assert.deepEqual(
    barOf('appear', s('appear', 'fade; delay: 0.5; duration: 1')),
    { start: 0.5, head: 1, end: 1.5 },
  );
  assert.equal(
    barOf('appear', s('appear', 'fade; duration: 1; stagger: 0.1'), 4).end,
    1.3,
  );
  assert.deepEqual(
    barOf('words', s('words', 'type; stagger: 0.05; by: type'), 10),
    { start: 0, head: 0, end: 0.5 },
  );
  const hover = s('hover', 'lift');
  assert.equal(barOf('hover', hover).start, 0);
  assert.equal(barOf('hover', hover).end, hover.duration);
});

test('a text’s pieces are counted as it moves', () => {
  const root = page(
    '<h1 data-fil-id="a" data-fil-words="by: words; stagger: 0.1; duration: 1">one two three</h1><h2 data-fil-id="b" data-fil-words="by: letters; stagger: 0.1; duration: 1">a b</h2>',
  );
  const [a, b] = motionRows(root).time;
  assert.equal(a.pieces, 3);
  assert.equal(a.bar.end, 1.2);
  assert.equal(b.pieces, 2);
});

test('what lights up with the scroll goes with the scroll', () => {
  const { time, scroll } = motionRows(
    page('<p data-fil-id="a" data-fil-words="by: read">Some words</p>'),
  );
  assert.equal(time.length, 0);
  assert.equal(scroll[0].kind, 'words');
});

test('what a bar’s edges change', () => {
  const s = (kind, v) => resolveMotion(kind, v);
  assert.deepEqual(handlesOf('hover', s('hover', 'lift')), {
    delay: false,
    duration: true,
    stagger: false,
  });
  assert.deepEqual(handlesOf('appear', s('appear', 'fade; stagger: 0.1'), 3), {
    delay: true,
    duration: true,
    stagger: true,
  });
  assert.deepEqual(handlesOf('appear', s('appear', 'fade')), {
    delay: true,
    duration: true,
    stagger: false,
  });
  assert.deepEqual(
    handlesOf('words', s('words', 'by: type; stagger: 0.04'), 9),
    { delay: true, duration: false, stagger: true },
  );
  assert.deepEqual(handlesOf('loop', s('loop', 'float')), {
    delay: true,
    duration: true,
    stagger: false,
  });
});

test('a dragged bar keeps its preset and the rest', () => {
  const v = retimed('appear', 'slide-up; y: 80; trigger: load', {
    delay: 0.333,
  });
  const { preset, own } = parseMotion('appear', v);
  assert.equal(preset, 'slide-up');
  assert.equal(own.y, 80);
  assert.equal(own.trigger, 'load');
  assert.equal(own.delay, 0.33);
  assert.equal(
    retimed('appear', 'slide-up; delay: 0.2', { delay: 0 }),
    'slide-up',
  );
  assert.equal(
    parseMotion('appear', retimed('appear', 'fade', { delay: -1 })).own.delay,
    undefined,
  );
  assert.equal(
    parseMotion('appear', retimed('appear', 'fade', { duration: 0 })).own
      .duration,
    0.05,
  );
});

test('a drag never turns a value with no preset off', () => {
  assert.equal(retimed('appear', 'delay: 0.2', { delay: 0 }), 'delay: 0');
});

test('a scroll keyframe moves between its neighbours', () => {
  const v = 'keys; keys: 0: opacity 0 | 50: opacity 1 | 100: y -40';
  const at = (s) => parseMotion('scroll', s).own.keys;
  assert.match(at(movedKey(v, 1, 0.7)), /70: opacity 1/);
  assert.match(at(movedKey(v, 1, 1)), /99: opacity 1/);
  assert.match(at(movedKey(v, 1, -1)), /1: opacity 1/);
  assert.equal(movedKey(v, 9, 0.5), v);
});

test('a time lands on a near edge, else on the grid', () => {
  assert.deepEqual(snapped(0.52, [0.5, 1], 0.05), { t: 0.5, edge: 0.5 });
  assert.deepEqual(snapped(0.62, [0.5, 1], 0.05), { t: 0.6, edge: null });
  assert.deepEqual(snapped(0.97, [0.5, 1], 0.05), { t: 1, edge: 1 });
  const rows = [
    { key: 'a', bar: { start: 0, end: 1 } },
    { key: 'b', bar: { start: 2, end: 3 } },
  ];
  assert.deepEqual(edgesOf(rows, 'a'), [0, 2, 3]);
});

test('the ruler runs past the last bar', () => {
  assert.equal(rulerSeconds([]), 2);
  assert.equal(rulerSeconds([{ bar: { end: 1 } }]), 2);
  assert.equal(rulerSeconds([{ bar: { end: 3.1 } }]), 3.5);
  const marks = rulerMarks(2, 400);
  assert.equal(marks[0].label, '0 s');
  assert.ok(marks.some((m) => m.label === '1 s'));
  assert.ok(
    marks.some((m) => m.label == null),
    'ticks between',
  );
  assert.ok(rulerMarks(10, 300).filter((m) => m.label).length <= 6);
});

test('an app’s layers make rows the same way', () => {
  const attrs = new Map([
    ['data-fil-appear', 'fade; stagger: 0.1; duration: 1'],
    ['data-fil-scroll', 'parallax'],
  ]);
  const { time, scroll } = rowsOfLayers([
    {
      id: 'src/App.jsx:3',
      name: 'h1',
      get: (a) => attrs.get(a) ?? null,
      kids: 4,
    },
  ]);
  assert.deepEqual(
    time.map((r) => r.key),
    ['src/App.jsx:3:appear'],
  );
  assert.equal(time[0].bar.end, 1.3);
  assert.equal(scroll[0].id, 'src/App.jsx:3');
});

test('a drag not written yet shows as it would be', () => {
  const { time } = motionRows(
    page('<div data-fil-id="a" data-fil-appear="fade"><i></i><i></i></div>'),
  );
  const next = rowWith(time[0], 'fade; delay: 0.5; stagger: 0.2');
  assert.equal(next.key, time[0].key);
  assert.equal(next.bar.start, 0.5);
  assert.equal(next.pieces, 2);
  assert.ok(next.handles.stagger);
});

test('the Design tab’s copy can hold a layer at a moment', () => {
  const js = motionScript({ still: true });
  assert.match(js, /filMotion = \{ preview, stop, parse, seek, release \}/);
});
