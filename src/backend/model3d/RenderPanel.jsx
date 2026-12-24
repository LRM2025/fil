import { useEffect, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Num, Pick, Seg, Slide } from './controls.jsx';
import { EASES } from './motion.js';
import {
  FORMATS,
  FRAME_RATES,
  FRAMES,
  GIF_SIZES,
  LENSES,
  MOVES,
  STILL_SIZES,
  VIDEO_MOST,
  VIDEO_SIZES,
  moveWords,
} from './shots.js';
import { sequenceSeconds } from './sequence.js';
import { EasePick } from './CurveEditor.jsx';

/* The 3D editor's Render tab: the model's cameras (each a place, a lens,
   a frame and a move for videos; looked through, previewed, moved to the
   view), and stills and videos rendered from them, or from the view, onto
   the canvas beside the model or downloaded (ModelEditor.jsx makes them):
   a video plays a motion, the scene's interactions in turn (`steps`,
   sequence.js, each with its words) or one of its scene timelines
   (`timelines`: [{ id, name, camera: whether it keys one, length, frame
   }], through its camera's cuts), at 24, 30 or 60 fps; a WebM is
   see-through, PNG its frames in a ZIP; and a render can go into a video
   edit (`canEdit`), cut at its camera cuts. `want` ({ n, timeline }, a new
   one each time) picks a timeline. Its scroll story (`story`: { stops,
   rest } or null) is the page's scroll taking the view through cameras
   in turn, holding at each (onStory, onStoryRest, onTryStory). */

const FRAME_LABELS = Object.fromEntries(
  Object.entries(FRAMES).map(([k, f]) => [k, f.label]),
);
const MOVE_LABELS = Object.fromEntries(
  Object.entries(MOVES).map(([k, m]) => [k, m.label]),
);
const EASE_LABELS = Object.fromEntries(
  Object.entries(EASES).filter(([k]) => k !== 'step'),
);
// The Motion choices that play the interactions and a scene timeline (by
// its id; never a clip's name: those have no @).
const PLAY = '@interactions';
const TIMELINE = '@timeline:';
const SAVE_TO = { canvas: 'Canvas', download: 'Download' };
const RATES = Object.fromEntries(FRAME_RATES.map((n) => [n, `${n} fps`]));
const short = (frame) => (frame === 'view' ? 'view' : frame);

