/* A chat reply's questions (server/chat.js CHAT_SCHEMA's questions): the
   decisions Claude needs before it goes on, asked as Claude Code and Codex
   ask them. Up to four questions, each with two to four answers, the one
   Claude suggests first, and the person's own words beside them; the chat
   shows them one at a time (ChatQuestions.jsx) and sends every answer back
   as one message (`answersText`). Claude writes them as a JSON array, as
   its canvas actions are, so the reply's schema stays small. */

export const MAX_QUESTIONS = 4;
export const MAX_OPTIONS = 4;
const QUESTION_MAX = 140;
const LABEL_MAX = 60;
const DETAIL_MAX = 120;
export const OWN_MAX = 300;

const clip = (t, max) => {
  const s = String(t ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};

/** A reply's questions (`raw`, a JSON array as text, or the array) as the
    chat keeps them: [{ question, options: [{ label, detail }], multi }],
    each with at least two answers; [] for none or for what can't be read. */
export function questionsOfReply(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw || '[]');
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const q of list) {
    const question = clip(q?.question, QUESTION_MAX);
    if (!question || out.some((x) => x.question === question)) continue;
    const options = [];
    for (const o of Array.isArray(q.options) ? q.options : []) {
      const label = clip(typeof o === 'string' ? o : o?.label, LABEL_MAX);
      if (
        !label ||
        options.some((x) => x.label.toLowerCase() === label.toLowerCase())
      )
        continue;
      const detail = typeof o === 'string' ? '' : clip(o?.detail, DETAIL_MAX);
      options.push(detail ? { label, detail } : { label });
      if (options.length === MAX_OPTIONS) break;
    }
    if (options.length < 2) continue;
    out.push({
      question,
      options,
      ...(q.multi === true ? { multi: true } : {}),
    });
    if (out.length === MAX_QUESTIONS) break;
  }
  return out;
}

/** The questions as words, for where no card can show them (a reply in
    one of the editors). */
export const questionsText = (qs) =>
  qs
    .map((q) => `- ${q.question} ${q.options.map((o) => o.label).join(' / ')}`)
    .join('\n');

/** How a reply's questions read among the earlier messages. */
export const questionsPast = (qs) =>
  qs?.length
    ? `\n\n[Asked: ${qs.map((q) => `${q.question} (${q.options.map((o) => o.label).join(' / ')})`).join('; ')}]`
    : '';

/** An answer's words: `pick` is a set of option indexes, `own` the
    person's own words (used when they chose to write their own). */
export function answerOf(q, { pick = [], own = '' } = {}) {
  const mine = clip(own, OWN_MAX);
  const chosen = [...pick]
    .filter((k) => Number.isInteger(k) && q.options[k])
    .sort((a, b) => a - b)
    .map((k) => q.options[k].label);
  return [...chosen, ...(mine ? [mine] : [])].join(', ');
}

/** Whether question `q` is answered. */
export const answered = (q, a) => !!answerOf(q, a);

/** The message that answers them all, one line a question. */
export const answersText = (qs, answers) =>
  qs
    .map((q, i) => {
      const a = answerOf(q, answers[i]);
      return a ? `${q.question} ${a}` : null;
    })
    .filter(Boolean)
    .join('\n');

/* Questions put away (Not now, or Esc): kept by reply in this browser, so
   the card stays away until it's brought back (Answer its questions). */
const PUT_AWAY_KEY = 'fil.chat.asks.away';
const PUT_AWAY_MOST = 200;
const readAway = () => {
  try {
    return new Set(
      JSON.parse(globalThis.localStorage?.getItem(PUT_AWAY_KEY) || '[]'),
    );
  } catch {
    return new Set();
  }
};
const away = readAway();
const keepAway = () => {
  try {
    globalThis.localStorage?.setItem(
      PUT_AWAY_KEY,
      JSON.stringify([...away].slice(-PUT_AWAY_MOST)),
    );
  } catch {
    /* private window */
  }
};
/** Whether reply `id`'s questions were put away. */
export const askAway = (id) => away.has(id);
/** Puts reply `id`'s questions away (`on`), or brings them back. */
export function putAskAway(id, on = true) {
  if (!id) return;
  if (on) away.add(id);
  else away.delete(id);
  keepAway();
}
