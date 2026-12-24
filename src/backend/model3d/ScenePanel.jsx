import { useMemo, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { ColorWell, Pick, Section, Seg, Slide, Toggle } from './controls.jsx';
import {
  BACKDROPS,
  BACKGROUNDS,
  BUDGETS,
  EFFECTS,
  EFFECT_ORDER,
  GROUNDS,
  LIGHTINGS,
  LIGHT_KINDS,
  MAX_LIGHTS,
  SHADES,
  SKIES,
  STYLES,
  TONES,
} from './look.js';
import { statsOf } from './scene.js';
import { BG_SHADER_ORDER, BG_SHADERS, bgShaderParams } from './shaderKinds.js';
import { bgShaderThumbs } from './shaderThumbs.js';
import SkyPanel from './SkyPanel.jsx';
import { money } from '../../data/money.js';

/* The 3D editor's Scene tab: how the model is lit and drawn (look.js)
   and what's behind it (a studio sweep, a ground, a fill), kept in its
   file beside it and never baked into it. Every change is a step to undo
   (`patch`, or `preview` then `settle` for a slider or colour as it
   moves); the agent makes the same patches. A photographed sky (an HDRI)
   is picked in SkyPanel.jsx (`skies`: its file, sun and loading, from the
   editor). StatsSection (what it's made of against the budget of where it
   goes) shows in the Part tab. */

const LIGHT_ICON = { sun: 'sun', spot: 'bulb', point: 'spark', fill: 'cloud' };
const n = (x) => Math.round(x).toLocaleString('en-US');
const mb = (b) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(b >= 100 * 1024 * 1024 ? 0 : 1)} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;
// What a preset looks like, as a swatch: its sky and its lights' colours.
const SKY_SWATCH = {
  studio: ['#3a3b42', '#cfd0d6'],
  day: ['#4f86d6', '#dce8f5'],
  soft: ['#9ea8b8', '#f1f3f6'],
  sunset: ['#2d3170', '#ff9a5c'],
  night: ['#04071a', '#1a2550'],
  neon: ['#2a0f3a', '#120a1f'],
  none: ['#1a1a1e', '#1a1a1e'],
};
// A style, as a ball lit the way it draws one.
const SHADE_SWATCH = {
  none: 'radial-gradient(circle at 36% 30%, #e4e4e8 0, #9a9ba3 38%, #4a4b52 72%, #2a2b30 100%)',
  anime:
    'radial-gradient(circle at 50% 50%, transparent 0 54%, #1f1726 55% 58%, transparent 59%), radial-gradient(circle at 34% 30%, #ffe3ec 0 26%, #f2a7c3 27% 44%, #b9628f 45% 57%, transparent 58%), linear-gradient(#fff7fb, #f3e8f4)',
  game: 'radial-gradient(circle at 50% 50%, transparent 0 56%, #f4ead8 57%), radial-gradient(circle at 34% 28%, #ffe8b0 0, #f0a560 30%, #c4683f 50%, #6e4a73 66%), linear-gradient(#f4ead8, #f4ead8)',
  photo:
    'radial-gradient(circle at 33% 27%, #ffffff 0 4%, #e7e1d9 9%, #a49d94 30%, #4d4843 56%, #1c1a18 66%, transparent 67%), linear-gradient(#3b3733, #1e1b18)',
};
const swatchOf = (pre) => {
  // (A preset with a stage of its own: that stage's colours.)
  const [a, b] = pre.stage
    ? [pre.stage.background.color, '#3a3c46']
    : SKY_SWATCH[pre.sky] || SKY_SWATCH.studio;
  const lit = pre.lights.filter((l) => l.kind !== 'fill').map((l) => l.color);
  return `radial-gradient(circle at 70% 30%, ${lit[0] || '#ffffff'}cc 0 18%, transparent 46%), ${lit[1] ? `radial-gradient(circle at 22% 62%, ${lit[1]}aa 0 14%, transparent 40%), ` : ''}linear-gradient(${a}, ${b})`;
};

// What a style does, under its picker.
const SHADE_NOTE = {
  anime:
    'Cel shading: each material’s own colours in flat bands of light, with ink outlines and a rim light.',
  game: 'Hand-painted: soft wrapped light, softer shine and a warm bounce from below.',
  photo:
    'Its own materials, lit by a photo studio with soft shadows and ambient occlusion.',
};

