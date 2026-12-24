import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KANBAN_COLUMNS,
  KANBAN_MIME,
  PLAN_FORMATS,
  addCard,
  addColumn,
  applyCardChanges,
  cardLate,
  cardPlace,
  cardsIn,
  emptyBoard,
  emptyPlan,
  markDone,
  moveCard,
  patchCard,
  planKind,
  planName,
  planProblem,
  planSummary,
  readPlan,
  removeColumn,
  renameColumn,
  shiftColumn,
  undoChanges,
  writePlan,
} from '../../src/backend/plans.js';
import {
  KANBAN_EDIT_SCHEMA,
  editPlan,
  planEditPrompt,
  resolvePlanEdit,
  validPlanEdit,
} from '../../server/planEdit.js';
import {
  CODE_FORMATS,
  CONTEXT_FORMATS,
  FORMAT_LABEL,
  referencePrompt,
} from '../../server/models.js';
import { KANBAN_SYSTEM, extractFile, systemFor } from '../../server/code.js';

const TODAY = '2026-10-19';
const BOARD = readPlan(
  JSON.stringify({
    title: 'Launch',
    columns: [
      { id: 'todo', name: 'To do' },
      { id: 'doing', name: 'In progress' },
      { id: 'done', name: 'Done', done: true },
    ],
    cards: [
      {
        id: 'brief',
        title: 'Write the Northwind brief',
        column: 'todo',
        partner: 'Northwind',
        due: '2026-10-17',
      },
      { id: 'logo', title: 'Lumen logo', column: 'doing', partner: 'Lumen' },
      {
        id: 'cut',
        title: 'Orbit first cut',
        column: 'doing',
        partner: 'Orbit',
        due: '2026-10-24',
      },
      {
        id: 'recap',
        title: 'Send the recap',
        column: 'done',
        due: '2026-10-10',
      },
    ],
  }),
  'kanban',
);
const where = (p) =>
  p.columns
    .map(
      (c) =>
        `${c.id}: ${cardsIn(p, c.id)
          .map((x) => x.id)
          .join(' ')}`,
    )
    .join(' | ');

test('a board is its own Code format, a JSON file of its own type', () => {
  assert.ok(PLAN_FORMATS.includes('kanban'));
  assert.ok(CODE_FORMATS.includes('kanban'));
  assert.ok(CONTEXT_FORMATS.includes('kanban'));
  assert.equal(FORMAT_LABEL.kanban, 'Kanban board');
  assert.equal(planKind(KANBAN_MIME), 'kanban');
  assert.match(referencePrompt('code', 'kanban'), /Kanban board/);
  assert.equal(systemFor('kanban'), KANBAN_SYSTEM);
  assert.match(KANBAN_SYSTEM, /write your reply once/);
});

test('a new board has To do, In progress and Done, and no cards', () => {
  const b = readPlan(emptyBoard(), 'kanban');
  assert.deepEqual(b, { title: 'Board', columns: KANBAN_COLUMNS, cards: [] });
  assert.equal(planName(emptyBoard('Sprint'), 'kanban'), 'Sprint');
  assert.equal(planProblem(emptyBoard(), 'kanban'), null);
  assert.equal(planSummary(b, 'kanban', TODAY), '0 cards');
});

test('the toolbar’s + starts an empty task list, calendar or board, each read back as it is', () => {
  assert.deepEqual(readPlan(emptyPlan('tasks'), 'tasks'), {
    title: 'Tasks',
    tasks: [],
  });
  assert.deepEqual(readPlan(emptyPlan('calendar'), 'calendar'), {
    title: 'Calendar',
    events: [],
  });
  assert.equal(emptyPlan('kanban'), emptyBoard());
  for (const kind of PLAN_FORMATS)
    assert.equal(planProblem(emptyPlan(kind), kind), null);
  assert.equal(planName(emptyPlan('tasks'), 'tasks'), 'Tasks');
});

