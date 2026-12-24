import { useState } from 'react';
import { Pick, Section, Seg } from './controls.jsx';
import { RETOPO_FACES, RETOPO_QUAD_MOST, UPSCALES } from './runs.js';

/* Tripo's tools in the 3D editor (runs.js has what each makes and costs):
   Retopology and Upscale textures under Part, for a part or the whole
   model, and Rig an animal under Motion. Each is a paid run, its price on
   its button (`RunButton`, `priceOf`), started with `startRun`. */

const MESH = { quad: 'Quads', tri: 'Triangles' };

/** Retopology: a clean mesh of quads or triangles at a polycount, its
    textures baked on, in place of part `part` (null: the whole model). */
export function RetopoSection({
  part,
  skinned,
  locked,
  startRun,
  busyOn,
  whyNotRun,
  priceOf,
  RunButton,
}) {
  const [mesh, setMesh] = useState('quad');
  const [faces, setFaces] = useState('auto');
  const quad = mesh === 'quad';
  // Quads go up to 10,000 faces, triangles to 20,000.
  const options = Object.fromEntries(
    Object.entries(RETOPO_FACES)
      .filter(([, n]) => !quad || n == null || n <= RETOPO_QUAD_MOST)
      .map(([k, n]) => [
        k,
        n ? `${n.toLocaleString('en-US')} faces` : 'Tripo chooses',
      ]),
  );
  const pick = Object.hasOwn(options, faces) ? faces : 'auto';
  const credits = priceOf('retopo', [], { quad });
  return (
    <Section
      id="retopo"
      title="Retopology"
      summary="Tripo, a clean mesh"
      open={false}
    >
      <p className="m3-note">
        Made again as a clean mesh to animate, sculpt or put in a game, its
        textures baked onto it.
        {skinned && !part
          ? ' It comes back without its rig and motions: rig it again after.'
          : ''}
      </p>
      <Seg
        label="Mesh"
        value={mesh}
        options={MESH}
        disabled={locked}
        onPick={setMesh}
      />
      <Pick
        label="Faces"
        value={pick}
        options={options}
        disabled={locked}
        onPick={setFaces}
      />
      <div className="m3-acts">
        <RunButton
          kind="retopo"
          credits={credits}
          why={whyNotRun('retopo', credits)}
          busy={busyOn('retopo', part)}
          onRun={() =>
            startRun({ kind: 'retopo', part, quad, faces: RETOPO_FACES[pick] })
          }
        />
      </div>
    </Section>
  );
}

/** Upscale textures: made again sharper (HD or 8K Ultra) from four renders
    of it, so it keeps its look, in place of part `part` (null: the whole
    model). A rigged model's surface comes back without its rig, so that
    says so and points to Repaint. */
export function UpscaleSection({
  part,
  skinned,
  locked,
  startRun,
  busyOn,
  whyNotRun,
  priceOf,
  RunButton,
}) {
  const [quality, setQuality] = useState('hd');
  const credits = priceOf('upscale', [], { quality });
  const rigged = skinned && !part;
  return (
    <Section
      id="upscale"
      title="Upscale textures"
      summary="Tripo, HD or 8K"
      open={false}
    >
      <p className="m3-note">
        {rigged
          ? 'Tripo makes its surface again, so it would come back without its rig and motions. Upscale it before rigging, or repaint it under Scene › Style to keep them.'
          : 'Its textures made again sharper by Tripo, matching how it looks from four sides.'}
      </p>
      <Seg
        label="Quality"
        value={quality}
        options={Object.fromEntries(
          Object.entries(UPSCALES).map(([k, u]) => [k, u.label]),
        )}
        disabled={locked}
        onPick={setQuality}
      />
      <div className="m3-acts">
        <RunButton
          kind="upscale"
          credits={credits}
          why={
            rigged
              ? 'It’s rigged: upscaling would lose its rig and motions'
              : whyNotRun('upscale', credits)
          }
          busy={busyOn('upscale', part)}
          onRun={() => startRun({ kind: 'upscale', part, quality })}
        />
      </div>
    </Section>
  );
}

/** Rig an animal: Tripo finds its body type (four legs, wings, a snake's
    body, fins, six or eight legs), rigs it and adds its walk. */
export function CreatureSection({
  rigged,
  startRun,
  busyOn,
  whyNotRun,
  priceOf,
  RunButton,
}) {
  const credits = priceOf('creature');
  return (
    <Section
      id="creature"
      title="Rig an animal"
      summary="Tripo, with its walk"
      open={false}
    >
      <p className="m3-note">
        For four-legged animals, birds, snakes, fish, spiders and insects: Tripo
        finds its body type, rigs it and adds its walk.{' '}
        {rigged
          ? 'Its skeleton and motions now give way to the new ones.'
          : 'For a character with two arms and two legs, Meshy’s motions above fit better.'}
      </p>
      <div className="m3-acts">
        <RunButton
          kind="creature"
          label="Rig and add its walk"
          credits={credits}
          why={whyNotRun('creature', credits)}
          busy={busyOn('creature', null)}
          onRun={() => startRun({ kind: 'creature', part: null })}
        />
      </div>
    </Section>
  );
}
