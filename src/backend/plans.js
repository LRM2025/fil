/* Calendars, task lists and Kanban boards: Code formats kept as data, a
   JSON file each, and shown as what they are (planView.jsx): a calendar
   as a month and an agenda, a task list as a checklist or a board, a
   Kanban board as its columns of cards. Whatever's relative to today
   (today itself, overdue, this week) is worked out when they're shown,
   never stored.

   - A calendar: { title, events: [{ id, date, end, time, title, partner,
     type, notes, source, done }], partners }. `date` is YYYY-MM-DD, or
     YYYY-MM for something in a month without a day; `end` (inclusive)
     makes it span days; `type` is one of EVENT_TYPES.
   - A task list: { title, tasks: [{ id, title, partner, due, status,
     group, notes, source }], groups, partners }. `status` is todo,
     waiting (waiting on them) or done; `group` files a task with no due
     date (Money to confirm).
   - A Kanban board: { title, columns: [{ id, name, done }], cards: [{ id,
     title, column, partner, due, notes, source }], partners }. Columns
     in their order, left to right; a card's `column` is its column's id,
     and the cards of a column are in the order they're listed. `done`
     marks the column finished cards go to (nothing in it is overdue).
   - `source` names the node it came from, by id or by name, which the
     canvas opens; `partners` maps a partner's name to its colour.

   Slides (decks.js) are kept the same way, a deck's JSON file read and
   written there, so they save, version and feed like the others.

   Plain functions on text, for the browser and the server alike. */

import {
  DECK_MIME,
  readDeck,
  deckSummary,
  emptyDeck,
  writeDeck,
} from './decks.js';
import { templateDeck } from './deckTemplates.js';

export const CALENDAR_MIME = 'application/vnd.fil.calendar+json';
export const TASKS_MIME = 'application/vnd.fil.tasks+json';
export const KANBAN_MIME = 'application/vnd.fil.kanban+json';
export const PLAN_FORMATS = ['calendar', 'tasks', 'kanban', 'deck'];
export const PLAN_MIMES = {
  calendar: CALENDAR_MIME,
  tasks: TASKS_MIME,
  kanban: KANBAN_MIME,
  deck: DECK_MIME,
};
// As site data.
export const PLAN_MAX = 2 * 1024 * 1024;
/** The format of a calendar, task list or board's MIME type, else null. */
export const planKind = (mime) =>
  Object.keys(PLAN_MIMES).find((k) => PLAN_MIMES[k] === mime) || null;
export const isPlanAsset = (a) => a?.kind === 'code' && !!planKind(a.mime_type);
// What each is called, and its name when it has none.
const NOUN = {
  calendar: 'calendar',
  tasks: 'task list',
  kanban: 'board',
  deck: 'deck',
};
const UNTITLED = {
  calendar: 'Calendar',
  tasks: 'Tasks',
  kanban: 'Board',
  deck: 'Slides',
};

export const EVENT_TYPES = [
  'deadline',
  'launch',
  'publish',
  'invoice',
  'payment',
  'meeting',
  'other',
];
export const EVENT_LABEL = {
  deadline: 'Deadline',
  launch: 'Launch',
  publish: 'Publish',
  invoice: 'Invoice',
  payment: 'Payment',
  meeting: 'Meeting',
  other: 'Event',
};
// Words a file may use for a type, as the type.
const TYPE_WORDS = {
  due: 'deadline',
  deliverable: 'deadline',
  submission: 'deadline',
  release: 'launch',
  post: 'publish',
  posting: 'publish',
  live: 'publish',
  paid: 'payment',
  pay: 'payment',
  call: 'meeting',
  webinar: 'meeting',
};
// Past and not done, these are late.
const DUE_TYPES = ['deadline', 'publish', 'invoice', 'payment'];
export const TASK_STATUS = ['todo', 'waiting', 'done'];
const STATUS_WORDS = {
  open: 'todo',
  'to do': 'todo',
  pending: 'todo',
  blocked: 'waiting',
  'waiting on them': 'waiting',
  complete: 'done',
  completed: 'done',
};

const plain = (message) => Object.assign(new Error(message), { plain: true });
const str = (v, max) =>
  typeof v === 'string'
    ? v.trim().slice(0, max)
    : typeof v === 'number'
      ? String(v)
      : '';

/* Days, as YYYY-MM-DD in the viewer's own time (a month alone as
   YYYY-MM), compared as text. */
const pad = (n) => String(n).padStart(2, '0');
/** `d` (a Date, now by default) as its day where it's seen. */
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const asDate = (day) =>
  new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) || 1);
export const addDays = (day, n) => {
  const d = asDate(day);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
/** The Sunday ending `day`'s week (weeks start on Monday). */
export const weekEnd = (day) => addDays(day, (7 - asDate(day).getDay()) % 7);
/** The last day of `day`'s month (of a month, YYYY-MM). */
export const monthEnd = (day) => {
  const d = asDate(day.slice(0, 7) + '-01');
  return dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
};
/** A date as a file may write it: YYYY-MM-DD (or with a time after it,
    which `time` takes), or YYYY-MM for a month. Null when it's neither. */
export function dayOf(v) {
  const s = str(v, 40);
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:[T ](\d{1,2}):(\d{2}))?/.exec(s);
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  if (!m[3]) return { day: `${m[1]}-${m[2]}` };
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (dayKey(asDate(day)) !== day) return null;
  return { day, time: m[4] ? `${pad(m[4])}:${m[5]}` : null };
}
/** The first and last day `date` (to `end`) covers. */
export const spanOf = (date, end) => {
  const from = date.length === 7 ? date + '-01' : date;
  const last = (end || date).length === 7 ? monthEnd(end || date) : end || date;
  return [
    from,
    last < from ? (date.length === 7 ? monthEnd(date) : from) : last,
  ];
};

/** A partner's name as it groups: any case, any spacing. */
export const partnerKey = (p) => str(p, 60).toLowerCase().replace(/\s+/g, ' ');

/** Ids unique within a list: an item's own, else made from its place. */
function uniqueIds(list, prefix) {
  const seen = new Set();
  return list.map((x, i) => {
    let id = str(x.id, 80);
    if (!id || seen.has(id)) {
      let k = i + 1;
      while (seen.has(`${prefix}${k}`)) k++;
      id = `${prefix}${k}`;
    }
    seen.add(id);
    return id;
  });
}

/** An event as a calendar keeps it (see the top of this file), whatever
    was slightly wrong mended; null without a title. */
