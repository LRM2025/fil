import { useCallback, useMemo, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { MotionPicker, useMeshyMotions } from '../MotionPicker.jsx';
import { MAX_RUN_ACTIONS, MOTION_WORDS_MAX, PLAY_ACTIONS } from './runs.js';
import { ROLES, clipLength, playable, MASKS } from './motion.js';
import { Section } from './controls.jsx';
import { fixable, overlapWords } from './overlaps.js';
import { CreatureSection } from './TripoTools.jsx';
import { clipGroups, clipIcon, clipLabel } from '../clipWords.js';

const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* The 3D editor's Motion tab (ModelEditor.jsx): the character's animations
   to play, scrub, rename and give Play's roles; Add motions from Meshy's
   library (Idle, Walk, Run and Jump ticked when missing), rigging the
   character first when Meshy has no rig of it; a motion made from words;
   and Play. Runs are priced on their buttons (`priceOf`). Motions read as
   words (clipWords.js); a long list (a KayKit character has 76) can be
   searched and is grouped, Play's own on top, and one under the pointer
   plays on the model until it leaves (`onPreview`). */

const SECONDS = [2, 3, 4, 5, 6, 8, 10];
// Searched and grouped from this many motions.
const LONG = 9;
// The kinds' headings (clipWords.js), Play's own first.
const KIND_WORDS = {
  Play: 'Play uses',
  Locomotion: 'Locomotion',
  Pose: 'Poses',
  Gestures: 'Gestures',
  Dance: 'Dances',
  Action: 'Actions',
};

export default function MotionPanel({
  clips,
  roles,
  playing,
  time,
  paused,
  locked,
  rigged,
  rigLive,
  onPlayClip,
  onPause,
  onSeek,
  onStop,
  onRole,
  onRename,
  onDelete,
  onCodeMotions,
  startRun,
  busyOn,
  whyNotRun,
  priceOf,
  RunButton,
  top = null,
  keyed = {},
  onClipTool,
  onTimeline,
  onNewClip,
  models = [],
  loadClips,
  onRetarget,
  overlaps = {},
  onPreview,
  review = null,
}) {
  const { openMenu } = useUI();
  const lib = useMeshyMotions();
  // The four Play needs, ticked when the character lacks them; all four
  // when Meshy rigs it anew, since its new skeleton can't play the old clips.
  const rerig = !rigLive && clips.length > 0;
  const missing = rerig
    ? PLAY_ACTIONS
    : PLAY_ACTIONS.filter((_, i) => !roles[ROLES[i].id]);
  const [actions, setActions] = useState(() =>
    missing.length ? missing : [PLAY_ACTIONS[0]],
  );
  const [more, setMore] = useState(false);
  const [words, setWords] = useState('');
  const [seconds, setSeconds] = useState(4);
  const [renaming, setRenaming] = useState(null);
  const [q, setQ] = useState('');
  // Layer: a motion over another on some of the body.
  const [layer, setLayer] = useState({
    base: '',
    over: '',
    mask: 'upper',
    mode: 'override',
  });
  // From another model: the model picked, its motions once loaded.
  const [from, setFrom] = useState({
    id: '',
    clips: null,
    busy: false,
    error: '',
  });
  const pickModel = async (id) => {
    setFrom({ id, clips: null, busy: !!id, error: '' });
    if (!id) return;
    try {
      const names = await loadClips(id);
      setFrom({
        id,
        clips: names,
        busy: false,
        error: names.length ? '' : 'It has no motions.',
      });
    } catch (e) {
      setFrom({
        id,
        clips: [],
        busy: false,
        error: e?.message || 'That model couldn’t be opened.',
      });
    }
  };
  // The library, opened, scrolled into the panel's view.
  const libRef = useCallback(
    (el) => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    [],
  );
  const roleOf = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(roles)
          .filter(([, v]) => v)
          .map(([k, v]) => [v, k]),
      ),
    [roles],
  );
  const toggle = (id) =>
    setActions((a) =>
      a.includes(id)
        ? a.length > 1
          ? a.filter((x) => x !== id)
          : a
        : a.length < MAX_RUN_ACTIONS
          ? [...a, id]
          : a,
    );
  const name = (id) =>
    lib?.byId.get(id)?.[1] ||
    ROLES[PLAY_ACTIONS.indexOf(id)]?.label ||
    `Motion ${id}`;
  const canPlay = playable(roles);
  // Of those ticked, the four code can make (free, on its own skeleton).
  const codeNames = PLAY_ACTIONS.map((id, i) =>
    actions.includes(id) ? ROLES[i].label : null,
  ).filter(Boolean);
  const clipMenu = (e, c) =>
    openMenu(
      e.currentTarget,
      [
        { h: 'Play uses it for' },
        ...ROLES.map((r) => ({
          v: 'role:' + r.id,
          label: r.label,
          on: roles[r.id] === c.name,
          icon:
            r.id === 'jump' ? 'arrow-u' : r.id === 'idle' ? 'person' : 'steps',
        })),
        { sep: true },
        { v: 'timeline', label: 'Open in the timeline', icon: 'clapper' },
        ...(keyed[c.name]
          ? []
          : [
              { v: 'editable', label: 'Make editable (keys)', icon: 'diamond' },
            ]),
        {
          label: 'Speed',
          icon: 'gauge',
          items: [0.5, 0.75, 1.25, 1.5, 2].map((k) => ({
            v: 'speed:' + k,
            label: `${k}× as fast`,
          })),
        },
        { v: 'loop', label: 'Loop smoothly', icon: 'loop' },
        ...(overlaps[c.name]?.some(fixable)
          ? [{ v: 'fix', label: 'Fix overlaps', icon: 'wand' }]
          : []),
        { v: 'inplace', label: 'In place', icon: 'crosshair' },
        { sep: true },
        { v: 'rename', label: 'Rename', icon: 'pencil' },
        { v: 'delete', label: 'Delete', icon: 'trash', danger: true },
      ],
      (v) => {
        if (v.startsWith('role:')) onRole(v.slice(5), c.name);
        else if (v === 'timeline') onTimeline(c.name);
        else if (v === 'editable')
          onClipTool(
            { t: 'clipKeys', name: c.name },
            `Make ${c.name} editable`,
          );
        else if (v.startsWith('speed:'))
          onClipTool(
            { t: 'clipSpeed', name: c.name, speed: Number(v.slice(6)) },
            `${c.name} at ${v.slice(6)}×`,
          );
        else if (v === 'loop')
          onClipTool({ t: 'clipLoop', name: c.name }, `Loop ${c.name}`);
        else if (v === 'fix')
          onClipTool(
            { t: 'clipFix', name: c.name },
            `Fix ${c.name}’s overlaps`,
          );
        else if (v === 'inplace')
          onClipTool({ t: 'clipInPlace', name: c.name }, `${c.name} in place`);
        else if (v === 'rename') setRenaming(c.name);
        else if (v === 'delete') onDelete(c.name);
      },
    );
  // Motions with overlaps the fix can move: two or more get Fix all. One Fix
  // has had a go at already (still there after it) shows them without it.
  const toFix = clips.filter(
    (c) => !c.userData?.fixed && overlaps[c.name]?.some(fixable),
  );
  // A long list searched and grouped.
  const long = clips.length >= LONG;
  const byName = new Map(clips.map((c) => [c.name, c]));
  const groups = long
    ? clipGroups([...byName.keys()], {
        q,
        first: ROLES.map((r) => roles[r.id]).filter((n) => byName.has(n)),
      })
    : [];
  const row = (c) => {
    const on = playing === c.name;
    const role = roleOf[c.name];
    const words = clipLabel(c.name);
    return (
      <div
        key={c.name}
        role="listitem"
        className={'m3-clip' + (on ? ' on' : '')}
        // Played on the model while the pointer is over it (not a touch: a tap plays it).
        onPointerEnter={(e) =>
          e.pointerType === 'mouse' && !on && !locked && onPreview?.(c.name)
        }
        onPointerLeave={() => onPreview?.(null)}
      >
        <button
          type="button"
          className="m3-clip-play"
          aria-label={on && !paused ? `Pause ${words}` : `Play ${words}`}
          disabled={locked}
          onClick={() => (on ? onPause(!paused) : onPlayClip(c.name))}
        >
          <Icon name={on && !paused ? 'pause' : 'play'} />
        </button>
        {renaming === c.name ? (
          <input
            className="m3-rename"
            autoFocus
            defaultValue={c.name}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => {
              const to = e.currentTarget.value.trim();
              setRenaming(null);
              if (to && to !== c.name) onRename(c.name, to);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setRenaming(null);
              }
            }}
          />
        ) : (
          <span
            className="m3-clip-name"
            onDoubleClick={() => !locked && setRenaming(c.name)}
          >
            {long && <Icon name={clipIcon(c.name)} />}
            <span className="lv-ellipsis">{words}</span>
          </span>
        )}
        {role && (
          <span className="m3-role">
            {ROLES.find((r) => r.id === role).label}
          </span>
        )}
        <small className="m3-len">{clipLength(c)}</small>
        <button
          type="button"
          className="fz-ib"
          aria-label={`More for ${words}`}
          aria-haspopup="menu"
          disabled={locked}
          onClick={(e) => clipMenu(e, c)}
        >
          <Icon name="dots" />
        </button>
        {/* Where it goes through itself or the floor (overlaps.js),
            deepest first, and the fix. */}
        {overlaps[c.name]?.length > 0 && (
          <p className="m3-clip-warn">
            <Icon name="warn" />
            <span>
              {sentence(overlapWords(overlaps[c.name][0]))}
              {overlaps[c.name].length > 1 &&
                ` · ${overlaps[c.name].length - 1} more`}
            </span>
            {!c.userData?.fixed && overlaps[c.name].some(fixable) && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={locked}
                onClick={() =>
                  onClipTool(
                    { t: 'clipFix', name: c.name },
                    `Fix ${c.name}’s overlaps`,
                  )
                }
              >
                Fix
              </button>
            )}
          </p>
        )}
        {on && (
          <input
            className="m3-scrub"
            type="range"
            min="0"
            max={c.duration || 1}
            step="0.01"
            value={Math.min(time, c.duration || 1)}
            style={{
              '--v': `${(Math.min(time, c.duration || 1) / (c.duration || 1)) * 100}%`,
            }}
            aria-label={`Time in ${words}`}
            onChange={(e) => onSeek(+e.target.value)}
          />
        )}
      </div>
    );
  };
  return (
    <div className="m3-panel m3-motion">
      <Section
        title={
          <>
            Animations <span className="m3-count">{clips.length}</span>
          </>
        }
        actions={
          toFix.length > 1 ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={locked}
              onClick={() => onClipTool({ t: 'motionFix' }, 'Fix every motion')}
            >
              <Icon name="wand" />
              Fix all
            </button>
          ) : null
        }
      >
        {!clips.length && (
          <p className="m3-note">
            {rigged
              ? 'It has a skeleton but no motions yet.'
              : 'No animations yet. Add the four Play needs, or any from Meshy’s library.'}
          </p>
        )}
        {clips.length > 0 && !canPlay && (
          <p className="m3-note">
            Play needs an Idle and a Walk: add them below.
          </p>
        )}
        {long && (
          <label className="m3-add-search m3-clip-search">
            <Icon name="search" />
            <input
              type="search"
              placeholder={`Search ${clips.length} motions`}
              aria-label="Search motions"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && q) {
                  e.stopPropagation();
                  setQ('');
                }
              }}
            />
          </label>
        )}
        {long ? (
          groups.length ? (
            groups.map((g) => (
              <div
                key={g.kind}
                className="m3-clips"
                role="list"
                aria-label={KIND_WORDS[g.kind]}
              >
                <h4 className="m3-clip-h">
                  {KIND_WORDS[g.kind]}{' '}
                  <span className="m3-count">{g.names.length}</span>
                </h4>
                {g.names.map((n) => row(byName.get(n)))}
              </div>
            ))
          ) : (
            <p className="m3-note">No motions match “{q.trim()}”.</p>
          )
        ) : (
          <div className="m3-clips" role="list">
            {clips.map(row)}
          </div>
        )}
        <div className="m3-acts">
          <button
            type="button"
            className="btn btn-sm"
            disabled={locked}
            onClick={onNewClip}
          >
            <Icon name="diamond" />
            New keyed clip
          </button>
          {clips.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={locked}
              onClick={() => onTimeline(playing || clips[0].name)}
            >
              <Icon name="clapper" />
              Timeline
            </button>
          )}
        </div>
        {playing && (
          <button
            type="button"
            className="btn btn-sm btn-plain"
            onClick={onStop}
          >
            <Icon name="undo" />
            Stop, back to its pose
          </button>
        )}
      </Section>
      {/* Every clip played and looked at (clipReview.js). */}
      {review && clips.length > 0 && (
        <ClipReview review={review} locked={locked} />
      )}
      {/* The pose and blend shapes (PosePanel.jsx). */}
      {top}
      <Section title="Add motions">
        <div className="m3-chips" role="group" aria-label="Motions to add">
          {PLAY_ACTIONS.map((id, i) => (
            <button
              key={id}
              type="button"
              className="chip"
              aria-pressed={actions.includes(id)}
              disabled={locked}
              onClick={() => toggle(id)}
            >
              {actions.includes(id) && <Icon name="check" />}
              {ROLES[i].label}
            </button>
          ))}
          {actions
            .filter((id) => !PLAY_ACTIONS.includes(id))
            .map((id) => (
              <button
                key={id}
                type="button"
                className="chip"
                aria-pressed="true"
                disabled={locked}
                onClick={() => toggle(id)}
              >
                <Icon name="check" />
                {name(id)}
              </button>
            ))}
          <button
            type="button"
            className="chip"
            aria-expanded={more}
            disabled={locked}
            onClick={() => setMore((m) => !m)}
          >
            <Icon name={more ? 'chev-u' : 'plus'} />
            {more ? 'Close the library' : 'More from the library'}
          </button>
        </div>
        {more && (
          <div className="m3-lib" ref={libRef}>
            <MotionPicker
              value={actions}
              chips={false}
              max={MAX_RUN_ACTIONS}
              each={priceOf('animate', [0]) - priceOf('animate', [])}
              onChange={setActions}
            />
          </div>
        )}
        <div className="m3-acts">
          {rigged && (
            <button
              type="button"
              className="btn btn-sm m3-run"
              disabled={locked || !codeNames.length}
              onClick={() => onCodeMotions(codeNames)}
            >
              <Icon name="code" />
              {`Make ${codeNames.length === 1 ? codeNames[0] : codeNames.length || ''} by code`}
              <span className="m3-price is-free">Free</span>
            </button>
          )}
          <RunButton
            kind="animate"
            credits={priceOf('animate', actions)}
            label={
              rigged
                ? 'With Meshy'
                : rigLive
                  ? `Add ${actions.length === 1 ? name(actions[0]) : `${actions.length} motions`}`
                  : `Rig and add ${actions.length === 1 ? name(actions[0]) : actions.length}`
            }
            why={whyNotRun('animate', priceOf('animate', actions))}
            busy={busyOn('animate', null)}
            onRun={() =>
              startRun({ kind: 'animate', actions, names: actions.map(name) })
            }
          />
        </div>
        <p className="m3-note">
          {rigged &&
            'By code: made in a moment from this skeleton, free, and yours to tweak with the agent. Meshy’s are motion-captured and more natural. '}
          {rigLive
            ? 'Meshy keeps this character’s rig for a while, so more motions cost less.'
            : rerig
              ? 'Meshy rigs it anew first, and its new skeleton can’t play the animations it has now, so these take their place.'
              : 'For characters with two arms and two legs. Meshy rigs it first, then adds the motions; its rig is kept three days.'}
        </p>
      </Section>
      <CreatureSection
        rigged={rigged}
        locked={locked}
        startRun={startRun}
        busyOn={busyOn}
        whyNotRun={whyNotRun}
        priceOf={priceOf}
        RunButton={RunButton}
      />
      <Section
        id="words"
        title="Motion from words"
        summary="Meshy, paid"
        open={false}
      >
        <textarea
          className="m3-words"
          rows={2}
          maxLength={MOTION_WORDS_MAX}
          placeholder="e.g. a tired walk, dragging the left foot"
          value={words}
          disabled={locked}
          onChange={(e) => setWords(e.target.value)}
        />
        <div className="m3-acts">
          <label className="m3-secs">
            <span className="vh">Length</span>
            <select
              value={seconds}
              disabled={locked}
              onChange={(e) => setSeconds(+e.target.value)}
            >
              {SECONDS.map((s) => (
                <option key={s} value={s}>
                  {s} s
                </option>
              ))}
            </select>
          </label>
          <RunButton
            kind="motion"
            credits={priceOf('motion')}
            label={rigLive ? 'Make it' : 'Rig and make it'}
            why={
              whyNotRun('motion', priceOf('motion')) ||
              (!words.trim() ? 'Say what the motion is first' : null)
            }
            busy={busyOn('motion', null)}
            onRun={() =>
              startRun({ kind: 'motion', prompt: words.trim(), seconds })
            }
          />
        </div>
        {rerig && (
          <p className="m3-note">
            Rigged anew too, so this motion takes the place of the animations it
            has now. Add Idle, Walk, Run and Jump above first to keep a full
            set.
          </p>
        )}
      </Section>
      {rigged && clips.length > 1 && (
        <Section
          id="layer"
          title="Layer motions"
          summary="One over another"
          open={false}
        >
          <p className="m3-note">
            One motion over another on part of the body, as a new clip: a walk
            with an upper-body wave.
          </p>
          <label className="m3-pick">
            <span>Base</span>
            <select
              className="input"
              value={layer.base || clips[0].name}
              disabled={locked}
              onChange={(e) =>
                setLayer((l) => ({ ...l, base: e.target.value }))
              }
            >
              {clips.map((c) => (
                <option key={c.name} value={c.name}>
                  {clipLabel(c.name)}
                </option>
              ))}
            </select>
          </label>
          <label className="m3-pick">
            <span>Over it</span>
            <select
              className="input"
              value={layer.over || clips[1].name}
              disabled={locked}
              onChange={(e) =>
                setLayer((l) => ({ ...l, over: e.target.value }))
              }
            >
              {clips.map((c) => (
                <option key={c.name} value={c.name}>
                  {clipLabel(c.name)}
                </option>
              ))}
            </select>
          </label>
          <label className="m3-pick">
            <span>On the</span>
            <select
              className="input"
              value={layer.mask}
              disabled={locked}
              onChange={(e) =>
                setLayer((l) => ({ ...l, mask: e.target.value }))
              }
            >
              {Object.entries(MASKS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="m3-pick">
            <span>As</span>
            <select
              className="input"
              value={layer.mode}
              disabled={locked}
              onChange={(e) =>
                setLayer((l) => ({ ...l, mode: e.target.value }))
              }
            >
              <option value="override">In place of the base</option>
              <option value="additive">Added to the base</option>
            </select>
          </label>
          <div className="m3-acts">
            <button
              type="button"
              className="btn btn-sm"
              disabled={
                locked ||
                (layer.base || clips[0].name) === (layer.over || clips[1].name)
              }
              onClick={() => {
                const base = layer.base || clips[0].name;
                const over = layer.over || clips[1].name;
                onClipTool(
                  {
                    t: 'clipLayer',
                    base,
                    over,
                    mask: layer.mask,
                    mode: layer.mode,
                  },
                  `Layer ${over} over ${base}`,
                );
              }}
            >
              <Icon name="layers" />
              Make the layered clip
            </button>
          </div>
        </Section>
      )}
      {rigged && models.length > 0 && (
        <Section
          id="retarget"
          title="From another model"
          summary="Its motions on this rig"
          open={false}
        >
          <p className="m3-note">
            Bring a motion from another rigged model in your library: it plays
            on this skeleton by its bones’ roles, whatever the rig.
          </p>
          <label className="m3-pick">
            <span>Model</span>
            <select
              className="input"
              value={from.id}
              disabled={locked}
              onChange={(e) => pickModel(e.target.value)}
            >
              <option value="">Pick a model</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name.replace(/\.glb$/i, '')}
                </option>
              ))}
            </select>
          </label>
          {from.busy && <p className="m3-note">Opening it…</p>}
          {from.error && <p className="m3-note">{from.error}</p>}
          {from.clips?.length > 0 && (
            <div className="m3-styles" role="group" aria-label="Its motions">
              {from.clips.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="m3-chip"
                  disabled={locked}
                  onClick={() => onRetarget(from.id, n)}
                >
                  {clipLabel(n)}
                </button>
              ))}
            </div>
          )}
        </Section>
      )}
    </div>
  );
}

