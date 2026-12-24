import { take, uuid } from './jobs.js';
import { canvasToolDefs, runHeld, runTool, stepWords } from './chatTools.js';
import { joinRecords, turnRecorder, undoTurn } from './turnUndo.js';
import { TURN_UNDO_MS, undoable } from '../src/data/turnUndo.js';

/* A canvas's chat (server/chat.js) working with Fil's tools
   (server/agentTurn.js), as Claude Code works with its own: Claude reads
   the canvas whole, works on it, checks what its runs made and goes on,
   round after round, seeing what each tool answered, before it answers in
   its reply's JSON. It works on the server, so it carries on with the chat
   closed.

   What costs money or can't be undone goes by the person's approvals
   (runTool): a paid tool is priced first and starts at once within what
   this chat lets start unasked (made.auto, Approvals.jsx), else it's kept
   on the reply (plan.agent.held) with its price, for one press of Run
   (chatHeld); removing nodes waits for Do it. What it did, step by step,
   is kept on the reply too (plan.agent.did), which the chat shows and
   Claude reads back in the next message.

   What it changes on the canvas is recorded as it changes it (turn.rec,
   turnUndo.js) and kept on the reply too (plan.agent.undo), for its Undo
   (chatUndo), and for its message edited and asked again (chat.js
   chatAgain), which undoes it first. */

// Rounds and time a reply may take with its tools, and how often its row
// says it's still at work while one tool takes long (a reply quiet for
// chat.js's STALE may be written again).
export const CHAT_ROUNDS = 14;
export const CHAT_TURN_MS = 6 * 60 * 1000;
const BEAT_MS = 60 * 1000;
// A Run that began and never said how it went, after this long, can be
// pressed again (ChatPanel.jsx shows its buttons).
export const STUCK_MS = 2 * 60 * 1000;
// What a reply keeps of what it did.
const DID_MOST = 40;

// Reads the chat's own tool set answers itself (agentReads.js): skills
// and links read, and skills found on GitHub and installed.
const READS = new Set([
  'read_skill',
  'read_url',
  'find_skill',
  'install_skill',
]);

// What Claude's told when a reply has no more room.
export const OUT_OF_ROOM = `This reply ends here: no more tools. Answer now in your JSON with what's done so far, linked, and when work they asked for is still left, say what in a line and set done to false, so the chat goes on with it.`;

