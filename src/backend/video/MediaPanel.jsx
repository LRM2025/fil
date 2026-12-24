import { useMemo, useState } from 'react';
import { Icon, KCOL } from '../ui.jsx';
import * as E from './edit.js';
import { carrying } from './Timeline.jsx';
import CaptionsTab from './CaptionsTab.jsx';
import InsertTab from './InsertTab.jsx';

/* The video editor's left panel (VideoEditor.jsx): the canvas's videos,
   pictures, sounds and HTML scenes (its Motion nodes' pages), each
   dragged onto the timeline or added at the
   playhead with its +, what's in the edit already wearing a dot. Its
   Insert tab (InsertTab.jsx) adds words, graphics, B-roll, shapes, sound
   effects and transitions; its Captions tab (CaptionsTab.jsx) makes
   captions and shows what's said as a script to edit the video by. */

const FILTERS = [
  ['all', 'All'],
  ['video', 'Videos'],
  ['image', 'Pictures'],
  ['audio', 'Sounds'],
  ['scene', 'Scenes'],
];
const ICONS = { video: 'film', audio: 'music', image: 'image', scene: 'code' };
const lengthOf = (a) => (a.duration_ms > 0 ? a.duration_ms / 1000 : null);

// A tile's picture, or its kind's icon while it has none (a scene whose
// small picture isn't made yet) or when it can't be shown.
function TilePic({ src, icon }) {
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) return <Icon name={icon} />;
  return (
    <img
      src={src}
      alt=""
      draggable="false"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(src)}
    />
  );
}

export default function MediaPanel({
  library,
  edit,
  ops,
  tab,
  setTab,
  captions,
  pen,
  upload,
  onClose,
}) {
  const [kind, setKind] = useState('all');
  const used = useMemo(
    () => new Set(edit.clips.map((c) => c.asset).filter(Boolean)),
    [edit],
  );
  const list = library.filter((it) => kind === 'all' || it.kind === kind);
  // A scene plays as a video drawn from its page.
  const itemOf = (it) =>
    it.kind === 'scene'
      ? {
          kind: 'video',
          html: {},
          asset: it.asset.id,
          node: it.node,
          name: it.name,
          len: E.SCENE_LEN,
        }
      : {
          kind: it.kind,
          asset: it.asset.id,
          node: it.node,
          name: it.name,
          len: lengthOf(it.asset),
          ...it.take,
        };
  const start = (e, item, dur) => {
    carrying.item = { kind: item.kind, dur };
    e.dataTransfer.setData('application/x-fil-clip', JSON.stringify(item));
    e.dataTransfer.effectAllowed = 'copy';
  };
  const end = () => (carrying.item = null);
  return (
    <aside className="dz-left ve-left" aria-label="Media">
      <div className="dz-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'media'}
          onClick={() => setTab('media')}
        >
          Media
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'insert'}
          onClick={() => setTab('insert')}
        >
          Insert
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'captions'}
          onClick={() => setTab('captions')}
        >
          Captions
        </button>
        {/* Over the frame in a narrow window (VideoEditor's Media button). */}
        {onClose && (
          <button
            type="button"
            className="icon-btn ve-sheet-x"
            aria-label="Close the panel"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        )}
      </div>
      {tab === 'captions' ? (
        <CaptionsTab edit={edit} ops={ops} {...captions} />
      ) : tab === 'media' ? (
        <div className="dz-left-in">
          <div className="ve-filters" role="group" aria-label="Show">
            {FILTERS.map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={kind === v}
                onClick={() => setKind(v)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="dz-left-b ve-lib">
            {list.length ? (
              list.map((it) => {
                const item = itemOf(it);
                const dur = item.len || (it.kind === 'image' ? E.IMAGE_DUR : 5);
                return (
                  <div
                    key={it.asset.id + (it.node || '')}
                    className={'ve-tile k-' + it.kind}
                    draggable
                    onDragStart={(e) => start(e, item, dur)}
                    onDragEnd={end}
                    onDoubleClick={() => ops.addAtPlayhead(item)}
                    data-tip={it.name}
                  >
                    <span className="ve-tile-pic">
                      {it.kind === 'audio' ? (
                        <Icon name="music" />
                      ) : (
                        <TilePic
                          src={
                            it.asset.thumb ||
                            (it.kind === 'image' && it.asset.url) ||
                            null
                          }
                          icon={ICONS[it.kind] || 'image'}
                        />
                      )}
                      {it.kind !== 'image' && item.len && (
                        <em>{E.lengthLabel(item.len)}</em>
                      )}
                      {used.has(it.take?.asset || it.asset.id) && (
                        <i className="ve-used" data-tip="In the edit" />
                      )}
                    </span>
                    <span className="ve-tile-name">
                      <span
                        style={{
                          color: KCOL[it.kind === 'scene' ? 'code' : it.kind],
                        }}
                      >
                        <Icon name={ICONS[it.kind] || 'image'} />
                      </span>
                      <span className="lv-ellipsis">{it.name}</span>
                    </span>
                    <button
                      type="button"
                      className="ve-tile-add"
                      aria-label={`Add ${it.name} at the playhead`}
                      data-tip="Add at the playhead"
                      onClick={() => ops.addAtPlayhead(item)}
                    >
                      <Icon name="plus" />
                    </button>
                  </div>
                );
              })
            ) : (
              <p className="ve-none">
                {kind === 'all'
                  ? 'Nothing on this canvas yet. Generate or drop videos, pictures and sounds on it, and they’ll be here.'
                  : `No ${FILTERS.find((f) => f[0] === kind)[1].toLowerCase()} on this canvas yet.`}
              </p>
            )}
          </div>
        </div>
      ) : (
        <InsertTab
          ops={ops}
          pen={pen}
          library={library}
          edit={edit}
          upload={upload}
        />
      )}
    </aside>
  );
}
