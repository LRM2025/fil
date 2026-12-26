import { useEffect, useRef, useState } from 'react';
import { accountApprovals } from './approvals.js';
import {
  GOING,
  continues,
  keepTask,
  newTask,
  nextMove,
  resumed,
  taskOf,
} from './chatTask.js';

/* A task in an editor's agent (the Design agent, and the Agent tabs of the
   3D, Slides and video editors), worked through as the canvas chat works
   through one (chatTask.js, whose steps, limits, waits and ends these
   share). The person's message is its first step; once what a step did is
   in (its changes made, the runs it started done), the agent looks at what
   came of it and takes the next step on its own, until it's done, needs
   the person, or the task's limits run out: the budget and
   steps a task (Settings › Agents, approvals.js). What waits for the
   person (a paid run not started, captions, a capture) holds the task
   until they answer.

   Each agent says where its newest step is (`stepOf`), what the task has
   spent (`spentOf`) and how it takes the next step (`carry`); this keeps
   the task, per thread and person in this browser (one left going when the
   editor closed comes back paused, and Continue carries it on), and
   drives it. A message steered in (agentQueue.js) goes in place of the
   step it would take (`steered`), as the task's next step; one queued
   waits until the task is done, or waits for the person. */

// How often a going task is looked at again (a step's runs can go on too
// long).
const TICK = 30000;

const GONE = ['failed', 'canceled', 'cancelled', 'unknown'];
/** What reply `m` has spent, from its run (`job`, which shares its id):
    what it holds while it's written, then what it used (nothing when it
    failed before Claude worked on it); `price`, what it holds before its
    run is read. */
export function replySpent(m, job, price = 0) {
  if (m.status === 'failed' || GONE.includes(job?.status))
    return ['failed', 'completed'].includes(job?.status) ? job.credits || 0 : 0;
  return (
    job?.credits ?? (['thinking', 'writing'].includes(m.status) ? price : 0)
  );
}

/** What a message tells the server of the task it's a step of
    (server/chat.js taskInput): its step, its steps at most and what
    it has left, in cents. */
export const stepInfo = (t, spent = 0) => ({
  step: t.step,
  of: Math.max(t.steps, t.step),
  left: Math.max(0, Math.floor(t.budget - spent)),
  ...(t.loop ? { loop: true } : {}),
});

/** What task `t` does next, given its newest step `s` (stepOf's, with
    `since`), what it has `spent`, what a step `hold`s at least, whether a
    message was `steered` in and whether Continue `allowed` a step not made
    here: null (nothing changes), { set } (the task as it is now), or
    { carry, info, back } (the task as it goes on, what its next message
    tells the server, and the task stopped, should that message not go). */
export function driveTask(
  t,
  s,
  { spent = 0, hold = 0, steered = false, allowed = false } = {},
) {
  const ran = t.ran || !!s.started;
  const next = nextMove(t, s, { left: t.budget - spent, hold });
  if (next.move === 'carry') {
    // A message steered in goes in its place, as the task's next step.
    if (steered) return null;
    // Made before this visit, or not here: carried on only by Continue.
    if (s.own === false && !allowed)
      return { set: { ...t, state: 'paused', why: '', ran } };
    const n = {
      ...t,
      step: t.step + 1,
      state: 'running',
      why: '',
      fails: next.fails,
      ran,
      seen: false,
    };
    return {
      carry: n,
      info: { ...stepInfo(n, spent), carry: true, words: t.words },
      back: { ...t, state: 'stopped', why: '', fails: next.fails, ran },
    };
  }
  if (
    next.state !== t.state ||
    next.why !== t.why ||
    next.fails !== t.fails ||
    ran !== t.ran
  )
    return {
      set: { ...t, state: next.state, why: next.why, fails: next.fails, ran },
    };
  return null;
}

/** The task a message of the person's (`id`, its `words`) is a step of:
    the one going on or paused (`was`) takes it as its next step, else it
    starts one in thread `key` for person `by` with the account's `limits`
    ({ task, steps }: accountApprovals). */
export function joinTask(was, { id, key, by, words, limits }) {
  if (was && [...GOING, 'paused'].includes(was.state))
    return {
      ...was,
      step: was.step + 1,
      state: 'running',
      why: '',
      seen: false,
    };
  return newTask({
    id,
    chat: key,
    by,
    words,
    budget: limits.task,
    steps: limits.steps,
  });
}

