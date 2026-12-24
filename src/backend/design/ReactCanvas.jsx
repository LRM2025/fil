import {
  Fragment,
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BREAKPOINTS } from './cssValues.js';
import {
  layoutSite,
  rowView,
  revealView,
  fitView,
  labelText,
  labelLevels,
} from './stageLayout.js';
import { withFit, fitGuard, FIT_MAX, FIT_MIN } from './frameFit.js';

/* A React app on the Design tab's canvas, as a site's pages are
   (SiteStage.jsx): each of its pages a row of its breakpoints (Desktop,
   Tablet, Phone), each the app running on that page's route, as tall as
   the page is there. Anything in any of them is selected and changed; the
   frame it's in is the one edited (`active`), and the editor's changes
   reach every frame as they're made (ReactEditor's tell). Each frame says
   where its outlines are, and they're drawn here, over the frames, so
   they're as sharp at any zoom; the wheel, a pinch and the space bar move
   the canvas, in a frame as between them. Only the frames near the view
   run (and the one edited); the others keep their place, at the height
   they were. */

/** How far past the view a frame runs, in screens. */
const NEAR = 0.5;
/** How long a frame out of view keeps running. */
const LINGER = 30000;
const ZOOMS = [
  0.02, 0.05, 0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.5, 2, 3, 4,
];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A frame's id: its page's route and its breakpoint ('/about|tablet'). */
export const frameId = (key, bp) => key + '|' + bp;
export const routeOfFrame = (id) =>
  String(id || '').slice(0, Math.max(0, String(id || '').lastIndexOf('|')));

/** `doc` (the app) opening on its route `key` (/about). */
export const onRoute = (doc, key) => {
  const tag = `<script>location.hash=${JSON.stringify('#' + key).replace(/</g, '\\u003c')}</script>`;
  return /<head\b[^>]*>/i.test(doc)
    ? doc.replace(/<head\b[^>]*>/i, (m) => m + tag)
    : tag + doc;
};
// A box a frame says it has ([left, top, width, height], and 1 for the
// one selected), checked.
const box = (b) =>
  Array.isArray(b) && b.length >= 4 && b.slice(0, 4).every(Number.isFinite)
    ? b.slice(0, 5).map((n) => clamp(Number(n) || 0, -1e5, 1e5))
    : null;