export function readEvent(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const title = str(e.title ?? e.name ?? e.summary, 300);
  if (!title) return null;
  const at = dayOf(e.date ?? e.start ?? e.day);
  const end = dayOf(e.end ?? e.until);
  const t = str(e.type ?? e.kind, 30).toLowerCase();
  const type = EVENT_TYPES.includes(t) ? t : TYPE_WORDS[t] || 'other';
  const time = /^\d{1,2}:\d{2}$/.test(str(e.time, 10))
    ? str(e.time, 5).padStart(5, '0')
    : at?.time || null;
  const out = { ...e, title, type };
  delete out.name;
  delete out.summary;
  delete out.start;
  delete out.day;
  delete out.kind;
  delete out.until;
  if (at) out.date = at.day;
  else delete out.date;
  if (at && end && spanOf(at.day, end.day)[1] > spanOf(at.day)[1])
    out.end = end.day;
  else delete out.end;
  if (time) out.time = time;
  else delete out.time;
  for (const [k, max] of [
    ['partner', 60],
    ['notes', 4000],
    ['source', 200],
  ]) {
    const v = str(e[k], max);
    if (v) out[k] = v;
    else delete out[k];
  }
  if (e.done === true) out.done = true;
  else delete out.done;
  return out;
}
/** A task as a task list keeps it, whatever was slightly wrong mended;
    null without a title. */
export function readTask(t) {
  if (typeof t === 'string') t = { title: t };
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  const title = str(t.title ?? t.name ?? t.text, 400);
  if (!title) return null;
  const s = str(t.status, 30).toLowerCase();
  const status =
    t.done === true
      ? 'done'
      : TASK_STATUS.includes(s)
        ? s
        : STATUS_WORDS[s] || (/^waiting/.test(s) ? 'waiting' : 'todo');
  const due = dayOf(t.due ?? t.date);
  const out = { ...t, title, status };
  delete out.name;
  delete out.text;
  delete out.done;
  delete out.date;
  if (due) out.due = due.day;
  else delete out.due;
  for (const [k, max] of [
    ['partner', 60],
    ['group', 60],
    ['notes', 4000],
    ['source', 200],
  ]) {
    const v = str(t[k], max);
    if (v) out[k] = v;
    else delete out[k];
  }
  return out;
}
/** A partner → colour map from a file's own `partners` (a map, or a list
    of { name, color }): only real colours. */
