import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, KCOL, KICON, KLABEL } from './ui.jsx';
import { art } from '../data/art.js';
import { barByTime, progressOf } from './openingProgress.js';

/* Empty states drawn as the studio itself: tiny canvas nodes, links that
   flow like a running canvas's, real pictures from the sample library and
   CSS wireframes that turn. All decorative (aria-hidden); every animation
   ends in, or loops around, a finished state that reduced motion shows.
   Styles: .lv-ec-* in workspace.css. */

/* ---------- pieces ---------- */

/** A canvas node, styled like the real ones: a header with the kind's icon
    and colour, an optional tag (the model), ports, and its body. */
export function MiniNode({
  kind,
  label,
  tag,
  className = '',
  style,
  ins = true,
  outs = true,
  children,
}) {
  return (
    <div className={'lv-ec-node ' + className} style={style}>
      <header>
        <Icon name={KICON[kind]} style={{ color: KCOL[kind] }} />
        <b>{label || KLABEL[kind]}</b>
        {tag && <span className="lv-ec-tag">{tag}</span>}
      </header>
      {children}
      {ins && <span className="lv-ec-port in" />}
      {outs && (
        <span className="lv-ec-port out" style={{ '--pc': KCOL[kind] }} />
      )}
    </div>
  );
}

/** Links between nodes: each drawn in, then flowing. `links` are
    { d, kind (of the source, for its colour), at (when it draws) }. */
export function MiniLinks({ links, width, height }) {
  return (
    <svg className="lv-ec-links" viewBox={`0 0 ${width} ${height}`}>
      {links.map((l) => (
        <g key={l.d} style={{ '--pc': KCOL[l.kind], '--at': l.at }}>
          <path className="lv-ec-link" d={l.d} pathLength="1" />
          <path className="lv-ec-flow" d={l.d} />
        </g>
      ))}
    </svg>
  );
}

/** A 3D stage: a soft glow, then its model tilted toward the viewer. */
export function Turntable({ children, className = '' }) {
  return (
    <div className={'lv-ec-turn ' + className}>
      <span className="lv-ec-glow" />
      <div className="lv-ec-tilt">{children}</div>
    </div>
  );
}

