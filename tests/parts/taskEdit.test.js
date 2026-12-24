import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTaskChanges,
  laneOf,
  lanes,
  newTaskId,
  patchTask,
  readPlan,
  taskDrop,
  undoChanges,
  writePlan,
} from '../../src/backend/plans.js';
import {
  TASKS_EDIT_SCHEMA,
  editPlan,
  planEditPrompt,
  resolvePlanEdit,
  validPlanEdit,
} from '../../server/planEdit.js';

const TODAY = '2026-10-16';
const LIST = readPlan(
  JSON.stringify({
    title: 'Partnerships',
    groups: ['Money to confirm'],
    tasks: [
      {
        id: 'northwind-brief',
        title: 'Reply to the Northwind brief',
        partner: 'Northwind',
        due: '2026-10-14',
        source: 'doc-1',
      },
      {
        id: 'lumen-invoice',
        title: 'Send the Lumen invoice',
        partner: 'Lumen',
        due: '2026-10-16',
        amount: '$1,800',
      },
      {
        id: 'orbit-numbers',
        title: 'Recap numbers from Orbit',
        partner: 'Orbit',
        due: '2026-10-18',
        status: 'waiting',
      },
      {
        id: 'juniper-rate',
        title: 'Confirm the Juniper rate',
        partner: 'Juniper',
        group: 'Money to confirm',
      },
      {
        id: 'northwind-thread',
        title: 'Post the Northwind thread',
        partner: 'Northwind',
        due: '2026-10-12',
        status: 'done',
      },
    ],
  }),
  'tasks',
);
const byId = (plan, id) => plan.tasks.find((t) => t.id === id);
const lane = (key, by = 'due') =>
  lanes(LIST, TODAY, by, true).find((g) => g.key === key) || { key };

test('the full view keeps the lanes a task can go to, even empty', () => {
  assert.deepEqual(
    lanes(LIST, TODAY, 'due', true).map((g) => `${g.key} ${g.tasks.length}`),
    [
      'overdue 1',
      'today 1',
      'week 0',
      'group:Money to confirm 1',
      'waiting 1',
      'done 1',
    ],
  );
  assert.deepEqual(
    lanes(LIST, TODAY).map((g) => g.key),
    ['overdue', 'today', 'group:Money to confirm', 'waiting', 'done'],
  );
  assert.equal(
    lanes({ tasks: [] }, '2026-10-18', 'due', true).some(
      (g) => g.key === 'week',
    ),
    false,
  );
});

test('a task dropped in a lane gets what that lane means', () => {
  const brief = byId(LIST, 'northwind-brief');
  assert.equal(taskDrop(brief, lane('overdue'), TODAY), null);
  assert.equal(
    taskDrop(byId(LIST, 'lumen-invoice'), lane('today'), TODAY),
    null,
  );
  assert.deepEqual(taskDrop(brief, lane('today'), TODAY), { due: TODAY });
  assert.deepEqual(taskDrop(brief, lane('week'), TODAY), { due: '2026-10-18' });
  assert.deepEqual(
    taskDrop(brief, { key: 'month', label: 'This month' }, TODAY),
    { due: '2026-10' },
  );
  assert.deepEqual(taskDrop(brief, { key: 'later', label: 'Later' }, TODAY), {
    due: '2026-11',
  });
  assert.deepEqual(
    taskDrop(brief, { key: 'later', label: 'Later' }, '2026-12-03'),
    { due: '2027-01' },
  );
  assert.deepEqual(taskDrop(brief, lane('done'), TODAY), { status: 'done' });
  assert.deepEqual(taskDrop(brief, lane('waiting'), TODAY), {
    status: 'waiting',
  });
  assert.deepEqual(taskDrop(brief, lane('group:Money to confirm'), TODAY), {
    due: undefined,
    group: 'Money to confirm',
  });
  assert.deepEqual(taskDrop(byId(LIST, 'orbit-numbers'), lane('week'), TODAY), {
    status: 'todo',
  });
  assert.deepEqual(
    taskDrop(byId(LIST, 'northwind-thread'), lane('today'), TODAY),
    { status: 'todo', due: TODAY },
  );
  const byP = lanes(LIST, TODAY, 'partner');
  assert.deepEqual(
    taskDrop(
      brief,
      byP.find((g) => g.key === 'p:lumen'),
      TODAY,
      'partner',
    ),
    { partner: 'Lumen' },
  );
  assert.equal(
    taskDrop(
      brief,
      byP.find((g) => g.key === 'p:northwind'),
      TODAY,
      'partner',
    ),
    null,
  );
  assert.deepEqual(
    taskDrop(
      brief,
      { key: 'p:~', label: 'No partner', partner: null },
      TODAY,
      'partner',
    ),
    { partner: undefined },
  );
  for (const key of [
    'today',
    'week',
    'group:Money to confirm',
    'waiting',
    'done',
  ]) {
    const p = taskDrop(brief, lane(key), TODAY);
    assert.equal(
      laneOf(
        byId(patchTask('northwind-brief', p)(LIST), 'northwind-brief'),
        TODAY,
      ),
      key,
    );
  }
});

