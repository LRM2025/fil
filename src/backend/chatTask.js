/* A task in the canvas chat (ChatPanel.jsx): the person's message, then the steps the chat takes on its
   own after it. A step is one of Claude's replies and what its cards run
   (generations, a capture). Once nothing a step started is
   still running, Claude is shown what came of it in a "carry on" message
   (server/chat.js chatInput's `task`) and takes the next step, until it
   says it's done, needs the person, or the task's limits run out: its
   `budget`, in cents, and `steps` steps (approvals.js: $3 and 10 to start),
   each run within the chat's cap a run.

   It stops on its own when Claude is done, after a step that started
   nothing, when two steps in a row didn't work, when a step's runs have
   gone on for WAIT_MAX, and between steps at its limits (Continue gives it
   as much again). It waits, without ending, while a card waits for the
   person: a paid card not started (asking first, or above the cap or what
   the task has left), a capture, questions. Stop ends it at any
   step: nothing new starts, and what's running finishes. A message the
   person sends while it's going joins it as its next step.

   Who carries it on: the server, for a step it can follow (serverCarries:
   a message whose reply works with Fil's tools), with the chat open or closed (server/chatCarry.js, each minute,
   and at once when the open chat says a step is settled); the chat, for
   the rest (a step waiting on a capture), and for Continue, which carries on past where it ended. A step goes on
   from its reply once, whoever takes it (its plan.carried). The chat reads
   the steps the server took and where it ended a task (caughtUp); a task
   of the chat's own left going when the chat closed is paused, and
   Continue carries it on. Kept per chat and person in this browser. */

import { money } from '../data/money.js';
import { LOOP_STEPS, loopOf } from '../data/agentLoop.js';

// How long one step's runs may go on before the task stops.
export const WAIT_MAX = 20 * 60 * 1000;
// A planned node with no run this long after Generate waits on the person
// (its prompt's review asks first).
export const START_GRACE = 45 * 1000;
// Steps in a row that didn't work before it stops.
export const FAILS_MAX = 2;
// The words of a step the chat takes on its own.
export const CARRY = 'Carry on.';
// How long after something last happened in a step (its reply written,
// its plan made, its Run pressed) the server still takes the next one on
// its own (server/chatCarry.js); one left longer goes on with Continue.
export const SERVER_LOOK = 2 * 3600 * 1000;
// States a task is going in, and ones it ended in.
export const GOING = ['running', 'waiting'];
const CONTINUES = ['steps', 'budget', 'slow', 'paused', 'stopped'];
const KEY = 'fil.chat.task';
const KEEP = 50;

