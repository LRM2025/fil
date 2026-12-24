import { useState, useSyncExternalStore } from 'react';
import { Icon, KCOL, useUI } from '../ui.jsx';
import {
  Section,
  Field,
  Select,
  Seg,
  IconBtn,
  Check,
  ColorRow,
  Label,
  at,
} from '../design/designFields.jsx';
import { FontField } from '../design/FontPicker.jsx';
import * as E from './edit.js';
import {
  ANIMS,
  MOTIONS,
  TRANSITIONS,
  TRANS_DUR,
  TEXT_POS,
  animsFor,
  carryInto,
  fontNamesOf,
  keyableFor,
  keyTimes,
  valueAt,
} from './frame.js';
import { cropAt, easeAt, noCrop } from './keys.js';
import {
  ANIMS_MAX,
  FADES,
  GROUP_UNITS,
  LOOPS,
  MASKS,
  ORDERS,
  STRONG,
  TEXT_UNITS,
  WIPES,
  animName,
  animsOf,
  loopDur,
  withAnims,
} from './anims.js';
import { isRound, pathPoints, roundAll, withPoints } from './paths.js';
import { splitOf, splitRoom } from './splits.js';
import { RAMPS, overrun, ramped, speedAt } from './speedMap.js';
import KeyDiamonds from './KeyDiamonds.jsx';
import { EaseEditor } from './EaseEditor.jsx';
import ShapeSection from './ShapeInspector.jsx';
import * as C from './captions.js';
import * as CH from './chapterMarks.js';
import ClipMedia from './ClipMedia.jsx';
import SceneSection from './SceneSection.jsx';
import { tieOf } from './sceneFold.js';
import ScreenLook from './ScreenLook.jsx';
import { isScreen, screenish } from './screenFx.js';
import {
  shapeAt,
  shapeChange,
  CAM_BOXES,
  CAM_FILLS,
  CAM_SHAPES,
  CAM_SPLITS,
  camLayoutOf,
  camShapeOf,
  isRec,
  toRecord,
} from './record.js';
import { LiftSection } from './LiftCamera.jsx';
import {
  keptUnder,
  picksUp,
  saidUnder,
  saysOwnTake,
  speaks,
} from './rerecord.js';
import EyeContactSection from './EyeContactSection.jsx';
import CamerasSection from './CamerasSection.jsx';
import TakeCheck from './TakeCheck.jsx';
import ShapeNotes, { BackRow } from './ShapeNotes.jsx';
import { hasBack } from './fitBack.js';
import { fitPatch, plainScene, scenesOff } from './reshape.js';
import TakesSection from './RecTakes.jsx';
import { SCENE_LOOKS, brandCustom } from '../../data/sceneStyles.js';
import { TYPE_PAIRS, PAIR_BY_ID } from '../../data/sceneFonts.js';
import { bytes } from '../../data/fileSizes.js';
import ClipClean from './ClipClean.jsx';
import ClipMatte from './ClipMatte.jsx';
import { BackPicks } from './CamLook.jsx';
import { DUCK, ROLES, duckOf } from './mix.js';
import { isKit } from './inserts.js';
import EffectsSection from '../EffectsSection.jsx';
import { CUTS, CUT_BLUR } from './cutout.js';
import { DOF_MAX, PERSP_MAX, PERSP_MIN, TILT_MAX } from './tilt.js';
import { MIXED, shared } from './many.js';
import { MATTES, hiddenAbove, mattesOf } from './trackMattes.js';
import {
  camerasUnder,
  canBehind,
  cutFor,
  namedLane,
  personClips,
} from './behind.js';
import { money } from '../../data/money.js';

/* The video editor's inspector (VideoEditor.jsx): with nothing picked, the
   video's shape, frame rate, background and captions; with a clip, its timing, its
   place and size (each with a keyframe at the playhead), its effects
   (EffectsSection.jsx), its motion path (drawn, rounded, turned along),
   how it moves, its animations stacked (in, while it shows, out; words by
   line, word or letter, a group by layer, one after another), the
   transition into it, its sound (its volume, keyframed like its place,
   what it is, how quiet it goes under voices, and Studio Sound), and
   words' look. A group: its layers, place and animations. A few clips:
   what one clip's has that they can all take, shared or Mixed (many.js),
   grouping them, and their ins one after another. */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const secs = (n) => String(r2(n));
const KIND_LABEL = {
  video: 'Video',
  image: 'Picture',
  audio: 'Sound',
  text: 'Words',
  shape: 'Shape',
  group: 'Group',
};
const KIND_ICON = {
  video: 'film',
  image: 'image',
  audio: 'music',
  text: 'type',
  shape: 'square',
  group: 'group',
};
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const WEIGHTS = [
  [300, 'Light'],
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'Semibold'],
  [700, 'Bold'],
  [800, 'Extra bold'],
];
// The weights to pick from, with its own between them (a scene's 560).
const weightsFor = (w) => {
  const list = WEIGHTS.map(([v, l]) => ({ v, label: l }));
  return !w || WEIGHTS.some(([v]) => v === w)
    ? list
    : [...list, { sep: true }, { v: w, label: String(w) }];
};
// The keyframes Layout's fields set.
const LAYOUT_KEYS = ['x', 'y', 'scale', 'rot', 'opacity', 'blur', 'rx', 'ry'];
const POS_TIP = {
  tl: 'Top left',
  t: 'Top',
  tr: 'Top right',
  l: 'Left',
  c: 'Middle',
  r: 'Right',
  bl: 'Bottom left',
  b: 'Bottom',
  br: 'Bottom right',
};
export const KEYS = [
  ['Space', 'Play or pause'],
  ['J K L', 'Back, stop, forward (again: faster)'],
  ['K + J L', 'A frame back or on'],
  ['← →', 'A frame back or on (⇧ a second); in View, 5 seconds (⇧ 10)'],
  ['↑ ↓', 'The cut before or after'],
  ['I O', 'Mark In and Out'],
  ['⌥X', 'Clear In and Out'],
  ['⌘L', 'Loop (In to Out when marked)'],
  ['F', 'Full screen'],
  ['S', 'Split at the playhead'],
  ['Q W', 'Trim to the playhead'],
  [', .', 'Nudge a frame (⇧ ten)'],
  ['M', 'Add a marker at the playhead'],
  ["; '", 'The marker before or after'],
  ['⇧M', 'Add a chapter at the playhead'],
  ['⌥F', 'Freeze frame at the playhead'],
  ['Y T V', 'Slip, Roll, Select'],
  ['⌫', 'Delete (⇧ closes the gap)'],
  ['⌥⌫', 'Delete a scene, not what plays during it'],
  ['⌘D', 'Duplicate'],
  ['⌘G ⇧⌘G', 'Group, ungroup'],
  ['⌘C ⌘V', 'Copy, paste at the playhead'],
  ['⌥⌘C ⌥⌘V', 'Copy a clip’s motion, paste it on those picked'],
  ['⌥ drag', 'Drag a copy'],
  ['` drag', 'Move a scene, not what plays during it'],
  ['⌘ drag', 'Move without snapping'],
  ['N', 'Snapping on or off'],
  ['⇧K', 'Auto-keyframe: changes at the playhead set keyframes'],
  ['+ −', 'Zoom the timeline'],
  ['⇧Z', 'See the whole edit'],
  ['Z', 'Zoom to the chapter at the playhead'],
];

// The playhead as far as the inspector shows it for clips `clips`: the
// time while one of them has keyframes (their values there), else only
// whether it's over the one picked, so playing or scrubbing doesn't draw
// the inspector again on every frame.
function seenTime(clips, t) {
  if (!clips.length || clips.some((c) => c.keys)) return t;
  if (clips.length > 1) return 0;
  const c = clips[0];
  return t < c.at - 1e-6
    ? c.at - 1
    : t > E.endOf(c) + 1e-6
      ? E.endOf(c) + 1
      : c.at;
}

