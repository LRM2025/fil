import { useRef, useState } from 'react';
import { Vector3 } from 'three';
import { Icon, useUI } from '../ui.jsx';
import { Num, Pick, Section, Seg, Slide, Toggle } from './controls.jsx';
import {
  CHANGE_TESTS,
  DRAG_ALONG,
  DRAG_AXES,
  IF_JOINS,
  IF_OPS,
  IFS_MOST,
  SET_HOWS,
  shownValue,
  soundNames,
  VAR_KINDS,
  varName,
  varsOf,
  VARS_MOST,
} from './logic.js';
import {
  ACTION_KINDS,
  EVENT_KINDS,
  eventsOf,
  REPEATS,
  signalName,
  STATE_EASES,
  STATES_MOST,
  statesOf,
  TIMELINE_MODES,
} from './states.js';
import { hasKeys, MAIN, timelinesOf } from './timeline.js';
import { TEXT_MODES, textsOf } from './textKinds.js';
import { VIDEO_MODES, videosOf } from './videoKinds.js';
import { PARTICLE_MODES, particlesOf } from './particleKinds.js';
import {
  normalPhysics,
  physicsActionWords,
  PUSH_DIRS,
} from './physicsKinds.js';
import { worldBox } from './scene.js';
import { EasePick } from './CurveEditor.jsx';

/* The picked part's states and interactions (Part › States, Part ›
   Interactions; states.js, interact.js). Base is the part as it is; a
   state picked here shows on the part, and moving, turning, sizing,
   recolouring or hiding it then changes that state. An interaction says
   when (hover, click, press, a key, scroll, the start, following the
   cursor, the page saying a name, a variable changing, a drag) and what
   happens (a state, a motion, one of the scene's timelines played, a
   camera, a link, telling the page a name, a sound, a variable set),
   only if its conditions hold (else its other actions). Those names are
   what a site's code hears and says to the scene (filScene.js on,
   trigger). Part › Variables keeps the scene's variables (logic.js). */

// A first state for an interaction added to a part that has none: a small
// change to start from, named for it.
const FIRST = {
  hover: { name: 'Hover', lift: 0.1, grow: 1.05 },
  click: { name: 'Clicked', grow: 1.15 },
  press: { name: 'Pressed', grow: 0.92 },
  key: { name: 'Up', lift: 0.3 },
  scroll: { name: 'Scrolled', turn: [0, 360, 0] },
  start: { name: 'Float', lift: 0.08 },
  page: { name: 'Shown', grow: 1.1 },
  change: { name: 'Changed', grow: 1.1 },
};
// A first variable, for a part's first interaction that needs one.
const FIRST_VAR = { t: 'varSet', name: 'score', kind: 'number', start: 0 };
// What the scene itself does, on no part: as it starts, on a key, when its
// page says a name, as a variable changes.
const SCENE_KINDS = ['start', 'key', 'page', 'change'];
/** The parts interaction `e`'s actions act on. */
const targetsOf = (e) =>
  [...e.actions, ...(e.else || [])]
    .flatMap((a) =>
      a.do === 'state' ||
      a.do === 'text' ||
      a.do === 'video' ||
      a.do === 'particles'
        ? [a.part || e.part]
        : a.do === 'sound' && a.from
          ? [a.from]
          : [],
    )
    .filter(Boolean);
/** A first thing for a scene-wide interaction to do: tell the page. */
const sceneAction = (kind, variable) => ({
  do: 'emit',
  name: signalName(
    kind === 'change'
      ? `${variable} changed`
      : kind === 'key'
        ? 'key pressed'
        : kind === 'page'
          ? 'heard'
          : 'started',
  ),
});
const secs = (s) =>
  s >= 60
    ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
    : `${Math.round(s * 10) / 10} s`;
const SET_FOR = {
  number: ['set', 'add', 'subtract'],
  text: ['set', 'add'],
  bool: ['set', 'toggle'],
};

/** A value of a variable of kind `kind`: a number, words, or yes or no. */
function ValueField({ kind, value, label = 'Value', locked, set }) {
  if (kind === 'bool')
    return (
      <Seg
        label={label}
        value={value === true || value === 'true' ? 'yes' : 'no'}
        options={{ yes: 'Yes', no: 'No' }}
        disabled={locked}
        onPick={(v) => set(v === 'yes')}
      />
    );
  if (kind === 'text')
    return (
      <label className="m3-pick">
        <span>{label}</span>
        <input
          key={String(value ?? '')}
          className="input"
          defaultValue={value ?? ''}
          maxLength={200}
          disabled={locked}
          onBlur={(ev) =>
            ev.currentTarget.value !== String(value ?? '') &&
            set(ev.currentTarget.value)
          }
          onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
        />
      </label>
    );
  return (
    <div className="m3-vec m3-vec1">
      <span>{label}</span>
      <Num
        label="#"
        value={Number(value) || 0}
        step={1}
        disabled={locked}
        onCommit={set}
      />
    </div>
  );
}

/** An interaction's conditions: a variable, how it compares and a value
    on a row each, all or any of them. */