test('a board is read whatever was slightly wrong: columns named by its cards, ids made, Done marked', () => {
  const b = readPlan(
    JSON.stringify([
      { title: 'Script', column: 'Scripting' },
      { name: 'Film it', status: 'Filming' },
      'Idea',
      { title: 'Cut', list: 'Published' },
      { title: '' },
    ]),
    'kanban',
  );
  assert.deepEqual(
    b.columns.map((c) => [c.id, c.name, !!c.done]),
    [
      ['scripting', 'Scripting', false],
      ['filming', 'Filming', false],
      ['published', 'Published', true],
    ],
  );
  assert.deepEqual(
    b.cards.map((c) => [c.id, c.title, c.column]),
    [
      ['c1', 'Script', 'scripting'],
      ['c2', 'Film it', 'filming'],
      ['c3', 'Idea', 'scripting'],
      ['c4', 'Cut', 'published'],
    ],
  );
  const c = readPlan(
    JSON.stringify({
      columns: ['Backlog', 'Doing', 'Done'],
      cards: [
        { title: 'A', column: 'doing' },
        { title: 'B', column: 'review' },
      ],
    }),
    'kanban',
  );
  assert.deepEqual(
    c.columns.map((x) => x.id),
    ['backlog', 'doing', 'done', 'review'],
  );
  assert.deepEqual(
    c.cards.map((x) => x.column),
    ['doing', 'review'],
  );
  const d = readPlan(
    JSON.stringify({
      columns: [
        { name: 'A', done: true },
        { name: 'B', done: true },
      ],
      cards: [],
    }),
    'kanban',
  );
  assert.deepEqual(
    d.columns.map((x) => !!x.done),
    [true, false],
  );
  assert.match(
    planProblem('{"title":"x"}', 'kanban'),
    /board needs a list of cards/,
  );
  assert.match(planProblem('{', 'kanban'), /board isn’t valid JSON/);
  assert.deepEqual(readPlan(writePlan(BOARD), 'kanban'), BOARD);
});

test('what a board holds, as of today: overdue unless it’s done', () => {
  assert.equal(cardLate(BOARD, BOARD.cards[0], TODAY), true);
  assert.equal(cardLate(BOARD, BOARD.cards[3], TODAY), false);
  assert.equal(
    planSummary(BOARD, 'kanban', TODAY),
    '4 cards · 1 overdue · 1 done',
  );
});

test('a card moves to another column, or another place in its own', () => {
  assert.equal(
    where(moveCard('logo', 'done')(BOARD)),
    'todo: brief | doing: cut | done: recap logo',
  );
  assert.equal(
    where(moveCard('cut', 'doing', 'logo')(BOARD)),
    'todo: brief | doing: cut logo | done: recap',
  );
  const p = moveCard('brief', 'done', 'recap')(BOARD);
  assert.equal(where(p), 'todo:  | doing: logo cut | done: brief recap');
  assert.equal(
    where(moveCard('recap', 'todo')(p)),
    'todo: recap | doing: logo cut | done: brief',
  );
  assert.deepEqual(cardPlace(BOARD, 'logo'), {
    column: 'doing',
    before: 'cut',
  });
  assert.deepEqual(cardPlace(BOARD, 'cut'), { column: 'doing', before: null });
  assert.equal(moveCard('nope', 'done')(BOARD), BOARD);
  assert.equal(moveCard('logo', 'nope')(BOARD), BOARD);
});

test('cards are added, changed and kept in a column the board has', () => {
  const p = addCard('call', 'todo', 'Book the Orbit call', {
    partner: 'Orbit',
  })(BOARD);
  assert.equal(where(p), 'todo: brief call | doing: logo cut | done: recap');
  assert.equal(p.cards.find((c) => c.id === 'call').partner, 'Orbit');
  assert.equal(addCard('logo', 'todo', 'Again')(BOARD), BOARD);
  assert.equal(addCard('x', 'nope', 'Again')(BOARD), BOARD);
  const q = patchCard('logo', {
    title: 'Lumen logo, final',
    due: '2026-10-21',
    partner: undefined,
  })(BOARD);
  assert.deepEqual(
    q.cards.find((c) => c.id === 'logo'),
    {
      id: 'logo',
      title: 'Lumen logo, final',
      column: 'doing',
      due: '2026-10-21',
    },
  );
  assert.deepEqual(patchCard('logo', { title: ' ' })(BOARD), BOARD);
  assert.deepEqual(patchCard('logo', { column: 'nope' })(BOARD), BOARD);
});

