import { useMemo } from 'react';
import { Icon, KCOL, KICON, KLABEL } from './ui.jsx';
import { Still, since } from './CanvasCards.jsx';
import { fileIndex, nodeFiles, nodeKind, nodeWords } from './nodeTrash.js';

/* Nodes in the Trash (nodeTrash.js), as the Trash's canvases are: a card
   each, its picture (its file's, else its words), its name, the canvas it
   was on, and when and by whom it was deleted. Clicking a card restores it
   where it was, with its files and links; the bin deletes it forever. */

// Names and icons for kinds ui.jsx's tables leave out.
const LABEL = { text: 'Note', doc: 'Document', asset: 'File' };
const ICON = { doc: 'file', asset: 'file' };

/** Node content `c`'s name, as the canvas shows it. */
export const nodeName = (c) => {
  const kind = nodeKind(c);
  return c?.name || LABEL[kind] || KLABEL[kind] || 'Node';
};

export default function NodeTrash({
  rows,
  assets,
  canvasName,
  by,
  can,
  erasable,
  restore,
  erase,
}) {
  const index = useMemo(() => fileIndex(assets), [assets]);
  return rows.map((r) => {
    const c = r.content;
    const kind = nodeKind(c);
    const files = nodeFiles(r, index);
    const went = files.filter((a) => a.trashed_with === r.id).length;
    const shown = kind === 'asset' ? files[0]?.kind : kind;
    const icon = KICON[shown] || ICON[kind] || 'canvas';
    const name = nodeName(c);
    const words = nodeWords(c);
    // (Nobody named when an agent or the chat deleted it.)
    const who = r.deleted_by ? by(r.deleted_by) : null;
    const may = can(r);
    return (
      <div key={r.id} className="lv-ccard lv-ntrash">
        <button
          type="button"
          className="lv-ccard-a"
          disabled={!may}
          aria-label={may ? `Restore ${name}` : name}
          onClick={() => restore(r)}
        >
          <span className="lv-thumb lv-thumb-pick" aria-hidden="true">
            {files[0] ? (
              <Still asset={files[0]} icon={icon} />
            ) : (
              <span
                className="lv-ntrash-words"
                style={{ '--k': KCOL[kind] || 'var(--fg-3)' }}
              >
                <Icon name={icon} />
                {words && <span>{words}</span>}
              </span>
            )}
            {went > 1 && <span className="lv-ntrash-n">{went} files</span>}
          </span>
          <span className="lv-ccard-meta">
            <span
              className="lv-ntrash-k"
              style={{ '--k': KCOL[shown] || 'var(--fg-3)' }}
            >
              <Icon name={icon} />
            </span>
            <span className="lv-ccard-t">
              <b className="lv-ellipsis">{name}</b>
              <small className="lv-ellipsis">
                {`${canvasName(r.canvas_id)} · Deleted ${since(r.deleted_at, { on: true })}${who ? ' by ' + (who === 'You' ? 'you' : who) : ''}`}
              </small>
            </span>
          </span>
        </button>
        {may && (
          <span className="lv-restore">
            <Icon name="undo" />
            Restore
          </span>
        )}
        {erasable(r) && (
          <button
            type="button"
            className="lv-erase"
            data-tip="Delete forever"
            aria-label={`Delete ${name} forever`}
            onClick={() => erase(r)}
          >
            <Icon name="trash" />
          </button>
        )}
      </div>
    );
  });
}
