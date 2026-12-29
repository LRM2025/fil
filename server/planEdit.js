import { claude } from './anthropic.js';
import {
  AGENT_DOCS_MAX,
  AGENT_DOCS_ROOM,
  EVENT_TYPES,
  PLAN_FORMATS,
  TASK_STATUS,
  applyCardChanges,
  applyEventChanges,
  applyTaskChanges,
  dayOf,
  docsContext,
  readCard,
  readEvent,
  readPlan,
  readTask,
} from '../src/backend/plans.js';

/* A calendar's, a task list's or a Kanban board's agent (planView.jsx's
   bar at the foot of its full view's side): someone says what to add or
   fix ("move the launch to Monday", "add the review call Sunday 10:00
   ET", "tick the Northwind invoice", "the logo's done", "check the dates
   against the brief"), and Claude Opus 5.6 reads the calendar, list
   or board as it is, today's date and the documents feeding its node, and
   answers with the changes to make: events, tasks or cards added, changed
   or removed, each by its id (a board's columns too), and a line on what
   it did.
   The full view makes them as one change, saved as a new version, with
   Undo. A helper call, like Ask Claude on a document. */

export const INSTRUCTION_MAX = 2000;
// A calendar's or list's JSON as sent (a big one is a few hundred items).
const TEXT_MAX = 300_000;
// The documents, as the full view sends them (plans.js agentDocs).
const DOCS_MAX = AGENT_DOCS_MAX;
const DOCS_ROOM = AGENT_DOCS_ROOM;
// A request's whole body, JSON-escaped (server/studio.js).
export const PLAN_EDIT_BODY_MAX = 2 * (TEXT_MAX + DOCS_ROOM) + 16_000;
// Changes in one answer.
const CHANGES_MAX = 200;

const unsafe = (message) => Object.assign(new Error(message), { safe: true });
const clean = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Whether a request's body is one this module takes: a calendar's or task
    list's kind and text, what should change, today's date (where they are,
    with their time zone when known) and the documents feeding it ({ id,
    name, text }). */
export function validPlanEdit(body) {
  const str = (v, max) => typeof v === 'string' && v.length <= max;
  return (
    PLAN_FORMATS.includes(body?.kind) &&
    // Slides change through a run of their Code node, not this agent.
    body.kind !== 'deck' &&
    str(body.text, TEXT_MAX) &&
    str(body.instruction, INSTRUCTION_MAX) &&
    !!body.instruction.trim() &&
    typeof body.today === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.today) &&
    !!dayOf(body.today) &&
    (body.zone == null || str(body.zone, 64)) &&
    (body.docs == null ||
      (Array.isArray(body.docs) &&
        body.docs.length <= DOCS_MAX &&
        body.docs.every(
          (d) =>
            d &&
            str(d.id, 80) &&
            str(d.name ?? '', 200) &&
            str(d.text ?? '', DOCS_ROOM),
        ) &&
        body.docs.reduce((n, d) => n + (d.text?.length || 0), 0) <= DOCS_ROOM))
  );
}

const CALENDAR_SYSTEM = `You keep someone's calendar in Fil, a canvas studio where they plan their work with partners and clients: the dated things they mustn't miss, such as deadlines, launches, publish dates, invoices, payments and meetings, shown as a month and an agenda, colour-coded by partner. They tell you what to add or fix, and you answer with the changes to make. Nothing else in the calendar changes.

An event has:
- id: a short unique slug, such as "northwind-launch".
- date: the day, as YYYY-MM-DD; or YYYY-MM for something in a month without a day yet; none for something with no date at all.
- end: the last day, inclusive, only when it spans days, such as a publish window.
- time: HH:MM on a 24-hour clock, only when one is given, in their time zone. A time given in another zone is converted to theirs when the day and zone make that clear, and the time as given goes in notes ("10:00 ET").
- title: what happens, in a few words, such as "Northwind launch page goes live".
- partner: the brand, client or project it's for, written exactly as the calendar already writes it; none when it's for everyone.
- type: one of ${EVENT_TYPES.join(', ')}. A deadline is anything due (a deliverable, a submission, a reply); publish is when something goes live; invoice is sending one; payment is money due in or out; other is any other event.
- notes: what to know, in a sentence or two, only when there's more to say.
- source: the node id of the document it was taken from.
- done: true once it has happened or been delivered.

How to change it:
- Do what they ask, and only that. Asked to fix or check something, change only what is wrong.
- Work out days from today's date and weekday: "Friday" is the coming Friday, "next week" the week after this one, and a date without a year is the one nearest today that fits the events around it.
- Keep every name, figure and word they or the documents give exactly. Invent no dates: something to add that has no date gets none, and the summary says so.
- Use the documents connected to the calendar when they ask you to check against them or take something from them. An event taken from one gets that document's node id as its source.
- Remove an event only when they ask for it to go, or it repeats another (keep the one with more detail).

Answer with:
changes: in order, each one of
- { op: "add", id: a new slug no event has, event: the new event }
- { op: "update", id: the event's id, event: the whole event as it should be afterwards, with every field it keeps written out, not only the ones that change }
- { op: "remove", id: the event's id }
summary: what you did, in under fifteen words, starting in lower case with no full stop, such as "moved the Northwind launch to Oct 18 and added its invoice". With nothing to change, no changes, and a summary that says why, such as "there's no Northwind event on Oct 20 to move".`;

