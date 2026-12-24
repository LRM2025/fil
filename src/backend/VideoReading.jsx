import { money } from '../data/money.js';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon } from './ui.jsx';
import {
  KINDS,
  READ_STEP,
  TOOLS,
  TOOL_IDS,
  readOf,
  stamp,
} from './videoRead.js';
import { LANGUAGES } from './videoTranslate.js';
import { ClipsAsk } from './ClipsNode.jsx';
import './videoReading.css';

/* A video node's reading (src/backend/videoRead.js, server/videoRead.js):
   Read in its footer opens what reading does and its price under the
   video, and its button with the price starts it (the confirmation); while
   it reads, what it's doing; once read, what it is, about, its topics,
   who speaks, what's seen and the tools that fit; Clips among them opens
   what finding clips asks and costs (ClipsNode.jsx), Reframe the shapes
   it makes the whole video in (free), and Translate the language and what
   putting it into that costs. */

// Which nodes have their price open, shared by the footer's Read and the
// panel under the video, and which have Clips', Reframe's or Translate's
// ask open.
const open = new Set(),
  clipping = new Set(),
  reframing = new Set(),
  translating = new Set();
const fans = new Set();
const flip = (id, on, set = open) => {
  if (on) set.add(id);
  else set.delete(id);
  fans.forEach((f) => f());
};
const useOpen = (id, set = open) =>
  useSyncExternalStore(
    (f) => (fans.add(f), () => fans.delete(f)),
    () => set.has(id),
  );

const busy = (r) => r && (r.status === 'queued' || r.status === 'reading');

/** Opens video node `id`'s Read, its price under the video (from its full
    view's Clips, before it's read). */
export const askRead = (id) => flip(id, true);
/** Opens Clips' ask under read video node `id` (from its full view's
    rail). */
export const askClips = (id) => flip(id, true, clipping);
/** Opens Reframe's shapes under read video node `id` (from its full
    view's rail). */
export const askReframe = (id) => flip(id, true, reframing);

/** Read, in a video node's footer: shows its price under the video. */
export function ReadChip({ n }) {
  const shown = useOpen(n.id);
  const r = readOf(n.c);
  if (busy(r) || r?.status === 'done') return null;
  return (
    <button
      type="button"
      className={'chip vr-chip' + (shown ? ' on' : '')}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        flip(n.id, !shown);
      }}
    >
      <Icon name="sparkle" />
      Read
    </button>
  );
}

/** How long it's been reading, as m:ss, ticking. */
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

/** What reading this node's video does and costs, with its button. */
function Ask({ n, act, onClose }) {
  const [q, setQ] = useState(null);
  const [err, setErr] = useState('');
  const [going, setGoing] = useState(false);
  useEffect(() => {
    let on = true;
    act('readQuote', n.id).then(
      (x) => on && setQ(x),
      (e) => on && setErr(e.message || 'It couldn’t be priced.'),
    );
    return () => {
      on = false;
    };
  }, [n.id, act]);
  const go = async () => {
    setGoing(true);
    setErr('');
    try {
      await act('readStart', n.id, q?.token);
      onClose();
    } catch (e) {
      setErr(e.message || 'It couldn’t start.');
      setGoing(false);
    }
  };
  return (
    <div className="vr-ask">
      <b>Read this video</b>
      <p>
        What’s said and by whom, its shots and who’s on screen, what kind of
        video it is, a summary and the tools that fit it.
      </p>
      {err ? <p className="vr-bad">{err}</p> : null}
      <span className="vr-acts">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!q || going}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => (e.stopPropagation(), go())}
        >
          <Icon name="sparkle" />
          {!q
            ? err
              ? 'Read'
              : 'Pricing…'
            : q.done
              ? 'Show its reading'
              : `Read · ${money(q.credits)}`}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => (e.stopPropagation(), onClose())}
        >
          Not now
        </button>
      </span>
      {q && !q.done ? (
        <small className="vr-note">
          {stamp(q.seconds)} of video · charged at cost, at most{' '}
          {money(q.credits)}
        </small>
      ) : null}
    </div>
  );
}

// The shapes Reframe makes a video in.
const SHAPES = [
  ['9:16', 'Vertical'],
  ['4:5', 'Portrait'],
  ['1:1', 'Square'],
];
const stop = (e) => e.stopPropagation();
/** Reframe's ask under read video node `video`: the shape, then all of it
    framed that way as a video edit beside it, opened in the editor (free;
    a long video takes a while to look through). */