function readPartners(p) {
  const out = {};
  const each = Array.isArray(p)
    ? p.map((x) => [x?.name, x?.color])
    : p && typeof p === 'object'
      ? Object.entries(p)
      : [];
  for (const [name, color] of each)
    if (str(name, 60) && /^#[0-9a-f]{3,8}$/i.test(str(color, 9)))
      out[str(name, 60)] = str(color, 9);
  return out;
}

/** A card as a Kanban board keeps it, whatever was slightly wrong mended;
    null without a title. Its `column` is as written (an id or a name)
    until its board places it (settleBoard). */
export function readCard(c) {
  if (typeof c === 'string') c = { title: c };
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const title = str(c.title ?? c.name ?? c.text, 400);
  if (!title) return null;
  const due = dayOf(c.due ?? c.date);
  const column = str(c.column ?? c.list ?? c.lane ?? c.status, 80);
  const out = { ...c, title };
  for (const k of ['name', 'text', 'date', 'list', 'lane', 'status'])
    delete out[k];
  if (column) out.column = column;
  else delete out.column;
  if (due) out.due = due.day;
  else delete out.due;
  for (const [k, max] of [
    ['partner', 60],
    ['notes', 4000],
    ['source', 200],
  ]) {
    const v = str(c[k], max);
    if (v) out[k] = v;
    else delete out[k];
  }
  return out;
}
// A board's columns when it says none: three to start from.
export const KANBAN_COLUMNS = [
  { id: 'todo', name: 'To do' },
  { id: 'doing', name: 'In progress' },
  { id: 'done', name: 'Done', done: true },
];
// A last column named like this is where finished cards go.
const DONE_NAMES =
  /^(done|complete|completed|finished|shipped|published|live|closed|paid|delivered)$/i;
/** A column's name as it's matched: any case, any spacing. */
const columnKey = (s) => str(s, 80).toLowerCase().replace(/\s+/g, ' ');
/** A new column's id (newId), from its name. */
export const newColumnId = (columns, name = '') =>
  newId(columns, name, 'column');
/** Board `v`'s columns and cards, whatever was slightly wrong mended:
    columns (names alone, or { id, name }) with unique ids, at least one,
    the finished one marked; each card in the column its `column` names
    (by id, else by name), a column it names that isn't there added at
    the end, one that names none in the first. With no columns given,
    those the cards name, else KANBAN_COLUMNS. */
export function settleBoard(v) {
  const named = Array.isArray(v.columns)
    ? v.columns
    : Array.isArray(v.lists)
      ? v.lists
      : Array.isArray(v.lanes)
        ? v.lanes
        : null;
  const cols = [];
  const add = (c) => {
    const name = str(typeof c === 'string' ? c : (c?.name ?? c?.title), 60);
    if (!name) return null;
    const own = typeof c === 'object' ? str(c.id, 80) : '';
    const id =
      own && !cols.some((x) => x.id === own) ? own : newColumnId(cols, name);
    const col = { ...(typeof c === 'object' ? c : {}), id, name };
    delete col.title;
    if (typeof c === 'object' && c.done === true) col.done = true;
    else delete col.done;
    cols.push(col);
    return col;
  };
  for (const c of named || []) add(c);
  const cards = (v.cards || []).map(readCard).filter(Boolean);
  if (!cols.length && !cards.some((c) => c.column))
    for (const c of KANBAN_COLUMNS) add(c);
  const find = (w) =>
    w
      ? cols.find((c) => c.id === w) ||
        cols.find((c) => columnKey(c.name) === columnKey(w))
      : null;
  const placed = cards.map((c) => {
    const col =
      find(c.column) ||
      (c.column && add(c.column)) ||
      cols[0] ||
      add(KANBAN_COLUMNS[0]);
    return { ...c, column: col.id };
  });
  if (!cols.length) for (const c of KANBAN_COLUMNS) add(c);
  if (
    cols.length > 1 &&
    !cols.some((c) => c.done) &&
    DONE_NAMES.test(cols[cols.length - 1].name)
  )
    cols[cols.length - 1].done = true;
  // One finished column at most: the first marked.
  let seen = false;
  for (const c of cols) {
    if (c.done && seen) delete c.done;
    if (c.done) seen = true;
  }
  return { columns: cols, cards: placed };
}

/** A calendar, task list or board's text, read into its model (see the
    top of this file), whatever a file or a model got slightly wrong
    mended: an array alone is its items, items without a title are
    dropped, unknown types and statuses become other and todo, a card's
    column is found or made, and every item gets an id. Throws an error
    marked `plain` when it isn't one. */
export function readPlan(text, kind) {
  if (kind === 'deck') return readDeck(String(text ?? ''));
  let v;
  try {
    v = JSON.parse(String(text ?? '').replace(/^﻿/, ''));
  } catch {
    throw plain(`This ${NOUN[kind]} isn’t valid JSON.`);
  }
  const key =
    kind === 'calendar' ? 'events' : kind === 'kanban' ? 'cards' : 'tasks';
  if (Array.isArray(v)) v = { [key]: v };
  if (!v || typeof v !== 'object')
    throw plain(`A ${NOUN[kind]} is a JSON object with a list of ${key}.`);
  const raw =
    v[key] ??
    v.items ??
    (kind === 'tasks' ? v.todos : kind === 'kanban' ? v.tasks : v.dates);
  if (!Array.isArray(raw))
    throw plain(`A ${NOUN[kind]} needs a list of ${key}.`);
  const board = kind === 'kanban' ? settleBoard({ ...v, cards: raw }) : null;
  const items = board
    ? board.cards
    : raw.map(kind === 'calendar' ? readEvent : readTask).filter(Boolean);
  const ids = uniqueIds(
    items,
    kind === 'calendar' ? 'e' : kind === 'kanban' ? 'c' : 't',
  );
  const out = { ...v, title: str(v.title ?? v.name, 120) || UNTITLED[kind] };
  for (const k of [
    'items',
    'todos',
    'dates',
    'name',
    'events',
    'tasks',
    'cards',
    'lists',
    'lanes',
  ])
    delete out[k];
  if (board) out.columns = board.columns;
  out[key] = items.map((x, i) => ({ id: ids[i], ...x, id: ids[i] }));
  const partners = readPartners(v.partners);
  if (Object.keys(partners).length) out.partners = partners;
  else delete out.partners;
  if (kind === 'tasks') {
    const groups = Array.isArray(v.groups)
      ? v.groups.map((g) => str(g, 60)).filter(Boolean)
      : [];
    if (groups.length) out.groups = groups;
    else delete out.groups;
  }
  return out;
}
/** A calendar, task list or board as its file's text. */
export const writePlan = (plan) => JSON.stringify(plan, null, 2) + '\n';
/** Why `text` can't be a `kind` file, or null when it can. */
export function planProblem(text, kind) {
  if (new TextEncoder().encode(String(text)).length > PLAN_MAX)
    return `A ${NOUN[kind]} can be up to 2 MB.`;
  try {
    readPlan(text, kind);
    return null;
  } catch (e) {
    return e.message;
  }
}
/** What a calendar, task list or board's file is called: its title. */
export function planName(text, kind) {
  try {
    return readPlan(text, kind).title;
  } catch {
    return UNTITLED[kind];
  }
}
/** A new, empty board's text: KANBAN_COLUMNS, no cards. */
export const emptyBoard = (title = 'Board') =>
  writePlan({
    title,
    columns: KANBAN_COLUMNS.map((c) => ({ ...c })),
    cards: [],
  });
/** A new, empty calendar, task list or board's text, by its untitled name;
    new slides from template `o.template` (deckTemplates.js), else in theme
    `o.theme` (decks.js). */
export const emptyPlan = (kind, o = {}) =>
  kind === 'deck'
    ? o.template
      ? writeDeck(templateDeck(o.template))
      : emptyDeck(o.theme, o)
    : kind === 'kanban'
      ? emptyBoard()
      : writePlan({
          title: UNTITLED[kind],
          [kind === 'calendar' ? 'events' : 'tasks']: [],
        });

/* Partners, each in its own colour, picked from these by its name so it
   keeps it from version to version; two partners only share one when
   there are more partners than colours. Each reads on light and dark. */
export const PARTNER_COLORS = [
  '#5b8def',
  '#e0794f',
  '#35b07f',
  '#b86fd8',
  '#d9a62e',
  '#e05a7c',
  '#3aa9c4',
  '#8a86ee',
  '#9aa64a',
  '#d0784a',
];
const hash = (s) =>
  [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
/** Each partner's colour (by partnerKey): the file's own, else one of
    PARTNER_COLORS. */
export function partnerColors(names, own = {}) {
  const out = new Map();
  const ownBy = new Map(
    Object.entries(own).map(([k, c]) => [partnerKey(k), c]),
  );
  const keys = [...new Set(names.map(partnerKey).filter(Boolean))].sort();
  const used = new Set();
  for (const k of keys)
    if (ownBy.has(k)) {
      out.set(k, ownBy.get(k));
      used.add(PARTNER_COLORS.indexOf(ownBy.get(k).toLowerCase()));
    }
  for (const k of keys) {
    if (out.has(k)) continue;
    let at = hash(k) % PARTNER_COLORS.length;
    for (let n = 0; n < PARTNER_COLORS.length && used.has(at); n++)
      at = (at + 1) % PARTNER_COLORS.length;
    used.add(at);
    out.set(k, PARTNER_COLORS[at]);
  }
  return out;
}
/** Each partner's name as the file first writes it, by partnerKey. */
export function partnerNames(items) {
  const out = new Map();
  for (const x of items) {
    const k = partnerKey(x.partner);
    if (k && !out.has(k)) out.set(k, x.partner.trim());
  }
  return out;
}

/* A calendar's events against today. */
/** An event as of `today`: done, overdue (a deadline, a publish date or
    money due, past and not done), past, now (today is in it) or ahead.
    Null when it has no date. */
export function eventState(e, today) {
  if (e.done) return 'done';
  if (!e.date) return null;
  const [from, to] = spanOf(e.date, e.end);
  if (to < today) return DUE_TYPES.includes(e.type) ? 'overdue' : 'past';
  if (from <= today) return 'now';
  return 'ahead';
}
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const monthName = (ym) =>
  `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
/** A calendar's agenda as of `today`, in sections: Overdue, Today, This
    week, then a section a month, Undated, and Done or past last. Each
    section's events in date order. */
export function agenda(events, today) {
  const by = new Map();
  const put = (key, label, e) => {
    if (!by.has(key)) by.set(key, { key, label, events: [] });
    by.get(key).events.push(e);
  };
  const week = weekEnd(today);
  for (const e of events) {
    const s = eventState(e, today);
    if (s === null) put('~none', 'Undated', e);
    else if (s === 'done' || s === 'past') put('~past', 'Done and past', e);
    else if (s === 'overdue') put('!overdue', 'Overdue', e);
    else if (s === 'now') put('#today', 'Today', e);
    else if (e.date.length === 10 && e.date <= week)
      put('#week', 'This week', e);
    else put(e.date.slice(0, 7), monthName(e.date.slice(0, 7)), e);
  }
  const order = (k) =>
    k === '!overdue'
      ? 0
      : k === '#today'
        ? 1
        : k === '#week'
          ? 2
          : k === '~none'
            ? 4
            : k === '~past'
              ? 5
              : 3;
  const sorted = [...by.values()].sort(
    (a, b) => order(a.key) - order(b.key) || (a.key < b.key ? -1 : 1),
  );
  for (const s of sorted)
    s.events.sort((a, b) => {
      const x = (a.date || '') + (a.time || ''),
        y = (b.date || '') + (b.time || '');
      return s.key === '~past'
        ? x < y
          ? 1
          : x > y
            ? -1
            : 0
        : x < y
          ? -1
          : x > y
            ? 1
            : 0;
    });
  return sorted;
}
/** The events on `day`: those on it, or spanning it; a month's own
    (YYYY-MM) only in `monthOnly`. */
export const eventsOn = (events, day) =>
  events.filter((e) => {
    if (!e.date || e.date.length === 7) return false;
    const [from, to] = spanOf(e.date, e.end);
    return from <= day && day <= to;
  });

/* A calendar or task list changed: by hand in its full view (a field
   edited, an item dragged to another day or lane, added or deleted) or by
   its agent (server/planEdit.js), each change a function of the plan, so
   it applies as well to a version made meanwhile. */
/** The days from `a` to `b`, fewer when `b` is earlier. */
export const daysBetween = (a, b) =>
  Math.round((asDate(b) - asDate(a)) / 864e5);
/** Event `e` dropped on day `to`, picked up on day `from` (one it's on;
    by default its first): a dated event keeps its length and time, one in
    a month without a day, or with none, takes `to` as its day. */
export function moveEvent(e, to, from = null) {
  if (!e.date || e.date.length === 7) {
    const out = { ...e, date: to };
    delete out.end;
    return out;
  }
  const n = daysBetween(from || e.date, to);
  if (!n) return e;
  const out = { ...e, date: addDays(e.date, n) };
  if (e.end?.length === 10) out.end = addDays(e.end, n);
  else delete out.end;
  return out;
}
/** Event `id` with `patch` (fields set; undefined takes one away), read
    again as a calendar reads one; as it was when that would leave it with
    no title. */
export const patchEvent = (id, patch) => (p) => ({
  ...p,
  events: p.events.map((e) =>
    e.id === id ? readEvent({ ...e, ...patch, id }) || e : e,
  ),
});
/** Task `id` with `patch`, as patchEvent changes an event. */
export const patchTask = (id, patch) => (p) => ({
  ...p,
  tasks: p.tasks.map((t) =>
    t.id === id ? readTask({ ...t, ...patch, id }) || t : t,
  ),
});
/** A short id for a new item, from its title, that no item in `items`
    has: "kling-launch", then "kling-launch-2"; `none` without a title. */
function newId(items, title, none) {
  const base =
    String(title)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/[\s_-]+/g, '-')
      .slice(0, 40)
      .replace(/^-+|-+$/g, '') || none;
  const ids = new Set(items.map((e) => e.id));
  if (!ids.has(base)) return base;
  let k = 2;
  while (ids.has(`${base}-${k}`)) k++;
  return `${base}-${k}`;
}
/** A new event's id (newId), from its title. */
export const newEventId = (events, title = '') => newId(events, title, 'event');
/** A new task's id (newId), from its title. */
export const newTaskId = (tasks, title = '') => newId(tasks, title, 'task');
/** A new card's id (newId), from its title. */
export const newCardId = (cards, title = '') => newId(cards, title, 'card');
// The fields an item is made of; anything else a file gave it stays.
const EVENT_FIELDS = [
  'id',
  'date',
  'end',
  'time',
  'title',
  'partner',
  'type',
  'notes',
  'source',
  'done',
];
const TASK_FIELDS = [
  'id',
  'title',
  'partner',
  'due',
  'status',
  'group',
  'notes',
  'source',
];
const CARD_FIELDS = [
  'id',
  'title',
  'column',
  'partner',
  'due',
  'notes',
  'source',
];
// Each kind's items: where a plan keeps them, what a change calls one, how
// one's read and its fields, and a new one's id.
const ITEMS = {
  calendar: {
    list: 'events',
    key: 'event',
    read: readEvent,
    fields: EVENT_FIELDS,
    id: newEventId,
  },
  tasks: {
    list: 'tasks',
    key: 'task',
    read: readTask,
    fields: TASK_FIELDS,
    id: newTaskId,
  },
  kanban: {
    list: 'cards',
    key: 'card',
    read: readCard,
    fields: CARD_FIELDS,
    id: newCardId,
  },
};
const sameItem = (a, b) =>
  JSON.stringify(Object.entries(a).sort()) ===
  JSON.stringify(Object.entries(b).sort());
/** Plan `plan` (a `kind`) with `changes` made, in order: { op: 'add', id,
    event/task, index }, { op: 'update', id, event/task, exact } or { op:
    'remove', id } (`item` stands for either, as undoChanges writes them).
    The item is the whole item as it is to be, read as readPlan reads one;
    an update keeps what a file gave the item beyond its fields and, unless
    `exact` (an undo) or it names another, its source. An added item whose
    id is taken gets another (at `index` when given, else last); an update
    or removal of an item that's gone, or an update that changes nothing,
    is left out. Returns { plan, applied }: the changes as made, each with
    the item as it was (`before`, `index`) for undoChanges. */
function applyChanges(plan, kind, changes) {
  const { list: key, key: name, read, fields, id: newOne } = ITEMS[kind];
  const items = (plan[key] || []).slice();
  const applied = [];
  for (const c of changes || []) {
    const body = c?.[name] ?? c?.item;
    const at = items.findIndex((e) => e.id === c?.id);
    if (c?.op === 'remove') {
      if (at < 0) continue;
      applied.push({ op: 'remove', id: c.id, before: items[at], index: at });
      items.splice(at, 1);
    } else if (c?.op === 'update') {
      if (at < 0 || !body || typeof body !== 'object') continue;
      const got = read({ ...body, id: c.id });
      if (!got) continue;
      const was = items[at];
      const next = {
        ...(c.exact
          ? {}
          : Object.fromEntries(
              Object.entries(was).filter(([k]) => !fields.includes(k)),
            )),
        ...got,
        id: c.id,
      };
      if (!c.exact && !next.source && was.source && !('source' in body))
        next.source = was.source;
      if (sameItem(next, was)) continue;
      applied.push({ op: 'update', id: c.id, before: was, [name]: next });
      items[at] = next;
    } else if (c?.op === 'add') {
      const got = body && typeof body === 'object' && read(body);
      if (!got) continue;
      const own = typeof c.id === 'string' && c.id.trim().slice(0, 80);
      const id =
        own && !items.some((e) => e.id === own)
          ? own
          : newOne(items, got.title);
      const next = { id, ...got, id };
      const index = Number.isInteger(c.index)
        ? Math.max(0, Math.min(items.length, c.index))
        : items.length;
      items.splice(index, 0, next);
      applied.push({ op: 'add', id, [name]: next });
    }
  }
  return { plan: { ...plan, [key]: items }, applied };
}
/** Calendar `plan` with `changes` (applyChanges's) made. */
export const applyEventChanges = (plan, changes) =>
  applyChanges(plan, 'calendar', changes);
/** Task list `plan` with `changes` (applyChanges's) made. */
export const applyTaskChanges = (plan, changes) =>
  applyChanges(plan, 'tasks', changes);
/** Board `plan` with `changes` made, in order: applyChanges's for its
    cards (a card's `column` an id or a name, a name no column has adding
    one; a card moved to another column goes to its end), and { op:
    'columns', columns: [{ id, name, done }] } setting its columns (an id
    the board hasn't, or none, makes a new column; the cards of a column
    that goes move to the first; `at`, card id → column id, puts cards
    back, as undoChanges writes it). */
export function applyCardChanges(plan, changes) {
  const list = changes || [];
  let board = plan;
  const applied = [];
  for (let i = 0; i < list.length; ) {
    const c = list[i];
    if (c?.op === 'columns') {
      i++;
      if (!Array.isArray(c.columns)) continue;
      const before = {
        columns: board.columns,
        at: Object.fromEntries(
          (board.cards || []).map((x) => [x.id, x.column]),
        ),
      };
      const next = setColumns(board, c.columns, c.at);
      if (
        JSON.stringify(next.columns) === JSON.stringify(board.columns) &&
        JSON.stringify(next.cards) === JSON.stringify(board.cards)
      )
        continue;
      applied.push({ op: 'columns', columns: next.columns, before });
      board = next;
      continue;
    }
    let j = i;
    while (j < list.length && list[j]?.op !== 'columns') j++;
    const r = cardChanges(board, list.slice(i, j));
    board = r.plan;
    applied.push(...r.applied);
    i = j;
  }
  return { plan: board, applied };
}
/** Board `board` with `ops` (cards' changes alone) made, as
    applyCardChanges makes them. */
function cardChanges(board, ops) {
  // A card's column named as it's called: its id, so an update that only
  // names it so changes nothing.
  const idOf = (w) => {
    const col =
      board.columns.find((c) => c.id === w) ||
      board.columns.find((c) => columnKey(c.name) === columnKey(w));
    return col ? col.id : w;
  };
  const cardOps = ops.map((c) => {
    const body = c?.card ?? c?.item;
    return body && typeof body === 'object' && typeof body.column === 'string'
      ? { ...c, card: { ...body, column: idOf(body.column) }, item: undefined }
      : c;
  });
  const r = applyChanges(board, 'kanban', cardOps);
  const settled = settleBoard(r.plan);
  const applied = [];
  // Columns a card named into being go again with it on Undo.
  if (settled.columns.length !== board.columns.length)
    applied.push({
      op: 'columns',
      columns: settled.columns,
      before: {
        columns: board.columns,
        at: Object.fromEntries(board.cards.map((x) => [x.id, x.column])),
      },
    });
  // A card moved to another column goes to its end, as a drag drops it;
  // an undo puts it back where it was (`index`, as applied keeps it).
  let next = { ...r.plan, columns: settled.columns, cards: settled.cards };
  const at = new Map(board.cards.map((x, i) => [x.id, i]));
  const asked = new Map(
    cardOps.filter((c) => c?.op === 'update').map((c) => [c.id, c]),
  );
  for (const c of r.applied) {
    if (c.op !== 'update') {
      applied.push(c);
      continue;
    }
    const want = asked.get(c.id);
    const card = next.cards.find((x) => x.id === c.id);
    if (want?.exact && Number.isInteger(want.index)) {
      const rest = next.cards.filter((x) => x.id !== c.id);
      rest.splice(Math.min(want.index, rest.length), 0, card);
      next = { ...next, cards: rest };
    } else if (card && card.column !== c.before.column)
      next = moveCard(c.id, card.column)(next);
    applied.push({ ...c, index: at.get(c.id) });
  }
  return { plan: next, applied };
}
/** The changes that undo `applied` (applyEventChanges's, applyTaskChanges's
    or applyCardChanges's), last first. */
export const undoChanges = (applied) =>
  applied
    .slice()
    .reverse()
    .map((c) =>
      c.op === 'columns'
        ? { op: 'columns', columns: c.before.columns, at: c.before.at }
        : c.op === 'add'
          ? { op: 'remove', id: c.id }
          : c.op === 'remove'
            ? { op: 'add', id: c.id, item: c.before, index: c.index }
            : {
                op: 'update',
                id: c.id,
                item: c.before,
                exact: true,
                ...(Number.isInteger(c.index) ? { index: c.index } : {}),
              },
    );

/* A Kanban board's cards and columns, moved and changed by hand: each a
   function of the board, as a tick is. */
/** The cards in column `id`, in their order. */
export const cardsIn = (plan, id) =>
  (plan.cards || []).filter((c) => c.column === id);
/** The column finished cards go to, else null. */
export const doneColumn = (plan) =>
  (plan.columns || []).find((c) => c.done) || null;
/** Card `id` moved to column `column`, before card `before` (by id; at
    the column's end without one). As it was when either's gone. */
export const moveCard =
  (id, column, before = null) =>
  (p) => {
    const card = p.cards.find((c) => c.id === id);
    if (!card || !p.columns.some((c) => c.id === column)) return p;
    const rest = p.cards.filter((c) => c.id !== id);
    const moved = { ...card, column };
    let at = before
      ? rest.findIndex((c) => c.id === before && c.column === column)
      : -1;
    if (at < 0) {
      // After the column's last card, else where it was.
      const last = rest.reduce((k, c, i) => (c.column === column ? i : k), -1);
      at = last >= 0 ? last + 1 : Math.min(p.cards.indexOf(card), rest.length);
    }
    rest.splice(at, 0, moved);
    return { ...p, cards: rest };
  };
/** Where a card would be after moveCard (its column, and the card after
    it or null), to tell whether a drop moves it at all. */
export const cardPlace = (plan, id) => {
  const card = plan.cards.find((c) => c.id === id);
  if (!card) return null;
  const list = cardsIn(plan, card.column);
  return {
    column: card.column,
    before: list[list.indexOf(card) + 1]?.id || null,
  };
};
/** Card `id` with `patch` (fields set; undefined takes one away), read
    again as a board reads one; as it was without a title, or with a
    column the board hasn't. */
export const patchCard = (id, patch) => (p) => ({
  ...p,
  cards: p.cards.map((c) => {
    if (c.id !== id) return c;
    const next = readCard({ ...c, ...patch, id });
    return next && p.columns.some((x) => x.id === next.column) ? next : c;
  }),
});
/** A card titled `title` (with `fields`) added at the end of column
    `column` as `id`. */
export const addCard =
  (id, column, title, fields = {}) =>
  (p) => {
    const card = readCard({ ...fields, title, id, column });
    if (
      !card ||
      !p.columns.some((c) => c.id === column) ||
      p.cards.some((c) => c.id === id)
    )
      return p;
    return moveCard(id, column)({ ...p, cards: [...p.cards, card] });
  };
/** Board `p` with its columns set to `list` ({ id, name, done }, in
    order): an id it hasn't, or none, makes a new column; cards in a
    column that's gone move to the first; `at` (card id → column id) puts
    cards in the columns given. */
export function setColumns(p, list, at = null) {
  const cols = [];
  for (const c of list || []) {
    const name = str(c?.name, 60);
    if (!name) continue;
    const own = str(c.id, 80);
    const was = p.columns.find((x) => x.id === own);
    const id =
      own && !cols.some((x) => x.id === own)
        ? own
        : newColumnId([...p.columns, ...cols], name);
    const col = { ...(was || {}), ...c, id, name };
    if (c.done === true) col.done = true;
    else delete col.done;
    cols.push(col);
  }
  if (!cols.length) return p;
  const ids = new Set(cols.map((c) => c.id));
  const cards = p.cards.map((c) => {
    const want = at?.[c.id];
    const column =
      want && ids.has(want) ? want : ids.has(c.column) ? c.column : cols[0].id;
    return column === c.column ? c : { ...c, column };
  });
  return { ...p, columns: cols, cards };
}
/** A column named `name` added at `index` (by default last). */
export const addColumn =
  (id, name, index = null) =>
  (p) =>
    p.columns.some((c) => c.id === id) || !str(name, 60)
      ? p
      : {
          ...p,
          columns: [
            ...p.columns.slice(0, index ?? p.columns.length),
            { id, name: str(name, 60) },
            ...p.columns.slice(index ?? p.columns.length),
          ],
        };
/** Column `id` renamed. */
export const renameColumn = (id, name) => (p) =>
  !str(name, 60)
    ? p
    : {
        ...p,
        columns: p.columns.map((c) =>
          c.id === id ? { ...c, name: str(name, 60) } : c,
        ),
      };
/** Column `id` moved `by` places (−1 left, 1 right). */
export const shiftColumn = (id, by) => (p) => {
  const at = p.columns.findIndex((c) => c.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= p.columns.length) return p;
  const cols = p.columns.slice();
  cols.splice(to, 0, cols.splice(at, 1)[0]);
  return { ...p, columns: cols };
};
/** Column `id` made the one finished cards go to (`on`), or not: one
    column at most is. */
export const markDone = (id, on) => (p) => ({
  ...p,
  columns: p.columns.map((c) => {
    const next = { ...c };
    if (on && c.id === id) next.done = true;
    else if (on || c.id === id) delete next.done;
    return next;
  }),
});
/** Column `id` taken away with its cards: { fn, undo }, the change and
    the one that puts them back where they were. */
export function removeColumn(plan, id) {
  const index = plan.columns.findIndex((c) => c.id === id);
  if (index < 0 || plan.columns.length < 2) return null;
  const col = plan.columns[index];
  const gone = plan.cards
    .map((c, i) => [c, i])
    .filter(([c]) => c.column === id);
  return {
    fn: (p) => ({
      ...p,
      columns: p.columns.filter((c) => c.id !== id),
      cards: p.cards.filter((c) => c.column !== id),
    }),
    undo: (p) => {
      if (p.columns.some((c) => c.id === id)) return p;
      const columns = p.columns.slice();
      columns.splice(Math.min(index, columns.length), 0, col);
      const cards = p.cards.slice();
      for (const [c, i] of gone)
        if (!cards.some((x) => x.id === c.id))
          cards.splice(Math.min(i, cards.length), 0, c);
      return { ...p, columns, cards };
    },
  };
}
/** A card as of `today`: overdue when it's due before today and not in
    the finished column. */
export const cardLate = (plan, c, today) =>
  !!c.due && spanOf(c.due)[1] < today && c.column !== doneColumn(plan)?.id;

/* A task list's lanes. */
export const LANE_LABEL = {
  overdue: 'Overdue',
  today: 'Today',
  week: 'This week',
  month: 'This month',
  later: 'Later',
  none: 'No date',
  waiting: 'Waiting on them',
  done: 'Done',
};
const LANE_ORDER = ['overdue', 'today', 'week', 'month', 'later'];
// A group named for a lane is that lane.
const GROUP_LANE = {
  overdue: 'overdue',
  today: 'today',
  'this week': 'week',
  'this month': 'month',
  'before end of month': 'month',
  'before the end of the month': 'month',
  'later this month': 'month',
  'end of month': 'month',
  later: 'later',
  'next month': 'later',
  waiting: 'waiting',
  'waiting on them': 'waiting',
  done: 'done',
};
/** The lane a task is in as of `today`: done, waiting, or by when it's
    due (overdue, today, week, month, later); one with no due date is in
    its group (`group:<name>`), else in none. */
export function taskLane(t, today) {
  if (t.status === 'done') return 'done';
  if (t.status === 'waiting') return 'waiting';
  if (!t.due) {
    const g = (t.group || '')
      .toLowerCase()
      .replace(/[^a-z ]/g, '')
      .trim();
    return GROUP_LANE[g] || (t.group ? `group:${t.group}` : 'none');
  }
  const [, last] = spanOf(t.due);
  if (last < today) return 'overdue';
  if (t.due === today) return 'today';
  if (last <= weekEnd(today)) return 'week';
  if (last <= monthEnd(today)) return 'month';
  return 'later';
}
const byDue = (a, b) =>
  (a.due || '~') < (b.due || '~')
    ? -1
    : (a.due || '~') > (b.due || '~')
      ? 1
      : 0;
/** A task list's lanes as of `today`, by when they're due (`by` due) or
    by partner: [{ key, label, tasks }], empty lanes left out. By due:
    the dated lanes, the file's groups, No date, Waiting on them and
    Done. By partner: a lane each, soonest first, its open tasks by due
    date, then those waiting, then those done. `open`: by due, Today,
    This week, the file's groups, Waiting on them and Done are there even
    empty (in the full view, to drop a task in or add one), This week
    only while it's a lane of its own (not on a Sunday). */
export function lanes(plan, today, by = 'due', open = false) {
  const tasks = plan.tasks || [];
  if (by === 'partner') {
    const names = partnerNames(tasks);
    const m = new Map();
    for (const t of tasks) {
      const k = partnerKey(t.partner) || '~';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(t);
    }
    const rank = { todo: 0, waiting: 1, done: 2 };
    const out = [...m].map(([k, list]) => ({
      key: 'p:' + k,
      partner: k === '~' ? null : k,
      label: k === '~' ? 'No partner' : names.get(k),
      tasks: list
        .slice()
        .sort((a, b) => rank[a.status] - rank[b.status] || byDue(a, b)),
    }));
    const soonest = (l) =>
      l.tasks.find((t) => t.status !== 'done' && t.due)?.due || '~';
    const open = (l) => l.tasks.some((t) => t.status !== 'done');
    return out.sort(
      (a, b) =>
        (a.partner ? 0 : 1) - (b.partner ? 0 : 1) ||
        +open(b) - +open(a) ||
        (soonest(a) < soonest(b) ? -1 : soonest(a) > soonest(b) ? 1 : 0) ||
        (a.label < b.label ? -1 : 1),
    );
  }
  const m = new Map();
  for (const t of tasks) {
    const k = taskLane(t, today);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(t);
  }
  const groups = [
    ...new Set([
      ...(plan.groups || []),
      ...tasks.filter((t) => !t.due && t.group).map((t) => t.group),
    ]),
  ].map((g) => `group:${g}`);
  const keys = [...LANE_ORDER, ...groups, 'none', 'waiting', 'done'];
  const own = new Set(
    open
      ? [
          'today',
          ...(weekEnd(today) > today ? ['week'] : []),
          ...(plan.groups || []).map((g) => `group:${g}`),
          'waiting',
          'done',
        ]
      : [],
  );
  return keys
    .filter((k) => m.has(k) || own.has(k))
    .map((k) => ({
      key: k,
      label: LANE_LABEL[k] || k.slice(6),
      tasks: !m.has(k)
        ? []
        : k === 'done'
          ? m.get(k)
          : m.get(k).slice().sort(byDue),
    }));
}
/** The lane task `t` is in, as lanes() keys it (`by` due or partner). */
export const laneOf = (t, today, by = 'due') =>
  by === 'partner' ? 'p:' + (partnerKey(t.partner) || '~') : taskLane(t, today);
/** What dropping task `t` in `lane` (one of lanes()'s, by `by`) changes,
    as a patch for patchTask, or null when that means nothing (it's there
    already, or nothing can be put there, as Overdue). Into Done or
    Waiting on them: its status. Into a dated lane: to do, and due today,
    the week's last day, this month or next month (a month without a day),
    keeping its own date when that's in the lane already. Into a group or
    No date: to do, with no date, filed there. Into a partner's lane:
    that partner. */
export function taskDrop(t, lane, today, by = 'due') {
  const k = lane.key;
  if (laneOf(t, today, by) === k) return null;
  const next = new Date(+today.slice(0, 4), +today.slice(5, 7), 1);
  const due = {
    today,
    week: weekEnd(today),
    month: today.slice(0, 7),
    later: dayKey(next).slice(0, 7),
  };
  const tries =
    by === 'partner'
      ? [{ partner: lane.partner ? lane.label : undefined }]
      : k === 'done' || k === 'waiting'
        ? [{ status: k }]
        : due[k]
          ? [{ status: 'todo' }, { status: 'todo', due: due[k] }]
          : k === 'none' || k.startsWith('group:')
            ? [
                { status: 'todo' },
                {
                  status: 'todo',
                  due: undefined,
                  group: k === 'none' ? undefined : k.slice(6),
                },
              ]
            : [];
  for (const p of tries) {
    const moved = readTask({ ...t, ...p });
    // Only what changes (a status it has already isn't a change).
    const own = Object.fromEntries(
      Object.entries(p).filter(([f, v]) => t[f] !== v),
    );
    if (moved && laneOf(moved, today, by) === k && Object.keys(own).length)
      return own;
  }
  return null;
}

/** One line on what a calendar, task list or board holds as of `today`, such as
    "24 events · 2 overdue" or "18 to do · 3 waiting · 6 done". */
export function planSummary(plan, kind, today) {
  if (kind === 'deck') return deckSummary(plan);
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  if (kind === 'calendar') {
    const list = plan.events || [];
    const late = list.filter((e) => eventState(e, today) === 'overdue').length;
    const week = list.filter(
      (e) =>
        ['now', 'ahead'].includes(eventState(e, today)) &&
        e.date.length === 10 &&
        e.date <= weekEnd(today),
    ).length;
    return [
      n(list.length, 'event', 'events'),
      week ? `${week} this week` : '',
      late ? `${late} overdue` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'kanban') {
    const list = plan.cards || [];
    const late = list.filter((c) => cardLate(plan, c, today)).length;
    const fin = doneColumn(plan);
    const done = fin ? cardsIn(plan, fin.id).length : 0;
    return [
      n(list.length, 'card', 'cards'),
      late ? `${late} overdue` : '',
      done
        ? `${done} ${fin.name.toLowerCase() === 'done' ? 'done' : `in ${fin.name}`}`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const list = plan.tasks || [];
  const count = (s) => list.filter((t) => t.status === s).length;
  const late = list.filter((t) => taskLane(t, today) === 'overdue').length;
  return [
    `${count('todo')} to do`,
    late ? `${late} overdue` : '',
    count('waiting') ? `${count('waiting')} waiting` : '',
    count('done') ? `${count('done')} done` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/* A task list's Follow-ups, pulled from documents. */
const MONTH_RE =
  '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const MONTH_AT = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};
/** The day "Oct 16" means, written around `today`: the year that puts it
    nearest. */
function nearDay(mon, d, today) {
  const at =
    MONTH_AT[
      mon.toLowerCase().slice(0, mon.toLowerCase().startsWith('sept') ? 4 : 3)
    ];
  if (at == null || d < 1 || d > 31) return null;
  const y = +today.slice(0, 4);
  const pick = [y - 1, y, y + 1]
    .map((yy) => `${yy}-${pad(at + 1)}-${pad(d)}`)
    .filter((k) => dayOf(k))
    .sort(
      (a, b) =>
        Math.abs(asDate(a) - asDate(today)) -
        Math.abs(asDate(b) - asDate(today)),
    )[0];
  return pick || null;
}
/** When a line says something's due: a date after by, before, due or
    until ("Publish by Oct 18"), or after "on" a few words after before or
    until ("before the membership expires on Oct 16"), else null. (Not "on"
    alone: "it showed 0 on Oct 7" says when something happened.) */
export function dueIn(text, today) {
  const m =
    new RegExp(
      `\\b(?:by|before|due|until|deadline)\\s+(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\\s+)?${MONTH_RE}\\s+(\\d{1,2})\\b`,
      'i',
    ).exec(text) ||
    new RegExp(
      `\\b(?:before|until)\\s+(?:[^\\s,;.()]+\\s+){1,4}?on\\s+${MONTH_RE}\\s+(\\d{1,2})\\b`,
      'i',
    ).exec(text);
  return m ? nearDay(m[1], +m[2], today) : null;
}
/** A heading's own date ("Today, Mon Oct 12"), else null. */
const dayInHeading = (text, today) => {
  const m = new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})\\b`, 'i').exec(text);
  return m ? nearDay(m[1], +m[2], today) : null;
};
const FOLLOW_UPS =
  /follow[\s-]?ups?|to-?dos?|\btasks\b|next steps|action items|checklist/i;
