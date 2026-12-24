/* Which Claude answers in a canvas's chat (ChatPanel.jsx, server/chat.js) and
   how much it thinks, as Claude Code lets you pick a model and an effort. The
   words match the 3D editor's agent (model3d/Model3dAgent.jsx). Kept in this
   browser, a pick for each kind of chat. */

export const CLAUDES = [
  ['claude-sonnet-5-5', 'Sonnet 5.5', 'Quick and able, for most asks'],
  [
    'claude-opus-5-5',
    'Opus 5.5',
    'Most capable, for harder work; about twice the price',
  ],
];
export const EFFORTS = [
  ['low', 'Quick', 'Short answers and small changes'],
  ['medium', 'Balanced', 'A few connected steps'],
  ['high', 'Thorough', 'Bigger jobs, more care'],
];
// How much each kind of chat thinks before anything's picked.
export const EFFORT_FIRST = { canvas: 'low' };

const KEY = 'fil.claude.picks';
const read = () => {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) || 'null');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};

/** The effort picked for chats of kind `where` ('canvas'). */
export function effortOf(where) {
  const e = read()[where]?.effort;
  return EFFORTS.some(([v]) => v === e) ? e : EFFORT_FIRST[where];
}
/** Keeps `pick` ({ model?, effort? }) for chats of kind `where`. */
export function keepPick(where, pick) {
  const all = read();
  all[where] = { ...all[where], ...pick };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all));
  } catch {
    /* kept for this visit */
  }
}

/** An effort's word ("Quick"). */
export const effortWord = (v) =>
  EFFORTS.find(([e]) => e === v)?.[1] || EFFORTS[0][1];
