/* A 3D agent's run, kept on its model's node, so it outlives the editor and
   the tab it was asked from. The server writes the agent's replies; their
   changes are made in a browser (Model3dAgent.jsx), which can close at any
   moment. So a node's content keeps, for each person who asked (the slot's
   key), what they asked and which tab is on it (`agentRuns`), and which
   replies are in its file (`agentMade`, written with the version they're
   in, so the two can't part). A tab claims a run as it does an export
   (video/renderQueue.js), with the row's version; a claim not renewed has
   gone with its tab. Pure, for the editor, the canvas and the server's MCP
   tool (server/mcpTools.js edit_model) alike.

   A run: { id, how: 'editor' | 'step' | 'mcp', by, at, words, refs, most,
   steps, model, effort, client, state: 'asked' | 'running' | 'done' |
   'failed' | 'stopped', claim: { tab, at }, stop, file, said, why, error,
   count, spent, offers, ended }. */

// How often a tab working on a run says so, and how long one can go quiet
// before it's taken to be gone. (A tab in the background may tick only once
// a minute.)
export const RUN_RENEW = 30 * 1000;
export const RUN_STALE = 150 * 1000;
// A step's or an agent's run nobody picks up (or that lost its tab) carries
// on by itself for this long after it was last worked on; then it waits to be
// told, so nothing is spent a day later by surprise.
export const RUN_FRESH = 60 * 60 * 1000;
// How long after a page loads a run's model may still be on its way (what the
// browser kept of the library is shown first).
export const RUN_LIBRARY_WAIT = 20 * 1000;
// Replies remembered as made, on a node.
export const MADE_MOST = 80;
// What a step or an agent's run may take by default: its replies at most,
// with its checks, and what that holds on Sonnet, the first reply and its
// checks each holding their most until they settle (server/chat.js
// replyCredits; a reply usually comes to a few cents).
export const RUN_STEPS = 10;
export const RUN_REPLIES = 5;
export const runMost = (price, replies = RUN_REPLIES) =>
  Math.max(0, Math.round(price * replies));
// What a tab keeps going behind the canvas at once: each is a model in
// memory and a WebGL context.
export const BEHIND_MOST = 2;

export const GOING_RUN = ['asked', 'running'];
export const runGoing = (r) => !!r && GOING_RUN.includes(r.state);
/** Whether a run is asked for by itself, rather than from an open editor. */
export const runQueued = (r) => !!r && (r.how === 'step' || r.how === 'mcp');

/** Person `by`'s run on node content `c`, or null. */
export const runOn = (c, by) => (by && c?.agentRuns?.[by]) || null;
/** The runs on node content `c`: the newest going first. */
export const runsOn = (c) =>
  Object.values(c?.agentRuns || {})
    .filter((r) => r && r.id)
    .sort(
      (a, b) =>
        Number(runGoing(b)) - Number(runGoing(a)) || (a.at < b.at ? 1 : -1),
    );
/** Node content's `agentRuns` with `by`'s run as `run` (null takes it off). */
export function withAgentRun(c, by, run) {
  const all = { ...(c?.agentRuns || {}) };
  if (run) all[by] = run;
  else delete all[by];
  return all;
}

/** Whether a tab is on `r`: its claim renewed lately, by a tab that hasn't
    said it's gone (`gone(tab)`). */
export const claimLive = (r, now = Date.now(), gone = () => false) =>
  !!r?.claim?.tab &&
  !gone(r.claim.tab) &&
  now - (Date.parse(r.claim.at) || 0) < RUN_STALE;

/** Whether a tab of person `by` should take `r` up by itself: a step's or an
    agent's run with nobody on it, asked or last worked on within RUN_FRESH.
    Past that, or when it's stopped, it isn't taken up: it says so instead. */
export const runToPick = (r, by, now = Date.now(), gone = () => false) =>
  runQueued(r) &&
  r.by === by &&
  runGoing(r) &&
  !r.stop &&
  !claimLive(r, now, gone) &&
  !runExpired(r, now);
/** Whether `r` has waited too long for a tab to carry on by itself. */
export const runExpired = (r, now = Date.now()) =>
  runGoing(r) && now - (Date.parse(r.claim?.at || r.at) || 0) > RUN_FRESH;

/** The run `r` claimed by tab `tab`. */
export const claimed = (r, tab, now = Date.now()) => ({
  ...r,
  state: 'running',
  claim: { tab, at: new Date(now).toISOString() },
});