// Words that end in a colon at the start of a line without naming anyone.
const NOT_PARTNERS =
  /^(note|notes|todo|to-do|update|re|fyi|done|next|waiting|why|how|what|when|status|tip|ask|asked|reply|answer|today|tomorrow|tbd|q|a)$/i;
const cleanLine = (s) =>
  s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** The partner a document is for, from its name ("KLING · Deal and
    follow-ups" is Kling's), written as the document most often writes it
    ("MINIMAX" is MiniMax there); shared documents have none. */
export function partnerOfDoc(name, text = '') {
  const parts = String(name || '').split(/\s+[·|–—-]\s+/);
  const head = parts[0].trim();
  if (
    parts.length < 2 ||
    !head ||
    /^(shared|other|general|all|misc)$/i.test(head)
  )
    return null;
  if (head !== head.toUpperCase()) return head;
  const seen = new Map();
  const esc = head.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [w] of String(text).matchAll(
    new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'giu'),
  ))
    if (w !== w.toUpperCase()) seen.set(w, (seen.get(w) || 0) + 1);
  const most = [...seen].sort((a, b) => b[1] - a[1])[0];
  return most ? most[0] : head.charAt(0) + head.slice(1).toLowerCase();
}
/** The tasks a Markdown document lists: its checklists under a heading
    that names them (Follow-ups, To do, Tasks, Next steps…), or all its
    checklists when no heading does, each { title, done, waiting, due,
    group, partner }. A heading's date is due for what's under it ("Today,
    Mon Oct 12"); a heading about waiting makes its items, plain or
    ticked, waiting on them; "**Kling:** …" names the item's partner. */
