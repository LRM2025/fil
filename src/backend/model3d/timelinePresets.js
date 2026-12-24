/* Presets for the scene timeline (timeline.js), as Spline's: a part's keys
   for a whole movement put on at once, from the playhead, from how the
   part is there (a fade in ends at its own opacity, a spin turns on from
   its own turn), sized to the part (a bounce hops about half its size).
   Keys already on those tracks inside the movement go; the ones before
   and after stay. Pure: the server names them for the agent. */

export const PRESETS = {
  fade_in: { label: 'Fade in', icon: 'droplet', length: 0.6 },
  fade_out: { label: 'Fade out', icon: 'droplet', length: 0.6 },
  pop: { label: 'Pop', icon: 'sparkle', length: 0.5 },
  spin: { label: 'Spin', icon: 'rotate-cw', length: 1 },
  bounce: { label: 'Bounce', icon: 'arrow-u', length: 0.9 },
  slide_in: { label: 'Slide in', icon: 'arrow-r', length: 0.7 },
  shake: { label: 'Shake', icon: 'arrow-l', length: 0.5 },
  pulse: { label: 'Pulse', icon: 'circle', length: 0.6 },
};
// A change that goes past where it ends and settles back (a pop).
const OVERSHOOT = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const plus = (v, d) => v.map((x, i) => r4(x + d[i]));
const times = (v, k) => v.map((x) => r4(x * k));

/** Preset `name`'s keys ([{ prop, t (from its start), v, e }]) for a part
    that is `now` ({ position, rotation, scale, opacity }) where it
    starts, `size` across, over `length` seconds (the preset's own unless
    given). Empty for a preset there isn't. */
export function presetKeys(name, now, { length, size = 1 } = {}) {
  const p = PRESETS[name];
  if (!p) return [];
  const L = r4(Number.isFinite(length) && length > 0 ? length : p.length);
  const at = (f) => r4(f * L);
  const s = Number.isFinite(size) && size > 0 ? size : 1;
  const opacity = now.opacity > 0.01 ? now.opacity : 1;
  const run = (prop, steps) =>
    steps.map(([f, v, e = 'inout']) => ({ prop, t: at(f), v, e }));
  switch (name) {
    case 'fade_in':
      return run('opacity', [
        [0, 0, 'out'],
        [1, opacity],
      ]);
    case 'fade_out':
      return run('opacity', [
        [0, opacity, 'in'],
        [1, 0],
      ]);
    case 'pop':
      return run('scale', [
        [0, times(now.scale, 0.01), OVERSHOOT],
        [1, now.scale],
      ]);
    case 'spin':
      return run('rotation', [
        [0, now.rotation],
        [1, plus(now.rotation, [0, 360, 0])],
      ]);
    case 'bounce': {
      // Up easing out, down easing in; a smaller hop after.
      const h = s * 0.4;
      const y = (k) => plus(now.position, [0, h * k, 0]);
      return run('position', [
        [0, now.position, 'out'],
        [0.32, y(1), 'in'],
        [0.64, now.position, 'out'],
        [0.82, y(0.3), 'in'],
        [1, now.position],
      ]);
    }
    case 'slide_in':
      return [
        ...run('position', [
          [0, plus(now.position, [-s * 1.2, 0, 0]), 'out'],
          [1, now.position],
        ]),
        ...run('opacity', [
          [0, 0, 'out'],
          [1, opacity],
        ]),
      ];
    case 'shake': {
      const d = s * 0.06;
      const x = (k) => plus(now.position, [d * k, 0, 0]);
      return run('position', [
        [0, now.position],
        [0.15, x(1)],
        [0.35, x(-1)],
        [0.55, x(0.6)],
        [0.75, x(-0.3)],
        [1, now.position],
      ]);
    }
    case 'pulse':
      return run('scale', [
        [0, now.scale],
        [0.5, times(now.scale, 1.15)],
        [1, now.scale],
      ]);
    default:
      return [];
  }
}
