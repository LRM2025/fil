import { money } from '../data/money.js';
import { useState } from 'react';
import { api } from './supabase.js';
import { Icon, useUI } from './ui.jsx';
import { useApproval, RememberBox, AutoTag, allowChat } from './Approvals.jsx';
import AgentTrail, { AgentTodo } from './AgentTrail.jsx';
import { replying } from './chats.js';

/* What Claude did with Fil's tools in a reply (server/chatAgent.js), the
   same in every chat that works with them: the canvas's chat (ChatPanel.jsx)
   and the 3D, Slides and video editors' agents. Its checklist as it works, its
   steps once it's done, what started within what the chat lets start unasked,
   and what waits for your OK, run with one press (chatHeld). */

/** What reply `m` did with Fil's tools (server/chatAgent.js): what started
    within the chat's auto budget, and what waits for your OK, with its price,
    run with one press (chatHeld). */
export function AgentCard({
  m,
  user,
  chatId,
  mine,
  editable,
  onRan = () => {},
}) {
  const { toast } = useUI();
  const a = m.plan.agent;
  // A Run that began and never said how it went can be pressed again
  // (server/chatAgent.js STUCK_MS).
  const stuck =
    a.state === 'running' &&
    Date.now() - Date.parse(m.updated_at) > 2 * 60 * 1000;
  const approval = useApproval(user, chatId);
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);
  const act = (op) => {
    setBusy(true);
    const yes =
      op === 'run' && a.price > 0 && remember
        ? allowChat(user, chatId)
        : Promise.resolve();
    yes
      .then(() => api('chatHeld', { messageId: m.id, op }))
      .then((r) => r?.message && onRan(r.message))
      .catch((e) => toast(e.message || 'That didn’t run.', { bad: true }))
      .finally(() => setBusy(false));
  };
  const auto = a.auto?.length > 0 && (
    <div className="lv-cn-agent card is-auto">
      <ul>
        {a.auto.map((x, k) => (
          <li key={k}>
            <Icon name="bolt" />
            <span className="lv-ellipsis">{x.what}</span>
            <b className="num">{money(x.price)}</b>
          </li>
        ))}
      </ul>
      <AutoTag />
    </div>
  );
  if (['waiting', 'running'].includes(a.state) && a.held?.length)
    return (
      <>
        {auto}
        <div className="lv-cn-agent card">
          <ul>
            {a.held.map((h) => (
              <li key={h.id}>
                <Icon name={h.icon || (h.price ? 'bolt' : 'globe')} />
                <span className="lv-ellipsis">{h.what}</span>
                {h.price > 0 && <b className="num">{money(h.price)}</b>}
              </li>
            ))}
          </ul>
          {mine && editable && a.price > 0 && (
            <RememberBox
              a={approval}
              why={a.held.find((h) => h.why)?.why}
              keep={remember}
              setKeep={setRemember}
            />
          )}
          <div className="lv-cn-agentf">
            {mine && editable ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => act('run')}
                  disabled={busy || (a.state === 'running' && !stuck)}
                >
                  <Icon name={a.price ? 'bolt' : 'check'} />
                  {a.price ? `Run · ${money(a.price)}` : 'Do it'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-plain"
                  onClick={() => act('skip')}
                  disabled={busy || (a.state === 'running' && !stuck)}
                >
                  Not now
                </button>
              </>
            ) : (
              <span>Waiting for whoever asked to run it</span>
            )}
          </div>
        </div>
      </>
    );
  // Once answered, what waited stays listed, with how it went.
  return (
    <>
      {auto}
      {['ran', 'skipped'].includes(a.state) && a.held?.length > 0 && (
        <div className="lv-cn-agent card">
          <ul>
            {a.held.map((h) => (
              <li key={h.id}>
                <Icon name={h.icon || (h.price ? 'bolt' : 'globe')} />
                <span className="lv-ellipsis">{h.what}</span>
                {h.price > 0 && <b className="num">{money(h.price)}</b>}
              </li>
            ))}
          </ul>
          <p className="lv-cn-agentn">
            <Icon name={a.state === 'ran' ? 'check' : 'x'} />
            {a.state === 'skipped'
              ? 'Not run'
              : a.ran?.by === user.id
                ? 'You ran it'
                : 'Ran'}
          </p>
        </div>
      )}
    </>
  );
}

/** Who asked what reply `m` answers, in thread `messages`: the author of
    the person's message before it. */
export const askerOf = (messages = [], m) =>
  messages.slice(0, messages.indexOf(m)).findLast((x) => x.role === 'user')
    ?.author_id || null;

/** All of reply `m`'s work with Fil's tools, for an editor's agent: its
    checklist, its steps and its card. `mine`: the person who asked is
    looking; `onRan(row)` the reply
    as it is after Run. */
export function AgentWork({ m, user, chatId, mine, editable, onRan }) {
  const a = m.plan?.agent;
  if (!a) return null;
  return (
    <>
      <AgentTodo todo={a.todo} live={replying(m)} />
      {m.status === 'done' && a.did?.length > 0 && <AgentTrail did={a.did} />}
      {m.status === 'done' && (
        <AgentCard
          m={m}
          user={user}
          chatId={chatId}
          mine={mine}
          editable={editable}
          onRan={onRan}
        />
      )}
    </>
  );
}
