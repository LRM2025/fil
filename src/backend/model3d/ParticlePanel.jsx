import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import {
  ColorWell,
  Num,
  Pick,
  Section,
  Seg,
  Slide,
  Toggle,
} from './controls.jsx';
import {
  PARTICLE_AIMS,
  PARTICLE_BLENDS,
  PARTICLE_COLOR_BY,
  PARTICLE_FORCES,
  PARTICLE_FORCES_MOST,
  PARTICLE_FROM,
  PARTICLE_LOOKS,
  PARTICLE_PLAYS,
  PARTICLE_PRESET_ORDER,
  PARTICLE_PRESETS,
  PARTICLE_RUNS,
  particlesOf,
} from './particleKinds.js';
import { particleThumbs } from './particleThumbs.js';

/* Part › Particles (particleKinds.js): a preset, then its look, its colours,
   how many, how long, how large, how fast, how wide, what pulls on them; the
   rest under More: when they flow, where from, how they change as they age,
   the air, the floor and the forces from other parts. The view shows them as
   they change; Play shows those that go once, or wait, again. */

const COUNTS = { 1: '1', 2: '2', 3: '3' };
const HERE = '';

export function ParticleSection({
  id,
  one,
  root,
  rows,
  locked,
  run,
  preview,
  settle,
  particles,
  choosePicture,
}) {
  const p = particlesOf(root)[id] || null;
  const emitter = !!one.userData.emitter;
  const [more, setMore] = useState(false);
  const thumbs = useMemo(() => particleThumbs(), []);
  const set = (patch) => preview({ t: 'particles', id, particles: patch });
  const commit = (patch, label) =>
    run([{ t: 'particles', id, particles: patch }], label);
  const slide = (k, label, min, max, step) => (
    <Slide
      key={k}
      label={label}
      value={p[k]}
      min={min}
      max={Math.max(max, p[k])}
      step={step}
      disabled={locked}
      onPreview={(v) => set({ [k]: v })}
      onCommit={settle}
    />
  );
  const pick = (k, label, options, name) => (
    <Pick
      key={k}
      label={label}
      value={p[k]}
      options={options}
      disabled={locked}
      onPick={(v) => commit({ [k]: v }, name || label)}
    />
  );
  const seg = (k, label, options) => (
    <Seg
      key={k}
      label={label}
      value={p[k]}
      options={options}
      disabled={locked}
      onPick={(v) => commit({ [k]: v }, label)}
    />
  );
  const colorAt = (i, v) => p.colors.map((c, j) => (j === i ? v : c));
  // How many there are of them now and then, for the button.
  const [going, setGoing] = useState(false);
  const watch = useRef(0);
  useEffect(() => {
    clearInterval(watch.current);
    if (!p) return setGoing(false);
    watch.current = setInterval(() => setGoing(!!particles()?.busy(id)), 250);
    return () => clearInterval(watch.current);
  }, [id, !!p, particles]);
  const from = emitter
    ? Object.fromEntries(
        Object.entries(PARTICLE_FROM).filter(([k]) => k !== 'surface'),
      )
    : PARTICLE_FROM;
  const parts = {
    [HERE]: emitter ? 'This emitter' : 'This part',
    ...Object.fromEntries(
      rows.filter((r) => r.id !== id).map((r) => [r.id, r.name]),
    ),
  };
  const setForce = (i, patch, label) =>
    commit(
      { forces: p.forces.map((f, j) => (j === i ? { ...f, ...patch } : f)) },
      label,
    );
  return (
    <Section
      id={emitter ? undefined : 'part-particles'}
      title="Particles"
      summary={
        p ? PARTICLE_PRESETS[p.preset]?.label || PARTICLE_LOOKS[p.look] : 'None'
      }
      open={emitter}
      actions={
        p ? (
          <button
            type="button"
            className="fz-ib"
            aria-label={going ? 'Stop' : 'Play'}
            data-tip={going ? 'Stop' : 'Play'}
            onClick={() => particles()?.play(id, going ? 'clear' : 'play')}
          >
            <Icon name={going ? 'pause' : 'play'} />
          </button>
        ) : null
      }
    >
      <div
        className="m3-presets m3-particle-presets"
        role="radiogroup"
        aria-label="Particles"
      >
        {!emitter && (
          <button
            type="button"
            role="radio"
            aria-checked={!p}
            disabled={locked}
            onClick={() =>
              p &&
              run(
                [{ t: 'particles', id, particles: null }],
                'Take off particles',
              )
            }
          >
            <i style={{ background: '#c9cacf' }} />
            <span>None</span>
          </button>
        )}
        {PARTICLE_PRESET_ORDER.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={p?.preset === k}
            disabled={locked}
            onClick={() =>
              p?.preset !== k &&
              commit({ preset: k }, `Particles: ${PARTICLE_PRESETS[k].label}`)
            }
          >
            <i
              style={{
                background: thumbs[k]
                  ? `center / cover url(${thumbs[k]})`
                  : '#111217',
              }}
            />
            <span>{PARTICLE_PRESETS[k].label}</span>
          </button>
        ))}
      </div>
      {p && (
        <>
          {pick('look', 'Look', PARTICLE_LOOKS)}
          {seg('blend', 'Blend', PARTICLE_BLENDS)}
          <Seg
            label="Colours"
            value={String(p.colors.length)}
            options={COUNTS}
            disabled={locked}
            onPick={(v) =>
              commit(
                {
                  colors: Array.from(
                    { length: +v },
                    (_, i) => p.colors[i] || p.colors[p.colors.length - 1],
                  ),
                },
                'Colours',
              )
            }
          />
          {p.colors.map((c, i) => (
            <ColorWell
              key={i}
              label={['First', 'Second', 'Third'][i]}
              value={c}
              disabled={locked}
              onPreview={(v) => set({ colors: colorAt(i, v) })}
              onCommit={settle}
            />
          ))}
          {p.from === 'picture' && (
            <div className="m3-pick">
              <span>Picture</span>
              <button
                type="button"
                className="btn btn-sm m3-file"
                disabled={locked || !choosePicture}
                onClick={(e) =>
                  choosePicture(e.currentTarget, (picture) =>
                    commit({ picture }, 'Particles’ picture'),
                  )
                }
              >
                <Icon name="image" />
                <span>{p.picture?.name || 'Choose a picture…'}</span>
              </button>
            </div>
          )}
          {p.from === 'picture' && (
            <Toggle
              label="Its picture’s colours"
              on={p.colorBy === 'picture'}
              disabled={locked}
              onFlip={() =>
                commit(
                  { colorBy: p.colorBy === 'picture' ? 'life' : 'picture' },
                  'Picture’s colours',
                )
              }
            />
          )}
          {p.colors.length > 1 &&
            !(p.from === 'picture' && p.colorBy === 'picture') &&
            seg('colorBy', 'Colours go', PARTICLE_COLOR_BY)}
          {slide('scale', 'Scale', 0.05, 5, 0.01)}
          {slide('rate', 'A second', 0, 500, 1)}
          {(p.run !== 'always' || p.burst > 0) &&
            slide('burst', 'At once', 0, 1000, 10)}
          {slide('life', 'Life', 0.1, 10, 0.05)}
          {slide('size', 'Size', 0.002, 1, 0.002)}
          {slide('speed', 'Speed', 0, 10, 0.01)}
          {p.aim !== 'any' && slide('spread', 'Spread', 0, 180, 1)}
          {slide('gravity', 'Gravity', -6, 6, 0.01)}
          {slide('swirl', 'Swirl', 0, 4, 0.01)}
          {(p.from === 'picture' || p.home > 0) &&
            slide('home', 'Come back', 0, 12, 0.05)}
          <button
            type="button"
            className="m3-more"
            aria-expanded={more}
            onClick={() => setMore((o) => !o)}
          >
            <Icon name={more ? 'chev-d' : 'chev-r'} />
            When, where from, and what moves them
          </button>
          {more && (
            <>
              {seg('run', 'Flow', PARTICLE_RUNS)}
              {p.run !== 'always' && slide('duration', 'For', 0, 10, 0.05)}
              {p.run === 'loop' && slide('gap', 'Then wait', 0, 10, 0.05)}
              {seg('play', 'Starts', PARTICLE_PLAYS)}
              {p.play === 'start' &&
                !p.warm &&
                slide('delay', 'After', 0, 10, 0.05)}
              {p.run === 'always' && p.play === 'start' && (
                <Toggle
                  label="Already flowing as it opens"
                  on={p.warm}
                  disabled={locked}
                  onFlip={() => commit({ warm: !p.warm }, 'Already flowing')}
                />
              )}
              {pick('from', 'From', from, 'Where from')}
              {p.from === 'picture' && (
                <Num
                  label="Width"
                  value={p.area[0]}
                  step={0.1}
                  disabled={locked}
                  onCommit={(v) =>
                    commit(
                      { area: [Math.max(0, v), p.area[1], p.area[2]] },
                      'Picture’s width',
                    )
                  }
                />
              )}
              {p.from !== 'point' &&
                p.from !== 'surface' &&
                p.from !== 'picture' && (
                  <div className="m3-vec">
                    <span>Area</span>
                    {[
                      'X',
                      ...(p.from === 'box' || p.from === 'sphere' ? ['Y'] : []),
                      'Z',
                    ].map((axis) => {
                      const i = 'XYZ'.indexOf(axis);
                      return (
                        <Num
                          key={axis}
                          label={axis}
                          value={p.area[i]}
                          step={0.1}
                          disabled={locked}
                          onCommit={(v) =>
                            commit(
                              {
                                area: p.area.map((a, j) =>
                                  j === i ? Math.max(0, v) : a,
                                ),
                              },
                              'Area',
                            )
                          }
                        />
                      );
                    })}
                  </div>
                )}
              {pick('aim', 'Way', PARTICLE_AIMS, 'Which way')}
              {slide('speedVary', 'Speed ±', 0, 1, 0.01)}
              {slide('lifeVary', 'Life ±', 0, 1, 0.01)}
              {slide('sizeVary', 'Size ±', 0, 1, 0.01)}
              {slide('sizeEnd', 'Size at end', 0, 6, 0.01)}
              {(p.look === 'spark' || p.look === 'drop') &&
                slide('stretch', 'Stretch', 0, 30, 0.1)}
              {slide('opacity', 'Opacity', 0, 1, 0.01)}
              {slide('fadeIn', 'Fade in', 0, 1, 0.01)}
              {slide('fadeOut', 'Fade out', 0, 1, 0.01)}
              {p.blend === 'add' && slide('glow', 'Glow', 0, 8, 0.01)}
              {slide('drag', 'Air', 0, 12, 0.01)}
              {p.swirl > 0 && slide('swirlScale', 'Swirl size', 0.05, 20, 0.05)}
              {slide('spin', 'Spin', 0, 24, 0.01)}
              {p.from !== 'picture' &&
                p.home === 0 &&
                slide('home', 'Come back', 0, 12, 0.05)}
              <div className="m3-vec">
                <span>Wind</span>
                {['X', 'Y', 'Z'].map((axis, i) => (
                  <Num
                    key={axis}
                    label={axis}
                    value={p.wind[i]}
                    step={0.1}
                    disabled={locked}
                    onCommit={(v) =>
                      commit(
                        { wind: p.wind.map((a, j) => (j === i ? v : a)) },
                        'Wind',
                      )
                    }
                  />
                ))}
              </div>
              <Toggle
                label="They land on the floor"
                on={p.floor}
                disabled={locked}
                onFlip={() => commit({ floor: !p.floor }, 'Land on the floor')}
              />
              <Toggle
                label="They hit parts"
                on={p.hit}
                disabled={locked}
                onFlip={() => commit({ hit: !p.hit }, 'Hit parts')}
              />
              {(p.floor || p.hit) && slide('bounce', 'Bounce', 0, 1, 0.01)}
              {p.forces.map((f, i) => (
                <div key={i} className="m3-action">
                  <div className="m3-action-h">
                    <Pick
                      label="Force"
                      value={f.kind}
                      options={PARTICLE_FORCES}
                      disabled={locked}
                      onPick={(v) => setForce(i, { kind: v }, 'Force')}
                    />
                    <button
                      type="button"
                      className="fz-ib"
                      aria-label="Remove force"
                      data-tip="Remove"
                      disabled={locked}
                      onClick={() =>
                        commit(
                          { forces: p.forces.filter((_, j) => j !== i) },
                          'Remove force',
                        )
                      }
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                  <Pick
                    label="Around"
                    value={f.part || HERE}
                    options={parts}
                    disabled={locked}
                    onPick={(v) =>
                      setForce(i, { part: v || undefined }, 'Force')
                    }
                  />
                  <Slide
                    label="Strength"
                    value={f.strength}
                    min={0}
                    max={Math.max(20, f.strength)}
                    step={0.05}
                    disabled={locked}
                    onPreview={(v) =>
                      set({
                        forces: p.forces.map((x, j) =>
                          j === i ? { ...x, strength: v } : x,
                        ),
                      })
                    }
                    onCommit={settle}
                  />
                  <Slide
                    label="Reach"
                    value={f.reach}
                    min={0}
                    max={Math.max(20, f.reach)}
                    step={0.05}
                    disabled={locked}
                    onPreview={(v) =>
                      set({
                        forces: p.forces.map((x, j) =>
                          j === i ? { ...x, reach: v } : x,
                        ),
                      })
                    }
                    onCommit={settle}
                  />
                </div>
              ))}
              {p.forces.length < PARTICLE_FORCES_MOST && (
                <button
                  type="button"
                  className="m3-more"
                  disabled={locked}
                  onClick={() =>
                    commit(
                      {
                        forces: [
                          ...p.forces,
                          { kind: 'pull', strength: 2, reach: 0 },
                        ],
                      },
                      'Add force',
                    )
                  }
                >
                  <Icon name="plus" />
                  Add a force
                </button>
              )}
              <button
                type="button"
                className="m3-more"
                disabled={locked}
                onClick={() =>
                  commit(
                    {
                      seed:
                        (p.seed % 99998) + 1 + Math.floor(Math.random() * 999),
                    },
                    'Another try',
                  )
                }
              >
                <Icon name="dice" />
                Another try
              </button>
            </>
          )}
        </>
      )}
    </Section>
  );
}
