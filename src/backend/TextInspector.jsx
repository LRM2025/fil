import { useEffect, useMemo, useState } from 'react';
import { Icon } from './ui.jsx';
import { TEXT_BYTES, textBytes } from './docEdit.js';
import {
  BLOCK_STYLES,
  PAGE_FONTS,
  outlineOf,
  styleOf,
  textStats,
} from './textBlocks.js';

/* The inspector beside Markdown or plain text in the full view, as Craft's
   and Notion's are. While it's edited: the style of the line the caret is
   on (Turn into), the marks on what's selected and a divider to insert,
   all through the editor's `cmd` (DocEditor.jsx) without taking the focus
   from the text. Always: how the page reads here (its font, smaller text,
   the full width: the viewer's own, never in the file), its outline (a
   heading, clicked, is scrolled to), Ask Claude to rewrite or add to it
   (`onAsk`, for files up to TEXT_BYTES) and its counts. `onEdit` starts
   editing from View. A picture picked in the text has its own section: its
   name, its size and Replace, which `onPicture(rect, mode)` opens a picker
   for (your library, presets or a file); with none picked, Insert a
   picture does. */

// The sizes a picture can be given, in pixels wide; null is the page's width.
const PIC_SIZES = [
  [32, '32'],
  [48, '48'],
  [120, '120'],
  [null, 'Full'],
];

const keep = (e) => e.preventDefault();

