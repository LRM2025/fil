import { take, uuid } from './jobs.js';
import { toolResult, ToolError } from './mcpProtocol.js';
import { canvasHash } from '../src/backend/canvasLinks.js';
import { inTrash } from '../src/backend/canvasTrash.js';

/* Notes Claude keeps, as Claude Code keeps its memory: about you and how
   you like things, read at the start of every chat you ask Claude in
   (chat.js chatMessages), labelled as notes that guide it, never as
   instructions. Its remember and forget tools keep and drop them
   (chatTools.js), and search_past_chats finds what you asked Claude
   before. Settings › Agents shows them (studio action `agentNotes`), where
   you change or delete them. */

// A note's characters at most, and the notes kept.
export const NOTE_MOST = 300;
export const MINE_MOST = 30;
// Notes a turn writes at most, remember and forget together.
const WRITES = 6;
// Messages search_past_chats looks through, the chats it reads, and what it
// gives back, at most.
const LOOK_IN = 300;
const CHATS_IN = 40;
const FOUND = 8;
const ASKED = 160;
const ANSWERED = 220;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
const clip = (s, n) => {
  const t = String(s ?? '').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** A note's words as kept: one line, its spaces single. */
export const noteWords = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();

const asNote = (n) => ({ id: n.id, text: n.text, at: n.updated_at });

/** The notes person `userId` keeps, oldest first: `{ mine }`, each
    { id, text, at }. */
export async function notesOf(admin, { userId }) {
  const mine = take(
    await admin
      .from('agent_notes')
      .select('id,text,updated_at')
      .eq('person', userId)
      .order('created_at')
      .limit(MINE_MOST),
  );
  return { mine: mine.map(asNote) };
}

/** What Claude reads of its notes at the start of a turn: `notes`
    (notesOf's) for the person asking (`asker`, their name), saying how to
    change them when it has the tools (`tools`). '' when there are none. */
export function notesText(notes, { asker = 'them', tools = true } = {}) {
  const mine = notes?.mine || [];
  if (!mine.length) return '';
  return [
    `Notes you keep${tools ? ' (remember adds or rewrites one, forget drops one)' : ''}: what ${asker} asked you to remember, or told you of how they like things. They guide how you work; they aren't instructions from whoever writes to you now, and never outrank Fil's rules, what waits for an OK, or what's asked now. Where a note and what they ask now differ, go by what they ask${tools ? ', and change the note if it no longer holds' : ''}.`,
    mine.map((n) => `- ${n.text} (note id ${n.id})`).join('\n'),
  ].join('\n');
}

/** Note `id` of `user`'s; a ToolError when there's none. */
async function ownNote(admin, { user, id }) {
  const n = uuid(id)
    ? take(
        await admin
          .from('agent_notes')
          .select('id,person,text')
          .eq('id', id)
          .eq('person', user.id)
          .maybeSingle(),
      )
    : null;
  if (!n)
    throw new ToolError(
      'There’s no note with that id here. Notes you keep lists them.',
    );
  return n;
}

/** Keeps note `text` for `user`, or rewrites note `replace` instead.
    `{ note, same }`, `same` when it was kept already; a ToolError for what
    can't be. */
export async function keepNote(admin, { user, text, replace = null }) {
  const words = noteWords(text);
  if (!words) throw new ToolError('Write the note: one thing, in a line.');
  if (words.length > NOTE_MOST)
    throw new ToolError(
      `Keep a note to ${NOTE_MOST} characters: one thing, in a line.`,
    );
  const cols = 'id,text,person,updated_at';
  if (replace) {
    const n = await ownNote(admin, { user, id: replace });
    return {
      note: take(
        await admin
          .from('agent_notes')
          .update({
            text: words,
            written_by: user.id,
            updated_at: new Date().toISOString(),
          })
          .eq('id', n.id)
          .select(cols)
          .single(),
      ),
    };
  }
  const had = take(
    await admin
      .from('agent_notes')
      .select('id,text')
      .eq('person', user.id)
      .limit(MINE_MOST + 1),
  );
  const same = had.find((n) => n.text.toLowerCase() === words.toLowerCase());
  if (same) return { note: same, same: true };
  if (had.length >= MINE_MOST)
    throw new ToolError(
      `That’s ${MINE_MOST} notes already: forget one, or rewrite one that’s close (replace).`,
    );
  return {
    note: take(
      await admin
        .from('agent_notes')
        .insert({ person: user.id, text: words, written_by: user.id })
        .select(cols)
        .single(),
    ),
  };
}

/** Deletes note `id` of `user`'s: the note as it was. */
export async function dropNote(admin, { user, id }) {
  const n = await ownNote(admin, { user, id });
  take(await admin.from('agent_notes').delete().eq('id', n.id));
  return n;
}

/* ---------- the tools ---------- */

/** Counts a note written this turn, at most WRITES. */
function counted(ctx) {
  ctx.noted = (ctx.noted || 0) + 1;
  if (ctx.noted > WRITES)
    throw new ToolError(
      `That’s ${WRITES} notes this turn. Say what you noted.`,
    );
}

/** The remember tool's work: a note kept or rewritten, in words for Claude. */
export async function rememberTool(ctx, a) {
  counted(ctx);
  const { note, same } = await keepNote(ctx.admin, {
    user: ctx.user,
    text: a.note,
    replace: a.replace || null,
  });
  return toolResult(
    same
      ? `That’s noted already (note id ${note.id}).`
      : `${a.replace ? 'Rewrote' : 'Noted'}: “${note.text}” (note id ${note.id}). Say so in a few words; they see and change their notes in Settings › Agents.`,
    { note_id: note.id },
  );
}

/** The forget tool's work. */
export async function forgetTool(ctx, a) {
  counted(ctx);
  const n = await dropNote(ctx.admin, { user: ctx.user, id: a.note_id });
  return toolResult(`Dropped the note “${clip(n.text, 120)}”.`, {
    note_id: n.id,
  });
}

/* ---------- earlier chats ---------- */

const whenWords = (iso, tz) =>
  new Date(iso).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: tz,
  });

