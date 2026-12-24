import test from 'node:test';
import assert from 'node:assert/strict';
import {
  frameSteps,
  squash,
  runAgainDoc,
} from '../../src/backend/design/frameSteps.js';
import {
  jsxElements,
  inlineStyle,
  styleValue,
} from '../../src/backend/design/jsxSource.js';

const preview = () => ({
  sheets: {},
  style: {},
  classes: new Set(),
  text: 'Lanterns',
});
function apply(p, m) {
  if (m.filDesign === 'sheet') p.sheets[m.module] = m.css;
  else if (m.filDesign === 'inline') {
    if (m.value) p.style[m.prop] = m.value;
    else delete p.style[m.prop];
    if (m.prop === 'gap')
      for (const l of ['row-gap', 'column-gap'])
        m.value ? (p.style[l] = m.value) : delete p.style[l];
  } else if (m.filDesign === 'class') {
    if (m.add) p.classes.add(m.add);
    if (m.remove) p.classes.delete(m.remove);
  } else if (m.filDesign === 'text') p.text = m.text;
}
const look = (p) =>
  JSON.stringify({
    sheets: Object.entries(p.sheets).filter(([, css]) => css),
    style: Object.entries(p.style).sort(),
    classes: [...p.classes].sort(),
    text: p.text,
  });

function editor() {
  const steps = frameSteps();
  const h = { done: [], undone: [] };
  const p = preview();
  let text = 'T0',
    live = 'T0',
    reruns = 0;
  const step = (to) => {
    const msgs = live === text ? steps.between(text, to) : null;
    if (msgs) {
      msgs.forEach((m) => apply(p, m));
      live = to;
    } else reruns++;
  };
  return {
    p,
    get text() {
      return text;
    },
    get reruns() {
      return reruns;
    },
    change(next, fwd, back, merged = false) {
      fwd.forEach((m) => apply(p, m));
      if (!merged) h.done.push(text);
      h.undone = [];
      steps.add(text, next, back, fwd, merged);
      text = live = next;
    },
    undo() {
      const to = h.done.pop();
      step(to);
      h.undone.push(text);
      text = to;
    },
    redo() {
      const to = h.undone.pop();
      step(to);
      h.done.push(text);
      text = to;
    },
  };
}
const sheet = (css) => ({ filDesign: 'sheet', module: 'src/App.css', css });
const inline = (prop, value) => ({
  filDesign: 'inline',
  src: 'src/App.jsx:3',
  prop,
  value,
});

test('undo and redo step the preview back and forth in place', () => {
  const e = editor();
  e.p.style['font-size'] = '44px';
  const states = [look(e.p)];
  e.change(
    'T1',
    [
      { filDesign: 'class', src: 'src/App.jsx:3', add: 'app__h1' },
      sheet('.app__h1 { text-align: center; }'),
    ],
    [
      sheet(''),
      { filDesign: 'class', src: 'src/App.jsx:3', remove: 'app__h1' },
    ],
  );
  states.push(look(e.p));
  e.change('T2', [inline('font-size', '56px')], [inline('font-size', '44px')]);
  states.push(look(e.p));
  e.change(
    'T3',
    [{ filDesign: 'text', src: 'src/App.jsx:3', text: 'Paper lanterns' }],
    [{ filDesign: 'text', src: 'src/App.jsx:3', text: 'Lanterns' }],
  );
  states.push(look(e.p));
  for (const want of [2, 1, 0]) {
    e.undo();
    assert.equal(e.text, 'T' + want);
    assert.equal(look(e.p), states[want]);
  }
  assert.deepEqual(e.p.classes, new Set());
  for (const want of [1, 2, 3]) {
    e.redo();
    assert.equal(e.text, 'T' + want);
    assert.equal(look(e.p), states[want]);
  }
  assert.equal(e.reruns, 0);
});

test('a drag folded into one step undoes to where it started', () => {
  const e = editor();
  e.p.sheets['src/App.css'] = '.grid { gap: 8px; }';
  e.change(
    'T1',
    [sheet('.grid { gap: 10px; }')],
    [sheet('.grid { gap: 8px; }')],
  );
  e.change(
    'T2',
    [sheet('.grid { gap: 14px; }')],
    [sheet('.grid { gap: 10px; }')],
    true,
  );
  e.change(
    'T3',
    [sheet('.grid { gap: 20px; }')],
    [sheet('.grid { gap: 14px; }')],
    true,
  );
  e.undo();
  assert.equal(e.text, 'T0');
  assert.equal(e.p.sheets['src/App.css'], '.grid { gap: 8px; }');
  e.redo();
  assert.equal(e.text, 'T3');
  assert.equal(e.p.sheets['src/App.css'], '.grid { gap: 20px; }');
  assert.equal(e.reruns, 0);
});

test('a step it can’t take in place runs the app again', () => {
  const steps = frameSteps();
  steps.add('A', 'B', null, [sheet('x')]);
  assert.equal(steps.between('B', 'A'), null);
  assert.equal(steps.between('A', 'C'), null);
  steps.add('A', 'B', [sheet('a')], [sheet('b')]);
  steps.add('B', 'B', [sheet('b')], [sheet('b')]);
  assert.deepEqual(steps.between('B', 'A'), [sheet('a')]);
  assert.deepEqual(steps.between('A', 'B'), [sheet('b')]);
  steps.add('B', 'A', [sheet('b')], [sheet('a')], true);
  assert.equal(steps.between('A', 'B'), null);
  const few = frameSteps(2);
  for (const [a, b] of [
    ['1', '2'],
    ['2', '3'],
    ['3', '4'],
  ])
    few.add(a, b, [sheet(a)], [sheet(b)]);
  assert.equal(few.between('2', '1'), null);
  assert.deepEqual(few.between('4', '3'), [sheet('3')]);
});

test('a folded step tells only the last of each part', () => {
  assert.deepEqual(
    squash([
      inline('row-gap', null),
      inline('gap', '10px'),
      sheet('a'),
      inline('row-gap', null),
      inline('gap', '12px'),
      sheet('b'),
    ]),
    [inline('row-gap', null), inline('gap', '12px'), sheet('b')],
  );
});

test('an inline style is read back as React sets it', () => {
  const code = `export default function App() {\n  return <h1 style={{ fontSize: 44, lineHeight: 1.1, margin: 0, color: 'red', '--gap': 4, rowGap: ' 8px ' }}>Lanterns</h1>;\n}`;
  const style = inlineStyle(jsxElements(code)[0]);
  assert.equal(styleValue(style, 'font-size'), '44px');
  assert.equal(styleValue(style, 'line-height'), '1.1');
  assert.equal(styleValue(style, 'margin'), '0');
  assert.equal(styleValue(style, 'color'), 'red');
  assert.equal(styleValue(style, '--gap'), '4');
  assert.equal(styleValue(style, 'row-gap'), '8px');
  assert.equal(styleValue(style, 'text-align'), null);
});

test('the preview runs again even for the document it has', () => {
  assert.equal(runAgainDoc('', '<html>a</html>'), '<html>a</html>');
  assert.equal(
    runAgainDoc('<html>a</html>', '<html>b</html>'),
    '<html>b</html>',
  );
  const again = runAgainDoc('<html>a</html>', '<html>a</html>');
  assert.notEqual(again, '<html>a</html>');
  assert.equal(runAgainDoc(again, '<html>a</html>'), '<html>a</html>');
});
