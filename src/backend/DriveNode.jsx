import { createContext, useContext, useMemo, useState } from 'react';
import { Icon } from './ui.jsx';
import { bytes } from '../data/fileSizes.js';
import {
  driveFiles,
  driveRows,
  driveTotal,
  fileKind,
  baseName,
  DRIVE_LIST_H,
} from './drive.js';
import './drive.css';

/* A Drive node (drive.js): files and folders dropped on it, listed as
   Finder lists them, each with its size, its kind and Download,
   and each folder downloaded as one ZIP (driveZip.js). The canvas
   (WorkspaceCanvas.jsx) gives every Drive what it does through DriveNodes:
   uploads, links, downloads and the Trash. */

export const DriveNodes = createContext(null);

const plural = (n, one, many = one + 's') =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** What a Drive holds, said: "3 files · 12.4 MB". */
export function driveLine(c) {
  const t = driveTotal(driveFiles(c));
  return t.count ? `${plural(t.count, 'file')} · ${bytes(t.size)}` : 'Empty';
}

/** A Drive file's row: its kind, name and size, then Download and more. */
function FileRow({ n, row, cx }) {
  const f = row.file;
  const a = cx.assetOf(f.id);
  const kind = fileKind(f.path);
  const trashed = !!a?.archived;
  return (
    <div
      className={'lv-drive-row' + (trashed ? ' lv-drive-gone' : '')}
      role="listitem"
      style={{ '--d': row.depth }}
      data-drive-file={f.id}
    >
      <span className="lv-drive-sp" aria-hidden="true" />
      <span className="lv-drive-ic" aria-hidden="true">
        <Icon name={kind.icon} />
      </span>
      <span className="lv-drive-txt">
        <span className="lv-drive-name lv-ellipsis" title={f.path}>
          {row.name}
        </span>
        <span className="lv-drive-meta lv-ellipsis">
          {trashed
            ? 'In the Trash · its link is off'
            : `${bytes(f.size)} · ${kind.label}`}
        </span>
      </span>
      {trashed ? (
        cx.editable && (
          <button
            type="button"
            className="btn btn-sm lv-drive-restore"
            onClick={() => cx.restore(a)}
          >
            <Icon name="undo" />
            Restore
          </button>
        )
      ) : (
        <>
          <button
            type="button"
            className="icon-btn"
            aria-label="Download"
            data-tip="Download"
            onClick={() => cx.download(f)}
          >
            <Icon name="download" />
          </button>
        </>
      )}
      {cx.editable && (
        <button
          type="button"
          className="icon-btn"
          aria-label="More"
          data-tip="More"
          onClick={(e) => cx.more(n.id, f, e.currentTarget)}
        >
          <Icon name="dots" />
        </button>
      )}
    </div>
  );
}

/** A folder's row: open or closed, with how much is in it, then Download
    (the folder as one ZIP, its bar while it's made) and more. */
function FolderRow({ n, row, closed, toggle, cx }) {
  const shut = closed.has(row.path);
  const z = cx.zips?.[n.id + '\n' + row.path];
  return (
    <div
      className={'lv-drive-row lv-drive-dir' + (z ? ' lv-drive-zipping' : '')}
      role="listitem"
      style={{ '--d': row.depth }}
    >
      <button
        type="button"
        className="lv-drive-fold"
        aria-expanded={!shut}
        onClick={() => toggle(row.path)}
      >
        <Icon name={shut ? 'chev-r' : 'chev-d'} className="i lv-drive-chev" />
        <span className="lv-drive-ic" aria-hidden="true">
          <Icon name="folder" />
        </span>
        <span className="lv-drive-txt">
          <span className="lv-drive-name lv-ellipsis" title={row.path}>
            {row.name}
          </span>
          <span className="lv-drive-meta">
            {z
              ? z.got
                ? `Zipping · ${bytes(z.got)} of ${bytes(z.total || row.size)}`
                : 'Zipping…'
              : `${plural(row.count, 'file')} · ${bytes(row.size)}`}
          </span>
          {z && (
            <span className="lv-drive-bar" aria-hidden="true">
              <i
                style={{
                  width: `${z.total ? Math.max(4, Math.round((z.got / z.total) * 100)) : 4}%`,
                }}
              />
            </span>
          )}
        </span>
      </button>
      {z ? (
        <button
          type="button"
          className="icon-btn"
          aria-label="Stop downloading"
          data-tip="Stop"
          onClick={() => cx.stopZip(n.id, row.path)}
        >
          <Icon name="x" />
        </button>
      ) : (
        <button
          type="button"
          className="icon-btn"
          aria-label="Download folder"
          data-tip="Download folder"
          onClick={() => cx.zip(n.id, row.path)}
        >
          <Icon name="download" />
        </button>
      )}
      {cx.editable && (
        <button
          type="button"
          className="icon-btn"
          aria-label="More"
          data-tip="More"
          onClick={(e) => cx.folderMore(n.id, row.path, e.currentTarget)}
        >
          <Icon name="dots" />
        </button>
      )}
    </div>
  );
}

