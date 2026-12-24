import { knownZone } from '../src/data/zones.js';
import { readPlan, writePlan } from '../src/backend/plans.js';
import { defaultModel, modelsFor } from './models.js';

/* What the canvas chat (server/chat.js) changes on its canvas besides
   making nodes: free nodes added (notes, skills, calculators, tables, task
   lists, boards, calendars, drawings, Drives), nodes renamed, rewritten,
   wired, unwired or removed, a voiceover's voice, a task list's, board's or
   calendar's items changed (by its own agent, server/planEdit.js), and a
   Drive's files zipped into one file. A reply's
   `actions` is a JSON array of them, as a video edit's commands are; here
   they're read, Claude's node numbers turned into ids. The chat shows them
   as a card to confirm (ChatActions.jsx), and the canvas does them
   (WorkspaceCanvas.jsx applyChatActions) as one step to undo. */

// What a reply can add, as the person would from the toolbar's +.
export const ADD_KINDS = [
  'note',
  'skill',
  'calculator',
  'table',
  'tasks',
  'kanban',
  'calendar',
  'drawing',
  'drive',
];
export const ACTION_OPS = [
  'add',
  'rename',
  'write',
  'connect',
  'disconnect',
  'remove',
  'note',
  'voice',
  'list',
  'zip',
];
// The lists the list action changes (plans.js), and what a change says.
const LIST_FORMATS = ['tasks', 'calendar', 'kanban'];
const CHANGE_MAX = 2000;

/** The voices a voiceover reads in (server/models.js: ElevenLabs' picked
    voices), each { id, name, about, models }: `models`, where one reads
    only on some, the node moves to. */
export const VOICES = (() => {
  const seen = new Map();
  for (const m of modelsFor('audio'))
    for (const v of m.voiceList || []) if (!seen.has(v.id)) seen.set(v.id, v);
  return [...seen.values()];
})();
const tokens = (s) =>
  String(s ?? '')
    .toLowerCase()
    // "Hope's voice" is Hope's.
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
/** The voice `name` means: its whole name, or one whose name has every
    word said but "voice"; null for none. */
export function voiceByName(name) {
  const want = tokens(name);
  if (!want.length) return null;
  const list = VOICES;
  const exact = list.find((v) => tokens(v.name).join(' ') === want.join(' '));
  const some = want.filter((w) => w !== 'voice');
  return (
    exact ||
    (some.length &&
      list.find((v) => some.every((w) => tokens(v.name).includes(w)))) ||
    null
  );
}
// Most actions one reply proposes, and items a list it adds starts with.
export const MAX_ACTIONS = 20;
const MAX_ITEMS = 60;
const TEXT_MAX = 60000;
const NOTE_LEN = 500;
// Whose words a write may replace: a prompt, a note, a skill or a calculator.
const WRITABLE = ['text', 'doc'];
// The most of a mentioned prompt's or note's words shown with the message,
// whole, so Claude can rewrite it; and how much of each the canvas list
// shows (server/chat.js nodeText), on one line.
export const WHOLE_MAX = 6000;
const LISTED = { text: 400, doc: 300 };

/** Whether Claude sees prompt or note `n`'s words exactly and whole, and so
    may rewrite them: mentioned in the message (shown in full, up to
    WHOLE_MAX), or one short line the canvas list shows as it is. A write
    replaces all of a node's words, so one seen cut short would lose the
    rest. */
export function seenWhole(n, mentioned = []) {
  if (!WRITABLE.includes(n.kind) || n.c?.pdfId || n.c?.url) return false;
  const t = String(n.c?.text ?? '');
  if (mentioned.includes(n.id)) return t.length <= WHOLE_MAX;
  return (
    !t.trim().includes('\n') &&
    t.trim().length <= LISTED[n.kind] &&
    !/\s{2,}/.test(t.trim())
  );
}

/** The words of the prompts and notes a message mentions, whole, as Claude
    reads them with it (so it may rewrite them); '' without any. */
export function wholeText(nodes, mentioned = [], num = new Map()) {
  const list = nodes.filter(
    (n) =>
      mentioned.includes(n.id) &&
      seenWhole(n, mentioned) &&
      String(n.c?.text ?? '').trim(),
  );
  return list
    .map(
      (n) =>
        `<words of="#${num.get(n.id)}" name="${String(n.name).replace(/"/g, "'")}">\n${n.c.text}\n</words>`,
    )
    .join('\n');
}

