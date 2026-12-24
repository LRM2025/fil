import { useEffect, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Label } from '../design/designFields.jsx';
import { matteOf, matteRange } from './matteCloud.js';
import './recNode.css';
import { money } from '../../data/money.js';

/* Finer edges on a person cut out of a video, in the inspector's
   Background (matteCloud.js, server/matte.js): VEED cuts out the stretch
   the clip plays, its mask in place of the segmenter's for every clip of
   that file within it. Priced by its length (free when that stretch was
   made before); the button with the price starts it. */

const STEP = {
  making: 'Making the stretch to send',
  sending: 'Sending it',
  starting: 'Starting',
};

/** Clip `c`'s finer edges: `matte` (VideoEditor's media.matte: can,
    quote, start). */
export default function ClipMatte({ c, matte }) {
  const [quote, setQuote] = useState(null);
  const [why, setWhy] = useState('');
  const [step, setStep] = useState(null);
  const [round, setRound] = useState(0);
  const m = c.matte || null;
  const has = !!matteOf(c);
  const running = !!m?.job && !m.file && !m.err;
  const [from, to] = matteRange(c);
  const range = `${from}-${to}`;
  // Priced when the clip's stretch changes, and again before the price
  // runs out.
  useEffect(() => {
    if (has || running || !matte.can) return;
    let gone = false,
      timer = 0;
    setQuote(null);
    matte.quote(c).then(
      (q) => {
        if (gone) return;
        setQuote(q);
        if (!q.done)
          timer = setTimeout(
            () => setRound((r) => r + 1),
            Math.max(20_000, (q.expires || 0) - (q.now || Date.now()) - 30_000),
          );
      },
      (e) => !gone && setWhy(e?.message || 'It couldn’t be priced.'),
    );
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [c.id, c.asset, range, has, running, round, matte.can]);
  const start = async () => {
    if (!quote || step) return;
    setStep({ at: 'making', p: 0 });
    setWhy('');
    try {
      await matte.start(c, quote, { onStep: (at, p) => setStep({ at, p }) });
    } catch (e) {
      setWhy(e?.message || 'It couldn’t start.');
      setRound((r) => r + 1);
    } finally {
      setStep(null);
    }
  };
  if (has)
    return (
      <Label tone="ve-hint">
        Finer edges by VEED, for this clip and every clip of this file within
        it.
      </Label>
    );
  if (running)
    return (
      <p className="rn-clean-going ve-clean-going">
        <span className="spin" />
        VEED is cutting out the person. It takes about a minute; finer edges
        show here once they’re made.
      </p>
    );
  if (!matte.can) return null;
  return (
    <>
      {m?.err && (
        <Label tone="ve-hint rn-clean-why">
          The last finer edges didn’t work: {m.err}
        </Label>
      )}
      {why && <Label tone="ve-hint rn-clean-why">{why}</Label>}
      <button
        type="button"
        className="btn btn-sm rn-clean-go ve-matte-go"
        disabled={!quote || !!step}
        onClick={start}
      >
        {step ? <span className="spin" /> : <Icon name="wand" />}
        {step
          ? `${STEP[step.at]}${step.p > 0 && step.p < 1 ? ` · ${Math.round(step.p * 100)}%` : ''}`
          : quote?.done
            ? 'Use finer edges'
            : 'Finer edges'}
        {quote && !step && (
          <span className="rn-clean-cost">
            {quote.done ? 'free' : <>{money(quote.credits)}</>}
          </span>
        )}
      </button>
      {!step && (
        <Label tone="ve-hint">
          VEED cuts out the {Math.round(quote?.seconds ?? to - from)} seconds
          this clip plays, with truer hair and steadier edges.
        </Label>
      )}
    </>
  );
}