test('a field edited is read as the list reads it, and a task never loses its title', () => {
  const p = patchTask('lumen-invoice', {
    due: undefined,
    notes: '  Net 15.  ',
    status: 'nope',
    group: '',
  })(LIST);
  const t = byId(p, 'lumen-invoice');
  assert.equal('due' in t, false);
  assert.equal(t.notes, 'Net 15.');
  assert.equal(t.status, 'todo');
  assert.equal('group' in t, false);
  assert.equal(t.amount, '$1,800');
  assert.equal(
    byId(patchTask('lumen-invoice', { title: '  ' })(LIST), 'lumen-invoice')
      .title,
    'Send the Lumen invoice',
  );
  assert.equal(
    byId(patchTask('lumen-invoice', { due: '2026-11' })(LIST), 'lumen-invoice')
      .due,
    '2026-11',
  );
  assert.equal(byId(p, 'orbit-numbers'), byId(LIST, 'orbit-numbers'));
});

test('a new task gets a short id of its own', () => {
  assert.equal(
    newTaskId(LIST.tasks, 'Ask Orbit for the recap numbers!'),
    'ask-orbit-for-the-recap-numbers',
  );
  assert.equal(
    newTaskId(LIST.tasks, 'Send the Lumen invoice'),
    'send-the-lumen-invoice',
  );
  assert.equal(
    newTaskId(
      [...LIST.tasks, { id: 'send-the-lumen-invoice' }],
      'Send the Lumen invoice',
    ),
    'send-the-lumen-invoice-2',
  );
  assert.equal(newTaskId(LIST.tasks, '…'), 'task');
});

test('task changes are made in order, and undone exactly', () => {
  const changes = [
    {
      op: 'update',
      id: 'lumen-invoice',
      task: {
        title: 'Send the Lumen invoice',
        partner: 'Lumen',
        due: '2026-10-16',
        status: 'done',
      },
    },
    {
      op: 'add',
      id: 'orbit-call',
      task: {
        title: 'Book the Orbit recap call',
        partner: 'Orbit',
        due: '2026-10-21',
        status: 'todo',
      },
    },
    {
      op: 'add',
      id: 'northwind-brief',
      task: { title: 'Northwind second video', status: 'todo' },
    },
    { op: 'remove', id: 'juniper-rate' },
    { op: 'remove', id: 'nope' },
    { op: 'update', id: 'nope', task: { title: 'x', status: 'todo' } },
    {
      op: 'update',
      id: 'orbit-numbers',
      task: {
        title: 'Recap numbers from Orbit',
        partner: 'Orbit',
        due: '2026-10-18',
        status: 'waiting',
      },
    },
    { op: 'add', id: 'blank', task: { title: ' ', status: 'todo' } },
  ];
  const { plan, applied } = applyTaskChanges(LIST, changes);
  assert.deepEqual(
    applied.map((c) => `${c.op} ${c.id}`),
    [
      'update lumen-invoice',
      'add orbit-call',
      'add northwind-second-video',
      'remove juniper-rate',
    ],
  );
  assert.equal(byId(plan, 'lumen-invoice').status, 'done');
  assert.equal(byId(plan, 'lumen-invoice').amount, '$1,800');
  const kept = applyTaskChanges(LIST, [
    {
      op: 'update',
      id: 'northwind-brief',
      task: { title: 'Reply to the brief', status: 'todo' },
    },
  ]).plan;
  assert.equal(byId(kept, 'northwind-brief').source, 'doc-1');
  assert.equal(applied[0].task.status, 'done');
  const back = applyTaskChanges(plan, undoChanges(applied)).plan;
  assert.deepEqual(back, LIST);
  assert.equal(writePlan(back), writePlan(LIST));
});

