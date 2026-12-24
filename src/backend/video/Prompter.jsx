import { needsKey } from '../../data/providerKeys.js';
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui.jsx';
import { recHost } from './cursorRec.js';
import {
  EYES_READ_LINES,
  ScriptLines,
  useFollow,
  usePrompterScroll,
} from './prompterView.jsx';
import { usePrompterApi, usePrompterDocs } from './prompterHost.js';
import {
  END_HOLD,
  LEARN_WIDTH,
  PROMPTER_EYES,
  PROMPTER_SECS,
  PROMPTER_SIZE,
  PROMPTER_WIDTH,
  PROMPTER_WPM,
  followTo,
  learnUnits,
  prompterPrefs,
  roomBeside,
  scriptOf,
  spotAt,
  spotPlace,
  timedAt,
  waitAt,
} from './prompter.js';
import LearnView from './PrompterLearn.jsx';
import './prompter.css';

/* The teleprompter, in the camera, screen and voice recorders: the script
   near the top of the screen, by the camera, written or pasted here or
   read from a Markdown document on the canvas, its size, width, speed and
   mirroring (for a glass rig) set here and kept in this browser, with eye
   contact (narrow and read at the top, under the camera) unless that's
   turned off. It can be dragged anywhere on the page's window, and stays
   there until it's put back. While a take records it scrolls: following
   your voice
   when that's on (what you say heard by ElevenLabs Scribe as you say it,
   scribeLive.js, matched to the script, prompter.js followTo; the words
   read dimmed and the last one heard lit), else at the speed set, and at
   that speed too when following can't start or stops. Following is
   priced on its switch and asked about the first time (server/
   prompter.js holds and settles it); scrolling at a speed is free.

   It's never in a take. It's drawn beside the page's <body> (cursorRec.js
   recHost), which This tab's recording leaves out, and the screen recorder
   hides it where a take can't leave it out; a camera's or a voice's take
   only ever has the camera or the voice. */

const KEEP = 'fil.prompter';
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEEP)) || {};
    return { ...prompterPrefs(v), on: !!v.on, asked: !!v.asked };
  } catch {
    return { ...prompterPrefs(), on: false, asked: false };
  }
};
let prefs = read();
const subs = new Set();
const setPrefs = (patch) => {
  prefs = { ...prefs, ...(typeof patch === 'function' ? patch(prefs) : patch) };
  try {
    localStorage.setItem(KEEP, JSON.stringify(prefs));
  } catch {
    /* private window */
  }
  subs.forEach((f) => f());
};
/** The teleprompter's settings, kept in this browser and shared by every
    recorder: [prefs, set(patch)]. */
export const usePrompterPrefs = () => [
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => prefs,
  ),
  setPrefs,
];

/** A recorder's switch for the teleprompter (its header). */
export function PrompterToggle({ disabled = false }) {
  const [p, set] = usePrompterPrefs();
  return (
    <button
      type="button"
      className="btn btn-sm btn-plain fp-toggle"
      aria-pressed={p.on}
      disabled={disabled}
      data-tip={
        p.on
          ? 'Hide the teleprompter'
          : 'Show a teleprompter by the camera: your script, scrolling as you read'
      }
      onClick={() => set({ on: !p.on })}
    >
      <Icon name="prompter" />
      Teleprompter
    </button>
  );
}

/** A camera recorder's teleprompter, in its header: Off, Read (it
    scrolls, or keeps the original's time) or Learn (a line at a time,
    learned, then said to the camera). */
