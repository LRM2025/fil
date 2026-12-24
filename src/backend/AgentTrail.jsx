import { useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import { keptWords, undoAsk } from '../data/turnUndo.js';
import './agentTrail.css';

/* What Claude did with Fil's tools in a reply, step by step, as Claude Code
   lists its tool calls: folded to one line ("6 steps"), and opened, each
   step in its words with the node it was on and how it went (waiting for
   your OK, started within your auto budget, didn't work). The chat shows it
   under Claude's words (ChatPanel.jsx, the reply's plan.agent.did,
   server/chatAgent.js). Beside it, Undo for a reply that changed a canvas, as
   Claude Code rewinds a prompt (server/turnUndo.js): asked first, then Undone,
   with what stayed as it was. */

// A step's icon, by the tool it used.
const ICONS = {
  get_canvas: 'eye',
  look: 'eye',
  list_canvases: 'canvas',
  check_node: 'check',
  get_site: 'globe',
  read_file: 'file',
  read_url: 'link',
  read_skill: 'book',
  web_search: 'search',
  web_fetch: 'link',
  search_library: 'search',
  update_node: 'pencil',
  write_file: 'code',
  set_data: 'code',
  set_variables: 'code',
  set_component: 'code',
  add_prompt: 'sticky',
  add_document: 'file',
  add_node: 'plus',
  add_nodes: 'plus',
  add_page: 'plus',
  add_section: 'layers',
  add_canvas_page: 'plus',
  update_canvas_page: 'pencil',
  connect: 'link',
  arrange: 'layers',
  remove_node: 'trash',
  generate: 'bolt',
  edit_image: 'bolt',
  make_video: 'film',
  edit_video: 'film',
  // The notes Claude keeps, and its earlier chats (server/agentNotes.js).
  remember: 'bookmark',
  forget: 'bookmark',
  search_past_chats: 'history',
};
const iconOf = (d) => (d.held || d.auto ? 'bolt' : ICONS[d.tool] || 'wand');

/** Steps `did` ({ tool, what, node?, canvas?, made?, changed?, held?,
    auto?, failed? }); `node(step)` draws a step's node as its chat links
    one, or nothing. `undo`: the turn's record (agent.undo, with `can`
    whether this person may undo it now, src/data/turnUndo.js mayUndoTurn)
    and `run()`, which undoes it; or null. */
export default function AgentTrail({ did, node = () => null, undo = null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // (Asked in the app's own words: without them, no Undo.)
  const ask = useUI()?.ask;
  if (!did?.length) return null;
  const bad = did.filter((d) => d.failed).length;
  const u = undo?.u;
  const go = async () => {
    if (!(await ask(undoAsk(u)))) return;
    setBusy(true);
    try {
      await undo.run();
    } finally {
      setBusy(false);
    }
  };
  const kept = u?.undone ? keptWords(u.undone) : '';
  return (
    <div className={'lv-trail' + (open ? ' open' : '')}>
      <div className="lv-trail-top">
        <button
          type="button"
          className="lv-trail-h"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="list" />
          <span>
            {did.length} {did.length === 1 ? 'step' : 'steps'}
            {bad > 0 && ` · ${bad} didn’t work`}
          </span>
          <Icon name="chev-d" className="i chev" />
        </button>
        {u?.undone ? (
          <span className="lv-trail-done">
            <Icon name="undo" />
            Undone
          </span>
        ) : u?.state === 'undoing' || busy ? (
          <span className="lv-trail-done">
            <span className="spin" />
            Undoing…
          </span>
        ) : (
          undo?.can &&
          ask && (
            <button type="button" className="lv-trail-undo" onClick={go}>
              <Icon name="undo" />
              Undo
            </button>
          )
        )}
      </div>
      {kept && <p className="lv-trail-kept">{kept}</p>}
      {open && (
        <ol className="lv-trail-l">
          {did.map((d, k) => (
            <li key={k} className={d.failed ? 'is-bad' : ''}>
              <Icon name={iconOf(d)} />
              <span className="lv-trail-w">{d.what}</span>
              {d.node && node(d)}
              {(d.held || d.auto || d.failed) && (
                <em>
                  {d.held
                    ? 'Waits for your OK'
                    : d.auto
                      ? 'Started'
                      : 'Didn’t work'}
                </em>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Claude's plan for a request, as it ticks it (todo_list, server/
    agentTurn.js): each step to do, the one it's on while it's at work
    (`live`), and those done, with its reply while it works and after. */
export function AgentTodo({ todo, live = false }) {
  if (!todo?.length) return null;
  const done = todo.filter((x) => x.state === 'done').length;
  // (The step it was on shows as on only while it's at work.)
  const stateOf = (x) => (x.state === 'doing' && !live ? 'todo' : x.state);
  return (
    <div className="lv-todo">
      <p className="lv-todo-h num">
        {done} of {todo.length} done
      </p>
      <ol>
        {todo.map((x, k) => (
          <li key={k} className={'is-' + stateOf(x)}>
            <span className="lv-todo-box" aria-hidden="true">
              {x.state === 'done' && <Icon name="check" />}
            </span>
            <span>{x.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