export default function RenderPanel({
  cameras,
  picked,
  through,
  locked,
  busy,
  previewing,
  clips,
  keyedCams,
  steps = [],
  timelines = [],
  canEdit = false,
  want = null,
  story = null,
  storyMost = 8,
  onPick,
  onLook,
  onAdd,
  onSet,
  onPreviewSet,
  settle,
  onDelete,
  onToView,
  onPreview,
  onRender,
  onStop,
  onStory,
  onStoryRest,
  onTryStory,
}) {
  const [still, setStill] = useState({
    from: 'view',
    frame: 'view',
    size: 'uhd',
    bg: 'look',
    to: 'canvas',
  });
  const [video, setVideo] = useState({
    from: 'turntable',
    clip: '',
    seconds: null,
    format: 'mp4',
    size: 'hd',
    gif: 'm',
    bg: 'look',
    frame: 'view',
    fps: 30,
    skip: [],
    to: 'canvas',
  });
  // The timeline's Render: that timeline, through its own camera.
  useEffect(() => {
    const t =
      want && (timelines.find((x) => x.id === want.timeline) || timelines[0]);
    if (t)
      setVideo((s) => ({
        ...s,
        clip: TIMELINE + t.id,
        from: t.camera ? 'timeline' : s.from === 'turntable' ? 'view' : s.from,
        seconds: null,
      }));
  }, [want?.n]);
  const off = locked || !!busy;
  const camOf = (id) => cameras.find((c) => c.id === id) || null;
  const stillFrom =
    still.from === 'view' || camOf(still.from) ? still.from : 'view';
  const timeline = video.clip.startsWith(TIMELINE)
    ? timelines.find((t) => TIMELINE + t.id === video.clip) || null
    : null;
  const ticking = !!timeline;
  const videoFrom =
    ['turntable', 'view', 'keys'].includes(video.from) ||
    (video.from === 'timeline' && ticking && timeline.camera) ||
    camOf(video.from)
      ? video.from
      : 'turntable';
  const playing = video.clip === PLAY && steps.length > 0;
  const clip =
    playing || ticking
      ? null
      : clips.find((c) => c.name === video.clip) || null;
  const keysOk = !!clip && keyedCams.includes(clip.name);
  const from = videoFrom === 'keys' && !keysOk ? 'turntable' : videoFrom;
  const chosen = steps.filter((s) => !video.skip.includes(s.id));
  // How long, unless typed: the timeline's, the interactions', a camera's
  // move, a turntable's 6 s, else the motion's.
  const cam = camOf(from);
  const auto = ticking
    ? timeline.length
    : playing
      ? sequenceSeconds(chosen)
      : from === 'turntable'
        ? 6
        : cam && cam.move.kind !== 'still'
          ? cam.move.seconds
          : clip
            ? Math.round(clip.duration * 100) / 100
            : 4;
  const most = VIDEO_MOST[video.format];
  const seconds = Math.min(most, video.seconds || auto);
  const frames = video.format === 'png';
  // A video edit takes an MP4; PNG frames are a ZIP, downloaded.
  const saveTo = frames
    ? 'download'
    : video.to === 'edit' && (!canEdit || video.format !== 'mp4')
      ? 'canvas'
      : video.to;
  const lookName = through ? camOf(through)?.name : null;
  // The story's stops, the cameras that are still here, in order.
  const stops = (story?.stops || []).filter((id) => camOf(id));
  const unused = cameras.filter((c) => !stops.includes(c.id));
  const moveStop = (i, by) => {
    const next = [...stops];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onStory?.(
      next,
      `Scroll story: ${camOf(stops[i]).name} ${by < 0 ? 'earlier' : 'later'}`,
    );
  };

  return (
    <div className="m3-panel m3-render">
      <section className="m3-sec">
        <header className="m3-sec-h">
          <h3>Cameras</h3>
          <button
            type="button"
            className="fz-ib"
            aria-label="Add a camera"
            data-tip="Add a camera"
            disabled={off}
            onClick={onAdd}
          >
            <Icon name="plus" />
          </button>
        </header>
        {!cameras.length && (
          <p className="m3-note">
            A camera keeps a view to render from and come back to: where it is,
            its lens, its frame, and a move for videos. + adds one where you’re
            looking.
          </p>
        )}
        <ul className="m3-list" aria-label="Cameras">
          {cameras.map((c) => {
            const open = picked === c.id;
            const m = MOVES[c.move.kind];
            const set = (s, label) => onSet(c.id, s, label);
            return (
              <li key={c.id} className={'m3-item' + (open ? ' open' : '')}>
                <div className="m3-item-h">
                  <button
                    type="button"
                    className="m3-item-name"
                    aria-expanded={open}
                    onClick={() => onPick(open ? null : c.id)}
                  >
                    <Icon name="camera" />
                    <span className="lv-ellipsis">{c.name}</span>
                    <small>
                      {c.lens} mm · {short(c.frame)}
                    </small>
                  </button>
                  <button
                    type="button"
                    className="fz-ib"
                    aria-label={
                      through === c.id
                        ? `Stop looking through ${c.name}`
                        : `Look through ${c.name}`
                    }
                    aria-pressed={through === c.id}
                    data-tip={
                      through === c.id ? 'Stop looking through' : 'Look through'
                    }
                    data-key="C"
                    disabled={locked}
                    onClick={() => onLook(through === c.id ? null : c.id)}
                  >
                    <Icon name="scan-eye" />
                  </button>
                </div>
                {open && (
                  <div className="m3-item-b">
                    <div className="m3-pick">
                      <span>Lens</span>
                      <div className="m3-lens">
                        <Num
                          label="mm"
                          value={c.lens}
                          step={1}
                          disabled={off}
                          onCommit={(n) =>
                            set({ lens: n }, `${c.name}: ${Math.round(n)} mm`)
                          }
                        />
                        <div
                          className="m3-styles"
                          role="group"
                          aria-label="Lenses"
                        >
                          {LENSES.map((l) => (
                            <button
                              key={l}
                              type="button"
                              className="m3-chip"
                              aria-pressed={c.lens === l}
                              disabled={off}
                              onClick={() =>
                                set({ lens: l }, `${c.name}: ${l} mm`)
                              }
                            >
                              {l}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <Pick
                      label="Frame"
                      value={c.frame}
                      options={FRAME_LABELS}
                      disabled={off}
                      onPick={(v) =>
                        set({ frame: v }, `${c.name}: ${FRAMES[v].label}`)
                      }
                    />
                    <Slide
                      label="Blur"
                      value={c.dof.blur}
                      disabled={off}
                      onPreview={(v) =>
                        onPreviewSet(
                          c.id,
                          { dof: { blur: v } },
                          `${c.name}: depth of field`,
                        )
                      }
                      onCommit={settle}
                    />
                    {c.dof.blur > 0 && (
                      <Slide
                        label="Focus"
                        value={c.dof.focus}
                        min={-1}
                        max={1}
                        disabled={off}
                        onPreview={(v) =>
                          onPreviewSet(
                            c.id,
                            { dof: { focus: v } },
                            `${c.name}: focus`,
                          )
                        }
                        onCommit={settle}
                      />
                    )}
                    <Pick
                      label="Move"
                      value={c.move.kind}
                      options={MOVE_LABELS}
                      disabled={off}
                      onPick={(v) =>
                        set(
                          { move: { kind: v, amount: MOVES[v].amount } },
                          `${c.name}: ${MOVES[v].label}`,
                        )
                      }
                    />
                    {c.move.kind !== 'still' && (
                      <>
                        {m.unit !== '' || c.move.kind === 'handheld' ? (
                          <div className="m3-pick">
                            <span>
                              {c.move.kind === 'handheld' ? 'Sway' : 'By'}
                            </span>
                            <Num
                              label={m.unit || '×'}
                              value={c.move.amount}
                              step={c.move.kind === 'handheld' ? 0.1 : 5}
                              disabled={off}
                              onCommit={(n) =>
                                set(
                                  { move: { amount: n } },
                                  `${c.name}: ${m.label}`,
                                )
                              }
                            />
                          </div>
                        ) : null}
                        {m.note && <p className="m3-note">{m.note}</p>}
                        <div className="m3-pick">
                          <span>Length</span>
                          <Num
                            label="s"
                            value={c.move.seconds}
                            step={0.5}
                            disabled={off}
                            onCommit={(n) =>
                              n > 0 &&
                              set({ move: { seconds: n } }, `${c.name}: ${n} s`)
                            }
                          />
                        </div>
                        <EasePick
                          label="Ease"
                          value={c.move.ease}
                          options={EASE_LABELS}
                          disabled={off}
                          onPick={(v) =>
                            set(
                              { move: { ease: v } },
                              `${c.name}: ${EASES[v] || 'curve'}`,
                            )
                          }
                        />
                      </>
                    )}
                    <div className="m3-acts">
                      {c.move.kind !== 'still' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={off}
                          onClick={() => onPreview(previewing ? null : c.id)}
                        >
                          <Icon name={previewing === c.id ? 'stop' : 'play'} />
                          {previewing === c.id ? 'Stop' : 'Preview the move'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={off || through === c.id}
                        onClick={() => onToView(c.id)}
                      >
                        <Icon name="crosshair" />
                        Move it to the view
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={off}
                        onClick={() => onDelete(c.id)}
                      >
                        <Icon name="trash" />
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {through && (
          <p className="m3-note">
            Looking through {lookName}: orbit, pan or zoom to move it. Esc stops
            looking through.
          </p>
        )}
      </section>

      {cameras.length > 0 && onStory && (
        <section className="m3-sec">
          <h3>Scroll story</h3>
          <p className="m3-note">
            {stops.length
              ? 'As the page scrolls, the view goes from where the scene opens through each camera here in turn, holding at each while the page says what it shows. On a page of sections, each section brings the next.'
              : 'A page that tells a story as it scrolls: add a camera for each part of it, and the view goes from one to the next as the page scrolls, holding at each.'}
          </p>
          {stops.length > 0 && (
            <ol className="m3-list m3-story" aria-label="Scroll story">
              <li className="m3-item">
                <div className="m3-item-h">
                  <span className="m3-item-name">
                    <Icon name="eye" />
                    <span className="lv-ellipsis">Where it opens</span>
                  </span>
                </div>
              </li>
              {stops.map((id, i) => (
                <li key={id} className="m3-item">
                  <div className="m3-item-h">
                    <span className="m3-item-name">
                      <Icon name="camera" />
                      <span className="lv-ellipsis">{camOf(id).name}</span>
                    </span>
                    <button
                      type="button"
                      className="fz-ib"
                      aria-label={`${camOf(id).name} earlier`}
                      data-tip="Earlier"
                      disabled={off || i === 0}
                      onClick={() => moveStop(i, -1)}
                    >
                      <Icon name="arrow-u" />
                    </button>
                    <button
                      type="button"
                      className="fz-ib"
                      aria-label={`${camOf(id).name} later`}
                      data-tip="Later"
                      disabled={off || i === stops.length - 1}
                      onClick={() => moveStop(i, 1)}
                    >
                      <Icon name="arrow-d" />
                    </button>
                    <button
                      type="button"
                      className="fz-ib"
                      aria-label={`Take ${camOf(id).name} out of the story`}
                      data-tip="Take out"
                      disabled={off}
                      onClick={() =>
                        onStory(
                          stops.filter((x) => x !== id),
                          `Scroll story: without ${camOf(id).name}`,
                        )
                      }
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {unused.length > 0 && stops.length < storyMost && (
            <Pick
              label={stops.length ? 'Then' : 'First'}
              value=""
              options={{
                '': 'Add a camera…',
                ...Object.fromEntries(unused.map((c) => [c.id, c.name])),
              }}
              disabled={off}
              onPick={(v) =>
                v && onStory([...stops, v], `Scroll story: ${camOf(v).name}`)
              }
            />
          )}
          {stops.length > 0 && (
            <>
              <Slide
                label="Hold"
                value={Math.round(story.rest * 100)}
                min={0}
                max={90}
                step={5}
                unit="%"
                disabled={off}
                onPreview={(v) => onStoryRest(v / 100)}
                onCommit={settle}
              />
              <div className="m3-acts">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={locked}
                  onClick={onTryStory}
                >
                  <Icon name="play" />
                  Try it in Preview
                </button>
              </div>
            </>
          )}
        </section>
      )}

      <section className="m3-sec">
        <h3>Still</h3>
        <Pick
          label="From"
          value={stillFrom}
          options={{
            view: lookName ? `The view (${lookName})` : 'The view',
            ...Object.fromEntries(cameras.map((c) => [c.id, c.name])),
          }}
          disabled={off}
          onPick={(v) => setStill((s) => ({ ...s, from: v }))}
        />
        {stillFrom === 'view' && !through && (
          <Pick
            label="Frame"
            value={still.frame}
            options={FRAME_LABELS}
            disabled={off}
            onPick={(v) => setStill((s) => ({ ...s, frame: v }))}
          />
        )}
        <Seg
          label="Size"
          value={still.size}
          options={Object.fromEntries(
            Object.entries(STILL_SIZES).map(([k, s]) => [k, s.label]),
          )}
          disabled={off}
          onPick={(v) => setStill((s) => ({ ...s, size: v }))}
        />
        <Pick
          label="Background"
          value={still.bg}
          options={{ look: 'As the look', none: 'See-through (PNG)' }}
          disabled={off}
          onPick={(v) => setStill((s) => ({ ...s, bg: v }))}
        />
        <Seg
          label="Save to"
          value={still.to}
          options={SAVE_TO}
          disabled={off}
          onPick={(v) => setStill((s) => ({ ...s, to: v }))}
        />
        <div className="m3-acts">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={off}
            onClick={() =>
              onRender({
                kind: 'still',
                camera: stillFrom,
                frame: still.frame,
                size: still.size,
                background: still.bg,
                to: still.to,
              })
            }
          >
            {busy?.kind === 'still' ? (
              <span className="spin" />
            ) : (
              <Icon name={still.to === 'download' ? 'download' : 'image'} />
            )}
            {still.to === 'download' ? 'Download still' : 'Render still'}
          </button>
        </div>
      </section>

      <section className="m3-sec">
        <h3>Video</h3>
        <Pick
          label="Camera"
          value={from}
          options={{
            turntable: 'Turntable, once around',
            view: lookName ? `${lookName}, still` : 'The view, still',
            ...(ticking && timeline.camera
              ? {
                  timeline: `The timeline’s camera · ${FRAMES[timeline.frame]?.label || timeline.frame}`,
                }
              : {}),
            ...Object.fromEntries(
              cameras.map((c) => [c.id, `${c.name} · ${moveWords(c.move)}`]),
            ),
            ...(keysOk ? { keys: 'Its camera keys' } : {}),
          }}
          disabled={off}
          onPick={(v) => setVideo((s) => ({ ...s, from: v, seconds: null }))}
        />
        {!cam && !through && from !== 'timeline' && (
          <Pick
            label="Frame"
            value={video.frame}
            options={FRAME_LABELS}
            disabled={off}
            onPick={(v) => setVideo((s) => ({ ...s, frame: v }))}
          />
        )}
        <Pick
          label="Motion"
          value={playing ? PLAY : video.clip}
          options={{
            '': 'None',
            ...Object.fromEntries(
              timelines.map((t) => [
                TIMELINE + t.id,
                timelines.length > 1
                  ? `Timeline · ${t.name}`
                  : 'Its scene timeline',
              ]),
            ),
            ...(steps.length ? { [PLAY]: 'Its interactions, in turn' } : {}),
            ...Object.fromEntries(clips.map((c) => [c.name, c.name])),
          }}
          disabled={off}
          // Interactions play best from a still view: a turntable becomes
          // one. The timeline plays through its own camera, if it keys one.
          onPick={(v) =>
            setVideo((s) => ({
              ...s,
              clip: v,
              seconds: null,
              ...(v.startsWith(TIMELINE) &&
              timelines.find((t) => TIMELINE + t.id === v)?.camera
                ? { from: 'timeline' }
                : (v === PLAY || v.startsWith(TIMELINE)) &&
                    s.from === 'turntable'
                  ? { from: 'view' }
                  : s.from === 'timeline'
                    ? { from: 'view' }
                    : {}),
            }))
          }
        />
        {playing && (
          <ul className="m3-steps" aria-label="Interactions played">
            {steps.map((st) => {
              const on = !video.skip.includes(st.id);
              return (
                <li key={st.id}>
                  <label className="m3-step">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={off || (on && chosen.length === 1)}
                      onChange={() =>
                        setVideo((s) => ({
                          ...s,
                          seconds: null,
                          skip: on
                            ? [...s.skip, st.id]
                            : s.skip.filter((x) => x !== st.id),
                        }))
                      }
                    />
                    <span className="lv-ellipsis">{st.words}</span>
                    <small>{st.seconds} s</small>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <div className="m3-pick">
          <span>Length</span>
          <Num
            label="s"
            value={seconds}
            step={0.5}
            disabled={off}
            onCommit={(n) =>
              n > 0 && setVideo((s) => ({ ...s, seconds: Math.min(most, n) }))
            }
          />
        </div>
        <Seg
          label="Format"
          value={video.format}
          options={FORMATS}
          disabled={off}
          onPick={(v) => setVideo((s) => ({ ...s, format: v }))}
        />
        {video.format !== 'gif' ? (
          <>
            <Seg
              label="Size"
              value={video.size}
              options={Object.fromEntries(
                Object.entries(VIDEO_SIZES).map(([k, s]) => [k, s.label]),
              )}
              disabled={off}
              onPick={(v) => setVideo((s) => ({ ...s, size: v }))}
            />
            <Seg
              label="Rate"
              value={String(video.fps)}
              options={RATES}
              disabled={off}
              onPick={(v) => setVideo((s) => ({ ...s, fps: Number(v) }))}
            />
          </>
        ) : (
          <Seg
            label="Size"
            value={video.gif}
            options={Object.fromEntries(
              Object.entries(GIF_SIZES).map(([k, s]) => [k, s.label]),
            )}
            disabled={off}
            onPick={(v) => setVideo((s) => ({ ...s, gif: v }))}
          />
        )}
        {(video.format === 'gif' || frames) && (
          <Pick
            label="Background"
            value={video.bg}
            options={{ look: 'As the look', none: 'See-through' }}
            disabled={off}
            onPick={(v) => setVideo((s) => ({ ...s, bg: v }))}
          />
        )}
        {video.format === 'webm' && (
          <p className="m3-note">
            See-through, to go over a page or another video. Chrome, Edge and
            Firefox play it; Safari doesn’t.
          </p>
        )}
        {frames ? (
          <p className="m3-note">
            Each frame a PNG,{' '}
            {Math.max(1, Math.round(seconds * video.fps)).toLocaleString(
              'en-US',
            )}{' '}
            of them, downloaded in a ZIP for After Effects, Blender or any video
            editor.
          </p>
        ) : // A video edit too: a list, three choices being too wide side by side.
        canEdit && video.format === 'mp4' ? (
          <Pick
            label="Save to"
            value={saveTo}
            options={{ ...SAVE_TO, edit: 'Canvas, in a video edit' }}
            disabled={off}
            onPick={(v) => setVideo((s) => ({ ...s, to: v }))}
          />
        ) : (
          <Seg
            label="Save to"
            value={saveTo}
            options={SAVE_TO}
            disabled={off}
            onPick={(v) => setVideo((s) => ({ ...s, to: v }))}
          />
        )}
        {saveTo === 'edit' && (
          <p className="m3-note">
            {ticking && timeline.camera
              ? 'The MP4 on the canvas, and a video edit of it cut at each camera cut, a clip a shot.'
              : 'The MP4 on the canvas, and a video edit of it to cut, add words and music to.'}
          </p>
        )}
        {busy?.kind === 'video' ? (
          <div className="m3-rendering" role="status">
            <div className="m3-bar" aria-label="Rendering">
              <i style={{ width: `${Math.round((busy.p || 0) * 100)}%` }} />
            </div>
            <span>{Math.round((busy.p || 0) * 100)}%</span>
            <button type="button" className="btn btn-sm" onClick={onStop}>
              Stop
            </button>
          </div>
        ) : (
          <div className="m3-acts">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={off}
              onClick={() =>
                onRender({
                  kind: 'video',
                  camera: from,
                  clip: clip?.name || null,
                  ...(playing
                    ? { interactions: true, steps: chosen.map((s) => s.id) }
                    : {}),
                  ...(ticking ? { timeline: timeline.id } : {}),
                  seconds,
                  ...(video.format !== 'gif' ? { fps: video.fps } : {}),
                  format: video.format,
                  size: video.format === 'gif' ? video.gif : video.size,
                  frame: video.frame,
                  background:
                    video.format === 'gif' || frames
                      ? video.bg
                      : video.format === 'webm'
                        ? 'none'
                        : 'look',
                  to: saveTo,
                })
              }
            >
              <Icon
                name={
                  saveTo === 'download'
                    ? 'download'
                    : saveTo === 'edit'
                      ? 'clapper'
                      : 'video'
                }
              />
              {saveTo === 'download' ? 'Download' : 'Render'}{' '}
              {frames ? 'PNG frames' : FORMATS[video.format]}
            </button>
          </div>
        )}
        <p className="m3-note">
          {still.to === 'download' && saveTo === 'download'
            ? 'Stills and videos download to this computer, free.'
            : 'Stills and videos land on the canvas beside the model, or download, free.'}
        </p>
      </section>
    </div>
  );
}