test('columns are added, renamed, moved, marked and deleted with their cards, and brought back', () => {
  let p = addColumn('review', 'Review', 2)(BOARD);
  assert.deepEqual(
    p.columns.map((c) => c.id),
    ['todo', 'doing', 'review', 'done'],
  );
  p = renameColumn('review', 'In review')(p);
  assert.equal(p.columns[2].name, 'In review');
  p = shiftColumn('review', -1)(p);
  assert.deepEqual(
    p.columns.map((c) => c.id),
    ['todo', 'review', 'doing', 'done'],
  );
  assert.equal(shiftColumn('todo', -1)(p), p);
  p = markDone('review', true)(p);
  assert.deepEqual(
    p.columns.map((c) => !!c.done),
    [false, true, false, false],
  );
  p = markDone('review', false)(p);
  assert.ok(!p.columns.some((c) => c.done));
  const r = removeColumn(BOARD, 'doing');
  const gone = r.fn(BOARD);
  assert.equal(where(gone), 'todo: brief | done: recap');
  assert.deepEqual(r.undo(gone), BOARD);
  assert.equal(
    removeColumn(
      readPlan(JSON.stringify({ columns: ['Only'], cards: [] }), 'kanban'),
      'only',
    ),
    null,
  );
});

test('changes to a board, the agent’s too, are made in order and undone exactly', () => {
  const { plan, applied } = applyCardChanges(BOARD, [
    {
      op: 'update',
      id: 'logo',
      card: { title: 'Lumen logo', column: 'Done', partner: 'Lumen' },
    },
    {
      op: 'add',
      id: 'qa',
      card: { title: 'QA the Orbit cut', column: 'Review', partner: 'Orbit' },
    },
    { op: 'remove', id: 'recap' },
  ]);
  assert.equal(
    where(plan),
    'todo: brief | doing: cut | done: logo | review: qa',
  );
  assert.deepEqual(applyCardChanges(plan, undoChanges(applied)).plan, BOARD);
  assert.equal(
    applyCardChanges(BOARD, [
      {
        op: 'update',
        id: 'logo',
        card: { title: 'Lumen logo', column: 'In progress', partner: 'Lumen' },
      },
    ]).applied.length,
    0,
  );
  const cols = applyCardChanges(BOARD, [
    {
      op: 'columns',
      columns: [
        { id: 'todo', name: 'Backlog' },
        { id: 'done', name: 'Shipped', done: true },
      ],
    },
    {
      op: 'update',
      id: 'cut',
      card: {
        title: 'Orbit first cut',
        column: 'done',
        partner: 'Orbit',
        due: '2026-10-24',
      },
    },
  ]);
  assert.deepEqual(
    cols.plan.columns.map((c) => c.name),
    ['Backlog', 'Shipped'],
  );
  assert.equal(where(cols.plan), 'todo: brief logo | done: recap cut');
  assert.deepEqual(
    applyCardChanges(cols.plan, undoChanges(cols.applied)).plan,
    BOARD,
  );
});

