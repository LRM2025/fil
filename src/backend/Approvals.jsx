import { money } from '../data/money.js';
import { useEffect, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import { supabase } from './supabase.js';
import {
  approvalOf,
  setApproval,
  onApprovals,
  approvalLabel,
  askingWhy,
  CAPS,
  TASK_BUDGETS,
  TASK_STEPS,
} from './approvals.js';
import './approvals.css';

/* The chat's side of approvals.js: where paid runs stand in a chat (the
   chip in its box, to change it, with a task's limits), and the box under
   a card that asks, "Don't ask again in this chat". */

/** Where paid runs stand in chat `chatId` for `user`, kept up to date. */
export function useApproval(user, chatId) {
  const [, redraw] = useState(0);
  useEffect(() => onApprovals(() => redraw((n) => n + 1)), []);
  return approvalOf(user, chatId);
}

/** Sets how paid runs go in a chat, saying so if it couldn't be saved. */
function useSet(user, chatId) {
  const { toast } = useUI();
  return (word) =>
    setApproval(user, chatId, word, supabase).catch(() =>
      toast('That couldn’t be saved. Try again.', { bad: true }),
    );
}

/** "Don't ask again in this chat", said when a card that asked is
    started: auto in this chat. */
export function allowChat(user, chatId) {
  if (approvalOf(user, chatId).mode !== 'ask') return Promise.resolve();
  return setApproval(user, chatId, { mode: 'chat' }, supabase).catch(() => {});
}

/** The chip in a chat's box: Ask first or Auto, and a menu to change it
    and a task's limits (chatTask.js); `where` for an agent whose thread
    isn't called a chat. `bare`: its icon alone, the word as its tip (the
    canvas chat's box). */
export function ApprovalChip({
  user,
  chatId,
  where = 'in this chat',
  bare = false,
}) {
  const { openMenu } = useUI();
  const a = useApproval(user, chatId);
  const set = useSet(user, chatId);
  const auto = a.mode !== 'ask';
  const menu = (el) =>
    openMenu(
      el,
      [
        { h: 'Paid runs' },
        {
          v: 'ask',
          label: 'Ask first',
          sub: 'Before anything that costs money',
          icon: 'hand',
          on: a.mode === 'ask',
        },
        {
          v: 'chat',
          label: `Auto ${where}`,
          sub: `Starts runs up to ${money(a.cap)} without asking`,
          icon: 'check-c',
          on: a.mode === 'chat',
        },
        {
          v: 'all',
          label: 'Auto in every chat',
          sub: 'Every chat and agent',
          icon: 'check-c',
          on: a.mode === 'all',
        },
        { sep: true },
        { h: 'Each run up to' },
        ...CAPS.map((c) => ({
          v: `cap:${c}`,
          label: money(c),
          on: c === a.cap,
        })),
        { sep: true },
        { h: 'Each task up to' },
        ...TASK_BUDGETS.map((c) => ({
          v: `task:${c}`,
          label: money(c),
          on: c === a.task,
        })),
        ...TASK_STEPS.map((c) => ({
          v: `steps:${c}`,
          label: `${c} steps`,
          on: c === a.steps,
        })),
        { sep: true },
        { h: 'Deleting for good always asks' },
      ],
      (v) => {
        const [k, x] = String(v).split(':');
        set(x ? { [k]: Number(x) } : { mode: k });
      },
    );
  return (
    <button
      type="button"
      className={'chip lv-appr' + (auto ? ' on' : '')}
      aria-label={
        auto
          ? `Paid runs start on their own, up to ${money(a.cap)} each`
          : 'Paid runs ask first'
      }
      aria-haspopup="menu"
      data-tip={bare ? approvalLabel(a) : 'Approvals'}
      onClick={(e) => menu(e.currentTarget)}
    >
      <Icon name={auto ? 'check-c' : 'hand'} />
      {!bare && <span>{approvalLabel(a)}</span>}
    </button>
  );
}

/** Under a paid card that asks: "Don't ask again in this chat" (`where`,
    for an agent whose thread isn't called a chat), ticked to start with
    (`keep`, `setKeep`), or why it asks under auto (above the cap a run, or
    more than its task has left, `left`). */
export function RememberBox({
  a,
  why,
  left = 0,
  keep,
  setKeep,
  where = 'in this chat',
  note = null,
}) {
  if (why === 'cap' || why === 'budget')
    return <p className="lv-appr-note">{askingWhy(a, why, left)}</p>;
  if (a.mode !== 'ask') return null;
  return (
    <label className="lv-appr-keep">
      <input
        type="checkbox"
        checked={keep}
        onChange={(e) => setKeep(e.target.checked)}
      />
      <span>
        Don’t ask again {where}
        <small>{note || `Runs up to ${money(a.cap)} start on their own`}</small>
      </span>
    </label>
  );
}

/** "Auto-approved", on a card that started without asking. */
export function AutoTag() {
  return (
    <span className="lv-appr-tag">
      <Icon name="check-c" />
      Auto-approved
    </span>
  );
}
