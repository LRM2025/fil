import { Fragment, useState } from 'react';

/* What someone did in one stretch of a canvas's history, as one sentence
   (canvasHistory.js clausesOf): its clauses joined as words are, each
   naming its nodes as chips (`chip(x)`, the caller's), the first few before
   "N more", and a note's words quoted, opening it (`onQuote(line)`). */

// The most nodes a clause names before "N more".
const SHOWN = 3;
/** A note's words in a sentence: on one line, the start of a long one. */
const short = (q) => {
  const t = String(q).replace(/\s+/g, ' ').trim();
  return t.length > 90 ? t.slice(0, 88).trimEnd() + '…' : t;
};

export default function HistoryWords({ lines, chip, onQuote }) {
  const [open, setOpen] = useState(() => new Set());
  return lines.map((l, k) => {
    const all = open.has(l.id);
    const items = all ? l.items : l.items.slice(0, SHOWN);
    const rest = l.items.length - items.length;
    const last = k > 0 && k === lines.length - 1;
    return (
      <Fragment key={l.id}>
        {k === 0
          ? ''
          : last
            ? lines.length > 2 || lines[k - 1].items.length > 1
              ? ', and '
              : ' and '
            : ', '}
        {k === 0 ? l.pre[0].toUpperCase() + l.pre.slice(1) : l.pre}
        {items.map((x, i) => (
          <Fragment key={x.id || x.label}>
            {i === 0 ? ' ' : i === items.length - 1 && !rest ? ' and ' : ', '}
            {chip(x)}
          </Fragment>
        ))}
        {rest > 0 && (
          <>
            {' and '}
            <button
              type="button"
              className="lv-hist-more"
              onClick={() => setOpen((s) => new Set(s).add(l.id))}
            >
              {rest} more
            </button>
          </>
        )}
        {l.post && ' ' + l.post}
        {l.quote && (
          <>
            {': '}
            {l.ann ? (
              // A button can't wrap inside a sentence; this can.
              <span
                role="button"
                tabIndex={0}
                className="lv-hist-q"
                onClick={() => onQuote(l)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault();
                  onQuote(l);
                }}
              >
                “{short(l.quote)}”
              </span>
            ) : (
              <q className="lv-hist-q">{short(l.quote)}</q>
            )}
          </>
        )}
      </Fragment>
    );
  });
}