/** A Drive's body on the canvas: what's dropped on it as it uploads, then
    its files and folders, or where to drop the first ones. */
export function DriveBody({ n, editable }) {
  const cx = useContext(DriveNodes);
  const [closed, setClosed] = useState(() => new Set());
  const files = useMemo(() => driveFiles(n.c), [n.c]);
  const rows = useMemo(() => driveRows(files, closed), [files, closed]);
  if (!cx) return null;
  const going = cx.uploads?.[n.id] || [];
  const over = cx.over === n.id;
  const toggle = (path) =>
    setClosed((s) => {
      const next = new Set(s);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  const can = { ...cx, editable: cx.editable && editable };
  return (
    <div
      className={'lv-drive' + (over ? ' lv-drive-over' : '')}
      data-drive={n.id}
    >
      {!files.length && !going.length ? (
        <div className="lv-drive-empty">
          <span className="lv-drive-eic" aria-hidden="true">
            <Icon name="upload" />
          </span>
          <b>Drop files or folders here</b>
          <p>Any file, kept together here.</p>
          {can.editable && (
            <div className="lv-drive-pick">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => cx.pick(n.id)}
              >
                <Icon name="file" />
                Choose files
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => cx.pick(n.id, true)}
              >
                <Icon name="folder" />
                Choose a folder
              </button>
            </div>
          )}
        </div>
      ) : (
        <div
          className="lv-drive-list"
          role="list"
          aria-label={`Files in ${n.name}`}
          style={{ maxHeight: DRIVE_LIST_H }}
        >
          {going.map((u) => (
            <div
              key={'up:' + u.path}
              className="lv-drive-row lv-drive-up"
              role="listitem"
              aria-label={`Uploading ${baseName(u.path)}`}
            >
              <span className="lv-drive-sp" aria-hidden="true" />
              <span className="lv-drive-ic" aria-hidden="true">
                <span className="spin" />
              </span>
              <span className="lv-drive-txt">
                <span className="lv-drive-name lv-ellipsis" title={u.path}>
                  {u.path}
                </span>
                <span className="lv-drive-bar" aria-hidden="true">
                  <i
                    style={{
                      width: `${u.total ? Math.round((u.sent / u.total) * 100) : 4}%`,
                    }}
                  />
                </span>
              </span>
            </div>
          ))}
          {rows.map((row) =>
            row.folder ? (
              <FolderRow
                key={'d:' + row.path}
                n={n}
                row={row}
                closed={closed}
                toggle={toggle}
                cx={can}
              />
            ) : (
              <FileRow key={row.file.id + row.path} n={n} row={row} cx={can} />
            ),
          )}
        </div>
      )}
      {over && (
        <div className="lv-drive-drop" aria-hidden="true">
          <Icon name="upload" />
          Drop to add to {n.name}
        </div>
      )}
    </div>
  );
}

/** A Drive's foot: what it holds, and Add files. */
export function DriveFoot({ n, editable }) {
  const cx = useContext(DriveNodes);
  return (
    <footer className="node-f">
      <span className="node-hint lv-ellipsis">{driveLine(n.c)}</span>
      <span className="sp" style={{ flex: 1 }} />
      {editable && cx?.editable && (
        <button type="button" className="btn" onClick={() => cx.pick(n.id)}>
          <Icon name="upload" />
          Add files
        </button>
      )}
    </footer>
  );
}

/** A Drive among the inspector's sections: what it holds. */
export function DriveFacts({ n }) {
  const t = driveTotal(driveFiles(n.c));
  return (
    <dl className="kv">
      <dt>Files</dt>
      <dd>
        {t.count
          ? `${t.count.toLocaleString()} · ${bytes(t.size)}`
          : 'None yet'}
      </dd>
    </dl>
  );
}