/** A style made the model's own, paid (`own`, ModelEditor's): Repaint
    paints its texture in the style through its UVs, keeping its shape,
    rig and motions; Remake makes it again in the style, its proportions
    too, and rigs it, bringing its motions over. Each asked first, with its
    price and what it keeps; `check` says why a repaint can't before
    anything is spent. */
function OwnStyle({ shade, own, locked }) {
  const [asking, setAsking] = useState(null);
  const [words, setWords] = useState('');
  const [why, setWhy] = useState(null);
  const [motions, setMotions] = useState(!own.remake?.clips);
  const label = SHADES[shade].label;
  const ask = (what) => {
    setWhy(what === 'repaint' ? own.check?.() || null : null);
    setAsking(what);
  };
  const busy = own.busy || own.remake?.busy;
  if (!asking)
    return (
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm m3-run"
          disabled={locked || busy}
          onClick={() => ask('repaint')}
        >
          {own.busy ? <span className="spin" /> : <Icon name="palette" />}
          Paint it into the model…
        </button>
        {own.remake && (
          <button
            type="button"
            className="btn btn-sm m3-run"
            disabled={locked || busy}
            onClick={() => ask('remake')}
          >
            {own.remake.busy ? <span className="spin" /> : <Icon name="wand" />}
            Remake in the style…
          </button>
        )}
      </div>
    );
  const remake = asking === 'remake';
  const credits = remake ? own.remake.credits(motions) : own.credits;
  const blocked = why || (remake ? own.remake.why : own.why);
  const go = () => {
    if (remake) own.onRemake(shade, words.trim(), motions);
    else own.onRepaint(shade, words.trim());
    setAsking(null);
    setWords('');
  };
  return (
    <div
      className="m3-own"
      role="group"
      aria-label={remake ? 'Remake' : 'Repaint'}
    >
      {remake ? (
        <p className="m3-note">
          <b>Remake in {label}.</b> Nano Banana redraws it as a turnaround in
          the style, proportions and all, and Tripo models it again from that
          and rigs it
          {own.remake.clips
            ? `; its ${own.remake.clips === 1 ? 'motion is' : `${own.remake.clips} motions are`} brought onto the new skeleton`
            : ''}
          . It takes its place, saved as a new version.
        </p>
      ) : (
        <p className="m3-note">
          <b>Repaint in {label}.</b> Nano Banana redraws it from four sides in
          the style, and that’s painted onto its own texture: its shape, rig and
          motions stay as they are, and it’s saved as a new version.
        </p>
      )}
      <textarea
        className="m3-words"
        rows={2}
        maxLength={400}
        placeholder="Anything to add, e.g. silver hair, a darker cape"
        value={words}
        disabled={!!why}
        onChange={(e) => setWords(e.target.value)}
      />
      {remake && (
        <label className="dz-auto">
          <input
            type="checkbox"
            checked={motions}
            disabled={locked}
            onChange={(e) => setMotions(e.target.checked)}
          />
          Also Tripo’s idle, walk, sit and run
        </label>
      )}
      {why && <p className="m3-note">{why}</p>}
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm m3-run"
          disabled={locked || !!blocked || busy}
          data-tip={(remake ? own.remake.why : own.why) || undefined}
          onClick={go}
        >
          <Icon name={remake ? 'wand' : 'palette'} />
          {remake ? 'Remake' : 'Repaint'}
          <span className="m3-price">{money(credits)}</span>
        </button>
        <button
          type="button"
          className="btn btn-sm btn-plain"
          onClick={() => setAsking(null)}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function ScenePanel({
  look,
  locked,
  patch,
  preview,
  settle,
  own = null,
  skies = null,
}) {
  const { openMenu } = useUI();
  const [open, setOpen] = useState(null);
  const slide = (label, fields) => ({
    disabled: locked,
    onPreview: (v) => preview(fields(v), label),
    onCommit: settle,
  });
  const lit = (l, label, k, extra = {}) => ({
    label,
    value: l[k],
    ...extra,
    ...slide(l.name, (v) => ({ light: { id: l.id, [k]: v } })),
  });
  const effects = EFFECT_ORDER.filter((t) => look.effects[t]);
  const bd = look.backdrop;
  const sh = look.background.shader;
  const shading = look.background.kind === 'shader';
  // The shaders' pictures, drawn the first time they show.
  const thumbs = useMemo(() => (shading ? bgShaderThumbs() : null), [shading]);
  // A shader's colour `i` as `v`, the others as they are.
  const colorAt = (i, v) =>
    Array.from({ length: i + 1 }, (_, j) => (j === i ? v : null));

  const addLight = (e) =>
    openMenu(
      e.currentTarget,
      Object.entries(LIGHT_KINDS).map(([k, label]) => ({
        v: k,
        label,
        icon: LIGHT_ICON[k],
      })),
      (kind) => {
        // The new light opens, under the id it's about to get.
        let k = 1;
        while (look.lights.some((x) => x.id === `l${k}`)) k++;
        patch(
          { light: { add: kind } },
          `Add ${LIGHT_KINDS[kind].toLowerCase()} light`,
        );
        setOpen(`l${k}`);
      },
    );
  const addEffect = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: 'Light and lens' },
        ...EFFECT_ORDER.filter((t) => EFFECTS[t].lens).map((t) => ({
          v: t,
          label: EFFECTS[t].label,
          on: !!look.effects[t],
          disabled: !!look.effects[t],
        })),
        { sep: true },
        { h: 'Stylize' },
        ...EFFECT_ORDER.filter((t) => !EFFECTS[t].lens).map((t) => ({
          v: t,
          label: EFFECTS[t].label,
          on: !!look.effects[t],
          disabled: !!look.effects[t],
        })),
      ],
      (t) =>
        patch(
          { effect: { type: t, on: true } },
          `Add ${EFFECTS[t].label.toLowerCase()}`,
        ),
    );

  const lightCount = look.lights.filter((l) => l.on).length;
  return (
    <div className="m3-panel m3-scene">
      {/* How its surfaces take the light, drawn over its own materials:
          picking one sets the lights and effects it's made for. */}
      <Section id="style" title="Style" summary={SHADES[look.shade].label}>
        <div className="m3-presets" role="radiogroup" aria-label="Style">
          {Object.entries(SHADES).map(([k, sh]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={look.shade === k}
              disabled={locked}
              onClick={() =>
                look.shade !== k &&
                patch(
                  { shade: k },
                  k === 'none' ? 'Style: as made' : `Style: ${sh.label}`,
                )
              }
            >
              <i style={{ background: SHADE_SWATCH[k] }} />
              <span>{sh.label}</span>
            </button>
          ))}
        </div>
        {look.shade !== 'none' && (
          <p className="m3-note">{SHADE_NOTE[look.shade]}</p>
        )}
        {look.shade !== 'none' && own && (
          <OwnStyle
            key={look.shade}
            shade={look.shade}
            own={own}
            locked={locked}
          />
        )}
      </Section>

      <Section
        id="lighting"
        title="Lighting"
        summary={
          LIGHTINGS[look.lighting]?.label ||
          (look.lighting !== 'none' && SHADES[look.lighting]?.label) ||
          (look.sky === 'photo' && look.photo?.name) ||
          'Custom'
        }
      >
        <div className="m3-presets" role="radiogroup" aria-label="Lighting">
          {Object.entries(LIGHTINGS).map(([k, pre]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={look.lighting === k}
              disabled={locked}
              onClick={() => patch({ lighting: k }, `Lighting: ${pre.label}`)}
            >
              <i style={{ background: swatchOf(pre) }} />
              <span>{pre.label}</span>
            </button>
          ))}
        </div>
        <Pick
          label="Sky"
          value={look.sky}
          options={SKIES}
          disabled={locked}
          onPick={(v) => patch({ sky: v }, 'Sky')}
        />
        {look.sky === 'photo' && (
          <SkyPanel look={look} locked={locked} patch={patch} own={skies} />
        )}
        {look.sky === 'day' && (
          <>
            <Slide
              label="Sun"
              value={look.day.around}
              min={-180}
              max={180}
              step={1}
              unit="°"
              {...slide('Sun', (v) => ({ day: { around: v } }))}
            />
            <Slide
              label="Sun height"
              value={look.day.height}
              min={-5}
              max={90}
              step={1}
              unit="°"
              {...slide('Sun', (v) => ({ day: { height: v } }))}
            />
            <Slide
              label="Haze"
              value={look.day.haze}
              {...slide('Haze', (v) => ({ day: { haze: v } }))}
            />
          </>
        )}
        {look.sky !== 'none' && (
          <>
            <Slide
              label="Sky light"
              value={look.skyStrength}
              min={0}
              max={3}
              {...slide('Sky light', (v) => ({ skyStrength: v }))}
            />
            <Slide
              label="Sky turn"
              value={look.skyRotation}
              min={-180}
              max={180}
              step={1}
              unit="°"
              {...slide('Sky turn', (v) => ({ skyRotation: v }))}
            />
          </>
        )}
        <Slide
          label="Exposure"
          value={look.exposure}
          min={0.1}
          max={3}
          {...slide('Exposure', (v) => ({ exposure: v }))}
        />
        <Pick
          label="Tone"
          value={look.tone}
          options={TONES}
          disabled={locked}
          onPick={(v) => patch({ tone: v }, 'Tone mapping')}
        />
      </Section>

      <Section
        id="lights"
        title="Lights"
        summary={lightCount ? `${lightCount} on` : 'None'}
        actions={
          <button
            type="button"
            className="fz-ib"
            aria-label="Add a light"
            data-tip="Add a light"
            aria-haspopup="menu"
            disabled={locked || look.lights.length >= MAX_LIGHTS}
            onClick={addLight}
          >
            <Icon name="plus" />
          </button>
        }
      >
        {!look.lights.length && (
          <p className="m3-note">No lights: only the sky lights it.</p>
        )}
        <ul className="m3-list" aria-label="Lights">
          {look.lights.map((l) => {
            const isOpen = open === l.id;
            return (
              <li
                key={l.id}
                className={
                  'm3-item' + (isOpen ? ' open' : '') + (l.on ? '' : ' off')
                }
              >
                <div className="m3-item-h">
                  <button
                    type="button"
                    className="m3-item-name"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : l.id)}
                  >
                    <Icon name={LIGHT_ICON[l.kind]} />
                    <i className="m3-dot" style={{ background: l.color }} />
                    <span className="lv-ellipsis">{l.name}</span>
                    {l.name !== LIGHT_KINDS[l.kind] && (
                      <small>{LIGHT_KINDS[l.kind]}</small>
                    )}
                  </button>
                  <button
                    type="button"
                    className="fz-ib"
                    aria-label={
                      l.on ? `Turn ${l.name} off` : `Turn ${l.name} on`
                    }
                    data-tip={l.on ? 'Turn off' : 'Turn on'}
                    disabled={locked}
                    onClick={() =>
                      patch(
                        { light: { id: l.id, on: !l.on } },
                        l.on ? `Turn off ${l.name}` : `Turn on ${l.name}`,
                      )
                    }
                  >
                    <Icon name={l.on ? 'eye' : 'eye-off'} />
                  </button>
                </div>
                {isOpen && (
                  <div className="m3-item-b">
                    <ColorWell
                      label={l.kind === 'fill' ? 'Sky' : 'Colour'}
                      value={l.color}
                      disabled={locked}
                      onPreview={(v) =>
                        preview({ light: { id: l.id, color: v } }, l.name)
                      }
                      onCommit={settle}
                    />
                    {l.kind === 'fill' && (
                      <ColorWell
                        label="Ground"
                        value={l.ground}
                        disabled={locked}
                        onPreview={(v) =>
                          preview({ light: { id: l.id, ground: v } }, l.name)
                        }
                        onCommit={settle}
                      />
                    )}
                    <Slide
                      {...lit(l, 'Strength', 'strength', { min: 0, max: 10 })}
                    />
                    {l.kind !== 'fill' && (
                      <>
                        <Slide
                          {...lit(l, 'Around', 'around', {
                            min: -180,
                            max: 180,
                            step: 1,
                            unit: '°',
                          })}
                        />
                        <Slide
                          {...lit(l, 'Height', 'height', {
                            min: -90,
                            max: 90,
                            step: 1,
                            unit: '°',
                          })}
                        />
                      </>
                    )}
                    {(l.kind === 'spot' || l.kind === 'point') && (
                      <Slide
                        {...lit(l, 'Distance', 'distance', {
                          min: 0.5,
                          max: 12,
                          step: 0.1,
                        })}
                      />
                    )}
                    {l.kind === 'spot' && (
                      <>
                        <Slide
                          {...lit(l, 'Cone', 'angle', {
                            min: 5,
                            max: 90,
                            step: 1,
                            unit: '°',
                          })}
                        />
                        <Slide {...lit(l, 'Softness', 'softness')} />
                      </>
                    )}
                    {l.kind !== 'fill' && (
                      <Toggle
                        label="Shadows"
                        on={l.shadow}
                        disabled={locked}
                        onFlip={(v) =>
                          patch(
                            { light: { id: l.id, shadow: v } },
                            v
                              ? `Shadows from ${l.name}`
                              : `No shadows from ${l.name}`,
                          )
                        }
                      />
                    )}
                    <div className="m3-acts">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={locked}
                        onClick={() =>
                          patch(
                            { light: { id: l.id, remove: true } },
                            `Remove ${l.name}`,
                          )
                        }
                      >
                        <Icon name="trash" />
                        Remove
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      {/* What's behind and under it: a backdrop, the fill behind that, a
          shadow on the floor when there's no backdrop to catch it, the floor
          polished to mirror what stands on it, and fog low over it. */}
      <Section
        id="background"
        title="Background"
        summary={
          [
            bd.kind !== 'none' && BACKDROPS[bd.kind],
            shading
              ? BG_SHADERS[sh.type].label
              : look.background.kind !== 'none' &&
                BACKGROUNDS[look.background.kind],
            look.reflection.on && 'Reflection',
            look.fog.on && 'Fog',
          ]
            .filter(Boolean)
            .join(' · ') || 'None'
        }
      >
        <Seg
          label="Backdrop"
          value={bd.kind}
          options={{ none: 'None', sweep: 'Sweep', ground: 'Ground' }}
          disabled={locked}
          onPick={(v) =>
            patch(
              { backdrop: { kind: v } },
              v === 'none'
                ? 'No backdrop'
                : `Backdrop: ${BACKDROPS[v].toLowerCase()}`,
            )
          }
        />
        {bd.kind === 'none' ? (
          <p className="m3-note">
            A studio sweep or a ground behind and under it, in its pictures and
            renders.
          </p>
        ) : (
          <>
            <Pick
              label="Material"
              value={bd.material}
              options={Object.fromEntries(
                Object.entries(GROUNDS).map(([k, g]) => [k, g.label]),
              )}
              disabled={locked}
              onPick={(v) =>
                patch(
                  { backdrop: { material: v } },
                  `Backdrop: ${GROUNDS[v].label.toLowerCase()}`,
                )
              }
            />
            <ColorWell
              label="Colour"
              value={bd.color}
              disabled={locked}
              onPreview={(v) =>
                preview({ backdrop: { color: v } }, 'Backdrop colour')
              }
              onCommit={settle}
            />
            <Slide
              label="Size"
              value={bd.size}
              min={1.5}
              max={40}
              step={0.5}
              {...slide('Backdrop size', (v) => ({ backdrop: { size: v } }))}
            />
            {bd.kind === 'sweep' ? (
              <>
                <Slide
                  label="Depth"
                  value={bd.distance}
                  min={0.3}
                  max={10}
                  step={0.1}
                  {...slide('Backdrop wall', (v) => ({
                    backdrop: { distance: v },
                  }))}
                />
                <Slide
                  label="Height"
                  value={bd.height}
                  min={0.5}
                  max={12}
                  step={0.1}
                  {...slide('Backdrop wall', (v) => ({
                    backdrop: { height: v },
                  }))}
                />
                <Slide
                  label="Curve"
                  value={bd.curve}
                  {...slide('Backdrop curve', (v) => ({
                    backdrop: { curve: v },
                  }))}
                />
              </>
            ) : (
              <Slide
                label="Fade"
                value={bd.fade}
                {...slide('Backdrop fade', (v) => ({ backdrop: { fade: v } }))}
              />
            )}
            <Slide
              label="Turn"
              value={bd.turn}
              min={-180}
              max={180}
              step={1}
              unit="°"
              {...slide('Backdrop turn', (v) => ({ backdrop: { turn: v } }))}
            />
            {GROUNDS[bd.material].pattern && (
              <Slide
                label="Pattern"
                value={bd.tile}
                min={0.1}
                max={10}
                step={0.1}
                {...slide('Backdrop pattern', (v) => ({
                  backdrop: { tile: v },
                }))}
              />
            )}
          </>
        )}
        <Pick
          label="Fill"
          value={look.background.kind}
          options={BACKGROUNDS}
          disabled={locked}
          onPick={(v) => patch({ background: { kind: v } }, 'Background')}
        />
        {(look.background.kind === 'color' ||
          look.background.kind === 'gradient') && (
          <ColorWell
            label={look.background.kind === 'gradient' ? 'Top' : 'Colour'}
            value={look.background.color}
            disabled={locked}
            onPreview={(v) =>
              preview({ background: { color: v } }, 'Background')
            }
            onCommit={settle}
          />
        )}
        {look.background.kind === 'gradient' && (
          <ColorWell
            label="Bottom"
            value={look.background.color2}
            disabled={locked}
            onPreview={(v) =>
              preview({ background: { color2: v } }, 'Background')
            }
            onCommit={settle}
          />
        )}
        {look.background.kind === 'sky' && (
          <Slide
            label="Blur"
            value={look.background.blur}
            {...slide('Background blur', (v) => ({ background: { blur: v } }))}
          />
        )}
        {/* A shader moving behind it: a preset, its colours and settings. */}
        {shading && (
          <>
            <div className="m3-presets" role="radiogroup" aria-label="Shader">
              {BG_SHADER_ORDER.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={sh.type === k}
                  disabled={locked}
                  onClick={() =>
                    sh.type !== k &&
                    patch(
                      { background: { shader: { type: k } } },
                      `Background: ${BG_SHADERS[k].label}`,
                    )
                  }
                >
                  <i
                    style={{
                      background: thumbs?.[k]
                        ? `center / cover url(${thumbs[k]})`
                        : `linear-gradient(135deg, ${BG_SHADERS[k].colors.map(([, c]) => c).join(', ')})`,
                    }}
                  />
                  <span>{BG_SHADERS[k].label}</span>
                </button>
              ))}
            </div>
            {BG_SHADERS[sh.type].colors.map(([label], i) => (
              <ColorWell
                key={`${sh.type}${i}`}
                label={label}
                value={sh.colors[i]}
                disabled={locked}
                onPreview={(v) =>
                  preview(
                    { background: { shader: { colors: colorAt(i, v) } } },
                    `${BG_SHADERS[sh.type].label} colour`,
                  )
                }
                onCommit={settle}
              />
            ))}
            {bgShaderParams(sh.type).map((x) => (
              <Slide
                key={`${sh.type}${x.k}`}
                label={x.label}
                value={sh[x.k]}
                min={x.min}
                max={x.max}
                step={x.step}
                {...slide(
                  `${BG_SHADERS[sh.type].label} ${x.label.toLowerCase()}`,
                  (v) => ({ background: { shader: { [x.k]: v } } }),
                )}
              />
            ))}
          </>
        )}
        {bd.kind === 'none' && (
          <>
            <Toggle
              label="Floor shadow"
              on={look.floor.shadow}
              disabled={locked}
              onFlip={(v) =>
                patch(
                  { floor: { shadow: v } },
                  v ? 'Floor shadow' : 'No floor shadow',
                )
              }
            />
            {look.floor.shadow && (
              <Slide
                label="Shadow"
                value={look.floor.opacity}
                {...slide('Floor shadow', (v) => ({ floor: { opacity: v } }))}
              />
            )}
          </>
        )}
        {(look.floor.shadow || bd.kind !== 'none') &&
          !look.lights.some((l) => l.on && l.shadow) && (
            <p className="m3-note">Turn on Shadows for a light to cast one.</p>
          )}
        <Toggle
          label="Reflection"
          on={look.reflection.on}
          disabled={locked}
          onFlip={(v) =>
            patch(
              { reflection: { on: v } },
              v ? 'Floor reflection' : 'No floor reflection',
            )
          }
        />
        {look.reflection.on && (
          <>
            <Slide
              label="Strength"
              value={look.reflection.strength}
              {...slide('Reflection', (v) => ({ reflection: { strength: v } }))}
            />
            <Slide
              label="Blur"
              value={look.reflection.blur}
              {...slide('Reflection blur', (v) => ({
                reflection: { blur: v },
              }))}
            />
            <Slide
              label="Fade"
              value={look.reflection.fade}
              {...slide('Reflection fade', (v) => ({
                reflection: { fade: v },
              }))}
            />
          </>
        )}
        <Toggle
          label="Fog"
          on={look.fog.on}
          disabled={locked}
          onFlip={(v) => patch({ fog: { on: v } }, v ? 'Fog' : 'No fog')}
        />
        {look.fog.on && (
          <>
            <ColorWell
              label="Colour"
              value={look.fog.color}
              disabled={locked}
              onPreview={(v) => preview({ fog: { color: v } }, 'Fog colour')}
              onCommit={settle}
            />
            <Slide
              label="Height"
              value={look.fog.height}
              min={0.05}
              max={4}
              {...slide('Fog height', (v) => ({ fog: { height: v } }))}
            />
            <Slide
              label="Thickness"
              value={look.fog.thickness}
              {...slide('Fog thickness', (v) => ({ fog: { thickness: v } }))}
            />
          </>
        )}
      </Section>

      <Section
        id="effects"
        title="Effects"
        summary={
          effects.length
            ? effects.map((t) => EFFECTS[t].label).join(', ')
            : 'None'
        }
        actions={
          <button
            type="button"
            className="fz-ib"
            aria-label="Add an effect"
            data-tip="Add an effect"
            aria-haspopup="menu"
            disabled={locked}
            onClick={addEffect}
          >
            <Icon name="plus" />
          </button>
        }
      >
        <div className="m3-styles" role="group" aria-label="Styles">
          {Object.entries(STYLES).map(([k, st]) => (
            <button
              key={k}
              type="button"
              className="m3-chip"
              disabled={locked}
              onClick={() => patch({ style: k }, `Style: ${st.label}`)}
            >
              {st.label}
            </button>
          ))}
          {effects.length > 0 && (
            <button
              type="button"
              className="m3-chip"
              disabled={locked}
              onClick={() => patch({ style: 'none' }, 'No effects')}
            >
              None
            </button>
          )}
        </div>
        <ul className="m3-list" aria-label="Effects">
          {effects.map((t) => {
            const e = look.effects[t];
            const def = EFFECTS[t];
            return (
              <li key={t} className={'m3-item open' + (e.on ? '' : ' off')}>
                <div className="m3-item-h">
                  <span className="m3-item-name">
                    <span className="lv-ellipsis">{def.label}</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    className="switch"
                    aria-checked={e.on}
                    aria-label={`${def.label} on`}
                    disabled={locked}
                    onClick={() =>
                      patch(
                        { effect: { type: t, on: !e.on } },
                        e.on
                          ? `Turn off ${def.label.toLowerCase()}`
                          : `Turn on ${def.label.toLowerCase()}`,
                      )
                    }
                  />
                  <button
                    type="button"
                    className="fz-ib"
                    aria-label={`Remove ${def.label}`}
                    data-tip="Remove"
                    disabled={locked}
                    onClick={() =>
                      patch(
                        { effect: { type: t, remove: true } },
                        `Remove ${def.label.toLowerCase()}`,
                      )
                    }
                  >
                    <Icon name="x" />
                  </button>
                </div>
                {e.on && (
                  <div className="m3-item-b">
                    {def.params
                      .filter(
                        (x) =>
                          !x.when ||
                          Object.entries(x.when).every(([k, v]) => e[k] === v),
                      )
                      .map((x) =>
                        x.options ? (
                          <Pick
                            key={x.k}
                            label={x.label}
                            value={e[x.k]}
                            options={x.options}
                            disabled={locked}
                            onPick={(v) =>
                              patch(
                                { effect: { type: t, [x.k]: v } },
                                def.label,
                              )
                            }
                          />
                        ) : x.color ? (
                          <ColorWell
                            key={x.k}
                            label={x.label}
                            value={e[x.k]}
                            disabled={locked}
                            onPreview={(v) =>
                              preview(
                                { effect: { type: t, [x.k]: v } },
                                def.label,
                              )
                            }
                            onCommit={settle}
                          />
                        ) : (
                          <Slide
                            key={x.k}
                            label={x.label}
                            value={e[x.k]}
                            min={x.min}
                            max={x.max}
                            step={x.step}
                            unit={x.k === 'angle' ? '°' : ''}
                            {...slide(def.label, (v) => ({
                              effect: { type: t, [x.k]: v },
                            }))}
                          />
                        ),
                      )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
    </div>
  );
}

/** What the model is made of against the budget of where it goes (a
    game, a page, a render), as a save would keep it: the whole model's
    view in the Part tab. Over it, `fit` ({ busy, run(target) → what changed
    or null }) brings it within the target in one step (budget.js), and
    what changed stays said under it until the model changes again. */
export function StatsSection({
  root,
  rev,
  animations = 0,
  fileBytes = 0,
  budget,
  setBudget,
  fit = null,
  locked = false,
}) {
  const stats = useMemo(() => statsOf(root), [root, rev]);
  const [fitted, setFitted] = useState(null);
  const b = BUDGETS[budget];
  const meter = (value, max) => ({
    '--v': `${Math.min(100, (value / max) * 100)}%`,
  });
  const over = stats.triangles > b.triangles || stats.maxTexture > b.texture;
  // (Said while the model is as the fit left it: undone, or changed since, it goes.)
  const now = `${stats.triangles}:${stats.maxTexture}`;
  const fitNow = async () => {
    const said = await fit.run(budget);
    if (said) {
      const after = statsOf(root);
      setFitted({ said, at: `${after.triangles}:${after.maxTexture}` });
    }
  };
  return (
    <Section
      id="stats"
      title="Stats"
      summary={`${n(stats.triangles)} triangles`}
    >
      <Pick
        label="For"
        value={budget}
        options={Object.fromEntries(
          Object.entries(BUDGETS).map(([k, x]) => [k, x.label]),
        )}
        onPick={setBudget}
      />
      <div
        className={'m3-meter' + (stats.triangles > b.triangles ? ' over' : '')}
      >
        <div>
          <span>Triangles</span>
          <b>{n(stats.triangles)}</b>
          <small>of {n(b.triangles)}</small>
        </div>
        <i style={meter(stats.triangles, b.triangles)} />
      </div>
      {stats.textures > 0 && (
        <div
          className={'m3-meter' + (stats.maxTexture > b.texture ? ' over' : '')}
        >
          <div>
            <span>Largest texture</span>
            <b>{stats.maxTexture.toLocaleString('en-US')} px</b>
            <small>of {b.texture.toLocaleString('en-US')}</small>
          </div>
          <i style={meter(stats.maxTexture, b.texture)} />
        </div>
      )}
      <dl className="m3-stats">
        <dt>Vertices</dt>
        <dd>{n(stats.vertices)}</dd>
        <dt>Meshes</dt>
        <dd>{n(stats.meshes)}</dd>
        {stats.instances > 0 && (
          <>
            <dt>Instances</dt>
            <dd>{n(stats.instances)}</dd>
          </>
        )}
        <dt>Draw calls</dt>
        <dd>{n(stats.drawCalls)}</dd>
        <dt>Materials</dt>
        <dd>{n(stats.materials)}</dd>
        <dt>Textures</dt>
        <dd>
          {stats.textures
            ? `${stats.textures} · ${mb(stats.textureBytes)} in memory`
            : 'None'}
        </dd>
        <dt>Bones</dt>
        <dd>{stats.bones ? n(stats.bones) : 'None'}</dd>
        {stats.morphs > 0 && (
          <>
            <dt>Blend shapes</dt>
            <dd>{n(stats.morphs)}</dd>
          </>
        )}
        <dt>Animations</dt>
        <dd>{animations ? n(animations) : 'None'}</dd>
        {fileBytes > 0 && (
          <>
            <dt>File</dt>
            <dd>{mb(fileBytes)}</dd>
          </>
        )}
      </dl>
      {over && (
        <p className="m3-note">
          {b.label}:{' '}
          {stats.triangles > b.triangles
            ? `${n(stats.triangles - b.triangles)} triangles over the guide`
            : 'its textures are larger than the guide'}
          . It’s a rough budget, not a limit.
        </p>
      )}
      {over && fit && (
        <div className="m3-acts">
          <button
            type="button"
            className="btn btn-sm"
            disabled={locked || fit.busy}
            onClick={fitNow}
          >
            {fit.busy ? <span className="spin" /> : <Icon name="gauge" />}
            Fit for {b.label}
          </button>
        </div>
      )}
      {fitted?.at === now && <p className="m3-note">{fitted.said}.</p>}
    </Section>
  );
}
