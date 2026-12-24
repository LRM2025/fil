import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { richHtml, richValue, tidyRich } from './dataBind.js';

/* A rich text field of the site's data, typed as it reads (Framer's CMS
   formatted text): bold, italics, links, two heading sizes and lists, from
   its bar or the usual keys (⌘B, ⌘I, ⌘K). It keeps what the field keeps,
   Markdown or cleaned HTML (dataBind.js richValue), and a value changed
   elsewhere (undo, another entry) is shown as it is. */

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const BLOCKS = [
  { v: 'h2', label: 'H2', tip: 'Heading' },
  { v: 'h3', label: 'H3', tip: 'Subheading' },
];

export default function RichText({ value, type, label, onChange, keys }) {
  const box = useRef(null);
  // The value this editor last gave, so its own changes aren't drawn again.
  const own = useRef(undefined);
  const [state, setState] = useState({});
  const [linking, setLinking] = useState(null);
  const range = useRef(null);
  useLayoutEffect(() => {
    if (value === own.current || !box.current) return;
    own.current = value;
    box.current.innerHTML = richHtml(value, type);
  }, [value, type]);
  const emit = () => {
    const el = box.current;
    if (!el) return;
    const v = richValue(el.innerHTML, type, value);
    if (v === (value ?? '')) return;
    own.current = v;
    onChange(v);
  };
  // Which formats the selection has, for the bar.
  const look = () => {
    const sel = document.getSelection();
    if (
      !box.current ||
      !sel?.rangeCount ||
      !box.current.contains(sel.anchorNode)
    )
      return;
    const block = String(
      document.queryCommandValue('formatBlock') || '',
    ).toLowerCase();
    setState({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      ul: document.queryCommandState('insertUnorderedList'),
      ol: document.queryCommandState('insertOrderedList'),
      block,
      link: !!sel.anchorNode?.parentElement?.closest?.('a'),
    });
  };
  useEffect(() => {
    document.addEventListener('selectionchange', look);
    return () => document.removeEventListener('selectionchange', look);
  });
  const run = (cmd, arg = null) => {
    box.current?.focus();
    // Paragraphs, not divs, for each line.
    document.execCommand('defaultParagraphSeparator', false, 'p');
    document.execCommand(cmd, false, arg);
    emit();
    look();
  };
  const block = (tag) => run('formatBlock', state.block === tag ? 'p' : tag);
  // A link: the selection kept while its address is typed.
  const startLink = () => {
    const sel = document.getSelection();
    range.current =
      sel?.rangeCount && box.current?.contains(sel.anchorNode)
        ? sel.getRangeAt(0).cloneRange()
        : null;
    const a = sel?.anchorNode?.parentElement?.closest?.('a');
    setLinking({ href: a?.getAttribute('href') || 'https://' });
  };
  const applyLink = (href) => {
    setLinking(null);
    box.current?.focus();
    const sel = document.getSelection();
    if (range.current) {
      sel.removeAllRanges();
      sel.addRange(range.current);
    }
    const url = String(href || '').trim();
    if (!url || url === 'https://') return run('unlink');
    if (sel.isCollapsed)
      run(
        'insertHTML',
        `<a href="${esc(url).replace(/"/g, '&quot;')}">${esc(url)}</a>`,
      );
    else run('createLink', url);
  };
  const btn = (key, icon, tip, on, act, text) => (
    <button
      key={key}
      type="button"
      className={'dz-rt-b' + (on ? ' on' : '')}
      aria-label={tip}
      aria-pressed={!!on}
      data-tip={tip}
      // The selection stays in the text.
      onMouseDown={(e) => e.preventDefault()}
      onClick={act}
    >
      {icon ? <Icon name={icon} /> : text}
    </button>
  );
  return (
    <div className="dz-rt">
      <div className="dz-rt-bar" role="toolbar" aria-label={`Format ${label}`}>
        {btn('b', 'bold', 'Bold · ⌘B', state.bold, () => run('bold'))}
        {btn('i', 'italic', 'Italic · ⌘I', state.italic, () => run('italic'))}
        {btn('a', 'link', 'Link · ⌘K', state.link || !!linking, startLink)}
        <span className="dz-rt-sep" />
        {BLOCKS.map((b) =>
          btn(b.v, null, b.tip, state.block === b.v, () => block(b.v), b.label),
        )}
        <span className="dz-rt-sep" />
        {btn('ul', 'list', 'Bulleted list', state.ul, () =>
          run('insertUnorderedList'),
        )}
        {btn('ol', 'list-ol', 'Numbered list', state.ol, () =>
          run('insertOrderedList'),
        )}
      </div>
      {linking && (
        <form
          className="dz-rt-link"
          onSubmit={(e) => {
            e.preventDefault();
            applyLink(e.currentTarget.elements.href.value);
          }}
        >
          <input
            name="href"
            className="dz-text"
            autoFocus
            defaultValue={linking.href}
            aria-label="Link address"
            spellCheck={false}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              keys?.(e);
              if (e.key === 'Escape') {
                e.preventDefault();
                setLinking(null);
                box.current?.focus();
              }
            }}
          />
          <button type="submit" className="btn btn-sm">
            Link
          </button>
          {state.link && (
            <button
              type="button"
              className="btn btn-sm btn-plain"
              onClick={() => applyLink('')}
            >
              Remove
            </button>
          )}
        </form>
      )}
      <div
        ref={box}
        className="dz-text dz-rt-in"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-ph="Write something…"
        onInput={emit}
        onBlur={emit}
        onKeyUp={look}
        onMouseUp={look}
        onKeyDown={(e) => {
          keys?.(e);
          const mod = e.metaKey || e.ctrlKey;
          if (mod && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            startLink();
          }
        }}
        onPaste={(e) => {
          // Pasted text keeps its structure and formatting, nothing else.
          e.preventDefault();
          const html = e.clipboardData.getData('text/html');
          const plain = e.clipboardData.getData('text/plain');
          run(
            'insertHTML',
            html
              ? tidyRich(html)
              : esc(plain)
                  .replace(/\n{2,}/g, '</p><p>')
                  .replace(/\n/g, '<br>'),
          );
        }}
      />
    </div>
  );
}