/** What Claude's told of its tools, after the chat's own brief. */
export const TOOLS_BRIEF = `You also have Fil's tools, the ones agents working through Fil's MCP server use. With them you work on the canvas yourself and see what each one did before you answer, round after round: look, do, check, go on. Your reply's JSON is the last thing you write, once the work you can do now is done. Where this says otherwise than the brief above, this is how you work now.
- Look before you answer about something or change it: get_canvas reads nodes whole (a page's files, a document's words, every output of a run), check_node shows how a run went with its pictures (its wait waits for one still going), and get_site, read_file and get_video read the rest. You work on this canvas alone. The canvas above gives its own id in its tag, numbers its nodes (#1, #2…) and gives each one's id: tools take the ids (canvas_id, node_id).
- Check your work before you say it's done: after you build or change a page, a site, a video edit, a 3D model, slides or a drawing, look at it (look shows it as people see it in Fil), fix what's off, then reply. When look says a picture isn't drawn yet, say so rather than calling it done unseen.
- Free changes you make yourself, now, with the tools, never as a card to press: renaming a node or rewriting its words (update_node), adding a note, prompt or document (add_prompt, add_document, add_node), wiring nodes (connect), editing a page's or a site's files, content, colours or components (write_file, set_data, set_variables, set_component), adding a page or a section, organizing (arrange). Make the change, then say in your reply what you did, linked. Leave actions and arrange empty for what you've done.
- Cards stay for what the person should see or press first: a plan of new things to generate (pictures, videos, 3D models, pages, sounds), a list's items (list), a ZIP, a voice, a capture, questions and quick replies.
- generate is for a node that's already there: running one again, one you set up with the tools, or the next step of a task once a run you checked is done. Call it, and every tool that takes max_cents, as you'd run it: Fil goes by the person's approvals. Its result says which way it went: within what this chat lets start without asking it has started; anything else waits under your reply with its price, for one press of Run. Never say something is made before it is: you're told, or check_node shows you.
- Removing nodes waits for their OK the same way: call the tool and say what's waiting.
- Notes you keep, as Claude Code keeps its memory: when they say "remember …", correct you on something that will come up again, or say how they always want something, keep it with remember, one fact in a line, read in every chat they ask you in. Never for a one-off detail of the task in hand, a secret, or what the canvas already shows. Rewrite a note that's changed (replace) rather than adding another, and forget one they want gone. When they mean something from an earlier chat, search_past_chats finds it in this canvas's chats.
- The web: web_search searches it for what's current or isn't on the canvas (news, a product's docs, prices, a launch), and web_fetch reads a page whose link is in the chat, on the canvas or in a search's results. Use them when the answer needs the web, not for what the canvas shows. Say where what you found comes from, linked.
- A request that takes several steps: call todo_list first with them, then again as each starts and is done, so the person sees where you are. Not for one or two steps.
- Link a node you made or changed with a tool as [its name](node:<its id>), so the chat shows it with its picture.
- Between tools you write nothing: the one thing you write is your reply's JSON, at the end. Call a tool only for what it does, with real input; never one to pass a turn. Once the work is done, call done, then write the JSON.
- Your reply is about what they asked: what you did, found and made. Leave out any call that did nothing for it.`;

/** What Claude's told when it's asked from an editor's Agent tab (the 3D,
    Slides and video editors): the editor holds what it has open, as it is
    on the person's screen, so that's changed through the reply's own
    field, which the editor makes at once; Fil's tools are for everything
    else, as in the canvas's chat. */
export const EDITOR_BRIEF = {
  video: `You're asked from the video editor, which has a video edit open: change that edit with your reply's video fields, as its rules say, never with Fil's tools (write_file, edit_video and the like on it would be undone by the editor). Fil's tools are for the rest: reading the canvas and its runs, new pictures, videos and sounds for it (generate), skills, the web.`,
  '3d': `You're asked from the 3D editor, which has a 3D model open: change that model with model3d_edit, as its rules say, never with Fil's tools (edit_model and the like on it would be undone by the editor). Fil's tools are for the rest: reading the canvas, pictures for it (generate), skills, the web.`,
  deck: `You're asked from the Slides editor, which has a deck open: change that deck with deck_edit, as its rules say, never with Fil's tools (write_file and the like on it would be undone by the editor). Fil's tools are for the rest: reading the canvas, pictures and videos for its slides (generate), skills, the web.`,
  design: `You're asked from Design, which has a page open: change that page with page_change, as its rules say, never with Fil's tools (write_file, update_node and the like on it would be undone by the editor). Fil's tools are for the rest: reading the page (read_file) and the canvas, the web, skills, pictures and videos for the canvas (generate), notes.`,
};

/** Claude's tools for reply `replyId` to message `ask` in `chat` on
    `canvas`, as `asker`: what to send (tools),
    how a tool use runs (run), and what the reply keeps of the turn
    (kept()). `reads` runs the chat's own reads, and `own` an editor's
    ({ tools, names, run(use), words(use) }: the Slides editor's
    read_slides, deckChat.js); `step(words)` shows what it's doing in the
    reply's place; `beat()` says it's still at work. */