export function checklistOf(md, today) {
  const lines = String(md || '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const named = lines.some((l) => /^#{1,6}\s/.test(l) && FOLLOW_UPS.test(l));
  const out = [];
  let level = 0,
    on = !named,
    head = '';
  for (const line of lines) {
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      if (named) {
        if (FOLLOW_UPS.test(h[2])) {
          on = true;
          level = h[1].length;
        } else if (on && h[1].length <= level) on = false;
      }
      head = cleanLine(h[2]);
      continue;
    }
    if (!on) continue;
    const waiting = /waiting/i.test(head);
    const box = /^\s*[-*+]\s+\[( |x|X)\]\s+(.+)$/.exec(line);
    const bullet = !box && waiting && /^\s*[-*+]\s+(.+)$/.exec(line);
    if (!box && !bullet) continue;
    let text = cleanLine(box ? box[2] : bullet[1]);
    let partner = null;
    // "**Northwind:** go or no-go…", or "Contoso: invoice…" and "Contoso via
    // Fabrikam: $500" (the partner named, the words kept).
    const lead = /^\*\*([^*]{1,40}?):?\*\*:?\s+(.+)$/.exec(
      box ? box[2].trim() : bullet[1].trim(),
    );
    const prefix =
      !lead && /^([A-Z][\w.]{1,30})( via [^:]{1,40})?:\s+(.+)$/.exec(text);
    if (lead) {
      partner = lead[1].replace(/:$/, '').trim();
      text = cleanLine(lead[2]);
    } else if (prefix && !NOT_PARTNERS.test(prefix[1])) {
      partner = prefix[1];
      if (!prefix[2]) text = prefix[3];
    }
    text = text.charAt(0).toUpperCase() + text.slice(1);
    if (!text) continue;
    const headDay = dayInHeading(head, today);
    out.push({
      title: text.slice(0, 400),
      done: !!box && box[1] !== ' ',
      waiting,
      due: dueIn(text, today) || headDay,
      group:
        head && !headDay && !waiting && !FOLLOW_UPS.test(head)
          ? head.slice(0, 60)
          : null,
      partner,
    });
  }
  return out;
}
/** A title as it's matched: words alone, any case. */
const sameTitle = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 120);
/** Task list `plan` with the checklists of `docs` ({ id, name, text }, the
    documents feeding its node) in it: new items added as tasks (from the
    document, its partner by its name), items ticked there ticked here.
    Nothing is taken away, and a task ticked here stays ticked. Returns
    { plan, added, ticked }. */