function ReframeAsk({ video, act, onClose }) {
  const [ratio, setRatio] = useState('9:16');
  const [pct, setPct] = useState(null);
  const [err, setErr] = useState('');
  const go = async () => {
    setPct(0);
    setErr('');
    try {
      await act('reframe', video, {
        ratio,
        onProgress: (k) => setPct(Math.round(k * 100)),
      });
      onClose();
    } catch (e) {
      setErr(e.message || 'It couldn’t be reframed.');
      setPct(null);
    }
  };
  return (
    <div className="vr-ask cl-ask" onPointerDown={stop}>
      <b>Reframe</b>
      <p>
        All of it in a new shape, as a video edit beside it: a screen stacked
        over the camera, a crop round whoever’s on screen, or the whole picture
        over a blurred copy.
      </p>
      <span className="cl-row">
        <span className="cl-label">Shape</span>
        <span className="cl-seg">
          {SHAPES.map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={k === ratio ? 'on' : ''}
              disabled={pct != null}
              onClick={(e) => (stop(e), setRatio(k))}
            >
              {label} {k}
            </button>
          ))}
        </span>
      </span>
      {err ? <p className="vr-bad">{err}</p> : null}
      <span className="vr-acts">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={pct != null}
          onClick={(e) => (stop(e), go())}
        >
          <Icon name="frame" />
          {pct == null ? 'Reframe' : `Framing · ${pct}%`}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={pct != null}
          onClick={(e) => (stop(e), onClose())}
        >
          Not now
        </button>
      </span>
      <small className="vr-note">
        Free · its words come along as captions, off until you turn them on
      </small>
    </div>
  );
}

// How many languages Translate makes at once, and their names said in a line.
const LANGS_MOST = 5;
const langName = (c) => LANGUAGES.find(([x]) => x === c)?.[1] || c;
const saidList = (names) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
/** Translate's ask under read video node `video` (`from`: the language
    its reading heard): the languages to put it into and what that costs,
    then a video edit of all of it beside it for each, whose captions Claude
    puts into its language, opened in the editor once they're on when
    there's one. */
