import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { ColorWell, Pick, Section, Seg, Slide } from './controls.jsx';
import {
  LAYER_BLENDS,
  LAYER_KINDS,
  LAYER_MASKS,
  LAYER_ORDER,
  LAYER_PRESET_ORDER,
  LAYER_PRESETS,
  LAYERS_MOST,
  LAYER_FILES_MOST,
  presetOf,
} from './layerKinds.js';
import { layerPresetThumbs } from './shaderThumbs.js';
import { stackBroken } from './shaderLib.js';
import { shadersOf, stacksOf } from './scene.js';
import { PART_SHADERS } from './shaderKinds.js';

/* Part › Material layers (layerKinds.js): a stack of looks on the part's own
   material, each with a blend, a strength and an eye; add one from the list,
   drag one by its handle (or its arrow keys) to another place, the picked
   one's settings below. What's under Lighting is painted on and catches the
   light; what's over it sits over the lit picture. Empty, it offers starting
   points; with layers, those fold away. */

const ICONS = {
  color: 'droplet',
  gradient: 'palette',
  noise: 'grain',
  fresnel: 'circle',
  image: 'image',
  matcap: 'contrast',
};

/** A layer's little picture in its row, in its own colours. */
function swatchOf(l) {
  const c = l.colors || [];
  switch (l.type) {
    case 'color':
      return c[0];
    case 'gradient':
      return `linear-gradient(135deg, ${c.join(', ')})`;
    case 'noise':
      return `radial-gradient(circle at 30% 30%, ${c[1]}, transparent 55%), radial-gradient(circle at 75% 70%, ${c[1]}, transparent 45%), ${c[0]}`;
    case 'fresnel':
      return `radial-gradient(circle, #1a1b20 34%, ${c[0]} 92%)`;
    case 'image':
      return 'linear-gradient(135deg, #8d94a5, #4a4f5c)';
    case 'matcap':
      return 'radial-gradient(circle at 34% 28%, #fff, #9aa0ab 42%, #2b2d33 86%)';
    default:
      return 'radial-gradient(circle at 34% 28%, #f2f2f2, #8b8b90 58%, #4b4b50)';
  }
}
const pct = (v) => `${Math.round(v * 100)}%`;
const label = (l) => LAYER_KINDS[l.type].label;

