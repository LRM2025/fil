import { money } from '../data/money.js';
import { Icon } from './ui.jsx';
import { GOING, continues, taskLine } from './chatTask.js';
import './chatTask.css';

/* The task bar above the chat's box (chatTask.js): what the task the chat
   is working through is doing, its step and what it has spent of its
   budget, with Stop while it goes; how it ended, with Continue when it
   stopped short (as much again past a limit). A task of one step that
   ran nothing shows nothing: it was an answer. The editors' agents show
   it above their boxes too (agentTask.js), with their `className`. */

const ICON = {
  done: 'check',
  failed: 'warn',
  slow: 'clock',
  paused: 'clock',
  stopped: 'stop',
  steps: 'steps',
  budget: 'bolt',
};

export default function TaskBar({
  task,
  spent,
  onStop,
  onContinue,
  onClose,
  className = '',
}) {
  if (task.seen || (task.step === 1 && !task.ran)) return null;
  const live = task.state === 'running';
  const more =
    task.state === 'budget'
      ? `Continue · +${money(task.base.budget)}`
      : task.state === 'steps'
        ? `Continue · +${task.base.steps} steps`
        : 'Continue';
  const share = Math.min(1, task.budget ? spent / task.budget : 0);
  return (
    <div
      className={'lv-task' + (className ? ' ' + className : '')}
      data-state={task.state}
      role="status"
      aria-live="polite"
    >
      <span className="lv-task-ic" aria-hidden="true">
        {live ? (
          <span className="spin" />
        ) : (
          <Icon
            name={
              task.state === 'waiting' ? 'hand' : ICON[task.state] || 'steps'
            }
          />
        )}
      </span>
      <span className={'lv-task-t' + (live ? ' lv-wfr-shimmer' : '')}>
        {taskLine(task, spent)}
      </span>
      {GOING.includes(task.state) ? (
        <button
          type="button"
          className="btn btn-sm btn-plain lv-task-btn"
          onClick={onStop}
        >
          <Icon name="square" />
          Stop
        </button>
      ) : (
        <>
          {continues(task) && (
            <button
              type="button"
              className="btn btn-sm lv-task-btn"
              onClick={onContinue}
            >
              {more}
            </button>
          )}
          <button
            type="button"
            className="icon-btn lv-task-x"
            aria-label="Close"
            data-tip="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </>
      )}
      <i
        className="lv-task-meter"
        style={{ '--p': share }}
        aria-hidden="true"
      />
    </div>
  );
}
