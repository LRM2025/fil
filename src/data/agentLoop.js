/* A loop: a task the person gives a budget, which Claude works through on
   its own, step after step, checking its work, until it's done (what they
   asked is met, and checked), they stop it, or the budget runs out. Any of
   Fil's chats takes one, and the same way: the canvas chat and the 3D,
   Slides, video and Design agents (src/backend/chatTask.js).

   A message asks for one by starting with /loop (the "/" menu writes it),
   a budget after it or not: "/loop $5 make the hero section score 9 out of
   10". Without one it has your budget for a task (Settings › Agents). In
   words, a message that asks to keep going until it's done and gives a
   budget is one too: "keep improving it until you're happy, budget $3".

   In a loop the budget is the limit, not the steps (LOOP_STEPS at most, so
   it can't go round forever), and paid runs start without asking while they
   fit what it has left: the budget is the person's OK to spend it. */

// Steps a loop takes at most, whatever its budget.
export const LOOP_STEPS = 50;
// The budget a loop may be given, in cents.
export const LOOP_LEAST = 10;
export const LOOP_MOST = 10000;
// What a paid run may cost and start unasked in a loop, at most (what a
// chat message may say it starts: server/chat.js), in cents.
export const LOOP_RUN_MOST = 1000;

const cents = (s) => Math.round(Number(String(s).replace(/,/g, '')) * 100);
const clamp = (n) =>
  Number.isFinite(n) && n > 0
    ? Math.min(LOOP_MOST, Math.max(LOOP_LEAST, n))
    : null;
const N = '(?:\\d[\\d,]*(?:\\.\\d{1,2})?|\\.\\d{1,2})';
// A budget in words: $5, 5 dollars, budget 5, a budget of $5.
const AMOUNT = new RegExp(
  `\\$\\s*(${N})|\\b(${N})\\s*(?:dollars?|usd)\\b|\\bbudget(?:\\s+(?:of|is))?\\s*:?\\s*(${N})(?!\\.?\\d)`,
  'i',
);
// The same, as written, with the words around it ("with a budget of").
const SUM = `(?:\\$\\s*${N}|${N}\\s*(?:dollars?|usd)\\b)`;
const SAID = new RegExp(
  `[\\s,;–—-]*(?:(?:with\\s+)?(?:a\\s+)?budget(?:\\s+(?:of|is))?\\s*:?\\s*(?:${SUM}|${N})|(?:(?:for|within|up\\s+to)\\s+)?${SUM})`,
  'i',
);
// A budget right after /loop: $5, 5, 5 dollars.
const LEAD = new RegExp(
  `^(?:\\$\\s*(${N})|(${N})(?:\\s*(?:dollars?|usd)\\b)?)(?=[\\s:,.]|$)[\\s:,.]*`,
  'i',
);
// Asking it to go on by itself until it's done.
const GO_ON =
  /\b(?:loop|iterate|keep\s+(?:going|looping|working|iterating|improving|at\s+it|refining)|until\s+(?:it'?s|it\s+is|you'?re|you\s+are)\s+(?:done|finished|happy|satisfied|perfect|right|good))\b/i;

/** The loop message `text` asks for, or null: { budget, goal }, `budget` in
    cents (null: your budget for a task), `goal` what it's to do, without
    the /loop and its budget. */
export function loopOf(text) {
  const s = String(text ?? '').trim();
  const cmd = /^\/(?:loop|goal)(?=\s|$|:)\s*:?\s*/i.exec(s);
  if (cmd) {
    let rest = s.slice(cmd[0].length);
    let budget = null;
    const lead = LEAD.exec(rest);
    if (lead) {
      budget = cents(lead[1] || lead[2]);
      rest = rest.slice(lead[0].length);
    } else {
      const m = AMOUNT.exec(rest);
      if (m) {
        budget = cents(m[1] || m[2] || m[3]);
        // ("…, budget $2": the budget isn't part of what's to be done.)
        rest = rest
          .replace(SAID, ' ')
          .replace(/\s+/g, ' ')
          .replace(/\s+([,.;:!?])/g, '$1')
          .replace(/[\s,;:–—-]+$/, '');
      }
    }
    return { budget: clamp(budget), goal: rest.trim() };
  }
  if (!GO_ON.test(s)) return null;
  const m = AMOUNT.exec(s);
  const budget = m ? clamp(cents(m[1] || m[2] || m[3])) : null;
  return budget ? { budget, goal: s } : null;
}
