import { useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import * as M from './layerMotion.js';

/* The Layers editor's timeline (LayerEditor.jsx), a bar under the picture:
   the composition as a short video from before (where each layer started)
   to after (where it is now). Folded, it plays and scrubs from Before to
   After, picks how the layers go (one by one or all at once, and an ease)
   and exports an MP4. Opened, it shows each layer's bar on a ruler: drag a
   bar to move when that layer goes, its ends to make it shorter or longer;
   click a layer to pick it. */

const SNAP = 0.05;
const snap = (v, free) =>
  free ? Math.round(v * 100) / 100 : Math.round(v / SNAP) * SNAP;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const labelOf = (list, v) => list.find((x) => x[0] === v)?.[1] || '';

export default function LayerTimeline({
  rows,
  tracks,
  length,
  motion,
  tm,
  playing,
  open,
  sel,
  size,
  exporting,
  onOpen,
  onPlay,
  onSeek,
  onPreset,
  onRetime,
  onPick,
  onStartHere,
  onResetTiming,
  onExport,
  onStopExport,
}) {
  const { openMenu } = useUI();
  const area = useRef(null),
    drag = useRef(null);
  const [frozen, setFrozen] = useState(null);
  const [tip, setTip] = useState(null);
  const by = new Map(tracks.map((t) => [t.id, t]));
  const has = tracks.length > 0;
  // The playhead: at the end while the layers show as they are.
  const at = tm ?? length;
  // The ruler's span: whole seconds, with room past the end to drag into
  // (kept as it was while a bar is dragged).
  const span = frozen ?? Math.max(3, Math.ceil(length + 0.6));
  const pct = (s) => `${(s / span) * 100}%`;
  const owned = tracks.some((t) => t.own);

  const presetMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: 'Sequence' },
        ...M.SEQS.map(([v, label, sub]) => ({
          v: 'seq:' + v,
          label,
          sub,
          on: motion.seq === v,
        })),
        { sep: true },
        { h: 'Timing' },
        ...M.EASES.map(([v, label, sub]) => ({
          v: 'ease:' + v,
          label,
          sub,
          on: motion.ease === v,
        })),
      ],
      (v) => {
        const [k, val] = v.split(':');
        onPreset({ [k]: val });
      },
    );
  const moreMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        {
          v: 'here',
          label: 'Start from here',
          sub: 'The layers as they are now become the start',
          icon: 'skip-back',
        },
        {
          v: 'reset',
          label: 'Reset timing',
          sub: 'Every bar back to the preset',
          icon: 'undo',
          disabled: !owned,
        },
      ],
      (v) => (v === 'here' ? onStartHere() : onResetTiming()),
    );
  const exportMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: `${size[0]} × ${size[1]} · ${M.FPS} fps · ${M.clockOf(length)}` },
        { v: 'download', label: 'Download MP4', icon: 'download' },
        {
          v: 'canvas',
          label: 'Add to the canvas',
          sub: 'Beside this image',
          icon: 'canvas',
        },
      ],
      (v) => onExport(v),
    );

  /* ---------- scrubbing the ruler ---------- */
  const timeAt = (e) => {
    const r = area.current.getBoundingClientRect();
    return clamp(((e.clientX - r.left) / r.width) * span, 0, length);
  };
  function scrubDown(e) {
    if (!has || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { kind: 'scrub' };
    onSeek(timeAt(e));
  }
  /* ---------- a layer's bar ---------- */
  function barDown(e, tr, how) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = area.current.getBoundingClientRect();
    drag.current = {
      kind: 'bar',
      id: tr.id,
      how,
      x0: e.clientX,
      s0: tr.start,
      d0: tr.dur,
      perS: r.width / span,
      moved: false,
    };
    setFrozen(span);
  }
  function pointerMove(e) {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'scrub') return onSeek(timeAt(e));
    const dt = (e.clientX - d.x0) / d.perS;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
    d.moved = true;
    const free = e.altKey;
    let start = d.s0,
      dur = d.d0;
    if (d.how === 'move') start = clamp(snap(d.s0 + dt, free), 0, span - d.d0);
    else if (d.how === 'end')
      dur = clamp(snap(d.d0 + dt, free), M.MIN_DUR, span - d.s0);
    else {
      start = clamp(snap(d.s0 + dt, free), 0, d.s0 + d.d0 - M.MIN_DUR);
      dur = d.s0 + d.d0 - start;
    }
    onRetime(d.id, start, dur, d);
    setTip({
      id: d.id,
      text:
        d.how === 'move'
          ? `${M.clockOf(start)} – ${M.clockOf(start + dur)}`
          : `${dur.toFixed(2)} s`,
    });
  }
  function pointerUp(e) {
    const d = drag.current;
    drag.current = null;
    setFrozen(null);
    setTip(null);
    if (!d) return;
    // At the very end of the ruler: the layers as they are.
    if (d.kind === 'scrub' && timeAt(e) >= length - 0.01) onSeek(null);
    // A click on a bar picks its layer.
    if (d.kind === 'bar' && !d.moved) onPick(d.id);
  }

  const ticks = [];
  const every = span > 24 ? 5 : span > 12 ? 2 : 1;
  for (let s = 0; s <= span + 1e-6; s += every / 2) ticks.push(s);

  const head = (
    <div className="lv-tl-bar">
      <button
        type="button"
        className="lv-tl-play"
        aria-label={playing ? 'Pause' : 'Play'}
        data-tip={
          has ? (playing ? 'Pause' : 'Play the video') : 'Move a layer first'
        }
        onClick={onPlay}
        disabled={!has}
      >
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <span className="lv-tl-time" aria-live="off">
        {M.clockOf(has ? at : 0)}
        <small> / {M.clockOf(length)}</small>
      </span>
      {has ? (
        <div className="lv-tl-scrub">
          <button
            type="button"
            className={'lv-tl-end' + (tm === 0 ? ' on' : '')}
            onClick={() => onSeek(0)}
            data-tip="Where each layer started"
          >
            Before
          </button>
          <span className="lv-tl-range">
            {/* Where each layer moves, faintly, under the slider. */}
            {tracks.map((t) => (
              <i
                key={t.id}
                style={{
                  left: `${(t.start / length) * 100}%`,
                  width: `${(t.dur / length) * 100}%`,
                }}
              />
            ))}
            <input
              type="range"
              aria-label="Time"
              min={0}
              max={length}
              step={0.01}
              value={at}
              style={{ '--v': `${(at / length) * 100}%` }}
              onChange={(e) => onSeek(+e.target.value)}
              onPointerUp={(e) =>
                +e.currentTarget.value >= length - 0.01 && onSeek(null)
              }
              onKeyUp={(e) =>
                +e.currentTarget.value >= length - 0.01 && onSeek(null)
              }
            />
          </span>
          <button
            type="button"
            className={'lv-tl-end' + (tm == null ? ' on' : '')}
            onClick={() => onSeek(null)}
            data-tip="Where each layer is now"
          >
            After
          </button>
        </div>
      ) : (
        <p className="lv-tl-empty">
          Move layers to animate them from where they started.
        </p>
      )}
      <button
        type="button"
        className="btn btn-sm btn-plain lv-tl-preset"
        aria-haspopup="menu"
        data-tip="How the layers go"
        onClick={presetMenu}
      >
        <span className="lv-tl-seq">{labelOf(M.SEQS, motion.seq)}</span>
        <span className="lv-tl-ease"> · {labelOf(M.EASES, motion.ease)}</span>
        <Icon name="chev-d" />
      </button>
      {exporting ? (
        <span className="lv-tl-exporting" role="status">
          <span
            className="lv-tl-prog"
            style={{ '--p': `${Math.round(exporting.pct * 100)}%` }}
          >
            Exporting {Math.round(exporting.pct * 100)}%
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Stop exporting"
            data-tip="Stop"
            onClick={onStopExport}
          >
            <Icon name="x" />
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="btn btn-sm lv-tl-export"
          aria-haspopup="menu"
          disabled={!has}
          data-tip={has ? 'Make an MP4 of it' : 'Move a layer first'}
          onClick={exportMenu}
        >
          <Icon name="film" />
          Export MP4
        </button>
      )}
      <button
        type="button"
        className="icon-btn lv-tl-open"
        aria-expanded={open}
        aria-label={open ? 'Fold the timeline' : 'Open the timeline'}
        data-tip={open ? 'Fold the timeline' : 'Each layer’s timing'}
        onClick={() => onOpen(!open)}
      >
        <Icon name={open ? 'chev-d' : 'chev-u'} />
      </button>
    </div>
  );

  return (
    <section className={'lv-tl' + (open ? ' open' : '')} aria-label="Timeline">
      {head}
      {open && (
        <div
          className="lv-tl-body"
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerUp}
        >
          <div className="lv-tl-names">
            <div className="lv-tl-set">
              <Secs
                label="Duration"
                tip="How long each layer takes"
                icon="clock"
                value={motion.dur}
                min={M.MIN_DUR}
                onChange={(dur) => onPreset({ dur })}
              />
              <Secs
                label="Delay"
                tip={
                  motion.seq === 'one'
                    ? 'Between one layer and the next'
                    : 'Only one by one'
                }
                icon="gap-h"
                value={motion.gap}
                min={0}
                disabled={motion.seq !== 'one'}
                onChange={(gap) => onPreset({ gap })}
              />
              <button
                type="button"
                className="icon-btn lv-tl-more"
                aria-haspopup="menu"
                aria-label="More"
                data-tip="More"
                onClick={moreMenu}
              >
                <Icon name="dots" />
              </button>
            </div>
            <ol>
              {rows.map((r) => (
                <li
                  key={r.id}
                  className={
                    (sel === r.id ? 'on ' : '') +
                    (by.has(r.id) ? '' : 'lv-still')
                  }
                  onClick={() => onPick(r.id)}
                >
                  <span className="lv-lx-thumb">{r.thumb}</span>
                  <span className="lv-ellipsis">{r.name}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="lv-tl-tracks">
            <div ref={area} className="lv-tl-area">
              <div className="lv-tl-ruler" onPointerDown={scrubDown}>
                {ticks.map((s) => (
                  <span
                    key={s}
                    className={
                      'lv-tl-tick' +
                      (Math.abs(s / every - Math.round(s / every)) < 1e-6
                        ? ' big'
                        : '')
                    }
                    style={{ left: pct(s) }}
                  >
                    {Math.abs(s / every - Math.round(s / every)) < 1e-6 && (
                      <small>{`${Math.round(s)}s`}</small>
                    )}
                  </span>
                ))}
                {has && (
                  <span
                    className="lv-tl-endmark"
                    style={{ left: pct(length) }}
                    data-tip="After"
                  />
                )}
              </div>
              <ol onPointerDown={scrubDown}>
                {rows.map((r) => {
                  const t = by.get(r.id);
                  return (
                    <li key={r.id} className={sel === r.id ? 'on' : ''}>
                      {t ? (
                        <span
                          className={
                            'lv-tl-span ' + t.kind + (t.own ? ' own' : '')
                          }
                          style={{ left: pct(t.start), width: pct(t.dur) }}
                          onPointerDown={(e) => barDown(e, t, 'move')}
                          data-tip={t.kind === 'in' ? 'Comes in' : 'Moves'}
                        >
                          <i
                            className="lv-tl-grip s"
                            onPointerDown={(e) => barDown(e, t, 'start')}
                          />
                          <i
                            className="lv-tl-grip e"
                            onPointerDown={(e) => barDown(e, t, 'end')}
                          />
                          {tip?.id === r.id && (
                            <em className="lv-tl-tip">{tip.text}</em>
                          )}
                        </span>
                      ) : (
                        <span className="lv-tl-none">Stays</span>
                      )}
                    </li>
                  );
                })}
              </ol>
              {has && (
                <i
                  className="lv-tl-head"
                  style={{ left: pct(at) }}
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Seconds to type in, with arrows to step by a tenth. */
function Secs({
  label,
  tip,
  icon,
  value,
  min,
  max = M.MAX_LEN,
  disabled,
  onChange,
}) {
  const [text, setText] = useState(null);
  const commit = () => {
    if (text == null) return;
    const n = parseFloat(text);
    setText(null);
    if (Number.isFinite(n))
      onChange(Math.round(clamp(n, min, max) * 100) / 100);
  };
  return (
    <label
      className={'lv-tl-secs' + (disabled ? ' off' : '')}
      data-tip={`${label}: ${tip}`}
    >
      <Icon name={icon} />
      <input
        type="text"
        inputMode="decimal"
        aria-label={`${label} in seconds`}
        disabled={disabled}
        value={text ?? String(value)}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.currentTarget.blur();
          else if (e.key === 'Escape') {
            setText(null);
            requestAnimationFrame(() => e.target.blur());
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setText(null);
            onChange(
              Math.round(
                clamp(value + (e.key === 'ArrowUp' ? 0.1 : -0.1), min, max) *
                  100,
              ) / 100,
            );
          }
        }}
      />
      <small>s</small>
    </label>
  );
}