export function chatAgent(
  admin,
  {
    asker,
    name,
    ask,
    replyId,
    canvas,
    chat,
    reads,
    own = null,
    startCode,
    origin,
    step,
    beat = () => {},
    todo = () => {},
    editor = '',
  },
) {
  // What this chat lets start without asking, a run and in all
  // (ChatPanel.jsx sends the smaller of its cap and what the task has left).
  const cap = Number(ask.made?.auto) || 0;
  const turn = {
    held: [],
    touched: new Set(),
    changes: [],
    asker: { id: asker.id, name: name || 'them' },
    auto: [],
    started: [],
    ran: 0,
    cap,
    task: {},
    left: () => cap - turn.ran,
    step,
    took: [],
    did: [],
    // Its plan's checklist, on the reply as it changes (runTool).
    onTodo: todo,
    // What it writes to the canvas, for its Undo.
    rec: turnRecorder(),
  };
  const ctx = {
    admin,
    user: asker,
    key: null,
    client: 'Claude in a canvas chat',
    origin,
    startCode,
    tz: ask.made?.tz || 'UTC',
    workspaceId: canvas.workspace_id,
    chat: { canvas_id: canvas.id, node_id: chat.id, thread_id: null },
    runId: replyId,
    changes: turn.changes,
    payment: ask.made?.pay || null,
    carry: null,
    reads,
    // Its steps are on its reply, not in a log on the canvas.
    noLog: true,
    wrote: turn.rec.wrote,
  };
  let beating = null;
  // (An editor's own after Fil's, past their cached prefix.)
  const tools = [...canvasToolDefs(), ...(own?.tools || [])];
  const takesCanvas = new Set(
    tools
      .filter((t) => t.input_schema?.properties?.canvas_id)
      .map((t) => t.name),
  );
  return {
    tools,
    // (Asked from an editor, what it has open is changed its own way.)
    brief: editor ? `${TOOLS_BRIEF}\n${EDITOR_BRIEF[editor]}` : TOOLS_BRIEF,
    turn,
    /** Says it's still at work, now and then, until kept() or stop(). */
    begin() {
      beating ||= setInterval(beat, BEAT_MS);
    },
    async run(use) {
      if (own?.names.has(use.name)) {
        const what = own.words(use);
        step(what);
        const r = await own.run(use);
        turn.did.push({
          tool: use.name,
          what,
          ...(r?.is_error ? { failed: true } : {}),
        });
        return r;
      }
      if (READS.has(use.name)) {
        step(stepWords(use.name, use.input || {}));
        const r = await reads.run(use);
        turn.did.push({
          tool: use.name,
          what: stepWords(use.name, use.input || {}),
          ...(r?.is_error ? { failed: true } : {}),
        });
        return r;
      }
      // On this canvas alone.
      if (takesCanvas.has(use.name)) {
        const on = use.input?.canvas_id ?? canvas.id;
        if (on !== canvas.id) {
          turn.did.push({
            tool: use.name,
            what: stepWords(use.name, use.input || {}),
            failed: true,
          });
          return {
            content: `In this canvas’s chat you work on this canvas only (canvas_id ${canvas.id}).`,
            is_error: true,
          };
        }
        use = { ...use, input: { ...use.input, canvas_id: on } };
      }
      return runTool(ctx, turn, use);
    },
    /** The turn as the reply keeps it (plan.agent), or null when it used
        no tools. */
    kept() {
      clearInterval(beating);
      beating = null;
      if (!turn.did.length && !turn.todo) return null;
      const undo = turn.rec.kept(turn.started.map((x) => x.job_id));
      const held = turn.held.map(
        ({ id, tool, args, what, price, canvas: c, node, icon, why }) => ({
          id,
          tool,
          args,
          what,
          price,
          ...(c ? { canvas: c } : {}),
          ...(node ? { node } : {}),
          ...(icon ? { icon } : {}),
          ...(why ? { why } : {}),
        }),
      );
      return {
        state: held.length ? 'waiting' : 'done',
        did: turn.did.slice(-DID_MOST),
        ...(turn.todo ? { todo: turn.todo } : {}),
        ...(held.length
          ? { held, price: held.reduce((s, h) => s + (h.price || 0), 0) }
          : {}),
        ...(turn.auto.length
          ? {
              auto: turn.auto.map(({ what, price, node }) => ({
                what,
                price,
                ...(node ? { node } : {}),
              })),
            }
          : {}),
        ...(turn.started.length
          ? {
              started: turn.started.map(({ job_id, node }) => ({
                job: job_id,
                ...(node ? { node } : {}),
              })),
            }
          : {}),
        ...(turn.ran ? { ran: turn.ran } : {}),
        ...(undo ? { undo } : {}),
      };
    },
    stop() {
      clearInterval(beating);
    },
  };
}

