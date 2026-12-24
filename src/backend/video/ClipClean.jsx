import { useEffect, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Section, Check, Label } from '../design/designFields.jsx';
import { CleanChips } from './CleanUp.jsx';
import { CLIP_OPTIONS, clipOpts, cleanWords, lostSaid } from './recNode.js';
import './recNode.css';
import { money } from '../../data/money.js';

/* Studio Sound on a clip in the video editor's inspector (server/
   cleanVoice.js, Cleanvoice): a sound's or a video's sound with its noise
   taken out, its voice made fuller and its level evened, keeping its
   timing so a video's picture stays in step. Its file is cleaned, priced
   by its length (free when it's been cleaned that way before), and the
   clean sound plays in every clip of that file (`clean` on each: mix.js
   soundOf), with the file's own to go back to. What's picked is kept in
   this browser. */

const KEEP = 'fil.ve.clean';
// Its chips, named (what each does is said under them).
const CHIPS = CLIP_OPTIONS.map(([k, label]) => [k, label]);
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEEP));
    return Array.isArray(v) && clipOpts(v).length ? clipOpts(v) : clipOpts();
  } catch {
    return clipOpts();
  }
};
const write = (v) => {
  try {
    localStorage.setItem(KEEP, JSON.stringify(v));
  } catch {
    /* private window */
  }
};

/** Clip `c`'s Studio Sound: `clean` (VideoEditor's media.clean: quote,
    start, use). */
export default function ClipClean({ c, clean }) {
  const [opts, setOpts] = useState(read);
  const [quote, setQuote] = useState(null);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const k = c.clean || null;
  const running = !!k?.job && !k.id && !k.err;
  const has = !!k?.id;
  const key = opts.join(',');
  // Priced when what's picked or the file changes, and again before the
  // price runs out.
  useEffect(() => {
    if (running || !clean.can) return;
    let gone = false,
      timer = 0;
    setWhy('');
    setQuote(null);
    clean.quote(c, opts).then(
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
  }, [c.asset, key, running, round, clean.can]);
  const pick = (next) => {
    setOpts(next);
    write(next);
  };
  const start = async () => {
    if (!quote || busy) return;
    setBusy(true);
    setWhy('');
    try {
      await clean.start(c, opts, quote.token);
    } catch (e) {
      setWhy(e?.message || 'It couldn’t start.');
      setRound((r) => r + 1);
    } finally {
      setBusy(false);
    }
  };
  const same = has && k.opts?.join(',') === key;
  return (
    <Section title="Studio Sound">
      {running ? (
        <p className="rn-clean-going ve-clean-going">
          <span className="spin" />
          Cleanvoice is cleaning it up. It takes about a minute; the clean sound
          plays here once it’s done.
        </p>
      ) : (
        <>
          {has && (
            <div
              className="fz-seg rn-clean-use"
              role="group"
              aria-label="Which sound it plays"
            >
              <button
                type="button"
                className={!k.off ? 'on' : undefined}
                aria-pressed={!k.off}
                onClick={() => k.off && clean.use(c, true)}
              >
                Studio Sound
              </button>
              <button
                type="button"
                className={k.off ? 'on' : undefined}
                aria-pressed={!!k.off}
                onClick={() => !k.off && clean.use(c, false)}
              >
                Its own
              </button>
            </div>
          )}
          {has && !k.off && k.back?.length > 0 && (
            <>
              <Check
                on={!k.noBack}
                onChange={(on) => clean.putBack(c, on)}
                label="Put back lost words"
              />
              <Label tone="ve-hint">
                Studio Sound took out {k.back.map(lostSaid).join(', ')}.{' '}
                {k.noBack
                  ? 'It’s left out.'
                  : `${k.back.length === 1 ? 'It plays' : 'They play'} from your recording.`}
              </Label>
            </>
          )}
          <Label tone="ve-hint">
            {k?.err
              ? `The last clean up didn’t work, so: ${k.err}`
              : has
                ? `Cleaned: ${cleanWords(k.opts)}. Every clip of this file plays it; the file stays as it was.`
                : `Takes out background noise, makes a voice fuller and evens its level${c.kind === 'video' ? ', the picture staying in step' : ''}.`}
          </Label>
          {clean.can ? (
            <>
              <CleanChips
                opts={opts}
                options={CHIPS}
                onChange={pick}
                disabled={busy}
              />
              {why && <Label tone="ve-hint rn-clean-why">{why}</Label>}
              {!same && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary rn-clean-go"
                  disabled={!quote || busy}
                  onClick={start}
                >
                  {busy ? <span className="spin" /> : <Icon name="wand" />}
                  {quote?.done
                    ? 'Use Studio Sound'
                    : has
                      ? 'Clean again'
                      : 'Studio Sound'}
                  {quote && (
                    <span className="rn-clean-cost">
                      {quote.done ? 'free' : <>{money(quote.credits)}</>}
                    </span>
                  )}
                </button>
              )}
            </>
          ) : null}
        </>
      )}
    </Section>
  );
}
