import { useEffect, useRef } from 'react';
import * as C from './captions.js';
import {
  checkable,
  knownOf,
  lostWords,
  readFrom,
  toCheck,
  toMeasure,
} from './lostWords.js';

// Quiet between files, how long to hold off while the edit plays, and
// how often to look again while a take's own sound is still being measured.
const BETWEEN = 400,
  WHILE_PLAYING = 3000,
  MEASURING = 1500;

/** While the edit's open, each clean sound of `edit` not checked yet against
    its recording (lostWords.js), one at a time and never while it plays,
    its result going to `land(file, { back, gain })`. A take with captions
    is checked by its words; one with none by its own sound, as the store
    measured where it speaks (asked for here when it hasn't yet), so an edit
    with captions off is checked all the same. A file that can't be read
    isn't tried again this time. A check on its way finishes whatever else
    changes meanwhile. */
export function useLostWords(edit, store, can, playing, land) {
  const tried = useRef(new Set());
  const busy = useRef(false);
  const closed = useRef(false);
  const now = useRef(null);
  now.current = { edit, playing, land };
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  // (Measured or not yet: the store's, asked without starting anything.)
  const quiet = (id) => store.quietIf?.(id);
  const key = can
    ? [
        ...toCheck(edit, C.trackFor(edit), quiet).map(
          (f) => f.asset + f.clean + (f.line != null ? '~' : ''),
        ),
        ...toMeasure(edit, C.trackFor(edit), quiet).map((id) => id + '?'),
      ].join(',')
    : '';
  useEffect(() => {
    if (!key) return;
    let gone = false,
      timer = 0;
    const next = async () => {
      if (gone) return;
      if (busy.current || now.current.playing()) {
        timer = setTimeout(next, busy.current ? BETWEEN : WHILE_PLAYING);
        return;
      }
      const track = C.trackFor(now.current.edit);
      const sig = (f) => f.asset + f.clean + (f.line != null ? '~' : '');
      const file = toCheck(now.current.edit, track, quiet).find(
        (f) => !tried.current.has(sig(f)),
      );
      if (!file) {
        // Takes with no captions, their own sound not measured yet: asked
        // for (as their waveforms are), and looked at again once it is.
        const waits = toMeasure(now.current.edit, track, quiet);
        waits.forEach((id) => store.quietNow?.(id));
        if (waits.length) timer = setTimeout(next, MEASURING);
        return;
      }
      tried.current.add(sig(file));
      busy.current = true;
      try {
        const got = await lostWords(
          readFrom(store),
          file.asset,
          file.clean,
          file.words,
          file.line != null ? { line: file.line } : undefined,
        );
        if (!closed.current) now.current.land(file, got);
      } catch {
        /* Left unchecked: nothing's put back, as before. */
      } finally {
        busy.current = false;
      }
      if (!gone) timer = setTimeout(next, BETWEEN);
    };
    timer = setTimeout(next, BETWEEN);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [key, store]);
}

/** On the canvas, each recording's clean sound not checked yet against its
    recording, as useLostWords does an edit's: by words read from the recording,
    one at a time, never while something plays (`hold()`), its result going to
    `land(item, { back, gain })`. A recording no edit's captions have read isn't
    checked: nothing would prove anyone was speaking. Nor is one too large to
    fetch unasked (lostWords.js checkable): it's checked once it's in an edit,
    or when an edit has already found what it lost. */
export function useLostNodes(
  list,
  { timeline, track, url, asset, hold, land },
) {
  const tried = useRef(new Set());
  const busy = useRef(false);
  const closed = useRef(false);
  const store = useRef(null);
  const now = useRef(null);
  now.current = { list, timeline, track, url, asset, hold, land };
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      store.current?.then((s) => s.dispose());
      store.current = null;
    };
  }, []);
  const key = list.map((x) => x.id + x.clean + x.sig).join(',');
  useEffect(() => {
    if (!key) return;
    let gone = false,
      timer = 0;
    const next = async () => {
      if (gone) return;
      const on = now.current;
      if (busy.current || on.hold()) {
        timer = setTimeout(next, busy.current ? BETWEEN : WHILE_PLAYING);
        return;
      }
      const item = on.list.find(
        (x) => !tried.current.has(x.id + x.clean + x.sig),
      );
      if (!item) return;
      tried.current.add(item.id + item.clean + item.sig);
      busy.current = true;
      try {
        const known = await knownOf(item, on.timeline, on.track);
        let got = known?.got;
        if (known?.words && checkable(item, on.asset)) {
          store.current ||= import('./media.js').then(
            ({ MediaStore }) =>
              new MediaStore({
                url: (id) => now.current.url(id),
                asset: (id) => now.current.asset(id),
              }),
          );
          got = await lostWords(
            readFrom(await store.current),
            item.raw,
            item.clean,
            known.words,
          );
        }
        if (got && !closed.current) now.current.land(item, got);
      } catch {
        /* Left unchecked: nothing's put back, as before. */
      } finally {
        busy.current = false;
      }
      if (!gone) timer = setTimeout(next, BETWEEN);
    };
    timer = setTimeout(next, BETWEEN);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [key]);
}
