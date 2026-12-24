import { Icon } from '../ui.jsx';
import { Num, Section, Toggle } from './controls.jsx';
import { BEVEL_MOST, EDIT_MODES, EDIT_MOST } from './meshEdit.js';

/* The Part tab while editing a part's shape by hand (ModelEditor.jsx's Edit
   tool, meshEditView.js): what's picked and how (points, edges, faces), what
   the gizmo does to it, the edits, and the last edit's numbers to change it
   after (as Blender's Adjust Last Operation). What editing changes about the
   part (a shape made a plain mesh, a rig, blend shapes, linked copies) is said
   before the first edit. */

const KINDS = [
  ['translate', 'Move', 'G'],
  ['rotate', 'Rotate', 'R'],
  ['scale', 'Scale', 'S'],
];
const plural = (n, one) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : one + 's'}`;
const PICKED = { vert: 'point', edge: 'edge', face: 'face' };

/** `state`: the Edit tool's (meshEditView.js); `notes`: what editing changes
    (meshEdit.js editNotes); `why`: why this part can't be edited; `last`: the
    last edit ({ op }) when it's the newest step, its numbers changed by
    `onAdjust(op)`; `act(what)` runs an edit or a pick. */
export function MeshEditSection({
  state,
  notes = [],
  why = '',
  edited = 0,
  last,
  locked,
  act,
  onAdjust,
  onDone,
}) {
  if (why || !state)
    return (
      <Section
        title="Edit"
        actions={
          <button type="button" className="btn btn-sm" onClick={onDone}>
            Done
          </button>
        }
      >
        <p className="m3-note">
          {why || 'Pick one mesh part to edit its points, edges and faces.'}
        </p>
      </Section>
    );
  const { mode, count, faces, edges, kind, xray, armed, triangles, modal } =
    state;
  const busy = locked || !!modal;
  const button = (what, label, icon, key, disabled) => (
    <button
      key={what}
      type="button"
      className="btn btn-sm"
      data-tip={label}
      data-key={key}
      disabled={busy || disabled}
      onClick={() => act(what)}
    >
      <Icon name={icon} />
      {label}
    </button>
  );
  const op = last?.op;
  /** A row of the last edit: its name, and its number to change. */
  const row = (
    label,
    k,
    step,
    unit,
    { min = 0, max = Infinity, round = (v) => v, scale = 1 } = {},
  ) => (
    <div key={k} className="m3-edit-row">
      <span>{label}</span>
      <Num
        label={unit}
        value={(op[k] ?? (k === 'segments' ? 1 : 0)) * scale}
        step={step}
        disabled={busy}
        onCommit={(v) =>
          onAdjust({
            ...op,
            [k]: round(Math.min(max, Math.max(min, v / scale))),
          })
        }
      />
    </div>
  );
  return (
    <Section
      title="Edit"
      actions={
        <button
          type="button"
          className="btn btn-sm"
          data-tip="Done"
          data-key="Tab"
          onClick={onDone}
        >
          Done
        </button>
      }
    >
      <div className="seg m3-seg" role="group" aria-label="Pick">
        {Object.entries(EDIT_MODES).map(([m, label], i) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            data-tip={label}
            data-key={String(i + 1)}
            disabled={!!modal}
            onClick={() => act('mode:' + m)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="m3-note">
        {count
          ? `${plural(count, PICKED[mode])} picked`
          : 'Nothing picked: click, ⇧-click to add, or B and drag a box.'}
        {count && mode !== 'face' && faces ? ` · ${plural(faces, 'face')}` : ''}
      </p>
      <div className="m3-acts">
        {button('pick:all', 'All', 'grid4', 'A', false)}
        {button('pick:linked', 'Linked', 'layers', 'L', !count)}
        <button
          type="button"
          className="btn btn-sm"
          aria-pressed={armed}
          data-tip="Box"
          data-key="B"
          disabled={busy}
          onClick={() => act('pick:box')}
        >
          <Icon name="box-select" />
          Box
        </button>
      </div>
      <Toggle
        label="X-ray: pick through"
        on={xray}
        disabled={!!modal}
        onFlip={() => act('xray')}
      />
      <div className="seg m3-seg" role="group" aria-label="Gizmo">
        {KINDS.map(([k, label, key]) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            data-tip={label}
            data-key={key}
            disabled={busy}
            onClick={() => act('kind:' + k)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="m3-acts m3-edit-acts">
        {button('extrude', 'Extrude', 'arrow-u', 'E', !faces)}
        {button('inset', 'Inset', 'frame', 'I', !faces)}
        {button('bevel', 'Bevel', 'corner', '⌘B', !edges)}
        {button('delete', 'Delete', 'trash', 'X', !faces)}
        {button('merge', 'Merge', 'magnet', 'M', false)}
        {button('flip', 'Flip', 'flip-v', '⇧N', false)}
      </div>
      {op && (
        <div className="m3-edit-last" aria-label="Last edit">
          {op.do === 'extrude' &&
            row('Extrude', 'd', 0.01, 'm', { min: -1000 })}
          {op.do === 'inset' && row('Inset', 'w', 0.005, 'm')}
          {op.do === 'bevel' && [
            row('Bevel', 'w', 0.005, 'm'),
            row('Segments', 'segments', 1, '#', {
              min: 1,
              max: BEVEL_MOST,
              round: Math.round,
            }),
          ]}
          {op.do === 'merge' &&
            row('Merge within', 'dist', 0.1, 'mm', { scale: 1000 })}
        </div>
      )}
      {!edited &&
        notes.map((n) => (
          <p key={n} className="m3-note">
            {n}
          </p>
        ))}
      <p className="m3-note">
        {plural(triangles, 'triangle')} of the{' '}
        {EDIT_MOST.toLocaleString('en-US')} a part can have to edit by hand.
      </p>
    </Section>
  );
}
