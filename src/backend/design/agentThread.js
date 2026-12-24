import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../authContext.js';
import {
  approvalOf,
  designChat,
  loopApproval,
  startsUnasked,
} from '../approvals.js';

/* The Design agent's turns that leave nothing on the server, kept per file
   in this browser: the questions it answered, the requests that didn't make
   an edit (canceled, failed, couldn't start), the new pages of the site it
   made (each a page of its own, by its node `page`) and those it deleted
   (`removed`, or why it couldn't: `error`), the pictures and videos asked
   for alone (their runs are on the canvas: kept by run), and whether the
   Agent panel was open. Edits that ran come back from the file's version
   history; these would vanish when the file closes. Plans written in plan mode
   keep with the answers (`plan`); the directions compared for a change
   (`variants`: their runs, and the one used) and what the look at each edit's
   result saw (`looks`, by run) are kept too. Keyed by the file's key in Design
   (its canvas node, else the file). And how a message is canceled while it's
   read and priced, and a run once it's started. */

const KEY = 'fil.design.thread';
// Files kept, the most recently used; turns of each kind per file.
const MAX_FILES = 40;
const MAX_TURNS = 30;

// What's shown this session, by file (thumbs and all), over what's stored.
const live = new Map();
const subs = new Map();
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
const cut = (s, n) => {
  const t = String(s ?? '');
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
/** What went with a message, as its bubble shows it and as it's sent again
    (the layer's text for the agent; a picture's thumb is looked up again;
    a wired picture it looked at stays one, for Try again to look again). */
const ctxOf = (ctx) =>
  ctx
    ? {
        layer: ctx.layer
          ? {
              id: ctx.layer.id ?? null,
              name: cut(ctx.layer.name, 80),
              path: cut(ctx.layer.path, 300),
              text: cut(ctx.layer.text, 2500),
            }
          : null,
        pics: (ctx.pics || []).slice(0, 16).map((p) => ({
          id: p.id,
          name: cut(p.name, 80),
          ...(p.attached ? { attached: true } : {}),
          ...(p.looked ? { looked: true } : {}),
        })),
      }
    : null;
/** A picture or video asked for alone, as its row shows it: its run (its
    state and picture, read from the canvas) and where it went. */
const itemOf = (x) => ({
  mark: x.mark,
  kind: x.kind,
  name: cut(x.name, 120),
  model: { name: cut(x.model?.name, 80) },
  ...(x.jobId ? { jobId: x.jobId } : {}),
  ...(x.error ? { error: cut(x.error, 600) } : {}),
  ...(x.placed ? { placed: true } : {}),
  ...(x.lost ? { lost: true } : {}),
});
/** The skills and links the agent read, as its card says them. */
const readOf = (list) =>
  list.slice(0, 4).map((r) => ({
    kind: r.kind === 'url' ? 'url' : 'skill',
    name: cut(r.name, 300),
    ...(r.file ? { file: cut(r.file, 300) } : {}),
  }));
/** A plan as its card shows it and as it's built. */
const planOf = (p) => ({
  summary: cut(p.summary, 240),
  steps: (p.steps || [])
    .slice(0, 8)
    .map((x) => ({ title: cut(x.title, 80), detail: cut(x.detail, 400) })),
  questions: (p.questions || []).slice(0, 2).map((q) => cut(q, 200)),
});
const small = {
  answers: (a) => ({
    key: a.key,
    prompt: cut(a.prompt, 4000),
    reply: cut(a.reply, 8000),
    ...(a.open ? { open: cut(a.open, 20) } : {}),
    // The skills and links it read to answer (agentReply.js readList).
    ...(a.read?.length ? { read: readOf(a.read) } : {}),
    ...(a.plan ? { plan: planOf(a.plan) } : {}),
    ...(a.built ? { built: true } : {}),
    at: a.at,
    ctx: ctxOf(a.ctx),
  }),
  missed: (m) => ({
    jobId: m.jobId,
    prompt: cut(m.prompt, 4000),
    why: cut(m.why, 600),
    ...(m.canceled ? { canceled: true } : {}),
    ...(m.answer ? { answer: true } : {}),
    ...(m.plain ? { plain: true } : {}),
    at: m.at || null,
    ctx: ctxOf(m.ctx),
  }),
  pages: (p) => ({
    key: p.key,
    prompt: cut(p.prompt, 4000),
    at: p.at || null,
    name: cut(p.name, 80),
    page: p.page || null,
    jobId: p.jobId || null,
    model: cut(p.model, 80),
    ...(p.about ? { about: cut(p.about, 1500) } : {}),
    ...(p.read?.length ? { read: readOf(p.read) } : {}),
    ...(p.removed ? { removed: true } : {}),
    ...(p.error ? { error: cut(p.error, 600) } : {}),
    ...(p.also
      ? {
          also: {
            text: cut(p.also.text, 600),
            on: cut(p.also.on, 80),
            key: p.also.key || null,
            here: !!p.also.here,
          },
        }
      : {}),
    approved: p.approved
      ? {
          minimum: p.approved.minimum,
          maximum: p.approved.maximum,
          source: p.approved.source || null,
        }
      : null,
    ctx: ctxOf(p.ctx),
  }),
  // Messages a new page left for this file's agent (its footer's link, a
  // change asked for here with it), sent once the agent is free.
  next: (x) => ({
    prompt: cut(x.prompt, 4000),
    at: x.at || null,
    from: cut(x.from, 80),
  }),
  // Directions compared for one change: each its run, name and brief; the
  // one used, or none (put away).
  variants: (v) => ({
    key: v.key,
    prompt: cut(v.prompt, 4000),
    at: v.at || null,
    from: v.from || null,
    model: cut(v.model, 80),
    list: (v.list || []).slice(0, 4).map((x) => ({
      jobId: x.jobId,
      name: cut(x.name, 40),
      brief: cut(x.brief, 700),
    })),
    ...(v.picked ? { picked: v.picked } : {}),
    ...(v.closed ? { closed: true } : {}),
    approved: v.approved
      ? {
          minimum: v.approved.minimum,
          maximum: v.approved.maximum,
          source: v.approved.source || null,
          variants: v.approved.variants || null,
        }
      : null,
    ctx: ctxOf(v.ctx),
  }),
  // What the look at an edit's result saw (agentPlan.js), by run.
  looks: (l) => ({
    jobId: l.jobId,
    at: l.at || null,
    ...(l.ok ? { ok: true } : {}),
    ...(l.summary ? { summary: cut(l.summary, 240) } : {}),
    issues: (l.issues || []).slice(0, 5).map((x) => cut(x, 200)),
    ...(l.fix ? { fix: cut(l.fix, 1500) } : {}),
    ...(l.error ? { error: cut(l.error, 300) } : {}),
    ...(l.fixed ? { fixed: true } : {}),
    ...(l.left?.length
      ? { left: l.left.slice(0, 5).map((x) => cut(x, 200)) }
      : {}),
  }),
  media: (m) => ({
    key: m.key,
    prompt: cut(m.prompt, 4000),
    at: m.at || null,
    approved: m.approved
      ? {
          minimum: m.approved.minimum,
          maximum: m.approved.maximum,
          source: m.approved.source || null,
          media: m.approved.media,
        }
      : null,
    items: (m.items || []).slice(0, 12).map(itemOf),
    ctx: ctxOf(m.ctx),
  }),
};
const FIELDS = Object.keys(small);

/** File `key`'s kept turns: { answers, missed, pages, next, variants, looks, media, panel }. */
export function keptThread(key) {
  if (!key)
    return {
      answers: [],
      missed: [],
      pages: [],
      next: [],
      variants: [],
      looks: [],
      media: [],
      panel: null,
    };
  const r = live.get(key) || storedAll()[key] || {};
  return {
    answers: r.answers || [],
    missed: r.missed || [],
    pages: r.pages || [],
    next: r.next || [],
    variants: r.variants || [],
    looks: r.looks || [],
    media: r.media || [],
    panel: r.panel || null,
  };
}

/** Keeps `patch` ({ answers, missed, pages, media, panel }) for file `key`: shown
    at once wherever it's open, stored for when it opens again. */
export function keepThread(key, patch) {
  if (!key) return;
  const next = { ...keptThread(key), ...patch };
  for (const f of FIELDS) next[f] = next[f].slice(-MAX_TURNS);
  live.set(key, next);
  const all = storedAll();
  all[key] = {
    ...Object.fromEntries(FIELDS.map((f) => [f, next[f].map(small[f])])),
    ...(next.panel ? { panel: next.panel } : {}),
    t: Date.now(),
  };
  const keys = Object.keys(all);
  if (keys.length > MAX_FILES)
    keys
      .sort((a, b) => (all[a].t || 0) - (all[b].t || 0))
      .slice(0, keys.length - MAX_FILES)
      .forEach((k) => delete all[k]);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private window, or full: kept this session only */
  }
  for (const fn of subs.get(key) || []) fn();
}