export default function VideoInspector({
  edit,
  sel,
  ops,
  clock,
  nameOf,
  textRef,
  cues = [],
  capRun,
  media,
  mix,
  autoKey,
  pathPen,
  lifting = null,
}) {
  const clips = sel.map((id) => E.clipOf(edit, id)).filter(Boolean);
  const t = useSyncExternalStore(clock.sub, () => seenTime(clips, clock.get()));
  if (!clips.length)
    return (
      <EditSettings
        edit={edit}
        ops={ops}
        cues={cues}
        capRun={capRun}
        media={media}
      />
    );
  if (clips.length > 1)
    return <Many clips={clips} edit={edit} ops={ops} media={media} t={t} />;
  const c = clips[0];
  const lt = clamp(t - c.at, 0, c.dur);
  const inside = t >= c.at - 1e-6 && t <= E.endOf(c) + 1e-6;
  const seen = c.kind !== 'audio';
  const group = c.kind === 'group';
  // An HTML scene is silent, but plays from a point and at a speed.
  // (A placeholder still to be recorded has no file to hear.)
  // (Nor one lifted out of a recording: what's said is on the recording.)
  // (A freeze frame holds one frame, silent: freeze.js.)
  const freeze = E.isFreeze(c);
  const heard =
    (c.kind === 'video' || c.kind === 'audio') &&
    !c.html &&
    !toRecord(c) &&
    !c.lifted &&
    !freeze;
  const timed = heard || !!c.html || !!c.lifted;
  const set = (patch, o) => ops.patch(c.id, patch, o);
  const cut = E.cutsOf(edit).find((x) => x.clip.id === c.id);

  // A field that keyframes can change, at its value at the playhead, and
  // then the diamonds for its row (`keys`).
  const keyed = (
    prop,
    label,
    { col, suffix, scale = 1, step = 1, min, max, tip, icon, keys },
  ) => {
    const v = valueAt(c, prop, lt) * scale;
    return [
      <Field
        key={prop}
        prefix={label}
        icon={icon}
        tip={tip}
        unit=""
        suffix={suffix}
        step={step}
        min={min}
        max={max}
        col={col}
        value={String(r1(v))}
        onChange={(s, o) => {
          const n = num(s);
          if (n != null)
            ops.setProps(
              c.id,
              { [prop]: clamp(n, min ?? -Infinity, max ?? Infinity) / scale },
              { merge: o?.merge && 'f-' + prop },
            );
        }}
      />,
    ].concat(
      keys
        ? [
            <KeyDiamonds
              key={prop + 'k'}
              c={c}
              props={keys}
              lt={lt}
              inside={inside}
              ops={ops}
            />,
          ]
        : [],
    );
  };
  const can = keyableFor(c);

  const size = c.asset ? media?.file?.(c)?.asset?.size_bytes || 0 : 0;
  return (
    <>
      <header className="fz-head ve-ihead">
        <span
          className="fz-kind"
          style={{ color: c.kind === 'text' ? 'var(--fg-2)' : KCOL[c.kind] }}
        >
          <Icon
            name={
              isRec(c)
                ? c.rec === 'mic'
                  ? 'mic'
                  : c.rec === 'screen'
                    ? 'monitor'
                    : 'webcam'
                : freeze
                  ? 'freeze'
                  : KIND_ICON[c.kind]
            }
          />
        </span>
        <span className="fz-who">
          <b className="lv-ellipsis">
            {c.kind === 'text' ? c.text || 'Words' : nameOf(c)}
          </b>
          <small>
            {c.html
              ? 'Scene'
              : toRecord(c)
                ? 'To record'
                : group
                  ? `Group of ${E.membersOf(edit, c.id).length}`
                  : freeze
                    ? 'Freeze frame'
                    : KIND_LABEL[c.kind]}{' '}
            · {E.lengthLabel(c.dur)}
            {/* Its file's size (a picture's or a video's is in Media). */}
            {!(
              media &&
              (c.kind === 'video' || c.kind === 'image') &&
              !c.html
            ) && size > 0
              ? ` · ${bytes(size)}`
              : ''}
          </small>
        </span>
        <span className="fz-acts">
          {(group || c.grp) && (
            <IconBtn
              icon="unlink"
              tip="Ungroup"
              onClick={() => ops.ungroup([c.id])}
            />
          )}
          {c.node && (
            <IconBtn
              icon="canvas"
              tip="Show on canvas"
              onClick={() => ops.reveal(c.node)}
            />
          )}
          <IconBtn icon="dup" tip="Duplicate" onClick={() => ops.duplicate()} />
          <IconBtn
            icon="trash"
            tip="Delete"
            onClick={() => ops.remove(false)}
          />
        </span>
      </header>

      {isRec(c) && (
        <RecSection
          c={c}
          edit={edit}
          mix={mix}
          ops={ops}
          nameOf={nameOf}
          lt={lt}
          autoKey={autoKey}
          clock={clock}
        />
      )}
      {/* A voice that isn't a recording (a voiceover, muted or not): Record
          it again, as a camera's has Record again and the timeline's menu
          has it; not on music or an effect. */}
      {c.kind === 'audio' &&
        !c.rec &&
        speaks(c) &&
        !E.isFreeze(c) &&
        !['music', 'effect'].includes(c.role || mix?.roles?.get(c.id)) &&
        ops.recordWay && <VoiceAgain c={c} ops={ops} />}
      {isRec(c) && c.rr && c.asset && (
        <TakesSection c={c} edit={edit} ops={ops} media={media} />
      )}
      {/* A camera's take: its eyes redrawn looking into the lens (NVIDIA),
          the take in its pieces swapped for the video it makes. */}
      {c.rec === 'cam' && c.asset && !c.lifted && media?.eyes && (
        <EyeContactSection
          key={'eyes-' + c.asset}
          asset={media.assetOf(c.asset)}
          eyes={media.eyes}
          onShow={(a) => ops.swapTake(c.id, a)}
          onOff={() => ops.eyesOff(c.id)}
        />
      )}
      {isScreen(c) && (
        <ScreenLook
          key={'look-' + c.id}
          c={c}
          ops={ops}
          clock={clock}
          store={media?.store}
          plain={!c.rec}
        />
      )}
      {media &&
        (c.kind === 'video' || c.kind === 'image') &&
        !c.html &&
        !toRecord(c) &&
        !c.lifted && (
          <ClipMedia
            key={'media-' + c.id}
            c={c}
            media={media}
            name={nameOf(c)}
          />
        )}
      {media && !isScreen(c) && !c.rec && (
        <ScreenOffer c={c} ops={ops} media={media} name={nameOf(c)} />
      )}
      {/* A camera burned into it, as its own clip (lift.js). */}
      {(c.kind === 'video' || c.lift || c.lifted) && !freeze && (
        <LiftSection
          c={c}
          edit={edit}
          ops={ops}
          lifting={lifting}
          dims={ops.clipDims}
        />
      )}
      {c.html && (
        <SceneSection
          key={'scene-' + c.id}
          c={c}
          tie={tieOf(edit, c)}
          info={media?.sceneInfo?.(c)}
          ops={ops}
          media={media}
        />
      )}
      {(c.kind === 'video' || c.kind === 'image') &&
        c.asset &&
        !c.html &&
        !isScreen(c) && (
          // A person cut out, or the background behind them blurred
          // (cutout.js).
          <Section title="Background">
            <Seg
              col="all"
              label="Background"
              value={c.cut || ''}
              options={[
                { v: '', label: 'Keep' },
                ...CUTS.map(([v, label]) => ({ v, label })),
              ]}
              onChange={(v) => set({ cut: v || undefined })}
            />
            {c.cut === 'blur' && (
              <Field
                prefix="Blur"
                tip="Blur"
                unit=""
                col="ab"
                min={4}
                max={120}
                value={String(Math.round(c.cutBlur ?? CUT_BLUR))}
                onChange={(s, o) =>
                  num(s) != null &&
                  set(
                    { cutBlur: clamp(num(s), 4, 120) },
                    { merge: o?.merge && 'cutBlur' },
                  )
                }
              />
            )}
            {c.cut === 'remove' && (
              <BackPicks
                value={c.cutBg}
                onChange={(v) => set({ cutBg: v })}
                pictures={media?.backs?.pictures}
                onFile={media?.backs?.upload}
              />
            )}
            {c.cut === 'remove' && !c.cutBg && (
              <Label tone="ve-hint">
                What’s on the lanes under it shows round them.
              </Label>
            )}
            {/* (Something sits behind the person: they're cut out to be drawn
              again over it, behind.js, with these edges too.) */}
            {!c.cut && personClips(edit).has(c.id) && (
              <Label tone="ve-hint">
                Something sits behind the person: they’re cut out and drawn
                again over it.
              </Label>
            )}
            {(c.cut || personClips(edit).has(c.id)) &&
              c.kind === 'video' &&
              media?.matte && (
                <ClipMatte key={c.id} c={cutFor(edit, c)} matte={media.matte} />
              )}
          </Section>
        )}

      {c.kind === 'text' && (
        <Section title="Words">
          <TextArea c={c} ops={ops} textRef={textRef} />
          <FontField
            value={c.font || 'Inter'}
            fonts={fontNamesOf(edit)}
            ownTitle="In this video"
            onChange={(v) => set({ font: v })}
          />
          <Select
            col="a"
            tip="Weight"
            value={c.weight || 400}
            options={weightsFor(c.weight)}
            onChange={(v) => set({ weight: v })}
          />
          {keyed('size', 'Size', {
            col: 'b',
            min: 8,
            max: 600,
            tip: 'Size',
            keys: ['size'],
          })}
          <ColorRow
            value={valueAt(c, 'color', lt)}
            tip="Colour"
            onChange={(v) =>
              v && ops.setProps(c.id, { color: v }, { merge: 'color' })
            }
          />
          <KeyDiamonds
            c={c}
            props={['color']}
            lt={lt}
            inside={inside}
            ops={ops}
          />
          {c.bg ? (
            <ColorRow
              value={c.bg}
              tip="Background"
              onChange={(v) => set({ bg: v }, { merge: 'bg' })}
              onRemove={() => set({ bg: undefined })}
            />
          ) : (
            <button
              type="button"
              className="fz-add ve-add-bg"
              onClick={() => set({ bg: '#000000b3' })}
            >
              <Icon name="plus" />
              Background
            </button>
          )}
          <Seg
            col="a"
            label="Align"
            value={c.align || 'center'}
            options={[
              { v: 'left', icon: 'txt-l', tip: 'Align left' },
              { v: 'center', icon: 'txt-c', tip: 'Align centre' },
              { v: 'right', icon: 'txt-r', tip: 'Align right' },
            ]}
            onChange={(v) => set({ align: v })}
          />
          <div
            className="ve-spots"
            style={{ gridColumn: '2 / 4' }}
            role="group"
            aria-label="Where on the frame"
          >
            {TEXT_POS.map((p) => (
              <button
                key={p}
                type="button"
                className={(c.pos || 'c') === p ? 'on' : undefined}
                aria-label={POS_TIP[p]}
                data-tip={POS_TIP[p]}
                onClick={() =>
                  set({
                    pos: p,
                    x: 0,
                    y: 0,
                    keys: c.keys && { ...c.keys, x: undefined, y: undefined },
                  })
                }
              >
                <i />
              </button>
            ))}
          </div>
          {keyed('ls', 'Gap', {
            col: 'a',
            icon: 'letter-sp',
            tip: 'Letter spacing',
          })}
          <Field
            icon="line-height"
            tip="Line height"
            unit=""
            col="b"
            step={0.05}
            value={String(r2(c.lh ?? 1.15))}
            onChange={(s, o) =>
              num(s) != null &&
              set({ lh: clamp(num(s), 0.6, 3) }, { merge: o?.merge && 'lh' })
            }
          />
          <KeyDiamonds c={c} props={['ls']} lt={lt} inside={inside} ops={ops} />
          <Check
            col="all"
            on={!!c.upper}
            label="Capitals"
            onChange={(v) => set({ upper: v || undefined })}
          />
          <Check
            col="all"
            on={!!c.italic}
            label="Italic"
            onChange={(v) => set({ italic: v || undefined })}
          />
          {!c.bg && (
            <Check
              col="all"
              on={c.shadow !== false}
              label="Soft shadow"
              onChange={(v) => set({ shadow: v ? undefined : false })}
            />
          )}
        </Section>
      )}

      {c.kind === 'shape' && (
        <ShapeSection c={c} ops={ops} lt={lt} inside={inside} />
      )}
      {group && <LayersSection g={c} edit={edit} ops={ops} nameOf={nameOf} />}
      {c.grp && E.groupOf(edit, c) && (
        <Section title="Group">
          <button
            type="button"
            className="fz-field ve-layer"
            style={at('all')}
            onClick={() => ops.select([c.grp])}
          >
            <Icon name="group" />
            <span className="lv-ellipsis">In {nameOf(E.groupOf(edit, c))}</span>
            <Icon name="chev-r" />
          </button>
        </Section>
      )}

      {group ? (
        <Section title="Timing">
          <Field
            prefix="Start"
            tip="Where it starts (its layers move with it)"
            unit=""
            suffix="s"
            step={0.1}
            min={0}
            col="a"
            value={secs(c.at)}
            onChange={(s, o) =>
              num(s) != null &&
              ops.change(
                (e) =>
                  E.moveClips(
                    e,
                    [c.id],
                    Math.max(0, num(s)) - E.clipOf(e, c.id).at,
                  ),
                { merge: o?.merge && 'at-' + c.id },
              )
            }
          />
          <Label tone="ve-hint" col="b">
            As long as its layers
          </Label>
        </Section>
      ) : (
        <Section title="Timing">
          <Field
            prefix="Start"
            tip="Where it starts"
            unit=""
            suffix="s"
            step={0.1}
            min={0}
            col="a"
            value={secs(c.at)}
            onChange={(s, o) =>
              num(s) != null &&
              ops.retime(
                c.id,
                { at: Math.max(0, num(s)) },
                { merge: o?.merge && 'at-' + c.id },
              )
            }
          />
          <Field
            prefix="Length"
            tip="How long it shows"
            unit=""
            suffix="s"
            step={0.1}
            min={E.MIN_DUR}
            col="b"
            value={secs(c.dur)}
            onChange={(s, o) =>
              num(s) != null &&
              ops.retime(
                c.id,
                { dur: num(s) },
                { merge: o?.merge && 'dur-' + c.id },
              )
            }
          />
          {freeze && (
            <Field
              prefix="Frame"
              tip="The moment of its file it holds"
              unit=""
              suffix="s"
              step={1 / (edit.fps || 30)}
              min={0}
              col="a"
              value={secs(c.freeze)}
              onChange={(s, o) => {
                if (num(s) == null) return;
                const f = E.r3(
                  clamp(
                    num(s),
                    0,
                    c.len > 0 ? c.len - 1 / (edit.fps || 30) : E.MAX_LEN,
                  ),
                );
                ops.patch(
                  c.id,
                  { freeze: f, in: f || undefined },
                  { merge: o?.merge && 'freeze-' + c.id },
                );
              }}
            />
          )}
          {timed && (
            <>
              {/* Where in its file it starts: a slip (slipRoll.js), the clip
                staying where it is, as long as it is (an HTML scene: later
                into it, as before). */}
              <Field
                prefix="From"
                tip={
                  c.html
                    ? 'Where in the scene it starts'
                    : 'Where in its file it starts'
                }
                unit=""
                suffix="s"
                step={0.1}
                min={0}
                col="a"
                value={secs(c.in || 0)}
                onChange={(s, o) =>
                  num(s) != null &&
                  (c.html
                    ? ops.retime(
                        c.id,
                        { in: Math.max(0, num(s)) },
                        { merge: o?.merge && 'in-' + c.id },
                      )
                    : ops.slip(
                        c.id,
                        { from: Math.max(0, num(s)) },
                        { merge: o?.merge && 'in-' + c.id },
                      ))
                }
              />
              <SpeedRow
                c={c}
                lt={lt}
                inside={inside}
                autoKey={autoKey}
                ops={ops}
              />
            </>
          )}
        </Section>
      )}

      {seen && (
        <Section
          title="Layout"
          actions={
            (c.x ||
              c.y ||
              (c.scale ?? 1) !== 1 ||
              c.rot ||
              (c.opacity ?? 1) !== 1 ||
              c.blur ||
              c.rx ||
              c.ry ||
              LAYOUT_KEYS.some((p) => c.keys?.[p])) && (
              <IconBtn
                icon="undo"
                tip="Back to as it was"
                onClick={() => {
                  // Its place, size, turn, opacity, blur and tilt, and their
                  // keyframes (its other looks' keyframes stay).
                  const keys = Object.fromEntries(
                    Object.entries(c.keys || {}).filter(
                      ([p]) => !LAYOUT_KEYS.includes(p),
                    ),
                  );
                  set({
                    x: undefined,
                    y: undefined,
                    scale: undefined,
                    rot: undefined,
                    opacity: undefined,
                    blur: undefined,
                    rx: undefined,
                    ry: undefined,
                    keys: Object.keys(keys).length ? keys : undefined,
                  });
                }}
              />
            )
          }
        >
          {c.kind !== 'text' && c.kind !== 'shape' && !group && !isRec(c) && (
            <Seg
              col="all"
              label="Fit"
              value={c.fit || 'cover'}
              options={[
                {
                  v: 'cover',
                  label: 'Fill the frame',
                  tip: 'Fill the frame, cropping the edges',
                },
                { v: 'contain', label: 'Show it all', tip: 'Show all of it' },
              ]}
              onChange={(v) => set(fitPatch(c, v, E.frameOf(edit.ratio)))}
            />
          )}
          {/* Shown whole, a plain scene: what's behind it where it doesn't reach the frame. */}
          {c.fit === 'contain' &&
            (c.kind === 'video' || c.kind === 'image') &&
            !group &&
            !isRec(c) &&
            plainScene(c, E.frameOf(edit.ratio), null, { bars: true }) && (
              <>
                <BackRow
                  back={c.back}
                  none
                  onChange={(back, o) =>
                    ops.patch(c.id, { back: back || undefined }, o)
                  }
                />
                {scenesOff(edit, { dims: ops.clipDims, sure: true }).length >
                  1 &&
                  hasBack(c) && (
                    <button
                      type="button"
                      className="btn btn-sm ve-shape-copy"
                      onClick={() => ops.scenesFit('fit', c.back)}
                    >
                      Use on all{' '}
                      {
                        scenesOff(edit, { dims: ops.clipDims, sure: true })
                          .length
                      }{' '}
                      scenes
                    </button>
                  )}
              </>
            )}
          {keyed('x', 'X', { col: 'a', tip: 'Across, from the middle' })}
          {keyed('y', 'Y', {
            col: 'b',
            tip: 'Down, from the middle',
            keys: ['x', 'y'],
          })}
          {keyed('scale', 'Size', {
            col: 'a',
            suffix: '%',
            scale: 100,
            min: 5,
            max: 1000,
            tip: 'Size',
          })}
          {keyed('rot', 'Turn', {
            col: 'b',
            suffix: '°',
            tip: 'Turn',
            keys: ['scale', 'rot'],
          })}
          {keyed('opacity', 'Opacity', {
            col: 'a',
            suffix: '%',
            scale: 100,
            min: 0,
            max: 100,
            tip: 'Opacity',
          })}
          {keyed('blur', 'Blur', {
            col: 'b',
            min: 0,
            max: 400,
            tip: 'Blur',
            keys: ['opacity', 'blur'],
          })}
          {/* Tilted in 3D about its middle (tilt.js). */}
          {keyed('rx', 'Tilt X', {
            col: 'a',
            suffix: '°',
            min: -TILT_MAX,
            max: TILT_MAX,
            tip: 'Tilt back',
          })}
          {keyed('ry', 'Tilt Y', {
            col: 'b',
            suffix: '°',
            min: -TILT_MAX,
            max: TILT_MAX,
            tip: 'Tilt sideways',
            keys: ['rx', 'ry'],
          })}
          {/* Tilted, what's further or nearer than its middle blurred. */}
          {(c.rx ||
            c.ry ||
            c.keys?.rx?.length ||
            c.keys?.ry?.length ||
            c.dof) && (
            <>
              <Field
                prefix="Depth"
                tip="Depth of field"
                unit=""
                col="a"
                min={0}
                max={DOF_MAX}
                value={String(Math.round(c.dof || 0))}
                onChange={(s, o) =>
                  num(s) != null &&
                  set(
                    { dof: clamp(num(s), 0, DOF_MAX) || undefined },
                    { merge: o?.merge && 'dof' },
                  )
                }
              />
              {/* How far the camera is (empty: Fil's own), and where it looks from. */}
              <Field
                prefix="Camera"
                tip="Camera distance"
                unit=""
                col="b"
                min={PERSP_MIN}
                max={PERSP_MAX}
                ph="Auto"
                value={c.persp ? String(Math.round(c.persp)) : ''}
                onChange={(s, o) =>
                  set(
                    {
                      persp:
                        num(s) > 0
                          ? clamp(num(s), PERSP_MIN, PERSP_MAX)
                          : undefined,
                    },
                    { merge: o?.merge && 'persp' },
                  )
                }
              />
              {/* Where it's sharp: its own pixels from its middle (the target on the frame), keyed to follow what's in it. */}
              {c.dof > 0 &&
                keyed('focx', 'Focus X', { col: 'a', tip: 'Focus across' })}
              {c.dof > 0 &&
                keyed('focy', 'Focus Y', {
                  col: 'b',
                  tip: 'Focus down',
                  keys: ['focx', 'focy'],
                })}
              {Array.isArray(c.eye) && (
                <>
                  <Field
                    prefix="Eye X"
                    tip="Looks from, across"
                    unit=""
                    col="a"
                    value={String(Math.round(c.eye[0]))}
                    onChange={(s, o) =>
                      num(s) != null &&
                      set(
                        { eye: [num(s), c.eye[1]] },
                        { merge: o?.merge && 'eye' },
                      )
                    }
                  />
                  <Field
                    prefix="Eye Y"
                    tip="Looks from, down"
                    unit=""
                    col="b"
                    value={String(Math.round(c.eye[1]))}
                    onChange={(s, o) =>
                      num(s) != null &&
                      set(
                        { eye: [c.eye[0], num(s)] },
                        { merge: o?.merge && 'eye' },
                      )
                    }
                  />
                </>
              )}
            </>
          )}
          {/* A picture's or a video's corners (a shape's are in Shape). */}
          {can.includes('rad') &&
            c.kind !== 'shape' &&
            keyed('rad', '', {
              col: 'ab',
              icon: 'corners',
              min: 0,
              max: 2000,
              tip: 'Corners',
              keys: ['rad'],
            })}
          <Label tone="ve-hint">
            {!inside
              ? 'Move the playhead over the clip to set keyframes.'
              : autoKey
                ? 'Auto-keyframing: changes at the playhead set keyframes there.'
                : c.keys
                  ? 'Changes at the playhead set a keyframe there.'
                  : 'Set a keyframe (◆) to animate it from here, or turn on auto-keyframing (⇧K).'}
          </Label>
        </Section>
      )}

      {(c.kind === 'video' || c.kind === 'image') &&
        !c.html &&
        c.rec !== 'cam' &&
        !toRecord(c) && (
          <CropSection
            key={'crop-' + c.id}
            c={c}
            lt={lt}
            inside={inside}
            ops={ops}
          />
        )}

      {seen && c.keys && keyTimes(c).length > 0 && (
        <KeysSection c={c} lt={lt} ops={ops} />
      )}

      {seen && (
        <PathSection key={'path-' + c.id} c={c} ops={ops} pathPen={pathPen} />
      )}

      {seen && (
        <EffectsSection
          key={'fx-' + c.id}
          list={c.fx || []}
          kind={c.kind}
          size={Math.max(E.frameOf(edit.ratio).w, E.frameOf(edit.ratio).h)}
          hint={
            group
              ? 'Blur, a drop shadow, a glow or an outline, on all its layers as one.'
              : undefined
          }
          onChange={(fx, o) =>
            set({ fx }, { merge: o?.merge && o.merge + '-' + c.id })
          }
        />
      )}

      {canBehind(c) && <BehindSection c={c} edit={edit} set={set} />}
      {seen && (
        <MatteSection c={c} edit={edit} set={set} ops={ops} nameOf={nameOf} />
      )}

      {seen &&
        c.kind !== 'text' &&
        c.kind !== 'shape' &&
        !group &&
        !isRec(c) && (
          <Section title="Motion">
            <Select
              col={c.motion ? 'a' : 'ab'}
              tip="A slow move while it shows"
              value={c.motion || ''}
              options={[
                { v: '', label: 'Still' },
                ...MOTIONS.map(([v, l]) => ({ v, label: l })),
              ]}
              onChange={(v) => set({ motion: v || undefined })}
            />
            {c.motion && (
              <Field
                prefix="By"
                tip="How far"
                unit=""
                suffix="%"
                col="b"
                min={1}
                max={60}
                value={String(Math.round((c.amount ?? 0.1) * 100))}
                onChange={(s, o) =>
                  num(s) != null &&
                  set(
                    { amount: clamp(num(s), 1, 60) / 100 },
                    { merge: o?.merge && 'amount' },
                  )
                }
              />
            )}
          </Section>
        )}

      {seen && <AnimateSection key={'anim-' + c.id} c={c} set={set} />}

      {E.isScene(c) && (
        <Section title="Transition in">
          {cut ? (
            <>
              <Select
                col="a"
                tip="From the scene before"
                value={c.trans?.type || ''}
                options={[
                  { v: '', label: 'Cut' },
                  ...TRANSITIONS.map(([v, l]) => ({ v, label: l })),
                ]}
                onChange={(v) => ops.transition(c.id, v)}
              />
              <Field
                prefix=""
                icon="clock"
                tip="How long it takes"
                unit=""
                suffix="s"
                step={0.1}
                min={0.1}
                col="b"
                value={secs(c.trans?.dur ?? TRANS_DUR)}
                onChange={(s, o) =>
                  num(s) != null &&
                  c.trans &&
                  set(
                    { trans: { ...c.trans, dur: clamp(num(s), 0.1, 3) } },
                    { merge: o?.merge && 'trans' },
                  )
                }
              />
              <Label tone="ve-hint">From {nameOf(cut.from)}.</Label>
              <SplitRow c={c} cut={cut} ops={ops} nameOf={nameOf} />
            </>
          ) : (
            <Label tone="ve-hint">
              A transition goes between two scenes: put another video or picture
              straight before this one.
            </Label>
          )}
        </Section>
      )}

      {(((c.kind === 'video' || c.kind === 'image') && c.ov && !c.grp) ||
        group) && <CarrySection c={c} edit={edit} set={set} nameOf={nameOf} />}

      {heard && (
        <SoundSection
          c={c}
          lt={lt}
          inside={inside}
          ops={ops}
          set={set}
          role={mix?.roles?.get(c.id) ?? null}
        />
      )}
      {/* Studio Sound is for voices (or one that has it already). */}
      {heard &&
        c.asset &&
        !isKit(c.asset) &&
        media?.clean &&
        ((media.clean.can &&
          (c.role || mix?.roles?.get(c.id) || 'voice') === 'voice') ||
          c.clean?.id) && (
          <ClipClean key={'clean-' + c.asset} c={c} clean={media.clean} />
        )}
    </>
  );
}