export const ACTIONS_RULES = `Canvas actions: actions is a JSON array of changes to the canvas, each an object with op, shown in the chat as cards with a button, done only when the person presses it (free, and one step to undo on the canvas). Node numbers are the canvas list's; a node added in the same reply is called by its place in the array as "+1", "+2" (counting the actions from 1).
- {"op":"add","kind":"note","name":"Agenda","text":"Markdown…"} adds a node. kind: note (a Markdown document people read, edit and feed into prompts), skill (instructions in Markdown that the nodes it's wired into follow, with "description": one sentence on what it's for), calculator (sums in words, one per line, answered as you type, for example "Rent 2400\\nSplit 3 ways = Rent / 3"), table (rows and columns people type in and size on the canvas, as in FigJam: text is a Markdown table, its header row first, <br> for a new line inside a cell and \\| for a | in one, for example "| Task | Owner | Due |\\n| --- | --- | --- |\\n| Brief | Ana | Oct 30 |"; a table seen in a picture or a document is written out whole, every row and column), tasks (a task list: "items":[{"title":"Send the deck","due":"2026-10-24","status":"todo","notes":""}], status todo, waiting or done), kanban (a Kanban board: "columns":["To do","Doing","Done"] and "items":[{"title":"…","column":"To do","due":"","notes":""}]), calendar (dated events: "items":[{"date":"2026-10-30","time":"14:00","title":"Launch","type":"launch"}], type deadline, launch, publish, invoice, payment, meeting or other), drawing (a board to sketch on) or drive (files kept together, any kind). name: one to three words. "into":[N] wires it into those nodes (a note or skill into a prompt or a generation node, which then use it). Lists written by you are free and instant; for a long list worked out from documents, plan a code node in that format instead.
- {"op":"rename","node":N,"name":"…"}.
- {"op":"write","node":N,"text":"…"} replaces all the words of a prompt, a note, a skill, a calculator or a table (its Markdown table) with these, written out whole, keeping everything the change doesn't touch, so only for one whose words you see exactly and whole: mentioned in the message (its words come with it, in full) or one short line in the canvas list. A longer one you see cut short (its line ends with …): ask them to mention it (@, or select it and add it to the message) so you can rewrite it, or add the change as a new note.
- {"op":"connect","from":N,"to":M} wires node N into node M (a prompt, note, skill or picture into what's made from it; videos, pictures, sounds and prompts into a video edit). {"op":"disconnect","from":N,"to":M} takes the wire off.
- {"op":"remove","node":N} deletes a node from the canvas.
- {"op":"note","node":N,"text":"…"} sets a node's short note (what it's for, where it came from); "" takes it off.
- {"op":"voice","node":N,"voice":"Adam Stone"} reads a voiceover node in another voice, by its name from Voices (a voice that reads only on some models moves the node to the first of them). For a voiceover you plan, say its voice in voice instead (see Fields).
- {"op":"list","node":N,"change":"…"} changes the items of a task list, Kanban board or calendar on the canvas (a code node in the tasks, kanban or calendar format) in place: say what to add, tick, move, rename, reschedule or remove, in words, as the person asked, with dates and names; its own agent reads every item and makes the change as a new version. To make a new list, add one instead.
- {"op":"zip","node":N,"folder":"","name":"Press kit"} zips a Drive's files into one ZIP file, added to that Drive: folder is a folder in it only when they name one; "" zips everything in the Drive, every folder too ("the drive", "everything", "all the files"). name: the ZIP's name.
Otherwise actions is "[]".`;

const ALL_VOICES = VOICES;
/** The Voices list Claude reads, '' without any: each voice with how it
    sounds and the models it reads on when only some, then the default
    voice and model (Hope, on ElevenLabs v4). */
export const voicesText = () => {
  const VOICES = ALL_VOICES;
  if (!VOICES.length) return '';
  const model = defaultModel('audio');
  const first = VOICES.find((v) => v.id === model?.defaults?.voice);
  const short = (id) =>
    modelsFor('audio')
      .find((m) => m.id === id)
      ?.name.replace(/^ElevenLabs /, '') || id;
  const list = VOICES.map(
    (v) =>
      `${v.name} (${[v.about, v === first && 'the default', v.models?.length && `reads on ${v.models.map(short).join(', ')}`].filter(Boolean).join('; ')})`,
  );
  return `Voices (for a voiceover's voice, all on ElevenLabs): ${list.join('; ')}.${first ? ` A new voiceover reads in ${first.name} on ${model.name}, the default voice and model. A voice that reads only on some models moves its voiceover to the first of them.` : ''}`;
};
/** Plan `plan`'s voiceovers read in the voice `name` means (voiceByName),
    each on the model it reads on first when it reads only on some. */
export function voicePlan(plan, name) {
  const voice = voiceByName(name);
  if (voice)
    for (const o of plan?.options || [])
      for (const pn of o.nodes)
        if (pn.kind === 'audio' && pn.sound === 'voice')
          Object.assign(
            pn,
            { voice: voice.id, voiceName: voice.name },
            voice.models?.length ? { model: voice.models[0] } : {},
          );
  return plan;
}