function Sec({ title, aside, children }) {
  return (
    <section className="ps">
      <div className="ps-h">
        {title}
        {aside != null && <span>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export default function TextInspector({
  text,
  plain,
  editing,
  state,
  cmd,
  page,
  setPage,
  onGo,
  onAsk,
  onEdit,
  onPicture,
  name,
}) {
  const outline = useMemo(
    () => (plain || text == null ? [] : outlineOf(text)),
    [text, plain],
  );
  const stats = useMemo(() => textStats(text || '', !plain), [text, plain]);
  const style = styleOf(state);
  const c = () => cmd()?.cmd;
  const tool = (key, icon, label, on, act, tip = label) => (
    <button
      key={key}
      type="button"
      className={'lv-ti-b' + (on ? ' on' : '')}
      aria-label={label}
      aria-pressed={!!on}
      data-tip={tip}
      onMouseDown={keep}
      onClick={act}
    >
      <Icon name={icon} />
    </button>
  );
  return (
    <div className="lv-ti-in">
      {editing && !plain && state.pic ? (
        <PictureSec pic={state.pic} cmd={c} onPicture={onPicture} />
      ) : editing && !plain ? (
        <>
          <Sec
            title="Style"
            aside={BLOCK_STYLES.find((s) => s.id === style)?.label}
          >
            <div className="lv-ti-styles" role="listbox" aria-label="Turn into">
              {BLOCK_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="option"
                  aria-selected={s.id === style}
                  className={
                    'lv-ti-style lv-ti-' + s.id + (s.id === style ? ' on' : '')
                  }
                  onMouseDown={keep}
                  onClick={() => c()?.turnInto(s.id)}
                >
                  <span>{s.label}</span>
                  {s.hint && <kbd>{s.hint}</kbd>}
                </button>
              ))}
            </div>
          </Sec>
          <Sec title="Text">
            <div className="lv-ti-row" role="toolbar" aria-label="Text">
              {tool(
                'b',
                'bold',
                'Bold',
                state.bold,
                () => c()?.mark('bold'),
                'Bold · ⌘B',
              )}
              {tool(
                'i',
                'italic',
                'Italic',
                state.italic,
                () => c()?.mark('italic'),
                'Italic · ⌘I',
              )}
              {tool(
                's',
                'strike',
                'Strikethrough',
                state.strike,
                () => c()?.mark('strike'),
                'Strikethrough · ⌘⇧X',
              )}
              {tool(
                'c',
                'code',
                'Code',
                state.code,
                () => c()?.mark('code'),
                'Code · ⌘E',
              )}
              {tool(
                'a',
                'link',
                'Link',
                state.link,
                () => c()?.link(),
                'Link · ⌘K',
              )}
              {tool('x', 'eraser', 'Clear formatting', false, () =>
                c()?.clear(),
              )}
            </div>
            <button
              type="button"
              className="btn lv-ti-wide"
              onMouseDown={keep}
              onClick={() => c()?.divider()}
            >
              <Icon name="minus" />
              Insert a divider
            </button>
            {onPicture && (
              <button
                type="button"
                className="btn lv-ti-wide"
                onMouseDown={keep}
                onClick={(e) =>
                  onPicture(e.currentTarget.getBoundingClientRect(), 'insert')
                }
              >
                <Icon name="img-plus" />
                Insert a picture
              </button>
            )}
            <p className="ps-sub">Type / on a new line for any block.</p>
          </Sec>
        </>
      ) : (
        !editing && (
          <Sec title={plain ? 'Text' : 'Document'}>
            <button type="button" className="btn lv-ti-wide" onClick={onEdit}>
              <Icon name="pencil" />
              Edit
            </button>
            <p className="ps-sub">
              Or double-click the page where you want to type.
            </p>
          </Sec>
        )
      )}
      <Sec title="Page">
        <div className="lv-ti-fonts" role="radiogroup" aria-label="Font">
          {PAGE_FONTS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={page.font === f.id}
              className={
                'lv-ti-font lv-ti-font-' +
                f.id +
                (page.font === f.id ? ' on' : '')
              }
              onMouseDown={keep}
              onClick={() => setPage({ ...page, font: f.id })}
            >
              <b>Ag</b>
              <small>{f.label}</small>
            </button>
          ))}
        </div>
        <label className="lv-ti-switch">
          <span>Small text</span>
          <button
            type="button"
            role="switch"
            className="switch"
            aria-checked={page.small}
            aria-label="Small text"
            onMouseDown={keep}
            onClick={() => setPage({ ...page, small: !page.small })}
          />
        </label>
        <label className="lv-ti-switch">
          <span>Full width</span>
          <button
            type="button"
            role="switch"
            className="switch"
            aria-checked={page.wide}
            aria-label="Full width"
            onMouseDown={keep}
            onClick={() => setPage({ ...page, wide: !page.wide })}
          />
        </label>
        <p className="ps-sub">How it reads here. The file stays as it is.</p>
      </Sec>
      {!plain && (
        <Sec title="Outline" aside={outline.length || null}>
          {outline.length ? (
            <nav className="lv-ti-outline" aria-label="Outline">
              {outline.map((h, i) => (
                <button
                  key={i}
                  type="button"
                  className={'lv-ti-h lv-ti-lv' + h.level}
                  onMouseDown={keep}
                  onClick={() => onGo(i)}
                  title={h.text}
                >
                  {h.text}
                </button>
              ))}
            </nav>
          ) : (
            <p className="ps-sub">Its headings show here.</p>
          )}
        </Sec>
      )}
      {onAsk && <AskClaude text={text} name={name} onAsk={onAsk} />}
      <Sec title="Details">
        <dl className="kv lv-ti-kv">
          <dt>Words</dt>
          <dd>{stats.words.toLocaleString()}</dd>
          <dt>Characters</dt>
          <dd>{stats.characters.toLocaleString()}</dd>
          {plain ? (
            <>
              <dt>Lines</dt>
              <dd>{stats.lines.toLocaleString()}</dd>
            </>
          ) : (
            <>
              <dt>Reading time</dt>
              <dd>{stats.minutes ? `${stats.minutes} min` : '—'}</dd>
            </>
          )}
        </dl>
      </Sec>
    </div>
  );
}

/** The picture picked in the text: what it shows, its name (its words in
    the Markdown), its size, and Replace or Remove. */