/** Words, a shape, a picture or a scene over a camera: behind the person in
    it (behind.js), who's drawn again over it as it plays; which camera, when
    more than one plays under it. Shown once there's a camera under it. */
function BehindSection({ c, edit, set }) {
  const under = camerasUnder(edit, c);
  if (!c.behind && !under.length) return null;
  const lane = (id) => E.laneName(edit, E.trackOf(edit, id));
  const named = namedLane(edit, c);
  const who = named || under[0];
  return (
    <Section title="Depth">
      <Check
        col="all"
        on={!!c.behind}
        label="Behind the person"
        onChange={(v) => set({ behind: v || undefined })}
      />
      {c.behind && (under.length > 1 || (named && !under.includes(named))) && (
        <Select
          col="all"
          tip="Camera"
          value={named || ''}
          options={[
            { v: '', label: 'The camera under it' },
            ...under.map((id) => ({ v: id, label: lane(id) })),
          ]}
          onChange={(v) => set({ behind: v || true })}
        />
      )}
      {c.behind && (
        <Label tone="ve-hint">
          {!under.length
            ? 'No camera plays under it while it shows: put it on a lane over one.'
            : named && !under.includes(named)
              ? `Nothing on ${lane(named)} plays while it shows.`
              : `The person in ${lane(who)} is cut out and drawn over it as it plays, the lanes above still on top.`}
        </Label>
      )}
    </Section>
  );
}

/** What clip `c` is seen through (trackMattes.js): its matte (None,
    Shape, Brightness) and Inverted, and what that is on the lane above;
    and when it's a matte itself, what's seen through it (picked from
    here), as it isn't drawn. */
function MatteSection({ c, edit, set, ops, nameOf }) {
  const M = mattesOf(edit);
  const of = (M.mattes.get(c.id) || [])
    .map((id) => E.clipOf(edit, id))
    .filter(Boolean);
  const by =
    c.tm && M.through.has(c.id)
      ? [...M.mattes]
          .filter(([, list]) => list.includes(c.id))
          .map(([id]) => E.clipOf(edit, id))
          .filter(Boolean)
      : [];
  const names = (list) =>
    list.length > 1
      ? `${list.slice(0, -1).map(nameOf).join(', ')} and ${nameOf(list.at(-1))}`
      : nameOf(list[0]);
  // (A hidden lane is gone: it's seen through what's over that.)
  const hid = c.tm ? hiddenAbove(edit, c) : null;
  const gone = hid
    ? `${E.laneName(edit, E.trackOf(edit, hid))} is hidden, so it isn’t its matte. `
    : '';
  const said = !by.length
    ? `${gone}Nothing ${gone ? 'else ' : ''}plays on a lane above it, so ${c.tmInv ? 'all of it shows' : 'none of it shows'}: put words, a shape or a picture on the lane just above.`
    : gone +
      (c.tm === 'brightness'
        ? `Shows as much as ${names(by)} is ${c.tmInv ? 'dark' : 'bright'}, on the lane above.`
        : `Shows only where ${names(by)} ${c.tmInv ? 'isn’t' : 'is'}, on the lane above.`);
  return (
    <Section title="Matte">
      <Seg
        col="all"
        label="Matte"
        value={c.tm || ''}
        options={[
          { v: '', label: 'None' },
          ...MATTES.map(([v, label]) => ({ v, label })),
        ]}
        onChange={(v) =>
          set(v ? { tm: v } : { tm: undefined, tmInv: undefined })
        }
      />
      {c.tm && (
        <Check
          col="all"
          on={!!c.tmInv}
          label="Inverted"
          onChange={(v) => set({ tmInv: v || undefined })}
        />
      )}
      {c.tm && <Label tone="ve-hint">{said}</Label>}
      {of.length > 0 && (
        <button
          type="button"
          className="fz-field ve-layer"
          style={at('all')}
          onClick={() => ops.select(of.map((x) => x.id))}
        >
          <Icon name="layer-mask" />
          <span className="lv-ellipsis">Matte for {names(of)}</span>
          <Icon name="chev-r" />
        </button>
      )}
    </Section>
  );
}

/** A picture or video over the story straight after another on its lane
    (a camera's parts, windows, HTML layers), or a group after another:
    how it comes in from that one (frame.js carriesOf), a glide or a soft
    dissolve, or a cut. */
function CarrySection({ c, edit, set, nameOf }) {
  const tol = 1.5 / (edit.fps || 30);
  const kin = (o) =>
    c.kind === 'group'
      ? o.kind === 'group'
      : o.kind === 'video' || o.kind === 'image';
  const before = edit.clips.find(
    (o) =>
      o.id !== c.id &&
      o.track === c.track &&
      kin(o) &&
      Math.abs(E.endOf(o) - c.at) <= tol,
  );
  if (!before) return null;
  const x = carryInto(edit, c.id);
  // (A clip split in two plays on, with no cut to see; one with an
  // animation of its own comes in with that.)
  if (!x && !c.hard) return null;
  return (
    <Section title="Transition in">
      <Select
        col="a"
        tip="From the clip before"
        value={c.hard ? 'cut' : ''}
        options={[
          { v: '', label: x?.type === 'glide' ? 'Glide' : 'Soft dissolve' },
          { v: 'cut', label: 'Cut' },
        ]}
        onChange={(v) => set({ hard: v === 'cut' || undefined })}
      />
      <Label tone="ve-hint">
        {c.hard
          ? `Cuts from ${nameOf(before)}.`
          : x.type === 'glide'
            ? `Glides from where ${nameOf(before)} was to its own place, size and corners${x.swap ? ', the takes swapping at its fastest' : ' as they cross-fade'}.`
            : `Cross-fades ${x.swap ? 'quickly ' : ''}from ${nameOf(before)}.`}
      </Label>
    </Section>
  );
}

/** A scene's sound at the cut into it (splits.js): with the picture, a J
    cut (its sound starts early) or an L cut (the sound before carries on
    over it), and for how long. */