/** One kind of file `key`'s kept turns ('answers', 'missed', 'pages', 'sites', 'variants', 'looks' or 'media'), as state:
    `set` takes a list or a function of the list, and keeps it even once
    the editor has closed (an answer that comes back after). */
export function useKept(key, field) {
  const [value, setValue] = useState(() => keptThread(key)[field]);
  const keyRef = useRef(key);
  keyRef.current = key;
  useEffect(() => {
    const fn = () => setValue(keptThread(key)[field]);
    fn();
    if (!key) return;
    if (!subs.has(key)) subs.set(key, new Set());
    subs.get(key).add(fn);
    return () => subs.get(key)?.delete(fn);
  }, [key, field]);
  const set = useCallback(
    (v) => {
      const k = keyRef.current;
      const was = keptThread(k)[field];
      const next = typeof v === 'function' ? v(was) : v;
      if (k) keepThread(k, { [field]: next });
      else setValue(next);
    },
    [field],
  );
  return [value, set];
}

/** The pictures and videos asked for alone that an editor's thread shows,
    each { key, prompt, at, ctx, approved, items }: those `kept` from before
    it opened, then its own (`made`). One of those from before that hadn't
    gone in is on the canvas beside the file (it goes in only while the file
    is open); they're marked `before`. */
export function mediaShown(kept, made) {
  const mine = new Set(made.map((m) => m.key));
  const before = kept
    .filter((m) => !mine.has(m.key))
    .map((m) => ({
      ...m,
      before: true,
      items: m.items.map((x) =>
        x.placed || x.error ? x : { ...x, lost: true },
      ),
    }));
  return before.length ? [...before, ...made] : made;
}

