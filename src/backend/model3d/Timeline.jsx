import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PropertyBinding } from 'three';
import { Icon, useUI } from '../ui.jsx';
import { Num } from './controls.jsx';
import { trackId } from './anim.js';
import { curveFrom, curveString, isCurve } from './curves.js';
import { CurvePop } from './CurveEditor.jsx';

/* The 3D editor's Timeline (under the view): the clip playing, scrubbed,
   played at a speed, looped or not; a keyed clip's tracks (bones, parts,
   lights, the camera) with their keys to add, drag, ease and take off. A
   clip that isn't keyed (motion-captured, made by code) shows what it
   moves and can be made editable. Keys are ops (anim.js), each a step to
   undo; dragging a bone or part with the timeline on a keyed clip keys it
   (ModelEditor.jsx). */

const SPEEDS = [0.25, 0.5, 1, 1.5, 2];
// The eases (anim.js EASES), short enough for the bar.
const EASE_LABELS = {
  inout: 'Ease in-out',
  in: 'Ease in',
  out: 'Ease out',
  linear: 'Linear',
  step: 'Hold',
  custom: 'Custom curve…',
};
const KIND_ICON = {
  bone: 'bone',
  part: 'cube',
  light: 'sun',
  camera: 'camera',
};
const ORDER = { camera: 0, light: 1, part: 2, bone: 3 };
const fmt = (t) => `${(Number.isFinite(t) ? t : 0).toFixed(2)} s`;

