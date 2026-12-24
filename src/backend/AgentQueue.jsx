import { Icon } from './ui.jsx';
import { STEER_KEY } from './agentQueue.js';
import './agentQueue.css';

/** The messages queued while an agent works (useAgentQueue's `q`), above
    its box, first to go on top: each with Steer (into the work under way,
    at its next step), Edit (back in the box: `onEdit(item)`) and Remove.
    One steered says so; one held (from an earlier visit, or not taken)
    waits for Send. `textOf(item)`: its words as shown, if not its text. */
export function QueuedList({ q, onEdit, textOf = null, className = '' }) {
  if (!q?.items.length) return null;
  return (
    <div
      className={'aq' + (className ? ' ' + className : '')}
      role="region"
      aria-label="Queued messages"
    >
      <small className="aq-h">
        {q.working ? 'Queued · sends when it’s done' : 'Not sent yet'}
      </small>
      <ol>
        {q.items.map((x) => {
          const steering = x.steer && !x.held;
          return (
            <li
              key={x.id}
              className={
                'aq-row' +
                (steering ? ' is-steer' : '') +
                (x.held ? ' is-held' : '')
              }
            >
              <Icon name="corner-dr" />
              <span className="aq-text">{textOf ? textOf(x) : x.text}</span>
              {steering ? (
                <span className="aq-pill">Steering</span>
              ) : x.held || !q.working ? (
                <button
                  type="button"
                  className="aq-go"
                  data-tip="Send"
                  onClick={() => q.steer(x.id)}
                >
                  Send
                </button>
              ) : (
                <button
                  type="button"
                  className="aq-go"
                  data-tip="Steer"
                  data-key={STEER_KEY}
                  onClick={() => q.steer(x.id)}
                >
                  Steer
                </button>
              )}
              <button
                type="button"
                className="aq-ic"
                aria-label="Edit"
                data-tip="Edit"
                onClick={() => {
                  const y = q.take(x.id);
                  if (y) onEdit?.(y);
                }}
              >
                <Icon name="pencil" />
              </button>
              <button
                type="button"
                className="aq-ic"
                aria-label="Remove"
                data-tip="Remove"
                onClick={() => q.remove(x.id)}
              >
                <Icon name="x" />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