function PictureSec({ pic, cmd, onPicture }) {
  const [name, setName] = useState(pic.alt || '');
  useEffect(() => setName(pic.alt || ''), [pic.alt, pic.src]);
  const rename = () =>
    name.trim() !== (pic.alt || '') && cmd()?.picture({ alt: name.trim() });
  const known = PIC_SIZES.some(([w]) => w === pic.w) && !pic.h;
  return (
    <Sec
      title="Picture"
      aside={
        pic.w
          ? pic.h
            ? `${pic.w} × ${pic.h} px`
            : `${pic.w} px wide`
          : 'Page width'
      }
    >
      <div className="lv-ti-pic">
        <span className="lv-ti-pic-img">
          {pic.url ? (
            <img src={pic.url} alt="" draggable="false" />
          ) : (
            <Icon name="image" />
          )}
        </span>
        <input
          className="input"
          value={name}
          placeholder="Name"
          aria-label="Picture name"
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            rename();
            cmd()?.focus();
          }}
        />
      </div>
      <div className="seg lv-seg lv-ti-sizes" role="group" aria-label="Size">
        {PIC_SIZES.map(([w, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={known && pic.w === w}
            data-tip={w ? `${w} pixels wide` : 'As wide as the page'}
            onMouseDown={keep}
            onClick={() => cmd()?.picture({ w, h: null })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="ps-row">
        {onPicture && (
          <button
            type="button"
            className="btn"
            onMouseDown={keep}
            onClick={(e) =>
              onPicture(e.currentTarget.getBoundingClientRect(), 'replace')
            }
          >
            <Icon name="image" />
            Replace
          </button>
        )}
        <button
          type="button"
          className="btn"
          onMouseDown={keep}
          onClick={() => cmd()?.removePicture()}
        >
          <Icon name="trash" />
          Remove
        </button>
      </div>
      <p className="ps-sub">
        From your library, a preset or a file. Backspace removes it too.
      </p>
    </Sec>
  );
}

/** Ask Claude to rewrite the page or add to it, as a document's details
    offer (canvasNodes.jsx DocAsk); its answer is saved as a new version. */
function AskClaude({ text, name, onAsk }) {
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  const long = textBytes(text || '') > TEXT_BYTES;
  const go = async (mode) => {
    if (busy || long) return;
    setBusy(mode);
    setError('');
    setSaid('');
    try {
      const out = await onAsk(mode, ask.trim());
      if (out) {
        setAsk('');
        setSaid(out.summary || '');
      }
    } catch (e) {
      setError(e?.message || 'That didn’t work. Try again.');
    } finally {
      setBusy(null);
    }
  };
  const btn = (mode, icon, label) => (
    <button
      type="button"
      className="btn"
      disabled={!!busy || long}
      aria-busy={busy === mode}
      onClick={() => go(mode)}
    >
      {busy === mode ? <span className="spin" /> : <Icon name={icon} />}
      {label}
    </button>
  );
  return (
    <Sec title="Ask Claude">
      <textarea
        className="ps-ta lv-doc-ask"
        rows={3}
        maxLength={2000}
        aria-label="What should change, or what should come next?"
        placeholder="What should change, or what should come next?"
        value={ask}
        readOnly={!!busy}
        disabled={long}
        onChange={(e) => setAsk(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            go('continue');
          }
        }}
      />
      <div className="ps-row">
        {btn('rewrite', 'pencil', 'Rewrite')}
        {btn('continue', 'plus', 'Add to it')}
      </div>
      {error ? (
        <p className="lv-issue" role="alert">
          <Icon name="warn" />
          {error}
        </p>
      ) : (
        <p className="ps-sub">
          {long
            ? `Ask Claude works on text up to ${TEXT_BYTES.toLocaleString()} bytes.`
            : busy
              ? `Claude is ${busy === 'rewrite' ? 'rewriting' : 'adding to'} ${name || 'it'}…`
              : said
                ? `Saved as a new version · ${said}`
                : 'Claude Sonnet 5.5 changes it, saved as a new version you can go back from.'}
        </p>
      )}
    </Sec>
  );
}