export default function Timeline({
  clips,
  keyed,
  clip,
  time,
  paused,
  speed,
  looping,
  follow,
  locked,
  picked,
  lights,
  rigged,
  labelOf,
  onPick,
  onPause,
  onSeek,
  onSpeed,
  onLoop,
  onFollow,
  onKey,
  run,
  onNew,
  onEditable,
  onClose,
  onScene,
  sel,
  setSel,
}) {
  const { openMenu } = useUI();
  const lanes = useRef(null);
  const [drag, setDrag] = useState(null);
  const c = clips.find((x) => x.name === clip) || null;
  const data = clip ? keyed?.[clip] : null;
  const length = data?.length || c?.duration || 1;
  const rows = useMemo(() => {
    if (data)
      return Object.entries(data.tracks)
        .map(([id, tr]) => ({
          id,
          kind: tr.kind,
          target: tr.target,
          label: labelOf(tr.kind, tr.target),
          keys: tr.keys,
        }))
        .sort(
          (a, b) =>
            ORDER[a.kind] - ORDER[b.kind] || a.label.localeCompare(b.label),
        );
    if (!c) return [];
    // A baked clip: what it moves, one row a node.
    const seen = new Map();
    for (const t of c.tracks) {
      const { nodeName } = PropertyBinding.parseTrackName(t.name);
      if (!seen.has(nodeName))
        seen.set(nodeName, {
          id: nodeName,
          kind: 'bone',
          label: labelOf('node', nodeName),
          keys: null,
        });
    }
    return [...seen.values()];
  }, [data, c, labelOf]);
  const x = (t) => `${(Math.min(length, Math.max(0, t)) / length) * 100}%`;
  const tAt = (e) => {
    const r = lanes.current.getBoundingClientRect();
    return (
      Math.round(
        Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * length * 100,
      ) / 100
    );
  };
  // Scrubbing: a press on the ruler or a lane's empty space, then a drag.
  const scrub = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    onPause(true);
    onSeek(tAt(e));
    const move = (ev) => onSeek(tAt(ev));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // A key: picked on press, moved by a drag, kept on letting go.
  const grab = (e, row, k) => {
    e.stopPropagation();
    if (e.button !== 0 || locked) return;
    setSel({ id: row.id, kind: row.kind, target: row.target, t: k.t });
    const from = k.t;
    const startX = e.clientX;
    let to = from;
    const move = (ev) => {
      if (Math.abs(ev.clientX - startX) < 3) return;
      to = tAt(ev);
      setDrag({ id: row.id, from, to });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      if (Math.abs(to - from) > 1e-3) {
        run(
          [
            {
              t: 'keyMove',
              clip,
              kind: row.kind,
              target: row.target,
              time: from,
              to,
            },
          ],
          'Move key',
        );
        setSel({ id: row.id, kind: row.kind, target: row.target, t: to });
      } else onSeek(from);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // The key picked, as it is now (it may have moved or gone).
  const selKey =
    sel && data?.tracks[sel.id]?.keys.find((k) => Math.abs(k.t - sel.t) < 1e-3);
  useEffect(() => {
    if (sel && !selKey) setSel(null);
  }, [sel, selKey, setSel]);
  // The curve editor, over the ease of a key with a curve of its own;
  // closed when another key is picked.
  const [curveAt, setCurveAt] = useState(null);
  const closeCurve = useCallback(() => setCurveAt(null), []);
  useEffect(() => setCurveAt(null), [sel?.id, sel?.t]);
  const easeKey = (ease) =>
    run(
      [
        {
          t: 'keyEase',
          clip,
          kind: sel.kind,
          target: sel.target,
          time: sel.t,
          ease,
        },
      ],
      'Ease key',
    );

  const keyMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: `Key at ${fmt(time)}` },
        ...(picked?.bone
          ? [{ v: 'bone', label: `Bone: ${picked.bone}`, icon: 'bone' }]
          : []),
        ...(rigged
          ? [{ v: 'pose', label: 'Whole pose (every bone)', icon: 'person' }]
          : []),
        ...(picked?.part
          ? [{ v: 'part', label: `Part: ${picked.part.name}`, icon: 'cube' }]
          : []),
        { v: 'camera', label: 'Camera, as you see it', icon: 'camera' },
        ...(lights.length
          ? [
              {
                label: 'Light',
                icon: 'sun',
                items: lights.map((l) => ({
                  v: 'light:' + l.id,
                  label: l.name,
                })),
              },
            ]
          : []),
      ],
      (v) =>
        onKey(
          v.startsWith('light:')
            ? { kind: 'light', target: v.slice(6) }
            : { kind: v },
        ),
    );
  const quickKey = picked?.bone
    ? { kind: 'bone' }
    : picked?.part
      ? { kind: 'part' }
      : rigged
        ? { kind: 'pose' }
        : { kind: 'camera' };
  const hasCamera = !!data?.tracks[trackId('camera', 'view')];
  const ticks = useMemo(() => {
    const step = length > 12 ? 2 : length > 5 ? 1 : 0.5;
    const out = [];
    for (let t = 0; t <= length + 1e-6; t += step)
      out.push(Math.round(t * 100) / 100);
    return out;
  }, [length]);

  return (
    <div className="m3-tl" aria-label="Timeline">
      <div className="m3-tl-bar">
        <select
          className="input m3-tl-clip"
          aria-label="Clip"
          value={clip || ''}
          disabled={locked}
          onChange={(e) =>
            e.target.value === '@scene'
              ? onScene()
              : onPick(e.target.value || null)
          }
        >
          {!clip && <option value="">Pick a motion</option>}
          {onScene && <option value="@scene">Scene</option>}
          <optgroup label="Motions">
            {clips.map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
          </optgroup>
        </select>
        <button
          type="button"
          className="icon-btn"
          aria-label={clip && !paused ? 'Pause' : 'Play'}
          data-tip={clip && !paused ? 'Pause' : 'Play'}
          disabled={!clip}
          onClick={() => (paused ? onPause(false) : onPause(true))}
        >
          <Icon name={clip && !paused ? 'pause' : 'play'} />
        </button>
        <span className="m3-tl-time">
          {fmt(Math.min(time, length))}
          <small> / {!data && fmt(length)}</small>
        </span>
        {data && (
          <span className="m3-tl-len" aria-label="Clip length in seconds">
            <Num
              label=""
              value={data.length}
              step={0.1}
              disabled={locked}
              onCommit={(n) =>
                n > 0 &&
                run([{ t: 'clipLength', clip, seconds: n }], 'Clip length')
              }
            />
            <small>s</small>
          </span>
        )}
        <select
          className="input m3-tl-speed"
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => onSpeed(+e.target.value)}
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
        <button
          type="button"
          className="icon-btn"
          aria-label="Loop"
          aria-pressed={looping}
          data-tip="Loop"
          onClick={() => onLoop(!looping)}
        >
          <Icon name="loop" />
        </button>
        {hasCamera && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Camera follows its keys"
            aria-pressed={follow}
            data-tip="Camera"
            onClick={() => onFollow(!follow)}
          >
            <Icon name="camera" />
          </button>
        )}
        <div className="m3-tl-end">
          {data ? (
            <>
              {selKey && (
                <>
                  <select
                    className="input m3-tl-ease"
                    aria-label="Easing"
                    value={isCurve(selKey.e) ? 'custom' : selKey.e}
                    disabled={locked}
                    onChange={(e) => {
                      const v = e.target.value;
                      const custom = v === 'custom';
                      if (custom) setCurveAt(e.currentTarget);
                      if (custom && isCurve(selKey.e)) return;
                      easeKey(custom ? curveString(curveFrom(selKey.e)) : v);
                    }}
                  >
                    {Object.entries(EASE_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                  {isCurve(selKey.e) && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Edit curve"
                      data-tip="Edit curve"
                      aria-expanded={!!curveAt}
                      disabled={locked}
                      onClick={(e) =>
                        setCurveAt(curveAt ? null : e.currentTarget)
                      }
                    >
                      <Icon name="spline" />
                    </button>
                  )}
                  {curveAt && isCurve(selKey.e) && (
                    <CurvePop
                      anchor={curveAt}
                      value={selKey.e}
                      onCommit={easeKey}
                      onClose={closeCurve}
                    />
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Delete key"
                    data-tip="Delete key"
                    data-key="⌫"
                    disabled={locked}
                    onClick={() =>
                      run(
                        [
                          {
                            t: 'keyDel',
                            clip,
                            kind: sel.kind,
                            target: sel.target,
                            time: sel.t,
                          },
                        ],
                        'Delete key',
                      )
                    }
                  >
                    <Icon name="trash" />
                  </button>
                </>
              )}
              <div className="m3-tl-key">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  aria-label={`Key ${quickKey.kind}`}
                  data-tip={`Key ${quickKey.kind}`}
                  data-key="K"
                  disabled={locked}
                  onClick={() => onKey(quickKey)}
                >
                  <Icon name="diamond" />
                  Key
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  aria-label="Key something else"
                  aria-haspopup="menu"
                  disabled={locked}
                  onClick={keyMenu}
                >
                  <Icon name="chev-d" />
                </button>
              </div>
            </>
          ) : (
            c && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={locked}
                onClick={() => onEditable(clip)}
              >
                <Icon name="pencil" />
                Make editable
              </button>
            )
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="New clip"
            data-tip="New clip"
            disabled={locked}
            onClick={onNew}
          >
            <Icon name="plus" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close the timeline"
            data-tip="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </div>
      </div>
      <div className="m3-tl-body">
        <div className="m3-tl-names">
          <div className="m3-tl-ruler-pad" />
          {rows.map((r) => (
            <div key={r.id} className="m3-tl-name">
              <Icon name={KIND_ICON[r.kind] || 'bone'} />
              <span className="lv-ellipsis">{r.label}</span>
            </div>
          ))}
        </div>
        <div className="m3-tl-lanes" ref={lanes} onPointerDown={scrub}>
          <div className="m3-tl-ruler">
            {ticks.map((t) => (
              <span key={t} style={{ left: x(t) }}>
                {t}
              </span>
            ))}
          </div>
          {rows.map((r) => (
            <div key={r.id} className="m3-tl-lane">
              {r.keys ? (
                r.keys.map((k) => {
                  const t =
                    drag && drag.id === r.id && Math.abs(drag.from - k.t) < 1e-3
                      ? drag.to
                      : k.t;
                  const on =
                    sel && sel.id === r.id && Math.abs(sel.t - k.t) < 1e-3;
                  return (
                    <button
                      key={k.t}
                      type="button"
                      className={'m3-tl-k' + (on ? ' on' : '') + ' is-' + k.e}
                      style={{ left: x(t) }}
                      aria-label={`Key at ${fmt(k.t)}`}
                      onPointerDown={(e) => grab(e, r, k)}
                    />
                  );
                })
              ) : (
                <i className="m3-tl-baked" />
              )}
            </div>
          ))}
          {!rows.length && (
            <p className="m3-tl-empty">
              {!clip
                ? 'Pick a motion to see its frames, or make a new clip to key.'
                : data
                  ? 'No keys yet. Pose a bone, move a part or set the camera, then Key it here.'
                  : 'This motion moves nothing.'}
            </p>
          )}
          {clip && <div className="m3-tl-head" style={{ left: x(time) }} />}
        </div>
      </div>
      {!data && c && rows.length > 0 && (
        <p className="m3-tl-note">
          Its frames are baked. Make it editable to change them key by key.
        </p>
      )}
    </div>
  );
}
