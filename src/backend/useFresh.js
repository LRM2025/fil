import * as React from 'react';

/* useCallback, without keeping old renders, which stop a page left open for
   hours (V8 out of memory).

   A function a component makes holds its render's whole scope: every
   variable any of its functions use, that render's state and props among
   them. useCallback keeps the function made in the render where its deps
   last changed, so it keeps that render's scope, and that scope holds the
   other callbacks as they were then, made in still older renders, whose
   scopes hold theirs… With two callbacks whose deps change at different
   times (the canvas's `outputOf` with its runs, `withAttached` with its
   wires), each render keeps the one before it, and a canvas left open keeps
   every render it ever made, each with its own copy of the canvas's and
   library's lists.

   useFresh(fn, deps) is the same function until `deps` change, as
   useCallback(fn, deps) is, but what it gives calls the newest render's
   `fn` and holds nothing of any render. useFreshCalls(make, deps) does it for an
   object of functions and values (a context's calls), as useMemo(make,
   deps) would give it: `make` runs every render (it only makes the
   object), the object stays the same until `deps` change, and its
   functions call the newest render's. */

/** useFresh and useFreshCalls on given hooks ({ useRef, useMemo }), for tests. */
export function freshHooks({ useRef, useMemo }) {
  function useFresh(fn, deps) {
    const latest = useRef(fn);
    latest.current = fn;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => calling(latest), deps);
  }
  function useFreshCalls(make, deps) {
    const now = make();
    const latest = useRef(now);
    latest.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => callsOf(now, latest), deps);
  }
  return { useFresh, useFreshCalls };
}

// Made here, outside any component, so they hold only the box.
const calling = (latest) =>
  function call(...args) {
    return latest.current.apply(this, args);
  };
const reaching = (latest, k) =>
  function call(...args) {
    const f = latest.current?.[k];
    return typeof f === 'function' ? f.apply(this, args) : undefined;
  };
// `now`'s values as they are (objects inside it too, the same objects),
// its own functions calling the newest render's under the same name.
function callsOf(now, latest) {
  if (typeof now === 'function') return calling(latest);
  if (!now || typeof now !== 'object' || Array.isArray(now)) return now;
  const out = {};
  for (const [k, v] of Object.entries(now))
    out[k] = typeof v === 'function' ? reaching(latest, k) : v;
  return out;
}

export const { useFresh, useFreshCalls } = freshHooks(React);
