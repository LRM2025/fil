import { Suspense, createElement, lazy, useEffect, useState } from 'react';

/* Code the Design tab loads when it's first used, not with the tab: tools
   most people rarely open (the pen's points, the motion timeline, Find,
   Copy for Figma, the agent, a React app's or a CMS's own editor…), so a
   page opens and can be edited sooner. Once an editor is up, all of it is
   fetched while the browser is idle (prefetchLater), so first use is
   quick, and a newer build going live can't take its files away later.

   later(load) is one such module: `load()` fetches it (once; again after a
   failure), `now` is the module once it's here, else null. A press that
   must act at once (writing the clipboard, which Safari allows only during
   the click) uses `now`, and waits for `load()` only when it isn't there.
   Pure but for React. */

const all = [];

/** A module loaded on first use, `load` its dynamic import. */
export function later(load) {
  let mod = null;
  let wait = null;
  const it = {
    load() {
      wait ||= load().then(
        (m) => (mod = m),
        (e) => {
          wait = null;
          throw e;
        },
      );
      return wait;
    },
    get now() {
      return mod;
    },
  };
  all.push(it);
  return it;
}

/** The module of `it` while `wanted`: null until it's here, then the
    module (a render later). */
export function useLater(it, wanted = true) {
  const [, landed] = useState(0);
  const got = it.now;
  useEffect(() => {
    if (!wanted || got) return;
    let live = true;
    it.load().then(
      () => live && landed((n) => n + 1),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [it, wanted, got]);
  return got;
}

/** A component of `it`'s module (`pick` names it): drawn at once when the
    module's here, else `fallback` (a component given the same props) until
    it lands. Each keeps the way it began, so the module landing while one
    shows doesn't mount it again. */
export function laterView(it, pick = (m) => m.default, fallback = null) {
  const Lazy = lazy(() => it.load().then((m) => ({ default: pick(m) })));
  return function Later(props) {
    const [here] = useState(() => !!it.now);
    if (here) return createElement(pick(it.now), props);
    return createElement(
      Suspense,
      { fallback: fallback && createElement(fallback, props) },
      createElement(Lazy, props),
    );
  };
}

/** Fetches every module made with later() while the browser is idle;
    resolves once they've all landed or failed. */
export function prefetchLater() {
  return new Promise((done) => {
    const idle = globalThis.requestIdleCallback || ((f) => setTimeout(f, 200));
    idle(() => Promise.allSettled(all.map((it) => it.load())).then(done), {
      timeout: 3000,
    });
  });
}
