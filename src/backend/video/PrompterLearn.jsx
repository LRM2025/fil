import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { LEARN_SPEED, PROMPTER_SECS, throughAt } from './prompter.js';

/** The teleprompter's Learn (Prompter.jsx): one line of the script (a
    part of a clip recorded again, all of it) shown whole, to learn before
    a take, read through once LEARN_SPEED times as fast as it's said (while
    a take counts in and records, the teleprompter scrolls as Read does).
    `unit`: learnUnits' line, of `units` lines in all, `at` (the
    one shown, from 0), moved with `go(d)` (none for a part); `phase`: the
    recorder's (Prompter.jsx Panel's); `timed`: a timed script's { times,
    part }; `wpm`: how fast it's read through without one. `end`: Pause
    at the line's end's switch ({ on, can, tip, set(on) }). */
export default function LearnView({
  unit,
  units,
  at,
  go,
  phase,
  timed,
  wpm,
  end = null,
}) {
  // Reading it through: when it started, and the word being read.
  const [from, setFrom] = useState(null);
  const [lit, setLit] = useState(-1);
  const box = useRef(null);
  useEffect(() => {
    setFrom(null);
    setLit(-1);
  }, [unit]);
  useEffect(() => {
    if (from == null || !unit) return undefined;
    const w = box.current?.ownerDocument.defaultView || window;
    let raf = 0;
    const loop = () => {
      const k = throughAt(unit, (performance.now() - from) / 1000, {
        times: timed?.times,
        wpm,
      });
      if (k < 0 && performance.now() - from > 300) {
        setFrom(null);
        setLit(-1);
        return;
      }
      setLit(k);
      raf = w.requestAnimationFrame(loop);
    };
    raf = w.requestAnimationFrame(loop);
    return () => w.cancelAnimationFrame(raf);
  }, [from, unit, timed, wpm]);
  if (!unit) return null;
  const part = timed?.part;
  const label = part
    ? `Part ${part[0]} of ${part[1]}`
    : units > 1
      ? `Line ${at + 1} of ${units}`
      : 'Your line';
  const n = unit.to - unit.from + 1;
  const secs =
    timed?.times?.length > unit.to
      ? timed.times[unit.to] - timed.times[unit.from] + 0.5
      : (n * 60) / wpm;
  return (
    <div ref={box} className="fp-learn">
      <div className="fp-learn-h">
        <b>{label}</b>
        <span>
          {phase === 'paused'
            ? 'Paused: learn it, then say it'
            : 'Learn it, then say it to the camera'}
        </span>
        <span className="fp-sp" />
        <span>
          about {Math.max(1, Math.round(secs))} s ·{' '}
          {n === 1 ? '1 word' : `${n} words`}
        </span>
      </div>
      {unit.head && <p className="fp-h">{unit.head}</p>}
      <div
        className="fp-learn-w"
        style={{ '--lk': n > 36 ? 0.66 : n > 20 ? 0.8 : 1 }}
      >
        {unit.lines.map((l, i) => (
          <p key={i}>
            {l.map((x, j) => (
              <span key={j}>
                {j > 0 ? ' ' : ''}
                {x.i >= 0 ? (
                  <span
                    className="fp-w"
                    data-r={lit >= 0 && x.i < lit ? '' : undefined}
                    data-now={x.i === lit ? '' : undefined}
                  >
                    {x.t}
                  </span>
                ) : (
                  <span className="fp-dir">{x.t}</span>
                )}
              </span>
            ))}
          </p>
        ))}
      </div>
      <div className="fp-learn-foot">
        <button
          type="button"
          className={from != null ? 'on' : undefined}
          aria-pressed={from != null}
          onClick={() =>
            from != null
              ? (setFrom(null), setLit(-1))
              : setFrom(performance.now())
          }
        >
          <Icon name={from != null ? 'pause' : 'play'} />
          Read it through
          <small>{LEARN_SPEED}×</small>
        </button>
        {end && (
          <button
            type="button"
            role="switch"
            aria-checked={end.on}
            className="fp-follow"
            disabled={!end.can}
            data-tip={end.tip || undefined}
            onClick={() => end.set(!end.on)}
          >
            <span className="fp-knob" aria-hidden="true" />
            Pause at the end
            <span className="fp-price">$0.01 / {PROMPTER_SECS / 60} min</span>
          </button>
        )}
        <span className="fp-sp" />
        {go && units > 1 && (
          <>
            <button
              type="button"
              className="fp-ic"
              aria-label="Line before"
              data-tip="Line before"
              data-key="←"
              disabled={at === 0}
              onClick={() => go(-1)}
            >
              <Icon name="chev-l" />
            </button>
            <button
              type="button"
              className="fp-ic"
              aria-label="Next line"
              data-tip="Next line"
              data-key="→"
              disabled={at >= units - 1}
              onClick={() => go(1)}
            >
              <Icon name="chev-r" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