export function LayerSection({
  id,
  root,
  locked,
  run,
  preview,
  settle,
  choose,
}) {
  const { openMenu } = useUI();
  const stack = stacksOf(root)[id] || null;
  const shader = shadersOf(root)[id] || null;
  const [picked, setPicked] = useState(null);
  const [more, setMore] = useState(false);
  // (A program that won't compile shows once it's been tried: looked at again.)
  const [, look] = useState(0);
  const shape = stack?.map((l) => l.type).join();
  useEffect(() => {
    if (!shape) return undefined;
    const t = setTimeout(() => look((n) => n + 1), 900);
    return () => clearTimeout(t);
  }, [shape]);
  const count = stack ? stack.filter((l) => l.type !== 'lighting').length : 0;
  const on =
    stack?.find((l) => l.id === picked) ||
    stack?.find((l) => l.type !== 'lighting') ||
    null;

  const change = (l, patch, name) =>
    run([{ t: 'layers', id, layer: l.id, set: patch }], name);
  // At every step of a slider: into the stack and on the screen at once, this
  // panel alone drawn again, so a heavy model keeps its frame rate.
  const live = (l, patch, name) => {
    preview({ t: 'layers', id, layer: l.id, set: patch }, name, false, true);
    look((n) => n + 1);
  };
  /** A layer added, and picked. */
  const add = (raw) => {
    const was = new Set((stack || []).map((l) => l.id));
    const step = run(
      [{ t: 'layers', id, add: raw }],
      `Add ${LAYER_KINDS[raw.type].label.toLowerCase()} layer`,
    );
    if (!step?.count) return;
    setPicked(stacksOf(root)[id]?.find((l) => !was.has(l.id))?.id || null);
  };
  const addMenu = (ev) => {
    const anchor = ev.currentTarget;
    openMenu(
      anchor,
      LAYER_ORDER.map((k) => ({
        v: k,
        label: LAYER_KINDS[k].label,
        icon: ICONS[k],
      })),
      (k) =>
        k === 'image'
          ? choose(anchor, (spec) => add({ type: 'image', ...spec }))
          : add({ type: k }),
    );
  };
  const pickFile = (l, anchor) =>
    choose(anchor, (spec) => change(l, spec, 'Layer picture'));

  /* Moved by its handle: it follows the pointer, the others making room, and
     its place changes (a new program for the stack) when it's let go. */
  const [drag, setDrag] = useState(null);
  const list = useRef(null);
  const startDrag = (e, l, from) => {
    if (locked || e.button !== 0 || !list.current) return;
    e.preventDefault();
    const rows = [...list.current.children].map((x) =>
      x.getBoundingClientRect(),
    );
    const high = rows[0].height + 2;
    const y0 = e.clientY;
    let to = from;
    setDrag({ id: l.id, from, to, dy: 0, high });
    const move = (ev) => {
      const dy = ev.clientY - y0;
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / high)));
      setDrag({ id: l.id, from, to, dy, high });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDrag(null);
      if (to !== from)
        run([{ t: 'layers', id, layer: l.id, to }], 'Move layer');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const shift = (i, l) => {
    if (!drag) return undefined;
    if (l.id === drag.id)
      return {
        transform: `translateY(${drag.dy}px)`,
        zIndex: 2,
        transition: 'none',
      };
    if (i > drag.from && i <= drag.to)
      return { transform: `translateY(${-drag.high}px)` };
    if (i < drag.from && i >= drag.to)
      return { transform: `translateY(${drag.high}px)` };
    return { transform: 'none' };
  };

  return (
    <Section
      id="part-layers"
      className="m3-layered"
      title="Material layers"
      summary={stack ? `${count} ${count === 1 ? 'layer' : 'layers'}` : 'None'}
      open={!!stack}
      actions={
        <button
          type="button"
          className="fz-ib"
          aria-label="Add a layer"
          data-tip="Add a layer"
          aria-haspopup="menu"
          disabled={locked || count >= LAYERS_MOST}
          onClick={addMenu}
        >
          <Icon name="plus" />
        </button>
      }
    >
      {stack ? (
        <>
          <ul ref={list} className="m3-stack" aria-label="Material layers">
            {stack.map((l, i) => (
              <li
                key={l.id}
                className={
                  'm3-stack-row' +
                  (on?.id === l.id ? ' on' : '') +
                  (l.hidden ? ' off' : '') +
                  (drag?.id === l.id ? ' moving' : '')
                }
                style={shift(i, l)}
              >
                <button
                  type="button"
                  className="m3-grip"
                  aria-label={`Move ${label(l)}`}
                  data-tip="Move"
                  disabled={locked}
                  onPointerDown={(e) => startDrag(e, l, i)}
                  onKeyDown={(e) => {
                    const to =
                      e.key === 'ArrowUp'
                        ? i - 1
                        : e.key === 'ArrowDown'
                          ? i + 1
                          : null;
                    if (to == null || to < 0 || to >= stack.length) return;
                    e.preventDefault();
                    run([{ t: 'layers', id, layer: l.id, to }], 'Move layer');
                  }}
                >
                  <Icon name="grip" />
                </button>
                <button
                  type="button"
                  className="m3-stack-name"
                  aria-pressed={on?.id === l.id}
                  onClick={() => setPicked(l.id)}
                >
                  <i
                    className="m3-stack-pic"
                    style={{ background: swatchOf(l) }}
                  />
                  <span className="lv-ellipsis">{label(l)}</span>
                  <small>{LAYER_BLENDS[l.blend]}</small>
                  <small className="m3-stack-pct">{pct(l.strength)}</small>
                </button>
                <button
                  type="button"
                  className="fz-ib"
                  aria-label={`${l.hidden ? 'Show' : 'Hide'} ${label(l)}`}
                  data-tip={l.hidden ? 'Show' : 'Hide'}
                  disabled={locked}
                  onClick={() =>
                    change(
                      l,
                      { hidden: !l.hidden },
                      l.hidden
                        ? `Show ${label(l).toLowerCase()} layer`
                        : `Hide ${label(l).toLowerCase()} layer`,
                    )
                  }
                >
                  <Icon name={l.hidden ? 'eye-off' : 'eye'} />
                </button>
              </li>
            ))}
          </ul>
          {stackBroken(stack, shader?.type) && (
            <p className="m3-note">
              These layers can’t be drawn on this device, so it shows{' '}
              {shader ? 'its shader' : 'its own material'}.
            </p>
          )}
          {on && (
            <LayerSettings
              key={on.id}
              l={on}
              locked={locked}
              change={change}
              live={live}
              settle={settle}
              pickFile={pickFile}
              remove={() =>
                run(
                  [{ t: 'layers', id, layer: on.id, remove: true }],
                  `Remove ${label(on).toLowerCase()} layer`,
                )
              }
              fileRoom={stack.filter((x) => x.src).length < LAYER_FILES_MOST}
            />
          )}
          {shader && (
            <p className="m3-note">
              All over its {PART_SHADERS[shader.type].label} shader, which draws
              first.
            </p>
          )}
          <button
            type="button"
            className="m3-more"
            aria-expanded={more}
            onClick={() => setMore((o) => !o)}
          >
            <Icon name={more ? 'chev-d' : 'chev-r'} />
            Starting points
          </button>
          {more && (
            <PresetTiles
              id={id}
              stack={stack}
              locked={locked}
              run={run}
              onPick={() => setPicked(null)}
            />
          )}
        </>
      ) : (
        <PresetTiles
          id={id}
          stack={null}
          locked={locked}
          run={run}
          onPick={() => setPicked(null)}
        />
      )}
    </Section>
  );
}