export function PrompterMode({ disabled = false }) {
  const [p, set] = usePrompterPrefs();
  const mode = !p.on ? 'off' : p.learn ? 'learn' : 'read';
  const pick = (m) =>
    set(m === 'off' ? { on: false } : { on: true, learn: m === 'learn' });
  return (
    <span className="fp-mode" role="group" aria-label="Teleprompter">
      <Icon name="prompter" />
      {[
        ['off', 'Off'],
        ['read', 'Read'],
        ['learn', 'Learn'],
      ].map(([m, label]) => (
        <button
          key={m}
          type="button"
          className={mode === m ? 'on' : undefined}
          aria-pressed={mode === m}
          disabled={disabled && m !== mode}
          onClick={() => mode !== m && pick(m)}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

/** A script a recorder brings, timed as it was said: a clip of the video
    editor's recorded again (rerecord.js timedScript's { text, times }, and
    `name`, the clip's). The teleprompter reads it instead of its own, In
    time to start with: each word lit as the original said it, from the
    take's start. */
export const TimedScript = createContext(null);

/** The teleprompter. `phase`: the recorder's ('count', then 'rec' while
    it scrolls, 'paused' between, 'review', 'saving'; anything else is
    before a take); `step`: the recorder's ← and → in Learn ({ k, d }: a
    line on, -1 or 1, each new `k`); `onEnd`: the line's last word heard
    while it records, with Pause at the line's end on (the recorder
    pauses); `mic`: the microphone's track it follows (null: none); `hide`:
    kept off the screen (a take that can't leave it out); `notice`: where it
    shows, said before a take; `onClose`. Drawn again only when these
    change, not with the recorder around it (its clock, the editor behind):
    a take's script stays put. */
export default memo(function Prompter({
  phase = 'setup',
  step = null,
  onEnd = null,
  mic = null,
  hide = false,
  notice = '',
  onClose,
}) {
  const [p] = usePrompterPrefs();
  const ph = ['count', 'rec', 'paused', 'review', 'saving'].includes(phase)
    ? phase
    : 'setup';
  return createPortal(
    <Panel
      phase={ph}
      step={step}
      onEnd={onEnd}
      mic={mic}
      p={p}
      hide={hide}
      notice={notice}
      onClose={onClose}
    />,
    recHost(),
  );
});

function Panel({ phase, step, onEnd, mic, p, hide, notice, onClose }) {
  const api = usePrompterApi();
  const docs = usePrompterDocs();
  const timed = useContext(TimedScript);
  const doc = !timed && p.doc ? docs.find((d) => d.id === p.doc) || null : null;
  const text = timed ? timed.text : doc ? doc.text : p.script;
  const script = useMemo(() => scriptOf(text), [text]);
  const n = script.words.length;
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  // Its look (size, width, speed, eye contact, mirror), set once and
  // folded away under Text.
  const [look, setLook] = useState(false);
  // Learn: a line at a time, learned, then said to the camera. A clip
  // recorded again is learned whole: it's a part.
  const learn = p.learn;
  const units = useMemo(() => learnUnits(script, !!timed), [script, timed]);
  const [li, setLi] = useState(0);
  const unit = units[Math.min(li, units.length - 1)] || null;
  // Said (from its count-in), it scrolls as Read does, a part In time;
  // between takes, the line's shown whole to learn.
  const saying = learn && (phase === 'count' || phase === 'rec');
  const sayingNow = useRef(saying);
  sayingNow.current = saying;
  const run = phase === 'rec';
  // (Paused, a take's following kept, hearing nothing.)
  const warm = phase === 'count' || phase === 'rec' || phase === 'paused';
  // In time (a timed script's): kept to the original's timing, not
  // following the voice nor at a speed.
  const [inTime, setInTime] = useState(true);
  const pace = !!timed?.times?.length && (learn ? saying : inTime);
  const root = useRef(null);
  const view = useRef(null);
  const col = useRef(null);
  // Where the reader is: the next word to read (fractional while it
  // scrolls at a speed).
  const at = useRef(0);
  // Pause at the line's end (Learn): your voice followed through the line
  // while it records, and once its last word's heard (and END_HOLD of
  // nothing more), the recorder told (onEnd). One session for all of a
  // recorder's takes (sound sent only while recording), each take heard
  // afresh from its count-in, so an earlier take's words can't end this
  // one.
  const listen = learn && p.endPause && n > 0;
  const heardAt = useRef(0);
  const endT = useRef(0);
  const lineNow = useRef(unit);
  lineNow.current = unit;
  const phaseNow = useRef(phase);
  phaseNow.current = phase;
  const onEndNow = useRef(onEnd);
  onEndNow.current = onEnd;
  const hearLine = (t) => {
    const u = lineNow.current;
    if (!listen || phaseNow.current !== 'rec' || !u) return;
    heardAt.current = followTo(script, t, heardAt.current);
    clearTimeout(endT.current);
    if (heardAt.current > u.to)
      endT.current = setTimeout(
        () => phaseNow.current === 'rec' && onEndNow.current?.(),
        END_HOLD * 1000,
      );
  };
  const follow = useFollow({
    want: !hide && ((p.follow && n > 0 && !pace && !learn && warm) || listen),
    send: run && !hide,
    keep: listen,
    track: mic,
    api,
    onWords: (t) => {
      if (learn) hearLine(t);
      if (!learn || sayingNow.current)
        at.current = followTo(script, t, Math.floor(at.current));
    },
  });
  const heardWas = useRef(phase);
  useEffect(() => {
    const was = heardWas.current;
    heardWas.current = phase;
    clearTimeout(endT.current);
    if (!listen) return;
    if (
      phase === 'count' ||
      phase === 'paused' ||
      (phase === 'rec' && was !== 'count' && was !== 'paused')
    )
      follow.anew?.();
    if (phase === 'rec') heardAt.current = lineNow.current?.from || 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => () => clearTimeout(endT.current), []);
  // Scrolling at its speed: following off, or not following (yet, or
  // any more; not while it's waiting to hear again).
  // (In Learn, following only to pause at the line's end.)
  const followOn = learn ? listen : p.follow;
  const fixed =
    !pace && (!followOn || !(follow.s === 'on' || follow.s === 'idle'));
  // Learning, a line's words on a few rows (under the camera with eye
  // contact on); said, as Read is.
  const width =
    learn && !saying
      ? p.eyes
        ? LEARN_WIDTH
        : p.width
      : p.eyes
        ? PROMPTER_EYES
        : p.width;
  // Learn's line: the first for a new script; the next as a take pauses
  // (said, the next learned); back to where a take started for a retake,
  // after the last it said once it's kept.
  useEffect(() => setLi(0), [text]);
  const learnWas = useRef({ phase, from: 0 });
  useEffect(() => {
    const was = learnWas.current;
    if (!learn || timed) return void (learnWas.current = { phase, from: li });
    const last = Math.max(0, units.length - 1);
    if (phase === 'paused' && was.phase === 'rec')
      setLi((x) => Math.min(last, x + 1));
    if (phase === 'setup' && was.phase === 'review') setLi(was.from);
    if (phase === 'setup' && was.phase === 'saving')
      setLi((x) => Math.min(last, x + 1));
    learnWas.current = {
      phase,
      from:
        (phase === 'count' || phase === 'rec') &&
        !['count', 'rec', 'paused'].includes(was.phase)
          ? li
          : was.from,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  // The recorder's ← and →.
  useEffect(() => {
    if (step?.d)
      setLi((x) =>
        Math.min(Math.max(0, units.length - 1), Math.max(0, x + step.d)),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.k]);
  // In time: where the reader is, from the take's start (its pauses left
  // out), every frame. (One clock for a take's whole run: anything that
  // redraws the teleprompter leaves it alone, or each redraw would lose the
  // time since the last frame and it'd fall behind.)
  const paceAt = useRef(0);
  const paceTimes = useRef([]);
  paceTimes.current = timed?.times || [];
  // A long wait before the next word: how long, counted down (waitAt).
  const [wait, setWait] = useState(0);
  const waitNow = useRef(0);
  useEffect(() => {
    if (phase !== 'rec' && phase !== 'paused') paceAt.current = 0;
  }, [phase]);
  useEffect(() => {
    if (!pace || !run) return undefined;
    const t0 = performance.now() - paceAt.current * 1000;
    let raf = 0;
    const loop = () => {
      paceAt.current = (performance.now() - t0) / 1000;
      at.current = timedAt(paceTimes.current, paceAt.current);
      const left = waitAt(paceTimes.current, paceAt.current);
      if (left !== waitNow.current) setWait((waitNow.current = left));
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      paceAt.current = (performance.now() - t0) / 1000;
      setWait((waitNow.current = 0));
    };
  }, [pace, run]);
  const { redraw, onWheel, onPick } = usePrompterScroll({
    view,
    col,
    at,
    script,
    text,
    size: p.size,
    width,
    wpm: p.wpm,
    run,
    fixed,
    phase,
    editing,
    readLines: p.eyes ? EYES_READ_LINES : null,
  });
  // Said in Learn: from the line's first word.
  useEffect(() => {
    if (!saying) return;
    at.current = timed ? 0 : unit?.from || 0;
    redraw((x) => x + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saying]);
  // A take's height kept while it records, the controls over its foot
  // (and where it's been moved to placed as it was, its top kept).
  const [runH, setRunH] = useState(0);
  const lastH = useRef(0);
  useLayoutEffect(() => {
    if (!run && root.current) lastH.current = root.current.offsetHeight;
  });
  useLayoutEffect(() => setRunH(run ? lastH.current : 0), [run]);
  // Moved by hand: held where it's dragged until it's dropped, then kept
  // there (its spot).
  const held = useRef(false);
  // (Said in Learn, from the count-in, it keeps the room it had too.)
  const makeRoom = usePagePlace({
    root,
    spot: p.spot,
    eyes: p.eyes,
    held,
    run: run || saying,
    keepH: runH,
  });
  const move = useMove({
    root,
    held,
    keepH: runH,
    onDrop: (spot) => {
      makeRoom.current(true);
      setPrefs({ spot });
    },
    onHome: () => setPrefs({ spot: null }),
  });

  const setFollow = (on) => {
    if (on && !p.asked) return setAsking(true);
    setPrefs({ follow: on });
  };
  const setEndPause = (on) => {
    if (on && !p.asked) return setAsking('end');
    setPrefs({ endPause: on });
  };
  const canFollow = !!api && !!mic;
  const followTip = !api
    ? needsKey('elevenlabs', 'Following your voice')
    : !mic
      ? 'Pick a microphone to follow your voice'
      : p.follow
        ? `Scrolls as you read: about $0.01 for each ${PROMPTER_SECS / 60} minutes of a take`
        : `Follow your voice as you read: about $0.01 for each ${PROMPTER_SECS / 60} minutes of a take`;
  // What it's doing, in the corner of the script: in Learn, where it
  // pauses (Pause at the end) or how it scrolls.
  const lastWord = unit?.lines
    .flat()
    .filter((x) => x.i >= 0)
    .at(-1)
    ?.t.replace(/[^\p{L}\p{N}’']+$/u, '');
  const state =
    learn && listen && follow.s !== 'failed' && lastWord
      ? { on: run, text: `Pauses after “${lastWord}”`, tip: 'Pause at the end' }
      : learn && listen
        ? {
            warn: true,
            text: 'P to pause',
            tip: `Not hearing you: ${follow.note.replace(/\.$/, '')}`,
          }
        : pace
          ? {
              on: run,
              text: run
                ? 'In time'
                : `In time · first word at ${timed.times[0].toFixed(1)} s`,
              tip: 'Each word lights as the original said it, never faster than it reads',
            }
          : follow.s === 'failed'
            ? {
                warn: true,
                text: 'At your speed',
                tip: `Not following your voice: ${follow.note.replace(/\.$/, '')}. It scrolls at ${p.wpm} words a minute.`,
              }
            : followOn && !canFollow && warm
              ? {
                  warn: true,
                  text: 'At your speed',
                  tip: `${!mic ? 'No microphone to follow' : 'Following your voice needs an ElevenLabs key'}: it scrolls at ${p.wpm} words a minute.`,
                }
              : (follow.s === 'on' && warm) ||
                  (follow.s === 'idle' && run && !hide)
                ? { on: true, text: run ? 'Following your voice' : 'Listening' }
                : follow.s === 'starting'
                  ? { text: 'Connecting…' }
                  : {
                      text:
                        followOn && canFollow
                          ? 'Follows your voice'
                          : `${p.wpm} words a minute`,
                    };

  const style = {
    '--ps': `${p.size}px`,
    '--pw': `${width}px`,
    ...(runH ? { '--run-h': `${runH}px` } : {}),
  };
  return (
    <div
      ref={root}
      className={
        'fp' +
        (p.mirror ? ' is-mirror' : '') +
        (p.eyes ? ' is-eyes' : '') +
        (run ? ' is-run' : '') +
        (wait > 0 ? ' is-wait' : '') +
        (learn && n > 0 && !saying ? ' is-learn' : '') +
        (move.dragging ? ' is-drag' : '')
      }
      style={style}
      hidden={hide}
      data-fil-rec-ui=""
      role="region"
      aria-label="Teleprompter"
      {...move.handlers}
    >
      <div
        className="fp-grip"
        aria-hidden="true"
        data-tip="Move"
        onWheel={editing ? undefined : onWheel}
      />
      {editing ? (
        <ScriptEditor
          p={p}
          doc={doc}
          docs={docs}
          onDone={() => setEditing(false)}
        />
      ) : (
        <div
          ref={view}
          className="fp-view"
          hidden={learn && n > 0 && !saying}
          onWheel={onWheel}
          onClick={onPick}
        >
          {n > 0 ? (
            <>
              <ScriptLines script={script} col={col} />
              <i className="fp-mark" aria-hidden="true" />
            </>
          ) : (
            <div className="fp-empty">
              <b>Your script goes here</b>
              <span>
                Write or paste it, or read a document from this canvas.
              </span>
              <button
                type="button"
                className="fp-go"
                onClick={() => setEditing(true)}
              >
                <Icon name="pencil" />
                Add your script
              </button>
            </div>
          )}
          {asking === true && (
            <div
              className="fp-ask"
              role="dialog"
              aria-label="Follow your voice"
              onClick={(e) => e.stopPropagation()}
            >
              <b>Follow your voice?</b>
              <p>
                While you record, your microphone goes to ElevenLabs so Fil can
                hear where you are, and the script scrolls with you. ElevenLabs
                charges about $0.01 for each {PROMPTER_SECS / 60} minutes of a
                take. Off, it scrolls at your speed, and nothing is sent.
              </p>
              <div className="fp-row">
                <span className="fp-sp" />
                <button type="button" onClick={() => setAsking(false)}>
                  Not now
                </button>
                <button
                  type="button"
                  className="fp-go"
                  onClick={() => {
                    setAsking(false);
                    setPrefs({ follow: true, asked: true });
                  }}
                >
                  Follow my voice
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {!editing && learn && n > 0 && !saying && asking !== 'end' && (
        <LearnView
          unit={unit}
          units={units.length}
          at={Math.min(li, units.length - 1)}
          go={
            timed
              ? null
              : (d) =>
                  setLi((x) => Math.min(units.length - 1, Math.max(0, x + d)))
          }
          phase={phase}
          timed={timed}
          wpm={p.wpm}
          end={{
            on: p.endPause && canFollow,
            can: canFollow && !warm,
            tip: canFollow ? null : followTip,
            set: setEndPause,
          }}
        />
      )}
      {!editing && learn && asking === 'end' && (
        <div
          className="fp-ask fp-ask-end"
          role="dialog"
          aria-label="Pause at the line’s end"
        >
          <b>Pause at the line’s end?</b>
          <p>
            While you say a line, your microphone goes to ElevenLabs so Fil
            hears its last word and pauses for you. ElevenLabs charges about
            $0.01 for each {PROMPTER_SECS / 60} minutes you say. Off, press P to
            pause, and nothing is sent.
          </p>
          <div className="fp-row">
            <span className="fp-sp" />
            <button type="button" onClick={() => setAsking(false)}>
              Not now
            </button>
            <button
              type="button"
              className="fp-go"
              onClick={() => {
                setAsking(false);
                setPrefs({ endPause: true, asked: true });
              }}
            >
              Pause at the end
            </button>
          </div>
        </div>
      )}
      {wait > 0 && !editing && (
        <div
          className="fp-wait"
          role="timer"
          aria-label={`Next word in ${wait} seconds`}
        >
          <b>{wait}</b>
          <span>Next word</span>
        </div>
      )}
      {!editing && n > 0 && !asking && (!learn || saying) && (
        <span
          className={
            'fp-state' +
            (state.on ? ' is-on' : '') +
            (state.warn ? ' is-warn' : '')
          }
          role="status"
          data-tip={state.tip}
        >
          {(state.on || state.warn) && <i />}
          {state.text}
        </span>
      )}
      {!editing && (
        <div className="fp-bar">
          <div className="fp-row">
            {timed ? (
              <>
                <span
                  className="fp-doc fp-timed"
                  data-tip="Its own words, as they were said"
                >
                  <Icon name="clapper" />
                  {timed.name || 'The clip’s words'}
                </span>
              </>
            ) : (
              <button
                type="button"
                data-tip={
                  doc
                    ? `Reading ${doc.name} from the canvas`
                    : 'Write, paste or pick your script'
                }
                disabled={run}
                onClick={() => setEditing(true)}
              >
                <Icon name={doc ? 'file' : 'pencil'} />
                {doc ? <span className="fp-doc">{doc.name}</span> : 'Script'}
              </button>
            )}
            <span className="fp-modes" role="group" aria-label="How it reads">
              <button
                type="button"
                className={!pace && !learn ? 'on' : undefined}
                aria-pressed={!pace && !learn}
                disabled={warm}
                onClick={() => (setPrefs({ learn: false }), setInTime(false))}
              >
                Scroll
              </button>
              {timed && (
                <button
                  type="button"
                  className={pace ? 'on' : undefined}
                  aria-pressed={pace}
                  disabled={warm}
                  onClick={() => (setPrefs({ learn: false }), setInTime(true))}
                >
                  In time
                </button>
              )}
              <button
                type="button"
                className={learn ? 'on' : undefined}
                aria-pressed={learn}
                disabled={warm}
                onClick={() => setPrefs({ learn: true })}
              >
                Learn
              </button>
            </span>
            {!learn && !pace && (
              <button
                type="button"
                role="switch"
                aria-checked={p.follow && canFollow}
                className="fp-follow"
                disabled={!canFollow || warm}
                data-tip={followTip}
                onClick={() => setFollow(!p.follow)}
              >
                <span className="fp-knob" aria-hidden="true" />
                Follow my voice
                <span className="fp-price">
                  $0.01 / {PROMPTER_SECS / 60} min
                </span>
              </button>
            )}
            <span className="fp-sp" />
            {p.spot && (
              <button
                type="button"
                className="fp-ic"
                aria-label="Back under the camera"
                data-tip="Back under the camera"
                onClick={() => setPrefs({ spot: null })}
              >
                <Icon name="webcam" />
              </button>
            )}
            <button
              type="button"
              className="fp-ic"
              aria-label="Back to the start"
              data-tip="Back to the start"
              disabled={run}
              onClick={() => ((at.current = 0), setLi(0), redraw((x) => x + 1))}
            >
              <Icon name="rotate-cw" />
            </button>
            <button
              type="button"
              className={'fp-ic' + (look ? ' on' : '')}
              aria-label="Text"
              aria-pressed={look}
              data-tip="Text"
              onClick={() => setLook(!look)}
            >
              <Icon name="type" />
            </button>
            <button
              type="button"
              className="fp-ic"
              aria-label="Close the teleprompter"
              data-tip="Close the teleprompter"
              onClick={onClose}
            >
              <Icon name="x" />
            </button>
          </div>
          {look && (
            <div className="fp-row fp-look">
              <Setting
                icon="type"
                label="Size"
                tip="Text size"
                range={PROMPTER_SIZE}
                value={p.size}
                onChange={(v) => setPrefs({ size: v })}
              />
              {!p.eyes && (
                <Setting
                  icon="pad-h"
                  label="Width"
                  tip="How wide it is"
                  range={PROMPTER_WIDTH}
                  step={10}
                  value={p.width}
                  onChange={(v) => setPrefs({ width: v })}
                />
              )}
              <Setting
                icon="gauge"
                label="Speed"
                unit="wpm"
                tip={
                  p.follow
                    ? 'Words a minute, when it isn’t following your voice'
                    : 'Words a minute'
                }
                range={PROMPTER_WPM}
                step={5}
                value={p.wpm}
                onChange={(v) => setPrefs({ wpm: v })}
              />
              <button
                type="button"
                className={p.eyes ? 'on' : undefined}
                aria-pressed={p.eyes}
                onClick={() =>
                  setPrefs(
                    p.eyes ? { eyes: false } : { eyes: true, spot: null },
                  )
                }
              >
                <Icon name="scan-eye" />
                Eye contact
              </button>
              <button
                type="button"
                className={p.mirror ? 'on' : undefined}
                aria-pressed={p.mirror}
                data-tip="Mirrored, for a teleprompter's glass"
                onClick={() => setPrefs({ mirror: !p.mirror })}
              >
                <Icon name="flip-h" />
                Mirror
              </button>
            </div>
          )}
          {notice && !run && <p className="fp-note">{notice}</p>}
        </div>
      )}
    </div>
  );
}

const SIDES = ['top', 'bottom', 'left', 'right'];
/** The panel where it's been moved to (`spot`), kept in the window as that
    changes size; else, with eye contact on, at the
    middle of the screen, where a laptop's camera is, wherever the window
    is on it (as near as the window lets it; looked at again as the window
    moves, which a page isn't told); else at the top in the middle. Not
    while it's `held` (dragged). And room made for it beside a recorder's
    dialog (--fil-prompter-top and the rest), on the side of the window it
    leaves the most of (prompter.js roomBeside), kept while a take records
    (eye contact's panel is shorter then) unless it's dropped somewhere.
    `keepH`: the height it's placed at (a take's: its top kept as it was).
    Returns a ref to that: room(true) makes it even then. */
function usePagePlace({ root, spot, eyes, held, run, keepH = 0 }) {
  const runNow = useRef(run);
  runNow.current = run;
  const room = useRef(() => {});
  const sx = spot?.x,
    sy = spot?.y;
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const kept = document.documentElement.style;
    let made = '';
    room.current = (force = false) => {
      if (el.hidden || (runNow.current && !force)) return;
      // Its top as it's put, not as it slides in.
      const { left, right } = el.getBoundingClientRect();
      const r = roomBeside(
        {
          left,
          right,
          top: el.offsetTop,
          bottom: el.offsetTop + el.offsetHeight,
        },
        window.innerWidth,
        window.innerHeight,
      );
      if (made === `${r.side} ${r.size}`) return;
      made = `${r.side} ${r.size}`;
      for (const k of SIDES)
        k === r.side
          ? kept.setProperty(`--fil-prompter-${k}`, `${r.size}px`)
          : kept.removeProperty(`--fil-prompter-${k}`);
    };
    const put = () => {
      if (held.current || el.hidden) return;
      const w = el.offsetWidth;
      if (sx != null) {
        const to = spotPlace(
          { x: sx, y: sy },
          w,
          Math.max(keepH, el.offsetHeight),
          { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight },
        );
        el.style.left = `${to.left + w / 2}px`;
        el.style.top = `${to.top}px`;
      } else if (eyes) {
        const s = window.screen;
        const half = w / 2 + 12;
        const x = (s.availLeft ?? 0) + s.availWidth / 2 - window.screenX;
        el.style.left = `${Math.round(Math.min(window.innerWidth - half, Math.max(half, x)))}px`;
        el.style.top = '';
      } else el.style.left = el.style.top = '';
      room.current();
    };
    put();
    const t = sx == null && eyes ? setInterval(put, 500) : 0;
    window.addEventListener('resize', put);
    const ro = new ResizeObserver(put);
    ro.observe(el);
    return () => {
      clearInterval(t);
      window.removeEventListener('resize', put);
      ro.disconnect();
      el.style.left = el.style.top = '';
    };
  }, [root, sx, sy, eyes, held, keepH]);
  // Gone: no room made for it.
  useLayoutEffect(
    () => () => {
      for (const k of SIDES)
        document.documentElement.style.removeProperty(`--fil-prompter-${k}`);
    },
    [],
  );
  return room;
}

/** Moving the teleprompter by hand: dragged by its grip along its top, or
    by its controls' bar where there's no control, around the page's
    window, kept in it, and (`onDrop`) kept where it's dropped; `held`
    while it's dragged. A double click on the grip puts it back (`onHome`): the
    pointer's held from its press, so that's told here. `keepH`: the
    height it's placed at (usePagePlace's). Returns { dragging, handlers
    (the panel's) }. */
function useMove({ root, held, keepH = 0, onDrop, onHome }) {
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null);
  const tapped = useRef(-1e9);
  // Where it is: its top left and size, and its room.
  const where = () => {
    const el = root.current;
    return {
      left: el.getBoundingClientRect().left,
      top: el.offsetTop,
      w: el.offsetWidth,
      h: Math.max(keepH, el.offsetHeight),
      room: {
        x: 0,
        y: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      },
    };
  };
  // Put at `left`, `top`, as near as its room lets it: its spot there.
  const to = (left, top) => {
    const { w, h, room } = where();
    const spot = spotAt(left, top, w, h, room);
    const at = spotPlace(spot, w, h, room);
    root.current.style.left = `${at.left + w / 2}px`;
    root.current.style.top = `${at.top}px`;
    return spot;
  };
  const end = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.spot) {
      if (d.grip && e.type === 'pointerup') {
        const twice = e.timeStamp - tapped.current < 450;
        tapped.current = twice ? -1e9 : e.timeStamp;
        if (twice) onHome();
      }
      return;
    }
    held.current = false;
    setDragging(false);
    onDrop(d.spot);
  };
  const handlers = {
    onPointerDown: (e) => {
      const t = e.target;
      if (e.button !== 0 || !root.current || drag.current) return;
      if (
        !t.closest('.fp-grip') &&
        (!t.closest('.fp-bar') ||
          t.closest('button, input, label, select, textarea, a'))
      )
        return;
      const at = where();
      drag.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        left: at.left,
        top: at.top,
        spot: null,
        grip: !!t.closest('.fp-grip'),
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.id) return;
      const x = e.clientX,
        y = e.clientY;
      // A click (a double click puts it back) until it's gone a few pixels.
      if (!d.spot && Math.hypot(x - d.x, y - d.y) < 4) return;
      if (!d.spot) {
        held.current = true;
        setDragging(true);
      }
      d.spot = to(d.left + x - d.x, d.top + y - d.y);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
  };
  return { dragging, handlers };
}

function Setting({
  icon,
  label,
  tip,
  range,
  step = 1,
  value,
  unit = '',
  onChange,
}) {
  return (
    <label className="fp-set" data-tip={tip}>
      <Icon name={icon} />
      <span className="vh">{label}</span>
      <input
        type="range"
        min={range[0]}
        max={range[1]}
        step={step}
        value={value}
        aria-label={label}
        style={{
          '--v': `${((value - range[0]) / (range[1] - range[0])) * 100}%`,
        }}
        onChange={(e) => onChange(+e.target.value)}
      />
      <output>
        {value}
        {unit && <small> {unit}</small>}
      </output>
    </label>
  );
}

/** Writing or pasting the script, or reading one of the canvas's Markdown
    documents (followed as it's edited there). */
function ScriptEditor({ p, doc, docs, onDone }) {
  const area = useRef(null);
  useEffect(() => {
    if (!doc) area.current?.focus();
  }, [doc]);
  return (
    <div className="fp-edit">
      {doc ? (
        <div className="fp-from">
          <Icon name="file" />
          <span>
            Reading <b>{doc.name}</b> from the canvas: change it there and it
            changes here.
          </span>
          <span className="fp-sp" />
          <button
            type="button"
            onClick={() =>
              setPrefs({ doc: null, script: p.script || doc.text })
            }
          >
            Write my own
          </button>
        </div>
      ) : (
        <textarea
          ref={area}
          value={p.script}
          placeholder="Write or paste your script. Markdown works: # headings and [directions] show but aren’t read."
          aria-label="Your script"
          spellCheck
          onChange={(e) => setPrefs({ script: e.target.value })}
          onKeyDown={(e) => {
            if (
              e.key === 'Escape' ||
              (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
            ) {
              e.preventDefault();
              e.stopPropagation();
              onDone();
            }
          }}
        />
      )}
      <div className="fp-row">
        {docs.length > 0 && (
          <div
            className="fp-docs"
            role="group"
            aria-label="Documents on this canvas"
          >
            <span>From the canvas</span>
            {docs.slice(0, 6).map((d) => (
              <button
                key={d.id}
                type="button"
                className={doc?.id === d.id ? 'on' : undefined}
                aria-pressed={doc?.id === d.id}
                data-tip={`Read ${d.name}`}
                onClick={() => setPrefs({ doc: d.id })}
              >
                <Icon name="file" />
                <span>{d.name}</span>
              </button>
            ))}
          </div>
        )}
        <span className="fp-sp" />
        <button type="button" className="fp-go" data-key="⌘↵" onClick={onDone}>
          <Icon name="check" />
          Done
        </button>
      </div>
    </div>
  );
}
