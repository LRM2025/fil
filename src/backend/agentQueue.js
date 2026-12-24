import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

/* Messages typed while an agent is at work, kept as Codex and Claude Code
   keep them: Enter puts one in a queue above the box, sent in its turn once
   the agent is done; Steer (⌘↵, or a queued message's Steer) sends it into
   the work under way at the next step that can take one, ahead of the
   queue. Each agent says what those are for it (useAgentQueue): Design's
   agent reads a message steered in while the one before is still being read
   or priced again with it, as one (nothing's spent until it's approved);
   the 3D and Slides agents send it in place of the check they'd make next;
   a chat sends it the moment its reply is written. A queue is kept per
   thread in this browser; one left from an earlier visit waits for you to
   send it (held), so nothing is sent, or spent, unasked. */

const KEY = 'fil.agent.queue';
// Messages a thread keeps waiting, and threads kept.
export const MAX_QUEUED = 12;
const MAX_KEYS = 40;
// What goes with a message (its pictures, the layer it's about), kept
// across visits only while it's small.
const MAX_WITH = 24000;
const NONE = Object.freeze([]);

export const STEER_KEY = /Mac|iP(hone|ad|od)/.test(
  globalThis.navigator?.platform || '',
)
  ? '⌘↵'
  : 'Ctrl+↵';

const live = new Map();
const subs = new Map();
// The one panel sending each thread's queue, where two show it.
const senders = new Map();
let stored = null;
const storedAll = () => {
  if (stored) return stored;
  try {
    stored = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}') || {};
  } catch {
    stored = {};
  }
  return stored;
};
const small = (x) => {
  let w = null;
  try {
    w = x.with && JSON.stringify(x.with).length <= MAX_WITH ? x.with : null;
  } catch {
    w = null;
  }
  return {
    id: x.id,
    text: x.text,
    at: x.at,
    ...(x.steer ? { steer: true } : {}),
    ...(w ? { with: w } : {}),
  };
};

/** Thread `key`'s queue: [{ id, text, at, steer, held, with }], first to go
    first. Read from an earlier visit, each is held. */
export function queued(key) {
  if (!key) return NONE;
  if (!live.has(key))
    live.set(
      key,
      (storedAll()[key]?.items || []).map((x) => ({ ...x, held: true })),
    );
  return live.get(key);
}

/** Changes thread `key`'s queue (a list, or a function of it): shown at
    once wherever it's open, kept for the next visit. */
export function setQueued(key, next) {
  if (!key) return;
  const list = (typeof next === 'function' ? next(queued(key)) : next).slice(
    0,
    MAX_QUEUED,
  );
  live.set(key, list);
  const all = storedAll();
  if (list.length) all[key] = { items: list.map(small), t: Date.now() };
  else delete all[key];
  const keys = Object.keys(all);
  if (keys.length > MAX_KEYS)
    keys
      .sort((a, b) => (all[a].t || 0) - (all[b].t || 0))
      .slice(0, keys.length - MAX_KEYS)
      .forEach((k) => delete all[k]);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private window, or full: kept this visit only */
  }
  for (const fn of subs.get(key) || []) fn();
}

/** Whether thread `key`'s next message is steered (it goes before the
    agent's own next step: a check, say). */
export const steerNext = (key) => {
  const first = queued(key)[0];
  return !!first?.steer && !first.held;
};

/** Steered messages first (in the order steered), then the rest. */
export const ordered = (list) => [
  ...list.filter((x) => x.steer && !x.held),
  ...list.filter((x) => !(x.steer && !x.held)),
];

// How long a message sent has to be taken up (the agent at work) before
// the next may go anyway.
const TAKE_UP = 5000;
/** Where message `g`, just sent, stands with the agent `open` or not:
    'wait' (it's on it), 'soon' (not taken up yet: look again shortly) or
    'done' (the next may go). */
export function sentState(g, open, now = Date.now()) {
  if (!g) return 'done';
  if (g.waiting) return 'wait';
  if (!open) {
    g.seen = true;
    return 'wait';
  }
  return !g.seen && now - g.at < TAKE_UP ? 'soon' : 'done';
}
/** The message to send now: the first, unless it's held, once the agent
    is `free` (or `open`, for one steered). */
export function nextToSend(items, free, open) {
  const first = items[0];
  return first && !first.held && (free || (first.steer && open)) ? first : null;
}

/** The queue of thread `key` and its sending, for an agent's panel:
    - `free`: the agent is done with what it was doing (a request and the
      steps it takes after, as checks): the next message goes.
    - `open`: it can take a steered message now, between its steps, when
      that's sooner than `free` (by default, the same).
    - `send(item)`: sends it as if typed, with what went with it
      (`item.with`); resolves false when it wasn't taken (it's held, first,
      for you to send or edit).
    - `join(item)`: a message steered in while the request before it is
      still being read or priced, nothing spent: stops that one and returns
      what's sent in its place ({ text, with }: the two as one), or null.
    Returns { items, working, add, steer, take, remove }. */