function SplitRow({ c, cut, ops, nameOf }) {
  const sound = (x) => x.kind === 'video' && !!x.asset && !x.html;
  if (!sound(c) && !sound(cut.from)) return null;
  const s = splitOf(cut);
  const room = splitRoom(cut);
  const most = s > 0 ? room.j : room.l;
  return (
    <>
      <Select
        col="a"
        icon="volume"
        tip="Sound at the cut"
        value={s > 0 ? 'j' : s < 0 ? 'l' : ''}
        options={[
          { v: '', label: 'With the picture' },
          { v: 'j', label: 'J cut' },
          { v: 'l', label: 'L cut' },
        ]}
        onChange={(v) => ops.splitCut(c.id, v || null)}
      />
      {s !== 0 && (
        <Field
          prefix=""
          icon="clock"
          tip="How long"
          unit=""
          suffix="s"
          step={0.1}
          min={0.05}
          max={most}
          col="b"
          strip={false}
          value={secs(Math.abs(s))}
          onChange={(v, o) =>
            num(v) != null &&
            ops.setSplit(c.id, Math.sign(s) * clamp(num(v), 0.05, most), {
              merge: o?.merge && 'split',
            })
          }
        />
      )}
      {s !== 0 && (
        <Label tone="ve-hint">
          {s > 0
            ? 'Its sound starts before its picture.'
            : `${nameOf(cut.from)}’s sound carries on over it.`}
        </Label>
      )}
    </>
  );
}

/** A take's sound matched to its lips (VideoEditor's ops.lipSync,
    lipSync.js): clips `ids`' takes measured on a click, each clip of
    them set to match; how far it's got while it measures, and whether
    they're as measured (`lips`). `takes`: how many files they are. */
function LipsRow({ ids, lips, ops, takes = 1 }) {
  const [at, setAt] = useState(null);
  const go = async () => {
    setAt(0);
    try {
      await ops.lipSync(ids, setAt);
    } finally {
      setAt(null);
    }
  };
  return (
    <>
      <div className="ve-lips">
        {lips && at == null && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => ops.lipsOff(ids)}
          >
            Use the sound as recorded
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          disabled={at != null}
          onClick={go}
        >
          {at != null
            ? `Matching the lips… ${Math.round(at * 100)}%`
            : takes > 1
              ? `Match the lips · ${takes} takes`
              : 'Match the lips'}
        </button>
      </div>
      {at == null && (
        <Label tone="ve-hint">
          {lips
            ? 'Its sound is matched to its lips, measured from the take.'
            : 'For takes of 20 s or more: measures where the lips and the voice line up, and sets Sync to match.'}
        </Label>
      )}
    </>
  );
}

/** A video's or a sound's: its volume (a keyframe at the playhead when it
    has volume keyframes, as the timeline's line shows them), fades, what
    it's heard as (mix.js: `role`, Fil's guess shown until one's picked)
    and how loud it plays while someone speaks. */
function SoundSection({ c, lt, inside, ops, set, role }) {
  const keyed = !!c.keys?.vol?.length;
  const vol = valueAt(c, 'vol', lt);
  const duck = duckOf(c, c.role || role);
  const kind = c.role || role;
  return (
    <Section
      title="Sound"
      actions={
        <KeyDiamonds c={c} props={['vol']} lt={lt} inside={inside} ops={ops} />
      }
    >
      <Slide
        label="Volume"
        value={Math.round(vol * 100)}
        min={0}
        max={200}
        unit="%"
        def={100}
        onChange={(v, o) => ops.setProps(c.id, { vol: v / 100 }, o)}
      />
      <Field
        prefix="In"
        tip="Fade in"
        unit=""
        suffix="s"
        step={0.1}
        min={0}
        col="a"
        value={secs(c.fadeIn || 0)}
        onChange={(s, o) =>
          num(s) != null &&
          set(
            { fadeIn: clamp(num(s), 0, c.dur / 2) || undefined },
            { merge: o?.merge && 'fadeIn' },
          )
        }
      />
      <Field
        prefix="Out"
        tip="Fade out"
        unit=""
        suffix="s"
        step={0.1}
        min={0}
        col="b"
        value={secs(c.fadeOut || 0)}
        onChange={(s, o) =>
          num(s) != null &&
          set(
            { fadeOut: clamp(num(s), 0, c.dur / 2) || undefined },
            { merge: o?.merge && 'fadeOut' },
          )
        }
      />
      {c.kind === 'video' && (
        <Field
          prefix="Sync"
          tip="Its sound later (+) or earlier (−), for a camera whose picture arrives late"
          unit=""
          suffix="ms"
          step={10}
          col="all"
          value={String(Math.round((c.sd || 0) * 1000))}
          onChange={(s, o) => {
            const ms = num(s);
            if (ms == null) return;
            const sd = clamp(Math.round(ms), -1000, 1000) / 1000;
            // A camera take's: new camera takes start with it too.
            if (c.rec === 'cam') {
              try {
                localStorage.setItem('fil.ve.camSync2', JSON.stringify(sd));
              } catch {
                /* private window */
              }
            }
            // (Set by hand: no longer as measured against its lips.)
            ops.lookMany
              ? ops.lookMany([c.id], () => ({
                  sd: sd || undefined,
                  lipMatch: undefined,
                }))
              : set(
                  { sd: sd || undefined, lipMatch: undefined },
                  { merge: o?.merge && 'sd' },
                );
          }}
        />
      )}
      {c.kind === 'video' && c.asset && (
        <LipsRow ids={[c.id]} lips={c.lipMatch === c.asset} ops={ops} />
      )}
      <Check
        col="all"
        on={!!c.mute}
        label="Muted"
        onChange={(v) => set({ mute: v || undefined })}
      />
      <Seg
        col="all"
        label="What it is"
        value={c.role || null}
        ph={role}
        options={ROLES.map(([v, label]) => ({ v, label, off: null }))}
        onChange={(v) => set({ role: v || undefined })}
      />
      <Check
        col="all"
        on={duck != null}
        label="Quieter under voices"
        onChange={(v) =>
          set({ duck: v ? (kind === 'music' ? undefined : DUCK) : false })
        }
      />
      {duck != null && (
        <Slide
          label="Under voices"
          value={Math.round(duck * 100)}
          min={0}
          max={90}
          unit="%"
          def={Math.round(DUCK * 100)}
          onChange={(v, o) => set({ duck: v / 100 }, o)}
        />
      )}
      <Label tone="ve-hint">
        {keyed
          ? inside
            ? 'Changes here set a volume keyframe at the playhead.'
            : 'Move the playhead over the clip to change its volume keyframes.'
          : duck != null
            ? `Goes to ${Math.round(duck * 100)}% while someone speaks, and back up between sentences.`
            : kind === 'voice'
              ? 'A voice: music goes quieter while it speaks.'
              : 'Drag the line on its waves to set its volume; ⌥-click the line for a keyframe.'}
      </Label>
    </Section>
  );
}

/** A video or picture that looks like a screen recording or a screenshot
    (screenFx.js screenish): drawn as one, on a background with round
    corners and a shadow, zooming in (ScreenLook.jsx). Any other has it in
    its menu. */
function ScreenOffer({ c, ops, media, name }) {
  if (!((c.kind === 'video' || c.kind === 'image') && c.asset && !c.html))
    return null;
  const f = media.file(c);
  if (!screenish(`${f.asset?.name || ''} ${name || ''}`, f.w, f.h, c.kind))
    return null;
  return (
    <Section title={c.kind === 'image' ? 'Screenshot' : 'Screen recording'}>
      <Label tone="ve-hint">
        {c.kind === 'image'
          ? 'Put it on a background with round corners and a shadow, and zoom in on what matters.'
          : 'Put it on a background with round corners and a shadow, and zoom in where it changes, as Screen Studio does.'}
      </Label>
      <button
        type="button"
        className="btn btn-sm"
        style={{ gridColumn: '1 / -1' }}
        onClick={() => ops.screenLook(c.id, true)}
      >
        <Icon name="monitor" />
        Use the screen look
      </button>
    </Section>
  );
}

// Names, as a sentence reads them: "A", "A and B", "A, B and 3 more".
const names = (list) =>
  list.length <= 2
    ? list.join(' and ')
    : `${list[0]}, ${list[1]} and ${list.length - 2} more`;

/** A recording's (record.js): record into it, or again (rerecord.js says
    what it records, in time). */
function RecSection({
  c,
  edit,
  mix,
  ops,
  nameOf = (x) => x.name || 'the clip',
  lt,
  autoKey,
  clock,
}) {
  const screen = c.rec === 'screen',
    voice = c.rec === 'mic',
    cam = !screen && !voice;
  const what = screen ? 'your screen' : voice ? 'your voice' : 'yourself';

  // Its take's words read already (matching is free then).
  const words = !!(c.asset && C.trackFor(edit)?.words?.[c.asset]);
  // A camera or voice put in over what's said, or a camera with a take:
  // those words its script (rerecord.js pickUp), or its own (`own`); what's
  // said there without captions yet, to make.
  const auto = picksUp(c);
  const under =
    !screen && (auto || c.own) ? saidUnder(edit, c, C.trackFor(edit)) : null;
  const said = under?.from
    ? under.mine
      ? 'this take'
      : names(under.from.map((id) => nameOf(E.clipOf(edit, id) || {})))
    : '';
  const bare =
    !under?.from && under?.uncaptioned?.length
      ? edit.clips.find((x) => x.asset === under.uncaptioned[0])
      : null;
  return (
    <Section title={screen ? 'Screen' : voice ? 'Voice' : 'Camera'}>
      <div className="ve-rec-sec">
        <button
          type="button"
          className={'btn btn-sm' + (c.asset ? '' : ' btn-primary')}
          style={{ gridColumn: '1 / -1' }}
          onClick={() =>
            ops.record(c.id, screen ? 'screen' : voice ? 'mic' : 'camera')
          }
        >
          <i className="ve-rec-dot" />
          {c.lifted ? 'Record over it…' : c.asset ? 'Record again…' : 'Record…'}
        </button>
        {/* Matched in pieces: back in one, as it was said. */}
        {c.rr?.matched && ops.unmatch && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ gridColumn: '1 / -1' }}
            onClick={() => ops.unmatch(c.id)}
          >
            <Icon name="undo" />
            Put back in one
          </button>
        )}
        {/* Recorded again, not matched yet: each sentence where the
            original's started (rerecord.js), its price on it. */}
        {c.rr && c.asset && !c.rr.matched && ops.matchTime && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ gridColumn: '1 / -1' }}
            onClick={(e) =>
              ops.matchTime(c.id, {
                promised: words ? 0 : C.captionCredits(c.len || c.dur),
                point: { x: e.clientX - 280, y: e.clientY + 12 },
              })
            }
          >
            <Icon name="clock" />
            Match the timing
            {!words && (
              <span className="rn-clean-cost">
                {money(C.captionCredits(c.len || c.dur))}
              </span>
            )}
          </button>
        )}
      </div>
      {cam && (
        <CamLook
          clips={[c]}
          edit={edit}
          ops={ops}
          lt={lt}
          auto={autoKey}
          clock={clock}
        />
      )}
      <Label tone="ve-hint">
        {c.rr?.line
          ? `Line ${c.rr.line} of ${c.rr.name || 'the clip'} again: just that line in the teleprompter, your take where it’s said, over the take with the line, that take quiet under it.`
          : c.rr?.matched
            ? `${c.rr.name || 'The clip'} again, matched: each sentence starts where the original’s did, in pieces of your take. Record again puts them back in one.`
            : saysOwnTake(c.rr) || (auto && under?.mine)
              ? 'What this take says, in the teleprompter as it was said: your next take goes in on time with it.'
              : c.rr && !auto
                ? `${c.rr.name || 'The clip'} again: its words in the teleprompter as they were said, your take on time with the original, its sound ${keptUnder(c, mix) ? 'quieter' : 'off'} under it.`
                : auto && said
                  ? `What ${said} says under it, in the teleprompter as it was said: your take goes in on time with it, its sound ${keptUnder(c, mix) ? 'quieter' : 'off'} under it.`
                  : c.own && said
                    ? `Your own script in the teleprompter, not what ${said} says${under.mine ? '' : ' under it'}.`
                    : bare
                      ? `What’s said ${c.asset ? 'in it' : 'under it'} has no captions yet, so the teleprompter shows your own script.`
                      : c.asset
                        ? 'Its place, size and look stay when you record again.'
                        : `Record ${what} into it${screen ? ', with your voice and camera if you like,' : voice ? '' : ': pick a camera and microphone, then record'} for its ${E.lengthLabel(c.dur)} or until you stop. Until then it’s left out of the video.`}
      </Label>
      {(said || bare) && (
        <div className="ve-rec-script">
          {auto && said ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => ops.ownScript?.(c.id, true)}
            >
              Use my own script
            </button>
          ) : c.own && said ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => ops.ownScript?.(c.id, false)}
            >
              Read what’s said here
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              onClick={(e) =>
                ops.captionClip?.(bare.id, { x: e.clientX, y: e.clientY })
              }
            >
              <Icon name="captions" />
              Make captions
            </button>
          )}
        </div>
      )}
    </Section>
  );
}

/** A voice that isn't a recording (`c`, a voiceover): recorded again with
    your microphone, its words in the teleprompter as they were said and
    your take on time with it (VideoEditor's ops.recordWay, as the
    timeline's Record it again › Voice recording). */
function VoiceAgain({ c, ops }) {
  return (
    <Section title="Voice">
      <div className="ve-rec-sec">
        <button
          type="button"
          className="btn btn-sm"
          style={{ gridColumn: '1 / -1' }}
          onClick={(e) =>
            ops.recordWay('mic', {
              ids: [c.id],
              point: { x: e.clientX - 280, y: e.clientY + 12 },
            })
          }
        >
          <i className="ve-rec-dot" />
          Record it again…
        </button>
      </div>
      <Label tone="ve-hint">
        Say it in your own voice: its words in the teleprompter as they were
        said, your take on time with it.
      </Label>
    </Section>
  );
}

