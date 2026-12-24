import { useEffect, useState } from 'react';
import { Icon, KLABEL, ago } from './ui.jsx';
import { Markdown } from './markdown.jsx';
import { NICON, NCOL } from './canvasNodes.jsx';
import {
  Media,
  pageText,
  downloadHref,
  downloadClick,
  canCutout,
  modelName,
} from './media.jsx';

/* The big chat's Preview (ChatPanel.jsx, docked): a node the chat made or
   mentions, shown large over the canvas with what can be done to it here.
   An image opens the canvas's editor, whose edits run as new nodes, or gets
   an upscale or background-removal node (each waits for Generate, which
   shows its cost); a page shows live or as its code; a document's text is
   edited in place. Anything else is changed by asking in the chat. The
   canvas stays laid out underneath, so the chat keeps placing nodes well. */

const DOC_MAX = 200000;

function PageCode({ asset }) {
  const [text, setText] = useState(null);
  useEffect(() => {
    let on = true;
    setText(null);
    pageText(asset).then(
      (t) => on && setText(t),
      () => on && setText(''),
    );
    return () => {
      on = false;
    };
  }, [asset]);
  if (text == null)
    return (
      <p className="lv-chat-note lv-pv-wait">
        <span className="spin" />
        Loading the code…
      </p>
    );
  return (
    <div className="lv-pv-code">
      <button
        type="button"
        className="btn btn-sm lv-pv-copy"
        onClick={(e) => {
          navigator.clipboard.writeText(text);
          e.currentTarget.textContent = 'Copied';
        }}
      >
        <Icon name="copy" />
        Copy
      </button>
      <pre className="lv-doc-code">{text || 'This file couldn’t be read.'}</pre>
    </div>
  );
}

export default function ChatPreview({
  n,
  i = {},
  gallery = [],
  out,
  editable,
  onClose,
  onCanvas,
  onEdit,
  onFull,
  onUpscale,
  onCutout,
  onPick,
  onSaveText,
}) {
  // The version shown: the one the node feeds forward, until another is
  // picked from its runs.
  const [shownId, setShownId] = useState(null);
  const shown =
    gallery.find((a) => a.id === shownId) || out || gallery[0] || null;
  const [tab, setTab] = useState('preview');
  const [draft, setDraft] = useState(n.c.text || '');
  useEffect(() => {
    setShownId(null);
    setTab('preview');
  }, [n.id]);
  useEffect(() => setDraft(n.c.text || ''), [n.id, n.c.text]);
  const isDoc = n.kind === 'doc';
  const isPrompt = n.kind === 'text';
  const page = shown?.kind === 'code';
  const status = i.waiting
    ? `Waits for ${i.waiting} ${i.waiting === 1 ? 'node' : 'nodes'}`
    : i.status === 'gen'
      ? 'Generating…'
      : i.status === 'failed'
        ? 'This run failed'
        : null;
  return (
    <section
      className="lv-pv"
      aria-label={`Preview of ${n.name}`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <header className="lv-pv-h">
        <Icon name={NICON[n.kind] || 'image'} style={{ color: NCOL[n.kind] }} />
        <div className="lv-pv-t">
          <b className="lv-ellipsis">{n.name}</b>
          <small className="lv-ellipsis">
            {status ||
              (shown
                ? [
                    KLABEL[shown.kind] || 'File',
                    shown.model && modelName(shown),
                    shown.created_at && ago(shown.created_at),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : isDoc
                  ? 'Document'
                  : isPrompt
                    ? 'Prompt'
                    : 'Not generated yet')}
          </small>
        </div>
        {page && (
          <div className="seg" role="tablist" aria-label="Show">
            {['preview', 'code'].map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                {t === 'preview' ? 'Preview' : 'Code'}
              </button>
            ))}
          </div>
        )}
        <div className="lv-pv-acts">
          {editable && shown?.kind === 'image' && onEdit && (
            <button
              type="button"
              className="btn btn-sm"
              data-tip="Mark what to change; the edit runs as a new node"
              onClick={() => onEdit(shown)}
            >
              <Icon name="brush" />
              Edit
            </button>
          )}
          {editable && shown?.kind === 'image' && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Upscale ×2"
              data-tip="Upscale ×2: adds a node that waits for Generate"
              onClick={() => onUpscale(shown)}
            >
              <Icon name="upscale" />
            </button>
          )}
          {editable && canCutout(shown) && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Remove background"
              data-tip="Remove background: adds a node that waits for Generate"
              onClick={() => onCutout(shown)}
            >
              <Icon name="cutout" />
            </button>
          )}
          {shown && (
            <a
              className="icon-btn"
              aria-label="Download"
              data-tip="Download"
              href={downloadHref(shown)}
              onClick={downloadClick(shown)}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="download" />
            </a>
          )}
          {shown && !page && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Full screen"
              data-tip="Full screen"
              onClick={() => onFull(shown)}
            >
              <Icon name="expand" />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Show on the canvas"
            data-tip="Show on the canvas"
            onClick={onCanvas}
          >
            <Icon name="canvas" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close the preview"
            data-tip="Close · Esc"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </div>
      </header>
      <div className={'lv-pv-b' + (page ? ' page' : '')}>
        {isDoc ? (
          editable ? (
            <div className="lv-pv-doc">
              <textarea
                className="lv-pv-text"
                aria-label={`${n.name} text`}
                maxLength={DOC_MAX}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="lv-pv-docf">
                <small>
                  {draft === (n.c.text || '')
                    ? 'Saved on the canvas'
                    : 'Not saved yet'}
                </small>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={draft === (n.c.text || '')}
                  onClick={() => onSaveText(draft)}
                >
                  Save
                </button>
              </div>
            </div>
          ) : (
            <div className="lv-pv-md">
              <Markdown text={n.c.text || ''} web />
            </div>
          )
        ) : isPrompt ? (
          <p className="lv-pv-prompt">{n.c.text || '(empty)'}</p>
        ) : !shown ? (
          <div className="lv-pv-none">
            {i.status === 'gen' ? (
              <span className="spin" />
            ) : (
              <Icon name={NICON[n.kind] || 'image'} />
            )}
            <p>
              {i.status === 'gen'
                ? 'Generating. It shows here when it’s done.'
                : 'Nothing made yet. Generate it on the canvas, or ask in the chat.'}
            </p>
          </div>
        ) : page && tab === 'code' ? (
          <PageCode asset={shown} />
        ) : (
          <div className={'lv-pv-media k-' + shown.kind}>
            <Media asset={shown} controls interactive full />
          </div>
        )}
      </div>
      {gallery.length > 1 && (
        <div className="lv-pv-runs" aria-label="Versions">
          {gallery.map((a) => (
            <button
              key={a.id}
              type="button"
              className={'lv-pv-run' + (a.id === shown?.id ? ' on' : '')}
              aria-label={`Show version from ${ago(a.created_at)}`}
              onClick={() => setShownId(a.id)}
            >
              {a.kind === 'image' || a.kind === '3d' ? (
                a.thumb || a.url ? (
                  <img src={a.thumb || a.url} alt="" loading="lazy" />
                ) : (
                  <Icon name={NICON[a.kind]} />
                )
              ) : (
                <Icon name={NICON[a.kind] || 'image'} />
              )}
            </button>
          ))}
          {editable && shown && out && shown.id !== out.id && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onPick(shown)}
            >
              Use this version
            </button>
          )}
        </div>
      )}
    </section>
  );
}
