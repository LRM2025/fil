import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blankTable,
  cellRuns,
  MIN_COL,
  followCell,
  rewrittenTable,
  scaleCols,
  undoCells,
  fitCols,
  insertCol,
  insertRow,
  isTableDoc,
  layoutFields,
  layoutOf,
  moveCol,
  moveRow,
  pasteGrid,
  rawOffset,
  readGrid,
  readTable,
  removeCol,
  removeRow,
  setCell,
  setFill,
  sortRows,
  tableCsv,
  tableSize,
  tableTsv,
  writeTable,
} from '../../src/backend/table.js';

const RUN_SHEET = `| Block | # | Topic | Say |
| --- | :-: | --- | ---: |
| B0 · Intro | 0.1 | Opening · Welcome | "Hi everyone, welcome!"<br>Over the next two days… |
| B0 · Intro | 0.2 | Opening \\| Topics | Pick one hook: |`;

test('a Markdown table reads as its cells, lines and pipes kept', () => {
  const t = readTable(RUN_SHEET);
  assert.equal(t.cells.length, 3);
  assert.deepEqual(t.cells[0], ['Block', '#', 'Topic', 'Say']);
  assert.deepEqual(t.align, ['', 'center', '', 'right']);
  assert.equal(
    t.cells[1][3],
    '"Hi everyone, welcome!"\nOver the next two days…',
  );
  assert.equal(t.cells[2][2], 'Opening | Topics');
});

test('written back, a table reads the same', () => {
  const t = readTable(RUN_SHEET);
  const again = readTable(writeTable(t));
  assert.deepEqual(again, t);
  assert.match(
    writeTable(t),
    /^\| Block \| # \| Topic \| Say \|\n\| --- \| :---: \| --- \| ---: \|/,
  );
  assert.match(writeTable(t), /Opening \\\| Topics/);
});

test('short rows are filled out; words without a table are tab-separated lines', () => {
  const t = readTable('| a | b | c |\n|---|---|---|\n| 1 |');
  assert.deepEqual(t.cells[1], ['1', '', '']);
  assert.deepEqual(readTable('Name\tRole\nAda\tEngineer').cells, [
    ['Name', 'Role'],
    ['Ada', 'Engineer'],
  ]);
  assert.deepEqual(readTable(''), blankTable());
  assert.deepEqual(
    readTable('Notes\n\n| x | y |\n| - | - |\n| 1 | 2 |').cells,
    [
      ['x', 'y'],
      ['1', '2'],
    ],
  );
});

test('a layout has a width for every column and a height for every row', () => {
  const t = readTable(RUN_SHEET);
  const L = layoutOf({ cols: [100, 60] }, t);
  assert.deepEqual(L.cols, [100, 60, 80, 80]);
  assert.deepEqual(L.rowH, [0, 0, 0]);
  assert.equal(L.head, true);
  assert.equal(layoutOf({ head: false }, t).head, false);
  assert.deepEqual(layoutOf({}, blankTable(2, 2)).cols, [180, 180]);
  assert.deepEqual(
    layoutFields({ ...L, fills: { '0:1': 'teal', '1:1': 'lime', x: 'red' } })
      .fills,
    { '0:1': 'teal' },
  );
  assert.equal(layoutFields(L).rowH, null);
});

test('rows and columns go in, out and move with their colours', () => {
  let t = readTable('| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |');
  let L = layoutOf(
    { cols: [100, 200], fills: { '0:0': 'blue', '1:1': 'red', '2:1': 'red' } },
    t,
  );
  let out = insertRow(t, L, 2);
  assert.deepEqual(
    out.t.cells.map((r) => r.join()),
    ['a,b', '1,2', ',', '3,4'],
  );
  assert.deepEqual(out.L.fills, {
    '0:0': 'blue',
    '1:1': 'red',
    '2:1': 'red',
    '3:1': 'red',
  });
  assert.equal(out.L.rowH.length, 4);
  out = insertCol(t, L, 1);
  assert.deepEqual(out.t.cells[0], ['a', '', 'b']);
  assert.deepEqual(out.L.cols, [100, 100, 200]);
  assert.equal(out.L.fills['0:1'], 'blue');
  assert.equal(out.L.fills['1:2'], 'red');
  out = removeCol(t, L, 0);
  assert.deepEqual(out.t.cells, [['b'], ['2'], ['4']]);
  assert.deepEqual(out.L.cols, [200]);
  assert.deepEqual(out.L.fills, { '1:0': 'red', '2:0': 'red' });
  out = removeRow(t, L, 1);
  assert.deepEqual(out.t.cells, [
    ['a', 'b'],
    ['3', '4'],
  ]);
  const one = blankTable(1, 1);
  assert.equal(removeRow(one, layoutOf({}, one), 0).t.cells.length, 1);
  assert.equal(removeCol(one, layoutOf({}, one), 0).t.cells[0].length, 1);
  out = moveRow(t, L, 2, 1);
  assert.deepEqual(out.t.cells[1], ['3', '4']);
  out = moveCol(t, L, 0, 1);
  assert.deepEqual(out.t.cells[0], ['b', 'a']);
  assert.deepEqual(out.L.cols, [200, 100]);
  assert.equal(out.L.fills['0:1'], 'blue');
});