/** `had` (a node's `agentMade`) with replies `ids` too: the newest kept. */
export function withMade(had, ids) {
  const list = [...(Array.isArray(had) ? had : [])];
  for (const id of ids || []) if (id && !list.includes(id)) list.push(id);
  return list.slice(-MADE_MOST);
}

/** Node content's made replies, as a set. */
export const madeOn = (c) =>
  new Set(Array.isArray(c?.agentMade) ? c.agentMade : []);

/** The reply of user message `ask` a closed tab left: whether reply `m`, to
    `ask`, was written for `me`'s newest run and is still to be made in its
    file. Older threads (no run on their messages) are never made again, nor one
    another tab is on. */
export function replyLeft(
  m,
  ask,
  { me, run, made, sent, now = Date.now(), tab, gone },
) {
  if (
    !m ||
    m.role !== 'assistant' ||
    m.status !== 'done' ||
    !ask ||
    ask.author_id !== me
  )
    return false;
  const of = ask.made?.model3d?.run;
  if (
    !of ||
    !runGoing(run) ||
    run.id !== of ||
    made.has(m.id) ||
    sent?.has(ask.id)
  )
    return false;
  // Nothing to make.
  if (!m.plan?.model3d) return false;
  // Being made elsewhere (on a claim of this tab, it's been sent from here or
  // taken up already).
  return !(claimLive(run, now, gone) && run.claim.tab !== tab);
}

/** A run's few words on its node's tile, for person `me`:
    { state, text, stop, open, carry }. */
export function runTag(
  r,
  me,
  { now = Date.now(), gone, who = 'Someone' } = {},
) {
  if (!r) return null;
  const mine = r.by === me;
  if (runGoing(r)) {
    if (claimLive(r, now, gone))
      return {
        state: 'going',
        text: mine ? 'Agent working' : `${who}’s agent working`,
        stop: mine,
      };
    if (!mine)
      return {
        state: 'going',
        text: `${who}’s agent is waiting for their tab`,
        stop: false,
      };
    if (r.stop) return { state: 'stopped', text: 'Agent stopped', stop: false };
    if (runQueued(r))
      return runExpired(r, now)
        ? {
            state: 'left',
            text: 'Agent waited: carry on',
            carry: true,
            stop: true,
          }
        : { state: 'going', text: 'Agent waiting for a tab', stop: true };
    return { state: 'left', text: 'Agent’s reply is waiting', open: true };
  }
  // Told for a while once it's ended; after that the node shows what it made.
  if (!mine || now - (Date.parse(r.ended || r.at) || 0) > 10 * 60 * 1000)
    return r.offers?.length && mine
      ? { state: 'wait', text: 'A paid run waits for you', open: true }
      : null;
  if (r.offers?.length)
    return { state: 'wait', text: 'A paid run waits for you', open: true };
  if (r.state === 'failed')
    return { state: 'failed', text: 'Agent couldn’t finish', open: true };
  if (r.state === 'stopped')
    return { state: 'stopped', text: 'Agent stopped', open: true };
  return { state: 'done', text: 'Agent done', open: true };
}

/** What an ended run says it came to, for people: why it stopped, in words. */
export function runEnding(r) {
  if (!r) return '';
  if (r.state === 'failed') return r.error || 'It couldn’t finish.';
  const why =
    {
      budget: 'It stopped at the most it may spend.',
      steps: 'It stopped at the most steps it may take.',
      slow: 'A run it started took too long, so it stopped.',
      stopped: 'It was stopped.',
    }[r.why] || '';
  return why;
}

// Tabs of this browser that have closed, so their claims needn't time out.
const GONE_KEY = 'fil.agent.tabsGone';
const readGone = () => {
  try {
    return JSON.parse(localStorage.getItem(GONE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};
/** Whether tab `tab`, of this browser, has said it's closed. */
export const tabGone = (tab) => !!readGone()[tab];
/** Tab `tab` says so as it goes (a reload too: the page's next load has a
    tab id of its own). */
export function sayTabGone(tab) {
  try {
    const now = Date.now();
    const kept = Object.fromEntries(
      Object.entries(readGone()).filter(([, at]) => now - at < RUN_FRESH),
    );
    localStorage.setItem(GONE_KEY, JSON.stringify({ ...kept, [tab]: now }));
  } catch {
    /* Its claim times out instead. */
  }
}
