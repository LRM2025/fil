import { useEffect, useMemo, useRef, useState } from 'react';
import { useDraft } from '../livePage.jsx';
import { readTrailer, withoutTrailer } from '../agentReply.js';
import { withFit, FIT_MIN, FIT_MAX } from './frameFit.js';
import { changedBoxes, draftDoc, withTree } from './liveDiff.js';

/* The page while the Design agent edits it, in place of its frame: the
   page as its live draft has it (the file with each finished edit
   applied), at the frame's own width and as tall as the page, its
   viewport the breakpoint's (frameFit.js), as the editor's frame shows it.
   Each new version loads in a frame of its own under the one shown and
   fades in over it once it's at rest, so what didn't change doesn't move;
   what did lights up for a moment (liveDiff.js). It starts from `base`,
   the page as it was sent, so the first edit shows as a change too. The
   part the request is about (`scope`, its box in the page) shimmers until
   the first edit is in. A reply writing the page whole again shows once
   it's written. */

// How long a new version takes to fade in over the last.
const FADE = 420;
const SIGN_AT = 'live';

export default function LiveEdit({
  jobId,
  base = null,
  livify,
  left,
  top,
  width,
  height,
  vh,
  fit = true,
  z,
  scope = null,
}) {
  const text = useDraft(jobId);
  const page = useMemo(
    () => draftDoc(text, { readTrailer, withoutTrailer }),
    [text],
  );
  // A reply writing the page whole: nothing to show until it's done.
  const whole = !!text && !page;
  const [layers, setLayers] = useState([]);
  const [hits, setHits] = useState({ n: 0, boxes: [] });
  const frames = useRef(new Map());
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const seq = useRef(0);
  const shownText = useRef(null);
  const pending = useRef(null);
  // Each version, once: the page as sent, then each draft that differs.
  const want = page ?? base;
  useEffect(() => {
    if (want == null || want === shownText.current || want === pending.current)
      return;
    pending.current = want;
    let on = true;
    (async () => {
      const html = await livify(want).catch(() => null);
      if (!on || html == null) return;
      const id = ++seq.current;
      const token = `fil-${SIGN_AT}-${id}-${Math.random().toString(36).slice(2, 8)}`;
      const doc = withTree(
        withFit(html, {
          token,
          vh,
          settle: true,
          allInView: true,
          min: FIT_MIN,
          max: FIT_MAX,
          fit,
        }),
        { token },
      );
      // A newer version takes the place of one still loading.
      setLayers((ls) => [
        ...ls.filter((l) => l.state !== 'loading'),
        {
          id,
          token,
          text: want,
          doc,
          h: 0,
          tree: null,
          sy: 0,
          state: 'loading',
        },
      ]);
    })();
    return () => {
      on = false;
      if (pending.current === want) pending.current = null;
    };
    // (Its frame's settings are the run's, from when it began.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);
  // What each frame says: its height (frameFit), and its tree once at rest.
  useEffect(() => {
    const heard = (e) => {
      const m = e.data;
      if (
        !m ||
        typeof m.fil !== 'string' ||
        !m.fil.startsWith(`fil-${SIGN_AT}-`)
      )
        return;
      if (e.source !== frames.current.get(m.fil)?.contentWindow) return;
      if (m.type === 'fit' && m.h > 0)
        setLayers((ls) =>
          ls.map((l) =>
            l.token === m.fil && l.h !== m.h ? { ...l, h: m.h } : l,
          ),
        );
      else if (m.type === 'lvtree')
        setLayers((ls) =>
          ls.map((l) =>
            l.token === m.fil && !l.tree
              ? { ...l, tree: m.tree, sy: m.sy || 0 }
              : l,
          ),
        );
    };
    addEventListener('message', heard);
    return () => removeEventListener('message', heard);
  }, []);
  // A version at rest fades in over the one shown, and what changed lights
  // up; then the one under it goes.
  const ready = layers.find((l) => l.state === 'loading' && l.tree);
  useEffect(() => {
    if (!ready) return;
    const shown = [...layers]
      .reverse()
      .find((l) => l.state !== 'loading' && l !== ready);
    const boxes = shown?.tree ? changedBoxes(shown.tree, ready.tree) : [];
    // In a frame of a set height, scrolled to the first change.
    let sy = 0;
    if (!fit && boxes.length) {
      sy = Math.max(0, boxes[0][1] - 48);
      frames.current
        .get(ready.token)
        ?.contentWindow?.postMessage(
          { fil: ready.token, type: 'lvscroll', y: sy },
          '*',
        );
    }
    shownText.current = ready.text;
    setLayers((ls) =>
      ls.map((l) => (l === ready ? { ...l, state: 'in', sy } : l)),
    );
    // (A version that looks the same, as the page sent written out again
    // may, lights nothing up.)
    if (shown && boxes.length) setHits((h) => ({ n: h.n + 1, boxes, sy }));
    const id = ready.id;
    timers.current.push(
      setTimeout(
        () =>
          setLayers((ls) =>
            ls
              .filter((l) => l.id >= id || l.state === 'loading')
              .map((l) => (l.id === id ? { ...l, state: 'shown' } : l)),
          ),
        FADE + 40,
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready?.token]);
  const top0 = [...layers].reverse().find((l) => l.state !== 'loading');
  const tall = fit
    ? Math.max(
        ...layers.filter((l) => l.state !== 'loading').map((l) => l.h || 0),
        0,
      ) || height
    : height;
  const edited = hits.n > 0;
  return (
    <div
      className={'dz-frame dz-vframe dz-live is-edit' + (top0 ? ' is-on' : '')}
      style={{ left, top, width: width * z, height: tall * z }}
      aria-hidden="true"
    >
      {layers.map((l) => (
        <iframe
          key={l.token}
          ref={(el) =>
            el
              ? frames.current.set(l.token, el)
              : frames.current.delete(l.token)
          }
          title="The page as the agent edits it"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          tabIndex={-1}
          srcDoc={l.doc}
          className={'dz-lv-layer is-' + l.state}
          style={{
            width,
            height: fit ? l.h || height : height,
            transform: `scale(${z})`,
          }}
        />
      ))}
      {/* The part it's about, until the first edit is in. */}
      {scope && !edited && scope[2] > 0 && scope[3] > 0 && (
        <span
          className="dz-lv-scope"
          style={{
            left: scope[0] * z,
            top: scope[1] * z,
            width: scope[2] * z,
            height: scope[3] * z,
          }}
        />
      )}
      {hits.boxes.map((b, i) => (
        <span
          key={hits.n + ':' + i}
          className="dz-lv-hit"
          style={{
            left: b[0] * z,
            top: (b[1] - (hits.sy || 0)) * z,
            width: b[2] * z,
            height: b[3] * z,
            animationDelay: `${Math.min(i, 8) * 40}ms`,
          }}
        />
      ))}
      {whole && (
        <span className="dz-lv-note">
          Writing the whole page again · it shows when it’s done
        </span>
      )}
    </div>
  );
}