/** The picked layer's settings: blend and strength, its own, its mask. */
function LayerSettings({
  l,
  locked,
  change,
  live,
  settle,
  pickFile,
  remove,
  fileRoom,
}) {
  const kind = LAYER_KINDS[l.type];
  const name = kind.label;
  const colorAt = (i, v) => l.colors.map((c, j) => (j === i ? v : null));
  const choice = kind.choice;
  return (
    <div className="m3-stack-set">
      <Pick
        label="Blend"
        value={l.blend}
        options={LAYER_BLENDS}
        disabled={locked}
        onPick={(v) => change(l, { blend: v }, `${name} blend`)}
      />
      <Slide
        label="Strength"
        value={Math.round(l.strength * 100)}
        min={0}
        max={100}
        step={1}
        unit="%"
        disabled={locked}
        onPreview={(v) => live(l, { strength: v / 100 }, `${name} strength`)}
        onCommit={settle}
      />
      {kind.fixed && (
        <p className="m3-note">
          What’s below it is painted on and catches the light. What’s above it
          sits over the lit picture.
        </p>
      )}
      {kind.file && (l.src || l.type === 'image') && (
        <div className="m3-video-file">
          <Icon name="image" />
          <span className="lv-ellipsis" data-tip={l.name || 'No picture'}>
            {l.name || 'No picture'}
          </span>
          <button
            type="button"
            className="fz-ib"
            aria-label="Replace picture"
            data-tip="Replace"
            disabled={locked || (!l.src && !fileRoom)}
            onClick={(e) => pickFile(l, e.currentTarget)}
          >
            <Icon name="rotate-cw" />
          </button>
        </div>
      )}
      {choice &&
        (Object.keys(choice.options).length > 3 ? (
          !l.src && (
            <Pick
              label={choice.label}
              value={l[choice.k]}
              options={choice.options}
              disabled={locked}
              onPick={(v) =>
                change(
                  l,
                  { [choice.k]: v },
                  `${name} ${choice.label.toLowerCase()}`,
                )
              }
            />
          )
        ) : (
          <Seg
            label={choice.label}
            value={l[choice.k]}
            options={choice.options}
            disabled={locked}
            onPick={(v) =>
              change(
                l,
                { [choice.k]: v },
                `${name} ${choice.label.toLowerCase()}`,
              )
            }
          />
        ))}
      {l.type === 'matcap' && !l.src && (
        <button
          type="button"
          className="m3-more"
          disabled={locked || !fileRoom}
          onClick={(e) => pickFile(l, e.currentTarget)}
        >
          <Icon name="image" />
          Use a picture
        </button>
      )}
      {kind.colors.map(([what], i) => (
        <ColorWell
          key={what}
          label={what}
          value={l.colors[i]}
          disabled={locked}
          onPreview={(v) =>
            live(l, { colors: colorAt(i, v) }, `${name} colour`)
          }
          onCommit={settle}
        />
      ))}
      {kind.params
        .filter((x) => !(x.k === 'angle' && l.shape !== 'linear'))
        .map((x) => (
          <Slide
            key={x.k}
            label={x.label}
            value={l[x.k]}
            min={x.min}
            max={x.max}
            step={x.step}
            unit={x.k === 'angle' || x.k === 'turn' ? '°' : ''}
            disabled={locked}
            onPreview={(v) =>
              live(l, { [x.k]: v }, `${name} ${x.label.toLowerCase()}`)
            }
            onCommit={settle}
          />
        ))}
      {!kind.fixed && (
        <Pick
          label="Mask"
          value={l.mask}
          options={LAYER_MASKS}
          disabled={locked}
          onPick={(v) => change(l, { mask: v }, `${name} mask`)}
        />
      )}
      {!kind.fixed && l.mask !== 'none' && (
        <Slide
          label="How much"
          value={l.maskAt}
          disabled={locked}
          onPreview={(v) => live(l, { maskAt: v }, `${name} mask`)}
          onCommit={settle}
        />
      )}
      {!kind.fixed && (
        <div className="m3-acts">
          <button
            type="button"
            className="btn btn-sm"
            disabled={locked}
            onClick={remove}
          >
            <Icon name="trash" />
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

/** The starting points' tiles, each drawn by the real shader on a ball (once,
    when they first show), None first. */
function PresetTiles({ id, stack, locked, run, onPick }) {
  const thumbs = useMemo(() => layerPresetThumbs(), []);
  const now = presetOf(stack);
  return (
    <div className="m3-presets" role="radiogroup" aria-label="Starting points">
      <button
        type="button"
        role="radio"
        aria-checked={!stack}
        disabled={locked}
        onClick={() =>
          stack && run([{ t: 'layers', id, layers: null }], 'Take off layers')
        }
      >
        <i
          style={{
            background: thumbs.none
              ? `center / cover url(${thumbs.none})`
              : '#c9cacf',
          }}
        />
        <span>None</span>
      </button>
      {LAYER_PRESET_ORDER.map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={now === k}
          disabled={locked}
          onClick={() => {
            if (now === k) return;
            run(
              [{ t: 'layers', id, preset: k }],
              `Layers: ${LAYER_PRESETS[k].label}`,
            );
            onPick();
          }}
        >
          <i
            style={{
              background: thumbs[k]
                ? `center / cover url(${thumbs[k]})`
                : '#16171b',
            }}
          />
          <span>{LAYER_PRESETS[k].label}</span>
        </button>
      ))}
    </div>
  );
}
