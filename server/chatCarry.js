import { randomUUID } from 'node:crypto';
import { take, updateJob, uuid } from './jobs.js';
import { canEdit } from './canvasAccess.js';
import { providers } from './providers.js';
import { accountApprovals } from '../src/backend/approvals.js';
import { LOOP_RUN_MOST } from '../src/data/agentLoop.js';
import {
  CARRY,
  SERVER_LOOK,
  START_GRACE,
  nextMove,
  serverCarries,
} from '../src/backend/chatTask.js';
import {
  CHAT_MODEL,
  MAX_MENTIONS,
  claimStep,
  reserveReply,
  runOnCanvas,
  start,
  toolCredits,
  unclaimStep,
} from './chat.js';

/* A canvas chat's task (src/backend/chatTask.js) going on by itself on the
   server, as Claude Code keeps working on one task with nobody watching,
   the chat open or closed. Once a step has settled (the runs its plan's
   nodes and its tools started have ended, chatAgent.js plan.agent.started;
   or it did its work with no runs) and Claude said there's more
   (plan.more), the server takes the step the chat took itself before: the
   "Carry on." message, with the nodes the step made or ran mentioned so
   Claude sees them, its task in made.task as the chat writes it; then the
   next reply, started as the chat action does (chat.js handleChat).

   Where a task stands is on its messages: each step's message keeps its
   task (made.task: its step, its steps at most, the cents it has left,
   the words the person asked with, and steps in a row that didn't work),
   and each step's reply what came of it (plan.carried: the message that
   went on from it, or where the task ended there and why), which the chat
   reads (chatTask.js caughtUp). Its limits are the person's own: their
   account's word (approvals.js accountApprovals) at the task's first
   step, and as much again each time they press Continue.

   It stops as the chat does (chatTask.js nextMove): Claude says it's done
   or a step started nothing, its steps or its budget are used, two steps
   in a row didn't work, or a step's runs went on for 20 minutes; and it
   waits while a step waits for the person (a plan not made, a run kept for
   their Run, questions). Stop ends it at the step it's on (chatCarry
   'stop').

   Looked at each minute (server/local/upkeep.js), over the
   chats with something new in the last LOOK_MS (a reply, a plan made, a
   Run pressed), and at once when the open chat sees a step settle
   (chatCarry 'go'). A step goes on once, whoever takes it (claimStep). No
   table of its own: the chats' messages and runs say it all. */

// Chats looked at: those with something new this recently, newest first,
// at most CHATS a minute, read BATCH at a time.
const LOOK_MS = SERVER_LOOK;
const CHATS = 150;
const BATCH = 50;
// A step's reply this old, at most (its runs are waited for 20 minutes).
const STEP_MS = 24 * 3600 * 1000;
// How long a settled step waits for the open chat (a message queued there
// goes in its place) before the minute's look takes it.
export const GRACE_MS = 30 * 1000;
// Messages read back for the words a task was asked with.
const BACK = 30;
const ACTIVE = ['submitting', 'queued', 'in_progress', 'saving'];
// Runs that cost nothing.
const REFUNDED = ['failed', 'nsfw', 'canceled'];
// What a plan's nodes are (ChatPanel.jsx madeBy).
const GENS = ['image', 'video', '3d', 'code', 'audio'];

