import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import * as E from './edit.js';
import { togglePlay } from './RecordKit.jsx';
import {
  barsOf,
  fitOf,
  fitTrouble,
  hearTake,
  keptOf,
  slideFit,
  slideRange,
  trimFit,
  wholeSpan,
} from './takeTrim.js';

// Bars the take's sound is drawn in.
const BARS = 110;
// What each mark over it is (takeWords.js takeMarks).
const MARK_NAMES = {
  filler: 'Filler',
  stutter: 'Stutter',
  repeat: 'Said twice',
  again: 'Said again',
  pause: 'Long pause',
};
const sec = (s) => E.lengthLabel(Math.round(s * 10) / 10);
const at = (s) =>
  `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** A take recorded again, on review, fitted to its part (a camera's or a
    voice's): `take` heard when it comes (`on`, it's recorded again), and the
    part's stretch (`spanIn` seconds of the take's) laid over it from where
    its first word lands on the original's (`w0` in), else from its start
    (`fromStart`). `fit`, slid and trimmed (`setFit`; `slide(d, el)`, by keys,
    `el` shown where it now starts); `fitFrom`, where it started. `wholeIn`,
    kept whole: the stretch grown to take in all its speech (0: as it is),
    what comes after moving later (rerecord.js takeInTime); `spanNow`, the
    stretch as it is; `wholeTick`, what's ticked to keep it whole, offered
    once its part would cut its end off. (`matching`, Match the timing on,
    fits it to the part instead.) `took`: its length till it's heard. */
export function useTakeFit({
  take,
  on,
  spanIn,
  w0,
  fromStart,
  took,
  matching,
}) {
  const [hearing, setHearing] = useState(null);
  const [fit, setFit] = useState(null);
  const [fitFrom, setFitFrom] = useState(null);
  const [wholeIn, setWholeIn] = useState(0);
  const spanNow = wholeIn > 0 ? wholeIn : spanIn;
  const L = hearing?.len || took;
  useEffect(() => {
    if (!matching || !wholeIn) return;
    setWholeIn(0);
    setFit((f) => f && { ...f, r: [f.r[0], Math.min(f.r[1], spanIn)] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matching]);
  useEffect(() => {
    setHearing(null);
    setFit(null);
    setWholeIn(0);
    if (!take || !on) return undefined;
    let off = false;
    hearTake(take.blob).then((h) => {
      if (off) return;
      const f = fitOf(h?.said, h?.len || take.len, spanIn, w0, fromStart);
      setHearing(h);
      setFit(f);
      setFitFrom(f);
    });
    return () => (off = true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [take]);
  const slide = (d, el) => {
    const next = slideFit(fit, d, L, spanNow);
    setFit(next);
    if (el) {
      el.pause();
      el.currentTime = keptOf(next, L, spanNow).from;
    }
  };
  const keepWhole = (yes) => {
    const s = yes ? wholeSpan(fit, L, spanIn, hearing?.said) : 0;
    setWholeIn(s > spanIn ? s : 0);
    setFit({
      ...fit,
      r: [fit.r[0], s > spanIn ? s : Math.min(fit.r[1], spanIn)],
    });
  };
  const wholeTick =
    on &&
    fit &&
    !matching &&
    (wholeIn > 0 || keptOf(fit, L, spanIn, hearing?.said).cutEnd > 0)
      ? { on: wholeIn > 0, set: keepWhole }
      : null;
  return { hearing, fit, setFit, fitFrom, slide, wholeIn, spanNow, wholeTick };
}

/** A take recorded again, on review: its sound (`heard`, takeTrim.js
    hearTake's; drawn once it's heard) under its part's stretch (`span`
    seconds of the take's), laid over it as `fit` says (takeTrim.js
    fitOf: where its first word lands on the original's), the stretch
    slid along it whole and its ends trimmed in (`onFit(fit)`), back to
    `start` with Reset; what doesn't fit (gaps, speech cut off) said
    over it. The take in `video` played within what's kept, its place
    shown. `len`: the take's length; `warn`: what's wrong with it, beside its
    length; `note`: what to say under it (trouble); `moves`: kept whole, the
    seconds what comes after moves later (`span` its part's and those); `back`:
    the seconds of the take's that an earlier take grew its part by, given back
    where this one doesn't fill it, `sp` the clip's speed; `keep`: what's ticked
    to keep it whole, by what it says; `marks`: its fillers, what's said again
    and its long pauses (takeWords.js takeMarks), each played from just before
    it, `marked` what they come to (a line said again kept up to with a click),
    `aside` beside them (Keep this part); `children`: what's ticked and its
    buttons. */
export default function TakeTrim({
  heard,
  len,
  span,
  fit,
  start,
  onFit,
  video,
  note,
  warn = '',
  moves = 0,
  back = 0,
  sp = 1,
  keep = null,
  marks = [],
  marked = '',
  aside = null,
  children,
}) {
  const L = heard?.len || len || 1;
  const S = span > 0 ? span : L;
  const bars = useMemo(() => barsOf(heard?.levels, BARS), [heard]);
  const k = fit ? keptOf(fit, L, S, heard?.said) : { from: 0, to: L };
  const giving =
    fit && back > 0 && k.after > 0.05 ? Math.min(back, k.after) : 0;
  const trouble = fit ? fitTrouble({ ...k, after: k.after - giving }, sec) : [];
  const sooner =
    giving > 0 ? `What comes after moves ${sec(giving / sp)} sooner` : '';
  // (A part's length comes out as 7.759999…, its fit's as 7.76.)
  const moved =
    fit &&
    start &&
    [fit.off - start.off, fit.r[0] - start.r[0], fit.r[1] - start.r[1]].some(
      (d) => Math.abs(d) > 0.005,
    );
  // The track runs over the take and wherever the stretch can slide.
  const [lo] = slideRange(L, S);
  const hi = Math.max(L, S);
  const track = useRef(null);
  const [sliding, setSliding] = useState(false);
  // Where the take is, as it plays; it plays within what's kept.
  const [t, setT] = useState(0);
  const [on, setOn] = useState(false);
  const keptNow = useRef(k);
  keptNow.current = k;
  const fitNow = useRef(fit);
  fitNow.current = fit;
  useEffect(() => {
    const v = video.current;
    if (!v) return undefined;
    let raf = 0;
    const tick = () => {
      setT(v.currentTime || 0);
      setOn(!v.paused && !v.ended);
      if (!v.paused && v.currentTime >= keptNow.current.to) v.pause();
      raf = !v.paused ? requestAnimationFrame(tick) : 0;
    };
    const play = () => {
      const { from, to } = keptNow.current;
      if (v.currentTime < from - 0.05 || v.currentTime >= to - 0.05)
        v.currentTime = from;
      cancelAnimationFrame(raf);
      tick();
    };
    const evs = ['pause', 'seeked', 'timeupdate', 'loadedmetadata'];
    v.addEventListener('play', play);
    evs.forEach((e) => v.addEventListener(e, tick));
    tick();
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener('play', play);
      evs.forEach((e) => v.removeEventListener(e, tick));
    };
  }, [video]);
  const x = (s) =>
    `${((Math.min(hi, Math.max(lo, s)) - lo) / (hi - lo)) * 100}%`;
  const range = (a, b) => ({ left: x(a), width: `calc(${x(b)} - ${x(a)})` });
  const timeAt = (e) => {
    const r = track.current.getBoundingClientRect();
    return lo + ((e.clientX - r.left) / r.width) * (hi - lo);
  };
  const seek = (s) => {
    if (video.current)
      video.current.currentTime = Math.min(
        keptNow.current.to,
        Math.max(keptNow.current.from, s),
      );
  };
  // A mark heard from a moment before it.
  const hear = (m) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    seek(m.a - 0.8);
    video.current?.play().catch(() => {});
  };
  // What's kept ends just before a line's said again.
  const again = marks.find(
    (m) => m.kind === 'again' && m.a > k.from + 0.5 && m.a < k.to,
  );
  const keepTo = () => {
    const next = trimFit(fitNow.current, 1, again.a - 0.1, L, S);
    onFit(next);
    seek(keptOf(next, L, S).to - 2);
  };
  // Dragged with the pointer, held till it's let go: an end trimmed in, or
  // the whole stretch slid (a click on it without moving plays from there).
  const hold = (e, move, up) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture?.(e.pointerId);
    video.current?.pause();
    const done = (ev) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', done);
      el.removeEventListener('pointercancel', done);
      up?.(ev);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', done);
    el.addEventListener('pointercancel', done);
  };
  const trim = (end) => (e) => {
    if (!onFit || !fit) return;
    hold(e, (ev) => {
      const next = trimFit(fitNow.current, end, timeAt(ev), L, S);
      onFit(next);
      const nk = keptOf(next, L, S);
      if (video.current) video.current.currentTime = end ? nk.to : nk.from;
    });
  };
  const slide = (e) => {
    if (!onFit || !fit || e.target.closest('.ve-trim-hd')) return;
    const x0 = e.clientX,
      f0 = fitNow.current,
      t0 = timeAt(e),
      w = track.current.getBoundingClientRect().width || 1;
    let went = false;
    hold(
      e,
      (ev) => {
        const dx = ev.clientX - x0;
        if (!went && Math.abs(dx) < 3) return;
        went = true;
        setSliding(true);
        const next = slideFit(f0, (dx / w) * (hi - lo), L, S);
        onFit(next);
        if (video.current) video.current.currentTime = keptOf(next, L, S).from;
      },
      () => {
        setSliding(false);
        if (!went) seek(t0);
      },
    );
  };
  return (
    <div className="ve-trim">
      <div className="ve-trim-h">
        <button
          type="button"
          className="ve-play"
          aria-label={on ? 'Pause' : 'Play'}
          data-tip={on ? 'Pause' : 'Play'}
          data-key="Space"
          onClick={() => togglePlay(video.current)}
        >
          <Icon name={on ? 'pause' : 'play'} />
        </button>
        <b>Take · {sec(L)}</b>
        {warn && (
          <span className="ve-trim-fit is-off" role="status">
            <Icon name="warn" />
            {warn}
          </span>
        )}
        <span className="sp" />
        {moved && onFit && (
          <button
            type="button"
            className="btn btn-sm btn-ghost ve-trim-reset"
            onClick={() => onFit(start)}
          >
            <Icon name="undo" />
            Reset
          </button>
        )}
        {fit &&
          (trouble.length ? (
            <span className="ve-trim-fit is-off" role="status">
              <Icon name="warn" />
              {[...trouble, sooner].filter(Boolean).join(' · ')}
            </span>
          ) : (
            <span className="ve-trim-fit" role="status">
              <Icon name="check" />
              {moves > 0
                ? `Keeps it all. What comes after moves ${sec(moves)} later`
                : sooner || 'Fits the part exactly'}
            </span>
          ))}
        {keep}
      </div>
      <div
        ref={track}
        className={
          've-trim-track' +
          (heard ? '' : ' is-wait') +
          (sliding ? ' is-sliding' : '')
        }
        onPointerDown={(e) =>
          !e.target.closest('.ve-trim-win, .ve-trim-hd') && seek(timeAt(e))
        }
      >
        <div className="ve-trim-wave" aria-hidden="true" style={range(0, L)}>
          {bars.map((h, i) => (
            <i key={i} style={{ height: `${Math.max(6, h * 100)}%` }} />
          ))}
        </div>
        {fit ? (
          <>
            <span
              className="ve-trim-out"
              style={range(0, Math.max(0, fit.off))}
            />
            <span
              className="ve-trim-out"
              style={range(Math.min(L, fit.off + S), L)}
            />
            {k.before > 0.005 && (
              <span className="ve-trim-gap" style={range(fit.off, k.from)} />
            )}
            {k.after > 0.005 && (
              <span className="ve-trim-gap" style={range(k.to, fit.off + S)} />
            )}
            <span
              className={'ve-trim-win' + (onFit ? '' : ' is-still')}
              role="slider"
              tabIndex={-1}
              aria-label="Part"
              aria-valuemin={lo}
              aria-valuemax={Math.max(0, L - S)}
              aria-valuenow={fit.off}
              aria-valuetext={`From ${at(k.from)} of the take`}
              style={range(fit.off, fit.off + S)}
              onPointerDown={slide}
            >
              <span className="ve-trim-lab">
                Part ·{' '}
                {moves > 0 ? `${sec(S - moves)} + ${sec(moves)}` : sec(S)}
              </span>
            </span>
            {marks.map((m, i) => (
              <span
                key={i}
                className={'ve-trim-mark is-' + m.kind}
                style={range(m.a, Math.max(m.b, m.a + 0.15))}
                data-tip={MARK_NAMES[m.kind]}
                aria-label={`${MARK_NAMES[m.kind]} at ${at(m.a)}`}
                onPointerDown={hear(m)}
              />
            ))}
            <span className="ve-trim-now" style={{ left: x(t) }} />
            {onFit && (
              <>
                <span
                  className="ve-trim-hd"
                  role="slider"
                  aria-label="Start"
                  aria-valuemin={0}
                  aria-valuemax={L}
                  aria-valuenow={k.from}
                  style={{ left: x(fit.off + fit.r[0]) }}
                  onPointerDown={trim(0)}
                />
                <span
                  className="ve-trim-hd"
                  role="slider"
                  aria-label="End"
                  aria-valuemin={0}
                  aria-valuemax={L}
                  aria-valuenow={k.to}
                  style={{ left: x(fit.off + fit.r[1]) }}
                  onPointerDown={trim(1)}
                />
              </>
            )}
            <span className="ve-trim-at" style={{ left: x(k.from) }}>
              {at(k.from)}
            </span>
            <span className="ve-trim-at" style={{ left: x(k.to) }}>
              {at(k.to)}
            </span>
          </>
        ) : (
          <span className="ve-trim-now" style={{ left: x(t) }} />
        )}
      </div>
      {(marked || aside) && (
        <div className="ve-trim-marks">
          <span role="status">{marked}</span>
          {again && onFit && (
            <button type="button" className="ve-trim-to" onClick={keepTo}>
              Keep up to {at(again.a)}
            </button>
          )}
          {aside}
        </div>
      )}
      {note && <p className="ve-trim-note">{note}</p>}
      <div className="ve-trim-f">{children}</div>
    </div>
  );
}