export function useAgentQueue({ key, free, open = free, send, join = null }) {
  const subscribe = useCallback(
    (fn) => {
      if (!key) return () => {};
      if (!subs.has(key)) subs.set(key, new Set());
      subs.get(key).add(fn);
      return () => subs.get(key)?.delete(fn);
    },
    [key],
  );
  const items = useSyncExternalStore(subscribe, () => queued(key));
  const fresh = useRef({});
  fresh.current = { key, send, join };
  // The message just sent: until the agent has taken it up (it's at work,
  // then free again), the next one waits. A send the agent never took up
  // lets go after a few seconds.
  const going = useRef(null);
  const [, setTick] = useState(0);
  const me = useRef(null);
  me.current ||= {};
  useEffect(
    () => () => {
      for (const [k, v] of senders) if (v === me.current) senders.delete(k);
    },
    [],
  );
  useEffect(() => {
    for (const [k, v] of senders)
      if (v === me.current && k !== key) senders.delete(k);
    if (!key) return;
    if (!senders.has(key)) senders.set(key, me.current);
    if (senders.get(key) !== me.current) return;
    const g = going.current;
    const st = g?.key === key ? sentState(g, open) : 'done';
    if (st === 'wait') return;
    if (st === 'soon') {
      const t = setTimeout(() => setTick((n) => n + 1), 400);
      return () => clearTimeout(t);
    }
    going.current = null;
    const first = nextToSend(items, free, open);
    if (!first) return;
    const mine = { key, waiting: true, seen: false, at: 0 };
    going.current = mine;
    setQueued(key, (list) => list.filter((x) => x.id !== first.id));
    const settle = (ok) => {
      if (ok === false)
        setQueued(mine.key, (list) => [
          { ...first, held: true },
          ...list.filter((x) => x.id !== first.id),
        ]);
      if (going.current !== mine) return;
      mine.waiting = false;
      mine.at = Date.now();
      setTick((n) => n + 1);
    };
    Promise.resolve()
      .then(() => fresh.current.send(first))
      .then(settle, () => settle(false));
  });

  /** Message `text` (with what goes with it) queued, or steered. */
  const add = useCallback((text, w = null, { steer = false } = {}) => {
    const { key: k, join: joinIt } = fresh.current;
    const body = String(text || '').trim();
    if (!k || !body) return null;
    const x = {
      id: crypto.randomUUID(),
      text: body,
      at: new Date().toISOString(),
      ...(steer ? { steer: true } : {}),
      ...(w ? { with: w } : {}),
    };
    setQueued(k, (list) => ordered([...list, x]));
    if (steer && joinIt) {
      const as = joinIt(x);
      if (as)
        setQueued(k, (list) =>
          list.map((y) =>
            y.id === x.id
              ? { ...y, text: as.text, with: as.with ?? y.with }
              : y,
          ),
        );
    }
    return x;
  }, []);
  /** Queued message `id` steered: it goes at the agent's next step, ahead
      of the rest (one held is sent: now, when the agent is free). */
  const steer = useCallback((id) => {
    const { key: k, join: joinIt } = fresh.current;
    const x = queued(k).find((y) => y.id === id);
    if (!x) return;
    const now = { ...x, steer: true, held: false };
    setQueued(k, (list) => ordered(list.map((y) => (y.id === id ? now : y))));
    const as = joinIt?.(now);
    if (as)
      setQueued(k, (list) =>
        list.map((y) =>
          y.id === id ? { ...y, text: as.text, with: as.with ?? y.with } : y,
        ),
      );
  }, []);
  /** Queued message `id` taken out (to edit it in the box): returns it. */
  const take = useCallback((id) => {
    const k = fresh.current.key;
    const x = queued(k).find((y) => y.id === id) || null;
    if (x) setQueued(k, (list) => list.filter((y) => y.id !== id));
    return x;
  }, []);
  const remove = useCallback(
    (id) =>
      setQueued(fresh.current.key, (list) => list.filter((y) => y.id !== id)),
    [],
  );
  return { items, working: !free, add, steer, take, remove };
}

/** What Enter does in an agent's box: 'send' when it's free, else 'steer'
    with ⌘ (Ctrl), else 'queue'; null for a key that isn't a send. */
export function enterAction(e, working) {
  if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.nativeEvent?.isComposing)
    return null;
  if (!working) return 'send';
  return e.metaKey || e.ctrlKey ? 'steer' : 'queue';
}

/** Two messages' text as one, for a message steered into the one before. */
export const joinText = (a, b) =>
  `${String(a || '').trim()}\n\n${String(b || '').trim()}`.slice(0, 4000);