export function pullChecklists(plan, docs, today) {
  const tasks = (plan.tasks || []).slice();
  const ids = new Set(tasks.map((t) => t.id));
  let added = 0,
    ticked = 0;
  for (const d of docs) {
    const fromDoc = partnerOfDoc(d.name, d.text);
    for (const it of checklistOf(d.text, today)) {
      const key = sameTitle(it.title);
      if (!key) continue;
      const at = tasks.findIndex(
        (t) =>
          sameTitle(t.title) === key &&
          (!t.source || t.source === d.id || t.source === d.name),
      );
      if (at >= 0) {
        if (it.done && tasks[at].status !== 'done') {
          tasks[at] = { ...tasks[at], status: 'done' };
          ticked++;
        }
        continue;
      }
      let k = tasks.length + 1;
      while (ids.has(`t${k}`)) k++;
      ids.add(`t${k}`);
      const t = {
        id: `t${k}`,
        title: it.title,
        status: it.done ? 'done' : it.waiting ? 'waiting' : 'todo',
        source: d.id,
      };
      const partner = it.partner || fromDoc;
      if (partner) t.partner = partner;
      if (it.due) t.due = it.due;
      else if (it.group) t.group = it.group;
      tasks.push(t);
      added++;
    }
  }
  return { plan: { ...plan, tasks }, added, ticked };
}

