import { Icon } from '../ui.jsx';
import { Section, Field, Seg, Label } from '../design/designFields.jsx';
import * as E from './edit.js';
import { follow } from './follow.js';
import {
  LIFT_FILLS,
  LIFT_GROW,
  boxOnFrame,
  cameraOf,
  cropAway,
  dragBox,
  fillOf,
  liftable,
  liftsAtOneSpeed,
  moveInPicture,
  recordingOf,
  squareBox,
} from './lift.js';
import { cropOf } from './frame.js';

/* Lifting a camera burned into a recording out as its own clip (lift.js), in
   the inspector and on the stage. Asked for, it's looked for in the clip's
   frames (liftFind.js) and shown as a box on the frame, to drag if it's off;
   Lift it makes the two clips, one step to undo. On the recording after that:
   what fills the box, and the box again. On the camera: where its sound is,
   and back where it was. */

const SHAPES = [
  ['circle', 'Circle'],
  ['round', 'Rounded'],
  ['box', 'Box'],
];
const shapeWord = (l) =>
  l.shape === 'circle' ? 'circle' : l.r > 0 ? 'round' : 'box';
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/** A file's second `s` as it's said: "0:12". */
const when = (s) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function Finding({ lifting, ops, ar }) {
  const l = lifting;
  const said = l.failed
    ? 'This file can’t be read here, so drag the box onto the camera.'
    : !l.found
      ? 'No camera found. Drag the box onto it, or cancel if there isn’t one.'
      : l.spans?.length
        ? `It shows ${l.spans.map(([a, b]) => `${when(a)} to ${when(b)}`).join(', ')} of the file. Only ${l.spans.length === 1 ? 'that part of the clip is' : 'those parts of the clip are'} lifted: the clip’s cut there, and the rest stays as it is.`
        : 'Found it. Drag the box if it’s off.';
  const shape = (v) => {
    if (v === 'circle')
      return ops.liftDraft({ shape: 'circle', box: squareBox(l.box, ar) });
    return ops.liftDraft({
      shape: 'round',
      r: v === 'box' ? 0 : l.r > 0 ? l.r : 0.12,
    });
  };
  return (
    <Section title={l.adjust ? 'The box' : 'Camera in the video'}>
      <Label tone="ve-hint">
        {l.adjust
          ? 'Drag it onto the camera. The recording shows as it is in its file until you’re done.'
          : said}
      </Label>
      <Seg
        col="all"
        label="Shape"
        value={shapeWord(l)}
        options={SHAPES.map(([v, label]) => ({ v, label }))}
        onChange={shape}
      />
      {shapeWord(l) === 'round' && (
        <Field
          prefix="Corners"
          tip="Corners"
          unit=""
          suffix="%"
          col="ab"
          min={1}
          max={50}
          value={String(Math.round(l.r * 100))}
          onChange={(s) =>
            num(s) != null && ops.liftDraft({ r: clamp(num(s), 1, 50) / 100 })
          }
        />
      )}
      <button
        type="button"
        className="btn btn-sm btn-primary"
        style={{ gridColumn: '1 / -1' }}
        onClick={() => ops.liftGo()}
      >
        {l.adjust ? 'Done' : 'Lift it'}
      </button>
      <button
        type="button"
        className="btn btn-sm"
        style={{ gridColumn: '1 / -1' }}
        onClick={() => ops.liftCancel()}
      >
        Cancel
      </button>
    </Section>
  );
}