/** The chatHeld action: the person who asked runs what reply `messageId`
    keeps for their OK (op run, as it was priced), or lets it go (op
    skip). The runs it starts are kept on the reply (plan.agent.started),
    so the chat's task waits for them and carries on. */
export async function chatHeld(admin, { body, user, json, startCode = null }) {
  if (!uuid(body.messageId) || !['run', 'skip'].includes(body.op))
    return json({ error: 'Invalid request.' }, 400);
  const reply = take(
    await admin
      .from('canvas_chat_messages')
      .select('*')
      .eq('id', body.messageId)
      .eq('role', 'assistant')
      .maybeSingle(),
  );
  const a = reply?.plan?.agent;
  // (One that began running and never said how it went is waiting again.)
  const stuck =
    a?.state === 'running' &&
    Date.now() - Date.parse(reply.updated_at) > STUCK_MS;
  if (!reply || !(a?.state === 'waiting' || stuck) || !a.held?.length)
    return json({ error: 'There’s nothing waiting to run here.' }, 409);
  const ask = take(
    await admin
      .from('canvas_chat_messages')
      .select('id,author_id,made')
      .eq('chat_id', reply.chat_id)
      .eq('role', 'user')
      .lt('created_at', reply.created_at)
      .order('created_at', { ascending: false })
      .limit(1),
  )[0];
  if (ask?.author_id !== user.id)
    return json({ error: 'Only the person who asked can run this.' }, 403);
  const chat = take(
    await admin
      .from('canvas_chats')
      .select('id,canvas_id,workspace_id')
      .eq('id', reply.chat_id)
      .single(),
  );
  const now = new Date().toISOString();
  // Claimed once, however many times it's pressed.
  const claim = (agent) =>
    admin
      .from('canvas_chat_messages')
      .update({ plan: { ...reply.plan, agent }, updated_at: now })
      .eq('id', reply.id)
      .eq('updated_at', reply.updated_at)
      .select('*');
  if (body.op === 'skip') {
    const [row] = take(await claim({ ...a, state: 'skipped' }));
    return row
      ? json({ message: row })
      : json({ error: 'There’s nothing waiting to run here.' }, 409);
  }
  const [claimed] = take(await claim({ ...a, state: 'running' }));
  if (!claimed) return json({ error: 'It’s already running.' }, 409);
  const ctx = {
    admin,
    user,
    key: null,
    client: 'Claude in a canvas chat',
    origin: process.env.SITE_URL || 'http://127.0.0.1:4747',
    startCode,
    tz: ask.made?.tz || 'UTC',
    workspaceId: chat.workspace_id,
    chat: { canvas_id: chat.canvas_id, node_id: chat.id, thread_id: null },
    runId: reply.id,
    changes: [],
    payment: 'personal',
    carry: null,
    noLog: true,
  };
  // What it changes, joining what the reply's Undo puts back (a node it
  // removed comes back; one a run started on stays).
  const rec = turnRecorder(a.undo?.since || reply.created_at);
  ctx.wrote = rec.wrote;
  try {
    const { lines, started } = await runHeld(ctx, a.held);
    const undo = joinRecords(a.undo, rec.kept(started.map((x) => x.job_id)));
    const agent = {
      ...a,
      state: 'ran',
      ran: { by: user.id, at: now, lines: lines.slice(0, 10) },
      ...(started.length || a.started?.length
        ? {
            started: [
              ...(a.started || []),
              ...started.map((s) => ({
                job: s.job_id,
                ...(s.node ? { node: s.node } : {}),
              })),
            ],
          }
        : {}),
      ...(undo ? { undo } : {}),
    };
    const row = take(
      await admin
        .from('canvas_chat_messages')
        .update({
          plan: { ...reply.plan, agent },
          updated_at: new Date().toISOString(),
        })
        .eq('id', reply.id)
        .select('*')
        .single(),
    );
    // Its runs start now: the chat is looked at for its task's next step
    // while they go, open or closed (chatCarry.js).
    await admin
      .from('canvas_chats')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', chat.id);
    return json({ message: row });
  } catch (e) {
    // Waiting again, to press once more.
    console.error('Chat Run failed', reply.id, e?.message);
    await admin
      .from('canvas_chat_messages')
      .update({
        plan: { ...reply.plan, agent: a },
        updated_at: new Date().toISOString(),
      })
      .eq('id', reply.id);
    return json({ error: 'That didn’t run. Try again in a moment.' }, 500);
  }
}