/** Keeps the requests in an editor's `made` that are pictures and videos
    alone, once approved, for file `key`: each as it is now (its runs,
    where they went), the others kept left as they were. */
export function keepMedia(key, made) {
  const was = keptThread(key).media;
  const fresh = made.filter((m) => !m.edit && m.approved && !was.includes(m));
  if (!key || !fresh.length) return;
  const next = was.map((m) => fresh.find((f) => f.key === m.key) || m);
  keepThread(key, {
    media: [...next, ...fresh.filter((f) => !was.some((m) => m.key === f.key))],
  });
}

/** File `key`'s pictures and videos asked for alone: [what its thread
    shows (mediaShown), keep(made)], `keep` as keepMedia (even once the
    editor has closed: a run that starts after). */
export function useKeptMedia(key, made) {
  const [kept] = useKept(key, 'media');
  const keyRef = useRef(key);
  keyRef.current = key;
  const keep = useCallback((list) => keepMedia(keyRef.current, list), []);
  const shown = useMemo(() => mediaShown(kept, made), [kept, made]);
  return [shown, keep];
}

/** A message being read and priced, which can be canceled until it's
    approved: `step(promise)` waits for it, or throws at once once
    canceled; `cancel()` says whether it could be. */
export function agentTurn() {
  const why = Object.assign(new Error('Canceled before it ran.'), {
    canceled: true,
  });
  let stop;
  const stopped = new Promise((_, reject) => {
    stop = reject;
  });
  // Never left unhandled when nothing waits on it.
  stopped.catch(() => {});
  const turn = {
    canceled: false,
    locked: false,
    step: (p) =>
      turn.canceled ? Promise.reject(why) : Promise.race([p, stopped]),
    /** From here it can't be: what it costs was approved. */
    lock() {
      turn.locked = true;
    },
    cancel() {
      if (turn.locked || turn.canceled) return false;
      turn.canceled = true;
      stop(why);
      return true;
    },
  };
  return turn;
}

