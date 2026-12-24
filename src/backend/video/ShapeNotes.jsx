import {
  Section,
  Seg,
  ColorRow,
  IconBtn,
  Label,
} from '../design/designFields.jsx';
import { BACKS, isBack } from './fitBack.js';
import { reshapedOf, scenesFitOf } from './reshape.js';
import { timecode } from './edit.js';

/* In the inspector with nothing picked: how scenes that don't fill the frame
   show, all at once, and what the edit's last change of shape did, with what a
   person should look at (reshape.js). */

/** What's behind a picture shown whole (fitBack.js): `none`, nothing of its own. */
export function BackRow({ back, onChange, none = false }) {
  const kind =
    back === 'auto' || back === 'blur' ? back : isBack(back) ? 'color' : 'none';
  const options = [
    ...BACKS.map(([v, label]) => ({ v, label, tip: label })),
    ...(none ? [{ v: 'none', label: 'None', tip: 'None' }] : []),
  ];
  return (
    <>
      <Seg
        col="all"
        label="Behind it"
        value={kind}
        options={options}
        onChange={(v) =>
          onChange(
            v === 'none'
              ? null
              : v === 'color'
                ? isBack(back) && back !== 'auto' && back !== 'blur'
                  ? back
                  : '#0b0c10'
                : v,
          )
        }
      />
      {kind === 'color' && (
        <ColorRow
          value={back}
          tip="Behind it"
          onChange={(v) => onChange(v, { merge: 'fit-back' })}
        />
      )}
    </>
  );
}

export default function ShapeNotes({ edit, ops, media }) {
  const off = scenesFitOf(edit, { dims: ops.clipDims });
  const r = reshapedOf(edit);
  const n = off.list.length;
  const look = r?.look || [];
  return (
    <>
      {n > 0 && (
        <Section
          title={`${n} ${n === 1 ? 'scene isn’t' : 'scenes aren’t'} ${edit.ratio}`}
        >
          <Seg
            col="all"
            label="Scenes"
            value={off.fit === 'mixed' ? undefined : off.fit}
            options={[
              {
                v: 'fit',
                label: 'Fit on a background',
                tip: 'Show all of each',
              },
              { v: 'fill', label: 'Fill the frame', tip: 'Crop to fill' },
            ]}
            onChange={(v) => ops.scenesFit(v)}
          />
          {off.fit !== 'fill' && (
            <BackRow
              back={off.back}
              onChange={(back, o) => ops.scenesFit('fit', back, o)}
            />
          )}
        </Section>
      )}
      {r && (
        <Section
          title={`Made from ${r.from}`}
          actions={
            <IconBtn
              icon="x"
              tip="Done"
              onClick={() => ops.change((e) => ({ ...e, reshaped: undefined }))}
            />
          }
        >
          {r.said && (
            <Label tone="ve-hint">
              {r.said.charAt(0).toUpperCase() + r.said.slice(1)}.
            </Label>
          )}
          {look.length > 0 && (
            <ul className="ve-check">
              {look.map((f, i) => (
                <li key={i}>
                  {f.at != null && (
                    <button
                      type="button"
                      className="ve-check-at"
                      onClick={() => media?.takes?.go?.(f.at)}
                    >
                      {timecode(f.at, edit.fps).replace(/\.\d+$/, '')}
                    </button>
                  )}
                  <span className="ve-check-text">{f.text}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </>
  );
}
