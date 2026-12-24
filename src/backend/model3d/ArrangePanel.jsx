import { useMemo, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Pick, Section, Seg, Slide, Toggle } from './controls.jsx';
import { AREAS, normalScatter, pivotSpotName } from './arrange.js';
import { pivotNow, pivotRefusal } from './pivot.js';

/* The Part tab's arranging (ModelEditor.jsx): several parts lined up,
   spaced out, stood on the floor and dropped (grouped from the header);
   one part stood on the floor or dropped (under its Transform), copied
   (linked) or scattered, those folded until wanted; a scatter's own
   settings. Every change is a step to undo (scene.js ops), and the agent
   makes the same ones. */

const ALIGNS = [
  [
    'x',
    'Across',
    [
      ['min', 'al-l', 'Left sides'],
      ['center', 'al-c', 'Middles'],
      ['max', 'al-r', 'Right sides'],
    ],
  ],
  [
    'y',
    'Height',
    [
      ['min', 'al-b', 'Bottoms'],
      ['center', 'al-m', 'Middles'],
      ['max', 'al-t', 'Tops'],
    ],
  ],
  [
    'z',
    'Depth',
    [
      ['min', 'al-t', 'Backs'],
      ['center', 'al-m', 'Middles'],
      ['max', 'al-b', 'Fronts'],
    ],
  ],
];

/** Drop's button: it works a moment (the parts fall), so it shows it. */
function DropButton({ ids, locked, drop, dropping, label = 'Drop' }) {
  return (
    <button
      type="button"
      className="btn btn-sm"
      disabled={locked || !!dropping}
      onClick={() => drop(ids)}
    >
      {dropping ? <span className="spin" /> : <Icon name="magnet" />}
      {label}
    </button>
  );
}