test('sorting keeps the header row and puts empty cells last', () => {
  const t = readTable(
    '| Item | Cost |\n|---|---|\n| Hotel | $1,200 |\n| | 5 |\n| Food | 90 |\n| Flights | 650 |',
  );
  const L = layoutOf({}, t);
  assert.deepEqual(
    sortRows(t, L, 1).t.cells.map((r) => r[1]),
    ['Cost', '5', '90', '650', '$1,200'],
  );
  assert.deepEqual(
    sortRows(t, L, 0, true).t.cells.map((r) => r[0]),
    ['Item', 'Hotel', 'Food', 'Flights', ''],
  );
});

test('cells and colours are set one at a time', () => {
  const t = setCell(blankTable(2, 2), 1, 1, 'hi');
  assert.equal(t.cells[1][1], 'hi');
  const L = setFill(
    layoutOf({}, t),
    [
      [0, 0],
      [0, 1],
    ],
    'teal',
  );
  assert.deepEqual(L.fills, { '0:0': 'teal', '0:1': 'teal' });
  assert.deepEqual(setFill(L, [[0, 0]], null).fills, { '0:1': 'teal' });
  assert.deepEqual(setFill(L, [[1, 1]], 'beige').fills, L.fills);
});

test('a spreadsheet pasted in grows the table to hold it', () => {
  const grid = readGrid(
    'Name\tNotes\nAda\t"Two\nlines"\nGrace\t"Said ""hi"""\n',
  );
  assert.deepEqual(grid, [
    ['Name', 'Notes'],
    ['Ada', 'Two\nlines'],
    ['Grace', 'Said "hi"'],
  ]);
  assert.equal(readGrid('just words'), null);
  assert.deepEqual(readGrid('| a | b |\n|---|---|\n| 1 | 2 |'), [
    ['a', 'b'],
    ['1', '2'],
  ]);
  const t = blankTable(2, 2);
  const out = pasteGrid(t, layoutOf({}, t), 1, 1, grid, 120);
  assert.equal(out.t.cells.length, 4);
  assert.equal(out.t.cells[0].length, 3);
  assert.deepEqual(out.t.cells[2], ['', 'Ada', 'Two\nlines']);
  assert.deepEqual(out.L.cols, [180, 180, 120]);
});

test('copied out as CSV and as tab-separated lines', () => {
  const t = readTable('| a | b |\n|---|---|\n| 1, 2 | say "hi"<br>again |');
  assert.equal(tableCsv(t), 'a,b\n"1, 2","say ""hi""\nagain"\n');
  assert.equal(tableTsv(t), 'a\tb\n1, 2\t"say ""hi""\nagain"');
  assert.deepEqual(readGrid(tableTsv(t)), t.cells);
  assert.equal(tableSize(t), '1 row · 2 columns');
});

test('a cell’s bold and italic words, and where a caret lands in its text', () => {
  const runs = cellRuns('Say **this** and *that* `x`');
  assert.deepEqual(
    runs.map((r) => [r.text, !!r.b, !!r.i, !!r.code]),
    [
      ['Say ', false, false, false],
      ['this', true, false, false],
      [' and ', false, false, false],
      ['that', false, true, false],
      [' ', false, false, false],
      ['x', false, false, true],
    ],
  );
  assert.equal(rawOffset('Say **this**', 6), 8);
  assert.equal(rawOffset('Say **this**', 99), 12);
  assert.deepEqual(
    cellRuns('snake_case_name').map((r) => r.text),
    ['snake_case_name'],
  );
});

test('a table made whole has columns as wide as their words', () => {
  const t = readTable(
    '| # | Say |\n| --- | --- |\n| 1 | ' +
      'word '.repeat(120) +
      '|\n| 2 | **Bold** |',
  );
  const [n, say] = fitCols(t);
  assert.equal(n, 64);
  assert.equal(say, 360);
  assert.equal(
    fitCols(readTable('| Name |\n| --- |\n| Ada Lovelace |'))[0],
    Math.round(12 * 7.2 + 24),
  );
});

test('a table is a document marked as one', () => {
  assert.equal(isTableDoc({ type: 'doc', table: true }), true);
  assert.equal(isTableDoc({ type: 'doc' }), false);
});