const iso = (ms) => new Date(ms).toISOString();
const clip = (t, max) => {
  const s = String(t ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};
// The chat's tables aren't there.
const missing = (e) =>
  ['42P01', 'PGRST205', 'PGRST202', '42703', 'PGRST204', '42883'].includes(
    e?.code,
  );
const jobsOf = (c) => c?.jobs || (c?.jobId ? [c.jobId] : []);
const mayChat = () => !!providers().anthropic;

/** The generation nodes plan Prompt node `prompt` feeds on canvas
    `canvasId` (ChatPanel.jsx madeBy); none when the prompt has gone. */
async function planNodes(admin, canvasId, prompt) {
  const edges = take(
    await admin
      .from('canvas_items')
      .select('content')
      .eq('canvas_id', canvasId)
      .eq('deleted', false)
      .eq('content->>type', 'edge')
      .eq('content->>from', prompt)
      .limit(500),
  );
  const to = [...new Set(edges.map((e) => e.content?.to).filter(uuid))];
  const rows = take(
    await admin
      .from('canvas_items')
      .select('id,content')
      .eq('canvas_id', canvasId)
      .eq('deleted', false)
      .in('id', [prompt, ...to]),
  );
  if (!rows.some((r) => r.id === prompt)) return [];
  return rows.filter((r) => r.id !== prompt && GENS.includes(r.content?.type));
}

/** Where reply `reply`'s step stands at `at`, read as the open chat reads
    it (ChatPanel.jsx stepOf), for nextMove: { s, made, cost, settled }:
    `made` the nodes it made or ran, `cost` the cents it and its runs
    spent (the most they may, while they run), `settled` when the last of it ended. Steps
    with what only the chat sees are the chat's own (serverCarries). */
export async function stepOfReply(admin, reply, canvasId, at = Date.now()) {
  const p = reply.plan || {};
  const s = {
    reply: 'done',
    more: !!p.more,
    started: false,
    running: false,
    waiting: '',
    over: false,
    questions: !!p.questions?.length,
    failed: false,
    since: 0,
  };
  // Since it was written, its plan made, or its Run pressed.
  const from = Math.max(
    Date.parse(reply.updated_at) || 0,
    Date.parse(reply.applied_at) || 0,
  );
  const nodes = [];
  let young = false;
  // A plan: its nodes' runs, once it's made.
  if (p.options?.length && p.from !== 'canvas') {
    if (!reply.made?.prompt) s.waiting ||= 'plan';
    else {
      // Made moments ago: its nodes are on their way to the canvas.
      young =
        at - (Date.parse(reply.applied_at || reply.updated_at) || 0) <
        START_GRACE;
      nodes.push(
        ...(await planNodes(admin, canvasId, reply.made.prompt)).map((n) => ({
          id: n.id,
          jobs: jobsOf(n.content),
        })),
      );
      if (!nodes.length && young) s.running = true;
    }
  }
  // Its tools: what waits for an OK, and the runs they started. Work done
  // with them is a step taken.
  const ag = p.agent;
  if (ag) {
    if (ag.did?.some((d) => !d.failed && !d.held)) s.started = true;
    if (['waiting', 'running'].includes(ag.state)) {
      s.waiting ||= 'run';
      // (Kept only for costing more than the task had left.)
      s.over ||= !!ag.held?.length && ag.held.every((h) => h.why === 'budget');
    }
  }
  const started = (ag?.started || []).filter((x) => uuid(x.job));
  const ids = [
    ...new Set([
      reply.id,
      ...nodes.flatMap((n) => n.jobs),
      ...started.map((x) => x.job),
    ]),
  ].filter(uuid);
  const jobs = new Map(
    take(
      await admin
        .from('generation_jobs')
        .select('id,status,credits,updated_at')
        .in('id', ids),
    ).map((j) => [j.id, j]),
  );
  let tried = 0,
    bad = 0,
    settled = from;
  const made = [];
  const over = (j) => {
    settled = Math.max(settled, Date.parse(j.updated_at) || 0);
    if (j.status !== 'completed') bad++;
  };
  for (const n of nodes) {
    const runs = n.jobs.map((id) => jobs.get(id)).filter(Boolean);
    // Added without generating, or about to start.
    if (!runs.length) {
      if (young) s.running = true;
      continue;
    }
    s.started = true;
    tried++;
    made.push(n.id);
    if (ACTIVE.includes(runs.at(-1).status)) s.running = true;
    else over(runs.at(-1));
  }
  for (const x of started) {
    s.started = true;
    tried++;
    if (uuid(x.node)) made.push(x.node);
    const run = jobs.get(x.job);
    if (!run || ACTIVE.includes(run.status)) s.running = true;
    else over(run);
  }
  s.failed = tried > 0 && bad === tried;
  s.since = at - from;
  const cost = [...jobs.values()].reduce(
    (sum, j) =>
      sum + (REFUNDED.includes(j.status) ? 0 : Number(j.credits) || 0),
    0,
  );
  return { s, made: [...new Set(made)], cost, settled };
}

/** The words task `ask` is a step of was asked with: a step's own, the
    message's that started it, or that of the one it joined (`asks`, the
    chat's messages before, newest first). */
function wordsOf(ask, asks) {
  const t = ask.made?.task;
  if (t?.carry) return t.words;
  if (t && t.step > 1)
    for (const m of asks.slice(1)) {
      if (m.made?.task?.carry) return m.made.task.words;
      if (m.made?.task?.step === 1) return clip(m.text, 500);
    }
  return clip(ask.text, 500);
}

/** Ends the task at reply `reply`'s step, kept on it: { carried: false,
    state, why }. */
async function ended(admin, reply, state, why = '') {
  await claimStep(admin, reply, {
    end: state,
    ...(why ? { why } : {}),
    at: iso(Date.now()),
  }).catch(() => false);
  return { carried: false, state, why };
}

/** Takes the next step of the task reply `id` is a step of, if it's due:
    { carried, state, why }, with the step's `message` and `reply` when it
    went on. `nudge`: the open chat asking, which needn't leave it
    GRACE_MS; `may(user)`, whether its person may still have Claude write. */
export async function carryChat(
  admin,
  id,
  { startChat, at = Date.now(), nudge = false, may = mayChat } = {},
) {
  const reply = take(
    await admin
      .from('canvas_chat_messages')
      .select('*')
      .eq('id', id)
      .maybeSingle(),
  );
  if (
    !reply ||
    reply.role !== 'assistant' ||
    reply.status !== 'done' ||
    !reply.plan?.more ||
    reply.plan.carried
  )
    return { carried: false };
  // Anything said since goes instead.
  const since = take(
    await admin
      .from('canvas_chat_messages')
      .select('id')
      .eq('chat_id', reply.chat_id)
      .gt('created_at', reply.created_at)
      .limit(1),
  );
  if (since.length) return { carried: false, why: 'newer' };
  const asks = take(
    await admin
      .from('canvas_chat_messages')
      .select('id,author_id,text,made,created_at')
      .eq('chat_id', reply.chat_id)
      .eq('role', 'user')
      .lt('created_at', reply.created_at)
      .order('created_at', { ascending: false })
      .limit(BACK),
  );
  const [ask, before] = asks;
  if (!serverCarries(ask, reply)) return { carried: false, why: 'chat' };
  const chat = take(
    await admin
      .from('canvas_chats')
      .select('id,canvas_id,workspace_id')
      .eq('id', reply.chat_id)
      .maybeSingle(),
  );
  const canvas =
    chat &&
    take(
      await admin
        .from('canvases')
        .select('id,deleted_at')
        .eq('id', chat.canvas_id)
        .maybeSingle(),
    );
  if (!canvas || canvas.deleted_at) return { carried: false, why: 'canvas' };
  // Stopped at this step, or as it went on from the step before.
  if (ask.made.stopped || (ask.made.task?.carry && before?.made?.stopped))
    return ended(admin, reply, 'stopped');
  // The person who asked, who may have Claude write here.
  const person = async () => {
    const { data } = await admin.auth.admin.getUserById(ask.author_id);
    const user = data?.user || null;
    if (!user || !may(user)) return null;
    const member = take(
      await admin
        .from('memberships')
        .select('role')
        .eq('workspace_id', chat.workspace_id)
        .eq('user_id', user.id)
        .maybeSingle(),
    );
    return canEdit(member?.role) ? { user, role: member.role } : null;
  };
  // Its task, as its message keeps it; one sent without, by the account's
  // word.
  let who = null;
  let k = ask.made.task;
  if (!k) {
    if (!(who = await person())) return { carried: false, why: 'person' };
    const word = accountApprovals(who.user);
    k = { step: 1, of: word.steps, left: word.task };
  }
  const { s, made, cost, settled } = await stepOfReply(
    admin,
    reply,
    canvas.id,
    at,
  );
  const left = Math.max(0, k.left - cost);
  const task = { step: k.step, steps: Math.max(1, k.of), fails: k.fails || 0 };
  const next = nextMove(task, s, { left, hold: toolCredits(CHAT_MODEL) });
  if (next.move === 'wait')
    return { carried: false, state: next.state, why: next.why };
  if (next.move === 'end') return ended(admin, reply, next.state, next.why);
  // (Settled moments ago: the open chat's queued message goes first.)
  if (!nudge && at - settled < GRACE_MS)
    return { carried: false, state: 'running', why: 'soon' };
  if (!who && !(who = await person())) return { carried: false, why: 'person' };
  const messageId = randomUUID();
  const replyId = randomUUID();
  if (!(await claimStep(admin, reply, { to: messageId, at: iso(Date.now()) })))
    return { carried: false, why: 'taken' };
  // Its run comes first, before anything is kept, with Fil's tools as its
  // first step was.
  try {
    await reserveReply(admin, {
      replyId,
      workspaceId: chat.workspace_id,
      canvasId: chat.canvas_id,
      user: who.user,
      text: CARRY,
      model: CHAT_MODEL,
      tools: true,
    });
  } catch (e) {
    await unclaimStep(admin, reply, messageId, null).catch(() => {});
    throw e;
  }
  // What the step made or ran, still on the canvas, for Claude to see.
  const shown = made.length
    ? take(
        await admin
          .from('canvas_items')
          .select('id')
          .eq('canvas_id', canvas.id)
          .eq('deleted', false)
          .in('id', made),
      ).map((r) => r.id)
    : [];
  const mentions = made.filter((n) => shown.includes(n)).slice(0, MAX_MENTIONS);
  // What its paid runs may cost and start unasked, within what the task
  // has left: the account's cap when it's on auto in every chat
  // (approvals.js), else what the chat's last message said.
  const word = accountApprovals(who.user);
  // (In a loop, what it has left: its budget is the OK, agentLoop.js.)
  const auto = Math.min(
    LOOP_RUN_MOST,
    Math.floor(
      Math.min(
        k.loop ? left : word.auto ? word.cap : Number(ask.made.auto) || 0,
        left,
      ),
    ),
  );
  const now = Date.now();
  try {
    await runOnCanvas(admin, replyId, chat.canvas_id);
    // Both rows name every column: in one insert, a column a row leaves
    // out is null, not its default.
    take(
      await admin.from('canvas_chat_messages').insert([
        {
          id: messageId,
          chat_id: chat.id,
          workspace_id: chat.workspace_id,
          author_id: ask.author_id,
          role: 'user',
          status: 'done',
          text: CARRY,
          attachments: mentions.map((node) => ({ node })),
          made: {
            pay: ask.made.pay,
            ...(auto > 0 ? { auto } : {}),
            task: {
              step: task.step + 1,
              of: task.steps,
              left: Math.floor(left),
              carry: true,
              words: wordsOf(ask, asks),
              ...(next.fails ? { fails: next.fails } : {}),
              ...(k.loop ? { loop: true } : {}),
            },
            ...(ask.made.tz ? { tz: ask.made.tz } : {}),
          },
          created_at: iso(now),
          updated_at: iso(now),
        },
        {
          id: replyId,
          chat_id: chat.id,
          workspace_id: chat.workspace_id,
          author_id: null,
          role: 'assistant',
          status: 'thinking',
          text: '',
          attachments: [],
          made: null,
          created_at: iso(now + 1),
          updated_at: iso(now + 1),
        },
      ]),
    );
  } catch (e) {
    // The step is there to take again.
    await updateJob(admin, replyId, {
      status: 'failed',
      error: 'The task couldn’t go on.',
    }).catch(() => {});
    await unclaimStep(admin, reply, messageId).catch(() => {});
    throw e;
  }
  await admin
    .from('canvas_chats')
    .update({ updated_at: iso(now) })
    .eq('id', chat.id);
  await start(admin, startChat, replyId);
  return { carried: true, message: messageId, reply: replyId };
}

/** The minute's look: each recent chat's newest reply with more to do
    whose step nothing has taken, taken if it's due (carryChat): { carried,
    ended }. Nothing without `startChat`, which writes the replies. */
export async function carryChats(
  admin,
  { at = Date.now(), startChat = null, may = mayChat } = {},
) {
  if (!startChat) return { carried: 0, ended: 0 };
  const { data: chats, error } = await admin
    .from('canvas_chats')
    .select('id')
    .eq('origin', 'chat')
    .gt('updated_at', iso(at - LOOK_MS))
    .order('updated_at', { ascending: false })
    .limit(CHATS);
  if (error) {
    if (missing(error)) return { carried: 0, ended: 0 };
    throw error;
  }
  const newest = new Map();
  for (let k = 0; k < (chats || []).length; k += BATCH) {
    const rows = take(
      await admin
        .from('canvas_chat_messages')
        .select('id,chat_id,created_at')
        .in(
          'chat_id',
          chats.slice(k, k + BATCH).map((c) => c.id),
        )
        .eq('role', 'assistant')
        .eq('status', 'done')
        .eq('plan->>more', 'true')
        .is('plan->carried', null)
        .gt('created_at', iso(at - STEP_MS))
        .order('created_at', { ascending: false }),
    );
    for (const r of rows)
      if (!newest.has(r.chat_id)) newest.set(r.chat_id, r.id);
  }
  let carried = 0,
    ends = 0;
  for (const id of newest.values())
    try {
      const r = await carryChat(admin, id, { startChat, at, may });
      if (r.carried) carried++;
      else if (r.state && !['running', 'waiting'].includes(r.state)) ends++;
    } catch (e) {
      console.error('A chat’s task couldn’t go on', id, e?.message);
    }
  return { carried, ended: ends };
}

/** The chatCarry action, for the person whose task it is: op 'go' takes
    the next step after reply `messageId` now, if it's due (the open chat,
    which saw it settle; the server would at its next minute); op 'stop'
    ends the task going on in chat `chatId` at the step it's on. */
export async function chatCarry(admin, { body, user, json, startChat }) {
  if (body.op === 'stop') {
    if (!uuid(body.chatId)) return json({ error: 'Invalid chat.' }, 400);
    const [last] = take(
      await admin
        .from('canvas_chat_messages')
        .select('*')
        .eq('chat_id', body.chatId)
        .order('created_at', { ascending: false })
        .limit(1),
    );
    const [ask] = take(
      await admin
        .from('canvas_chat_messages')
        .select('id,author_id,made')
        .eq('chat_id', body.chatId)
        .eq('role', 'user')
        .order('created_at', { ascending: false })
        .limit(1),
    );
    if (!ask) return json({ stopped: false });
    if (ask.author_id !== user.id)
      return json({ error: 'Only the person who asked can stop this.' }, 403);
    // On its step's message, which the step after it reads too; and on its
    // reply, once it's written, which then waits no longer.
    take(
      await admin
        .from('canvas_chat_messages')
        .update({ made: { ...(ask.made || {}), stopped: true } })
        .eq('id', ask.id)
        .select('id'),
    );
    if (
      last?.role === 'assistant' &&
      last.status === 'done' &&
      last.plan?.more &&
      !last.plan.carried
    )
      await claimStep(admin, last, { end: 'stopped', at: iso(Date.now()) });
    return json({ stopped: true });
  }
  if (body.op !== 'go' || !uuid(body.messageId))
    return json({ error: 'Invalid request.' }, 400);
  const reply = take(
    await admin
      .from('canvas_chat_messages')
      .select('id,chat_id,role,created_at')
      .eq('id', body.messageId)
      .maybeSingle(),
  );
  if (!reply || reply.role !== 'assistant')
    return json({ error: 'Invalid reply.' }, 400);
  const [ask] = take(
    await admin
      .from('canvas_chat_messages')
      .select('author_id')
      .eq('chat_id', reply.chat_id)
      .eq('role', 'user')
      .lt('created_at', reply.created_at)
      .order('created_at', { ascending: false })
      .limit(1),
  );
  if (ask?.author_id !== user.id)
    return json({ error: 'Only the person who asked can carry this on.' }, 403);
  return json(await carryChat(admin, reply.id, { startChat, nudge: true }));
}