/** `ctx` with the pictures wired into the node that its run looks at
    (`look`, their ids, as the planner chose them) after those attached to
    the message, in place of any an earlier try looked at. */
export function withLooked(ctx, look = []) {
  const pics = (ctx?.pics || []).filter((p) => !p.looked);
  const add = (look || [])
    .filter((id) => !pics.some((p) => p.id === id))
    .map((id) => ({ id, looked: true }));
  return { ...(ctx || { layer: null }), pics: [...pics, ...add] };
}

/** A run's cost, asked in the agent's thread rather than a dialog:
    `ask(q)` ({ maximum, source, prompt, model, left }) shows it and
    resolves with the answer; `asking` is the one open (with its `answer`).
    Once paid runs are on auto for the page's thread, `chat` (approvals.js:
    a yes kept for it, or auto in every chat), a paid run's resolves 'auto'
    at once, unasked, within the most a run may hold and what its task has
    left (`q.left`). The editor holds it, so it outlives the Agent tab being
    put away; an editor that closes declines it. */
export function useApproval(thread) {
  const user = useAuth()?.user;
  const chat = designChat(thread);
  const [asking, setAsking] = useState(null);
  const open = useRef(null);
  const alive = useRef(true);
  const here = useRef({ user, chat });
  here.current = { user, chat };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      open.current?.(false);
    };
  }, []);
  const ask = useCallback(
    (q) =>
      new Promise((resolve) => {
        // Asked once the editor has closed: no.
        if (!alive.current) return resolve(false);
        open.current?.(false);
        const { user, chat } = here.current;
        // (In a loop, its budget is the OK: approvals.js loopApproval.)
        if (
          startsUnasked(
            q,
            loopApproval(approvalOf(user, chat), q.loop),
            q.left ?? Infinity,
          )
        )
          return resolve('auto');
        const answer = (yes) => {
          if (open.current !== answer) return;
          open.current = null;
          setAsking(null);
          resolve(!!yes);
        };
        open.current = answer;
        setAsking({ ...q, chat: here.current.chat, answer });
      }),
    [],
  );
  return { asking, ask, chat };
}

/** What goes with a message steered into the one before it (agentQueue.js):
    that one's layer, and the pictures attached to either. */
export function joinCtx(was, add) {
  if (!was) return add || null;
  const pics = [...(was.pics || [])];
  for (const p of add?.pics || [])
    if (!pics.some((q) => q.id === p.id)) pics.push(p);
  return { ...was, pics };
}

/** Asks to stop run `jobId` (`setRun` is the editor's run state): it shows
    Canceling… until the run says it's canceled. A model that can't stop a
    run once it's started says so, and its Cancel goes. */
export async function stopRun(agent, jobId, setRun) {
  const mine = (fn) => setRun((r) => (r?.jobId === jobId ? fn(r) : r));
  mine((r) => ({ ...r, canceling: true, stopWhy: '' }));
  try {
    await agent.cancel(jobId);
  } catch (e) {
    const cant = /cannot cancel/i.test(e?.message || '');
    mine((r) => ({
      ...r,
      canceling: false,
      cantStop: cant,
      stopWhy: cant ? '' : e?.message || 'It couldn’t be canceled. Try again.',
    }));
  }
}
