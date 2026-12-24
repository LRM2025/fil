import { money } from '../data/money.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './ui.jsx';
import { CLIPS_COUNTS, CLIPS_LENGTHS, CLIPS_STEP } from './videoClips.js';
import { stamp } from './videoRead.js';
import { playerFor } from './clipsPlayer.js';
import { CAP_PRESETS } from './video/captions.js';
import './clipsNode.css';

/* A Clips node (src/backend/videoClips.js, server/videoClips.js): the
   shorts found in a read video. While it looks, what it's doing; then its
   clips as 9:16 tiles, best first, each playing as its short will look
   (clipsPlayer.js) with Keep (a video edit of it, video/clipsEdit.js) and a
   full view to go through them with ← → and K; Export all makes an MP4 of
   each one kept. Asked for from the video's reading (VideoReading.jsx). */

const stop = (e) => e.stopPropagation();
const busy = (r) => r && (r.status === 'queued' || r.status === 'finding');
// A run that's said nothing for this long has stopped (,
// and the studio lets it start afresh: videoClipsRequest), so it shows so.
const QUIET_MS = 20 * 60e3;
const runOf = (c) =>
  busy(c.run) && Date.now() - Date.parse(c.run.at || 0) > QUIET_MS
    ? { ...c.run, status: 'failed', err: 'It stopped before it finished.' }
    : c.run;

/** What finding clips in video node `video` asks and costs, with its
    button (the confirmation): into Clips node `item` when there is one. */
export function ClipsAsk({ video, item, act, onClose, opts: was }) {
  const [count, setCount] = useState(was?.count || 10);
  const [length, setLength] = useState(was?.length || 'auto');
  const [focus, setFocus] = useState(was?.focus || '');
  const [q, setQ] = useState(null);
  const [err, setErr] = useState('');
  const [going, setGoing] = useState(false);
  useEffect(() => {
    let on = true;
    setQ(null);
    setErr('');
    act('clipsQuote', video, { count, length }).then(
      (x) => on && setQ(x),
      (e) => on && setErr(e.message || 'It couldn’t be priced.'),
    );
    return () => {
      on = false;
    };
  }, [video, count, length, act]);
  const go = async () => {
    setGoing(true);
    setErr('');
    try {
      await act('clipsStart', video, {
        count,
        length,
        focus,
        quote: q?.token,
        item,
      });
      onClose();
    } catch (e) {
      setErr(e.message || 'It couldn’t start.');
      setGoing(false);
    }
  };
  return (
    <div className="vr-ask cl-ask" onPointerDown={stop}>
      <b>Find clips</b>
      <p>
        The moments that stand alone, cut to the word, judged head to head and
        framed 9:16 with captions.
      </p>
      <span className="cl-row">
        <span className="cl-label">Clips</span>
        <span className="cl-seg">
          {CLIPS_COUNTS.map((k) => (
            <button
              key={k}
              type="button"
              className={k === count ? 'on' : ''}
              onClick={(e) => (stop(e), setCount(k))}
            >
              {k}
            </button>
          ))}
        </span>
      </span>
      <span className="cl-row">
        <span className="cl-label">Length</span>
        <span className="cl-seg">
          {Object.entries(CLIPS_LENGTHS).map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={k === length ? 'on' : ''}
              onClick={(e) => (stop(e), setLength(k))}
            >
              {l.label}
            </button>
          ))}
        </span>
      </span>
      <input
        className="cl-focus"
        value={focus}
        maxLength={200}
        placeholder="What to look for (optional)"
        onChange={(e) => setFocus(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && q && !going) go();
        }}
      />
      {err ? <p className="vr-bad">{err}</p> : null}
      <span className="vr-acts">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!q || going}
          onClick={(e) => (stop(e), go())}
        >
          <Icon name="scissors" />
          {!q ? 'Pricing…' : `Find clips · ${money(q.credits)}`}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={(e) => (stop(e), onClose())}
        >
          Not now
        </button>
      </span>
      {q ? (
        <small className="vr-note">
          {stamp(q.seconds)} of video · charged at cost, at most{' '}
          {money(q.credits)}
        </small>
      ) : null}
    </div>
  );
}

/** On a Clips node's header: how many it found, or that it's looking. */
export function ClipsTag({ n }) {
  const r = runOf(n.c);
  if (busy(r)) return <span className="cl-tag is-busy">Finding</span>;
  if (r?.status === 'done')
    return (
      <span className="cl-tag">{r.n === 1 ? '1 clip' : `${r.n} clips`}</span>
    );
  return null;
}

/** How long it's been looking, as m:ss, ticking. */
function Since({ at }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="vr-time">
      {stamp((Date.now() - Date.parse(at || Date.now())) / 1000)}
    </span>
  );
}