/** How cameras `clips` show (record.js camLayout): their shape; a rounded
    box in the corner (its box) or the whole frame, else half or a third of
    it split either way, the camera's middle filling it. Each row shows
    what they share (nothing lit where they differ, as Figma's Mixed); a
    choice goes on every one, each sized for its own take, a matched take
    in all its pieces (ops.lookMany). */
function CamLook({ clips, edit, ops, lt, auto, clock }) {
  const F = E.frameOf(edit.ratio);
  const [here, setHere] = useState(false);
  // One take as it's made: its shape can change at the playhead.
  const one1 =
    clips.length === 1 &&
    lt != null &&
    !clips[0].rr?.matched &&
    !clips[0].lifted
      ? clips[0]
      : null;
  const changing = !!one1 && (here || auto);
  const look = (c) =>
    clips.length === 1 && lt != null
      ? shapeAt(c, lt, F)
      : { shape: camShapeOf(c), box: c.box, size: null };
  const one = (f) =>
    clips.every((c) => f(c) === f(clips[0])) ? f(clips[0]) : undefined;
  const shape = one((c) => look(c).shape);
  const parted = (c) => CAM_FILLS.some(([f]) => f === c.fill);
  const size = one(
    (c) =>
      look(c).size ||
      (parted(c) ? c.fill : look(c).shape === 'round' ? 'corner' : 'whole'),
  );
  const box = one((c) => look(c).box || 'landscape');
  const split = one((c) => look(c).split || c.split || 'v');
  const set = (fn) => {
    // (The inspector doesn't follow the playhead over a clip with no keyframes.)
    if (changing)
      return ops.patch(
        one1.id,
        shapeChange(one1, clock.get() - one1.at, fn(one1), F),
      );
    return ops.lookMany
      ? ops.lookMany(
          clips.map((c) => c.id),
          fn,
        )
      : clips.forEach((c) => ops.patch(c.id, fn(c)));
  };
  const lay = (c, s, o) => camLayoutOf(c, s, F, o);
  return (
    <>
      {one1 && (
        <Check
          col="all"
          on={changing}
          onChange={setHere}
          label="Change at the playhead"
        />
      )}
      {changing && (
        <Label tone="ve-hint">
          A shape picked now glides in by the playhead, and the take keeps it
          from there.
        </Label>
      )}
      <Seg
        col="all"
        label="Shape"
        value={shape}
        options={CAM_SHAPES.map(([v, label, tip]) => ({ v, label, tip }))}
        onChange={(v) => v !== shape && set((c) => lay(c, v))}
      />
      {shape && shape !== 'circle' && (
        <Seg
          col="all"
          label="Size"
          value={size}
          options={[
            shape === 'round'
              ? { v: 'corner', label: 'Corner' }
              : { v: 'whole', label: 'Whole' },
            ...CAM_FILLS.map(([v, label]) => ({ v, label })),
          ]}
          onChange={(v) =>
            set((c) =>
              lay(c, shape, {
                fill: v,
                split: look(c).split || c.split,
                box: v === 'corner' ? look(c).box || c.box : undefined,
              }),
            )
          }
        />
      )}
      {shape === 'round' && size === 'corner' && (
        <Seg
          col="all"
          label="Box"
          value={box}
          options={CAM_BOXES.map(([v, label]) => ({ v, label }))}
          onChange={(v) => set((c) => lay(c, 'round', { box: v }))}
        />
      )}
      {shape &&
        shape !== 'circle' &&
        size &&
        size !== 'corner' &&
        size !== 'whole' && (
          <Seg
            col="all"
            label="Split"
            value={split}
            options={CAM_SPLITS.map(([v, label, tip]) => ({ v, label, tip }))}
            onChange={(v) =>
              set((c) => lay(c, shape, { fill: size, split: v }))
            }
          />
        )}
    </>
  );
}

/** How much of a picture or a video is cut from each edge, at the playhead, as
    a share of it. Keyed all four together (the diamond), so it can tighten over
    a shot. Folded until it's used. (A camera's is its shape's: CamLook.) */
function CropSection({ c, lt, inside, ops }) {
  const k = cropAt(c, lt);
  const used =
    !!c.keys?.cropl?.length || k.some((v, i) => v !== [0, 0, 1, 1][i]);
  const [open, setOpen] = useState(used);
  const edge = (i, label, col) => {
    const far = i > 1;
    const n = Math.round((far ? 1 - k[i] : k[i]) * 1000) / 10;
    return (
      <Field
        prefix={label}
        tip={`Cut from the ${label.toLowerCase()}`}
        unit=""
        suffix="%"
        col={col}
        min={0}
        max={98}
        value={String(n)}
        onChange={(s, o) => {
          const v = num(s);
          if (v == null) return;
          // Always leaving some of the picture, whatever's cut from the other side.
          const other = i % 2 ? [k[1], k[3]] : [k[0], k[2]];
          const share = clamp(v / 100, 0, 1);
          const next = k.slice();
          next[i] = far
            ? Math.max(1 - share, other[0] + 0.02)
            : Math.min(share, other[1] - 0.02);
          ops.setCrop(
            c.id,
            next.map((x) => Math.round(x * 1000) / 1000),
            { merge: o?.merge && 'f-crop' },
          );
        }}
      />
    );
  };
  return (
    <Section
      title="Crop"
      open={open}
      onToggle={() => setOpen((v) => !v)}
      actions={
        <>
          {used && (
            <IconBtn
              icon="undo"
              tip="Show all of it"
              onClick={() => ops.patch(c.id, noCrop(c))}
            />
          )}
          <KeyDiamonds
            c={c}
            props={['crop']}
            lt={lt}
            inside={inside}
            ops={ops}
          />
        </>
      }
    >
      {edge(0, 'Left', 'a')}
      {edge(2, 'Right', 'b')}
      {edge(1, 'Top', 'a')}
      {edge(3, 'Bottom', 'b')}
    </Section>
  );
}

// The words, typed in: saved as they're typed, one undo step a pause.
function TextArea({ c, ops, textRef }) {
  return (
    <textarea
      ref={textRef}
      className="fz-area ve-words"
      rows={3}
      value={c.text || ''}
      placeholder="Words"
      aria-label="Words"
      style={{ gridColumn: '1 / -1' }}
      onChange={(e) =>
        ops.patch(
          c.id,
          { text: e.target.value.slice(0, 280) },
          { merge: 'text-' + c.id },
        )
      }
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') e.currentTarget.blur();
      }}
    />
  );
}

/** A video's or a sound's speed, at the playhead: one speed for all of it
    (the same part of its file playing, its length following), or with
    speed keyframes, a ramp (speedMap.js): a change sets one at the
    playhead, and the clip stays as long. Its diamond keys it; ramps made
    in one go are in its menu. When the ramp plays past its file's end,
    it says so, and Trim to fit ends it there. */
function SpeedRow({ c, lt, inside, autoKey, ops }) {
  const can = keyableFor(c).includes('speed');
  const ramp = ramped(c);
  const now = Math.round(speedAt(c, lt) * 100) / 100;
  const over = overrun(c);
  const keyed = can && (ramp || (autoKey && inside));
  return (
    <>
      <Select
        col="b"
        tip="Speed"
        icon="gauge"
        value={ramp ? now : E.speedOf(c)}
        display={ramp ? `${now}×` : undefined}
        options={[
          ...SPEEDS.map((v) => ({ v, label: `${v}×` })),
          ...(can
            ? [
                { sep: true },
                ...RAMPS.map(([v, label]) => ({ v: 'ramp:' + v, label })),
                ...(ramp ? [{ v: 'ramp:', label: 'One speed' }] : []),
              ]
            : []),
        ]}
        onChange={(v) =>
          typeof v === 'string'
            ? ops.ramp([c.id], v.slice(5) || null)
            : keyed
              ? ops.setProps(c.id, { speed: v })
              : ops.retime(c.id, { speed: v })
        }
      />
      {can && (
        <KeyDiamonds
          c={c}
          props={['speed']}
          lt={lt}
          inside={inside}
          ops={ops}
        />
      )}
      {over > 0 && (
        <>
          <Label tone="ve-hint" col="ab">
            Its file runs out {E.lengthLabel(over)} before the end:{' '}
            {c.kind === 'video'
              ? 'its last frame holds there.'
              : 'silent from there.'}
          </Label>
          <button
            type="button"
            className="btn btn-sm ve-speed-fit"
            style={at('ab')}
            onClick={() =>
              ops.retime(c.id, { dur: Math.max(E.MIN_DUR, c.dur - over) })
            }
          >
            Trim to fit
          </button>
        </>
      )}
    </>
  );
}

/** A clip's keyframes: the one at the playhead (going from one to the
    next with the arrows) and how it eases to the next one, a named ease,
    a curve or a spring (EaseEditor.jsx). */
function KeysSection({ c, lt, ops }) {
  const times = keyTimes(c);
  const i = times.findIndex((t) => Math.abs(t - lt) <= 1 / 60);
  const before = times.filter((t) => t < lt - 1 / 60).at(-1);
  const after = times.find((t) => t > lt + 1 / 60);
  const ease = i >= 0 ? easeAt(c, times[i]) : null;
  const go = (t) => t != null && ops.seek(c.at + t);
  return (
    <Section
      title="Keyframes"
      actions={
        <>
          <IconBtn
            icon="chev-l"
            tip="Previous keyframe"
            disabled={before == null}
            onClick={() => go(before)}
          />
          <IconBtn
            icon="chev-r"
            tip="Next keyframe"
            disabled={after == null}
            onClick={() => go(after)}
          />
        </>
      }
    >
      {i < 0 ? (
        <Label tone="ve-hint">
          {times.length} {times.length === 1 ? 'keyframe' : 'keyframes'}. Go to
          one (‹ ›, or click it on the timeline) to set how it eases to the
          next.
        </Label>
      ) : ease ? (
        <>
          <Label tone="ve-sub">
            {i + 1} of {times.length} · ease to the next
          </Label>
          <EaseEditor
            key={c.id + ':' + times[i]}
            value={ease}
            length={(after ?? times[i]) - times[i]}
            onCommit={(e, o) => ops.easeKeys(c.id, times[i], e, o)}
          />
        </>
      ) : (
        <Label tone="ve-hint">
          {i + 1} of {times.length}: the last, with nothing after it to ease to.
        </Label>
      )}
    </Section>
  );
}

// Eases an animation can take (anims.js): its style's own, a named one or
// one of Figma's springs.
const ANIM_EASES = [
  { v: '', label: 'Its own ease' },
  { v: 'smooth', label: 'Smooth' },
  { v: 'linear', label: 'Linear' },
  { v: 'in', label: 'Ease in' },
  { v: 'out', label: 'Ease out' },
  { sep: true },
  { v: 'spring(100, 15, 1)', label: 'Gentle spring' },
  { v: 'spring(300, 20, 1)', label: 'Quick spring' },
  { v: 'spring(600, 15, 1)', label: 'Bouncy spring' },
  { v: 'spring(80, 20, 1)', label: 'Slow spring' },
];
const ANIM_KIND = { in: 'In', loop: 'While it shows', out: 'Out' };

/** Clip `c`'s animations, stacked (anims.js): each one's style, length,
    delay and ease; words' by line, word or letter and a group's by layer,
    the time between each and their order; a loop's strength and rounds.
    + adds one (in, while it shows or out); × takes one off. */