function TranslateAsk({ video, from, act, onClose }) {
  const offered = LANGUAGES.filter(([, l]) => l !== from);
  const [langs, setLangs] = useState([from === 'Spanish' ? 'en' : 'es']);
  const [voice, setVoice] = useState(false);
  const [qs, setQs] = useState(null);
  const [err, setErr] = useState('');
  const [going, setGoing] = useState(null);
  const [done, setDone] = useState(0);
  const key = langs.join(',');
  useEffect(() => {
    let on = true;
    setQs(null);
    setErr('');
    // Each language priced on its own (the same words each time).
    Promise.all(
      key.split(',').map((l) => act('translateQuote', video, l, voice)),
    ).then(
      (x) => on && setQs(x),
      (e) => on && setErr(e.message || 'It couldn’t be priced.'),
    );
    return () => {
      on = false;
    };
  }, [video, key, voice, act]);
  const credits = qs?.reduce((n, q) => n + q.credits, 0);
  const go = async () => {
    setGoing(new Date().toISOString());
    setErr('');
    setDone(0);
    const one = langs.length === 1;
    const runs = await Promise.allSettled(
      langs.map((lang, i) =>
        act('translate', video, {
          lang,
          voice,
          quote: qs[i].token,
          secs: qs[i].secs,
          open: one,
        }).then(() => setDone((n) => n + 1)),
      ),
    );
    const failed = langs.filter((_, i) => runs[i].status === 'rejected');
    if (!failed.length) return onClose();
    // What didn't go through stays picked, to try again.
    const why =
      runs.find((r) => r.status === 'rejected').reason?.message ||
      'It couldn’t start.';
    setErr(
      failed.length === langs.length
        ? why
        : `${saidList(failed.map(langName))} didn’t go through: ${why}`,
    );
    setLangs(failed);
    setGoing(null);
  };
  const add = () =>
    setLangs([...langs, offered.find(([c]) => !langs.includes(c))[0]]);
  return (
    <div className="vr-ask cl-ask" onPointerDown={stop}>
      <b>Translate</b>
      <p>
        What it says in other languages, each as the captions of a video edit of
        it beside it: Claude translates it line by line, each line where it’s
        said. With its voice, ElevenLabs dubs it too, in the speaker’s own
        voice.
      </p>
      <span className="cl-row">
        <span className="cl-label">Into</span>
        <span className={`vr-langs${langs.length > 1 ? ' is-many' : ''}`}>
          {langs.map((l, i) => (
            <span key={l} className="vr-langs-one">
              <select
                className="input vr-lang"
                aria-label={i ? `Language ${i + 1}` : 'Into'}
                value={l}
                disabled={!!going}
                onChange={(e) =>
                  setLangs(langs.map((x, j) => (j === i ? e.target.value : x)))
                }
              >
                {offered
                  .filter(([c]) => c === l || !langs.includes(c))
                  .map(([c, n]) => (
                    <option key={c} value={c}>
                      {n}
                    </option>
                  ))}
              </select>
              {langs.length > 1 && !going ? (
                <button
                  type="button"
                  className="vr-langs-x"
                  aria-label={`Not ${langName(l)}`}
                  title="Remove"
                  onClick={(e) => (
                    stop(e),
                    setLangs(langs.filter((x) => x !== l))
                  )}
                >
                  <Icon name="x" />
                </button>
              ) : null}
            </span>
          ))}
          {langs.length < LANGS_MOST && !going ? (
            <button
              type="button"
              className="btn btn-sm vr-langs-add"
              onClick={(e) => (stop(e), add())}
            >
              <Icon name="plus" />
              Language
            </button>
          ) : null}
        </span>
      </span>
      <span className="cl-row">
        <span className="cl-label">Make</span>
        <span className="cl-seg">
          {[
            [false, 'Captions'],
            [true, 'Captions and voice'],
          ].map(([k, label]) => (
            <button
              key={label}
              type="button"
              className={k === voice ? 'on' : ''}
              disabled={!!going}
              onClick={(e) => (stop(e), setVoice(k))}
            >
              {label}
            </button>
          ))}
        </span>
      </span>
      {err ? <p className="vr-bad">{err}</p> : null}
      {going ? (
        <div className="vr-going">
          <span className="vr-dot" aria-hidden="true" />
          <span>{`${voice ? 'Translating and dubbing' : 'Translating'} into ${saidList(langs.map(langName))}`}</span>
          <Since at={going} />
        </div>
      ) : (
        <span className="vr-acts">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!qs}
            onClick={(e) => (stop(e), go())}
          >
            <Icon name="captions" />
            {!qs
              ? err
                ? 'Translate'
                : 'Pricing…'
              : `Translate · ${money(credits)}`}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={(e) => (stop(e), onClose())}
          >
            Not now
          </button>
        </span>
      )}
      {going && langs.length > 1 ? (
        <small className="vr-note">
          {done} of {langs.length} done · each a video edit beside it
        </small>
      ) : null}
      {qs && !going ? (
        <small className="vr-note">
          {langs.length > 1 ? `${langs.length} languages · ` : ''}
          {voice ? `${stamp(qs[0].secs)} of video · ` : ''}
          {qs[0].words.toLocaleString()} words · charged at cost, at most{' '}
          {money(credits)}
        </small>
      ) : null}
    </div>
  );
}

