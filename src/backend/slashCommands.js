import { matching } from './mentions.js';

/* The "/" menu in the canvas chat's box (ChatPanel.jsx), as Claude Code's.
   Typed at the start of a line, it lists the workspace's skills turned on
   (Settings › Skills, skills.js), each written in as "Use the … skill:", and a
   few commands: some write the start of a request for you, others do something
   in the chat (a new chat, the model or effort menu). The chat's + and the
   editors' agents' (plusRows, composerBits.jsx) offer the same skills and
   requests, as Codex's. */

// The commands, in the menu's order: `say`, words the box starts with;
// `act`, what the chat does instead (its own handler's name).
// `title`, its row's name in the + menu.
export const COMMANDS = [
  {
    name: 'plan',
    title: 'Plan first',
    icon: 'list-checks',
    sub: 'Plan it first and wait for your OK',
    say: 'Plan this first, step by step, and wait for my OK before you do it: ',
  },
  // A loop (src/data/agentLoop.js): the budget's written in, to change.
  {
    name: 'loop',
    title: 'Loop',
    icon: 'loop',
    sub: 'Keep going on its own until it’s done, within a budget',
    say: '/loop $3 ',
  },
  {
    name: 'web',
    title: 'Search the web',
    icon: 'search',
    sub: 'Search the web for it',
    say: 'Search the web: ',
  },
  {
    name: 'carry',
    title: 'Carry on',
    icon: 'arrow-r',
    sub: 'Go on from where it stopped',
    say: 'Carry on.',
  },
  { name: 'new', icon: 'compose', sub: 'Start a new chat', act: 'new' },
  {
    name: 'model',
    icon: 'spark',
    sub: 'Pick which Claude answers',
    act: 'model',
  },
  {
    name: 'effort',
    icon: 'bolt',
    sub: 'Pick how much Claude thinks',
    act: 'effort',
  },
];

/** The menu for "/" + `query`: groups of { key, label, sub, pick }, the
    skills first ({ say }), then the commands this chat can do (`can`, the
    acts it handles; `omit`, requests it leaves out, as plusRows). */
export function slashGroups(query, { skills = [], can = [], omit = [] } = {}) {
  const on = skills.filter((s) => s.enabled !== false);
  const sk = matching(
    on,
    query,
    (s) => [s.name, ...String(s.name).split(/[-_\s]+/)],
    8,
  ).map((s) => ({
    key: 'skill:' + s.name,
    label: '/' + s.name,
    sub: s.description || 'A skill in this workspace',
    pick: { say: `Use the “${s.name}” skill: ` },
  }));
  const cmds = matching(
    COMMANDS.filter((c) =>
      c.act ? can.includes(c.act) : !omit.includes(c.name),
    ),
    query,
    (c) => [c.name],
    8,
  ).map((c) => ({
    key: 'cmd:' + c.name,
    label: '/' + c.name,
    sub: c.sub,
    icon: c.icon,
    pick: c,
  }));
  return [
    ...(sk.length ? [{ h: 'Skills', items: sk }] : []),
    ...(cmds.length ? [{ h: 'Commands', items: cmds }] : []),
  ];
}

// What the + menu's "Find a skill" writes: the chat searches GitHub
// (find_skill) and names what it finds before installing it.
export const FIND_SKILL = 'Find a skill on GitHub for this: ';

/** The + menu's rows after its own (Add files, Mention a node): a Skills
    submenu, the workspace's skills turned on and a way to find one, then
    the commands that write a request's start, each with its "/" to type
    instead (`omit`, the names of those a chat can't do). Every pick
    carries `say`, put before what's written (sayFirst). */
export function plusRows({ skills = [], omit = [] } = {}) {
  const on = skills.filter((s) => s.enabled !== false);
  return [
    {
      label: 'Skills',
      icon: 'book',
      items: [
        ...(on.length
          ? on.map((s) => ({
              v: 'skill:' + s.name,
              label: s.name,
              icon: 'book',
              say: `Use the “${s.name}” skill: `,
            }))
          : [{ h: 'No skills turned on yet' }]),
        { sep: true },
        {
          v: 'find-skill',
          label: 'Find a skill',
          icon: 'search',
          say: FIND_SKILL,
        },
      ],
    },
    { sep: true },
    ...COMMANDS.filter((c) => c.say && !omit.includes(c.name)).map((c) => ({
      v: 'cmd:' + c.name,
      label: c.title,
      icon: c.icon,
      kbd: '/' + c.name,
      say: c.say,
    })),
  ];
}

/** `text` with a request's start `say` before it, once: what a + pick
    writes (the "/" menu writes it in place of the "/" instead). */
export function sayFirst(text, say) {
  const t = String(text || '').replace(/^\s+/, '');
  if (t.startsWith(say.trimEnd())) return t;
  return say + (t && !/\s$/.test(say) ? ' ' : '') + t;
}