/** Thread `key`'s task for `user`, and its driving:
    - `stepOf(task)`: where its newest step is, as chatTask.js nextMove
      reads it (`reply`, `more`, `started`, `running`, `waiting`, `over`,
      `failed`, `stopped`), with `id` (its reply's, one step each) and
      `own` (false: not made here, so carried on only by Continue); null
      while there's nothing to look at yet (its message not answered).
    - `spentOf(task)`: what it has spent so far, held runs at their most.
    - `carry(next, info, step)`: takes step `next` (the task as it goes on)
      on its own, sending `info` (stepInfo, `carry`, the words asked) with
      its message; resolves false when it couldn't (the task stops).
    - `hold`: what a step holds at least (a reply's most), or a function
      of the task: with less left, it stops at its budget.
    - `busy`: a message on its way (nothing's looked at until it's sent).
    - `steered`: a message steered in goes next instead.
    Returns { task, going, left, spent, begin, stop, resume, close, now,
    put, start }: `now()` the task as it is this moment, `put(f)` it changed
    by `f` (what it ran, say), `start(t)` task `t` in its place, with limits
    of its own (a 3D run asked for from the canvas). */
export function useAgentTask({
  key,
  user,
  stepOf,
  spentOf,
  carry,
  hold = 0,
  busy = false,
  steered = false,
}) {
  const by = user?.id || '';
  const [task, setNow] = useState(() => (key ? taskOf(key, by) : null));
  const ref = useRef(task);
  const set = (t) => {
    ref.current = t;
    setNow(t);
    if (key) keepTask(t, key, by);
  };
  useEffect(() => {
    const t = key ? taskOf(key, by) : null;
    ref.current = t;
    setNow(t);
  }, [key, by]);
  const live = useRef({});
  live.current = { stepOf, spentOf, carry, hold, busy, steered };
  // When each step's reply was in (its runs' time is from then), the steps
  // carried on from, those Continue carries on though they weren't made
  // here, and the step looked at last.
  const doneAt = useRef(new Map());
  const carried = useRef(new Set());
  const allowed = useRef(new Set());
  const last = useRef(null);
  // Continue on a step not looked at yet this visit (a task that came back
  // paused): the next one looked at is carried on.
  const force = useRef(false);
  const [, tick] = useState(0);
  const going = !!task && GOING.includes(task.state);
  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => tick((n) => n + 1), TICK);
    return () => clearInterval(t);
  }, [going]);
  // The newest step: once it's settled, the agent carries on, waits for
  // the person, or ends the task (chatTask.js nextMove).
  useEffect(() => {
    const t = ref.current;
    const { stepOf, spentOf, carry, hold, busy, steered } = live.current;
    if (!t || !GOING.includes(t.state) || busy) return;
    const s = stepOf(t);
    // Nothing to look at yet, or the step it carried on from is still the
    // newest (its message on its way).
    if (!s || (s.id && carried.current.has(s.id))) return;
    last.current = s.id || null;
    if (force.current && s.id) {
      force.current = false;
      allowed.current.add(s.id);
    }
    if (s.reply !== 'writing' && s.id && !doneAt.current.has(s.id))
      doneAt.current.set(s.id, Date.now());
    const since = Date.now() - (doneAt.current.get(s.id) ?? Date.now());
    const spent = spentOf(t);
    const go = driveTask(
      t,
      { ...s, since },
      {
        spent,
        hold: typeof hold === 'function' ? hold(t) : hold,
        steered,
        allowed: allowed.current.has(s.id),
      },
    );
    if (go?.set) return set(go.set);
    if (!go?.carry) return;
    carried.current.add(s.id);
    const n = go.carry;
    set(n);
    Promise.resolve(carry(n, go.info, s))
      .catch(() => false)
      .then((ok) => {
        if (ok === false && ref.current === n) set(go.back);
      });
  });
  const spent = task ? spentOf(task) : 0;
  /** A message the person sends, `id`, with its words: the task going on
      (or paused) takes it as its next step, else it starts one with the
      account's limits. Returns the task, { info } to send with it, and
      `undo` for when it wasn't sent. */
  const begin = ({ id, words }) => {
    const was = ref.current;
    const t = joinTask(was, {
      id,
      key,
      by,
      words,
      limits: accountApprovals(user),
    });
    set(t);
    return {
      task: t,
      info: stepInfo(t, t.id === was?.id ? live.current.spentOf(t) : 0),
      undo: () => ref.current === t && set(was || null),
    };
  };
  // Stop: no step after this one starts; what's running finishes.
  const stop = () => {
    const t = ref.current;
    if (t && GOING.includes(t.state)) set({ ...t, state: 'stopped', why: '' });
  };
  // Continue: past a limit, as much again; paused or stopped, from where
  // it was (a step not made here too).
  const resume = () => {
    const t = ref.current;
    if (!continues(t)) return;
    const id = last.current;
    if (id) {
      allowed.current.add(id);
      carried.current.delete(id);
      doneAt.current.set(id, Date.now());
    }
    force.current = true;
    set(resumed(t, live.current.spentOf(t)));
  };
  const close = () => {
    const t = ref.current;
    if (t) set({ ...t, seen: true });
  };
  const now = () => ref.current;
  const put = (f) => ref.current && set(f(ref.current));
  return {
    task,
    going,
    left: going ? task.budget - spent : Infinity,
    spent,
    begin,
    stop,
    resume,
    close,
    now,
    put,
    start: set,
  };
}
