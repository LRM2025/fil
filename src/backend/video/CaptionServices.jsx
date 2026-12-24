import { money } from '../../data/money.js';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import * as C from './captions.js';

/* Who transcribes captions (captions.js CAPTION_SERVICES), picked from a
   list with each one's benchmarks: words wrong on Artificial Analysis's
   public benchmark, word timing where FA-Bench measured it (Grok's against
   Scribe's on Fil voiceovers), and its price
   an hour of sound. The pick is remembered in this browser. */

const KEY = 'fil.captions.service';
const read = () => {
  try {
    return C.serviceOr(localStorage.getItem(KEY));
  } catch {
    return C.CAPTION_SERVICE;
  }
};
/** The service picked, and picking one. */
export function usePickedService() {
  const [service, setService] = useState(read);
  const pick = (key) => {
    setService(key);
    try {
      localStorage.setItem(KEY, key);
    } catch {
      // Kept for now anyway.
    }
  };
  return [service, pick];
}

// How long a changed list of files is left to settle before it's priced (ms).
const LIST_SETTLES = 600;

/** Captions priced (ops.capQuote) for `only` ('all' or 'new') by
    `service`, while `on`, again when `key` changes: { quote, why, again }.
    A price is fetched again before it runs out (C.quoteRefresh), and
    `again()` after a start that was refused (the price had changed), so
    the button never holds one the server won't take. A service whose key has
    gone calls `fallback(Scribe)` (the picked one's changed) instead of leaving
    the button pricing forever. */
export function useCapQuote(
  ops,
  only,
  { on = true, service, fallback, key = '' } = {},
) {
  const [quote, setQuote] = useState(null);
  const [why, setWhy] = useState(null);
  const [round, setRound] = useState(0);
  // What was asked last: a price fetched again for the same keeps the one
  // there until the new one's in.
  const asked = useRef('');
  const listed = useRef(key);
  useEffect(() => {
    if (!on) return;
    const ask = [only, service, key].join('|');
    if (ask !== asked.current) {
      asked.current = ask;
      setQuote(null);
    }
    // A list changing is its files being measured, one after another in a
    // long edit: priced once it's settled, not once for each.
    const settle = key === listed.current ? 0 : LIST_SETTLES;
    listed.current = key;
    let gone = false;
    let timer = setTimeout(
      () =>
        ops.capQuote(only, service).then(
          (q) => {
            if (gone) return;
            setQuote(q);
            setWhy(null);
            timer = setTimeout(() => setRound((n) => n + 1), C.quoteRefresh(q));
          },
          (e) => {
            if (gone) return;
            if (fallback && service !== C.CAPTION_SERVICE && C.notSetUp(e))
              return fallback(C.CAPTION_SERVICE);
            setQuote(null);
            setWhy(e?.message || 'Captions couldn’t be priced.');
          },
        ),
      settle,
    );
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [on, only, service, key, round]);
  const again = () => {
    setQuote(null);
    setRound((n) => n + 1);
  };
  return { quote, why, again };
}

/** The services as a list to pick from: `value`, `onChange(key)`; `on`
    (the price's `services`) marks those set up; `scripts`, voiceovers that
    are matched to their script instead. */
export function ServicePick({ value, onChange, on, scripts }) {
  const S = C.CAPTION_SERVICES[C.serviceOr(value)];
  return (
    <div className="ve-svc">
      <div className="ve-svc-h">
        <span>Transcribed by</span>
        <span
          className="ve-svc-how"
          tabIndex={0}
          data-tip="Word errors on Artificial Analysis’s public benchmark (lower is better). Word timing on FA-Bench; Grok’s against Scribe’s on Fil voiceovers. Price an hour of sound."
        >
          <Icon name="info" />
        </span>
      </div>
      <div
        className="ve-svc-list"
        role="radiogroup"
        aria-label="Transcribed by"
      >
        {Object.entries(C.CAPTION_SERVICES).map(([key, s]) => {
          const off = on && on[key] === false;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={value === key}
              disabled={off}
              className={'ve-svc-row' + (value === key ? ' on' : '')}
              data-tip={
                off ? `${s.label} isn’t set up yet` : `${s.label} · ${s.by}`
              }
              onClick={() => onChange(key)}
            >
              <i aria-hidden="true" />
              <b>{s.label}</b>
              <span>{money(Math.round(s.usd * 100))}/h</span>
              <small>
                {s.wer}% word errors · {s.timing}
              </small>
            </button>
          );
        })}
      </div>
      <p className="ve-svc-note">
        {S.about}
        {scripts > 0 &&
          ` ${scripts === 1 ? 'The voiceover' : `The ${scripts} voiceovers`} made in Fil ${scripts === 1 ? 'is' : 'are'} matched to ${scripts === 1 ? 'its' : 'their'} own script either way.`}
      </p>
    </div>
  );
}
