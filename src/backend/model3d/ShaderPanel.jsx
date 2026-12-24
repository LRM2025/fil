import { useMemo } from 'react';
import { ColorWell, Section, Slide } from './controls.jsx';
import {
  PART_SHADER_ORDER,
  PART_SHADERS,
  partShaderParams,
} from './shaderKinds.js';
import { partShaderThumbs } from './shaderThumbs.js';
import { shadersOf } from './scene.js';

/** Part › Shader: a shader over the part's own material (shaderKinds.js),
    picked from the library, its colours and settings below it. */
export function ShaderSection({ id, root, locked, run, preview, settle }) {
  const s = shadersOf(root)[id] || null;
  const kind = s && PART_SHADERS[s.type];
  const colorAt = (i, v) =>
    Array.from({ length: i + 1 }, (_, j) => (j === i ? v : null));
  return (
    <Section
      id="part-shader"
      title="Shader"
      summary={kind ? kind.label : 'None'}
      open={false}
    >
      <ShaderTiles
        type={s?.type || null}
        locked={locked}
        pick={(k) =>
          run(
            [{ t: 'shader', id, shader: k ? { type: k } : null }],
            k ? `Shader: ${PART_SHADERS[k].label}` : 'Take off shader',
          )
        }
      />
      {kind &&
        kind.colors.map(([label], i) => (
          <ColorWell
            key={`${s.type}${i}`}
            label={label}
            value={s.colors[i]}
            disabled={locked}
            onPreview={(v) =>
              preview(
                { t: 'shader', id, shader: { colors: colorAt(i, v) } },
                `${kind.label} colour`,
              )
            }
            onCommit={settle}
          />
        ))}
      {kind &&
        partShaderParams(s.type).map((x) => (
          <Slide
            key={`${s.type}${x.k}`}
            label={x.label}
            value={s[x.k]}
            min={x.min}
            max={x.max}
            step={x.step}
            disabled={locked}
            onPreview={(v) =>
              preview(
                { t: 'shader', id, shader: { [x.k]: v } },
                `${kind.label} ${x.label.toLowerCase()}`,
              )
            }
            onCommit={settle}
          />
        ))}
      {kind?.see && (
        <p className="m3-note">
          See-through: what’s inside and behind it shows.
        </p>
      )}
    </Section>
  );
}

/** The library's tiles, each its shader on a ball (drawn once, when the
    section first opens), None first. */
function ShaderTiles({ type, locked, pick }) {
  const thumbs = useMemo(() => partShaderThumbs(), []);
  return (
    <div className="m3-presets" role="radiogroup" aria-label="Shader">
      <button
        type="button"
        role="radio"
        aria-checked={!type}
        disabled={locked}
        onClick={() => type && pick(null)}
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
      {PART_SHADER_ORDER.map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={type === k}
          disabled={locked}
          onClick={() => type !== k && pick(k)}
        >
          <i
            style={{
              background: thumbs[k]
                ? `center / cover url(${thumbs[k]})`
                : `radial-gradient(circle, ${PART_SHADERS[k].colors.map(([, c]) => c).join(', ')} 70%, #16171b 72%)`,
            }}
          />
          <span>{PART_SHADERS[k].label}</span>
        </button>
      ))}
    </div>
  );
}