/** Undoes what reply `reply` changed on the canvas with Fil's tools (its
    plan.agent.undo, turnUndo.js), as `user`: claimed once, however many
    times it's pressed, and what it did kept on the reply as
    plan.agent.undo.undone, in place of what it recorded. Runs started from
    it (its Run) stay, with their nodes. Resolves to { undone, message },
    or null when it's undone already or being undone. */
export async function undoReply(admin, reply, user) {
  const a = reply.plan?.agent;
  const u = a?.undo;
  if (!undoable(u)) return null;
  const [claimed] = take(
    await admin
      .from('canvas_chat_messages')
      .update({
        plan: {
          ...reply.plan,
          agent: { ...a, undo: { ...u, state: 'undoing' } },
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', reply.id)
      .eq('updated_at', reply.updated_at)
      .select('*'),
  );
  if (!claimed) return null;
  try {
    const d = await undoTurn(admin, {
      u,
      user,
      runs: (a.started || []).map((x) => x.node).filter(Boolean),
    });
    const undone = {
      by: user.id,
      at: new Date().toISOString(),
      ...d,
      kept: d.kept.slice(0, 12),
    };
    const message = take(
      await admin
        .from('canvas_chat_messages')
        .update({
          plan: {
            ...reply.plan,
            agent: { ...a, undo: { since: u.since, canvas: u.canvas, undone } },
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', reply.id)
        .select('*')
        .single(),
    );
    return { undone, message };
  } catch (e) {
    // As it was, to press again.
    console.error('Chat undo failed', reply.id, e?.message);
    await admin
      .from('canvas_chat_messages')
      .update({ plan: reply.plan, updated_at: new Date().toISOString() })
      .eq('id', reply.id);
    throw e;
  }
}

/** The chatUndo action: puts back what reply `messageId` changed on the
    canvas, within TURN_UNDO_MS. */
export async function chatUndo(admin, { body, user, json }) {
  if (!uuid(body.messageId)) return json({ error: 'Invalid request.' }, 400);
  const reply = take(
    await admin
      .from('canvas_chat_messages')
      .select('*')
      .eq('id', body.messageId)
      .eq('role', 'assistant')
      .maybeSingle(),
  );
  const u = reply?.plan?.agent?.undo;
  if (!u)
    return json(
      { error: 'Claude didn’t change the canvas in this reply.' },
      404,
    );
  if (!undoable(u) || reply.status !== 'done')
    return json({ error: 'That’s undone already.' }, 409);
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
    return json(
      { error: 'Only the person who asked can undo what Claude did.' },
      403,
    );
  if (Date.now() - Date.parse(u.since) > TURN_UNDO_MS)
    return json({ error: 'That can’t be undone any more.' }, 410);
  const out = await undoReply(admin, reply, user);
  return out ? json(out) : json({ error: 'That’s undone already.' }, 409);
}