/** A video's reading summary (`sum`, summaryOf's). */
function Summary({ n, sum, act, editable }) {
  // A tool from the Try list: Clips, Reframe and Translate ask here; the
  // rest open the video in the editor, where they are.
  const tryTool = (id, at) =>
    id === 'clips'
      ? flip(n.id, true, clipping)
      : id === 'reframe'
        ? flip(n.id, true, reframing)
        : id === 'translate'
          ? flip(n.id, true, translating)
          : act('toVideo', [n.id], at);
  const also = TOOL_IDS.filter(
    (id) => TOOLS[id].ready && !(sum.tools || []).some((t) => t.id === id),
  );
  const [more, setMore] = useState(false);
  const kind = KINDS[sum.kind] || 'Video';
  const voices = sum.speakers || [];
  const topics = more ? sum.topics : (sum.topics || []).slice(0, 4);
  return (
    <div className="vr-sum">
      <span className="vr-tags">
        <span>{kind}</span>
        {voices.length ? (
          <span>
            {voices.length === 1 ? '1 voice' : `${voices.length} voices`}
          </span>
        ) : null}
        {sum.people ? (
          <span>
            {sum.people === 1 ? '1 on screen' : `${sum.people} on screen`}
          </span>
        ) : null}
        {sum.secs ? <span>{stamp(sum.secs)}</span> : null}
      </span>
      {sum.title ? <b className="vr-title">{sum.title}</b> : null}
      {sum.about ? <p className="vr-about">{sum.about}</p> : null}
      {topics?.length ? (
        <>
          <span className="vr-sec">Topics</span>
          <ol className="vr-topics">
            {topics.map((t, i) => (
              <li key={i}>
                <time>{stamp(t.at)}</time>
                <span className="lv-ellipsis">{t.title}</span>
              </li>
            ))}
          </ol>
          {sum.topics.length > 4 && (
            <button
              type="button"
              className="vr-more"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => (e.stopPropagation(), setMore(!more))}
            >
              {more ? 'Fewer' : `${sum.topics.length - 4} more`}
            </button>
          )}
        </>
      ) : null}
      {voices.length ? (
        <>
          <span className="vr-sec">Who speaks</span>
          <p className="vr-line">
            {voices
              .map(
                (v, i) =>
                  `${v.name || `Voice ${i + 1}`}${v.role ? ` (${v.role})` : ''} ${Math.round((v.share || 0) * 100)}%`,
              )
              .join(' · ')}
          </p>
        </>
      ) : null}
      {sum.shots ? (
        <>
          <span className="vr-sec">What’s seen</span>
          <p className="vr-line">
            {[
              sum.shots.n
                ? `${sum.shots.n} ${sum.shots.n === 1 ? 'cut' : 'cuts'}`
                : '',
              sum.shots.seen,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </>
      ) : null}
      {sum.tools?.length ? (
        <>
          <span className="vr-sec">Try</span>
          <span className="vr-tools">
            {sum.tools.map((t) => {
              const tool = TOOLS[t.id];
              const label =
                t.id === 'clips' && sum.moments
                  ? `${tool.label} · ${sum.moments} ${sum.moments === 1 ? 'moment' : 'moments'}`
                  : tool.label;
              return tool.ready && editable ? (
                <button
                  key={t.id}
                  type="button"
                  className="vr-tool"
                  onPointerDown={stop}
                  onClick={(e) => (stop(e), tryTool(t.id, e.currentTarget))}
                >
                  <b>{label}</b>
                  <small>{t.why}</small>
                </button>
              ) : (
                <span key={t.id} className="vr-tool is-soon">
                  <b>
                    {label}
                    {!tool.ready ? <i>Soon</i> : null}
                  </b>
                  <small>{t.why}</small>
                </span>
              );
            })}
          </span>
          {/* The rest, for a video the reading didn't suggest them for. */}
          {editable && also.length ? (
            <span className="vr-also">
              Also
              {also.map((id) => (
                <button
                  key={id}
                  type="button"
                  onPointerDown={stop}
                  onClick={(e) => (stop(e), tryTool(id, e.currentTarget))}
                >
                  {TOOLS[id].label}
                </button>
              ))}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Under a video node's picture: its price when asked, how its reading's
    going, why it stopped, or what it found. */
export function ReadPanel({ n, editable, act }) {
  const shown = useOpen(n.id);
  const asking = useOpen(n.id, clipping);
  const shaping = useOpen(n.id, reframing);
  const wording = useOpen(n.id, translating);
  const r = readOf(n.c);
  const close = () => flip(n.id, false);
  if (busy(r))
    return (
      <div className="vr-going">
        <span className="vr-dot" aria-hidden="true" />
        <span>Reading · {READ_STEP[r.step] || READ_STEP.queued}</span>
        <Since at={r.started || r.at} />
      </div>
    );
  if (shown && editable) return <Ask n={n} act={act} onClose={close} />;
  if (asking && editable && r?.status === 'done')
    return (
      <ClipsAsk
        video={n.id}
        act={act}
        onClose={() => flip(n.id, false, clipping)}
      />
    );
  if (shaping && editable && r?.status === 'done')
    return (
      <ReframeAsk
        video={n.id}
        act={act}
        onClose={() => flip(n.id, false, reframing)}
      />
    );
  if (wording && editable && r?.status === 'done')
    return (
      <TranslateAsk
        video={n.id}
        from={r.sum?.lang}
        act={act}
        onClose={() => flip(n.id, false, translating)}
      />
    );
  if (r?.status === 'done' && r.sum)
    return <Summary n={n} sum={r.sum} act={act} editable={editable} />;
  // Try again opens its price again (the confirmation).
  if (r?.status === 'failed')
    return (
      <div className={'vr-going is-bad' + (editable ? ' vr-failed' : '')}>
        <Icon name="warn" />
        <span className="vr-bad">{r.err || 'It couldn’t be read.'}</span>
        {editable ? (
          <button
            type="button"
            className="btn btn-sm"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              flip(n.id, true);
            }}
          >
            Try again
          </button>
        ) : null}
      </div>
    );
  return null;
}
