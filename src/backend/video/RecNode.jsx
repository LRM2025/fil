import { Icon } from '../ui.jsx';
import {
  REC_NODE,
  VOICE_LUFS,
  cleanFileOf,
  cleanUsing,
  lookUsing,
  recOf,
  screenOf,
  soundWaits,
  takeFacts,
  takeOf,
  takeWaits,
} from './recNode.js';
import { CleanSec } from './CleanUp.jsx';
import { pickTakes, recordingOf, takeGroups } from './camTakes.js';
import './recNode.css';

/* A recording node's parts on the canvas (recNode.js): its place until
   it's recorded, a Record button on it; a screen recording recorded but
   not yet made into a video, with Make video; once it's a video or a
   sound, the way back to its recording on its tile and in the inspector;
   and a camera recording's takes (camTakes.js): the best of each section picked with
   a star, and a video made of them. */

export { takeOf };

/** The node's body until there's a file: Record, or (a screen take not yet
    made into a video) Make video. */
export function RecordDrop({ n, editable, act }) {
  const of = recOf(n.c);
  const R = REC_NODE[of];
  const edit = takeOf(n.c);
  const took = !!screenOf(edit)?.asset;
  return (
    <div className={'rn-drop is-' + of + (took ? ' is-took' : '')}>
      <span className="rn-drop-ic">
        <Icon name={took ? 'film' : R.icon} />
      </span>
      <b>{took ? 'Your take is in' : R.title}</b>
      <small>
        {took
          ? `${takeFacts(edit)}. Set its zooms, cursor and look, then make it a video.`
          : R.sub}
      </small>
      {editable && (
        <span className="rn-drop-acts">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              act(took ? 'recLook' : 'recordNode', n.id);
            }}
          >
            <Icon
              name={took ? 'sliders' : of === 'mic' ? 'mic' : 'screen-share'}
            />
            {took ? 'Make video' : R.act}
          </button>
          {took && (
            <button
              type="button"
              className="btn btn-sm"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                act('recordNode', n.id);
              }}
            >
              <Icon name="rotate-cw" />
              Record again
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** On a recorded node's tile: its recording's settings (a screen's), or
    record it again (a voice's or a camera's). */
export function RecTileButton({ n, act }) {
  const of = recOf(n.c);
  if (!of) return null;
  if (of === 'camera')
    return (
      <>
        {[
          ...(n.c.assetId
            ? [
                [
                  'takeBest',
                  'star',
                  'Best take',
                  ' is-2' + (n.c.rec.best ? ' is-best' : ''),
                ],
              ]
            : []),
          ['recordNode', 'webcam', 'Record again', ''],
        ].map(([what, icon, label, at]) => (
          <button
            key={what}
            type="button"
            className={'icon-btn lv-full rn-redo' + at}
            aria-label={label}
            aria-pressed={what === 'takeBest' ? !!n.c.rec.best : undefined}
            data-tip={label}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              act(what, n.id);
            }}
          >
            <Icon name={icon} />
          </button>
        ))}
      </>
    );
  const screen = of === 'screen' && !!takeOf(n.c);
  const label = screen
    ? takeWaits(n.c)
      ? 'New take: make its video'
      : 'Edit recording'
    : 'Record again';
  return (
    <button
      type="button"
      className={
        'icon-btn lv-full rn-redo' + (screen && takeWaits(n.c) ? ' is-new' : '')
      }
      aria-label={label}
      data-tip={label}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        act(screen ? 'recLook' : 'recordNode', n.id);
      }}
    >
      <Icon name={screen ? 'sliders' : 'mic'} />
    </button>
  );
}

/** On a camera recording's tile: picked as its section's best take. */
export function BestBadge({ n }) {
  if (recOf(n.c) !== 'camera' || !n.c.rec.best || !n.c.assetId) return null;
  return (
    <span className="rn-best">
      <Icon name="star" />
      Best take
    </span>
  );
}

/** The inspector's takes of the camera recording node `n` is part of
    (`nodes`: the canvas's), by section: each one's to go to, the best
    picked with a star, those a video is made of marked, and Make a
    video. */