/** What the inspector says of a camera lifted or to lift, for clip `c`. */
export function LiftSection({ c, edit, ops, lifting, dims }) {
  const d = (c.asset && dims?.(c)) || null;
  const ar = d?.w > 0 && d?.h > 0 ? d.w / d.h : c.ar > 0 ? c.ar : 16 / 9;
  if (lifting?.id === c.id && lifting.box)
    return <Finding lifting={lifting} ops={ops} ar={ar} />;
  // The camera.
  if (c.lifted) {
    const from = recordingOf(edit, c);
    return (
      <Section title="Lifted out">
        <Label tone="ve-hint">
          It has no sound: what’s said stays on{' '}
          {from ? 'the recording' : 'the clip it came from'}, so it’s only heard
          once. Record over it and your take’s sound replaces that.
        </Label>
        {from && (
          <>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => ops.camBack(c.id)}
            >
              <Icon name="undo" />
              Back in place
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => ops.liftBack(c.id)}
            >
              Put it back
            </button>
          </>
        )}
      </Section>
    );
  }
  // The recording with it gone.
  if (c.lift) {
    const fill = fillOf(c);
    const cam = cameraOf(edit, c);
    const can = cropAway(
      c.lift.box,
      (c.lift.away ? c.lift.was : cropOf(c)) || undefined,
    );
    const F = E.frameOf(edit.ratio);
    return (
      <Section title="Camera lifted out">
        <Seg
          col="all"
          label="Under it"
          value={fill}
          options={LIFT_FILLS.filter(([v]) => v !== 'crop' || can).map(
            ([v, label]) => ({ v, label }),
          )}
          onChange={(v) => ops.liftFill(c.id, v)}
        />
        {fill !== 'crop' && (
          <Field
            prefix="Edge"
            tip="How far the fill reaches"
            unit=""
            suffix="px"
            col="ab"
            min={0}
            max={200}
            value={String(Math.round((c.lift.grow ?? LIFT_GROW) * F.w))}
            onChange={(s, o) =>
              num(s) != null &&
              ops.liftPut(
                c.id,
                { grow: clamp(num(s), 0, 200) / F.w },
                { merge: o?.merge && 'lift-edge' },
              )
            }
          />
        )}
        <Label tone="ve-hint">
          {fill === 'crop'
            ? 'The box is out of the frame, the rest a little larger.'
            : fill === 'lines'
              ? 'Nothing was recorded under the camera, so it’s filled from round it, flat panels and straight lines running on through. What was in there isn’t.'
              : 'Nothing was recorded under the camera, so it’s filled from round it. On a busy picture that shows as a soft patch: keep a camera over it, or crop it away.'}
        </Label>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => ops.liftAdjust(c.id)}
        >
          Adjust the box
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => ops.liftBack(c.id)}
        >
          Put it back
        </button>
        {cam && (
          <button
            type="button"
            className="fz-field ve-layer"
            style={{ gridColumn: '1 / -1' }}
            onClick={() => ops.select([cam.id])}
          >
            <Icon name="webcam" />
            <span className="lv-ellipsis">The camera</span>
            <Icon name="chev-r" />
          </button>
        )}
      </Section>
    );
  }
  // Ramped (speedMap.js): the camera would fall out of step with it.
  if (!liftable(c) && liftsAtOneSpeed(c))
    return (
      <Section title="Camera in the video">
        <button
          type="button"
          className="btn btn-sm"
          style={{ gridColumn: '1 / -1' }}
          disabled
        >
          <Icon name="webcam" />
          Lift the camera out
        </button>
        <Label tone="ve-hint">
          Its speed ramps. Set it to one speed (Speed › One speed) to lift its
          camera out.
        </Label>
      </Section>
    );
  if (!liftable(c)) return null;
  const finding = lifting?.id === c.id;
  return (
    <Section title="Camera in the video">
      <button
        type="button"
        className="btn btn-sm"
        style={{ gridColumn: '1 / -1' }}
        disabled={finding}
        onClick={() => ops.liftFind(c.id)}
      >
        {finding ? (
          <span className="spin" aria-hidden="true" />
        ) : (
          <Icon name="webcam" />
        )}
        {finding ? 'Looking for it' : 'Lift the camera out'}
      </button>
      <Label tone="ve-hint">
        A webcam burned into the picture becomes its own clip, to move, reshape
        or record over. Free.
      </Label>
    </Section>
  );
}

const CORNERS = ['tl', 'tr', 'bl', 'br'];
const SIDES = ['t', 'b', 'l', 'r'];
/** The box being set on the stage: on recording `shot`'s picture, `k` screen
    pixels a frame pixel. What's outside it dims. Dragged, it moves; its handles
    size it. */
export function LiftBox({ shot, F, k, d, lifting, ops }) {
  // (Set again on one cropped away: the picture's shown as it is in its file.)
  const c =
    lifting.adjust && shot.clip.lift?.away
      ? { ...shot.clip, crop: shot.clip.lift.was }
      : shot.clip;
  const P = shot.pose;
  const b = boxOnFrame(c, P, F, d, lifting.box);
  const circle = lifting.shape === 'circle';
  const ar = d.w / d.h;
  const start = (e, h) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const from = lifting.box;
    const x0 = e.clientX,
      y0 = e.clientY;
    follow(
      el,
      (ev) => {
        const [dx, dy] = moveInPicture(
          c,
          P,
          F,
          d,
          (ev.clientX - x0) / k,
          (ev.clientY - y0) / k,
        );
        ops.liftDraft({ box: dragBox(from, h, dx, dy, { round: circle, ar }) });
      },
      () => {},
    );
  };
  const side = Math.min(b.w, b.h);
  const r = circle
    ? '50%'
    : `${Math.round(Math.min(lifting.r ?? 0, 0.5) * side * k)}px`;
  return (
    <div className="ve-lift-layer">
      <div
        className="ve-lift"
        style={{
          left: b.cx * k,
          top: b.cy * k,
          width: b.w * k,
          height: b.h * k,
          borderRadius: r,
          transform: `translate(-50%, -50%) rotate(${b.rot || 0}deg)`,
        }}
        onPointerDown={(e) => start(e, 'move')}
      >
        <span className="ve-sel-tag">
          <Icon name="webcam" />
          <span>Camera</span>
        </span>
        {(circle ? CORNERS : [...CORNERS, ...SIDES]).map((h) => (
          <i
            key={h}
            className={'ve-h ' + h}
            onPointerDown={(e) => start(e, h)}
          />
        ))}
      </div>
    </div>
  );
}