// Clips files read, by node and run.
const files = new Map();
function useClips(n, act) {
  const r = n.c.run;
  const key = r?.status === 'done' ? `${n.id}:${r.at}` : null;
  const [got, setGot] = useState(() => (key && files.get(key)?.value) || null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!key) return;
    let on = true;
    if (!files.has(key)) {
      const p = act('clipsLoad', n.id).then((x) => (p.value = x.clips));
      p.catch(() => files.delete(key));
      files.set(key, p);
    }
    files.get(key).then(
      (x) => on && setGot(x),
      (e) => on && setErr(e.message || 'These clips couldn’t be read.'),
    );
    return () => {
      on = false;
    };
  }, [key, n.id, act]);
  return [key ? got : null, err];
}

/** A clip's tile: its short playing (or its first moment), its rank, how
    long it runs, its title and why, and Keep. */
function Tile({
  clip,
  src,
  playing,
  onPlay,
  onFull,
  kept,
  keeping,
  keep,
  editable,
  act,
  n,
}) {
  const ref = useRef(null);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!src || playing) return;
    const c = ref.current;
    if (c) src.still(clip, c);
  }, [src, clip, playing]);
  return (
    <div className={'cl-tile' + (playing ? ' is-on' : '')}>
      <div
        className="cl-pic"
        onPointerDown={stop}
        onClick={(e) => (stop(e), onPlay(clip, ref.current, setT))}
      >
        <canvas ref={ref} width={270} height={480} />
        <span className="cl-rank">#{clip.rank}</span>
        <span className="cl-len">
          {playing ? `${stamp(t)} / ${stamp(clip.secs)}` : stamp(clip.secs)}
        </span>
        {!playing && (
          <span className="cl-play" aria-hidden="true">
            <Icon name="play" />
          </span>
        )}
        <button
          type="button"
          className="cl-expand"
          aria-label="Full view"
          onPointerDown={stop}
          onClick={(e) => (stop(e), onFull(clip))}
        >
          <Icon name="expand" />
        </button>
      </div>
      <b className="cl-title">{clip.title}</b>
      <small className="cl-why">{clip.why}</small>
      {editable &&
        (kept ? (
          <span className="cl-kept">
            <Icon name="check" />
            Kept
            <button
              type="button"
              className="cl-link"
              onPointerDown={stop}
              onClick={(e) => (stop(e), act('clipsOpen', n.id, clip.id))}
            >
              Open
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="btn btn-sm cl-keep"
            disabled={keeping}
            onPointerDown={stop}
            onClick={(e) => (stop(e), keep(clip))}
          >
            <Icon name="plus" />
            {keeping ? 'Keeping…' : 'Keep'}
          </button>
        ))}
    </div>
  );
}

/** One clip at a time, large: its short with sound, everything Clips
    found about it, Keep, and ← → through the rest. */