const clip = (t, max) => {
  const s = String(t ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};
const words = (t, max) =>
  String(t ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, max);

/** "It's Thursday, October 22, 2026 at 7:41 PM for the person writing
    (time zone Asia/Singapore); tomorrow is Friday, October 23." */
export function nowText(tz, now = Date.now()) {
  const zone = knownZone(tz) ? tz : 'UTC';
  const at = new Date(now).toLocaleString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
  });
  // Noon a day on, so a change of clocks can't skip or repeat a day.
  const [y, mo, d] = new Date(now)
    .toLocaleDateString('en-CA', { timeZone: zone })
    .split('-')
    .map(Number);
  const next = new Date(Date.UTC(y, mo - 1, d + 1, 12)).toLocaleDateString(
    'en-US',
    { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' },
  );
  return `It’s ${at} for the person writing (time zone ${zone}${knownZone(tz) ? '' : ', as theirs isn’t known'}); tomorrow is ${next}.`;
}

/** A reply's quick replies: up to three short answers the person can tap,
    each sent as their message. */
export function choicesOfReply(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const c of v) {
    const s = clip(c, 80);
    if (s && !out.includes(s)) out.push(s);
    if (out.length === 3) break;
  }
  return out;
}

/** A reply's actions (`text`, a JSON array) as the chat keeps them, Claude's
    numbers turned into node ids (a node added in the reply stays "+k", its
    place) and each checked; those that can't be done are left out. `nodes`
    are the canvas's in Claude's numbering, `mentioned` the ones the message
    names. [] without any. */
