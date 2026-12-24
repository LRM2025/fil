import { Icon } from '../ui.jsx';
import {
  Section,
  Field,
  Select,
  ColorRow,
  Label,
} from '../design/designFields.jsx';
import {
  SHAPES,
  LINE_SHAPES,
  LENS_SHAPES,
  STROKE_SHAPES,
  ROUND_SHAPES,
  SHADE_SHAPES,
  SHADE_BASE,
} from './shapes.js';
import { valueAt } from './keys.js';
import KeyDiamonds from './KeyDiamonds.jsx';

/* A shape clip's own settings in the video editor's inspector
   (VideoInspector.jsx): what it is, its size, fill, line and corners, and
   for a box that hides what's under it, how much; a glow's or a
   gradient's two colours (and how many between), a gradient's angle; a
   line's dashes and its light pulse, or its dashes travelling (shapes.js). Its size,
   corners, colours and line width take keyframes, as its place does: at
   `lt` seconds in, with the playhead over it (`inside`). */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const r1 = (n) => Math.round(n * 10) / 10;
const AMOUNT = {
  blur: ['Blur', 'How blurred'],
  pixel: ['Blocks', 'How big the blocks are'],
  spot: ['Dim', 'How dark the rest is'],
};

export default function ShapeSection({ c, ops, lt = 0, inside = false }) {
  const set = (patch, o) => ops.patch(c.id, patch, o);
  // A look keyframes can change: at the playhead (keys.js setKeyed).
  const key = (patch, o) => ops.setProps(c.id, patch, o);
  const at = (p) => valueAt(c, p, lt);
  const diamonds = (props) => (
    <KeyDiamonds c={c} props={props} lt={lt} inside={inside} ops={ops} />
  );
  // Its colour or line gone: its keyframes too.
  const without = (...props) => {
    const keys = Object.fromEntries(
      Object.entries(c.keys || {}).filter(([p]) => !props.includes(p)),
    );
    return Object.keys(keys).length ? keys : undefined;
  };
  const kind = SHAPES.some((s) => s[0] === c.shape) ? c.shape : 'rect';
  const line = LINE_SHAPES.includes(kind),
    lens = LENS_SHAPES.includes(kind),
    stroked = STROKE_SHAPES.includes(kind),
    shade = SHADE_SHAPES.includes(kind);
  const w = at('w'),
    h = at('h');
  // A drawing can't become another shape and back.
  const kinds = SHAPES.filter(([v]) => (v === 'pen') === (kind === 'pen'));
  return (
    <Section title="Shape">
      <Select
        col="all"
        tip="Shape"
        value={kind}
        options={kinds.map(([v, label]) => ({ v, label }))}
        onChange={(v) =>
          set({
            shape: v,
            ...(LINE_SHAPES.includes(v) && !c.stroke
              ? { stroke: '#ff453a', sw: c.sw || 10 }
              : {}),
          })
        }
      />
      {line ? (
        <>
          <Field
            prefix="Length"
            tip="How long"
            unit=""
            col="ab"
            min={20}
            value={String(Math.round(w))}
            onChange={(s, o) =>
              num(s) != null &&
              key(
                { w: clamp(num(s), 20, 8000) },
                { merge: o?.merge && 'shape-w' },
              )
            }
          />
          {diamonds(['w'])}
        </>
      ) : (
        <>
          <Field
            prefix="W"
            tip="Width"
            unit=""
            col="a"
            min={8}
            value={String(Math.round(w))}
            onChange={(s, o) =>
              num(s) != null &&
              key(
                { w: clamp(num(s), 8, 8000) },
                { merge: o?.merge && 'shape-w' },
              )
            }
          />
          <Field
            prefix="H"
            tip="Height"
            unit=""
            col="b"
            min={8}
            value={String(Math.round(h))}
            onChange={(s, o) =>
              num(s) != null &&
              key(
                { h: clamp(num(s), 8, 8000) },
                { merge: o?.merge && 'shape-h' },
              )
            }
          />
          {diamonds(['w', 'h'])}
        </>
      )}
      {lens && (
        <Field
          prefix={AMOUNT[kind][0]}
          tip={AMOUNT[kind][1]}
          unit=""
          suffix="%"
          col="ab"
          min={0}
          max={100}
          value={String(
            Math.round((c.amt ?? (kind === 'spot' ? 0.6 : 0.5)) * 100),
          )}
          onChange={(s, o) =>
            num(s) != null &&
            set(
              { amt: clamp(num(s), 0, 100) / 100 },
              { merge: o?.merge && 'shape-amt' },
            )
          }
        />
      )}
      {ROUND_SHAPES.includes(kind) && (
        <>
          <Field
            prefix=""
            icon="corners"
            tip="Corners"
            unit=""
            col="ab"
            min={0}
            value={String(r1(at('rad') || 0))}
            onChange={(s, o) =>
              num(s) != null &&
              key(
                { rad: clamp(num(s), 0, 2000) },
                { merge: o?.merge && 'shape-rad' },
              )
            }
          />
          {diamonds(['rad'])}
        </>
      )}
      {shade && (
        <>
          <Label tone="ve-sub" col="ab">
            Colours
          </Label>
          {diamonds(['fill'])}
          <ColorRow
            value={at('fill') || SHADE_BASE[kind][0]}
            tip={kind === 'glow' ? 'Middle' : 'Top'}
            onChange={(v, o) =>
              v &&
              key({ fill: v }, { merge: o?.merge !== false && 'shape-fill' })
            }
          />
          <ColorRow
            value={c.fill2 || SHADE_BASE[kind][1] || '#00000000'}
            tip={kind === 'glow' ? 'Edge' : 'Bottom'}
            onChange={(v, o) =>
              v &&
              set({ fill2: v }, { merge: o?.merge !== false && 'shape-fill2' })
            }
            onRemove={c.fill2 ? () => set({ fill2: undefined }) : undefined}
          />
          {c.stops?.length > 0 && (
            <Label tone="ve-hint" col="ab">
              {c.stops.length === 1
                ? 'And a colour between them.'
                : `And ${c.stops.length} colours between them.`}
            </Label>
          )}
          {kind === 'grad' && (
            <Field
              prefix="Angle"
              tip="Which way it runs"
              unit=""
              suffix="°"
              col="ab"
              step={5}
              value={String(r1(c.ang ?? 180))}
              onChange={(s, o) =>
                num(s) != null &&
                set(
                  { ang: ((num(s) % 360) + 360) % 360 },
                  { merge: o?.merge && 'shape-ang' },
                )
              }
            />
          )}
        </>
      )}
      {!lens && !stroked && !shade && (
        <>
          <Label tone="ve-sub" col="ab">
            Fill
          </Label>
          {(c.fill || kind === 'mark') && diamonds(['fill'])}
          {c.fill || kind === 'mark' ? (
            <ColorRow
              value={at('fill') || '#ffd60a66'}
              tip="Fill"
              onChange={(v, o) =>
                v &&
                key({ fill: v }, { merge: o?.merge !== false && 'shape-fill' })
              }
              onRemove={
                kind === 'mark'
                  ? undefined
                  : () => set({ fill: undefined, keys: without('fill') })
              }
            />
          ) : (
            <button
              type="button"
              className="fz-add ve-add-bg"
              onClick={() => set({ fill: '#1c1c1e' })}
            >
              <Icon name="plus" />
              Fill
            </button>
          )}
        </>
      )}
      {kind !== 'mark' && !shade && (
        <>
          <Label tone="ve-sub" col="ab">
            {stroked ? 'Line' : 'Border'}
          </Label>
          {c.stroke && (c.sw ?? 0) > 0 && diamonds(['stroke'])}
          {c.stroke && (c.sw ?? 0) > 0 ? (
            <>
              <ColorRow
                value={at('stroke')}
                tip="Colour"
                onChange={(v, o) =>
                  v &&
                  key(
                    { stroke: v },
                    { merge: o?.merge !== false && 'shape-stroke' },
                  )
                }
                onRemove={
                  stroked
                    ? undefined
                    : () =>
                        set({
                          stroke: undefined,
                          sw: undefined,
                          keys: without('stroke', 'sw'),
                        })
                }
              />
              <Field
                prefix=""
                icon="stroke-w"
                tip="How thick"
                unit=""
                col="ab"
                min={1}
                max={200}
                value={String(r1(at('sw') ?? 10))}
                onChange={(s, o) =>
                  num(s) != null &&
                  key(
                    { sw: clamp(num(s), 1, 200) },
                    { merge: o?.merge && 'shape-sw' },
                  )
                }
              />
              {diamonds(['sw'])}
            </>
          ) : (
            <button
              type="button"
              className="fz-add ve-add-bg"
              onClick={() =>
                set({ stroke: lens ? '#ffffff' : '#ff453a', sw: lens ? 4 : 10 })
              }
            >
              <Icon name="plus" />
              {stroked ? 'Line' : 'Border'}
            </button>
          )}
        </>
      )}
      {stroked && (
        <>
          {/* Dashed (empty: a whole line). */}
          <Field
            prefix="Dash"
            tip="Dash"
            unit=""
            col="a"
            min={0}
            ph="None"
            value={c.dash ? String(r1(c.dash[0])) : ''}
            onChange={(s, o) =>
              set(
                {
                  dash:
                    num(s) > 0
                      ? [
                          clamp(num(s), 0.5, 4000),
                          c.dash?.[1] ?? clamp(num(s), 0.5, 4000),
                          ...(c.dash?.[2] ? [c.dash[2]] : []),
                        ]
                      : undefined,
                },
                { merge: o?.merge && 'shape-dash' },
              )
            }
          />
          <Field
            prefix="Gap"
            tip="Gap"
            unit=""
            col="b"
            min={0}
            ph="—"
            value={c.dash ? String(r1(c.dash[1])) : ''}
            onChange={(s, o) =>
              c.dash &&
              num(s) > 0 &&
              set(
                {
                  dash: [
                    c.dash[0],
                    clamp(num(s), 0.5, 4000),
                    ...(c.dash[2] ? [c.dash[2]] : []),
                  ],
                },
                { merge: o?.merge && 'shape-gap' },
              )
            }
          />
          {/* A light running along it (or its dashes travelling), every this many seconds. */}
          <Field
            prefix="Pulse"
            tip={c.dash ? 'Dashes travel' : 'Light pulse'}
            unit=""
            suffix="s"
            col="ab"
            step={0.1}
            min={0}
            max={20}
            value={String(r1(c.pulse || 0))}
            onChange={(s, o) =>
              num(s) != null &&
              set(
                {
                  pulse:
                    num(s) > 0
                      ? clamp(num(s), c.dash ? 0.05 : 0.3, 20)
                      : undefined,
                },
                { merge: o?.merge && 'shape-pulse' },
              )
            }
          />
        </>
      )}
      {shade && !c.grp && (
        <Label tone="ve-hint">
          On a lane under the rest, it holds as a background behind them.
        </Label>
      )}
      {lens && (
        <Label tone="ve-hint">
          {kind === 'spot'
            ? 'Dims everything around the box.'
            : 'Hides what’s under it, as it plays and in the MP4.'}
        </Label>
      )}
    </Section>
  );
}
