import { Icon } from '../ui.jsx';
import { Num, Pick, Section, Slide, Toggle } from './controls.jsx';
import {
  BODY_KINDS,
  BODY_SHAPES,
  normalPhysics,
  PLAYER_CAMERAS,
} from './physicsKinds.js';

/* Part › Physics (physicsKinds.js): how the part moves as the scene plays
   (it stays put, falls and is knocked over, follows its own motion, or is
   an area no one sees), its shape, mass, bounce and friction; whether it's
   the player, with the camera that follows it, its speed and its jump; and
   the scene's gravity and floor. Preview, Play and its downloaded page play it
   (physicsPlay.js). */

const NOTES = {
  off: 'It stays where it is while the scene plays, and what moves lands on it and bumps into it.',
  fixed: 'It stays put: things stand on it and bump into it.',
  dynamic:
    'It falls, rolls, bounces and is knocked over, landing on the floor and on what’s solid.',
  kinematic:
    'It moves by its own states, timelines or motion, and pushes what it meets.',
  area: 'Hidden while it plays. Give it an interaction: Player enters an area.',
};

export function PhysicsSection({
  id,
  root,
  locked,
  run,
  preview,
  settle,
  onTry,
}) {
  const phys = normalPhysics(root.userData.fil?.physics);
  const b = phys.bodies[id] || null;
  const isPlayer = phys.player?.part === id;
  const any = Object.keys(phys.bodies).length > 0 || !!phys.player;
  const kind = b?.body || 'off';
  const body = (patch, label) =>
    run([{ t: 'physics', id, body: patch }], label);
  const player = (patch, label) => run([{ t: 'player', player: patch }], label);
  // Shapes a part that moves can take: its mesh only stays put.
  const shapes =
    kind === 'fixed'
      ? BODY_SHAPES
      : Object.fromEntries(
          Object.entries(BODY_SHAPES).filter(([k]) => k !== 'mesh'),
        );
  return (
    <Section
      id="physics"
      title="Physics"
      summary={isPlayer ? 'Player' : BODY_KINDS[kind]}
      open={false}
      actions={
        any && (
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
        )
      }
    >
      {!isPlayer && (
        <>
          <Pick
            label="Body"
            value={kind}
            options={BODY_KINDS}
            disabled={locked}
            onPick={(v) =>
              body(
                v === 'off' ? null : { body: v },
                `Physics: ${BODY_KINDS[v]}`,
              )
            }
          />
          <p className="m3-note">
            {kind === 'off' && !phys.solid
              ? 'It stays as it is while the scene plays, and what moves passes through it.'
              : NOTES[kind]}
          </p>
        </>
      )}
      {b && b.body !== 'area' && (
        <>
          <Pick
            label="Shape"
            value={b.shape}
            options={shapes}
            disabled={locked}
            onPick={(v) =>
              body({ shape: v }, `Physics shape: ${BODY_SHAPES[v]}`)
            }
          />
          {b.body === 'dynamic' && (
            <div className="m3-vec m3-vec1">
              <span>Mass</span>
              <Num
                unit="kg"
                value={b.mass}
                step={0.5}
                disabled={locked}
                onCommit={(n) => body({ mass: n > 0 ? n : 0 }, 'Physics: mass')}
              />
            </div>
          )}
          {b.body === 'dynamic' && !b.mass && (
            <p className="m3-note">
              Left empty, it weighs what its size would in light wood.
            </p>
          )}
          <Slide
            label="Bounce"
            value={b.bounce}
            disabled={locked}
            onPreview={(v) =>
              preview({ t: 'physics', id, body: { bounce: v } })
            }
            onCommit={settle}
          />
          <Slide
            label="Friction"
            value={b.friction}
            max={2}
            disabled={locked}
            onPreview={(v) =>
              preview({ t: 'physics', id, body: { friction: v } })
            }
            onCommit={settle}
          />
        </>
      )}
      <Toggle
        label="The player"
        on={isPlayer}
        disabled={locked}
        onFlip={(on) =>
          player(
            on ? { part: id } : null,
            on ? 'Make it the player' : 'No player',
          )
        }
      />
      {isPlayer && (
        <>
          <p className="m3-note">
            WASD or the arrows walk it, Space jumps (as high as Jump says, in
            metres), Shift runs. On a phone, a stick and a jump button.
          </p>
          <Pick
            label="Camera"
            value={phys.player.camera}
            options={PLAYER_CAMERAS}
            disabled={locked}
            onPick={(v) =>
              player(
                { part: id, camera: v },
                `Player camera: ${PLAYER_CAMERAS[v]}`,
              )
            }
          />
          <Slide
            label="Speed"
            value={phys.player.speed}
            min={0.25}
            max={4}
            step={0.05}
            unit="×"
            disabled={locked}
            onPreview={(v) =>
              preview({ t: 'player', player: { part: id, speed: v } })
            }
            onCommit={settle}
          />
          <Slide
            label="Jump"
            value={phys.player.jump}
            min={0}
            max={5}
            step={0.05}
            disabled={locked}
            onPreview={(v) =>
              preview({ t: 'player', player: { part: id, jump: v } })
            }
            onCommit={settle}
          />
        </>
      )}
      {(b || isPlayer) && (
        <>
          <Slide
            label="Gravity"
            value={phys.gravity}
            min={0}
            max={30}
            step={0.1}
            disabled={locked}
            onPreview={(v) =>
              preview({ t: 'physicsWorld', set: { gravity: v } })
            }
            onCommit={settle}
          />
          <Toggle
            label="The floor collides"
            on={phys.floor}
            disabled={locked}
            onFlip={(on) =>
              run(
                [{ t: 'physicsWorld', set: { floor: on } }],
                on ? 'The floor collides' : 'Nothing on the floor',
              )
            }
          />
          <Toggle
            label="Everything else is solid"
            on={phys.solid}
            disabled={locked}
            onFlip={(on) =>
              run(
                [{ t: 'physicsWorld', set: { solid: on } }],
                on ? 'Everything else is solid' : 'Only physics collides',
              )
            }
          />
          <p className="m3-note">
            {phys.solid
              ? 'Parts with no physics of their own stand where they are and are bumped into. '
              : 'Only parts with physics collide. '}
            Gravity (m/s², 9.81 on Earth) and these are the whole scene’s. Try
            it with Preview.
          </p>
        </>
      )}
    </Section>
  );
}