function Full({
  list,
  at,
  setAt,
  src,
  n,
  editable,
  act,
  keep,
  keeping,
  onClose,
}) {
  const ref = useRef(null);
  const [t, setT] = useState(0);
  const [on, setOn] = useState(true);
  const clip = list[at];
  const kept = n.c.kept?.[clip.id];
  useEffect(() => {
    if (!src || !ref.current) return;
    setT(0);
    if (on)
      src.play(clip, ref.current, { onTime: setT, onEnd: () => setOn(false) });
    else src.still(clip, ref.current);
    return () => src.stop({ quiet: true });
  }, [src, clip, on]);
  useEffect(() => {
    const key = (e) => {
      if (e.target?.closest?.('input, textarea, [contenteditable]')) return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && at < list.length - 1)
        (setAt(at + 1), setOn(true));
      else if (e.key === 'ArrowLeft' && at > 0) (setAt(at - 1), setOn(true));
      else if (e.key === ' ') setOn((x) => !x);
      else if ((e.key === 'k' || e.key === 'K') && editable && !kept)
        keep(clip);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [at, list.length, setAt, onClose, editable, kept, keep, clip]);
  const guard = {
    onPointerDown: stop,
    onMouseDown: stop,
    onClick: stop,
    onDoubleClick: stop,
    onWheel: stop,
    onContextMenu: stop,
  };
  return createPortal(
    <div
      className="cl-full"
      {...guard}
      onClick={(e) => (stop(e), e.target === e.currentTarget && onClose())}
    >
      <div className="cl-full-box" role="dialog" aria-label={clip.title}>
        <div className="cl-full-pic" onClick={() => setOn((x) => !x)}>
          <canvas ref={ref} width={540} height={960} />
          {!on && (
            <span className="cl-play" aria-hidden="true">
              <Icon name="play" />
            </span>
          )}
        </div>
        <div className="cl-full-side">
          <span className="vr-tags">
            <span>#{clip.rank}</span>
            <span>
              {stamp(on ? t : 0)} / {stamp(clip.secs)}
            </span>
            {clip.record?.[1] ? (
              <span>
                Won {clip.record[0]} of {clip.record[1]}
              </span>
            ) : null}
          </span>
          <b className="cl-full-title">{clip.title}</b>
          {clip.hookText ? <p className="cl-hook">“{clip.hookText}”</p> : null}
          <p>{clip.why}</p>
          {clip.judge?.length ? (
            <>
              <span className="vr-sec">Why it won</span>
              <ul className="cl-notes">
                {clip.judge.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </>
          ) : null}
          {clip.scores ? (
            <>
              <span className="vr-sec">Scores</span>
              <span className="cl-scores">
                {['hook', 'standalone', 'payoff', 'value'].map((k) => (
                  <span key={k}>
                    {k === 'standalone'
                      ? 'Stands alone'
                      : k[0].toUpperCase() + k.slice(1)}{' '}
                    <b>{Math.round(clip.scores[k] ?? 0)}</b>
                  </span>
                ))}
              </span>
            </>
          ) : null}
          <span className="vr-acts cl-full-acts">
            {editable &&
              (kept ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => act('clipsOpen', n.id, clip.id)}
                >
                  <Icon name="check" />
                  Kept · Open
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={keeping.has(clip.id)}
                  onClick={() => keep(clip)}
                >
                  <Icon name="plus" />
                  {keeping.has(clip.id) ? 'Keeping…' : 'Keep'} <kbd>K</kbd>
                </button>
              ))}
            <span className="cl-steps">
              <button
                type="button"
                className="icon-btn"
                aria-label="Previous"
                disabled={at === 0}
                onClick={() => (setAt(at - 1), setOn(true))}
              >
                <Icon name="chev-l" />
              </button>
              <span className="vr-note">
                {at + 1} of {list.length}
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Next"
                disabled={at === list.length - 1}
                onClick={() => (setAt(at + 1), setOn(true))}
              >
                <Icon name="chev-r" />
              </button>
            </span>
          </span>
        </div>
        <button
          type="button"
          className="icon-btn cl-close"
          aria-label="Close"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </div>
    </div>,
    document.body,
  );
}

// The looks a Clips node's captions come in (captions.js CAP_PRESETS):
// Bold social, then the cinematic ones.
const CLIP_LOOKS = [
  'bold',
  'letterbox',
  'trailer',
  'glow',
  'noir',
  'editorial',
];

