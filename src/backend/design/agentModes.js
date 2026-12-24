/* How the Design agent works on a change, picked in its box: it edits the
   page (the default), writes a plan first (to read, refine by replying,
   then build), or makes two to four directions to compare side by side on
   the stage, one of which is used. And what goes with an edit for these
   (its `brief`: the approved plan, or the direction it takes) and the fix
   a look at an edit's result asks for. Pure: the server (agentPlan.js)
   writes briefs the same way. */

export const MODES = [
  { v: 'edit', label: 'Edit', sub: 'Make the change' },
  {
    v: 'plan',
    label: 'Plan first',
    short: 'Plan',
    sub: 'Read a plan, then build it',
  },
  { v: 'v2', label: '2 directions', sub: 'Compare them side by side' },
  { v: 'v3', label: '3 directions', sub: 'Compare them side by side' },
  { v: 'v4', label: '4 directions', sub: 'Compare them side by side' },
];
export const modeOf = (v) => MODES.find((m) => m.v === v) || MODES[0];
/** How many directions mode `v` makes: 1 unless it compares them. */
export const directionsOf = (v) => {
  const m = /^v([2-4])$/.exec(v || '');
  return m ? +m[1] : 1;
};

// An approved plan or a direction, as an edit reads it.
export const MAX_PLAN = 3000;
export const letter = (i) => String.fromCharCode(65 + i);

/** Plan `plan` ({ summary, steps: [{ title, detail }] }) as an edit reads it. */
export function planText(plan) {
  const steps = (plan?.steps || []).map(
    (s, i) =>
      `${i + 1}. ${s.title || ''}${s.detail ? `${s.title ? ': ' : ''}${s.detail}` : ''}`,
  );
  return [plan?.summary, ...steps]
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_PLAN);
}

/** Direction `d` ({ name, brief }), the `i`th of `n`, as its edit reads it. */
export function directionText(d, i, n) {
  return `This is one of ${n} directions the person will compare side by side, each made from the same page by an edit of its own. Make this one, clearly its own, and nothing the request doesn't ask for: ${letter(i)}, ${d.name}. ${d.brief}`.slice(
    0,
    MAX_PLAN,
  );
}

/** What a look at an edit's result (`look`: { issues, fix }) asks the next
    edit to mend, as a message to the agent. Findings in `skip` (unticked
    on the card) are left as they are, and the look's own fix, written for
    every finding, goes only when none is skipped. */
export function fixPrompt(look, skip = []) {
  const said = (list) =>
    list.map((x) => String(x).replace(/\.$/, '')).join('; ');
  const issues = look?.issues || [];
  const left = issues.filter((x) => skip.includes(x));
  if (!left.length)
    return [
      `Fix what the check of the last edit found${issues.length ? `: ${said(issues)}` : ''}.`,
      look?.fix || '',
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 4000);
  const fixing = issues.filter((x) => !skip.includes(x));
  return `Fix only ${fixing.length === 1 ? 'this' : 'these'} of what the check of the last edit found: ${said(fixing)}. Leave ${left.length === 1 ? 'this one' : 'these'} as ${left.length === 1 ? 'it is' : 'they are'}: ${said(left)}.`.slice(
    0,
    4000,
  );
}