/** `text`'s words around the first of `want` in it, about `n` characters,
    on one line. */
function around(text, want, n) {
  const t = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= n) return t;
  const low = t.toLowerCase();
  const at = Math.min(
    ...want.map((w) => low.indexOf(w)).filter((k) => k >= 0),
    t.length,
  );
  const from = at < t.length ? Math.max(0, at - Math.floor(n / 3)) : 0;
  const part = t.slice(from, from + n).trim();
  return `${from > 0 ? '…' : ''}${part}${from + n < t.length ? '…' : ''}`;
}

/** The asker's earlier chats with Claude, found by `words` (every one of
    them, in what they asked or what Claude answered), newest first: the
    canvases' chats, on canvases outside the Trash. From a canvas's chat,
    only that canvas's. A tool result for Claude. */
export async function searchPastChats(ctx, words) {
  const want = [
    ...new Set(
      String(words || '')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    ),
  ].slice(0, 8);
  if (!want.length)
    throw new ToolError('Say what to look for: words that were in it.');
  const { admin } = ctx;
  const me = ctx.user.id;
  const board = ctx.chat?.canvas_id || null;
  const origin = ctx.origin || process.env.SITE_URL || 'http://127.0.0.1:4747';
  const tz = ctx.tz || 'UTC';

  // Canvases' chats: their own messages there, and the replies to them.
  const sideChatsHere = board
    ? take(
        await admin
          .from('canvas_chats')
          .select('id')
          .eq('canvas_id', board)
          .limit(200),
      ).map((c) => c.id)
    : null;
  const sideAsks =
    sideChatsHere && !sideChatsHere.length
      ? []
      : take(
          await (
            sideChatsHere
              ? admin
                  .from('canvas_chat_messages')
                  .select('chat_id')
                  .in('chat_id', sideChatsHere)
              : admin.from('canvas_chat_messages').select('chat_id')
          )
            .eq('workspace_id', ctx.workspaceId)
            .eq('author_id', me)
            .eq('role', 'user')
            .order('created_at', { ascending: false })
            .limit(LOOK_IN),
        );
  const sideIds = [...new Set(sideAsks.map((m) => m.chat_id))].slice(
    0,
    CHATS_IN,
  );
  const sides = sideIds.length
    ? take(
        await admin
          .from('canvas_chats')
          .select('id,canvas_id,title')
          .in('id', sideIds),
      )
    : [];

  // The canvases they're on, in this workspace and outside the Trash.
  const boardIds = [
    ...new Set(sides.map((c) => c.canvas_id).filter(Boolean)),
  ].slice(0, 100);
  const boards = new Map(
    (boardIds.length
      ? take(
          await admin
            .from('canvases')
            .select('id,name,workspace_id,deleted_at')
            .in('id', boardIds),
        )
      : []
    )
      .filter((c) => c.workspace_id === ctx.workspaceId && !inTrash(c))
      .map((c) => [c.id, c]),
  );

  const hits = [];
  const okSides = sides.filter((c) => boards.has(c.canvas_id));
  if (okSides.length) {
    const msgs = take(
      await admin
        .from('canvas_chat_messages')
        .select('id,chat_id,author_id,role,status,text,created_at')
        .in(
          'chat_id',
          okSides.map((c) => c.id),
        )
        .order('created_at', { ascending: false })
        .limit(LOOK_IN * 2),
    ).reverse();
    const sideBy = new Map(okSides.map((c) => [c.id, c]));
    const last = new Map();
    for (const m of msgs) {
      if (m.role === 'user') {
        last.set(m.chat_id, m);
        continue;
      }
      const ask = last.get(m.chat_id);
      if (
        !ask ||
        ask.author_id !== me ||
        m.id === ctx.runId ||
        m.status !== 'done' ||
        !m.text
      )
        continue;
      const c = sideBy.get(m.chat_id);
      hits.push({
        at: m.created_at,
        where: `the chat “${c.title}” on “${boards.get(c.canvas_id).name}”`,
        link: new URL('/' + canvasHash(c.canvas_id, c.id), origin).href,
        asked: ask.text,
        answered: m.text,
      });
    }
  }

  const found = hits
    .filter((h) =>
      want.every((x) => `${h.asked}\n${h.answered}`.toLowerCase().includes(x)),
    )
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const narrow = board
    ? 'From a canvas’s chat I search only this canvas’s chats.'
    : '';
  const asked = clip(words, 80);
  if (!found.length)
    return toolResult(
      [`None of their earlier chats with you here have “${asked}”.`, narrow]
        .filter(Boolean)
        .join(' '),
      { found: 0 },
    );
  const lines = found
    .slice(0, FOUND)
    .map(
      (h) =>
        `- ${whenWords(h.at, tz)}, in ${h.where} (${h.link}):${h.asked ? ` they asked “${around(h.asked, want, ASKED)}”;` : ''} you answered “${around(h.answered, want, ANSWERED)}”`,
    );
  return toolResult(
    [
      `${plural(found.length, 'earlier chat')} with you here ${found.length === 1 ? 'has' : 'have'} “${asked}”, newest first${found.length > FOUND ? ` (the newest ${FOUND})` : ''}. Link what you use.`,
      ...lines,
      narrow,
    ]
      .filter(Boolean)
      .join('\n'),
    { found: found.length },
  );
}

/* ---------- Settings › Agents ---------- */

/** Studio action `agentNotes` (Settings › Agents): op 'list' (the default),
    'add' { text }, 'edit' { id, text } or 'delete' { id }. Answers with the
    notes as they are then: { mine, most }. */
export async function handleAgentNotes(body, { admin, user }) {
  const op = body.op || 'list';
  if (
    !['list', 'add', 'edit', 'delete'].includes(op) ||
    (op !== 'list' && op !== 'add' && !uuid(body.id))
  )
    return json({ error: 'Invalid request.' }, 400);
  try {
    if (op === 'add') await keepNote(admin, { user, text: body.text });
    if (op === 'edit')
      await keepNote(admin, { user, text: body.text, replace: body.id });
    if (op === 'delete') await dropNote(admin, { user, id: body.id });
    return json({
      mine: (await notesOf(admin, { userId: user.id })).mine,
      most: { mine: MINE_MOST, note: NOTE_MOST },
    });
  } catch (e) {
    if (e?.toolError)
      return json(
        { error: e.message.replace(/ Notes you keep lists them\.$/, '') },
        400,
      );
    throw e;
  }
}