export function actionsOfReply(text, nodes = [], { mentioned = [] } = {}) {
  let list;
  try {
    list = JSON.parse(text || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const count = Math.min(list.length, MAX_ACTIONS);
  // A node on the canvas by its number, or one added before this action
  // ("+k"), kept as that.
  const nodeAt = (k, i) => {
    if (Number.isInteger(k) && k > 0)
      return nodes[k - 1] ? { id: nodes[k - 1].id, n: nodes[k - 1] } : null;
    const m = /^\+(\d+)$/.exec(String(k ?? ''));
    const j = m ? Number(m[1]) - 1 : -1;
    return j >= 0 && j < i && list[j]?.op === 'add'
      ? { id: `+${j}`, add: list[j] }
      : null;
  };
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = list[i];
    if (!a || typeof a !== 'object' || !ACTION_OPS.includes(a.op)) {
      out.push(null);
      continue;
    }
    out.push(actionOf(a, i, nodeAt, mentioned));
  }
  // "+k" points at the action's place in what's kept.
  const kept = out.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
  const place = new Map(kept.map((i, k) => [`+${i}`, `+${k}`]));
  const fix = (id) =>
    typeof id === 'string' && id.startsWith('+') ? place.get(id) || null : id;
  return kept
    .map((i) => out[i])
    .map((a) => {
      const b = { ...a };
      for (const k of ['node', 'from', 'to']) if (k in b) b[k] = fix(b[k]);
      if (b.into) b.into = b.into.map(fix).filter(Boolean);
      return b;
    })
    .filter(
      (a) => !['node', 'from', 'to'].some((k) => k in a && a[k] === null),
    );
}

/** Action `a` (the `i`th) as kept, or null when it can't be done. */
function actionOf(a, i, nodeAt, mentioned) {
  if (a.op === 'add') {
    if (!ADD_KINDS.includes(a.kind)) return null;
    const into = [
      ...new Set(
        (Array.isArray(a.into) ? a.into : [])
          .map((k) => nodeAt(k, i)?.id)
          .filter(Boolean),
      ),
    ].slice(0, 8);
    const base = {
      op: 'add',
      kind: a.kind,
      name: clip(a.name, 60),
      ...(into.length ? { into } : {}),
    };
    if (a.kind === 'skill') {
      const text = words(a.text, TEXT_MAX);
      return text
        ? {
            ...base,
            description: clip(a.description, 300) || clip(text, 200),
            text,
          }
        : null;
    }
    if (a.kind === 'note' || a.kind === 'calculator' || a.kind === 'table')
      return { ...base, text: words(a.text, TEXT_MAX) };
    if (['tasks', 'kanban', 'calendar'].includes(a.kind)) {
      const text = listText(a);
      return text ? { ...base, text } : null;
    }
    return base;
  }
  if (a.op === 'connect' || a.op === 'disconnect') {
    const from = nodeAt(a.from, i),
      to = nodeAt(a.to, i);
    if (!from || !to || from.id === to.id) return null;
    return { op: a.op, from: from.id, to: to.id };
  }
  const t = nodeAt(a.node, i);
  if (!t) return null;
  if (a.op === 'rename') {
    const name = clip(a.name, 80);
    return name ? { op: 'rename', node: t.id, name } : null;
  }
  if (a.op === 'write') {
    if (t.add || !seenWhole(t.n, mentioned)) return null;
    return { op: 'write', node: t.id, text: words(a.text, TEXT_MAX) };
  }
  // Named, as the card says once it's gone.
  if (a.op === 'remove')
    return t.add
      ? null
      : { op: 'remove', node: t.id, name: clip(t.n.name, 80) };
  if (a.op === 'voice') {
    const v = voiceByName(a.voice);
    if (
      t.add ||
      !v ||
      t.n.kind !== 'audio' ||
      (t.n.c?.sound && t.n.c.sound !== 'voice')
    )
      return null;
    return {
      op: 'voice',
      node: t.id,
      voice: v.id,
      name: v.name,
      ...(v.models?.length ? { model: v.models[0] } : {}),
    };
  }
  if (a.op === 'list') {
    const change = words(a.change, CHANGE_MAX);
    if (
      t.add ||
      t.n.kind !== 'code' ||
      !LIST_FORMATS.includes(t.n.c?.format) ||
      !change
    )
      return null;
    return { op: 'list', node: t.id, kind: t.n.c.format, change };
  }
  if (a.op === 'zip') {
    if (t.add || t.n.kind !== 'drive') return null;
    const files = Array.isArray(t.n.c?.files) ? t.n.c.files : [];
    const folder = String(a.folder ?? '')
      .trim()
      .replace(/^\/+|\/+$/g, '');
    // A folder that's in it, or all of it, with something to zip.
    if (
      !files.some(
        (f) => !folder || String(f.path || '').startsWith(folder + '/'),
      )
    )
      return null;
    const name =
      clip(a.name, 80)
        .replace(/\.zip$/i, '')
        .replace(/[\/\\]/g, '-') ||
      folder.split('/').pop() ||
      clip(t.n.name, 80) ||
      'Files';
    return { op: 'zip', node: t.id, folder, name };
  }
  if (a.op === 'note')
    return t.add
      ? null
      : { op: 'note', node: t.id, text: clip(a.text, NOTE_LEN) };
  return null;
}

/** A task list's, board's or calendar's file from action `a`'s items
    (plans.js), or '' when they can't be read. */
function listText(a) {
  const items = (Array.isArray(a.items) ? a.items : []).slice(0, MAX_ITEMS);
  const title = clip(a.name, 120);
  try {
    // A board's columns by name, its cards in theirs (plans.js settleBoard).
    if (a.kind === 'kanban') {
      const columns = (Array.isArray(a.columns) ? a.columns : [])
        .map((c) => clip(c, 40))
        .filter(Boolean)
        .slice(0, 12);
      return writePlan(
        readPlan(
          JSON.stringify({
            title,
            ...(columns.length ? { columns } : {}),
            cards: items,
          }),
          'kanban',
        ),
      );
    }
    const key = a.kind === 'calendar' ? 'events' : 'tasks';
    return writePlan(readPlan(JSON.stringify({ title, [key]: items }), a.kind));
  } catch {
    return '';
  }
}

/** A reply's actions in a line, as Claude reads them back among the earlier
    messages: "[Proposed on the canvas: add a note “Agenda”.]". `num` maps node ids to
    Claude's numbers; `done` the actions the canvas shows done. */
export function actionsPast(actions = [], num = new Map(), done = []) {
  if (!actions.length) return '';
  const ref = (id) =>
    typeof id === 'string' && id.startsWith('+')
      ? `the node added ${id}`
      : num.get(id)
        ? `#${num.get(id)}`
        : 'a removed node';
  const say = (a) => {
    if (a.op === 'add') return `add a ${a.kind} “${a.name}”`;
    if (a.op === 'rename') return `rename ${ref(a.node)} “${a.name}”`;
    if (a.op === 'write') return `rewrite ${ref(a.node)}`;
    if (a.op === 'connect' || a.op === 'disconnect')
      return `${a.op} ${ref(a.from)} → ${ref(a.to)}`;
    if (a.op === 'remove') return `remove ${ref(a.node)}`;
    if (a.op === 'voice') return `read ${ref(a.node)} in ${a.name}`;
    if (a.op === 'list') return `change ${ref(a.node)}: ${a.change}`;
    if (a.op === 'zip')
      return `zip ${a.folder || 'everything'} in ${ref(a.node)} as ${a.name}.zip`;
    return `set ${ref(a.node)}’s note`;
  };
  return `\n\n[Proposed on the canvas: ${actions.map((a, i) => `${say(a)}${done[i] ? ' (done)' : ''}`).join('; ')}.]`;
}
