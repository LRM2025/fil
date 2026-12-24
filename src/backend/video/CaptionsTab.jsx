import { money } from '../../data/money.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import * as E from './edit.js';
import * as C from './captions.js';
import { missingSounds } from './CaptionsPanel.jsx';
import { audibleOf, mixInfo, spokenOf } from './mix.js';
import { LookGrid } from './CaptionLooks.jsx';
import {
  ServicePick,
  useCapQuote,
  usePickedService,
} from './CaptionServices.jsx';

/* The video editor's Captions tab (MediaPanel.jsx), beside Media and Text:
   with no captions, Make captions with its price on the button (the
   confirmation); once they're made, what's said as a script to edit the
   video by. A click on a word plays from it; selected words (a drag, or
   ⇧-click) are cut out of the video with Delete, every lane losing that
   time so what's shown stays with what's said; a double-click fixes a
   word's spelling. The word being said is lit as it plays. Undo puts a cut
   back. Its Style view picks the captions' look from previews. */

const span = (s) =>
  Math.round(s * 10) / 10 < 60
    ? `${Math.round(s * 10) / 10} s`
    : ((t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`)(
        Math.round(s),
      );

export default function CaptionsTab({
  edit,
  cues,
  ops,
  clock,
  playing,
  run,
  can,
  canMake,
  nameOf,
  lost,
  retry,
  store,
}) {
  const cap = C.capOf(edit);
  const track = C.trackFor(edit);
  const [view, setView] = useState('script');
  // Voices only: music and effects aren't captioned (mix.js spokenOf).
  const info = mixInfo(store, edit);
  const missing = cap?.file ? missingSounds(edit, info) : 0;
  const body =
    view === 'style' ? (
      <div className="dz-left-b ve-style-view">
        <LookGrid
          cap={cap}
          details
          w={104}
          onPick={(key) =>
            can && ops.capSet((c) => ({ ...C.withPreset(c, key), on: true }))
          }
        />
        <p className="ve-script-hint">
          Pick a look, then fine-tune it in the inspector: its font, colours,
          highlight, box, outline and place.
        </p>
      </div>
    ) : run ? (
      <Making run={run} />
    ) : !cap?.file ? (
      <Make edit={edit} ops={ops} can={canMake} info={info} />
    ) : !track ? (
      lost ? (
        <div className="ve-cap-lost">
          <p>The captions couldn’t be loaded.</p>
          <button type="button" className="btn btn-sm" onClick={retry}>
            Try again
          </button>
        </div>
      ) : (
        <p className="ve-none">Loading the captions…</p>
      )
    ) : (
      <>
        {canMake && (
          <Missing
            edit={edit}
            track={track}
            ops={ops}
            nameOf={nameOf}
            info={info}
          />
        )}
        <Script
          edit={edit}
          cues={cues}
          track={track}
          ops={ops}
          clock={clock}
          playing={playing}
          can={can}
          nameOf={nameOf}
        />
      </>
    );
  return (
    <div className="dz-left-in ve-script-wrap">
      <div className="ve-script-bar">
        <div className="seg ve-script-seg" role="tablist" aria-label="Captions">
          <button
            type="button"
            role="tab"
            aria-pressed={view === 'script'}
            aria-selected={view === 'script'}
            onClick={() => setView('script')}
          >
            Script
          </button>
          <button
            type="button"
            role="tab"
            aria-pressed={view === 'style'}
            aria-selected={view === 'style'}
            onClick={() => setView('style')}
          >
            Style
          </button>
        </div>
        <span className="sp" />
        {missing > 0 && canMake && !run && (
          <button
            type="button"
            className="btn btn-sm btn-plain"
            data-tip="Caption the sounds that have none yet"
            onClick={() => ops.openCaptions()}
          >
            <Icon name="plus" />
            {missing} new
          </button>
        )}
        {cap?.file && (
          <button
            type="button"
            className="icon-btn"
            aria-label={cap.on ? 'Hide captions' : 'Show captions'}
            data-tip={
              cap.on ? 'Hide them on the video' : 'Show them on the video'
            }
            onClick={() => ops.capSet((c) => ({ ...c, on: !c.on }))}
          >
            <Icon name={cap.on ? 'eye' : 'eye-off'} />
          </button>
        )}
        {cap && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Fine-tune the look"
            data-tip="Fine-tune the look, files and each caption"
            onClick={() => ops.select(['cap'])}
          >
            <Icon name="sliders" />
          </button>
        )}
      </div>
      {body}
    </div>
  );
}

// Being made: how long it's taken.
function Making({ run }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="ve-script-make">
      <span className="spin" />
      <b>Making captions</b>
      <p>
        Reading what’s said in each sound, word by word ·{' '}
        {span(Math.max(0, (now - run.at) / 1000))}
      </p>
    </div>
  );
}

// None yet: what they'll be made from, and the priced button.
function Make({ edit, ops, can, info }) {
  const sounds = spokenOf(edit, info);
  const [service, pick] = usePickedService();
  const key = sounds.map((s) => s.asset).join();
  // Priced again before the price runs out, and after a start it refused.
  const { quote, why, again } = useCapQuote(ops, 'all', {
    on: can && sounds.length > 0,
    service,
    fallback: pick,
    key,
  });
  // What's heard without a script: transcribed by the service picked
  // (kept while another's priced).
  const [heard, setHeard] = useState(0);
  useEffect(
    () => void (quote && setHeard(quote.sounds - quote.scripts)),
    [quote],
  );
  const make = async () =>
    (await ops.capStart('all', quote, service)) === false && again();
  return (
    <div className={'ve-script-make' + (can && heard > 0 ? ' picks' : '')}>
      <Icon name="captions" />
      <b>Captions</b>
      {sounds.length ? (
        <>
          <p>
            Made from what’s said in this video, timed to each word. Then edit
            the video by editing them: delete words and they’re cut out.
          </p>
          {quote && (
            <p className="ve-script-meta">
              {quote.sounds} {quote.sounds === 1 ? 'sound' : 'sounds'} ·{' '}
              {span(quote.seconds)}
              {quote.scripts
                ? ` · ${quote.scripts === quote.sounds ? 'all' : quote.scripts} matched to their script`
                : ''}
            </p>
          )}
          {can && heard > 0 && (
            <ServicePick
              value={service}
              onChange={pick}
              on={quote?.services}
              scripts={quote?.scripts}
            />
          )}
          {can ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!quote}
              onClick={make}
            >
              <Icon name="captions" />
              {quote
                ? `Make captions · ${money(quote.credits)}`
                : 'Make captions · pricing…'}
            </button>
          ) : (
            <p className="ve-script-meta">
              Captions need generation on for this account.
            </p>
          )}
          {why && <p className="ve-script-why">{why}</p>}
        </>
      ) : (
        <p>
          {audibleOf(edit, info).length
            ? 'What’s heard in this video is music or sound effects, and only voices are captioned. If someone speaks in one, pick it and set What it is to Voice in the inspector.'
            : 'Nothing in this video is heard yet. Add a voiceover, a sound or a video with sound, and what’s said becomes captions here.'}
        </p>
      )}
    </div>
  );
}

// Voices with no captions yet (added since they were made), named,
// captioned in one click, the price on the button its confirmation.
function Missing({ edit, track, ops, nameOf, info }) {
  const list = spokenOf(edit, info).filter((s) => !track.words?.[s.asset]);
  const [service, pick] = usePickedService();
  const key = list.map((s) => s.asset).join();
  const { quote, why, again } = useCapQuote(ops, 'new', {
    on: list.length > 0,
    service,
    fallback: pick,
    key,
  });
  // The server can know a video has no sound before it's measured here.
  if (!list.length || why === C.NOTHING_NEW) return null;
  const named = list.map((s) =>
    nameOf(edit.clips.find((c) => c.asset === s.asset) || s),
  );
  const go = async () =>
    (await ops.capStart('new', quote, service)) === false && again();
  return (
    <div className="ve-script-missing">
      <p>
        <b>
          {named.length <= 2
            ? named.join(' and ')
            : `${named[0]}, ${named[1]} and ${named.length - 2} more`}
        </b>{' '}
        {list.length === 1 ? 'has' : 'have'} no captions yet.
      </p>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        disabled={!quote}
        onClick={go}
      >
        <Icon name="captions" />
        {quote
          ? `Caption ${list.length === 1 ? 'it' : `all ${list.length}`} · ${money(quote.credits)}`
          : 'Pricing…'}
      </button>
      {why && <p className="ve-script-why">{why}</p>}
    </div>
  );
}

// The script: each sound's words, a caption a line, to read, select and cut.
function Script({ edit, cues, track, ops, clock, playing, can, nameOf }) {
  const words = useMemo(() => C.transcriptOf(cues, track), [cues, track]);
  const [sel, setSel] = useState(null); // { a, b }
  const [fixing, setFixing] = useState(null); // k
  const box = useRef(null);
  const lo = sel ? Math.min(sel.a, sel.b) : -1,
    hi = sel ? Math.max(sel.a, sel.b) : -1;
  const cut = sel ? C.cutSpanOf(words, lo, hi) : null;
  // Selections don't outlive the words they were of.
  useEffect(() => setSel(null), [words]);
  // The selection shows on the timeline as what a cut takes out.
  useEffect(() => {
    ops.setCutRange(cut);
    return () => ops.setCutRange(null);
  }, [cut?.[0], cut?.[1]]);

  // The word being said, lit (and in view while playing): an attribute of
  // its own, as React rewrites the class when the selection changes.
  useEffect(() => {
    let last = null,
      lastK = null;
    const show = () => {
      const t = clock.get();
      let k = -1;
      for (let lo2 = 0, hi2 = words.length - 1; lo2 <= hi2; ) {
        const m = (lo2 + hi2) >> 1;
        if (words[m].t0 <= t + 1e-3) {
          k = m;
          lo2 = m + 1;
        } else hi2 = m - 1;
      }
      // Between captions, nothing is being said.
      if (k >= 0 && t > words[k].t1 + 0.6) k = -1;
      // (Looked for once a word, not on every frame played.)
      if (k === lastK) return;
      lastK = k;
      const el = k >= 0 ? box.current?.querySelector(`[data-k="${k}"]`) : null;
      if (el === last) return;
      last?.removeAttribute('data-now');
      el?.setAttribute('data-now', '');
      last = el;
      if (el && playing) {
        const b = box.current;
        const top = el.offsetTop,
          bottom = top + el.offsetHeight;
        // Clear of the sound's name held at the top (36 px) too.
        if (
          top < b.scrollTop + 44 ||
          bottom > b.scrollTop + b.clientHeight - 24
        )
          b.scrollTop = top - b.clientHeight / 3;
      }
    };
    show();
    return clock.sub(show);
  }, [words, clock, playing]);

  const kOf = (el) => {
    const w = el?.closest?.('[data-k]');
    return w ? +w.dataset.k : null;
  };
  const down = (e) => {
    if (e.button !== 0 || fixing != null) return;
    const k = kOf(e.target);
    if (k == null) return;
    e.preventDefault();
    box.current.focus({ preventScroll: true });
    if (e.shiftKey && sel) return setSel({ a: sel.a, b: k });
    setSel({ a: k, b: k });
    let moved = false;
    const move = (ev) => {
      const j = kOf(document.elementFromPoint(ev.clientX, ev.clientY));
      if (j == null) return;
      if (j !== k) moved = true;
      setSel({ a: k, b: j });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      // A click plays from the word.
      if (!moved) ops.seek(words[k].t0 + 0.001);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const doCut = () => {
    if (!sel || !cut || !can) return;
    const text = words
      .slice(lo, hi + 1)
      .map((w) => w.text)
      .join(' ');
    ops.cutWords(cut, text);
    setSel(null);
  };
  const keys = (e) => {
    if (fixing != null) return;
    if ((e.key === 'Backspace' || e.key === 'Delete') && sel) {
      e.preventDefault();
      doCut();
    } else if (e.key === 'Escape' && sel) {
      e.preventDefault();
      setSel(null);
    } else if (
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
      e.shiftKey &&
      sel
    ) {
      // ⇧← ⇧→ grow or shrink the selection a word.
      e.preventDefault();
      e.stopPropagation();
      setSel({
        a: sel.a,
        b: Math.max(
          0,
          Math.min(words.length - 1, sel.b + (e.key === 'ArrowLeft' ? -1 : 1)),
        ),
      });
    }
  };

  // Each caption a line, under the name of the sound it's from (a sound cut
  // in pieces is still one).
  const groups = useMemo(() => {
    const out = [];
    let at = 0;
    for (const cue of cues) {
      const n = cue.words.length;
      if (out.at(-1)?.asset !== cue.asset)
        out.push({ asset: cue.asset, clip: cue.clip, at: cue.at, lines: [] });
      out.at(-1).lines.push({ cue, from: at, to: at + n });
      at += n;
    }
    return out;
  }, [cues]);
  const word = (w) =>
    fixing === w.k ? (
      <Fix
        key={w.k}
        w={w}
        done={(text) => {
          setFixing(null);
          if (text != null && text.trim() !== w.text)
            ops.capTrack((tr) => C.setWordText(tr, w.asset, w.i, text));
          box.current?.focus({ preventScroll: true });
        }}
      />
    ) : (
      <span
        key={w.k}
        data-k={w.k}
        className={'ve-w' + (w.k >= lo && w.k <= hi ? ' sel' : '')}
        onDoubleClick={() => can && setFixing(w.k)}
      >
        <span className="ve-wt">{w.text}</span>{' '}
      </span>
    );

  return (
    <>
      <div
        className="ve-script"
        ref={box}
        tabIndex={0}
        role="textbox"
        aria-label="What’s said"
        aria-readonly={!can}
        onPointerDown={down}
        onKeyDown={keys}
      >
        {groups.map((g) => {
          const c = E.clipOf(edit, g.clip);
          return (
            <section key={g.lines[0].cue.id} className="ve-script-sound">
              <header className="ve-script-head">
                <div>
                  <Icon name={c?.kind === 'video' ? 'film' : 'music'} />
                  <span className="lv-ellipsis">{nameOf(c || {})}</span>
                  <time>{E.timecode(g.at, edit.fps)}</time>
                </div>
              </header>
              {g.lines.map((l) => (
                <p key={l.cue.id}>{words.slice(l.from, l.to).map(word)}</p>
              ))}
            </section>
          );
        })}
        {!cues.length && (
          <p className="ve-none">
            No captions show: their sounds are muted or out of the video.
          </p>
        )}
      </div>
      <div className="ve-script-foot">
        {sel && cut ? (
          <>
            <span>
              {hi - lo + 1} {hi === lo ? 'word' : 'words'} ·{' '}
              {span(cut[1] - cut[0])}
            </span>
            <span className="sp" />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSel(null)}
            >
              Keep
            </button>
            {can && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                data-tip="Cut from the video (⌫)"
                onClick={doCut}
              >
                <Icon name="scissors" />
                Cut
              </button>
            )}
          </>
        ) : (
          <>
            <span>
              {cues.length} captions ·{' '}
              {span(cues.length ? cues.at(-1).end - cues[0].at : 0)}
            </span>
            <span className="sp" />
            <span
              className="ve-script-how"
              tabIndex={0}
              data-tip="Click a word to play · Select and ⌫ to cut · Double-click to fix"
            >
              <Icon name="info" />
            </span>
          </>
        )}
      </div>
    </>
  );
}

// A word being fixed: kept on Enter or leaving it, let go with Esc.
function Fix({ w, done: finish }) {
  const [text, setText] = useState(w.text);
  const ref = useRef(null);
  // Once: Enter, then the blur as it goes, would be twice.
  const over = useRef(false);
  const done = (v) => {
    if (over.current) return;
    over.current = true;
    finish(v);
  };
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      className="ve-w-fix"
      value={text}
      size={Math.max(2, text.length)}
      aria-label="Fix this word"
      onChange={(e) => setText(e.target.value.slice(0, 60))}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={() => done(text)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          done(text);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          done(null);
        }
      }}
    />
  );
}
