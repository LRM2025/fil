import { useEffect } from 'react';

/* Flora-style noodles: a link near the cursor leans toward it and follows it
   along the line; pulled past its reach it lets go and springs back with a
   wobble, like a plucked string. Its paths are bent in place between
   renders; a `d` React writes meanwhile (a node moved) becomes the new
   resting curve, and a settled link gets React's own path back. */

const REACH = 32, // how near the cursor must be, in screen px
  PULL = 0.5, // share of that distance the line leans by
  HELD = [700, 42], // spring stiffness, damping while held: follows quickly
  FREE = [320, 10]; // and once let go: overshoots and wobbles to rest

// A point on the cubic m0 c1 c2 m1, as the 8 numbers of its `d`.
function at(c, t) {
  const u = 1 - t,
    a = u * u * u,
    b = 3 * u * u * t,
    d = 3 * u * t * t,
    e = t * t * t;
  return [
    a * c[0] + b * c[2] + d * c[4] + e * c[6],
    a * c[1] + b * c[3] + d * c[5] + e * c[7],
  ];
}

// Moves the control points so the curve at `t` shifts by (x, y), leaning on
// the nearer one; the ends stay on their ports.
function bend(c, t, x, y) {
  const s = 1 / (3 * t * (1 - t) * ((1 - t) ** 2 + t * t)),
    p = (1 - t) * s,
    q = t * s,
    f = (n) => n.toFixed(1);
  return `M${f(c[0])} ${f(c[1])}C${f(c[2] + x * p)} ${f(c[3] + y * p)} ${f(c[4] + x * q)} ${f(c[5] + y * q)} ${f(c[6])} ${f(c[7])}`;
}

// A link's cubic as 8 numbers, or null for one drawn otherwise (an angled
// link's corners), which stays put.
const parse = (path) => {
  const c = path
    ?.getAttribute('d')
    ?.match(/-?[\d.]+/g)
    ?.map(Number);
  return c?.length === 8 ? c : null;
};

export function useNoodles(hostRef) {
  useEffect(() => {
    const host = hostRef.current;
    if (!host || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const live = new Map(); // .eg → its spring
    let hot = null,
      raf = 0,
      last = 0;

    function spring(g) {
      let s = live.get(g);
      if (!s) {
        s = { paths: [...g.querySelectorAll('path')], t: 0.5 };
        Object.assign(s, { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 });
        live.set(g, s);
      }
      // A path we didn't write is React's: that's where the link rests now.
      const d = s.paths[0].getAttribute('d');
      if (d !== s.d) {
        s.rest = d;
        s.c = parse(s.paths[0]);
      }
      return s;
    }
    function tick(now) {
      const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
      last = now;
      for (const [g, s] of live) {
        if (!g.isConnected) {
          live.delete(g);
          continue;
        }
        // Redrawn as something other than a curve (the canvas's link style
        // changed): back to rest.
        if (!spring(g).c) {
          for (const p of s.paths) p.setAttribute('d', s.rest);
          live.delete(g);
          continue;
        }
        const held = g === hot,
          [k, c] = held ? HELD : FREE;
        s.vx += ((held ? s.tx : 0) - s.x) * k * dt - s.vx * c * dt;
        s.vy += ((held ? s.ty : 0) - s.y) * k * dt - s.vy * c * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (
          !held &&
          Math.hypot(s.x, s.y) < 0.05 &&
          Math.hypot(s.vx, s.vy) < 1
        ) {
          for (const p of s.paths) p.setAttribute('d', s.rest);
          live.delete(g);
          continue;
        }
        s.d = bend(s.c, s.t, s.x, s.y);
        for (const p of s.paths) p.setAttribute('d', s.d);
      }
      raf = live.size ? requestAnimationFrame(tick) : 0;
    }
    function run() {
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    }
    // The link nearest `p` (canvas px) within `reach`, and where along it.
    function nearest(p, reach) {
      let hit = null,
        best = reach * reach;
      for (const g of host.querySelectorAll('.cv-edges .eg')) {
        const c = live.get(g)?.c || parse(g.querySelector('path'));
        // The curve stays inside its points' box.
        if (
          !c ||
          p.x < Math.min(c[0], c[2], c[4], c[6]) - reach ||
          p.x > Math.max(c[0], c[2], c[4], c[6]) + reach ||
          p.y < Math.min(c[1], c[3], c[5], c[7]) - reach ||
          p.y > Math.max(c[1], c[3], c[5], c[7]) + reach
        )
          continue;
        for (let i = 1; i < 40; i++) {
          const [x, y] = at(c, i / 40),
            d = (x - p.x) ** 2 + (y - p.y) ** 2;
          if (d < best) {
            best = d;
            hit = { g, t: i / 40 };
          }
        }
      }
      return hit;
    }
    function move(e) {
      // Only a free mouse over open canvas or a link: drags capture the
      // pointer, touch has no hover, and nodes and panels sit above links.
      const t = e.target,
        svg = host.querySelector('.cv-edges'),
        m = svg?.getScreenCTM();
      let hit = null,
        p;
      if (
        m &&
        e.pointerType === 'mouse' &&
        !e.buttons &&
        (t === host || t.closest?.('.eg'))
      ) {
        p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
        hit = nearest(p, REACH / m.a);
      }
      if (hit?.g !== hot && hot) run();
      hot = hit?.g || null;
      if (!hit) return;
      const s = spring(hit.g);
      s.t = Math.min(0.88, Math.max(0.12, hit.t));
      const [x, y] = at(s.c, s.t);
      s.tx = (p.x - x) * PULL;
      s.ty = (p.y - y) * PULL;
      run();
    }
    function leave() {
      hot = null;
      run();
    }
    host.addEventListener('pointermove', move, { passive: true });
    host.addEventListener('pointerleave', leave);
    return () => {
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(raf);
      for (const s of live.values())
        for (const p of s.paths) p.setAttribute('d', s.rest);
    };
  }, [hostRef]);
}
