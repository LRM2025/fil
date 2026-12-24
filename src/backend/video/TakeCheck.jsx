import { useEffect, useMemo, useRef, useState } from 'react';
import { Section, Label } from '../design/designFields.jsx';
import * as C from './captions.js';
import { checkTakes, fixFinding, soundFiles } from './takeCheck.js';
import { timecode } from './edit.js';
import { mixInfo } from './mix.js';

// How long to wait between takes' files, and while the edit plays (ms).
const BETWEEN = 150,
  WHILE_PLAYING = 1500;
const facts = new Map();
// How many times each editor's Export has asked for it to be brought into view.
const seen = new WeakMap();
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** While `on`, what each camera take's file says of its picture (MediaStore
    framesOf, its index only), one file at a time, kept by file for this tab:
    `{ of(asset), read, total, unread }`. */
function useFrames(on, edit, check) {
  const [, tick] = useState(0);
  const store = check?.store;
  const ids =
    on && store
      ? [
          ...new Set(
            edit.clips
              .filter((c) => c.rec === 'cam' && c.asset)
              .map((c) => c.asset),
          ),
        ]
      : [];
  const left = ids.filter((id) => !facts.has(id)).join();
  useEffect(() => {
    if (!left) return;
    let gone = false;
    (async () => {
      for (const id of left.split(',')) {
        while (!gone && check.playing?.()) await later(WHILE_PLAYING);
        if (gone) return;
        if (!facts.has(id)) facts.set(id, await store.framesOf(id));
        if (gone) return;
        tick((n) => n + 1);
        await later(BETWEEN);
      }
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, store]);
  const read = ids.filter((id) => facts.has(id));
  return {
    of: (id) => facts.get(id),
    read: read.length,
    total: ids.length,
    unread: read.filter((id) => !facts.get(id)).length,
  };
}

/** While `on`, the takes' sound measured (MediaStore quietOf), one file at
    a time, for a word clipped at a cut and a camera's blink closed into
    quiet: a count that goes up as each is. */
function useSound(on, edit, store) {
  const [n, tick] = useState(0);
  const tried = useRef(new Set());
  const left =
    on && store?.quietOf
      ? soundFiles(edit, (id) => !!store.url?.(id)).filter(
          (id) => store.quietIf?.(id) === undefined && !tried.current.has(id),
        )
      : [];
  const key = left.join();
  useEffect(() => {
    if (!key) return;
    let gone = false;
    (async () => {
      for (const id of key.split(',')) {
        tried.current.add(id);
        await store.quietOf(id);
        if (gone) return;
        tick((k) => k + 1);
      }
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, store]);
  return n;
}

// How long an edit's left alone before its takes are counted (ms).
const SETTLED = 700;
/** While `on` (Check takes closed), how many things it finds in `edit`'s
    takes with what's known now (no files read, sound as measured so far),
    counted in idle time once the edit's left alone and never while it
    plays: a number, or null till it's counted. */
function useTakesCount(on, edit, track, check) {
  const [count, setCount] = useState(null);
  const store = check?.store;
  useEffect(() => {
    if (!on || !store) return void setCount(null);
    let gone = false,
      t = null,
      idle = null;
    const run = () => {
      if (gone) return;
      if (check.playing?.()) return void (t = setTimeout(run, WHILE_PLAYING));
      const now = (f) =>
        window.requestIdleCallback
          ? window.requestIdleCallback(f, { timeout: 2000 })
          : setTimeout(f, 1);
      idle = now(() => {
        if (gone) return;
        try {
          setCount(
            checkTakes(edit, track, {
              ...mixInfo(store, edit, { measure: false }),
              script: check.script,
            }).findings.length,
          );
        } catch {
          setCount(null);
        }
      });
    };
    t = setTimeout(run, SETTLED);
    return () => {
      gone = true;
      clearTimeout(t);
      if (idle != null) (window.cancelIdleCallback || clearTimeout)(idle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, edit, store]);
  return on ? count : null;
}

/* Check takes, in the inspector with nothing picked (takeCheck.js): what to
   look at in the edit's recorded takes, each with its moment and, where one
   press can put it right, that press. Free; kept up to date while it's open.
   Export's Check takes opens it (`check.shown` goes up): brought into view. */
export default function TakeCheck({ edit, media }) {
  const check = media?.takes;
  const open = !!check?.open;
  const made = edit.clips.some(
    (c) =>
      ((c.rec === 'cam' || c.rec === 'mic') && c.asset && !c.lifted) ||
      c.clean?.back?.length,
  );
  const store = check?.store;
  const track = C.trackFor(edit);
  const frames = useFrames(open, edit, check);
  const heard = useSound(open, edit, store);
  // (The inspector redraws with the playhead when nothing's picked.)
  const result = useMemo(
    () =>
      open && store
        ? checkTakes(edit, track, {
            ...mixInfo(store, edit, { measure: false }),
            script: check.script,
            frames: frames.of,
          })
        : null,
    [open, edit, track, store, frames.read, heard],
  );
  // Closed, how many it finds, on the section's header.
  const count = useTakesCount(!open && made, edit, track, check);
  const here = useRef(null);
  const shown = check?.shown || 0;
  useEffect(() => {
    // (Once each time it's asked for, not each time the inspector's shown.)
    if (!shown || !store || (seen.get(store) || 0) >= shown) return;
    seen.set(store, shown);
    const sec = here.current?.closest('.fz-sec');
    if (!sec) return;
    // (Below the inspector's tabs, which stay at its top.)
    sec.style.scrollMarginTop = `${sec.closest('.ve-insp')?.querySelector('.ve-rtabs')?.offsetHeight || 0}px`;
    sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [shown, store]);
  if (!check || !made) return null;
  if (!result)
    return (
      <Section
        title="Takes"
        actions={
          count > 0 && (
            <button
              type="button"
              className="ve-takes-count"
              onClick={() => check.setOpen(true)}
            >
              {count} to look at
            </button>
          )
        }
      >
        <Label tone="ve-hint">
          Looks for words cut off, two voices at once, cuts that can’t glide,
          lines out of step, lines left out, pictures that freeze or stop before
          the sound, and the camera blinking off between takes.
        </Label>
        <button
          type="button"
          className="btn btn-sm ve-check-go"
          onClick={() => check.setOpen(true)}
        >
          Check takes
        </button>
      </Section>
    );
  const { takes, toRecord, noWords, findings } = result;
  const n = findings.length;
  return (
    <Section title="Takes">
      <span ref={here} hidden />
      <Label tone="ve-hint">
        {n
          ? `${n} to look at in ${takes} ${takes === 1 ? 'take' : 'takes'}.`
          : `Nothing to look at in ${takes} ${takes === 1 ? 'take' : 'takes'}.`}
        {toRecord ? ` ${toRecord} still to record.` : ''}
        {noWords
          ? ` ${noWords} ${noWords === 1 ? 'has' : 'have'} no captions, so ${noWords === 1 ? 'its' : 'their'} words can’t be checked.`
          : ''}
        {frames.read < frames.total
          ? ` Reading their pictures, ${frames.read} of ${frames.total}.`
          : ''}
        {frames.unread
          ? ` ${frames.unread} ${frames.unread === 1 ? 'picture' : 'pictures'} couldn’t be read, so ${frames.unread === 1 ? 'it isn’t' : 'they aren’t'} checked for freezes or stopping early.`
          : ''}
      </Label>
      {n > 0 && (
        <ul className="ve-check">
          {findings.map((f, i) => (
            <li key={`${f.kind}:${f.clip}:${i}`}>
              <button
                type="button"
                className="ve-check-at"
                onClick={() => check.go(f.t)}
              >
                {timecode(f.t, edit.fps).replace(/\.\d+$/, '')}
              </button>
              <span className="ve-check-text">{f.text}</span>
              {f.fix && check.can && (
                <button
                  type="button"
                  className="btn btn-sm ve-check-fix"
                  onClick={() =>
                    f.fix.kind === 'again'
                      ? check.record(f.fix.clip)
                      : f.fix.kind === 'line'
                        ? check.recordLine(f.fix.clip, f.fix.at)
                        : check.change((e) => fixFinding(e, f.fix))
                  }
                >
                  {(f.fix.kind === 'again' || f.fix.kind === 'line') && (
                    <i className="ve-rec-dot" />
                  )}
                  {f.fix.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