/** Several parts picked: lined up, spaced out, on the floor, dropped, grouped. */
export function ArrangeSection({ ids, locked, run, drop, dropping }) {
  return (
    <Section title="Arrange">
      <div className="m3-align">
        {ALIGNS.map(([axis, label, list]) => (
          <div key={axis} className="m3-align-row">
            <span>{label}</span>
            <div
              className="seg"
              role="group"
              aria-label={`Line up ${label.toLowerCase()}`}
            >
              {list.map(([to, icon, tip]) => (
                <button
                  key={to}
                  type="button"
                  aria-label={`Line up ${tip.toLowerCase()} (${axis})`}
                  data-tip={tip}
                  disabled={locked}
                  onClick={() =>
                    run(
                      [{ t: 'align', ids, axis, to }],
                      `Line up ${tip.toLowerCase()}`,
                    )
                  }
                >
                  <Icon name={icon} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm"
          disabled={locked || ids.length < 3}
          data-tip={ids.length < 3 ? 'Pick three or more' : undefined}
          onClick={() =>
            run([{ t: 'distribute', ids, axis: 'x' }], 'Space out across')
          }
        >
          <Icon name="dist-h" />
          Space across
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={locked || ids.length < 3}
          data-tip={ids.length < 3 ? 'Pick three or more' : undefined}
          onClick={() =>
            run([{ t: 'distribute', ids, axis: 'z' }], 'Space out in depth')
          }
        >
          <Icon name="dist-v" />
          Space in depth
        </button>
      </div>
      <PlaceButtons
        ids={ids}
        locked={locked}
        run={run}
        drop={drop}
        dropping={dropping}
      />
    </Section>
  );
}

/** Parts `ids` stood on the floor, or dropped (they fall onto the floor
    and each other until they rest). */
export function PlaceButtons({ ids, locked, run, drop, dropping }) {
  return (
    <div className="m3-acts">
      <button
        type="button"
        className="btn btn-sm"
        disabled={locked}
        onClick={() => run([{ t: 'floor', ids }], 'On the floor')}
      >
        <Icon name="arrow-d" />
        On the floor
      </button>
      <DropButton ids={ids} locked={locked} drop={drop} dropping={dropping} />
    </div>
  );
}

/** Where a part turns and sizes about (pivot.js): nine spots of its box as
    seen from the front, how deep in it, and the Pivot tool to drag it in the
    view. A rig says why it has none. */
export function PivotRow({ one, id, root, locked, run, pivoting, onTool }) {
  const why = pivotRefusal(one);
  // (Measured when what it's made of changes: not each step of a drag.)
  const inside = one.children.map((c) => c.position.toArray().join()).join(';');
  const { at, name } = useMemo(
    () => (why ? { at: [], name: null } : pivotNow(one)),
    [one, one.geometry, one.userData.pivot, inside, why],
  );
  if (why)
    return (
      <div className="m3-pivot-no">
        <span>Pivot</span>
        <p className="m3-note">{why}</p>
      </div>
    );
  // The other parts drawing this very mesh: they keep it.
  let linked = 0;
  if (one.isMesh)
    root.traverse(
      (x) =>
        (linked +=
          x !== one && x.isMesh && x.geometry === one.geometry ? 1 : 0),
    );
  const go = (spot) => run([{ t: 'pivot', id, spot }], 'Move pivot');
  // A way it's between the spots counts as the middle when another is picked.
  const [u, v, w] = at.map((x) => x ?? 0.5);
  return (
    <>
      <div className="m3-pivot">
        <span>
          Pivot
          {name && <small>{name}</small>}
        </span>
        <div className="m3-pivot-grid" role="group" aria-label="Pivot">
          {[1, 0.5, 0].flatMap((up) =>
            [0, 0.5, 1].map((across) => {
              const label =
                pivotSpotName([across, up, w]) ||
                pivotSpotName([across, up, 0.5]);
              return (
                <button
                  key={`${across}-${up}`}
                  type="button"
                  aria-pressed={at[0] === across && at[1] === up}
                  aria-label={label}
                  data-tip={label}
                  disabled={locked}
                  onClick={() => go([across, up, w])}
                >
                  <i />
                </button>
              );
            }),
          )}
        </div>
        <div className="m3-pivot-side">
          <div className="seg m3-seg" role="group" aria-label="Pivot depth">
            {[
              ['Back', 0],
              ['Mid', 0.5],
              ['Front', 1],
            ].map(([label, deep]) => (
              <button
                key={label}
                type="button"
                aria-pressed={at[2] === deep}
                disabled={locked}
                onClick={() => go([u, v, deep])}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            aria-pressed={!!pivoting}
            disabled={locked}
            onClick={onTool}
          >
            <Icon name="pivot" />
            Drag in view
          </button>
        </div>
      </div>
      {linked > 0 && (
        <p className="m3-note">
          Linked to {linked === 1 ? 'a copy' : `${linked} copies`}: moving its
          pivot gives this one its own mesh. The others stay as they are.
        </p>
      )}
    </>
  );
}

/** Linked copies of one part, in a row or a ring: one mesh in the file. */
export function CopiesSection({ id, widthOf, locked, run }) {
  const [count, setCount] = useState(3);
  const [how, setHow] = useState('row');
  const [apart, setApart] = useState(1.25);
  const [face, setFace] = useState(true);
  return (
    <Section
      id="copies"
      title="Linked copies"
      summary="In a row or a ring"
      open={false}
    >
      <p className="m3-note">
        Each a part to move, sharing its mesh: the file keeps one.
      </p>
      <Slide
        label="Count"
        value={count}
        min={1}
        max={24}
        step={1}
        disabled={locked}
        onPreview={setCount}
        onCommit={() => {}}
      />
      <Seg
        label="Set out"
        value={how}
        options={{ row: 'In a row', ring: 'In a ring' }}
        disabled={locked}
        onPick={setHow}
      />
      {how === 'row' ? (
        <Slide
          label="Apart"
          value={apart}
          min={1}
          max={4}
          step={0.05}
          unit="×"
          disabled={locked}
          onPreview={setApart}
          onCommit={() => {}}
        />
      ) : (
        <Toggle
          label="Facing the middle"
          on={face}
          disabled={locked}
          onFlip={setFace}
        />
      )}
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm"
          disabled={locked}
          onClick={() =>
            run(
              [
                {
                  t: 'copies',
                  id,
                  count,
                  ...(how === 'row'
                    ? { offset: [widthOf() * apart, 0, 0] }
                    : { ring: { face } }),
                },
              ],
              `${count} linked ${count === 1 ? 'copy' : 'copies'}`,
            )
          }
        >
          <Icon name="dup" />
          Make {count} {count === 1 ? 'copy' : 'copies'}
        </button>
      </div>
    </Section>
  );
}

/** A scatter's settings: a new one's, to scatter part `id` with (it becomes
    the scatter), or `set`, the scatter `id`'s own, changed as they move.
    `parts` ({ id: name }) are the surfaces it can go over; `spread` the
    floor area it covers when it isn't given. */
export function ScatterSection({
  id,
  set,
  parts,
  spread,
  locked,
  run,
  preview,
  settle,
}) {
  const [draft, setDraft] = useState(() => normalScatter({}));
  const [fall, setFall] = useState(false);
  const s = set ? normalScatter(set) : draft;
  const live = !!set;
  // A setting changed: on a scatter, as a step (or a preview, sliding).
  const change = (k, v, slide = false) => {
    if (!live) return setDraft((d) => ({ ...d, [k]: v }));
    const op = { t: 'scatterSet', id, set: { [k]: v } };
    if (slide) preview(op, 'Scatter');
    else run([op], 'Scatter');
  };
  const slide = (k, f = (v) => v) => ({
    disabled: locked,
    onPreview: (v) => change(k, f(v), true),
    onCommit: live ? settle : () => {},
  });
  const onFloor = s.on === 'floor';
  const across = s.spread?.[0] ?? spread;
  const body = (
    <>
      {!live && (
        <p className="m3-note">
          Copies of it over the floor or a part, drawn at once and kept as
          instances in the GLB. It becomes the scatter.
        </p>
      )}
      {live && set.dropped && (
        <p className="m3-note">
          Dropped: changing these scatters them again from the seed.
        </p>
      )}
      <Pick
        label="Over"
        value={parts[s.on] || s.on === 'floor' ? s.on : 'floor'}
        options={{ floor: 'The floor', ...parts }}
        disabled={locked}
        onPick={(v) => change('on', v)}
      />
      <Slide
        label="Copies"
        value={s.count}
        min={1}
        max={400}
        step={1}
        {...slide('count')}
      />
      {onFloor && (
        <>
          <Seg
            label="Area"
            value={s.area}
            options={AREAS}
            disabled={locked}
            onPick={(v) => change('area', v)}
          />
          <Slide
            label="Spread"
            value={across}
            min={0.1}
            max={Math.max(spread * 3, across, 1)}
            step={0.05}
            {...slide('spread', (v) => [v, v])}
          />
        </>
      )}
      <Slide
        label="Smallest"
        value={s.scale[0]}
        min={0.1}
        max={3}
        step={0.05}
        unit="×"
        {...slide('scale', (v) => [Math.min(v, s.scale[1]), s.scale[1]])}
      />
      <Slide
        label="Largest"
        value={s.scale[1]}
        min={0.1}
        max={3}
        step={0.05}
        unit="×"
        {...slide('scale', (v) => [s.scale[0], Math.max(v, s.scale[0])])}
      />
      <Slide
        label="Turn"
        value={s.turn}
        min={0}
        max={360}
        step={5}
        unit="°"
        {...slide('turn')}
      />
      <Slide
        label="Tilt"
        value={s.tilt}
        min={0}
        max={90}
        step={1}
        unit="°"
        {...slide('tilt')}
      />
      {onFloor ? (
        <Toggle
          label="Keep off the models"
          on={s.avoid}
          disabled={locked}
          onFlip={(v) => change('avoid', v)}
        />
      ) : (
        <Toggle
          label="Stand along the surface"
          on={s.align}
          disabled={locked}
          onFlip={(v) => change('align', v)}
        />
      )}
      {!live && (
        <Toggle
          label="Let them fall"
          on={fall}
          disabled={locked}
          onFlip={setFall}
        />
      )}
      <div className="m3-acts">
        <button
          type="button"
          className="btn btn-sm"
          disabled={locked}
          onClick={() => change('seed', (s.seed + 1) % 1e6)}
        >
          <Icon name="shuffle" />
          Shuffle
        </button>
        {!live && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={locked}
            onClick={() =>
              run(
                [
                  {
                    t: 'scatter',
                    source: id,
                    ...s,
                    ...(fall ? { drop: true } : {}),
                  },
                ],
                'Scatter',
                { select: true },
              )
            }
          >
            <Icon name="sparkle" />
            Scatter {s.count}
          </button>
        )}
      </div>
    </>
  );
  // A scatter's own settings stay open; scattering a part is folded till wanted.
  return live ? (
    <Section title={`Scatter${set.of ? ` of ${set.of}` : ''}`}>{body}</Section>
  ) : (
    <Section
      id="scatter"
      title="Scatter"
      summary="Copies over the floor or a part"
      open={false}
    >
      {body}
    </Section>
  );
}
