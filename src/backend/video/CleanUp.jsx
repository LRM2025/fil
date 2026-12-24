import { useEffect, useState } from 'react';
import { Icon } from '../ui.jsx';
import {
  CLEAN_MINUTE,
  CLEAN_OPTIONS,
  CLIP_OPTIONS,
  VOICE_LUFS,
  autoOpts,
  cleanCredits,
  cleanFileOf,
  cleanOpts,
  cleanUsing,
  cleanedWords,
  clipOpts,
  lostSaid,
  recOf,
} from './recNode.js';
import './recNode.css';
import { money } from '../../data/money.js';

/* A recording's clean voice (recNode.js autoOpts, Cleanvoice,
   server/cleanVoice.js): in the recorders, whether each take is cleaned once
   it's in, with its price; in a voice recording's review, what's cleaned, as
   chips; on the node, its price asked of the server, Clean voice, and the clean
   take or the take as it was. Whether, and what, is the node's (`rec.auto`), so
   every window shows the same. */

/** The options as chips, each on or off: `opts`, `onChange(opts)`
    (`options`: which, CLEAN_OPTIONS' to start with). */
export function CleanChips({
  opts,
  onChange,
  disabled,
  options = CLEAN_OPTIONS,
}) {
  const on = new Set(opts);
  return (
    <div className="rn-clean-chips" role="group" aria-label="What to clean up">
      {options.map(([k, label, tip]) => (
        <button
          key={k}
          type="button"
          className={'rn-clean-chip' + (on.has(k) ? ' on' : '')}
          aria-pressed={on.has(k)}
          data-tip={tip}
          disabled={disabled}
          onClick={() => {
            const next = on.has(k) ? opts.filter((x) => x !== k) : [...opts, k];
            // One at least stays on.
            if (next.length) onChange(cleanOpts(next));
          }}
        >
          {on.has(k) && <Icon name="check" />}
          {label}
        </button>
      ))}
    </div>
  );
}

/** What node content `c` would clean, on or off: its own list, else the
    ones on to start with. */
export const optsOf = (c) =>
  autoOpts(c) ||
  (recOf(c) === 'mic'
    ? cleanOpts(Array.isArray(c?.rec?.auto) ? c.rec.auto : undefined)
    : clipOpts());

/** Clean voice, on or off, with its price a minute (a camera's and a screen's
    recorder, the node's properties): `on`, `onChange(on)`, `label`. */
export function CleanVoice({
  on,
  onChange,
  disabled,
  label = 'Clean voice',
  className = '',
}) {
  return (
    <span
      className={
        'rn-clean-voice' +
        (on ? ' on' : '') +
        (className ? ' ' + className : '')
      }
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        className={'fz-check' + (on ? ' on' : '')}
        disabled={disabled}
        onClick={() => onChange(!on)}
      >
        <span className="fz-box">{on && <Icon name="check" />}</span>
        {label}
      </button>
      <span className="rn-clean-price">{money(CLEAN_MINUTE)} / min</span>
    </span>
  );
}
/** What Clean voice does, in a sentence. */
export const CLEAN_SAYS = `Cleanvoice takes out the background noise, gives the voice studio sound and evens it out at ${VOICE_LUFS} LUFS`;

/** In a voice recording's review: whether to clean the take of `seconds`
    once it's in, and what, with its price: `opts` (what's picked), `on`,
    `onChange(auto)` (false, or the options), `label` (the video editor's
    Studio Sound). */