const TASKS_SYSTEM = `You keep someone's task list in Fil, a canvas studio where they plan their work with partners and clients: what they have to do, who it's for and when it's due, shown in lanes (Overdue, Today, This week, This month, Later, the list's own groups, No date, Waiting on them, Done) or by partner, colour-coded by partner. They tell you what to add, tick or fix, and you answer with the changes to make. Nothing else in the list changes.

A task has:
- id: a short unique slug, such as "northwind-invoice".
- title: what to do, in a few words, such as "Send the Northwind invoice".
- partner: the brand, client or project it's for, written exactly as the list already writes it; none when it's for everyone.
- due: the day it's due, as YYYY-MM-DD; or YYYY-MM for some time in a month; none when it has no date.
- status: todo; waiting, when it's waiting on someone else to reply or act first; or done.
- group: for a task with no due date, the heading it's filed under (such as "Money to confirm"), written exactly as one of the list's groups when one fits; none otherwise.
- notes: what to know, in a sentence or two, only when there's more to say.
- source: the node id of the document it was taken from.

How to change it:
- Do what they ask, and only that. Asked to fix or check something, change only what is wrong.
- Work out days from today's date and weekday: "Friday" is the coming Friday, "next week" the week after this one (weeks run Monday to Sunday), and a date without a year is the one nearest today that fits the tasks around it. Moved to "today", a task is due today; to "this week" with no day named, the week's last day, Sunday; to "this month" or "next month", the month alone (YYYY-MM).
- A task they say is done, sent or paid is done; one they're waiting on someone for is waiting; one they take back up is todo.
- Keep every name, figure and word they or the documents give exactly. Invent no dates: something to add that has no date gets none, and the summary says so.
- Use the documents connected to the list when they ask you to check against them or take something from them. A task taken from one gets that document's node id as its source.
- Remove a task only when they ask for it to go, or it repeats another (keep the one with more detail).

Answer with:
changes: in order, each one of
- { op: "add", id: a new slug no task has, task: the new task }
- { op: "update", id: the task's id, task: the whole task as it should be afterwards, with every field it keeps written out, not only the ones that change }
- { op: "remove", id: the task's id }
summary: what you did, in under fifteen words, starting in lower case with no full stop, such as "ticked the Northwind invoice and added the recap numbers ask". With nothing to change, no changes, and a summary that says why, such as "there's no Northwind task to tick".`;