function AnimateSection({ c, set }) {
  const { openMenu } = useUI();
  const list = animsOf(c);
  const put = (next, o) => set(withAnims(next), o);
  const change = (i, patch, o) =>
    put(
      list.map((a, j) => (j === i ? { ...a, ...patch } : a)),
      o,
    );
  const units =
    c.kind === 'text' ? TEXT_UNITS : c.kind === 'group' ? GROUP_UNITS : null;
  const ins = animsFor(c.kind);
  const add = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: 'In' },
        ...ins.map(([v, l]) => ({ v: 'in:' + v, label: l })),
        { h: 'While it shows' },
        ...LOOPS.map(([v, l]) => ({ v: 'loop:' + v, label: l })),
        { h: 'Out' },
        ...ins.map(([v, , l]) => ({ v: 'out:' + v, label: l })),
      ],
      (v) => {
        const [k, type] = v.split(':');
        put([...list, { k, type, dur: k === 'loop' ? loopDur(type) : 0.5 }]);
      },
    );
  return (
    <Section
      title="Animate"
      actions={
        list.length < ANIMS_MAX && (
          <IconBtn icon="plus" tip="Add an animation" onClick={add} />
        )
      }
    >
      {!list.length && (
        <Label tone="ve-hint">
          Add how it comes in, moves while it shows and goes out. Stack as many
          as you like
          {units === TEXT_UNITS
            ? ', by line, word or letter'
            : units
              ? ', one layer after another'
              : ''}
          .
        </Label>
      )}
      {list.map((a, i) => {
        const loop = a.k === 'loop';
        const by = a.by || 'all';
        const styles = loop
          ? LOOPS.map(([v, l]) => ({ v, label: l }))
          : ins.map(([v, l, lo]) => ({ v, label: a.k === 'out' ? lo : l }));
        const ease = a.ease || '';
        return (
          <div key={i} className="ve-anim" style={at('all')}>
            <div className="ve-anim-h">
              <b>{ANIM_KIND[a.k]}</b>
              <span className="lv-ellipsis">{animName(a)}</span>
              <IconBtn
                icon="x"
                tip="Remove"
                onClick={() => put(list.filter((_, j) => j !== i))}
              />
            </div>
            <div className="ve-anim-g">
              <Select
                col="a"
                tip={
                  loop
                    ? 'How it moves'
                    : a.k === 'out'
                      ? 'How it goes out'
                      : 'How it comes in'
                }
                value={a.type}
                options={styles}
                onChange={(v) =>
                  change(i, { type: v, ...(loop ? { dur: loopDur(v) } : {}) })
                }
              />
              <Field
                prefix=""
                icon="clock"
                tip={loop ? 'One round' : 'How long it takes'}
                unit=""
                suffix="s"
                strip={false}
                step={0.1}
                min={0.05}
                col="b"
                value={secs(a.dur)}
                onChange={(s, o) =>
                  num(s) != null &&
                  change(
                    i,
                    { dur: clamp(num(s), 0.05, 60) },
                    { merge: o?.merge && 'anim-dur-' + i },
                  )
                }
              />
              <Field
                prefix="Delay"
                tip={
                  a.k === 'out'
                    ? 'Ends this long before the clip does'
                    : 'Starts this long into the clip'
                }
                unit=""
                suffix="s"
                strip={false}
                step={0.1}
                min={0}
                col="a"
                value={secs(a.at || 0)}
                onChange={(s, o) =>
                  num(s) != null &&
                  change(
                    i,
                    { at: Math.max(0, num(s)) },
                    { merge: o?.merge && 'anim-at-' + i },
                  )
                }
              />
              <Select
                col="b"
                tip="Ease"
                value={ease}
                options={
                  !ease || ANIM_EASES.some((x) => x.v === ease)
                    ? ANIM_EASES
                    : [
                        ...ANIM_EASES,
                        { sep: true },
                        { v: ease, label: 'Custom curve' },
                      ]
                }
                onChange={(v) => change(i, { ease: v || undefined })}
              />
              {units && (
                <Select
                  col="a"
                  tip="One after another"
                  value={
                    by === 'layer' || units.some(([v]) => v === by) ? by : 'all'
                  }
                  options={units.map(([v, l]) => ({ v, label: l }))}
                  onChange={(v) =>
                    change(i, { by: v === 'all' ? undefined : v })
                  }
                />
              )}
              {units && by !== 'all' && (
                <Field
                  prefix="Stagger"
                  tip="Between one and the next"
                  unit=""
                  suffix="s"
                  strip={false}
                  step={0.01}
                  min={0}
                  col="b"
                  value={secs(a.gap ?? 0)}
                  onChange={(s, o) =>
                    num(s) != null &&
                    change(
                      i,
                      { gap: clamp(num(s), 0, 10) },
                      { merge: o?.merge && 'anim-gap-' + i },
                    )
                  }
                />
              )}
              {units && by !== 'all' && (
                <Select
                  col="a"
                  tip="In what order"
                  value={a.order || 'first'}
                  options={ORDERS.map(([v, l]) => ({ v, label: l }))}
                  onChange={(v) =>
                    change(i, { order: v === 'first' ? undefined : v })
                  }
                />
              )}
              {/* (The side a Wipe uncovers it from, or goes out to.) */}
              {!loop && a.type === 'wipe' && (
                <Select
                  col={units ? 'b' : 'a'}
                  tip="Side"
                  value={a.from || 'left'}
                  options={WIPES.map(([v, l, lo]) => ({
                    v,
                    label: a.k === 'out' ? lo : l,
                  }))}
                  onChange={(v) =>
                    change(i, { from: v === 'left' ? undefined : v })
                  }
                />
              )}
              {(loop || STRONG.includes(a.type)) && (
                <Field
                  prefix="Strength"
                  tip={loop ? 'How far it moves' : 'How far it goes'}
                  unit=""
                  suffix="%"
                  step={5}
                  min={0}
                  col={units && by !== 'all' ? 'b' : 'a'}
                  value={String(Math.round((a.amt ?? 1) * 100))}
                  onChange={(s, o) =>
                    num(s) != null &&
                    change(
                      i,
                      { amt: clamp(num(s), 0, 1000) / 100 },
                      { merge: o?.merge && 'anim-amt-' + i },
                    )
                  }
                />
              )}
              {/* (Moving, sizing or blurring it without fading it too.) */}
              {!loop && FADES.includes(a.type) && (
                <Check
                  col={units && by !== 'all' ? 'all' : 'b'}
                  on={a.fade !== false}
                  label="Fade"
                  onChange={(v) => change(i, { fade: v ? undefined : false })}
                />
              )}
              {/* (Moving in from behind its own edge, a line's, word's or letter's
                  played by them; a group's, each layer's.) */}
              {!loop &&
                MASKS.includes(a.type) &&
                (c.kind !== 'group' || by === 'layer') && (
                  <Check
                    col="all"
                    on={a.mask != null}
                    label="Behind its edge"
                    onChange={(v) => change(i, { mask: v ? 0 : undefined })}
                  />
                )}
              {/* (A typing bar after the letters; by letter, spaces taking turns too.) */}
              {a.type === 'type' && a.k === 'in' && by === 'all' && (
                <Check
                  col="all"
                  on={!!a.caret}
                  label="Caret"
                  onChange={(v) => change(i, { caret: v || undefined })}
                />
              )}
              {by === 'letter' && (
                <Check
                  col="all"
                  on={!!a.spaces}
                  label="Count spaces"
                  onChange={(v) => change(i, { spaces: v || undefined })}
                />
              )}
              {loop && (
                <Field
                  prefix="Rounds"
                  tip="How many times (empty: until it ends)"
                  unit=""
                  ph="All"
                  step={1}
                  min={0}
                  col={units && by !== 'all' ? 'a' : 'b'}
                  value={a.n ? String(a.n) : ''}
                  onChange={(s) =>
                    change(i, {
                      n: num(s) > 0 ? Math.round(num(s)) : undefined,
                    })
                  }
                />
              )}
              {loop && (
                <Field
                  prefix="Start"
                  tip="Where in a round it starts"
                  unit=""
                  suffix="%"
                  step={5}
                  min={0}
                  col={units && by !== 'all' ? 'b' : 'a'}
                  value={String(Math.round((a.ph || 0) * 100))}
                  onChange={(s, o) =>
                    num(s) != null &&
                    change(
                      i,
                      { ph: clamp(num(s), 0, 99.9) / 100 || undefined },
                      { merge: o?.merge && 'anim-ph-' + i },
                    )
                  }
                />
              )}
            </div>
          </div>
        );
      })}
    </Section>
  );
}

/** Clip `c`'s motion path (paths.js): draw one on the frame (the path
    pen, from the playhead to its end), round or sharpen all its points,
    turn it the way it heads; on the frame, its points and handles. */
function PathSection({ c, ops, pathPen }) {
  const pos = (u) => [valueAt(c, 'x', u), valueAt(c, 'y', u)];
  const pts = c.keys?.x?.length || c.keys?.y?.length ? pathPoints(c, pos) : [];
  const has = pts.length > 1;
  const drawing = pathPen === c.id;
  const round = has && pts.every(isRound);
  return (
    <Section title="Motion path">
      <button
        type="button"
        className={'btn btn-sm ve-path-btn' + (drawing ? ' on' : '')}
        style={at('all')}
        aria-pressed={drawing}
        onClick={() => ops.setPathPen(drawing ? null : c.id)}
      >
        <Icon name="spline" />
        {drawing
          ? 'Draw on the frame…'
          : has
            ? 'Draw a new path'
            : 'Draw a path'}
      </button>
      {has && (
        <>
          <Seg
            col="all"
            label="Points"
            value={round ? 'round' : pts.some(isRound) ? undefined : 'sharp'}
            options={[
              {
                v: 'sharp',
                label: 'Straight',
                tip: 'Straight lines between its points',
              },
              {
                v: 'round',
                label: 'Curved',
                tip: 'A smooth curve through its points',
              },
            ]}
            onChange={(v) =>
              ops.patch(c.id, {
                keys: withPoints(c, roundAll(pts, v === 'round')).keys,
              })
            }
          />
          <Check
            on={!!c.orient}
            label="Turn along the path"
            tip="Turned the way it heads"
            onChange={(v) => ops.patch(c.id, { orient: v || undefined })}
          />
        </>
      )}
      <Label tone="ve-hint">
        {drawing
          ? 'Draw where it goes on the frame: it follows the line from the playhead to its end.'
          : has
            ? 'Drag its points on the frame; double-click a point to round or sharpen it, or the line to add one.'
            : 'Draw the way it goes, or set position keyframes (◆) at two times.'}
      </Label>
    </Section>
  );
}

/** Group `g`'s layers: each picked with a click. */
function LayersSection({ g, edit, ops, nameOf }) {
  const list = E.membersOf(edit, g.id);
  return (
    <Section title="Layers">
      {list.map((c) => (
        <button
          key={c.id}
          type="button"
          className="fz-field ve-layer"
          style={at('all')}
          onClick={() => ops.select([c.id])}
        >
          <Icon name={KIND_ICON[c.kind]} />
          <span className="lv-ellipsis">
            {c.kind === 'text' ? c.text || 'Words' : nameOf(c)}
          </span>
          <Icon name="chev-r" />
        </button>
      ))}
      <Label tone="ve-hint">
        Double-click one on the frame to pick it there; Return picks them all,
        ⇧Return the group again.
      </Label>
    </Section>
  );
}

/** Every HTML scene's brand at once (a launch film's): one of Fil's looks
    on both sides, light or dark, and a type pairing, set over each scene's
    own, or each back to its own. */
function ScenesBrand({ edit, ops }) {
  const scenes = edit.clips.filter((c) => c.html);
  const eq = (a, b) =>
    !!a &&
    !!b &&
    Object.keys(b).every((k) => a[k] === b[k]) &&
    Object.keys(a).length === Object.keys(b).length;
  const lookOn = (l) =>
    scenes.every((c) => eq(c.html.v, l.light) && eq(c.html.vd, l.dark));
  const modes = new Set(scenes.map((c) => c.html.m || ''));
  const mode = modes.size === 1 ? [...modes][0] : null;
  const pairOn =
    TYPE_PAIRS.find((p) => scenes.every((c) => eq(c.html.f, p.fonts))) || null;
  const own = scenes.every(
    (c) =>
      !['v', 'vd', 'f', 'm'].some(
        (k) =>
          c.html[k] &&
          (typeof c.html[k] !== 'object' || Object.keys(c.html[k]).length),
      ),
  );
  const showing = mode || 'dark';
  const set = (fn) =>
    ops.change((e) => ({
      ...e,
      clips: e.clips.map((c) => {
        if (!c.html) return c;
        const html = fn({ ...c.html });
        for (const k of Object.keys(html))
          if (
            html[k] == null ||
            (typeof html[k] === 'object' && !Object.keys(html[k]).length)
          )
            delete html[k];
        return { ...c, html };
      }),
    }));
  const reset = () => set(({ v, vd, f, m, ...rest }) => rest);
  return (
    <Section
      title="Scenes’ brand"
      actions={
        !own && (
          <IconBtn
            icon="undo"
            tip="Each scene’s own look, mode and fonts"
            onClick={reset}
          />
        )
      }
    >
      <div
        className="ve-scene-looks"
        role="radiogroup"
        aria-label="Every scene’s look"
      >
        {SCENE_LOOKS.map((l) => {
          const p = l[showing] || l.dark;
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={lookOn(l)}
              className={'ve-scene-look' + (lookOn(l) ? ' on' : '')}
              data-tip={`${l.name}: ${l.about}`}
              onClick={() =>
                set((h) => ({ ...h, ...brandCustom({ look: l }) }))
              }
            >
              <span style={{ background: p['--bg'] }}>
                <i style={{ background: p['--ink'] }} />
                <i style={{ background: p['--accent'] }} />
              </span>
            </button>
          );
        })}
      </div>
      <Seg
        col="all"
        label="Every scene light or dark"
        value={mode === '' ? 'own' : mode}
        options={[
          { v: 'own', label: 'Own', tip: 'Each scene in its own mode' },
          { v: 'light', label: 'Light', tip: 'Every scene light' },
          { v: 'dark', label: 'Dark', tip: 'Every scene dark' },
        ]}
        onChange={(v) => set((h) => ({ ...h, m: v === 'own' ? null : v }))}
      />
      <Select
        col="all"
        tip="Every scene’s fonts"
        value={pairOn?.id || null}
        ph="own"
        display={pairOn ? pairOn.name : 'Each scene’s own fonts'}
        font={pairOn ? `'${pairOn.fonts['--font-display']}'` : undefined}
        options={[
          { v: 'own', label: 'Each scene’s own fonts' },
          { sep: true },
          ...TYPE_PAIRS.map((p) => ({ v: p.id, label: p.name, sub: p.about })),
        ]}
        onChange={(v) =>
          set((h) => ({
            ...h,
            f: v === 'own' ? null : { ...PAIR_BY_ID[v].fonts },
          }))
        }
      />
      <Label tone="ve-hint">
        {scenes.length} HTML {scenes.length === 1 ? 'scene' : 'scenes'}: a look,
        a mode and fonts set every one at once. Pick a scene to change its
        words.
      </Label>
    </Section>
  );
}