test('the agent reads the board and answers with cards and columns it can take', async () => {
  const body = {
    kind: 'kanban',
    text: writePlan(BOARD),
    instruction: 'The Lumen logo is done',
    today: TODAY,
    zone: 'Asia/Singapore',
  };
  assert.ok(validPlanEdit(body));
  const { system, content } = planEditPrompt({
    kind: 'kanban',
    plan: BOARD,
    instruction: body.instruction,
    today: TODAY,
  });
  assert.match(system, /Kanban board/);
  assert.match(content, /<board>/);
  assert.match(content, /"columns": \[/);
  assert.match(content, /"id":"logo"/);
  assert.ok(KANBAN_EDIT_SCHEMA.properties.columns);
  assert.deepEqual(
    KANBAN_EDIT_SCHEMA.properties.changes.items.properties.card.required,
    ['title', 'column'],
  );
  const out = resolvePlanEdit(
    {
      columns: [
        { id: 'todo', name: 'To do' },
        { id: 'doing', name: 'In progress' },
        { id: 'review', name: 'Review' },
        { id: 'done', name: 'Done', done: true },
      ],
      changes: [
        {
          op: 'update',
          id: 'logo',
          card: { title: 'Lumen logo', column: 'done', partner: 'Lumen' },
        },
        {
          op: 'update',
          id: 'gone',
          card: { title: 'Nothing', column: 'done' },
        },
        {
          op: 'add',
          id: 'brief',
          card: { title: 'Book the Lumen call', column: 'todo' },
        },
      ],
      summary: 'moved the Lumen logo to Done and added a review column.',
    },
    BOARD,
    'kanban',
  );
  assert.equal(
    out.summary,
    'moved the Lumen logo to Done and added a review column',
  );
  assert.deepEqual(
    out.changes.map((c) => [c.op, c.id]),
    [
      ['columns', undefined],
      ['update', 'logo'],
      ['add', 'book-the-lumen-call'],
    ],
  );
  const made = applyCardChanges(BOARD, out.changes).plan;
  assert.equal(
    where(made),
    'todo: brief book-the-lumen-call | doing: cut | review:  | done: recap logo',
  );
  const got = await editPlan(body, async (sys, text, schema, name) => {
    assert.equal(schema, KANBAN_EDIT_SCHEMA);
    assert.equal(name, 'board');
    return {
      changes: [
        {
          op: 'update',
          id: 'logo',
          card: { title: 'Lumen logo', column: 'done', partner: 'Lumen' },
        },
      ],
      summary: 'moved the Lumen logo to Done',
    };
  });
  assert.equal(got.changes.length, 1);
});

test('the agent sorts a column by taking its cards out and adding them again in order, undone exactly', () => {
  const { system } = planEditPrompt({
    kind: 'kanban',
    plan: BOARD,
    instruction: 'Sort To do by due date',
    today: TODAY,
  });
  assert.match(system, /another order/);
  const brief = BOARD.cards.find((c) => c.id === 'brief');
  const out = resolvePlanEdit(
    {
      changes: [
        { op: 'remove', id: 'brief' },
        { op: 'add', id: 'brief', card: { ...brief, id: undefined } },
      ],
      summary: 'put the overdue card first',
    },
    BOARD,
    'kanban',
  );
  const { plan, applied } = applyCardChanges(BOARD, out.changes);
  assert.equal(where(plan), 'todo: brief | doing: logo cut | done: recap');
  const c = readPlan(writePlan(BOARD), 'kanban');
  const two = addCard('second', 'todo', 'Second card')(c);
  const r = applyCardChanges(two, [
    { op: 'remove', id: 'brief' },
    { op: 'add', id: 'brief', card: { ...brief, id: undefined } },
  ]);
  assert.equal(
    where(r.plan),
    'todo: second brief | doing: logo cut | done: recap',
  );
  assert.deepEqual(
    r.plan.cards.find((x) => x.id === 'brief'),
    brief,
  );
  assert.deepEqual(applyCardChanges(r.plan, undoChanges(r.applied)).plan, two);
  void applied;
});

test('a run’s reply is read as a board', () => {
  const f = extractFile(
    'Here it is:\n{"title":"Pipeline","columns":[{"id":"lead","name":"Lead"},{"id":"paid","name":"Paid"}],"cards":[{"title":"Northwind","column":"lead"}]}',
    'kanban',
  );
  assert.equal(f.format, 'kanban');
  const b = readPlan(f.plan, 'kanban');
  assert.deepEqual(
    b.columns.map((c) => [c.id, !!c.done]),
    [
      ['lead', false],
      ['paid', true],
    ],
  );
  assert.equal(b.cards[0].column, 'lead');
  assert.equal(extractFile('no board here', 'kanban'), null);
});