test('undo takes back the cells it changed, around what someone typed since', () => {
  const T = (rows) => writeTable({ cells: rows, align: rows[0].map(() => '') });
  const before = T([
    ['City', 'Pop'],
    ['', '2'],
    ['3', '4'],
  ]);
  const mine = T([
    ['City', 'Pop'],
    ['Paris', '2'],
    ['3', '4'],
  ]);
  assert.equal(
    undoCells(
      mine,
      before,
      T([
        ['City', 'Pop'],
        ['Paris', '2'],
        ['3', '42'],
      ]),
    ),
    T([
      ['City', 'Pop'],
      ['', '2'],
      ['3', '42'],
    ]),
  );
  assert.equal(
    undoCells(
      before,
      mine,
      T([
        ['City', 'Pop'],
        ['', '2'],
        ['3', '42'],
      ]),
    ),
    T([
      ['City', 'Pop'],
      ['Paris', '2'],
      ['3', '42'],
    ]),
  );
  assert.equal(
    undoCells(
      mine,
      before,
      T([
        ['City', 'Pop'],
        ['London', '2'],
        ['3', '4'],
      ]),
    ),
    null,
  );
  assert.equal(
    undoCells(
      mine,
      before,
      T([
        ['City', 'Pop'],
        ['Paris', '2'],
        ['3', '4'],
        ['5', '6'],
      ]),
    ),
    null,
  );
});

test('a table sized from its corner keeps its columns’ shares, none too narrow', () => {
  assert.deepEqual(scaleCols([180, 180, 180], 900), [300, 300, 300]);
  assert.deepEqual(scaleCols([100, 200, 300], 300), [50, 100, 150]);
  assert.deepEqual(scaleCols([48, 600], 160), [MIN_COL, 160 - MIN_COL]);
});

test('the cell being typed in is followed as someone changes the table around it', () => {
  const T = (rows) => ({ cells: rows, align: [] });
  const was = T([
    ['H1', 'H2'],
    ['a', '1'],
    ['b', '2'],
    ['c', '3'],
  ]);
  assert.deepEqual(
    followCell(
      was,
      T([
        ['H1', 'H2'],
        ['x', '9'],
        ['a', '1'],
        ['b', '2'],
        ['c', '3'],
      ]),
      2,
      1,
    ),
    { r: 3, c: 1 },
  );
  assert.deepEqual(
    followCell(
      was,
      T([
        ['H1', 'H2'],
        ['c', '3'],
        ['b', '2'],
        ['a', '1'],
      ]),
      1,
      1,
    ),
    { r: 3, c: 1 },
  );
  assert.deepEqual(
    followCell(
      was,
      T([
        ['H1', 'H2'],
        ['a', '1'],
        ['b', '22'],
        ['c', '3'],
      ]),
      2,
      1,
    ),
    { r: 2, c: 1 },
  );
  assert.deepEqual(
    followCell(
      was,
      T([
        ['H1', 'H2'],
        ['a', '1'],
        ['bb', '2'],
        ['c', '3'],
      ]),
      2,
      1,
    ),
    { r: 2, c: 1 },
  );
  assert.deepEqual(
    followCell(
      was,
      T([
        ['N', 'H1', 'H2'],
        ['', 'a', '1'],
        ['', 'b', '2'],
        ['', 'c', '3'],
      ]),
      2,
      1,
    ),
    { r: 2, c: 2 },
  );
  assert.equal(
    followCell(
      was,
      T([
        ['H1', 'H2'],
        ['a', '1'],
        ['c', '3'],
      ]),
      2,
      1,
    ),
    null,
  );
  assert.deepEqual(
    followCell(
      was,
      T([
        ['H1', 'H2'],
        ['a', '1'],
        ['b', '2'],
        ['c', '3'],
        ['', ''],
      ]),
      4,
      0,
    ),
    { r: 4, c: 0 },
  );
});

test('a table written anew by the chat or an agent fits what it’s become', () => {
  const c = {
    table: true,
    text: '| A | B |\n| --- | --- |\n| 1 | 2 |',
    cols: [100, 300],
    fills: { '1:1': 'teal' },
  };
  assert.deepEqual(
    rewrittenTable(c, '| A | B |\n| --- | --- |\n| 1 | 3 |').fields,
    {
      cols: [100, 300],
      rowH: null,
      fills: { '1:1': 'teal' },
      head: true,
      h: null,
      w: 400,
    },
  );
  const wider = rewrittenTable(
    c,
    'Here it is:\n\n| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |',
  );
  assert.equal(wider.text, '| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |');
  assert.equal(wider.fields.cols.length, 3);
  assert.deepEqual(wider.fields.fills, {});
  assert.equal(
    wider.fields.w,
    wider.fields.cols.reduce((a, b) => a + b, 0),
  );
});
