import { money } from '../../data/money.js';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { Seg } from '../design/designFields.jsx';
import * as E from './edit.js';
import * as C from './captions.js';
import * as T from './tighten.js';
import { useLive } from './CaptionsPanel.jsx';
import { useCapQuote, usePickedService } from './CaptionServices.jsx';

/* The video editor's Tighten (tighten.js): Remove pauses and Remove filler
   words, each a list of the cuts it would make, checked before they're
   made: how many, how much shorter, each one ticked (untick to keep it),
   shown on the timeline, a click away from being heard. Remove makes them
   all as one step. Pauses are measured from the sound of every voice in
   the edit (MediaStore.quietOf, as its waveforms are read); filler words
   are found in its words, transcribed first, with the price on the
   button, when there are none. The editor (VideoEditor.jsx) gives `ops`:
   tighten(cuts, what), setCutBands(list), hear(t), capQuote, capStart. */

const PAUSE_KEY = 'fil.ve.pauses';
const OVERS = [0.5, 0.8, 1, 1.5, 2];
const KEEPS = [0, 0.2, 0.3, 0.5];
const KIND_LABEL = {
  filler: 'um, uh',
  phrase: 'like, you know',
  stutter: 'stutters',
  repeat: 'said twice',
};
const r1 = (n) => Math.round(n * 10) / 10;
const secs = (n) => `${r1(n).toFixed(1)} s`;
// Each cut by where it is, so a tick holds while the list is made again.
const keyOf = (c) => `${c.kind}@${c.at}`;
function loadPause() {
  try {
    const v = JSON.parse(localStorage.getItem(PAUSE_KEY) || 'null');
    if (OVERS.includes(v?.over) && KEEPS.includes(v?.keep) && v.keep < v.over)
      return v;
  } catch {
    // As Fil has them.
  }
  return { ...T.PAUSE };
}

/** The bar's Tighten button and its panel. `capRun`: captions being made
    (the words filler words are found in). */
export function TightenButton({ edit, store, ops, host, capRun, ask }) {
  const { openPanel } = useUI();
  // The panel reads these as they are now (it's drawn once, when it opens).
  const live = useLive({ edit, capRun });
  const open = (el, want) =>
    openPanel(
      el,
      (close) => (
        <TightenPop
          live={live}
          store={store}
          ops={ops}
          host={host}
          want={want}
          close={close}
        />
      ),
      { label: 'Tighten', className: 've-export-panel ve-tight-panel' },
    );
  // Asked to open (the Edit menu, ⌘K, the chat, the agent).
  useEffect(() => {
    if (!ask?.n) return;
    const el = document.querySelector('.ve .ve-tight-btn');
    if (el) open(el, ask);
  }, [ask?.n]);
  return (
    <button
      type="button"
      className="btn btn-sm btn-plain ve-tight-btn"
      data-tip="Remove pauses and filler words"
      onClick={(e) => open(e.currentTarget, null)}
    >
      <Icon name="scissors" />
      <span className="ve-btn-label">Tighten</span>
    </button>
  );
}

/** Tighten's panel: Pauses or Filler words, the cuts listed. `want`: what
    it was opened for ({ op: 'pauses' | 'fillers', longer_than, keep, … },
    as ops.js's commands say). */