test('a task list request is checked, and Claude reads the list as tasks', () => {
  const ok = {
    kind: 'tasks',
    text: writePlan(LIST),
    instruction: 'Tick the Lumen invoice',
    today: TODAY,
    zone: 'Asia/Singapore',
  };
  assert.equal(validPlanEdit(ok), true);
  assert.equal(validPlanEdit({ ...ok, kind: 'list' }), false);
  const { system, content } = planEditPrompt({
    kind: 'tasks',
    plan: LIST,
    instruction: ok.instruction,
    today: TODAY,
    zone: ok.zone,
  });
  assert.match(
    content,
    /^Today is Friday, 2026-10-16, in their time zone \(Asia\/Singapore\)\./,
  );
  assert.match(
    content,
    /<tasks>\n\{"title": "Partnerships", "groups": \["Money to confirm"\], "tasks": \[\n\{"id":"northwind-brief"/,
  );
  assert.match(content, /<\/tasks>\n\nTheir request: Tick the Lumen invoice$/);
  assert.match(system, /task list/);
  assert.match(system, /todo; waiting/);
  assert.doesNotMatch(system, /calendar/);
  assert.deepEqual(
    Object.keys(
      TASKS_EDIT_SCHEMA.properties.changes.items.properties.task.properties,
    ),
    ['title', 'partner', 'due', 'status', 'group', 'notes', 'source'],
  );
  assert.deepEqual(
    TASKS_EDIT_SCHEMA.properties.changes.items.properties.task.properties.status
      .enum,
    ['todo', 'waiting', 'done'],
  );
});

test("Claude's answer is kept to changes the list can take", async () => {
  const raw = {
    changes: [
      {
        op: 'update',
        id: 'lumen-invoice',
        task: {
          title: 'Send the Lumen invoice',
          partner: 'Lumen',
          due: '2026-10-16',
          status: 'done',
        },
      },
      {
        op: 'add',
        id: 'orbit-call',
        task: {
          title: 'Book the Orbit recap call',
          partner: 'Orbit',
          due: '2026-10-21',
          status: 'todo',
        },
      },
      { op: 'add', id: 'evt', event: { title: 'Launch', type: 'launch' } },
      { op: 'remove', id: 'gone' },
    ],
    summary: 'ticked the Lumen invoice and added the Orbit call.',
  };
  const out = resolvePlanEdit(raw, LIST, 'tasks');
  assert.deepEqual(
    out.changes.map((c) => [c.op, c.id]),
    [
      ['update', 'lumen-invoice'],
      ['add', 'orbit-call'],
    ],
  );
  assert.equal(out.changes[0].task.amount, '$1,800');
  assert.equal('before' in out.changes[0], false);
  assert.equal(
    out.summary,
    'ticked the Lumen invoice and added the Orbit call',
  );
  let asked;
  const got = await editPlan(
    {
      kind: 'tasks',
      text: writePlan(LIST),
      instruction: 'Add the Orbit call',
      today: TODAY,
    },
    async (system, content, schema) => {
      asked = { system, content, schema };
      return {
        changes: [raw.changes[1]],
        summary: 'added the Orbit recap call',
      };
    },
  );
  assert.equal(asked.schema, TASKS_EDIT_SCHEMA);
  assert.match(asked.content, /<tasks>/);
  assert.deepEqual(got, {
    changes: [
      {
        op: 'add',
        id: 'orbit-call',
        task: { id: 'orbit-call', ...raw.changes[1].task },
      },
    ],
    summary: 'added the Orbit recap call',
  });
  const made = applyTaskChanges(LIST, got.changes);
  assert.deepEqual(
    applyTaskChanges(made.plan, undoChanges(made.applied)).plan,
    LIST,
  );
  await assert.rejects(
    editPlan(
      {
        kind: 'tasks',
        text: '{"title": "x"}',
        instruction: 'Add one',
        today: TODAY,
      },
      async () => ({}),
    ),
    (e) => e.safe && /task list needs a list of tasks/.test(e.message),
  );
});
