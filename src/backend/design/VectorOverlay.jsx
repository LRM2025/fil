/* The Design tab's vector editing on the stage (DesignEditor.jsx), as
   Figma draws it: the pen's path as it's drawn, with the line to the
   pointer and the handles being pulled; and Edit points, a path's anchors
   (squares) and handles (dots), each dragged to reshape it. `vec`:
   { mode: 'pen', nodes, hover } in the page's coordinates, or { mode:
   'points', subs, m (the path's units to the page), sel: [subpath, node] }.
   `v` is the stage's view ({ x, y, z }). */
import { mapNodes, nodesPath } from './pathData.js';
import { point } from './svgGeom.js';

export function VectorOverlay({ vec, v, onPoint }) {
  const S = (q) => [v.x + q[0] * v.z, v.y + q[1] * v.z];
  if (vec.mode === 'pen') {
    const nodes = vec.nodes;
    const last = nodes.at(-1);
    const d =
      nodes.length > 1
        ? nodesPath(mapNodes([{ nodes, closed: false }], S))
        : '';
    // The next line, from the last point to the pointer (curving out of a
    // pulled handle).
    let next = '';
    if (last && vec.hover) {
      const a = S(last.p),
        b = S(vec.hover),
        c = last.o ? S(last.o) : a;
      next = `M${a[0]} ${a[1]}C${c[0]} ${c[1]} ${b[0]} ${b[1]} ${b[0]} ${b[1]}`;
    }
    const first = nodes[0] && S(nodes[0].p);
    const closing =
      first &&
      vec.hover &&
      nodes.length > 1 &&
      Math.hypot(S(vec.hover)[0] - first[0], S(vec.hover)[1] - first[1]) < 8;
    return (
      <svg className="dz-vec" aria-hidden="true">
        {d && <path className="dz-vec-path" d={d} />}
        {next && <path className="dz-vec-next" d={next} />}
        {last?.o && <Handle a={S(last.p)} b={S(last.o)} />}
        {last?.i && <Handle a={S(last.p)} b={S(last.i)} />}
        {nodes.map((n, k) => (
          <Anchor
            key={k}
            at={S(n.p)}
            on={k === nodes.length - 1 || (k === 0 && closing)}
          />
        ))}
      </svg>
    );
  }
  const T = (q) => S(point(vec.m, q[0], q[1]));
  const d = nodesPath(mapNodes(vec.subs, T));
  const down = (si, ni, which) => (e) => onPoint(e, si, ni, which);
  return (
    <svg className="dz-vec is-points" aria-hidden="true">
      <path className="dz-vec-path" d={d} />
      {vec.subs.map((s, si) =>
        s.nodes.map((n, ni) => {
          const on = vec.sel?.[0] === si && vec.sel?.[1] === ni;
          const p = T(n.p);
          return (
            <g key={si + ':' + ni}>
              {n.i && <Handle a={p} b={T(n.i)} onDown={down(si, ni, 'i')} />}
              {n.o && <Handle a={p} b={T(n.o)} onDown={down(si, ni, 'o')} />}
              <Anchor at={p} on={on} onDown={down(si, ni, 'p')} />
            </g>
          );
        }),
      )}
    </svg>
  );
}

function Anchor({ at, on, onDown }) {
  return (
    <rect
      className={'dz-vec-pt' + (on ? ' on' : '')}
      x={at[0] - 4}
      y={at[1] - 4}
      width={8}
      height={8}
      rx={1.5}
      onPointerDown={onDown}
    />
  );
}

function Handle({ a, b, onDown }) {
  return (
    <>
      <line className="dz-vec-arm" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
      <circle
        className="dz-vec-hd"
        cx={b[0]}
        cy={b[1]}
        r={4}
        onPointerDown={onDown}
      />
    </>
  );
}
