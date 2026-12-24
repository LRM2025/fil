import { useEffect, useMemo, useRef, useState } from 'react';
import { libraryChanges, librariesTaken } from './libraries.js';

// How many of the workspace's systems are read at once to show what each
// holds (its colours and components): the rest are read as they're used.
const READ_AT_MOST = 16;

/** The libraries (libraries.js) of the site whose design system is node
    `node`, its file `text`: every other system in the workspace (`list`,
    null while it's read), those this site uses (`using`), and the file of
    each it uses, has taken from or shows (`files`: node → { node, text,
    name, asset } or null once read and gone), with what each has changed
    since it took from it (`changes`: node → libraryChanges). Read while
    `wanted` (the Assets or Insert panel shows), and kept fresh: when the
    window comes back to the front, and every half a minute meanwhile.
    `system` is the Design tab's (WorkspaceCanvas.jsx). A React app reads
    what it took and what's changed its own way (`takenOf(text)`,
    `changesOf(text, file)`, reactLibraries.js). */
export function useLibraries({
  system,
  node,
  text,
  wanted,
  active,
  takenOf = librariesTaken,
  changesOf = libraryChanges,
}) {
  const [list, setList] = useState(null);
  const [using, setUsing] = useState([]);
  const [files, setFiles] = useState(() => new Map());
  const [tick, setTick] = useState(0);
  const can = !!system?.libraries && !!node;
  useEffect(() => {
    if (!can || !wanted || !active) return;
    let on = true;
    system
      .libraries(node)
      .then((r) => {
        if (!on) return;
        setList(r.list);
        setUsing(r.using || []);
      })
      .catch(() => on && setList((l) => l || []));
    return () => {
      on = false;
    };
    // (`system` is made again each render.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, wanted, active, node, tick]);
  const taken = useMemo(() => (text ? takenOf(text) : []), [text, takenOf]);
  const need = useMemo(
    () => [
      ...new Set([
        ...using,
        ...taken,
        ...(wanted && list
          ? list.slice(0, READ_AT_MOST).map((l) => l.node)
          : []),
      ]),
    ],
    [using, taken, wanted, list],
  );
  // Each read once a moment: what's asked again while it's read waits.
  const reading = useRef(new Map());
  useEffect(() => {
    if (!can || !active || !need.length) return;
    let on = true;
    // Each file by its node and version: one read again only once the list
    // says it has a newer version (or it's asked for again).
    const known = (n) => {
      const was = files.get(n);
      const now = list?.find((l) => l.node === n)?.asset?.id;
      return (
        files.has(n) &&
        (!now || was?.asset?.id === now) &&
        reading.current.get(n) === tick
      );
    };
    const todo = need.filter((n) => !known(n));
    if (!todo.length) return;
    for (const n of todo) reading.current.set(n, tick);
    Promise.all(todo.map((n) => system.library(n).catch(() => undefined))).then(
      (got) => {
        if (!on) return;
        setFiles((m) => {
          const next = new Map(m);
          todo.forEach((n, i) => {
            // (A read that failed keeps what was read before.)
            if (got[i] !== undefined) next.set(n, got[i]);
          });
          return next;
        });
      },
    );
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, active, need.join(), list, tick]);
  // Looked at again when the window comes back, and now and then.
  useEffect(() => {
    if (!can || !active || (!wanted && !taken.length && !using.length)) return;
    const again = () => setTick((n) => n + 1);
    const t = setInterval(again, 30000);
    window.addEventListener('focus', again);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', again);
    };
  }, [can, active, wanted, taken.length, using.length]);
  const changes = useMemo(() => {
    const out = new Map();
    if (!text) return out;
    for (const [n, f] of files)
      if (f && (using.includes(n) || taken.includes(n)))
        out.set(n, changesOf(text, f));
    return out;
  }, [text, files, using, taken, changesOf]);
  return {
    list,
    using,
    setUsing,
    files,
    changes,
    taken,
    refresh: () => setTick((n) => n + 1),
  };
}