// The vase in the 'vase' picture, as (y, radius) down its outline.
const VASE = [
  [0, 17],
  [5, 16],
  [12, 15],
  [24, 22],
  [40, 32],
  [54, 33],
  [66, 30],
  [76, 24],
  [84, 20],
];
const OUTLINE = (() => {
  const out = [];
  for (let i = 0; i < VASE.length - 1; i++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map(
      (k) => VASE[Math.min(VASE.length - 1, Math.max(0, i + k))],
    );
    for (let t = 0; t < 1; t += 0.25) {
      const f = (a, b, c, d) =>
        0.5 *
        (2 * b +
          (c - a) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(VASE.at(-1));
  return out;
})();
const VASE_W = 68,
  VASE_H = 84;
const radiusAt = (y) => {
  const i = OUTLINE.findIndex((p) => p[0] >= y);
  if (i <= 0) return OUTLINE[Math.max(0, i)][1];
  const [a, b] = [OUTLINE[i - 1], OUTLINE[i]];
  return a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0] || 1);
};
const side = (sign) =>
  OUTLINE.map(
    ([y, r], i) =>
      `${i ? 'L' : 'M'}${(VASE_W / 2 + sign * r).toFixed(1)} ${y.toFixed(1)}`,
  ).join('');
const MERIDIAN = side(1) + side(-1);
const RINGS = [0, 12, 26, 40, 54, 68, 84];

/** A wireframe of the vase, turning on a dashed turntable. */
export function VaseWire() {
  return (
    <div className="lv-ec-vase">
      {[0, 30, 60, 90, 120, 150].map((a) => (
        <svg
          key={a}
          viewBox={`0 0 ${VASE_W} ${VASE_H}`}
          style={{ transform: `rotateY(${a}deg)` }}
        >
          <path d={MERIDIAN} />
        </svg>
      ))}
      {RINGS.map((y) => {
        const r = radiusAt(y);
        return (
          <i
            key={y}
            style={{
              top: y,
              width: 2 * r,
              height: 2 * r,
              marginLeft: -r,
              marginTop: -r,
            }}
          />
        );
      })}
      <i className="lv-ec-floor" style={{ top: VASE_H + 6 }} />
    </div>
  );
}

/** A box in 3D: six faces of w × h × d around its centre. */
function Box({ w, h, d, x = 0, y = 0, z = 0, className = '' }) {
  const face = (fw, fh, transform, name) => (
    <i
      className={name}
      style={{
        width: fw,
        height: fh,
        marginLeft: -fw / 2,
        marginTop: -fh / 2,
        transform,
      }}
    />
  );
  return (
    <div
      className={'lv-ec-box ' + className}
      style={{ transform: `translate3d(${x}px, ${y}px, ${z}px)` }}
    >
      {face(w, h, `translateZ(${d / 2}px)`, 'f')}
      {face(w, h, `rotateY(180deg) translateZ(${d / 2}px)`, 'b')}
      {face(d, h, `rotateY(90deg) translateZ(${w / 2}px)`, 's')}
      {face(d, h, `rotateY(-90deg) translateZ(${w / 2}px)`, 's')}
      {face(w, d, `rotateX(90deg) translateZ(${h / 2}px)`, 't')}
      {face(w, d, `rotateX(-90deg) translateZ(${h / 2}px)`, 'g')}
    </div>
  );
}

/** A wireframe of a minimal concrete house beside a pool, turning. */
export function HouseWire() {
  return (
    <div className="lv-ec-house">
      <Box w={70} h={30} d={44} y={0} className="lv-ec-wall" />
      <Box w={48} h={22} d={36} x={16} y={-26} z={-2} className="lv-ec-wall" />
      <i className="lv-ec-pool" />
      <i className="lv-ec-floor" />
    </div>
  );
}

/* ---------- Home: the first canvas ---------- */

const FIRST_LINKS = [
  { d: 'M156 88C178 88 174 52 196 52', kind: 'text', at: '0.55s' },
  { d: 'M348 52C370 52 366 76 388 76', kind: 'image', at: '0.85s' },
];

/** The empty Home, as a tiny canvas: a prompt wired into an image wired into
    a 3D model of it. The model is a wireframe of the vase in the picture. */
export function FirstCanvasArt() {
  return (
    <div className="lv-ec" aria-hidden="true">
      <div className="lv-ec-fit">
        <div className="lv-ec-stage">
          <MiniLinks links={FIRST_LINKS} width={540} height={236} />
          <MiniNode
            kind="text"
            className="lv-ec-prompt"
            style={{ '--i': 0 }}
            ins={false}
          >
            <p>
              A sage glazed ceramic vase, soft window light, leaf shadows
              <span className="lv-ec-caret" />
            </p>
          </MiniNode>
          <MiniNode
            kind="image"
            tag="GPT Image"
            className="lv-ec-image"
            style={{ '--i': 1 }}
          >
            <div className="lv-ec-shot">
              <img src={art('vase')} alt="" decoding="async" />
              <i className="lv-ec-scan" />
            </div>
          </MiniNode>
          <MiniNode
            kind="3d"
            tag="Tripo"
            className="lv-ec-3d"
            style={{ '--i': 2 }}
            outs={false}
          >
            <Turntable>
              <VaseWire />
            </Turntable>
          </MiniNode>
        </div>
      </div>
    </div>
  );
}

/* ---------- Canvas: an empty board, sketched in ---------- */

// Two flows, one per row, each wired straight across behind the card.
const GHOST_LINKS = [
  { d: 'M240 117C480 117 480 117 720 117', kind: 'text', at: '0.5s' },
  { d: 'M240 339C480 339 480 339 720 339', kind: 'image', at: '0.8s' },
];

// The links between CanvasOpening's nodes, from each one's out port to the
// next one's in port.
const OPEN_LINKS = [
  { d: 'M120 58C142 58 138 36 160 36', kind: 'text', at: '0.45s' },
  { d: 'M280 36C302 36 298 66 320 66', kind: 'image', at: '0.6s' },
];
// When the one on screen began, and when the last one seen went away. One
// that takes over from another (the canvas opening once its workspace has
// loaded) counts from when that one began: it carries on without fading in
// again, or waits only what's left of the wait.
const OPENING_WAIT = 250;
let openingSince = null,
  openingGone = -Infinity;
// Its bar (openingProgress.js): which canvas it's for, when it began,
// where it was last drawn and when the last one went away. One for the same
// canvas taking over, or coming back within 800 ms, carries on from it.
let barOf = null,
  barFrom = 0,
  barAt = 0,
  barGone = -Infinity;

/** A canvas on its way: a small flow of nodes whose contents haven't
    arrived, pulsing in turn, wired by flowing links, its name and a bar of
    how far it's come (`id`'s progress; `least`, where it stands at least:
    its workspace loaded, its items on their way). Shows only once opening
    takes a moment, so a quick one doesn't flash it. */
export function CanvasOpening({ id, name, style, least = 0 }) {
  const [{ since, wait }] = useState(() => {
    const now = performance.now();
    if (barOf !== id || (openingSince === null && now - barGone > 800)) {
      barOf = id;
      barFrom = now;
      barAt = 0;
    }
    const since = openingSince ?? (now - openingGone < 800 ? -Infinity : now);
    return { since, wait: Math.max(0, OPENING_WAIT - (now - since)) };
  });
  useEffect(() => {
    openingSince = since;
    return () => {
      barGone = performance.now();
      if (performance.now() - since > OPENING_WAIT)
        openingGone = performance.now();
      if (openingSince === since) openingSince = null;
    };
  }, [since]);
  const bar = useRef(null);
  const progress = () =>
    (barAt = Math.max(
      barAt,
      least,
      progressOf(id),
      barByTime(performance.now() - barFrom),
    ));
  // Drawn as it's shown (where one taking over left it, at once), then
  // moving on; never from a render, which may be shown later than made.
  useLayoutEffect(() => {
    const i = bar.current;
    i.style.transition = 'none';
    i.style.transform = `scaleX(${progress()})`;
    i.getBoundingClientRect();
    i.style.transition = '';
    const t = setInterval(() => {
      i.style.transform = `scaleX(${progress()})`;
    }, 120);
    return () => clearInterval(t);
    // progress reads id and least.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, least]);
  return (
    <div
      className={'lv-open' + (wait ? '' : ' follows')}
      style={{ ...style, '--wait': wait + 'ms' }}
      role="status"
    >
      <div className="lv-open-stage" aria-hidden="true">
        <MiniLinks links={OPEN_LINKS} width={440} height={150} />
        <MiniNode
          kind="text"
          label={<i className="lv-sk" style={{ width: 42 }} />}
          className="lv-open-a"
          style={{ '--i': 0 }}
          ins={false}
        >
          <span className="lv-open-lines">
            <i className="lv-sk" style={{ width: '88%' }} />
            <i className="lv-sk" style={{ width: '70%' }} />
            <i className="lv-sk" style={{ width: '46%' }} />
          </span>
        </MiniNode>
        <MiniNode
          kind="image"
          label={<i className="lv-sk" style={{ width: 36 }} />}
          className="lv-open-b"
          style={{ '--i': 1 }}
        >
          <span className="lv-open-tile" />
        </MiniNode>
        <MiniNode
          kind="video"
          label={<i className="lv-sk" style={{ width: 40 }} />}
          className="lv-open-c"
          style={{ '--i': 2 }}
          outs={false}
        >
          <span className="lv-open-tile" />
        </MiniNode>
      </div>
      <div className="lv-open-say">
        <p>Opening {name ? <b>{name}</b> : 'canvas'}…</p>
        <span className="lv-open-bar" aria-hidden="true">
          <i ref={bar} />
        </span>
      </div>
    </div>
  );
}

/** The canvas pane with no canvas open: ghosts of two small flows either
    side of the welcome card, wired through behind it. A prompt for a
    concrete house at blue hour makes its still; a reference photo of a
    house becomes a turning model of it. */
export function CanvasGhosts() {
  return (
    <div className="lv-ec-ghosts" aria-hidden="true">
      <div className="lv-ec-gstage">
        <MiniLinks links={GHOST_LINKS} width={960} height={560} />
        <MiniNode
          kind="text"
          className="lv-ec-g-prompt"
          style={{ '--i': 0 }}
          ins={false}
        >
          <p>
            Minimal concrete house beside a reflecting pool at blue hour, 35mm
            <span className="lv-ec-caret" />
          </p>
        </MiniNode>
        <MiniNode
          kind="image"
          tag="GPT Image"
          className="lv-ec-g-image"
          style={{ '--i': 1 }}
          outs={false}
        >
          <div className="lv-ec-shot">
            <img src={art('pool')} alt="" decoding="async" />
            <i className="lv-ec-scan" />
          </div>
        </MiniNode>
        <MiniNode
          kind="image"
          label="Reference"
          tag="Upload"
          className="lv-ec-g-ref"
          style={{ '--i': 2 }}
          ins={false}
        >
          <div className="lv-ec-shot">
            <img src={art('villa')} alt="" decoding="async" />
          </div>
        </MiniNode>
        <MiniNode
          kind="3d"
          tag="Tripo"
          className="lv-ec-g-3d"
          style={{ '--i': 3 }}
          outs={false}
        >
          <Turntable>
            <HouseWire />
          </Turntable>
        </MiniNode>
      </div>
    </div>
  );
}