const clip = (t, max) => {
  const s = String(t ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};

/** A new task for the person's message `id` in chat `chat`: its words, and
    the limits it runs under. A message that asks for a loop (/loop, src/
    data/agentLoop.js) runs to the budget it gave (else `budget`), its steps
    up to LOOP_STEPS, as a `loop`. */
export function newTask({
  id,
  chat,
  by,
  words,
  budget,
  steps,
  now = Date.now(),
}) {
  const loop = loopOf(words);
  if (loop) {
    budget = loop.budget ?? budget;
    steps = LOOP_STEPS;
  }
  return {
    id,
    chat,
    by,
    words: clip(words, 500),
    budget,
    steps,
    base: { budget, steps },
    step: 1,
    state: 'running',
    why: '',
    fails: 0,
    ran: false,
    go: {},
    at: now,
    ...(loop ? { loop: true } : {}),
  };
}

/** What happens next, given the task and its newest step (`s`, read off the
    chat by ChatPanel.jsx stepOf):
    - reply: 'writing', 'done' or 'failed';
    - more: Claude said it goes on after this step;
    - started: the step started something (a run, a capture);
    - running: some of it is still going; since: ms it's been going;
    - waiting: what waits for the person ('' for nothing): a card's kind;
      `over` when it waits only for costing more than the task has left;
    - questions: it asked the person questions;
    - failed: everything it started didn't work;
    - stopped: the person declined what it would run next (an editor's
      agent, agentTask.js).
    A reply that failed may say why (`why`: 'run' for an editor's run).
    `left`: what the task has left, in cents; `hold`: what a reply holds.
    { move: 'wait' | 'carry' | 'end', state, why, fails }. */
export function nextMove(task, s, { left = Infinity, hold = 0 } = {}) {
  const fails = task.fails || 0;
  if (s.reply === 'writing')
    return { move: 'wait', state: 'running', why: '', fails };
  if (s.reply === 'failed')
    return { move: 'end', state: 'failed', why: s.why || 'reply', fails };
  if (s.stopped) return { move: 'end', state: 'stopped', why: '', fails };
  if (s.questions)
    return { move: 'wait', state: 'waiting', why: 'questions', fails };
  if (s.waiting)
    return s.over
      ? { move: 'end', state: 'budget', why: s.waiting, fails }
      : { move: 'wait', state: 'waiting', why: s.waiting, fails };
  if (s.running)
    return s.since > WAIT_MAX
      ? { move: 'end', state: 'slow', why: '', fails }
      : { move: 'wait', state: 'running', why: '', fails };
  if (!s.more || !s.started)
    return { move: 'end', state: 'done', why: '', fails: 0 };
  const now = s.failed ? fails + 1 : 0;
  if (now >= FAILS_MAX)
    return { move: 'end', state: 'failed', why: 'runs', fails: now };
  if (task.step >= task.steps)
    return { move: 'end', state: 'steps', why: '', fails: now };
  if (left < hold) return { move: 'end', state: 'budget', why: '', fails: now };
  return { move: 'carry', state: 'running', why: '', fails: now };
}

/** Whether the server carries on the task from reply `reply` to message
    `ask` (server/chatCarry.js): its reply works with Fil's tools
    (made.pay), and nothing in the step waits on what only the chat sees, a
    capture. Never an editor's agent's, whose edits the editor makes. */
export function serverCarries(ask, reply) {
  if (!ask?.made?.pay || !ask.author_id) return false;
  // An editor's agent's step: its edit is made in the editor, which takes
  // its next step itself (agentTask.js).
  if (ask.made.video || ask.made.model3d || ask.made.deck || ask.made.design)
    return false;
  return !reply?.plan?.capture;
}

/** Whether nothing has happened in message `m`'s step for longer than the
    server takes it on by itself (SERVER_LOOK). */
export const leftLong = (m, at = Date.now()) =>
  at - (Date.parse(m?.updated_at || m?.created_at) || 0) > SERVER_LOOK;

/** Task `task` with the steps the server took on its own since
    (server/chatCarry.js), from its messages `list` (its first and
    everything since): the newest step's number and limits, and, where the
    server ended it at a step (its reply's plan.carried.end), that end. A
    task paused here whose newest step the server carries goes on. The
    same task when nothing changed. A step Continue took over (`own`) is
    the chat's, and one left SERVER_LOOK goes on with Continue. */
export function caughtUp(task, list, at = Date.now()) {
  if (!task || !list.length) return task;
  const live = [...GOING, 'paused'].includes(task.state);
  let t = task;
  const step = list.findLast(
    (m) =>
      m.role === 'user' && m.made?.task?.carry && m.made.task.step > task.step,
  );
  if (step) {
    const k = step.made.task;
    t = {
      ...t,
      step: k.step,
      steps: Math.max(t.steps, k.of || 0),
      fails: k.fails || 0,
      ...(task.state !== 'stopped' ? { state: 'running', why: '' } : {}),
    };
  }
  const last = list.at(-1);
  const end =
    last.role === 'assistant' && last.id !== t.own
      ? last.plan?.carried?.end
      : null;
  if (end && (live || step) && t.state !== 'stopped')
    return t.state === end
      ? t
      : { ...t, state: end, why: last.plan.carried.why || '' };
  // (Its newest step's message, the reply on its way, or the reply.)
  if (
    t.state === 'paused' &&
    !leftLong(last, at) &&
    serverCarries(
      list.findLast((m) => m.role === 'user'),
      last.role === 'user' ? null : last,
    )
  )
    t = { ...t, state: 'running', why: '' };
  return t;
}

/** Whether a task that ended this way can be carried on. */
export const continues = (task) => !!task && CONTINUES.includes(task.state);

/** The task carried on by Continue: past its limits, as much again. */
export function resumed(task, spent = 0) {
  const t = { ...task, state: 'running', why: '', fails: 0 };
  if (task.state === 'steps') t.steps = task.step + task.base.steps;
  if (task.state === 'budget')
    t.budget = Math.max(task.budget, spent) + task.base.budget;
  return t;
}

const WAITS = {
  questions: 'Waiting for your answers',
  plan: 'Waiting for you to start it',
  capture: 'Waiting for you to start the capture',
  review: 'Waiting on its prompt’s review',
  // An editor's agent (agentTask.js).
  run: 'Waiting for you to start its run',
  captions: 'Waiting for your OK on captions',
  tighten: 'Waiting for you to check the cuts',
  approval: 'Waiting for your OK on its price',
  over: 'Waiting for your OK: it costs more than the task has left',
  build: 'Waiting for you to build its plan',
  directions: 'Waiting for you to pick a direction',
};
/** The task bar's words: what it's doing and what it spent (`spent`). */
export function taskLine(task, spent = 0) {
  // (A loop goes to its budget: its steps are only a limit.)
  const of = task.loop
    ? `step ${task.step}`
    : `step ${task.step} of ${task.steps}`;
  const paid = money(Math.round(spent));
  const share = `${paid} of ${money(task.budget)}`;
  switch (task.state) {
    case 'running':
      return `${task.loop ? 'Looping' : 'Working'} · ${of} · ${share}`;
    case 'waiting':
      return `${WAITS[task.why] || 'Waiting for you'} · ${of} · ${share}`;
    case 'done':
      return `Done in ${task.step} ${task.step === 1 ? 'step' : 'steps'} · ${paid}`;
    case 'steps':
      return `Stopped after ${task.step} steps · ${share}`;
    case 'budget':
      return `Stopped at ${task.loop ? 'the loop’s' : 'its'} budget · ${share}`;
    case 'stopped':
      return `Stopped at ${of} · ${paid}`;
    case 'slow':
      return `Stopped: step ${task.step}’s runs went on for 20 minutes`;
    case 'paused':
      return `Paused at ${of} · ${share}`;
    case 'failed':
      return task.why === 'reply'
        ? 'Stopped: the reply couldn’t be finished'
        : task.why === 'run'
          ? 'Stopped: its edit didn’t work'
          : 'Stopped: two steps in a row didn’t work';
    default:
      return '';
  }
}

/* ---------- kept ---------- */

const keyOf = (chat, by) => `${by || ''}:${chat || ''}`;
function all() {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) || 'null');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
/** Chat `chat`'s task for person `by`, as kept; one left going when the
    chat closed is paused (caughtUp sets it going again when the server
    carries it on). */
export function taskOf(chat, by) {
  const t = all()[keyOf(chat, by)];
  if (!t || typeof t !== 'object' || !t.id) return null;
  return GOING.includes(t.state) ? { ...t, state: 'paused', why: '' } : t;
}
/** Keeps `task` (null forgets chat `chat`'s for `by`). */
export function keepTask(task, chat = task?.chat, by = task?.by) {
  const v = all();
  if (task) v[keyOf(chat, by)] = { ...task, kept: Date.now() };
  else delete v[keyOf(chat, by)];
  const kept = Object.fromEntries(
    Object.entries(v)
      .sort((a, b) => (b[1].kept || 0) - (a[1].kept || 0))
      .slice(0, KEEP),
  );
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(kept));
  } catch {
    /* private window */
  }
}