function EditSettings({ edit, ops, cues, capRun, media }) {
  const { openMenu } = useUI();
  const F = E.frameOf(edit.ratio);
  const cap = C.capOf(edit);
  const sounds = C.soundsOf(edit).length;
  return (
    <>
      <header className="fz-head ve-ihead">
        <span className="fz-kind" style={{ color: KCOL.video }}>
          <Icon name="clapper" />
        </span>
        <span className="fz-who">
          <b>Video</b>
          <small>
            {F.w} × {F.h} · {E.timecode(E.lengthOf(edit), edit.fps)}
          </small>
        </span>
      </header>
      <Section title="Frame">
        <Select
          col="all"
          tip="Shape"
          value={edit.ratio}
          options={E.RATIOS.map(([v, l]) => ({ v, label: `${v} · ${l}` }))}
          onChange={(v) => ops.setRatio(v)}
        />
        <button
          type="button"
          className="btn btn-sm ve-shape-copy"
          onClick={(e) =>
            openMenu(
              e.currentTarget,
              [
                { h: 'Make a copy in' },
                ...E.RATIOS.filter(([v]) => v !== edit.ratio).map(([v, l]) => ({
                  v,
                  label: `${v} · ${l}`,
                })),
              ],
              (v) => ops.shapeCopy(v),
            )
          }
        >
          Make a copy in another shape
        </button>
        <Seg
          col="all"
          label="Frame rate"
          value={edit.fps}
          options={E.FPS_LIST.map((v) => ({
            v,
            label: `${v} fps`,
            tip: `${v} frames a second`,
          }))}
          onChange={(v) => ops.change((e) => ({ ...e, fps: v }))}
        />
        <ColorRow
          value={edit.bg || '#000000'}
          tip="Background"
          onChange={(v) =>
            ops.change((e) => ({ ...e, bg: v }), { merge: 'bg' })
          }
        />
      </Section>
      <ShapeNotes edit={edit} ops={ops} media={media} />
      {edit.clips.some((c) => c.html) && <ScenesBrand edit={edit} ops={ops} />}
      <CamerasSection edit={edit} media={media} />
      <TakeCheck edit={edit} media={media} />
      <Section
        title="Captions"
        actions={
          cap?.file && (
            <IconBtn
              icon={cap.on ? 'eye' : 'eye-off'}
              tip={cap.on ? 'Hide captions' : 'Show captions'}
              onClick={() => ops.capSet((c) => ({ ...c, on: !c.on }))}
            />
          )
        }
      >
        {capRun ? (
          <Label tone="ve-hint">
            Making captions from what’s said. They show here when they’re ready.
          </Label>
        ) : cap?.file ? (
          <>
            <Label tone="ve-hint">
              {cues.length} captions ·{' '}
              {C.CAP_PRESETS[cap.preset]?.label || 'Clean'}
              {cap.on ? '' : ' · hidden'}
            </Label>
            <button
              type="button"
              className="fz-add ve-add-bg"
              onClick={() => ops.select(['cap'])}
            >
              <Icon name="type" />
              Edit captions
            </button>
          </>
        ) : (
          <>
            <Label tone="ve-hint">
              {sounds
                ? 'Captions from what’s said in its voiceovers, sounds and videos, timed to each word.'
                : 'Add a voiceover or a sound, and its words can be captions.'}
            </Label>
            {sounds > 0 && (
              <button
                type="button"
                className="fz-add ve-add-bg"
                onClick={() => ops.openCaptions()}
              >
                <Icon name="captions" />
                Make captions…
              </button>
            )}
          </>
        )}
      </Section>
      <Chapters edit={edit} ops={ops} />
      <Section title="Add">
        <Label tone="ve-hint">
          Drag from the left onto a lane, or pick a clip to change it. Videos
          and pictures play one after another as scenes; words go over them,
          sound under them.
        </Label>
      </Section>
      <Section title="Shortcuts">
        <dl className="ve-keys-list">
          {KEYS.map(([k, what]) => (
            <div key={k}>
              <dt>
                <kbd>{k}</kbd>
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}

// The video's chapters (chapterMarks.js): how many, to edit, or one to add.
function Chapters({ edit, ops }) {
  const list = CH.chaptersOf(edit);
  return (
    <Section
      title="Chapters"
      actions={
        list.length > 0 && (
          <IconBtn
            icon="plus"
            tip="Add chapter"
            onClick={() => ops.addChapter()}
          />
        )
      }
    >
      {list.length ? (
        <>
          <Label tone="ve-hint">
            {list.map((c) => CH.chapterName(c)).join(' · ')}
          </Label>
          <button
            type="button"
            className="fz-add ve-add-bg"
            onClick={() => ops.select(['ch:' + list[0].id])}
          >
            <Icon name="bookmark" />
            Edit chapters
          </button>
        </>
      ) : (
        <>
          <Label tone="ve-hint">
            Name its parts (a hook, a sponsor, a how-to, an outro), as YouTube’s
            chapters. They show in View as parts of the bar, and copy into a
            YouTube description.
          </Label>
          <button
            type="button"
            className="fz-add ve-add-bg"
            onClick={() => ops.addChapter()}
          >
            <Icon name="bookmark" />
            Add a chapter at the playhead
          </button>
        </>
      )}
    </Section>
  );
}

/** A few clips picked, as several layers are in Figma (many.js): every
    setting one of them has that they can all take, at the playhead. One
    they share shows its value; one they differ on shows Mixed, and a value
    typed there sets them all (a step or a drag steps each from its own). */
function Many({ clips, edit, ops, media, t }) {
  const same = (f) => clips.every((c) => f(c) === f(clips[0]));
  const ids = clips.map((c) => c.id);
  const scenes = clips.filter(
    (c) =>
      (c.kind === 'video' || c.kind === 'image') &&
      E.cutsOf(edit).some((x) => x.clip.id === c.id),
  );
  const durs = same((c) => c.dur);
  const ltOf = (c) => clamp(t - c.at, 0, c.dur);
  const all = (f) => clips.every(f);
  // Those seen (a group's layers are placed by it), heard and played from a point.
  const seen = clips.filter((c) => c.kind !== 'audio');
  const heard = clips.filter(
    (c) =>
      (c.kind === 'video' || c.kind === 'audio') && !c.html && !toRecord(c),
  );
  const timed = all(
    (c) =>
      ((c.kind === 'video' || c.kind === 'audio') && !c.html && !toRecord(c)) ||
      !!c.html,
  );
  const framed = all(
    (c) =>
      c.kind !== 'audio' &&
      c.kind !== 'text' &&
      c.kind !== 'shape' &&
      c.kind !== 'group' &&
      !isRec(c),
  );
  const words = all((c) => c.kind === 'text');
  const filmed = all(
    (c) =>
      (c.kind === 'video' || c.kind === 'image') &&
      c.asset &&
      !c.html &&
      !isScreen(c),
  );
  const looks =
    seen.length === clips.length &&
    all((c) => c.kind !== 'group') &&
    same((c) => c.kind);
  // Behind the person in a camera under them (behind.js): once one has one.
  const behind =
    all(canBehind) &&
    (clips.some((c) => c.behind) ||
      clips.some((c) => camerasUnder(edit, c).length));
  // A field for what keyframes change, at the playhead, for `list`.
  const keyed = (
    prop,
    label,
    { col, suffix, scale = 1, min, max, tip, icon, list = seen },
  ) => {
    const v = shared(list, (c) => r1(valueAt(c, prop, ltOf(c)) * scale));
    const put = (f, merge) =>
      ops.setPropsMany(
        list.map((c) => [
          c.id,
          {
            [prop]:
              clamp(
                f(valueAt(c, prop, ltOf(c)) * scale),
                min ?? -Infinity,
                max ?? Infinity,
              ) / scale,
          },
        ]),
        { merge: merge && 'many-' + prop },
      );
    return (
      <Field
        key={prop}
        prefix={label}
        icon={icon}
        tip={tip}
        unit=""
        suffix={suffix}
        min={min}
        max={max}
        col={col}
        mixed={v === MIXED}
        value={v === MIXED ? '' : String(v)}
        onChange={(s, o) => num(s) != null && put(() => num(s), o?.merge)}
        stepEach={(by, o) => put((n) => n + by, o?.merge)}
      />
    );
  };
  // A field for one of their own settings (not keyframed).
  const own = (
    prop,
    label,
    {
      col,
      suffix,
      min,
      max,
      tip,
      icon,
      def = 0,
      step = 1,
      scale = 1,
      list = clips,
      fit = (n) => n,
    },
  ) => {
    const v = shared(list, (c) => r2((c[prop] ?? def) * scale));
    const put = (f, merge) =>
      ops.change(
        (e) =>
          list.reduce(
            (x, c) =>
              E.patchClip(x, c.id, {
                [prop]:
                  fit(
                    clamp(
                      f((c[prop] ?? def) * scale),
                      min ?? -Infinity,
                      max ?? Infinity,
                    ) / scale,
                    c,
                  ) || undefined,
              }),
            e,
          ),
        { merge: merge && 'many-' + prop },
      );
    return (
      <Field
        prefix={label}
        icon={icon}
        tip={tip}
        unit=""
        suffix={suffix}
        step={step}
        min={min}
        max={max}
        col={col}
        mixed={v === MIXED}
        value={v === MIXED ? '' : secs(v)}
        onChange={(s, o) => num(s) != null && put(() => num(s), o?.merge)}
        stepEach={(by, o) => put((n) => n + by, o?.merge)}
      />
    );
  };
  const patchAll = (patch, o, list = clips) =>
    ops.change(
      (e) =>
        list.reduce(
          (x, c) =>
            E.patchClip(
              x,
              c.id,
              typeof patch === 'function' ? patch(c) : patch,
            ),
          e,
        ),
      o,
    );
  const mixed = (v) => (v === MIXED ? undefined : v);
  const can = seen.length
    ? seen.map(keyableFor).reduce((a, b) => a.filter((p) => b.includes(p)))
    : [];
  const motion = shared(clips, (c) => c.motion || '');
  const cut = shared(clips, (c) => c.cut || '');
  const fx = looks ? shared(clips, (c) => c.fx || []) : MIXED;
  const t0 = Math.min(...clips.map((c) => c.at));
  return (
    <>
      <header className="fz-head ve-ihead">
        <span className="fz-kind">
          <Icon name="layers" />
        </span>
        <span className="fz-who">
          <b>{clips.length} clips</b>
          <small>
            {['video', 'image', 'audio', 'text', 'shape', 'group']
              .map((k) => [k, clips.filter((c) => c.kind === k).length])
              .filter(([, n]) => n)
              .map(
                ([k, n]) =>
                  `${n} ${KIND_LABEL[k].toLowerCase()}${n > 1 ? (k === 'audio' ? 's' : k === 'text' ? '' : 's') : ''}`,
              )
              .join(' · ')}
          </small>
        </span>
        <span className="fz-acts">
          {clips.some((c) => c.kind !== 'audio') && (
            <IconBtn icon="group" tip="Group" onClick={() => ops.group(ids)} />
          )}
          <IconBtn icon="dup" tip="Duplicate" onClick={() => ops.duplicate()} />
          <IconBtn
            icon="trash"
            tip="Delete"
            onClick={() => ops.remove(false)}
          />
        </span>
      </header>
      {/* Cameras: how they all show, set at once; one take's pieces, its
          eye contact (once). */}
      {clips.every((c) => c.rec === 'cam') && (
        <Section title="Camera">
          <CamLook clips={clips} edit={edit} ops={ops} />
        </Section>
      )}
      {clips[0].rec === 'cam' &&
        clips[0].asset &&
        !clips.some((c) => c.lifted) &&
        clips.every((c) => c.asset === clips[0].asset) &&
        media?.eyes && (
          <EyeContactSection
            key={'eyes-' + clips[0].asset}
            asset={media.assetOf(clips[0].asset)}
            eyes={media.eyes}
            onShow={(a) => ops.swapTake(clips[0].id, a)}
            onOff={() => ops.eyesOff(clips[0].id)}
          />
        )}

      {words && (
        <Section title="Words">
          <FontField
            value={mixed(shared(clips, (c) => c.font || 'Inter'))}
            display={
              shared(clips, (c) => c.font || 'Inter') === MIXED
                ? 'Mixed'
                : undefined
            }
            fonts={fontNamesOf(edit)}
            ownTitle="In this video"
            onChange={(v) => patchAll({ font: v })}
          />
          <Select
            col="a"
            tip="Weight"
            value={mixed(shared(clips, (c) => c.weight || 400))}
            ph="Mixed"
            options={WEIGHTS.map(([v, l]) => ({ v, label: l }))}
            onChange={(v) => patchAll({ weight: v })}
          />
          {keyed('size', 'Size', { col: 'b', min: 8, max: 600, tip: 'Size' })}
          <ColorRow
            value={mixed(shared(clips, (c) => valueAt(c, 'color', ltOf(c))))}
            tip="Colour"
            onChange={(v) =>
              v &&
              ops.setPropsMany(
                ids.map((id) => [id, { color: v }]),
                { merge: 'many-color' },
              )
            }
          />
          <Seg
            col="all"
            label="Align"
            value={mixed(shared(clips, (c) => c.align || 'center'))}
            options={[
              { v: 'left', icon: 'txt-l', tip: 'Align left' },
              { v: 'center', icon: 'txt-c', tip: 'Align centre' },
              { v: 'right', icon: 'txt-r', tip: 'Align right' },
            ]}
            onChange={(v) => patchAll({ align: v })}
          />
          <Check
            col="all"
            on={all((c) => !!c.upper)}
            label="Capitals"
            onChange={(v) => patchAll({ upper: v || undefined })}
          />
          <Check
            col="all"
            on={all((c) => !!c.italic)}
            label="Italic"
            onChange={(v) => patchAll({ italic: v || undefined })}
          />
        </Section>
      )}

      <Section title="Timing">
        <Field
          prefix="Start"
          tip="Where the first starts (the rest move with it)"
          unit=""
          suffix="s"
          step={0.1}
          min={0}
          col="a"
          value={secs(t0)}
          onChange={(s, o) =>
            num(s) != null &&
            ops.change(
              (e) =>
                E.moveClips(
                  e,
                  ids,
                  Math.max(0, num(s)) -
                    Math.min(
                      ...ids.map((id) => E.clipOf(e, id)?.at ?? Infinity),
                    ),
                ),
              { merge: o?.merge && 'many-at' },
            )
          }
        />
        <Field
          prefix="Length"
          tip="How long each shows"
          unit=""
          suffix="s"
          step={0.1}
          min={E.MIN_DUR}
          col="b"
          mixed={!durs}
          value={durs ? secs(clips[0].dur) : ''}
          onChange={(s, o) =>
            num(s) != null &&
            ops.retimeMany(ids, num(s), { merge: o?.merge && 'durs' })
          }
        />
        {timed && (
          <Select
            col="a"
            tip="Speed"
            icon="gauge"
            value={mixed(shared(clips, E.speedOf))}
            ph="Mixed"
            options={SPEEDS.map((v) => ({ v, label: `${v}×` }))}
            onChange={(v) =>
              ops.change((e) =>
                ids.reduce((x, id) => E.retime(x, id, { speed: v }), e),
              )
            }
          />
        )}
        <Label tone="ve-hint">
          Scenes on a lane close up after a change of length.
        </Label>
      </Section>

      {seen.length === clips.length && (
        <Section
          title="Layout"
          actions={
            seen.some(
              (c) =>
                c.x ||
                c.y ||
                (c.scale ?? 1) !== 1 ||
                c.rot ||
                (c.opacity ?? 1) !== 1 ||
                c.blur ||
                c.rx ||
                c.ry ||
                LAYOUT_KEYS.some((p) => c.keys?.[p]),
            ) && (
              <IconBtn
                icon="undo"
                tip="Back to as it was"
                onClick={() =>
                  patchAll((c) => {
                    const keys = Object.fromEntries(
                      Object.entries(c.keys || {}).filter(
                        ([p]) => !LAYOUT_KEYS.includes(p),
                      ),
                    );
                    return {
                      x: undefined,
                      y: undefined,
                      scale: undefined,
                      rot: undefined,
                      opacity: undefined,
                      blur: undefined,
                      rx: undefined,
                      ry: undefined,
                      keys: Object.keys(keys).length ? keys : undefined,
                    };
                  })
                }
              />
            )
          }
        >
          {framed && (
            <Seg
              col="all"
              label="Fit"
              value={mixed(shared(clips, (c) => c.fit || 'cover'))}
              options={[
                {
                  v: 'cover',
                  label: 'Fill the frame',
                  tip: 'Fill the frame, cropping the edges',
                },
                { v: 'contain', label: 'Show it all', tip: 'Show all of it' },
              ]}
              onChange={(v) =>
                patchAll((c) => fitPatch(c, v, E.frameOf(edit.ratio)))
              }
            />
          )}
          {keyed('x', 'X', { col: 'a', tip: 'Across, from the middle' })}
          {keyed('y', 'Y', { col: 'b', tip: 'Down, from the middle' })}
          {keyed('scale', 'Size', {
            col: 'a',
            suffix: '%',
            scale: 100,
            min: 5,
            max: 1000,
            tip: 'Size',
          })}
          {keyed('rot', 'Turn', { col: 'b', suffix: '°', tip: 'Turn' })}
          {keyed('opacity', 'Opacity', {
            col: 'a',
            suffix: '%',
            scale: 100,
            min: 0,
            max: 100,
            tip: 'Opacity',
          })}
          {keyed('blur', 'Blur', { col: 'b', min: 0, max: 400, tip: 'Blur' })}
          {keyed('rx', 'Tilt X', {
            col: 'a',
            suffix: '°',
            min: -TILT_MAX,
            max: TILT_MAX,
            tip: 'Tilt back',
          })}
          {keyed('ry', 'Tilt Y', {
            col: 'b',
            suffix: '°',
            min: -TILT_MAX,
            max: TILT_MAX,
            tip: 'Tilt sideways',
          })}
          {can.includes('rad') &&
            all((c) => c.kind !== 'shape') &&
            keyed('rad', '', {
              col: 'ab',
              icon: 'corners',
              min: 0,
              max: 2000,
              tip: 'Corners',
            })}
          <Label tone="ve-hint">
            Each at the playhead, as one clip’s are. Drag their box on the frame
            to move, size or turn them together.
          </Label>
        </Section>
      )}

      {framed && (
        <Section title="Motion">
          <Select
            col={motion && motion !== MIXED ? 'a' : 'ab'}
            tip="A slow move while it shows"
            value={mixed(motion)}
            ph="Mixed"
            options={[
              { v: '', label: 'Still' },
              ...MOTIONS.map(([v, l]) => ({ v, label: l })),
            ]}
            onChange={(v) => patchAll({ motion: v || undefined })}
          />
          {motion &&
            motion !== MIXED &&
            own('amount', 'By', {
              col: 'b',
              suffix: '%',
              min: 1,
              max: 60,
              def: 0.1,
              scale: 100,
              tip: 'How far',
            })}
        </Section>
      )}

      {behind && (
        <Section title="Depth">
          <Check
            col="all"
            on={all((c) => c.behind)}
            label="Behind the person"
            onChange={(v) =>
              patchAll((c) => ({ behind: v ? c.behind || true : undefined }))
            }
          />
        </Section>
      )}

      {filmed && (
        <Section title="Background">
          <Seg
            col="all"
            label="Background"
            value={mixed(cut)}
            options={[
              { v: '', label: 'Keep' },
              ...CUTS.map(([v, label]) => ({ v, label })),
            ]}
            onChange={(v) => patchAll({ cut: v || undefined })}
          />
          {cut === 'blur' &&
            own('cutBlur', 'Blur', {
              col: 'ab',
              min: 4,
              max: 120,
              def: CUT_BLUR,
              tip: 'Blur',
            })}
        </Section>
      )}

      {looks &&
        (fx === MIXED ? (
          <Section title="Effects">
            <Label tone="ve-hint">
              Their effects differ. Pick one to change its own, or clear them
              all to start them alike.
            </Label>
            <button
              type="button"
              className="fz-add"
              style={at('all')}
              onClick={() => patchAll({ fx: undefined })}
            >
              <Icon name="x" />
              Clear their effects
            </button>
          </Section>
        ) : (
          <EffectsSection
            key={'fx-' + ids.join()}
            list={fx}
            kind={clips[0].kind}
            size={Math.max(E.frameOf(edit.ratio).w, E.frameOf(edit.ratio).h)}
            onChange={(list, o) =>
              patchAll(
                { fx: list.length ? list : undefined },
                { merge: o?.merge && o.merge + '-many' },
              )
            }
          />
        ))}

      {scenes.length > 0 && (
        <Section title="Transitions">
          <Select
            col="ab"
            tip="Between each scene"
            value={
              same((c) => c.trans?.type || '')
                ? clips[0].trans?.type || ''
                : undefined
            }
            ph="Mixed"
            options={[
              { v: '', label: 'Cut' },
              ...TRANSITIONS.map(([v, l]) => ({ v, label: l })),
            ]}
            onChange={(v) =>
              ops.transitionMany(
                scenes.map((c) => c.id),
                v,
              )
            }
          />
          <Label tone="ve-hint">
            Into {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}.
          </Label>
        </Section>
      )}
      {clips.some((c) => c.kind !== 'audio') && (
        <ManyAnimate
          clips={clips.filter((c) => c.kind !== 'audio')}
          ops={ops}
        />
      )}

      {heard.length === clips.length && (
        <Section title="Sound">
          {keyed('vol', 'Volume', {
            col: 'ab',
            suffix: '%',
            scale: 100,
            min: 0,
            max: 200,
            tip: 'Volume',
            list: heard,
          })}
          {own('fadeIn', 'In', {
            col: 'a',
            suffix: 's',
            min: 0,
            tip: 'Fade in',
            step: 0.1,
            fit: (n, c) => Math.min(n, c.dur / 2),
          })}
          {own('fadeOut', 'Out', {
            col: 'b',
            suffix: 's',
            min: 0,
            tip: 'Fade out',
            step: 0.1,
            fit: (n, c) => Math.min(n, c.dur / 2),
          })}
          {all((c) => c.kind === 'video' && c.asset) && (
            <LipsRow
              ids={ids}
              lips={all((c) => c.lipMatch === c.asset)}
              ops={ops}
              takes={new Set(clips.map((c) => c.asset)).size}
            />
          )}
          <Check
            col="all"
            on={all((c) => !!c.mute)}
            label="Muted"
            onChange={(v) => patchAll({ mute: v || undefined })}
          />
          <Seg
            col="all"
            label="What it is"
            value={mixed(shared(clips, (c) => c.role || null))}
            options={ROLES.map(([v, label]) => ({ v, label, off: null }))}
            onChange={(v) => patchAll({ role: v || undefined })}
          />
        </Section>
      )}
    </>
  );
}

/** A few clips' first in and last out (each keeping its others, anims.js),
    and their ins one after another: in reading order (left to right, then
    down), each starting `gap` seconds after the one before, counted from
    the first to start. */
function ManyAnimate({ clips, ops }) {
  const firstIn = (c) => animsOf(c).find((a) => a.k === 'in');
  const lastOut = (c) => animsOf(c).findLast((a) => a.k === 'out');
  const same = (f) => clips.every((c) => f(c) === f(clips[0]));
  // Each clip with its first in (or last out) as `type` (none: '').
  const setEnd = (k, type) =>
    ops.change((e) =>
      clips.reduce((x, c0) => {
        const c = E.clipOf(x, c0.id);
        const list = animsOf(c);
        const i =
          k === 'in'
            ? list.findIndex((a) => a.k === 'in')
            : list.findLastIndex((a) => a.k === 'out');
        const next = !type
          ? list.filter((_, j) => j !== i)
          : i >= 0
            ? list.map((a, j) => (j === i ? { ...a, type } : a))
            : k === 'in'
              ? [{ k, type, dur: 0.5 }, ...list]
              : [...list, { k, type, dur: 0.5 }];
        return E.patchClip(x, c.id, withAnims(next));
      }, e),
    );
  const order = clips
    .slice()
    .sort(
      (a, b) =>
        (Math.abs((a.y || 0) - (b.y || 0)) > 24
          ? (a.y || 0) - (b.y || 0)
          : (a.x || 0) - (b.x || 0)) || a.at - b.at,
    );
  const t0 = Math.min(...clips.map((c) => c.at));
  // The stagger they have now, when their ins have one.
  const gaps = order
    .map((c, j) =>
      j
        ? c.at +
          (firstIn(c)?.at || 0) -
          (order[j - 1].at + (firstIn(order[j - 1])?.at || 0))
        : null,
    )
    .slice(1);
  const gap =
    order.every(firstIn) &&
    gaps.length &&
    gaps.every((g) => Math.abs(g - gaps[0]) < 0.005) &&
    gaps[0] > 0
      ? gaps[0]
      : null;
  const stagger = (g, o) =>
    ops.change(
      (e) =>
        order.reduce((x, c0, j) => {
          const c = E.clipOf(x, c0.id);
          const list = animsOf(c);
          const i = list.findIndex((a) => a.k === 'in');
          if (i < 0) return x;
          const delay = Math.max(
            0,
            Math.round((t0 + j * g - c.at) * 1000) / 1000,
          );
          return E.patchClip(
            x,
            c.id,
            withAnims(
              list.map((a, k) =>
                k === i ? { ...a, at: delay || undefined } : a,
              ),
            ),
          );
        }, e),
      o,
    );
  const kinds = (k) =>
    ANIMS.filter(([v]) => v !== 'type' && v !== 'draw').map(([v, l, lo]) => ({
      v,
      label: k === 'out' ? lo : l,
    }));
  return (
    <Section title="Animate">
      <Label tone="ve-sub">In</Label>
      <Select
        col="ab"
        tip="How each comes in"
        value={
          same((c) => firstIn(c)?.type || '')
            ? firstIn(clips[0])?.type || ''
            : undefined
        }
        ph="Mixed"
        options={[{ v: '', label: 'None' }, ...kinds('in')]}
        onChange={(v) => setEnd('in', v)}
      />
      <Field
        prefix="Stagger"
        tip="Each comes in this long after the one before (left to right, then down)"
        unit=""
        suffix="s"
        strip={false}
        step={0.05}
        min={0}
        col="ab"
        ph="0"
        value={gap != null ? secs(gap) : ''}
        onChange={(s, o) =>
          num(s) != null &&
          stagger(clamp(num(s), 0, 10), { merge: o?.merge && 'many-stagger' })
        }
      />
      <Label tone="ve-sub">Out</Label>
      <Select
        col="ab"
        tip="How each goes out"
        value={
          same((c) => lastOut(c)?.type || '')
            ? lastOut(clips[0])?.type || ''
            : undefined
        }
        ph="Mixed"
        options={[{ v: '', label: 'None' }, ...kinds('out')]}
        onChange={(v) => setEnd('out', v)}
      />
      <Label tone="ve-hint">To animate them as one, group them (⌘G).</Label>
    </Section>
  );
}

/** A setting on a slider, with its value to type in; a double-click on
    its name puts it back to `def` (as the Layers editor's). */
function Slide({ label, value, min, max, step = 1, unit = '', def, onChange }) {
  const [text, setText] = useState(null);
  const commit = () => {
    if (text == null) return;
    const n = parseFloat(text);
    setText(null);
    if (Number.isFinite(n)) onChange(clamp(n, min, max));
  };
  return (
    <div className="lv-lx-slide lv-lx-wide ve-slide">
      <span
        onDoubleClick={def != null ? () => onChange(def) : undefined}
        data-tip={
          def != null && value !== def ? 'Double-click to reset' : undefined
        }
      >
        {label}
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--v': `${((value - min) / (max - min)) * 100}%` }}
        onChange={(e) => onChange(+e.target.value, { merge: 'slide-' + label })}
      />
      <label className="lv-lx-num">
        <input
          type="text"
          inputMode="decimal"
          aria-label={`${label} value`}
          value={text ?? String(Math.round(value))}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            else if (e.key === 'Escape') {
              setText(null);
              requestAnimationFrame(() => e.target.blur());
            }
          }}
        />
        {unit && <small>{unit}</small>}
      </label>
    </div>
  );
}