/** Motion › Review: every clip held at five moments from one camera, its
    concept beside them, frames with something wrong outlined, and what's
    wrong in each (clipReview.js). `review`: { now, run, busy, fresh }. */
function ClipReview({ review, locked }) {
  const { now, run, busy, fresh } = review;
  const bad = now?.rows.filter((r) => r.lines.length).length || 0;
  return (
    <Section
      id="clip-review"
      title="Review"
      summary={
        busy
          ? 'Playing every clip…'
          : !now
            ? 'Not reviewed'
            : bad
              ? `${bad} with problems`
              : 'Nothing found'
      }
      open={!!now}
    >
      <p className="m3-note">
        Plays every clip at five moments from one camera
        {now?.concept ? ', beside its concept' : ''}, and marks where it goes
        through itself or the floor, or stretches out of shape.
      </p>
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy || locked}
          onClick={run}
        >
          {busy ? <span className="spin" /> : <Icon name="play" />}
          {now ? 'Review again' : 'Review every clip'}
        </button>
      </div>
      {now && (
        <>
          {!fresh && (
            <p className="m3-note">The model changed since: review it again.</p>
          )}
          <a
            className="m3-concept-review"
            href={now.url}
            target="_blank"
            rel="noreferrer"
            aria-label="Open the review"
          >
            <img
              src={now.url}
              alt="Every clip at five moments, from one camera"
            />
          </a>
          <ul className="m3-concept-lines">
            {now.rows.map((r) => (
              <li key={r.name}>
                <b>
                  {r.name}
                  {r.lines.length
                    ? ` · ${r.lines.length} found`
                    : ' · nothing found'}
                </b>
                {r.lines.length > 0 && <small>{r.lines.join('; ')}</small>}
              </li>
            ))}
          </ul>
          {now.more > 0 && (
            <p className="m3-note">
              {now.more} more {now.more === 1 ? 'clip isn’t' : 'clips aren’t'}{' '}
              in it: it shows the first {now.rows.length}.
            </p>
          )}
        </>
      )}
    </Section>
  );
}