export function CleanAfter({
  opts,
  on,
  onChange,
  seconds,
  disabled,
  label = 'Clean voice',
}) {
  return (
    <div className={'rn-clean-after' + (on ? ' on' : '')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        className={'fz-check' + (on ? ' on' : '')}
        disabled={disabled}
        onClick={() => onChange(on ? false : opts)}
      >
        <span className="fz-box">{on && <Icon name="check" />}</span>
        {label}
      </button>
      <CleanChips opts={opts} onChange={onChange} disabled={disabled || !on} />
      <span className="rn-clean-price">{money(cleanCredits(seconds))}</span>
    </div>
  );
}

/** The node's clean voice in its inspector: `n` (a recording with a take),
    `act` (cleanQuote, cleanStart, cleanUse, cleanAuto), `Sec`. */
export function CleanSec({ n, act, Sec }) {
  const of = recOf(n.c);
  const rec = n.c.rec || {};
  const auto = autoOpts(n.c);
  const [opts, setOpts] = useState(() => optsOf(n.c));
  const autoKey = (auto || []).join(',');
  useEffect(() => {
    if (auto) setOpts(auto);
  }, [autoKey]);
  const [quote, setQuote] = useState(null);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const running = !!rec.job;
  const using = cleanUsing(n.c);
  const key = opts.join(',');
  const file = cleanFileOf(n.c);
  const what = of === 'camera' ? 'video' : 'sound';
  // Priced again when what's picked or the recording changes, and before
  // the price runs out.
  useEffect(() => {
    if (running || !file) return;
    let gone = false,
      timer = 0;
    setWhy('');
    act('cleanQuote', n.id, opts).then(
      (q) => {
        if (gone) return;
        setQuote(q);
        timer = setTimeout(
          () => setRound((r) => r + 1),
          Math.max(20_000, (q.expires || 0) - (q.now || Date.now()) - 30_000),
        );
      },
      (e) =>
        !gone &&
        (setQuote(null), setWhy(e?.message || 'It couldn’t be priced.')),
    );
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [n.id, key, file, running, round]);
  const start = async () => {
    if (!quote || busy) return;
    setBusy(true);
    setWhy('');
    try {
      await act('cleanStart', n.id, opts, quote.token);
    } catch (e) {
      setWhy(e?.message || 'It couldn’t start.');
      setRound((r) => r + 1);
    } finally {
      setBusy(false);
    }
  };
  const pick = (o) => {
    setOpts(o);
    // What new takes are cleaned with, too, while it's on.
    if (auto) act('cleanAuto', n.id, o);
  };
  return (
    <Sec title="Clean voice">
      <CleanVoice
        className="rn-clean-auto"
        label="Clean each new take"
        on={!!auto}
        onChange={(on) => act('cleanAuto', n.id, on ? opts : false)}
      />
      {running ? (
        <p className="ps-p rn-clean-going">
          <span className="spin" />
          {of === 'screen'
            ? 'Cleanvoice is cleaning its voice. It takes about a minute; the video you make from it has the clean voice.'
            : `Cleanvoice is cleaning its voice. It takes about a minute; the clean ${what} takes its place here.`}
        </p>
      ) : (
        <>
          {using && (
            <div
              className="fz-seg rn-clean-use"
              role="group"
              aria-label="Which take the node uses"
            >
              <button
                type="button"
                className={using === 'clean' ? 'on' : undefined}
                aria-pressed={using === 'clean'}
                onClick={() =>
                  using !== 'clean' && act('cleanUse', n.id, 'clean')
                }
              >
                Cleaned
              </button>
              <button
                type="button"
                className={using === 'raw' ? 'on' : undefined}
                aria-pressed={using === 'raw'}
                onClick={() => using !== 'raw' && act('cleanUse', n.id, 'raw')}
              >
                Original
              </button>
            </div>
          )}
          {using === 'clean' && rec.clean?.back?.length > 0 && (
            <>
              <button
                type="button"
                role="checkbox"
                aria-checked={!rec.clean.noBack}
                className={
                  'fz-check rn-clean-back' + (!rec.clean.noBack ? ' on' : '')
                }
                onClick={() => act('cleanBack', n.id, !!rec.clean.noBack)}
              >
                <span className="fz-box">
                  {!rec.clean.noBack && <Icon name="check" />}
                </span>
                Put back lost words
              </button>
              <p className="ps-p">
                Clean voice took out {rec.clean.back.map(lostSaid).join(', ')}.{' '}
                {rec.clean.noBack
                  ? 'It’s left out.'
                  : `${rec.clean.back.length === 1 ? 'It plays' : 'They play'} from your recording, here and in video edits. A download of this ${what} doesn’t have ${rec.clean.back.length === 1 ? 'it' : 'them'}.`}
              </p>
            </>
          )}
          <p className="ps-p">
            {rec.err
              ? `Its voice wasn’t cleaned: ${rec.err}`
              : rec.clean?.id
                ? `Cleaned: ${cleanedWords(rec.clean.opts)}. The original stays in the library.`
                : `${CLEAN_SAYS}${of === 'mic' ? ' and, if you like, cuts ums, stutters and long pauses' : ''}. ${auto ? 'Each new take is cleaned once it’s in.' : 'Off for new takes.'}`}
          </p>
          <CleanChips
            opts={opts}
            onChange={pick}
            disabled={busy}
            options={of === 'mic' ? CLEAN_OPTIONS : CLIP_OPTIONS}
          />
          {why && <p className="ps-p rn-clean-why">{why}</p>}
          <button
            type="button"
            className="btn btn-sm btn-primary rn-clean-go"
            disabled={!quote || busy}
            onClick={start}
          >
            {busy ? <span className="spin" /> : <Icon name="wand" />}
            {rec.clean?.id ? 'Clean again' : 'Clean voice'}
            {quote && (
              <span className="rn-clean-cost">{money(quote.credits)}</span>
            )}
          </button>
        </>
      )}
    </Sec>
  );
}