function TakesSec({ n, nodes, editable, act, select, Sec }) {
  const items = nodes.map((x) => ({ id: x.id, c: x.c }));
  const root = recordingOf(items, n.id);
  const groups = takeGroups(items, root);
  const count = groups.reduce((s, g) => s + g.takes.length, 0);
  if (!count || (count === 1 && !groups[0].part)) return null;
  const used = new Set(pickTakes(groups).map((x) => x.id));
  return (
    <Sec title="Takes">
      <div className="rn-takes">
        {groups.map((g) => (
          <div key={g.key} className="rn-takes-g">
            {(g.part || groups.length > 1) && (
              <b className="rn-takes-h">
                {g.part ? `${g.part.i + 1}. ${g.part.t}` : 'Whole script'}
              </b>
            )}
            {g.takes.map((x, k) => (
              <div
                key={x.id}
                className={'rn-takerow' + (x.id === n.id ? ' is-on' : '')}
              >
                <button
                  type="button"
                  className="io"
                  onClick={() => select?.(x.id)}
                >
                  <span className="t">Take {x.c.rec.k || k + 1}</span>
                  {used.has(x.id) && <span className="s">In the video</span>}
                </button>
                {editable && (
                  <button
                    type="button"
                    className={
                      'icon-btn rn-star' + (x.c.rec.best ? ' is-best' : '')
                    }
                    aria-label="Best take"
                    aria-pressed={!!x.c.rec.best}
                    data-tip="Best take"
                    onClick={() => act('takeBest', x.id)}
                  >
                    <Icon name="star" />
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      {editable && (
        <div className="rn-sec-acts">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => act('takesVideo', n.id)}
          >
            <Icon name="clapper" />
            Make a video
          </button>
        </div>
      )}
      <p className="ps-p">
        The best take of each section (else its last), in order, in a new video
        edit. Their quiet starts and ends are trimmed.
      </p>
    </Sec>
  );
}

/** The inspector's section for a recording node: what it is and its ways
    back to the recording (`nodes`, `select`: the canvas's nodes, and
    going to one, for a camera recording's takes; `eyes`: whether a take's
    Edit has NVIDIA's eye contact). */
export function RecSec({
  n,
  i,
  nodes = [],
  editable,
  eyes = false,
  act,
  select,
  Sec,
}) {
  const of = recOf(n.c);
  if (!of) return null;
  const R = REC_NODE[of];
  const edit = takeOf(n.c);
  const took = !!screenOf(edit)?.asset;
  const waits = of === 'screen' && takeWaits(n.c);
  return (
    <>
      <Sec title={R.name}>
        <p className="ps-p">
          {of === 'camera'
            ? n.c.assetId
              ? 'Recorded with a camera. Record again to replace it; the earlier one stays in the library.'
              : 'Record yourself with this computer’s camera, your teleprompter script scrolling as you read; it becomes this node’s video.'
            : of === 'mic'
              ? n.c.assetId
                ? 'Recorded from your microphone. Record again to replace it; the earlier one stays in the library.'
                : 'Record from your microphone; it becomes this node’s sound.'
              : !took
                ? 'Record a tab, a window or your screen. Fil follows your cursor, zooms in where you click and draws a cursor of your own.'
                : waits
                  ? `${takeFacts(edit)}. ${!n.c.assetId ? 'Not made into a video yet.' : n.c.rec.made === screenOf(edit).asset && soundWaits(n.c) ? 'Its voice changed since its video was made: make the video again to hear it.' : 'Recorded again since its video was made: make the video again to use the new take.'}`
                  : `${takeFacts(edit)}. Change its zooms, cursor or look, then make the video again.`}
        </p>
        {editable && (
          <div className="rn-sec-acts">
            {of === 'screen' && took && (
              <button
                type="button"
                className={'btn btn-sm' + (waits ? ' btn-primary' : '')}
                onClick={() => act('recLook', n.id)}
              >
                <Icon name="sliders" />
                {waits ? 'Make video' : 'Edit recording'}
              </button>
            )}
            <button
              type="button"
              className={
                'btn btn-sm' + (!n.c.assetId && !took ? ' btn-primary' : '')
              }
              onClick={() => act('recordNode', n.id)}
            >
              <Icon
                name={
                  of === 'mic'
                    ? 'mic'
                    : of === 'camera'
                      ? 'webcam'
                      : 'screen-share'
                }
              />
              {n.c.assetId || took ? 'Record again' : R.act}
            </button>
            {of === 'camera' && n.c.assetId && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => act('recEyes', n.id)}
              >
                <Icon name={eyes ? 'scan-eye' : 'sliders'} />
                {eyes ? 'Eye contact and look' : 'Light and colour'}
              </button>
            )}
          </div>
        )}
      </Sec>
      {of === 'camera' && (
        <TakesSec
          n={n}
          nodes={nodes}
          editable={editable}
          act={act}
          select={select}
          Sec={Sec}
        />
      )}
      {/* A camera's look that went into its video, or the take as shot. */}
      {editable && lookUsing(n.c) && (
        <Sec title="Camera look">
          <div
            className="fz-seg rn-clean-use"
            role="group"
            aria-label="Which video the node uses"
          >
            {[
              ['look', 'With your look'],
              ['shot', 'As shot'],
            ].map(([v, label]) => (
              <button
                key={v}
                type="button"
                className={lookUsing(n.c) === v ? 'on' : undefined}
                aria-pressed={lookUsing(n.c) === v}
                onClick={() => act('lookUse', n.id, v)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="ps-p">
            Your look went into a video of the take. The take as shot stays in
            the library.
          </p>
        </Sec>
      )}
      {/* Its clean voice (CleanUp.jsx), where it's set up, once there's a take. */}
      {editable && i?.cleanable && cleanFileOf(n.c) && (
        <CleanSec n={n} act={act} Sec={Sec} />
      )}
    </>
  );
}

/** On a recording's tile: its clean voice on its way, why the last one
    didn't work, or that what it shows is cleaned. */
export function CleanBadge({ n }) {
  const rec = n.c.rec;
  if (!recOf(n.c)) return null;
  if (rec.job)
    return (
      <span className="rn-clean-badge" role="status">
        <span className="spin" />
        Cleaning voice…
      </span>
    );
  if (rec.err)
    return (
      <span className="rn-clean-badge is-bad" data-tip={rec.err}>
        <Icon name="warn" />
        Voice not cleaned
      </span>
    );
  if (cleanUsing(n.c) !== 'clean') return null;
  return (
    <span className="rn-clean-badge is-done">
      <Icon name="wand" />
      Clean voice
      {rec.clean.opts?.includes('volume') && <small>{VOICE_LUFS} LUFS</small>}
    </span>
  );
}
