import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { EasePick } from './CurveEditor.jsx';
import { Num, Pick, Section, Seg, Slide, Toggle } from './controls.jsx';
import {
  TEXT_BY,
  TEXT_EASES,
  TEXT_ORDERS,
  TEXT_PLAYS,
  TEXT_STYLES,
  textAnimLength,
  textsOf,
} from './textKinds.js';

/* Part › Text animation (textKinds.js): how a text's letters come in,
   picked from tiles that show it, then by letter, word or line, in which
   order, how long each takes and how far apart they start, the ease, and
   whether it plays as the scene opens or waits for an interaction's
   Animate text or a block on the timeline. Play shows it here; picking a
   style plays it too. */

// What each tile shows, its letters moving as the style does.
const SAMPLE = {
  count: '123',
  scramble: 'Abc',
  type: 'Abc',
  fade: 'Abc',
  rise: 'Abc',
  pop: 'Abc',
  wave: 'Abc',
  blur: 'Abc',
};

export function TextAnimSection({
  id,
  root,
  locked,
  run,
  preview,
  settle,
  texts,
}) {
  const a = textsOf(root)[id] || null;
  const [playing, setPlaying] = useState(false);
  const watch = useRef(0);
  useEffect(() => () => clearInterval(watch.current), []);
  /** Its letters played here, once, then as it is again. */
  const play = () => {
    const t = texts();
    if (!t) return;
    t.play(id, 'in', { rest: true });
    setPlaying(true);
    clearInterval(watch.current);
    watch.current = setInterval(() => {
      if (texts()?.plays(id)) return;
      clearInterval(watch.current);
      setPlaying(false);
    }, 120);
  };
  const stop = () => {
    texts()?.stop(id);
    clearInterval(watch.current);
    setPlaying(false);
  };
  const pick = (style) => {
    if (!style) {
      stop();
      return run(
        [{ t: 'textAnim', id, anim: null }],
        'Take off text animation',
      );
    }
    const step = run(
      [{ t: 'textAnim', id, anim: { style } }],
      `Text animation: ${TEXT_STYLES[style].label}`,
    );
    // Shown as it's picked.
    if (step?.count) requestAnimationFrame(play);
  };
  const set = (patch, label) =>
    run([{ t: 'textAnim', id, anim: patch }], label);
  const live = (patch, label) =>
    preview({ t: 'textAnim', id, anim: patch }, label);
  const count = a?.style === 'count';
  const seconds = a ? Math.round(textAnimLength(a) * 100) / 100 : 0;
  return (
    <Section
      id="part-text-anim"
      className="m3-tanim"
      title="Text animation"
      summary={a ? TEXT_STYLES[a.style].label : 'None'}
      open={false}
      actions={
        a && (
          <button
            type="button"
            className="fz-ib"
            aria-label={playing ? 'Stop' : 'Play its letters'}
            data-tip={playing ? 'Stop' : 'Play'}
            disabled={locked}
            onClick={playing ? stop : play}
          >
            <Icon name={playing ? 'stop' : 'play'} />
          </button>
        )
      }
    >
      <div
        className="m3-presets m3-tanims"
        role="radiogroup"
        aria-label="Text animation"
      >
        <button
          type="button"
          role="radio"
          aria-checked={!a}
          disabled={locked}
          onClick={() => a && pick(null)}
        >
          <i className="m3-ta">
            <b>Abc</b>
          </i>
          <span>None</span>
        </button>
        {Object.entries(TEXT_STYLES).map(([k, s]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={a?.style === k}
            disabled={locked}
            onClick={() => (a?.style === k ? play() : pick(k))}
          >
            <i className={'m3-ta is-' + k}>
              <span>
                {[...SAMPLE[k]].map((c, j) => {
                  // A scramble's glyphs and a count's numbers, rolled through to its own.
                  const roll =
                    k === 'scramble'
                      ? ['#', '%', '&', c]
                      : k === 'count'
                        ? Array.from({ length: Number(c) + 1 }, (_, n) =>
                            String(n),
                          )
                        : null;
                  return (
                    <b
                      key={j}
                      style={{
                        '--j': j,
                        ...(roll ? { '--n': roll.length - 1 } : {}),
                      }}
                    >
                      {roll ? (
                        <s>
                          {roll.map((x, n) => (
                            <u key={n}>{x}</u>
                          ))}
                        </s>
                      ) : (
                        c
                      )}
                    </b>
                  );
                })}
              </span>
            </i>
            <span>{s.label}</span>
          </button>
        ))}
      </div>
      {a && (
        <>
          {!count && (
            <Seg
              label="By"
              value={a.by}
              options={TEXT_BY}
              disabled={locked}
              onPick={(v) => set({ by: v }, 'Text animation by')}
            />
          )}
          {!count && (
            <Pick
              label="Order"
              value={a.order}
              options={TEXT_ORDERS}
              disabled={locked}
              onPick={(v) => set({ order: v }, 'Text animation order')}
            />
          )}
          <Slide
            label={count ? 'Duration' : 'Each'}
            value={a.duration}
            min={0.05}
            max={count ? 6 : 3}
            step={0.05}
            unit=" s"
            disabled={locked}
            onPreview={(v) => live({ duration: v }, 'Text animation duration')}
            onCommit={settle}
          />
          {!count && (
            <Slide
              label="Apart"
              value={a.stagger}
              min={0}
              max={0.5}
              step={0.005}
              unit=" s"
              disabled={locked}
              onPreview={(v) => live({ stagger: v }, 'Text animation stagger')}
              onCommit={settle}
            />
          )}
          <Slide
            label="Delay"
            value={a.delay}
            min={0}
            max={5}
            step={0.05}
            unit=" s"
            disabled={locked}
            onPreview={(v) => live({ delay: v }, 'Text animation delay')}
            onCommit={settle}
          />
          <EasePick
            label="Ease"
            value={a.ease}
            options={TEXT_EASES}
            disabled={locked}
            onPick={(v) => set({ ease: v }, 'Text animation ease')}
          />
          {count && (
            <div className="m3-vec">
              <span>From</span>
              <Num
                label="#"
                value={a.from}
                step={1}
                disabled={locked}
                onCommit={(n) => set({ from: n }, 'Count from')}
              />
            </div>
          )}
          <Seg
            label="Plays"
            value={a.play}
            options={TEXT_PLAYS}
            disabled={locked}
            onPick={(v) =>
              set(
                { play: v },
                v === 'start' ? 'Text plays as it opens' : 'Text waits',
              )
            }
          />
          <Toggle
            label="Loops"
            on={a.loop}
            disabled={locked}
            onFlip={(v) =>
              set(
                { loop: v },
                v ? 'Text animation loops' : 'Text animation plays once',
              )
            }
          />
          <p className="m3-note">
            {seconds} s in all.{' '}
            {a.play === 'start'
              ? 'It plays as the scene opens: in Preview, renders, its page and its code.'
              : 'Hidden until an interaction’s Animate text plays it, or a block on the timeline (Key › Text).'}
          </p>
        </>
      )}
    </Section>
  );
}
