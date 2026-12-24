/* Design's turns with Fil's tools (design/designWork.js), as plain data:
   the conversation it sends with a message, its turns from the chat's
   messages, a reply's change to the page, and which changes Design has
   made already in this browser. */

const TAKEN_KEY = 'fil.design.work.taken';
const TAKEN_MOST = 200;
const readTaken = () => {
  try {
    return new Set(
      JSON.parse(globalThis.localStorage?.getItem(TAKEN_KEY) || '[]'),
    );
  } catch {
    return new Set();
  }
};
// Replies whose change Design has made already, in this browser: once each,
// never again on a reload.
const taken = readTaken();
export function takeChange(id) {
  if (!id || taken.has(id)) return false;
  taken.add(id);
  try {
    globalThis.localStorage?.setItem(
      TAKEN_KEY,
      JSON.stringify([...taken].slice(-TAKEN_MOST)),
    );
  } catch {
    /* private window */
  }
  return true;
}
export const changeTaken = (id) => taken.has(id);
/** A change taken that didn't go after all: it may be made again. */
export function forgetChange(id) {
  if (!taken.delete(id)) return;
  try {
    globalThis.localStorage?.setItem(
      TAKEN_KEY,
      JSON.stringify([...taken].slice(-TAKEN_MOST)),
    );
  } catch {
    /* private window */
  }
}

/** The conversation in Design so far ({ asked, did?, said? }, oldest
    first), as the reply reads it: a line or two a turn. */
export function saidText(thread = [], most = 6000) {
  const text = thread
    .map(
      (t, i) =>
        `${i + 1}. They wrote: ${t.asked}${t.said ? `\n   Answered: ${t.said}` : t.did ? `\n   The page's edit: ${t.did}` : ''}`,
    )
    .join('\n');
  return text.length > most ? '…' + text.slice(text.length - most + 1) : text;
}

/** The turns of a chat's messages: each of the person's with the reply
    to it ({ ask, reply, at }), oldest first. */
export function workTurns(messages = []) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'user') out.push({ ask: m, reply: null, at: m.created_at });
    else if (m.role === 'assistant' && out.length && !out.at(-1).reply)
      out.at(-1).reply = m;
  }
  return out;
}

/** The page's change a reply asked for, once it's done, or ''. */
export const changeOf = (reply) =>
  (reply?.status === 'done' && reply.plan?.design?.change) || '';

// A reply that has said nothing for this long has stopped (server/chat.js
// STALE): it no longer holds Design's agent.
export const WORK_STALE = 3 * 60 * 1000;
/** Whether reply `m` is still at work: thinking or writing, and heard from
    within WORK_STALE (a reply working with tools beats while it works). */
export const workGoing = (m, at = Date.now()) =>
  m?.role === 'assistant' &&
  ['thinking', 'writing'].includes(m.status) &&
  at - (Date.parse(m.updated_at || m.created_at) || 0) < WORK_STALE;
