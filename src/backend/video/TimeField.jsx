import { useRef, useState } from 'react';
import * as E from './edit.js';

/* The playhead's time, typed to go there: clicked (or ⌘K's Go to a time),
   it's a field holding the time, its text picked. Enter goes to what's
   typed ("1:23", "83", "1:02:03.5", or "+5" and "-2" on from where it is),
   as does a click elsewhere; Esc, or a time that can't be read, leaves the
   playhead where it was. */
export default function TimeField({ t, fps, len, seek, className = '' }) {
  const [text, setText] = useState(null);
  const done = useRef(false);
  const shown = E.timecode(t, fps);
  if (text == null)
    return (
      <button
        type="button"
        className={'ve-tfield ' + className}
        aria-label="Go to a time"
        data-tip="Go to a time"
        onClick={() => {
          done.current = false;
          setText(shown);
        }}
      >
        {shown}
      </button>
    );
  const go = () => {
    if (done.current) return;
    done.current = true;
    const s = E.parseTime(text, t);
    if (s != null) seek(Math.round(Math.max(0, Math.min(len, s)) * fps) / fps);
    setText(null);
  };
  return (
    <input
      className={'ve-tfield on ' + className}
      aria-label="Go to a time"
      value={text}
      autoFocus
      spellCheck={false}
      autoComplete="off"
      inputMode="decimal"
      style={{ width: `${Math.max(shown.length, text.length) + 1}ch` }}
      onFocus={(e) => e.target.select()}
      // A press in it (the timeline's corner) keeps its typing: the lanes'
      // press lets go of a field.
      onPointerDown={(e) => e.stopPropagation()}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          go();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          done.current = true;
          setText(null);
        }
      }}
      onBlur={go}
    />
  );
}