const KANBAN_SYSTEM = `You keep someone's Kanban board in Fil, a canvas studio where they plan their work with partners and clients: the work as cards in columns, left to right in the order work moves through them, colour-coded by partner. They tell you what to add, move or fix, and you answer with the changes to make. Nothing else on the board changes.

A column has an id, a name, and done: true on the one column finished work goes to.

A card has:
- id: a short unique slug, such as "northwind-logo".
- title: the work in a few words, such as "Northwind logo".
- column: the id of the column it's in.
- partner: the brand, client or project it's for, written exactly as the board already writes it; none when it's for everyone.
- due: the day it's due, as YYYY-MM-DD; or YYYY-MM for some time in a month; none when it has no date.
- notes: what to know, in a sentence or two, only when there's more to say.
- source: the node id of the document it was taken from.

How to change it:
- Do what they ask, and only that. Asked to fix or check something, change only what is wrong.
- A card they say is done, finished, shipped or sent goes to the done column; one they say is started or under way to the column for that stage. Moving a card is an update with its new column, and it goes to the end of that column. An added card goes at the end of its column.
- To put a column's cards in another order (sorted by due date, most pressing first, one to the top), remove each card that moves and add it again, with its own id and every field it has, in the order it's to be in: an added card goes after the column's others.
- Work out days from today's date and weekday: "Friday" is the coming Friday, "next week" the week after this one (weeks run Monday to Sunday), and a date without a year is the one nearest today that fits the cards around it.
- Keep every name, figure and word they or the documents give exactly. Invent no dates.
- Use the documents connected to the board when they ask you to check against them or take something from them. A card taken from one gets that document's node id as its source.
- Remove a card only when they ask for it to go, or it repeats another (keep the one with more detail).
- Change the columns only when they ask to add, rename, reorder or remove one, or to change which one finished work goes to.

Answer with:
columns: only when the columns change, every column afterwards, in order, each { id: its id, or a new slug for a new one; name; done: true on the one finished work goes to, false on the others }. The cards of a column that goes move to the first column, unless the changes move them.
changes: in order, each one of
- { op: "add", id: a new slug no card has, card: the new card }
- { op: "update", id: the card's id, card: the whole card as it should be afterwards, with every field it keeps written out, not only the ones that change }
- { op: "remove", id: the card's id }
summary: what you did, in under fifteen words, starting in lower case with no full stop, such as "moved the Northwind logo to Done and added the recap call". With nothing to change, no changes, and a summary that says why, such as "there's no Northwind card to move".`;

const EVENT_SCHEMA = {
  type: 'object',
  properties: {
    date: { type: 'string' },
    end: { type: 'string' },
    time: { type: 'string' },
    title: { type: 'string' },
    partner: { type: 'string' },
    type: { type: 'string', enum: EVENT_TYPES },
    notes: { type: 'string' },
    source: { type: 'string' },
    done: { type: 'boolean' },
  },
  required: ['title', 'type'],
  additionalProperties: false,
};
const TASK_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    partner: { type: 'string' },
    due: { type: 'string' },
    status: { type: 'string', enum: TASK_STATUS },
    group: { type: 'string' },
    notes: { type: 'string' },
    source: { type: 'string' },
  },
  required: ['title', 'status'],
  additionalProperties: false,
};
const CARD_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    column: { type: 'string' },
    partner: { type: 'string' },
    due: { type: 'string' },
    notes: { type: 'string' },
    source: { type: 'string' },
  },
  required: ['title', 'column'],
  additionalProperties: false,
};
const COLUMN_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    done: { type: 'boolean' },
  },
  required: ['id', 'name'],
  additionalProperties: false,
};
const editSchema = (name, item, extra = {}) => ({
  type: 'object',
  properties: {
    ...extra,
    changes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          op: { type: 'string', enum: ['add', 'update', 'remove'] },
          id: { type: 'string' },
          [name]: item,
        },
        required: ['op', 'id'],
        additionalProperties: false,
      },
    },
    summary: { type: 'string' },
  },
  required: ['changes', 'summary'],
  additionalProperties: false,
});
/** The answer Claude gives for a calendar, for a task list and for a
    board. */
export const PLAN_EDIT_SCHEMA = editSchema('event', EVENT_SCHEMA);
export const TASKS_EDIT_SCHEMA = editSchema('task', TASK_SCHEMA);
// A board's answer may set its columns too.
export const KANBAN_EDIT_SCHEMA = editSchema('card', CARD_SCHEMA, {
  columns: { type: 'array', items: COLUMN_SCHEMA },
});

// Each kind: its prompt and answer, where its items are and what it's
// tagged in the prompt, what a change calls an item, how one's read and
// the changes made, and what it's called.
const KINDS = {
  calendar: {
    system: CALENDAR_SYSTEM,
    schema: PLAN_EDIT_SCHEMA,
    list: 'events',
    tag: 'calendar',
    key: 'event',
    read: readEvent,
    apply: applyEventChanges,
    name: 'calendar',
  },
  tasks: {
    system: TASKS_SYSTEM,
    schema: TASKS_EDIT_SCHEMA,
    list: 'tasks',
    tag: 'tasks',
    key: 'task',
    read: readTask,
    apply: applyTaskChanges,
    name: 'list',
  },
  kanban: {
    system: KANBAN_SYSTEM,
    schema: KANBAN_EDIT_SCHEMA,
    list: 'cards',
    tag: 'board',
    key: 'card',
    read: readCard,
    apply: applyCardChanges,
    name: 'board',
  },
};

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const weekdayOf = (day) =>
  WEEKDAYS[
    new Date(
      Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)),
    ).getUTCDay()
  ];

