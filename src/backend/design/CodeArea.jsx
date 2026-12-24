import { useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import { highlightLines, langOf } from './highlight.js';

/* The code editor of the Design tab: a textarea whose text is see-through,
   over the same text in colour (highlight.js), with line numbers beside it.
   The textarea does the editing and scrolling; the colours and numbers
   follow its scroll. Tab and Shift-Tab indent, Enter keeps the indent, and
   ⌘S and ⌘Z go to the editor around it (`onKey`). Its `ref` has toLine(n). */

// px, as .dz-code-area's line-height.
const LINE = 19;

export default function CodeArea({
  ref,
  path,
  value,
  onChange,
  onKey,
  errLine = null,
  busy = false,
  label,
}) {
  const area = useRef(null);
  const colours = useRef(null);
  const gutter = useRef(null);
  const lines = useMemo(
    () => highlightLines(value, langOf(path)),
    [value, path],
  );
  // One element a line, keyed by its HTML and kept from render to render:
  // a keystroke makes one new line, and a new line moves none of the rest.
  const made = useRef(new Map());
  const rows = useMemo(() => {
    const now = new Map();
    const seen = new Map();
    const out = lines.map((html, i) => {
      const err = errLine === i + 1;
      const n = seen.get(html) || 0;
      seen.set(html, n + 1);
      const key = (err ? '!' : '') + n + ':' + html;
      const row = made.current.get(key) || (
        <div
          key={key}
          className={err ? 'err' : undefined}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
      now.set(key, row);
      return row;
    });
    made.current = now;
    return out;
  }, [lines, errLine]);
  const numbers = useMemo(
    () =>
      lines.map((_, i) => (
        <span key={i} className={errLine === i + 1 ? 'err' : undefined}>
          {i + 1}
        </span>
      )),
    // The count of lines, not what's on them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines.length, errLine],
  );

  /** The colours and line numbers where the textarea has scrolled to. */
  const follow = () => {
    const el = area.current;
    if (!el) return;
    if (colours.current)
      colours.current.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
    if (gutter.current) gutter.current.scrollTop = el.scrollTop;
  };
  // A change can scroll it without a scroll event (a shorter file).
  useLayoutEffect(follow);

  useImperativeHandle(
    ref,
    () => ({
      /** The caret at the start of line `n`, a few lines down from the top. */
      toLine(n) {
        const el = area.current;
        if (!el || !n) return;
        const at =
          el.value
            .split('\n')
            .slice(0, n - 1)
            .join('\n').length + (n > 1 ? 1 : 0);
        el.focus();
        el.setSelectionRange(at, at);
        el.scrollTop = Math.max(0, (n - 4) * LINE);
        follow();
      },
      focus: () => area.current?.focus(),
    }),
    [],
  );

  const onKeyDown = (e) => {
    e.stopPropagation();
    const el = e.currentTarget;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && ['s', 'z'].includes(e.key.toLowerCase())) return onKey?.(e);
    if (e.key === 'Tab' && !mod) {
      // Two spaces in, or out with Shift: every line selected, else at the
      // caret (in) or on its line (out).
      e.preventDefault();
      const { selectionStart: a, selectionEnd: b, value } = el;
      const start = value.lastIndexOf('\n', a - 1) + 1;
      // The selection's last line, not the one it ends at the start of.
      const end = b > a && value[b - 1] === '\n' ? b - 1 : b;
      const block = value.slice(start, end);
      if (!e.shiftKey && a === b) {
        onChange(value.slice(0, a) + '  ' + value.slice(b));
        requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
        return;
      }
      const lines = block.split('\n');
      const next = lines.map((l) =>
        e.shiftKey ? l.replace(/^ {1,2}/, '') : l.length ? '  ' + l : l,
      );
      const firstShift = next[0].length - lines[0].length;
      const total = next.join('\n').length - block.length;
      if (!total) return;
      onChange(value.slice(0, start) + next.join('\n') + value.slice(end));
      requestAnimationFrame(() =>
        el.setSelectionRange(
          Math.max(start, a + firstShift),
          Math.max(start, b + total),
        ),
      );
    } else if (e.key === 'Enter' && !mod) {
      // A new line keeps the indent of the one before, one more after an
      // opening bracket or tag.
      e.preventDefault();
      const { selectionStart: a, selectionEnd: b, value } = el;
      const line = value.slice(value.lastIndexOf('\n', a - 1) + 1, a);
      const tag = /<(\/)?[A-Za-z][^<>]*?(\/)?>\s*$/.exec(line);
      const more = /[{([]\s*$/.test(line) || (tag && !tag[1] && !tag[2]);
      const indent = /^\s*/.exec(line)[0] + (more ? '  ' : '');
      onChange(value.slice(0, a) + '\n' + indent + value.slice(b));
      requestAnimationFrame(() =>
        el.setSelectionRange(a + 1 + indent.length, a + 1 + indent.length),
      );
    } else if (e.key === 'Escape') el.blur();
  };

  return (
    <div
      className={'dz-code-box' + (busy ? ' dz-busy' : '')}
      inert={busy || undefined}
    >
      <pre className="dz-gutter mono" ref={gutter} aria-hidden="true">
        {numbers}
      </pre>
      <div className="dz-code-in">
        <div className="dz-code-hl mono" aria-hidden="true">
          <div ref={colours}>{rows}</div>
        </div>
        <textarea
          ref={area}
          className="dz-code-area mono"
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={label}
          wrap="off"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onScroll={follow}
        />
      </div>
    </div>
  );
}
