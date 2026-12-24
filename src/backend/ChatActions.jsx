import { useState } from 'react';
import { Icon } from './ui.jsx';
import { readTable, tableSize } from './table.js';

/* A chat reply's canvas actions (server/chatActions.js) as cards to
   confirm, listed in one card (ChangesCard) and done on the canvas
   (WorkspaceCanvas.jsx applyChatActions) as one step to undo. And the
   reply's quick replies (Choices). */

const ADD = {
  note: ['file', 'note'],
  skill: ['book', 'skill'],
  calculator: ['calculator', 'calculator'],
  table: ['table', 'table'],
  tasks: ['list-checks', 'task list'],
  kanban: ['kanban', 'Kanban board'],
  calendar: ['calendar', 'calendar'],
  drawing: ['scribble', 'drawing'],
  drive: ['drive', 'Drive'],
};
const OP_ICON = {
  rename: 'pencil',
  write: 'type',
  connect: 'link',
  disconnect: 'unlink',
  remove: 'trash',
  note: 'sticky',
  voice: 'mic',
  list: 'list-checks',
  zip: 'drive',
};
const LIST_WORD = { tasks: 'task list', kanban: 'board', calendar: 'calendar' };
const many = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
/** How many items a list a reply adds starts with ("3 tasks"), or ''. */
function itemsWords(a) {
  try {
    const v = JSON.parse(a.text || '{}');
    if (a.kind === 'tasks')
      return v.tasks?.length ? many(v.tasks.length, 'task') : '';
    if (a.kind === 'kanban')
      return v.cards?.length ? many(v.cards.length, 'card') : '';
    if (a.kind === 'calendar')
      return v.events?.length ? many(v.events.length, 'event') : '';
  } catch {
    /* none */
  }
  return '';
}
/** The first words of `text`, for a line. */
const opening = (text) =>
  String(text || '')
    .replace(/^---[\s\S]*?---\s*/, '')
    .replace(/[#*_>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);

/** What action `a` is about, so the same proposed again in a later reply
    is known: a node added by its kind and name, a change by what it
    changes. */
export const actKey = (a) =>
  a.op === 'add'
    ? `add:${a.kind}:${String(a.name || '').toLowerCase()}`
    : `${a.op}:${a.node || ''}:${a.from || ''}:${a.to || ''}`;

/** Reply `m`'s actions in one card. `newest`: each action's newest
    proposal (actKey → message id); one proposed again later gives way to
    it until it's done. */
export function ActionCards({ m, near, newest, byId, editable, bridge }) {
  const list = m.plan.actions.map((a, k) => ({ a, k }));
  const later = (a) => !!newest && newest.get(actKey(a)) !== m.id;
  return (
    list.length > 0 && (
      <ChangesCard
        m={m}
        list={list}
        rest={list}
        later={later}
        near={near}
        byId={byId}
        editable={editable}
        bridge={bridge}
      />
    )
  );
}

/** A proposal made again in a later reply, folded here. */
const Again = ({ icon, what }) => (
  <div className="lv-chat-folded lv-chat-again">
    <Icon name={icon} />
    <span className="lv-ellipsis">{what} · proposed again below</span>
  </div>
);

/** A reply's changes, a line each with whether it's done, and one
    button that does what's left. */
function ChangesCard({ m, list, rest, later, near, byId, editable, bridge }) {
  const [busy, setBusy] = useState(false);
  const show = (id) => bridge.current?.show?.(id);
  const done = rest.map(({ a, k }) => !!bridge.current?.actDone?.(m.id, k, a));
  // Proposed again below and not done: left to that card.
  const gone = rest.map(({ a }, i) => !done[i] && later(a));
  // A node by id, or by the action that adds it ("+k").
  const name = (ref) => {
    if (typeof ref === 'string' && ref.startsWith('+'))
      return list[Number(ref.slice(1))]?.a.name || 'the new node';
    return byId.get(ref)?.name || 'a removed node';
  };
  // In the past once done.
  const line = (a, done) => {
    if (a.op === 'add') {
      const [icon, word] = ADD[a.kind];
      const detail = ['tasks', 'kanban', 'calendar'].includes(a.kind)
        ? itemsWords(a)
        : a.kind === 'table'
          ? tableSize(readTable(a.text))
          : ['note', 'skill', 'calculator'].includes(a.kind)
            ? opening(a.text)
            : '';
      const into = a.into?.length
        ? `into ${a.into.map((r) => `“${name(r)}”`).join(', ')}`
        : '';
      return {
        icon,
        b: `${done ? 'Added' : 'Add'} ${word}${a.name ? ` “${a.name}”` : ''}`,
        small: [detail, into].filter(Boolean).join(' · '),
      };
    }
    const icon = OP_ICON[a.op];
    if (a.op === 'rename')
      return {
        icon,
        b: done
          ? `Renamed “${a.name}”`
          : `Rename “${name(a.node)}” to “${a.name}”`,
      };
    if (a.op === 'write')
      return {
        icon,
        b: `${done ? 'Rewrote' : 'Rewrite'} “${name(a.node)}”`,
        small: opening(a.text),
      };
    if (a.op === 'connect')
      return {
        icon,
        b: `${done ? 'Wired' : 'Wire'} “${name(a.from)}” into “${name(a.to)}”`,
      };
    if (a.op === 'disconnect')
      return {
        icon,
        b: `${done ? 'Unwired' : 'Unwire'} “${name(a.from)}” from “${name(a.to)}”`,
      };
    if (a.op === 'remove')
      return {
        icon,
        b: `${done ? 'Deleted' : 'Delete'} “${a.name || name(a.node)}”`,
      };
    if (a.op === 'voice')
      return {
        icon,
        b: `${done ? 'Reads' : 'Read'} “${name(a.node)}” in ${a.name}`,
      };
    if (a.op === 'list')
      return {
        icon,
        b: `${done ? 'Changed' : 'Change'} the ${LIST_WORD[a.kind] || 'list'} “${name(a.node)}”`,
        small: a.change,
      };
    if (a.op === 'zip')
      return {
        icon,
        b: `${done ? 'Zipped' : 'Zip'} ${a.folder ? `“${a.folder.split('/').pop()}”` : 'its files'} in “${name(a.node)}” as ${a.name}.zip`,
        small: 'Added to it, to download',
      };
    return {
      icon,
      b: a.text
        ? `Note on “${name(a.node)}”`
        : `${done ? 'Took' : 'Take'} “${name(a.node)}”’s note off`,
      small: a.text,
    };
  };
  const left = rest.filter((_, i) => !done[i] && !gone[i]);
  if (gone.every(Boolean))
    return (
      <Again
        icon="canvas"
        what={rest.length === 1 ? line(rest[0].a).b : `${rest.length} changes`}
      />
    );
  const adds = rest.every(({ a }) => a.op === 'add');
  const go = async () => {
    setBusy(true);
    try {
      await bridge.current?.act?.(m.id, left, near);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="lv-wfr lv-browse lv-chat-acts">
      <ol className="lv-wfr-steps">
        {rest.map(({ a, k }, i) => {
          const l = line(a, done[i]);
          const there =
            a.op === 'add' && done[i]
              ? bridge.current?.actNode?.(m.id, `+${k}`)
              : null;
          return (
            <li
              key={k}
              className="lv-wfr-step"
              data-state={done[i] ? 'made' : gone[i] ? 'gone' : 'todo'}
            >
              {there ? (
                <button
                  type="button"
                  className="lv-wfr-row"
                  onClick={() => show(there.id)}
                >
                  <span className="lv-wfr-ic">
                    <Icon name={l.icon} />
                  </span>
                  <span className="lv-wfr-t">
                    <b className="lv-ellipsis">{l.b}</b>
                    {l.small && (
                      <small className="lv-ellipsis">{l.small}</small>
                    )}
                  </span>
                  <Icon name="check" className="i lv-chat-acts-ok" />
                </button>
              ) : (
                <span className="lv-wfr-row">
                  <span className="lv-wfr-ic">
                    <Icon name={l.icon} />
                  </span>
                  <span className="lv-wfr-t">
                    <b className="lv-ellipsis">{l.b}</b>
                    {(gone[i] || l.small) && (
                      <small className="lv-ellipsis">
                        {gone[i] ? 'Proposed again below' : l.small}
                      </small>
                    )}
                  </span>
                  {done[i] && (
                    <Icon name="check" className="i lv-chat-acts-ok" />
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {left.length > 0 && editable && (
        <div className="lv-wfr-end">
          {/* A list's change is a new version and a ZIP a new file: not one ⌘Z. */}
          <span className="lv-ellipsis">
            {left.some(({ a }) => a.op === 'list' || a.op === 'zip')
              ? 'Nothing is generated'
              : 'One step to undo'}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy}
            onClick={go}
          >
            {busy && <span className="spin" aria-hidden="true" />}
            {adds
              ? left.length === 1
                ? 'Add'
                : `Add ${left.length}`
              : left.every(({ a }) => a.op === 'remove')
                ? 'Delete'
                : 'Apply'}
          </button>
        </div>
      )}
      {left.length > 0 && !editable && (
        <p className="lv-browse-note">Proposed changes to the canvas.</p>
      )}
    </div>
  );
}

/** A reply's quick replies: tapped, each is sent as the person's message. */
export function Choices({ list, busy, onPick }) {
  return (
    <div className="lv-chat-choices" role="group" aria-label="Quick replies">
      {list.map((c) => (
        <button
          key={c}
          type="button"
          className="lv-chat-choice"
          disabled={busy}
          onClick={() => onPick(c)}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
