/* The Design tab's rulers and guides (DesignEditor.jsx), as Figma's are:
   a ruler along the stage's top and left in the page's pixels, the
   selection's extent marked on each; drag out of the top one for a guide
   across the page, out of the left one for one down it; drag a guide to
   move it, back onto a ruler to take it away (layoutGrid.js keeps them).
   `v` is the stage's view ({ x, y, z }), `size` its [width, height]. */
import { rulerTicks } from './layoutGrid.js';

export const RULER = 20;

export function Rulers({ v, size, guides, sel, drag, onStart }) {
  const [W, H] = size;
  const xs = rulerTicks((RULER - v.x) / v.z, (W - v.x) / v.z, v.z);
  const ys = rulerTicks((RULER - v.y) / v.z, (H - v.y) / v.z, v.z, 56);
  // Minor ticks, five to each labelled one, drawn by the ruler's background.
  const minor = (step, at, axis) => ({
    backgroundSize:
      axis === 'x'
        ? `${(step * v.z) / 5}px 100%`
        : `100% ${(step * v.z) / 5}px`,
    [axis === 'x' ? 'backgroundPositionX' : 'backgroundPositionY']: `${at}px`,
  });
  const line = (axis, at) =>
    axis === 'x' ? { left: v.x + at * v.z } : { top: v.y + at * v.z };
  return (
    <>
      {guides.map((g, i) =>
        drag?.index === i ? null : (
          <div
            key={g.axis + i}
            className={'dz-guideline is-' + g.axis}
            style={line(g.axis, g.at)}
            onPointerDown={(e) => onStart(e, g.axis, i)}
          >
            <i>{fmt(g.at)}</i>
          </div>
        ),
      )}
      {drag && (
        <div
          className={
            'dz-guideline is-' +
            drag.axis +
            ' is-drag' +
            (drag.out ? ' is-out' : '')
          }
          style={line(drag.axis, drag.at)}
        >
          <i>{fmt(drag.at)}</i>
        </div>
      )}
      {/* (Each ruler starts RULER px in from the stage's edge.) */}
      <div
        className="dz-ruler is-x"
        style={minor(xs.step, v.x - RULER, 'x')}
        onPointerDown={(e) => onStart(e, 'y')}
        aria-hidden="true"
      >
        {sel && (
          <span
            className="dz-ruler-sel"
            style={{
              left: v.x - RULER + sel[0] * v.z,
              width: Math.max(1, sel[2] * v.z),
            }}
          />
        )}
        {xs.ticks.map((t) => (
          <span
            key={t}
            className="dz-tick"
            style={{ left: v.x - RULER + t * v.z }}
          >
            {fmt(t)}
          </span>
        ))}
      </div>
      <div
        className="dz-ruler is-y"
        style={minor(ys.step, v.y - RULER, 'y')}
        onPointerDown={(e) => onStart(e, 'x')}
        aria-hidden="true"
      >
        {sel && (
          <span
            className="dz-ruler-sel"
            style={{
              top: v.y - RULER + sel[1] * v.z,
              height: Math.max(1, sel[3] * v.z),
            }}
          />
        )}
        {ys.ticks.map((t) => (
          <span
            key={t}
            className="dz-tick"
            style={{ top: v.y - RULER + t * v.z }}
          >
            {fmt(t)}
          </span>
        ))}
      </div>
      <div className="dz-ruler-corner" aria-hidden="true" />
    </>
  );
}

const fmt = (n) => String(Math.round(n * 10) / 10);
