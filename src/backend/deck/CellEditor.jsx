import { useLayoutEffect, useRef } from 'react';
import * as D from '../decks.js';
import { CELL_PAD, cellCss, cellPad } from './SlideView.jsx';

/* A table's cell typed in where it stands (DeckEditor.jsx), as in Keynote:
   a field over the cell in its words' style. Tab goes on to the next cell
   (from the last, into a new row), ⇧Tab back; Return goes down a row (⇧ or
   ⌥ Return starts a new line in the cell); Esc or a click away lets go.
   What was typed is kept however it's put away (another slide picked, the
   full view closed). `onDone(text, next)`: the cell's new words (null:
   unchanged), and where to go on to: a cell [row, column], 'row' (a new
   row, its first cell) or null. `k`: the stage's scale, for its frame. */
export function CellEditor({ el, deck, cell, k, onDone }) {
  const [r, c] = cell;
  const g = D.tableGeom(el);
  // What it opened with, kept: a version saved elsewhere meanwhile changes
  // `el`, and letting go untouched mustn't put the old words back.
  const start = useRef(el.cells[r]?.[c] ?? '').current;
  const ref = useRef(null);
  const done = useRef(false);
  const grow = () => {
    const n = ref.current;
    if (!n) return;
    n.style.height = 'auto';
    n.style.height = `${n.scrollHeight}px`;
  };
  const finish = (next) => {
    if (done.current) return;
    done.current = true;
    const v = ref.current?.value ?? start;
    onDone(v === start ? null : v, next);
  };
  const last = useRef(finish);
  last.current = finish;
  useLayoutEffect(() => {
    const n = ref.current;
    n.value = start;
    grow();
    n.focus({ preventScroll: true });
    n.select();
    return () => {
      if (!done.current && n.value !== start) last.current(null);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = el.cells.length,
    cols = el.cells[0].length;
  return (
    <div
      className="dk-cell-ed"
      style={{
        left: el.x + g.xs[c],
        top: el.y + g.ys[r],
        width: g.ws[c],
        minHeight: g.hs[r],
        paddingLeft: cellPad(el, c),
        paddingRight: CELL_PAD,
        '--k': k,
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <textarea
        ref={ref}
        rows={1}
        spellCheck
        aria-label={`Row ${r + 1}, column ${c + 1}`}
        style={cellCss(el, r, c, deck)}
        onInput={grow}
        onBlur={() => finish(null)}
        onKeyDown={(e) => {
          const at = r * cols + c;
          if (e.key === 'Escape') finish(null);
          else if (e.key === 'Tab') {
            const n = at + (e.shiftKey ? -1 : 1);
            if (n < 0) return e.preventDefault();
            finish(
              n >= rows * cols
                ? rows < D.MAX_ROWS
                  ? 'row'
                  : null
                : [Math.floor(n / cols), n % cols],
            );
          } else if (
            e.key === 'Enter' &&
            !e.shiftKey &&
            !e.altKey &&
            !e.metaKey &&
            !e.ctrlKey
          )
            finish(r + 1 < rows ? [r + 1, c] : null);
          else return e.stopPropagation();
          e.preventDefault();
          e.stopPropagation();
        }}
      />
    </div>
  );
}