function TightenPop({ live, store, ops, host, want, close }) {
  const { edit, capRun } = useSyncExternalStore(live.sub, live.get);
  const [tab, setTab] = useState(want?.op === 'fillers' ? 'fillers' : 'pauses');
  const [pause, setPause] = useState(() => {
    const p = loadPause();
    const over = Number(want?.longer_than),
      keep = Number(want?.keep);
    return {
      over: Number.isFinite(over)
        ? T.PAUSE_RANGE.over[0] <= over && over <= T.PAUSE_RANGE.over[1]
          ? over
          : p.over
        : p.over,
      keep:
        Number.isFinite(keep) && keep >= 0 && keep <= T.PAUSE_RANGE.keep[1]
          ? keep
          : p.keep,
    };
  });
  const setOne = (patch) =>
    setPause((p) => {
      const next = { ...p, ...patch };
      if (next.keep >= next.over)
        next.keep = KEEPS.filter((k) => k < next.over).at(-1) ?? 0;
      try {
        localStorage.setItem(PAUSE_KEY, JSON.stringify(next));
      } catch {
        // Kept for now anyway.
      }
      return next;
    });
  // Music and sound effects made in Fil aren't anyone speaking.
  const skip = (asset) => T.notSpeech(host.asset?.(asset)?.model);
  const voices = useMemo(() => T.voiceClips(edit, skip), [edit]);
  const assets = [...new Set(voices.map((c) => c.asset))];
  // Where each voice is quiet, measured as its waveform is read.
  const [, setGot] = useState(0);
  useEffect(() => {
    let gone = false;
    for (const a of assets)
      if (store.quietNow(a) === undefined)
        store.quietOf(a).then(() => !gone && setGot((n) => n + 1));
    return () => (gone = true);
  }, [assets.join()]);
  const quiet = {};
  const reading = [];
  for (const a of assets) {
    const q = store.quietNow(a);
    if (q === undefined) reading.push(a);
    else quiet[a] = q;
  }
  const failed = assets.filter(
    (a) =>
      quiet[a] === undefined &&
      (store.status(a)?.state === 'failed' || store.unread.has(a)),
  );
  const track = C.trackFor(edit);
  const plan = useMemo(() => {
    if (tab === 'pauses')
      return reading.length
        ? null
        : T.pausesIn(edit, quiet, { ...pause, skip });
    return T.fillersIn(edit, track, quiet, { skip });
  }, [
    tab,
    edit,
    track,
    pause.over,
    pause.keep,
    Object.keys(quiet).join(),
    reading.length,
  ]);
  // Unticked (or, for long pauses, ticked) by hand.
  const [hand, setHand] = useState(() => new Map());
  const isOn = (c) => (hand.has(keyOf(c)) ? hand.get(keyOf(c)) : !c.long);
  const cuts = plan?.cuts || [];
  const chosen = cuts.filter(isOn);
  const saved = T.savedBy(chosen);
  // On the timeline while it's open.
  useEffect(() => {
    ops.setCutBands(chosen.map((c) => [c.at, c.end]));
  }, [chosen.map(keyOf).join()]);
  useEffect(() => () => ops.setCutBands(null), []);
  const flip = (c) => setHand((m) => new Map(m).set(keyOf(c), !isOn(c)));
  const kinds =
    tab === 'fillers'
      ? T.FILLER_KINDS.filter((k) => cuts.some((c) => c.kind === k))
      : [];
  const flipKind = (k) => {
    const all = cuts.filter((c) => c.kind === k);
    const on = !all.every(isOn);
    setHand((m) => {
      const next = new Map(m);
      for (const c of all) next.set(keyOf(c), on);
      return next;
    });
  };
  // Who says it: their clip's name, else its lane's.
  const nameOf = (c) => {
    const lane = E.trackOf(edit, c.lane);
    return (
      E.clipOf(edit, c.clip)?.name ||
      (lane ? E.laneName(edit, lane) : 'Someone')
    );
  };
  const several =
    new Set(voices.filter((c) => quiet[c.asset] !== null).map((c) => c.track))
      .size > 1;

  const go = () => {
    if (!chosen.length) return;
    close();
    ops.tighten(chosen, tab === 'pauses' ? 'pause' : 'filler word', saved);
  };
  const what =
    tab === 'pauses'
      ? chosen.length === 1
        ? 'pause'
        : 'pauses'
      : chosen.length === 1
        ? 'filler word'
        : 'filler words';
  const list = (
    <ul className="ve-tight-list" role="list">
      {cuts.map((c) => (
        <li key={keyOf(c)} className={isOn(c) ? 'on' : ''}>
          <button
            type="button"
            role="checkbox"
            aria-checked={isOn(c)}
            className="ve-tight-tick"
            aria-label={isOn(c) ? 'Keep this one' : 'Cut this one'}
            onClick={() => flip(c)}
          >
            <span className="fz-box">{isOn(c) && <Icon name="check" />}</span>
          </button>
          <button
            type="button"
            className="ve-tight-row"
            data-tip="Play from just before it"
            onClick={() => ops.hear(Math.max(0, c.at - 1))}
          >
            <span className="ve-tight-at">{T.stampOf(c.at)}</span>
            {c.kind === 'pause' ? (
              <span className="ve-tight-what">
                {secs(c.len)} pause
                <span className="ve-tight-dim">
                  {' '}
                  → {secs(c.len - (c.end - c.at))}
                </span>
                {c.long && (
                  <span className="ve-tight-dim"> · video playing</span>
                )}
              </span>
            ) : (
              <span className="ve-tight-what">
                {several && <span className="ve-tight-who">{nameOf(c)}</span>}
                {c.before && <span className="ve-tight-dim">…{c.before} </span>}
                <s>{c.text}</s>
                {c.after && <span className="ve-tight-dim"> {c.after}…</span>}
              </span>
            )}
            <span className="ve-tight-cut">−{secs(c.end - c.at)}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="ve-export-b ve-tight-b">
      <b className="ve-export-h">Tighten</b>
      <Seg
        label="What to remove"
        col="1 / -1"
        value={tab}
        onChange={setTab}
        options={[
          { v: 'pauses', label: 'Pauses' },
          { v: 'fillers', label: 'Filler words' },
        ]}
      />
      {!voices.length ? (
        <p className="ve-export-note">
          Nothing in this video is heard saying anything yet. Add a recording, a
          voiceover or a video with sound.
        </p>
      ) : tab === 'pauses' ? (
        <>
          <div className="ve-tight-set">
            <span>Longer than</span>
            <Seg
              label="Pauses longer than"
              col="2"
              value={pause.over}
              onChange={(v) => setOne({ over: v })}
              options={OVERS.map((v) => ({ v, label: `${v} s` }))}
            />
            <span>Shorten to</span>
            <Seg
              label="Shortened to"
              col="2"
              value={pause.keep}
              onChange={(v) => setOne({ keep: v })}
              options={KEEPS.filter((v) => v < pause.over).map((v) => ({
                v,
                label: `${v} s`,
              }))}
            />
          </div>
          {failed.length ? (
            <p className="ve-export-note ve-cap-why">
              The sound of{' '}
              {failed.length === 1 ? 'one file' : `${failed.length} files`}{' '}
              couldn’t be read, so its pauses can’t be measured. Try again once
              it’s loaded.
            </p>
          ) : reading.length ? (
            <p className="ve-export-note ve-tight-wait" role="status">
              <span className="spin" />
              Measuring the sound
              {assets.length > 1
                ? ` · ${assets.length - reading.length} of ${assets.length}`
                : ''}
              …
            </p>
          ) : (
            <>
              <p className="ve-export-note">
                {several
                  ? 'Cut only where every voice is quiet, from the sound itself.'
                  : 'Measured from the sound itself, padding kept around the words.'}
              </p>
              {cuts.length ? (
                list
              ) : (
                <p className="ve-export-note">
                  No pauses longer than {pause.over} s.
                </p>
              )}
            </>
          )}
        </>
      ) : (
        <Fillers
          plan={plan}
          edit={edit}
          ops={ops}
          host={host}
          capRun={capRun}
          kinds={kinds}
          cuts={cuts}
          isOn={isOn}
          flipKind={flipKind}
          several={several}
          list={list}
        />
      )}
      {cuts.length > 0 && (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!chosen.length}
          onClick={go}
        >
          <Icon name="scissors" />
          {chosen.length
            ? `Remove ${chosen.length} ${what} · ${secs(saved)} shorter`
            : `Nothing ticked`}
        </button>
      )}
      {cuts.length > 0 && (
        <p className="ve-export-note">
          Cut from every lane at once, so picture and sound stay together. ⌘Z
          puts it all back.
        </p>
      )}
    </div>
  );
}

// Filler words: transcribed first (priced) when there are no words yet,
// else their kinds and the list.
function Fillers({
  plan,
  edit,
  ops,
  host,
  capRun,
  kinds,
  cuts,
  isOn,
  flipKind,
  several,
  list,
}) {
  const missing = plan?.missing || [];
  const can = !!host.captions?.can;
  const has = !!C.capOf(edit)?.file;
  const only = has ? 'new' : 'all';
  const [service] = usePickedService();
  const { quote, why } = useCapQuote(ops, only, {
    on: can && missing.length > 0 && !capRun,
    service,
    key: missing.join(),
  });
  if (capRun) return <Transcribing at={capRun.at} />;
  if (missing.length)
    return (
      <>
        <p className="ve-export-note ve-cap-lead">
          Filler words are found in what’s said, so{' '}
          {missing.length === 1 && plan.voices === 1
            ? 'it’s'
            : 'what’s said is'}{' '}
          transcribed first, word by word.
          {C.capOf(edit)?.on && has
            ? ''
            : ' The words don’t show on the video unless you turn captions on.'}
        </p>
        {can ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!quote}
            onClick={() =>
              quote && ops.capStart(only, quote, service, { hide: true })
            }
          >
            <Icon name="captions" />
            {quote
              ? `Transcribe · ${money(quote.credits)}`
              : 'Transcribe · pricing…'}
          </button>
        ) : (
          <p className="ve-export-note">
            {why || 'Transcribing needs generation on for this account.'}
          </p>
        )}
        {why && can && <p className="ve-export-note ve-cap-why">{why}</p>}
      </>
    );
  return (
    <>
      {kinds.length > 1 && (
        <div className="ve-tight-kinds" role="group" aria-label="Kinds">
          {kinds.map((k) => {
            const all = cuts.filter((c) => c.kind === k);
            const on = all.some(isOn);
            return (
              <button
                key={k}
                type="button"
                className={on ? 'on' : ''}
                aria-pressed={on}
                onClick={() => flipKind(k)}
              >
                {KIND_LABEL[k]}{' '}
                <span className="ve-tight-dim">{all.length}</span>
              </button>
            );
          })}
        </div>
      )}
      <p className="ve-export-note">
        {several
          ? 'Cut only where everyone else is quiet too.'
          : 'Um and uh, like and you know where they’re set off, stutters and words said twice.'}
        {plan?.blocked
          ? ` ${plan.blocked} more left where someone else speaks over them.`
          : ''}
      </p>
      {cuts.length ? (
        list
      ) : (
        <p className="ve-export-note">No filler words found in what’s said.</p>
      )}
    </>
  );
}

function Transcribing({ at }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.round((now - at) / 1000));
  return (
    <p className="ve-export-note ve-tight-wait" role="status">
      <span className="spin" />
      Transcribing what’s said · {s} s. The filler words show here once it’s
      done.
    </p>
  );
}