/** A Clips node's body. */
export function ClipsBody({ n, editable, act }) {
  const r = runOf(n.c);
  const [file, err] = useClips(n, act);
  const [again, setAgain] = useState(false);
  const [playing, setPlaying] = useState(null);
  const [full, setFull] = useState(null);
  // Clips being kept (Keep frames each from its whole length first).
  const [keeping, setKeeping] = useState(() => new Set());
  const source = act('clipsSource', n.id);
  const src = source?.url ? playerFor(source.url, source.asset) : null;
  const keep = (clip) => {
    if (keeping.has(clip.id)) return;
    setKeeping((s) => new Set(s).add(clip.id));
    Promise.resolve(act('clipsKeep', n.id, clip, src?.size()))
      .catch(() => {})
      .finally(() =>
        setKeeping((s) => {
          const t = new Set(s);
          t.delete(clip.id);
          return t;
        }),
      );
  };
  useEffect(() => () => src?.stop({ quiet: true }), [src]);
  // Its clips with their captions' look, played and kept in it.
  const look = CLIP_LOOKS.includes(n.c.look) ? n.c.look : 'bold';
  const list = useMemo(
    () =>
      (file?.clips || []).map((c) => (look === 'bold' ? c : { ...c, look })),
    [file, look],
  );
  if (again && editable)
    return (
      <ClipsAsk
        video={n.c.video}
        item={n.id}
        act={act}
        opts={n.c.opts}
        onClose={() => setAgain(false)}
      />
    );
  if (!r || busy(r)) {
    const step = CLIPS_STEP[r?.step] || CLIPS_STEP.queued;
    const of = r?.of
      ? r.step === 'judge'
        ? ` · round ${Math.min(r.done + 1, r.of)} of ${r.of}`
        : ` · ${r.done || 0} of ${r.of}`
      : '';
    return (
      <div className="cl-going">
        <div className="vr-going">
          <span className="vr-dot" aria-hidden="true" />
          <span>
            {step}
            {of}
          </span>
          <Since at={r?.started || r?.at} />
        </div>
        <div className="cl-grid" aria-hidden="true">
          {Array.from({ length: Math.min(6, n.c.opts?.count || 6) }, (_, i) => (
            <div key={i} className="cl-tile">
              <div className="cl-pic lv-thumb-wait" />
              <i className="lv-sk" style={{ width: '80%' }} />
              <i className="lv-sk" style={{ width: '55%' }} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (r.status === 'failed')
    return (
      <div className="vr-going is-bad cl-failed">
        <Icon name="warn" />
        <span className="vr-bad">{r.err || 'Clips couldn’t be found.'}</span>
        {editable && n.c.video ? (
          <button
            type="button"
            className="btn btn-sm"
            onPointerDown={stop}
            onClick={(e) => (stop(e), setAgain(true))}
          >
            Try again
          </button>
        ) : null}
      </div>
    );
  if (err) return <p className="vr-bad cl-err">{err}</p>;
  if (!file)
    return (
      <div className="cl-grid" aria-hidden="true">
        {Array.from({ length: Math.min(6, r.n || 6) }, (_, i) => (
          <div key={i} className="cl-tile">
            <div className="cl-pic lv-thumb-wait" />
            <i className="lv-sk" style={{ width: '80%' }} />
          </div>
        ))}
      </div>
    );
  const kept = n.c.kept || {};
  const keptN = list.filter((c) => kept[c.id]).length;
  const play = (clip, canvas, onTime) => {
    if (!src) return;
    if (playing === clip.id) {
      src.stop();
      return;
    }
    setPlaying(clip.id);
    src.play(clip, canvas, {
      onTime,
      onEnd: () => setPlaying((p) => (p === clip.id ? null : p)),
    });
  };
  return (
    <div className="cl-body">
      <div className="cl-head">
        <span className="vr-note">
          {list.length} {list.length === 1 ? 'clip' : 'clips'}, best first
          {source?.name ? ` · from ${source.name}` : ''}
        </span>
        {editable && list.length ? (
          <label className="cl-look" onPointerDown={stop}>
            <span className="cl-label">Captions</span>
            <select
              className="input cl-look-pick"
              aria-label="Captions"
              value={look}
              onChange={(e) => (
                src?.stop(),
                act('clipsLook', n.id, e.target.value)
              )}
            >
              {CLIP_LOOKS.map((k) => (
                <option key={k} value={k}>
                  {CAP_PRESETS[k].label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {editable && list.length ? (
          <button
            type="button"
            className="btn btn-sm"
            onPointerDown={stop}
            onClick={(e) => (
              stop(e),
              act('clipsExport', n.id, list, src?.size())
            )}
          >
            <Icon name="download" />
            {keptN ? `Export ${keptN} kept` : 'Export all'}
          </button>
        ) : null}
      </div>
      {!source ? (
        <p className="vr-note">
          The video these came from isn’t on the canvas any more, so they can’t
          play.
        </p>
      ) : null}
      <div className="cl-grid">
        {list.map((clip) => (
          <Tile
            key={clip.id}
            clip={clip}
            src={src}
            n={n}
            playing={playing === clip.id}
            onPlay={play}
            onFull={(c) => (src?.stop(), setFull(list.indexOf(c)))}
            kept={!!kept[clip.id]}
            keeping={keeping.has(clip.id)}
            keep={keep}
            editable={editable}
            act={act}
          />
        ))}
      </div>
      {full != null && list[full] ? (
        <Full
          list={list}
          at={full}
          setAt={setFull}
          src={src}
          n={n}
          editable={editable}
          act={act}
          keep={keep}
          keeping={keeping}
          onClose={() => setFull(null)}
        />
      ) : null}
    </div>
  );
}

/** A Clips node in the inspector: what it was asked for and found. */
export function ClipsFacts({ n }) {
  const r = runOf(n.c) || {};
  const o = n.c.opts || {};
  const kept = Object.keys(n.c.kept || {}).length;
  return (
    <dl className="kv">
      <dt>Asked for</dt>
      <dd>
        {o.count || 10} clips · {CLIPS_LENGTHS[o.length]?.label || 'Auto'}
        {o.focus ? ` · ${o.focus}` : ''}
      </dd>
      <dt>Status</dt>
      <dd>
        {busy(r)
          ? CLIPS_STEP[r.step] || CLIPS_STEP.queued
          : r.status === 'done'
            ? `${r.n} found`
            : r.status === 'failed'
              ? 'Stopped'
              : 'Starting'}
      </dd>
      {kept ? (
        <>
          <dt>Kept</dt>
          <dd>{kept === 1 ? '1 video edit' : `${kept} video edits`}</dd>
        </>
      ) : null}
    </dl>
  );
}
