import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { FROM_LABEL, importState } from './videoLinks.js';
import { bytes } from '../data/fileSizes.js';
import { LOGO } from '../data/icons.js';
import './importDrop.css';

/* A video coming into its node (videoImports.js): its still, title and
   where it's from while it comes, how far it's got, and Stop; for a link
   whose video can't be fetched, the button that uploads its file; why it
   stopped, and Try again. */

const pct = (got, total) =>
  total > 0
    ? Math.max(0, Math.min(100, Math.floor((got / total) * 100)))
    : null;
/** What a coming video says it's doing, and how far (0–100, or null). */
export function importLine(imp, st) {
  const from = FROM_LABEL[imp?.from] || 'its link';
  const p = pct(imp?.got || 0, imp?.total || 0);
  const of =
    imp?.total > 0 ? ` · ${bytes(imp.got || 0)} of ${bytes(imp.total)}` : '';
  if (st === 'file')
    return { text: `Download it from ${from}, then upload the file`, p: null };
  if (st === 'queued') return { text: 'Starting', p: 0 };
  if (st === 'getting')
    return {
      text: `Bringing it in from ${from}${p != null ? ` ${p}%` : ''}${of}`,
      p,
    };
  if (st === 'uploading')
    return { text: `Uploading${p != null ? ` ${p}%` : ''}${of}`, p };
  if (st === 'stopped') return { text: 'Stopped', p: null };
  return { text: 'It couldn’t come in', p: null };
}

/** Where a coming video is from, as a mark: its site's logo (YouTube,
    Vimeo), else an upload's or a link's icon. */
function FromMark({ from }) {
  if (LOGO[from])
    return (
      <svg
        className="i"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d={LOGO[from]} />
      </svg>
    );
  return <Icon name={from === 'file' ? 'upload' : 'link'} />;
}

/** The tile of node `n` while its video comes (`imp`). `act`: the
    canvas's actions (importAgain, importStop, importUpload). */
export function ImportDrop({ n, imp, editable, act }) {
  const [now, setNow] = useState(() => Date.now());
  // Telling a stalled one: looked at again while it should be moving.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const { status: st, why } = importState(n.c, now);
  const { text, p } = importLine(imp, st);
  const active = ['queued', 'getting', 'uploading'].includes(st);
  const pick = useRef(null);
  const title = imp.title || n.c.name || 'Video';
  const stop = (e) => e.stopPropagation();
  return (
    <div
      className={
        'imp-tile is-' +
        st +
        (imp.thumb ? ' has-still' : '') +
        (editable && !active ? ' has-acts' : '')
      }
      onDoubleClick={stop}
    >
      {imp.thumb ? (
        <img
          className="imp-still"
          src={imp.thumb}
          alt=""
          draggable="false"
          decoding="async"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className="imp-still imp-blank" aria-hidden="true">
          <Icon name="film" />
        </span>
      )}
      <span className="imp-shade" aria-hidden="true" />
      <span className="imp-from">
        <FromMark from={imp.from} />
        {FROM_LABEL[imp.from] || 'Video'}
        {imp.by ? <i>{imp.by}</i> : null}
      </span>
      {editable && active && (
        <button
          type="button"
          className="icon-btn imp-x"
          aria-label="Stop"
          data-tip="Stop"
          onPointerDown={stop}
          onClick={(e) => {
            stop(e);
            act('importStop', n.id);
          }}
        >
          <Icon name="x" />
        </button>
      )}
      <span className="imp-info">
        <b className="lv-ellipsis">{title}</b>
        <small className={st === 'failed' ? 'is-bad' : ''}>
          {st === 'failed' || (st === 'stopped' && why) ? why || text : text}
        </small>
        {editable && !active && (
          <span className="imp-acts">
            {st !== 'file' && imp.url ? (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onPointerDown={stop}
                onClick={(e) => (stop(e), act('importAgain', n.id))}
              >
                <Icon name="rotate-cw" />
                Try again
              </button>
            ) : null}
            {(st === 'file' ||
              ((st === 'failed' || st === 'stopped') &&
                (imp.via !== 'server' || !imp.url))) && (
              <>
                <button
                  type="button"
                  className={
                    'btn btn-sm' + (st === 'file' ? ' btn-primary' : '')
                  }
                  onPointerDown={stop}
                  onClick={(e) => (stop(e), pick.current?.click())}
                >
                  <Icon name="upload" />
                  {imp.url ? 'Upload the file' : 'Choose the file'}
                </button>
                <input
                  ref={pick}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) act('importUpload', n.id, f);
                  }}
                />
              </>
            )}
          </span>
        )}
      </span>
      {p != null && (active || st === 'stopped') && (
        <span className="imp-bar" aria-hidden="true">
          <span style={{ width: `${p}%` }} />
        </span>
      )}
    </div>
  );
}