/** The system prompt and what Claude reads for `plan`, a calendar or (as
    `kind`) a task list or board. */
export function planEditPrompt({
  kind = 'calendar',
  plan,
  instruction,
  today,
  zone,
  docs = [],
}) {
  const { system, list, tag } = KINDS[kind];
  const { [list]: items, ...rest } = plan;
  const json = `{${Object.entries(rest)
    .map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(
      ', ',
    )}${Object.keys(rest).length ? ', ' : ''}"${list}": [\n${items.map((e) => JSON.stringify(e)).join(',\n')}\n]}`;
  const lines = [
    `Today is ${weekdayOf(today)}, ${today}${zone ? `, in their time zone (${clean(zone, 64)})` : ''}.`,
    `<${tag}>\n${json}\n</${tag}>`,
    // Room for each one's tag around it too.
    docs.length
      ? docsContext(docs, today, DOCS_ROOM + 200 * DOCS_MAX).replace(
          /^Today is [^\n]*\n\n/,
          '',
        )
      : '',
    `Their request: ${clean(instruction, INSTRUCTION_MAX)}`,
  ];
  return { system, content: lines.filter(Boolean).join('\n\n') };
}

/** Claude's answer kept to changes `plan` (a calendar, or as `kind` a task
    list) can take: { changes, summary }. Each change read as
    applyEventChanges or applyTaskChanges makes it (an item gone, or an
    update that changes nothing, left out; an added item's id made unique),
    the items as the plan keeps them. */
export function resolvePlanEdit(raw, plan, kind = 'calendar') {
  const { key, read, apply } = KINDS[kind];
  const asked = (Array.isArray(raw?.changes) ? raw.changes : [])
    .slice(0, CHANGES_MAX)
    .map((c) => ({
      op: c?.op,
      id: clean(c?.id, 80),
      ...(c?.[key] && typeof c[key] === 'object' ? { [key]: c[key] } : {}),
    }));
  // An add or update needs an item with a title.
  const usable = asked.filter(
    (c) => c.op === 'remove' || (c[key] && read(c[key])),
  );
  // A board's columns, when they change, before its cards' changes.
  const cols =
    kind === 'kanban' && Array.isArray(raw?.columns) && raw.columns.length
      ? [
          {
            op: 'columns',
            columns: raw.columns.slice(0, 40).map((c) => ({
              id: clean(c?.id, 80),
              name: clean(c?.name, 60),
              ...(c?.done === true ? { done: true } : {}),
            })),
          },
        ]
      : [];
  const { applied } = apply(plan, [...cols, ...usable]);
  const changes = applied.map((c) =>
    c.op === 'columns'
      ? { op: 'columns', columns: c.columns }
      : c.op === 'remove'
        ? { op: 'remove', id: c.id }
        : { op: c.op, id: c.id, [key]: c[key] },
  );
  const summary = clean(raw?.summary, 160).replace(/[.。]$/, '');
  if (!changes.length && !summary)
    throw unsafe('The agent had nothing to change. Try saying it another way.');
  return {
    changes,
    summary:
      summary ||
      (changes.length === 1
        ? 'made 1 change'
        : `made ${changes.length} changes`),
  };
}

async function askClaude(
  system,
  content,
  schema = PLAN_EDIT_SCHEMA,
  name = 'calendar',
) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'plan-edit');
  const message = await client.beta.messages.create({
    model: 'claude-opus-5-6',
    max_tokens: 16000,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal')
    throw unsafe(
      `The agent declined to change this ${name}. Try saying it another way.`,
    );
  if (message.stop_reason === 'max_tokens')
    throw unsafe(
      'That’s too many changes for one go. Ask for fewer at a time.',
    );
  return JSON.parse(
    message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(''),
  );
}

/** What calendar or (as `kind`) task list or board `text` should have changed, as
    `instruction` asks: { changes, summary }. `ask` is Claude, or a
    stand-in in tests. */
export async function editPlan(
  { kind = 'calendar', text, instruction, today, zone = null, docs = [] },
  ask = askClaude,
) {
  let plan;
  try {
    plan = readPlan(text, kind);
  } catch (e) {
    throw unsafe(e.message);
  }
  const { system, content } = planEditPrompt({
    kind,
    plan,
    instruction,
    today,
    zone,
    docs,
  });
  const raw = await ask(system, content, KINDS[kind].schema, KINDS[kind].name);
  return resolvePlanEdit(raw, plan, kind);
}