// What a calendar's agent reads of the documents feeding it, in characters
// (server/planEdit.js), and of how many.
export const AGENT_DOCS_ROOM = 80_000;
export const AGENT_DOCS_MAX = 12;
/** The documents feeding a calendar ({ id, name, text }) as its agent is
    sent them: in order, each whole while they fit in AGENT_DOCS_ROOM, the
    one that doesn't cut short. */
export function agentDocs(docs = []) {
  let room = AGENT_DOCS_ROOM;
  const out = [];
  for (const d of docs) {
    if (room < 200 || out.length === AGENT_DOCS_MAX) break;
    const text = String(d.text || '');
    const kept = text.length > room ? text.slice(0, room - 1) + '…' : text;
    out.push({
      id: String(d.id).slice(0, 80),
      name: String(d.name || '').slice(0, 200),
      text: kept,
    });
    room -= kept.length;
  }
  return out;
}

/** What a calendar or task list run reads beyond its prompt (a run's
    `context`): today's date, and the documents feeding its node, each
    whole with its name and node id, so what it takes from one can name
    where it came from. At most `max` characters. */
export function docsContext(docs, today, max) {
  const head = `Today is ${today}.`;
  if (!docs.length) return head;
  let out = `${head}\n\nThe documents connected to this node:`;
  for (const d of docs) {
    const open = `\n\n<document name="${String(d.name).replace(/"/g, '”')}" node="${d.id}">\n`;
    const room = max - out.length - open.length - 13;
    if (room < 200) break;
    const text = String(d.text || '');
    out +=
      open +
      (text.length > room ? text.slice(0, room - 1) + '…' : text) +
      '\n</document>';
  }
  return out.slice(0, max);
}
