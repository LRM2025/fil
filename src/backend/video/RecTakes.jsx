import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Section, Label } from '../design/designFields.jsx';
import * as E from './edit.js';
import * as C from './captions.js';
import { linesOver, piecesOf, takeLines, takesOf } from './rerecord.js';
import { money } from '../../data/money.js';

/* A clip recorded again (rerecord.js): its takes, each to play, the one in
   the clip starred (another starred is put in its place, on time, matched
   when the clip was); and its lines set against the script once the take's
   words are read, those it missed or said very differently marked, each to
   record again by itself. */

/** The inspector's Takes for take clip `c` (`rr`, with a take) of `edit`;
    `media.urlOf(asset)` plays one. */
export default function TakesSection({ c, edit, ops, media }) {
  const head = piecesOf(edit, c)[0] || c;
  const takes = takesOf(head);
  const [playing, setPlaying] = useState(null);
  if (!head.rr || !head.asset || head.lifted) return null;
  const can = !!ops.useTake;
  return (
    <Section title="Takes">
      <div className="rn-takes ve-takes">
        <div className="rn-takes-g">
          {takes.map((t) => (
            <div
              key={t.asset}
              className={'rn-takerow ve-take' + (t.on ? ' is-on' : '')}
            >
              <button
                type="button"
                className="icon-btn ve-take-play"
                aria-label={playing === t.asset ? 'Stop' : 'Play'}
                data-tip={playing === t.asset ? 'Stop' : 'Play'}
                aria-pressed={playing === t.asset}
                onClick={() => setPlaying(playing === t.asset ? null : t.asset)}
              >
                <Icon name={playing === t.asset ? 'pause' : 'play'} />
              </button>
              <span className="io ve-take-n">
                <span className="t">Take {t.k}</span>
                <span className="s">
                  {[
                    t.len > 0 ? E.lengthLabel(t.len) : null,
                    t.on ? 'In the video' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              {can && (
                <button
                  type="button"
                  className={'icon-btn rn-star' + (t.on ? ' is-best' : '')}
                  aria-label={t.on ? 'In the video' : 'Use this take'}
                  aria-pressed={t.on}
                  data-tip={t.on ? 'In the video' : 'Use this take'}
                  onClick={(e) =>
                    !t.on &&
                    ops.useTake(head.id, t.asset, {
                      point: { x: e.clientX - 280, y: e.clientY + 12 },
                    })
                  }
                >
                  <Icon name="star" />
                </button>
              )}
            </div>
          ))}
        </div>
        {playing && (
          <TakePlayer
            key={playing}
            src={media?.urlOf?.(playing)}
            onEnd={() => setPlaying(null)}
          />
        )}
      </div>
      <Label tone="ve-hint">
        {takes.length > 1
          ? 'The starred take is the one in the video. Star another to put it in, on time.'
          : 'Each take you record is kept here, to star the one you want.'}
      </Label>
      <LinesList c={head} edit={edit} ops={ops} />
    </Section>
  );
}

/** A take played where it's listed, from its start, until it ends or
    it's stopped. */
function TakePlayer({ src, onEnd }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current;
    if (v && src) v.play().catch(() => {});
  }, [src]);
  if (!src) return <p className="ve-take-wait">Loading the take…</p>;
  return (
    <video
      ref={ref}
      className="ve-take-video"
      src={src}
      playsInline
      onEnded={onEnd}
      onClick={(e) =>
        e.currentTarget.paused
          ? e.currentTarget.play().catch(() => {})
          : e.currentTarget.pause()
      }
    />
  );
}

const HOW = { missed: 'Not said', different: 'Said differently' };

/** Take clip `c`'s lines against its script (rerecord.js takeLines): those
    not said as written, each with Record this line (or, recorded again
    already, its own clip to go to); Check the lines, priced, while its
    take's words aren't read. */
function LinesList({ c, edit, ops }) {
  const track = C.trackFor(edit);
  const lines = takeLines(edit, track, c);
  // A line recorded again (rerecord.js withLine): its own one line.
  const line = !!c.rr.over;
  if (!lines) {
    if (!ops.readLines) return null;
    return (
      <>
        <button
          type="button"
          className="btn btn-sm ve-lines-check"
          onClick={(e) =>
            ops.readLines(c.id, {
              point: { x: e.clientX - 280, y: e.clientY + 12 },
            })
          }
        >
          <Icon name="captions" />
          Check the lines
          <span className="rn-clean-cost">
            {money(C.captionCredits(c.len || c.dur))}
          </span>
        </button>
        <Label tone="ve-hint">
          Reads your take’s words and marks any line you missed or said very
          differently, to record again by itself.
        </Label>
      </>
    );
  }
  if (!lines.length) return null;
  const done = linesOver(edit, c.id);
  const off = lines.filter((l) => l.how);
  return (
    <div className="ve-lines">
      <b className="ve-lines-h">
        {off.length
          ? line
            ? 'Its line'
            : `${lines.length - off.length} of ${lines.length} lines said as written`
          : line
            ? 'Its line was said as written'
            : `All ${lines.length} lines said as written`}
      </b>
      {off.map((l) => {
        const again = done.get(l.k);
        return (
          <div key={l.k} className={'ve-line is-' + l.how}>
            <button
              type="button"
              className="ve-line-t"
              data-tip="Go to it"
              onClick={() => ops.seek?.(l.a)}
            >
              <span className="ve-line-how">
                {line ? '' : `Line ${l.k} · `}
                {HOW[l.how]}
                {` · ${E.timecode(l.a, edit.fps)}`}
              </span>
              <span className="ve-line-w">{l.text}</span>
            </button>
            {ops.recordLine &&
              (again ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => ops.select?.([again.id])}
                >
                  <Icon name="check" />
                  {again.asset ? 'Recorded again' : 'Its placeholder'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => ops.recordLine(c.id, l.k)}
                >
                  <i className="ve-rec-dot" />
                  {line ? 'Record it again' : 'Record this line'}
                </button>
              ))}
          </div>
        );
      })}
    </div>
  );
}
