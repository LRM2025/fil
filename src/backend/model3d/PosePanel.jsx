import { useMemo, useState } from 'react';
import { Euler, MathUtils, Quaternion } from 'three';
import { Icon } from '../ui.jsx';
import { Num, Section, Slide } from './controls.jsx';
import { blendShapesOf, openedPose, POSES, skeletonOf } from './pose.js';
import { HAND_SHAPES, hasFingers } from './fingers.js';

/* The top of the Motion tab (pose.js): the pose a rigged model stands in,
   from presets, mirrored, or saved in its file to put on again; the
   picked bone's turn; and its blend shapes (a smile, a blink). Every
   change is a step to undo, the agent's commands the same ops. */

const MIRRORS = [
  ['left_to_right', 'Left to right'],
  ['right_to_left', 'Right to left'],
  ['flip', 'Flip'],
];
const HANDS = [
  ['both', 'Both'],
  ['left', 'Left'],
  ['right', 'Right'],
];
const roleLabel = (r) =>
  r.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

export default function PosePanel({
  root,
  rev,
  locked,
  run,
  preview,
  settle,
  bone,
  posing,
  onPoseTool,
}) {
  const [poseName, setPoseName] = useState('');
  const [shapeFilter, setShapeFilter] = useState('');
  const [hand, setHand] = useState('both');
  const sk = useMemo(() => (root ? skeletonOf(root) : null), [root, rev]);
  const shapes = useMemo(() => (root ? blendShapesOf(root) : {}), [root, rev]);
  const fingers = useMemo(() => (root ? hasFingers(root) : false), [root, rev]);
  const saved = root?.userData.fil?.poses || [];
  const b = bone && sk ? sk.byName.get(bone) : null;
  const role = b ? Object.keys(sk.roles).find((r) => sk.roles[r] === b) : null;
  const names = Object.keys(shapes).filter(
    (n) => !shapeFilter || n.toLowerCase().includes(shapeFilter.toLowerCase()),
  );
  if (!sk?.list.length && !Object.keys(shapes).length) return null;

  // The picked bone's turn as degrees about its parent's axes.
  const euler = b ? new Euler().setFromQuaternion(b.quaternion) : null;
  const turnTo = (axis, deg) => {
    const e = euler.clone();
    e[axis] = MathUtils.degToRad(deg);
    run(
      [
        {
          t: 'pose',
          bones: { [b.name]: new Quaternion().setFromEuler(e).toArray() },
        },
      ],
      `Turn ${b.name}`,
    );
  };
  const resetBone = () =>
    run([{ t: 'resetBone', bone: b.name }], `Reset ${b.name}`);
  const save = () => {
    const name = poseName.trim();
    if (!name) return;
    run([{ t: 'savePose', name }], `Save pose ${name}`);
    setPoseName('');
  };

  return (
    <>
      {sk?.list.length > 0 && (
        <Section
          id="pose"
          title="Pose"
          summary={
            saved.length ? `${saved.length} saved` : 'Presets, mirror, save'
          }
          actions={
            <button
              type="button"
              className={'btn btn-sm' + (posing ? ' btn-primary' : '')}
              aria-pressed={!!posing}
              data-key="O"
              disabled={locked}
              onClick={onPoseTool}
            >
              <Icon name="bone" />
              {posing ? 'Posing' : 'Pose bones'}
            </button>
          }
        >
          <p className="m3-note">
            {posing
              ? 'Click a joint to turn its bone with the ring. Drag the orange handles to move a hand or foot; the arm or leg bends to follow.'
              : 'Pose bones to turn them and drag hands and feet. The model saves in its pose, and its motions still play.'}
          </p>
          <div className="m3-styles" role="group" aria-label="Poses">
            <button
              type="button"
              className="m3-chip"
              disabled={locked}
              onClick={() =>
                run([{ t: 'posePreset', preset: 'rest' }], 'Pose: as opened')
              }
            >
              As opened
            </button>
            {Object.entries(POSES).map(([k, p]) => (
              <button
                key={k}
                type="button"
                className="m3-chip"
                disabled={locked}
                onClick={() =>
                  run([{ t: 'posePreset', preset: k }], `Pose: ${p.label}`)
                }
              >
                {p.label}
              </button>
            ))}
          </div>
          {fingers && (
            <div className="m3-hands">
              <div className="m3-hands-h">
                <span>Hands</span>
                <div className="seg" role="group" aria-label="Which hand">
                  {HANDS.map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={hand === k}
                      disabled={locked}
                      onClick={() => setHand(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="m3-styles" role="group" aria-label="Hand shapes">
                {Object.entries(HAND_SHAPES).map(([k, s]) => (
                  <button
                    key={k}
                    type="button"
                    className="m3-chip"
                    disabled={locked}
                    onClick={() =>
                      run(
                        [{ t: 'handPose', hand, shape: k }],
                        `Hands: ${s.label.toLowerCase()}`,
                      )
                    }
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="m3-acts" role="group" aria-label="Mirror the pose">
            {MIRRORS.map(([m, label]) => (
              <button
                key={m}
                type="button"
                className="btn btn-sm"
                disabled={locked}
                onClick={() =>
                  run(
                    [{ t: 'mirrorPose', mode: m }],
                    `Mirror pose: ${label.toLowerCase()}`,
                  )
                }
              >
                <Icon
                  name={
                    m === 'flip'
                      ? 'flip-h'
                      : m === 'left_to_right'
                        ? 'arrow-r'
                        : 'arrow-l'
                  }
                />
                {label}
              </button>
            ))}
          </div>
          {saved.length > 0 && (
            <ul className="m3-list" aria-label="Saved poses">
              {saved.map((p) => (
                <li key={p.name} className="m3-item">
                  <div className="m3-item-h">
                    <button
                      type="button"
                      className="m3-item-name"
                      disabled={locked}
                      onClick={() =>
                        run(
                          [{ t: 'posePreset', saved: p.name }],
                          `Pose: ${p.name}`,
                        )
                      }
                    >
                      <Icon name="person" />
                      <span className="lv-ellipsis">{p.name}</span>
                    </button>
                    <button
                      type="button"
                      className="fz-ib"
                      aria-label={`Delete ${p.name}`}
                      data-tip="Delete"
                      disabled={locked}
                      onClick={() =>
                        run(
                          [{ t: 'delPose', name: p.name }],
                          `Delete pose ${p.name}`,
                        )
                      }
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="m3-save-pose">
            <input
              className="input"
              placeholder="Name this pose to keep it"
              value={poseName}
              maxLength={40}
              disabled={locked}
              onChange={(e) => setPoseName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
            <button
              type="button"
              className="btn btn-sm"
              disabled={locked || !poseName.trim()}
              onClick={save}
            >
              Save pose
            </button>
          </div>
        </Section>
      )}
      {b && (
        <section className="m3-sec">
          <h3 className="lv-ellipsis">
            {b.name}
            {role && <small className="m3-role"> · {roleLabel(role)}</small>}
          </h3>
          <div className="m3-vec">
            <span>Rotation</span>
            {['x', 'y', 'z'].map((ax) => (
              <Num
                key={ax}
                label={ax.toUpperCase()}
                value={Math.round(MathUtils.radToDeg(euler[ax]) * 10) / 10}
                step={1}
                disabled={locked}
                onCommit={(n) => turnTo(ax, n)}
              />
            ))}
          </div>
          <div className="m3-acts">
            <button
              type="button"
              className="btn btn-sm"
              disabled={locked || !openedPose(root)?.[b.name]}
              onClick={resetBone}
            >
              <Icon name="undo" />
              Reset this bone
            </button>
          </div>
        </section>
      )}
      {Object.keys(shapes).length > 0 && (
        <Section
          id="shapes"
          title="Blend shapes"
          summary={`${Object.keys(shapes).length}`}
          open={false}
          className="m3-shapes"
        >
          {Object.keys(shapes).length > 8 && (
            <input
              className="input m3-filter"
              placeholder="Find a blend shape"
              value={shapeFilter}
              onChange={(e) => setShapeFilter(e.target.value)}
            />
          )}
          {names.slice(0, 80).map((n) => (
            <Slide
              key={n}
              label={n}
              value={shapes[n]}
              disabled={locked}
              onPreview={(v) =>
                preview({ t: 'morph', name: n, value: v }, `Blend shape ${n}`)
              }
              onCommit={settle}
            />
          ))}
          {!names.length && <p className="m3-note">None match.</p>}
        </Section>
      )}
    </>
  );
}
