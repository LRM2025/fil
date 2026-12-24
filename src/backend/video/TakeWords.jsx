import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import * as E from './edit.js';
import { followSession } from './followSession.js';
import { PROMPTER_SECS } from './prompter.js';
import { listen } from './scribeLive.js';
import { shiftWords } from './takeWords.js';

/** Check words (Recorder.jsx): a take's words heard as it records, while
    `on`, through `api` (the teleprompter's, server/prompter.js kind 'takes':
    paid as following your voice is) from microphone `track`, the recorder in
    `phase`. A session for each take, started as it counts in (its sound sent
    only while it records), its words timed from the take's start, the last
    of them heard whole as it stops, then settled. { words ([text, start,
    end] of the last take, null till they're heard), checking (being heard
    whole), failed (why not) }. */
export function useTakeWords({ on, api, track, phase }) {
  const [words, setWords] = useState(null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState('');
  const session = useRef(null);
  const got = useRef([]);
  // When the take started (performance.now()), 0 till it does.
  const at = useRef(0);
  const trackNow = useRef(track);
  trackNow.current = track;
  const end = () => {
    session.current?.stop();
    session.current = null;
  };
  useEffect(() => end, []);
  useEffect(() => {
    if (!on) end();
  }, [on]);
  useEffect(() => {
    if (track) session.current?.use(track);
  }, [track]);
  const was = useRef(phase);
  useEffect(() => {
    const before = was.current;
    was.current = phase;
    if (
      phase === 'count' ||
      (phase === 'rec' && before !== 'count' && before !== 'paused')
    ) {
      end();
      got.current = [];
      at.current = 0;
      setWords(null);
      setChecking(false);
      setFailed('');
      if (!on || !api || !trackNow.current) return undefined;
      session.current = followSession({
        api: (op, payload, opts) =>
          api(op, { ...payload, kind: 'takes' }, opts),
        listen,
        track: trackNow.current,
        hear: {
          timed: true,
          verbatim: true,
          onCommit: (c) => {
            // (Its first socket timed from its first sound: one that opened
            // late is put back where the take was then.)
            const late =
              !c.base && c.started > 0 && at.current > 0
                ? Math.max(0, (c.started - 100 - at.current) / 1000)
                : 0;
            got.current.push(...shiftWords(c.words, (c.base || 0) + late));
          },
        },
        onState: ({ s, note }) =>
          setFailed(s === 'failed' ? note || 'They couldn’t be heard.' : ''),
      });
    }
    const s = session.current;
    if (!s) return undefined;
    if (phase === 'rec') {
      if (before !== 'paused') at.current = performance.now();
      s.send(true);
    }
    if (phase === 'paused') s.send(false);
    // Counted in, then not recorded: nothing heard, nothing paid.
    if (phase === 'ready' && before === 'count') end();
    if (
      (phase === 'review' || phase === 'saving') &&
      (before === 'rec' || before === 'paused')
    ) {
      s.send(false);
      setChecking(true);
      let off = false;
      s.flush().then(() => {
        if (session.current === s) end();
        if (off) return;
        setWords([...got.current].sort((x, y) => x[1] - y[1]));
        setChecking(false);
      });
      return () => {
        off = true;
      };
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  return {
    words: on ? words : null,
    checking: on && checking,
    failed: on ? failed : '',
  };
}

/** Check words, ticked in a recorder's Setup: its price as following your
    voice's is. */
export function CheckWords({ on, set }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      className={'fz-check' + (on ? ' on' : '')}
      onClick={() => set(!on)}
    >
      <span className="fz-box">{on && <Icon name="check" />}</span>
      Check words
      <span className="ve-rec-price">$0.01 / {PROMPTER_SECS / 60} min</span>
    </button>
  );
}

/** Keep this part (Recorder.jsx): the take kept up to where `plan` says, the
    `plan.left` seconds of its part after it next to record. */
export function KeepPart({ plan, onKeep, disabled }) {
  if (!plan) return null;
  return (
    <button
      type="button"
      className="btn btn-sm ve-rec-keep"
      disabled={disabled}
      data-tip="Keep this part"
      data-key="K"
      onClick={onKeep}
    >
      <Icon name="scissors" />
      Keep this part
      <small>
        then the {E.lengthLabel(Math.round(plan.left * 10) / 10)} left
      </small>
    </button>
  );
}