const ReactCanvas = forwardRef(function ReactCanvas(
  {
    doc,
    // The app's pages: [{ key: '/about', name: 'About' }].
    rows,
    active,
    // The frames' windows (the editor tells them, and hears them):
    // { byWin: window → id, shown: id → its newest window }.
    reg,
    // The selection's name, over it.
    selName = '',
    // Shows the selection when its frame next says where it is ({ seq,
    // src, idx }), and the page asked for ({ seq, key }).
    reveal = null,
    goTo = null,
    onActive,
    onEmpty,
    onZoom,
    // The selection's bar: bar(its box on the canvas, the canvas's size).
    bar,
    keys = true,
    // Where the view was ({ current }), kept while the canvas is put away
    // (in Code mode), to open there again.
    keep = null,
    // Notes on elements (a review's): [{ id, n, frame, src, idx }], each a
    // numbered pin at its element's top right, and what a click on one does.
    marks = null,
    onMark,
    // Something dragged onto the frames: where it would go ({ frame, line,
    // host }) or what it would take the place of ({ frame, swap }), drawn
    // over them; and `cover`, the frames covered meanwhile, so the drag
    // stays the studio's.
    drop = null,
    cover = false,
  },
  ref,
) {
  const stage = useRef(null);
  const [size, setSize] = useState(null);
  const [cam, setCamNow] = useState(() => keep?.current || null);
  const camRef = useRef(cam);
  const setCam = (c) => {
    camRef.current = c;
    if (keep) keep.current = c;
    setCamNow(c);
  };
  const [heights, setHeights] = useState(() => new Map());
  const [bgs, setBgs] = useState(() => new Map());
  // Each frame's outlines: { hov, sel: [box…], drop, src, idx }.
  const [boxes, setBoxes] = useState(() => new Map());
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  // Where each frame's notes' elements are: frame → { note → box }.
  const [pinBoxes, setPinBoxes] = useState(() => new Map());
  const marksRef = useRef(null);
  marksRef.current = marks;
  // A frame's own notes, for it to say where their elements are.
  const pinsOf = (id) =>
    (marksRef.current || [])
      .filter((m) => m.frame === id)
      .map((m) => ({ id: m.id, src: m.src, idx: m.idx }));
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () =>
      setSize((s) =>
        s && s[0] === el.clientWidth && s[1] === el.clientHeight
          ? s
          : [el.clientWidth, el.clientHeight],
      );
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const world = useMemo(
    () =>
      layoutSite({
        rows: rows.map((r) => ({
          key: r.key,
          frames: BREAKPOINTS.map((b) => ({
            bp: b.id,
            w: b.w,
            vh: b.h,
            h: heights.get(frameId(r.key, b.id)) ?? b.h,
          })),
        })),
      }),
    [rows, heights],
  );
  const worldRef = useRef(world);
  worldRef.current = world;
  const frameOf = (id) =>
    worldRef.current.frames.find((f) => frameId(f.key, f.bp) === id) || null;
  const nameOf = (key) => rows.find((r) => r.key === key)?.name || key;

  // A page it was taken to below the first stays in view while the pages
  // above it load and grow, till the canvas is moved.
  const pinned = useRef(null);
  const showRow = (row) => {
    pinned.current = row !== worldRef.current.rows[0] ? row.key : null;
    setCam(rowView(size, row));
  };
  useEffect(() => {
    const row =
      pinned.current &&
      size &&
      world.rows.find((r) => r.key === pinned.current);
    if (row) setCam(rowView(size, row));
    // (As the frames' heights come in.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const moved = () => (pinned.current = null);
    el.addEventListener('wheel', moved, { capture: true, passive: true });
    el.addEventListener('pointerdown', moved, true);
    return () => {
      el.removeEventListener('wheel', moved, { capture: true });
      el.removeEventListener('pointerdown', moved, true);
    };
  }, []);

  // It opens on the page of the frame edited, as wide as there's room for.
  useEffect(() => {
    if (cam || !size || !world.rows.length) return;
    const key = routeOfFrame(active);
    showRow(world.rows.find((r) => r.key === key) || world.rows[0]);
    // (Once.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, world, active]);
  useEffect(() => {
    // (Each ask once, though the canvas opens again.)
    if (!goTo || !size || (keep && keep.asked === goTo.seq)) return;
    const row = worldRef.current.rows.find((r) => r.key === goTo.key);
    if (!row) return;
    if (keep) keep.asked = goTo.seq;
    showRow(row);
    // A new ask, once there's room.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo?.seq, size]);
  useEffect(() => {
    if (cam) onZoom?.(cam.z);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam?.z]);

  /* ---------- moving the canvas ---------- */
  const zoomAt = (z, sx, sy) => {
    const c = camRef.current;
    if (!c) return;
    const nz = clamp(z, ZOOMS[0], ZOOMS.at(-1));
    setCam({
      z: nz,
      x: sx - ((sx - c.x) * nz) / c.z,
      y: sy - ((sy - c.y) * nz) / c.z,
    });
  };
  /** The wheel at (sx, sy) on the canvas: it pans, or with ⌘ (or a
      pinch) zooms there. */
  const wheel = (sx, sy, dx, dy, zoom) => {
    const c = camRef.current;
    if (!c) return;
    // (A mouse wheel's notch is a big step: at most a quarter more or less
    // each, so the zoom never jumps.)
    if (zoom)
      return zoomAt(c.z * Math.exp(clamp(-dy * 0.01, -0.22, 0.22)), sx, sy);
    setCam({ ...c, x: c.x - dx, y: c.y - dy });
  };
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const on = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 800 : 1;
      wheel(
        e.clientX - r.left,
        e.clientY - r.top,
        e.deltaX * k,
        e.deltaY * k,
        e.ctrlKey || e.metaKey,
      );
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
    // (wheel reads refs.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // What the frames say: where their outlines are, their wheel, the space
  // bar held in them.
  useEffect(() => {
    const heard = (e) => {
      const id = reg.byWin.get(e.source);
      const d = e.data;
      if (!id || !d?.filDesign) return;
      if (d.filDesign === 'boxes') {
        const hov = box(d.hov);
        const sel = (Array.isArray(d.sel) ? d.sel : [])
          .slice(0, 80)
          .map(box)
          .filter(Boolean);
        const drop = box(d.drop);
        const at = {
          hov,
          sel,
          drop,
          src: typeof d.src === 'string' ? d.src.slice(0, 300) : null,
          idx: Number(d.idx) || 0,
        };
        setBoxes((m) => {
          const next = new Map(m);
          if (!hov && !sel.length && !drop) next.delete(id);
          else next.set(id, at);
          return next;
        });
      } else if (d.filDesign === 'wheel') {
        const f = frameOf(id),
          c = camRef.current;
        if (!f || !c) return;
        const x = clamp(Number(d.x) || 0, 0, 1e5),
          y = clamp(Number(d.y) || 0, 0, 1e5);
        wheel(
          c.x + (f.x + x) * c.z,
          c.y + (f.y + y) * c.z,
          clamp(Number(d.dx) || 0, -2000, 2000),
          clamp(Number(d.dy) || 0, -2000, 2000),
          d.zoom === true,
        );
      } else if (d.filDesign === 'space') setSpace(d.on === true);
      else if (d.filDesign === 'pinsAt' && d.at && typeof d.at === 'object') {
        const at = {};
        for (const [k, b] of Object.entries(d.at).slice(0, 300))
          at[String(k).slice(0, 60)] = box(b);
        setPinBoxes((m) => new Map(m).set(id, at));
      }
      // A new run: its notes again.
      else if (d.filDesign === 'ran' && marksRef.current)
        e.source?.postMessage({ filDesign: 'pins', list: pinsOf(id) }, '*');
    };
    addEventListener('message', heard);
    return () => removeEventListener('message', heard);
    // (frameOf and wheel read refs.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reg]);
  // Each frame told its notes, as they come and go.
  const pinKey = (marks || [])
    .map((m) => `${m.id}@${m.frame}:${m.src}#${m.idx}`)
    .join();
  useEffect(() => {
    for (const [id, win] of reg.shown)
      win.postMessage({ filDesign: 'pins', list: pinsOf(id) }, '*');
    // (pinsOf reads a ref.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey, reg]);
  // The space bar held in the studio: not while typing, nor on a control
  // that the space bar presses.
  useEffect(() => {
    if (!keys) return setSpace(false);
    const skip = (t) =>
      t?.closest?.(
        'input, textarea, select, button, a, [contenteditable], [role="button"], [role="tab"], [role="option"], [role="treeitem"], [role="menuitem"]',
      );
    const down = (e) => {
      if (e.key !== ' ' || e.metaKey || e.ctrlKey || skip(e.target)) return;
      e.preventDefault();
      setSpace(true);
    };
    const up = (e) => e.key === ' ' && setSpace(false);
    const off = () => setSpace(false);
    document.addEventListener('keydown', down);
    document.addEventListener('keyup', up);
    addEventListener('blur', off);
    return () => {
      document.removeEventListener('keydown', down);
      document.removeEventListener('keyup', up);
      removeEventListener('blur', off);
    };
  }, [keys]);
  /** A drag on the canvas between the frames (or anywhere, with the space
      bar held) pans it; a click there selects nothing. */
  const down = (e) => {
    if (
      (e.button !== 0 && e.button !== 1) ||
      e.target.closest?.(
        '.dz-pv-label, .dz-fbar, .dz-fbpop, .dz-dead, .dz-draft, .dz-cdraft, .dz-cpop, button, a, input, textarea',
      )
    )
      return;
    const c0 = camRef.current;
    if (!c0) return;
    stage.current?.focus({ preventScroll: true });
    const el = e.currentTarget,
      x0 = e.clientX,
      y0 = e.clientY,
      held = space;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* moves still pan while over the canvas */
    }
    let moved = false;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
      if (!moved) setPanning(true);
      moved = true;
      setCam({ ...c0, x: c0.x + ev.clientX - x0, y: c0.y + ev.clientY - y0 });
    };
    const up = (ev) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setPanning(false);
      if (!moved && !held && ev.type === 'pointerup' && e.button === 0)
        onEmpty?.();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  // The selection's box on the canvas, in its frame.
  const mainOf = (id) => {
    const at = boxes.get(id);
    const b = at?.sel.find((x) => x[4]);
    const f = b && frameOf(id);
    return f ? { f, b, at } : null;
  };
  // The selection asked for (in Layers) shown, once its frame says where.
  const revealed = useRef(0);
  useEffect(() => {
    if (
      !reveal?.seq ||
      revealed.current === reveal.seq ||
      !size ||
      !camRef.current
    )
      return;
    const m = mainOf(active);
    if (!m || m.at.src !== reveal.src || m.at.idx !== (reveal.idx || 0)) return;
    revealed.current = reveal.seq;
    setCam(
      revealView(camRef.current, size, [
        m.f.x + m.b[0],
        m.f.y + m.b[1],
        m.b[2],
        m.b[3],
      ]),
    );
    // (mainOf reads the boxes.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal?.seq, boxes, active, size]);

  // What the editor's keys and menus ask of the canvas.
  useImperativeHandle(ref, () => ({
    /** 'in', 'out', 'fit' (every page), 'page' (the one edited), 'sel'
        (the selection), or a zoom (1 is 100%). */
    zoom(k) {
      const c = camRef.current;
      if (!c || !size) return;
      const [cx, cy] = [size[0] / 2, size[1] / 2];
      if (k === 'in')
        return zoomAt(ZOOMS.find((z) => z > c.z * 1.01) ?? c.z, cx, cy);
      if (k === 'out')
        return zoomAt(
          [...ZOOMS].reverse().find((z) => z < c.z * 0.99) ?? c.z,
          cx,
          cy,
        );
      if (k === 'fit') return setCam(fitView(size, worldRef.current.box));
      if (k === 'page') {
        const row = worldRef.current.rows.find(
          (r) => r.key === routeOfFrame(active),
        );
        return row && setCam(rowView(size, row));
      }
      if (k === 'sel') {
        const m = mainOf(active);
        if (!m) return;
        const x0 = m.f.x + m.b[0],
          y0 = m.f.y + m.b[1];
        return setCam(
          fitView(size, [x0, y0, x0 + m.b[2], y0 + m.b[3]], {
            pad: 80,
            max: 2,
          }),
        );
      }
      if (Number.isFinite(k)) zoomAt(k, cx, cy);
    },
    /** The frame at a point of the screen, and the point in it: { id, x,
        y }, or null between them. */
    at(clientX, clientY) {
      const c = camRef.current,
        el = stage.current;
      if (!c || !el) return null;
      const r = el.getBoundingClientRect();
      const wx = (clientX - r.left - c.x) / c.z,
        wy = (clientY - r.top - c.y) / c.z;
      const f = worldRef.current.frames.find(
        (x) => wx >= x.x && wx < x.x + x.w && wy >= x.y && wy < x.y + x.h,
      );
      return f ? { id: frameId(f.key, f.bp), x: wx - f.x, y: wy - f.y } : null;
    },
  }));

  /* ---------- the frames ---------- */
  // Those that run: near the view, the page edited (each breakpoint),
  // those out of it a while, and those not yet measured, two at a time.
  const seen = useRef(new Map());
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 2000);
    return () => clearInterval(t);
  }, []);
  const drawn = useMemo(() => {
    const out = new Set();
    if (!cam || !size || !doc) return out;
    const now = Date.now();
    const vx0 = (-cam.x - size[0] * NEAR) / cam.z,
      vy0 = (-cam.y - size[1] * NEAR) / cam.z,
      vx1 = (size[0] * (1 + NEAR) - cam.x) / cam.z,
      vy1 = (size[1] * (1 + NEAR) - cam.y) / cam.z;
    let measuring = 0;
    for (const f of world.frames) {
      const id = frameId(f.key, f.bp);
      const near = f.x < vx1 && f.x + f.w > vx0 && f.y < vy1 && f.y + f.h > vy0;
      if (near || f.key === routeOfFrame(active)) seen.current.set(id, now);
      if (now - (seen.current.get(id) || 0) < LINGER) out.add(id);
      else if (!heights.has(id) && measuring < 2) {
        measuring++;
        out.add(id);
      }
    }
    return out;
    // `tick` lets go of those out of view a while.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, size, world, heights, active, doc, tick]);
  // A frame let go says nothing more: its outlines go.
  useEffect(() => {
    setPinBoxes((m) => {
      const gone = [...m.keys()].filter((id) => !drawn.has(id));
      if (!gone.length) return m;
      const next = new Map(m);
      for (const id of gone) next.delete(id);
      return next;
    });
    setBoxes((m) => {
      const gone = [...m.keys()].filter((id) => !drawn.has(id));
      if (!gone.length) return m;
      const next = new Map(m);
      for (const id of gone) next.delete(id);
      return next;
    });
  }, [drawn]);
  const onFit = useCallback(
    (id, h) => setHeights((m) => (m.get(id) === h ? m : new Map(m).set(id, h))),
    [],
  );
  const onBg = useCallback(
    (id, c) => setBgs((m) => (m.get(id) === c ? m : new Map(m).set(id, c))),
    [],
  );

  /* ---------- drawn over them ---------- */
  const z = cam?.z || 1;
  const S = (f, b) => ({
    left: cam.x + (f.x + b[0]) * z,
    top: cam.y + (f.y + b[1]) * z,
    width: b[2] * z,
    height: b[3] * z,
  });
  const levels = cam ? labelLevels(world.frames, nameOf, z) : {};
  // A frame's name needs room above it, clear of the frame above.
  const roomy = new Set();
  const last = {};
  for (const f of world.frames) {
    const up = last[f.bp];
    if (!up || (f.y - (up.y + up.h)) * z >= 24) roomy.add(frameId(f.key, f.bp));
    last[f.bp] = f;
  }
  const main = cam && mainOf(active);
  const mainBox = main && S(main.f, main.b);
  const clipped =
    mainBox && size
      ? (() => {
          const x1 = Math.max(mainBox.left, 0),
            y1 = Math.max(mainBox.top, 0),
            x2 = Math.min(mainBox.left + mainBox.width, size[0]),
            y2 = Math.min(mainBox.top + mainBox.height, size[1]);
          return x2 > x1 && y2 > y1
            ? { left: x1, top: y1, width: x2 - x1, height: y2 - y1 }
            : null;
        })()
      : null;

  return (
    <div
      ref={stage}
      className={'dz-stage dz-rx-stage' + (space ? ' is-space' : '')}
      tabIndex={-1}
      style={{ '--z': z }}
      onPointerDown={down}
      // (Over a frame, the frame says where; anywhere else is off them.)
      onScroll={(e) => {
        const el = e.currentTarget;
        if (el.scrollTop || el.scrollLeft) el.scrollTo(0, 0);
      }}
    >
      {!cam && <span className="spin dz-spin" aria-label="Opening the app" />}
      {cam && (
        <>
          <div
            className="dz-world"
            style={{
              transform: `translate(${cam.x}px, ${cam.y}px) scale(${z})`,
            }}
          >
            {world.frames.map((f) => {
              const id = frameId(f.key, f.bp);
              return (
                <div
                  key={id}
                  className="dz-pv dz-rx-pv"
                  style={{
                    left: f.x,
                    top: f.y,
                    width: f.w,
                    height: f.h,
                    background: bgs.get(id) || undefined,
                  }}
                >
                  {drawn.has(id) && (
                    <AppFrame
                      id={id}
                      name={`${nameOf(f.key)}, ${BREAKPOINTS.find((b) => b.id === f.bp)?.label}`}
                      doc={doc}
                      route={f.key}
                      w={f.w}
                      h={f.h}
                      vh={f.vh}
                      reg={reg}
                      onFit={onFit}
                      onBg={onBg}
                    />
                  )}
                </div>
              );
            })}
          </div>
          {world.frames.map((f) => {
            const id = frameId(f.key, f.bp);
            const t =
              roomy.has(id) &&
              labelText(nameOf(f.key), f.bp, f.w, levels[f.bp]);
            if (!t) return null;
            return (
              <div
                key={'l' + id}
                className={
                  'dz-frame-label dz-pv-label is-pick' +
                  (id === active ? ' is-live' : '')
                }
                style={{
                  left: cam.x + f.x * z,
                  top: cam.y + f.y * z - 22,
                  maxWidth: Math.max(0, f.w * z),
                }}
                onClick={() => onActive?.(id)}
              >
                {t[0] && <b>{t[0]}</b>}
                {t[1] && <span>{t[0] ? ` · ${t[1]}` : t[1]}</span>}
              </div>
            );
          })}
          <div className="dz-over" aria-hidden="true">
            {[...boxes].map(([id, b]) => {
              const f = frameOf(id);
              if (!f) return null;
              return (
                <Fragment key={id}>
                  {/* (Not while something's dragged on: the frames are covered, so
                      what was under the pointer before stays outlined.) */}
                  {b.hov && !drop && !cover && (
                    <span className="dz-hover" style={S(f, b.hov)} />
                  )}
                  {b.sel.map((x, i) => (
                    <span
                      key={i}
                      className={'dz-sel' + (x[4] ? ' dz-main' : ' dz-also')}
                      style={S(f, x)}
                    />
                  ))}
                  {/* Where the selection dragged goes. */}
                  {b.drop && (
                    <span
                      className="dz-line"
                      style={{
                        ...S(f, b.drop),
                        width: Math.max(2, b.drop[2] * z),
                        height: Math.max(2, b.drop[3] * z),
                      }}
                    />
                  )}
                </Fragment>
              );
            })}
            {/* Where what's dragged onto the frames would go, or the picture
                it would take the place of. */}
            {drop &&
              frameOf(drop.frame) &&
              (drop.swap ? (
                <span
                  className="dz-host dz-swap"
                  style={S(frameOf(drop.frame), drop.swap)}
                />
              ) : (
                <>
                  {drop.host && (
                    <span
                      className="dz-host"
                      style={S(frameOf(drop.frame), drop.host)}
                    />
                  )}
                  <span
                    className="dz-line"
                    style={{
                      ...S(frameOf(drop.frame), drop.line),
                      width: Math.max(2, drop.line[2] * z),
                      height: Math.max(2, drop.line[3] * z),
                    }}
                  />
                </>
              ))}
            {mainBox && selName && !drop && (
              <span
                className="dz-name"
                style={{ left: mainBox.left, top: mainBox.top - 20 }}
              >
                {selName}
              </span>
            )}
            {mainBox && (
              <span
                className="dz-size"
                style={{
                  left: mainBox.left + mainBox.width / 2,
                  top: mainBox.top + mainBox.height + 6,
                }}
              >
                {Math.round(main.b[2])} × {Math.round(main.b[3])}
              </span>
            )}
          </div>
          {marks?.length > 0 && (
            <div className="dz-together">
              {marks.map((m) => {
                const f = frameOf(m.frame);
                const b = pinBoxes.get(m.frame)?.[m.id];
                if (!f || !b) return null;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className="dz-rev-pin"
                    aria-label={`Note ${m.n}`}
                    data-tip={`Note ${m.n}`}
                    style={{
                      left: cam.x + (f.x + b[0] + b[2]) * cam.z,
                      top: cam.y + (f.y + b[1]) * cam.z,
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onMark?.(m)}
                  >
                    {m.n}
                  </button>
                );
              })}
            </div>
          )}
          {/* (Put away while the selection is dragged.) */}
          {!main?.at.drop && !drop && bar?.(clipped, size)}
        </>
      )}
      {/* Panning: the frames under it keep still. */}
      {(space || panning) && (
        <div
          className="dz-rx-cover"
          style={{ cursor: panning ? 'grabbing' : 'grab' }}
        />
      )}
      {cover && !space && !panning && <div className="dz-rx-cover is-drop" />}
    </div>
  );
});
export default ReactCanvas;

let nextN = 0;
/** The app on one page at one breakpoint, in a sandboxed frame as tall as
    the page is there (frameFit.js). A new document runs in a second frame
    behind the first and takes its place once the app has run in it, so
    nothing blinks. The editor knows each frame by its window (`reg`). */
const AppFrame = memo(function AppFrame({
  id,
  name,
  doc,
  route,
  w,
  h,
  vh,
  reg,
  onFit,
  onBg,
}) {
  const [token] = useState(() => 'rx' + Math.random().toString(36).slice(2));
  const src = useMemo(
    () =>
      withFit(onRoute(doc, route), {
        token,
        vh,
        allInView: true,
        min: FIT_MIN,
        max: FIT_MAX,
      }),
    [doc, route, token, vh],
  );
  const [list, setListNow] = useState([]);
  const listRef = useRef(list);
  const setList = (fn) => {
    const next = fn(listRef.current);
    if (next === listRef.current) return;
    listRef.current = next;
    setListNow(next);
  };
  // Each frame's element and window, by its number.
  const els = useRef(new Map());
  const wins = useRef(new Map());
  const guard = useRef(null);
  if (!guard.current) guard.current = fitGuard();
  const cb = useRef({ onFit, onBg });
  cb.current = { onFit, onBg };
  useEffect(() => {
    guard.current.reset();
    setList((c) =>
      c.at(-1)?.src === src
        ? c
        : [
            ...c.filter((x) => x.ready).slice(-1),
            { n: ++nextN, src, ready: false, swap: c.length > 0 },
          ],
    );
    // (setList reads refs.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  const ready = (n) => {
    setList((c) =>
      c.some((x) => x.n === n && !x.ready)
        ? c.map((x) => (x.n === n ? { ...x, ready: true } : x))
        : c,
    );
    setTimeout(
      () =>
        setList((c) =>
          c.some((x) => x.n === n && x.ready) && c[0].n < n
            ? c.filter((x) => x.n >= n)
            : c,
        ),
      150,
    );
  };
  useEffect(() => {
    const heard = (e) => {
      let n = null;
      for (const [k, win] of wins.current) if (win === e.source) n = k;
      const m = e.data;
      const cur = listRef.current;
      const it = n != null && m && cur.find((x) => x.n === n);
      if (!it) return;
      if (m.fil === token && m.type === 'fit') {
        if (it === cur.at(-1) && m.h > 0) {
          const ok = guard.current.take(m.h);
          if (ok) cb.current.onFit(id, ok);
        }
        if (m.ready) {
          if (typeof m.bg === 'string') cb.current.onBg(id, m.bg.slice(0, 80));
          if (!it.ready) ready(n);
        }
      } else if ((m.filReact === 'ok' || m.filReact === 'error') && !it.ready)
        setTimeout(() => ready(n), 150);
    };
    addEventListener('message', heard);
    return () => removeEventListener('message', heard);
    // (ready reads refs.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, id]);
  // One that never says it ran shows anyway.
  const waiting = list.find((x) => !x.ready);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => ready(waiting.n), 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting?.n]);
  // Gone: its windows too.
  useEffect(
    () => () => {
      for (const win of wins.current.values()) reg.byWin.delete(win);
      wins.current.clear();
    },
    [reg],
  );
  // The newest is the one the editor tells.
  const newest = list.at(-1)?.n;
  useEffect(() => {
    const win = newest != null ? wins.current.get(newest) : null;
    if (!win) return;
    reg.shown.set(id, win);
    return () => {
      if (reg.shown.get(id) === win) reg.shown.delete(id);
    };
  }, [newest, id, reg]);
  return list.map((x) => (
    <iframe
      key={x.n}
      ref={(el) => {
        if (el) {
          els.current.set(x.n, el);
          if (el.contentWindow && !wins.current.has(x.n)) {
            wins.current.set(x.n, el.contentWindow);
            reg.byWin.set(el.contentWindow, id);
          }
        } else if (
          els.current.has(x.n) &&
          !listRef.current.some((y) => y.n === x.n)
        ) {
          els.current.delete(x.n);
          const win = wins.current.get(x.n);
          wins.current.delete(x.n);
          if (win) reg.byWin.delete(win);
        }
      }}
      className={
        'dz-pv-frame' +
        (x.ready ? ' is-ready' : '') +
        (x.swap ? ' is-swap' : '')
      }
      title={`App: ${name}`}
      sandbox="allow-scripts allow-forms allow-modals"
      srcDoc={x.src}
      style={{ width: w, height: Math.max(1, h) }}
    />
  ));
});
