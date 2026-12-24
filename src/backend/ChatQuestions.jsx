import { useState } from 'react';
import { Icon } from './ui.jsx';
import { answered, answersText, OWN_MAX } from './chatQuestions.js';
import './approvals.css';

/* A reply's questions (chatQuestions.js), under the newest reply: one at a
   time, as Claude Code asks them, the steps along the top. Each has the
   answers Claude offers, the one it suggests first, and Say it your way;
   picking one answer moves on, and number keys pick inside the card; one
   picked is unpicked by picking it again. The last step sends every answer
   as one message, yours. Not now (or Esc) puts the card away, nothing
   sent, to answer in your own words in the box instead (`onClose`). */

const OWN = -1;

export default function ChatQuestions({ qs, busy, onSend, onClose = null }) {
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState(() =>
    qs.map(() => ({ pick: [], own: '', writing: false })),
  );
  const q = qs[at];
  const a = answers[at];
  const last = at === qs.length - 1;
  const ready = answers.some((x, i) => answered(qs[i], x));
  const put = (i, f) =>
    setAnswers((all) => all.map((x, j) => (j === i ? f(x) : x)));
  const send = () => {
    if (!ready || busy) return;
    onSend(answersText(qs, answers));
  };
  const next = () => (last ? send() : setAt(at + 1));
  const choose = (k) => {
    // Your own words: picked again, they're let go.
    if (k === OWN)
      return put(at, (x) =>
        x.writing
          ? { ...x, writing: false, own: '' }
          : { ...x, pick: q.multi ? x.pick : [], writing: true },
      );
    if (q.multi)
      return put(at, (x) => ({
        ...x,
        pick: x.pick.includes(k)
          ? x.pick.filter((y) => y !== k)
          : [...x.pick, k],
      }));
    // The answer picked, picked again: none.
    if (a.pick.includes(k)) return put(at, (x) => ({ ...x, pick: [] }));
    put(at, (x) => ({ ...x, pick: [k], writing: false, own: '' }));
    // One answer: on to the next question.
    if (!last)
      setTimeout(() => setAt((i) => Math.min(i + 1, qs.length - 1)), 140);
  };
  const keys = (e) => {
    if (e.key === 'Escape' && onClose) {
      e.preventDefault();
      e.stopPropagation();
      return onClose();
    }
    if (e.target.matches('input') || e.metaKey || e.ctrlKey || e.altKey) {
      if (e.key === 'Enter' && e.target.matches('input') && answered(q, a)) {
        e.preventDefault();
        next();
      }
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= q.options.length + 1) {
      e.preventDefault();
      choose(n === q.options.length + 1 ? OWN : n - 1);
    } else if (
      e.key === 'Enter' &&
      e.target === e.currentTarget &&
      answered(q, a)
    ) {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft' && at > 0) setAt(at - 1);
    else if (e.key === 'ArrowRight' && !last && answered(q, a)) setAt(at + 1);
  };
  const role = q.multi ? 'checkbox' : 'radio';
  return (
    <div
      className="lv-plan lv-chat-plan lv-chat-ask"
      role="group"
      aria-label="Questions"
      onKeyDown={keys}
    >
      {qs.length > 1 && (
        <div className="lv-ask-steps" role="tablist" aria-label="Questions">
          {qs.map((x, i) => {
            const done = answered(x, answers[i]);
            return (
              <button
                key={i}
                type="button"
                role="tab"
                className={'lv-ask-step' + (done ? ' done' : '')}
                aria-selected={i === at}
                aria-current={i === at ? 'step' : undefined}
                onClick={() => setAt(i)}
              >
                {done && <Icon name="check" />}
                <span>{x.question.replace(/\?$/, '')}</span>
              </button>
            );
          })}
        </div>
      )}
      <p className="lv-ask-q" id={`ask-q-${at}`}>
        {q.question}
      </p>
      <div
        className="lv-plan-list"
        role={q.multi ? 'group' : 'radiogroup'}
        aria-labelledby={`ask-q-${at}`}
      >
        {q.options.map((o, k) => {
          const on = a.pick.includes(k);
          return (
            <div key={k} className={'lv-plan-opt' + (on ? ' on' : '')}>
              <button
                type="button"
                role={role}
                aria-checked={on}
                className="mopt"
                onClick={() => choose(k)}
              >
                {q.multi ? (
                  <span className="rd sq">{on && <Icon name="check" />}</span>
                ) : (
                  <span className="rd" />
                )}
                <span className="mt">
                  <b>
                    {o.label}
                    {k === 0 && <em className="wf-start-rec">Suggested</em>}
                  </b>
                  {o.detail && <small>{o.detail}</small>}
                </span>
                <span className="k" aria-hidden="true">
                  {k + 1}
                </span>
              </button>
            </div>
          );
        })}
        {/* Their own answer: a choice like the others, its box open once
            it's chosen. */}
        <div className={'lv-plan-opt' + (a.writing ? ' on own' : '')}>
          <button
            type="button"
            role={role}
            aria-checked={a.writing}
            className="mopt"
            onClick={() => choose(OWN)}
          >
            {q.multi ? (
              <span className="rd sq">
                {a.writing && <Icon name="check" />}
              </span>
            ) : (
              <span className="rd" />
            )}
            <span className="mt">
              <b>Say it your way</b>
              {!a.writing && <small>Write your own answer</small>}
            </span>
            <span className="k" aria-hidden="true">
              {q.options.length + 1}
            </span>
          </button>
          {a.writing && (
            <input
              className="input lv-ask-own"
              placeholder="In your own words"
              aria-label={`${q.question} In your own words`}
              maxLength={OWN_MAX}
              autoFocus
              value={a.own}
              onChange={(e) => {
                const own = e.target.value;
                put(at, (x) => ({ ...x, own }));
              }}
            />
          )}
        </div>
      </div>
      <div className="lv-plan-f">
        {onClose && (
          <button
            type="button"
            className="btn btn-sm btn-plain lv-ask-close"
            onClick={onClose}
            data-tip="Not now"
            data-key="Esc"
          >
            Not now
          </button>
        )}
        <span className="lv-ask-n">
          {qs.length > 1 ? `${at + 1} of ${qs.length}` : ''}
        </span>
        {at > 0 && (
          <button
            type="button"
            className="btn btn-sm btn-plain"
            onClick={() => setAt(at - 1)}
          >
            Back
          </button>
        )}
        <button
          type="button"
          className={
            'btn ' + (last || answered(q, a) ? 'btn-primary' : 'btn-plain')
          }
          disabled={last && (!ready || busy)}
          aria-busy={(last && busy) || undefined}
          onClick={next}
        >
          {last
            ? qs.length > 1
              ? 'Send answers'
              : 'Send'
            : answered(q, a)
              ? 'Next'
              : 'Skip'}
          <Icon name={last ? 'send' : 'arrow-r'} />
        </button>
      </div>
    </div>
  );
}