function Conditions({ e, vars, locked, set }) {
  const kindOf = (name) => vars.find((v) => v.name === name)?.kind || 'number';
  const put = (i, patch) =>
    set({ if: e.if.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  return (
    <div className="m3-ifs">
      <div className="m3-ifs-h">
        <b>Only if</b>
        {e.if.length > 1 && (
          <div className="seg m3-seg" role="group" aria-label="Which must hold">
            {Object.entries(IF_JOINS).map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={(e.join || 'and') === v}
                disabled={locked}
                onClick={() => set({ join: v })}
              >
                {l}
              </button>
            ))}
          </div>
        )}
      </div>
      {e.if.map((c, i) => {
        const kind = kindOf(c.variable);
        const ops =
          kind === 'number' ? IF_OPS : { '=': IF_OPS['='], '!=': IF_OPS['!='] };
        return (
          <div key={i} className="m3-if">
            <select
              className="input"
              aria-label="Variable"
              value={c.variable}
              disabled={locked}
              onChange={(ev) =>
                put(i, {
                  variable: ev.target.value,
                  value:
                    vars.find((v) => v.name === ev.target.value)?.start ?? 0,
                })
              }
            >
              {vars.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
            <select
              className="input"
              aria-label="Is"
              value={c.op}
              disabled={locked}
              onChange={(ev) => put(i, { op: ev.target.value })}
            >
              {Object.entries(ops).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            {kind === 'bool' ? (
              <select
                className="input"
                aria-label="Value"
                value={c.value === true || c.value === 'true' ? 'yes' : 'no'}
                disabled={locked}
                onChange={(ev) => put(i, { value: ev.target.value === 'yes' })}
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            ) : (
              <input
                key={String(c.value)}
                className="input"
                aria-label="Value"
                defaultValue={String(c.value ?? '')}
                inputMode={kind === 'number' ? 'decimal' : 'text'}
                disabled={locked}
                onBlur={(ev) => {
                  const raw = ev.currentTarget.value;
                  const v = kind === 'number' ? Number(raw) || 0 : raw;
                  if (v !== c.value) put(i, { value: v });
                }}
                onKeyDown={(ev) =>
                  ev.key === 'Enter' && ev.currentTarget.blur()
                }
              />
            )}
            <button
              type="button"
              className="fz-ib"
              aria-label="Remove condition"
              data-tip="Remove"
              disabled={locked}
              onClick={() => set({ if: e.if.filter((_, k) => k !== i) })}
            >
              <Icon name="x" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** A sound's volume, shown as it moves and kept once let go. */
function VolumeSlide({ value, locked, set }) {
  const [draft, setDraft] = useState(null);
  return (
    <Slide
      label="Volume"
      value={draft ?? value}
      min={0}
      max={1}
      step={0.01}
      disabled={locked}
      onPreview={setDraft}
      onCommit={() => draft !== null && (set(draft), setDraft(null))}
    />
  );
}

/** A name the page and the scene share, typed in (shown as code has it). */
function SignalField({ label, value, note, locked, set }) {
  return (
    <>
      <label className="m3-pick">
        <span>{label}</span>
        <input
          key={value}
          className="input"
          defaultValue={value}
          placeholder="open-checkout"
          maxLength={40}
          spellCheck={false}
          disabled={locked}
          onBlur={(ev) => {
            const v = signalName(ev.currentTarget.value);
            if (v && v !== value) set(v);
            else ev.currentTarget.value = value;
          }}
          onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
        />
      </label>
      <p className="m3-note">{note}</p>
    </>
  );
}

export function StatesSection({ one, root, stateEdit, onEdit, run, locked }) {
  const id = one.userData.fid;
  const list = statesOf(root)[id] || [];
  const editing =
    stateEdit?.id === id ? list.find((s) => s.id === stateEdit.state) : null;
  const add = () => {
    const step = run(
      [{ t: 'stateAdd', id, name: `State ${list.length + 1}` }],
      'Add state',
    );
    const made = step?.count ? (statesOf(root)[id] || []).at(-1) : null;
    if (made) onEdit({ id, state: made.id });
  };
  return (
    <Section
      id="states"
      title="States"
      summary={list.length ? list.map((s) => s.name).join(', ') : 'Base only'}
      actions={
        list.length < STATES_MOST && (
          <button
            type="button"
            className="fz-ib"
            aria-label="Add state"
            data-tip="Add state"
            disabled={locked}
            onClick={add}
          >
            <Icon name="plus" />
          </button>
        )
      }
    >
      <div className="m3-statechips" role="group" aria-label="States">
        <button
          type="button"
          aria-pressed={!editing}
          disabled={locked}
          onClick={() => onEdit(null)}
        >
          Base
        </button>
        {list.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={editing?.id === s.id}
            disabled={locked}
            onClick={() =>
              onEdit(editing?.id === s.id ? null : { id, state: s.id })
            }
          >
            {s.name}
          </button>
        ))}
      </div>
      {editing ? (
        <>
          <p className="m3-note">
            Editing {editing.name}: move, turn, size, recolour or hide it here
            and in the view. Base is how it starts.
          </p>
          <div className="m3-staterow">
            <input
              key={editing.id}
              className="input m3-statename"
              defaultValue={editing.name}
              aria-label="State name"
              maxLength={40}
              disabled={locked}
              onBlur={(e) => {
                const name = e.currentTarget.value.trim();
                if (name && name !== editing.name)
                  run(
                    [{ t: 'stateSet', id, state: editing.id, name }],
                    'Rename state',
                  );
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
            <button
              type="button"
              className="fz-ib"
              aria-label="Delete state"
              data-tip="Delete"
              disabled={locked}
              onClick={() => {
                onEdit(null);
                run([{ t: 'stateDel', id, state: editing.id }], 'Delete state');
              }}
            >
              <Icon name="trash" />
            </button>
          </div>
        </>
      ) : list.length ? (
        <p className="m3-note">
          Pick a state to change how the part looks in it.
        </p>
      ) : (
        <p className="m3-note">
          Other ways this part can be: raised, open, glowing. Add one, then add
          an interaction that goes to it.
        </p>
      )}
    </Section>
  );
}

/** One action's fields. */
function ActionFields({
  a,
  e,
  parts,
  root,
  clips,
  cameras,
  locked,
  set,
  remove,
  chooseSound,
  hear,
  needVar,
}) {
  const here = useRef(null);
  const partId = a.part || e.part || '';
  const vars = varsOf(root);
  const kindOf = (name) => vars.find((v) => v.name === name)?.kind || 'number';
  const states = statesOf(root)[partId] || [];
  // A name to tell the page, from what set it off ("click-button").
  const told =
    signalName(
      `${e.on === 'page' ? 'after' : e.on} ${e.part ? parts[e.part] || '' : ''}`,
    ) || 'done';
  // A timeline to play: one waiting to be played first (the first plays as it opens).
  const timelines = timelinesOf(root);
  const firstTimeline = (
    timelines.find((t) => t.id !== MAIN && hasKeys(t)) ||
    timelines.find((t) => t.id !== MAIN) ||
    timelines[0]
  ).id;
  const plays =
    a.do === 'timeline' && (a.mode === 'play' || a.mode === 'reverse');
  // Texts with an animation to play: this part first, if it's one.
  const animated = Object.keys(textsOf(root));
  const firstText = animated.includes(e.part) ? e.part : animated[0] || e.part;
  // Parts showing a video: this part first, if it's one.
  const shown = Object.keys(videosOf(root));
  const firstVideo = shown.includes(e.part) ? e.part : shown[0] || e.part;
  // Parts giving off particles: this part first, if it's one.
  const sprays = Object.keys(particlesOf(root));
  // Undone (the pointer leaving, a second click, a key let go): played back.
  const undone = ['hover', 'press'].includes(e.on) || e.toggle || e.hold;
  const pick = (v) => {
    // A sound is picked first; a variable to set is the first there is (one made if none).
    if (v === 'sound')
      return chooseSound?.(here.current, (spec) =>
        set({
          do: 'sound',
          ...spec,
          volume: undefined,
          loop: undefined,
          from: undefined,
        }),
      );
    if (v === 'set')
      return vars.length
        ? set({
            do: 'set',
            variable: vars[0].name,
            how:
              vars[0].kind === 'bool'
                ? 'toggle'
                : vars[0].kind === 'number'
                  ? 'add'
                  : 'set',
            value: vars[0].kind === 'number' ? 1 : undefined,
          })
        : needVar({ do: 'set', variable: 'score', how: 'add', value: 1 });
    set({
      do: v,
      ...(v === 'state'
        ? { part: partId, state: states[0]?.id || 'base' }
        : v === 'emit'
          ? { name: a.name && signalName(a.name) ? signalName(a.name) : told }
          : v === 'timeline'
            ? { timeline: firstTimeline, mode: 'play', repeat: 'once' }
            : v === 'text'
              ? { part: firstText, mode: 'in' }
              : v === 'video'
                ? { part: firstVideo, mode: 'play' }
                : v === 'silence'
                  ? { src: undefined }
                  : v === 'push'
                    ? {
                        part: e.on === 'area' ? 'player' : partId,
                        dir: 'up',
                        speed: 3,
                      }
                    : v === 'restart'
                      ? { part: e.on === 'area' ? 'player' : undefined }
                      : {}),
    });
  };
  const sounds = soundNames(eventsOf(root));
  // What a Push can move: a part that moves, or the player.
  const phys = normalPhysics(root.userData.fil?.physics);
  const pushable = (pid) =>
    pid === 'player' ||
    pid === phys.player?.part ||
    phys.bodies[pid]?.body === 'dynamic';
  return (
    <div className="m3-action" ref={here}>
      <div className="m3-action-h">
        <Pick
          label="Do"
          value={a.do}
          options={ACTION_KINDS}
          disabled={locked}
          onPick={pick}
        />
        <button
          type="button"
          className="fz-ib"
          aria-label="Remove action"
          data-tip="Remove"
          disabled={locked}
          onClick={remove}
        >
          <Icon name="x" />
        </button>
      </div>
      {a.do === 'state' && (
        <>
          <Pick
            label="Part"
            value={partId}
            options={parts}
            disabled={locked}
            onPick={(v) =>
              set({
                part: v,
                state: (statesOf(root)[v] || [])[0]?.id || 'base',
              })
            }
          />
          <Pick
            label="State"
            value={a.state}
            options={{
              base: 'Base',
              ...Object.fromEntries(states.map((s) => [s.id, s.name])),
            }}
            disabled={locked}
            onPick={(v) => set({ state: v })}
          />
          <div className="m3-vec m3-vec1">
            <span>Duration</span>
            <Num
              label="s"
              value={a.duration}
              step={0.1}
              disabled={locked}
              onCommit={(n) => set({ duration: n })}
            />
          </div>
          <div className="m3-vec m3-vec1">
            <span>Delay</span>
            <Num
              label="s"
              value={a.delay}
              step={0.1}
              disabled={locked}
              onCommit={(n) => set({ delay: n })}
            />
          </div>
          <EasePick
            label="Ease"
            value={a.ease}
            options={STATE_EASES}
            disabled={locked}
            onPick={(v) => set({ ease: v })}
          />
          {e.on === 'start' && (
            <Pick
              label="Repeat"
              value={a.repeat}
              options={REPEATS}
              disabled={locked}
              onPick={(v) => set({ repeat: v })}
            />
          )}
        </>
      )}
      {a.do === 'clip' && (
        <>
          <Pick
            label="Motion"
            value={a.name}
            options={Object.fromEntries(clips.map((c) => [c, c]))}
            disabled={locked || !clips.length}
            onPick={(v) => set({ name: v })}
          />
          <Toggle
            label="Loop"
            on={a.loop}
            disabled={locked}
            onFlip={(v) => set({ loop: v })}
          />
        </>
      )}
      {a.do === 'timeline' && (
        <>
          <Pick
            label="Timeline"
            value={a.timeline}
            options={Object.fromEntries(timelines.map((t) => [t.id, t.name]))}
            disabled={locked}
            onPick={(v) => set({ timeline: v })}
          />
          <Pick
            label="What"
            value={a.mode}
            options={TIMELINE_MODES}
            disabled={locked}
            onPick={(v) =>
              set({
                mode: v,
                ...(v === 'play' || v === 'reverse'
                  ? { repeat: a.repeat || 'once' }
                  : {}),
              })
            }
          />
          {plays && (
            <>
              <Pick
                label="Repeat"
                value={a.repeat}
                options={REPEATS}
                disabled={locked}
                onPick={(v) => set({ repeat: v })}
              />
              {a.repeat !== 'once' && (
                <div className="m3-vec m3-vec1">
                  <span>Times</span>
                  <Num
                    label="×"
                    value={a.count || 0}
                    step={1}
                    disabled={locked}
                    onCommit={(n) =>
                      set({ count: n >= 1 ? Math.round(n) : undefined })
                    }
                  />
                </div>
              )}
              <div className="m3-vec m3-vec1">
                <span>Delay</span>
                <Num
                  label="s"
                  value={a.delay || 0}
                  step={0.1}
                  disabled={locked}
                  onCommit={(n) => set({ delay: n })}
                />
              </div>
            </>
          )}
          {!hasKeys(timelines.find((t) => t.id === a.timeline)) && (
            <p className="m3-note">
              That timeline has no keys yet: open it in the Timeline and key
              what it does.
            </p>
          )}
          {plays && a.repeat !== 'once' && (
            <p className="m3-note">
              {a.count
                ? `${a.repeat === 'yoyo' ? 'There and back' : 'Through'} ${a.count} time${a.count === 1 ? '' : 's'}.`
                : 'Times 0 plays it forever.'}
            </p>
          )}
          {plays && undone && (
            <p className="m3-note">
              It plays back to where it started as{' '}
              {e.on === 'hover'
                ? 'the pointer leaves'
                : e.on === 'press'
                  ? 'the press lets go'
                  : e.hold
                    ? 'the key lets go'
                    : 'it’s clicked again'}
              .
            </p>
          )}
        </>
      )}
      {a.do === 'text' && (
        <>
          <Pick
            label="Text"
            value={partId}
            options={Object.fromEntries(
              (animated.includes(partId) ? animated : [partId, ...animated])
                .filter(Boolean)
                .map((t) => [t, parts[t] || 'a part']),
            )}
            disabled={locked || !animated.length}
            onPick={(v) => set({ part: v })}
          />
          <Seg
            label="What"
            value={a.mode}
            options={TEXT_MODES}
            disabled={locked}
            onPick={(v) => set({ mode: v })}
          />
          {!animated.includes(partId) && (
            <p className="m3-note">
              Give a text part an animation first: Part › Text animation.
            </p>
          )}
          {undone && animated.includes(partId) && (
            <p className="m3-note">
              Its letters go back {a.mode === 'in' ? 'out' : 'in'} as{' '}
              {e.on === 'hover'
                ? 'the pointer leaves'
                : e.on === 'press'
                  ? 'the press lets go'
                  : e.hold
                    ? 'the key lets go'
                    : 'it’s clicked again'}
              .
            </p>
          )}
        </>
      )}
      {a.do === 'video' && (
        <>
          <Pick
            label="Video"
            value={partId}
            options={Object.fromEntries(
              (shown.includes(partId) ? shown : [partId, ...shown])
                .filter(Boolean)
                .map((t) => [t, parts[t] || 'a part']),
            )}
            disabled={locked || !shown.length}
            onPick={(v) => set({ part: v })}
          />
          <Seg
            label="What"
            value={a.mode}
            options={VIDEO_MODES}
            disabled={locked}
            onPick={(v) => set({ mode: v })}
          />
          {!shown.includes(partId) && (
            <p className="m3-note">
              Give a part a video first: Part › Video, or Add › Video.
            </p>
          )}
          {a.mode === 'stop' && (
            <p className="m3-note">Stop pauses it back on its first frame.</p>
          )}
          {undone && shown.includes(partId) && a.mode !== 'stop' && (
            <p className="m3-note">
              It {a.mode === 'play' ? 'pauses' : 'plays on'} as{' '}
              {e.on === 'hover'
                ? 'the pointer leaves'
                : e.on === 'press'
                  ? 'the press lets go'
                  : e.hold
                    ? 'the key lets go'
                    : 'it’s clicked again'}
              .
            </p>
          )}
        </>
      )}
      {a.do === 'particles' && (
        <>
          <Pick
            label="From"
            value={partId}
            options={Object.fromEntries(
              (sprays.includes(partId) ? sprays : [partId, ...sprays])
                .filter(Boolean)
                .map((t) => [t, parts[t] || 'A part']),
            )}
            disabled={locked}
            onPick={(v) => set({ part: v })}
          />
          <Seg
            label="What"
            value={a.mode}
            options={PARTICLE_MODES}
            disabled={locked}
            onPick={(v) => set({ mode: v })}
          />
          {!sprays.includes(partId) && (
            <p className="m3-note">
              Give a part particles first: Part › Particles, or Add › Particles.
            </p>
          )}
          {a.mode === 'stop' && (
            <p className="m3-note">
              Those in the air finish. Clear takes them all away at once.
            </p>
          )}
          {sprays.includes(partId) &&
            a.mode === 'play' &&
            particlesOf(root)[partId].play === 'start' && (
              <p className="m3-note">
                They’re already going as the scene opens: set them to start When
                asked, under More in Part › Particles.
              </p>
            )}
          {undone && sprays.includes(partId) && a.mode !== 'clear' && (
            <p className="m3-note">
              They {a.mode === 'play' ? 'stop' : 'start again'} as{' '}
              {e.on === 'hover'
                ? 'the pointer leaves'
                : e.on === 'press'
                  ? 'it’s let go'
                  : 'it’s undone'}
              .
            </p>
          )}
        </>
      )}
      {a.do === 'push' && (
        <>
          <Pick
            label="Push"
            value={a.part || e.part}
            options={{
              ...(e.part ? { [e.part]: parts[e.part] || 'This part' } : {}),
              player: 'The player',
              ...parts,
            }}
            disabled={locked}
            onPick={(v) => set({ part: v })}
          />
          <Pick
            label="Way"
            value={Array.isArray(a.dir) ? 'own' : a.dir}
            options={
              Array.isArray(a.dir)
                ? { own: `[${a.dir.join(', ')}]`, ...PUSH_DIRS }
                : PUSH_DIRS
            }
            disabled={locked}
            onPick={(v) => v !== 'own' && set({ dir: v })}
          />
          <div className="m3-vec m3-vec1">
            <span>Speed</span>
            <Num
              unit="m/s"
              value={a.speed}
              step={0.5}
              disabled={locked}
              onCommit={(n) => set({ speed: n })}
            />
          </div>
          {!pushable(a.part || e.part) && (
            <p className="m3-note">
              Only a part that moves (Physics › Moves) or the player can be
              pushed.
            </p>
          )}
        </>
      )}
      {a.do === 'restart' && (
        <Pick
          label="What"
          value={a.part || ''}
          options={{ '': 'Everything', player: 'The player', ...parts }}
          disabled={locked}
          onPick={(v) => set({ part: v || undefined })}
        />
      )}
      {a.do === 'camera' && (
        <Pick
          label="Camera"
          value={a.camera}
          options={Object.fromEntries(cameras.map((c) => [c.id, c.name]))}
          disabled={locked || !cameras.length}
          onPick={(v) => set({ camera: v })}
        />
      )}
      {a.do === 'camera' && e.on === 'scroll' && (
        <p className="m3-note">
          As the page scrolls, the view goes from where it starts through each
          camera here in turn.
        </p>
      )}
      {a.do === 'emit' && (
        <SignalField
          label="Name"
          value={a.name}
          note={`The page’s code hears it: view.on('${a.name}', …)`}
          locked={locked}
          set={(v) => set({ name: v })}
        />
      )}
      {a.do === 'sound' && (
        <>
          <div className="m3-video-file">
            <Icon name="music" />
            <span className="lv-ellipsis">{a.name}</span>
            {a.duration ? <small>{secs(a.duration)}</small> : null}
            <button
              type="button"
              className="fz-ib"
              aria-label="Hear it"
              data-tip="Hear it"
              disabled={!hear}
              onClick={() => hear?.(a)}
            >
              <Icon name="play" />
            </button>
            <button
              type="button"
              className="fz-ib"
              aria-label="Replace sound"
              data-tip="Replace"
              disabled={locked || !chooseSound}
              onClick={(ev) =>
                chooseSound(ev.currentTarget, (spec) => set(spec))
              }
            >
              <Icon name="rotate-cw" />
            </button>
          </div>
          <VolumeSlide
            value={a.volume ?? 1}
            locked={locked}
            set={(v) => set({ volume: v })}
          />
          <Toggle
            label="Loop"
            on={!!a.loop}
            disabled={locked}
            onFlip={(v) => set({ loop: v || undefined })}
          />
          <Pick
            label="From"
            value={a.from || ''}
            options={{ '': 'Everywhere', ...parts }}
            disabled={locked}
            onPick={(v) => set({ from: v || undefined })}
          />
          {a.from && (
            <p className="m3-note">
              Heard from {parts[a.from] || 'that part'}: louder near it, and
              from its side.
            </p>
          )}
          {a.loop && e.on === 'start' && (
            <p className="m3-note">
              A background sound. On its page it comes in with the first tap or
              click, as browsers ask.
            </p>
          )}
          {a.loop && undone && (
            <p className="m3-note">
              It stops as{' '}
              {e.on === 'hover'
                ? 'the pointer leaves'
                : e.on === 'press'
                  ? 'the press lets go'
                  : e.hold
                    ? 'the key lets go'
                    : 'it’s clicked again'}
              .
            </p>
          )}
        </>
      )}
      {a.do === 'silence' && (
        <Pick
          label="Which"
          value={a.src || ''}
          options={{ '': 'Every sound', ...sounds }}
          disabled={locked}
          onPick={(v) => set({ src: v || undefined })}
        />
      )}
      {a.do === 'set' && (
        <>
          <Pick
            label="Variable"
            value={a.variable}
            options={Object.fromEntries(vars.map((v) => [v.name, v.name]))}
            disabled={locked}
            onPick={(v) =>
              set({
                variable: v,
                how: SET_FOR[kindOf(v)].includes(a.how) ? a.how : 'set',
                value: vars.find((x) => x.name === v)?.start,
              })
            }
          />
          <Pick
            label="How"
            value={a.how}
            options={Object.fromEntries(
              SET_FOR[kindOf(a.variable)].map((k) => [
                k,
                kindOf(a.variable) === 'text' && k === 'add'
                  ? 'Add to its end'
                  : SET_HOWS[k],
              ]),
            )}
            disabled={locked}
            onPick={(v) =>
              set({
                how: v,
                ...(v === 'toggle'
                  ? { value: undefined }
                  : v !== 'set' &&
                      kindOf(a.variable) === 'number' &&
                      a.value === undefined
                    ? { value: 1 }
                    : {}),
              })
            }
          />
          {a.how !== 'toggle' && (
            <ValueField
              kind={kindOf(a.variable)}
              value={
                a.value ??
                (a.how === 'set'
                  ? vars.find((x) => x.name === a.variable)?.start
                  : 1)
              }
              label={a.how === 'set' ? 'To' : 'By'}
              locked={locked}
              set={(v) => set({ value: v })}
            />
          )}
        </>
      )}
      {a.do === 'link' && (
        <label className="m3-pick">
          <span>Link</span>
          <input
            key={a.url}
            className="input"
            defaultValue={a.url}
            placeholder="https://"
            disabled={locked}
            onBlur={(ev) =>
              ev.currentTarget.value.trim() !== a.url &&
              set({ url: ev.currentTarget.value.trim() })
            }
            onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
          />
        </label>
      )}
    </div>
  );
}

/** Part › Interactions; with no part (`one` null, nothing picked) the
    scene's own, on no part. */
export function InteractionsSection({
  one,
  root,
  rows,
  clips,
  cameras,
  run,
  locked,
  onTry,
  chooseSound,
  hear,
}) {
  const { openMenu } = useUI();
  const id = one?.userData.fid || null;
  const [open, setOpen] = useState(null);
  const all = eventsOf(root);
  const vars = varsOf(root);
  // On this part, or acting on it; with no part, the scene's own.
  const mine = all.filter((e) =>
    id ? e.part === id || targetsOf(e).includes(id) : !e.part,
  );
  const kinds = id
    ? EVENT_KINDS
    : Object.fromEntries(SCENE_KINDS.map((k) => [k, EVENT_KINDS[k]]));
  const parts = Object.fromEntries(rows.map((r) => [r.id, r.name]));
  const nameOf = (pid) => parts[pid] || 'a part';
  const stateName = (pid, sid) =>
    sid === 'base'
      ? 'Base'
      : (statesOf(root)[pid] || []).find((s) => s.id === sid)?.name ||
        'a state';
  const line = (e) => {
    const when =
      e.on === 'key'
        ? `Key ${e.key}`
        : e.on === 'page'
          ? `Page says ${e.name}`
          : e.on === 'change'
            ? `${e.variable} ${e.test === 'any' ? 'changes' : `${CHANGE_TESTS[e.test].toLowerCase()} ${shownValue(e.value)}`}`
            : EVENT_KINDS[e.on];
    if (e.on === 'follow') return [when, `up to ${e.amount}°`];
    if (e.on === 'drag' && !e.actions.length && !e.else?.length)
      return [when, DRAG_ALONG[e.along]];
    const a = e.actions[0] || e.else?.[0];
    const iff = e.if?.length
      ? `If ${e.if.map((c) => `${c.variable} ${{ '=': '=', '!=': '≠', '>': '>', '<': '<', '>=': '≥', '<=': '≤' }[c.op]} ${shownValue(c.value)}`).join(e.join === 'or' ? ' or ' : ' and ')}: `
      : '';
    const timelineName = (tid) =>
      timelinesOf(root).find((t) => t.id === tid)?.name || 'a timeline';
    const what =
      a.do === 'state'
        ? `${a.part && a.part !== id ? nameOf(a.part) + ' → ' : ''}${stateName(a.part || e.part, a.state)}`
        : a.do === 'emit'
          ? `Tell the page ${a.name}`
          : a.do === 'timeline'
            ? `${TIMELINE_MODES[a.mode] || 'Play'} ${timelineName(a.timeline)}`
            : a.do === 'text'
              ? `${nameOf(a.part || e.part)}’s letters ${a.mode}`
              : a.do === 'video'
                ? `${VIDEO_MODES[a.mode] || 'Play'} ${nameOf(a.part || e.part)}’s video`
                : a.do === 'particles'
                  ? `${PARTICLE_MODES[a.mode] || 'Start'} ${nameOf(a.part || e.part)}’s particles`
                  : a.do === 'sound'
                    ? `Play ${a.name}`
                    : a.do === 'set'
                      ? a.how === 'toggle'
                        ? `Flip ${a.variable}`
                        : a.how === 'add'
                          ? `Add ${shownValue(a.value ?? 1)} to ${a.variable}`
                          : a.how === 'subtract'
                            ? `Take ${shownValue(a.value ?? 1)} from ${a.variable}`
                            : `Set ${a.variable} to ${shownValue(a.value)}`
                      : a.do === 'push' || a.do === 'restart'
                        ? physicsActionWords(a, nameOf, e.part).replace(
                            /^./,
                            (c) => c.toUpperCase(),
                          )
                        : ACTION_KINDS[a.do];
    const more = (e.actions.length || e.else?.length || 0) - 1;
    return [when, iff + what + (more > 0 ? ` +${more}` : '')];
  };
  const add = (ev) =>
    openMenu(
      ev.currentTarget,
      Object.entries(kinds).map(([k, label]) => ({
        v: k,
        label,
        icon:
          {
            hover: 'pointer',
            click: 'mouse',
            press: 'hand',
            key: 'type',
            scroll: 'mouse',
            start: 'play',
            follow: 'crosshair',
            page: 'globe',
            change: 'variable',
            drag: 'move3d',
            collide: 'bolt',
            area: 'box-select',
          }[k] || 'plus',
      })),
      (kind) => {
        const ops = [];
        // The scene's own: on no part, telling the page to start with.
        if (!id) {
          if (kind === 'change' && !vars.length) ops.push(FIRST_VAR);
          const variable = vars[0]?.name || FIRST_VAR.name;
          ops.push({
            t: 'eventAdd',
            event: {
              on: kind,
              ...(kind === 'key' ? { key: 'Space' } : {}),
              ...(kind === 'page' ? { name: 'show' } : {}),
              ...(kind === 'change' ? { variable, test: 'any' } : {}),
              actions: [sceneAction(kind, variable)],
            },
          });
          const step = run(
            ops,
            `Add ${EVENT_KINDS[kind].toLowerCase()} interaction`,
          );
          if (step?.count) setOpen(eventsOf(root).at(-1)?.id || null);
          return;
        }
        // A drag: along the floor, about as far as it's wide; nothing to go to.
        if (kind === 'drag') {
          const size = worldBox(one).getSize(new Vector3());
          const step = run(
            [
              {
                t: 'eventAdd',
                event: {
                  on: 'drag',
                  part: id,
                  along: 'floor',
                  max: Math.round(Math.max(size.x, size.z, 0.05) * 150) / 100,
                  actions: [],
                },
              },
            ],
            'Add drag interaction',
          );
          if (step?.count) setOpen(eventsOf(root).at(-1)?.id || null);
          return;
        }
        // A variable to wait on: the first there is, or a first one made.
        if (kind === 'change' && !vars.length) ops.push(FIRST_VAR);
        let state = (statesOf(root)[id] || [])[0]?.id;
        const physical = kind === 'collide' || kind === 'area';
        // A part with no state yet gets one to go to, a small change to start from.
        if (!state && kind !== 'follow' && !physical) {
          const f = FIRST[kind];
          const tall = worldBox(one).getSize(new Vector3()).y || 1;
          ops.push({
            t: 'stateAdd',
            id,
            name: f.name,
            values: {
              ...(f.lift ? { move: [0, f.lift * tall, 0] } : {}),
              ...(f.grow ? { grow: f.grow } : {}),
              ...(f.turn ? { turn: f.turn } : {}),
            },
          });
          state = f.name;
        }
        const action =
          kind === 'follow'
            ? null
            : kind === 'collide'
              ? { do: 'push', part: id, dir: 'up', speed: 3 }
              : kind === 'area'
                ? { do: 'restart', part: 'player' }
                : {
                    do: 'state',
                    part: id,
                    state,
                    duration:
                      kind === 'scroll' ? 0 : kind === 'start' ? 1.2 : 0.35,
                    ease:
                      kind === 'start'
                        ? 'ease'
                        : kind === 'click'
                          ? 'spring'
                          : 'ease',
                    ...(kind === 'start' ? { repeat: 'yoyo' } : {}),
                  };
        ops.push({
          t: 'eventAdd',
          event: {
            on: kind,
            part: id,
            ...(kind === 'key' ? { key: 'Space' } : {}),
            ...(kind === 'page'
              ? { name: signalName(`show ${nameOf(id)}`) || 'show' }
              : {}),
            ...(kind === 'click' ? { toggle: true } : {}),
            ...(kind === 'change'
              ? { variable: vars[0]?.name || FIRST_VAR.name, test: 'any' }
              : {}),
            actions: action ? [action] : [],
          },
        });
        const step = run(
          ops,
          `Add ${EVENT_KINDS[kind].toLowerCase()} interaction`,
        );
        if (step?.count) setOpen(eventsOf(root).at(-1)?.id || null);
      },
    );
  const set = (e, patch) =>
    run([{ t: 'eventSet', id: e.id, set: patch }], 'Change interaction');
  // Its actions (`which`: its own, or its else), one changed or removed.
  const actsOf = (e, which) => (which === 'else' ? e.else || [] : e.actions);
  const setAct = (e, which, i, patch) =>
    set(e, {
      [which]: actsOf(e, which).map((x, k) =>
        k === i ? { ...x, ...patch } : x,
      ),
    });
  // A variable to set, made first when the scene has none.
  const needVar = (e, which, i) => (action) =>
    run(
      [
        FIRST_VAR,
        {
          t: 'eventSet',
          id: e.id,
          set: {
            [which]: actsOf(e, which).map((x, k) => (k === i ? action : x)),
          },
        },
      ],
      'Set a variable',
    );
  // A first condition: the first variable, at its start.
  const addIf = (e) =>
    run(
      [
        ...(vars.length ? [] : [FIRST_VAR]),
        {
          t: 'eventSet',
          id: e.id,
          set: {
            if: [
              ...(e.if || []),
              {
                variable: vars[0]?.name || FIRST_VAR.name,
                op: (vars[0]?.kind || 'number') === 'number' ? '>=' : '=',
                value:
                  vars[0]?.kind === 'bool'
                    ? true
                    : vars[0]?.kind === 'text'
                      ? ''
                      : 5,
              },
            ],
          },
        },
      ],
      'Add condition',
    );
  const actions = (e, which) =>
    actsOf(e, which).map((a, i) => (
      <ActionFields
        key={which + i}
        a={a}
        e={e}
        parts={parts}
        root={root}
        clips={clips}
        cameras={cameras}
        locked={locked}
        chooseSound={chooseSound}
        hear={hear}
        needVar={needVar(e, which, i)}
        set={(patch) => setAct(e, which, i, patch)}
        remove={() =>
          set(e, { [which]: actsOf(e, which).filter((_, k) => k !== i) })
        }
      />
    ));
  const addAction = (e, which) =>
    set(e, {
      [which]: [
        ...actsOf(e, which),
        id
          ? {
              do: 'state',
              part: id,
              state: (statesOf(root)[id] || [])[0]?.id || 'base',
            }
          : sceneAction(e.on, e.variable),
      ],
    });
  // Whether a hit or an area can happen on this part: it has physics (an area, for an area).
  const physicsOn = (e) => {
    const p = normalPhysics(root.userData.fil?.physics);
    return e.on === 'area'
      ? p.bodies[e.part]?.body === 'area'
      : !!p.bodies[e.part] || p.player?.part === e.part;
  };
  return (
    <Section
      id={id ? 'interactions' : 'scene-interactions'}
      title="Interactions"
      summary={mine.length ? mine.map((e) => line(e)[0]).join(', ') : 'None'}
      actions={
        <>
          {all.length > 0 && (
            <button
              type="button"
              className="fz-ib"
              aria-label="Preview"
              data-tip="Preview"
              data-key="⇧P"
              disabled={locked}
              onClick={onTry}
            >
              <Icon name="play" />
            </button>
          )}
          <button
            type="button"
            className="fz-ib"
            aria-label="Add interaction"
            data-tip="Add interaction"
            aria-haspopup="menu"
            disabled={locked}
            onClick={add}
          >
            <Icon name="plus" />
          </button>
        </>
      }
    >
      {!mine.length && id && (
        <p className="m3-note">
          What happens on hover, a click, a key or a scroll: it moves, opens,
          lights up, or tells the page it’s on. Try it with Preview.
        </p>
      )}
      {!id && (
        <p className="m3-note">
          {mine.length
            ? 'The scene’s own, on no part. Those on a part are under it: pick it.'
            : 'What the scene does on no part: as it starts, on a key, when its page says a name, as a variable changes. Those on a part are under it: pick it.'}
        </p>
      )}
      {mine.map((e) => {
        const [when, what] = line(e);
        const on = open === e.id;
        return (
          <div key={e.id} className={'m3-event' + (on ? ' on' : '')}>
            <button
              type="button"
              className="m3-event-h"
              aria-expanded={on}
              onClick={() => setOpen(on ? null : e.id)}
            >
              <b>{when}</b>
              <span className="lv-ellipsis">{what}</span>
              <Icon name={on ? 'chev-d' : 'chev-r'} />
            </button>
            {on && (
              <div className="m3-event-b">
                <Pick
                  label="When"
                  value={e.on}
                  options={
                    id || kinds[e.on]
                      ? kinds
                      : { ...kinds, [e.on]: EVENT_KINDS[e.on] }
                  }
                  disabled={locked}
                  onPick={(v) => {
                    const patch = {
                      on: v,
                      ...(v === 'key' && !e.key ? { key: 'Space' } : {}),
                      ...(v === 'page' && !e.name
                        ? {
                            name:
                              signalName(`show ${id ? nameOf(id) : ''}`) ||
                              'show',
                          }
                        : {}),
                      ...(v === 'change'
                        ? {
                            variable: vars[0]?.name || FIRST_VAR.name,
                            test: 'any',
                          }
                        : {}),
                      ...(v === 'drag' ? { part: id, along: 'floor' } : {}),
                    };
                    run(
                      [
                        ...(v === 'change' && !vars.length ? [FIRST_VAR] : []),
                        { t: 'eventSet', id: e.id, set: patch },
                      ],
                      'Change interaction',
                    );
                  }}
                />
                {e.on === 'change' && (
                  <>
                    <Pick
                      label="Variable"
                      value={e.variable}
                      options={Object.fromEntries(
                        vars.map((v) => [v.name, v.name]),
                      )}
                      disabled={locked}
                      onPick={(v) => set(e, { variable: v })}
                    />
                    <Pick
                      label="When it"
                      value={e.test}
                      options={
                        vars.find((v) => v.name === e.variable)?.kind ===
                        'number'
                          ? CHANGE_TESTS
                          : { any: CHANGE_TESTS.any, to: CHANGE_TESTS.to }
                      }
                      disabled={locked}
                      onPick={(v) =>
                        set(e, {
                          test: v,
                          ...(v !== 'any' && e.value === undefined
                            ? {
                                value:
                                  vars.find((x) => x.name === e.variable)
                                    ?.start ?? 0,
                              }
                            : {}),
                        })
                      }
                    />
                    {e.test !== 'any' && (
                      <ValueField
                        kind={
                          vars.find((v) => v.name === e.variable)?.kind ||
                          'number'
                        }
                        value={e.value}
                        locked={locked}
                        set={(v) => set(e, { value: v })}
                      />
                    )}
                  </>
                )}
                {e.on === 'drag' && (
                  <>
                    <Pick
                      label="Along"
                      value={e.along}
                      options={DRAG_ALONG}
                      disabled={locked}
                      onPick={(v) =>
                        set(e, {
                          along: v,
                          ...(v === 'turn'
                            ? { axis: e.axis || 'x', min: -90, max: 0 }
                            : v === 'floor' || v === 'view'
                              ? { min: undefined, max: e.max > 0 ? e.max : 0.5 }
                              : {
                                  min: -(Math.abs(e.max) || 0.5),
                                  max: Math.abs(e.max) || 0.5,
                                }),
                        })
                      }
                    />
                    {e.along === 'turn' && (
                      <Pick
                        label="About"
                        value={e.axis}
                        options={DRAG_AXES}
                        disabled={locked}
                        onPick={(v) => set(e, { axis: v })}
                      />
                    )}
                    {e.along === 'floor' || e.along === 'view' ? (
                      <div className="m3-vec m3-vec1">
                        <span>Up to</span>
                        <Num
                          label="m"
                          value={e.max}
                          step={0.05}
                          disabled={locked}
                          onCommit={(n) => set(e, { max: n })}
                        />
                      </div>
                    ) : (
                      <div className="m3-vec m3-vec2">
                        <span>From</span>
                        <Num
                          label={e.along === 'turn' ? '°' : 'm'}
                          value={e.min}
                          step={e.along === 'turn' ? 5 : 0.05}
                          disabled={locked}
                          onCommit={(n) => set(e, { min: n })}
                        />
                        <Num
                          label="to"
                          value={e.max}
                          step={e.along === 'turn' ? 5 : 0.05}
                          disabled={locked}
                          onCommit={(n) => set(e, { max: n })}
                        />
                      </div>
                    )}
                    <p className="m3-note">
                      {e.along === 'turn'
                        ? 'It turns about its pivot (Part › Pivot): put a lid’s at its hinge.'
                        : 'From where it starts.'}{' '}
                      Its actions happen as it’s let go.
                    </p>
                  </>
                )}
                {e.on === 'page' && (
                  <SignalField
                    label="Name"
                    value={e.name}
                    note={`The page’s code says it: view.trigger('${e.name}')`}
                    locked={locked}
                    set={(v) => set(e, { name: v })}
                  />
                )}
                {e.on === 'key' && (
                  <label className="m3-pick">
                    <span>Key</span>
                    <input
                      key={e.key}
                      className="input"
                      defaultValue={e.key}
                      maxLength={20}
                      disabled={locked}
                      onKeyDown={(ev) => {
                        // The key pressed names it (Space, ArrowUp, a letter).
                        if (['Tab', 'Escape', 'Enter'].includes(ev.key)) return;
                        ev.preventDefault();
                        set(e, {
                          key:
                            ev.key === ' '
                              ? 'Space'
                              : ev.key.length === 1
                                ? ev.key.toUpperCase()
                                : ev.key,
                        });
                      }}
                      readOnly
                    />
                  </label>
                )}
                {(e.on === 'click' || e.on === 'key') && (
                  <Toggle
                    label="Again goes back"
                    on={!!e.toggle}
                    disabled={locked}
                    onFlip={(v) => set(e, { toggle: v })}
                  />
                )}
                {e.on === 'key' && (
                  <Toggle
                    label="Only while held"
                    on={!!e.hold}
                    disabled={locked}
                    onFlip={(v) => set(e, { hold: v })}
                  />
                )}
                {e.on === 'follow' && (
                  <Num
                    label="Turns up to (°)"
                    value={e.amount}
                    step={5}
                    disabled={locked}
                    onCommit={(n) => set(e, { amount: n })}
                  />
                )}
                {e.on === 'collide' && (
                  <>
                    <Pick
                      label="With"
                      value={e.with || ''}
                      options={{
                        '': 'Anything',
                        ...Object.fromEntries(
                          Object.entries(parts).filter(([pid]) => pid !== id),
                        ),
                      }}
                      disabled={locked}
                      onPick={(v) => set(e, { with: v || undefined })}
                    />
                    <div className="m3-vec m3-vec1">
                      <span>At least</span>
                      <Num
                        unit="m/s"
                        value={e.speed || 0}
                        step={0.5}
                        disabled={locked}
                        onCommit={(n) => set(e, { speed: n })}
                      />
                    </div>
                  </>
                )}
                {(e.on === 'collide' || e.on === 'area') && !physicsOn(e) && (
                  <p className="m3-note">
                    {e.on === 'area'
                      ? 'Make this part an area first: Physics › Body › Area.'
                      : 'Give this part physics first: Physics › Body.'}
                  </p>
                )}
                {e.if?.length > 0 && (
                  <Conditions
                    e={e}
                    vars={vars}
                    locked={locked}
                    set={(patch) => set(e, patch)}
                  />
                )}
                {e.if?.length > 0 && e.actions.length > 0 && (
                  <p className="m3-branch">Then</p>
                )}
                {actions(e, 'actions')}
                {e.if?.length > 0 && (
                  <>
                    <div className="m3-branch-h">
                      <p className="m3-branch">Otherwise</p>
                      <button
                        type="button"
                        className="fz-ib"
                        aria-label="Add action otherwise"
                        data-tip="Add action"
                        disabled={locked}
                        onClick={() => addAction(e, 'else')}
                      >
                        <Icon name="plus" />
                      </button>
                    </div>
                    {actions(e, 'else')}
                    {!e.else?.length && (
                      <p className="m3-note">
                        Nothing, unless you add an action here.
                      </p>
                    )}
                  </>
                )}
                <div className="m3-acts">
                  {e.on !== 'follow' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={locked}
                      onClick={() => addAction(e, 'actions')}
                    >
                      <Icon name="plus" />
                      Add action
                    </button>
                  )}
                  {e.on !== 'follow' && (e.if?.length || 0) < IFS_MOST && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={locked}
                      onClick={() => addIf(e)}
                    >
                      <Icon name="plus" />
                      Condition
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={locked}
                    onClick={() =>
                      run([{ t: 'eventDel', id: e.id }], 'Delete interaction')
                    }
                  >
                    <Icon name="trash" />
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </Section>
  );
}

/** What there is to try in Preview, in a few words each. */
export function previewHints(root, nameOf) {
  const out = [];
  if (root?.userData.fil?.physics?.player?.part)
    out.push('WASD walks, Space jumps');
  for (const e of eventsOf(root)) {
    const n = e.part ? nameOf(e.part) : '';
    const hint = {
      hover: `Hover ${n}`,
      click: `Click ${n}`,
      press: `Press ${n}`,
      key: `Press ${e.key}`,
      scroll: 'Scroll',
      start: '',
      follow: 'Move the pointer',
      page: '',
      drag: `Drag ${n}`,
      area: `Walk into ${n}`,
    }[e.on];
    if (hint && !out.includes(hint)) out.push(hint);
  }
  return out;
}

/** Part › Variables: the scene's variables (logic.js), each a name, a kind
    and where it starts; interactions set them, wait on them and ask about
    them, and a text shows one where its words say {name}. */
export function VariablesSection({ root, run, locked }) {
  const vars = varsOf(root);
  const add = () => {
    let n = vars.length + 1;
    const names = new Set(vars.map((v) => v.name));
    let name = names.has('score') ? `value_${n}` : 'score';
    while (names.has(name)) name = `value_${++n}`;
    run([{ t: 'varSet', name, kind: 'number', start: 0 }], 'Add variable');
  };
  return (
    <Section
      id="variables"
      title="Variables"
      summary={vars.length ? vars.map((v) => v.name).join(', ') : 'None'}
      open={vars.length > 0}
      actions={
        vars.length < VARS_MOST && (
          <button
            type="button"
            className="fz-ib"
            aria-label="Add variable"
            data-tip="Add variable"
            disabled={locked}
            onClick={add}
          >
            <Icon name="plus" />
          </button>
        )
      }
    >
      {vars.map((v) => (
        <div key={v.name} className="m3-var">
          <div className="m3-staterow">
            <input
              key={v.name}
              className="input m3-statename"
              defaultValue={v.name}
              aria-label="Variable name"
              maxLength={30}
              spellCheck={false}
              disabled={locked}
              onBlur={(ev) => {
                const to = varName(ev.currentTarget.value);
                if (to && to !== v.name)
                  run([{ t: 'varSet', name: v.name, to }], 'Rename variable');
                else ev.currentTarget.value = v.name;
              }}
              onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
            />
            <button
              type="button"
              className="fz-ib"
              aria-label="Delete variable"
              data-tip="Delete"
              disabled={locked}
              onClick={() =>
                run([{ t: 'varDel', name: v.name }], 'Delete variable')
              }
            >
              <Icon name="trash" />
            </button>
          </div>
          <Pick
            label="Kind"
            value={v.kind}
            options={VAR_KINDS}
            disabled={locked}
            onPick={(k) =>
              run([{ t: 'varSet', name: v.name, kind: k }], 'Variable kind')
            }
          />
          <ValueField
            kind={v.kind}
            value={v.start}
            label="Starts at"
            locked={locked}
            set={(x) =>
              run([{ t: 'varSet', name: v.name, start: x }], 'Variable start')
            }
          />
        </div>
      ))}
      <p className="m3-note">
        {vars.length
          ? `Interactions set them, wait on them and ask about them. A text shows one where its words say {${vars[0].name}}.`
          : 'Values the scene keeps as it plays: a score, a name, whether a lid is open. Interactions set them and ask about them; a text shows one as {score}.'}
      </p>
    </Section>
  );
}
