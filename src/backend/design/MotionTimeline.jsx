import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { MOTION } from '../motion.js';
import { IconBtn, Seg } from './designFields.jsx';
import {
  GRID_SECONDS,
  MIN_SECONDS,
  TIME_GROUPS,
  edgesOf,
  movedKey,
  retimed,
  rowWith,
  rulerMarks,
  rulerSeconds,
  secondsLabel,
  snapped,
} from './motionTimeline.js';

/* The Design tab's motion timeline, under the stage: every layer's motion on
   this page on one clock. Scrub the ruler and the page is held at that moment
   (filMotion.seek, in the frame); drag a bar to change when it starts and how
   long it takes. What's on the page is the file's: `rows` come from it, each
   drag goes back through `onSet`, one undo step per drag. `deferred` (a React
   app, which runs again for each change) writes a drag when it's let go;
   `tick` says its frame has run again, and `restTick` that its stage was
   pressed, which the panel can't see. */

const NEAR_PX = 5;

export default function MotionTimeline({
  rows: given,
  selected = [],
  stage,
  deferred = false,
  tick = 0,
  restTick = 0,
  onSelect,
  onHover,
  onSet,
  onSeek,
  onRest,
  onClose,
}) {
  const [tab, setTab] = useState('time');
  // A drag not written yet: { row, value }.
  const [draft, setDraft] = useState(null);
  const draftRef = useRef(null);
  draftRef.current = draft;
  const rows = useMemo(() => {
    if (!draft) return given;
    const swap = (r) => (r.key === draft.row.key ? rowWith(r, draft.value) : r);
    return { time: given.time.map(swap), scroll: given.scroll.map(swap) };
  }, [given, draft]);
  const write = (row, value, o) => {
    if (deferred && o?.merge) setDraft({ row, value });
    else onSet(row, value, o);
  };
  const letGo = () => {
    const d = draftRef.current;
    if (!d) return;
    setDraft(null);
    onSet(d.row, d.value, {});
  };
  const shownTab = tab === 'scroll' && !rows.scroll.length ? 'time' : tab;
  const list = shownTab === 'time' ? rows.time : rows.scroll;
  // The moment shown; null when the page is as it is.
  const [at, setAt] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [width, setWidth] = useState(0);
  // A drag's guide, and the ruler it started on (it doesn't jump under the
  // pointer as the last bar grows).
  const [guide, setGuide] = useState(null);
  const [frozen, setFrozen] = useState(null);
  const ruler = useRef(null);
  const atRef = useRef(at);
  atRef.current = at;
  const seconds = shownTab === 'scroll' ? 1 : frozen || rulerSeconds(rows.time);
  const per = width > 0 ? width / seconds : 0;
  const x = (t) => t * per;
  const items = useMemo(
    () => list.map((r) => ({ id: r.id, kind: r.kind })),
    [list],
  );
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const tabRef = useRef(shownTab);
  tabRef.current = shownTab;

  useLayoutEffect(() => {
    const el = ruler.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const unit = (t) => (tabRef.current === 'time' ? Math.round(t * 1000) : t);
  /** The page held at `t`, or as it is when that's null. */
  function seekTo(t) {
    setAt(t);
    if (t == null) onRest();
    else onSeek(itemsRef.current, unit(t));
  }
  const rest = () => {
    setPlaying(false);
    seekTo(null);
  };
  // A change, or another tab: held as it is now.
  const held =
    given.time.map((r) => r.key + r.value).join() +
    given.scroll.map((r) => r.key + r.value).join();
  useEffect(() => {
    if (atRef.current != null) onSeek(itemsRef.current, unit(atRef.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held, tick]);
  useEffect(() => {
    if (restTick && atRef.current != null) rest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restTick]);
  const change = (next) => {
    if (next === shownTab) return;
    rest();
    setTab(next);
  };
  useEffect(() => () => onRest(), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Back to designing on the stage: the page as it is.
  useEffect(() => {
    const el = stage?.current;
    if (!el) return;
    const back = () => {
      if (atRef.current != null) rest();
    };
    el.addEventListener('pointerdown', back, true);
    return () => el.removeEventListener('pointerdown', back, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  // Playing: from where it is to the ruler's end, then the page as it is.
  useEffect(() => {
    if (!playing) return;
    let raf = 0,
      last = performance.now();
    const speed = tabRef.current === 'time' ? 1 : 1 / 2.4;
    const step = (now) => {
      const t = (atRef.current ?? 0) + ((now - last) / 1000) * speed;
      last = now;
      if (t >= seconds) return rest();
      seekTo(t);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, seconds]);
  const toggle = () => {
    if (playing) return setPlaying(false);
    if (at == null || at >= seconds) seekTo(0);
    setPlaying(true);
  };

  /** A time at the pointer's place on the ruler. */
  const timeAt = (e) => {
    const r = ruler.current.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(
        seconds,
        ((e.clientX - r.left) / Math.max(1, r.width)) * seconds,
      ),
    );
  };
  const scrub = (e) => {
    e.preventDefault();
    setPlaying(false);
    e.currentTarget.setPointerCapture(e.pointerId);
    seekTo(timeAt(e));
    const move = (ev) => seekTo(timeAt(ev));
    const el = e.currentTarget;
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  /** Dragging a bar's `what` (body or an edge): each move is `from(dt)`. */
  function dragBar(e, row, what) {
    e.preventDefault();
    e.stopPropagation();
    onSelect(row.id);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const { bar, s } = row;
    const edges = edgesOf(rows.time, row.key);
    const near = per > 0 ? NEAR_PX / per : 0;
    const x0 = e.clientX;
    setFrozen(seconds);
    const pieces = Math.max(
      1,
      row.pieces - (row.kind === 'words' && s.by === 'type' ? 0 : 1),
    );
    const move = (ev) => {
      const dt = per > 0 ? (ev.clientX - x0) / per : 0;
      let change, edge;
      if (what === 'body') {
        const start = snapped(Math.max(0, bar.start + dt), edges, near);
        // Its end snaps too, when it's nearer than its start.
        const end = snapped(bar.end + dt, edges, near);
        const useEnd =
          end.edge != null && start.edge == null && bar.start + dt >= 0;
        change = {
          delay: Math.max(0, useEnd ? end.t - (bar.end - bar.start) : start.t),
        };
        edge = useEnd ? end.edge : start.edge;
      } else if (what === 'head') {
        const end = snapped(bar.start + bar.head + dt, edges, near);
        change = { duration: Math.max(MIN_SECONDS, end.t - bar.start) };
        edge = end.edge;
      } else {
        const end = snapped(bar.end + dt, edges, near);
        change = {
          stagger: Math.max(0, (end.t - bar.start - bar.head) / pieces),
        };
        edge = end.edge;
      }
      setGuide(edge);
      write(row, retimed(row.kind, row.value, change), { merge: true });
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setGuide(null);
      setFrozen(null);
      letGo();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  /** Dragging a scroll keyframe along the pass. */
  function dragKey(e, row, i) {
    e.preventDefault();
    e.stopPropagation();
    onSelect(row.id);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev) =>
      write(row, movedKey(row.value, i, timeAt(ev)), { merge: true });
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      letGo();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  /** Arrow keys on a bar or an edge, a grid's step (⇧ five). */
  function nudge(e, row, what) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const by =
      (e.key === 'ArrowLeft' ? -1 : 1) * GRID_SECONDS * (e.shiftKey ? 5 : 1);
    const { s } = row;
    const change =
      what === 'body'
        ? { delay: s.delay + by }
        : what === 'head'
          ? { duration: s.duration + by }
          : { stagger: s.stagger + by / 5 };
    onSet(row, retimed(row.kind, row.value, change), {});
  }
  function keys(e) {
    if (e.key === 'Escape' && at != null) {
      e.stopPropagation();
      return rest();
    }
    if (e.key === ' ' && !e.target.closest('input,textarea')) {
      e.preventDefault();
      e.stopPropagation();
      toggle();
    }
  }
  const marks =
    shownTab === 'time'
      ? rulerMarks(seconds, width)
      : [0, 0.25, 0.5, 0.75, 1].map((p) => ({ at: p, label: `${p * 100}` }));
  const labelOf = (t) =>
    shownTab === 'time' ? secondsLabel(t) : `${Math.round(t * 100)}%`;

  const row = (r) => {
    const on = selected.includes(r.id);
    const name = `${r.name}, ${MOTION[r.kind].label}`;
    const onRow = {
      onMouseEnter: () => onHover?.(r.id),
      onMouseLeave: () => onHover?.(null),
    };
    return (
      <div
        key={r.key}
        className={'dz-tl-row' + (on ? ' is-on' : '')}
        {...onRow}
      >
        <button
          type="button"
          className="dz-tl-name"
          aria-pressed={on}
          onClick={() => onSelect(r.id)}
        >
          <Icon name={MOTION[r.kind].icon} />
          <b>{r.name}</b>
          <span>{r.label}</span>
        </button>
        <div className="dz-tl-track">
          {shownTab === 'time' ? (
            <Bar
              row={r}
              x={x}
              seconds={seconds}
              name={name}
              dragBar={dragBar}
              nudge={nudge}
            />
          ) : r.keys ? (
            <>
              <i className="dz-tl-pass" />
              {r.keys.map((k, i) => (
                <button
                  key={i}
                  type="button"
                  className="dz-tl-key"
                  style={{ left: x(k.at) }}
                  aria-label={`${name}, keyframe at ${Math.round(k.at * 100)}%`}
                  onPointerDown={(e) => dragKey(e, r, i)}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                    e.preventDefault();
                    e.stopPropagation();
                    onSet(
                      r,
                      movedKey(
                        r.value,
                        i,
                        k.at +
                          (e.key === 'ArrowLeft' ? -1 : 1) *
                            (e.shiftKey ? 0.05 : 0.01),
                      ),
                      {},
                    );
                  }}
                />
              ))}
            </>
          ) : (
            <i className="dz-tl-bar is-pass" />
          )}
        </div>
      </div>
    );
  };
  const groups =
    shownTab === 'time'
      ? TIME_GROUPS.map((g) => ({
          ...g,
          rows: rows.time.filter((r) => r.group === g.key),
        })).filter((g) => g.rows.length)
      : [
          {
            key: 'pass',
            label: 'As it passes through the window',
            rows: rows.scroll,
          },
        ];

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section className="dz-tl" aria-label="Motion timeline" onKeyDown={keys}>
      <header className="dz-tl-head">
        <div className="dz-tl-transport">
          <IconBtn
            icon={playing ? 'pause' : 'play'}
            tip={playing ? 'Pause' : 'Play'}
            disabled={!list.length}
            onClick={toggle}
          />
          <IconBtn
            icon="stop"
            tip="Stop"
            disabled={at == null && !playing}
            onClick={rest}
          />
          <span className="dz-tl-now" aria-live="off">
            {at == null ? '' : labelOf(at)}
          </span>
        </div>
        {rows.scroll.length > 0 && (
          <div className="dz-tl-tabs">
            <Seg
              label="What it runs along"
              value={shownTab}
              options={[
                { v: 'time', label: 'Time', tip: 'Time' },
                { v: 'scroll', label: 'Scroll', tip: 'Scroll' },
              ]}
              onChange={change}
            />
          </div>
        )}
        <span className="dz-tl-title">Motion</span>
        <IconBtn icon="x" tip="Close" onClick={onClose} />
      </header>
      <div className="dz-tl-body">
        <div className="dz-tl-rulerrow">
          <span className="dz-tl-corner" />
          <div
            ref={ruler}
            className="dz-tl-ruler"
            role="slider"
            tabIndex={0}
            aria-label="Time on the page"
            aria-valuemin={0}
            aria-valuemax={seconds}
            aria-valuenow={at ?? 0}
            aria-valuetext={at == null ? 'As it is' : labelOf(at)}
            onPointerDown={scrub}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              e.stopPropagation();
              const by =
                (e.key === 'ArrowLeft' ? -1 : 1) *
                (shownTab === 'time' ? GRID_SECONDS : 0.01) *
                (e.shiftKey ? 5 : 1);
              seekTo(Math.max(0, Math.min(seconds, (at ?? 0) + by)));
            }}
          >
            {marks.map((m) => (
              <span
                key={m.at}
                className={'dz-tl-mark' + (m.label ? ' has-label' : '')}
                style={{ left: x(m.at) }}
              >
                {m.label && <em>{m.label}</em>}
              </span>
            ))}
          </div>
        </div>
        <div className="dz-tl-scroll">
          {groups.map((g) => (
            <div
              key={g.key}
              role="group"
              aria-label={g.label}
              className="dz-tl-group"
            >
              <h4 className="dz-tl-grouphead">{g.label}</h4>
              {g.rows.map(row)}
            </div>
          ))}
          {!list.length && (
            <p className="dz-tl-none">
              <b>No motion on this page yet</b>
              <span>Select a layer and add Motion in the inspector.</span>
            </p>
          )}
        </div>
        <div className="dz-tl-over" aria-hidden="true">
          {guide != null && (
            <i className="dz-tl-guide" style={{ left: x(guide) }} />
          )}
          {at != null && (
            <i className="dz-tl-head-line" style={{ left: x(at) }} />
          )}
        </div>
      </div>
    </section>
  );
}

/** A row's bar: its delay's gap, one piece's move, and the stagger after it,
    with what drags each. */
function Bar({ row, x, seconds, name, dragBar, nudge }) {
  const { bar, handles, kind, s, label } = row;
  const looped = kind === 'loop';
  const left = x(bar.start);
  const headW = Math.max(3, x(bar.head));
  const tailEnd = looped ? seconds : bar.end;
  const fullW = Math.max(headW, x(tailEnd) - left);
  // A loop's rounds, marked along it.
  const rounds = [];
  if (looped && s.duration > 0)
    for (
      let t = bar.start + s.duration;
      t < seconds && rounds.length < 80;
      t += s.duration
    )
      rounds.push(t);
  return (
    <div
      className={'dz-tl-bar' + (looped ? ' is-loop' : '')}
      style={{ left, width: fullW }}
    >
      {handles.delay ? (
        <button
          type="button"
          className="dz-tl-body-drag"
          aria-label={`${name}, starts at ${bar.start} s`}
          onPointerDown={(e) => dragBar(e, row, 'body')}
          onKeyDown={(e) => nudge(e, row, 'body')}
        />
      ) : (
        <span className="dz-tl-body-still" />
      )}
      {bar.head > 0 && <i className="dz-tl-fill" style={{ width: headW }} />}
      {rounds.map((t) => (
        <i key={t} className="dz-tl-round" style={{ left: x(t) - left }} />
      ))}
      <span className="dz-tl-label">{label}</span>
      {handles.duration && bar.head > 0 && (
        <button
          type="button"
          className="dz-tl-edge"
          style={{ left: headW - 4 }}
          aria-label={`${name}, takes ${bar.head} s`}
          onPointerDown={(e) => dragBar(e, row, 'head')}
          onKeyDown={(e) => nudge(e, row, 'head')}
        />
      )}
      {handles.stagger && (
        <button
          type="button"
          className="dz-tl-edge is-tail"
          style={{ left: fullW - 4 }}
          aria-label={`${name}, ${s.stagger} s between pieces`}
          onPointerDown={(e) => dragBar(e, row, 'tail')}
          onKeyDown={(e) => nudge(e, row, 'tail')}
        />
      )}
    </div>
  );
}
